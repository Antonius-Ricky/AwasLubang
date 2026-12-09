import { notFound, respond } from "@/lib/server/http";
import { isSlug } from "@/lib/server/params";
import { regionStats } from "@/lib/server/stats";

/**
 * GET /api/stats/regions/:id
 * (Not /regions/:id/stats as first planned: Next.js cannot have [id] next to
 * [provinceId] in the same folder.)
 */
export function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await params;
    if (!isSlug(id)) throw notFound("Daerah tidak ditemukan.");
    return regionStats(id);
  });
}
