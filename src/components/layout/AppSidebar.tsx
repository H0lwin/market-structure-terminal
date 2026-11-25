import { Link, useRouterState } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useUI } from "@/stores/ui";
import { cn } from "@/lib/utils";
import { BrandIcon, NAV } from "./nav";

export function AppSidebar() {
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const set = useUI((s) => s.set);
  const path = useRouterState({ select: (r) => r.location.pathname });

  return (
    <motion.aside
      animate={{ width: collapsed ? 52 : 220 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className="hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex"
    >
      <div className="flex h-11 items-center gap-2 border-b border-sidebar-border px-3.5">
        <div className="flex size-6 shrink-0 items-center justify-center rounded bg-primary text-primary-foreground"><BrandIcon className="size-3.5" /></div>
        {!collapsed && <div className="min-w-0 leading-tight"><div className="truncate text-[13px] font-semibold tracking-tight">Meridian</div><div className="text-[9px] uppercase tracking-[0.18em] text-subtle">Analysis Terminal</div></div>}
      </div>
      <nav className="flex-1 overflow-y-auto overflow-x-hidden py-2">
        {NAV.map((g) => (
          <div key={g.group} className="mb-2">
            {!collapsed ? <div className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-subtle">{g.group}</div> : <div className="mx-3 my-2 h-px bg-sidebar-border" />}
            {g.items.map((it) => {
              const active = it.to === "/" ? path === "/" : path.startsWith(it.to);
              const link = (
                <Link to={it.to} className={cn("relative mx-2 flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors", active ? "bg-sidebar-accent text-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground")}>
                  {active && <span className="absolute -left-2 top-1.5 h-5 w-0.5 rounded-r bg-primary" />}
                  <it.icon className={cn("size-4 shrink-0", active && "text-primary")} />
                  {!collapsed && <span className="truncate">{it.label}</span>}
                </Link>
              );
              return collapsed ? (
                <Tooltip key={it.to}><TooltipTrigger asChild>{link}</TooltipTrigger><TooltipContent side="right">{it.label}</TooltipContent></Tooltip>
              ) : <div key={it.to}>{link}</div>;
            })}
          </div>
        ))}
      </nav>
      <button onClick={() => set({ sidebarCollapsed: !collapsed })} aria-label="Toggle sidebar"
        className="flex h-9 items-center gap-2 border-t border-sidebar-border px-4 text-xs text-muted-foreground hover:text-foreground">
        {collapsed ? <PanelLeftOpen className="size-4" /> : <><PanelLeftClose className="size-4" />Collapse</>}
      </button>
    </motion.aside>
  );
}
