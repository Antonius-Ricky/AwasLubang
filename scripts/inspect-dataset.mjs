// One-off dataset inspection (read-only). Usage: node scripts/inspect-dataset.mjs RDD2022/RDD_SPLIT
// Streams directory entries (no sorting, no stat per file) so it stays fast on huge folders.
import { opendirSync, readFileSync, existsSync } from "node:fs";
import { join, extname } from "node:path";

const root = process.argv[2] ?? "RDD2022/RDD_SPLIT";

function scan(dir, sampleN = 3) {
  if (!existsSync(dir)) return null;
  const d = opendirSync(dir);
  let count = 0;
  const exts = {};
  const samples = [];
  for (let e = d.readSync(); e; e = d.readSync()) {
    if (!e.isFile()) continue;
    count++;
    const x = extname(e.name).toLowerCase();
    exts[x] = (exts[x] ?? 0) + 1;
    if (samples.length < sampleN) samples.push(e.name);
  }
  d.closeSync();
  return { count, exts, samples };
}

const splitDir = opendirSync(root);
const splits = [];
for (let e = splitDir.readSync(); e; e = splitDir.readSync()) if (e.isDirectory()) splits.push(e.name);
splitDir.closeSync();

const classCounts = {};
for (const split of splits.sort()) {
  const imgs = scan(join(root, split, "images"));
  const lbls = scan(join(root, split, "labels"), 200);
  console.log(`\n[${split}] images: ${imgs?.count ?? "missing"} ${JSON.stringify(imgs?.exts ?? {})}`);
  console.log(`[${split}] labels: ${lbls?.count ?? "missing"} ${JSON.stringify(lbls?.exts ?? {})}`);
  console.log(`[${split}] sample images: ${imgs?.samples.join(", ")}`);
  // Peek at up to 200 label files to learn the format and class ids.
  if (lbls) {
    const ids = {};
    let empty = 0;
    for (const f of lbls.samples) {
      const txt = readFileSync(join(root, split, "labels", f), "utf8").trim();
      if (!txt) { empty++; continue; }
      for (const line of txt.split(/\r?\n/)) {
        const id = line.trim().split(/\s+/)[0];
        ids[id] = (ids[id] ?? 0) + 1;
      }
    }
    classCounts[split] = ids;
    const first = lbls.samples.find((f) => readFileSync(join(root, split, "labels", f), "utf8").trim());
    if (first) console.log(`[${split}] label example (${first}):\n  ${readFileSync(join(root, split, "labels", first), "utf8").trim().split(/\r?\n/).slice(0, 3).join("\n  ")}`);
    console.log(`[${split}] class ids in first 200 label files: ${JSON.stringify(ids)}, empty files: ${empty}`);
  }
}

for (const f of ["data.yaml", "dataset.yaml", "classes.txt", "README.md", "README.txt"]) {
  for (const p of [join(root, f), join(root, "..", f)]) {
    if (existsSync(p)) console.log(`\n--- ${p} ---\n${readFileSync(p, "utf8").slice(0, 1200)}`);
  }
}
