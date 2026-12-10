import { isPetugas } from "@/lib/domain/staff";
import { claimFix } from "@/lib/server/agency";
import { clientIp, notFound, respond } from "@/lib/server/http";
import { isReportId } from "@/lib/server/params";
import { requireStaffChange } from "@/lib/server/sessions";

/**
 * POST /api/staff/reports/:id/claim-fix: a petugas claims the repair of a report
 * in their scope. It becomes "Klaim Diperbaiki"; "Diperbaiki" still takes 2
 * citizen confirmations (Report).
 */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requireStaffChange(request, isPetugas);
    const { id } = await params;
    if (!isReportId(id)) throw notFound("Laporan tidak ditemukan.");
    return claimFix(user, id, clientIp(request));
  });
}
