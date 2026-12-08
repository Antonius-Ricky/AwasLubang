import { distance, length, lineString, nearestPointOnLine, point, pointToLineDistance } from "@turf/turf";
import type { DangerLevel, Place, RouteAlternative, RouteEndpoint, RouteHazard, RouteOptions, RouteResult } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { getDeviceId } from "@/lib/device";
import { comfortLabel, comfortScore, hazardWeight } from "@/lib/domain/routeScore";
import { countsAsOpen } from "@/lib/domain/repairStatus";
import { MAX_ROUTE_KM, ROUTE_BUFFER_M } from "@/lib/domain/limits";
import { ApiError, apiFetch, mockLatency } from "./client";
import { allReports } from "@/lib/mock/store";
import { PLACES } from "@/lib/mock/geo";
import { MOCK_SPEED_KMH, generateRouteVariants } from "@/lib/mock/routeGeometry";

/** Hazards within ROUTE_BUFFER_M of the route line are counted (values live in lib/domain/limits). */
export { MAX_ROUTE_KM, ROUTE_BUFFER_M };

/** Preset places for the mock autocomplete (no geocoder in this phase). */
export async function getPlaces(): Promise<Place[]> {
  if (!USE_MOCK) {
    // TODO: replace with fetch() to a geocoder / backend: GET /places?q=
    return apiFetch<Place[]>("/places");
  }
  return PLACES;
}

export async function checkRoute(origin: RouteEndpoint, destination: RouteEndpoint, options: RouteOptions): Promise<RouteResult> {
  if (!USE_MOCK) {
    // TODO: replace with fetch() to real backend: POST /routes/check { origin, destination, options }
    // (backend calls a routing engine, then runs the same buffer + scoring logic server-side)
    return apiFetch<RouteResult>("/routes/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origin, destination, options }),
    });
  }
  await mockLatency(600, 1200);

  // Mock routing engine limits (city trips only).
  const direct = distance(point([origin.lng, origin.lat]), point([destination.lng, destination.lat]), { units: "kilometers" });
  if (direct < 0.2) throw new ApiError("Asal dan tujuan terlalu dekat. Pilih titik yang berbeda.", "too_close", 422);
  if (direct > MAX_ROUTE_KM) throw new ApiError(`Rute terlalu jauh untuk mode demo (maks ${MAX_ROUTE_KM} km garis lurus).`, "too_far", 422);

  // Only hazards that still count as open. "Klaim Diperbaiki" still counts (flagged).
  const open = allReports(getDeviceId()).filter((r) => countsAsOpen(r.status));

  const alternatives: RouteAlternative[] = generateRouteVariants(origin, destination).map((v) => {
    const line = lineString(v.coordinates);
    const distance_m = Math.round(length(line, { units: "meters" }));

    // Cheap bbox prefilter (~50 m padding) before the exact Turf distance.
    const lngs = v.coordinates.map((c) => c[0]);
    const lats = v.coordinates.map((c) => c[1]);
    const pad = 0.0005;
    const [w, e, s, n] = [Math.min(...lngs) - pad, Math.max(...lngs) + pad, Math.min(...lats) - pad, Math.max(...lats) + pad];

    const hazards: RouteHazard[] = [];
    for (const r of open) {
      if (r.lng < w || r.lng > e || r.lat < s || r.lat > n) continue;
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
    hazards.sort((a, b) => a.distance_from_start_m - b.distance_from_start_m);

    const score = comfortScore(
      hazards.reduce((sum, h) => sum + h.weight, 0),
      distance_m,
    );
    const counts: Record<DangerLevel, number> = { low: 0, medium: 0, high: 0 };
    for (const h of hazards) counts[h.report.danger_level] += 1;

    return {
      id: v.id,
      name: v.name,
      coordinates: v.coordinates,
      distance_m,
      duration_s: Math.round((distance_m / 1000 / MOCK_SPEED_KMH[v.id][options.vehicle]) * 3600),
      score,
      label: comfortLabel(score),
      hazards,
      counts,
      is_smoothest: false,
      is_fastest: false,
    };
  });

  const smoothest = alternatives.reduce((a, b) => (b.score > a.score ? b : a));
  const fastest = alternatives.reduce((a, b) => (b.duration_s < a.duration_s ? b : a));
  smoothest.is_smoothest = true;
  fastest.is_fastest = true;

  return { origin, destination, options, alternatives };
}
