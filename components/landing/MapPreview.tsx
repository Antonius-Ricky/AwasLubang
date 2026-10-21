"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getReports } from "@/lib/api/reports";
import type { Report } from "@/lib/types";
import { LazyMap } from "@/components/map/LazyMap";
import { ErrorState } from "@/components/ui/States";

/**
 * Non-interactive map preview on the landing page. The map bundle and tiles
 * are only requested once the section scrolls near the viewport.
 */
export function MapPreview() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setVisible(true), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const load = () => {
    setError(null);
    getReports({ regionId: undefined, provinceId: "dki-jakarta" })
      .then((r) => setReports(r.items))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Gagal memuat."));
  };
  useEffect(() => {
    if (visible) load();
  }, [visible]);

  return (
    <div ref={ref} className="relative mt-8 aspect-[16/9] w-full overflow-hidden rounded-sign border border-line bg-surface sm:aspect-[21/9]">
      {error ? (
        <div className="p-4">
          <ErrorState message={error} onRetry={load} />
        </div>
      ) : visible && reports ? (
        <>
          <LazyMap reports={reports} interactive={false} label="Pratinjau peta laporan di Jakarta" />
          <Link
            href="/peta"
            className="absolute inset-0 z-10 flex items-end justify-start p-4 focus-visible:outline-offset-[-4px]"
            aria-label="Buka peta penuh"
          >
            <span className="rounded-sign bg-signal px-3 py-2 font-display font-bold uppercase text-asphalt">
              {reports.length} laporan di Jakarta · Buka peta
            </span>
          </Link>
        </>
      ) : (
        <div className="flex h-full items-center justify-center" role="status">
          <span className="font-mono text-xs uppercase tracking-wider text-muted">Memuat pratinjau peta…</span>
        </div>
      )}
    </div>
  );
}
