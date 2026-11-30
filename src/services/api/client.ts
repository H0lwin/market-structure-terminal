import { API_CONFIG } from "./config";

export class ApiError extends Error {
  constructor(message: string, public status: number, public body?: unknown) {
    super(message);
  }
}

/** Central HTTP client for the FastAPI backend. All errors normalize to ApiError. */
export async function apiFetch<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 20000);
  try {
    const res = await fetch(`${API_CONFIG.baseUrl}${path}`, {
      ...init,
      signal: init?.signal ? AbortSignal.any([ctrl.signal, init.signal]) : ctrl.signal,
      headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...(init?.headers ?? {}) },
    });
    const body: unknown = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text();
    if (!res.ok) {
      const detail = body && typeof body === "object" && "detail" in body ? body.detail : undefined;
      throw new ApiError(typeof detail === "string" ? detail : `Request failed (${res.status})`, res.status, body);
    }
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(ctrl.signal.aborted ? "Backend request timed out" : "Unable to reach the backend", 0);
  } finally {
    clearTimeout(timer);
  }
}
