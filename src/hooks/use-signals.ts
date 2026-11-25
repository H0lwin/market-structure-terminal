import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { q } from "@/services/queries";
import { useSignalTracking } from "@/stores/signals";
import type { Signal } from "@/types/signals";

/** Signals merged with local simulated-tracking edits. */
export function useSignals() {
  const query = useQuery(q.signals());
  const overrides = useSignalTracking((s) => s.overrides);
  const data = useMemo<Signal[] | undefined>(
    () =>
      query.data?.map((sig) => {
        const o = overrides[sig.id];
        if (!o) return sig;
        return {
          ...sig,
          status: o.status ?? sig.status,
          history: [...sig.history, ...o.extraHistory],
          notes: o.notes ?? sig.notes,
          invalidationReason: o.invalidationReason ?? sig.invalidationReason,
          tpHit: o.tpHit ?? sig.tpHit,
          outcomeR: o.outcomeR !== undefined ? o.outcomeR : sig.outcomeR,
        };
      }),
    [query.data, overrides],
  );
  return { ...query, data };
}
