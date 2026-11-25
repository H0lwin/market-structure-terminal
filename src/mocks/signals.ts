import type { Signal, SignalStatus } from "@/types/signals";
import { STRATEGIES, SIGNAL_STATUSES } from "@/types/signals";
import type { Timeframe } from "@/types/market";
import { SYMBOLS } from "./market";
import { genTicker } from "./market";
import { DEMO_NOW, mulberry32 } from "./rng";

const FLOW: SignalStatus[] = ["WATCHING", "WAITING CONFIRMATION", "ENTRY READY", "ACTIVE", "PARTIAL TP", "BREAK EVEN"];

export function genSignals(count = 36): Signal[] {
  const rnd = mulberry32(42);
  const tfs: Timeframe[] = ["5m", "15m", "30m", "1h", "4h", "1d"];
  return Array.from({ length: count }, (_, i) => {
    const sym = SYMBOLS[Math.floor(rnd() * 8)]!;
    const t = genTicker(sym.symbol);
    const dir = rnd() > 0.5 ? "long" : "short";
    const risk = t.price * (0.003 + rnd() * 0.01);
    const s = dir === "long" ? 1 : -1;
    const entry = t.price * (1 - s * rnd() * 0.004);
    const status = i < 14 ? FLOW[i % FLOW.length]! : SIGNAL_STATUSES[6 + (i % 4)]!;
    const createdAt = DEMO_NOW - Math.floor(rnd() * 3 * 86400) - i * 1800;
    const idx = FLOW.indexOf(status);
    const history = (idx >= 0 ? FLOW.slice(0, idx + 1) : ["WATCHING", "ENTRY READY", "ACTIVE", status] as SignalStatus[])
      .map((st, k) => ({ status: st, at: createdAt + k * 2400 }));
    const closed = idx < 0;
    const outcome = status === "TARGET REACHED" ? 2 + rnd() * 1.5 : status === "STOPPED" ? -1 : status === "INVALIDATED" || status === "EXPIRED" ? 0 : null;
    return {
      id: `SIG-${String(1042 - i)}`,
      symbol: sym.symbol, direction: dir, strategy: STRATEGIES[i % STRATEGIES.length]!, timeframe: tfs[i % tfs.length]!,
      entry, entryZone: [entry - risk * 0.15, entry + risk * 0.15],
      stopLoss: entry - s * risk, tp1: entry + s * risk * 1.5, tp2: entry + s * risk * 2.5, tp3: entry + s * risk * 4,
      structureQuality: Math.round(45 + rnd() * 50),
      historicalWinRate: Math.round(38 + rnd() * 22), sampleSize: Math.round(40 + rnd() * 260),
      createdAt, expiresAt: createdAt + 86400 * (closed ? 1 : 2),
      status, history,
      notes: "", invalidationReason: status === "INVALIDATED" ? "Opposing CHoCH printed before entry." : "",
      tpHit: [status === "PARTIAL TP" || status === "BREAK EVEN" || status === "TARGET REACHED", status === "TARGET REACHED", false],
      outcomeR: outcome,
    };
  });
}
