import { canManageStaff } from "@/lib/domain/staff";
import { clientIp, notFound, respond } from "@/lib/server/http";
import { requireStaffChange } from "@/lib/server/sessions";
import { revokeInvite } from "@/lib/server/staffAccounts";
import { isUuid } from "@/lib/server/tokens";

/** DELETE /api/admin/invites/:id: revokes an open invitation; its link stops working. */
export function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requireStaffChange(request, canManageStaff);
    const { id } = await params;
    if (!isUuid(id)) throw notFound("Undangan tidak ditemukan atau sudah tidak berlaku.");
    return revokeInvite(user, id, clientIp(request));
  });
}
