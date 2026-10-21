import type { StyleSpecification } from "maplibre-gl";

/**
 * Fallback when the vector style fails to load: OSM raster tiles, desaturated
 * and darkened to match the palette. Glyphs come from OpenFreeMap so cluster
 * counts still render. Light use only (OSM tile usage policy).
 */
export const FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#0B0C0E" } },
    {
      id: "osm",
      type: "raster",
      source: "osm",
      paint: { "raster-saturation": -1, "raster-brightness-max": 0.32, "raster-contrast": 0.15 },
    },
  ],
};

export const LABEL_FONT = ["Noto Sans Bold"];

export type CityView = { id: string; name: string; center: [number, number]; zoom: number };

export const CITY_VIEWS: CityView[] = [
  { id: "jakarta", name: "Jakarta", center: [106.83, -6.2], zoom: 11 },
  { id: "bandung", name: "Bandung", center: [107.6, -6.92], zoom: 11.5 },
  { id: "surabaya", name: "Surabaya", center: [112.73, -7.33], zoom: 10.5 },
  { id: "medan", name: "Medan", center: [98.67, 3.52], zoom: 10.5 },
  { id: "makassar", name: "Makassar", center: [119.5, -5.2], zoom: 10.5 },
];

export const INDONESIA_VIEW = { center: [111, -3] as [number, number], zoom: 4 };
