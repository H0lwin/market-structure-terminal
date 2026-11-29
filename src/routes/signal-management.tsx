import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useSignals } from "@/hooks/use-signals";
import { useTickers } from "@/hooks/use-ticker";
import { useSignalTracking } from "@/stores/signals";
import { PageHeader, DemoBadge, Panel, Stat, StatusBadge, DirectionBadge, KV } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ACTIVE_STATUSES, type Signal, type SignalStatus } from "@/types/signals";
import { fmtPrice, fmtR } from "@/utils/format";
import { setupRisk } from "@/utils/risk";
import { pageHead } from "@/lib/head";
import { toast } from "sonner";

export const Route = createFileRoute("/signal-management")({
  head: pageHead("Signal Management", "Track open hypothetical setups: targets, break-even and closing outcomes."),
  component: Management,
});

function Management() {
  const { data = [] } = useSignals();
  const { data: tickers = [] } = useTickers();
  const { setStatus, patch } = useSignalTracking();
  const [sel, setSel] = useState<Signal | null>(null);
  const [closing, setClosing] = useState<Signal | null>(null);
  const open = data.filter((s) => ACTIVE_STATUSES.includes(s.status));
  const price = (s: Signal) => tickers.find((t) => t.symbol === s.symbol)?.price ?? s.entry;
  const totalOpenR = open.reduce((a, s) => a + setupRisk(s, price(s)).openR, 0);
  const cur = sel ? data.find((s) => s.id === sel.id) ?? null : null;
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Signal Management" description="Simulated tracking only — no orders are placed." actions={<DemoBadge />} />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Open setups" value={open.length} />
        <Stat label="At break-even" value={open.filter((s) => s.status === "BREAK EVEN").length} />
        <Stat label="TP1 reached" value={open.filter((s) => s.tpHit[0]).length} tone="bull" />
        <Stat label="Unrealized (hyp.)" value={fmtR(totalOpenR)} tone={totalOpenR >= 0 ? "bull" : "bear"} />
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_340px]">
        <Panel bodyClass="p-0">
          <DataTable rows={open} rowKey={(r) => r.id} onRow={setSel} selected={cur?.id ?? null} cols={[
            { key: "s", label: "Symbol", render: (r) => <span className="font-mono font-semibold">{r.symbol}</span> },
            { key: "d", label: "Dir", render: (r) => <DirectionBadge direction={r.direction} /> },
            { key: "e", label: "Entry", className: "text-right", render: (r) => <span className="num">{fmtPrice(r.symbol, r.entry)}</span> },
            { key: "p", label: "Price", className: "text-right", render: (r) => <span className="num">{fmtPrice(r.symbol, price(r))}</span> },
            { key: "r", label: "Open R", className: "text-right", render: (r) => { const v = setupRisk(r, price(r)).openR; return <span className={v >= 0 ? "num text-bull" : "num text-bear"}>{fmtR(v)}</span>; } },
            { key: "tp", label: "TPs", render: (r) => r.tpHit.map((h, i) => <span key={i} className={h ? "mr-1 text-bull" : "mr-1 text-subtle"}>TP{i + 1}</span>) },
            { key: "x", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
          ]} />
        </Panel>
        <Panel title="Management">
          {!cur ? <div className="py-8 text-center text-xs text-muted-foreground">Select a setup</div> : (() => { const r = setupRisk(cur, price(cur)); return (
            <div className="flex flex-col gap-1">
              <KV k="Setup" v={`${cur.id} · ${cur.symbol}`} />
              <KV k="Initial risk" v={fmtPrice(cur.symbol, r.initialRisk)} />
              <KV k="Remaining risk" v={fmtPrice(cur.symbol, r.remainingRisk)} />
              <KV k="Break-even level" v={fmtPrice(cur.symbol, r.breakEven)} />
              <KV k="R:R to TP2" v={r.rr.toFixed(2)} />
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[0, 1, 2].map((i) => <Button key={i} size="sm" variant="outline" disabled={cur.tpHit[i]} onClick={() => { const t = [...cur.tpHit] as [boolean, boolean, boolean]; t[i] = true; patch(cur.id, { tpHit: t }); setStatus(cur.id, "PARTIAL TP", `TP${i + 1} reached`); toast.success(`TP${i + 1} marked`); }}>Mark TP{i + 1}</Button>)}
                <Button size="sm" variant="outline" onClick={() => { setStatus(cur.id, "BREAK EVEN", "Stop moved to entry"); toast("Moved to break-even"); }}>Move to BE</Button>
                <Button size="sm" className="col-span-2" onClick={() => setClosing(cur)}>Close setup…</Button>
              </div>
            </div>); })()}
        </Panel>
      </div>
      {closing && <CloseDialog s={closing} onClose={() => setClosing(null)} onConfirm={(st, rv, reason) => { setStatus(closing.id, st, reason); patch(closing.id, { outcomeR: rv }); toast.success(`${closing.id} closed as ${st}`); setClosing(null); setSel(null); }} />}
    </div>
  );
}

function CloseDialog({ s, onClose, onConfirm }: { s: Signal; onClose: () => void; onConfirm: (st: SignalStatus, r: number, reason: string) => void }) {
  const [st, setSt] = useState<SignalStatus>("TARGET REACHED");
  const [r, setR] = useState("2");
  const [reason, setReason] = useState("");
  const rv = Number(r);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Close {s.id}</DialogTitle></DialogHeader>
        <div className="flex flex-col gap-2 text-xs">
          <Select value={st} onValueChange={(v) => setSt(v as SignalStatus)}>
            <SelectTrigger><SelectValue>{st}</SelectValue></SelectTrigger>
            <SelectContent>{(["TARGET REACHED", "STOPPED", "INVALIDATED", "EXPIRED"] as SignalStatus[]).map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent>
          </Select>
          <label>Outcome (R multiple)<Input type="number" step="0.1" value={r} onChange={(e) => setR(e.target.value)} /></label>
          <label>Reason<Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional" /></label>
          {Number.isNaN(rv) && <span className="text-bear">Enter a valid number</span>}
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={Number.isNaN(rv)} onClick={() => onConfirm(st, rv, reason || `Closed: ${st}`)}>Confirm close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
