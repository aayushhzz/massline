// App shell: MapLibre map, plot drawing and drag, road picking, envelope and OSM context in one scene.
import { Map as MaplibreMap, config as maplibreConfig, type MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// Vite emits the worker file into dist and gives its hashed URL. Without this, MapLibre looks for the
// worker next to its own module URL, which does not exist in the production build.
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
maplibreConfig.WORKER_URL = maplibreWorkerUrl;
import type { FeatureCollection, Feature, Polygon, LineString, Point } from "geojson";
import { RULES } from "./rules/table";
import { type EnvelopeResult, type BuildingType, type RuleId, sideSetbackAt } from "./envelope/envelope";
import { setSourceData, type SourceLike } from "./map/source";
import { buildCityScene, buildDesignScene, buildTrafficFC, mergeCityScenes, type CitySceneFCs, type TrafficAgent } from "./map/city3d";
import { createStylized3DLayer, type LookMode } from "./map/stylized3d";
import { applyBasemapTime, BANGKOK_OFFLINE_BOUNDS, createBangkokMapStyle } from "./map/bangkokBasemap";
import {
  CINEMATIC_PRESETS,
  DEFAULT_SIM_MINUTES,
  currentLocalMinutes,
  formatClock12,
  formatClock24,
  normalizeMinutes,
  sampleTimeState,
  type TimeOfDayState,
  type TimePresetId,
} from "./map/timeOfDay";
import { generateDesigns, type Design } from "./designs/designs";

const RULE_IDS: RuleId[] = ["FAR", "HEIGHT_CAP", "ROAD_SETBACK", "SKY_PLANE", "SIDE_REAR_SETBACK"];
const RULE_LABEL: Record<RuleId, string> = {
  FAR: "Floor area ratio (FAR)",
  HEIGHT_CAP: "Height cap",
  ROAD_SETBACK: "Road setback (by width)",
  SKY_PLANE: "Sky plane (road side)",
  SIDE_REAR_SETBACK: "Side and rear setback",
};
import { lonLatToUtm47N, utm47NToLonLat } from "./geometry/projection";
import { initModel, addVertex, moveVertex, translatePlot, scalePlot, toggleRoad, setRoadWidth, roadsFor, setMode, DEFAULT_ROAD_WIDTH_M, ROAD_WIDTH_RANGE_M, type LL, type Model } from "./state/model";
import { bboxAround, clipToBox, loadFallbackSite, tileBox, tileGrid, tileKey, tileOf, toGeoJSON, type BBox, type Building, type GreenArea, type Road, type SiteData, type TileId } from "./site/overpass";
import { nearestRoad } from "./site/match";

const CENTER: LL = { lon: 100.561, lat: 13.738 }; // central Bangkok, near Sukhumvit (Watthana, Zone ย.9)
const EXAMPLE_PLOT_M = { w: 36, h: 28 }; // ASSUMED example, not a real plot

let model: Model = initModel();
let envResult: EnvelopeResult | null = null;
let designs: Design[] = [];
let buildingType: BuildingType = "condo";
const disabledRules = new Set<RuleId>();
let showDesign: "envelope" | "A" | "B" = "A";
let recomputeMs = 0;
// Site context is loaded per tile on a fixed grid around CENTER. Only tiles near the view stay loaded.
const TILE_GRID = tileGrid(CENTER);
const TILE_CAP = 36; // most tiles kept at once, nearest the view first
let wantedTiles: TileId[] = [];
let wantedKeys = new Set<string>();
// Offline fallback: shown in tiles around the initial center (LRU memory cache).
let bakedSite: SiteData | null = null;
const TILE_MEMORY_CAP = 96;
const bakedTiles = new Map<string, SiteData>();
// Per-tile scene LRU cache. An entry is reused while its tile data and plot inputs are unchanged.
const tileScenes = new Map<string, { data: SiteData; inputs: string; scene: CitySceneFCs }>();
// Vector-tile scene LRU cache so panning back over visited Bangkok cells avoids rebuilding CitySceneFCs.
const VECTOR_SCENE_CACHE_CAP = 24;
const vectorSceneCache = new Map<string, { site: SiteData; box: BBox; scene: CitySceneFCs }>();
let siteStatus = "Offline fallback ready";
let dragIndex: number | null = null;
let draggingPlot = false;
let plotDragLastUtm: { x: number; y: number } | null = null;
let suppressClick = false;
let prefillSource: Record<number, string> = {};
let mapReady = false;
let guideDismissed = false;
let guideManualOpen = false;

const $ = (id: string) => document.getElementById(id)!;
const fmt = (n: number, d = 0) => n.toLocaleString("en", { maximumFractionDigits: d, minimumFractionDigits: d });

const IS_TEST = typeof navigator !== "undefined" && Boolean(navigator.webdriver);
const AERIAL_VIEW = { zoom: 15.2, pitch: 48, bearing: -38 };
const PLOT_VIEW = { zoom: 17.0, pitch: 58, bearing: -22 };

type CameraViewId = "front" | "back" | "left" | "right" | "top" | "aerial";
const CAMERA_VIEWS: Record<CameraViewId, { zoom: number; pitch: number; bearing: number }> = {
  front: { zoom: 18.0, pitch: 74, bearing: 0 },
  back: { zoom: 18.0, pitch: 74, bearing: 180 },
  left: { zoom: 18.0, pitch: 74, bearing: -90 },
  right: { zoom: 18.0, pitch: 74, bearing: 90 },
  top: { zoom: 17.8, pitch: 0, bearing: 0 },
  aerial: { zoom: 15.6, pitch: 52, bearing: -35 },
};

let activeCamView: CameraViewId | "tour" | null = "aerial";
let tourTimers: number[] = [];
let tourRaf: number | null = null;
let cameraMoving = false;
let motionSettleTimer: number | null = null;
let pendingSourceRefresh = false;
let trafficAgents: TrafficAgent[] = [];
let trafficStarted = false;

function isMotionActive(): boolean {
  return cameraMoving || tourRaf !== null || (mapReady && map.isMoving());
}

// Single shared simulated city time (minutes in [0, 1440)) driving clock, sky, sun, fog, reflections, and windows.
const SPEED_STEPS = [1, 5, 20, 60] as const;
const BASE_SIM_MIN_PER_SEC = 0.85; // 1x glides smoothly (~1 sim minute every ~1.2s)
let simMinutes = DEFAULT_SIM_MINUTES;
let simPlaying = !IS_TEST;
let simSpeedIdx = 0;
let clockUse12h = false;
let isScrubbingTime = false;
let timeLoopStarted = false;
let lastMapPaintUpdateMs = -Infinity;
let lastBasemapPalette: string | null = null;
let lastSkyUpdateMs = -Infinity;
let lastRoadColorHex = "";
let lastSidewalkColorHex = "";
let lastSkyKey = "";
let lastAppliedTimeMs = -Infinity;

// Cached #city-clock DOM refs & dirty state so updateClockUI never queries or mutates the DOM unnecessarily.
let clockDom: {
  card: HTMLElement | null;
  digits: HTMLElement | null;
  period: HTMLElement | null;
  phase: HTMLElement | null;
  icon: HTMLElement | null;
  liveText: HTMLElement | null;
  slider: HTMLInputElement | null;
  playBtn: HTMLElement | null;
  speedBtn: HTMLElement | null;
  presetBtns: HTMLButtonElement[];
} | null = null;
let lastClockDigits = "";
let lastClockPeriod = "";
let lastClockPhase = "";
let lastClockIcon = "";
let lastClockPaused: boolean | null = null;
let lastClockNight: boolean | null = null;
let lastClockSpeedIdx = -1;
let lastClockSliderMin = -1;
let lastClockPreset: TimePresetId | null | undefined = undefined;

function getClockDom() {
  if (!clockDom) {
    clockDom = {
      card: document.getElementById("city-clock"),
      digits: document.getElementById("clock-digits"),
      period: document.getElementById("clock-period"),
      phase: document.getElementById("clock-phase"),
      icon: document.getElementById("clock-icon"),
      liveText: document.getElementById("clock-live-text"),
      slider: document.getElementById("time-slider") as HTMLInputElement | null,
      playBtn: document.getElementById("time-play"),
      speedBtn: document.getElementById("time-speed"),
      presetBtns: Array.from(document.querySelectorAll<HTMLButtonElement>("#city-clock button[data-preset]")),
    };
  }
  return clockDom;
}

const PHASE_ICON: Record<TimeOfDayState["phase"]["icon"], string> = {
  sunrise: "🌅",
  sun: "☀️",
  sunset: "🌇",
  moon: "🌙",
};

function parseInitialTimeParam(): number {
  const param = new URLSearchParams(location.search).get("time");
  if (!param) return DEFAULT_SIM_MINUTES;
  const preset = CINEMATIC_PRESETS.find((p) => p.id === param.toLowerCase());
  if (preset) return preset.minutes;
  const match = /^(\d{1,2}):(\d{2})$/.exec(param.trim());
  if (match) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (Number.isFinite(h) && Number.isFinite(m) && h >= 0 && h < 24 && m >= 0 && m < 60) {
      return h * 60 + m;
    }
  }
  return DEFAULT_SIM_MINUTES;
}

