/**
 * Phase 3 check against the LOCAL database:  npm run db:staff-check
 *
 * Sends what the browser sends to the route handlers in app/api, inside this
 * process. An admin joins by invitation and invites a moderator and a petugas.
 * The moderator verifies a flagged report and reviews fix confirmations. The
 * petugas starts and claims a repair in their scope, and two citizen
 * confirmations make it "Diperbaiki". Two citizen confirmations without a
 * claim wait for the moderator, who rejects and then approves them. Also checked: refusals (roles, scopes,
 * CSRF, used links, deactivated accounts, the login limit, also for attempts
 * sent at the same moment), sessions ending
 * when a password changes, the statistics rule for flagged reports, hiding a
 * report, and the audit log.
 *
 * Uses accounts @awaslubang.test and reports made for this run, and removes
 * all of them with their sessions, links, audit entries, photos and rate-limit
 * counters at the end, also when a check fails. Refuses any database that is
 * not on this machine.
 */
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inArray, like, or } from "drizzle-orm";
import sharp from "sharp";
import type { Report } from "@/lib/types";
import { normalizeEmail } from "@/lib/domain/staff";
import { closeDb, getDb } from "@/lib/server/db/client";
import { auditLog, authTokens, fixConfirmations, rateLimits, regions, reports, users, type NewReportRow } from "@/lib/server/db/schema";
import { hashDeviceId } from "@/lib/server/device";
import { networkHash } from "@/lib/server/http";
import { LOGIN_LIMITS } from "@/lib/server/loginLimit";
import { createInvite, inviteBody } from "@/lib/server/staffAccounts";
import { savePhoto } from "@/lib/server/storage";
import { DELETE as deleteInvite } from "@/app/api/admin/invites/[id]/route";
import { GET as getInvites, POST as postInvite } from "@/app/api/admin/invites/route";
import { GET as getAuditLog } from "@/app/api/admin/audit-log/route";
import { PATCH as patchUser } from "@/app/api/admin/users/[id]/route";
import { POST as postResetLink } from "@/app/api/admin/users/[id]/reset-link/route";
import { GET as getUsers } from "@/app/api/admin/users/route";
import { POST as postAcceptInvite } from "@/app/api/auth/accept-invite/route";
import { POST as postInviteInfo } from "@/app/api/auth/invite/route";
import { POST as postLogin } from "@/app/api/auth/login/route";
import { POST as postLogout } from "@/app/api/auth/logout/route";
import { GET as getMe } from "@/app/api/auth/me/route";
import { POST as postPassword } from "@/app/api/auth/password/route";
import { POST as postResetPassword } from "@/app/api/auth/reset-password/route";
import { GET as getPublicReport } from "@/app/api/reports/[id]/route";
import { POST as postAccept } from "@/app/api/staff/fix-confirmations/[id]/accept/route";
import { POST as postReject } from "@/app/api/staff/fix-confirmations/[id]/reject/route";
import { POST as postApproveRepair } from "@/app/api/staff/reports/[id]/approve-repair/route";
import { POST as postClaimFix } from "@/app/api/staff/reports/[id]/claim-fix/route";
import { POST as postRejectRepair } from "@/app/api/staff/reports/[id]/reject-repair/route";
import { POST as postHide } from "@/app/api/staff/reports/[id]/hide/route";
import { POST as postStartRepair } from "@/app/api/staff/reports/[id]/start-repair/route";
import { POST as postVerify } from "@/app/api/staff/reports/[id]/verify/route";
import { GET as getStaffReports } from "@/app/api/staff/reports/route";
import { GET as getReviewQueue } from "@/app/api/staff/review-queue/route";
import { GET as getRegionStats } from "@/app/api/stats/regions/[id]/route";
import { describeDatabaseUrl, isLocalDatabaseUrl, loadLocalEnv, requireDatabaseUrl } from "./env";

const RUN = randomBytes(4).toString("hex");
const SITE = "http://localhost";
const email = (who: string) => `sc-${RUN}-${who}@awaslubang.test`;
const citizen = (n: number) => `sc-${RUN}-citizen-${n}`;
/** Documentation addresses (RFC 3849), new each run, so the counters are this run's own. */
const NETWORKS = Array.from({ length: 5 }, (_, n) => `2001:db8:${RUN.slice(0, 4)}::${n}:${RUN.slice(4)}`);
const [NETWORK, NETWORK_2, BURST_NETWORK, CLEAR_NETWORK, PASSWORD_NETWORK] = NETWORKS as [string, string, string, string, string];
const PASSWORD = "jalan berlubang di tikungan";

const createdReports = new Set<string>();
let photoDir = "";

