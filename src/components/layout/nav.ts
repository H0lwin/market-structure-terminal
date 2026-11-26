import { Activity, BarChart3, Beaker, CalendarDays, CandlestickChart, Cpu, Database, Droplets, FlaskConical, Gauge, Layers, LayoutDashboard, ListChecks, Network, Radar, Settings, Thermometer } from "lucide-react";

export const NAV = [
  { group: "Workspace", items: [
    { to: "/", label: "Overview", icon: LayoutDashboard },
    { to: "/market-watch", label: "Market Watch", icon: Activity },
    { to: "/chart", label: "Chart Workspace", icon: CandlestickChart },
  ] },
  { group: "Market Intelligence", items: [
    { to: "/market-structure", label: "Market Structure", icon: Network },
    { to: "/liquidity", label: "Liquidity", icon: Droplets },
    { to: "/multi-timeframe", label: "Multi-Timeframe", icon: Layers },
    { to: "/market-conditions", label: "Market Conditions", icon: Thermometer },
  ] },
  { group: "Signals", items: [
    { to: "/signals", label: "Signals Center", icon: Radar },
    { to: "/signal-management", label: "Signal Management", icon: ListChecks },
  ] },
  { group: "Research", items: [
    { to: "/statistics", label: "Strategy Analytics", icon: BarChart3 },
    { to: "/backtesting", label: "Backtesting", icon: FlaskConical },
    { to: "/strategy-lab", label: "Strategy Lab", icon: Beaker },
  ] },
  { group: "System", items: [
    { to: "/calendar", label: "Economic Calendar", icon: CalendarDays },
    { to: "/data-sources", label: "Data Sources", icon: Database },
    { to: "/system", label: "System Monitor", icon: Cpu },
    { to: "/settings", label: "Settings", icon: Settings },
  ] },
] as const;
export const BrandIcon = Gauge;
