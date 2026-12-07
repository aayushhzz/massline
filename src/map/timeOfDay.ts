// Continuous 24-hour simulated Time-of-Day engine.
// Single source of truth driving sun arc, sky gradient, atmospheric fog, directional/hemisphere
// lighting, reflection tint, procedural window glow, ground/road tone, exposure, and the UI clock.

export type TimePhaseId = "night" | "dawn" | "morning" | "noon" | "golden" | "sunset" | "blue-hour";

export type TimePresetId = "sunrise" | "noon" | "golden" | "sunset" | "blue-hour" | "night";

export interface CinematicTimePreset {
  id: TimePresetId;
  label: string;
  shortLabel: string;
  minutes: number;
}

export const CINEMATIC_PRESETS: CinematicTimePreset[] = [
  { id: "sunrise", label: "Sunrise", shortLabel: "Sunrise", minutes: 6 * 60 + 18 },
  { id: "noon", label: "Noon", shortLabel: "Noon", minutes: 12 * 60 + 30 },
  { id: "golden", label: "Golden Hour", shortLabel: "Golden", minutes: 17 * 60 + 15 },
  { id: "sunset", label: "Sunset", shortLabel: "Sunset", minutes: 17 * 60 + 52 },
  { id: "blue-hour", label: "Blue Hour", shortLabel: "Blue Hr", minutes: 18 * 60 + 35 },
  { id: "night", label: "Night", shortLabel: "Night", minutes: 21 * 60 + 30 },
];

export const DEFAULT_SIM_MINUTES = 17 * 60 + 28; // 17:28 — warm golden hour moving into sunset

export interface RGB {
  r: number; // 0..1
  g: number; // 0..1
  b: number; // 0..1
}

export interface TimePhaseInfo {
  id: TimePhaseId;
  label: string;
  isDay: boolean;
  icon: "sun" | "sunrise" | "sunset" | "moon";
}

export interface TimeOfDayState {
  minutes: number; // [0, 1440)
  phase: TimePhaseInfo;
  // Sun / Moon geometry in Three.js local coordinates (East=+X, Up=+Y, South=+Z)
  sunDir: [number, number, number]; // unit vector toward celestial disk
  lightDir: [number, number, number]; // active key light direction (sun by day, moon by night)
  sunElevationDeg: number; // -90..+90
  sunVisibility: number; // 0..1 smooth horizon fade for visible sun disk
  // Colors (0..1 RGB & hex strings for MapLibre)
  skyZenith: RGB;
  skyHorizon: RGB;
  fogColor: RGB;
  sunColor: RGB;
  hemiSky: RGB;
  hemiGround: RGB;
  fillColor: RGB;
  inkColor: RGB;
  bgColorHex: string;
  roadColorHex: string;
  sidewalkColorHex: string;
  skyZenithHex: string;
  skyHorizonHex: string;
  fogColorHex: string;
  // Intensities & atmosphere
  sunIntensity: number;
  hemiIntensity: number;
  fillIntensity: number;
  windowGlow: number; // 0..1 warm interior window emission
  fogDensity: number; // atmospheric haze strength
  exposure: number; // filmic exposure
  // MapLibre sky & light config derived from the exact same state
  mapSky: {
    "sky-color": string;
    "horizon-color": string;
    "fog-color": string;
    "sky-horizon-blend": number;
    "horizon-fog-blend": number;
    "fog-ground-blend": number;
  };
  mapLight: {
    color: string;
    intensity: number;
    position: [number, number, number];
  };
}

interface Keyframe {
  minute: number;
  skyZenith: string;
  skyHorizon: string;
  fogColor: string;
  bgColor: string;
  roadColor: string;
  sidewalkColor: string;
  sunColor: string;
  hemiSky: string;
  hemiGround: string;
  fillColor: string;
  inkColor: string;
  sunIntensity: number;
  hemiIntensity: number;
  fillIntensity: number;
  windowGlow: number;
  fogDensity: number;
  exposure: number;
}

