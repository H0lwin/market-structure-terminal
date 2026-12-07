import type { Direction, Timeframe } from "./market";

export const SIGNAL_STATUSES = [
  "WATCHING", "WAITING CONFIRMATION", "ENTRY READY", "ACTIVE", "PARTIAL TP",
  "BREAK EVEN", "STOPPED", "TARGET REACHED", "INVALIDATED", "EXPIRED",
] as const;
export type SignalStatus = (typeof SIGNAL_STATUSES)[number];
export const ACTIVE_STATUSES: SignalStatus[] = ["WATCHING", "WAITING CONFIRMATION", "ENTRY READY", "ACTIVE", "PARTIAL TP", "BREAK EVEN"];

export interface StatusChange { status: SignalStatus; at: number; note?: string }

export interface Signal {
  id: string;
  setupId?: string;
  pattern?: string | null;
  closedAt?: number | null;
  symbol: string;
  direction: Direction;
  strategy: string;
  timeframe: Timeframe;
  entry: number;
  entryZone: [number, number];
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number | null;
  /** Structural setup quality, 0-100. NOT a probability. */
  structureQuality: number;
  confidenceScore?: number;
  evidence?: string[];
  breakoutVolumeRatio?: number | null;
  confirmationVolumeRatio?: number | null;
  /** Historical win rate of this strategy on this market, from a defined demo dataset. */
  historicalWinRate: number | null;
  sampleSize: number;
  createdAt: number;
  expiresAt: number | null;
  status: SignalStatus;
  history: StatusChange[];
  notes: string;
  invalidationReason: string;
  tpHit: [boolean, boolean, boolean];
  outcomeR: number | null;
}

export const STRATEGIES = ["SMC Reversal", "BOS Continuation", "Liquidity Sweep", "FVG Retest", "OB Mitigation"] as const;
