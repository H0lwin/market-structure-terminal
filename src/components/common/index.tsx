import type { ReactNode } from "react";
import { AlertTriangle, Inbox, Loader2, ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Bias, Direction } from "@/types/market";
import type { SignalStatus } from "@/types/signals";
import type { HealthState } from "@/types/system";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function Panel({ title, actions, children, className, bodyClass }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-md border border-border bg-panel", className)}>
      {title !== undefined && (
        <header className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
          <h2 className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
          <div className="flex items-center gap-1.5">{actions}</div>
        </header>
      )}
      <div className={cn("min-h-0 flex-1", bodyClass)}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate text-lg font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function DemoBadge({ label = "DEMO DATA" }: { label?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex h-5 cursor-help items-center rounded-sm border border-warn/40 bg-warn/10 px-1.5 font-mono text-[10px] font-semibold tracking-wider text-warn">{label}</span>
      </TooltipTrigger>
      <TooltipContent>Simulated values from a deterministic demo dataset — not real market data or results.</TooltipContent>
    </Tooltip>
  );
}

const biasCls: Record<Bias, string> = { bullish: "text-bull bg-bull/10 border-bull/30", bearish: "text-bear bg-bear/10 border-bear/30", neutral: "text-muted-foreground bg-muted border-border" };
export function BiasBadge({ bias, label }: { bias: Bias; label?: string }) {
  const Icon = bias === "bullish" ? ArrowUpRight : bias === "bearish" ? ArrowDownRight : Minus;
  return <span className={cn("inline-flex h-5 items-center gap-1 rounded-sm border px-1.5 text-[11px] font-medium capitalize", biasCls[bias])}><Icon className="size-3" />{label ?? bias}</span>;
}

export function DirectionBadge({ direction }: { direction: Direction }) {
  return <span className={cn("inline-flex h-5 items-center rounded-sm px-1.5 font-mono text-[10px] font-bold uppercase", direction === "long" ? "bg-bull/15 text-bull" : "bg-bear/15 text-bear")}>{direction}</span>;
}

const statusCls: Record<SignalStatus, string> = {
  WATCHING: "text-muted-foreground border-border",
  "WAITING CONFIRMATION": "text-warn border-warn/40",
  "ENTRY READY": "text-primary border-primary/50",
  ACTIVE: "text-bull border-bull/50 bg-bull/10",
  "PARTIAL TP": "text-bull border-bull/40",
  "BREAK EVEN": "text-chart-5 border-chart-5/40",
  STOPPED: "text-bear border-bear/40 bg-bear/10",
  "TARGET REACHED": "text-bull border-bull/40 bg-bull/10",
  INVALIDATED: "text-subtle border-border line-through",
  EXPIRED: "text-subtle border-border",
};
export function StatusBadge({ status }: { status: SignalStatus }) {
  return <span className={cn("inline-flex h-5 items-center whitespace-nowrap rounded-sm border px-1.5 font-mono text-[10px] font-semibold", statusCls[status])}>{status}</span>;
}

const healthCls: Record<HealthState, string> = { online: "bg-bull", degraded: "bg-warn", offline: "bg-bear", "not-configured": "bg-subtle" };
export function HealthDot({ state, pulse }: { state: HealthState; pulse?: boolean }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", healthCls[state], pulse && state === "online" && "animate-pulse")} />;
}
export function HealthBadge({ state }: { state: HealthState }) {
  return <span className="inline-flex items-center gap-1.5 text-xs capitalize"><HealthDot state={state} />{state.replace("-", " ")}</span>;
}

export function Stat({ label, value, sub, tone, className }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "bull" | "bear" | "warn"; className?: string }) {
  return (
    <div className={cn("min-w-0 rounded-md border border-border bg-panel px-3 py-2", className)}>
      <div className="truncate text-[10px] font-medium uppercase tracking-wider text-subtle">{label}</div>
      <div className={cn("num mt-0.5 truncate text-[15px] font-semibold", tone === "bull" && "text-bull", tone === "bear" && "text-bear", tone === "warn" && "text-warn")}>{value}</div>
      {sub && <div className="num truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function KV({ k, v, tone }: { k: string; v: ReactNode; tone?: "bull" | "bear" }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1 text-xs">
      <span className="text-muted-foreground">{k}</span>
      <span className={cn("num text-right", tone === "bull" && "text-bull", tone === "bear" && "text-bear")}>{v}</span>
    </div>
  );
}

export function Loading({ label = "Loading…", className }: { label?: string; className?: string }) {
  return <div className={cn("flex items-center justify-center gap-2 p-6 text-xs text-muted-foreground", className)}><Loader2 className="size-4 animate-spin" />{label}</div>;
}
export function Empty({ label, className }: { label: string; className?: string }) {
  return <div className={cn("flex flex-col items-center justify-center gap-2 p-8 text-xs text-muted-foreground", className)}><Inbox className="size-5 text-subtle" />{label}</div>;
}
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 p-6 text-xs text-bear">
      <AlertTriangle className="size-5" />
      {error instanceof Error ? error.message : "Something went wrong"}
      {onRetry && <button onClick={onRetry} className="rounded border border-border px-2 py-1 text-foreground hover:bg-accent">Retry</button>}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, size = "sm" }: { value: T; options: readonly T[] | { value: T; label: string }[]; onChange: (v: T) => void; size?: "sm" | "xs" }) {
  const opts = (options as readonly (T | { value: T; label: string })[]).map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-md border border-border bg-background p-0.5 [scrollbar-width:none]">
      {opts.map((o) => (
        <button type="button" key={o.value} aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cn("shrink-0 whitespace-nowrap rounded-sm font-medium transition-colors", size === "sm" ? "h-6 px-2 text-xs" : "h-5 px-1.5 text-[11px]", value === o.value ? "bg-elevated text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Change({ v }: { v: number }) {
  return <span className={cn("num", v > 0 ? "text-bull" : v < 0 ? "text-bear" : "text-muted-foreground")}>{v > 0 ? "+" : ""}{v.toFixed(2)}%</span>;
}
