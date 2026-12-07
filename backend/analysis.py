from collections import Counter
from hashlib import blake2s

from .ase_engine import resolve_tfs
from .market import SECONDS

STRATEGY = "ASE"


def required_intervals(tf, cfg):
    return set(resolve_tfs(cfg, SECONDS[tf]).values())


def signal_id(contract, tf, row):
    levels = ":".join(str(row[key]) for key in ("entry", "sl", "tp1", "tp2"))
    identity = f"{contract.symbol}:{tf}:{row['t_entry']}:{row['side']}:{row['src']}:{levels}"
    return "ASE-" + blake2s(identity.encode(), digest_size=8).hexdigest()


def setup_public_id(contract, tf, setup):
    identity = (f"{contract.symbol}:{tf}:{setup.brkTC}:{setup.srcType}:{setup.dir}:"
                f"{setup.lvBase:.12g}:{setup.slopeT:.12g}")
    return "SET-" + blake2s(identity.encode(), digest_size=12).hexdigest()


def tracked_trades(engine):
    return sorted([*engine.completed_trades, *(t for t in engine.trades if t.state != 2)],
                  key=lambda trade: (trade.entryT, trade.sid))


def strategy_for(row):
    return "ASE Structure Pullback" if row["src"] == "structure break" else STRATEGY


