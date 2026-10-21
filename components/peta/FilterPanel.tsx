"use client";

import type { ReactNode } from "react";
import type { AgeBucket, DamageType, DangerLevel, Region, ReportStatus } from "@/lib/types";
import { AGE_BUCKET_LABEL, DAMAGE_LABEL, DANGER_LABEL, STATUS_LABEL, STATUS_ORDER } from "@/lib/labels";
import { HazardMarker } from "@/components/markers/HazardMarker";
import { markerKindFor } from "@/components/report/Badges";
import { activeFilterCount, MOST_SUPPORTED_MIN, toggle, type MapFilterState } from "./mapFilters";

type Props = {
  value: MapFilterState;
  onChange: (next: MapFilterState) => void;
  regions: Region[];
};

const DANGERS: DangerLevel[] = ["high", "medium", "low"];
const TYPES: DamageType[] = ["pothole", "alligator_crack", "longitudinal_crack", "transverse_crack"];
const AGES: AgeBucket[] = ["lt30", "30_89", "90_179", "180_364", "gte365"];

export function FilterPanel({ value: f, onChange, regions }: Props) {
  const set = (patch: Partial<MapFilterState>) => onChange({ ...f, ...patch });
  const count = activeFilterCount(f);

  // Group regions by province for the select.
  const byProvince = regions.reduce<Record<string, Region[]>>((acc, r) => {
    (acc[r.province_name] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">
          <span className="font-mono text-ivory">{count}</span> filter aktif
        </p>
        <button
          type="button"
          disabled={count === 0}
          onClick={() => onChange({ danger: [], types: [], status: [], age: [], regionId: "", mostSupported: false })}
          className="text-sm text-signal underline underline-offset-4 disabled:text-muted disabled:no-underline"
        >
          Reset filter
        </button>
      </div>

      <Group legend="Tingkat bahaya">
        {DANGERS.map((d) => (
          <Check key={d} checked={f.danger.includes(d)} onChange={() => set({ danger: toggle(f.danger, d) })}>
            <HazardMarker kind={d} size={18} pulse={false} /> {DANGER_LABEL[d]}
          </Check>
        ))}
      </Group>

      <Group legend="Jenis kerusakan">
        {TYPES.map((t) => (
          <Check key={t} checked={f.types.includes(t)} onChange={() => set({ types: toggle(f.types, t) })}>
            {DAMAGE_LABEL[t]}
          </Check>
        ))}
      </Group>

      <Group legend="Status">
        {STATUS_ORDER.map((s: ReportStatus) => {
          const kind = markerKindFor({ status: s, danger_level: "low" });
          return (
            <Check key={s} checked={f.status.includes(s)} onChange={() => set({ status: toggle(f.status, s) })}>
              {kind !== "low" ? (
                <HazardMarker kind={kind} size={18} pulse={false} />
              ) : (
                <span aria-hidden="true" className="inline-block h-[18px] w-[18px] rounded-full border-2 border-line" />
              )}{" "}
              {STATUS_LABEL[s]}
            </Check>
          );
        })}
      </Group>

      <Group legend="Umur laporan (belum diperbaiki)">
        {AGES.map((a) => (
          <Check key={a} checked={f.age.includes(a)} onChange={() => set({ age: toggle(f.age, a) })}>
            {AGE_BUCKET_LABEL[a]}
          </Check>
        ))}
      </Group>

      <div>
        <label htmlFor="filter-region" className="mb-2 block font-display text-lg font-bold uppercase text-ivory">
          Daerah
        </label>
        <select
          id="filter-region"
          value={f.regionId}
          onChange={(e) => set({ regionId: e.target.value })}
          className="h-11 w-full rounded-sign border border-line bg-asphalt px-3 text-ivory"
        >
          <option value="">Semua daerah</option>
          {Object.entries(byProvince).map(([prov, list]) => (
            <optgroup key={prov} label={prov}>
              {list.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <Check checked={f.mostSupported} onChange={() => set({ mostSupported: !f.mostSupported })}>
        <span>
          <span className="font-semibold">Paling banyak didukung</span>
          <span className="block text-xs text-muted">Hanya laporan dengan {MOST_SUPPORTED_MIN}+ &quot;saya juga kena&quot;</span>
        </span>
      </Check>
    </div>
  );
}

function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 font-display text-lg font-bold uppercase text-ivory">{legend}</legend>
      <div className="space-y-1">{children}</div>
    </fieldset>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-sign px-2 py-1 text-sm text-ivory hover:bg-line/50">
      <input type="checkbox" checked={checked} onChange={onChange} className="h-4 w-4 shrink-0 accent-[#F5B800]" />
      <span className="flex items-center gap-2">{children}</span>
    </label>
  );
}
