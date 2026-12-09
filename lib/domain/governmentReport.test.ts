import { describe, expect, it } from "vitest";
import type { Report } from "@/lib/types";
import { detectDamageClusters, GOVERNMENT_REPORT_THRESHOLD } from "./governmentReport";

function makeReport(index: number, overrides: Partial<Report> = {}): Report {
  const now = Date.parse("2026-12-09T00:00:00.000Z");
  return {
    id: `AL-${index}`,
    lat: -6.2 + index * 0.0003,
    lng: 106.8,
    photo_url: "/mock/pothole-1.svg",
    damage_type: "pothole",
    severity: index < 3 ? "severe" : "minor",
    danger_level: index < 2 ? "high" : "medium",
    status: "verified",
    reported_at: new Date(now - index * 60_000).toISOString(),
    upvotes: 0,
    upvoted_by_me: false,
    confirmed_by_me: false,
    fix_confirmations: [],
    duration_estimate: null,
    causes_accidents: false,
    is_lit: true,
    lane_position: "center",
    road_authority: "unknown",
    region_id: "kota-jakarta-pusat",
    road_name: "Jl. Contoh",
    description: undefined,
    needs_human_review: false,
    before_photo_url: "/mock/pothole-1.svg",
    after_photo_url: null,
    claim_stale: false,
    region_name: "Kota Jakarta Pusat",
    province_id: "dki-jakarta",
    repair_progress: { repaired: 0, still_damaged: 0, pending_review: 0, required: 2 },
    ...overrides,
  };
}

describe("government report density detection", () => {
  it("detects a recent cluster that satisfies every threshold", () => {
    const reports = Array.from({ length: 5 }, (_, index) => makeReport(index));
    const clusters = detectDamageClusters(reports, Date.parse("2026-12-09T00:00:00.000Z"));
    expect(clusters).toHaveLength(1);
    expect(clusters[0]?.reports).toHaveLength(GOVERNMENT_REPORT_THRESHOLD.minimumReports);
    expect(clusters[0]?.highDangerCount).toBe(2);
    expect(clusters[0]?.distinctSites).toBe(5);
  });

  it("does not alert when there are fewer than two high-danger reports", () => {
    const reports = Array.from({ length: 5 }, (_, index) => makeReport(index, { danger_level: index === 0 ? "high" : "medium" }));
    expect(detectDamageClusters(reports, Date.parse("2026-12-09T00:00:00.000Z"))).toHaveLength(0);
  });

  it("ignores repaired, old, and manually flagged reports", () => {
    const now = Date.parse("2026-12-09T00:00:00.000Z");
    const reports = Array.from({ length: 5 }, (_, index) => makeReport(index, {
      status: index === 0 ? "repaired" : "verified",
      reported_at: index === 1 ? "2026-10-01T00:00:00.000Z" : new Date(now - index * 60_000).toISOString(),
      needs_human_review: index === 2,
    }));
    expect(detectDamageClusters(reports, now)).toHaveLength(0);
  });
});
