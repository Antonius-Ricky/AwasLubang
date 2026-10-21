import { SectionHeading } from "@/components/ui/SectionHeading";

const STEPS = [
  {
    n: "01",
    title: "Foto",
    body: "Ambil foto lubang atau retakan. Sistem mengecek apakah itu memang jalan rusak, lalu menilai tingkat bahayanya.",
    icon: (
      <path d="M4 9h5l2-3h6l2 3h5v13H4z M16 12a4 4 0 1 0 0.01 0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
    ),
  },
  {
    n: "02",
    title: "Tandai lokasi",
    body: "Pin otomatis dari GPS, geser kalau meleset. Kalau sudah ada laporan di titik yang sama, cukup tekan \u201cSaya juga kena\u201d.",
    icon: (
      <path d="M16 28s-8-8.5-8-14a8 8 0 0 1 16 0c0 5.5-8 14-8 14z M16 11a3 3 0 1 0 0.01 0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
    ),
  },
  {
    n: "03",
    title: "Pantau sampai ditambal",
    body: "Penghitung hari jalan terus. Status \u201cDiperbaiki\u201d baru berlaku setelah dua warga mengonfirmasi di lokasi, bukan dari klaim sepihak.",
    icon: <path d="M6 17l6 6L26 9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square" />,
  },
];

export function HowItWorks() {
  return (
    <section id="cara-kerja" aria-labelledby="cara-kerja-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-16 sm:px-6">
      <SectionHeading
        eyebrow="Cara kerja"
        id="cara-kerja-title"
        title="Tiga langkah. Tanpa login."
        description="Tidak perlu akun, tidak perlu antre. Cukup foto dan lokasi."
      />
      <ol className="mt-10 grid gap-4 md:grid-cols-3">
        {STEPS.map((s) => (
          <li key={s.n} className="relative rounded-sign border border-line bg-surface p-6">
            <div className="flex items-start justify-between">
              <span className="font-mono text-5xl font-bold text-signal">{s.n}</span>
              <svg width="32" height="32" viewBox="0 0 32 32" className="text-ivory" aria-hidden="true">
                {s.icon}
              </svg>
            </div>
            <h3 className="mt-6 text-3xl text-ivory">{s.title}</h3>
            <p className="mt-3 text-muted">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
