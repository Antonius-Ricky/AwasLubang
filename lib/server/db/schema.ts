import { sql } from "drizzle-orm";
import {
  bigint,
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
import type { ClassificationResult, ReviewReason, StaffScope } from "@/lib/types";
import {
  BASE_LIFECYCLE_STATUSES,
  CITIZEN_VERDICTS,
  DAMAGE_TYPES,
  DANGER_LEVELS,
  DURATION_ESTIMATES,
  HIDE_REASONS,
  LANE_POSITIONS,
  REGION_KINDS,
  REPAIR_VERDICTS,
  ROAD_AUTHORITIES,
  SCOPE_AUTHORITIES,
  SEVERITIES,
  STAFF_ROLES,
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
    /** The petugas who claimed the repair. Null for seed claims. */
    claimedByUserId: text("claimed_by_user_id").references((): AnyPgColumn => users.id),
    /**
     * A moderator approved a repair that 2 citizens confirmed without an agency
     * claim (lib/domain/repairStatus.ts). Null for seed approvals.
     */
    repairVerifiedAt: ts("repair_verified_at"),
    repairVerifiedBy: text("repair_verified_by").references((): AnyPgColumn => users.id),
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
    /** A moderator hid the whole report. */
    hiddenAt: ts("hidden_at"),
    hiddenReason: text("hidden_reason", { enum: HIDE_REASONS }),
    /**
     * Capture proof (lib/domain/captureProof.ts): when and where the in-app
     * camera took the photo. Server time (receive time minus the age the
     * browser sent). Null for seed reports and reports made before it existed.
     */
    capturedAt: ts("captured_at"),
    captureLat: doublePrecision("capture_lat"),
    captureLng: doublePrecision("capture_lng"),
    captureAccuracyM: integer("capture_accuracy_m"),
    /** Why it waits for a moderator (lib/domain/reportHold.ts). Empty for seed rows and reports made before the hold rules. */
    reviewReasons: text("review_reasons").array().$type<ReviewReason[]>().notNull().default(sql`'{}'::text[]`),
    /** 64-bit dHash of the stored photo (lib/server/photos.ts photoFingerprint), to find a photo sent again elsewhere. Null for seed rows. */
    photoDhash: bigint("photo_dhash", { mode: "bigint" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("reports_region_idx").on(t.regionId),
    // A device's verified history (reportHold.ts new_device) and the region burst count.
    index("reports_device_hash_idx").on(t.deviceHash),
    index("reports_region_created_idx").on(t.regionId, t.createdAt),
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
    enumCheck("reports", t.hiddenReason, HIDE_REASONS),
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
    /** Where the citizen stood: the capture point of the after photo (checked against FIX_CONFIRM_RADIUS_M). Null for seed rows. */
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    /** When the in-app camera took the after photo (server time), and its GPS accuracy (lib/domain/captureProof.ts). */
    capturedAt: ts("captured_at"),
    captureAccuracyM: integer("capture_accuracy_m"),
    /** none = counts; pending = waits for a moderator; accepted = counts; rejected = ignored. */
    reviewStatus: text("review_status", { enum: REVIEW_STATUSES }).notNull().default("none"),
    /** The moderator who accepted or rejected it, and when. */
    reviewedBy: text("reviewed_by").references((): AnyPgColumn => users.id),
    reviewedAt: ts("reviewed_at"),
    /** Server-side classification of the after photo, kept for audit. Null for seed rows. */
    classification: jsonb("classification").$type<ClassificationResult>(),
    modelVersion: text("model_version"),
    /** 64-bit dHash of the after photo (lib/server/photos.ts photoFingerprint). Null for seed rows. */
    photoDhash: bigint("photo_dhash", { mode: "bigint" }),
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

/* ------------------------------------------------------------------
   Staff login (docs/backend-plan.md, sections 3 and 4). Citizens never log in.
------------------------------------------------------------------- */

/** Staff accounts. No public sign-up: accounts come from invitations (auth_tokens). */
export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    /** Trimmed and lowercase (normalizeEmail in lib/domain/staff.ts). */
    email: text("email").notNull(),
    name: text("name").notNull(),
    /** argon2id in PHC form (lib/server/passwords.ts). */
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: STAFF_ROLES }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastLoginAt: ts("last_login_at"),
    passwordChangedAt: ts("password_changed_at").notNull().defaultNow(),
  },
  (t) => [
    unique("users_email_unique").on(t.email),
    check("users_email_lowercase_check", sql`${t.email} = lower(${t.email})`),
    enumCheck("users", t.role, STAFF_ROLES),
  ],
);

/** Work area of a petugas: reports in this region on roads of this authority. */
export const userScopes = pgTable(
  "user_scopes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    regionId: text("region_id")
      .notNull()
      .references(() => regions.id),
    roadAuthority: text("road_authority", { enum: SCOPE_AUTHORITIES }).notNull(),
  },
  (t) => [
    primaryKey({ name: "user_scopes_pkey", columns: [t.userId, t.regionId, t.roadAuthority] }),
    enumCheck("user_scopes", t.roadAuthority, SCOPE_AUTHORITIES),
  ],
);

