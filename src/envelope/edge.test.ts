import { describe, it, expect } from "vitest";
import { RULES } from "../rules/table";
import { type Pt } from "../geometry/areas";
import { envelope, type RoadEdge, type AssumedRules } from "./envelope";

// Each case has a hand-computed expectation. Setbacks (VERIFIED S01–S03): 2 m up to 9 m wall height, 3 m up to 23 m,
// 6 m from 23 m. Office solid walls: 0.5 m up to 15 m (G8 design call). Floor-to-floor 3.2 m. Height cap 80 m. FAR 7.
// Floor tops: 3.2, 6.4 (s=2); 9.6 .. 22.4 (s=3); 25.6 onward (s=6).

const rect = (w: number, h: number): Pt[] => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
];

describe("edge cases: rectangles", () => {
  // 10 x 10 m condo, no road. Footprint = (10 − 2s)², s = 2 for floors 0-1, 3 for floors 2-6, 6 from floor 7 (empty).
  // Areas: 36, 36, 16, 16, 16, 16, 16. FAR budget 700 m² → all 7 floors fit. GFA = 72 + 80 = 152 m².
  it("10 x 10 m condo, no road: 7 floors, GFA 152 m²", () => {
    const e = envelope(rect(10, 10), [], "condo", RULES);
    expect(e.floors).toHaveLength(7);
    expect(e.gfaM2).toBeCloseTo(152, 6);
  });

  // Office: solid 0.5 m walls up to 15 m (floors 0-3 → footprint 9 × 9 = 81 each), then 3 m (floors 4-6 → 4 × 4 = 16 each).
  // GFA = 4 × 81 + 3 × 16 = 324 + 48 = 372 m², 7 floors.
  it("same plot as office (solid walls to 15 m): 7 floors, GFA 372 m²", () => {
    const e = envelope(rect(10, 10), [], "office", RULES);
    expect(e.floors).toHaveLength(7);
    expect(e.gfaM2).toBeCloseTo(372, 6);
  });
});

describe("edge cases: tiny lot near 100 m² with a narrow soi", () => {
  // 10 x 10 m (100 m²). Bottom edge is a road of width W. Road base (verified F02, listed building, W < 10):
  // 6 − W/2 from the boundary. Sky plane (K01): h/2 − W. Road setback r = max(base, sky).
  // 3 m soi: base 4.5. Floors 0-1: s = 2, r = 4.5 → x ∈ [2, 8], y ∈ [4.5, 8] → 21 m² each.
  // Floors 2-3: s = 3, r = 4.5 → x ∈ [3, 7], y ∈ [4.5, 7] → 10 m² each.
  // Floor 4 (top 16): r = max(4.5, 5) = 5 → 8 m². Floor 5 (top 19.2): r = 6.6 → y ∈ [6.6, 7] → 1.6 m².
  // Floor 6 (top 22.4): r = 8.2 > 7 → empty.
  // GFA = 21 + 21 + 10 + 10 + 8 + 1.6 = 71.6 m², 6 floors, ground footprint 21 m².
  const soi: RoadEdge[] = [{ edgeIndex: 0, widthM: 3 }];
  it("3 m soi: 6 floors, GFA 71.6 m², ground footprint 21 m²", () => {
    const e = envelope(rect(10, 10), soi, "condo", RULES);
    expect(e.floors).toHaveLength(6);
    expect(e.gfaM2).toBeCloseTo(71.6, 6);
    expect(e.floors[0].areaM2).toBeCloseTo(21, 6);
  });

  // Base is 6 − W/2, so a narrower road sets back further. 2 m: base 5 → 56 m². 4 m: base 4 → 89.6 m².
  it("2 m soi: 5 floors, GFA 56 m²; 4 m soi: 6 floors, GFA 89.6 m² (narrower road, bigger setback, less GFA)", () => {
    const two = envelope(rect(10, 10), [{ edgeIndex: 0, widthM: 2 }], "condo", RULES);
    expect(two.floors).toHaveLength(5);
    expect(two.gfaM2).toBeCloseTo(56, 6);
    const four = envelope(rect(10, 10), [{ edgeIndex: 0, widthM: 4 }], "condo", RULES);
    expect(four.floors).toHaveLength(6);
    expect(four.gfaM2).toBeCloseTo(89.6, 6);
  });
});

