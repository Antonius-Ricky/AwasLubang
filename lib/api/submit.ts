import type { Report, SubmitReportPayload } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { getDeviceId } from "@/lib/device";
import { ApiError, apiFetch, mockLatency } from "./client";
import { createReport } from "@/lib/mock/store";
import { blobToDataUrl } from "@/lib/mock/files";

export async function submitReport(payload: SubmitReportPayload): Promise<Report> {
  if (!payload.classification.is_road) {
    throw new ApiError("Foto ini tidak terdeteksi sebagai jalan", "not_road", 422);
  }
  if (!USE_MOCK) {
    // TODO: replace with fetch() to real backend: POST /reports (multipart). The server re-classifies the
    // photo, resolves the region, runs duplicate/abuse checks and rate-limits per device.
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
