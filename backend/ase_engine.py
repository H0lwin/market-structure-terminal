"""
ASE v4.1 - Multi-Timeframe Breakout -> Departure -> Retest -> Pin Bar -> Confirmation -> Entry engine
==================================================================================================
Python port of the analysis core of the Pine Script v6 indicator.

REMOVED (TradingView-only): boxes, lines, labels, linefills, tables / dashboard, plot(), alert(),
                            inputs for colors / display, request.security plumbing.
KEPT:                       structure (pivots / zones / trendlines / channels / scoring), breakout validation,
                            Departure, Retest (episodes), Pin Bar, Confirmation, Entry / SL / TP / risk gates,
                            context filters, outcome tracker, statistics, funnel, rejection log, event log.

DATA MODEL
  * Every stage reads its OWN feed of COMPLETED candles. Candles of all stages are merged by CLOSE time and
    replayed chronologically (ties: structure -> breakout -> departure -> retest -> pin -> confirmation).
  * Feed = list[Candle]. Build them with build_feeds() from pandas DataFrames (one per available timeframe,
    keyed by seconds). Coarser timeframes are resampled from the finest DataFrame that divides them; finer
    timeframes MUST be supplied as their own DataFrame (like intrabar data in TradingView).

NOT RUNTIME-VERIFIED AGAINST TRADINGVIEW. Scores are heuristic 0-100 values, NOT probabilities.
Entries are REFERENCE prices, not guaranteed fills.
"""
from __future__ import annotations

import logging
import math
from dataclasses import dataclass, field
from datetime import datetime
from typing import Dict, List, Optional, Tuple, Union
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd

if __package__:
    from .structure_evidence import StructureEvidence
else:
    from structure_evidence import StructureEvidence

log = logging.getLogger("ase")

# ═══════════════════════════ CONSTANTS ═══════════════════════════
S_DEP, S_RT, S_PIN, S_CONF, S_ENTRY, S_INV, S_EXP = 1, 2, 3, 4, 5, 6, 7
STATE_NAMES = {1: "DEPARTURE_WAIT", 2: "RETEST_WAIT", 3: "PIN_WAIT", 4: "CONFIRM_WAIT",
               5: "ENTRY", 6: "INVALIDATED", 7: "EXPIRED"}
ZCAP, PCAP, TRCAP, TR_EVALS, SCAP, TCAP = 40, 40, 8, 10, 30, 300
DEDUP_ATR, EQ_TOL, REDUND_ATR, NB = 0.5, 0.10, 0.5, 1024
STAGES = ["structure", "breakout", "departure", "retest", "pin", "confirmation"]


# ═══════════════════════════ SMALL HELPERS ═══════════════════════════
def isna(x) -> bool:
    return x is None or (isinstance(x, float) and math.isnan(x))


def nz(x, d=0.0):
    return d if isna(x) else x


def clamp01(x: float) -> float:
    return max(0.0, min(1.0, x))


def pround(x: float) -> int:
    return int(math.floor(x + 0.5))


def parse_tf(tf: Union[str, int, float, None]) -> int:
    """int/float -> seconds. str: '15m','4h','1d','1w','30s'; plain digit string = MINUTES (TradingView style, '240' = 4h)."""
    if tf is None:
        return 0
    if isinstance(tf, (int, float)):
        return int(tf)
    s = str(tf).strip().lower()
    if s == "":
        return 0
    if s.isdigit():
        return int(s) * 60
    unit = s[-1]
    n = int(s[:-1]) if s[:-1] else 1
    mult = {"s": 1, "m": 60, "h": 3600, "d": 86400, "w": 604800}
    if unit not in mult:
        raise ValueError(f"cannot parse timeframe {tf!r}")
    return n * mult[unit]


def tf_name(sec: int) -> str:
    if sec % 86400 == 0:
        return f"{sec // 86400}D"
    if sec % 3600 == 0:
        return f"{sec // 3600}H"
    if sec % 60 == 0:
        return f"{sec // 60}M"
    return f"{sec}s"


# ═══════════════════════════ CONFIG (= all Pine inputs that affect logic) ═══════════════════════════
@dataclass
class Config:
    # A. presets
    preset: str = "Balanced"                      # Conservative | Balanced | Aggressive
    tf_preset: str = "Manual"                     # Manual | All chart TF | HTF structure + LTF execution
    preset_htf: Union[str, int] = "4h"
    preset_ltf: Union[str, int] = "15m"
    # 0. stage timeframes ("" = chart timeframe)
    tf_struct: Union[str, int] = ""
    tf_brk: Union[str, int] = ""
    tf_dep: Union[str, int] = ""
    tf_rt: Union[str, int] = ""
    tf_pin: Union[str, int] = ""
    tf_conf: Union[str, int] = ""
    rt_detect: str = "Finest of retest / pin / confirmation"   # or "Retest timeframe"
    # 1. structure detection
    piv_len: int = 5
    major_mult: int = 3
    atr_len: int = 14
    min_swing: float = 0.8
    cluster_tol: float = 0.45
    z_min_w: float = 0.20
    z_max_w: float = 1.00
    z_min_touches: int = 2
    min_react: float = 0.6
    touch_gap: int = 8
    lookback: Optional[int] = 5000                # chart bars; None = whole data
    # 2. breakout & lifecycle
    react_win: int = 6
    brk_mode: str = "1 close + quality"                    # "N closes" | "1 close + quality"
    brk_atr: float = 0.25
    brk_confirm: int = 2
    brk_min_close: float = 0.15
    brk_min_q: int = 40
    brk_weak_mode: str = "Reset tracker"          # Reset tracker | Accept as low-quality | Retire (legacy)
    use_vol_score: bool = False
    use_brk_vol: bool = False
    brk_vol_mult: float = 1.3
    dep_win: int = 20
    retest_win: int = 40
    use_engulfing: bool = False                 # optional extension to the Pine pin-bar rules
    pin_win: int = 3
    max_age_h: float = 0.0
    broken_keep: int = 60
    z_max_age: int = 1000
    rec_half: int = 200
    flip_min_t: int = 1
    conf_bonus: float = 5.0
    conf_max: float = 10.0
    # 3. trendlines & channels
    tr_anchor_atr: float = 1.2
    tr_min_valid: int = 1
    tr_tol_atr: float = 0.30
    tr_max_viol: int = 1
    tr_max_age: int = 400
    tr_min_slope: float = 0.003
    tr_max_slope: float = 0.30
    tr_min_gap: int = 15
    tr_look: int = 14
    ch_min_w: float = 1.5
    ch_max_w: float = 12.0
    use_rising_sup: bool = True
    use_falling_res: bool = True
    use_falling_sup: bool = False
    use_rising_res: bool = False
    use_chan_brk: bool = False
    # 4. scoring
    w_touch: int = 20
    w_react: int = 25
    w_rej: int = 10
    w_struct: int = 20
    w_vol: int = 10
    w_rec: int = 5
    z_min_score: int = 40
    tr_min_score: int = 45
    mod_min: int = 50
    strong_min: int = 70
    # 7. departure & retest
    dep_min: float = 0.60
    use_dep: bool = True
    dep_atr_ref: str = "Frozen breakout"          # or "Departure TF"
    rt_near: float = 0.25
    rt_pen: float = 0.40
    hard_inv: float = 0.80
    hard_inv_mode: str = "Close"                  # Close | Wick
    max_episodes: int = 3
    rt_min_q: int = 25
    # 8. pin bar
    pin_min_rng: float = 0.60
    pin_wick_rng: float = 0.60
    pin_wick_body: float = 2.0
    pin_max_opp: float = 0.25
    pin_max_body: float = 0.35
    pin_min_loc: float = 0.60
    pin_max_dist: float = 0.35
    pin_max_pen: float = 0.40
    pin_req_dir: bool = False
    pin_req_sweep: bool = False
    pin_leg: float = 0.5
    pin_min_q: int = 50
    pin_inv_mode: str = "Wick"                    # Wick | Close
    # 9. confirmation
    conf_win: int = 3
    conf_body_min: float = 0.40
    conf_loc_min: float = 0.60
    conf_dist: float = 0.05
    conf_min_q: int = 50
    # 10. entry / stop / targets / risk gates
    sl_buf: float = 0.20
    sl_atr_ref: str = "Pin Bar TF"                # Pin Bar TF | Confirmation TF | Structure TF | Frozen breakout
    tp_mode: str = "Structure (R fallback)"       # or "R multiple"
    tp_r1: float = 1.5
    tp_r2: float = 3.0
    tp_off: float = 0.10
    tp_cap: bool = True
    use_min_rr: bool = True
    min_rr: float = 1.5
    use_risk_gates: bool = True
    max_risk_atr: float = 3.5
    min_stop_atr: float = 0.30
    max_conf_rng: float = 3.0
    entry_mode: str = "Confirmation close"        # or "Stop entry beyond Pin trigger"
    stop_entry_buf: float = 0.05
    stop_entry_exp: int = 6
    # 12. context filters (all OFF by default)
    ctx_htf_on: bool = False
    ctx_htf_tf: Union[str, int] = "4h"
    ctx_htf_len: int = 50
    ctx_slope_bars: int = 3
    ctx_sess_on: bool = False
    ctx_sess_start: int = 7
    ctx_sess_end: int = 20
    ctx_atr_on: bool = False
    ctx_atr_min: float = 0.6
    ctx_atr_max: float = 2.5
    ctx_cool_on: bool = False
    ctx_cool_h: float = 12.0
    # 13. tracker
    be_after_tp1: bool = True
    tp1_share: float = 50.0
    # misc (replaces chart context)
    mintick: float = 0.01                         # syminfo.mintick
    timezone: str = "UTC"                         # exchange timezone for the session filter
    debug: bool = False                           # log stage transitions
    debug_assert: bool = False                    # raise on timestamp invariant violation

    def __post_init__(self):
        p = 1 if self.preset == "Conservative" else (-1 if self.preset == "Aggressive" else 0)
        cl = lambda v: max(0, min(100, v))
        self.brk_min_q_e = cl(self.brk_min_q + 8 * p)
        self.pin_min_q_e = cl(self.pin_min_q + 8 * p)
        self.conf_min_q_e = cl(self.conf_min_q + 8 * p)
        self.rt_min_q_e = cl(self.rt_min_q + 8 * p)
        self.z_min_score_e = cl(self.z_min_score + 5 * p)
        self.tr_min_score_e = cl(self.tr_min_score + 5 * p)
        self.min_rr_e = max(0.5, self.min_rr + 0.3 * p)
        self.dep_min_e = max(0.1, self.dep_min + 0.1 * p)
        self.min_react_e = self.min_react
        self.min_swing_e = max(self.min_swing, self.min_react)
        self.z_max_w_e = max(self.z_max_w, self.z_min_w + 0.05)
        self.tr_max_slope_e = max(self.tr_max_slope, self.tr_min_slope + 0.01)
        self.strong_e = max(self.strong_min, self.mod_min + 1)
        self.ch_max_w_e = max(self.ch_max_w, self.ch_min_w + 0.5)
        self.hard_inv_e = max(self.hard_inv, self.rt_pen + 0.05)
        self.tp_r2_e = max(self.tp_r2, self.tp_r1 + 0.1)


def resolve_tfs(cfg: Config, chart_sec: int) -> Dict[str, int]:
    """Stage timeframes in SECONDS (same rules as the Pine script, incl. the retest-feed rule table)."""
    if cfg.tf_preset == "All chart TF":
        raw = dict(S="", B="", D="", R="", P="", C="")
    elif cfg.tf_preset == "HTF structure + LTF execution":
        raw = dict(S=cfg.preset_htf, B=cfg.preset_htf, D=cfg.preset_ltf, R=cfg.preset_ltf,
                   P=cfg.preset_ltf, C=cfg.preset_ltf)
    else:
        raw = dict(S=cfg.tf_struct, B=cfg.tf_brk, D=cfg.tf_dep, R=cfg.tf_rt, P=cfg.tf_pin, C=cfg.tf_conf)
    sec = {k: (parse_tf(v) or chart_sec) for k, v in raw.items()}
    secR0 = sec["R"]
    secFine = min(secR0, sec["P"], sec["C"])
    rt_auto = cfg.rt_detect == "Finest of retest / pin / confirmation"
    secR = secR0
    if rt_auto and sec["P"] == secFine and sec["P"] < secR0:
        secR = sec["P"]
    elif rt_auto and sec["C"] == secFine and sec["C"] < secR0:
        secR = sec["C"]
    return dict(S=sec["S"], B=sec["B"], D=sec["D"], R0=secR0, R=secR, P=sec["P"], C=sec["C"], chart=chart_sec)


# ═══════════════════════════ DATA TYPES ═══════════════════════════
@dataclass
class Candle:
    o: float
    h: float
    l: float
    c: float
    v: float
    atr: float
    t0: int     # open time (ms)
    t1: int     # close time (ms)


@dataclass
class BrkTrack:
    cnt: int = 0
    q: float = 0.0
    vol: Optional[float] = None
    lastD: float = 0.0


@dataclass
class Pivot:
    bar: int
    tm: int
    price: float
    bodyEdge: float
    isHigh: bool
    prom: float
    react: float
    rej: float
    vol: float
    atrV: float
    major: bool = False
    zid: int = -1


@dataclass
class Zone:
    id: int
    top: float
    bottom: float
    isRes: bool
    born: int
    bornT: int
    bornConfT: int
    lastTouch: int
    tb: List[int]
    knownBar: int = -1
    knownT: int = -1
    touches: int = 1
    reactSum: float = 0.0
    reactSq: float = 0.0
    rejSum: float = 0.0
    volSum: float = 0.0
    volN: int = 0
    r1: Optional[float] = None
    r2: Optional[float] = None
    p1: Optional[float] = None
    p2: Optional[float] = None
    emaR: Optional[float] = None
    emaP: Optional[float] = None
    promSum: float = 0.0
    promN: int = 1
    majorN: int = 0
    eqN: int = 0
    sweeps: int = 0
    lastSweep: int = -100000
    failedClose: int = 0
    failedConf: int = 0
    priorTouches: int = 0
    priorReact: float = 0.0
    life: int = 0                   # 0 live, 1 broken (owned by a Setup), 3 retired
    flipN: int = 0
    bt: BrkTrack = field(default_factory=BrkTrack)
    outCnt: int = 0
    pendBar: int = -1
    pendMove: float = 0.0
    pendAtr: float = 1.0
    pendRej: float = 0.0
    pendVol: float = 1.0
    pendPen: float = 0.0
    ver: int = 0
    scoreC: Optional[float] = None
    scoreIdx: int = -1
    scoreVer: int = -1


