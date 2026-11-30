import { queryOptions, useQuery } from "@tanstack/react-query";
import type { Timeframe } from "@/types/market";
import { IS_DEMO, services } from ".";
import { useUI } from "@/stores/ui";
import { ApiError, apiFetch } from "./api/client";
import type { IndicatorOptions } from "@/types/indicator";

const retry = (count: number, error: Error) =>
  count < 1 && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500);

export const q = {
  indicator: (symbol: string, tf: Timeframe, options: IndicatorOptions) => queryOptions({
    queryKey: ["indicator", symbol, tf, options],
    queryFn: ({ signal }) => services.analysis.getSnapshot(symbol, tf, options, signal),
    staleTime: 10_000, refetchInterval: IS_DEMO ? false : 20_000, retry,
  }),
  tickers: () => queryOptions({
    queryKey: ["tickers"], queryFn: services.market.getTickers,
    staleTime: 15_000, refetchInterval: IS_DEMO ? false : 15_000, retry,
  }),
  clock: () => queryOptions({
    queryKey: ["market-clock"],
    queryFn: async ({ signal }) => {
      const started = Date.now();
      const { serverTime } = await apiFetch<{ serverTime: number }>("/api/market/clock", { signal });
      return serverTime - (started + Date.now()) / 2;
    },
    staleTime: 60_000, refetchInterval: 60_000, retry,
  }),
  currentCandle: (s: string, tf: Timeframe) => queryOptions({
    queryKey: ["current-candle", s, tf],
    queryFn: ({ signal }) => services.market.getCandles(s, tf, 1, signal),
    staleTime: 5_000, refetchInterval: 15_000, refetchIntervalInBackground: true, retry,
  }),
  candles: (s: string, tf: Timeframe) => queryOptions({
    queryKey: ["candles", s, tf], queryFn: ({ signal }) => services.market.getCandles(s, tf, 600, signal),
    staleTime: 5_000, refetchInterval: IS_DEMO ? false : 15_000, retry,
  }),
  providers: () => queryOptions({ queryKey: ["providers"], queryFn: () => services.system.getProviders(), refetchInterval: 15_000, staleTime: 10_000, retry }),
  health: () => queryOptions({ queryKey: ["health"], queryFn: services.system.getHealth, refetchInterval: 15_000, staleTime: 10_000, retry }),
  logs: () => queryOptions({ queryKey: ["logs"], queryFn: services.system.getLogs, refetchInterval: 15_000, staleTime: 10_000, retry }),
};

export function useASE(symbol: string, tf: Timeframe, enabled = true, background = false) {
  const options = useUI((state) => state.indicator.options);
  const query = q.indicator(symbol, tf, options);
  return useQuery({ ...query, enabled, refetchInterval: background && !IS_DEMO ? 5_000 : (query.refetchInterval ?? false), refetchIntervalInBackground: background });
}
