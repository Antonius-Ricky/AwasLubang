import { distance, point } from "@turf/turf";
import type {
  ClassificationResult,
  FixConfirmation,
  FixConfirmationResult,
  Report,
  ReportFilters,
  ReportList,
  SubmitReportPayload,
  UpvoteResult,
} from "@/lib/types";
import { REQUIRED_CONFIRMATIONS, resolveRepairStatus } from "@/lib/domain/repairStatus";
import { deriveSeverityAndDanger } from "@/lib/domain/classification";
import { FIX_CONFIRM_RADIUS_M } from "@/lib/domain/limits";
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
    { base_status: m.base_status, official_fix_claimed_at: m.official_fix_claimed_at, fix_confirmations: m.fix_confirmations },
    now,
  );
  const { base_status: _b, base_upvotes, upvoters, ...rest } = m;
  const region = REGION_BY_ID.get(m.region_id);
  return {
    ...rest,
    region_name: region?.name ?? m.region_id,
    province_id: region?.province_id ?? "",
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
  const report = toReport(m, deviceId);

  if (report.status === "repaired") {
    return { ok: false, code: "not_applicable", message: "Laporan ini sudah dikonfirmasi diperbaiki oleh warga." };
  }
  if (m.fix_confirmations.some((c) => c.deviceId === deviceId)) {
    return {
      ok: false,
      code: "already_confirmed",
      message: "Kamu sudah mengirim konfirmasi untuk laporan ini. Satu perangkat, satu konfirmasi. Terima kasih sudah peduli.",
    };
  }

  // Server-side re-check of the location (the UI checks first, but never trust the client).
  const distance_m = Math.round(distance(point([m.lng, m.lat]), point([input.position.lng, input.position.lat]), { units: "meters" }));
  if (distance_m > FIX_CONFIRM_RADIUS_M) {
    return {
      ok: false,
      code: "too_far",
      distance_m,
      message: `Kamu berada sekitar ${distance_m} m dari titik laporan. Konfirmasi hanya bisa dikirim dalam radius ${FIX_CONFIRM_RADIUS_M} m.`,
    };
  }

  const classification = mockClassify(input.photoName, "fix_confirmation");
  if (!classification.is_road) {
    return { ok: false, code: "not_road", classification, message: classification.rejection_reason ?? "Foto ini tidak terdeteksi sebagai jalan" };
  }

  const photo_verdict = classification.repair_verdict ?? "unclear";
  const needs_human_review = classification.needs_human_review || photo_verdict !== input.verdict;
  const entry: FixConfirmation = {
    id: `fc-${Date.now().toString(36)}`,
    deviceId,
    photo_url: input.photoUrl,
    verdict: input.verdict,
    photo_verdict,
    needs_human_review,
    created_at: new Date().toISOString(),
  };
  const next: MockReport = { ...m, fix_confirmations: [...m.fix_confirmations, entry] };
  save(next, persisted.created.some((c) => c.id === id));
  const updated = toReport(next, deviceId);

  let message: string;
  if (needs_human_review) {
    message =
      photo_verdict === "unclear"
        ? "Konfirmasi diterima, tapi fotonya belum jelas. Kami tinjau manual dulu sebelum dihitung."
        : "Konfirmasi diterima, tapi pilihanmu dan isi foto tidak cocok. Kami tinjau manual dulu sebelum dihitung.";
  } else if (updated.status === "repaired") {
    message = "Terima kasih. Dua warga sudah mengonfirmasi: laporan ini resmi dihitung diperbaiki.";
  } else if (updated.status === "disputed") {
    message = "Terima kasih. Dua warga menyatakan masih rusak: klaim perbaikan kini disengketakan.";
  } else {
    message = "Terima kasih, konfirmasimu tercatat. Butuh satu warga lain untuk mengubah status.";
  }
  return { ok: true, report: updated, classification, counted: !needs_human_review, message };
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

export function createReport(payload: Omit<SubmitReportPayload, "photo"> & { photoUrl: string }, deviceId: string): Report {
  const c: ClassificationResult = payload.classification;
  const primary = c.detections[0]?.type ?? "pothole";
  const { severity, danger_level } = deriveSeverityAndDanger(c.detections, {
    causesAccidents: payload.causes_accidents,
    isUnlit: !payload.is_lit,
  });
  const id = `AL-${Date.now().toString(36).toUpperCase()}`;
  const m: MockReport = {
    id,
    lat: +payload.lat.toFixed(6),
    lng: +payload.lng.toFixed(6),
    photo_url: payload.photoUrl,
    before_photo_url: payload.photoUrl,
    damage_type: primary,
    severity,
    danger_level,
    base_status: "pending_verification",
    reported_at: new Date().toISOString(),
    base_upvotes: 0,
    upvoters: [deviceId], // the reporter counts as the first "saya juga kena"
    fix_confirmations: [],
    duration_estimate: payload.duration_estimate,
    causes_accidents: payload.causes_accidents,
    is_lit: payload.is_lit,
    lane_position: payload.lane_position ?? "left",
    road_authority: payload.road_authority,
    region_id: nearestRegionId(payload.lat, payload.lng),
    description: payload.description?.trim() || undefined,
    needs_human_review: c.needs_human_review,
  };
  save(m, true);
  return toReport(m, deviceId);
}
