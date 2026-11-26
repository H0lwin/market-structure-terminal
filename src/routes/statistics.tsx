import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { q } from "@/services/queries";
import { PageHeader, DemoBadge, Panel, Stat, Seg } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { computeStats, equityCurve, groupBy } from "@/utils/stats";
import { fmtR } from "@/utils/format";
import { pageHead } from "@/lib/head";
import type { TradeResult } from "@/types/system";

export const Route = createFileRoute("/statistics")({
  head: pageHead("Strategy Analytics", "Win rate, expectancy, drawdown and breakdowns over a defined demo dataset."),
  component: Analytics,
});

export function PerfView({ trades }: { trades: TradeResult[] }) {
  const [by, setBy] = useState<"strategy" | "symbol" | "timeframe" | "market">("strategy");
  const s = useMemo(() => computeStats(trades), [trades]);
  const eq = useMemo(() => equityCurve(trades), [trades]);
  const groups = useMemo(() => groupBy(trades, by), [trades, by]);
  const reliable = s.total >= 100 ? "Adequate sample" : s.total >= 30 ? "Limited sample" : "Insufficient sample";
  return (
    <>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
        <Stat label="Setups" value={s.total} sub={reliable} />
        <Stat label="Win rate" value={`${s.winRate.toFixed(1)}%`} />
        <Stat label="Expectancy" value={fmtR(s.expectancy)} tone={s.expectancy >= 0 ? "bull" : "bear"} />
        <Stat label="Profit factor" value={Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : "∞"} />
        <Stat label="Total" value={fmtR(s.totalR)} tone={s.totalR >= 0 ? "bull" : "bear"} />
        <Stat label="Max drawdown" value={fmtR(-s.maxDrawdownR)} tone="bear" />
        <Stat label="Max consec. W/L" value={`${s.maxConsecWins} / ${s.maxConsecLosses}`} />
        <Stat label="Avg hold" value={`${s.avgHoldHours.toFixed(1)}h`} />
      </div>
      <div className="grid gap-3 xl:grid-cols-2">
        <Panel title="Equity curve (R)" bodyClass="h-64">
          <ResponsiveContainer><AreaChart data={eq}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="i" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} /><YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} /><Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", fontSize: 11 }} /><Area dataKey="equity" stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.15} /></AreaChart></ResponsiveContainer>
        </Panel>
        <Panel title="Drawdown (R)" bodyClass="h-64">
          <ResponsiveContainer><AreaChart data={eq}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="i" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} /><YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} /><Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", fontSize: 11 }} /><Area dataKey="drawdown" stroke="var(--bear)" fill="var(--bear)" fillOpacity={0.2} /></AreaChart></ResponsiveContainer>
        </Panel>
      </div>
      <Panel title="Breakdown" actions={<Seg value={by} options={["strategy", "symbol", "timeframe", "market"] as const} onChange={setBy} size="xs" />} bodyClass="grid gap-3 p-3 lg:grid-cols-2">
        <div className="h-56"><ResponsiveContainer><BarChart data={groups}><XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} /><YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} /><Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", fontSize: 11 }} /><Bar dataKey="totalR" fill="var(--primary)" /></BarChart></ResponsiveContainer></div>
        <DataTable rows={groups} rowKey={(r) => r.name} cols={[
          { key: "n", label: "Group", render: (r) => r.name }, { key: "t", label: "Setups", render: (r) => r.trades },
          { key: "w", label: "Win rate", render: (r) => `${r.winRate}%` }, { key: "r", label: "Total R", render: (r) => <span className={r.totalR >= 0 ? "text-bull" : "text-bear"}>{fmtR(r.totalR)}</span> },
        ]} />
      </Panel>
    </>
  );
}

function Analytics() {
  const { data = [] } = useQuery(q.trades());
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Strategy Analytics" description="Computed over a synthetic demo dataset of closed setups. Not real performance." actions={<DemoBadge />} />
      <PerfView trades={data} />
    </div>
  );
}