const problems: string[] = [];
const ok = (label: string, detail = "") => console.log(`  ok   ${label}${detail ? `: ${detail}` : ""}`);
const bad = (label: string, detail: string) => {
  console.log(`  FAIL ${label}: ${detail}`);
  problems.push(label);
};
const check = (label: string, pass: boolean, failure: string, success = "") => (pass ? ok(label, success) : bad(label, failure));
const section = (title: string) => console.log(`\n${title}`);

/* ---------------------------------------------------------------- requests */

/** Answers are checked field by field, so their bodies stay loosely typed. */
type Body = any;
type Answer = { status: number; body: Body; cookies: string[] };
type Jar = { session?: string };
type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Response | Promise<Response>;

type Call = {
  method?: string;
  path: string;
  params?: Record<string, string>;
  jar?: Jar;
  json?: unknown;
  form?: FormData;
  /** Origin header; null sends none (a request that names no origin). */
  origin?: string | null;
  device?: string;
  network?: string;
};

async function call(handler: unknown, c: Call): Promise<Answer> {
  const headers: Record<string, string> = { "X-Forwarded-For": c.network ?? NETWORK, "User-Agent": "staff-check" };
  if (c.origin !== null) headers.Origin = c.origin ?? SITE;
  if (c.jar?.session) headers.Cookie = `al_session=${c.jar.session}; al_staff=1`;
  if (c.device) headers["X-Device-Id"] = c.device;
  let body: BodyInit | undefined;
  if (c.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(c.json);
  } else if (c.form) body = c.form;
  const request = new Request(`${SITE}/api${c.path}`, { method: c.method ?? (body ? "POST" : "GET"), headers, body });
  const res = await (handler as Handler)(request, { params: Promise.resolve(c.params ?? {}) });
  const cookies = res.headers.getSetCookie();
  if (c.jar) {
    for (const cookie of cookies) {
      const m = /^al_session=([^;]*)/.exec(cookie);
      if (m) c.jar.session = m[1] || undefined;
    }
  }
  const json = res.headers.get("content-type")?.includes("json");
  return { status: res.status, body: json ? await res.json() : null, cookies };
}

