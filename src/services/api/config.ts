export const API_CONFIG = {
  baseUrl: (import.meta.env["VITE_API_BASE_URL"] as string | undefined) ?? "http://127.0.0.1:8000",
  wsUrl: (import.meta.env["VITE_WS_URL"] as string | undefined) ?? "ws://127.0.0.1:8000/ws",
  /** Set VITE_USE_MOCKS=false once the FastAPI backend is live. */
  useMocks: (import.meta.env["VITE_USE_MOCKS"] as string | undefined) !== "false",
};
