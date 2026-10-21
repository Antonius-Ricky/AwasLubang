"use client";

import Link from "next/link";
import { getReportById, getReports } from "@/lib/api/reports";
import { useAsync } from "@/lib/hooks/useAsync";
import { DAMAGE_LABEL } from "@/lib/labels";
import { BeforeAfterSlider } from "@/components/report/BeforeAfterSlider";
import { DaysCounter } from "@/components/report/DaysCounter";
import { EmptyState, ErrorState, LoadingBlock, Skeleton } from "@/components/ui/States";

const FEATURED_ID = "demo-diperbaiki";

export function BeforeAfterShowcase() {
  const { data, error, loading, reload } = useAsync(async () => {
    const featured = await getReportById(FEATURED_ID);
    if (featured?.status === "repaired") return featured;
    const { items } = await getReports({ repairedOnly: true, sort: "recently_repaired", limit: 1 });
    return items[0] ?? null;
  }, []);

  if (loading && !data)
    return (
      <LoadingBlock label="Memuat contoh perbaikan">
        <Skeleton className="aspect-[4/3] w-full max-w-3xl" />
      </LoadingBlock>
    );
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState title="Belum ada perbaikan yang dikonfirmasi warga">Nah, itu juga data.</EmptyState>;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
      <BeforeAfterSlider
        beforeUrl={data.before_photo_url}
        afterUrl={data.after_photo_url}
        beforeDate={data.reported_at}
        afterDate={data.fixed_at}
        subject={`${DAMAGE_LABEL[data.damage_type].toLowerCase()} di ${data.road_name ?? data.region_name}`}
      />
      <div className="space-y-4">
        <p className="font-display text-2xl font-bold uppercase text-ivory">
          {data.road_name}, {data.region_name}
        </p>
        <DaysCounter report={data} variant="large" />
        <Link href={`/laporan/${data.id}`} className="inline-block text-signal underline underline-offset-4">
          Lihat riwayat lengkap laporan ini
        </Link>
      </div>
    </div>
  );
}
