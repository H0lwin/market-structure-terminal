import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorState, KV, Loading, Seg } from "@/components/common";
import {
  DEFAULT_INDICATOR, DEFAULT_INDICATOR_DISPLAY, INDICATOR_INPUTS,
  type IndicatorDisplay, type IndicatorOptions, type IndicatorSetup, type IndicatorSnapshot,
} from "@/types/indicator";
import { TIMEFRAMES } from "@/types/market";
import { fmtPrice, fmtTime } from "@/utils/format";

const TABS = ["Settings", "Dashboard", "Diagnostics", "Statistics"] as const;
const LAYERS = [
  ["majorSupport", "Major support"], ["majorResistance", "Major resistance"],
  ["minorSupport", "Minor support"], ["minorResistance", "Minor resistance"],
  ["risingSupport", "Rising support line"], ["fallingSupport", "Falling support line"],
  ["risingResistance", "Rising resistance line"], ["fallingResistance", "Falling resistance line"],
  ["channels", "Channels"], ["structureAreas", "FVG, consolidation, BOS and CHoCH"],
  ["setups", "Setup ranges and targets"], ["history", "Historical setups"],
  ["markers", "Stage markers"], ["labels", "Labels"], ["showScore", "Numeric scores"],
  ["showState", "Lifecycle state"], ["showLevels", "Entry / SL / TP"], ["hindsight", "Hindsight anchors"],
] as const;
const DISPLAY_LIMITS = [
  ["zonesPerSide", "Zones per side", 1, 8], ["trendsPerSide", "Trendlines per side", 1, 5],
  ["setupLimit", "Setups shown", 1, 8], ["maxDistance", "Maximum distance (ATR)", 2, 100],
  ["zoneTransparency", "Zone transparency", 40, 98], ["zoneBorderWidth", "Zone border width", 1, 4],
  ["trendWidth", "Trendline width", 1, 4],
] as const;
const selectClass = "h-8 min-w-0 rounded border border-border bg-background px-1.5 text-xs";
const when = (time: number | null) => time === null ? "—" : fmtTime(time, "yyyy-MM-dd HH:mm");
const decimal = (value: number | null) => value === null ? "—" : value.toFixed(2);

interface Props {
  symbol: string;
  options: IndicatorOptions;
  onApply: (options: IndicatorOptions) => void;
  display: IndicatorDisplay;
  onDisplay: (display: IndicatorDisplay) => void;
  snapshot: IndicatorSnapshot | undefined;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  focusedSetup: number | null;
  onFocus: (id: number | null) => void;
}

export function IndicatorPanel(props: Props) {
  const [tab, setTab] = useState<typeof TABS[number]>("Settings");
  return (
    <aside className="flex min-h-0 flex-col border-t border-border bg-panel lg:border-l lg:border-t-0">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <strong className="text-xs">ASE v4.1</strong>
        <Seg value={tab} options={TABS} onChange={setTab} size="xs" />
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3 text-xs">
        {props.error && <ErrorState error={props.error} onRetry={props.onRetry} />}
        {tab === "Settings" && <IndicatorSettings options={props.options} onApply={props.onApply}
          display={props.display} onDisplay={props.onDisplay} />}
        {tab !== "Settings" && !props.snapshot && !props.error && <Loading label={props.loading ? "Running ASE…" : "Waiting for indicator data…"} />}
        {tab === "Dashboard" && props.snapshot && <Dashboard snapshot={props.snapshot} symbol={props.symbol}
          focusedSetup={props.focusedSetup} onFocus={props.onFocus} />}
        {tab === "Diagnostics" && props.snapshot && <Diagnostics snapshot={props.snapshot} />}
        {tab === "Statistics" && props.snapshot && <Statistics snapshot={props.snapshot} />}
      </div>
    </aside>
  );
}

