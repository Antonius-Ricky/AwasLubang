import { isPetugas } from "@/lib/domain/staff";
import { startRepair } from "@/lib/server/agency";
import { clientIp, notFound, respond } from "@/lib/server/http";
import { isReportId } from "@/lib/server/params";
import { requireStaffChange } from "@/lib/server/sessions";

/** POST /api/staff/reports/:id/start-repair: a petugas marks a report in their scope "Dalam Perbaikan" (Report). */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requireStaffChange(request, isPetugas);
    const { id } = await params;
    if (!isReportId(id)) throw notFound("Laporan tidak ditemukan.");
    return startRepair(user, id, clientIp(request));
  });
}
