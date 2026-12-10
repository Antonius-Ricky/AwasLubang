import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

/**
 * Database access for server code (route handlers, metadata, scripts).
 *
 * One pg Pool per server process, created on first use, so `next build` never
 * needs a database. In `next dev` modules are re-evaluated on every change, so
 * the pool is kept on globalThis to avoid leaking connections.
 *
 * On Vercel, DATABASE_URL must be the POOLED connection string from the
 * Neon/Supabase integration, and each instance keeps at most DATABASE_POOL_MAX
 * connections (default 5).
 */
export type Db = NodePgDatabase<typeof schema>;
/** The database or an open transaction (getDb().transaction(async (tx) => ...)). */
export type Executor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

const cache = globalThis as unknown as { __awaslubangPool?: Pool; __awaslubangDb?: Db };

export function getPool(): Pool {
  if (!cache.__awaslubangPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set. See docs/backend-dev.md.");
    const max = Number.parseInt(process.env.DATABASE_POOL_MAX ?? "", 10);
    cache.__awaslubangPool = new Pool({
      connectionString,
      max: Number.isInteger(max) && max > 0 ? max : 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return cache.__awaslubangPool;
}

export function getDb(): Db {
  cache.__awaslubangDb ??= drizzle(getPool(), { schema });
  return cache.__awaslubangDb;
}

/** Closes the pool (scripts only; a server keeps it open). */
export async function closeDb(): Promise<void> {
  const pool = cache.__awaslubangPool;
  cache.__awaslubangPool = undefined;
  cache.__awaslubangDb = undefined;
  await pool?.end();
}
