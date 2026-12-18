"use client";

import { useEffect, useRef, useState } from "react";
import type { Report } from "@/lib/types";
import { submitReport } from "@/lib/api/submit";
import { PhotoStep, type AcceptedPhoto } from "./PhotoStep";
import { LocationStep, type PlacedPin } from "./LocationStep";
import { DetailsStep, EMPTY_DETAILS, type ReportDetails, type Tri } from "./DetailsStep";
import { SuccessScreen } from "./SuccessScreen";

type Step = 1 | 2 | 3;

const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: "Foto" },
  { n: 2, label: "Lokasi" },
  { n: 3, label: "Detail" },
];

const triToBool = (t: Tri, unknownAs: boolean) => (t === "unknown" ? unknownAs : t === "yes");

/** /lapor: 3 steps, no login. Photo -> location (+ duplicate check) -> optional details. */
export function ReportFlow() {
  const [step, setStep] = useState<Step>(1);
  const [photo, setPhoto] = useState<AcceptedPhoto | null>(null);
  const [pin, setPin] = useState<PlacedPin | null>(null);
  const [details, setDetails] = useState<ReportDetails>(EMPTY_DETAILS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Report | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  // Move focus to the step heading on step change (not on first load).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  async function submit() {
    if (!photo || !pin) return;
    setSubmitting(true);
    setError(null);
    try {
      const report = await submitReport({
        photo: photo.file,
        photoName: photo.file.name,
        classification: photo.classification,
        capture: photo.capture,
        lat: pin.position.lat,
        lng: pin.position.lng,
        duration_estimate: details.duration || null,
        causes_accidents: triToBool(details.accidents, false),
        // Unknown lighting is treated as lit: never inflate danger on a guess.
        is_lit: !triToBool(details.unlit, false),
        road_authority: details.authority,
        lane_position: details.lane || undefined,
        description: details.description,
        not_duplicate: pin.notDuplicate,
      });
      setDone(report);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengirim laporan. Data yang kamu isi masih tersimpan, coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    setStep(1);
    setPhoto(null);
    setPin(null);
    setDetails(EMPTY_DETAILS);
    setDone(null);
    setError(null);
  }

  if (done) return <SuccessScreen report={done} onAnother={reset} />;

  const current = STEPS.find((s) => s.n === step)!;

  return (
    <div className="space-y-6">
      <nav aria-label="Langkah laporan">
        <ol className="grid grid-cols-3 gap-1">
          {STEPS.map((s) => {
            const state = s.n < step ? "done" : s.n === step ? "current" : "todo";
            return (
              <li key={s.n} aria-current={state === "current" ? "step" : undefined}>
                <div className={`h-1.5 rounded-sign ${state === "todo" ? "bg-line" : "bg-signal"}`} />
                <p className={`mt-2 font-display text-sm font-bold uppercase ${state === "todo" ? "text-muted" : "text-ivory"}`}>
                  <span className="font-mono">{s.n}</span> {s.label}
                  {state === "done" && <span className="sr-only"> (selesai)</span>}
                </p>
              </li>
            );
          })}
        </ol>
      </nav>

      <h2 ref={headingRef} tabIndex={-1} className="text-3xl text-ivory outline-none">
        Langkah {step} dari 3: {current.label}
      </h2>

      {step === 1 && (
        <PhotoStep
          accepted={photo}
          onAccepted={(p) => {
            setPhoto(p);
            setPin(null); // a new photo has a new capture point
          }}
          onNext={() => setStep(2)}
        />
      )}
      {step === 2 && photo && (
        <LocationStep
          value={pin}
          onChange={setPin}
          capture={photo.capture}
          damageType={photo.classification.detections[0]?.type ?? "pothole"}
          onBack={() => setStep(1)}
          onNext={() => setStep(3)}
        />
      )}
      {step === 3 && (
        <DetailsStep value={details} onChange={setDetails} onBack={() => setStep(2)} onSubmit={submit} submitting={submitting} error={error} />
      )}
    </div>
  );
}
