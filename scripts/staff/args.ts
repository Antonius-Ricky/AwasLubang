/** Command-line arguments shared by the staff scripts. */

/** The value after `--name`, if any. */
export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  const value = i >= 0 ? process.argv[i + 1] : undefined;
  return value && !value.startsWith("--") ? value : undefined;
}

/** The site a printed link opens: --url, else APP_URL, else the local dev server. */
export function siteBase(): string {
  const base = arg("url") ?? process.env.APP_URL?.trim() ?? "http://localhost:3000";
  if (!/^https?:\/\/[^/\s]+/.test(base)) throw new Error(`--url must look like https://awaslubang.example (got ${base}).`);
  return base.replace(/\/+$/, "");
}
