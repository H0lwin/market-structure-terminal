import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { services, IS_DEMO } from "@/services";
import { DemoBadge, ErrorState, Loading, PageHeader, Panel, Seg, Stat } from "@/components/common";
import { PerfView } from "@/components/analytics/PerfView";
import { DataTable } from "@/components/common/Table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SymbolSearch } from "@/components/market/SymbolSearch";
import { TIMEFRAMES } from "@/types/market";
import type { BacktestRequest } from "@/services/types";
import type { TradeResult } from "@/types/system";
import { computeStats } from "@/utils/stats";
import { fmtR } from "@/utils/format";
import { useUI } from "@/stores/ui";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/backtesting")({
  head: pageHead("Backtesting", "Replay ASE on historical Toobit futures candles."),
  component: Backtesting,
});

interface Run { id: string; req: BacktestRequest; trades: TradeResult[] }

function Backtesting() {
  const { symbol, timeframe, indicator, risk } = useUI();
  const [edits, setEdits] = useState<Partial<BacktestRequest>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, select] = useState<string | null>(null);
  const req: BacktestRequest = {
    market: "USDT-M", symbol, timeframe, strategy: "ASE", options: indicator.options,
    capital: risk.accountSize, riskPct: risk.riskPct, maxDaily: risk.maxDaily,
    start: "", end: "", ...edits,
  };
  const update = <K extends keyof BacktestRequest>(key: K, value: BacktestRequest[K]) =>
    setEdits((previous) => ({ ...previous, [key]: value }));
  const invalid = !req.start || !req.end || req.start > req.end ? "Select a valid date range." :
    req.capital <= 0 || req.riskPct <= 0 || req.riskPct > 10 ? "Use positive capital and risk from 0 to 10%." :
    !Number.isInteger(req.maxDaily) || req.maxDaily < 1 || req.maxDaily > 100 ? "Daily setup limit must be 1–100." : null;

  function last30Days() {
    const now = new Date();
    const end = now.toISOString().slice(0, 10);
    setEdits((old) => ({ ...old, end, start: new Date(now.getTime() - 30 * 86400 * 1000).toISOString().slice(0, 10) }));
  }

  async function run() {
    setPending(true);
    setError(undefined);
    try {
      const trades = await services.backtest.run(req, () => {});
      const result = { id: "BT-" + (runs.length + 1), req, trades };
      setRuns((previous) => [result, ...previous]);
      select(result.id);
    } catch (cause) {
      setError(cause);
    } finally {
      setPending(false);
    }
  }

  const result = runs.find((r) => r.id === selected);
  const totalR = result ? computeStats(result.trades).totalR : 0;
  const equity = result ? result.req.capital * (1 + totalR * result.req.riskPct / 100) : 0;

  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Backtesting" description="Historical Toobit futures candles · ASE replay · UTC dates" actions={IS_DEMO ? <DemoBadge /> : undefined} />
      <Panel title="Configuration" actions={<Button size="sm" variant="ghost" onClick={last30Days}>Last 30 days</Button>}
        bodyClass="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Contract"><SymbolSearch onSelect={(v) => update("symbol", v)}
          trigger={<Button variant="outline" size="sm" className="font-mono">{req.symbol}</Button>} /></Field>
        <Field label="Timeframe"><Seg value={req.timeframe} options={TIMEFRAMES} onChange={(v) => update("timeframe", v)} size="xs" /></Field>
        <Field label="ASE settings"><span className="text-xs text-muted-foreground">Uses the shared settings from Chart.</span></Field>
        <Field label="Start"><Input aria-label="Start date" type="date" value={req.start} onChange={(e) => update("start", e.target.value)} /></Field>
        <Field label="End"><Input aria-label="End date" type="date" value={req.end} onChange={(e) => update("end", e.target.value)} /></Field>
        <Field label="Capital (USDT)"><Input aria-label="Capital" type="number" value={req.capital} onChange={(e) => update("capital", Number(e.target.value))} /></Field>
        <Field label="Risk per setup (%)"><Input aria-label="Risk per setup" type="number" step="0.1" value={req.riskPct} onChange={(e) => update("riskPct", Number(e.target.value))} /></Field>
        <Field label="Max entries per UTC day"><Input aria-label="Max entries per UTC day" type="number" value={req.maxDaily} onChange={(e) => update("maxDaily", Number(e.target.value))} /></Field>
        <div className="col-span-full flex flex-wrap items-center gap-3">
          <Button size="sm" disabled={IS_DEMO || !!invalid || pending} onClick={() => void run()}>Run backtest</Button>
          {invalid && <span className="text-xs text-muted-foreground">{invalid}</span>}
          {pending && <Loading label="Fetching candles and replaying ASE…" className="p-0" />}
        </div>
      </Panel>
      {error != null && <ErrorState error={error} />}
      {runs.length > 0 && <Panel title="Runs in this session" bodyClass="p-0">
        <DataTable rows={runs} rowKey={(r) => r.id} selected={selected} onRow={(r) => select(r.id)} cols={[
          { key: "id", label: "Run", render: (r) => r.id },
          { key: "config", label: "Contract / TF", render: (r) => r.req.symbol + " / " + r.req.timeframe },
          { key: "time", label: "Dates", render: (r) => r.req.start + " → " + r.req.end },
          { key: "trades", label: "Closed setups", render: (r) => r.trades.length },
          { key: "r", label: "Total R", render: (r) => fmtR(computeStats(r.trades).totalR) },
        ]} />
      </Panel>}
      {result && <>
        <Stat label="Simulated ending capital (USDT)" value={equity.toLocaleString("en-US", { maximumFractionDigits: 2 })}
          sub="Fixed risk per setup, before fees and funding" />
        <PerfView trades={result.trades} />
      </>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-col gap-1"><Label className="text-xs text-muted-foreground">{label}</Label>{children}</div>;
}
