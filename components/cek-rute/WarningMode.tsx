"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { along, lineString } from "@turf/turf";
import type { LngLat, RouteAlternative, RouteHazard } from "@/lib/types";
import { DAMAGE_LABEL } from "@/lib/labels";
import { formatDistance } from "@/lib/domain/routeText";
import { HazardMarker } from "@/components/markers/HazardMarker";
import { markerKindFor } from "@/components/report/Badges";

/**
 * STRETCH: "Mode Peringatan". Simulates driving along the selected route and
 * warns about hazards ahead. A demo of a future in-car feature: it never uses
 * live GPS here, and shows a clear "don't touch your phone" note.
 */
const ALERT_RANGE_M = 300;
const TICK_MS = 200;
const SIM_SECONDS = 50; // whole route at 1×

type Phase = "idle" | "running" | "paused" | "done";

function alertText(h: RouteHazard, aheadM: number): string {
  const r = h.report;
  const dist = `${Math.max(50, Math.round(aheadM / 50) * 50)} m di depan`;
  const what = r.damage_type === "pothole" ? (r.danger_level === "high" ? "Lubang berbahaya" : "Lubang") : DAMAGE_LABEL[r.damage_type];
  const extra = [!r.is_lit ? "gelap" : null, r.causes_accidents ? "rawan kecelakaan" : null].filter(Boolean).join(", ");
  return `${what} ${dist}${extra ? ` (${extra})` : ""}`;
}

