// Import boundaries between the layers of the app. Fails (exit 1) on any violation.
//
//   app/, components/      UI. Never import lib/mock: all data goes through lib/api.
//   components/ and        Client code. Never import lib/server (database, secrets).
//   "use client" in app/
//   lib/api/               Browser service layer. Never imports lib/server. May import
//                          lib/mock only with a dynamic import(), except the BASELINE
//                          files below, which still use static imports today.
//   lib/api/metadata.ts    The exception (SERVER_ONLY_API): server-only lookups for
//                          generateMetadata and OG images. May import lib/server, must
//                          `import "server-only"`, and only server files in app/ may
//                          import it.
//   lib/server/            Server code. Never imports lib/api. Never imports lib/mock,
//                          except the dev-only modules in SERVER_DEV_MOCKS, and those
//                          only with a dynamic import().
//   lib/domain/, lib/utils Pure rules shared by browser and server. Never import
//                          lib/mock, lib/api or lib/server.
//
// Type-only imports (`import type`, `export type`) are allowed everywhere: they are
// erased at compile time. Test files (*.test.ts) are not checked.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative, sep } from "node:path";

/**
 * lib/api files that still import lib/mock statically, which ships mock code and
 * seed data in the browser bundle even when NEXT_PUBLIC_USE_MOCK=false. This list
 * may only shrink: switch a file's mock branch to `await import("@/lib/mock/...")`
 * and remove it here. A listed file that no longer needs the exemption fails too.
 */
const BASELINE = new Set(["lib/api/classify.ts", "lib/api/regions.ts", "lib/api/reports.ts", "lib/api/submit.ts"]);

/**
 * lib/mock modules that lib/server may load, only with `await import(...)` inside a
 * branch that never runs in production. The classify proxy falls back to the mock
 * classifier in local development when no ML service is configured, and the route
 * check to the mock route lines when no routing engine is configured. This script
 * only checks the import; the guard that keeps the branch out of production lives
 * in the server code itself.
 */
const SERVER_DEV_MOCKS = new Set(["lib/mock/classifier", "lib/mock/routeGeometry"]);

/**
 * lib/api modules that run only on the server and read the database directly
 * (docs/backend-plan.md, section 5: metadata lookups do not go over HTTP).
 */
const SERVER_ONLY_API = new Set(["lib/api/metadata"]);

const ROOT = process.cwd();
const toPosix = (p) => p.split(sep).join("/");
const withoutExtension = (p) => p.replace(/\.(ts|tsx|mts|cts|js|mjs)$/, "");
const under = (path, folder) => path === folder || path.startsWith(folder + "/");

function walk(dir, out = []) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return out; // folder does not exist (yet)
  }
  for (const name of names) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mts|cts)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

/** Strips comments roughly (good enough to avoid matching commented-out imports). */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

const STATIC = /(?:^|[;\n])\s*(?:import|export)\s+(type\s+)?(?:[^;'"]*?\bfrom\s*)?["']([^"']+)["']/g;
const DYNAMIC = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

/** Repo-relative target of an import specifier, or null for packages. */
function resolveTarget(file, spec) {
  if (spec.startsWith("@/")) return spec.slice(2);
  if (spec.startsWith(".")) return toPosix(relative(ROOT, normalize(join(dirname(file), spec))));
  return null;
}

function importsOf(file) {
  const src = stripComments(readFileSync(file, "utf8"));
  const found = [];
  for (const m of src.matchAll(STATIC)) {
    if (m[1]) continue; // type-only
    const target = resolveTarget(file, m[2]);
    if (target) found.push({ target, kind: "static" });
  }
  for (const m of src.matchAll(DYNAMIC)) {
    const target = resolveTarget(file, m[1]);
    if (target) found.push({ target, kind: "dynamic" });
  }
  return { src, found };
}

const violations = [];
const baselineStillNeeded = new Set();

for (const abs of ["app", "components", "lib"].flatMap((d) => walk(join(ROOT, d)))) {
  const file = toPosix(relative(ROOT, abs));
  const { src, found } = importsOf(abs);
  const isClient = /^\s*["']use client["']/.test(src);
  const isServerOnlyApi = SERVER_ONLY_API.has(withoutExtension(file));
  const fail = (target, why) => violations.push(`${file} -> ${target}: ${why}`);

  if (isServerOnlyApi && !/^\s*import\s+["']server-only["']/m.test(src)) {
    violations.push(`${file}: reads the database, so it must import "server-only"`);
  }

  for (const { target, kind } of found) {
    const toMock = under(target, "lib/mock");
    const toServer = under(target, "lib/server");
    const toApi = under(target, "lib/api");
    const toServerOnlyApi = SERVER_ONLY_API.has(withoutExtension(target));

    if (under(file, "app") || under(file, "components")) {
      if (toMock) fail(target, "UI must not import lib/mock; use lib/api");
      if (toServer && (under(file, "components") || isClient)) fail(target, "client code must not import lib/server");
      if (toServerOnlyApi && (under(file, "components") || isClient)) fail(target, "server-only lookups: only server files in app/ may import them");
    } else if (under(file, "lib/api")) {
      if (toServer && !isServerOnlyApi) fail(target, "lib/api runs in the browser and must not import lib/server");
      if (toServerOnlyApi) fail(target, "server-only lookups: only server files in app/ may import them");
      if (toMock && kind === "static") {
        if (BASELINE.has(file)) baselineStillNeeded.add(file);
        else fail(target, "static import of lib/mock; use `await import(...)` inside the mock branch");
      }
    } else if (under(file, "lib/server")) {
      if (toApi) fail(target, "server code must not import lib/api");
      if (toMock) {
        if (!SERVER_DEV_MOCKS.has(withoutExtension(target))) fail(target, "server code must not import lib/mock");
        else if (kind === "static") fail(target, "dev-only mock: load it with `await import(...)` inside the dev-only branch");
      }
    } else if (under(file, "lib/domain") || under(file, "lib/utils")) {
      if (toMock || toApi || toServer) fail(target, "shared rules must stay pure (no lib/mock, lib/api or lib/server)");
    }
  }
}

for (const file of BASELINE) {
  if (!baselineStillNeeded.has(file)) {
    violations.push(`${file}: no longer imports lib/mock statically; remove it from BASELINE in scripts/check-boundaries.mjs`);
  }
}

if (violations.length) {
  console.error("Import boundary violations:\n" + violations.map((v) => "  " + v).join("\n"));
  process.exit(1);
}
console.log(
  `OK: import boundaries hold. ${baselineStillNeeded.size} lib/api file(s) still import lib/mock statically (baseline, may only shrink).`,
);
