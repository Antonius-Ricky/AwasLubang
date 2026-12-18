import type {
  AgeBucket,
  CitizenVerdict,
  DamageType,
  DangerLevel,
  DurationEstimate,
  HideReason,
  LanePosition,
  LeaderboardMetric,
  RepairVerdict,
  ReportStatus,
  ReviewReason,
  RoadAuthority,
  Severity,
  StaffRole,
  VehicleMode,
} from "@/lib/types";
import type { AuditAction } from "@/lib/domain/staff";

/** Indonesian UI labels for API enums. Keep enums in English, copy here. */

export const STATUS_LABEL: Record<ReportStatus, string> = {
  pending_verification: "Menunggu Verifikasi",
  verified: "Terverifikasi",
  in_repair: "Dalam Perbaikan",
  repair_claimed: "Klaim Diperbaiki",
  disputed: "Disengketakan",
  repair_reported: "Perbaikan Menunggu Verifikasi",
  repaired: "Diperbaiki",
};

/** Why a report waits for a moderator (lib/domain/reportHold.ts). Shown to staff and, in short, on the report. */
export const REVIEW_REASON_LABEL: Record<ReviewReason, string> = {
  classifier: "Analisis foto belum yakin",
  near_duplicate: "Dekat laporan serupa, pelapor bilang lubang lain",
  new_device: "Laporan dari perangkat yang belum punya laporan terverifikasi",
  region_burst: "Banyak laporan di daerah ini dalam satu jam",
  photo_reused: "Foto sama dengan foto yang pernah dikirim dari tempat lain",
};

export const STATUS_ORDER: ReportStatus[] = [
  "pending_verification",
  "verified",
  "in_repair",
  "repair_claimed",
  "disputed",
  "repair_reported",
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

/* Staff dashboard */

export const ROLE_LABEL: Record<StaffRole, string> = {
  admin: "Admin",
  moderator: "Moderator",
  petugas: "Petugas dinas",
};

export const HIDE_REASON_LABEL: Record<HideReason, string> = {
  spam: "Spam",
  abuse: "Kasar atau menyerang orang",
  not_road_damage: "Bukan kerusakan jalan",
  duplicate: "Laporan ganda",
  private_info: "Memuat data pribadi",
  other: "Lainnya",
};

export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  "report.verify": "Memverifikasi laporan",
  "report.hide": "Menyembunyikan laporan",
  "report.start_repair": "Menandai dalam perbaikan",
  "report.claim_fix": "Mengklaim perbaikan",
  "fix_confirmation.accept": "Menerima konfirmasi perbaikan",
  "fix_confirmation.reject": "Menolak konfirmasi perbaikan",
  "report.approve_repair": "Menyetujui perbaikan yang dikonfirmasi warga",
  "report.reject_repair": "Menolak perbaikan yang dikonfirmasi warga",
  "staff.invite": "Mengundang staf",
  "staff.invite_revoke": "Mencabut undangan",
  "staff.join": "Bergabung lewat undangan",
  "staff.update": "Mengubah akun staf",
  "staff.reset_link": "Membuat link reset password",
  "auth.login": "Masuk",
  "auth.password_reset": "Mengganti password lewat link reset",
  "auth.password_change": "Mengganti password",
};
