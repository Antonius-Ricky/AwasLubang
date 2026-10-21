"use client";

import { useRef, useState } from "react";
import type { ClassificationResult } from "@/lib/types";
import { classifyPhoto, validatePhoto } from "@/lib/api/classify";
import { compressImage, formatBytes } from "@/lib/utils/image";
import { AnalyzingNotice, ClassificationResultCard, RejectionNotice } from "@/components/report/ClassificationView";
import { MockClassifierRules } from "@/components/dev/MockClassifierRules";
import { ErrorState } from "@/components/ui/States";

export type AcceptedPhoto = { file: File; previewUrl: string; classification: ClassificationResult };

type Phase =
  | { kind: "idle" }
  | { kind: "working"; previewUrl: string }
  | { kind: "rejected"; previewUrl: string; message: string }
  | { kind: "error"; message: string; file?: File }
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
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  async function handle(file: File) {
    const invalid = validatePhoto(file);
    if (invalid) {
      setPhase({ kind: "error", message: invalid });
      return;
    }
    const compressed = await compressImage(file);
    setSizeNote(compressed !== file ? `Dikompres: ${formatBytes(file.size)} → ${formatBytes(compressed.size)}` : null);
    const previewUrl = URL.createObjectURL(compressed);
    setPhase({ kind: "working", previewUrl });
    onAccepted(null);
    try {
      const result = await classifyPhoto(compressed, "report");
      if (!result.is_road) {
        setPhase({ kind: "rejected", previewUrl, message: result.rejection_reason ?? "Foto ini tidak terdeteksi sebagai jalan" });
        return;
      }
      const photo = { file: compressed, previewUrl, classification: result };
      setPhase({ kind: "done", photo });
      onAccepted(photo);
    } catch (e) {
      setPhase({ kind: "error", message: e instanceof Error ? e.message : "Analisis foto gagal.", file: compressed });
    }
  }

  const pickAgain = () => {
    setPhase({ kind: "idle" });
    onAccepted(null);
  };

  const onFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void handle(f);
  };

  return (
    <div className="space-y-4">
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFiles(e.target.files)} />
      <input ref={galleryRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/svg+xml" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFiles(e.target.files)} />

      {phase.kind === "idle" && (
        <div
          className="rounded-sign border-2 border-dashed border-line p-6 text-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onFiles(e.dataTransfer.files);
          }}
        >
          <p className="font-display text-2xl font-bold uppercase text-ivory">Foto kerusakannya</p>
          <p className="mt-1 text-muted">Dari dekat, permukaan jalan terlihat jelas. JPG, PNG, WEBP, atau HEIC, maks 10 MB.</p>
          <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
            <button type="button" onClick={() => cameraRef.current?.click()} className="h-12 rounded-sign bg-signal px-5 font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory">
              Ambil foto
            </button>
            <button type="button" onClick={() => galleryRef.current?.click()} className="h-12 rounded-sign border-2 border-ivory px-5 font-display text-lg font-bold uppercase text-ivory hover:border-signal hover:text-signal">
              Pilih dari galeri
            </button>
          </div>
          <p className="mt-3 hidden text-sm text-muted sm:block">Atau seret foto ke sini.</p>
        </div>
      )}

      {phase.kind === "working" && <AnalyzingNotice previewUrl={phase.previewUrl} />}

      {phase.kind === "rejected" && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={phase.previewUrl} alt="Foto yang ditolak" className="aspect-[4/3] w-full rounded-sign object-cover opacity-50" />
          <RejectionNotice message={phase.message} onRetry={pickAgain} />
        </>
      )}

      {phase.kind === "error" && (
        <ErrorState message={phase.message} onRetry={phase.file ? () => void handle(phase.file!) : pickAgain} />
      )}

      {phase.kind === "done" && (
        <>
          <ClassificationResultCard result={phase.photo.classification} previewUrl={phase.photo.previewUrl} />
          {sizeNote && <p className="font-mono text-xs text-muted">{sizeNote}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onNext} className="h-12 rounded-sign bg-signal px-5 font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory">
              Lanjut: tandai lokasi
            </button>
            <button type="button" onClick={pickAgain} className="h-12 rounded-sign border border-line px-4 font-display font-bold uppercase text-ivory hover:border-signal">
              Ganti foto
            </button>
          </div>
        </>
      )}

      <MockClassifierRules context="report" />
    </div>
  );
}
