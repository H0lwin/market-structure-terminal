import type { LiveTicker, Services, StreamStatus } from "../types";
import type { Candle, Timeframe } from "@/types/market";
import { apiFetch } from "../api/client";
import { API_CONFIG } from "../api/config";
import type { ProviderStatus } from "@/types/system";

import type { IndicatorOptions, IndicatorSnapshot } from "@/types/indicator";

export function getSnapshot(symbol: string, tf: Timeframe, options: IndicatorOptions, signal?: AbortSignal) {
  const params = new URLSearchParams({ tf });
  for (const [key, value] of Object.entries(options)) params.set(key, String(value));
  params.set("tf", tf);
  return apiFetch<IndicatorSnapshot>(`/api/indicators/ase-v4/${encodeURIComponent(symbol)}?${params}`, { signal: signal ?? null, timeoutMs: 90_000 });
}

export const testProvider = () => apiFetch<ProviderStatus[]>("/api/providers?refresh=true");

type StreamRow = Partial<Record<"s" | "t" | "o" | "h" | "l" | "c" | "v", unknown>>;

function subscribeToStream(request: object, receive: (message: {
  symbol?: string; topic?: string; params?: { klineType?: string }; data?: StreamRow[];
}) => boolean,
  onStatus?: (status: StreamStatus) => void) {
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  let delay = 1000;
  let lastMessage = 0;
  let watchdog: ReturnType<typeof setTimeout> | undefined;

  function connect() {
    if (stopped || !navigator.onLine) {
      if (!stopped) onStatus?.("polling");
      return;
    }
    let ws: WebSocket;
    try { ws = new WebSocket(API_CONFIG.wsUrl); } catch {
      onStatus?.("polling");
      return;
    }
    socket = ws;
    watchdog = setTimeout(() => ws.close(), 8000);
    ws.onopen = () => {
      lastMessage = Date.now();
      ws.send(JSON.stringify(request));
      ping = setInterval(() => {
        if (Date.now() - lastMessage > 45_000) ws.close();
        else if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ping: Date.now() }));
      }, 20_000);
    };
    ws.onmessage = ({ data }) => {
      if (typeof data !== "string" || stopped) return;
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      if (!msg || !receive(msg)) return;
      delay = 1000;
      clearTimeout(watchdog);
      lastMessage = Date.now();
      onStatus?.("live");
    };
    ws.onclose = () => {
      clearInterval(ping);
      clearTimeout(watchdog);
      if (stopped) return;
      onStatus?.("polling");
      if (!navigator.onLine) return;
      retry = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 30_000);
    };
    ws.onerror = () => ws.close();
  }

  const offline = () => { clearTimeout(retry); socket?.close(); onStatus?.("polling"); };
  const online = () => {
    clearTimeout(retry);
    if (!socket || socket.readyState >= WebSocket.CLOSING) {
      if (socket) socket.onclose = null;
      clearInterval(ping);
      clearTimeout(watchdog);
      delay = 1000;
      onStatus?.("connecting");
      connect();
    }
  };
  window.addEventListener("offline", offline);
  window.addEventListener("online", online);
  onStatus?.("connecting");
  connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    clearInterval(ping);
    clearTimeout(watchdog);
    window.removeEventListener("offline", offline);
    window.removeEventListener("online", online);
    socket?.close();
  };
}

function subscribeToCandles(exchangeSymbol: string, tf: Timeframe, onCandle: (c: Candle) => void,
  onStatus?: (status: StreamStatus) => void) {
  return subscribeToStream({ symbol: exchangeSymbol, topic: `kline_${tf}`, event: "sub",
    params: { binary: false, limit: 1 } }, (message) => {
    if (message.symbol !== exchangeSymbol || message.params?.klineType !== tf || !Array.isArray(message.data)) return false;
    let received = false;
    for (const row of message.data) {
      if (!row || row.s !== exchangeSymbol) continue;
      const c = { time: Number(row.t) / 1000, open: Number(row.o), high: Number(row.h),
        low: Number(row.l), close: Number(row.c), volume: Number(row.v) };
      if (Object.values(c).every(Number.isFinite) && c.time > 0 && c.low > 0 &&
          c.low <= Math.min(c.open, c.close) && c.high >= Math.max(c.open, c.close) && c.volume >= 0) {
        onCandle(c);
        received = true;
      }
    }
    return received;
  }, onStatus);
}

function subscribeToTickers(symbols: string[], onTicker: (ticker: LiveTicker) => void,
  onStatus?: (status: StreamStatus) => void) {
  const subscribed = new Set(symbols);
  return subscribeToStream({ symbol: symbols.join(","), topic: "realtimes", event: "sub",
    params: { binary: false, realtimeInterval: "24h" } }, (message) => {
    if (message.topic !== "realtimes" || !Array.isArray(message.data)) return false;
    let received = false;
    for (const row of message.data) {
      if (!row || typeof row.s !== "string" || !subscribed.has(row.s)) continue;
      const price = Number(row.c), open = Number(row.o), high = Number(row.h), low = Number(row.l);
      const timestamp = Number(row.t);
      if (![price, open, high, low, timestamp].every(Number.isFinite) ||
          Math.min(price, open, low, timestamp) <= 0 || high < low) continue;
      const changePct = (price / open - 1) * 100;
      onTicker({ exchangeSymbol: row.s, timestamp, price, changePct, rangePct: (high - low) / open * 100,
        trend: changePct > 0 ? "bullish" : changePct < 0 ? "bearish" : "neutral" });
      received = true;
    }
    return received;
  }, onStatus);
}

/** FastAPI implementation. Endpoint paths are the agreed backend contract. */
export const httpServices: Services = {
  market: {
    getTickers: () => apiFetch("/api/market/tickers"),
    getCandles: (s, tf, limit = 300, signal, before) => {
      const params = new URLSearchParams({ symbol: s, tf, limit: String(limit) });
      if (before !== undefined) params.set("before", String(before));
      return apiFetch(`/api/market/candles?${params}`, signal ? { signal } : undefined);
    },
  },
  analysis: { getSnapshot },
  backtest: {
    run: async (req, onProgress) => {
      onProgress(10);
      const r = await apiFetch<Awaited<ReturnType<Services["backtest"]["run"]>>>("/api/backtest", { method: "POST", body: JSON.stringify(req), timeoutMs: 120000 });
      onProgress(100);
      return r;
    },
  },
  system: {
    getProviders: (refresh) => refresh ? testProvider() : apiFetch("/api/providers"),
    getHealth: () => apiFetch("/api/health"),
    getLogs: () => apiFetch("/api/logs"),
  },
  stream: { subscribe: subscribeToCandles, subscribeTickers: subscribeToTickers },
};
