import type { Report } from "@/lib/types";
import { CLAIM_STALE_DAYS } from "./repairStatus";

/**
 * Builds the status timeline shown on every report: one entry per event
 * (report, verification, repair start, claim, each confirmation, dispute,
 * confirmed repair), oldest first, plus a trailing "waiting" entry while open.
 */
export type TimelineKind =
  | "reported"
  | "review"
  | "verified"
  | "in_repair"
  | "claim"
  | "confirm_repaired"
  | "confirm_still_damaged"
  | "confirm_pending"
  | "disputed"
  | "repaired"
  | "waiting";

export type TimelineEvent = { kind: TimelineKind; at: string | null; title: string; detail?: string };

export function buildTimeline(r: Report): TimelineEvent[] {
  const ev: TimelineEvent[] = [{ kind: "reported", at: r.reported_at, title: "Dilaporkan warga" }];

  if (r.verified_at) ev.push({ kind: "verified", at: r.verified_at, title: "Terverifikasi", detail: "Foto dan lokasi dinilai valid." });
  if (r.repair_started_at) ev.push({ kind: "in_repair", at: r.repair_started_at, title: "Dalam perbaikan" });

  if (r.official_fix_claimed_at) {
    ev.push({
      kind: "claim",
      at: r.official_fix_claimed_at,
      title: r.status === "disputed" ? "Klaim diperbaiki (disengketakan)" : "Klaim diperbaiki oleh instansi",
      detail: r.claim_stale
        ? `Lewat ${CLAIM_STALE_DAYS} hari tanpa konfirmasi warga. Klaim belum terverifikasi warga dan tidak dihitung sebagai perbaikan.`
        : "Belum dihitung sebagai perbaikan sampai dikonfirmasi 2 warga di lokasi.",
    });
  }

  const seen = new Set<string>();
  for (const c of [...r.fix_confirmations].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    const duplicate = seen.has(c.deviceId);
    seen.add(c.deviceId);
    if (duplicate) continue; // never shown or counted twice
    if (c.needs_human_review) {
      ev.push({
        kind: "confirm_pending",
        at: c.created_at,
        title: c.verdict === "repaired" ? "Warga: sudah diperbaiki (ditinjau)" : "Warga: masih rusak (ditinjau)",
        detail: "Foto belum jelas atau tidak cocok dengan pilihan. Belum dihitung sampai ditinjau manual.",
      });
    } else if (c.verdict === "repaired") {
      ev.push({ kind: "confirm_repaired", at: c.created_at, title: "Warga mengonfirmasi: sudah diperbaiki", detail: "Dengan foto sesudah dari lokasi." });
    } else {
      ev.push({ kind: "confirm_still_damaged", at: c.created_at, title: "Warga melaporkan: masih rusak", detail: "Dengan foto terbaru dari lokasi." });
    }
  }

  if (r.disputed_at) {
    ev.push({
      kind: "disputed",
      at: r.disputed_at,
      title: "Klaim disengketakan",
      detail: "Dua warga menyatakan masih rusak. Laporan dihitung terbuka lagi.",
    });
  }
  if (r.status === "repaired" && r.fixed_at) {
    const by = r.official_fix_claimed_at ? "Diklaim instansi dan dikonfirmasi 2 warga di lokasi." : "Dikonfirmasi 2 warga di lokasi dan disetujui moderator.";
    ev.push({ kind: "repaired", at: r.fixed_at, title: "Diperbaiki", detail: by });
  }

  ev.sort((a, b) => Date.parse(a.at ?? "") - Date.parse(b.at ?? ""));

  if (r.status === "pending_verification" && r.needs_human_review) {
    const photoOnly = !r.review_reasons?.some((x) => x !== "classifier");
    ev.push({
      kind: "review",
      at: null,
      title: "Menunggu tinjauan manual",
      detail: photoOnly ? "Hasil analisis foto belum meyakinkan." : "Moderator memeriksa laporan ini dulu sebelum dihitung di statistik.",
    });
  }
  if (r.status !== "repaired") {
    ev.push({
      kind: "waiting",
      at: null,
      title:
        r.status === "repair_claimed"
          ? "Menunggu konfirmasi warga"
          : r.status === "repair_reported"
            ? "Menunggu verifikasi perbaikan oleh moderator"
            : "Menunggu perbaikan",
      ...(r.status === "repair_reported"
        ? { detail: "Dua warga sudah mengonfirmasi, tapi belum ada klaim instansi. Masih dihitung terbuka sampai disetujui." }
        : {}),
    });
  }
  return ev;
}
