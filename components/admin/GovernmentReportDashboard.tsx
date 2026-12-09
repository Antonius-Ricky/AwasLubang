"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getReports } from "@/lib/api/reports";
import type { Report } from "@/lib/types";
import {
  buildGovernmentReport,
  detectDamageClusters,
  GOVERNMENT_REPORT_THRESHOLD,
  type DamageCluster,
  type GovernmentReportDocument,
} from "@/lib/domain/governmentReport";
import { LazyMap } from "@/components/map/LazyMap";

const EMAIL_STORAGE_KEY = "awaslubang:government-report-email";

const DAMAGE_LABEL: Record<Report["damage_type"], string> = {
  pothole: "Lubang jalan",
  longitudinal_crack: "Retak memanjang",
  transverse_crack: "Retak melintang",
  alligator_crack: "Retak buaya",
};
const SEVERITY_LABEL: Record<Report["severity"], string> = { minor: "Ringan", moderate: "Sedang", severe: "Berat" };
const DANGER_LABEL: Record<Report["danger_level"], string> = { low: "Rendah", medium: "Sedang", high: "Tinggi" };
const STATUS_LABEL: Record<Report["status"], string> = {
  pending_verification: "Menunggu verifikasi",
  verified: "Terverifikasi",
  in_repair: "Dalam perbaikan",
  repair_claimed: "Klaim perbaikan",
  disputed: "Perbaikan disanggah",
  repaired: "Diperbaiki",
};
const AUTHORITY_LABEL: Record<Report["road_authority"], string> = {
  national: "Nasional",
  provincial: "Provinsi",
  regency_city: "Kabupaten/kota",
  unknown: "Belum diketahui",
};
const DURATION_LABEL: Record<NonNullable<Report["duration_estimate"]>, string> = {
  lt_1w: "Kurang dari 1 minggu",
  "1_4w": "1–4 minggu",
  "1_6m": "1–6 bulan",
  gt_6m: "Lebih dari 6 bulan",
  gt_1y: "Lebih dari 1 tahun",
};
const DATE_FORMAT = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" });
const NUMBER_FORMAT = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 6 });

function formatDate(value: string) {
  return DATE_FORMAT.format(new Date(value));
}

function coordinate(value: number) {
  return NUMBER_FORMAT.format(value);
}

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="border border-line bg-surface p-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">{label}</p>
      <p className="mt-2 font-display text-4xl font-extrabold text-ivory">{value}</p>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  );
}

