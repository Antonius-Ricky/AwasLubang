"use client";

import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import type { CitizenVerdict, ClassificationResult, FixConfirmationResult, Report } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { classifyPhoto, validatePhoto } from "@/lib/api/classify";
import { FIX_CONFIRM_RADIUS_M, submitFixConfirmation } from "@/lib/api/reports";
import { distanceMeters, getCurrentPosition, type LatLng } from "@/lib/geo";
import { compressImage } from "@/lib/utils/image";
import { CITIZEN_VERDICT_LABEL, REPAIR_VERDICT_LABEL } from "@/lib/labels";
import { AnalyzingNotice, RejectionNotice } from "./ClassificationView";
import { MockClassifierRules } from "@/components/dev/MockClassifierRules";

export type FixDialogHandle = { open: () => void };

type Photo = { file: File; previewUrl: string; result: ClassificationResult };
type PhotoPhase =
  | { kind: "idle" }
  | { kind: "working"; previewUrl: string }
  | { kind: "rejected"; message: string }
  | { kind: "error"; message: string }
  | { kind: "done"; photo: Photo };
type GeoPhase = { kind: "idle" } | { kind: "locating" } | { kind: "error"; message: string } | { kind: "done"; pos: LatLng; distance: number; simulated?: boolean };

/**
 * Citizen fix confirmation:
 *   1. "after" photo, classified with context "fix_confirmation" (non-road photos are rejected)
 *   2. location check: must be within 30 m of the report (Turf), otherwise blocked with an explanation
 *   3. "Sudah diperbaiki" / "Masih rusak". If it contradicts the photo verdict, it is still sent but
 *      flagged for human review and does not count until reviewed.
 * The service re-checks everything server-side.
 */
