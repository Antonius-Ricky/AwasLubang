/**
 * Routing data for local development: real roads, DKI Jakarta only
 * (docs/backend-dev.md, "Cek rute dengan OSRM"). Run it yourself:
 *
 *   npm run osrm:prepare               download the extract if needed, build both graphs
 *   npm run osrm:prepare -- --fresh    download a newer extract first
 *
 * 1. Downloads the OpenStreetMap extract of DKI Jakarta from
 *    download.openstreetmap.fr (about 76 MB) to
 *    .data/osrm/jakarta.osm.pbf and checks its MD5. A dropped connection is
 *    resumed; a run that stops anyway resumes on the next run; a finished
 *    download is reused.
 * 2. Builds one OSRM graph per profile in Docker (osrm-extract, osrm-partition,
 *    osrm-customize): car, for mobil and motor, in .data/osrm/car/, and
 *    bicycle, for sepeda, in .data/osrm/bicycle/. The first run pulls the OSRM
 *    image.
 *
 * Stop the routing servers before running it again (npm run osrm:down).
 * Then: npm run osrm:up, and ROUTING_URL / ROUTING_BICYCLE_URL in .env.local.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { downloadFile, fetchMd5 } from "./download";

/** Keep in step with the osrm-* services in docker-compose.yml. */
const IMAGE = "ghcr.io/project-osrm/osrm-backend:v26.11.0-debian";
const EXTRACT_URL = "https://download.openstreetmap.fr/extracts/asia/indonesia/jakarta.osm.pbf";
const AREA = "jakarta";
const PROFILES = ["car", "bicycle"] as const;
const DIR = resolve(".data", "osrm");

const seconds = (since: number) => `${((Date.now() - since) / 1000).toFixed(0)} s`;

function docker(args: string[]): void {
  console.log(`> docker ${args.join(" ")}`);
  const run = spawnSync("docker", args, { stdio: "inherit" });
  if (run.error) throw new Error(`docker did not start (${run.error.message}). Is Docker Desktop running?`);
  if (run.status !== 0) throw new Error(`docker exited with code ${run.status}.`);
}

async function main(): Promise<void> {
  const started = Date.now();
  const fresh = process.argv.includes("--fresh");
  const pbf = join(DIR, `${AREA}.osm.pbf`);
  mkdirSync(DIR, { recursive: true });

  if (fresh) rmSync(pbf, { force: true });
  if (existsSync(pbf)) {
    console.log(`Using ${pbf} (download a newer one with --fresh).`);
  } else {
    console.log(`Downloading ${EXTRACT_URL}`);
    await downloadFile(EXTRACT_URL, pbf, await fetchMd5(EXTRACT_URL));
    console.log(`Saved and checked: ${pbf} (${seconds(started)})`);
  }

  // Docker sees .data/osrm as /data.
  const mount = ["--mount", `type=bind,source=${DIR},target=/data`];
  for (const profile of PROFILES) {
    const step = Date.now();
    const dir = join(DIR, profile);
    mkdirSync(dir, { recursive: true });
    for (const file of readdirSync(dir)) rmSync(join(dir, file), { recursive: true, force: true });
    // osrm-extract writes its files next to its input, so each profile gets a copy.
    copyFileSync(pbf, join(dir, `${AREA}.osm.pbf`));
    console.log(`\nBuilding the ${profile} graph`);
    docker(["run", "--rm", ...mount, IMAGE, "osrm-extract", "-p", `/opt/${profile}.lua`, `/data/${profile}/${AREA}.osm.pbf`]);
    docker(["run", "--rm", ...mount, IMAGE, "osrm-partition", `/data/${profile}/${AREA}.osrm`]);
    docker(["run", "--rm", ...mount, IMAGE, "osrm-customize", `/data/${profile}/${AREA}.osrm`]);
    rmSync(join(dir, `${AREA}.osm.pbf`));
    console.log(`The ${profile} graph is ready (${seconds(step)}).`);
  }

  console.log(`
Done in ${seconds(started)}. Start the routing servers:
  npm run osrm:up
Then add these lines to .env.local and restart npm run dev:
  ROUTING_URL=http://localhost:5000
  ROUTING_BICYCLE_URL=http://localhost:5001`);
}

main().catch((e: unknown) => {
  console.error(`\nosrm:prepare failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
