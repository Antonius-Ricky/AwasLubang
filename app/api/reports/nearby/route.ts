import { respond, viewerHash } from "@/lib/server/http";
import { parseNearby } from "@/lib/server/params";
import { findNearby } from "@/lib/server/reports";

/** GET /api/reports/nearby?lat=&lng=&type=&radius=20 (duplicate check in /lapor) */
export function GET(request: Request) {
  return respond(() => {
    const q = parseNearby(new URL(request.url).searchParams);
    return findNearby(q.lat, q.lng, q.type, q.radius, viewerHash(request));
  });
}
