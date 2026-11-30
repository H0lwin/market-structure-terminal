import type { Candle, ChartAnalysis, StructureSummary, Ticker, Timeframe } from "@/types/market";
import type { IndicatorOptions, IndicatorSnapshot } from "@/types/indicator";
import type { Signal } from "@/types/signals";
import type { ProviderStatus, ServiceHealth, SystemLog, TradeResult } from "@/types/system";

export interface MarketDataService {
  getTickers(): Promise<Ticker[]>;
  getCandles(symbol: string, tf: Timeframe, limit?: number, signal?: AbortSignal, before?: number): Promise<Candle[]>;
}
export interface AnalysisService {
  getSnapshot(symbol: string, tf: Timeframe, options: IndicatorOptions, signal?: AbortSignal): Promise<IndicatorSnapshot>;
}
export interface BacktestRequest {
  market: string; symbol: string; timeframe: Timeframe; strategy: string;
  start: string; end: string; capital: number; riskPct: number; maxDaily: number;
  options: IndicatorOptions;
}

export interface AnalysisSnapshot {
  analysis: ChartAnalysis;
  summary: StructureSummary;
  signals: Signal[];
  trades: TradeResult[];
  analyzedThrough: Partial<Record<Timeframe, number>>;
}
export interface BacktestService { run(req: BacktestRequest, onProgress: (p: number) => void): Promise<TradeResult[]> }
export interface SystemService {
  getProviders(refresh?: boolean): Promise<ProviderStatus[]>;
  getHealth(): Promise<ServiceHealth[]>;
  getLogs(): Promise<SystemLog[]>;
}
export interface MarketStream {
  subscribe(exchangeSymbol: string, tf: Timeframe, onCandle: (c: Candle) => void,
    onStatus?: (status: StreamStatus) => void): () => void;
  subscribeTickers(exchangeSymbols: string[], onTicker: (ticker: LiveTicker) => void,
    onStatus?: (status: StreamStatus) => void): () => void;
}
export type LiveTicker = Pick<Ticker, "price" | "changePct" | "trend" | "rangePct"> & {
  exchangeSymbol: string;
  timestamp: number;
};
export type StreamStatus = "connecting" | "live" | "polling";
export interface Services {
  market: MarketDataService; analysis: AnalysisService;
  backtest: BacktestService;
  system: SystemService; stream: MarketStream;
}
