import { RoadHero } from "@/components/hero/RoadHero";
import { ButtonLink } from "@/components/ui/ButtonLink";

export function HeroSection() {
  return (
    <section aria-labelledby="hero-title" className="asphalt-grain">
      <div className="mx-auto max-w-7xl px-4 pb-10 pt-12 sm:px-6 sm:pt-20">
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-signal">Platform warga · Jalan rusak Indonesia</p>
        <h1 id="hero-title" className="mt-4 max-w-4xl text-6xl text-ivory sm:text-7xl lg:text-8xl">
          Awas lubang.
          <span className="block text-signal">Laporkan, pantau, hindari.</span>
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-muted sm:text-xl">
          Foto, tandai lokasi, kirim. Pantau terus sampai benar-benar ditambal, bukan cuma diklaim. Dan sebelum
          berangkat, cek dulu rutemu lewat berapa lubang.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/lapor" size="lg">
            Laporkan Masalah Jalan
          </ButtonLink>
          <ButtonLink href="/cek-rute" size="lg" variant="secondary">
            Cek Rute Saya
          </ButtonLink>
        </div>
      </div>
      <RoadHero className="h-[240px] sm:h-[320px] lg:h-[400px]" />
    </section>
  );
}
