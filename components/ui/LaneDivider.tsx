/** Dashed yellow lane marking used as a section divider. Decorative only. */
export function LaneDivider({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`lane-marking w-full ${className}`} />;
}
