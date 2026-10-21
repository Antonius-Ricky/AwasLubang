import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  ageBucket,
  ageTier,
  daysBetween,
  describeOpen,
  describeRepaired,
  formatDayCount,
  needsTotalHint,
  reportDayCount,
  splitYears,
} from "./days";

const NOW = Date.parse("2026-10-21T05:00:00Z");
const ago = (days: number, extraMs = 0) => new Date(NOW - days * DAY_MS - extraMs).toISOString();

describe("daysBetween", () => {
  it("floors partial days", () => {
    expect(daysBetween(ago(0, 23 * 3_600_000), NOW)).toBe(0);
    expect(daysBetween(ago(1), NOW)).toBe(1);
    expect(daysBetween(ago(1, 1), NOW)).toBe(1);
  });
  it("never goes negative", () => {
    expect(daysBetween(NOW + DAY_MS, NOW)).toBe(0);
  });
  it("handles invalid input as 0", () => {
    expect(daysBetween("bukan-tanggal", NOW)).toBe(0);
  });
});

describe("ageTier boundaries", () => {
  it.each([
    [0, "fresh"],
    [29, "fresh"],
    [30, "aging"],
    [89, "aging"],
    [90, "old"],
    [179, "old"],
    [180, "critical"],
    [364, "critical"],
    [365, "critical"],
  ] as const)("%i days -> %s", (days, tier) => {
    expect(ageTier(days)).toBe(tier);
  });
});

describe("ageBucket boundaries", () => {
  it.each([
    [29, "lt30"],
    [30, "30_89"],
    [89, "30_89"],
    [90, "90_179"],
    [179, "90_179"],
    [180, "180_364"],
    [364, "180_364"],
    [365, "gte365"],
  ] as const)("%i days -> %s", (days, bucket) => {
    expect(ageBucket(days)).toBe(bucket);
  });
});

describe("formatDayCount", () => {
  it("uses days below a year", () => {
    expect(formatDayCount(143)).toBe("143 hari");
    expect(formatDayCount(364)).toBe("364 hari");
  });
  it("switches to years at 365", () => {
    expect(formatDayCount(365)).toBe("1 tahun");
    expect(formatDayCount(388)).toBe("1 tahun 23 hari");
    expect(formatDayCount(730)).toBe("2 tahun");
  });
  it("only needs a total hint from 365", () => {
    expect(needsTotalHint(364)).toBe(false);
    expect(needsTotalHint(365)).toBe(true);
  });
  it("splits years", () => {
    expect(splitYears(400)).toEqual({ years: 1, days: 35, total: 400 });
  });
});

describe("describe*", () => {
  it("open copy", () => {
    expect(describeOpen(143)).toBe("Dilaporkan 143 hari lalu, belum diperbaiki");
    expect(describeOpen(0)).toBe("Dilaporkan hari ini, belum diperbaiki");
  });
  it("repaired copy", () => {
    expect(describeRepaired(143)).toBe("Diperbaiki setelah 143 hari");
  });
});

describe("reportDayCount", () => {
  it("counts until now when open", () => {
    expect(reportDayCount({ reported_at: ago(90) }, NOW)).toBe(90);
  });
  it("stops at fixed_at when repaired", () => {
    expect(reportDayCount({ reported_at: ago(100), fixed_at: ago(57), status: "repaired" }, NOW)).toBe(43);
  });
  it("keeps counting when only claimed", () => {
    expect(reportDayCount({ reported_at: ago(100), fixed_at: ago(57), status: "repair_claimed" }, NOW)).toBe(100);
  });
});
