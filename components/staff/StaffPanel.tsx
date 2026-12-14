"use client";

import { useState, type FormEvent } from "react";
import type { CreatedInvite, Region, ScopeAuthority, StaffInvite, StaffLink, StaffRole, StaffScope, StaffUpdatePayload, StaffUser } from "@/lib/types";
import { createInvite, createResetLink, listInvites, listStaff, revokeInvite, updateStaff } from "@/lib/api/admin";
import { getRegions } from "@/lib/api/regions";
import { SCOPE_AUTHORITIES, STAFF_ROLES } from "@/lib/domain/enums";
import { INVITE_VALID_HOURS, MAX_NAME_LENGTH, RESET_VALID_HOURS } from "@/lib/domain/staff";
import { useAsync } from "@/lib/hooks/useAsync";
import { AUTHORITY_LABEL, ROLE_LABEL } from "@/lib/labels";
import { formatDateTime, relativeDays } from "@/lib/utils/days";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/States";
import {
  CopyLink,
  guarded,
  inputClass,
  labelClass,
  Notice,
  primaryButton,
  SectionTitle,
  selectClass,
  smallButton,
  smallPrimary,
  tallButton,
  useAction,
} from "./ui";

const ROLE_HINT: Record<StaffRole, string> = {
  admin: "Mengelola akun staf dan membaca log audit. Juga bisa memoderasi.",
  moderator: "Memverifikasi atau menyembunyikan laporan, dan meninjau konfirmasi perbaikan.",
  petugas: "Petugas dinas: menandai perbaikan dimulai dan mengklaim selesai, hanya di wilayah tugasnya.",
};

const scopeKey = (s: StaffScope) => `${s.region_id}:${s.road_authority}`;
const sameScopes = (a: StaffScope[], b: StaffScope[]) => a.length === b.length && a.every((s) => b.some((t) => scopeKey(t) === scopeKey(s)));

function scopeText(scopes: StaffScope[], regions: Region[]): string {
  const name = (id: string) => regions.find((r) => r.id === id)?.name ?? id;
  return scopes.map((s) => `${name(s.region_id)} · ${AUTHORITY_LABEL[s.road_authority]}`).join(", ");
}

