import type { AgeBucket, AgeTier } from "@/lib/types";

/**
 * Days-since helpers. Day counts are ALWAYS computed from timestamps
 * (reported_at, fixed_at), never stored as numbers.
 */

const MS_PER_DAY = 86_400_000;

type DateInput = string | number | Date;

const toMs = (d: DateInput) => (d instanceof Date ? d.getTime() : typeof d === "number" ? d : Date.parse(d));

/** Whole days elapsed from `from` to `to` (floored, never negative). */
export function daysBetween(from: DateInput, to: DateInput): number {
  const diff = toMs(to) - toMs(from);
  if (!Number.isFinite(diff) || diff <= 0) return 0;
  return Math.floor(diff / MS_PER_DAY);
}

export function daysSince(from: DateInput, now: DateInput = Date.now()): number {
  return daysBetween(from, now);
}

/**
 * Day count for a report: time to repair when fixed, otherwise days open so far.
 * An agency claim does NOT stop the counter; only a citizen-confirmed fix does.
 */
export function reportDayCount(
  r: { reported_at: string; fixed_at?: string; status?: string },
  now: DateInput = Date.now(),
): number {
  if (r.fixed_at && (r.status === undefined || r.status === "repaired")) return daysBetween(r.reported_at, r.fixed_at);
  return daysSince(r.reported_at, now);
}

/**
 * Escalation tier by age:
 *   fresh    < 30 days    (grey)
 *   aging    30-89        (yellow outline)
 *   old      90-179       (solid yellow)
 *   critical 180+         (solid yellow + hazard stripe, "Lewat 6 bulan")
 * Never mapped to the danger red.
 */
export function ageTier(days: number): AgeTier {
  if (days >= 180) return "critical";
  if (days >= 90) return "old";
  if (days >= 30) return "aging";
  return "fresh";
}

export function ageBucket(days: number): AgeBucket {
  if (days >= 365) return "gte365";
  if (days >= 180) return "180_364";
  if (days >= 90) return "90_179";
  if (days >= 30) return "30_89";
  return "lt30";
}

export type DurationParts = { years: number; days: number; total: number };

export function splitYears(total: number): DurationParts {
  const t = Math.max(0, Math.floor(total));
  return { years: Math.floor(t / 365), days: t % 365, total: t };
}

/**
 * "143 hari" below a year, "1 tahun 23 hari" from 365 on, "2 tahun" on exact years.
 */
export function formatDayCount(total: number): string {
  const { years, days, total: t } = splitYears(total);
  if (years === 0) return `${t.toLocaleString("id-ID")} hari`;
  if (days === 0) return `${years} tahun`;
  return `${years} tahun ${days} hari`;
}

/** True when the short label hides the raw day total (show it in a tooltip / second line). */
export function needsTotalHint(total: number): boolean {
  return total >= 365;
}

/** "Dilaporkan 143 hari lalu, belum diperbaiki" */
export function describeOpen(total: number): string {
  if (total <= 0) return "Dilaporkan hari ini, belum diperbaiki";
  return `Dilaporkan ${formatDayCount(total)} lalu, belum diperbaiki`;
}

/** "Diperbaiki setelah 143 hari" */
export function describeRepaired(total: number): string {
  if (total <= 0) return "Diperbaiki di hari yang sama";
  return `Diperbaiki setelah ${formatDayCount(total)}`;
}

/** Relative label for timeline entries: "hari ini", "kemarin", "12 hari lalu". */
export function relativeDays(from: DateInput, now: DateInput = Date.now()): string {
  const d = daysSince(from, now);
  if (d === 0) return "hari ini";
  if (d === 1) return "kemarin";
  return `${formatDayCount(d)} lalu`;
}

/** "21 Okt 2026" */
export function formatDate(d: DateInput): string {
  return new Date(toMs(d)).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
}

/** "10 Des 2026, 14.05" (WIB), for times staff act on: link expiry, the audit log. */
export function formatDateTime(d: DateInput): string {
  return new Date(toMs(d)).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

export const DAY_MS = MS_PER_DAY;
