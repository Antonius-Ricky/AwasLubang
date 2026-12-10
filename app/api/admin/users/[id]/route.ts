import { canManageStaff } from "@/lib/domain/staff";
import { clientIp, notFound, respond } from "@/lib/server/http";
import { readJson } from "@/lib/server/json";
import { requireStaffChange } from "@/lib/server/sessions";
import { staffUpdateBody, updateStaff } from "@/lib/server/staffAccounts";
import { isUuid } from "@/lib/server/tokens";

/** PATCH /api/admin/users/:id {name?, role?, scopes?, is_active?}: changes a staff account (admin only). */
export function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requireStaffChange(request, canManageStaff);
    const { id } = await params;
    if (!isUuid(id)) throw notFound("Akun staf tidak ditemukan.");
    return updateStaff(user, id, await readJson(request, staffUpdateBody), clientIp(request));
  });
}
