/**
 * Runtime flags shared by the UI and the service layer (/lib/api).
 *
 * NEXT_PUBLIC_USE_MOCK controls whether /lib/api reads from /lib/mock.
 * In this UI-only phase there is no backend, so we treat a missing value
 * as "true". Set it explicitly to "false" once the real API exists.
 */
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const SITE_NAME = "AwasLubang";
