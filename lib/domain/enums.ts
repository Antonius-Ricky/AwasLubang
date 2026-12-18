import type {
  AgeBucket,
  BaseLifecycleStatus,
  CitizenVerdict,
  ClassificationContext,
  DamageType,
  DangerLevel,
  DurationEstimate,
  HideReason,
  LanePosition,
  LeaderboardMetric,
  LeaderboardView,
  Region,
  RepairVerdict,
  ReportSort,
  ReportStatus,
  ReviewReason,
  RoadAuthority,
  ScopeAuthority,
  Severity,
  StaffRole,
  VehicleMode,
} from "@/lib/types";

/**
 * Runtime lists of the string unions in lib/types.ts, for request validation
 * and database constraints. `satisfies` rejects values that are not in the
 * type; the Expect<...> checks at the bottom reject a list that misses one.
 * So a change to lib/types.ts that is not mirrored here fails `tsc`.
 */

export const DAMAGE_TYPES = ["pothole", "longitudinal_crack", "transverse_crack", "alligator_crack"] as const satisfies readonly DamageType[];
export const SEVERITIES = ["minor", "moderate", "severe"] as const satisfies readonly Severity[];
export const DANGER_LEVELS = ["low", "medium", "high"] as const satisfies readonly DangerLevel[];
export const REPORT_STATUSES = [
  "pending_verification",
  "verified",
  "in_repair",
  "repair_claimed",
  "disputed",
  "repair_reported",
  "repaired",
] as const satisfies readonly ReportStatus[];
export const REVIEW_REASONS = ["classifier", "near_duplicate", "new_device", "region_burst", "photo_reused"] as const satisfies readonly ReviewReason[];
export const BASE_LIFECYCLE_STATUSES = ["pending_verification", "verified", "in_repair"] as const satisfies readonly BaseLifecycleStatus[];
export const DURATION_ESTIMATES = ["lt_1w", "1_4w", "1_6m", "gt_6m", "gt_1y"] as const satisfies readonly DurationEstimate[];
export const LANE_POSITIONS = ["left", "center", "right", "full_width"] as const satisfies readonly LanePosition[];
export const ROAD_AUTHORITIES = ["national", "provincial", "regency_city", "unknown"] as const satisfies readonly RoadAuthority[];
export const REPAIR_VERDICTS = ["repaired", "still_damaged", "unclear"] as const satisfies readonly RepairVerdict[];
export const CITIZEN_VERDICTS = ["repaired", "still_damaged"] as const satisfies readonly CitizenVerdict[];
export const AGE_BUCKETS = ["lt30", "30_89", "90_179", "180_364", "gte365"] as const satisfies readonly AgeBucket[];
export const REPORT_SORTS = ["newest", "oldest_open", "supports", "danger", "recently_repaired"] as const satisfies readonly ReportSort[];
export const REGION_KINDS = ["kota", "kabupaten", "kota_administrasi"] as const satisfies readonly Region["kind"][];
export const LEADERBOARD_METRICS = ["open_count", "avg_days_open", "repair_rate"] as const satisfies readonly LeaderboardMetric[];
export const LEADERBOARD_VIEWS = ["sorotan", "teladan"] as const satisfies readonly LeaderboardView[];
export const VEHICLE_MODES = ["motor", "mobil", "sepeda"] as const satisfies readonly VehicleMode[];
export const CLASSIFICATION_CONTEXTS = ["report", "fix_confirmation"] as const satisfies readonly ClassificationContext[];
export const STAFF_ROLES = ["admin", "moderator", "petugas"] as const satisfies readonly StaffRole[];
/** Authorities a petugas scope can name ("unknown" is a citizen's answer, not an agency). */
export const SCOPE_AUTHORITIES = ["national", "provincial", "regency_city"] as const satisfies readonly ScopeAuthority[];
export const HIDE_REASONS = ["spam", "abuse", "not_road_damage", "duplicate", "private_info", "other"] as const satisfies readonly HideReason[];

/* Completeness checks (type-level only, no runtime cost). */
type IsComplete<T extends string, L extends readonly string[]> = [Exclude<T, L[number]>] extends [never] ? true : false;
type Expect<T extends true> = T;
export type EnumListsAreComplete = [
  Expect<IsComplete<DamageType, typeof DAMAGE_TYPES>>,
  Expect<IsComplete<Severity, typeof SEVERITIES>>,
  Expect<IsComplete<DangerLevel, typeof DANGER_LEVELS>>,
  Expect<IsComplete<ReportStatus, typeof REPORT_STATUSES>>,
  Expect<IsComplete<BaseLifecycleStatus, typeof BASE_LIFECYCLE_STATUSES>>,
  Expect<IsComplete<ReviewReason, typeof REVIEW_REASONS>>,
  Expect<IsComplete<DurationEstimate, typeof DURATION_ESTIMATES>>,
  Expect<IsComplete<LanePosition, typeof LANE_POSITIONS>>,
  Expect<IsComplete<RoadAuthority, typeof ROAD_AUTHORITIES>>,
  Expect<IsComplete<RepairVerdict, typeof REPAIR_VERDICTS>>,
  Expect<IsComplete<CitizenVerdict, typeof CITIZEN_VERDICTS>>,
  Expect<IsComplete<AgeBucket, typeof AGE_BUCKETS>>,
  Expect<IsComplete<ReportSort, typeof REPORT_SORTS>>,
  Expect<IsComplete<Region["kind"], typeof REGION_KINDS>>,
  Expect<IsComplete<LeaderboardMetric, typeof LEADERBOARD_METRICS>>,
  Expect<IsComplete<LeaderboardView, typeof LEADERBOARD_VIEWS>>,
  Expect<IsComplete<VehicleMode, typeof VEHICLE_MODES>>,
  Expect<IsComplete<ClassificationContext, typeof CLASSIFICATION_CONTEXTS>>,
  Expect<IsComplete<StaffRole, typeof STAFF_ROLES>>,
  Expect<IsComplete<ScopeAuthority, typeof SCOPE_AUTHORITIES>>,
  Expect<IsComplete<HideReason, typeof HIDE_REASONS>>,
];
