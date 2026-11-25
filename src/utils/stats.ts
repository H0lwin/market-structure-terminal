import type { TradeResult } from "@/types/system";

export interface PerfStats {
  total: number; wins: number; losses: number; winRate: number; avgR: number; expectancy: number;
  profitFactor: number; maxDrawdownR: number; avgHoldHours: number; maxConsecWins: number; maxConsecLosses: number; totalR: number;
}

/** Pure statistics over a defined set of closed results (R-multiples). */
export function computeStats(t: TradeResult[]): PerfStats {
  const wins = t.filter((x) => x.r > 0), losses = t.filter((x) => x.r < 0);
  const gw = wins.reduce((a, x) => a + x.r, 0), gl = Math.abs(losses.reduce((a, x) => a + x.r, 0));
  let eq = 0, peak = 0, dd = 0, cw = 0, cl = 0, mw = 0, ml = 0;
  for (const x of t) {
    eq += x.r; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq);
    if (x.r > 0) { cw++; cl = 0; } else if (x.r < 0) { cl++; cw = 0; } else { cw = 0; cl = 0; }
    mw = Math.max(mw, cw); ml = Math.max(ml, cl);
  }
  const decided = wins.length + losses.length;
  const winRate = decided ? (wins.length / decided) * 100 : 0;
  const avgW = wins.length ? gw / wins.length : 0, avgL = losses.length ? gl / losses.length : 0;
  return {
    total: t.length, wins: wins.length, losses: losses.length, winRate,
    avgR: t.length ? eq / t.length : 0,
    expectancy: (winRate / 100) * avgW - (1 - winRate / 100) * avgL,
    profitFactor: gl ? gw / gl : gw ? Infinity : 0,
    maxDrawdownR: dd,
    avgHoldHours: t.length ? t.reduce((a, x) => a + (x.closedAt - x.openedAt), 0) / t.length / 3600 : 0,
    maxConsecWins: mw, maxConsecLosses: ml, totalR: eq,
  };
}

export function equityCurve(t: TradeResult[], start = 0) {
  let eq = start, peak = start;
  return t.map((x, i) => { eq += x.r; peak = Math.max(peak, eq); return { i: i + 1, equity: +eq.toFixed(2), drawdown: +(eq - peak).toFixed(2) }; });
}

export function groupBy(t: TradeResult[], key: keyof TradeResult) {
  const m = new Map<string, TradeResult[]>();
  for (const x of t) { const k = String(x[key]); m.set(k, [...(m.get(k) ?? []), x]); }
  return [...m.entries()].map(([name, rows]) => { const s = computeStats(rows); return { name, trades: s.total, winRate: +s.winRate.toFixed(1), totalR: +s.totalR.toFixed(2) }; });
}
