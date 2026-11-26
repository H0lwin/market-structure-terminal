import { createFileRoute } from "@tanstack/react-router";
import { useTickers } from "@/hooks/use-ticker";
import { PageHeader, DemoBadge, Panel, BiasBadge, Stat } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/market-conditions")({
  head: pageHead("Market Conditions", "Market regime classification: trending, ranging, volatile or compressing."),
  component: Conditions,
});
const CONDS = ["Trending", "Ranging", "Volatile", "Compressing"] as const;

function Conditions() {
  const { data = [] } = useTickers();
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Market Conditions" description="Regime classification per symbol, derived from trend and ATR." actions={<DemoBadge />} />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {CONDS.map((c) => <Stat key={c} label={c} value={data.filter((t) => t.condition === c).length} sub="symbols" />)}
      </div>
      <Panel title="Regime by symbol" bodyClass="p-0">
        <DataTable rows={data} rowKey={(r) => r.symbol} cols={[
          { key: "s", label: "Symbol", render: (r) => <span className="font-mono font-semibold">{r.symbol}</span> },
          { key: "c", label: "Condition", render: (r) => r.condition },
          { key: "t", label: "Trend", render: (r) => <BiasBadge bias={r.trend} /> },
          { key: "v", label: "Volatility (ATR %)", render: (r) => (
            <div className="flex items-center gap-2"><div className="h-1.5 w-24 rounded bg-muted"><div className="h-full rounded bg-primary" style={{ width: `${Math.min(100, r.volatility * 30)}%` }} /></div><span className="num">{r.volatility.toFixed(2)}</span></div>
          ) },
        ]} />
      </Panel>
    </div>
  );
}
