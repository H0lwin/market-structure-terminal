import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { SymbolSearch } from "@/components/market/SymbolSearch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TIMEFRAMES, type Timeframe } from "@/types/market";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSignals } from "@/hooks/use-signals";
import { CandleCountdown } from "@/components/market/CandleCountdown";
import { useSignalTracking } from "@/stores/signals";
import { PageHeader, DemoBadge, ErrorState, Panel, Seg, StatusBadge, DirectionBadge, KV, Loading } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ACTIVE_STATUSES, type Signal } from "@/types/signals";
import { fmtAge, fmtPrice, fmtR, fmtTime } from "@/utils/format";
import { riskReward } from "@/utils/risk";
import { pageHead } from "@/lib/head";
import { toast } from "sonner";
import { IS_DEMO } from "@/services";
import { useUI } from "@/stores/ui";

export const Route = createFileRoute("/signals")({
  head: pageHead("Signals Center", "Hypothetical setups with structure quality, historical context and lifecycle."),
  component: SignalsCenter,
});

type SignalSelection = { symbol: string; timeframe: Timeframe };

function SignalsCenter() {
  const { symbols, timeframes } = useUI((state) => state.signalPrefs);
  const watchlist = useUI((state) => state.signalWatchlist);
  const set = useUI((state) => state.set);
  const allowed = TIMEFRAMES.filter((tf) => !timeframes.length || timeframes.includes(tf));
  const [openSymbol, setOpenSymbol] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    () => typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );
  const update = (items: SignalSelection[]) => set({ signalWatchlist: items });
  const selected = openSymbol;

  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Signals Center" description="Monitor contracts on their own timeframes while this page is open." actions={<>
        {IS_DEMO && <DemoBadge />}
        {!IS_DEMO && permission === "default" && <Button type="button" variant="outline" size="sm" onClick={() => {
          void Notification.requestPermission().then(setPermission, () => setPermission("unsupported"));
        }}>Enable desktop alerts</Button>}
        {!IS_DEMO && permission === "granted" && <span className="text-xs text-muted-foreground">Desktop alerts enabled</span>}
        {!IS_DEMO && permission === "denied" && <span className="text-xs text-muted-foreground">Desktop alerts blocked by browser</span>}
      </>} />
      <Panel title={`Signal watchlist · ${watchlist.length}`} actions={<Button asChild size="sm" variant="ghost"><Link to="/settings">Signal settings</Link></Button>}>
        <SymbolSearch include={symbols.length ? symbols : undefined} exclude={watchlist.map((item) => item.symbol)}
          onSelect={(symbol) => {
            const timeframe = allowed.includes("1h") ? "1h" : allowed[0];
            if (!timeframe || watchlist.some((item) => item.symbol === symbol)) return;
            update([...watchlist, { symbol, timeframe }]);
            setOpenSymbol(symbol);
          }}
          trigger={<Button size="sm" variant="outline"><Plus className="size-4" />Add contract</Button>} />
        {!watchlist.length && <p className="mt-3 text-xs text-muted-foreground">Add a contract to start monitoring.</p>}
      </Panel>
      {watchlist.map((item) => {
        const available = !symbols.length || symbols.includes(item.symbol);
        const enabled = available && allowed.includes(item.timeframe);
        return <Panel key={item.symbol} title={item.symbol} actions={<div className="flex items-center gap-1.5">
          <Select value={item.timeframe} onValueChange={(value) =>
            update(watchlist.map((entry) => entry.symbol === item.symbol ? { ...entry, timeframe: value as Timeframe } : entry))}>
            <SelectTrigger aria-label={item.symbol + " timeframe"} className="h-7 w-[74px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {!allowed.includes(item.timeframe) && <SelectItem value={item.timeframe} disabled>{item.timeframe}</SelectItem>}
              {allowed.map((tf) => <SelectItem key={tf} value={tf}>{tf}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button size="sm" variant="ghost" aria-label={"Remove " + item.symbol} title={"Remove " + item.symbol}
            onClick={() => {
              update(watchlist.filter((entry) => entry.symbol !== item.symbol));
              if (selected === item.symbol) setOpenSymbol(null);
            }}><Trash2 className="size-4" /></Button>
        </div>}>
          {enabled ? <SignalResults key={`${item.symbol}:${item.timeframe}`} selection={item}
            expanded={selected === item.symbol} onExpand={() => setOpenSymbol(selected === item.symbol ? null : item.symbol)} /> :
            <p className="text-xs text-warn">{available ? "Choose an available timeframe to resume monitoring." :
              "This contract is excluded by your Signal settings."}</p>}
        </Panel>;
      })}
    </div>
  );
}

