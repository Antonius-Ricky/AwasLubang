import { describe, expect, it } from "vitest";
import type { ClassificationResult, Detection } from "@/lib/types";
import { createReport } from "@/lib/mock/store";
import { newReportFields, verifiedDanger, type NewReportInput } from "./newReport";

const pothole: Detection = { type: "pothole", confidence: 0.86, bbox: [0.3, 0.4, 0.3, 0.2] };
const crack: Detection = { type: "longitudinal_crack", confidence: 0.78, bbox: [0.1, 0.45, 0.6, 0.08] };

const classified = (detections: Detection[], needs_human_review = false): ClassificationResult => ({
  is_road: true,
  road_confidence: 0.93,
  detections,
  severity: "minor",
  danger_level: "low",
  needs_human_review,
});

const input = (o: Partial<NewReportInput> = {}): NewReportInput => ({
  lat: -6.9080812345,
  lng: 107.6105098765,
  duration_estimate: null,
  causes_accidents: false,
  is_lit: true,
  road_authority: "regency_city",
  ...o,
});

describe("newReportFields", () => {
  it("names the damage after the first detection and derives severity and danger from the photo", () => {
    const f = newReportFields(input(), classified([pothole, crack]));
    expect(f).toMatchObject({ damage_type: "pothole", severity: "moderate", danger_level: "medium" });
  });

  it("ignores the reporter's accident and lighting answers until the report is verified", () => {
    expect(newReportFields(input({ causes_accidents: true }), classified([pothole])).danger_level).toBe("medium");
    expect(newReportFields(input({ is_lit: false }), classified([pothole])).danger_level).toBe("medium");
  });

  it("once verified, raises the danger for accidents, and for an unlit pothole (not an unlit crack)", () => {
    expect(verifiedDanger([pothole], input({ causes_accidents: true }))).toBe("high");
    expect(verifiedDanger([pothole], input({ is_lit: false }))).toBe("high");
    expect(verifiedDanger([crack], input({ is_lit: false }))).toBe("low");
    expect(verifiedDanger([pothole], input())).toBe("medium");
  });

  it("files a photo without detections as a minor pothole", () => {
    expect(newReportFields(input(), classified([]))).toMatchObject({ damage_type: "pothole", severity: "minor", danger_level: "low" });
  });

  it("rounds the position, trims the description and fills in the defaults", () => {
    const f = newReportFields(input({ description: "  Lubang dalam di lajur kiri  " }), classified([pothole], true));
    expect(f).toMatchObject({ lat: -6.908081, lng: 107.61051, lane_position: "left", description: "Lubang dalam di lajur kiri", needs_human_review: true });
    expect(newReportFields(input({ description: "   ", lane_position: "center" }), classified([pothole]))).toMatchObject({
      description: undefined,
      lane_position: "center",
    });
  });

  it("is what the mock store files as a new report", () => {
    const payload = { ...input({ causes_accidents: true, description: " retak " }), photoName: "x.jpg", photoUrl: "/mock/x.svg", classification: classified([crack]), capture: { lat: -6.90808, lng: 107.6105, accuracy: 8, takenAt: Date.now() } };
    const report = createReport(payload, "device-new-report-test");
    const f = newReportFields(payload, payload.classification);
    expect(report).toMatchObject({
      lat: f.lat,
      lng: f.lng,
      damage_type: f.damage_type,
      severity: f.severity,
      danger_level: f.danger_level,
      causes_accidents: true,
      lane_position: "left",
      description: "retak",
      status: "pending_verification",
      upvotes: 1,
      upvoted_by_me: true,
    });
  });
});
