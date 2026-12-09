import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getRegionForMetadata, getRegionStatsForMetadata } from "@/lib/api/metadata";
import { RegionDetail } from "@/components/region/RegionDetail";

type Params = { params: Promise<{ prov: string; kota: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { prov, kota } = await params;
  const region = await getRegionForMetadata(prov, kota);
  if (!region) return { title: "Daerah tidak ditemukan" };
  const s = await getRegionStatsForMetadata(region.id);
  const description = s
    ? `${region.name}: ${s.open} laporan jalan rusak masih terbuka, rata-rata ${s.avg_days_open} hari belum diperbaiki, ${s.repair_rate}% diperbaiki (dikonfirmasi warga).`
    : `Statistik laporan jalan rusak di ${region.name}.`;
  return { title: region.name, description, openGraph: { title: `${region.name} · AwasLubang`, description } };
}

export default async function RegionPage({ params }: Params) {
  const { prov, kota } = await params;
  const region = await getRegionForMetadata(prov, kota);
  if (!region) notFound();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <nav aria-label="Remah roti" className="text-sm text-muted">
        <Link href="/daerah" className="hover:text-signal hover:underline">Daerah</Link> /{" "}
        <Link href={`/daerah?prov=${region.province_id}`} className="hover:text-signal hover:underline">{region.province_name}</Link>
      </nav>
      <h1 className="mt-3 text-5xl text-ivory sm:text-6xl">{region.name}</h1>
      <p className="mt-2 text-lg text-muted">{region.province_name}. Semua angka dari laporan warga; perbaikan dihitung setelah dikonfirmasi warga.</p>
      <div className="mt-8">
        <RegionDetail region={region} />
      </div>
    </div>
  );
}
