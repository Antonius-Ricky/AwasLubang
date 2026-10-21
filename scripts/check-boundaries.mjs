// Fails if UI code (app/, components/) imports mock data directly.
// All data access must go through /lib/api so the backend can replace the mocks.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = ["app", "components"];
const pattern = /from\s+["'](@\/lib\/mock|(\.\.\/)+lib\/mock)/;
const offenders = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name) && pattern.test(readFileSync(p, "utf8"))) offenders.push(p);
  }
}
roots.forEach(walk);

if (offenders.length) {
  console.error("UI files importing /lib/mock directly (use /lib/api instead):\n" + offenders.map((o) => "  " + o).join("\n"));
  process.exit(1);
}
console.log("OK: no UI file imports /lib/mock directly.");
