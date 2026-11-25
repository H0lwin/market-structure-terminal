import { useQuery } from "@tanstack/react-query";
import { q } from "@/services/queries";

export function useTickers() {
  return useQuery(q.tickers());
}
export function useTicker(symbol: string) {
  const { data, ...rest } = useTickers();
  return { data: data?.find((t) => t.symbol === symbol), ...rest };
}
