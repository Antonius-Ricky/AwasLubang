/**
 * Write API check against the LOCAL database:  npm run db:write-check
 *
 * Sends what the browser sends (multipart forms with X-Device-Id) to the route
 * handlers in app/api, inside this process, and compares every answer with
 * what the mock gives for the same steps: new reports, "Saya juga kena", fix
 * confirmations up to "Diperbaiki", and "Disengketakan" after an agency claim.
 * It also checks that stored photos carry no EXIF, that a refused request
 * leaves no photo behind, that one device cannot confirm twice even with two
 * requests at once, and the rate limits.
 *
 * Classifies with the file-name mock (CLASSIFY_URL is ignored here) and keeps
 * photos in a temporary folder. Uses random test devices, and removes its
 * reports, supports, confirmations, photos and rate-limit counters at the end,
 * also when a check fails. Refuses any database that is not on this machine.
 */
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import sharp from "sharp";
import type { CitizenVerdict, FixConfirmationResult, Report, UpvoteResult } from "@/lib/types";
import { toCaptureProof } from "@/lib/domain/captureProof";
import { mockClassify } from "@/lib/mock/classifier";
import { REGIONS } from "@/lib/mock/geo";
import * as mock from "@/lib/mock/store";
import { MOCK_MODEL_VERSION } from "@/lib/server/classify";
import { closeDb, getDb } from "@/lib/server/db/client";
import { fixConfirmations, rateLimits, reports, upvotes } from "@/lib/server/db/schema";
import { deviceSalt, hashDeviceId } from "@/lib/server/device";
import { HttpError, networkHash } from "@/lib/server/http";
import { enforceRateLimit, RATE_LIMITS, windowStart } from "@/lib/server/rateLimit";
import { getReport } from "@/lib/server/reports";
import { POST as postClassify } from "@/app/api/classify/route";
import { GET as getPhoto } from "@/app/api/photos/[name]/route";
import { POST as postReport } from "@/app/api/reports/route";
import { POST as postFixConfirmation } from "@/app/api/reports/[id]/fix-confirmations/route";
import { POST as postUpvote } from "@/app/api/reports/[id]/upvote/route";
import { describeDatabaseUrl, isLocalDatabaseUrl, loadLocalEnv, requireDatabaseUrl } from "./env";

const RUN = randomBytes(4).toString("hex");
const device = (role: string) => `wc-${RUN}-${role}`;
/** Documentation addresses (RFC 3849), new each run, so the counters are this run's own. */
const NETWORK = `2001:db8:${RUN.slice(0, 4)}::${RUN.slice(4)}`;
const NETWORK_2 = `2001:db8:${RUN.slice(0, 4)}::1:${RUN.slice(4)}`;

const devices = new Set<string>();
const createdIds = new Set<string>();
let photoDir = "";
let photo: Buffer;

const problems: string[] = [];
const ok = (label: string, detail = "") => console.log(`  ok   ${label}${detail ? `: ${detail}` : ""}`);
const bad = (label: string, detail: string) => {
  console.log(`  FAIL ${label}: ${detail}`);
  problems.push(label);
};
const check = (label: string, pass: boolean, failure: string, success = "") => (pass ? ok(label, success) : bad(label, failure));
const same = (label: string, server: string, mockSide: string, success = "") =>
  check(label, server === mockSide, `\n         server ${server}\n         mock   ${mockSide}`, success);

/* ---------------------------------------------------------------- requests */

type Answer = { status: number; body: unknown; headers: Headers };
const read = async (res: Response): Promise<Answer> => ({ status: res.status, body: await res.json(), headers: res.headers });
const field = (a: Answer, key: string) => (a.body as Record<string, unknown> | null)?.[key];
const brief = (a: Answer) => `${a.status} ${JSON.stringify(a.body).slice(0, 240)}`;

function post(path: string, who: string | null, body: FormData | null, network = NETWORK): Request {
  const headers: Record<string, string> = { "X-Forwarded-For": network };
  if (who) {
    headers["X-Device-Id"] = who;
    devices.add(who);
  }
  return new Request(`http://localhost/api${path}`, { method: "POST", headers, body });
}

/** A form as lib/api builds it: the photo, then String() of every field that is set. */
function photoForm(name: string, fields: Record<string, string | number | boolean | null | undefined>, bytes = photo, type = "image/jpeg") {
  const form = new FormData();
  form.set("photo", new File([new Uint8Array(bytes)], name, { type }));
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) form.set(k, String(v));
  return form;
}

