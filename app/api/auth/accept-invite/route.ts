import { acceptInvite, acceptInviteBody } from "@/lib/server/authFlows";
import { respond } from "@/lib/server/http";
import { readJson } from "@/lib/server/json";
import { assertSameOrigin } from "@/lib/server/origin";

/** POST /api/auth/accept-invite {token, name, password}: creates the invited account and logs it in. */
export function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    return acceptInvite(request, await readJson(request, acceptInviteBody));
  });
}