const KEYFRAMES: Keyframe[] = [
  {
    minute: 0, // 00:00 Deep Night
    skyZenith: "#050918",
    skyHorizon: "#111f3d",
    fogColor: "#0c1730",
    bgColor: "#0f1620",
    roadColor: "#1b212e",
    sidewalkColor: "#323947",
    sunColor: "#7ea8f5",
    hemiSky: "#1c2f5c",
    hemiGround: "#0a0e18",
    fillColor: "#263d73",
    inkColor: "#050810",
    sunIntensity: 0.28,
    hemiIntensity: 0.26,
    fillIntensity: 0.16,
    windowGlow: 1.0,
    fogDensity: 0.85,
    exposure: 0.94,
  },
  {
    minute: 5 * 60 + 20, // 05:20 Pre-Dawn
    skyZenith: "#111b3b",
    skyHorizon: "#4c3e68",
    fogColor: "#333054",
    bgColor: "#1e272b",
    roadColor: "#252b38",
    sidewalkColor: "#4b505e",
    sunColor: "#c496f5",
    hemiSky: "#3e487d",
    hemiGround: "#181a26",
    fillColor: "#424f87",
    inkColor: "#0d101f",
    sunIntensity: 0.36,
    hemiIntensity: 0.38,
    fillIntensity: 0.2,
    windowGlow: 0.72,
    fogDensity: 0.86,
    exposure: 0.96,
  },
  {
    minute: 6 * 60 + 18, // 06:18 Sunrise
    skyZenith: "#375b9e",
    skyHorizon: "#f59d67",
    fogColor: "#e6a382",
    bgColor: "#4f634e",
    roadColor: "#3e424c",
    sidewalkColor: "#b3a594",
    sunColor: "#ffa45c",
    hemiSky: "#8ba3d6",
    hemiGround: "#4f4038",
    fillColor: "#637db8",
    inkColor: "#1d1624",
    sunIntensity: 1.55,
    hemiIntensity: 0.56,
    fillIntensity: 0.26,
    windowGlow: 0.24,
    fogDensity: 0.9,
    exposure: 1.05,
  },
  {
    minute: 8 * 60 + 30, // 08:30 Morning
    skyZenith: "#4c95d6",
    skyHorizon: "#d6e9f8",
    fogColor: "#cde2f2",
    bgColor: "#5e7d57",
    roadColor: "#454a54",
    sidewalkColor: "#cac3b6",
    sunColor: "#ffeed0",
    hemiSky: "#c5e2ff",
    hemiGround: "#5d6454",
    fillColor: "#8cb6e3",
    inkColor: "#1a2029",
    sunIntensity: 1.5,
    hemiIntensity: 0.72,
    fillIntensity: 0.26,
    windowGlow: 0.0,
    fogDensity: 0.65,
    exposure: 1.05,
  },
  {
    minute: 12 * 60 + 30, // 12:30 Noon
    skyZenith: "#3f8ad0",
    skyHorizon: "#cfe4f5",
    fogColor: "#c5dcf0",
    bgColor: "#607f58",
    roadColor: "#474c56",
    sidewalkColor: "#cfc8bc",
    sunColor: "#fff6e6",
    hemiSky: "#d1eaff",
    hemiGround: "#656b5b",
    fillColor: "#99c3ed",
    inkColor: "#191f28",
    sunIntensity: 1.56,
    hemiIntensity: 0.76,
    fillIntensity: 0.25,
    windowGlow: 0.0,
    fogDensity: 0.58,
    exposure: 1.06,
  },
  {
    minute: 16 * 60 + 30, // 16:30 Late Afternoon
    skyZenith: "#426fb8",
    skyHorizon: "#f0c892",
    fogColor: "#e3bc91",
    bgColor: "#596e4e",
    roadColor: "#43454e",
    sidewalkColor: "#c4b6a3",
    sunColor: "#ffc473",
    hemiSky: "#a8bfe8",
    hemiGround: "#5c4f3f",
    fillColor: "#7592cc",
    inkColor: "#1f1924",
    sunIntensity: 1.65,
    hemiIntensity: 0.62,
    fillIntensity: 0.28,
    windowGlow: 0.12,
    fogDensity: 0.76,
    exposure: 1.05,
  },
  {
    minute: 17 * 60 + 25, // 17:25 Golden Hour
    skyZenith: "#314c8f",
    skyHorizon: "#f59858",
    fogColor: "#e09066",
    bgColor: "#4c5c46",
    roadColor: "#3b3d47",
    sidewalkColor: "#b39982",
    sunColor: "#ff9647",
    hemiSky: "#7a86c2",
    hemiGround: "#4a3830",
    fillColor: "#5b6fb8",
    inkColor: "#1d1426",
    sunIntensity: 1.78,
    hemiIntensity: 0.5,
    fillIntensity: 0.26,
    windowGlow: 0.36,
    fogDensity: 0.88,
    exposure: 1.04,
  },
  {
    minute: 17 * 60 + 55, // 17:55 Sunset
    skyZenith: "#212c5e",
    skyHorizon: "#f07441",
    fogColor: "#cf7053",
    bgColor: "#3a443c",
    roadColor: "#313340",
    sidewalkColor: "#8c7468",
    sunColor: "#ff7838",
    hemiSky: "#5c66ad",
    hemiGround: "#3b2a2b",
    fillColor: "#4b5cb0",
    inkColor: "#161022",
    sunIntensity: 1.62,
    hemiIntensity: 0.42,
    fillIntensity: 0.26,
    windowGlow: 0.68,
    fogDensity: 0.94,
    exposure: 1.02,
  },
  {
    minute: 18 * 60 + 35, // 18:35 Blue Hour
    skyZenith: "#101b40",
    skyHorizon: "#3c4678",
    fogColor: "#26325c",
    bgColor: "#1b252d",
    roadColor: "#242938",
    sidewalkColor: "#4d5466",
    sunColor: "#7e96e0",
    hemiSky: "#394f8f",
    hemiGround: "#161b29",
    fillColor: "#394f91",
    inkColor: "#0c101f",
    sunIntensity: 0.48,
    hemiIntensity: 0.36,
    fillIntensity: 0.22,
    windowGlow: 0.92,
    fogDensity: 0.86,
    exposure: 0.98,
  },
  {
    minute: 20 * 60 + 0, // 20:00 Night
    skyZenith: "#060b1c",
    skyHorizon: "#132242",
    fogColor: "#0d1833",
    bgColor: "#101822",
    roadColor: "#1d2330",
    sidewalkColor: "#353c4a",
    sunColor: "#84aef7",
    hemiSky: "#1f3463",
    hemiGround: "#0b101a",
    fillColor: "#2a4178",
    inkColor: "#060912",
    sunIntensity: 0.3,
    hemiIntensity: 0.28,
    fillIntensity: 0.17,
    windowGlow: 1.0,
    fogDensity: 0.84,
    exposure: 0.95,
  },
];

