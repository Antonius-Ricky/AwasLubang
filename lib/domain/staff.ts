import type { Report, StaffScope, StaffUser } from "@/lib/types";

/**
 * Who may do what (docs/backend-plan.md, section 1). Shared by the server, which
 * checks it on every staff endpoint, and the UI, which only uses it to decide
 * which buttons to show.
 *
 *   admin      manages staff accounts and reads the audit log; moderates too
 *   moderator  the review queue: verifies or hides reports, accepts or rejects
 *              fix confirmations that wait for review, approves or rejects
 *              repairs citizens confirmed without an agency claim
 *   petugas    reports inside their scopes: marks them "Dalam Perbaikan" and
 *              claims the repair. A claim never makes a report "Diperbaiki" by
 *              itself; that still takes 2 citizen confirmations (repairStatus.ts).
 *
 * Only a petugas claims: a claim speaks for the road agency, and admins and
 * moderators are the AwasLubang team, not the agency.
 */

export type StaffAccess = Pick<StaffUser, "role" | "scopes" | "is_active">;
type Place = Pick<Report, "region_id" | "road_authority">;
type Lifecycle = Pick<Report, "status">;

/** The session cookie (HttpOnly), and a hint the browser can read: "this browser may have a staff session". */
export const STAFF_SESSION_COOKIE = "al_session";
export const STAFF_HINT_COOKIE = "al_staff";

