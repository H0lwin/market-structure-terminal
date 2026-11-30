import type { Services } from "../types";
import { genAnalysis, genCandles, genStructureSummary, genTicker, SYMBOLS } from "@/mocks/market";
import { LOGS, PROVIDERS, SERVICES } from "@/mocks/system";

const delay = <T,>(v: T, ms = 180) => new Promise<T>((r) => setTimeout(() => r(v), ms));

export const mockServices: Services = {
  market: {
    getTickers: () => delay(SYMBOLS.map((s) => genTicker(s.symbol))),
    getCandles: (s, tf, limit = 300) => delay(genCandles(s, tf, limit), 120),
  },
  analysis: {
    getSnapshot: (s, tf) => delay({
      analysis: genAnalysis(s, tf), summary: genStructureSummary(s, tf),
      signals: [], trades: [], confirmationThrough: null, through: 0, warnings: [],
      stats: [], stages: [], zones: [], trends: [], setups: [], events: [], funnel: [], rejections: [], counters: [],
      analyzedThrough: {},
    }),
  },
  backtest: {
    run: async () => {
      throw new Error("ASE backtesting requires the live backend.");
    },
  },
  system: { getProviders: () => delay(PROVIDERS), getHealth: () => delay(SERVICES), getLogs: () => delay(LOGS) },
  stream: { subscribe: () => () => {}, subscribeTickers: () => () => {} },
};
