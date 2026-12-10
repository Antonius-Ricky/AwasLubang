"use client";

import { useState } from "react";
import type { Report, StaffUser } from "@/lib/types";
import { getRegions } from "@/lib/api/regions";
import { claimRepair, getMyReports, startRepair } from "@/lib/api/staff";
import { REQUIRED_CONFIRMATIONS } from "@/lib/domain/repairStatus";
import { canClaimFix, canStartRepair, claimRefusal } from "@/lib/domain/staff";
import { useAsync } from "@/lib/hooks/useAsync";
import { AUTHORITY_LABEL, STATUS_LABEL } from "@/lib/labels";
import { describeOpen, reportDayCount } from "@/lib/utils/days";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/States";
import { guarded, Item, Notice, ReportLine, smallButton, smallPrimary, Thumb, useAction } from "./ui";

/**
 * A petugas's open reports in their scope (region + road authority), most
 * dangerous first. A claim shows as "Klaim Diperbaiki" until citizens confirm.
 */
export function MyReportsPanel({ me }: { me: StaffUser }) {
  const list = useAsync(() => guarded(getMyReports()), []);
  const regions = useAsync(() => getRegions(), []);
  const [changed, setChanged] = useState<Record<string, Report>>({});
  const regionName = (id: string) => regions.data?.find((r) => r.id === id)?.name ?? id;
  const reports = (list.data ?? []).map((r) => changed[r.id] ?? r);

  return (
    <div className="space-y-8">
      <div className="rounded-sign border border-line bg-surface p-4">
        <p className="font-display text-lg font-bold uppercase text-ivory">Wilayah tugas</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {me.scopes.map((s) => (
            <li key={`${s.region_id}:${s.road_authority}`} className="rounded-sign border border-line px-2 py-1 text-sm text-ivory">
              {regionName(s.region_id)} · {AUTHORITY_LABEL[s.road_authority]}
            </li>
          ))}
        </ul>
        <p className="mt-3 max-w-3xl text-sm text-muted">
          Termasuk laporan di daerah itu yang jenis jalannya belum diketahui. Klaim selesai tampil sebagai &quot;Klaim Diperbaiki&quot; dan baru
          menjadi &quot;Diperbaiki&quot; setelah {REQUIRED_CONFIRMATIONS} warga mengonfirmasi dengan foto di lokasi.
        </p>
      </div>

      {list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <LoadingBlock label="Memuat laporan di wilayah Anda" />
      ) : reports.length === 0 ? (
        <EmptyState title="Tidak ada laporan terbuka">Semua laporan di wilayah tugas Anda sudah dikonfirmasi diperbaiki.</EmptyState>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted">{reports.length} laporan terbuka, yang paling berbahaya di atas.</p>
            <button type="button" onClick={list.reload} disabled={list.loading} className={smallButton}>
              {list.loading ? "Memuat…" : "Muat ulang"}
            </button>
          </div>
          {reports.map((r) => (
            <AgencyItem key={r.id} me={me} report={r} onUpdated={(next) => setChanged((c) => ({ ...c, [next.id]: next }))} />
          ))}
        </div>
      )}
    </div>
  );
}

function AgencyItem({ me, report, onUpdated }: { me: StaffUser; report: Report; onUpdated: (report: Report) => void }) {
  const { busy, error, run } = useAction();
  const [message, setMessage] = useState<string | null>(null);
  const refusal = claimRefusal(report);

  async function act(kind: "start" | "claim") {
    const result = await run(kind, () => (kind === "start" ? startRepair : claimRepair)(report.id));
    if (result) {
      onUpdated(result.value);
      setMessage(`Status laporan sekarang: ${STATUS_LABEL[result.value.status]}.`);
    }
  }

  return (
    <Item>
      <Thumb url={report.photo_url} label={`Foto laporan ${report.id}`} />
      <div className="min-w-0 flex-1 space-y-3">
        <ReportLine report={report} />
        <p className="text-sm text-muted">
          {describeOpen(reportDayCount(report))} · {report.upvotes} warga ikut melapor · konfirmasi perbaikan {report.repair_progress.repaired}/
          {REQUIRED_CONFIRMATIONS}
        </p>
        <div className="flex flex-wrap gap-2">
          {canStartRepair(me, report) && (
            <button type="button" onClick={() => act("start")} disabled={busy !== null} className={smallButton}>
              {busy === "start" ? "Menyimpan…" : "Mulai perbaikan"}
            </button>
          )}
          {canClaimFix(me, report) && (
            <button type="button" onClick={() => act("claim")} disabled={busy !== null} className={smallPrimary}>
              {busy === "claim" ? "Mengklaim…" : "Klaim selesai diperbaiki"}
            </button>
          )}
        </div>
        {refusal && !message && <p className="text-sm text-muted">{refusal}</p>}
        {message && <Notice tone="ok">{message}</Notice>}
        {error && <Notice>{error}</Notice>}
      </div>
    </Item>
  );
}
