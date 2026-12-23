/**
 * The geometry engine behind the instant design tools. Runs the same way in the browser (live
 * preview) and on the server (the files we save), so customers get exactly what they saw.
 *
 * Millimetres, Z up, everything sits on the build plate at z = 0.
 */
import type { CrossSection, Manifold, ManifoldToplevel, Vec2, Vec3 } from "manifold-3d";
import { parse, type Font } from "opentype.js";

export type FontId = "pacifico" | "lobster" | "fredoka" | "bebas";
export const FONTS: { value: FontId; label: string }[] = [
  { value: "pacifico", label: "Handwritten" },
  { value: "lobster", label: "Bold script" },
  { value: "fredoka", label: "Rounded" },
  { value: "bebas", label: "Tall capitals" },
];

/** Something the customer typed can't be made; the message is safe to show them. */
export class DesignError extends Error {}

const SEGMENTS = 48;

/** Twice the signed area: positive when the points run anticlockwise. */
const area = (p: Vec2[]) => p.reduce((n, [x, y], i) => { const [x2, y2] = p[(i + 1) % p.length]; return n + x * y2 - x2 * y; }, 0);

/** Reads the engine's own files: "manifold.wasm", "pacifico.woff"... */
export type AssetLoader = (name: string) => Promise<ArrayBuffer>;

export class Engine {
  /** Everything made since the last reset. WebAssembly memory has to be freed by hand. */
  private made: { delete(): void }[] = [];
  private fonts = new Map<FontId, Font>();
  private constructor(private wasm: ManifoldToplevel, private load: AssetLoader) {}

  static async create(load: AssetLoader): Promise<Engine> {
    const [{ default: Module }, wasmBinary] = await Promise.all([import("manifold-3d"), load("manifold.wasm")]);
    const wasm = await Module({ wasmBinary } as unknown as Parameters<typeof Module>[0]);
    wasm.setup();
    return new Engine(wasm, load);
  }

  async needFont(id: FontId) {
    if (!this.fonts.has(id)) this.fonts.set(id, parse(await this.load(`${id}.woff`)));
  }

  private keep<T extends { delete(): void }>(x: T): T { this.made.push(x); return x; }
  /** Free every shape made so far. Call when a design's meshes have been read out. */
  reset() { for (const m of this.made) m.delete(); this.made = []; }

  // ---- flat shapes ----
  circle(r: number, at: Vec2 = [0, 0]): CrossSection { return this.keep(this.keep(this.wasm.CrossSection.circle(r, SEGMENTS)).translate(at)); }
  /** Rectangle from its lower-left corner, with optional rounded corners. */
  rect(x: number, y: number, w: number, h: number, r = 0): CrossSection {
    const rr = Math.min(r, w / 2 - 0.01, h / 2 - 0.01);
    const base = this.keep(this.wasm.CrossSection.square([w - 2 * Math.max(rr, 0), h - 2 * Math.max(rr, 0)]));
    const moved = this.keep(base.translate([x + Math.max(rr, 0), y + Math.max(rr, 0)]));
    return rr > 0 ? this.grow(moved, rr) : moved;
  }
  polygon(points: Vec2[]): CrossSection { return this.keep(new this.wasm.CrossSection([area(points) < 0 ? [...points].reverse() : points])); }
  grow(s: CrossSection, by: number): CrossSection { return this.keep(s.offset(by, "Round", 2, SEGMENTS)); }
  /** A rounded line of even thickness through the points: the side view of a hook or stand. */
  stroke(points: Vec2[], thickness: number): CrossSection {
    const r = thickness / 2;
    return this.join2(points.slice(1).map((p, i) => this.keep(this.wasm.CrossSection.hull([this.circle(r, points[i]), this.circle(r, p)]))));
  }
  join2(list: CrossSection[]): CrossSection { return this.keep(this.wasm.CrossSection.union(list)); }
  cut2(a: CrossSection, b: CrossSection): CrossSection { return this.keep(a.subtract(b)); }
  move2(s: CrossSection, x: number, y: number): CrossSection { return this.keep(s.translate([x, y])); }
  /** Grow until every separate piece (i-dots, spaced letters) is one connected plate. */
  connect(s: CrossSection, margin: number): CrossSection {
    for (let gap = 0; gap <= 40; gap += gap < 4 ? 1 : 3) {
      const plate = gap ? this.grow(this.grow(s, margin + gap), -gap) : this.grow(s, margin);
      // Fill holes too narrow to print by keeping only outer outlines.
      const outer = this.keep(this.outline(plate).simplify(0.02));
      const pieces = outer.decompose(); pieces.forEach((p) => this.keep(p));
      if (pieces.length === 1) return outer;
    }
    throw new DesignError("Those letters are too far apart to join up. Try fewer spaces.");
  }
  /** The shape with its holes filled in. */
  outline(s: CrossSection): CrossSection {
    return this.keep(new this.wasm.CrossSection((s.toPolygons() as Vec2[][]).filter((p) => area(p) > 0)));
  }