function ClusterCard({ cluster, active, onSelect }: { cluster: DamageCluster; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`w-full border p-4 text-left transition-colors ${active ? "border-signal bg-signal/10" : "border-line bg-surface hover:border-muted"}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-widest text-muted">Area terdeteksi</p>
          <h3 className="mt-1 text-xl font-bold">{cluster.reports[0]?.region_name ?? "Wilayah tidak diketahui"}</h3>
        </div>
        <span className="shrink-0 border border-danger px-2 py-1 font-mono text-[10px] uppercase text-danger">Perlu perhatian</span>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <div><p className="font-display text-2xl font-extrabold">{cluster.reports.length}</p><p className="text-[10px] uppercase text-muted">Laporan</p></div>
        <div><p className="font-display text-2xl font-extrabold">{cluster.distinctSites}</p><p className="text-[10px] uppercase text-muted">Titik berbeda</p></div>
        <div><p className="font-display text-2xl font-extrabold text-danger">{cluster.highDangerCount}</p><p className="text-[10px] uppercase text-muted">Bahaya tinggi</p></div>
      </div>
      <p className="mt-3 text-xs text-muted">Pusat area: {coordinate(cluster.center.lat)}, {coordinate(cluster.center.lng)}</p>
    </button>
  );
}

function GovernmentReport({ document }: { document: GovernmentReportDocument }) {
  const { cluster } = document;
  return (
    <article id="government-report-document" className="government-report mx-auto max-w-5xl bg-white p-6 text-black sm:p-10">
      <header className="border-b-2 border-black pb-5 text-center">
        <p className="text-xs font-bold uppercase tracking-[0.2em]">AWASLUBANG</p>
        <h2 className="mt-3 text-3xl font-extrabold uppercase leading-tight">{document.title}</h2>
        <p className="mt-2 text-sm">Dokumen Rekomendasi Penanganan Kerusakan Infrastruktur Jalan</p>
        <p className="mt-3 font-mono text-xs">Nomor: {document.reference}</p>
      </header>

      <section className="mt-6">
        <h3 className="border-b border-black pb-2 text-lg font-bold">A. INFORMASI UMUM</h3>
        <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="font-bold">Wilayah</dt><dd>{[...new Set(cluster.reports.map((r) => r.region_name))].join(", ")}</dd></div>
          <div><dt className="font-bold">Periode laporan</dt><dd>{formatDate(cluster.from)} – {formatDate(cluster.to)}</dd></div>
          <div><dt className="font-bold">Jumlah laporan terbuka</dt><dd>{cluster.reports.length} laporan</dd></div>
          <div><dt className="font-bold">Titik kerusakan berbeda</dt><dd>{cluster.distinctSites} titik</dd></div>
          <div><dt className="font-bold">Radius pengamatan</dt><dd>{cluster.radiusMeters} meter</dd></div>
          <div><dt className="font-bold">Tanggal pembuatan</dt><dd>{formatDate(document.generatedAt)}</dd></div>
        </dl>
      </section>

      <section className="mt-6">
        <h3 className="border-b border-black pb-2 text-lg font-bold">B. RINGKASAN EKSEKUTIF</h3>
        <p className="mt-3 text-sm leading-7">{document.summary}</p>
      </section>

      <section className="mt-6">
        <h3 className="border-b border-black pb-2 text-lg font-bold">C. PETA PERSEBARAN KERUSAKAN</h3>
        <div className="mt-3 overflow-hidden border border-gray-400">
          <div className="h-[340px] print:h-[300px]">
            <LazyMap
              reports={cluster.reports}
              interactive={false}
              fitOnLoad
              label="Peta persebaran laporan kerusakan jalan pada area terpilih"
            />
          </div>
        </div>
        <p className="mt-2 text-xs">Peta menunjukkan koordinat laporan yang tercatat pada AwasLubang. Titik lokasi perlu diverifikasi melalui pemeriksaan lapangan.</p>
      </section>

      <section className="mt-6">
        <h3 className="border-b border-black pb-2 text-lg font-bold">D. RINCIAN LAPORAN MASYARAKAT</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead><tr className="bg-gray-100"><th className="border border-gray-400 p-2">ID</th><th className="border border-gray-400 p-2">Tanggal</th><th className="border border-gray-400 p-2">Lokasi / koordinat</th><th className="border border-gray-400 p-2">Kerusakan</th><th className="border border-gray-400 p-2">Keparahan</th><th className="border border-gray-400 p-2">Bahaya</th><th className="border border-gray-400 p-2">Status</th><th className="border border-gray-400 p-2">Informasi tambahan</th><th className="border border-gray-400 p-2">Pelapor</th><th className="border border-gray-400 p-2">Bukti</th></tr></thead>
            <tbody>{cluster.reports.map((report) => <tr key={report.id}>
              <td className="border border-gray-400 p-2 font-mono">{report.id}</td>
              <td className="border border-gray-400 p-2">{formatDate(report.reported_at)}</td>
              <td className="border border-gray-400 p-2">{report.road_name ?? "Nama jalan tidak tersedia"}<br /><span className="font-mono">{coordinate(report.lat)}, {coordinate(report.lng)}</span></td>
              <td className="border border-gray-400 p-2">{DAMAGE_LABEL[report.damage_type]}</td>
              <td className="border border-gray-400 p-2">{SEVERITY_LABEL[report.severity]}</td>
              <td className="border border-gray-400 p-2">{DANGER_LABEL[report.danger_level]}</td>
              <td className="border border-gray-400 p-2">{STATUS_LABEL[report.status]}</td>
              <td className="border border-gray-400 p-2">{[report.description, `Penyelenggara: ${AUTHORITY_LABEL[report.road_authority]}`, `Posisi lajur: ${report.lane_position}`, `Durasi: ${report.duration_estimate ? DURATION_LABEL[report.duration_estimate] : "Tidak diketahui"}`, report.causes_accidents ? "Pernah menyebabkan kecelakaan" : "Kecelakaan belum dilaporkan", report.is_lit ? "Jalan memiliki penerangan" : "Jalan tanpa penerangan", `${report.upvotes} dukungan`].filter(Boolean).join(" · ")}</td>
              <td className="border border-gray-400 p-2">Anonim</td>
              <td className="border border-gray-400 p-2"><a href={report.photo_url} target="_blank" rel="noreferrer" className="underline">Lihat foto</a></td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="mt-2 text-xs">Identitas pelapor tidak ditampilkan karena laporan warga saat ini menggunakan identitas perangkat anonim.</p>
      </section>

      <section className="mt-6">
        <h3 className="border-b border-black pb-2 text-lg font-bold">E. ANALISIS DATA</h3>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6">{document.analysis.map((item) => <li key={item}>{item}</li>)}</ul>
      </section>

      <section className="mt-6">
        <h3 className="border-b border-black pb-2 text-lg font-bold">F. REKOMENDASI TINDAK LANJUT</h3>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6">{document.recommendations.map((item) => <li key={item}>{item}</li>)}</ol>
      </section>

      <section className="mt-6">
        <h3 className="border-b border-black pb-2 text-lg font-bold">G. SUMBER DATA DAN KONTAK</h3>
        <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          <div><dt className="font-bold">Sumber data</dt><dd>Laporan masyarakat melalui platform AwasLubang</dd></div>
          <div><dt className="font-bold">Email AwasLubang</dt><dd>{document.contactEmail || "Belum dikonfigurasi"}</dd></div>
        </dl>
      </section>
      <footer className="mt-8 border-t border-black pt-4 text-xs leading-5">
        Dokumen ini disusun secara otomatis berdasarkan data yang tersedia di AwasLubang. Dokumen bukan hasil pemeriksaan teknis lapangan dan harus ditinjau serta diverifikasi oleh administrator sebelum disampaikan kepada instansi terkait.
      </footer>
    </article>
  );
}

export function GovernmentReportDashboard() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [document, setDocument] = useState<GovernmentReportDocument | null>(null);
  const [contactEmail, setContactEmail] = useState("");
  const [emailSaved, setEmailSaved] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getReports({ openOnly: true, limit: 1000 });
      setReports(result.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal memuat laporan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    try {
      setContactEmail(window.localStorage.getItem(EMAIL_STORAGE_KEY) ?? process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "");
    } catch {
      setContactEmail(process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "");
    }
  }, [reload]);

  const clusters = useMemo(() => detectDamageClusters(reports), [reports]);
  const selected = clusters.find((cluster) => cluster.id === selectedId) ?? clusters[0] ?? null;

  const recentOpenReports = reports.filter((report) => !report.needs_human_review && Date.parse(report.reported_at) <= Date.now() && Date.now() - Date.parse(report.reported_at) <= GOVERNMENT_REPORT_THRESHOLD.lookbackDays * 86_400_000);

  function saveEmail() {
    const email = contactEmail.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmailError("Masukkan alamat email yang valid.");
      setEmailSaved(false);
      return;
    }
    setEmailError(null);
    try {
      window.localStorage.setItem(EMAIL_STORAGE_KEY, email);
      setEmailSaved(true);
      window.setTimeout(() => setEmailSaved(false), 2200);
    } catch {
      setEmailSaved(false);
    }
  }

  function generate(cluster: DamageCluster) {
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim()) ? contactEmail.trim() : "";
    setDocument(buildGovernmentReport(cluster, email));
  }

  function printReport() {
    window.print();
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-signal">Panel administrator · Demo</p>
          <h1 className="mt-2 text-4xl font-extrabold sm:text-5xl">Laporan Pemerintah</h1>
          <p className="mt-3 max-w-2xl text-muted">Pantau konsentrasi kerusakan jalan dan siapkan dokumen rekomendasi untuk ditinjau admin.</p>
        </div>
        <button type="button" onClick={() => void reload()} className="border border-line px-4 py-3 font-display font-bold uppercase text-ivory hover:border-signal">Muat ulang data</button>
      </div>

      <div className="mb-6 border border-signal/50 bg-signal/10 p-4 text-sm leading-6 text-ivory">
        <strong>Mode demo:</strong> data laporan masih berasal dari mock store. Halaman ini belum dilindungi login admin, belum mengirim notifikasi sungguhan, dan belum terhubung ke layanan AI generatif atau email. Tombol cetak dapat digunakan untuk menyimpan dokumen sebagai PDF melalui dialog browser.
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <Stat label="Laporan terbuka 30 hari" value={recentOpenReports.length} note="Tidak termasuk laporan menunggu tinjauan manual" />
        <Stat label="Area memenuhi ambang" value={clusters.length} note="Berdasarkan aturan kepadatan awal" />
        <Stat label="Ambang pemantauan" value={`${GOVERNMENT_REPORT_THRESHOLD.minimumReports}+`} note={`${GOVERNMENT_REPORT_THRESHOLD.radiusMeters} m · ${GOVERNMENT_REPORT_THRESHOLD.lookbackDays} hari`} />
      </section>

      <section className="mt-10 grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <div className="mb-4 flex items-end justify-between gap-3">
            <div><p className="font-mono text-xs uppercase tracking-widest text-signal">01 / Deteksi area</p><h2 className="mt-2 text-2xl font-bold">Peringatan kepadatan</h2></div>
            <span className="font-mono text-xs text-muted">{clusters.length} area</span>
          </div>
          <div className="space-y-3">
            {loading ? <div className="border border-line bg-surface p-6 text-muted">Memuat laporan…</div> : error ? <div className="border border-danger p-5 text-danger">{error}</div> : clusters.length ? clusters.map((cluster) => <ClusterCard key={cluster.id} cluster={cluster} active={(selected?.id ?? null) === cluster.id} onSelect={() => { setSelectedId(cluster.id); setDocument(null); }} />) : <div className="border border-line bg-surface p-6"><p className="font-display text-xl font-bold">Belum ada area yang memenuhi ambang</p><p className="mt-2 text-sm leading-6 text-muted">Sistem memeriksa laporan terbuka dalam 30 hari terakhir. Area harus memiliki minimal 5 laporan, 3 titik berbeda, 3 laporan sedang/berat, dan 2 laporan dengan bahaya tinggi dalam radius 250 meter.</p></div>}
          </div>
        </div>

        <div>
          <div className="mb-4"><p className="font-mono text-xs uppercase tracking-widest text-signal">02 / Area terpilih</p><h2 className="mt-2 text-2xl font-bold">Peta persebaran laporan</h2></div>
          <div className="h-[420px] overflow-hidden border border-line bg-surface">
            {selected ? <LazyMap reports={selected.reports} interactive fitOnLoad label="Peta laporan pada area yang memenuhi ambang kepadatan" /> : <div className="flex h-full items-center justify-center p-8 text-center text-muted">Peta akan ditampilkan ketika ada area yang memenuhi ambang.</div>}
          </div>
          {selected && <div className="mt-3 grid grid-cols-2 gap-3 text-sm"><div className="border border-line p-3"><p className="text-xs text-muted">Titik pusat perkiraan</p><p className="mt-1 font-mono">{coordinate(selected.center.lat)}, {coordinate(selected.center.lng)}</p></div><div className="border border-line p-3"><p className="text-xs text-muted">Jalan teridentifikasi</p><p className="mt-1">{selected.roads.length ? selected.roads.join(", ") : "Belum tersedia"}</p></div></div>}
        </div>
      </section>

      <section className="mt-10 border-t border-line pt-8">
        <p className="font-mono text-xs uppercase tracking-widest text-signal">03 / Identitas dokumen</p>
        <h2 className="mt-2 text-2xl font-bold">Kontak resmi AwasLubang</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Alamat ini akan dicantumkan pada setiap dokumen yang dibuat di browser ini. Masukkan alamat email resmi organisasi; jangan gunakan alamat pribadi tanpa persetujuan.</p>
        <div className="mt-4 flex max-w-2xl flex-col gap-2 sm:flex-row">
          <input value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} type="email" placeholder="email-resmi@organisasi.id" className="min-w-0 flex-1 border border-line bg-surface px-4 py-3 text-ivory outline-none focus:border-signal" />
          <button type="button" onClick={saveEmail} className="bg-signal px-5 py-3 font-display font-bold uppercase text-asphalt">Simpan email</button>
        </div>
        {emailError && <p className="mt-2 text-sm text-danger">{emailError}</p>}
        {emailSaved && <p className="mt-2 text-sm text-signal">Email tersimpan pada browser ini.</p>}
      </section>

      {selected && (
        <section className="mt-10 border-t border-line pt-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="font-mono text-xs uppercase tracking-widest text-signal">04 / Pembuatan dokumen</p><h2 className="mt-2 text-2xl font-bold">Siapkan laporan pemerintah</h2><p className="mt-2 text-sm text-muted">Data laporan akan dimasukkan ke format dokumen yang seragam.</p></div>
            <button type="button" onClick={() => generate(selected)} className="bg-signal px-5 py-3 font-display font-bold uppercase text-asphalt">Buat laporan</button>
          </div>
          {document && <div className="mt-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border border-line bg-surface p-4">
              <div><p className="font-bold">Pratinjau siap ditinjau</p><p className="mt-1 font-mono text-xs text-muted">{document.reference}</p></div>
              <div className="flex gap-2"><button type="button" onClick={() => setDocument(null)} className="border border-line px-3 py-2 text-sm hover:border-muted">Tutup</button><button type="button" onClick={printReport} className="bg-signal px-4 py-2 font-display font-bold uppercase text-asphalt">Cetak / Simpan PDF</button></div>
            </div>
            <GovernmentReport document={document} />
          </div>}
        </section>
      )}
    </div>
  );
}
