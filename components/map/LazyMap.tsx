"use client";

import dynamic from "next/dynamic";
import type { MapViewProps } from "./MapView";

/** MapLibre is client-only and heavy: load it on demand, never during SSR. */
const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-asphalt" role="status">
      <span className="rounded-sign bg-surface px-3 py-2 font-mono text-xs uppercase tracking-wider text-muted">Memuat peta…</span>
    </div>
  ),
});

export function LazyMap(props: MapViewProps) {
  return <MapView {...props} />;
}
export type { MapViewProps, MapFocus } from "./MapView";
