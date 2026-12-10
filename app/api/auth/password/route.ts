import { changePassword, changePasswordBody } from "@/lib/server/authFlows";
import { respond } from "@/lib/server/http";
import { readJson } from "@/lib/server/json";
import { requireStaffChange } from "@/lib/server/sessions";

/** POST /api/auth/password {current_password, new_password}: changes the own password; ends all other sessions. */
export function POST(request: Request) {
  return respond(async () => {
    const session = await requireStaffChange(request);
    return changePassword(request, session, await readJson(request, changePasswordBody));
  });
}
