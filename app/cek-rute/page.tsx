import type { Metadata } from "next";
import { Suspense } from "react";
import { RouteChecker } from "@/components/cek-rute/RouteChecker";

export const metadata: Metadata = {
  title: "Cek Rute",
  description: "Bandingkan rute berdasarkan jumlah dan bahaya lubang yang dilaporkan warga. Skor kenyamanan untuk motor, mobil, dan sepeda, plus mode malam.",
};

export default function CekRutePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-signal">Sebelum berangkat</p>
      <h1 className="mt-3 text-5xl text-ivory sm:text-6xl">Cek rute</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        Pilih asal dan tujuan di Jakarta. Kami hitung lubang terbuka di sepanjang tiap alternatif rute. Yang tercepat belum tentu yang paling selamat.
      </p>
      <div className="mt-8">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-sign bg-surface" />}>
          <RouteChecker />
        </Suspense>
      </div>
    </div>
  );
}
