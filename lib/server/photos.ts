import sharp from "sharp";
import { HttpError } from "./http";

/**
 * Citizen photos on the server (docs/backend-plan.md, sections 6 and 10).
 *
 * The browser shrinks photos to a 1600 px JPEG before sending them
 * (lib/utils/image.ts), but nothing it sends is trusted: the type is read from
 * the file's first bytes, and every photo is decoded and re-encoded here. That
 * also drops EXIF, which holds the GPS position and the phone model.
 */

/**
 * Largest photo the server reads. Vercel refuses request bodies over 4.5 MB
 * before our code runs; below that the citizen gets this server's message.
 * A compressed photo is usually far smaller. What comes close is a file the
 * browser could not compress, mostly HEIC on desktop browsers.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** Longest edge of a stored photo, as lib/utils/image.ts compresses in the browser. */
export const MAX_EDGE_PX = 1600;

/** Refuses decompression bombs (same limit as ml/service). */
const MAX_INPUT_PIXELS = 40_000_000;
const MIN_EDGE_PX = 32;

export type ImageKind = "jpeg" | "png" | "webp" | "heic";

export type UploadedPhoto = {
  bytes: Buffer;
  /** File name as sent: the development classifier reads it. Never stored. */
  name: string;
  kind: Exclude<ImageKind, "heic">;
};

export const HEIC_MESSAGE =
  "Foto HEIC belum bisa diproses. Kirim dalam format JPG: di iPhone, buka Pengaturan > Kamera > Format, pilih Paling Kompatibel, lalu foto ulang.";

export const photoTooLarge = () =>
  new HttpError(413, "photo_too_large", `Ukuran foto maksimal ${MAX_UPLOAD_BYTES / 1024 / 1024} MB. Coba foto lain atau kecilkan dulu.`);

/** ISO-BMFF brands of HEIC/HEIF photos (iPhone). AVIF uses the same container with its own brands. */
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

/** The image type from the file's magic bytes; null for anything else (SVG, PDF, AVIF, ...). */
export function sniffImage(bytes: Uint8Array): ImageKind | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "png";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "webp";
  if (ascii(bytes, 4, 8) === "ftyp") {
    // ftyp box: size (4) "ftyp" (4) major brand (4) minor version (4) compatible brands (4 each).
    const size = Math.min(((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0, bytes.length, 64);
    const brands = [ascii(bytes, 8, 12)];
    for (let at = 16; at + 4 <= size; at += 4) brands.push(ascii(bytes, at, at + 4));
    if (brands.some((b) => AVIF_BRANDS.has(b))) return null;
    if (brands.some((b) => HEIC_BRANDS.has(b))) return "heic";
  }
  return null;
}

/**
 * The `photo` field of a multipart form: present, small enough, and a JPEG,
 * PNG or WebP by content. HEIC gets its own message: sharp cannot decode it
 * (its HEVC codec is not bundled), so the citizen is told how to send a JPG.
 */
export async function readPhoto(form: FormData, field = "photo"): Promise<UploadedPhoto> {
  const file = form.get(field);
  if (file === null || typeof file === "string" || file.size === 0) {
    throw new HttpError(400, "photo_required", "Foto belum dilampirkan.");
  }
  if (file.size > MAX_UPLOAD_BYTES) throw photoTooLarge();

  const bytes = Buffer.from(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (kind === "heic") throw new HttpError(415, "heic_not_supported", HEIC_MESSAGE);
  if (kind === null) throw new HttpError(415, "unsupported_photo", "Format foto tidak didukung. Gunakan JPG, PNG, atau WEBP.");
  return { bytes, name: file.name, kind };
}

/**
 * The photo as it is stored and classified: turned upright, at most
 * MAX_EDGE_PX on its longest edge, re-encoded as JPEG with no metadata
 * (sharp keeps none unless asked to).
 */
export async function processPhoto(bytes: Buffer): Promise<Buffer> {
  const options = { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" } as const;
  try {
    const { width = 0, height = 0 } = await sharp(bytes, options).metadata();
    if (Math.min(width, height) < MIN_EDGE_PX) throw new HttpError(422, "invalid_photo", "Foto terlalu kecil. Coba foto lain.");
    return await sharp(bytes, options)
      .rotate()
      .resize({ width: MAX_EDGE_PX, height: MAX_EDGE_PX, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(422, "invalid_photo", "Foto tidak bisa dibaca. Coba foto lain.");
  }
}

/**
 * A 64-bit difference hash (dHash) of a processed photo: the photo shrunk to
 * 9x8 grey pixels, one bit per neighbour pair (is the right one brighter?).
 * Re-encoding and resizing barely change it, so the same photo sent again,
 * even recompressed, lands within a few bits (lib/domain/reportHold.ts
 * samePhoto). Cropping or mirroring does change it: this catches lazy reuse,
 * not a determined forger. Signed, to fit Postgres bigint.
 */
export async function photoFingerprint(jpeg: Buffer): Promise<bigint> {
  const px = await sharp(jpeg).greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let hash = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) hash = (hash << 1n) | (px[y * 9 + x]! < px[y * 9 + x + 1]! ? 1n : 0n);
  }
  return BigInt.asIntN(64, hash);
}
