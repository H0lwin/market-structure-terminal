import { useEffect, useRef, useState } from "react";
import type { IChartApi, ISeriesApi, UTCTimestamp, SeriesMarker, Time, IPriceLine, ISeriesMarkersPluginApi } from "lightweight-charts";
import type { Candle, ChartAnalysis } from "@/types/market";
import type { Signal } from "@/types/signals";
import type { OverlayKey } from "@/stores/ui";
import { useUI } from "@/stores/ui";
import { CHART_COLORS } from "./theme";
import { fmtPrice } from "@/utils/format";
import { cn } from "@/lib/utils";

export interface CandleChartProps {
  symbol: string;
  candles: Candle[];
  analysis?: ChartAnalysis | undefined;
  overlays: Record<OverlayKey, boolean>;
  signal?: Signal | undefined;
  showVolume?: boolean;
  className?: string;
  fitSignal?: number; // bump to trigger fitContent
}

interface Box { id: string; left: number; top: number; width: number; height: number; cls: string; label: string }

export function CandleChart({ symbol, candles, analysis, overlays, signal, showVolume = true, className, fitSignal }: CandleChartProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const candleSeries = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volSeries = useRef<ISeriesApi<"Histogram"> | null>(null);
  const markers = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const lines = useRef<IPriceLine[]>([]);
  const [ready, setReady] = useState(false);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [legend, setLegend] = useState<Candle | null>(null);
  const theme = useUI((s) => s.theme);
  const redrawRef = useRef<() => void>(() => {});

  // create chart once (browser only)
  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | undefined;
    void import("lightweight-charts").then((lc) => {
      if (disposed || !wrap.current) return;
      const c = lc.createChart(wrap.current, {
        autoSize: true,
        layout: { attributionLogo: false, fontFamily: "JetBrains Mono, monospace", fontSize: 11 },
        crosshair: { mode: lc.CrosshairMode.Normal },
        timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 6 },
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
      c.timeScale().subscribeVisibleLogicalRangeChange(() => redrawRef.current());
      ro = new ResizeObserver(() => requestAnimationFrame(() => redrawRef.current()));
      ro.observe(wrap.current);
      chart.current = c; candleSeries.current = cs; volSeries.current = vs;
      setReady(true);
    });
    return () => { disposed = true; ro?.disconnect(); chart.current?.remove(); chart.current = null; };
  }, []);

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

  // data
  useEffect(() => {
    if (!ready || !candleSeries.current || !volSeries.current) return;
    const digits = Math.min(5, String(candles[0]?.close.toFixed(5) ?? "").split(".")[1]?.length ?? 2);
    const precision = symbol.includes("JPY") ? 3 : candles[0] && candles[0].close < 10 ? 5 : candles[0] && candles[0].close < 1000 ? 2 : 1;
    candleSeries.current.applyOptions({ priceFormat: { type: "price", precision, minMove: 1 / 10 ** precision } });
    void digits;
    candleSeries.current.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));
    volSeries.current.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? "rgba(22,199,132,0.35)" : "rgba(234,57,67,0.35)" })));
    chart.current?.timeScale().fitContent();
  }, [ready, candles, symbol]);

  useEffect(() => { if (ready) volSeries.current?.applyOptions({ visible: showVolume }); }, [ready, showVolume]);
  useEffect(() => { if (ready && fitSignal) chart.current?.timeScale().fitContent(); }, [ready, fitSignal]);

  // markers + price lines
  useEffect(() => {
    if (!ready || !candleSeries.current) return;
    const cs = candleSeries.current;
    const m: SeriesMarker<Time>[] = [];
    if (analysis) {
      if (overlays.swings) for (const s of analysis.swings.slice(-30)) m.push({ time: s.time as UTCTimestamp, position: s.kind === "high" ? "aboveBar" : "belowBar", shape: "circle", size: 0.4, color: CHART_COLORS.muted, text: s.kind === "high" ? "SH" : "SL" });
      for (const e of analysis.events) {
        const key = e.type === "BOS" ? "bos" : e.type === "CHoCH" ? "choch" : "mss";
        if (!overlays[key]) continue;
        m.push({ time: e.time as UTCTimestamp, position: e.direction === "bullish" ? "belowBar" : "aboveBar", shape: e.direction === "bullish" ? "arrowUp" : "arrowDown", color: e.type === "BOS" ? (e.direction === "bullish" ? CHART_COLORS.bull : CHART_COLORS.bear) : e.type === "CHoCH" ? CHART_COLORS.warn : CHART_COLORS.accent, text: e.type });
      }
      if (overlays.sweeps) for (const l of analysis.liquidity.filter((x) => x.status !== "Resting")) m.push({ time: l.time as UTCTimestamp, position: l.side === "buy" ? "aboveBar" : "belowBar", shape: "square", size: 0.5, color: CHART_COLORS.warn, text: "SWP" });
    }
    m.sort((a, b) => (a.time as number) - (b.time as number));
    markers.current?.setMarkers(m);

    lines.current.forEach((l) => cs.removePriceLine(l));
    lines.current = [];
    const add = (price: number, color: string, title: string, style = 2) => lines.current.push(cs.createPriceLine({ price, color, title, lineWidth: 1, lineStyle: style, axisLabelVisible: true }));
    if (analysis) {
      if (overlays.liquidity) for (const l of analysis.liquidity.filter((x) => x.status === "Resting").slice(-4)) add(l.price, l.side === "buy" ? CHART_COLORS.bull : CHART_COLORS.bear, l.side === "buy" ? "BSL" : "SSL", 1);
      if (overlays.eqhl) for (const l of analysis.liquidity.filter((x) => x.type === "EQH" || x.type === "EQL")) add(l.price, CHART_COLORS.muted, l.type, 3);
      if (overlays.sr) for (const z of analysis.zones.filter((x) => x.kind === "SR")) add(z.from, CHART_COLORS.muted, z.direction === "bullish" ? "S" : "R", 0);
    }
    if (signal && overlays.levels) {
      add(signal.entry, CHART_COLORS.accent, "ENTRY", 0);
      add(signal.stopLoss, CHART_COLORS.bear, "SL", 0);
      add(signal.tp1, CHART_COLORS.bull, "TP1"); add(signal.tp2, CHART_COLORS.bull, "TP2"); add(signal.tp3, CHART_COLORS.bull, "TP3");
    }
    redrawRef.current();
  }, [ready, analysis, overlays, signal]);

  // zone boxes overlay (FVG / OB)
  redrawRef.current = () => {
    const c = chart.current, cs = candleSeries.current;
    if (!c || !cs || !analysis || !wrap.current) { setBoxes([]); return; }
    const width = c.timeScale().width();
    const out: Box[] = [];
    for (const z of analysis.zones) {
      if (z.kind === "FVG" && !overlays.fvg) continue;
      if (z.kind === "OB" && !overlays.ob) continue;
      if (z.kind !== "FVG" && z.kind !== "OB") continue;
      const x = c.timeScale().timeToCoordinate(z.startTime as UTCTimestamp);
      const y1 = cs.priceToCoordinate(z.to), y2 = cs.priceToCoordinate(z.from);
      if (x === null || y1 === null || y2 === null || x > width) continue;
      out.push({ id: z.id, left: Math.max(0, x), top: Math.min(y1, y2), width: width - Math.max(0, x), height: Math.max(2, Math.abs(y2 - y1)), label: z.kind, cls: z.kind === "FVG" ? (z.direction === "bullish" ? "bg-bull/10 border-bull/40" : "bg-bear/10 border-bear/40") : z.direction === "bullish" ? "bg-primary/10 border-primary/40" : "bg-warn/10 border-warn/40" });
    }
    setBoxes(out);
  };

  const last = candles[candles.length - 1];
  const lg = legend ?? last;
  return (
    <div className={cn("relative h-full min-h-[280px] w-full overflow-hidden", className)}>
      <div ref={wrap} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 z-[2]">
        {boxes.map((b) => (
          <div key={b.id} className={cn("absolute border-y border-dashed", b.cls)} style={{ left: b.left, top: b.top, width: b.width, height: b.height }}>
            <span className="absolute left-1 top-0 font-mono text-[9px] text-muted-foreground">{b.label}</span>
          </div>
        ))}
      </div>
      {lg && (
        <div className="pointer-events-none absolute left-2 top-1.5 z-[3] flex flex-wrap gap-x-3 font-mono text-[11px] text-muted-foreground">
          <span className="font-semibold text-foreground">{symbol}</span>
          {(["open", "high", "low", "close"] as const).map((k) => (
            <span key={k}>{k[0]!.toUpperCase()} <span className={lg.close >= lg.open ? "text-bull" : "text-bear"}>{fmtPrice(symbol, lg[k])}</span></span>
          ))}
        </div>
      )}
    </div>
  );
}