@dataclass
class Trend:
    id: int
    dir: int                        # +1 support line, -1 resistance line
    bar1: int
    t1: int
    price1: float
    bar2: int
    t2: int
    price2: float
    slopeT: float                   # price per millisecond
    slopeN: float                   # ATR per structure bar
    born: int
    bornT: int
    valid: int
    lastTouch: int
    viol: int
    violSev: float
    devAvg: float
    aSig: float
    score: float = 0.0
    state: int = 0                  # 0 active, 1 broken (owned by a Setup), 3 retired
    bt: BrkTrack = field(default_factory=BrkTrack)
    cbt: BrkTrack = field(default_factory=BrkTrack)
    failedClose: int = 0
    failedConf: int = 0
    softPen: int = 0
    pendBar: int = -1
    pendMove: float = 0.0
    pendAtr: float = 1.0
    chOff: Optional[float] = None
    chTouches: int = 0
    chBrk: int = 0
    flipN: int = 0


@dataclass
class Setup:
    id: int = 0
    key: str = ""
    srcType: int = 0                # 0 zone, 1 trendline, 2 channel boundary
    srcId: int = 0
    dir: int = 0
    lvBase: float = 0.0
    source_start: int = 0
    source_low: Optional[float] = None
    source_high: Optional[float] = None
    tm0: int = 0
    slopeT: float = 0.0
    atrB: float = 0.0               # breakout-TF ATR frozen at breakout confirmation
    nearD: float = 0.0
    penD: float = 0.0
    invD: float = 0.0
    state: int = S_DEP
    brkTO: int = 0
    brkTC: int = 0
    structQ: float = 0.0
    brkQ: float = 0.0
    brkVol: Optional[float] = None
    brkWeak: bool = False
    confl: float = 0.0
    shared: int = 0
    evidence: set[str] = field(default_factory=set)
    confirmation_volume: Optional[float] = None
    maxFav: float = 0.0
    depN: int = 0
    depTO: int = 0
    depTC: int = 0
    rtCn: int = 0
    rtEp: int = 0
    rtArmed: bool = True
    rtTO: int = 0
    rtTC: int = 0
    rtDepth: float = 0.0
    rtExt: Optional[float] = None
    rtRejBest: float = -1.0
    rtWk: float = 0.0
    rtLoc: float = 0.0
    rtDist: float = 0.0
    rtDir: float = 0.0
    rtProx: float = 0.0
    rtQ: float = 0.0
    pinN: int = 0
    pattern: Optional[str] = None
    pinTO: int = 0
    pinTC: int = 0
    pinFails: int = 0
    pinCand: int = 0
    pinQ: float = 0.0
    pinTrig: Optional[float] = None
    pinExt: Optional[float] = None
    pinInv: Optional[float] = None
    pinAtr: Optional[float] = None
    confN: int = 0
    confTO: int = 0
    confTC: int = 0
    confQ: float = 0.0
    entry: Optional[float] = None
    sl: Optional[float] = None
    tp1: Optional[float] = None
    tp2: Optional[float] = None
    tp1Src: int = 0                 # 0 R multiple, 1 structure, 2 R capped at structure
    tp2Src: int = 0                 # 0 R multiple, 1 next structure, 3 R extension beyond TP1
    risk: Optional[float] = None
    rr1: Optional[float] = None
    rr2: Optional[float] = None
    rrS: Optional[float] = None
    spaceAtr: Optional[float] = None
    reactAtr: float = 0.0
    tpBeyond: bool = False
    rej: int = 0
    rejT: int = 0
    endT: int = 0


@dataclass
class Trade:
    sid: int
    key: str
    srcType: int
    srcId: int
    dir: int
    entry: float
    sl: float
    tp1: float
    tp2: float
    risk: float
    rr1: float
    rr2: float
    entryT: int
    bucket: int
    state: int = 0                  # 0 open, 1 TP1 reached, 2 closed
    outcome: int = 0                # 1 SL, 2 TP1 then stop/BE, 3 TP1 then TP2
    resR: Optional[float] = None
    mfe: float = 0.0
    mae: float = 0.0
    bars: int = 0
    exitT: int = 0


REJ_TEXT = {
    3: "Retest too deep (episode invalid)", 5: "Invalid Pin Bar", 6: "Pin Bar too far from structure",
    7: "Pin Bar stop violated", 8: "Weak confirmation", 9: "Confirmation / entry timeout",
    10: "Insufficient risk/reward", 11: "Source structure invalidated", 12: "Setup expired",
    13: "Timeframe data unavailable (entry suppressed)", 14: "No valid Pin Bar within the wait window",
    15: "Non-standard chart type (entry disabled)", 16: "Retest episodes exhausted",
    17: "Retest ignored: price has not left the retest region", 18: "Retest quality below minimum",
    19: "Risk gate: stop too wide", 20: "Risk gate: stop too tight",
    21: "Risk gate: confirmation candle too large", 22: "Filter: HTF trend against the trade",
    23: "Filter: outside session", 24: "Filter: ATR regime", 25: "Filter: cooldown on this level", 26: "Existing signal for this position",
}


def rej_text(c: int) -> str:
    return REJ_TEXT.get(c, "-")


