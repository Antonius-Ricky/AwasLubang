import { and, eq, sql } from "drizzle-orm";
import type { Province, Region } from "@/lib/types";
import { nearestRegion } from "@/lib/domain/regions";
import { getDb } from "./db/client";
import { provinces, regions, type RegionRow } from "./db/schema";
import { isProductionDeployment } from "./env";
import { HttpError } from "./http";

/**
 * Provinces and regions. Lists come back sorted by name: the database has no
 * column for the fixed order of the lists in lib/mock/geo.ts.
 */

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "id");

const regionColumns = {
  region: regions,
  provinceName: provinces.name,
};

function toRegion({ region: r, provinceName }: { region: RegionRow; provinceName: string }): Region {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    kind: r.kind,
    province_id: r.provinceId,
    province_name: provinceName,
    center: { lat: r.centerLat, lng: r.centerLng },
  };
}

function selectRegions() {
  return getDb().select(regionColumns).from(regions).innerJoin(provinces, eq(regions.provinceId, provinces.id));
}

export async function listProvinces(): Promise<Province[]> {
  const rows = await getDb().select({ id: provinces.id, name: provinces.name }).from(provinces);
  return rows.sort(byName);
}

export async function listRegions(): Promise<Region[]> {
  return (await selectRegions()).map(toRegion).sort(byName);
}

export async function getRegionBySlug(provinceId: string, slug: string): Promise<Region | null> {
  const [row] = await selectRegions().where(and(eq(regions.provinceId, provinceId), eq(regions.slug, slug)));
  return row ? toRegion(row) : null;
}

export async function getRegionById(id: string): Promise<Region | null> {
  const [row] = await selectRegions().where(eq(regions.id, id));
  return row ? toRegion(row) : null;
}

/**
 * GET /regions/lookup: the region whose boundary covers the point.
 *
 * Boundaries are not imported yet (docs/backend-plan.md, "Wajib sebelum rilis").
 * Until then, outside production, the region with the nearest centre stands in,
 * like in the mock. In production a point no boundary covers is refused.
 */
export async function lookupRegion(lat: number, lng: number): Promise<Region> {
  const here = sql`ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography`;
  const [covering] = await selectRegions()
    .where(sql`"regions"."boundary" IS NOT NULL AND ST_Covers("regions"."boundary", ${here})`)
    .orderBy(regions.id)
    .limit(1);
  if (covering) return toRegion(covering);

  if (!isProductionDeployment()) {
    const nearest = nearestRegion(await listRegions(), lat, lng);
    if (nearest) return nearest;
  }
  throw new HttpError(404, "outside_coverage", "Lokasi ini belum masuk wilayah yang dicakup AwasLubang.");
}
