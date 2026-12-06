"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Place, RouteEndpoint, RouteResult, VehicleMode } from "@/lib/types";
import { checkRoute, getPlaces, ROUTE_BUFFER_M } from "@/lib/api/route";
import { buildRouteShareText, formatDistance } from "@/lib/domain/routeText";
import { getCurrentPosition } from "@/lib/geo";
import { copyText } from "@/lib/share";
import { SITE_URL } from "@/lib/config";
import { VEHICLE_LABEL } from "@/lib/labels";
import { useAsync } from "@/lib/hooks/useAsync";
import { LazyRouteMap } from "@/components/map/LazyRouteMap";
import { ErrorState, LoadingBlock, Skeleton } from "@/components/ui/States";
import { PlaceInput } from "./PlaceInput";
import { HazardList, RouteCompare } from "./RouteResults";
import { WarningMode } from "./WarningMode";

const VEHICLES: { id: VehicleMode; note: string }[] = [
  { id: "motor", note: "Lubang dihitung lebih berbahaya" },
  { id: "mobil", note: "Bobot standar" },
  { id: "sepeda", note: "Paling rawan terhadap lubang" },
];

const isNightHour = (d = new Date()) => d.getHours() >= 18 || d.getHours() < 5;

/* URL format: ?dari=monas&ke=blok-m (preset id) or ?dari=-6.2,106.8 ; &kendaraan=motor&malam=1 */
function encodeEndpoint(e: RouteEndpoint, places: Place[]): string {
  const p = places.find((x) => Math.abs(x.lat - e.lat) < 1e-6 && Math.abs(x.lng - e.lng) < 1e-6);
  return p ? p.id : `${e.lat.toFixed(5)},${e.lng.toFixed(5)}`;
}
function decodeEndpoint(v: string | null, places: Place[]): RouteEndpoint | null {
  if (!v) return null;
  const p = places.find((x) => x.id === v);
  if (p) return { lat: p.lat, lng: p.lng, label: p.name };
  const [lat, lng] = v.split(",").map(Number);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat: lat!, lng: lng!, label: `Titik ${lat!.toFixed(4)}, ${lng!.toFixed(4)}` } : null;
}

