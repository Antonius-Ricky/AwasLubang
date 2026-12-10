"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import type { StaffInviteInfo } from "@/lib/types";
import { acceptInvite, getInviteInfo } from "@/lib/api/auth";
import { MAX_NAME_LENGTH, MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/domain/staff";
import { ROLE_LABEL } from "@/lib/labels";
import { formatDateTime } from "@/lib/utils/days";
import { LoadingBlock } from "@/components/ui/States";
import { failureText, inputClass, labelClass, linkToken, Notice, PasswordInput, primaryButton } from "./ui";

/** /masuk/undangan#t=…: the invited person picks a name and a password, and is logged in. */
export function AcceptInviteForm() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [info, setInfo] = useState<StaffInviteInfo | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = linkToken();
    if (!t) {
      setLinkError("Link undangan ini tidak lengkap. Buka lagi link dari admin persis seperti yang dikirim.");
      return;
    }
    setToken(t);
    let alive = true;
    getInviteInfo(t)
      .then((i) => alive && setInfo(i))
      .catch((e: unknown) => alive && setLinkError(failureText(e)));
    return () => {
      alive = false;
    };
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || !info) return;
    const problem = passwordProblem(password, { email: info.email, name }) ?? (password !== confirm ? "Kedua password tidak sama." : null);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await acceptInvite(token, name.trim(), password);
      router.replace("/dasbor");
    } catch (err) {
      setError(failureText(err));
      setBusy(false);
    }
  }

  if (linkError) {
    return (
      <div className="space-y-3">
        <Notice>{linkError}</Notice>
        <p className="text-sm text-muted">Minta admin membuat undangan baru. Undangan lama otomatis batal.</p>
      </div>
    );
  }
  if (!info) return <LoadingBlock label="Memeriksa undangan" />;

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="rounded-sign border border-line bg-surface p-4">
        <p className="text-ivory">
          Undangan untuk <strong>{info.email}</strong> sebagai <strong>{ROLE_LABEL[info.role]}</strong>.
        </p>
        <p className="mt-1 text-sm text-muted">Berlaku sampai {formatDateTime(info.expires_at)} WIB, sekali pakai.</p>
      </div>
      {/* Lets password managers save the new password under the right email. */}
      <input type="email" name="username" autoComplete="username" value={info.email} readOnly hidden />
      <div>
        <label htmlFor="name" className={labelClass}>
          Nama
        </label>
        <input
          id="name"
          required
          minLength={2}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-describedby="name-hint"
          className={inputClass}
        />
        <p id="name-hint" className="mt-1 text-sm text-muted">
          Terlihat oleh staf lain dan di log audit, tidak oleh publik.
        </p>
      </div>
      <div>
        <label htmlFor="new-password" className={labelClass}>
          Password
        </label>
        <PasswordInput id="new-password" value={password} onChange={setPassword} autoComplete="new-password" describedBy="password-hint" />
        <p id="password-hint" className="mt-1 text-sm text-muted">
          Minimal {MIN_PASSWORD_LENGTH} karakter. Kalimat pendek yang mudah Anda ingat lebih kuat daripada kata acak yang pendek.
        </p>
      </div>
      <div>
        <label htmlFor="confirm-password" className={labelClass}>
          Ulangi password
        </label>
        <PasswordInput id="confirm-password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      </div>
      {error && <Notice>{error}</Notice>}
      <button type="submit" disabled={busy} className={primaryButton}>
        {busy ? "Membuat akun…" : "Buat akun dan masuk"}
      </button>
    </form>
  );
}
