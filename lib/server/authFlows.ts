import { eq } from "drizzle-orm";
import { z } from "zod";
import type { StaffInviteInfo, StaffUser } from "@/lib/types";
import { MAX_PASSWORD_LENGTH, normalizeEmail, passwordProblem, STAFF_SESSION_COOKIE } from "@/lib/domain/staff";
import { writeAudit } from "./audit";
import { getDb } from "./db/client";
import { authTokens, users, userScopes } from "./db/schema";
import { clientIp, HttpError, WithCookies } from "./http";
import { clearLoginAttempts, countLoginAttempt } from "./loginLimit";
import { burnPasswordCheck, hashPassword, needsRehash, verifyPassword } from "./passwords";
import { clearedSessionCookies, createSession, endSession, endSessions, readCookie, type StaffSession } from "./sessions";
import { findLink, invalidLink, invitedScopes, nameField, revokeOpenLinks } from "./staffAccounts";
import { loadStaffUser, toStaffUser } from "./staffUsers";
import { newId } from "./tokens";

/**
 * Logging in and out, joining by invitation, and passwords (docs/backend-plan.md,
 * section 4). Every success starts a new session and returns its cookies
 * (WithCookies); a changed or reset password ends all other sessions first.
 */

/* ------------------------------------------------------------- request bodies */

const password = z.string().min(1).max(MAX_PASSWORD_LENGTH * 5);
const secret = z.string().trim().min(1).max(200);

export const loginBody = z.object({ email: z.string().trim().max(320), password });
export const linkBody = z.object({ token: secret });
export const acceptInviteBody = z.object({ token: secret, name: nameField, password });
export const resetPasswordBody = z.object({ token: secret, password });
export const changePasswordBody = z.object({ current_password: password, new_password: password });

const weak = (problem: string) => new HttpError(400, "weak_password", problem);

/* ------------------------------------------------------------------- login */

/**
 * Same answer for an unknown email, a wrong password and a deactivated account,
 * after the same amount of work, so the form tells nobody which emails have an
 * account. Attempts are limited per email and network, and counted before the
 * password is checked (loginLimit.ts); a failure keeps its count.
 */
export async function login(request: Request, input: z.output<typeof loginBody>): Promise<WithCookies> {
  const email = normalizeEmail(input.email);
  const attempt = await countLoginAttempt(email, request);
  const db = getDb();
  const [user] = email ? await db.select().from(users).where(eq(users.email, email)).limit(1) : [];
  const matches = user ? await verifyPassword(input.password, user.passwordHash) : (await burnPasswordCheck(input.password), false);
  if (!user || !matches || !user.isActive) throw new HttpError(401, "invalid_credentials", "Email atau password salah.");
  await clearLoginAttempts(attempt);

  const now = new Date();
  const rehashed = needsRehash(user.passwordHash) ? await hashPassword(input.password) : null;
  const cookies = await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ lastLoginAt: now, ...(rehashed ? { passwordHash: rehashed } : {}) })
      .where(eq(users.id, user.id));
    await writeAudit(tx, { userId: user.id, action: "auth.login", ip: clientIp(request) });
    return createSession(tx, user.id, request, now);
  });
  return new WithCookies(await loadStaffUser(db, { ...user, lastLoginAt: now }), cookies);
}

export async function logout(request: Request): Promise<WithCookies> {
  await endSession(readCookie(request, STAFF_SESSION_COOKIE));
  return new WithCookies({ ok: true }, clearedSessionCookies(request));
}

/* ------------------------------------------------------------- invitations */

/** What an invitation link is for, shown on /masuk/undangan before the form. */
export async function inviteInfo(token: string): Promise<StaffInviteInfo> {
  const t = await findLink(getDb(), token, "invite");
  return { email: t.email, role: t.role!, expires_at: t.expiresAt.toISOString() };
}

