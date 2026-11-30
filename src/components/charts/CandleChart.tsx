import { useEffect, useRef, useState } from "react";
import type { IChartApi, ISeriesApi, UTCTimestamp, SeriesMarker, Time, TickMarkType, IPriceLine, ISeriesMarkersPluginApi } from "lightweight-charts";
import type { Candle } from "@/types/market";
import type { Signal } from "@/types/signals";
import type { OverlayKey } from "@/stores/ui";
import { useUI } from "@/stores/ui";
import { CHART_COLORS } from "./theme";
import { fmtPrice } from "@/utils/format";
import { cn } from "@/lib/utils";
import { IndicatorOverlay, type IndicatorLayers } from "./IndicatorOverlay";

export interface CandleChartProps {
  symbol: string;
  candles: Candle[];
  overlays: Record<OverlayKey, boolean>;
  signal?: Signal | undefined;
  showVolume?: boolean;
  digits?: number | undefined;
  tickSize?: number | undefined;
  className?: string;
  fitSignal?: number; // bump to trigger fitContent
  indicator?: IndicatorLayers | undefined;
  onHistoryNeeded?: ((before: number) => void) | undefined;
}


const localDateTime = new Intl.DateTimeFormat(undefined, {
  year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const localTickFormats = [
  { year: "numeric" },
  { month: "short", year: "numeric" },
  { month: "short", day: "2-digit" },
  { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" },
].map((options) => new Intl.DateTimeFormat(undefined, options as Intl.DateTimeFormatOptions));

function chartTime(candles: Candle[], time: number) {
  if (!candles[0] || time < candles[0].time) return null;
  let low = 0, high = candles.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (candles[mid]!.time <= time) low = mid + 1;
    else high = mid;
  }
  return candles[low - 1]!.time as UTCTimestamp;
}

export function CandleChart({ symbol, candles, overlays, signal, digits, tickSize, showVolume = true, className, fitSignal, indicator, onHistoryNeeded }: CandleChartProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const candleSeries = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volSeries = useRef<ISeriesApi<"Histogram"> | null>(null);
  const markers = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const lines = useRef<IPriceLine[]>([]);
  const previousData = useRef<Candle[]>([]);
  const replacingData = useRef(false);
  const currentCandles = useRef(candles);
  currentCandles.current = candles;
  const [ready, setReady] = useState(false);
  const [plotInsets, setPlotInsets] = useState({ right: 8, bottom: 8 });
  const [legend, setLegend] = useState<Candle | null>(null);
  const theme = useUI((s) => s.theme);

  // create chart once (browser only)
  useEffect(() => {
    let disposed = false;
    void import("lightweight-charts").then((lc) => {
      if (disposed || !wrap.current) return;
      const c = lc.createChart(wrap.current, {
        autoSize: true,
        layout: { attributionLogo: false, fontFamily: "JetBrains Mono, monospace", fontSize: 11 },
        crosshair: { mode: lc.CrosshairMode.Normal },
        localization: {
          timeFormatter: (time: Time) => typeof time === "number" ? localDateTime.format(time * 1000) : null,
        },
        timeScale: {
          timeVisible: true, secondsVisible: false, rightOffset: 6,
          tickMarkFormatter: (time: Time, type: TickMarkType) => typeof time === "number" ? (localTickFormats[type]?.format(time * 1000) ?? null) : null,
        },
        rightPriceScale: { scaleMargins: { top: 0.08, bottom: 0.22 } },
      });
      const cs = c.addSeries(lc.CandlestickSeries, { upColor: CHART_COLORS.bull, downColor: CHART_COLORS.bear, borderVisible: false, wickUpColor: CHART_COLORS.bull, wickDownColor: CHART_COLORS.bear });
      const vs = c.addSeries(lc.HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
      c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      markers.current = lc.createSeriesMarkers(cs, []);
      c.subscribeCrosshairMove((p) => {
        const d = p.seriesData.get(cs) as { open: number; high: number; low: number; close: number; time: number } | undefined;
        setLegend(d ? { ...d, volume: 0 } as Candle : null);
      });
      chart.current = c; candleSeries.current = cs; volSeries.current = vs;
      setReady(true);
    });
    return () => { disposed = true; chart.current?.remove(); chart.current = null; };
  }, []);

  useEffect(() => {
    const instance = chart.current;
    if (!ready || !instance) return;
    const scale = instance.timeScale();
    const update = () => setPlotInsets({ right: instance.priceScale("right").width() + 8, bottom: scale.height() + 8 });
    update();
    scale.subscribeSizeChange(update);
    return () => scale.unsubscribeSizeChange(update);
  }, [ready]);

  // theme
  useEffect(() => {
    if (!ready || !chart.current) return;
    const t = CHART_COLORS[theme];
    chart.current.applyOptions({
      layout: { background: { color: t.bg }, textColor: t.text },
      grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } },
      rightPriceScale: { borderColor: t.border }, timeScale: { borderColor: t.border },
      crosshair: { vertLine: { color: t.crosshair, labelBackgroundColor: "#171C26" }, horzLine: { color: t.crosshair, labelBackgroundColor: "#171C26" } },
    });
  }, [ready, theme]);

  useEffect(() => {
    if (!ready || !candleSeries.current) return;
    const price = currentCandles.current.at(-1)?.close ?? 1;
    const precision = digits ?? Math.min(12, Math.max(2, 4 - Math.floor(Math.log10(price))));
    candleSeries.current.applyOptions({ priceFormat: { type: "price", precision, minMove: tickSize ?? 1 / 10 ** precision } });
  }, [ready, digits, tickSize, symbol]);

  useEffect(() => {
    if (!ready || !candleSeries.current || !volSeries.current || !candles.length) return;
    const price = (c: Candle) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close });
    const volume = (c: Candle) => ({ time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? "rgba(22,199,132,0.35)" : "rgba(234,57,67,0.35)" });
    const previous = previousData.current;
    const last = candles[candles.length - 1]!;
    const tailOnly = previous.length > 0 && candles.length === previous.length &&
      last.time === previous.at(-1)?.time && candles.slice(0, -1).every((c, i) => c === previous[i]);
    const appendOnly = previous.length > 0 && candles.length === previous.length + 1 &&
      candles.slice(0, -1).every((c, i) => c === previous[i]);
    if (tailOnly || appendOnly) {
      candleSeries.current.update(price(last));
      volSeries.current.update(volume(last));
    } else {
      const scale = chart.current?.timeScale();
      const range = scale?.getVisibleRange();
      const logical = scale?.getVisibleLogicalRange();
      const prepended = previous.length && candles[0]!.time < previous[0]!.time
        ? candles.findIndex((item) => item.time === previous[0]!.time) : 0;
      const following = (scale?.scrollPosition() ?? 0) >= -1;
      replacingData.current = true;
      try {
        candleSeries.current.setData(candles.map(price));
        volSeries.current.setData(candles.map(volume));
        if (!previous.length) scale?.setVisibleLogicalRange({ from: Math.max(0, candles.length - 160), to: candles.length + 4 });
        else if (logical && prepended > 0) scale?.setVisibleLogicalRange({ from: logical.from + prepended, to: logical.to + prepended });
        else if (following && last.time > previous.at(-1)!.time) scale?.scrollToRealTime();
        else if (range) scale?.setVisibleRange(range);
      } finally {
        replacingData.current = false;
      }
    }
    previousData.current = candles;
  }, [ready, candles, symbol]);

  useEffect(() => {
    const scale = chart.current?.timeScale();
    if (!ready || !scale || !onHistoryNeeded) return;
    const nearStart = (range: ReturnType<typeof scale.getVisibleLogicalRange>) => {
      const oldest = currentCandles.current[0];
      if (!replacingData.current && oldest && range && range.from < 80) onHistoryNeeded(oldest.time);
    };
    scale.subscribeVisibleLogicalRangeChange(nearStart);
    nearStart(scale.getVisibleLogicalRange());
    return () => scale.unsubscribeVisibleLogicalRangeChange(nearStart);
  }, [ready, onHistoryNeeded]);

  useEffect(() => {
    if (!ready) return;
    volSeries.current?.applyOptions({ visible: showVolume });
    chart.current?.priceScale("right").applyOptions({ scaleMargins: { top: 0.08, bottom: showVolume ? 0.22 : 0.08 } });
  }, [ready, showVolume]);
  useEffect(() => { if (ready && fitSignal) chart.current?.timeScale().fitContent(); }, [ready, fitSignal]);

  const firstTime = candles[0]?.time;
  const lastTime = candles.at(-1)?.time;
  useEffect(() => {
    if (!ready || !candleSeries.current) return;
    const cs = candleSeries.current;
    const m: SeriesMarker<Time>[] = [];
    if (signal && overlays.levels) {
      m.push({ time: (signal.createdAt - 1) as UTCTimestamp,
        position: signal.direction === "long" ? "belowBar" : "aboveBar",
        shape: "circle", color: CHART_COLORS.accent, text: "Entry" });
    }
    const aligned = m.flatMap((marker) => {
      const time = chartTime(currentCandles.current, Number(marker.time));
      return time === null ? [] : [{ ...marker, time }];
    });
    aligned.sort((a, b) => a.time - b.time);
    markers.current?.setMarkers(aligned);

    lines.current.forEach((l) => cs.removePriceLine(l));
    lines.current = [];
    const add = (price: number, color: string, title: string, style = 2) => lines.current.push(cs.createPriceLine({ price, color, title, lineWidth: 1, lineStyle: style, axisLabelVisible: true }));
    if (signal && overlays.levels) {
      add(signal.entry, CHART_COLORS.accent, "ENTRY", 0);
      add(signal.stopLoss, CHART_COLORS.bear, "SL", 0);
      add(signal.tp1, CHART_COLORS.bull, "TP1"); add(signal.tp2, CHART_COLORS.bull, "TP2");
      if (signal.tp3 !== null) add(signal.tp3, CHART_COLORS.bull, "TP3");
    }
  }, [ready, overlays, signal, firstTime, lastTime]);

  const last = candles[candles.length - 1];
  const lg = legend ?? last;
  return (
    <div className={cn("relative h-full min-h-[280px] w-full overflow-hidden", className)}>
      <div ref={wrap} className="absolute inset-0" />
      {ready && chart.current && candleSeries.current && indicator &&
        <IndicatorOverlay chart={chart.current} series={candleSeries.current} candles={candles} layers={indicator} />}
      <div style={plotInsets} className="absolute z-[5] whitespace-nowrap rounded border border-border/70 bg-panel/90 px-2 py-1 font-mono text-[10px] text-muted-foreground">
        Dev By <a href="https://t.me/DevByAnes" target="_blank" rel="noopener noreferrer" title="@DevByAnes" className="text-foreground hover:text-primary hover:underline">Anes</a>
        {" & "}
        <a href="https://t.me/H0lwin_P" target="_blank" rel="noopener noreferrer" title="@H0lwin_P" className="text-foreground hover:text-primary hover:underline">Shayan</a>
      </div>
      {lg && (
        <div className="pointer-events-none absolute left-2 top-1.5 z-[3] flex flex-wrap gap-x-3 font-mono text-[11px] text-muted-foreground">
          <span className="font-semibold text-foreground">{symbol}</span>
          <time dateTime={new Date(lg.time * 1000).toISOString()} title="System local time">{localDateTime.format(lg.time * 1000)}</time>
          {(["open", "high", "low", "close"] as const).map((k) => (
            <span key={k}>{k[0]!.toUpperCase()} <span className={lg.close >= lg.open ? "text-bull" : "text-bear"}>{fmtPrice(symbol, lg[k], digits)}</span></span>
          ))}
        </div>
      )}
    </div>
  );
}
