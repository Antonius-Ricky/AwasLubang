import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "./http";
import { assertSameOrigin, isSecureRequest, requestHost, siteOrigin } from "./origin";

const request = (headers: Record<string, string>, url = "http://localhost:3000/api/auth/login") =>
  new Request(url, { method: "POST", headers: { Host: new URL(url).host, ...headers } });

function refused(run: () => void): string | null {
  try {
    run();
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(HttpError);
    return (e as HttpError).code;
  }
}

afterEach(() => vi.unstubAllEnvs());

describe("assertSameOrigin", () => {
  it("accepts requests from a page of this site", () => {
    expect(refused(() => assertSameOrigin(request({ "Sec-Fetch-Site": "same-origin", Origin: "http://localhost:3000" })))).toBeNull();
    expect(refused(() => assertSameOrigin(request({ Origin: "http://localhost:3000" })))).toBeNull();
    expect(refused(() => assertSameOrigin(request({ "Sec-Fetch-Site": "same-origin" })))).toBeNull();
  });

  it("refuses other sites, sibling subdomains, opaque origins and requests that name no origin", () => {
    expect(refused(() => assertSameOrigin(request({ "Sec-Fetch-Site": "cross-site", Origin: "https://evil.example" })))).toBe("cross_site");
    expect(refused(() => assertSameOrigin(request({ "Sec-Fetch-Site": "same-site", Origin: "http://api.localhost:3000" })))).toBe("cross_site");
    expect(refused(() => assertSameOrigin(request({ Origin: "https://evil.example" })))).toBe("cross_site");
    expect(refused(() => assertSameOrigin(request({ Origin: "null" })))).toBe("cross_site");
    expect(refused(() => assertSameOrigin(request({ "Sec-Fetch-Site": "same-origin", Origin: "http://localhost:4000" })))).toBe("cross_site");
    expect(refused(() => assertSameOrigin(request({})))).toBe("cross_site");
  });

  it("compares with the host the browser addressed behind a proxy", () => {
    const behindProxy = request({ Origin: "https://awaslubang.example", "X-Forwarded-Host": "awaslubang.example" }, "http://10.0.0.5:3000/api/x");
    expect(requestHost(behindProxy)).toBe("awaslubang.example");
    expect(refused(() => assertSameOrigin(behindProxy))).toBeNull();
  });
});

describe("site address", () => {
  it("knows HTTPS from the URL or the proxy, and always in production", () => {
    expect(isSecureRequest(request({}))).toBe(false);
    expect(isSecureRequest(request({}, "https://awaslubang.example/x"))).toBe(true);
    expect(isSecureRequest(request({ "X-Forwarded-Proto": "https" }))).toBe(true);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(isSecureRequest(request({}))).toBe(true);
  });

  it("builds the links an admin copies from the address the browser used", () => {
    expect(siteOrigin(request({}))).toBe("http://localhost:3000");
    expect(siteOrigin(request({ "X-Forwarded-Proto": "https", "X-Forwarded-Host": "awaslubang.example" }))).toBe("https://awaslubang.example");
  });
});
