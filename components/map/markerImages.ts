"use client";

import type { MLMap } from "./maplibre";
import { MARKER_KINDS, markerSvg } from "@/components/markers/markerShapes";

/** Registers "m-<kind>" icon images (from the shared marker shapes) on a map. Idempotent. */
export async function addMarkerImages(map: MLMap) {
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
