"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  value: number;
  /** Animation length in ms. */
  duration?: number;
  decimals?: number;
  suffix?: string;
  className?: string;
};

const fmt = (v: number, decimals: number) =>
  v.toLocaleString("id-ID", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/**
 * Counts up once when scrolled into view. Screen readers get the final value
 * immediately (the animated digits are aria-hidden). Reduced motion: no animation.
 */
export function CountUp({ value, duration = 1400, decimals = 0, suffix = "", className = "" }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    let raf = 0;
    let started = false;
    let fallback = 0;
    const run = () => {
      if (started) return;
      started = true;
      io.disconnect();
      const start = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / duration);
        setShown(value * (1 - Math.pow(1 - p, 4)));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
      // Never leave a wrong number on screen if rAF is throttled.
      fallback = window.setTimeout(() => setShown(value), duration + 400);
    };
    const io = new IntersectionObserver(([entry]) => entry?.isIntersecting && run(), { threshold: 0.3 });
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) run();
    else io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      clearTimeout(fallback);
    };
  }, [value, duration]);

  return (
    <span ref={ref} className={`font-mono tnum ${className}`}>
      <span aria-hidden="true">
        {fmt(shown, decimals)}
        {suffix}
      </span>
      <span className="sr-only">
        {fmt(value, decimals)}
        {suffix}
      </span>
    </span>
  );
}
