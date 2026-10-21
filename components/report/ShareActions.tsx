"use client";

import { useState } from "react";
import type { Report } from "@/lib/types";
import { buildComplaintDraft, buildShareText, copyText } from "@/lib/share";

/** Share link + complaint draft (LAPOR!/email/social). Copies to clipboard, announces result. */
export function ShareActions({ report, compact = false }: { report: Report; compact?: boolean }) {
  const [status, setStatus] = useState("");
  const [draftOpen, setDraftOpen] = useState(false);
  const draft = buildComplaintDraft(report);

  async function copy(text: string, ok: string) {
    setStatus((await copyText(text)) ? ok : "Gagal menyalin. Salin manual dari kotak teks.");
    window.setTimeout(() => setStatus(""), 4000);
  }

  async function share() {
    const text = buildShareText(report);
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // user cancelled or unsupported: fall through to copy
      }
    }
    await copy(text, "Teks dan tautan disalin. Tempel di WhatsApp atau media sosial.");
  }

  const btn =
    "inline-flex h-9 items-center gap-2 rounded-sign border border-line px-3 font-display text-sm font-bold uppercase tracking-wide text-ivory hover:border-signal hover:text-signal";

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={share} className={btn}>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 1v9M4 5l4-4 4 4M2 10v5h12v-5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          Bagikan
        </button>
        <button type="button" onClick={() => setDraftOpen((v) => !v)} aria-expanded={draftOpen} className={btn}>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 2h12v9H6l-4 3z" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          {compact ? "Draf aduan" : "Buat draf aduan"}
        </button>
      </div>
      {draftOpen && (
        <div className="mt-3 rounded-sign border border-line bg-asphalt p-3">
          <label className="block text-sm text-muted" htmlFor={`draft-${report.id}`}>
            Draf untuk LAPOR!, email, atau media sosial. Isinya fakta: lokasi, tanggal, jumlah warga.
          </label>
          <textarea
            id={`draft-${report.id}`}
            readOnly
            value={draft}
            rows={10}
            className="mt-2 w-full resize-y rounded-sign border border-line bg-surface p-2 font-mono text-xs text-ivory"
          />
          <button type="button" onClick={() => copy(draft, "Draf aduan disalin.")} className={`${btn} mt-2`}>
            Salin draf
          </button>
        </div>
      )}
      <p className="mt-2 min-h-5 text-sm text-signal" aria-live="polite">
        {status}
      </p>
    </div>
  );
}
