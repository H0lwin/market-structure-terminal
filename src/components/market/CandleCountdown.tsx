import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { q } from "@/services/queries";
import type { Timeframe } from "@/types/market";
import { fmtTime } from "@/utils/format";

const DURATION: Record<Timeframe, number> = {
  "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "4h": 14400, "1d": 86400, "1w": 604800,
};
const pad = (value: number) => String(value).padStart(2, "0");

export function CandleCountdown({ symbol, timeframe, onClose }: {
  symbol: string; timeframe: Timeframe; onClose: () => void;
}) {
  const clock = useQuery(q.clock());
  const candles = useQuery(q.currentCandle(symbol, timeframe));
  const [now, setNow] = useState(() => Date.now());
  const open = candles.data?.at(-1)?.time;
  const close = open === undefined ? undefined : open + DURATION[timeframe];
  const offset = clock.data;
  const refreshCandle = candles.refetch;

  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, []);

  useEffect(() => {
    if (close === undefined || offset === undefined) return;
    const remaining = close * 1000 - (Date.now() + offset);
    // The backend refreshes its candle cache after five seconds.
    const timer = window.setTimeout(() => {
      void refreshCandle();
      onClose();
    }, Math.max(0, remaining + 5_500));
    return () => window.clearTimeout(timer);
  }, [close, offset, onClose, refreshCandle]);

  const seconds = close === undefined || offset === undefined ? null : Math.ceil(close - (now + offset) / 1000);
  const days = seconds === null ? 0 : Math.floor(seconds / 86400);
  return <div className="rounded-md border border-border bg-panel px-3 py-2 text-xs">
    <div className="text-muted-foreground">Current candle closes in</div>
    {seconds === null ? <p>{candles.isError || clock.isError ? "Timing unavailable" : "Syncing with Toobit…"}</p> :
      seconds <= 0 ? <p>Waiting for next candle…</p> : <>
        <p className="num text-lg font-semibold" role="timer">
          {days > 0 ? days + "d " : ""}{pad(Math.floor(seconds / 3600) % 24)}:{pad(Math.floor(seconds / 60) % 60)}:{pad(seconds % 60)}
        </p>
        <p className="text-muted-foreground">{fmtTime(close!, "yyyy-MM-dd HH:mm:ss")} local time</p>
      </>}
  </div>;
}
