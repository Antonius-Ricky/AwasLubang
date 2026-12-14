import { and, between } from "drizzle-orm";
import { z } from "zod";
import type { LngLat, RouteResult, VehicleMode } from "@/lib/types";
import { VEHICLE_MODES } from "@/lib/domain/enums";
import { MAX_ROUTE_KM } from "@/lib/domain/limits";
import {
  inRouteArea,
  OUTSIDE_ROUTE_AREA_MESSAGE,
  routeBbox,
  routeDistanceProblem,
  scoreRoutes,
  type RouteLine,
} from "@/lib/domain/routeCheck";
import { reports } from "./db/schema";
import { HttpError } from "./http";
import { allReports } from "./reports";
import { findRoutes } from "./routing";

/**
 * POST /routes/check: the route checker (/cek-rute; docs/backend-plan.md, Phase 5).
 *
 * The lines come from OSRM (./routing.ts); which reports count as hazards and
 * how the routes are scored is lib/domain/routeCheck.ts, exactly as in the
 * mock. Nothing is stored. Rate limiting happens in the route, before this.
 */

const endpoint = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  label: z.string().trim().min(1).max(200),
});

/** The body lib/api/route.ts checkRoute() sends. */
export const routeCheckBody = z.object({
  origin: endpoint,
  destination: endpoint,
  options: z.object({ vehicle: z.enum(VEHICLE_MODES), night: z.boolean() }),
});

export type RouteCheckInput = z.output<typeof routeCheckBody>;

/** Where the lines come from: OSRM (./routing.ts), or the mock lines in scripts/db/api-parity.ts. */
export type RouteFinder = (origin: LngLat, destination: LngLat, vehicle: VehicleMode) => Promise<RouteLine[]>;

/** `viewer` is the caller's device hash, for the per-device fields of the hazards' reports. */
export async function checkRoute(
  { origin, destination, options }: RouteCheckInput,
  viewer: string | null,
  find: RouteFinder = findRoutes,
): Promise<RouteResult> {
  const problem = routeDistanceProblem(origin, destination);
  if (problem === "too_close") throw new HttpError(422, "too_close", "Asal dan tujuan terlalu dekat. Pilih titik yang berbeda.");
  if (problem === "too_far") throw new HttpError(422, "too_far", `Rute terlalu jauh untuk dicek (maks ${MAX_ROUTE_KM} km garis lurus).`);

  if (!inRouteArea(origin) || !inRouteArea(destination)) throw new HttpError(422, "outside_coverage", OUTSIDE_ROUTE_AREA_MESSAGE);

  const lines = await find(origin, destination, options.vehicle);
  // Only reports in the box around the lines can be near one; the shared rule decides which are.
  const [w, s, e, n] = routeBbox(lines);
  const candidates = await allReports(viewer, and(between(reports.lng, w, e), between(reports.lat, s, n)));
  return { origin, destination, options, alternatives: scoreRoutes(lines, candidates, options) };
}
