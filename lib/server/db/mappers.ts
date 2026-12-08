import type { FixConfirmation } from "@/lib/types";
import type { FixConfirmationRow } from "./schema";

/**
 * Database confirmations -> the list resolveRepairStatus() takes.
 *
 *   review_status "rejected"  dropped (a moderator ruled it out)
 *   review_status "pending"   needs_human_review = true (shown, never counted)
 *   "none" / "accepted"       counted
 *
 * `deviceId` carries the device HASH: the domain rules only compare ids for
 * equality. Never send it to the browser as is (the API blanks it).
 */
export function toDomainConfirmations(rows: FixConfirmationRow[], photoUrl: (key: string) => string = (key) => key): FixConfirmation[] {
  return rows
    .filter((r) => r.reviewStatus !== "rejected")
    .map((r) => ({
      id: r.id,
      deviceId: r.deviceHash,
      photo_url: photoUrl(r.photoKey),
      verdict: r.verdict,
      photo_verdict: r.photoVerdict,
      needs_human_review: r.reviewStatus === "pending",
      created_at: r.createdAt.toISOString(),
    }));
}
