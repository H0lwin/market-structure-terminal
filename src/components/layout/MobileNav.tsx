import { useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { BrandIcon, NAV } from "./nav";

export function MobileNav({ trigger }: { trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = useRouterState({ select: (r) => r.location.pathname });
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent side="left" className="w-64 overflow-y-auto bg-sidebar p-0">
        <SheetHeader className="border-b border-sidebar-border p-3">
          <SheetTitle className="flex items-center gap-2 text-sm"><span className="flex size-6 items-center justify-center rounded bg-primary text-primary-foreground"><BrandIcon className="size-3.5" /></span>Meridian</SheetTitle>
        </SheetHeader>
        <nav className="py-2">
          {NAV.map((g) => (
            <div key={g.group} className="mb-2">
              <div className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-subtle">{g.group}</div>
              {g.items.map((it) => {
                const active = it.to === "/" ? path === "/" : path.startsWith(it.to);
                return (
                  <Link key={it.to} to={it.to} onClick={() => setOpen(false)} className={cn("mx-2 flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[13px]", active ? "bg-sidebar-accent text-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60")}>
                    <it.icon className={cn("size-4 shrink-0", active && "text-primary")} />{it.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