const params = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });
const networkHashOf = (network: string) => networkHash(new Request("http://localhost/", { headers: { "X-Forwarded-For": network } }));

/* ------------------------------------------------------------- comparison */

function sortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (value === null || typeof value !== "object") return value;
  const obj = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(obj).sort().map((k) => [k, sortedKeys(obj[k])]));
}
/** JSON with sorted keys (jsonb does not keep key order). */
const canonical = (value: unknown) => JSON.stringify(sortedKeys(JSON.parse(JSON.stringify(value ?? null))));

/** Report fields that must agree; ids, photo URLs and times differ by design. */
const REPORT_FIELDS = [
  "status",
  "upvotes",
  "upvoted_by_me",
  "confirmed_by_me",
  "damage_type",
  "severity",
  "danger_level",
  "lat",
  "lng",
  "lane_position",
  "road_authority",
  "duration_estimate",
  "causes_accidents",
  "is_lit",
  "description",
  "needs_human_review",
  "review_reasons",
  "region_id",
  "region_name",
  "province_id",
  "claim_stale",
  "repair_progress",
] as const satisfies readonly (keyof Report)[];
const reportView = (r: Report) => canonical(Object.fromEntries(REPORT_FIELDS.map((k) => [k, r[k] ?? null])));

function fixView(r: FixConfirmationResult): string {
  if (!r.ok) return canonical({ ok: false, code: r.code, message: r.message, distance_m: "distance_m" in r ? r.distance_m : null });
  return canonical({
    ok: true,
    counted: r.counted,
    message: r.message,
    report: reportView(r.report),
    after_photo: r.report.after_photo_url !== null,
  });
}

/** North of a point by `m` metres, on turf's sphere (lib/domain/fixConfirmation.ts measures with turf). */
const north = (p: { lat: number; lng: number }, m: number) => ({ lat: p.lat + m / 111_195.08, lng: p.lng });

/* ------------------------------------------------------------------ steps */

const reportFields = (at: { lat: number; lng: number }) =>
  ({
    lat: at.lat,
    lng: at.lng,
    duration_estimate: "1_4w",
    causes_accidents: false,
    is_lit: false,
    road_authority: "regency_city",
    lane_position: "center",
    description: "  Uji tulis otomatis (db:write-check)  ",
  }) as const;

/** POST /reports and the same report in the mock. Null (after a FAIL) when the server refused. */
async function newReport(label: string, who: string, photoName: string, at: { lat: number; lng: number }, extra: { not_duplicate?: boolean } = {}) {
  const fields = { ...reportFields(at), ...extra };
  // Taken by the in-app camera 5 s ago, right at the pin (lib/domain/captureProof.ts).
  const capture = { lat: at.lat, lng: at.lng, accuracy: 8, takenAt: Date.now() - 5_000 };
  const answer = await read(await postReport(post("/reports", who, photoForm(photoName, { ...fields, ...toCaptureProof(capture) }))));
  if (answer.status !== 200) {
    bad(label, brief(answer));
    return null;
  }
  const server = answer.body as Report;
  createdIds.add(server.id);
  const mockSide = mock.createReport(
    { ...fields, photoName, photoUrl: `/mock/${photoName}`, classification: mockClassify(photoName, "report"), capture },
    who,
  );
  same(label, reportView(server), reportView(mockSide), `${server.id}: ${server.damage_type}, ${server.danger_level}, ${server.status}`);
  return { server, mock: mockSide };
}

type Pair = { server: Report; mock: Report };

/** Capture age and accuracy of an after photo taken `ageMs` ago (lib/domain/captureProof.ts). */
const fixCapture = (ageMs = 5_000) => ({ capture_accuracy: 8, capture_age_ms: ageMs });

async function confirm(pair: Pair, label: string, who: string, photoName: string, verdict: CitizenVerdict, metres: number) {
  const at = north(pair.server, metres);
  const answer = await read(
    await postFixConfirmation(
      post(`/reports/${pair.server.id}/fix-confirmations`, who, photoForm(photoName, { verdict, ...at, ...fixCapture() })),
      params({ id: pair.server.id }),
    ),
  );
  const mockSide = mock.submitFixConfirmation(pair.mock.id, who, { photoUrl: `/mock/${photoName}`, photoName, verdict, position: at });
  const server = answer.status === 200 ? (answer.body as FixConfirmationResult) : null;
  const shown = server ? (server.ok ? `${server.counted ? "counted" : "held for review"}, ${server.report.status}` : server.code) : "";
  same(`Fix confirmation: ${label}`, server ? fixView(server) : brief(answer), fixView(mockSide), shown);
  return server;
}