function updateClockUI(state: TimeOfDayState) {
  const d = getClockDom();

  let digits: string;
  let period: string;
  if (clockUse12h) {
    const f = formatClock12(state.minutes);
    digits = f.time;
    period = f.period;
  } else {
    digits = formatClock24(state.minutes);
    period = "";
  }
  if (digits !== lastClockDigits) {
    lastClockDigits = digits;
    if (d.digits) d.digits.textContent = digits;
  }
  if (period !== lastClockPeriod) {
    lastClockPeriod = period;
    if (d.period) d.period.textContent = period;
  }
  const phaseStr = `${state.phase.label} · Simulated`;
  if (phaseStr !== lastClockPhase) {
    lastClockPhase = phaseStr;
    if (d.phase) d.phase.textContent = phaseStr;
  }
  const iconStr = PHASE_ICON[state.phase.icon];
  if (iconStr !== lastClockIcon) {
    lastClockIcon = iconStr;
    if (d.icon) d.icon.textContent = iconStr;
  }
  const paused = !simPlaying;
  if (paused !== lastClockPaused) {
    lastClockPaused = paused;
    if (d.card) d.card.classList.toggle("paused", paused);
    if (d.liveText) d.liveText.textContent = simPlaying ? "LIVE" : "PAUSED";
    if (d.playBtn) d.playBtn.textContent = simPlaying ? "Pause" : "Play";
  }
  const night = !state.phase.isDay;
  if (night !== lastClockNight) {
    lastClockNight = night;
    if (d.card) d.card.classList.toggle("night", night);
  }
  if (simSpeedIdx !== lastClockSpeedIdx) {
    lastClockSpeedIdx = simSpeedIdx;
    if (d.speedBtn) d.speedBtn.textContent = `${SPEED_STEPS[simSpeedIdx]}×`;
  }
  const sliderMin = Math.floor(state.minutes);
  if (d.slider && !isScrubbingTime && sliderMin !== lastClockSliderMin) {
    lastClockSliderMin = sliderMin;
    d.slider.value = String(sliderMin);
  }

  // Highlight nearest preset if within 22 minutes
  let activePreset: TimePresetId | null = null;
  for (const p of CINEMATIC_PRESETS) {
    const diff = Math.min(Math.abs(state.minutes - p.minutes), 1440 - Math.abs(state.minutes - p.minutes));
    if (diff <= 22) {
      activePreset = p.id;
      break;
    }
  }
  if (activePreset !== lastClockPreset) {
    lastClockPreset = activePreset;
    for (const btn of d.presetBtns) {
      btn.classList.toggle("on", btn.dataset.preset === activePreset);
    }
  }
}

// Map the continuous sim state onto the basemap's Day / Dusk / Night palettes (same buckets as the 3D layer).
function basemapTimeOf(s: { phase: { id: string } }): "day" | "dusk" | "night" {
  const id = s.phase.id;
  if (id === "night" || id === "blue-hour") return "night";
  if (id === "golden" || id === "sunset" || id === "dawn") return "dusk";
  return "day";
}

function applySimTime(nextMinutes: number, forceMapPaint = false) {
  simMinutes = normalizeMinutes(nextMinutes);
  const moving = isMotionActive();
  // During active camera motion / animations (Aerial, flyTo, pan, zoom, Tour), defer passive time-of-day
  // uniform & MapLibre paint updates until settled so every animation frame stays locked at 120+ FPS.
  if (!forceMapPaint && moving) return;
  const now = performance.now();
  const shouldUpdate3D = forceMapPaint || now - lastAppliedTimeMs >= 50;
  if (!shouldUpdate3D) return;
  lastAppliedTimeMs = now;

  const state = stylized3D.setTimeMinutes(simMinutes, forceMapPaint || !moving);
  updateClockUI(state);
  if (!mapReady) return;

  if (forceMapPaint || now - lastMapPaintUpdateMs >= 160) {
    lastMapPaintUpdateMs = now;
    const palette = basemapTimeOf(state);
    // The basemap restyle re-evaluates paint for every building tile, so run it only when the palette changes.
    if (forceMapPaint || palette !== lastBasemapPalette) {
      lastBasemapPalette = palette;
      applyBasemapTime(map, palette);
    }
    if (forceMapPaint || state.roadColorHex !== lastRoadColorHex) {
      lastRoadColorHex = state.roadColorHex;
      map.setPaintProperty("site-roads", "line-color", state.roadColorHex);
    }
    if (forceMapPaint || state.sidewalkColorHex !== lastSidewalkColorHex) {
      lastSidewalkColorHex = state.sidewalkColorHex;
      map.setPaintProperty("site-roads-casing", "line-color", state.sidewalkColorHex);
    }
    // Sky and light change slowly; updating them once a second (and only when changed) is visually identical and cheaper.
    if (forceMapPaint || now - lastSkyUpdateMs >= 1000) {
      lastSkyUpdateMs = now;
      const skyKey = `${state.mapSky["sky-color"]}|${state.mapSky["horizon-color"]}|${state.mapLight.color}|${state.mapLight.intensity.toFixed(2)}`;
      if (forceMapPaint || skyKey !== lastSkyKey) {
        lastSkyKey = skyKey;
        map.setSky(state.mapSky);
        map.setLight({ anchor: "map", ...state.mapLight });
      }
    }
  }
}

