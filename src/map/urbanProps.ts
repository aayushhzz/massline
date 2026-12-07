// Photorealistic urban environment meshes for Three.js + MapLibre:
// Textured asphalt roads with raised sidewalks, lane markings & crosswalks,
// organic multi-lobe instanced 3D trees, metallic PBR moving & parked vehicles with lights,
// curved-arm streetlights, traffic signals, and shadow-receiving urban ground & parks.
import * as THREE from "three";
import type { Feature, FeatureCollection, LineString, Polygon } from "geojson";
import { lonLatToLocalEN, ringToLocalEN, type LocalOrigin } from "./stylized3d";
import type { TrafficAgent } from "./city3d";
import { utm47NToLonLat } from "../geometry/projection";

function hash(x: number, y: number, seed = 0): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 53.3) * 43758.5453;
  return s - Math.floor(s);
}

// Realistic real-world Bangkok vehicle paint palette (metallic silver, white, charcoal, navy, dark red, Bangkok taxi)
const REAL_CAR_COLORS = [
  0xd8dadf, // pearl white
  0xaeb4bc, // metallic silver
  0x4a5058, // graphite grey
  0x232830, // obsidian black
  0x2c3f58, // dark navy
  0x7a2b2b, // deep burgundy
  0x8e867a, // champagne metallic
  0xd49a2a, // Bangkok yellow-gold taxi
  0xc84c78, // Bangkok pink taxi (subtle)
  0x355c47, // dark forest green
];

// Natural desaturated tropical Bangkok foliage palette (banyan, rain tree, ficus, palm)
const FOLIAGE_COLORS = [
  0x3e5c2c,
  0x4a6b34,
  0x355225,
  0x55753a,
  0x43612e,
  0x5c7c41,
];

interface SimpleBuilder {
  pos: number[];
  norm: number[];
  uv: number[];
}

function makeSimpleBuilder(): SimpleBuilder {
  return { pos: [], norm: [], uv: [] };
}

function pushQuadUp(
  b: SimpleBuilder,
  x0: number, z0: number, u0: number, v0: number,
  x1: number, z1: number, u1: number, v1: number,
  x2: number, z2: number, u2: number, v2: number,
  x3: number, z3: number, u3: number, v3: number,
  y: number,
) {
  // Two triangles with +Y normal (ensure CCW looking from +Y -> (0, 2, 1) and (0, 3, 2) or check cross)
  const e1x = x1 - x0, e1z = z1 - z0;
  const e2x = x2 - x0, e2z = z2 - z0;
  const crossY = e1z * e2x - e1x * e2z; // y component of (e1 x e2)
  if (crossY >= 0) {
    b.pos.push(x0, y, z0, x1, y, z1, x2, y, z2, x0, y, z0, x2, y, z2, x3, y, z3);
    b.uv.push(u0, v0, u1, v1, u2, v2, u0, v0, u2, v2, u3, v3);
  } else {
    b.pos.push(x0, y, z0, x2, y, z2, x1, y, z1, x0, y, z0, x3, y, z3, x2, y, z2);
    b.uv.push(u0, v0, u2, v2, u1, v1, u0, v0, u3, v3, u2, v2);
  }
  b.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
}

function pushStripBox(
  b: SimpleBuilder,
  ax: number, az: number,
  bx: number, bz: number,
  halfW: number,
  y0: number,
  y1: number,
  uvScaleX = 8,
  uvScaleY = 8,
) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;
  const nx = (-dz / len) * halfW;
  const nz = (dx / len) * halfW;

  const p0x = ax + nx, p0z = az + nz;
  const p1x = bx + nx, p1z = bz + nz;
  const p2x = bx - nx, p2z = bz - nz;
  const p3x = ax - nx, p3z = az - nz;

  // Top face
  pushQuadUp(
    b,
    p0x, p0z, 0, 0,
    p1x, p1z, 0, len / uvScaleY,
    p2x, p2z, (halfW * 2) / uvScaleX, len / uvScaleY,
    p3x, p3z, (halfW * 2) / uvScaleX, 0,
    y1,
  );

  // Curb vertical edges if y1 > y0 + 0.04
  if (y1 - y0 > 0.04) {
    const addSide = (sx0: number, sz0: number, sx1: number, sz1: number, snx: number, snz: number) => {
      b.pos.push(
        sx0, y0, sz0, sx1, y0, sz1, sx1, y1, sz1,
        sx0, y0, sz0, sx1, y1, sz1, sx0, y1, sz0,
      );
      b.norm.push(snx, 0, snz, snx, 0, snz, snx, 0, snz, snx, 0, snz, snx, 0, snz, snx, 0, snz);
      b.uv.push(0, 0, len / 4, 0, len / 4, 0.2, 0, 0, len / 4, 0.2, 0, 0.2);
    };
    const ux = nx / halfW, uz = nz / halfW;
    addSide(p0x, p0z, p1x, p1z, ux, uz);
    addSide(p2x, p2z, p3x, p3z, -ux, -uz);
  }
}

