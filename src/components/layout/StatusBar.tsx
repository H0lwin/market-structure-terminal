import { useEffect, useState } from "react";
import { format } from "date-fns";
import { HealthDot } from "@/components/common";
import { useUI } from "@/stores/ui";
import { getSymbol } from "@/mocks/market";
import { DEMO_NOW } from "@/mocks/rng";
import { fmtTime } from "@/utils/format";

export const APP_VERSION = "0.1.0";

export function StatusBar() {
  const symbol = useUI((s) => s.symbol);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  const Item = ({ children }: { children: React.ReactNode }) => <span className="flex items-center gap-1.5 whitespace-nowrap border-r border-border px-3 last:border-0">{children}</span>;
  return (
    <footer className="flex h-6 shrink-0 items-center overflow-x-auto border-t border-border bg-sidebar font-mono text-[10px] text-muted-foreground">
      <Item><HealthDot state="degraded" />Data: demo dataset</Item>
      <Item>Provider: {getSymbol(symbol).provider} (not connected)</Item>
      <Item>Snapshot: {fmtTime(DEMO_NOW, "yyyy-MM-dd HH:mm")} UTC</Item>
      <Item><HealthDot state="offline" />Backend: offline</Item>
      <span className="ml-auto flex">
        <Item>{now ? format(now, "HH:mm:ss") : "--:--:--"} local</Item>
        <Item>v{APP_VERSION}</Item>
      </span>
    </footer>
  );
}
