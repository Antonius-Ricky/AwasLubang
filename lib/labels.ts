import type {
  AgeBucket,
  CitizenVerdict,
  DamageType,
  DangerLevel,
  DurationEstimate,
  LanePosition,
  LeaderboardMetric,
  RepairVerdict,
  ReportStatus,
  RoadAuthority,
  Severity,
  VehicleMode,
} from "@/lib/types";

/** Indonesian UI labels for API enums. Keep enums in English, copy here. */

export const STATUS_LABEL: Record<ReportStatus, string> = {
  pending_verification: "Menunggu Verifikasi",
  verified: "Terverifikasi",
  in_repair: "Dalam Perbaikan",
  repair_claimed: "Klaim Diperbaiki",
  disputed: "Disengketakan",
  repaired: "Diperbaiki",
};

export const STATUS_ORDER: ReportStatus[] = [
  "pending_verification",
  "verified",
  "in_repair",
  "repair_claimed",
  "disputed",
  "repaired",
];

export const DAMAGE_LABEL: Record<DamageType, string> = {
  pothole: "Lubang",
  longitudinal_crack: "Retak memanjang",
  transverse_crack: "Retak melintang",
  alligator_crack: "Retak kulit buaya",
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  minor: "Ringan",
  moderate: "Sedang",
  severe: "Parah",
};

export const DANGER_LABEL: Record<DangerLevel, string> = {
  low: "Bahaya rendah",
  medium: "Bahaya sedang",
  high: "Bahaya tinggi",
};

export const DURATION_LABEL: Record<DurationEstimate, string> = {
  lt_1w: "< 1 minggu",
  "1_4w": "1-4 minggu",
  "1_6m": "1-6 bulan",
  gt_6m: "> 6 bulan",
  gt_1y: "> 1 tahun",
};

export const LANE_LABEL: Record<LanePosition, string> = {
  left: "lajur kiri",
  center: "tengah jalan",
  right: "lajur kanan",
  full_width: "selebar jalan",
};

export const AUTHORITY_LABEL: Record<RoadAuthority, string> = {
  national: "Jalan nasional",
  provincial: "Jalan provinsi",
  regency_city: "Jalan kabupaten/kota",
  unknown: "Tidak tahu",
};

export const AGE_BUCKET_LABEL: Record<AgeBucket, string> = {
  lt30: "< 30 hari",
  "30_89": "30-89 hari",
  "90_179": "90-179 hari",
  "180_364": "180-364 hari",
  gte365: "1 tahun lebih",
};

export const REPAIR_VERDICT_LABEL: Record<RepairVerdict, string> = {
  repaired: "Terlihat sudah ditambal",
  still_damaged: "Terlihat masih rusak",
  unclear: "Belum jelas dari foto",
};

export const CITIZEN_VERDICT_LABEL: Record<CitizenVerdict, string> = {
  repaired: "Sudah diperbaiki",
  still_damaged: "Masih rusak",
};

export const METRIC_LABEL: Record<LeaderboardMetric, string> = {
  open_count: "Laporan terbuka",
  avg_days_open: "Rata-rata hari belum diperbaiki",
  repair_rate: "Persentase diperbaiki",
};

export const METRIC_SHORT: Record<LeaderboardMetric, string> = {
  open_count: "Terbuka",
  avg_days_open: "Rata-rata hari",
  repair_rate: "Diperbaiki",
};

export const VEHICLE_LABEL: Record<VehicleMode, string> = {
  motor: "Motor",
  mobil: "Mobil",
  sepeda: "Sepeda",
};
