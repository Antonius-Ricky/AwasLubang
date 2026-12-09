import { randomBytes } from "node:crypto";
import type { CitizenVerdict, FixConfirmationResult } from "@/lib/types";
import {
  acceptedFixConfirmation,
  alreadyConfirmed,
  judgeFixConfirmation,
  refuseFixConfirmation,
  refuseNotRoad,
} from "@/lib/domain/fixConfirmation";
import { classifyPhoto } from "./classify";
import { getDb } from "./db/client";
import { isUniqueViolation } from "./db/errors";
import { fixConfirmations } from "./db/schema";
import { notFound } from "./http";
import { processPhoto, type UploadedPhoto } from "./photos";
import { getReport } from "./reports";
import { deletePhoto, savePhoto } from "./storage";

/**
 * POST /reports/:id/fix-confirmations: a citizen says whether a report is
 * repaired, with an "after" photo taken on the spot.
 *
 * The checks and messages are the mock's (lib/domain/fixConfirmation.ts):
 * not_applicable, already_confirmed, too_far (30 m), not_road. Those come back
 * as { ok: false } answers, which the dialog shows. The photo is classified
 * again here. A confirmation that needs review is saved as review_status
 * "pending" and does not count; the status is then derived again
 * (resolveRepairStatus), so "Diperbaiki" still needs 2 counted citizens.
 */

const newConfirmationId = () => `fc-${Date.now().toString(36)}${randomBytes(4).toString("hex")}`;

export async function submitFixConfirmation(
  id: string,
  input: { verdict: CitizenVerdict; lat: number; lng: number },
  photo: UploadedPhoto,
  device: string,
): Promise<FixConfirmationResult> {
  const report = await getReport(id, device);
  if (!report) throw notFound("Laporan tidak ditemukan.");

  const refused = refuseFixConfirmation(report, input);
  if (refused) return refused;

  const jpeg = await processPhoto(photo.bytes);
  const { result: classification, modelVersion } = await classifyPhoto({ jpeg, name: photo.name }, "fix_confirmation");
  const notRoad = refuseNotRoad(classification);
  if (notRoad) return notRoad;

  const judged = judgeFixConfirmation(classification, input.verdict);
  const photoKey = await savePhoto(jpeg);
  try {
    await getDb()
      .insert(fixConfirmations)
      .values({
        id: newConfirmationId(),
        reportId: id,
        deviceHash: device,
        photoKey,
        verdict: input.verdict,
        photoVerdict: judged.photo_verdict,
        lat: input.lat,
        lng: input.lng,
        reviewStatus: judged.needs_human_review ? "pending" : "none",
        classification,
        modelVersion,
      });
  } catch (e) {
    await deletePhoto(photoKey);
    // Another request from this device got in first (UNIQUE report_id + device_hash).
    if (isUniqueViolation(e)) return alreadyConfirmed();
    throw e;
  }

  const updated = await getReport(id, device);
  if (!updated) throw notFound("Laporan tidak ditemukan.");
  return acceptedFixConfirmation(updated, classification, judged);
}
