import type { ReactNode } from "react";

/** Shared loading / empty / error states for every data view. */

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-sign bg-line/70 ${className}`} />;
}

export function LoadingBlock({ label = "Memuat data", children }: { label?: string; children?: ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-label={label}>
      {children ?? <Skeleton className="h-40 w-full" />}
      <span className="sr-only">{label}…</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-sign border border-line border-l-4 border-l-signal bg-surface p-5">
      <p className="font-display text-xl font-bold uppercase text-ivory">Gagal memuat</p>
      <p className="text-muted">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-sign border-2 border-ivory px-3 py-1 font-display font-bold uppercase text-ivory hover:border-signal hover:text-signal"
        >
          Coba lagi
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-sign border border-dashed border-line p-6 text-center">
      <p className="font-display text-xl font-bold uppercase text-ivory">{title}</p>
      {children && <div className="mt-2 text-muted">{children}</div>}
    </div>
  );
}
