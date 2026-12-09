import type { Report, SubmitReportPayload } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { getDeviceId } from "@/lib/device";
import { NOT_ROAD_MESSAGE } from "@/lib/domain/classification";
import { ApiError, apiFetch, mockLatency } from "./client";
import { createReport } from "@/lib/mock/store";
import { blobToDataUrl } from "@/lib/mock/files";

export async function submitReport(payload: SubmitReportPayload): Promise<Report> {
  if (!payload.classification.is_road) {
    throw new ApiError(NOT_ROAD_MESSAGE, "not_road", 422);
  }
  if (!USE_MOCK) {
    // POST /reports (multipart). The server classifies the photo again (this classification is not sent),
    // resolves the region and rate-limits per device and network.
    const { photo, photoName, classification: _c, ...fields } = payload;
    const form = new FormData();
    form.set("photo", photo, photoName);
    for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) form.set(k, String(v));
    return apiFetch<Report>("/reports", { method: "POST", body: form });
  }
  await mockLatency(600, 1200);
  const photoUrl = await blobToDataUrl(payload.photo);
  const { photo: _p, ...rest } = payload;
  return createReport({ ...rest, photoUrl }, getDeviceId());
}
