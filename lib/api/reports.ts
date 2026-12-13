import type {
  DamageType,
  FixConfirmationPayload,
  FixConfirmationResult,
  Report,
  ReportFilters,
  ReportList,
  UpvoteResult,
} from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { getDeviceId } from "@/lib/device";
import { DUPLICATE_RADIUS_M } from "@/lib/domain/limits";
import { checkCaptureFreshness, toCaptureProof } from "@/lib/domain/captureProof";
import { ApiError, apiFetch, mockLatency, toQuery } from "./client";
import * as mock from "@/lib/mock/store";
import { blobToDataUrl } from "@/lib/mock/files";

export { FIX_CONFIRM_RADIUS_M, DUPLICATE_RADIUS_M } from "@/lib/domain/limits";

// Server-side lookups for generateMetadata and OG images live in ./metadata.ts.

export async function getReports(filters: ReportFilters = {}): Promise<ReportList> {
  if (!USE_MOCK) {
    // GET /reports?danger=&types=&status=&age=&regionId=&provinceId=&openOnly=&repairedOnly=&sort=&limit=&bbox=&minUpvotes=
    return apiFetch<ReportList>(`/reports?${toQuery(filters)}`);
  }
  await mockLatency();
  return mock.queryReports(filters, getDeviceId());
}

export async function getReportById(id: string): Promise<Report | null> {
  if (!USE_MOCK) {
    // GET /reports/:id (404 -> null)
    try {
      return await apiFetch<Report>(`/reports/${encodeURIComponent(id)}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }
  await mockLatency();
  return mock.getReport(id, getDeviceId());
}

/** "Saya juga kena": toggles this device's support. */
export async function toggleUpvote(id: string): Promise<UpvoteResult> {
  if (!USE_MOCK) {
    // POST /reports/:id/upvote (one per device, rate-limited)
    return apiFetch<UpvoteResult>(`/reports/${encodeURIComponent(id)}/upvote`, { method: "POST" });
  }
  await mockLatency(300, 700);
  return mock.toggleUpvote(id, getDeviceId());
}

/** Open reports of the same type within 20 m (duplicate check in /lapor). */
export async function findDuplicateReports(lat: number, lng: number, type: DamageType): Promise<Report[]> {
  if (!USE_MOCK) {
    // GET /reports/nearby?lat=&lng=&type=&radius=20
    return apiFetch<Report[]>(`/reports/nearby?${toQuery({ lat, lng, type, radius: DUPLICATE_RADIUS_M })}`);
  }
  await mockLatency(300, 800);
  return mock.findDuplicates(lat, lng, type, getDeviceId());
}

export async function submitFixConfirmation(id: string, payload: FixConfirmationPayload): Promise<FixConfirmationResult> {
  // Same check as the server: the after photo was taken within the hour, with a usable GPS fix.
  const proof = toCaptureProof(payload.capture);
  const stale = checkCaptureFreshness(proof);
  if (stale) throw new ApiError(stale.message, stale.code, 422);
  if (!USE_MOCK) {
    // POST /reports/:id/fix-confirmations (multipart: photo, verdict, lat, lng, capture_accuracy, capture_age_ms).
    // The server classifies the photo again and re-checks the 30 m radius; refusals come back as { ok: false } like the mock's.
    const form = new FormData();
    form.set("photo", payload.photo, payload.photoName);
    form.set("verdict", payload.verdict);
    form.set("lat", String(payload.position.lat));
    form.set("lng", String(payload.position.lng));
    form.set("capture_accuracy", String(proof.capture_accuracy));
    form.set("capture_age_ms", String(proof.capture_age_ms));
    return apiFetch<FixConfirmationResult>(`/reports/${encodeURIComponent(id)}/fix-confirmations`, { method: "POST", body: form });
  }
  await mockLatency(600, 1200);
  const photoUrl = await blobToDataUrl(payload.photo);
  return mock.submitFixConfirmation(id, getDeviceId(), {
    photoUrl,
    photoName: payload.photoName,
    verdict: payload.verdict,
    position: payload.position,
  });
}

/** DEV ONLY: simulates an agency claiming the repair. Not available against the real backend. */
export async function claimOfficialFix(id: string): Promise<Report> {
  if (!USE_MOCK) throw new ApiError("claimOfficialFix hanya tersedia di mode demo.", "dev_only", 403);
  await mockLatency(300, 600);
  return mock.claimOfficialFix(id, getDeviceId());
}

/** DEV ONLY: clears this browser's mock changes. */
export function resetDemoData() {
  if (USE_MOCK) mock.resetMockStore();
}
