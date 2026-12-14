import { resetPassword, resetPasswordBody } from "@/lib/server/authFlows";
import { respond } from "@/lib/server/http";
import { readJson } from "@/lib/server/json";
import { assertSameOrigin } from "@/lib/server/origin";

/** POST /api/auth/reset-password {token, password}: new password from a reset link; ends all other sessions. */
export function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    return resetPassword(request, await readJson(request, resetPasswordBody));
  });
}
