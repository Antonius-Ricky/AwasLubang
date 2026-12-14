/**
 * The live site: Vercel production (VERCEL_ENV is set by Vercel on every
 * deployment; "preview" deployments and local runs are not production).
 * Development-only fallbacks check this and refuse to run.
 */
export function isProductionDeployment(): boolean {
  return process.env.VERCEL_ENV === "production";
}

/**
 * A Vercel deployment, production or preview: its filesystem keeps nothing
 * between requests. Not VERCEL: a .env.local made by `vercel env pull` sets
 * VERCEL=1 (with VERCEL_ENV=development) on a laptop too.
 */
export function isOnVercel(): boolean {
  const env = process.env.VERCEL_ENV;
  return env === "production" || env === "preview";
}
