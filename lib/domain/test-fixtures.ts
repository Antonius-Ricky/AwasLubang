import type { Region, Report } from "@/lib/types";

/** Test fixtures for the shared rules (used by *.test.ts only). */

export const TEST_NOW = Date.parse("2026-12-01T00:00:00.000Z");
export const DAY_MS = 86_400_000;

export const daysAgo = (days: number) => new Date(TEST_NOW - days * DAY_MS).toISOString();

export function testReport(id: string, o: Partial<Report> = {}): Report {
  return {
    id,
    lat: -6.2,
    lng: 106.8,
    photo_url: "/mock/test.svg",
    before_photo_url: "/mock/test.svg",
    damage_type: "pothole",
    severity: "moderate",
    danger_level: "medium",
    status: "verified",
    reported_at: daysAgo(10),
    verified_at: daysAgo(9),
    upvotes: 0,
    upvoted_by_me: false,
    confirmed_by_me: false,
    fix_confirmations: [],
    duration_estimate: null,
    causes_accidents: false,
    is_lit: true,
    lane_position: "left",
    road_authority: "unknown",
    region_id: "kota-a",
    needs_human_review: false,
    after_photo_url: null,
    claim_stale: false,
    region_name: "Kota A",
    province_id: "prov-a",
    repair_progress: { repaired: 0, still_damaged: 0, pending_review: 0, required: 2 },
    ...o,
  };
}

export function testRegion(id: string, name: string, provinceId = "prov-a"): Region {
  return {
    id,
    slug: id,
    name,
    kind: "kota",
    province_id: provinceId,
    province_name: provinceId,
    center: { lat: -6.2, lng: 106.8 },
  };
}

/** Deterministic shuffle (so a failing order test fails the same way every run). */
export function shuffled<T>(items: readonly T[], seed = 7): T[] {
  const out = [...items];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
