import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Col<T> { key: string; label: string; render: (r: T) => ReactNode; className?: string }

export function DataTable<T>({ rows, cols, rowKey, onRow, selected, empty = "No rows match the current filters." }: { rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; onRow?: (r: T) => void; selected?: string | null; empty?: string }) {
  return (
    <div className="overflow-auto">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-card">
          <tr className="border-b border-border text-left text-[10px] uppercase tracking-wider text-subtle">
            {cols.map((c) => <th key={c.key} className={cn("whitespace-nowrap px-2.5 py-2 font-semibold", c.className)}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={cols.length} className="px-3 py-8 text-center text-muted-foreground">{empty}</td></tr>}
          {rows.map((r) => {
            const k = rowKey(r);
            return (
              <tr key={k} onClick={onRow ? () => onRow(r) : undefined} tabIndex={onRow ? 0 : undefined}
                onKeyDown={onRow ? (e) => { if (e.key === "Enter") onRow(r); } : undefined}
                className={cn("border-b border-border/60 last:border-0", onRow && "cursor-pointer hover:bg-accent/50 focus:bg-accent/50 focus:outline-none", selected === k && "bg-accent")}>
                {cols.map((c) => <td key={c.key} className={cn("whitespace-nowrap px-2.5 py-1.5", c.className)}>{c.render(r)}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
