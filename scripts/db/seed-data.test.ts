import { describe, expect, it } from "vitest";
import { PROVINCES, REGIONS } from "@/lib/mock/geo";
import { DEMO_REPORT_IDS, buildSeed } from "@/lib/mock/seed";
import { hashDeviceId } from "@/lib/server/device";
import { buildSeedRows, chunks } from "./seed-data";

const SALT = "test-salt-0123456789abcdef0123456789abcdef";
const mock = buildSeed();
const rows = buildSeedRows({ provinces: PROVINCES, regions: REGIONS, reports: mock }, (id) => hashDeviceId(id, SALT));

const countBy = <T>(items: T[], key: (item: T) => string) => {
  const m = new Map<string, number>();
  for (const item of items) m.set(key(item), (m.get(key(item)) ?? 0) + 1);
  return m;
};

describe("buildSeedRows", () => {
  it("keeps every province, region and report, including the demo reports", () => {
    expect(rows.provinces).toHaveLength(38);
    expect(rows.regions).toHaveLength(REGIONS.length);
    expect(rows.reports).toHaveLength(mock.length);
    const ids = new Set(rows.reports.map((r) => r.id));
    for (const id of DEMO_REPORT_IDS) expect(ids.has(id)).toBe(true);
    expect(ids.size).toBe(rows.reports.length);
  });

  it("only references known regions and provinces", () => {
    const regionIds = new Set(rows.regions.map((r) => r.id));
    const provinceIds = new Set(rows.provinces.map((p) => p.id));
    for (const r of rows.reports) expect(regionIds.has(r.regionId)).toBe(true);
    for (const r of rows.regions) expect(provinceIds.has(r.provinceId)).toBe(true);
  });

  it("creates one upvote row per seeded support, so the counter trigger reproduces the mock counts", () => {
    const perReport = countBy(rows.upvotes, (u) => u.reportId);
    for (const m of mock) expect(perReport.get(m.id) ?? 0).toBe(m.base_upvotes + m.upvoters.length);
    for (const r of rows.reports) expect(r.upvotes).toBe(0);
  });

  it("never stores a raw device id", () => {
    const hashes = [...rows.upvotes.map((u) => u.deviceHash), ...rows.fixConfirmations.map((c) => c.deviceHash)];
    for (const h of hashes) expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain("seed-device-");
  });

  it("keeps (report, device) pairs unique, as the primary key and unique constraint require", () => {
    expect(new Set(rows.upvotes.map((u) => `${u.reportId}|${u.deviceHash}`)).size).toBe(rows.upvotes.length);
    expect(new Set(rows.fixConfirmations.map((c) => `${c.reportId}|${c.deviceHash}`)).size).toBe(rows.fixConfirmations.length);
    expect(new Set(rows.fixConfirmations.map((c) => c.id)).size).toBe(rows.fixConfirmations.length);
  });

  it("maps fix confirmations one to one, with review state from needs_human_review", () => {
    const expected = mock.flatMap((m) => m.fix_confirmations.map((c) => ({ reportId: m.id, c })));
    expect(rows.fixConfirmations).toHaveLength(expected.length);
    rows.fixConfirmations.forEach((row, i) => {
      const { reportId, c } = expected[i]!;
      expect(row.reportId).toBe(reportId);
      expect(row.verdict).toBe(c.verdict);
      expect(row.photoVerdict).toBe(c.photo_verdict);
      expect(row.reviewStatus).toBe(c.needs_human_review ? "pending" : "none");
      expect(row.createdAt?.toISOString()).toBe(c.created_at);
    });
  });

  it("can store one photo per report because the seed's before photo always equals its photo", () => {
    for (const m of mock) expect(m.before_photo_url).toBe(m.photo_url);
  });
});

describe("chunks", () => {
  it("splits rows into batches without losing any", () => {
    const parts = [...chunks([1, 2, 3, 4, 5], 2)];
    expect(parts).toEqual([[1, 2], [3, 4], [5]]);
  });
});
