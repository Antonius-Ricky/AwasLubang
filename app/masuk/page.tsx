import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/staff/LoginForm";
import { StaffShell } from "@/components/staff/StaffShell";
import { StaffUnavailable } from "@/components/staff/StaffUnavailable";
import { USE_MOCK } from "@/lib/config";
import { dashboardPath, STAFF_SESSION_COOKIE } from "@/lib/domain/staff";
import { sessionFromToken } from "@/lib/server/sessions";

export const metadata: Metadata = {
  title: "Masuk staf",
  description: "Halaman masuk untuk moderator dan petugas dinas AwasLubang.",
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function MasukPage({ searchParams }: Props) {
  const next = dashboardPath((await searchParams).next);
  if (!USE_MOCK && (await sessionFromToken((await cookies()).get(STAFF_SESSION_COOKIE)?.value))) redirect(next);
  return (
    <StaffShell
      eyebrow="Khusus staf"
      title="Masuk staf"
      lead="Untuk moderator dan petugas dinas. Warga tidak perlu login untuk melapor atau mengonfirmasi perbaikan."
    >
      {USE_MOCK ? <StaffUnavailable /> : <LoginForm next={next} />}
    </StaffShell>
  );
}
