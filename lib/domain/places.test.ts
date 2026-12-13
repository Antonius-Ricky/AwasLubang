import { describe, expect, it } from "vitest";
import { PLACES, searchPresetPlaces } from "./places";
import { inRouteArea } from "./routeCheck";

describe("PLACES", () => {
  it("are all inside the area the route check covers", () => {
    expect(PLACES.filter((p) => !inRouteArea(p))).toEqual([]);
  });
});

describe("searchPresetPlaces", () => {
  it("matches name or city, ignoring case, accents and outer spaces", () => {
    expect(searchPresetPlaces("  MONAS ").map((p) => p.id)).toEqual(["monas"]);
    expect(searchPresetPlaces("stasiun").map((p) => p.id)).toEqual(["manggarai", "tanah-abang"]);
    expect(searchPresetPlaces("jakarta")).toHaveLength(PLACES.length);
    expect(searchPresetPlaces("Gélora").map((p) => p.id)).toEqual(["senayan"]);
  });

  it("returns search results with the preset's own id and position", () => {
    expect(searchPresetPlaces("blok m")).toEqual([{ id: "blok-m", name: "Blok M", city: "Jakarta", lat: -6.2443, lng: 106.7982 }]);
    expect(searchPresetPlaces("   ")).toEqual([]);
    expect(searchPresetPlaces("bandung")).toEqual([]);
  });
});
