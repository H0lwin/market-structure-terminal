import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { type Timeframe } from "@/types/market";
import { DEFAULT_INDICATOR, DEFAULT_INDICATOR_DISPLAY, type IndicatorDisplay, type IndicatorOptions } from "@/types/indicator";

export const OVERLAY_KEYS = ["levels", "aseTrendlines", "aseSupport", "aseResistance"] as const;
export type OverlayKey = (typeof OVERLAY_KEYS)[number];
export const OVERLAY_LABELS: Record<OverlayKey, string> = {
  levels: "Entry / SL / TP",
  aseTrendlines: "Trendlines",
  aseSupport: "Support",
  aseResistance: "Resistance",
};

export interface UIState {
  symbol: string;
  timeframe: Timeframe;
  indicator: { enabled: boolean; options: IndicatorOptions; display: IndicatorDisplay };
  sidebarCollapsed: boolean;
  rightPanelOpen: boolean;
  theme: "dark" | "light";
  compact: boolean;
  overlays: Record<OverlayKey, boolean>;
  chartOverlays: Record<OverlayKey, boolean>;
  showVolume: boolean;
  watchlist: string[];
  favorites: string[];
  defaultSymbol: string;
  defaultTimeframe: Timeframe;
  notify: { signals: boolean; statusChanges: boolean; events: boolean; sound: boolean };
  signalPrefs: { minQuality: number; symbols: string[]; timeframes: Timeframe[] };
  signalWatchlist: { symbol: string; timeframe: Timeframe }[];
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
      indicator: { enabled: false, options: DEFAULT_INDICATOR, display: DEFAULT_INDICATOR_DISPLAY },
      sidebarCollapsed: false,
      rightPanelOpen: true,
      theme: "dark",
      compact: false,
      overlays: { levels: true, aseTrendlines: false, aseSupport: false, aseResistance: false },
      chartOverlays: { levels: false, aseTrendlines: false, aseSupport: false, aseResistance: false },
      showVolume: true,
      watchlist: ["BTCUSDT", "ETHUSDT", "SOLUSDT"],
      favorites: ["BTCUSDT"],
      defaultSymbol: "BTCUSDT",
      defaultTimeframe: "1h",
      notify: { signals: true, statusChanges: true, events: false, sound: false },
      signalPrefs: { minQuality: 50, symbols: [], timeframes: [] },
      signalWatchlist: [],
      risk: { accountSize: 10000, riskPct: 1, maxDaily: 3, minRR: 2 },
      set: (p) => set(p),
      toggleOverlay: (k) => set((s) => ({ overlays: { ...s.overlays, [k]: !s.overlays[k] } })),
      toggleFavorite: (sym) => set((s) => ({ favorites: s.favorites.includes(sym) ? s.favorites.filter((x) => x !== sym) : [...s.favorites, sym] })),
    }),
    // UI preferences only — never credentials.
    {
      name: "terminal-ui", storage: createJSONStorage(() => localStorage), skipHydration: true,
      partialize: ({ set: _s, toggleOverlay: _t, toggleFavorite: _f, ...rest }) => rest,
      merge: (saved, current) => {
        const { ase: _legacyASE, ...state } = (saved ?? {}) as Partial<UIState> & { ase?: unknown };
        return {
          ...current, ...state,
          overlays: {
            levels: state?.overlays?.levels ?? current.overlays.levels,
            aseTrendlines: state?.overlays?.aseTrendlines ?? current.overlays.aseTrendlines,
            aseSupport: state?.overlays?.aseSupport ?? current.overlays.aseSupport,
            aseResistance: state?.overlays?.aseResistance ?? current.overlays.aseResistance,
          },
          signalPrefs: { ...current.signalPrefs, ...state?.signalPrefs },
          indicator: {
            ...current.indicator, ...state?.indicator,
            options: { ...current.indicator.options, ...state?.indicator?.options },
            display: { ...current.indicator.display, ...state?.indicator?.display },
          },
        };
      },
    },
  ),
);
