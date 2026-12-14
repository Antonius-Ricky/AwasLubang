/**
 * A password reset link from the command line, for when no admin can log in
 * to make one in /dasbor (for example the only admin forgot their password):
 *
 *   npm run staff:reset-link -- --email admin@example.org [--url https://awaslubang.example]
 *
 * Prints a one-time link (valid 24 hours) for an active account. Using it ends
 * every session of the account. `--url` and `--remote` as in create-admin.ts.
 */
import { eq } from "drizzle-orm";
import { normalizeEmail } from "@/lib/domain/staff";
import { closeDb, getDb } from "@/lib/server/db/client";
import { users } from "@/lib/server/db/schema";
import { createResetLink } from "@/lib/server/staffAccounts";
import { describeDatabaseUrl, isLocalDatabaseUrl, loadLocalEnv, requireDatabaseUrl } from "../db/env";
import { arg, siteBase } from "./args";

async function main(): Promise<void> {
  loadLocalEnv();
  const url = requireDatabaseUrl();
  const where = describeDatabaseUrl(url);
  const email = arg("email");
  if (!email) throw new Error("Usage: npm run staff:reset-link -- --email admin@example.org [--url https://site]");
  if (!isLocalDatabaseUrl(url) && !process.argv.includes("--remote")) {
    throw new Error(`${where} is not on this machine. Add --remote to make a reset link there.`);
  }
  const [user] = await getDb().select({ id: users.id }).from(users).where(eq(users.email, normalizeEmail(email))).limit(1);
  if (!user) throw new Error(`No staff account with the email ${normalizeEmail(email)} in ${where}.`);
  const link = await createResetLink(null, user.id, siteBase(), null);
  console.log(`Password reset link for ${normalizeEmail(email)} (${where}):\n\n  ${link.url}\n`);
  console.log(`It works once, until ${link.expires_at}.`);
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
