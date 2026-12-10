"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { resetPassword } from "@/lib/api/auth";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/domain/staff";
import { failureText, labelClass, linkToken, Notice, PasswordInput, primaryButton } from "./ui";

/** /masuk/reset#t=…: a new password from a link the admin made. Ends the account's other sessions. */
export function ResetPasswordForm() {
  const router = useRouter();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setToken(linkToken()), []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    const problem = passwordProblem(password) ?? (password !== confirm ? "Kedua password tidak sama." : null);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await resetPassword(token, password);
      router.replace("/dasbor");
    } catch (err) {
      setError(failureText(err));
      setBusy(false);
    }
  }

  if (token === null) {
    return (
      <div className="space-y-3">
        <Notice>Link reset ini tidak lengkap. Buka lagi link dari admin persis seperti yang dikirim.</Notice>
        <p className="text-sm text-muted">Kalau masih gagal, minta admin membuat link reset yang baru.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <label htmlFor="new-password" className={labelClass}>
          Password baru
        </label>
        <PasswordInput id="new-password" value={password} onChange={setPassword} autoComplete="new-password" describedBy="password-hint" />
        <p id="password-hint" className="mt-1 text-sm text-muted">
          Minimal {MIN_PASSWORD_LENGTH} karakter. Setelah disimpan, sesi di perangkat lain berakhir.
        </p>
      </div>
      <div>
        <label htmlFor="confirm-password" className={labelClass}>
          Ulangi password
        </label>
        <PasswordInput id="confirm-password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      </div>
      {error && <Notice>{error}</Notice>}
      <button type="submit" disabled={busy || token === undefined} className={primaryButton}>
        {busy ? "Menyimpan…" : "Simpan dan masuk"}
      </button>
    </form>
  );
}