function startTimeLoop() {
  if (timeLoopStarted || IS_TEST) return;
  timeLoopStarted = true;
  let lastTs = performance.now();
  function tick(now: number) {
    const dtSec = Math.min(0.25, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    if (simPlaying && dtSec > 0) {
      applySimTime(simMinutes + dtSec * BASE_SIM_MIN_PER_SEC * SPEED_STEPS[simSpeedIdx], false);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

const map = new MaplibreMap({
  container: "map",
  style: createBangkokMapStyle(IS_TEST),
  center: [CENTER.lon, CENTER.lat],
  zoom: IS_TEST ? 16.5 : AERIAL_VIEW.zoom,
  minZoom: 14.0,
  maxBounds: BANGKOK_OFFLINE_BOUNDS,
  pitch: IS_TEST ? 55 : AERIAL_VIEW.pitch,
  bearing: IS_TEST ? -20 : AERIAL_VIEW.bearing,
  maxPitch: 80,
  maxTileCacheSize: 128,
  fadeDuration: 0,
  refreshExpiredTiles: false,
  canvasContextAttributes: { antialias: true, powerPreference: "high-performance" },
});
const stylized3D = createStylized3DLayer("stylized-3d", CENTER, { transparentGround: !IS_TEST });

// Fine street-detail MapLibre fill-extrusion layers (trees, props, cars, crosswalks):
// hidden while the camera is actively moving/animating so MapLibre never re-tiles or extrudes
// thousands of tiny street props mid-flight, then restored cleanly once the camera settles.
const MOTION_DETAIL_LAYERS = ["site-trees", "site-props", "site-vehicles", "site-crosswalks", "plot-trees"] as const;
let detailLayersVisible = true;
function setDetailLayersVisible(visible: boolean) {
  if (!mapReady || detailLayersVisible === visible) return;
  detailLayersVisible = visible;
  const v = visible ? "visible" : "none";
  for (const id of MOTION_DETAIL_LAYERS) {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", v);
  }
}

function plotCenter(): LL {
  const ring = model.valid?.ring;
  if (!ring || ring.length === 0) return CENTER;
  let lon = 0, lat = 0;
  for (const p of ring) { lon += p.lon; lat += p.lat; }
  return { lon: lon / ring.length, lat: lat / ring.length };
}

function updateCamBar(view: CameraViewId | "tour" | null) {
  activeCamView = view;
  document.querySelectorAll<HTMLButtonElement>("#cam-bar button[data-cam]").forEach((btn) => {
    btn.classList.toggle("on", activeCamView !== null && btn.dataset.cam === activeCamView);
  });
}

function cancelTour() {
  for (const id of tourTimers) window.clearTimeout(id);
  tourTimers = [];
  if (tourRaf !== null) {
    cancelAnimationFrame(tourRaf);
    tourRaf = null;
    if (!cameraMoving) {
      stylized3D.setMoving(false);
      setDetailLayersVisible(true);
    }
  }
  if (activeCamView === "tour") {
    updateCamBar(null);
  }
}

function setCameraView(view: CameraViewId, duration = 1200, target: LL = plotCenter()) {
  cancelTour();
  updateCamBar(view);
  const spec = CAMERA_VIEWS[view];
  if (IS_TEST) {
    map.jumpTo({ center: [target.lon, target.lat], ...spec });
    return;
  }
  map.flyTo({ center: [target.lon, target.lat], ...spec, duration, curve: 1.25, essential: true });
}

// Smooth slow 360-degree circular orbit around the whole building (16 deg/s ≈ 22.5 s per circle).
function playBuildingTour(target: LL = plotCenter()) {
  if (activeCamView === "tour" && tourRaf !== null) {
    cancelTour();
    updateCamBar("front");
    return;
  }
  cancelTour();
  updateCamBar("tour");
  if (IS_TEST) return;

  const startBearing = map.getBearing();
  map.flyTo({
    center: [target.lon, target.lat],
    zoom: 17.8,
    pitch: 68,
    bearing: startBearing,
    duration: 900,
    curve: 1.2,
    essential: true,
  });

  const tid = window.setTimeout(() => {
    // Ensure the full 360° city around the plot is built and resident in GPU memory once before orbiting,
    // then keep motion mode active so moveend/sourcedata/shadow rebuilds never run mid-orbit.
    ensureTiles();
    stylized3D.setMoving(true);
    setDetailLayersVisible(false);
    const orbitStart = performance.now();
    const baseBearing = map.getBearing();
    const degPerSec = 16;
    function step(now: number) {
      if (activeCamView !== "tour") {
        tourRaf = null;
        return;
      }
      const elapsedSec = (now - orbitStart) / 1000;
      map.setBearing(baseBearing + elapsedSec * degPerSec);
      tourRaf = requestAnimationFrame(step);
    }
    tourRaf = requestAnimationFrame(step);
  }, 950);
  tourTimers.push(tid);
}

// Cinematic aerial city overview -> smooth animated zoom onto the plot and building.
function playAerialFlyIn(target: LL = plotCenter()) {
  cancelTour();
  if (IS_TEST) {
    map.jumpTo({ center: [target.lon, target.lat], zoom: 16.5, pitch: 55, bearing: -20 });
    return;
  }
  updateCamBar("aerial");
  map.stop();
  map.jumpTo({ center: [target.lon, target.lat], ...AERIAL_VIEW });
  const tid = window.setTimeout(() => {
    map.flyTo({
      center: [target.lon, target.lat],
      ...PLOT_VIEW,
      duration: 2400,
      curve: 1.35,
      essential: true,
    });
  }, 350);
  tourTimers.push(tid);
}

// Live animated 3D city traffic loop (throttled ~16fps for smooth motion + low CPU).
const TRAFFIC_MIN_ZOOM = 16; // shortcut: below this, vehicles are sub-pixel; revisit if the zoom range changes
const TRAFFIC_INTERVAL_MS = 250; // shortcut: 4 Hz looks smooth enough for slow vehicles; raise for smoother motion

function startTrafficLoop() {
  if (trafficStarted || IS_TEST) return;
  trafficStarted = true;
  const t0 = performance.now();
  let lastUpdate = 0;
  function tick(now: number) {
    // Pause vehicle GeoJSON updates while the camera is moving or animating so 120+ FPS motion never drops frames;
    // vehicles resume smoothly once the camera settles.
    if (mapReady && !isMotionActive() && trafficAgents.length > 0 && map.getZoom() >= TRAFFIC_MIN_ZOOM && now - lastUpdate >= TRAFFIC_INTERVAL_MS) {
      lastUpdate = now;
      setData("site-vehicles", buildTrafficFC(trafficAgents, (now - t0) / 1000));
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

const empty = (): FeatureCollection => ({ type: "FeatureCollection", features: [] });

function setData(id: string, fc: FeatureCollection) {
  if (!mapReady) return;
  setSourceData({ getSource: (x) => map.getSource(x) as unknown as SourceLike | undefined }, id, fc); // skips a missing source
}

// ---------- geometry for display (lon/lat) ----------
function ringToLL(ring: { x: number; y: number }[]): LL[] {
  return ring.map((p) => {
    const ll = utm47NToLonLat(p);
    return { lon: ll.lon, lat: ll.lat };
  });
}
const polyCoords = (ring: LL[]) => [...ring, ring[0]].map((p) => [p.lon, p.lat]);
const midpoint = (a: LL, b: LL): LL => ({ lon: (a.lon + b.lon) / 2, lat: (a.lat + b.lat) / 2 });

function envelopeFC(e: EnvelopeResult): FeatureCollection {
  const features: Feature<Polygon>[] = [];
  for (const f of e.floors) {
    for (const p of f.footprint) {
      features.push({
        type: "Feature",
        properties: { base: f.zBottomM, top: f.zTopM },
        geometry: {
          type: "Polygon",
          coordinates: [p.outer, ...p.holes].map((r) => [...ringToLL(r), ringToLL(r)[0]].map((q) => [q.lon, q.lat])),
        },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

// Render the polygon 3D city surroundings (OSM when available, procedural city fallback otherwise),
// following the same active Bangkok Zone ย.9 rules as the subject building.
// Inputs that determine the surrounding city. Rebuilding is skipped while these are unchanged.
let cityKey = "";
let cityBuildingsKey = "";
function plotInputKey(): string {
  const ring = model.valid?.ring;
  const plot = ring ? ring.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(";") : "none";
  return [plot, buildingType, [...disabledRules].sort().join(",")].join("|");
}
function tilesKey(tiles: { key: string; data: SiteData }[]): string {
  return tiles.map(({ key, data }) => `${key}#${siteObjectId(data)}`).join(";");
}
function viewFocusCenter(): LL {
  if (mapReady) {
    const c = map.getCenter();
    return { lon: c.lng, lat: c.lat };
  }
  return plotCenter();
}
function cityInputKey(): string {
  const c = viewFocusCenter();
  const zBucket = mapReady && map.getZoom() >= VECTOR_DETAIL_ZOOM ? `${Math.round(c.lon / 0.001)},${Math.round(c.lat / 0.001)}` : "far";
  return `${tilesKey(renderedTiles())}|${plotInputKey()}|${zBucket}`;
}
const siteIds = new WeakMap<object, number>();
let nextSiteId = 1;
function siteObjectId(d: SiteData | null): string {
  if (!d) return "none";
  let id = siteIds.get(d);
  if (id === undefined) { id = nextSiteId++; siteIds.set(d, id); }
  return String(id);
}

const VECTOR_DETAIL_ZOOM = 13.0;
const RENDER_RADIUS_M = 2500;
const VECTOR_BUILDING_CAP = 5000;
const VECTOR_ROAD_CAP = 900;
const VECTOR_GREEN_CAP = 200;
let lastVectorCounts = { buildings: 0, roads: 0 };

const ROAD_CLASS_MAP: Record<string, string> = {
  motorway: "motorway",
  trunk: "trunk",
  primary: "primary",
  secondary: "secondary",
  tertiary: "tertiary",
  minor: "residential",
  service: "service",
};

// Extract decoded offline vector-tile buildings, roads, and parks within a 600 m radius of the camera
// so the city renders in the stylized-3D + city3D look with zero network API calls.
function queryOpenFreeMapSite(center: LL, existingBuildingKeys: Set<string>, excludeRoadBoxes: BBox[]): { site: SiteData; box: BBox } | null {
  if (IS_TEST || !mapReady || map.getZoom() < VECTOR_DETAIL_ZOOM || !map.getSource("openfreemap")) return null;
  const b = map.getBounds();
  const maxBox = bboxAround([center], RENDER_RADIUS_M);
  const box: BBox = {
    south: Math.max(b.getSouth(), maxBox.south),
    north: Math.min(b.getNorth(), maxBox.north),
    west: Math.max(b.getWest(), maxBox.west),
    east: Math.min(b.getEast(), maxBox.east),
  };
  const mPerDegLat = 111_320;
  const mPerDegLon = 111_320 * Math.cos((center.lat * Math.PI) / 180);
  const radiusSqM = RENDER_RADIUS_M * RENDER_RADIUS_M;
  const distSqM = (lon: number, lat: number) => {
    const dx = (lon - center.lon) * mPerDegLon;
    const dy = (lat - center.lat) * mPerDegLat;
    return dx * dx + dy * dy;
  };
  const inBox = (lon: number, lat: number, bb: BBox) => lat >= bb.south && lat <= bb.north && lon >= bb.west && lon <= bb.east;
  const inRadius = (lon: number, lat: number) => distSqM(lon, lat) <= radiusSqM;
  const inExcludedRoad = (lon: number, lat: number) => excludeRoadBoxes.some((eb) => inBox(lon, lat, eb));

  const rawBuildings: { d2: number; b: Building }[] = [];
  const seenBuildings = new Set<string>(existingBuildingKeys);
  const pushBuilding = (ring: number[][], props: Record<string, unknown>) => {
    if (ring.length < 3) return;
    const [lon0, lat0] = ring[0];
    if (!inBox(lon0, lat0, box) || !inRadius(lon0, lat0)) return;
    const rawH = Number(props.render_height ?? 10);
    if (!Number.isFinite(rawH)) return;
    // Deduplicate at ~11 m grid resolution so vector-tile buildings seamlessly fill any gaps
    // in offline fallback tiles without double-rendering the same building.
    const key = `${Math.round(lon0 * 10000)},${Math.round(lat0 * 10000)}`;
    if (seenBuildings.has(key)) return;
    seenBuildings.add(key);
    const minH = Number(props.render_min_height ?? 0);
    rawBuildings.push({
      d2: distSqM(lon0, lat0),
      b: {
        kind: "building",
        coords: ring.map(([lon, lat]) => ({ lon, lat })),
        heightM: Math.min(RULES.HEIGHT_CAP_M, Math.max(3, rawH)),
        minHeightM: Number.isFinite(minH) && minH > 0 ? minH : 0,
        heightSource: "tag",
        colour: typeof props.colour === "string" ? props.colour : null,
      },
    });
  };
  for (const f of map.querySourceFeatures("openfreemap", { sourceLayer: "building" })) {
    const props = (f.properties ?? {}) as Record<string, unknown>;
    if (props.hide_3d === true) continue;
    if (f.geometry.type === "Polygon") pushBuilding(f.geometry.coordinates[0] as number[][], props);
    else if (f.geometry.type === "MultiPolygon") {
      for (const poly of f.geometry.coordinates as number[][][][]) pushBuilding(poly[0], props);
    }
  }
  rawBuildings.sort((a, b2) => a.d2 - b2.d2);
  const buildings = rawBuildings.slice(0, VECTOR_BUILDING_CAP).map((x) => x.b);

  const rawRoads: { d2: number; r: Road }[] = [];
  const seenRoads = new Set<string>();
  const pushRoad = (line: number[][], props: Record<string, unknown>) => {
    if (line.length < 2) return;
    const highway = ROAD_CLASS_MAP[String(props.class ?? "")];
    if (!highway) return;
    const mid = line[Math.floor(line.length / 2)];
    if (!inBox(mid[0], mid[1], box) || !inRadius(mid[0], mid[1]) || inExcludedRoad(mid[0], mid[1])) return;
    const key = `${line[0][0].toFixed(5)},${line[0][1].toFixed(5)}->${line[line.length - 1][0].toFixed(5)},${line[line.length - 1][1].toFixed(5)}`;
    if (seenRoads.has(key)) return;
    seenRoads.add(key);
    rawRoads.push({
      d2: distSqM(mid[0], mid[1]),
      r: {
        kind: "road",
        coords: line.map(([lon, lat]) => ({ lon, lat })),
        name: null,
        widthM: null,
        widthSource: "unknown",
        highway,
      },
    });
  };
  for (const f of map.querySourceFeatures("openfreemap", { sourceLayer: "transportation" })) {
    const props = (f.properties ?? {}) as Record<string, unknown>;
    if (f.geometry.type === "LineString") pushRoad(f.geometry.coordinates as number[][], props);
    else if (f.geometry.type === "MultiLineString") {
      for (const line of f.geometry.coordinates as number[][][]) pushRoad(line, props);
    }
  }
  rawRoads.sort((a, b2) => a.d2 - b2.d2);
  const roads = rawRoads.slice(0, VECTOR_ROAD_CAP).map((x) => x.r);

  const greens: GreenArea[] = [];
  const seenGreens = new Set<string>();
  const pushGreen = (ring: number[][]) => {
    if (greens.length >= VECTOR_GREEN_CAP || ring.length < 3) return;
    const [lon0, lat0] = ring[0];
    if (!inBox(lon0, lat0, box) || !inRadius(lon0, lat0) || inExcludedRoad(lon0, lat0)) return;
    const key = `${lon0.toFixed(5)},${lat0.toFixed(5)}`;
    if (seenGreens.has(key)) return;
    seenGreens.add(key);
    greens.push({ kind: "green", coords: ring.map(([lon, lat]) => ({ lon, lat })), name: null });
  };
  for (const layerName of ["park", "landcover"] as const) {
    for (const f of map.querySourceFeatures("openfreemap", { sourceLayer: layerName })) {
      const props = (f.properties ?? {}) as Record<string, unknown>;
      if (layerName === "landcover" && !["grass", "wood", "park"].includes(String(props.class ?? ""))) continue;
      if (f.geometry.type === "Polygon") pushGreen(f.geometry.coordinates[0] as number[][]);
      else if (f.geometry.type === "MultiPolygon") {
        for (const poly of f.geometry.coordinates as number[][][][]) pushGreen(poly[0]);
      }
      if (greens.length >= VECTOR_GREEN_CAP) break;
    }
  }

  return buildings.length > 0 || roads.length > 0 ? { site: { buildings, roads, greens }, box } : null;
}

function lruSet<K, V>(cache: Map<K, V>, key: K, val: V, cap: number) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, val);
  if (cache.size > cap) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

function renderCityContext() {
  // Defer the expensive city rebuild while dragging; endPlotOrVertexDrag rebuilds once on release.
  if (dragIndex !== null || draggingPlot) return;
  const key = cityInputKey();
  if (key === cityKey) return;
  cityKey = key;
  const plotRing = model.valid?.ring ?? null;
  const inputs = plotInputKey();
  const tiles = renderedTiles();
  const parts: CitySceneFCs[] = [];
  const activeRoadBoxes: BBox[] = [];
  const existingBuildingKeys = new Set<string>();
  for (const { tile, key: tileId, data } of tiles) {
    if (data.roads.length > 0) activeRoadBoxes.push(tileBox(TILE_GRID, tile));
    for (const b of data.buildings) {
      if (b.coords.length >= 3) {
        existingBuildingKeys.add(`${Math.round(b.coords[0].lon * 10000)},${Math.round(b.coords[0].lat * 10000)}`);
      }
    }
    let hit = tileScenes.get(tileId);
    if (!hit || hit.data !== data || hit.inputs !== inputs) {
      hit = { data, inputs, scene: buildCityScene({ site: data, plotRing, center: CENTER, buildingType, disabledRules, preserveRealContext: true }) };
    }
    lruSet(tileScenes, tileId, hit, TILE_MEMORY_CAP);
    parts.push(hit.scene);
  }

  const focus = viewFocusCenter();
  const vecCellKey = mapReady && map.getZoom() >= VECTOR_DETAIL_ZOOM
    ? `${Math.round(focus.lon / 0.001)},${Math.round(focus.lat / 0.001)}|${inputs}|${existingBuildingKeys.size}`
    : "";
  let vecEntry = vecCellKey ? vectorSceneCache.get(vecCellKey) : undefined;
  let vec: { site: SiteData; box: BBox } | null = null;
  if (vecEntry) {
    lruSet(vectorSceneCache, vecCellKey, vecEntry, VECTOR_SCENE_CACHE_CAP);
    vec = { site: vecEntry.site, box: vecEntry.box };
    parts.push(vecEntry.scene);
  } else if (vecCellKey) {
    vec = queryOpenFreeMapSite(focus, existingBuildingKeys, activeRoadBoxes);
    if (vec) {
      const vecScene = buildCityScene({ site: vec.site, plotRing, center: focus, buildingType, disabledRules, preserveRealContext: true });
      lruSet(vectorSceneCache, vecCellKey, { site: vec.site, box: vec.box, scene: vecScene }, VECTOR_SCENE_CACHE_CAP);
      parts.push(vecScene);
    }
  }

  const emptyRealSite: SiteData = { buildings: [], roads: [] };
  const scene = parts.length
    ? mergeCityScenes(parts)
    : buildCityScene({ site: IS_TEST ? null : emptyRealSite, plotRing, center: CENTER, buildingType, disabledRules, preserveRealContext: !IS_TEST });

  if (mapReady) {
    // All visible buildings (core + horizon) are rendered once in the Three.js stylized-3d PBR layer;
    // bkk-buildings stays hidden so flat MapLibre boxes never poke through or double-render.
    const hasSrc = Boolean(map.getSource("openfreemap"));
    lastVectorCounts = {
      buildings: vec ? vec.site.buildings.length : hasSrc ? map.querySourceFeatures("openfreemap", { sourceLayer: "building" }).length : 0,
      roads: vec ? vec.site.roads.length : hasSrc ? map.querySourceFeatures("openfreemap", { sourceLayer: "transportation" }).length : 0,
    };
    updateSiteStatus();
  }

  trafficAgents = scene.traffic;
  setData("site-grass", scene.grass);
  setData("site-roads", scene.roads);
  setData("site-crosswalks", scene.crosswalks);
  // site-buildings is rendered exclusively by the Three.js stylized-3d layer (avoid duplicate MapLibre GeoJSON upload).
  setData("site-trees", scene.trees);
  setData("site-props", scene.props);
  setData("site-vehicles", scene.vehicles);
  // Re-extruding ~1,600 buildings is the costliest step. Its only plot dependence is the focus point
  // (for edge lines), so rebuild it only when the building set or a 50 m focus cell changes.
  // Passing buildingsKey lets stylized3D reuse cached GPU BufferGeometries in memory on pan-back.
  const buildingsKey = [tilesKey(tiles), buildingType, [...disabledRules].sort().join(","), scene.buildings.features.length, Math.round(focus.lon / 0.0005), Math.round(focus.lat / 0.0005)].join("|");
  if (buildingsKey !== cityBuildingsKey) {
    cityBuildingsKey = buildingsKey;
    stylized3D.setCityBuildings(scene.buildings, focus, buildingsKey);
  }
  stylized3D.setCityExtras({ elevatedRails: scene.elevatedRails });
}

function syncVisualGuide() {
  const el = document.getElementById("visual-guide");
  if (!el) return;
  const shouldShow = guideManualOpen || (!IS_TEST && !guideDismissed && !model.valid);
  el.classList.toggle("hidden", !shouldShow);
}

function centerHandleFC(ring: LL[] | undefined): FeatureCollection<Point> {
  if (!ring || ring.length < 3) return empty() as FeatureCollection<Point>;
  let lon = 0, lat = 0;
  for (const p of ring) { lon += p.lon; lat += p.lat; }
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lon / ring.length, lat / ring.length] } }],
  };
}

function pointsFC(draft: LL[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: draft.map((p, i) => ({ type: "Feature", properties: { i }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })),
  };
}

function edgeMidsFC(ring: LL[] | undefined, roads: Model["roads"]): FeatureCollection<Point> {
  if (!ring) return empty() as FeatureCollection<Point>;
  return {
    type: "FeatureCollection",
    features: ring.map((a, i) => {
      const m = midpoint(a, ring[(i + 1) % ring.length]);
      return { type: "Feature", properties: { i, road: roads[i] !== undefined }, geometry: { type: "Point", coordinates: [m.lon, m.lat] } };
    }),
  };
}

function roadLinesFC(ring: LL[], roads: Model["roads"]): FeatureCollection<LineString> {
  return {
    type: "FeatureCollection",
    features: Object.keys(roads).map(Number).filter((i) => i < ring.length).map((i) => ({
      type: "Feature",
      properties: { i },
      geometry: { type: "LineString", coordinates: [[ring[i].lon, ring[i].lat], [ring[(i + 1) % ring.length].lon, ring[(i + 1) % ring.length].lat]] },
    })),
  };
}

// ---------- site loading: tiles within the 600 m render radius around the view, nearest first ----------
function viewTileIds(): TileId[] {
  const focus = viewFocusCenter();
  const box = bboxAround([focus], RENDER_RADIUS_M);
  const lo = tileOf(TILE_GRID, { lon: box.west, lat: box.south });
  const hi = tileOf(TILE_GRID, { lon: box.east, lat: box.north });
  const mid = tileOf(TILE_GRID, focus);
  // Radial order from the screen midpoint, so the load queue fills the middle of the screen first.
  // The plot's own tiles are always kept, but sorted by the same distance, not put at the front.
  const plotKeys = new Set<string>();
  const all = new Map<string, TileId>();
  for (let i = lo.i; i <= hi.i; i++) for (let j = lo.j; j <= hi.j; j++) all.set(tileKey({ i, j }), { i, j });
  for (const p of (model.valid?.ring ?? [CENTER]).map((q) => tileOf(TILE_GRID, q))) {
    plotKeys.add(tileKey(p));
    all.set(tileKey(p), p);
  }
  const dist = (t: TileId) => Math.hypot(t.i - mid.i, t.j - mid.j);
  const sorted = [...all.values()].sort((a, b) => dist(a) - dist(b));
  const out: TileId[] = [];
  for (const t of sorted) {
    if (out.length < TILE_CAP || plotKeys.has(tileKey(t))) out.push(t);
  }
  return out;
}

function bakedFor(t: TileId): SiteData | null {
  if (!bakedSite) return null;
  const k = tileKey(t);
  let d = bakedTiles.get(k);
  if (!d) {
    d = clipToBox(bakedSite, tileBox(TILE_GRID, t));
  }
  lruSet(bakedTiles, k, d, TILE_MEMORY_CAP);
  return d;
}

// Tiles on screen that have offline fallback data, nearest first.
function renderedTiles(): { tile: TileId; key: string; data: SiteData }[] {
  const out: { tile: TileId; key: string; data: SiteData }[] = [];
  for (const t of wantedTiles) {
    const k = tileKey(t);
    const data = bakedFor(t);
    if (data) out.push({ tile: t, key: k, data });
  }
  return out;
}

// Merged site data for the tiles on screen (export and road matching).
function renderedSite(): SiteData | null {
  const tiles = renderedTiles();
  if (!tiles.length) return null;
  const merged: SiteData = { buildings: [], roads: [], greens: [], waters: [], elevatedRails: [], trees: [] };
  for (const { data } of tiles) {
    merged.buildings.push(...data.buildings);
    merged.roads.push(...data.roads);
    merged.greens!.push(...(data.greens ?? []));
    merged.waters!.push(...(data.waters ?? []));
    merged.elevatedRails!.push(...(data.elevatedRails ?? []));
    merged.trees!.push(...(data.trees ?? []));
  }
  return merged;
}

function updateSiteStatus() {
  let buildings = 0, roads = 0;
  for (const { data } of renderedTiles()) {
    buildings += data.buildings.length;
    roads += data.roads.length;
  }
  buildings += lastVectorCounts.buildings;
  roads += lastVectorCounts.roads;
  siteStatus = buildings > 0 || roads > 0
    ? `${buildings} buildings, ${roads} roads in ${wantedTiles.length} offline tiles.`
    : "Loading offline Bangkok tiles…";
}

function updateSiteStatusDom() {
  const statusEl = document.getElementById("site-status-text");
  if (statusEl && statusEl.textContent !== siteStatus) statusEl.textContent = siteStatus;
  const exportBtn = document.getElementById("export-site") as HTMLButtonElement | null;
  if (exportBtn) exportBtn.disabled = renderedTiles().length === 0;
}

// Recompute the wanted tiles for the current view using local offline Bangkok data (zero network API calls).
function ensureTiles() {
  wantedTiles = viewTileIds();
  wantedKeys = new Set(wantedTiles.map(tileKey));
  updateSiteStatus();
  renderCityContext();
  updateSiteStatusDom();
}

// ---------- the single update path: every input change runs this ----------
function render() {
  const t0 = performance.now();
  if (model.valid) {
    const ring = model.valid.ring;
    const metres = ring.map((p) => lonLatToUtm47N(p));
    const roads = roadsFor(model);
    const gen = generateDesigns(metres, roads, buildingType, RULES, disabledRules);
    envResult = gen.envelope;
    designs = gen.designs;
    recomputeMs = performance.now() - t0;
    const envGeo = envelopeFC(envResult);
    // Envelope and Design are rendered exclusively by Three.js (stylized-3d); avoid duplicate MapLibre uploads.
    stylized3D.setEnvelope(envGeo);
    const selected = showDesign === "envelope" ? undefined : designs.find((x) => x.id === showDesign);
    const designScene = buildDesignScene(selected, ring);
    stylized3D.setDesign(designScene.extrusions);
    setData("plot-trees", designScene.plotTrees);
    setData("plot", { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [polyCoords(ring)] } }] });
    setData("road-lines", roadLinesFC(ring, model.roads));
    ensureTiles();
  } else {
    envResult = null;
    designs = [];
    recomputeMs = 0;
    stylized3D.setEnvelope(empty());
    stylized3D.setDesign(empty());
    setData("plot-trees", empty());
    setData("plot", empty());
    setData("road-lines", empty());
    ensureTiles();
  }
  setData("plot-points", pointsFC(model.draft));
  setData("plot-center-handle", centerHandleFC(model.valid?.ring));
  setData("road-mids", edgeMidsFC(model.valid?.ring, model.roads));
  if (mapReady) map.setLayoutProperty("road-mids", "visibility", model.mode === "edit" ? "visible" : "none");
  syncVisualGuide();
  renderPanel();
}

// ---------- ultra-minimalistic studio panel ----------
const designHtml = (d: Design, isOpen: boolean) => `
  <div class="design ${d.pass ? "pass" : "fail"}">
    <div class="design-top">
      <span class="design-name">${d.id} · ${d.name}</span>
      <span class="verdict">${d.pass ? "PASS" : "FAIL"}</span>
    </div>
    <div class="design-metrics">${d.floors.length}F · ${fmt(d.heightM, 1)}m · ${fmt(d.gfaM2)} m² · FAR ${d.farUsed.toFixed(2)}</div>
    <details data-acc="design-${d.id}"${isOpen ? " open" : ""}>
      <summary><span>Checklist (${d.checklist.filter((c) => c.pass === true).length}/${d.checklist.filter((c) => c.pass !== null).length})</span><span>▾</span></summary>
      <ul class="checks">${d.checklist
        .map((c) => `<li class="${c.pass === null ? "skip" : c.pass ? "ok" : "bad"}"><strong>${c.rule}</strong> · ${c.pass === null ? "rule off" : c.pass ? "pass" : "FAIL"} (${c.actual})</li>`)
        .join("")}</ul>
    </details>
  </div>`;

const RULES_MD = "https://github.com/aayushhzz/massline/blob/main/sources/rules.md";
const RULE_SRC: Record<RuleId, { ids: string; short: string }> = {
  FAR: { ids: "P01", short: `${RULES.FAR_MAX}:1` },
  HEIGHT_CAP: { ids: "80m", short: `${RULES.HEIGHT_CAP_M}m` },
  ROAD_SETBACK: { ids: "F02–F05", short: "Road" },
  SKY_PLANE: { ids: "K01", short: `${RULES.SKY_PLANE_RATIO}×` },
  SIDE_REAR_SETBACK: { ids: "S01–S03", short: "Side" },
};

function ruleRow(r: RuleId): string {
  const src = RULE_SRC[r];
  const cite = r === "HEIGHT_CAP"
    ? src.ids
    : `<a href="${RULES_MD}" target="_blank" rel="noopener">${src.ids}</a>`;
  return `<div class="rule-row">
    <label><input type="checkbox" data-rule="${r}" ${disabledRules.has(r) ? "" : "checked"}> ${RULE_LABEL[r]}</label>
    <span class="rule-meta">${src.short} · ${cite}</span>
  </div>`;
}

function renderPanel() {
  const panel = $("panel");
  const activeEl = document.activeElement as HTMLInputElement | null;
  const activeEdge = activeEl?.dataset?.edge;
  const activeSelStart = activeEl && activeEdge !== undefined ? activeEl.selectionStart : null;
  const activeSelEnd = activeEl && activeEdge !== undefined ? activeEl.selectionEnd : null;
  // Preserve open <details> accordions across live panel re-renders.
  const openDetails = new Set<string>();
  panel.querySelectorAll<HTMLDetailsElement>("details[data-acc]").forEach((el) => {
    if (el.open && el.dataset.acc) openDetails.add(el.dataset.acc);
  });

  const v = model.valid;
  const plotLine = v
    ? `Plot ${fmt(v.areaM2)} m² · ${v.ring.length} corners`
    : `No plot · click map to draw`;
  const err = model.error
    ? `<p class="err" role="alert">${model.error}</p>`
    : "";
  const roadList = v ? roadsFor(model) : [];
  const roadCard = roadList.length
    ? `<section class="card">
        <div class="card-head"><span class="card-title">Roads</span><span class="rule-meta">${roadList.map((r) => `Road ${fmt(r.widthM, 1)} m`).join(" · ")}</span></div>
        ${roadList
          .map((r) => `<label class="road-row"><span>Edge ${r.edgeIndex + 1}</span><span><input type="number" data-edge="${r.edgeIndex}" min="${ROAD_WIDTH_RANGE_M.min}" max="${ROAD_WIDTH_RANGE_M.max}" step="0.5" value="${r.widthM}"> m</span></label>`)
          .join("")}
      </section>`
    : "";

  const envCard = envResult && v
    ? `<section class="card">
        <div class="card-head"><span class="card-title">Envelope</span><span class="rule-meta">${fmt(recomputeMs, 1)} ms</span></div>
        <div class="kpis">
          <div class="kpi"><div class="kpi-l">Floors</div><div class="kpi-v">${envResult.floors.length}</div></div>
          <div class="kpi"><div class="kpi-l">Height</div><div class="kpi-v">${fmt(envResult.heightM, 1)} m</div></div>
          <div class="kpi"><div class="kpi-l">Max GFA</div><div class="kpi-v">${fmt(envResult.gfaM2)} m²</div></div>
          <div class="kpi"><div class="kpi-l">FAR</div><div class="kpi-v">${fmt(envResult.gfaM2 / v.areaM2, 2)} / ${RULES.FAR_MAX}</div></div>
        </div>
      </section>`
    : "";

  const designsCard = designs.length
    ? `<section class="card">
        <div class="card-head"><span class="card-title">Designs</span></div>
        <div class="seg-3">
          <button id="show-env" class="${showDesign === "envelope" ? "on" : ""}">Envelope</button>
          <button id="show-A" class="${showDesign === "A" ? "on" : ""}">Show A</button>
          <button id="show-B" class="${showDesign === "B" ? "on" : ""}">Show B</button>
        </div>
        ${designs.map((d) => designHtml(d, openDetails.has(`design-${d.id}`))).join("")}
      </section>`
    : "";

  const xformRow = v
    ? `<div class="xform-row">
        <span class="xform-label">Resize / drag plot</span>
        <span class="xform-btns">
          <button id="plot-smaller" title="Shrink plot 10%">−</button>
          <button id="plot-bigger" title="Enlarge plot 10%">+</button>
        </span>
      </div>`
    : "";

  panel.innerHTML = `
    <div class="brand">
      <span class="brand-title">Massline</span>
      <span class="zone-pill">Bangkok ย.9</span>
    </div>
    <section class="card">
      <div class="card-head"><span class="card-title">Plot</span></div>
      <div class="stat-line">${plotLine}</div>
      ${err}
      <div class="seg">
        <button id="mode-draw" class="${model.mode === "draw" ? "on" : ""}">Draw</button>
        <button id="mode-edit" class="${model.mode === "edit" ? "on" : ""}">Roads</button>
      </div>
      <div class="btn-row">
        <button id="example" class="${v ? "" : "primary"}" style="flex:1">Example plot</button>
        <button id="clear" ${model.draft.length ? "" : "disabled"}>Clear</button>
      </div>
      ${xformRow}
    </section>
    ${envCard}
    ${roadCard}
    ${designsCard}
    <section class="card">
      <div class="card-head"><span class="card-title">Rules</span></div>
      <select id="btype" aria-label="Building type">
        <option value="condo"${buildingType === "condo" ? " selected" : ""}>Condo</option>
        <option value="office"${buildingType === "office" ? " selected" : ""}>Office</option>
      </select>
      <div class="setback-pill">Ground side setback (${buildingType}) = ${fmt(sideSetbackAt(0, buildingType, RULES), 1)} m</div>
      <details data-acc="rules" ${!v || openDetails.has("rules") ? "open" : ""}>
        <summary><span>Toggle rules (${RULE_IDS.length - disabledRules.size}/${RULE_IDS.length})</span><span>▾</span></summary>
        ${RULE_IDS.map((r) => ruleRow(r)).join("")}
      </details>
    </section>
    <div class="panel-foot">
      <span id="site-status-text">${siteStatus}</span>
      <button id="export-site" ${renderedTiles().length ? "" : "disabled"}>Export</button>
    </div>`;

  const exportBtn = document.getElementById("export-site");
  if (exportBtn) exportBtn.onclick = () => exportSite();
  panel.querySelectorAll<HTMLInputElement>("input[data-rule]").forEach((cb) => {
    cb.onchange = () => {
      const r = cb.dataset.rule as RuleId;
      if (cb.checked) disabledRules.delete(r);
      else disabledRules.add(r);
      render();
    };
  });
  (document.getElementById("btype") as HTMLSelectElement).onchange = (e) => {
    buildingType = (e.target as HTMLSelectElement).value as BuildingType;
    render();
  };
  const showEnvBtn = document.getElementById("show-env");
  if (showEnvBtn) {
    showEnvBtn.onclick = () => {
      showDesign = "envelope";
      render();
      if (!IS_TEST) setCameraView("aerial", 1100);
    };
  }
  const showABtn = document.getElementById("show-A");
  if (showABtn) {
    showABtn.onclick = () => {
      showDesign = "A";
      render();
      if (!IS_TEST) setCameraView("front", 1200);
    };
  }
  const showBBtn = document.getElementById("show-B");
  if (showBBtn) {
    showBBtn.onclick = () => {
      showDesign = "B";
      render();
      if (!IS_TEST) setCameraView("front", 1200);
    };
  }
  const smallerBtn = document.getElementById("plot-smaller");
  if (smallerBtn) {
    smallerBtn.onclick = () => {
      model = scalePlot(model, 0.9);
      render();
    };
  }
  const biggerBtn = document.getElementById("plot-bigger");
  if (biggerBtn) {
    biggerBtn.onclick = () => {
      model = scalePlot(model, 1.1);
      render();
    };
  }

  $("mode-draw").onclick = () => { model = setMode(model, "draw"); render(); };
  $("mode-edit").onclick = () => { model = setMode(model, "edit"); render(); };
  $("example").onclick = () => { loadExample(); };
  $("clear").onclick = () => {
    dragIndex = null;
    draggingPlot = false;
    plotDragLastUtm = null;
    map.dragPan.enable();
    showDesign = "A";
    model = initModel();
    prefillSource = {};
    render();
  };
  panel.querySelectorAll<HTMLInputElement>("input[data-edge]").forEach((input) => {
    const applyWidth = () => {
      const idx = Number(input.dataset.edge);
      const w = Number(input.value);
      if (!Number.isFinite(w) || w < ROAD_WIDTH_RANGE_M.min || w > ROAD_WIDTH_RANGE_M.max) return;
      const next = setRoadWidth(model, idx, w);
      prefillSource[idx] = "entered by you";
      model = next;
      render();
    };
    input.oninput = applyWidth;
    input.onchange = () => {
      const idx = Number(input.dataset.edge);
      const w = Number(input.value);
      const next = setRoadWidth(model, idx, w);
      prefillSource[idx] = "entered by you";
      model = next;
      render();
    };
  });

  if (activeEdge !== undefined) {
    const restored = panel.querySelector<HTMLInputElement>(`input[data-edge="${activeEdge}"]`);
    if (restored) {
      restored.focus();
      if (activeSelStart !== null && activeSelEnd !== null) {
        try {
          restored.setSelectionRange(activeSelStart, activeSelEnd);
        } catch {
          // number inputs may not support setSelectionRange in all browsers
        }
      }
    }
  }
}

// Download the loaded site data in the fallback format (user-initiated).
function exportSite() {
  const site = renderedSite();
  if (!site) return;
  const blob = new Blob([JSON.stringify(toGeoJSON(site))], { type: "application/geo+json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "site-fallback.geojson";
  a.click();
  URL.revokeObjectURL(a.href);
}

// ---------- plot editing ----------
function loadExample() {
  // Example plot, ASSUMED sizes, anchored at the map centre.
  const c = lonLatToUtm47N(CENTER);
  const corners = [
    { x: c.x - EXAMPLE_PLOT_M.w / 2, y: c.y - EXAMPLE_PLOT_M.h / 2 },
    { x: c.x + EXAMPLE_PLOT_M.w / 2, y: c.y - EXAMPLE_PLOT_M.h / 2 },
    { x: c.x + EXAMPLE_PLOT_M.w / 2, y: c.y + EXAMPLE_PLOT_M.h / 2 },
    { x: c.x - EXAMPLE_PLOT_M.w / 2, y: c.y + EXAMPLE_PLOT_M.h / 2 },
  ];
  model = initModel();
  for (const p of ringToLL(corners)) model = addVertex(model, p);
  model = toggleRoad(model, 0);
  prefillSource = {};
  render();
  prefillFromOsm(0);
  playAerialFlyIn(CENTER);
}

// Prefill the width of a road edge from the nearest OSM road (SPEC §4).
function prefillFromOsm(edge: number) {
  const v = model.valid;
  const site = renderedSite();
  if (!v || !site || model.roads[edge] === undefined) return;
  const a = v.ring[edge];
  const b = v.ring[(edge + 1) % v.ring.length];
  const hit = nearestRoad(site.roads, midpoint(a, b));
  if (hit && hit.widthM != null && hit.widthM >= ROAD_WIDTH_RANGE_M.min && hit.widthM <= ROAD_WIDTH_RANGE_M.max) {
    model = setRoadWidth(model, edge, hit.widthM);
    prefillSource[edge] = hit.widthSource === "tag" ? `from OSM${hit.name ? ` (${hit.name})` : ""}` : "from OSM lanes × 3.5 m";
  } else if (hit) {
    prefillSource[edge] = `OSM road matched, width unknown (default ${DEFAULT_ROAD_WIDTH_M} m, assumed)`;
  }
}

// Wire Floating Top-Left City Clock & Interactive Time Controls
const timeSlider = document.getElementById("time-slider") as HTMLInputElement | null;
if (timeSlider) {
  timeSlider.onpointerdown = () => { isScrubbingTime = true; };
  const endScrub = () => { isScrubbingTime = false; };
  timeSlider.onpointerup = endScrub;
  timeSlider.onpointercancel = endScrub;
  timeSlider.onblur = endScrub;
  timeSlider.onchange = endScrub;
  timeSlider.oninput = () => applySimTime(Number(timeSlider.value), true);
}
const timePlay = document.getElementById("time-play");
if (timePlay) {
  timePlay.onclick = () => {
    simPlaying = !simPlaying;
    applySimTime(simMinutes, true);
  };
}
const timeSpeed = document.getElementById("time-speed");
if (timeSpeed) {
  timeSpeed.onclick = () => {
    simSpeedIdx = (simSpeedIdx + 1) % SPEED_STEPS.length;
    if (!simPlaying) simPlaying = true;
    applySimTime(simMinutes, false);
  };
}
const timeNow = document.getElementById("time-now");
if (timeNow) {
  timeNow.onclick = () => applySimTime(currentLocalMinutes(), true);
}
const formatToggle = document.getElementById("clock-format-toggle");
if (formatToggle) {
  formatToggle.onclick = () => {
    clockUse12h = !clockUse12h;
    applySimTime(simMinutes, false);
  };
}
document.querySelectorAll<HTMLButtonElement>("#city-clock button[data-preset]").forEach((btn) => {
  btn.onclick = () => {
    const preset = CINEMATIC_PRESETS.find((p) => p.id === btn.dataset.preset);
    if (preset) applySimTime(preset.minutes, true);
  };
});


map.on("load", () => {
  simMinutes = parseInitialTimeParam();
  const initTime = sampleTimeState(simMinutes);
  map.setLight({ anchor: "map", ...initTime.mapLight });
  map.setSky(initTime.mapSky);

  map.addSource("site-grass", { type: "geojson", data: empty() });
  map.addSource("site-roads", { type: "geojson", data: empty() });
  map.addSource("site-crosswalks", { type: "geojson", data: empty() });
  map.addSource("site-trees", { type: "geojson", data: empty() });
  map.addSource("site-props", { type: "geojson", data: empty() });
  map.addSource("site-vehicles", { type: "geojson", data: empty() });
  map.addSource("plot-trees", { type: "geojson", data: empty() });
  map.addSource("plot", { type: "geojson", data: empty() });
  map.addSource("road-lines", { type: "geojson", data: empty() });
  map.addSource("plot-points", { type: "geojson", data: empty() });
  map.addSource("plot-center-handle", { type: "geojson", data: empty() });
  map.addSource("road-mids", { type: "geojson", data: empty() });

  // 1. Grass, parks, and landscaped plot ground (low 3D turf pad)
  map.addLayer({
    id: "site-grass", type: "fill-extrusion", source: "site-grass",
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-opacity": 0.92,
    },
  });

  // 2. Multi-layer city roads: sidewalk curb casing, slate asphalt, dashed centerline
  map.addLayer({
    id: "site-roads-casing", type: "line", source: "site-roads",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": "#cfcac0",
      "line-width": ["interpolate", ["exponential", 2], ["zoom"], 14, 2, 16.5, ["+", ["*", ["get", "widthM"], 1.35], 4], 19, ["+", ["*", ["get", "widthM"], 7.5], 18]],
    },
  });
  map.addLayer({
    id: "site-roads", type: "line", source: "site-roads",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": "#454952",
      "line-width": ["interpolate", ["exponential", 2], ["zoom"], 14, 1.5, 16.5, ["*", ["get", "widthM"], 1.35], 19, ["*", ["get", "widthM"], 7.5]],
    },
  });
  map.addLayer({
    id: "site-roads-centerline", type: "line", source: "site-roads",
    filter: [">=", ["get", "widthM"], 7],
    paint: {
      "line-color": "#ead68c",
      "line-width": 1.2,
      "line-dasharray": [2, 2.5],
      "line-opacity": 0.75,
    },
  });
  map.addLayer({
    id: "site-crosswalks", type: "fill-extrusion", source: "site-crosswalks",
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-opacity": 0.92,
    },
  });
  map.addLayer({
    id: "site-vehicles", type: "fill-extrusion", source: "site-vehicles",
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-vertical-gradient": true,
      "fill-extrusion-opacity": 0.98,
    },
  });

  // 3. Plot boundary and selected road edge highlight
  map.addLayer({ id: "plot-fill", type: "fill", source: "plot", paint: { "fill-color": "#c0392b", "fill-opacity": 0.14 } });
  map.addLayer({ id: "plot-line", type: "line", source: "plot", paint: { "line-color": "#c0392b", "line-width": 2.2 } });
  map.addLayer({ id: "road-lines", type: "line", source: "road-lines", paint: { "line-color": "#e67e22", "line-width": 5 } });

  // 4. Polygon 3D low-poly trees (street trees, park trees, and plot courtyard trees)
  map.addLayer({
    id: "site-trees", type: "fill-extrusion", source: "site-trees",
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-vertical-gradient": true,
      "fill-extrusion-opacity": 0.96,
    },
  });
  map.addLayer({
    id: "site-props", type: "fill-extrusion", source: "site-props",
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-vertical-gradient": true,
      "fill-extrusion-opacity": 0.96,
    },
  });
  map.addLayer({
    id: "plot-trees", type: "fill-extrusion", source: "plot-trees",
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-vertical-gradient": true,
      "fill-extrusion-opacity": 0.96,
    },
  });

  // 5. Three.js custom layer (photoreal PBR city buildings, subject design, frosted envelope, ink outlines, cached shadows)
  map.addLayer(stylized3D.layer);

  map.addLayer({
    id: "road-mids", type: "circle", source: "road-mids", layout: { visibility: "none" },
    paint: { "circle-radius": 8, "circle-color": ["case", ["get", "road"], "#e67e22", "#ffffff"], "circle-stroke-color": "#333", "circle-stroke-width": 1.5 },
  });
  map.addLayer({
    id: "plot-points", type: "circle", source: "plot-points",
    paint: { "circle-radius": 7, "circle-color": "#c0392b", "circle-stroke-color": "#fff", "circle-stroke-width": 2 },
  });
  map.addLayer({
    id: "plot-center-handle", type: "circle", source: "plot-center-handle",
    paint: { "circle-radius": 9, "circle-color": "#f09d51", "circle-opacity": 0.9, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 },
  });
  mapReady = true;
  applySimTime(simMinutes, true);
  // Load real Bangkok site context immediately on startup so the city never swaps/morphs when the user starts drawing.
  ensureTiles();
  let sourceDataRaf: number | null = null;
  let lastSourceBldgCount = -1;

  const flushSettledMotion = () => {
    motionSettleTimer = null;
    if (tourRaf !== null || map.isMoving()) return;
    cameraMoving = false;
    stylized3D.setMoving(false);
    setDetailLayersVisible(true);
    if (pendingSourceRefresh) {
      pendingSourceRefresh = false;
      const bldgCount = map.getZoom() >= VECTOR_DETAIL_ZOOM
        ? map.querySourceFeatures("openfreemap", { sourceLayer: "building" }).length
        : 0;
      if (bldgCount !== lastSourceBldgCount) {
        lastSourceBldgCount = bldgCount;
        vectorSceneCache.clear();
        cityKey = "";
      }
    }
    ensureTiles();
    applySimTime(simMinutes, false);
  };

  map.on("movestart", () => {
    cameraMoving = true;
    stylized3D.setMoving(true);
    setDetailLayersVisible(false);
    if (motionSettleTimer !== null) {
      window.clearTimeout(motionSettleTimer);
      motionSettleTimer = null;
    }
  });
  map.on("moveend", () => {
    if (tourRaf !== null) return; // Tour orbits a fixed target; keep motion mode active until Tour stops.
    if (IS_TEST) {
      flushSettledMotion();
      return;
    }
    if (motionSettleTimer !== null) window.clearTimeout(motionSettleTimer);
    motionSettleTimer = window.setTimeout(flushSettledMotion, 180);
  });
  map.on("sourcedata", (e) => {
    if (e.sourceId !== "openfreemap" || !e.isSourceLoaded) return;
    if (isMotionActive()) {
      pendingSourceRefresh = true;
      return;
    }
    if (sourceDataRaf !== null) return;
    sourceDataRaf = requestAnimationFrame(() => {
      sourceDataRaf = null;
      if (!mapReady || dragIndex !== null || draggingPlot || isMotionActive()) {
        if (isMotionActive()) pendingSourceRefresh = true;
        return;
      }
      const bldgCount = map.getZoom() >= VECTOR_DETAIL_ZOOM
        ? map.querySourceFeatures("openfreemap", { sourceLayer: "building" }).length
        : 0;
      if (bldgCount === lastSourceBldgCount) return;
      lastSourceBldgCount = bldgCount;
      vectorSceneCache.clear();
      cityKey = "";
      renderCityContext();
      updateSiteStatusDom();
    });
  });
  render();
  startTrafficLoop();
  startTimeLoop();

  // Wire compact top-right Look & Ink controls
  document.querySelectorAll<HTMLButtonElement>("#style-bar button[data-look]").forEach((btn) => {
    btn.onclick = () => {
      const next = btn.dataset.look as LookMode;
      stylized3D.setLook(next);
      document.querySelectorAll<HTMLButtonElement>("#style-bar button[data-look]").forEach((b) => {
        b.classList.toggle("on", b.dataset.look === next);
      });
    };
  });
  const inkSlider = document.getElementById("ink-slider") as HTMLInputElement | null;
  if (inkSlider) {
    inkSlider.oninput = () => stylized3D.setLineOpacity(Number(inkSlider.value) / 100);
  }
  // Wire Visual Guide buttons
  const vgExample = document.getElementById("vg-example");
  if (vgExample) {
    vgExample.onclick = () => {
      guideManualOpen = false;
      loadExample();
    };
  }
  const vgClose = document.getElementById("vg-close");
  if (vgClose) {
    vgClose.onclick = () => {
      guideDismissed = true;
      guideManualOpen = false;
      syncVisualGuide();
    };
  }
  const vgToggle = document.getElementById("vg-toggle");
  if (vgToggle) {
    vgToggle.onclick = () => {
      guideManualOpen = !guideManualOpen;
      if (guideManualOpen) guideDismissed = false;
      syncVisualGuide();
    };
  }

  // Wire 1-on-1 building view bar (Front / Back / Left / Right / Top / Aerial / Tour)
  document.querySelectorAll<HTMLButtonElement>("#cam-bar button[data-cam]").forEach((btn) => {
    btn.onclick = () => {
      const v = btn.dataset.cam;
      if (v === "tour") playBuildingTour();
      else if (v && v in CAMERA_VIEWS) setCameraView(v as CameraViewId);
    };
  });
  map.on("dragstart", () => cancelTour());
  map.on("wheel", () => cancelTour());
  // Test hook for the A8 browser test: read-only access to the map and the model.
  (window as unknown as { __test: unknown }).__test = {
    map: () => map,
    model: () => model,
    setTimeMinutes: (m: number) => applySimTime(m, true),
  };
  // ?example=1 loads the example plot on start (used for screenshots and demos).
  if (new URLSearchParams(location.search).has("example")) loadExample();
  else if (!IS_TEST) playAerialFlyIn(CENTER);
});