async function storedPhotos(): Promise<string[]> {
  return (await readdir(photoDir)).filter((n) => n.endsWith(".jpg")).sort();
}

async function referencedPhotos(): Promise<string[]> {
  const ids = [...createdIds];
  if (ids.length === 0) return [];
  const db = getDb();
  const keys = [
    ...(await db.select({ key: reports.photoKey }).from(reports).where(inArray(reports.id, ids))),
    ...(await db.select({ key: fixConfirmations.photoKey }).from(fixConfirmations).where(inArray(fixConfirmations.reportId, ids))),
  ];
  return keys
    .map((k) => k.key)
    .filter((k) => k.startsWith("local/"))
    .map((k) => k.slice("local/".length))
    .sort();
}

async function checks(): Promise<void> {
  const db = getDb();
  const reporter = device("reporter");
  const center = REGIONS[0]!.center;

  console.log("\nGuards (nothing is stored)");
  answered("POST /classify without X-Device-Id", await read(await postClassify(post("/classify", null, photoForm("lubang.jpg", {})))), 400, "device_required");
  const classified = await read(await postClassify(post("/classify", reporter, photoForm("lubang-parah.jpg", { context: "report" }))));
  same("POST /classify answers like the mock", classified.status === 200 ? canonical(classified.body) : brief(classified), canonical(mockClassify("lubang-parah.jpg", "report")));
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic\0\0\0\0mif1heic", "latin1"), Buffer.alloc(32)]);
  answered("HEIC photo", await read(await postClassify(post("/classify", reporter, photoForm("IMG_0001.HEIC", {}, heic, "image/heic")))), 415, "heic_not_supported");
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
  answered("SVG photo", await read(await postClassify(post("/classify", reporter, photoForm("lubang.svg", {}, svg, "image/svg+xml")))), 415, "unsupported_photo");
  const { road_authority: _, ...withoutAuthority } = reportFields(center);
  answered("POST /reports without road_authority", await read(await postReport(post("/reports", reporter, photoForm("lubang.jpg", withoutAuthority)))), 400, "invalid_input");
  const proof = (at: { lat: number; lng: number }, ageMs = 5_000) => toCaptureProof({ lat: at.lat, lng: at.lng, accuracy: 8, takenAt: Date.now() - ageMs });
  answered("POST /reports without capture proof", await read(await postReport(post("/reports", reporter, photoForm("lubang.jpg", reportFields(center))))), 400, "invalid_input");
  answered("POST /reports with a photo taken 2 hours ago", await read(await postReport(post("/reports", reporter, photoForm("lubang.jpg", { ...reportFields(center), ...proof(center, 2 * 3600_000) })))), 422, "capture_too_old");
  answered("POST /reports pinned 200 m from the photo", await read(await postReport(post("/reports", reporter, photoForm("lubang.jpg", { ...reportFields(center), ...proof(north(center, 200)) })))), 422, "pin_too_far");
  answered("POST /reports with a photo that is not a road", await read(await postReport(post("/reports", reporter, photoForm("bukan-jalan.jpg", { ...reportFields(center), ...proof(center) })))), 422, "not_road");
  const leftover = await db.select({ id: reports.id }).from(reports).where(eq(reports.deviceHash, hashDeviceId(reporter)));
  check("Refused requests stored nothing", leftover.length === 0 && (await storedPhotos()).length === 0, `${leftover.length} report(s), ${(await storedPhotos()).length} photo(s)`);

  console.log("\nNew report");
  const r1 = await newReport("POST /reports matches the mock", reporter, "lubang-parah.jpg", north(center, 15));
  if (!r1) return;
  const name = /^\/api\/photos\/([A-Za-z0-9_-]{22}\.jpg)$/.exec(r1.server.photo_url)?.[1];
  if (!name) bad("Photo URL", r1.server.photo_url);
  else {
    const served = await getPhoto(new Request(`http://localhost${r1.server.photo_url}`), params({ name }));
    const bytes = Buffer.from(await served.arrayBuffer());
    const meta = await sharp(bytes).metadata();
    check(
      "Stored photo is served as a JPEG without EXIF (GPS, phone)",
      served.status === 200 && served.headers.get("content-type") === "image/jpeg" && meta.format === "jpeg" && !meta.exif && !bytes.includes("WriteCheckPhone"),
      `status ${served.status}, ${meta.format}, EXIF ${meta.exif?.length ?? 0} bytes`,
      `${meta.width}x${meta.height}, ${bytes.length} bytes`,
    );
  }
  const [row] = await db.select().from(reports).where(eq(reports.id, r1.server.id));
  check(
    "Report row keeps the server's own classification and only a hashed device id",
    row !== undefined &&
      canonical(row.classification) === canonical(mockClassify("lubang-parah.jpg", "report")) &&
      row.modelVersion === MOCK_MODEL_VERSION &&
      row.deviceHash === hashDeviceId(reporter) &&
      !JSON.stringify(row).includes(reporter),
    JSON.stringify({ model_version: row?.modelVersion, device_hash: row?.deviceHash?.slice(0, 12) }),
    `model_version ${row?.modelVersion}`,
  );

  console.log("\nSaya juga kena");
  const supports: [string, string][] = [
    ["another device supports", device("a")],
    ["it takes the support back", device("a")],
    ["the reporter takes back the first support", reporter],
    ["the reporter supports again", reporter],
  ];
  for (const [label, who] of supports) {
    const answer = await read(await postUpvote(post(`/reports/${r1.server.id}/upvote`, who, null), params({ id: r1.server.id })));
    const m = mock.toggleUpvote(r1.mock.id, who);
    const view = (u: UpvoteResult) => `${u.upvotes} support(s), mine ${u.upvoted_by_me}`;
    same(`Support: ${label}`, answer.status === 200 ? view(answer.body as UpvoteResult) : brief(answer), view(m), view(m));
  }
  const missing = `AL-WRITECHECK${RUN.toUpperCase()}`;
  answered("Support for a report that does not exist", await read(await postUpvote(post(`/reports/${missing}/upvote`, device("a"), null), params({ id: missing }))), 404, "not_found");
  const tapTwice = await Promise.all(
    [1, 2].map(async () => read(await postUpvote(post(`/reports/${r1.server.id}/upvote`, device("b"), null), params({ id: r1.server.id })))),
  );
  const counter = (await db.execute(sql`select upvotes, (select count(*) from upvotes where report_id = ${r1.server.id})::int as rows from reports where id = ${r1.server.id}`))
    .rows[0] as { upvotes: number; rows: number };
  const mine = tapTwice.map((a) => field(a, "upvoted_by_me")).sort();
  check(
    "Two taps at once from one device: on, then off",
    tapTwice.every((a) => a.status === 200) && JSON.stringify(mine) === "[false,true]" && counter.upvotes === 1 && counter.rows === 1,
    `${tapTwice.map(brief).join(" | ")}; counter ${counter.upvotes}, rows ${counter.rows}`,
    `counter ${counter.upvotes} = ${counter.rows} row(s)`,
  );

  console.log("\nDuplicates and held reports");
  check(
    "A first report from a new device is held for a moderator",
    r1.server.needs_human_review && (r1.server.review_reasons ?? []).includes("new_device"),
    JSON.stringify(r1.server.review_reasons),
    JSON.stringify(r1.server.review_reasons),
  );
  const spot = { lat: r1.server.lat, lng: r1.server.lng };
  const dupe = await read(await postReport(post("/reports", device("dupe"), photoForm("lubang.jpg", { ...reportFields(spot), ...proof(spot) }))));
  const mockDupe = (() => {
    try {
      mock.createReport({ ...reportFields(spot), photoName: "lubang.jpg", photoUrl: "/mock/lubang.jpg", classification: mockClassify("lubang.jpg", "report"), capture: { ...spot, accuracy: 8, takenAt: Date.now() } }, device("dupe"));
      return "filed";
    } catch (e) {
      return e instanceof mock.MockDuplicateError ? e.code : String(e);
    }
  })();
  answered("A second report on the same spot without \"Bukan yang sama\" is refused", dupe, 409, "duplicate");
  same("The mock refuses it too", String(field(dupe, "code")), mockDupe);
  const another = await newReport("With \"Bukan yang sama\" it is filed but held", device("dupe"), "lubang.jpg", spot, { not_duplicate: true });
  check(
    "Held as a near-duplicate",
    (another?.server.review_reasons ?? []).includes("near_duplicate"),
    JSON.stringify(another?.server.review_reasons),
    JSON.stringify(another?.server.review_reasons),
  );

  // A photo with detail (a flat one is never matched): sent at one place, then again 400 m away by someone else.
  const detailed = await sharp(
    Buffer.from(Array.from({ length: 64 * 48 * 3 }, (_, i) => ((Math.floor(i / 3) % 64) * 37 + Math.floor(i / 192) * 53) % 256)),
    { raw: { width: 64, height: 48, channels: 3 } },
  )
    .resize(1200, 900, { kernel: "nearest" })
    .jpeg()
    .toBuffer();
  const far = north(center, 1200);
  const farther = north(center, 1600);
  const firstUse = await read(await postReport(post("/reports", device("photo-a"), photoForm("lubang.jpg", { ...reportFields(far), ...proof(far) }, detailed))));
  const reuse = await read(await postReport(post("/reports", device("photo-b"), photoForm("lubang.jpg", { ...reportFields(farther), ...proof(farther) }, detailed))));
  for (const a of [firstUse, reuse]) if (a.status === 200) createdIds.add(String(field(a, "id")));
  const reasonsOf = (a: Answer) => (field(a, "review_reasons") as string[] | undefined) ?? [];
  check(
    "The same photo sent again from 400 m away is held as reused",
    firstUse.status === 200 && reuse.status === 200 && !reasonsOf(firstUse).includes("photo_reused") && reasonsOf(reuse).includes("photo_reused"),
    `${brief(firstUse)} / ${brief(reuse)}`,
    JSON.stringify(reasonsOf(reuse)),
  );

  console.log("\nFix confirmations up to Diperbaiki");
  await confirm(r1, "too far away (120 m)", device("c"), "sudah-diperbaiki.jpg", "repaired", 120);
  answered(
    "Fix confirmation with an after photo taken 2 hours ago",
    await read(
      await postFixConfirmation(
        post(`/reports/${r1.server.id}/fix-confirmations`, device("c"), photoForm("sudah-tambal.jpg", { verdict: "repaired", ...north(r1.server, 5), ...fixCapture(2 * 3600_000) })),
        params({ id: r1.server.id }),
      ),
    ),
    422,
    "capture_too_old",
  );
  await confirm(r1, "the photo is not a road", device("c"), "bukan-jalan.jpg", "repaired", 5);
  await confirm(r1, "first citizen says repaired", device("c"), "sudah-tambal.jpg", "repaired", 5);
  await confirm(r1, "the same device again", device("c"), "sudah-tambal.jpg", "repaired", 5);
  await confirm(r1, "an unclear photo waits for review", device("d"), "ragu.jpg", "repaired", 5);
  await confirm(r1, "a photo that contradicts the choice", device("e"), "masih-rusak.jpg", "repaired", 5);
  const second = await confirm(r1, "second citizen without an agency claim waits for a moderator", device("f"), "mulus.jpg", "repaired", 5);
  check(
    "Two citizens alone are not Diperbaiki",
    second?.ok === true && second.report.status === "repair_reported",
    second?.ok ? second.report.status : "refused",
    "repair_reported",
  );
  // The agency claims afterwards (set in the database, as for the second report below): claim plus 2 citizens is Diperbaiki.
  await db.update(reports).set({ officialFixClaimedAt: sql`now()` }).where(eq(reports.id, r1.server.id));
  mock.claimOfficialFix(r1.mock.id, reporter);
  const fixed = await getReport(r1.server.id, hashDeviceId(reporter));
  same("A claim plus 2 citizens is Diperbaiki", fixed?.status ?? "missing", mock.getReport(r1.mock.id, reporter)?.status ?? "missing", fixed?.status);
  await confirm(r1, "a confirmation after Diperbaiki", device("g"), "sudah-tambal.jpg", "repaired", 5);
  const after = fixed?.after_photo_url ?? null;
  check("The after photo is the first counted confirmation's", after !== null && after.startsWith("/api/photos/"), String(after), String(after));
  const filed = await db
    .select({ device: fixConfirmations.deviceHash, review: fixConfirmations.reviewStatus })
    .from(fixConfirmations)
    .where(eq(fixConfirmations.reportId, r1.server.id));
  const review = (role: string) => filed.find((f) => f.device === hashDeviceId(device(role)))?.review ?? "missing";
  const reviews = ["c", "d", "e", "f"].map((role) => `${role}:${review(role)}`).join(" ");
  check("Held confirmations are filed for review", reviews === "c:none d:pending e:pending f:none", reviews, reviews);

  console.log("\nDisengketakan after an agency claim");
  const r2 = await newReport("Second report", reporter, "lubang.jpg", north(center, 400));
  if (r2) {
    // Agency claims get their endpoint with staff login (Phase 3): set the claim in the database for now.
    await db.update(reports).set({ officialFixClaimedAt: sql`now()` }).where(eq(reports.id, r2.server.id));
    mock.claimOfficialFix(r2.mock.id, reporter);
    const claimed = await getReport(r2.server.id, hashDeviceId(reporter));
    same("A claim alone is not Diperbaiki", claimed?.status ?? "missing", mock.getReport(r2.mock.id, reporter)?.status ?? "missing", claimed?.status);
    await confirm(r2, "first citizen says still damaged", device("h"), "masih-rusak.jpg", "still_damaged", 8);
    await confirm(r2, "second citizen makes it Disengketakan", device("i"), "masih-rusak.jpg", "still_damaged", 8);
  }

  console.log("\nOne confirmation per device, also with two requests at once");
  const r3 = await newReport("Third report", reporter, "retak.jpg", north(center, 800));
  if (r3) {
    const at = north(r3.server, 3);
    const racing = await Promise.all(
      [1, 2].map(async () =>
        read(
          await postFixConfirmation(
            post(`/reports/${r3.server.id}/fix-confirmations`, device("j"), photoForm("sudah-tambal.jpg", { verdict: "repaired", ...at, ...fixCapture() })),
            params({ id: r3.server.id }),
          ),
        ),
      ),
    );
    const outcomes = racing.map((a) => (a.status !== 200 ? brief(a) : field(a, "ok") ? "accepted" : String(field(a, "code")))).sort();
    const kept = await db
      .select({ id: fixConfirmations.id })
      .from(fixConfirmations)
      .where(and(eq(fixConfirmations.reportId, r3.server.id), eq(fixConfirmations.deviceHash, hashDeviceId(device("j")))));
    check(
      "Two confirmations at once: one is kept",
      outcomes.join(",") === "accepted,already_confirmed" && kept.length === 1,
      `${outcomes.join(" | ")}; ${kept.length} row(s)`,
      `${outcomes.join(" + ")}, ${kept.length} row`,
    );
  }

  const files = await storedPhotos();
  same("No photo is left behind by a refused or losing request", files.join(","), (await referencedPhotos()).join(","), `${files.length} photo(s), each one in a row`);

  console.log("\nRate limits");
  const hour = windowStart(Date.now()).getTime();
  const k = device("k");
  devices.add(k);
  for (let i = 0; i < RATE_LIMITS.upvote.device; i++) await enforceRateLimit("upvote", hashDeviceId(k), networkHashOf(NETWORK));
  const limited = await read(await postUpvote(post(`/reports/${r1.server.id}/upvote`, k, null), params({ id: r1.server.id })));
  const retryAfter = Number(limited.headers.get("retry-after"));
  const [stored] = await db
    .select({ hits: rateLimits.hits })
    .from(rateLimits)
    .where(and(eq(rateLimits.bucket, "upvote:device"), eq(rateLimits.keyHash, hashDeviceId(k))));

  const perDevice = RATE_LIMITS.report.device;
  for (let i = 0; i < RATE_LIMITS.report.network; i++) {
    const who = device(`net${Math.floor(i / perDevice)}`);
    devices.add(who);
    await enforceRateLimit("report", hashDeviceId(who), networkHashOf(NETWORK_2));
  }
  devices.add(device("net-new"));
  const refused = await enforceRateLimit("report", hashDeviceId(device("net-new")), networkHashOf(NETWORK_2)).then(
    () => null,
    (e: unknown) => e,
  );

  if (windowStart(Date.now()).getTime() !== hour) {
    console.log("  skip the hour turned during the check, so the counters restarted; run it again");
    return;
  }
  check(
    `Over ${RATE_LIMITS.upvote.device} supports an hour from one device: 429 with Retry-After`,
    limited.status === 429 && field(limited, "code") === "rate_limited" && retryAfter > 0 && retryAfter <= 3600,
    `${brief(limited)}, Retry-After ${limited.headers.get("retry-after")}`,
    String(field(limited, "message")),
  );
  check("Refused requests count too", stored?.hits === RATE_LIMITS.upvote.device + 1, `hits ${stored?.hits}`, `${stored?.hits} hits stored`);
  check(
    `Over ${RATE_LIMITS.report.network} reports an hour from one network: a new device is refused too`,
    refused instanceof HttpError && refused.status === 429,
    String(refused),
    `${Math.ceil(RATE_LIMITS.report.network / perDevice)} devices x ${perDevice}, then a new device gets 429`,
  );
}

