import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, Moon, Sun, MoreVertical, Wifi, Menu } from "lucide-react";
import { MobileNav } from "./MobileNav";
import { Link } from "@tanstack/react-router";
import { useUI } from "@/stores/ui";
import { TIMEFRAMES } from "@/types/market";
import { Seg, Change, DemoBadge } from "@/components/common";
import { SymbolSearch } from "@/components/market/SymbolSearch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useTicker, useTickers } from "@/hooks/use-ticker";
import { useSignals } from "@/hooks/use-signals";
import { fmtAge, fmtPrice } from "@/utils/format";
import { IS_DEMO } from "@/services";
import { q } from "@/services/queries";
import { toast } from "sonner";

export function TopBar() {
  const { symbol, timeframe, theme, set } = useUI();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { data: t, isError } = useTicker(symbol);
  const { data: symbols } = useTickers();
  useEffect(() => {
    if (!IS_DEMO && symbols?.length && !symbols.some((entry) => entry.symbol === symbol)) {
      set({ symbol: (symbols.find((entry) => entry.symbol === "BTCUSDT") ?? symbols[0]!).symbol });
    }
  }, [set, symbol, symbols]);
  const provider = useQuery(q.providers()).data?.[0];
  const { data: signals, isLoading } = useSignals(notificationsOpen);
  const recent = (signals ?? []).slice(0, 5);

  return (
    <header className="flex h-11 shrink-0 items-center gap-1.5 border-b border-border bg-sidebar px-2 sm:gap-2 sm:px-3">
      <MobileNav trigger={<button aria-label="Open menu" className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground md:hidden"><Menu className="size-4" /></button>} />
      <span className="hidden whitespace-nowrap text-[11px] text-muted-foreground sm:inline">{IS_DEMO ? "Demo" : "USDT-M Perpetuals"}</span>
      <SymbolSearch onSelect={(s) => set({ symbol: s })} />
      <div className="hidden items-baseline gap-2 px-2 lg:flex">
        <span className="font-mono text-sm font-semibold">{symbol}</span>
        {t && <><span className="num text-sm">{fmtPrice(symbol, t.price, t.digits)}</span><Change v={t.changePct} /></>}
      </div>
      <div className="hidden xl:block"><Seg value={timeframe} options={TIMEFRAMES} onChange={(v) => set({ timeframe: v })} size="xs" /></div>
      <div className="ml-auto flex items-center gap-1.5">
        {IS_DEMO && <span className="hidden sm:inline-flex"><DemoBadge label="DEMO MODE" /></span>}
        <span className="hidden items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground lg:flex">
          <span className={provider?.status === "online" && !isError ? "size-1.5 rounded-full bg-bull" : "size-1.5 rounded-full bg-subtle"} />{isError ? "Data unavailable" : provider?.status === "online" ? "Toobit connected" : "Toobit"}
        </span>
        <Tooltip>
          <TooltipTrigger asChild><span className="hidden size-7 sm:flex items-center justify-center rounded-md text-warn"><Wifi className="size-4" /></span></TooltipTrigger>
          <TooltipContent>{provider?.error ?? (provider?.status === "online" ? "Toobit API connected" : "Checking market data connection")}</TooltipContent>
        </Tooltip>
        <Popover open={notificationsOpen} onOpenChange={setNotificationsOpen}>
          <PopoverTrigger asChild>
            <button aria-label="Notifications" className="relative flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
              <Bell className="size-4" />{recent.length > 0 && <span className="absolute right-1 top-1 size-1.5 rounded-full bg-primary" />}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[min(20rem,calc(100vw-1rem))] p-0">
            <div className="border-b border-border px-3 py-2 text-xs font-semibold">ASE signals · {symbol}</div>
            {!recent.length && <div className="px-3 py-2 text-xs text-muted-foreground">{isLoading ? "Loading…" : "No recent signals"}</div>}
            {recent.map((s) => (
              <Link key={s.id} to="/signals" className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-xs last:border-0 hover:bg-accent">
                <span><span className="font-mono font-semibold">{s.symbol}</span> <span className="text-muted-foreground">{s.strategy}</span></span>
                <span className="text-[11px] text-muted-foreground">{s.status} · {fmtAge(s.createdAt, IS_DEMO)}</span>
              </Link>
            ))}
          </PopoverContent>
        </Popover>
        <button aria-label="Toggle theme" onClick={() => set({ theme: theme === "dark" ? "light" : "dark" })} className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
          {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button aria-label="App menu" className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><MoreVertical className="size-4" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel className="text-xs">Local workstation</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild><Link to="/settings">Settings</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/system">System monitor</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/data-sources">Data sources</Link></DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => { localStorage.removeItem("terminal-ui"); toast.success("Layout preferences reset — reload to apply"); }}>Reset layout</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
