// Stylized Cinematic 3D Three.js custom layer for MapLibre GL JS:
// custom GLSL architectural & Fresnel glass shaders, procedural window facade rhythm + warm night glow,
// dynamic visible sun disk & atmospheric halo, height/distance aerial perspective fog, ACES filmic tone mapping,
// crisp foreground EdgesGeometry outlines, and continuous 24-hour synchronized Time-of-Day lighting.
import * as THREE from "three";
import {
  MercatorCoordinate,
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MaplibreMap,
} from "maplibre-gl";
import type { Feature, FeatureCollection, LineString, Polygon } from "geojson";
import { buildBTSViaduct3D, type BTSViaduct3D } from "./urbanProps";
import { createFacadeTextures, createSkyEnvMap, type FacadeTextures, type PBRTextureSet } from "./textures";
import { buildPhotorealCityLOD, type ArchMaterialBucket } from "./archGeometry";
import type { LL } from "../state/model";
import {
  DEFAULT_SIM_MINUTES,
  sampleTimeState,
  type TimeOfDayState,
} from "./timeOfDay";

export type LookMode = "color-lines" | "line-art" | "plain";
export type TimeOfDay = "day" | "dusk" | "night";

export interface LookPreset {
  id: LookMode;
  label: string;
  showLines: boolean;
  paperClay: boolean;
}

export const LOOK_PRESETS: Record<LookMode, LookPreset> = {
  "color-lines": { id: "color-lines", label: "Cinematic + Ink", showLines: true, paperClay: false },
  "line-art": { id: "line-art", label: "Line Art", showLines: true, paperClay: true },
  plain: { id: "plain", label: "Cinematic", showLines: false, paperClay: false },
};

