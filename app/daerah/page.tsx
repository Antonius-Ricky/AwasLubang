import type { Metadata } from "next";
import { Suspense } from "react";
import { Leaderboard } from "@/components/region/Leaderboard";

export const metadata: Metadata = {
  title: "Peringkat Daerah",
  description: "Sorotan dan Teladan: peringkat kabupaten/kota berdasarkan laporan jalan rusak yang masih terbuka, lama dibiarkan, dan persentase perbaikan yang dikonfirmasi warga.",
};

export default function DaerahPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-signal">Wall of Shame / Fame</p>
      <h1 className="mt-3 text-5xl text-ivory sm:text-6xl">Peringkat daerah</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        Siapa paling cepat menambal, siapa paling sabar membiarkan. Angkanya hanya dari laporan warga yang sudah terverifikasi;
        perbaikan hanya dihitung kalau dikonfirmasi warga di lokasi.
      </p>
      <div className="mt-8">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-sign bg-surface" />}>
          <Leaderboard />
        </Suspense>
      </div>
    </div>
  );
}
