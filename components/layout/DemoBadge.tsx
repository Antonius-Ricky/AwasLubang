import { USE_MOCK } from "@/lib/config";

/** Small visible marker that everything on screen is mock data. */
export function DemoBadge({ className = "" }: { className?: string }) {
  if (!USE_MOCK) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sign border border-signal px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase leading-none tracking-widest text-signal ${className}`}
      title="Semua angka dan laporan di fase ini adalah data contoh."
    >
      <span aria-hidden="true">●</span> Data demo
    </span>
  );
}
