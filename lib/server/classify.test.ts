import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockClassify } from "@/lib/mock/classifier";
import { classifyPhoto, MOCK_MODEL_VERSION } from "./classify";
import { HttpError } from "./http";

const photo = { jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xd9]), name: "lubang-parah.jpg" };

const serviceBody = {
  is_road: true,
  road_confidence: 0.91,
  detections: [{ type: "pothole", confidence: 0.82, bbox: [0.31, 0.4, 0.22, 0.18] }],
  severity: "moderate",
  danger_level: "medium",
  needs_human_review: false,
  rejection_reason: null,
  repair_verdict: null,
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function refusal(promise: Promise<unknown>) {
  const e = await promise.then(
    () => null,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(HttpError);
  return { status: (e as HttpError).status, code: (e as HttpError).code, message: (e as HttpError).message };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("classifyPhoto without an ML service", () => {
  beforeEach(() => vi.stubEnv("CLASSIFY_URL", ""));

  it("uses the file-name mock in development, as mock mode does", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    expect(await classifyPhoto(photo, "report")).toEqual({ result: mockClassify(photo.name, "report"), modelVersion: MOCK_MODEL_VERSION });
    expect((await classifyPhoto({ ...photo, name: "bukan-jalan.jpg" }, "fix_confirmation")).result.is_road).toBe(false);
  });

  it("refuses in production: the mock must never judge a real photo", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await refusal(classifyPhoto(photo, "report"))).toMatchObject({ status: 503, code: "classifier_unavailable" });
  });
});

describe("classifyPhoto with the ML service", () => {
  beforeEach(() => {
    vi.stubEnv("CLASSIFY_URL", "http://ml.local:8000/");
    vi.stubEnv("CLASSIFY_KEY", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("sends the processed photo, not the citizen's file name, and reads the result", async () => {
    vi.stubEnv("CLASSIFY_KEY", "shared-secret");
    const fetchMock = vi.fn(async (..._args: unknown[]) => json({ ...serviceBody, model_version: "yolo-rdd-v3" }));
    vi.stubGlobal("fetch", fetchMock);

    const { result, modelVersion } = await classifyPhoto(photo, "fix_confirmation");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://ml.local:8000/classify");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "X-Classify-Key": "shared-secret" });
    const sent = init.body as FormData;
    const file = sent.get("photo") as File;
    expect([file.name, file.type, file.size]).toEqual(["photo.jpg", "image/jpeg", photo.jpeg.length]);
    expect(sent.get("context")).toBe("fix_confirmation");

    // null optional fields are left out, as the mock leaves them out.
    expect(result).toEqual({
      is_road: true,
      road_confidence: 0.91,
      detections: [{ type: "pothole", confidence: 0.82, bbox: [0.31, 0.4, 0.22, 0.18] }],
      severity: "moderate",
      danger_level: "medium",
      needs_human_review: false,
    });
    expect(modelVersion).toBe("yolo-rdd-v3");
  });

  it("sends no key header when none is set, and names the version when the service does not", async () => {
    const fetchMock = vi.fn(async (..._args: unknown[]) => json({ ...serviceBody, repair_verdict: "repaired" }));
    vi.stubGlobal("fetch", fetchMock);
    const { result, modelVersion } = await classifyPhoto(photo, "fix_confirmation");
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].headers).toEqual({});
    expect(result.repair_verdict).toBe("repaired");
    expect(modelVersion).toBe("ml-service");
  });

  it("passes the service's own explanation of a bad photo on to the citizen", async () => {
    vi.stubGlobal("fetch", async () => json({ code: "invalid_image", message: "Gambar tidak bisa dibaca." }, 422));
    expect(await refusal(classifyPhoto(photo, "report"))).toEqual({ status: 422, code: "invalid_image", message: "Gambar tidak bisa dibaca." });
  });

  it("hides other service failures behind a 502", async () => {
    vi.stubGlobal("fetch", async () => json({ code: "model_error", message: "CUDA out of memory" }, 500));
    const failed = await refusal(classifyPhoto(photo, "report"));
    expect(failed).toMatchObject({ status: 502, code: "classify_failed" });
    expect(failed.message).not.toContain("CUDA");

    vi.stubGlobal("fetch", async () => json({ ...serviceBody, severity: "catastrophic" }));
    expect(await refusal(classifyPhoto(photo, "report"))).toMatchObject({ status: 502, code: "invalid_response" });

    vi.stubGlobal("fetch", async () => new Response("<html>Bad gateway</html>", { status: 200 }));
    expect(await refusal(classifyPhoto(photo, "report"))).toMatchObject({ status: 502, code: "invalid_response" });
  });

  it("answers 503 when the service cannot be reached and 504 when it is too slow", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    expect(await refusal(classifyPhoto(photo, "report"))).toMatchObject({ status: 503, code: "classifier_unreachable" });

    vi.stubGlobal("fetch", async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    expect(await refusal(classifyPhoto(photo, "report"))).toMatchObject({ status: 504, code: "timeout" });
  });
});
