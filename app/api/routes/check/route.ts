import { checkRoute, routeCheckBody } from "@/lib/server/checkRoute";
import { networkHash, requireDevice, respond } from "@/lib/server/http";
import { readJson } from "@/lib/server/json";
import { enforceRateLimit } from "@/lib/server/rateLimit";

/** POST /api/routes/check {origin, destination, options} -> RouteResult (/cek-rute). Nothing is stored. */
export function POST(request: Request) {
  return respond(async () => {
    const device = requireDevice(request);
    await enforceRateLimit("route_check", device, networkHash(request));
    return checkRoute(await readJson(request, routeCheckBody), device);
  });
}
