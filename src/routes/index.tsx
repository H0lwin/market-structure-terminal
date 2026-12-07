import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useUI } from "@/stores/ui";
import { useTicker } from "@/hooks/use-ticker";
import { Panel, Stat, DemoBadge, Seg, BiasBadge } from "@/components/common";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { OverlayToggles } from "@/components/charts/OverlayToggles";
import { Watchlist } from "@/components/market/Watchlist";
import { IS_DEMO } from "@/services";
import { TIMEFRAMES } from "@/types/market";
import { fmtCompact, fmtPct, fmtPrice } from "@/utils/format";
import { q } from "@/services/queries";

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
  const { symbol, timeframe, set, overlays, indicator } = useUI();
  const { data: t } = useTicker(symbol);
  const structureEnabled = !IS_DEMO && (overlays.aseTrendlines || overlays.aseSupport || overlays.aseResistance);
  const structure = useQuery({ ...q.indicator(symbol, timeframe, indicator.options), enabled: !IS_DEMO, refetchInterval: IS_DEMO ? false : 5_000 });
  const display = {
    ...indicator.display, setups: structureEnabled, history: false, showLevels: false, markers: false,
    structureAreas: overlays.aseSupport || overlays.aseResistance,
    majorSupport: overlays.aseSupport, minorSupport: overlays.aseSupport,
    majorResistance: overlays.aseResistance, minorResistance: overlays.aseResistance,
    risingSupport: overlays.aseTrendlines, fallingSupport: overlays.aseTrendlines,
    risingResistance: overlays.aseTrendlines, fallingResistance: overlays.aseTrendlines,
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2"><h1 className="text-lg font-semibold">Overview</h1>{IS_DEMO && <DemoBadge />}</div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
        <Stat label="Symbol" value={symbol} />
        <Stat label="Price" value={t ? fmtPrice(symbol, t.price, t.digits) : "—"} />
        <Stat label="24h Change" value={t ? fmtPct(t.changePct) : "—"} tone={t && t.changePct >= 0 ? "bull" : "bear"} />
        <Stat label="24h High" value={t ? fmtPrice(symbol, t.high24h, t.digits) : "—"} />
        <Stat label="24h Low" value={t ? fmtPrice(symbol, t.low24h, t.digits) : "—"} />
        <Stat label="Volume (USDT)" value={t ? fmtCompact(t.volume) : "—"} />
        <Stat label="24h Range" value={t?.rangePct === undefined ? "\u2014" : fmtPct(t.rangePct, false)} />
        <Stat label="24h Bias" value={t ? <BiasBadge bias={t.trend} /> : "\u2014"} />
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_320px]">
        <Panel title={`${symbol} · ${timeframe}`} actions={<><Seg value={timeframe} options={TIMEFRAMES} onChange={(v) => set({ timeframe: v })} size="xs" /><OverlayToggles /></>} bodyClass="h-[460px] flex-none lg:h-[clamp(540px,72dvh,1000px)]">
          <div className="relative h-full">
            <ChartPanel symbol={symbol} timeframe={timeframe} lazyHistory
              indicator={structure.data && !IS_DEMO ? { snapshot: structure.data, display, focusedSetup: null, signalStatus: true } : undefined} />
            {structureEnabled && structure.isLoading && <span role="status" className="absolute bottom-8 left-2 z-[4] rounded bg-panel/90 px-2 py-1 text-xs">Calculating ASE overlays…</span>}
            {structureEnabled && structure.isError && <button type="button" title={structure.error.message}
              className="absolute bottom-14 left-2 z-[4] rounded border border-warn/40 bg-panel px-2 py-1 text-xs text-warn"
              onClick={() => void structure.refetch()}>ASE overlays unavailable · Retry</button>}
          </div>
        </Panel>
        <div className="flex flex-col gap-3">
          <Panel title="Watchlist" bodyClass="max-h-[300px] overflow-auto"><Watchlist /></Panel>
        </div>
      </div>
    </div>
  );
}
