import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useUI } from "@/stores/ui";
import { q } from "@/services/queries";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { OverlayToggles } from "@/components/charts/OverlayToggles";
import { StructureSummaryCard } from "@/components/market/StructureSummaryCard";
import { Panel, Seg, DemoBadge, BiasBadge } from "@/components/common";
import { TIMEFRAMES } from "@/types/market";
import { fmtPrice, fmtTime } from "@/utils/format";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/chart")({
  head: pageHead("Chart Workspace", "Full chart workspace with structure, liquidity and zone layers."),
  component: ChartWorkspace,
});

function ChartWorkspace() {
  const { symbol, timeframe, set } = useUI();
  const { data: a } = useQuery(q.analysis(symbol, timeframe));
  return (
    <div className="grid h-full min-h-[600px] grid-cols-1 gap-3 xl:grid-cols-[1fr_300px]">
      <Panel title={<span className="flex items-center gap-2"><span className="font-mono">{symbol}</span> · {timeframe}<DemoBadge /></span>}
        actions={<Seg value={timeframe} options={TIMEFRAMES} onChange={(v) => set({ timeframe: v })} size="xs" />} bodyClass="h-[560px] p-0">
        <ChartPanel symbol={symbol} timeframe={timeframe} className="h-full" />
      </Panel>
      <div className="flex flex-col gap-3">
        <Panel title="Layers"><OverlayToggles /></Panel>
        <StructureSummaryCard symbol={symbol} timeframe={timeframe} />
        <Panel title="Recent structure events" bodyClass="max-h-64 overflow-auto p-0">
          {(a?.events ?? []).slice(-12).reverse().map((e) => (
            <div key={e.id} className="flex items-center justify-between border-b border-border/60 px-3 py-1.5 text-xs">
              <span className="font-semibold">{e.type}</span><BiasBadge bias={e.direction} />
              <span className="num">{fmtPrice(symbol, e.price)}</span><span className="text-muted-foreground">{fmtTime(e.time, "MMM d HH:mm")}</span>
            </div>
          ))}
        </Panel>
      </div>
    </div>
  );
}
