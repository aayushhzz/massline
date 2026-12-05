import { describe, it, expect } from "vitest";
import { ASSUMED_RULES } from "../rules/table";
import { type Pt } from "../geometry/areas";
import { envelope, type RoadEdge, type AssumedRules } from "./envelope";

// Each case has a hand-computed expectation. Setbacks: open wall 2 m (condo), solid wall 1 m (office).
// Floor-to-floor 3.2 m. Height cap 80 m. FAR 5 unless stated.

const rect = (w: number, h: number): Pt[] => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
];

describe("edge cases: rectangles", () => {
  it("10 x 10 m condo, no road: footprint 6 x 6 = 36 m², FAR budget 500 m² → 13 floors (468 m²)", () => {
    const e = envelope(rect(10, 10), [], "condo", ASSUMED_RULES);
    expect(e.floors).toHaveLength(13);
    expect(e.gfaM2).toBeCloseTo(468, 6);
  });

  it("same plot as office (solid 1 m walls): footprint 8 x 8 = 64 m² → 7 floors (448 m²)", () => {
    const e = envelope(rect(10, 10), [], "office", ASSUMED_RULES);
    expect(e.floors).toHaveLength(7);
    expect(e.gfaM2).toBeCloseTo(448, 6);
  });
});

describe("edge cases: tiny lot near 100 m² with a narrow soi", () => {
  // 10 x 10 m (100 m²). Bottom edge is a 3 m soi. Road base 4 m (width ≤ 10 m).
  // Floor tops 3.2, 6.4, 9.6, 12.8 → road setback 4 m → footprint 6 x 4 = 24 m² each.
  // Top 16 m → sky plane 6 m → 6 x 2 = 12 m². Top 19.2 m → setback 9.2 m > 8 m → empty.
  // GFA = 4 × 24 + 12 = 108 m², 5 floors.
  const soi: RoadEdge[] = [{ edgeIndex: 0, widthM: 3 }];
  it("3 m soi: 5 floors, GFA 108 m², ground footprint 24 m²", () => {
    const e = envelope(rect(10, 10), soi, "condo", ASSUMED_RULES);
    expect(e.floors).toHaveLength(5);
    expect(e.gfaM2).toBeCloseTo(108, 6);
    expect(e.floors[0].areaM2).toBeCloseTo(24, 6);
  });

  it("2 m and 4 m soi give the same result (both fall in the ≤ 10 m band)", () => {
    for (const w of [2, 4]) {
      const e = envelope(rect(10, 10), [{ edgeIndex: 0, widthM: w }], "condo", ASSUMED_RULES);
      expect(e.gfaM2).toBeCloseTo(108, 6);
    }
  });
});

describe("edge cases: triangle", () => {
  // Right triangle, legs 30 m, area 450 m². All sides open (2 m), no road.
  // Inradius r0 = 30 − 15√2 = 8.7868. Erosion by 2 m is similar with scale (r0 − 2)/r0 = 0.772385.
  // Footprint = 450 × 0.772385² ≈ 268.42 m². FAR budget 2250 m² → floor(2250 / 268.42) = 8 floors.
  const tri: Pt[] = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 30 }];
  it("footprint ≈ 268.42 m² and 8 floors", () => {
    const e = envelope(tri, [], "condo", ASSUMED_RULES);
    expect(e.floors[0].areaM2).toBeCloseTo(268.42, 0);
    expect(e.floors).toHaveLength(8);
  });
});

describe("edge cases: L-shape", () => {
  // L: 20 x 20 m minus a 10 x 10 m notch (300 m²). Open walls 2 m, no road.
  // Erosion by 2 m = [2,18]² minus the 2 m neighbourhood of the notch [10,18]²: 256 − (96 + π) = 160 − π ≈ 156.858 m².
  // FAR budget 1500 m² → floor(1500 / 156.858) = 9 floors.
  const L: Pt[] = [
    { x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 20 }, { x: 0, y: 20 },
  ];
  it("footprint ≈ 156.858 m² and 9 floors", () => {
    const e = envelope(L, [], "condo", ASSUMED_RULES);
    expect(e.floors[0].areaM2).toBeCloseTo(160 - Math.PI, 0);
    expect(e.floors).toHaveLength(9);
  });
});

describe("edge cases: high-rise threshold at and just below 23 m", () => {
  // Only the height cap is binding here: FAR is raised so it cannot bind. Floor-to-floor 3.2 m.
  // Cap 23 m → floor(23 / 3.2) = 7 floors, top 22.4 m. Cap 22.99 m → also 7 floors.
  // Cap 22.39 m → 6 floors, top 19.2 m.
  const plot = rect(40, 30);
  const roads: RoadEdge[] = [{ edgeIndex: 0, widthM: 12 }];
  const withCap = (cap: number): AssumedRules => ({ ...ASSUMED_RULES, HEIGHT_CAP_M: cap, FAR: 100 }) as unknown as AssumedRules;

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
