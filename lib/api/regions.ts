import type {
  Leaderboard,
  LeaderboardQuery,
  LeaderboardRow,
  NationalStats,
  Province,
  Region,
  RegionStats,
} from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { getDeviceId } from "@/lib/device";
import { computeStats } from "@/lib/domain/stats";
import { DEFAULT_MIN_REPORTS } from "@/lib/domain/limits";
import { apiFetch, mockLatency, toQuery } from "./client";
import { allReports, nearestRegionId } from "@/lib/mock/store";
import { PROVINCES, REGIONS } from "@/lib/mock/geo";

export { DEFAULT_MIN_REPORTS };

export async function getProvinces(): Promise<Province[]> {
  if (!USE_MOCK) {
    // TODO: replace with fetch() to real backend: GET /provinces
    return apiFetch<Province[]>("/provinces");
  }
  return PROVINCES;
}

export async function getRegions(): Promise<Region[]> {
  if (!USE_MOCK) {
    // TODO: replace with fetch() to real backend: GET /regions
    return apiFetch<Region[]>("/regions");
  }
  return REGIONS;
}

/** Sync lookup for server-side metadata (seed data only). */
export function getRegionForMetadata(provinceId: string, slug: string): Region | null {
  // TODO: replace with fetch() to real backend in generateMetadata
  return REGIONS.find((r) => r.province_id === provinceId && r.slug === slug) ?? null;
}

/** Sync stats for server-side metadata / OG images (seed data only). */
export function getRegionStatsForMetadata(regionId: string): RegionStats | null {
  // TODO: replace with fetch() to real backend in generateMetadata / OG route
  if (!USE_MOCK) return null;
  return computeStats(regionId, allReports("server").filter((r) => r.region_id === regionId));
}

export async function getRegion(provinceId: string, slug: string): Promise<Region | null> {
  if (!USE_MOCK) {
    // TODO: replace with fetch() to real backend: GET /regions/:province/:slug
    return apiFetch<Region | null>(`/regions/${provinceId}/${slug}`);
  }
  await mockLatency(300, 600);
  return getRegionForMetadata(provinceId, slug);
}

/** Region the pin falls in (shown in /lapor after placing the pin). */
export async function resolveRegion(lat: number, lng: number): Promise<Region> {
  if (!USE_MOCK) {
    // TODO: replace with fetch() to real backend: GET /regions/lookup?lat=&lng= (reverse geocode against boundaries)
    return apiFetch<Region>(`/regions/lookup?${toQuery({ lat, lng })}`);
  }
  await mockLatency(300, 700);
  const id = nearestRegionId(lat, lng);
  return REGIONS.find((r) => r.id === id)!;
}

export async function getRegionStats(regionId: string): Promise<RegionStats> {
  if (!USE_MOCK) {
    // TODO: replace with fetch() to real backend: GET /regions/:id/stats
    return apiFetch<RegionStats>(`/regions/${encodeURIComponent(regionId)}/stats`);
  }
  await mockLatency();
  return computeStats(regionId, allReports(getDeviceId()).filter((r) => r.region_id === regionId));
}

export async function getNationalStats(): Promise<NationalStats> {
  if (!USE_MOCK) {
    // TODO: replace with fetch() to real backend: GET /stats/national
    return apiFetch<NationalStats>("/stats/national");
  }
  await mockLatency();
  const reports = allReports(getDeviceId());
  const { region_id: _r, change_30d: _c, trend: _t, oldest_open_report, ...rest } = computeStats("national", reports);
  const oldest = oldest_open_report ? reports.find((r) => r.id === oldest_open_report.id) : undefined;
  return {
    ...rest,
    oldest_open_report: oldest_open_report
      ? { ...oldest_open_report, region_name: REGIONS.find((g) => g.id === oldest?.region_id)?.name ?? "" }
      : null,
  };
}

/**
 * Wall of Shame/Fame.
 *   sorotan (worst first): most open, longest avg days open, lowest repair rate
 *   teladan (best first):  the reverse
 * Regions with fewer than `minReports` total reports are listed separately.
 */
export async function getLeaderboard(q: LeaderboardQuery): Promise<Leaderboard> {
  const view = q.view ?? "sorotan";
  const minReports = q.minReports ?? DEFAULT_MIN_REPORTS;
  if (!USE_MOCK) {
    // TODO: replace with fetch() to real backend: GET /leaderboard?metric=&view=&province=&minReports=&search=
    return apiFetch<Leaderboard>(`/leaderboard?${toQuery({ ...q, view, minReports })}`);
  }
  await mockLatency();

  const reports = allReports(getDeviceId());
  const search = q.search?.trim().toLowerCase();
  const regions = REGIONS.filter(
    (r) => (!q.province || r.province_id === q.province) && (!search || r.name.toLowerCase().includes(search)),
  );
  const rows: LeaderboardRow[] = regions.map((region) => ({
    rank: null,
    region,
    stats: computeStats(region.id, reports.filter((r) => r.region_id === region.id)),
  }));

  // "Worse" value per metric; sorotan sorts worse first.
  const badness = (s: RegionStats) =>
    q.metric === "open_count" ? s.open : q.metric === "avg_days_open" ? s.avg_days_open : -s.repair_rate;
  const sign = view === "sorotan" ? -1 : 1;

  const ranked = rows
    .filter((r) => r.stats.total >= minReports)
    .sort((a, b) => sign * (badness(a.stats) - badness(b.stats)) || a.region.name.localeCompare(b.region.name))
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const insufficient = rows
    .filter((r) => r.stats.total < minReports)
    .sort((a, b) => b.stats.total - a.stats.total);

  return { metric: q.metric, view, min_reports: minReports, ranked, insufficient };
}
