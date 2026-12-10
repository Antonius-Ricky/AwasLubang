/**
 * An admin invitation from the command line, for the first admin of a database:
 *
 *   npm run staff:create-admin -- --email admin@example.org [--url https://awaslubang.example]
 *
 * Prints a one-time link (valid 72 hours). Open it, choose a name and a
 * password: no password passes through the command line or the shell history.
 * Later admins, moderators and petugas are invited from /dasbor.
 *
 * `--url` is the site the link opens (default APP_URL, else http://localhost:3000).
 * On a database that is not on this machine it also needs `--remote`, so the
 * production database is never written by accident.
 */
import { closeDb } from "@/lib/server/db/client";
import { createInvite, inviteBody } from "@/lib/server/staffAccounts";
import { describeDatabaseUrl, isLocalDatabaseUrl, loadLocalEnv, requireDatabaseUrl } from "../db/env";
import { arg, siteBase } from "./args";

async function main(): Promise<void> {
  loadLocalEnv();
  const url = requireDatabaseUrl();
  const where = describeDatabaseUrl(url);
  const email = arg("email");
  if (!email) throw new Error("Usage: npm run staff:create-admin -- --email admin@example.org [--url https://site]");
  if (!isLocalDatabaseUrl(url) && !process.argv.includes("--remote")) {
    throw new Error(`${where} is not on this machine. Add --remote to invite an admin there.`);
  }
  const input = inviteBody.parse({ email, role: "admin", scopes: [] });
  const { invite, link } = await createInvite(null, input, siteBase(), null);
  console.log(`Admin invitation for ${invite.email} (${where}):\n\n  ${link.url}\n`);
  console.log(`It works once, until ${link.expires_at}. An older open invitation for this email no longer works.`);
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
