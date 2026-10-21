"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Report } from "@/lib/types";
import { copyText, reportUrl } from "@/lib/share";
import { StatusTimeline } from "@/components/report/StatusTimeline";
import { DangerBadge, DamageBadge } from "@/components/report/Badges";
import { DaysCounter } from "@/components/report/DaysCounter";

export function SuccessScreen({ report, onAnother }: { report: Report; onAnother: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState("");
  const url = reportUrl(report.id);

  useEffect(() => headingRef.current?.focus(), []);

  return (
    <div className="space-y-6">
      <div className="rounded-sign border-l-8 border-signal bg-surface p-5">
        <h2 ref={headingRef} tabIndex={-1} className="text-4xl text-ivory outline-none">
          Laporan terkirim
        </h2>
        <p className="mt-2 text-muted">
          Terima kasih. Laporanmu tercatat sebagai <span className="font-mono text-ivory">{report.id}</span> di {report.region_name}.
          Penghitung hari mulai berjalan sekarang.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <DamageBadge type={report.damage_type} severity={report.severity} />
          <DangerBadge level={report.danger_level} />
        </div>
        <DaysCounter report={report} className="mt-3" />
      </div>

      <div>
        <label htmlFor="share-url" className="mb-1 block text-sm text-muted">
          Tautan laporan, bagikan supaya warga lain bisa ikut mendukung
        </label>
        <div className="flex gap-2">
          <input id="share-url" readOnly value={url} className="h-11 min-w-0 flex-1 rounded-sign border border-line bg-asphalt px-3 font-mono text-sm text-ivory" onFocus={(e) => e.target.select()} />
          <button
            type="button"
            onClick={async () => setCopied((await copyText(url)) ? "Tautan disalin." : "Gagal menyalin, salin manual.")}
            className="h-11 rounded-sign bg-signal px-4 font-display font-bold uppercase text-asphalt hover:bg-ivory"
          >
            Salin
          </button>
        </div>
        <p aria-live="polite" className="mt-1 min-h-5 text-sm text-signal">
          {copied}
        </p>
      </div>

      <section aria-labelledby="next-title">
        <h3 id="next-title" className="mb-3 text-xl text-ivory">
          Yang terjadi berikutnya
        </h3>
        <StatusTimeline report={report} />
        <p className="mt-3 text-sm text-muted">
          Laporan baru dihitung &quot;Diperbaiki&quot; setelah dua warga mengonfirmasi dengan foto dari lokasi. Klaim saja tidak cukup.
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        <Link href={`/laporan/${report.id}`} className="inline-flex h-12 items-center rounded-sign bg-signal px-5 font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory">
          Lihat laporan
        </Link>
        <Link href={`/peta?laporan=${report.id}`} className="inline-flex h-12 items-center rounded-sign border-2 border-ivory px-5 font-display text-lg font-bold uppercase text-ivory hover:border-signal hover:text-signal">
          Lihat di peta
        </Link>
        <button type="button" onClick={onAnother} className="h-12 px-3 font-display font-bold uppercase text-muted underline underline-offset-4 hover:text-ivory">
          Laporkan kerusakan lain
        </button>
      </div>
    </div>
  );
}
