import { createFileRoute } from "@tanstack/react-router";
import { useUI } from "@/stores/ui";
import { PageHeader, Panel, Seg } from "@/components/common";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SYMBOLS } from "@/mocks/market";
import { TIMEFRAMES, type Timeframe } from "@/types/market";
import { pageHead } from "@/lib/head";
import type { ReactNode } from "react";

export const Route = createFileRoute("/settings")({
  head: pageHead("Settings", "Appearance, defaults, notifications, signal preferences and risk parameters."),
  component: Settings,
});

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-center justify-between gap-3 border-b border-border/60 py-2 text-xs last:border-0"><span className="min-w-0">{label}</span>{children}</div>;
}
const num = (v: string, min: number, max: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };

function Settings() {
  const s = useUI();
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Settings" description="Saved on this device. No credentials are stored here." />
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Appearance">
          <Row label="Theme"><Seg value={s.theme} options={["dark", "light"] as const} onChange={(v) => s.set({ theme: v })} size="xs" /></Row>
          <Row label="Compact density"><Switch checked={s.compact} onCheckedChange={(v) => s.set({ compact: v })} /></Row>
          <Row label="Show volume"><Switch checked={s.showVolume} onCheckedChange={(v) => s.set({ showVolume: v })} /></Row>
        </Panel>
        <Panel title="Defaults">
          <Row label="Default symbol"><Select value={s.defaultSymbol} onValueChange={(v) => s.set({ defaultSymbol: v })}><SelectTrigger className="h-7 w-32 text-xs"><SelectValue>{s.defaultSymbol}</SelectValue></SelectTrigger><SelectContent>{SYMBOLS.map((x) => <SelectItem key={x.symbol} value={x.symbol}>{x.symbol}</SelectItem>)}</SelectContent></Select></Row>
          <Row label="Default timeframe"><Select value={s.defaultTimeframe} onValueChange={(v) => s.set({ defaultTimeframe: v as Timeframe })}><SelectTrigger className="h-7 w-32 text-xs"><SelectValue>{s.defaultTimeframe}</SelectValue></SelectTrigger><SelectContent>{TIMEFRAMES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></Row>
        </Panel>
        <Panel title="Notifications">
          {(["signals", "statusChanges", "events", "sound"] as const).map((k) => <Row key={k} label={{ signals: "New signals", statusChanges: "Status changes", events: "Economic events", sound: "Sound" }[k]}><Switch checked={s.notify[k]} onCheckedChange={(v) => s.set({ notify: { ...s.notify, [k]: v } })} /></Row>)}
        </Panel>
        <Panel title="Signals & risk">
          <Row label="Min structure quality"><Input type="number" className="h-7 w-24 text-xs" value={s.signalPrefs.minQuality} onChange={(e) => s.set({ signalPrefs: { ...s.signalPrefs, minQuality: num(e.target.value, 0, 100, 50) } })} /></Row>
          <Row label="Auto-expire (hours)"><Input type="number" className="h-7 w-24 text-xs" value={s.signalPrefs.autoExpireHours} onChange={(e) => s.set({ signalPrefs: { ...s.signalPrefs, autoExpireHours: num(e.target.value, 1, 720, 48) } })} /></Row>
          <Row label="Account size (hypothetical)"><Input type="number" className="h-7 w-24 text-xs" value={s.risk.accountSize} onChange={(e) => s.set({ risk: { ...s.risk, accountSize: num(e.target.value, 0, 1e9, 10000) } })} /></Row>
          <Row label="Risk per setup %"><Input type="number" step="0.1" className="h-7 w-24 text-xs" value={s.risk.riskPct} onChange={(e) => s.set({ risk: { ...s.risk, riskPct: num(e.target.value, 0.1, 10, 1) } })} /></Row>
          <Row label="Min R:R"><Input type="number" step="0.5" className="h-7 w-24 text-xs" value={s.risk.minRR} onChange={(e) => s.set({ risk: { ...s.risk, minRR: num(e.target.value, 0.5, 20, 2) } })} /></Row>
        </Panel>
      </div>
    </div>
  );
}
