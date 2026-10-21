import type { Place, Province, Region } from "@/lib/types";

/** All 38 provinces (for the leaderboard dropdown). */
export const PROVINCES: Province[] = [
  ["aceh", "Aceh"],
  ["sumatera-utara", "Sumatera Utara"],
  ["sumatera-barat", "Sumatera Barat"],
  ["riau", "Riau"],
  ["kepulauan-riau", "Kepulauan Riau"],
  ["jambi", "Jambi"],
  ["sumatera-selatan", "Sumatera Selatan"],
  ["kepulauan-bangka-belitung", "Kepulauan Bangka Belitung"],
  ["bengkulu", "Bengkulu"],
  ["lampung", "Lampung"],
  ["dki-jakarta", "DKI Jakarta"],
  ["jawa-barat", "Jawa Barat"],
  ["banten", "Banten"],
  ["jawa-tengah", "Jawa Tengah"],
  ["di-yogyakarta", "DI Yogyakarta"],
  ["jawa-timur", "Jawa Timur"],
  ["bali", "Bali"],
  ["nusa-tenggara-barat", "Nusa Tenggara Barat"],
  ["nusa-tenggara-timur", "Nusa Tenggara Timur"],
  ["kalimantan-barat", "Kalimantan Barat"],
  ["kalimantan-tengah", "Kalimantan Tengah"],
  ["kalimantan-selatan", "Kalimantan Selatan"],
  ["kalimantan-timur", "Kalimantan Timur"],
  ["kalimantan-utara", "Kalimantan Utara"],
  ["sulawesi-utara", "Sulawesi Utara"],
  ["gorontalo", "Gorontalo"],
  ["sulawesi-tengah", "Sulawesi Tengah"],
  ["sulawesi-barat", "Sulawesi Barat"],
  ["sulawesi-selatan", "Sulawesi Selatan"],
  ["sulawesi-tenggara", "Sulawesi Tenggara"],
  ["maluku", "Maluku"],
  ["maluku-utara", "Maluku Utara"],
  ["papua", "Papua"],
  ["papua-barat", "Papua Barat"],
  ["papua-barat-daya", "Papua Barat Daya"],
  ["papua-tengah", "Papua Tengah"],
  ["papua-pegunungan", "Papua Pegunungan"],
  ["papua-selatan", "Papua Selatan"],
].map(([id, name]) => ({ id: id!, name: name! }));

const provinceName = (id: string) => PROVINCES.find((p) => p.id === id)?.name ?? id;

type RegionSeed = {
  slug: string;
  name: string;
  kind: Region["kind"];
  province: string;
  lat: number;
  lng: number;
  /** Scatter radius for random seed reports, km. */
  radiusKm: number;
  /** Random (non-corridor) reports seeded here. */
  count: number;
  /**
   * Repair profile used by the seed: share of reports repaired, and how
   * quickly. Purely mock; drives a varied leaderboard.
   */
  repairShare: number;
};

export const REGION_SEEDS: RegionSeed[] = [
  { slug: "kota-jakarta-pusat", name: "Kota Jakarta Pusat", kind: "kota_administrasi", province: "dki-jakarta", lat: -6.1865, lng: 106.8341, radiusKm: 2.5, count: 3, repairShare: 0.28 },
  { slug: "kota-jakarta-utara", name: "Kota Jakarta Utara", kind: "kota_administrasi", province: "dki-jakarta", lat: -6.1381, lng: 106.8636, radiusKm: 4, count: 5, repairShare: 0.1 },
  { slug: "kota-jakarta-barat", name: "Kota Jakarta Barat", kind: "kota_administrasi", province: "dki-jakarta", lat: -6.1683, lng: 106.7588, radiusKm: 4, count: 5, repairShare: 0.16 },
  { slug: "kota-jakarta-selatan", name: "Kota Jakarta Selatan", kind: "kota_administrasi", province: "dki-jakarta", lat: -6.2615, lng: 106.8106, radiusKm: 4, count: 3, repairShare: 0.24 },
  { slug: "kota-jakarta-timur", name: "Kota Jakarta Timur", kind: "kota_administrasi", province: "dki-jakarta", lat: -6.225, lng: 106.9004, radiusKm: 4, count: 5, repairShare: 0.12 },
  { slug: "kota-bandung", name: "Kota Bandung", kind: "kota", province: "jawa-barat", lat: -6.9175, lng: 107.6191, radiusKm: 4, count: 2, repairShare: 0.2 },
  { slug: "kabupaten-bandung", name: "Kabupaten Bandung", kind: "kabupaten", province: "jawa-barat", lat: -7.0251, lng: 107.5197, radiusKm: 7, count: 8, repairShare: 0.06 },
  { slug: "kota-cimahi", name: "Kota Cimahi", kind: "kota", province: "jawa-barat", lat: -6.8722, lng: 107.5425, radiusKm: 2.5, count: 7, repairShare: 0.3 },
  { slug: "kota-bogor", name: "Kota Bogor", kind: "kota", province: "jawa-barat", lat: -6.5971, lng: 106.806, radiusKm: 3, count: 3, repairShare: 0.34 },
  { slug: "kota-depok", name: "Kota Depok", kind: "kota", province: "jawa-barat", lat: -6.4025, lng: 106.7942, radiusKm: 3, count: 2, repairShare: 0 },
  { slug: "kota-tangerang-selatan", name: "Kota Tangerang Selatan", kind: "kota", province: "banten", lat: -6.2886, lng: 106.7179, radiusKm: 3, count: 4, repairShare: 0.25 },
  { slug: "kota-surabaya", name: "Kota Surabaya", kind: "kota", province: "jawa-timur", lat: -7.2575, lng: 112.7521, radiusKm: 6, count: 20, repairShare: 0.36 },
  { slug: "kabupaten-sidoarjo", name: "Kabupaten Sidoarjo", kind: "kabupaten", province: "jawa-timur", lat: -7.4478, lng: 112.7183, radiusKm: 6, count: 9, repairShare: 0.14 },
  { slug: "kota-medan", name: "Kota Medan", kind: "kota", province: "sumatera-utara", lat: 3.5952, lng: 98.6722, radiusKm: 6, count: 20, repairShare: 0.08 },
  { slug: "kabupaten-deli-serdang", name: "Kabupaten Deli Serdang", kind: "kabupaten", province: "sumatera-utara", lat: 3.4202, lng: 98.7041, radiusKm: 8, count: 8, repairShare: 0.04 },
  { slug: "kota-binjai", name: "Kota Binjai", kind: "kota", province: "sumatera-utara", lat: 3.6001, lng: 98.4854, radiusKm: 2, count: 2, repairShare: 0.5 },
  { slug: "kota-makassar", name: "Kota Makassar", kind: "kota", province: "sulawesi-selatan", lat: -5.1477, lng: 119.4327, radiusKm: 6, count: 16, repairShare: 0.18 },
  { slug: "kabupaten-gowa", name: "Kabupaten Gowa", kind: "kabupaten", province: "sulawesi-selatan", lat: -5.3102, lng: 119.7426, radiusKm: 8, count: 7, repairShare: 0.1 },
];

