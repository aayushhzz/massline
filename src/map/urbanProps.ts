// Photorealistic urban environment meshes for Three.js + MapLibre:
// Textured asphalt roads with raised sidewalks, lane markings & crosswalks,
// organic multi-lobe instanced 3D trees, metallic PBR moving & parked vehicles with lights,
// curved-arm streetlights, traffic signals, and shadow-receiving urban ground & parks.
import * as THREE from "three";
import type { FeatureCollection, LineString, Polygon } from "geojson";
import { lonLatToLocalEN, ringToLocalEN, type LocalOrigin } from "./stylized3d";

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
