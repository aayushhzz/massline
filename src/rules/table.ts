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
