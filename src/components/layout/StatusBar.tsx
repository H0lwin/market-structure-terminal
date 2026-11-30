import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { HealthDot } from "@/components/common";
import { q } from "@/services/queries";
import { IS_DEMO } from "@/services";
import { useUI } from "@/stores/ui";
import { useTicker } from "@/hooks/use-ticker";

export const APP_VERSION = "0.1.0";

function Item({ children }: { children: React.ReactNode }) {
  return <span className="flex items-center gap-1.5 whitespace-nowrap border-r border-border px-3 last:border-0">{children}</span>;
}

export function StatusBar() {
  const { symbol } = useUI();
  const ticker = useTicker(symbol);
  const providers = useQuery(q.providers());
  const provider = providers.data?.[0];
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <footer className="flex h-6 shrink-0 items-center overflow-x-auto border-t border-border bg-sidebar font-mono text-[10px] text-muted-foreground">
      <Item><HealthDot state={ticker.isError ? "offline" : IS_DEMO ? "degraded" : provider?.status ?? "not-configured"} />{IS_DEMO ? "Demo data" : "Toobit USDT-M"}</Item>
      <Item>{ticker.data?.exchangeSymbol ?? symbol}</Item>
      {ticker.data?.updatedAt && <Item>Ticker {format(new Date(ticker.data.updatedAt * 1000), "HH:mm:ss")}</Item>}
      <Item><HealthDot state={IS_DEMO || providers.isError ? "offline" : providers.data ? "online" : "not-configured"} />Backend {IS_DEMO || providers.isError ? "offline" : providers.data ? "online" : "connecting"}</Item>
      <span className="ml-auto flex">
        <Item>{now ? format(now, "HH:mm:ss") : "--:--:--"} local</Item>
        <Item>v{APP_VERSION}</Item>
      </span>
    </footer>
  );
}
