import { desc, eq, lt } from "drizzle-orm";
import type { AuditEntry, AuditPage } from "@/lib/types";
import type { AuditAction } from "@/lib/domain/staff";
import { getDb, type Executor } from "./db/client";
import { auditLog, users } from "./db/schema";

/**
 * The audit log: every staff action, written in the same transaction as the
 * change itself, so neither exists without the other. `userId` is null for the
 * command-line scripts. The IP address stays in the database (for an
 * investigation) and is not shown in the dashboard.
 */

export type AuditInput = {
  userId: string | null;
  action: AuditAction;
  targetType?: string;
  targetId?: string;
  data?: Record<string, unknown>;
  ip?: string | null;
};

export async function writeAudit(db: Executor, entry: AuditInput): Promise<void> {
  await db.insert(auditLog).values({
    userId: entry.userId,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    data: entry.data ?? null,
    ip: entry.ip ?? null,
  });
}

export const AUDIT_PAGE_SIZE = 50;

/** Newest first; `before` is the id where the previous page ended. */
export async function listAudit(before?: number, limit = AUDIT_PAGE_SIZE): Promise<AuditPage> {
  const rows = await getDb()
    .select({ entry: auditLog, name: users.name, email: users.email })
    .from(auditLog)
    .leftJoin(users, eq(auditLog.userId, users.id))
    .where(before ? lt(auditLog.id, before) : undefined)
    .orderBy(desc(auditLog.id))
    .limit(limit + 1);
  const items = rows.slice(0, limit).map(
    ({ entry, name, email }): AuditEntry => ({
      id: String(entry.id),
      actor: entry.userId && name !== null && email !== null ? { id: entry.userId, name, email } : undefined,
      action: entry.action,
      target_type: entry.targetType ?? undefined,
      target_id: entry.targetId ?? undefined,
      data: entry.data ?? undefined,
      created_at: entry.createdAt.toISOString(),
    }),
  );
  return { items, next_before: rows.length > limit ? items.at(-1)?.id : undefined };
}
