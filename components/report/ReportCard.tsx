"use client";

import Link from "next/link";
import { CaptureStamp, formatReportStamp } from "./CaptureStamp";
import type { ReactNode } from "react";
import type { Report } from "@/lib/types";
import { AUTHORITY_LABEL, DAMAGE_LABEL, DURATION_LABEL, LANE_LABEL } from "@/lib/labels";
import { DaysCounter } from "./DaysCounter";
import { SupportButton } from "./SupportButton";
import { StatusTimeline } from "./StatusTimeline";
import { RepairProgress } from "./RepairProgress";
import { BeforeAfterSlider } from "./BeforeAfterSlider";
import { ShareActions } from "./ShareActions";
import { isVerified } from "@/lib/domain/staff";
import { DamageBadge, DangerBadge, StatusBadge, VerifiedBadge } from "./Badges";

type Props = {
  report: Report;
  variant?: "full" | "compact";
  /** Heading level for the card title (keeps document outline valid where it is used). */
  headingLevel?: 1 | 2 | 3;
  /** Slot for the citizen fix-confirmation entry point (dialog lands in build step 7). */
  repairAction?: ReactNode;
  className?: string;
};

const title = (r: Report) => `${DAMAGE_LABEL[r.damage_type]}${r.road_name ? `, ${r.road_name}` : ""}`;

/**
 * The one card used wherever a report appears: map panel, detail page,
 * duplicate check, route hazard list, "most supported" lists.
 */
