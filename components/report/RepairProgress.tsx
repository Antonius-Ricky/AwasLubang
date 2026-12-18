import type { Report } from "@/lib/types";

/**
 * "1 dari 2 konfirmasi warga" meter. Each slot is an icon (check / empty),
 * plus separate counts for "masih rusak" and confirmations under review.
 */
export function RepairProgress({ report }: { report: Report }) {
  const { repaired, still_damaged, pending_review, required } = report.repair_progress;
  const done = report.status === "repaired";
  const shown = Math.min(repaired, required);

  return (
    <div>
      <div className="flex items-center gap-3">
        <ul className="flex gap-1.5" aria-hidden="true">
          {Array.from({ length: required }, (_, i) => (
            <li
              key={i}
              className={`flex h-8 w-8 items-center justify-center rounded-sign border-2 ${
                i < shown ? "border-ivory bg-ivory text-asphalt" : "border-dashed border-line text-line"
              }`}
            >
              <svg width="16" height="16" viewBox="0 0 16 16">
                {i < shown ? (
                  <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.4" />
                ) : (
                  <circle cx="8" cy="8" r="2" fill="currentColor" />
                )}
              </svg>
            </li>
          ))}
        </ul>
        <p className="font-semibold text-ivory">
          <span className="font-mono">{shown}</span> dari <span className="font-mono">{required}</span> konfirmasi warga
          {done && <span className="text-muted"> · selesai</span>}
          {report.status === "repair_reported" && <span className="text-muted"> · menunggu verifikasi moderator</span>}
        </p>
      </div>
      {(still_damaged > 0 || pending_review > 0) && (
        <ul className="mt-2 space-y-1 text-sm text-muted">
          {still_damaged > 0 && (
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rotate-45 bg-signal" />
              <span>
                <span className="font-mono text-ivory">{still_damaged}</span> warga bilang masih rusak
                {report.status === "repair_claimed" && still_damaged < required && ` (${required} = disengketakan)`}
              </span>
            </li>
          )}
          {pending_review > 0 && (
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rotate-45 border-2 border-dashed border-signal" />
              <span>
                <span className="font-mono text-ivory">{pending_review}</span> konfirmasi menunggu tinjauan manual, belum dihitung
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
