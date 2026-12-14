import { PLACES } from "@/lib/domain/places";
import { MIN_QUERY_CHARS, searchPlaces } from "@/lib/server/geocoder";
import { networkHash, requireDevice, respond } from "@/lib/server/http";
import { parsePlaceQuery } from "@/lib/server/params";
import { enforceRateLimit } from "@/lib/server/rateLimit";

/**
 * GET /api/places -> Place[]: the route checker's presets.
 * GET /api/places?q=[&lat=&lng=] -> PlaceSearchResult[]: places in Indonesia matching q (the
 * geocoder), those near lat,lng first.
 */
export function GET(request: Request) {
  return respond(async () => {
    const { q, near } = parsePlaceQuery(new URL(request.url).searchParams);
    if (q === undefined) return PLACES;
    if (q.trim().length < MIN_QUERY_CHARS) return [];
    const device = requireDevice(request);
    await enforceRateLimit("place_search", device, networkHash(request));
    return searchPlaces(q, near);
  });
}
