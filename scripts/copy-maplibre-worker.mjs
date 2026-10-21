// MapLibre v6 resolves its web worker relative to import.meta.url, which breaks
// under Next.js bundling (the URL resolves to the page and returns HTML).
// We serve the worker as a static file instead; see components/map/MapView.tsx.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";

const src = "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs";
const dest = "public/vendor/maplibre-gl-worker.mjs";
mkdirSync("public/vendor", { recursive: true });
copyFileSync(src, dest);
const { version } = JSON.parse(readFileSync("node_modules/maplibre-gl/package.json", "utf8"));
console.log(`Copied MapLibre worker ${version} -> ${dest}`);
