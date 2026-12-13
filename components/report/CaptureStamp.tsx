/**
 * The time-and-place stamp of a photo taken with the in-app camera
 * (lib/domain/captureProof.ts). Shown over the photo, never burnt into it,
 * so the classifier and the stored photo stay clean.
 */

const stampTime = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Jakarta" });

/** Always WIB, labelled: the page is rendered on the server too, and a stamp from Bali or Papua stays unambiguous. */
const wib = (time: number | Date) => `${stampTime.format(time)} WIB`;

/** "13 Des 2026, 14.02.11 WIB · -6.908081, 107.610510 · ±8 m" (in the camera and right after taking the photo). */
export function formatStamp(time: number, lat: number, lng: number, accuracy: number) {
  return `${wib(time)} · ${lat.toFixed(6)}, ${lng.toFixed(6)} · ±${Math.round(accuracy)} m`;
}

/** "Difoto di lokasi · 13 Des 2026, 14.02.11 WIB · GPS ±8 m" (on a published report: the capture point itself stays private). */
export function formatReportStamp(capturedAt: string, accuracyM?: number) {
  const gps = accuracyM === undefined ? "" : ` · GPS ±${accuracyM} m`;
  return `Difoto di lokasi · ${wib(new Date(capturedAt))}${gps}`;
}

/** The stamp as a strip along the bottom of a photo or the viewfinder. The parent must be `relative`. */
/** The clock alone, while the camera waits for GPS. */
export const formatStampTime = (time: number) => wib(time);

export function CaptureStamp({ children }: { children: string }) {
  return (
    <p className="pointer-events-none absolute inset-x-0 bottom-0 bg-asphalt/80 px-2 py-1 font-mono text-[11px] leading-tight text-signal sm:text-xs">
      {children}
    </p>
  );
}
