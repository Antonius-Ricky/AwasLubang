"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import type { StaffUser } from "@/lib/types";
import { logout } from "@/lib/api/auth";
import { canManageStaff, canModerate, isPetugas } from "@/lib/domain/staff";
import { ROLE_LABEL } from "@/lib/labels";
import { AccountPanel } from "./AccountPanel";
import { AuditPanel } from "./AuditPanel";
import { MyReportsPanel } from "./MyReportsPanel";
import { ReviewQueuePanel } from "./ReviewQueuePanel";
import { StaffPanel } from "./StaffPanel";
import { smallButton } from "./ui";

type TabId = "antrean" | "wilayah" | "staf" | "audit" | "akun";

const TAB_LABEL: Record<TabId, string> = {
  antrean: "Antrean review",
  wilayah: "Wilayah saya",
  staf: "Staf",
  audit: "Log audit",
  akun: "Akun",
};

/** The tabs a role gets. The server checks every request again; this only hides what would be refused. */
function tabsFor(me: StaffUser): TabId[] {
  const tabs: TabId[] = [];
  if (canModerate(me)) tabs.push("antrean");
  if (isPetugas(me)) tabs.push("wilayah");
  if (canManageStaff(me)) tabs.push("staf", "audit");
  tabs.push("akun");
  return tabs;
}

/** /dasbor: the staff dashboard. The page has already checked the session on the server. */
export function Dashboard({ me: initial }: { me: StaffUser }) {
  const [me, setMe] = useState(initial);
  const tabs = tabsFor(me);
  const [tab, setTab] = useState<TabId>(tabs[0] ?? "akun");

  // Open the tab named in the address (#staf), so a reload stays on it, and
  // follow the address when only its hash changes (a link to /dasbor#akun).
  useEffect(() => {
    const open = () => {
      const named = window.location.hash.slice(1);
      if ((tabsFor(initial) as string[]).includes(named)) setTab(named as TabId);
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [initial]);

  function choose(id: TabId, focus = false) {
    setTab(id);
    window.history.replaceState(null, "", `#${id}`);
    if (focus) document.getElementById(`tab-${id}`)?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = tabs.indexOf(tab);
    const target =
      e.key === "ArrowRight"
        ? tabs[(i + 1) % tabs.length]
        : e.key === "ArrowLeft"
          ? tabs[(i - 1 + tabs.length) % tabs.length]
          : e.key === "Home"
            ? tabs[0]
            : e.key === "End"
              ? tabs[tabs.length - 1]
              : null;
    if (target) {
      e.preventDefault();
      choose(target, true);
    }
  }

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign("/masuk");
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs uppercase tracking-[0.25em] text-signal">Dasbor staf · {ROLE_LABEL[me.role]}</p>
          <h1 className="mt-3 break-words text-5xl text-ivory sm:text-6xl">{me.name}</h1>
          <p className="mt-2 text-muted">{me.email}</p>
        </div>
        <button type="button" onClick={signOut} className={smallButton}>
          Keluar
        </button>
      </div>

      <div role="tablist" aria-label="Bagian dasbor" onKeyDown={onKeyDown} className="mt-8 flex flex-wrap gap-1 border-b border-line">
        {tabs.map((id) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => choose(id)}
            className={`-mb-px border-b-4 px-4 py-2.5 font-display text-lg font-bold uppercase ${
              tab === id ? "border-signal text-ivory" : "border-transparent text-muted hover:text-ivory"
            }`}
          >
            {TAB_LABEL[id]}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-8">
        {tab === "antrean" && <ReviewQueuePanel />}
        {tab === "wilayah" && <MyReportsPanel me={me} />}
        {tab === "staf" && <StaffPanel me={me} />}
        {tab === "audit" && <AuditPanel />}
        {tab === "akun" && <AccountPanel me={me} onChanged={setMe} />}
      </div>
    </div>
  );
}
