"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { Report } from "@/lib/types";
import { ReportCard } from "@/components/report/ReportCard";
import { ErrorState, LoadingBlock, Skeleton } from "@/components/ui/States";

/**
 * Report details next to the map: a right-hand side panel on desktop, a
 * bottom sheet on mobile. Non-modal (the map stays usable); focus moves to
 * the panel when it opens, Escape closes it.
 */
export function ReportPanel({
  report,
  loading,
  error,
  onRetry,
  onClose,
}: {
  report: Report | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, [report?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label="Detail laporan"
      className="fixed inset-x-0 bottom-0 z-30 max-h-[78dvh] overflow-y-auto rounded-t-[6px] border-t-4 border-signal bg-asphalt shadow-[0_-12px_30px_rgba(0,0,0,0.6)] outline-none
                 lg:absolute lg:inset-x-auto lg:bottom-3 lg:right-3 lg:top-3 lg:max-h-none lg:w-[440px] lg:rounded-sign lg:border lg:border-t-4 lg:border-line lg:border-t-signal"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-asphalt px-3 py-2">
        <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line lg:hidden" />
        {report && (
          <Link href={`/laporan/${report.id}`} className="font-display text-sm font-bold uppercase text-signal underline-offset-4 hover:underline">
            Buka halaman laporan
          </Link>
        )}
        <button
          type="button"
          onClick={onClose}
          className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-sign border border-line text-ivory hover:border-signal"
        >
          <span className="sr-only">Tutup detail laporan</span>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2.2" />
          </svg>
        </button>
      </div>
      <div className="p-3">
        {loading && !report ? (
          <LoadingBlock label="Memuat laporan">
            <div className="space-y-3">
              <Skeleton className="aspect-[4/3] w-full" />
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-28 w-full" />
            </div>
          </LoadingBlock>
        ) : error ? (
          <ErrorState message={error} onRetry={onRetry} />
        ) : report ? (
          <ReportCard
            report={report}
            repairAction={<p className="text-sm text-muted">Tombol &quot;Konfirmasi perbaikan&quot; dari lokasi segera hadir.</p>}
          />
        ) : null}
      </div>
    </aside>
  );
}
