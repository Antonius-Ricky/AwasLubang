import { isProductionDeployment } from "./env";
import { HttpError } from "./http";

/**
 * Where a staff request came from (docs/backend-plan.md, section 4).
 *
 * CSRF: the session cookie is SameSite=Lax, and on top of that every staff
 * request that changes something must come from a page of this site. Current
 * browsers say where a request came from in Sec-Fetch-Site, and send Origin
 * with every POST. Whichever of the two is present must name this site, and a
 * request with neither is refused.
 */

const crossSite = () => new HttpError(403, "cross_site", "Permintaan ini harus dikirim dari halaman AwasLubang.");

/** The host the browser addressed: x-forwarded-host behind a proxy (Vercel), otherwise Host. */
export function requestHost(request: Request): string {
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host")?.trim();
  return (host || new URL(request.url).host).toLowerCase();
}

export function assertSameOrigin(request: Request): void {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (!site && !origin) throw crossSite();
  if (site && site !== "same-origin") throw crossSite();
  if (origin) {
    let host: string;
    try {
      host = new URL(origin).host.toLowerCase();
    } catch {
      throw crossSite();
    }
    if (host !== requestHost(request)) throw crossSite();
  }
}

/** True when the browser reached this site over HTTPS (always in production). */
export function isSecureRequest(request: Request): boolean {
  if (isProductionDeployment()) return true;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(request.url).protocol.replace(":", "");
  return proto === "https";
}

/** This site's address as the browser sees it, for the links an admin copies (invitations, resets). */
export function siteOrigin(request: Request): string {
  return `${isSecureRequest(request) ? "https" : "http"}://${requestHost(request)}`;
}
