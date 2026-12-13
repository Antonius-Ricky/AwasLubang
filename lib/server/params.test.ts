import { describe, expect, it } from "vitest";
import type { LeaderboardQuery, ReportFilters } from "@/lib/types";
import { toQuery } from "@/lib/api/client";
import { HttpError } from "./http";
import { isReportId, isSlug, parseLeaderboardQuery, parseNearby, parsePlaceQuery, parseReportFilters } from "./params";

// The server must read exactly what lib/api writes with toQuery().
const query = (params: Record<string, unknown>) => new URLSearchParams(toQuery(params));

function invalid(run: () => unknown): HttpError {
  try {
    run();
  } catch (e) {
    if (e instanceof HttpError) return e;
    throw e;
  }
  throw new Error("expected an HttpError");
}

describe("parseReportFilters", () => {
  it("reads back every filter the UI sends", () => {
    const filters: ReportFilters[] = [
      {},
      { openOnly: true, sort: "supports", limit: 5, regionId: "kota-surabaya" },
      { repairedOnly: true, sort: "recently_repaired", limit: 1 },
      { provinceId: "dki-jakarta" },
      {
        danger: ["high", "medium"],
        types: ["pothole", "alligator_crack"],
        status: ["repair_claimed", "disputed"],
        age: ["lt30", "gte365"],
        minUpvotes: 50,
        sort: "danger",
        bbox: [106.7, -6.4, 106.9, -6.1],
      },
    ];
    for (const f of filters) expect(parseReportFilters(query(f))).toEqual(f);
  });

  it("treats empty values as absent", () => {
    expect(parseReportFilters(new URLSearchParams("danger=&regionId=&sort="))).toEqual({});
  });

  it("refuses unknown values and malformed numbers with 400 invalid_query, naming the fields", () => {
    const e = invalid(() => parseReportFilters(new URLSearchParams("danger=extreme&limit=-1&bbox=1,2,3")));
    expect(e.status).toBe(400);
    expect(e.code).toBe("invalid_query");
    expect(e.message).toBe("Parameter tidak valid: danger, limit, bbox.");
    expect(invalid(() => parseReportFilters(new URLSearchParams("openOnly=yes"))).code).toBe("invalid_query");
    expect(invalid(() => parseReportFilters(new URLSearchParams("regionId=Kota%20Bandung"))).code).toBe("invalid_query");
  });
});

describe("parseNearby", () => {
  it("reads lat, lng, type and radius, with the duplicate radius as default", () => {
    expect(parseNearby(query({ lat: -6.2, lng: 106.8, type: "pothole", radius: 20 }))).toEqual({ lat: -6.2, lng: 106.8, type: "pothole", radius: 20 });
    expect(parseNearby(query({ lat: -6.2, lng: 106.8, type: "pothole" })).radius).toBe(20);
  });

  it("refuses a radius above the cap and coordinates out of range", () => {
    expect(invalid(() => parseNearby(query({ lat: -6.2, lng: 106.8, type: "pothole", radius: 5000 }))).message).toBe("Parameter tidak valid: radius.");
    expect(invalid(() => parseNearby(query({ lat: 91, lng: 106.8, type: "pothole" }))).message).toBe("Parameter tidak valid: lat.");
  });
});

describe("parseLeaderboardQuery", () => {
  it("reads back what getLeaderboard sends", () => {
    const q: LeaderboardQuery = { metric: "repair_rate", view: "teladan", province: "jawa-barat", minReports: 3, search: "bandung" };
    expect(parseLeaderboardQuery(query(q))).toEqual(q);
  });

  it("needs a metric", () => {
    expect(invalid(() => parseLeaderboardQuery(query({ view: "sorotan" }))).message).toBe("Parameter tidak valid: metric.");
  });
});

describe("path ids", () => {
  it("accepts report ids and slugs, refuses anything else", () => {
    expect(isReportId("AL-MJ2K3")).toBe(true);
    expect(isReportId("demo-lubang-tertua")).toBe(true);
    expect(isReportId("../etc")).toBe(false);
    expect(isSlug("kota-bandung")).toBe(true);
    expect(isSlug("Kota Bandung")).toBe(false);
  });
});

describe("parsePlaceQuery", () => {
  it("reads the search text and the point to search near, and treats an empty text as no search", () => {
    expect(parsePlaceQuery(query({ q: "stasiun gambir" }))).toEqual({ q: "stasiun gambir", near: null });
    expect(parsePlaceQuery(query({ q: "monas", lat: -6.2, lng: 106.8 }))).toEqual({ q: "monas", near: { lat: -6.2, lng: 106.8 } });
    expect(parsePlaceQuery(query({}))).toEqual({ near: null });
    expect(parsePlaceQuery(query({ q: "   " }))).toEqual({ near: null });
  });

  it("refuses a search text longer than 100 characters, and a point without both coordinates", () => {
    for (const params of [{ q: "a".repeat(101) }, { q: "monas", lat: -6.2 }, { q: "monas", lng: 106.8 }, { q: "monas", lat: -95, lng: 106.8 }]) {
      const e = invalid(() => parsePlaceQuery(query(params)));
      expect([e.status, e.code]).toEqual([400, "invalid_query"]);
    }
  });
});