const brief = (a: Answer) => `${a.status} ${JSON.stringify(a.body).slice(0, 200)}`;
const refused = (a: Answer, status: number, code: string) => a.status === status && a.body?.code === code;
const tokenOf = (url: string) => new URL(url).hash.replace(/^#t=/, "");

/* --------------------------------------------------------------- test data */

let jpeg: Buffer;

async function makeReport(suffix: string, row: Partial<NewReportRow> & { regionId: string; lat: number; lng: number }): Promise<string> {
  const id = `SC-${RUN}-${suffix}`.toUpperCase();
  await getDb()
    .insert(reports)
    .values({
      id,
      damageType: "pothole",
      severity: "moderate",
      dangerLevel: "medium",
      photoKey: await savePhoto(jpeg),
      roadAuthority: "regency_city",
      deviceHash: hashDeviceId(citizen(0)),
      ...row,
    });
  createdReports.add(id);
  return id;
}

async function addConfirmation(reportId: string, n: number, reviewStatus: "none" | "pending", verdict: "repaired" | "still_damaged" = "repaired"): Promise<string> {
  const id = `SC-${RUN}-C${n}`;
  await getDb()
    .insert(fixConfirmations)
    .values({
      id,
      reportId,
      deviceHash: hashDeviceId(citizen(n)),
      photoKey: await savePhoto(jpeg),
      verdict,
      photoVerdict: reviewStatus === "pending" ? "unclear" : verdict,
      reviewStatus,
    });
  return id;
}

const publicReport = async (id: string) => call(getPublicReport, { path: `/reports/${id}`, params: { id } });

/* ------------------------------------------------------------------- checks */

async function run(): Promise<void> {
  const db = getDb();
  const [regionA, regionB] = await db.select({ id: regions.id, lat: regions.centerLat, lng: regions.centerLng }).from(regions).limit(2);
  if (!regionA || !regionB) throw new Error("The database has no regions. Seed it first: npm run db:seed");
  const inA = { regionId: regionA.id, lat: regionA.lat, lng: regionA.lng };

  section("Joining by invitation");
  const admin: Jar = {};
  const adminInvite = await createInvite(null, inviteBody.parse({ email: email("admin"), role: "admin", scopes: [] }), SITE, null);
  check("Invitation link (as npm run staff:create-admin prints it)", adminInvite.link.url.startsWith(`${SITE}/masuk/undangan#t=`), adminInvite.link.url);
  const adminToken = tokenOf(adminInvite.link.url);
  const info = await call(postInviteInfo, { path: "/auth/invite", json: { token: adminToken } });
  check("The link says who is invited, as what", info.status === 200 && info.body.email === email("admin") && info.body.role === "admin", brief(info));
  const joined = await call(postAcceptInvite, { path: "/auth/accept-invite", jar: admin, json: { token: adminToken, name: "Admin Uji", password: PASSWORD } });
  check("The admin joins and is logged in", joined.status === 200 && joined.body.role === "admin" && Boolean(admin.session), brief(joined));
  check(
    "Session cookie HttpOnly and SameSite=Lax, next to a readable hint",
    joined.cookies.some((c) => c.startsWith("al_session=") && c.includes("HttpOnly") && c.includes("SameSite=Lax")) &&
      joined.cookies.some((c) => c.startsWith("al_staff=1") && !c.includes("HttpOnly")),
    joined.cookies.join(" | "),
  );
  const reused = await call(postAcceptInvite, { path: "/auth/accept-invite", json: { token: adminToken, name: "Orang Lain", password: PASSWORD } });
  check("A used invitation link is refused", refused(reused, 400, "invalid_link"), brief(reused));
  const me = await call(getMe, { path: "/auth/me", jar: admin });
  check("GET /auth/me knows the admin", me.status === 200 && me.body.email === email("admin"), brief(me));

  section("Inviting staff");
  const modInvite = await call(postInvite, { path: "/admin/invites", jar: admin, json: { email: ` ${email("moderator").toUpperCase()} `, role: "moderator", scopes: [] } });
  check("The admin invites a moderator (email stored lowercase)", modInvite.status === 200 && modInvite.body.invite.email === email("moderator"), brief(modInvite));
  const petInvite = await call(postInvite, {
    path: "/admin/invites",
    jar: admin,
    json: { email: email("petugas"), role: "petugas", scopes: [{ region_id: regionA.id, road_authority: "regency_city" }] },
  });
  check("The admin invites a petugas for one region", petInvite.status === 200 && petInvite.body.invite.scopes.length === 1, brief(petInvite));
  const noScope = await call(postInvite, { path: "/admin/invites", jar: admin, json: { email: email("x"), role: "petugas", scopes: [] } });
  check("A petugas needs a region", refused(noScope, 400, "scope_required"), brief(noScope));
  const crossSite = await call(postInvite, { path: "/admin/invites", jar: admin, origin: "https://evil.example", json: { email: email("x"), role: "admin" } });
  check("CSRF: a request from another site is refused", refused(crossSite, 403, "cross_site"), brief(crossSite));
  const noOrigin = await call(postInvite, { path: "/admin/invites", jar: admin, origin: null, json: { email: email("x"), role: "admin" } });
  check("CSRF: a request that names no origin is refused", refused(noOrigin, 403, "cross_site"), brief(noOrigin));
  const open = await call(getInvites, { path: "/admin/invites", jar: admin });
  check(
    "Open invitations are listed, with who sent them",
    open.status === 200 &&
      [email("moderator"), email("petugas")].every((e) => open.body.some((i: Body) => i.email === e && i.invited_by === "Admin Uji")),
    brief(open),
  );

  const moderator: Jar = {};
  const petugas: Jar = {};
  const modToken = tokenOf(modInvite.body.link.url);
  const weak = await call(postAcceptInvite, { path: "/auth/accept-invite", json: { token: modToken, name: "Moderator Uji", password: "password123" } });
  check("A common password is refused", refused(weak, 400, "weak_password"), brief(weak));
  const modJoined = await call(postAcceptInvite, { path: "/auth/accept-invite", jar: moderator, json: { token: modToken, name: "Moderator Uji", password: PASSWORD } });
  check("The moderator joins", modJoined.status === 200 && modJoined.body.role === "moderator", brief(modJoined));
  const petJoined = await call(postAcceptInvite, {
    path: "/auth/accept-invite",
    jar: petugas,
    json: { token: tokenOf(petInvite.body.link.url), name: "Petugas Uji", password: PASSWORD },
  });
  check("The petugas joins with the invited region", petJoined.status === 200 && petJoined.body.scopes?.[0]?.region_id === regionA.id, brief(petJoined));
  const taken = await call(postInvite, { path: "/admin/invites", jar: admin, json: { email: email("moderator"), role: "moderator" } });
  check("An email that has an account cannot be invited again", refused(taken, 409, "email_taken"), brief(taken));

  section("Test reports");
  // One pothole (danger "medium" from the photo) whose reporter said it caused accidents: "high" only once verified.
  const flagged = await makeReport("flagged", {
    ...inA,
    needsHumanReview: true,
    causesAccidents: true,
    classification: {
      is_road: true,
      road_confidence: 0.9,
      detections: [{ type: "pothole", confidence: 0.5, bbox: [0.4, 0.4, 0.2, 0.1] }],
      severity: "moderate",
      danger_level: "medium",
      needs_human_review: true,
    },
  });
  const unknownRoad = await makeReport("unknown", { ...inA, roadAuthority: "unknown" });
  const nationalRoad = await makeReport("national", { ...inA, roadAuthority: "national" });
  const elsewhere = await makeReport("elsewhere", { regionId: regionB.id, lat: regionB.lat, lng: regionB.lng });
  ok("Four reports", `${flagged} (flagged by the classifier), ${unknownRoad}, ${nationalRoad} in ${regionA.id}; ${elsewhere} in ${regionB.id}`);

  section("Roles");
  const modAdmin = await call(getUsers, { path: "/admin/users", jar: moderator });
  check("A moderator cannot manage staff", refused(modAdmin, 403, "forbidden"), brief(modAdmin));
  const petQueue = await call(getReviewQueue, { path: "/staff/review-queue", jar: petugas });
  check("A petugas has no review queue", refused(petQueue, 403, "forbidden"), brief(petQueue));
  const anonymous = await call(getReviewQueue, { path: "/staff/review-queue" });
  check("Without a session: 401", refused(anonymous, 401, "unauthenticated"), brief(anonymous));
  const modClaim = await call(postClaimFix, { method: "POST", path: `/staff/reports/${unknownRoad}/claim-fix`, params: { id: unknownRoad }, jar: moderator });
  const adminClaim = await call(postClaimFix, { method: "POST", path: `/staff/reports/${unknownRoad}/claim-fix`, params: { id: unknownRoad }, jar: admin });
  check("Only a petugas claims a repair (not moderators, not admins)", refused(modClaim, 403, "forbidden") && refused(adminClaim, 403, "forbidden"), `${brief(modClaim)} / ${brief(adminClaim)}`);
  const users_ = await call(getUsers, { path: "/admin/users", jar: admin });
  check("The admin sees the three accounts", users_.status === 200 && [email("admin"), email("moderator"), email("petugas")].every((e) => users_.body.some((u: Body) => u.email === e)), brief(users_));

  section("Review queue and statistics");
  const statsOf = async () => (await call(getRegionStats, { path: `/stats/regions/${regionA.id}`, params: { id: regionA.id } })).body.total as number;
  const before = await statsOf();
  const queue = await call(getReviewQueue, { path: "/staff/review-queue", jar: moderator });
  const ids = (queue.body.reports as Report[]).map((r) => r.id);
  check(
    "The queue lists reports to verify, flagged ones first",
    queue.status === 200 && ids.includes(flagged) && ids.includes(unknownRoad) && ids.indexOf(flagged) < ids.indexOf(unknownRoad),
    brief(queue),
    `${ids.length} report(s), flagged at ${ids.indexOf(flagged) + 1}`,
  );
  const verified = await call(postVerify, { method: "POST", path: `/staff/reports/${flagged}/verify`, params: { id: flagged }, jar: moderator });
  check("The moderator verifies it", verified.status === 200 && verified.body.status === "verified" && verified.body.needs_human_review === false, brief(verified));
  check(
    "Verifying applies the reporter's accident answer to the danger level",
    verified.body.danger_level === "high" && Boolean(verified.body.verified_at),
    `danger ${verified.body.danger_level}, verified_at ${verified.body.verified_at}`,
    "medium -> high",
  );
  const after = await statsOf();
  check("A flagged report counts in statistics only after verification", after === before + 1, `before ${before}, after ${after}`, `${before} -> ${after}`);
  const again = await call(postVerify, { method: "POST", path: `/staff/reports/${flagged}/verify`, params: { id: flagged }, jar: moderator });
  check("Verifying twice is refused", refused(again, 409, "already_verified"), brief(again));

  section("Agency claims (petugas)");
  const mine = await call(getStaffReports, { path: "/staff/reports", jar: petugas });
  const mineIds = (mine.body as Report[]).map((r) => r.id);
  check(
    "The petugas sees reports in their scope only (an unknown authority is in it)",
    mine.status === 200 && mineIds.includes(flagged) && mineIds.includes(unknownRoad) && !mineIds.includes(nationalRoad) && !mineIds.includes(elsewhere),
    brief(mine),
  );
  for (const [label, id] of [["another region", elsewhere], ["a national road", nationalRoad]] as const) {
    const out = await call(postClaimFix, { method: "POST", path: `/staff/reports/${id}/claim-fix`, params: { id }, jar: petugas });
    check(`A claim outside the scope (${label}) is refused`, refused(out, 403, "out_of_scope"), brief(out));
  }
  const started = await call(postStartRepair, { method: "POST", path: `/staff/reports/${flagged}/start-repair`, params: { id: flagged }, jar: petugas });
  check("The petugas marks it Dalam Perbaikan", started.status === 200 && started.body.status === "in_repair", brief(started));
  const startedAgain = await call(postStartRepair, { method: "POST", path: `/staff/reports/${flagged}/start-repair`, params: { id: flagged }, jar: petugas });
  check("Marking it twice is refused", refused(startedAgain, 409, "invalid_status"), brief(startedAgain));
  const claimed = await call(postClaimFix, { method: "POST", path: `/staff/reports/${flagged}/claim-fix`, params: { id: flagged }, jar: petugas });
  check("The petugas claims the repair: Klaim Diperbaiki, not Diperbaiki", claimed.status === 200 && claimed.body.status === "repair_claimed", brief(claimed));
  const claimedAgain = await call(postClaimFix, { method: "POST", path: `/staff/reports/${flagged}/claim-fix`, params: { id: flagged }, jar: petugas });
  check("Claiming twice is refused", refused(claimedAgain, 409, "invalid_status"), brief(claimedAgain));
  await addConfirmation(flagged, 1, "none");
  const one = await publicReport(flagged);
  check("One citizen confirmation is not enough", one.body.status === "repair_claimed" && one.body.repair_progress.repaired === 1, brief(one));
  await addConfirmation(flagged, 2, "none");
  const two = await publicReport(flagged);
  check("Two citizen confirmations: Diperbaiki", two.body.status === "repaired", brief(two));

  section("Fix confirmations waiting for review");
  const pendingOne = await addConfirmation(unknownRoad, 3, "pending");
  const pendingTwo = await addConfirmation(unknownRoad, 4, "pending");
  const queued = await call(getReviewQueue, { path: "/staff/review-queue", jar: moderator });
  const waitingIds = (queued.body.fix_confirmations as Body[]).map((w) => w.confirmation.id);
  check("They wait in the queue with their report", waitingIds.includes(pendingOne) && waitingIds.includes(pendingTwo), brief(queued));
  const accepted = await call(postAccept, { method: "POST", path: `/staff/fix-confirmations/${pendingOne}/accept`, params: { id: pendingOne }, jar: moderator });
  check("Accepted, it counts", accepted.status === 200 && accepted.body.repair_progress.repaired === 1 && accepted.body.repair_progress.pending_review === 1, brief(accepted));
  const rejected = await call(postReject, { method: "POST", path: `/staff/fix-confirmations/${pendingTwo}/reject`, params: { id: pendingTwo }, jar: moderator });
  check(
    "Rejected, it is ignored and no longer shown",
    rejected.status === 200 && rejected.body.repair_progress.repaired === 1 && !rejected.body.fix_confirmations.some((c: Body) => c.id === pendingTwo),
    brief(rejected),
  );
  const reviewedAgain = await call(postAccept, { method: "POST", path: `/staff/fix-confirmations/${pendingOne}/accept`, params: { id: pendingOne }, jar: moderator });
  check("Reviewing twice is refused", refused(reviewedAgain, 409, "already_reviewed"), brief(reviewedAgain));

  section("Repairs citizens confirmed without an agency claim");
  const noClaim = await makeReport("noclaim", { ...inA, baseStatus: "verified", verifiedAt: new Date() });
  await addConfirmation(noClaim, 5, "none");
  await addConfirmation(noClaim, 6, "none");
  const waitingRepair = await publicReport(noClaim);
  check("Two citizens alone wait for a moderator and count as open", waitingRepair.body.status === "repair_reported", brief(waitingRepair));
  const repairQueue = await call(getReviewQueue, { path: "/staff/review-queue", jar: moderator });
  check("It waits in the moderators' queue", (repairQueue.body.repairs as Body[] | undefined)?.some((r) => r.id === noClaim) === true, brief(repairQueue));
  const petApprove = await call(postApproveRepair, { method: "POST", path: `/staff/reports/${noClaim}/approve-repair`, params: { id: noClaim }, jar: petugas });
  check("A petugas cannot approve it", refused(petApprove, 403, "forbidden"), brief(petApprove));
  const rejectedRepair = await call(postRejectRepair, { method: "POST", path: `/staff/reports/${noClaim}/reject-repair`, params: { id: noClaim }, jar: moderator });
  check(
    "Rejected: the confirmations stop counting and the report is open again",
    rejectedRepair.status === 200 && rejectedRepair.body.status === "verified" && rejectedRepair.body.repair_progress.repaired === 0,
    brief(rejectedRepair),
  );
  await addConfirmation(noClaim, 7, "none");
  await addConfirmation(noClaim, 8, "none");
  const approvedRepair = await call(postApproveRepair, { method: "POST", path: `/staff/reports/${noClaim}/approve-repair`, params: { id: noClaim }, jar: moderator });
  check(
    "Approved: Diperbaiki",
    approvedRepair.status === 200 && approvedRepair.body.status === "repaired" && Boolean(approvedRepair.body.repair_verified_at),
    brief(approvedRepair),
  );
  const approvedAgain = await call(postApproveRepair, { method: "POST", path: `/staff/reports/${noClaim}/approve-repair`, params: { id: noClaim }, jar: moderator });
  check("Deciding twice is refused", refused(approvedAgain, 409, "invalid_status"), brief(approvedAgain));

  section("Hiding a report");
  const hidden = await call(postHide, { path: `/staff/reports/${nationalRoad}/hide`, params: { id: nationalRoad }, jar: moderator, json: { reason: "duplicate", note: "uji" } });
  const gone = await publicReport(nationalRoad);
  check("Hidden from the public", hidden.status === 200 && gone.status === 404, `${brief(hidden)} report:${gone.status}`);
  const badReason = await call(postHide, { path: `/staff/reports/${elsewhere}/hide`, params: { id: elsewhere }, jar: moderator, json: { reason: "boring" } });
  check("A reason outside the list is refused", refused(badReason, 400, "invalid_input"), brief(badReason));

  section("Passwords and sessions");
  const petugasId = petJoined.body.id as string;
  const oldPetugas: Jar = { session: petugas.session };
  const link = await call(postResetLink, { method: "POST", path: `/admin/users/${petugasId}/reset-link`, params: { id: petugasId }, jar: admin });
  check("The admin makes a reset link to send", link.status === 200 && String(link.body.url).startsWith(`${SITE}/masuk/reset#t=`), brief(link));
  const NEW_PASSWORD = "tambal sulam setiap musim hujan";
  const reset = await call(postResetPassword, { path: "/auth/reset-password", jar: petugas, json: { token: tokenOf(link.body.url), password: NEW_PASSWORD } });
  const oldSession = await call(getMe, { path: "/auth/me", jar: oldPetugas });
  check("A reset logs in here and ends the other sessions", reset.status === 200 && refused(oldSession, 401, "unauthenticated"), `${brief(reset)} / old ${oldSession.status}`);
  const resetAgain = await call(postResetPassword, { path: "/auth/reset-password", json: { token: tokenOf(link.body.url), password: NEW_PASSWORD } });
  check("A used reset link is refused", refused(resetAgain, 400, "invalid_link"), brief(resetAgain));
  const oldLogin = await call(postLogin, { path: "/auth/login", json: { email: email("petugas"), password: PASSWORD } });
  const newLogin = await call(postLogin, { path: "/auth/login", json: { email: email("PETUGAS"), password: NEW_PASSWORD } });
  check("Login takes the new password only", refused(oldLogin, 401, "invalid_credentials") && newLogin.status === 200, `${brief(oldLogin)} / ${brief(newLogin)}`);
  const unknown = await call(postLogin, { path: "/auth/login", json: { email: email("nobody"), password: NEW_PASSWORD } });
  check("An unknown email gets the same answer", refused(unknown, 401, "invalid_credentials") && unknown.body.message === oldLogin.body.message, brief(unknown));

  const limit = LOGIN_LIMITS["login:account"];
  for (let i = 0; i < limit; i++) await call(postLogin, { path: "/auth/login", network: NETWORK_2, json: { email: email("moderator"), password: "salah salah salah" } });
  const limited = await call(postLogin, { path: "/auth/login", network: NETWORK_2, json: { email: email("moderator"), password: PASSWORD } });
  const otherNetwork = await call(postLogin, { path: "/auth/login", json: { email: email("moderator"), password: PASSWORD } });
  check(
    `After ${limit} failures from one network even the right password waits (other networks are not affected)`,
    refused(limited, 429, "rate_limited") && Boolean(limited.body.message) && otherNetwork.status === 200,
    `${brief(limited)} / other network ${otherNetwork.status}`,
  );

  // Sent at the same moment, as a script would: each attempt has to be counted
  // before its password is checked, or they all pass the limit together.
  const wrongLogin = { email: email("admin"), password: "salah salah salah" };
  const burst = await Promise.all(Array.from({ length: limit * 3 }, () => call(postLogin, { path: "/auth/login", network: BURST_NETWORK, json: wrongLogin })));
  const burstChecked = burst.filter((a) => refused(a, 401, "invalid_credentials")).length;
  const burstRefused = burst.filter((a) => refused(a, 429, "rate_limited")).length;
  check(
    `${burst.length} wrong passwords sent at the same moment: only ${limit} are checked`,
    burstChecked === limit && burstRefused === burst.length - limit,
    `checked ${burstChecked}, refused ${burstRefused}`,
  );

  const wrongModerator = { email: email("moderator"), password: "salah salah salah" };
  for (let i = 0; i < limit - 1; i++) await call(postLogin, { path: "/auth/login", network: CLEAR_NETWORK, json: wrongModerator });
  const rightOne = await call(postLogin, { path: "/auth/login", network: CLEAR_NETWORK, json: { email: email("moderator"), password: PASSWORD } });
  const afterRight: Answer[] = [];
  for (let i = 0; i < limit; i++) afterRight.push(await call(postLogin, { path: "/auth/login", network: CLEAR_NETWORK, json: wrongModerator }));
  check(
    `A right password clears the count: ${limit} more tries after it`,
    rightOne.status === 200 && afterRight.every((a) => refused(a, 401, "invalid_credentials")),
    `${brief(rightOne)} / then ${afterRight.map((a) => a.status).join(", ")}`,
  );

  const secondBrowser: Jar = {};
  await call(postLogin, { path: "/auth/login", jar: secondBrowser, json: { email: email("moderator"), password: PASSWORD } });
  const wrongCurrent = await call(postPassword, { path: "/auth/password", jar: moderator, json: { current_password: "bukan ini", new_password: NEW_PASSWORD } });
  check("Changing a password needs the current one", refused(wrongCurrent, 400, "wrong_password"), brief(wrongCurrent));
  const changed = await call(postPassword, { path: "/auth/password", jar: moderator, json: { current_password: PASSWORD, new_password: NEW_PASSWORD } });
  const here = await call(getMe, { path: "/auth/me", jar: moderator });
  const there = await call(getMe, { path: "/auth/me", jar: secondBrowser });
  check("A changed password ends the sessions elsewhere, not here", changed.status === 200 && here.status === 200 && there.status === 401, `here ${here.status}, elsewhere ${there.status}`);
  const wrongCurrents = await Promise.all(
    Array.from({ length: limit * 3 }, () =>
      call(postPassword, { path: "/auth/password", jar: moderator, network: PASSWORD_NETWORK, json: { current_password: "bukan ini", new_password: PASSWORD } }),
    ),
  );
  const currentChecked = wrongCurrents.filter((a) => refused(a, 400, "wrong_password")).length;
  const currentRefused = wrongCurrents.filter((a) => refused(a, 429, "rate_limited")).length;
  check(
    `${wrongCurrents.length} wrong current passwords sent at the same moment: only ${limit} are checked`,
    currentChecked === limit && currentRefused === wrongCurrents.length - limit,
    `checked ${currentChecked}, refused ${currentRefused}`,
  );

  section("Deactivation");
  const adminId = joined.body.id as string;
  const self = await call(patchUser, { method: "PATCH", path: `/admin/users/${adminId}`, params: { id: adminId }, jar: admin, json: { is_active: false } });
  check("An admin cannot deactivate themselves", refused(self, 409, "own_account"), brief(self));
  const off = await call(patchUser, { method: "PATCH", path: `/admin/users/${petugasId}`, params: { id: petugasId }, jar: admin, json: { is_active: false } });
  const offSession = await call(getMe, { path: "/auth/me", jar: petugas });
  const offLogin = await call(postLogin, { path: "/auth/login", json: { email: email("petugas"), password: NEW_PASSWORD } });
  check(
    "A deactivated account loses its sessions and cannot log in",
    off.status === 200 && off.body.is_active === false && offSession.status === 401 && refused(offLogin, 401, "invalid_credentials"),
    `${brief(off)} session ${offSession.status} login ${offLogin.status}`,
  );
  const moved = await call(patchUser, {
    method: "PATCH",
    path: `/admin/users/${petugasId}`,
    params: { id: petugasId },
    jar: admin,
    json: { is_active: true, scopes: [{ region_id: regionB.id, road_authority: "provincial" }] },
  });
  check("Reactivated with another region", moved.status === 200 && moved.body.is_active && moved.body.scopes[0]?.region_id === regionB.id, brief(moved));

  section("Revoking an invitation");
  const extra = await call(postInvite, { path: "/admin/invites", jar: admin, json: { email: email("extra"), role: "moderator" } });
  const revoked = await call(deleteInvite, { method: "DELETE", path: `/admin/invites/${extra.body.invite.id}`, params: { id: extra.body.invite.id }, jar: admin });
  const deadLink = await call(postAcceptInvite, { path: "/auth/accept-invite", json: { token: tokenOf(extra.body.link.url), name: "Tidak Jadi", password: PASSWORD } });
  const revokedAgain = await call(deleteInvite, { method: "DELETE", path: `/admin/invites/${extra.body.invite.id}`, params: { id: extra.body.invite.id }, jar: admin });
  check("A revoked invitation link stops working", revoked.status === 200 && refused(deadLink, 400, "invalid_link") && revokedAgain.status === 404, `${brief(revoked)} / ${brief(deadLink)}`);

  section("Audit log");
  const page = await call(getAuditLog, { path: "/admin/audit-log?limit=200", jar: admin });
  const mineOnly = (page.body.items as Body[]).filter((e) => String(e.actor?.email ?? "").startsWith(`sc-${RUN}-`) || createdReports.has(e.target_id));
  const actions = new Set(mineOnly.map((e) => e.action));
  const expected = [
    "staff.join",
    "staff.invite",
    "staff.invite_revoke",
    "staff.update",
    "staff.reset_link",
    "auth.login",
    "auth.password_reset",
    "auth.password_change",
    "report.verify",
    "report.hide",
    "report.start_repair",
    "report.claim_fix",
    "fix_confirmation.accept",
    "fix_confirmation.reject",
    "report.approve_repair",
    "report.reject_repair",
  ];
  const missing = expected.filter((a) => !actions.has(a));
  check("Every staff action is in the audit log, with who did it", page.status === 200 && missing.length === 0, `missing ${missing.join(", ")}`, `${mineOnly.length} entries`);
  const modAudit = await call(getAuditLog, { path: "/admin/audit-log", jar: moderator });
  check("Only admins read it", refused(modAudit, 403, "forbidden"), brief(modAudit));

  section("Logout");
  const out = await call(postLogout, { method: "POST", path: "/auth/logout", jar: { session: admin.session } });
  const afterOut = await call(getMe, { path: "/auth/me", jar: admin });
  check(
    "Logout ends the session and clears both cookies",
    out.status === 200 && out.cookies.length === 2 && out.cookies.every((c) => c.includes("Max-Age=0")) && afterOut.status === 401,
    `${brief(out)} ${out.cookies.join(" | ")} / me ${afterOut.status}`,
  );
}

/* ------------------------------------------------------------------ cleanup */

async function cleanup(): Promise<void> {
  const db = getDb();
  const testUsers = (await db.select({ id: users.id }).from(users).where(like(users.email, `sc-${RUN}-%`))).map((u) => u.id);
  const tokens = (await db.select({ id: authTokens.id }).from(authTokens).where(like(authTokens.email, `sc-${RUN}-%`))).map((t) => t.id);
  const reportIds = [...createdReports];
  if (reportIds.length) await db.delete(reports).where(inArray(reports.id, reportIds));
  const targets = [...reportIds, ...tokens, ...testUsers];
  const who = [...(testUsers.length ? [inArray(auditLog.userId, testUsers)] : []), ...(targets.length ? [inArray(auditLog.targetId, targets)] : [])];
  if (who.length) await db.delete(auditLog).where(or(...who));
  await db.delete(authTokens).where(like(authTokens.email, `sc-${RUN}-%`));
  if (testUsers.length) await db.delete(users).where(inArray(users.id, testUsers));

  const networkHashOf = (network: string) => networkHash(new Request(`${SITE}/`, { headers: { "X-Forwarded-For": network } }));
  const networks = NETWORKS.map(networkHashOf);
  const emails = ["admin", "moderator", "petugas", "nobody", "extra", "x"].map((w) => normalizeEmail(email(w)));
  const keys = [
    ...networks,
    ...Array.from({ length: 10 }, (_, n) => hashDeviceId(citizen(n))),
    ...emails.flatMap((e) => networks.map((n) => hashDeviceId(`login:${e}|${n}`))),
  ];
  await db.delete(rateLimits).where(inArray(rateLimits.keyHash, keys));
  if (photoDir) await rm(photoDir, { recursive: true, force: true });
  console.log(
    `\nCleaned up: ${reportIds.length} test report(s) with their confirmations, ${testUsers.length} account(s), ` +
      `${tokens.length} link(s), their audit entries and rate-limit counters, the photo folder.`,
  );
}

async function main(): Promise<void> {
  loadLocalEnv();
  const url = requireDatabaseUrl();
  if (!isLocalDatabaseUrl(url)) throw new Error(`Refusing to run against ${describeDatabaseUrl(url)}: this check writes test data.`);
  photoDir = await mkdtemp(join(tmpdir(), "awaslubang-staff-check-"));
  process.env.PHOTO_DIR = photoDir;
  jpeg = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 90, g: 90, b: 95 } } }).jpeg().toBuffer();
  console.log(`Staff check against ${describeDatabaseUrl(url)} (run ${RUN})`);
  try {
    await run();
  } finally {
    await cleanup();
  }
  if (problems.length) {
    console.log(`\n${problems.length} check(s) failed.`);
    process.exitCode = 1;
  } else console.log("\nAll staff checks passed.");
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? (e.stack ?? e.message) : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
