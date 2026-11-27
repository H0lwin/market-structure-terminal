import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { q } from "@/services/queries";
import { PageHeader, DemoBadge } from "@/components/common";
import { PerfView } from "@/components/analytics/PerfView";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/statistics")({
  head: pageHead("Strategy Analytics", "Win rate, expectancy, drawdown and breakdowns over a defined demo dataset."),
  component: Analytics,
});

function Analytics() {
  const { data = [] } = useQuery(q.trades());
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Strategy Analytics" description="Computed over a synthetic demo dataset of closed setups. Not real performance." actions={<DemoBadge />} />
      <PerfView trades={data} />
    </div>
  );
}
