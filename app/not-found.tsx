import { ButtonLink } from "@/components/ui/ButtonLink";

export default function NotFound() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-24 sm:px-6">
      <p className="font-mono text-6xl font-bold text-signal">404</p>
      <h1 className="mt-4 text-5xl text-ivory">Jalan buntu</h1>
      <p className="mt-4 text-lg text-muted">
        Halaman ini tidak ada. Setidaknya di sini tidak ada lubangnya juga.
      </p>
      <ButtonLink href="/" className="mt-8">
        Kembali ke beranda
      </ButtonLink>
    </section>
  );
}
