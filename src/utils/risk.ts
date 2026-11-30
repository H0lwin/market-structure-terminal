import type { Signal } from "@/types/signals";

export function riskReward(entry: number, sl: number, tp: number) {
  const risk = Math.abs(entry - sl);
  return risk ? Math.abs(tp - entry) / risk : 0;
}

/** Hypothetical position math for a tracked (not executed) setup. */
export function setupRisk(s: Signal, price: number) {
  const dir = s.direction === "long" ? 1 : -1;
  const initialRisk = Math.abs(s.entry - s.stopLoss);
  const beActive = s.status === "BREAK EVEN" || s.tpHit[0];
  const effectiveStop = beActive ? s.entry : s.stopLoss;
  const remainingRisk = Math.max(0, dir * (price - effectiveStop) < 0 ? 0 : Math.abs(price - effectiveStop));
  const openR = initialRisk ? (dir * (price - s.entry)) / initialRisk : 0;
  return { initialRisk, remainingRisk: beActive ? 0 : remainingRisk, reward: Math.abs((s.tp3 ?? s.tp2) - s.entry), rr: riskReward(s.entry, s.stopLoss, s.tp2), breakEven: s.entry, openR };
}
