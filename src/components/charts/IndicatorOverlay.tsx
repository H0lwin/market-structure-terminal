import { useEffect, useRef } from "react";
import type { IChartApi, ISeriesApi, UTCTimestamp } from "lightweight-charts";
import { ACTIVE_STATUSES } from "@/types/signals";
import type { Candle } from "@/types/market";
import type { IndicatorDisplay, IndicatorSnapshot } from "@/types/indicator";

export interface IndicatorLayers {
  snapshot: IndicatorSnapshot;
  display: IndicatorDisplay;
  focusedSetup: number | null;
  signalStatus?: boolean;
}

export function IndicatorOverlay({ chart, series, candles, layers }: {
  chart: IChartApi;
  series: ISeriesApi<"Candlestick">;
  candles: Candle[];
  layers: IndicatorLayers;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ candles, layers });
  const schedule = useRef<() => void>(() => {});
  latest.current = { candles, layers };

  useEffect(() => {
    const element = canvas.current;
    const host = element?.parentElement;
    const ctx = element?.getContext("2d");
    if (!element || !host || !ctx) return;
    const scale = chart.timeScale();
    let frame = 0;

    function render() {
      const { candles: bars, layers: { snapshot, display, focusedSetup, signalStatus } } = latest.current;
      const first = bars[0];
      const last = bars.at(-1);
      if (!first || !last || !element || !host || !ctx) return;
      const drawAnchor = bars.at(-21)?.time ?? last.time;
      const SUPPORT = display.supportColor;
      const RESISTANCE = display.resistanceColor;
      const width = scale.width();
      const height = host.clientHeight - scale.height();
      if (width <= 0 || height <= 0) return;
      const ratio = devicePixelRatio || 1;
      const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
      if (element.width !== pixelWidth || element.height !== pixelHeight) {
        element.width = pixelWidth;
        element.height = pixelHeight;
        element.style.width = width + "px";
        element.style.height = height + "px";
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.font = "10px monospace";

      const xAt = (time: number) => {
        let lo = 0, hi = bars.length - 1;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          if (bars[mid]!.time <= time) lo = mid;
          else hi = mid - 1;
        }
        return scale.timeToCoordinate(bars[lo]!.time as UTCTimestamp);
      };
      const yAt = (price: number) => series.priceToCoordinate(price);
      const mark = (label: string, x: number, y: number, color: string) => {
        ctx.fillStyle = color;
        ctx.fillText(label, Math.max(3, Math.min(x, width - ctx.measureText(label).width - 4)), y);
      };
      const line = (x1: number, y1: number | null, x2: number, y2: number | null, color: string, dash: number[] = [], weight = 1) => {
        if (y1 === null || y2 === null) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = weight;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      };
      const segment = (start: number, end: number, price: number, slope: number, color: string, dash: number[] = [], weight = 1, extend = false) => {
        if (!extend && end < first.time) return;
        const begin = Math.max(start, first.time);
        const left = xAt(begin);
        const anchor = xAt(end);
        const right = extend ? width : anchor;
        if (left === null || right === null || anchor === null) return;
        const y1 = yAt(price + slope * (begin - start));
        const y2 = yAt(price + slope * (Math.min(end, last.time) - start));
        const extension = y1 !== null && y2 !== null && anchor > left ? (y2 - y1) / (anchor - left) * (right - anchor) : 0;
        line(left, y1, right, y2 === null ? null : y2 + extension, color, dash, weight);
        return { x: right, y: y2 === null ? null : y2 + extension };
      };
      const scored = (score: number, state: string) =>
        (display.showScore ? ` · ${Math.round(score)}` : "") + (display.showState ? ` · ${state}` : "");
      const alpha = (transparency: number) =>
        Math.round(255 * (1 - Math.max(0, Math.min(100, transparency)) / 100)).toString(16).padStart(2, "0");

      if (display.structureAreas) {
        const close = bars.at(-1)!.close;
        const areas = (snapshot.analysis?.zones ?? []).filter((area) => area.kind !== "SR" && area.startTime <= last.time);
        areas.sort((a, b) => {
          const distance = (area: typeof a) => Math.max(area.from - close, close - area.to, 0);
          return distance(a) - distance(b) || b.startTime - a.startTime;
        });
        const areaCounts = { gap: 0, consolidation: 0, structure: 0 };
        const areaLimits = { gap: 3, consolidation: 2, structure: 3 };
        for (const area of areas) {
          const group = area.kind === "FVG" ? "gap" : area.kind === "Consolidation" ? "consolidation" : "structure";
          if (areaCounts[group] >= areaLimits[group]) continue;
          const x = xAt(Math.max(area.startTime, first.time)), top = yAt(area.to), bottom = yAt(area.from);
          if (x === null || top === null || bottom === null || bottom < 0 || top > height) continue;
          const color = area.direction === "bullish" ? SUPPORT : area.direction === "bearish" ? RESISTANCE : display.finishedColor;
          ctx.fillStyle = color + "20";
          ctx.fillRect(x, top, width - x, Math.max(1, bottom - top));
          line(x, top, width, top, color + "90", [3, 3]);
          line(x, bottom, width, bottom, color + "90", [3, 3]);
          if (display.labels) mark(area.kind, x + 3, Math.max(11, top - 3), color);
          areaCounts[group]++;
        }
      }

      const chosen: IndicatorSnapshot["zones"] = [];
      for (const side of ["support", "resistance"] as const) {
        let count = 0;
        for (const z of snapshot.zones) {
          if (count >= display.zonesPerSide) break;
          if (z.side !== side || (z.distanceAtr ?? Infinity) > display.maxDistance) continue;
          const visible = side === "support" ? (z.major ? display.majorSupport : display.minorSupport)
            : (z.major ? display.majorResistance : display.minorResistance);
          if (!visible || chosen.some((other) => z.low <= other.high && z.high >= other.low)) continue;
          const start = xAt(Math.min(display.hindsight ? z.pivotStart : z.start, bars.at(-2)?.time ?? last.time)),
            top = yAt(z.high), bottom = yAt(z.low);
          if (start === null || top === null || bottom === null) continue;
          count++;
          chosen.push(z);
          const color = side === "support" ? SUPPORT : RESISTANCE;
          ctx.fillStyle = color + alpha(display.zoneTransparency - 30 * z.score / 100);
          ctx.fillRect(Math.max(start, 0), top, Math.max(0, width - Math.max(start, 0)), Math.max(1, bottom - top));
          line(start, top, width, top, color + alpha(70 - 60 * z.score / 100), [], display.zoneBorderWidth + Number(z.major));
          line(start, bottom, width, bottom, color + alpha(70 - 60 * z.score / 100), [], display.zoneBorderWidth + Number(z.major));
          if (display.labels) mark(`${z.major ? "Major" : "Minor"} ${side}${scored(z.score, z.state)}${z.evidence?.length ? " + " + z.evidence.join(" + ") : ""}`, width - 160, top - 3, color);
        }
      }

      const trendCounts = { support: 0, resistance: 0 };
      for (const trend of snapshot.trends) {
        const direction = trend.slope > 0 ? "rising" : "falling";
        const visible = trend.side === "support" ? (direction === "rising" ? display.risingSupport : display.fallingSupport)
          : (direction === "rising" ? display.risingResistance : display.fallingResistance);
        if (!visible || (trend.distanceAtr ?? Infinity) > display.maxDistance || trendCounts[trend.side] >= display.trendsPerSide) continue;
        const color = trend.side === "support" ? display.supportTrendColor : display.resistanceTrendColor;
        const startAt = display.hindsight ? trend.pivotStart : drawAnchor;
        const endAt = display.hindsight ? trend.pivotEnd : last.time;
        const price = trend.pivotPrice + trend.slope * (startAt - trend.pivotStart);
        const dash = display.trendStyle === "Dashed" ? [5, 4] : display.trendStyle === "Dotted" ? [2, 3] : [];
        const end = segment(startAt, endAt, price, trend.slope, color + alpha(70 - 55 * trend.score / 100),
          dash, display.trendWidth + Number(trend.strong), true);
        if (!end) continue;
        trendCounts[trend.side]++;
        if (display.channels && trend.channel !== null) {
          const channelPrice = price + (trend.side === "support" ? trend.channel : -trend.channel);
          segment(startAt, endAt, channelPrice, trend.slope, color + alpha(80 - 55 * trend.score / 100),
            [2, 3], display.trendWidth, true);
        }
        if (display.labels && end.y !== null) mark(`${direction} ${trend.side}${scored(trend.score, trend.state)}`, width - 155, end.y - 3, color);
      }

      if (display.setups || display.showLevels) {
        const setups = snapshot.setups.filter((item) => item.id === focusedSetup ||
          (item.chartVisible && item.confirmed && display.showLevels) ||
          (display.setups && (display.history || (item.active && (item.source === "structure break" || (item.source === "zone"
            ? (item.side === "long" ? display.majorResistance || display.minorResistance : display.majorSupport || display.minorSupport)
            : display.risingSupport || display.fallingSupport || display.risingResistance || display.fallingResistance))))));
        if (focusedSetup !== null) setups.sort((a, b) => Number(b.id === focusedSetup) - Number(a.id === focusedSetup));
        for (const item of setups.slice(0, display.setupLimit)) {
          const color = item.active || item.confirmed ? (item.side === "long" ? SUPPORT : RESISTANCE) : display.finishedColor;
          const end = item.active ? last.time : item.end ?? last.time;
          const start = item.source === "zone" ? item.time : Math.max(item.time, drawAnchor);
          const level = item.level + item.slope * (start - item.time);
          const top = item.side === "long" ? item.width : item.penetration;
          const bottom = item.side === "long" ? item.penetration : item.width;
          if (display.setups) {
            segment(start, end, level + top, item.slope, color + "a0", [5, 4], 1, item.active);
            segment(start, end, level - bottom, item.slope, color + "a0", [5, 4], 1, item.active);
          }
          if (!display.showLevels || item.entryAt === null || (focusedSetup !== null && item.id !== focusedSetup)) continue;
          for (const [label, price, stroke] of [
            ["Entry", item.entry, color], ["SL", item.stop, RESISTANCE], ["TP1", item.tp1, SUPPORT], ["TP2", item.tp2, SUPPORT],
          ] as const) {
            if (price === null) continue;
            const edge = segment(item.entryAt, last.time, price, 0, stroke, [2, 3], 1, true);
            if (display.labels && edge && edge.y !== null) mark(label, width - 32, edge.y - 3, stroke);
          }
        }
      }

      if (signalStatus) {
        const statusBySetup = new Map(snapshot.signals.filter((item) => ACTIVE_STATUSES.includes(item.status))
          .map((item) => [item.setupId, item.status]));
        const pending: Record<string, string> = {
          DEPARTURE_WAIT: "Awaiting departure", RETEST_WAIT: "Awaiting pullback",
          PIN_WAIT: "Awaiting reversal", CONFIRM_WAIT: "Awaiting confirmation",
        };
        const placed: number[] = [];
        const labelX = Math.max(4, width - 210);
        for (const item of snapshot.setups) {
          const liveStatus = statusBySetup.get(item.setupId);
          const state = liveStatus ?? (item.active ? pending[item.state] : undefined);
          if (!state) continue;
          const price = liveStatus && item.entry !== null ? item.entry : item.level + item.slope * (last.time - item.time);
          const y = yAt(price);
          if (y === null || !Number.isFinite(y)) continue;
          const color = item.side === "long" ? SUPPORT : RESISTANCE;
          const sourceColor = item.side === "long" ? RESISTANCE : SUPPORT;
          const source = item.structure;
          const sourceStart = source?.start ?? item.time;
          const sourcePrice = item.level + item.slope * (sourceStart - item.time);
          if (source?.low != null && source.high != null) {
            const left = xAt(sourceStart);
            const top = yAt(source.high);
            const bottom = yAt(source.low);
            if (left !== null && top !== null && bottom !== null) {
              ctx.fillStyle = sourceColor + "28";
              ctx.fillRect(Math.max(0, left), top, Math.max(0, width - Math.max(0, left)), Math.max(1, bottom - top));
              const otherEdge = item.side === "long" ? bottom : top;
              line(left, otherEdge, width, otherEdge, sourceColor, [4, 4]);
            }
          }
          const sourceEdge = segment(sourceStart, last.time, sourcePrice, item.slope, sourceColor, [4, 4], 2, true);
          const edge = liveStatus ? segment(item.entryAt ?? item.time, last.time, item.entry ?? item.level,
            0, color, [], 1, true) : sourceEdge;
          const sourceLabel = item.source === "zone" ? (item.side === "long" ? "Resistance" : "Support")
            : item.source === "channel" ? "Channel" : item.source === "structure break" ? "Structure break" : "Trendline";
          let labelY = Math.max(14, Math.min(height - 6, (edge?.y ?? y) - 3));
          while (placed.some((row) => Math.abs(row - labelY) < 16)) labelY -= 16;
          if (labelY < 14 || placed.length >= display.setupLimit) continue;
          placed.push(labelY);
          const label = item.side.toUpperCase() + " | " + state + " | " + sourceLabel;
          ctx.fillStyle = "rgba(15, 23, 42, 0.94)";
          ctx.fillRect(labelX - 4, labelY - 12, ctx.measureText(label).width + 8, 15);
          mark(label, labelX, labelY, color);
        }
      }

      if (display.markers) {
        const stacks = new Map<string, number>();
        for (const event of snapshot.events) {
          if (event.time <= first.time || event.time > snapshot.through) continue;
          const x = xAt(event.markerTime);
          if (x === null || x < 0 || x > width) continue;
          const value = scale.coordinateToTime(x);
          if (typeof value !== "number") continue;
          const bar = bars.find((c) => c.time === value);
          if (!bar) continue;
          const up = event.side === "long";
          const y = yAt(event.price ?? (up ? bar.low : bar.high));
          if (y === null) continue;
          const key = value + event.side;
          const stack = stacks.get(key) ?? 0;
          stacks.set(key, stack + 1);
          mark(({ BREAKOUT: "BRK", DEPARTURE: "DEP", RETEST: "RT", PINBAR: "PIN", ENGULFING: "ENG", ENTRY: "ENTRY" } as Record<string, string>)[event.name] ?? event.name,
            x - 9, y + (up ? 12 + stack * 11 : -6 - stack * 11), up ? SUPPORT : RESISTANCE);
        }
      }
    }

    const request = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(render);
    };
    schedule.current = request;
    const observer = new ResizeObserver(request);
    observer.observe(host);
    scale.subscribeVisibleLogicalRangeChange(request);
    host.addEventListener("wheel", request, { passive: true });
    host.addEventListener("pointermove", request);
    request();
    return () => {
      schedule.current = () => {};
      observer.disconnect();
      cancelAnimationFrame(frame);
      scale.unsubscribeVisibleLogicalRangeChange(request);
      host.removeEventListener("wheel", request);
      host.removeEventListener("pointermove", request);
    };
  }, [chart, series]);

  useEffect(() => schedule.current(), [candles, layers]);
  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 z-[2]" />;
}
