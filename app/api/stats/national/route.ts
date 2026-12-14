import { respond } from "@/lib/server/http";
import { nationalStats } from "@/lib/server/stats";

/** GET /api/stats/national */
export function GET() {
  return respond(() => nationalStats());
}
