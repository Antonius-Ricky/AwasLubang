import { networkHash, requireDevice, respond, viewerHash } from "@/lib/server/http";
import { readForm, parseReportForm } from "@/lib/server/forms";
import { parseReportFilters } from "@/lib/server/params";
import { readPhoto } from "@/lib/server/photos";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import { listReports } from "@/lib/server/reports";
import { assertPhotosAccepted } from "@/lib/server/storage";
import { submitReport } from "@/lib/server/submitReport";

/** GET /api/reports?danger=&types=&status=&age=&regionId=&provinceId=&openOnly=&repairedOnly=&sort=&limit=&bbox=&minUpvotes= */
export function GET(request: Request) {
  return respond(() => listReports(parseReportFilters(new URL(request.url).searchParams), viewerHash(request)));
}

/** POST /api/reports (multipart: photo, lat, lng, duration_estimate, causes_accidents, is_lit, road_authority, lane_position, description) -> Report */
export function POST(request: Request) {
  return respond(async () => {
    const device = requireDevice(request);
    assertPhotosAccepted();
    await enforceRateLimit("report", device, networkHash(request));
    const form = await readForm(request);
    const input = parseReportForm(form);
    return submitReport(input, await readPhoto(form), device);
  });
}
