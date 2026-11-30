import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { q } from "@/services/queries";
import { IS_DEMO, services } from "@/services";
import { PageHeader, Panel, HealthBadge, KV, ErrorState, Loading } from "@/components/common";
import { Button } from "@/components/ui/button";
import { fmtTime } from "@/utils/format";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/data-sources")({
  head: pageHead("Data Sources", "Connection status for the Toobit USDT-M feed."),
  component: DataSources,
});

function DataSources() {
  const client = useQueryClient();
  const providers = useQuery(q.providers());
  const check = useMutation({
    mutationFn: () => services.system.getProviders(true),
    onSuccess: (data) => {
      client.setQueryData(q.providers().queryKey, data);
      void client.invalidateQueries({ queryKey: ["health"] });
    },
  });
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Data Sources" description="Toobit public futures data requires no API key." />
      {providers.isLoading && <Loading />}
      {providers.isError && <ErrorState error={providers.error} onRetry={() => void providers.refetch()} />}
      <div className="grid gap-3 md:grid-cols-2">
        {providers.data?.map((provider) => (
          <Panel key={provider.id} title={provider.name} actions={<HealthBadge state={provider.status} />}>
            <KV k="Feed" v={provider.dataType} />
            <KV k="Active contracts" v={provider.symbols} />
            <KV k="Latency" v={provider.latencyMs === null ? "—" : provider.latencyMs + " ms"} />
            <KV k="Last response" v={provider.lastUpdate ? fmtTime(provider.lastUpdate) : "—"} />
            {provider.error && <p className="my-2 text-xs text-warn">{provider.error}</p>}
            {!IS_DEMO && <Button className="mt-2" size="sm" variant="outline" disabled={check.isPending} onClick={() => check.mutate()}>
              {check.isPending ? "Checking…" : "Test connection"}
            </Button>}
            {check.isError && <p className="mt-2 text-xs text-bear">{check.error.message}</p>}
          </Panel>
        ))}
      </div>
    </div>
  );
}
