"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Region, RegionStats } from "@/lib/types";
import { getRegionStats } from "@/lib/api/regions";
import { getReports } from "@/lib/api/reports";
import { useAsync } from "@/lib/hooks/useAsync";
import { useLiveReports } from "@/lib/state/reportStore";
import { DAMAGE_LABEL } from "@/lib/labels";
import { daysSince } from "@/lib/utils/days";
import { ReportCard } from "@/components/report/ReportCard";
import { BeforeAfterSlider } from "@/components/report/BeforeAfterSlider";
import { DaysCounter } from "@/components/report/DaysCounter";
import { MostSupported } from "@/components/landing/MostSupported";
import { LazyMap } from "@/components/map/LazyMap";
import { EmptyState, ErrorState, LoadingBlock, Skeleton } from "@/components/ui/States";
import { LaneDivider } from "@/components/ui/LaneDivider";
import { ChangeIndicator, RepairRateBar, TrendChart } from "./StatParts";

export function RegionDetail({ region }: { region: Region }) {
  const stats = useAsync(() => getRegionStats(region.id), [region.id]);
  return (
    <div className="space-y-12">
      <section aria-labelledby="angka-daerah">
        <h2 id="angka-daerah" className="sr-only">Angka daerah</h2>
        {stats.loading && !stats.data ? (
          <LoadingBlock label="Memuat statistik daerah">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
          </LoadingBlock>
        ) : stats.error ? (
          <ErrorState message={stats.error} onRetry={stats.reload} />
        ) : stats.data ? (
          <StatsGrid stats={stats.data} />
        ) : null}
      </section>

      {stats.data && (
        <section aria-labelledby="tren-title">
          <h2 id="tren-title" className="text-3xl text-ivory">Tren 12 minggu</h2>
          <p className="mb-4 mt-1 text-sm text-muted">Disusun ulang dari tanggal laporan dan tanggal perbaikan yang dikonfirmasi warga.</p>
          <div className="rounded-sign border border-line bg-surface p-4">
            <TrendChart points={stats.data.trend} />
          </div>
        </section>
      )}

      <LaneDivider />
      <MiniMap region={region} />
      <LaneDivider />

      <div className="grid gap-10 lg:grid-cols-2">
        <OldestOpen regionId={region.id} />
        <section aria-labelledby="dukung-title">
          <h2 id="dukung-title" className="text-3xl text-ivory">Paling banyak dikeluhkan</h2>
          <p className="mb-4 mt-1 text-sm text-muted">Laporan terbuka dengan dukungan &quot;saya juga kena&quot; terbanyak.</p>
          <MostSupported regionId={region.id} limit={4} />
        </section>
      </div>

      <RecentlyRepaired regionId={region.id} />
    </div>
  );
}

