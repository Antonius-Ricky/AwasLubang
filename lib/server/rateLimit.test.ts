import { describe, expect, it } from "vitest";
import { RATE_LIMITS, rateLimited, windowStart } from "./rateLimit";

// The counting itself runs against Postgres: npm run db:write-check.

describe("rate limit windows", () => {
  it("counts in fixed hours", () => {
    const now = Date.parse("2026-12-09T10:42:17.500Z");
    expect(windowStart(now).toISOString()).toBe("2026-12-09T10:00:00.000Z");
    expect(windowStart(Date.parse("2026-12-09T10:59:59.999Z")).toISOString()).toBe("2026-12-09T10:00:00.000Z");
    expect(windowStart(Date.parse("2026-12-09T11:00:00.000Z")).toISOString()).toBe("2026-12-09T11:00:00.000Z");
  });

  it("tells the citizen how long to wait, and the browser via Retry-After", () => {
    const now = Date.parse("2026-12-09T10:42:17.500Z");
    const e = rateLimited(windowStart(now), now);
    expect([e.status, e.code]).toEqual([429, "rate_limited"]);
    expect(e.headers).toEqual({ "Retry-After": String(17 * 60 + 43) });
    expect(e.message).toContain("18 menit");

    const lastSecond = Date.parse("2026-12-09T10:59:59.900Z");
    expect(rateLimited(windowStart(lastSecond), lastSecond).headers["Retry-After"]).toBe("1");
  });

  it("allows more per network than per device (phones share carrier IPs)", () => {
    for (const { device, network } of Object.values(RATE_LIMITS)) expect(network).toBeGreaterThanOrEqual(device * 5);
  });
});
