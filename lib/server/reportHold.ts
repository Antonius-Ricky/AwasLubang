import { distance, point } from "@turf/turf";
import { and, count, eq, gt, isNotNull, sql, type SQL } from "drizzle-orm";
import type { LngLat } from "@/lib/types";
import { PHOTO_MATCH_MAX_BITS } from "@/lib/domain/limits";
import { isDistinctive, REUSED_PHOTO_MIN_DISTANCE_M } from "@/lib/domain/reportHold";
import { getDb } from "./db/client";
import { fixConfirmations, reports } from "./db/schema";

/**
 * What the hold rules (lib/domain/reportHold.ts) need to know from the
 * database about a new report or fix confirmation.
 */

/** The device already has a report that staff verified. */
export async function deviceHasVerifiedReport(device: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: reports.id })
    .from(reports)
    .where(and(eq(reports.deviceHash, device), isNotNull(reports.verifiedAt)))
    .limit(1);
  return row !== undefined;
}

/** Reports filed in a region in the last hour (hidden ones too: a flood that moderators hid is still a flood). */
export async function regionReportsLastHour(regionId: string, now = Date.now()): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(reports)
    .where(and(eq(reports.regionId, regionId), gt(reports.createdAt, new Date(now - 3_600_000))));
  return row?.n ?? 0;
}

const near = (column: typeof reports.photoDhash | typeof fixConfirmations.photoDhash, hash: bigint): SQL =>
  sql`bit_count((${column} # ${hash.toString()}::bigint)::bit(64)) <= ${PHOTO_MATCH_MAX_BITS}`;

/** Where the stored photos with (nearly) this fingerprint were taken, reports and fix confirmations alike. */
async function placesOfPhoto(hash: bigint): Promise<(LngLat | null)[]> {
  if (!isDistinctive(hash)) return [];
  const db = getDb();
  const [fromReports, fromConfirmations] = await Promise.all([
    db.select({ lat: reports.lat, lng: reports.lng }).from(reports).where(and(isNotNull(reports.photoDhash), near(reports.photoDhash, hash))).limit(20),
    db
      .select({ lat: fixConfirmations.lat, lng: fixConfirmations.lng })
      .from(fixConfirmations)
      .where(and(isNotNull(fixConfirmations.photoDhash), near(fixConfirmations.photoDhash, hash)))
      .limit(20),
  ]);
  return [...fromReports, ...fromConfirmations].map((p) => (p.lat === null || p.lng === null ? null : { lat: p.lat, lng: p.lng }));
}

/** A report photo already sent from farther away than a pin may move (REUSED_PHOTO_MIN_DISTANCE_M). */
export async function photoReusedElsewhere(hash: bigint, at: LngLat): Promise<boolean> {
  const here = point([at.lng, at.lat]);
  return (await placesOfPhoto(hash)).some(
    (p) => p === null || distance(here, point([p.lng, p.lat]), { units: "meters" }) > REUSED_PHOTO_MIN_DISTANCE_M,
  );
}

/** An "after" photo that matches any stored photo, wherever it was taken (the report's own before photo too). */
export async function photoSeenBefore(hash: bigint): Promise<boolean> {
  return (await placesOfPhoto(hash)).length > 0;
}
