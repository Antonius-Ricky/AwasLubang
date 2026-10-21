"use client";

import { useState } from "react";
import { toggleUpvote } from "@/lib/api/reports";
import { useSupportStore } from "@/lib/state/supportStore";

/** Support thresholds that mark a report as a citizen priority. */
export const PRIORITY_THRESHOLDS = [25, 100, 250] as const;

export function priorityLevel(count: number): 0 | 1 | 2 | 3 {
  if (count >= 250) return 3;
  if (count >= 100) return 2;
  if (count >= 25) return 1;
  return 0;
}

/** "Prioritas warga" badge: chevron count + label, never color alone. */
export function PriorityBadge({ count, className = "" }: { count: number; className?: string }) {
  const level = priorityLevel(count);
  if (level === 0) return null;
  const threshold = PRIORITY_THRESHOLDS[level - 1];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sign border border-signal px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wide text-signal ${className}`}
      title={`Didukung ${threshold}+ warga`}
    >
      <svg width={8 + level * 6} height="10" viewBox={`0 0 ${8 + level * 6} 10`} aria-hidden="true">
        {Array.from({ length: level }, (_, i) => (
          <path key={i} d={`M${1 + i * 6} 9 L${4 + i * 6} 2 L${7 + i * 6} 9`} fill="none" stroke="currentColor" strokeWidth="1.8" />
        ))}
      </svg>
      Prioritas warga {threshold}+
    </span>
  );
}

type Props = {
  reportId: string;
  initialCount: number;
  initialActive: boolean;
  size?: "sm" | "md";
  /** Show the explanatory microcopy under the button. */
  withCopy?: boolean;
  className?: string;
};

/**
 * "Saya juga kena": one anonymous support per device per report, toggleable.
 * Optimistic update with rollback on error. State is shared across instances.
 */
export function SupportButton({ reportId, initialCount, initialActive, size = "md", withCopy = false, className = "" }: Props) {
  const entry = useSupportStore((s) => s.entries[reportId]);
  const setEntry = useSupportStore((s) => s.set);
  const count = entry?.count ?? initialCount;
  const active = entry?.active ?? initialActive;
  const [pending, setPending] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    if (pending) return;
    const prev = { count, active };
    const next = { count: count + (active ? -1 : 1), active: !active };
    setEntry(reportId, next); // optimistic
    setPending(true);
    setError(null);
    try {
      const res = await toggleUpvote(reportId);
      setEntry(reportId, { count: res.upvotes, active: res.upvoted_by_me });
      setAnnounce(
        res.upvoted_by_me
          ? `Dukunganmu tercatat. ${res.upvotes} warga terdampak.`
          : `Dukunganmu ditarik. ${res.upvotes} warga terdampak.`,
      );
    } catch (e) {
      setEntry(reportId, prev); // rollback
      setError(e instanceof Error ? e.message : "Gagal menyimpan dukungan.");
      setAnnounce("Gagal menyimpan dukungan. Coba lagi.");
    } finally {
      setPending(false);
    }
  }

  const sm = size === "sm";
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onClick}
          aria-pressed={active}
          aria-busy={pending}
          className={`group inline-flex items-center rounded-sign border-2 font-display font-bold uppercase tracking-wide transition-colors ${
            sm ? "h-8 gap-1.5 px-2 text-sm" : "h-11 gap-2 px-3 text-base"
          } ${active ? "border-signal bg-signal text-asphalt" : "border-ivory text-ivory hover:border-signal hover:text-signal"}`}
        >
          <svg width={sm ? 14 : 18} height={sm ? 14 : 18} viewBox="0 0 20 20" aria-hidden="true">
            {/* raised hand; filled when active */}
            <path
              d="M6 10V4.5a1.3 1.3 0 0 1 2.6 0V9m0-5.5V3a1.3 1.3 0 0 1 2.6 0v6m0-5a1.3 1.3 0 0 1 2.6 0v5.5m0-3.5a1.3 1.3 0 0 1 2.6 0V12c0 3.5-2.5 6-6 6-2.6 0-4-1.3-5.4-3.6L2.6 11a1.3 1.3 0 0 1 2.2-1.4L6 11.5"
              fill={active ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <span>{active ? "Kamu juga kena" : "Saya juga kena"}</span>
          <span
            className={`ml-0.5 rounded-sign px-1.5 font-mono tnum ${sm ? "text-xs" : "text-sm"} ${
              active ? "bg-asphalt text-signal" : "bg-line text-ivory"
            }`}
          >
            {count.toLocaleString("id-ID")}
          </span>
        </button>
        <PriorityBadge count={count} />
      </div>
      {withCopy && !error && (
        <p className="mt-2 text-sm text-muted">
          {active ? "Tekan lagi untuk menarik dukungan." : "Kamu juga melewati lubang ini? Tambah suaramu."}
        </p>
      )}
      {error && (
        <p className="mt-2 text-sm text-ivory">
          <span aria-hidden="true" className="text-signal">! </span>
          {error}
        </p>
      )}
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
    </div>
  );
}
