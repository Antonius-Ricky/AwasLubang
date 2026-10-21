import type { AgeTier, ReportStatus } from "@/lib/types";
import { ageTier, formatDayCount, needsTotalHint, reportDayCount, splitYears } from "@/lib/utils/days";

/**
 * Days-unrepaired counter. Always derived from reported_at / fixed_at.
 *
 * Tiers (never the danger red):
 *   fresh    < 30    grey outline, clock icon
 *   aging    30-89   yellow outline, clock icon with mark
 *   old      90-179  solid yellow, hourglass icon
 *   critical 180+    solid yellow + hazard-stripe edge + "Lewat 6 bulan" tag
 * Repaired: ivory with check. Claimed-but-unconfirmed keeps counting.
 */
type Props = {
  report: { reported_at: string; fixed_at?: string; status: ReportStatus };
  variant?: "compact" | "large";
  now?: number;
  className?: string;
};

const TIER_LABEL: Record<AgeTier, string> = {
  fresh: "Kurang dari 30 hari",
  aging: "Lewat 30 hari",
  old: "Lewat 90 hari",
  critical: "Lewat 6 bulan",
};

function TierIcon({ tier, size = 14 }: { tier: AgeTier | "repaired"; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 16 16", "aria-hidden": true, focusable: false } as const;
  switch (tier) {
    case "repaired":
      return (
        <svg {...common}>
          <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" />
        </svg>
      );
    case "fresh":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "aging":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="13.5" cy="2.5" r="2" fill="currentColor" />
        </svg>
      );
    case "old":
      return (
        <svg {...common}>
          <path d="M4 2h8M4 14h8M5 2c0 4 6 4 6 6s-6 2-6 6M11 2c0 4-6 4-6 6s6 2 6 6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case "critical":
      return (
        <svg {...common}>
          <path d="M8 1.5L15 14H1z" fill="currentColor" />
          <path d="M8 6v4" stroke="var(--yellow)" strokeWidth="1.8" />
          <circle cx="8" cy="12" r="1" fill="var(--yellow)" />
        </svg>
      );
  }
}

const COMPACT_TIER: Record<AgeTier, string> = {
  fresh: "border border-line text-muted",
  aging: "border-2 border-signal text-signal",
  old: "bg-signal text-asphalt",
  critical: "bg-signal text-asphalt pl-3",
};

export function DaysCounter({ report, variant = "compact", now = Date.now(), className = "" }: Props) {
  const days = reportDayCount(report, now);
  const repaired = report.status === "repaired";
  const claimed = report.status === "repair_claimed";
  const tier = ageTier(days);
  const label = formatDayCount(days);
  const totalHint = needsTotalHint(days) ? `${days.toLocaleString("id-ID")} hari total` : undefined;

  /* ---------------- compact (pins, lists) ---------------- */
  if (variant === "compact") {
    if (repaired) {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-sign border border-ivory px-1.5 py-0.5 text-xs text-ivory ${className}`}
          title={totalHint}
        >
          <TierIcon tier="repaired" size={12} />
          <span>Diperbaiki setelah</span>
          <span className="font-mono font-bold">{label}</span>
        </span>
      );
    }
    return (
      <span
        className={`relative inline-flex items-center gap-1 overflow-hidden rounded-sign px-1.5 py-0.5 text-xs font-semibold ${COMPACT_TIER[tier]} ${className}`}
        title={[TIER_LABEL[tier], totalHint, claimed ? "Klaim diperbaiki, belum dikonfirmasi warga" : null].filter(Boolean).join(" · ")}
      >
        {tier === "critical" && <span aria-hidden="true" className="hazard-stripe absolute inset-y-0 left-0 w-1.5" />}
        <TierIcon tier={tier} size={12} />
        <span className="font-mono font-bold">{label}</span>
        <span>belum diperbaiki</span>
        <span className="sr-only">. {TIER_LABEL[tier]}</span>
      </span>
    );
  }

  /* ---------------- large (detail page, panels) ---------------- */
  const { years, days: rest } = splitYears(days);

  if (repaired) {
    return (
      <div className={`rounded-sign border-2 border-ivory bg-surface p-5 ${className}`}>
        <p className="flex items-center gap-2 font-display text-lg font-bold uppercase text-ivory">
          <TierIcon tier="repaired" size={18} /> Diperbaiki setelah
        </p>
        <p className="mt-1 font-mono text-5xl font-bold text-ivory sm:text-6xl">{label}</p>
        {totalHint && <p className="mt-1 font-mono text-sm text-muted">{totalHint}</p>}
        <p className="mt-2 text-sm text-muted">Dihitung dari tanggal laporan sampai konfirmasi warga kedua.</p>
      </div>
    );
  }

  const box: Record<AgeTier, string> = {
    fresh: "border-2 border-line bg-surface text-ivory",
    aging: "border-2 border-signal bg-surface text-ivory",
    old: "bg-signal text-asphalt",
    critical: "bg-signal text-asphalt",
  };
  // Solid black on yellow (no opacity) keeps secondary text well above AA contrast.
  const sub = tier === "old" || tier === "critical" ? "text-asphalt" : "text-muted";
  const num = tier === "old" || tier === "critical" ? "text-asphalt" : tier === "aging" ? "text-signal" : "text-ivory";

  return (
    <div className={`relative overflow-hidden rounded-sign p-5 ${box[tier]} ${tier === "critical" ? "pl-8" : ""} ${className}`}>
      {tier === "critical" && <div aria-hidden="true" className="hazard-stripe absolute inset-y-0 left-0 w-4 border-r-2 border-asphalt" />}
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-2 font-display text-lg font-bold uppercase">
          <TierIcon tier={tier} size={18} /> Dilaporkan
        </p>
        {tier === "critical" && (
          <span className="rounded-sign bg-asphalt px-2 py-0.5 font-mono text-xs font-bold uppercase tracking-wider text-signal">
            Lewat 6 bulan
          </span>
        )}
      </div>
      <p className={`mt-1 font-mono text-5xl font-bold leading-none sm:text-6xl ${num}`}>
        {years > 0 ? (
          <>
            {years}
            <span className="font-display text-2xl uppercase"> tahun </span>
            {rest > 0 && (
              <>
                {rest}
                <span className="font-display text-2xl uppercase"> hari</span>
              </>
            )}
          </>
        ) : (
          <>
            {days.toLocaleString("id-ID")}
            <span className="font-display text-2xl uppercase"> hari</span>
          </>
        )}
      </p>
      <p className={`mt-2 font-display text-lg font-bold uppercase ${tier === "old" || tier === "critical" ? "" : "text-ivory"}`}>
        lalu, belum diperbaiki
      </p>
      {totalHint && <p className={`mt-1 font-mono text-sm ${sub}`}>{totalHint}</p>}
      {claimed && (
        <p className={`mt-3 flex items-center gap-2 border-t pt-3 text-sm ${tier === "old" || tier === "critical" ? "border-asphalt/30" : "border-line"} ${sub}`}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
            <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray="3 2.4" />
            <path d="M7.5 12.3 L10.6 15.3 L16.6 8.9" fill="none" stroke="currentColor" strokeWidth="2.6" />
          </svg>
          Klaim diperbaiki, belum dikonfirmasi warga. Penghitung tetap berjalan.
        </p>
      )}
    </div>
  );
}
