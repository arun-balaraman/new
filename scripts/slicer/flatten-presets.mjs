#!/usr/bin/env node
// Merge Bambu Studio presets with their "inherits" parents into standalone JSON files the CLI can load.
//   node flatten-presets.mjs "<Bambu Studio>\resources\profiles\BBL" <out-folder> "Bambu Lab X2D 0.4 nozzle" "0.20mm Standard @BBL X2D" "Generic PETG @BBL X2D 0.4 nozzle"
// Optional overrides after "--set", e.g. --set curr_bed_type="Textured PEI Plate"
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const [root, out, ...rest] = process.argv.slice(2);
const setAt = rest.indexOf("--set");
const names = setAt < 0 ? rest : rest.slice(0, setAt);
const sets = setAt < 0 ? [] : rest.slice(setAt + 1);
if (!root || !out || !names.length) { console.error("Usage: flatten-presets.mjs <BBL folder> <out folder> <preset name>... [--set key=value]"); process.exit(1); }

const byName = new Map();
for (const sub of ["machine", "process", "filament"]) {
  for (const f of await readdir(join(root, sub)).catch(() => [])) {
    if (!f.endsWith(".json")) continue;
    const j = JSON.parse(await readFile(join(root, sub, f), "utf8"));
    if (j.name) byName.set(j.name, j);
  }
}
const flat = (name, seen = new Set()) => {
  const j = byName.get(name);
  if (!j) throw new Error(`Preset not found: ${name}`);
  if (seen.has(name)) throw new Error(`Inheritance loop at ${name}`);
  seen.add(name);
  const parent = j.inherits ? flat(j.inherits, seen) : {};
  const { inherits, ...own } = j;
  return { ...parent, ...own };
};
await mkdir(out, { recursive: true });
for (const n of names) {
  const j = flat(n);
  for (const kv of sets) { const i = kv.indexOf("="); if (i > 0) j[kv.slice(0, i)] = kv.slice(i + 1); }
  j.from = "User"; // the CLI treats loaded files as user presets
  const file = join(out, n.replace(/[^\w.@ -]+/g, "_") + ".json");
  await writeFile(file, JSON.stringify(j, null, 2));
  console.log(file);
}
