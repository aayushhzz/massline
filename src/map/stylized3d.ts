// World Gacha-inspired Three.js custom layer for MapLibre GL JS:
// flat-shaded architectural meshes + crisp EdgesGeometry ink outlines + foreground LOD
// + Day / Dusk / Night lighting presets and Plain+Lines / Line Art / Plain look modes.
import * as THREE from "three";
import {
  MercatorCoordinate,
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MaplibreMap,
} from "maplibre-gl";
import type { Feature, FeatureCollection, Polygon } from "geojson";
import type { LL } from "../state/model";

export type LookMode = "color-lines" | "line-art" | "plain";
export type TimeOfDay = "day" | "dusk" | "night";

export interface LookPreset {
  id: LookMode;
  label: string;
  showLines: boolean;
  paperClay: boolean;
}

export const LOOK_PRESETS: Record<LookMode, LookPreset> = {
  "color-lines": { id: "color-lines", label: "Plain + Lines", showLines: true, paperClay: false },
  "line-art": { id: "line-art", label: "Line Art", showLines: true, paperClay: true },
  plain: { id: "plain", label: "Plain", showLines: false, paperClay: false },
};

export interface TimePreset {
  id: TimeOfDay;
  label: string;
  bgColor: string;
  sky: {
    "sky-color": string;
    "horizon-color": string;
    "fog-color": string;
    "sky-horizon-blend": number;
    "horizon-fog-blend": number;
    "fog-ground-blend": number;
  };
  mapLight: { color: string; intensity: number; position: [number, number, number] };
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  fillColor: number;
  fillIntensity: number;
  cityEmissive: number;
  cityEmissiveIntensity: number;
  designEmissive: number;
  designEmissiveIntensity: number;
  inkColor: number;
}

export const TIME_PRESETS: Record<TimeOfDay, TimePreset> = {
  day: {
    id: "day",
    label: "Day",
    bgColor: "#7db850",
    sky: {
      "sky-color": "#6ec1f0",
      "horizon-color": "#d8eefc",
      "fog-color": "#cfe7f5",
      "sky-horizon-blend": 0.45,
      "horizon-fog-blend": 0.65,
      "fog-ground-blend": 0.55,
    },
    mapLight: { color: "#fff6e5", intensity: 0.55, position: [1.35, 205, 40] },
    hemiSky: 0xdff2ff,
    hemiGround: 0x6b7a5e,
    hemiIntensity: 0.95,
    sunColor: 0xfff6e0,
    sunIntensity: 1.15,
    sunPos: [140, 220, 90],
    fillColor: 0xaad4ff,
    fillIntensity: 0.35,
    cityEmissive: 0x000000,
    cityEmissiveIntensity: 0,
    designEmissive: 0x000000,
    designEmissiveIntensity: 0,
    inkColor: 0x16191f,
  },
  dusk: {
    id: "dusk",
    label: "Dusk",
    bgColor: "#536d4b",
    sky: {
      "sky-color": "#2f3d6e",
      "horizon-color": "#f08c55",
      "fog-color": "#d88a68",
      "sky-horizon-blend": 0.55,
      "horizon-fog-blend": 0.7,
      "fog-ground-blend": 0.6,
    },
    mapLight: { color: "#ffae70", intensity: 0.5, position: [1.5, 250, 18] },
    hemiSky: 0x7b88c8,
    hemiGround: 0x4b3b34,
    hemiIntensity: 0.72,
    sunColor: 0xff9a52,
    sunIntensity: 1.35,
    sunPos: [-220, 75, 110],
    fillColor: 0x6b7fd9,
    fillIntensity: 0.45,
    cityEmissive: 0xffb35c,
    cityEmissiveIntensity: 0.12,
    designEmissive: 0xffcf7a,
    designEmissiveIntensity: 0.22,
    inkColor: 0x1a1524,
  },
  night: {
    id: "night",
    label: "Night",
    bgColor: "#1d2928",
    sky: {
      "sky-color": "#0b1224",
      "horizon-color": "#1e2e4f",
      "fog-color": "#16223b",
      "sky-horizon-blend": 0.5,
      "horizon-fog-blend": 0.7,
      "fog-ground-blend": 0.65,
    },
    mapLight: { color: "#8fb2ff", intensity: 0.32, position: [1.3, 180, 48] },
    hemiSky: 0x2e4575,
    hemiGround: 0x151b26,
    hemiIntensity: 0.55,
    sunColor: 0x9ec0ff,
    sunIntensity: 0.65,
    sunPos: [100, 180, -120],
    fillColor: 0x425b99,
    fillIntensity: 0.3,
    cityEmissive: 0xffc870,
    cityEmissiveIntensity: 0.24,
    designEmissive: 0xffe29c,
    designEmissiveIntensity: 0.36,
    inkColor: 0x090d16,
  },
};

