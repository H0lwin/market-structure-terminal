from bisect import bisect_left, bisect_right
from collections import defaultdict
from dataclasses import asdict, fields, replace
import json
from math import exp
from pathlib import Path
from typing import Literal

import pandas as pd
import numpy as np
from fastapi import HTTPException
from pydantic import Field, create_model

from .ase_engine import ASE, Config, S_CONF, S_DEP, S_ENTRY, S_PIN, S_RT, STATE_NAMES, STAGES, build_feeds, make_htf_ema, parse_tf, pround, rej_text, tf_name
from .analysis import setup_public_id, snapshot
from .market import SECONDS, Timeframe


MODES = {"chart": "All chart TF", "multi": "HTF structure + LTF execution", "manual": "Manual"}
INPUTS = json.loads(Path(__file__).with_name("ase_v41_inputs.json").read_text(encoding="utf-8"))
ENGINE_FIELDS = {field.name for field in fields(Config)}
STAGE_FIELDS = {"tf_struct", "tf_brk", "tf_dep", "tf_rt", "tf_pin", "tf_conf"}


def indicator_fields():
    result = {"tf": (Timeframe, ...)}
    for item in INPUTS:
        key, kind, default = item["key"], item["kind"], item["default"]
        if key not in ENGINE_FIELDS and key != "mode":
            continue
        if kind == "timeframe":
            result[key] = (Timeframe | Literal[""] if key in STAGE_FIELDS else Timeframe, default)
        elif kind in {"int", "float"}:
            result[key] = (int if kind == "int" else float, Field(default, ge=item.get("min"), le=item.get("max")))
        elif kind == "bool":
            result[key] = (bool, default)
        else:
            result[key] = (Literal.__getitem__(tuple(item["choices"])), default)
    return result


IndicatorOptions = create_model("IndicatorOptions", **indicator_fields())


def indicator_configuration(options, tick):
    return Config(tf_preset=MODES[options.mode], mintick=tick,
                  **options.model_dump(exclude={"tf", "mode"}))


def chart_batches(feeds, stage_seconds, chart, chart_sec, lookback):
    window = chart[-lookback:]
    opens = [candle.time * 1000 for candle in window]
    opens.append(opens[-1] + chart_sec * 1000)
    batches = defaultdict(list)
    for slot, (sec, feed) in enumerate(zip(stage_seconds, feeds)):
        if sec > chart_sec:
            # security(expr[1], lookahead_on) appears when the next chart bar opens.
            previous = bisect_right(feed, opens[0], key=lambda candle: candle.t1) - 1
            feed = feed[max(0, previous):]
        else:
            first = bisect_left(feed, opens[0], key=lambda candle: candle.t0)
            feed = feed[first:]
        for candle in feed[-lookback:]:
            index = (bisect_left(opens, candle.t1) if sec > chart_sec else bisect_right(opens, candle.t0) - 1)
            if 0 <= index < len(opens):
                batches[index].append((candle.t1, slot, candle))
    return opens, batches


class ChartReplay(ASE):
    """Apply the shared ASE strategy with the v4.1 chart-bar feed ordering."""

    def htf_values(self):
        if self.htf_ema is None:
            return None, None
        times, values = self.htf_ema
        current = int(np.searchsorted(times, self.chart_open, side="right")) - 1
        previous = current - self.cfg.ctx_slope_bars
        if previous < 0 or not np.isfinite(values[[current, previous]]).all():
            return None, None
        return float(values[current]), float(values[previous])

    def replay_chart(self, feeds, chart, chart_sec):
        opens, batches = chart_batches(feeds, self.secs, chart, chart_sec, self.cfg.lookback)
        prior = chart[:-self.cfg.lookback]
        window = chart[-self.cfg.lookback:]
        self.vol_ok = any(bar.volume > 0 for bar in prior)
        stage_handlers = (self.structStep, self.breakStep, self.depStep, self.rtStep, self.pinStep, self.confStep)
        actual = [[] for _ in stage_handlers]
        limited = False
        for index, self.chart_open in enumerate(opens):
            self.vol_ok |= index < len(window) and window[index].volume > 0
            events = sorted(batches[index], key=lambda item: (item[0], item[1]))
            limited |= len(events) > 4000
            for _, stage, candle in events[:4000]:
                actual[stage].append(candle)
                self.cdO, self.cdH, self.cdL, self.cdC = candle.o, candle.h, candle.l, candle.c
                self.cdV, self.cdA = candle.v, max(candle.atr, self.cfg.mintick * 0.5)
                self.cdT0, self.cdT1 = candle.t0, candle.t1
                if stage == 0:
                    self.sIdx += 1
                    self.sAtr = self.cdA
                stage_handlers[stage]()
                if stage == self.trkSlot:
                    self.trackStep()
            self.cdT1 = self.chart_open
            self.pruneSetups()
            self.auditOwnership()
        return actual, limited


