import { area, openRing, type Pt } from "../geometry/areas";
import { setbackFootprint, type FootprintPolygon } from "../geometry/footprint";
import { RULES } from "../rules/table";
import { appendPrism, type Mesh } from "./mesh";

// Road and sky-plane setbacks are VERIFIED (sources/rules.md F02–F05, K01). Height cap and floor height stay ASSUMED (src/rules/table.ts).
export type AssumedRules = typeof RULES;
export type RuleId = "FAR" | "HEIGHT_CAP" | "ROAD_SETBACK" | "SKY_PLANE" | "SIDE_REAR_SETBACK";
export type BuildingType = "condo" | "office";
export type RoadEdge = { edgeIndex: number; widthM: number };

// Named constants (not rule values): these bound the search and the input check.
export const MAX_SEARCH_HEIGHT_M = 200; // upper bound used only when the height cap is turned off
export const ROAD_WIDTH_RANGE_M = { min: 2, max: 60 }; // SPEC §4 road width validation

// Whether a building type has openings on its side walls. Selects the side/rear setback.
// Boundary side/rear setback at wall height hM (VERIFIED S01-S03, rules.md §5.2). Bands are by wall height.
// Solid walls of an office (§5.2 solid-wall reduction, G8 open) use 0.5 m up to 15 m. Above 15 m they use the opening rule.
export function sideSetbackAt(hM: number, buildingType: BuildingType, rules: AssumedRules): number {
  if (hM >= rules.HIGH_RISE_HEIGHT_M) return rules.SIDE_SETBACK_HIGHRISE_M;
  if (buildingType === "office" && hM <= rules.SOLID_WALL_MAX_HEIGHT_M) return rules.SOLID_WALL_SETBACK_M;
  return hM <= 9 ? rules.SIDE_SETBACK_OPEN_LE9_M : rules.SIDE_SETBACK_OPEN_9TO23_M;
}

export type Floor = {
  index: number;
  zBottomM: number;
  zTopM: number;
  footprint: FootprintPolygon[];
  areaM2: number;
};

export type EnvelopeResult = {
  floors: Floor[];
  gfaM2: number;
  volumeM3: number;
  heightM: number;
  mesh: Mesh;
};

// Road-edge base setback from the road boundary at floor top height hM (VERIFIED F02–F05).
// Treats the building as listed (> 8 m), which every envelope with 3+ floors is.
// shortcut: high-rise (F05) is tested per floor top, like S03; upgrade to whole-building height classification.
export function roadBaseSetback(widthM: number, hM: number, rules: AssumedRules): number {
  let base: number;
  if (widthM < 10) base = Math.max(0, rules.ROAD_CENTRE_LT10_M - widthM / 2);
  else if (widthM <= 20) base = rules.ROAD_10_20_FRACTION * widthM;
  else base = rules.ROAD_GT20_M;
  if (hM >= rules.HIGH_RISE_HEIGHT_M) base = Math.max(base, rules.ROAD_HIGHRISE_M);
  return base;
}

// Sky-plane setback at floor top height hM for a road of width W (VERIFIED K01): H ≤ 2 × (W + d), so d ≥ H / 2 − W.
export function skyPlaneSetback(hM: number, widthM: number, rules: AssumedRules): number {
  return Math.max(0, hM / rules.SKY_PLANE_RATIO - widthM);
}

// Road-side setback at floor top height hM: max(base by width, sky plane), with rule toggles applied.
export function roadSideSetback(widthM: number, hM: number, rules: AssumedRules, disabled: ReadonlySet<RuleId> = new Set()): number {
  const base = disabled.has("ROAD_SETBACK") ? 0 : roadBaseSetback(widthM, hM, rules);
  const sky = disabled.has("SKY_PLANE") ? 0 : skyPlaneSetback(hM, widthM, rules);
  return Math.max(base, sky);
}

// Full envelope: stacks per-floor setback footprints up to the height cap and FAR budget.
// `disabled` switches individual rules off for the what-if view. A disabled rule contributes nothing.
export function envelope(
  plot: Pt[],
  roads: RoadEdge[],
  buildingType: BuildingType,
  rules: AssumedRules,
  disabled: ReadonlySet<RuleId> = new Set(),
): EnvelopeResult {
  const ring = openRing(plot);
  const n = ring.length;
  for (const r of roads) {
    if (!Number.isInteger(r.edgeIndex) || r.edgeIndex < 0 || r.edgeIndex >= n) {
      throw new Error(`road edgeIndex ${r.edgeIndex} out of range`);
    }
    if (!(r.widthM >= ROAD_WIDTH_RANGE_M.min && r.widthM <= ROAD_WIDTH_RANGE_M.max)) {
      throw new Error(`road width ${r.widthM} m outside 2-60 m`);
    }
  }
  const roadByEdge = new Map(roads.map((r) => [r.edgeIndex, r.widthM]));
  const plotArea = area(ring);
  const floorM = rules.FLOOR_TO_FLOOR_M;
  const heightLimitM = disabled.has("HEIGHT_CAP") ? MAX_SEARCH_HEIGHT_M : rules.HEIGHT_CAP_M;
  const maxFloors = Math.floor(heightLimitM / floorM);
  const gfaBudget = disabled.has("FAR") ? Infinity : rules.FAR_MAX * plotArea;

  const setbacksAt = (topM: number): number[] =>
    Array.from({ length: n }, (_, i) => {
      const width = roadByEdge.get(i);
      if (width === undefined) return disabled.has("SIDE_REAR_SETBACK") ? 0 : sideSetbackAt(topM, buildingType, rules);
      return roadSideSetback(width, topM, rules, disabled);
    });

  const floors: Floor[] = [];
  let gfa = 0;
  for (let k = 0; k < maxFloors; k++) {
    const zTop = (k + 1) * floorM;
    const footprint = setbackFootprint(ring, setbacksAt(zTop));
    const a = footprint.reduce((s, p) => s + area(p.outer) - p.holes.reduce((h, r) => h + area(r), 0), 0);
    if (a <= 0) break; // footprints only shrink upward, so nothing more fits
    if (gfa + a > gfaBudget) break; // FAR cap: whole floors only
    floors.push({ index: k, zBottomM: k * floorM, zTopM: zTop, footprint, areaM2: a });
    gfa += a;
  }

  const mesh: Mesh = { positions: [], indices: [] };
  for (const f of floors) {
    for (const p of f.footprint) {
      if (p.holes.length > 0) throw new Error("envelope mesh does not support holes");
      appendPrism(mesh, p.outer, f.zBottomM, f.zTopM);
    }
  }
  const heightM = floors.length ? floors[floors.length - 1].zTopM : 0;
  return {
    floors,
    gfaM2: gfa,
    volumeM3: floors.reduce((s, f) => s + f.areaM2 * floorM, 0),
    heightM,
    mesh,
  };
}
