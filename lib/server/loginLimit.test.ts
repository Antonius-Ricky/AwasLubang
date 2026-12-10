import { describe, expect, it } from "vitest";
import { LOGIN_LIMITS, LOGIN_WINDOW_MS, loginLimited, loginWindowStart } from "./loginLimit";

describe("login limit", () => {
  it("allows 5 failures per email and network, and 50 per network, in 15-minute windows", () => {
    expect(LOGIN_LIMITS).toEqual({ "login:account": 5, "login:network": 50 });
    expect(LOGIN_WINDOW_MS).toBe(15 * 60 * 1000);
  });

  it("starts windows on the quarter hour", () => {
    expect(loginWindowStart(Date.parse("2026-12-10T08:44:59.999Z")).toISOString()).toBe("2026-12-10T08:30:00.000Z");
    expect(loginWindowStart(Date.parse("2026-12-10T08:45:00.000Z")).toISOString()).toBe("2026-12-10T08:45:00.000Z");
  });

  it("says how long until the window ends", () => {
    const start = new Date("2026-12-10T08:30:00.000Z");
    const e = loginLimited(start, Date.parse("2026-12-10T08:40:30.000Z"));
    expect([e.status, e.code, e.headers["Retry-After"]]).toEqual([429, "rate_limited", "270"]);
    expect(e.message).toBe("Terlalu banyak percobaan masuk. Coba lagi dalam 5 menit.");
  });
});