export interface TimePreset {
  id: TimeOfDay;
  label: string;
  minutes: number;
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

function rgbToHexNum(c: { r: number; g: number; b: number }): number {
  const r = Math.round(Math.max(0, Math.min(1, c.r)) * 255);
  const g = Math.round(Math.max(0, Math.min(1, c.g)) * 255);
  const b = Math.round(Math.max(0, Math.min(1, c.b)) * 255);
  return (r << 16) | (g << 8) | b;
}

function presetFromMinutes(id: TimeOfDay, label: string, minutes: number): TimePreset {
  const s = sampleTimeState(minutes);
  return {
    id,
    label,
    minutes,
    bgColor: s.bgColorHex,
    sky: s.mapSky,
    mapLight: s.mapLight,
    hemiSky: rgbToHexNum(s.hemiSky),
    hemiGround: rgbToHexNum(s.hemiGround),
    hemiIntensity: s.hemiIntensity,
    sunColor: rgbToHexNum(s.sunColor),
    sunIntensity: s.sunIntensity,
    sunPos: [s.lightDir[0] * 240, s.lightDir[1] * 240, s.lightDir[2] * 240],
    fillColor: rgbToHexNum(s.fillColor),
    fillIntensity: s.fillIntensity,
    cityEmissive: 0xffc470,
    cityEmissiveIntensity: s.windowGlow * 0.25,
    designEmissive: 0xffd98a,
    designEmissiveIntensity: s.windowGlow * 0.36,
    inkColor: rgbToHexNum(s.inkColor),
  };
}

export const TIME_PRESETS: Record<TimeOfDay, TimePreset> = {
  day: presetFromMinutes("day", "Day", 12 * 60 + 30),
  dusk: presetFromMinutes("dusk", "Dusk", 17 * 60 + 52),
  night: presetFromMinutes("night", "Night", 21 * 60 + 30),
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

type MaterialTag = "glass" | "terracotta" | "stucco" | "slab" | "roof" | "plinth" | "skyline";

function matParamsFor(tag: string | undefined, colorHex: string): { gloss: number; windowMask: number } {
  switch (tag as MaterialTag | undefined) {
    case "glass":
      return { gloss: 0.9, windowMask: 0.95 };
    case "terracotta":
      return { gloss: 0.22, windowMask: 0.62 };
    case "stucco":
      return { gloss: 0.14, windowMask: 0.5 };
    case "skyline":
      return { gloss: 0.55, windowMask: 0.7 };
    case "roof":
      return { gloss: 0.42, windowMask: 0.0 };
    case "slab":
      return { gloss: 0.16, windowMask: 0.0 };
    case "plinth":
      return { gloss: 0.1, windowMask: 0.0 };
    default: {
      // Fallback heuristic if caller passes untagged GeoJSON
      const c = colorHex.toLowerCase();
      if (c.startsWith("#2") || c.startsWith("#3") || c.startsWith("#4")) return { gloss: 0.72, windowMask: 0.8 };
      return { gloss: 0.22, windowMask: 0.5 };
    }
  }
}

function hashSeed(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function mergeNonIndexedMeshGeoms(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geoms.length === 0) return null;
  let totalVerts = 0;
  for (const g of geoms) totalVerts += g.attributes.position.count;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const mats = new Float32Array(totalVerts * 4);
  let offset = 0;
  for (const g of geoms) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const col = g.attributes.color as THREE.BufferAttribute;
    const mat = g.attributes.aMat as THREE.BufferAttribute;
    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    colors.set(col.array as Float32Array, offset * 3);
    mats.set(mat.array as Float32Array, offset * 4);
    offset += pos.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  merged.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  merged.setAttribute("aMat", new THREE.BufferAttribute(mats, 4));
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

interface FogUniforms {
  uAtmosColor: { value: THREE.Color };
  uAtmosDensity: { value: number };
  uCamPos: { value: THREE.Vector3 };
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
    shader.uniforms.uCamPos = uniforms.uCamPos;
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
        "#include <common>\nuniform vec3 uAtmosColor;\nuniform float uAtmosDensity;\nuniform vec3 uCamPos;\nvarying vec3 vAtmosWorldPos;",
      )
      .replace(
        "#include <dithering_fragment>",
        `#include <dithering_fragment>
        float atmosDist = length(vAtmosWorldPos - uCamPos);
        float clearZone = max(600.0, uCamPos.y * 2.4);
        float atmosStart = max(0.0, atmosDist - clearZone);
        float heightAtten = exp(-max(0.0, vAtmosWorldPos.y) * 0.008);
        float hazeFactor = 1.0 - exp(-pow(atmosStart * 0.00045 * uAtmosDensity * (0.65 + 0.35 * heightAtten), 1.35));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uAtmosColor, clamp(hazeFactor, 0.0, 0.55));`,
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
 * Convert a GeoJSON FeatureCollection of extruded Polygons (with `base`, `top`, optional `color`, `mat`)
 * into a single merged BufferGeometry (with vertex colors + PBR/shader `aMat` metadata) + EdgesGeometry.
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
    const props = (f.properties ?? {}) as { base?: number; top?: number; color?: string; mat?: string };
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

    const colorStr = typeof props.color === "string" ? props.color : opts.defaultColor;
    tmpColor.set(colorStr);
    const { gloss, windowMask } = matParamsFor(props.mat, colorStr);
    const centroid = ringCentroid(outer);
    const bSeed = hashSeed(Math.round(centroid.x * 0.25), Math.round(centroid.y * 0.25));
    const hNorm = Math.min(1, top / 64);

    const count = nonIndexed.attributes.position.count;
    const colArr = new Float32Array(count * 3);
    const matArr = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      colArr[i * 3] = tmpColor.r;
      colArr[i * 3 + 1] = tmpColor.g;
      colArr[i * 3 + 2] = tmpColor.b;
      matArr[i * 4] = gloss;
      matArr[i * 4 + 1] = windowMask;
      matArr[i * 4 + 2] = bSeed;
      matArr[i * 4 + 3] = hNorm;
    }
    nonIndexed.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
    nonIndexed.setAttribute("aMat", new THREE.BufferAttribute(matArr, 4));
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

// ---------- Stylized Cinematic Architectural GLSL Shaders ----------

// Shader settings (not rules): facade windows fade out with camera distance in metres so they
// do not alias into dense white dots at city zoom.
const WIN_FADE_NEAR_M = 150;
const WIN_FADE_FAR_M = 600;

const ARCH_VERT = /* glsl */ `
attribute vec4 aMat;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;
varying vec4 vMat;

void main() {
  vWorldPos = position;
  vNormal = normalize(normal);
  vColor = color;
  vMat = aMat;
  gl_Position = projectionMatrix * vec4(position, 1.0);
}
`;

const ARCH_FRAG = /* glsl */ `
precision highp float;

uniform vec3 uCameraPos;
uniform vec3 uLightDir;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uHemiSky;
uniform vec3 uHemiGround;
uniform float uHemiIntensity;
uniform vec3 uFillDir;
uniform vec3 uFillColor;
uniform float uFillIntensity;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uWindowGlow;
uniform float uExposure;
uniform float uPaperClay;
uniform vec3 uPaperColor;
uniform float uIsSubject;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;
varying vec4 vMat;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 sampleSky(vec3 dir) {
  float h = clamp(dir.y * 0.9 + 0.12, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(h, 0.62));
  // Subtle warm sun glow in sky reflections
  float sunAmt = max(dot(dir, uSunDir), 0.0);
  sky += uSunColor * pow(sunAmt, 14.0) * 0.65 * max(0.0, uSunDir.y * 2.5 + 0.35);
  return sky;
}

void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;

  vec3 toCam = uCameraPos - vWorldPos;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 0.001);
  float winFade = 1.0 - smoothstep(${WIN_FADE_NEAR_M.toFixed(1)}, ${WIN_FADE_FAR_M.toFixed(1)}, dist);

  float gloss = vMat.x;
  float winMask = vMat.y;
  float bSeed = vMat.z;

  // Paper-clay look mode ("Line Art")
  if (uPaperClay > 0.5) {
    float ndl = dot(N, uLightDir) * 0.5 + 0.5;
    float ao = mix(0.84, 1.0, smoothstep(0.0, 12.0, vWorldPos.y));
    vec3 col = uPaperColor * (0.58 + 0.42 * ndl) * ao;
    float fogT = 1.0 - exp(-pow(max(0.0, dist - 220.0) * 0.0012, 1.45));
    col = mix(col, vec3(0.95, 0.94, 0.91), clamp(fogT * 0.65, 0.0, 0.72));
    gl_FragColor = vec4(col, 1.0);
    return;
  }

  // Base architectural albedo with subtle per-building warmth variation and vertical gradient
  vec3 baseCol = vColor;
  float warmShift = (bSeed - 0.5) * 0.07;
  baseCol *= vec3(1.0 + warmShift, 1.0 + warmShift * 0.35, 1.0 - warmShift * 0.7);
  float heightGrad = mix(0.91, 1.06, clamp(vWorldPos.y / 48.0, 0.0, 1.0));
  baseCol *= heightGrad;

  // Procedural architectural facade windows (vertical walls only)
  float isWall = 1.0 - smoothstep(0.35, 0.65, abs(N.y));
  float inWindow = 0.0;
  float litWindow = 0.0;
  vec3 winWarmth = vec3(1.0, 0.80, 0.48);

  if (isWall > 0.05 && winMask > 0.05 && vWorldPos.y > 0.4) {
    float uWall = abs(N.x) > abs(N.z) ? vWorldPos.z : vWorldPos.x;
    float bayW = mix(3.1, 2.35, step(0.75, winMask));
    float floorH = 3.2;

    float bayIdx = floor(uWall / bayW);
    float floorIdx = floor(vWorldPos.y / floorH);
    vec2 cellUV = vec2(fract(uWall / bayW), fract(vWorldPos.y / floorH));

    // Glass towers have wider curtain-wall panes; terracotta/stucco have framed recessed windows
    float padX = mix(0.20, 0.08, step(0.75, winMask));
    float padY0 = mix(0.26, 0.14, step(0.75, winMask));
    float padY1 = mix(0.84, 0.90, step(0.75, winMask));

    float mx = smoothstep(padX, padX + 0.05, cellUV.x) * (1.0 - smoothstep(1.0 - padX - 0.05, 1.0 - padX, cellUV.x));
    float my = smoothstep(padY0, padY0 + 0.05, cellUV.y) * (1.0 - smoothstep(padY1 - 0.05, padY1, cellUV.y));
    inWindow = mx * my * isWall * winMask * winFade;

    // Slight darkening of mullions/frames and subtle tint on recessed panes
    float paneRnd = hash21(vec2(bayIdx + floor(bSeed * 97.0), floorIdx + floor(bSeed * 53.0)));
    vec3 glassTint = mix(baseCol * 0.58, baseCol * vec3(0.72, 0.84, 0.96), step(0.75, winMask));
    baseCol = mix(baseCol, glassTint * (0.90 + 0.20 * paneRnd), inWindow * 0.72);

    // Warm interior window lights at sunset / blue hour / night
    float occupancy = hash21(vec2(bayIdx * 1.37 + floor(bSeed * 131.0), floorIdx * 2.13 + floor(bSeed * 71.0)));
    float floorCluster = hash21(vec2(floorIdx, floor(bSeed * 89.0)));
    float threshold = mix(0.46, 0.30, uIsSubject); // subject design feels lively & welcoming
    float isLit = step(threshold, occupancy * 0.72 + floorCluster * 0.28);
    // Slightly soften window edges for cozy interior glow
    float innerGlow = smoothstep(0.0, 0.3, mx * my);
    litWindow = inWindow * isLit * innerGlow * (0.68 + 0.32 * paneRnd);

    // Curated interior light temperatures: warm honey amber, cozy cream, occasional soft cool office
    float tempRnd = hash21(vec2(bayIdx + 17.0, floorIdx * 3.1 + bSeed * 29.0));
    winWarmth = tempRnd < 0.62
      ? vec3(1.00, 0.76, 0.42)
      : (tempRnd < 0.88 ? vec3(1.00, 0.88, 0.66) : vec3(0.78, 0.89, 1.00));
  }

  // Stylized physical lighting: soft wrapped sun + cool/warm hemisphere + opposite fill
  float rawNdl = dot(N, uLightDir);
  float wrapNdl = clamp((rawNdl + 0.28) / 1.28, 0.0, 1.0);
  float sunTerm = pow(wrapNdl, 1.15);

  float hemiT = N.y * 0.5 + 0.5;
  vec3 hemiLight = mix(uHemiGround, uHemiSky, hemiT) * uHemiIntensity;
  float fillNdl = max(dot(N, uFillDir), 0.0);
  vec3 fillLight = uFillColor * fillNdl * uFillIntensity;
  vec3 directLight = uSunColor * sunTerm * uSunIntensity;

  // Street-level ambient occlusion for grounded architectural weight
  float groundAO = mix(0.76, 1.0, smoothstep(0.0, 10.5, vWorldPos.y));
  vec3 lit = baseCol * (hemiLight * groundAO + directLight + fillLight * 0.85);

  // Fresnel Sky & Sun Reflections (glossy glass, windows, brushed metal roofs)
  float effGloss = clamp(max(gloss * 0.75, inWindow * 0.92), 0.0, 1.0);
  float ndv = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - ndv, 3.2);
  vec3 R = reflect(-V, N);
  vec3 envRefl = sampleSky(R);

  // Subtle warm city bounce in reflections at night
  envRefl += vec3(0.28, 0.19, 0.10) * uWindowGlow * (1.0 - clamp(R.y, 0.0, 1.0)) * 0.45;

  float reflStrength = effGloss * mix(0.14, 0.72, fresnel);
  lit = mix(lit, envRefl, clamp(reflStrength, 0.0, 0.78));

  // Crisp sun specular glint on reflective glass & metallic roofs
  vec3 H = normalize(uLightDir + V);
  float specPow = mix(18.0, 72.0, effGloss);
  float spec = pow(max(dot(N, H), 0.0), specPow) * effGloss * (0.25 + 0.75 * fresnel);
  lit += uSunColor * spec * uSunIntensity * 0.75;

  // Subtle architectural rim highlight on roof parapets & subject design
  float roofRim = smoothstep(0.7, 1.0, N.y) * 0.05 * uSunIntensity;
  lit += uSkyHorizon * roofRim;

  // Emissive warm windows (smoothly scaled by continuous time-of-day windowGlow)
  float glowAmt = uWindowGlow * (1.0 + uIsSubject * 0.28);
  lit += winWarmth * litWindow * glowAmt * 2.15;

  // Height-aware & distance-based atmospheric perspective fog
  float heightAtten = exp(-max(0.0, vWorldPos.y) * 0.009);
  float fogDist = max(0.0, dist - 220.0);
  float fogFactor = 1.0 - exp(-pow(fogDist * 0.00125 * uFogDensity, 1.35));
  fogFactor = clamp(fogFactor * mix(0.50, 1.0, heightAtten), 0.0, 0.78);

  // Subtle warm sun-scatter haze toward the sun direction
  float sunScatter = pow(max(dot(-V, uSunDir), 0.0), 3.2) * max(0.0, uSunDir.y * 2.2 + 0.45);
  vec3 fogCol = mix(uFogColor, uSunColor, clamp(sunScatter * 0.45, 0.0, 0.48));
  lit = mix(lit, fogCol, fogFactor);

  // Restrained ACES filmic tone mapping & gamma encoding
  lit *= uExposure;
  lit = acesToneMap(lit);
  lit = pow(lit, vec3(1.0 / 2.2));

  gl_FragColor = vec4(lit, 1.0);
}
`;

// ---------- Frosted Architectural Glass Envelope Shader ----------

const ENV_VERT = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vNormal;
void main() {
  vWorldPos = position;
  vNormal = normalize(normal);
  gl_Position = projectionMatrix * vec4(position, 1.0);
}
`;

const ENV_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uCameraPos;
uniform vec3 uSkyHorizon;
uniform vec3 uBaseColor;
varying vec3 vWorldPos;
varying vec3 vNormal;

void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCameraPos - vWorldPos);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.2);
  float floorBand = smoothstep(0.92, 1.0, fract(vWorldPos.y / 3.2));
  vec3 col = mix(uBaseColor, mix(vec3(0.75, 0.92, 1.0), uSkyHorizon, 0.35), fresnel * 0.65);
  col += vec3(0.28, 0.42, 0.56) * floorBand * 0.35;
  float alpha = clamp(0.20 + fresnel * 0.34 + floorBand * 0.12, 0.18, 0.58);
  gl_FragColor = vec4(col, alpha);
}
`;

// ---------- Dynamic Stylized Sun Disk & Atmospheric Glow Shader ----------

const SUN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 clip = projectionMatrix * modelMatrix * vec4(position, 1.0);
  // Pin to the far sky plane behind all buildings while never clipping past the frustum far plane.
  clip.z = clip.w * 0.9992;
  gl_Position = clip;
}
`;

const SUN_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSunColor;
uniform vec3 uHorizonColor;
uniform float uVisibility;
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0 || uVisibility <= 0.005) discard;

  // Crisp glowing solar disk + wide soft atmospheric halo
  float disk = 1.0 - smoothstep(0.16, 0.24, r);
  float innerGlow = exp(-r * 3.2) * 0.88;
  float outerHalo = pow(max(0.0, 1.0 - r), 2.1) * 0.48;

  vec3 coreCol = mix(uSunColor, vec3(1.0, 0.97, 0.90), disk * 0.8);
  vec3 haloCol = mix(uHorizonColor, uSunColor, 0.6);
  vec3 col = coreCol * (disk * 1.45 + innerGlow) + haloCol * outerHalo;
  float alpha = clamp((disk + innerGlow * 0.95 + outerHalo) * uVisibility, 0.0, 1.0);

  gl_FragColor = vec4(col, alpha);
}
`;

export interface Stylized3DController {
  layer: CustomLayerInterface;
  setCityBuildings(fc: FeatureCollection, focusLL: LL, cacheKey?: string): void;
  setCityExtras(extras: { elevatedRails?: FeatureCollection<LineString> }): void;
  setDesign(fc: FeatureCollection): void;
  setEnvelope(fc: FeatureCollection): void;
  setLook(look: LookMode): void;
  setTime(time: TimeOfDay): void;
  setTimeMinutes(minutes: number, repaint?: boolean): TimeOfDayState;
  setLineOpacity(opacity: number): void;
  setMoving(moving: boolean): void;
  getState(): { look: LookMode; time: TimeOfDay; minutes: number; lineOpacity: number; foregroundRadiusM: number };
  dispose(): void;
}

const PAPER_CLAY_CITY = 0xf1eee6;
const PAPER_CLAY_DESIGN = 0xffffff;
const ENVELOPE_COLOR = 0x3b82c4;
const ENVELOPE_LINE_COLOR = 0x4ca2eb;
const FOREGROUND_RADIUS_M = 600;
// Density: at aerial zoom only buildings at least this tall are drawn (big buildings keep the skyline).
const FAR_MIN_HEIGHT_M = 15;
// Zoom at which the smaller buildings appear. Toggled visibility, so no rebuild when crossing it.
const DETAIL_ZOOM = 16;

function createArchMaterial(isSubject: boolean, paperHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: ARCH_VERT,
    fragmentShader: ARCH_FRAG,
    vertexColors: true,
    side: THREE.DoubleSide,
    uniforms: {
      uCameraPos: { value: new THREE.Vector3(0, 180, 240) },
      uLightDir: { value: new THREE.Vector3(0.5, 0.75, 0.35).normalize() },
      uSunDir: { value: new THREE.Vector3(0.5, 0.75, 0.35).normalize() },
      uSunColor: { value: new THREE.Color(0xfff4dd) },
      uSunIntensity: { value: 1.3 },
      uHemiSky: { value: new THREE.Color(0xcde8ff) },
      uHemiGround: { value: new THREE.Color(0x6b705e) },
      uHemiIntensity: { value: 0.9 },
      uFillDir: { value: new THREE.Vector3(-0.6, 0.45, -0.6).normalize() },
      uFillColor: { value: new THREE.Color(0x8bb6e8) },
      uFillIntensity: { value: 0.38 },
      uSkyZenith: { value: new THREE.Color(0x4b90d4) },
      uSkyHorizon: { value: new THREE.Color(0xd7eaf7) },
      uFogColor: { value: new THREE.Color(0xcfe3f2) },
      uFogDensity: { value: 0.6 },
      uWindowGlow: { value: 0.0 },
      uExposure: { value: 1.08 },
      uPaperClay: { value: 0.0 },
      uPaperColor: { value: new THREE.Color(paperHex) },
      uIsSubject: { value: isSubject ? 1.0 : 0.0 },
    },
  });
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

