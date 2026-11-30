import { Activity, BarChart3, CandlestickChart, Cpu, Database, FlaskConical, Gauge, Layers, LayoutDashboard, ListChecks, Radar, Settings } from "lucide-react";

export const NAV = [
  { group: "Workspace", items: [
    { to: "/", label: "Overview", icon: LayoutDashboard },
    { to: "/market-watch", label: "Market Watch", icon: Activity },
    { to: "/chart", label: "Chart Workspace", icon: CandlestickChart },
  ] },
  { group: "Market Intelligence", items: [
    { to: "/multi-timeframe", label: "Multi-Timeframe", icon: Layers },
  ] },
  { group: "Signals", items: [
    { to: "/signals", label: "Signals Center", icon: Radar },
    { to: "/signal-management", label: "Signal Management", icon: ListChecks },
  ] },
  { group: "Research", items: [
    { to: "/statistics", label: "Strategy Analytics", icon: BarChart3 },
    { to: "/backtesting", label: "Backtesting", icon: FlaskConical },
  ] },
  { group: "System", items: [
    { to: "/data-sources", label: "Data Sources", icon: Database },
    { to: "/system", label: "System Monitor", icon: Cpu },
    { to: "/settings", label: "Settings", icon: Settings },
  ] },
] as const;
export const BrandIcon = Gauge;
