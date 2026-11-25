import type { EconomicEvent, ProviderStatus, ServiceHealth, SystemLog, TradeResult } from "@/types/system";
import { DEMO_NOW, mulberry32 } from "./rng";
import { SYMBOLS } from "./market";
import { STRATEGIES } from "@/types/signals";

export const PROVIDERS: ProviderStatus[] = [
  { id: "toobit", name: "Toobit", dataType: "Crypto spot · OHLCV, ticker, depth", status: "not-configured", lastUpdate: null, latencyMs: null, symbols: 5, error: "Backend adapter not connected" },
  { id: "mt5", name: "MetaTrader 5", dataType: "Forex & metals · OHLCV, ticks", status: "not-configured", lastUpdate: null, latencyMs: null, symbols: 7, error: "Bridge process not running" },
  { id: "custom", name: "Custom Provider", dataType: "Any · REST / WebSocket", status: "offline", lastUpdate: null, latencyMs: null, symbols: 0, error: null },
];

export const SERVICES: ServiceHealth[] = [
  { name: "FastAPI Backend", status: "offline", detail: "No response from VITE_API_BASE_URL", latencyMs: null },
  { name: "WebSocket Stream", status: "offline", detail: "Not connected", latencyMs: null },
  { name: "Database", status: "not-configured", detail: "Managed by backend", latencyMs: null },
  { name: "Redis", status: "not-configured", detail: "Managed by backend", latencyMs: null },
  { name: "Market Data", status: "degraded", detail: "Serving demo dataset", latencyMs: 0 },
  { name: "Frontend Mock Layer", status: "online", detail: "All services mocked", latencyMs: 1 },
];

export const LOGS: SystemLog[] = [
  { at: DEMO_NOW - 40, level: "warn", source: "api", message: "Backend unreachable — falling back to mock services" },
  { at: DEMO_NOW - 95, level: "error", source: "ws", message: "WebSocket handshake failed (ECONNREFUSED)" },
  { at: DEMO_NOW - 320, level: "info", source: "app", message: "Preferences restored from local storage" },
  { at: DEMO_NOW - 900, level: "info", source: "mock", message: "Demo dataset generated (12 symbols, 8 timeframes)" },
  { at: DEMO_NOW - 1800, level: "warn", source: "provider", message: "MT5 bridge not configured" },
];

export function genEconomicEvents(): EconomicEvent[] {
  const rnd = mulberry32(7);
  const names: [string, string][] = [["Non-Farm Payrolls", "USD"], ["CPI y/y", "USD"], ["FOMC Rate Decision", "USD"], ["ECB Press Conference", "EUR"], ["German Ifo Business Climate", "EUR"], ["BoE Rate Decision", "GBP"], ["UK GDP m/m", "GBP"], ["BoJ Policy Statement", "JPY"], ["Tokyo Core CPI", "JPY"], ["RBA Minutes", "AUD"], ["Employment Change", "CAD"], ["Unemployment Claims", "USD"], ["Retail Sales m/m", "USD"], ["Flash PMI", "EUR"], ["ISM Manufacturing", "USD"], ["Core PCE m/m", "USD"]];
  const imp: EconomicEvent["impact"][] = ["High", "Medium", "Low"];
  return names.map(([name, ccy], i) => {
    const at = DEMO_NOW + Math.round((i - 6) * 0.7 * 86400 + rnd() * 20000);
    const prev = (rnd() * 4).toFixed(1);
    return { id: `EV-${i}`, name, currency: ccy, at, impact: imp[i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : 2]!, previous: `${prev}%`, forecast: `${(Number(prev) + (rnd() - 0.5)).toFixed(1)}%`, actual: at < DEMO_NOW ? `${(Number(prev) + (rnd() - 0.5) * 1.4).toFixed(1)}%` : null };
  }).sort((a, b) => a.at - b.at);
}

/** DEMO DATASET: 180 synthetic closed setups. Not real performance. */
export function genTradeResults(seed = 99, n = 180): TradeResult[] {
  const rnd = mulberry32(seed);
  const tfs = ["15m", "1h", "4h", "1d"];
  return Array.from({ length: n }, (_, i) => {
    const sym = SYMBOLS[Math.floor(rnd() * 8)]!;
    const openedAt = DEMO_NOW - (n - i) * 86400 * 1.1;
    const win = rnd() < 0.46;
    return { id: `T${i}`, symbol: sym.symbol, strategy: STRATEGIES[Math.floor(rnd() * STRATEGIES.length)]!, timeframe: tfs[Math.floor(rnd() * 4)]!, market: sym.category, direction: rnd() > 0.5 ? "long" : "short", openedAt, closedAt: openedAt + 3600 * (2 + rnd() * 40), r: win ? +(1 + rnd() * 2.5).toFixed(2) : rnd() < 0.15 ? 0 : -1 };
  });
}
