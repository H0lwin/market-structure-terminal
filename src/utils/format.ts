import { format, formatDistanceStrict } from "date-fns";
import { getSymbol } from "@/mocks/market";
import { DEMO_NOW } from "@/mocks/rng";

export const fmtPrice = (symbol: string, v: number | null, digits?: number) => {
  if (v === null) return "—";
  const info = getSymbol(symbol);
  const precision = digits ?? (info.symbol === symbol ? info.digits : Math.min(12, Math.max(2, 4 - Math.floor(Math.log10(Math.abs(v) || 1)))));
  return v.toLocaleString("en-US", { minimumFractionDigits: precision, maximumFractionDigits: precision });
};
export const fmtPct = (v: number, sign = true) => `${sign && v > 0 ? "+" : ""}${v.toFixed(2)}%`;
export const fmtCompact = (v: number) => Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v);
export const fmtR = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}R`;
export const fmtTime = (s: number, f = "MMM d, HH:mm") => format(new Date(s * 1000), f);
export const fmtAge = (s: number, demo = false) => formatDistanceStrict(new Date(s * 1000), demo ? new Date(DEMO_NOW * 1000) : new Date());
