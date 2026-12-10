import { NextResponse, type NextRequest } from "next/server";
import { STAFF_SESSION_COOKIE } from "@/lib/domain/staff";

/**
 * Staff pages need a login. Without a session cookie, /dasbor goes straight to
 * /masuk (and back after logging in). Whether the cookie is still a valid
 * session is checked by the page itself (app/dasbor/page.tsx) and by every
 * staff endpoint; this only saves a round trip.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.get(STAFF_SESSION_COOKIE)?.value) return NextResponse.next();
  const login = new URL("/masuk", request.url);
  login.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

export const config = { matcher: ["/dasbor/:path*"] };
