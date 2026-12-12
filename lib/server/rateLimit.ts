import { lt, sql } from "drizzle-orm";
import { getDb } from "./db/client";
import { rateLimits } from "./db/schema";
import { HttpError } from "./http";

/**
 * Hourly limits on the anonymous endpoints that write, or that call an outside
 * service (docs/backend-plan.md, section 6).
 *
 * Counted per device AND per network. A device id costs nothing to reset
 * (lib/device.ts), so the network limit is the real ceiling. It is higher than
 * the device limit because many phones share one public IP behind a mobile
 * carrier's NAT. Counts live in Postgres, since serverless instances share no
 * memory, in fixed one-hour windows. Every request counts, refused ones too.
 */
export const RATE_LIMITS = {
  classify: { device: 40, network: 200 },
  report: { device: 10, network: 50 },
  fix_confirmation: { device: 10, network: 50 },
  upvote: { device: 60, network: 300 },
  /** POST /routes/check: one OSRM request each. */
  route_check: { device: 120, network: 600 },
  /** GET /places?q=: one geocoder request each, unless cached (a place input may search as the user types). */
  place_search: { device: 300, network: 1500 },
} as const satisfies Record<string, { device: number; network: number }>;

export type RateLimitedAction = keyof typeof RATE_LIMITS;

const WINDOW_MS = 60 * 60 * 1000;
/** Old windows are deleted now and then (on about 1 in 50 requests). */
const CLEANUP_CHANCE = 0.02;

export const windowStart = (now: number) => new Date(Math.floor(now / WINDOW_MS) * WINDOW_MS);

/** The 429 for a window, with how long until it ends. */
export function rateLimited(start: Date, now: number): HttpError {
  const seconds = Math.max(1, Math.ceil((start.getTime() + WINDOW_MS - now) / 1000));
  const minutes = Math.ceil(seconds / 60);
  return new HttpError(
    429,
    "rate_limited",
    `Terlalu banyak permintaan dari perangkat atau jaringan ini. Coba lagi dalam ${minutes} menit.`,
    { "Retry-After": String(seconds) },
  );
}

/**
 * Counts one request of `action` from this device and network, and throws a
 * 429 once either is over its limit for the current hour.
 * `device` and `network` are hashes (lib/server/http.ts requireDevice, networkHash).
 */
export async function enforceRateLimit(action: RateLimitedAction, device: string, network: string, now = Date.now()): Promise<void> {
  const db = getDb();
  const start = windowStart(now);
  const limits = RATE_LIMITS[action];

  const counted = await db
    .insert(rateLimits)
    .values([
      { bucket: `${action}:device`, keyHash: device, windowStart: start, hits: 1 },
      { bucket: `${action}:network`, keyHash: network, windowStart: start, hits: 1 },
    ])
    .onConflictDoUpdate({
      target: [rateLimits.bucket, rateLimits.keyHash, rateLimits.windowStart],
      set: { hits: sql`${rateLimits.hits} + 1` },
    })
    .returning({ bucket: rateLimits.bucket, hits: rateLimits.hits });

  if (Math.random() < CLEANUP_CHANCE) {
    await db.delete(rateLimits).where(lt(rateLimits.windowStart, new Date(now - 24 * WINDOW_MS))).catch((e: unknown) => {
      console.error("[rate-limit] cleanup failed:", e instanceof Error ? e.message : e);
    });
  }

  const over = counted.some(({ bucket, hits }) => hits > (bucket.endsWith(":device") ? limits.device : limits.network));
  if (over) throw rateLimited(start, now);
}
