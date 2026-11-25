import { useQuery } from "@tanstack/react-query";
import { q } from "@/services/queries";
import type { Timeframe } from "@/types/market";
import { BiasBadge, KV, Loading } from "@/components/common";
import { fmtPrice, fmtTime } from "@/utils/format";

export function StructureSummaryCard({ symbol, timeframe }: { symbol: string; timeframe: Timeframe }) {
  const { data: s } = useQuery(q.structure(symbol, timeframe));
  if (!s) return <Loading />;
  return (
    <div className="divide-y divide-border/60 px-3 py-1">
      <KV k="Major Trend" v={<BiasBadge bias={s.majorTrend} />} />
      <KV k="Minor Trend" v={<BiasBadge bias={s.minorTrend} />} />
      <KV k="Market Phase" v={s.phase} />
      <KV k="Last BOS" v={s.lastBos ? <span className={s.lastBos.direction === "bullish" ? "text-bull" : "text-bear"}>{fmtPrice(symbol, s.lastBos.price)} <span className="text-subtle">{fmtTime(s.lastBos.time, "dd MMM HH:mm")}</span></span> : "—"} />
      <KV k="Last CHoCH / MSS" v={s.lastChoch ? <span className={s.lastChoch.direction === "bullish" ? "text-bull" : "text-bear"}>{s.lastChoch.type} {fmtPrice(symbol, s.lastChoch.price)}</span> : "—"} />
      <KV k="Protected High" v={fmtPrice(symbol, s.protectedHigh)} />
      <KV k="Protected Low" v={fmtPrice(symbol, s.protectedLow)} />
      <KV k="Structure Bias" v={<BiasBadge bias={s.bias} />} />
      <KV k="Structure Quality" v={`${s.quality}/100`} />
    </div>
  );
}
