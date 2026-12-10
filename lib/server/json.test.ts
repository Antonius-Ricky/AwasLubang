import { describe, expect, it } from "vitest";
import { z } from "zod";
import { HttpError } from "./http";
import { readJson } from "./json";

const schema = z.object({ email: z.string().max(10), role: z.enum(["admin", "petugas"]) });
const post = (body: string, type = "application/json") =>
  new Request("http://localhost/api/x", { method: "POST", headers: { "Content-Type": type }, body });

async function refusal(run: Promise<unknown>) {
  try {
    await run;
  } catch (e) {
    expect(e).toBeInstanceOf(HttpError);
    return { status: (e as HttpError).status, message: (e as HttpError).message };
  }
  throw new Error("expected an HttpError");
}

describe("readJson", () => {
  it("parses a valid body", async () => {
    expect(await readJson(post('{"email":"a@b.id","role":"admin"}'), schema)).toEqual({ email: "a@b.id", role: "admin" });
    expect(await readJson(post('{"email":"a@b.id","role":"admin"}', "application/json; charset=utf-8"), schema)).toMatchObject({ role: "admin" });
  });

  it("refuses other content types, unreadable JSON and oversized bodies", async () => {
    expect((await refusal(readJson(post("email=a", "application/x-www-form-urlencoded"), schema))).status).toBe(415);
    expect((await refusal(readJson(post("{nope"), schema))).status).toBe(400);
    expect((await refusal(readJson(post(JSON.stringify({ email: "x".repeat(40_000) })), schema))).status).toBe(413);
  });

  it("names the invalid fields", async () => {
    expect(await refusal(readJson(post('{"email":"far-too-long@x.id","role":"boss"}'), schema))).toEqual({
      status: 400,
      message: "Data tidak valid: email, role.",
    });
  });
});
