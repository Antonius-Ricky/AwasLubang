/**
 * Fills the database with the mock seed (lib/mock/seed.ts): 38 provinces,
 * 18 regions and ~260 reports with their fix confirmations and supports.
 *
 *   npm run db:seed    only when the reports table is empty
 *   npm run db:reset   EMPTIES the tables first, then seeds
 *
 * Both refuse any database that is not on localhost: the seed is fake data
 * (reports, supports, fix confirmations) and must never reach a shared or
 * production database.
 *
 * Report dates are anchored to the day the seed runs (the mock regenerates them
 * relative to "today"), so re-seed when comparing pages with the mock on another day.
 *
 * A reset keeps staff accounts, their sessions and their scopes (scopes in a
 * region the seed no longer has are dropped). The audit log is emptied with the
 * reports it points at.
 */
import { sql } from "drizzle-orm";
import { PROVINCES, REGIONS } from "@/lib/mock/geo";
import { buildSeed } from "@/lib/mock/seed";
import { closeDb, getDb } from "@/lib/server/db/client";
import { fixConfirmations, provinces, regions, reports, upvotes, userScopes, type UserScopeRow } from "@/lib/server/db/schema";
import { deviceSalt, hashDeviceId } from "@/lib/server/device";
import { clearLocalPhotos } from "@/lib/server/storage";
import { describeDatabaseUrl, isLocalDatabaseUrl, loadLocalEnv, requireDatabaseUrl } from "./env";
import { buildSeedRows, chunks } from "./seed-data";

async function main(): Promise<void> {
  loadLocalEnv();
  const url = requireDatabaseUrl();
  const reset = process.argv.includes("--reset");
  const where = describeDatabaseUrl(url);
  if (!isLocalDatabaseUrl(url)) {
    throw new Error(`Refusing to ${reset ? "reset" : "seed"} ${where}: the mock seed only goes into a database on localhost.`);
  }
  const salt = deviceSalt();
  const db = getDb();
  let scopes: UserScopeRow[] = [];

  if (reset) {
    console.log(
      `Reset ${where}: emptying reports (with their supports and confirmations), regions, provinces, ` +
        "rate limits and the audit log. Staff accounts stay.",
    );
    scopes = await db.select().from(userScopes);
    await db.execute(sql`TRUNCATE fix_confirmations, upvotes, reports, user_scopes, regions, provinces, rate_limits, audit_log`);
    const removed = await clearLocalPhotos();
    if (removed) console.log(`Removed ${removed} uploaded photo(s) from the local photo folder.`);
  } else {
    const existing = await db.$count(reports);
    if (existing > 0) {
      console.error(`${where} already has ${existing} reports. Nothing seeded.`);
      console.error('To empty it and seed again (local database only): npm run db:reset');
      process.exitCode = 1;
      return;
    }
  }

  const rows = buildSeedRows({ provinces: PROVINCES, regions: REGIONS, reports: buildSeed() }, (id) => hashDeviceId(id, salt));

  await db.transaction(async (tx) => {
    for (const part of chunks(rows.provinces)) await tx.insert(provinces).values(part).onConflictDoNothing();
    for (const part of chunks(rows.regions)) await tx.insert(regions).values(part).onConflictDoNothing();
    for (const part of chunks(rows.reports)) await tx.insert(reports).values(part);
    for (const part of chunks(rows.fixConfirmations)) await tx.insert(fixConfirmations).values(part);
    for (const part of chunks(rows.upvotes)) await tx.insert(upvotes).values(part);
    const known = new Set(rows.regions.map((r) => r.id));
    const kept = scopes.filter((s) => known.has(s.regionId));
    if (kept.length) await tx.insert(userScopes).values(kept);
  });

  console.log(
    `Seeded ${where}: ${rows.provinces.length} provinces, ${rows.regions.length} regions, ${rows.reports.length} reports, ` +
      `${rows.fixConfirmations.length} fix confirmations, ${rows.upvotes.length} supports.`,
  );
  console.log("Verify with: npm run db:check");
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
