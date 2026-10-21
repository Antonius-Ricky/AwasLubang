"use client";

/**
 * Single entry point for MapLibre in this app. Import maplibre from here (never
 * from "maplibre-gl" directly) so the worker URL is always configured.
 *
 * MapLibre v6 resolves its worker relative to import.meta.url, which breaks under
 * Next.js bundling. The worker is copied to /public/vendor by
 * scripts/copy-maplibre-worker.mjs (postinstall / predev / prebuild).
 */
import "maplibre-gl/dist/maplibre-gl.css";
import { getVersion, setWorkerUrl } from "maplibre-gl";

setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${getVersion()}`);

export * from "maplibre-gl";
export { Map as MLMap } from "maplibre-gl";
