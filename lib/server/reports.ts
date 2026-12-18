import { and, asc, between, eq, gte, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type { DamageType, Report, ReportFilters, ReportList, ReportStatus } from "@/lib/types";
import { verifiedDanger } from "@/lib/domain/newReport";
import { REQUIRED_CONFIRMATIONS, resolveRepairStatus } from "@/lib/domain/repairStatus";
import { nearbyOpenReports, queryReportList } from "@/lib/domain/reportQuery";
import { getDb, type Executor } from "./db/client";
import { toDomainConfirmations } from "./db/mappers";
import { fixConfirmations, regions, reports, upvotes, type FixConfirmationRow, type ReportRow } from "./db/schema";
import { notFound } from "./http";
import { photoUrl } from "./storage";

/**
 * Reports as the API contract (lib/types.ts Report), read from the database.
 *
 * The status and the other derived fields come from resolveRepairStatus(), and
 * filters/sort/limit from lib/domain/reportQuery.ts, exactly as in the mock.
 * SQL only narrows rows on stored columns first. Hidden reports (hidden_at set
 * by a moderator) are never returned.
 *
 * `viewer` is the device hash of the caller (lib/server/http.ts viewerHash), or
 * null for an anonymous caller.
 */

const iso = (d: Date | null) => d?.toISOString();

type Loaded = { report: ReportRow; regionName: string; provinceId: string };

/** Reports matching `where` (on reports and regions columns) with what the contract needs. */
async function loadReports(where: SQL | undefined, viewer: string | null, now = Date.now()): Promise<Report[]> {
  const db = getDb();
  const visible = and(isNull(reports.hiddenAt), where);

  const [rows, confirmationRows, mine] = await Promise.all([
    db
      .select({ report: reports, regionName: regions.name, provinceId: regions.provinceId })
      .from(reports)
      .innerJoin(regions, eq(reports.regionId, regions.id))
      .where(visible),
    db
      .select({ confirmation: fixConfirmations })
      .from(fixConfirmations)
      .innerJoin(reports, eq(fixConfirmations.reportId, reports.id))
      .innerJoin(regions, eq(reports.regionId, regions.id))
      .where(visible)
      .orderBy(asc(fixConfirmations.createdAt), asc(fixConfirmations.id)),
    viewer
      ? db.select({ reportId: upvotes.reportId }).from(upvotes).where(eq(upvotes.deviceHash, viewer))
      : Promise.resolve([]),
  ]);

  const byReport = new Map<string, FixConfirmationRow[]>();
  for (const { confirmation } of confirmationRows) {
    const list = byReport.get(confirmation.reportId);
    if (list) list.push(confirmation);
    else byReport.set(confirmation.reportId, [confirmation]);
  }
  const upvoted = new Set(mine.map((m) => m.reportId));

  return rows.map((row) => toApiReport(row, byReport.get(row.report.id) ?? [], viewer, upvoted.has(row.report.id), now));
}

function toApiReport({ report: r, regionName, provinceId }: Loaded, confirmations: FixConfirmationRow[], viewer: string | null, upvotedByMe: boolean, now: number): Report {
  const domain = toDomainConfirmations(confirmations, photoUrl);
  const res = resolveRepairStatus(
    {
      base_status: r.baseStatus,
      official_fix_claimed_at: iso(r.officialFixClaimedAt),
      repair_verified_at: iso(r.repairVerifiedAt),
      fix_confirmations: domain,
    },
    now,
  );
  const photo = photoUrl(r.photoKey);

  return {
    id: r.id,
    lat: r.lat,
    lng: r.lng,
    photo_url: photo,
    before_photo_url: photo,
    damage_type: r.damageType,
    severity: r.severity,
    danger_level: r.dangerLevel,
    status: res.status,
    reported_at: r.reportedAt.toISOString(),
    verified_at: iso(r.verifiedAt),
    repair_started_at: iso(r.repairStartedAt),
    official_fix_claimed_at: iso(r.officialFixClaimedAt),
    repair_verified_at: iso(r.repairVerifiedAt),
    disputed_at: res.disputed_at,
    fixed_at: res.fixed_at,
    upvotes: r.upvotes,
    upvoted_by_me: upvotedByMe,
    // From all rows, rejected ones included: the device still cannot confirm again.
    confirmed_by_me: viewer !== null && confirmations.some((c) => c.deviceHash === viewer),
    // Device hashes stay on the server.
    fix_confirmations: domain.map((c) => ({ ...c, deviceId: "" })),
    duration_estimate: r.durationEstimate,
    causes_accidents: r.causesAccidents,
    is_lit: r.isLit,
    lane_position: r.lanePosition,
    road_authority: r.roadAuthority,
    region_id: r.regionId,
    road_name: r.roadName ?? undefined,
    description: r.description ?? undefined,
    needs_human_review: r.needsHumanReview,
    review_reasons: r.reviewReasons,
    after_photo_url: res.after_photo_url,
    claim_stale: res.claim_stale,
    region_name: regionName,
    province_id: provinceId,
    // The capture point itself stays on the server (audit); the public sees when, and how precise.
    captured_at: iso(r.capturedAt),
    capture_accuracy_m: r.captureAccuracyM ?? undefined,
    repair_progress: {
      repaired: res.repaired_count,
      still_damaged: res.still_damaged_count,
      pending_review: res.pending_review_count,
      required: REQUIRED_CONFIRMATIONS,
    },
  };
}

/** Every visible report (statistics, leaderboard). */
export function allReports(viewer: string | null = null, where?: SQL): Promise<Report[]> {
  return loadReports(where, viewer);
}

/** GET /reports: SQL narrows on stored columns; the shared rules do the rest. */
export async function listReports(filters: ReportFilters, viewer: string | null): Promise<ReportList> {
  const conditions: SQL[] = [];
  if (filters.danger?.length) conditions.push(inArray(reports.dangerLevel, filters.danger));
  if (filters.types?.length) conditions.push(inArray(reports.damageType, filters.types));
  if (filters.regionId) conditions.push(eq(reports.regionId, filters.regionId));
  if (filters.provinceId) conditions.push(eq(regions.provinceId, filters.provinceId));
  if (filters.minUpvotes) conditions.push(gte(reports.upvotes, filters.minUpvotes));
  if (filters.bbox) {
    const [w, s, e, n] = filters.bbox;
    conditions.push(between(reports.lng, w, e), between(reports.lat, s, n));
  }
  const now = Date.now();
  return queryReportList(await loadReports(and(...conditions), viewer, now), filters, now);
}

export async function getReport(id: string, viewer: string | null): Promise<Report | null> {
  const [report] = await loadReports(eq(reports.id, id), viewer);
  return report ?? null;
}

/** A visible report as the API returns it, for a staff reply after a change (404 if a moderator hid it meanwhile). */
export async function reportForStaff(id: string): Promise<Report> {
  const report = await getReport(id, null);
  if (!report) throw notFound("Laporan tidak ditemukan.");
  return report;
}

/** The visible report row, locked until the transaction ends (staff changes). 404 when unknown or hidden. */
export async function lockReport(tx: Executor, id: string): Promise<ReportRow> {
  const [row] = await tx
    .select()
    .from(reports)
    .where(and(eq(reports.id, id), isNull(reports.hiddenAt)))
    .for("update");
  if (!row) throw notFound("Laporan tidak ditemukan.");
  return row;
}

/**
 * The columns to set when staff first confirm a report is real (verifying it,
 * starting or claiming its repair; lib/domain/staff.ts isVerified): verified_at,
 * and the danger level with the reporter's answers counted (newReport.ts
 * verifiedDanger). Empty when the report was verified before. A seed report
 * without a stored classification keeps its danger level.
 */
export function verificationFields(row: Pick<ReportRow, "verifiedAt" | "classification" | "causesAccidents" | "isLit">, now = new Date()) {
  if (row.verifiedAt) return {};
  const detections = row.classification?.detections;
  return {
    verifiedAt: now,
    ...(detections ? { dangerLevel: verifiedDanger(detections, { causes_accidents: row.causesAccidents, is_lit: row.isLit }) } : {}),
  };
}

/** lockReport() plus the report's public status, from the same rule the API uses. */
export async function lockReportWithStatus(tx: Executor, id: string): Promise<{ row: ReportRow; status: ReportStatus }> {
  const row = await lockReport(tx, id);
  const confirmations = await tx.select().from(fixConfirmations).where(eq(fixConfirmations.reportId, id));
  const { status } = resolveRepairStatus({
    base_status: row.baseStatus,
    official_fix_claimed_at: iso(row.officialFixClaimedAt),
    repair_verified_at: iso(row.repairVerifiedAt),
    fix_confirmations: toDomainConfirmations(confirmations),
  });
  return { row, status };
}

/**
 * GET /reports/nearby: open reports of a type within `radiusM`, nearest first.
 * PostGIS finds candidates with a small margin (it measures on the spheroid,
 * turf on a sphere); the shared rule then decides with the same distance the
 * mock uses.
 */
export async function findNearby(lat: number, lng: number, type: DamageType, radiusM: number, viewer: string | null): Promise<Report[]> {
  const margin = radiusM * 1.01 + 1;
  const here = sql`ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography`;
  const near = sql`ST_DWithin("reports"."location", ${here}, ${margin}::float8)`;
  const candidates = await loadReports(and(eq(reports.damageType, type), near), viewer);
  return nearbyOpenReports(candidates, lat, lng, type, radiusM);
}
