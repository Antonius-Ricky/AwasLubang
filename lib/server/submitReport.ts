import { randomBytes } from "node:crypto";
import type { Report } from "@/lib/types";
import { NOT_ROAD_MESSAGE } from "@/lib/domain/classification";
import { checkCaptureProof } from "@/lib/domain/captureProof";
import { DUPLICATE_RADIUS_M } from "@/lib/domain/limits";
import { newReportFields } from "@/lib/domain/newReport";
import { DUPLICATE_MESSAGE, duplicateDecision, reviewReasons } from "@/lib/domain/reportHold";
import { classifyPhoto } from "./classify";
import { getDb } from "./db/client";
import { reports, upvotes } from "./db/schema";
import type { ReportForm } from "./forms";
import { HttpError } from "./http";
import { photoFingerprint, processPhoto, type UploadedPhoto } from "./photos";
import { lookupRegion } from "./regions";
import { deviceHasVerifiedReport, photoReusedElsewhere, regionReportsLastHour } from "./reportHold";
import { findNearby, getReport } from "./reports";
import { deletePhoto, savePhoto } from "./storage";

/**
 * POST /reports: a citizen's new report (docs/backend-plan.md, section 5).
 *
 * The capture proof is checked first (lib/domain/captureProof.ts: taken by
 * the in-app camera within the last hour, pin near where it was taken), then
 * the photo is classified again here (the browser's result is not trusted)
 * and filed under the region it lies in. The capture time is computed from the
 * server's clock and the age the browser sent, never from the phone's clock. Type, severity, danger and defaults
 * come from lib/domain/newReport.ts, like the mock. A new report starts as
 * pending_verification, and the reporter counts as its first "Saya juga kena".
 * The hold rules (lib/domain/reportHold.ts) refuse an unconfirmed duplicate and
 * hold a suspicious report for a moderator: a new device, a flood in the
 * region, a photo already sent from elsewhere, or a confirmed near-duplicate.
 * Rate limiting happens in the route, before any of this.
 */

/** Like the mock's "AL-<time>" ids, with a random tail so two reports in one millisecond do not collide. */
const newReportId = () => `AL-${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString("hex").toUpperCase()}`;

export async function submitReport(input: ReportForm, photo: UploadedPhoto, device: string): Promise<Report> {
  const problem = checkCaptureProof(input, input);
  if (problem) throw new HttpError(422, problem.code, problem.message);
  const capturedAt = new Date(Date.now() - input.capture_age_ms);

  const jpeg = await processPhoto(photo.bytes);
  const { result: classification, modelVersion } = await classifyPhoto({ jpeg, name: photo.name }, "report");
  if (!classification.is_road) {
    throw new HttpError(422, "not_road", classification.rejection_reason ?? NOT_ROAD_MESSAGE);
  }

  const region = await lookupRegion(input.lat, input.lng).catch((e: unknown) => {
    // Reached only in production (no nearest-centre fallback there): a POST answers 422, not 404.
    if (e instanceof HttpError && e.code === "outside_coverage") throw new HttpError(422, e.code, e.message);
    throw e;
  });

  const type = newReportFields(input, classification).damage_type;
  const nearby = await findNearby(input.lat, input.lng, type, DUPLICATE_RADIUS_M, null);
  const duplicate = duplicateDecision(nearby.length, input.not_duplicate ?? false);
  if (duplicate === "refuse") throw new HttpError(409, "duplicate", DUPLICATE_MESSAGE);

  const [knownDevice, recentInRegion, photoDhash] = await Promise.all([
    deviceHasVerifiedReport(device),
    regionReportsLastHour(region.id),
    photoFingerprint(jpeg),
  ]);
  const reasons = reviewReasons({
    classifierUnsure: classification.needs_human_review,
    nearDuplicate: duplicate === "hold",
    deviceHasVerifiedReport: knownDevice,
    regionReportsLastHour: recentInRegion,
    photoReused: await photoReusedElsewhere(photoDhash, input),
  });

  const f = newReportFields(input, classification, reasons);
  const id = newReportId();
  const photoKey = await savePhoto(jpeg);
  try {
    await getDb().transaction(async (tx) => {
      await tx.insert(reports).values({
        id,
        lat: f.lat,
        lng: f.lng,
        regionId: region.id,
        description: f.description ?? null,
        damageType: f.damage_type,
        severity: f.severity,
        dangerLevel: f.danger_level,
        baseStatus: "pending_verification",
        photoKey,
        durationEstimate: f.duration_estimate,
        causesAccidents: f.causes_accidents,
        isLit: f.is_lit,
        lanePosition: f.lane_position,
        roadAuthority: f.road_authority,
        needsHumanReview: f.needs_human_review,
        reviewReasons: f.review_reasons,
        photoDhash,
        classification,
        modelVersion,
        deviceHash: device,
        capturedAt,
        captureLat: input.capture_lat,
        captureLng: input.capture_lng,
        captureAccuracyM: Math.round(input.capture_accuracy),
      });
      await tx.insert(upvotes).values({ reportId: id, deviceHash: device });
    });
  } catch (e) {
    await deletePhoto(photoKey);
    throw e;
  }

  const report = await getReport(id, device);
  if (!report) throw new Error(`Report ${id} was not found right after it was saved.`);
  return report;
}
