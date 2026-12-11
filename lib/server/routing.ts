import { z } from "zod";
import type { LngLat, VehicleMode } from "@/lib/types";
import type { RouteLine } from "@/lib/domain/routeCheck";
import { isProductionDeployment } from "./env";
import { HttpError } from "./http";

/**
 * Road routes from OSRM (docs/backend-plan.md, Phase 5), as the lines the
 * shared route check scores (lib/domain/routeCheck.ts).
 *
 *   ROUTING_URL          OSRM built with the car profile. mobil uses it as is,
 *                        motor with exclude=toll: motorcycles may not use
 *                        Indonesian toll roads.
 *   ROUTING_BICYCLE_URL  OSRM built with the bicycle profile, for sepeda.
 *                        Optional: without it, sepeda takes the car graph
 *                        without toll roads, timed at BICYCLE_KMH.
 *   unset, development   the mock geometry (lib/mock/routeGeometry), as in mock mode
 *   unset, production    refused
 *
 * Durations are OSRM's, which knows no traffic: they assume free-flowing roads.
 */

/** OSRM answers a 40 km route in well under a second; this allows for a busy server. */
const TIMEOUT_MS = 10_000;

/** A point farther than this from every road OSRM knows is outside the map's coverage. */
export const SNAP_RADIUS_M = 1000;

/** Routes per check: OSRM's best route, then its alternatives. */
export const MAX_ALTERNATIVES = 3;

/** Average cycling speed for sepeda on the car graph (no bicycle server), km/h. */
export const BICYCLE_KMH = 15;

const osrmRoute = z.object({
  distance: z.number().nonnegative(),
  duration: z.number().nonnegative(),
  geometry: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()])).min(2) }),
  legs: z.array(z.object({ summary: z.string().optional() })).optional(),
});
type OsrmRoute = z.output<typeof osrmRoute>;

const osrmResponse = z.object({ code: z.string(), message: z.string().optional(), routes: z.array(osrmRoute).optional() });

type Engine = { base: string; profile: "driving" | "cycling"; excludeToll: boolean; kmh: number | null };

const envUrl = (name: string) => (process.env[name] ?? "").trim().replace(/\/+$/, "");

/** The OSRM server and request options for a vehicle, or null when none is configured. */
function engineFor(vehicle: VehicleMode): Engine | null {
  const car = envUrl("ROUTING_URL");
  if (vehicle === "sepeda") {
    const bicycle = envUrl("ROUTING_BICYCLE_URL");
    if (bicycle) return { base: bicycle, profile: "cycling", excludeToll: false, kmh: null };
    return car ? { base: car, profile: "driving", excludeToll: true, kmh: BICYCLE_KMH } : null;
  }
  return car ? { base: car, profile: "driving", excludeToll: vehicle === "motor", kmh: null } : null;
}

/** The URL of OSRM's route service for these two points. */
export function osrmRouteUrl(engine: Pick<Engine, "base" | "profile" | "excludeToll">, origin: LngLat, destination: LngLat): string {
  const coordinates = [origin, destination].map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
  const query = [
    `alternatives=${MAX_ALTERNATIVES}`,
    "overview=full",
    "geometries=geojson",
    // Needed for legs[].summary, the two main roads that name each route.
    "steps=true",
    `radiuses=${SNAP_RADIUS_M};${SNAP_RADIUS_M}`,
    ...(engine.excludeToll ? ["exclude=toll"] : []),
  ].join("&");
  return `${engine.base}/route/v1/${engine.profile}/${coordinates}?${query}`;
}

/**
 * "Jalan Jenderal Sudirman, Jalan M.H. Thamrin" (OSRM's leg summary) becomes
 * "Via Jl. Jenderal Sudirman dan Jl. M.H. Thamrin"; no summary, "Rute 2".
 */
export function routeName(summary: string | undefined, index: number): string {
  const roads = (summary ?? "")
    .split(",")
    .map((road) => road.trim().replace(/^jalan\s+/i, "Jl. "))
    .filter(Boolean);
  return roads.length ? `Via ${roads.join(" dan ")}` : `Rute ${index + 1}`;
}

/** Names for the routes, numbered where two would read the same. */
function routeNames(routes: OsrmRoute[]): string[] {
  const names = routes.map((r, i) => routeName(r.legs?.[0]?.summary, i));
  return names.map((name, i) => (names.indexOf(name) !== names.lastIndexOf(name) ? `${name} (rute ${i + 1})` : name));
}

const outsideCoverage = () =>
  new HttpError(422, "outside_coverage", `Titik asal atau tujuan ada di luar wilayah peta rute, atau lebih dari ${SNAP_RADIUS_M / 1000} km dari jalan.`);
const noRoute = () => new HttpError(422, "no_route", "Tidak ada rute jalan di antara kedua titik ini.");
const timedOut = (e: unknown) => e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError");

async function askOsrm(url: string): Promise<OsrmRoute[]> {
  let status: number;
  let body: unknown;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    status = res.status;
    body = await res.json().catch((e: unknown) => {
      if (timedOut(e)) throw e;
      return null;
    });
  } catch (e) {
    if (timedOut(e)) throw new HttpError(504, "timeout", "Pencarian rute terlalu lama. Coba lagi.");
    console.error("[routing] OSRM unreachable:", e instanceof Error ? e.message : e);
    throw new HttpError(503, "routing_unreachable", "Layanan rute tidak bisa dihubungi. Coba lagi nanti.");
  }

  const parsed = osrmResponse.safeParse(body);
  if (!parsed.success) {
    console.error(`[routing] unexpected OSRM answer (HTTP ${status}):`, parsed.error.issues.slice(0, 3));
    throw new HttpError(502, "invalid_response", "Hasil pencarian rute tidak valid. Coba lagi.");
  }
  const { code, message, routes } = parsed.data;
  if (code === "NoSegment") throw outsideCoverage();
  if (code === "NoRoute") throw noRoute();
  if (code !== "Ok") {
    // InvalidQuery, InvalidValue, TooBig...: a bug here or a server built differently (e.g. without exclude=toll).
    console.error(`[routing] OSRM answered ${status} ${code}:`, message ?? "");
    throw new HttpError(502, "routing_failed", "Layanan rute sedang bermasalah. Coba lagi nanti.");
  }
  if (!routes?.length) throw noRoute();
  return routes.slice(0, MAX_ALTERNATIVES);
}

/** Up to MAX_ALTERNATIVES road routes from origin to destination for this vehicle, OSRM's best first. */
export async function findRoutes(origin: LngLat, destination: LngLat, vehicle: VehicleMode): Promise<RouteLine[]> {
  const engine = engineFor(vehicle);
  if (!engine) {
    if (isProductionDeployment()) throw new HttpError(503, "routing_unavailable", "Layanan cek rute belum tersedia. Coba lagi nanti.");
    const { mockRouteLines } = await import("@/lib/mock/routeGeometry");
    return mockRouteLines(origin, destination, vehicle);
  }

  const routes = await askOsrm(osrmRouteUrl(engine, origin, destination));
  const names = routeNames(routes);
  return routes.map((r, i) => ({
    id: `r${i}`,
    name: names[i]!,
    coordinates: r.geometry.coordinates,
    distance_m: Math.round(r.distance),
    duration_s: Math.round(engine.kmh ? (r.distance / 1000 / engine.kmh) * 3600 : r.duration),
  }));
}
