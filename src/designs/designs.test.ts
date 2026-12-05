import { describe, it, expect } from "vitest";
import { ASSUMED_RULES } from "../rules/table";
import { type Pt } from "../geometry/areas";
import { generateDesigns } from "./designs";
import { type RoadEdge, type RuleId, type AssumedRules } from "../envelope/envelope";

// Test plot: 40 m x 30 m (1200 m²). Edge 0 (bottom) faces a 12 m road. Other edges open walls (2 m).
// Hand numbers use ASSUMED_RULES: FAR 5 (budget 6000 m²), floor-to-floor 3.2 m, road base 6 m, sky plane max(6, h − 10).
// Envelope: 9 floors (FAR-limited, footprints 792, 792, 792, 792, 792, 676.8, 561.6, 446.4, 331.2 m²).
// Design A: podium floors 0-1 = envelope footprint (792 each); tower floors 2-8 = centred square of 0.6 × short side.
//   Tower squares s = 0.6 × (28 − r_k) for r = 6,6,6,9.2,12.4,15.6,18.8: areas 174.24 ×3, 127.2384, 87.6096, 55.3536, 30.4704.
//   GFA = 1584 + 823.392 = 2407.392 m². Footprint 792 m². Open 408 m² = 34%.
// Design B: 14 m slab from the road-side setback line: plates 504 (floors 0-4), 504, 504, 446.4, 331.2.
//   GFA = 4305.6 m². Footprint 504 m². Open 696 m² = 58%.
const PLOT: Pt[] = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 30 },
  { x: 0, y: 30 },
];
const ROADS: RoadEdge[] = [{ edgeIndex: 0, widthM: 12 }];

describe("A6: both designs lie inside the envelope and checklists match the hand-checked values", () => {
  const { envelope: env, designs } = generateDesigns(PLOT, ROADS, "condo", ASSUMED_RULES);
  const [A, B] = designs;

  it("every design floor is inside the envelope floor of the same index", () => {
    for (const d of designs) {
      expect(d.floors).toHaveLength(env.floors.length);
      expect(d.outsideM2).toBeLessThanOrEqual(0.01);
    }
  });

  it("design A: GFA 2407.392 m², footprint 792 m², open space 34%, FAR used 2.006", () => {
    expect(A.gfaM2).toBeCloseTo(2407.392, 2);
    expect(A.footprintM2).toBeCloseTo(792, 6);
    expect(A.openSpacePct).toBeCloseTo(34, 6);
    expect(A.farUsed).toBeCloseTo(2407.392 / 1200, 6);
    expect(A.heightM).toBeCloseTo(28.8, 9);
  });

  it("design B: GFA 4305.6 m², footprint 504 m², open space 58%", () => {
    expect(B.gfaM2).toBeCloseTo(4305.6, 2);
    expect(B.footprintM2).toBeCloseTo(504, 6);
    expect(B.openSpacePct).toBeCloseTo(58, 6);
  });

  it("both designs pass every checklist row on the test plot", () => {
    for (const d of [A, B]) {
      expect(d.checklist.map((c) => c.rule)).toEqual([
        "Floor area ratio (FAR)",
        "Height cap",
        "Open space ratio (OSR)",
        "Inside envelope (setbacks and sky plane)",
      ]);
      expect(d.checklist.every((c) => c.pass === true)).toBe(true);
      expect(d.pass).toBe(true);
      expect(d.checklist.every((c) => c.source.length > 0)).toBe(true);
    }
  });

  it("a failing design is still returned and its failing row is marked false", () => {
    // Open space ratio 50%: required 600 m². A has 408 m² open (fail). B has 696 m² (pass).
    const { designs: red } = generateDesigns(PLOT, ROADS, "condo", { ...ASSUMED_RULES, OSR_RATIO: 0.5 } as unknown as AssumedRules);
    expect(red[0].pass).toBe(false);
    expect(red[0].checklist[2].pass).toBe(false);
    expect(red[1].pass).toBe(true);
  });
});

describe("rule toggles change the designs", () => {
  const base = generateDesigns(PLOT, ROADS, "condo", ASSUMED_RULES).designs[0].gfaM2;
  const toggles: RuleId[] = ["FAR", "HEIGHT_CAP", "ROAD_SETBACK", "SKY_PLANE", "SIDE_REAR_SETBACK"];
  for (const rule of toggles.filter((r) => r !== "HEIGHT_CAP")) {
    it(`turning ${rule} off changes design A`, () => {
      const off = generateDesigns(PLOT, ROADS, "condo", ASSUMED_RULES, new Set([rule])).designs[0];
      expect(Math.abs(off.gfaM2 - base)).toBeGreaterThan(1);
    });
  }

  // FINDING (not a pass): on this plot FAR and the sky plane stop the stack before the 80 m cap,
  // so turning the height cap off leaves design A unchanged. The cap only binds when FAR and the
  // sky plane are off, which is checked here instead. Spec A3 wants every rule to matter on the test plot.
  it("height cap does NOT change design A on the test plot (FAR binds first)", () => {
    const off = generateDesigns(PLOT, ROADS, "condo", ASSUMED_RULES, new Set<RuleId>(["HEIGHT_CAP"])).designs[0];
    expect(off.gfaM2).toBeCloseTo(base, 6);
  });

  it("height cap binds when FAR and the sky plane are off (25 floors at 80 m)", () => {
    const capped = generateDesigns(PLOT, ROADS, "condo", ASSUMED_RULES, new Set<RuleId>(["FAR", "SKY_PLANE"])).designs[0];
    const uncapped = generateDesigns(PLOT, ROADS, "condo", ASSUMED_RULES, new Set<RuleId>(["FAR", "SKY_PLANE", "HEIGHT_CAP"])).designs[0];
    expect(capped.floors).toHaveLength(25);
    expect(uncapped.floors.length).toBeGreaterThan(25);
  });

  it("with FAR off, the FAR row is not checked (pass = null) and the design may exceed the budget", () => {
    const off = generateDesigns(PLOT, ROADS, "condo", ASSUMED_RULES, new Set<RuleId>(["FAR"])).designs[0];
    expect(off.checklist[0].pass).toBeNull();
  });
});