def trade_rows(engine, contract, tf, first=0, max_daily=None):
    entries = {row["setup_id"]: row for row in engine.signals}
    trades, days = [], Counter()
    for trade in tracked_trades(engine):
        opened = trade.entryT // 1000
        if opened < first or trade.sid not in entries:
            continue
        day = opened // 86400
        if max_daily is not None and days[day] >= max_daily:
            continue
        days[day] += 1
        if trade.resR is None:
            continue
        trades.append({"id": signal_id(contract, tf, entries[trade.sid]), "symbol": contract.symbol,
                       "strategy": strategy_for(entries[trade.sid]), "timeframe": tf, "market": "USDT-M",
                       "direction": "long" if trade.dir == 1 else "short",
                       "openedAt": opened, "closedAt": trade.exitT // 1000, "r": trade.resR})
    return sorted(trades, key=lambda row: (row["closedAt"], row["openedAt"]))


def signal_rows(engine, contract, tf):
    trades = {trade.sid: trade for trade in tracked_trades(engine)}
    cohorts = Counter(trade.srcType == 3 for trade in engine.completed_trades)
    wins = Counter(trade.srcType == 3 for trade in engine.completed_trades if trade.resR > 0)
    histories = {}
    tp1_times = {}
    for event in engine.events:
        if event["event"] == "TP1":
            tp1_times[event["setup_id"]] = event["time"] // 1000
        elif "setup_id" in event and event["event"] != "ENTRY":
            histories.setdefault(event["setup_id"], []).append({
                "status": "WAITING CONFIRMATION" if event["event"] in {"PINBAR", "ENGULFING"} else "WATCHING",
                "at": event["time"] // 1000, "note": event["event"].title()})
    signals = []
    for row in reversed(engine.signals):
        trade = trades.get(row["setup_id"])
        if trade is None:
            continue
        status = ("STOPPED" if trade.outcome in (1, 2) else "TARGET REACHED" if trade.outcome == 3
                  else "BREAK EVEN" if trade.state == 1 and engine.cfg.be_after_tp1
                  else "PARTIAL TP" if trade.state == 1 else "ACTIVE")
        entry_at = row["t_entry"] // 1000
        history = [*histories.get(trade.sid, []), {"status": "ACTIVE", "at": entry_at}]
        if trade.sid in tp1_times:
            history.append({"status": "BREAK EVEN" if engine.cfg.be_after_tp1 else "PARTIAL TP",
                            "at": tp1_times[trade.sid], "note": "TP1 reached"})
        if trade.exitT:
            note = "TP1 reached before remaining position stopped" if trade.outcome == 2 else None
            history.append({"status": status, "at": trade.exitT // 1000, "note": note})
        structure_pullback = trade.srcType == 3
        samples = cohorts[structure_pullback]
        signals.append({
            "id": signal_id(contract, tf, row), "setupId": setup_public_id(contract, tf, engine.finished_setups[trade.sid]),
            "closedAt": trade.exitT // 1000 or None, "pattern": row["pattern"],
            "symbol": contract.symbol, "direction": row["side"].lower(),
            "strategy": strategy_for(row), "timeframe": tf, "entry": row["entry"],
            "entryZone": [row["entry"], row["entry"]], "stopLoss": row["sl"],
            "tp1": row["tp1"], "tp2": row["tp2"], "tp3": None,
            "structureQuality": round(row["structure_q"], 1),
            "confidenceScore": row["confidence"], "evidence": row["evidence"],
            "breakoutVolumeRatio": row["breakout_volume"], "confirmationVolumeRatio": row["confirmation_volume"],
            "historicalWinRate": round(100 * wins[structure_pullback] / samples, 1) if samples else None,
            "sampleSize": samples, "createdAt": entry_at, "expiresAt": None,
            "status": status, "history": history, "notes": "", "invalidationReason": "",
            "tpHit": [trade.state == 1 or trade.outcome in (2, 3), trade.outcome == 3, False],
            "outcomeR": trade.resR,
        })
    return signals


def trend_bias(highs, lows):
    if min(len(highs), len(lows)) >= 2:
        if highs[-1].price > highs[-2].price and lows[-1].price > lows[-2].price:
            return "bullish"
        if highs[-1].price < highs[-2].price and lows[-1].price < lows[-2].price:
            return "bearish"
    return "neutral"


def snapshot(engine, contract, tf, bars):
    structure_tf = next(t for t, sec in SECONDS.items() if sec == engine.tfs["S"])
    break_tf = next(t for t, sec in SECONDS.items() if sec == engine.tfs["B"])
    highs, lows = engine.pivH, engine.pivL
    swing_offset = engine.tfs["S"]
    swings = [{"time": p.tm // 1000 - swing_offset, "price": p.price,
               "kind": "high" if p.isHigh else "low"}
              for p in sorted(highs + lows, key=lambda p: p.tm)]
    active_zones = [z for z in engine.zones if z.life == 0 and z.knownT > 0]
    zones = [{"id": f"sr-{z.id}", "kind": "SR", "direction": "bearish" if z.isRes else "bullish",
              "from": z.bottom, "to": z.top, "startTime": z.knownT // 1000 - swing_offset}
             for z in active_zones]
    for area in [*engine.structure.areas, *engine.structure.active_breaks]:
        zones.append({"id": f"{area.kind}-{area.direction}-{area.start}", "kind": area.kind,
                      "direction": "bullish" if area.direction > 0 else "bearish" if area.direction < 0 else "neutral",
                      "from": area.low, "to": area.high, "startTime": area.start // 1000})
    trendlines = [{"id": f"trend-{t.id}", "direction": "bullish" if t.dir == 1 else "bearish",
                   "startTime": t.t1 // 1000 - swing_offset, "startPrice": t.price1,
                   "endTime": t.t2 // 1000 - swing_offset, "endPrice": t.price2}
                  for t in engine.trends if t.state == 0]
    events, liquidity = [], []
    for event in engine.events:
        close = event["time"] // 1000
        if event["event"] == "SWEEP":
            liquidity.append({"id": f"sweep-{close}-{event['zone_id']}", "type": "Sweep & Reclaim",
                              "side": event["side"], "price": event["price"], "time": close - swing_offset,
                              "timeframe": structure_tf, "status": "Reclaimed", "strength": round(event["strength"])})
        if event["event"] == "BREAKOUT":
            events.append({"id": event["setup"], "type": "Breakout",
                           "direction": "bullish" if event["side"] == "LONG" else "bearish",
                           "price": event["level"], "time": close - engine.tfs["B"], "detectedAt": close,
                           "confirmedAt": close, "timeframe": break_tf, "status": "Confirmed", "scope": "ASE"})
    for zone in active_zones:
        if zone.eqN < 1:
            continue
        liquidity.append({"id": f"equal-{zone.id}", "type": "EQH" if zone.isRes else "EQL",
                          "side": "buy" if zone.isRes else "sell",
                          "price": zone.top if zone.isRes else zone.bottom,
                          "time": zone.knownT // 1000 - swing_offset, "timeframe": structure_tf,
                          "status": "Resting", "strength": round(engine.zoneScore(zone))})
    breaks = [{"id": f"structure-{area.direction}-{area.start}", "type": area.kind,
               "direction": "bullish" if area.direction == 1 else "bearish",
               "price": area.high if area.direction == 1 else area.low,
               "time": area.start // 1000 - engine.tfs["B"], "detectedAt": area.start // 1000,
               "confirmedAt": area.start // 1000, "timeframe": break_tf, "status": "Confirmed", "scope": "ASE"}
              for area in engine.structure.breaks]
    last_bos = next((event for event in reversed(breaks) if event["type"] == "BOS"), None)
    last_choch = next((event for event in reversed(breaks) if event["type"] == "CHoCH"), None)
    high = engine.structure.protected.get(1)
    low = engine.structure.protected.get(-1)
    major = trend_bias([p for p in highs if p.major], [p for p in lows if p.major])
    minor = trend_bias(highs, lows)
    signals = signal_rows(engine, contract, tf)
    return {
        "analysis": {"swings": swings, "events": sorted(events + breaks, key=lambda event: event["detectedAt"])[-200:], "zones": zones, "trendlines": trendlines,
                     "liquidity": sorted(liquidity, key=lambda row: row["time"])[-200:]},
        "summary": {"majorTrend": major, "minorTrend": minor, "phase": None,
                    "lastBos": last_bos, "lastChoch": last_choch, "lastBreakout": events[-1] if events else None,
                    "protectedHigh": high.price if high else None, "protectedLow": low.price if low else None,
                    "bias": "bullish" if engine.structure.bias == 1 else "bearish" if engine.structure.bias == -1 else minor,
                    "quality": round(max(map(engine.zoneScore, active_zones)), 1) if active_zones else None},
        "signals": signals, "trades": trade_rows(engine, contract, tf),
        "analyzedThrough": {t: bars[sec][-1].time + sec for t, sec in SECONDS.items() if sec in bars},
    }
