import { distance, point } from "@turf/turf";
import type { CaptureFix } from "@/lib/types";
import { MAX_CAPTURE_ACCURACY_M, MAX_CAPTURE_AGE_MS, MAX_PIN_FROM_CAPTURE_M } from "./limits";

export { MAX_CAPTURE_ACCURACY_M, MAX_CAPTURE_AGE_MS, MAX_PIN_FROM_CAPTURE_M };
export type { CaptureFix };

/**
 * Proof that a photo was taken on the spot, just now: /lapor and the fix
 * confirmation dialog take photos only with the page's own camera
 * (components/report/CameraCapture.tsx, never the gallery) and record the GPS
 * fix at the moment of the shutter. The
 * browser checks these rules for instant feedback; the server checks them
 * again (lib/server/submitReport.ts, lib/server/fixConfirmations.ts) and
 * stores the capture point and time.
 *
 * What this does not prove: a determined person can still fake GPS on their
 * phone or send a crafted request. It stops the common cases: an old photo
 * from the gallery, or a pin dropped far from where the photo was taken.
 */

/** A GPS fix older than this at the moment of the shutter is not used. */
export const MAX_FIX_AGE_MS = 30 * 1000;

/** What the server receives: the capture point, and how long ago the photo was taken. */
export type CaptureProof = {
  capture_lat: number;
  capture_lng: number;
  capture_accuracy: number;
  /** Milliseconds between the shutter and sending the report. */
  capture_age_ms: number;
};

export function toCaptureProof(fix: CaptureFix, now = Date.now()): CaptureProof {
  return {
    capture_lat: fix.lat,
    capture_lng: fix.lng,
    capture_accuracy: Math.round(fix.accuracy),
    capture_age_ms: Math.max(0, Math.round(now - fix.takenAt)),
  };
}

export type CaptureProblem = { code: "capture_too_old" | "capture_inaccurate" | "pin_too_far"; message: string };

export const CAPTURE_TOO_OLD_MESSAGE = "Foto ini diambil lebih dari 1 jam lalu. Ambil foto baru di lokasi supaya laporannya tidak bisa dibantah.";
export const CAPTURE_INACCURATE_MESSAGE = `Sinyal GPS saat memotret kurang akurat (lebih dari ${MAX_CAPTURE_ACCURACY_M} m). Ambil foto ulang di tempat terbuka.`;
export const PIN_TOO_FAR_MESSAGE = `Pin harus berada dalam ${MAX_PIN_FROM_CAPTURE_M} m dari titik foto diambil.`;

export function pinDistanceFromCaptureM(capture: Pick<CaptureProof, "capture_lat" | "capture_lng">, pin: { lat: number; lng: number }): number {
  return distance(point([capture.capture_lng, capture.capture_lat]), point([pin.lng, pin.lat]), { units: "meters" });
}

/**
 * null when the photo is recent and its GPS fix accurate enough. Used alone
 * for fix confirmations, whose position is the capture point itself.
 */
export function checkCaptureFreshness(proof: Pick<CaptureProof, "capture_accuracy" | "capture_age_ms">): CaptureProblem | null {
  if (proof.capture_age_ms > MAX_CAPTURE_AGE_MS) return { code: "capture_too_old", message: CAPTURE_TOO_OLD_MESSAGE };
  if (proof.capture_accuracy > MAX_CAPTURE_ACCURACY_M) return { code: "capture_inaccurate", message: CAPTURE_INACCURATE_MESSAGE };
  return null;
}

/** null when the proof is acceptable for a report pinned at `pin`. */
export function checkCaptureProof(proof: CaptureProof, pin: { lat: number; lng: number }): CaptureProblem | null {
  const stale = checkCaptureFreshness(proof);
  if (stale) return stale;
  if (pinDistanceFromCaptureM(proof, pin) > MAX_PIN_FROM_CAPTURE_M) return { code: "pin_too_far", message: PIN_TOO_FAR_MESSAGE };
  return null;
}
