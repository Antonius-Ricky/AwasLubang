"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { LeaderboardMetric, LeaderboardRow, LeaderboardView } from "@/lib/types";
import { DEFAULT_MIN_REPORTS, getLeaderboard, getProvinces } from "@/lib/api/regions";
import { useAsync } from "@/lib/hooks/useAsync";
import { METRIC_LABEL } from "@/lib/labels";
import { EmptyState, ErrorState, LoadingBlock, Skeleton } from "@/components/ui/States";
import { ChangeIndicator, RepairRateBar } from "./StatParts";

const METRICS: LeaderboardMetric[] = ["avg_days_open", "open_count", "repair_rate"];
const THRESHOLDS = [3, 5, 10, 20];
type SortKey = "rank" | "name" | "open" | "avg" | "rate" | "supports" | "change";

export const regionHref = (r: { province_id: string; slug: string }) => `/daerah/${r.province_id}/${r.slug}`;

export function Leaderboard() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // URL-synced state: ?prov=&metric=&view=&min=&q=
  const view: LeaderboardView = params.get("view") === "teladan" ? "teladan" : "sorotan";
  const metric = (METRICS.includes(params.get("metric") as LeaderboardMetric) ? params.get("metric") : "avg_days_open") as LeaderboardMetric;
  const prov = params.get("prov") ?? "";
  const q = params.get("q") ?? "";
  const minParam = Number(params.get("min"));
  const minReports = params.get("min") === "0" ? 1 : THRESHOLDS.includes(minParam) ? minParam : DEFAULT_MIN_REPORTS;
  const thresholdOn = params.get("min") !== "0";

  const [search, setSearch] = useState(q);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "rank", dir: 1 });

  const setParam = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) (v === null || v === "" ? next.delete(k) : next.set(k, v));
    router.replace(`${pathname}${next.toString() ? `?${next}` : ""}`, { scroll: false });
  };

  const provinces = useAsync(getProvinces, []);
  const board = useAsync(() => getLeaderboard({ metric, view, province: prov || undefined, minReports, search: q || undefined }), [metric, view, prov, minReports, q]);

  const rows = useMemo(() => {
    const list = [...(board.data?.ranked ?? [])];
    const val = (r: LeaderboardRow): number | string => {
      switch (sort.key) {
        case "rank": return r.rank ?? 0;
        case "name": return r.region.name;
        case "open": return r.stats.open;
        case "avg": return r.stats.avg_days_open;
        case "rate": return r.stats.repair_rate;
        case "supports": return r.stats.total_supports;
        case "change": return r.stats.change_30d;
      }
    };
    return list.sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      return (typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number)) * sort.dir;
    });
  }, [board.data, sort]);

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "name" || key === "rank" ? 1 : -1 }));

  const sortProps = { sort, onSort: toggleSort };

  return (
    <div className="space-y-6">
      {/* View tabs */}
      <div role="tablist" aria-label="Tampilan peringkat" className="grid max-w-md grid-cols-2 gap-1 rounded-sign border border-line p-1">
        {(["sorotan", "teladan"] as LeaderboardView[]).map((v) => (
          <button
            key={v}
            role="tab"
            type="button"
            aria-selected={view === v}
            aria-controls="leaderboard-panel"
            onClick={() => setParam({ view: v === "sorotan" ? null : v })}
            className="h-11 rounded-sign font-display text-lg font-bold uppercase text-muted aria-selected:bg-signal aria-selected:text-asphalt"
          >
            {v === "sorotan" ? "▼ Sorotan" : "▲ Teladan"}
          </button>
        ))}
      </div>
      <p className="-mt-3 text-sm text-muted">
        {view === "sorotan" ? "Terburuk lebih dulu menurut metrik yang dipilih." : "Terbaik lebih dulu menurut metrik yang dipilih."}
      </p>

      {/* Controls */}
      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr_1fr]">
        <fieldset>
          <legend className="mb-1 text-sm text-muted">Metrik</legend>
          <div className="flex flex-wrap gap-1">
            {METRICS.map((m) => (
              <label key={m} className="cursor-pointer">
                <input type="radio" name="metric" checked={metric === m} onChange={() => setParam({ metric: m === "avg_days_open" ? null : m })} className="peer sr-only" />
                <span className="inline-flex min-h-10 items-center rounded-sign border-2 border-line px-3 text-sm text-ivory peer-checked:border-signal peer-checked:text-signal peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-signal">
                  {METRIC_LABEL[m]}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="lb-prov" className="mb-1 block text-sm text-muted">Provinsi</label>
          <select id="lb-prov" value={prov} onChange={(e) => setParam({ prov: e.target.value })} className="h-11 w-full rounded-sign border border-line bg-asphalt px-3 text-ivory">
            <option value="">Semua provinsi</option>
            {(provinces.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setParam({ q: search.trim() });
          }}
        >
          <label htmlFor="lb-q" className="mb-1 block text-sm text-muted">Cari kota/kabupaten</label>
          <div className="flex">
            <input id="lb-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => search.trim() !== q && setParam({ q: search.trim() })}
              placeholder="mis. Bandung" className="h-11 min-w-0 flex-1 rounded-l-sign border border-line bg-asphalt px-3 text-ivory placeholder:text-muted" />
            <button type="submit" className="h-11 rounded-r-sign bg-signal px-3 font-display font-bold uppercase text-asphalt">Cari</button>
          </div>
        </form>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-sign border border-line bg-surface p-3 text-sm">
        <label className="inline-flex cursor-pointer items-center gap-2 text-ivory">
          <input type="checkbox" checked={thresholdOn} onChange={(e) => setParam({ min: e.target.checked ? null : "0" })} className="h-4 w-4 accent-[#F5B800]" />
          Ambang minimum laporan
        </label>
        <label className="inline-flex items-center gap-2 text-muted">
          <span className="sr-only">Jumlah minimum laporan</span>
          <select value={thresholdOn ? minReports : DEFAULT_MIN_REPORTS} disabled={!thresholdOn} onChange={(e) => setParam({ min: e.target.value === String(DEFAULT_MIN_REPORTS) ? null : e.target.value })}
            className="h-9 rounded-sign border border-line bg-asphalt px-2 font-mono text-ivory disabled:opacity-40">
            {THRESHOLDS.map((t) => <option key={t} value={t}>{t}+</option>)}
          </select>
          laporan terverifikasi agar masuk peringkat
        </label>
        <Link href="/metodologi#peringkat" className="ml-auto text-signal underline underline-offset-4">Cara menghitung</Link>
      </div>

      {/* Table */}
      <div id="leaderboard-panel" role="tabpanel" aria-busy={board.loading}>
        <p aria-live="polite" className="sr-only">
          {board.loading ? "Memuat peringkat." : board.data ? `${board.data.ranked.length} daerah diperingkat, ${board.data.insufficient.length} dengan data belum cukup.` : ""}
        </p>
        {board.loading && !board.data ? (
          <LoadingBlock label="Memuat peringkat">
            <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>
          </LoadingBlock>
        ) : board.error ? (
          <ErrorState message={board.error} onRetry={board.reload} />
        ) : !rows.length ? (
          <EmptyState title="Tidak ada daerah yang cocok">Coba provinsi lain, kata kunci lain, atau turunkan ambang minimum.</EmptyState>
        ) : (
          <div className={`overflow-x-auto rounded-sign border border-line ${board.loading ? "opacity-60" : ""}`}>
            <table className="w-full min-w-[46rem] text-left text-sm">
              <caption className="sr-only">
                Peringkat {view} berdasarkan {METRIC_LABEL[metric].toLowerCase()}. Kolom bisa diurutkan.
              </caption>
              <thead className="bg-surface">
                <tr>
                  <SortTh {...sortProps} k="rank">#</SortTh>
                  <SortTh {...sortProps} k="name">Daerah</SortTh>
                  <SortTh {...sortProps} k="open" className={metric === "open_count" ? "bg-line/40" : ""}>Terbuka</SortTh>
                  <SortTh {...sortProps} k="avg" className={metric === "avg_days_open" ? "bg-line/40" : ""}>Rata-rata hari</SortTh>
                  <SortTh {...sortProps} k="rate" className={metric === "repair_rate" ? "bg-line/40" : ""}>Diperbaiki</SortTh>
                  <SortTh {...sortProps} k="supports">Dukungan warga</SortTh>
                  <SortTh {...sortProps} k="change">30 hari</SortTh>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.region.id} className="border-t border-line hover:bg-surface">
                    <td className="px-3 py-3">
                      <span className={`inline-flex h-8 w-8 items-center justify-center rounded-sign font-mono font-bold ${r.rank && r.rank <= 3 ? "bg-signal text-asphalt" : "border border-line text-ivory"}`}>
                        {r.rank}
                      </span>
                    </td>
                    <th scope="row" className="px-3 py-3 font-normal">
                      <Link href={regionHref(r.region)} className="font-semibold text-ivory hover:text-signal hover:underline">{r.region.name}</Link>
                      <span className="block text-xs text-muted">{r.region.province_name} · {r.stats.total} laporan</span>
                    </th>
                    <td className="px-3 py-3 font-mono text-ivory tnum">{r.stats.open}</td>
                    <td className="px-3 py-3 font-mono text-ivory tnum">{r.stats.avg_days_open.toLocaleString("id-ID")}</td>
                    <td className="px-3 py-3"><RepairRateBar rate={r.stats.repair_rate} /></td>
                    <td className="px-3 py-3 font-mono text-ivory tnum">{r.stats.total_supports.toLocaleString("id-ID")}</td>
                    <td className="px-3 py-3"><ChangeIndicator value={r.stats.change_30d} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {board.data && board.data.insufficient.length > 0 && (
        <section aria-labelledby="kurang-title">
          <h2 id="kurang-title" className="text-2xl text-ivory">Data belum cukup</h2>
          <p className="mt-1 text-sm text-muted">
            Kurang dari {board.data.min_reports} laporan, jadi belum diperingkat. Sampel kecil gampang menyesatkan, ke arah mana pun.
          </p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {board.data.insufficient.map((r) => (
              <li key={r.region.id}>
                <Link href={regionHref(r.region)} className="flex items-center justify-between rounded-sign border border-dashed border-line px-3 py-2 hover:border-signal">
                  <span className="text-ivory">{r.region.name}</span>
                  <span className="font-mono text-xs text-muted">{r.stats.total} laporan</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Sortable column header (stable component so focus survives re-sorting). */
function SortTh({
  k,
  children,
  className = "",
  sort,
  onSort,
}: {
  k: SortKey;
  children: React.ReactNode;
  className?: string;
  sort: { key: SortKey; dir: 1 | -1 };
  onSort: (k: SortKey) => void;
}) {
  const active = sort.key === k;
  return (
    <th scope="col" aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={`whitespace-nowrap px-3 py-2 font-normal ${className}`}>
      <button type="button" onClick={() => onSort(k)} className="inline-flex items-center gap-1 text-left text-muted hover:text-ivory">
        {children}
        <span aria-hidden="true" className="font-mono text-[10px]">{active ? (sort.dir === 1 ? "▲" : "▼") : "↕"}</span>
      </button>
    </th>
  );
}
