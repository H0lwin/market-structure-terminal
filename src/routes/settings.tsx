import { createFileRoute } from "@tanstack/react-router";
import { useUI } from "@/stores/ui";
import { PageHeader, Panel, Seg } from "@/components/common";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SymbolSearch } from "@/components/market/SymbolSearch";
import { Button } from "@/components/ui/button";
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
          <Row label="Selected contract"><SymbolSearch onSelect={(v) => s.set({ symbol: v })} trigger={<Button size="sm" variant="outline">{s.symbol}</Button>} /></Row>
          <Row label="Selected timeframe"><Select value={s.timeframe} onValueChange={(v) => s.set({ timeframe: v as Timeframe })}><SelectTrigger className="h-7 w-32 text-xs"><SelectValue>{s.timeframe}</SelectValue></SelectTrigger><SelectContent>{TIMEFRAMES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></Row>
        </Panel>
        <Panel title="Signal markets">
          <Row label="Signal contracts">
            <SymbolSearch exclude={s.signalPrefs.symbols} onSelect={(symbol) =>
              s.set({ signalPrefs: { ...s.signalPrefs, symbols: [...s.signalPrefs.symbols, symbol] } })}
              trigger={<Button size="sm" variant="outline">Add signal contract</Button>} />
          </Row>
          <div className="flex flex-wrap gap-2 py-2">
            {s.signalPrefs.symbols.length === 0 && <span className="text-xs text-muted-foreground">All contracts</span>}
            {s.signalPrefs.symbols.map((symbol) => (
              <Button type="button" key={symbol} size="sm" variant="outline" aria-label={`Remove ${symbol} from signal contracts`}
                onClick={() => s.set({ signalPrefs: { ...s.signalPrefs, symbols: s.signalPrefs.symbols.filter((item) => item !== symbol) } })}>
                {symbol} ×
              </Button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="w-full">Signal timeframes</span>
            {TIMEFRAMES.map((tf) => {
              const selected = s.signalPrefs.timeframes.includes(tf);
              return <Button type="button" key={tf} size="sm" variant={selected ? "default" : "outline"} aria-pressed={selected}
                aria-label={`Signal timeframe ${tf}`}
                onClick={() => s.set({ signalPrefs: { ...s.signalPrefs, timeframes: selected
                  ? s.signalPrefs.timeframes.filter((item) => item !== tf) : [...s.signalPrefs.timeframes, tf] } })}>{tf}</Button>;
            })}
            {s.signalPrefs.timeframes.length === 0 && <span className="text-muted-foreground">All timeframes</span>}
          </div>
        </Panel>
        <Panel title="Signals & risk">
          <Row label="Min structure quality"><Input type="number" className="h-7 w-24 text-xs" value={s.signalPrefs.minQuality} onChange={(e) => s.set({ signalPrefs: { ...s.signalPrefs, minQuality: num(e.target.value, 0, 100, 50) } })} /></Row>
          <Row label="Account size (hypothetical)"><Input type="number" className="h-7 w-24 text-xs" value={s.risk.accountSize} onChange={(e) => s.set({ risk: { ...s.risk, accountSize: num(e.target.value, 0, 1e9, 10000) } })} /></Row>
          <Row label="Risk per setup %"><Input type="number" step="0.1" className="h-7 w-24 text-xs" value={s.risk.riskPct} onChange={(e) => s.set({ risk: { ...s.risk, riskPct: num(e.target.value, 0.1, 10, 1) } })} /></Row>
          <Row label="Backtest max entries per UTC day"><Input type="number" className="h-7 w-24 text-xs" value={s.risk.maxDaily} onChange={(e) => s.set({ risk: { ...s.risk, maxDaily: Math.round(num(e.target.value, 1, 100, 3)) } })} /></Row>
        </Panel>
      </div>
    </div>
  );
}