function answered(label: string, a: Answer, status: number, code: string): void {
  check(label, a.status === status && field(a, "code") === code, brief(a), `${status} ${code}`);
}

/* ---------------------------------------------------------------- cleanup */

async function cleanup(): Promise<void> {
  const db = getDb();
  const deviceHashes = [...devices].map((d) => hashDeviceId(d));
  const keys = [...deviceHashes, networkHashOf(NETWORK), networkHashOf(NETWORK_2)];
  const ids = [...createdIds];
  // Only this run's rows: its report ids and its random device hashes (never an empty filter).
  const own = [ids.length ? inArray(reports.id, ids) : null, deviceHashes.length ? inArray(reports.deviceHash, deviceHashes) : null].filter(
    (c): c is NonNullable<typeof c> => c !== null,
  );
  let removed = 0;
  if (own.length) removed = (await db.delete(reports).where(or(...own)).returning({ id: reports.id })).length;
  if (deviceHashes.length) {
    await db.delete(upvotes).where(inArray(upvotes.deviceHash, deviceHashes));
    await db.delete(fixConfirmations).where(inArray(fixConfirmations.deviceHash, deviceHashes));
  }
  const counters = (await db.delete(rateLimits).where(inArray(rateLimits.keyHash, keys)).returning({ hits: rateLimits.hits })).length;
  if (photoDir) await rm(photoDir, { recursive: true, force: true });
  const left = deviceHashes.length ? await db.select({ id: reports.id }).from(reports).where(inArray(reports.deviceHash, deviceHashes)) : [];
  console.log(`\nCleaned up: ${removed} test report(s) with their supports and confirmations, ${counters} rate-limit counter(s), the photo folder.`);
  if (left.length) bad("Cleanup", `${left.length} test report(s) are still there`);
}