export function normalizeMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return DEFAULT_SIM_MINUTES;
  const m = minutes % 1440;
  return m < 0 ? m + 1440 : m;
}

export function currentLocalMinutes(date: Date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

export function formatClock24(minutes: number): string {
  const m = Math.floor(normalizeMinutes(minutes));
  const hh = Math.floor(m / 60) % 24;
  const mm = m % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function formatClock12(minutes: number): { time: string; period: "AM" | "PM" } {
  const m = Math.floor(normalizeMinutes(minutes));
  const hh24 = Math.floor(m / 60) % 24;
  const mm = m % 60;
  const period: "AM" | "PM" = hh24 >= 12 ? "PM" : "AM";
  const hh12 = hh24 % 12 || 12;
  return { time: `${hh12}:${String(mm).padStart(2, "0")}`, period };
}

export function getTimePhase(minutes: number): TimePhaseInfo {
  const m = normalizeMinutes(minutes);
  if (m >= 5 * 60 + 30 && m < 7 * 60 + 0) return { id: "dawn", label: "Dawn", isDay: true, icon: "sunrise" };
  if (m >= 7 * 60 + 0 && m < 11 * 60 + 0) return { id: "morning", label: "Morning", isDay: true, icon: "sun" };
  if (m >= 11 * 60 + 0 && m < 16 * 60 + 15) return { id: "noon", label: "Midday", isDay: true, icon: "sun" };
  if (m >= 16 * 60 + 15 && m < 17 * 60 + 38) return { id: "golden", label: "Golden hour", isDay: true, icon: "sunset" };
  if (m >= 17 * 60 + 38 && m < 18 * 60 + 18) return { id: "sunset", label: "Sunset", isDay: true, icon: "sunset" };
  if (m >= 18 * 60 + 18 && m < 19 * 60 + 20) return { id: "blue-hour", label: "Blue hour", isDay: false, icon: "moon" };
  return { id: "night", label: "Night", isDay: false, icon: "moon" };
}

function hexToRgb(hex: string): RGB {
  const clean = hex.replace("#", "");
  const n = parseInt(clean, 16);
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
}

function rgbToHex(c: RGB): string {
  const r = Math.round(Math.max(0, Math.min(1, c.r)) * 255);
  const g = Math.round(Math.max(0, Math.min(1, c.g)) * 255);
  const b = Math.round(Math.max(0, Math.min(1, c.b)) * 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerpHex(a: string, b: string, t: number): RGB {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return {
    r: lerp(ca.r, cb.r, t),
    g: lerp(ca.g, cb.g, t),
    b: lerp(ca.b, cb.b, t),
  };
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

/**
 * Sample every synchronized lighting, sky, fog, sun, and material parameter for a given simulated minute [0, 1440).
 */
export function sampleTimeState(rawMinutes: number): TimeOfDayState {
  const minutes = normalizeMinutes(rawMinutes);

  // Locate surrounding keyframes (wrapping across midnight)
  let prevIdx = KEYFRAMES.length - 1;
  let nextIdx = 0;
  for (let i = 0; i < KEYFRAMES.length; i++) {
    if (KEYFRAMES[i].minute <= minutes) {
      prevIdx = i;
      nextIdx = (i + 1) % KEYFRAMES.length;
    } else {
      break;
    }
  }
  const a = KEYFRAMES[prevIdx];
  const b = KEYFRAMES[nextIdx];
  const span = nextIdx === 0 ? 1440 - a.minute + b.minute : b.minute - a.minute;
  const dist = minutes >= a.minute ? minutes - a.minute : 1440 - a.minute + minutes;
  const rawT = span > 0 ? Math.max(0, Math.min(1, dist / span)) : 0;
  const t = rawT * rawT * (3 - 2 * rawT); // smoothstep easing

  const skyZenith = lerpHex(a.skyZenith, b.skyZenith, t);
  const skyHorizon = lerpHex(a.skyHorizon, b.skyHorizon, t);
  const fogColor = lerpHex(a.fogColor, b.fogColor, t);
  const bgColor = lerpHex(a.bgColor, b.bgColor, t);
  const roadColor = lerpHex(a.roadColor, b.roadColor, t);
  const sidewalkColor = lerpHex(a.sidewalkColor, b.sidewalkColor, t);
  const sunColor = lerpHex(a.sunColor, b.sunColor, t);
  const hemiSky = lerpHex(a.hemiSky, b.hemiSky, t);
  const hemiGround = lerpHex(a.hemiGround, b.hemiGround, t);
  const fillColor = lerpHex(a.fillColor, b.fillColor, t);
  const inkColor = lerpHex(a.inkColor, b.inkColor, t);

  // Solar arc: rises ENE (+X, -Z) at 06:00, arcs high at 12:00, sets WNW (-X, -Z) at 18:00
  // so sunrise, golden hour, and sunset sun disks shine majestically in frame over the northern skyline.
  const solarAngle = ((minutes - 6 * 60) / (12 * 60)) * Math.PI; // 0 at 06:00, PI/2 at 12:00, PI at 18:00
  const sunX = Math.cos(solarAngle) * 0.78;
  const sunY = Math.sin(solarAngle) * 0.92;
  const sunZ = -0.58 + 0.72 * Math.sin(solarAngle); // northern horizon at sunrise/sunset, slightly south at noon
  const sunDir = normalize3(sunX, sunY, sunZ);
  const sunElevationDeg = (Math.asin(Math.max(-1, Math.min(1, sunDir[1]))) * 180) / Math.PI;
  const sunVisibility = smoothstep(-2.5, 4.0, sunElevationDeg);

  // Key directional light tracks the sun while above horizon, then blends smoothly to an elevated cool moon.
  const moonDir = normalize3(0.45, 0.72, -0.52);
  const dayBlend = smoothstep(-5, 6, sunElevationDeg);
  const lightDir = normalize3(
    lerp(moonDir[0], sunDir[0], dayBlend),
    lerp(moonDir[1], Math.max(0.16, sunDir[1]), dayBlend),
    lerp(moonDir[2], sunDir[2], dayBlend),
  );

  // Convert lightDir to MapLibre spherical coordinates [r, azimuthalDeg, polarDeg]
  const azimRad = Math.atan2(lightDir[0], -lightDir[2]);
  const azimDeg = ((azimRad * 180) / Math.PI + 360) % 360;
  const polarDeg = Math.max(15, Math.min(78, 90 - (Math.asin(Math.max(0.1, lightDir[1])) * 180) / Math.PI));

  const skyZenithHex = rgbToHex(skyZenith);
  const skyHorizonHex = rgbToHex(skyHorizon);
  const fogColorHex = rgbToHex(fogColor);
  const sunColorHex = rgbToHex(sunColor);

  return {
    minutes,
    phase: getTimePhase(minutes),
    sunDir,
    lightDir,
    sunElevationDeg,
    sunVisibility,
    skyZenith,
    skyHorizon,
    fogColor,
    sunColor,
    hemiSky,
    hemiGround,
    fillColor,
    inkColor,
    bgColorHex: rgbToHex(bgColor),
    roadColorHex: rgbToHex(roadColor),
    sidewalkColorHex: rgbToHex(sidewalkColor),
    skyZenithHex,
    skyHorizonHex,
    fogColorHex,
    sunIntensity: lerp(a.sunIntensity, b.sunIntensity, t),
    hemiIntensity: lerp(a.hemiIntensity, b.hemiIntensity, t),
    fillIntensity: lerp(a.fillIntensity, b.fillIntensity, t),
    windowGlow: lerp(a.windowGlow, b.windowGlow, t),
    fogDensity: lerp(a.fogDensity, b.fogDensity, t),
    exposure: lerp(a.exposure, b.exposure, t),
    mapSky: {
      "sky-color": skyZenithHex,
      "horizon-color": skyHorizonHex,
      "fog-color": fogColorHex,
      "sky-horizon-blend": 0.62,
      "horizon-fog-blend": 0.92,
      "fog-ground-blend": 0.92,
    },
    mapLight: {
      color: sunColorHex,
      intensity: Math.max(0.28, Math.min(0.62, lerp(0.32, 0.56, dayBlend))),
      position: [1.4, Math.round(azimDeg), Math.round(polarDeg)],
    },
  };
}
