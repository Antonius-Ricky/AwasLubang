import { z } from "zod";
import { HttpError } from "./http";

/**
 * JSON bodies of the staff endpoints (lib/api sends them with Content-Type:
 * application/json). Anything invalid is a 400 `invalid_input` naming the
 * fields, like the multipart forms in forms.ts.
 */

const MAX_JSON_BYTES = 32 * 1024;

const tooLarge = () => new HttpError(413, "invalid_input", "Data yang dikirim terlalu besar.");

export async function readJson<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new HttpError(415, "invalid_input", "Data harus dikirim sebagai JSON.");
  }
  if (Number(request.headers.get("content-length")) > MAX_JSON_BYTES) throw tooLarge();
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) throw tooLarge();

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid_input", "Data yang dikirim tidak bisa dibaca. Coba kirim lagi.");
  }
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const fields = [...new Set(result.error.issues.map((i) => String(i.path[0] ?? "data")))];
  throw new HttpError(400, "invalid_input", `Data tidak valid: ${fields.join(", ")}.`);
}
