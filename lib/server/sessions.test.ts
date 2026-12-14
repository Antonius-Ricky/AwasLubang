import { describe, expect, it } from "vitest";
import { clearedSessionCookies, readCookie, SESSION_MAX_MS, sessionCookies } from "./sessions";

const request = (url: string, cookie?: string) => new Request(url, { headers: cookie ? { Cookie: cookie } : {} });
const token = "a".repeat(43);

describe("session cookies", () => {
  it("reads one cookie out of the Cookie header", () => {
    const req = request("http://localhost/", `theme=dark; al_session=${token}; al_staff=1`);
    expect(readCookie(req, "al_session")).toBe(token);
    expect(readCookie(req, "al_staff")).toBe("1");
    expect(readCookie(req, "missing")).toBeNull();
    expect(readCookie(request("http://localhost/"), "al_session")).toBeNull();
  });

  it("keeps the session token HttpOnly and SameSite=Lax, next to a readable hint without the token", () => {
    const [session, hint] = sessionCookies(token, request("http://localhost/"));
    expect(session).toBe(`al_session=${token}; Path=/; SameSite=Lax; Max-Age=${SESSION_MAX_MS / 1000}; HttpOnly`);
    expect(hint).toBe(`al_staff=1; Path=/; SameSite=Lax; Max-Age=${SESSION_MAX_MS / 1000}`);
  });

  it("adds Secure over HTTPS, and clears both cookies on logout", () => {
    expect(sessionCookies(token, request("https://awaslubang.example/")).every((c) => c.includes("; Secure"))).toBe(true);
    const cleared = clearedSessionCookies(request("https://awaslubang.example/"));
    expect(cleared[0]).toMatch(/^al_session=; .*Max-Age=0.*HttpOnly$/);
    expect(cleared[1]).toMatch(/^al_staff=; .*Max-Age=0/);
  });
});
