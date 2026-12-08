import { distance, point } from "@turf/turf";
import type { DamageType, Report, ReportFilters, ReportList, ReportSort } from "@/lib/types";
import { ageBucket, daysSince } from "@/lib/utils/days";
import { DUPLICATE_RADIUS_M } from "./limits";
import { countsAsOpen } from "./repairStatus";

/**
 * Filtering and sorting of reports AFTER their status is derived, shared by the
 * mock store and the server so both return the same list for the same filters.
 *
 * Status filters (status, openOnly, repairedOnly), the sort and the limit depend
 * on the derived status, so they run here, never in SQL. The server may narrow
 * rows in SQL first on stored columns (danger, type, region, bbox, supports), as
 * long as it passes the same filters through queryReportList() afterwards.
 */

const DANGER_RANK = { high: 3, medium: 2, low: 1 } as const;

export function matchesFilters(r: Report, f: ReportFilters, now: number = Date.now()): boolean {
  if (f.danger?.length && !f.danger.includes(r.danger_level)) return false;
  if (f.types?.length && !f.types.includes(r.damage_type)) return false;
  if (f.status?.length && !f.status.includes(r.status)) return false;
  if (f.regionId && r.region_id !== f.regionId) return false;
  if (f.provinceId && r.province_id !== f.provinceId) return false;
  if (f.openOnly && !countsAsOpen(r.status)) return false;
  if (f.repairedOnly && r.status !== "repaired") return false;
  if (f.minUpvotes && r.upvotes < f.minUpvotes) return false;
  if (f.age?.length && !f.age.includes(ageBucket(daysSince(r.reported_at, now)))) return false;
  if (f.bbox) {
    const [w, s, e, n] = f.bbox;
    if (r.lng < w || r.lng > e || r.lat < s || r.lat > n) return false;
  }
  return true;
}

const time = (iso: string | undefined) => (iso ? Date.parse(iso) : 0);

/** Newest first, then by id: ties come out in the same order whatever order the reports came in. */
const tieBreak = (a: Report, b: Report) =>
  time(b.reported_at) - time(a.reported_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function compareReports(sort: ReportSort = "newest"): (a: Report, b: Report) => number {
  return (a, b) => {
    let d = 0;
    if (sort === "supports") d = b.upvotes - a.upvotes;
    else if (sort === "oldest_open") d = time(a.reported_at) - time(b.reported_at);
    else if (sort === "danger") d = DANGER_RANK[b.danger_level] - DANGER_RANK[a.danger_level] || b.upvotes - a.upvotes;
    else if (sort === "recently_repaired") d = time(b.fixed_at) - time(a.fixed_at);
    return d || tieBreak(a, b);
  };
}

/** Filter, sort, then limit. `total` counts every match, before the limit. */
export function queryReportList(reports: Report[], filters: ReportFilters, now: number = Date.now()): ReportList {
  const items = reports.filter((r) => matchesFilters(r, filters, now)).sort(compareReports(filters.sort));
  return { items: filters.limit ? items.slice(0, filters.limit) : items, total: items.length };
}

/** Open reports of the same type within `radiusM` of a point, nearest first (duplicate check in /lapor). */
export function nearbyOpenReports(
  reports: Report[],
  lat: number,
  lng: number,
  type: DamageType,
  radiusM: number = DUPLICATE_RADIUS_M,
): Report[] {
  const here = point([lng, lat]);
  return reports
    .filter((r) => r.damage_type === type && countsAsOpen(r.status))
    .map((r) => ({ r, d: distance(here, point([r.lng, r.lat]), { units: "meters" }) }))
    .filter((x) => x.d <= radiusM)
    .sort((a, b) => a.d - b.d)
    .map((x) => x.r);
}