map.on("click", (e) => {
  if (suppressClick) { suppressClick = false; return; }
  const ll = { lon: e.lngLat.lng, lat: e.lngLat.lat };
  if (model.mode === "draw") {
    model = addVertex(model, ll);
    render();
    return;
  }
  const hits = map.queryRenderedFeatures(e.point, { layers: ["road-mids"] });
  if (hits.length) {
    const idx = Number(hits[0].properties?.i);
    const wasOn = model.roads[idx] !== undefined;
    model = toggleRoad(model, idx);
    if (!wasOn && model.roads[idx] !== undefined) {
      prefillSource[idx] = "default (assumed)";
      prefillFromOsm(idx);
    }
    render();
  }
});

map.on("mouseenter", "plot-points", () => { map.getCanvas().style.cursor = "grab"; });
map.on("mouseleave", "plot-points", () => { if (dragIndex === null && !draggingPlot) map.getCanvas().style.cursor = ""; });
map.on("mouseenter", "plot-center-handle", () => { if (dragIndex === null) map.getCanvas().style.cursor = "move"; });
map.on("mouseleave", "plot-center-handle", () => { if (dragIndex === null && !draggingPlot) map.getCanvas().style.cursor = ""; });
map.on("mouseenter", "plot-fill", () => { if (dragIndex === null && !draggingPlot && model.valid) map.getCanvas().style.cursor = "move"; });
map.on("mouseleave", "plot-fill", () => { if (dragIndex === null && !draggingPlot) map.getCanvas().style.cursor = ""; });
map.on("mouseenter", "road-mids", () => { if (model.mode === "edit") map.getCanvas().style.cursor = "pointer"; });
map.on("mouseleave", "road-mids", () => { if (dragIndex === null && !draggingPlot) map.getCanvas().style.cursor = ""; });

