import type { AnalysisSnapshot } from "@/services/types";
import sourceInputs from "../../backend/ase_v41_inputs.json";

export interface IndicatorInput {
  key: string;
  label: string;
  group: string;
  kind: string;
  default: string | number | boolean;
  min?: number;
  max?: number;
  step?: number;
  choices?: string[];
}

export const INDICATOR_INPUTS: IndicatorInput[] = sourceInputs;
export type IndicatorOptions = Record<string, IndicatorInput["default"]>;
export const DEFAULT_INDICATOR: IndicatorOptions = {};

export const DEFAULT_INDICATOR_DISPLAY = {
  majorSupport: true, majorResistance: true, minorSupport: true, minorResistance: true,
  risingSupport: true, fallingSupport: false, risingResistance: false, fallingResistance: true,
  channels: true, structureAreas: true, setups: true, history: false, markers: true, labels: true,
  showScore: true, showState: true, showLevels: true, hindsight: false,
  supportColor: "#1FA895", resistanceColor: "#C2294A", supportTrendColor: "#2D9CDB",
  resistanceTrendColor: "#E08A2E", finishedColor: "#8A8F98",
  zoneTransparency: 86, zoneBorderWidth: 1, trendWidth: 1, trendStyle: "Solid",
  alertScope: "ENTRY only",
  zonesPerSide: 3, trendsPerSide: 2, setupLimit: 3, maxDistance: 15,
};
export type IndicatorDisplay = typeof DEFAULT_INDICATOR_DISPLAY;

export interface IndicatorSetup {
  setupId: string; signalId: string | null; chartVisible: boolean; pattern: string | null; lifecycle: string;
  structure: { id: number; start: number; low: number | null; high: number | null };
  id: number; side: "long" | "short"; state: string; active: boolean; confirmed: boolean; source: string;
  time: number; end: number | null; level: number; slope: number; width: number; penetration: number;
  entry: number | null; stop: number | null; tp1: number | null; tp2: number | null;
  rr1: number | null; rr2: number | null; risk: number | null; beyondStructure: boolean;
  structureQuality: number; breakoutQuality: number; retestQuality: number; pinQuality: number;
  confirmQuality: number; evidence?: string[]; remainingBars: number | null; retestDepth: number; retestEpisode: number;
  pinTrigger: number | null; spaceAtr: number | null; rejection: string | null;
  departureAt: number | null; retestAt: number | null; pinAt: number | null; entryAt: number | null;
}

export interface IndicatorSnapshot extends AnalysisSnapshot {
  confirmationThrough: number | null;
  through: number;
  warnings: string[];
  stats: { bucket: string; N: number; win_pct: number | null; avg_R: number | null; profit_factor: number | null; sum_R: number }[];
  stages: { name: string; timeframe: string; bars: number; first: number | null; through: number | null }[];
  zones: { id: number; start: number; pivotStart: number; low: number; high: number; side: "support" | "resistance";
    major: boolean; score: number; touches: number; evidence?: string[]; state: string; distanceAtr: number | null }[];
  trends: { id: number; start: number; pivotStart: number; price: number; pivotPrice: number; pivotEnd: number;
    slope: number; channel: number | null; side: "support" | "resistance"; score: number; strong: boolean; state: string; distanceAtr: number | null }[];
  setups: IndicatorSetup[];
  events: { name: string; time: number; markerTime: number; price: number | null; side: "long" | "short"; id: number }[];
  funnel: { stage: string; count: number; top_rejection: string }[];
  rejections: { time: number; id: number; stage: string; reason: string; count: number }[];
  counters: number[];
}
