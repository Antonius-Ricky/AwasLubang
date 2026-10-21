/**
 * Marker shapes (24x24 viewBox) as SVG strings: the single source of truth for
 * both the React <HazardMarker /> and the MapLibre icon images.
 * Hex colors (not CSS vars) so they render inside isolated map images.
 */
export type MarkerKind = "low" | "medium" | "high" | "repaired" | "claimed" | "disputed";

const C = { yellow: "#F5B800", black: "#0B0C0E", ivory: "#EBEAE5", grey: "#9D9F9C", danger: "#E5484D" };

export const MARKER_INNER: Record<MarkerKind, string> = {
  low: `<circle cx="12" cy="12" r="8" fill="${C.black}" stroke="${C.grey}" stroke-width="3"/><circle cx="12" cy="12" r="2" fill="${C.grey}"/>`,
  medium: `<path d="M12 2.5 L22.5 20.5 H1.5 Z" fill="${C.yellow}" stroke="${C.black}" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 9 V14.5" stroke="${C.black}" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="17.6" r="1.3" fill="${C.black}"/>`,
  high: `<circle cx="12" cy="12" r="11" fill="none" stroke="${C.danger}" stroke-width="1.2" opacity="0.7"/><circle cx="12" cy="12" r="8.5" fill="${C.danger}" stroke="${C.black}" stroke-width="1.5"/><path d="M12 7 V13" stroke="${C.black}" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="16.4" r="1.4" fill="${C.black}"/>`,
  repaired: `<circle cx="12" cy="12" r="9.5" fill="${C.ivory}" stroke="${C.black}" stroke-width="1.5"/><path d="M7.5 12.3 L10.6 15.3 L16.6 8.9" fill="none" stroke="${C.black}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,
  claimed: `<circle cx="12" cy="12" r="9.5" fill="${C.black}" stroke="${C.ivory}" stroke-width="2" stroke-dasharray="3 2.4"/><path d="M7.5 12.3 L10.6 15.3 L16.6 8.9" fill="none" stroke="${C.ivory}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  disputed: `<rect x="4" y="4" width="16" height="16" rx="1.5" transform="rotate(45 12 12)" fill="${C.yellow}" stroke="${C.black}" stroke-width="1.5"/><path d="M12 7.5 V13" stroke="${C.black}" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="16.2" r="1.3" fill="${C.black}"/>`,
};

export const MARKER_KINDS = Object.keys(MARKER_INNER) as MarkerKind[];

/** Full standalone SVG document for a marker, at `px` CSS pixels. */
export function markerSvg(kind: MarkerKind, px: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24">${MARKER_INNER[kind]}</svg>`;
}
