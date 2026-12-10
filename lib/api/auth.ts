import type { StaffInviteInfo, StaffUser } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { STAFF_HINT_COOKIE } from "@/lib/domain/staff";
import { ApiError, apiFetch, jsonInit, staffUnavailable } from "./client";

/**
 * Staff login (docs/backend-plan.md, section 4). The session lives in an
 * HttpOnly cookie the browser sends by itself, so nothing here stores a token.
 * Citizens never log in. Demo mode has no accounts (staffUnavailable).
 */

/** True when this browser may have a staff session (the al_staff hint cookie), so asking getMe() is worth it. */
export function mayBeStaff(): boolean {
  if (USE_MOCK || typeof document === "undefined") return false;
  return document.cookie.split(";").some((c) => c.trim() === `${STAFF_HINT_COOKIE}=1`);
}

/** The logged-in staff member, or null (not logged in, session over, or demo mode). */
export async function getMe(): Promise<StaffUser | null> {
  if (USE_MOCK) return null;
  try {
    // GET /auth/me
    return await apiFetch<StaffUser>("/auth/me");
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      if (typeof document !== "undefined") document.cookie = `${STAFF_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
      return null;
    }
    throw e;
  }
}

export async function login(email: string, password: string): Promise<StaffUser> {
  if (USE_MOCK) staffUnavailable();
  // POST /auth/login {email, password} (sets the session cookie)
  return apiFetch<StaffUser>("/auth/login", jsonInit("POST", { email, password }));
}

export async function logout(): Promise<void> {
  if (USE_MOCK) return;
  // POST /auth/logout (clears the session cookie)
  await apiFetch<{ ok: true }>("/auth/logout", { method: "POST" });
}

/** What an invitation link is for. The token comes from the link's #t= part. */
export async function getInviteInfo(token: string): Promise<StaffInviteInfo> {
  if (USE_MOCK) staffUnavailable();
  // POST /auth/invite {token}
  return apiFetch<StaffInviteInfo>("/auth/invite", jsonInit("POST", { token }));
}

export async function acceptInvite(token: string, name: string, password: string): Promise<StaffUser> {
  if (USE_MOCK) staffUnavailable();
  // POST /auth/accept-invite {token, name, password} (creates the account, sets the session cookie)
  return apiFetch<StaffUser>("/auth/accept-invite", jsonInit("POST", { token, name, password }));
}

export async function resetPassword(token: string, password: string): Promise<StaffUser> {
  if (USE_MOCK) staffUnavailable();
  // POST /auth/reset-password {token, password} (ends other sessions, sets the session cookie)
  return apiFetch<StaffUser>("/auth/reset-password", jsonInit("POST", { token, password }));
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<StaffUser> {
  if (USE_MOCK) staffUnavailable();
  // POST /auth/password {current_password, new_password} (ends other sessions)
  return apiFetch<StaffUser>("/auth/password", jsonInit("POST", { current_password: currentPassword, new_password: newPassword }));
}
