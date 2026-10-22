"use client";

import Link from "next/link";
import type { LeaderboardRow, LeaderboardView } from "@/lib/types";
import { getLeaderboard } from "@/lib/api/regions";
import { useAsync } from "@/lib/hooks/useAsync";
import { regionHref } from "@/components/region/Leaderboard";
import { ChangeIndicator, RepairRateBar } from "@/components/region/StatParts";
import { ErrorState, LoadingBlock, Skeleton } from "@/components/ui/States";

/** Top 3 of each view, ranked by average days unrepaired (fair across region sizes). */
export function LeaderboardPreview() {
  const data = useAsync(async () => {
    const [s, t] = await Promise.all([
      getLeaderboard({ metric: "avg_days_open", view: "sorotan" }),
      getLeaderboard({ metric: "avg_days_open", view: "teladan" }),
    ]);
    return { sorotan: s.ranked.slice(0, 3), teladan: t.ranked.slice(0, 3) };
  }, []);

  if (data.loading && !data.data)
    return (
      <LoadingBlock label="Memuat peringkat daerah">
        <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-64" />)}</div>
      </LoadingBlock>
    );
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  if (!data.data) return null;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Column view="sorotan" rows={data.data.sorotan} />
      <Column view="teladan" rows={data.data.teladan} />
    </div>
  );
}

function Column({ view, rows }: { view: LeaderboardView; rows: LeaderboardRow[] }) {
  const sorotan = view === "sorotan";
  return (
    <section aria-labelledby={`lp-${view}`} className="rounded-sign border border-line bg-surface">
      <header className={`flex items-center justify-between rounded-t-sign px-4 py-3 ${sorotan ? "bg-signal text-asphalt" : "border-b-2 border-ivory text-ivory"}`}>
        <h3 id={`lp-${view}`} className="text-2xl">{sorotan ? "▼ Sorotan" : "▲ Teladan"}</h3>
        <span className="font-mono text-[11px] uppercase">{sorotan ? "rata-rata hari terlama" : "rata-rata hari tersingkat"}</span>
      </header>
      <ol className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.region.id}>
            <Link href={regionHref(r.region)} className="flex items-center gap-3 px-4 py-3 hover:bg-line/40">
              <span className="font-mono text-2xl font-bold text-signal">{r.rank}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ivory">{r.region.name}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  <span><span className="font-mono text-ivory">{r.stats.open}</span> terbuka</span>
                  <RepairRateBar rate={r.stats.repair_rate} />
                  <ChangeIndicator value={r.stats.change_30d} />
                </span>
              </span>
              <span className="text-right">
                <span className="block font-mono text-2xl font-bold text-ivory">{r.stats.avg_days_open}</span>
                <span className="block text-[10px] uppercase text-muted">hari rata-rata</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <Link href={`/daerah${sorotan ? "" : "?view=teladan"}`} className="block border-t border-line px-4 py-3 text-sm text-signal underline-offset-4 hover:underline">
        Lihat peringkat lengkap
      </Link>
    </section>
  );
}
