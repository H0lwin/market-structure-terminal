import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Timeframe } from "@/types/market";

export const OVERLAY_KEYS = ["swings", "bos", "choch", "mss", "fvg", "ob", "liquidity", "eqhl", "sweeps", "sr", "levels"] as const;
export type OverlayKey = (typeof OVERLAY_KEYS)[number];
export const OVERLAY_LABELS: Record<OverlayKey, string> = {
  swings: "Swing Highs / Lows", bos: "BOS", choch: "CHoCH", mss: "MSS", fvg: "Fair Value Gaps", ob: "Order Blocks",
  liquidity: "BSL / SSL", eqhl: "EQH / EQL", sweeps: "Liquidity Sweeps", sr: "Support / Resistance", levels: "Entry / SL / TP",
};

export interface UIState {
  symbol: string;
  timeframe: Timeframe;
  sidebarCollapsed: boolean;
  rightPanelOpen: boolean;
  theme: "dark" | "light";
  compact: boolean;
  overlays: Record<OverlayKey, boolean>;
  showVolume: boolean;
  watchlist: string[];
  favorites: string[];
  defaultSymbol: string;
  defaultTimeframe: Timeframe;
  notify: { signals: boolean; statusChanges: boolean; events: boolean; sound: boolean };
  signalPrefs: { minQuality: number; strategies: string[]; autoExpireHours: number };
  risk: { accountSize: number; riskPct: number; maxDaily: number; minRR: number };
  set: (p: Partial<Omit<UIState, "set" | "toggleOverlay" | "toggleFavorite">>) => void;
  toggleOverlay: (k: OverlayKey) => void;
  toggleFavorite: (s: string) => void;
}

export const useUI = create<UIState>()(
  persist(
    (set) => ({
      symbol: "BTCUSDT",
      timeframe: "1h",
      sidebarCollapsed: false,
      rightPanelOpen: true,
      theme: "dark",
      compact: false,
      overlays: { swings: true, bos: true, choch: true, mss: true, fvg: true, ob: false, liquidity: true, eqhl: false, sweeps: false, sr: false, levels: true },
      showVolume: true,
      watchlist: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XAUUSD", "EURUSD", "GBPUSD"],
      favorites: ["BTCUSDT", "XAUUSD"],
      defaultSymbol: "BTCUSDT",
      defaultTimeframe: "1h",
      notify: { signals: true, statusChanges: true, events: false, sound: false },
      signalPrefs: { minQuality: 50, strategies: [], autoExpireHours: 48 },
      risk: { accountSize: 10000, riskPct: 1, maxDaily: 3, minRR: 2 },
      set: (p) => set(p),
      toggleOverlay: (k) => set((s) => ({ overlays: { ...s.overlays, [k]: !s.overlays[k] } })),
      toggleFavorite: (sym) => set((s) => ({ favorites: s.favorites.includes(sym) ? s.favorites.filter((x) => x !== sym) : [...s.favorites, sym] })),
    }),
    // UI preferences only — never credentials.
    { name: "terminal-ui", storage: createJSONStorage(() => localStorage), skipHydration: true, partialize: ({ set: _s, toggleOverlay: _t, toggleFavorite: _f, ...rest }) => rest },
  ),
);