# ═══════════════════════════ THE ENGINE ═══════════════════════════
class ASE:
    def __init__(self, cfg: Optional[Config] = None, chart_sec: int = 60,
                 htf_ema: Optional[Tuple[np.ndarray, np.ndarray]] = None):
        """
        htf_ema: optional (t1_ms_array, ema_array) of the HTF trend-filter EMA (computed on COMPLETED HTF candles).
                 Only needed when cfg.ctx_htf_on is True; build with make_htf_ema().
        """
        self.cfg = cfg or Config()
        self.tfs = resolve_tfs(self.cfg, chart_sec)
        self.chart_ms = chart_sec * 1000
        self.secs = [self.tfs["S"], self.tfs["B"], self.tfs["D"], self.tfs["R"], self.tfs["P"], self.tfs["C"]]
        self.secR0 = self.tfs["R0"]
        self.trkSlot = int(np.argmin(self.secs))          # first slot holding the minimum
        self.htf_ema = htf_ema

        # state
        self.sIdx = -1
        self.sAtr: Optional[float] = None
        self.bH: List[float] = []
        self.bL: List[float] = []
        self.bC: List[float] = []
        self.bO: List[float] = []
        self.bA: List[float] = []
        self.bV: List[float] = []
        self.bT: List[int] = []
        self.pnH: List[float] = []
        self.pnL: List[float] = []
        self.bkVH: List[float] = []
        self.pivH: List[Pivot] = []
        self.pivL: List[Pivot] = []
        self.zones: List[Zone] = []
        self.trends: List[Trend] = []
        self.setups: List[Setup] = []
        self.finished_setups: Dict[int, Setup] = {}
        self.previous_pattern_bar = None
        self.structure = StructureEvidence()
        self.confirmation_volumes: List[float] = []
        self.last_entry_bar = -1
        self.trades: List[Trade] = []
        self.completed_trades: List[Trade] = []
        self.dbg = [0] * 32
        self.fun = [0] * 8     # 0 zones, 1 trends, 2 breakouts, 3 departures, 4 retests, 5 pins, 6 confirmations, 7 entries
        self.seq = 0
        self.entQ: List[Setup] = []
        self.events: List[dict] = []          # replaces alert()/qEv (full event log, all stages)
        self.signals: List[dict] = []         # permanent ENTRY records
        self.rjT: List[int] = []
        self.rjC: List[int] = []
        self.rjS: List[int] = []
        self.rjI: List[int] = []
        self.rjN: List[int] = []
        self.rjSC = [0] * 256
        self.cdKeys: List[str] = []
        self.cdUntil: List[int] = []
        self.stN = [0] * 10
        self.stW = [0] * 10
        self.stS = [0.0] * 10
        self.stGW = [0.0] * 10
        self.stGL = [0.0] * 10
        self.vol_ok = False
        # current candle
        self.cdO = self.cdH = self.cdL = self.cdC = self.cdV = 0.0
        self.cdA = 1.0
        self.cdT0 = self.cdT1 = 0
        self._tz = ZoneInfo(self.cfg.timezone)

    # ───────────── generic helpers ─────────────
    def bump(self, k: int):
        self.dbg[k] += 1

    def fnl(self, k: int):
        self.fun[k] += 1

    def sB(self, buf: list, off: int):
        i = self.sIdx - off
        if 0 <= off < NB and i >= 0:
            return buf[i]
        return None

    def sBt(self, off: int):
        return self.sB(self.bT, off)

    def sVolAvg(self, off: int):
        s, n = 0.0, 0
        for k in range(20):
            x = self.sB(self.bV, off + k)
            if x is not None:
                s += x
                n += 1
        return s / n if n > 0 and s > 0 else None

    def rangeLow(self, a: int, b: int):
        out = None
        if b >= a:
            for k in range(a, b + 1):
                x = self.sB(self.bL, k)
                if x is not None:
                    out = x if out is None else min(out, x)
        return out

    def rangeHigh(self, a: int, b: int):
        out = None
        if b >= a:
            for k in range(a, b + 1):
                x = self.sB(self.bH, k)
                if x is not None:
                    out = x if out is None else max(out, x)
        return out

    def pivHi(self, n: int):
        if self.sIdx < 2 * n:
            return None
        cand = self.sB(self.bH, n)
        if cand is None:
            return None
        for k in range(2 * n + 1):
            if k == n:
                continue
            x = self.sB(self.bH, k)
            if x is None:
                continue
            if k < n:
                if x > cand:
                    return None
            elif x >= cand:
                return None
        return cand

    def pivLo(self, n: int):
        if self.sIdx < 2 * n:
            return None
        cand = self.sB(self.bL, n)
        if cand is None:
            return None
        for k in range(2 * n + 1):
            if k == n:
                continue
            x = self.sB(self.bL, k)
            if x is None:
                continue
            if k < n:
                if x < cand:
                    return None
            elif x <= cand:
                return None
        return cand

    def findZone(self, zid: int) -> Optional[Zone]:
        out = None
        for z in self.zones:
            if z.id == zid:
                out = z
        return out

    def findTrend(self, tid: int) -> Optional[Trend]:
        out = None
        for t in self.trends:
            if t.id == tid:
                out = t
        return out

    @staticmethod
    def trLv(t: Trend, tm: int) -> float:
        return t.price1 + t.slopeT * (tm - t.t1)

    @staticmethod
    def lvAt(s: Setup, tm: int) -> float:
        return s.lvBase + s.slopeT * (tm - s.tm0)

    # ───────────── events / logging ─────────────
    def qEv(self, s: Setup, name: str, **extra):
        ev = {"event": name, "time": self.cdT1, "setup_id": s.id, "setup": s.key,
              "side": "LONG" if s.dir == 1 else "SHORT", "src_type": s.srcType}
        ev.update(extra)
        self.events.append(ev)

    def dbgLog(self, s: Setup, what: str):
        if self.cfg.debug:
            log.info("ASE4 #%s %s %s candle %s -> %s", s.id, what, "LONG" if s.dir == 1 else "SHORT",
                     self._fmt(self.cdT0), self._fmt(self.cdT1))

    def _fmt(self, ms: int) -> str:
        return datetime.fromtimestamp(ms / 1000, tz=self._tz).strftime("%Y-%m-%d %H:%M")

    def assertInv(self, s: Setup):
        why = ""
        if s.depTO < s.brkTC:
            why += "departure opens before breakout close; "
        if s.rtTO < s.depTC:
            why += "retest opens before departure close; "
        if s.pinTC < s.rtTC:
            why += "Pin Bar closes before retest close; "
        if s.confTO < s.pinTC:
            why += "confirmation opens before Pin Bar close; "
        if why:
            self.dbgLog(s, "INVARIANT VIOLATION: " + why)
            if self.cfg.debug_assert:
                raise RuntimeError(f"ASE4 invariant violated for setup {s.key}: {why}")

    # ───────────── zone engine ─────────────
    def sameEvent(self, z: Zone, evBar: int) -> bool:
        return any(abs(b - evBar) < self.cfg.touch_gap for b in z.tb)

    def registerTouch(self, z: Zone, evBar: int, rv: float, rej: float, vol: float, pen: float) -> bool:
        ok = not self.sameEvent(z, evBar)
        if ok:
            z.touches += 1
            z.reactSum += rv
            z.reactSq += rv * rv
            z.rejSum += rej
            z.volSum += vol
            z.volN += 1
            z.lastTouch = max(z.lastTouch, evBar)
            if z.touches == 2:
                z.r2 = rv
                z.p2 = pen
            z.emaR = rv if z.emaR is None else 0.5 * z.emaR + 0.5 * rv
            z.emaP = pen if z.emaP is None else 0.5 * z.emaP + 0.5 * pen
            z.tb.append(evBar)
            if len(z.tb) > 12:
                z.tb.pop(0)
            z.ver += 1
        return ok

    def zoneWeakness(self, z: Zone) -> float:
        w = 0.0
        if z.touches >= 4 and z.r1 is not None and z.r2 is not None and z.emaR is not None:
            baseR = (z.r1 + z.r2) / 2.0
            baseP = (nz(z.p1) + nz(z.p2)) / 2.0
            dr = clamp01((0.7 * baseR - z.emaR) / (0.7 * baseR)) if baseR > 0 else 0.0
            dp = clamp01((nz(z.emaP) - baseP - 0.15) / 0.5)
            w = max(dr, dp)
        return w

    def zoneComps(self, z: Zone):
        """returns (interactions, reaction, rejection, structure, volume, recency, penalty, score, weakness)"""
        c = self.cfg
        tn = max(1.0, z.touches)
        avgR = z.reactSum / tn
        cvR = (math.sqrt(max(0.0, z.reactSq / tn - avgR * avgR)) / avgR) if (z.touches >= 3 and avgR > 0) else 0.5
        consist = 1.0 - clamp01(cvR)
        avgV = z.volSum / z.volN if z.volN > 0 else 1.0
        avgP = z.promSum / max(1.0, z.promN)
        cT = clamp01((tn - 1.0) / 3.0)
        cR = clamp01(avgR / 3.0) * (0.6 + 0.4 * consist)
        cJ = clamp01((z.rejSum / tn) / 0.6)
        cS = 0.5 * clamp01(avgP / 4.0) + (0.3 if z.majorN > 0 else 0.0) + 0.2 * clamp01(z.priorTouches / 4.0)
        cV = clamp01(avgV - 1.0) if self.vol_ok else 0.0
        cRec = math.pow(0.5, (self.sIdx - z.lastTouch) / float(c.rec_half))
        wSum = max(1.0, c.w_touch + c.w_react + c.w_rej + c.w_struct + (c.w_vol if self.vol_ok else 0) + c.w_rec)
        raw = (c.w_touch * cT + c.w_react * cR + c.w_rej * cJ + c.w_struct * cS + c.w_vol * cV + c.w_rec * cRec) / wSum
        wk = self.zoneWeakness(z)
        ageB = self.sIdx - z.born
        pen = 15.0 * wk + (min(15.0, 15.0 * (ageB - c.z_max_age) / c.z_max_age) if ageB > c.z_max_age else 0.0)
        sc = max(0.0, min(100.0, 100.0 * raw - pen))
        return cT, cR, cJ, cS, cV, cRec, pen, sc, wk

    def zoneEvidence(self, z: Zone):
        return self.structure.around(z.bottom, z.top, -1 if z.isRes else 1, 0.25 * (self.sAtr or 0))

    def zoneScore(self, z: Zone) -> float:
        if z.scoreIdx != self.sIdx or z.scoreVer != z.ver:
            z.scoreC = self.zoneComps(z)[7]
            z.scoreIdx = self.sIdx
            z.scoreVer = z.ver
        return min(100.0, z.scoreC + 8 * len(self.zoneEvidence(z)))

    def zoneEnough(self, z: Zone) -> bool:
        return z.touches >= (self.cfg.flip_min_t if z.flipN > 0 else self.cfg.z_min_touches)

    def tryMerge(self, m: Zone, tol: float, maxW: float):
        i = len(self.zones) - 1
        while i >= 0:
            if i >= len(self.zones):
                i = len(self.zones) - 1
                continue
            o = self.zones[i]
            if (o.id != m.id and o.isRes == m.isRes and o.life == 0 and m.life == 0
                    and (o.flipN > 0) == (m.flipN > 0)):
                gap = max(max(o.bottom - m.top, m.bottom - o.top), 0.0)
                comb = max(m.top, o.top) - min(m.bottom, o.bottom)
                if gap <= tol * 0.5 and comb <= maxW:
                    inFlight = m.pendBar >= 0 or o.pendBar >= 0 or m.bt.cnt > 0 or o.bt.cnt > 0
                    shared = any(self.sameEvent(m, b) for b in o.tb)
                    if inFlight or shared:
                        self.bump(8)
                    else:
                        tMine, tOth = max(1.0, m.touches), max(1.0, o.touches)
                        m.emaR = (nz(m.emaR) * tMine + nz(o.emaR) * tOth) / (tMine + tOth)
                        m.emaP = (nz(m.emaP) * tMine + nz(o.emaP) * tOth) / (tMine + tOth)
                        m.r1 = o.r1 if m.r1 is None else (m.r1 if o.r1 is None else (m.r1 if m.born <= o.born else o.r1))
                        m.r2 = o.r2 if m.r2 is None else m.r2
                        m.p1 = o.p1 if m.p1 is None else (m.p1 if o.p1 is None else (m.p1 if m.born <= o.born else o.p1))
                        m.p2 = o.p2 if m.p2 is None else m.p2
                        m.top = max(m.top, o.top)
                        m.bottom = min(m.bottom, o.bottom)
                        m.lastTouch = max(m.lastTouch, o.lastTouch)
                        if o.born < m.born:
                            m.born, m.bornT, m.bornConfT = o.born, o.bornT, o.bornConfT
                        if m.knownBar < 0 or (o.knownBar >= 0 and o.knownBar < m.knownBar):
                            m.knownBar, m.knownT = o.knownBar, o.knownT
                        m.touches += o.touches
                        m.reactSum += o.reactSum
                        m.reactSq += o.reactSq
                        m.rejSum += o.rejSum
                        m.volSum += o.volSum
                        m.volN += o.volN
                        m.promSum += o.promSum
                        m.promN += o.promN
                        m.majorN += o.majorN
                        m.eqN += o.eqN
                        m.sweeps += o.sweeps
                        m.lastSweep = max(m.lastSweep, o.lastSweep)
                        m.failedClose += o.failedClose
                        m.failedConf += o.failedConf
                        m.priorTouches += o.priorTouches
                        m.priorReact += o.priorReact
                        m.flipN = max(m.flipN, o.flipN)
                        m.tb.extend(o.tb)
                        while len(m.tb) > 12:
                            m.tb.pop(0)
                        for p in self.pivH:
                            if p.zid == o.id:
                                p.zid = m.id
                        for p in self.pivL:
                            if p.zid == o.id:
                                p.zid = m.id
                        m.ver += 1
                        self.zones.pop(i)
                        self.bump(7)
            i -= 1

    def pruneZones(self):
        c = self.cfg
        i = len(self.zones) - 1
        while i >= 0:
            z = self.zones[i]
            idle = self.sIdx - z.lastTouch
            stale = z.life == 3 or (z.life == 0 and (
                (z.touches < c.z_min_touches and idle > c.z_max_age / 4) or idle > c.z_max_age
                or (self.sIdx - z.born > c.z_max_age * 2)))
            if stale:
                self.zones.pop(i)
            i -= 1
        while len(self.zones) > ZCAP:
            worst, ws = -1, 1e10
            for j, zj in enumerate(self.zones):
                if zj.life != 1:
                    sj = -1.0 if zj.life == 3 else self.zoneScore(zj)
                    if sj < ws:
                        ws, worst = sj, j
            if worst < 0:
                break
            self.zones.pop(worst)

    def processPivot(self, p: Pivot):
        c = self.cfg
        tol = c.cluster_tol * p.atrV
        maxW = c.z_max_w_e * p.atrV
        minW = c.z_min_w * p.atrV
        w = min(max(abs(p.price - p.bodyEdge), minW), maxW)
        zTop = p.price if p.isHigh else p.price + w
        zBot = p.price - w if p.isHigh else p.price
        m, bestD = None, 1e10
        for z in self.zones:
            if z.isRes == p.isHigh and z.life == 0:
                comb = max(z.top, zTop) - min(z.bottom, zBot)
                inBand = z.bottom - tol <= p.price <= z.top + tol
                d = abs(p.price - (z.top + z.bottom) / 2.0)
                if inBand and comb <= maxW and d < bestD:
                    bestD, m = d, z
        if m is not None:
            if m.pendBar >= 0 or m.bt.cnt > 0:
                p.zid = m.id               # in flight: link only, do not widen / count
                self.bump(26)
            else:
                zw = max(m.top - m.bottom, 0.0001)
                pen = clamp01((p.price - m.bottom) / zw if p.isHigh else (m.top - p.price) / zw)
                edgeOld = m.top if p.isHigh else m.bottom
                counted = self.registerTouch(m, p.bar, p.react, p.rej, p.vol, pen)
                if counted:
                    m.top = max(m.top, zTop)
                    m.bottom = min(m.bottom, zBot)
                    m.promSum += p.prom
                    m.promN += 1
                    if abs(p.price - edgeOld) <= EQ_TOL * p.atrV:
                        m.eqN += 1
                    m.ver += 1
                    self.tryMerge(m, tol, maxW)
                p.zid = m.id
        else:
            zNew = Zone(id=p.bar * 2 + (1 if p.isHigh else 0), top=zTop, bottom=zBot, isRes=p.isHigh,
                        born=p.bar, bornT=p.tm, bornConfT=self.cdT1, lastTouch=p.bar, tb=[p.bar], touches=1,
                        reactSum=p.react, reactSq=p.react * p.react, rejSum=p.rej, volSum=p.vol, volN=1,
                        r1=p.react, p1=0.0, emaR=p.react, emaP=0.0, promSum=p.prom, promN=1)
            self.zones.append(zNew)
            p.zid = zNew.id
            self.bump(6)
            self.fnl(0)
        self.pruneZones()

    def upgradeMajor(self, lst: List[Pivot], bar: int):
        for p in lst:
            if p.bar == bar and not p.major:
                p.major = True
                mz = self.findZone(p.zid)
                if mz is not None:
                    mz.majorN += 1
                    mz.ver += 1

    # ───────────── breakout validation (candle = cd*) ─────────────
    def bkVolAvg(self):
        n = len(self.bkVH)
        s = sum(self.bkVH)
        return s / n if n >= 5 and s > 0 else None

    def brkCandleQ(self, bdir: int, distAtr: float):
        c = self.cfg
        rng = self.cdH - self.cdL
        bodyR = abs(self.cdC - self.cdO) / rng if rng > 0 else 0.0
        loc = ((self.cdC - self.cdL) / rng if bdir == 1 else (self.cdH - self.cdC) / rng) if rng > 0 else 0.5
        va = self.bkVolAvg()
        volR = self.cdV / va if (self.vol_ok and nz(self.cdV) > 0 and va is not None) else None
        useV = c.use_vol_score and volR is not None
        cDist = clamp01(distAtr / 1.0)
        cBody = clamp01(bodyR / 0.7)
        cLoc = clamp01((loc - 0.5) / 0.4)
        cVol = 0.0 if volR is None else clamp01((volR - 0.8) / 1.2)
        q = (cDist + cBody + cLoc + (cVol if useV else 0.0)) / (4.0 if useV else 3.0)
        return 100.0 * q, volR

    @staticmethod
    def resetBrk(b: BrkTrack):
        b.cnt, b.q, b.vol, b.lastD = 0, 0.0, None, 0.0

    def trackBreak(self, b: BrkTrack, bdir: int, distOut: float, brkD: float) -> int:
        res = 0
        outside = distOut > 0
        beyond = distOut >= brkD
        if b.cnt > 0:
            if outside:
                b.cnt += 1
                b.lastD = distOut / self.cdA
                q1, vr1 = self.brkCandleQ(bdir, distOut / self.cdA)
                if q1 > b.q:
                    b.q = q1
                if vr1 is not None:
                    b.vol = vr1 if b.vol is None else max(b.vol, vr1)
                res = 1
            else:
                self.resetBrk(b)
                res = 2
        elif beyond:
            b.cnt = 1
            b.lastD = distOut / self.cdA
            q0, vr0 = self.brkCandleQ(bdir, distOut / self.cdA)
            b.q, b.vol = q0, vr0
            res = 1
        elif outside:
            self.bump(11)
        return res

    def brkVerdict(self, b: BrkTrack) -> int:
        """0 pending, 1 confirmed, 2 slow AND (distance or volume failed), 3 slow, only QUALITY failed"""
        c = self.cfg
        v = 0
        if b.cnt >= c.brk_confirm:
            volPass = (not c.use_brk_vol) or (not self.vol_ok) or b.vol is None or b.vol >= c.brk_vol_mult
            distPass = b.lastD >= c.brk_min_close
            qPass = b.q >= c.brk_min_q_e
            if qPass and volPass and distPass:
                v = 1
            elif b.cnt >= c.brk_confirm + 3:
                v = 3 if (volPass and distPass and not qPass) else 2
        return v

    def brkEval(self, b: BrkTrack, bdir: int, distOut: float, brkD: float) -> Tuple[int, bool]:
        c = self.cfg
        vd, failed = 0, False
        if c.brk_mode == "1 close + quality":
            if distOut >= brkD:
                q0, vr0 = self.brkCandleQ(bdir, distOut / self.cdA)
                volPass = (not c.use_brk_vol) or (not self.vol_ok) or vr0 is None or vr0 >= c.brk_vol_mult
                distPass = distOut / self.cdA >= c.brk_min_close
                if q0 >= c.brk_min_q_e and volPass and distPass:
                    b.cnt, b.q, b.vol, b.lastD = 1, q0, vr0, distOut / self.cdA
                    vd = 1
                else:
                    self.bump(11)
            elif distOut > 0:
                self.bump(11)
        else:
            res = self.trackBreak(b, bdir, distOut, brkD)
            failed = res == 2
            if b.cnt > 0:
                vd = self.brkVerdict(b)
        return vd, failed

    # ───────────── setup helpers ─────────────
    def slopeSuit(self, sn: float) -> float:
        lo, hi = self.cfg.tr_min_slope, self.cfg.tr_max_slope_e
        span = max(hi - lo, 0.000001)
        a1 = lo + 0.20 * span
        a2 = hi - 0.40 * span
        out = 1.0
        if sn <= lo or sn >= hi:
            out = 0.0
        elif sn < a1:
            out = (sn - lo) / (a1 - lo)
        elif sn > a2:
            out = (hi - sn) / (hi - a2)
        return clamp01(out)

    def trendScore(self, t: Trend) -> float:
        cA = t.aSig
        cV = clamp01(t.valid / 3.0)
        cP = 1.0 - clamp01(t.devAvg) if t.valid > 0 else 0.0
        cS = self.slopeSuit(t.slopeN)
        cI = 1.0 - clamp01((t.viol + 0.5 * t.softPen) / (self.cfg.tr_max_viol + 2.0))
        pen = min(20.0, t.violSev * 4.0)
        return max(0.0, min(100.0, 100.0 * (0.30 * cA + 0.35 * cV + 0.15 * cP + 0.10 * cS + 0.10 * cI) - pen))

    def trEnough(self, t: Trend) -> bool:
        return t.flipN == 0 or t.valid >= max(1, self.cfg.tr_min_valid)

    def oppStruct(self, d: int, entry: float, tm: int, tolE: float):
        """PRICES: (near edge of nearest opposing structure, its far edge, near edge of the next structure beyond it)"""
        c = self.cfg
        nA: List[float] = []
        fA: List[float] = []
        for z in self.zones:
            if z.life == 0 and self.zoneEnough(z) and self.zoneScore(z) >= c.z_min_score_e:
                if d == 1 and z.isRes and z.top > entry:
                    nA.append(z.bottom - entry)
                    fA.append(z.top - entry)
                elif d == -1 and (not z.isRes) and z.bottom < entry:
                    nA.append(entry - z.top)
                    fA.append(entry - z.bottom)
        for t in self.trends:
            if t.state == 0 and t.dir == -d and self.trEnough(t) and self.trendScore(t) >= c.tr_min_score_e:
                dT = d * (self.trLv(t, tm) - entry)
                if dT >= -tolE:
                    nA.append(dT)
                    fA.append(dT)
        n1 = f1 = n2 = None
        if nA:
            i1 = 0
            for ii in range(1, len(nA)):
                if nA[ii] < nA[i1]:
                    i1 = ii
            n1, f1 = nA[i1], fA[i1]
            best = None
            for j in range(len(nA)):
                if j != i1 and nA[j] > f1:
                    if best is None or nA[j] < best:
                        best = nA[j]
            n2 = best
        return (None if n1 is None else entry + d * n1,
                None if f1 is None else entry + d * f1,
                None if n2 is None else entry + d * n2)

    # rejection log
    def logRej(self, sid: int, stage: int, code: int):
        n = len(self.rjI)
        if n > 0 and self.rjI[-1] == sid and self.rjS[-1] == stage and self.rjC[-1] == code:
            self.rjN[-1] += 1
            self.rjT[-1] = self.cdT1
        else:
            self.rjT.append(self.cdT1)
            self.rjC.append(code)
            self.rjS.append(stage)
            self.rjI.append(sid)
            self.rjN.append(1)
            while len(self.rjI) > 10:
                for lst in (self.rjT, self.rjC, self.rjS, self.rjI, self.rjN):
                    lst.pop(0)
            if 0 <= stage <= 7 and 0 <= code < 32:
                self.rjSC[stage * 32 + code] += 1

    def setRej(self, s: Setup, code: int):
        s.rej = code
        s.rejT = self.cdT1
        self.logRej(s.id, s.state, code)

    def topReason(self, st: int) -> str:
        bestC = bestN = 0
        for c in range(1, 32):
            n = self.rjSC[st * 32 + c]
            if n > bestN:
                bestN, bestC = n, c
        return f"{rej_text(bestC)} ({bestN})" if bestN > 0 else "-"

    # open setup: 1 created, 2 merged into an existing ACTIVE setup (confluence bonus), 0 refused
    def openSetup(self, srcType, srcId, bdir, lvBase, slopeT, w, structQ, bQ, bVol, weak, area=None, evidence=()) -> int:
        c = self.cfg
        res = 1
        for s in self.setups:
            if s.state < S_ENTRY and s.dir == bdir and abs(self.lvAt(s, self.cdT1) - lvBase) <= DEDUP_ATR * self.cdA:
                additions = set(evidence) | {("Horizontal level", "Trendline", "Channel", area.kind if area else "BOS")[srcType]}
                if additions <= s.evidence:
                    return 2
                s.evidence.update(additions)
                s.shared += 1
                if s.confl < c.conf_max:
                    add = min(c.conf_bonus, c.conf_max - s.confl)
                    s.confl += add
                    s.structQ = min(100.0, s.structQ + add)
                res = 2
                self.bump(12)
                break
        if res == 1 and len(self.setups) >= SCAP:
            ev = -1
            for i, s in enumerate(self.setups):
                if s.state >= S_ENTRY:
                    ev = i
                    break
            if ev >= 0:
                self.setups.pop(ev)
            else:
                res = 0
                self.bump(21)
        if res == 1:
            a = self.cdA
            nearD = c.rt_near * a
            penD = min(c.rt_pen * a, max(w, 0.3 * a)) if srcType in (0, 3) else c.rt_pen * a
            invD = max(c.hard_inv_e * a, penD + 0.05 * a)
            self.seq += 1
            sid = self.seq
            k = f"{srcType}:{srcId}:{bdir}:{self.cdT1}:{sid}"
            ns = Setup(id=sid, key=k, srcType=srcType, srcId=srcId, dir=bdir, lvBase=lvBase, tm0=self.cdT1,
                       slopeT=slopeT, atrB=a, nearD=nearD, penD=penD, invD=invD,
                       state=S_DEP if c.use_dep else S_RT, brkTO=self.cdT0, brkTC=self.cdT1,
                       structQ=structQ, brkQ=bQ, brkVol=bVol, brkWeak=weak,
                       evidence=set(evidence) | {("Horizontal level", "Trendline", "Channel", area.kind if area else "BOS")[srcType]})
            if srcType == 0:
                zone = self.findZone(srcId)
                if zone is not None:
                    ns.source_start = max(zone.knownT, zone.bornConfT)
                    ns.source_low, ns.source_high = zone.bottom, zone.top
            elif area is not None:
                ns.source_start = area.start
                ns.source_low, ns.source_high = area.low, area.high
            else:
                trend = self.findTrend(srcId)
                if trend is not None:
                    ns.source_start = trend.bornT
            if not c.use_dep:
                ns.depTO = self.cdT1
                ns.depTC = self.cdT1
                ns.rtArmed = True
            self.setups.append(ns)
            self.bump(10)
            self.fnl(2)
            self.qEv(ns, "BREAKOUT", brk_quality=round(bQ, 1), structure_quality=round(structQ, 1), weak=weak,
                     level=lvBase)
            self.dbgLog(ns, "BREAKOUT")
        return res

    def flipZoneEpoch(self, z: Zone, seed: int, rv: float, pn: float, rejSeed: float):
        z.priorTouches += z.touches
        z.priorReact += z.reactSum
        z.isRes = not z.isRes
        z.flipN += 1
        z.life = 0
        z.failedConf = 0
        z.touches = seed
        z.reactSum = seed * rv
        z.reactSq = seed * rv * rv
        z.rejSum = seed * rejSeed
        z.volSum = seed * 1.0
        z.volN = seed
        z.r1 = rv if seed > 0 else None
        z.r2 = None
        z.p1 = pn if seed > 0 else None
        z.p2 = None
        z.emaR = rv if seed > 0 else None
        z.emaP = pn if seed > 0 else None
        z.tb.clear()
        if seed > 0:
            z.tb.append(self.sIdx)
        z.lastTouch = self.sIdx
        z.outCnt = 0
        z.pendBar = -1
        z.ver += 1
        self.resetBrk(z.bt)

    def flipTrendEpoch(self, t: Trend):
        t.dir = -t.dir
        t.flipN += 1
        t.state = 0
        t.valid = 0
        t.viol = 0
        t.violSev = 0.0
        t.softPen = 0
        t.devAvg = 1.0
        t.lastTouch = self.sIdx
        t.failedConf = 0
        t.pendBar = -1
        t.chOff = None
        t.chBrk = 0
        self.resetBrk(t.bt)
        self.resetBrk(t.cbt)
        t.score = self.trendScore(t)

    def closeSource(self, s: Setup):
        if s.srcType == 0:
            z = self.findZone(s.srcId)
            if z is not None and z.life == 1:
                if s.state == S_ENTRY:
                    rv = max(self.cfg.min_react_e, s.reactAtr)
                    pn = min(1.0, s.rtDepth * s.atrB / max(z.top - z.bottom, 0.0001))
                    self.flipZoneEpoch(z, 1, rv, pn, s.pinQ / 100.0)
                elif s.state == S_EXP:
                    self.flipZoneEpoch(z, 0, 0.0, 0.0, 0.0)
                elif s.state == S_INV:
                    z.life = 0
                    z.failedConf += 1
                    z.outCnt = 0
                    z.pendBar = -1
                    self.resetBrk(z.bt)
                    if z.failedConf >= 2:
                        z.life = 3
                else:
                    z.life = 3
        elif s.srcType == 1:
            t = self.findTrend(s.srcId)
            if t is not None and t.state == 1:
                if s.state == S_INV:
                    t.state = 0
                    t.failedConf += 1
                    self.resetBrk(t.bt)
                    if t.failedConf >= 2:
                        t.state = 3
                elif s.state == S_EXP:
                    self.flipTrendEpoch(t)
                else:
                    t.state = 3
        # srcType 2 (channel boundary): dissolved when the setup opened; nothing to restore

    def pruneSetups(self):
        c = self.cfg
        i = len(self.setups) - 1
        while i >= 0:
            s = self.setups[i]
            if s.state >= S_ENTRY and self.cdT1 - s.endT > c.broken_keep * self.chart_ms:
                self.setups.pop(i)
            i -= 1
        while len(self.trades) > TCAP and self.trades[0].state == 2:
            self.trades.pop(0)

    def auditOwnership(self):
        for z in self.zones:
            if z.life == 1:
                owned = any(s.srcType == 0 and s.srcId == z.id and s.state < S_ENTRY for s in self.setups)
                if not owned:
                    z.life = 3
                    self.bump(22)
        for t in self.trends:
            if t.state == 1:
                owned = any(s.srcType == 1 and s.srcId == t.id and s.state < S_ENTRY for s in self.setups)
                if not owned:
                    t.state = 3
                    self.bump(22)

    def endSetup(self, s: Setup, st: int, code: int):
        self.setRej(s, code)           # logged BEFORE the state change (stage = the stage that failed)
        s.state = st
        s.endT = self.cdT1
        self.finished_setups[s.id] = s
        self.qEv(s, "INVALIDATED" if st == S_INV else "EXPIRED", reason=rej_text(code))
        self.dbgLog(s, "INVALIDATED" if st == S_INV else "EXPIRED")
        self.closeSource(s)

    def endEpisode(self, s: Setup):
        s.state = S_RT
        s.rtArmed = False
        if s.rtEp >= self.cfg.max_episodes:
            self.endSetup(s, S_EXP, 16)
        else:
            s.pattern = None
            s.pinTC = 0
            s.pinTrig = None

    def hardDead(self, s: Setup, sgnT: float, cdS: float) -> bool:
        if s.srcType == 3 and s.source_low is not None and s.source_high is not None:
            far_edge = s.source_low if s.dir == 1 else s.source_high
            if s.dir * (self.cdC - far_edge) < 0:
                return True
        return sgnT < -s.invD if self.cfg.hard_inv_mode == "Wick" else cdS < -s.invD

    def ageExpired(self, s: Setup) -> bool:
        return self.cfg.max_age_h > 0 and (self.cdT1 - s.brkTC) > self.cfg.max_age_h * 3600000

    # ───────────── pin bar / retest / confirmation / trade ─────────────
    def pinEval(self, d: int, lvNow: float, atrB: float):
        c = self.cfg
        a = self.cdA
        oN, cN = d * self.cdO, d * self.cdC
        hN = self.cdH if d == 1 else -self.cdL
        lN = self.cdL if d == 1 else -self.cdH
        rng = hN - lN
        body = abs(cN - oN)
        lowW = min(oN, cN) - lN
        upW = hN - max(oN, cN)
        gap = lN - d * lvNow
        status, code, q = 0, 0, 0.0
        if rng > 0 and a > 0:
            wr = lowW / rng
            cand = wr >= 0.5 * c.pin_wick_rng and lowW > upW and rng >= 0.5 * c.pin_min_rng * a
            if cand:
                status = 1
                br = body / rng
                loc = (cN - lN) / rng
                hh = None
                prevLow = None
                n = len(self.pnH)
                if n > 0:
                    prevLow = self.pnL[n - 1] if d == 1 else -self.pnH[n - 1]
                    for k in range(min(5, n - 1) + 1):
                        hv = self.pnH[n - 1 - k] if d == 1 else -self.pnL[n - 1 - k]
                        hh = hv if hh is None else max(hh, hv)
                if gap > c.pin_max_dist * atrB:
                    code = 6
                elif -gap > c.pin_max_pen * atrB:
                    code = 3
                elif (rng < c.pin_min_rng * a or wr < c.pin_wick_rng or lowW < c.pin_wick_body * body
                      or upW > c.pin_max_opp * rng or br > c.pin_max_body or loc < c.pin_min_loc
                      or (c.pin_req_dir and cN <= oN)
                      or (c.pin_req_sweep and (prevLow is None or lN > prevLow))
                      or hh is None or hh - lN < c.pin_leg * a):
                    code = 5
                else:
                    cW = clamp01((wr - c.pin_wick_rng) / max(1.0 - c.pin_wick_rng, 0.01))
                    cB = clamp01(1.0 - br / max(c.pin_max_body, 0.01))
                    cL = clamp01((loc - c.pin_min_loc) / max(1.0 - c.pin_min_loc, 0.01))
                    cR = clamp01((cN - lN) / a)
                    cP = 1.0 - clamp01(abs(gap) / (max(c.pin_max_dist, c.pin_max_pen) * atrB + 0.0000001))
                    q = 100.0 * (0.25 * cW + 0.15 * cB + 0.20 * cL + 0.20 * cR + 0.20 * cP)
                    if q < c.pin_min_q_e:
                        code = 5
                    else:
                        status = 2
        return status, code, q

    def engulfingQuality(self, d: int, level: float, atr: float):
        previous = self.previous_pattern_bar
        if previous is None or previous[0] != self.cdT0:
            return None
        c = self.cfg
        prior_open, prior_close = d * previous[1], d * previous[2]
        current_open, current_close = d * self.cdO, d * self.cdC
        body = current_close - current_open
        if prior_open <= prior_close or body <= prior_open - prior_close:
            return None
        if current_open > prior_close or current_close < prior_open or current_close <= d * level:
            return None
        extreme = self.cdL if d == 1 else -self.cdH
        gap = extreme - d * level
        if not -c.pin_max_pen * atr <= gap <= c.pin_max_dist * atr:
            return None
        span = self.cdH - self.cdL
        if span <= 0 or span < c.pin_min_rng * self.cdA:
            return None
        if c.pin_req_sweep and extreme > (previous[4] if d == 1 else -previous[3]):
            return None
        quality = 100 * (0.40 * clamp01(body / span) +
                         0.35 * clamp01((current_close - extreme) / span) +
                         0.25 * (1 - clamp01(abs(gap) / max(atr, c.mintick))))
        return quality if quality >= c.pin_min_q_e else None

    def confEval(self, d: int, trig: float):
        c = self.cfg
        rng = self.cdH - self.cdL
        dist = d * (self.cdC - trig) / self.cdA
        bodyR = max(0.0, d * (self.cdC - self.cdO)) / rng if rng > 0 else 0.0
        loc = ((self.cdC - self.cdL if d == 1 else self.cdH - self.cdC) / rng) if rng > 0 else 0.0
        q = 100.0 * (clamp01(dist / 0.5) + clamp01(bodyR / 0.7) + clamp01((loc - 0.5) / 0.4)) / 3.0
        beyond = dist > 0
        ok = (beyond and dist >= c.conf_dist and bodyR >= c.conf_body_min and loc >= c.conf_loc_min
              and q >= c.conf_min_q_e)
        return beyond, ok, q

    def retestComps(self, d: int, lvS: float, s: Setup):
        oN, cN = d * self.cdO, d * self.cdC
        hN = self.cdH if d == 1 else -self.cdL
        lN = self.cdL if d == 1 else -self.cdH
        rng = hN - lN
        wk = loc = dist = dr = prox = 0.0
        if rng > 0 and self.cdA > 0:
            lowW = min(oN, cN) - lN
            wk = clamp01((lowW / rng) / 0.6)
            loc = clamp01(((cN - lN) / rng - 0.5) / 0.4)
            dist = clamp01((cN - lN) / self.cdA / 0.8)
            dr = clamp01(max(0.0, cN - oN) / rng / 0.6)
            prox = 1.0 - clamp01(abs(lN - d * lvS) / max(s.nearD + s.penD, 0.0000001))
        sc = 0.25 * wk + 0.25 * loc + 0.15 * dist + 0.15 * dr + 0.20 * prox
        return sc, wk, loc, dist, dr, prox

    def retestQuality(self, s: Setup) -> float:
        cDep = clamp01(s.maxFav / (2.0 * s.atrB)) if self.cfg.use_dep else 0.5
        cDepth = 1.0 - clamp01(s.rtDepth / max(s.penD / s.atrB, 0.0001))
        return 100.0 * (0.15 * cDep + 0.20 * cDepth + 0.65 * max(s.rtRejBest, 0.0))

    def slAtrFor(self, s: Setup) -> float:
        r = self.cfg.sl_atr_ref
        a = self.cdA if r == "Confirmation TF" else (self.sAtr if r == "Structure TF" else (
            s.atrB if r == "Frozen breakout" else s.pinAtr))
        return s.atrB if (isna(a) or a <= 0) else a

    def stopLevel(self, s: Setup) -> float:
        """the ONE stop definition: used by the Pin invalidation test AND by the trade"""
        return s.pinExt - s.dir * self.cfg.sl_buf * self.slAtrFor(s)

    # cooldown
    def coolActive(self, srcType: int, srcId: int) -> bool:
        k = f"{srcType}:{srcId}"
        return any(kk == k and u > self.cdT1 for kk, u in zip(self.cdKeys, self.cdUntil))

    def setCool(self, srcType: int, srcId: int, untilT: int):
        self.cdKeys.append(f"{srcType}:{srcId}")
        self.cdUntil.append(untilT)
        while len(self.cdKeys) > 60:
            self.cdKeys.pop(0)
            self.cdUntil.pop(0)

    def htf_values(self):
        """EMA of the last COMPLETED HTF candle and of the candle ctx_slope_bars earlier (non-repainting)."""
        if self.htf_ema is None:
            return None, None
        t1s, ema = self.htf_ema
        i = int(np.searchsorted(t1s, self.cdT1, side="right")) - 1
        j = i - self.cfg.ctx_slope_bars
        if i < 0 or j < 0 or np.isnan(ema[i]) or np.isnan(ema[j]):
            return None, None
        return float(ema[i]), float(ema[j])

    def ctxGate(self, s: Setup) -> int:
        """0 = pass, otherwise a rejection code. All filters OFF by default."""
        c = self.cfg
        code, d = 0, s.dir
        if c.ctx_htf_on:
            e1, e2 = self.htf_values()
            if e1 is not None and e2 is not None:
                up, dn = e1 > e2, e1 < e2
                if (d == 1 and not up) or (d == -1 and not dn):
                    code = 22
        if code == 0 and c.ctx_sess_on:
            h = datetime.fromtimestamp(self.cdT1 / 1000, tz=self._tz).hour
            inS = (c.ctx_sess_start <= h < c.ctx_sess_end) if c.ctx_sess_start < c.ctx_sess_end \
                else (h >= c.ctx_sess_start or h < c.ctx_sess_end)
            if not inS:
                code = 23
        if code == 0 and c.ctx_atr_on:
            sm, n = 0.0, 0
            for k in range(50):
                x = self.sB(self.bA, k)
                if x is not None:
                    sm += x
                    n += 1
            if n > 0 and sm > 0 and self.sAtr is not None:
                ratio = self.sAtr / (sm / n)
                if ratio < c.ctx_atr_min or ratio > c.ctx_atr_max:
                    code = 24
        if code == 0 and c.ctx_cool_on and self.coolActive(s.srcType, s.srcId):
            code = 25
        if code != 0:
            self.bump(31)
        return code

    def calcTrade(self, s: Setup, entryPx: float) -> bool:
        """Entry price is a REFERENCE (confirmation close, or the stop-entry price). All values in price units."""
        c = self.cfg
        ok = False
        d = s.dir
        entry = entryPx
        sl = self.stopLevel(s)
        risk = d * (entry - sl)
        if risk > 0:
            riskA = risk / s.atrB
            rngA = (self.cdH - self.cdL) / self.cdA
            if c.use_risk_gates and riskA > c.max_risk_atr:
                self.setRej(s, 19)
                self.bump(28)
            elif c.use_risk_gates and riskA < c.min_stop_atr:
                self.setRej(s, 20)
                self.bump(29)
            elif c.use_risk_gates and rngA > c.max_conf_rng:
                self.setRej(s, 21)
                self.bump(30)
            else:
                tR1 = entry + d * c.tp_r1 * risk
                tR2 = entry + d * c.tp_r2_e * risk
                n1, f1, n2 = self.oppStruct(d, entry, self.cdT1, 0.2 * self.cdA)
                st1 = st1Rew = st2 = rrS = None
                if n1 is not None:
                    st1 = n1 - d * c.tp_off * self.cdA
                    st1Rew = max(0.0, d * (st1 - entry))
                    rrS = st1Rew / risk
                if n2 is not None:
                    st2 = n2 - d * c.tp_off * self.cdA
                passed = not (c.use_min_rr and rrS is not None and rrS < c.min_rr_e)
                if passed:
                    haveS1 = st1 is not None and st1Rew > 0
                    structMode = c.tp_mode == "Structure (R fallback)" and haveS1
                    t1 = st1 if structMode else tR1
                    src1 = 1 if structMode else 0
                    if c.tp_cap and haveS1 and d * (t1 - st1) > 0:
                        t1 = st1
                        src1 = 2
                    # TP2 = NEXT structure beyond TP1 (>= minSep further), else R multiple, else extension beyond TP1
                    minSep = max(0.25 * risk, 0.1 * self.cdA)
                    t2, src2 = tR2, 0
                    if c.tp_cap and st2 is not None and d * (st2 - t1) >= minSep:
                        t2, src2 = st2, 1
                    if d * (t2 - t1) < minSep:
                        t2 = t1 + d * max(minSep, risk * max(c.tp_r2_e - c.tp_r1, 0.5))
                        src2 = 3
                    s.tpBeyond = st1 is not None and (st1Rew <= 0 or d * (t1 - st1) > 0 or
                                                      (src2 != 1 and d * (t2 - st1) > 0))
                    s.entry, s.sl, s.risk = entry, sl, risk
                    s.tp1, s.tp2, s.tp1Src, s.tp2Src = t1, t2, src1, src2
                    s.rr1 = d * (t1 - entry) / risk
                    s.rr2 = d * (t2 - entry) / risk
                    s.rrS = rrS
                    s.spaceAtr = None if n1 is None else max(0.0, d * (n1 - entry) / self.cdA)
                    ok = True
                else:
                    self.setRej(s, 10)
                    self.bump(20)
        else:
            self.setRej(s, 10)
            self.bump(20)
        return ok

    # ───────────── trendline engine (time-based) ─────────────
    def evalTrend(self, a: Pivot, b: Pivot, dr: int, sgn: int) -> Optional[Trend]:
        c = self.cfg
        out = None
        age = max(0, self.sIdx - a.bar)
        atrAvg = (a.atrV + b.atrV) / 2.0
        slopeT = (b.price - a.price) / max(b.tm - a.tm, 1)
        secS = self.tfs["S"]
        slopeN = abs(slopeT) * secS * 1000.0 / atrAvg
        if slopeN < c.tr_min_slope or slopeN > c.tr_max_slope_e:
            self.bump(0)
            return None
        valid = viol = 0
        violSev = devSum = 0.0
        lastC = a.bar
        curCd = 0.0
        curTol = c.tr_tol_atr * nz(self.sAtr, atrAvg)
        for off in range(age, -1, -1):
            bb = self.sIdx - off
            tb = nz(self.sBt(off), a.tm)
            lv = a.price + slopeT * (tb - a.tm)
            atrB = nz(self.sB(self.bA, off), atrAvg)
            tolB = c.tr_tol_atr * atrB
            ex = self.sB(self.bL, off) if dr == 1 else self.sB(self.bH, off)
            cd = dr * (self.sB(self.bC, off) - lv)
            ed = dr * (ex - lv)
            isAnchor = bb == a.bar or bb == b.bar
            nearAnchor = abs(bb - a.bar) < c.touch_gap or abs(bb - b.bar) < c.touch_gap
            if isAnchor:
                lastC = bb
            elif cd < -tolB:
                viol += 1
                violSev += (-cd / atrB)
            elif (not nearAnchor) and abs(ed) <= tolB and cd >= 0 and bb - lastC >= c.touch_gap and off >= c.react_win:
                mv = 0.0
                for k in range(c.react_win + 1):
                    lvk = a.price + slopeT * (nz(self.sBt(off - k), tb) - a.tm)
                    farD = (self.sB(self.bH, off - k) - lvk) if dr == 1 else (lvk - self.sB(self.bL, off - k))
                    mv = max(mv, farD)
                if mv / atrB >= c.min_react_e:
                    valid += 1
                    devSum += abs(ed) / tolB
                    lastC = bb
            if off == 0:
                curCd = cd
            if viol > c.tr_max_viol:
                break
        if viol > c.tr_max_viol:
            self.bump(1)
        elif curCd < -curTol:
            self.bump(3)
        elif valid < c.tr_min_valid:
            self.bump(2)
        else:
            sig = min(1.0, (min(a.prom / 3.0, 1.0) + min(b.prom / 3.0, 1.0)) / 2.0 + (0.2 if (a.major or b.major) else 0.0))
            t = Trend(id=self.sIdx * 4 + (2 if dr == 1 else 0) + (1 if sgn == 1 else 0), dir=dr, bar1=a.bar,
                      t1=a.tm, price1=a.price, bar2=b.bar, t2=b.tm, price2=b.price, slopeT=slopeT, slopeN=slopeN,
                      born=self.sIdx, bornT=self.cdT1, valid=valid, lastTouch=lastC, viol=viol, violSev=violSev,
                      devAvg=devSum / valid if valid > 0 else 1.0, aSig=sig)
            t.score = self.trendScore(t)
            if t.score >= c.tr_min_score_e:
                out = t
            else:
                self.bump(4)
        return out

    def genTrends(self, lst: List[Pivot], dr: int, sgn: int) -> Optional[Trend]:
        c = self.cfg
        best = None
        n = len(lst)
        if n >= 2:
            pNew = lst[n - 1]
            first = max(0, n - c.tr_look)
            tolP = c.tr_tol_atr * pNew.atrV
            ci, cj, cp = [], [], []
            for j in range(first + 1, n):
                pb = lst[j]
                if pb.prom >= c.tr_anchor_atr or pb.major:
                    for i in range(first, j):
                        pa = lst[i]
                        okG = ((pa.prom >= c.tr_anchor_atr or pa.major)
                               and (pb.price > pa.price if sgn == 1 else pb.price < pa.price)
                               and pb.bar - pa.bar >= c.tr_min_gap and self.sIdx - pa.bar <= c.tr_max_age)
                        if okG:
                            sl = (pb.price - pa.price) / max(pb.tm - pa.tm, 1)
                            useful = j == n - 1
                            if not useful:
                                lvP = pa.price + sl * (pNew.tm - pa.tm)
                                useful = abs(pNew.price - lvP) <= tolP and pNew.bar - pb.bar >= c.touch_gap
                            if useful:
                                pc = 0
                                for m in range(first, n):
                                    if m != i and m != j:
                                        pm = lst[m]
                                        if (pm.bar > pa.bar and abs(pm.bar - pa.bar) >= c.touch_gap
                                                and abs(pm.bar - pb.bar) >= c.touch_gap):
                                            lvm = pa.price + sl * (pm.tm - pa.tm)
                                            if abs(pm.price - lvm) <= c.tr_tol_atr * pm.atrV:
                                                pc += 1
                                ci.append(i)
                                cj.append(j)
                                cp.append(2.0 * pc + min(pa.prom, 4.0) + min(pb.prom, 4.0)
                                          + (1.0 if pa.major else 0.0) + (1.0 if pb.major else 0.0))
            evals = 0
            while evals < TR_EVALS and cp:
                bi, bv = 0, -1.0
                for q, v in enumerate(cp):
                    if v > bv:
                        bv, bi = v, q
                ea, eb = lst[ci[bi]], lst[cj[bi]]
                ci.pop(bi)
                cj.pop(bi)
                cp.pop(bi)
                evals += 1
                t = self.evalTrend(ea, eb, dr, sgn)
                if t is not None and (best is None or t.score > best.score):
                    best = t
        return best

    def buildChannel(self, t: Trend, opp: List[Pivot]):
        c = self.cfg
        sAtr = self.sAtr
        tolC = 0.75 * c.tr_tol_atr * sAtr
        offs, obar = [], []
        for q in opp:
            if q.bar >= t.bar1 and (q.prom >= c.tr_anchor_atr * 0.7 or q.major):
                o = t.dir * (q.price - self.trLv(t, q.tm))
                if o > 0:
                    offs.append(o)
                    obar.append(q.bar)
        m = len(offs)
        if m >= 2:
            bestOff, bestCnt = None, 0
            for i in range(m):
                o1 = offs[i]
                cnt, sm, bMin, bMax = 0, 0.0, 1000000, -1
                for j in range(m):
                    if abs(offs[j] - o1) <= tolC:
                        cnt += 1
                        sm += offs[j]
                        bMin = min(bMin, obar[j])
                        bMax = max(bMax, obar[j])
                if cnt >= 2 and bMax - bMin >= c.tr_min_gap and (cnt > bestCnt or (cnt == bestCnt and o1 > bestOff)):
                    bestCnt, bestOff = cnt, sm / cnt
            if bestCnt >= 2:
                outl = sum(1 for k in range(m) if offs[k] > bestOff + tolC)
                wAtr = bestOff / sAtr
                if outl == 0 and c.ch_min_w <= wAtr <= c.ch_max_w_e:
                    t.chOff = bestOff
                    t.chTouches = bestCnt

    def isRedundant(self, a: Trend, b: Trend) -> bool:
        if a.dir != b.dir:
            return False
        tb0 = max(a.t1, b.t1)
        ln = self.cdT1 - tb0
        sumD = maxD = 0.0
        for k in range(5):
            x = tb0 + pround(ln * k / 4.0)
            d = abs(self.trLv(a, x) - self.trLv(b, x))
            sumD += d
            maxD = max(maxD, d)
        tolR = REDUND_ATR * self.sAtr
        return sumD / 5.0 <= tolR and maxD <= 1.6 * tolR

    def addTrend(self, t: Trend) -> bool:
        keep = True
        for o in self.trends:
            if o.state == 0 and self.isRedundant(o, t) and self.trendScore(o) >= t.score - 2.0:
                keep = False
        if not keep:
            self.bump(5)
        else:
            i = len(self.trends) - 1
            while i >= 0:
                o2 = self.trends[i]
                if o2.state == 0 and self.isRedundant(o2, t):
                    self.trends.pop(i)
                i -= 1
            self.trends.append(t)
            self.fnl(1)
            cnt = sum(1 for q in self.trends if q.dir == t.dir and q.state == 0)
            while cnt > TRCAP:
                wi, ws = -1, 1e10
                for j, q2 in enumerate(self.trends):
                    if q2.dir == t.dir and q2.state == 0 and self.trendScore(q2) < ws:
                        ws, wi = self.trendScore(q2), j
                if wi >= 0:
                    self.trends.pop(wi)
                cnt -= 1
        return keep

    def tryTrend(self, lst, dr, sgn, opp, en):
        if en:
            nt = self.genTrends(lst, dr, sgn)
            if nt is not None:
                self.buildChannel(nt, opp)
                self.addTrend(nt)

    def pruneTrends(self):
        self.trends = [t for t in self.trends if t.state != 3]

    # ───────────── outcome tracker ─────────────
    def statAddAt(self, i: int, r: float):
        self.stN[i] += 1
        if r > 0:
            self.stW[i] += 1
            self.stGW[i] += r
        else:
            self.stGL[i] -= r
        self.stS[i] += r

    def closeTrade(self, t: Trade, r: float, oc: int):
        t.state, t.resR, t.outcome, t.exitT = 2, r, oc, self.cdT1
        self.completed_trades.append(t)
        self.statAddAt(0, r)
        self.statAddAt(9 if t.srcType == 3 else 1 + t.srcType, r)
        self.statAddAt(4 if t.dir == 1 else 5, r)
        self.statAddAt(6 + t.bucket, r)
        if oc == 1 and self.cfg.ctx_cool_on:
            self.setCool(t.srcType, t.srcId, self.cdT1 + pround(self.cfg.ctx_cool_h * 3600000))

    def trackStep(self):
        """Runs on every candle of the FINEST stage feed. Same-candle ambiguity: stop first (conservative)."""
        c = self.cfg
        for t in self.trades:
            if t.state >= 2 or self.cdT0 < t.entryT:
                continue
            d = t.dir
            t.bars += 1
            fav = d * ((self.cdH if d == 1 else self.cdL) - t.entry) / t.risk
            adv = d * (t.entry - (self.cdL if d == 1 else self.cdH)) / t.risk
            t.mfe = max(t.mfe, fav)
            t.mae = max(t.mae, adv)
            sh = c.tp1_share / 100.0
            curSl = t.entry if (t.state == 1 and c.be_after_tp1) else t.sl
            slHit = self.cdL <= curSl if d == 1 else self.cdH >= curSl
            t1 = self.cdH >= t.tp1 if d == 1 else self.cdL <= t.tp1
            t2 = self.cdH >= t.tp2 if d == 1 else self.cdL <= t.tp2
            remR = 0.0 if c.be_after_tp1 else -1.0
            if t.state == 0:
                if slHit:
                    self.closeTrade(t, -1.0, 1)
                elif t1:
                    t.state = 1
                    self.events.append({"event": "TP1", "time": self.cdT1, "setup_id": t.sid})
                    bl = t.entry if c.be_after_tp1 else t.sl
                    slAfter = self.cdL <= bl if d == 1 else self.cdH >= bl
                    if slAfter:
                        self.closeTrade(t, sh * t.rr1 + (1.0 - sh) * remR, 2)
                    elif t2:
                        self.closeTrade(t, sh * t.rr1 + (1.0 - sh) * t.rr2, 3)
            else:
                if slHit:
                    self.closeTrade(t, sh * t.rr1 + (1.0 - sh) * remR, 2)
                elif t2:
                    self.closeTrade(t, sh * t.rr1 + (1.0 - sh) * t.rr2, 3)

    # ═══════════ STAGE HANDLERS ═══════════
    def structStep(self):
        c = self.cfg
        self.bH.append(self.cdH)
        self.bL.append(self.cdL)
        self.bC.append(self.cdC)
        self.bO.append(self.cdO)
        self.bA.append(self.cdA)
        self.bV.append(nz(self.cdV))
        self.bT.append(self.cdT1)
        self.structure.update_areas(self.bH, self.bL, self.bC, self.bO, self.bT, self.cdA, c.mintick)
        pl_ = c.piv_len
        ph = self.pivHi(pl_)
        pl = self.pivLo(pl_)
        a0 = self.sB(self.bA, pl_)
        highP = self.sB(self.bH, pl_)
        lowP = self.sB(self.bL, pl_)
        oP, cP = self.sB(self.bO, pl_), self.sB(self.bC, pl_)
        rngP = (highP - lowP) if (highP is not None and lowP is not None) else 0.0
        rejH = (highP - max(oP, cP)) / rngP if rngP > 0 else 0.0
        rejL = (min(oP, cP) - lowP) / rngP if rngP > 0 else 0.0
        vAvg = self.sVolAvg(pl_)
        vrP = self.sB(self.bV, pl_) / vAvg if (self.vol_ok and vAvg is not None and vAvg > 0) else 1.0
        lowR = self.rangeLow(0, pl_ - 1)
        highR = self.rangeHigh(0, pl_ - 1)
        lowL = self.rangeLow(pl_ + 1, 2 * pl_)
        highL = self.rangeHigh(pl_ + 1, 2 * pl_)
        if ph is not None and a0 is not None:
            prH = (ph - max(lowL, lowR)) / a0
            if prH >= c.min_swing_e:
                pH = Pivot(bar=self.sIdx - pl_, tm=self.sBt(pl_), price=ph, bodyEdge=max(oP, cP), isHigh=True,
                           prom=prH, react=(ph - lowR) / a0, rej=rejH, vol=vrP, atrV=a0)
                self.pivH.append(pH)
                if len(self.pivH) > PCAP:
                    self.pivH.pop(0)
                self.processPivot(pH)
                self.tryTrend(self.pivH, -1, -1, self.pivL, c.use_falling_res)
                self.tryTrend(self.pivH, -1, 1, self.pivL, c.use_rising_res)
            else:
                self.bump(9)
        if pl is not None and a0 is not None:
            prL = (min(highL, highR) - pl) / a0
            if prL >= c.min_swing_e:
                pL = Pivot(bar=self.sIdx - pl_, tm=self.sBt(pl_), price=pl, bodyEdge=min(oP, cP), isHigh=False,
                           prom=prL, react=(highR - pl) / a0, rej=rejL, vol=vrP, atrV=a0)
                self.pivL.append(pL)
                if len(self.pivL) > PCAP:
                    self.pivL.pop(0)
                self.processPivot(pL)
                self.tryTrend(self.pivL, 1, 1, self.pivH, c.use_rising_sup)
                self.tryTrend(self.pivL, 1, -1, self.pivH, c.use_falling_sup)
            else:
                self.bump(9)
        L2 = pl_ * c.major_mult
        if self.pivHi(L2) is not None:
            self.upgradeMajor(self.pivH, self.sIdx - L2)
        if self.pivLo(L2) is not None:
            self.upgradeMajor(self.pivL, self.sIdx - L2)

        va0 = self.sVolAvg(0)
        volNow = nz(self.cdV) / va0 if (self.vol_ok and va0 is not None and va0 > 0) else 1.0
        rngNow = self.cdH - self.cdL
        for z in self.zones:
            if z.life != 0:
                continue
            r = z.isRes
            zw = max(z.top - z.bottom, 0.0001)
            if z.knownBar < 0 and self.zoneEnough(z) and self.zoneScore(z) >= c.z_min_score_e:
                z.knownBar, z.knownT = self.sIdx, self.cdT1
            entered = self.cdH >= z.bottom if r else self.cdL <= z.top
            backIn = self.cdC <= z.top if r else self.cdC >= z.bottom
            away = max(0.0, (z.bottom - self.cdL) if r else (self.cdH - z.top))
            pen = clamp01(((self.cdH - z.bottom) if r else (z.top - self.cdL)) / zw)
            rejNow = ((self.cdH - max(self.cdO, self.cdC)) if r else (min(self.cdO, self.cdC) - self.cdL)) / rngNow \
                if rngNow > 0 else 0.0
            if z.pendBar >= 0:
                z.pendMove = max(z.pendMove, away)
                z.pendPen = max(z.pendPen, pen)
                if self.sIdx - z.pendBar >= c.react_win:
                    rv = z.pendMove / z.pendAtr
                    if rv >= c.min_react_e:
                        self.registerTouch(z, z.pendBar, rv, z.pendRej, z.pendVol, z.pendPen)
                    z.pendBar = -1
            if entered:
                if z.pendBar < 0 and z.outCnt >= 2 and backIn:
                    z.pendBar = self.sIdx
                    z.pendMove = away
                    z.pendAtr = self.sAtr
                    z.pendRej = rejNow
                    z.pendVol = volNow
                    z.pendPen = pen
                z.outCnt = 0
            else:
                z.outCnt += 1
            poke = self.cdH > z.top if r else self.cdL < z.bottom
            if poke and backIn and self.sIdx - z.lastSweep >= c.touch_gap:
                z.sweeps += 1
                z.lastSweep = self.sIdx
                z.ver += 1
                self.events.append({"event": "SWEEP", "time": self.cdT1, "zone_id": z.id,
                                    "side": "buy" if r else "sell", "price": z.top if r else z.bottom,
                                    "strength": self.zoneScore(z)})

        brkDs = c.brk_atr * self.sAtr
        for t in self.trends:
            if t.state != 0:
                continue
            lv = self.trLv(t, self.cdT1)
            cd = t.dir * (self.cdC - lv)
            ed = t.dir * ((self.cdL if t.dir == 1 else self.cdH) - lv)
            tolT = c.tr_tol_atr * self.sAtr
            if cd < -tolT and cd >= -brkDs:
                t.softPen += 1
            if t.pendBar >= 0:
                t.pendMove = max(t.pendMove, (self.cdH - lv) if t.dir == 1 else (lv - self.cdL))
                if self.sIdx - t.pendBar >= c.react_win:
                    if t.pendMove / t.pendAtr >= c.min_react_e and t.pendBar - t.lastTouch >= c.touch_gap:
                        t.valid += 1
                        t.lastTouch = t.pendBar
                        t.softPen = 0
                    t.pendBar = -1
            elif abs(ed) <= tolT and cd >= 0 and self.sIdx - t.lastTouch >= c.touch_gap:
                t.pendBar = self.sIdx
                t.pendMove = max(0.0, (self.cdH - lv) if t.dir == 1 else (lv - self.cdL))
                t.pendAtr = self.sAtr
            if t.chOff is not None and not c.use_chan_brk:
                cdU = t.dir * (self.cdC - lv) - t.chOff
                if cdU > brkDs:
                    t.chBrk += 1
                    if t.chBrk >= c.brk_confirm:
                        t.chOff = None
                else:
                    t.chBrk = 0
            if self.sIdx - t.bar1 > c.tr_max_age or self.sIdx - t.lastTouch > c.tr_max_age * 0.6:
                t.state = 3
        self.pruneZones()
        self.pruneTrends()

    # STAGE 1 - BREAKOUT (zones, trendlines, channel boundaries). ATR = breakout-TF ATR, frozen into the Setup.
    def breakStep(self):
        c = self.cfg
        brkD = c.brk_atr * self.cdA
        weakAcc = c.brk_weak_mode == "Accept as low-quality"
        for z in self.zones:
            if z.life != 0:
                continue
            r = z.isRes
            distOut = (self.cdC - z.top) if r else (z.bottom - self.cdC)
            vdZ, flZ = self.brkEval(z.bt, 1 if r else -1, distOut, brkD)
            if flZ:
                z.failedClose += 1
            weakZ = vdZ == 3 and weakAcc
            if vdZ == 1 or weakZ:
                z.pendBar = -1
                sZ = self.zoneScore(z)
                if self.zoneEnough(z) and sZ >= c.z_min_score_e:
                    mk = self.openSetup(0, z.id, 1 if r else -1, z.top if r else z.bottom, 0.0, z.top - z.bottom,
                                        sZ, z.bt.q, z.bt.vol, weakZ, evidence=self.zoneEvidence(z) |
                                        self.structure.around(z.bottom, z.top, 1 if r else -1, 0.25 * self.cdA))
                    if mk == 1:
                        z.life = 1
                        if weakZ:
                            self.bump(25)
                    elif mk == 2:
                        z.life = 3
                    self.resetBrk(z.bt)
                else:
                    z.life = 3
                    self.resetBrk(z.bt)
            elif vdZ == 2 or vdZ == 3:
                if c.brk_weak_mode == "Retire (legacy)":
                    z.life = 3
                    self.bump(13)
                else:
                    self.bump(24)
                self.resetBrk(z.bt)
        for t in self.trends:
            if t.state != 0:
                continue
            lv = self.trLv(t, self.cdT1)
            cd = t.dir * (self.cdC - lv)
            vdT, flT = self.brkEval(t.bt, -t.dir, -cd, brkD)
            if flT:
                t.failedClose += 1
            weakT = vdT == 3 and weakAcc
            if vdT == 1 or weakT:
                sT = self.trendScore(t)
                if sT >= c.tr_min_score_e and self.trEnough(t):
                    mk = self.openSetup(1, t.id, -t.dir, lv, t.slopeT, 0.0, sT, t.bt.q, t.bt.vol, weakT)
                    if mk == 1:
                        t.state = 1
                        if weakT:
                            self.bump(25)
                    elif mk == 2:
                        t.state = 3
                    self.resetBrk(t.bt)
                else:
                    t.state = 3
                    self.resetBrk(t.bt)
            elif vdT == 2 or vdT == 3:
                if c.brk_weak_mode == "Retire (legacy)":
                    t.state = 3
                    self.bump(13)
                else:
                    self.bump(24)
                self.resetBrk(t.bt)
        if c.use_chan_brk:
            for t in self.trends:
                if t.state != 0 or t.chOff is None:
                    continue
                lvC = self.trLv(t, self.cdT1)
                dOut = t.dir * (self.cdC - lvC) - t.chOff
                vdC, _ = self.brkEval(t.cbt, t.dir, dOut, brkD)
                weakC = vdC == 3 and weakAcc
                if vdC == 1 or weakC:
                    sC = self.trendScore(t)
                    if sC >= c.tr_min_score_e and self.trEnough(t):
                        mk = self.openSetup(2, t.id, t.dir, lvC + t.dir * t.chOff, t.slopeT, 0.0, sC,
                                            t.cbt.q, t.cbt.vol, weakC)
                        if mk == 1:
                            t.chOff = None
                    self.resetBrk(t.cbt)
                elif vdC == 2 or vdC == 3:
                    self.resetBrk(t.cbt)
        broken = self.structure.detect_break(self.pivH, self.pivL, self.cdC, self.cdT1,
                                             self.cdA, c.mintick, c.brk_atr)
        for setup in self.setups:
            if setup.srcType == 3 and setup.state < S_ENTRY:
                far_edge = setup.source_low if setup.dir == 1 else setup.source_high
                if far_edge is not None and setup.dir * (self.cdC - far_edge) < 0:
                    self.endSetup(setup, S_INV, 11)
        if broken:
            area, swing = broken
            level = area.high if area.direction == 1 else area.low
            quality, volume = self.brkCandleQ(area.direction, abs(self.cdC - level) / self.cdA)
            evidence = self.structure.around(area.low, area.high, area.direction, 0.25 * self.cdA)
            score = min(100.0, 45 + 10 * int(swing.major) + 10 * min(swing.prom, 3) + 8 * len(evidence))
            weak = quality < c.brk_min_q_e or (c.use_brk_vol and volume is not None and volume < c.brk_vol_mult)
            if not weak or weakAcc:
                self.openSetup(3, swing.tm, area.direction, level, 0.0, area.high - area.low,
                               score, quality, volume, weak, area, evidence)
        self.bkVH.append(nz(self.cdV))
        if len(self.bkVH) > 20:
            self.bkVH.pop(0)

    # STAGE 2 - DEPARTURE
    def depStep(self):
        c = self.cfg
        for s in self.setups:
            if s.state != S_DEP or self.cdT0 < s.brkTC:
                continue
            d = s.dir
            lvS = self.lvAt(s, self.cdT1)
            exT = self.cdL if d == 1 else self.cdH
            exF = self.cdH if d == 1 else self.cdL
            sgnT = d * (exT - lvS)
            cdS = d * (self.cdC - lvS)
            s.depN += 1
            if self.hardDead(s, sgnT, cdS):
                self.endSetup(s, S_INV, 11)
            elif cdS < 0:
                self.endSetup(s, S_INV, 11)
            elif self.ageExpired(s) or s.depN > c.dep_win:
                self.endSetup(s, S_EXP, 12)
            else:
                s.maxFav = max(s.maxFav, d * (exF - lvS))
                refA = self.cdA if c.dep_atr_ref == "Departure TF" else s.atrB
                if s.maxFav >= c.dep_min_e * refA:
                    s.state = S_RT
                    s.depTO = self.cdT0
                    s.depTC = self.cdT1
                    s.rtArmed = True
                    self.fnl(3)
                    self.qEv(s, "DEPARTURE", max_favorable_atr=round(s.maxFav / s.atrB, 2))
                    self.dbgLog(s, "DEPARTURE")

    # STAGE 3 - RETEST (finest of retest / pin / confirmation by default), with episodes
    def rtStep(self):
        c = self.cfg
        secR = self.tfs["R"]
        rtLimit = c.retest_win * max(1, pround(self.secR0 / float(secR)))
        for s in self.setups:
            if (s.state != S_RT and s.state != S_PIN) or self.cdT0 < s.depTC:
                continue
            d = s.dir
            lvS = self.lvAt(s, self.cdT1)
            exT = self.cdL if d == 1 else self.cdH
            sgnT = d * (exT - lvS)
            cdS = d * (self.cdC - lvS)
            s.rtCn += 1
            armedBefore = s.rtArmed
            if s.state == S_RT and not s.rtArmed and cdS > s.nearD:
                s.rtArmed = True
            if self.hardDead(s, sgnT, cdS):
                self.endSetup(s, S_INV, 11)
            elif self.ageExpired(s) or (s.state == S_RT and s.rtCn > rtLimit):
                self.endSetup(s, S_EXP, 12)
            else:
                inReg = s.nearD >= sgnT >= -s.penD
                tooDeep = sgnT < -s.penD
                if inReg:
                    if s.state == S_RT:
                        if armedBefore:
                            s.state = S_PIN
                            s.rtEp += 1
                            s.pinN = 0
                            s.rtDepth = 0.0
                            s.rtExt = exT
                            s.rtRejBest = -1.0
                            s.rtTO = self.cdT0
                            self.fnl(4)
                            self.qEv(s, "RETEST", episode=s.rtEp)
                            self.dbgLog(s, f"RETEST episode {s.rtEp}")
                        else:
                            self.setRej(s, 17)
                    if s.state == S_PIN:
                        s.rtTC = self.cdT1
                        s.rtDepth = max(s.rtDepth, max(0.0, -sgnT) / s.atrB)
                        s.rtExt = min(s.rtExt, exT) if d == 1 else max(s.rtExt, exT)
                        rs, wk, loc, dist, dr, prox = self.retestComps(d, lvS, s)
                        if rs > s.rtRejBest:
                            s.rtRejBest, s.rtWk, s.rtLoc, s.rtDist, s.rtDir, s.rtProx = rs, wk, loc, dist, dr, prox
                        s.rtQ = self.retestQuality(s)
                elif tooDeep:
                    self.setRej(s, 3)
                    self.bump(14)
                    if s.state == S_PIN:
                        self.endEpisode(s)

    # STAGE 4 - PIN BAR: candle must CLOSE at/after the latest retest event close
    def pinStep(self):
        c = self.cfg
        for s in self.setups:
            if s.state != S_PIN or self.cdT1 < s.rtTC:
                continue
            d = s.dir
            lvS = self.lvAt(s, self.cdT1)
            if s.srcType == 3 and self.hardDead(s, d * ((self.cdL if d == 1 else self.cdH) - lvS),
                                                d * (self.cdC - lvS)):
                self.endSetup(s, S_INV, 11)
                continue
            s.pinN += 1
            st0, code0, q = self.pinEval(d, lvS, s.atrB)
            pattern = "PINBAR"
            if st0 != 2 and c.use_engulfing:
                engulfing = self.engulfingQuality(d, lvS, s.atrB)
                if engulfing is not None:
                    st0, code0, q, pattern = 2, 0, engulfing, "ENGULFING"
            rtGate = s.rtQ < c.rt_min_q_e
            st = 1 if (st0 == 2 and rtGate) else st0
            code = 18 if (st0 == 2 and rtGate) else code0
            if st == 2:
                s.state = S_CONF
                s.pattern = pattern
                s.pinTO = self.cdT0
                s.pinTC = self.cdT1
                s.pinQ = q
                s.pinTrig = self.cdH if d == 1 else self.cdL
                s.pinExt = self.cdL if d == 1 else self.cdH
                s.pinAtr = self.cdA
                s.pinInv = s.pinExt - d * c.sl_buf * self.slAtrFor(s)
                s.confN = 0
                s.spaceAtr = None
                self.fnl(5)
                self.qEv(s, pattern, quality=round(q, 1), trigger=s.pinTrig, extreme=s.pinExt)
                self.dbgLog(s, pattern)
            else:
                if st == 1:
                    s.pinCand += 1
                    self.setRej(s, code)
                    if code == 6:
                        self.bump(16)
                    elif code == 3:
                        self.bump(14)
                    elif code == 18:
                        self.bump(27)
                    else:
                        self.bump(15)
                if s.pinN >= c.pin_win:
                    if st == 0:
                        self.setRej(s, 14)
                    self.endEpisode(s)
        self.previous_pattern_bar = (self.cdT1, self.cdO, self.cdC, self.cdH, self.cdL)
        self.pnH.append(self.cdH)
        self.pnL.append(self.cdL)
        if len(self.pnH) > 6:
            self.pnH.pop(0)
            self.pnL.pop(0)

    # STAGE 5 - CONFIRMATION / ENTRY
    def confidence(self, s: Setup):
        # A rules-based evidence score. Missing volume carries no adjustment.
        volume = [ratio for ratio in (s.brkVol, s.confirmation_volume) if ratio is not None]
        volume_adjustment = 0.0 if not volume else max(-8.0, min(8.0, 16 * (sum(volume) / len(volume) - 1)))
        score = 0.25 * s.structQ + 0.15 * s.brkQ + 0.2 * s.rtQ + 0.2 * s.pinQ + 0.2 * s.confQ
        score += 4 * len(s.evidence & {"FVG", "Consolidation", "BOS", "CHoCH"}) + volume_adjustment
        return round(max(0.0, min(100.0, score)), 1)

    def confStep(self):
        c = self.cfg
        baseline = self.confirmation_volumes
        volume_average = sum(baseline) / len(baseline) if len(baseline) >= 5 else 0
        volume_ratio = self.cdV / volume_average if volume_average > 0 and nz(self.cdV) > 0 else None
        if nz(self.cdV) > 0:
            baseline.append(self.cdV)
            del baseline[:-20]
        for s in sorted(self.setups, key=self.confidence, reverse=True):
            if s.state != S_CONF or self.cdT0 < s.pinTC:
                continue
            d = s.dir
            lvS = self.lvAt(s, self.cdT1)
            exT = self.cdL if d == 1 else self.cdH
            sgnT = d * (exT - lvS)
            cdS = d * (self.cdC - lvS)
            s.confN += 1
            stopNow = self.stopLevel(s)
            if self.hardDead(s, sgnT, cdS):
                self.endSetup(s, S_INV, 11)
                continue
            pinDead = d * (exT - stopNow) < 0 if c.pin_inv_mode == "Wick" else d * (self.cdC - stopNow) < 0
            if pinDead:
                s.pinFails += 1
                self.setRej(s, 7)
                self.bump(17)
                self.endEpisode(s)
                continue
            entryPx = self.cdC
            cqv = 0.0
            beyondV = okV = False
            if c.entry_mode == "Confirmation close":
                beyondV, okV, cqv = self.confEval(d, s.pinTrig)
            else:
                tpx = s.pinTrig + d * c.stop_entry_buf * self.cdA
                touched = self.cdH >= tpx if d == 1 else self.cdL <= tpx
                if touched:
                    entryPx = max(self.cdO, tpx) if d == 1 else min(self.cdO, tpx)
                    beyondV = okV = True
                    _, _, cqv = self.confEval(d, s.pinTrig)
            if beyondV:
                if okV:
                    self.fnl(6)
                    gate = self.ctxGate(s)       # mtfOk / stdChart are the caller's responsibility in Python
                    if gate != 0:
                        self.setRej(s, gate)
                    elif (self.last_entry_bar == (self.cdT1 - 1) // self.chart_ms or
                          any(t.state != 2 for t in self.trades)):
                        self.endSetup(s, S_EXP, 26)
                        continue
                    elif self.calcTrade(s, entryPx):
                        self.last_entry_bar = (self.cdT1 - 1) // self.chart_ms
                        s.confirmation_volume = volume_ratio
                        level = self.lvAt(s, self.cdT1)
                        s.evidence.update(self.structure.around(level - s.penD, level + s.nearD, d, 0.0)
                                          if d == 1 else
                                          self.structure.around(level - s.nearD, level + s.penD, d, 0.0))
                        s.confQ = cqv
                        s.confTO = self.cdT0
                        s.confTC = self.cdT1
                        s.reactAtr = d * (entryPx - s.pinExt) / s.atrB
                        s.state = S_ENTRY
                        s.endT = self.cdT1
                        s.rej = 0
                        self.fnl(7)
                        self.entQ.append(s)
                        self.dbgLog(s, "ENTRY")
                        self.assertInv(s)
                        self.trades.append(Trade(
                            sid=s.id, key=s.key, srcType=s.srcType, srcId=s.srcId, dir=d, entry=s.entry, sl=s.sl,
                            tp1=s.tp1, tp2=s.tp2, risk=s.risk, rr1=s.rr1, rr2=s.rr2, entryT=self.cdT1,
                            bucket=0 if s.structQ < 50 else (1 if s.structQ < 70 else 2)))
                        sig = self._signal_row(s)
                        self.signals.append(sig)
                        self.finished_setups[s.id] = s
                        self.events.append({"event": "ENTRY", "time": self.cdT1, "setup_id": s.id, "setup": s.key,
                                            "side": sig["side"], "entry": s.entry, "sl": s.sl, "tp1": s.tp1,
                                            "tp2": s.tp2, "rr1": s.rr1, "rr2": s.rr2,
                                            "note": "reference price, not a guaranteed fill"})
                        if c.ctx_cool_on:
                            self.setCool(s.srcType, s.srcId, self.cdT1 + pround(c.ctx_cool_h * 3600000))
                        self.closeSource(s)
                        for other in self.setups:
                            if other.state < S_ENTRY and abs(self.lvAt(other, self.cdT1) - level) <= DEDUP_ATR * self.cdA:
                                self.endSetup(other, S_EXP, 26)
                        continue
                else:
                    self.setRej(s, 8)
                    self.bump(18)
            confLim = c.conf_win if c.entry_mode == "Confirmation close" else c.stop_entry_exp
            if s.state == S_CONF and s.confN >= confLim:
                s.pinFails += 1
                self.setRej(s, 9)
                self.bump(19)
                self.endEpisode(s)

    def _signal_row(self, s: Setup) -> dict:
        return {"setup_id": s.id, "side": "LONG" if s.dir == 1 else "SHORT",
                "src": ("zone", "trendline", "channel", "structure break")[s.srcType],
                "t_breakout": s.brkTC, "t_departure": s.depTC, "t_retest": s.rtTC, "t_pin": s.pinTC,
                "pattern": s.pattern, "t_entry": s.confTC, "entry": s.entry, "sl": s.sl, "tp1": s.tp1, "tp2": s.tp2,
                "risk": s.risk, "rr1": s.rr1, "rr2": s.rr2, "rr_to_structure": s.rrS,
                "space_atr": s.spaceAtr, "tp1_src": s.tp1Src, "tp2_src": s.tp2Src, "tp_beyond_structure": s.tpBeyond,
                "structure_q": s.structQ, "breakout_q": s.brkQ, "retest_q": s.rtQ, "pin_q": s.pinQ,
                "conf_q": s.confQ, "weak_breakout": s.brkWeak, "retest_episode": s.rtEp,
                "confidence": self.confidence(s), "evidence": sorted(s.evidence),
                "breakout_volume": s.brkVol, "confirmation_volume": s.confirmation_volume,
                "confluence": s.confl, "atr_frozen": s.atrB, "key": s.key}

    # ═══════════ MAIN REPLAY ═══════════
    def run(self, feeds: List[List[Candle]]) -> "ASE":
        """feeds: 6 lists (structure, breakout, departure, retest, pin, confirmation) of COMPLETED candles."""
        assert len(feeds) == 6
        ptr = [0] * 6
        mintick = self.cfg.mintick
        while True:
            pick, bestT = -1, 0
            for st in range(6):
                if ptr[st] < len(feeds[st]):
                    tx = feeds[st][ptr[st]].t1
                    if pick < 0 or tx < bestT:
                        pick, bestT = st, tx
            if pick < 0:
                break
            cd = feeds[pick][ptr[pick]]
            ptr[pick] += 1
            self.cdO, self.cdH, self.cdL, self.cdC = cd.o, cd.h, cd.l, cd.c
            self.cdV = cd.v
            self.cdA = max(cd.atr, mintick * 0.5)
            self.cdT0, self.cdT1 = cd.t0, cd.t1
            if nz(cd.v) > 0:
                self.vol_ok = True
            if pick == 0:
                self.sIdx += 1
                self.sAtr = self.cdA
                self.structStep()
            elif pick == 1:
                self.breakStep()
            elif pick == 2:
                self.depStep()
            elif pick == 3:
                self.rtStep()
            elif pick == 4:
                self.pinStep()
            else:
                self.confStep()
            if pick == self.trkSlot:
                self.trackStep()
            self.pruneSetups()
            self.auditOwnership()
        return self

    # ═══════════ OUTPUT HELPERS ═══════════
    def signals_df(self) -> pd.DataFrame:
        df = pd.DataFrame(self.signals)
        for col in [c for c in df.columns if c.startswith("t_")]:
            df[col] = pd.to_datetime(df[col], unit="ms", utc=True)
        return df

    def events_df(self) -> pd.DataFrame:
        df = pd.DataFrame(self.events)
        if not df.empty:
            df["time"] = pd.to_datetime(df["time"], unit="ms", utc=True)
        return df

    def trades_df(self) -> pd.DataFrame:
        df = pd.DataFrame([t.__dict__ for t in self.trades])
        for col in ("entryT", "exitT"):
            if col in df:
                df[col] = pd.to_datetime(df[col].where(df[col] > 0), unit="ms", utc=True)
        return df

    def zones_df(self) -> pd.DataFrame:
        rows = []
        for z in self.zones:
            rows.append({"id": z.id, "type": "resistance" if z.isRes else "support", "top": z.top, "bottom": z.bottom,
                         "touches": z.touches, "score": self.zoneScore(z), "major": z.majorN > 0, "life": z.life,
                         "flipped": z.flipN, "sweeps": z.sweeps, "known_t": z.knownT})
        return pd.DataFrame(rows)

    def trends_df(self) -> pd.DataFrame:
        rows = []
        for t in self.trends:
            rows.append({"id": t.id, "type": "support" if t.dir == 1 else "resistance", "t1": t.t1,
                         "price1": t.price1, "t2": t.t2, "price2": t.price2, "slope_per_ms": t.slopeT,
                         "valid_contacts": t.valid, "violations": t.viol, "score": self.trendScore(t),
                         "state": t.state, "channel_offset": t.chOff})
        return pd.DataFrame(rows)

    def stats(self) -> pd.DataFrame:
        names = ["All", "Zone", "Trendline", "Channel", "Long", "Short", "Q<50", "Q50-70", "Q>=70", "Structure break"]
        rows = []
        for i, nm in enumerate(names):
            n = self.stN[i]
            gl = self.stGL[i]
            rows.append({"bucket": nm, "N": n, "win_pct": 100.0 * self.stW[i] / n if n else np.nan,
                         "avg_R": self.stS[i] / n if n else np.nan,
                         "profit_factor": (self.stGW[i] / gl) if gl > 0 else (np.inf if self.stGW[i] > 0 else np.nan),
                         "sum_R": self.stS[i]})
        return pd.DataFrame(rows)

    def funnel(self) -> pd.DataFrame:
        f = self.fun
        rows = [("zones created", f[0], "-"), ("trendlines", f[1], "-"),
                ("breakouts", f[2], f"slow/weak reset {self.dbg[24]} | retired {self.dbg[13]} | weak closes {self.dbg[11]}"),
                ("departures", f[3], self.topReason(S_DEP)), ("retest episodes", f[4], self.topReason(S_RT)),
                ("pin bars", f[5], self.topReason(S_PIN)), ("confirmations", f[6], self.topReason(S_CONF)),
                ("ENTRIES", f[7], f"gates: R:R {self.dbg[20]} | risk {self.dbg[28]}/{self.dbg[29]}/{self.dbg[30]} | filters {self.dbg[31]}")]
        return pd.DataFrame(rows, columns=["stage", "count", "top_rejection"])

    def rejection_log(self) -> pd.DataFrame:
        return pd.DataFrame({"time": pd.to_datetime(self.rjT, unit="ms", utc=True), "setup_id": self.rjI,
                             "stage": [STATE_NAMES.get(x, str(x)) for x in self.rjS],
                             "reason": [rej_text(c) for c in self.rjC], "count": self.rjN})


