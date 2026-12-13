import { z } from "zod";
import type { DamageType, LeaderboardQuery, ReportFilters } from "@/lib/types";
import {
  AGE_BUCKETS,
  DAMAGE_TYPES,
  DANGER_LEVELS,
  LEADERBOARD_METRICS,
  LEADERBOARD_VIEWS,
  REPORT_SORTS,
  REPORT_STATUSES,
} from "@/lib/domain/enums";
import { DUPLICATE_RADIUS_M } from "@/lib/domain/limits";
import { MAX_QUERY_CHARS } from "./geocoder";
import { HttpError } from "./http";

/**
 * Query strings of the read endpoints, in the shape lib/api/client.ts toQuery()
 * writes them: arrays comma-separated, booleans "true"/"false", numbers as text.
 * Empty values count as absent. Anything else invalid is a 400 `invalid_query`.
 */

/** Largest radius /reports/nearby accepts. The UI asks for DUPLICATE_RADIUS_M (20 m). */
export const MAX_NEARBY_RADIUS_M = 100;

const list = <const T extends readonly [string, ...string[]]>(values: T) =>
  z
    .string()
    .transform((s) => s.split(",").map((v) => v.trim()).filter(Boolean))
    .pipe(z.array(z.enum(values)));

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

const int = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,9}$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));

const num = (min: number, max: number) =>
  z
    .string()
    .regex(/^-?\d+(\.\d+)?$/)
    .transform(Number)
    .pipe(z.number().min(min).max(max));

/** Province and region ids are slugs ("jawa-barat", "kota-bandung"). */
const slug = z.string().regex(/^[a-z0-9-]{1,80}$/);

const lat = num(-90, 90);
const lng = num(-180, 180);

const bbox = z
  .string()
  .transform((s) => s.split(","))
  .pipe(z.tuple([lng, lat, lng, lat]));

const reportFilters = z.object({
  danger: list(DANGER_LEVELS).optional(),
  types: list(DAMAGE_TYPES).optional(),
  status: list(REPORT_STATUSES).optional(),
  age: list(AGE_BUCKETS).optional(),
  regionId: slug.optional(),
  provinceId: slug.optional(),
  openOnly: bool.optional(),
  repairedOnly: bool.optional(),
  sort: z.enum(REPORT_SORTS).optional(),
  limit: int(1, 10_000).optional(),
  bbox: bbox.optional(),
  minUpvotes: int(0, 1_000_000_000).optional(),
});

const nearby = z.object({
  lat,
  lng,
  type: z.enum(DAMAGE_TYPES),
  radius: num(1, MAX_NEARBY_RADIUS_M).default(DUPLICATE_RADIUS_M),
});

const point = z.object({ lat, lng });

/** GET /places: without q the presets, with q a place search, near lat,lng when both are given. */
const placeQuery = z
  .object({ q: z.string().max(MAX_QUERY_CHARS).optional(), lat: lat.optional(), lng: lng.optional() })
  .refine((p) => (p.lat === undefined) === (p.lng === undefined), { path: ["lat"], message: "lat and lng go together" })
  .transform(({ q, lat, lng }) => ({ q, near: lat !== undefined && lng !== undefined ? { lat, lng } : null }));

const leaderboard = z.object({
  metric: z.enum(LEADERBOARD_METRICS),
  view: z.enum(LEADERBOARD_VIEWS).optional(),
  province: slug.optional(),
  minReports: int(0, 1_000_000).optional(),
  search: z.string().max(100).optional(),
});

/** Path segments: a malformed id is answered like an unknown one (404), not with a 400. */
export const isReportId = (id: string) => /^[A-Za-z0-9_-]{1,80}$/.test(id);
export const isSlug = (id: string) => slug.safeParse(id).success;

function parse<S extends z.ZodType>(schema: S, params: URLSearchParams): z.output<S> {
  const raw = Object.fromEntries([...params].filter(([, v]) => v.trim() !== ""));
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const fields = [...new Set(result.error.issues.map((i) => String(i.path[0] ?? "query")))];
  throw new HttpError(400, "invalid_query", `Parameter tidak valid: ${fields.join(", ")}.`);
}

export const parseReportFilters = (params: URLSearchParams): ReportFilters => parse(reportFilters, params);

export const parseNearby = (params: URLSearchParams): { lat: number; lng: number; type: DamageType; radius: number } =>
  parse(nearby, params);

export const parsePoint = (params: URLSearchParams): { lat: number; lng: number } => parse(point, params);

export const parseLeaderboardQuery = (params: URLSearchParams): LeaderboardQuery => parse(leaderboard, params);

export const parsePlaceQuery = (params: URLSearchParams): { q?: string; near: { lat: number; lng: number } | null } => parse(placeQuery, params);
