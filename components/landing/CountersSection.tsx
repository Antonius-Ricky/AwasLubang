import Link from "next/link";
import { CountUp } from "@/components/ui/CountUp";
import { daysSince } from "@/lib/utils/days";
import { SectionHeading } from "@/components/ui/SectionHeading";

/**
 * National counters. Values are `null` until the service layer exists
 * (step 3); null renders a skeleton so layout can be reviewed now.
 */
export type CounterValues = {
  total: number | null;
  open: number | null;
  repairedConfirmed: number | null;
  claimedUnconfirmed: number | null;
  repairRate: number | null;
  avgDaysOpen: number | null;
  collectiveOpenDays: number | null;
  totalSupports: number | null;
};

const EMPTY: CounterValues = {
  total: null,
  open: null,
  repairedConfirmed: null,
  claimedUnconfirmed: null,
  repairRate: null,
  avgDaysOpen: null,
  collectiveOpenDays: null,
  totalSupports: null,
};

function Value({ v, suffix, decimals }: { v: number | null; suffix?: string; decimals?: number }) {
  if (v === null)
    return <span aria-label="memuat" className="inline-block h-9 w-24 animate-pulse rounded-sign bg-line align-middle" />;
  return <CountUp value={v} suffix={suffix} decimals={decimals} />;
}

const TILES: { key: keyof CounterValues; label: string; suffix?: string; decimals?: number }[] = [
  { key: "total", label: "Total laporan" },
  { key: "open", label: "Masih terbuka" },
  { key: "repairedConfirmed", label: "Diperbaiki, dikonfirmasi warga" },
  { key: "claimedUnconfirmed", label: "Klaim belum terkonfirmasi" },
  { key: "repairRate", label: "Tingkat perbaikan", suffix: "%", decimals: 1 },
  { key: "avgDaysOpen", label: "Rata-rata hari belum diperbaiki" },
  { key: "totalSupports", label: "Warga bilang \u201csaya juga kena\u201d" },
];

type Props = {
  values?: CounterValues;
  error?: string | null;
  onRetry?: () => void;
  oldest?: { id: string; reported_at: string; region: string } | null;
};

export function CountersSection({ values = EMPTY, error = null, onRetry, oldest = null }: Props) {
  return (
    <section aria-labelledby="angka-title" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <SectionHeading eyebrow="Angka nasional" id="angka-title" title="Papan skor jalan rusak" />

      {/* The striking stat */}
      <div className="mt-8 border-l-8 border-signal bg-surface p-6 sm:p-8">
        <p className="font-display text-xl font-bold uppercase text-muted">
          Total hari kolektif lubang belum diperbaiki
        </p>
        <p className="mt-2 text-5xl font-bold text-signal sm:text-7xl">
          <Value v={values.collectiveOpenDays} />
          <span className="ml-3 font-display text-2xl uppercase text-ivory sm:text-3xl">hari</span>
        </p>
        <p className="mt-3 max-w-xl text-muted">
          Umur semua laporan yang masih terbuka, dijumlahkan.
          {values.collectiveOpenDays !== null && (
            <>
              {" "}
              Setara <span className="font-mono text-ivory">{Math.floor(values.collectiveOpenDays / 365).toLocaleString("id-ID")}</span>{" "}
              tahun menunggu. Lubangnya sabar, warganya juga.
            </>
          )}
        </p>
      </div>

      {error ? (
        <div role="alert" className="mt-4 flex flex-col items-start gap-3 rounded-sign border border-line bg-surface p-5 sm:flex-row sm:items-center">
          <p className="text-ivory">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-sign border-2 border-ivory px-3 py-1 font-display font-bold uppercase hover:border-signal hover:text-signal"
            >
              Coba lagi
            </button>
          )}
        </div>
      ) : null}

      <dl
        aria-busy={values.total === null && !error}
        className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-sign border border-line bg-line lg:grid-cols-4"
      >
        {TILES.map((t) => (
          <div key={t.key} className="bg-asphalt p-5">
            <dt className="text-sm text-muted">{t.label}</dt>
            <dd className="mt-2 text-3xl font-bold text-ivory sm:text-4xl">
              <Value v={values[t.key]} suffix={t.suffix} decimals={t.decimals} />
            </dd>
          </div>
        ))}
        <div className="bg-asphalt p-5">
          <dt className="text-sm text-muted">Laporan tertua yang masih terbuka</dt>
          <dd className="mt-2">
            {oldest ? (
              <Link href={`/laporan/${oldest.id}`} className="group block">
                <span className="font-mono text-3xl font-bold text-signal sm:text-4xl">
                  {daysSince(oldest.reported_at).toLocaleString("id-ID")}
                </span>
                <span className="ml-2 font-display text-lg uppercase text-ivory">hari</span>
                <span className="block text-sm text-muted group-hover:text-ivory group-hover:underline">{oldest.region}</span>
              </Link>
            ) : (
              <Value v={null} />
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