export function WarningMode({ route, night, onPosition }: { route: RouteAlternative; night: boolean; onPosition: (p: LngLat | null) => void }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [announce, setAnnounce] = useState("");
  const announced = useRef<Set<string>>(new Set());
  const line = useMemo(() => lineString(route.coordinates), [route.coordinates]);
  const stepM = (route.distance_m / (SIM_SECONDS * 1000)) * TICK_MS;

  // Reset when the selected route changes.
  useEffect(() => {
    setPhase("idle");
    setProgress(0);
    announced.current = new Set();
    onPosition(null);
  }, [route.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => onPosition(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase !== "running") return;
    const t = window.setInterval(() => {
      setProgress((p) => {
        const next = Math.min(route.distance_m, p + stepM * speed);
        if (next >= route.distance_m) setPhase("done");
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(t);
  }, [phase, speed, stepM, route.distance_m]);

  useEffect(() => {
    if (phase === "idle") return;
    const pt = along(line, progress / 1000, { units: "kilometers" }).geometry.coordinates;
    onPosition({ lng: pt[0]!, lat: pt[1]! });
  }, [progress, phase, line]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = route.hazards.find((h) => h.distance_from_start_m > progress - 10);
  const aheadM = next ? next.distance_from_start_m - progress : Infinity;
  const alerting = phase !== "idle" && next && aheadM <= ALERT_RANGE_M;
  const severe = alerting && (next.report.danger_level === "high" || (night && !next.report.is_lit));

  // Announce each hazard once when it enters the alert range.
  useEffect(() => {
    if (!alerting || !next || announced.current.has(next.report.id)) return;
    announced.current.add(next.report.id);
    setAnnounce(alertText(next, aheadM));
    if (severe && "vibrate" in navigator) navigator.vibrate?.(250);
  }, [alerting, next, aheadM, severe]);

  useEffect(() => {
    if (phase === "done") setAnnounce("Simulasi selesai. Anda sampai di tujuan.");
  }, [phase]);

  const start = () => {
    if (phase === "done" || phase === "idle") {
      setProgress(0);
      announced.current = new Set();
    }
    setPhase("running");
  };
  const stop = () => {
    setPhase("idle");
    setProgress(0);
    onPosition(null);
  };

  const pct = (m: number) => `${Math.min(100, (m / route.distance_m) * 100)}%`;

  return (
    <section aria-labelledby="warn-title" className="space-y-4 rounded-sign border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="warn-title" className="text-2xl text-ivory">
          Mode peringatan <span className="font-mono text-xs text-muted">simulasi</span>
        </h3>
        <div className="flex gap-2">
          {phase === "running" ? (
            <Btn onClick={() => setPhase("paused")}>Jeda</Btn>
          ) : (
            <Btn primary onClick={start}>
              {phase === "paused" ? "Lanjutkan" : phase === "done" ? "Ulangi" : "Mulai simulasi"}
            </Btn>
          )}
          {phase !== "idle" && <Btn onClick={stop}>Berhenti</Btn>}
          <Btn onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))} aria-label={`Kecepatan simulasi ${speed} kali, ubah`}>
            {speed}×
          </Btn>
        </div>
      </div>

      <p className="flex items-start gap-2 rounded-sign border-2 border-ivory p-3 text-sm text-ivory">
        <span aria-hidden="true" className="font-display text-lg leading-none">⚠</span>
        <span>
          <strong>Jangan memegang ponsel saat berkendara.</strong> Ini simulasi untuk mengenali titik rawan sebelum berangkat. Di masa depan,
          peringatan akan berupa suara dan getar, tanpa perlu melihat layar.
        </span>
      </p>

      {/* Progress strip with hazard ticks */}
      <div className="relative h-10" aria-hidden="true">
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 bg-line" />
        <div className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 bg-signal" style={{ width: pct(progress) }} />
        {route.hazards.map((h) => (
          <span key={h.report.id} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: pct(h.distance_from_start_m) }}>
            <HazardMarker kind={markerKindFor(h.report)} size={16} pulse={false} />
          </span>
        ))}
        <span className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-asphalt bg-ivory" style={{ left: pct(progress) }} />
      </div>
      <p className="flex justify-between font-mono text-xs text-muted">
        <span>{formatDistance(progress)} ditempuh</span>
        <span>sisa {formatDistance(Math.max(0, route.distance_m - progress))}</span>
      </p>

      {/* Alert card */}
      <div className="min-h-24">
        {phase === "idle" ? (
          <p className="text-sm text-muted">
            Tekan &quot;Mulai simulasi&quot; untuk melihat peringatan yang akan muncul di sepanjang {route.name.toLowerCase()} (
            <span className="font-mono">{route.hazards.length}</span> titik rusak).
          </p>
        ) : alerting && next ? (
          <div
            className={`relative overflow-hidden rounded-sign p-4 pl-7 ${severe ? "bg-signal text-asphalt" : "border-2 border-signal text-ivory"}`}
          >
            {severe && <span aria-hidden="true" className="hazard-stripe absolute inset-y-0 left-0 w-3 border-r-2 border-asphalt" />}
            <p className="flex items-center gap-3 font-display text-3xl font-extrabold uppercase leading-none">
              <HazardMarker kind={markerKindFor(next.report)} size={30} pulse={false} />
              {alertText(next, aheadM)}
            </p>
            <p className="mt-2 text-sm">Kurangi kecepatan. {next.report.lane_position === "full_width" ? "Selebar jalan." : "Perhatikan lajur."}</p>
          </div>
        ) : phase === "done" ? (
          <p className="font-display text-2xl font-bold uppercase text-ivory">Sampai tujuan. {route.hazards.length} titik rusak dilewati.</p>
        ) : (
          <p className="font-display text-2xl font-bold uppercase text-muted">
            {next ? `Aman ${formatDistance(aheadM)} ke depan` : "Tidak ada titik rusak lagi sampai tujuan"}
          </p>
        )}
      </div>

      <p className="sr-only" aria-live="assertive">
        {announce}
      </p>
    </section>
  );
}

function Btn({ primary, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={`h-10 rounded-sign px-3 font-display font-bold uppercase ${primary ? "bg-signal text-asphalt hover:bg-ivory" : "border border-line text-ivory hover:border-signal"}`}
    >
      {children}
    </button>
  );
}
