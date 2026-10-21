import { ButtonLink } from "@/components/ui/ButtonLink";

/** Placeholder for routes that are scheduled in later build steps. */
export function ComingSoon({ title, step }: { title: string; step: string }) {
  return (
    <section className="mx-auto max-w-3xl px-4 py-24 sm:px-6">
      <div className="hazard-stripe h-3 w-full rounded-sign" aria-hidden="true" />
      <p className="mt-8 font-mono text-xs uppercase tracking-[0.25em] text-signal">Sedang dikerjakan · {step}</p>
      <h1 className="mt-3 text-5xl text-ivory sm:text-6xl">{title}</h1>
      <p className="mt-4 text-lg text-muted">
        Halaman ini sedang dibangun. Bedanya dengan jalan di depan rumahmu: yang ini ada jadwalnya.
      </p>
      <ButtonLink href="/" variant="secondary" className="mt-8">
        Kembali ke beranda
      </ButtonLink>
    </section>
  );
}
