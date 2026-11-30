import { useMemo } from "react";
import { useASE } from "@/services/queries";
import { useSignalTracking } from "@/stores/signals";
import { useUI } from "@/stores/ui";
import type { Signal } from "@/types/signals";
import type { Timeframe } from "@/types/market";

/** ASE signals with user notes. */
export function useSignals(enabled = true, selection?: { symbol: string; timeframe: Timeframe }) {
  const { symbol, timeframe, signalPrefs } = useUI();
  const query = useASE(selection?.symbol ?? symbol, selection?.timeframe ?? timeframe, enabled, !!selection);
  const overrides = useSignalTracking((s) => s.overrides);
  const data = useMemo<Signal[] | undefined>(
    () =>
      query.data?.signals.filter((sig) => sig.structureQuality >= signalPrefs.minQuality).map((sig) => {
        const o = overrides[sig.id];
        if (!o) return sig;
        return {
          ...sig,
          notes: o.notes ?? sig.notes,
        };
      }),
    [query.data, overrides, signalPrefs.minQuality],
  );
  return { ...query, data, setups: query.data?.setups, breakoutThrough: query.data?.stages.find((stage) => stage.name === "breakout")?.through,
    confirmationThrough: query.data?.confirmationThrough };
}
