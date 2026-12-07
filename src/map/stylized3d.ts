// Photorealistic Three.js custom layer for MapLibre GL JS:
// PBR architectural materials (glass, concrete, masonry, storefront, roof),
// procedural PMREM sky reflections, PCFSoftShadowMap real-time sun shadows,
// height-aware atmospheric perspective haze, instanced organic trees, vehicles, roads, and street furniture,
// plus Day / Dusk / Night lighting presets and Photoreal / Arch+Lines / Line Art look modes.
import * as THREE from "three";
import {
  MercatorCoordinate,
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MaplibreMap,
} from "maplibre-gl";
import type { Feature, FeatureCollection, LineString, Polygon } from "geojson";
import type { LL } from "../state/model";
import type { TrafficAgent } from "./city3d";
import { createCityTextures, createSkyEnvMap, type CityTextures, type PBRTextureSet } from "./textures";
import { buildPhotorealCityGeometry, buildPhotorealDesignGeometry, type ArchMaterialBucket } from "./archGeometry";
import {
  buildBTSViaduct3D,
  buildInstancedTrees,
  buildParks3D,
  buildRoadNetwork3D,
  buildStreetFurniture,
  buildVehicleFleet,
  buildWater3D,
  type BTSViaduct3D,
  type InstancedStreetFurniture,
  type InstancedTrees,
  type InstancedVehicleFleet,
} from "./urbanProps";

export type LookMode = "color-lines" | "line-art" | "plain";
export type TimeOfDay = "day" | "dusk" | "night";

export interface LookPreset {
  id: LookMode;
  label: string;
  showLines: boolean;
  paperClay: boolean;
}

export const LOOK_PRESETS: Record<LookMode, LookPreset> = {
  "color-lines": { id: "color-lines", label: "Arch + Lines", showLines: true, paperClay: false },
  "line-art": { id: "line-art", label: "Line Art", showLines: true, paperClay: true },
  plain: { id: "plain", label: "Photoreal", showLines: false, paperClay: false },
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
  fogColor: number;
  fogDensity: number;
  exposure: number;
  envIntensity: number;
  streetLightGlow: number;
}

