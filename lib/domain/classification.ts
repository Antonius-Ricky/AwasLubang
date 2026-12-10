import type { DangerLevel, Detection, Severity } from "@/lib/types";

/**
 * Severity and danger derivation. The ONE place these rules live, shared by
 * the mock classifier, the mock seed data and (later) the real backend adapter.
 *
 * Severity, from the detections in a photo:
 *   severe    a pothole covering >= 12% of the image, or 2+ potholes
 *   moderate  any other pothole, or alligator cracking covering >= 20%
 *   minor     everything else (single cracks, small alligator patches, nothing)
 *
 * Danger starts from severity (minor->low, moderate->medium, severe->high) and
 * is raised one level, capped at high, if the citizen reports that the spot
 * causes accidents OR (for potholes) that it is unlit at night.
 *
 * Detections below MIN_CONFIDENCE are ignored. Uncertainty never rejects a
 * report: only the explicit "not a road" case does (see classify.ts).
 */
export const MIN_CONFIDENCE = 0.35;

/** Shown when a photo is rejected as "not a road" and the classifier gave no reason of its own. */
export const NOT_ROAD_MESSAGE = "Foto ini tidak terdeteksi sebagai jalan";

const area = (d: Detection) => d.bbox[2] * d.bbox[3];

export type DangerModifiers = { causesAccidents?: boolean; isUnlit?: boolean };

export function deriveSeverityAndDanger(
  detections: Detection[],
  modifiers: DangerModifiers = {},
): { severity: Severity; danger_level: DangerLevel } {
  const valid = detections.filter((d) => d.confidence >= MIN_CONFIDENCE);
  const potholes = valid.filter((d) => d.type === "pothole");
  const alligator = valid.filter((d) => d.type === "alligator_crack");

  let severity: Severity = "minor";
  if (potholes.length >= 2 || potholes.some((p) => area(p) >= 0.12)) severity = "severe";
  else if (potholes.length === 1 || alligator.some((a) => area(a) >= 0.2)) severity = "moderate";

  const base: Record<Severity, DangerLevel> = { minor: "low", moderate: "medium", severe: "high" };
  let danger = base[severity];

  const bump = modifiers.causesAccidents || (modifiers.isUnlit && potholes.length > 0);
  if (bump) danger = danger === "low" ? "medium" : "high";

  return { severity, danger_level: danger };
}
