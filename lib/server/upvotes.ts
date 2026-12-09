import { and, eq, isNull } from "drizzle-orm";
import type { UpvoteResult } from "@/lib/types";
import { getDb } from "./db/client";
import { reports, upvotes } from "./db/schema";
import { notFound } from "./http";

/**
 * POST /reports/:id/upvote: "Saya juga kena" on or off for this device.
 *
 * One row per (report, device) in `upvotes` (the primary key enforces it), and
 * a database trigger keeps reports.upvotes equal to the row count. The report
 * row is locked for the toggle, so two quick taps from one device cannot both
 * add a support.
 */
export async function toggleUpvote(id: string, device: string): Promise<UpvoteResult> {
  return getDb().transaction(async (tx) => {
    const [report] = await tx
      .select({ id: reports.id })
      .from(reports)
      .where(and(eq(reports.id, id), isNull(reports.hiddenAt)))
      .for("update");
    if (!report) throw notFound("Laporan tidak ditemukan.");

    const removed = await tx
      .delete(upvotes)
      .where(and(eq(upvotes.reportId, id), eq(upvotes.deviceHash, device)))
      .returning({ reportId: upvotes.reportId });
    if (removed.length === 0) await tx.insert(upvotes).values({ reportId: id, deviceHash: device });

    const [after] = await tx.select({ upvotes: reports.upvotes }).from(reports).where(eq(reports.id, id));
    return { id, upvotes: after!.upvotes, upvoted_by_me: removed.length === 0 };
  });
}
