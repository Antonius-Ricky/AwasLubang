"use client";

import dynamic from "next/dynamic";
import type { PinPickerProps } from "./PinPickerMap";

const PinPickerMap = dynamic(() => import("./PinPickerMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-asphalt" role="status">
      <span className="font-mono text-xs uppercase tracking-wider text-muted">Memuat peta…</span>
    </div>
  ),
});

export function LazyPinPicker(props: PinPickerProps) {
  return <PinPickerMap {...props} />;
}
export type { PinPickerProps, PinPickerHandle, LatLng } from "./PinPickerMap";
