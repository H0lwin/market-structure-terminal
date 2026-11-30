export type HealthState = "online" | "degraded" | "offline" | "not-configured";
export interface ProviderStatus {
  id: string;
  name: string;
  dataType: string;
  status: HealthState;
  lastUpdate: number | null;
  latencyMs: number | null;
  symbols: number;
  error: string | null;
}
export interface ServiceHealth { name: string; status: HealthState; detail: string; latencyMs: number | null }
export interface SystemLog { id?: string; at: number; level: "error" | "warn" | "info"; source: string; message: string }
export interface EconomicEvent {
  id: string; name: string; currency: string; at: number;
  impact: "High" | "Medium" | "Low"; previous: string; forecast: string; actual: string | null;
}
export interface TradeResult {
  id: string; symbol: string; strategy: string; timeframe: string; market: string;
  direction: "long" | "short"; openedAt: number; closedAt: number; r: number;
}
