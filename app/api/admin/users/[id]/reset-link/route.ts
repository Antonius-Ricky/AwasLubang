import { canManageStaff } from "@/lib/domain/staff";
import { clientIp, notFound, respond } from "@/lib/server/http";
import { siteOrigin } from "@/lib/server/origin";
import { requireStaffChange } from "@/lib/server/sessions";
import { createResetLink } from "@/lib/server/staffAccounts";
import { isUuid } from "@/lib/server/tokens";

/** POST /api/admin/users/:id/reset-link: a one-time password reset link (StaffLink) for the admin to send. */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requireStaffChange(request, canManageStaff);
    const { id } = await params;
    if (!isUuid(id)) throw notFound("Akun staf tidak ditemukan.");
    return createResetLink(user, id, siteOrigin(request), clientIp(request));
  });
}