/** Creates the account the invitation describes, uses up the link, and logs the new account in. */
export async function acceptInvite(request: Request, input: z.output<typeof acceptInviteBody>): Promise<WithCookies> {
  const db = getDb();
  const invite = await findLink(db, input.token, "invite");
  const problem = passwordProblem(input.password, { email: invite.email, name: input.name });
  if (problem) throw weak(problem);
  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  const { user, cookies } = await db.transaction(async (tx) => {
    const t = await findLink(tx, input.token, "invite", now, true);
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, t.email)).limit(1);
    if (taken) throw new HttpError(409, "email_taken", "Email ini sudah punya akun staf. Silakan masuk.");
    const role = t.role!;
    const scopes = role === "petugas" ? await invitedScopes(tx, t.scopes ?? []) : [];
    const id = newId();
    const [row] = await tx
      .insert(users)
      .values({ id, email: t.email, name: input.name, passwordHash, role, createdAt: now, lastLoginAt: now, passwordChangedAt: now })
      .returning();
    if (scopes.length) {
      await tx.insert(userScopes).values(scopes.map((s) => ({ userId: id, regionId: s.region_id, roadAuthority: s.road_authority })));
    }
    await tx.update(authTokens).set({ usedAt: now }).where(eq(authTokens.id, t.id));
    await writeAudit(tx, { userId: id, action: "staff.join", targetType: "user", targetId: id, data: { role, invite_id: t.id }, ip: clientIp(request) });
    return { user: toStaffUser(row!, scopes), cookies: await createSession(tx, id, request, now) };
  });
  return new WithCookies(user, cookies);
}

/* --------------------------------------------------------------- passwords */

/** Sets a new password from a reset link, ends every session of the account, and logs it in here. */
export async function resetPassword(request: Request, input: z.output<typeof resetPasswordBody>): Promise<WithCookies> {
  const db = getDb();
  const link = await findLink(db, input.token, "reset_password");
  const [user] = await db.select().from(users).where(eq(users.id, link.userId!)).limit(1);
  if (!user?.isActive) throw invalidLink("reset_password");
  const problem = passwordProblem(input.password, { email: user.email, name: user.name });
  if (problem) throw weak(problem);
  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  const cookies = await db.transaction(async (tx) => {
    const t = await findLink(tx, input.token, "reset_password", now, true);
    await tx.update(users).set({ passwordHash, passwordChangedAt: now, lastLoginAt: now }).where(eq(users.id, user.id));
    await tx.update(authTokens).set({ usedAt: now }).where(eq(authTokens.id, t.id));
    await revokeOpenLinks(tx, "reset_password", user.email, now);
    await endSessions(tx, user.id);
    await writeAudit(tx, { userId: user.id, action: "auth.password_reset", targetType: "user", targetId: user.id, ip: clientIp(request) });
    return createSession(tx, user.id, request, now);
  });
  return new WithCookies(await loadStaffUser(db, { ...user, passwordHash, lastLoginAt: now }), cookies);
}

/**
 * Changes the logged-in account's password. The current password is checked
 * like a login: counted first, and a wrong one counts as a failed login.
 */
export async function changePassword(request: Request, session: StaffSession, input: z.output<typeof changePasswordBody>): Promise<WithCookies> {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.id, session.user.id)).limit(1);
  if (!user) throw new HttpError(401, "unauthenticated", "Sesi Anda sudah berakhir. Silakan masuk lagi.");
  const attempt = await countLoginAttempt(user.email, request);
  if (!(await verifyPassword(input.current_password, user.passwordHash))) throw new HttpError(400, "wrong_password", "Password saat ini salah.");
  await clearLoginAttempts(attempt);
  const problem = passwordProblem(input.new_password, { email: user.email, name: user.name });
  if (problem) throw weak(problem);
  const passwordHash = await hashPassword(input.new_password);
  const now = new Date();

  const cookies = await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, passwordChangedAt: now }).where(eq(users.id, user.id));
    await revokeOpenLinks(tx, "reset_password", user.email, now);
    await endSessions(tx, user.id);
    await writeAudit(tx, { userId: user.id, action: "auth.password_change", targetType: "user", targetId: user.id, ip: clientIp(request) });
    return createSession(tx, user.id, request, now);
  });
  return new WithCookies(session.user satisfies StaffUser, cookies);
}
