export const API_CONFIG = {
  baseUrl: ((import.meta.env["VITE_API_BASE_URL"] as string | undefined) ??
    (import.meta.env.DEV ? "http://127.0.0.1:8000" : "")).replace(/\/+$/, ""),
  wsUrl: (import.meta.env["VITE_TOOBIT_WS_URL"] as string | undefined) ?? "wss://stream.toobit.com/quote/ws/v1",
  useMocks: import.meta.env["VITE_USE_MOCKS"] === "true",
};
