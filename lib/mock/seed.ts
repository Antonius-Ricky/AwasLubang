import { along, length, lineString, destination, point } from "@turf/turf";
import type {
  BaseLifecycleStatus,
  CitizenVerdict,
  DamageType,
  Detection,
  DurationEstimate,
  FixConfirmation,
  LanePosition,
  RepairVerdict,
  Report,
  RoadAuthority,
} from "@/lib/types";
import { deriveSeverityAndDanger } from "@/lib/domain/classification";
import { DAY_MS } from "@/lib/utils/days";
import { REGIONS, REGION_SEEDS, ROAD_NAMES } from "./geo";
import { mulberry32, pick, weighted, type Rand } from "./prng";
import { generateRouteVariants } from "./routeGeometry";

/**
 * Mock storage shape. `status`, `fixed_at`, `after_photo_url`, `upvotes` and
 * `upvoted_by_me` are derived on read (see store.ts), so the seed can never
 * contain an inconsistent state.
 */
export type MockReport = Omit<
  Report,
  | "status"
  | "upvotes"
  | "upvoted_by_me"
  | "fixed_at"
  | "disputed_at"
  | "after_photo_url"
  | "claim_stale"
  | "region_name"
  | "province_id"
  | "repair_progress"
  | "confirmed_by_me"
> & {
  base_status: BaseLifecycleStatus;
  /** Supports from "other" people (seed); real supports from this browser live in `upvoters`. */
  base_upvotes: number;
  upvoters: string[];
  /** The device that filed it (reports made in this browser; seed reports have none). */
  reported_by?: string;
};

/** Seed anchor: start of the current UTC day, so server and client agree on ages. */
export const SEED_NOW = (() => {
  const d = new Date();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 5); // 12:00 WIB
})();

const iso = (ms: number) => new Date(Math.min(ms, SEED_NOW)).toISOString();
const daysAgo = (days: number, rand?: Rand) => SEED_NOW - days * DAY_MS - (rand ? Math.floor(rand() * 8) * 3_600_000 : 0);

const PHOTOS: Record<DamageType, string[]> = {
  pothole: ["/mock/pothole-1.svg", "/mock/pothole-2.svg", "/mock/pothole-3.svg"],
  longitudinal_crack: ["/mock/crack-long.svg"],
  transverse_crack: ["/mock/crack-trans.svg"],
  alligator_crack: ["/mock/crack-alligator.svg"],
};
const AFTER_PHOTOS = ["/mock/patched-1.svg", "/mock/patched-2.svg", "/mock/patched-3.svg"];

const DESCRIPTIONS = [
  "Kalau hujan jadi kolam, tidak kelihatan dalamnya.",
  "Sudah pernah ditambal, lepas lagi dua minggu kemudian.",
  "Motor sering banting setir mendadak di sini.",
  "Pas di tikungan, baru kelihatan saat sudah dekat.",
  "Lubang makin lebar tiap musim hujan.",
  "Ada yang pasang ranting sebagai tanda. Inisiatif warga.",
];

let mockDeviceCounter = 0;
const mockDevice = () => `seed-device-${++mockDeviceCounter}`;

function makeDetections(rand: Rand, type: DamageType): Detection[] {
  const conf = () => +(0.62 + rand() * 0.35).toFixed(2);
  const box = (minA: number, maxA: number): [number, number, number, number] => {
    const a = minA + rand() * (maxA - minA);
    const w = Math.min(0.9, Math.sqrt(a) * (0.9 + rand() * 0.6));
    const h = Math.min(0.9, a / w);
    return [+(rand() * (1 - w)).toFixed(2), +(rand() * (1 - h)).toFixed(2), +w.toFixed(2), +h.toFixed(2)];
  };
  if (type === "pothole") {
    const two = rand() < 0.12;
    const first: Detection = { type, confidence: conf(), bbox: box(0.02, 0.14) };
    return two ? [first, { type, confidence: conf(), bbox: box(0.02, 0.06) }] : [first];
  }
  if (type === "alligator_crack") return [{ type, confidence: conf(), bbox: box(0.08, 0.3) }];
  return [{ type, confidence: conf(), bbox: box(0.02, 0.1) }];
}

function durationFor(rand: Rand, ageDays: number): DurationEstimate | null {
  if (rand() < 0.2) return null;
  // What citizens say about how long the damage existed BEFORE reporting.
  return weighted<DurationEstimate>(rand, [
    ["lt_1w", 2],
    ["1_4w", 3],
    ["1_6m", 4],
    ["gt_6m", ageDays > 30 ? 2 : 1],
    ["gt_1y", 1],
  ]);
}

