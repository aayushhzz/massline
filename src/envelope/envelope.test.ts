import { describe, it, expect } from "vitest";
import { RULES } from "../rules/table";
import { type Pt } from "../geometry/areas";
import { envelope, roadBaseSetback, skyPlaneSetback, sideSetbackAt, type RoadEdge, type RuleId } from "./envelope";

// Test plot: 40 m x 30 m rectangle (1200 m²). Edge 0 (bottom, y = 0) faces a 12 m road.
// Hand numbers use RULES: FAR 7 (budget 8400 m²), floor-to-floor 3.2 m.
// Road base (VERIFIED F02–F05): W = 12 m gives 0.1 × 12 = 1.2 m; from 23 m top height, F05 gives 6 m.
// Sky plane (VERIFIED K01): d ≥ h / 2 − W = h / 2 − 12.
// Side setback (VERIFIED S01–S03): 2 m to 9 m, 3 m to 23 m, 6 m from 23 m.
// Footprint per floor = x ∈ [s, 40 − s], y ∈ [r, 30 − s], s = side(h), r = road(h).
// Floors (top h): 3.2, 6.4 → s=2, r=1.2 → 36×26.8 = 964.8 (×2).
//   9.6 … 22.4 (5 floors) → s=3, r=1.2 → 34×25.8 = 877.2 (×5).
//   25.6, 28.8, 32, 35.2 → s=6, r=6 (F05), sky 0.8…5.6 < 6 → 28×18 = 504 (×4).
//   38.4 → r=7.2 → 28×16.8 = 470.4.   (FAR budget 8400: 11 floors fit, the next would exceed it.)
// Full envelope: 11 floors, GFA 8331.6 m², volume 26661.12 m³, top 35.2 m. FAR binds (FAR off gives 22 floors).
const PLOT: Pt[] = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 30 },
  { x: 0, y: 30 },
];
const ROADS: RoadEdge[] = [{ edgeIndex: 0, widthM: 12 }];
const run = (disabled: RuleId[] = [], overrides: Record<string, number> = {}) =>
  envelope(PLOT, ROADS, "condo", { ...RULES, ...overrides } as never, new Set(disabled));

describe("verified road and sky-plane helpers", () => {
  it("road base setback follows F02–F05 (verified)", () => {
    expect(roadBaseSetback(8, 3.2, RULES)).toBeCloseTo(2, 9); // F02: 6 − 8/2
    expect(roadBaseSetback(10, 3.2, RULES)).toBeCloseTo(1, 9); // F03: 0.1 × 10
    expect(roadBaseSetback(12, 3.2, RULES)).toBeCloseTo(1.2, 9); // F03: 0.1 × 12
    expect(roadBaseSetback(25, 3.2, RULES)).toBeCloseTo(2, 9); // F04
    expect(roadBaseSetback(12, 25.6, RULES)).toBeCloseTo(6, 9); // F05 high-rise
  });

  it("sky plane is H/2 − W, zero until the height reaches 2 × W (verified K01)", () => {
    expect(skyPlaneSetback(19.2, 12, RULES)).toBe(0);
    expect(skyPlaneSetback(28.8, 12, RULES)).toBeCloseTo(2.4, 9);
    expect(skyPlaneSetback(28.8, 8, RULES)).toBeCloseTo(6.4, 9);
  });

  it("boundary side setback steps with wall height (VERIFIED S01-S03)", () => {
    expect(sideSetbackAt(9, "condo", RULES)).toBe(2);
    expect(sideSetbackAt(9.6, "condo", RULES)).toBe(3);
    expect(sideSetbackAt(22.4, "condo", RULES)).toBe(3);
    expect(sideSetbackAt(23, "condo", RULES)).toBe(6);
  });

  it("office solid wall uses 0.5 m up to 15 m, then the opening rule (G8 design call)", () => {
    expect(sideSetbackAt(12.8, "office", RULES)).toBe(0.5);
    expect(sideSetbackAt(16, "office", RULES)).toBe(3);
  });
});

