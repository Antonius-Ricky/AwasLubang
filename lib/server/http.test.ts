import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError, respond, viewerHash } from "./http";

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
