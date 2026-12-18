import { distance, point } from "@turf/turf";
import type { CitizenVerdict, ClassificationResult, FixConfirmationResult, RepairVerdict, Report } from "@/lib/types";
import { NOT_ROAD_MESSAGE } from "./classification";
import { FIX_CONFIRM_RADIUS_M } from "./limits";

/**
 * Citizen fix confirmations: who may send one, how it is judged and what the
 * citizen is told. The mock store and the server both use these, so the two
 * modes answer alike. Counting confirmations toward "Diperbaiki" is
 * resolveRepairStatus() (repairStatus.ts).
 *
 * Checks, cheapest first:
 *   1. the report is already "repaired"           -> not_applicable
 *   2. this device already sent one                -> already_confirmed
 *   3. sent from farther than FIX_CONFIRM_RADIUS_M -> too_far
 *   4. the photo is not a road (after classifying) -> not_road
 * Refusals are answers ({ ok: false }), not errors: the dialog shows each one.
 */

export type FixConfirmationRefusal = Extract<FixConfirmationResult, { ok: false }>;
export type AcceptedFixConfirmation = Extract<FixConfirmationResult, { ok: true }>;

/** How the server files a confirmation: the classifier's verdict, and whether it waits for review. */
export type FixJudgement = { photo_verdict: RepairVerdict; needs_human_review: boolean; photo_reused?: boolean };

/** Metres between the report and where the citizen stands, rounded as the messages show it. */
export function distanceToReportM(report: Pick<Report, "lat" | "lng">, position: { lat: number; lng: number }): number {
  return Math.round(distance(point([report.lng, report.lat]), point([position.lng, position.lat]), { units: "meters" }));
}

export const alreadyConfirmed = (): FixConfirmationRefusal => ({
  ok: false,
  code: "already_confirmed",
  message: "Kamu sudah mengirim konfirmasi untuk laporan ini. Satu perangkat, satu konfirmasi. Terima kasih sudah peduli.",
});

/** Checks 1 to 3, on the report as this device sees it. Null when the photo may be checked next. */
export function refuseFixConfirmation(
  report: Pick<Report, "status" | "confirmed_by_me" | "lat" | "lng">,
  position: { lat: number; lng: number },
): FixConfirmationRefusal | null {
  if (report.status === "repaired") {
    return { ok: false, code: "not_applicable", message: "Laporan ini sudah dikonfirmasi diperbaiki oleh warga." };
  }
  if (report.confirmed_by_me) return alreadyConfirmed();

  const distance_m = distanceToReportM(report, position);
  if (distance_m > FIX_CONFIRM_RADIUS_M) {
    return {
      ok: false,
      code: "too_far",
      distance_m,
      message: `Kamu berada sekitar ${distance_m} m dari titik laporan. Konfirmasi hanya bisa dikirim dalam radius ${FIX_CONFIRM_RADIUS_M} m.`,
    };
  }
  return null;
}

/** Check 4. Null when the photo shows a road. */
export function refuseNotRoad(classification: ClassificationResult): FixConfirmationRefusal | null {
  if (classification.is_road) return null;
  return { ok: false, code: "not_road", classification, message: classification.rejection_reason ?? NOT_ROAD_MESSAGE };
}

/**
 * An unclear photo, a citizen's choice the photo contradicts, or a photo that
 * matches one already stored (lib/server/reportHold.ts photoSeenBefore: the
 * mock cannot tell) waits for review and does not count yet.
 */
export function judgeFixConfirmation(classification: ClassificationResult, verdict: CitizenVerdict, photoReused = false): FixJudgement {
  const photo_verdict = classification.repair_verdict ?? "unclear";
  return {
    photo_verdict,
    needs_human_review: classification.needs_human_review || photo_verdict !== verdict || photoReused,
    ...(photoReused ? { photo_reused: true } : {}),
  };
}

/** The answer to an accepted confirmation, given the report as it is after saving it. */
export function acceptedFixConfirmation(report: Report, classification: ClassificationResult, judged: FixJudgement): AcceptedFixConfirmation {
  let message: string;
  if (judged.photo_reused) {
    message = "Konfirmasi diterima, tapi foto ini sama dengan foto yang pernah dikirim. Kami tinjau manual dulu sebelum dihitung.";
  } else if (judged.needs_human_review) {
    message =
      judged.photo_verdict === "unclear"
        ? "Konfirmasi diterima, tapi fotonya belum jelas. Kami tinjau manual dulu sebelum dihitung."
        : "Konfirmasi diterima, tapi pilihanmu dan isi foto tidak cocok. Kami tinjau manual dulu sebelum dihitung.";
  } else if (report.status === "repaired") {
    message = "Terima kasih. Dua warga sudah mengonfirmasi: laporan ini resmi dihitung diperbaiki.";
  } else if (report.status === "repair_reported") {
    message = "Terima kasih. Dua warga sudah mengonfirmasi. Belum ada klaim instansi, jadi moderator memeriksa dulu sebelum dihitung diperbaiki.";
  } else if (report.status === "disputed") {
    message = "Terima kasih. Dua warga menyatakan masih rusak: klaim perbaikan kini disengketakan.";
  } else {
    message = "Terima kasih, konfirmasimu tercatat. Butuh satu warga lain untuk mengubah status.";
  }
  return { ok: true, report, classification, counted: !judged.needs_human_review, message };
}
