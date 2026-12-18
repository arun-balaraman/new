"use client";
/**
 * Turns a finished design file (STL, 3MF, OBJ, or a zip of them) into parts the 3D viewer can
 * show, plus the one file we send to the printer. Runs in the browser.
 *
 * Viewer space: millimetres, Y up, parts standing on the plate (y = 0) and centred on it.
 */
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { ThreeMFLoader } from "three/examples/jsm/loaders/3MFLoader.js";
import { unzipSync } from "fflate";

export type Part = { name: string; geometry: THREE.BufferGeometry };
export type Printable = { bytes: Uint8Array; ext: "stl" | "3mf" | "obj" };
export type LoadedDesign = {
  parts: Part[];             // what the viewer shows (may be empty if the file can't be previewed)
  printable: Printable | null; // what goes to the printer
  laidOut: boolean;          // true when separate STL parts were arranged on the plate for printing
  stats: { volume: number; area: number; size: [number, number, number] } | null; // mm³, mm², mm
};

const GAP = 8; // mm between parts laid out on the plate
const ROW = 236; // mm of plate width used before starting a new row

const baseName = (p: string) => (p.split("/").pop() ?? p).replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Part";
const extOf = (p: string) => p.split(".").pop()?.toLowerCase() ?? "";
const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

function stlParts(files: { name: string; bytes: Uint8Array }[]): Part[] {
  const loader = new STLLoader();
  return files.map((f) => {
    const g = loader.parse(ab(f.bytes));
    g.rotateX(-Math.PI / 2); // STL is Z up
    return { name: baseName(f.name), geometry: g };
  });
}

function meshesOf(obj: THREE.Object3D): Part[] {
  obj.updateMatrixWorld(true);
  const parts: Part[] = [];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.attributes.position?.count) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    for (const a of Object.keys(g.attributes)) if (a !== "position") g.deleteAttribute(a);
    parts.push({ name: m.name || o.parent?.name || `Part ${parts.length + 1}`, geometry: g });
  });
  return parts;
}

function threeMfParts(bytes: Uint8Array): Part[] {
  try {
    const group = new ThreeMFLoader().parse(ab(bytes));
    group.rotation.x = -Math.PI / 2; // 3MF is Z up
    return meshesOf(group).map((p, i) => ({ ...p, name: /^(mesh|object)?\s*\d*$/i.test(p.name) ? `Part ${i + 1}` : p.name }));
  } catch {
    return [];
  }
}

function objParts(bytes: Uint8Array): Part[] {
  try { return meshesOf(new OBJLoader().parse(new TextDecoder().decode(bytes))); } catch { return []; }
}

/** Stand every part on the plate. With `spread`, line them up in rows so none overlap (for separate STL parts). */
function place(parts: Part[], spread: boolean) {
  if (!parts.length) return;
  if (spread && parts.length > 1) {
    let x = 0, z = 0, rowDepth = 0;
    const sorted = [...parts].sort((a, b) => size(b.geometry).z - size(a.geometry).z);
    for (const p of sorted) {
      const b = box(p.geometry), s = b.getSize(new THREE.Vector3());
      if (x > 0 && x + s.x > ROW) { x = 0; z += rowDepth + GAP; rowDepth = 0; }
      p.geometry.translate(x - b.min.x, -b.min.y, z - b.min.z);
      x += s.x + GAP; rowDepth = Math.max(rowDepth, s.z);
    }
  }
  const all = new THREE.Box3();
  parts.forEach((p) => all.union(box(p.geometry)));
  const c = all.getCenter(new THREE.Vector3());
  parts.forEach((p) => { p.geometry.translate(-c.x, -all.min.y, -c.z); p.geometry.computeVertexNormals(); p.geometry.computeBoundingBox(); });
}
function box(g: THREE.BufferGeometry) { g.computeBoundingBox(); return g.boundingBox!.clone(); }
function size(g: THREE.BufferGeometry) { return box(g).getSize(new THREE.Vector3()); }

/** Volume, surface area and overall size of all parts together. */
export function partStats(parts: Part[]): LoadedDesign["stats"] {
  if (!parts.length) return null;
  let volume = 0, area = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
  const all = new THREE.Box3();
  for (const { geometry: g } of parts) {
    const pos = g.attributes.position, idx = g.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const [i0, i1, i2] = idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2];
      a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
      volume += a.dot(u.copy(b).cross(c)) / 6;
      area += u.subVectors(b, a).cross(w.subVectors(c, a)).length() / 2;
    }
    all.union(box(g));
  }
  const s = all.getSize(new THREE.Vector3());
  return { volume: Math.abs(volume), area, size: [s.x, s.z, s.y] }; // width, depth, height
}

/** Binary STL (Z up) of all parts where they sit on the plate, so the printer gets the same layout the customer saw. */
function toStl(parts: Part[]): Uint8Array {
  const tris = parts.reduce((n, p) => n + (p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count) / 3, 0);
  const buf = new ArrayBuffer(84 + tris * 50), dv = new DataView(buf);
  new TextEncoder().encodeInto("Filamint design, laid out for printing", new Uint8Array(buf, 0, 80));
  dv.setUint32(80, tris, true);
  let o = 84;
  const v = new THREE.Vector3();
  for (const { geometry: g } of parts) {
    const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      o += 12; // normal left as zero: slicers recompute it
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k);
        dv.setFloat32(o, v.x, true); dv.setFloat32(o + 4, -v.z, true); dv.setFloat32(o + 8, v.y, true); // back to Z up
        o += 12;
      }
      o += 2;
    }
  }
  return new Uint8Array(buf);
}

export function loadDesign(bytes: Uint8Array, ext: string): LoadedDesign {
  let parts: Part[] = [];
  let printable: Printable | null = null;
  let laidOut = false;

  if (ext === "stl") {
    parts = stlParts([{ name: "Design", bytes }]);
    printable = { bytes, ext: "stl" };
  } else if (ext === "3mf") {
    parts = threeMfParts(bytes);
    printable = { bytes, ext: "3mf" };
  } else if (ext === "obj") {
    parts = objParts(bytes);
    printable = { bytes, ext: "obj" };
  } else if (ext === "zip") {
    const files = Object.entries(unzipSync(bytes))
      .filter(([n, b]) => b.length > 0 && !n.endsWith("/") && !n.startsWith("__MACOSX") && !/(^|\/)\./.test(n))
      .map(([name, b]) => ({ name, bytes: b }));
    const by = (e: string) => files.filter((f) => extOf(f.name) === e).sort((a, b) => b.bytes.length - a.bytes.length);
    const mf = by("3mf"), stl = by("stl"), obj = by("obj");
    if (mf.length) {
      printable = { bytes: mf[0].bytes, ext: "3mf" }; // plate-ready project: print exactly this
      parts = threeMfParts(mf[0].bytes);
      if (!parts.length && stl.length) { parts = stlParts(stl); laidOut = stl.length > 1; }
    } else if (stl.length) {
      parts = stlParts(stl);
      laidOut = stl.length > 1;
      if (!laidOut) printable = { bytes: stl[0].bytes, ext: "stl" };
    } else if (obj.length) {
      parts = objParts(obj[0].bytes);
      printable = { bytes: obj[0].bytes, ext: "obj" };
    }
  }

  place(parts, laidOut);
  if (!printable && parts.length) printable = { bytes: toStl(parts), ext: "stl" };
  return { parts, printable, laidOut, stats: partStats(parts) };
}
