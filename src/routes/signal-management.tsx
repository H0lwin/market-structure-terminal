import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useSignals } from "@/hooks/use-signals";
import { useTickers } from "@/hooks/use-ticker";
import { PageHeader, DemoBadge, ErrorState, Loading, Panel, Stat, StatusBadge, DirectionBadge, KV } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { ACTIVE_STATUSES, type Signal } from "@/types/signals";
import { fmtPrice, fmtR } from "@/utils/format";
import { setupRisk } from "@/utils/risk";
import { pageHead } from "@/lib/head";
import { IS_DEMO } from "@/services";
import { useUI } from "@/stores/ui";

export const Route = createFileRoute("/signal-management")({
  head: pageHead("Signal Management", "Track open hypothetical setups: targets, break-even and closing outcomes."),
  component: Management,
});

function Management() {
  const { data = [], isLoading, isError, error, refetch } = useSignals();
  const { symbol, timeframe, risk } = useUI();
  const { data: tickers = [] } = useTickers();
  const [sel, setSel] = useState<Signal | null>(null);
  const open = data.filter((s) => ACTIVE_STATUSES.includes(s.status));
  const price = (s: Signal) => tickers.find((t) => t.symbol === s.symbol)?.price ?? s.entry;
  const totalOpenR = open.reduce((a, s) => a + setupRisk(s, price(s)).openR, 0);
  const cur = sel ? data.find((s) => s.id === sel.id) ?? null : null;
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Signal Management" description="Simulated tracking only — no orders are placed." actions={IS_DEMO ? <DemoBadge /> : undefined} />
      <p className="text-xs text-muted-foreground">{symbol} / {timeframe}</p>
      {isLoading && <Loading />}
      {isError && <ErrorState error={error} onRetry={() => void refetch()} />}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Open setups" value={open.length} />
        <Stat label="At break-even" value={open.filter((s) => s.status === "BREAK EVEN").length} />
        <Stat label="TP1 reached" value={open.filter((s) => s.tpHit[0]).length} tone="bull" />
        <Stat label="Unrealized (hyp.)" value={fmtR(totalOpenR)} tone={totalOpenR >= 0 ? "bull" : "bear"} />
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_340px]">
        <Panel bodyClass="p-0">
          <DataTable rows={open} rowKey={(r) => r.id} onRow={setSel} selected={cur?.id ?? null} cols={[
            { key: "s", label: "Symbol", render: (r) => <span className="font-mono font-semibold">{r.symbol}</span> },
            { key: "d", label: "Dir", render: (r) => <DirectionBadge direction={r.direction} /> },
            { key: "e", label: "Entry", className: "text-right", render: (r) => <span className="num">{fmtPrice(r.symbol, r.entry)}</span> },
            { key: "p", label: "Price", className: "text-right", render: (r) => <span className="num">{fmtPrice(r.symbol, price(r))}</span> },
            { key: "r", label: "Open R", className: "text-right", render: (r) => { const v = setupRisk(r, price(r)).openR; return <span className={v >= 0 ? "num text-bull" : "num text-bear"}>{fmtR(v)}</span>; } },
            { key: "tp", label: "TPs", render: (r) => r.tpHit.slice(0, r.tp3 === null ? 2 : 3).map((h, i) => <span key={i} className={h ? "mr-1 text-bull" : "mr-1 text-subtle"}>TP{i + 1}</span>) },
            { key: "x", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
          ]} />
        </Panel>
        <Panel title="Management">
          {!cur ? <div className="py-8 text-center text-xs text-muted-foreground">Select a setup</div> : (() => { const r = setupRisk(cur, price(cur)); return (
            <div className="flex flex-col gap-1">
              <KV k="Setup" v={`${cur.id} · ${cur.symbol}`} />
              <KV k="Risk budget (USDT)" v={(risk.accountSize * risk.riskPct / 100).toFixed(2)} />
              <KV k="Initial risk" v={fmtPrice(cur.symbol, r.initialRisk)} />
              <KV k="Remaining risk" v={fmtPrice(cur.symbol, r.remainingRisk)} />
              <KV k="Break-even level" v={fmtPrice(cur.symbol, r.breakEven)} />
              <KV k="R:R to TP2" v={r.rr.toFixed(2)} />
            </div>); })()}
        </Panel>
      </div>
    </div>
  );
}
