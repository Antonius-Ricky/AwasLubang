import { describe, expect, it } from "vitest";
import type { ReportFilters } from "@/lib/types";
import { allReports } from "@/lib/mock/store";
import { countsAsOpen } from "./repairStatus";
import { nearbyOpenReports, queryReportList } from "./reportQuery";
import { TEST_NOW, daysAgo, shuffled, testReport } from "./test-fixtures";

const ids = (list: { id: string }[]) => list.map((r) => r.id);

describe("queryReportList", () => {
  const reports = [
    testReport("open-old", { reported_at: daysAgo(200), upvotes: 3 }),
    testReport("claimed", { status: "repair_claimed", reported_at: daysAgo(90), upvotes: 9 }),
    testReport("disputed", { status: "disputed", reported_at: daysAgo(60), upvotes: 1 }),
    testReport("repaired-a", { status: "repaired", reported_at: daysAgo(50), fixed_at: daysAgo(5), upvotes: 4 }),
    testReport("repaired-b", { status: "repaired", reported_at: daysAgo(40), fixed_at: daysAgo(2), upvotes: 2 }),
    testReport("new", { reported_at: daysAgo(1), danger_level: "high", upvotes: 0 }),
  ];

  it("filters on the derived status before sorting and limiting; total counts every match", () => {
    const list = queryReportList(reports, { openOnly: true, sort: "supports", limit: 2 }, TEST_NOW);
    expect(ids(list.items)).toEqual(["claimed", "open-old"]);
    expect(list.total).toBe(4); // claimed and disputed still count as open
  });

  it("repairedOnly keeps only citizen-confirmed repairs, newest repair first", () => {
    const list = queryReportList(reports, { repairedOnly: true, sort: "recently_repaired" }, TEST_NOW);
    expect(ids(list.items)).toEqual(["repaired-b", "repaired-a"]);
  });

  it("recently_repaired puts reports without fixed_at last", () => {
    expect(ids(queryReportList(reports, { sort: "recently_repaired" }, TEST_NOW).items).slice(0, 2)).toEqual(["repaired-b", "repaired-a"]);
  });

  it("danger sorts by level, then by supports", () => {
    const list = queryReportList(
      [testReport("low", { danger_level: "low", upvotes: 50 }), testReport("med-1", { upvotes: 1 }), testReport("med-9", { upvotes: 9 }), testReport("high", { danger_level: "high" })],
      { sort: "danger" },
      TEST_NOW,
    );
    expect(ids(list.items)).toEqual(["high", "med-9", "med-1", "low"]);
  });

  it("newest is the default sort; oldest_open is the reverse", () => {
    expect(ids(queryReportList(reports, {}, TEST_NOW).items)[0]).toBe("new");
    expect(ids(queryReportList(reports, { sort: "oldest_open" }, TEST_NOW).items)[0]).toBe("open-old");
  });

  it("gives the same order whatever order the reports come in (ties included)", () => {
    const tied = [...reports, testReport("tie-1", { upvotes: 3 }), testReport("tie-2", { upvotes: 3 }), testReport("tie-0", { upvotes: 3 })];
    for (const sort of ["newest", "oldest_open", "supports", "danger", "recently_repaired"] as const) {
      const a = queryReportList(tied, { sort }, TEST_NOW);
      const b = queryReportList(shuffled(tied), { sort }, TEST_NOW);
      expect(ids(b.items), sort).toEqual(ids(a.items));
    }
  });

  it("filters by age bucket against the given now, and by bbox [west, south, east, north] with edges included", () => {
    expect(ids(queryReportList(reports, { age: ["180_364"] }, TEST_NOW).items)).toEqual(["open-old"]);
    const edge = testReport("edge", { lng: 107, lat: -6 });
    const outside = testReport("outside", { lng: 107.0001, lat: -6 });
    expect(ids(queryReportList([edge, outside], { bbox: [106, -7, 107, -6] }, TEST_NOW).items)).toEqual(["edge"]);
  });

  it("filters by region, province, danger, type and minimum supports", () => {
    const list = [
      testReport("a", { region_id: "kota-b", province_id: "prov-b", damage_type: "alligator_crack", upvotes: 10 }),
      testReport("b", { region_id: "kota-b", province_id: "prov-b", upvotes: 1 }),
      testReport("c", { danger_level: "high", upvotes: 10 }),
    ];
    expect(ids(queryReportList(list, { provinceId: "prov-b", minUpvotes: 5 }, TEST_NOW).items)).toEqual(["a"]);
    expect(ids(queryReportList(list, { regionId: "kota-b", types: ["pothole"] }, TEST_NOW).items)).toEqual(["b"]);
    expect(ids(queryReportList(list, { danger: ["high"] }, TEST_NOW).items)).toEqual(["c"]);
  });

  it("holds its rules on the mock seed for the queries the UI makes", () => {
    const seed = allReports("test-device");
    const queries: ReportFilters[] = [
      { openOnly: true, sort: "supports", limit: 5 },
      { repairedOnly: true, sort: "recently_repaired", limit: 1 },
      { regionId: "kota-surabaya", openOnly: true, sort: "oldest_open", limit: 4 },
      { provinceId: "dki-jakarta" },
      { sort: "danger", minUpvotes: 50 },
    ];
    for (const q of queries) {
      const { items, total } = queryReportList(seed, q);
      const all = queryReportList(seed, { ...q, limit: undefined }).items;
      expect(items).toEqual(all.slice(0, q.limit ?? all.length));
      expect(total).toBe(all.length);
      if (q.openOnly) expect(all.every((r) => countsAsOpen(r.status))).toBe(true);
      if (q.repairedOnly) expect(all.every((r) => r.status === "repaired")).toBe(true);
      if (q.provinceId) expect(all.every((r) => r.province_id === q.provinceId)).toBe(true);
    }
  });
});

describe("nearbyOpenReports", () => {
  // 0.00009 degrees of latitude is about 10 m.
  const at = (id: string, metres: number, o = {}) => testReport(id, { lat: -6.2 + (metres / 10) * 0.00009, lng: 106.8, ...o });

  it("returns open reports of the same type within the radius, nearest first", () => {
    const list = [
      at("far", 25),
      at("near-18", 18),
      at("near-5", 5),
      at("other-type", 3, { damage_type: "longitudinal_crack" }),
      at("repaired", 2, { status: "repaired" }),
      at("claimed", 12, { status: "repair_claimed" }),
    ];
    expect(ids(nearbyOpenReports(list, -6.2, 106.8, "pothole", 20))).toEqual(["near-5", "claimed", "near-18"]);
  });

  it("uses the duplicate radius (20 m) by default", () => {
    expect(ids(nearbyOpenReports([at("in", 19), at("out", 21)], -6.2, 106.8, "pothole"))).toEqual(["in"]);
  });
});
