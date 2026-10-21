import type { ClassificationContext, ClassificationResult } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { ApiError, apiFetch, mockLatency } from "./client";
import { CLASSIFIER_RULES, mockClassify } from "@/lib/mock/classifier";

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const MAX_BYTES = 10 * 1024 * 1024;

/** Client-side file validation; the server must validate again. */
export function validatePhoto(file: File): string | null {
  if (!file.type.startsWith("image/") || (!ACCEPTED_TYPES.includes(file.type) && file.type !== "image/svg+xml")) {
    return "Format foto tidak didukung. Gunakan JPG, PNG, WEBP, atau HEIC.";
  }
  if (file.size > MAX_BYTES) return "Ukuran foto maksimal 10 MB.";
  return null;
}

/**
 * Classify a road photo. Mock: decided by file name (see CLASSIFIER_RULES).
 * Only the explicit "not a road" case is a rejection; uncertainty is
 * accepted with needs_human_review = true.
 */
export async function classifyPhoto(file: File, context: ClassificationContext = "report"): Promise<ClassificationResult> {
  const invalid = validatePhoto(file);
  if (invalid) throw new ApiError(invalid, "invalid_file", 400);

  if (!USE_MOCK) {
    // TODO: replace with fetch() to real backend: POST /classify (multipart: photo, context) -> ClassificationResult
    const form = new FormData();
    form.set("photo", file, file.name);
    form.set("context", context);
    return apiFetch<ClassificationResult>("/classify", { method: "POST", body: form });
  }
  await mockLatency(700, 1200);
  return mockClassify(file.name, context);
}

/** Filename rules for the dev-only panel; null outside mock mode. */
export function getMockClassifierRules(context: ClassificationContext) {
  return USE_MOCK ? CLASSIFIER_RULES[context] : null;
}
