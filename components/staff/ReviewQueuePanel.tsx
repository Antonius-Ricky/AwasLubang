"use client";

import { useState } from "react";
import type { FixConfirmation, HideReason, Report } from "@/lib/types";
import { acceptFixConfirmation, getReviewQueue, hideReport, rejectFixConfirmation, verifyReport } from "@/lib/api/staff";
import { HIDE_REASONS } from "@/lib/domain/enums";
import { useAsync } from "@/lib/hooks/useAsync";
import { CITIZEN_VERDICT_LABEL, HIDE_REASON_LABEL, REPAIR_VERDICT_LABEL, STATUS_LABEL } from "@/lib/labels";
import { relativeDays } from "@/lib/utils/days";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/States";
import { guarded, Item, Notice, ReportLine, SectionTitle, selectClass, smallButton, smallPrimary, textareaClass, Thumb, useAction } from "./ui";

type Done = (message: string) => void;

const reportKey = (r: Report) => `report:${r.id}`;
const confirmationKey = (c: FixConfirmation) => `fc:${c.id}`;

/**
 * Moderator work (admins too): reports to verify, then fix confirmations the
 * classifier could not settle. The server writes every decision to the audit log.
 */
export function ReviewQueuePanel() {
  const queue = useAsync(() => guarded(getReviewQueue()), []);
  const [done, setDone] = useState<Record<string, string>>({});
  const finish = (key: string) => (message: string) => setDone((d) => ({ ...d, [key]: message }));

  if (queue.error) return <ErrorState message={queue.error} onRetry={queue.reload} />;
  if (!queue.data) return <LoadingBlock label="Memuat antrean" />;
  const { reports, fix_confirmations } = queue.data;
  const keys = [...reports.map(reportKey), ...fix_confirmations.map((w) => confirmationKey(w.confirmation))];
  const waiting = keys.filter((k) => !done[k]).length;

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted" aria-live="polite">
          {waiting === 0 ? "Antrean kosong." : `${waiting} hal menunggu keputusan.`} Setiap keputusan tercatat di log audit.
        </p>
        <button type="button" onClick={queue.reload} disabled={queue.loading} className={smallButton}>
          {queue.loading ? "Memuat…" : "Muat ulang"}
        </button>
      </div>

      <section aria-labelledby="q-reports">
        <SectionTitle
          id="q-reports"
          title="Laporan menunggu verifikasi"
          count={reports.length}
          hint="Yang ditandai AI ada di atas. Laporan yang ditandai AI belum masuk statistik daerah sampai diverifikasi."
        />
        {reports.length === 0 ? (
          <EmptyState title="Semua laporan sudah diperiksa" />
        ) : (
          <div className="space-y-3">
            {reports.map((r) => (
              <ReportItem key={reportKey(r)} report={r} done={done[reportKey(r)]} onDone={finish(reportKey(r))} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="q-confirmations">
        <SectionTitle
          id="q-confirmations"
          title="Konfirmasi perbaikan"
          count={fix_confirmations.length}
          hint="Foto tidak jelas atau berbeda dengan jawaban warga. Tidak dihitung sampai diterima."
        />
        {fix_confirmations.length === 0 ? (
          <EmptyState title="Tidak ada konfirmasi yang perlu ditinjau" />
        ) : (
          <div className="space-y-3">
            {fix_confirmations.map(({ report, confirmation }) => (
              <ConfirmationItem
                key={confirmationKey(confirmation)}
                report={report}
                confirmation={confirmation}
                done={done[confirmationKey(confirmation)]}
                onDone={finish(confirmationKey(confirmation))}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ReportItem({ report, done, onDone }: { report: Report; done?: string; onDone: Done }) {
  const { busy, error, run } = useAction();
  const [hiding, setHiding] = useState(false);
  const [reason, setReason] = useState<HideReason>("not_road_damage");
  const [note, setNote] = useState("");
  const formId = `hide-${report.id}`;

  async function verify() {
    if (await run("verify", () => verifyReport(report.id))) onDone("Diverifikasi. Laporan tampil sebagai Terverifikasi dan masuk statistik.");
  }

  async function hide() {
    if (await run("hide", () => hideReport(report.id, reason, note.trim() || undefined))) {
      onDone(`Disembunyikan dari publik: ${HIDE_REASON_LABEL[reason]}.`);
    }
  }

  return (
    <Item done={Boolean(done)}>
      <Thumb url={report.photo_url} label={`Foto laporan ${report.id}`} />
      <div className="min-w-0 flex-1 space-y-3">
        {report.needs_human_review && <p className="font-mono text-xs font-bold uppercase tracking-wider text-signal">Ditandai AI untuk dicek</p>}
        <ReportLine report={report} />
        {done ? (
          <Notice tone="ok">{done}</Notice>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={verify} disabled={busy !== null} className={smallPrimary}>
                {busy === "verify" ? "Memverifikasi…" : "Verifikasi"}
              </button>
              <button
                type="button"
                onClick={() => setHiding((h) => !h)}
                aria-expanded={hiding}
                aria-controls={formId}
                disabled={busy !== null}
                className={smallButton}
              >
                Sembunyikan…
              </button>
            </div>
            {hiding && (
              <div id={formId} className="space-y-3 rounded-sign border border-line p-3">
                <div>
                  <label htmlFor={`${formId}-reason`} className="mb-1 block text-sm font-semibold text-ivory">
                    Alasan
                  </label>
                  <select id={`${formId}-reason`} value={reason} onChange={(e) => setReason(e.target.value as HideReason)} className={`${selectClass} w-full sm:w-80`}>
                    {HIDE_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {HIDE_REASON_LABEL[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${formId}-note`} className="mb-1 block text-sm font-semibold text-ivory">
                    Catatan untuk log audit (opsional)
                  </label>
                  <textarea id={`${formId}-note`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} className={textareaClass} />
                </div>
                <button type="button" onClick={hide} disabled={busy !== null} className={smallPrimary}>
                  {busy === "hide" ? "Menyembunyikan…" : "Sembunyikan laporan"}
                </button>
              </div>
            )}
            {error && <Notice>{error}</Notice>}
          </>
        )}
      </div>
    </Item>
  );
}

function ConfirmationItem({ report, confirmation, done, onDone }: { report: Report; confirmation: FixConfirmation; done?: string; onDone: Done }) {
  const { busy, error, run } = useAction();

  async function decide(accept: boolean) {
    const result = await run(accept ? "accept" : "reject", () => (accept ? acceptFixConfirmation : rejectFixConfirmation)(confirmation.id));
    if (result) {
      onDone(accept ? `Diterima dan dihitung. Status laporan: ${STATUS_LABEL[result.value.status]}.` : "Ditolak. Konfirmasi ini tidak dihitung.");
    }
  }

  return (
    <Item done={Boolean(done)}>
      <div className="flex shrink-0 gap-2 self-start">
        <figure>
          <Thumb url={report.photo_url} label={`Foto awal laporan ${report.id}`} small />
          <figcaption className="mt-1 font-mono text-[11px] uppercase text-muted">Sebelum</figcaption>
        </figure>
        <figure>
          <Thumb url={confirmation.photo_url} label={`Foto konfirmasi warga untuk laporan ${report.id}`} small />
          <figcaption className="mt-1 font-mono text-[11px] uppercase text-muted">Sesudah</figcaption>
        </figure>
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <p className="text-ivory">
          Warga: <strong>{CITIZEN_VERDICT_LABEL[confirmation.verdict]}</strong> · Foto: {REPAIR_VERDICT_LABEL[confirmation.photo_verdict]} · dikirim{" "}
          {relativeDays(confirmation.created_at)}
        </p>
        <ReportLine report={report} />
        {done ? (
          <Notice tone="ok">{done}</Notice>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => decide(true)} disabled={busy !== null} className={smallPrimary}>
                {busy === "accept" ? "Menerima…" : "Terima"}
              </button>
              <button type="button" onClick={() => decide(false)} disabled={busy !== null} className={smallButton}>
                {busy === "reject" ? "Menolak…" : "Tolak"}
              </button>
            </div>
            {error && <Notice>{error}</Notice>}
          </>
        )}
      </div>
    </Item>
  );
}
