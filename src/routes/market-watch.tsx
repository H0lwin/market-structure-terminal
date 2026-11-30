import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Star } from "lucide-react";
import { useTickers } from "@/hooks/use-ticker";
import { useUI } from "@/stores/ui";
import { IS_DEMO } from "@/services";
import { PageHeader, DemoBadge, ErrorState, Panel, BiasBadge, Change, Seg, KV, Loading } from "@/components/common";
import { DataTable } from "@/components/common/Table";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { fmtCompact, fmtPrice } from "@/utils/format";
import { pageHead } from "@/lib/head";
import type { Ticker } from "@/types/market";

export const Route = createFileRoute("/market-watch")({
  head: pageHead("Market Watch", "Toobit USDT-M prices, volumes and 24-hour changes."),
  component: MarketWatch,
});

function MarketWatch() {
  const { data, isLoading, isError, error, refetch } = useTickers();
  const { favorites, toggleFavorite, watchlist, set } = useUI();
  const [cat, setCat] = useState<"all" | "favorites" | "watchlist">("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setOpen] = useState<string | null>(null);
  const open = data?.find((ticker) => ticker.symbol === selected);
  const rows = (data ?? []).filter((t) => {
    if (cat === "favorites" && !favorites.includes(t.symbol)) return false;
    if (cat === "watchlist" && !watchlist.includes(t.symbol)) return false;
    return t.symbol.toLowerCase().includes(q.toLowerCase());
  });
  const pageSize = 50;
  const pageCount = Math.ceil(rows.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const visible = rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Market Watch" description="All tracked symbols. Click a row for details." actions={IS_DEMO ? <DemoBadge /> : undefined} />
      <div className="flex flex-wrap items-center gap-2">
        <Seg value={cat} onChange={(value) => { setCat(value); setPage(0); }} options={["all", "favorites", "watchlist"] as const} />
        <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Filter symbols…" className="h-7 w-48 text-xs" />
      </div>
      <Panel bodyClass="p-0">
        {isLoading ? <Loading /> : isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : (
          <DataTable rows={visible} rowKey={(r) => r.symbol} onRow={(row: Ticker) => setOpen(row.symbol)} cols={[
            { key: "f", label: "", render: (r) => <button aria-label="Favorite" onClick={(e) => { e.stopPropagation(); toggleFavorite(r.symbol); }}><Star className={favorites.includes(r.symbol) ? "size-3.5 fill-warn text-warn" : "size-3.5 text-subtle"} /></button> },
            { key: "s", label: "Symbol", render: (r) => <span className="font-mono font-semibold">{r.symbol}</span> },
            { key: "c", label: "Market", render: (r) => <span className="capitalize text-muted-foreground">USDT-M</span> },
            { key: "p", label: "Price", className: "text-right", render: (r) => <span className="num">{fmtPrice(r.symbol, r.price, r.digits)}</span> },
            { key: "ch", label: "24h", className: "text-right", render: (r) => <Change v={r.changePct} /> },
            { key: "v", label: "Volume (USDT)", className: "text-right", render: (r) => <span className="num">{fmtCompact(r.volume)}</span> },
            { key: "atr", label: "24h range %", className: "text-right", render: (r) => <span className="num">{r.rangePct === undefined ? "\u2014" : r.rangePct.toFixed(2)}</span> },
            { key: "t", label: "24h bias", render: (r) => <BiasBadge bias={r.trend} /> },
          ]} />
        )}
        {pageCount > 1 && <div className="flex items-center justify-end gap-3 border-t border-border px-3 py-2 text-xs">
          <span>{currentPage + 1} / {pageCount} ({rows.length} contracts)</span>
          <Button size="sm" variant="outline" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</Button>
        </div>}
      </Panel>
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {open && <>
            <SheetHeader><SheetTitle className="font-mono">{open.symbol}</SheetTitle></SheetHeader>
            <div className="mt-4 flex flex-col gap-1 px-4">
              <KV k="Contract" v={open.exchangeSymbol ?? open.symbol} />
              <KV k="Provider" v={IS_DEMO ? "Demo" : "Toobit"} />
              <KV k="Price" v={fmtPrice(open.symbol, open.price, open.digits)} />
              <KV k="24h High" v={fmtPrice(open.symbol, open.high24h, open.digits)} />
              <KV k="24h Low" v={fmtPrice(open.symbol, open.low24h, open.digits)} />
              <KV k="24h bias" v={<BiasBadge bias={open.trend} />} />
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" asChild onClick={() => set({ symbol: open.symbol })}><Link to="/chart">Open chart</Link></Button>
                <Button size="sm" variant="outline" onClick={() => set({ watchlist: watchlist.includes(open.symbol) ? watchlist.filter((s) => s !== open.symbol) : [...watchlist, open.symbol] })}>
                  {watchlist.includes(open.symbol) ? "Remove from watchlist" : "Add to watchlist"}
                </Button>
              </div>
            </div>
          </>}
        </SheetContent>
      </Sheet>
    </div>
  );
}
