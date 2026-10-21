import { ButtonLink } from "@/components/ui/ButtonLink";
import { HazardMarker, MarkerLegend } from "@/components/markers/HazardMarker";
import { SectionHeading } from "@/components/ui/SectionHeading";

/** Illustrative (static) route preview using the shared marker language. */
function RouteIllustration() {
  const markers = [
    { kind: "low", x: 18, y: 72 },
    { kind: "medium", x: 36, y: 52 },
    { kind: "high", x: 58, y: 40 },
    { kind: "claimed", x: 74, y: 30 },
    { kind: "medium", x: 86, y: 20 },
  ] as const;
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-sign border border-line bg-surface" aria-hidden="true">
      <svg viewBox="0 0 100 75" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        {/* faint street grid */}
        {[15, 30, 45, 60].map((y) => (
          <line key={`h${y}`} x1="0" x2="100" y1={y} y2={y} stroke="#34353b" strokeWidth="0.4" />
        ))}
        {[20, 40, 60, 80].map((x) => (
          <line key={`v${x}`} x1={x} x2={x} y1="0" y2="75" stroke="#34353b" strokeWidth="0.4" />
        ))}
        {/* alternative route */}
        <path d="M8 70 C 30 70, 30 60, 50 62 S 80 50, 92 14" stroke="#9D9F9C" strokeWidth="1.4" strokeDasharray="2 1.5" fill="none" />
        {/* selected route */}
        <path d="M8 70 C 20 66, 30 55, 45 46 S 75 30, 92 14" stroke="var(--yellow)" strokeWidth="2.2" fill="none" />
        <circle cx="8" cy="70" r="2.2" fill="var(--ivory)" />
        <rect x="90" y="12" width="4" height="4" fill="var(--ivory)" />
      </svg>
      {/* percentage positions match the 100x75 viewBox */}
      <div className="absolute inset-0">
        {markers.map((m, i) => (
          <span
            key={i}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${m.x}%`, top: `${(m.y / 75) * 100}%` }}
          >
            <HazardMarker kind={m.kind} size={22} />
          </span>
        ))}
      </div>
      <div className="absolute bottom-3 left-3 rounded-sign bg-asphalt px-3 py-2">
        <p className="font-mono text-xs text-muted">SKOR KENYAMANAN</p>
        <p className="font-mono text-2xl font-bold text-signal">
          58<span className="text-sm text-muted">/100</span>
        </p>
        <p className="font-display text-sm font-bold uppercase text-ivory">Banyak lubang</p>
      </div>
    </div>
  );
}

export function CekRuteHighlight() {
  return (
    <section aria-labelledby="cek-rute-title" className="bg-surface">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
        <div>
          <SectionHeading
            eyebrow="Fitur"
            id="cek-rute-title"
            title={
              <>
                Cek rute <span className="text-signal">sebelum</span> ban yang cek.
              </>
            }
            description="Masukkan asal dan tujuan. Kami hitung lubang terbuka di sepanjang tiap alternatif rute, beri skor kenyamanan, dan urutkan bahayanya dari titik awal."
          />
          <ul className="mt-6 space-y-2 text-ivory">
            <li className="flex gap-2">
              <span className="font-mono text-signal" aria-hidden="true">→</span>
              Motor dan sepeda dihitung lebih rawan terhadap lubang.
            </li>
            <li className="flex gap-2">
              <span className="font-mono text-signal" aria-hidden="true">→</span>
              Mode Malam menandai lubang di ruas tanpa penerangan.
            </li>
            <li className="flex gap-2">
              <span className="font-mono text-signal" aria-hidden="true">→</span>
              Bandingkan: yang paling mulus belum tentu yang tercepat.
            </li>
          </ul>
          <ButtonLink href="/cek-rute" size="lg" className="mt-8">
            Cek Rute Saya
          </ButtonLink>
        </div>
        <div>
          <RouteIllustration />
          <MarkerLegend className="mt-4" />
        </div>
      </div>
    </section>
  );
}
