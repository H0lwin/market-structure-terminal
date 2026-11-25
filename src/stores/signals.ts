import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { SignalStatus, StatusChange } from "@/types/signals";
import { DEMO_NOW } from "@/mocks/rng";

/** Local simulated-tracking edits layered over backend/mock signals. */
export interface SignalOverride {
  status?: SignalStatus;
  extraHistory: StatusChange[];
  notes?: string;
  invalidationReason?: string;
  tpHit?: [boolean, boolean, boolean];
  outcomeR?: number | null;
}

interface SignalTrackState {
  overrides: Record<string, SignalOverride>;
  setStatus: (id: string, status: SignalStatus, note?: string) => void;
  patch: (id: string, p: Omit<SignalOverride, "extraHistory" | "status">) => void;
}

export const useSignalTracking = create<SignalTrackState>()(
  persist(
    (set) => ({
      overrides: {},
      setStatus: (id, status, note) =>
        set((s) => {
          const o = s.overrides[id] ?? { extraHistory: [] };
          const at = Math.max(DEMO_NOW, Math.floor(Date.now() / 1000));
          const change: StatusChange = note ? { status, at, note } : { status, at };
          return { overrides: { ...s.overrides, [id]: { ...o, status, extraHistory: [...o.extraHistory, change] } } };
        }),
      patch: (id, p) => set((s) => ({ overrides: { ...s.overrides, [id]: { ...(s.overrides[id] ?? { extraHistory: [] }), ...p } } })),
    }),
    { name: "terminal-signal-tracking", storage: createJSONStorage(() => localStorage), skipHydration: true },
  ),
);
