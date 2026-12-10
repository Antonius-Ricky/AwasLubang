import type { ReactNode } from "react";

/** The narrow frame of the /masuk pages. */
export function StaffShell({ eyebrow, title, lead, children }: { eyebrow: string; title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-signal">{eyebrow}</p>
      <h1 className="mt-3 text-5xl text-ivory">{title}</h1>
      <p className="mt-3 text-muted">{lead}</p>
      <div className="mt-8">{children}</div>
    </div>
  );
}
