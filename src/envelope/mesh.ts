import { area, signedArea, openRing, type Pt } from "../geometry/areas";

// Triangle mesh for the 3D view: flat positions [x, y, z, ...] in metres and triangle indices.
export type Mesh = { positions: number[]; indices: number[] };

// Ear-clipping triangulation of a simple polygon (no holes). Returns index triples into `ring`.
// shortcut: O(n^3) ear search, fine for plots up to a few hundred vertices, upgrade if plots get larger.
export function triangulate(ring: Pt[]): [number, number, number][] {
  const r = openRing(ring);
  const n = r.length;
  if (n < 3) throw new Error("triangulate needs at least 3 vertices");
  // Work on counter-clockwise order; keep original indices.
  const ccw = signedArea(r) > 0;
  const idx = Array.from({ length: n }, (_, i) => (ccw ? i : n - 1 - i));
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const inTri = (p: Pt, a: Pt, b: Pt, c: Pt) =>
    cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  const out: [number, number, number][] = [];
  let v = idx.slice();
  let guard = 0;
  while (v.length > 3 && guard++ < n * n) {
    const m = v.length;
    let clipped = false;
    for (let i = 0; i < m; i++) {
      const ia = v[(i + m - 1) % m];
      const ib = v[i];
      const ic = v[(i + 1) % m];
      const A = r[ia], B = r[ib], C = r[ic];
      if (cross(A, B, C) <= 0) continue; // reflex or degenerate
      const blocked = v.some((j) => {
        if (j === ia || j === ib || j === ic) return false;
        return inTri(r[j], A, B, C);
      });
      if (blocked) continue;
      out.push([ia, ib, ic]);
      v = v.filter((_, k) => k !== i);
      clipped = true;
      break;
    }
    if (!clipped) throw new Error("triangulate: polygon is not simple");
  }
  if (v.length === 3) out.push([v[0], v[1], v[2]]);
  return out;
}

// Prism of a polygon from z0 to z1: side walls plus a top cap. Holes are not supported.
// shortcut: no holes and no bottom cap, since stacked floors cover the bottom and the view is shaded only.
export function appendPrism(mesh: Mesh, ring: Pt[], z0: number, z1: number): void {
  const r = openRing(ring);
  if (r.length < 3) return;
  if (area(r) === 0) return;
  const base = mesh.positions.length / 3;
  for (const p of r) mesh.positions.push(p.x, p.y, z0);
  for (const p of r) mesh.positions.push(p.x, p.y, z1);
  const n = r.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const b0 = base + i, b1 = base + j, t0 = base + n + i, t1 = base + n + j;
    mesh.indices.push(b0, b1, t1, b0, t1, t0);
  }
  for (const [a, b, c] of triangulate(r)) {
    mesh.indices.push(base + n + a, base + n + b, base + n + c);
  }
}
