import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { USE_MOCK } from "@/lib/config";
import { DANGER_WEIGHT, NIGHT_FACTOR, SCORE_SCALE, VEHICLE_FACTOR } from "@/lib/domain/routeScore";
import { CLAIM_STALE_DAYS, REQUIRED_CONFIRMATIONS } from "@/lib/domain/repairStatus";
import { MIN_CONFIDENCE } from "@/lib/domain/classification";
import { DEFAULT_MIN_REPORTS } from "@/lib/api/regions";
import { DUPLICATE_RADIUS_M, FIX_CONFIRM_RADIUS_M } from "@/lib/api/reports";
import { ROUTE_BUFFER_M } from "@/lib/api/route";
import { PRIORITY_THRESHOLDS } from "@/lib/domain/support";
import { MAX_CAPTURE_ACCURACY_M, MAX_CAPTURE_AGE_MS, MAX_PIN_FROM_CAPTURE_M, REGION_BURST_REPORTS_PER_HOUR } from "@/lib/domain/limits";
import { DANGER_LABEL, VEHICLE_LABEL } from "@/lib/labels";
import { LaneDivider } from "@/components/ui/LaneDivider";
import { MarkerLegend } from "@/components/markers/HazardMarker";

export const metadata: Metadata = {
  title: "Metodologi & Disclaimer",
  description:
    "Cara AwasLubang menghitung skor rute, peringkat daerah, dan status perbaikan. Kenapa hanya perbaikan yang dikonfirmasi warga yang dihitung.",
};

const TOC = [
  { id: "data", label: "Sumber data" },
  { id: "status", label: "Status & konfirmasi warga" },
  { id: "hari", label: "Penghitung hari" },
  { id: "bahaya", label: "Tingkat bahaya" },
  { id: "skor-rute", label: "Skor kenyamanan rute" },
  { id: "peringkat", label: "Peringkat daerah" },
  { id: "dukungan", label: "Dukungan warga" },
  { id: "privasi", label: "Anonimitas & penyalahgunaan" },
  { id: "disclaimer", label: "Disclaimer" },
];