function toBufferGeom(b: SimpleBuilder): THREE.BufferGeometry | null {
  if (b.pos.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(b.norm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
  return g;
}

export interface RoadNetworkGeometries {
  asphalt: THREE.BufferGeometry | null;
  sidewalks: THREE.BufferGeometry | null;
  markings: THREE.BufferGeometry | null;
  yellowMarkings: THREE.BufferGeometry | null;
  parkedCars: { x: number; z: number; angle: number; color: number; isSUV: boolean }[];
  streetlights: { x: number; z: number; armAngle: number }[];
  trafficSignals: { x: number; z: number; angle: number }[];
}

/**
 * Builds photorealistic 3D roadbed asphalt, raised concrete sidewalks with curbs,
 * lane markings, crosswalks, parked cars, streetlights, and intersection traffic signals.
 */
export function buildRoadNetwork3D(
  roadsFC: FeatureCollection<LineString>,
  crosswalksFC: FeatureCollection<Polygon>,
  origin: LocalOrigin,
  focusEN: { x: number; y: number },
): RoadNetworkGeometries {
  const asphaltB = makeSimpleBuilder();
  const sidewalkB = makeSimpleBuilder();
  const markWhiteB = makeSimpleBuilder();
  const markYellowB = makeSimpleBuilder();

  const parkedCars: RoadNetworkGeometries["parkedCars"] = [];
  const streetlights: RoadNetworkGeometries["streetlights"] = [];
  const trafficSignals: RoadNetworkGeometries["trafficSignals"] = [];
  const placedNodes = new Set<string>();

  for (const f of roadsFC.features) {
    if (!f.geometry || f.geometry.type !== "LineString") continue;
    const widthM = Number(f.properties?.widthM ?? 9);
    const halfW = widthM * 0.5;
    const coords = f.geometry.coordinates;
    if (coords.length < 2) continue;

    const pts = coords.map((c) => {
      const en = lonLatToLocalEN({ lon: c[0], lat: c[1] }, origin);
      return { x: en.x, z: -en.y };
    });

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1) continue;
      const ux = dx / len, uz = dz / len;
      const nx = -uz, nz = ux;
      const midDist = Math.hypot((a.x + b.x) * 0.5 - focusEN.x, -(a.z + b.z) * 0.5 - focusEN.y);

      // Textured dark charcoal asphalt roadbed (y = 0.12) with smooth intersection apron overlap
      pushStripBox(asphaltB, a.x - ux * halfW * 0.55, a.z - uz * halfW * 0.55, b.x + ux * halfW * 0.55, b.z + uz * halfW * 0.55, halfW, 0, 0.12, widthM, 14);

      // Raised concrete sidewalks flanking LEFT and RIGHT sides, meeting cleanly at curb corners
      const swW = 2.4;
      const swCenterOff = halfW + swW * 0.5;
      const swTrim = len > halfW * 2.2 ? halfW * 0.52 : 0;
      for (const s of [-1, 1]) {
        pushStripBox(
          sidewalkB,
          a.x + ux * swTrim + nx * swCenterOff * s, a.z + uz * swTrim + nz * swCenterOff * s,
          b.x - ux * swTrim + nx * swCenterOff * s, b.z - uz * swTrim + nz * swCenterOff * s,
          swW * 0.5, 0, 0.24, 5, 5,
        );
      }

      // Road edge solid white lines + centerlines (stopped cleanly before intersections + stop bars!)
      const markTrim = Math.min(len * 0.22, halfW + 2.8);
      if (widthM >= 7.5 && len > markTrim * 2 + 8) {
        const edgeOff = halfW - 0.35;
        for (const s of [-1, 1]) {
          pushStripBox(
            markWhiteB,
            a.x + ux * markTrim + nx * edgeOff * s, a.z + uz * markTrim + nz * edgeOff * s,
            b.x - ux * markTrim + nx * edgeOff * s, b.z - uz * markTrim + nz * edgeOff * s,
            0.09, 0.12, 0.145, 4, 4,
          );
        }
        // Subtle white stop bars near intersection approaches
        for (const endDist of [markTrim + 0.6, len - markTrim - 0.6]) {
          const sx = a.x + ux * endDist;
          const sz = a.z + uz * endDist;
          pushStripBox(
            markWhiteB,
            sx + nx * (halfW - 0.5), sz + nz * (halfW - 0.5),
            sx + nx * 0.35, sz + nz * 0.35,
            0.22, 0.12, 0.147, 4, 4,
          );
        }
        // Dashed yellow centerline (or double yellow for wide avenues >= 14m)
        if (widthM >= 13.5) {
          for (const s of [-0.15, 0.15]) {
            pushStripBox(
              markYellowB,
              a.x + nx * s + ux * (markTrim + 1.5), a.z + nz * s + uz * (markTrim + 1.5),
              b.x + nx * s - ux * (markTrim + 1.5), b.z + nz * s - uz * (markTrim + 1.5),
              0.08, 0.12, 0.148, 4, 4,
            );
          }
          // Dashed white lane dividers for multi-lane avenues
          const laneDiv = widthM * 0.25;
          for (const s of [-1, 1]) {
            for (let d = markTrim + 3; d < len - markTrim - 5; d += 9) {
              const d2 = Math.min(len - markTrim - 2, d + 3.8);
              pushStripBox(
                markWhiteB,
                a.x + ux * d + nx * laneDiv * s, a.z + uz * d + nz * laneDiv * s,
                a.x + ux * d2 + nx * laneDiv * s, a.z + uz * d2 + nz * laneDiv * s,
                0.08, 0.12, 0.146, 4, 4,
              );
            }
          }
        } else {
          for (let d = markTrim + 2; d < len - markTrim - 4; d += 7.5) {
            const d2 = Math.min(len - markTrim - 1, d + 3.2);
            pushStripBox(
              markYellowB,
              a.x + ux * d, a.z + uz * d,
              a.x + ux * d2, a.z + uz * d2,
              0.09, 0.12, 0.146, 4, 4,
            );
          }
        }
      }

      // Curved-arm streetlights along curbs within 320 m of focus
      if (midDist < 320 && len > 20) {
        const count = Math.min(6, Math.floor(len / 30));
        for (let l = 1; l <= count; l++) {
          const t = (l - 0.5) / count;
          const side = l % 2 === 0 ? 1 : -1;
          const lx = a.x + dx * t + nx * (halfW + 0.75) * side;
          const lz = a.z + dz * t + nz * (halfW + 0.75) * side;
          // Arm points inward toward road center (-nx * side, -nz * side)
          const armAngle = Math.atan2(-nz * side, -nx * side);
          streetlights.push({ x: lx, z: lz, armAngle });
        }
      }

      // Parked cars neatly aligned along curb on secondary/residential streets within 240 m
      if (midDist < 240 && widthM >= 8 && len > 28) {
        const parkOff = halfW - 1.15;
        const slots = Math.min(4, Math.floor((len - 18) / 14));
        const roadAngle = Math.atan2(dz, dx);
        for (let p = 0; p < slots; p++) {
          const t = (p + 0.5) / Math.max(1, slots);
          const distAlong = 10 + t * (len - 20);
          const side = p % 2 === 0 ? 1 : -1;
          const seed = hash(a.x + distAlong * 0.3, a.z + side * 7.1, 19);
          if (seed < 0.48) continue;
          const px = a.x + ux * distAlong + nx * parkOff * side;
          const pz = a.z + uz * distAlong + nz * parkOff * side;
          const col = REAL_CAR_COLORS[Math.floor(hash(px, pz, 23) * REAL_CAR_COLORS.length) % REAL_CAR_COLORS.length];
          parkedCars.push({
            x: px,
            z: pz,
            angle: side > 0 ? roadAngle : roadAngle + Math.PI,
            color: col,
            isSUV: seed > 0.76,
          });
        }
      }

      // Traffic signals near intersections of wide roads within 260 m
      if (midDist < 260 && widthM >= 10) {
        const nodeKey = `${Math.round(a.x / 12)},${Math.round(a.z / 12)}`;
        if (!placedNodes.has(nodeKey)) {
          placedNodes.add(nodeKey);
          const sx = a.x + ux * 4.5 + nx * (halfW + 1.0);
          const sz = a.z + uz * 4.5 + nz * (halfW + 1.0);
          trafficSignals.push({ x: sx, z: sz, angle: Math.atan2(dz, dx) });
        }
      }
    }
  }

  // Zebra crosswalk stripes in 3D right above the asphalt
  for (const f of crosswalksFC.features) {
    if (!f.geometry || f.geometry.type !== "Polygon") continue;
    const ring = ringToLocalEN(f.geometry.coordinates[0], origin);
    if (ring.length < 4) continue;
    pushQuadUp(
      markWhiteB,
      ring[0].x, -ring[0].y, 0, 0,
      ring[1].x, -ring[1].y, 1, 0,
      ring[2].x, -ring[2].y, 1, 1,
      ring[3].x, -ring[3].y, 0, 1,
      0.155,
    );
  }

  return {
    asphalt: toBufferGeom(asphaltB),
    sidewalks: toBufferGeom(sidewalkB),
    markings: toBufferGeom(markWhiteB),
    yellowMarkings: toBufferGeom(markYellowB),
    parkedCars,
    streetlights,
    trafficSignals,
  };
}

