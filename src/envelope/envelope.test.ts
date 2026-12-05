import { describe, it, expect } from "vitest";
import { RULES } from "../rules/table";
import { type Pt } from "../geometry/areas";
import { envelope, roadBaseSetback, skyPlaneSetback, sideSetbackAt, type RoadEdge, type RuleId } from "./envelope";

// Test plot: 40 m x 30 m rectangle (1200 m²). Edge 0 (bottom, y = 0) faces a 12 m road.
// Hand numbers use RULES: FAR 7 (budget 8400 m²), floor-to-floor 3.2 m, road base 6 m (width > 10 m),
// sky plane max(6, h − 10), boundary side setback by wall height (VERIFIED S01–S03): 2 m to 9 m, 3 m to 23 m, 6 m from 23 m.
// Footprint per floor = x ∈ [s, 40 − s], y ∈ [r, 30 − s], s = side(h), r = road(h).
// Floors (top h): 3.2, 6.4 → s=2, r=6 → 36×22 = 792 (×2).
//   9.6, 12.8, 16 → s=3, r=6 → 34×21 = 714 (×3).   19.2 → r=9.2 → 34×17.8 = 605.2.   22.4 → r=12.4 → 34×14.6 = 496.4.
//   25.6 → s=6, r=15.6 → 28×8.4 = 235.2.   28.8 → r=18.8 → 28×5.2 = 145.6.   32 → r=22 → 28×2 = 56.   35.2 → empty.
// Full envelope: 10 floors, GFA 5264.4 m², volume 16846.08 m³, top 32 m. FAR is not binding (5264 < 8400).
const PLOT: Pt[] = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 30 },
  { x: 0, y: 30 },
];
const ROADS: RoadEdge[] = [{ edgeIndex: 0, widthM: 12 }];
const run = (disabled: RuleId[] = [], overrides: Record<string, number> = {}) =>
  envelope(PLOT, ROADS, "condo", { ...RULES, ...overrides } as never, new Set(disabled));

describe("assumed-rule helpers", () => {
  it("road base setback follows the width table (ASSUMED)", () => {
    expect(roadBaseSetback(8, RULES)).toBe(4);
    expect(roadBaseSetback(10, RULES)).toBe(4);
    expect(roadBaseSetback(12, RULES)).toBe(6);
  });

  it("sky plane is zero at the base height and grows by the ratio above it (ASSUMED)", () => {
    expect(skyPlaneSetback(10, RULES)).toBe(0);
    expect(skyPlaneSetback(19.2, RULES)).toBeCloseTo(9.2, 9);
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
  it("full envelope: 10 floors, GFA 5264.4 m², volume 16846.08 m³", () => {
    const e = run();
    expect(e.floors).toHaveLength(10);
    expect(e.gfaM2).toBeCloseTo(5264.4, 6);
    expect(e.volumeM3).toBeCloseTo(16846.08, 4);
  });

  it("floor 5 (top 19.2 m) footprint is 34 × 17.8 m² = 605.2 m²", () => {
    expect(run().floors[5].areaM2).toBeCloseTo(605.2, 6);
  });

  it("height reaches 32 m and the mesh top matches it", () => {
    const e = run();
    expect(e.heightM).toBeCloseTo(32, 9);
    const zs = e.mesh.positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs)).toBeCloseTo(32, 9);
    expect(e.mesh.indices.length % 3).toBe(0);
  });
});

describe("A3: turning each rule off changes the volume on the test plot", () => {
  const full = run().volumeM3;

  // FINDING (not a pass): with FAR 7 the FAR budget (8400 m²) does not bind on this plot, so turning
  // FAR off leaves the envelope unchanged. The check below shows it binds when the cap is lowered to 1.
  it("FAR does NOT change the test plot at FAR 7 (not binding)", () => {
    expect(run(["FAR"]).volumeM3).toBeCloseTo(full, 6);
  });

  it("FAR binds at FAR 1 (budget 1200 m²): 1 floor, volume 2534.4 m³; FAR off gives 10 floors", () => {
    const capped = run([], { FAR_MAX: 1 });
    expect(capped.floors).toHaveLength(1);
    expect(capped.volumeM3).toBeCloseTo(2534.4, 4);
    expect(run(["FAR"], { FAR_MAX: 1 }).floors).toHaveLength(10);
  });

  it("road setback off (base 0, sky plane still on): 10 floors, GFA 6009.2 m², volume 19229.44 m³", () => {
    const e = run(["ROAD_SETBACK"]);
    expect(e.floors).toHaveLength(10);
    // Tolerance ±0.5 m² (spec). Disc corners are 64-gons.
    expect(Math.abs(e.gfaM2 - 6009.2)).toBeLessThan(0.5);
    expect(Math.abs(e.volumeM3 - 19229.44)).toBeLessThan(0.5 * 3.2);
  });

  it("sky plane off: road setback stays 6 m, 13 floors, GFA 8178 m² (FAR stops it)", () => {
    const e = run(["SKY_PLANE"]);
    expect(e.floors).toHaveLength(13);
    expect(e.gfaM2).toBeCloseTo(8178, 4);
  });

  it("side/rear setback off: 40 m wide footprint, 12 floors, GFA 7936 m²", () => {
    const e = run(["SIDE_REAR_SETBACK"]);
    expect(e.floors).toHaveLength(12);
    expect(Math.abs(e.gfaM2 - 7936)).toBeLessThan(0.5);
  });

  it("height cap matters once FAR and sky plane are off: 25 floors vs 62 floors", () => {
    const capped = run(["FAR", "SKY_PLANE"]);
    expect(capped.floors).toHaveLength(25);
    const uncapped = run(["FAR", "SKY_PLANE", "HEIGHT_CAP"]);
    expect(uncapped.floors).toHaveLength(62);
  });
});

describe("A4: road-side floors step back as height rises", () => {
  it("road-edge setback is the 6 m base up to 16 m, then grows with the sky plane", () => {
    const e = run();
    const minY = e.floors.map((f) => Math.min(...f.footprint[0].outer.map((p) => p.y)));
    // Floors 0-4 (tops 3.2 to 16 m): base 6 m.
    for (let k = 0; k <= 4; k++) expect(minY[k]).toBeCloseTo(6, 9);
    // Floor 5 (top 19.2 m): sky plane 9.2 m. Strictly increasing from floor 4 onward.
    expect(minY[5]).toBeCloseTo(9.2, 9);
    for (let k = 5; k < minY.length; k++) expect(minY[k]).toBeGreaterThan(minY[k - 1]);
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
