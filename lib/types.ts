/**
 * Shared types. These are the future API contract between the UI and the
 * real backend: keep them serialisable (ISO date strings, no class instances).
 */

/* ------------------------------------------------------------------
   Enumerations
------------------------------------------------------------------- */
export type DamageType = "pothole" | "longitudinal_crack" | "transverse_crack" | "alligator_crack";
export type Severity = "minor" | "moderate" | "severe";
export type DangerLevel = "low" | "medium" | "high";

/**
 * Lifecycle:
 *   pending_verification -> verified -> in_repair -> repair_claimed -> repaired
 *   branch: repair_claimed -> disputed (citizens say still damaged; counts as open)
 *   branch: 2 citizens say repaired but no agency claimed it -> repair_reported
 *           (counts as open) -> repaired once a moderator approves it
 *
 * `status` on a Report is always DERIVED by resolveRepairStatus() from the base
 * lifecycle status, the official claim and citizen confirmations.
 */
export type ReportStatus =
  | "pending_verification"
  | "verified"
  | "in_repair"
  | "repair_claimed"
  | "disputed"
  | "repair_reported"
  | "repaired";

/** Statuses a report can have before any repair claim or confirmation. */
export type BaseLifecycleStatus = "pending_verification" | "verified" | "in_repair";

export type DurationEstimate = "lt_1w" | "1_4w" | "1_6m" | "gt_6m" | "gt_1y";
export type LanePosition = "left" | "center" | "right" | "full_width";
export type RoadAuthority = "national" | "provincial" | "regency_city" | "unknown";
export type RepairVerdict = "repaired" | "still_damaged" | "unclear";
export type CitizenVerdict = "repaired" | "still_damaged";
export type AgeTier = "fresh" | "aging" | "old" | "critical";
/**
 * Why a new report waits for a moderator (lib/domain/reportHold.ts):
 *   classifier      the photo analysis was unsure
 *   near_duplicate  filed next to an open report of the same type ("Bukan yang sama")
 *   new_device      the device has no verified report yet
 *   region_burst    unusually many reports in its region in the last hour
 *   photo_reused    the photo matches one already sent from another place
 */
export type ReviewReason = "classifier" | "near_duplicate" | "new_device" | "region_burst" | "photo_reused";
export type AgeBucket = "lt30" | "30_89" | "90_179" | "180_364" | "gte365";

/* ------------------------------------------------------------------
   Classification (future ML model output)
------------------------------------------------------------------- */
export type ClassificationContext = "report" | "fix_confirmation";

export type Detection = {
  type: DamageType;
  confidence: number;
  /** Normalised [x, y, w, h], each 0..1 relative to the image. */
  bbox: [number, number, number, number];
};

export type ClassificationResult = {
  is_road: boolean;
  road_confidence: number;
  detections: Detection[];
  severity: Severity;
  danger_level: DangerLevel;
  needs_human_review: boolean;
  rejection_reason?: string;
  /** Only for context = "fix_confirmation". */
  repair_verdict?: RepairVerdict;
};

/* ------------------------------------------------------------------
   Reports
------------------------------------------------------------------- */
export type FixConfirmation = {
  id: string;
  /** Anonymous device id. The real backend should store a salted hash, never expose it. */
  deviceId: string;
  photo_url: string;
  /** What the citizen said. */
  verdict: CitizenVerdict;
  /** What the classifier saw in the after photo. */
  photo_verdict: RepairVerdict;
  /** Unclear photo or citizen/photo mismatch: does not count until reviewed. */
  needs_human_review: boolean;
  created_at: string;
};

export type Report = {
  id: string;
  lat: number;
  lng: number;
  photo_url: string;
  damage_type: DamageType;
  severity: Severity;
  danger_level: DangerLevel;
  status: ReportStatus;
  reported_at: string;
  verified_at?: string;
  repair_started_at?: string;
  official_fix_claimed_at?: string;
  /** A moderator approved a repair that citizens confirmed without an agency claim. */
  repair_verified_at?: string;
  disputed_at?: string;
  fixed_at?: string;
  upvotes: number;
  /** Derived per device by the service layer. */
  upvoted_by_me: boolean;
  /** This device already sent a fix confirmation (derived per device; one per device per report). */
  confirmed_by_me: boolean;
  fix_confirmations: FixConfirmation[];
  duration_estimate: DurationEstimate | null;
  causes_accidents: boolean;
  is_lit: boolean;
  lane_position: LanePosition;
  road_authority: RoadAuthority;
  region_id: string;
  road_name?: string;
  description?: string;
  needs_human_review: boolean;
  /** Why it waits for a moderator; empty or absent when it does not. Reports made before these rules have none. */
  review_reasons?: ReviewReason[];
  before_photo_url: string;
  after_photo_url: string | null;
  /** Repair claim is 14+ days old with no citizen confirmation of the repair. */
  claim_stale: boolean;
  /** Denormalised for display and links. */
  region_name: string;
  province_id: string;
  /** Counted citizen confirmations (first per device, excluding those pending review). */
  repair_progress: RepairProgress;
  /** When the in-app camera took the photo (server time). Absent for reports made before capture proof existed. */
  captured_at?: string;
  /** GPS accuracy (metres) at the shutter. */
  capture_accuracy_m?: number;
};

