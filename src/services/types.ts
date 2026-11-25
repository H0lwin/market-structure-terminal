import type { Candle, ChartAnalysis, StructureSummary, Ticker, Timeframe } from "@/types/market";
import type { Signal } from "@/types/signals";
import type { EconomicEvent, ProviderStatus, ServiceHealth, SystemLog, TradeResult } from "@/types/system";

export interface MarketDataService {
  getTickers(): Promise<Ticker[]>;
  getCandles(symbol: string, tf: Timeframe, limit?: number): Promise<Candle[]>;
}
export interface AnalysisService {
  getAnalysis(symbol: string, tf: Timeframe): Promise<ChartAnalysis>;
  getStructureSummary(symbol: string, tf: Timeframe): Promise<StructureSummary>;
}
export interface SignalService { getSignals(): Promise<Signal[]> }
export interface StatisticsService { getTradeResults(): Promise<TradeResult[]> }
export interface BacktestRequest {
  market: string; symbol: string; timeframe: Timeframe; strategy: string;
  start: string; end: string; capital: number; riskPct: number; maxDaily: number; rrTarget: number;
}
export interface BacktestService { run(req: BacktestRequest, onProgress: (p: number) => void): Promise<TradeResult[]> }
export interface CalendarService { getEvents(): Promise<EconomicEvent[]> }
export interface SystemService {
  getProviders(): Promise<ProviderStatus[]>;
  getHealth(): Promise<ServiceHealth[]>;
  getLogs(): Promise<SystemLog[]>;
}
/** Future WebSocket market stream contract. */
export interface MarketStream {
  subscribe(symbol: string, tf: Timeframe, onCandle: (c: Candle) => void): () => void;
  status(): "connected" | "disconnected";
}
export interface Services {
  market: MarketDataService; analysis: AnalysisService; signals: SignalService;
  statistics: StatisticsService; backtest: BacktestService; calendar: CalendarService;
  system: SystemService; stream: MarketStream;
}
