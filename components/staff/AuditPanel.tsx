"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { AuditEntry } from "@/lib/types";
import { getAuditLog } from "@/lib/api/admin";
import { AUDIT_ACTIONS, type AuditAction } from "@/lib/domain/staff";
import { AUDIT_ACTION_LABEL } from "@/lib/labels";
import { formatDateTime } from "@/lib/utils/days";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/States";
import { failureText, Notice, smallButton } from "./ui";

const TARGET_LABEL: Record<string, string> = {
  report: "Laporan",
  fix_confirmation: "Konfirmasi",
  user: "Akun",
  auth_token: "Link",
};

const isKnownAction = (a: string): a is AuditAction => (AUDIT_ACTIONS as readonly string[]).includes(a);

function details(data: Record<string, unknown> | undefined): string {
  if (!data) return "";
  const text = Object.entries(data)
    .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join(" · ");
  return text.length > 220 ? `${text.slice(0, 219)}…` : text;
}

function Target({ entry }: { entry: AuditEntry }) {
  if (!entry.target_type || !entry.target_id) return null;
  const label = TARGET_LABEL[entry.target_type] ?? entry.target_type;
  if (entry.target_type === "report") {
    return (
      <Link href={`/laporan/${entry.target_id}`} target="_blank" className="font-mono text-xs text-ivory underline hover:text-signal">
        {entry.target_id}
      </Link>
    );
  }
  return (
    <span className="text-xs text-muted" title={entry.target_id}>
      {label} <span className="font-mono">{entry.target_id.slice(0, 8)}</span>
    </span>
  );
}

/** Admin: every staff action, newest first, 50 at a time. IP addresses stay in the database. */
export function AuditPanel() {
  const [items, setItems] = useState<AuditEntry[] | null>(null);
  const [next, setNext] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (before?: string) => {
    setLoading(true);
    setError(null);
    try {
      const page = await getAuditLog(before);
      setItems((old) => (before && old ? [...old, ...page.items] : page.items));
      setNext(page.next_before);
    } catch (e) {
      setError(failureText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!items) return error ? <ErrorState message={error} onRetry={() => load()} /> : <LoadingBlock label="Memuat log audit" />;
  if (items.length === 0) return <EmptyState title="Belum ada catatan" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-muted">
          Semua tindakan staf, terbaru di atas. Alamat IP ikut disimpan di database untuk penyelidikan, tidak ditampilkan di sini.
        </p>
        <button type="button" onClick={() => load()} disabled={loading} className={smallButton}>
          {loading ? "Memuat…" : "Muat ulang"}
        </button>
      </div>
      <div className="overflow-x-auto rounded-sign border border-line">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead className="bg-surface font-mono text-[11px] uppercase tracking-wider text-muted">
            <tr>
              <th scope="col" className="px-3 py-2">
                Waktu (WIB)
              </th>
              <th scope="col" className="px-3 py-2">
                Staf
              </th>
              <th scope="col" className="px-3 py-2">
                Tindakan
              </th>
              <th scope="col" className="px-3 py-2">
                Sasaran
              </th>
              <th scope="col" className="px-3 py-2">
                Rincian
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((e) => (
              <tr key={e.id} className="border-t border-line align-top">
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-muted">{formatDateTime(e.created_at)}</td>
                <td className="px-3 py-2 text-ivory">
                  {e.actor ? (
                    <>
                      {e.actor.name}
                      <span className="block text-xs text-muted">{e.actor.email}</span>
                    </>
                  ) : (
                    <span className="text-muted">Baris perintah</span>
                  )}
                </td>
                <td className="px-3 py-2 text-ivory">{isKnownAction(e.action) ? AUDIT_ACTION_LABEL[e.action] : e.action}</td>
                <td className="px-3 py-2">
                  <Target entry={e} />
                </td>
                <td className="break-all px-3 py-2 font-mono text-xs text-muted">{details(e.data)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <Notice>{error}</Notice>}
      {next && (
        <button type="button" onClick={() => load(next)} disabled={loading} className={smallButton}>
          {loading ? "Memuat…" : "Muat yang lebih lama"}
        </button>
      )}
    </div>
  );
}
