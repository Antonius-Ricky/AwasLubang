import { isPetugas } from "@/lib/domain/staff";
import { myReports } from "@/lib/server/agency";
import { respond } from "@/lib/server/http";
import { requireStaff } from "@/lib/server/sessions";

/** GET /api/staff/reports: open reports in the logged-in petugas's scopes (Report[]). */
export function GET(request: Request) {
  return respond(async () => {
    const { user } = await requireStaff(request, isPetugas);
    return myReports(user);
  });
}
