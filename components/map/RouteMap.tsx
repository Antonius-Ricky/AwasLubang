"use client";

import { useEffect, useRef, useState } from "react";
import { LngLatBounds, MLMap, NavigationControl, type GeoJSONSource, type MapLayerMouseEvent } from "./maplibre";
import type { LngLat, RouteResult } from "@/lib/types";
import { MAP_STYLE_URL } from "@/lib/config";
import { markerKindFor } from "@/components/report/Badges";
import { addMarkerImages } from "./markerImages";
import { FALLBACK_STYLE, LABEL_FONT } from "./mapStyle";

export type RouteMapProps = {
  result: RouteResult | null;
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  focusHazardId: string | null;
  onSelectHazard: (id: string) => void;
  origin: LngLat | null;
  destination: LngLat | null;
  /** When set, the next map click picks that endpoint. */
  pickMode: "origin" | "destination" | null;
  onPick: (p: LngLat) => void;
  night: boolean;
  fallbackCenter: [number, number];
  /** Simulated vehicle position (Mode Peringatan); the map follows it. */
  simPoint?: LngLat | null;
};

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function routesGeo(result: RouteResult | null, selected: string | null): GeoJSON.FeatureCollection {
  if (!result) return EMPTY;
  return {
    type: "FeatureCollection",
    features: result.alternatives.map((a) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates: a.coordinates },
      properties: { id: a.id, selected: a.id === selected },
    })),
  };
}

function hazardsGeo(result: RouteResult | null, selected: string | null, night: boolean): GeoJSON.FeatureCollection {
  const alt = result?.alternatives.find((a) => a.id === selected);
  if (!alt) return EMPTY;
  return {
    type: "FeatureCollection",
    features: alt.hazards.map((h) => {
      const kind = markerKindFor(h.report);
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: [h.report.lng, h.report.lat] },
        properties: {
          id: h.report.id,
          kind,
          // Night mode: unlit and high-danger hazards are drawn larger.
          emph: night && (!h.report.is_lit || h.report.danger_level === "high") ? 1 : 0,
          rank: h.report.danger_level === "high" ? 3 : h.report.danger_level === "medium" ? 2 : 1,
        },
      };
    }),
  };
}

function endpointsGeo(o: LngLat | null, d: LngLat | null): GeoJSON.FeatureCollection {
  const f = (p: LngLat, label: string): GeoJSON.Feature => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lng, p.lat] }, properties: { label } });
  return { type: "FeatureCollection", features: [...(o ? [f(o, "A")] : []), ...(d ? [f(d, "B")] : [])] };
}

