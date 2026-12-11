import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockRouteLines } from "@/lib/mock/routeGeometry";
import { HttpError } from "./http";
import { BICYCLE_KMH, findRoutes, routeName } from "./routing";

const monas = { lat: -6.1754, lng: 106.8272 };
const blokM = { lat: -6.2443, lng: 106.7982 };
const COORDS = "106.827200,-6.175400;106.798200,-6.244300";
const QUERY = "alternatives=3&overview=full&geometries=geojson&steps=true&radiuses=1000;1000";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const osrmRoute = (summary: string, distance: number, duration: number) => ({
  distance,
  duration,
  weight: duration,
  geometry: { type: "LineString", coordinates: [[106.8272, -6.1754], [106.8231, -6.1951], [106.7982, -6.2443]] },
  legs: [{ summary, distance, duration, steps: [] }],
});

async function refusal(promise: Promise<unknown>) {
  const e = await promise.then(
    () => null,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(HttpError);
  return { status: (e as HttpError).status, code: (e as HttpError).code };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("routeName", () => {
  it("names a route after OSRM's two main roads, with Jalan shortened", () => {
    expect(routeName("Jalan Jenderal Sudirman, Jalan M.H. Thamrin", 0)).toBe("Via Jl. Jenderal Sudirman dan Jl. M.H. Thamrin");
    expect(routeName("Jalan Tol Dalam Kota", 0)).toBe("Via Jl. Tol Dalam Kota");
    expect(routeName("Jl. Ahmad Yani, Jalanan Baru", 0)).toBe("Via Jl. Ahmad Yani dan Jalanan Baru");
    expect(routeName("", 1)).toBe("Rute 2");
    expect(routeName(undefined, 0)).toBe("Rute 1");
  });
});

describe("findRoutes without a routing engine", () => {
  beforeEach(() => {
    vi.stubEnv("ROUTING_URL", "");
    vi.stubEnv("ROUTING_BICYCLE_URL", "");
  });

  it("uses the mock route lines in development, as mock mode does", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    expect(await findRoutes(monas, blokM, "mobil")).toEqual(mockRouteLines(monas, blokM, "mobil"));
  });

  it("refuses in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await refusal(findRoutes(monas, blokM, "motor"))).toEqual({ status: 503, code: "routing_unavailable" });
  });
});

describe("findRoutes with OSRM", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const answer = (body: unknown, status = 200) => fetchMock.mockResolvedValue(json(body, status));
  const requested = () => fetchMock.mock.calls[0]![0] as string;

  beforeEach(() => {
    vi.stubEnv("ROUTING_URL", "http://osrm-car.local:5000/");
    vi.stubEnv("ROUTING_BICYCLE_URL", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("asks the car graph for mobil, and keeps toll roads", async () => {
    answer({ code: "Ok", routes: [osrmRoute("Jalan Medan Merdeka Barat, Jalan Jenderal Sudirman", 9876.4, 1080.6)] });
    const [route] = await findRoutes(monas, blokM, "mobil");
    expect(requested()).toBe(`http://osrm-car.local:5000/route/v1/driving/${COORDS}?${QUERY}`);
    expect(route).toEqual({
      id: "r0",
      name: "Via Jl. Medan Merdeka Barat dan Jl. Jenderal Sudirman",
      coordinates: [[106.8272, -6.1754], [106.8231, -6.1951], [106.7982, -6.2443]],
      distance_m: 9876,
      duration_s: 1081,
    });
  });

  it("keeps motorcycles off toll roads", async () => {
    answer({ code: "Ok", routes: [osrmRoute("Jalan A", 1000, 100)] });
    await findRoutes(monas, blokM, "motor");
    expect(requested()).toBe(`http://osrm-car.local:5000/route/v1/driving/${COORDS}?${QUERY}&exclude=toll`);
  });

  it("asks the bicycle graph for sepeda when there is one", async () => {
    vi.stubEnv("ROUTING_BICYCLE_URL", "http://osrm-bicycle.local:5001");
    answer({ code: "Ok", routes: [osrmRoute("Jalan A", 1000, 250)] });
    const [route] = await findRoutes(monas, blokM, "sepeda");
    expect(requested()).toBe(`http://osrm-bicycle.local:5001/route/v1/cycling/${COORDS}?${QUERY}`);
    expect(route!.duration_s).toBe(250);
  });

  it("without a bicycle graph, sepeda rides the car graph off toll roads, timed at a cycling speed", async () => {
    answer({ code: "Ok", routes: [osrmRoute("Jalan A", 6000, 500)] });
    const [route] = await findRoutes(monas, blokM, "sepeda");
    expect(requested()).toBe(`http://osrm-car.local:5000/route/v1/driving/${COORDS}?${QUERY}&exclude=toll`);
    expect(route!.duration_s).toBe(Math.round((6 / BICYCLE_KMH) * 3600));
  });

  it("returns at most three routes, numbering names that would read the same", async () => {
    answer({
      code: "Ok",
      routes: [osrmRoute("Jalan A, Jalan B", 1000, 100), osrmRoute("", 1100, 110), osrmRoute("Jalan A, Jalan B", 1200, 120), osrmRoute("Jalan C", 1300, 130)],
    });
    const routes = await findRoutes(monas, blokM, "mobil");
    expect(routes.map((r) => [r.id, r.name])).toEqual([
      ["r0", "Via Jl. A dan Jl. B (rute 1)"],
      ["r1", "Rute 2"],
      ["r2", "Via Jl. A dan Jl. B (rute 3)"],
    ]);
  });

  it("explains points outside the map and points with no road between them", async () => {
    answer({ code: "NoSegment", message: "Could not find a matching segment for any coordinate." }, 400);
    expect(await refusal(findRoutes(monas, blokM, "mobil"))).toEqual({ status: 422, code: "outside_coverage" });
    answer({ code: "NoRoute", message: "Impossible route between points" }, 400);
    expect(await refusal(findRoutes(monas, blokM, "mobil"))).toEqual({ status: 422, code: "no_route" });
    answer({ code: "Ok", routes: [] });
    expect(await refusal(findRoutes(monas, blokM, "mobil"))).toEqual({ status: 422, code: "no_route" });
  });

  it("answers 502 when OSRM refuses the request or answers something unexpected", async () => {
    answer({ code: "InvalidValue", message: "Exclude flag combination is not supported." }, 400);
    expect(await refusal(findRoutes(monas, blokM, "motor"))).toEqual({ status: 502, code: "routing_failed" });
    fetchMock.mockResolvedValue(new Response("<html>Bad Gateway</html>", { status: 502 }));
    expect(await refusal(findRoutes(monas, blokM, "mobil"))).toEqual({ status: 502, code: "invalid_response" });
    answer({ code: "Ok", routes: [{ distance: 10, duration: 1, geometry: { coordinates: [[106.8, -6.2]] } }] });
    expect(await refusal(findRoutes(monas, blokM, "mobil"))).toEqual({ status: 502, code: "invalid_response" });
  });

  it("answers 503 when OSRM cannot be reached and 504 when it is too slow", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(await refusal(findRoutes(monas, blokM, "mobil"))).toEqual({ status: 503, code: "routing_unreachable" });
    fetchMock.mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));
    expect(await refusal(findRoutes(monas, blokM, "mobil"))).toEqual({ status: 504, code: "timeout" });
  });
});
