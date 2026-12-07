import { createFileRoute } from "@tanstack/react-router";
import { useQueries } from "@tanstack/react-query";
import { useState } from "react";
import { useUI } from "@/stores/ui";
import { q } from "@/services/queries";
import { IS_DEMO } from "@/services";
import { PageHeader, DemoBadge, Panel, BiasBadge, Stat, KV } from "@/components/common";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Timeframe } from "@/types/market";
import { fmtPrice } from "@/utils/format";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/multi-timeframe")({
  head: pageHead("Multi-Timeframe Analysis", "Trend and structure alignment across timeframes."),
  component: MTF,
});
const TFS: Timeframe[] = ["15m", "1h", "4h", "1d", "1w"];

function MTF() {
  const { symbol, set, indicator } = useUI();
  const res = useQueries({ queries: TFS.map((tf) => q.indicator(symbol, tf, indicator.options)) });
  const [sel, setSel] = useState<Timeframe | null>(null);
  const data = res.map((r, i) => ({ tf: TFS[i]!, s: r.data?.summary, error: r.isError }));
  const bull = data.filter((d) => d.s?.bias === "bullish").length, bear = data.filter((d) => d.s?.bias === "bearish").length;
  const loaded = data.filter((d) => d.s).length;
  const align = loaded ? Math.round((Math.max(bull, bear) / loaded) * 100) + "%" : "\u2014";
  const selD = data.find((d) => d.tf === sel)?.s;
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Multi-Timeframe Analysis" description={symbol} actions={IS_DEMO ? <DemoBadge /> : undefined} />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Bullish TFs" value={bull} tone="bull" /><Stat label="Bearish TFs" value={bear} tone="bear" />
        <Stat label="Alignment" value={align} /><Stat label="Dominant bias" value={<BiasBadge bias={bull > bear ? "bullish" : bear > bull ? "bearish" : "neutral"} />} />
      </div>
      <Panel title="Timeframe matrix" bodyClass="p-0">
        <table className="w-full text-xs">
          <thead><tr className="border-b border-border text-left text-[10px] uppercase text-subtle"><th className="p-2">TF</th><th>Major</th><th>Minor</th><th>Bias</th><th>Quality</th></tr></thead>
          <tbody>{data.map((d) => (
            <tr key={d.tf} onClick={() => setSel(d.tf)} className="cursor-pointer border-b border-border/60 hover:bg-accent/50">
              <td className="p-2 font-mono font-semibold">{d.tf}</td>
              {d.s ? <><td><BiasBadge bias={d.s.majorTrend} /></td><td><BiasBadge bias={d.s.minorTrend} /></td><td><BiasBadge bias={d.s.bias} /></td><td className="num">{d.s.quality}</td></> : <td colSpan={4} className="text-muted-foreground">{d.error ? "Unavailable" : "Loading..."}</td>}
            </tr>
          ))}</tbody>
        </table>
      </Panel>
      <Dialog open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <DialogContent>{sel && selD && <>
          <DialogHeader><DialogTitle>{symbol} · {sel}</DialogTitle></DialogHeader>
          <KV k="Top zone quality" v={selD.quality ?? "\u2014"} />
          <KV k="Last breakout" v={fmtPrice(symbol, selD.lastBreakout?.price ?? null)} />
          <KV k="Last BOS" v={fmtPrice(symbol, selD.lastBos?.price ?? null)} />
          <KV k="Last CHoCH" v={fmtPrice(symbol, selD.lastChoch?.price ?? null)} />
          <button className="mt-2 text-xs text-primary underline" onClick={() => { set({ timeframe: sel }); setSel(null); }}>Set as active timeframe</button>
        </>}</DialogContent>
      </Dialog>
    </div>
  );
}