map.on("mousedown", "plot-points", (e: MapMouseEvent & { features?: { properties: Record<string, unknown> }[] }) => {
  e.preventDefault();
  dragIndex = Number(e.features?.[0]?.properties?.i);
  draggingPlot = false;
  map.dragPan.disable();
  map.getCanvas().style.cursor = "grabbing";
});

const startPlotDrag = (e: MapMouseEvent) => {
  if (dragIndex !== null || !model.valid) return;
  const cornerHits = map.queryRenderedFeatures(e.point, { layers: ["plot-points"] });
  if (cornerHits.length > 0) return;
  if (model.mode === "edit") {
    const roadHits = map.queryRenderedFeatures(e.point, { layers: ["road-mids"] });
    if (roadHits.length > 0) return;
  }
  e.preventDefault();
  draggingPlot = true;
  plotDragLastUtm = lonLatToUtm47N({ lon: e.lngLat.lng, lat: e.lngLat.lat });
  map.dragPan.disable();
  map.getCanvas().style.cursor = "grabbing";
};
map.on("mousedown", "plot-center-handle", startPlotDrag);
map.on("mousedown", "plot-fill", startPlotDrag);

let dragMoveRaf: number | null = null;
let pendingDragLL: LL | null = null;
function flushDragMove() {
  dragMoveRaf = null;
  const ll = pendingDragLL;
  if (!ll) return;
  pendingDragLL = null;
  if (dragIndex !== null) {
    const prev = model.valid?.ring.length ?? 0;
    model = moveVertex(model, dragIndex, ll);
    if ((model.valid?.ring.length ?? 0) !== prev) prefillSource = {};
    render();
    return;
  }
  if (draggingPlot && plotDragLastUtm) {
    const cur = lonLatToUtm47N(ll);
    const dx = cur.x - plotDragLastUtm.x;
    const dy = cur.y - plotDragLastUtm.y;
    if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
      plotDragLastUtm = cur;
      model = translatePlot(model, dx, dy);
      render();
    }
  }
}

