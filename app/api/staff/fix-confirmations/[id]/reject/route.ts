import { canModerate } from "@/lib/domain/staff";
import { clientIp, notFound, respond } from "@/lib/server/http";
import { reviewConfirmation } from "@/lib/server/moderation";
import { isReportId } from "@/lib/server/params";
import { requireStaffChange } from "@/lib/server/sessions";

/** POST /api/staff/fix-confirmations/:id/reject: a confirmation waiting for review is ignored (Report). */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requireStaffChange(request, canModerate);
    const { id } = await params;
    if (!isReportId(id)) throw notFound("Konfirmasi tidak ditemukan.");
    return reviewConfirmation(user, id, "rejected", clientIp(request));
  });
}
