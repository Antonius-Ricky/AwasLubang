import { distance, point } from "@turf/turf";

export type LatLng = { lat: number; lng: number };

/** Great-circle distance in metres (Turf). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  return distance(point([a.lng, a.lat]), point([b.lng, b.lat]), { units: "meters" });
}

/** Promise wrapper around the Geolocation API with Indonesian error messages. */
export function getCurrentPosition(): Promise<LatLng & { accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Browser ini tidak mendukung lokasi."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      (err) =>
        reject(
          new Error(
            err.code === err.PERMISSION_DENIED
              ? "Izin lokasi ditolak. Aktifkan izin lokasi untuk browser ini lalu coba lagi."
              : err.code === err.TIMEOUT
                ? "Lokasi terlalu lama didapat. Coba lagi di tempat terbuka."
                : "Lokasi tidak bisa didapat. Coba lagi.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  });
}
