import { describe, expect, it } from "vitest";
import { burnPasswordCheck, hashPassword, needsRehash, verifyPassword } from "./passwords";

describe("staff passwords", () => {
  it("stores argon2id in PHC form with a fresh salt, and verifies only the right password", async () => {
    const stored = await hashPassword("jalan berlubang di tikungan");
    expect(stored).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    expect(await hashPassword("jalan berlubang di tikungan")).not.toBe(stored);
    expect(await verifyPassword("jalan berlubang di tikungan", stored)).toBe(true);
    expect(await verifyPassword("jalan berlubang di tikungan ", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  it("never matches a malformed or foreign hash", async () => {
    for (const stored of ["", "plain-text", "$2b$10$abcdefghijklmnopqrstuv", "$argon2i$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaA"]) {
      expect(await verifyPassword("anything", stored)).toBe(false);
      expect(needsRehash(stored)).toBe(true);
    }
  });

  it("asks for a rehash when the stored cost differs from the current one", async () => {
    const stored = await hashPassword("jalan berlubang di tikungan");
    expect(needsRehash(stored)).toBe(false);
    expect(needsRehash(stored.replace("t=2", "t=3"))).toBe(true);
  });

  it("does the same work for an unknown email", async () => {
    await expect(burnPasswordCheck("whatever")).resolves.toBeUndefined();
  });
});
