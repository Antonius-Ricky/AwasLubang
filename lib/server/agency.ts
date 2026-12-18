import { eq, inArray } from "drizzle-orm";
import type { DangerLevel, Report, StaffUser } from "@/lib/types";
import { canActOnReport, claimRefusal, coversReport, startRepairRefusal } from "@/lib/domain/staff";
import { writeAudit } from "./audit";
import { getDb } from "./db/client";
import { reports } from "./db/schema";
import { HttpError } from "./http";
import { allReports, lockReportWithStatus, reportForStaff, verificationFields } from "./reports";

/**
 * What a petugas (road agency staff) does, inside their scopes only
 * (lib/domain/staff.ts): mark a report "Dalam Perbaikan" and claim its repair.
 * A claim makes the report "Klaim Diperbaiki"; it becomes "Diperbaiki" only
 * after 2 citizen confirmations (lib/domain/repairStatus.ts). Either action
 * also verifies a report no moderator has verified yet: the agency confirms
 * the damage is real (verificationFields).
 */

const DANGER_ORDER: Record<DangerLevel, number> = { high: 0, medium: 1, low: 2 };

/** Open reports in the petugas's scopes: most dangerous first, then oldest. */
export async function myReports(user: StaffUser): Promise<Report[]> {
  const regionIds = [...new Set(user.scopes.map((s) => s.region_id))];
  if (regionIds.length === 0) return [];
  const list = await allReports(null, inArray(reports.regionId, regionIds));
  return list
    .filter((r) => r.status !== "repaired" && coversReport(user.scopes, r))
    .sort((a, b) => DANGER_ORDER[a.danger_level] - DANGER_ORDER[b.danger_level] || a.reported_at.localeCompare(b.reported_at));
}

const outOfScope = () => new HttpError(403, "out_of_scope", "Laporan ini di luar wilayah tugas Anda.");

export async function startRepair(user: StaffUser, id: string, ip: string | null): Promise<Report> {
  await getDb().transaction(async (tx) => {
    const { row, status } = await lockReportWithStatus(tx, id);
    if (!canActOnReport(user, { region_id: row.regionId, road_authority: row.roadAuthority })) throw outOfScope();
    const refusal = startRepairRefusal({ status });
    if (refusal) throw new HttpError(409, "invalid_status", refusal);
    await tx
      .update(reports)
      .set({ baseStatus: "in_repair", repairStartedAt: new Date(), ...verificationFields(row) })
      .where(eq(reports.id, id));
    await writeAudit(tx, { userId: user.id, action: "report.start_repair", targetType: "report", targetId: id, data: { status_before: status }, ip });
  });
  return reportForStaff(id);
}

export async function claimFix(user: StaffUser, id: string, ip: string | null): Promise<Report> {
  await getDb().transaction(async (tx) => {
    const { row, status } = await lockReportWithStatus(tx, id);
    if (!canActOnReport(user, { region_id: row.regionId, road_authority: row.roadAuthority })) throw outOfScope();
    const refusal = claimRefusal({ status });
    if (refusal) throw new HttpError(409, "invalid_status", refusal);
    await tx
      .update(reports)
      .set({ officialFixClaimedAt: new Date(), claimedByUserId: user.id, ...verificationFields(row) })
      .where(eq(reports.id, id));
    await writeAudit(tx, { userId: user.id, action: "report.claim_fix", targetType: "report", targetId: id, data: { status_before: status }, ip });
  });
  return reportForStaff(id);
}
