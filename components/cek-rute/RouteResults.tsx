"use client";

import Link from "next/link";
import type { DangerLevel, RouteAlternative, RouteHazard } from "@/lib/types";
import { DANGER_LABEL } from "@/lib/labels";
import { describeHazard, formatDistance, formatDuration } from "@/lib/domain/routeText";
import { HazardMarker } from "@/components/markers/HazardMarker";
import { markerKindFor, StatusBadge } from "@/components/report/Badges";
import { SupportButton } from "@/components/report/SupportButton";
import { useLiveReport } from "@/lib/state/reportStore";

const LEVELS: DangerLevel[] = ["high", "medium", "low"];

/** Score bar: segmented like a road sign, the number is the primary signal. */
function ScoreBar({ score }: { score: number }) {
  return (
    <div aria-hidden="true" className="mt-2 flex h-2 gap-0.5">
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={`flex-1 ${i < Math.round(score / 10) ? "bg-signal" : "bg-line"}`} />
      ))}
    </div>
  );
}

export function RouteCompare({
  alternatives,
  selectedId,
  onSelect,
}: {
  alternatives: RouteAlternative[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Pilih rute" className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
      {alternatives.map((a) => {
        const selected = a.id === selectedId;
        return (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onSelect(a.id)}
            className={`min-w-[15rem] snap-start rounded-sign border-2 p-4 text-left transition-colors md:min-w-0 ${
              selected ? "border-signal bg-surface" : "border-line bg-asphalt hover:border-muted"
            }`}
          >
            <div className="flex min-h-6 flex-wrap gap-1">
              {a.is_smoothest && (
                <span className="inline-flex items-center gap-1 rounded-sign bg-signal px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-asphalt">
                  ★ Paling mulus
                </span>
              )}
              {a.is_fastest && (
                <span className="inline-flex items-center gap-1 rounded-sign border border-ivory px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-ivory">
                  » Tercepat
                </span>
              )}
            </div>
            <p className="mt-2 font-display text-xl font-bold uppercase text-ivory">{a.name}</p>
            <p className="mt-1">
              <span className="font-mono text-4xl font-bold text-signal">{a.score}</span>
              <span className="font-mono text-sm text-muted">/100</span>
              <span className="ml-2 font-display text-lg font-bold uppercase text-ivory">{a.label}</span>
            </p>
            <ScoreBar score={a.score} />
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div>
                <dt className="text-muted">Jarak</dt>
                <dd className="font-mono text-ivory">{formatDistance(a.distance_m)}</dd>
              </div>
              <div>
                <dt className="text-muted">Waktu</dt>
                <dd className="font-mono text-ivory">±{formatDuration(a.duration_s)}</dd>
              </div>
            </dl>
            <ul className="mt-3 flex gap-3 text-sm" aria-label="Jumlah titik rusak per tingkat bahaya">
              {LEVELS.map((l) => (
                <li key={l} className="flex items-center gap-1.5" title={DANGER_LABEL[l]}>
                  <HazardMarker kind={l} size={16} pulse={false} />
                  <span className="font-mono text-ivory">{a.counts[l]}</span>
                  <span className="sr-only">{DANGER_LABEL[l]}</span>
                </li>
              ))}
            </ul>
          </button>
        );
      })}
    </div>
  );
}

export function HazardList({
  hazards,
  night,
  focusedId,
  onFocus,
}: {
  hazards: RouteHazard[];
  night: boolean;
  focusedId: string | null;
  onFocus: (id: string) => void;
}) {
  if (!hazards.length) {
    return (
      <div className="rounded-sign border border-dashed border-line p-5">
        <p className="font-display text-xl font-bold uppercase text-ivory">Tidak ada lubang terlapor di rute ini</p>
        <p className="mt-1 text-sm text-muted">Tetap waspada: belum dilaporkan bukan berarti tidak ada. Kalau ketemu, laporkan.</p>
      </div>
    );
  }
  return (
    <ol className="space-y-2">
      {hazards.map((h, i) => (
        <HazardItem key={h.report.id} index={i + 1} hazard={h} night={night} focused={focusedId === h.report.id} onFocus={onFocus} />
      ))}
    </ol>
  );
}

function HazardItem({ index, hazard, night, focused, onFocus }: { index: number; hazard: RouteHazard; night: boolean; focused: boolean; onFocus: (id: string) => void }) {
  const r = useLiveReport(hazard.report);
  const h = { ...hazard, report: r };
  const emphasize = night && (!r.is_lit || r.danger_level === "high");
  return (
    <li className={`rounded-sign border bg-surface p-3 ${focused ? "border-signal" : "border-line"} ${emphasize ? "border-l-4 border-l-signal" : ""}`}>
      <button type="button" onClick={() => onFocus(r.id)} aria-pressed={focused} className="flex w-full items-start gap-3 text-left">
        <span className="mt-0.5 font-mono text-xs text-muted">{String(index).padStart(2, "0")}</span>
        <HazardMarker kind={markerKindFor(r)} size={22} pulse={false} labelled />
        <span className="flex-1">
          <span className="block text-sm text-ivory">{describeHazard(h, night)}</span>
          <span className="mt-1 flex flex-wrap gap-1.5">
            {hazard.claim_unconfirmed && <StatusBadge status="repair_claimed" />}
            {hazard.claim_unconfirmed && <span className="text-xs text-muted">klaim belum dikonfirmasi warga, tetap dihitung</span>}
            {emphasize && (
              <span className="inline-flex items-center gap-1 rounded-sign bg-signal px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-asphalt">
                {!r.is_lit ? "◐ Gelap" : "Bahaya tinggi"} · waspada malam
              </span>
            )}
          </span>
          <span className="mt-1 block font-mono text-[11px] text-muted">Lihat di peta ↗</span>
        </span>
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-3 pl-[3.25rem]">
        <SupportButton reportId={r.id} initialCount={r.upvotes} initialActive={r.upvoted_by_me} size="sm" />
        <Link href={`/laporan/${r.id}`} className="text-xs text-signal underline underline-offset-4">
          Detail laporan
        </Link>
      </div>
    </li>
  );
}