describe("envelope on the test plot (hand-computed)", () => {
  it("full envelope: 11 floors, GFA 8331.6 m², volume 26661.12 m³", () => {
    const e = run();
    expect(e.floors).toHaveLength(11);
    expect(e.gfaM2).toBeCloseTo(8331.6, 6);
    expect(e.volumeM3).toBeCloseTo(26661.12, 4);
  });

  it("floor 5 (top 19.2 m) footprint is 34 × 25.8 m² = 877.2 m²", () => {
    expect(run().floors[5].areaM2).toBeCloseTo(877.2, 6);
  });

  it("height reaches 35.2 m and the mesh top matches it", () => {
    const e = run();
    expect(e.heightM).toBeCloseTo(35.2, 9);
    const zs = e.mesh.positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs)).toBeCloseTo(35.2, 9);
    expect(e.mesh.indices.length % 3).toBe(0);
  });
});

describe("A3: turning each rule off changes the volume on the test plot", () => {
  const full = run().volumeM3;

  // FAR binds at 7 on this plot (verified P01). Turning it off adds floors: 22 floors, GFA 11042 m².
  it("FAR binds at FAR 7: turning it off gives 22 floors and 35334.4 m³", () => {
    const off = run(["FAR"]);
    expect(off.floors).toHaveLength(22);
    expect(off.volumeM3).toBeCloseTo(35334.4, 4);
    expect(off.volumeM3).toBeGreaterThan(full);
  });

  it("FAR binds at FAR 1 (budget 1200 m²): 1 floor, volume 3087.36 m³; FAR off gives 22 floors", () => {
    const capped = run([], { FAR_MAX: 1 });
    expect(capped.floors).toHaveLength(1);
    expect(capped.volumeM3).toBeCloseTo(3087.36, 4);
    expect(run(["FAR"], { FAR_MAX: 1 }).floors).toHaveLength(22);
  });

  it("road setback off (base 0, sky plane still on): 9 floors, GFA 7860.4 m², volume 25153.28 m³", () => {
    const e = run(["ROAD_SETBACK"]);
    expect(e.floors).toHaveLength(9);
    // Tolerance ±0.5 m² (spec). Disc corners are 64-gons.
    expect(Math.abs(e.gfaM2 - 7860.4)).toBeLessThan(0.5);
    expect(Math.abs(e.volumeM3 - 25153.28)).toBeLessThan(0.5 * 3.2);
  });

  it("sky plane off: road base only, 11 floors, GFA 8331.6 m² (FAR stops it)", () => {
    const e = run(["SKY_PLANE"]);
    expect(e.floors).toHaveLength(11);
    expect(e.gfaM2).toBeCloseTo(8331.6, 4);
  });

  it("side/rear setback off: 40 m wide footprint, 7 floors, GFA 8064 m² (FAR stops it)", () => {
    const e = run(["SIDE_REAR_SETBACK"]);
    expect(e.floors).toHaveLength(7);
    expect(Math.abs(e.gfaM2 - 8064)).toBeLessThan(0.5);
  });

  it("height cap matters once FAR and sky plane are off: 25 floors vs 62 floors", () => {
    const capped = run(["FAR", "SKY_PLANE"]);
    expect(capped.floors).toHaveLength(25);
    const uncapped = run(["FAR", "SKY_PLANE", "HEIGHT_CAP"]);
    expect(uncapped.floors).toHaveLength(62);
  });
});

describe("A4: road-side floors step back as height rises", () => {
  it("road-edge setback is 1.2 m (F03) to 22 m, 6 m (F05) from 23 m, then grows with the sky plane", () => {
    const e = run();
    const minY = e.floors.map((f) => Math.min(...f.footprint[0].outer.map((p) => p.y)));
    // Floors 0-6 (tops 3.2 to 22.4 m): base 1.2 m.
    for (let k = 0; k <= 6; k++) expect(minY[k]).toBeCloseTo(1.2, 9);
    // Floors 7-10 (tops 25.6 to 35.2 m): F05 6 m beats the sky plane (≤ 5.6 m).
    for (let k = 7; k <= 10; k++) expect(minY[k]).toBeCloseTo(6, 9);
    // Floor 11 would be sky plane 7.2 m. Strictly increasing from floor 10 onward.
    for (let k = 11; k < minY.length; k++) expect(minY[k]).toBeGreaterThan(minY[k - 1]);
  });
});

describe("input validation", () => {
  it("rejects a road width outside 2-60 m", () => {
    expect(() => envelope(PLOT, [{ edgeIndex: 0, widthM: 1 }], "condo", RULES)).toThrow();
  });

  it("rejects a road edge index outside the plot", () => {
    expect(() => envelope(PLOT, [{ edgeIndex: 9, widthM: 12 }], "condo", RULES)).toThrow();
  });
});
