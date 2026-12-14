import { describe, expect, it } from "vitest";
import type { ClassificationResult } from "@/lib/types";
import {
  acceptedFixConfirmation,
  distanceToReportM,
  judgeFixConfirmation,
  refuseFixConfirmation,
  refuseNotRoad,
} from "./fixConfirmation";
import { FIX_CONFIRM_RADIUS_M } from "./limits";
import { testReport } from "./test-fixtures";

/** Metres to degrees of latitude on turf's sphere (radius 6371008.8 m). */
const north = (m: number) => m / 111_195.08;
const report = testReport("r1", { lat: -6.2, lng: 106.8 });
const at = (m: number) => ({ lat: report.lat + north(m), lng: report.lng });

const classified = (o: Partial<ClassificationResult> = {}): ClassificationResult => ({
  is_road: true,
  road_confidence: 0.9,
  detections: [],
  severity: "minor",
  danger_level: "low",
  needs_human_review: false,
  repair_verdict: "repaired",
  ...o,
});

describe("refuseFixConfirmation", () => {
  it("lets a first confirmation from within the radius through", () => {
    expect(distanceToReportM(report, at(6))).toBe(6);
    expect(refuseFixConfirmation(report, at(6))).toBeNull();
    expect(refuseFixConfirmation(report, at(FIX_CONFIRM_RADIUS_M))).toBeNull();
  });

  it("refuses a report that is already repaired, before anything else", () => {
    const r = refuseFixConfirmation({ ...report, status: "repaired", confirmed_by_me: true }, at(500));
    expect(r).toEqual({ ok: false, code: "not_applicable", message: "Laporan ini sudah dikonfirmasi diperbaiki oleh warga." });
  });

  it("refuses a second confirmation from the same device, also from far away", () => {
    expect(refuseFixConfirmation({ ...report, confirmed_by_me: true }, at(500))?.code).toBe("already_confirmed");
  });

  it("refuses from farther than the radius, saying how far", () => {
    const r = refuseFixConfirmation(report, at(120));
    expect(r).toEqual({
      ok: false,
      code: "too_far",
      distance_m: 120,
      message: `Kamu berada sekitar 120 m dari titik laporan. Konfirmasi hanya bisa dikirim dalam radius ${FIX_CONFIRM_RADIUS_M} m.`,
    });
    expect(refuseFixConfirmation(report, at(FIX_CONFIRM_RADIUS_M + 1))?.code).toBe("too_far");
  });
});

describe("refuseNotRoad", () => {
  it("refuses a photo that is not a road, with the classifier's reason or the default", () => {
    const own = classified({ is_road: false, rejection_reason: "Ini foto makanan" });
    expect(refuseNotRoad(own)).toEqual({ ok: false, code: "not_road", classification: own, message: "Ini foto makanan" });
    expect(refuseNotRoad(classified({ is_road: false }))?.message).toBe("Foto ini tidak terdeteksi sebagai jalan");
    expect(refuseNotRoad(classified())).toBeNull();
  });
});

describe("judgeFixConfirmation", () => {
  it("counts a confirmation the photo agrees with", () => {
    expect(judgeFixConfirmation(classified(), "repaired")).toEqual({ photo_verdict: "repaired", needs_human_review: false });
    expect(judgeFixConfirmation(classified({ repair_verdict: "still_damaged" }), "still_damaged").needs_human_review).toBe(false);
  });

  it("holds for review when the photo is unclear, disagrees, or the classifier is unsure", () => {
    expect(judgeFixConfirmation(classified({ repair_verdict: "unclear" }), "repaired")).toEqual({ photo_verdict: "unclear", needs_human_review: true });
    expect(judgeFixConfirmation(classified({ repair_verdict: undefined }), "repaired").photo_verdict).toBe("unclear");
    expect(judgeFixConfirmation(classified({ repair_verdict: "still_damaged" }), "repaired").needs_human_review).toBe(true);
    expect(judgeFixConfirmation(classified({ needs_human_review: true }), "repaired").needs_human_review).toBe(true);
  });
});

describe("acceptedFixConfirmation", () => {
  const counted = { photo_verdict: "repaired", needs_human_review: false } as const;

  it("tells the citizen what their confirmation changed", () => {
    const c = classified();
    expect(acceptedFixConfirmation(report, c, counted)).toEqual({
      ok: true,
      report,
      classification: c,
      counted: true,
      message: "Terima kasih, konfirmasimu tercatat. Butuh satu warga lain untuk mengubah status.",
    });
    expect(acceptedFixConfirmation({ ...report, status: "repaired" }, c, counted).message).toBe(
      "Terima kasih. Dua warga sudah mengonfirmasi: laporan ini resmi dihitung diperbaiki.",
    );
    expect(acceptedFixConfirmation({ ...report, status: "disputed" }, c, counted).message).toBe(
      "Terima kasih. Dua warga menyatakan masih rusak: klaim perbaikan kini disengketakan.",
    );
  });

  it("says when a confirmation waits for review, and does not count it", () => {
    const unclear = acceptedFixConfirmation(report, classified(), { photo_verdict: "unclear", needs_human_review: true });
    expect(unclear.counted).toBe(false);
    expect(unclear.message).toContain("fotonya belum jelas");
    const mismatch = acceptedFixConfirmation({ ...report, status: "repaired" }, classified(), { photo_verdict: "still_damaged", needs_human_review: true });
    expect(mismatch.message).toContain("tidak cocok");
  });
});
