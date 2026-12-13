"use client";

import { useId, useMemo, useRef, useState } from "react";
import type { Place, RouteEndpoint } from "@/lib/types";

type Option =
  | { kind: "geo"; label: string }
  | { kind: "pick"; label: string }
  | { kind: "place"; place: Place };

type Props = {
  label: string;
  marker: "A" | "B";
  value: RouteEndpoint | null;
  places: Place[];
  onChange: (v: RouteEndpoint | null) => void;
  /** Show "Lokasi saya" (geolocation) option. */
  withGeolocation?: boolean;
  onRequestGeolocation?: () => void;
  onRequestPick: () => void;
  busy?: string | null;
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * ARIA 1.2 combobox with a mock autocomplete over preset places (no geocoder
 * in this phase), plus "Lokasi saya" and "Pilih di peta" actions.
 */
export function PlaceInput({ label, marker, value, places, onChange, withGeolocation, onRequestGeolocation, onRequestPick, busy }: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState<string | null>(null); // null = show value label
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const text = query ?? value?.label ?? "";

  const options = useMemo<Option[]>(() => {
    const q = norm(query ?? "");
    const matched = places.filter((p) => !q || norm(`${p.name} ${p.city}`).includes(q)).map((p) => ({ kind: "place", place: p }) as const);
    return [
      ...(withGeolocation ? [{ kind: "geo", label: "Lokasi saya" } as const] : []),
      { kind: "pick", label: "Pilih titik di peta" } as const,
      ...matched,
    ];
  }, [places, query, withGeolocation]);

  function choose(o: Option) {
    setOpen(false);
    setQuery(null);
    if (o.kind === "geo") onRequestGeolocation?.();
    else if (o.kind === "pick") onRequestPick();
    else onChange({ lat: o.place.lat, lng: o.place.lng, label: o.place.name });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(options.length - 1, open ? a + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      const o = options[active];
      if (o) choose(o);
    } else if (e.key === "Escape") {
      setOpen(false);
      setQuery(null);
    }
  }

  const optionId = (i: number) => `${id}-opt-${i}`;
  let lastCity = "";

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 flex items-center gap-2 font-display text-lg font-bold uppercase text-ivory">
        <span aria-hidden="true" className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ivory font-mono text-xs text-asphalt">
          {marker}
        </span>
        {label}
      </label>
      <div className="flex">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? optionId(active) : undefined}
          autoComplete="off"
          value={busy ?? text}
          placeholder="Cari tempat di Jakarta, mis. Monas atau Blok M"
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          className="h-12 min-w-0 flex-1 rounded-l-sign border border-line bg-asphalt px-3 text-ivory placeholder:text-muted"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setQuery("");
              inputRef.current?.focus();
            }}
            className="h-12 rounded-r-sign border border-l-0 border-line px-3 text-muted hover:text-ivory"
          >
            <span className="sr-only">Hapus {label.toLowerCase()}</span>
            <span aria-hidden="true">✕</span>
          </button>
        )}
      </div>
      {open && (
        <ul id={listId} role="listbox" aria-label={label} className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-sign border border-line bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.6)]">
          {options.map((o, i) => {
            const header = o.kind === "place" && o.place.city !== lastCity ? o.place.city : null;
            if (o.kind === "place") lastCity = o.place.city;
            return (
              <li key={o.kind === "place" ? o.place.id : o.kind} role="presentation">
                {header && <p aria-hidden="true" className="px-3 pb-1 pt-2 font-mono text-[10px] uppercase tracking-widest text-muted">{header}</p>}
                <div
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                  onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${i === active ? "bg-line text-ivory" : "text-ivory"}`}
                >
                  {o.kind === "geo" && <span aria-hidden="true" className="text-signal">◎</span>}
                  {o.kind === "pick" && <span aria-hidden="true" className="text-signal">✛</span>}
                  {o.kind === "place" ? o.place.name : <span className="font-semibold">{o.label}</span>}
                </div>
              </li>
            );
          })}
          {options.every((o) => o.kind !== "place") && <li className="px-3 py-2 text-sm text-muted">Tidak ada tempat yang cocok. Coba pilih di peta.</li>}
        </ul>
      )}
    </div>
  );
}
