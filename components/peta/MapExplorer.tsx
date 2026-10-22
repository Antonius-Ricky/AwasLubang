"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { getReportById, getReports } from "@/lib/api/reports";
import { getRegions } from "@/lib/api/regions";
import { useAsync } from "@/lib/hooks/useAsync";
import { useLiveReports } from "@/lib/state/reportStore";
import { LazyMap, type MapFocus } from "@/components/map/LazyMap";
import { CITY_VIEWS } from "@/components/map/mapStyle";
import { MarkerLegend } from "@/components/markers/HazardMarker";
import { ErrorState } from "@/components/ui/States";
import { FilterPanel } from "./FilterPanel";
import { ReportListPanel } from "./ReportListPanel";
import { ReportPanel } from "./ReportPanel";
import { EMPTY_FILTERS, activeFilterCount, toReportFilters, type MapFilterState } from "./mapFilters";

type Tab = "filter" | "list";

export function MapExplorer() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [filters, setFilters] = useState<MapFilterState>(EMPTY_FILTERS);
  const [tab, setTab] = useState<Tab>("filter");
  const [sideOpen, setSideOpen] = useState(true);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(params.get("laporan"));
  const drawerRef = useRef<HTMLDialogElement>(null);

  const filterKey = JSON.stringify(filters);
  const list = useAsync(() => getReports(toReportFilters(filters)), [filterKey]);
  const regions = useAsync(getRegions, []);
  const rawReports = useMemo(() => list.data?.items ?? [], [list.data]);
  // Session changes (claims, confirmations) update markers immediately.
  const reports = useLiveReports(rawReports);

  // Selected report: from the current list, or fetched (deep link / filtered out).
  const inList = reports.find((r) => r.id === selectedId) ?? null;
  const fetched = useAsync(
    () => (selectedId && !inList ? getReportById(selectedId) : Promise.resolve(null)),
    [selectedId, Boolean(inList)],
  );
  const selected = inList ?? fetched.data;

  // Keep ?laporan= in the URL so the view is shareable.
  useEffect(() => {
    const q = new URLSearchParams(params.toString());
    if (selectedId) q.set("laporan", selectedId);
    else q.delete("laporan");
    const next = q.toString();
    if (next !== params.toString()) router.replace(`${pathname}${next ? `?${next}` : ""}`, { scroll: false });
  }, [selectedId, params, pathname, router]);

  // Deep link: fly to the report once it is known.
  const flewTo = useRef<string | null>(null);
  useEffect(() => {
    if (selected && flewTo.current !== selected.id && params.get("laporan") === selected.id && !focus) {
      flewTo.current = selected.id;
      setFocus({ lng: selected.lng, lat: selected.lat, zoom: 16, key: `deep-${selected.id}` });
    }
  }, [selected, params, focus]);

  const panelPadding = () =>
    typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches
      ? { right: 460, left: sideOpen ? 340 : 0 }
      : { bottom: Math.round(window.innerHeight * 0.45) };

  const select = useCallback(
    (id: string | null, fly = false) => {
      setSelectedId(id);
      if (!id) return;
      const r = reports.find((x) => x.id === id);
      if (r && fly) setFocus({ lng: r.lng, lat: r.lat, zoom: 16, key: `${id}-${Date.now()}` });
      if (fly) drawerRef.current?.close();
    },
    [reports],
  );

  const close = useCallback(() => setSelectedId(null), []);
  const count = activeFilterCount(filters);
  const total = list.data?.total ?? 0;

  const side = (
    <div className="flex h-full flex-col">
      <div role="tablist" aria-label="Panel peta" className="grid grid-cols-2 border-b border-line">
        {(["filter", "list"] as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            id={`tab-${t}`}
            aria-selected={tab === t}
            aria-controls={`tabpanel-${t}`}
            onClick={() => setTab(t)}
            className="h-11 font-display text-base font-bold uppercase text-muted aria-selected:border-b-4 aria-selected:border-signal aria-selected:text-ivory"
          >
            {t === "filter" ? `Filter${count ? ` (${count})` : ""}` : `Daftar (${total})`}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`tabpanel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="min-h-0 flex-1 overflow-y-auto p-3"
      >
        {tab === "filter" ? (
          <FilterPanel value={filters} onChange={setFilters} regions={regions.data ?? []} />
        ) : (
          <ReportListPanel reports={reports} selectedId={selectedId} onSelect={(id) => select(id, true)} />
        )}
      </div>
    </div>
  );

  return (
    <div className="relative h-[calc(100dvh-4rem)] overflow-hidden">
      <h1 className="sr-only">Peta laporan jalan rusak</h1>

      <LazyMap
        reports={reports}
        selectedId={selectedId}
        onSelect={(id) => {
          select(id);
          if (id) {
            const r = reports.find((x) => x.id === id);
            if (r) setFocus({ lng: r.lng, lat: r.lat, key: `${id}-${Date.now()}` });
          }
        }}
        focus={focus}
        padding={selectedId ? panelPadding() : undefined}
        fitOnLoad={!params.get("laporan")}
        label="Peta laporan jalan rusak. Untuk navigasi keyboard, gunakan tab Daftar."
      />

      {/* Toolbar */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-start gap-2">
        <button
          type="button"
          onClick={() => drawerRef.current?.showModal()}
          className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-sign bg-signal px-3 font-display font-bold uppercase text-asphalt lg:hidden"
        >
          <FilterIcon /> Filter & daftar{count ? ` (${count})` : ""}
        </button>
        <button
          type="button"
          onClick={() => setSideOpen((v) => !v)}
          aria-expanded={sideOpen}
          aria-controls="peta-side"
          className="pointer-events-auto hidden h-10 items-center gap-2 rounded-sign border border-line bg-asphalt px-3 font-display font-bold uppercase text-ivory hover:border-signal lg:inline-flex"
        >
          <FilterIcon /> {sideOpen ? "Sembunyikan panel" : `Filter & daftar${count ? ` (${count})` : ""}`}
        </button>
        <div className="pointer-events-auto flex max-w-full gap-1 overflow-x-auto lg:flex-wrap" aria-label="Lompat ke kota" role="group">
          {CITY_VIEWS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setFocus({ lng: c.center[0], lat: c.center[1], zoom: c.zoom, key: `${c.id}-${Date.now()}` })}
              className="h-10 rounded-sign border border-line bg-asphalt px-2.5 font-display text-sm font-bold uppercase text-ivory hover:border-signal hover:text-signal"
            >
              {c.name}
            </button>
          ))}
        </div>
        <p
          className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-sign bg-asphalt px-3 font-mono text-xs uppercase text-muted"
          aria-live="polite"
        >
          {list.loading ? (
            <>
              <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-signal" /> Memuat…
            </>
          ) : (
            <>
              <span className="text-ivory">{total.toLocaleString("id-ID")}</span> laporan
            </>
          )}
        </p>
      </div>

      {/* Desktop side panel */}
      {sideOpen && (
        <aside
          id="peta-side"
          aria-label="Filter dan daftar laporan"
          className="absolute bottom-3 left-3 top-16 z-20 hidden w-80 overflow-hidden rounded-sign border border-line bg-asphalt lg:block"
        >
          {side}
        </aside>
      )}

      {/* Mobile drawer */}
      <dialog
        ref={drawerRef}
        aria-label="Filter dan daftar laporan"
        className="m-0 ml-auto h-dvh max-h-none w-[min(22rem,100vw)] max-w-none bg-asphalt p-0 text-ivory backdrop:bg-black/70 lg:hidden"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <p className="font-display text-xl font-bold uppercase">Filter & daftar</p>
            <button
              type="button"
              onClick={() => drawerRef.current?.close()}
              className="inline-flex h-10 items-center rounded-sign bg-signal px-3 font-display font-bold uppercase text-asphalt"
            >
              Lihat peta ({total})
            </button>
          </div>
          <div className="min-h-0 flex-1">{side}</div>
        </div>
      </dialog>

      {/* States over the map */}
      {list.error && (
        <div className="absolute inset-x-3 top-20 z-20 mx-auto max-w-md">
          <ErrorState message={list.error} onRetry={list.reload} />
        </div>
      )}
      {!list.loading && !list.error && total === 0 && (
        <div className="absolute inset-x-3 top-20 z-20 mx-auto max-w-md rounded-sign border border-line bg-surface p-4 text-center" role="status">
          <p className="font-display text-xl font-bold uppercase text-ivory">Tidak ada laporan yang cocok</p>
          <p className="mt-1 text-sm text-muted">Mungkin jalannya mulus. Atau filternya terlalu ketat.</p>
          <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="mt-3 text-signal underline underline-offset-4">
            Reset filter
          </button>
        </div>
      )}

      {/* Legend */}
      <details
        className={`absolute bottom-10 left-3 z-10 max-w-xs rounded-sign border border-line bg-asphalt lg:bottom-3 ${sideOpen ? "lg:left-[22rem]" : ""}`}
      >
        <summary className="cursor-pointer list-none px-3 py-2 font-display text-sm font-bold uppercase text-ivory [&::-webkit-details-marker]:hidden">
          Legenda
        </summary>
        <div className="border-t border-line p-3">
          <MarkerLegend className="!grid-cols-1" />
          <p className="mt-2 text-xs text-muted">Angka = jumlah laporan. Cincin merah dan &quot;!n&quot; = ada laporan bahaya tinggi.</p>
        </div>
      </details>

      {selectedId && (
        <ReportPanel report={selected} loading={fetched.loading} error={fetched.error} onRetry={fetched.reload} onClose={close} />
      )}
    </div>
  );
}

function FilterIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1 3h14M4 8h8M6.5 13h3" stroke="currentColor" strokeWidth="2.2" />
    </svg>
  );
}
