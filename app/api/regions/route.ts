import { respond } from "@/lib/server/http";
import { listRegions } from "@/lib/server/regions";

/** GET /api/regions (sorted by name) */
export function GET() {
  return respond(() => listRegions());
}
