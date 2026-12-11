import { describe, expect, it } from "vitest";
import { PLACES, searchPresetPlaces } from "./places";

describe("searchPresetPlaces", () => {
  it("matches name or city, ignoring case, accents and outer spaces", () => {
    expect(searchPresetPlaces("  MONAS ").map((p) => p.id)).toEqual(["monas"]);
    expect(searchPresetPlaces("stasiun").map((p) => p.id)).toEqual(["manggarai", "stasiun-bandung"]);
    expect(searchPresetPlaces("bandung")).toHaveLength(PLACES.filter((p) => p.city === "Bandung").length);
    expect(searchPresetPlaces("Gédung").map((p) => p.id)).toEqual(["gedung-sate"]);
  });

  it("returns search results with the preset's own id and position", () => {
    expect(searchPresetPlaces("blok m")).toEqual([{ id: "blok-m", name: "Blok M", city: "Jakarta", lat: -6.2443, lng: 106.7982 }]);
    expect(searchPresetPlaces("   ")).toEqual([]);
    expect(searchPresetPlaces("surabaya")).toEqual([]);
  });
});
