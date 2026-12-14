import type { AuditPage, CreatedInvite, InvitePayload, StaffInvite, StaffLink, StaffUpdatePayload, StaffUser } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { apiFetch, jsonInit, staffUnavailable, toQuery } from "./client";

/**
 * Admin work: staff accounts, invitations, reset links and the audit log. There
 * is no email service: invitation and reset links come back here, and the admin
 * copies and sends them.
 */

export async function listStaff(): Promise<StaffUser[]> {
  if (USE_MOCK) staffUnavailable();
  // GET /admin/users
  return apiFetch<StaffUser[]>("/admin/users");
}

export async function updateStaff(id: string, changes: StaffUpdatePayload): Promise<StaffUser> {
  if (USE_MOCK) staffUnavailable();
  // PATCH /admin/users/:id {name?, role?, scopes?, is_active?}
  return apiFetch<StaffUser>(`/admin/users/${encodeURIComponent(id)}`, jsonInit("PATCH", changes));
}

export async function createResetLink(id: string): Promise<StaffLink> {
  if (USE_MOCK) staffUnavailable();
  // POST /admin/users/:id/reset-link
  return apiFetch<StaffLink>(`/admin/users/${encodeURIComponent(id)}/reset-link`, { method: "POST" });
}

export async function listInvites(): Promise<StaffInvite[]> {
  if (USE_MOCK) staffUnavailable();
  // GET /admin/invites
  return apiFetch<StaffInvite[]>("/admin/invites");
}

export async function createInvite(payload: InvitePayload): Promise<CreatedInvite> {
  if (USE_MOCK) staffUnavailable();
  // POST /admin/invites {email, role, scopes}
  return apiFetch<CreatedInvite>("/admin/invites", jsonInit("POST", payload));
}

export async function revokeInvite(id: string): Promise<void> {
  if (USE_MOCK) staffUnavailable();
  // DELETE /admin/invites/:id
  await apiFetch(`/admin/invites/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function getAuditLog(before?: string): Promise<AuditPage> {
  if (USE_MOCK) staffUnavailable();
  // GET /admin/audit-log?before=
  return apiFetch<AuditPage>(`/admin/audit-log?${toQuery({ before })}`);
}
