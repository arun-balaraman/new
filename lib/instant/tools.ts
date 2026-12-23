/**
 * The instant design tools: what each one asks for and how it builds the model.
 * Plain formulas, no AI, so a design takes a fraction of a second and costs nothing to make.
 *
 * Every tool follows the shop's print rules: flat on the plate, no supports (overhangs up to
 * 45°, short bridges), walls of at least 1.2 mm, raised text of at least 0.6 mm.
 */
import type { Manifold, Vec2 } from "manifold-3d";
import { DesignError, FONTS, type Engine, type FontId } from "./engine";

export type Field =
  | { key: string; label: string; type: "text"; default: string; maxLength: number; hint?: string }
  | { key: string; label: string; type: "range"; default: number; min: number; max: number; step: number; unit: string; hint?: string }
  | { key: string; label: string; type: "select"; default: string; options: { value: string; label: string }[]; hint?: string }
  | { key: string; label: string; type: "toggle"; default: boolean; hint?: string };
export type Params = Record<string, string | number | boolean>;

/** A printable piece. Parts that share a `group` print as one object (e.g. raised letters on a plate). */
export type BuiltPart = { name: string; group: string; solid: Manifold };

export type Tool = {
  id: string;
  name: string;
  blurb: string;
  /** Words in a customer's idea that point to this tool (see match.ts). */
  words: string[];
  fields: Field[];
  /** One line about the finished design, used as its title and description. */
  describe(p: Params): string;
  /** Print advice that goes in print_settings.txt and the note to the customer. */
  advice: string;
  /** For designs that print on their side: how the live view turns them to stand the way they're used, in degrees. */
  stand?: { roll: number; yaw: number };
  build(e: Engine, p: Params): BuiltPart[];
};

const range = (key: string, label: string, def: number, min: number, max: number, step = 1, unit = "mm", hint?: string): Field =>
  ({ key, label, type: "range", default: def, min, max, step, unit, hint });
const font = (def: FontId): Field => ({ key: "font", label: "Lettering", type: "select", default: def, options: FONTS });
const n = (p: Params, k: string) => p[k] as number;
const s = (p: Params, k: string) => p[k] as string;

/** Space between separate pieces on the plate. */
const GAP = 8;
/** Usable width of the 256 mm build plate. */
const PLATE = 250;

const SCREW_R = 2.25; // 4 mm (8 g) screw, with clearance
const HEAD_R = 4.4;

/** Screw hole along +x from x = 0 to `depth`, with a countersink at the far end. */
function screw(e: Engine, depth: number, y: number, z: number): Manifold {
  const hole = e.cone(depth + 2, SCREW_R, SCREW_R, [0, 0, -1], 48);
  const sink = e.cone(HEAD_R - SCREW_R + 0.01, SCREW_R, HEAD_R, [0, 0, depth - (HEAD_R - SCREW_R)], 48);
  const clear = e.cone(60, HEAD_R, HEAD_R, [0, 0, depth], 48);
  return e.move(e.turn(e.join([hole, sink, clear]), 0, 90, 0), 0, y, z);
}

const nameSign: Tool = {
  id: "name-sign", name: "Name sign",
  blurb: "A two-colour name or word on a backing, for a desk, shelf or bedroom door.",
  words: ["name sign", "name plate", "nameplate", "desk sign", "door sign", "name tag for door", "sign", "name"],
  fields: [
    { key: "text", label: "Name or word", type: "text", default: "Charlie", maxLength: 16 },
    font("pacifico"),
    range("width", "Width", 150, 70, 240, 5),
    { key: "stand", label: "Add a desk stand", type: "toggle", default: true, hint: "A slotted foot, printed next to the sign." },
  ],
  describe: (p) => `Name sign "${s(p, "text")}", ${n(p, "width")} mm wide${p.stand ? ", with a desk stand" : ""}`,
  advice: "Prints flat with no supports. Change colour where the raised letters start (3 mm up) for a two-colour sign. If you added the stand, the sign pushes into the slot.",
  build(e, p) {
    const w = n(p, "width"), t = 3, margin = Math.max(2.5, w * 0.025);
    const letters = e.text(s(p, "text"), s(p, "font") as FontId, w - 2 * margin, w * 0.45);
    let plate = e.connect(letters, margin);
    const b = plate.bounds(), width = b.max[0] - b.min[0], cx = (b.min[0] + b.max[0]) / 2;
    const parts: BuiltPart[] = [];
    if (p.stand) {
      // A straight tab along the bottom drops into the foot.
      const tabW = Math.max(24, width * 0.6), tabH = 8, deep = 6;
      plate = e.outline(e.join2([plate, e.rect(cx - tabW / 2, b.min[1] - deep, tabW, tabH + deep)]));
      const footW = tabW + 10, footD = Math.max(26, (b.max[1] - b.min[1]) * 0.5), footH = deep + 3;
      const y = b.min[1] - deep - GAP - footD;
      const foot = e.cut(
        e.slab(e.rect(cx - footW / 2, y, footW, footD, 5), footH),
        e.box(cx - tabW / 2 - 0.2, y + footD / 2 - (t + 0.3) / 2, 3, tabW + 0.4, t + 0.3, footH),
      );
      parts.push({ name: "Stand", group: "Stand", solid: foot });
    }
    return [
      { name: "Backing", group: "Sign", solid: e.slab(plate, t) },
      { name: "Letters", group: "Sign", solid: e.extrude(letters, 2, t) },
      ...parts,
    ];
  },
};

