/**
 * Distances and limits that the browser checks for instant feedback and the
 * server enforces for real. /metodologi publishes them, so the numbers here
 * are a public promise: change them only together with that page's wording.
 *
 * They live in lib/domain (not lib/mock or lib/api) so server code can import
 * them without pulling in the mock store.
 */

/** Open reports of the same type within this radius are offered as duplicates in /lapor. */
export const DUPLICATE_RADIUS_M = 20;

/** A fix confirmation is accepted only from within this distance of the report. */
export const FIX_CONFIRM_RADIUS_M = 30;

/** Hazards within this distance of a route line count for that route. */
export const ROUTE_BUFFER_M = 20;

/** Shortest straight-line distance the route checker accepts. */
export const MIN_ROUTE_KM = 0.2;

/** Longest straight-line distance the route checker accepts. */
export const MAX_ROUTE_KM = 40;

/**
 * The route check covers DKI Jakarta only (the map data of the routing engine).
 * A box around the city: it also takes in a little of Tangerang and Bekasi.
 */
export const ROUTE_AREA = { south: -6.38, north: -6.08, west: 106.68, east: 106.98 };

/** Regions with fewer reports than this are listed separately, not ranked. */
export const DEFAULT_MIN_REPORTS = 5;

/** Largest photo accepted (before client-side compression). */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** Longest report description. components/lapor/DetailsStep.tsx caps its textarea at the same length. */
export const MAX_DESCRIPTION_CHARS = 500;

/** A report photo must be sent within this long after the in-app camera took it (lib/domain/captureProof.ts). */
export const MAX_CAPTURE_AGE_MS = 60 * 60 * 1000;

/** The in-app camera's shutter stays locked until the GPS fix is at least this accurate. */
export const MAX_CAPTURE_ACCURACY_M = 100;

/** The report pin may be moved at most this far from where the photo was taken (you stand a few metres from the hole). */
export const MAX_PIN_FROM_CAPTURE_M = 50;

/**
 * More reports than this in one region within an hour hold every further one
 * for a moderator (lib/domain/reportHold.ts): a sudden flood is more likely a
 * campaign than a pothole season. Held reports are still published.
 */
export const REGION_BURST_REPORTS_PER_HOUR = 15;

/**
 * Two photo fingerprints (64-bit dHash, lib/server/photos.ts) at most this many
 * bits apart count as the same photo. Small on purpose: different photos of
 * similar asphalt must not match, and a match only holds a report for review.
 */
export const PHOTO_MATCH_MAX_BITS = 4;
