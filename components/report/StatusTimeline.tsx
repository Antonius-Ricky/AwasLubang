import type { Report } from "@/lib/types";
import { buildTimeline, type TimelineKind } from "@/lib/domain/timeline";
import { formatDate, relativeDays } from "@/lib/utils/days";

const DOT: Record<TimelineKind, { shape: string; label: string }> = {
  reported: { shape: "bg-ivory", label: "Laporan" },
  review: { shape: "border-2 border-dashed border-muted", label: "Tinjauan" },
  verified: { shape: "bg-ivory", label: "Verifikasi" },
  in_repair: { shape: "bg-signal", label: "Perbaikan" },
  claim: { shape: "border-2 border-dashed border-ivory bg-asphalt", label: "Klaim" },
  confirm_repaired: { shape: "bg-ivory rotate-45 rounded-none", label: "Konfirmasi" },
  confirm_still_damaged: { shape: "bg-signal rotate-45 rounded-none", label: "Bantahan" },
  confirm_pending: { shape: "border-2 border-dashed border-signal rotate-45 rounded-none", label: "Ditinjau" },
  disputed: { shape: "bg-signal rotate-45 rounded-none", label: "Sengketa" },
  repaired: { shape: "bg-ivory", label: "Selesai" },
  waiting: { shape: "border-2 border-line", label: "Berikutnya" },
};

export function StatusTimeline({ report, now = Date.now() }: { report: Report; now?: number }) {
  const events = buildTimeline(report);
  return (
    <ol className="relative space-y-4 border-l-2 border-line pl-5" aria-label="Riwayat status">
      {events.map((e, i) => (
        <li key={`${e.kind}-${i}`} className="relative">
          <span aria-hidden="true" className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full ${DOT[e.kind].shape}`} />
          <p className={`font-semibold ${e.kind === "waiting" ? "text-muted" : "text-ivory"}`}>
            {e.kind === "repaired" && <span aria-hidden="true">✓ </span>}
            {e.title}
          </p>
          {e.at && (
            <p className="font-mono text-xs text-muted">
              <time dateTime={e.at}>{formatDate(e.at)}</time> · {relativeDays(e.at, now)}
            </p>
          )}
          {e.detail && <p className="mt-0.5 text-sm text-muted">{e.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