export type RepairProgress = {
  repaired: number;
  still_damaged: number;
  pending_review: number;
  required: number;
};

export type ReportSort = "newest" | "oldest_open" | "supports" | "danger" | "recently_repaired";

export type ReportFilters = {
  danger?: DangerLevel[];
  types?: DamageType[];
  status?: ReportStatus[];
  age?: AgeBucket[];
  regionId?: string;
  provinceId?: string;
  /** Only reports that still count as open (anything except "repaired"). */
  openOnly?: boolean;
  /** Only confirmed repaired reports. */
  repairedOnly?: boolean;
  sort?: ReportSort;
  limit?: number;
  /** [west, south, east, north] */
  bbox?: [number, number, number, number];
  /** Minimum supports ("paling banyak didukung" filter). */
  minUpvotes?: number;
};

export type ReportList = { items: Report[]; total: number };

export type UpvoteResult = { id: string; upvotes: number; upvoted_by_me: boolean };

export type FixConfirmationPayload = {
  photo: Blob;
  photoName: string;
  verdict: CitizenVerdict;
  /** Where the citizen stands: the capture point of the photo (capture.lat/lng). */
  position: { lat: number; lng: number };
  /** Where and when the in-app camera took the after photo (lib/domain/captureProof.ts). */
  capture: CaptureFix;
};

export type FixConfirmationResult =
  | {
      ok: true;
      report: Report;
      classification: ClassificationResult;
      /** Counted toward the 2-confirmation rule (false when queued for review). */
      counted: boolean;
      message: string;
    }
  | {
      ok: false;
      code: "not_road" | "too_far" | "already_confirmed" | "not_applicable";
      message: string;
      classification?: ClassificationResult;
      distance_m?: number;
    };

export type SubmitReportPayload = {
  photo: Blob;
  photoName: string;
  classification: ClassificationResult;
  lat: number;
  lng: number;
  duration_estimate: DurationEstimate | null;
  causes_accidents: boolean;
  is_lit: boolean;
  road_authority: RoadAuthority;
  lane_position?: LanePosition;
  description?: string;
  /** Where and when the in-app camera took the photo (lib/domain/captureProof.ts). */
  capture: CaptureFix;
  /** The citizen saw the open reports nearby and said this is a different hole ("Bukan yang sama"). */
  not_duplicate?: boolean;
};

/** The GPS fix at the moment the in-app camera took a report photo. */
export type CaptureFix = {
  lat: number;
  lng: number;
  /** GPS accuracy in metres (radius). */
  accuracy: number;
  /** Date.now() at the shutter. Only used to compute an age: the server never trusts the phone's clock. */
  takenAt: number;
};

/* ------------------------------------------------------------------
   Regions & stats
------------------------------------------------------------------- */
export type Province = { id: string; name: string };

export type Region = {
  id: string; // globally unique slug, e.g. "kota-bandung"
  slug: string;
  name: string; // "Kota Bandung"
  kind: "kota" | "kabupaten" | "kota_administrasi";
  province_id: string;
  province_name: string;
  center: { lat: number; lng: number };
};

export type ReportSummary = {
  id: string;
  reported_at: string;
  damage_type: DamageType;
  danger_level: DangerLevel;
  upvotes: number;
  road_name?: string;
};

export type TrendPoint = { date: string; open: number; repaired: number };

export type RegionStats = {
  region_id: string;
  total: number;
  open: number;
  repaired_confirmed: number;
  claimed_unconfirmed: number;
  /** Subset of claimed_unconfirmed: claim older than 14 days with zero repair confirmations. */
  claimed_stale: number;
  disputed: number;
  /** Percent 0..100, citizen-confirmed repairs only. */
  repair_rate: number;
  avg_days_open: number;
  total_supports: number;
  oldest_open_report: ReportSummary | null;
  collective_open_days: number;
  /** Open count now minus open count 30 days ago. */
  change_30d: number;
  trend: TrendPoint[];
};

export type NationalStats = Omit<RegionStats, "region_id" | "oldest_open_report" | "change_30d" | "trend"> & {
  oldest_open_report: (ReportSummary & { region_name: string }) | null;
};

export type LeaderboardMetric = "open_count" | "avg_days_open" | "repair_rate";
export type LeaderboardView = "sorotan" | "teladan";

