import type { Metadata } from "next";
import { getReportByIdForMetadata } from "@/lib/api/metadata";
import { DAMAGE_LABEL } from "@/lib/labels";
import { describeOpen, describeRepaired, reportDayCount } from "@/lib/utils/days";
import { ReportDetail } from "./ReportDetail";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const r = await getReportByIdForMetadata(id);
  if (!r) return { title: "Laporan tidak ditemukan" };
  const days = reportDayCount(r);
  const title = `${DAMAGE_LABEL[r.damage_type]} di ${r.road_name ?? r.region_name}`;
  const description = `${r.status === "repaired" ? describeRepaired(days) : describeOpen(days)}. ${r.region_name}. ${r.upvotes} warga bilang "saya juga kena".`;
  return {
    title,
    description,
    openGraph: { title, description, type: "article" },
  };
}

export default async function ReportPage({ params }: Params) {
  const { id } = await params;
  return <ReportDetail id={id} />;
}
