import { notFound, respond } from "@/lib/server/http";
import { isSlug } from "@/lib/server/params";
import { getRegionBySlug } from "@/lib/server/regions";

/** GET /api/regions/:provinceId/:slug */
export function GET(_request: Request, { params }: { params: Promise<{ provinceId: string; slug: string }> }) {
  return respond(async () => {
    const { provinceId, slug } = await params;
    const region = isSlug(provinceId) && isSlug(slug) ? await getRegionBySlug(provinceId, slug) : null;
    if (!region) throw notFound("Daerah tidak ditemukan.");
    return region;
  });
}
