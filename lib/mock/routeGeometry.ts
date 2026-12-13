import { length, lineString } from "@turf/turf";
import type { LngLat, VehicleMode } from "@/lib/types";
import type { RouteLine } from "@/lib/domain/routeCheck";
import { hashString, mulberry32 } from "./prng";

/**
 * Mock route geometry. Stands in for the routing engine (OSRM on the server).
 *
 * For any origin/destination pair it deterministically produces 3 polylines:
 *   v0 "Jalan utama"      gentle arc (main road)
 *   v1 "Jalan alternatif" wider arc on the same side
 *   v2 "Jalan kecil"      grid-like staircase on the other side (side streets)
 * The pair is canonicalised so A->B and B->A share the same roads.
 * The seed places corridor reports on these same polylines between its corridor
 * points (seed.ts), so checks between most presets find realistic hazards.
 */

export type RouteVariant = { id: "v0" | "v1" | "v2"; name: string; coordinates: [number, number][] };

const M_PER_DEG_LAT = 110_540;
const mPerDegLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

type XY = { x: number; y: number };

function toXY(p: LngLat, lat0: number): XY {
  return { x: p.lng * mPerDegLng(lat0), y: p.lat * M_PER_DEG_LAT };
}
function toLngLat(p: XY, lat0: number): [number, number] {
  return [+(p.x / mPerDegLng(lat0)).toFixed(6), +(p.y / M_PER_DEG_LAT).toFixed(6)];
}

function densify(points: XY[], stepM = 40): XY[] {
  const out: XY[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(len / stepM));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  out.push(points[points.length - 1]!);
  return out;
}

function bezier(a: XY, c: XY, b: XY, steps = 48): XY[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const mt = 1 - t;
    return { x: mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x, y: mt * mt * a.y + 2 * mt * t * c.y + t * t * b.y };
  });
}

/** Axis-aligned staircase through waypoints (looks like side streets). */
function staircase(waypoints: XY[]): XY[] {
  const out: XY[] = [waypoints[0]!];
  for (let i = 1; i < waypoints.length; i++) {
    const prev = waypoints[i - 1]!;
    const cur = waypoints[i]!;
    out.push(i % 2 === 1 ? { x: cur.x, y: prev.y } : { x: prev.x, y: cur.y });
    out.push(cur);
  }
  return out;
}

export function generateRouteVariants(origin: LngLat, destination: LngLat): RouteVariant[] {
  const keyA = `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}`;
  const keyB = `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`;
  const swapped = keyA > keyB;
  const [o, d] = swapped ? [destination, origin] : [origin, destination];
  const rand = mulberry32(hashString(swapped ? `${keyB}|${keyA}` : `${keyA}|${keyB}`));

  const lat0 = (o.lat + d.lat) / 2;
  const a = toXY(o, lat0);
  const b = toXY(d, lat0);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.max(1, Math.hypot(dx, dy));
  const n = { x: -dy / L, y: dx / L }; // left-hand normal
  const at = (t: number, off: number): XY => ({ x: a.x + dx * t + n.x * off * L, y: a.y + dy * t + n.y * off * L });

  const side = rand() > 0.5 ? 1 : -1;
  const v0 = densify(bezier(a, at(0.5, side * (0.06 + rand() * 0.05)), b));
  const v1 = densify(bezier(a, at(0.45, side * (0.22 + rand() * 0.08)), b));
  const v2 = densify(
    staircase([a, at(0.25, -side * (0.1 + rand() * 0.05)), at(0.55, -side * (0.15 + rand() * 0.05)), at(0.8, -side * 0.08), b]),
  );

  const finish = (pts: XY[]) => {
    const coords = pts.map((p) => toLngLat(p, lat0));
    return swapped ? coords.reverse() : coords;
  };

  return [
    { id: "v0", name: "Via jalan utama", coordinates: finish(v0) },
    { id: "v1", name: "Via jalan alternatif", coordinates: finish(v1) },
    { id: "v2", name: "Via jalan kecil", coordinates: finish(v2) },
  ];
}

/** Mock average speeds, km/h, per variant and vehicle (traffic folded in). */
export const MOCK_SPEED_KMH: Record<RouteVariant["id"], Record<VehicleMode, number>> = {
  v0: { mobil: 19, motor: 28, sepeda: 13 }, // main road: congested
  v1: { mobil: 24, motor: 31, sepeda: 14 },
  v2: { mobil: 15, motor: 30, sepeda: 15 }, // side streets: slow for cars, fine for bikes
};

/**
 * The mock's route lines for the shared route check (lib/domain/routeCheck.ts):
 * length measured along the line, duration at MOCK_SPEED_KMH. Mock mode uses
 * them, and so does a development server without ROUTING_URL.
 */
export function mockRouteLines(origin: LngLat, destination: LngLat, vehicle: VehicleMode): RouteLine[] {
  return generateRouteVariants(origin, destination).map((v) => {
    const distance_m = Math.round(length(lineString(v.coordinates), { units: "meters" }));
    return { ...v, distance_m, duration_s: Math.round((distance_m / 1000 / MOCK_SPEED_KMH[v.id][vehicle]) * 3600) };
  });
}
