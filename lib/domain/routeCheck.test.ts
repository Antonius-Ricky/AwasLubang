import { lineString, point, pointToLineDistance } from "@turf/turf";
import { describe, expect, it } from "vitest";
import type { RouteOptions } from "@/lib/types";
import { MAX_ROUTE_KM, MIN_ROUTE_KM, ROUTE_BUFFER_M } from "./limits";
import { ROUTE_BBOX_PAD_DEG, routeBbox, routeDistanceProblem, scoreRoutes, type RouteLine } from "./routeCheck";
import { comfortLabel, comfortScore, hazardWeight } from "./routeScore";
import { testReport } from "./test-fixtures";

const M_PER_DEG_LAT = 110_574; // near the equator
const north = (lat: number, m: number) => lat + m / M_PER_DEG_LAT;

/** A straight line east along latitude -6.2, from lng 106.80 to 106.82 (about 2.2 km). */
const straight: RouteLine = {
  id: "r0",
  name: "Via Jl. Lurus",
  coordinates: Array.from({ length: 21 }, (_, i): [number, number] => [+(106.8 + i * 0.001).toFixed(3), -6.2]),
  distance_m: 2212,
  duration_s: 400,
};

const day: RouteOptions = { vehicle: "motor", night: false };

describe("routeDistanceProblem", () => {
  const origin = { lat: -6.2, lng: 106.8 };
  it("refuses points closer than MIN_ROUTE_KM or farther than MAX_ROUTE_KM apart", () => {
    expect(routeDistanceProblem(origin, { lat: north(-6.2, MIN_ROUTE_KM * 1000 * 0.9), lng: 106.8 })).toBe("too_close");
    expect(routeDistanceProblem(origin, { lat: north(-6.2, MIN_ROUTE_KM * 1000 * 1.1), lng: 106.8 })).toBeNull();
    expect(routeDistanceProblem(origin, { lat: north(-6.2, MAX_ROUTE_KM * 1000 * 0.99), lng: 106.8 })).toBeNull();
    expect(routeDistanceProblem(origin, { lat: north(-6.2, MAX_ROUTE_KM * 1000 * 1.01), lng: 106.8 })).toBe("too_far");
  });
});

describe("routeBbox", () => {
  it("covers every line, padded by more than the route buffer", () => {
    const other: Pick<RouteLine, "coordinates"> = { coordinates: [[106.81, -6.21], [106.83, -6.19]] };
    expect(routeBbox([straight, other])).toEqual([
      106.8 - ROUTE_BBOX_PAD_DEG,
      -6.21 - ROUTE_BBOX_PAD_DEG,
      106.83 + ROUTE_BBOX_PAD_DEG,
      -6.19 + ROUTE_BBOX_PAD_DEG,
    ]);
    // 0.0005 degrees of longitude at 11 degrees south, Indonesia's farthest point from the equator.
    expect(ROUTE_BBOX_PAD_DEG * 111_320 * Math.cos((11 * Math.PI) / 180)).toBeGreaterThan(ROUTE_BUFFER_M * 2);
  });
});

