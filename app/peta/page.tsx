import type { Metadata } from "next";
import { Suspense } from "react";
import { MapExplorer } from "@/components/peta/MapExplorer";

export const metadata: Metadata = {
  title: "Peta Laporan",
  description: "Peta jalan rusak yang dilaporkan warga: tingkat bahaya, status perbaikan, dan berapa lama dibiarkan.",
};

export default function PetaPage() {
  return (
    <Suspense fallback={<div className="h-[calc(100dvh-4rem)] bg-asphalt" />}>
      <MapExplorer />
    </Suspense>
  );
}
