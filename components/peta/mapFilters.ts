import type { AgeBucket, DamageType, DangerLevel, ReportFilters, ReportStatus } from "@/lib/types";
import { PRIORITY_THRESHOLDS } from "@/components/report/SupportButton";

export type MapFilterState = {
  danger: DangerLevel[];
  types: DamageType[];
  status: ReportStatus[];
  age: AgeBucket[];
  regionId: string;
  mostSupported: boolean;
};

export const EMPTY_FILTERS: MapFilterState = { danger: [], types: [], status: [], age: [], regionId: "", mostSupported: false };

export const MOST_SUPPORTED_MIN = PRIORITY_THRESHOLDS[0];

export function toReportFilters(f: MapFilterState): ReportFilters {
  return {
    danger: f.danger.length ? f.danger : undefined,
    types: f.types.length ? f.types : undefined,
    status: f.status.length ? f.status : undefined,
    age: f.age.length ? f.age : undefined,
    regionId: f.regionId || undefined,
    minUpvotes: f.mostSupported ? MOST_SUPPORTED_MIN : undefined,
    sort: "danger",
  };
}

export function activeFilterCount(f: MapFilterState): number {
  return f.danger.length + f.types.length + f.status.length + f.age.length + (f.regionId ? 1 : 0) + (f.mostSupported ? 1 : 0);
}

export function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}
