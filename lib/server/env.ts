/**
 * The live site: Vercel production (VERCEL_ENV is set by Vercel on every
 * deployment; "preview" deployments and local runs are not production).
 * Development-only fallbacks check this and refuse to run.
 */
export function isProductionDeployment(): boolean {
  return process.env.VERCEL_ENV === "production";
}
