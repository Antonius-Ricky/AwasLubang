import { canManageStaff } from "@/lib/domain/staff";
import { AUDIT_PAGE_SIZE, listAudit } from "@/lib/server/audit";
import { HttpError, respond } from "@/lib/server/http";
import { requireStaff } from "@/lib/server/sessions";

/** GET /api/admin/audit-log?before=&limit=: staff actions, newest first (AuditPage, admin only). */
export function GET(request: Request) {
  return respond(async () => {
    await requireStaff(request, canManageStaff);
    const query = new URL(request.url).searchParams;
    const before = query.get("before");
    const limit = query.get("limit");
    if ((before && !/^\d{1,15}$/.test(before)) || (limit && !/^\d{1,3}$/.test(limit))) {
      throw new HttpError(400, "invalid_query", "Parameter tidak valid: before, limit.");
    }
    return listAudit(before ? Number(before) : undefined, Math.min(Math.max(Number(limit) || AUDIT_PAGE_SIZE, 1), 200));
  });
}
