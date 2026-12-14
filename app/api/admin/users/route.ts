import { canManageStaff } from "@/lib/domain/staff";
import { respond } from "@/lib/server/http";
import { requireStaff } from "@/lib/server/sessions";
import { listStaff } from "@/lib/server/staffAccounts";

/** GET /api/admin/users: every staff account (admin only). */
export function GET(request: Request) {
  return respond(async () => {
    await requireStaff(request, canManageStaff);
    return listStaff();
  });
}
