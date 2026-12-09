import { getReportByIdForMetadata } from "@/lib/api/metadata";
import { reportDayCount, formatDayCount } from "@/lib/utils/days";
import { C, CheckIcon, OG_SIZE, idNum, renderOg } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Ringkasan laporan jalan rusak di AwasLubang: berapa hari belum diperbaiki dan berapa warga terdampak";

/**
 * Open:     "Lubang ini sudah N hari belum diperbaiki, [Kota]" + support count
 * Repaired: "Diperbaiki setelah N hari" with check icon
 */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getReportByIdForMetadata(id);

  if (!r) {
    return renderOg({
      body: <div style={{ display: "flex", fontFamily: "Display", fontSize: 96, textTransform: "uppercase" }}>Laporan tidak ditemukan</div>,
    });
  }

  const days = reportDayCount(r);
  const where = [r.road_name, r.region_name].filter(Boolean).join(", ");
  const supports = (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <span style={{ fontFamily: "Mono", color: C.ivory, fontSize: 34 }}>{idNum(r.upvotes)}</span>
      <span>warga bilang &ldquo;saya juga kena&rdquo;</span>
    </div>
  );

  if (r.status === "repaired") {
    return renderOg({
      accent: "lane",
      body: (
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <CheckIcon size={88} />
            <div style={{ display: "flex", fontFamily: "Display", fontSize: 72, textTransform: "uppercase", color: C.ivory }}>Diperbaiki setelah</div>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 20, marginTop: 8 }}>
            <span style={{ fontFamily: "Mono", fontSize: 168, color: C.ivory, lineHeight: 1 }}>{idNum(days)}</span>
            <span style={{ fontFamily: "Display", fontSize: 72, textTransform: "uppercase" }}>hari</span>
          </div>
          <div style={{ display: "flex", fontSize: 36, color: C.grey, marginTop: 16 }}>{where}. Dikonfirmasi 2 warga di lokasi.</div>
        </div>
      ),
      footer: supports,
    });
  }

  const subject = r.damage_type === "pothole" ? "Lubang ini sudah" : "Retakan ini sudah";
  const claimed = r.status === "repair_claimed";
  return renderOg({
    body: (
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontFamily: "Display", fontSize: 72, textTransform: "uppercase", color: C.ivory }}>{subject}</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 20 }}>
          <span style={{ fontFamily: "Mono", fontSize: 176, color: C.yellow, lineHeight: 1 }}>{idNum(days)}</span>
          <span style={{ fontFamily: "Display", fontSize: 72, textTransform: "uppercase", color: C.yellow }}>hari</span>
        </div>
        <div style={{ display: "flex", fontFamily: "Display", fontSize: 64, textTransform: "uppercase", color: C.ivory }}>belum diperbaiki</div>
        <div style={{ display: "flex", fontSize: 36, color: C.grey, marginTop: 14 }}>
          {where}
          {days >= 365 ? ` · ${formatDayCount(days)}` : ""}
        </div>
      </div>
    ),
    // The claim note sits in the footer row so the body never grows a fourth line.
    footer: (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
        {supports}
        {claimed && (
          <div style={{ display: "flex", fontSize: 24, color: C.ivory, border: `2px dashed ${C.ivory}`, padding: "4px 12px" }}>
            Klaim diperbaiki, belum dikonfirmasi warga
          </div>
        )}
      </div>
    ),
  });
}
