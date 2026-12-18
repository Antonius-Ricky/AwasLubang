/**
 * Read-only health check of the database: PostGIS, row counts, invariants,
 * whether the seeded reports derive the same status and support count as the
 * mock does, and whether the read API returns what the mock returns
 * (./api-parity.ts). Safe to run any time:  npm run db:check
 */
import { sql } from "drizzle-orm";
import { resolveRepairStatus } from "@/lib/domain/repairStatus";
import { DUPLICATE_RADIUS_M } from "@/lib/domain/limits";
import { allReports } from "@/lib/mock/store";
import { closeDb, getDb } from "@/lib/server/db/client";
import { toDomainConfirmations } from "@/lib/server/db/mappers";
import { fixConfirmations, reports, type FixConfirmationRow } from "@/lib/server/db/schema";
import { checkApiParity } from "./api-parity";
import { describeDatabaseUrl, loadLocalEnv, requireDatabaseUrl } from "./env";

type Row = Record<string, unknown>;

async function main(): Promise<void> {
  loadLocalEnv();
  const url = requireDatabaseUrl();
  const db = getDb();
  const first = async (query: ReturnType<typeof sql>) => ((await db.execute(query)).rows[0] ?? {}) as Row;
  const problems: string[] = [];
  const ok = (label: string, detail = "") => console.log(`  ok   ${label}${detail ? `: ${detail}` : ""}`);
  const bad = (label: string, detail: string) => {
    console.log(`  FAIL ${label}: ${detail}`);
    problems.push(label);
  };

  console.log(`Database ${describeDatabaseUrl(url)}`);

  const pg = await first(sql`select current_setting('server_version') as pg, postgis_lib_version() as postgis`);
  ok("PostgreSQL + PostGIS", `${pg.pg} / ${pg.postgis}`);

  const counts = await first(sql`
    select (select count(*) from provinces)::int as provinces,
           (select count(*) from regions)::int as regions,
           (select count(*) from reports)::int as reports,
           (select count(*) from fix_confirmations)::int as confirmations,
           (select count(*) from upvotes)::int as supports`);
  ok("Rows", `${counts.provinces} provinces, ${counts.regions} regions, ${counts.reports} reports, ${counts.confirmations} fix confirmations, ${counts.supports} supports`);
  if (counts.reports === 0) bad("Seed", "no reports yet; run npm run db:seed");

  const drift = await first(sql`
    select count(*)::int as n from reports r
    where r.upvotes <> (select count(*) from upvotes u where u.report_id = r.id)`);
  if (drift.n === 0) ok("reports.upvotes matches the upvotes rows");
  else bad("Support counter", `${drift.n} reports disagree with their upvotes rows`);

  const located = await first(sql`select count(*)::int as n from reports where location is null`);
  if (located.n === 0) ok("Every report has a PostGIS location");
  else bad("PostGIS location", `${located.n} reports without location`);

  const near = await first(sql`
    select count(*)::int as n from reports a, reports b
    where b.id = 'demo-lubang-tertua' and ST_DWithin(a.location, b.location, ${DUPLICATE_RADIUS_M})`);
  if (Number(near.n) >= 1) ok(`Nearby query (${DUPLICATE_RADIUS_M} m around demo-lubang-tertua)`, `${near.n} report(s)`);
  else bad("Nearby query", "demo-lubang-tertua not found or ST_DWithin returned nothing");

  // Parity with the mock: same derived status and support count per seeded report.
  const rows = await db.select().from(reports);
  const confirmationsByReport = new Map<string, FixConfirmationRow[]>();
  for (const c of await db.select().from(fixConfirmations)) {
    const list = confirmationsByReport.get(c.reportId) ?? [];
    list.push(c);
    confirmationsByReport.set(c.reportId, list);
  }
  const mock = new Map(allReports("db-check").map((r) => [r.id, r]));
  const statusDiff: string[] = [];
  const supportDiff: string[] = [];
  let notInMock = 0;
  for (const r of rows) {
    const m = mock.get(r.id);
    if (!m) {
      notInMock += 1; // created after seeding (real reports): nothing to compare
      continue;
    }
    const derived = resolveRepairStatus({
      base_status: r.baseStatus,
      official_fix_claimed_at: r.officialFixClaimedAt?.toISOString(),
      repair_verified_at: r.repairVerifiedAt?.toISOString(),
      fix_confirmations: toDomainConfirmations(confirmationsByReport.get(r.id) ?? []),
    });
    if (derived.status !== m.status) statusDiff.push(`${r.id} (${derived.status} vs mock ${m.status})`);
    if (r.upvotes !== m.upvotes) supportDiff.push(`${r.id} (${r.upvotes} vs mock ${m.upvotes})`);
  }
  const missing = [...mock.keys()].filter((id) => !rows.some((r) => r.id === id));
  const compared = rows.length - notInMock;
  // The mock seed is anchored to the start of the current UTC day; the database keeps the day it was seeded on.
  const sample = rows.find((r) => mock.has(r.id));
  const seedDayMoved = sample !== undefined && sample.reportedAt.toISOString() !== mock.get(sample.id)!.reported_at;
  const reseed = "the seed is from an earlier day than the mock's; run npm run db:reset to compare";

  if (missing.length) bad("Seed completeness", `${missing.length} mock reports missing, e.g. ${missing.slice(0, 3).join(", ")}`);
  else ok("Every mock report is in the database");
  if (statusDiff.length) bad("Status parity", `${statusDiff.length} differ, e.g. ${statusDiff.slice(0, 3).join(", ")}${seedDayMoved ? ` (${reseed})` : ""}`);
  else ok("Derived status matches the mock", `${compared} reports`);
  if (supportDiff.length) bad("Support parity", `${supportDiff.length} differ, e.g. ${supportDiff.slice(0, 3).join(", ")}`);
  else ok("Support counts match the mock", `${compared} reports`);
  if (notInMock) console.log(`  info ${notInMock} report(s) created after seeding (not compared)`);

  console.log("\nRead API (lib/server, behind app/api) against the mock");
  if (notInMock || missing.length) console.log("  skip the database is not the plain seed (run npm run db:reset to compare)");
  else if (seedDayMoved) console.log(`  skip ${reseed}`);
  else await checkApiParity(ok, bad);

  if (problems.length) {
    console.log(`\n${problems.length} check(s) failed.`);
    process.exitCode = 1;
  } else {
    console.log("\nAll checks passed.");
  }
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
