import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "./http";
import { assertPhotosAccepted, clearLocalPhotos, deletePhoto, photoUrl, readLocalPhoto, savePhoto } from "./storage";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "awaslubang-photos-"));
  vi.stubEnv("PHOTO_DIR", dir);
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

function refusal(run: () => unknown) {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(HttpError);
    return { status: (e as HttpError).status, code: (e as HttpError).code };
  }
  throw new Error("expected an HttpError");
}

describe("local photo storage", () => {
  it("saves a photo under a random name, serves it by that name and deletes it", async () => {
    const key = await savePhoto(jpeg);
    expect(key).toMatch(/^local\/[A-Za-z0-9_-]{22}\.jpg$/);
    const name = key.slice("local/".length);
    expect(photoUrl(key)).toBe(`/api/photos/${name}`);
    expect((await readLocalPhoto(name))?.equals(jpeg)).toBe(true);
    expect(await savePhoto(jpeg)).not.toBe(key);

    await deletePhoto(key);
    expect(await readLocalPhoto(name)).toBeNull();
  });

  it("leaves seed photos alone and never reads outside the photo folder", async () => {
    expect(photoUrl("/mock/lubang-1.svg")).toBe("/mock/lubang-1.svg");
    await writeFile(join(dir, "secret.txt"), "DEVICE_SALT=...");
    for (const name of ["../.env", "secret.txt", "..%2F.env", "a".repeat(22) + ".png"]) expect(await readLocalPhoto(name)).toBeNull();
    await deletePhoto("/mock/lubang-1.svg");
    await deletePhoto("local/../secret.txt");
    expect(await readdir(dir)).toContain("secret.txt");
  });

  it("clears uploaded photos for db:reset, and nothing else in the folder", async () => {
    await savePhoto(jpeg);
    await savePhoto(jpeg);
    await writeFile(join(dir, "README.txt"), "keep me");
    expect(await clearLocalPhotos()).toBe(2);
    expect(await readdir(dir)).toEqual(["README.txt"]);
  });
});

describe("photos by deployment", () => {
  it("refuses every citizen photo in production until faces and plates are blurred", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(refusal(() => assertPhotosAccepted())).toEqual({ status: 503, code: "photos_disabled" });
    await expect(savePhoto(jpeg)).rejects.toMatchObject({ status: 503, code: "photos_disabled" });
  });

  it("keeps photos locally with a .env.local pulled from Vercel (VERCEL=1, VERCEL_ENV=development)", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "development");
    const key = await savePhoto(jpeg);
    expect(await readLocalPhoto(key.slice("local/".length))).not.toBeNull();
  });

  it("accepts photos on a preview deployment but has nowhere to keep them yet", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(() => assertPhotosAccepted()).not.toThrow();
    await expect(savePhoto(jpeg)).rejects.toMatchObject({ status: 503, code: "storage_unavailable" });
    expect(await readLocalPhoto("a".repeat(22) + ".jpg")).toBeNull();
  });
});
