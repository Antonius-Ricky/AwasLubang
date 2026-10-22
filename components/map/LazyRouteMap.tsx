"use client";

import dynamic from "next/dynamic";
import type { RouteMapProps } from "./RouteMap";

const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-asphalt" role="status">
      <span className="font-mono text-xs uppercase tracking-wider text-muted">Memuat peta…</span>
    </div>
  ),
});

export function LazyRouteMap(props: RouteMapProps) {
  return <RouteMap {...props} />;
}
export type { RouteMapProps } from "./RouteMap";
