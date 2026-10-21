import type { ReactNode } from "react";

/**
 * Temporary stand-in for landing sections that depend on the service layer
 * (/lib/api), which arrives in build step 3. Renders a labelled skeleton so the
 * page layout and rhythm can be reviewed now.
 */
export function PendingSection({
  label,
  rows = 3,
  layout = "grid",
  children,
}: {
  label: string;
  rows?: number;
  layout?: "grid" | "wide";
  children?: ReactNode;
}) {
  return (
    <div role="status" aria-label={`${label}: menunggu data`} className="mt-8">
      <div className={layout === "grid" ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "grid gap-4"}>
        {Array.from({ length: rows }, (_, i) => (
          <div
            key={i}
            className={`animate-pulse rounded-sign border border-line bg-surface ${layout === "wide" ? "h-72" : "h-40"}`}
          />
        ))}
      </div>
      <p className="mt-3 font-mono text-xs uppercase tracking-wider text-muted">
        {children ?? "Menunggu service layer (langkah 3)"}
      </p>
    </div>
  );
}