export const FixConfirmationDialog = forwardRef<FixDialogHandle, { report: Report; onUpdated: (r: Report) => void }>(
  function FixConfirmationDialog({ report, onUpdated }, ref) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const [photo, setPhoto] = useState<PhotoPhase>({ kind: "idle" });
    const [geo, setGeo] = useState<GeoPhase>({ kind: "idle" });
    const [verdict, setVerdict] = useState<CitizenVerdict | null>(null);
    const [sending, setSending] = useState(false);
    const [result, setResult] = useState<FixConfirmationResult | null>(null);
    const [sendError, setSendError] = useState<string | null>(null);

    const reset = () => {
      setPhoto({ kind: "idle" });
      setGeo({ kind: "idle" });
      setVerdict(null);
      setResult(null);
      setSendError(null);
    };

    useImperativeHandle(ref, () => ({
      open: () => {
        reset();
        dialogRef.current?.showModal();
      },
    }));

    const close = () => dialogRef.current?.close();
    const titleId = `fix-title-${report.id}`;

    async function onFile(file: File | undefined) {
      if (!file) return;
      const invalid = validatePhoto(file);
      if (invalid) return setPhoto({ kind: "error", message: invalid });
      const compressed = await compressImage(file);
      const previewUrl = URL.createObjectURL(compressed);
      setPhoto({ kind: "working", previewUrl });
      try {
        const res = await classifyPhoto(compressed, "fix_confirmation");
        if (!res.is_road) setPhoto({ kind: "rejected", message: res.rejection_reason ?? "Foto ini tidak terdeteksi sebagai jalan" });
        else setPhoto({ kind: "done", photo: { file: compressed, previewUrl, result: res } });
      } catch (e) {
        setPhoto({ kind: "error", message: e instanceof Error ? e.message : "Analisis foto gagal." });
      }
    }

    async function locate() {
      setGeo({ kind: "locating" });
      try {
        const p = await getCurrentPosition();
        setGeo({ kind: "done", pos: p, distance: Math.round(distanceMeters(p, report)) });
      } catch (e) {
        setGeo({ kind: "error", message: e instanceof Error ? e.message : "Lokasi tidak bisa didapat." });
      }
    }

    function simulate(offsetM: number) {
      // ~1e-5 deg lat ≈ 1.1 m
      const pos = { lat: report.lat + (offsetM / 111_000), lng: report.lng };
      setGeo({ kind: "done", pos, distance: Math.round(distanceMeters(pos, report)), simulated: true });
    }

    async function send() {
      if (photo.kind !== "done" || geo.kind !== "done" || !verdict) return;
      setSending(true);
      setSendError(null);
      try {
        const res = await submitFixConfirmation(report.id, {
          photo: photo.photo.file,
          photoName: photo.photo.file.name,
          verdict,
          position: geo.pos,
        });
        setResult(res);
        if (res.ok) onUpdated(res.report);
      } catch (e) {
        setSendError(e instanceof Error ? e.message : "Gagal mengirim. Coba lagi.");
      } finally {
        setSending(false);
      }
    }

    const inRange = geo.kind === "done" && geo.distance <= FIX_CONFIRM_RADIUS_M;
    const photoVerdict = photo.kind === "done" ? photo.photo.result.repair_verdict ?? "unclear" : null;
    const mismatch = photoVerdict && verdict && photoVerdict !== "unclear" && photoVerdict !== verdict;
    const canSend = photo.kind === "done" && inRange && verdict !== null && !sending;

    return (
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="m-auto max-h-[92dvh] w-[min(36rem,calc(100vw-1rem))] overflow-y-auto rounded-sign border border-line bg-asphalt p-0 text-ivory backdrop:bg-black/75"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-asphalt px-4 py-3">
          <h2 id={titleId} className="text-2xl">
            Konfirmasi perbaikan
          </h2>
          <button type="button" onClick={close} className="inline-flex h-9 w-9 items-center justify-center rounded-sign border border-line hover:border-signal">
            <span className="sr-only">Tutup</span>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2.2" />
            </svg>
          </button>
        </div>

        <div className="space-y-6 p-4">
          {result ? (
            <ResultView result={result} onClose={close} onRetry={reset} />
          ) : report.confirmed_by_me ? (
            <div role="status" className="rounded-sign border border-line bg-surface p-4">
              <p className="font-semibold">Kamu sudah mengirim konfirmasi untuk laporan ini.</p>
              <p className="mt-1 text-sm text-muted">Satu perangkat, satu konfirmasi. Ajak warga lain yang lewat untuk ikut mengonfirmasi.</p>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted">
                Butuh 2 warga berbeda agar laporan dihitung diperbaiki. Konfirmasi hanya bisa dikirim dari lokasi (radius {FIX_CONFIRM_RADIUS_M} m).
              </p>

              {/* 1. Photo */}
              <section aria-labelledby="fx-1" className="space-y-3">
                <h3 id="fx-1" className="text-xl">
                  <span className="font-mono text-signal">1</span> Foto kondisi sekarang
                </h3>
                <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void onFile(e.target.files?.[0])} />
                {photo.kind === "idle" && (
                  <button type="button" onClick={() => fileRef.current?.click()} className="h-11 rounded-sign bg-signal px-4 font-display font-bold uppercase text-asphalt hover:bg-ivory">
                    Ambil / pilih foto sesudah
                  </button>
                )}
                {photo.kind === "working" && <AnalyzingNotice previewUrl={photo.previewUrl} label="Menilai foto sesudah…" />}
                {photo.kind === "rejected" && <RejectionNotice message={photo.message} onRetry={() => setPhoto({ kind: "idle" })} />}
                {photo.kind === "error" && (
                  <p role="alert" className="text-sm">
                    {photo.message}{" "}
                    <button type="button" className="text-signal underline" onClick={() => setPhoto({ kind: "idle" })}>
                      Coba lagi
                    </button>
                  </p>
                )}
                {photo.kind === "done" && (
                  <div role="status" aria-live="polite" className="flex gap-3 rounded-sign border border-line bg-surface p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.photo.previewUrl} alt="Foto sesudah yang kamu unggah" className="h-20 w-28 rounded-sign object-cover" />
                    <div className="text-sm">
                      <p className="font-semibold">Penilaian foto: {REPAIR_VERDICT_LABEL[photoVerdict ?? "unclear"]}</p>
                      {photo.photo.result.needs_human_review && <p className="text-muted">Akan ditinjau manual sebelum dihitung.</p>}
                      <button type="button" className="mt-1 text-signal underline underline-offset-4" onClick={() => setPhoto({ kind: "idle" })}>
                        Ganti foto
                      </button>
                    </div>
                  </div>
                )}
                <MockClassifierRules context="fix_confirmation" />
              </section>

              {/* 2. Location */}
              <section aria-labelledby="fx-2" className="space-y-3">
                <h3 id="fx-2" className="text-xl">
                  <span className="font-mono text-signal">2</span> Cek lokasi
                </h3>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={locate} disabled={geo.kind === "locating"} className="h-11 rounded-sign border-2 border-ivory px-4 font-display font-bold uppercase hover:border-signal hover:text-signal disabled:opacity-60">
                    {geo.kind === "locating" ? "Mencari lokasi…" : "Cek lokasi saya"}
                  </button>
                  {USE_MOCK && (
                    <>
                      <button type="button" onClick={() => simulate(6)} className="h-11 rounded-sign border-2 border-dashed border-muted px-3 font-mono text-xs uppercase text-muted hover:text-ivory">
                        Dev: di lokasi (6 m)
                      </button>
                      <button type="button" onClick={() => simulate(120)} className="h-11 rounded-sign border-2 border-dashed border-muted px-3 font-mono text-xs uppercase text-muted hover:text-ivory">
                        Dev: 120 m jauhnya
                      </button>
                    </>
                  )}
                </div>
                <div aria-live="polite">
                  {geo.kind === "error" && <p className="text-sm">{geo.message}</p>}
                  {geo.kind === "done" &&
                    (inRange ? (
                      <p className="flex items-center gap-2 text-sm">
                        <span aria-hidden="true" className="text-signal">✓</span> Kamu sekitar <span className="font-mono">{geo.distance} m</span> dari titik laporan.
                        {geo.simulated && <span className="text-muted">(simulasi)</span>}
                      </p>
                    ) : (
                      <p className="rounded-sign border border-line border-l-4 border-l-signal bg-surface p-3 text-sm">
                        Kamu berada sekitar <span className="font-mono">{geo.distance.toLocaleString("id-ID")} m</span> dari titik laporan. Konfirmasi
                        hanya bisa dikirim dalam radius {FIX_CONFIRM_RADIUS_M} m, supaya yang menilai benar-benar melihat langsung.
                      </p>
                    ))}
                </div>
              </section>

              {/* 3. Verdict */}
              <fieldset className="space-y-3">
                <legend className="mb-3 font-display text-xl font-extrabold uppercase">
                  <span className="font-mono text-signal">3</span> Kondisinya sekarang?
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(["repaired", "still_damaged"] as CitizenVerdict[]).map((v) => (
                    <label key={v} className="cursor-pointer">
                      <input type="radio" name={`verdict-${report.id}`} checked={verdict === v} onChange={() => setVerdict(v)} className="peer sr-only" />
                      <span className="flex h-14 items-center justify-center gap-2 rounded-sign border-2 border-line font-display text-lg font-bold uppercase peer-checked:border-signal peer-checked:bg-signal peer-checked:text-asphalt peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-signal">
                        {v === "repaired" ? "✓" : "✕"} {CITIZEN_VERDICT_LABEL[v]}
                      </span>
                    </label>
                  ))}
                </div>
                {mismatch && (
                  <p role="status" className="rounded-sign border border-dashed border-signal p-3 text-sm">
                    Pilihanmu tidak cocok dengan isi foto ({REPAIR_VERDICT_LABEL[photoVerdict!].toLowerCase()}). Tetap bisa dikirim, tapi akan
                    ditinjau manual dulu dan belum dihitung.
                  </p>
                )}
              </fieldset>

              {sendError && (
                <p role="alert" className="text-sm">
                  {sendError}
                </p>
              )}
              <button
                type="button"
                onClick={send}
                disabled={!canSend}
                aria-busy={sending}
                className="h-12 w-full rounded-sign bg-signal font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sending ? "Mengirim…" : "Kirim konfirmasi"}
              </button>
              {!canSend && !sending && (
                <p className="text-center text-xs text-muted">
                  {photo.kind !== "done" ? "Unggah foto sesudah dulu." : !inRange ? "Lokasi belum dicek atau terlalu jauh." : "Pilih kondisinya sekarang."}
                </p>
              )}
            </>
          )}
        </div>
      </dialog>
    );
  },
);

