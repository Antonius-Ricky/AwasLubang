import { describe, expect, it } from "vitest";
import { allReports } from "@/lib/mock/store";
import { REGIONS } from "@/lib/mock/geo";
import type { Report } from "@/lib/types";
import { buildLeaderboard } from "./leaderboard";
import { computeNationalStats, computeStats } from "./stats";
import { TEST_NOW, daysAgo, shuffled, testRegion, testReport } from "./test-fixtures";

/** `open` open reports and `repaired` repaired ones in a region, all reported `days` ago. */
function reportsIn(regionId: string, open: number, repaired: number, days = 30): Report[] {
  return [
    ...Array.from({ length: open }, (_, i) => testReport(`${regionId}-open-${i}`, { region_id: regionId, reported_at: daysAgo(days) })),
    ...Array.from({ length: repaired }, (_, i) =>
      testReport(`${regionId}-fixed-${i}`, { region_id: regionId, status: "repaired", reported_at: daysAgo(days), fixed_at: daysAgo(1) }),
    ),
  ];
}

const regions = [
  testRegion("kota-a", "Kota A"),
  testRegion("kota-b", "Kota B"),
  testRegion("kota-c", "Kota C", "prov-c"),
  testRegion("kota-d", "Kota D"),
  testRegion("kota-e", "Kota E"),
];
const reports = [
  ...reportsIn("kota-a", 6, 0), // 6 open, 0% repaired
  ...reportsIn("kota-b", 2, 4), // 2 open, 66.7% repaired
  ...reportsIn("kota-c", 4, 2), // 4 open, 33.3% repaired
  ...reportsIn("kota-d", 3, 0), // 3 reports: below the minimum of 5
  ...reportsIn("kota-e", 1, 0), // 1 report: below the minimum
];
const names = (rows: { region: { name: string } }[]) => rows.map((r) => r.region.name);

describe("buildLeaderboard", () => {
  it("sorotan ranks the worst first, teladan the best first", () => {
    expect(names(buildLeaderboard(regions, reports, { metric: "open_count" }, TEST_NOW).ranked)).toEqual(["Kota A", "Kota C", "Kota B"]);
    expect(names(buildLeaderboard(regions, reports, { metric: "open_count", view: "teladan" }, TEST_NOW).ranked)).toEqual(["Kota B", "Kota C", "Kota A"]);
    expect(names(buildLeaderboard(regions, reports, { metric: "repair_rate" }, TEST_NOW).ranked)).toEqual(["Kota A", "Kota C", "Kota B"]);
  });

  it("numbers the ranks and lists regions under the minimum separately, most reports first", () => {
    const board = buildLeaderboard(regions, reports, { metric: "open_count" }, TEST_NOW);
    expect(board.ranked.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(names(board.insufficient)).toEqual(["Kota D", "Kota E"]);
    expect(board.insufficient.every((r) => r.rank === null)).toBe(true);
    expect(board).toMatchObject({ metric: "open_count", view: "sorotan", min_reports: 5 });
  });

  it("breaks ties by name, so the order never depends on the order regions come in", () => {
    const tied = [...regions, testRegion("kota-aa", "Kota AA"), testRegion("kota-ab", "Kota AB")];
    const more = [...reports, ...reportsIn("kota-ab", 6, 0), ...reportsIn("kota-aa", 6, 0)];
    const a = buildLeaderboard(tied, more, { metric: "avg_days_open", minReports: 1 }, TEST_NOW);
    const b = buildLeaderboard(shuffled(tied), shuffled(more), { metric: "avg_days_open", minReports: 1 }, TEST_NOW);
    expect(names(b.ranked)).toEqual(names(a.ranked));
    expect(names(a.ranked).slice(0, 3)).toEqual(["Kota A", "Kota AA", "Kota AB"]);
  });

  it("ranks on verified reports only: unchecked reports cannot move a region", () => {
    const unverified = Array.from({ length: 20 }, (_, i) =>
      testReport(`kota-b-fake-${i}`, { region_id: "kota-b", status: "pending_verification", verified_at: undefined }),
    );
    const board = buildLeaderboard(regions, [...reports, ...unverified], { metric: "open_count" }, TEST_NOW);
    expect(names(board.ranked)).toEqual(["Kota A", "Kota C", "Kota B"]);
    expect(board.ranked.find((r) => r.region.id === "kota-b")?.stats.total).toBe(6);
  });

  it("filters by province and by name", () => {
    expect(names(buildLeaderboard(regions, reports, { metric: "open_count", province: "prov-c" }, TEST_NOW).ranked)).toEqual(["Kota C"]);
    const found = buildLeaderboard(regions, reports, { metric: "open_count", search: " kota b " }, TEST_NOW);
    expect(names(found.ranked)).toEqual(["Kota B"]);
  });

  it("ranks the mock seed without gaps", () => {
    const board = buildLeaderboard(REGIONS, allReports("test-device"), { metric: "avg_days_open" });
    expect(board.ranked.map((r) => r.rank)).toEqual(board.ranked.map((_, i) => i + 1));
    expect(board.ranked.length + board.insufficient.length).toBe(REGIONS.length);
  });
});

describe("computeStats and the review queue", () => {
  it("leaves out reports the classifier flagged until staff looked at them", () => {
    const flagged = (id: string, status: Report["status"]) =>
      testReport(id, { region_id: "kota-a", status, needs_human_review: true, reported_at: daysAgo(30) });
    const counted = [...reportsIn("kota-a", 2, 1)];
    const waiting = [flagged("flag-1", "pending_verification"), flagged("flag-2", "pending_verification")];
    const looked = [flagged("flag-3", "verified"), flagged("flag-4", "in_repair")];
    const stats = computeStats("kota-a", [...counted, ...waiting, ...looked], TEST_NOW);
    expect(stats.total).toBe(counted.length + looked.length);
    expect(stats.open).toBe(2 + looked.length);
  });
});

describe("computeNationalStats", () => {
  it("is the region statistic over every report, with the region of the oldest open report", () => {
    const list = [...reports, testReport("oldest", { region_id: "kota-c", region_name: "Kota C", reported_at: daysAgo(400) })];
    const national = computeNationalStats(list, TEST_NOW);
    const { region_id: _r, change_30d: _c, trend: _t, oldest_open_report, ...rest } = computeStats("national", list, TEST_NOW);
    expect(national).toEqual({ ...rest, oldest_open_report: { ...oldest_open_report, region_name: "Kota C" } });
    expect(national.oldest_open_report?.id).toBe("oldest");
  });

  it("has no oldest report when nothing is open", () => {
    expect(computeNationalStats(reportsIn("kota-a", 0, 2), TEST_NOW).oldest_open_report).toBeNull();
  });
});