/**
 * Login sessions. The browser holds a random token in the al_session cookie;
 * only its SHA-256 is stored, so a copy of this table cannot be used to log in.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    /** Slides forward with use (7 days), never past created_at + 30 days. */
    expiresAt: ts("expires_at").notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [unique("sessions_token_hash_unique").on(t.tokenHash), index("sessions_user_idx").on(t.userId)],
);

export const AUTH_TOKEN_PURPOSES = ["invite", "reset_password"] as const;
export type AuthTokenPurpose = (typeof AUTH_TOKEN_PURPOSES)[number];

/** One-time links: invitations (72 hours) and password resets (24 hours). Only the token's SHA-256 is stored. */
export const authTokens = pgTable(
  "auth_tokens",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    purpose: text("purpose", { enum: AUTH_TOKEN_PURPOSES }).notNull(),
    /** Invitation: the address the new account gets. Reset: the account's address. */
    email: text("email").notNull(),
    /** Reset: the account. Null for invitations (the account does not exist yet). */
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    /** Invitation only: the account's role and, for a petugas, scopes. */
    role: text("role", { enum: STAFF_ROLES }),
    scopes: jsonb("scopes").$type<StaffScope[]>(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    revokedAt: ts("revoked_at"),
  },
  (t) => [
    unique("auth_tokens_token_hash_unique").on(t.tokenHash),
    index("auth_tokens_email_idx").on(t.email),
    enumCheck("auth_tokens", t.purpose, AUTH_TOKEN_PURPOSES),
    enumCheck("auth_tokens", t.role, STAFF_ROLES),
    check("auth_tokens_invite_role_check", sql`${t.purpose} <> 'invite' OR ${t.role} IS NOT NULL`),
    check("auth_tokens_reset_user_check", sql`${t.purpose} <> 'reset_password' OR ${t.userId} IS NOT NULL`),
  ],
);

/** Every staff action (lib/domain/staff.ts AUDIT_ACTIONS). user_id is null for command-line scripts. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    userId: text("user_id").references(() => users.id),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    data: jsonb("data").$type<Record<string, unknown>>(),
    ip: text("ip"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_log_created_at_idx").on(t.createdAt), index("audit_log_target_idx").on(t.targetType, t.targetId)],
);

export type ProvinceRow = typeof provinces.$inferSelect;
export type RegionRow = typeof regions.$inferSelect;
export type ReportRow = typeof reports.$inferSelect;
export type NewReportRow = typeof reports.$inferInsert;
export type UpvoteRow = typeof upvotes.$inferSelect;
export type NewUpvoteRow = typeof upvotes.$inferInsert;
export type FixConfirmationRow = typeof fixConfirmations.$inferSelect;
export type NewFixConfirmationRow = typeof fixConfirmations.$inferInsert;
export type UserRow = typeof users.$inferSelect;
export type UserScopeRow = typeof userScopes.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type AuthTokenRow = typeof authTokens.$inferSelect;
export type AuditLogRow = typeof auditLog.$inferSelect;
