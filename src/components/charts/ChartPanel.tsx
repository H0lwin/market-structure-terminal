import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { q, useASE } from "@/services/queries";
import { IS_DEMO, services } from "@/services";
import type { StreamStatus } from "@/services/types";
import { useUI } from "@/stores/ui";
import type { Candle, Timeframe } from "@/types/market";
import { ACTIVE_STATUSES, type Signal } from "@/types/signals";
import { CandleChart } from "./CandleChart";
import { ErrorState, Loading } from "@/components/common";
import { useTicker } from "@/hooks/use-ticker";
import { toast } from "sonner";
import type { IndicatorLayers } from "./IndicatorOverlay";

/** Data-connected chart: fetches candles + analysis through the service layer. */
interface ChartPanelProps {
  symbol: string; timeframe: Timeframe; signal?: Signal | undefined; fit?: number | undefined; className?: string | undefined;
  candlesOnly?: boolean;
  indicator?: IndicatorLayers | undefined;
  lazyHistory?: boolean;
}

export function ChartPanel(props: ChartPanelProps) {
  return <ChartFeed key={`${props.symbol}:${props.timeframe}`} {...props} />;
}

function ChartFeed({ symbol, timeframe, signal, fit, className, candlesOnly = false, indicator, lazyHistory = false }: ChartPanelProps) {
  const overlays = useUI((s) => s.overlays);
  const showVolume = useUI((s) => s.showVolume);
  const candles = useQuery(q.candles(symbol, timeframe));
  const result = useASE(symbol, timeframe, !candlesOnly);
  const { data: ticker } = useTicker(symbol);
  const client = useQueryClient();
  const [live, setLive] = useState<Candle>();
  const [stream, setStream] = useState<StreamStatus>("polling");
  const [offline, setOffline] = useState(false);
  const [history, setHistory] = useState<Candle[]>([]);
  const [historyStatus, setHistoryStatus] = useState<"idle" | "loading" | "end" | "error">("idle");
  const request = useRef<AbortController | null>(null);
  const previousRecent = useRef<Candle[] | undefined>(undefined);
  const canLoadHistory = lazyHistory && !IS_DEMO;
  const lastTime = candles.data?.at(-1)?.time;
  const indicatorVisible = indicator !== undefined;

  useEffect(() => {
    if (IS_DEMO) return;
    const sync = () => {
      setOffline(!navigator.onLine);
      if (!navigator.onLine) {
        toast.error("Internet connection lost. Candles may be stale.", { id: "chart-offline" });
      } else {
        toast.dismiss("chart-offline");
        void client.invalidateQueries({ queryKey: ["candles", symbol, timeframe] });
      }
    };
    sync();
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    return () => {
      window.removeEventListener("offline", sync);
      window.removeEventListener("online", sync);
    };
  }, [client, symbol, timeframe]);

  useEffect(() => {
    if (!IS_DEMO && candles.isError && !offline) {
      toast.error("Market data connection failed. Retrying automatically.", { id: "candle-feed-error" });
    } else {
      toast.dismiss("candle-feed-error");
    }
  }, [candles.isError, offline]);

  useEffect(() => {
    if (!ticker?.exchangeSymbol) return;
    return services.stream.subscribe(ticker.exchangeSymbol, timeframe, (incoming) => {
      setLive((previous) => !previous || incoming.time >= previous.time ? incoming : previous);
    }, setStream);
  }, [ticker?.exchangeSymbol, timeframe]);

  useEffect(() => {
    if (!live?.time || !lastTime || live.time <= lastTime) return;
    const refresh = setTimeout(() => {
      void client.invalidateQueries({ queryKey: ["candles", symbol, timeframe] });
      if (indicatorVisible || !candlesOnly) void client.invalidateQueries({ queryKey: ["indicator", symbol, timeframe] });
    }, 5500);
    return () => clearTimeout(refresh);
  }, [candlesOnly, client, indicatorVisible, live?.time, lastTime, symbol, timeframe]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const recent = candles.data;
    if (!canLoadHistory || !recent?.length) return;
    const dropped = previousRecent.current?.filter((item) => item.time < recent[0]!.time) ?? [];
    previousRecent.current = recent;
    if (dropped.length) setHistory((old) => [...old.filter((item) => item.time < dropped[0]!.time), ...dropped]);
  }, [canLoadHistory, candles.data]);

  const loadHistory = useCallback(async (before: number, retry = false) => {
    if (!canLoadHistory || request.current || historyStatus === "end" || (historyStatus === "error" && !retry)) return;
    const controller = new AbortController();
    request.current = controller;
    setHistoryStatus("loading");
    try {
      const page = (await services.market.getCandles(symbol, timeframe, 600, controller.signal, before))
        .filter((item) => item.time < before);
      if (controller.signal.aborted) return;
      setHistory((old) => [...page, ...old.filter((item) => item.time >= before)]);
      setHistoryStatus(page.length ? "idle" : "end");
    } catch {
      if (!controller.signal.aborted) setHistoryStatus("error");
    } finally {
      request.current = null;
    }
  }, [canLoadHistory, historyStatus, symbol, timeframe]);

  const recent = useMemo(() => {
    if (!candles.data?.length) return candles.data;
    if (!live || !lastTime || live.time < lastTime) return candles.data;
    if (live.time > lastTime) return [...candles.data, live];
    const rest = candles.data[candles.data.length - 1]!;
    return live.volume >= rest.volume ? [...candles.data.slice(0, -1), live] : candles.data;
  }, [candles.data, live, lastTime]);

  const data = useMemo(() => recent?.length && history.length
    ? [...history.filter((item) => item.time < recent[0]!.time), ...recent] : recent, [history, recent]);
  const coverage = lazyHistory && (indicator?.snapshot ?? result.data)?.warnings
    .find((warning) => warning.startsWith("Chart history available:"));

  if (!data && candles.isError) return <ErrorState error={candles.error} onRetry={() => void candles.refetch()} />;
  if (!data) return <Loading label="Loading candles…" className="h-full" />;
  return (
    <div className="relative h-full">
      <CandleChart symbol={symbol} candles={data} overlays={overlays} indicator={indicator}
        onHistoryNeeded={canLoadHistory ? loadHistory : undefined}
        signal={candlesOnly ? undefined : signal ?? result.data?.signals.find((s) => ACTIVE_STATUSES.includes(s.status))}
        digits={ticker?.digits} tickSize={ticker?.tickSize} showVolume={!candlesOnly && showVolume} fitSignal={fit ?? 0}
        {...(className ? { className } : {})} />
      {!IS_DEMO && <span className="pointer-events-none absolute right-16 top-1.5 z-[4] bg-panel/80 px-1 text-[10px] text-muted-foreground" role="status">
        {offline ? "Offline · candles paused" : candles.isError && stream !== "live" ? "Market data unavailable" :
          stream === "live" ? "Live candles" : stream === "connecting" ? "Connecting stream…" : "REST refresh · stream unavailable"}
      </span>}
      {historyStatus === "loading" && <span role="status" className="absolute bottom-8 left-2 z-[4] rounded bg-panel px-2 py-1 text-xs">Loading older candles...</span>}
      {historyStatus === "end" && <span className="absolute bottom-8 left-2 z-[4] rounded bg-panel px-2 py-1 text-xs text-muted-foreground">Oldest available candles loaded</span>}
      {coverage && <span className="pointer-events-none absolute left-2 top-12 z-[4] rounded bg-panel/90 px-2 py-1 text-[10px] text-muted-foreground">{coverage}</span>}
      {historyStatus === "error" && <button type="button" onClick={() => data[0] && void loadHistory(data[0].time, true)}
        className="absolute bottom-8 left-2 z-[4] rounded border border-warn/40 bg-panel px-2 py-1 text-xs">Retry older candles</button>}
      {(candles.isError || (!candlesOnly && result.isError)) && <button className="absolute bottom-8 left-2 z-[4] rounded border border-warn/40 bg-panel px-2 py-1 text-xs text-warn"
        title={(candles.error ?? result.error)?.message} onClick={() => { if (!candlesOnly) void result.refetch(); void candles.refetch(); }}>
        {candles.isError ? "Candle refresh failed" : "ASE analysis unavailable"} · Retry
      </button>}
    </div>
  );
}
