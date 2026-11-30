import { createFileRoute } from "@tanstack/react-router";
import { useASE } from "@/services/queries";
import { useUI } from "@/stores/ui";
import { ErrorState, Loading, PageHeader } from "@/components/common";
import { PerfView } from "@/components/analytics/PerfView";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/statistics")({
  head: pageHead("Strategy Analytics", "Performance of completed setups in the ASE replay window."),
  component: Analytics,
});

function Analytics() {
  const { symbol, timeframe } = useUI();
  const result = useASE(symbol, timeframe);
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Strategy Analytics" description={symbol + " · " + timeframe + " · Closed ASE setups in the replay window"} />
      {result.isError ? <ErrorState error={result.error} onRetry={() => void result.refetch()} /> :
        result.isLoading ? <Loading /> : result.data && <PerfView trades={result.data.trades} />}
    </div>
  );
}
