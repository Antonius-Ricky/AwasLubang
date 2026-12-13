/**
 * The route checker on real roads: the server's route check against the OSRM
 * started by npm run osrm:up (ROUTING_URL, and ROUTING_BICYCLE_URL when set)
 * and the seeded database. Read-only:  npm run db:route-check
 *
 * Made for the Jakarta-only data of npm run osrm:prepare: routes between the
 * Jakarta presets must be found; Bandung, and Depok just south of Jakarta, must
 * be outside the map. Without ROUTING_URL it stops; the mock route lines are
 * checked by npm run db:check.
 */
import { distance, point } from "@turf/turf";
import type { RouteEndpoint, RouteResult, VehicleMode } from "@/lib/types";
import { VEHICLE_MODES } from "@/lib/domain/enums";
import { PLACES } from "@/lib/domain/places";
import { formatDistance, formatDuration } from "@/lib/domain/routeText";
import { checkRoute } from "@/lib/server/checkRoute";
import { closeDb } from "@/lib/server/db/client";
import { HttpError } from "@/lib/server/http";
import { SNAP_RADIUS_M } from "@/lib/server/routing";
import { describeDatabaseUrl, loadLocalEnv, requireDatabaseUrl } from "./env";

const problems: string[] = [];
const ok = (label: string, detail = "") => console.log(`  ok   ${label}${detail ? `: ${detail}` : ""}`);
const bad = (label: string, detail: string) => {
  console.log(`  FAIL ${label}: ${detail}`);
  problems.push(label);
};

const place = (id: string): RouteEndpoint => {
  const p = PLACES.find((x) => x.id === id);
  if (!p) throw new Error(`unknown preset ${id}`);
  return { lat: p.lat, lng: p.lng, label: p.name };
};

/** Jakarta trips: across the centre, north to east (toll roads likely for cars), and a short one. */
const PAIRS: [string, string][] = [
  ["monas", "blok-m"],
  ["kota-tua", "cawang"],
  ["bundaran-hi", "manggarai"],
];

/** A database error's message is the whole query; its cause says what went wrong. */
const why = (e: Error) => (e.cause instanceof Error ? `${e.cause.name}: ${e.cause.message}` : `${e.name}: ${e.message}`);

const metres = (a: { lat: number; lng: number }, lngLat: [number, number]) =>
  distance(point([a.lng, a.lat]), point(lngLat), { units: "meters" });

/** What must hold for any answer with routes. Returns the problems found. */
function routeProblems(res: RouteResult): string[] {
  const out: string[] = [];
  const alts = res.alternatives;
  if (alts.length < 1 || alts.length > 3) out.push(`${alts.length} routes`);
  if (new Set(alts.map((a) => a.id)).size !== alts.length) out.push("duplicate ids");
  if (alts.filter((a) => a.is_smoothest).length !== 1) out.push("not exactly one smoothest");
  if (alts.filter((a) => a.is_fastest).length !== 1) out.push("not exactly one fastest");
  const straight = metres(res.origin, [res.destination.lng, res.destination.lat]);
  for (const a of alts) {
    const first = a.coordinates[0];
    const last = a.coordinates.at(-1);
    if (!first || !last || a.coordinates.length < 2) out.push(`${a.id}: no line`);
    else {
      if (metres(res.origin, first) > SNAP_RADIUS_M) out.push(`${a.id}: starts ${Math.round(metres(res.origin, first))} m from the origin`);
      if (metres(res.destination, last) > SNAP_RADIUS_M) out.push(`${a.id}: ends ${Math.round(metres(res.destination, last))} m from the destination`);
    }
    if (a.distance_m < straight - 2 * SNAP_RADIUS_M || a.distance_m > straight * 4) out.push(`${a.id}: ${a.distance_m} m for ${Math.round(straight)} m straight`);
    if (a.duration_s <= 0) out.push(`${a.id}: duration ${a.duration_s}`);
    if (!a.name.trim()) out.push(`${a.id}: no name`);
  }
  return out;
}

type OsrmStep = { intersections?: { classes?: string[] }[] };
type OsrmAnswer = { code: string; routes?: { legs: { steps: OsrmStep[] }[] }[]; waypoints?: { name: string; distance: number }[] };

async function osrm(path: string): Promise<OsrmAnswer> {
  const base = (process.env.ROUTING_URL ?? "").trim().replace(/\/+$/, "");
  const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(10_000) });
  return (await res.json()) as OsrmAnswer;
}

/** How many of OSRM's routes between the two points use a toll road. */
async function routesOnToll(from: RouteEndpoint, to: RouteEndpoint, excludeToll: boolean): Promise<{ routes: number; onToll: number }> {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const answer = await osrm(`/route/v1/driving/${coords}?alternatives=3&steps=true&overview=false${excludeToll ? "&exclude=toll" : ""}`);
  if (answer.code !== "Ok" || !answer.routes) throw new Error(`OSRM answered ${answer.code}`);
  const usesToll = (r: NonNullable<OsrmAnswer["routes"]>[number]) =>
    r.legs.some((leg) => leg.steps.some((s) => s.intersections?.some((i) => i.classes?.includes("toll"))));
  return { routes: answer.routes.length, onToll: answer.routes.filter(usesToll).length };
}