const keyring: Tool = {
  id: "keyring", name: "Keyring tag",
  blurb: "A name, team or bag tag with raised letters and a hole for a split ring.",
  words: ["keyring", "key ring", "keychain", "key chain", "bag tag", "luggage tag", "key tag", "tag", "zip pull"],
  fields: [
    { key: "text", label: "Text", type: "text", default: "Mia", maxLength: 14 },
    font("fredoka"),
    range("width", "Length", 60, 35, 100),
    { key: "shape", label: "Shape", type: "select", default: "outline", options: [{ value: "outline", label: "Follows the letters" }, { value: "tag", label: "Rounded tag" }] },
  ],
  describe: (p) => `Keyring tag "${s(p, "text")}", ${n(p, "width")} mm long`,
  advice: "Prints flat with no supports. PETG is tougher than PLA on a set of keys. Use 4 walls. The hole fits a standard split ring.",
  build(e, p) {
    const w = n(p, "width"), t = 3, ring = 5, hole = 2.5; // 5 mm wide hole
    const textW = w - 2 * ring - 4;
    const letters = e.text(s(p, "text"), s(p, "font") as FontId, textW, 24);
    const b = letters.bounds(), h = b.max[1];
    const plate = p.shape === "tag"
      ? e.rect(b.min[0] - 4, -4, b.max[0] - b.min[0] + 8, h + 8, 5)
      : e.connect(letters, 2.2);
    const pb = plate.bounds();
    // The ring tab overlaps the plate, and a short neck keeps it joined next to thin letters.
    const c: Vec2 = [pb.min[0] - ring + 2.4, h / 2];
    const neck = e.rect(c[0], c[1] - 3.5, Math.min(12, (pb.max[0] - pb.min[0]) / 2) + ring, 7);
    const body = e.cut2(e.outline(e.join2([plate, e.circle(ring, c), neck])), e.circle(hole, c));
    return [
      { name: "Tag", group: "Keyring", solid: e.slab(body, t) },
      { name: "Letters", group: "Keyring", solid: e.extrude(e.cut2(letters, e.circle(hole + 0.8, c)), 1, t) },
    ];
  },
};

const coaster: Tool = {
  id: "coaster", name: "Coaster",
  blurb: "A round or square coaster with a raised rim and your initial, name or house number.",
  words: ["coaster", "drink mat", "cup mat", "mug mat"],
  fields: [
    { key: "text", label: "Letter or word", type: "text", default: "A", maxLength: 10 },
    font("lobster"),
    range("size", "Size", 95, 80, 120),
    { key: "shape", label: "Shape", type: "select", default: "round", options: [{ value: "round", label: "Round" }, { value: "square", label: "Square" }] },
  ],
  describe: (p) => `${p.shape === "round" ? "Round" : "Square"} coaster "${s(p, "text")}", ${n(p, "size")} mm`,
  advice: "Prints flat with no supports. Change colour at 3 mm for a second colour on the rim and lettering. Use PETG for hot mugs, because PLA softens.",
  build(e, p) {
    const d = n(p, "size"), t = 3, rim = 3;
    const shape = (inset: number) => p.shape === "round" ? e.circle(d / 2 - inset) : e.rect(-d / 2 + inset, -d / 2 + inset, d - 2 * inset, d - 2 * inset, 10 - inset);
    const fit = p.shape === "round" ? d * 0.62 : d * 0.7;
    const letters = e.text(s(p, "text"), s(p, "font") as FontId, fit, fit * 0.85);
    const h = letters.bounds().max[1];
    return [
      { name: "Base", group: "Coaster", solid: e.slab(shape(0), t) },
      { name: "Rim and lettering", group: "Coaster", solid: e.extrude(e.join2([e.cut2(shape(0), shape(rim)), e.move2(letters, 0, -h / 2)]), 1.2, t) },
    ];
  },
};

