import { notFound, respond, viewerHash } from "@/lib/server/http";
import { isReportId } from "@/lib/server/params";
import { getReport } from "@/lib/server/reports";

/** GET /api/reports/:id (404 when unknown or hidden by a moderator) */
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await params;
    const report = isReportId(id) ? await getReport(id, viewerHash(request)) : null;
    if (!report) throw notFound("Laporan tidak ditemukan.");
    return report;
  });
}
