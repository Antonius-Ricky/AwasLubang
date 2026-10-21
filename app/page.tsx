import { HeroSection } from "@/components/landing/HeroSection";
import { NationalCounters } from "@/components/landing/NationalCounters";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { CekRuteHighlight } from "@/components/landing/CekRuteHighlight";
import { Faq } from "@/components/landing/Faq";
import { LaneDivider } from "@/components/ui/LaneDivider";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { PendingSection } from "@/components/ui/PendingSection";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { MostSupported } from "@/components/landing/MostSupported";
import { BeforeAfterShowcase } from "@/components/landing/BeforeAfterShowcase";

export default function HomePage() {
  return (
    <>
      <HeroSection />
      <LaneDivider />

      <NationalCounters />
      <LaneDivider />

      <HowItWorks />

      <CekRuteHighlight />

      <section aria-labelledby="kena-title" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <SectionHeading
          eyebrow="Saya juga kena"
          id="kena-title"
          title="Paling banyak dikeluhkan minggu ini"
          description="Laporan dengan dukungan warga terbanyak. Makin banyak yang kena, makin susah pura-pura tidak tahu."
        />
        <div className="mt-8">
          <MostSupported />
        </div>
      </section>
      <LaneDivider />

      <section aria-labelledby="peta-title" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <SectionHeading eyebrow="Peta" id="peta-title" title="Semua lubang, satu peta" />
          <ButtonLink href="/peta" variant="secondary">
            Buka peta penuh
          </ButtonLink>
        </div>
        {/* TODO(step 5): lazy MapLibre preview */}
        <PendingSection label="Pratinjau peta" rows={1} layout="wide" />
      </section>
      <LaneDivider />

      <section aria-labelledby="daerah-title" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <SectionHeading
            eyebrow="Daerah"
            id="daerah-title"
            title="Sorotan & Teladan"
            description="Peringkat kabupaten/kota dari data laporan warga. Hanya angka, tanpa nama pejabat."
          />
          <ButtonLink href="/daerah" variant="secondary">
            Lihat semua daerah
          </ButtonLink>
        </div>
        {/* TODO(step 9): top 3 Sorotan + top 3 Teladan via getLeaderboard() */}
        <PendingSection label="Pratinjau peringkat daerah" rows={2} />
      </section>
      <LaneDivider />

      <section aria-labelledby="sebelum-title" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <SectionHeading
          eyebrow="Bukti, bukan klaim"
          id="sebelum-title"
          title="Sebelum & sesudah"
          description="Laporan baru dihitung diperbaiki setelah warga mengirim foto sesudah dari lokasi."
        />
        <div className="mt-8">
          <BeforeAfterShowcase />
        </div>
      </section>
      <LaneDivider />

      <Faq />
    </>
  );
}
