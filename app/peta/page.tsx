import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/ComingSoon";

export const metadata: Metadata = { title: "Peta Laporan" };

export default function Page() {
  return <ComingSoon title="Peta Laporan" step="langkah 5" />;
}