describe("scoreRoutes", () => {
  const onLine = testReport("on-line", { lng: 106.805, lat: -6.2, danger_level: "high", upvotes: 40 });
  const beside = testReport("beside", { lng: 106.81, lat: north(-6.2, 15), damage_type: "alligator_crack", danger_level: "low" });
  const tooFar = testReport("too-far", { lng: 106.812, lat: north(-6.2, ROUTE_BUFFER_M + 10) });
  const repaired = testReport("repaired", { lng: 106.803, lat: -6.2, status: "repaired" });
  const claimed = testReport("claimed", { lng: 106.801, lat: -6.2, status: "repair_claimed", is_lit: false });
  const elsewhere = testReport("elsewhere", { lng: 107.6, lat: -6.9 });
  const reports = [elsewhere, onLine, tooFar, beside, repaired, claimed];

  it("counts open reports within the route buffer, nearest to the start first", () => {
    const [route] = scoreRoutes([straight], reports, day);
    expect(route!.hazards.map((h) => h.report.id)).toEqual(["claimed", "on-line", "beside"]);
    const [first, second, third] = route!.hazards;
    expect(first).toMatchObject({ claim_unconfirmed: true, offset_m: 0 });
    expect(Math.abs(first!.distance_from_start_m - 111)).toBeLessThanOrEqual(1);
    expect(second).toMatchObject({ claim_unconfirmed: false, offset_m: 0 });
    expect(Math.abs(second!.distance_from_start_m - 553)).toBeLessThanOrEqual(1);
    expect(third!.offset_m).toBe(15);
    expect(route!.counts).toEqual({ low: 1, medium: 1, high: 1 });
  });

  it("weighs each hazard for the vehicle and time of day, and scores the route by hazard density", () => {
    const night: RouteOptions = { vehicle: "sepeda", night: true };
    const [route] = scoreRoutes([straight], reports, night);
    for (const h of route!.hazards) expect(h.weight).toBe(+hazardWeight(h.report, "sepeda", true).toFixed(2));
    const total = route!.hazards.reduce((sum, h) => sum + h.weight, 0);
    expect(route!.score).toBe(comfortScore(total, straight.distance_m));
    expect(route!.label).toBe(comfortLabel(route!.score));
    expect(route).toMatchObject({ id: "r0", name: "Via Jl. Lurus", distance_m: 2212, duration_s: 400, coordinates: straight.coordinates });
  });

  it("flags the smoothest and the fastest route, the first one on a tie", () => {
    const slowClean: RouteLine = { ...straight, id: "r1", coordinates: straight.coordinates.map(([lng, lat]) => [lng, lat - 0.01]), duration_s: 600 };
    const [bumpy, clean] = scoreRoutes([straight, slowClean], reports, day);
    expect([bumpy!.is_smoothest, bumpy!.is_fastest]).toEqual([false, true]);
    expect([clean!.is_smoothest, clean!.is_fastest, clean!.score]).toEqual([true, false, 100]);

    const tied = scoreRoutes([slowClean, { ...slowClean, id: "r2" }], reports, day);
    expect(tied.map((r) => [r.is_smoothest, r.is_fastest])).toEqual([
      [true, true],
      [false, false],
    ]);
    expect(scoreRoutes([], reports, day)).toEqual([]);
  });

  it("counts exactly the reports turf puts within the buffer, on long segments and anywhere in Indonesia", () => {
    let seed = 12345;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let trial = 0; trial < 40; trial++) {
      // A zigzag of 6-12 segments, 30-900 m each, somewhere between 11 S and 6 N.
      let [lng, lat] = [95 + rand() * 45, -11 + rand() * 17];
      const coordinates: [number, number][] = [[lng, lat]];
      for (let i = 0, n = 6 + Math.floor(rand() * 7); i < n; i++) {
        const m = 30 + rand() * 870;
        const angle = rand() * 2 * Math.PI;
        lng += (Math.cos(angle) * m) / (111_320 * Math.cos((lat * Math.PI) / 180));
        lat += (Math.sin(angle) * m) / M_PER_DEG_LAT;
        coordinates.push([lng, lat]);
      }
      // Reports 10-30 m off a random point of the line: around the buffer's edge.
      const candidates = Array.from({ length: 60 }, (_, i) => {
        const k = Math.floor(rand() * (coordinates.length - 1));
        const t = rand();
        const [a, b] = [coordinates[k]!, coordinates[k + 1]!];
        const off = 10 + rand() * 20;
        const angle = rand() * 2 * Math.PI;
        const at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        return testReport(`t${trial}-${i}`, {
          lng: at[0]! + (Math.cos(angle) * off) / (111_320 * Math.cos((at[1]! * Math.PI) / 180)),
          lat: at[1]! + (Math.sin(angle) * off) / M_PER_DEG_LAT,
        });
      });
      const line = lineString(coordinates);
      const expected = candidates.filter((r) => pointToLineDistance(point([r.lng, r.lat]), line, { units: "meters" }) <= ROUTE_BUFFER_M);
      const [route] = scoreRoutes([{ ...straight, coordinates }], candidates, day);
      expect(route!.hazards.map((h) => h.report.id).sort()).toEqual(expected.map((r) => r.id).sort());
    }
  });
});