export function ReportCard({ report: r, variant = "full", headingLevel = 2, repairAction, className = "" }: Props) {
  const H = headingLevel === 1 ? "h1" : headingLevel === 2 ? "h2" : "h3";
  const alt = `Foto ${DAMAGE_LABEL[r.damage_type].toLowerCase()} di ${r.road_name ?? "ruas jalan"}, ${r.region_name}`;

  if (variant === "compact") {
    return (
      <article className={`flex gap-3 rounded-sign border border-line bg-surface p-3 ${className}`}>
        <Link href={`/laporan/${r.id}`} className="shrink-0" tabIndex={-1} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={r.photo_url} alt="" width={96} height={72} loading="lazy" decoding="async" className="h-[72px] w-24 rounded-sign object-cover" />
        </Link>
        <div className="min-w-0 flex-1 space-y-2">
          <H className="truncate font-sans text-base font-semibold normal-case leading-tight tracking-normal text-ivory">
            <Link href={`/laporan/${r.id}`} className="hover:text-signal hover:underline">
              {title(r)}
            </Link>
          </H>
          <p className="truncate text-xs text-muted">{r.region_name}</p>
          <div className="flex flex-wrap gap-1.5">
            {isVerified(r) && <VerifiedBadge />}
            <DangerBadge level={r.danger_level} />
            {r.status !== "verified" && r.status !== "pending_verification" && <StatusBadge status={r.status} stale={r.claim_stale} />}
          </div>
          <DaysCounter report={r} />
          <SupportButton reportId={r.id} initialCount={r.upvotes} initialActive={r.upvoted_by_me} size="sm" />
        </div>
      </article>
    );
  }

  const repaired = r.status === "repaired";
  const verified = isVerified(r);

  return (
    <article className={`overflow-hidden rounded-sign border border-line bg-surface ${className}`} aria-labelledby={`rc-${r.id}`}>
      {repaired ? (
        <BeforeAfterSlider
          beforeUrl={r.before_photo_url}
          afterUrl={r.after_photo_url}
          beforeDate={r.reported_at}
          afterDate={r.fixed_at}
          subject={`${DAMAGE_LABEL[r.damage_type].toLowerCase()} di ${r.road_name ?? r.region_name}`}
          className="p-3"
        />
      ) : (
        <div className="relative aspect-[4/3] bg-asphalt">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={r.photo_url} alt={alt} width={800} height={600} loading="lazy" decoding="async" className="h-full w-full object-cover" />
          {r.needs_human_review && (
            <span className="absolute left-2 top-2 rounded-sign bg-asphalt px-2 py-1 font-mono text-[11px] uppercase text-ivory">
              {r.review_reasons?.some((x) => x !== "classifier") ? "Menunggu tinjauan moderator" : "Hasil foto ditinjau manual"}
            </span>
          )}
          {r.captured_at && <CaptureStamp>{formatReportStamp(r.captured_at, r.capture_accuracy_m)}</CaptureStamp>}
        </div>
      )}

      <div className="space-y-5 p-4 sm:p-5">
        <header className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <StatusBadge status={r.status} stale={r.claim_stale} />
            {isVerified(r) && r.status !== "verified" && <VerifiedBadge />}
            <DangerBadge level={r.danger_level} />
            <DamageBadge type={r.damage_type} severity={r.severity} />
          </div>
          <H id={`rc-${r.id}`} className="text-3xl text-ivory">
            {title(r)}
          </H>
          <p className="text-muted">
            {r.region_name} · <span className="font-mono text-xs">{r.lat.toFixed(5)}, {r.lng.toFixed(5)}</span>
          </p>
        </header>

        <DaysCounter report={r} variant="large" />

        <SupportButton reportId={r.id} initialCount={r.upvotes} initialActive={r.upvoted_by_me} withCopy />

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-line py-4 text-sm">
          <Fact label="Posisi">{LANE_LABEL[r.lane_position]}</Fact>
          <Fact label="Penerangan">
            {r.is_lit ? "Ada lampu jalan" : (
              <>
                <span aria-hidden="true" className="text-signal">◐ </span>Gelap saat malam
                {!verified && <Unchecked />}
              </>
            )}
          </Fact>
          <Fact label="Kecelakaan">
            {r.causes_accidents ? (
              <>
                <span aria-hidden="true" className="text-danger">▲ </span>Pernah menyebabkan kecelakaan
                {!verified && <Unchecked />}
              </>
            ) : (
              "Tidak dilaporkan"
            )}
          </Fact>
          <Fact label="Sudah ada sejak">{r.duration_estimate ? DURATION_LABEL[r.duration_estimate] : "Tidak diisi"}</Fact>
          <Fact label="Kewenangan">{AUTHORITY_LABEL[r.road_authority]}</Fact>
          <Fact label="ID laporan">
            <span className="font-mono">{r.id}</span>
          </Fact>
        </dl>

        {r.description && <blockquote className="border-l-4 border-signal pl-3 text-ivory">&ldquo;{r.description}&rdquo;</blockquote>}

        {/* Stays mounted after the status flips to "repaired" so an open confirmation dialog keeps its result. */}
        <section aria-labelledby={`fix-${r.id}`} className="space-y-3 rounded-sign border border-line bg-asphalt p-4">
          <h3 id={`fix-${r.id}`} className="text-xl text-ivory">
            Konfirmasi perbaikan
          </h3>
          <p className="text-sm text-muted">
            {repaired
              ? "Perbaikan dikonfirmasi 2 warga berbeda dengan foto sesudah dari lokasi."
              : 'Status "Diperbaiki" butuh 2 warga berbeda yang mengirim foto sesudah dari lokasi, ditambah klaim instansi atau persetujuan moderator. Klaim instansi saja tidak cukup.'}
          </p>
          <RepairProgress report={r} />
          {repairAction}
        </section>

        <section aria-labelledby={`tl-${r.id}`}>
          <h3 id={`tl-${r.id}`} className="mb-3 text-xl text-ivory">
            Riwayat
          </h3>
          <StatusTimeline report={r} />
        </section>

        <ShareActions report={r} />
      </div>
    </article>
  );
}

/** The reporter's own answer: it raises the danger level only after staff verify the report (lib/domain/newReport.ts). */
function Unchecked() {
  return <span className="block text-xs text-muted">Menurut pelapor, belum diverifikasi</span>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="text-ivory">{children}</dd>
    </div>
  );
}
