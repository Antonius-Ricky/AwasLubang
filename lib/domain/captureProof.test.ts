import { describe, expect, it } from "vitest";
import { checkCaptureFreshness, checkCaptureProof, MAX_CAPTURE_AGE_MS, MAX_CAPTURE_ACCURACY_M, MAX_PIN_FROM_CAPTURE_M, toCaptureProof } from "./captureProof";

const at = { lat: -6.90808, lng: 107.6105 };
/** `m` metres north of `at` (turf's sphere). */
const north = (m: number) => ({ lat: at.lat + m / 111_195.08, lng: at.lng });
const proof = (o: Partial<ReturnType<typeof toCaptureProof>> = {}) => ({
  ...toCaptureProof({ ...at, accuracy: 8, takenAt: 1_000 }, 61_000),
  ...o,
});

describe("toCaptureProof", () => {
  it("sends an age, not the phone's clock, and never a negative one", () => {
    expect(toCaptureProof({ ...at, accuracy: 7.6, takenAt: 1_000 }, 61_000)).toEqual({
      capture_lat: at.lat,
      capture_lng: at.lng,
      capture_accuracy: 8,
      capture_age_ms: 60_000,
    });
    expect(toCaptureProof({ ...at, accuracy: 5, takenAt: 5_000 }, 1_000).capture_age_ms).toBe(0);
  });
});

describe("checkCaptureProof", () => {
  it("accepts a fresh, accurate photo pinned on the hole a few metres away", () => {
    expect(checkCaptureProof(proof(), north(12))).toBeNull();
    expect(checkCaptureProof(proof({ capture_age_ms: MAX_CAPTURE_AGE_MS, capture_accuracy: MAX_CAPTURE_ACCURACY_M }), north(MAX_PIN_FROM_CAPTURE_M - 1))).toBeNull();
  });

  it("refuses an old photo, a weak GPS fix, and a pin moved away from the photo", () => {
    expect(checkCaptureProof(proof({ capture_age_ms: MAX_CAPTURE_AGE_MS + 1 }), at)?.code).toBe("capture_too_old");
    expect(checkCaptureProof(proof({ capture_accuracy: MAX_CAPTURE_ACCURACY_M + 1 }), at)?.code).toBe("capture_inaccurate");
    expect(checkCaptureProof(proof(), north(MAX_PIN_FROM_CAPTURE_M + 1))?.code).toBe("pin_too_far");
  });
});

describe("checkCaptureFreshness (fix confirmations: the position is the capture point)", () => {
  it("checks age and accuracy only", () => {
    expect(checkCaptureFreshness({ capture_accuracy: 8, capture_age_ms: 60_000 })).toBeNull();
    expect(checkCaptureFreshness({ capture_accuracy: 8, capture_age_ms: MAX_CAPTURE_AGE_MS + 1 })?.code).toBe("capture_too_old");
    expect(checkCaptureFreshness({ capture_accuracy: MAX_CAPTURE_ACCURACY_M + 1, capture_age_ms: 0 })?.code).toBe("capture_inaccurate");
  });
});
