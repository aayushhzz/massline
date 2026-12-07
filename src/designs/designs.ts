// Two concept designs generated inside the envelope, floor by floor (SPEC §5.3, §6).
// Every number comes from ASSUMED_RULES (src/rules/table.ts) or from the named design defaults below.
// Design defaults are ASSUMED. They are not legal values.
import { area, edges, signedArea, type Pt } from "../geometry/areas";
import { intersectPolys, differencePolys, areaPolys, type Poly } from "../geometry/clip";
import { envelope, roadSideSetback, sideSetbackAt, type AssumedRules, type BuildingType, type EnvelopeResult, type RoadEdge, type RuleId } from "../envelope/envelope";

export const PODIUM_FLOORS = 2; // ASSUMED design default: podium floors in design A
export const TOWER_PLATE_FRACTION = 0.6; // ASSUMED design default: tower plate side as a share of the envelope's short side
export const SLAB_DEPTH_M = 14; // ASSUMED design default: slab depth from the road-side setback line in design B
export const OUTSIDE_TOL_M2 = 0.01; // numerical tolerance for "inside the envelope"

export type Check = { rule: string; required: string; actual: string; pass: boolean | null; source: string };
export type DesignFloor = { index: number; zBottomM: number; zTopM: number; plate: Poly[]; areaM2: number };
export type Design = {
  id: "A" | "B";
  name: string;
  floors: DesignFloor[];
  gfaM2: number;
  footprintM2: number;
  openSpaceM2: number;
  openSpacePct: number;
  farUsed: number;
  heightM: number;
  outsideM2: number;
  checklist: Check[];
  pass: boolean;
};

const bbox = (ps: Poly[]) => {
  const pts = ps.flatMap((p) => p.outer);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
};

// Tower plate for design A: a centred square, TOWER_PLATE_FRACTION of the envelope's short side.
function towerSquare(env: Poly[]): Poly {
  const b = bbox(env);
  const s = TOWER_PLATE_FRACTION * Math.min(b.maxX - b.minX, b.maxY - b.minY);
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  return { outer: [{ x: cx - s / 2, y: cy - s / 2 }, { x: cx + s / 2, y: cy - s / 2 }, { x: cx + s / 2, y: cy + s / 2 }, { x: cx - s / 2, y: cy + s / 2 }], holes: [] };
}

// Band for design B: from `startM` to `startM + depthM` inward of edge i, extended 1 m past its ends.
function slabBand(ring: Pt[], i: number, startM: number, depthM: number): Poly[] {
  const a = ring[i], b = ring[(i + 1) % ring.length];
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const d = { x: dx / len, y: dy / len };
  const ccw = signedArea(ring) > 0;
  const n = ccw ? { x: -d.y, y: d.x } : { x: d.y, y: -d.x }; // inward normal
  const E = 1;
  const at = (p: Pt, u: number, v: number): Pt => ({ x: p.x + n.x * u + d.x * v, y: p.y + n.y * u + d.y * v });
  const s = startM, t = startM + depthM;
  return [{ outer: [at(a, s, -E), at(b, s, E), at(b, t, E), at(a, t, -E)], holes: [] }];
}

export function generateDesigns(
  plot: Pt[],
  roads: RoadEdge[],
  buildingType: BuildingType,
  rules: AssumedRules,
  disabled: ReadonlySet<RuleId> = new Set(),
): { envelope: EnvelopeResult; designs: Design[] } {
  const env = envelope(plot, roads, buildingType, rules, disabled);
  const ring = plot;
  const plotArea = area(ring);

  // Design A: podium floors follow the envelope; tower floors use a centred square inside it.
  const aFloors: DesignFloor[] = env.floors
    .map((f) => {
      const plate = f.index < PODIUM_FLOORS ? f.footprint : intersectPolys(f.footprint, [towerSquare(f.footprint)]);
      return { index: f.index, zBottomM: f.zBottomM, zTopM: f.zTopM, plate, areaM2: areaPolys(plate) };
    })
    .filter((f) => f.areaM2 >= 0.5);

  // Design B: a slab along the longest road edge (plot's longest edge if no road), hugging the road-side setback.
  const roadEdges = roads.filter((r) => r.edgeIndex < ring.length);
  let slabEdge: number, slabWidth: number | null;
  if (roadEdges.length) {
    const longest = roadEdges.reduce((best, r) => (edges(ring)[r.edgeIndex].length > edges(ring)[best.edgeIndex].length ? r : best));
    slabEdge = longest.edgeIndex;
    slabWidth = longest.widthM;
  } else {
    slabEdge = edges(ring).reduce((best, e) => (e.length > edges(ring)[best].length ? e.index : best), 0);
    slabWidth = null;
  }
  const bFloors: DesignFloor[] = env.floors
    .map((f) => {
      const start = slabWidth == null ? sideSetbackAt(f.zTopM, buildingType, rules) : roadSideSetback(slabWidth, f.zTopM, rules, disabled);
      const plate = intersectPolys(f.footprint, slabBand(ring, slabEdge, start, SLAB_DEPTH_M));
      return { index: f.index, zBottomM: f.zBottomM, zTopM: f.zTopM, plate, areaM2: areaPolys(plate) };
    })
    .filter((f) => f.areaM2 >= 0.5);

  const designs = [
    metrics("A", "Tower on podium", aFloors, env, plotArea, rules, disabled),
    metrics("B", "Slab along longest road edge", bFloors, env, plotArea, rules, disabled),
  ];
  return { envelope: env, designs };
}

