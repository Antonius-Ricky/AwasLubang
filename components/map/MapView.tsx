"use client";

import { useEffect, useRef, useState } from "react";
import { LngLatBounds, MLMap, NavigationControl, type GeoJSONSource, type MapLayerMouseEvent } from "./maplibre";
import type { Report } from "@/lib/types";
import { MAP_STYLE_URL } from "@/lib/config";
import { markerKindFor } from "@/components/report/Badges";
import { MARKER_KINDS, markerSvg } from "@/components/markers/markerShapes";
import { FALLBACK_STYLE, INDONESIA_VIEW, LABEL_FONT } from "./mapStyle";

/**
 * MapLibre map with Flightradar-style report markers.
 * - Marker images are generated from the shared marker shapes (shape + icon, not color alone).
 * - Clustering when zoomed out; clusters containing high-danger reports get a red ring and "!n".
 * - High-danger points get an animated pulse ring (static under reduced motion).
 * Load with <LazyMap /> (dynamic import, ssr: false).
 */
export type MapFocus = { lng: number; lat: number; zoom?: number; key: string | number };

export type MapViewProps = {
  reports: Report[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  interactive?: boolean;
  /** Fit to the reports on first data load (ignored when `focus` is set). */
  fitOnLoad?: boolean;
  initialView?: { center: [number, number]; zoom: number };
  focus?: MapFocus | null;
  /** Extra padding (px) when flying to a selection, e.g. to clear a side panel. */
  padding?: { top?: number; right?: number; bottom?: number; left?: number };
  className?: string;
  label?: string;
};

const SOURCE = "reports";
const DANGER_RANK: Record<string, number> = { low: 1, medium: 2, high: 3 };

function toGeoJSON(reports: Report[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: reports.map((r) => {
      const kind = markerKindFor(r);
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: [r.lng, r.lat] },
        properties: { id: r.id, kind, rank: kind === "high" ? 3 : DANGER_RANK[r.danger_level] ?? 1, upvotes: r.upvotes },
      };
    }),
  };
}

