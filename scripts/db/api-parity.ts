/**
 * Read API against the mock, on the seeded database (part of npm run db:check):
 * the server code behind app/api must return what the mock returns for the
 * same data. Read-only. The route check runs on the mock route lines here; real
 * roads (OSRM) are checked by scripts/db/route-check.ts.
 */
import type { LeaderboardMetric, LeaderboardView, Report, ReportFilters, RouteOptions } from "@/lib/types";
import { VEHICLE_MODES } from "@/lib/domain/enums";
import { buildLeaderboard } from "@/lib/domain/leaderboard";
import { DUPLICATE_RADIUS_M } from "@/lib/domain/limits";
import { nearestRegion } from "@/lib/domain/regions";
import { PLACES } from "@/lib/domain/places";
import { nearbyOpenReports } from "@/lib/domain/reportQuery";
import { routeDistanceProblem, scoreRoutes } from "@/lib/domain/routeCheck";
import { computeNationalStats, computeStats } from "@/lib/domain/stats";
import { PROVINCES, REGIONS } from "@/lib/mock/geo";
import { mockRouteLines } from "@/lib/mock/routeGeometry";
import { allReports as mockReports, queryReports } from "@/lib/mock/store";
import { checkRoute, type RouteFinder } from "@/lib/server/checkRoute";
import { HttpError } from "@/lib/server/http";
import { getRegionBySlug, listProvinces, listRegions, lookupRegion } from "@/lib/server/regions";
import { findNearby, getReport, listReports } from "@/lib/server/reports";
import { leaderboard, nationalStats, regionStats } from "@/lib/server/stats";

type Ok = (label: string, detail?: string) => void;
type Fail = (label: string, detail: string) => void;

/** Object keys sorted at every level, so key order does not count. */
function sortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (value === null || typeof value !== "object") return value;
  const obj = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(obj).sort().map((k) => [k, sortedKeys(obj[k])]));
}

/** As the browser receives it (JSON drops undefined), minus what is allowed to differ. */
function comparable(value: unknown): string {
  if (value === undefined) return "undefined";
  const json = JSON.stringify(value, (key, v) => {
    if (key === "date") return undefined; // trend points: "now" moves between the two calls
    // Confirmation ids are rebuilt by the seed; device ids never leave the server.
    if (key === "fix_confirmations") return (v as Report["fix_confirmations"]).map((c) => ({ ...c, id: "", deviceId: "" }));
    return v;
  });
  return JSON.stringify(sortedKeys(JSON.parse(json)));
}

const same = (a: unknown, b: unknown) => comparable(a) === comparable(b);

/** Names of the top-level fields that differ, for the failure message. */
function differingFields(a: object, b: object): string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => !same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** The queries the UI makes (see components/), plus combinations of every filter. */
const QUERIES: ReportFilters[] = [
  {},
  { repairedOnly: true, sort: "recently_repaired", limit: 1 },
  { provinceId: "dki-jakarta" },
  { openOnly: true, sort: "supports", limit: 6 },
  { openOnly: true, sort: "supports", limit: 6, regionId: "kota-surabaya" },
  { regionId: "kota-medan", openOnly: true, sort: "oldest_open", limit: 4 },
  { regionId: "kota-medan", repairedOnly: true, sort: "recently_repaired", limit: 3 },
  { sort: "danger" },
  { sort: "danger", danger: ["high"], types: ["pothole", "alligator_crack"] },
  { sort: "danger", status: ["repair_claimed", "disputed"] },
  { sort: "danger", age: ["180_364", "gte365"], minUpvotes: 50 },
  { bbox: [106.7, -6.4, 106.95, -6.1], sort: "newest", limit: 20 },
  { sort: "oldest_open", openOnly: true },
];