function metrics(
  id: "A" | "B",
  name: string,
  floors: DesignFloor[],
  env: EnvelopeResult,
  plotArea: number,
  rules: AssumedRules,
  disabled: ReadonlySet<RuleId>,
): Design {
  const gfa = floors.reduce((s, f) => s + f.areaM2, 0);
  const footprint = floors.length ? floors[0].areaM2 : 0;
  const openSpace = plotArea - footprint;
  const height = floors.length ? floors[floors.length - 1].zTopM : 0;
  const outside = floors.reduce((s, f) => {
    const efp = env.floors[f.index]?.footprint ?? [];
    return s + areaPolys(differencePolys(f.plate, efp));
  }, 0);
  const farBudget = rules.FAR_MAX * plotArea;
  const osrRequired = rules.OPEN_SPACE_MIN_OF_GFA * gfa;
  const checklist: Check[] = [
    {
      rule: "Floor area ratio (FAR)",
      required: `≤ ${fmt(farBudget)} m² (${rules.FAR_MAX} : 1 × plot)`,
      actual: `${fmt(gfa)} m² (${(gfa / plotArea).toFixed(2)} : 1)`,
      pass: disabled.has("FAR") ? null : gfa <= farBudget + 1e-6,
      source: "VERIFIED P01 (rules.md §2, ข้อ ๑๖(๑))",
    },
    {
      rule: "Height cap",
      required: `≤ ${rules.HEIGHT_CAP_M} m`,
      actual: `${fmt(height, 1)} m`,
      pass: disabled.has("HEIGHT_CAP") ? null : height <= rules.HEIGHT_CAP_M + 1e-9,
      source: "Design search cap (no statutory height cap in ย.9)",
    },
    {
      rule: "Open space (of total floor area)",
      required: `≥ ${fmt(osrRequired, 1)} m² (${rules.OPEN_SPACE_MIN_OF_GFA * 100}% × total floor area)`,
      actual: `${fmt(openSpace)} m² open, ground level (plot − footprint)`,
      pass: openSpace >= osrRequired - 1e-6,
      source: "VERIFIED P02/P03 (rules.md §2, ข้อ ๑๖(๒)); open space = plot − ground footprint (D08, simplified)",
    },
    {
      rule: "Permeable share of open space",
      required: `≥ ${rules.OPEN_SPACE_PERMEABLE_SHARE * 100}% of open space permeable`,
      actual: "not modelled",
      pass: null,
      source: "VERIFIED P02 (rules.md §2); surface permeability not modelled yet",
    },
    {
      rule: "Inside envelope (setbacks and sky plane)",
      required: "0 m² outside",
      actual: `${fmt(outside, 2)} m² outside`,
      pass: outside <= OUTSIDE_TOL_M2,
      source: "VERIFIED F02–F05, K01, S01–S03 (rules.md §5)",
    },
  ];
  return {
    id,
    name,
    floors,
    gfaM2: gfa,
    footprintM2: footprint,
    openSpaceM2: openSpace,
    openSpacePct: (openSpace / plotArea) * 100,
    farUsed: gfa / plotArea,
    heightM: height,
    outsideM2: outside,
    checklist,
    pass: checklist.every((c) => c.pass !== false),
  };
}

const fmt = (n: number, d = 0) => n.toLocaleString("en", { maximumFractionDigits: d, minimumFractionDigits: d });
