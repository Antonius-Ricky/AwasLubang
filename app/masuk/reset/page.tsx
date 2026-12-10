import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/staff/ResetPasswordForm";
import { StaffShell } from "@/components/staff/StaffShell";
import { StaffUnavailable } from "@/components/staff/StaffUnavailable";
import { USE_MOCK } from "@/lib/config";

export const metadata: Metadata = {
  title: "Reset password staf",
  robots: { index: false, follow: false },
};

/** Opened from a reset link an admin made: /masuk/reset#t=<secret>. */
export default function ResetPage() {
  return (
    <StaffShell eyebrow="Reset password" title="Password baru" lead="Link ini dibuat admin untuk akun Anda dan hanya bisa dipakai sekali.">
      {USE_MOCK ? <StaffUnavailable /> : <ResetPasswordForm />}
    </StaffShell>
  );
}