/** Admin: invitations (links copied by hand, there is no email service) and staff accounts. */
export function StaffPanel({ me }: { me: StaffUser }) {
  const regions = useAsync(() => getRegions(), []);
  const staff = useAsync(() => guarded(listStaff()), []);
  const invites = useAsync(() => guarded(listInvites()), []);
  const regionList = regions.data ?? [];

  return (
    <div className="space-y-12">
      <InviteForm regions={regionList} onInvited={invites.reload} />

      <section aria-labelledby="s-invites">
        <SectionTitle
          id="s-invites"
          title="Undangan terbuka"
          count={invites.data?.length}
          hint="Link undangan hanya tampil sekali, saat dibuat. Kalau hilang, undang lagi email yang sama: undangan lamanya otomatis batal."
        />
        {invites.error ? (
          <ErrorState message={invites.error} onRetry={invites.reload} />
        ) : !invites.data ? (
          <LoadingBlock label="Memuat undangan" />
        ) : invites.data.length === 0 ? (
          <EmptyState title="Tidak ada undangan terbuka" />
        ) : (
          <ul className="space-y-2">
            {invites.data.map((i) => (
              <InviteRow key={i.id} invite={i} regions={regionList} onRevoked={invites.reload} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="s-staff">
        <SectionTitle
          id="s-staff"
          title="Akun staf"
          count={staff.data?.length}
          hint={`Lupa password? Buat link reset (berlaku ${RESET_VALID_HOURS} jam) dan kirim ke orangnya. Menonaktifkan akun langsung mengakhiri semua sesinya.`}
        />
        {staff.error ? (
          <ErrorState message={staff.error} onRetry={staff.reload} />
        ) : !staff.data ? (
          <LoadingBlock label="Memuat akun staf" />
        ) : (
          <ul className="space-y-3">
            {staff.data.map((u) => (
              <StaffRow key={u.id} user={u} me={me} regions={regionList} onSaved={staff.reload} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function InviteForm({ regions, onInvited }: { regions: Region[]; onInvited: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("moderator");
  const [scopes, setScopes] = useState<StaffScope[]>([]);
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const { busy, error, setError, run } = useAction();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (role === "petugas" && scopes.length === 0) return setError("Tambahkan minimal satu wilayah tugas untuk petugas.");
    setCreated(null);
    const result = await run("invite", () => createInvite({ email, role, scopes: role === "petugas" ? scopes : [] }));
    if (result) {
      setCreated(result.value);
      setEmail("");
      setScopes([]);
      onInvited();
    }
  }

  return (
    <section aria-labelledby="s-invite">
      <SectionTitle
        id="s-invite"
        title="Undang staf"
        hint={`Tidak ada email otomatis: salin link undangan lalu kirim sendiri. Link berlaku ${INVITE_VALID_HOURS} jam dan hanya bisa dipakai sekali.`}
      />
      <form onSubmit={submit} className="space-y-5 rounded-sign border border-line bg-surface p-4">
        <div>
          <label htmlFor="invite-email" className={labelClass}>
            Email
          </label>
          <input
            id="invite-email"
            type="email"
            required
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${inputClass} sm:w-96`}
          />
        </div>
        <fieldset>
          <legend className={labelClass}>Peran</legend>
          <div className="grid gap-2 md:grid-cols-3">
            {STAFF_ROLES.map((r) => (
              <label key={r} className="flex cursor-pointer items-start gap-3 rounded-sign border border-line p-3 has-checked:border-signal">
                <input type="radio" name="invite-role" value={r} checked={role === r} onChange={() => setRole(r)} className="mt-1.5 accent-signal" />
                <span>
                  <span className="font-display text-lg font-bold uppercase text-ivory">{ROLE_LABEL[r]}</span>
                  <span className="block text-sm text-muted">{ROLE_HINT[r]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {role === "petugas" && <ScopeEditor idPrefix="invite" value={scopes} onChange={setScopes} regions={regions} />}
        {error && <Notice>{error}</Notice>}
        <button type="submit" disabled={busy !== null} className={primaryButton}>
          {busy ? "Membuat link…" : "Buat link undangan"}
        </button>
      </form>
      {created && (
        <div className="mt-4">
          <CopyLink link={created.link} title={`Link undangan untuk ${created.invite.email} (${ROLE_LABEL[created.invite.role]})`} />
        </div>
      )}
    </section>
  );
}

function ScopeEditor({
  idPrefix,
  value,
  onChange,
  regions,
}: {
  idPrefix: string;
  value: StaffScope[];
  onChange: (scopes: StaffScope[]) => void;
  regions: Region[];
}) {
  const [region, setRegion] = useState("");
  const [authority, setAuthority] = useState<ScopeAuthority>("regency_city");
  const provinces = [...new Set(regions.map((r) => r.province_name))].sort((a, b) => a.localeCompare(b, "id"));
  const name = (id: string) => regions.find((r) => r.id === id)?.name ?? id;

  function add() {
    const scope: StaffScope = { region_id: region, road_authority: authority };
    if (region && !value.some((s) => scopeKey(s) === scopeKey(scope))) onChange([...value, scope]);
  }

  return (
    <fieldset className="space-y-3">
      <legend className={labelClass}>Wilayah tugas</legend>
      <p className="max-w-3xl text-sm text-muted">
        Daerah dan jenis jalan yang menjadi wewenang petugas. Laporan di daerah itu yang jenis jalannya &quot;Tidak tahu&quot; juga termasuk.
      </p>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((s) => (
            <li key={scopeKey(s)} className="inline-flex items-center gap-2 rounded-sign border border-line px-2 py-1 text-sm text-ivory">
              {name(s.region_id)} · {AUTHORITY_LABEL[s.road_authority]}
              <button type="button" onClick={() => onChange(value.filter((v) => scopeKey(v) !== scopeKey(s)))} className="px-1 text-muted hover:text-signal">
                <span aria-hidden="true">×</span>
                <span className="sr-only">
                  Hapus {name(s.region_id)}, {AUTHORITY_LABEL[s.road_authority]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <label htmlFor={`${idPrefix}-region`} className="sr-only">
          Daerah
        </label>
        <select id={`${idPrefix}-region`} value={region} onChange={(e) => setRegion(e.target.value)} className={selectClass}>
          <option value="">Pilih daerah…</option>
          {provinces.map((p) => (
            <optgroup key={p} label={p}>
              {regions
                .filter((r) => r.province_name === p)
                .sort((a, b) => a.name.localeCompare(b.name, "id"))
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <label htmlFor={`${idPrefix}-authority`} className="sr-only">
          Jenis jalan
        </label>
        <select id={`${idPrefix}-authority`} value={authority} onChange={(e) => setAuthority(e.target.value as ScopeAuthority)} className={selectClass}>
          {SCOPE_AUTHORITIES.map((a) => (
            <option key={a} value={a}>
              {AUTHORITY_LABEL[a]}
            </option>
          ))}
        </select>
        <button type="button" onClick={add} disabled={!region} className={tallButton}>
          Tambah wilayah
        </button>
      </div>
    </fieldset>
  );
}

function InviteRow({ invite, regions, onRevoked }: { invite: StaffInvite; regions: Region[]; onRevoked: () => void }) {
  const { busy, error, run } = useAction();

  async function revoke() {
    if (await run("revoke", () => revokeInvite(invite.id))) onRevoked();
  }

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-sign border border-line bg-surface p-3">
      <div className="min-w-0 space-y-1">
        <p className="font-semibold text-ivory">
          {invite.email} <span className="font-normal text-muted">· {ROLE_LABEL[invite.role]}</span>
        </p>
        <p className="text-sm text-muted">
          Dibuat {relativeDays(invite.created_at)}
          {invite.invited_by ? ` oleh ${invite.invited_by}` : ""} · berlaku sampai {formatDateTime(invite.expires_at)} WIB
        </p>
        {invite.scopes.length > 0 && <p className="text-sm text-muted">{scopeText(invite.scopes, regions)}</p>}
        {error && <Notice>{error}</Notice>}
      </div>
      <button type="button" onClick={revoke} disabled={busy !== null} className={smallButton}>
        {busy ? "Membatalkan…" : "Batalkan"}
      </button>
    </li>
  );
}

function StaffRow({ user, me, regions, onSaved }: { user: StaffUser; me: StaffUser; regions: Region[]; onSaved: () => void }) {
  const self = user.id === me.id;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<StaffRole>(user.role);
  const [scopes, setScopes] = useState<StaffScope[]>(user.scopes);
  const [active, setActive] = useState(user.is_active);
  const [saved, setSaved] = useState(false);
  const [link, setLink] = useState<StaffLink | null>(null);
  const { busy, error, setError, run } = useAction();
  const formId = `staff-${user.id}`;

  function startEditing() {
    setName(user.name);
    setRole(user.role);
    setScopes(user.scopes);
    setActive(user.is_active);
    setSaved(false);
    setError(null);
    setEditing(true);
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const changes: StaffUpdatePayload = {};
    if (name.trim() !== user.name) changes.name = name.trim();
    if (role !== user.role) changes.role = role;
    if (role === "petugas" && (role !== user.role || !sameScopes(scopes, user.scopes))) changes.scopes = scopes;
    if (active !== user.is_active) changes.is_active = active;
    if (Object.keys(changes).length === 0) return setEditing(false);
    if (role === "petugas" && scopes.length === 0) return setError("Petugas perlu minimal satu wilayah tugas.");
    if (await run("save", () => updateStaff(user.id, changes))) {
      setEditing(false);
      setSaved(true);
      setLink(null);
      onSaved();
    }
  }

  async function makeResetLink() {
    setLink(null);
    setSaved(false);
    const result = await run("reset", () => createResetLink(user.id));
    if (result) setLink(result.value);
  }

  return (
    <li className="space-y-3 rounded-sign border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="font-display text-xl font-bold uppercase text-ivory">
            {user.name}
            {self && <span className="ml-2 font-mono text-xs text-signal">Anda</span>}
          </p>
          <p className="text-sm text-muted">{user.email}</p>
          <p className="text-sm text-ivory">
            {ROLE_LABEL[user.role]} · {user.is_active ? "Aktif" : "Nonaktif"} ·{" "}
            {user.last_login_at ? `masuk terakhir ${relativeDays(user.last_login_at)}` : "belum pernah masuk"}
          </p>
          {user.scopes.length > 0 && <p className="text-sm text-muted">{scopeText(user.scopes, regions)}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={editing ? () => setEditing(false) : startEditing} aria-expanded={editing} aria-controls={formId} className={smallButton}>
            {editing ? "Batal" : "Ubah"}
          </button>
          <button
            type="button"
            onClick={makeResetLink}
            disabled={busy !== null || !user.is_active}
            title={user.is_active ? undefined : "Aktifkan akun ini dulu"}
            className={smallButton}
          >
            {busy === "reset" ? "Membuat…" : "Link reset password"}
          </button>
        </div>
      </div>

      {editing && (
        <form id={formId} onSubmit={save} className="space-y-4 border-t border-line pt-4">
          <div>
            <label htmlFor={`${formId}-name`} className={labelClass}>
              Nama
            </label>
            <input
              id={`${formId}-name`}
              required
              minLength={2}
              maxLength={MAX_NAME_LENGTH}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${inputClass} sm:w-96`}
            />
          </div>
          <div>
            <label htmlFor={`${formId}-role`} className={labelClass}>
              Peran
            </label>
            <select id={`${formId}-role`} value={role} disabled={self} onChange={(e) => setRole(e.target.value as StaffRole)} className={selectClass}>
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </div>
          {role === "petugas" && <ScopeEditor idPrefix={formId} value={scopes} onChange={setScopes} regions={regions} />}
          <label className="flex items-center gap-2 text-ivory">
            <input type="checkbox" checked={active} disabled={self} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-signal" />
            Akun aktif
          </label>
          {self && <p className="text-sm text-muted">Peran dan status akun Anda sendiri diubah oleh admin lain.</p>}
          {error && <Notice>{error}</Notice>}
          <button type="submit" disabled={busy !== null} className={smallPrimary}>
            {busy === "save" ? "Menyimpan…" : "Simpan"}
          </button>
        </form>
      )}

      {saved && !editing && <Notice tone="ok">Perubahan disimpan.</Notice>}
      {error && !editing && <Notice>{error}</Notice>}
      {link && <CopyLink link={link} title={`Link reset password untuk ${user.email}`} />}
    </li>
  );
}
