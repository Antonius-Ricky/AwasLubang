"use client";

import { useEffect, useRef, useState } from "react";
import type { Report, StaffUser } from "@/lib/types";
import { USE_MOCK } from "@/lib/config";
import { getMe, mayBeStaff } from "@/lib/api/auth";
import { claimOfficialFix, getReportById, resetDemoData } from "@/lib/api/reports";
import { claimRepair } from "@/lib/api/staff";
import { resetDeviceIdForDemo } from "@/lib/device";
import { REQUIRED_CONFIRMATIONS } from "@/lib/domain/repairStatus";
import { canClaimFix } from "@/lib/domain/staff";
import { STATUS_LABEL } from "@/lib/labels";
import { useReportStore } from "@/lib/state/reportStore";
import { useSupportStore } from "@/lib/state/supportStore";
import { FixConfirmationDialog, type FixDialogHandle } from "./FixConfirmationDialog";

/**
 * Entry point for citizen fix confirmation, plus the DEV-ONLY tools needed to
 * walk through the lifecycle from a single browser (agency claim, become a
 * new device, reset). Status changes are announced via aria-live.
 *
 * With a database, a logged-in petugas whose scope covers the report also gets
 * the agency claim here (the same claim as in /dasbor; the server checks the
 * scope again). Citizens never see it: it needs a staff session.
 */
export function RepairActions({ report }: { report: Report }) {
  const dialog = useRef<FixDialogHandle>(null);
  const put = useReportStore((s) => s.put);
  const [announce, setAnnounce] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffUser | null>(null);
  const [staffError, setStaffError] = useState<string | null>(null);

  useEffect(() => {
    if (!mayBeStaff()) return;
    let alive = true;
    getMe()
      .then((me) => alive && setStaff(me))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const update = (next: Report) => {
    put(next);
    if (next.status !== report.status) setAnnounce(`Status laporan sekarang: ${STATUS_LABEL[next.status]}.`);
  };

  async function staffClaim() {
    setBusy("staff-claim");
    setStaffError(null);
    try {
      update(await claimRepair(report.id));
    } catch (e) {
      setStaffError(e instanceof Error ? e.message : "Klaim gagal. Coba lagi.");
    } finally {
      setBusy(null);
    }
  }

  async function devClaim() {
    setBusy("claim");
    try {
      update(await claimOfficialFix(report.id));
    } catch (e) {
      setAnnounce(e instanceof Error ? e.message : "Gagal.");
    } finally {
      setBusy(null);
    }
  }

  async function devNewDevice() {
    setBusy("device");
    resetDeviceIdForDemo();
    useSupportStore.setState({ entries: {} });
    const fresh = await getReportById(report.id).catch(() => null);
    if (fresh) put(fresh);
    setAnnounce("Identitas perangkat baru dibuat. Kamu bisa mengirim konfirmasi sebagai warga lain.");
    setBusy(null);
  }

  function devReset() {
    resetDemoData();
    window.location.reload();
  }

  const claimable = report.status !== "repaired" && report.status !== "repair_claimed" && report.status !== "disputed";

  return (
    <div className="space-y-3">
      {report.claim_stale && (
        <p className="rounded-sign border border-dashed border-ivory p-3 text-sm text-ivory">
          Klaim belum terverifikasi warga: sudah lewat 14 hari tanpa konfirmasi perbaikan. Tidak dihitung sebagai diperbaiki.
        </p>
      )}

      {report.status !== "repaired" && (
        <>
          <button
            type="button"
            onClick={() => dialog.current?.open()}
            className="inline-flex h-11 items-center gap-2 rounded-sign bg-signal px-4 font-display font-bold uppercase text-asphalt hover:bg-ivory"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 4h3l1-2h4l1 2h3v9H2zM8 6.5a2.5 2.5 0 1 0 .01 0" fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
            {report.confirmed_by_me ? "Konfirmasimu tercatat" : "Konfirmasi perbaikan"}
          </button>
          <p className="text-xs text-muted">Sedang di lokasi? Foto kondisinya sekarang: sudah ditambal atau masih rusak.</p>
        </>
      )}

      <FixConfirmationDialog ref={dialog} report={report} onUpdated={update} />

      {staff && canClaimFix(staff, report) && (
        <div className="rounded-sign border border-line bg-surface p-3">
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-signal">Petugas dinas · {staff.name}</p>
          <button
            type="button"
            onClick={staffClaim}
            disabled={busy !== null}
            className="mt-2 inline-flex h-10 items-center rounded-sign border-2 border-ivory px-3 font-display font-bold uppercase text-ivory hover:border-signal hover:text-signal disabled:opacity-50"
          >
            {busy === "staff-claim" ? "Mengklaim…" : "Klaim selesai diperbaiki"}
          </button>
          <p className="mt-2 text-xs text-muted">
            Status menjadi &quot;Klaim Diperbaiki&quot;. Baru &quot;Diperbaiki&quot; setelah {REQUIRED_CONFIRMATIONS} warga mengonfirmasi dengan foto.
          </p>
          {staffError && (
            <p role="alert" className="mt-2 text-sm text-ivory">
              {staffError}
            </p>
          )}
        </div>
      )}

      {USE_MOCK && (
        <div className="rounded-sign border-2 border-dashed border-muted p-3">
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">Panel dev · simulasi siklus status</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <DevButton onClick={devClaim} disabled={!claimable || busy !== null} title={claimable ? undefined : "Hanya untuk laporan yang belum diklaim"}>
              {busy === "claim" ? "Mengklaim…" : "Simulasikan klaim instansi"}
            </DevButton>
            <DevButton onClick={devNewDevice} disabled={busy !== null}>
              Jadi perangkat baru
            </DevButton>
            <DevButton onClick={devReset}>Reset data demo</DevButton>
          </div>
          <p className="mt-2 text-xs text-muted">
            Butuh 2 perangkat berbeda: kirim konfirmasi, tekan &quot;Jadi perangkat baru&quot;, lalu kirim lagi.
          </p>
        </div>
      )}

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}

function DevButton({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className="h-9 rounded-sign border border-muted px-2.5 font-mono text-xs uppercase text-ivory hover:border-ivory disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}
