/**
 * Checks every instant tool across its whole range of settings: solid, on the plate, fits the
 * printer, one connected piece per object, no overlaps on the plate, and printable without supports.
 *   npm run test:instant            (add a folder name to also save the default designs there)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Engine } from "../../lib/instant/engine";
import { matchIdea } from "../../lib/instant/match";
import { packDesign } from "../../lib/instant/pack";
import { buildDesign, cleanParams, defaults, sizeOf, TOOLS, type MeshPart, type Params, type Tool } from "../../lib/instant/tools";

const BED = 256;
const engine = await Engine.create(async (n) => { const b = readFileSync(`public/instant/${n}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
let checks = 0;
const failures: string[] = [];
const expect = (ok: boolean, what: string) => { checks++; if (!ok) failures.push(what); };

/** Repeatable "random" numbers, so a failure can be reproduced. */
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

function variants(tool: Tool): Params[] {
  const list = [defaults(tool)];
  const pick = (how: (f: Tool["fields"][number]) => unknown) => list.push(cleanParams(tool, Object.fromEntries(tool.fields.map((f) => [f.key, how(f)]))));
  pick((f) => (f.type === "range" ? f.min : f.default));
  pick((f) => (f.type === "range" ? f.max : f.default));
  const words = ["i", "Jo", "Mia-Rose", "O'Brien", "Mr. Macey", "7", "AC & Co", "Zoë", "jiji", "A B C D", "Wwwwwwwwwwwwwwww", "Hello!"];
  for (let i = 0; i < 40; i++) pick((f) => f.type === "range" ? f.min + rand() * (f.max - f.min) : f.type === "select" ? f.options[Math.floor(rand() * f.options.length)].value : f.type === "toggle" ? rand() > 0.5 : words[i % words.length]);
  return list;
}

