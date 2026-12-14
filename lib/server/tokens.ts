import { createHash, randomBytes, randomUUID } from "node:crypto";

/**
 * Secrets for staff sessions (the al_session cookie) and one-time links
 * (invitations, password resets): 32 random bytes in base64url. The database
 * keeps only their SHA-256, so a copy of its tables opens nothing.
 */

export const newSecret = () => randomBytes(32).toString("base64url");

/** Shape of newSecret(): checked before any lookup. */
export const SECRET_FORMAT = /^[A-Za-z0-9_-]{43}$/;

export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

export const newId = () => randomUUID();

/** Shape of newId(): staff accounts and invitations. */
export const isUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
