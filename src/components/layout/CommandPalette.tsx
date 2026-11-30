import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { NAV } from "./nav";
import { useTickers } from "@/hooks/use-ticker";
import { useUI } from "@/stores/ui";

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const set = useUI((s) => s.set);
  const { data: symbols = [] } = useTickers();
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Jump to page or symbol…" />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        {NAV.map((g) => (
          <CommandGroup key={g.group} heading={g.group}>
            {g.items.map((it) => (
              <CommandItem key={it.to} onSelect={() => { setOpen(false); void navigate({ to: it.to }); }}>
                <it.icon className="size-4" />{it.label}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        <CommandGroup heading="Symbols">
          {symbols.map((s) => (
            <CommandItem key={s.symbol} value={`${s.symbol} ${s.exchangeSymbol ?? ""}`} onSelect={() => { set({ symbol: s.symbol }); setOpen(false); void navigate({ to: "/chart" }); }}>
              <span className="font-mono">{s.symbol}</span><span className="text-muted-foreground">{s.exchangeSymbol}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
