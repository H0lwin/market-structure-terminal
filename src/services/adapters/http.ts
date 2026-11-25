import type { Services } from "../types";
import { apiFetch } from "../api/client";
import { mockServices } from "./mock";

/** FastAPI implementation. Endpoint paths are the agreed backend contract. */
export const httpServices: Services = {
  market: {
    getTickers: () => apiFetch("/api/market/tickers"),
    getCandles: (s, tf, limit = 300) => apiFetch(`/api/market/candles?symbol=${s}&tf=${tf}&limit=${limit}`),
  },
  analysis: {
    getAnalysis: (s, tf) => apiFetch(`/api/analysis/${s}?tf=${tf}`),
    getStructureSummary: (s, tf) => apiFetch(`/api/structure/${s}/summary?tf=${tf}`),
  },
  signals: { getSignals: () => apiFetch("/api/signals") },
  statistics: { getTradeResults: () => apiFetch("/api/statistics/trades") },
  backtest: {
    run: async (req, onProgress) => {
      onProgress(10);
      const r = await apiFetch<Awaited<ReturnType<Services["backtest"]["run"]>>>("/api/backtest", { method: "POST", body: JSON.stringify(req), timeoutMs: 600000 });
      onProgress(100);
      return r;
    },
  },
  calendar: { getEvents: () => apiFetch("/api/calendar") },
  system: {
    getProviders: () => apiFetch("/api/providers"),
    getHealth: () => apiFetch("/api/health"),
    getLogs: () => apiFetch("/api/logs"),
  },
  stream: mockServices.stream, // TODO: WebSocket implementation against API_CONFIG.wsUrl
};
