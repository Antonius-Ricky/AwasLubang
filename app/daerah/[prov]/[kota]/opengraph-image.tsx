import { getRegionForMetadata, getRegionStatsForMetadata } from "@/lib/api/metadata";
import { C, OG_SIZE, idNum, renderOg } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Statistik jalan rusak per daerah di AwasLubang";

export default async function Image({ params }: { params: Promise<{ prov: string; kota: string }> }) {
  const { prov, kota } = await params;
  const region = await getRegionForMetadata(prov, kota);
  const s = region ? await getRegionStatsForMetadata(region.id) : null;

  if (!region || !s) {
    return renderOg({ body: <div style={{ display: "flex", fontFamily: "Display", fontSize: 96, textTransform: "uppercase" }}>Daerah tidak ditemukan</div> });
  }

  const tiles = [
    { label: "Masih terbuka", value: idNum(s.open) },
    { label: "Rata-rata hari", value: idNum(s.avg_days_open) },
    { label: "Diperbaiki*", value: `${s.repair_rate.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%` },
  ];

  return renderOg({
    body: (
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 30, color: C.grey }}>{region.province_name}</div>
        <div style={{ display: "flex", fontFamily: "Display", fontSize: 92, textTransform: "uppercase", color: C.ivory, lineHeight: 1 }}>{region.name}</div>
        <div style={{ display: "flex", gap: 20, marginTop: 30 }}>
          {tiles.map((t) => (
            <div key={t.label} style={{ display: "flex", flexDirection: "column", flex: 1, background: C.dark, borderLeft: `8px solid ${C.yellow}`, padding: "16px 22px" }}>
              <span style={{ fontSize: 26, color: C.grey }}>{t.label}</span>
              <span style={{ fontFamily: "Mono", fontSize: 72, color: C.ivory }}>{t.value}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    footer: (
      <div style={{ display: "flex", gap: 12 }}>
        <span style={{ fontFamily: "Mono", color: C.yellow }}>{idNum(s.collective_open_days)}</span>
        <span>hari kolektif belum diperbaiki · *dikonfirmasi warga</span>
      </div>
    ),
  });
}
