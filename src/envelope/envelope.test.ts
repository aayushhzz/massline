import { describe, it, expect } from "vitest";
import { ASSUMED_RULES } from "../rules/table";
import { type Pt } from "../geometry/areas";
import { envelope, roadBaseSetback, skyPlaneSetback, type RoadEdge, type RuleId } from "./envelope";

// Test plot: 40 m x 30 m rectangle. Edge 0 (bottom, y = 0) faces a 12 m road.
// Other edges are side/rear with the ASSUMED open-wall setback of 2 m.
// Hand numbers below use ASSUMED: FAR 5 (budget 5 * 1200 = 6000 m²), height cap 80 m,
// floor-to-floor 3.2 m, road base 6 m (width > 10 m), sky plane max(6, h - 10).
const PLOT: Pt[] = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 30 },
  { x: 0, y: 30 },
];
const ROADS: RoadEdge[] = [{ edgeIndex: 0, widthM: 12 }];
const run = (disabled: RuleId[] = []) =>
  envelope(PLOT, ROADS, "condo", ASSUMED_RULES, new Set(disabled));

describe("assumed-rule helpers", () => {
  it("road base setback follows the width table", () => {
    expect(roadBaseSetback(8, ASSUMED_RULES)).toBe(4);
    expect(roadBaseSetback(10, ASSUMED_RULES)).toBe(4);
    expect(roadBaseSetback(12, ASSUMED_RULES)).toBe(6);
  });

  it("sky plane is zero at the base height and grows by the ratio above it", () => {
    expect(skyPlaneSetback(10, ASSUMED_RULES)).toBe(0);
    expect(skyPlaneSetback(19.2, ASSUMED_RULES)).toBeCloseTo(9.2, 9);
  });
});

describe("envelope on the test plot (hand-computed)", () => {
  it("full envelope: 9 floors, GFA 5976 m², volume 19123.2 m³", () => {
    const e = run();
    expect(e.floors).toHaveLength(9);
    expect(e.gfaM2).toBeCloseTo(5976, 6);
    expect(e.volumeM3).toBeCloseTo(19123.2, 6);
    expect(e.gfaM2).toBeLessThanOrEqual(ASSUMED_RULES.FAR * 1200);
  });

  it("floor 5 (top 19.2 m) footprint is 36 x 18.8 m² = 676.8 m²", () => {
    expect(run().floors[5].areaM2).toBeCloseTo(676.8, 6);
  });

  it("road height reaches 28.8 m and the mesh top matches it", () => {
    const e = run();
    expect(e.heightM).toBeCloseTo(28.8, 9);
    const zs = e.mesh.positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs)).toBeCloseTo(28.8, 9);
    expect(e.mesh.indices.length % 3).toBe(0);
  });
});

describe("A3: turning each rule off changes the volume on the test plot", () => {
  const full = run().volumeM3;

  it("FAR off adds floors: 11 floors, volume 20136.96 m³", () => {
    const e = run(["FAR"]);
    expect(e.floors).toHaveLength(11);
    expect(e.volumeM3).toBeCloseTo(20136.96, 4);
    expect(e.volumeM3).not.toBeCloseTo(full, 0);
  });

  it("road setback off (base 0, sky plane still on): 7 floors, volume 19077.12 m³", () => {
    const e = run(["ROAD_SETBACK"]);
    expect(e.floors).toHaveLength(7);
    // Tolerance ±0.5 m³: disc corners are 32-gons (about 0.01 m² per corner), see DISC_SIDES in footprint.ts.
    expect(e.volumeM3).toBeCloseTo(19077.12, 0);
  });

  it("sky plane off: road setback stays 6 m, 7 floors, volume 17740.8 m³", () => {
    const e = run(["SKY_PLANE"]);
    expect(e.floors).toHaveLength(7);
    expect(e.volumeM3).toBeCloseTo(17740.8, 4);
  });

  it("side/rear setback off: footprint 40 m wide, 6 floors, volume 18022.4 m³", () => {
    const e = run(["SIDE_REAR_SETBACK"]);
    expect(e.floors).toHaveLength(6);
    // Tolerance ±0.5 m³ for the same 32-gon disc approximation as above.
    expect(e.volumeM3).toBeCloseTo(18022.4, 0);
  });

  it("height cap matters once FAR and sky plane are off: 25 floors vs 62 floors", () => {
    const capped = run(["FAR", "SKY_PLANE"]);
    expect(capped.floors).toHaveLength(25);
    expect(capped.volumeM3).toBeCloseTo(63360, 4);
    const uncapped = run(["FAR", "SKY_PLANE", "HEIGHT_CAP"]);
    expect(uncapped.floors).toHaveLength(62);
    expect(uncapped.volumeM3).toBeCloseTo(157132.8, 4);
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
    expect(() => envelope(PLOT, [{ edgeIndex: 0, widthM: 1 }], "condo", ASSUMED_RULES)).toThrow();
  });

  it("rejects a road edge index outside the plot", () => {
    expect(() => envelope(PLOT, [{ edgeIndex: 9, widthM: 12 }], "condo", ASSUMED_RULES)).toThrow();
  });
});
