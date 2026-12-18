import { z } from "zod";
import type { CitizenVerdict, ClassificationContext } from "@/lib/types";
import {
  CITIZEN_VERDICTS,
  CLASSIFICATION_CONTEXTS,
  DURATION_ESTIMATES,
  LANE_POSITIONS,
  ROAD_AUTHORITIES,
} from "@/lib/domain/enums";
import { MAX_DESCRIPTION_CHARS } from "@/lib/domain/limits";
import type { NewReportInput } from "@/lib/domain/newReport";
import type { CaptureProof } from "@/lib/domain/captureProof";
import { HttpError } from "./http";
import { MAX_UPLOAD_BYTES, photoTooLarge } from "./photos";

/**
 * Multipart bodies of the write endpoints, as lib/api builds them with
 * FormData: text fields (numbers and booleans as text) plus one photo, read
 * with readPhoto() in lib/server/photos.ts. Empty text fields count as absent.
 * Anything else invalid is a 400 `invalid_input` naming the fields.
 */

/** Room for the text fields and multipart boundaries next to the photo. */
const FORM_OVERHEAD_BYTES = 64 * 1024;

export async function readForm(request: Request): Promise<FormData> {
  const length = Number(request.headers.get("content-length"));
  if (length > MAX_UPLOAD_BYTES + FORM_OVERHEAD_BYTES) throw photoTooLarge();
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    throw new HttpError(415, "invalid_input", "Data harus dikirim sebagai formulir dengan foto.");
  }
  try {
    return await request.formData();
  } catch {
    throw new HttpError(400, "invalid_input", "Data yang dikirim tidak bisa dibaca. Coba kirim lagi.");
  }
}

/** String(number) from the browser; exponent form too (String(1e-7) is "1e-7"). */
const num = (min: number, max: number) =>
  z
    .string()
    .regex(/^-?\d+(\.\d+)?(e-?\d+)?$/i)
    .transform(Number)
    .pipe(z.number().min(min).max(max));

const bool = z.enum(["true", "false"]).transform((v) => v === "true");
const lat = num(-90, 90);
const lng = num(-180, 180);

const captureAccuracy = num(0, 100_000);
const captureAge = num(0, Number.MAX_SAFE_INTEGER);

const reportForm = z.object({
  lat,
  lng,
  duration_estimate: z
    .enum(DURATION_ESTIMATES)
    .optional()
    .transform((v) => v ?? null),
  causes_accidents: bool,
  is_lit: bool,
  road_authority: z.enum(ROAD_AUTHORITIES),
  lane_position: z.enum(LANE_POSITIONS).optional(),
  description: z.string().max(MAX_DESCRIPTION_CHARS).optional(),
  // "Bukan yang sama" in /lapor (lib/domain/reportHold.ts duplicateDecision).
  not_duplicate: bool.optional(),
  // Capture proof (lib/domain/captureProof.ts): required, the in-app camera always sends it.
  capture_lat: lat,
  capture_lng: lng,
  capture_accuracy: captureAccuracy,
  capture_age_ms: captureAge,
});

/** A fix confirmation's lat/lng is its capture point; age and accuracy come with it (lib/domain/captureProof.ts). */
const fixConfirmationForm = z.object({ verdict: z.enum(CITIZEN_VERDICTS), lat, lng, capture_accuracy: captureAccuracy, capture_age_ms: captureAge });

const classifyForm = z.object({ context: z.enum(CLASSIFICATION_CONTEXTS).default("report") });

function parse<S extends z.ZodType>(schema: S, form: FormData, what: string): z.output<S> {
  const raw: Record<string, string> = {};
  for (const [key, value] of form) if (typeof value === "string" && value.trim() !== "") raw[key] = value;
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const fields = [...new Set(result.error.issues.map((i) => String(i.path[0] ?? "form")))];
  throw new HttpError(400, "invalid_input", `${what} tidak valid: ${fields.join(", ")}.`);
}

export type ReportForm = NewReportInput & CaptureProof & { not_duplicate?: boolean };

/** POST /reports (SubmitReportPayload without photo and classification, capture as CaptureProof; lib/api/submit.ts). */
export const parseReportForm = (form: FormData): ReportForm => parse(reportForm, form, "Data laporan");

/** POST /reports/:id/fix-confirmations (lib/api/reports.ts submitFixConfirmation). */
export type FixConfirmationForm = { verdict: CitizenVerdict; lat: number; lng: number; capture_accuracy: number; capture_age_ms: number };

export const parseFixConfirmationForm = (form: FormData): FixConfirmationForm =>
  parse(fixConfirmationForm, form, "Data konfirmasi");

/** POST /classify (lib/api/classify.ts). */
export const parseClassifyForm = (form: FormData): { context: ClassificationContext } => parse(classifyForm, form, "Data foto");
