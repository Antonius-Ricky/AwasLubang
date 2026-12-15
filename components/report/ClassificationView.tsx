import type { ClassificationResult } from "@/lib/types";
import { DAMAGE_LABEL, REPAIR_VERDICT_LABEL, SEVERITY_LABEL } from "@/lib/labels";
import { DangerBadge } from "./Badges";

/** "Analyzing" state: shown while classifyPhoto runs. Announced politely. */
export function AnalyzingNotice({ previewUrl, label = "Menganalisis foto…" }: { previewUrl?: string; label?: string }) {
  return (
    <div role="status" aria-live="polite" className="overflow-hidden rounded-sign border border-line bg-surface">
      {previewUrl && (
        <div className="relative bg-asphalt">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="" className="block h-auto w-full opacity-60" />
          <span aria-hidden="true" className="scan-line absolute inset-x-0 h-1 bg-signal" />
        </div>
      )}
      <p className="flex items-center gap-2 p-4 font-display text-lg font-bold uppercase text-ivory">
        <span aria-hidden="true" className="h-2.5 w-2.5 animate-pulse rounded-full bg-signal" />
        {label}
      </p>
    </div>
  );
}

/** Rejection pattern shared by the report flow and the fix-confirmation dialog. */
export function RejectionNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-sign border-2 border-ivory bg-surface p-4">
      <p className="flex items-center gap-2 font-display text-xl font-bold uppercase text-ivory">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M5 15L15 5" stroke="currentColor" strokeWidth="2" />
        </svg>
        Foto ditolak
      </p>
      <p className="mt-2 text-ivory">{message}.</p>
      <p className="mt-1 text-sm text-muted">Pastikan permukaan jalan terlihat jelas. Foto selfie, makanan, atau layar tidak bisa diproses.</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 inline-flex h-10 items-center rounded-sign bg-signal px-4 font-display font-bold uppercase text-asphalt hover:bg-ivory"
      >
        Coba foto lain
      </button>
    </div>
  );
}

/** Result card for an accepted damage photo. */
export function ClassificationResultCard({ result, previewUrl }: { result: ClassificationResult; previewUrl?: string }) {
  const primary = result.detections[0];
  // Nothing found: say so plainly. The report is still accepted and reviewed, because the
  // detector misses many real potholes (worst on distant shots).
  const nothingFound = !primary && !result.repair_verdict;
  return (
    <div role="status" aria-live="polite" className="overflow-hidden rounded-sign border border-line bg-surface">
      {previewUrl && (
        <div className="relative bg-asphalt">
          {/* Whole photo at its own shape, so the detection boxes (fractions of the photo) line up. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Foto yang kamu unggah" className="block h-auto w-full" />
          {result.detections.map((d, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="absolute border-2 border-signal"
              style={{ left: `${d.bbox[0] * 100}%`, top: `${d.bbox[1] * 100}%`, width: `${d.bbox[2] * 100}%`, height: `${d.bbox[3] * 100}%` }}
            >
              <span className="absolute -top-5 left-0 bg-signal px-1 font-mono text-[10px] font-bold uppercase text-asphalt">
                {DAMAGE_LABEL[d.type]} {Math.round(d.confidence * 100)}%
              </span>
            </span>
          ))}
        </div>
      )}
      <div className="space-y-3 p-4">
        {nothingFound ? (
          <p className="font-display text-xl font-bold uppercase text-ivory">Tidak ada kerusakan terdeteksi</p>
        ) : (
          <p className="font-display text-xl font-bold uppercase text-ivory">
            <span aria-hidden="true" className="text-signal">✓ </span>
            Terdeteksi: {primary ? DAMAGE_LABEL[primary.type] : "kerusakan jalan"}
          </p>
        )}
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-muted">Jenis</dt>
            <dd className="text-ivory">{primary ? DAMAGE_LABEL[primary.type] : nothingFound ? "Tidak ada" : "Belum jelas"}</dd>
          </div>
          <div>
            <dt className="text-muted">Keparahan</dt>
            <dd className="text-ivory">{nothingFound ? "–" : SEVERITY_LABEL[result.severity]}</dd>
          </div>
          <div>
            <dt className="text-muted">Keyakinan jalan</dt>
            <dd className="font-mono text-ivory">{Math.round(result.road_confidence * 100)}%</dd>
          </div>
        </dl>
        {!nothingFound && <DangerBadge level={result.danger_level} />}
        {nothingFound ? (
          <p className="rounded-sign border border-dashed border-signal p-2 text-sm text-ivory">
            Jalan di foto ini tampak baik. Kalau kamu yakin ada kerusakan yang terlewat, laporanmu tetap diterima dan akan
            ditinjau manual.
          </p>
        ) : result.needs_human_review && (
          <p className="rounded-sign border border-dashed border-signal p-2 text-sm text-ivory">
            Hasilnya belum meyakinkan, jadi laporanmu tetap diterima dan akan ditinjau manual. Tidak ada yang ditolak hanya
            karena ragu.
          </p>
        )}
        {result.repair_verdict && (
          <p className="text-sm text-ivory">
            Penilaian foto sesudah: <strong>{REPAIR_VERDICT_LABEL[result.repair_verdict]}</strong>
          </p>
        )}
      </div>
    </div>
  );
}
