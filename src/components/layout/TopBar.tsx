import { Bell, Moon, Sun, MoreVertical, Wifi, Menu } from "lucide-react";
import { MobileNav } from "./MobileNav";
import { Link } from "@tanstack/react-router";
import { useUI } from "@/stores/ui";
import { getSymbol, SYMBOLS } from "@/mocks/market";
import { TIMEFRAMES, type MarketCategory } from "@/types/market";
import { Seg, Change, DemoBadge } from "@/components/common";
import { SymbolSearch } from "@/components/market/SymbolSearch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useTicker } from "@/hooks/use-ticker";
import { useSignals } from "@/hooks/use-signals";
import { fmtAge, fmtPrice } from "@/utils/format";
import { IS_DEMO } from "@/services";
import { toast } from "sonner";

function marketStatus(cat: MarketCategory) {
  if (cat === "crypto") return { label: "24/7 Open", open: true };
  return { label: "Session Open", open: true }; // demo snapshot: Wed 10:00 UTC (London)
}

export function TopBar() {
  const { symbol, timeframe, theme, set } = useUI();
  const info = getSymbol(symbol);
  const { data: t } = useTicker(symbol);
  const { data: signals } = useSignals();
  const recent = (signals ?? []).slice(0, 5);
  const st = marketStatus(info.category);

  return (
    <header className="flex h-11 shrink-0 items-center gap-1.5 border-b border-border bg-sidebar px-2 sm:gap-2 sm:px-3">
      <MobileNav trigger={<button aria-label="Open menu" className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground md:hidden"><Menu className="size-4" /></button>} />
      <Select value={info.category} onValueChange={(c) => set({ symbol: SYMBOLS.find((s) => s.category === c)!.symbol })}>
        <SelectTrigger className="hidden h-7 w-[100px] text-xs sm:flex"><SelectValue>{{ crypto: "Crypto", forex: "Forex", metals: "Metals" }[info.category]}</SelectValue></SelectTrigger>
        <SelectContent>
          <SelectItem value="crypto">Crypto</SelectItem><SelectItem value="forex">Forex</SelectItem><SelectItem value="metals">Metals</SelectItem>
        </SelectContent>
      </Select>
      <SymbolSearch onSelect={(s) => set({ symbol: s })} />
      <div className="hidden items-baseline gap-2 px-2 lg:flex">
        <span className="font-mono text-sm font-semibold">{symbol}</span>
        {t && <><span className="num text-sm">{fmtPrice(symbol, t.price)}</span><Change v={t.changePct} /></>}
      </div>
      <div className="hidden xl:block"><Seg value={timeframe} options={TIMEFRAMES} onChange={(v) => set({ timeframe: v })} size="xs" /></div>
      <div className="ml-auto flex items-center gap-1.5">
        {IS_DEMO && <span className="hidden sm:inline-flex"><DemoBadge label="DEMO MODE" /></span>}
        <span className="hidden items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground lg:flex">
          <span className={st.open ? "size-1.5 rounded-full bg-bull" : "size-1.5 rounded-full bg-subtle"} />{st.label}
        </span>
        <Tooltip>
          <TooltipTrigger asChild><span className="hidden size-7 sm:flex items-center justify-center rounded-md text-warn"><Wifi className="size-4" /></span></TooltipTrigger>
          <TooltipContent>Backend offline — serving mock services</TooltipContent>
        </Tooltip>
        <Popover>
          <PopoverTrigger asChild>
            <button aria-label="Notifications" className="relative flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
              <Bell className="size-4" />{recent.length > 0 && <span className="absolute right-1 top-1 size-1.5 rounded-full bg-primary" />}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[min(20rem,calc(100vw-1rem))] p-0">
            <div className="border-b border-border px-3 py-2 text-xs font-semibold">Recent signal events</div>
            {recent.map((s) => (
              <Link key={s.id} to="/signals" className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-xs last:border-0 hover:bg-accent">
                <span><span className="font-mono font-semibold">{s.symbol}</span> <span className="text-muted-foreground">{s.strategy}</span></span>
                <span className="text-[11px] text-muted-foreground">{s.status} · {fmtAge(s.createdAt)}</span>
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