const wallHook: Tool = {
  id: "wall-hook", name: "Wall hook", stand: { roll: 0, yaw: -90 },
  blurb: "A strong screw-on hook for coats, bags, headphones or towels.",
  words: ["wall hook", "coat hook", "bag hook", "towel hook", "headphone hook", "hook", "hanger"],
  fields: [
    range("reach", "How far it sticks out", 40, 20, 80),
    range("width", "Width", 24, 16, 50),
    range("lip", "Height of the tip", 18, 8, 35, 1, "mm", "Taller holds thicker straps."),
  ],
  describe: (p) => `Wall hook, ${n(p, "reach")} mm deep and ${n(p, "width")} mm wide, two screw holes`,
  advice: "Print it on its side, as it comes, so the layers run along the hook and it stays strong. No supports. Use 5 walls and 30% infill. Fits two 4 mm countersunk screws.",
  build(e, p) {
    const reach = n(p, "reach"), w = n(p, "width"), lip = n(p, "lip"), t = 6;
    // Side view: x = away from the wall, y = up the wall. Printed lying on its side.
    const low = 22, back = low + t + Math.max(lip, 14) + 22;
    const x0 = t / 2, x1 = reach - t / 2, r = Math.min(8, (x1 - x0) / 3);
    const arm: Vec2[] = [[x0, low]];
    for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2); arm.push([x1 - r + r * Math.cos(a), low + r + r * Math.sin(a)]); }
    arm.push([x1, low + Math.max(lip, r + 1)]);
    const fillet = e.polygon([[t - 1, low - 9], [t + 9, low], [t - 1, low + 1]]);
    const side = e.join2([e.rect(0, 0, t, back, 2), e.rect(0, 0, 2.5, back), e.stroke(arm, t), fillet]);
    // The bottom screw goes in under the arm, the top one above the tip, so a driver reaches both.
    const top = back - 9, bottom = 7;
    return [{ name: "Hook", group: "Hook", solid: e.cut(e.slab(side, w), screw(e, t, top, w / 2), screw(e, t, bottom, w / 2)) }];
  },
};

const storageBox: Tool = {
  id: "storage-box", name: "Storage box",
  blurb: "A box in your exact size, with dividers and a fitted lid if you want them.",
  words: ["storage box", "box", "organiser", "organizer", "drawer divider", "container", "tray", "case", "bin", "compartment"],
  fields: [
    range("length", "Inside length", 100, 20, 220),
    range("width", "Inside width", 70, 20, 200),
    range("height", "Inside height", 40, 10, 150),
    range("columns", "Sections across", 2, 1, 6, 1, ""),
    range("rows", "Sections deep", 1, 1, 6, 1, ""),
    { key: "lid", label: "Add a lid", type: "toggle", default: true },
  ],
  describe: (p) => `Storage box, ${n(p, "length")} × ${n(p, "width")} × ${n(p, "height")} mm inside, ${n(p, "columns") * n(p, "rows")} section${n(p, "columns") * n(p, "rows") === 1 ? "" : "s"}${p.lid ? ", with a lid" : ""}`,
  advice: "Prints with no supports. The lid prints upside down beside the box. If the lid is too tight or loose on your printer, scale the lid by half a percent.",
  build(e, p) {
    const L = n(p, "length"), W = n(p, "width"), H = n(p, "height"), cols = n(p, "columns"), rows = n(p, "rows");
    const wall = 2, floor = 1.6, div = 1.6, r = 4;
    if ((L - (cols - 1) * div) / cols < 8 || (W - (rows - 1) * div) / rows < 8) throw new DesignError("Those sections would be under 8 mm wide. Use fewer sections or a bigger box.");
    const outer = e.slab(e.rect(-wall, -wall, L + 2 * wall, W + 2 * wall, r + wall), H + floor);
    const inside = e.extrude(e.rect(0, 0, L, W, r), H + 1, floor);
    // Dividers stop below the top so the lid's lip clears them.
    const dh = H - (p.lid ? 4.5 : 0);
    const dividers = [
      ...Array.from({ length: cols - 1 }, (_, i) => e.box(((i + 1) * L) / cols - div / 2, -0.5, floor - 0.2, div, W + 1, dh + 0.2)),
      ...Array.from({ length: rows - 1 }, (_, i) => e.box(-0.5, ((i + 1) * W) / rows - div / 2, floor - 0.2, L + 1, div, dh + 0.2)),
    ];
    const shell = e.cut(outer, inside);
    const parts: BuiltPart[] = [{ name: "Box", group: "Box", solid: dividers.length ? e.join([shell, ...dividers]) : shell }];
    if (p.lid) {
      // Beside the box along its shorter side, so both fit on one plate.
      const clear = 0.25, beside = L < W, x = beside ? L + 2 * wall + GAP : 0, y = beside ? 0 : W + 2 * wall + GAP;
      if (Math.max(L, W) + 2 * wall > PLATE || Math.min(L, W) * 2 + 4 * wall + GAP > PLATE) throw new DesignError("That box is too big to print together with its lid. Turn the lid off, or make the box smaller.");
      const top = e.slab(e.rect(x - wall, y - wall, L + 2 * wall, W + 2 * wall, r + wall), 2);
      const lip = e.cut2(e.rect(x + clear, y + clear, L - 2 * clear, W - 2 * clear, r - clear), e.rect(x + clear + 1.6, y + clear + 1.6, L - 2 * clear - 3.2, W - 2 * clear - 3.2, Math.max(0.5, r - clear - 1.6)));
      parts.push({ name: "Lid", group: "Lid", solid: e.join([top, e.extrude(lip, 4, 1.9)]) });
    }
    return parts;
  },
};

