import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { ClassificationResult } from "@/lib/types";
import {
  BASE_LIFECYCLE_STATUSES,
  CITIZEN_VERDICTS,
  DAMAGE_TYPES,
  DANGER_LEVELS,
  DURATION_ESTIMATES,
  LANE_POSITIONS,
  REGION_KINDS,
  REPAIR_VERDICTS,
  ROAD_AUTHORITIES,
  SEVERITIES,
} from "@/lib/domain/enums";

/**
 * Database schema (Drizzle): tables, columns, keys, indexes and CHECK constraints.
 *
 * Postgres-specific parts live in the hand-written migration drizzle/0001_postgis.sql,
 * not here, so drizzle-kit never tries to manage them:
 *   - the PostGIS extension
 *   - reports.location: geography(Point) GENERATED from lat/lng, with a GIST index
 *   - regions.boundary: geography(MultiPolygon), nullable until boundary data is imported
 *   - the trigger that keeps reports.upvotes equal to the number of upvotes rows
 *
 * Fields of the Report contract that are DERIVED are deliberately not stored:
 * status, fixed_at, disputed_at, after_photo_url, claim_stale, repair_progress,
 * upvoted_by_me, confirmed_by_me (see lib/domain/repairStatus.ts).
 */

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/**
 * CHECK (column IN (...)) from an enum list in lib/domain/enums.ts, so the database
 * rejects values the app does not know. Changing a list changes the constraint, and
 * `npm run db:generate` writes the migration for it. Pass the same list as the
 * column's `enum` (Drizzle does not expose it here); schema.test.ts checks.
 */
function enumCheck(table: string, column: AnyPgColumn, values: readonly string[]) {
  if (values.length === 0 || values.some((v) => !/^[a-z0-9_]+$/.test(v))) {
    throw new Error(`enumCheck(${table}.${column.name}): needs an enum list of lowercase identifiers`);
  }
  return check(`${table}_${column.name}_check`, sql`${column} IN (${sql.raw(values.map((v) => `'${v}'`).join(", "))})`);
}

