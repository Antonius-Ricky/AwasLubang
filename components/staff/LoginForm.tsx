"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { login } from "@/lib/api/auth";
import { failureText, inputClass, labelClass, Notice, PasswordInput, primaryButton } from "./ui";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      router.replace(next);
    } catch (err) {
      setError(failureText(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <label htmlFor="email" className={labelClass}>
          Email
        </label>
        <input id="email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
      </div>
      <div>
        <label htmlFor="password" className={labelClass}>
          Password
        </label>
        <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
      </div>
      {error && <Notice>{error}</Notice>}
      <button type="submit" disabled={busy} className={primaryButton}>
        {busy ? "Memeriksa…" : "Masuk"}
      </button>
      <div className="space-y-1 text-sm text-muted">
        <p>Lupa password? Minta admin membuat link reset password untuk Anda.</p>
        <p>Akun staf hanya dibuat lewat undangan admin.</p>
      </div>
    </form>
  );
}
