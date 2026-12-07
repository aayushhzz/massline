// Architectural PBR geometry builder for Three.js + MapLibre:
// Converts extruded GeoJSON building features into metric-UV mapped multi-material BufferGeometries
// (glass curtain wall, concrete condo, warm masonry, ground storefront, weathered roof, rooftop HVAC/penthouses)
// with per-vertex ground-contact AO and subtle per-building material variation.
import * as THREE from "three";
import type { Feature, FeatureCollection, Polygon } from "geojson";
import { ringToLocalEN, ringCentroid, type LocalOrigin } from "./stylized3d";

export type ArchMaterialBucket = "glass" | "concrete" | "masonry" | "storefront" | "roof" | "mech" | "trim";

export interface MultiBucketGeometry {
  buckets: Record<ArchMaterialBucket, THREE.BufferGeometry | null>;
  featureCount: number;
}

export interface PhotorealCityLOD {
  big: MultiBucketGeometry;
  small: MultiBucketGeometry;
  bigLines: THREE.BufferGeometry | null;
  smallLines: THREE.BufferGeometry | null;
}

function hash2(x: number, y: number, seed = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

interface GeomBuilder {
  pos: number[];
  norm: number[];
  uv: number[];
  col: number[];
}

function makeBuilder(): GeomBuilder {
  return { pos: [], norm: [], uv: [], col: [] };
}

function pushTri(
  b: GeomBuilder,
  ax: number, ay: number, az: number, au: number, av: number, acr: number, acg: number, acb: number,
  bx: number, by: number, bz: number, bu: number, bv: number, bcr: number, bcg: number, bcb: number,
  cx: number, cy: number, cz: number, cu: number, cv: number, ccr: number, ccg: number, ccb: number,
  nx: number, ny: number, nz: number,
) {
  b.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  b.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  b.uv.push(au, av, bu, bv, cu, cv);
  b.col.push(acr, acg, acb, bcr, bcg, bcb, ccr, ccg, ccb);
}

function buildBufferGeometry(b: GeomBuilder): THREE.BufferGeometry | null {
  if (b.pos.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(b.norm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(b.col, 3));
  return g;
}

// Signed area in (East=x, North=y) 2D coordinates; > 0 means CCW.
function signedArea2D(pts: { x: number; y: number }[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a * 0.5;
}

function ensureCCW(pts: { x: number; y: number }[]): { x: number; y: number }[] {
  return signedArea2D(pts) < 0 ? [...pts].reverse() : pts;
}

function ensureCW(pts: { x: number; y: number }[]): { x: number; y: number }[] {
  return signedArea2D(pts) > 0 ? [...pts].reverse() : pts;
}

// Ground-contact AO factor (darkens vertices within 0..2.6 m of ground for realistic grounding).
function groundAO(yM: number): number {
  if (yM >= 2.6) return 1.0;
  if (yM <= 0) return 0.72;
  const t = yM / 2.6;
  return 0.72 + 0.28 * (t * (2 - t));
}

// Add an extruded wall ring (East=+X, Up=+Y, South=+Z = -North) with optional per-building UV offsets
// so neighboring buildings never show identical tiled window constellations or weathering patterns.
function addWallRing(
  b: GeomBuilder,
  ringEN: { x: number; y: number }[],
  y0: number,
  y1: number,
  tileWM: number,
  tileHM: number,
  tint: THREE.Color,
  flipNormal = false,
  uOff = 0,
  vOff = 0,
) {
  let dist = 0;
  const ao0 = groundAO(y0);
  const ao1 = groundAO(y1);
  const n = ringEN.length;

  for (let i = 0; i < n; i++) {
    const p0 = ringEN[i];
    const p1 = ringEN[(i + 1) % n];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const edgeLen = Math.hypot(dx, dy);
    if (edgeLen < 1e-4) continue;

    // In local 3D: X = East (p.x), Y = Up, Z = South (-p.y).
    // For CCW ring in (E, N), outward normal in (E, N) is (dy, -dx)/len -> in 3D (E, Up, S) it is (dy, 0, dx)/len.
    let nx = dy / edgeLen;
    let nz = dx / edgeLen;
    if (flipNormal) {
      nx = -nx;
      nz = -nz;
    }

    const x0 = p0.x, z0 = -p0.y;
    const x1 = p1.x, z1 = -p1.y;

    const u0 = dist / tileWM + uOff;
    const u1 = (dist + edgeLen) / tileWM + uOff;
    const v0 = y0 / tileHM + vOff;
    const v1 = y1 / tileHM + vOff;

    const r0 = tint.r * ao0, g0 = tint.g * ao0, b0 = tint.b * ao0;
    const r1 = tint.r * ao1, g1 = tint.g * ao1, b1 = tint.b * ao1;

    if (!flipNormal) {
      pushTri(b, x0, y0, z0, u0, v0, r0, g0, b0, x1, y0, z1, u1, v0, r0, g0, b0, x1, y1, z1, u1, v1, r1, g1, b1, nx, 0, nz);
      pushTri(b, x0, y0, z0, u0, v0, r0, g0, b0, x1, y1, z1, u1, v1, r1, g1, b1, x0, y1, z0, u0, v1, r1, g1, b1, nx, 0, nz);
    } else {
      pushTri(b, x0, y0, z0, u0, v0, r0, g0, b0, x1, y1, z1, u1, v1, r1, g1, b1, x1, y0, z1, u1, v0, r0, g0, b0, nx, 0, nz);
      pushTri(b, x0, y0, z0, u0, v0, r0, g0, b0, x0, y1, z0, u0, v1, r1, g1, b1, x1, y1, z1, u1, v1, r1, g1, b1, nx, 0, nz);
    }
    dist += edgeLen;
  }
}

// Add a horizontal roof cap at y = yTop (guaranteed +Y upward-facing winding for every triangle).
function addRoofCap(
  b: GeomBuilder,
  outerEN: { x: number; y: number }[],
  holesEN: { x: number; y: number }[][],
  yTop: number,
  tileM: number,
  tint: THREE.Color,
) {
  const contour = outerEN.map((p) => new THREE.Vector2(p.x, p.y));
  const holes = holesEN.map((h) => h.map((p) => new THREE.Vector2(p.x, p.y)));
  const faces = THREE.ShapeUtils.triangulateShape(contour, holes);
  const allPts: THREE.Vector2[] = [...contour];
  for (const h of holes) allPts.push(...h);

  const cr = tint.r, cg = tint.g, cb = tint.b;
  for (const [ia, ib, ic] of faces) {
    const a = allPts[ia];
    const bb = allPts[ib];
    const c = allPts[ic];
    // Verify 3D cross-product Y in (X=East, Y=Up, Z=-North) so FrontSide never back-face culls a roof!
    const az = -a.y, bz = -bb.y, cz = -c.y;
    const e1x = bb.x - a.x, e1z = bz - az;
    const e2x = c.x - a.x, e2z = cz - az;
    const crossY = e1z * e2x - e1x * e2z;
    if (crossY >= 0) {
      pushTri(
        b,
        a.x, yTop, az, a.x / tileM, a.y / tileM, cr, cg, cb,
        bb.x, yTop, bz, bb.x / tileM, bb.y / tileM, cr, cg, cb,
        c.x, yTop, cz, c.x / tileM, c.y / tileM, cr, cg, cb,
        0, 1, 0,
      );
    } else {
      pushTri(
        b,
        a.x, yTop, az, a.x / tileM, a.y / tileM, cr, cg, cb,
        c.x, yTop, cz, c.x / tileM, c.y / tileM, cr, cg, cb,
        bb.x, yTop, bz, bb.x / tileM, bb.y / tileM, cr, cg, cb,
        0, 1, 0,
      );
    }
  }
}

// Add a clean axis/angle-aligned 3D box (for HVAC units, elevator penthouses, cooling towers, parapets).
function addBox(
  b: GeomBuilder,
  cx: number,
  cyBase: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  rotY: number,
  tint: THREE.Color,
  tileM = 8,
) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const corners = [
    { x: cx + (-hw * cos - -hd * sin), y: -(cz + (-hw * sin + -hd * cos)) },
    { x: cx + (hw * cos - -hd * sin), y: -(cz + (hw * sin + -hd * cos)) },
    { x: cx + (hw * cos - hd * sin), y: -(cz + (hw * sin + hd * cos)) },
    { x: cx + (-hw * cos - hd * sin), y: -(cz + (-hw * sin + hd * cos)) },
  ];
  const ring = ensureCCW(corners);
  addWallRing(b, ring, cyBase, cyBase + h, tileM, tileM, tint, false);
  addRoofCap(b, ring, [], cyBase + h, tileM, tint);
}

// Scale polygon toward centroid for parapet inner ring.
function insetSimple(pts: { x: number; y: number }[], insetM: number): { x: number; y: number }[] | null {
  const c = ringCentroid(pts);
  let minR = Infinity;
  for (const p of pts) {
    const r = Math.hypot(p.x - c.x, p.y - c.y);
    if (r < minR) minR = r;
  }
  if (minR <= insetM * 2.2) return null;
  const factor = Math.max(0.5, (minR - insetM) / minR);
  return pts.map((p) => ({ x: c.x + (p.x - c.x) * factor, y: c.y + (p.y - c.y) * factor }));
}

// Push crisp architectural outline segments (roof rim + vertical corners) directly from an extruded ring,
// avoiding the expensive THREE.ExtrudeGeometry + EdgesGeometry double-extrusion pass.
function pushRingEdges(
  linePos: number[],
  ringEN: { x: number; y: number }[],
  y0: number,
  y1: number,
  cosThreshold = 0.93969, // cos(20 deg)
) {
  const n = ringEN.length;
  if (n < 3) return;
  for (let i = 0; i < n; i++) {
    const pPrev = ringEN[(i + n - 1) % n];
    const p0 = ringEN[i];
    const p1 = ringEN[(i + 1) % n];
    const x0 = p0.x, z0 = -p0.y;
    const x1 = p1.x, z1 = -p1.y;

    // Top perimeter edge
    linePos.push(x0, y1, z0, x1, y1, z1);
    // Base perimeter edge (skip flush ground plinths)
    if (y0 > 0.35) linePos.push(x0, y0, z0, x1, y0, z1);

    // Vertical corner edge only where adjacent wall angle exceeds threshold
    const ax = p0.x - pPrev.x, ay = p0.y - pPrev.y;
    const bx = p1.x - p0.x, by = p1.y - p0.y;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (la > 1e-4 && lb > 1e-4) {
      const cosA = (ax * bx + ay * by) / (la * lb);
      if (cosA < cosThreshold) {
        linePos.push(x0, y0, z0, x0, y1, z0);
      }
    }
  }
}

function buildLineBufferGeometry(linePos: number[]): THREE.BufferGeometry | null {
  if (linePos.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(linePos, 3));
  return g;
}

function makeBucketBuilders(): Record<ArchMaterialBucket, GeomBuilder> {
  return {
    glass: makeBuilder(),
    concrete: makeBuilder(),
    masonry: makeBuilder(),
    storefront: makeBuilder(),
    roof: makeBuilder(),
    mech: makeBuilder(),
    trim: makeBuilder(),
  };
}

function finalizeBuckets(builders: Record<ArchMaterialBucket, GeomBuilder>): Record<ArchMaterialBucket, THREE.BufferGeometry | null> {
  return {
    glass: buildBufferGeometry(builders.glass),
    concrete: buildBufferGeometry(builders.concrete),
    masonry: buildBufferGeometry(builders.masonry),
    storefront: buildBufferGeometry(builders.storefront),
    roof: buildBufferGeometry(builders.roof),
    mech: buildBufferGeometry(builders.mech),
    trim: buildBufferGeometry(builders.trim),
  };
}

const _classifyTint = new THREE.Color(1, 1, 1);

// Classify a building feature from city3d.ts into a photorealistic PBR material bucket + realistic muted tint.
function classifyCityFeature(
  hex: string | undefined,
  base: number,
  top: number,
  cx: number,
  cy: number,
): { bucket: ArchMaterialBucket; tint: THREE.Color; tileW: number; tileH: number; isRoofPiece: boolean } {
  const h = (hex ?? "").toLowerCase();
  const s1 = hash2(Math.round(cx * 0.1), Math.round(cy * 0.1), 3);
  const s2 = hash2(Math.round(cx * 0.1), Math.round(cy * 0.1), 11);
  const tint = _classifyTint.setRGB(1, 1, 1);

  // Lot plinths (base=0, top<=0.35) -> concrete paving trim
  if (top <= 0.4) {
    tint.setRGB(0.84 + s1 * 0.08, 0.83 + s1 * 0.07, 0.80 + s1 * 0.06);
    return { bucket: "trim", tint, tileW: 8, tileH: 8, isRoofPiece: false };
  }

  // Floor slab ledges (#e8e5dc) -> crisp architectural concrete trim
  if (h === "#e8e5dc" && top - base <= 0.65) {
    tint.setRGB(0.88 + s1 * 0.07, 0.87 + s1 * 0.07, 0.84 + s1 * 0.06);
    return { bucket: "trim", tint, tileW: 12, tileH: 4, isRoofPiece: false };
  }

  // Rooftop mechanical / crown blocks (#4b525e or #9e4f3f)
  if (h === "#4b525e" || h === "#9e4f3f") {
    if (h === "#9e4f3f") {
      tint.setRGB(0.76 + s1 * 0.1, 0.45 + s1 * 0.08, 0.36 + s1 * 0.06);
    } else {
      tint.setRGB(0.56 + s1 * 0.1, 0.58 + s1 * 0.1, 0.60 + s1 * 0.1);
    }
    return { bucket: "mech", tint, tileW: 8, tileH: 8, isRoofPiece: true };
  }

  // Ground-floor retail / podium storefront
  if (base < 0.5 && top >= 2.2 && top <= 4.5 && s2 > 0.28) {
    tint.setRGB(0.90 + s1 * 0.12, 0.89 + s1 * 0.10, 0.88 + s1 * 0.10);
    return { bucket: "storefront", tint, tileW: 16, tileH: 6.4, isRoofPiece: false };
  }

  // Glass curtain-wall towers (cool blue-grey, silver-grey, bronze-tinted real Bangkok high-rises)
  if (h === "#2d5d72" || h === "#346a82" || h === "#285266" || h === "#3b768f" || h === "#7d99ad" || h === "#8ba5b8" || h === "#6e8ca3" || h === "#96aec0" || h === "#657f94") {
    const palettes: [number, number, number][] = [
      [0.86, 0.94, 1.00], // cool silver-blue glass
      [0.92, 0.96, 0.98], // neutral architectural glass
      [0.95, 0.90, 0.84], // warm bronze-tinted tower
      [0.80, 0.90, 0.94], // deep slate-teal glass
    ];
    const p = palettes[Math.floor(s1 * palettes.length) % palettes.length];
    tint.setRGB(p[0], p[1], p[2]);
    return { bucket: "glass", tint, tileW: 16, tileH: 16, isRoofPiece: false };
  }

  // Mid-rise concrete condos & warm masonry shophouses/apartments
  if (h === "#b55c46" || h === "#c46d52" || h === "#a8523d" || h === "#c9835b" || h === "#5e646e") {
    if (s2 > 0.45) {
      // Modern Bangkok concrete/balcony condo (off-white, warm grey, champagne)
      const tones: [number, number, number][] = [
        [0.96, 0.95, 0.92],
        [0.90, 0.88, 0.84],
        [0.86, 0.87, 0.88],
        [0.94, 0.89, 0.83],
      ];
      const p = tones[Math.floor(s1 * tones.length) % tones.length];
      tint.setRGB(p[0], p[1], p[2]);
      return { bucket: "concrete", tint, tileW: 16, tileH: 16, isRoofPiece: false };
    }
    // Weathered warm terracotta / sandstone / plaster mid-rise (desaturated for photographic realism!)
    const tones: [number, number, number][] = [
      [0.88, 0.72, 0.62], // muted terracotta
      [0.92, 0.84, 0.72], // warm Bangkok sandstone
      [0.86, 0.78, 0.68], // weathered ochre plaster
      [0.82, 0.76, 0.72], // warm taupe masonry
    ];
    const p = tones[Math.floor(s1 * tones.length) % tones.length];
    tint.setRGB(p[0], p[1], p[2]);
    return { bucket: "masonry", tint, tileW: 16, tileH: 16, isRoofPiece: false };
  }

  // Low-rise stucco / shophouses -> weathered plaster/masonry
  const lowTones: [number, number, number][] = [
    [0.94, 0.91, 0.85],
    [0.90, 0.84, 0.76],
    [0.86, 0.85, 0.82],
    [0.92, 0.86, 0.78],
  ];
  const p = lowTones[Math.floor(s1 * lowTones.length) % lowTones.length];
  tint.setRGB(p[0], p[1], p[2]);
  return { bucket: "masonry", tint, tileW: 14, tileH: 14, isRoofPiece: false };
}

/**
 * Single-pass photorealistic city geometry builder split into big (>= farMinHeightM) and small (< farMinHeightM)
 * LOD groups plus direct ink-outline line geometries, so buildings are projected and built exactly once.
 */
export function buildPhotorealCityLOD(
  fc: FeatureCollection,
  origin: LocalOrigin,
  focusEN: { x: number; y: number },
  detailRadiusM = 280,
  farMinHeightM = 15,
): PhotorealCityLOD {
  const bigBuilders = makeBucketBuilders();
  const smallBuilders = makeBucketBuilders();
  const bigLinePos: number[] = [];
  const smallLinePos: number[] = [];

  const roofTint = new THREE.Color(0.92, 0.91, 0.89);
  const parapetTint = new THREE.Color(0.84, 0.83, 0.80);
  const mechTint = new THREE.Color(0.72, 0.74, 0.76);
  const hvacTint = new THREE.Color(0.62, 0.65, 0.68);
  let bigCount = 0;
  let smallCount = 0;
  const detailRadSq = detailRadiusM * detailRadiusM;

  // Track highest roof per approximate building cluster so we add parapets & HVAC only on actual rooftops.
  const highestByCell = new Map<string, { top: number; outer: { x: number; y: number }[]; cx: number; cy: number; isBig: boolean }>();

  for (const f of fc.features as Feature<Polygon>[]) {
    if (!f.geometry || f.geometry.type !== "Polygon") continue;
    const props = (f.properties ?? {}) as { base?: number; top?: number; color?: string };
    const base = Number(props.base ?? 0);
    const top = Number(props.top ?? 0);
    if (!Number.isFinite(top - base) || top - base <= 0.05) continue;

    const coords = f.geometry.coordinates;
    if (!coords.length) continue;
    const rawOuter = ringToLocalEN(coords[0], origin);
    if (rawOuter.length < 3) continue;
    const outer = ensureCCW(rawOuter);
    const holes: { x: number; y: number }[][] = [];
    for (let h = 1; h < coords.length; h++) {
      const hr = ringToLocalEN(coords[h], origin);
      if (hr.length >= 3) holes.push(ensureCW(hr));
    }

    const isBig = top >= farMinHeightM;
    const builders = isBig ? bigBuilders : smallBuilders;
    const linePos = isBig ? bigLinePos : smallLinePos;

    const c = ringCentroid(outer);
    const dx = c.x - focusEN.x;
    const dy = c.y - focusEN.y;
    const inFg = dx * dx + dy * dy <= detailRadSq;
    if (inFg) {
      pushRingEdges(linePos, outer, base, top);
    }

    const cls = classifyCityFeature(props.color, base, top, c.x, c.y);

    // Deterministic per-building UV offset (quantized to whole bays / whole floors so alignment stays crisp!)
    const uOff = Math.floor(hash2(Math.round(c.x * 0.1), Math.round(c.y * 0.1), 17) * 8) / 8;
    const vOff = Math.floor(hash2(Math.round(c.x * 0.1), Math.round(c.y * 0.1), 29) * 5) / 5;

    // Walls
    addWallRing(builders[cls.bucket], outer, base, top, cls.tileW, cls.tileH, cls.tint, false, uOff, vOff);
    for (const h of holes) {
      addWallRing(builders[cls.bucket], h, base, top, cls.tileW, cls.tileH, cls.tint, true, uOff, vOff);
    }

    // Roof cap (use roof membrane for building tops > 1m, trim for lot plinths/slabs)
    const capBucket: ArchMaterialBucket = cls.bucket === "trim" ? "trim" : cls.isRoofPiece ? "mech" : "roof";
    const capTint = capBucket === "roof" ? roofTint : cls.tint;
    addRoofCap(builders[capBucket], outer, holes, top, 12, capTint);

    // Track highest non-mechanical main roof for parapet + HVAC generation
    if (!cls.isRoofPiece && top >= 6.0) {
      const key = `${Math.round(c.x / 10)},${Math.round(c.y / 10)}`;
      const prev = highestByCell.get(key);
      if (!prev || top > prev.top) {
        highestByCell.set(key, { top, outer, cx: c.x, cy: c.y, isBig });
      }
    }

    if (isBig) bigCount++;
    else smallCount++;
  }

  // Add realistic architectural roof parapets & rooftop HVAC / water-tank details on foreground/mid-ground roofs
  const roofDetailRadSq = detailRadSq;
  for (const roof of highestByCell.values()) {
    const dx = roof.cx - focusEN.x;
    const dy = roof.cy - focusEN.y;
    if (dx * dx + dy * dy > roofDetailRadSq) continue;

    const builders = roof.isBig ? bigBuilders : smallBuilders;
    const inner = insetSimple(roof.outer, 0.42);
    if (inner) {
      const pTop = roof.top + 0.72;
      // Outer + inner parapet walls + top coping cap
      addWallRing(builders.trim, roof.outer, roof.top, pTop, 8, 4, parapetTint, false);
      addWallRing(builders.trim, inner, roof.top, pTop, 8, 4, parapetTint, true);
      addRoofCap(builders.trim, roof.outer, [ensureCW(inner)], pTop, 8, parapetTint);
    }

    // Rooftop HVAC chillers & mechanical vents (offset from center so they sit beside the elevator penthouse)
    const s1 = hash2(roof.cx * 0.17, roof.cy * 0.23, 5);
    const s2 = hash2(roof.cx * 0.31, roof.cy * 0.13, 9);
    const ang = s1 * Math.PI;
    const cz = -roof.cy;
    // Only add if roof footprint is big enough
    let maxSpan = 0;
    for (const p of roof.outer) {
      const r = Math.hypot(p.x - roof.cx, p.y - roof.cy);
      if (r > maxSpan) maxSpan = r;
    }
    if (maxSpan > 6.5) {
      const off = maxSpan * 0.34;
      addBox(builders.mech, roof.cx + Math.cos(ang) * off, roof.top, cz + Math.sin(ang) * off, 2.4, 1.35, 1.8, ang, hvacTint, 6);
      if (maxSpan > 9.5 && s2 > 0.35) {
        addBox(builders.mech, roof.cx - Math.cos(ang) * off * 0.8, roof.top, cz - Math.sin(ang) * off * 0.8, 3.0, 1.1, 2.0, ang, mechTint, 6);
        // Small ventilation duct / cooling unit
        addBox(builders.mech, roof.cx + Math.sin(ang) * off * 0.65, roof.top, cz - Math.cos(ang) * off * 0.65, 1.4, 0.9, 1.4, ang, hvacTint, 6);
      }
    }
  }

  return {
    big: { buckets: finalizeBuckets(bigBuilders), featureCount: bigCount },
    small: { buckets: finalizeBuckets(smallBuilders), featureCount: smallCount },
    bigLines: buildLineBufferGeometry(bigLinePos),
    smallLines: buildLineBufferGeometry(smallLinePos),
  };
}

/**
 * Build photorealistic multi-material architectural geometry for city buildings,
 * complete with metric facade UVs, concrete roofs, parapet walls, and rooftop HVAC equipment.
 */
export function buildPhotorealCityGeometry(
  fc: FeatureCollection,
  origin: LocalOrigin,
  focusEN: { x: number; y: number },
  detailRadiusM = 280,
): MultiBucketGeometry {
  const lod = buildPhotorealCityLOD(fc, origin, focusEN, detailRadiusM, 0);
  lod.bigLines?.dispose();
  lod.smallLines?.dispose();
  for (const g of Object.values(lod.small.buckets)) g?.dispose();
  return lod.big;
}

/**
 * Build photorealistic architectural geometry for the subject Design (A or B)
 * with crisp glass curtain wall / balcony facade, white concrete slab edges, roof membrane, and parapet.
 */
export function buildPhotorealDesignGeometry(
  fc: FeatureCollection,
  origin: LocalOrigin,
): { facade: THREE.BufferGeometry | null; trim: THREE.BufferGeometry | null; roof: THREE.BufferGeometry | null; designId: "A" | "B" } {
  const facadeB = makeBuilder();
  const trimB = makeBuilder();
  const roofB = makeBuilder();
  const white = new THREE.Color(1, 1, 1);
  const slabTint = new THREE.Color(0.93, 0.92, 0.89);
  const roofTint = new THREE.Color(0.76, 0.77, 0.78);
  let designId: "A" | "B" = "A";
  let highestTop = 0;
  let topOuter: { x: number; y: number }[] | null = null;

  for (const f of fc.features as Feature<Polygon>[]) {
    if (!f.geometry || f.geometry.type !== "Polygon") continue;
    const props = (f.properties ?? {}) as { id?: string; base?: number; top?: number; color?: string };
    if (props.id === "B") designId = "B";
    const base = Number(props.base ?? 0);
    const top = Number(props.top ?? 0);
    const h = top - base;
    if (!Number.isFinite(h) || h <= 0.05) continue;

    const coords = f.geometry.coordinates;
    if (!coords.length) continue;
    const rawOuter = ringToLocalEN(coords[0], origin);
    if (rawOuter.length < 3) continue;
    const outer = ensureCCW(rawOuter);
    const holes: { x: number; y: number }[][] = [];
    for (let hi = 1; hi < coords.length; hi++) {
      const hr = ringToLocalEN(coords[hi], origin);
      if (hr.length >= 3) holes.push(ensureCW(hr));
    }

    const col = (props.color ?? "").toLowerCase();
    const isSlab = col === "#e8e5dc" && h <= 0.6;
    const isCrown = col === "#4b525e";

    if (isSlab) {
      addWallRing(trimB, outer, base, top, 12, 4, slabTint, false);
      addRoofCap(trimB, outer, holes, top, 12, slabTint);
    } else if (isCrown) {
      addWallRing(roofB, outer, base, top, 8, 8, roofTint, false);
      addRoofCap(roofB, outer, holes, top, 8, roofTint);
    } else {
      addWallRing(facadeB, outer, base, top, 16, 16, white, false);
      for (const hr of holes) addWallRing(facadeB, hr, base, top, 16, 16, white, true);
      addRoofCap(roofB, outer, holes, top, 12, roofTint);
      if (top > highestTop) {
        highestTop = top;
        topOuter = outer;
      }
    }
  }

  // Add clean architectural parapet to the design's top roof
  if (topOuter && highestTop > 3) {
    const inner = insetSimple(topOuter, 0.4);
    if (inner) {
      addWallRing(trimB, topOuter, highestTop, highestTop + 0.85, 10, 4, slabTint, false);
      addWallRing(trimB, inner, highestTop, highestTop + 0.85, 10, 4, slabTint, true);
      addRoofCap(trimB, topOuter, [ensureCW(inner)], highestTop + 0.85, 10, slabTint);
    }
  }

  return {
    facade: buildBufferGeometry(facadeB),
    trim: buildBufferGeometry(trimB),
    roof: buildBufferGeometry(roofB),
    designId,
  };
}
