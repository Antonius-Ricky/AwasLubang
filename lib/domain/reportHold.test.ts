import { describe, expect, it } from "vitest";
import type { ClassificationResult } from "@/lib/types";
import { allReports, createReport, MockDuplicateError } from "@/lib/mock/store";
import { REGION_BURST_REPORTS_PER_HOUR } from "./limits";
import { bitCount, duplicateDecision, isDistinctive, reviewReasons, samePhoto, type HoldFacts } from "./reportHold";

const calm: HoldFacts = { classifierUnsure: false, nearDuplicate: false, deviceHasVerifiedReport: true, regionReportsLastHour: 0, photoReused: false };

describe("duplicateDecision", () => {
  it("refuses a report next to an open one unless the citizen said it is another hole, and then holds it", () => {
    expect(duplicateDecision(0, false)).toBe("new");
    expect(duplicateDecision(2, false)).toBe("refuse");
    expect(duplicateDecision(2, true)).toBe("hold");
  });
});

describe("reviewReasons", () => {
  it("holds nothing from a device with a verified history in a quiet region", () => {
    expect(reviewReasons(calm)).toEqual([]);
  });

  it("names every reason that applies", () => {
    expect(reviewReasons({ ...calm, deviceHasVerifiedReport: false })).toEqual(["new_device"]);
    expect(reviewReasons({ ...calm, regionReportsLastHour: REGION_BURST_REPORTS_PER_HOUR - 1 })).toEqual([]);
    expect(reviewReasons({ ...calm, regionReportsLastHour: REGION_BURST_REPORTS_PER_HOUR })).toEqual(["region_burst"]);
    expect(
      reviewReasons({ classifierUnsure: true, nearDuplicate: true, deviceHasVerifiedReport: false, regionReportsLastHour: 99, photoReused: true }),
    ).toEqual(["classifier", "near_duplicate", "new_device", "region_burst", "photo_reused"]);
  });
});

describe("photo fingerprints", () => {
  const detailed = 0x5a3c_9f01_77e2_c4b8n;
  it("counts the bits of a 64-bit value, negative ones too", () => {
    expect(bitCount(0n)).toBe(0);
    expect(bitCount(-1n)).toBe(64);
    expect(bitCount(BigInt.asIntN(64, detailed))).toBe(bitCount(detailed));
  });

  it("matches within a few bits, and never a flat photo's fingerprint", () => {
    expect(samePhoto(detailed, detailed ^ 0b1011n)).toBe(true);
    expect(samePhoto(detailed, detailed ^ 0b11111n)).toBe(false);
    expect(isDistinctive(0n)).toBe(false);
    expect(samePhoto(0n, 1n)).toBe(false);
  });
});

describe("the mock store files new reports with the same rules", () => {
  const classified = (needs_human_review = false): ClassificationResult => ({
    is_road: true,
    road_confidence: 0.9,
    detections: [{ type: "pothole", confidence: 0.86, bbox: [0.3, 0.4, 0.3, 0.2] }],
    severity: "moderate",
    danger_level: "medium",
    needs_human_review,
  });
  const payload = (at: { lat: number; lng: number }, o: { not_duplicate?: boolean } = {}) => ({
    lat: at.lat,
    lng: at.lng,
    duration_estimate: null,
    causes_accidents: false,
    is_lit: true,
    road_authority: "unknown" as const,
    photoName: "x.jpg",
    photoUrl: "/mock/x.svg",
    classification: classified(),
    capture: { ...at, accuracy: 8, takenAt: Date.now() },
    ...o,
  });

  it("refuses a report on top of an open pothole report, and holds it when the citizen says it is another hole", () => {
    const open = allReports("device-hold-test").find((r) => r.damage_type === "pothole" && r.status !== "repaired")!;
    expect(() => createReport(payload(open), "device-hold-test")).toThrow(MockDuplicateError);
    const held = createReport(payload(open, { not_duplicate: true }), "device-hold-test");
    expect(held).toMatchObject({ needs_human_review: true, status: "pending_verification" });
    expect(held.review_reasons).toEqual(["near_duplicate", "new_device"]);
  });

  it("holds a first report from a new device in an empty spot", () => {
    const report = createReport(payload({ lat: -8.65, lng: 115.2 }), "device-hold-test-2");
    expect(report.review_reasons).toEqual(["new_device"]);
  });
});
