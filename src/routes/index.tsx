import { createFileRoute } from "@tanstack/react-router";
import { useUI } from "@/stores/ui";
import { useTicker } from "@/hooks/use-ticker";
import { Panel, Stat, DemoBadge, Seg, BiasBadge } from "@/components/common";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { OverlayToggles } from "@/components/charts/OverlayToggles";
import { Watchlist } from "@/components/market/Watchlist";
import { StructureSummaryCard } from "@/components/market/StructureSummaryCard";
import { TIMEFRAMES } from "@/types/market";
import { fmtCompact, fmtPct, fmtPrice } from "@/utils/format";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Overview — Meridian Analysis Terminal" },
      { name: "description", content: "Market summary, chart with structure overlays, and watchlist." },
      { property: "og:title", content: "Overview — Meridian Analysis Terminal" },
      { property: "og:description", content: "Market summary, chart with structure overlays, and watchlist." },
    ],
  }),
  component: Overview,
});

function Overview() {
  const { symbol, timeframe, set } = useUI();
  const { data: t } = useTicker(symbol);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2"><h1 className="text-lg font-semibold">Overview</h1><DemoBadge /></div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
        <Stat label="Symbol" value={symbol} />
        <Stat label="Price" value={t ? fmtPrice(symbol, t.price) : "—"} />
        <Stat label="24h Change" value={t ? fmtPct(t.changePct) : "—"} tone={t && t.changePct >= 0 ? "bull" : "bear"} />
        <Stat label="24h High" value={t ? fmtPrice(symbol, t.high24h) : "—"} />
        <Stat label="24h Low" value={t ? fmtPrice(symbol, t.low24h) : "—"} />
        <Stat label="Volume" value={t ? fmtCompact(t.volume) : "—"} />
        <Stat label="Volatility" value={t ? `${t.volatility.toFixed(2)}%` : "—"} />
        <Stat label="Condition" value={t ? t.condition : "—"} sub={t ? <BiasBadge bias={t.trend} /> : undefined} />
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_320px]">
        <Panel title={`${symbol} · ${timeframe}`} actions={<><Seg value={timeframe} options={TIMEFRAMES} onChange={(v) => set({ timeframe: v })} size="xs" /><OverlayToggles /></>} bodyClass="h-[460px]">
          <ChartPanel symbol={symbol} timeframe={timeframe} />
        </Panel>
        <div className="flex flex-col gap-3">
          <Panel title="Market Structure"><StructureSummaryCard symbol={symbol} timeframe={timeframe} /></Panel>
          <Panel title="Watchlist" bodyClass="max-h-[300px] overflow-auto"><Watchlist /></Panel>
        </div>
      </div>
    </div>
  );
}