export async function checkApiParity(ok: Ok, bad: Fail): Promise<void> {
  const viewer = "db-check"; // a device with no supports or confirmations in the seed
  const mock = mockReports(viewer);

  // Every report, field by field.
  const reportDiff: string[] = [];
  for (const m of mock) {
    const r = await getReport(m.id, null);
    if (!r) reportDiff.push(`${m.id} (missing)`);
    else if (!same(r, m)) reportDiff.push(`${m.id} (${differingFields(r, m).join(", ")})`);
  }
  if (reportDiff.length) bad("GET /reports/:id", `${reportDiff.length} differ from the mock, e.g. ${reportDiff.slice(0, 3).join("; ")}`);
  else ok("GET /reports/:id matches the mock", `${mock.length} reports, every field`);

  // Lists: same ids in the same order, same total.
  const listDiff: string[] = [];
  for (const q of QUERIES) {
    const [a, b] = [await listReports(q, null), queryReports(q, viewer)];
    const ids = (l: { items: Report[] }) => l.items.map((r) => r.id).join(",");
    if (a.total !== b.total || ids(a) !== ids(b) || !same(a.items, b.items)) listDiff.push(JSON.stringify(q));
  }
  if (listDiff.length) bad("GET /reports", `${listDiff.length} of ${QUERIES.length} queries differ, e.g. ${listDiff.slice(0, 2).join("; ")}`);
  else ok("GET /reports matches the mock", `${QUERIES.length} filter combinations`);

  // Nearby: around every 5th report, and around a point between two close reports.
  const nearbyDiff: string[] = [];
  const points = mock.filter((_, i) => i % 5 === 0).map((r) => ({ lat: r.lat, lng: r.lng, type: r.damage_type }));
  for (const p of points) {
    const a = (await findNearby(p.lat, p.lng, p.type, DUPLICATE_RADIUS_M, null)).map((r) => r.id).join(",");
    const b = nearbyOpenReports(mock, p.lat, p.lng, p.type).map((r) => r.id).join(",");
    if (a !== b) nearbyDiff.push(`${p.lat},${p.lng} (${a || "none"} vs mock ${b || "none"})`);
  }
  if (nearbyDiff.length) bad("GET /reports/nearby", `${nearbyDiff.length} differ, e.g. ${nearbyDiff.slice(0, 2).join("; ")}`);
  else ok("GET /reports/nearby matches the mock", `${points.length} points`);

  // Provinces and regions (the API sorts by name; compare by id).
  const byId = <T extends { id: string }>(l: T[]) => [...l].sort((a, b) => a.id.localeCompare(b.id));
  if (same(byId(await listProvinces()), byId(PROVINCES))) ok("GET /provinces matches the mock", `${PROVINCES.length} provinces`);
  else bad("GET /provinces", "differs from the mock");
  if (same(byId(await listRegions()), byId(REGIONS))) ok("GET /regions matches the mock", `${REGIONS.length} regions`);
  else bad("GET /regions", "differs from the mock");

  const regionDiff: string[] = [];
  for (const g of REGIONS) {
    if (!same(await getRegionBySlug(g.province_id, g.slug), g)) regionDiff.push(`${g.province_id}/${g.slug}`);
    const near = { lat: g.center.lat + 0.01, lng: g.center.lng - 0.01 };
    if ((await lookupRegion(near.lat, near.lng)).id !== nearestRegion(REGIONS, near.lat, near.lng)?.id) regionDiff.push(`lookup near ${g.id}`);
  }
  if (await getRegionBySlug("dki-jakarta", "tidak-ada")) regionDiff.push("unknown slug found");
  if (regionDiff.length) bad("GET /regions/:prov/:slug and /regions/lookup", regionDiff.slice(0, 3).join("; "));
  else ok("GET /regions/:prov/:slug and /regions/lookup match the mock", "lookup by nearest centre (no boundaries yet)");

  // Statistics and leaderboard.
  const statsDiff: string[] = [];
  for (const g of REGIONS) {
    const a = await regionStats(g.id);
    const b = computeStats(g.id, mock.filter((r) => r.region_id === g.id));
    if (!same(a, b)) statsDiff.push(`${g.id} (${differingFields(a, b).join(", ")})`);
  }
  if (!same(await nationalStats(), computeNationalStats(mock))) statsDiff.push("national");
  if (statsDiff.length) bad("GET /stats", `${statsDiff.length} differ, e.g. ${statsDiff.slice(0, 3).join("; ")}`);
  else ok("GET /stats/regions/:id and /stats/national match the mock", `${REGIONS.length} regions + national`);

  const boardDiff: string[] = [];
  const metrics: LeaderboardMetric[] = ["open_count", "avg_days_open", "repair_rate"];
  const views: LeaderboardView[] = ["sorotan", "teladan"];
  for (const metric of metrics) {
    for (const view of views) {
      for (const extra of [{}, { province: "jawa-barat" }, { minReports: 1, search: "kota" }]) {
        const q = { metric, view, ...extra };
        if (!same(await leaderboard(q), buildLeaderboard(REGIONS, mock, q))) boardDiff.push(JSON.stringify(q));
      }
    }
  }
  if (boardDiff.length) bad("GET /leaderboard", `${boardDiff.length} differ, e.g. ${boardDiff.slice(0, 2).join("; ")}`);
  else ok("GET /leaderboard matches the mock", `${metrics.length * views.length * 3} queries`);

  // Route check: the server on the mock route lines, for every preset pair, vehicle and time of day.
  const routeDiff: string[] = [];
  let checks = 0;
  let routed = 0;
  const mockLines: RouteFinder = async (o, d, vehicle) => mockRouteLines(o, d, vehicle);
  for (const a of PLACES) {
    for (const b of PLACES) {
      if (a === b) continue;
      const origin = { lat: a.lat, lng: a.lng, label: a.name };
      const destination = { lat: b.lat, lng: b.lng, label: b.name };
      const problem = routeDistanceProblem(origin, destination);
      for (const vehicle of VEHICLE_MODES) {
        for (const night of [false, true]) {
          const options: RouteOptions = { vehicle, night };
          const label = `${a.id}>${b.id} ${vehicle}${night ? " malam" : ""}`;
          checks += 1;
          const result = await checkRoute({ origin, destination, options }, null, mockLines).catch((e: unknown) => e);
          if (problem) {
            if (!(result instanceof HttpError && result.code === problem)) routeDiff.push(`${label} (expected ${problem})`);
            continue;
          }
          routed += 1;
          if (result instanceof Error) {
            routeDiff.push(`${label} (${result.message})`);
            continue;
          }
          const alternatives = scoreRoutes(mockRouteLines(origin, destination, vehicle), mock, options);
          if (!same(result, { origin, destination, options, alternatives })) routeDiff.push(label);
        }
      }
    }
  }
  if (routeDiff.length) bad("POST /routes/check", `${routeDiff.length} of ${checks} differ from the mock, e.g. ${routeDiff.slice(0, 3).join("; ")}`);
  else ok("POST /routes/check matches the mock", `${checks} checks between presets, ${routed} with routes (mock route lines)`);
}
