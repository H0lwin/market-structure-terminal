import type { Bias, Candle, ChartAnalysis, LiquidityEvent, MarketCondition, StructureEvent, StructureSummary, SwingPoint, SymbolInfo, Ticker, Timeframe, Zone } from "@/types/market";
import { DEMO_NOW, hashStr, mulberry32 } from "./rng";

export const SYMBOLS: SymbolInfo[] = [
  { symbol: "BTCUSDT", name: "Bitcoin / Tether", category: "crypto", provider: "Toobit", digits: 1, basePrice: 94250 },
  { symbol: "ETHUSDT", name: "Ethereum / Tether", category: "crypto", provider: "Toobit", digits: 2, basePrice: 3420 },
  { symbol: "SOLUSDT", name: "Solana / Tether", category: "crypto", provider: "Toobit", digits: 3, basePrice: 182.4 },
  { symbol: "BNBUSDT", name: "BNB / Tether", category: "crypto", provider: "Toobit", digits: 2, basePrice: 642.3 },
  { symbol: "XRPUSDT", name: "XRP / Tether", category: "crypto", provider: "Toobit", digits: 4, basePrice: 1.384 },
  { symbol: "XAUUSD", name: "Gold Spot / USD", category: "metals", provider: "MetaTrader 5", digits: 2, basePrice: 2684.5 },
  { symbol: "XAGUSD", name: "Silver Spot / USD", category: "metals", provider: "MetaTrader 5", digits: 3, basePrice: 31.42 },
  { symbol: "EURUSD", name: "Euro / US Dollar", category: "forex", provider: "MetaTrader 5", digits: 5, basePrice: 1.0542 },
  { symbol: "GBPUSD", name: "British Pound / US Dollar", category: "forex", provider: "MetaTrader 5", digits: 5, basePrice: 1.2634 },
  { symbol: "USDJPY", name: "US Dollar / Japanese Yen", category: "forex", provider: "MetaTrader 5", digits: 3, basePrice: 154.21 },
  { symbol: "AUDUSD", name: "Australian Dollar / US Dollar", category: "forex", provider: "MetaTrader 5", digits: 5, basePrice: 0.6512 },
  { symbol: "USDCAD", name: "US Dollar / Canadian Dollar", category: "forex", provider: "MetaTrader 5", digits: 5, basePrice: 1.3968 },
];

export const getSymbol = (s: string) => SYMBOLS.find((x) => x.symbol === s) ?? SYMBOLS[0]!;

export const TF_SECONDS: Record<Timeframe, number> = {
  "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "4h": 14400, "1d": 86400, "1w": 604800,
};

const candleCache = new Map<string, Candle[]>();
export function genCandles(symbol: string, tf: Timeframe, count = 300): Candle[] {
  const key = `${symbol}:${tf}:${count}`;
  const hit = candleCache.get(key);
  if (hit) return hit;
  const info = getSymbol(symbol);
  const rnd = mulberry32(hashStr(key));
  const step = TF_SECONDS[tf];
  const vol = (info.category === "crypto" ? 0.006 : info.category === "metals" ? 0.003 : 0.0012) * Math.sqrt(step / 3600);
  const end = Math.floor(DEMO_NOW / step) * step;
  const out: Candle[] = [];
  // walk backward from base price so the last close sits near basePrice
  let price = info.basePrice * (1 + (rnd() - 0.5) * 0.08);
  let drift = 0;
  for (let i = 0; i < count; i++) {
    if (i % 40 === 0) drift = (rnd() - 0.5) * vol * 0.6;
    const open = price;
    const change = drift + (rnd() - 0.5) * 2 * vol;
    const close = open * (1 + change);
    const high = Math.max(open, close) * (1 + rnd() * vol * 0.6);
    const low = Math.min(open, close) * (1 - rnd() * vol * 0.6);
    out.push({ time: end - (count - 1 - i) * step, open, high, low, close, volume: Math.round((0.5 + rnd()) * 1000 * (1 + Math.abs(change) / vol)) });
    price = close;
  }
  const scale = info.basePrice / out[out.length - 1]!.close;
  const res = out.map((c) => ({ ...c, open: c.open * scale, high: c.high * scale, low: c.low * scale, close: c.close * scale }));
  candleCache.set(key, res);
  return res;
}

export function genTicker(symbol: string): Ticker {
  const c = genCandles(symbol, "1h", 300);
  const last24 = c.slice(-24);
  const last = c[c.length - 1]!;
  const first = last24[0]!;
  const rnd = mulberry32(hashStr(symbol + "t"));
  const changePct = ((last.close - first.open) / first.open) * 100;
  const atr = last24.reduce((a, x) => a + (x.high - x.low), 0) / last24.length;
  const conds: MarketCondition[] = ["Trending", "Ranging", "Volatile", "Compressing"];
  return {
    symbol,
    price: last.close,
    changePct,
    high24h: Math.max(...last24.map((x) => x.high)),
    low24h: Math.min(...last24.map((x) => x.low)),
    volume: last24.reduce((a, x) => a + x.volume, 0) * (getSymbol(symbol).category === "crypto" ? 120 : 40),
    volatility: (atr / last.close) * 100,
    trend: changePct > 0.4 ? "bullish" : changePct < -0.4 ? "bearish" : "neutral",
    condition: conds[Math.floor(rnd() * conds.length)]!,
  };
}

function findSwings(c: Candle[], k = 5): SwingPoint[] {
  const out: SwingPoint[] = [];
  for (let i = k; i < c.length - k; i++) {
    const w = c.slice(i - k, i + k + 1);
    if (c[i]!.high === Math.max(...w.map((x) => x.high))) out.push({ time: c[i]!.time, price: c[i]!.high, kind: "high" });
    else if (c[i]!.low === Math.min(...w.map((x) => x.low))) out.push({ time: c[i]!.time, price: c[i]!.low, kind: "low" });
  }
  return out;
}

