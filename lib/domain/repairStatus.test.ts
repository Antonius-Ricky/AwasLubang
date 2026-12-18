import { describe, expect, it } from "vitest";
import type { CitizenVerdict, FixConfirmation } from "@/lib/types";
import { resolveRepairStatus } from "./repairStatus";
import { daysAgo, TEST_NOW } from "./test-fixtures";

let n = 0;
const conf = (verdict: CitizenVerdict, days: number, o: Partial<FixConfirmation> = {}): FixConfirmation => ({
  id: `fc-${++n}`,
  deviceId: `device-${n}`,
  photo_url: `/after-${n}.jpg`,
  verdict,
  photo_verdict: verdict,
  needs_human_review: false,
  created_at: daysAgo(days),
  ...o,
});

const twoRepaired = () => [conf("repaired", 5), conf("repaired", 3)];

describe("resolveRepairStatus", () => {
  it("makes 2 citizen confirmations plus an agency claim Diperbaiki", () => {
    const res = resolveRepairStatus({ base_status: "in_repair", official_fix_claimed_at: daysAgo(6), fix_confirmations: twoRepaired() }, TEST_NOW);
    expect(res).toMatchObject({ status: "repaired", fixed_at: daysAgo(3), repaired_count: 2 });
    expect(res.after_photo_url).toMatch(/^\/after-/);
  });

  it("holds 2 citizen confirmations without an agency claim for a moderator (still open)", () => {
    const res = resolveRepairStatus({ base_status: "verified", fix_confirmations: twoRepaired() }, TEST_NOW);
    expect(res).toMatchObject({ status: "repair_reported", repaired_count: 2, after_photo_url: null });
    expect(res.fixed_at).toBeUndefined();
  });

  it("makes them Diperbaiki once a moderator approves the repair", () => {
    const res = resolveRepairStatus({ base_status: "verified", repair_verified_at: daysAgo(1), fix_confirmations: twoRepaired() }, TEST_NOW);
    expect(res).toMatchObject({ status: "repaired", fixed_at: daysAgo(3) });
  });

  it("never lets one device count twice, nor a confirmation waiting for review", () => {
    const sameDevice = [conf("repaired", 5, { deviceId: "same" }), conf("repaired", 3, { deviceId: "same" })];
    expect(resolveRepairStatus({ base_status: "verified", official_fix_claimed_at: daysAgo(6), fix_confirmations: sameDevice }, TEST_NOW).status).toBe(
      "repair_claimed",
    );
    const flagged = [conf("repaired", 5), conf("repaired", 3, { needs_human_review: true })];
    expect(resolveRepairStatus({ base_status: "verified", fix_confirmations: flagged }, TEST_NOW)).toMatchObject({
      status: "verified",
      pending_review_count: 1,
    });
  });

  it("disputes a claim after 2 'still damaged' confirmations made after it", () => {
    const res = resolveRepairStatus(
      { base_status: "in_repair", official_fix_claimed_at: daysAgo(6), fix_confirmations: [conf("still_damaged", 4), conf("still_damaged", 2)] },
      TEST_NOW,
    );
    expect(res).toMatchObject({ status: "disputed", disputed_at: daysAgo(2) });
  });

  it("marks a claim stale after 14 days without a repaired confirmation", () => {
    expect(resolveRepairStatus({ base_status: "verified", official_fix_claimed_at: daysAgo(15), fix_confirmations: [] }, TEST_NOW)).toMatchObject({
      status: "repair_claimed",
      claim_stale: true,
    });
  });
});
