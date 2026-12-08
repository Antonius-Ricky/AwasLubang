import { hashDeviceId } from "./device";

/**
 * Plumbing for app/api route handlers. Every reply is JSON; errors are always
 * `{ code, message }` with an Indonesian message, which ApiError in
 * lib/api/client.ts shows to the user as is.
 */

/** An error that becomes a reply with this status, code and message. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const notFound = (message: string) => new HttpError(404, "not_found", message);

/** For an endpoint of a later phase that is not built yet. */
export const notAvailableYet = () => errorResponse(501, "not_implemented", "Fitur ini belum tersedia di server.");

/**
 * Replies are never stored by browsers or the CDN: reports carry per-device
 * fields (upvoted_by_me, confirmed_by_me), and data changes with every report.
 */
const HEADERS = { "Cache-Control": "no-store" };

export function errorResponse(status: number, code: string, message: string): Response {
  return Response.json({ code, message }, { status, headers: HEADERS });
}

/** Runs a handler: what it returns is sent as JSON 200, what it throws as `{ code, message }`. */
export async function respond(run: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await run(), { headers: HEADERS });
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e.status, e.code, e.message);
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
