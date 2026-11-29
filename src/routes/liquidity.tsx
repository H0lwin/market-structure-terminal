import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useUI } from "@/stores/ui";
import { q } from "@/services/queries";
import { PageHeader, DemoBadge, Panel, Seg, Stat, KV } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { LiquidityEvent } from "@/types/market";
import { fmtPrice, fmtTime } from "@/utils/format";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/liquidity")({
  head: pageHead("Liquidity Analysis", "Buy-side and sell-side liquidity pools, equal highs/lows and sweeps."),
  component: Liquidity,
});

function Liquidity() {
  const { symbol, timeframe } = useUI();
  const { data: a } = useQuery(q.analysis(symbol, timeframe));
  const [status, setStatus] = useState<"All" | "Resting" | "Swept" | "Reclaimed">("All");
  const [sel, setSel] = useState<LiquidityEvent | null>(null);
  const all = a?.liquidity ?? [];
  const rows = all.filter((e) => status === "All" || e.status === status);
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Liquidity" description={`${symbol} · ${timeframe}`} actions={<DemoBadge />} />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Buy-side pools" value={all.filter((e) => e.side === "buy").length} />
        <Stat label="Sell-side pools" value={all.filter((e) => e.side === "sell").length} />
        <Stat label="Resting" value={all.filter((e) => e.status === "Resting").length} />
        <Stat label="Swept" value={all.filter((e) => e.status !== "Resting").length} tone="warn" />
      </div>
      <Panel title="Liquidity chart" bodyClass="h-[300px] p-0 sm:h-[380px]"><ChartPanel symbol={symbol} timeframe={timeframe} className="h-full" /></Panel>
      <Panel title="Liquidity events" actions={<Seg value={status} options={["All", "Resting", "Swept", "Reclaimed"] as const} onChange={setStatus} size="xs" />} bodyClass="p-0">
        <DataTable rows={rows} rowKey={(r) => r.id} onRow={setSel} cols={[
          { key: "t", label: "Type", render: (r) => <span className="font-semibold">{r.type}</span> },
          { key: "s", label: "Side", render: (r) => <span className={r.side === "buy" ? "text-bull" : "text-bear"}>{r.side}</span> },
          { key: "p", label: "Price", className: "text-right", render: (r) => <span className="num">{fmtPrice(symbol, r.price)}</span> },
          { key: "st", label: "Strength", className: "text-right", render: (r) => r.strength },
          { key: "tm", label: "Time", render: (r) => fmtTime(r.time) },
          { key: "x", label: "Status", render: (r) => r.status },
        ]} />
      </Panel>
      <Dialog open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <DialogContent>{sel && <>
          <DialogHeader><DialogTitle>{sel.type}</DialogTitle></DialogHeader>
          <KV k="Side" v={sel.side} /><KV k="Price" v={fmtPrice(symbol, sel.price)} /><KV k="Strength" v={sel.strength} />
          <KV k="Timeframe" v={sel.timeframe} /><KV k="Time" v={fmtTime(sel.time)} /><KV k="Status" v={sel.status} />
        </>}</DialogContent>
      </Dialog>
    </div>
  );
}
