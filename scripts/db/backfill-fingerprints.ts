/**
 * Fingerprints photos stored before fingerprints existed:  npm run db:backfill-fingerprints
 *
 * New reports and fix confirmations get a 64-bit dHash when they are filed
 * (lib/server/photos.ts photoFingerprint); this fills it in for older rows, so
 * a photo sent before migration 0006 is also found when it is sent again
 * (lib/domain/reportHold.ts). Reads photos from this machine's photo folder
 * (lib/server/storage.ts). Seed photos (/mock/...) are drawings, not photos,
 * and are skipped. Safe to run again: it only touches rows without a
 * fingerprint, and a photo it cannot read is left for the next run.
 */
import { eq, isNull, like, and } from "drizzle-orm";
import { closeDb, getDb } from "@/lib/server/db/client";
import { fixConfirmations, reports } from "@/lib/server/db/schema";
import { photoFingerprint } from "@/lib/server/photos";
import { readLocalPhoto } from "@/lib/server/storage";
import { describeDatabaseUrl, loadLocalEnv, requireDatabaseUrl } from "./env";

const LOCAL = "local/";

async function main(): Promise<void> {
  loadLocalEnv();
  console.log(`Database ${describeDatabaseUrl(requireDatabaseUrl())}`);
  const db = getDb();
  let done = 0;
  let missing = 0;

  const fill = async (key: string, save: (hash: bigint) => Promise<unknown>) => {
    const bytes = await readLocalPhoto(key.slice(LOCAL.length));
    if (!bytes) {
      missing += 1;
      return;
    }
    await save(await photoFingerprint(bytes));
    done += 1;
  };

  const reportRows = await db
    .select({ id: reports.id, key: reports.photoKey })
    .from(reports)
    .where(and(isNull(reports.photoDhash), like(reports.photoKey, `${LOCAL}%`)));
  for (const r of reportRows) await fill(r.key, (hash) => db.update(reports).set({ photoDhash: hash }).where(eq(reports.id, r.id)));

  const confirmationRows = await db
    .select({ id: fixConfirmations.id, key: fixConfirmations.photoKey })
    .from(fixConfirmations)
    .where(and(isNull(fixConfirmations.photoDhash), like(fixConfirmations.photoKey, `${LOCAL}%`)));
  for (const c of confirmationRows) {
    await fill(c.key, (hash) => db.update(fixConfirmations).set({ photoDhash: hash }).where(eq(fixConfirmations.id, c.id)));
  }

  console.log(`Fingerprinted ${done} photo(s) of ${reportRows.length} report(s) and ${confirmationRows.length} fix confirmation(s).`);
  if (missing) console.log(`${missing} photo file(s) were not found in ${process.env.PHOTO_DIR || ".data/photos"}; their rows keep no fingerprint.`);
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
