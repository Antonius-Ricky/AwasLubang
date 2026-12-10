import { canManageStaff } from "@/lib/domain/staff";
import { clientIp, respond } from "@/lib/server/http";
import { readJson } from "@/lib/server/json";
import { siteOrigin } from "@/lib/server/origin";
import { requireStaff, requireStaffChange } from "@/lib/server/sessions";
import { createInvite, inviteBody, listInvites } from "@/lib/server/staffAccounts";

/** GET /api/admin/invites: open invitations (admin only). */
export function GET(request: Request) {
  return respond(async () => {
    await requireStaff(request, canManageStaff);
    return listInvites();
  });
}

/** POST /api/admin/invites {email, role, scopes}: invites an email; returns the link to send (CreatedInvite). */
export function POST(request: Request) {
  return respond(async () => {
    const { user } = await requireStaffChange(request, canManageStaff);
    return createInvite(user, await readJson(request, inviteBody), siteOrigin(request), clientIp(request));
  });
}
