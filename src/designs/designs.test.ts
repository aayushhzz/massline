import { describe, it, expect } from "vitest";
import { RULES } from "../rules/table";
import { type Pt } from "../geometry/areas";
import { generateDesigns } from "./designs";
import { type RoadEdge, type RuleId, type AssumedRules } from "../envelope/envelope";

// Test plot: 40 m x 30 m (1200 m²). Edge 0 (bottom) faces a 12 m road. Envelope: 10 floors (see envelope.test.ts).
// Design A: podium floors 0-1 = envelope footprint (792 each); tower floors 2-9 = centred square, 0.6 × short side.
//   Squares: 12.6² ×3 (floors 2-4), 10.68² (floor 5), 8.76² (floor 6), 5.04² (floor 7), 3.12² (floor 8), 1.2² (floor 9).
//   Tower sum = 476.28 + 114.0624 + 76.7376 + 25.4016 + 9.7344 + 1.44 = 703.656. GFA = 1584 + 703.656 = 2287.656 m².
//   Ground footprint 792 m². Open space 408 m² (34%). Permeable share not modelled.
// Design B: 14 m slab from the road-side setback line: 504, 504, 476, 476, 476, 476, 476, 235.2, 145.6, 56.
//   GFA = 3824.8 m². Ground footprint 504 m². Open space 696 m² (58%).
// Required open space is 4.5% of total floor area (VERIFIED P02/P03): A needs 102.9 m², B needs 172.1 m².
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

  it("design A: GFA 2287.656 m², footprint 792 m², open space 34%, FAR used 1.906", () => {
    expect(A.gfaM2).toBeCloseTo(2287.656, 2);
    expect(A.footprintM2).toBeCloseTo(792, 6);
    expect(A.openSpacePct).toBeCloseTo(34, 6);
    expect(A.farUsed).toBeCloseTo(2287.656 / 1200, 6);
    expect(A.heightM).toBeCloseTo(32, 9);
  });

  it("design B: GFA 3824.8 m², footprint 504 m², open space 58%", () => {
    expect(B.gfaM2).toBeCloseTo(3824.8, 2);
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
    // Open space ratio 0.18 of total floor area: A needs 411.8 m² and has 408 (fail). B needs 688.5 m² and has 696 (pass).
    const red = generateDesigns(PLOT, ROADS, "condo", { ...RULES, OPEN_SPACE_MIN_OF_GFA: 0.18 } as unknown as AssumedRules).designs;
    expect(red[0].pass).toBe(false);
    expect(red[0].checklist[2].pass).toBe(false);
    expect(red[1].pass).toBe(true);
  });
});

describe("rule toggles change the designs", () => {
  const base = generateDesigns(PLOT, ROADS, "condo", RULES).designs[0].gfaM2;
  const changes: RuleId[] = ["ROAD_SETBACK", "SKY_PLANE", "SIDE_REAR_SETBACK"];
  for (const rule of changes) {
    it(`turning ${rule} off changes design A`, () => {
      const off = generateDesigns(PLOT, ROADS, "condo", RULES, new Set([rule])).designs[0];
      expect(Math.abs(off.gfaM2 - base)).toBeGreaterThan(1);
    });
  }

  // FINDING (not a pass): at FAR 7 the FAR budget (8400 m²) and the 80 m cap do not bind on the test plot.
  // The envelope stops when its footprint runs out (after 10 floors), so turning either off leaves design A unchanged.
  it("FAR does NOT change design A on the test plot (not binding at FAR 7)", () => {
    const off = generateDesigns(PLOT, ROADS, "condo", RULES, new Set<RuleId>(["FAR"])).designs[0];
    expect(off.gfaM2).toBeCloseTo(base, 6);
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
});
