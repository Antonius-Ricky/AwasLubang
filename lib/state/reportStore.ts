"use client";

import { useMemo } from "react";
import { create } from "zustand";
import type { Report } from "@/lib/types";

/**
 * Latest known version of reports changed in this session (claims,
 * confirmations). Map markers, panels and detail pages read through
 * useLiveReport() so a status change shows up everywhere at once.
 */
type ReportState = {
  byId: Record<string, Report>;
  put: (r: Report) => void;
};

export const useReportStore = create<ReportState>((set) => ({
  byId: {},
  put: (r) => set((s) => ({ byId: { ...s.byId, [r.id]: r } })),
}));

export function useLiveReport<T extends Report | null | undefined>(r: T): T {
  const override = useReportStore((s) => (r ? s.byId[r.id] : undefined));
  return (override ?? r) as T;
}

/** Memoised so consumers (e.g. map setData) only re-run when something actually changed. */
export function useLiveReports(list: Report[]): Report[] {
  const byId = useReportStore((s) => s.byId);
  return useMemo(() => list.map((r) => byId[r.id] ?? r), [list, byId]);
}