function Setting({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid grid-cols-[1fr_8rem] items-center gap-2 text-xs"><span>{label}</span>{children}</label>;
}

function IndicatorSettings({ options, onApply, display, onDisplay }: Pick<Props, "options" | "onApply" | "display" | "onDisplay">) {
  const [draft, setDraft] = useState<IndicatorOptions>(options);
  const [numeric, setNumeric] = useState<Record<string, string>>({});
  const [invalid, setInvalid] = useState("");
  const inputs = INDICATOR_INPUTS.filter((input) => !["Display", "Colors and style", "Alerts"].includes(input.group)
    && !["show_stats", "show_funnel"].includes(input.key));
  const groups = [...new Set(inputs.map((input) => input.group))];
  const mode = draft["mode"] ?? "manual";
  const applicable = inputs.filter((input) =>
    (input.group !== "Stage timeframes" || input.key === "rt_detect" || mode === "manual")
    && (!["preset_htf", "preset_ltf"].includes(input.key) || mode === "multi"));

  function apply() {
    const next: IndicatorOptions = {};
    for (const input of inputs) {
      const { key, label, min, max, kind } = input;
      const raw = numeric[key];
      if (raw === undefined) {
        if (draft[key] !== undefined) next[key] = draft[key];
        continue;
      }
      const value = raw.trim() ? Number(raw) : NaN;
      if (!Number.isFinite(value) || (min !== undefined && value < min) || (max !== undefined && value > max)
          || (kind === "int" && !Number.isInteger(value))) {
        setInvalid(label + " must be within " + min + "?" + max + ".");
        return;
      }
      next[key] = value;
    }
    setInvalid("");
    setDraft(next);
    onApply(next);
  }

  return (
    <div className="flex flex-col gap-3">
      {groups.map((group) => {
        const fields = applicable.filter((input) => input.group === group);
        if (!fields.length) return null;
        return <details key={group} className="rounded border border-border p-2" open={group === "Presets" || group === "Stage timeframes" ? true : undefined}>
          <summary className="cursor-pointer font-medium">{group}</summary>
          <div className="mt-2 flex flex-col gap-2">
            {fields.map((input) => {
              const { key, label, kind, min, max, step, choices } = input;
              const value = draft[key] ?? input.default;
              if (kind === "bool") return <label key={key} className="flex items-center gap-2">
                <input type="checkbox" checked={Boolean(value)} onChange={(e) => setDraft({ ...draft, [key]: e.target.checked })} />{label}
              </label>;
              if (kind === "int" || kind === "float") return <Setting key={key} label={label}>
                <Input type="number" min={min} max={max} step={step ?? "any"} className="h-8"
                  aria-label={label} value={numeric[key] ?? String(value)}
                  onChange={(e) => setNumeric({ ...numeric, [key]: e.target.value })} />
              </Setting>;
              const options = kind === "timeframe" ? [...(input.default === "" ? [""] : []), ...TIMEFRAMES] : choices ?? [];
              return <Setting key={key} label={label}><select aria-label={label} value={String(value)} className={selectClass}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}>
                {options.map((option) => <option key={option} value={option}>
                  {key === "mode" ? ({ chart: "All chart TF", manual: "Manual", multi: "HTF + LTF" } as Record<string, string>)[option] :
                    option || "Chart timeframe"}
                </option>)}
              </select></Setting>;
            })}
          </div>
        </details>;
      })}
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" onClick={apply}>Apply settings</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => {
          setDraft(DEFAULT_INDICATOR); setNumeric({}); setInvalid("");
          onApply(DEFAULT_INDICATOR); onDisplay(DEFAULT_INDICATOR_DISPLAY);
        }}>Reset</Button>
      </div>
      {invalid && <p role="alert" className="text-bear">{invalid}</p>}
      <details className="rounded border border-border p-2" open>
        <summary className="cursor-pointer font-medium">Chart layers</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {LAYERS.map(([key, label]) => <label key={key} className="flex items-center gap-1.5">
            <input type="checkbox" checked={display[key]} onChange={(e) => onDisplay({ ...display, [key]: e.target.checked })} />{label}
          </label>)}
        </div>
        <div className="mt-3 flex flex-col gap-2">
          {DISPLAY_LIMITS.map(([key, label, min, max]) => <Setting key={key} label={label}>
            <Input type="number" className="h-8" min={min} max={max} value={display[key]}
              onChange={(e) => {
                if (!e.target.value) return;
                onDisplay({ ...display, [key]: Math.max(min, Math.min(max, Math.floor(Number(e.target.value)))) });
              }} />
          </Setting>)}
        </div>
      </details>
      <details className="rounded border border-border p-2">
        <summary className="cursor-pointer font-medium">Colors and alerts</summary>
        <div className="mt-2 flex flex-col gap-2">
          {([["supportColor", "Support / long"], ["resistanceColor", "Resistance / short"],
            ["supportTrendColor", "Support line"], ["resistanceTrendColor", "Resistance line"],
            ["finishedColor", "Finished / neutral"]] as const).map(([key, label]) => (
            <Setting key={key} label={label}><input type="color" value={display[key]} onChange={(e) => onDisplay({ ...display, [key]: e.target.value })} /></Setting>
          ))}
          <Setting label="Trendline style"><select className={selectClass} value={display.trendStyle} onChange={(e) => onDisplay({ ...display, trendStyle: e.target.value })}>
            <option>Solid</option><option>Dashed</option><option>Dotted</option>
          </select></Setting>
          <Setting label="Chart alerts"><select className={selectClass} value={display.alertScope} onChange={(e) => onDisplay({ ...display, alertScope: e.target.value })}>
            <option>ENTRY only</option><option>All stage events</option>
          </select></Setting>
        </div>
      </details>
    </div>
  );
}

