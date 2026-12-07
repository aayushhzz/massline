import { describe, it, expect } from "vitest";
import { RULES } from "../rules/table";
import { type Pt } from "../geometry/areas";
import { generateDesigns } from "./designs";
import { type RoadEdge, type RuleId, type AssumedRules } from "../envelope/envelope";

// Test plot: 40 m x 30 m (1200 m²). Edge 0 (bottom) faces a 12 m road. Envelope: 11 floors (see envelope.test.ts).
// Design A: podium floors 0-1 = envelope footprint (36 × 26.8 = 964.8 each); tower floors 2-10 = centred square, 0.6 × short side.
//   Squares: 15.48² = 239.6304 ×5 (floors 2-6, footprint 34 × 25.8); 10.8² = 116.64 ×4 (floors 7-10, footprint 28 × 18).
//   GFA = 1929.6 + 1198.152 + 466.56 = 3594.312 m². Ground footprint 964.8 m². Open space 235.2 m² (19.6%).
// Design B: 14 m slab from the road-side setback line: 504, 504, 476 ×5, 392 ×4 (floors 7-10).
//   GFA = 4956 m². Ground footprint 504 m². Open space 696 m² (58%).
// Required open space is 4.5% of total floor area (VERIFIED P02/P03): A needs 161.7 m², B needs 223.0 m².
const PLOT: Pt[] = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 30 },
  { x: 0, y: 30 },
];
const ROADS: RoadEdge[] = [{ edgeIndex: 0, widthM: 12 }];

describe("A6: both designs lie inside the envelope and checklists match the hand-checked values", () => {
  const { envelope: env, designs } = generateDesigns(PLOT, ROADS, "condo", RULES);
  const [A, B] = designs;

  it("every design floor is inside the envelope floor of the same index", () => {
    for (const d of designs) {
      expect(d.floors).toHaveLength(env.floors.length);
      expect(d.outsideM2).toBeLessThanOrEqual(0.01);
    }
  });

  it("design A: GFA 3594.312 m², footprint 964.8 m², open space 19.6%, FAR used 2.995", () => {
    expect(A.gfaM2).toBeCloseTo(3594.312, 2);
    expect(A.footprintM2).toBeCloseTo(964.8, 6);
    expect(A.openSpacePct).toBeCloseTo(19.6, 6);
    expect(A.farUsed).toBeCloseTo(3594.312 / 1200, 6);
    expect(A.heightM).toBeCloseTo(35.2, 9);
  });

  it("design B: GFA 4956 m², footprint 504 m², open space 58%", () => {
    expect(B.gfaM2).toBeCloseTo(4956, 2);
    expect(B.footprintM2).toBeCloseTo(504, 6);
    expect(B.openSpacePct).toBeCloseTo(58, 6);
  });

  it("both designs: FAR, height, open space and envelope rows pass; the permeable row is not checked", () => {
    for (const d of [A, B]) {
      expect(d.checklist.map((c) => c.rule)).toEqual([
        "Floor area ratio (FAR)",
        "Height cap",
        "Open space (of total floor area)",
        "Permeable share of open space",
        "Inside envelope (setbacks and sky plane)",
      ]);
      expect(d.checklist.filter((c) => c.pass !== null).every((c) => c.pass === true)).toBe(true);
      expect(d.checklist[3].pass).toBeNull();
      expect(d.pass).toBe(true);
      expect(d.checklist.every((c) => c.source.length > 0)).toBe(true);
    }
  });

  it("a failing design is still returned and its failing row is marked false", () => {
    // Open space ratio 0.10 of total floor area: A needs 359.4 m² and has 235.2 (fail). B needs 495.6 m² and has 696 (pass).
    const red = generateDesigns(PLOT, ROADS, "condo", { ...RULES, OPEN_SPACE_MIN_OF_GFA: 0.1 } as unknown as AssumedRules).designs;
    expect(red[0].pass).toBe(false);
    expect(red[0].checklist[2].pass).toBe(false);
    expect(red[1].pass).toBe(true);
  });
});

describe("rule toggles change the designs", () => {
  const base = generateDesigns(PLOT, ROADS, "condo", RULES).designs[0].gfaM2;
  for (const rule of ["ROAD_SETBACK", "SIDE_REAR_SETBACK"] as RuleId[]) {
    it(`turning ${rule} off changes design A`, () => {
      const off = generateDesigns(PLOT, ROADS, "condo", RULES, new Set([rule])).designs[0];
      expect(Math.abs(off.gfaM2 - base)).toBeGreaterThan(1);
    });
  }

  // FINDING: the sky plane (K01, 2 × (W + d)) does not bind on this plot. Its setback stays below the 6 m
  // high-rise base for all 11 envelope floors, so turning it off leaves design A unchanged.
  it("sky plane does NOT change design A on the test plot (not binding)", () => {
    const off = generateDesigns(PLOT, ROADS, "condo", RULES, new Set<RuleId>(["SKY_PLANE"])).designs[0];
    expect(off.gfaM2).toBeCloseTo(base, 6);
  });

  // FINDING: FAR 7 binds on this plot (verified P01). Turning it off adds floors to design A.
  it("FAR binds design A: turning FAR off increases GFA", () => {
    const off = generateDesigns(PLOT, ROADS, "condo", RULES, new Set<RuleId>(["FAR"])).designs[0];
    expect(off.gfaM2).toBeGreaterThan(base + 1);
  });

  it("height cap does NOT change design A on the test plot (footprint runs out first)", () => {
    const off = generateDesigns(PLOT, ROADS, "condo", RULES, new Set<RuleId>(["HEIGHT_CAP"])).designs[0];
    expect(off.gfaM2).toBeCloseTo(base, 6);
  });

  it("FAR binds at FAR 1 (budget 1200 m²): design A stops at 1 floor", () => {
    const capped = generateDesigns(PLOT, ROADS, "condo", { ...RULES, FAR_MAX: 1 } as unknown as AssumedRules).designs[0];
    expect(capped.floors).toHaveLength(1);
    expect(capped.checklist[0].pass).toBe(true);
  });

  it("height cap binds when FAR and the sky plane are off (25 floors at 80 m)", () => {
    const capped = generateDesigns(PLOT, ROADS, "condo", RULES, new Set<RuleId>(["FAR", "SKY_PLANE"])).designs[0];
    const uncapped = generateDesigns(PLOT, ROADS, "condo", RULES, new Set<RuleId>(["FAR", "SKY_PLANE", "HEIGHT_CAP"])).designs[0];
    expect(capped.floors).toHaveLength(25);
    expect(uncapped.floors.length).toBeGreaterThan(25);
  });

  it("with FAR off, the FAR row is not checked (pass = null)", () => {
    const off = generateDesigns(PLOT, ROADS, "condo", RULES, new Set<RuleId>(["FAR"])).designs[0];
    expect(off.checklist[0].pass).toBeNull();
  });

  it("omits zero-area top floors on narrow-road envelopes", () => {
    const narrow = generateDesigns(PLOT, [{ edgeIndex: 0, widthM: 6 }], "condo", RULES).designs;
    for (const d of narrow) {
      expect(d.floors.every((f) => Math.round(f.areaM2) >= 1)).toBe(true);
    }
  });
});