map.on("mousemove", (e) => {
  if (dragIndex === null && !(draggingPlot && plotDragLastUtm)) return;
  pendingDragLL = { lon: e.lngLat.lng, lat: e.lngLat.lat };
  if (IS_TEST) {
    flushDragMove();
  } else if (dragMoveRaf === null) {
    dragMoveRaf = requestAnimationFrame(flushDragMove);
  }
});
const endPlotOrVertexDrag = () => {
  if (dragIndex === null && !draggingPlot) return;
  if (dragMoveRaf !== null) {
    cancelAnimationFrame(dragMoveRaf);
    flushDragMove();
  }
  dragIndex = null;
  draggingPlot = false;
  plotDragLastUtm = null;
  suppressClick = true;
  map.dragPan.enable();
  map.getCanvas().style.cursor = "";
  renderCityContext();
};
map.on("mouseup", endPlotOrVertexDrag);
window.addEventListener("mouseup", endPlotOrVertexDrag);

// Hydrate instantly with the baked Bangkok OSM fallback alongside offline vector tiles.
loadFallbackSite().then((baked) => {
  if (!baked) return;
  bakedSite = baked;
  bakedTiles.clear();
  siteStatus = `${baked.buildings.length} real buildings (offline Bangkok OSM).`;
  renderCityContext();
  updateSiteStatusDom();
});
renderPanel();
