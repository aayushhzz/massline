// Rule values. Source of truth: sources/rules.md (IDs match the table there).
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
  // F02: listed buildings (> 2 floors or > 8 m), road ROW < 10 m: 6 m from road centreline (MR 55 §41(1); BMA ข้อ ๕๐(1)).
  // F01 (3 m from centreline, ROW < 6 m) is less strict for listed buildings, so F02 alone is used.
  ROAD_CENTRE_LT10_M: 6.0,
  // F03: same buildings, road ROW 10–20 m: 1/10 of road width from the road boundary (MR 55 §41(2); BMA ข้อ ๕๐(2)).
  ROAD_10_20_FRACTION: 0.1,
  // F04: same buildings, road ROW > 20 m: 2 m from the road boundary (MR 55 §41(3); BMA ข้อ ๕๐(3)).
  ROAD_GT20_M: 2.0,
  // F05: high-rise or extra-large, any road: 6.00 m from the public road (MR 33 ข้อ ๔).
  ROAD_HIGHRISE_M: 6.0,
  // K01: height at distance d from the front boundary ≤ 2 × (W + d) (MR 55 §44; BMA ข้อ ๔๙). Ratio 2.0.
  SKY_PLANE_RATIO: 2.0,
} as const;

// ASSUMED_RULES: design/search defaults that have no statutory value in sources/rules.md.
export const ASSUMED_RULES = {
  // Design search cap (m). Zone ย.9 has no fixed height cap in sources/rules.md; height is bounded by FAR and sky plane.
  HEIGHT_CAP_M: 80,
  // Design default: floor-to-floor height (m), not a legal value.
  FLOOR_TO_FLOOR_M: 3.2,
} as const;

// RULES: what the envelope and designs read. VERIFIED values and ASSUMED placeholders in one object.
// The keys are disjoint, so nothing is overridden silently.
export const RULES = { ...VERIFIED_RULES, ...ASSUMED_RULES } as const;