function confirmation(
  rand: Rand,
  at: number,
  verdict: CitizenVerdict,
  opts: { review?: boolean; photoVerdict?: RepairVerdict } = {},
): FixConfirmation {
  const photo_verdict: RepairVerdict = opts.photoVerdict ?? (opts.review ? "unclear" : verdict);
  return {
    id: `fc-${Math.floor(rand() * 1e9).toString(36)}`,
    deviceId: mockDevice(),
    photo_url: verdict === "repaired" ? pick(rand, AFTER_PHOTOS) : pick(rand, PHOTOS.pothole),
    verdict,
    photo_verdict,
    needs_human_review: opts.review ?? photo_verdict !== verdict,
    created_at: iso(at),
  };
}

type Outcome = "open" | "repaired" | "claimed" | "disputed";

type MakeArgs = {
  id: string;
  lat: number;
  lng: number;
  regionId: string;
  provinceId: string;
  repairShare: number;
};

function makeReport(rand: Rand, a: MakeArgs): MockReport {
  const ageDays = weighted(rand, [
    [1 + Math.floor(rand() * 29), 30],
    [30 + Math.floor(rand() * 60), 25],
    [90 + Math.floor(rand() * 90), 20],
    [180 + Math.floor(rand() * 185), 15],
    [365 + Math.floor(rand() * 120), 10],
  ] as const);
  const reportedMs = daysAgo(ageDays, rand);

  const type = weighted<DamageType>(rand, [
    ["pothole", 55],
    ["longitudinal_crack", 15],
    ["transverse_crack", 12],
    ["alligator_crack", 18],
  ]);
  const detections = makeDetections(rand, type);
  const causes_accidents = rand() < (type === "pothole" ? 0.16 : 0.04);
  const is_lit = rand() < 0.62;
  const { severity, danger_level } = deriveSeverityAndDanger(detections, { causesAccidents: causes_accidents, isUnlit: !is_lit });

  // Long-tailed supports: most 0-20, a few 100-500.
  const tail = rand();
  const base_upvotes =
    tail > 0.96 ? 100 + Math.floor(rand() * 400) : tail > 0.85 ? 20 + Math.floor(rand() * 60) : Math.floor(rand() * rand() * 21);

  // Outcome mix (overall ~15% repaired, ~5% claimed, ~3% disputed), tuned per region.
  let outcome: Outcome = weighted<Outcome>(rand, [
    ["repaired", a.repairShare * 0.8],
    ["claimed", 0.05],
    ["disputed", 0.03],
    ["open", Math.max(0.1, 0.92 - a.repairShare)],
  ]);
  if (outcome !== "open" && ageDays < 20) outcome = "open";

  let base_status: BaseLifecycleStatus =
    ageDays < 4 || rand() < 0.12 ? "pending_verification" : rand() < 0.14 ? "in_repair" : "verified";
  if (outcome !== "open" && base_status === "pending_verification") base_status = "verified";

  const verified_at = base_status !== "pending_verification" ? iso(reportedMs + (1 + Math.floor(rand() * 3)) * DAY_MS) : undefined;
  const repair_started_at =
    base_status === "in_repair" ? iso(reportedMs + Math.floor(ageDays * (0.4 + rand() * 0.5)) * DAY_MS) : undefined;

  let official_fix_claimed_at: string | undefined;
  let repair_verified_at: string | undefined;
  const fix_confirmations: FixConfirmation[] = [];

  if (outcome === "repaired") {
    // ~40% repaired within the last month, so regions that repair show a falling 30-day trend.
    const recent = rand() < 0.4 && ageDays > 35;
    const repairDay = recent ? ageDays - (8 + Math.floor(rand() * 22)) : Math.max(5, Math.floor(ageDays * (0.2 + rand() * 0.7)));
    const repairMs = reportedMs + repairDay * DAY_MS;
    if (rand() < 0.6) official_fix_claimed_at = iso(repairMs);
    const c1 = repairMs + (1 + Math.floor(rand() * 4)) * DAY_MS;
    const c2 = c1 + (1 + Math.floor(rand() * 5)) * DAY_MS;
    fix_confirmations.push(confirmation(rand, Math.min(c1, SEED_NOW - DAY_MS), "repaired"));
    fix_confirmations.push(confirmation(rand, Math.min(c2, SEED_NOW), "repaired"));
    if (rand() < 0.15) fix_confirmations.push(confirmation(rand, Math.min(c2, SEED_NOW), "repaired", { review: true }));
    // Without an agency claim a moderator approves the repair (repairStatus.ts), a day after the 2nd
    // confirmation; repairs confirmed in the last week still wait. No rand() here, so the rest of the seed stays put.
    if (!official_fix_claimed_at && c2 + 7 * DAY_MS <= SEED_NOW) repair_verified_at = iso(c2 + DAY_MS);
  } else if (outcome === "claimed") {
    const claimAgo = Math.min(ageDays - 5, 2 + Math.floor(rand() * 40));
    const claimMs = daysAgo(claimAgo);
    official_fix_claimed_at = iso(claimMs);
    const r = rand();
    if (r < 0.3) fix_confirmations.push(confirmation(rand, claimMs + DAY_MS, "repaired"));
    else if (r < 0.5) fix_confirmations.push(confirmation(rand, claimMs + DAY_MS, "still_damaged"));
    if (rand() < 0.2) fix_confirmations.push(confirmation(rand, claimMs + 2 * DAY_MS, "repaired", { review: true }));
  } else if (outcome === "disputed") {
    const claimAgo = Math.min(ageDays - 5, 10 + Math.floor(rand() * 50));
    const claimMs = daysAgo(claimAgo);
    official_fix_claimed_at = iso(claimMs);
    fix_confirmations.push(confirmation(rand, claimMs + 2 * DAY_MS, "still_damaged"));
    fix_confirmations.push(confirmation(rand, claimMs + 4 * DAY_MS, "still_damaged"));
  }

  const lane_position = weighted<LanePosition>(rand, [
    ["left", 4],
    ["center", 2],
    ["right", 3],
    ["full_width", 1],
  ]);
  const road_authority = weighted<RoadAuthority>(rand, [
    ["national", 2],
    ["provincial", 2],
    ["regency_city", 5],
    ["unknown", 2],
  ]);
  const photo = pick(rand, PHOTOS[type]);

  return {
    id: a.id,
    lat: +a.lat.toFixed(6),
    lng: +a.lng.toFixed(6),
    photo_url: photo,
    before_photo_url: photo,
    damage_type: type,
    severity,
    danger_level,
    base_status,
    reported_at: iso(reportedMs),
    verified_at,
    repair_started_at,
    official_fix_claimed_at,
    repair_verified_at,
    base_upvotes,
    upvoters: [],
    fix_confirmations,
    duration_estimate: durationFor(rand, ageDays),
    causes_accidents,
    is_lit,
    lane_position,
    road_authority,
    region_id: a.regionId,
    road_name: pick(rand, ROAD_NAMES[a.provinceId] ?? ["Jalan tanpa nama"]),
    description: rand() < 0.3 ? pick(rand, DESCRIPTIONS) : undefined,
    needs_human_review: rand() < 0.04,
  };
}