/* ------------------------------------------------------------------- main */

async function main(): Promise<void> {
  loadLocalEnv();
  const url = requireDatabaseUrl();
  if (!isLocalDatabaseUrl(url)) {
    throw new Error(`Refusing to write to ${describeDatabaseUrl(url)}: db:write-check only runs against the database on this machine (npm run db:up).`);
  }
  deviceSalt(); // fails early, with its own message, when DEVICE_SALT is missing
  // After loadLocalEnv, which does not override what is already set.
  process.env.CLASSIFY_URL = "";
  photoDir = await mkdtemp(join(tmpdir(), "awaslubang-write-check-"));
  process.env.PHOTO_DIR = photoDir;
  console.log(`Database ${describeDatabaseUrl(url)}, write check ${RUN}`);

  const db = getDb();
  const ready = (await db.execute(sql`select (select count(*) from regions)::int as regions, to_regclass('public.rate_limits') is not null as rate_limits`))
    .rows[0] as { regions: number; rate_limits: boolean };
  if (!ready.rate_limits) throw new Error("Table rate_limits is missing: run npm run db:migrate first.");
  if (ready.regions === 0) throw new Error("No regions yet: run npm run db:seed first.");

  // A photo straight from a phone: EXIF with the phone model and a GPS position.
  photo = await sharp({ create: { width: 1200, height: 900, channels: 3, background: { r: 92, g: 90, b: 96 } } })
    .jpeg()
    .withExif({
      IFD0: { Make: "WriteCheckPhone", Model: "WC-1" },
      IFD3: { GPSLatitudeRef: "S", GPSLatitude: "6/1 54/1 2900/100", GPSLongitudeRef: "E", GPSLongitude: "107/1 36/1 4000/100" },
    })
    .toBuffer();

  try {
    await checks();
  } finally {
    await cleanup();
  }

  if (problems.length) {
    console.log(`\n${problems.length} check(s) failed.`);
    process.exitCode = 1;
  } else {
    console.log("\nAll write checks passed.");
  }
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
