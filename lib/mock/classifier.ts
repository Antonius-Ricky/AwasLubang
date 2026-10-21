import type { ClassificationContext, ClassificationResult, DamageType, Detection } from "@/lib/types";
import { deriveSeverityAndDanger } from "@/lib/domain/classification";
import { hashString, mulberry32, pick } from "./prng";

/**
 * Filename-based mock classifier, simulating the future model.
 * Matching is case-insensitive on the file name. Precedence is top to bottom.
 */

const NOT_ROAD = ["bukan-jalan", "notroad", "selfie", "makanan", "random"];
const has = (name: string, words: string[]) => words.some((w) => name.includes(w));

export const NOT_ROAD_MESSAGE = "Foto ini tidak terdeteksi sebagai jalan";

/** Human-readable rules for the dev-only panel. */
export const CLASSIFIER_RULES: Record<ClassificationContext, { keywords: string; result: string }[]> = {
  report: [
    { keywords: NOT_ROAD.join(", "), result: "Ditolak: bukan jalan" },
    { keywords: "parah, severe", result: "Lubang, parah, bahaya tinggi" },
    { keywords: "lubang, pothole", result: "Lubang, sedang, bahaya sedang" },
    { keywords: "retak, crack (+ memanjang/longitudinal, melintang/transverse, buaya/alligator)", result: "Retak, ringan, bahaya rendah" },
    { keywords: "ragu, unsure", result: "Diterima, perlu tinjauan manual" },
    { keywords: "(tidak cocok)", result: "Diterima, hasil acak tetap per nama file" },
  ],
  fix_confirmation: [
    { keywords: NOT_ROAD.join(", "), result: "Ditolak: bukan jalan" },
    { keywords: "ragu, unsure", result: "Belum jelas, perlu tinjauan manual" },
    { keywords: "sudah, fixed, tambal, mulus", result: "Terlihat sudah diperbaiki" },
    { keywords: "masih, still, rusak", result: "Terlihat masih rusak" },
    { keywords: "(tidak cocok)", result: "Belum jelas" },
  ],
};

function crackType(name: string): DamageType {
  if (has(name, ["buaya", "alligator"])) return "alligator_crack";
  if (has(name, ["melintang", "transverse"])) return "transverse_crack";
  return "longitudinal_crack";
}

function result(detections: Detection[], extra: Partial<ClassificationResult> = {}): ClassificationResult {
  const { severity, danger_level } = deriveSeverityAndDanger(detections);
  return {
    is_road: true,
    road_confidence: 0.93,
    detections,
    severity,
    danger_level,
    needs_human_review: false,
    ...extra,
  };
}

export function mockClassify(fileName: string, context: ClassificationContext = "report"): ClassificationResult {
  const name = fileName.toLowerCase();
  const rand = mulberry32(hashString(name));
  const unsure = has(name, ["ragu", "unsure"]);

  if (has(name, NOT_ROAD)) {
    return {
      is_road: false,
      road_confidence: +(0.05 + rand() * 0.15).toFixed(2),
      detections: [],
      severity: "minor",
      danger_level: "low",
      needs_human_review: false,
      rejection_reason: NOT_ROAD_MESSAGE,
    };
  }

  if (context === "fix_confirmation") {
    if (unsure) return result([], { repair_verdict: "unclear", needs_human_review: true, road_confidence: 0.58 });
    if (has(name, ["sudah", "fixed", "tambal", "mulus"])) return result([], { repair_verdict: "repaired" });
    if (has(name, ["masih", "still", "rusak"])) {
      return result([{ type: "pothole", confidence: 0.81, bbox: [0.3, 0.4, 0.3, 0.2] }], { repair_verdict: "still_damaged" });
    }
    return result([], { repair_verdict: "unclear", road_confidence: 0.8 });
  }

  const review = unsure ? { needs_human_review: true, road_confidence: 0.55 } : {};
  if (has(name, ["parah", "severe"])) return result([{ type: "pothole", confidence: 0.91, bbox: [0.2, 0.3, 0.45, 0.36] }], review);
  if (has(name, ["lubang", "pothole"])) return result([{ type: "pothole", confidence: 0.86, bbox: [0.3, 0.4, 0.3, 0.2] }], review);
  if (has(name, ["retak", "crack"])) {
    const type = crackType(name);
    const bbox: Detection["bbox"] = type === "alligator_crack" ? [0.25, 0.3, 0.35, 0.3] : [0.1, 0.45, 0.6, 0.08];
    return result([{ type, confidence: 0.78, bbox }], review);
  }

  // No keyword: deterministic pseudo-random result seeded from the file name.
  const type = pick<DamageType>(rand, ["pothole", "pothole", "longitudinal_crack", "transverse_crack", "alligator_crack"]);
  const w = +(0.15 + rand() * 0.45).toFixed(2);
  const h = +(0.08 + rand() * 0.3).toFixed(2);
  return result([{ type, confidence: +(0.55 + rand() * 0.4).toFixed(2), bbox: [0.2, 0.3, w, h] }], {
    road_confidence: +(0.75 + rand() * 0.2).toFixed(2),
    ...review,
  });
}