function ResultView({ result, onClose, onRetry }: { result: FixConfirmationResult; onClose: () => void; onRetry: () => void }) {
  if (result.ok) {
    return (
      <div role="status" aria-live="assertive" className="space-y-3">
        <p className="font-display text-2xl font-bold uppercase">{result.counted ? "Konfirmasi tercatat" : "Diterima, menunggu tinjauan"}</p>
        <p>{result.message}</p>
        <button type="button" onClick={onClose} className="h-11 rounded-sign bg-signal px-4 font-display font-bold uppercase text-asphalt hover:bg-ivory">
          Selesai
        </button>
      </div>
    );
  }
  if (result.code === "not_road") {
    return <RejectionNotice message={result.message} onRetry={onRetry} />;
  }
  return (
    <div role="alert" className="space-y-3">
      <p className="font-display text-2xl font-bold uppercase">{result.code === "too_far" ? "Terlalu jauh dari lokasi" : "Belum bisa dikirim"}</p>
      <p>{result.message}</p>
      <div className="flex gap-2">
        {result.code === "too_far" && (
          <button type="button" onClick={onRetry} className="h-11 rounded-sign border-2 border-ivory px-4 font-display font-bold uppercase hover:border-signal">
            Coba lagi
          </button>
        )}
        <button type="button" onClick={onClose} className="h-11 rounded-sign bg-signal px-4 font-display font-bold uppercase text-asphalt hover:bg-ivory">
          Tutup
        </button>
      </div>
    </div>
  );
}
