import { respond } from "@/lib/server/http";
import { listProvinces } from "@/lib/server/regions";

/** GET /api/provinces (sorted by name) */
export function GET() {
  return respond(() => listProvinces());
}
