import { respond } from "@/lib/server/http";
import { requireStaff } from "@/lib/server/sessions";

/** GET /api/auth/me: the logged-in staff member (StaffUser), or 401. */
export function GET(request: Request) {
  return respond(async () => (await requireStaff(request)).user);
}
