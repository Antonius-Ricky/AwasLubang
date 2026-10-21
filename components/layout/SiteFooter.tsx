import Link from "next/link";
import { LogoMark, Wordmark } from "./Logo";
import { DemoBadge } from "./DemoBadge";
import { LaneDivider } from "@/components/ui/LaneDivider";

const COLUMNS = [
  {
    title: "Pakai",
    links: [
      { href: "/lapor", label: "Laporkan kerusakan" },
      { href: "/cek-rute", label: "Cek rute" },
      { href: "/peta", label: "Peta laporan" },
    ],
  },
  {
    title: "Data",
    links: [
      { href: "/daerah", label: "Peringkat daerah" },
      { href: "/metodologi", label: "Metodologi & disclaimer" },
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="mt-24 bg-surface">
      <LaneDivider />
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[2fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2">
            <LogoMark />
            <Wordmark />
          </div>
          <p className="mt-4 max-w-sm text-muted">
            Platform warga untuk mencatat jalan rusak, berapa lama dibiarkan, dan kapan benar-benar diperbaiki.
            Angka bicara, kami cuma mencatat.
          </p>
          <DemoBadge className="mt-4" />
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="font-display text-lg text-signal">{col.title}</h2>
            <ul className="mt-3 space-y-2">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-ivory underline-offset-4 hover:text-signal hover:underline">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-line">
        <p className="mx-auto max-w-7xl px-4 py-5 text-sm text-muted sm:px-6">
          Data bersumber dari laporan warga dan belum tentu mewakili kondisi resmi. Status &quot;Diperbaiki&quot; hanya
          berlaku setelah dikonfirmasi warga di lokasi.
        </p>
      </div>
    </footer>
  );
}
