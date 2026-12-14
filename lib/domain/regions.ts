import { distance, point } from "@turf/turf";

type HasCenter = { center: { lat: number; lng: number } };

/**
 * Region whose centre is closest to the point (the first one on a tie), or null
 * when there are no regions.
 *
 * Stand-in for real boundaries: used by the mock, and by the server only while
 * regions.boundary has no data. Never in production (see docs/backend-plan.md,
 * section 10): with few regions, a report outside them lands in the wrong one.
 */
export function nearestRegion<R extends HasCenter>(regions: readonly R[], lat: number, lng: number): R | null {
  const here = point([lng, lat]);
  let best: R | null = null;
  let bestKm = Infinity;
  for (const r of regions) {
    const km = distance(point([r.center.lng, r.center.lat]), here, { units: "kilometers" });
    if (km < bestKm) {
      bestKm = km;
      best = r;
    }
  }
  return best;
}
