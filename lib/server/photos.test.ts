import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { HttpError } from "./http";
import { bitCount, isDistinctive, samePhoto } from "@/lib/domain/reportHold";
import { MAX_EDGE_PX, MAX_UPLOAD_BYTES, photoFingerprint, processPhoto, readPhoto, sniffImage } from "./photos";

const bytes = (...parts: (string | number[])[]) =>
  Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p))));

/** ISO-BMFF header: size, "ftyp", major brand, minor version, compatible brands. */
const ftyp = (major: string, ...compatible: string[]) => {
  const size = 16 + compatible.length * 4;
  return bytes([0, 0, 0, size], "ftyp", major, [0, 0, 0, 0], compatible.join(""), "\0".repeat(16));
};

const image = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 120, g: 110, b: 100 } } });

const form = (file?: File) => {
  const f = new FormData();
  if (file) f.set("photo", file);
  return f;
};

async function refusal(promise: Promise<unknown>) {
  const e = await promise.then(
    () => null,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(HttpError);
  return { status: (e as HttpError).status, code: (e as HttpError).code, message: (e as HttpError).message };
}

describe("sniffImage", () => {
  it("reads the type from the content, not the name or the browser's type", () => {
    expect(sniffImage(bytes([0xff, 0xd8, 0xff, 0xe0], "\0".repeat(12)))).toBe("jpeg");
    expect(sniffImage(bytes("\x89PNG\r\n\x1a\n", "\0".repeat(8)))).toBe("png");
    expect(sniffImage(bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "))).toBe("webp");
  });

  it("recognises HEIC by its brands, but not AVIF in the same container", () => {
    expect(sniffImage(ftyp("heic", "mif1", "heic"))).toBe("heic");
    expect(sniffImage(ftyp("mif1", "heic"))).toBe("heic");
    expect(sniffImage(ftyp("avif", "mif1", "miaf"))).toBeNull();
    expect(sniffImage(ftyp("mif1", "avif"))).toBeNull();
  });

  it("refuses everything else", () => {
    expect(sniffImage(bytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(bytes("%PDF-1.7", "\0".repeat(8)))).toBeNull();
    expect(sniffImage(bytes([0xff, 0xd8]))).toBeNull();
  });
});

describe("readPhoto", () => {
  it("returns the bytes, the type and the file name of a real image", async () => {
    const jpeg = await image(64, 48).jpeg().toBuffer();
    const photo = await readPhoto(form(new File([new Uint8Array(jpeg)], "lubang-parah.jpg", { type: "image/jpeg" })));
    expect(photo.kind).toBe("jpeg");
    expect(photo.name).toBe("lubang-parah.jpg");
    expect(photo.bytes.equals(jpeg)).toBe(true);
  });

  it("asks for a photo when there is none", async () => {
    expect(await refusal(readPhoto(form()))).toMatchObject({ status: 400, code: "photo_required" });
    expect(await refusal(readPhoto(form(new File([], "kosong.jpg"))))).toMatchObject({ status: 400, code: "photo_required" });
  });

  it("refuses a photo over the upload limit", async () => {
    const big = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "besar.jpg", { type: "image/jpeg" });
    expect(await refusal(readPhoto(form(big)))).toMatchObject({ status: 413, code: "photo_too_large" });
  });

  it("explains HEIC instead of failing silently", async () => {
    const heic = new File([new Uint8Array(ftyp("heic", "mif1", "heic"))], "IMG_0001.HEIC", { type: "image/heic" });
    const r = await refusal(readPhoto(form(heic)));
    expect(r).toMatchObject({ status: 415, code: "heic_not_supported" });
    expect(r.message).toContain("JPG");
  });

  it("refuses an SVG even when the browser calls it an image", async () => {
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], "lubang.svg", { type: "image/svg+xml" });
    expect(await refusal(readPhoto(form(svg)))).toMatchObject({ status: 415, code: "unsupported_photo" });
  });
});

describe("processPhoto", () => {
  it("turns the photo upright, shrinks it and drops EXIF (GPS, phone model)", async () => {
    const input = await image(2400, 1800)
      .jpeg()
      .withExif({ IFD0: { Make: "TestPhone", Model: "X1" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "6/1 54/1 2900/100" } })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect((await sharp(input).metadata()).exif?.toString("latin1")).toContain("TestPhone");

    const out = await processPhoto(input);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    // Orientation 6 means "rotate 90°": the stored photo is portrait, longest edge MAX_EDGE_PX.
    expect([meta.width, meta.height]).toEqual([1200, MAX_EDGE_PX]);
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    expect(out.toString("latin1")).not.toContain("TestPhone");
  });

  it("stores PNG and WebP as JPEG and never enlarges a small photo", async () => {
    for (const encoded of [await image(800, 600).png().toBuffer(), await image(800, 600).webp().toBuffer()]) {
      const meta = await sharp(await processPhoto(encoded)).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 800, 600]);
    }
  });

  it("refuses a tiny or broken image", async () => {
    expect(await refusal(processPhoto(await image(16, 16).jpeg().toBuffer()))).toMatchObject({ status: 422, code: "invalid_photo" });
    const broken = bytes([0xff, 0xd8, 0xff, 0xe0], "this is not really a jpeg file at all");
    expect(await refusal(processPhoto(broken))).toMatchObject({ status: 422, code: "invalid_photo" });
  });
});

/** A photo with detail: a grid of grey blocks whose brightness depends on `seed`. */
async function textured(seed: number, width = 1200, height = 900): Promise<Buffer> {
  const cols = 12;
  const rows = 9;
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = Math.floor((y * rows) / height) * cols + Math.floor((x * cols) / width);
      const v = (cell * 97 + seed * 61) % 256;
      raw.fill(v, (y * width + x) * 3, (y * width + x) * 3 + 3);
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
}

describe("photoFingerprint", () => {
  it("stays within a few bits when the same photo is recompressed and resized", async () => {
    const original = await textured(1);
    const again = await sharp(original).resize(800).jpeg({ quality: 60 }).toBuffer();
    const [a, b] = await Promise.all([photoFingerprint(await processPhoto(original)), photoFingerprint(await processPhoto(again))]);
    expect(isDistinctive(a)).toBe(true);
    expect(samePhoto(a, b)).toBe(true);
  });

  it("tells different photos apart", async () => {
    const [a, b] = await Promise.all([photoFingerprint(await textured(1)), photoFingerprint(await textured(2))]);
    expect(bitCount(a ^ b)).toBeGreaterThan(8);
    expect(samePhoto(a, b)).toBe(false);
  });

  it("never matches a flat photo, which carries no detail", async () => {
    const flat = await photoFingerprint(await image(640, 480).jpeg().toBuffer());
    expect(isDistinctive(flat)).toBe(false);
    expect(samePhoto(flat, flat)).toBe(false);
  });
});
