"use client";

import { getReports } from "@/lib/api/reports";
import { useAsync } from "@/lib/hooks/useAsync";
import { ReportCard } from "@/components/report/ReportCard";
import { EmptyState, ErrorState, LoadingBlock, Skeleton } from "@/components/ui/States";

/**
 * Most-supported open reports. The mock has no per-support timestamps, so
 * "this week" is approximated by total supports among open reports.
 * TODO: real backend should rank by supports added in the last 7 days.
 */
export function MostSupported({ limit = 6, regionId }: { limit?: number; regionId?: string }) {
  const { data, error, loading, reload } = useAsync(
    () => getReports({ openOnly: true, sort: "supports", limit, regionId }),
    [limit, regionId],
  );

  if (loading && !data)
    return (
      <LoadingBlock label="Memuat laporan paling didukung">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: limit }, (_, i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      </LoadingBlock>
    );
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.items.length) return <EmptyState title="Belum ada laporan terbuka">Jarang terjadi. Nikmati selagi bisa.</EmptyState>;

  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {data.items.map((r) => (
        <li key={r.id}>
          <ReportCard report={r} variant="compact" headingLevel={3} className="h-full" />
        </li>
      ))}
    </ul>
  );
}
