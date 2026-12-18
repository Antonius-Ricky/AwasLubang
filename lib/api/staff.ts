import type { HideReason, Report, ReviewQueue } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { apiFetch, jsonInit, staffUnavailable } from "./client";

/**
 * Staff dashboard work (needs a staff session; the server checks the role and,
 * for a petugas, the scope of every report). Demo mode has no staff.
 */

const reportPath = (id: string) => `/staff/reports/${encodeURIComponent(id)}`;

/* Moderators (and admins) */

export async function getReviewQueue(): Promise<ReviewQueue> {
  if (USE_MOCK) staffUnavailable();
  // GET /staff/review-queue
  return apiFetch<ReviewQueue>("/staff/review-queue");
}

export async function verifyReport(id: string): Promise<Report> {
  if (USE_MOCK) staffUnavailable();
  // POST /staff/reports/:id/verify
  return apiFetch<Report>(`${reportPath(id)}/verify`, { method: "POST" });
}

export async function hideReport(id: string, reason: HideReason, note?: string): Promise<void> {
  if (USE_MOCK) staffUnavailable();
  // POST /staff/reports/:id/hide {reason, note?}
  await apiFetch(`${reportPath(id)}/hide`, jsonInit("POST", { reason, ...(note ? { note } : {}) }));
}

export async function acceptFixConfirmation(id: string): Promise<Report> {
  if (USE_MOCK) staffUnavailable();
  // POST /staff/fix-confirmations/:id/accept
  return apiFetch<Report>(`/staff/fix-confirmations/${encodeURIComponent(id)}/accept`, { method: "POST" });
}

export async function rejectFixConfirmation(id: string): Promise<Report> {
  if (USE_MOCK) staffUnavailable();
  // POST /staff/fix-confirmations/:id/reject
  return apiFetch<Report>(`/staff/fix-confirmations/${encodeURIComponent(id)}/reject`, { method: "POST" });
}

export async function approveRepair(id: string): Promise<Report> {
  if (USE_MOCK) staffUnavailable();
  // POST /staff/reports/:id/approve-repair
  return apiFetch<Report>(`${reportPath(id)}/approve-repair`, { method: "POST" });
}

export async function rejectRepair(id: string): Promise<Report> {
  if (USE_MOCK) staffUnavailable();
  // POST /staff/reports/:id/reject-repair
  return apiFetch<Report>(`${reportPath(id)}/reject-repair`, { method: "POST" });
}

/* Petugas (road agency) */

/** Open reports in the logged-in petugas's scopes, most dangerous first. */
export async function getMyReports(): Promise<Report[]> {
  if (USE_MOCK) staffUnavailable();
  // GET /staff/reports
  return apiFetch<Report[]>("/staff/reports");
}

export async function startRepair(id: string): Promise<Report> {
  if (USE_MOCK) staffUnavailable();
  // POST /staff/reports/:id/start-repair
  return apiFetch<Report>(`${reportPath(id)}/start-repair`, { method: "POST" });
}

/** The agency's repair claim: "Klaim Diperbaiki" until 2 citizens confirm. */
export async function claimRepair(id: string): Promise<Report> {
  if (USE_MOCK) staffUnavailable();
  // POST /staff/reports/:id/claim-fix
  return apiFetch<Report>(`${reportPath(id)}/claim-fix`, { method: "POST" });
}
