import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp, HttpError, networkHash, requireDevice, respond, viewerHash, WithCookies } from "./http";

const body = async (res: Response) => ({ status: res.status, json: await res.json(), cache: res.headers.get("cache-control") });

describe("respond", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends the result as JSON that is never cached", async () => {
    expect(await body(await respond(async () => ({ ok: 1 })))).toEqual({ status: 200, json: { ok: 1 }, cache: "no-store" });
  });

  it("turns an HttpError into its status and { code, message }", async () => {
    const res = await respond(async () => {
      throw new HttpError(404, "not_found", "Laporan tidak ditemukan.");
    });
    expect(await body(res)).toEqual({ status: 404, json: { code: "not_found", message: "Laporan tidak ditemukan." }, cache: "no-store" });
  });

  it("sends the extra headers of an HttpError, without letting them make the reply cacheable", async () => {
    const res = await respond(async () => {
      throw new HttpError(429, "rate_limited", "Coba lagi nanti.", { "Retry-After": "120", "Cache-Control": "public, max-age=60" });
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("120");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 503 when the database cannot be reached, also when the driver error is wrapped", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const refused = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5433"), { code: "ECONNREFUSED" });
    const res = await respond(async () => {
      throw new Error("Failed query: select ...", { cause: refused });
    });
    expect((await body(res)).status).toBe(503);
  });

  it("answers 500 for anything else, without leaking the error text", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await respond(async () => {
      throw new Error('relation "secret_table" does not exist');
    });
    const { status, json } = await body(res);
    expect(status).toBe(500);
    expect(json.code).toBe("server_error");
    expect(JSON.stringify(json)).not.toContain("secret_table");
  });
});

describe("viewerHash", () => {
  afterEach(() => vi.unstubAllEnvs());
  const request = (id?: string) => new Request("http://localhost/api/reports", { headers: id === undefined ? {} : { "X-Device-Id": id } });

  it("hashes a well-formed device id and never returns it as is", () => {
    vi.stubEnv("DEVICE_SALT", "test-salt-only-for-unit-tests-0123456789");
    const id = "0b9f6c2e-3a41-4c55-9d7e-2f6a1b8c9d0e";
    const hash = viewerHash(request(id));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(id);
    expect(viewerHash(request(id))).toBe(hash);
  });

  it("treats a missing or malformed id as anonymous", () => {
    vi.stubEnv("DEVICE_SALT", "test-salt-only-for-unit-tests-0123456789");
    expect(viewerHash(request())).toBeNull();
    expect(viewerHash(request("short"))).toBeNull();
    expect(viewerHash(request("<script>alert(1)</script>"))).toBeNull();
  });
});

describe("requireDevice and networkHash", () => {
  afterEach(() => vi.unstubAllEnvs());
  const request = (headers: Record<string, string>) => new Request("http://localhost/api/reports", { method: "POST", headers });

  it("requires a device id for a write", () => {
    vi.stubEnv("DEVICE_SALT", "test-salt-only-for-unit-tests-0123456789");
    expect(requireDevice(request({ "X-Device-Id": "0b9f6c2e-3a41-4c55-9d7e-2f6a1b8c9d0e" }))).toMatch(/^[0-9a-f]{64}$/);
    expect(() => requireDevice(request({}))).toThrow(expect.objectContaining({ status: 400, code: "device_required" }));
    expect(() => requireDevice(request({ "X-Device-Id": "x" }))).toThrow(HttpError);
  });

  it("hashes the first forwarded address, so no IP address is kept", () => {
    vi.stubEnv("DEVICE_SALT", "test-salt-only-for-unit-tests-0123456789");
    const first = networkHash(request({ "X-Forwarded-For": "203.0.113.7, 10.0.0.1" }));
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(first).not.toContain("203.0.113.7");
    expect(networkHash(request({ "X-Forwarded-For": "203.0.113.7" }))).toBe(first);
    expect(networkHash(request({ "X-Real-IP": "203.0.113.7" }))).toBe(first);
    expect(networkHash(request({ "X-Forwarded-For": "203.0.113.8" }))).not.toBe(first);
    // A device id that happens to equal an address must not share its counter.
    expect(networkHash(request({}))).not.toBe(first);
  });
});

describe("WithCookies and clientIp", () => {
  it("sets every cookie of a WithCookies result next to the JSON body", async () => {
    const res = await respond(async () => new WithCookies({ ok: true }, ["a=1; Path=/; HttpOnly", "b=2; Path=/"]));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.getSetCookie()).toEqual(["a=1; Path=/; HttpOnly", "b=2; Path=/"]);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("reads the sender's address like networkHash does", () => {
    const request = (headers: Record<string, string>) => new Request("http://localhost/", { headers });
    expect(clientIp(request({ "X-Forwarded-For": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(request({ "X-Real-IP": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(request({}))).toBeNull();
  });
});