  /** Text as a flat shape, centred on x = 0 with its lowest point on y = 0, fitted inside w by h. */
  text(value: string, font: FontId, w: number, h: number): CrossSection {
    const f = this.fonts.get(font);
    if (!f) throw new Error(`font ${font} not loaded`);
    const text = font === "bebas" ? value.toUpperCase() : value;
    for (const ch of text) if (ch !== " " && f.charToGlyphIndex(ch) === 0) throw new DesignError(`This lettering can't make "${ch}". Letters, numbers and simple punctuation work.`);
    const polys: Vec2[][] = [];
    let cur: Vec2[] = [], x0 = 0, y0 = 0;
    const N = 10;
    for (const c of f.getPath(text, 0, 0, 100).commands) {
      if (c.type === "M") { cur = [[c.x, -c.y]]; polys.push(cur); }
      else if (c.type === "L") cur.push([c.x, -c.y]);
      else if (c.type === "Q") for (let i = 1; i <= N; i++) { const t = i / N, u = 1 - t; cur.push([u * u * x0 + 2 * u * t * c.x1 + t * t * c.x, -(u * u * y0 + 2 * u * t * c.y1 + t * t * c.y)]); }
      else if (c.type === "C") for (let i = 1; i <= N; i++) { const t = i / N, u = 1 - t; cur.push([u ** 3 * x0 + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x, -(u ** 3 * y0 + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y)]); }
      if (c.type !== "Z") { x0 = c.x; y0 = c.y; }
    }
    // Fonts draw outlines clockwise and holes the other way; the engine wants the opposite.
    const solid = polys.filter((p) => p.length > 2);
    const flip = solid.reduce((sum, p) => sum + area(p), 0) < 0;
    const raw = this.keep(new this.wasm.CrossSection(flip ? solid.map((p) => p.reverse()) : solid));
    const b = raw.bounds();
    if (raw.isEmpty()) throw new DesignError("Type at least one letter or number.");
    const k = Math.min(w / (b.max[0] - b.min[0]), h / (b.max[1] - b.min[1]));
    // Dropping points closer than a printer can show keeps previews quick.
    const scaled = this.keep(this.keep(raw.scale(k)).simplify(0.02));
    return this.move2(scaled, (-k * (b.min[0] + b.max[0])) / 2, -k * b.min[1]);
  }

  // ---- solids ----
  extrude(s: CrossSection, height: number, z = 0): Manifold { return this.move(this.keep(s.extrude(height)), 0, 0, z); }
  /** Extrude with a small bevel on the plate side, so the first layer doesn't bulge out. */
  slab(s: CrossSection, height: number, bevel = 0.4): Manifold {
    return this.join([this.extrude(this.grow(s, -bevel), height), this.extrude(this.grow(s, -bevel / 2), height - bevel / 2, bevel / 2), this.extrude(s, height - bevel, bevel)]);
  }
  taper(s: CrossSection, height: number, topScale: number, twistDegrees = 0): Manifold {
    return this.keep(s.extrude(height, Math.max(1, Math.ceil(height / 2)), twistDegrees, [topScale, topScale]));
  }
  cone(h: number, r1: number, r2: number, at: Vec3 = [0, 0, 0], sides = 96): Manifold { return this.move(this.keep(this.wasm.Manifold.cylinder(h, r1, r2, sides)), ...at); }
  box(x: number, y: number, z: number, w: number, d: number, h: number): Manifold { return this.move(this.keep(this.wasm.Manifold.cube([w, d, h])), x, y, z); }
  join(list: Manifold[]): Manifold { return this.keep(this.wasm.Manifold.union(list)); }
  cut(a: Manifold, ...b: Manifold[]): Manifold { return b.length ? this.keep(a.subtract(this.join(b))) : a; }
  move(m: Manifold, x: number, y: number, z: number): Manifold { return this.keep(m.translate([x, y, z])); }
  turn(m: Manifold, x: number, y: number, z: number): Manifold { return this.keep(m.rotate([x, y, z])); }
}
