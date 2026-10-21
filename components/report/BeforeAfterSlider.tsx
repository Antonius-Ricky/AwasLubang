"use client";

import { useCallback, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { daysBetween, formatDate, formatDayCount } from "@/lib/utils/days";

type Props = {
  beforeUrl: string;
  afterUrl: string | null;
  beforeDate: string;
  afterDate?: string;
  /** Short description of the location, used in the text alternative. */
  subject: string;
  className?: string;
};

/**
 * Before/after comparison. Accessible: the divider is a role="slider" with
 * arrow keys (step 5), PageUp/PageDown (step 20), Home/End; pointer and touch
 * drag on the whole image. Fixed 4:3 ratio, lazy images, no layout shift.
 */
export function BeforeAfterSlider({ beforeUrl, afterUrl, beforeDate, afterDate, subject, className = "" }: Props) {
  const [pos, setPos] = useState(50);
  const boxRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const descId = useId();

  const fromClientX = useCallback((clientX: number) => {
    const el = boxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos(Math.round(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100))));
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    fromClientX(e.clientX);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => dragging.current && fromClientX(e.clientX);
  const onPointerUp = () => (dragging.current = false);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const map: Record<string, number> = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -20, PageUp: 20 };
    if (e.key in map) setPos((p) => Math.min(100, Math.max(0, p + map[e.key]!)));
    else if (e.key === "Home") setPos(0);
    else if (e.key === "End") setPos(100);
    else return;
    e.preventDefault();
  };

  const elapsed = afterDate ? daysBetween(beforeDate, afterDate) : null;

  if (!afterUrl) {
    return (
      <figure className={className}>
        <div className="relative aspect-[4/3] overflow-hidden rounded-sign border border-line bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={beforeUrl} alt={`Foto sebelum: ${subject}`} loading="lazy" decoding="async" width={800} height={600} className="h-full w-full object-cover" />
          <Tag className="left-2 top-2">Sebelum · {formatDate(beforeDate)}</Tag>
        </div>
        <figcaption className="mt-2 text-sm text-muted">Belum ada foto sesudah.</figcaption>
      </figure>
    );
  }

  return (
    <figure className={className}>
      <div
        ref={boxRef}
        className="relative aspect-[4/3] touch-none select-none overflow-hidden rounded-sign border border-line bg-surface"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {/* After (base layer) */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={afterUrl} alt="" loading="lazy" decoding="async" width={800} height={600} draggable={false} className="absolute inset-0 h-full w-full object-cover" />
        {/* Before (clipped) */}
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={beforeUrl} alt="" loading="lazy" decoding="async" width={800} height={600} draggable={false} className="h-full w-full object-cover" />
        </div>

        <Tag className="left-2 top-2">Sebelum · {formatDate(beforeDate)}</Tag>
        {afterDate && <Tag className="right-2 top-2">Sesudah · {formatDate(afterDate)}</Tag>}

        {/* Divider + handle */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 bg-signal" style={{ left: `${pos}%` }} />
        <div
          role="slider"
          tabIndex={0}
          aria-label="Geser untuk membandingkan foto sebelum dan sesudah"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pos}
          aria-valuetext={`${pos}% foto sebelum terlihat`}
          aria-describedby={descId}
          onKeyDown={onKey}
          className="absolute top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-sign border-2 border-asphalt bg-signal text-asphalt"
          style={{ left: `${pos}%` }}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M7 5L2 10l5 5M13 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2.4" />
          </svg>
        </div>
      </div>
      <figcaption id={descId} className="mt-2 text-sm text-muted">
        Kiri: foto sebelum ({formatDate(beforeDate)}), {subject} masih rusak. Kanan: foto sesudah
        {afterDate ? ` (${formatDate(afterDate)})` : ""}, permukaan sudah ditambal.
        {elapsed !== null && (
          <>
            {" "}
            Selang <span className="font-mono text-ivory">{formatDayCount(elapsed)}</span>.
          </>
        )}
      </figcaption>
    </figure>
  );
}

function Tag({ children, className }: { children: React.ReactNode; className: string }) {
  return (
    <span className={`pointer-events-none absolute rounded-sign bg-asphalt px-2 py-1 font-mono text-[11px] font-bold uppercase tracking-wide text-ivory ${className}`}>
      {children}
    </span>
  );
}
