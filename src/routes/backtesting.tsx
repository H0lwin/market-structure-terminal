import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { services } from "@/services";
import { PageHeader, DemoBadge, Panel } from "@/components/common";
import { PerfView } from "@/components/analytics/PerfView";
import { DataTable } from "@/components/common/Table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { SYMBOLS } from "@/mocks/market";
import { STRATEGIES } from "@/types/signals";
import { TIMEFRAMES, type Timeframe } from "@/types/market";
import type { BacktestRequest } from "@/services/types";
import type { TradeResult } from "@/types/system";
import { computeStats } from "@/utils/stats";
import { fmtR } from "@/utils/format";
import { pageHead } from "@/lib/head";
import { toast } from "sonner";

export const Route = createFileRoute("/backtesting")({
  head: pageHead("Backtesting", "Configure and run strategy backtests over historical demo data."),
  component: Backtesting,
});

interface Run { id: string; req: BacktestRequest; trades: TradeResult[] }

function Backtesting() {
  const [req, setReq] = useState<BacktestRequest>({ market: "crypto", symbol: "BTCUSDT", timeframe: "1h", strategy: STRATEGIES[0], start: "2025-01-01", end: "2025-10-31", capital: 10000, riskPct: 1, maxDaily: 3, rrTarget: 2 });
  const [confirm, setConfirm] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const up = <K extends keyof BacktestRequest>(k: K, v: BacktestRequest[K]) => setReq((r) => ({ ...r, [k]: v }));
  const invalid = req.start >= req.end ? "Start date must be before end date" : req.riskPct <= 0 || req.riskPct > 10 ? "Risk must be between 0 and 10%" : req.capital <= 0 ? "Capital must be positive" : null;
  const run = async () => {
    setConfirm(false); setProgress(0);
    const trades = await services.backtest.run(req, setProgress);
    const r = { id: `BT-${String(runs.length + 1).padStart(3, "0")}`, req, trades };
    setRuns((x) => [r, ...x]); setSelId(r.id); setProgress(null);
    toast.success(`${r.id} complete — ${trades.length} simulated setups`);
  };
  const sel = runs.find((r) => r.id === selId);
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Backtesting" description="Results are simulated on demo data and do not predict future performance." actions={<DemoBadge />} />
      <Panel title="Configuration" bodyClass="grid grid-cols-2 gap-3 p-3 md:grid-cols-5">
        <F label="Symbol"><Select value={req.symbol} onValueChange={(v) => up("symbol", v)}><SelectTrigger className="h-8 text-xs"><SelectValue>{req.symbol}</SelectValue></SelectTrigger><SelectContent>{SYMBOLS.map((s) => <SelectItem key={s.symbol} value={s.symbol}>{s.symbol}</SelectItem>)}</SelectContent></Select></F>
        <F label="Timeframe"><Select value={req.timeframe} onValueChange={(v) => up("timeframe", v as Timeframe)}><SelectTrigger className="h-8 text-xs"><SelectValue>{req.timeframe}</SelectValue></SelectTrigger><SelectContent>{TIMEFRAMES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></F>
        <F label="Strategy"><Select value={req.strategy} onValueChange={(v) => up("strategy", v)}><SelectTrigger className="h-8 text-xs"><SelectValue>{req.strategy}</SelectValue></SelectTrigger><SelectContent>{STRATEGIES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></F>
        <F label="Start"><Input type="date" className="h-8 text-xs" value={req.start} onChange={(e) => up("start", e.target.value)} /></F>
        <F label="End"><Input type="date" className="h-8 text-xs" value={req.end} onChange={(e) => up("end", e.target.value)} /></F>
        <F label="Capital"><Input type="number" className="h-8 text-xs" value={req.capital} onChange={(e) => up("capital", Number(e.target.value))} /></F>
        <F label="Risk %"><Input type="number" step="0.1" className="h-8 text-xs" value={req.riskPct} onChange={(e) => up("riskPct", Number(e.target.value))} /></F>
        <F label="Max daily setups"><Input type="number" className="h-8 text-xs" value={req.maxDaily} onChange={(e) => up("maxDaily", Number(e.target.value))} /></F>
        <F label="R:R target"><Input type="number" step="0.5" className="h-8 text-xs" value={req.rrTarget} onChange={(e) => up("rrTarget", Number(e.target.value))} /></F>
        <div className="flex flex-col justify-end gap-1">
          <Button size="sm" disabled={!!invalid || progress !== null} onClick={() => setConfirm(true)}>Run backtest</Button>
          {invalid && <span className="text-[11px] text-bear">{invalid}</span>}
        </div>
        {progress !== null && <div className="col-span-full"><Progress value={progress} /><div className="mt-1 text-[11px] text-muted-foreground">Running… {progress}%</div></div>}
      </Panel>
      {runs.length > 0 && <Panel title="History" bodyClass="p-0">
        <DataTable rows={runs} rowKey={(r) => r.id} selected={selId} onRow={(r) => setSelId(r.id)} cols={[
          { key: "id", label: "Run", render: (r) => <span className="font-mono">{r.id}</span> },
          { key: "s", label: "Config", render: (r) => `${r.req.symbol} · ${r.req.timeframe} · ${r.req.strategy}` },
          { key: "p", label: "Period", render: (r) => `${r.req.start} → ${r.req.end}` },
          { key: "n", label: "Setups", render: (r) => r.trades.length },
          { key: "r", label: "Total R", render: (r) => { const t = computeStats(r.trades).totalR; return <span className={t >= 0 ? "text-bull" : "text-bear"}>{fmtR(t)}</span>; } },
        ]} />
      </Panel>}
      {sel && <PerfView trades={sel.trades} />}
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Run backtest?</AlertDialogTitle>
            <AlertDialogDescription>{req.strategy} on {req.symbol} {req.timeframe}, {req.start} → {req.end}, {req.riskPct}% risk per setup. Results are simulated.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void run()}>Run</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
function F({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-col gap-1"><Label className="text-[11px] text-muted-foreground">{label}</Label>{children}</div>;
}
