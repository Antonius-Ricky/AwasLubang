import { MARKER_INNER, MARKER_KINDS, type MarkerKind } from "./markerShapes";

/**
 * Marker language shared by map, route checker, panels and legends.
 * Each kind differs by SHAPE + ICON, not only by color:
 *
 *   low       grey hollow ring
 *   medium    yellow triangle with "!"
 *   high      red disc with "!" + pulsing ring (static outer ring for reduced motion)
 *   repaired  ivory disc with check (confirmed by citizens)
 *   claimed   hollow dashed ivory outline with check (agency claim, unconfirmed)
 *   disputed  yellow diamond with "!"
 */
export type { MarkerKind };

export const MARKER_LABELS: Record<MarkerKind, string> = {
  low: "Bahaya rendah",
  medium: "Bahaya sedang",
  high: "Bahaya tinggi",
  repaired: "Diperbaiki, dikonfirmasi warga",
  claimed: "Klaim diperbaiki, belum dikonfirmasi warga",
  disputed: "Disengketakan",
};

type Props = {
  kind: MarkerKind;
  size?: number;
  /** When true the marker is announced; otherwise it is decorative. */
  labelled?: boolean;
  /** Animate the high-danger ring (respects reduced motion via global CSS). */
  pulse?: boolean;
  className?: string;
};

export function HazardMarker({ kind, size = 24, labelled = false, pulse = true, className = "" }: Props) {
  const a11y = labelled
    ? ({ role: "img", "aria-label": MARKER_LABELS[kind] } as const)
    : ({ "aria-hidden": true } as const);

  return (
    <span className={`relative inline-flex shrink-0 ${className}`} style={{ width: size, height: size }} {...a11y}>
      {kind === "high" && pulse && (
        <span aria-hidden="true" className="absolute inset-0 animate-pulse-ring rounded-full border-2 border-danger" />
      )}
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        className="relative"
        focusable="false"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: MARKER_INNER[kind] }}
      />
    </span>
  );
}

/** Compact legend listing every marker kind. */
export function MarkerLegend({ className = "" }: { className?: string }) {
  return (
    <ul className={`grid gap-2 text-sm text-ivory sm:grid-cols-2 ${className}`} aria-label="Arti penanda">
      {MARKER_KINDS.map((k) => (
        <li key={k} className="flex items-center gap-2">
          <HazardMarker kind={k} size={20} pulse={false} />
          <span>{MARKER_LABELS[k]}</span>
        </li>
      ))}
    </ul>
  );
}