function SignalResults({ selection, expanded, onExpand }: {
  selection: SignalSelection; expanded: boolean; onExpand: () => void;
}) {
  const { data, setups, breakoutThrough, confirmationThrough: through, isLoading, isError, error, refetch } = useSignals(true, selection);
  const [tab, setTab] = useState<"Active" | "Closed" | "All">("Active");
  const [selId, setSelId] = useState<string | null>(null);
  const [latestAlert, setLatestAlert] = useState<{ title: string; text: string; time: number } | null>(null);
  const options = useUI((state) => state.indicator.options);
  const alertsEnabled = useUI((state) => state.notify.signals);
  const seenThrough = useRef<{ breakout: number; entry: number } | null>(null);
  useEffect(() => {
    seenThrough.current = null;
    setLatestAlert(null);
  }, [options, selection.symbol, selection.timeframe]);
  const refreshSignals = useCallback(() => { void refetch(); }, [refetch]);

  useEffect(() => {
    if (IS_DEMO || !data || !setups || through == null || breakoutThrough == null || isError) return;
    const previous = seenThrough.current;
    seenThrough.current = {
      breakout: Math.max(previous?.breakout ?? 0, breakoutThrough),
      entry: Math.max(previous?.entry ?? 0, through),
    };
    if (!previous || !alertsEnabled) return;
    const breakouts = setups.filter((setup) => setup.source === "zone" &&
      setup.time > previous.breakout && setup.time <= breakoutThrough).map((setup) => ({
      id: setup.setupId, time: setup.time, side: setup.side,
      title: setup.side === "long" ? "Resistance breakout" : "Support breakdown",
      level: fmtPrice(selection.symbol, setup.level),
    }));
    const entries = data.filter((signal) => signal.createdAt > previous.entry && signal.createdAt <= through).map((signal) => ({
      id: signal.id, time: signal.createdAt, side: signal.direction,
      title: signal.strategy === "ASE Structure Pullback" ? "New ASE structure pullback entry" : "New ASE entry",
      level: fmtPrice(selection.symbol, signal.entry),
    }));
    for (const event of [...breakouts, ...entries].sort((a, b) => a.time - b.time)) {
      const description = [event.side.toUpperCase(), selection.symbol, selection.timeframe, event.level].join(" | ");
      setLatestAlert({ title: event.title, text: description, time: event.time });
      toast.success(event.title, { description, id: event.id });
      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
        try {
          const notice = new Notification(event.title, { body: description, tag: event.id });
          notice.onclick = () => { window.focus(); notice.close(); };
        } catch { /* The in-page alert remains available. */ }
      }
    }
  }, [alertsEnabled, breakoutThrough, data, isError, selection.symbol, selection.timeframe, setups, through]);
  const rows = useMemo(() => (data ?? []).filter((s) =>
    tab === "All" || ((tab === "Active") === ACTIVE_STATUSES.includes(s.status))), [data, tab]);
  const activeBreakouts = setups?.filter((setup) => setup.active && (setup.source === "zone" || setup.source === "structure break")) ?? [];
  const visibleSetups = setups?.filter((setup) => tab === "All" || (tab === "Active" ? setup.active : !setup.active));
  const sel = data?.find((s) => s.id === selId);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {!IS_DEMO && <CandleCountdown symbol={selection.symbol} timeframe={selection.timeframe} onClose={refreshSignals} />}
        <div className="min-w-0 flex-1 text-xs text-muted-foreground">
          <p role="status">{isError ? "Signal feed unavailable" : through == null && !IS_DEMO ? "Loading signal feed…" :
            IS_DEMO ? "Demo data" : "Monitoring closed candles"}</p>
          {activeBreakouts.length > 0 && <p className="mt-1 font-medium text-primary">{activeBreakouts.length} active breakout setups</p>}
          {latestAlert && <p role="status" className="mt-1 text-bull">
            <strong>{latestAlert.title}</strong> · {latestAlert.text} · {fmtTime(latestAlert.time)}
          </p>}
        </div>
        <Button type="button" size="sm" variant="outline" aria-expanded={expanded} onClick={onExpand}
          aria-label={`${expanded ? "Hide" : "View"} signals for ${selection.symbol}`}>
          {expanded ? "Hide signals" : `View signals${data ? ` (${data.length})` : ""}`}
        </Button>
        {isError && !expanded && <Button type="button" size="sm" variant="ghost" onClick={refreshSignals}>Retry</Button>}
      </div>
      {expanded && <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs font-semibold">{selection.symbol} / {selection.timeframe}</span>
        <Seg value={tab} options={["Active", "Closed", "All"] as const} onChange={setTab} />
        <span className="text-xs sm:ml-auto text-muted-foreground">{rows.length} signals</span>
      </div>
      <Panel bodyClass="p-0">
        {isLoading ? <Loading /> : isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : <DataTable rows={rows} rowKey={(r) => r.id} onRow={(r) => setSelId(r.id)} selected={selId} cols={[
          { key: "id", label: "ID", render: (r) => <span className="font-mono text-muted-foreground">{r.id}</span> },
          { key: "s", label: "Symbol", render: (r) => <span className="font-mono font-semibold">{r.symbol}</span> },
          { key: "d", label: "Dir", render: (r) => <DirectionBadge direction={r.direction} /> },
          { key: "st", label: "Strategy", render: (r) => r.strategy },
          { key: "tf", label: "TF", render: (r) => r.timeframe },
          { key: "e", label: "Entry", className: "text-right", render: (r) => <span className="num">{fmtPrice(r.symbol, r.entry)}</span> },
          { key: "rr", label: "R:R (TP2)", className: "text-right", render: (r) => <span className="num">{riskReward(r.entry, r.stopLoss, r.tp2).toFixed(2)}</span> },
          { key: "q", label: "Evidence score", className: "text-right", render: (r) => <span className="num">{r.confidenceScore === undefined ? "?" : `${r.confidenceScore}%`}</span> },
          { key: "wr", label: "Replay WR", className: "text-right", render: (r) => <span className="num">{r.historicalWinRate === null ? "\u2014" : r.historicalWinRate + "%"} <span className="text-subtle">n={r.sampleSize}</span></span> },
          { key: "x", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
          { key: "a", label: "Age", render: (r) => fmtAge(r.createdAt, IS_DEMO) },
        ]} />}
      </Panel>
      {visibleSetups && <Panel title={tab === "Active" ? "Active breakout setups" : "Breakout setup history"} bodyClass="p-0">
        <div className="max-h-80 overflow-y-auto">
          <DataTable rows={visibleSetups} rowKey={(setup) => setup.setupId} cols={[
            { key: "source", label: "Source", render: (setup) => setup.source === "zone" ? (setup.side === "long" ? "Resistance breakout" : "Support breakdown")
              : setup.source === "structure break" ? (setup.evidence?.includes("CHoCH") ? "CHoCH pullback" : "BOS pullback") : setup.source },
            { key: "side", label: "Direction", render: (setup) => <DirectionBadge direction={setup.side} /> },
            { key: "state", label: "State", render: (setup) => ({
              DEPARTURE_WAIT: "Awaiting departure", RETEST_WAIT: "Awaiting pullback", PIN_WAIT: "Awaiting reversal pattern",
              CONFIRM_WAIT: "Awaiting confirmation", ENTRY: "Confirmed", COMPLETED: "Completed",
            }[setup.lifecycle] ?? setup.lifecycle) },
            { key: "level", label: "Breakout level", render: (setup) => fmtPrice(selection.symbol, setup.level) },
            { key: "time", label: "Breakout at", render: (setup) => fmtTime(setup.time) },
            { key: "detail", label: "Details", render: (setup) => setup.active && setup.remainingBars !== null
              ? [setup.pattern, `${setup.remainingBars} bars left`].filter(Boolean).join(" ? ")
              : setup.rejection ?? setup.pattern ?? "?" },
            { key: "signal", label: "Signal", render: (setup) => setup.signalId && data?.some((signal) => signal.id === setup.signalId)
              ? <Button size="sm" variant="ghost" onClick={() => setSelId(setup.signalId)}>Open</Button> : null },
          ]} />
        </div>
      </Panel>}
      <Sheet open={!!sel} onOpenChange={(o) => !o && setSelId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[480px]">{sel && <SignalDetail s={sel} />}</SheetContent>
      </Sheet>
      </>}
    </div>
  );
}

