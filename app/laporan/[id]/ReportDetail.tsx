"use client";

import Link from "next/link";
import { getReportById } from "@/lib/api/reports";
import { useAsync } from "@/lib/hooks/useAsync";
import { ReportCard } from "@/components/report/ReportCard";
import { EmptyState, ErrorState, LoadingBlock, Skeleton } from "@/components/ui/States";

export function ReportDetail({ id }: { id: string }) {
  const { data, error, loading, reload } = useAsync(() => getReportById(id), [id]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <nav aria-label="Remah roti" className="mb-4 text-sm text-muted">
        <Link href="/peta" className="hover:text-signal hover:underline">
          Peta
        </Link>{" "}
        / <span className="font-mono">{id}</span>
      </nav>

      {loading && !data ? (
        <LoadingBlock label="Memuat laporan">
          <div className="space-y-4 rounded-sign border border-line bg-surface p-4">
            <Skeleton className="aspect-[4/3] w-full" />
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-11 w-48" />
          </div>
        </LoadingBlock>
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data ? (
        <EmptyState title="Laporan tidak ditemukan">
          Mungkin tautannya salah ketik. Lubangnya mungkin masih ada, laporannya saja yang tidak.{" "}
          <Link href="/peta" className="text-signal underline">
            Buka peta
          </Link>
        </EmptyState>
      ) : (
        <ReportCard
          report={data}
          headingLevel={1}
          repairAction={
            <p className="text-sm text-muted">
              {/* TODO(step 7): replace with <FixConfirmationDialog /> trigger */}
              Tombol &quot;Konfirmasi perbaikan&quot; dari lokasi segera hadir.
            </p>
          }
        />
      )}
    </div>
  );
}
