import { inviteInfo, linkBody } from "@/lib/server/authFlows";
import { respond } from "@/lib/server/http";
import { readJson } from "@/lib/server/json";
import { assertSameOrigin } from "@/lib/server/origin";

/**
 * POST /api/auth/invite {token}: what an invitation link is for (email, role),
 * shown before the form. The token travels in the body, never in a URL.
 */
export function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    return inviteInfo((await readJson(request, linkBody)).token);
  });
}
