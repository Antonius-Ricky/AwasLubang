import { and, asc, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { CreatedInvite, StaffInvite, StaffLink, StaffRole, StaffScope, StaffUser } from "@/lib/types";
import { SCOPE_AUTHORITIES, STAFF_ROLES } from "@/lib/domain/enums";
import { INVITE_VALID_HOURS, MAX_NAME_LENGTH, normalizeEmail, RESET_VALID_HOURS } from "@/lib/domain/staff";
import { writeAudit } from "./audit";
import { getDb, type Executor } from "./db/client";
import { authTokens, regions, users, userScopes, type AuthTokenPurpose, type AuthTokenRow } from "./db/schema";
import { HttpError, notFound } from "./http";
import { endSessions } from "./sessions";
import { scopesOf, toStaffUser } from "./staffUsers";
import { hashSecret, newId, newSecret, SECRET_FORMAT } from "./tokens";

/**
 * Staff accounts, managed by admins (docs/backend-plan.md, sections 1 and 4).
 * There is no sign-up: an admin invites an email with a role (and, for a
 * petugas, the regions and road authorities they work on), copies the link from
 * the dashboard and sends it. The link works once, for 72 hours. The same goes
 * for password resets (24 hours). Accounts are deactivated, never deleted, so
 * the audit log keeps its names.
 *
 * `actor` is the admin, or null for the command-line scripts (scripts/staff).
 */

const HOUR_MS = 60 * 60 * 1000;
const ROLE_ORDER: Record<StaffRole, number> = { admin: 0, moderator: 1, petugas: 2 };
const MAX_SCOPES = 50;

type Actor = { id: string } | null;

/* ------------------------------------------------------------- request bodies */

const scope = z.object({ region_id: z.string().trim().min(1).max(80), road_authority: z.enum(SCOPE_AUTHORITIES) });
const scopes = z.array(scope).max(MAX_SCOPES);
export const nameField = z.string().trim().min(2).max(MAX_NAME_LENGTH);

export const inviteBody = z.object({
  email: z.string().trim().max(320).pipe(z.email()),
  role: z.enum(STAFF_ROLES),
  scopes: scopes.default([]),
});

export const staffUpdateBody = z
  .object({ name: nameField.optional(), role: z.enum(STAFF_ROLES).optional(), scopes: scopes.optional(), is_active: z.boolean().optional() })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { path: ["data"] });

/* ------------------------------------------------------------- one-time links */

const usable = (t: AuthTokenRow, now: Date) => !t.usedAt && !t.revokedAt && t.expiresAt > now;

export function invalidLink(purpose: AuthTokenPurpose): HttpError {
  return purpose === "invite"
    ? new HttpError(400, "invalid_link", `Link undangan ini tidak berlaku lagi (sudah dipakai, dicabut, atau lewat ${INVITE_VALID_HOURS} jam). Minta admin membuat undangan baru.`)
    : new HttpError(400, "invalid_link", `Link reset ini tidak berlaku lagi (sudah dipakai, diganti, atau lewat ${RESET_VALID_HOURS} jam). Minta admin membuat link baru.`);
}

/** The unused, unexpired link behind a secret, or the 400 that says it is gone. */
export async function findLink(db: Executor, secret: string, purpose: AuthTokenPurpose, now = new Date(), lock = false): Promise<AuthTokenRow> {
  if (!SECRET_FORMAT.test(secret)) throw invalidLink(purpose);
  const query = db
    .select()
    .from(authTokens)
    .where(and(eq(authTokens.tokenHash, hashSecret(secret)), eq(authTokens.purpose, purpose)));
  const [row] = lock ? await query.for("update") : await query;
  if (!row || !usable(row, now)) throw invalidLink(purpose);
  return row;
}

/** Marks every open link of this purpose for this email as revoked (a new one replaces them). */
async function revokeOpenLinks(db: Executor, purpose: AuthTokenPurpose, email: string, now: Date): Promise<void> {
  await db
    .update(authTokens)
    .set({ revokedAt: now })
    .where(and(eq(authTokens.purpose, purpose), eq(authTokens.email, email), isNull(authTokens.usedAt), isNull(authTokens.revokedAt)));
}

/* ------------------------------------------------------------------ scopes */

