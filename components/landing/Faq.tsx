import Link from "next/link";
import { SectionHeading } from "@/components/ui/SectionHeading";

const FAQ = [
  {
    q: "Perlu daftar akun?",
    a: "Tidak. Laporan dan dukungan bersifat anonim. Perangkatmu diberi penanda acak agar satu perangkat hanya bisa mendukung atau mengonfirmasi satu kali per laporan.",
  },
  {
    q: "Kenapa status \u201cDiperbaiki\u201d butuh konfirmasi warga?",
    a: "Karena klaim bukan bukti. Klaim perbaikan dari instansi dicatat sebagai \u201cKlaim Diperbaiki\u201d. Baru setelah dua warga berbeda mengirim foto sesudah dari lokasi, laporan dihitung diperbaiki.",
  },
  {
    q: "Bagaimana kalau foto saya ditolak?",
    a: "Sistem hanya menolak foto yang jelas bukan jalan. Kalau ragu, laporan tetap diterima dan ditandai untuk ditinjau manual.",
  },
  {
    q: "Apakah peringkat daerah ini resmi?",
    a: "Bukan. Peringkat dihitung dari laporan warga dengan ambang minimum jumlah laporan, dan hanya mencatat angka: jumlah, umur, dan persentase perbaikan. Detailnya ada di halaman metodologi.",
  },
  {
    q: "Data di sini asli?",
    a: "Belum. Pada fase ini semua laporan, angka, dan peringkat adalah data demo untuk menguji tampilan.",
  },
];

export function Faq() {
  return (
    <section aria-labelledby="faq-title" className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
      <SectionHeading eyebrow="FAQ" id="faq-title" title="Pertanyaan yang sering muncul" />
      <div className="mt-8 divide-y divide-line border-y border-line">
        {FAQ.map((item) => (
          <details key={item.q} className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-display text-2xl font-bold uppercase text-ivory hover:text-signal [&::-webkit-details-marker]:hidden">
              {item.q}
              <span
                aria-hidden="true"
                className="font-mono text-2xl text-signal transition-transform group-open:rotate-45"
              >
                +
              </span>
            </summary>
            <p className="pb-5 text-muted">{item.a}</p>
          </details>
        ))}
      </div>
      <p className="mt-6 text-muted">
        Penjelasan lengkap ada di{" "}
        <Link href="/metodologi" className="text-signal underline underline-offset-4">
          halaman metodologi
        </Link>
        .
      </p>
    </section>
  );
}
