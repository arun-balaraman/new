/**
 * Packs a finished design the way the rest of the site expects: a zip with a 3MF (parts in place,
 * named, so colours can be picked per part), an STL of everything, STLs per part, and print advice.
 */
import { strToU8, zipSync } from "fflate";
import { sizeOf, type MeshPart, type Params, type Tool } from "./tools";

const xml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function toStl(parts: MeshPart[]): Uint8Array {
  const count = parts.reduce((n, p) => n + p.triangles.length / 3, 0);
  const buf = new ArrayBuffer(84 + count * 50), dv = new DataView(buf);
  new TextEncoder().encodeInto("Filamint design", new Uint8Array(buf, 0, 80));
  dv.setUint32(80, count, true);
  let o = 84;
  for (const { vertices: v, triangles: t } of parts) for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    const u = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], w = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], len = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) dv.setFloat32(o + k * 4, n[k] / len, true);
    [a, b, c].forEach((p, j) => { for (let k = 0; k < 3; k++) dv.setFloat32(o + 12 + j * 12 + k * 4, v[p + k], true); });
    o += 50;
  }
  return new Uint8Array(buf);
}

/** One 3MF object per group, with its parts as components, so slicers keep raised letters on their plate. */
export function to3mf(parts: MeshPart[], title: string): Uint8Array {
  const f = (n: number) => String(Math.round(n * 1e4) / 1e4);
  const meshes: string[] = [], groups = new Map<string, number[]>();
  parts.forEach((p, i) => {
    const vs: string[] = [], ts: string[] = [];
    for (let k = 0; k < p.vertices.length; k += 3) vs.push(`<vertex x="${f(p.vertices[k])}" y="${f(p.vertices[k + 1])}" z="${f(p.vertices[k + 2])}"/>`);
    for (let k = 0; k < p.triangles.length; k += 3) ts.push(`<triangle v1="${p.triangles[k]}" v2="${p.triangles[k + 1]}" v3="${p.triangles[k + 2]}"/>`);
    meshes.push(`<object id="${i + 1}" type="model" name="${xml(p.name)}"><mesh><vertices>${vs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object>`);
    groups.set(p.group, [...(groups.get(p.group) ?? []), i + 1]);
  });
  let id = parts.length;
  const items: string[] = [];
  for (const [name, ids] of groups) {
    if (ids.length === 1) { items.push(`<item objectid="${ids[0]}"/>`); continue; }
    meshes.push(`<object id="${++id}" type="model" name="${xml(name)}"><components>${ids.map((c) => `<component objectid="${c}"/>`).join("")}</components></object>`);
    items.push(`<item objectid="${id}"/>`);
  }
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${xml(title)}</metadata><metadata name="Application">Filamint</metadata><resources>${meshes.join("")}</resources><build>${items.join("")}</build></model>`;
  return zipSync({
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
    "3D/3dmodel.model": strToU8(model),
  });
}

export function packDesign(tool: Tool, params: Params, parts: MeshPart[]): Uint8Array {
  const title = tool.describe(params), size = sizeOf(parts).map((n) => n.toFixed(0)).join(" × ");
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const settings = tool.fields.map((f) => `  ${f.label}: ${f.type === "toggle" ? (params[f.key] ? "yes" : "no") : `${params[f.key]}${f.type === "range" && f.unit ? ` ${f.unit}` : ""}`}`);
  const text = [title, "", `Plate size: ${size} mm`, `Parts: ${parts.map((p) => p.name).join(", ")}`, "", "Your settings", ...settings, "", "Printing",
    "  0.4 mm nozzle, 0.2 mm layers, 3 walls, 15% infill, no supports, unless noted below.", `  ${tool.advice}`, "",
    "Files", `  ${tool.id}.3mf  every part in place, named, for multi-colour printing`, `  ${tool.id}.stl  everything in one file, for any slicer`,
    ...(parts.length > 1 ? ["  parts/  one STL per part"] : []), "", "Made on Filamint.", ""].join("\r\n");
  return zipSync({
    [`${tool.id}.3mf`]: [to3mf(parts, title), { level: 0 }],
    [`${tool.id}.stl`]: toStl(parts),
    ...(parts.length > 1 ? Object.fromEntries(parts.map((p) => [`parts/${slug(p.name)}.stl`, toStl([p])])) : {}),
    "print_settings.txt": strToU8(text),
  });
}
