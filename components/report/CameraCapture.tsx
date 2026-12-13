"use client";

import { useEffect, useRef, useState } from "react";
import type { CaptureFix } from "@/lib/types";
import { MAX_CAPTURE_ACCURACY_M, MAX_FIX_AGE_MS } from "@/lib/domain/captureProof";
import { CaptureStamp, formatStamp, formatStampTime } from "./CaptureStamp";

export { formatStamp };

/**
 * The only way to take a report or fix-confirmation photo: a live camera view inside the page
 * (getUserMedia), never a file picker, so a photo from the gallery cannot be
 * sent. GPS is watched while the camera is open; the shutter unlocks only
 * with a fresh fix accurate to MAX_CAPTURE_ACCURACY_M, and that fix is the
 * photo's capture point (lib/domain/captureProof.ts).
 */

/** Longest edge of the captured frame, as lib/utils/image.ts compresses uploads. */
const MAX_EDGE_PX = 1600;

/**
 * `next dev` only: pick a file instead of using the camera, because the mock
 * classifier decides by file name. Dropped from production builds.
 */
export const DEV_FILE_PICKER = process.env.NODE_ENV === "development";
const DEV_FALLBACK_FIX = { lat: -6.2, lng: 106.83, accuracy: 10 }; // Jakarta, when the dev machine has no usable GPS

/** The dev file picker's capture point: this machine's GPS when usable, else central Jakarta. */
export function devCaptureFix(): Promise<CaptureFix> {
  return new Promise((resolve) => {
    const fallback = () => resolve({ ...DEV_FALLBACK_FIX, takenAt: Date.now() });
    if (!("geolocation" in navigator)) return fallback();
    navigator.geolocation.getCurrentPosition(
      (p) => (p.coords.accuracy <= MAX_CAPTURE_ACCURACY_M ? resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, takenAt: Date.now() }) : fallback()),
      fallback,
      { enableHighAccuracy: true, timeout: 8_000, maximumAge: 0 },
    );
  });
}

type Fix = { lat: number; lng: number; accuracy: number; at: number };

type CameraState =
  | { kind: "starting" }
  | { kind: "live" }
  | { kind: "error"; message: string };

type GpsState = { kind: "waiting" } | { kind: "fix"; fix: Fix } | { kind: "error"; message: string };

function cameraErrorMessage(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Izin kamera ditolak. Aktifkan izin kamera untuk situs ini di pengaturan browser, lalu coba lagi.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Kamera tidak ditemukan di perangkat ini. Laporan harus difoto langsung dengan kamera HP.";
  if (name === "NotReadableError") return "Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.";
  return "Kamera tidak bisa dibuka. Coba lagi, atau buka halaman ini di browser lain.";
}

export function CameraCapture({ onCapture, onCancel }: { onCapture: (file: File, fix: CaptureFix) => void; onCancel: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<CameraState>({ kind: "starting" });
  const [gps, setGps] = useState<GpsState>({ kind: "waiting" });
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  // Camera stream.
  useEffect(() => {
    let stream: MediaStream | null = null;
    let alive = true;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera({
        kind: "error",
        message: window.isSecureContext
          ? "Browser ini tidak bisa membuka kamera. Coba Chrome atau Safari terbaru."
          : "Kamera hanya bisa dibuka lewat koneksi aman (https).",
      });
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(async (s) => {
        if (!alive) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const video = videoRef.current;
        if (video) {
          video.srcObject = s;
          await video.play().catch(() => undefined);
        }
        setCamera({ kind: "live" });
      })
      .catch((e: unknown) => alive && setCamera({ kind: "error", message: cameraErrorMessage(e) }));
    return () => {
      alive = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // GPS, watched for as long as the camera is open.
  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setGps({ kind: "error", message: "Browser ini tidak mendukung lokasi. Laporan butuh lokasi GPS saat memotret." });
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => setGps({ kind: "fix", fix: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: Date.now() } }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGps({ kind: "error", message: "Izin lokasi ditolak. Laporan harus menyertakan lokasi GPS: aktifkan izin lokasi untuk situs ini, lalu buka kamera lagi." });
        }
        // Timeouts and lost signal: keep waiting, the watch keeps trying.
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  // Clock for the stamp and for fix freshness.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const fix = gps.kind === "fix" ? gps.fix : null;
  const fresh = fix !== null && now - fix.at <= MAX_FIX_AGE_MS;
  const accurate = fix !== null && fix.accuracy <= MAX_CAPTURE_ACCURACY_M;
  const ready = camera.kind === "live" && fresh && accurate && !busy;

  const gpsMessage =
    gps.kind === "error"
      ? gps.message
      : !fix || !fresh
        ? "Mencari sinyal GPS… Tombol foto aktif setelah lokasimu ditemukan."
        : !accurate
          ? `GPS belum akurat (±${Math.round(fix.accuracy)} m). Tunggu sebentar di tempat terbuka, perlu ±${MAX_CAPTURE_ACCURACY_M} m atau lebih baik.`
          : `Lokasi terkunci (±${Math.round(fix.accuracy)} m). Siap memotret.`;

  async function shoot() {
    const video = videoRef.current;
    if (!video || !fix || !ready || !video.videoWidth) return;
    setBusy(true);
    const takenAt = Date.now();
    const scale = Math.min(1, MAX_EDGE_PX / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    setBusy(false);
    if (!blob) {
      setCamera({ kind: "error", message: "Foto gagal diambil. Coba lagi." });
      return;
    }
    const file = new File([blob], `kamera-${takenAt}.jpg`, { type: "image/jpeg", lastModified: takenAt });
    onCapture(file, { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, takenAt });
  }

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-sign border border-line bg-asphalt">
        <video ref={videoRef} playsInline muted autoPlay aria-label="Tampilan kamera" className="h-full w-full object-cover" />
        {camera.kind === "starting" && <p className="absolute inset-0 grid place-items-center text-muted">Membuka kamera…</p>}
        {camera.kind === "live" && <CaptureStamp>{fix ? formatStamp(now, fix.lat, fix.lng, fix.accuracy) : `${formatStampTime(now)} · menunggu GPS`}</CaptureStamp>}
      </div>

      {camera.kind === "error" ? (
        <p role="alert" className="rounded-sign border-2 border-signal p-3 text-ivory">
          {camera.message}
        </p>
      ) : (
        <p aria-live="polite" className={`text-sm ${ready ? "text-ivory" : "text-muted"}`}>
          {gpsMessage}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void shoot()}
          disabled={!ready}
          className="h-12 rounded-sign bg-signal px-5 font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Menyimpan…" : "Ambil foto"}
        </button>
        <button type="button" onClick={onCancel} className="h-12 rounded-sign border border-line px-4 font-display font-bold uppercase text-ivory hover:border-signal">
          Batal
        </button>
      </div>
    </div>
  );
}
