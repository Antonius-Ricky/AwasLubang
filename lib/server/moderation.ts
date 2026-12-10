import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Report, ReviewQueue } from "@/lib/types";
import { HIDE_REASONS } from "@/lib/domain/enums";
import { writeAudit } from "./audit";
import { getDb } from "./db/client";
import { fixConfirmations, reports } from "./db/schema";
import { HttpError, notFound } from "./http";
import { allReports, lockReport, reportForStaff } from "./reports";

/**
 * The moderators' work (docs/backend-plan.md, section 1). Admins can do all of it too.
 *
 *   reports nobody verified yet        verify, or hide the whole report
 *   fix confirmations waiting review   accept (it counts) or reject (ignored)
 *
 * Every decision and its audit entry are one transaction. A report row is
 * always locked before any of its confirmation rows.
 */

const QUEUE_LIMIT = 200;

type Actor = { id: string };

export const hideReportBody = z.object({ reason: z.enum(HIDE_REASONS), note: z.string().trim().max(500).optional() });

/* ------------------------------------------------------------------- queue */

export async function reviewQueue(): Promise<ReviewQueue> {
  const db = getDb();
  const [unverified, waiting] = await Promise.all([
    allReports(null, eq(reports.baseStatus, "pending_verification")),
    db
      .select({ id: fixConfirmations.id, reportId: fixConfirmations.reportId })
      .from(fixConfirmations)
      .innerJoin(reports, eq(fixConfirmations.reportId, reports.id))
      .where(and(eq(fixConfirmations.reviewStatus, "pending"), isNull(reports.hiddenAt)))
      .orderBy(asc(fixConfirmations.createdAt))
      .limit(QUEUE_LIMIT),
  ]);

  // Flagged by the classifier first, then oldest first. A claimed report is past verification.
  const toVerify = unverified
    .filter((r) => r.status === "pending_verification")
    .sort((a, b) => Number(b.needs_human_review) - Number(a.needs_human_review) || a.reported_at.localeCompare(b.reported_at))
    .slice(0, QUEUE_LIMIT);

  const byId = new Map(unverified.map((r) => [r.id, r]));
  const missing = [...new Set(waiting.map((w) => w.reportId))].filter((id) => !byId.has(id));
  if (missing.length) for (const r of await allReports(null, inArray(reports.id, missing))) byId.set(r.id, r);

  const waitingConfirmations = waiting.flatMap((w) => {
    const report = byId.get(w.reportId);
    const confirmation = report?.fix_confirmations.find((c) => c.id === w.id);
    return report && confirmation ? [{ report, confirmation }] : [];
  });

  return { reports: toVerify, fix_confirmations: waitingConfirmations };
}

/* ----------------------------------------------------------------- reports */

export async function verifyReport(actor: Actor, id: string, ip: string | null): Promise<Report> {
  await getDb().transaction(async (tx) => {
    const row = await lockReport(tx, id);
    if (row.baseStatus !== "pending_verification") {
      throw new HttpError(409, "already_verified", "Laporan ini sudah diverifikasi atau sudah ditangani petugas.");
    }
    await tx.update(reports).set({ baseStatus: "verified", verifiedAt: new Date(), needsHumanReview: false }).where(eq(reports.id, id));
    await writeAudit(tx, { userId: actor.id, action: "report.verify", targetType: "report", targetId: id, ip });
  });
  return reportForStaff(id);
}

/** Hides the whole report from every public page and list. */
export async function hideReport(actor: Actor, id: string, input: z.output<typeof hideReportBody>, ip: string | null): Promise<{ ok: true }> {
  await getDb().transaction(async (tx) => {
    await lockReport(tx, id);
    await tx.update(reports).set({ hiddenAt: new Date(), hiddenReason: input.reason }).where(eq(reports.id, id));
    await writeAudit(tx, {
      userId: actor.id,
      action: "report.hide",
      targetType: "report",
      targetId: id,
      data: { reason: input.reason, ...(input.note ? { note: input.note } : {}) },
      ip,
    });
  });
  return { ok: true };
}

/* ------------------------------------------------------- fix confirmations */

export async function reviewConfirmation(actor: Actor, id: string, decision: "accepted" | "rejected", ip: string | null): Promise<Report> {
  const db = getDb();
  const [found] = await db.select({ reportId: fixConfirmations.reportId }).from(fixConfirmations).where(eq(fixConfirmations.id, id));
  if (!found) throw notFound("Konfirmasi tidak ditemukan.");
  await db.transaction(async (tx) => {
    await lockReport(tx, found.reportId);
    const [c] = await tx
      .select({ reviewStatus: fixConfirmations.reviewStatus })
      .from(fixConfirmations)
      .where(eq(fixConfirmations.id, id))
      .for("update");
    if (!c) throw notFound("Konfirmasi tidak ditemukan.");
    if (c.reviewStatus !== "pending") throw new HttpError(409, "already_reviewed", "Konfirmasi ini sudah ditinjau.");
    await tx.update(fixConfirmations).set({ reviewStatus: decision, reviewedBy: actor.id, reviewedAt: new Date() }).where(eq(fixConfirmations.id, id));
    await writeAudit(tx, {
      userId: actor.id,
      action: decision === "accepted" ? "fix_confirmation.accept" : "fix_confirmation.reject",
      targetType: "fix_confirmation",
      targetId: id,
      data: { report_id: found.reportId },
      ip,
    });
  });
  return reportForStaff(found.reportId);
}
