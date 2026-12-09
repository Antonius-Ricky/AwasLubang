import { notAvailableYet, respond, viewerHash } from "@/lib/server/http";
import { parseReportFilters } from "@/lib/server/params";
import { listReports } from "@/lib/server/reports";

/** GET /api/reports?danger=&types=&status=&age=&regionId=&provinceId=&openOnly=&repairedOnly=&sort=&limit=&bbox=&minUpvotes= */
export function GET(request: Request) {
  return respond(() => listReports(parseReportFilters(new URL(request.url).searchParams), viewerHash(request)));
}

/** POST /api/reports (new report) arrives in Phase 2. */
export function POST() {
  return notAvailableYet();
}
