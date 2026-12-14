import { hashDeviceId } from "./device";

/**
 * Plumbing for app/api route handlers. Every reply is JSON; errors are always
 * `{ code, message }` with an Indonesian message, which ApiError in
 * lib/api/client.ts shows to the user as is.
 */

/** An error that becomes a reply with this status, code and message (and extra headers, e.g. Retry-After). */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const notFound = (message: string) => new HttpError(404, "not_found", message);

/**
 * Replies are never stored by browsers or the CDN: reports carry per-device
 * fields (upvoted_by_me, confirmed_by_me), and data changes with every report.
 */
const HEADERS = { "Cache-Control": "no-store" };

export function errorResponse(status: number, code: string, message: string, headers: Record<string, string> = {}): Response {
  return Response.json({ code, message }, { status, headers: { ...headers, ...HEADERS } });
}

/** A handler result that also sets cookies (staff login and logout, lib/server/sessions.ts). */
export class WithCookies {
  constructor(
    readonly body: unknown,
    readonly cookies: readonly string[],
  ) {}
}

/** Runs a handler: what it returns is sent as JSON 200, what it throws as `{ code, message }`. */
export async function respond(run: () => Promise<unknown>): Promise<Response> {
  try {
    const result = await run();
    if (!(result instanceof WithCookies)) return Response.json(result, { headers: HEADERS });
    const res = Response.json(result.body, { headers: HEADERS });
    for (const cookie of result.cookies) res.headers.append("Set-Cookie", cookie);
    return res;
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e.status, e.code, e.message, e.headers);
    console.error("[api]", e);
    if (isDatabaseUnavailable(e)) {
      return errorResponse(503, "db_unavailable", "Server sedang tidak bisa membaca data. Coba lagi sebentar lagi.");
    }
    return errorResponse(500, "server_error", "Terjadi kesalahan di server. Coba lagi.");
  }
}

/** Connection-level failures (database down, unreachable, full, or not configured), not bugs in a query. */
const CONNECTION_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "ETIMEDOUT", "EAI_AGAIN", "57P01", "57P02", "57P03", "53300"]);
const CONNECTION_MESSAGES = /DATABASE_URL is not set|timeout exceeded when trying to connect|Connection terminated/i;

function isDatabaseUnavailable(e: unknown, depth = 0): boolean {
  if (!(e instanceof Error) || depth > 5) return false;
  const code = (e as { code?: unknown }).code;
  if (typeof code === "string" && (CONNECTION_CODES.has(code) || code.startsWith("08"))) return true;
  if (CONNECTION_MESSAGES.test(e.message)) return true;
  // Drizzle wraps driver errors (cause); Node reports failed dual-stack connects as an AggregateError.
  const inner = [e.cause, ...(e instanceof AggregateError ? e.errors : [])];
  return inner.some((x) => isDatabaseUnavailable(x, depth + 1));
}

/** Ids from lib/device.ts: crypto.randomUUID() or a "dev-..." fallback. */
const DEVICE_ID = /^[A-Za-z0-9_-]{8,100}$/;

/**
 * The viewer's device as the database knows it: HMAC of the X-Device-Id header
 * (lib/server/device.ts). Null when the header is missing or malformed: the
 * reply is then the one an anonymous visitor gets (nothing "by me").
 */
export function viewerHash(request: Request): string | null {
  const id = request.headers.get("x-device-id")?.trim();
  return id && DEVICE_ID.test(id) ? hashDeviceId(id) : null;
}

/**
 * The sender's device for a write (one support, one confirmation per device).
 * lib/api always sends X-Device-Id; without it there is nothing to count against.
 */
export function requireDevice(request: Request): string {
  const hash = viewerHash(request);
  if (!hash) throw new HttpError(400, "device_required", "Perangkat tidak dikenali. Muat ulang halaman, lalu coba lagi.");
  return hash;
}

/**
 * The sender's network, hashed like a device id so no IP address is stored.
 * On Vercel, x-forwarded-for is set by the platform (a client cannot fake it);
 * locally it is whatever Next.js saw, which is fine for development.
 */
export function networkHash(request: Request): string {
  return hashDeviceId(`ip:${clientIp(request) ?? "unknown"}`);
}

/**
 * The sender's IP address, as networkHash() reads it. Stored only for staff
 * (sessions, audit log), never for citizens.
 */
export function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (forwarded || request.headers.get("x-real-ip")?.trim() || null)?.slice(0, 100) ?? null;
}