async function addMarkerImages(map: MLMap) {
  await Promise.all(
    MARKER_KINDS.map(async (kind) => {
      const id = `m-${kind}`;
      if (map.hasImage(id)) return;
      const img = new Image(52, 52);
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markerSvg(kind, 52))}`;
      await img.decode();
      if (!map.hasImage(id)) map.addImage(id, img, { pixelRatio: 2 });
    }),
  );
}

function addLayers(map: MLMap, data: GeoJSON.FeatureCollection) {
  if (map.getSource(SOURCE)) return;
  map.addSource(SOURCE, {
    type: "geojson",
    data,
    cluster: true,
    clusterMaxZoom: 13,
    clusterRadius: 44,
    clusterProperties: { highs: ["+", ["case", ["==", ["get", "kind"], "high"], 1, 0]] },
    promoteId: "id",
  });

  map.addLayer({
    id: "clusters",
    type: "circle",
    source: SOURCE,
    filter: ["has", "point_count"],
    paint: {
      "circle-color": "#1D1E22",
      "circle-stroke-color": ["case", [">", ["get", "highs"], 0], "#E5484D", "#F5B800"],
      "circle-stroke-width": 2.5,
      "circle-radius": ["step", ["get", "point_count"], 15, 10, 19, 40, 25],
    },
  });
  map.addLayer({
    id: "cluster-count",
    type: "symbol",
    source: SOURCE,
    filter: ["has", "point_count"],
    layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": LABEL_FONT, "text-size": 13, "text-allow-overlap": true },
    paint: { "text-color": "#EBEAE5" },
  });
  map.addLayer({
    id: "cluster-highs",
    type: "symbol",
    source: SOURCE,
    filter: ["all", ["has", "point_count"], [">", ["get", "highs"], 0]],
    layout: {
      "text-field": ["concat", "!", ["to-string", ["get", "highs"]]],
      "text-font": LABEL_FONT,
      "text-size": 11,
      "text-offset": [1.5, -1.5],
      "text-allow-overlap": true,
    },
    paint: { "text-color": "#0B0C0E", "text-halo-color": "#E5484D", "text-halo-width": 3 },
  });
  map.addLayer({
    id: "high-pulse",
    type: "circle",
    source: SOURCE,
    filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "kind"], "high"]],
    paint: { "circle-radius": 13, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#E5484D", "circle-stroke-width": 2, "circle-stroke-opacity": 0.6 },
  });
  map.addLayer({
    id: "selected-halo",
    type: "circle",
    source: SOURCE,
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-radius": 18,
      "circle-color": "rgba(245,184,0,0.18)",
      "circle-stroke-color": "#F5B800",
      "circle-stroke-width": 3,
      "circle-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 1, 0],
      "circle-stroke-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 1, 0],
    },
  });
  map.addLayer({
    id: "points",
    type: "symbol",
    source: SOURCE,
    filter: ["!", ["has", "point_count"]],
    layout: {
      "icon-image": ["concat", "m-", ["get", "kind"]],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 9, 0.8, 15, 1.1],
      "icon-allow-overlap": true,
      "symbol-sort-key": ["get", "rank"],
    },
  });
}

export default function MapView({
  reports,
  selectedId = null,
  onSelect,
  interactive = true,
  fitOnLoad = true,
  initialView = INDONESIA_VIEW,
  focus = null,
  padding,
  className = "",
  label = "Peta laporan jalan rusak",
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const reportsRef = useRef(reports);
  const onSelectRef = useRef(onSelect);
  const selectedRef = useRef<string | null>(null);
  const fittedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [baseFallback, setBaseFallback] = useState(false);
  reportsRef.current = reports;
  onSelectRef.current = onSelect;

  // Init once.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const map = new MLMap({
      container: el,
      style: MAP_STYLE_URL,
      center: initialView.center,
      zoom: initialView.zoom,
      interactive,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      maxZoom: 18,
    });
    mapRef.current = map;
    if (interactive) map.addControl(new NavigationControl({ showCompass: false }), "bottom-right");
    map.touchZoomRotate.disableRotation();

    let fellBack = false;
    map.on("error", (e) => {
      // Style/tiles unreachable before the first render: switch to the raster fallback once.
      if (!fellBack && !map.isStyleLoaded()) {
        fellBack = true;
        setBaseFallback(true);
        map.setStyle(FALLBACK_STYLE);
      } else if (process.env.NODE_ENV !== "production") {
        console.warn("[MapView]", e.error?.message);
      }
    });

    let handlersBound = false;
    map.on("style.load", async () => {
      // Fires for the initial style and again after a fallback setStyle().
      if (map.getLayer("background")) map.setPaintProperty("background", "background-color", "#0B0C0E");
      await addMarkerImages(map);
      addLayers(map, toGeoJSON(reportsRef.current));
      if (selectedRef.current) map.setFeatureState({ source: SOURCE, id: selectedRef.current }, { selected: true });
      setReady(true);

      if (!handlersBound && interactive) {
        handlersBound = true;
        map.on("click", "points", (e: MapLayerMouseEvent) => {
          const id = e.features?.[0]?.properties?.id as string | undefined;
          if (id) onSelectRef.current?.(id);
        });
        map.on("click", "clusters", async (e: MapLayerMouseEvent) => {
          const f = e.features?.[0];
          if (!f) return;
          const src = map.getSource(SOURCE) as GeoJSONSource;
          const zoom = await src.getClusterExpansionZoom(f.properties?.cluster_id as number);
          map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: zoom + 0.5 });
        });
        for (const layer of ["points", "clusters"]) {
          map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
        }
        map.on("click", (e) => {
          const hits = map.queryRenderedFeatures(e.point, { layers: ["points", "clusters"] });
          if (!hits.length) onSelectRef.current?.(null);
        });
      }
    });

    // Pulse animation for high-danger points.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      if (map.getLayer("high-pulse") && !document.hidden) {
        const p = ((now - start) / 1600) % 1;
        map.setPaintProperty("high-pulse", "circle-radius", 11 + p * 14);
        map.setPaintProperty("high-pulse", "circle-stroke-opacity", 0.85 * (1 - p));
      }
      raf = requestAnimationFrame(tick);
    };
    if (!reduce.matches) raf = requestAnimationFrame(tick);

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el);

    return () => {
      cancelAnimationFrame(raf);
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
    (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(toGeoJSON(reports));
    if (fitOnLoad && !focus && !fittedRef.current && reports.length) {
      fittedRef.current = true;
      const b = new LngLatBounds();
      reports.forEach((r) => b.extend([r.lng, r.lat]));
      map.fitBounds(b, { padding: 60, maxZoom: 12, duration: 0 });
    }
  }, [reports, ready, fitOnLoad, focus]);

  // Selection highlight.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (selectedRef.current) map.setFeatureState({ source: SOURCE, id: selectedRef.current }, { selected: false });
    selectedRef.current = selectedId;
    if (selectedId) map.setFeatureState({ source: SOURCE, id: selectedId }, { selected: true });
  }, [selectedId, ready]);

  // Programmatic camera moves.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !focus) return;
    fittedRef.current = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.flyTo({
      center: [focus.lng, focus.lat],
      zoom: focus.zoom ?? Math.max(map.getZoom(), 15),
      padding: { top: 0, right: 0, bottom: 0, left: 0, ...padding },
      duration: reduce ? 0 : 900,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key, ready]);

  return (
    <div className={`relative h-full w-full bg-asphalt ${className}`}>
      {/* Explicit h/w: maplibre-gl.css sets .maplibregl-map { position: relative }, which would cancel `absolute inset-0`. */}
      <div ref={containerRef} role="region" aria-label={label} className="h-full w-full" />
      {!ready && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" role="status">
          <span className="rounded-sign bg-surface px-3 py-2 font-mono text-xs uppercase tracking-wider text-muted">Memuat peta…</span>
        </div>
      )}
      {baseFallback && (
        <p className="absolute bottom-2 left-2 rounded-sign bg-surface px-2 py-1 text-xs text-muted">
          Peta dasar cadangan dipakai (gaya utama gagal dimuat).
        </p>
      )}
    </div>
  );
}
