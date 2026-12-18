import type { BaseLifecycleStatus, FixConfirmation, ReportStatus } from "@/lib/types";
import { daysBetween } from "@/lib/utils/days";

/**
 * Citizen fix-confirmation rules. "Diperbaiki" is never a unilateral claim.
 *
 * Inputs: the base lifecycle status (pending/verified/in_repair), an optional
 * official repair claim timestamp, an optional moderator approval of the
 * repair, and the list of citizen confirmations.
 *
 * Counting:
 *   - Only the FIRST confirmation per deviceId counts (one per device per report).
 *   - A confirmation counts only if it is not flagged needs_human_review
 *     (unclear photo, or the citizen's choice contradicts the photo verdict).
 *     Flagged ones are reported as `pending_review` and never move the status.
 *
 * Status:
 *   1. 2+ counted "repaired" confirmations, and the road agency claimed the
 *      repair or a moderator approved it            -> "repaired"
 *        fixed_at       = time of the 2nd counted repaired confirmation
 *        after_photo    = photo of the 1st counted repaired confirmation
 *      2+ counted "repaired" confirmations alone    -> "repair_reported"
 *        (counts as open: citizens alone could hide a real hole, so a
 *        moderator approves or rejects the repair first)
 *   2. claim exists and 2+ counted "still_damaged" confirmations made after
 *      the claim                                   -> "disputed" (counts as open)
 *   3. claim exists                                -> "repair_claimed" (counts as open)
 *        claim_stale    = claim is 14+ days old with 0 counted repaired confirmations
 *   4. otherwise                                   -> base lifecycle status
 *
 * Only "repaired" counts as repaired in any statistic.
 */
export const REQUIRED_CONFIRMATIONS = 2;
export const CLAIM_STALE_DAYS = 14;

export type RepairInput = {
  base_status: BaseLifecycleStatus;
  official_fix_claimed_at?: string;
  repair_verified_at?: string;
  fix_confirmations: FixConfirmation[];
};

export type RepairResolution = {
  status: ReportStatus;
  fixed_at?: string;
  disputed_at?: string;
  after_photo_url: string | null;
  repaired_count: number;
  still_damaged_count: number;
  pending_review_count: number;
  claim_stale: boolean;
};

export function resolveRepairStatus(input: RepairInput, now: Date | number = Date.now()): RepairResolution {
  const sorted = [...input.fix_confirmations].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

  const seen = new Set<string>();
  const counted: FixConfirmation[] = [];
  let pendingReview = 0;
  for (const c of sorted) {
    if (seen.has(c.deviceId)) continue;
    seen.add(c.deviceId);
    if (c.needs_human_review) pendingReview += 1;
    else counted.push(c);
  }

  const repaired = counted.filter((c) => c.verdict === "repaired");
  const claimAt = input.official_fix_claimed_at ? Date.parse(input.official_fix_claimed_at) : null;
  const stillDamaged = counted.filter(
    (c) => c.verdict === "still_damaged" && (claimAt === null || Date.parse(c.created_at) >= claimAt),
  );

  const base = {
    repaired_count: repaired.length,
    still_damaged_count: stillDamaged.length,
    pending_review_count: pendingReview,
    after_photo_url: null as string | null,
    claim_stale: false,
  };

  if (repaired.length >= REQUIRED_CONFIRMATIONS) {
    if (claimAt === null && !input.repair_verified_at) return { ...base, status: "repair_reported" };
    return {
      ...base,
      status: "repaired",
      fixed_at: repaired[REQUIRED_CONFIRMATIONS - 1]!.created_at,
      after_photo_url: repaired[0]!.photo_url,
    };
  }

  if (claimAt !== null) {
    if (stillDamaged.length >= REQUIRED_CONFIRMATIONS) {
      return { ...base, status: "disputed", disputed_at: stillDamaged[REQUIRED_CONFIRMATIONS - 1]!.created_at };
    }
    const stale = repaired.length === 0 && daysBetween(claimAt, now) >= CLAIM_STALE_DAYS;
    return { ...base, status: "repair_claimed", claim_stale: stale };
  }

  return { ...base, status: input.base_status };
}

/** Whether a report still counts as open in statistics. */
export const countsAsOpen = (status: ReportStatus) => status !== "repaired";
