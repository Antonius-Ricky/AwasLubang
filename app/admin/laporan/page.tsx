import type { Metadata } from "next";
import { GovernmentReportDashboard } from "@/components/admin/GovernmentReportDashboard";

export const metadata: Metadata = {
  title: "Laporan Pemerintah",
  description: "Pantau kepadatan kerusakan jalan dan siapkan dokumen rekomendasi AwasLubang.",
};

export default function GovernmentReportsPage() {
  return <GovernmentReportDashboard />;
}
