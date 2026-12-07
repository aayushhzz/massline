// Polygon 3D city scene generator (Synty POLYGON City Pack aesthetic):
// full-horizon low-poly city with varied buildings, paved city-block plinths, lush grass parks,
// multi-lane roads with crosswalks & low-poly vehicles, diverse 3D trees, bushes, and streetlights.
import type { Feature, FeatureCollection, LineString, Polygon } from "geojson";
import type { Design } from "../designs/designs";
import {
  MAX_SEARCH_HEIGHT_M,
  roadSideSetback,
  sideSetbackAt,
  type BuildingType,
  type RuleId,
} from "../envelope/envelope";
import { area as polyArea, type Pt } from "../geometry/areas";
import { lonLatToUtm47N, utm47NToLonLat } from "../geometry/projection";
import { RULES } from "../rules/table";
import { DEFAULT_ROAD_WIDTH_M } from "../state/model";
import type { Building, ElevatedRail, GreenArea, Road, SiteData } from "../site/overpass";
import type { LL } from "../state/model";

const GLASS_TOWER_COLORS = ["#426c82", "#3a6178", "#4e7a8f", "#45687d"];
const BRICK_BUILDING_COLORS = ["#c77a63", "#b86a55", "#cf8c72", "#ab6150"];
const WARM_STUCCO_COLORS = ["#ede5d6", "#e4d8c4", "#f0eae0", "#d9ccb6"];
const SKYLINE_COLORS = ["#7b8fa3", "#889bad", "#708498", "#93a4b5"];
const ROOF_DARK = "#3d4350";
const ROOF_TERRA = "#a65d4b";
const SLAB_LIGHT = "#ebe6dc";
const TRUNK_COLOR = "#664a3a";

const DECIDUOUS_TIERS = [
  { scale: 1.0, z0: 0.30, z1: 0.64, sides: 7, rot: 0, colors: ["#4d7d46", "#588a4e", "#44703e", "#619455"] },
  { scale: 0.76, z0: 0.56, z1: 0.86, sides: 6, rot: 0.45, colors: ["#5c8f52", "#689c5b", "#528249", "#72a663"] },
  { scale: 0.44, z0: 0.80, z1: 1.0, sides: 5, rot: 0.9, colors: ["#6fa361", "#7aad6a", "#639456", "#85b874"] },
];

const PINE_TIERS = [
  { scale: 0.95, z0: 0.22, z1: 0.52, sides: 5, rot: 0.1, colors: ["#3f693e", "#487546", "#375e36", "#50804d"] },
  { scale: 0.68, z0: 0.48, z1: 0.78, sides: 5, rot: 0.7, colors: ["#4c7a49", "#568752", "#436e41", "#5f915a"] },
  { scale: 0.38, z0: 0.72, z1: 1.0, sides: 5, rot: 1.3, colors: ["#5c8c57", "#679961", "#52804e", "#71a36b"] },
];

const VEHICLE_COLORS = ["#e0ad48", "#c9594b", "#4c7ab5", "#438c87", "#e8e6e1", "#d47c45", "#6a647a"];

const HIGHWAY_DEFAULT_WIDTH: Record<string, number> = {
  motorway: 20,
  trunk: 18,
  primary: 16,
  secondary: 13,
  tertiary: 10,
  residential: 8,
  living_street: 7,
  unclassified: 7,
  service: 5.5,
};

