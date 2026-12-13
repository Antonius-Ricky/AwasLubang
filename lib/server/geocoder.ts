import { distance, point } from "@turf/turf";
import { z } from "zod";
import type { LngLat, PlaceSearchResult } from "@/lib/types";
import { searchPresetPlaces } from "@/lib/domain/places";
import { isProductionDeployment } from "./env";
import { HttpError } from "./http";

/**
 * Place search by name, GET /places?q= (docs/backend-plan.md, Phase 5): Photon,
 * a geocoder for OpenStreetMap data (https://github.com/komoot/photon).
 *
 *   GEOCODER_URL        Photon: GET {GEOCODER_URL}/api?q=. In development the
 *                       public instance, https://photon.komoot.io, is fine for
 *                       light testing; production runs its own, next to OSRM.
 *   unset, development  the presets whose name matches (lib/domain/places.ts)
 *   unset, production   refused
 *
 * Only places in Indonesia are returned. With `near` (the map's centre or the
 * user's position), places close to it come first; without it, the best known
 * places of that name anywhere in Indonesia do. Answers stay in this server's
 * memory for CACHE_TTL_MS, so a search typed again does not reach Photon again.
 */

const TIMEOUT_MS = 5_000;

/** Shortest query sent to the geocoder; anything shorter finds nothing. */
export const MIN_QUERY_CHARS = 2;
export const MAX_QUERY_CHARS = 100;
export const MAX_RESULTS = 8;

/** Indonesia as minLon,minLat,maxLon,maxLat: Photon searches only inside it. */
const INDONESIA_BBOX = "94.7,-11.2,141.1,6.3";

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;

/** Results with the same name this close together are one place (OSM often maps a place twice, as a point and an area). */
const SAME_PLACE_M = 500;

const optionalText = z.string().trim().optional().catch(undefined);

/** One Photon result (GeoJSON feature with GeocodeJSON properties). Unknown fields are ignored. */
const photonFeature = z.object({
  geometry: z.object({ coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]) }),
  properties: z.object({
    name: optionalText,
    street: optionalText,
    housenumber: optionalText,
    district: optionalText,
    locality: optionalText,
    city: optionalText,
    county: optionalText,
    state: optionalText,
    countrycode: optionalText,
    osm_type: optionalText,
    osm_id: z.number().int().optional().catch(undefined),
  }),
});
const photonResponse = z.object({ features: z.array(z.unknown()) });

/** A Photon feature as a search result, or null when it is outside Indonesia or has no name. */
export function toSearchResult(feature: unknown): PlaceSearchResult | null {
  const parsed = photonFeature.safeParse(feature);
  if (!parsed.success) return null;
  const { geometry, properties: p } = parsed.data;
  if (p.countrycode && p.countrycode.toUpperCase() !== "ID") return null;

  const street = [p.street, p.housenumber].filter(Boolean).join(" ");
  const name = p.name || street;
  if (!name) return null;
  const city = p.city || p.county || "";
  const detail = [...new Set([street, p.district || p.locality, city, p.state])].filter((part): part is string => !!part && part !== name).join(", ");
  const [lng, lat] = geometry.coordinates;
  const id = p.osm_type && p.osm_id !== undefined ? `osm-${p.osm_type}${p.osm_id}` : `geo-${lat.toFixed(5)},${lng.toFixed(5)}`;
  return { id, name, city, ...(detail ? { detail } : {}), lat, lng };
}

const cache = new Map<string, { at: number; results: PlaceSearchResult[] }>();

/** Forgets every cached answer (tests). */
export function clearPlaceCache(): void {
  cache.clear();
}

/** The query as it is searched and cached: trimmed, lower case, single spaces. */
const normalQuery = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");

/** The bias point, rounded to about 11 km: close enough for the ranking, and nearby users share cached answers. */
const roundNear = (near: LngLat): LngLat => ({ lat: Math.round(near.lat * 10) / 10, lng: Math.round(near.lng * 10) / 10 });

const comparableName = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

function samePlace(a: PlaceSearchResult, b: PlaceSearchResult): boolean {
  return comparableName(a.name) === comparableName(b.name) && distance(point([a.lng, a.lat]), point([b.lng, b.lat]), { units: "meters" }) < SAME_PLACE_M;
}

const timedOut = (e: unknown) => e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError");

async function askPhoton(base: string, q: string, near: LngLat | null): Promise<PlaceSearchResult[]> {
  // A few extra, as results outside Indonesia and repeats are dropped.
  const params = new URLSearchParams({ q, limit: String(MAX_RESULTS + 4), bbox: INDONESIA_BBOX });
  if (near) {
    params.set("lat", String(near.lat));
    params.set("lon", String(near.lng));
  }
  const url = `${base}/api?${params}`;
  let status: number;
  let body: unknown;
  try {
    // Photon offers no Indonesian; asking for it makes it answer with the local names.
    const res = await fetch(url, { headers: { "Accept-Language": "id" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    status = res.status;
    body = await res.json().catch((e: unknown) => {
      if (timedOut(e)) throw e;
      return null;
    });
  } catch (e) {
    if (timedOut(e)) throw new HttpError(504, "timeout", "Pencarian tempat terlalu lama. Coba lagi.");
    console.error("[geocoder] Photon unreachable:", e instanceof Error ? e.message : e);
    throw new HttpError(503, "geocoder_unreachable", "Layanan pencarian tempat tidak bisa dihubungi. Coba lagi nanti.");
  }

  if (status < 200 || status >= 300) {
    console.error(`[geocoder] Photon answered ${status}`);
    throw new HttpError(502, "geocoder_failed", "Layanan pencarian tempat sedang bermasalah. Coba lagi nanti.");
  }
  const parsed = photonResponse.safeParse(body);
  if (!parsed.success) {
    console.error("[geocoder] unexpected Photon answer:", parsed.error.issues.slice(0, 3));
    throw new HttpError(502, "invalid_response", "Hasil pencarian tempat tidak valid. Coba lagi.");
  }

  const results: PlaceSearchResult[] = [];
  for (const feature of parsed.data.features) {
    const result = toSearchResult(feature);
    if (!result || results.some((r) => r.id === result.id || samePlace(r, result))) continue;
    results.push(result);
    if (results.length === MAX_RESULTS) break;
  }
  return results;
}

/**
 * Places matching `q` (at most MAX_QUERY_CHARS), best match first, those near
 * `near` before others. Shorter than MIN_QUERY_CHARS: none.
 */
export async function searchPlaces(q: string, near: LngLat | null = null, now = Date.now()): Promise<PlaceSearchResult[]> {
  const query = normalQuery(q);
  if (query.length < MIN_QUERY_CHARS) return [];

  const base = (process.env.GEOCODER_URL ?? "").trim().replace(/\/+$/, "");
  if (!base) {
    if (isProductionDeployment()) throw new HttpError(503, "geocoder_unavailable", "Pencarian tempat belum tersedia. Pilih titik di peta.");
    return searchPresetPlaces(query).slice(0, MAX_RESULTS);
  }

  const bias = near && roundNear(near);
  const key = bias ? `${query}|${bias.lat},${bias.lng}` : query;
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.results;
  cache.delete(key);

  const results = await askPhoton(base, query, bias);
  if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: now, results });
  return results;
}
