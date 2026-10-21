import type { ComfortLabel, DamageType, DangerLevel, Report, VehicleMode } from "@/lib/types";

/**
 * Route comfort score, 0-100 (higher = smoother).
 *
 * 1. Each open hazard within 20 m of the route gets a weight:
 *      weight = DANGER_WEIGHT[danger]
 *             x VEHICLE_FACTOR[vehicle][pothole|crack]
 *             x night factor     (night mode: unlit x1.5, lit x1.15)
 *             x support bonus    (1 + min(0.3, log10(1 + upvotes) / 10))
 *    "Klaim Diperbaiki" hazards count with full weight: a claim is not a repair.
 *
 * 2. Penalty = sum(weights) / max(1, route length in km)   (hazard density)
 *
 * 3. Score = round(100 * exp(-penalty / SCALE))
 *
 * Labels: >= 85 Mulus, >= 65 Cukup Nyaman, >= 40 Banyak Lubang, else Waspada.
 */
export const DANGER_WEIGHT: Record<DangerLevel, number> = { low: 1, medium: 3, high: 7 };

export const VEHICLE_FACTOR: Record<VehicleMode, { pothole: number; crack: number }> = {
  mobil: { pothole: 1, crack: 0.5 },
  motor: { pothole: 1.6, crack: 0.8 },
  sepeda: { pothole: 1.9, crack: 1 },
};

export const NIGHT_FACTOR = { unlit: 1.5, lit: 1.15 } as const;
export const SCORE_SCALE = 6;

const isCrack = (t: DamageType) => t !== "pothole";

export function hazardWeight(
  r: Pick<Report, "danger_level" | "damage_type" | "is_lit" | "upvotes">,
  vehicle: VehicleMode,
  night: boolean,
): number {
  const v = VEHICLE_FACTOR[vehicle][isCrack(r.damage_type) ? "crack" : "pothole"];
  const n = night ? (r.is_lit ? NIGHT_FACTOR.lit : NIGHT_FACTOR.unlit) : 1;
  const support = 1 + Math.min(0.3, Math.log10(1 + r.upvotes) / 10);
  return DANGER_WEIGHT[r.danger_level] * v * n * support;
}

export function comfortScore(totalWeight: number, distanceM: number): number {
  const km = Math.max(1, distanceM / 1000);
  return Math.round(100 * Math.exp(-totalWeight / km / SCORE_SCALE));
}

export function comfortLabel(score: number): ComfortLabel {
  if (score >= 85) return "Mulus";
  if (score >= 65) return "Cukup Nyaman";
  if (score >= 40) return "Banyak Lubang";
  return "Waspada";
}