const scopeKey = (s: StaffScope) => `${s.region_id}|${s.road_authority}`;
const sameScopes = (a: StaffScope[], b: StaffScope[]) => a.map(scopeKey).sort().join() === b.map(scopeKey).sort().join();

/** The scopes a role may have: one or more known regions for a petugas, none for the others. */
export async function checkScopes(db: Executor, role: StaffRole, requested: StaffScope[]): Promise<StaffScope[]> {
  const unique = [...new Map(requested.map((s) => [scopeKey(s), s])).values()];
  if (role !== "petugas") {
    if (unique.length > 0) throw new HttpError(400, "invalid_input", "Wilayah tugas hanya untuk petugas.");
    return [];
  }
  if (unique.length === 0) throw new HttpError(400, "scope_required", "Petugas perlu minimal satu wilayah tugas.");
  const ids = [...new Set(unique.map((s) => s.region_id))];
  const known = new Set((await db.select({ id: regions.id }).from(regions).where(inArray(regions.id, ids))).map((r) => r.id));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length) throw new HttpError(400, "invalid_input", `Wilayah tidak dikenal: ${unknown.join(", ")}.`);
  return unique;
}

async function replaceScopes(db: Executor, userId: string, list: StaffScope[]): Promise<void> {
  await db.delete(userScopes).where(eq(userScopes.userId, userId));
  if (list.length) {
    await db.insert(userScopes).values(list.map((s) => ({ userId, regionId: s.region_id, roadAuthority: s.road_authority })));
  }
}

/** Invitation scopes whose regions still exist (an invitation can outlive a region). */
export async function invitedScopes(db: Executor, list: StaffScope[]): Promise<StaffScope[]> {
  if (list.length === 0) return [];
  const known = new Set(
    (await db.select({ id: regions.id }).from(regions).where(inArray(regions.id, [...new Set(list.map((s) => s.region_id))]))).map((r) => r.id),
  );
  return list.filter((s) => known.has(s.region_id));
}

/* ------------------------------------------------------------------ accounts */

export async function listStaff(): Promise<StaffUser[]> {
  const db = getDb();
  const rows = await db.select().from(users).orderBy(asc(users.name));
  const byUser = await scopesOf(db, rows.map((r) => r.id));
  return rows
    .map((r) => toStaffUser(r, byUser.get(r.id)))
    .sort((a, b) => Number(b.is_active) - Number(a.is_active) || ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
}

/**
 * Name, role, scopes and active state of an account. An admin cannot change
 * their own role or deactivate themselves, so there is always an active admin.
 * Deactivating ends the account's sessions and open reset links.
 */
export async function updateStaff(actor: { id: string }, id: string, patch: z.output<typeof staffUpdateBody>, ip: string | null): Promise<StaffUser> {
  return getDb().transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, id)).for("update");
    if (!user) throw notFound("Akun staf tidak ditemukan.");
    const role = patch.role ?? user.role;
    const isActive = patch.is_active ?? user.isActive;
    const name = patch.name ?? user.name;
    if (id === actor.id && (role !== user.role || !isActive)) {
      throw new HttpError(409, "own_account", "Peran dan status akun sendiri tidak bisa diubah. Minta admin lain.");
    }
    const before = (await scopesOf(tx, [id])).get(id) ?? [];
    const after = await checkScopes(tx, role, role === "petugas" ? (patch.scopes ?? before) : []);

    await tx.update(users).set({ name, role, isActive }).where(eq(users.id, id));
    if (!sameScopes(before, after)) await replaceScopes(tx, id, after);
    if (user.isActive && !isActive) {
      await endSessions(tx, id);
      await revokeOpenLinks(tx, "reset_password", user.email, new Date());
    }

    const changes: Record<string, unknown> = {};
    if (name !== user.name) changes.name = { before: user.name, after: name };
    if (role !== user.role) changes.role = { before: user.role, after: role };
    if (isActive !== user.isActive) changes.is_active = { before: user.isActive, after: isActive };
    if (!sameScopes(before, after)) changes.scopes = { before, after };
    if (Object.keys(changes).length) {
      await writeAudit(tx, { userId: actor.id, action: "staff.update", targetType: "user", targetId: id, data: changes, ip });
    }
    return toStaffUser({ ...user, name, role, isActive }, after);
  });
}

/* --------------------------------------------------------------- invitations */

