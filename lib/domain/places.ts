import type { Place, PlaceSearchResult } from "@/lib/types";

/**
 * Preset places of the route checker (/cek-rute): the list GET /places returns
 * and the place input offers. All in Jakarta, the only area the route check
 * covers (ROUTE_AREA in ./limits).
 */
export const PLACES: Place[] = [
  { id: "monas", name: "Monas", city: "Jakarta", lat: -6.1754, lng: 106.8272 },
  { id: "bundaran-hi", name: "Bundaran HI", city: "Jakarta", lat: -6.1951, lng: 106.8231 },
  { id: "blok-m", name: "Blok M", city: "Jakarta", lat: -6.2443, lng: 106.7982 },
  { id: "kota-tua", name: "Kota Tua", city: "Jakarta", lat: -6.1352, lng: 106.8133 },
  { id: "manggarai", name: "Stasiun Manggarai", city: "Jakarta", lat: -6.2099, lng: 106.8502 },
  { id: "cawang", name: "Cawang", city: "Jakarta", lat: -6.2425, lng: 106.873 },
  { id: "tanah-abang", name: "Stasiun Tanah Abang", city: "Jakarta", lat: -6.1857, lng: 106.8108 },
  { id: "senayan", name: "Gelora Bung Karno", city: "Jakarta", lat: -6.2186, lng: 106.8019 },
  { id: "ancol", name: "Ancol", city: "Jakarta", lat: -6.1256, lng: 106.8337 },
  { id: "kelapa-gading", name: "Kelapa Gading", city: "Jakarta", lat: -6.1575, lng: 106.9083 },
  { id: "ragunan", name: "Ragunan", city: "Jakarta", lat: -6.3053, lng: 106.8201 },
  { id: "kalideres", name: "Terminal Kalideres", city: "Jakarta", lat: -6.1546, lng: 106.7055 },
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
