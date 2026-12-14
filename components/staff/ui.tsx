"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import type { Report, StaffLink } from "@/lib/types";
import { ApiError } from "@/lib/api/client";
import { MAX_PASSWORD_LENGTH } from "@/lib/domain/staff";
import { formatDateTime, relativeDays } from "@/lib/utils/days";
import { DamageBadge, DangerBadge, StatusBadge } from "@/components/report/Badges";

/** Shared pieces of the staff pages (/masuk and /dasbor), in the site's road-sign style. */

export const inputClass = "h-11 w-full rounded-sign border border-line bg-asphalt px-3 text-ivory placeholder:text-muted";
export const selectClass = "h-11 rounded-sign border border-line bg-asphalt px-3 text-ivory";
export const textareaClass = "w-full rounded-sign border border-line bg-asphalt p-3 text-ivory placeholder:text-muted";
export const labelClass = "mb-1.5 block font-display text-lg font-bold uppercase text-ivory";
export const primaryButton =
  "inline-flex h-12 items-center justify-center rounded-sign bg-signal px-6 font-display text-lg font-bold uppercase text-asphalt hover:bg-ivory disabled:cursor-not-allowed disabled:opacity-60";

const compact = "inline-flex shrink-0 items-center justify-center rounded-sign px-3 font-display text-sm font-bold uppercase disabled:cursor-not-allowed disabled:opacity-50";
const outline = "border border-line text-ivory hover:border-signal hover:text-signal";
const filled = "bg-signal text-asphalt hover:bg-ivory";
export const smallButton = `${compact} h-9 ${outline}`;
export const smallPrimary = `${compact} h-9 ${filled}`;
export const tallButton = `${compact} h-11 ${outline}`;
export const tallPrimary = `${compact} h-11 ${filled}`;

/** The message for a failed staff request. On the dashboard, an ended session goes back to /masuk. */
export function failureText(e: unknown): string {
  if (e instanceof ApiError && e.status === 401 && window.location.pathname.startsWith("/dasbor")) {
    window.location.assign(`/masuk?next=${encodeURIComponent(window.location.pathname)}`);
  }
  return e instanceof Error ? e.message : "Terjadi kesalahan. Coba lagi.";
}

/** For useAsync loaders: the same handling, then the error goes on to the loader's error state. */
export async function guarded<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (e) {
    failureText(e);
    throw e;
  }
}

/** The secret of a one-time link: its #t= part, which browsers never send to a server. */
export function linkToken(): string | null {
  return new URLSearchParams(window.location.hash.slice(1)).get("t");
}

/** One button's work at a time, with its error. `run` resolves to null when it failed. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run<T>(name: string, action: () => Promise<T>): Promise<{ value: T } | null> {
    setBusy(name);
    setError(null);
    try {
      return { value: await action() };
    } catch (e) {
      setError(failureText(e));
      return null;
    } finally {
      setBusy(null);
    }
  }
  return { busy, error, setError, run };
}

export function Notice({ tone = "error", children }: { tone?: "error" | "ok"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-sign border border-line border-l-4 bg-surface p-3 text-ivory ${tone === "error" ? "border-l-signal" : "border-l-ivory"}`}
    >
      {children}
    </p>
  );
}

export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  describedBy?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex gap-2">
      <input
        id={id}
        type={shown ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        required
        maxLength={MAX_PASSWORD_LENGTH}
        aria-describedby={describedBy}
        className={inputClass}
      />
      <button type="button" onClick={() => setShown((s) => !s)} aria-pressed={shown} aria-controls={id} className={tallButton}>
        {shown ? "Tutup" : "Lihat"}
        <span className="sr-only"> password</span>
      </button>
    </div>
  );
}

/** Lets an account manager pick up a one-time link once. There is no email service: they send it themselves. */
export function CopyLink({ link, title }: { link: StaffLink; title: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setState("copied");
    } catch {
      // No clipboard (an http address other than localhost): select it for Ctrl+C.
      input.current?.select();
      setState("manual");
    }
  }

  return (
    <div className="space-y-2 rounded-sign border-2 border-signal bg-surface p-4">
      <p className="font-display text-lg font-bold uppercase text-signal">{title}</p>
      <div className="flex gap-2">
        <input ref={input} readOnly value={link.url} aria-label={title} onFocus={(e) => e.currentTarget.select()} className={`${inputClass} font-mono text-xs`} />
        <button type="button" onClick={copy} className={tallPrimary}>
          {state === "copied" ? "Tersalin" : "Salin"}
        </button>
      </div>
      <p aria-live="polite" className="text-sm text-ivory">
        {state === "manual" ? "Tidak bisa menyalin otomatis. Link sudah dipilih: tekan Ctrl+C." : ""}
      </p>
      <p className="text-sm text-muted">
        Sekali pakai, berlaku sampai {formatDateTime(link.expires_at)} WIB. Kirim langsung ke orangnya lewat pesan pribadi: siapa pun yang memegang
        link ini bisa memakainya. Link ini tidak bisa ditampilkan lagi.
      </p>
    </div>
  );
}

export function Thumb({ url, label, small = false }: { url: string; label: string; small?: boolean }) {
  return (
    <a href={url} target="_blank" rel="noopener" className="block shrink-0 self-start">
      <img
        src={url}
        alt={label}
        loading="lazy"
        decoding="async"
        width={small ? 128 : 176}
        height={small ? 96 : 132}
        className={`${small ? "h-24 w-32" : "h-33 w-44"} rounded-sign border border-line bg-road object-cover`}
      />
    </a>
  );
}

export function ReportLine({ report }: { report: Report }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        <DamageBadge type={report.damage_type} severity={report.severity} />
        <DangerBadge level={report.danger_level} />
        <StatusBadge status={report.status} stale={report.claim_stale} />
      </div>
      <p className="font-semibold text-ivory">
        {report.road_name ?? "Nama jalan belum diisi"} · {report.region_name}
      </p>
      <p className="text-sm text-muted">
        Dilaporkan {relativeDays(report.reported_at)} ·{" "}
        <Link href={`/laporan/${report.id}`} target="_blank" className="font-mono underline hover:text-signal">
          {report.id}
        </Link>
      </p>
      {report.description && <p className="text-sm text-ivory">&ldquo;{report.description}&rdquo;</p>}
    </div>
  );
}

export function Item({ children, done = false }: { children: ReactNode; done?: boolean }) {
  return (
    <article className={`flex flex-col gap-4 rounded-sign border border-line bg-surface p-4 sm:flex-row ${done ? "opacity-75" : ""}`}>{children}</article>
  );
}

export function SectionTitle({ id, title, hint, count }: { id?: string; title: string; hint?: ReactNode; count?: number }) {
  return (
    <div className="mb-4">
      <h2 id={id} className="text-3xl text-ivory">
        {title}
        {count !== undefined && <span className="ml-2 font-mono text-lg text-signal">{count}</span>}
      </h2>
      {hint && <p className="mt-1 max-w-3xl text-sm text-muted">{hint}</p>}
    </div>
  );
}
