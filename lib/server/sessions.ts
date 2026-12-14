import { and, eq, gt, lt } from "drizzle-orm";
import type { StaffUser } from "@/lib/types";
import { STAFF_HINT_COOKIE, STAFF_SESSION_COOKIE, type StaffAccess } from "@/lib/domain/staff";
import { getDb, type Executor } from "./db/client";
import { sessions, users } from "./db/schema";
import { clientIp, HttpError } from "./http";
import { assertSameOrigin, isSecureRequest } from "./origin";
import { loadStaffUser } from "./staffUsers";
import { hashSecret, newId, newSecret, SECRET_FORMAT } from "./tokens";

/**
 * Staff sessions (docs/backend-plan.md, section 4).
 *
 * The browser keeps a random token in the al_session cookie (HttpOnly,
 * SameSite=Lax, Secure over HTTPS) and the sessions table keeps its SHA-256.
 * A session ends 7 days after it was last used, and 30 days after login at the
 * latest. The cookie itself lives 30 days; the server decides. Changing or
 * resetting a password, and deactivating an account, end every session of the
 * account.
 *
 * Next to it, al_staff=1 (no secret, readable by scripts) tells the report page
 * that this browser may belong to staff, so only then does it ask /api/auth/me.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 7 * DAY_MS;
export const SESSION_MAX_MS = 30 * DAY_MS;
/** last_seen_at and the sliding expiry are written at most this often per session. */
const TOUCH_EVERY_MS = 10 * 60 * 1000;

export type StaffSession = { sessionId: string; user: StaffUser };

export function readCookie(request: Request, name: string): string | null {
  for (const part of request.headers.get("cookie")?.split(";") ?? []) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

const cookieAttributes = (maxAgeSeconds: number, request: Request) =>
  `Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${isSecureRequest(request) ? "; Secure" : ""}`;

export function sessionCookies(token: string, request: Request): string[] {
  const attributes = cookieAttributes(SESSION_MAX_MS / 1000, request);
  return [`${STAFF_SESSION_COOKIE}=${token}; ${attributes}; HttpOnly`, `${STAFF_HINT_COOKIE}=1; ${attributes}`];
}

export function clearedSessionCookies(request: Request): string[] {
  const attributes = cookieAttributes(0, request);
  return [`${STAFF_SESSION_COOKIE}=; ${attributes}; HttpOnly`, `${STAFF_HINT_COOKIE}=; ${attributes}`];
}

/** Starts a session for the account and returns the cookies that carry it. */
export async function createSession(db: Executor, userId: string, request: Request, now = new Date()): Promise<string[]> {
  const token = newSecret();
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.insert(sessions).values({
    id: newId(),
    tokenHash: hashSecret(token),
    userId,
    createdAt: now,
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
  });
  return sessionCookies(token, request);
}

/** Ends every session of an account (password changed or reset, account deactivated). */
export async function endSessions(db: Executor, userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export async function endSession(token: string | null): Promise<void> {
  if (token && SECRET_FORMAT.test(token)) await getDb().delete(sessions).where(eq(sessions.tokenHash, hashSecret(token)));
}

/** The staff member behind a session token, or null (unknown, expired, or account deactivated). */
export async function sessionFromToken(token: string | null | undefined, now = new Date()): Promise<StaffSession | null> {
  if (!token || !SECRET_FORMAT.test(token)) return null;
  const db = getDb();
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, hashSecret(token)), gt(sessions.expiresAt, now), eq(users.isActive, true)))
    .limit(1);
  if (!row) return null;
  if (now.getTime() - row.session.lastSeenAt.getTime() >= TOUCH_EVERY_MS) {
    const expiresAt = new Date(Math.min(now.getTime() + SESSION_IDLE_MS, row.session.createdAt.getTime() + SESSION_MAX_MS));
    await db.update(sessions).set({ lastSeenAt: now, expiresAt }).where(eq(sessions.id, row.session.id));
  }
  return { sessionId: row.session.id, user: await loadStaffUser(db, row.user) };
}

export const sessionFromRequest = (request: Request) => sessionFromToken(readCookie(request, STAFF_SESSION_COOKIE));

/** The logged-in staff member, who must pass `allowed` (lib/domain/staff.ts). 401 without a session, 403 without the right. */
export async function requireStaff(request: Request, allowed?: (u: StaffAccess) => boolean): Promise<StaffSession> {
  const session = await sessionFromRequest(request);
  if (!session) throw new HttpError(401, "unauthenticated", "Sesi Anda sudah berakhir. Silakan masuk lagi.");
  if (allowed && !allowed(session.user)) throw new HttpError(403, "forbidden", "Akun Anda tidak punya akses untuk tindakan ini.");
  return session;
}

/** requireStaff() for a request that changes something: it must also come from a page of this site (origin.ts). */
export async function requireStaffChange(request: Request, allowed?: (u: StaffAccess) => boolean): Promise<StaffSession> {
  assertSameOrigin(request);
  return requireStaff(request, allowed);
}
