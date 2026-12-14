import { eq } from "drizzle-orm";
import type { Leaderboard, LeaderboardQuery, NationalStats, RegionStats } from "@/lib/types";
import { buildLeaderboard } from "@/lib/domain/leaderboard";
import { computeNationalStats, computeStats } from "@/lib/domain/stats";
import { reports } from "./db/schema";
import { notFound } from "./http";
import { getRegionById, listRegions } from "./regions";
import { allReports } from "./reports";

/** Statistics from the shared rules in lib/domain (the mock computes them the same way). */

export async function regionStats(regionId: string): Promise<RegionStats> {
  const [region, list] = await Promise.all([getRegionById(regionId), allReports(null, eq(reports.regionId, regionId))]);
  if (!region) throw notFound("Daerah tidak ditemukan.");
  return computeStats(region.id, list);
}

export async function nationalStats(): Promise<NationalStats> {
  return computeNationalStats(await allReports());
}

export async function leaderboard(q: LeaderboardQuery): Promise<Leaderboard> {
  const [regions, list] = await Promise.all([listRegions(), allReports()]);
  return buildLeaderboard(regions, list, q);
}
