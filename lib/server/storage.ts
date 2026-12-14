import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isOnVercel, isProductionDeployment } from "./env";
import { HttpError } from "./http";

/**
 * Where citizen photos are kept (docs/backend-plan.md, section 10).
 *
 *   development  files on this machine, in PHOTO_DIR (default .data/photos),
 *                served by app/api/photos/[name]
 *   Vercel       not yet: its filesystem keeps nothing. Vercel Blob comes with
 *                the production setup.
 *   production   refuses every citizen photo until faces and number plates are
 *                blurred before storing ("Wajib sebelum rilis" in the plan).
 *
 * A stored photo is known by its key in reports.photo_key and
 * fix_confirmations.photo_key. Seed photos are plain paths (/mock/...).
 *
 * The file calls carry a turbopackIgnore comment: they run in development
 * only, and without the comment the build traces the whole project into every
 * server function, because the folder is only known at run time.
 */

const LOCAL = "local/";
/** 16 random bytes in base64url: unguessable, so a photo is only found through its report. */
const LOCAL_NAME = /^[A-Za-z0-9_-]{22}\.jpg$/;

export const PHOTOS_DISABLED_MESSAGE =
  "Kirim foto belum dibuka di situs ini. Foto warga baru diterima setelah wajah dan plat nomor bisa disamarkan otomatis.";

export function photoDir(): string {
  return process.env.PHOTO_DIR?.trim() || join(process.cwd(), ".data", "photos");
}

const inPhotoDir = (name: string) => join(/*turbopackIgnore: true*/ photoDir(), name);

/** Throws in production: no citizen photo may be received there yet (not even to classify it). */
export function assertPhotosAccepted(): void {
  if (isProductionDeployment()) throw new HttpError(503, "photos_disabled", PHOTOS_DISABLED_MESSAGE);
}

/** Stores a processed photo (lib/server/photos.ts processPhoto) and returns its key. */
export async function savePhoto(jpeg: Buffer): Promise<string> {
  assertPhotosAccepted();
  if (isOnVercel()) throw new HttpError(503, "storage_unavailable", "Penyimpanan foto belum disiapkan di server ini.");
  const name = `${randomBytes(16).toString("base64url")}.jpg`;
  await mkdir(/*turbopackIgnore: true*/ photoDir(), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ inPhotoDir(name), jpeg, { flag: "wx" });
  return LOCAL + name;
}

/** Removes a stored photo whose row was never written. Seed paths are left alone. */
export async function deletePhoto(key: string): Promise<void> {
  const name = key.startsWith(LOCAL) ? key.slice(LOCAL.length) : null;
  if (name && LOCAL_NAME.test(name)) await rm(/*turbopackIgnore: true*/ inPhotoDir(name), { force: true });
}

/** The URL the browser loads for a stored key. Seed paths (and absolute URLs) pass through. */
export function photoUrl(key: string): string {
  return key.startsWith(LOCAL) ? `/api/photos/${key.slice(LOCAL.length)}` : key;
}

/** Deletes every uploaded photo in the local folder (npm run db:reset, local database only). Returns how many. */
export async function clearLocalPhotos(): Promise<number> {
  const names = await readdir(/*turbopackIgnore: true*/ photoDir()).catch(() => [] as string[]);
  const uploads = names.filter((n) => LOCAL_NAME.test(n));
  await Promise.all(uploads.map((n) => rm(/*turbopackIgnore: true*/ inPhotoDir(n), { force: true })));
  return uploads.length;
}

/** A local photo by file name, for app/api/photos/[name]. Null when unknown, malformed or on Vercel. */
export async function readLocalPhoto(name: string): Promise<Buffer | null> {
  if (isOnVercel() || !LOCAL_NAME.test(name)) return null;
  try {
    return await readFile(/*turbopackIgnore: true*/ inPhotoDir(name));
  } catch {
    return null;
  }
}
