"use client";

import type { Report } from "@/lib/types";
import { useLiveReport } from "@/lib/state/reportStore";
import { ReportCard } from "./ReportCard";
import { RepairActions } from "./RepairActions";

/** Full ReportCard bound to the live report store, with the fix-confirmation module. */
export function LiveReportCard({ report, headingLevel = 2 }: { report: Report; headingLevel?: 1 | 2 | 3 }) {
  const live = useLiveReport(report);
  return <ReportCard report={live} headingLevel={headingLevel} repairAction={<RepairActions report={live} />} />;
}
