import type {
  FixConfirmation,
  FixConfirmationResult,
  Report,
  ReportFilters,
  ReportList,
  SubmitReportPayload,
  UpvoteResult,
} from "@/lib/types";
import { REQUIRED_CONFIRMATIONS, resolveRepairStatus } from "@/lib/domain/repairStatus";
import { acceptedFixConfirmation, judgeFixConfirmation, refuseFixConfirmation, refuseNotRoad } from "@/lib/domain/fixConfirmation";
import { newReportFields } from "@/lib/domain/newReport";
import { DUPLICATE_MESSAGE, duplicateDecision, reviewReasons } from "@/lib/domain/reportHold";
import { nearbyOpenReports, queryReportList } from "@/lib/domain/reportQuery";
import { nearestRegion } from "@/lib/domain/regions";
import { buildSeed, type MockReport } from "./seed";
import { REGIONS } from "./geo";
import { mockClassify } from "./classifier";

/**
 * In-memory mock database with localStorage persistence for this browser's
 * mutations (new reports, supports, confirmations, dev claims). Only used by
 * /lib/api. The real backend replaces all of this.
 */

const STORAGE_KEY = "awaslubang:mock:v1";

type Persisted = { touched: Record<string, MockReport>; created: MockReport[] };

let db: Map<string, MockReport> | null = null;
let persisted: Persisted = { touched: {}, created: [] };

const isBrowser = () => typeof window !== "undefined";

function load(): Map<string, MockReport> {
  if (db) return db;
  db = new Map(buildSeed().map((r) => [r.id, r]));
  if (isBrowser()) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) persisted = JSON.parse(raw) as Persisted;
    } catch {
      persisted = { touched: {}, created: [] };
    }
    for (const r of persisted.created) db.set(r.id, r);
    for (const [id, r] of Object.entries(persisted.touched)) if (db.has(id)) db.set(id, r);
  }
  return db;
}

function save(r: MockReport, created = false) {
  load().set(r.id, r);
  if (!isBrowser()) return;
  if (created) persisted.created = [...persisted.created.filter((c) => c.id !== r.id), r];
  else if (persisted.created.some((c) => c.id === r.id)) persisted.created = persisted.created.map((c) => (c.id === r.id ? r : c));
  else persisted.touched[r.id] = r;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
  } catch {
    // Quota exceeded (large photos): keep in memory for this session only.
  }
}

/** Dev helper: wipe this browser's mock mutations. */
export function resetMockStore() {
  if (isBrowser()) window.localStorage.removeItem(STORAGE_KEY);
  persisted = { touched: {}, created: [] };
  db = null;
}

/* ------------------------------------------------------------------
   Derivation: MockReport -> Report (the API contract)
------------------------------------------------------------------- */
const REGION_BY_ID = new Map(REGIONS.map((r) => [r.id, r]));

export function toReport(m: MockReport, deviceId: string, now = Date.now()): Report {
  const res = resolveRepairStatus(
    {
      base_status: m.base_status,
      official_fix_claimed_at: m.official_fix_claimed_at,
      repair_verified_at: m.repair_verified_at,
      fix_confirmations: m.fix_confirmations,
    },
    now,
  );
  const { base_status: _b, base_upvotes, upvoters, reported_by: _by, ...rest } = m;
  const region = REGION_BY_ID.get(m.region_id);
  return {
    ...rest,
    region_name: region?.name ?? m.region_id,
    province_id: region?.province_id ?? "",
    // Seed flags all came from the classifier (as the database migration 0006 records them).
    review_reasons: m.review_reasons ?? (m.needs_human_review ? ["classifier"] : []),
    repair_progress: {
      repaired: res.repaired_count,
      still_damaged: res.still_damaged_count,
      pending_review: res.pending_review_count,
      required: REQUIRED_CONFIRMATIONS,
    },
    status: res.status,
    fixed_at: res.fixed_at,
    disputed_at: res.disputed_at,
    after_photo_url: res.after_photo_url,
    claim_stale: res.claim_stale,
    upvotes: base_upvotes + upvoters.length,
    upvoted_by_me: upvoters.includes(deviceId),
    confirmed_by_me: m.fix_confirmations.some((c) => c.deviceId === deviceId),
  };
}

export function allReports(deviceId: string): Report[] {
  const now = Date.now();
  return [...load().values()].map((m) => toReport(m, deviceId, now));
}

/** Filters, sort and limit are the shared rules in lib/domain/reportQuery.ts (the server uses the same). */
export function queryReports(filters: ReportFilters, deviceId: string): ReportList {
  return queryReportList(allReports(deviceId), filters);
}

export function getReport(id: string, deviceId: string): Report | null {
  const m = load().get(id);
  return m ? toReport(m, deviceId) : null;
}

