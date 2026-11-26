import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useUI } from "@/stores/ui";
import { q } from "@/services/queries";
import { PageHeader, DemoBadge, Panel, BiasBadge, Seg, Stat, KV } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TIMEFRAMES, type StructureEvent } from "@/types/market";
import { fmtPrice, fmtTime } from "@/utils/format";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/market-structure")({
  head: pageHead("Market Structure", "BOS, CHoCH and MSS events, protected highs/lows and structural bias."),
  component: MarketStructure,
});

function MarketStructure() {
  const { symbol, timeframe, set } = useUI();
  const { data: s } = useQuery(q.structure(symbol, timeframe));
  const { data: a } = useQuery(q.analysis(symbol, timeframe));
  const [type, setType] = useState<"All" | "BOS" | "CHoCH" | "MSS">("All");
  const [sel, setSel] = useState<StructureEvent | null>(null);
  const rows = (a?.events ?? []).filter((e) => type === "All" || e.type === type).slice().reverse();
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Market Structure" description={`${symbol} · ${timeframe}`} actions={<><DemoBadge /><Seg value={timeframe} options={TIMEFRAMES} onChange={(v) => set({ timeframe: v })} size="xs" /></>} />
      {s && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
          <Stat label="Major trend" value={<BiasBadge bias={s.majorTrend} />} />
          <Stat label="Minor trend" value={<BiasBadge bias={s.minorTrend} />} />
          <Stat label="Phase" value={s.phase} />
          <Stat label="Bias" value={<BiasBadge bias={s.bias} />} />
          <Stat label="Protected high" value={fmtPrice(symbol, s.protectedHigh)} />
          <Stat label="Protected low" value={fmtPrice(symbol, s.protectedLow)} />
          <Stat label="Structure quality" value={`${s.quality}/100`} sub="Not a probability" />
        </div>
      )}
      <Panel title="Structure events" actions={<Seg value={type} options={["All", "BOS", "CHoCH", "MSS"] as const} onChange={setType} size="xs" />} bodyClass="p-0 max-h-[520px] overflow-auto">
        <DataTable rows={rows} rowKey={(r) => r.id} onRow={setSel} cols={[
          { key: "t", label: "Type", render: (r) => <span className="font-semibold">{r.type}</span> },
          { key: "d", label: "Direction", render: (r) => <BiasBadge bias={r.direction} /> },
          { key: "sc", label: "Scope", render: (r) => r.scope },
          { key: "p", label: "Price", className: "text-right", render: (r) => <span className="num">{fmtPrice(symbol, r.price)}</span> },
          { key: "tm", label: "Time", render: (r) => fmtTime(r.time) },
          { key: "st", label: "Status", render: (r) => r.status },
        ]} />
      </Panel>
      <Dialog open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <DialogContent>
          {sel && <>
            <DialogHeader><DialogTitle>{sel.type} · {sel.scope}</DialogTitle></DialogHeader>
            <KV k="Direction" v={<BiasBadge bias={sel.direction} />} />
            <KV k="Break price" v={fmtPrice(symbol, sel.price)} />
            <KV k="Candle time" v={fmtTime(sel.time)} />
            <KV k="Detected" v={fmtTime(sel.detectedAt)} />
            <KV k="Confirmed" v={sel.confirmedAt ? fmtTime(sel.confirmedAt) : "Pending"} />
            <KV k="Timeframe" v={sel.timeframe} />
            <KV k="Status" v={sel.status} />
          </>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
