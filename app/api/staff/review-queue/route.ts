import { canModerate } from "@/lib/domain/staff";
import { respond } from "@/lib/server/http";
import { reviewQueue } from "@/lib/server/moderation";
import { requireStaff } from "@/lib/server/sessions";

/** GET /api/staff/review-queue: reports to verify and fix confirmations to review (ReviewQueue). */
export function GET(request: Request) {
  return respond(async () => {
    await requireStaff(request, canModerate);
    return reviewQueue();
  });
}