export interface LocalOrigin {
  x: number;
  y: number;
  z: number;
  meterScale: number;
}

export function makeLocalOrigin(ll: LL): LocalOrigin {
  const mc = MercatorCoordinate.fromLngLat([ll.lon, ll.lat], 0);
  return { x: mc.x, y: mc.y, z: mc.z ?? 0, meterScale: mc.meterInMercatorCoordinateUnits() };
}

/** Convert lon/lat to local metres (x = East, y = North) relative to origin. */
export function lonLatToLocalEN(ll: LL, origin: LocalOrigin): { x: number; y: number } {
  const mc = MercatorCoordinate.fromLngLat([ll.lon, ll.lat], 0);
  return {
    x: (mc.x - origin.x) / origin.meterScale,
    y: -(mc.y - origin.y) / origin.meterScale,
  };
}

/** Convert a GeoJSON ring ([lon, lat][]) to local East/North metres, dropping duplicate closing point. */
export function ringToLocalEN(ring: number[][], origin: LocalOrigin): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < ring.length; i++) {
    const c = ring[i];
    if (!c || c.length < 2) continue;
    const p = lonLatToLocalEN({ lon: c[0], lat: c[1] }, origin);
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 1e-4) continue;
    pts.push(p);
  }
  if (pts.length > 1) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-4) pts.pop();
  }
  return pts;
}

export function ringCentroid(pts: { x: number; y: number }[]): { x: number; y: number } {
  let sx = 0;
  let sy = 0;
  for (const p of pts) {
    sx += p.x;
    sy += p.y;
  }
  const n = pts.length || 1;
  return { x: sx / n, y: sy / n };
}

export function isInForeground(
  pts: { x: number; y: number }[],
  focusEN: { x: number; y: number },
  radiusM: number,
): boolean {
  const c = ringCentroid(pts);
  const dx = c.x - focusEN.x;
  const dy = c.y - focusEN.y;
  return dx * dx + dy * dy <= radiusM * radiusM;
}

function mergeNonIndexedMeshGeoms(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geoms.length === 0) return null;
  let totalVerts = 0;
  for (const g of geoms) totalVerts += g.attributes.position.count;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of geoms) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const col = g.attributes.color as THREE.BufferAttribute;
    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    colors.set(col.array as Float32Array, offset * 3);
    offset += pos.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  merged.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return merged;
}

function mergeLineGeoms(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geoms.length === 0) return null;
  let totalVerts = 0;
  for (const g of geoms) totalVerts += g.attributes.position.count;
  const positions = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of geoms) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    positions.set(pos.array as Float32Array, offset * 3);
    offset += pos.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return merged;
}

export interface ExtrudedBundle {
  meshGeom: THREE.BufferGeometry | null;
  lineGeom: THREE.BufferGeometry | null;
  featureCount: number;
  foregroundCount: number;
}

export interface BuildBundleOptions {
  defaultColor: string;
  focusLL?: LL;
  foregroundRadiusM?: number; // Omit or Infinity to outline every feature
  edgeThresholdDeg?: number;
}

/**
 * Convert a GeoJSON FeatureCollection of extruded Polygons (with `base`, `top`, optional `color`)
 * into a single merged vertex-colored BufferGeometry + a single merged EdgesGeometry for ink lines.
 */
