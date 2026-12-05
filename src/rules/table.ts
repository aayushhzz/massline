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

// ASSUMED_RULES: PLACEHOLDER VALUES FOR BUILDING THE ENVELOPE ONLY.
// These are NOT legal values and NOT sourced from Bangkok 2556. The gazette was unavailable.
// Replace each with the real value (and cite it in docs/RULES.md) when it is found.
// The null constants above stay null until then.
export const ASSUMED_RULES = {
  // ASSUMED: FAR cap, floor area / plot area.
  FAR: 5.0,
  // ASSUMED: open space ratio (OSR), share of plot kept open.
  OSR_RATIO: 0.25,
  // ASSUMED: road-edge base setback by road width (m). First row whose maxWidthM >= road width applies.
  ROAD_SETBACK_BY_WIDTH: [
    { maxWidthM: 10, setbackM: 4 },
    { maxWidthM: Infinity, setbackM: 6 },
  ],
  // ASSUMED: side/rear setback for a wall with openings (m).
  SIDE_REAR_SETBACK_OPEN_M: 2,
  // ASSUMED: side/rear setback for a solid wall (m).
  SIDE_REAR_SETBACK_SOLID_M: 1,
  // ASSUMED: sky plane. Road-side setback = max(base, RATIO * (h - BASE_HEIGHT_M)), h = floor top in m.
  SKY_PLANE_RATIO: 1.0,
  SKY_PLANE_BASE_HEIGHT_M: 10,
  // ASSUMED: building height cap (m).
  HEIGHT_CAP_M: 80,
  // ASSUMED: floor-to-floor height (m), a design default and not a legal value.
  FLOOR_TO_FLOOR_M: 3.2,
} as const;
