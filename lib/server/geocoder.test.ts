import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPlaceCache, MAX_RESULTS, searchPlaces, toSearchResult } from "./geocoder";
import { HttpError } from "./http";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const feature = (properties: Record<string, unknown>, coordinates: [number, number] = [106.8271, -6.1754]) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates },
  properties: { countrycode: "ID", country: "Indonesia", osm_key: "tourism", osm_value: "attraction", ...properties },
});

const monas = feature({
  osm_type: "W",
  osm_id: 26383578,
  name: "Monumen Nasional",
  street: "Jalan Medan Merdeka Barat",
  district: "Gambir",
  city: "Jakarta Pusat",
  state: "Daerah Khusus Ibukota Jakarta",
});

async function refusal(promise: Promise<unknown>) {
  const e = await promise.then(
    () => null,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(HttpError);
  return { status: (e as HttpError).status, code: (e as HttpError).code };
}

beforeEach(() => clearPlaceCache());

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("toSearchResult", () => {
  it("reads a Photon feature as a place in Indonesia", () => {
    expect(toSearchResult(monas)).toEqual({
      id: "osm-W26383578",
      name: "Monumen Nasional",
      city: "Jakarta Pusat",
      detail: "Jalan Medan Merdeka Barat, Gambir, Jakarta Pusat, Daerah Khusus Ibukota Jakarta",
      lat: -6.1754,
      lng: 106.8271,
    });
  });

  it("falls back to the street, the county and the coordinates", () => {
    expect(toSearchResult(feature({ street: "Jalan Kopo", housenumber: "12", county: "Bandung", osm_type: "N" }, [107.58, -6.95]))).toEqual({
      id: "geo--6.95000,107.58000",
      name: "Jalan Kopo 12",
      city: "Bandung",
      detail: "Bandung",
      lat: -6.95,
      lng: 107.58,
    });
    expect(toSearchResult(feature({ name: "Desa Sukamaju" }))).toMatchObject({ name: "Desa Sukamaju", city: "" });
    expect(toSearchResult(feature({ name: "Desa Sukamaju" }))).not.toHaveProperty("detail");
  });

  it("drops places outside Indonesia, places without a name and malformed features", () => {
    expect(toSearchResult(feature({ name: "Johor Bahru", countrycode: "MY" }))).toBeNull();
    expect(toSearchResult(feature({ city: "Jakarta Pusat" }))).toBeNull();
    expect(toSearchResult({ properties: { name: "Tanpa titik" } })).toBeNull();
    expect(toSearchResult(feature({ name: "Jauh" }, [200, -6.2]))).toBeNull();
    expect(toSearchResult(null)).toBeNull();
  });
});

describe("searchPlaces without a geocoder", () => {
  beforeEach(() => vi.stubEnv("GEOCODER_URL", ""));

  it("searches the presets in development", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    expect((await searchPlaces("Stasiun")).map((p) => p.id)).toEqual(["manggarai", "stasiun-bandung"]);
  });

  it("refuses in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await refusal(searchPlaces("monas"))).toEqual({ status: 503, code: "geocoder_unavailable" });
  });
});

describe("searchPlaces with Photon", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv("GEOCODER_URL", "https://photon.test/");
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("asks Photon inside Indonesia's bounding box and keeps the first MAX_RESULTS places in Indonesia", async () => {
    const many = Array.from({ length: 12 }, (_, i) => feature({ name: `Tempat ${i}`, osm_type: "N", osm_id: i }));
    fetchMock.mockResolvedValue(json({ type: "FeatureCollection", features: [feature({ name: "Singapura", countrycode: "SG" }), monas, monas, ...many] }));

    const results = await searchPlaces("  Monas  ");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://photon.test/api?q=monas&limit=12&bbox=94.7%2C-11.2%2C141.1%2C6.3");
    expect(init.headers).toEqual({ "Accept-Language": "id" });
    expect(results).toHaveLength(MAX_RESULTS);
    expect(results.slice(0, 2).map((p) => p.id)).toEqual(["osm-W26383578", "osm-N0"]);
  });

  it("does not search for one letter", async () => {
    expect(await searchPlaces(" m ")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("remembers answers for ten minutes, whatever the case and spacing of the query", async () => {
    fetchMock.mockImplementation(async () => json({ features: [monas] }));
    const now = Date.parse("2026-12-11T05:00:00Z");
    await searchPlaces("monas", null, now);
    expect(await searchPlaces(" MONAS ", null, now + 9 * 60_000)).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await searchPlaces("monas", null, now + 11 * 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("ranks places near a point first: the point goes to Photon rounded, and keys the cache", async () => {
    fetchMock.mockImplementation(async () => json({ features: [monas] }));
    await searchPlaces("monas", { lat: -6.17541, lng: 106.82722 });
    expect(fetchMock.mock.calls[0]![0]).toBe("https://photon.test/api?q=monas&limit=12&bbox=94.7%2C-11.2%2C141.1%2C6.3&lat=-6.2&lon=106.8");
    await searchPlaces("monas", { lat: -6.21, lng: 106.79 }); // rounds to the same point: cached
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await searchPlaces("monas", { lat: -6.9, lng: 107.6 });
    await searchPlaces("monas");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("merges results that name the same place a few steps apart", async () => {
    const station = (id: number, name: string, coordinates: [number, number]) => feature({ name, osm_type: "N", osm_id: id, city: "Jakarta" }, coordinates);
    fetchMock.mockResolvedValue(
      json({
        features: [
          station(1, "Stasiun Gambir", [106.8315, -6.1781]),
          station(2, "Stasiun Gambir", [106.8306, -6.1766]), // about 190 m away: the same station
          station(3, "Alun-Alun Bandung", [107.6076, -6.9215]),
          station(4, "Alun-alun Bandung", [107.6071, -6.9213]),
          station(5, "Stasiun Gambir", [106.85, -6.2]), // 3 km away: another place
        ],
      }),
    );
    expect((await searchPlaces("gambir")).map((p) => p.id)).toEqual(["osm-N1", "osm-N3", "osm-N5"]);
  });

  it("answers 502 on a Photon error or an unexpected answer, and caches neither", async () => {
    fetchMock.mockResolvedValueOnce(json({ message: "internal error" }, 500));
    expect(await refusal(searchPlaces("monas"))).toEqual({ status: 502, code: "geocoder_failed" });
    fetchMock.mockResolvedValueOnce(json({ results: [] }));
    expect(await refusal(searchPlaces("monas"))).toEqual({ status: 502, code: "invalid_response" });
    fetchMock.mockResolvedValueOnce(json({ features: [monas] }));
    expect(await searchPlaces("monas")).toHaveLength(1);
  });

  it("answers 503 when Photon cannot be reached and 504 when it is too slow", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await refusal(searchPlaces("monas"))).toEqual({ status: 503, code: "geocoder_unreachable" });
    fetchMock.mockRejectedValueOnce(new DOMException("The operation timed out.", "TimeoutError"));
    expect(await refusal(searchPlaces("monas"))).toEqual({ status: 504, code: "timeout" });
  });
});
