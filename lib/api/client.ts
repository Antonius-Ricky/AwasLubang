import { getDeviceId } from "@/lib/device";

/** Shared plumbing for /lib/api. UI code imports from the individual api files only. */

export class ApiError extends Error {
  constructor(
    message: string,
    public code: string = "unknown",
    public status = 500,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "/api";

/**
 * Real-backend fetch helper (unused while USE_MOCK is true).
 * Sends the anonymous device id so the server can enforce one-per-device rules.
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "X-Device-Id": getDeviceId(), ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string; code?: string };
    throw new ApiError(body.message ?? `Permintaan gagal (${res.status})`, body.code, res.status);
  }
  return (await res.json()) as T;
}

/** A request with a JSON body (the staff endpoints). */
export function jsonInit(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

/**
 * Staff accounts live in the database: in demo mode (NEXT_PUBLIC_USE_MOCK)
 * there is nobody to log in as, so staff calls fail with this.
 */
export function staffUnavailable(): never {
  throw new ApiError("Login staf hanya tersedia saat situs memakai database.", "staff_unavailable", 501);
}

/**
 * Artificial latency (300-1200 ms) so loading states are always exercised.
 * Optional failure injection for testing error states:
 *   NEXT_PUBLIC_MOCK_ERROR_RATE=0.2      (env, 0..1)
 *   localStorage "awaslubang:mockErrorRate" = "0.5"   (per browser, no rebuild)
 */
export async function mockLatency(min = 300, max = 1200): Promise<void> {
  const ms = min + Math.random() * (max - min);
  await new Promise((r) => setTimeout(r, ms));
  let rate = Number(process.env.NEXT_PUBLIC_MOCK_ERROR_RATE ?? 0);
  if (typeof window !== "undefined") {
    const local = window.localStorage.getItem("awaslubang:mockErrorRate");
    if (local !== null) rate = Number(local);
  }
  if (rate > 0 && Math.random() < rate) {
    throw new ApiError("Koneksi ke server gagal (simulasi). Coba lagi.", "mock_failure", 503);
  }
}

export function toQuery(params: Record<string, unknown>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    q.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  return q.toString();
}