export const REGIONS: Region[] = REGION_SEEDS.map((r) => ({
  id: r.slug,
  slug: r.slug,
  name: r.name,
  kind: r.kind,
  province_id: r.province,
  province_name: provinceName(r.province),
  center: { lat: r.lat, lng: r.lng },
}));

/** Preset places for the route-checker autocomplete (no geocoder yet). */
export const PLACES: Place[] = [
  { id: "monas", name: "Monas", city: "Jakarta", lat: -6.1754, lng: 106.8272 },
  { id: "bundaran-hi", name: "Bundaran HI", city: "Jakarta", lat: -6.1951, lng: 106.8231 },
  { id: "blok-m", name: "Blok M", city: "Jakarta", lat: -6.2443, lng: 106.7982 },
  { id: "kota-tua", name: "Kota Tua", city: "Jakarta", lat: -6.1352, lng: 106.8133 },
  { id: "manggarai", name: "Stasiun Manggarai", city: "Jakarta", lat: -6.2099, lng: 106.8502 },
  { id: "cawang", name: "Cawang", city: "Jakarta", lat: -6.2425, lng: 106.873 },
  { id: "gedung-sate", name: "Gedung Sate", city: "Bandung", lat: -6.9025, lng: 107.6188 },
  { id: "alun-alun-bandung", name: "Alun-alun Bandung", city: "Bandung", lat: -6.9218, lng: 107.607 },
  { id: "itb", name: "Kampus ITB", city: "Bandung", lat: -6.8915, lng: 107.6107 },
  { id: "stasiun-bandung", name: "Stasiun Bandung", city: "Bandung", lat: -6.9147, lng: 107.6022 },
  { id: "leuwipanjang", name: "Terminal Leuwipanjang", city: "Bandung", lat: -6.9464, lng: 107.5937 },
  { id: "cicaheum", name: "Terminal Cicaheum", city: "Bandung", lat: -6.9025, lng: 107.656 },
];

export const ROAD_NAMES: Record<string, string[]> = {
  "dki-jakarta": ["Jl. Gunung Sahari", "Jl. Daan Mogot", "Jl. Pramuka", "Jl. Raya Bekasi", "Jl. Fatmawati", "Jl. Pluit Raya", "Jl. Matraman Raya", "Jl. Casablanca"],
  "jawa-barat": ["Jl. Soekarno-Hatta", "Jl. Kopo", "Jl. Cibaduyut", "Jl. Pasteur", "Jl. Ir. H. Juanda", "Jl. Moh. Toha", "Jl. Pajajaran", "Jl. Gatot Subroto"],
  banten: ["Jl. Raya Serpong", "Jl. Ciputat Raya", "Jl. Pajajaran"],
  "jawa-timur": ["Jl. Ahmad Yani", "Jl. Raya Darmo", "Jl. Kenjeran", "Jl. Raya Waru", "Jl. Mastrip", "Jl. Raya Porong"],
  "sumatera-utara": ["Jl. Sisingamangaraja", "Jl. Gatot Subroto", "Jl. Setia Budi", "Jl. Krakatau", "Jl. Medan-Binjai", "Jl. Tuasan"],
  "sulawesi-selatan": ["Jl. Perintis Kemerdekaan", "Jl. Urip Sumoharjo", "Jl. AP Pettarani", "Jl. Sultan Alauddin", "Jl. Poros Malino"],
};
