import type { DamageType, DangerLevel, Report, ReportStatus, Severity } from "@/lib/types";
import { DAMAGE_LABEL, DANGER_LABEL, SEVERITY_LABEL, STATUS_LABEL } from "@/lib/labels";
import { HazardMarker, type MarkerKind } from "@/components/markers/HazardMarker";

/** Marker kind for a report: status overrides danger for repaired/claimed/disputed. */
export function markerKindFor(r: Pick<Report, "status" | "danger_level">): MarkerKind {
  if (r.status === "repaired") return "repaired";
  if (r.status === "repair_claimed") return "claimed";
  if (r.status === "disputed") return "disputed";
  return r.danger_level;
}

const base = "inline-flex items-center gap-1.5 rounded-sign px-2 py-0.5 text-xs font-semibold";

export function DangerBadge({ level }: { level: DangerLevel }) {
  // Red is used ONLY for the high-danger state.
  const tone =
    // Ivory text keeps AA contrast on every surface; red stays on the border + icon (danger state only).
    level === "high" ? "border border-danger text-ivory" : level === "medium" ? "border border-signal text-signal" : "border border-line text-muted";
  return (
    <span className={`${base} ${tone}`}>
      <HazardMarker kind={level} size={14} />
      {DANGER_LABEL[level]}
    </span>
  );
}

export function DamageBadge({ type, severity }: { type: DamageType; severity?: Severity }) {
  return (
    <span className={`${base} border border-line text-ivory`}>
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        {type === "pothole" ? (
          <ellipse cx="6" cy="7" rx="5" ry="3" fill="currentColor" />
        ) : (
          <path d="M1 6l3-2 2 3 2-3 3 2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        )}
      </svg>
      {DAMAGE_LABEL[type]}
      {severity && <span className="text-muted">· {SEVERITY_LABEL[severity]}</span>}
    </span>
  );
}

const STATUS_ICON: Partial<Record<ReportStatus, MarkerKind>> = {
  repaired: "repaired",
  repair_claimed: "claimed",
  disputed: "disputed",
};

/**
 * Staff confirmed the damage is real (lib/domain/staff.ts isVerified). Shown
 * next to the status, which no longer says "Terverifikasi" once repair work
 * starts. Only these reports rank regions on the leaderboard.
 */
export function VerifiedBadge() {
  return (
    <span className={`${base} border border-ivory text-ivory`}>
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2 6.5l2.5 2.5L10 3.5" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
      Terverifikasi
    </span>
  );
}

export function StatusBadge({ status, stale = false }: { status: ReportStatus; stale?: boolean }) {
  const icon = STATUS_ICON[status];
  const tone =
    status === "repaired"
      ? "bg-ivory text-asphalt"
      : status === "disputed"
        ? "border border-signal text-signal"
        : status === "repair_claimed" || status === "repair_reported"
          ? "border border-dashed border-ivory text-ivory"
          : "border border-line text-ivory";
  return (
    <span className={`${base} ${tone}`}>
      {icon ? (
        <HazardMarker kind={icon} size={14} />
      ) : (
        <span aria-hidden="true" className="h-2 w-2 rounded-full border border-current" />
      )}
      {stale ? "Klaim belum terverifikasi warga" : STATUS_LABEL[status]}
    </span>
  );
}