export function RouteChecker() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const places = useAsync(getPlaces, []);

  const [origin, setOrigin] = useState<RouteEndpoint | null>(null);
  const [destination, setDestination] = useState<RouteEndpoint | null>(null);
  const [vehicle, setVehicle] = useState<VehicleMode>("motor");
  const [night, setNight] = useState(false);
  const [nightTouched, setNightTouched] = useState(false);
  const [suggestNight, setSuggestNight] = useState(false);
  const [pickMode, setPickMode] = useState<"origin" | "destination" | null>(null);
  const [geoBusy, setGeoBusy] = useState<string | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  const [result, setResult] = useState<RouteResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null);
  const [focusHazard, setFocusHazard] = useState<string | null>(null);
  const [shareMsg, setShareMsg] = useState("");
  const [simPoint, setSimPoint] = useState<{ lat: number; lng: number } | null>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const hydrated = useRef(false);

  // Hydrate from URL once places are known.
  useEffect(() => {
    if (hydrated.current || !places.data) return;
    hydrated.current = true;
    const o = decodeEndpoint(params.get("dari"), places.data);
    const d = decodeEndpoint(params.get("ke"), places.data);
    const v = params.get("kendaraan") as VehicleMode | null;
    if (v && VEHICLES.some((x) => x.id === v)) setVehicle(v);
    if (params.get("malam") === "1") {
      setNight(true);
      setNightTouched(true);
    }
    if (o) setOrigin(o);
    if (d) setDestination(d);
    if (o && d) void run(o, d, v && VEHICLES.some((x) => x.id === v) ? v : "motor", params.get("malam") === "1");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places.data]);

  // Suggest night mode after 18:00 (never switch it on silently).
  useEffect(() => {
    if (!nightTouched && isNightHour()) setSuggestNight(true);
  }, [nightTouched]);

  const syncUrl = useCallback(
    (o: RouteEndpoint, d: RouteEndpoint, v: VehicleMode, n: boolean) => {
      if (!places.data) return;
      const q = new URLSearchParams({ dari: encodeEndpoint(o, places.data), ke: encodeEndpoint(d, places.data), kendaraan: v });
      if (n) q.set("malam", "1");
      router.replace(`${pathname}?${q.toString()}`, { scroll: false });
    },
    [places.data, pathname, router],
  );

  async function run(o = origin, d = destination, v = vehicle, n = night) {
    if (!o || !d) return;
    setLoading(true);
    setError(null);
    setFocusHazard(null);
    try {
      const res = await checkRoute(o, d, { vehicle: v, night: n });
      setResult(res);
      setSelectedRoute((prev) => (prev && res.alternatives.some((a) => a.id === prev) && result ? prev : res.alternatives.find((a) => a.is_smoothest)!.id));
      syncUrl(o, d, v, n);
      window.setTimeout(() => resultsRef.current?.focus(), 50);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengecek rute.");
    } finally {
      setLoading(false);
    }
  }

  // Re-score when vehicle / night mode changes on an existing result.
  const firstOpts = useRef(true);
  useEffect(() => {
    if (firstOpts.current) {
      firstOpts.current = false;
      return;
    }
    if (result) void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle, night]);

  async function useMyLocation() {
    setGeoBusy("Mencari lokasimu…");
    setGeoError(null);
    try {
      const p = await getCurrentPosition();
      setOrigin({ lat: p.lat, lng: p.lng, label: "Lokasi saya" });
      setResult(null);
    } catch (e) {
      setGeoError(e instanceof Error ? e.message : "Lokasi tidak bisa didapat.");
    } finally {
      setGeoBusy(null);
    }
  }

  function onPick(p: { lat: number; lng: number }) {
    const ep = { ...p, label: `Titik ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` };
    if (pickMode === "origin") setOrigin(ep);
    else setDestination(ep);
    setPickMode(null);
    setResult(null);
  }

  function swap() {
    setOrigin(destination);
    setDestination(origin);
    setResult(null);
  }

  const selected = result?.alternatives.find((a) => a.id === selectedRoute) ?? null;
  const smoothest = result?.alternatives.find((a) => a.is_smoothest);
  const darkHazards = useMemo(() => (selected ? selected.hazards.filter((h) => !h.report.is_lit) : []), [selected]);
  const fallbackCenter: [number, number] = origin ? [origin.lng, origin.lat] : [106.83, -6.2];

  async function share() {
    if (!result) return;
    const url = `${SITE_URL}${pathname}?${params.toString()}`;
    const text = buildRouteShareText(result, url);
    setShareMsg((await copyText(text)) ? "Ringkasan rute disalin. Tempel di WhatsApp." : "Gagal menyalin.");
    window.setTimeout(() => setShareMsg(""), 4000);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      {/* ---------- Form ---------- */}
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        {places.error && <ErrorState message={places.error} onRetry={places.reload} />}
        <PlaceInput
          label="Asal"
          marker="A"
          value={origin}
          places={places.data ?? []}
          onChange={(v) => {
            setOrigin(v);
            setResult(null);
          }}
          withGeolocation
          onRequestGeolocation={useMyLocation}
          onRequestPick={() => setPickMode("origin")}
          busy={geoBusy}
        />
        <div className="flex justify-end">
          <button type="button" onClick={swap} className="-my-3 text-sm text-muted underline underline-offset-4 hover:text-ivory">
            ⇅ Tukar asal dan tujuan
          </button>
        </div>
        <PlaceInput
          label="Tujuan"
          marker="B"
          value={destination}
          places={places.data ?? []}
          onChange={(v) => {
            setDestination(v);
            setResult(null);
          }}
          onRequestPick={() => setPickMode("destination")}
        />
        {geoError && <p className="text-sm text-ivory" role="alert">{geoError}</p>}

        <fieldset>
          <legend className="mb-2 font-display text-lg font-bold uppercase text-ivory">Kendaraan</legend>
          <div className="grid grid-cols-3 gap-2">
            {VEHICLES.map((v) => (
              <label key={v.id} className="cursor-pointer">
                <input type="radio" name="vehicle" checked={vehicle === v.id} onChange={() => setVehicle(v.id)} className="peer sr-only" />
                <span className="flex h-12 items-center justify-center rounded-sign border-2 border-line font-display text-lg font-bold uppercase text-ivory peer-checked:border-signal peer-checked:bg-signal peer-checked:text-asphalt peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-signal">
                  {VEHICLE_LABEL[v.id]}
                </span>
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">{VEHICLES.find((v) => v.id === vehicle)?.note}.</p>
        </fieldset>

        <div className="flex items-center justify-between gap-3 rounded-sign border border-line bg-surface p-3">
          <span id="night-label">
            <span className="block font-display text-lg font-bold uppercase text-ivory">Mode malam</span>
            <span className="block text-xs text-muted">Lubang di ruas gelap diberi bobot lebih.</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={night}
            aria-labelledby="night-label"
            onClick={() => {
              setNight((n) => !n);
              setNightTouched(true);
              setSuggestNight(false);
            }}
            className={`relative h-8 w-14 shrink-0 rounded-sign border-2 ${night ? "border-signal bg-signal" : "border-line bg-asphalt"}`}
          >
            <span aria-hidden="true" className={`absolute top-0.5 h-6 w-6 rounded-sign transition-[left] ${night ? "left-[1.6rem] bg-asphalt" : "left-0.5 bg-muted"}`} />
          </button>
        </div>
        {suggestNight && !night && (
          <div role="status" className="flex items-center justify-between gap-3 rounded-sign border border-dashed border-signal p-3 text-sm text-ivory">
            Sudah lewat jam 18.00. Aktifkan mode malam?
            <button
              type="button"
              onClick={() => {
                setNight(true);
                setNightTouched(true);
                setSuggestNight(false);
              }}
              className="shrink-0 rounded-sign bg-signal px-3 py-1 font-display font-bold uppercase text-asphalt"
            >
              Aktifkan
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={!origin || !destination || loading}
          aria-busy={loading}
          className="h-13 w-full rounded-sign bg-signal font-display text-xl font-bold uppercase text-asphalt hover:bg-ivory disabled:cursor-not-allowed disabled:opacity-40"
        >
          {loading ? "Mengecek rute…" : "Cek rute"}
        </button>
        {!origin || !destination ? <p className="text-center text-xs text-muted">Isi asal dan tujuan dulu. Bisa pilih tempat atau klik peta.</p> : null}
      </form>

      {/* ---------- Map + results ---------- */}
      <div className="min-w-0 space-y-5">
        <div className="relative h-[52vh] min-h-80 overflow-hidden rounded-sign border border-line lg:h-[60vh]">
          <LazyRouteMap
            result={result}
            selectedRouteId={selectedRoute}
            onSelectRoute={setSelectedRoute}
            focusHazardId={focusHazard}
            onSelectHazard={setFocusHazard}
            origin={origin}
            destination={destination}
            pickMode={pickMode}
            onPick={onPick}
            night={night}
            fallbackCenter={fallbackCenter}
            simPoint={simPoint}
          />
          {pickMode && (
            <button type="button" onClick={() => setPickMode(null)} className="absolute bottom-3 left-3 rounded-sign border border-line bg-asphalt px-3 py-2 font-display text-sm font-bold uppercase text-ivory">
              Batal memilih
            </button>
          )}
        </div>

        <div aria-live="polite" className="sr-only">
          {loading ? "Mengecek rute." : result && smoothest ? `${result.alternatives.length} rute ditemukan. Paling mulus: ${smoothest.name}, skor ${smoothest.score} dari 100, ${smoothest.label}.` : ""}
        </div>

        {loading && !result && (
          <LoadingBlock label="Mengecek rute">
            <div className="grid gap-3 md:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-56" />
              ))}
            </div>
          </LoadingBlock>
        )}
        {error && <ErrorState message={error} onRetry={() => void run()} />}

        {result && selected && (
          <section aria-labelledby="hasil-title" className={`space-y-5 ${loading ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 ref={resultsRef} tabIndex={-1} id="hasil-title" className="text-3xl text-ivory outline-none">
                {result.origin.label} → {result.destination.label}
              </h2>
              <div className="flex gap-2">
                <button type="button" onClick={share} className="inline-flex h-10 items-center gap-2 rounded-sign border-2 border-ivory px-3 font-display font-bold uppercase text-ivory hover:border-signal hover:text-signal">
                  Bagikan rute
                </button>
              </div>
            </div>
            <p aria-live="polite" className="-mt-3 min-h-5 text-sm text-signal">
              {shareMsg}
            </p>

            {night && (
              <div role="alert" className="relative overflow-hidden rounded-sign bg-signal p-4 pl-7 text-asphalt">
                <span aria-hidden="true" className="hazard-stripe absolute inset-y-0 left-0 w-3 border-r-2 border-asphalt" />
                <p className="font-display text-2xl font-extrabold uppercase">Mode malam: lubang lebih sulit terlihat</p>
                <p className="mt-1">
                  Rute terpilih melewati <strong className="font-mono">{darkHazards.length}</strong> titik rusak di ruas tanpa lampu dan{" "}
                  <strong className="font-mono">{selected.counts.high}</strong> titik bahaya tinggi. Kurangi kecepatan, nyalakan lampu jauh saat aman, dan jaga jarak.
                </p>
              </div>
            )}

            <RouteCompare alternatives={result.alternatives} selectedId={selected.id} onSelect={setSelectedRoute} />

            <div>
              <h3 className="text-2xl text-ivory">
                Titik rusak di {selected.name.toLowerCase()} <span className="font-mono text-signal">({selected.hazards.length})</span>
              </h3>
              <p className="mb-3 mt-1 text-sm text-muted">
                Urut dari titik awal. Hanya laporan yang belum diperbaiki, dalam {ROUTE_BUFFER_M} m dari rute. Total {formatDistance(selected.distance_m)}.
              </p>
              <HazardList hazards={selected.hazards} night={night} focusedId={focusHazard} onFocus={setFocusHazard} />
            </div>

            <WarningMode route={selected} night={night} onPosition={setSimPoint} />

            <p className="text-sm text-muted">
              Skor {selected.score}/100 dihitung dari kepadatan titik rusak, tingkat bahaya, jenis kendaraan
              {night ? ", mode malam" : ""}, dan jumlah dukungan warga.{" "}
              <Link href="/metodologi#skor-rute" className="text-signal underline underline-offset-4">
                Cara menghitung skor
              </Link>
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
