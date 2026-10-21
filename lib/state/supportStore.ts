"use client";

import { create } from "zustand";

/**
 * Client-side cache of support ("Saya juga kena") state, keyed by report id.
 * Every <SupportButton /> for the same report reads from here, so the map
 * panel, lists and detail page stay in sync after a toggle.
 */
type Entry = { count: number; active: boolean };

type SupportState = {
  entries: Record<string, Entry>;
  set: (id: string, entry: Entry) => void;
};

export const useSupportStore = create<SupportState>((set) => ({
  entries: {},
  set: (id, entry) => set((s) => ({ entries: { ...s.entries, [id]: entry } })),
}));