const plantPot: Tool = {
  id: "plant-pot", name: "Plant pot",
  blurb: "A succulent or herb pot with drainage and a matching saucer, plain or twisted.",
  words: ["plant pot", "flower pot", "planter", "succulent", "pot", "herb pot", "cactus", "vase"],
  fields: [
    range("size", "Width at the top", 90, 50, 180),
    range("height", "Height", 80, 40, 180),
    { key: "style", label: "Style", type: "select", default: "twist", options: [{ value: "twist", label: "Twisted ribs" }, { value: "facet", label: "Faceted" }, { value: "smooth", label: "Smooth" }] },
    { key: "saucer", label: "Add a saucer", type: "toggle", default: true },
  ],
  describe: (p) => `${{ twist: "Twisted", facet: "Faceted", smooth: "Smooth" }[s(p, "style")]} plant pot, ${n(p, "size")} mm wide and ${n(p, "height")} mm tall${p.saucer ? ", with a saucer" : ""}`,
  advice: "Prints with no supports. PETG handles sun and water better than PLA. The holes in the base let water drain.",
  build(e, p) {
    const R = n(p, "size") / 2, H = n(p, "height"), style = s(p, "style");
    const top = 1, base = Math.max(0.68, 1 - (H * 0.8) / R), wall = 2.4, floor = 3; // walls lean out less than 45°
    const rb = R * base;
    const ring = (f: (a: number) => number, count: number): Vec2[] => Array.from({ length: count }, (_, i) => { const a = (i / count) * 2 * Math.PI; return [f(a) * Math.cos(a), f(a) * Math.sin(a)]; });
    const ribs = Math.max(12, Math.round(R / 3.2)), deep = 0.035;
    const outline = style === "twist" ? e.polygon(ring((a) => rb * (1 - deep + deep * Math.cos(ribs * a)), ribs * 12))
      : style === "facet" ? e.polygon(ring(() => rb, 8)) : e.polygon(ring(() => rb, 128));
    const outer = e.taper(outline, H, top / base, style === "twist" ? 50 : style === "facet" ? 22.5 : 0);
    // Inside is a plain cone that clears the narrowest part of the outside.
    const inner = style === "twist" ? 1 - 2 * deep : style === "facet" ? Math.cos(Math.PI / 8) : 1;
    const at = (z: number) => (rb + ((R - rb) * z) / H) * inner - wall;
    const hollow = e.cone(H - floor + 1, at(floor), at(H + 1), [0, 0, floor]);
    const holeR = Math.min(4, rb / 8), around = rb * 0.45;
    const drains = [e.cone(floor + 2, holeR, holeR, [0, 0, -1], 32), ...[0, 1, 2, 3].map((i) => e.cone(floor + 2, holeR, holeR, [around * Math.cos((i * Math.PI) / 2), around * Math.sin((i * Math.PI) / 2), -1], 32))];
    const parts: BuiltPart[] = [{ name: "Pot", group: "Pot", solid: e.cut(outer, hollow, ...drains) }];
    if (p.saucer) {
      const sr = rb + 7, h = 12, lean = 4;
      // On the diagonal, so big pots still leave room for the saucer.
      const x = (R + GAP + sr + lean) * Math.SQRT1_2, y = x;
      if (R + x + sr + lean > PLATE) throw new DesignError("That pot is too big to print together with its saucer. Turn the saucer off, or make the pot smaller.");
      const dish = e.cut(e.cone(h, sr, sr + lean, [x, y, 0]), e.cone(h, sr - wall, sr - wall + lean, [x, y, 2.4]));
      // Three low bars lift the pot so water can run out.
      const bars = [0, 60, 120].map((a) => e.move(e.turn(e.box(-rb * 0.7, -1, 0, rb * 1.4, 2, 1.6), 0, 0, a), x, y, 2.2));
      parts.push({ name: "Saucer", group: "Saucer", solid: e.join([dish, ...bars]) });
    }
    return parts;
  },
};

