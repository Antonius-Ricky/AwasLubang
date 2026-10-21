"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { LngLat, MLMap, Marker, NavigationControl, type ExpressionSpecification } from "./maplibre";
import { MAP_STYLE_URL } from "@/lib/config";
import { FALLBACK_STYLE } from "./mapStyle";

export type LatLng = { lat: number; lng: number };

export type PinPickerHandle = {
  /** Move the pin to the current map center (keyboard users: pan with arrow keys first). */
  pinToCenter: () => void;
};

export type PinPickerProps = {
  value: LatLng | null;
  onChange: (v: LatLng) => void;
  /** Where to look before any pin exists. */
  fallbackCenter: LatLng;
  /** Optional accuracy circle radius in metres (from geolocation). */
  accuracyM?: number | null;
  handleRef?: Ref<PinPickerHandle>;
  label?: string;
};

function pinElement() {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cursor = "grab";
  el.innerHTML = `<svg width="38" height="50" viewBox="0 0 38 50"><path d="M19 49 C19 49 3 30 3 18 a16 16 0 0 1 32 0 C35 30 19 49 19 49Z" fill="#F5B800" stroke="#0B0C0E" stroke-width="2.5"/><rect x="11" y="10" width="16" height="16" rx="1.5" transform="rotate(45 19 18)" fill="#0B0C0E"/><ellipse cx="19" cy="19.5" rx="4.5" ry="2" fill="#F5B800"/></svg>`;
  return el;
}

/** Small map with a draggable pin. Click the map to drop the pin there. */
export default function PinPickerMap({ value, onChange, fallbackCenter, accuracyM, handleRef, label = "Peta lokasi laporan" }: PinPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [ready, setReady] = useState(false);

  useImperativeHandle(handleRef, () => ({
    pinToCenter: () => {
      const c = mapRef.current?.getCenter();
      if (c) onChangeRef.current({ lat: c.lat, lng: c.lng });
    },
  }));

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const start = value ?? fallbackCenter;
    const map = new MLMap({
      container: el,
      style: MAP_STYLE_URL,
      center: [start.lng, start.lat],
      zoom: value ? 17 : 12,
      attributionControl: { compact: true },
      dragRotate: false,
      maxZoom: 19,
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
    map.on("load", () => setReady(true));
    map.on("click", (e) => onChangeRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng }));

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync marker with value.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!value) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (!markerRef.current) {
      const m = new Marker({ element: pinElement(), draggable: true, anchor: "bottom" }).setLngLat([value.lng, value.lat]).addTo(map);
      m.on("dragend", () => {
        const p = m.getLngLat();
        onChangeRef.current({ lat: p.lat, lng: p.lng });
      });
      markerRef.current = m;
    } else {
      markerRef.current.setLngLat([value.lng, value.lat]);
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const far = map.getCenter().distanceTo(new LngLat(value.lng, value.lat)) > 400;
    if (far || map.getZoom() < 15) map.flyTo({ center: [value.lng, value.lat], zoom: Math.max(map.getZoom(), 17), duration: reduce ? 0 : 700 });
  }, [value, ready]);

  // Accuracy ring (geolocation).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const id = "accuracy";
    const data: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: value && accuracyM ? [{ type: "Feature", geometry: { type: "Point", coordinates: [value.lng, value.lat] }, properties: {} }] : [],
    };
    // Metres -> pixels: at zoom 20 one pixel is 0.14929 m * cos(lat); doubles per zoom level.
    const pxAtZ20 = (accuracyM ?? 0) / (0.14929 * Math.cos(((value?.lat ?? 0) * Math.PI) / 180));
    const radius: ExpressionSpecification = ["interpolate", ["exponential", 2], ["zoom"], 0, 0, 20, pxAtZ20];

    const src = map.getSource(id) as { setData?: (d: GeoJSON.FeatureCollection) => void } | undefined;
    if (src?.setData) {
      src.setData(data);
      map.setPaintProperty(id, "circle-radius", radius);
    } else {
      map.addSource(id, { type: "geojson", data });
      map.addLayer({
        id,
        type: "circle",
        source: id,
        paint: {
          "circle-radius": radius,
          "circle-color": "rgba(245,184,0,0.12)",
          "circle-stroke-color": "#F5B800",
          "circle-stroke-width": 1,
        },
      });
    }
  }, [value, accuracyM, ready]);

  return <div ref={containerRef} role="region" aria-label={label} className="h-full w-full" />;
}
