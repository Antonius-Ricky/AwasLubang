"use client";

import { useState } from "react";
import type { Report } from "@/lib/types";
import { DAMAGE_LABEL } from "@/lib/labels";
import { HazardMarker } from "@/components/markers/HazardMarker";
import { markerKindFor } from "@/components/report/Badges";
import { DaysCounter } from "@/components/report/DaysCounter";
import { useSupportStore } from "@/lib/state/supportStore";

const PAGE = 40;

/**
 * Keyboard/screen-reader alternative to the map: the same filtered reports
 * as a list. Selecting an item opens the report panel and flies the map there.
 */
export function ReportListPanel({
  reports,
  selectedId,
  onSelect,
}: {
  reports: Report[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [limit, setLimit] = useState(PAGE);
  const supports = useSupportStore((s) => s.entries);

  return (
    <div>
      <ul className="divide-y divide-line">
        {reports.slice(0, limit).map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onSelect(r.id)}
              aria-current={selectedId === r.id ? "true" : undefined}
              className="flex w-full items-start gap-3 px-2 py-3 text-left hover:bg-line/50 aria-[current=true]:bg-line"
            >
              <HazardMarker kind={markerKindFor(r)} size={20} pulse={false} labelled className="mt-0.5" />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="block truncate text-sm font-semibold text-ivory">
                  {DAMAGE_LABEL[r.damage_type]}
                  {r.road_name ? `, ${r.road_name}` : ""}
                </span>
                <span className="block truncate text-xs text-muted">{r.region_name}</span>
                <DaysCounter report={r} />
              </span>
              <span className="shrink-0 text-right font-mono text-xs text-ivory" title="Warga yang bilang saya juga kena">
                {(supports[r.id]?.count ?? r.upvotes).toLocaleString("id-ID")}
                <span className="block text-[10px] text-muted">kena</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {reports.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="mt-3 w-full rounded-sign border border-line py-2 font-display font-bold uppercase text-ivory hover:border-signal hover:text-signal"
        >
          Tampilkan {Math.min(PAGE, reports.length - limit)} lagi
        </button>
      )}
    </div>
  );
}