const phoneStand: Tool = {
  id: "phone-stand", name: "Phone stand", stand: { roll: 0, yaw: 90 },
  blurb: "A sturdy desk stand for a phone or tablet, with a gap for the charging cable.",
  words: ["phone stand", "phone holder", "tablet stand", "ipad stand", "iphone stand", "phone dock", "mobile stand", "kindle stand", "phone"],
  fields: [
    range("width", "Width", 70, 40, 160),
    range("thickness", "Device thickness, with its case", 12, 7, 22),
    range("angle", "Lean", 65, 50, 75, 1, "°", "Higher is more upright."),
    range("back", "Back height", 90, 60, 140),
  ],
  describe: (p) => `Phone stand, ${n(p, "width")} mm wide, for devices up to ${n(p, "thickness")} mm thick`,
  advice: "Print it on its side, as it comes. No supports, and it's strongest that way. Use 4 walls and 20% infill.",
  build(e, p) {
    const w = n(p, "width"), gap = n(p, "thickness") + 1, a = (n(p, "angle") * Math.PI) / 180, back = n(p, "back"), t = 5;
    // Side view: x = towards the back, y = up. The device leans on the back rest and sits on a ledge
    // square to it, high enough for a cable plug underneath.
    const up: Vec2 = [Math.cos(a), Math.sin(a)], out: Vec2 = [-Math.sin(a), Math.cos(a)];
    const reach = gap + t, lift = 24;
    const seat: Vec2 = [0, lift + t / 2];
    const add = (q: Vec2, v: Vec2, k: number): Vec2 => [q[0] + v[0] * k, q[1] + v[1] * k];
    const lipBase = add(seat, out, reach), lipTop = add(lipBase, up, 12), top = add(seat, up, back);
    const floorY = t / 2, front: Vec2 = [lipBase[0], floorY], rear: Vec2 = [top[0] + 14, floorY];
    const side = e.join2([
      e.stroke([lipTop, lipBase, seat, top], t),
      e.stroke([seat, [Math.max(seat[0] - 6, front[0]), floorY]], t), // leg under the seat
      e.stroke([front, rear], t),
      e.stroke([add(seat, up, back * 0.62), rear], t), // brace behind
    ]);
    const body = e.slab(side, w);
    // Cable gap through the ledge: pointed at both ends so it prints without supports.
    const cw = Math.min(26, w * 0.45), half = Math.max(3.5, (gap - 3) / 2);
    const slot = e.polygon([[-half, -cw / 2 + half], [0, -cw / 2], [half, -cw / 2 + half], [half, cw / 2 - half], [0, cw / 2], [-half, cw / 2 - half]]);
    const tool = e.move(e.extrude(slot, 16), 0, 0, -8);
    // Tool axis along `up`, slot width along `out`, slot length across the stand.
    const placed = e.turn(e.turn(tool, -90, 0, 0), 0, 0, (n(p, "angle") - 90));
    const mid = add(seat, out, t / 2 + gap / 2);
    return [{ name: "Stand", group: "Stand", solid: e.cut(body, e.move(placed, mid[0], mid[1], w / 2)) }];
  },
};

