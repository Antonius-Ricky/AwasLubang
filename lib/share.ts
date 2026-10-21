import type { Report } from "@/lib/types";
import { DAMAGE_LABEL, DANGER_LABEL, LANE_LABEL, STATUS_LABEL } from "@/lib/labels";
import { SITE_URL } from "@/lib/config";
import { formatDate, formatDayCount, reportDayCount } from "@/lib/utils/days";

export const reportUrl = (id: string) => `${SITE_URL}/laporan/${encodeURIComponent(id)}`;

const photoLink = (r: Report) => (r.photo_url.startsWith("data:") ? reportUrl(r.id) : `${SITE_URL}${r.photo_url}`);

/** Short text for WhatsApp / social. */
export function buildShareText(r: Report, now = Date.now()): string {
  const days = reportDayCount(r, now);
  const where = [r.road_name, r.region_name].filter(Boolean).join(", ");
  const head =
    r.status === "repaired"
      ? `Akhirnya diperbaiki setelah ${formatDayCount(days)}: ${DAMAGE_LABEL[r.damage_type].toLowerCase()} di ${where}.`
      : `${DAMAGE_LABEL[r.damage_type]} di ${where} sudah ${formatDayCount(days)} belum diperbaiki. ${r.upvotes.toLocaleString("id-ID")} warga bilang "saya juga kena".`;
  return `${head}\n${reportUrl(r.id)}`;
}

/**
 * Complaint draft for LAPOR! / email / social. States facts only:
 * location, dates, counts. No accusations, no names.
 */
export function buildComplaintDraft(r: Report, now = Date.now()): string {
  const days = reportDayCount(r, now);
  const lines = [
    `Perihal: Laporan kerusakan jalan, ${r.road_name ?? "ruas jalan"}, ${r.region_name}`,
    "",
    "Dengan hormat,",
    "",
    "Saya ingin menyampaikan laporan kerusakan jalan berikut:",
    `- Jenis kerusakan: ${DAMAGE_LABEL[r.damage_type]} (${DANGER_LABEL[r.danger_level].toLowerCase()}), ${LANE_LABEL[r.lane_position]}`,
    `- Lokasi: ${r.road_name ? `${r.road_name}, ` : ""}${r.region_name}`,
    `- Koordinat: ${r.lat.toFixed(6)}, ${r.lng.toFixed(6)} (https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=19/${r.lat}/${r.lng})`,
    `- Pertama dilaporkan: ${formatDate(r.reported_at)} (${formatDayCount(days)} ${r.status === "repaired" ? "hingga diperbaiki" : "yang lalu"})`,
    `- Status saat ini: ${STATUS_LABEL[r.status]}`,
    `- Jumlah warga yang terdampak dan mendukung laporan: ${r.upvotes.toLocaleString("id-ID")}`,
    r.causes_accidents ? "- Warga melaporkan lokasi ini pernah menyebabkan kecelakaan." : null,
    !r.is_lit ? "- Lokasi minim penerangan pada malam hari." : null,
    `- Foto: ${photoLink(r)}`,
    `- Tautan laporan: ${reportUrl(r.id)}`,
    "",
    "Mohon kiranya dapat ditindaklanjuti. Terima kasih.",
  ];
  return lines.filter((l) => l !== null).join("\n");
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for older browsers / insecure contexts.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}