function nearestRegion(lat: number, lng: number, provinceIds: string[]) {
  let best = REGION_SEEDS[0]!;
  let bestD = Infinity;
  for (const r of REGION_SEEDS) {
    if (!provinceIds.includes(r.province)) continue;
    const d = (r.lat - lat) ** 2 + ((r.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best;
}

/* ------------------------------------------------------------------
   Showcase reports: one per UI branch, fixed ids for testers.
------------------------------------------------------------------- */
function demoReports(rand: Rand): MockReport[] {
  const base = (id: string, lat: number, lng: number, regionId = "kota-bandung", provinceId = "jawa-barat") =>
    makeReport(rand, { id, lat, lng, regionId, provinceId, repairShare: 0 });

  const at = (days: number) => iso(daysAgo(days));
  const conf = (days: number, verdict: CitizenVerdict, review = false) => ({
    ...confirmation(rand, daysAgo(days), verdict, { review }),
  });

  const list: MockReport[] = [];

  // Oldest, most supported, high danger, unlit, still open.
  const tua = base("demo-lubang-tertua", -6.90806, 107.61049);
  Object.assign(tua, {
    damage_type: "pothole", severity: "severe", danger_level: "high", base_status: "verified",
    reported_at: at(438), verified_at: at(436), base_upvotes: 412, is_lit: false, causes_accidents: true,
    photo_url: "/mock/pothole-3.svg", before_photo_url: "/mock/pothole-3.svg", fix_confirmations: [],
    official_fix_claimed_at: undefined, road_name: "Jl. Soekarno-Hatta", duration_estimate: "gt_1y",
    description: "Sudah ulang tahun. Belum ada kue, belum ada aspal.",
  } satisfies Partial<MockReport>);
  list.push(tua);

  // Claim with zero confirmations, older than 14 days (stale).
  const basi = base("demo-klaim-basi", -6.91466, 107.6082);
  Object.assign(basi, {
    road_name: "Jl. Asia Afrika",
    damage_type: "pothole", severity: "moderate", danger_level: "medium", base_status: "in_repair",
    reported_at: at(120), verified_at: at(118), repair_started_at: at(60), official_fix_claimed_at: at(21),
    fix_confirmations: [], base_upvotes: 37, photo_url: "/mock/pothole-1.svg", before_photo_url: "/mock/pothole-1.svg",
  } satisfies Partial<MockReport>);
  list.push(basi);

  // Claim with 1 of 2 repair confirmations.
  const satu = base("demo-klaim-1-konfirmasi", -6.89662, 107.61523);
  Object.assign(satu, {
    road_name: "Jl. Diponegoro",
    damage_type: "pothole", severity: "moderate", danger_level: "medium", base_status: "verified",
    reported_at: at(75), verified_at: at(73), official_fix_claimed_at: at(6), fix_confirmations: [conf(4, "repaired")],
    base_upvotes: 18, photo_url: "/mock/pothole-2.svg", before_photo_url: "/mock/pothole-2.svg",
  } satisfies Partial<MockReport>);
  list.push(satu);

  // Claim with 1 "still damaged" report (one more and it is disputed).
  const ragu = base("demo-klaim-dibantah-1", -6.92011, 107.6106);
  Object.assign(ragu, {
    road_name: "Jl. Braga",
    damage_type: "alligator_crack", severity: "moderate", danger_level: "medium", base_status: "verified",
    reported_at: at(200), verified_at: at(198), official_fix_claimed_at: at(9), fix_confirmations: [conf(7, "still_damaged")],
    base_upvotes: 54, photo_url: "/mock/crack-alligator.svg", before_photo_url: "/mock/crack-alligator.svg",
  } satisfies Partial<MockReport>);
  list.push(ragu);

  // Disputed: 2 citizens say still damaged after the claim.
  const sengketa = base("demo-disengketakan", -6.1781, 106.8251, "kota-jakarta-pusat", "dki-jakarta");
  Object.assign(sengketa, {
    damage_type: "pothole", severity: "severe", danger_level: "high", base_status: "verified",
    reported_at: at(160), verified_at: at(158), official_fix_claimed_at: at(30),
    fix_confirmations: [conf(27, "still_damaged"), conf(25, "still_damaged")], base_upvotes: 233,
    photo_url: "/mock/pothole-1.svg", before_photo_url: "/mock/pothole-1.svg", road_name: "Jl. Medan Merdeka Barat",
  } satisfies Partial<MockReport>);
  list.push(sengketa);

  // Repaired with before/after (claimed first, then 2 confirmations).
  const beres = base("demo-diperbaiki", -6.19412, 106.82378, "kota-jakarta-pusat", "dki-jakarta");
  Object.assign(beres, {
    damage_type: "pothole", severity: "severe", danger_level: "high", base_status: "in_repair",
    reported_at: at(150), verified_at: at(148), repair_started_at: at(20), official_fix_claimed_at: at(10),
    fix_confirmations: [conf(8, "repaired"), conf(7, "repaired")], base_upvotes: 141,
    photo_url: "/mock/pothole-1.svg", before_photo_url: "/mock/pothole-1.svg", road_name: "Jl. M.H. Thamrin",
  } satisfies Partial<MockReport>);
  list.push(beres);

  // Claim with a confirmation stuck in human review (unclear photo).
  const tinjau = base("demo-menunggu-tinjauan", -6.91201, 107.6147);
  Object.assign(tinjau, {
    road_name: "Jl. Lengkong Besar",
    damage_type: "transverse_crack", severity: "minor", danger_level: "low", base_status: "verified",
    reported_at: at(95), verified_at: at(93), official_fix_claimed_at: at(5), fix_confirmations: [conf(3, "repaired", true)],
    base_upvotes: 6, photo_url: "/mock/crack-trans.svg", before_photo_url: "/mock/crack-trans.svg",
  } satisfies Partial<MockReport>);
  list.push(tinjau);

  // Brand-new report waiting for verification, flagged for human review.
  const baru = base("demo-baru-dilaporkan", -6.91745, 107.60391);
  Object.assign(baru, {
    road_name: "Jl. Kebon Jati",
    damage_type: "pothole", severity: "moderate", danger_level: "medium", base_status: "pending_verification",
    reported_at: at(1), verified_at: undefined, official_fix_claimed_at: undefined, fix_confirmations: [],
    needs_human_review: true, base_upvotes: 2, photo_url: "/mock/pothole-2.svg", before_photo_url: "/mock/pothole-2.svg",
  } satisfies Partial<MockReport>);
  list.push(baru);

  return list;
}

/**
 * Ends of the seeded report corridors. Kept apart from the route checker's
 * presets (lib/domain/places.ts), so changing those does not reshuffle the
 * sample data. Bandung stays: its reports feed the map and the leaderboard.
 */
const CORRIDOR_POINTS = {
  Jakarta: [
    { lat: -6.1754, lng: 106.8272 }, // Monas
    { lat: -6.1951, lng: 106.8231 }, // Bundaran HI
    { lat: -6.2443, lng: 106.7982 }, // Blok M
    { lat: -6.1352, lng: 106.8133 }, // Kota Tua
    { lat: -6.2099, lng: 106.8502 }, // Stasiun Manggarai
    { lat: -6.2425, lng: 106.873 }, // Cawang
  ],
  Bandung: [
    { lat: -6.9025, lng: 107.6188 }, // Gedung Sate
    { lat: -6.9218, lng: 107.607 }, // Alun-alun Bandung
    { lat: -6.8915, lng: 107.6107 }, // ITB
    { lat: -6.9147, lng: 107.6022 }, // Stasiun Bandung
    { lat: -6.9464, lng: 107.5937 }, // Terminal Leuwipanjang
    { lat: -6.9025, lng: 107.656 }, // Terminal Cicaheum
  ],
};

/** ~250 deterministic reports: corridor reports on preset routes + scattered regional reports + showcase. */
export function buildSeed(): MockReport[] {
  mockDeviceCounter = 0;
  const rand = mulberry32(20261021);
  const out: MockReport[] = [];
  let n = 0;
  const nextId = () => `AL-${String(++n).padStart(5, "0")}`;

  // 1) Corridor reports along the mock roads between fixed points.
  for (const city of ["Jakarta", "Bandung"] as const) {
    const places = CORRIDOR_POINTS[city];
    const provinces = city === "Jakarta" ? ["dki-jakarta"] : ["jawa-barat"];
    for (let i = 0; i < places.length; i++) {
      for (let j = i + 1; j < places.length; j++) {
        for (const variant of generateRouteVariants(places[i]!, places[j]!)) {
          const line = lineString(variant.coordinates);
          const km = length(line, { units: "kilometers" });
          const k = weighted(rand, [
            [0, 0.15],
            [1, 0.3],
            [2, 0.3],
            [3, 0.25],
          ] as const);
          for (let h = 0; h < k; h++) {
            const p = along(line, km * (0.08 + rand() * 0.84), { units: "kilometers" });
            const shifted = destination(p, (rand() - 0.5) * 0.02, rand() * 360, { units: "kilometers" }); // <= 10 m off
            const [lng, lat] = shifted.geometry.coordinates as [number, number];
            const region = nearestRegion(lat, lng, provinces);
            out.push(makeReport(rand, { id: nextId(), lat, lng, regionId: region.slug, provinceId: region.province, repairShare: region.repairShare }));
          }
        }
      }
    }
  }

  // 2) Scattered reports per region.
  for (const r of REGION_SEEDS) {
    for (let i = 0; i < r.count; i++) {
      const p = destination(point([r.lng, r.lat]), Math.sqrt(rand()) * r.radiusKm, rand() * 360, { units: "kilometers" });
      const [lng, lat] = p.geometry.coordinates as [number, number];
      out.push(makeReport(rand, { id: nextId(), lat, lng, regionId: r.slug, provinceId: r.province, repairShare: r.repairShare }));
    }
  }

  // 3) Showcase reports, one per UI branch.
  out.push(...demoReports(rand));
  return out;
}

export const DEMO_REPORT_IDS = [
  "demo-lubang-tertua",
  "demo-klaim-basi",
  "demo-klaim-1-konfirmasi",
  "demo-klaim-dibantah-1",
  "demo-disengketakan",
  "demo-diperbaiki",
  "demo-menunggu-tinjauan",
  "demo-baru-dilaporkan",
] as const;

export { REGIONS };
