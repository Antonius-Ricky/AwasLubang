import { describe, expect, it } from "vitest";
import type { ReportStatus, StaffScope } from "@/lib/types";
import {
  awaitsReview,
  canActOnReport,
  canClaimFix,
  canManageStaff,
  canModerate,
  canStartRepair,
  claimRefusal,
  coversReport,
  dashboardPath,
  isPetugas,
  isVerified,
  normalizeEmail,
  passwordProblem,
  repairReviewRefusal,
  startRepairRefusal,
  type StaffAccess,
} from "./staff";

const scopes: StaffScope[] = [
  { region_id: "kota-bandung", road_authority: "regency_city" },
  { region_id: "kab-bogor", road_authority: "provincial" },
];
const petugas: StaffAccess = { role: "petugas", scopes, is_active: true };
const at = (region_id: string, road_authority: "national" | "provincial" | "regency_city" | "unknown", status: ReportStatus = "verified") => ({
  region_id,
  road_authority,
  status,
});

describe("dashboardPath", () => {
  it("follows ?next= only into the dashboard", () => {
    for (const ok of ["/dasbor", "/dasbor#akun", "/dasbor?tab=staf", "/dasbor/x"]) expect(dashboardPath(ok)).toBe(ok);
    const bad = [undefined, ["/dasbor"], "", "/", "/dasborx", "//evil.example/dasbor", "https://evil.example/dasbor", "/dasbor/\\evil", "/dasbor/ x"];
    for (const next of bad) expect(dashboardPath(next)).toBe("/dasbor");
  });
});

describe("scopes", () => {
  it("cover reports in the scope's region on roads of the scope's authority", () => {
    expect(coversReport(scopes, at("kota-bandung", "regency_city"))).toBe(true);
    expect(coversReport(scopes, at("kab-bogor", "provincial"))).toBe(true);
    expect(coversReport(scopes, at("kota-bandung", "national"))).toBe(false);
    expect(coversReport(scopes, at("kota-depok", "regency_city"))).toBe(false);
  });

  it("cover reports whose authority the citizen did not know, in the scope's regions only", () => {
    expect(coversReport(scopes, at("kota-bandung", "unknown"))).toBe(true);
    expect(coversReport(scopes, at("kota-depok", "unknown"))).toBe(false);
    expect(coversReport([], at("kota-bandung", "unknown"))).toBe(false);
  });
});

describe("roles", () => {
  it("lets only an active petugas act on reports, inside the scopes", () => {
    expect(canActOnReport(petugas, at("kota-bandung", "regency_city"))).toBe(true);
    expect(canActOnReport({ ...petugas, is_active: false }, at("kota-bandung", "regency_city"))).toBe(false);
    expect(canActOnReport({ role: "admin", scopes, is_active: true }, at("kota-bandung", "regency_city"))).toBe(false);
    expect(canActOnReport({ role: "moderator", scopes, is_active: true }, at("kota-bandung", "regency_city"))).toBe(false);
  });

  it("gives moderation to admins and moderators, staff management to admins, while active", () => {
    const as = (role: StaffAccess["role"], is_active = true): StaffAccess => ({ role, scopes: [], is_active });
    expect([canModerate(as("admin")), canModerate(as("moderator")), canModerate(as("petugas"))]).toEqual([true, true, false]);
    expect([canManageStaff(as("admin")), canManageStaff(as("moderator")), canManageStaff(as("petugas"))]).toEqual([true, false, false]);
    expect([isPetugas(as("petugas")), isPetugas(as("admin"))]).toEqual([true, false]);
    expect([canModerate(as("admin", false)), canManageStaff(as("admin", false)), isPetugas(as("petugas", false))]).toEqual([false, false, false]);
  });
});

describe("agency actions by status", () => {
  const statuses: ReportStatus[] = ["pending_verification", "verified", "in_repair", "repair_claimed", "disputed", "repair_reported", "repaired"];

  it("claims a repair unless it is already claimed or confirmed (a disputed report can be claimed again)", () => {
    expect(statuses.filter((status) => claimRefusal({ status }) === null)).toEqual(["pending_verification", "verified", "in_repair", "disputed", "repair_reported"]);
    expect(canClaimFix(petugas, at("kota-bandung", "regency_city", "disputed"))).toBe(true);
    expect(canClaimFix(petugas, at("kota-bandung", "regency_city", "repair_claimed"))).toBe(false);
    expect(canClaimFix(petugas, at("kota-depok", "regency_city", "verified"))).toBe(false);
  });

  it("starts a repair only before work began", () => {
    expect(statuses.filter((status) => startRepairRefusal({ status }) === null)).toEqual(["pending_verification", "verified"]);
    expect(canStartRepair(petugas, at("kota-bandung", "unknown", "pending_verification"))).toBe(true);
    expect(canStartRepair(petugas, at("kota-bandung", "unknown", "in_repair"))).toBe(false);
  });
});

describe("repair review", () => {
  it("lets a moderator decide only on a repair citizens confirmed without an agency claim", () => {
    const statuses: ReportStatus[] = ["pending_verification", "verified", "in_repair", "repair_claimed", "disputed", "repair_reported", "repaired"];
    expect(statuses.filter((status) => repairReviewRefusal({ status }) === null)).toEqual(["repair_reported"]);
  });

  it("counts a report as verified once staff confirmed it", () => {
    expect(isVerified({ verified_at: "2026-12-01T00:00:00.000Z" })).toBe(true);
    expect(isVerified({ verified_at: undefined })).toBe(false);
  });
});

describe("review queue", () => {
  it("holds back flagged reports until staff looked at them", () => {
    expect(awaitsReview({ needs_human_review: true, status: "pending_verification" })).toBe(true);
    expect(awaitsReview({ needs_human_review: true, status: "verified" })).toBe(false);
    expect(awaitsReview({ needs_human_review: true, status: "in_repair" })).toBe(false);
    expect(awaitsReview({ needs_human_review: false, status: "pending_verification" })).toBe(false);
  });
});

describe("accounts", () => {
  it("compares emails trimmed and lowercase", () => {
    expect(normalizeEmail("  Petugas@Dinas.Go.Id ")).toBe("petugas@dinas.go.id");
  });

  it("refuses short, overlong, common or personal passwords", () => {
    const account = { email: "Budi.Santoso@dinas.go.id", name: "Budi Santoso" };
    expect(passwordProblem("pendek", account)).toMatch(/minimal 10/);
    expect(passwordProblem("x".repeat(201), account)).toMatch(/maksimal 200/);
    expect(passwordProblem("Password123", account)).toMatch(/mudah ditebak/);
    expect(passwordProblem("aaaaaaaaaaaa", account)).toMatch(/mudah ditebak/);
    expect(passwordProblem("budi.santoso", account)).toMatch(/email/);
    expect(passwordProblem("budi.santoso@dinas.go.id", account)).toMatch(/email/);
    expect(passwordProblem("BUDI SANTOSO", account)).toMatch(/nama/);
    expect(passwordProblem("jalan berlubang di tikungan", account)).toBeNull();
  });
});