# ═══════════════════════════ FEED BUILDING (replaces request.security / security_lower_tf) ═══════════════════════════
def _times_ms(df: pd.DataFrame) -> np.ndarray:
    src = df["time"] if "time" in df.columns else df.index
    if np.issubdtype(np.asarray(src).dtype, np.number):
        v = np.asarray(src, dtype="int64")
        return v if v.max() > 1e11 else v * 1000          # seconds -> ms
    ts = pd.to_datetime(src, utc=True)
    return np.asarray((ts - pd.Timestamp("1970-01-01", tz="UTC")) // pd.Timedelta(milliseconds=1), dtype="int64")


def normalize_ohlcv(df: pd.DataFrame) -> pd.DataFrame:
    """-> DataFrame with columns t0(ms), open, high, low, close, volume; sorted, de-duplicated."""
    d = pd.DataFrame({"t0": _times_ms(df),
                      "open": df["open"].astype(float).values, "high": df["high"].astype(float).values,
                      "low": df["low"].astype(float).values, "close": df["close"].astype(float).values,
                      "volume": df["volume"].astype(float).values if "volume" in df.columns else 0.0})
    return d.drop_duplicates("t0").sort_values("t0").reset_index(drop=True)


def wilder_atr(h: np.ndarray, l: np.ndarray, c: np.ndarray, n: int) -> np.ndarray:
    """ta.atr(n) = RMA(true range, n); first n-1 values are NaN (first TR bar = high-low)."""
    m = len(h)
    tr = np.empty(m)
    if m == 0:
        return tr
    tr[0] = h[0] - l[0]
    if m > 1:
        tr[1:] = np.maximum.reduce([h[1:] - l[1:], np.abs(h[1:] - c[:-1]), np.abs(l[1:] - c[:-1])])
    out = np.full(m, np.nan)
    if m >= n:
        out[n - 1] = tr[:n].mean()
        for i in range(n, m):
            out[i] = (out[i - 1] * (n - 1) + tr[i]) / n
    return out


def resample_ohlcv(d: pd.DataFrame, base_sec: int, sec: int) -> pd.DataFrame:
    """Epoch-aligned resampling of a normalized frame; the last bucket is dropped if still incomplete.
    (TradingView aligns higher timeframes to the SESSION start; for 24h markets the two agree.)"""
    ms = sec * 1000
    b = (d["t0"] // ms) * ms
    g = d.groupby(b, sort=True)
    out = pd.DataFrame({"t0": g["t0"].first().index.values,
                        "open": g["open"].first().values, "high": g["high"].max().values,
                        "low": g["low"].min().values, "close": g["close"].last().values,
                        "volume": g["volume"].sum().values})
    last_end = int(d["t0"].iloc[-1]) + base_sec * 1000
    if len(out) and out["t0"].iloc[-1] + ms > last_end:
        out = out.iloc[:-1].reset_index(drop=True)
    return out


def frame_to_candles(d: pd.DataFrame, sec: int, atr_len: int) -> List[Candle]:
    atr = wilder_atr(d["high"].values, d["low"].values, d["close"].values, atr_len)
    ms = sec * 1000
    o, h, l, c, v, t0 = (d[k].values for k in ("open", "high", "low", "close", "volume", "t0"))
    return [Candle(float(o[i]), float(h[i]), float(l[i]), float(c[i]), float(v[i]), float(atr[i]),
                   int(t0[i]), int(t0[i]) + ms) for i in range(len(d)) if not np.isnan(atr[i])]


def build_feeds(dfs: Dict[int, pd.DataFrame], cfg: Config, chart_sec: Optional[int] = None):
    """
    dfs: {timeframe_seconds: OHLCV DataFrame} (columns open/high/low/close[/volume], 'time' column or DatetimeIndex).
         Provide the CHART timeframe (base) and any FINER timeframe a stage needs (e.g. {900: df15m, 3600: df1h}).
    Returns (feeds[6], ASE-ready tfs dict, chart_sec, window_start_ms).
    """
    chart_sec = chart_sec or min(dfs)
    tfs = resolve_tfs(cfg, chart_sec)
    norm = {s: normalize_ohlcv(df) for s, df in dfs.items()}
    cache: Dict[int, List[Candle]] = {}

    def candles_for(sec: int) -> List[Candle]:
        if sec in cache:
            return cache[sec]
        if sec in norm:
            d = norm[sec]
        else:
            srcs = [s for s in norm if s < sec and sec % s == 0]
            if not srcs:
                raise ValueError(f"No data for {tf_name(sec)}: supply a DataFrame with that timeframe "
                                 f"(or a finer one that divides it) in `dfs`.")
            base = max(srcs)
            d = resample_ohlcv(norm[base], base, sec)
        cache[sec] = frame_to_candles(d, sec, cfg.atr_len)
        return cache[sec]

    feeds = [candles_for(tfs[k]) for k in ("S", "B", "D", "R", "P", "C")]
    win = None
    if cfg.lookback is not None and chart_sec in norm:
        t0s = norm[chart_sec]["t0"].values
        win = int(t0s[max(0, len(t0s) - cfg.lookback)])
        feeds = [[c for c in f if c.t1 > win] for f in feeds]
    return feeds, tfs, chart_sec, win


def make_htf_ema(df: pd.DataFrame, sec: int, length: int, base_sec: Optional[int] = None):
    """EMA(close, length) on COMPLETED candles of timeframe `sec`. Returns (t1_ms_array, ema_array) for ASE(htf_ema=...)."""
    d = normalize_ohlcv(df)
    base_sec = base_sec or int(np.median(np.diff(d["t0"].values)) // 1000)
    if sec != base_sec:
        d = resample_ohlcv(d, base_sec, sec)
    ema = d["close"].ewm(span=length, adjust=False).mean().values.copy()
    ema[:length - 1] = np.nan
    return (d["t0"].values + sec * 1000), ema


def run_ase(dfs: Dict[int, pd.DataFrame], cfg: Optional[Config] = None, chart_sec: Optional[int] = None,
            htf_df: Optional[pd.DataFrame] = None) -> ASE:
    """One-call helper: build feeds, replay, return the engine (with .signals_df(), .trades_df(), .events_df() ...)."""
    cfg = cfg or Config()
    feeds, tfs, chart_sec, _ = build_feeds(dfs, cfg, chart_sec)
    htf = None
    if cfg.ctx_htf_on:
        src = htf_df if htf_df is not None else dfs[min(dfs)]
        htf = make_htf_ema(src, parse_tf(cfg.ctx_htf_tf), cfg.ctx_htf_len)
    eng = ASE(cfg, chart_sec, htf_ema=htf)
    return eng.run(feeds)


# ═══════════════════════════ EXAMPLE ═══════════════════════════
if __name__ == "__main__":
    import sys
    logging.basicConfig(level=logging.INFO)
    # usage: python ase_engine.py data_15m.csv     (CSV columns: time,open,high,low,close,volume ; time = ms/s epoch or ISO)
    df = pd.read_csv(sys.argv[1])
    cfg = Config(tf_preset="All chart TF", lookback=None)       # every stage on the data's own timeframe
    eng = run_ase({900: df}, cfg)                               # 900 = timeframe of the CSV in seconds
    print(eng.funnel().to_string(index=False))
    print(eng.signals_df().to_string(index=False))
    print(eng.stats().to_string(index=False))
