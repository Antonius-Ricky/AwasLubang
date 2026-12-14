import type { ClassificationContext, ClassificationResult } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { getDeviceId } from "@/lib/device";
import { MAX_PHOTO_BYTES } from "@/lib/domain/limits";
import { ApiError, apiFetch, mockLatency } from "./client";
import { CLASSIFIER_RULES, mockClassify } from "@/lib/mock/classifier";

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const MAX_BYTES = MAX_PHOTO_BYTES;

/**
 * Classifier-only switch. When NEXT_PUBLIC_CLASSIFY_URL is set (e.g. http://localhost:8000),
 * classifyPhoto() calls the real model service at `${URL}/classify` while reports, regions and
 * routes stay on whatever NEXT_PUBLIC_USE_MOCK says. Unset = previous behaviour.
 * Must be read as a literal property so Next.js inlines it into the browser bundle.
 */
const CLASSIFY_URL = (process.env.NEXT_PUBLIC_CLASSIFY_URL ?? "").trim().replace(/\/+$/, "");
export const USE_REAL_CLASSIFIER = CLASSIFY_URL !== "";

/** The model needs ~0.3 s on a laptop CPU; allow for a cold start or a busy queue. */
const CLASSIFY_TIMEOUT_MS = 30_000;

/** Client-side file validation; the server must validate again. */
export function validatePhoto(file: File): string | null {
  if (!file.type.startsWith("image/") || (!ACCEPTED_TYPES.includes(file.type) && file.type !== "image/svg+xml")) {
    return "Format foto tidak didukung. Gunakan JPG, PNG, WEBP, atau HEIC.";
  }
  if (file.size > MAX_BYTES) return "Ukuran foto maksimal 10 MB.";
  return null;
}

function isClassificationResult(v: unknown): v is ClassificationResult {
  const r = v as Partial<ClassificationResult> | null;
  return (
    typeof r === "object" &&
    r !== null &&
    typeof r.is_road === "boolean" &&
    Array.isArray(r.detections) &&
    typeof r.needs_human_review === "boolean"
  );
}

/** POST {CLASSIFY_URL}/classify. Maps every failure to an ApiError with an Indonesian message. */
async function classifyWithService(file: File, context: ClassificationContext): Promise<ClassificationResult> {
  const form = new FormData();
  form.set("photo", file, file.name);
  form.set("context", context);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLASSIFY_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${CLASSIFY_URL}/classify`, {
      method: "POST",
      body: form,
      headers: { "X-Device-Id": getDeviceId() },
      signal: controller.signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new ApiError("Analisis foto terlalu lama. Coba lagi.", "timeout", 504);
    }
    throw new ApiError("Tidak dapat terhubung ke layanan analisis foto. Periksa koneksi lalu coba lagi.", "network", 503);
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    // The service answers { code, message } with an Indonesian message; a proxy in front may not.
    const body = (await res.json().catch(() => ({}))) as { message?: unknown; code?: unknown };
    const message = typeof body.message === "string" && body.message ? body.message : "Layanan analisis foto sedang bermasalah. Coba lagi nanti.";
    throw new ApiError(message, typeof body.code === "string" ? body.code : "classify_failed", res.status);
  }

  const data: unknown = await res.json().catch(() => null);
  if (!isClassificationResult(data)) {
    throw new ApiError("Hasil analisis foto tidak valid. Coba lagi.", "invalid_response", 502);
  }
  return data;
}

/**
 * Classify a road photo. Order of precedence:
 *   1. NEXT_PUBLIC_CLASSIFY_URL set: the real model service.
 *   2. NEXT_PUBLIC_USE_MOCK=false: the real backend's /classify.
 *   3. otherwise: the file-name mock (see CLASSIFIER_RULES).
 * Only the explicit "not a road" case is a rejection; uncertainty is
 * accepted with needs_human_review = true.
 */
export async function classifyPhoto(file: File, context: ClassificationContext = "report"): Promise<ClassificationResult> {
  const invalid = validatePhoto(file);
  if (invalid) throw new ApiError(invalid, "invalid_file", 400);

  if (USE_REAL_CLASSIFIER) return classifyWithService(file, context);

  if (!USE_MOCK) {
    // POST /classify (multipart: photo, context) -> ClassificationResult. Stores nothing; refuses HEIC with a message.
    const form = new FormData();
    form.set("photo", file, file.name);
    form.set("context", context);
    return apiFetch<ClassificationResult>("/classify", { method: "POST", body: form });
  }
  await mockLatency(700, 1200);
  return mockClassify(file.name, context);
}

/** Filename rules for the dev-only panel; null unless the file-name mock is what answers. */
export function getMockClassifierRules(context: ClassificationContext) {
  return USE_MOCK && !USE_REAL_CLASSIFIER ? CLASSIFIER_RULES[context] : null;
}