function hash2D(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function toLLRing(pts: Pt[]): number[][] {
  const closed = [...pts, pts[0]];
  return closed.map((p) => {
    const ll = utm47NToLonLat(p);
    return [ll.lon, ll.lat];
  });
}

function llToPtRing(coords: LL[]): Pt[] {
  return coords.map((c) => lonLatToUtm47N(c));
}

function pointInPoly(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    if ((yi > p.y) !== (yj > p.y) && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distToSegmentSq(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return (p.x - px) ** 2 + (p.y - py) ** 2;
}

function nearAnyRoad(p: Pt, roadPts: Pt[][], minClearanceM: number): boolean {
  const minSq = minClearanceM * minClearanceM;
  for (const r of roadPts) {
    for (let i = 0; i < r.length - 1; i++) {
      if (distToSegmentSq(p, r[i], r[i + 1]) < minSq) return true;
    }
  }
  return false;
}

function insideAnyPoly(p: Pt, polys: Pt[][]): boolean {
  for (const poly of polys) {
    if (poly.length >= 3 && pointInPoly(p, poly)) return true;
  }
  return false;
}

function segsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const cross = (o: Pt, p: Pt, q: Pt) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function polysOverlap(a: Pt[], b: Pt[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  let aMinX = Infinity, aMaxX = -Infinity, aMinY = Infinity, aMaxY = -Infinity;
  for (const p of a) {
    if (p.x < aMinX) aMinX = p.x;
    if (p.x > aMaxX) aMaxX = p.x;
    if (p.y < aMinY) aMinY = p.y;
    if (p.y > aMaxY) aMaxY = p.y;
  }
  let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity, bMaxY = -Infinity;
  for (const p of b) {
    if (p.x < bMinX) bMinX = p.x;
    if (p.x > bMaxX) bMaxX = p.x;
    if (p.y < bMinY) bMinY = p.y;
    if (p.y > bMaxY) bMaxY = p.y;
  }
  if (aMaxX < bMinX || bMaxX < aMinX || aMaxY < bMinY || bMaxY < aMinY) return false;
  for (const p of a) if (pointInPoly(p, b)) return true;
  for (const p of b) if (pointInPoly(p, a)) return true;
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i], a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      const b1 = b[j], b2 = b[(j + 1) % b.length];
      if (segsIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

function regularPolygon(cx: number, cy: number, radiusM: number, sides: number, rotRad: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotRad + (i * 2 * Math.PI) / sides;
    pts.push({ x: cx + radiusM * Math.cos(a), y: cy + radiusM * Math.sin(a) });
  }
  return pts;
}

function orientedRect(cx: number, cy: number, lengthM: number, widthM: number, angleRad: number): Pt[] {
  const hl = lengthM / 2;
  const hw = widthM / 2;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const corners = [
    [-hl, -hw],
    [hl, -hw],
    [hl, hw],
    [-hl, hw],
  ];
  return corners.map(([lx, ly]) => ({
    x: cx + lx * cos - ly * sin,
    y: cy + lx * sin + ly * cos,
  }));
}

function polyCentroid(pts: Pt[]): Pt {
  let x = 0, y = 0;
  for (const p of pts) { x += p.x; y += p.y; }
  return { x: x / pts.length, y: y / pts.length };
}

function scalePolyFromCentroid(pts: Pt[], factor: number): Pt[] {
  const c = polyCentroid(pts);
  return pts.map((p) => ({ x: c.x + (p.x - c.x) * factor, y: c.y + (p.y - c.y) * factor }));
}

function closeLLRing(coords: LL[]): number[][] {
  if (coords.length === 0) return [];
  const first = coords[0];
  const last = coords[coords.length - 1];
  const closed = first.lon === last.lon && first.lat === last.lat ? coords : [...coords, first];
  return closed.map((p) => [p.lon, p.lat]);
}

// Build low-poly 3D tree features (mixed deciduous and conical pine trees).
export function buildTreeFeatures(trees: { pt: Pt; heightM?: number; radiusM?: number }[]): FeatureCollection<Polygon> {
  const features: Feature<Polygon>[] = [];
  for (const t of trees) {
    const hSeed = hash2D(t.pt.x * 0.13, t.pt.y * 0.17);
    const isPine = hSeed > 0.58;
    const totalH = t.heightM ?? 6.5 + hSeed * 5.0;
    const baseR = t.radiusM ?? (isPine ? 2.1 : 2.6) + hSeed * 1.3;
    const trunkH = totalH * (isPine ? 0.26 : 0.34);

    features.push({
      type: "Feature",
      properties: { base: 0, top: trunkH, color: TRUNK_COLOR, kind: "trunk" },
      geometry: { type: "Polygon", coordinates: [toLLRing(regularPolygon(t.pt.x, t.pt.y, 0.38, 6, hSeed))] },
    });

    const tiers = isPine ? PINE_TIERS : DECIDUOUS_TIERS;
    const colorIdx = Math.floor(hSeed * 4) % 4;
    for (const tier of tiers) {
      features.push({
        type: "Feature",
        properties: {
          base: totalH * tier.z0,
          top: totalH * tier.z1,
          color: tier.colors[colorIdx],
          kind: "canopy",
        },
        geometry: {
          type: "Polygon",
          coordinates: [toLLRing(regularPolygon(t.pt.x, t.pt.y, baseR * tier.scale, tier.sides, tier.rot + hSeed))],
        },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

// Find the nearest road's width and unit vector pointing from that road toward point p.
function nearestRoadInfo(
  p: Pt,
  roads: { pts: Pt[]; widthM: number }[],
): { widthM: number; awayX: number; awayY: number } {
  let bestDistSq = Infinity;
  let bestWidth = 12;
  let awayX = 0;
  let awayY = 1;
  for (const r of roads) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
      const qx = a.x + t * dx, qy = a.y + t * dy;
      const vx = p.x - qx, vy = p.y - qy;
      const dSq = vx * vx + vy * vy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestWidth = r.widthM;
        const len = Math.hypot(vx, vy);
        if (len > 1e-4) {
          awayX = vx / len;
          awayY = vy / len;
        }
      }
    }
  }
  return { widthM: bestWidth, awayX, awayY };
}

function polySpanM(pts: Pt[]): { minDim: number; maxDim: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const w = maxX - minX;
  const d = maxY - minY;
  return { minDim: Math.min(w, d), maxDim: Math.max(w, d) };
}

// Shrink a parcel polygon inward by side setback on all sides and shift away from the road by extra road/sky-plane setback.
function insetParcelPoly(
  lotPts: Pt[],
  sideM: number,
  roadM: number,
  awayX: number,
  awayY: number,
): Pt[] | null {
  const { minDim } = polySpanM(lotPts);
  const extraRoad = Math.max(0, roadM - sideM);
  const usable = minDim - 2 * sideM - extraRoad;
  if (usable < 5.5) return null;
  const scale = Math.max(0.22, Math.min(1, usable / Math.max(minDim, 1)));
  const c = polyCentroid(lotPts);
  const shift = extraRoad * 0.5;
  return lotPts.map((p) => ({
    x: c.x + (p.x - c.x) * scale + awayX * shift,
    y: c.y + (p.y - c.y) * scale + awayY * shift,
  }));
}

// Build stylized city buildings obeying the same Bangkok Zone ย.9 rules as the subject building:
// floor height (3.2 m), height cap (80 m), FAR ≤ 7:1, open space ≥ 4.5% of GFA,
// side setbacks by height band (2 / 3 / 6 m), road setback, and 2×(W+d) sky-plane step-backs.
function buildBuildingFeatures(
  buildings: Building[],
  roads: Road[],
  centerPt: Pt,
  buildingType: BuildingType,
  disabledRules: ReadonlySet<RuleId>,
): FeatureCollection<Polygon> {
  const features: Feature<Polygon>[] = [];
  const floorM = RULES.FLOOR_TO_FLOOR_M;
  const heightLimitM = disabledRules.has("HEIGHT_CAP") ? MAX_SEARCH_HEIGHT_M : RULES.HEIGHT_CAP_M;
  const roadInfos = roads.map((r) => ({
    pts: llToPtRing(r.coords),
    widthM: r.widthM ?? (r.highway ? HIGHWAY_DEFAULT_WIDTH[r.highway] : undefined) ?? 12,
  }));

  for (const b of buildings) {
    if (b.coords.length < 3) continue;
    const pts = llToPtRing(b.coords);
    const openPts = pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y ? pts.slice(0, -1) : pts;
    if (openPts.length < 3) continue;

    const c = polyCentroid(openPts);
    const dist = Math.hypot(c.x - centerPt.x, c.y - centerPt.y);
    const seed = hash2D(c.x * 0.07, c.y * 0.09);

    // Concrete parcel / lot plinth around each building (the plot to which ย.9 rules apply).
    const lotPts = scalePolyFromCentroid(openPts, 1.18);
    const lotAreaM2 = polyArea(lotPts);
    if (lotAreaM2 < 25) continue;
    features.push({
      type: "Feature",
      properties: { base: 0, top: 0.25, color: "#d8d1c5", mat: "plinth" },
      geometry: { type: "Polygon", coordinates: [toLLRing(lotPts)] },
    });

    const road = nearestRoadInfo(c, roadInfos);
    const targetH = Math.min(b.heightM, heightLimitM);
    const targetFloors = Math.max(1, Math.floor(targetH / floorM));
    const gfaBudget = disabledRules.has("FAR") ? Infinity : RULES.FAR_MAX * lotAreaM2;

    // Compute compliant floor plates obeying the exact same ย.9 rules as our subject building.
    const floorPlates: { z0: number; z1: number; pts: Pt[]; areaM2: number }[] = [];
    let gfaM2 = 0;

    for (let f = 0; f < targetFloors; f++) {
      const z0 = f * floorM;
      const z1 = (f + 1) * floorM;
      if (z1 > heightLimitM + 1e-6) break;

      const sideM = disabledRules.has("SIDE_REAR_SETBACK") ? 0 : sideSetbackAt(z1, buildingType, RULES);
      const roadM = roadSideSetback(road.widthM, z1, RULES, disabledRules);
      const plate = insetParcelPoly(lotPts, sideM, roadM, road.awayX, road.awayY);
      if (!plate) break;

      const plateArea = polyArea(plate);
      if (plateArea < 20) break;

      const nextGfa = gfaM2 + plateArea;
      if (nextGfa > gfaBudget) break;

      floorPlates.push({ z0, z1, pts: plate, areaM2: plateArea });
      gfaM2 = nextGfa;
    }

    if (floorPlates.length === 0) continue;
    const actualH = floorPlates[floorPlates.length - 1].z1;
    const topPlate = floorPlates[floorPlates.length - 1].pts;

    if (actualH >= 19.2 && seed > 0.35) {
      const glassColor = GLASS_TOWER_COLORS[Math.floor(seed * GLASS_TOWER_COLORS.length) % GLASS_TOWER_COLORS.length];
      // Foreground buildings show every 3.2 m floor slab + setback step; distant ones group into 2-floor bands.
      const stride = dist < 220 ? 1 : 2;
      for (let i = 0; i < floorPlates.length; i += stride) {
        const first = floorPlates[i];
        const last = floorPlates[Math.min(floorPlates.length - 1, i + stride - 1)];
        const ring = toLLRing(first.pts);
        const slab = Math.min(0.42, (last.z1 - first.z0) * 0.14);
        features.push({
          type: "Feature",
          properties: { base: first.z0, top: last.z1 - slab, color: glassColor, mat: "glass" },
          geometry: { type: "Polygon", coordinates: [ring] },
        });
        features.push({
          type: "Feature",
          properties: { base: last.z1 - slab, top: last.z1, color: SLAB_LIGHT, mat: "slab" },
          geometry: { type: "Polygon", coordinates: [ring] },
        });
      }
      features.push({
        type: "Feature",
        properties: { base: actualH, top: actualH + 2.2, color: ROOF_DARK, mat: "roof" },
        geometry: { type: "Polygon", coordinates: [toLLRing(scalePolyFromCentroid(topPlate, 0.58))] },
      });
    } else if (actualH >= 9.6) {
      const wallColor = BRICK_BUILDING_COLORS[Math.floor(seed * BRICK_BUILDING_COLORS.length) % BRICK_BUILDING_COLORS.length];
      // Render per-floor tiers so every 9 m / 23 m / sky-plane setback step is visible.
      for (let i = 0; i < floorPlates.length; i++) {
        const fp = floorPlates[i];
        const ring = toLLRing(fp.pts);
        const color = i === 0 ? "#5a606b" : wallColor;
        const mat = i === 0 ? "glass" : "terracotta";
        const slab = 0.28;
        features.push({
          type: "Feature",
          properties: { base: Math.max(0.25, fp.z0), top: fp.z1 - slab, color, mat },
          geometry: { type: "Polygon", coordinates: [ring] },
        });
        features.push({
          type: "Feature",
          properties: { base: fp.z1 - slab, top: fp.z1, color: SLAB_LIGHT, mat: "slab" },
          geometry: { type: "Polygon", coordinates: [ring] },
        });
      }
      features.push({
        type: "Feature",
        properties: { base: actualH, top: actualH + 1.8, color: ROOF_DARK, mat: "roof" },
        geometry: { type: "Polygon", coordinates: [toLLRing(scalePolyFromCentroid(topPlate, 0.45))] },
      });
    } else {
      const wallColor = WARM_STUCCO_COLORS[Math.floor(seed * WARM_STUCCO_COLORS.length) % WARM_STUCCO_COLORS.length];
      const roofColor = seed > 0.5 ? ROOF_TERRA : ROOF_DARK;
      for (const fp of floorPlates) {
        features.push({
          type: "Feature",
          properties: { base: Math.max(0.25, fp.z0), top: fp.z1, color: wallColor, mat: "stucco" },
          geometry: { type: "Polygon", coordinates: [toLLRing(fp.pts)] },
        });
      }
      features.push({
        type: "Feature",
        properties: { base: actualH, top: actualH + 1.1, color: roofColor, mat: "roof" },
        geometry: { type: "Polygon", coordinates: [toLLRing(scalePolyFromCentroid(topPlate, 0.85))] },
      });
      features.push({
        type: "Feature",
        properties: { base: actualH + 1.1, top: actualH + 2.0, color: roofColor, mat: "roof" },
        geometry: { type: "Polygon", coordinates: [toLLRing(scalePolyFromCentroid(topPlate, 0.55))] },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

// Authentic Bangkok architectural palette (Sukhumvit glass towers, tropical concrete condos, shophouses)
const BKK_TOWER_COLORS = ["#3a657a", "#4a7488", "#5a7c8c", "#355a6e", "#6c8696", "#8396a2"];
const BKK_CONDO_COLORS = ["#d6cfc0", "#cfc6b4", "#c5beb2", "#ddd7c9", "#b9b4aa"];
const BKK_SHOPHOUSE_COLORS = ["#e2d5be", "#d8c4a3", "#c9926b", "#d9c9b2", "#c67d5e", "#e5dccb"];

function normalizeOsmColor(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  const named: Record<string, string> = {
    white: "#e8e6e0",
    beige: "#dcd1bc",
    cream: "#e5dcc8",
    grey: "#9ca3ab",
    gray: "#9ca3ab",
    lightgrey: "#c4c9cf",
    silver: "#b8c0c8",
    brown: "#9c7a62",
    tan: "#cbb699",
    yellow: "#d9c27e",
    orange: "#c9855a",
    red: "#a85646",
    blue: "#486e88",
    lightblue: "#6e93ad",
    green: "#5b7d64",
    black: "#323842",
  };
  return named[s] ?? null;
}

// Build real Bangkok OSM buildings preserving exact footprints, true heights (including 100m+ Sukhumvit towers),
// building:part min_height overhangs, and OSM colours. Skips buildings overlapping the user's drawn plot.

// K01 sky plane per context building: height ≤ SKY_PLANE_RATIO × (W + d), with W the nearest road's width and
// d the distance from the building face nearest that road to the road edge. Computed once per site (plot-independent).
const skyCapCache = new WeakMap<SiteData, Map<Building, number>>();
function skyPlaneCapsFor(site: SiteData): Map<Building, number> {
  const cached = skyCapCache.get(site);
  if (cached) return cached;
  const roadLines = site.roads.map((r) => {
    const pts = r.coords.map(lonLatToUtm47N);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { pts, w: r.widthM ?? DEFAULT_ROAD_WIDTH_M, minX, maxX, minY, maxY };
  });
  const caps = new Map<Building, number>();
  for (const b of site.buildings) {
    if (b.coords.length < 3) continue;
    // Measure from the building face nearest the road (its vertices), not its centre.
    const corners = b.coords.map(lonLatToUtm47N);
    let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity, bMaxY = -Infinity;
    for (const c of corners) {
      if (c.x < bMinX) bMinX = c.x;
      if (c.x > bMaxX) bMaxX = c.x;
      if (c.y < bMinY) bMinY = c.y;
      if (c.y > bMaxY) bMaxY = c.y;
    }
    let bestSq = Infinity;
    let bestDist = Infinity;
    let bestW = DEFAULT_ROAD_WIDTH_M;
    for (const r of roadLines) {
      // Exact lower-bound AABB distance check: skip roads guaranteed farther than current best.
      const dxBox = bMaxX < r.minX ? r.minX - bMaxX : r.maxX < bMinX ? bMinX - r.maxX : 0;
      const dyBox = bMaxY < r.minY ? r.minY - bMaxY : r.maxY < bMinY ? bMinY - r.maxY : 0;
      if (dxBox * dxBox + dyBox * dyBox >= bestSq) continue;
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const a = r.pts[i], bPt = r.pts[i + 1];
        for (const c of corners) {
          const dSq = distToSegmentSq(c, a, bPt);
          if (dSq < bestSq) {
            bestSq = dSq;
            bestDist = Math.sqrt(dSq);
            bestW = r.w;
          }
        }
      }
    }
    if (Number.isFinite(bestDist)) {
      const d = Math.max(0, bestDist - bestW / 2);
      caps.set(b, RULES.SKY_PLANE_RATIO * (bestW + d));
    }
  }
  skyCapCache.set(site, caps);
  return caps;
}

function buildRealBangkokBuildings(
  buildings: Building[],
  plotPts: Pt[] | null,
  heightCapM: number | null,
  skyCaps: Map<Building, number>,
): FeatureCollection<Polygon> {
  const features: Feature<Polygon>[] = [];

  for (const b of buildings) {
    if (b.coords.length < 3) continue;
    const pts = llToPtRing(b.coords);
    const openPts = pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y ? pts.slice(0, -1) : pts;
    if (openPts.length < 3) continue;

    const c = polyCentroid(openPts);
    if (plotPts && plotPts.length >= 3 && polysOverlap(openPts, plotPts)) continue;

    const footprintArea = polyArea(openPts);
    if (footprintArea < 12) continue;

    const seed = hash2D(c.x * 0.07, c.y * 0.09);
    const baseH = Math.max(0, b.minHeightM ?? 0);
    // Context buildings follow the zone height cap (sources/rules.md via RULES.HEIGHT_CAP_M); the plot envelope is unchanged.
    const skyCap = skyCaps.get(b) ?? Infinity;
    const topH = Math.max(baseH + 2.8, Math.min(b.heightM, heightCapM ?? Infinity, skyCap));
    const totalH = topH - baseH;
    const ring = toLLRing(openPts);
    const osmColor = normalizeOsmColor(b.colour);

    if (b.isPart || baseH > 0.5) {
      const partColor = osmColor ?? (topH >= 28 ? BKK_TOWER_COLORS[Math.floor(seed * BKK_TOWER_COLORS.length)] : BKK_CONDO_COLORS[Math.floor(seed * BKK_CONDO_COLORS.length)]);
      features.push({
        type: "Feature",
        properties: { base: baseH, top: topH, color: partColor, mat: topH >= 28 ? "glass" : "stucco" },
        geometry: { type: "Polygon", coordinates: [ring] },
      });
      continue;
    }

    if (topH >= 28) {
      // Bangkok Sukhumvit / Asok high-rise tower: podium/lobby base + main glass/concrete tower + rooftop crown
      const towerColor = osmColor ?? BKK_TOWER_COLORS[Math.floor(seed * BKK_TOWER_COLORS.length)];
      const podiumH = Math.min(9.6, topH * 0.22);
      features.push({
        type: "Feature",
        properties: { base: 0, top: podiumH, color: "#686e78", mat: "plinth" },
        geometry: { type: "Polygon", coordinates: [ring] },
      });
      features.push({
        type: "Feature",
        properties: { base: podiumH, top: topH, color: towerColor, mat: "glass" },
        geometry: { type: "Polygon", coordinates: [ring] },
      });
      if (footprintArea > 180) {
        features.push({
          type: "Feature",
          properties: { base: topH, top: topH + Math.min(3.5, totalH * 0.04), color: ROOF_DARK, mat: "roof" },
          geometry: { type: "Polygon", coordinates: [toLLRing(scalePolyFromCentroid(openPts, 0.56))] },
        });
      }
    } else if (topH >= 13) {
      // Mid-rise Bangkok condominium / office / hotel
      const condoColor = osmColor ?? BKK_CONDO_COLORS[Math.floor(seed * BKK_CONDO_COLORS.length)];
      features.push({
        type: "Feature",
        properties: { base: 0, top: 3.6, color: "#646972", mat: "plinth" },
        geometry: { type: "Polygon", coordinates: [ring] },
      });
      features.push({
        type: "Feature",
        properties: { base: 3.6, top: topH, color: condoColor, mat: "stucco" },
        geometry: { type: "Polygon", coordinates: [ring] },
      });
      if (footprintArea > 120) {
        features.push({
          type: "Feature",
          properties: { base: topH, top: topH + 1.6, color: ROOF_DARK, mat: "roof" },
          geometry: { type: "Polygon", coordinates: [toLLRing(scalePolyFromCentroid(openPts, 0.45))] },
        });
      }
    } else {
      // Low-rise Bangkok shophouse / townhome / soi commercial building
      const wallColor = osmColor ?? BKK_SHOPHOUSE_COLORS[Math.floor(seed * BKK_SHOPHOUSE_COLORS.length)];
      features.push({
        type: "Feature",
        properties: { base: 0, top: topH, color: wallColor, mat: "stucco" },
        geometry: { type: "Polygon", coordinates: [ring] },
      });
      if (seed > 0.45 && footprintArea > 45 && footprintArea < 800) {
        features.push({
          type: "Feature",
          properties: { base: topH, top: topH + 1.0, color: seed > 0.72 ? ROOF_TERRA : ROOF_DARK, mat: "roof" },
          geometry: { type: "Polygon", coordinates: [toLLRing(scalePolyFromCentroid(openPts, 0.86))] },
        });
      }
    }
  }

  return { type: "FeatureCollection", features };
}

function buildElevatedRailFeatures(rails: ElevatedRail[]): FeatureCollection<LineString> {
  const features: Feature<LineString>[] = [];
  for (const r of rails) {
    if (r.coords.length < 2) continue;
    features.push({
      type: "Feature",
      properties: { name: r.name ?? "BTS Sukhumvit Line", layer: r.layer ?? 1 },
      geometry: { type: "LineString", coordinates: r.coords.map((p) => [p.lon, p.lat]) },
    });
  }
  return { type: "FeatureCollection", features };
}

function buildRoadFeatures(roads: Road[]): FeatureCollection<LineString> {
  return {
    type: "FeatureCollection",
    features: roads.map((r) => {
      const widthM = r.widthM ?? (r.highway ? HIGHWAY_DEFAULT_WIDTH[r.highway] : undefined) ?? 8.5;
      return {
        type: "Feature",
        properties: { name: r.name ?? "", widthM, highway: r.highway ?? "residential" },
        geometry: { type: "LineString", coordinates: r.coords.map((p) => [p.lon, p.lat]) },
      };
    }),
  };
}

// Distant 360-degree skyline silhouette towers along the horizon (520m - 840m radius),
// capped by the same HEIGHT_CAP_M (80 m) and stepped at HIGH_RISE_HEIGHT_M (23 m) when active.
function buildHorizonSkyline(centerPt: Pt, disabledRules: ReadonlySet<RuleId>): Feature<Polygon>[] {
  const features: Feature<Polygon>[] = [];
  const count = 40;
  const maxH = disabledRules.has("HEIGHT_CAP") ? MAX_SEARCH_HEIGHT_M : RULES.HEIGHT_CAP_M;
  const floorM = RULES.FLOOR_TO_FLOOR_M;
  for (let i = 0; i < count; i++) {
    const ang = (i * 2 * Math.PI) / count + hash2D(i, 7.1) * 0.12;
    const rad = 520 + hash2D(i * 1.9, 3.3) * 300;
    const cx = centerPt.x + Math.cos(ang) * rad;
    const cy = centerPt.y + Math.sin(ang) * rad;
    const w = 26 + hash2D(cx, cy) * 28;
    const d = 22 + hash2D(cy, cx) * 24;
    const rawH = 25.6 + Math.floor(hash2D(i * 3.7, rad) * 18) * floorM;
    const h = Math.min(rawH, maxH);
    const color = SKYLINE_COLORS[i % SKYLINE_COLORS.length];
    const body = orientedRect(cx, cy, w, d, ang);
    const podiumTop = Math.min(h, RULES.HIGH_RISE_HEIGHT_M);
    features.push({
      type: "Feature",
      properties: { base: 0, top: podiumTop, color, mat: "skyline" },
      geometry: { type: "Polygon", coordinates: [toLLRing(body)] },
    });
    if (h > podiumTop) {
      // High-rise setback step above 23 m (S03 / F05)
      const upperScale = disabledRules.has("SIDE_REAR_SETBACK") ? 1.0 : 0.72;
      features.push({
        type: "Feature",
        properties: { base: podiumTop, top: h, color: "#657d92", mat: "glass" },
        geometry: { type: "Polygon", coordinates: [toLLRing(scalePolyFromCentroid(body, upperScale))] },
      });
    }
  }
  return features;
}

export type TrafficAgent = {
  a: Pt;
  dx: number;
  dy: number;
  segLen: number;
  laneX: number;
  laneY: number;
  dir: number;
  phase: number;
  speedMps: number;
  isBus: boolean;
  color: string;
  carLen: number;
  carWid: number;
};

// Compute live moving vehicle polygons at elapsedSec seconds.
export function buildTrafficFC(agents: TrafficAgent[], elapsedSec: number): FeatureCollection<Polygon> {
  const features: Feature<Polygon>[] = [];
  for (const ag of agents) {
    const raw = ag.phase + (elapsedSec * ag.speedMps) / ag.segLen;
    const t = ag.dir >= 0 ? raw - Math.floor(raw) : 1 - (raw - Math.floor(raw));
    const cx = ag.a.x + ag.dx * t + ag.laneX;
    const cy = ag.a.y + ag.dy * t + ag.laneY;
    const angle = ag.dir >= 0 ? Math.atan2(ag.dy, ag.dx) : Math.atan2(-ag.dy, -ag.dx);

    features.push({
      type: "Feature",
      properties: { base: 0.15, top: ag.isBus ? 2.6 : 0.95, color: ag.color },
      geometry: { type: "Polygon", coordinates: [toLLRing(orientedRect(cx, cy, ag.carLen, ag.carWid, angle))] },
    });
    if (!ag.isBus) {
      const cabX = cx - Math.cos(angle) * 0.25;
      const cabY = cy - Math.sin(angle) * 0.25;
      features.push({
        type: "Feature",
        properties: { base: 0.95, top: 1.55, color: "#323946" },
        geometry: { type: "Polygon", coordinates: [toLLRing(orientedRect(cabX, cabY, 2.1, 1.5, angle))] },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

// Generate animated low-poly 3D traffic agents, zebra crosswalks, and streetlights along roads.
function buildRoadLifeFeatures(
  roads: Road[],
  centerPt: Pt,
  plotPoly: Pt[] | null,
): { traffic: TrafficAgent[]; crosswalks: FeatureCollection<Polygon>; streetlights: FeatureCollection<Polygon> } {
  const traffic: TrafficAgent[] = [];
  const crosswalks: Feature<Polygon>[] = [];
  const streetlights: Feature<Polygon>[] = [];

  for (let ri = 0; ri < roads.length; ri++) {
    const r = roads[ri];
    const pts = llToPtRing(r.coords);
    const widthM = r.widthM ?? (r.highway ? HIGHWAY_DEFAULT_WIDTH[r.highway] : undefined) ?? 8.5;
    const laneOffset = Math.max(1.6, widthM * 0.24);
    const curbOffset = widthM * 0.5 + 0.9;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 16) continue;
      const angle = Math.atan2(dy, dx);
      const ux = dx / len, uy = dy / len;
      const nx = -uy, ny = ux;

      const midDist = Math.hypot((a.x + b.x) / 2 - centerPt.x, (a.y + b.y) / 2 - centerPt.y);

      if (widthM >= 7.5 && len > 28 && midDist < 260) {
        const cwCenter = { x: a.x + ux * 6.5, y: a.y + uy * 6.5 };
        if (!plotPoly || !pointInPoly(cwCenter, plotPoly)) {
          const stripes = Math.max(3, Math.floor(widthM / 1.8));
          for (let s = 0; s < stripes; s++) {
            const off = (s - (stripes - 1) / 2) * 1.5;
            const stripe = orientedRect(cwCenter.x + nx * off, cwCenter.y + ny * off, 2.4, 0.65, angle);
            crosswalks.push({
              type: "Feature",
              properties: { base: 0, top: 0.06, color: "#f4f4f0" },
              geometry: { type: "Polygon", coordinates: [toLLRing(stripe)] },
            });
          }
        }
      }

      const carCount = Math.min(midDist < 260 ? 4 : 2, Math.floor(len / 44));
      for (let c = 1; c <= carCount; c++) {
        const phase = c / (carCount + 1);
        const side = c % 2 === 0 ? 1 : -1;
        const laneX = nx * laneOffset * side;
        const laneY = ny * laneOffset * side;
        const cx = a.x + dx * phase + laneX;
        const cy = a.y + dy * phase + laneY;
        if (plotPoly && pointInPoly({ x: cx, y: cy }, plotPoly)) continue;

        const seed = hash2D(cx * 0.31, cy * 0.27);
        const isBus = seed > 0.85 && widthM >= 9;
        traffic.push({
          a,
          dx,
          dy,
          segLen: len,
          laneX,
          laneY,
          dir: side,
          phase,
          speedMps: isBus ? 5.5 : 7.5 + seed * 5.0,
          isBus,
          color: isBus ? "#f5b82e" : VEHICLE_COLORS[Math.floor(seed * VEHICLE_COLORS.length) % VEHICLE_COLORS.length],
          carLen: isBus ? 7.8 : 4.2,
          carWid: isBus ? 2.2 : 1.8,
        });
      }

      if (midDist < 230) {
        const lightSteps = Math.min(4, Math.floor(len / 34));
        for (let l = 1; l <= lightSteps; l++) {
          const t = (l - 0.5) / lightSteps;
          const lx = a.x + dx * t + nx * curbOffset * (l % 2 === 0 ? 1 : -1);
          const ly = a.y + dy * t + ny * curbOffset * (l % 2 === 0 ? 1 : -1);
          if (plotPoly && pointInPoly({ x: lx, y: ly }, plotPoly)) continue;
          streetlights.push({
            type: "Feature",
            properties: { base: 0, top: 4.5, color: "#3d424b" },
            geometry: { type: "Polygon", coordinates: [toLLRing(regularPolygon(lx, ly, 0.16, 4, 0))] },
          });
          streetlights.push({
            type: "Feature",
            properties: { base: 4.5, top: 4.9, color: "#ffe699" },
            geometry: { type: "Polygon", coordinates: [toLLRing(regularPolygon(lx, ly, 0.35, 4, 0))] },
          });
        }
      }
    }
  }

  return {
    traffic,
    crosswalks: { type: "FeatureCollection", features: crosswalks },
    streetlights: { type: "FeatureCollection", features: streetlights },
  };
}

function buildGrassFeatures(
  greens: GreenArea[],
  buildingPolys: Pt[][],
  roadPolys: Pt[][],
  centerPt: Pt,
  plotPts: Pt[] | null,
): { grass: FeatureCollection<Polygon>; syntheticGreens: GreenArea[] } {
  const features: Feature<Polygon>[] = [];
  const syntheticGreens: GreenArea[] = [];

  for (const g of greens) {
    if (g.coords.length < 3) continue;
    const pts = llToPtRing(g.coords);
    features.push({
      type: "Feature",
      properties: { base: 0, top: 0.25, color: "#cfc9be", name: "park-curb" },
      geometry: { type: "Polygon", coordinates: [toLLRing(scalePolyFromCentroid(pts, 1.08))] },
    });
    features.push({
      type: "Feature",
      properties: { base: 0.25, top: 0.42, color: "#6fb844", name: g.name ?? "" },
      geometry: { type: "Polygon", coordinates: [closeLLRing(g.coords)] },
    });
  }

  // Fill open pockets near the core with landscaped stone-curbed pocket parks
  for (let gx = -160; gx <= 160; gx += 40) {
    for (let gy = -160; gy <= 160; gy += 40) {
      const cx = centerPt.x + gx;
      const cy = centerPt.y + gy;
      const cand = { x: cx, y: cy };
      if (plotPts && pointInPoly(cand, plotPts)) continue;
      if (insideAnyPoly(cand, buildingPolys) || nearAnyRoad(cand, roadPolys, 15)) continue;
      const r = 10 + hash2D(cx, cy) * 5;
      const parkPts = [
        { x: cx - r, y: cy - r },
        { x: cx + r, y: cy - r },
        { x: cx + r, y: cy + r },
        { x: cx - r, y: cy + r },
      ];
      if (parkPts.some((p) => insideAnyPoly(p, buildingPolys) || nearAnyRoad(p, roadPolys, 6.5))) continue;
      if (plotPts && parkPts.some((p) => pointInPoly(p, plotPts))) continue;

      syntheticGreens.push({ kind: "green", coords: parkPts.map(utm47NToLonLat), name: "Pocket Park" });
      features.push({
        type: "Feature",
        properties: { base: 0, top: 0.25, color: "#d4cfc4", name: "park-curb" },
        geometry: { type: "Polygon", coordinates: [toLLRing(scalePolyFromCentroid(parkPts, 1.12))] },
      });
      features.push({
        type: "Feature",
        properties: { base: 0.25, top: 0.42, color: "#6cb540", name: "park-grass" },
        geometry: { type: "Polygon", coordinates: [toLLRing(parkPts)] },
      });
    }
  }

  // Landscaped plot lawn
  if (plotPts && plotPts.length >= 3) {
    features.push({
      type: "Feature",
      properties: { base: 0, top: 0.22, color: "#84c956", name: "plot-lawn" },
      geometry: { type: "Polygon", coordinates: [toLLRing(plotPts)] },
    });
  }

  return { grass: { type: "FeatureCollection", features }, syntheticGreens };
}

function scatterTreesAndBushes(
  roads: Road[],
  greens: GreenArea[],
  buildingPolys: Pt[][],
  centerPt: Pt,
  plotPoly: Pt[] | null,
  explicitTrees: { pt: Pt }[],
): { trees: { pt: Pt }[]; bushes: FeatureCollection<Polygon> } {
  const trees: { pt: Pt }[] = [...explicitTrees];
  const bushFeatures: Feature<Polygon>[] = [];
  const roadPolys = roads.map((r) => llToPtRing(r.coords));
  const blockedPolys = plotPoly ? [...buildingPolys, plotPoly] : buildingPolys;

  for (const r of roads) {
    const pts = llToPtRing(r.coords);
    const widthM = r.widthM ?? (r.highway ? HIGHWAY_DEFAULT_WIDTH[r.highway] : undefined) ?? 8.5;
    const offset = widthM / 2 + 2.4;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 14) continue;
      const midDist = Math.hypot((a.x + b.x) / 2 - centerPt.x, (a.y + b.y) / 2 - centerPt.y);
      const nx = -dy / len, ny = dx / len;
      const steps = Math.min(midDist < 240 ? 6 : 3, Math.floor(len / (midDist < 240 ? 24 : 50)));
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 1);
        const mx = a.x + dx * t, my = a.y + dy * t;
        for (const sign of [1, -1]) {
          const seed = hash2D(mx + sign * 3.1, my);
          if (seed < 0.38) continue;
          const cand = { x: mx + nx * offset * sign, y: my + ny * offset * sign };
          if (!insideAnyPoly(cand, blockedPolys) && !nearAnyRoad(cand, roadPolys, widthM * 0.48)) {
            if (seed > 0.5) {
              trees.push({ pt: cand });
            } else if (midDist < 240) {
              bushFeatures.push({
                type: "Feature",
                properties: { base: 0, top: 1.25, color: "#5da140" },
                geometry: { type: "Polygon", coordinates: [toLLRing(regularPolygon(cand.x, cand.y, 1.0, 6, seed))] },
              });
            }
          }
        }
      }
    }
  }

  for (const g of greens) {
    const pts = llToPtRing(g.coords);
    if (pts.length < 3) continue;
    const c = polyCentroid(pts);
    const count = Math.hypot(c.x - centerPt.x, c.y - centerPt.y) < 250 ? 6 : 3;
    for (let k = 0; k < count; k++) {
      const ang = k * 1.15 + hash2D(c.x, k) * 0.6;
      const rad = 4 + hash2D(k, c.y) * 11;
      const cand = { x: c.x + Math.cos(ang) * rad, y: c.y + Math.sin(ang) * rad };
      if (pointInPoly(cand, pts) && !insideAnyPoly(cand, blockedPolys) && !nearAnyRoad(cand, roadPolys, 5)) {
        if (k % 2 === 0) {
          trees.push({ pt: cand });
        } else {
          bushFeatures.push({
            type: "Feature",
            properties: { base: 0.25, top: 1.45, color: "#68b048" },
            geometry: { type: "Polygon", coordinates: [toLLRing(regularPolygon(cand.x, cand.y, 1.1, 5, ang))] },
          });
        }
      }
    }
  }

  return { trees, bushes: { type: "FeatureCollection", features: bushFeatures } };
}

// Generate a wide ~900m x 900m procedural polygon 3D city around centerPt.
// If realSite is provided, real OSM/fallback features occupy the core and the procedural city
// seamlessly fills the surrounding aerial horizon without overlapping real features or the plot.
function buildMergedCityData(centerPt: Pt, plotPoly: Pt[] | null, realSite: SiteData | null): SiteData {
  const hasReal = realSite !== null && (realSite.buildings.length > 0 || realSite.roads.length > 0);
  const allRealBuildings: Building[] = hasReal ? [...realSite!.buildings] : [];
  const realBuildingPolys = allRealBuildings.filter((b) => b.coords.length >= 3).map((b) => llToPtRing(b.coords));
  // Clear any real OSM building that overlaps the user's plot so the plot never clips through an existing structure.
  const buildings: Building[] = plotPoly
    ? allRealBuildings.filter((b) => {
        if (b.coords.length < 3) return false;
        const pts = llToPtRing(b.coords);
        return !polysOverlap(pts, plotPoly);
      })
    : [...allRealBuildings];
  const roads: Road[] = hasReal ? [...realSite!.roads] : [];
  const greens: GreenArea[] = hasReal ? [...(realSite!.greens ?? [])] : [];
  const trees: { kind: "tree"; coord: LL }[] = hasReal
    ? (realSite!.trees ?? []).filter((t) => !plotPoly || !pointInPoly(lonLatToUtm47N(t.coord), plotPoly))
    : [];

  const realRoadPolys = roads.map((r) => llToPtRing(r.coords));

  // Bounding box of real site so procedural streets/blocks surround it cleanly
  let coreMinX = centerPt.x - 45, coreMaxX = centerPt.x + 45;
  let coreMinY = centerPt.y - 45, coreMaxY = centerPt.y + 45;
  if (hasReal) {
    for (const poly of realBuildingPolys) {
      for (const p of poly) {
        if (p.x < coreMinX) coreMinX = p.x;
        if (p.x > coreMaxX) coreMaxX = p.x;
        if (p.y < coreMinY) coreMinY = p.y;
        if (p.y > coreMaxY) coreMaxY = p.y;
      }
    }
  }
  const inRealCore = (x: number, y: number) =>
    hasReal && x > coreMinX - 16 && x < coreMaxX + 16 && y > coreMinY - 16 && y < coreMaxY + 16;

  // Wide city street grid (-440m to +440m)
  const span = 460;
  const gridOffsets = [-420, -340, -260, -180, -100, -44, 44, 100, 180, 260, 340, 420];
  for (const off of gridOffsets) {
    // Skip procedural roads that cut through the real OSM core
    const isCoreLine = hasReal && Math.abs(off) < 120;
    const isAvenue = Math.abs(off) === 100 || Math.abs(off) === 260;
    const widthM = isAvenue ? 14 : 8.5;
    const highway = isAvenue ? "secondary" : "residential";

    if (!isCoreLine) {
      roads.push({
        kind: "road",
        coords: [utm47NToLonLat({ x: centerPt.x - span, y: centerPt.y + off }), utm47NToLonLat({ x: centerPt.x + span, y: centerPt.y + off })],
        name: null,
        widthM,
        widthSource: "tag",
        highway,
      });
      roads.push({
        kind: "road",
        coords: [utm47NToLonLat({ x: centerPt.x + off, y: centerPt.y - span }), utm47NToLonLat({ x: centerPt.x + off, y: centerPt.y + span })],
        name: null,
        widthM,
        widthSource: "tag",
        highway,
      });
    }
  }

  // City blocks across the full aerial view (-380m to +380m)
  const cells = [-380, -300, -220, -140, -72, 0, 72, 140, 220, 300, 380];
  for (const gx of cells) {
    for (const gy of cells) {
      if (gx === 0 && gy === 0) continue;
      const bx = centerPt.x + gx;
      const by = centerPt.y + gy;
      if (inRealCore(bx, by)) continue;

      const seed = hash2D(gx * 1.7 + 3, gy * 2.3 + 5);

      // ~26% of city blocks are lush green parks with trees
      if (seed < 0.26) {
        const parkPts = [
          { x: bx - 22, y: by - 22 },
          { x: bx + 22, y: by - 22 },
          { x: bx + 22, y: by + 22 },
          { x: bx - 22, y: by + 22 },
        ];
        if (plotPoly && polysOverlap(parkPts, plotPoly)) continue;
        if (parkPts.some((p) => insideAnyPoly(p, realBuildingPolys) || nearAnyRoad(p, realRoadPolys, 8))) continue;
        greens.push({ kind: "green", coords: parkPts.map(utm47NToLonLat), name: "City Park" });
        for (let tx = -12; tx <= 12; tx += 12) {
          for (let ty = -12; ty <= 12; ty += 12) {
            if (hash2D(bx + tx, by + ty) > 0.35) {
              trees.push({ kind: "tree", coord: utm47NToLonLat({ x: bx + tx, y: by + ty }) });
            }
          }
        }
        continue;
      }

      // Otherwise 1 or 2 polygon 3D buildings per block
      const subOffsets = seed > 0.58
        ? [{ dx: -12, dy: -2, w: 18, d: 30 }, { dx: 13, dy: 3, w: 16, d: 24 }]
        : [{ dx: 0, dy: 0, w: 30, d: 26 }];
      for (const s of subOffsets) {
        const hSeed = hash2D(bx + s.dx, by + s.dy);
        const h = 9 + Math.floor(hSeed * 38);
        const rx = s.w / 2, ry = s.d / 2;
        const pts = [
          { x: bx + s.dx - rx, y: by + s.dy - ry },
          { x: bx + s.dx + rx, y: by + s.dy - ry },
          { x: bx + s.dx + rx, y: by + s.dy + ry },
          { x: bx + s.dx - rx, y: by + s.dy + ry },
        ];
        if (plotPoly && polysOverlap(pts, plotPoly)) continue;
        if (pts.some((p) => insideAnyPoly(p, realBuildingPolys) || nearAnyRoad(p, realRoadPolys, 8))) continue;
        buildings.push({
          kind: "building",
          coords: [...pts, pts[0]].map(utm47NToLonLat),
          heightM: h,
          heightSource: "assumed",
        });
      }
    }
  }

  return { buildings, roads, greens, trees };
}

export type CitySceneFCs = {
  buildings: FeatureCollection<Polygon>;
  roads: FeatureCollection<LineString>;
  grass: FeatureCollection<Polygon>;
  elevatedRails: FeatureCollection<LineString>;
  trees: FeatureCollection<Polygon>;
  vehicles: FeatureCollection<Polygon>;
  traffic: TrafficAgent[];
  crosswalks: FeatureCollection<Polygon>;
  props: FeatureCollection<Polygon>;
};

// Join per-tile scenes into one. The plot lawn is drawn by every tile that sees the plot, so keep only the first.
export function mergeCityScenes(parts: CitySceneFCs[]): CitySceneFCs {
  const fc = <G extends Polygon | LineString>(pick: (s: CitySceneFCs) => FeatureCollection<G>): FeatureCollection<G> => ({
    type: "FeatureCollection",
    features: parts.flatMap((s) => pick(s).features),
  });
  let lawnSeen = false;
  const grass = fc((s) => s.grass);
  grass.features = grass.features.filter((f) => {
    if (f.properties?.name !== "plot-lawn") return true;
    if (lawnSeen) return false;
    lawnSeen = true;
    return true;
  });
  return {
    buildings: fc((s) => s.buildings),
    roads: fc((s) => s.roads),
    grass,
    elevatedRails: fc((s) => s.elevatedRails),
    trees: fc((s) => s.trees),
    vehicles: fc((s) => s.vehicles),
    traffic: parts.flatMap((s) => s.traffic),
    crosswalks: fc((s) => s.crosswalks),
    props: fc((s) => s.props),
  };
}

// Site-level tree and bush scatter, cached per loaded site (keyed by the site object).
const siteScatterCache = new WeakMap<SiteData, ReturnType<typeof scatterTreesAndBushes>>();

export function buildCityScene(opts: {
  site: SiteData | null;
  plotRing: LL[] | null;
  center: LL;
  buildingType?: BuildingType;
  disabledRules?: ReadonlySet<RuleId>;
  preserveRealContext?: boolean;
}): CitySceneFCs {
  const plotPts = opts.plotRing ? llToPtRing(opts.plotRing) : null;
  // Keep the entire surrounding city geographically fixed to opts.center so moving the plot never drifts the city.
  const centerPt = lonLatToUtm47N(opts.center);
  const buildingType = opts.buildingType ?? "condo";
  const disabledRules = opts.disabledRules ?? new Set<RuleId>();
  // A loaded tile with no buildings is still real context (a park or a river), not a reason to draw procedural streets.
  const useRealBangkok = Boolean(opts.preserveRealContext && opts.site);

  const data = useRealBangkok
    ? {
        buildings: opts.site!.buildings,
        roads: opts.site!.roads,
        greens: opts.site!.greens ?? [],
        waters: opts.site!.waters ?? [],
        elevatedRails: opts.site!.elevatedRails ?? [],
        trees: opts.site!.trees ?? [],
      }
    : buildMergedCityData(centerPt, plotPts, opts.site);

  const buildingPolys = data.buildings.filter((b) => b.coords.length >= 3).map((b) => llToPtRing(b.coords));
  const roadPolys = data.roads.map((r) => llToPtRing(r.coords));
  const { grass, syntheticGreens } = useRealBangkok
    ? {
        grass: {
          type: "FeatureCollection" as const,
          features: [
            ...(data.greens ?? []).filter((g) => g.coords.length >= 3).map((g) => ({
              type: "Feature" as const,
              properties: { base: 0.05, top: 0.22, color: "#5e9c3e", name: g.name ?? "" },
              geometry: { type: "Polygon" as const, coordinates: [closeLLRing(g.coords)] },
            })),
            ...(plotPts && plotPts.length >= 3
              ? [{
                  type: "Feature" as const,
                  properties: { base: 0, top: 0.22, color: "#84c956", name: "plot-lawn" },
                  geometry: { type: "Polygon" as const, coordinates: [toLLRing(plotPts)] },
                }]
              : []),
          ],
        },
        syntheticGreens: [] as GreenArea[],
      }
    : buildGrassFeatures(data.greens ?? [], buildingPolys, roadPolys, centerPt, plotPts);
  const allGreens = [...(data.greens ?? []), ...syntheticGreens];

  const explicitTrees = (data.trees ?? []).map((t) => ({ pt: lonLatToUtm47N(t.coord) }));
  // Tree and bush scatter is the costliest step and depends on the site, not the plot. For real site data it is
  // computed once per site and the plot is applied as a filter on the tree points.
  // shortcut: bushes are not filtered by the plot footprint (their centres are not stored); a few may sit under the plot.
  let scatter = siteScatterCache.get(opts.site as SiteData);
  if (useRealBangkok && opts.site && !scatter) {
    scatter = scatterTreesAndBushes(data.roads, allGreens, buildingPolys, centerPt, null, explicitTrees);
    siteScatterCache.set(opts.site, scatter);
  }
  const { trees, bushes } = useRealBangkok && scatter
    ? { trees: plotPts ? scatter.trees.filter((t) => !pointInPoly(t.pt, plotPts)) : scatter.trees, bushes: scatter.bushes }
    : scatterTreesAndBushes(data.roads, allGreens, buildingPolys, centerPt, plotPts, explicitTrees);
  const { traffic, crosswalks, streetlights } = buildRoadLifeFeatures(data.roads, centerPt, plotPts);

  const buildingsFC = useRealBangkok
    ? buildRealBangkokBuildings(data.buildings, plotPts, disabledRules.has("HEIGHT_CAP") ? null : RULES.HEIGHT_CAP_M, disabledRules.has("SKY_PLANE") ? new Map() : skyPlaneCapsFor(opts.site!))
    : {
        type: "FeatureCollection" as const,
        features: buildBuildingFeatures(data.buildings, data.roads, centerPt, buildingType, disabledRules).features,
      };

  return {
    buildings: buildingsFC,
    roads: buildRoadFeatures(data.roads),
    grass,
    elevatedRails: buildElevatedRailFeatures(data.elevatedRails ?? []),
    trees: buildTreeFeatures(trees),
    vehicles: buildTrafficFC(traffic, 0),
    traffic,
    crosswalks,
    props: { type: "FeatureCollection", features: [...bushes.features, ...streetlights.features] },
  };
}

export function buildDesignScene(
  design: Design | undefined,
  plotRing: LL[] | null,
): { extrusions: FeatureCollection<Polygon>; plotTrees: FeatureCollection<Polygon> } {
  if (!design) {
    return {
      extrusions: { type: "FeatureCollection", features: [] },
      plotTrees: { type: "FeatureCollection", features: [] },
    };
  }

  const isA = design.id === "A";
  const facadeColor = isA ? "#3a7d84" : "#cc7a4b";
  const facadeMat = isA ? "glass" : "terracotta";
  const features: Feature<Polygon>[] = [];

  for (let fi = 0; fi < design.floors.length; fi++) {
    const f = design.floors[fi];
    const slabH = Math.min(0.38, (f.zTopM - f.zBottomM) * 0.14);
    const facadeTop = f.zTopM - slabH;
    const isTop = fi === design.floors.length - 1;

    for (const p of f.plate) {
      const rings = [p.outer, ...p.holes].map((r) => toLLRing(r));
      features.push({
        type: "Feature",
        properties: { id: design.id, base: f.zBottomM, top: facadeTop, color: facadeColor, mat: facadeMat },
        geometry: { type: "Polygon", coordinates: rings },
      });
      features.push({
        type: "Feature",
        properties: { id: design.id, base: facadeTop, top: f.zTopM, color: SLAB_LIGHT, mat: "slab" },
        geometry: { type: "Polygon", coordinates: rings },
      });
      if (isTop && p.outer.length >= 3) {
        const crown = scalePolyFromCentroid(p.outer, 0.55);
        features.push({
          type: "Feature",
          properties: { id: design.id, base: f.zTopM, top: f.zTopM + 1.6, color: ROOF_DARK, mat: "roof" },
          geometry: { type: "Polygon", coordinates: [toLLRing(crown)] },
        });
      }
    }
  }

  const treePts: { pt: Pt; heightM: number; radiusM: number }[] = [];
  if (plotRing && plotRing.length >= 3 && design.floors.length > 0) {
    const plotPts = llToPtRing(plotRing);
    const groundPolys = design.floors[0].plate.map((p) => p.outer);
    const c = polyCentroid(plotPts);
    for (const corner of plotPts) {
      const cand = { x: corner.x + (c.x - corner.x) * 0.14, y: corner.y + (c.y - corner.y) * 0.14 };
      if (pointInPoly(cand, plotPts) && !insideAnyPoly(cand, groundPolys)) {
        treePts.push({ pt: cand, heightM: 5.8, radiusM: 2.0 });
      }
    }
  }

  return {
    extrusions: { type: "FeatureCollection", features },
    plotTrees: buildTreeFeatures(treePts),
  };
}
