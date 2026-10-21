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
export type MarkerKind = "low" | "medium" | "high" | "repaired" | "claimed" | "disputed";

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
  className?: string;
};

export function HazardMarker({ kind, size = 24, labelled = false, className = "" }: Props) {
  const a11y = labelled
    ? ({ role: "img", "aria-label": MARKER_LABELS[kind] } as const)
    : ({ "aria-hidden": true } as const);

  return (
    <span className={`relative inline-flex shrink-0 ${className}`} style={{ width: size, height: size }} {...a11y}>
      {kind === "high" && (
        <span aria-hidden="true" className="absolute inset-0 animate-pulse-ring rounded-full border-2 border-danger" />
      )}
      <svg viewBox="0 0 24 24" width={size} height={size} className="relative" focusable="false" aria-hidden="true">
        <MarkerShape kind={kind} />
      </svg>
    </span>
  );
}

function MarkerShape({ kind }: { kind: MarkerKind }) {
  switch (kind) {
    case "low":
      return (
        <>
          <circle cx="12" cy="12" r="8" fill="var(--black)" stroke="var(--grey)" strokeWidth="3" />
          <circle cx="12" cy="12" r="2" fill="var(--grey)" />
        </>
      );
    case "medium":
      return (
        <>
          <path d="M12 2.5 L22.5 20.5 H1.5 Z" fill="var(--yellow)" stroke="var(--black)" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M12 9 V14.5" stroke="var(--black)" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="12" cy="17.6" r="1.3" fill="var(--black)" />
        </>
      );
    case "high":
      return (
        <>
          <circle cx="12" cy="12" r="11" fill="none" stroke="var(--danger)" strokeWidth="1.2" opacity="0.7" />
          <circle cx="12" cy="12" r="8.5" fill="var(--danger)" stroke="var(--black)" strokeWidth="1.5" />
          <path d="M12 7 V13" stroke="var(--black)" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="12" cy="16.4" r="1.4" fill="var(--black)" />
        </>
      );
    case "repaired":
      return (
        <>
          <circle cx="12" cy="12" r="9.5" fill="var(--ivory)" stroke="var(--black)" strokeWidth="1.5" />
          <path d="M7.5 12.3 L10.6 15.3 L16.6 8.9" fill="none" stroke="var(--black)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case "claimed":
      return (
        <>
          <circle cx="12" cy="12" r="9.5" fill="var(--black)" stroke="var(--ivory)" strokeWidth="2" strokeDasharray="3 2.4" />
          <path d="M7.5 12.3 L10.6 15.3 L16.6 8.9" fill="none" stroke="var(--ivory)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case "disputed":
      return (
        <>
          <rect x="4" y="4" width="16" height="16" rx="1.5" transform="rotate(45 12 12)" fill="var(--yellow)" stroke="var(--black)" strokeWidth="1.5" />
          <path d="M12 7.5 V13" stroke="var(--black)" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="12" cy="16.2" r="1.3" fill="var(--black)" />
        </>
      );
  }
}

/** Compact legend listing every marker kind. */
export function MarkerLegend({ className = "" }: { className?: string }) {
  const kinds = Object.keys(MARKER_LABELS) as MarkerKind[];
  return (
    <ul className={`grid gap-2 text-sm text-ivory sm:grid-cols-2 ${className}`} aria-label="Arti penanda">
      {kinds.map((k) => (
        <li key={k} className="flex items-center gap-2">
          <HazardMarker kind={k} size={20} />
          <span>{MARKER_LABELS[k]}</span>
        </li>
      ))}
    </ul>
  );
}
