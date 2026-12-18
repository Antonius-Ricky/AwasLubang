import type { Report, SubmitReportPayload } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { getDeviceId } from "@/lib/device";
import { NOT_ROAD_MESSAGE } from "@/lib/domain/classification";
import { checkCaptureProof, toCaptureProof } from "@/lib/domain/captureProof";
import { ApiError, apiFetch, mockLatency } from "./client";
import { createReport, MockDuplicateError } from "@/lib/mock/store";
import { blobToDataUrl } from "@/lib/mock/files";

export async function submitReport(payload: SubmitReportPayload): Promise<Report> {
  if (!payload.classification.is_road) {
    throw new ApiError(NOT_ROAD_MESSAGE, "not_road", 422);
  }
  // Same check as the server: a photo taken over an hour ago, or a pin moved away from where it was taken.
  const proof = toCaptureProof(payload.capture);
  const problem = checkCaptureProof(proof, payload);
  if (problem) throw new ApiError(problem.message, problem.code, 422);
  if (!USE_MOCK) {
    // POST /reports (multipart). The server classifies the photo again (this classification is not sent),
    // checks the capture proof, resolves the region and rate-limits per device and network.
    const { photo, photoName, classification: _c, capture: _f, ...rest } = payload;
    const fields = { ...rest, ...proof };
    const form = new FormData();
    form.set("photo", photo, photoName);
    for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) form.set(k, String(v));
    return apiFetch<Report>("/reports", { method: "POST", body: form });
  }
  await mockLatency(600, 1200);
  const photoUrl = await blobToDataUrl(payload.photo);
  const { photo: _p, ...rest } = payload;
  try {
    return createReport({ ...rest, photoUrl }, getDeviceId());
  } catch (e) {
    // Same answer as the server's for a report filed next to an open one without "Bukan yang sama".
    if (e instanceof MockDuplicateError) throw new ApiError(e.message, e.code, 409);
    throw e;
  }
}
