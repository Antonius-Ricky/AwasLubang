import { canModerate } from "@/lib/domain/staff";
import { clientIp, notFound, respond } from "@/lib/server/http";
import { reviewRepair } from "@/lib/server/moderation";
import { isReportId } from "@/lib/server/params";
import { requireStaffChange } from "@/lib/server/sessions";

/** POST /api/staff/reports/:id/approve-repair: a moderator approves a repair citizens confirmed without an agency claim (Report). */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requireStaffChange(request, canModerate);
    const { id } = await params;
    if (!isReportId(id)) throw notFound("Laporan tidak ditemukan.");
    return reviewRepair(user, id, "approved", clientIp(request));
  });
}