export function buildExtrudedBundle(
  fc: FeatureCollection,
  origin: LocalOrigin,
  opts: BuildBundleOptions,
): ExtrudedBundle {
  const meshGeoms: THREE.BufferGeometry[] = [];
  const lineGeoms: THREE.BufferGeometry[] = [];
  const focusEN = opts.focusLL ? lonLatToLocalEN(opts.focusLL, origin) : { x: 0, y: 0 };
  const fgRadius = opts.foregroundRadiusM ?? Infinity;
  const edgeThreshold = opts.edgeThresholdDeg ?? 18;
  const tmpColor = new THREE.Color();
  let featureCount = 0;
  let foregroundCount = 0;

  for (const f of fc.features as Feature<Polygon>[]) {
    if (!f.geometry || f.geometry.type !== "Polygon") continue;
    const props = (f.properties ?? {}) as { base?: number; top?: number; color?: string };
    const base = Number(props.base ?? 0);
    const top = Number(props.top ?? 0);
    const depth = top - base;
    if (!Number.isFinite(depth) || depth <= 0.05) continue;

    const coords = f.geometry.coordinates;
    if (!coords.length) continue;
    const outer = ringToLocalEN(coords[0], origin);
    if (outer.length < 3) continue;

    const shape = new THREE.Shape();
    shape.moveTo(outer[0].x, outer[0].y);
    for (let i = 1; i < outer.length; i++) shape.lineTo(outer[i].x, outer[i].y);
    shape.closePath();

    for (let h = 1; h < coords.length; h++) {
      const holePts = ringToLocalEN(coords[h], origin);
      if (holePts.length < 3) continue;
      const hole = new THREE.Path();
      hole.moveTo(holePts[0].x, holePts[0].y);
      for (let i = 1; i < holePts.length; i++) hole.lineTo(holePts[i].x, holePts[i].y);
      hole.closePath();
      shape.holes.push(hole);
    }

    const raw = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
    // Rotate from (East, North, +Up) into Three.js local (East, Up, South) and lift to `base`.
    raw.rotateX(-Math.PI / 2);
    raw.translate(0, base, 0);

    const inFg = fgRadius === Infinity || isInForeground(outer, focusEN, fgRadius);
    if (inFg) {
      foregroundCount++;
      lineGeoms.push(new THREE.EdgesGeometry(raw, edgeThreshold));
    }

    const nonIndexed = raw.index ? raw.toNonIndexed() : raw;
    if (nonIndexed !== raw) raw.dispose();
    nonIndexed.computeVertexNormals();

    tmpColor.set(typeof props.color === "string" ? props.color : opts.defaultColor);
    const count = nonIndexed.attributes.position.count;
    const colArr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colArr[i * 3] = tmpColor.r;
      colArr[i * 3 + 1] = tmpColor.g;
      colArr[i * 3 + 2] = tmpColor.b;
    }
    nonIndexed.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
    meshGeoms.push(nonIndexed);
    featureCount++;
  }

  return {
    meshGeom: mergeNonIndexedMeshGeoms(meshGeoms),
    lineGeom: mergeLineGeoms(lineGeoms),
    featureCount,
    foregroundCount,
  };
}

export interface Stylized3DController {
  layer: CustomLayerInterface;
  setCityBuildings(fc: FeatureCollection, focusLL: LL): void;
  setDesign(fc: FeatureCollection): void;
  setEnvelope(fc: FeatureCollection): void;
  setLook(look: LookMode): void;
  setTime(time: TimeOfDay): void;
  setLineOpacity(opacity: number): void;
  getState(): { look: LookMode; time: TimeOfDay; lineOpacity: number; foregroundRadiusM: number };
  dispose(): void;
}

const PAPER_CLAY_CITY = 0xf1eee6;
const PAPER_CLAY_DESIGN = 0xffffff;
const ENVELOPE_COLOR = 0x3b82c4;
const ENVELOPE_LINE_COLOR = 0x1e5c99;
const FOREGROUND_RADIUS_M = 220;

