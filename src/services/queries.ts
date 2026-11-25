import { queryOptions } from "@tanstack/react-query";
import type { Timeframe } from "@/types/market";
import { services } from ".";

export const q = {
  tickers: () => queryOptions({ queryKey: ["tickers"], queryFn: () => services.market.getTickers() }),
  candles: (s: string, tf: Timeframe) => queryOptions({ queryKey: ["candles", s, tf], queryFn: () => services.market.getCandles(s, tf) }),
  analysis: (s: string, tf: Timeframe) => queryOptions({ queryKey: ["analysis", s, tf], queryFn: () => services.analysis.getAnalysis(s, tf) }),
  structure: (s: string, tf: Timeframe) => queryOptions({ queryKey: ["structure", s, tf], queryFn: () => services.analysis.getStructureSummary(s, tf) }),
  signals: () => queryOptions({ queryKey: ["signals"], queryFn: () => services.signals.getSignals(), staleTime: Infinity }),
  trades: () => queryOptions({ queryKey: ["trades"], queryFn: () => services.statistics.getTradeResults() }),
  calendar: () => queryOptions({ queryKey: ["calendar"], queryFn: () => services.calendar.getEvents() }),
  providers: () => queryOptions({ queryKey: ["providers"], queryFn: () => services.system.getProviders() }),
  health: () => queryOptions({ queryKey: ["health"], queryFn: () => services.system.getHealth() }),
  logs: () => queryOptions({ queryKey: ["logs"], queryFn: () => services.system.getLogs() }),
};
