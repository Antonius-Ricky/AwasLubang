import type { TrendPoint } from "@/lib/types";
import { formatDate } from "@/lib/utils/days";

/** 30-day change in open reports. Icon + text, never color alone; no danger red. */
export function ChangeIndicator({ value }: { value: number }) {
  if (value === 0)
    return (
      <span className="inline-flex items-center gap-1 font-mono text-xs text-muted">
        <span aria-hidden="true">■</span> tetap
      </span>
    );
  const up = value > 0;
  return (
    <span className={`inline-flex items-center gap-1 font-mono text-xs ${up ? "text-signal" : "text-ivory"}`}>
      <span aria-hidden="true">{up ? "▲" : "▼"}</span>
      {up ? "+" : "−"}
      {Math.abs(value)} <span className="font-sans">{up ? "bertambah" : "berkurang"}</span>
    </span>
  );
}

export function RepairRateBar({ rate }: { rate: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="font-mono text-ivory tnum">{rate.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%</span>
      <span aria-hidden="true" className="h-2 w-16 bg-line">
        <span className="block h-full bg-ivory" style={{ width: `${Math.min(100, rate)}%` }} />
      </span>
    </span>
  );
}

/**
 * Weekly open vs repaired trend. Plain SVG: solid yellow line = open,
 * dashed ivory line = repaired (confirmed). Data table provided for screen readers.
 */
export function TrendChart({ points }: { points: TrendPoint[] }) {
  const W = 640;
  const H = 220;
  const P = { l: 36, r: 12, t: 12, b: 28 };
  const max = Math.max(1, ...points.flatMap((p) => [p.open, p.repaired]));
  const x = (i: number) => P.l + (i / Math.max(1, points.length - 1)) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - (v / max) * (H - P.t - P.b);
  const path = (key: "open" | "repaired") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`).join(" ");
  const ticks = [0, Math.round(max / 2), max];
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Tren 12 minggu: laporan terbuka dari ${first?.open ?? 0} menjadi ${last?.open ?? 0}, diperbaiki dari ${first?.repaired ?? 0} menjadi ${last?.repaired ?? 0}.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#34353b" strokeDasharray="3 4" />
            <text x={P.l - 6} y={y(t) + 4} textAnchor="end" fill="#9D9F9C" fontSize="11" fontFamily="var(--font-mono)">
              {t}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % 3 === 0 || i === points.length - 1 ? (
            <text key={p.date} x={x(i)} y={H - 8} textAnchor="middle" fill="#9D9F9C" fontSize="10" fontFamily="var(--font-mono)">
              {new Date(p.date).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}
            </text>
          ) : null,
        )}
        <path d={path("repaired")} fill="none" stroke="#EBEAE5" strokeWidth="2.5" strokeDasharray="6 4" />
        <path d={path("open")} fill="none" stroke="#F5B800" strokeWidth="3.5" />
        {points.map((p, i) => (
          <rect key={i} x={x(i) - 3} y={y(p.open) - 3} width="6" height="6" fill="#F5B800" />
        ))}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-sm text-muted">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-1 w-6 bg-signal" /> Terbuka
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="w-6 border-t-2 border-dashed border-ivory" /> Diperbaiki (dikonfirmasi warga, kumulatif)
        </span>
      </figcaption>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted">Lihat sebagai tabel</summary>
        <table className="mt-2 w-full text-left font-mono text-xs">
          <thead>
            <tr className="text-muted">
              <th scope="col" className="py-1 font-normal">Minggu</th>
              <th scope="col" className="py-1 font-normal">Terbuka</th>
              <th scope="col" className="py-1 font-normal">Diperbaiki</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.date} className="border-t border-line text-ivory">
                <td className="py-1">{formatDate(p.date)}</td>
                <td className="py-1">{p.open}</td>
                <td className="py-1">{p.repaired}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