export default function MetodologiPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-signal">Transparansi</p>
      <h1 className="mt-3 text-5xl text-ivory sm:text-6xl">Metodologi &amp; disclaimer</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        Semua angka di AwasLubang dihitung dengan aturan yang sama untuk semua daerah. Ini aturannya, lengkap dengan angka-angkanya.
      </p>

      {USE_MOCK && (
        <div role="note" className="relative mt-8 overflow-hidden rounded-sign bg-signal p-5 pl-8 text-asphalt">
          <span aria-hidden="true" className="hazard-stripe absolute inset-y-0 left-0 w-4 border-r-2 border-asphalt" />
          <p className="font-display text-2xl font-extrabold uppercase">Fase ini memakai data demo</p>
          <p className="mt-1">
            Semua laporan, foto, angka, dan peringkat saat ini adalah data contoh untuk menguji tampilan. Tidak ada daerah atau instansi
            yang dinilai dengan data ini. Analisis foto juga masih tiruan (ditentukan dari nama file), belum model sungguhan.
          </p>
        </div>
      )}

      <div className="mt-10 grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Daftar isi" className="lg:sticky lg:top-24 lg:self-start">
          <p className="mb-2 font-display text-lg font-bold uppercase text-ivory">Isi</p>
          <ol className="space-y-1 text-sm">
            {TOC.map((t, i) => (
              <li key={t.id}>
                <a href={`#${t.id}`} className="flex gap-2 py-1 text-muted hover:text-signal">
                  <span className="font-mono text-signal">{String(i + 1).padStart(2, "0")}</span>
                  {t.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="min-w-0 max-w-3xl space-y-14">
          <Section id="data" title="Sumber data">
            <p>
              Data berasal dari laporan warga: foto, titik lokasi, dan keterangan opsional. Setiap foto dianalisis untuk memastikan itu
              memang jalan, lalu diperkirakan jenis kerusakan dan tingkat keparahannya.
            </p>
            <p>
              Foto hanya bisa diambil langsung dengan kamera di aplikasi, tidak dari galeri. Saat memotret, lokasi GPS dan waktunya
              tercatat otomatis: tombol foto baru aktif kalau akurasi GPS <Num>{MAX_CAPTURE_ACCURACY_M} m</Num> atau lebih baik, laporan
              harus dikirim paling lambat <Num>{Math.round(MAX_CAPTURE_AGE_MS / 60_000)} menit</Num> setelah foto diambil, dan pin di peta
              hanya bisa digeser paling jauh <Num>{MAX_PIN_FROM_CAPTURE_M} m</Num> dari titik foto. Server memeriksa ulang semuanya, supaya
              laporan sulit dibantah sebagai foto lama atau salah lokasi. Ini menutup cara yang umum, tapi bukan jaminan mutlak: GPS
              palsu di ponsel tetap mungkin, dan itu yang diperiksa moderator.
            </p>
            <p>
              Sistem hanya menolak foto yang jelas bukan jalan. Kalau hasilnya ragu, laporan tetap diterima dan ditandai untuk ditinjau
              manual. Deteksi dengan keyakinan di bawah <Num>{Math.round(MIN_CONFIDENCE * 100)}%</Num> diabaikan saat menilai keparahan.
            </p>
            <p>
              Laporan yang hasil analisis fotonya masih ragu, misalnya karena kerusakan tidak terdeteksi dengan jelas, tetap tampil
              di peta. Laporan ini baru dihitung dalam statistik daerah setelah diperiksa moderator atau ditangani petugas.
            </p>
            <p>
              Laporan dengan jenis kerusakan yang sama dalam radius <Num>{DUPLICATE_RADIUS_M} m</Num> dianggap kemungkinan duplikat. Pelapor
              diarahkan untuk menambah dukungan ke laporan yang sudah ada, tapi tetap boleh membuat laporan baru dengan memilih &quot;Bukan
              yang sama&quot;.
            </p>
            <p>
              Supaya laporan palsu tidak bisa menggeser angka, laporan juga ditinjau moderator dulu kalau: dikirim dari perangkat yang
              belum punya laporan terverifikasi, dibuat di samping laporan serupa dengan pilihan &quot;Bukan yang sama&quot;, fotonya sama
              dengan foto yang pernah dikirim dari tempat lain, atau masuk saat ada lebih dari{" "}
              <Num>{REGION_BURST_REPORTS_PER_HOUR}</Num> laporan dalam satu jam di daerah yang sama. Laporan seperti ini tetap tampil di
              peta, tidak ditolak, dan masuk statistik setelah diperiksa.
            </p>
          </Section>

          <Section id="status" title="Status & konfirmasi warga">
            <p>Setiap laporan melewati alur berikut:</p>
            <ol className="flex flex-wrap items-center gap-2 font-display text-sm font-bold uppercase">
              {["Menunggu Verifikasi", "Terverifikasi", "Dalam Perbaikan", "Klaim Diperbaiki", "Diperbaiki"].map((s, i, a) => (
                <li key={s} className="flex items-center gap-2">
                  <span className="rounded-sign border border-line px-2 py-1 text-ivory">{s}</span>
                  {i < a.length - 1 && <span aria-hidden="true" className="text-signal">→</span>}
                </li>
              ))}
            </ol>
            <p>
              Dengan cabang: <Strong>Klaim Diperbaiki → Disengketakan</Strong> kalau warga di lokasi melaporkan masih rusak, dan{" "}
              <Strong>Perbaikan Menunggu Verifikasi</Strong> kalau warga melaporkan sudah diperbaiki tanpa ada klaim instansi.
            </p>
            <h3 className="pt-2 text-2xl text-ivory">Kenapa klaim saja tidak cukup</h3>
            <p>
              Klaim perbaikan dari instansi dicatat sebagai <Strong>Klaim Diperbaiki</Strong> dan <Strong>tidak dihitung</Strong> sebagai
              perbaikan di statistik mana pun. Laporan baru berstatus <Strong>Diperbaiki</Strong> setelah{" "}
              <Num>{REQUIRED_CONFIRMATIONS}</Num> warga berbeda mengirim foto sesudah yang diambil langsung dengan kamera aplikasi, dengan
              lokasi GPS saat memotret dalam radius <Num>{FIX_CONFIRM_RADIUS_M} m</Num> dari titik laporan, dan foto itu dinilai memperlihatkan jalan yang sudah ditambal.
            </p>
            <p>
              Konfirmasi warga saja juga tidak cukup. Kalau <Num>{REQUIRED_CONFIRMATIONS}</Num> warga melaporkan sudah diperbaiki tetapi
              instansi belum mengklaim perbaikan, statusnya <Strong>Perbaikan Menunggu Verifikasi</Strong> dan laporan tetap dihitung
              terbuka sampai moderator menyetujuinya. Dengan begitu lubang yang masih ada tidak bisa disembunyikan hanya dengan konfirmasi palsu.
            </p>
            <ul className="list-none space-y-2 pl-0">
              <Li>
                <Num>{REQUIRED_CONFIRMATIONS}</Num> konfirmasi &quot;masih rusak&quot; setelah klaim mengubah status menjadi{" "}
                <Strong>Disengketakan</Strong>, dan laporan dihitung terbuka lagi.
              </Li>
              <Li>
                Klaim tanpa satu pun konfirmasi perbaikan setelah <Num>{CLAIM_STALE_DAYS} hari</Num> ditandai &quot;Klaim belum
                terverifikasi warga&quot; dan dihitung terpisah di statistik daerah.
              </Li>
              <Li>
                Konfirmasi yang fotonya belum jelas, atau pilihannya tidak cocok dengan isi foto, diterima tapi ditinjau manual dulu dan
                belum dihitung.
              </Li>
              <Li>Satu perangkat hanya bisa mengirim satu konfirmasi per laporan.</Li>
            </ul>
          </Section>

          <Section id="hari" title="Penghitung hari">
            <p>
              Jumlah hari selalu dihitung dari tanggal laporan, bukan disimpan sebagai angka. Untuk laporan terbuka, hitungan berjalan sampai
              hari ini. Untuk laporan yang diperbaiki, hitungan berhenti di tanggal konfirmasi warga kedua. Klaim instansi tidak menghentikan
              penghitung.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Tier label="< 30 hari" className="border-2 border-line text-ivory" />
              <Tier label="30-89 hari" className="border-2 border-signal text-ivory" />
              <Tier label="90-179 hari" className="bg-signal text-asphalt" />
              <Tier label="180+ hari · lewat 6 bulan" className="bg-signal pl-6 text-asphalt" stripe />
            </div>
            <p className="text-sm">
              Tingkatan umur memakai intensitas kuning, ikon, dan label. Warna merah hanya dipakai untuk tingkat bahaya, tidak untuk umur
              laporan atau penilaian daerah.
            </p>
            <p>
              <Strong>Hari kolektif belum diperbaiki</Strong> adalah jumlah umur semua laporan yang masih terbuka di suatu wilayah.
            </p>
          </Section>

          <Section id="bahaya" title="Tingkat bahaya">
            <p>Keparahan dinilai dari hasil analisis foto:</p>
            <ul className="list-none space-y-2 pl-0">
              <Li><Strong>Parah</Strong>: lubang yang menutupi minimal 12% foto, atau dua lubang atau lebih.</Li>
              <Li><Strong>Sedang</Strong>: lubang lain, atau retak kulit buaya yang menutupi minimal 20% foto.</Li>
              <Li><Strong>Ringan</Strong>: retakan tunggal dan kerusakan kecil lainnya.</Li>
            </ul>
            <p>
              Ringan, sedang, dan parah dipetakan ke bahaya rendah, sedang, dan tinggi. Bahaya dinaikkan satu tingkat kalau warga melaporkan
              lokasi itu pernah menyebabkan kecelakaan, atau lubangnya berada di ruas tanpa penerangan, tetapi baru setelah laporan
              diverifikasi moderator atau ditangani petugas. Sebelum itu tingkat bahaya hanya ditentukan dari foto. Jawaban &quot;tidak
              tahu&quot; tidak menaikkan tingkat bahaya.
            </p>
            <div className="rounded-sign border border-line bg-surface p-4">
              <p className="mb-3 font-display text-lg font-bold uppercase text-ivory">Arti penanda di peta</p>
              <MarkerLegend />
              <p className="mt-3 text-sm text-muted">Setiap penanda dibedakan oleh bentuk dan ikon, tidak hanya warna.</p>
            </div>
          </Section>

          <Section id="skor-rute" title="Skor kenyamanan rute">
            <p>
              Untuk setiap alternatif rute, dihitung semua laporan yang <Strong>belum diperbaiki</Strong> dalam jarak{" "}
              <Num>{ROUTE_BUFFER_M} m</Num> dari garis rute. Laporan berstatus Klaim Diperbaiki tetap dihitung penuh, dan ditandai di daftar.
            </p>
            <p>Bobot tiap titik rusak:</p>
            <pre className="overflow-x-auto rounded-sign border border-line bg-surface p-4 font-mono text-sm text-ivory">
              {`bobot = bobot bahaya × faktor kendaraan × faktor malam × bonus dukungan

penalti = total bobot ÷ panjang rute (km, minimal 1)
skor    = 100 × e^(−penalti ÷ ${SCORE_SCALE})`}
            </pre>
            <div className="grid gap-4 sm:grid-cols-2">
              <Table caption="Bobot bahaya" head={["Tingkat", "Bobot"]} rows={(["low", "medium", "high"] as const).map((l) => [DANGER_LABEL[l], String(DANGER_WEIGHT[l])])} />
              <Table
                caption="Faktor kendaraan"
                head={["Kendaraan", "Lubang", "Retak"]}
                rows={(["mobil", "motor", "sepeda"] as const).map((v) => [VEHICLE_LABEL[v], `×${VEHICLE_FACTOR[v].pothole}`, `×${VEHICLE_FACTOR[v].crack}`])}
              />
            </div>
            <ul className="list-none space-y-2 pl-0">
              <Li>
                Mode malam: titik di ruas gelap <Num>×{NIGHT_FACTOR.unlit}</Num>, ruas berlampu <Num>×{NIGHT_FACTOR.lit}</Num>.
              </Li>
              <Li>
                Bonus dukungan: <Num>1 + log10(1 + dukungan) ÷ 10</Num>, maksimal <Num>×1,3</Num>. Titik yang banyak dikeluhkan sedikit lebih
                berat, tanpa membuat satu laporan viral mendominasi.
              </Li>
            </ul>
            <Table
              caption="Label skor"
              head={["Skor", "Label"]}
              rows={[
                ["85-100", "Mulus"],
                ["65-84", "Cukup Nyaman"],
                ["40-64", "Banyak Lubang"],
                ["0-39", "Waspada"],
              ]}
            />
            <p className="text-sm">
              Skor hanya mencerminkan kerusakan yang sudah dilaporkan. Jalan tanpa laporan belum tentu mulus. Waktu tempuh di fase ini adalah
              perkiraan tiruan, belum dari layanan rute sungguhan.
            </p>
          </Section>

          <Section id="peringkat" title="Peringkat daerah">
            <p>
              Peringkat hanya menghitung laporan <Strong>Terverifikasi</Strong>: laporan yang sudah diperiksa moderator atau ditangani
              petugas instansi. Laporan yang belum diperiksa tetap tampil di peta dan di halaman daerah, tetapi tidak bisa menggeser
              peringkat. Kabupaten/kota diperingkat dengan salah satu dari tiga metrik:
            </p>
            <ul className="list-none space-y-2 pl-0">
              <Li>
                <Strong>Laporan terbuka</Strong>: jumlah laporan yang belum berstatus Diperbaiki (termasuk Klaim Diperbaiki dan Disengketakan).
              </Li>
              <Li>
                <Strong>Rata-rata hari belum diperbaiki</Strong>: rata-rata umur laporan terbuka. Metrik bawaan karena paling adil untuk
                daerah besar maupun kecil.
              </Li>
              <Li>
                <Strong>Persentase diperbaiki</Strong>: laporan Diperbaiki (dikonfirmasi warga) dibagi total laporan. Klaim instansi tidak
                ikut dihitung.
              </Li>
            </ul>
            <p>
              <Strong>Sorotan</Strong> mengurutkan dari angka terburuk, <Strong>Teladan</Strong> dari angka terbaik. Perubahan 30 hari
              membandingkan jumlah laporan terbuka hari ini dengan 30 hari lalu.
            </p>
            <h3 className="pt-2 text-2xl text-ivory">Ambang minimum laporan</h3>
            <p>
              Daerah dengan kurang dari <Num>{DEFAULT_MIN_REPORTS}</Num> laporan terverifikasi tidak diperingkat dan ditampilkan terpisah sebagai &quot;Data
              belum cukup&quot;. Dua laporan yang kebetulan cepat ditambal bisa membuat sebuah daerah tampak sempurna, dan sebaliknya. Ambang
              ini bisa diubah atau dimatikan di halaman peringkat.
            </p>
            <p className="text-sm">
              Peringkat menggambarkan laporan yang masuk, bukan kondisi seluruh jaringan jalan. Daerah dengan warga yang lebih aktif
              melapor bisa terlihat punya lebih banyak lubang.
            </p>
          </Section>

          <Section id="dukungan" title="Dukungan warga">
            <p>
              Tombol &quot;Saya juga kena&quot; menandai bahwa kamu juga terdampak. Satu perangkat, satu dukungan per laporan, dan bisa
              ditarik kembali. Laporan dengan <Num>{PRIORITY_THRESHOLDS.join(", ")}</Num> dukungan atau lebih mendapat lencana &quot;Prioritas
              warga&quot;. Total dukungan dijumlahkan di statistik daerah.
            </p>
          </Section>

          <Section id="privasi" title="Anonimitas & penyalahgunaan">
            <p>
              Tidak ada akun. Perangkatmu diberi penanda acak yang disimpan di browser, dipakai untuk membatasi satu dukungan dan satu
              konfirmasi per laporan.
            </p>
            <p>
              Penanda di browser mudah dihapus, jadi ini bukan pengaman. Pada sistem sungguhan, batasan harus ditegakkan di server:
              pembatasan laju per perangkat dan jaringan, pemeriksaan pola penyalahgunaan, verifikasi ulang foto dan lokasi di server, dan
              hanya menyimpan versi penanda yang di-hash. Koordinat foto dan metadata pribadi tidak ditampilkan ke publik.
            </p>
          </Section>

          <Section id="disclaimer" title="Disclaimer">
            <p>
              AwasLubang adalah platform warga, bukan sumber resmi. Data bisa keliru, terlambat, atau tidak lengkap. Jangan memakainya sebagai
              satu-satunya dasar keputusan keselamatan.
            </p>
            <p>
              Kami menampilkan fakta yang bisa dicek: tanggal, jumlah, dan lokasi. Kami tidak menuduh, tidak menyebut nama pejabat, dan tidak
              menilai niat siapa pun. Peringkat daerah menggambarkan angka, bukan orang.
            </p>
            <p>
              Jangan memakai ponsel saat berkendara. Cek rute sebelum berangkat, dan laporkan kerusakan saat sudah berhenti di tempat aman.
            </p>
            <p>
              Peta: © kontributor <a href="https://www.openstreetmap.org/copyright" className="text-signal underline underline-offset-4">OpenStreetMap</a>,
              gaya peta dari OpenFreeMap.
            </p>
          </Section>

          <LaneDivider />
          <div className="flex flex-wrap gap-3">
            <Link href="/lapor" className="inline-flex h-12 items-center rounded-sign bg-signal px-5 font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory">
              Laporkan kerusakan
            </Link>
            <Link href="/daerah" className="inline-flex h-12 items-center rounded-sign border-2 border-ivory px-5 font-display text-lg font-bold uppercase text-ivory hover:border-signal hover:text-signal">
              Lihat peringkat daerah
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 space-y-4 text-muted [&_p]:leading-relaxed">
      <h2 id={`${id}-h`} className="text-4xl text-ivory">
        {title}
      </h2>
      {children}
    </section>
  );
}

const Num = ({ children }: { children: ReactNode }) => <span className="font-mono text-ivory">{children}</span>;
const Strong = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-ivory">{children}</strong>;
const Li = ({ children }: { children: ReactNode }) => (
  <li className="flex gap-2">
    <span aria-hidden="true" className="font-mono text-signal">→</span>
    <span>{children}</span>
  </li>
);

function Tier({ label, className, stripe = false }: { label: string; className: string; stripe?: boolean }) {
  return (
    <div className={`relative overflow-hidden rounded-sign px-3 py-2 font-display font-bold uppercase ${className}`}>
      {stripe && <span aria-hidden="true" className="hazard-stripe absolute inset-y-0 left-0 w-3" />}
      {label}
    </div>
  );
}

function Table({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  return (
    <table className="w-full text-left text-sm">
      <caption className="mb-2 text-left font-display text-lg font-bold uppercase text-ivory">{caption}</caption>
      <thead>
        <tr className="text-muted">
          {head.map((h) => (
            <th key={h} scope="col" className="border-b border-line py-1 pr-3 font-normal">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r[0]} className="border-b border-line">
            {r.map((c, i) => (
              <td key={i} className={`py-1.5 pr-3 ${i === 0 ? "text-ivory" : "font-mono text-ivory"}`}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
