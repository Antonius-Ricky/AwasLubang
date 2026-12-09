import type { DamageType, Report, Severity } from "@/lib/types";

/**
 * Initial, configurable policy for detecting concentrated road damage.
 * These are product defaults, not official government standards.
 */
export const GOVERNMENT_REPORT_THRESHOLD = {
  radiusMeters: 250,
  lookbackDays: 30,
  minimumReports: 5,
  minimumDistinctSites: 3,
  minimumModerateOrSevere: 3,
  minimumHighDanger: 2,
  duplicateSiteRadiusMeters: 20,
} as const;

export type DamageCluster = {
  id: string;
  center: { lat: number; lng: number };
  reports: Report[];
  distinctSites: number;
  radiusMeters: number;
  from: string;
  to: string;
  severityCounts: Record<Severity, number>;
  highDangerCount: number;
  damageTypeCounts: Record<DamageType, number>;
  roads: string[];
};

export type GovernmentReportDocument = {
  title: string;
  reference: string;
  generatedAt: string;
  contactEmail: string;
  cluster: DamageCluster;
  summary: string;
  analysis: string[];
  recommendations: string[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Great-circle distance between two GPS coordinates, in metres. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const earthRadiusMeters = 6_371_000;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const lat1 = radians(a.lat);
  const lat2 = radians(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(h));
}

function distinctSiteCount(reports: Report[]) {
  const sites: { lat: number; lng: number }[] = [];
  for (const report of reports) {
    if (!sites.some((site) => distanceMeters(site, report) <= GOVERNMENT_REPORT_THRESHOLD.duplicateSiteRadiusMeters)) {
      sites.push({ lat: report.lat, lng: report.lng });
    }
  }
  return sites.length;
}

function candidateClusters(reports: Report[]): Report[][] {
  const candidates = reports.map((anchor) =>
    reports.filter((report) => distanceMeters(anchor, report) <= GOVERNMENT_REPORT_THRESHOLD.radiusMeters),
  );
  candidates.sort((a, b) => b.length - a.length);

  return candidates;
}

function deduplicateClusters(groups: Report[][]) {
  const selected: Report[][] = [];
  for (const candidate of groups) {
    const ids = new Set(candidate.map((r) => r.id));
    const duplicatesExisting = selected.some((existing) => {
      const overlap = existing.filter((r) => ids.has(r.id)).length;
      return overlap / Math.min(existing.length, candidate.length) >= 0.6;
    });
    if (!duplicatesExisting) selected.push(candidate);
  }
  return selected;
}

/**
 * Find concentrated areas among open, recent, review-cleared reports.
 * A report's GPS point is used as the centre of each 250 m search circle.
 */
export function detectDamageClusters(reports: Report[], now = Date.now()): DamageCluster[] {
  const cutoff = now - GOVERNMENT_REPORT_THRESHOLD.lookbackDays * DAY_MS;
  const eligible = reports.filter((report) => {
    const timestamp = Date.parse(report.reported_at);
    return report.status !== "repaired" && !report.needs_human_review && timestamp >= cutoff && timestamp <= now;
  });

  const qualifiedGroups = candidateClusters(eligible)
    .filter((group) => {
      const moderateOrSevere = group.filter((r) => r.severity === "moderate" || r.severity === "severe").length;
      const highDanger = group.filter((r) => r.danger_level === "high").length;
      return (
        group.length >= GOVERNMENT_REPORT_THRESHOLD.minimumReports &&
        distinctSiteCount(group) >= GOVERNMENT_REPORT_THRESHOLD.minimumDistinctSites &&
        moderateOrSevere >= GOVERNMENT_REPORT_THRESHOLD.minimumModerateOrSevere &&
        highDanger >= GOVERNMENT_REPORT_THRESHOLD.minimumHighDanger
      );
    });

  const clusters = deduplicateClusters(qualifiedGroups).map((group) => {
      const sorted = [...group].sort((a, b) => Date.parse(a.reported_at) - Date.parse(b.reported_at));
      const severityCounts: Record<Severity, number> = { minor: 0, moderate: 0, severe: 0 };
      const damageTypeCounts: Record<DamageType, number> = {
        pothole: 0,
        longitudinal_crack: 0,
        transverse_crack: 0,
        alligator_crack: 0,
      };
      for (const report of group) {
        severityCounts[report.severity] += 1;
        damageTypeCounts[report.damage_type] += 1;
      }
      const roads = [...new Set(group.map((r) => r.road_name?.trim()).filter((v): v is string => Boolean(v)))];
      // Use the actual search anchor so every report in this cluster is within
      // the stated radius of the displayed centre.
      const anchor = group.find((candidate) =>
        group.every((report) => distanceMeters(candidate, report) <= GOVERNMENT_REPORT_THRESHOLD.radiusMeters),
      );
      const center = anchor
        ? { lat: anchor.lat, lng: anchor.lng }
        : {
            lat: group.reduce((sum, report) => sum + report.lat, 0) / group.length,
            lng: group.reduce((sum, report) => sum + report.lng, 0) / group.length,
          };
      return {
        id: [...group.map((r) => r.id)].sort().join("-"),
        center,
        reports: sorted,
        distinctSites: distinctSiteCount(group),
        radiusMeters: GOVERNMENT_REPORT_THRESHOLD.radiusMeters,
        from: sorted[0]!.reported_at,
        to: sorted[sorted.length - 1]!.reported_at,
        severityCounts,
        highDangerCount: group.filter((r) => r.danger_level === "high").length,
        damageTypeCounts,
        roads,
      } satisfies DamageCluster;
  });

  return clusters.sort((a, b) => b.reports.length - a.reports.length);
}

const DAMAGE_LABEL: Record<DamageType, string> = {
  pothole: "Lubang jalan",
  longitudinal_crack: "Retak memanjang",
  transverse_crack: "Retak melintang",
  alligator_crack: "Retak buaya",
};

const SEVERITY_LABEL: Record<Severity, string> = { minor: "Ringan", moderate: "Sedang", severe: "Berat" };

export function buildGovernmentReport(cluster: DamageCluster, contactEmail: string, now = new Date()): GovernmentReportDocument {
  const typeSummary = Object.entries(cluster.damageTypeCounts)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => `${DAMAGE_LABEL[type as DamageType]} (${count})`)
    .join(", ");
  const severitySummary = Object.entries(cluster.severityCounts)
    .filter(([, count]) => count > 0)
    .map(([severity, count]) => `${SEVERITY_LABEL[severity as Severity].toLowerCase()}: ${count}`)
    .join(", ");
  const regionNames = [...new Set(cluster.reports.map((r) => r.region_name))].join(", ");
  const roadNames = cluster.roads.length ? cluster.roads.join(", ") : "Nama jalan belum tersedia pada data laporan";
  const summary = `Dalam periode ${new Date(cluster.from).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })} hingga ${new Date(cluster.to).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })}, AwasLubang menerima ${cluster.reports.length} laporan kerusakan jalan terbuka pada area pengamatan beradius ${cluster.radiusMeters} meter di sekitar ${regionNames}. Laporan tersebut mewakili sedikitnya ${cluster.distinctSites} titik kerusakan yang berbeda. Sebanyak ${cluster.highDangerCount} laporan ditandai memiliki tingkat bahaya tinggi.`;
  const analysis = [
    `Jenis kerusakan yang tercatat: ${typeSummary}.`,
    `Distribusi tingkat keparahan: ${severitySummary}.`,
    `Lokasi jalan yang tercantum pada laporan: ${roadNames}.`,
    `Seluruh laporan yang dihitung masih berstatus terbuka dan tidak sedang menunggu tinjauan manual pada saat dokumen dibuat.`,
  ];
  const recommendations = [
    "Melakukan pemeriksaan lapangan untuk memverifikasi kondisi dan dimensi kerusakan pada setiap titik koordinat.",
    "Memprioritaskan pemeriksaan pada titik dengan tingkat bahaya tinggi sebelum menentukan urutan pekerjaan perbaikan.",
    "Menentukan instansi penyelenggara jalan yang berwenang berdasarkan lokasi dan status ruas jalan.",
    "Memperbarui status penanganan setelah pemeriksaan atau perbaikan agar informasi pada AwasLubang tetap akurat.",
  ];
  const stamp = now.toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  return {
    title: "Laporan Kondisi Kerusakan Jalan",
    reference: `AL-GOV-${stamp}`,
    generatedAt: now.toISOString(),
    contactEmail: contactEmail.trim(),
    cluster,
    summary,
    analysis,
    recommendations,
  };
}
