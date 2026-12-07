import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { FullscreenButton } from "@/components/charts/FullscreenButton";
import { IndicatorPanel } from "@/components/charts/IndicatorPanel";
import { OverlayToggles } from "@/components/charts/OverlayToggles";
import { Seg } from "@/components/common";
import { pageHead } from "@/lib/head";
import { IS_DEMO } from "@/services";
import { useUI } from "@/stores/ui";
import { TIMEFRAMES } from "@/types/market";
import { q } from "@/services/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/chart")({
  head: pageHead("Chart Workspace", "Live futures candlestick chart."),
  component: ChartWorkspace,
});

function ChartWorkspace() {
  const { symbol, timeframe, set, indicator, chartOverlays } = useUI();
  const workspace = useRef<HTMLElement>(null);
  const enabled = indicator.enabled && !IS_DEMO;
  const showOverlays = !IS_DEMO && Object.values(chartOverlays).some(Boolean);
  const query = useQuery({ ...q.indicator(symbol, timeframe, indicator.options), enabled: !IS_DEMO, refetchInterval: IS_DEMO ? false : 5_000 });
  const display = {
    ...indicator.display,
    majorSupport: chartOverlays.aseSupport && (!enabled || indicator.display.majorSupport),
    minorSupport: chartOverlays.aseSupport && (!enabled || indicator.display.minorSupport),
    majorResistance: chartOverlays.aseResistance && (!enabled || indicator.display.majorResistance),
    minorResistance: chartOverlays.aseResistance && (!enabled || indicator.display.minorResistance),
    risingSupport: chartOverlays.aseTrendlines && (!enabled || indicator.display.risingSupport),
    fallingSupport: chartOverlays.aseTrendlines && (!enabled || indicator.display.fallingSupport),
    risingResistance: chartOverlays.aseTrendlines && (!enabled || indicator.display.risingResistance),
    fallingResistance: chartOverlays.aseTrendlines && (!enabled || indicator.display.fallingResistance),
    structureAreas: enabled ? indicator.display.structureAreas : chartOverlays.aseSupport || chartOverlays.aseResistance,
    setups: enabled ? indicator.display.setups : showOverlays,
    markers: enabled && indicator.display.markers,
    showLevels: chartOverlays.levels && (!enabled || indicator.display.showLevels),
  };
  const alertThrough = useRef<{ scope: string; stages: Record<string, number> } | null>(null);
  useEffect(() => {
    if (!enabled) { alertThrough.current = null; return; }
    if (!query.data) return;
    const scope = JSON.stringify([symbol, timeframe, indicator.options]);
    const previous = alertThrough.current;
    const stages = Object.fromEntries(query.data.stages.map(({ name, through }) => [
      name, Math.max(through ?? 0, previous?.scope === scope ? previous.stages[name] ?? 0 : 0),
    ]));
    alertThrough.current = { scope, stages };
    if (previous?.scope !== scope) return;
    const stageNames: Record<string, string> = {
      BREAKOUT: "breakout", DEPARTURE: "departure", RETEST: "retest",
      PINBAR: "pin", ENGULFING: "pin", ENTRY: "confirmation",
    };
    for (const event of query.data.events) {
      const stage = stageNames[event.name];
      if (!stage || event.time <= (previous.stages[stage] ?? 0) ||
          (indicator.display.alertScope === "ENTRY only" && event.name !== "ENTRY")) continue;
      const signalId = event.name === "ENTRY" && query.data.setups.find((setup) => setup.id === event.id)?.signalId;
      toast(`ASE v4.1 ? ${symbol} ? ${event.side.toUpperCase()} ${event.name}`, {
        id: signalId || `ase-v41:${symbol}:${timeframe}:${event.time}:${event.id}:${event.name}`,
      });
    }
  }, [enabled, indicator.options, indicator.display.alertScope, query.data, symbol, timeframe]);
  const [focus, setFocus] = useState<{ symbol: string; timeframe: string; id: number } | null>(null);
  const focusedSetup = focus?.symbol === symbol && focus.timeframe === timeframe && query.data?.setups.some((setup) => setup.id === focus.id)
    ? focus.id : null;
  return (
    <section ref={workspace} className={cn("flex h-[calc(100dvh-7rem)] min-h-[330px] min-w-0 flex-col overflow-hidden rounded-md border border-border bg-panel fullscreen:h-dvh fullscreen:w-screen fullscreen:rounded-none",
      enabled && "min-h-[530px] lg:min-h-[360px]")}>
      <header className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-2 py-1.5 sm:px-3">
        <h1 className="font-mono text-xs font-semibold">{symbol}{IS_DEMO && <span className="ml-2 text-warn">DEMO</span>}</h1>
        <div className="flex min-w-0 items-center gap-2">
          <Seg value={timeframe} options={TIMEFRAMES} onChange={(v) => set({ timeframe: v })} size="xs" />
          {!IS_DEMO && <OverlayToggles scope="chartOverlays" portalTarget={workspace} />}
          {!IS_DEMO && <button type="button" aria-pressed={enabled}
            className={cn("h-7 shrink-0 rounded-md border border-border px-2 text-xs hover:bg-accent", enabled && "border-primary/50 bg-primary/10 text-primary")}
            onClick={() => set({ indicator: { ...indicator, enabled: !enabled } })}>ASE v4.1</button>}
          <FullscreenButton target={workspace} />
        </div>
      </header>
      <div className={cn("min-h-0 flex-1", enabled && "grid grid-rows-[minmax(230px,1fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_345px] lg:grid-rows-[minmax(0,1fr)]")}>
        <div className="relative h-full min-h-0 min-w-0">
          <ChartPanel symbol={symbol} timeframe={timeframe} candlesOnly lazyHistory
            indicator={query.data && !IS_DEMO ? { snapshot: query.data, display, focusedSetup, signalStatus: true } : undefined} />
          {!enabled && showOverlays && query.isLoading && <span role="status" className="absolute bottom-8 left-2 z-[4] rounded bg-panel/90 px-2 py-1 text-xs">Calculating ASE overlays…</span>}
          {!enabled && query.isError && <button type="button" title={query.error.message}
            className="absolute bottom-14 left-2 z-[4] rounded border border-warn/40 bg-panel px-2 py-1 text-xs text-warn"
            onClick={() => void query.refetch()}>ASE status unavailable · Retry</button>}
        </div>
        {enabled && <IndicatorPanel symbol={symbol} snapshot={query.data}
          loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}
          options={indicator.options} onApply={(options) => { setFocus(null); set({ indicator: { ...useUI.getState().indicator, options } }); }}
          display={indicator.display} onDisplay={(display) => set({ indicator: { ...useUI.getState().indicator, display } })}
          focusedSetup={focusedSetup} onFocus={(id) => setFocus(id === null ? null : { symbol, timeframe, id })} />}
      </div>
    </section>
  );
}
