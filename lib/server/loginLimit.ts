import { and, eq, sql } from "drizzle-orm";
import { getDb } from "./db/client";
import { rateLimits } from "./db/schema";
import { hashDeviceId } from "./device";
import { HttpError, networkHash } from "./http";

/**
 * Staff login attempts (docs/backend-plan.md, section 4): at most 5 failures
 * per 15 minutes for one email from one network, and 50 per 15 minutes from
 * one network over all emails (one password tried on many accounts). Kept in
 * rate_limits next to the hourly limits (buckets "login:account" and
 * "login:network"), in fixed 15-minute windows; old rows go with the hourly
 * cleanup in rateLimit.ts.
 *
 * An attempt is counted BEFORE its password is checked, with one atomic upsert
 * as in enforceRateLimit: requests sent at the same moment each get their own
 * count, so they cannot all pass a check made before any of them was recorded.
 * A refused attempt is not kept (its transaction rolls back), so hammering a
 * locked email does not use up its network's count. A right password takes its
 * attempt back (clearLoginAttempts): it clears the email's count and gives the
 * network its one count back. In effect only failures count.
 */

export const LOGIN_LIMITS = { "login:account": 5, "login:network": 50 } as const;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

type Bucket = keyof typeof LOGIN_LIMITS;
const BUCKETS = Object.keys(LOGIN_LIMITS) as Bucket[];

/** A counted attempt: what clearLoginAttempts needs once its password turns out right. */
export type LoginAttempt = { windowStart: Date; keys: Record<Bucket, string> };

export const loginWindowStart = (now: number) => new Date(Math.floor(now / LOGIN_WINDOW_MS) * LOGIN_WINDOW_MS);

function keysFor(email: string, request: Request): Record<Bucket, string> {
  const network = networkHash(request);
  return { "login:account": hashDeviceId(`login:${email}|${network}`), "login:network": network };
}

export function loginLimited(start: Date, now: number): HttpError {
  const seconds = Math.max(1, Math.ceil((start.getTime() + LOGIN_WINDOW_MS - now) / 1000));
  return new HttpError(429, "rate_limited", `Terlalu banyak percobaan masuk. Coba lagi dalam ${Math.ceil(seconds / 60)} menit.`, {
    "Retry-After": String(seconds),
  });
}

/** Counts include the attempt being made, so the 5th attempt is allowed and the 6th is not. */
export function overLoginLimit(counted: { bucket: string; hits: number }[]): boolean {
  return counted.some(({ bucket, hits }) => hits > LOGIN_LIMITS[bucket as Bucket]);
}

/**
 * Counts one attempt to log in as this email from this network, before the
 * password is checked. Throws the 429, and keeps no count, once the email (from
 * this network) or the network has no attempts left in this window.
 */
export async function countLoginAttempt(email: string, request: Request, now = Date.now()): Promise<LoginAttempt> {
  const windowStart = loginWindowStart(now);
  const keys = keysFor(email, request);
  await getDb().transaction(async (tx) => {
    const counted = await tx
      .insert(rateLimits)
      .values(BUCKETS.map((bucket) => ({ bucket, keyHash: keys[bucket], windowStart, hits: 1 })))
      .onConflictDoUpdate({
        target: [rateLimits.bucket, rateLimits.keyHash, rateLimits.windowStart],
        set: { hits: sql`${rateLimits.hits} + 1` },
      })
      .returning({ bucket: rateLimits.bucket, hits: rateLimits.hits });
    // Throwing rolls both counts back: a refused attempt is not kept.
    if (overLoginLimit(counted)) throw loginLimited(windowStart, now);
  });
  return { windowStart, keys };
}

/**
 * The password was right: clears the email's count (from this network) and
 * takes this attempt off the network's count, so only failures stay counted.
 */
export async function clearLoginAttempts(attempt: LoginAttempt): Promise<void> {
  const db = getDb();
  await db.delete(rateLimits).where(and(eq(rateLimits.bucket, "login:account"), eq(rateLimits.keyHash, attempt.keys["login:account"])));
  await db
    .update(rateLimits)
    .set({ hits: sql`greatest(${rateLimits.hits} - 1, 0)` })
    .where(
      and(
        eq(rateLimits.bucket, "login:network"),
        eq(rateLimits.keyHash, attempt.keys["login:network"]),
        eq(rateLimits.windowStart, attempt.windowStart),
      ),
    );
}
