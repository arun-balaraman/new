/** Volume (mm³), surface area (mm²) and size (mm) of an STL file, binary or ASCII. Runs in the browser. */
export type MeshStats = { volume: number; area: number; size: [number, number, number]; triangles: number };

export function stlStats(buf: ArrayBuffer): MeshStats | null {
  const dv = new DataView(buf);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let volume = 0, area = 0, n = 0;
  const tri = (a: number[], b: number[], c: number[]) => {
    for (const v of [a, b, c]) for (let i = 0; i < 3; i++) { if (v[i] < min[i]) min[i] = v[i]; if (v[i] > max[i]) max[i] = v[i]; }
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
    n++;
  };
  const count = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
  if (buf.byteLength >= 84 && 84 + count * 50 === buf.byteLength) {
    for (let i = 0; i < count; i++) {
      const o = 84 + i * 50 + 12;
      const v = (k: number) => [dv.getFloat32(o + k * 12, true), dv.getFloat32(o + k * 12 + 4, true), dv.getFloat32(o + k * 12 + 8, true)];
      tri(v(0), v(1), v(2));
    }
  } else {
    const text = new TextDecoder().decode(buf);
    if (!/^\s*solid/.test(text)) return null;
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    const vs: number[][] = [];
    for (let m; (m = re.exec(text));) vs.push([+m[1], +m[2], +m[3]]);
    for (let i = 0; i + 2 < vs.length; i += 3) tri(vs[i], vs[i + 1], vs[i + 2]);
  }
  if (!n || !Number.isFinite(volume)) return null;
  return { volume: Math.abs(volume), area, triangles: n, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}
