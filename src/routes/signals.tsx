import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useSignals } from "@/hooks/use-signals";
import { useSignalTracking } from "@/stores/signals";
import { PageHeader, DemoBadge, Panel, Seg, StatusBadge, DirectionBadge, KV, Loading } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ACTIVE_STATUSES, STRATEGIES, type Signal } from "@/types/signals";
import { fmtAge, fmtPrice, fmtR, fmtTime } from "@/utils/format";
import { riskReward } from "@/utils/risk";
import { pageHead } from "@/lib/head";
import { toast } from "sonner";

export const Route = createFileRoute("/signals")({
  head: pageHead("Signals Center", "Hypothetical setups with structure quality, historical context and lifecycle."),
  component: SignalsCenter,
});

function SignalsCenter() {
  const { data, isLoading } = useSignals();
  const [tab, setTab] = useState<"Active" | "Closed" | "All">("Active");
  const [strat, setStrat] = useState("All");
  const [q, setQ] = useState("");
  const [selId, setSelId] = useState<string | null>(null);
  const rows = useMemo(() => (data ?? []).filter((s) =>
    (tab === "All" || (tab === "Active") === ACTIVE_STATUSES.includes(s.status)) &&
    (strat === "All" || s.strategy === strat) && s.symbol.toLowerCase().includes(q.toLowerCase())), [data, tab, strat, q]);
  const sel = data?.find((s) => s.id === selId);
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Signals Center" description="Setups are hypothetical. Structure quality is not a probability of profit." actions={<DemoBadge />} />
      <div className="flex flex-wrap items-center gap-2">
        <Seg value={tab} options={["Active", "Closed", "All"] as const} onChange={setTab} />
        <Seg value={strat} options={["All", ...STRATEGIES]} onChange={setStrat} size="xs" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Symbol…" className="h-7 w-36 text-xs" />
        <span className="text-xs sm:ml-auto text-muted-foreground">{rows.length} setups</span>
      </div>
      <Panel bodyClass="p-0">
        {isLoading ? <Loading /> : <DataTable rows={rows} rowKey={(r) => r.id} onRow={(r) => setSelId(r.id)} selected={selId} cols={[
          { key: "id", label: "ID", render: (r) => <span className="font-mono text-muted-foreground">{r.id}</span> },
          { key: "s", label: "Symbol", render: (r) => <span className="font-mono font-semibold">{r.symbol}</span> },
          { key: "d", label: "Dir", render: (r) => <DirectionBadge direction={r.direction} /> },
          { key: "st", label: "Strategy", render: (r) => r.strategy },
          { key: "tf", label: "TF", render: (r) => r.timeframe },
          { key: "e", label: "Entry", className: "text-right", render: (r) => <span className="num">{fmtPrice(r.symbol, r.entry)}</span> },
          { key: "rr", label: "R:R (TP2)", className: "text-right", render: (r) => <span className="num">{riskReward(r.entry, r.stopLoss, r.tp2).toFixed(2)}</span> },
          { key: "q", label: "Quality", className: "text-right", render: (r) => <span className="num">{r.structureQuality}</span> },
          { key: "wr", label: "Hist. WR", className: "text-right", render: (r) => <span className="num">{r.historicalWinRate}% <span className="text-subtle">n={r.sampleSize}</span></span> },
          { key: "x", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
          { key: "a", label: "Age", render: (r) => fmtAge(r.createdAt) },
        ]} />}
      </Panel>
      <Sheet open={!!sel} onOpenChange={(o) => !o && setSelId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[480px]">{sel && <SignalDetail s={sel} />}</SheetContent>
      </Sheet>
    </div>
  );
}

function SignalDetail({ s }: { s: Signal }) {
  const { setStatus, patch } = useSignalTracking();
  const [note, setNote] = useState(s.notes);
  const active = ACTIVE_STATUSES.includes(s.status);
  return (
    <>
      <SheetHeader><SheetTitle className="flex items-center gap-2"><span className="font-mono">{s.symbol}</span><DirectionBadge direction={s.direction} /><StatusBadge status={s.status} /></SheetTitle></SheetHeader>
      <div className="flex flex-col gap-3 px-4 pb-6">
        <div className="h-56 overflow-hidden rounded border border-border"><ChartPanel symbol={s.symbol} timeframe={s.timeframe} signal={s} fit={1} className="h-full" /></div>
        <div><div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Setup</div>
          <KV k="Strategy" v={`${s.strategy} · ${s.timeframe}`} />
          <KV k="Entry zone" v={`${fmtPrice(s.symbol, s.entryZone[0])} – ${fmtPrice(s.symbol, s.entryZone[1])}`} />
          <KV k="Stop loss" v={fmtPrice(s.symbol, s.stopLoss)} tone="bear" />
          <KV k="TP1 / TP2 / TP3" v={`${fmtPrice(s.symbol, s.tp1)} / ${fmtPrice(s.symbol, s.tp2)} / ${fmtPrice(s.symbol, s.tp3)}`} tone="bull" />
        </div>
        <div><div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Quality</div>
          <KV k="Structure quality" v={`${s.structureQuality}/100 (not a probability)`} />
          <KV k="Historical win rate" v={`${s.historicalWinRate}% over ${s.sampleSize} demo samples`} />
          {s.outcomeR !== null && <KV k="Outcome" v={fmtR(s.outcomeR)} {...(s.outcomeR !== 0 ? { tone: s.outcomeR > 0 ? "bull" as const : "bear" as const } : {})} />}
          {s.invalidationReason && <KV k="Invalidation" v={s.invalidationReason} />}
        </div>
        <div><div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Lifecycle</div>
          {s.history.map((h, i) => <div key={i} className="flex justify-between border-l-2 border-primary/50 py-0.5 pl-2 text-xs"><span>{h.status}{h.note ? ` — ${h.note}` : ""}</span><span className="text-muted-foreground">{fmtTime(h.at)}</span></div>)}
        </div>
        <div><div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Notes</div>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} className="text-xs" rows={3} />
          <Button size="sm" variant="outline" className="mt-1" onClick={() => { patch(s.id, { notes: note }); toast.success("Note saved"); }}>Save note</Button>
        </div>
        {active && <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => { setStatus(s.id, "ACTIVE", "Marked active (simulated)"); toast("Tracking as active"); }}>Mark active</Button>
          <Button size="sm" variant="outline" onClick={() => { setStatus(s.id, "INVALIDATED", "Manually invalidated"); patch(s.id, { invalidationReason: "Manually invalidated", outcomeR: 0 }); toast("Setup invalidated"); }}>Invalidate</Button>
        </div>}
      </div>
    </>
  );
}
