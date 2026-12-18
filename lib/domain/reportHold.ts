import type { ReviewReason } from "@/lib/types";
import { DUPLICATE_RADIUS_M, MAX_PIN_FROM_CAPTURE_M, PHOTO_MATCH_MAX_BITS, REGION_BURST_REPORTS_PER_HOUR } from "./limits";

/**
 * Guards against made-up reports (anyone can call the API without the app,
 * with any position and any photo). None of them rejects a citizen except an
 * unconfirmed duplicate: a suspicious report is published but held for a
 * moderator (needs_human_review), which keeps it out of statistics until it
 * is verified (staff.ts awaitsReview) and, like every unverified report, out of
 * the region ranking (leaderboard.ts). The mock store and the server both
 * decide with these functions.
 */

export const DUPLICATE_MESSAGE = `Sudah ada laporan serupa dalam radius ${DUPLICATE_RADIUS_M} m. Dukung laporan itu, atau pilih "Bukan yang sama" kalau ini lubang lain.`;

/**
 * A new report next to open reports of the same type: refused unless the
 * citizen saw them and said it is a different hole, and then held, since a
 * script can say that too.
 */
export function duplicateDecision(nearbyOpen: number, notDuplicate: boolean): "new" | "refuse" | "hold" {
  if (nearbyOpen === 0) return "new";
  return notDuplicate ? "hold" : "refuse";
}

export type HoldFacts = {
  /** The photo analysis flagged the photo (ClassificationResult.needs_human_review). */
  classifierUnsure: boolean;
  /** duplicateDecision() said "hold". */
  nearDuplicate: boolean;
  /** The sending device already has a report staff verified. A device id is free to make, a verified history is not. */
  deviceHasVerifiedReport: boolean;
  /** Reports filed in the same region in the last hour, this one not included. */
  regionReportsLastHour: number;
  /** The photo matches one already sent from another place (photoReusedElsewhere). */
  photoReused: boolean;
};

/** Why a new report waits for a moderator; empty when it does not. */
export function reviewReasons(f: HoldFacts): ReviewReason[] {
  const reasons: ReviewReason[] = [];
  if (f.classifierUnsure) reasons.push("classifier");
  if (f.nearDuplicate) reasons.push("near_duplicate");
  if (!f.deviceHasVerifiedReport) reasons.push("new_device");
  if (f.regionReportsLastHour >= REGION_BURST_REPORTS_PER_HOUR) reasons.push("region_burst");
  if (f.photoReused) reasons.push("photo_reused");
  return reasons;
}

/* ------------------------------------------------------- photo fingerprints */

/**
 * A fingerprint with very few or very many bits set comes from a nearly flat
 * photo (dark, blurred, one colour). Such photos look alike without being the
 * same, so they are never matched.
 */
export const MIN_FINGERPRINT_BITS = 8;

export function bitCount(x: bigint): number {
  let v = BigInt.asUintN(64, x);
  let n = 0;
  while (v) {
    n += Number(v & 1n);
    v >>= 1n;
  }
  return n;
}

/** Whether a fingerprint carries enough detail to be compared at all. */
export const isDistinctive = (hash: bigint) => {
  const bits = bitCount(hash);
  return bits >= MIN_FINGERPRINT_BITS && bits <= 64 - MIN_FINGERPRINT_BITS;
};

/** Same photo: at most PHOTO_MATCH_MAX_BITS bits differ, and the fingerprint is distinctive. */
export const samePhoto = (a: bigint, b: bigint) => isDistinctive(a) && bitCount(a ^ b) <= PHOTO_MATCH_MAX_BITS;

/**
 * A report photo is "reused" when the same photo was sent from farther away
 * than a pin may move from its capture point: the same hole photographed
 * again on the spot is a duplicate, not a reuse.
 */
export const REUSED_PHOTO_MIN_DISTANCE_M = MAX_PIN_FROM_CAPTURE_M;