export function createStylized3DLayer(id: string, originLL: LL): Stylized3DController {
  const origin = makeLocalOrigin(originLL);
  let mapRef: MaplibreMap | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();

  // Precompute local-to-Mercator matrix (East=+X, Up=+Y, South=+Z).
  const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const modelMatrix = new THREE.Matrix4()
    .makeTranslation(origin.x, origin.y, origin.z)
    .scale(new THREE.Vector3(origin.meterScale, -origin.meterScale, origin.meterScale))
    .multiply(rotX);

  // Lights
  const hemi = new THREE.HemisphereLight(0xdff2ff, 0x6b7a5e, 0.95);
  const sun = new THREE.DirectionalLight(0xfff6e0, 1.15);
  sun.position.set(140, 220, 90);
  const fill = new THREE.DirectionalLight(0xaad4ff, 0.35);
  fill.position.set(-140, 90, -100);
  scene.add(hemi, sun, fill);

  // Materials
  const cityMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const designMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const envelopeMat = new THREE.MeshLambertMaterial({
    color: ENVELOPE_COLOR,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const cityLineMat = new THREE.LineBasicMaterial({ color: 0x16191f, transparent: true, opacity: 0.85 });
  const designLineMat = new THREE.LineBasicMaterial({ color: 0x101318, transparent: true, opacity: 0.95 });
  const envelopeLineMat = new THREE.LineBasicMaterial({ color: ENVELOPE_LINE_COLOR, transparent: true, opacity: 0.82 });

  // Groups
  let cityMesh: THREE.Mesh | null = null;
  let cityLines: THREE.LineSegments | null = null;
  let designMesh: THREE.Mesh | null = null;
  let designLines: THREE.LineSegments | null = null;
  let envelopeMesh: THREE.Mesh | null = null;
  let envelopeLines: THREE.LineSegments | null = null;

  let look: LookMode = "color-lines";
  let time: TimeOfDay = "day";
  let lineOpacity = 0.85;

  function applyLookAndTime() {
    const lp = LOOK_PRESETS[look];
    const tp = TIME_PRESETS[time];

    hemi.color.setHex(tp.hemiSky);
    hemi.groundColor.setHex(tp.hemiGround);
    hemi.intensity = lp.paperClay ? 1.1 : tp.hemiIntensity;

    sun.color.setHex(lp.paperClay ? 0xffffff : tp.sunColor);
    sun.intensity = lp.paperClay ? 0.75 : tp.sunIntensity;
    sun.position.set(tp.sunPos[0], tp.sunPos[1], tp.sunPos[2]);

    fill.color.setHex(lp.paperClay ? 0xeef3ff : tp.fillColor);
    fill.intensity = lp.paperClay ? 0.25 : tp.fillIntensity;

    cityMat.vertexColors = !lp.paperClay;
    cityMat.color.setHex(lp.paperClay ? PAPER_CLAY_CITY : 0xffffff);
    cityMat.emissive.setHex(lp.paperClay ? 0x000000 : tp.cityEmissive);
    cityMat.emissiveIntensity = lp.paperClay ? 0 : tp.cityEmissiveIntensity;
    cityMat.needsUpdate = true;

    designMat.vertexColors = !lp.paperClay;
    designMat.color.setHex(lp.paperClay ? PAPER_CLAY_DESIGN : 0xffffff);
    designMat.emissive.setHex(lp.paperClay ? 0x000000 : tp.designEmissive);
    designMat.emissiveIntensity = lp.paperClay ? 0 : tp.designEmissiveIntensity;
    designMat.needsUpdate = true;

    const showLines = lp.showLines && lineOpacity > 0.01;
    cityLineMat.color.setHex(tp.inkColor);
    cityLineMat.opacity = lineOpacity;
    cityLineMat.visible = showLines;

    designLineMat.color.setHex(tp.inkColor);
    designLineMat.opacity = Math.min(1, lineOpacity + 0.12);
    designLineMat.visible = showLines;

    envelopeLineMat.opacity = showLines ? Math.min(0.95, lineOpacity + 0.05) : 0.45;

    if (cityLines) cityLines.visible = showLines;
    if (designLines) designLines.visible = showLines;

    mapRef?.triggerRepaint();
  }

  function replacePair(
    oldMesh: THREE.Mesh | null,
    oldLines: THREE.LineSegments | null,
    bundle: ExtrudedBundle,
    mat: THREE.Material,
    lineMat: THREE.LineBasicMaterial,
    renderOrder: number,
  ): [THREE.Mesh | null, THREE.LineSegments | null] {
    if (oldMesh) {
      scene.remove(oldMesh);
      oldMesh.geometry.dispose();
    }
    if (oldLines) {
      scene.remove(oldLines);
      oldLines.geometry.dispose();
    }
    let nextMesh: THREE.Mesh | null = null;
    let nextLines: THREE.LineSegments | null = null;
    if (bundle.meshGeom) {
      nextMesh = new THREE.Mesh(bundle.meshGeom, mat);
      nextMesh.frustumCulled = false;
      nextMesh.renderOrder = renderOrder;
      scene.add(nextMesh);
    }
    if (bundle.lineGeom) {
      nextLines = new THREE.LineSegments(bundle.lineGeom, lineMat);
      nextLines.frustumCulled = false;
      nextLines.renderOrder = renderOrder + 1;
      nextLines.visible = lineMat.visible;
      scene.add(nextLines);
    }
    mapRef?.triggerRepaint();
    return [nextMesh, nextLines];
  }

  const layer: CustomLayerInterface = {
    id,
    type: "custom",
    renderingMode: "3d",
    onAdd(map: MaplibreMap, gl: WebGL2RenderingContext) {
      mapRef = map;
      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: true,
      });
      renderer.autoClear = false;
      applyLookAndTime();
    },
    render(_gl: WebGL2RenderingContext, options: CustomRenderMethodInput) {
      if (!renderer) return;
      const m = new THREE.Matrix4().fromArray(options.defaultProjectionData.mainMatrix as unknown as number[]);
      camera.projectionMatrix.copy(m).multiply(modelMatrix);
      renderer.resetState();
      renderer.render(scene, camera);
    },
    onRemove() {
      renderer?.dispose();
      renderer = null;
      mapRef = null;
    },
  };

  return {
    layer,
    setCityBuildings(fc: FeatureCollection, focusLL: LL) {
      const bundle = buildExtrudedBundle(fc, origin, {
        defaultColor: "#d6c3a1",
        focusLL,
        foregroundRadiusM: FOREGROUND_RADIUS_M,
        edgeThresholdDeg: 20,
      });
      [cityMesh, cityLines] = replacePair(cityMesh, cityLines, bundle, cityMat, cityLineMat, 1);
    },
    setDesign(fc: FeatureCollection) {
      const bundle = buildExtrudedBundle(fc, origin, {
        defaultColor: "#d99252",
        foregroundRadiusM: Infinity,
        edgeThresholdDeg: 15,
      });
      [designMesh, designLines] = replacePair(designMesh, designLines, bundle, designMat, designLineMat, 3);
    },
    setEnvelope(fc: FeatureCollection) {
      const bundle = buildExtrudedBundle(fc, origin, {
        defaultColor: "#3b82c4",
        foregroundRadiusM: Infinity,
        edgeThresholdDeg: 15,
      });
      [envelopeMesh, envelopeLines] = replacePair(envelopeMesh, envelopeLines, bundle, envelopeMat, envelopeLineMat, 5);
    },
    setLook(next: LookMode) {
      look = next;
      applyLookAndTime();
    },
    setTime(next: TimeOfDay) {
      time = next;
      applyLookAndTime();
    },
    setLineOpacity(opacity: number) {
      lineOpacity = Math.max(0, Math.min(1, opacity));
      applyLookAndTime();
    },
    getState() {
      return { look, time, lineOpacity, foregroundRadiusM: FOREGROUND_RADIUS_M };
    },
    dispose() {
      if (cityMesh) { scene.remove(cityMesh); cityMesh.geometry.dispose(); cityMesh = null; }
      if (cityLines) { scene.remove(cityLines); cityLines.geometry.dispose(); cityLines = null; }
      if (designMesh) { scene.remove(designMesh); designMesh.geometry.dispose(); designMesh = null; }
      if (designLines) { scene.remove(designLines); designLines.geometry.dispose(); designLines = null; }
      if (envelopeMesh) { scene.remove(envelopeMesh); envelopeMesh.geometry.dispose(); envelopeMesh = null; }
      if (envelopeLines) { scene.remove(envelopeLines); envelopeLines.geometry.dispose(); envelopeLines = null; }
      cityMat.dispose();
      designMat.dispose();
      envelopeMat.dispose();
      cityLineMat.dispose();
      designLineMat.dispose();
      envelopeLineMat.dispose();
      renderer?.dispose();
      renderer = null;
    },
  };
}
