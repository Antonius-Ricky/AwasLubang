import { errorResponse } from "@/lib/server/http";
import { readLocalPhoto } from "@/lib/server/storage";

/**
 * GET /api/photos/:name: a photo stored on this machine (development only; see
 * lib/server/storage.ts). Names are random, so a photo is reached only through
 * its report. On Vercel this always answers 404.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const photo = await readLocalPhoto(name);
  if (!photo) return errorResponse(404, "not_found", "Foto tidak ditemukan.");
  return new Response(new Uint8Array(photo), {
    headers: {
      "Content-Type": "image/jpeg",
      // A stored photo never changes (new photo, new name).
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
