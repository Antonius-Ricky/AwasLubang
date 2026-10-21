import type { Metadata } from "next";
import { ReportFlow } from "@/components/lapor/ReportFlow";

export const metadata: Metadata = {
  title: "Laporkan Kerusakan",
  description: "Foto, tandai lokasi, kirim. Tanpa login. Laporan jalan rusak langsung tampil di peta dan mulai dihitung harinya.",
};

export default function LaporPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-signal">Tanpa login · 3 langkah</p>
      <h1 className="mt-3 text-5xl text-ivory sm:text-6xl">Laporkan kerusakan</h1>
      <p className="mt-3 text-lg text-muted">
        Foto, pin, kirim. Setelah itu penghitung hari berjalan sampai warga mengonfirmasi lubangnya benar-benar ditambal.
      </p>
      <div className="mt-8">
        <ReportFlow />
      </div>
    </div>
  );
}
