import type { LngLat, Place, PlaceSearchResult, RouteEndpoint, RouteOptions, RouteResult } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { getDeviceId } from "@/lib/device";
import { MAX_ROUTE_KM, ROUTE_BUFFER_M } from "@/lib/domain/limits";
import { PLACES, searchPresetPlaces } from "@/lib/domain/places";
import { inRouteArea, OUTSIDE_ROUTE_AREA_MESSAGE, routeDistanceProblem, scoreRoutes } from "@/lib/domain/routeCheck";
import { ApiError, apiFetch, jsonInit, mockLatency, toQuery } from "./client";

/** Hazards within ROUTE_BUFFER_M of the route line are counted (values live in lib/domain/limits). */
export { MAX_ROUTE_KM, ROUTE_BUFFER_M };

/** Preset places for the place input (GET /places). */
export async function getPlaces(): Promise<Place[]> {
  if (!USE_MOCK) return apiFetch<Place[]>("/places");
  return PLACES;
}

/**
 * Places whose name matches `q` (GET /places?q=): the geocoder behind the
 * server, places near `near` (the map's centre or the user's position) first;
 * in mock mode, the matching presets. Not used by the UI yet: the place input
 * filters the presets of getPlaces() itself.
 */
export async function searchPlaces(q: string, near?: LngLat): Promise<PlaceSearchResult[]> {
  if (!USE_MOCK) return apiFetch<PlaceSearchResult[]>(`/places?${toQuery({ q, lat: near?.lat, lng: near?.lng })}`);
  await mockLatency(150, 400);
  return searchPresetPlaces(q);
}

export async function checkRoute(origin: RouteEndpoint, destination: RouteEndpoint, options: RouteOptions): Promise<RouteResult> {
  if (!USE_MOCK) {
    // The server asks the routing engine (OSRM) for the lines, then runs the same check (lib/domain/routeCheck.ts).
    return apiFetch<RouteResult>("/routes/check", jsonInit("POST", { origin, destination, options }));
  }
  await mockLatency(600, 1200);

  // Mock routing engine limits (city trips only).
  const problem = routeDistanceProblem(origin, destination);
  if (problem === "too_close") throw new ApiError("Asal dan tujuan terlalu dekat. Pilih titik yang berbeda.", "too_close", 422);
  if (problem === "too_far") throw new ApiError(`Rute terlalu jauh untuk mode demo (maks ${MAX_ROUTE_KM} km garis lurus).`, "too_far", 422);

  if (!inRouteArea(origin) || !inRouteArea(destination)) throw new ApiError(OUTSIDE_ROUTE_AREA_MESSAGE, "outside_coverage", 422);

  const [{ allReports }, { mockRouteLines }] = await Promise.all([import("@/lib/mock/store"), import("@/lib/mock/routeGeometry")]);
  const lines = mockRouteLines(origin, destination, options.vehicle);
  return { origin, destination, options, alternatives: scoreRoutes(lines, allReports(getDeviceId()), options) };
}
