import { Activity, BarChart3, CalendarDays, CandlestickChart, Cpu, Database, Droplets, FlaskConical, Gauge, Layers, LayoutDashboard, ListChecks, Network, Radar, Settings } from "lucide-react";

export const NAV = [
  { group: "Markets", items: [
    { to: "/", label: "Overview", icon: LayoutDashboard },
    { to: "/market-watch", label: "Market Watch", icon: Activity },
    { to: "/chart", label: "Trading Chart", icon: CandlestickChart },
  ] },
  { group: "Signals", items: [
    { to: "/signals", label: "Signals", icon: Radar },
    { to: "/signal-management", label: "Signal Management", icon: ListChecks },
  ] },
  { group: "Analysis", items: [
    { to: "/market-structure", label: "Market Structure", icon: Network },
    { to: "/liquidity", label: "Liquidity Analysis", icon: Droplets },
    { to: "/multi-timeframe", label: "Multi-Timeframe", icon: Layers },
    { to: "/statistics", label: "Strategy Statistics", icon: BarChart3 },
    { to: "/backtesting", label: "Backtesting", icon: FlaskConical },
    { to: "/calendar", label: "Event Calendar", icon: CalendarDays },
  ] },
  { group: "System", items: [
    { to: "/data-sources", label: "Data Sources", icon: Database },
    { to: "/system", label: "System Monitor", icon: Cpu },
    { to: "/settings", label: "Settings", icon: Settings },
  ] },
] as const;
export const BrandIcon = Gauge;
