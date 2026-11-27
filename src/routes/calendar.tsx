import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { q } from "@/services/queries";
import { PageHeader, DemoBadge, Panel, Seg, KV } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { DEMO_NOW } from "@/mocks/rng";
import { fmtTime } from "@/utils/format";
import { pageHead } from "@/lib/head";
import type { EconomicEvent } from "@/types/system";
import { toast } from "sonner";

export const Route = createFileRoute("/calendar")({
  head: pageHead("Economic Calendar", "Scheduled macro events with impact, forecast and actual values."),
  component: Calendar,
});

function Calendar() {
  const { data = [] } = useQuery(q.calendar());
  const [impact, setImpact] = useState<"All" | "High" | "Medium" | "Low">("All");
  const [ccy, setCcy] = useState("All");
  const [sel, setSel] = useState<EconomicEvent | null>(null);
  const [alerts, setAlerts] = useState<Record<string, boolean>>({});
  const ccys = ["All", ...new Set(data.map((e) => e.currency))];
  const rows = data.filter((e) => (impact === "All" || e.impact === impact) && (ccy === "All" || e.currency === ccy));
  const tone = (i: string) => (i === "High" ? "text-bear" : i === "Medium" ? "text-warn" : "text-muted-foreground");
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Economic Calendar" description="Times shown in UTC." actions={<DemoBadge />} />
      <div className="flex flex-wrap gap-2"><Seg value={impact} options={["All", "High", "Medium", "Low"] as const} onChange={setImpact} /><Seg value={ccy} options={ccys} onChange={setCcy} size="xs" /></div>
      <Panel bodyClass="p-0">
        <DataTable rows={rows} rowKey={(r) => r.id} onRow={setSel} cols={[
          { key: "t", label: "Time", render: (r) => <span className={r.at < DEMO_NOW ? "text-muted-foreground" : ""}>{fmtTime(r.at, "EEE MMM d, HH:mm")}</span> },
          { key: "c", label: "CCY", render: (r) => <span className="font-mono">{r.currency}</span> },
          { key: "i", label: "Impact", render: (r) => <span className={tone(r.impact)}>{r.impact}</span> },
          { key: "n", label: "Event", render: (r) => r.name },
          { key: "a", label: "Actual", render: (r) => r.actual ?? "—" },
          { key: "f", label: "Forecast", render: (r) => r.forecast },
          { key: "p", label: "Previous", render: (r) => r.previous },
          { key: "al", label: "Alert", render: (r) => alerts[r.id] ? "On" : "" },
        ]} />
      </Panel>
      <Dialog open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <DialogContent>{sel && <>
          <DialogHeader><DialogTitle>{sel.name}</DialogTitle></DialogHeader>
          <KV k="Currency" v={sel.currency} /><KV k="Time" v={fmtTime(sel.at, "EEE MMM d, HH:mm")} /><KV k="Impact" v={sel.impact} />
          <KV k="Previous" v={sel.previous} /><KV k="Forecast" v={sel.forecast} /><KV k="Actual" v={sel.actual ?? "Pending"} />
          <label className="mt-2 flex items-center justify-between text-xs">Alert 15 min before
            <Switch checked={!!alerts[sel.id]} onCheckedChange={(v) => { setAlerts((a) => ({ ...a, [sel.id]: v })); toast(v ? "Alert set" : "Alert removed"); }} /></label>
        </>}</DialogContent>
      </Dialog>
    </div>
  );
}
