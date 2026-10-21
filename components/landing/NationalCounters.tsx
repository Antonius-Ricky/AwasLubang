"use client";

import { useCallback, useEffect, useState } from "react";
import { getNationalStats } from "@/lib/api/regions";
import type { NationalStats } from "@/lib/types";
import { CountersSection, type CounterValues } from "./CountersSection";

const toValues = (s: NationalStats): CounterValues => ({
  total: s.total,
  open: s.open,
  repairedConfirmed: s.repaired_confirmed,
  claimedUnconfirmed: s.claimed_unconfirmed,
  repairRate: s.repair_rate,
  avgDaysOpen: s.avg_days_open,
  collectiveOpenDays: s.collective_open_days,
  totalSupports: s.total_supports,
});

/** Loads national stats client-side (so this browser's mock changes are included). */
export function NationalCounters() {
  const [stats, setStats] = useState<NationalStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    getNationalStats()
      .then(setStats)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Gagal memuat angka."));
  }, []);

  useEffect(load, [load]);

  return (
    <CountersSection
      values={stats ? toValues(stats) : undefined}
      error={error}
      onRetry={load}
      oldest={
        stats?.oldest_open_report
          ? { id: stats.oldest_open_report.id, reported_at: stats.oldest_open_report.reported_at, region: stats.oldest_open_report.region_name }
          : null
      }
    />
  );
}
