import { describe, expect, it } from "vitest";
import { isUniqueViolation, pgErrorCode } from "./errors";

const pgError = (code: string) => Object.assign(new Error("duplicate key value violates unique constraint"), { code });

describe("pgErrorCode", () => {
  it("finds the SQLSTATE on the error or on a wrapped cause", () => {
    expect(pgErrorCode(pgError("23505"))).toBe("23505");
    const wrapped = new Error("Failed query: insert into fix_confirmations ...", { cause: pgError("23505") });
    expect(pgErrorCode(new Error("outer", { cause: wrapped }))).toBe("23505");
    expect(isUniqueViolation(wrapped)).toBe(true);
  });

  it("ignores codes that are not SQLSTATEs and anything that is not an error", () => {
    expect(pgErrorCode(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }))).toBeNull();
    expect(pgErrorCode("23505")).toBeNull();
    expect(pgErrorCode(null)).toBeNull();
    expect(isUniqueViolation(pgError("23503"))).toBe(false);
  });
});
