"use client";

import type { ReactNode } from "react";
import type { DurationEstimate, LanePosition, RoadAuthority } from "@/lib/types";
import { AUTHORITY_LABEL, DURATION_LABEL, LANE_LABEL } from "@/lib/labels";

export type Tri = "yes" | "no" | "unknown";

export type ReportDetails = {
  duration: DurationEstimate | "";
  accidents: Tri;
  unlit: Tri;
  authority: RoadAuthority;
  lane: LanePosition | "";
  description: string;
};

export const EMPTY_DETAILS: ReportDetails = { duration: "", accidents: "unknown", unlit: "unknown", authority: "unknown", lane: "", description: "" };

export const MAX_DESCRIPTION = 500;

const DURATIONS: DurationEstimate[] = ["lt_1w", "1_4w", "1_6m", "gt_6m", "gt_1y"];
const AUTHORITIES: RoadAuthority[] = ["national", "provincial", "regency_city", "unknown"];
const LANES: LanePosition[] = ["left", "center", "right", "full_width"];

export function DetailsStep({
  value,
  onChange,
  onBack,
  onSubmit,
  submitting,
  error,
}: {
  value: ReportDetails;
  onChange: (v: ReportDetails) => void;
  onBack: () => void;
  onSubmit: () => void;
  submitting: boolean;
  error: string | null;
}) {
  const set = (patch: Partial<ReportDetails>) => onChange({ ...value, ...patch });

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <p className="text-muted">Semua opsional. Tapi tiap jawaban membantu menilai bahaya dengan lebih tepat.</p>

      <Radios legend="Sudah berapa lama kerusakan ini ada?" name="duration" value={value.duration} onChange={(v) => set({ duration: v as DurationEstimate | "" })}
        options={[...DURATIONS.map((d) => ({ value: d, label: DURATION_LABEL[d] })), { value: "", label: "Tidak tahu" }]} />

      <Radios legend="Pernah menyebabkan kecelakaan?" name="accidents" value={value.accidents} onChange={(v) => set({ accidents: v as Tri })}
        options={[{ value: "yes", label: "Ya, pernah" }, { value: "no", label: "Tidak" }, { value: "unknown", label: "Tidak tahu" }]} />

      <Radios legend="Gelap / tanpa lampu jalan di malam hari?" name="unlit" value={value.unlit} onChange={(v) => set({ unlit: v as Tri })}
        options={[{ value: "yes", label: "Ya, gelap" }, { value: "no", label: "Ada lampu" }, { value: "unknown", label: "Tidak tahu" }]} />

      <Radios legend="Posisi di jalan" name="lane" value={value.lane} onChange={(v) => set({ lane: v as LanePosition | "" })}
        options={[...LANES.map((l) => ({ value: l, label: LANE_LABEL[l].replace(/^\w/, (c) => c.toUpperCase()) })), { value: "", label: "Tidak yakin" }]} />

      <div>
        <label htmlFor="authority" className="mb-2 block font-display text-lg font-bold uppercase text-ivory">
          Jenis jalan
        </label>
        <select id="authority" value={value.authority} onChange={(e) => set({ authority: e.target.value as RoadAuthority })}
          className="h-11 w-full rounded-sign border border-line bg-asphalt px-3 text-ivory sm:w-80">
          {AUTHORITIES.map((a) => (
            <option key={a} value={a}>
              {AUTHORITY_LABEL[a]}
            </option>
          ))}
        </select>
        <p className="mt-1 text-sm text-muted">Menentukan instansi yang berwenang. Kalau ragu, pilih &quot;Tidak tahu&quot;.</p>
      </div>

      <div>
        <label htmlFor="desc" className="mb-2 block font-display text-lg font-bold uppercase text-ivory">
          Catatan tambahan
        </label>
        <textarea id="desc" rows={4} maxLength={MAX_DESCRIPTION} value={value.description} onChange={(e) => set({ description: e.target.value })}
          aria-describedby="desc-count" placeholder="Misal: lubang tertutup genangan saat hujan, dekat halte."
          className="w-full rounded-sign border border-line bg-asphalt p-3 text-ivory placeholder:text-muted" />
        <p id="desc-count" className="text-right font-mono text-xs text-muted">
          {value.description.length}/{MAX_DESCRIPTION}
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-sign border border-line border-l-4 border-l-signal bg-surface p-3 text-ivory">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onBack} className="h-12 rounded-sign border border-line px-4 font-display font-bold uppercase text-ivory hover:border-signal">
          Kembali
        </button>
        <button type="submit" disabled={submitting} aria-busy={submitting}
          className="h-12 rounded-sign bg-signal px-6 font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory disabled:opacity-60">
          {submitting ? "Mengirim…" : "Kirim laporan"}
        </button>
      </div>
    </form>
  );
}

function Radios({ legend, name, value, onChange, options }: {
  legend: string; name: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[];
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-display text-lg font-bold uppercase text-ivory">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Chip key={o.value || "none"} name={name} checked={value === o.value} onChange={() => onChange(o.value)}>
            {o.label}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
}

function Chip({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="cursor-pointer">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="peer sr-only" />
      <span className="inline-flex min-h-10 items-center gap-1.5 rounded-sign border-2 border-line px-3 text-sm text-ivory peer-checked:border-signal peer-checked:bg-signal peer-checked:text-asphalt peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-signal">
        {checked && <span aria-hidden="true">✓</span>}
        {children}
      </span>
    </label>
  );
}
