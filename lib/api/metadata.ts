import "server-only";
import { cache } from "react";
import type { Region, RegionStats, Report } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { computeStats } from "@/lib/domain/stats";
import { HttpError } from "@/lib/server/http";
import { isReportId, isSlug } from "@/lib/server/params";
import { getRegionBySlug } from "@/lib/server/regions";
import { getReport } from "@/lib/server/reports";
import { regionStats } from "@/lib/server/stats";

/**
 * Lookups for generateMetadata, server-rendered pages and OG images. Server
 * only: unlike the rest of lib/api, which runs in the browser and calls the API
 * over HTTP, these read the database directly (docs/backend-plan.md, section 5).
 * In mock mode they read the mock seed, as before.
 *
 * cache() lets a page and its generateMetadata share one lookup per request.
 * scripts/check-boundaries.mjs lets only server files in app/ import this.
 */

export const getReportByIdForMetadata = cache(async (id: string): Promise<Report | null> => {
  if (USE_MOCK) {
    const mock = await import("@/lib/mock/store");
    return mock.getReport(id, "server");
  }
  return isReportId(id) ? getReport(id, null) : null;
});

export const getRegionForMetadata = cache(async (provinceId: string, slug: string): Promise<Region | null> => {
  if (USE_MOCK) {
    const { REGIONS } = await import("@/lib/mock/geo");
    return REGIONS.find((r) => r.province_id === provinceId && r.slug === slug) ?? null;
  }
  return isSlug(provinceId) && isSlug(slug) ? getRegionBySlug(provinceId, slug) : null;
});

export const getRegionStatsForMetadata = cache(async (regionId: string): Promise<RegionStats | null> => {
  if (USE_MOCK) {
    const mock = await import("@/lib/mock/store");
    return computeStats(regionId, mock.allReports("server").filter((r) => r.region_id === regionId));
  }
  try {
    return await regionStats(regionId);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return null;
    throw e;
  }
});
