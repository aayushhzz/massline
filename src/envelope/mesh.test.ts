import { describe, it, expect } from "vitest";
import { area, type Pt } from "../geometry/areas";
import { triangulate, appendPrism, type Mesh } from "./mesh";

const L: Pt[] = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 5 },
  { x: 5, y: 5 },
  { x: 5, y: 10 },
  { x: 0, y: 10 },
];

const triArea = (ring: Pt[], tris: [number, number, number][]) =>
  tris.reduce((s, [a, b, c]) => {
    const [p, q, r] = [ring[a], ring[b], ring[c]];
    return s + Math.abs((q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y)) / 2;
  }, 0);

describe("triangulate", () => {
  it("unit square becomes 2 triangles of total area 1", () => {
    const sq: Pt[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const tris = triangulate(sq);
    expect(tris).toHaveLength(2);
    expect(triArea(sq, tris)).toBeCloseTo(1, 12);
  });

  it("concave L (area 75) gives 4 triangles covering exactly the plot", () => {
    const tris = triangulate(L);
    expect(tris).toHaveLength(4);
    expect(triArea(L, tris)).toBeCloseTo(75, 9);
  });

  it("accepts clockwise input and still covers the plot", () => {
    const cw = [...L].reverse();
    expect(triArea(cw, triangulate(cw))).toBeCloseTo(75, 9);
  });
});

describe("appendPrism", () => {
  it("unit square prism 2 m tall: top z is 2, 8 wall triangles plus 2 cap triangles", () => {
    const m: Mesh = { positions: [], indices: [] };
    const sq: Pt[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    appendPrism(m, sq, 0, 2);
    const zs = m.positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs)).toBe(2);
    expect(m.indices.length / 3).toBe(8 + 2);
    expect(m.indices.every((i) => i >= 0 && i < m.positions.length / 3)).toBe(true);
  });

  it("skips degenerate rings", () => {
    const m: Mesh = { positions: [], indices: [] };
    appendPrism(m, [{ x: 0, y: 0 }, { x: 1, y: 0 }], 0, 3);
    expect(m.positions).toHaveLength(0);
    expect(area([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }])).toBe(0);
  });
});
