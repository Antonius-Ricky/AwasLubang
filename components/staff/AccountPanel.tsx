"use client";

import { useState, type FormEvent } from "react";
import type { StaffUser } from "@/lib/types";
import { changePassword } from "@/lib/api/auth";
import { getRegions } from "@/lib/api/regions";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/domain/staff";
import { useAsync } from "@/lib/hooks/useAsync";
import { AUTHORITY_LABEL, ROLE_LABEL } from "@/lib/labels";
import { formatDate, formatDateTime } from "@/lib/utils/days";
import { labelClass, Notice, PasswordInput, primaryButton, SectionTitle, useAction } from "./ui";

/** The staff member's own account: what it may do, and a new password (which ends the other sessions). */
export function AccountPanel({ me, onChanged }: { me: StaffUser; onChanged: (me: StaffUser) => void }) {
  const regions = useAsync(() => (me.scopes.length ? getRegions() : Promise.resolve([])), [me.scopes.length]);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [changed, setChanged] = useState(false);
  const { busy, error, setError, run } = useAction();
  const regionName = (id: string) => regions.data?.find((r) => r.id === id)?.name ?? id;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setChanged(false);
    const problem =
      passwordProblem(password, { email: me.email, name: me.name }) ??
      (password !== confirm ? "Kedua password baru tidak sama." : password === current ? "Password baru harus berbeda dari yang sekarang." : null);
    if (problem) return setError(problem);
    const result = await run("password", () => changePassword(current, password));
    if (result) {
      onChanged(result.value);
      setCurrent("");
      setPassword("");
      setConfirm("");
      setChanged(true);
    }
  }

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <section aria-labelledby="a-profile">
        <SectionTitle id="a-profile" title="Akun Anda" />
        <dl className="space-y-3 rounded-sign border border-line bg-surface p-4">
          <Row term="Nama">{me.name}</Row>
          <Row term="Email">{me.email}</Row>
          <Row term="Peran">{ROLE_LABEL[me.role]}</Row>
          {me.scopes.length > 0 && (
            <Row term="Wilayah tugas">
              {me.scopes.map((s) => `${regionName(s.region_id)} · ${AUTHORITY_LABEL[s.road_authority]}`).join(", ")}
            </Row>
          )}
          <Row term="Bergabung">{formatDate(me.created_at)}</Row>
          {me.last_login_at && <Row term="Masuk terakhir">{formatDateTime(me.last_login_at)} WIB</Row>}
        </dl>
        <p className="mt-3 text-sm text-muted">Nama, peran, dan wilayah tugas diubah oleh admin.</p>
      </section>

      <section aria-labelledby="a-password">
        <SectionTitle id="a-password" title="Ganti password" hint="Sesi di perangkat lain langsung berakhir. Perangkat ini tetap masuk." />
        <form onSubmit={submit} className="space-y-4">
          <input type="email" name="username" autoComplete="username" value={me.email} readOnly hidden />
          <div>
            <label htmlFor="current-password" className={labelClass}>
              Password sekarang
            </label>
            <PasswordInput id="current-password" value={current} onChange={setCurrent} autoComplete="current-password" />
          </div>
          <div>
            <label htmlFor="new-password" className={labelClass}>
              Password baru
            </label>
            <PasswordInput id="new-password" value={password} onChange={setPassword} autoComplete="new-password" describedBy="new-password-hint" />
            <p id="new-password-hint" className="mt-1 text-sm text-muted">
              Minimal {MIN_PASSWORD_LENGTH} karakter.
            </p>
          </div>
          <div>
            <label htmlFor="confirm-password" className={labelClass}>
              Ulangi password baru
            </label>
            <PasswordInput id="confirm-password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
          </div>
          {error && <Notice>{error}</Notice>}
          {changed && <Notice tone="ok">Password diganti. Sesi di perangkat lain sudah diakhiri.</Notice>}
          <button type="submit" disabled={busy !== null} className={primaryButton}>
            {busy ? "Menyimpan…" : "Ganti password"}
          </button>
        </form>
      </section>
    </div>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-mono text-[11px] uppercase tracking-wider text-muted">{term}</dt>
      <dd className="text-ivory">{children}</dd>
    </div>
  );
}
