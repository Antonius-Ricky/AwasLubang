import type { NationalStats, Report, ReportSummary, RegionStats, TrendPoint } from "@/lib/types";
import { DAY_MS, daysBetween, daysSince } from "@/lib/utils/days";
import { countsAsOpen } from "./repairStatus";
import { awaitsReview } from "./staff";

/**
 * Aggregations shared by region pages, leaderboard and national counters.
 * Only citizen-confirmed repairs ("repaired") count as repaired; claimed and
 * disputed reports count as open. Reports the classifier flagged that no staff
 * member has looked at yet (awaitsReview in staff.ts) are left out until a
 * moderator verifies them.
 */

export const summarize = (r: Report): ReportSummary => ({
  id: r.id,
  reported_at: r.reported_at,
  damage_type: r.damage_type,
  danger_level: r.danger_level,
  upvotes: r.upvotes,
  road_name: r.road_name,
});

/** Open count on a given day, reconstructed from reported_at / fixed_at. */
function openAt(reports: Report[], at: number): number {
  let n = 0;
  for (const r of reports) {
    const rep = Date.parse(r.reported_at);
    const fixed = r.status === "repaired" && r.fixed_at ? Date.parse(r.fixed_at) : Infinity;
    if (rep <= at && fixed > at) n += 1;
  }
  return n;
}

function repairedBy(reports: Report[], at: number): number {
  return reports.filter((r) => r.status === "repaired" && r.fixed_at && Date.parse(r.fixed_at) <= at).length;
}

export function computeStats(regionId: string, all: Report[], now = Date.now()): RegionStats {
  const reports = all.filter((r) => !awaitsReview(r));
  const open = reports.filter((r) => countsAsOpen(r.status));
  const openDays = open.map((r) => daysSince(r.reported_at, now));
  const collective = openDays.reduce((s, d) => s + d, 0);
  const repaired = reports.filter((r) => r.status === "repaired").length;
  const oldest = open.reduce<Report | null>(
    (o, r) => (o === null || Date.parse(r.reported_at) < Date.parse(o.reported_at) ? r : o),
    null,
  );

  // 12 weekly points, oldest first.
  const trend: TrendPoint[] = Array.from({ length: 12 }, (_, i) => {
    const at = now - (11 - i) * 7 * DAY_MS;
    return { date: new Date(at).toISOString(), open: openAt(reports, at), repaired: repairedBy(reports, at) };
  });

  return {
    region_id: regionId,
    total: reports.length,
    open: open.length,
    repaired_confirmed: repaired,
    claimed_unconfirmed: reports.filter((r) => r.status === "repair_claimed").length,
    claimed_stale: reports.filter((r) => r.status === "repair_claimed" && r.claim_stale).length,
    disputed: reports.filter((r) => r.status === "disputed").length,
    repair_rate: reports.length ? +((repaired / reports.length) * 100).toFixed(1) : 0,
    avg_days_open: open.length ? Math.round(collective / open.length) : 0,
    total_supports: reports.reduce((s, r) => s + r.upvotes, 0),
    oldest_open_report: oldest ? summarize(oldest) : null,
    collective_open_days: collective,
    change_30d: openAt(reports, now) - openAt(reports, now - 30 * DAY_MS),
    trend,
  };
}

/** Country-wide figures (home page counters): region stats without the per-region fields. */
export function computeNationalStats(reports: Report[], now = Date.now()): NationalStats {
  const { region_id: _r, change_30d: _c, trend: _t, oldest_open_report, ...rest } = computeStats("national", reports, now);
  const oldest = oldest_open_report ? reports.find((r) => r.id === oldest_open_report.id) : undefined;
  return {
    ...rest,
    oldest_open_report: oldest_open_report ? { ...oldest_open_report, region_name: oldest?.region_name ?? "" } : null,
  };
}

/** Days a repaired report stayed open (for "Baru diperbaiki" lists). */
export const daysToRepair = (r: Report) => (r.fixed_at ? daysBetween(r.reported_at, r.fixed_at) : null);
