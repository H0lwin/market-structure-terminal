import { useState } from "react";
import { Search } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SYMBOLS } from "@/mocks/market";
import type { MarketCategory } from "@/types/market";

export function SymbolSearch({ onSelect, trigger, exclude = [] }: { onSelect: (s: string) => void; trigger?: React.ReactNode; exclude?: string[] }) {
  const [open, setOpen] = useState(false);
  const groups: MarketCategory[] = ["crypto", "forex", "metals"];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <button className="flex h-7 w-32 min-w-0 items-center sm:w-44 gap-2 rounded-md border border-border bg-background px-2 text-xs text-muted-foreground hover:border-ring/50">
            <Search className="size-3.5 shrink-0" /><span className="truncate">Search symbol…</span>
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-[min(18rem,calc(100vw-1rem))] p-0" align="start">
        <Command>
          <CommandInput placeholder="BTCUSDT, EURUSD, XAU…" />
          <CommandList>
            <CommandEmpty>No symbols found.</CommandEmpty>
            {groups.map((g) => (
              <CommandGroup key={g} heading={g.toUpperCase()}>
                {SYMBOLS.filter((s) => s.category === g && !exclude.includes(s.symbol)).map((s) => (
                  <CommandItem key={s.symbol} value={`${s.symbol} ${s.name}`} onSelect={() => { onSelect(s.symbol); setOpen(false); }}>
                    <span className="font-mono text-xs font-semibold">{s.symbol}</span>
                    <span className="ml-auto truncate text-[11px] text-muted-foreground">{s.provider}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
