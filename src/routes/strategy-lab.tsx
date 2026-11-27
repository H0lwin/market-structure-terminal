import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader, DemoBadge, Panel, KV } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { STRATEGIES } from "@/types/signals";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/strategy-lab")({
  head: pageHead("Strategy Lab", "Strategy library, rule editor, validation and versioning."),
  component: Lab,
});

interface Strat { name: string; enabled: boolean; rules: string; version: number; history: string[] }
const INIT: Strat[] = STRATEGIES.map((n, i) => ({ name: n, enabled: i < 4, version: 1 + (i % 3), history: [], rules: `entry: ${n.toLowerCase()} confirmed on LTF\nrequire: HTF bias aligned\nstop: beyond structure swing\ntargets: 1.5R, 2.5R, 4R\nexpire: 48h` }));

function validate(rules: string) {
  const errs: string[] = [];
  for (const k of ["entry:", "stop:", "targets:"]) if (!rules.includes(k)) errs.push(`Missing "${k}" rule`);
  return errs;
}

function Lab() {
  const [list, setList] = useState(INIT);
  const [sel, setSel] = useState(0);
  const cur = list[sel]!;
  const [draft, setDraft] = useState(cur.rules);
  const [name, setName] = useState("");
  const errs = validate(draft);
  const update = (p: Partial<Strat>) => setList((l) => l.map((s, i) => (i === sel ? { ...s, ...p } : s)));
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Strategy Lab" description="Define and version strategy rules. Changes stay in this session." actions={<DemoBadge />} />
      <div className="grid gap-3 lg:grid-cols-[260px_1fr]">
        <Panel title="Library" bodyClass="p-1">
          {list.map((s, i) => (
            <button key={s.name} onClick={() => { setSel(i); setDraft(s.rules); }} className={cn("flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-accent", i === sel && "bg-accent")}>
              <span>{s.name}</span><span className="text-subtle">v{s.version}{s.enabled ? "" : " · off"}</span>
            </button>
          ))}
          <div className="mt-2 flex gap-1 p-1">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New strategy" className="h-7 text-xs" />
            <Button size="sm" disabled={!name.trim()} onClick={() => { setList((l) => [...l, { name: name.trim(), enabled: false, version: 1, history: [], rules: "entry: \nstop: \ntargets: " }]); setName(""); }}>Add</Button>
          </div>
        </Panel>
        <Panel title={cur.name} actions={<label className="flex items-center gap-2 text-xs">Enabled<Switch checked={cur.enabled} onCheckedChange={(v) => update({ enabled: v })} /></label>}>
          <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={10} className="font-mono text-xs" />
          <div className="mt-2 text-xs">{errs.length ? errs.map((e) => <div key={e} className="text-bear">• {e}</div>) : <div className="text-bull">Rules valid</div>}</div>
          <div className="mt-2 flex gap-2">
            <Button size="sm" disabled={errs.length > 0 || draft === cur.rules} onClick={() => { update({ rules: draft, version: cur.version + 1, history: [cur.rules, ...cur.history] }); toast.success(`Saved ${cur.name} v${cur.version + 1}`); }}>Save new version</Button>
            <Button size="sm" variant="outline" onClick={() => setDraft(cur.rules)}>Discard</Button>
          </div>
          <div className="mt-4"><KV k="Current version" v={`v${cur.version}`} /><KV k="Saved revisions this session" v={cur.history.length} /></div>
          {cur.history.map((h, i) => <Button key={i} size="sm" variant="ghost" className="text-xs" onClick={() => setDraft(h)}>Load v{cur.version - i - 1}</Button>)}
        </Panel>
      </div>
    </div>
  );
}
