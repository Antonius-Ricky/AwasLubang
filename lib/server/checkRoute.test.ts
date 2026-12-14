import { afterEach, describe, expect, it, vi } from "vitest";
import type { RouteOptions } from "@/lib/types";
import { scoreRoutes, type RouteLine } from "@/lib/domain/routeCheck";
import { testReport } from "@/lib/domain/test-fixtures";
import { checkRoute, routeCheckBody } from "./checkRoute";
import { HttpError } from "./http";
import { allReports } from "./reports";
import { findRoutes } from "./routing";

vi.mock("./reports", () => ({ allReports: vi.fn() }));
vi.mock("./routing", () => ({ findRoutes: vi.fn() }));

const origin = { lat: -6.1754, lng: 106.8272, label: "Monas" };
const destination = { lat: -6.2443, lng: 106.7982, label: "Blok M" };
const options: RouteOptions = { vehicle: "motor", night: true };

const line: RouteLine = {
  id: "r0",
  name: "Via Jl. Jenderal Sudirman",
  coordinates: [
    [106.8272, -6.1754],
    [106.8231, -6.1951],
    [106.7982, -6.2443],
  ],
  distance_m: 9876,
  duration_s: 1080,
};

async function refusal(promise: Promise<unknown>) {
  const e = await promise.then(
    () => null,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(HttpError);
  return { status: (e as HttpError).status, code: (e as HttpError).code };
}

afterEach(() => vi.clearAllMocks());

describe("routeCheckBody", () => {
  it("reads what lib/api/route.ts sends, with the labels trimmed", () => {
    const body = { origin: { ...origin, label: "  Monas " }, destination, options };
    expect(routeCheckBody.parse(body)).toEqual({ origin, destination, options });
  });

  it("refuses bad points, labels and options", () => {
    const bad = [
      { origin: { ...origin, lat: -91 }, destination, options },
      { origin: { ...origin, label: " " }, destination, options },
      { origin: { ...origin, label: "x".repeat(201) }, destination, options },
      { origin, destination, options: { vehicle: "truk", night: false } },
      { origin, destination, options: { vehicle: "motor" } },
      { origin, options },
    ];
    for (const body of bad) expect(routeCheckBody.safeParse(body).success).toBe(false);
  });
});

describe("checkRoute", () => {
  it("scores the engine's lines against the reports around them, for this viewer", async () => {
    const reports = [testReport("on-route", { lat: -6.1951, lng: 106.8231, danger_level: "high" }), testReport("repaired", { status: "repaired" })];
    vi.mocked(findRoutes).mockResolvedValue([line]);
    vi.mocked(allReports).mockResolvedValue(reports);

    const result = await checkRoute({ origin, destination, options }, "viewer-hash");
    expect(findRoutes).toHaveBeenCalledWith(origin, destination, "motor");
    expect(vi.mocked(allReports).mock.calls[0]![0]).toBe("viewer-hash");
    expect(result).toEqual({ origin, destination, options, alternatives: scoreRoutes([line], reports, options) });
    expect(result.alternatives[0]!.hazards.map((h) => h.report.id)).toEqual(["on-route"]);
  });

  it("refuses a point outside Jakarta before asking the engine", async () => {
    const depok = { lat: -6.4487, lng: 106.8025, label: "Stasiun Citayam" };
    expect(await refusal(checkRoute({ origin, destination: depok, options }, null))).toEqual({ status: 422, code: "outside_coverage" });
    expect(await refusal(checkRoute({ origin: depok, destination, options }, null))).toEqual({ status: 422, code: "outside_coverage" });
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it("refuses points too close or too far apart before asking the engine", async () => {
    const near = { ...origin, lat: origin.lat + 0.001, label: "Dekat" };
    expect(await refusal(checkRoute({ origin, destination: near, options }, null))).toEqual({ status: 422, code: "too_close" });
    const bandung = { lat: -6.9025, lng: 107.6188, label: "Gedung Sate" };
    expect(await refusal(checkRoute({ origin, destination: bandung, options }, null))).toEqual({ status: 422, code: "too_far" });
    expect(findRoutes).not.toHaveBeenCalled();
  });
});