function Dashboard({ snapshot, symbol, focusedSetup, onFocus }: {
  snapshot: IndicatorSnapshot; symbol: string; focusedSetup: number | null; onFocus: (id: number | null) => void;
}) {
  const setup = snapshot.setups.find((item) => item.id === focusedSetup) ?? snapshot.setups[0];
  return (
    <div className="flex flex-col gap-2">
      <KV k="Analyzed through" v={when(snapshot.through)} />
      {snapshot.setups.length > 0 && <Setting label="Focus setup"><select className={selectClass} value={focusedSetup ?? ""}
        onChange={(e) => onFocus(e.target.value ? Number(e.target.value) : null)}>
        <option value="">Automatic</option>
        {snapshot.setups.map((s) => <option key={s.id} value={s.id}>#{s.id} {s.side} {s.lifecycle.replaceAll("_", " ")}</option>)}
      </select></Setting>}
      {setup ? <SetupDetails setup={setup} symbol={symbol} /> : <p className="py-2 text-muted-foreground">No setup in this window.</p>}
      <h3 className="mt-2 font-semibold">Recent stage events</h3>
      {snapshot.events.length === 0 && <p className="text-muted-foreground">No stage events in this window.</p>}
      {snapshot.events.slice(-10).reverse().map((event) => <KV key={`${event.id}:${event.time}:${event.name}`}
        k={`#${event.id} ${event.name}`} v={when(event.time)} />)}
    </div>
  );
}

function SetupDetails({ setup: s, symbol }: { setup: IndicatorSetup; symbol: string }) {
  const price = (v: number | null) => fmtPrice(symbol, v);
  return <div className="rounded border border-border px-2">
    <KV k="Status" v={s.lifecycle.replaceAll("_", " ")} />
    <KV k="Direction / source" v={s.side.toUpperCase() + " / " + s.source} />
    {!!s.evidence?.length && <KV k="Evidence" v={s.evidence.join(", ")} />}
    <KV k="Breakout time" v={when(s.time)} /><KV k="Departure time" v={when(s.departureAt)} />
    <KV k="Retest time" v={when(s.retestAt)} /><KV k="Pin bar time" v={when(s.pinAt)} />
    <KV k="Confirmation time" v={when(s.entryAt)} /><KV k="Pin trigger" v={price(s.pinTrigger)} />
    <KV k="Structure / breakout quality" v={Math.round(s.structureQuality) + " / " + Math.round(s.breakoutQuality)} />
    <KV k="Retest / pin / confirm quality" v={[s.retestQuality, s.pinQuality, s.confirmQuality].map(Math.round).join(" / ")} />
    <KV k="Retest episode / depth" v={s.retestEpisode + " / " + decimal(s.retestDepth) + " ATR"} />
    <KV k="Remaining candles" v={s.remainingBars ?? "—"} />
    <KV k="Space to structure (ATR)" v={decimal(s.spaceAtr)} />
    <KV k="Entry" v={price(s.entry)} /><KV k="Stop" v={price(s.stop)} />
    <KV k="TP1 / TP2" v={price(s.tp1) + " / " + price(s.tp2)} />
    <KV k="TP1 / TP2 (R)" v={decimal(s.rr1) + " / " + decimal(s.rr2)} />
    {s.beyondStructure && <p className="py-1 text-warn">Target beyond opposing structure</p>}
    <KV k="Last rejection" v={s.rejection ?? "—"} />
  </div>;
}

function Diagnostics({ snapshot }: { snapshot: IndicatorSnapshot }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">Closed-candle feeds</h3>
      {snapshot.warnings?.map((warning) => <p key={warning} className="text-warn">{warning}</p>)}
      {snapshot.stages.map((stage) => <div className="border-b border-border pb-1" key={stage.name}>
        <KV k={stage.name} v={stage.timeframe + " · " + stage.bars + " candles"} />
        <div className="text-[10px] text-muted-foreground">{when(stage.first)} → {when(stage.through)}</div>
      </div>)}
      <h3 className="mt-2 font-semibold">Stage funnel</h3>
      {snapshot.funnel.map((stage) => <div key={stage.stage}><KV k={stage.stage} v={stage.count} />
        {stage.top_rejection !== "-" && <p className="text-[10px] text-muted-foreground">{stage.top_rejection}</p>}
      </div>)}
      <h3 className="mt-2 font-semibold">Engine checks</h3>
      {([[7, "Zones merged"], [8, "Zone merges refused"], [12, "Setups merged"],
        [21, "Setup capacity refusals"], [22, "Orphaned sources released"]] as const).map(([index, label]) =>
        <KV key={index} k={label} v={snapshot.counters[index] ?? "—"} />)}
      <h3 className="mt-2 font-semibold">Recent rejections</h3>
      {snapshot.rejections.length === 0 && <p className="text-muted-foreground">No recent rejections.</p>}
      {snapshot.rejections.map((r, i) => <div className="border-b border-border pb-1" key={r.time + ":" + r.id + ":" + i}>
        <KV k={`#${r.id} ${r.stage.replaceAll("_", " ")}`} v={when(r.time)} />
        <p className="text-muted-foreground">{r.reason}{r.count > 1 ? ` ×${r.count}` : ""}</p>
      </div>)}
    </div>
  );
}


function Statistics({ snapshot }: { snapshot: IndicatorSnapshot }) {
  return <div className="overflow-auto">
    <table className="w-full text-left text-xs">
      <thead><tr>{["Sample", "N", "Win %", "Avg R", "PF", "Total R"].map((label) => <th key={label} className="px-1 py-2">{label}</th>)}</tr></thead>
      <tbody>{snapshot.stats?.map((row) => <tr key={row.bucket} className="border-t border-border">
        {[row.bucket, row.N, decimal(row.win_pct), decimal(row.avg_R), decimal(row.profit_factor), decimal(row.sum_R)].map((value, i) =>
          <td className="px-1 py-2" key={i}>{value}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}
