import type { MockReport } from "@/lib/mock/seed";
import type { Province, Region } from "@/lib/types";
import type { NewFixConfirmationRow, NewReportRow, NewUpvoteRow, fixConfirmations, provinces, regions } from "@/lib/server/db/schema";

export type SeedRows = {
  provinces: (typeof provinces.$inferInsert)[];
  regions: (typeof regions.$inferInsert)[];
  reports: NewReportRow[];
  fixConfirmations: (typeof fixConfirmations.$inferInsert)[];
  upvotes: NewUpvoteRow[];
};

const date = (iso: string | undefined) => (iso ? new Date(iso) : null);

/**
 * The mock seed (lib/mock/seed.ts) as database rows. Pure: no I/O.
 *
 * - Seeded supports ("base_upvotes") become synthetic upvote rows with their own
 *   device hashes, so the trigger-maintained reports.upvotes equals the row count.
 * - Device ids are hashed with `hash` (lib/server/device.ts); no raw id is stored.
 * - before_photo_url is not stored: in the seed it always equals photo_url.
 * - Fix confirmation ids are rebuilt as fc-<report id>-<n> so they are unique.
 */
export function buildSeedRows(
  input: { provinces: Province[]; regions: Region[]; reports: MockReport[] },
  hash: (deviceId: string) => string,
): SeedRows {
  const reports: NewReportRow[] = [];
  const confirmations: NewFixConfirmationRow[] = [];
  const upvotes: NewUpvoteRow[] = [];

  for (const m of input.reports) {
    reports.push({
      id: m.id,
      lat: m.lat,
      lng: m.lng,
      regionId: m.region_id,
      roadName: m.road_name ?? null,
      description: m.description ?? null,
      damageType: m.damage_type,
      severity: m.severity,
      dangerLevel: m.danger_level,
      baseStatus: m.base_status,
      reportedAt: new Date(m.reported_at),
      verifiedAt: date(m.verified_at),
      repairStartedAt: date(m.repair_started_at),
      officialFixClaimedAt: date(m.official_fix_claimed_at),
      repairVerifiedAt: date(m.repair_verified_at),
      photoKey: m.photo_url,
      durationEstimate: m.duration_estimate,
      causesAccidents: m.causes_accidents,
      isLit: m.is_lit,
      lanePosition: m.lane_position,
      roadAuthority: m.road_authority,
      needsHumanReview: m.needs_human_review,
      reviewReasons: m.needs_human_review ? ["classifier"] : [],
      upvotes: 0, // counted by the database trigger as the upvote rows go in
    });

    m.fix_confirmations.forEach((c, i) => {
      confirmations.push({
        id: `fc-${m.id}-${i + 1}`,
        reportId: m.id,
        deviceHash: hash(c.deviceId),
        photoKey: c.photo_url,
        verdict: c.verdict,
        photoVerdict: c.photo_verdict,
        reviewStatus: c.needs_human_review ? "pending" : "none",
        createdAt: new Date(c.created_at),
      });
    });

    for (let n = 1; n <= m.base_upvotes; n++) upvotes.push({ reportId: m.id, deviceHash: hash(`seed:${m.id}:${n}`) });
    for (const deviceId of m.upvoters) upvotes.push({ reportId: m.id, deviceHash: hash(deviceId) });
  }

  return {
    provinces: input.provinces.map((p) => ({ id: p.id, name: p.name })),
    regions: input.regions.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      kind: r.kind,
      provinceId: r.province_id,
      centerLat: r.center.lat,
      centerLng: r.center.lng,
    })),
    reports,
    fixConfirmations: confirmations,
    upvotes,
  };
}

/** Splits rows into insert batches (Postgres allows at most 65,535 parameters per statement). */
export function* chunks<T>(rows: T[], size = 500): Generator<T[]> {
  for (let i = 0; i < rows.length; i += size) yield rows.slice(i, i + size);
}