  // Precompute local-to-Mercator matrix (East=+X, Up=+Y, South=+Z).
  const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const modelMatrix = new THREE.Matrix4()
    .makeTranslation(origin.x, origin.y, origin.z)
    .scale(new THREE.Vector3(origin.meterScale, -origin.meterScale, origin.meterScale))
    .multiply(rotX);

  // Materials
  const cityMat = createArchMaterial(false, PAPER_CLAY_CITY);
  // Photoreal facades (PBR textures from textures.ts) for city buildings; the cinematic shader stays for design and envelope.
  const photoFog: FogUniforms = {
    uAtmosColor: { value: new THREE.Color() },
    uAtmosDensity: { value: 0 },
    uCamPos: { value: new THREE.Vector3(0, 180, 240) },
  };
  const photoTextures: FacadeTextures | null = createFacadeTextures();
  const photoMats: Record<ArchMaterialBucket, THREE.MeshStandardMaterial> = {
    glass: makeArchMat(photoTextures?.glass ?? null, photoFog, { key: "glass", roughness: 1.0, metalness: 0.9, bumpScale: 0.14, hasEmissive: true, envMapIntensity: 1.55 }),
    concrete: makeArchMat(photoTextures?.concrete ?? null, photoFog, { key: "concrete", roughness: 1.0, metalness: 0.45, bumpScale: 0.22, hasEmissive: true, envMapIntensity: 0.95 }),
    masonry: makeArchMat(photoTextures?.masonry ?? null, photoFog, { key: "masonry", roughness: 1.0, metalness: 0.3, bumpScale: 0.24, hasEmissive: true, envMapIntensity: 0.75 }),
    storefront: makeArchMat(photoTextures?.storefront ?? null, photoFog, { key: "storefront", roughness: 1.0, metalness: 0.65, bumpScale: 0.18, hasEmissive: true, envMapIntensity: 1.25 }),
    roof: makeArchMat(photoTextures?.roof ?? null, photoFog, { key: "roof", roughness: 0.95, metalness: 0.04, bumpScale: 0.12, envMapIntensity: 0.45 }),
    mech: makeArchMat(photoTextures?.roof ?? null, photoFog, { key: "mech", roughness: 0.72, metalness: 0.28, bumpScale: 0.08, envMapIntensity: 0.7 }),
    trim: makeArchMat(photoTextures?.paving ?? null, photoFog, { key: "trim", roughness: 0.88, metalness: 0.05, bumpScale: 0.08, envMapIntensity: 0.5 }),
  };
  const photoGroup = new THREE.Group();
  scene.add(photoGroup);
  let photoEnvSet = false;
  // Real-context extras (elevated BTS viaduct) from urbanProps; cached by rail signature and properly disposed.
  const extraViaductMat = new THREE.MeshStandardMaterial({ color: 0xc9c4b9, roughness: 0.88, metalness: 0.06 });
  let activeViaduct: BTSViaduct3D | null = null;
  let lastRailsSig = "";
  const designMat = createArchMaterial(true, PAPER_CLAY_DESIGN);
  designMat.side = THREE.FrontSide;
  const envelopeMat = new THREE.ShaderMaterial({
    vertexShader: ENV_VERT,
    fragmentShader: ENV_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uCameraPos: { value: new THREE.Vector3(0, 180, 240) },
      uSkyHorizon: { value: new THREE.Color(0xd7eaf7) },
      uBaseColor: { value: new THREE.Color(ENVELOPE_COLOR) },
    },
  });
  const cityLineMat = new THREE.LineBasicMaterial({ color: 0x1c2028, transparent: true, opacity: 0.32 });
  const designLineMat = new THREE.LineBasicMaterial({ color: 0x101318, transparent: true, opacity: 0.55 });
  const envelopeLineMat = new THREE.LineBasicMaterial({ color: ENVELOPE_LINE_COLOR, transparent: true, opacity: 0.84 });

  // Visible stylized Sun Disk & Atmospheric Halo billboard
  const sunGeom = new THREE.PlaneGeometry(240, 240);
  const sunMat = new THREE.ShaderMaterial({
    vertexShader: SUN_VERT,
    fragmentShader: SUN_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uSunColor: { value: new THREE.Color(0xffb463) },
      uHorizonColor: { value: new THREE.Color(0xf5a569) },
      uVisibility: { value: 1.0 },
    },
  });
  const sunMesh = new THREE.Mesh(sunGeom, sunMat);
  sunMesh.frustumCulled = false;
  sunMesh.renderOrder = 0;
  scene.add(sunMesh);

  // Real-time sun shadows onto a transparent ground, only when the OpenFreeMap basemap sits underneath.
  // The light has zero intensity, so existing shading is unchanged.
  const shadowLight = new THREE.DirectionalLight(0xffffff, 0);
  let shadowGround: THREE.Mesh | null = null;
  if (opts.transparentGround) {
    shadowLight.castShadow = true;
    shadowLight.shadow.mapSize.set(2048, 2048);
    // Bias values remove shadow acne on the viaduct and tower edges; tuned by eye in the browser.
    shadowLight.shadow.bias = -0.0005;
    shadowLight.shadow.normalBias = 0.4;
    Object.assign(shadowLight.shadow.camera, { left: -700, right: 700, top: 700, bottom: -700, near: 1, far: 2000 });
    shadowLight.shadow.camera.updateProjectionMatrix();
    scene.add(shadowLight, shadowLight.target);
    shadowGround = new THREE.Mesh(
      new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2),
      new THREE.ShadowMaterial({ color: 0x1a1e26, opacity: 0.5, transparent: true, depthWrite: false }),
    );
    shadowGround.position.y = 0.01;
    shadowGround.receiveShadow = true;
    scene.add(shadowGround);
  }

  // Groups & in-memory GPU geometry caches (LRU) so panning/toggling never re-extrudes or re-uploads seen geometry.
  interface CachedCityEntry {
    bigGroup: THREE.Group;
    smallGroup: THREE.Group;
    bigLines: THREE.LineSegments | null;
    smallLines: THREE.LineSegments | null;
    dispose(): void;
  }
  const CITY_CACHE_CAP = 12;
  const cityCache = new Map<string, CachedCityEntry>();
  let activeCityEntry: CachedCityEntry | null = null;

  interface CachedPairEntry {
    mesh: THREE.Mesh | null;
    lines: THREE.LineSegments | null;
    dispose(): void;
  }
  const PAIR_CACHE_CAP = 8;
  const designCache = new Map<string, CachedPairEntry>();
  const envelopeCache = new Map<string, CachedPairEntry>();
  let activeDesign: CachedPairEntry | null = null;
  let activeEnvelope: CachedPairEntry | null = null;

  let look: LookMode = "color-lines";
  let time: TimeOfDay = "night";
  let simMinutes: number = DEFAULT_SIM_MINUTES;
  let timeState: TimeOfDayState = sampleTimeState(simMinutes);
  let lineOpacity = 0.32;

  const camLocal = new THREE.Vector3(0, 180, 240);
  const tmpProjMat = new THREE.Matrix4();
  const invProj = new THREE.Matrix4();
  const eyeClip = new THREE.Vector4();
  const sunVec = new THREE.Vector3();
  const lightVec = new THREE.Vector3();

  // Cached shadow-map state: only re-render the shadow pass when settled and geometry, sun angle, or 250 m cell changes.
  let shadowDirty = true;
  let isMoving = false;
  let lastShadowCellX = Number.NaN;
  let lastShadowCellZ = Number.NaN;
  const lastShadowSunDir = new THREE.Vector3(0, 0, 0);

  function featureSig(fc: FeatureCollection): string {
    const n = fc.features.length;
    if (n === 0) return "0";
    const f0 = fc.features[0];
    const fN = fc.features[n - 1];
    const p0 = f0.properties as { id?: string; base?: number; top?: number } | null;
    const pN = fN.properties as { id?: string; base?: number; top?: number } | null;
    const g0 = f0.geometry.type === "Polygon" ? f0.geometry.coordinates[0]?.[0] : null;
    const gN = fN.geometry.type === "Polygon" ? fN.geometry.coordinates[0]?.[0] : null;
    return `${n}|${p0?.id ?? ""}|${p0?.top ?? 0}|${pN?.top ?? 0}|${g0 ? `${g0[0].toFixed(5)},${g0[1].toFixed(5)}` : ""}|${gN ? `${gN[0].toFixed(5)},${gN[1].toFixed(5)}` : ""}`;
  }

  function syncShaderUniforms(mat: THREE.ShaderMaterial, lp: LookPreset, s: TimeOfDayState) {
    mat.uniforms.uLightDir.value.set(s.lightDir[0], s.lightDir[1], s.lightDir[2]);
    mat.uniforms.uSunDir.value.set(s.sunDir[0], s.sunDir[1], s.sunDir[2]);
    mat.uniforms.uSunColor.value.setRGB(s.sunColor.r, s.sunColor.g, s.sunColor.b);
    mat.uniforms.uSunIntensity.value = s.sunIntensity;
    mat.uniforms.uHemiSky.value.setRGB(s.hemiSky.r, s.hemiSky.g, s.hemiSky.b);
    mat.uniforms.uHemiGround.value.setRGB(s.hemiGround.r, s.hemiGround.g, s.hemiGround.b);
    mat.uniforms.uHemiIntensity.value = s.hemiIntensity;
    mat.uniforms.uFillDir.value.set(-s.lightDir[0], 0.48, -s.lightDir[2]).normalize();
    mat.uniforms.uFillColor.value.setRGB(s.fillColor.r, s.fillColor.g, s.fillColor.b);
    mat.uniforms.uFillIntensity.value = s.fillIntensity;
    mat.uniforms.uSkyZenith.value.setRGB(s.skyZenith.r, s.skyZenith.g, s.skyZenith.b);
    mat.uniforms.uSkyHorizon.value.setRGB(s.skyHorizon.r, s.skyHorizon.g, s.skyHorizon.b);
    mat.uniforms.uFogColor.value.setRGB(s.fogColor.r, s.fogColor.g, s.fogColor.b);
    mat.uniforms.uFogDensity.value = s.fogDensity;
    mat.uniforms.uWindowGlow.value = s.windowGlow;
    mat.uniforms.uExposure.value = s.exposure;
    mat.uniforms.uPaperClay.value = lp.paperClay ? 1.0 : 0.0;
  }

  function applyLookAndTime(repaint = true) {
    const lp = LOOK_PRESETS[look];
    const s = timeState;

    syncShaderUniforms(cityMat, lp, s);
    syncShaderUniforms(designMat, lp, s);
    photoFog.uAtmosColor.value.setRGB(s.fogColor.r, s.fogColor.g, s.fogColor.b);
    photoFog.uAtmosDensity.value = s.fogDensity;
    const photoGlow = lp.paperClay ? 0 : s.windowGlow * 2.4;
    photoMats.glass.emissiveIntensity = photoGlow * 1.2;
    photoMats.concrete.emissiveIntensity = photoGlow * 1.15;
    photoMats.masonry.emissiveIntensity = photoGlow * 1.1;
    photoMats.storefront.emissiveIntensity = photoGlow * 1.4;
    // One sky environment for the photoreal reflections (day); cheap to build once per renderer.
    if (renderer && !photoEnvSet) {
      scene.environment = createSkyEnvMap(renderer, "day");
      photoEnvSet = true;
    }

    envelopeMat.uniforms.uSkyHorizon.value.setRGB(s.skyHorizon.r, s.skyHorizon.g, s.skyHorizon.b);

    sunMat.uniforms.uSunColor.value.setRGB(s.sunColor.r, s.sunColor.g, s.sunColor.b);
    sunMat.uniforms.uHorizonColor.value.setRGB(s.skyHorizon.r, s.skyHorizon.g, s.skyHorizon.b);
    sunMat.uniforms.uVisibility.value = lp.paperClay ? 0.0 : s.sunVisibility;
    sunMesh.visible = !lp.paperClay && s.sunVisibility > 0.005;

    const showLines = lp.showLines && lineOpacity > 0.01;
    const inkHex = rgbToHexNum(s.inkColor);
    cityLineMat.color.setHex(inkHex);
    cityLineMat.opacity = lp.paperClay ? Math.max(0.7, lineOpacity) : lineOpacity;
    cityLineMat.visible = showLines;

    designLineMat.color.setHex(inkHex);
    designLineMat.opacity = lp.paperClay ? Math.min(1, lineOpacity + 0.15) : Math.min(0.85, lineOpacity + 0.18);
    designLineMat.visible = showLines;

    envelopeLineMat.opacity = showLines ? Math.min(0.95, lineOpacity + 0.45) : 0.65;

    if (activeCityEntry) {
      if (activeCityEntry.bigLines) activeCityEntry.bigLines.visible = showLines;
      if (activeCityEntry.smallLines) activeCityEntry.smallLines.visible = showLines && (mapRef ? mapRef.getZoom() >= DETAIL_ZOOM : true);
    }
    if (activeDesign?.lines) activeDesign.lines.visible = showLines;

    if (repaint) mapRef?.triggerRepaint();
  }

  function swapCachedPair(
    cache: Map<string, CachedPairEntry>,
    prev: CachedPairEntry | null,
    sig: string,
    build: () => ExtrudedBundle,
    mat: THREE.Material,
    lineMat: THREE.LineBasicMaterial,
    renderOrder: number,
  ): CachedPairEntry {
    if (prev) {
      if (prev.mesh) scene.remove(prev.mesh);
      if (prev.lines) scene.remove(prev.lines);
    }
    let hit = cache.get(sig);
    if (hit) {
      // Refresh LRU order
      cache.delete(sig);
      cache.set(sig, hit);
    } else {
      const bundle = build();
      let mesh: THREE.Mesh | null = null;
      let lines: THREE.LineSegments | null = null;
      if (bundle.meshGeom) {
        mesh = new THREE.Mesh(bundle.meshGeom, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = renderOrder;
      }
      if (bundle.lineGeom) {
        lines = new THREE.LineSegments(bundle.lineGeom, lineMat);
        lines.frustumCulled = false;
        lines.renderOrder = renderOrder + 1;
      }
      hit = {
        mesh,
        lines,
        dispose() {
          mesh?.geometry.dispose();
          lines?.geometry.dispose();
        },
      };
      cache.set(sig, hit);
      if (cache.size > PAIR_CACHE_CAP) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined && oldestKey !== sig) {
          const old = cache.get(oldestKey);
          cache.delete(oldestKey);
          old?.dispose();
        }
      }
    }
    if (hit.mesh) scene.add(hit.mesh);
    if (hit.lines) {
      hit.lines.visible = lineMat.visible;
      scene.add(hit.lines);
    }
    shadowDirty = true;
    mapRef?.triggerRepaint();
    return hit;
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
        powerPreference: "high-performance",
      });
      renderer.autoClear = false;
      if (opts.transparentGround) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        shadowDirty = true;
      }
      applyLookAndTime();
    },
    render(_gl: WebGL2RenderingContext, options: CustomRenderMethodInput) {
      if (!renderer || !mapRef) return;
      const detailVisible = mapRef.getZoom() >= DETAIL_ZOOM;
      if (activeCityEntry) {
        activeCityEntry.smallGroup.visible = detailVisible;
        if (activeCityEntry.smallLines) activeCityEntry.smallLines.visible = detailVisible && cityLineMat.visible;
      }
      tmpProjMat.fromArray(options.defaultProjectionData.mainMatrix as unknown as number[]);
      camera.projectionMatrix.copy(tmpProjMat).multiply(modelMatrix);

      // Extract exact camera eye position in local Three.js metres from inverse(P * V * modelMatrix)
      if (Math.abs(camera.projectionMatrix.determinant()) > 1e-12) {
        invProj.copy(camera.projectionMatrix).invert();
        eyeClip.set(0, 0, 1, 0).applyMatrix4(invProj);
        if (Math.abs(eyeClip.w) > 1e-8) {
          camLocal.set(eyeClip.x / eyeClip.w, eyeClip.y / eyeClip.w, eyeClip.z / eyeClip.w);
          cityMat.uniforms.uCameraPos.value.copy(camLocal);
          designMat.uniforms.uCameraPos.value.copy(camLocal);
          envelopeMat.uniforms.uCameraPos.value.copy(camLocal);
          photoFog.uCamPos.value.copy(camLocal);
        }
      }

      // Position & orient the visible stylized Sun Disk along the live solar direction
      if (sunMesh.visible) {
        const s = timeState;
        sunVec.set(s.sunDir[0], Math.max(0.05, s.sunDir[1]), s.sunDir[2]).normalize();
        sunMesh.position.copy(camLocal).addScaledVector(sunVec, 600);
        sunMesh.lookAt(camLocal);
      }

      // Defer shadow-map re-renders while the camera is actively animating/moving (pan, zoom, flyTo, Aerial, Tour),
      // so every motion frame stays at locked 120+ FPS with zero mid-flight shadow stalls.
      let runShadowPass = false;
      if (shadowLight.castShadow && !isMoving) {
        const s = timeState;
        lightVec.set(s.sunDir[0], Math.max(0.05, s.sunDir[1]), s.sunDir[2]).normalize();
        const cellX = Math.round(camLocal.x / 250) * 250;
        const cellZ = Math.round(camLocal.z / 250) * 250;
        const sunMoved = lastShadowSunDir.dot(lightVec) < 0.99985;
        if (shadowDirty || cellX !== lastShadowCellX || cellZ !== lastShadowCellZ || sunMoved) {
          lastShadowCellX = cellX;
          lastShadowCellZ = cellZ;
          lastShadowSunDir.copy(lightVec);
          shadowLight.position.set(cellX, 0, cellZ).addScaledVector(lightVec, 600);
          shadowLight.target.position.set(cellX, 0, cellZ);
          shadowLight.target.updateMatrixWorld();
          renderer.shadowMap.needsUpdate = true;
          shadowDirty = false;
          runShadowPass = true;
        }
      }

      // Only query & restore WebGL framebuffer/viewport when a shadow pass actually runs
      // (avoids synchronous gl.getParameter pipeline stalls on 99%+ of frames).
      if (runShadowPass) {
        const fb = _gl.getParameter(_gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
        const vp = _gl.getParameter(_gl.VIEWPORT) as Int32Array;
        renderer.resetState();
        renderer.render(scene, camera);
        _gl.bindFramebuffer(_gl.FRAMEBUFFER, fb);
        _gl.viewport(vp[0], vp[1], vp[2], vp[3]);
      } else {
        renderer.resetState();
        renderer.render(scene, camera);
      }
    },
    onRemove() {
      renderer?.dispose();
      renderer = null;
      mapRef = null;
    },
  };

  function makeBucketGroup(buckets: Record<ArchMaterialBucket, THREE.BufferGeometry | null>): THREE.Group {
    const group = new THREE.Group();
    for (const bucket of Object.keys(buckets) as ArchMaterialBucket[]) {
      const geom = buckets[bucket];
      if (!geom) continue;
      const mesh = new THREE.Mesh(geom, photoMats[bucket]);
      mesh.castShadow = bucket !== "trim";
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    return group;
  }

  return {
    layer,
    setCityBuildings(fc: FeatureCollection, focusLL: LL, cacheKey?: string) {
      const key = cacheKey ?? `${fc.features.length}|${Math.round(focusLL.lon * 2000)},${Math.round(focusLL.lat * 2000)}`;
      if (activeCityEntry) {
        photoGroup.remove(activeCityEntry.bigGroup);
        photoGroup.remove(activeCityEntry.smallGroup);
        if (activeCityEntry.bigLines) scene.remove(activeCityEntry.bigLines);
        if (activeCityEntry.smallLines) scene.remove(activeCityEntry.smallLines);
      }

      let entry = cityCache.get(key);
      if (entry) {
        // Instant in-memory GPU cache hit: refresh LRU order, zero CPU extrusion!
        cityCache.delete(key);
        cityCache.set(key, entry);
      } else {
        // Single-pass build: photoreal PBR buckets (big + small LOD) AND ink outlines in one traversal.
        const lod = buildPhotorealCityLOD(fc, origin, lonLatToLocalEN(focusLL, origin), FOREGROUND_RADIUS_M, FAR_MIN_HEIGHT_M);
        const bigGroup = makeBucketGroup(lod.big.buckets);
        const smallGroup = makeBucketGroup(lod.small.buckets);
        let bigLines: THREE.LineSegments | null = null;
        let smallLines: THREE.LineSegments | null = null;
        if (lod.bigLines) {
          bigLines = new THREE.LineSegments(lod.bigLines, cityLineMat);
          bigLines.frustumCulled = false;
          bigLines.renderOrder = 2;
        }
        if (lod.smallLines) {
          smallLines = new THREE.LineSegments(lod.smallLines, cityLineMat);
          smallLines.frustumCulled = false;
          smallLines.renderOrder = 2;
        }
        entry = {
          bigGroup,
          smallGroup,
          bigLines,
          smallLines,
          dispose() {
            for (const c of bigGroup.children as THREE.Mesh[]) c.geometry.dispose();
            for (const c of smallGroup.children as THREE.Mesh[]) c.geometry.dispose();
            bigLines?.geometry.dispose();
            smallLines?.geometry.dispose();
          },
        };
        cityCache.set(key, entry);
        if (cityCache.size > CITY_CACHE_CAP) {
          const oldestKey = cityCache.keys().next().value;
          if (oldestKey !== undefined && oldestKey !== key) {
            const old = cityCache.get(oldestKey);
            cityCache.delete(oldestKey);
            old?.dispose();
          }
        }
      }

      activeCityEntry = entry;
      const detailVisible = mapRef ? mapRef.getZoom() >= DETAIL_ZOOM : true;
      entry.smallGroup.visible = detailVisible;
      photoGroup.add(entry.bigGroup);
      photoGroup.add(entry.smallGroup);
      if (entry.bigLines) {
        entry.bigLines.visible = cityLineMat.visible;
        scene.add(entry.bigLines);
      }
      if (entry.smallLines) {
        entry.smallLines.visible = cityLineMat.visible && detailVisible;
        scene.add(entry.smallLines);
      }
      shadowDirty = true;
      mapRef?.triggerRepaint();
    },
    setCityExtras(extras: { elevatedRails?: FeatureCollection<LineString> }) {
      const rails = extras.elevatedRails;
      const n = rails?.features.length ?? 0;
      const firstCoord = n > 0 ? rails!.features[0].geometry.coordinates[0] : null;
      const sig = n > 0 && firstCoord ? `${n}|${firstCoord[0].toFixed(5)},${firstCoord[1].toFixed(5)}` : "0";
      if (sig === lastRailsSig) return;
      lastRailsSig = sig;
      if (activeViaduct) {
        scene.remove(activeViaduct.group);
        activeViaduct.dispose();
        activeViaduct = null;
      }
      if (rails && n > 0) {
        activeViaduct = buildBTSViaduct3D(rails, origin, extraViaductMat);
        scene.add(activeViaduct.group);
      }
      shadowDirty = true;
    },
    setDesign(fc: FeatureCollection) {
      const sig = featureSig(fc);
      activeDesign = swapCachedPair(
        designCache,
        activeDesign,
        sig,
        () => buildExtrudedBundle(fc, origin, {
          defaultColor: "#cc7a4b",
          foregroundRadiusM: Infinity,
          edgeThresholdDeg: 15,
        }),
        designMat,
        designLineMat,
        3,
      );
    },
    setEnvelope(fc: FeatureCollection) {
      const sig = featureSig(fc);
      activeEnvelope = swapCachedPair(
        envelopeCache,
        activeEnvelope,
        sig,
        () => buildExtrudedBundle(fc, origin, {
          defaultColor: "#3b82c4",
          foregroundRadiusM: Infinity,
          edgeThresholdDeg: 15,
        }),
        envelopeMat,
        envelopeLineMat,
        5,
      );
    },
    setLook(next: LookMode) {
      look = next;
      applyLookAndTime();
    },
    setTime(next: TimeOfDay) {
      time = next;
      simMinutes = TIME_PRESETS[next].minutes;
      timeState = sampleTimeState(simMinutes);
      applyLookAndTime();
    },
    setTimeMinutes(minutes: number, repaint = true): TimeOfDayState {
      timeState = sampleTimeState(minutes);
      simMinutes = timeState.minutes;
      time =
        timeState.phase.id === "night" || timeState.phase.id === "blue-hour"
          ? "night"
          : timeState.phase.id === "golden" || timeState.phase.id === "sunset" || timeState.phase.id === "dawn"
            ? "dusk"
            : "day";
      applyLookAndTime(repaint);
      return timeState;
    },
    setLineOpacity(opacity: number) {
      lineOpacity = Math.max(0, Math.min(1, opacity));
      applyLookAndTime();
    },
    setMoving(moving: boolean) {
      if (isMoving === moving) return;
      isMoving = moving;
      if (!moving) {
        // Trigger a single settle repaint so shadows update cleanly once camera stops.
        mapRef?.triggerRepaint();
      }
    },
    getState() {
      return { look, time, minutes: simMinutes, lineOpacity, foregroundRadiusM: FOREGROUND_RADIUS_M };
    },
    dispose() {
      if (activeCityEntry) {
        photoGroup.remove(activeCityEntry.bigGroup);
        photoGroup.remove(activeCityEntry.smallGroup);
        if (activeCityEntry.bigLines) scene.remove(activeCityEntry.bigLines);
        if (activeCityEntry.smallLines) scene.remove(activeCityEntry.smallLines);
        activeCityEntry = null;
      }
      for (const e of cityCache.values()) e.dispose();
      cityCache.clear();
      if (activeDesign) {
        if (activeDesign.mesh) scene.remove(activeDesign.mesh);
        if (activeDesign.lines) scene.remove(activeDesign.lines);
        activeDesign = null;
      }
      for (const e of designCache.values()) e.dispose();
      designCache.clear();
      if (activeEnvelope) {
        if (activeEnvelope.mesh) scene.remove(activeEnvelope.mesh);
        if (activeEnvelope.lines) scene.remove(activeEnvelope.lines);
        activeEnvelope = null;
      }
      for (const e of envelopeCache.values()) e.dispose();
      envelopeCache.clear();
      scene.remove(sunMesh);
      sunGeom.dispose();
      sunMat.dispose();
      cityMat.dispose();
      photoGroup.clear();
      scene.remove(photoGroup);
      for (const m of Object.values(photoMats)) m.dispose();
      photoTextures?.dispose();
      if (activeViaduct) {
        scene.remove(activeViaduct.group);
        activeViaduct.dispose();
        activeViaduct = null;
      }
      extraViaductMat.dispose();
      if (shadowGround) { scene.remove(shadowGround); shadowGround.geometry.dispose(); (shadowGround.material as THREE.Material).dispose(); }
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
