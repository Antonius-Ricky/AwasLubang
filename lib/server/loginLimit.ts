import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "./db/client";
import { rateLimits } from "./db/schema";
import { hashDeviceId } from "./device";
import { HttpError, networkHash } from "./http";

/**
 * Failed staff logins (docs/backend-plan.md, section 4): at most 5 per 15
 * minutes for one email from one network, and 50 per 15 minutes from one
 * network over all emails (one password tried on many accounts). Only
 * failures count, and a successful login clears its email's count. Kept in
 * rate_limits next to the hourly limits (buckets "login:account" and
 * "login:network"), in fixed 15-minute windows; old rows go with the hourly
 * cleanup in rateLimit.ts.
 */

export const LOGIN_LIMITS = { "login:account": 5, "login:network": 50 } as const;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

type Bucket = keyof typeof LOGIN_LIMITS;
const BUCKETS = Object.keys(LOGIN_LIMITS) as Bucket[];

export const loginWindowStart = (now: number) => new Date(Math.floor(now / LOGIN_WINDOW_MS) * LOGIN_WINDOW_MS);

function keys(email: string, request: Request): Record<Bucket, string> {
  const network = networkHash(request);
  return { "login:account": hashDeviceId(`login:${email}|${network}`), "login:network": network };
}

export function loginLimited(start: Date, now: number): HttpError {
  const seconds = Math.max(1, Math.ceil((start.getTime() + LOGIN_WINDOW_MS - now) / 1000));
  return new HttpError(429, "rate_limited", `Terlalu banyak percobaan masuk. Coba lagi dalam ${Math.ceil(seconds / 60)} menit.`, {
    "Retry-After": String(seconds),
  });
}

/** Throws the 429 when this email (from this network) or this network has used up its failures. */
export async function assertLoginAllowed(email: string, request: Request, now = Date.now()): Promise<void> {
  const start = loginWindowStart(now);
  const key = keys(email, request);
  const rows = await getDb()
    .select({ bucket: rateLimits.bucket, keyHash: rateLimits.keyHash, hits: rateLimits.hits })
    .from(rateLimits)
    .where(and(eq(rateLimits.windowStart, start), inArray(rateLimits.bucket, BUCKETS), inArray(rateLimits.keyHash, Object.values(key))));
  const used = rows.some((r) => {
    const bucket = r.bucket as Bucket;
    return key[bucket] === r.keyHash && r.hits >= LOGIN_LIMITS[bucket];
  });
  if (used) throw loginLimited(start, now);
}

export async function recordLoginFailure(email: string, request: Request, now = Date.now()): Promise<void> {
  const windowStart = loginWindowStart(now);
  const key = keys(email, request);
  await getDb()
    .insert(rateLimits)
    .values(BUCKETS.map((bucket) => ({ bucket, keyHash: key[bucket], windowStart, hits: 1 })))
    .onConflictDoUpdate({
      target: [rateLimits.bucket, rateLimits.keyHash, rateLimits.windowStart],
      set: { hits: sql`${rateLimits.hits} + 1` },
    });
}

export async function clearLoginFailures(email: string, request: Request): Promise<void> {
  await getDb()
    .delete(rateLimits)
    .where(and(eq(rateLimits.bucket, "login:account"), eq(rateLimits.keyHash, keys(email, request)["login:account"])));
}