export const TIME_PRESETS: Record<TimeOfDay, TimePreset> = {
  day: {
    id: "day",
    label: "Day",
    bgColor: "#c8d6e0",
    sky: {
      "sky-color": "#4f8ec9",
      "horizon-color": "#d8e5ee",
      "fog-color": "#c8d6e0",
      "sky-horizon-blend": 0.48,
      "horizon-fog-blend": 0.65,
      "fog-ground-blend": 0.58,
    },
    mapLight: { color: "#fff4e2", intensity: 0.45, position: [1.35, 215, 38] },
    hemiSky: 0xc8e1fa,
    hemiGround: 0x6e6a60,
    hemiIntensity: 0.66,
    sunColor: 0xfff0d4,
    sunIntensity: 2.95,
    sunPos: [220, 225, 145],
    fillColor: 0x9abde0,
    fillIntensity: 0.36,
    cityEmissive: 0x000000,
    cityEmissiveIntensity: 0.0,
    designEmissive: 0x000000,
    designEmissiveIntensity: 0.0,
    inkColor: 0x1a1e26,
    fogColor: 0xc8d6e0,
    fogDensity: 0.00058,
    exposure: 1.08,
    envIntensity: 1.1,
    streetLightGlow: 0.0,
  },
  dusk: {
    id: "dusk",
    label: "Dusk",
    bgColor: "#a87662",
    sky: {
      "sky-color": "#26345e",
      "horizon-color": "#e8925c",
      "fog-color": "#c2856c",
      "sky-horizon-blend": 0.52,
      "horizon-fog-blend": 0.72,
      "fog-ground-blend": 0.62,
    },
    mapLight: { color: "#ffaa6b", intensity: 0.42, position: [1.5, 250, 18] },
    hemiSky: 0x6e7eb8,
    hemiGround: 0x453530,
    hemiIntensity: 0.58,
    sunColor: 0xff9b54,
    sunIntensity: 2.75,
    sunPos: [-250, 74, 125],
    fillColor: 0x5c72bd,
    fillIntensity: 0.44,
    cityEmissive: 0xffffff,
    cityEmissiveIntensity: 0.92,
    designEmissive: 0xffffff,
    designEmissiveIntensity: 1.05,
    inkColor: 0x181322,
    fogColor: 0xc2856c,
    fogDensity: 0.00072,
    exposure: 1.12,
    envIntensity: 0.95,
    streetLightGlow: 1.4,
  },
  night: {
    id: "night",
    label: "Night",
    bgColor: "#141f34",
    sky: {
      "sky-color": "#090f1f",
      "horizon-color": "#1c2a47",
      "fog-color": "#141f34",
      "sky-horizon-blend": 0.5,
      "horizon-fog-blend": 0.72,
      "fog-ground-blend": 0.68,
    },
    mapLight: { color: "#80a4e8", intensity: 0.28, position: [1.3, 180, 48] },
    hemiSky: 0x263963,
    hemiGround: 0x12151c,
    hemiIntensity: 0.55,
    sunColor: 0x8fb0e8,
    sunIntensity: 0.75,
    sunPos: [140, 190, -130],
    fillColor: 0x3b5285,
    fillIntensity: 0.35,
    cityEmissive: 0xffffff,
    cityEmissiveIntensity: 1.55,
    designEmissive: 0xffffff,
    designEmissiveIntensity: 1.75,
    inkColor: 0x090d16,
    fogColor: 0x141f34,
    fogDensity: 0.00078,
    exposure: 1.04,
    envIntensity: 0.8,
    streetLightGlow: 2.6,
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
  foregroundRadiusM?: number;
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

export interface UrbanEnvironmentInput {
  roads: FeatureCollection<LineString>;
  crosswalks: FeatureCollection<Polygon>;
  grass: FeatureCollection<Polygon>;
  trees: FeatureCollection<Polygon>;
  plotTrees: FeatureCollection<Polygon>;
  waters?: FeatureCollection<Polygon>;
  elevatedRails?: FeatureCollection<LineString>;
  traffic: TrafficAgent[];
  focusLL: LL;
}

export interface Stylized3DController {
  layer: CustomLayerInterface;
  setCityBuildings(fc: FeatureCollection, focusLL: LL): void;
  setUrbanEnvironment(env: UrbanEnvironmentInput): void;
  setPlotTrees(fc: FeatureCollection<Polygon>): void;
  updateTraffic(elapsedSec: number): void;
  setDesign(fc: FeatureCollection): void;
  setEnvelope(fc: FeatureCollection): void;
  setLook(look: LookMode): void;
  setTime(time: TimeOfDay): void;
  setLineOpacity(opacity: number): void;
  getState(): { look: LookMode; time: TimeOfDay; lineOpacity: number; foregroundRadiusM: number };
  dispose(): void;
}

const PAPER_CLAY_CITY = 0xf0ede6;
const PAPER_CLAY_DESIGN = 0xffffff;
const ENVELOPE_COLOR = 0x3b82c4;
const ENVELOPE_LINE_COLOR = 0x1e5c99;
const FOREGROUND_RADIUS_M = 220;

interface FogUniforms {
  uAtmosColor: { value: THREE.Color };
  uAtmosDensity: { value: number };
}

/**
 * Injects physically-inspired Euclidean distance + height-attenuated atmospheric haze
 * into any MeshStandardMaterial so distant buildings & terrain blend seamlessly into the horizon.
 */
function attachAtmosphericHaze(mat: THREE.MeshStandardMaterial, uniforms: FogUniforms, key: string) {
  mat.customProgramCacheKey = () => `atmos-haze-${key}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAtmosColor = uniforms.uAtmosColor;
    shader.uniforms.uAtmosDensity = uniforms.uAtmosDensity;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vAtmosWorldPos;",
      )
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvec4 atmosWp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\natmosWp = instanceMatrix * atmosWp;\n#endif\nvAtmosWorldPos = (modelMatrix * atmosWp).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec3 uAtmosColor;\nuniform float uAtmosDensity;\nvarying vec3 vAtmosWorldPos;",
      )
      .replace(
        "#include <dithering_fragment>",
        `#include <dithering_fragment>
        float atmosDist = length(vAtmosWorldPos - cameraPosition);
        float clearZone = max(240.0, cameraPosition.y * 1.85);
        float atmosStart = max(0.0, atmosDist - clearZone);
        float heightAtten = exp(-max(0.0, vAtmosWorldPos.y) * 0.008);
        float hazeFactor = 1.0 - exp(-pow(atmosStart * uAtmosDensity * (0.65 + 0.35 * heightAtten), 1.35));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uAtmosColor, clamp(hazeFactor, 0.0, 0.84));`,
      );
  };
}

function makeArchMat(
  tex: PBRTextureSet | null,
  fogUniforms: FogUniforms,
  opts: {
    key: string;
    color?: number;
    roughness: number;
    metalness: number;
    bumpScale: number;
    vertexColors?: boolean;
    hasEmissive?: boolean;
    envMapIntensity?: number;
  },
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color ?? 0xffffff,
    vertexColors: opts.vertexColors ?? true,
    roughness: opts.roughness,
    metalness: opts.metalness,
    map: tex?.map ?? null,
    roughnessMap: tex?.roughnessMap ?? null,
    metalnessMap: tex?.metalnessMap ?? null,
    bumpMap: tex?.bumpMap ?? null,
    bumpScale: opts.bumpScale,
    emissive: opts.hasEmissive ? 0xffffff : 0x000000,
    emissiveMap: opts.hasEmissive ? (tex?.emissiveMap ?? null) : null,
    emissiveIntensity: 0,
    envMapIntensity: opts.envMapIntensity ?? 1.0,
    side: THREE.FrontSide,
  });
  attachAtmosphericHaze(mat, fogUniforms, opts.key);
  return mat;
}

export function createStylized3DLayer(
  id: string,
  originLL: LL,
  opts: { transparentGround?: boolean } = {},
): Stylized3DController {
  const origin = makeLocalOrigin(originLL);
  let mapRef: MaplibreMap | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  camera.matrixAutoUpdate = false;

  // Precompute local-to-Mercator matrix (East=+X, Up=+Y, South=+Z).
  const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const modelMatrix = new THREE.Matrix4()
    .makeTranslation(origin.x, origin.y, origin.z)
    .scale(new THREE.Vector3(origin.meterScale, -origin.meterScale, origin.meterScale))
    .multiply(rotX);

  const fogUniforms: FogUniforms = {
    uAtmosColor: { value: new THREE.Color(TIME_PRESETS.day.fogColor) },
    uAtmosDensity: { value: TIME_PRESETS.day.fogDensity },
  };

  // Procedural PBR texture atlas (lazy-safe in headless Node tests)
  const textures: CityTextures | null = createCityTextures();
  const envMaps: Partial<Record<TimeOfDay, THREE.Texture | null>> = {};

  // Lighting: Physically-plausible directional sun with 2048x2048 PCFSoftShadowMap + sky hemisphere + soft bounce fill
  const hemi = new THREE.HemisphereLight(0xcbe3fa, 0x767268, 0.78);
  const sun = new THREE.DirectionalLight(0xfff3dc, 2.55);
  sun.position.set(210, 235, 140);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 900;
  const shadowSpan = 290;
  sun.shadow.camera.left = -shadowSpan;
  sun.shadow.camera.right = shadowSpan;
  sun.shadow.camera.top = shadowSpan;
  sun.shadow.camera.bottom = -shadowSpan;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.06;
  sun.shadow.radius = 2.2;
  const fill = new THREE.DirectionalLight(0x9fc2e6, 0.42);
  fill.position.set(-160, 110, -120);
  scene.add(hemi, sun, sun.target, fill);

  // Materials for photorealistic buildings
  const cityMats: Record<ArchMaterialBucket, THREE.MeshStandardMaterial> = {
    glass: makeArchMat(textures?.glass ?? null, fogUniforms, {
      key: "glass", roughness: 1.0, metalness: 0.9, bumpScale: 0.14, hasEmissive: true, envMapIntensity: 1.55,
    }),
    concrete: makeArchMat(textures?.concrete ?? null, fogUniforms, {
      key: "concrete", roughness: 1.0, metalness: 0.45, bumpScale: 0.22, hasEmissive: true, envMapIntensity: 0.95,
    }),
    masonry: makeArchMat(textures?.masonry ?? null, fogUniforms, {
      key: "masonry", roughness: 1.0, metalness: 0.3, bumpScale: 0.24, hasEmissive: true, envMapIntensity: 0.75,
    }),
    storefront: makeArchMat(textures?.storefront ?? null, fogUniforms, {
      key: "storefront", roughness: 1.0, metalness: 0.65, bumpScale: 0.18, hasEmissive: true, envMapIntensity: 1.25,
    }),
    roof: makeArchMat(textures?.roof ?? null, fogUniforms, {
      key: "roof", roughness: 0.95, metalness: 0.04, bumpScale: 0.12, envMapIntensity: 0.45,
    }),
    mech: makeArchMat(textures?.roof ?? null, fogUniforms, {
      key: "mech", roughness: 0.72, metalness: 0.28, bumpScale: 0.08, envMapIntensity: 0.7,
    }),
    trim: makeArchMat(textures?.paving ?? null, fogUniforms, {
      key: "trim", roughness: 0.88, metalness: 0.05, bumpScale: 0.08, envMapIntensity: 0.5,
    }),
  };

  // Subject Design materials (Design A teal-glass curtain wall, Design B warm bronze architectural tower)
  const designMatA = makeArchMat(textures?.designA ?? null, fogUniforms, {
    key: "designA", roughness: 1.0, metalness: 0.85, bumpScale: 0.18, hasEmissive: true, envMapIntensity: 1.65,
  });
  const designMatB = makeArchMat(textures?.designB ?? null, fogUniforms, {
    key: "designB", roughness: 1.0, metalness: 0.8, bumpScale: 0.18, hasEmissive: true, envMapIntensity: 1.55,
  });
  const designTrimMat = makeArchMat(textures?.paving ?? null, fogUniforms, {
    key: "designTrim", roughness: 0.82, metalness: 0.06, bumpScale: 0.08, envMapIntensity: 0.6,
  });

  // Clay material for Line Art look mode
  const clayMat = new THREE.MeshStandardMaterial({
    color: PAPER_CLAY_CITY,
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  attachAtmosphericHaze(clayMat, fogUniforms, "clay");

  // Envelope translucent glass-like volume
  const envelopeMat = new THREE.MeshStandardMaterial({
    color: ENVELOPE_COLOR,
    roughness: 0.25,
    metalness: 0.1,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Urban environment materials (ground, asphalt roads, concrete sidewalks, markings, parks, trees, vehicles, streetlights)
  if (textures?.ground) {
    textures.ground.map.repeat.set(140, 140);
    textures.ground.roughnessMap.repeat.set(140, 140);
    textures.ground.bumpMap.repeat.set(140, 140);
  }
  const groundMat = makeArchMat(textures?.ground ?? null, fogUniforms, {
    key: "ground", color: 0xaba89e, roughness: 0.96, metalness: 0.02, bumpScale: 0.08, vertexColors: false, envMapIntensity: 0.3,
  });
  const asphaltMat = makeArchMat(textures?.asphalt ?? null, fogUniforms, {
    key: "asphalt", color: 0xffffff, roughness: 0.82, metalness: 0.08, bumpScale: 0.14, vertexColors: false, envMapIntensity: 1.05,
  });
  const sidewalkMat = makeArchMat(textures?.paving ?? null, fogUniforms, {
    key: "sidewalk", color: 0xe6e2d8, roughness: 0.9, metalness: 0.04, bumpScale: 0.08, vertexColors: false, envMapIntensity: 0.45,
  });
  const markWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xe6e4dc, roughness: 0.72, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -1,
  });
  attachAtmosphericHaze(markWhiteMat, fogUniforms, "markWhite");
  const markYellowMat = new THREE.MeshStandardMaterial({
    color: 0xd9b85b, roughness: 0.72, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -1,
  });
  attachAtmosphericHaze(markYellowMat, fogUniforms, "markYellow");

  const turfMat = makeArchMat(textures?.turf ?? null, fogUniforms, {
    key: "turf", color: 0xffffff, roughness: 0.96, metalness: 0.0, bumpScale: 0.16, vertexColors: false, envMapIntensity: 0.25,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x3b7d94, roughness: 0.12, metalness: 0.35, envMapIntensity: 1.5,
  });
  attachAtmosphericHaze(waterMat, fogUniforms, "water");
  const viaductMat = makeArchMat(textures?.paving ?? null, fogUniforms, {
    key: "viaduct", color: 0xc9c4b9, roughness: 0.88, metalness: 0.06, bumpScale: 0.12, vertexColors: false, envMapIntensity: 0.55,
  });
  const shadowGroundMat = new THREE.ShadowMaterial({
    color: 0x1a1e26, opacity: 0.32, transparent: true, depthWrite: false,
  });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x594232, roughness: 0.92, metalness: 0.0 });
  attachAtmosphericHaze(trunkMat, fogUniforms, "trunk");
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures?.foliageAlpha ?? null,
    alphaTest: 0.42,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  attachAtmosphericHaze(foliageMat, fogUniforms, "foliage");

  const carBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.24, metalness: 0.62, envMapIntensity: 1.35,
  });
  attachAtmosphericHaze(carBodyMat, fogUniforms, "carBody");
  const carCabinMat = new THREE.MeshStandardMaterial({
    color: 0x1a222b, roughness: 0.09, metalness: 0.45, envMapIntensity: 1.6,
  });
  attachAtmosphericHaze(carCabinMat, fogUniforms, "carCabin");

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.48, metalness: 0.75 });
  attachAtmosphericHaze(poleMat, fogUniforms, "pole");
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc, emissive: 0xffd584, emissiveIntensity: 0.0, roughness: 0.2,
  });

  // Ink outline materials (for Arch+Lines and Line Art modes)
  const cityLineMat = new THREE.LineBasicMaterial({ color: 0x1a1e26, transparent: true, opacity: 0.55 });
  const designLineMat = new THREE.LineBasicMaterial({ color: 0x101318, transparent: true, opacity: 0.75 });
  const envelopeLineMat = new THREE.LineBasicMaterial({ color: ENVELOPE_LINE_COLOR, transparent: true, opacity: 0.82 });

  // Large shadow-receiving urban ground plane at y = 0.
  // When using the real OpenFreeMap Bangkok basemap, use a transparent ShadowMaterial so
  // real Bangkok roads, parks, rivers, and city-wide 3D horizon buildings show through cleanly with sun shadows.
  const groundGeom = new THREE.PlaneGeometry(8000, 8000);
  groundGeom.rotateX(-Math.PI / 2);
  const groundMesh = new THREE.Mesh(groundGeom, opts.transparentGround ? shadowGroundMat : groundMat);
  groundMesh.position.y = opts.transparentGround ? 0.01 : -0.02;
  groundMesh.receiveShadow = true;
  groundMesh.frustumCulled = false;
  scene.add(groundMesh);

  // Scene groups
  const cityGroup = new THREE.Group();
  const designGroup = new THREE.Group();
  const urbanGroup = new THREE.Group();
  scene.add(urbanGroup, cityGroup, designGroup);

  let cityMeshes: { mesh: THREE.Mesh; origMat: THREE.Material }[] = [];
  let cityLines: THREE.LineSegments | null = null;
  let designMeshes: { mesh: THREE.Mesh; origMat: THREE.Material }[] = [];
  let designLines: THREE.LineSegments | null = null;
  let envelopeMesh: THREE.Mesh | null = null;
  let envelopeLines: THREE.LineSegments | null = null;

  // Urban environment disposables
  let roadMeshes: THREE.Mesh[] = [];
  let instancedTrees: InstancedTrees | null = null;
  let instancedPlotTrees: InstancedTrees | null = null;
  let instancedFurniture: InstancedStreetFurniture | null = null;
  let vehicleFleet: InstancedVehicleFleet | null = null;
  let btsViaduct: BTSViaduct3D | null = null;

  // Default to Photoreal ("plain") look mode for realistic real-world city appearance
  let look: LookMode = "plain";
  let time: TimeOfDay = "day";
  let lineOpacity = 0.65;
  let shadowDirty = true;

  function ensureEnvMap(t: TimeOfDay) {
    if (!renderer) return;
    if (!(t in envMaps)) {
      envMaps[t] = createSkyEnvMap(renderer, t);
    }
    scene.environment = envMaps[t] ?? null;
  }

  function applyLookAndTime() {
    const lp = LOOK_PRESETS[look];
    const tp = TIME_PRESETS[time];

    ensureEnvMap(time);

    if (renderer) {
      renderer.toneMappingExposure = lp.paperClay ? 1.0 : tp.exposure;
    }

    fogUniforms.uAtmosColor.value.setHex(lp.paperClay ? 0xeef1f5 : tp.fogColor);
    fogUniforms.uAtmosDensity.value = lp.paperClay ? 0.00045 : tp.fogDensity;

    hemi.color.setHex(lp.paperClay ? 0xffffff : tp.hemiSky);
    hemi.groundColor.setHex(lp.paperClay ? 0xdad8d2 : tp.hemiGround);
    hemi.intensity = lp.paperClay ? 1.05 : tp.hemiIntensity;

    sun.color.setHex(lp.paperClay ? 0xffffff : tp.sunColor);
    sun.intensity = lp.paperClay ? 1.2 : tp.sunIntensity;
    sun.position.set(tp.sunPos[0], tp.sunPos[1], tp.sunPos[2]);

    fill.color.setHex(lp.paperClay ? 0xeef3ff : tp.fillColor);
    fill.intensity = lp.paperClay ? 0.3 : tp.fillIntensity;

    // Update PBR architectural materials (emissive maps light up ONLY windows at dusk/night!)
    for (const k of Object.keys(cityMats) as ArchMaterialBucket[]) {
      const m = cityMats[k];
      m.envMapIntensity = (k === "glass" ? 1.55 : k === "storefront" ? 1.25 : 0.8) * tp.envIntensity;
      if (m.emissiveMap) {
        m.emissive.setHex(tp.cityEmissive);
        m.emissiveIntensity = lp.paperClay ? 0 : (k === "storefront" ? tp.cityEmissiveIntensity * 1.25 : tp.cityEmissiveIntensity);
      }
    }
    for (const dm of [designMatA, designMatB]) {
      dm.envMapIntensity = 1.6 * tp.envIntensity;
      dm.emissive.setHex(tp.designEmissive);
      dm.emissiveIntensity = lp.paperClay ? 0 : tp.designEmissiveIntensity;
    }

    // Streetlight & vehicle lights glow at dusk/night
    bulbMat.emissiveIntensity = lp.paperClay ? 0 : tp.streetLightGlow;
    vehicleFleet?.setLightsIntensity(lp.paperClay ? 0 : tp.streetLightGlow * 0.65);

    // Swap materials for Line Art clay mode vs Photoreal PBR
    clayMat.color.setHex(PAPER_CLAY_CITY);
    for (const item of cityMeshes) {
      item.mesh.material = lp.paperClay ? clayMat : item.origMat;
    }
    for (const item of designMeshes) {
      item.mesh.material = lp.paperClay ? clayMat : item.origMat;
    }

    const showLines = lp.showLines && lineOpacity > 0.01;
    cityLineMat.color.setHex(tp.inkColor);
    cityLineMat.opacity = lineOpacity;
    cityLineMat.visible = showLines;

    designLineMat.color.setHex(tp.inkColor);
    designLineMat.opacity = Math.min(1, lineOpacity + 0.15);
    designLineMat.visible = showLines;

    envelopeLineMat.opacity = showLines ? Math.min(0.95, lineOpacity + 0.05) : 0.55;

    if (cityLines) cityLines.visible = showLines;
    if (designLines) designLines.visible = showLines;

    shadowDirty = true;
    mapRef?.triggerRepaint();
  }

  function clearGroup(list: { mesh: THREE.Mesh }[], parent: THREE.Group) {
    for (const item of list) {
      parent.remove(item.mesh);
      item.mesh.geometry.dispose();
    }
    list.length = 0;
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
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = TIME_PRESETS[time].exposure;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.shadowMap.autoUpdate = false;
      applyLookAndTime();
    },
    render(gl: WebGL2RenderingContext, options: CustomRenderMethodInput) {
      if (!renderer || !mapRef) return;

      // Sync true camera world position in local metres so PBR Fresnel, reflections, and distance haze are exact!
      const c = mapRef.getCenter();
      const cEN = lonLatToLocalEN({ lon: c.lng, lat: c.lat }, origin);
      const pitchRad = (mapRef.getPitch() * Math.PI) / 180;
      const bearingRad = (mapRef.getBearing() * Math.PI) / 180;
      const worldSize = 512 * Math.pow(2, mapRef.getZoom());
      const pxH = Math.max(400, mapRef.getCanvas().clientHeight || 800);
      const distM = (1.5 * pxH) / (worldSize * origin.meterScale);
      const horizM = distM * Math.sin(pitchRad);
      const camX = cEN.x - Math.sin(bearingRad) * horizM;
      const camY = Math.max(6, distM * Math.cos(pitchRad));
      const camZ = -cEN.y + Math.cos(bearingRad) * horizM;
      camera.position.set(camX, camY, camZ);
      camera.matrixWorld.makeTranslation(camX, camY, camZ);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

      const m = new THREE.Matrix4().fromArray(options.defaultProjectionData.mainMatrix as unknown as number[]);
      camera.projectionMatrix.copy(m).multiply(modelMatrix).multiply(camera.matrixWorld);

      const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      renderer.resetState();
      // Only update directional shadow map when scene or lighting changed (huge FPS win + avoids FBO thrash)
      if (shadowDirty && !prevFbo) {
        renderer.shadowMap.needsUpdate = true;
        shadowDirty = false;
      }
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
      clearGroup(cityMeshes, cityGroup);
      if (cityLines) {
        cityGroup.remove(cityLines);
        cityLines.geometry.dispose();
        cityLines = null;
      }

      const focusEN = lonLatToLocalEN(focusLL, origin);
      // Keep shadow frustum centered around the active plot!
      sun.target.position.set(focusEN.x, 0, -focusEN.y);
      sun.target.updateMatrixWorld();
      const tp = TIME_PRESETS[time];
      sun.position.set(focusEN.x + tp.sunPos[0], tp.sunPos[1], -focusEN.y + tp.sunPos[2]);

      const multi = buildPhotorealCityGeometry(fc, origin, focusEN, 300);
      const lp = LOOK_PRESETS[look];
      for (const bucket of Object.keys(multi.buckets) as ArchMaterialBucket[]) {
        const geom = multi.buckets[bucket];
        if (!geom) continue;
        const origMat = cityMats[bucket];
        const mesh = new THREE.Mesh(geom, lp.paperClay ? clayMat : origMat);
        mesh.castShadow = bucket !== "trim";
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.renderOrder = 2;
        cityGroup.add(mesh);
        cityMeshes.push({ mesh, origMat });
      }

      // Optional crisp edges for Arch+Lines / Line Art modes
      const lineBundle = buildExtrudedBundle(fc, origin, {
        defaultColor: "#d6c3a1",
        focusLL,
        foregroundRadiusM: FOREGROUND_RADIUS_M,
        edgeThresholdDeg: 22,
      });
      if (lineBundle.meshGeom) lineBundle.meshGeom.dispose();
      if (lineBundle.lineGeom) {
        cityLines = new THREE.LineSegments(lineBundle.lineGeom, cityLineMat);
        cityLines.frustumCulled = false;
        cityLines.renderOrder = 3;
        cityLines.visible = cityLineMat.visible;
        cityGroup.add(cityLines);
      }

      shadowDirty = true;
      mapRef?.triggerRepaint();
    },

    setUrbanEnvironment(env: UrbanEnvironmentInput) {
      for (const m of roadMeshes) {
        urbanGroup.remove(m);
        m.geometry.dispose();
      }
      roadMeshes = [];
      if (instancedTrees) {
        urbanGroup.remove(instancedTrees.group);
        instancedTrees.dispose();
        instancedTrees = null;
      }
      if (instancedFurniture) {
        urbanGroup.remove(instancedFurniture.group);
        instancedFurniture.dispose();
        instancedFurniture = null;
      }
      if (vehicleFleet) {
        urbanGroup.remove(vehicleFleet.group);
        vehicleFleet.dispose();
        vehicleFleet = null;
      }
      if (btsViaduct) {
        urbanGroup.remove(btsViaduct.group);
        btsViaduct.dispose();
        btsViaduct = null;
      }

      const focusEN = lonLatToLocalEN(env.focusLL, origin);
      const roadNet = buildRoadNetwork3D(env.roads, env.crosswalks, origin, focusEN);
      const addRoadMesh = (geom: THREE.BufferGeometry | null, mat: THREE.Material, order: number, receiveShadow: boolean) => {
        if (!geom) return;
        const m = new THREE.Mesh(geom, mat);
        m.receiveShadow = receiveShadow;
        m.castShadow = false;
        m.frustumCulled = false;
        m.renderOrder = order;
        urbanGroup.add(m);
        roadMeshes.push(m);
      };

      addRoadMesh(roadNet.sidewalks, sidewalkMat, 1, true);
      addRoadMesh(roadNet.asphalt, asphaltMat, 1, true);
      addRoadMesh(roadNet.markings, markWhiteMat, 1, true);
      addRoadMesh(roadNet.yellowMarkings, markYellowMat, 1, true);

      const parks = buildParks3D(env.grass, origin);
      addRoadMesh(parks.curbs, sidewalkMat, 1, true);
      addRoadMesh(parks.turf, turfMat, 1, true);

      if (env.waters && env.waters.features.length > 0) {
        addRoadMesh(buildWater3D(env.waters, origin), waterMat, 1, true);
      }

      if (env.elevatedRails && env.elevatedRails.features.length > 0) {
        btsViaduct = buildBTSViaduct3D(env.elevatedRails, origin, viaductMat);
        urbanGroup.add(btsViaduct.group);
      }

      const emptyPolys: FeatureCollection<Polygon> = { type: "FeatureCollection", features: [] };
      instancedTrees = buildInstancedTrees(env.trees, emptyPolys, origin, trunkMat, foliageMat);
      urbanGroup.add(instancedTrees.group);

      instancedFurniture = buildStreetFurniture(roadNet.streetlights, roadNet.trafficSignals, poleMat, bulbMat);
      urbanGroup.add(instancedFurniture.group);

      vehicleFleet = buildVehicleFleet(env.traffic, roadNet.parkedCars, origin, carBodyMat, carCabinMat);
      vehicleFleet.setLightsIntensity(TIME_PRESETS[time].streetLightGlow * 0.65);
      urbanGroup.add(vehicleFleet.group);

      shadowDirty = true;
      mapRef?.triggerRepaint();
    },

    setPlotTrees(fc: FeatureCollection<Polygon>) {
      if (instancedPlotTrees) {
        designGroup.remove(instancedPlotTrees.group);
        instancedPlotTrees.dispose();
        instancedPlotTrees = null;
      }
      if (fc.features.length > 0) {
        const emptyPolys: FeatureCollection<Polygon> = { type: "FeatureCollection", features: [] };
        instancedPlotTrees = buildInstancedTrees(emptyPolys, fc, origin, trunkMat, foliageMat);
        designGroup.add(instancedPlotTrees.group);
      }
      shadowDirty = true;
      mapRef?.triggerRepaint();
    },

    updateTraffic(elapsedSec: number) {
      if (!vehicleFleet) return;
      vehicleFleet.updateTraffic(elapsedSec);
      mapRef?.triggerRepaint();
    },

    setDesign(fc: FeatureCollection) {
      clearGroup(designMeshes, designGroup);
      if (designLines) {
        designGroup.remove(designLines);
        designLines.geometry.dispose();
        designLines = null;
      }

      const built = buildPhotorealDesignGeometry(fc, origin);
      const lp = LOOK_PRESETS[look];
      const fMat = built.designId === "B" ? designMatB : designMatA;

      const addDesignPart = (geom: THREE.BufferGeometry | null, origMat: THREE.Material) => {
        if (!geom) return;
        const mesh = new THREE.Mesh(geom, lp.paperClay ? clayMat : origMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.renderOrder = 4;
        designGroup.add(mesh);
        designMeshes.push({ mesh, origMat });
      };
      addDesignPart(built.facade, fMat);
      addDesignPart(built.trim, designTrimMat);
      addDesignPart(built.roof, cityMats.roof);

      const lineBundle = buildExtrudedBundle(fc, origin, {
        defaultColor: "#d99252",
        foregroundRadiusM: Infinity,
        edgeThresholdDeg: 15,
      });
      if (lineBundle.meshGeom) lineBundle.meshGeom.dispose();
      if (lineBundle.lineGeom) {
        designLines = new THREE.LineSegments(lineBundle.lineGeom, designLineMat);
        designLines.frustumCulled = false;
        designLines.renderOrder = 5;
        designLines.visible = designLineMat.visible;
        designGroup.add(designLines);
      }

      shadowDirty = true;
      mapRef?.triggerRepaint();
    },

    setEnvelope(fc: FeatureCollection) {
      if (envelopeMesh) {
        scene.remove(envelopeMesh);
        envelopeMesh.geometry.dispose();
        envelopeMesh = null;
      }
      if (envelopeLines) {
        scene.remove(envelopeLines);
        envelopeLines.geometry.dispose();
        envelopeLines = null;
      }
      const bundle = buildExtrudedBundle(fc, origin, {
        defaultColor: "#3b82c4",
        foregroundRadiusM: Infinity,
        edgeThresholdDeg: 15,
      });
      if (bundle.meshGeom) {
        envelopeMesh = new THREE.Mesh(bundle.meshGeom, envelopeMat);
        envelopeMesh.frustumCulled = false;
        envelopeMesh.renderOrder = 6;
        scene.add(envelopeMesh);
      }
      if (bundle.lineGeom) {
        envelopeLines = new THREE.LineSegments(bundle.lineGeom, envelopeLineMat);
        envelopeLines.frustumCulled = false;
        envelopeLines.renderOrder = 7;
        scene.add(envelopeLines);
      }
      mapRef?.triggerRepaint();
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
      clearGroup(cityMeshes, cityGroup);
      clearGroup(designMeshes, designGroup);
      if (cityLines) { cityGroup.remove(cityLines); cityLines.geometry.dispose(); cityLines = null; }
      if (designLines) { designGroup.remove(designLines); designLines.geometry.dispose(); designLines = null; }
      if (envelopeMesh) { scene.remove(envelopeMesh); envelopeMesh.geometry.dispose(); envelopeMesh = null; }
      if (envelopeLines) { scene.remove(envelopeLines); envelopeLines.geometry.dispose(); envelopeLines = null; }
      for (const m of roadMeshes) { urbanGroup.remove(m); m.geometry.dispose(); }
      roadMeshes = [];
      instancedTrees?.dispose();
      instancedPlotTrees?.dispose();
      instancedFurniture?.dispose();
      vehicleFleet?.dispose();
      btsViaduct?.dispose();
      groundGeom.dispose();
      for (const m of Object.values(cityMats)) m.dispose();
      designMatA.dispose();
      designMatB.dispose();
      designTrimMat.dispose();
      clayMat.dispose();
      envelopeMat.dispose();
      groundMat.dispose();
      shadowGroundMat.dispose();
      asphaltMat.dispose();
      sidewalkMat.dispose();
      markWhiteMat.dispose();
      markYellowMat.dispose();
      turfMat.dispose();
      waterMat.dispose();
      viaductMat.dispose();
      trunkMat.dispose();
      foliageMat.dispose();
      carBodyMat.dispose();
      carCabinMat.dispose();
      poleMat.dispose();
      bulbMat.dispose();
      cityLineMat.dispose();
      designLineMat.dispose();
      envelopeLineMat.dispose();
      textures?.dispose();
      for (const t of Object.values(envMaps)) t?.dispose();
      renderer?.dispose();
      renderer = null;
    },
  };
}
