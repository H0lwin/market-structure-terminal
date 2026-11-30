import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { useUI } from "@/stores/ui";
import { useTickers } from "@/hooks/use-ticker";
import { BiasBadge, Change, Empty, ErrorState, Loading } from "@/components/common";
import { SymbolSearch } from "./SymbolSearch";
import { fmtPrice } from "@/utils/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { IS_DEMO, services } from "@/services";
import type { LiveTicker, StreamStatus } from "@/services/types";

export function Watchlist() {
  const { watchlist, symbol, set } = useUI();
  const { data, isLoading, isError, error, refetch } = useTickers();
  const [filter, setFilter] = useState("");
  const [live, setLive] = useState<Record<string, LiveTicker>>({});
  const [stream, setStream] = useState<StreamStatus>("connecting");
  const tracked = (data ?? []).filter((t) => watchlist.includes(t.symbol));
  const subscription = tracked.flatMap((t) => t.exchangeSymbol ? [t.exchangeSymbol] : []).sort().join(",");

  useEffect(() => {
    if (!subscription || IS_DEMO) return;
    return services.stream.subscribeTickers(subscription.split(","), (ticker) => {
      setLive((previous) => {
        const current = previous[ticker.exchangeSymbol];
        if (current && current.timestamp > ticker.timestamp) return previous;
        return { ...previous, [ticker.exchangeSymbol]: ticker };
      });
    }, setStream);
  }, [subscription]);

  const rows = tracked.filter((t) => t.symbol.toLowerCase().includes(filter.toLowerCase())).map((ticker) => {
    const update = ticker.exchangeSymbol ? live[ticker.exchangeSymbol] : undefined;
    return update && update.timestamp >= (ticker.updatedAt ?? 0) * 1000 ? { ...ticker, ...update } : ticker;
  });
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1.5 border-b border-border p-2">
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter…" className="h-6 min-w-0 flex-1 rounded border border-border bg-background px-2 text-xs outline-none focus:border-ring" />
        {!IS_DEMO && subscription && <span role="status" className="shrink-0 text-[10px] text-muted-foreground"
          title={stream === "polling" ? "Live feed unavailable. Refreshing from REST." : undefined}>
          {stream === "live" ? "Live prices" : stream === "connecting" ? "Connecting…" : "REST refresh"}
        </span>}
        <SymbolSearch exclude={watchlist} onSelect={(s) => { set({ watchlist: [...watchlist, s] }); toast.success(`${s} added to watchlist`); }}
          trigger={<button aria-label="Add symbol" className="flex size-6 items-center justify-center rounded border border-border text-muted-foreground hover:text-foreground"><Plus className="size-3.5" /></button>} />
      </div>
      {isLoading ? <Loading /> : isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : rows.length === 0 ? <Empty label="No symbols. Add one with +" /> : (
        <table className="w-full text-xs">
          <thead className="text-[10px] uppercase tracking-wider text-subtle">
            <tr><th className="px-2 py-1.5 text-left font-medium">Symbol</th><th className="px-2 text-right font-medium">Price</th><th className="px-2 text-right font-medium">Chg</th><th className="hidden px-2 text-left font-medium 2xl:table-cell">24h Bias</th><th className="w-6" /></tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.symbol} onClick={() => set({ symbol: t.symbol })} className={cn("group cursor-pointer border-t border-border/60 hover:bg-accent/50", symbol === t.symbol && "bg-accent")}>
                <td className="px-2 py-1.5"><div className="font-mono font-semibold">{t.symbol}</div><div className="text-[10px] text-subtle">{t.rangePct === undefined ? "" : t.rangePct.toFixed(2) + "% range"}</div></td>
                <td className="num px-2 text-right">{fmtPrice(t.symbol, t.price, t.digits)}</td>
                <td className="px-2 text-right"><Change v={t.changePct} /></td>
                <td className="hidden px-2 2xl:table-cell"><BiasBadge bias={t.trend} /></td>
                <td className="pr-1"><button aria-label={`Remove ${t.symbol}`} onClick={(e) => { e.stopPropagation(); set({ watchlist: watchlist.filter((x) => x !== t.symbol) }); }} className="invisible text-subtle hover:text-bear group-hover:visible"><X className="size-3.5" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
