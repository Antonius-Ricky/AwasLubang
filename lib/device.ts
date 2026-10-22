/**
 * Anonymous device identity: a random id kept in localStorage.
 *
 * Used by the mock service to enforce one upvote and one fix confirmation per
 * device per report. This is a UX guard only, trivially reset by clearing
 * storage. The REAL backend must enforce these limits server-side: rate
 * limiting, IP/device heuristics, abuse checks, and store only a salted hash.
 */
const KEY = "awaslubang:deviceId";
let cached: string | null = null;

function randomId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `dev-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export function getDeviceId(): string {
  if (cached) return cached;
  if (typeof window === "undefined") return "server";
  try {
    const existing = window.localStorage.getItem(KEY);
    if (existing) return (cached = existing);
    const id = randomId();
    window.localStorage.setItem(KEY, id);
    return (cached = id);
  } catch {
    // Storage blocked (private mode etc.): fall back to a per-tab id.
    return (cached = randomId());
  }
}

/**
 * DEV ONLY: become a "new device" so testers can add a second independent
 * confirmation from one browser. Never expose this outside mock mode.
 */
export function resetDeviceIdForDemo(): string {
  cached = null;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  return getDeviceId();
}
