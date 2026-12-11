import type { Place, PlaceSearchResult } from "@/lib/types";

/**
 * Preset places of the route checker (/cek-rute): the list GET /places returns
 * and the place input offers. The mock seed puts its corridor reports on the
 * mock routes between them (lib/mock/seed.ts).
 */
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

/** Lower case without accents, as components/cek-rute/PlaceInput.tsx compares names. */
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Presets whose name or city contains `q`, as search results. Place search
 * uses it where there is no geocoder: in mock mode, and on a development
 * server without GEOCODER_URL.
 */
export function searchPresetPlaces(q: string): PlaceSearchResult[] {
  const query = norm(q.trim());
  if (!query) return [];
  return PLACES.filter((p) => norm(`${p.name} ${p.city}`).includes(query)).map(({ id, name, city, lat, lng }) => ({ id, name, city, lat, lng }));
}
