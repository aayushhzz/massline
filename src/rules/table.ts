// Rule values. Source of truth: docs/RULES.md (IDs match the table there).
// null = not yet verified against the primary source. Do not guess a number.
// Fill each one from the gazette / zone table, then delete its `null` placeholder note.

export const PLAN_IN_FORCE = "Bangkok Comprehensive Plan B.E. 2556"; // R01 (gazette still to be located)
export const ZONE_ID: string | null = null;                           // R02 (ย.8 vs ย.9/ย.10 not confirmed)
export const FAR_MAX: number | null = null;                            // R03
export const OSR_RATIO: number | null = null;                          // R04
export const OSR_BASIS: "plot" | "floor_area" | null = null;           // R04
export const ROAD_ROW_MIN_M: number | null = null;                     // R05 (quoted: 10 m; 18 m if >30,000 m²; confirm in gazette)
export const ROAD_FRONTAGE_MIN_M: number | null = null;                // R05 (quoted: 12 m)
export const ROAD_SETBACK_BY_WIDTH: Record<string, number> | null = null; // R06
export const SKY_PLANE_RULE: string | null = null;                     // R07
export const SIDE_REAR_SETBACK_OPEN: number | null = null;             // R08
export const SIDE_REAR_SETBACK_SOLID: number | null = null;            // R09
export const MIN_OPEN_SPACE_RESIDENTIAL: number | null = null;        // R10
export const HIGH_RISE_HEIGHT_M = 23.0;                                // R11 (quoted from Reg. 33; confirm in gazette)
export const HIGH_RISE_ALL_ROUND_SETBACK_M: number | null = null;      // R12
export const LARGE_SPECIAL_AREA_M2 = 10_000;                           // quoted from Reg. 33; confirm in gazette
export const MAX_FAR_HIGH_RISE = 10;                                   // quoted from Reg. 33 cl.5; confirm in gazette

// VERIFIED_RULES: values checked against the Thai text. The ID is the row in sources/rules.md (A1 checks this).
export const VERIFIED_RULES = {
  // P01: FAR ≤ 7:1 per plot (ข้อ ๑๖(๑)), S1
  FAR_MAX: 7,
  // P02/P03: open space ≥ 4.5% of TOTAL building floor area (ข้อ ๑๖(๒)). Not the plot area.
  OPEN_SPACE_MIN_OF_GFA: 0.045,
  // P02: half of the open space must be permeable (ข้อ ๑๖(๒)). Recorded, not modelled yet.
  OPEN_SPACE_PERMEABLE_SHARE: 0.5,
  // S01: boundary setback for walls with openings, wall height ≤ 9 m (MR 55 §50(1); BMA ข้อ ๕๔)
  SIDE_SETBACK_OPEN_LE9_M: 2.0,
  // S02: wall height > 9 m and ≤ 23 m (MR 55 §50(2); BMA ข้อ ๕๔)
  SIDE_SETBACK_OPEN_9TO23_M: 3.0,
  // S03: wall height ≥ 23 m, high-rise or extra-large (MR 33 ข้อ ๔)
  SIDE_SETBACK_HIGHRISE_M: 6.0,
  // D02: high-rise threshold (MR 33 ข้อ ๑; BMA ข้อ ๕(110))
  HIGH_RISE_HEIGHT_M: 23.0,
  // §5.2 solid-wall reduction (paraphrase, G8 open): 0.5 m for solid walls up to 15 m. Design call, see DECISIONS.md.
  SOLID_WALL_SETBACK_M: 0.5,
  SOLID_WALL_MAX_HEIGHT_M: 15,
} as const;

// ASSUMED_RULES: PLACEHOLDER VALUES FOR BUILDING THE ENVELOPE ONLY.
// These are NOT legal values and NOT sourced from Bangkok 2556. The gazette was unavailable.
// Replace each with the real value (and cite it in docs/RULES.md) when it is found.
// The null constants above stay null until then.
export const ASSUMED_RULES = {
  // ASSUMED (no VERIFIED row yet, rules.md F01-F05 and K01 exist but were not adopted, see DECISIONS.md):
  // road-edge base setback by road width (m). First row whose maxWidthM >= road width applies.
  ROAD_SETBACK_BY_WIDTH: [
    { maxWidthM: 10, setbackM: 4 },
    { maxWidthM: Infinity, setbackM: 6 },
  ],
  // Side and rear setbacks are VERIFIED (VERIFIED_RULES, S01-S03 by wall height), not ASSUMED here.
  // ASSUMED: sky plane. Road-side setback = max(base, RATIO * (h - BASE_HEIGHT_M)), h = floor top in m.
  SKY_PLANE_RATIO: 1.0,
  SKY_PLANE_BASE_HEIGHT_M: 10,
  // ASSUMED: building height cap (m).
  HEIGHT_CAP_M: 80,
  // ASSUMED: floor-to-floor height (m), a design default and not a legal value.
  FLOOR_TO_FLOOR_M: 3.2,
} as const;

// RULES: what the envelope and designs read. VERIFIED values and ASSUMED placeholders in one object.
// The keys are disjoint, so nothing is overridden silently.
export const RULES = { ...VERIFIED_RULES, ...ASSUMED_RULES } as const;
