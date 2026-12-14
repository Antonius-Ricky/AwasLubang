import type { Metadata } from "next";
import { AcceptInviteForm } from "@/components/staff/AcceptInviteForm";
import { StaffShell } from "@/components/staff/StaffShell";
import { StaffUnavailable } from "@/components/staff/StaffUnavailable";
import { USE_MOCK } from "@/lib/config";

export const metadata: Metadata = {
  title: "Undangan staf",
  robots: { index: false, follow: false },
};

/** Opened from an invitation link: /masuk/undangan#t=<secret>. The secret stays in the fragment, out of server logs. */
export default function UndanganPage() {
  return (
    <StaffShell eyebrow="Undangan" title="Gabung sebagai staf" lead="Buat akun dengan nama dan password Anda. Link undangan hanya bisa dipakai sekali.">
      {USE_MOCK ? <StaffUnavailable /> : <AcceptInviteForm />}
    </StaffShell>
  );
}
