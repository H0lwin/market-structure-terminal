import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { q } from "@/services/queries";
import { PageHeader, ErrorState, Loading, Panel, HealthBadge, Seg, KV } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fmtTime } from "@/utils/format";
import { pageHead } from "@/lib/head";
import type { SystemLog } from "@/types/system";

export const Route = createFileRoute("/system")({
  head: pageHead("System Monitor", "Backend, ASE and Toobit REST health and event logs."),
  component: SystemMonitor,
});

function SystemMonitor() {
  const healthQuery = useQuery(q.health());
  const logQuery = useQuery(q.logs());
  const health = healthQuery.data ?? [];
  const logs = logQuery.data ?? [];
  const [lvl, setLvl] = useState<"all" | "error" | "warn" | "info">("all");
  const [sel, setSel] = useState<SystemLog | null>(null);
  const rows = logs.filter((l) => lvl === "all" || l.level === lvl);
  const tone = (l: string) => (l === "error" ? "text-bear" : l === "warn" ? "text-warn" : "text-muted-foreground");
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="System Monitor" />
      {healthQuery.isError && <ErrorState error={healthQuery.error} onRetry={() => void healthQuery.refetch()} />}
      {healthQuery.isLoading && <Loading />}
      <div className="grid gap-2 md:grid-cols-3">
        {health.map((h) => <Panel key={h.name} title={h.name} actions={<HealthBadge state={h.status} />}><div className="text-xs text-muted-foreground">{h.detail}</div><KV k="Latency" v={h.latencyMs !== null ? `${h.latencyMs} ms` : "—"} /></Panel>)}
      </div>
      <Panel title="Event logs" actions={<Seg value={lvl} options={["all", "error", "warn", "info"] as const} onChange={setLvl} size="xs" />} bodyClass="p-0">
        {logQuery.isError ? <ErrorState error={logQuery.error} onRetry={() => void logQuery.refetch()} /> :
        logQuery.isLoading ? <Loading /> :
        <DataTable rows={rows} rowKey={(r) => r.id ?? `${r.at}-${r.message}`} empty="No events at this level." onRow={setSel} cols={[
          { key: "t", label: "Time", render: (r) => fmtTime(r.at, "HH:mm:ss") },
          { key: "l", label: "Level", render: (r) => <span className={`uppercase ${tone(r.level)}`}>{r.level}</span> },
          { key: "s", label: "Source", render: (r) => <span className="font-mono">{r.source}</span> },
          { key: "m", label: "Message", render: (r) => r.message },
        ]} />}
      </Panel>
      <Sheet open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <SheetContent className="w-full sm:max-w-md">{sel && <>
          <SheetHeader><SheetTitle>Log entry</SheetTitle></SheetHeader>
          <div className="px-4"><KV k="Time" v={fmtTime(sel.at, "MMM d HH:mm:ss")} /><KV k="Level" v={sel.level} /><KV k="Source" v={sel.source} />
            <pre className="mt-3 whitespace-pre-wrap rounded bg-muted p-2 font-mono text-[11px]">{sel.message}</pre></div>
        </>}</SheetContent>
      </Sheet>
    </div>
  );
}
