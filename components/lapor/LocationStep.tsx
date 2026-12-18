"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CaptureFix, DamageType, Region, Report } from "@/lib/types";
import { findDuplicateReports, DUPLICATE_RADIUS_M } from "@/lib/api/reports";
import { MAX_PIN_FROM_CAPTURE_M, PIN_TOO_FAR_MESSAGE, pinDistanceFromCaptureM } from "@/lib/domain/captureProof";
import { resolveRegion } from "@/lib/api/regions";
import { LazyPinPicker, type LatLng, type PinPickerHandle } from "@/components/map/LazyPinPicker";
import { ReportCard } from "@/components/report/ReportCard";
import { useSupportStore } from "@/lib/state/supportStore";

/** `notDuplicate`: the citizen saw the open reports nearby and said this is a different hole (sent to the server). */
export type PlacedPin = { position: LatLng; accuracy: number | null; region: Region | null; notDuplicate?: boolean };

/**
 * The pin starts where the in-app camera took the photo and may be moved at
 * most MAX_PIN_FROM_CAPTURE_M from there (lib/domain/captureProof.ts), onto
 * the hole itself. The server enforces the same limit.
 */
export function LocationStep({
  value,
  onChange,
  capture,
  damageType,
  onBack,
  onNext,
}: {
  value: PlacedPin | null;
  onChange: (v: PlacedPin) => void;
  capture: CaptureFix;
  damageType: DamageType;
  onBack: () => void;
  onNext: () => void;
}) {
  const [regionLoading, setRegionLoading] = useState(false);
  const [dupes, setDupes] = useState<Report[] | null>(null);
  const [dupeLoading, setDupeLoading] = useState(false);
  const [ignoreDupes, setIgnoreDupes] = useState(false);
  const pickerRef = useRef<PinPickerHandle>(null);
  const supports = useSupportStore((s) => s.entries);

  const pos = value?.position ?? null;
  const capturePoint = { lat: capture.lat, lng: capture.lng };
  const captureAccuracy = Math.round(capture.accuracy);
  const fromCaptureM = pos ? Math.round(pinDistanceFromCaptureM({ capture_lat: capture.lat, capture_lng: capture.lng }, pos)) : 0;
  const tooFar = fromCaptureM > MAX_PIN_FROM_CAPTURE_M;

  function setPosition(p: LatLng, accuracy: number | null = null) {
    onChange({ position: p, accuracy, region: value?.region ?? null });
  }

  // First visit: put the pin where the photo was taken.
  useEffect(() => {
    if (!value) setPosition(capturePoint, captureAccuracy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Region + duplicate lookup after the pin settles.
  const key = pos ? `${pos.lat.toFixed(6)},${pos.lng.toFixed(6)}` : "";
  useEffect(() => {
    if (!pos) return;
    let alive = true;
    const t = window.setTimeout(async () => {
      setRegionLoading(true);
      setDupeLoading(true);
      setIgnoreDupes(false);
      try {
        const [region, found] = await Promise.all([resolveRegion(pos.lat, pos.lng), findDuplicateReports(pos.lat, pos.lng, damageType)]);
        if (!alive) return;
        onChange({ position: pos, accuracy: value?.accuracy ?? null, region });
        setDupes(found);
      } catch {
        if (alive) setDupes([]);
      } finally {
        if (alive) {
          setRegionLoading(false);
          setDupeLoading(false);
        }
      }
    }, 450);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, damageType]);


  const supportedExisting = dupes?.find((d) => supports[d.id]?.active ?? d.upvoted_by_me);
  const blockingDupes = Boolean(dupes?.length) && !ignoreDupes;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setPosition(capturePoint, captureAccuracy)}
          className="inline-flex h-11 items-center gap-2 rounded-sign bg-signal px-4 font-display font-bold uppercase text-asphalt hover:bg-ivory"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="3" fill="currentColor" />
            <path d="M8 0v3M8 13v3M0 8h3M13 8h3" stroke="currentColor" strokeWidth="2" />
          </svg>
          Kembali ke titik foto
        </button>
        <button
          type="button"
          onClick={() => pickerRef.current?.pinToCenter()}
          className="h-11 rounded-sign border border-line px-3 font-display font-bold uppercase text-ivory hover:border-signal"
        >
          Taruh pin di tengah peta
        </button>
      </div>

      <p className="text-sm text-muted">
        Lokasi terkunci ke titik foto diambil (GPS ±{captureAccuracy} m). Geser pin tepat ke lubangnya, paling jauh {MAX_PIN_FROM_CAPTURE_M} m.
      </p>

      {tooFar && (
        <p role="alert" className="rounded-sign border-2 border-signal p-3 text-sm text-ivory">
          {PIN_TOO_FAR_MESSAGE} Pin sekarang {fromCaptureM} m dari titik foto. Tekan &quot;Kembali ke titik foto&quot;, atau foto ulang di lokasi lubangnya.
        </p>
      )}

      <div className="h-72 overflow-hidden rounded-sign border border-line sm:h-96">
        <LazyPinPicker
          value={pos}
          onChange={(p) => setPosition(p)}
          fallbackCenter={capturePoint}
          accuracyM={value?.accuracy}
          handleRef={pickerRef}
          label="Peta lokasi kerusakan. Klik peta atau geser pin. Pengguna keyboard: geser peta dengan tombol panah lalu pilih Taruh pin di tengah peta."
        />
      </div>

      <div aria-live="polite" className="rounded-sign border border-line bg-surface p-3 text-sm">
        {!pos ? (
          <p className="text-muted">Belum ada pin. Tekan &quot;Kembali ke titik foto&quot;.</p>
        ) : (
          <dl className="grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-muted">Koordinat</dt>
              <dd className="font-mono text-ivory">
                {pos.lat.toFixed(6)}, {pos.lng.toFixed(6)}
                {value?.accuracy ? <span className="text-muted"> (±{value.accuracy} m)</span> : null}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Daerah</dt>
              <dd className="text-ivory">
                {regionLoading ? "Mencari daerah…" : value?.region ? `${value.region.name}, ${value.region.province_name}` : "Belum diketahui"}
              </dd>
            </div>
          </dl>
        )}
      </div>

      {dupeLoading && pos && (
        <p role="status" className="text-sm text-muted">
          Mengecek laporan serupa dalam radius {DUPLICATE_RADIUS_M} m…
        </p>
      )}

      {!dupeLoading && blockingDupes && dupes && (
        <section aria-labelledby="dupe-title" className="space-y-3 rounded-sign border-2 border-signal bg-asphalt p-4">
          <h3 id="dupe-title" className="text-2xl text-ivory">
            Sepertinya sudah dilaporkan
          </h3>
          <p className="text-muted">
            Ada {dupes.length} laporan serupa dalam radius {DUPLICATE_RADIUS_M} m. Daripada membuat laporan baru, tambah
            dukungan supaya prioritasnya naik.
          </p>
          <ul className="space-y-2">
            {dupes.map((d) => (
              <li key={d.id}>
                <ReportCard report={d} variant="compact" headingLevel={3} />
              </li>
            ))}
          </ul>
          {supportedExisting ? (
            <div role="status" className="rounded-sign bg-surface p-3">
              <p className="font-semibold text-ivory">Dukunganmu tercatat. Tidak perlu laporan baru.</p>
              <Link href={`/laporan/${supportedExisting.id}`} className="mt-1 inline-block text-signal underline underline-offset-4">
                Pantau laporan {supportedExisting.id}
              </Link>
            </div>
          ) : (
            <p className="text-sm text-ivory">Tekan &quot;Saya juga kena&quot; pada laporan di atas kalau itu lubang yang sama.</p>
          )}
          <button
            type="button"
            onClick={() => {
              setIgnoreDupes(true);
              if (value) onChange({ ...value, notDuplicate: true });
            }}
            className="text-sm text-muted underline underline-offset-4 hover:text-ivory"
          >
            Bukan yang sama. Tetap buat laporan baru
          </button>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onBack} className="h-12 rounded-sign border border-line px-4 font-display font-bold uppercase text-ivory hover:border-signal">
          Kembali
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!pos || tooFar || regionLoading || dupeLoading || blockingDupes}
          className="h-12 rounded-sign bg-signal px-5 font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory disabled:cursor-not-allowed disabled:opacity-40"
        >
          Lanjut: detail
        </button>
      </div>
    </div>
  );
}
