import { logout } from "@/lib/server/authFlows";
import { respond } from "@/lib/server/http";
import { assertSameOrigin } from "@/lib/server/origin";

/** POST /api/auth/logout: ends this browser's session and clears its cookies. */
export function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    return logout(request);
  });
}