function SignalDetail({ s }: { s: Signal }) {
  const { patch } = useSignalTracking();
  const [note, setNote] = useState(s.notes);
  return (
    <>
      <SheetHeader><SheetTitle className="flex items-center gap-2"><span className="font-mono">{s.symbol}</span><DirectionBadge direction={s.direction} /><StatusBadge status={s.status} /></SheetTitle></SheetHeader>
      <div className="flex flex-col gap-3 px-4 pb-6">
        <div className="h-56 overflow-hidden rounded border border-border"><ChartPanel symbol={s.symbol} timeframe={s.timeframe} signal={s} fit={1} className="h-full" /></div>
        <div><div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Setup</div>
          <KV k="Strategy" v={`${s.strategy} · ${s.timeframe}`} />
          {s.pattern && <KV k="Reversal pattern" v={s.pattern} />}
          <KV k="Entry zone" v={`${fmtPrice(s.symbol, s.entryZone[0])} – ${fmtPrice(s.symbol, s.entryZone[1])}`} />
          <KV k="Stop loss" v={fmtPrice(s.symbol, s.stopLoss)} tone="bear" />
          <KV k={s.tp3 === null ? "TP1 / TP2" : "TP1 / TP2 / TP3"} v={[s.tp1, s.tp2, s.tp3].filter((p) => p !== null).map((p) => fmtPrice(s.symbol, p)).join(" / ")} tone="bull" />
        </div>
        <div><div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Quality</div>
          <KV k="Structure quality" v={`${s.structureQuality}/100 (not a probability)`} />
          {s.confidenceScore !== undefined && <KV k="Evidence score" v={`${s.confidenceScore}% (rule-based)`} />}
          {!!s.evidence?.length && <KV k="Evidence" v={s.evidence.join(", ")} />}
          {s.breakoutVolumeRatio != null && <KV k="Breakout / average volume" v={`${s.breakoutVolumeRatio.toFixed(2)}?`} />}
          {s.confirmationVolumeRatio != null && <KV k="Confirmation / average volume" v={`${s.confirmationVolumeRatio.toFixed(2)}?`} />}
          <KV k="Replay win rate" v={s.historicalWinRate === null ? "\u2014" : s.historicalWinRate + "% (n=" + s.sampleSize + ")"} />
          {s.outcomeR !== null && <KV k="Outcome" v={fmtR(s.outcomeR)} {...(s.outcomeR !== 0 ? { tone: s.outcomeR > 0 ? "bull" as const : "bear" as const } : {})} />}
          {s.invalidationReason && <KV k="Invalidation" v={s.invalidationReason} />}
        </div>
        <div><div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Lifecycle</div>
          {s.history.map((h, i) => <div key={i} className="flex justify-between border-l-2 border-primary/50 py-0.5 pl-2 text-xs"><span>{h.status}{h.note ? ` — ${h.note}` : ""}</span><span className="text-muted-foreground">{fmtTime(h.at)}</span></div>)}
        </div>
        <div><div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Notes</div>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} className="text-xs" rows={3} />
          <Button size="sm" variant="outline" className="mt-1" onClick={() => { patch(s.id, { notes: note }); toast.success("Note saved"); }}>Save note</Button>
        </div>

      </div>
    </>
  );
}
