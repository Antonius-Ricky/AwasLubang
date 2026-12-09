import { randomBytes } from "node:crypto";
import type { Report } from "@/lib/types";
import { NOT_ROAD_MESSAGE } from "@/lib/domain/classification";
import { newReportFields, type NewReportInput } from "@/lib/domain/newReport";
import { classifyPhoto } from "./classify";
import { getDb } from "./db/client";
import { reports, upvotes } from "./db/schema";
import { HttpError } from "./http";
import { processPhoto, type UploadedPhoto } from "./photos";
import { lookupRegion } from "./regions";
import { getReport } from "./reports";
import { deletePhoto, savePhoto } from "./storage";

/**
 * POST /reports: a citizen's new report (docs/backend-plan.md, section 5).
 *
 * The photo is classified again here (the browser's result is not trusted),
 * then filed under the region it lies in. Type, severity, danger and defaults
 * come from lib/domain/newReport.ts, like the mock. A new report starts as
 * pending_verification, and the reporter counts as its first "Saya juga kena".
 * Rate limiting happens in the route, before any of this.
 */

/** Like the mock's "AL-<time>" ids, with a random tail so two reports in one millisecond do not collide. */
const newReportId = () => `AL-${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString("hex").toUpperCase()}`;

export async function submitReport(input: NewReportInput, photo: UploadedPhoto, device: string): Promise<Report> {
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

  const f = newReportFields(input, classification);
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
        classification,
        modelVersion,
        deviceHash: device,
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
