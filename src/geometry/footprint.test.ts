import { describe, it, expect } from "vitest";
import { area, edges, type Pt } from "./areas";
import { setbackFootprint, type FootprintPolygon } from "./footprint";

const totalArea = (fp: FootprintPolygon[]) =>
  fp.reduce((s, p) => s + area(p.outer) - p.holes.reduce((h, r) => h + area(r), 0), 0);

// Distance from point p to segment ab.
function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// 10 x 10 m square minus 5 x 5 m top-right corner. Arms are only 5 m wide.
const lSmall: Pt[] = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 5 },
  { x: 5, y: 5 },
  { x: 5, y: 10 },
  { x: 0, y: 10 },
];

// 20 x 20 m square minus 10 x 10 m top-right corner. Arms are 10 m wide.
const lBig: Pt[] = [
  { x: 0, y: 0 },
  { x: 20, y: 0 },
  { x: 20, y: 10 },
  { x: 10, y: 10 },
  { x: 10, y: 20 },
  { x: 0, y: 20 },
];

describe("setbackFootprint", () => {
  it("rectangle with 3 m on every edge leaves a 4 x 4 m core", () => {
    const sq: Pt[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(totalArea(setbackFootprint(sq, [3, 3, 3, 3]))).toBeCloseTo(16, 6);
  });

  it("concave L plot (arms 5 m wide) with 3 m on every edge leaves nothing", () => {
    // Each arm is 5 m wide, which is less than the 6 m taken by two 3 m setbacks.
    expect(setbackFootprint(lSmall, [3, 3, 3, 3, 3, 3])).toEqual([]);
  });

  it("concave L plot (arms 10 m wide): 3 m setback follows the notch, area 105 - 9π/4", () => {
    // Hand calculation: the erosion of the L by 3 m equals [3,17]² minus the 3 m neighbourhood of the notch.
    // The notch neighbourhood inside [3,17]² is 70 + 21 + 9π/4 m². So area = 196 - 91 - 9π/4 = 105 - 9π/4 ≈ 97.931.
    const fp = setbackFootprint(lBig, [3, 3, 3, 3, 3, 3]);
    expect(totalArea(fp)).toBeCloseTo(105 - (9 * Math.PI) / 4, 1);
  });

  it("concave L plot: every footprint vertex is at least 3 m from every plot edge", () => {
    const fp = setbackFootprint(lBig, [3, 3, 3, 3, 3, 3]);
    const plotEdges = edges(lBig);
    for (const poly of fp) {
      for (const v of poly.outer) {
        const d = Math.min(...plotEdges.map((e) => distToSegment(v, e.a, e.b)));
        expect(d).toBeGreaterThanOrEqual(3 - 1e-9);
      }
    }
  });

  it("zero setbacks return the plot unchanged", () => {
    const fp = setbackFootprint(lBig, [0, 0, 0, 0, 0, 0]);
    expect(fp).toHaveLength(1);
    expect(area(fp[0].outer)).toBeCloseTo(300, 9);
  });

  it("rejects a setback list that does not match the edge count", () => {
    expect(() => setbackFootprint(lBig, [3, 3])).toThrow();
  });

  it("rejects negative or non-finite setbacks", () => {
    expect(() => setbackFootprint(lBig, [3, -1, 3, 3, 3, 3])).toThrow();
    expect(() => setbackFootprint(lBig, [3, NaN, 3, 3, 3, 3])).toThrow();
  });
});