export default function RouteMap(props: RouteMapProps) {
  const { result, selectedRouteId, focusHazardId, origin, destination, pickMode, night, fallbackCenter } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const focusedRef = useRef<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const map = new MLMap({
      container: el,
      style: MAP_STYLE_URL,
      center: fallbackCenter,
      zoom: 11.5,
      attributionControl: { compact: true },
      dragRotate: false,
      maxZoom: 18,
    });
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(new NavigationControl({ showCompass: false }), "bottom-right");

    let fellBack = false;
    map.on("error", () => {
      if (!fellBack && !map.isStyleLoaded()) {
        fellBack = true;
        map.setStyle(FALLBACK_STYLE);
      }
    });

    let bound = false;
    map.on("style.load", async () => {
      await addMarkerImages(map);
      const p = propsRef.current;
      map.addSource("routes", { type: "geojson", data: routesGeo(p.result, p.selectedRouteId) });
      map.addSource("hazards", { type: "geojson", data: hazardsGeo(p.result, p.selectedRouteId, p.night), promoteId: "id" });
      map.addSource("ends", { type: "geojson", data: endpointsGeo(p.origin, p.destination) });

      map.addLayer({
        id: "route-alt",
        type: "line",
        source: "routes",
        filter: ["==", ["get", "selected"], false],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#9D9F9C", "line-width": 4, "line-dasharray": [1.5, 1.2], "line-opacity": 0.8 },
      });
      map.addLayer({
        id: "route-alt-hit",
        type: "line",
        source: "routes",
        filter: ["==", ["get", "selected"], false],
        paint: { "line-color": "rgba(0,0,0,0)", "line-width": 18 },
      });
      map.addLayer({
        id: "route-casing",
        type: "line",
        source: "routes",
        filter: ["==", ["get", "selected"], true],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#0B0C0E", "line-width": 10 },
      });
      map.addLayer({
        id: "route-main",
        type: "line",
        source: "routes",
        filter: ["==", ["get", "selected"], true],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#F5B800", "line-width": 5 },
      });
      map.addLayer({
        id: "hazard-focus",
        type: "circle",
        source: "hazards",
        paint: {
          "circle-radius": 20,
          "circle-color": "rgba(245,184,0,0.2)",
          "circle-stroke-color": "#F5B800",
          "circle-stroke-width": 3,
          "circle-opacity": ["case", ["boolean", ["feature-state", "focus"], false], 1, 0],
          "circle-stroke-opacity": ["case", ["boolean", ["feature-state", "focus"], false], 1, 0],
        },
      });
      map.addLayer({
        id: "hazard-points",
        type: "symbol",
        source: "hazards",
        layout: {
          "icon-image": ["concat", "m-", ["get", "kind"]],
          "icon-size": ["case", ["==", ["get", "emph"], 1], 1.35, 0.95],
          "icon-allow-overlap": true,
          "symbol-sort-key": ["get", "rank"],
        },
      });
      map.addSource("sim", { type: "geojson", data: EMPTY });
      map.addLayer({
        id: "sim-halo",
        type: "circle",
        source: "sim",
        paint: { "circle-radius": 16, "circle-color": "rgba(235,234,229,0.18)", "circle-stroke-color": "#EBEAE5", "circle-stroke-width": 1 },
      });
      map.addLayer({
        id: "sim-dot",
        type: "circle",
        source: "sim",
        paint: { "circle-radius": 7, "circle-color": "#EBEAE5", "circle-stroke-color": "#0B0C0E", "circle-stroke-width": 3 },
      });
      map.addLayer({
        id: "ends-circle",
        type: "circle",
        source: "ends",
        paint: { "circle-radius": 13, "circle-color": "#EBEAE5", "circle-stroke-color": "#0B0C0E", "circle-stroke-width": 3 },
      });
      map.addLayer({
        id: "ends-label",
        type: "symbol",
        source: "ends",
        layout: { "text-field": ["get", "label"], "text-font": LABEL_FONT, "text-size": 14, "text-allow-overlap": true },
        paint: { "text-color": "#0B0C0E" },
      });
      setReady(true);

      if (!bound) {
        bound = true;
        map.on("click", "route-alt-hit", (e: MapLayerMouseEvent) => {
          const id = e.features?.[0]?.properties?.id as string | undefined;
          if (id && !propsRef.current.pickMode) propsRef.current.onSelectRoute(id);
        });
        map.on("click", "hazard-points", (e: MapLayerMouseEvent) => {
          const id = e.features?.[0]?.properties?.id as string | undefined;
          if (id && !propsRef.current.pickMode) propsRef.current.onSelectHazard(id);
        });
        map.on("click", (e) => {
          if (propsRef.current.pickMode) propsRef.current.onPick({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        });
        for (const l of ["route-alt-hit", "hazard-points"]) {
          map.on("mouseenter", l, () => !propsRef.current.pickMode && (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", l, () => !propsRef.current.pickMode && (map.getCanvas().style.cursor = ""));
        }
      }
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Data updates.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource("routes") as GeoJSONSource).setData(routesGeo(result, selectedRouteId));
    (map.getSource("hazards") as GeoJSONSource).setData(hazardsGeo(result, selectedRouteId, night));
    (map.getSource("ends") as GeoJSONSource).setData(endpointsGeo(origin, destination));
  }, [result, selectedRouteId, night, origin, destination, ready]);

  // Fit to all alternatives when a new result arrives; otherwise follow the endpoints.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const b = new LngLatBounds();
    if (result) result.alternatives.forEach((a) => a.coordinates.forEach((c) => b.extend(c)));
    else [origin, destination].forEach((p) => p && b.extend([p.lng, p.lat]));
    if (b.isEmpty()) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!result && (!origin || !destination)) {
      const p = (origin ?? destination)!;
      map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 13), duration: reduce ? 0 : 600 });
    } else {
      map.fitBounds(b, { padding: 50, maxZoom: 15, duration: reduce ? 0 : 700 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, ready, origin?.lat, origin?.lng, destination?.lat, destination?.lng]);

  // Focus a hazard from the list.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (focusedRef.current) map.setFeatureState({ source: "hazards", id: focusedRef.current }, { focus: false });
    focusedRef.current = focusHazardId;
    if (!focusHazardId || !result) return;
    map.setFeatureState({ source: "hazards", id: focusHazardId }, { focus: true });
    const h = result.alternatives.flatMap((a) => a.hazards).find((x) => x.report.id === focusHazardId);
    if (h) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      map.flyTo({ center: [h.report.lng, h.report.lat], zoom: Math.max(map.getZoom(), 16), duration: reduce ? 0 : 800 });
    }
  }, [focusHazardId, ready, result, selectedRouteId]);

  useEffect(() => {
    const c = mapRef.current?.getCanvas();
    if (c) c.style.cursor = pickMode ? "crosshair" : "";
  }, [pickMode]);

  // Simulated position: draw it and keep it in view without animating every tick.
  const simPoint = props.simPoint ?? null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const src = map.getSource("sim") as GeoJSONSource | undefined;
    if (!simPoint) {
      src?.setData(EMPTY);
      return;
    }
    src?.setData({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [simPoint.lng, simPoint.lat] }, properties: {} }] });
    if (map.getZoom() < 15) map.jumpTo({ center: [simPoint.lng, simPoint.lat], zoom: 15.5 });
    else map.jumpTo({ center: [simPoint.lng, simPoint.lat] });
  }, [simPoint?.lat, simPoint?.lng, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative h-full w-full bg-asphalt">
      <div ref={containerRef} role="region" aria-label="Peta rute. Daftar titik rusak tersedia di bawah peta." className="h-full w-full" />
      {pickMode && (
        <p role="status" className="pointer-events-none absolute inset-x-3 top-3 rounded-sign bg-signal px-3 py-2 text-center font-display font-bold uppercase text-asphalt">
          Klik peta untuk memilih {pickMode === "origin" ? "titik asal (A)" : "tujuan (B)"}
        </p>
      )}
    </div>
  );
}
