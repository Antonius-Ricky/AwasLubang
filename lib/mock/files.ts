/** Mock "upload": turn the (already compressed) photo into a data URL so it survives reloads. */
export function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader === "undefined") return Promise.resolve("/mock/pothole-1.svg");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