/** Demo structure detection on mock candles. A real engine lives in the Python backend. */
export function genAnalysis(symbol: string, tf: Timeframe): ChartAnalysis {
  const c = genCandles(symbol, tf);
  const swings = findSwings(c);
  const events: StructureEvent[] = [];
  let lastHigh: SwingPoint | null = null, lastLow: SwingPoint | null = null;
  let trend: Bias = "neutral";
  let n = 1;
  let si = 0;
  for (let i = 0; i < c.length; i++) {
    const bar = c[i]!;
    while (si < swings.length && swings[si]!.time < bar.time - TF_SECONDS[tf] * 5) {
      const s = swings[si]!;
      if (s.kind === "high") lastHigh = s; else lastLow = s;
      si++;
    }
    if (lastHigh && bar.close > lastHigh.price) {
      const type = trend === "bearish" ? (n % 3 === 0 ? "MSS" : "CHoCH") : "BOS";
      events.push(mk(type, "bullish", lastHigh.price, bar.time));
      trend = "bullish"; lastHigh = null;
    } else if (lastLow && bar.close < lastLow.price) {
      const type = trend === "bullish" ? (n % 3 === 0 ? "MSS" : "CHoCH") : "BOS";
      events.push(mk(type, "bearish", lastLow.price, bar.time));
      trend = "bearish"; lastLow = null;
    }
  }
  function mk(type: StructureEvent["type"], direction: Bias, price: number, time: number): StructureEvent {
    const id = `SE-${String(n++).padStart(4, "0")}`;
    const confirmed = time + TF_SECONDS[tf] * 2 <= DEMO_NOW;
    return { id, type, direction, price, time, detectedAt: time, confirmedAt: confirmed ? time + TF_SECONDS[tf] * 2 : null, timeframe: tf, status: confirmed ? "Confirmed" : "Pending", scope: type === "BOS" && n % 2 ? "Minor" : "Major" };
  }
  const zones: Zone[] = [];
  for (let i = 2; i < c.length; i++) {
    const a = c[i - 2]!, b = c[i]!;
    if (b.low > a.high && (b.low - a.high) / a.high > 0.0015) zones.push({ id: `FVG-${i}`, kind: "FVG", direction: "bullish", from: a.high, to: b.low, startTime: c[i - 1]!.time });
    if (b.high < a.low && (a.low - b.high) / a.low > 0.0015) zones.push({ id: `FVG-${i}`, kind: "FVG", direction: "bearish", from: b.high, to: a.low, startTime: c[i - 1]!.time });
  }
  for (const e of events.slice(-6)) {
    const idx = c.findIndex((x) => x.time === e.time);
    const ob = c[Math.max(0, idx - 3)]!;
    zones.push({ id: `OB-${e.id}`, kind: "OB", direction: e.direction, from: ob.low, to: ob.high, startTime: ob.time });
  }
  const highs = swings.filter((s) => s.kind === "high").slice(-4);
  const lows = swings.filter((s) => s.kind === "low").slice(-4);
  highs.slice(-2).forEach((s) => zones.push({ id: `SR-H${s.time}`, kind: "SR", direction: "bearish", from: s.price, to: s.price, startTime: s.time }));
  lows.slice(-2).forEach((s) => zones.push({ id: `SR-L${s.time}`, kind: "SR", direction: "bullish", from: s.price, to: s.price, startTime: s.time }));
  const lastClose = c[c.length - 1]!.close;
  const liquidity: LiquidityEvent[] = [...highs, ...lows].map((s, i) => {
    const swept = s.kind === "high" ? c.some((x) => x.time > s.time && x.high > s.price) : c.some((x) => x.time > s.time && x.low < s.price);
    const reclaimed = swept && (s.kind === "high" ? lastClose < s.price : lastClose > s.price);
    const types: LiquidityEvent["type"][] = s.kind === "high" ? ["BSL", "EQH", "Sweep", "Stop Hunt"] : ["SSL", "EQL", "Sweep & Reclaim", "Sweep"];
    return { id: `LQ-${String(i + 1).padStart(3, "0")}`, type: swept ? types[2 + (i % 2)]! : types[i % 2]!, side: s.kind === "high" ? "buy" : "sell", price: s.price, time: s.time, timeframe: tf, status: reclaimed ? "Reclaimed" : swept ? "Swept" : "Resting", strength: 40 + ((i * 17) % 55) };
  });
  return { swings, events, zones: zones.slice(-24), liquidity };
}

export function genStructureSummary(symbol: string, tf: Timeframe): StructureSummary {
  const a = genAnalysis(symbol, tf);
  const ev = a.events;
  const lastBos = [...ev].reverse().find((e) => e.type === "BOS") ?? null;
  const lastChoch = [...ev].reverse().find((e) => e.type !== "BOS") ?? null;
  const minor = ev[ev.length - 1]?.direction ?? "neutral";
  const major = ev.slice(-6).filter((e) => e.direction === "bullish").length >= 3 ? "bullish" : "bearish";
  const highs = a.swings.filter((s) => s.kind === "high");
  const lows = a.swings.filter((s) => s.kind === "low");
  return {
    majorTrend: major, minorTrend: minor,
    phase: major === "bullish" ? (minor === "bullish" ? "Markup" : "Accumulation") : minor === "bearish" ? "Markdown" : "Distribution",
    lastBos, lastChoch,
    protectedHigh: highs[highs.length - 1]?.price ?? 0,
    protectedLow: lows[lows.length - 1]?.price ?? 0,
    bias: major === minor ? major : "neutral",
    quality: 50 + (hashStr(symbol + tf) % 45),
  };
}