const toInvite = (t: AuthTokenRow, invitedBy?: string | null): StaffInvite => ({
  id: t.id,
  email: t.email,
  role: t.role!,
  scopes: t.scopes ?? [],
  created_at: t.createdAt.toISOString(),
  expires_at: t.expiresAt.toISOString(),
  invited_by: invitedBy ?? undefined,
});

/** Invites an email. An older open invitation for it stops working. `origin` is this site's address (origin.ts). */
export async function createInvite(actor: Actor, input: z.output<typeof inviteBody>, origin: string, ip: string | null): Promise<CreatedInvite> {
  const db = getDb();
  const email = normalizeEmail(input.email);
  const list = await checkScopes(db, input.role, input.scopes);
  const secret = newSecret();
  const now = new Date();
  const row: AuthTokenRow = {
    id: newId(),
    tokenHash: hashSecret(secret),
    purpose: "invite",
    email,
    userId: null,
    role: input.role,
    scopes: list,
    createdBy: actor?.id ?? null,
    createdAt: now,
    expiresAt: new Date(now.getTime() + INVITE_VALID_HOURS * HOUR_MS),
    usedAt: null,
    revokedAt: null,
  };
  await db.transaction(async (tx) => {
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (taken) throw new HttpError(409, "email_taken", "Email ini sudah punya akun staf.");
    await revokeOpenLinks(tx, "invite", email, now);
    await tx.insert(authTokens).values(row);
    await writeAudit(tx, {
      userId: actor?.id ?? null,
      action: "staff.invite",
      targetType: "invite",
      targetId: row.id,
      data: { email, role: input.role, scopes: list },
      ip,
    });
  });
  return { invite: toInvite(row), link: { url: `${origin}/masuk/undangan#t=${secret}`, expires_at: row.expiresAt.toISOString() } };
}

/** Invitations not used, revoked or expired yet, newest first. */
export async function listInvites(now = new Date()): Promise<StaffInvite[]> {
  const rows = await getDb()
    .select({ token: authTokens, invitedBy: users.name })
    .from(authTokens)
    .leftJoin(users, eq(authTokens.createdBy, users.id))
    .where(and(eq(authTokens.purpose, "invite"), isNull(authTokens.usedAt), isNull(authTokens.revokedAt), gt(authTokens.expiresAt, now)))
    .orderBy(desc(authTokens.createdAt));
  return rows.map((r) => toInvite(r.token, r.invitedBy));
}

export async function revokeInvite(actor: { id: string }, id: string, ip: string | null): Promise<{ ok: true }> {
  const now = new Date();
  await getDb().transaction(async (tx) => {
    const [t] = await tx
      .select()
      .from(authTokens)
      .where(and(eq(authTokens.id, id), eq(authTokens.purpose, "invite")))
      .for("update");
    if (!t || !usable(t, now)) throw notFound("Undangan tidak ditemukan atau sudah tidak berlaku.");
    await tx.update(authTokens).set({ revokedAt: now }).where(eq(authTokens.id, id));
    await writeAudit(tx, { userId: actor.id, action: "staff.invite_revoke", targetType: "invite", targetId: id, data: { email: t.email }, ip });
  });
  return { ok: true };
}

/* ----------------------------------------------------------- password resets */

/** A reset link for an active account. An older open reset link for it stops working. */
export async function createResetLink(actor: Actor, userId: string, origin: string, ip: string | null): Promise<StaffLink> {
  const secret = newSecret();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RESET_VALID_HOURS * HOUR_MS);
  await getDb().transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!user) throw notFound("Akun staf tidak ditemukan.");
    if (!user.isActive) throw new HttpError(409, "inactive", "Akun ini nonaktif. Aktifkan dulu sebelum membuat link reset.");
    await revokeOpenLinks(tx, "reset_password", user.email, now);
    await tx.insert(authTokens).values({
      id: newId(),
      tokenHash: hashSecret(secret),
      purpose: "reset_password",
      email: user.email,
      userId: user.id,
      createdBy: actor?.id ?? null,
      createdAt: now,
      expiresAt,
    });
    await writeAudit(tx, { userId: actor?.id ?? null, action: "staff.reset_link", targetType: "user", targetId: user.id, ip });
  });
  return { url: `${origin}/masuk/reset#t=${secret}`, expires_at: expiresAt.toISOString() };
}

export { revokeOpenLinks };