/** Where /masuk sends a staff member after logging in: a /dasbor path from ?next=, never another site. */
export function dashboardPath(next: unknown): string {
  return typeof next === "string" && /^\/dasbor(?:[/?#][^\\\s]*)?$/.test(next) ? next : "/dasbor";
}

/**
 * One-time links the admin copies from the dashboard and sends (there is no
 * email service). A reset link lives longer than the plan's 1 hour because it
 * travels by hand.
 */
export const INVITE_VALID_HOURS = 72;
export const RESET_VALID_HOURS = 24;

export const canModerate = (u: StaffAccess) => u.is_active && (u.role === "admin" || u.role === "moderator");
export const canManageStaff = (u: StaffAccess) => u.is_active && u.role === "admin";
export const isPetugas = (u: StaffAccess) => u.is_active && u.role === "petugas";

/**
 * A scope covers the reports in its region on roads of its authority. A report
 * whose authority the citizen did not know ("unknown") is covered by every scope
 * in its region, so it does not wait for an agency that never sees it.
 */
export function coversReport(scopes: readonly StaffScope[], report: Place): boolean {
  return scopes.some(
    (s) => s.region_id === report.region_id && (report.road_authority === "unknown" || s.road_authority === report.road_authority),
  );
}

export const canActOnReport = (u: StaffAccess, report: Place) => u.is_active && u.role === "petugas" && coversReport(u.scopes, report);

/**
 * Why the agency cannot claim the repair of this report now, or null when it can.
 * A disputed report can be claimed again after another repair; only citizen
 * confirmations sent after the new claim decide the dispute.
 */
export function claimRefusal(report: Lifecycle): string | null {
  switch (report.status) {
    case "repaired":
      return "Laporan ini sudah dikonfirmasi diperbaiki oleh warga.";
    case "repair_claimed":
      return "Perbaikan laporan ini sudah diklaim dan menunggu konfirmasi warga.";
    default:
      return null;
  }
}

/** Why the report cannot be marked "Dalam Perbaikan" now, or null when it can. */
export function startRepairRefusal(report: Lifecycle): string | null {
  switch (report.status) {
    case "pending_verification":
    case "verified":
      return null;
    case "in_repair":
      return "Laporan ini sudah ditandai dalam perbaikan.";
    case "repaired":
      return "Laporan ini sudah dikonfirmasi diperbaiki oleh warga.";
    case "repair_reported":
      return "Warga sudah melaporkan jalan ini diperbaiki. Klaim perbaikannya bila memang sudah diperbaiki.";
    default:
      return "Perbaikan laporan ini sudah diklaim.";
  }
}

export const canClaimFix = (u: StaffAccess, report: Place & Lifecycle) => canActOnReport(u, report) && claimRefusal(report) === null;
export const canStartRepair = (u: StaffAccess, report: Place & Lifecycle) =>
  canActOnReport(u, report) && startRepairRefusal(report) === null;

/**
 * Flagged by the classifier and not looked at by staff yet: the report waits in
 * the review queue and is left out of statistics (backend-plan.md, section 6).
 * Verifying it, or a petugas starting the repair, ends the wait.
 */
export const awaitsReview = (r: Pick<Report, "status" | "needs_human_review">) => r.needs_human_review && r.status === "pending_verification";

/**
 * Staff confirmed the damage is real: a moderator verified the report, or a
 * petugas started or claimed its repair (both also set verified_at). Only these
 * reports rank regions on the leaderboard (leaderboard.ts) and carry the
 * reporter's "causes accidents" and "unlit" answers in their danger level
 * (newReport.ts). The public sees them with the "Terverifikasi" badge.
 */
export const isVerified = (r: Pick<Report, "verified_at">) => Boolean(r.verified_at);

/** Why a moderator cannot approve or reject this report's repair now, or null when they can. */
export function repairReviewRefusal(report: Lifecycle): string | null {
  return report.status === "repair_reported" ? null : "Laporan ini tidak sedang menunggu verifikasi perbaikan.";
}

/** Everything a staff member does lands in the audit log under one of these. */
export const AUDIT_ACTIONS = [
  "report.verify",
  "report.hide",
  "report.start_repair",
  "report.claim_fix",
  "fix_confirmation.accept",
  "fix_confirmation.reject",
  "report.approve_repair",
  "report.reject_repair",
  "staff.invite",
  "staff.invite_revoke",
  "staff.join",
  "staff.update",
  "staff.reset_link",
  "auth.login",
  "auth.password_reset",
  "auth.password_change",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/* ------------------------------------------------------------------
   Accounts
------------------------------------------------------------------- */

/** Email as stored and compared: trimmed and lowercase. */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 200;
export const MAX_NAME_LENGTH = 100;

/** Very common passwords that are long enough to pass the length check. */
const COMMON_PASSWORDS = new Set([
  "1234567890",
  "12345678910",
  "123456789012",
  "0987654321",
  "1234512345",
  "1122334455",
  "1q2w3e4r5t",
  "1qaz2wsx3edc",
  "qwertyuiop",
  "qwerty1234",
  "qwerty12345",
  "asdfghjkl1",
  "zxcvbnm123",
  "abcdefghij",
  "abcd123456",
  "abc1234567",
  "password12",
  "password123",
  "password1234",
  "passw0rd123",
  "iloveyou12",
  "iloveyou123",
  "admin12345",
  "admin123456",
  "administrator",
  "welcome123",
  "letmein123",
  "superman123",
  "football123",
  "princess123",
  "sunshine123",
  "bismillah1",
  "bismillah12",
  "bismillah123",
  "rahasia123",
  "rahasia1234",
  "sayangku123",
  "indonesia1",
  "indonesia123",
  "indonesia45",
  "merdeka1945",
  "jakarta123",
  "bandung123",
  "surabaya123",
  "awaslubang",
  "awaslubang1",
  "awaslubang123",
]);

/** What is wrong with a new password, or null. The form checks it, and the server again. */
export function passwordProblem(password: string, account: { email?: string; name?: string } = {}): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Password minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  if (password.length > MAX_PASSWORD_LENGTH) return `Password maksimal ${MAX_PASSWORD_LENGTH} karakter.`;
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/.test(password)) {
    return "Password ini terlalu mudah ditebak. Pakai gabungan beberapa kata yang tidak umum.";
  }
  const email = account.email ? normalizeEmail(account.email) : "";
  if (email && (lower === email || lower === email.split("@")[0])) return "Password tidak boleh sama dengan email.";
  if (account.name && lower === account.name.trim().toLowerCase()) return "Password tidak boleh sama dengan nama.";
  return null;
}
