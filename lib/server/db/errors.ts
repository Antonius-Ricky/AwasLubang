/**
 * The Postgres error code (SQLSTATE) of a failed query, or null. Drizzle wraps
 * driver errors, so the code may sit on a `cause` a few levels down.
 */
export function pgErrorCode(e: unknown, depth = 0): string | null {
  if (!(e instanceof Error) || depth > 5) return null;
  const code = (e as { code?: unknown }).code;
  if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
  return pgErrorCode(e.cause, depth + 1);
}

/** A UNIQUE or PRIMARY KEY constraint refused the row (e.g. a second confirmation from one device). */
export const isUniqueViolation = (e: unknown) => pgErrorCode(e) === "23505";
