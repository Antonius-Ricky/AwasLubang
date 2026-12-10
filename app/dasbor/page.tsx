import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Dashboard } from "@/components/staff/Dashboard";
import { USE_MOCK } from "@/lib/config";
import { STAFF_SESSION_COOKIE } from "@/lib/domain/staff";
import { sessionFromToken } from "@/lib/server/sessions";

export const metadata: Metadata = {
  title: "Dasbor staf",
  robots: { index: false, follow: false },
};

/**
 * proxy.ts already sends browsers without a session cookie to /masuk. This
 * checks the session itself (expired, ended, deactivated account).
 */
export default async function DasborPage() {
  if (USE_MOCK) redirect("/masuk");
  const session = await sessionFromToken((await cookies()).get(STAFF_SESSION_COOKIE)?.value);
  if (!session) redirect("/masuk?next=/dasbor");
  return <Dashboard me={session.user} />;
}