export type LeaderboardQuery = {
  metric: LeaderboardMetric;
  view?: LeaderboardView;
  province?: string;
  minReports?: number;
  search?: string;
};

export type LeaderboardRow = {
  rank: number | null;
  region: Region;
  stats: RegionStats;
};

export type Leaderboard = {
  metric: LeaderboardMetric;
  view: LeaderboardView;
  min_reports: number;
  ranked: LeaderboardRow[];
  /** Regions below the minimum-report threshold. */
  insufficient: LeaderboardRow[];
};

/* ------------------------------------------------------------------
   Route checker
------------------------------------------------------------------- */
export type VehicleMode = "motor" | "mobil" | "sepeda";

export type LngLat = { lat: number; lng: number };

export type Place = LngLat & { id: string; name: string; city: "Jakarta" | "Bandung" };

/**
 * A place found by name (GET /places?q=), from the geocoder. Unlike a preset
 * Place, `city` is any city or regency name ("" when the geocoder gives none).
 * `detail` says where the place is (street, district, province), to tell
 * places with the same name apart.
 */
export type PlaceSearchResult = LngLat & { id: string; name: string; city: string; detail?: string };

export type RouteEndpoint = LngLat & { label: string };

export type RouteOptions = { vehicle: VehicleMode; night: boolean };

export type RouteHazard = {
  report: Report;
  /** Metres from the route origin, along the route. */
  distance_from_start_m: number;
  /** Metres from the route line. */
  offset_m: number;
  /** Agency claim exists but citizens have not confirmed the repair. */
  claim_unconfirmed: boolean;
  /** Contribution to the route penalty (for transparency). */
  weight: number;
};

export type ComfortLabel = "Mulus" | "Cukup Nyaman" | "Banyak Lubang" | "Waspada";

export type RouteAlternative = {
  id: string;
  name: string;
  /** [lng, lat][] */
  coordinates: [number, number][];
  distance_m: number;
  duration_s: number;
  score: number;
  label: ComfortLabel;
  hazards: RouteHazard[];
  counts: Record<DangerLevel, number>;
  is_smoothest: boolean;
  is_fastest: boolean;
};

export type RouteResult = {
  origin: RouteEndpoint;
  destination: RouteEndpoint;
  options: RouteOptions;
  alternatives: RouteAlternative[];
};

/* ------------------------------------------------------------------
   Staff (agency and moderation staff log in; citizens never do)
------------------------------------------------------------------- */
export type StaffRole = "admin" | "moderator" | "petugas";

/** An authority an agency works for ("unknown" is a citizen's answer, not an agency). */
export type ScopeAuthority = Exclude<RoadAuthority, "unknown">;

/** Where a petugas may act: reports in this region, on roads of this authority. */
export type StaffScope = { region_id: string; road_authority: ScopeAuthority };

export type StaffUser = {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  /** Work area of a petugas; empty for the other roles. */
  scopes: StaffScope[];
  is_active: boolean;
  created_at: string;
  last_login_at?: string;
};

/** A pending invitation. The link itself is only shown once, when it is created. */
export type StaffInvite = {
  id: string;
  email: string;
  role: StaffRole;
  scopes: StaffScope[];
  created_at: string;
  expires_at: string;
  /** Name of the admin who sent it. */
  invited_by?: string;
};

/** A one-time link the admin copies and sends (invitation or password reset). */
export type StaffLink = { url: string; expires_at: string };

export type CreatedInvite = { invite: StaffInvite; link: StaffLink };

/** What an invitation link says before it is accepted. */
export type StaffInviteInfo = { email: string; role: StaffRole; expires_at: string };

export type InvitePayload = { email: string; role: StaffRole; scopes: StaffScope[] };

/** Changes an admin makes to a staff account; omitted fields stay as they are. */
export type StaffUpdatePayload = { name?: string; role?: StaffRole; scopes?: StaffScope[]; is_active?: boolean };

/** Why a moderator hid a report. */
export type HideReason = "spam" | "abuse" | "not_road_damage" | "duplicate" | "private_info" | "other";

export type ReviewQueue = {
  /** Reports no moderator has verified yet, flagged ones first. */
  reports: Report[];
  /** Fix confirmations waiting for a moderator, with their report. */
  fix_confirmations: { report: Report; confirmation: FixConfirmation }[];
  /** Reports citizens confirmed repaired without an agency claim ("repair_reported"): a moderator approves or rejects the repair. */
  repairs: Report[];
};

export type AuditEntry = {
  id: string;
  /** Missing for actions done by a command-line script. */
  actor?: { id: string; name: string; email: string };
  action: string;
  target_type?: string;
  target_id?: string;
  data?: Record<string, unknown>;
  created_at: string;
};

/** Newest first; pass next_before to get the page after this one. */
export type AuditPage = { items: AuditEntry[]; next_before?: string };
