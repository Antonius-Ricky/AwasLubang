import { argon2, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Staff passwords (docs/backend-plan.md, section 4): argon2id from Node's own
 * crypto module (Node 24.7 or later; package.json pins Node 24), stored in the
 * PHC string format that argon2 tools share:
 *
 *   $argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>      (base64 without padding)
 *
 * The cost is OWASP's minimum for argon2id (19 MiB, 2 passes), about 50 ms on a
 * laptop. A stored hash made with other settings still verifies, and
 * needsRehash() tells the login to store it again with the current ones.
 */

type Cost = { memory: number; passes: number; parallelism: number };

const COST: Cost = { memory: 19456, passes: 2, parallelism: 1 };
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const PHC = /^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,3}),p=(\d{1,2})\$([A-Za-z0-9+/]{11,})\$([A-Za-z0-9+/]{22,})$/;

const b64 = (bytes: Buffer) => bytes.toString("base64").replace(/=+$/, "");

function derive(password: string, salt: Buffer, cost: Cost, length: number): Promise<Buffer> {
  if (typeof argon2 !== "function") throw new Error("Password hashing needs Node.js 24.7 or later (crypto.argon2).");
  return new Promise((resolve, reject) => {
    argon2("argon2id", { message: password, nonce: salt, tagLength: length, ...cost }, (err, key) =>
      err ? reject(err) : resolve(Buffer.from(key)),
    );
  });
}

function parse(stored: string): { cost: Cost; salt: Buffer; hash: Buffer } | null {
  const m = PHC.exec(stored);
  if (!m) return null;
  return {
    cost: { memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]) },
    salt: Buffer.from(m[4]!, "base64"),
    hash: Buffer.from(m[5]!, "base64"),
  };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(password, salt, COST, HASH_BYTES);
  return `$argon2id$v=19$m=${COST.memory},t=${COST.passes},p=${COST.parallelism}$${b64(salt)}$${b64(hash)}`;
}

/** True when `password` matches the stored hash. A malformed hash never matches. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parse(stored);
  if (!parsed) return false;
  const actual = await derive(password, parsed.salt, parsed.cost, parsed.hash.length);
  return timingSafeEqual(actual, parsed.hash);
}

/** The stored hash uses other settings than hashPassword() does now. */
export function needsRehash(stored: string): boolean {
  const parsed = parse(stored);
  return !parsed || Object.entries(COST).some(([k, v]) => parsed.cost[k as keyof Cost] !== v);
}

let dummy: Promise<string> | undefined;

/** The same work as a real check, for a login with an unknown email: both take as long. */
export async function burnPasswordCheck(password: string): Promise<void> {
  dummy ??= hashPassword(b64(randomBytes(12)));
  await verifyPassword(password, await dummy);
}
