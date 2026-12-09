import type { Leaderboard, LeaderboardQuery, NationalStats, Province, Region, RegionStats } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { getDeviceId } from "@/lib/device";
import { computeNationalStats, computeStats } from "@/lib/domain/stats";
import { buildLeaderboard } from "@/lib/domain/leaderboard";
import { nearestRegion } from "@/lib/domain/regions";
import { DEFAULT_MIN_REPORTS } from "@/lib/domain/limits";
import { ApiError, apiFetch, mockLatency, toQuery } from "./client";
import { allReports } from "@/lib/mock/store";
import { PROVINCES, REGIONS } from "@/lib/mock/geo";

export { DEFAULT_MIN_REPORTS };

// Server-side lookups for generateMetadata and OG images live in ./metadata.ts.

export async function getProvinces(): Promise<Province[]> {
  if (!USE_MOCK) {
    // GET /provinces (app/api/provinces/route.ts)
    return apiFetch<Province[]>("/provinces");
  }
  return PROVINCES;
}

export async function getRegions(): Promise<Region[]> {
  if (!USE_MOCK) {
    // GET /regions
    return apiFetch<Region[]>("/regions");
  }
  return REGIONS;
}

export async function getRegion(provinceId: string, slug: string): Promise<Region | null> {
  if (!USE_MOCK) {
    // GET /regions/:provinceId/:slug (404 -> null)
    try {
      return await apiFetch<Region>(`/regions/${encodeURIComponent(provinceId)}/${encodeURIComponent(slug)}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }
  await mockLatency(300, 600);
  return REGIONS.find((r) => r.province_id === provinceId && r.slug === slug) ?? null;
}

/** Region the pin falls in (shown in /lapor after placing the pin). */
export async function resolveRegion(lat: number, lng: number): Promise<Region> {
  if (!USE_MOCK) {
    // GET /regions/lookup?lat=&lng= (region boundary that contains the point)
    return apiFetch<Region>(`/regions/lookup?${toQuery({ lat, lng })}`);
  }
  await mockLatency(300, 700);
  return nearestRegion(REGIONS, lat, lng) ?? REGIONS[0]!;
}

export async function getRegionStats(regionId: string): Promise<RegionStats> {
  if (!USE_MOCK) {
    // GET /stats/regions/:id
    return apiFetch<RegionStats>(`/stats/regions/${encodeURIComponent(regionId)}`);
  }
  await mockLatency();
  return computeStats(regionId, allReports(getDeviceId()).filter((r) => r.region_id === regionId));
}

export async function getNationalStats(): Promise<NationalStats> {
  if (!USE_MOCK) {
    // GET /stats/national
    return apiFetch<NationalStats>("/stats/national");
  }
  await mockLatency();
  return computeNationalStats(allReports(getDeviceId()));
}

/** Wall of Shame/Fame. Ranking rules: lib/domain/leaderboard.ts (shared with the server). */
export async function getLeaderboard(q: LeaderboardQuery): Promise<Leaderboard> {
  if (!USE_MOCK) {
    // GET /leaderboard?metric=&view=&province=&minReports=&search=
    const view = q.view ?? "sorotan";
    const minReports = q.minReports ?? DEFAULT_MIN_REPORTS;
    return apiFetch<Leaderboard>(`/leaderboard?${toQuery({ ...q, view, minReports })}`);
  }
  await mockLatency();
  return buildLeaderboard(REGIONS, allReports(getDeviceId()), q);
}
