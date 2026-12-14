import { login, loginBody } from "@/lib/server/authFlows";
import { respond } from "@/lib/server/http";
import { readJson } from "@/lib/server/json";
import { assertSameOrigin } from "@/lib/server/origin";

/** POST /api/auth/login {email, password}: staff login. Sets the session cookies; returns StaffUser. */
export function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    return login(request, await readJson(request, loginBody));
  });
}