/** Review state of a fix confirmation. "pending" = needs_human_review in the contract. */
export const REVIEW_STATUSES = ["none", "pending", "accepted", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const provinces = pgTable("provinces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

export const regions = pgTable(
  "regions",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    kind: text("kind", { enum: REGION_KINDS }).notNull(),
    provinceId: text("province_id")
      .notNull()
      .references(() => provinces.id),
    centerLat: doublePrecision("center_lat").notNull(),
    centerLng: doublePrecision("center_lng").notNull(),
  },
  (t) => [unique("regions_province_slug_unique").on(t.provinceId, t.slug), enumCheck("regions", t.kind, REGION_KINDS)],
);

export const reports = pgTable(
  "reports",
  {
    id: text("id").primaryKey(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    regionId: text("region_id")
      .notNull()
      .references(() => regions.id),
    roadName: text("road_name"),
    description: text("description"),
    damageType: text("damage_type", { enum: DAMAGE_TYPES }).notNull(),
    severity: text("severity", { enum: SEVERITIES }).notNull(),
    dangerLevel: text("danger_level", { enum: DANGER_LEVELS }).notNull(),
    /** Lifecycle before any repair claim; the public status is derived from it. */
    baseStatus: text("base_status", { enum: BASE_LIFECYCLE_STATUSES }).notNull().default("pending_verification"),
    reportedAt: ts("reported_at").notNull().defaultNow(),
    verifiedAt: ts("verified_at"),
    repairStartedAt: ts("repair_started_at"),
    officialFixClaimedAt: ts("official_fix_claimed_at"),
    /** Storage key, or an absolute path/URL for seed photos (e.g. /mock/pothole-1.svg). Also the "before" photo. */
    photoKey: text("photo_key").notNull(),
    durationEstimate: text("duration_estimate", { enum: DURATION_ESTIMATES }),
    causesAccidents: boolean("causes_accidents").notNull().default(false),
    isLit: boolean("is_lit").notNull().default(true),
    lanePosition: text("lane_position", { enum: LANE_POSITIONS }).notNull().default("left"),
    roadAuthority: text("road_authority", { enum: ROAD_AUTHORITIES }).notNull().default("unknown"),
    needsHumanReview: boolean("needs_human_review").notNull().default(false),
    /** Server-side classification at submit time, kept for audit. */
    classification: jsonb("classification").$type<ClassificationResult>(),
    modelVersion: text("model_version"),
    /** HMAC of the reporter's device id (lib/server/device.ts), never the raw id. */
    deviceHash: text("device_hash"),
    /** Denormalised count of `upvotes` rows, maintained by a database trigger. */
    upvotes: integer("upvotes").notNull().default(0),
    hiddenAt: ts("hidden_at"),
    hiddenReason: text("hidden_reason"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("reports_region_idx").on(t.regionId),
    index("reports_reported_at_idx").on(t.reportedAt),
    index("reports_lat_lng_idx").on(t.lat, t.lng),
    check("reports_lat_check", sql`${t.lat} BETWEEN -90 AND 90`),
    check("reports_lng_check", sql`${t.lng} BETWEEN -180 AND 180`),
    check("reports_upvotes_check", sql`${t.upvotes} >= 0`),
    enumCheck("reports", t.damageType, DAMAGE_TYPES),
    enumCheck("reports", t.severity, SEVERITIES),
    enumCheck("reports", t.dangerLevel, DANGER_LEVELS),
    enumCheck("reports", t.baseStatus, BASE_LIFECYCLE_STATUSES),
    enumCheck("reports", t.durationEstimate, DURATION_ESTIMATES),
    enumCheck("reports", t.lanePosition, LANE_POSITIONS),
    enumCheck("reports", t.roadAuthority, ROAD_AUTHORITIES),
  ],
);

export const upvotes = pgTable(
  "upvotes",
  {
    reportId: text("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    deviceHash: text("device_hash").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: "upvotes_pkey", columns: [t.reportId, t.deviceHash] })],
);

export const fixConfirmations = pgTable(
  "fix_confirmations",
  {
    id: text("id").primaryKey(),
    reportId: text("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    deviceHash: text("device_hash").notNull(),
    photoKey: text("photo_key").notNull(),
    /** What the citizen said. */
    verdict: text("verdict", { enum: CITIZEN_VERDICTS }).notNull(),
    /** What the classifier saw in the after photo. */
    photoVerdict: text("photo_verdict", { enum: REPAIR_VERDICTS }).notNull(),
    /** Where the citizen stood (checked against FIX_CONFIRM_RADIUS_M). Null for seed rows. */
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    /** none = counts; pending = waits for a moderator; accepted = counts; rejected = ignored. */
    reviewStatus: text("review_status", { enum: REVIEW_STATUSES }).notNull().default("none"),
    /** Server-side classification of the after photo, kept for audit. Null for seed rows. */
    classification: jsonb("classification").$type<ClassificationResult>(),
    modelVersion: text("model_version"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    // One confirmation per device per report (the contract's `already_confirmed`).
    unique("fix_confirmations_report_device_unique").on(t.reportId, t.deviceHash),
    check("fix_confirmations_lat_check", sql`${t.lat} BETWEEN -90 AND 90`),
    check("fix_confirmations_lng_check", sql`${t.lng} BETWEEN -180 AND 180`),
    enumCheck("fix_confirmations", t.verdict, CITIZEN_VERDICTS),
    enumCheck("fix_confirmations", t.photoVerdict, REPAIR_VERDICTS),
    enumCheck("fix_confirmations", t.reviewStatus, REVIEW_STATUSES),
  ],
);

/**
 * Requests counted per hour for the anonymous write endpoints (lib/server/rateLimit.ts).
 * `key_hash` is the HMAC of a device id or of an IP address, never the raw value.
 * Rows older than a day are deleted as new ones come in.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    /** "<action>:device" or "<action>:network", e.g. "report:network". */
    bucket: text("bucket").notNull(),
    keyHash: text("key_hash").notNull(),
    windowStart: ts("window_start").notNull(),
    hits: integer("hits").notNull().default(0),
  },
  (t) => [
    primaryKey({ name: "rate_limits_pkey", columns: [t.bucket, t.keyHash, t.windowStart] }),
    index("rate_limits_window_start_idx").on(t.windowStart),
  ],
);

export type ProvinceRow = typeof provinces.$inferSelect;
export type RegionRow = typeof regions.$inferSelect;
export type ReportRow = typeof reports.$inferSelect;
export type NewReportRow = typeof reports.$inferInsert;
export type UpvoteRow = typeof upvotes.$inferSelect;
export type NewUpvoteRow = typeof upvotes.$inferInsert;
export type FixConfirmationRow = typeof fixConfirmations.$inferSelect;
export type NewFixConfirmationRow = typeof fixConfirmations.$inferInsert;