function StatsGrid({ stats: s }: { stats: RegionStats }) {
  const tiles: { label: string; value: React.ReactNode; note?: React.ReactNode }[] = [
    { label: "Total laporan", value: s.total.toLocaleString("id-ID") },
    { label: "Masih terbuka", value: s.open.toLocaleString("id-ID"), note: <ChangeIndicator value={s.change_30d} /> },
    { label: "Diperbaiki, dikonfirmasi warga", value: s.repaired_confirmed.toLocaleString("id-ID") },
    {
      label: "Klaim belum terkonfirmasi",
      value: s.claimed_unconfirmed.toLocaleString("id-ID"),
      note: s.claimed_stale ? <span className="text-xs text-muted">{s.claimed_stale} di antaranya lewat 14 hari</span> : null,
    },
    { label: "Disengketakan", value: s.disputed.toLocaleString("id-ID") },
    { label: "Tingkat perbaikan", value: <RepairRateBar rate={s.repair_rate} /> },
    { label: "Rata-rata hari belum diperbaiki", value: s.avg_days_open.toLocaleString("id-ID") },
    { label: "Dukungan warga", value: s.total_supports.toLocaleString("id-ID") },
  ];
  return (
    <div className="space-y-2">
      <div className="border-l-8 border-signal bg-surface p-5">
        <p className="font-display text-lg font-bold uppercase text-muted">Total hari kolektif belum diperbaiki</p>
        <p className="font-mono text-5xl font-bold text-signal sm:text-6xl">
          {s.collective_open_days.toLocaleString("id-ID")} <span className="font-display text-2xl uppercase text-ivory">hari</span>
        </p>
        {s.oldest_open_report && (
          <p className="mt-2 text-sm text-muted">
            Laporan tertua yang masih terbuka:{" "}
            <Link href={`/laporan/${s.oldest_open_report.id}`} className="text-ivory underline underline-offset-4 hover:text-signal">
              {DAMAGE_LABEL[s.oldest_open_report.damage_type]}
              {s.oldest_open_report.road_name ? `, ${s.oldest_open_report.road_name}` : ""}
            </Link>
            , <span className="font-mono text-ivory">{daysSince(s.oldest_open_report.reported_at).toLocaleString("id-ID")}</span> hari.
          </p>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-sign border border-line bg-line lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="bg-asphalt p-4">
            <dt className="text-sm text-muted">{t.label}</dt>
            <dd className="mt-1 font-mono text-3xl font-bold text-ivory">{t.value}</dd>
            {t.note && <dd className="mt-1">{t.note}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}

function MiniMap({ region }: { region: Region }) {
  const router = useRouter();
  const list = useAsync(() => getReports({ regionId: region.id }), [region.id]);
  const reports = useLiveReports(list.data?.items ?? EMPTY);
  return (
    <section aria-labelledby="peta-daerah">
      <h2 id="peta-daerah" className="text-3xl text-ivory">Peta {region.name}</h2>
      <p className="mb-4 mt-1 text-sm text-muted">Klik penanda untuk membuka laporannya.</p>
      <div className="h-80 overflow-hidden rounded-sign border border-line">
        {list.error ? (
          <div className="p-4"><ErrorState message={list.error} onRetry={list.reload} /></div>
        ) : (
          <LazyMap
            reports={reports}
            onSelect={(id) => id && router.push(`/laporan/${id}`)}
            initialView={{ center: [region.center.lng, region.center.lat], zoom: 11 }}
            label={`Peta laporan di ${region.name}`}
          />
        )}
      </div>
    </section>
  );
}
const EMPTY: never[] = [];

function OldestOpen({ regionId }: { regionId: string }) {
  const list = useAsync(() => getReports({ regionId, openOnly: true, sort: "oldest_open", limit: 4 }), [regionId]);
  return (
    <section aria-labelledby="tertua-title">
      <h2 id="tertua-title" className="text-3xl text-ivory">Paling lama dibiarkan</h2>
      <p className="mb-4 mt-1 text-sm text-muted">Laporan terbuka tertua. Penghitungnya belum berhenti.</p>
      {list.loading && !list.data ? (
        <LoadingBlock><div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-36" />)}</div></LoadingBlock>
      ) : list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data?.items.length ? (
        <EmptyState title="Tidak ada laporan terbuka">Semua tertangani. Kalimat yang jarang kami tulis.</EmptyState>
      ) : (
        <ol className="space-y-2">
          {list.data.items.map((r) => (
            <li key={r.id}><ReportCard report={r} variant="compact" headingLevel={3} /></li>
          ))}
        </ol>
      )}
    </section>
  );
}

function RecentlyRepaired({ regionId }: { regionId: string }) {
  const list = useAsync(() => getReports({ regionId, repairedOnly: true, sort: "recently_repaired", limit: 3 }), [regionId]);
  return (
    <section aria-labelledby="baru-title">
      <h2 id="baru-title" className="text-3xl text-ivory">Baru diperbaiki</h2>
      <p className="mb-4 mt-1 text-sm text-muted">Dikonfirmasi minimal dua warga dengan foto dari lokasi.</p>
      {list.loading && !list.data ? (
        <LoadingBlock><div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="aspect-[4/3]" />)}</div></LoadingBlock>
      ) : list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data?.items.length ? (
        <EmptyState title="Belum ada perbaikan yang dikonfirmasi warga">Klaim mungkin ada. Konfirmasinya belum.</EmptyState>
      ) : (
        <ul className="grid gap-6 md:grid-cols-3">
          {list.data.items.map((r) => (
            <li key={r.id} className="space-y-2">
              <BeforeAfterSlider
                beforeUrl={r.before_photo_url}
                afterUrl={r.after_photo_url}
                beforeDate={r.reported_at}
                afterDate={r.fixed_at}
                subject={`${DAMAGE_LABEL[r.damage_type].toLowerCase()} di ${r.road_name ?? "ruas jalan"}`}
              />
              <DaysCounter report={r} />
              <Link href={`/laporan/${r.id}`} className="block text-sm text-signal underline underline-offset-4">
                {DAMAGE_LABEL[r.damage_type]}{r.road_name ? `, ${r.road_name}` : ""}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