const shelfBracket: Tool = {
  id: "shelf-bracket", name: "Shelf bracket", stand: { roll: 180, yaw: 90 },
  blurb: "An angle bracket with a solid web and screw holes, in the size you need.",
  words: ["shelf bracket", "angle bracket", "corner bracket", "bracket", "shelf support", "corner brace", "l bracket"],
  fields: [
    range("shelf", "Length under the shelf", 80, 40, 200),
    range("wall", "Length down the wall", 80, 40, 200),
    range("width", "Width", 28, 20, 50),
    range("thickness", "Thickness", 6, 4, 10),
  ],
  describe: (p) => `Shelf bracket, ${n(p, "shelf")} × ${n(p, "wall")} mm, ${n(p, "width")} mm wide`,
  advice: "Print it on its side, as it comes. No supports. Use PETG, 6 walls and 40% infill. For light shelves only: test it with weight before you rely on it, and keep it out of hot spots like a parked car.",
  build(e, p) {
    const S = n(p, "shelf"), W = n(p, "wall"), w = n(p, "width"), t = n(p, "thickness"), web = 5;
    const legs = e.join2([e.rect(0, 0, S, t), e.rect(0, 0, t, W), e.polygon([[t - 0.5, t - 0.5], [t + 8, t - 0.5], [t - 0.5, t + 8]])]);
    const brace = e.polygon([[1, 1], [S - 4, 1], [S - 4, t], [t, W - 4], [1, W - 4]]);
    const body = e.join([e.slab(legs, w), e.slab(brace, web)]);
    // Two screws in each leg, centred in the open width beside the web.
    const z = web + (w - web) / 2;
    const along = (len: number) => [t + 8 + HEAD_R + 2, len - 10].filter((v, i, all) => i === 0 || v - all[0] > 2 * HEAD_R + 2);
    const wallScrews = along(W).map((y) => screw(e, t, y, z));
    // The same screw, turned to run up through the shelf leg.
    const shelfScrews = along(S).map((x) => e.move(e.turn(screw(e, t, 0, 0), 0, 0, 90), x, 0, z));
    return [{ name: "Bracket", group: "Bracket", solid: e.cut(body, ...wallScrews, ...shelfScrews) }];
  },
};

export const TOOLS: Tool[] = [nameSign, keyring, storageBox, wallHook, phoneStand, plantPot, coaster, shelfBracket];
export const toolById = (id: string) => TOOLS.find((t) => t.id === id);

export const defaults = (tool: Tool): Params => Object.fromEntries(tool.fields.map((f) => [f.key, f.default]));

/** Turn anything (a URL, a request body) into valid settings: unknown keys dropped, numbers clamped. */
export function cleanParams(tool: Tool, raw: Record<string, unknown>): Params {
  return Object.fromEntries(tool.fields.map((f) => {
    const v = raw[f.key];
    if (f.type === "text") return [f.key, typeof v === "string" ? [...v.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ")].slice(0, f.maxLength).join("") : f.default];
    if (f.type === "toggle") return [f.key, v === undefined || v === null ? f.default : v === true || v === "true" || v === "1"];
    if (f.type === "select") return [f.key, f.options.some((o) => o.value === v) ? (v as string) : f.default];
    const num = v === undefined || v === null || v === "" ? NaN : Number(v);
    if (!Number.isFinite(num)) return [f.key, f.default];
    return [f.key, Math.min(f.max, Math.max(f.min, f.min + Math.round((num - f.min) / f.step) * f.step))];
  }));
}

/** A finished mesh, ready to show or save. Indexed triangles, millimetres, Z up. */
export type MeshPart = { name: string; group: string; vertices: Float32Array; triangles: Uint32Array; volume: number; area: number };

export async function buildDesign(e: Engine, tool: Tool, params: Params): Promise<MeshPart[]> {
  for (const f of tool.fields) if (f.type === "text" && !String(params[f.key]).trim()) throw new DesignError("Type at least one letter or number.");
  if (typeof params.font === "string") await e.needFont(params.font as FontId);
  try {
    return tool.build(e, params).map(({ name, group, solid }) => {
      if (solid.status() !== "NoError" || solid.isEmpty()) throw new DesignError("Those settings don't make a printable shape. Try changing one of them.");
      const m = solid.getMesh(), stride = m.numProp, count = m.vertProperties.length / stride;
      const vertices = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) vertices[i * 3 + k] = m.vertProperties[i * stride + k];
      return { name, group, vertices, triangles: new Uint32Array(m.triVerts), volume: solid.volume(), area: solid.surfaceArea() };
    });
  } finally { e.reset(); }
}

export function sizeOf(parts: { vertices: Float32Array }[]): [number, number, number] {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { vertices: v } of parts) for (let i = 0; i < v.length; i++) { const k = i % 3; if (v[i] < lo[k]) lo[k] = v[i]; if (v[i] > hi[k]) hi[k] = v[i]; }
  return [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
}
