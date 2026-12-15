"use client";

import { useRef, useState } from "react";
import type { CaptureFix, ClassificationResult } from "@/lib/types";
import { classifyPhoto, validatePhoto } from "@/lib/api/classify";
import { compressImage, formatBytes } from "@/lib/utils/image";
import { AnalyzingNotice, ClassificationResultCard, RejectionNotice } from "@/components/report/ClassificationView";
import { MockClassifierRules } from "@/components/dev/MockClassifierRules";
import { ErrorState } from "@/components/ui/States";
import { CameraCapture, DEV_FILE_PICKER, devCaptureFix, formatStamp } from "@/components/report/CameraCapture";

export type AcceptedPhoto = { file: File; previewUrl: string; classification: ClassificationResult; capture: CaptureFix };

type Phase =
  | { kind: "idle" }
  | { kind: "camera" }
  | { kind: "working"; previewUrl: string }
  | { kind: "rejected"; previewUrl: string; message: string }
  | { kind: "error"; message: string; file?: File; capture?: CaptureFix }
  | { kind: "done"; photo: AcceptedPhoto };

export function PhotoStep({
  accepted,
  onAccepted,
  onNext,
}: {
  accepted: AcceptedPhoto | null;
  onAccepted: (p: AcceptedPhoto | null) => void;
  onNext: () => void;
}) {
  const [phase, setPhase] = useState<Phase>(accepted ? { kind: "done", photo: accepted } : { kind: "idle" });
  const [sizeNote, setSizeNote] = useState<string | null>(null);
  const devFileRef = useRef<HTMLInputElement>(null);

  // `capture` may still be pending (the dev picker waits for GPS): the analyzing screen shows
  // first, so the slow steps (GPS, compression, model) all happen behind the loading state.
  async function handle(file: File, captureOrPending: CaptureFix | Promise<CaptureFix>) {
    const invalid = validatePhoto(file);
    if (invalid) {
      setPhase({ kind: "error", message: invalid });
      return;
    }
    const originalUrl = URL.createObjectURL(file);
    setPhase({ kind: "working", previewUrl: originalUrl });
    onAccepted(null);
    const [capture, compressed] = await Promise.all([captureOrPending, compressImage(file)]);
    setSizeNote(compressed !== file ? `Dikompres: ${formatBytes(file.size)} → ${formatBytes(compressed.size)}` : null);
    const previewUrl = compressed === file ? originalUrl : URL.createObjectURL(compressed);
    if (previewUrl !== originalUrl) URL.revokeObjectURL(originalUrl);
    try {
      const result = await classifyPhoto(compressed, "report");
      if (!result.is_road) {
        setPhase({ kind: "rejected", previewUrl, message: result.rejection_reason ?? "Foto ini tidak terdeteksi sebagai jalan" });
        return;
      }
      const photo = { file: compressed, previewUrl, classification: result, capture };
      setPhase({ kind: "done", photo });
      onAccepted(photo);
    } catch (e) {
      setPhase({ kind: "error", message: e instanceof Error ? e.message : "Analisis foto gagal.", file: compressed, capture });
    }
  }

  const pickAgain = () => {
    setPhase({ kind: "idle" });
    onAccepted(null);
  };

  const onDevFile = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void handle(f, devCaptureFix());
  };

  return (
    <div className="space-y-4">
      {phase.kind === "idle" && (
        <div className="rounded-sign border-2 border-dashed border-line p-6 text-center">
          <p className="font-display text-2xl font-bold uppercase text-ivory">Foto kerusakannya di lokasi</p>
          <p className="mt-1 text-muted">
            Foto diambil langsung dengan kamera di halaman ini, bukan dari galeri. Lokasi GPS dan waktu memotret tercatat otomatis, jadi
            laporanmu tidak bisa dibantah sebagai foto lama atau salah lokasi.
          </p>
          <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
            <button type="button" onClick={() => setPhase({ kind: "camera" })} className="h-12 rounded-sign bg-signal px-5 font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory">
              Buka kamera
            </button>
            {DEV_FILE_PICKER && (
              <>
                <input ref={devFileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void onDevFile(e.target.files)} />
                <button
                  type="button"
                  onClick={() => devFileRef.current?.click()}
                  className="h-12 rounded-sign border-2 border-dashed border-muted px-3 font-mono text-xs uppercase text-muted hover:text-ivory"
                  title="Hanya di next dev: classifier tiruan membaca nama file"
                >
                  Dev: pilih file
                </button>
              </>
            )}
          </div>
          <p className="mt-3 text-sm text-muted">Butuh izin kamera dan lokasi. Dari dekat, permukaan jalan terlihat jelas.</p>
        </div>
      )}

      {phase.kind === "camera" && <CameraCapture onCapture={(file, fix) => void handle(file, fix)} onCancel={pickAgain} />}

      {phase.kind === "working" && <AnalyzingNotice previewUrl={phase.previewUrl} />}

      {phase.kind === "rejected" && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={phase.previewUrl} alt="Foto yang ditolak" className="block h-auto w-full rounded-sign opacity-50" />
          <RejectionNotice message={phase.message} onRetry={pickAgain} />
        </>
      )}

      {phase.kind === "error" && (
        <ErrorState message={phase.message} onRetry={phase.file && phase.capture ? () => void handle(phase.file!, phase.capture!) : pickAgain} />
      )}

      {phase.kind === "done" && (
        <>
          <ClassificationResultCard result={phase.photo.classification} previewUrl={phase.photo.previewUrl} />
          <p className="font-mono text-xs text-signal">
            Difoto di lokasi: {formatStamp(phase.photo.capture.takenAt, phase.photo.capture.lat, phase.photo.capture.lng, phase.photo.capture.accuracy)}
          </p>
          {sizeNote && <p className="font-mono text-xs text-muted">{sizeNote}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onNext} className="h-12 rounded-sign bg-signal px-5 font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory">
              Lanjut: tandai lokasi
            </button>
            <button type="button" onClick={pickAgain} className="h-12 rounded-sign border border-line px-4 font-display font-bold uppercase text-ivory hover:border-signal">
              Foto ulang
            </button>
          </div>
        </>
      )}

      <MockClassifierRules context="report" />
    </div>
  );
}