/** Loose pieces in a group of parts, joining parts whose surfaces touch (raised letters on a plate). */
function pieces(p: MeshPart): number {
  const parent = Array.from({ length: p.vertices.length / 3 }, (_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let i = 0; i < p.triangles.length; i += 3) { const a = find(p.triangles[i]); parent[find(p.triangles[i + 1])] = a; parent[find(p.triangles[i + 2])] = a; }
  return new Set(parent.map((_, i) => find(i))).size;
}

/** Area (mm²) facing down more steeply than 45°, away from the plate: what would need supports. */
function overhang(parts: MeshPart[], floors: number[]): number {
  let total = 0;
  for (const { vertices: v, triangles: t } of parts) for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    const u = [0, 1, 2].map((k) => v[b + k] - v[a + k]), w = [0, 1, 2].map((k) => v[c + k] - v[a + k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], len = Math.hypot(...n);
    const z = Math.min(v[a + 2], v[b + 2], v[c + 2]);
    if (len > 0 && n[2] / len < -0.75 && z > 0.45 && !floors.some((f) => Math.abs(z - f) < 0.01)) total += len / 2;
  }
  return total;
}
// Bridges and screw holes lying on their side print fine; anything beyond this needs a look.
const ALLOWED: Record<string, number> = { "wall-hook": 90, "shelf-bracket": 180, "phone-stand": 40 };
const RESTS_ON: Record<string, number[]> = { "name-sign": [3], keyring: [3], coaster: [3] };

let slowest = 0;
for (const tool of TOOLS) {
  const began = performance.now();
  let built = 0, refused = 0;
  for (const p of variants(tool)) {
    const label = `${tool.id} ${JSON.stringify(p)}`;
    let parts: MeshPart[];
    const t0 = performance.now();
    try { parts = await buildDesign(engine, tool, p); } catch (e) {
      if ((e as Error).constructor.name === "DesignError") { refused++; continue; }
      failures.push(`${label}: threw ${(e as Error).message}`); continue;
    }
    slowest = Math.max(slowest, performance.now() - t0); built++;
    const size = sizeOf(parts);
    expect(size.every((s) => s <= BED), `${label}: ${size.map((s) => s.toFixed(0)).join("x")} mm is bigger than the plate`);
    const groups = new Map<string, MeshPart[]>();
    parts.forEach((q) => groups.set(q.group, [...(groups.get(q.group) ?? []), q]));
    const boxes: number[][] = [];
    for (const [g, list] of groups) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const { vertices: v } of list) for (let i = 0; i < v.length; i++) { const k = i % 3; if (v[i] < lo[k]) lo[k] = v[i]; if (v[i] > hi[k]) hi[k] = v[i]; }
      expect(Math.abs(lo[2]) < 0.001, `${label}: ${g} starts at z=${lo[2]}`);
      expect(pieces(list[0]) === 1, `${label}: ${list[0].name} is in ${pieces(list[0])} loose pieces`);
      boxes.push([lo[0], lo[1], hi[0], hi[1]]);
    }
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1] || tool.id === "plant-pot", `${label}: pieces overlap on the plate`)));
    if (tool.id === "plant-pot" && p.saucer) { // round pieces on a diagonal: their boxes overlap, so compare radii
      const [pot, dish] = boxes, r = (b: number[]) => (b[2] - b[0]) / 2, mid = (b: number[]) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      expect(Math.hypot(mid(pot)[0] - mid(dish)[0], mid(pot)[1] - mid(dish)[1]) > r(pot) + r(dish) + 2, `${label}: saucer touches the pot`);
    }
    const steep = overhang(parts, RESTS_ON[tool.id] ?? []);
    expect(steep <= (ALLOWED[tool.id] ?? 1), `${label}: ${steep.toFixed(0)} mm² of steep overhang`);
  }
  console.log(`${tool.id.padEnd(14)} ${built} built, ${refused} politely refused`);
  const dir = process.argv[2];
  console.log(`${" ".repeat(14)} ${(performance.now() - began).toFixed(0)} ms`);
  if (dir) { mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/${tool.id}.zip`, packDesign(tool, defaults(tool), await buildDesign(engine, tool, defaults(tool)))); }
}

// Ideas typed in plain words land on the right tool, or on none.
const IDEAS: [string, string | null, Params?][] = [
  ["name sign for Lily, 18 cm wide", "name-sign", { text: "Lily", width: 180 }],
  ["A keyring that says \"Coach\"", "keyring", { text: "Coach" }],
  ["box 120 x 80 x 40 mm with a lid", "storage-box", { length: 120, width: 80, height: 40 }],
  ["storage box 12 x 8 x 4 cm no lid", "storage-box", { length: 120, width: 80, height: 40, lid: false }],
  ["plant pot 100mm wide, 90 mm tall", "plant-pot", { size: 100, height: 90 }],
  ["phone stand for my desk", "phone-stand"], ["a coat hook 50mm deep", "wall-hook", { reach: 50 }],
  ["square coaster with the letter K", "coaster", { shape: "square", text: "K" }],
  ["shelf bracket 150 x 100 mm", "shelf-bracket", { shelf: 150, wall: 100 }],
  ["a dragon with big wings", null], ["replacement knob for my oven", null], ["spotlight cover", null],
];
for (const [idea, id, want] of IDEAS) {
  const m = matchIdea(idea);
  expect((m?.tool.id ?? null) === id, `"${idea}" matched ${m?.tool.id ?? "nothing"}, wanted ${id ?? "nothing"}`);
  if (m && want) for (const [k, v] of Object.entries(want)) expect(m.params[k] === v, `"${idea}": ${k} = ${m.params[k]}, wanted ${v}`);
}
expect(matchIdea("wall hook shaped like a sleeping cat")?.exact === false, "a sculpted hook should also be offered to the designer");

console.log(`${checks} checks, ${failures.length} failed. Slowest design: ${slowest.toFixed(0)} ms.`);
if (failures.length) { console.log(failures.slice(0, 25).join("\n")); process.exitCode = 1; }
