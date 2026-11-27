import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { q } from "@/services/queries";
import { PageHeader, DemoBadge, Panel, HealthBadge, KV } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtAge } from "@/utils/format";
import { pageHead } from "@/lib/head";
import type { ProviderStatus } from "@/types/system";
import { toast } from "sonner";

export const Route = createFileRoute("/data-sources")({
  head: pageHead("Data Sources", "Configure and test market data providers: Toobit, MetaTrader 5 and custom feeds."),
  component: DataSources,
});

const FIELDS: Record<string, string[]> = { toobit: ["REST endpoint", "WebSocket endpoint"], mt5: ["Bridge host", "Bridge port", "Terminal path"], custom: ["Base URL", "Format"] };

function DataSources() {
  const { data = [] } = useQuery(q.providers());
  const [cfg, setCfg] = useState<ProviderStatus | null>(null);
  const [testing, setTesting] = useState(false);
  const test = async () => {
    setTesting(true); await new Promise((r) => setTimeout(r, 900)); setTesting(false);
    toast.error("Connection test failed: backend not reachable. Credentials are configured on the backend, never in this app.");
  };
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Data Sources" description="API keys and secrets live on the backend only." actions={<DemoBadge />} />
      <div className="grid gap-3 md:grid-cols-3">
        {data.map((p) => (
          <Panel key={p.id} title={p.name} actions={<HealthBadge state={p.status} />}>
            <div className="text-xs text-muted-foreground">{p.dataType}</div>
            <div className="mt-2"><KV k="Symbols" v={p.symbols} /><KV k="Latency" v={p.latencyMs !== null ? `${p.latencyMs} ms` : "—"} /><KV k="Last update" v={p.lastUpdate ? fmtAge(p.lastUpdate) : "Never"} /></div>
            {p.error && <div className="mt-2 text-[11px] text-warn">{p.error}</div>}
            <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" onClick={() => setCfg(p)}>Configure</Button><Button size="sm" variant="ghost" disabled={testing} onClick={() => void test()}>{testing ? "Testing…" : "Test connection"}</Button></div>
          </Panel>
        ))}
      </div>
      <Dialog open={!!cfg} onOpenChange={(o) => !o && setCfg(null)}>
        <DialogContent>{cfg && <>
          <DialogHeader><DialogTitle>{cfg.name} configuration</DialogTitle></DialogHeader>
          {(FIELDS[cfg.id] ?? []).map((f) => <div key={f} className="flex flex-col gap-1"><Label className="text-xs">{f}</Label><Input className="h-8 text-xs" placeholder="Set on backend" /></div>)}
          <p className="text-[11px] text-muted-foreground">Connection settings are sent to the backend. Secret keys are never stored in the browser.</p>
          <DialogFooter><Button variant="outline" onClick={() => setCfg(null)}>Cancel</Button><Button onClick={() => { toast("Saved locally — will apply once the backend is connected"); setCfg(null); }}>Save</Button></DialogFooter>
        </>}</DialogContent>
      </Dialog>
    </div>
  );
}