async function expectRefusal(label: string, from: RouteEndpoint, to: RouteEndpoint, code: string): Promise<void> {
  const e = await checkRoute({ origin: from, destination: to, options: { vehicle: "mobil", night: false } }, null).then(
    () => null,
    (err: unknown) => err,
  );
  if (e instanceof HttpError && e.code === code) ok(label, `${e.status} ${e.code}: ${e.message}`);
  else bad(label, e instanceof Error ? why(e) : "a route was found");
}

async function main(): Promise<void> {
  loadLocalEnv();
  const url = requireDatabaseUrl();
  const routing = process.env.ROUTING_URL?.trim();
  const bicycle = process.env.ROUTING_BICYCLE_URL?.trim();
  console.log(`Database ${describeDatabaseUrl(url)}`);
  if (!routing) {
    console.log("ROUTING_URL is not set. Start OSRM (npm run osrm:up), add ROUTING_URL=http://localhost:5000 to .env.local, and run this again.");
    process.exitCode = 1;
    return;
  }
  console.log(`OSRM car ${routing}${bicycle ? `, bicycle ${bicycle}` : " (no bicycle server: sepeda rides the car graph)"}`);

  const near = await osrm(`/nearest/v1/driving/${place("monas").lng},${place("monas").lat}?number=1`).catch((e: Error) => ({ code: e.message }) as OsrmAnswer);
  if (near.code === "Ok") ok("OSRM answers", `nearest road to Monas: ${near.waypoints?.[0]?.name || "(no name)"}, ${Math.round(near.waypoints?.[0]?.distance ?? 0)} m away`);
  else bad("OSRM answers", near.code);

  const timings: number[] = [];
  for (const [fromId, toId] of PAIRS) {
    const [from, to] = [place(fromId), place(toId)];
    for (const vehicle of VEHICLE_MODES as readonly VehicleMode[]) {
      const label = `${from.label} -> ${to.label}, ${vehicle}`;
      const started = performance.now();
      const res = await checkRoute({ origin: from, destination: to, options: { vehicle, night: false } }, null).catch((e: unknown) => e);
      timings.push(performance.now() - started);
      if (res instanceof Error) {
        bad(label, why(res));
        continue;
      }
      const found = routeProblems(res as RouteResult);
      if (found.length) bad(label, found.join("; "));
      else ok(label, `${(res as RouteResult).alternatives.length} route(s)`);
      for (const a of (res as RouteResult).alternatives) {
        const flags = [a.is_smoothest ? "paling mulus" : "", a.is_fastest ? "tercepat" : ""].filter(Boolean).join(", ");
        console.log(
          `         ${a.id} ${a.name}: ${formatDistance(a.distance_m)}, ${formatDuration(a.duration_s)}, skor ${a.score} (${a.label}), ${a.hazards.length} titik rusak${flags ? ` [${flags}]` : ""}`,
        );
      }
    }
  }
  timings.sort((a, b) => a - b);
  ok("Time per route check (OSRM + database)", `median ${Math.round(timings[timings.length >> 1]!)} ms, slowest ${Math.round(timings.at(-1)!)} ms`);

  // Motorcycles may not use toll roads: OSRM's own answer, step by step.
  let carOnToll = 0;
  for (const [fromId, toId] of PAIRS) {
    const [from, to] = [place(fromId), place(toId)];
    const car = await routesOnToll(from, to, false);
    const motor = await routesOnToll(from, to, true);
    carOnToll += car.onToll;
    if (motor.onToll) bad(`No toll road for motor: ${from.label} -> ${to.label}`, `${motor.onToll} of ${motor.routes} routes use one`);
    else ok(`No toll road for motor: ${from.label} -> ${to.label}`, `car: ${car.onToll} of ${car.routes} routes on a toll road; motor: 0 of ${motor.routes}`);
  }
  if (!carOnToll) console.log("  note No car route above uses a toll road, so the motor check proves little; try other points.");

  await expectRefusal(
    "Bandung is outside the Jakarta map",
    { lat: -6.9025, lng: 107.6188, label: "Gedung Sate" },
    { lat: -6.8915, lng: 107.6107, label: "Kampus ITB" },
    "outside_coverage",
  );
  // About 9 km past the Jakarta border and 30 km from Monas, so not too far to check.
  await expectRefusal("Depok is outside the Jakarta map", place("monas"), { lat: -6.4487, lng: 106.8025, label: "Stasiun Citayam" }, "outside_coverage");

  if (problems.length) {
    console.log(`\n${problems.length} check(s) failed.`);
    process.exitCode = 1;
  } else {
    console.log("\nAll route checks passed.");
  }
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
