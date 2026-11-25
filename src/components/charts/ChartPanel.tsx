import { useQuery } from "@tanstack/react-query";
import { q } from "@/services/queries";
import { useUI } from "@/stores/ui";
import type { Timeframe } from "@/types/market";
import type { Signal } from "@/types/signals";
import { CandleChart } from "./CandleChart";
import { ErrorState, Loading } from "@/components/common";

/** Data-connected chart: fetches candles + analysis through the service layer. */
export function ChartPanel({ symbol, timeframe, signal, fit, className }: { symbol: string; timeframe: Timeframe; signal?: Signal | undefined; fit?: number; className?: string }) {
  const overlays = useUI((s) => s.overlays);
  const showVolume = useUI((s) => s.showVolume);
  const candles = useQuery(q.candles(symbol, timeframe));
  const analysis = useQuery(q.analysis(symbol, timeframe));
  if (candles.isError) return <ErrorState error={candles.error} onRetry={() => void candles.refetch()} />;
  if (!candles.data) return <Loading label="Loading candles…" className="h-full" />;
  return <CandleChart symbol={symbol} candles={candles.data} analysis={analysis.data} overlays={overlays} signal={signal} showVolume={showVolume} fitSignal={fit ?? 0} {...(className ? { className } : {})} />;
}
