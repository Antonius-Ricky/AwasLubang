import { respond } from "@/lib/server/http";
import { parsePoint } from "@/lib/server/params";
import { lookupRegion } from "@/lib/server/regions";

/** GET /api/regions/lookup?lat=&lng= (404 outside_coverage when no region covers the point) */
export function GET(request: Request) {
  return respond(() => {
    const { lat, lng } = parsePoint(new URL(request.url).searchParams);
    return lookupRegion(lat, lng);
  });
}
