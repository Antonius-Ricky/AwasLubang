import { describe, expect, it } from "vitest";
import { MAX_DESCRIPTION_CHARS } from "@/lib/domain/limits";
import { parseClassifyForm, parseFixConfirmationForm, parseReportForm, readForm } from "./forms";
import { HttpError } from "./http";
import { MAX_UPLOAD_BYTES } from "./photos";

/** A form as lib/api builds it: String() of every value that is not null/undefined, plus the photo. */
const formOf = (fields: Record<string, unknown>) => {
  const form = new FormData();
  form.set("photo", new File([new Uint8Array([0xff, 0xd8, 0xff])], "lubang.jpg", { type: "image/jpeg" }));
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) form.set(k, String(v));
  return form;
};

const capture = { capture_lat: -6.90809, capture_lng: 107.61051, capture_accuracy: 12, capture_age_ms: 90_000 };
const report = { lat: -6.90808, lng: 107.6105, duration_estimate: null, causes_accidents: true, is_lit: false, road_authority: "regency_city", ...capture };

function refusal(run: () => unknown) {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(HttpError);
    return { status: (e as HttpError).status, code: (e as HttpError).code, message: (e as HttpError).message };
  }
  throw new Error("expected an HttpError");
}

describe("parseReportForm", () => {
  it("reads what lib/api/submit.ts sends", () => {
    expect(parseReportForm(formOf({ ...report, lane_position: "center", description: "Lubang dalam" }))).toEqual({
      lat: -6.90808,
      lng: 107.6105,
      duration_estimate: null,
      causes_accidents: true,
      is_lit: false,
      road_authority: "regency_city",
      lane_position: "center",
      description: "Lubang dalam",
      ...capture,
    });
  });

  it("requires the capture proof, with a non-negative age", () => {
    const { capture_age_ms: _, ...withoutAge } = report;
    expect(refusal(() => parseReportForm(formOf(withoutAge))).message).toContain("capture_age_ms");
    expect(refusal(() => parseReportForm(formOf({ ...report, capture_age_ms: -1 }))).message).toContain("capture_age_ms");
  });

  it("treats empty fields as absent and reads numbers in exponent form", () => {
    const parsed = parseReportForm(formOf({ ...report, lat: 1e-7, duration_estimate: "1_4w", description: "", lane_position: "" }));
    expect(parsed).toMatchObject({ lat: 1e-7, duration_estimate: "1_4w" });
    expect([parsed.description, parsed.lane_position]).toEqual([undefined, undefined]);
  });

  it("names every invalid field in one 400", () => {
    const r = refusal(() => parseReportForm(formOf({ ...report, lat: "abc", road_authority: "kecamatan", is_lit: "ya" })));
    expect(r).toEqual({ status: 400, code: "invalid_input", message: "Data laporan tidak valid: lat, is_lit, road_authority." });
    expect(refusal(() => parseReportForm(formOf({ ...report, lat: 91 }))).message).toContain("lat");
  });

  it("refuses a description longer than the form allows", () => {
    expect(parseReportForm(formOf({ ...report, description: "a".repeat(MAX_DESCRIPTION_CHARS) })).description).toHaveLength(MAX_DESCRIPTION_CHARS);
    expect(refusal(() => parseReportForm(formOf({ ...report, description: "a".repeat(MAX_DESCRIPTION_CHARS + 1) }))).message).toContain("description");
  });
});

describe("parseFixConfirmationForm and parseClassifyForm", () => {
  it("read the verdict, position and capture proof of a fix confirmation", () => {
    const fix = { verdict: "still_damaged", lat: -6.2, lng: 106.8, capture_accuracy: 9, capture_age_ms: 4_000 };
    expect(parseFixConfirmationForm(formOf(fix))).toEqual(fix);
    expect(refusal(() => parseFixConfirmationForm(formOf({ ...fix, verdict: "unclear" }))).message).toContain("verdict");
    expect(refusal(() => parseFixConfirmationForm(formOf({ verdict: "repaired", lat: -6.2, lng: 106.8 }))).message).toContain("capture_age_ms");
  });

  it("default the classify context to report", () => {
    expect(parseClassifyForm(formOf({}))).toEqual({ context: "report" });
    expect(parseClassifyForm(formOf({ context: "fix_confirmation" }))).toEqual({ context: "fix_confirmation" });
    expect(refusal(() => parseClassifyForm(formOf({ context: "selfie" }))).code).toBe("invalid_input");
  });
});

describe("readForm", () => {
  it("reads a multipart body", async () => {
    const request = new Request("http://localhost/api/reports", { method: "POST", body: formOf({ lat: 1 }) });
    expect((await readForm(request)).get("lat")).toBe("1");
  });

  it("refuses a body that is too large before reading it, and a body that is not a form", async () => {
    const big = new Request("http://localhost/api/reports", {
      method: "POST",
      body: "x",
      headers: { "content-length": String(MAX_UPLOAD_BYTES * 2), "content-type": "multipart/form-data; boundary=x" },
    });
    await expect(readForm(big)).rejects.toMatchObject({ status: 413, code: "photo_too_large" });
    const json = new Request("http://localhost/api/reports", { method: "POST", body: "{}", headers: { "content-type": "application/json" } });
    await expect(readForm(json)).rejects.toMatchObject({ status: 415, code: "invalid_input" });
  });
});