describe("edge cases: triangle", () => {
  // Right triangle, legs 30 m, area 450 m². All sides open, no road. Inradius r0 = 30 − 15√2 = 8.7868.
  // Erosion by s is similar with scale (r0 − s)/r0, so the area is 450 × ((r0 − s)/r0)².
  //   s = 2: ratio 0.772385 → 268.42 m² (floors 0-1).   s = 3: ratio 0.658590 → 195.18 m² (floors 2-6).
  //   s = 6: ratio 0.317147 → 45.26 m² (floors 7 onward; the triangle never empties).
  // Height cap 80 m → 25 floors. FAR budget 3150 m². GFA = 2 × 268.42 + 5 × 195.18 + 18 × 45.26 = 2327.4 m².
  const tri: Pt[] = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 30 }];
  it("footprint ≈ 268.42 m² on the ground floor", () => {
    const e = envelope(tri, [], "condo", RULES);
    expect(Math.abs(e.floors[0].areaM2 - 268.42)).toBeLessThan(0.5);
  });

  it("25 floors (the 80 m cap binds) and GFA ≈ 2327.4 m²", () => {
    const e = envelope(tri, [], "condo", RULES);
    expect(e.floors).toHaveLength(25);
    expect(Math.abs(e.gfaM2 - 2327.4)).toBeLessThan(1);
  });
});

describe("edge cases: L-shape", () => {
  // L: 20 x 20 m minus a 10 x 10 m notch (300 m²). No road.
  // Floors 0-1 (s = 2): erosion by 2 = 160 − π ≈ 156.858 m² each.
  // Floors 2-6 (s = 3): erosion by 3 = 105 − 9π/4 ≈ 97.931 m² each.
  // Floor 7 (s = 6): the 12 m total setback exceeds the 10 m arms, so the footprint is empty.
  // GFA = 2 × 156.858 + 5 × 97.931 = 803.37 m², 7 floors.
  const L: Pt[] = [
    { x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 20 }, { x: 0, y: 20 },
  ];
  it("footprint ≈ 156.858 m² on the ground floor", () => {
    const e = envelope(L, [], "condo", RULES);
    expect(Math.abs(e.floors[0].areaM2 - (160 - Math.PI))).toBeLessThan(0.5);
  });

  it("7 floors and GFA ≈ 803.37 m²", () => {
    const e = envelope(L, [], "condo", RULES);
    expect(e.floors).toHaveLength(7);
    expect(Math.abs(e.gfaM2 - 803.37)).toBeLessThan(1);
  });
});

describe("edge cases: high-rise threshold at and just below 23 m", () => {
  // Only the height cap is binding here: FAR is raised so it cannot bind. Floor-to-floor 3.2 m.
  // Cap 23 m → floor(23 / 3.2) = 7 floors, top 22.4 m. Cap 22.99 m → also 7 floors.
  // Cap 22.39 m → 6 floors, top 19.2 m. Floor 6 (top 22.4 m) is still below 23 m, so its side setback is 3 m.
  const plot = rect(40, 30);
  const roads: RoadEdge[] = [{ edgeIndex: 0, widthM: 12 }];
  const withCap = (cap: number): AssumedRules => ({ ...RULES, HEIGHT_CAP_M: cap, FAR_MAX: 100 }) as unknown as AssumedRules;

  it("cap 23 m: 7 floors, top 22.4 m", () => {
    const e = envelope(plot, roads, "condo", withCap(23));
    expect(e.floors).toHaveLength(7);
    expect(e.heightM).toBeCloseTo(22.4, 9);
  });

  it("cap 22.99 m (just below 23): still 7 floors", () => {
    expect(envelope(plot, roads, "condo", withCap(22.99)).floors).toHaveLength(7);
  });

  it("cap 22.39 m (below the 7th floor): 6 floors, top 19.2 m", () => {
    const e = envelope(plot, roads, "condo", withCap(22.39));
    expect(e.floors).toHaveLength(6);
    expect(e.heightM).toBeCloseTo(19.2, 9);
  });
});
