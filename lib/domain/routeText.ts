import type { Report, RouteAlternative, RouteHazard, RouteResult } from "@/lib/types";
import { DAMAGE_LABEL, LANE_LABEL, VEHICLE_LABEL } from "@/lib/labels";
import { formatDayCount, reportDayCount } from "@/lib/utils/days";

/** "320 m", "1,2 km" */
export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} km`;
}

/** "14 menit", "1 jam 5 menit" */
export function formatDuration(s: number): string {
  const min = Math.max(1, Math.round(s / 60));
  if (min < 60) return `${min} menit`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} jam ${rest} menit` : `${h} jam`;
}

function damagePhrase(r: Report): string {
  if (r.damage_type === "pothole") return r.severity === "severe" ? "lubang dalam" : r.severity === "minor" ? "lubang kecil" : "lubang";
  return DAMAGE_LABEL[r.damage_type].toLowerCase();
}

/** "320 m dari titik awal: lubang dalam, lajur kiri, dilaporkan 43 hari lalu, 128 orang kena" */
export function describeHazard(h: RouteHazard, night: boolean, now = Date.now()): string {
  const r = h.report;
  const parts = [
    damagePhrase(r),
    LANE_LABEL[r.lane_position],
    `dilaporkan ${formatDayCount(reportDayCount(r, now))} lalu`,
    `${r.upvotes.toLocaleString("id-ID")} orang kena`,
  ];
  if (night && !r.is_lit) parts.push("gelap tanpa lampu");
  if (r.causes_accidents) parts.push("pernah ada kecelakaan");
  return `${formatDistance(h.distance_from_start_m)} dari titik awal: ${parts.join(", ")}`;
}

function countsText(a: RouteAlternative): string {
  const total = a.hazards.length;
  if (!total) return "tanpa lubang terlapor";
  const high = a.counts.high ? ` (${a.counts.high} bahaya tinggi)` : "";
  return `${total} titik rusak${high}`;
}

/** WhatsApp-ready summary. */
export function buildRouteShareText(res: RouteResult, url: string): string {
  const best = res.alternatives.find((a) => a.is_smoothest)!;
  const fast = res.alternatives.find((a) => a.is_fastest)!;
  const mode = `${VEHICLE_LABEL[res.options.vehicle].toLowerCase()}${res.options.night ? ", malam" : ""}`;
  const line = (a: RouteAlternative) =>
    `${a.name}: skor ${a.score}/100 (${a.label}), ${formatDistance(a.distance_m)}, ±${formatDuration(a.duration_s)}, ${countsText(a)}`;
  const lines = [
    `Cek rute AwasLubang: ${res.origin.label} → ${res.destination.label} (${mode})`,
    `Paling mulus: ${line(best)}`,
    fast.id !== best.id ? `Tercepat: ${line(fast)}` : null,
    url,
  ];
  return lines.filter(Boolean).join("\n");
}
