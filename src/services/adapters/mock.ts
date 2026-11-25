import type { Services } from "../types";
import { genAnalysis, genCandles, genStructureSummary, genTicker, SYMBOLS } from "@/mocks/market";
import { genSignals } from "@/mocks/signals";
import { genEconomicEvents, genTradeResults, LOGS, PROVIDERS, SERVICES } from "@/mocks/system";
import { hashStr } from "@/mocks/rng";

const delay = <T,>(v: T, ms = 180) => new Promise<T>((r) => setTimeout(() => r(v), ms));

export const mockServices: Services = {
  market: {
    getTickers: () => delay(SYMBOLS.map((s) => genTicker(s.symbol))),
    getCandles: (s, tf, limit = 300) => delay(genCandles(s, tf, limit), 120),
  },
  analysis: {
    getAnalysis: (s, tf) => delay(genAnalysis(s, tf), 100),
    getStructureSummary: (s, tf) => delay(genStructureSummary(s, tf)),
  },
  signals: { getSignals: () => delay(genSignals()) },
  statistics: { getTradeResults: () => delay(genTradeResults()) },
  backtest: {
    run: async (req, onProgress) => {
      for (let p = 0; p <= 100; p += 5) { onProgress(p); await delay(null, 60); }
      return genTradeResults(hashStr(JSON.stringify(req)), 60 + (hashStr(req.symbol) % 80));
    },
  },
  calendar: { getEvents: () => delay(genEconomicEvents()) },
  system: { getProviders: () => delay(PROVIDERS), getHealth: () => delay(SERVICES), getLogs: () => delay(LOGS) },
  stream: { subscribe: () => () => {}, status: () => "disconnected" },
};
