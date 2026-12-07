import { describe, it, expect } from "vitest";
import { RULES } from "../rules/table";
import { type Pt } from "../geometry/areas";
import { envelope, type RoadEdge, type AssumedRules } from "../envelope/envelope";
import { generateDesigns } from "./designs";

// A6 on the example plot: 36 m × 28 m (1,008 m²), road on edge 0 (the bottom edge) at 12 m, condo.
// Hand calculation (floor tops zTop = 3.2·(k+1); side setback s by top height: 2 m to 9 m, 3 m to 23 m, 6 m from 23 m;
// road setback r = max(0.1 × W, zTop/2 − W, 6 m from 23 m (F05)) = max(1.2, zTop/2 − 12, 6 if zTop ≥ 23).
// Each floor is the rectangle x ∈ [s, 36 − s], y ∈ [r, 28 − s].
// Floor areas: 793.6 (k 0–1: s 2, r 1.2), 714 (k 2–6: s 3, r 1.2), 384 (k 7–10: s 6, r 6, 24 × 16),
// 355.2 (k 11: r 7.2 from the sky plane, 24 × 14.8).
// FAR budget 7 × 1,008 = 7,056 m²: the running total is 7,048.4 after k 11, so k 12 (316.8 more) does not fit.
// Envelope: 12 floors, GFA 7,048.4 m² (6.99 : 1), top 38.4 m.
const PLOT: Pt[] = [
  { x: 0, y: 0 },
  { x: 36, y: 0 },
  { x: 36, y: 28 },
  { x: 0, y: 28 },
];
const ROADS: RoadEdge[] = [{ edgeIndex: 0, widthM: 12 }];
const expectedFloorAreas = [793.6, 793.6, 714, 714, 714, 714, 714, 384, 384, 384, 384, 355.2];

describe("A6 example plot: envelope matches the hand calculation", () => {
  const env = envelope(PLOT, ROADS, "condo", RULES);

  it("has 12 floors with the hand-computed areas", () => {
    expect(env.floors).toHaveLength(12);
    env.floors.forEach((f, i) => expect(f.areaM2).toBeCloseTo(expectedFloorAreas[i], 6));
  });

  it("GFA is 7,048.4 m² and the top is 38.4 m", () => {
    expect(env.gfaM2).toBeCloseTo(7048.4, 4);
    expect(env.heightM).toBeCloseTo(38.4, 9);
  });
});

describe("A6 example plot: both designs lie inside the envelope on every floor", () => {
  const { envelope: env, designs } = generateDesigns(PLOT, ROADS, "condo", RULES);

  it("each design has one entry per envelope floor, each inside (outside ≤ 0.01 m²)", () => {
    for (const d of designs) {
      expect(d.floors).toHaveLength(env.floors.length);
      expect(d.outsideM2).toBeLessThanOrEqual(0.01);
    }
  });

  it("the checklist's envelope row passes for both designs", () => {
    for (const d of designs) {
      const row = d.checklist.find((c) => c.rule.startsWith("Inside envelope"));
      expect(row?.pass).toBe(true);
    }
  });
});
