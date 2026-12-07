// Full read-only stats: boxes per class id, images per country prefix, per split.
// Usage: node scripts/dataset-stats.mjs RDD2022/RDD_SPLIT > dataset-stats.txt
import { opendirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? "RDD2022/RDD_SPLIT";
const result = {};
for (const split of ["train", "val", "test"]) {
  const dir = join(root, split, "labels");
  const boxes = {};
  const imagesWithClass = {};
  const countries = {};
  let files = 0, empty = 0, bad = 0;
  const d = opendirSync(dir);
  for (let e = d.readSync(); e; e = d.readSync()) {
    if (!e.isFile()) continue;
    files++;
    const country = e.name.replace(/_\d+\.txt$/, "");
    countries[country] = (countries[country] ?? 0) + 1;
    const txt = readFileSync(join(dir, e.name), "utf8").trim();
    if (!txt) { empty++; continue; }
    const seen = new Set();
    for (const line of txt.split(/\r?\n/)) {
      const p = line.trim().split(/\s+/);
      if (p.length !== 5 || p.slice(1).some((v) => !(Number(v) >= 0 && Number(v) <= 1))) { bad++; continue; }
      boxes[p[0]] = (boxes[p[0]] ?? 0) + 1;
      seen.add(p[0]);
    }
    for (const c of seen) imagesWithClass[c] = (imagesWithClass[c] ?? 0) + 1;
  }
  d.closeSync();
  result[split] = { files, empty, bad_lines: bad, boxes, imagesWithClass, countries };
  console.log(`[${split}] files=${files} empty=${empty} bad_lines=${bad}`);
  console.log(`  boxes per class:   ${JSON.stringify(boxes)}`);
  console.log(`  images with class: ${JSON.stringify(imagesWithClass)}`);
  console.log(`  images per country: ${JSON.stringify(countries)}`);
}
