import { canModerate } from "@/lib/domain/staff";
import { clientIp, notFound, respond } from "@/lib/server/http";
import { readJson } from "@/lib/server/json";
import { hideReport, hideReportBody } from "@/lib/server/moderation";
import { isReportId } from "@/lib/server/params";
import { requireStaffChange } from "@/lib/server/sessions";

/** POST /api/staff/reports/:id/hide {reason, note?}: hides the report from the public (its page and every list). */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requireStaffChange(request, canModerate);
    const { id } = await params;
    if (!isReportId(id)) throw notFound("Laporan tidak ditemukan.");
    return hideReport(user, id, await readJson(request, hideReportBody), clientIp(request));
  });
}
