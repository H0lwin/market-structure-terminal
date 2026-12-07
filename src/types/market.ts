export type MarketCategory = "crypto" | "forex" | "metals";
export type Timeframe = "1m" | "5m" | "15m" | "30m" | "1h" | "4h" | "1d" | "1w";
export const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"];
export type Bias = "bullish" | "bearish" | "neutral";
export type Direction = "long" | "short";
export type MarketCondition = "Trending" | "Ranging" | "Volatile" | "Compressing";

export interface SymbolInfo {
  symbol: string;
  name: string;
  category: MarketCategory;
  provider: "Toobit" | "MetaTrader 5";
  digits: number;
  basePrice: number;
}

export interface Ticker {
  symbol: string;
  price: number;
  changePct: number;
  high24h: number;
  low24h: number;
  volume: number;
  volatility?: number; // demo ATR % of price
  trend: Bias;
  condition?: MarketCondition;
  exchangeSymbol?: string;
  digits?: number;
  tickSize?: number;
  rangePct?: number;
  updatedAt?: number;
}

export interface Candle {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type StructureEventType = "BOS" | "CHoCH" | "MSS" | "Breakout";
export interface StructureEvent {
  id: string;
  type: StructureEventType;
  direction: Bias;
  price: number;
  time: number;
  detectedAt: number;
  confirmedAt: number | null;
  timeframe: Timeframe;
  status: "Confirmed" | "Pending" | "Invalidated";
  scope: "Major" | "Minor" | "ASE";
}

export interface Zone {
  id: string;
  kind: "FVG" | "OB" | "Liquidity" | "SR" | "Consolidation" | "BOS" | "CHoCH";
  direction: Bias;
  from: number;
  to: number;
  startTime: number;
}

export interface SwingPoint { time: number; price: number; kind: "high" | "low" }

export type LiquidityEventType = "BSL" | "SSL" | "EQH" | "EQL" | "Sweep" | "Sweep & Reclaim" | "Stop Hunt";
export interface LiquidityEvent {
  id: string;
  type: LiquidityEventType;
  side: "buy" | "sell";
  price: number;
  time: number;
  timeframe: Timeframe;
  status: "Resting" | "Swept" | "Reclaimed";
  strength: number;
}

export interface StructureSummary {
  majorTrend: Bias;
  minorTrend: Bias;
  phase: "Accumulation" | "Markup" | "Distribution" | "Markdown" | null;
  lastBos: StructureEvent | null;
  lastChoch: StructureEvent | null;
  lastBreakout?: StructureEvent | null;
  protectedHigh: number | null;
  protectedLow: number | null;
  bias: Bias;
  quality: number | null;
}

export interface ChartAnalysis {
  swings: SwingPoint[];
  events: StructureEvent[];
  zones: Zone[];
  liquidity: LiquidityEvent[];
  trendlines?: Trendline[];
}

export interface Trendline {
  id: string;
  direction: Bias;
  startTime: number;
  startPrice: number;
  endTime: number;
  endPrice: number;
}

export type ASEPreset = "Conservative" | "Balanced" | "Aggressive";
export interface ASEOptions {
  preset: ASEPreset;
  mode: "chart" | "multi";
  minRR: number | null;
}
export const DEFAULT_ASE: ASEOptions = { preset: "Balanced", mode: "chart", minRR: null };
