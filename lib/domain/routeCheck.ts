import { distance, lineString, nearestPointOnLine, point, pointToLineDistance } from "@turf/turf";
import type { DangerLevel, LngLat, Report, RouteAlternative, RouteHazard, RouteOptions } from "@/lib/types";
import { MAX_ROUTE_KM, MIN_ROUTE_KM, ROUTE_AREA, ROUTE_BUFFER_M } from "./limits";
import { countsAsOpen } from "./repairStatus";
import { comfortLabel, comfortScore, hazardWeight } from "./routeScore";

/**
 * The route check (/cek-rute), shared by the mock (lib/api/route.ts) and the
 * server (POST /api/routes/check): which points can be checked, which reports
 * count as hazards on a route line, and how the alternatives are scored and
 * flagged. The lines come from a routing engine: OSRM on the server, the mock
 * geometry (lib/mock/routeGeometry.ts) in mock mode.
 */

/** A route line from the routing engine, before its hazards are counted. */
export type RouteLine = {
  id: string;
  name: string;
  /** [lng, lat][] */
  coordinates: [number, number][];
  distance_m: number;
  duration_s: number;
};

export type RouteDistanceProblem = "too_close" | "too_far";

/** Why two points cannot be checked, judged on the straight-line distance (limits in lib/domain/limits.ts). */
export function routeDistanceProblem(origin: LngLat, destination: LngLat): RouteDistanceProblem | null {
  const km = distance(point([origin.lng, origin.lat]), point([destination.lng, destination.lat]), { units: "kilometers" });
  if (km < MIN_ROUTE_KM) return "too_close";
  if (km > MAX_ROUTE_KM) return "too_far";
  return null;
}

export const OUTSIDE_ROUTE_AREA_MESSAGE = "Cek rute baru melayani Jakarta. Pilih asal dan tujuan di dalam Jakarta.";

/** Whether the route check covers this point (ROUTE_AREA in ./limits). */
export function inRouteArea({ lat, lng }: LngLat): boolean {
  return lat >= ROUTE_AREA.south && lat <= ROUTE_AREA.north && lng >= ROUTE_AREA.west && lng <= ROUTE_AREA.east;
}

/**
 * Padding of the cheap bounding-box test that runs before the exact distance:
 * about 55 m, more than ROUTE_BUFFER_M anywhere in Indonesia.
 */
export const ROUTE_BBOX_PAD_DEG = 0.0005;

/** [west, south, east, north] around the lines, padded: a report outside it is not near any of them. */
export function routeBbox(lines: readonly Pick<RouteLine, "coordinates">[]): [number, number, number, number] {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { coordinates } of lines) {
    for (const [lng, lat] of coordinates) {
      if (lng < w) w = lng;
      if (lng > e) e = lng;
      if (lat < s) s = lat;
      if (lat > n) n = lat;
    }
  }
  return [w - ROUTE_BBOX_PAD_DEG, s - ROUTE_BBOX_PAD_DEG, e + ROUTE_BBOX_PAD_DEG, n + ROUTE_BBOX_PAD_DEG];
}

/** Turf's earth radius, in metres. */
const EARTH_RADIUS_M = 6_371_008.8;

/** Slack of nearLine() over the route buffer, far more than its error at that scale (well under a millimetre). */
const NEAR_LINE_SLACK_M = 5;

/**
 * Whether the point lies within `limitM` of the line, measured on a flat
 * projection around the point: a quick test (no allocation) that runs before
 * turf's exact distance, which costs about a millisecond per report and line.
 * Turf measures to a point on each segment, so its distance is never shorter
 * than this one beyond the projection's error: with NEAR_LINE_SLACK_M on top,
 * no report turf counts is skipped.
 */
function nearLine(lng: number, lat: number, coordinates: readonly [number, number][], limitM: number): boolean {
  const ky = (Math.PI / 180) * EARTH_RADIUS_M;
  const kx = ky * Math.cos((lat * Math.PI) / 180);
  const limit2 = limitM * limitM;
  // Segment ends relative to the point, in metres.
  let ax = (coordinates[0]![0] - lng) * kx;
  let ay = (coordinates[0]![1] - lat) * ky;
  if (ax * ax + ay * ay <= limit2) return true;
  for (let i = 1; i < coordinates.length; i++) {
    const bx = (coordinates[i]![0] - lng) * kx;
    const by = (coordinates[i]![1] - lat) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2)) : 0;
    const px = ax + t * dx;
    const py = ay + t * dy;
    if (px * px + py * py <= limit2) return true;
    ax = bx;
    ay = by;
  }
  return false;
}

/**
 * Reports within ROUTE_BUFFER_M of the line that still count as open, nearest
 * to the start first. "Klaim Diperbaiki" still counts: a claim is not a repair.
 */
function hazardsAlong(coordinates: [number, number][], reports: readonly Report[], options: RouteOptions): RouteHazard[] {
  const line = lineString(coordinates);
  const [w, s, e, n] = routeBbox([{ coordinates }]);
  const hazards: RouteHazard[] = [];
  for (const r of reports) {
    if (!countsAsOpen(r.status)) continue;
    if (r.lng < w || r.lng > e || r.lat < s || r.lat > n) continue;
    if (!nearLine(r.lng, r.lat, coordinates, ROUTE_BUFFER_M + NEAR_LINE_SLACK_M)) continue;
    const pt = point([r.lng, r.lat]);
    const offset = pointToLineDistance(pt, line, { units: "meters" });
    if (offset > ROUTE_BUFFER_M) continue;
    const along = nearestPointOnLine(line, pt, { units: "meters" }).properties.location ?? 0;
    hazards.push({
      report: r,
      distance_from_start_m: Math.round(along),
      offset_m: Math.round(offset),
      claim_unconfirmed: r.status === "repair_claimed",
      weight: +hazardWeight(r, options.vehicle, options.night).toFixed(2),
    });
  }
  return hazards.sort((a, b) => a.distance_from_start_m - b.distance_from_start_m);
}

/**
 * The alternatives as the API returns them: each line with its hazards and
 * comfort score (lib/domain/routeScore.ts), the smoothest and the fastest
 * flagged. `reports` may hold any reports: only open ones near a line count.
 */
export function scoreRoutes(lines: readonly RouteLine[], reports: readonly Report[], options: RouteOptions): RouteAlternative[] {
  const alternatives = lines.map((l): RouteAlternative => {
    const hazards = hazardsAlong(l.coordinates, reports, options);
    const score = comfortScore(
      hazards.reduce((sum, h) => sum + h.weight, 0),
      l.distance_m,
    );
    const counts: Record<DangerLevel, number> = { low: 0, medium: 0, high: 0 };
    for (const h of hazards) counts[h.report.danger_level] += 1;
    return {
      id: l.id,
      name: l.name,
      coordinates: l.coordinates,
      distance_m: l.distance_m,
      duration_s: l.duration_s,
      score,
      label: comfortLabel(score),
      hazards,
      counts,
      is_smoothest: false,
      is_fastest: false,
    };
  });
  if (alternatives.length) {
    alternatives.reduce((a, b) => (b.score > a.score ? b : a)).is_smoothest = true;
    alternatives.reduce((a, b) => (b.duration_s < a.duration_s ? b : a)).is_fastest = true;
  }
  return alternatives;
}
