import { z } from "zod";
import type { ClassificationContext, ClassificationResult } from "@/lib/types";
import { DAMAGE_TYPES, DANGER_LEVELS, REPAIR_VERDICTS, SEVERITIES } from "@/lib/domain/enums";
import { isProductionDeployment } from "./env";
import { HttpError } from "./http";

/**
 * Photo classification on the server (docs/backend-plan.md, sections 7 and 10).
 *
 *   CLASSIFY_URL set       the ML service in ml/service: POST {CLASSIFY_URL}/classify
 *   unset, development     the file-name mock (lib/mock/classifier), as in mock mode
 *   unset, production      refused: the mock must never judge a real photo
 *
 * The browser's own result is never trusted: submitting a report or a fix
 * confirmation classifies the photo again here. CLASSIFY_KEY, when set, goes
 * along as the X-Classify-Key header (the shared secret the service on a VPS
 * is to check; see docs/backend-notes.md, Phase 2).
 */

export type Classified = { result: ClassificationResult; modelVersion: string };

/** The model needs ~0.3 s on a laptop CPU; allow for a cold start or a queue. */
const TIMEOUT_MS = 30_000;

/** Stored as model_version for results of the development mock. */
export const MOCK_MODEL_VERSION = "mock-filename";

const unit = z.number().min(0).max(1);
const serviceResult = z.object({
  is_road: z.boolean(),
  road_confidence: unit,
  // bbox is normalised [x, y, w, h]; not range-checked, a rounding error must not reject a result.
  detections: z.array(z.object({ type: z.enum(DAMAGE_TYPES), confidence: unit, bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]) })),
  severity: z.enum(SEVERITIES),
  danger_level: z.enum(DANGER_LEVELS),
  needs_human_review: z.boolean(),
  rejection_reason: z.string().nullish(),
  repair_verdict: z.enum(REPAIR_VERDICTS).nullish(),
  /** Not sent by ml/service today; stored for audit when it is. */
  model_version: z.string().max(100).nullish(),
});

/** Photo problems the service explains in Indonesian; their message is passed on to the citizen. */
const PASS_THROUGH = new Set([413, 415, 422]);

const serviceUrl = () => (process.env.CLASSIFY_URL ?? "").trim().replace(/\/+$/, "");

/**
 * Classifies a processed photo (lib/server/photos.ts processPhoto). `name` is
 * the file name the citizen sent: only the development mock reads it.
 */
export async function classifyPhoto(photo: { jpeg: Buffer; name: string }, context: ClassificationContext): Promise<Classified> {
  const url = serviceUrl();
  if (url) return classifyWithService(url, photo.jpeg, context);
  if (isProductionDeployment()) {
    throw new HttpError(503, "classifier_unavailable", "Layanan analisis foto belum tersedia. Coba lagi nanti.");
  }
  const { mockClassify } = await import("@/lib/mock/classifier");
  return { result: mockClassify(photo.name, context), modelVersion: MOCK_MODEL_VERSION };
}

async function classifyWithService(url: string, jpeg: Buffer, context: ClassificationContext): Promise<Classified> {
  const form = new FormData();
  // Not the citizen's file name: it may say more than the photo does.
  form.set("photo", new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" }), "photo.jpg");
  form.set("context", context);
  const key = process.env.CLASSIFY_KEY?.trim();

  let res: Response;
  try {
    res = await fetch(`${url}/classify`, {
      method: "POST",
      body: form,
      headers: key ? { "X-Classify-Key": key } : {},
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    if (e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new HttpError(504, "timeout", "Analisis foto terlalu lama. Coba lagi.");
    }
    console.error("[classify] service unreachable:", e instanceof Error ? e.message : e);
    throw new HttpError(503, "classifier_unreachable", "Layanan analisis foto tidak bisa dihubungi. Coba lagi nanti.");
  }

  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const { code, message } = (body ?? {}) as { code?: unknown; message?: unknown };
    if (PASS_THROUGH.has(res.status) && typeof code === "string" && typeof message === "string" && message) {
      throw new HttpError(res.status, code, message);
    }
    console.error(`[classify] service answered ${res.status}`, typeof code === "string" ? code : "");
    throw new HttpError(502, "classify_failed", "Layanan analisis foto sedang bermasalah. Coba lagi nanti.");
  }

  const parsed = serviceResult.safeParse(body);
  if (!parsed.success) {
    console.error("[classify] unexpected result:", parsed.error.issues.slice(0, 3));
    throw new HttpError(502, "invalid_response", "Hasil analisis foto tidak valid. Coba lagi.");
  }
  const { model_version, rejection_reason, repair_verdict, ...rest } = parsed.data;
  const result: ClassificationResult = {
    ...rest,
    ...(rejection_reason ? { rejection_reason } : {}),
    ...(repair_verdict ? { repair_verdict } : {}),
  };
  return { result, modelVersion: model_version || "ml-service" };
}
