import type { Leaderboard, LeaderboardQuery, LeaderboardRow, Region, RegionStats, Report } from "@/lib/types";
import { DEFAULT_MIN_REPORTS } from "./limits";
import { isVerified } from "./staff";
import { computeStats } from "./stats";

/**
 * Wall of Shame/Fame, shared by the mock and the server.
 *   sorotan (worst first): most open, longest avg days open, lowest repair rate
 *   teladan (best first):  the reverse
 * Only verified reports count here (staff.ts isVerified): a region's rank
 * cannot be moved by reports nobody has checked, real or made up. Region
 * pages and national counters still show unverified reports.
 * Regions with fewer than `minReports` verified reports are listed separately,
 * most reports first. Ties are broken by region name, so the order never
 * depends on the order regions came in.
 */
export function buildLeaderboard(regions: Region[], reports: Report[], q: LeaderboardQuery, now: number = Date.now()): Leaderboard {
  const view = q.view ?? "sorotan";
  const minReports = q.minReports ?? DEFAULT_MIN_REPORTS;
  const search = q.search?.trim().toLowerCase();

  const byRegion = new Map<string, Report[]>();
  for (const r of reports) {
    if (!isVerified(r)) continue;
    const list = byRegion.get(r.region_id);
    if (list) list.push(r);
    else byRegion.set(r.region_id, [r]);
  }

  const rows: LeaderboardRow[] = regions
    .filter((r) => (!q.province || r.province_id === q.province) && (!search || r.name.toLowerCase().includes(search)))
    .map((region) => ({ rank: null, region, stats: computeStats(region.id, byRegion.get(region.id) ?? [], now) }));

  // "Worse" value per metric; sorotan sorts worse first.
  const badness = (s: RegionStats) =>
    q.metric === "open_count" ? s.open : q.metric === "avg_days_open" ? s.avg_days_open : -s.repair_rate;
  const sign = view === "sorotan" ? -1 : 1;
  const byName = (a: LeaderboardRow, b: LeaderboardRow) => a.region.name.localeCompare(b.region.name);

  const ranked = rows
    .filter((r) => r.stats.total >= minReports)
    .sort((a, b) => sign * (badness(a.stats) - badness(b.stats)) || byName(a, b))
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const insufficient = rows
    .filter((r) => r.stats.total < minReports)
    .sort((a, b) => b.stats.total - a.stats.total || byName(a, b));

  return { metric: q.metric, view, min_reports: minReports, ranked, insufficient };
}