def replay_indicator(closed, chart_tf, cfg):
    chart_sec = SECONDS[chart_tf]
    frames = {sec: pd.DataFrame(map(asdict, bars)) for sec, bars in closed.items()}
    feeds, _, _, _ = build_feeds(frames, replace(cfg, lookback=None), chart_sec)
    htf = None
    if cfg.ctx_htf_on:
        context_sec = parse_tf(cfg.ctx_htf_tf)
        htf = make_htf_ema(frames[context_sec], context_sec, cfg.ctx_htf_len, base_sec=context_sec)
    engine = ChartReplay(cfg, chart_sec, htf_ema=htf)
    feeds, limited = engine.replay_chart(feeds, closed[chart_sec], chart_sec)
    if not all(feeds):
        raise HTTPException(422, "Some indicator stages have no closed candles within the chart lookback")
    return engine, feeds, limited


def indicator_snapshot(closed, chart_tf, cfg, contract):
    chart_sec = SECONDS[chart_tf]
    engine, feeds, limited = replay_indicator(closed, chart_tf, cfg)
    stages = [
        {"name": name, "timeframe": tf_name(sec), "bars": len(feed),
         "first": feed[0].t0 // 1000 if feed else None,
         "through": feed[-1].t1 // 1000 if feed else None}
        for name, sec, feed in zip(STAGES, engine.secs, feeds)
    ]
    chart = closed[chart_sec][-1]
    atr = engine.sAtr or 0
    zones = []
    for z in engine.zones:
        if z.life or not engine.zoneEnough(z):
            continue
        score = engine.zoneScore(z)
        if score < cfg.z_min_score_e:
            continue
        distance = max(z.bottom - chart.close, chart.close - z.top, 0)
        zones.append({"id": z.id, "start": max(z.knownT, z.bornConfT) // 1000, "pivotStart": z.bornT // 1000,
                      "low": z.bottom, "high": z.top, "side": "resistance" if z.isRes else "support",
                      "major": z.majorN > 0, "score": score, "touches": z.touches, "evidence": sorted(engine.zoneEvidence(z)),
                      "state": "Breakout pending" if z.bt.cnt else "Flipped" if z.flipN else "Active",
                      "distanceAtr": distance / atr if atr > 0 else None})
    trends = []
    for t in engine.trends:
        score = engine.trendScore(t)
        if t.state or not engine.trEnough(t) or score < cfg.tr_min_score_e:
            continue
        distance = abs(chart.close - engine.trLv(t, chart.time * 1000))
        trends.append({"id": t.id, "start": t.bornT // 1000, "pivotStart": t.t1 // 1000,
                       "price": engine.trLv(t, t.bornT), "pivotPrice": t.price1, "pivotEnd": t.t2 // 1000, "slope": t.slopeT * 1000,
                       "channel": t.chOff, "side": "support" if t.dir == 1 else "resistance",
                       "score": score, "strong": score >= cfg.strong_e,
                       "state": "Breakout pending" if t.bt.cnt else "Weakening" if t.softPen >= 2 else f"Flipped ×{t.flipN}" if t.flipN else "Active",
                       "distanceAtr": distance / atr if atr > 0 else None})
    for rows in (zones, trends):
        rows.sort(key=lambda row: row["score"] * (0.5 + 0.5 * exp(-(row["distanceAtr"] or 0) / 10)), reverse=True)

    shared = snapshot(engine, contract, chart_tf, closed)
    by_setup = {signal["setupId"]: signal for signal in shared["signals"]}
    chart_setup_ids = {s.id for s in engine.setups}
    setups = {**engine.finished_setups, **{s.id: s for s in engine.setups}}
    setup_rows = []
    for s in sorted(setups.values(), key=lambda setup: (setup.state <= S_CONF, setup.state if setup.state <= S_CONF else 0,
                                                     setup.endT or setup.brkTC), reverse=True):
        stage_left = None
        if s.state == S_DEP:
            stage_left = max(0, cfg.dep_win - s.depN)
        elif s.state == S_RT:
            limit = cfg.retest_win * max(1, pround(engine.secR0 / engine.tfs["R"]))
            stage_left = max(0, limit - s.rtCn)
        elif s.state == S_PIN:
            stage_left = max(0, cfg.pin_win - s.pinN)
        elif s.state == S_CONF:
            limit = cfg.conf_win if cfg.entry_mode == "Confirmation close" else cfg.stop_entry_exp
            stage_left = max(0, limit - s.confN)
        setup_id = setup_public_id(contract, chart_tf, s)
        signal = by_setup.get(setup_id)
        setup_rows.append({"id": s.id, "setupId": setup_id, "signalId": signal["id"] if signal else None,
                           "chartVisible": s.id in chart_setup_ids, "pattern": s.pattern,
                           "lifecycle": "COMPLETED" if signal and signal["closedAt"] else STATE_NAMES[s.state], "side": "long" if s.dir == 1 else "short",
                           "state": STATE_NAMES[s.state], "active": s.state <= S_CONF,
                           "source": ["zone", "trendline", "channel", "structure break"][s.srcType],
                           "time": s.brkTC // 1000, "end": s.endT // 1000 or None,
                           "level": s.lvBase, "slope": s.slopeT * 1000, "width": s.nearD, "penetration": s.penD,
                           "structure": {"id": s.srcId, "start": (s.source_start or s.brkTO) // 1000,
                                         "low": s.source_low, "high": s.source_high},
                           "entry": s.entry, "stop": s.sl, "tp1": s.tp1, "tp2": s.tp2,
                           "rr1": s.rr1, "rr2": s.rr2, "risk": s.risk, "beyondStructure": s.tpBeyond,
                           "structureQuality": s.structQ, "breakoutQuality": s.brkQ, "retestQuality": s.rtQ,
                           "pinQuality": s.pinQ, "confirmQuality": s.confQ, "remainingBars": stage_left, "evidence": sorted(s.evidence),
                           "retestDepth": s.rtDepth, "retestEpisode": s.rtEp, "pinTrigger": s.pinTrig,
                           "spaceAtr": s.spaceAtr, "rejection": rej_text(s.rej) if s.rej else None,
                           "confirmed": s.state == S_ENTRY,
                           "departureAt": s.depTC // 1000 or None, "retestAt": s.rtTC // 1000 or None,
                           "pinAt": s.pinTC // 1000 or None, "entryAt": s.confTC // 1000 or None})

    event_stage = {"BREAKOUT": "B", "DEPARTURE": "D", "RETEST": "R", "PINBAR": "P", "ENGULFING": "P", "ENTRY": "C"}
    events = [{"name": e["event"], "time": e["time"] // 1000,
               "markerTime": e["time"] // 1000 - engine.tfs[event_stage[e["event"]]] / 2,
               "price": e.get("extreme", e.get("entry")), "side": e["side"].lower(),
               "id": e["setup_id"]} for e in engine.events if e["event"] in event_stage][-40:]
    stats = engine.stats().astype(object)
    stats = stats.where(stats.notna() & (stats != float("inf")), None)
    rejections = [{"time": t // 1000, "id": sid, "stage": STATE_NAMES.get(state, "unknown"),
                   "reason": rej_text(code), "count": count}
                  for t, sid, state, code, count in list(zip(engine.rjT, engine.rjI, engine.rjS, engine.rjC, engine.rjN))[-10:][::-1]]
    warnings = [message for condition, message in (
        (cfg.min_swing < cfg.min_react, "Pivot prominence raised to minimum reaction."),
        (cfg.z_max_w < cfg.z_min_w + 0.05, "Maximum zone width raised."),
        (cfg.tr_max_slope < cfg.tr_min_slope + 0.01, "Maximum slope raised above minimum slope."),
        (cfg.strong_min <= cfg.mod_min, "Strong score raised above Moderate."),
        (cfg.ch_max_w < cfg.ch_min_w + 0.5, "Maximum channel width raised."),
        (cfg.hard_inv < cfg.rt_pen + 0.05, "Hard invalidation raised above retest penetration."),
        (cfg.tp_r2 < cfg.tp_r1 + 0.1, "TP2 multiple raised above TP1."),
        (not (cfg.w_touch + cfg.w_react + cfg.w_rej + cfg.w_struct + cfg.w_vol + cfg.w_rec), "All score weights are zero."),
        (not (cfg.use_rising_sup or cfg.use_falling_sup or cfg.use_rising_res or cfg.use_falling_res), "All trendline types are off."),
        (cfg.rt_detect == "Retest timeframe" and engine.secR0 > engine.tfs["P"], "Retest is coarser than Pin Bar. Earlier Pin closes inside that retest candle are ineligible."),
        (engine.tfs["D"] > engine.tfs["B"], "Departure is coarser than Breakout."),
        (engine.tfs["B"] > engine.tfs["S"], "Breakout is coarser than Structure."),
    ) if condition]
    if limited:
        warnings.append("A chart bar exceeded the Pine limit of 4,000 stage events. Remaining events in that bar were skipped.")
    if cfg.lookback > len(closed[chart_sec]):
        warnings.append(f"Chart history available: {len(closed[chart_sec])} of {cfg.lookback} requested candles.")
    window_start = closed[chart_sec][-min(cfg.lookback, len(closed[chart_sec]))].time
    for stage, feed in zip(stages, feeds):
        if feed[0].t0 // 1000 > window_start + 2 * max(chart_sec, (feed[0].t1 - feed[0].t0) // 1000):
            warnings.append(f"{stage['name'].capitalize()} history begins later than the chart window.")
    return {**shared,
            "confirmationThrough": feeds[-1][-1].t1 // 1000,
            "stats": stats.to_dict("records"), "warnings": warnings, "stages": stages, "zones": zones, "trends": trends, "setups": setup_rows, "events": events,
            "funnel": engine.funnel().to_dict("records"),
            "rejections": rejections,
            "through": max(stage["through"] or 0 for stage in stages), "counters": engine.dbg}