/**
 * Build a crossed 5-card organic foliage cluster geometry (alpha-cutout leaf cards with soft upward-biased normals)
 * so tree canopies have real leafy silhouettes instead of faceted low-poly spheres.
 */
function createLeafClusterGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const planes: { rx: number; ry: number; rz: number; s: number }[] = [
    { rx: 0, ry: 0, rz: 0, s: 1.0 },
    { rx: 0, ry: Math.PI / 3, rz: 0.12, s: 0.96 },
    { rx: 0, ry: (2 * Math.PI) / 3, rz: -0.12, s: 0.96 },
    { rx: Math.PI * 0.38, ry: 0.4, rz: 0, s: 0.92 },
    { rx: -Math.PI * 0.36, ry: 2.1, rz: 0, s: 0.9 },
  ];
  const baseCorners = [
    [-1, -1, 0, 0, 0],
    [1, -1, 0, 1, 0],
    [1, 1, 0, 1, 1],
    [-1, 1, 0, 0, 1],
  ];
  const triIdx = [0, 1, 2, 0, 2, 3];
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (const p of planes) {
    e.set(p.rx, p.ry, p.rz);
    m.makeRotationFromEuler(e);
    for (const idx of triIdx) {
      const c = baseCorners[idx];
      v.set(c[0] * p.s, c[1] * p.s, c[2]).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      // Soft spherical + upward-biased foliage normal so leaves catch sunlight smoothly without harsh flat card seams!
      n.copy(v).add(new THREE.Vector3(0, 0.85, 0)).normalize();
      norm.push(n.x, n.y, n.z);
      uv.push(c[3], c[4]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

export interface InstancedTrees {
  group: THREE.Group;
  dispose(): void;
}

/**
 * Converts tree GeoJSON (or point list) into realistic shadow-casting InstancedMesh trees
 * with tapered trunks and multi-lobe organic foliage canopies.
 */
export function buildInstancedTrees(
  treesFC: FeatureCollection<Polygon>,
  plotTreesFC: FeatureCollection<Polygon>,
  origin: LocalOrigin,
  trunkMat: THREE.MeshStandardMaterial,
  foliageMat: THREE.MeshStandardMaterial,
): InstancedTrees {
  const group = new THREE.Group();
  const positions: { x: number; z: number; h: number; r: number; seed: number }[] = [];

  const collect = (fc: FeatureCollection<Polygon>) => {
    for (const f of fc.features) {
      if (f.properties?.kind !== "trunk" || !f.geometry || f.geometry.type !== "Polygon") continue;
      const ring = ringToLocalEN(f.geometry.coordinates[0], origin);
      if (ring.length < 3) continue;
      let sx = 0, sy = 0;
      for (const p of ring) { sx += p.x; sy += p.y; }
      const x = sx / ring.length;
      const z = -(sy / ring.length);
      const trunkTop = Number(f.properties?.top ?? 2.5);
      const seed = hash(x * 0.19, z * 0.23, 7);
      const totalH = Math.max(5.5, trunkTop * 3.1 + seed * 2.4);
      const r = 2.1 + seed * 1.4;
      positions.push({ x, z, h: totalH, r, seed });
    }
  };
  collect(treesFC);
  collect(plotTreesFC);

  if (positions.length === 0) {
    return { group, dispose() {} };
  }

  const trunkGeom = new THREE.CylinderGeometry(0.14, 0.28, 1, 7);
  trunkGeom.translate(0, 0.5, 0);
  const canopyGeom = createLeafClusterGeometry();

  const trunks = new THREE.InstancedMesh(trunkGeom, trunkMat, positions.length);
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  trunks.frustumCulled = false;

  // 4 organic crown lobes per tree for natural lush silhouette
  const LOBES = 4;
  const canopies = new THREE.InstancedMesh(canopyGeom, foliageMat, positions.length * LOBES);
  canopies.castShadow = true;
  canopies.receiveShadow = true;
  canopies.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < positions.length; i++) {
    const t = positions[i];
    const trunkH = t.h * 0.46;
    dummy.position.set(t.x, 0.12, t.z);
    dummy.rotation.set(0, t.seed * Math.PI * 2, (t.seed - 0.5) * 0.08);
    dummy.scale.set(1, trunkH, 1);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    const baseHex = FOLIAGE_COLORS[Math.floor(t.seed * FOLIAGE_COLORS.length) % FOLIAGE_COLORS.length];
    for (let l = 0; l < LOBES; l++) {
      const idx = i * LOBES + l;
      const ls = hash(t.x + l * 3.7, t.z - l * 2.1, 13);
      const ang = t.seed * 6.28 + l * 2.09;
      const spread = l === 0 ? 0 : t.r * (0.34 + ls * 0.24);
      const cy = trunkH * 0.86 + (l === 0 ? t.r * 0.55 : t.r * (0.22 + ls * 0.34));
      const lr = l === 0 ? t.r * 0.96 : t.r * (0.62 + ls * 0.26);

      dummy.position.set(t.x + Math.cos(ang) * spread, cy, t.z + Math.sin(ang) * spread);
      dummy.rotation.set(ls * 0.6, ang, ls * 0.4);
      dummy.scale.set(lr, lr * (0.76 + ls * 0.22), lr);
      dummy.updateMatrix();
      canopies.setMatrixAt(idx, dummy.matrix);

      // Subtle brightness variation per lobe (upper lobe catches more sunlight)
      color.setHex(baseHex);
      const shade = l === 0 ? 1.08 : 0.84 + ls * 0.24;
      color.multiplyScalar(shade);
      canopies.setColorAt(idx, color);
    }
  }

  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;

  group.add(trunks, canopies);
  return {
    group,
    dispose() {
      trunkGeom.dispose();
      canopyGeom.dispose();
    },
  };
}

export interface InstancedStreetFurniture {
  group: THREE.Group;
  bulbMat: THREE.MeshStandardMaterial;
  dispose(): void;
}

/**
 * Builds instanced curved-arm Bangkok streetlights and intersection traffic signals.
 */
export function buildStreetFurniture(
  streetlights: { x: number; z: number; armAngle: number }[],
  trafficSignals: { x: number; z: number; angle: number }[],
  poleMat: THREE.MeshStandardMaterial,
  bulbMat: THREE.MeshStandardMaterial,
): InstancedStreetFurniture {
  const group = new THREE.Group();
  const disposables: THREE.BufferGeometry[] = [];
  const dummy = new THREE.Object3D();

  if (streetlights.length > 0) {
    const poleGeom = new THREE.CylinderGeometry(0.06, 0.11, 6.2, 6);
    poleGeom.translate(0, 3.1, 0);
    const armGeom = new THREE.BoxGeometry(1.5, 0.09, 0.09);
    armGeom.translate(0.75, 6.1, 0);
    const lampGeom = new THREE.BoxGeometry(0.55, 0.12, 0.24);
    lampGeom.translate(1.45, 6.02, 0);
    disposables.push(poleGeom, armGeom, lampGeom);

    const poles = new THREE.InstancedMesh(poleGeom, poleMat, streetlights.length);
    const arms = new THREE.InstancedMesh(armGeom, poleMat, streetlights.length);
    const lamps = new THREE.InstancedMesh(lampGeom, bulbMat, streetlights.length);
    poles.castShadow = true;
    poles.frustumCulled = false;
    arms.frustumCulled = false;
    lamps.frustumCulled = false;

    for (let i = 0; i < streetlights.length; i++) {
      const s = streetlights[i];
      dummy.position.set(s.x, 0.15, s.z);
      dummy.rotation.set(0, -s.armAngle, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      arms.setMatrixAt(i, dummy.matrix);
      lamps.setMatrixAt(i, dummy.matrix);
    }
    poles.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
    group.add(poles, arms, lamps);
  }

  if (trafficSignals.length > 0) {
    const sigPoleGeom = new THREE.CylinderGeometry(0.08, 0.12, 5.2, 6);
    sigPoleGeom.translate(0, 2.6, 0);
    const boxGeom = new THREE.BoxGeometry(0.32, 0.95, 0.32);
    boxGeom.translate(0, 4.9, 0);
    disposables.push(sigPoleGeom, boxGeom);

    const sigPoles = new THREE.InstancedMesh(sigPoleGeom, poleMat, trafficSignals.length);
    const sigBoxes = new THREE.InstancedMesh(boxGeom, poleMat, trafficSignals.length);
    sigPoles.frustumCulled = false;
    sigBoxes.frustumCulled = false;
    for (let i = 0; i < trafficSignals.length; i++) {
      const s = trafficSignals[i];
      dummy.position.set(s.x, 0.15, s.z);
      dummy.rotation.set(0, -s.angle, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sigPoles.setMatrixAt(i, dummy.matrix);
      sigBoxes.setMatrixAt(i, dummy.matrix);
    }
    sigPoles.instanceMatrix.needsUpdate = true;
    sigBoxes.instanceMatrix.needsUpdate = true;
    group.add(sigPoles, sigBoxes);
  }

  return {
    group,
    bulbMat,
    dispose() {
      for (const g of disposables) g.dispose();
    },
  };
}

export interface InstancedVehicleFleet {
  group: THREE.Group;
  updateTraffic(elapsedSec: number): void;
  setLightsIntensity(intensity: number): void;
  dispose(): void;
}

/**
 * Builds shadow-casting, metallic PBR instanced vehicles (both parked curbside cars
 * and live animated traffic agents) with tinted glass cabins, headlights, and taillights.
 */
export function buildVehicleFleet(
  agents: TrafficAgent[],
  parked: RoadNetworkGeometries["parkedCars"],
  origin: LocalOrigin,
  bodyMat: THREE.MeshStandardMaterial,
  cabinMat: THREE.MeshStandardMaterial,
): InstancedVehicleFleet {
  const group = new THREE.Group();
  const total = agents.length + parked.length;
  if (total === 0) {
    return { group, updateTraffic() {}, setLightsIntensity() {}, dispose() {} };
  }

  // Sculpted sedan/SUV lower body silhouette (sloped hood & trunk instead of sharp cube!)
  const carShape = new THREE.Shape();
  carShape.moveTo(-0.5, -0.5);
  carShape.lineTo(0.5, -0.5);
  carShape.lineTo(0.5, 0.05);
  carShape.lineTo(0.42, 0.38);
  carShape.lineTo(0.24, 0.5);
  carShape.lineTo(-0.34, 0.5);
  carShape.lineTo(-0.48, 0.32);
  carShape.lineTo(-0.5, 0.0);
  carShape.closePath();
  const bodyGeom = new THREE.ExtrudeGeometry(carShape, { depth: 1, bevelEnabled: false });
  bodyGeom.translate(0, 0, -0.5);

  // Sloped windshield + cabin silhouette
  const cabShape = new THREE.Shape();
  cabShape.moveTo(-0.34, -0.5);
  cabShape.lineTo(0.28, -0.5);
  cabShape.lineTo(0.14, 0.38);
  cabShape.lineTo(-0.22, 0.38);
  cabShape.closePath();
  const cabinGeom = new THREE.ExtrudeGeometry(cabShape, { depth: 0.82, bevelEnabled: false });
  cabinGeom.translate(0, 0, -0.41);

  const headGeom = new THREE.BoxGeometry(0.08, 0.18, 0.72);
  const tailGeom = new THREE.BoxGeometry(0.08, 0.16, 0.72);
  const shadowGeom = new THREE.PlaneGeometry(1.16, 1.18);
  shadowGeom.rotateX(-Math.PI / 2);

  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff6dc,
    emissive: 0xfff0c2,
    emissiveIntensity: 0.15,
    roughness: 0.2,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xff2a1f,
    emissiveIntensity: 0.25,
    roughness: 0.25,
  });
  const carShadowMat = new THREE.MeshBasicMaterial({
    color: 0x0b0d10,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  const bodies = new THREE.InstancedMesh(bodyGeom, bodyMat, total);
  const cabins = new THREE.InstancedMesh(cabinGeom, cabinMat, total);
  const heads = new THREE.InstancedMesh(headGeom, headMat, total);
  const tails = new THREE.InstancedMesh(tailGeom, tailMat, total);
  const shadows = new THREE.InstancedMesh(shadowGeom, carShadowMat, total);
  bodies.castShadow = true;
  bodies.receiveShadow = true;
  cabins.castShadow = true;
  bodies.frustumCulled = false;
  cabins.frustumCulled = false;
  heads.frustumCulled = false;
  tails.frustumCulled = false;
  shadows.frustumCulled = false;

  // Precompute local coordinates for each moving traffic agent so per-frame updates do zero projections!
  const localAgents = agents.map((ag, idx) => {
    const aLL = utm47NToLonLat(ag.a);
    const bLL = utm47NToLonLat({ x: ag.a.x + ag.dx, y: ag.a.y + ag.dy });
    const aEN = lonLatToLocalEN(aLL, origin);
    const bEN = lonLatToLocalEN(bLL, origin);
    const dx = bEN.x - aEN.x;
    const dz = -(bEN.y - aEN.y);
    const angle = ag.dir >= 0 ? Math.atan2(dz, dx) : Math.atan2(-dz, -dx);
    const colHex = ag.isBus
      ? 0xc8432b // authentic Bangkok cream-red / orange BMTA city bus
      : REAL_CAR_COLORS[idx % REAL_CAR_COLORS.length];
    return {
      ax: aEN.x + ag.laneX,
      az: -aEN.y - ag.laneY,
      dx,
      dz,
      segLen: ag.segLen,
      dir: ag.dir,
      phase: ag.phase,
      speedMps: ag.speedMps,
      isBus: ag.isBus,
      len: ag.carLen,
      wid: ag.carWid,
      angle,
      colHex,
    };
  });

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const placeVehicle = (
    idx: number,
    x: number,
    z: number,
    angle: number,
    len: number,
    wid: number,
    bodyH: number,
    isBus: boolean,
  ) => {
    const rotY = -angle;
    const baseY = 0.22;
    dummy.position.set(x, baseY + bodyH * 0.5, z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(len, bodyH, wid);
    dummy.updateMatrix();
    bodies.setMatrixAt(idx, dummy.matrix);

    if (isBus) {
      // Bus panoramic tinted window band
      dummy.position.set(x, baseY + bodyH * 0.62, z);
      dummy.scale.set(len * 1.62, bodyH * 0.72, wid * 1.22);
      dummy.updateMatrix();
      cabins.setMatrixAt(idx, dummy.matrix);
    } else {
      const cos = Math.cos(angle), sin = Math.sin(angle);
      dummy.position.set(x - cos * len * 0.06, baseY + bodyH + 0.28, z - sin * len * 0.06);
      dummy.scale.set(len, 0.92, wid);
      dummy.updateMatrix();
      cabins.setMatrixAt(idx, dummy.matrix);
    }

    const cos = Math.cos(angle), sin = Math.sin(angle);
    const frontOff = len * 0.5;
    dummy.position.set(x + cos * frontOff, baseY + bodyH * 0.55, z + sin * frontOff);
    dummy.scale.set(1, 1, wid);
    dummy.updateMatrix();
    heads.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x - cos * frontOff, baseY + bodyH * 0.55, z - sin * frontOff);
    dummy.scale.set(1, 1, wid);
    dummy.updateMatrix();
    tails.setMatrixAt(idx, dummy.matrix);

    // Grounded contact shadow directly underneath vehicle (eliminates floating-car look!)
    dummy.position.set(x, 0.152, z);
    dummy.scale.set(len, 1, wid);
    dummy.updateMatrix();
    shadows.setMatrixAt(idx, dummy.matrix);
  };

  // Set colors once
  for (let i = 0; i < localAgents.length; i++) {
    color.setHex(localAgents[i].colHex);
    bodies.setColorAt(i, color);
  }
  for (let i = 0; i < parked.length; i++) {
    const p = parked[i];
    const idx = localAgents.length + i;
    color.setHex(p.color);
    bodies.setColorAt(idx, color);
    placeVehicle(idx, p.x, p.z, p.angle, p.isSUV ? 4.6 : 4.2, p.isSUV ? 1.9 : 1.75, p.isSUV ? 0.98 : 0.82, false);
  }
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;

  function updateTraffic(elapsedSec: number) {
    for (let i = 0; i < localAgents.length; i++) {
      const ag = localAgents[i];
      const raw = ag.phase + (elapsedSec * ag.speedMps) / Math.max(1, ag.segLen);
      const t = ag.dir >= 0 ? raw - Math.floor(raw) : 1 - (raw - Math.floor(raw));
      const x = ag.ax + ag.dx * t;
      const z = ag.az + ag.dz * t;
      placeVehicle(i, x, z, ag.angle, ag.len, ag.wid, ag.isBus ? 2.4 : 0.84, ag.isBus);
    }
    bodies.instanceMatrix.needsUpdate = true;
    cabins.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    tails.instanceMatrix.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = true;
  }

  updateTraffic(0);
  group.add(shadows, bodies, cabins, heads, tails);

  return {
    group,
    updateTraffic,
    setLightsIntensity(intensity: number) {
      headMat.emissiveIntensity = 0.15 + intensity * 2.2;
      tailMat.emissiveIntensity = 0.25 + intensity * 1.9;
    },
    dispose() {
      bodyGeom.dispose();
      cabinGeom.dispose();
      headGeom.dispose();
      tailGeom.dispose();
      shadowGeom.dispose();
      headMat.dispose();
      tailMat.dispose();
      carShadowMat.dispose();
    },
  };
}

/**
 * Builds shadow-receiving landscaped park & grass polygons in Three.js.
 */
export function buildParks3D(
  grassFC: FeatureCollection<Polygon>,
  origin: LocalOrigin,
): { turf: THREE.BufferGeometry | null; curbs: THREE.BufferGeometry | null } {
  const turfB = makeSimpleBuilder();
  const curbB = makeSimpleBuilder();

  for (const f of grassFC.features) {
    if (!f.geometry || f.geometry.type !== "Polygon") continue;
    const name = String(f.properties?.name ?? "");
    const top = Number(f.properties?.top ?? 0.25);
    const ring = ringToLocalEN(f.geometry.coordinates[0], origin);
    if (ring.length < 3) continue;

    const target = name === "park-curb" ? curbB : turfB;
    const contour = ring.map((p) => new THREE.Vector2(p.x, p.y));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    const y = name === "park-curb" ? 0.15 : Math.min(0.24, top);
    for (const [ia, ib, ic] of faces) {
      const a = contour[ia], b = contour[ib], c = contour[ic];
      // Check orientation for +Y normal (Z = -y)
      const e1x = c.x - a.x, e1z = -c.y - -a.y;
      const e2x = b.x - a.x, e2z = -b.y - -a.y;
      const cy = e1z * e2x - e1x * e2z;
      if (cy >= 0) {
        target.pos.push(a.x, y, -a.y, c.x, y, -c.y, b.x, y, -b.y);
        target.uv.push(a.x / 10, a.y / 10, c.x / 10, c.y / 10, b.x / 10, b.y / 10);
      } else {
        target.pos.push(a.x, y, -a.y, b.x, y, -b.y, c.x, y, -c.y);
        target.uv.push(a.x / 10, a.y / 10, b.x / 10, b.y / 10, c.x / 10, c.y / 10);
      }
      target.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    }
  }

  return { turf: toBufferGeom(turfB), curbs: toBufferGeom(curbB) };
}

/**
 * Builds reflective tropical water polygons (Benchasiri / Benjakitti park lakes, khlongs) in Three.js.
 */
export function buildWater3D(
  waterFC: FeatureCollection<Polygon>,
  origin: LocalOrigin,
): THREE.BufferGeometry | null {
  const waterB = makeSimpleBuilder();
  for (const f of waterFC.features) {
    if (!f.geometry || f.geometry.type !== "Polygon") continue;
    const ring = ringToLocalEN(f.geometry.coordinates[0], origin);
    if (ring.length < 3) continue;
    const contour = ring.map((p) => new THREE.Vector2(p.x, p.y));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    const y = 0.08;
    for (const [ia, ib, ic] of faces) {
      const a = contour[ia], b = contour[ib], c = contour[ic];
      const e1x = c.x - a.x, e1z = -c.y - -a.y;
      const e2x = b.x - a.x, e2z = -b.y - -a.y;
      const cy = e1z * e2x - e1x * e2z;
      if (cy >= 0) {
        waterB.pos.push(a.x, y, -a.y, c.x, y, -c.y, b.x, y, -b.y);
        waterB.uv.push(a.x / 16, a.y / 16, c.x / 16, c.y / 16, b.x / 16, b.y / 16);
      } else {
        waterB.pos.push(a.x, y, -a.y, b.x, y, -b.y, c.x, y, -c.y);
        waterB.uv.push(a.x / 16, a.y / 16, b.x / 16, b.y / 16, c.x / 16, c.y / 16);
      }
      waterB.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    }
  }
  return toBufferGeom(waterB);
}

export interface BTSViaduct3D {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Builds the iconic Bangkok BTS Skytrain elevated concrete viaduct (deck, parapets, support piers, track bed)
 * from real OSM elevated railway geometries (e.g., BTS Sukhumvit Line along Sukhumvit Road).
 */
export function buildBTSViaduct3D(
  railsFC: FeatureCollection<LineString>,
  origin: LocalOrigin,
  concreteMat: THREE.Material,
): BTSViaduct3D {
  const group = new THREE.Group();
  const disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
  if (!railsFC.features.length) {
    return { group, dispose: () => {} };
  }

  const deckB = makeSimpleBuilder();
  const trackB = makeSimpleBuilder();
  const pierCenters: { x: number; z: number }[] = [];
  const PIER_SPACING_M = 28;
  const DECK_Y0 = 8.4;
  const DECK_Y1 = 9.7;
  const PARAPET_Y1 = 10.9;

  for (const f of railsFC.features) {
    if (!f.geometry || f.geometry.type !== "LineString") continue;
    const pts = f.geometry.coordinates.map(([lon, lat]) => lonLatToLocalEN({ lon, lat }, origin));
    if (pts.length < 2) continue;

    let distSincePier = PIER_SPACING_M * 0.5;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const ax = a.x, az = -a.y;
      const bx = b.x, bz = -b.y;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.5) continue;

      // Box-girder concrete viaduct deck
      pushStripBox(deckB, ax, az, bx, bz, 2.35, DECK_Y0, DECK_Y1, 6, 8);
      // Dark ballast/track bed on top of deck
      pushStripBox(trackB, ax, az, bx, bz, 1.75, DECK_Y1, DECK_Y1 + 0.14, 4, 6);

      // Left & right acoustic concrete parapets
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      for (const side of [-1, 1]) {
        const ox = nx * 2.2 * side;
        const oz = nz * 2.2 * side;
        pushStripBox(deckB, ax + ox, az + oz, bx + ox, bz + oz, 0.22, DECK_Y1, PARAPET_Y1, 2, 6);
      }

      // Place concrete support piers along the viaduct (deduplicated for parallel dual tracks)
      let pos = 0;
      while (pos < len) {
        const rem = PIER_SPACING_M - distSincePier;
        if (pos + rem <= len) {
          pos += rem;
          const t = pos / len;
          const px = ax + (bx - ax) * t;
          const pz = az + (bz - az) * t;
          if (!pierCenters.some((c) => Math.hypot(c.x - px, c.z - pz) < 12)) {
            pierCenters.push({ x: px, z: pz });
          }
          distSincePier = 0;
        } else {
          distSincePier += len - pos;
          break;
        }
      }
    }
  }

  const deckGeom = toBufferGeom(deckB);
  if (deckGeom) {
    const deckMesh = new THREE.Mesh(deckGeom, concreteMat);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    deckMesh.frustumCulled = false;
    deckMesh.renderOrder = 3;
    group.add(deckMesh);
    disposables.push(deckGeom);
  }

  const trackGeom = toBufferGeom(trackB);
  if (trackGeom) {
    const trackMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.9, metalness: 0.15 });
    const trackMesh = new THREE.Mesh(trackGeom, trackMat);
    trackMesh.receiveShadow = true;
    trackMesh.frustumCulled = false;
    trackMesh.renderOrder = 3;
    group.add(trackMesh);
    disposables.push(trackGeom, trackMat);
  }

  if (pierCenters.length > 0) {
    const pierGeom = new THREE.CylinderGeometry(0.85, 0.95, DECK_Y0 + 0.2, 10);
    pierGeom.translate(0, (DECK_Y0 + 0.2) / 2, 0);
    const capGeom = new THREE.BoxGeometry(5.6, 0.9, 2.2);
    capGeom.translate(0, DECK_Y0 - 0.35, 0);
    const piers = new THREE.InstancedMesh(pierGeom, concreteMat, pierCenters.length);
    const caps = new THREE.InstancedMesh(capGeom, concreteMat, pierCenters.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pierCenters.length; i++) {
      dummy.position.set(pierCenters[i].x, 0, pierCenters[i].z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      piers.setMatrixAt(i, dummy.matrix);
      caps.setMatrixAt(i, dummy.matrix);
    }
    piers.castShadow = true;
    piers.receiveShadow = true;
    piers.frustumCulled = false;
    piers.renderOrder = 2;
    caps.castShadow = true;
    caps.receiveShadow = true;
    caps.frustumCulled = false;
    caps.renderOrder = 2;
    group.add(piers, caps);
    disposables.push(pierGeom, capGeom);
  }

  return {
    group,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