/* ------------------------------------------------------------------
   Mutations
------------------------------------------------------------------- */
export function toggleUpvote(id: string, deviceId: string): UpvoteResult {
  const m = load().get(id);
  if (!m) throw new Error("not_found");
  const has = m.upvoters.includes(deviceId);
  const next: MockReport = { ...m, upvoters: has ? m.upvoters.filter((d) => d !== deviceId) : [...m.upvoters, deviceId] };
  save(next);
  return { id, upvotes: next.base_upvotes + next.upvoters.length, upvoted_by_me: !has };
}

/** Dev-only: simulate an agency marking the report as fixed. */
export function claimOfficialFix(id: string, deviceId: string): Report {
  const m = load().get(id);
  if (!m) throw new Error("not_found");
  const current = toReport(m, deviceId);
  if (current.status === "repaired") return current;
  const next: MockReport = { ...m, official_fix_claimed_at: new Date().toISOString() };
  save(next);
  return toReport(next, deviceId);
}

export function submitFixConfirmation(
  id: string,
  deviceId: string,
  input: { photoUrl: string; photoName: string; verdict: FixConfirmation["verdict"]; position: { lat: number; lng: number } },
): FixConfirmationResult {
  const m = load().get(id);
  if (!m) throw new Error("not_found");

  // The rules and messages are shared with the server (lib/domain/fixConfirmation.ts).
  const refused = refuseFixConfirmation(toReport(m, deviceId), input.position);
  if (refused) return refused;

  const classification = mockClassify(input.photoName, "fix_confirmation");
  const notRoad = refuseNotRoad(classification);
  if (notRoad) return notRoad;

  const judged = judgeFixConfirmation(classification, input.verdict);
  const entry: FixConfirmation = {
    id: `fc-${Date.now().toString(36)}`,
    deviceId,
    photo_url: input.photoUrl,
    verdict: input.verdict,
    ...judged,
    created_at: new Date().toISOString(),
  };
  const next: MockReport = { ...m, fix_confirmations: [...m.fix_confirmations, entry] };
  save(next, persisted.created.some((c) => c.id === id));
  return acceptedFixConfirmation(toReport(next, deviceId), classification, judged);
}

/* ------------------------------------------------------------------
   New reports
------------------------------------------------------------------- */
export function nearestRegionId(lat: number, lng: number): string {
  return (nearestRegion(REGIONS, lat, lng) ?? REGIONS[0]!).id;
}

export function findDuplicates(lat: number, lng: number, type: Report["damage_type"], deviceId: string): Report[] {
  return nearbyOpenReports(allReports(deviceId), lat, lng, type);
}

/** Thrown by createReport() for an unconfirmed duplicate; lib/api/submit.ts turns it into the server's 409. */
export class MockDuplicateError extends Error {
  readonly code = "duplicate";
  constructor() {
    super(DUPLICATE_MESSAGE);
  }
}

export function createReport(payload: Omit<SubmitReportPayload, "photo"> & { photoUrl: string }, deviceId: string, now = Date.now()): Report {
  // Type, severity, danger and defaults: the same rules as the server (lib/domain/newReport.ts).
  const type = newReportFields(payload, payload.classification).damage_type;
  const regionId = nearestRegionId(payload.lat, payload.lng);
  // Hold rules as on the server (lib/domain/reportHold.ts). The mock cannot fingerprint photos.
  const duplicate = duplicateDecision(findDuplicates(payload.lat, payload.lng, type, deviceId).length, payload.not_duplicate ?? false);
  if (duplicate === "refuse") throw new MockDuplicateError();
  const mine = [...load().values()];
  const reasons = reviewReasons({
    classifierUnsure: payload.classification.needs_human_review,
    nearDuplicate: duplicate === "hold",
    deviceHasVerifiedReport: mine.some((r) => r.reported_by === deviceId && r.verified_at),
    regionReportsLastHour: mine.filter((r) => r.region_id === regionId && Date.parse(r.reported_at) > now - 3_600_000).length,
    photoReused: false,
  });
  const f = newReportFields(payload, payload.classification, reasons);
  const id = `AL-${Date.now().toString(36).toUpperCase()}`;
  const m: MockReport = {
    id,
    lat: f.lat,
    lng: f.lng,
    photo_url: payload.photoUrl,
    before_photo_url: payload.photoUrl,
    damage_type: f.damage_type,
    severity: f.severity,
    danger_level: f.danger_level,
    base_status: "pending_verification",
    reported_at: new Date(now).toISOString(),
    base_upvotes: 0,
    upvoters: [deviceId], // the reporter counts as the first "saya juga kena"
    reported_by: deviceId,
    fix_confirmations: [],
    duration_estimate: f.duration_estimate,
    causes_accidents: f.causes_accidents,
    is_lit: f.is_lit,
    lane_position: f.lane_position,
    road_authority: f.road_authority,
    region_id: regionId,
    description: f.description,
    needs_human_review: f.needs_human_review,
    review_reasons: f.review_reasons,
    captured_at: new Date(Math.min(payload.capture.takenAt, Date.now())).toISOString(),
    capture_accuracy_m: Math.round(payload.capture.accuracy),
  };
  save(m, true);
  return toReport(m, deviceId);
}
