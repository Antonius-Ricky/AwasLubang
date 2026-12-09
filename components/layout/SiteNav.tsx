"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { LogoMark, Wordmark } from "./Logo";
import { DemoBadge } from "./DemoBadge";
import { buttonClasses } from "@/components/ui/ButtonLink";

const NAV_ITEMS = [
  { href: "/#cara-kerja", label: "Cara Kerja" },
  { href: "/cek-rute", label: "Cek Rute" },
  { href: "/peta", label: "Peta" },
  { href: "/daerah", label: "Daerah" },
  { href: "/admin/laporan", label: "Admin · Demo" },
] as const;

export function SiteNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();

  // Close the mobile menu on navigation and on Escape.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (href: string) => !href.startsWith("/#") && pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-asphalt">
      <a
        href="#konten"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-signal focus:px-3 focus:py-2 focus:text-asphalt"
      >
        Lewati ke konten
      </a>
      <nav aria-label="Navigasi utama" className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2" aria-label="AwasLubang, ke beranda">
          <LogoMark />
          <Wordmark />
        </Link>
        <DemoBadge className="hidden sm:inline-flex" />

        <ul className="ml-auto hidden items-center gap-1 md:flex">
          {NAV_ITEMS.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className="rounded-sign px-3 py-2 font-display text-lg font-bold uppercase tracking-wide text-muted transition-colors hover:text-ivory aria-[current=page]:text-signal"
              >
                {item.label}
              </Link>
            </li>
          ))}
          <li className="ml-2">
            <Link href="/lapor" className={buttonClasses("primary", "md")}>
              Laporkan Kerusakan
            </Link>
          </li>
        </ul>

        <button
          type="button"
          className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded-sign border border-line text-ivory md:hidden"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="sr-only">{open ? "Tutup menu" : "Buka menu"}</span>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            {open ? (
              <path d="M5 5l14 14M19 5L5 19" stroke="currentColor" strokeWidth="2.5" strokeLinecap="square" />
            ) : (
              <path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="square" />
            )}
          </svg>
        </button>
      </nav>

      <div id={menuId} hidden={!open} className="border-t border-line bg-asphalt md:hidden">
        <ul className="flex flex-col px-4 py-3">
          {NAV_ITEMS.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                onClick={() => setOpen(false)}
                className="block border-b border-line py-3 font-display text-2xl font-bold uppercase text-ivory aria-[current=page]:text-signal"
              >
                {item.label}
              </Link>
            </li>
          ))}
          <li className="pt-4">
            <Link href="/lapor" onClick={() => setOpen(false)} className={buttonClasses("primary", "lg", "w-full")}>
              Laporkan Kerusakan
            </Link>
          </li>
          <li className="pt-3">
            <DemoBadge />
          </li>
        </ul>
      </div>
    </header>
  );
}
