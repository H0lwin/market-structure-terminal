import { format, formatDistanceStrict } from "date-fns";
import { getSymbol } from "@/mocks/market";
import { DEMO_NOW } from "@/mocks/rng";

export const fmtPrice = (symbol: string, v: number) =>
  v.toLocaleString("en-US", { minimumFractionDigits: getSymbol(symbol).digits, maximumFractionDigits: getSymbol(symbol).digits });
export const fmtPct = (v: number, sign = true) => `${sign && v > 0 ? "+" : ""}${v.toFixed(2)}%`;
export const fmtCompact = (v: number) => Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v);
export const fmtR = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}R`;
export const fmtTime = (s: number, f = "MMM d, HH:mm") => format(new Date(s * 1000), f);
export const fmtAge = (s: number) => formatDistanceStrict(new Date(s * 1000), new Date(DEMO_NOW * 1000));
