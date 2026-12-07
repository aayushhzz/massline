// App shell: MapLibre map, plot drawing and drag, road picking, envelope and OSM context in one scene.
import { Map as MaplibreMap, config as maplibreConfig, type MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
// Vite emits the worker file into dist and gives its hashed URL. Without this, MapLibre looks for the
// worker next to its own module URL, which does not exist in the production build.
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
maplibreConfig.WORKER_URL = maplibreWorkerUrl;

import type { FeatureCollection } from "geojson";
import { RULES } from "./rules/table";
import type { BuildingType, EnvelopeResult, RuleId } from "./envelope/envelope";
import { generateDesigns, type Design } from "./designs/designs";
import { lonLatToUtm47N } from "./geometry/projection";
import {
  initModel,
  addVertex,
  moveVertex,
  translatePlot,
  scalePlot,
  toggleRoad,
  setRoadWidth,
  roadsFor,
  setMode,
  ROAD_WIDTH_RANGE_M,
  type LL,
  type Model,
} from "./state/model";
import {
  bboxAround,
  clipToBox,
  loadFallbackSite,
  tileBox,
  tileGrid,
  tileKey,
  tileOf,
  toGeoJSON,
  type BBox,
  type SiteData,
  type TileId,
} from "./site/overpass";
import { nearestRoad } from "./site/match";
import { setSourceData, type SourceLike } from "./map/source";
import { buildCityScene, buildDesignScene, buildTrafficFC, mergeCityScenes, type CitySceneFCs, type TrafficAgent } from "./map/city3d";
import { createStylized3DLayer, type LookMode } from "./map/stylized3d";
import { BANGKOK_OFFLINE_BOUNDS, createBangkokMapStyle } from "./map/bangkokBasemap";
import {
  RENDER_RADIUS_M,
  VECTOR_DETAIL_ZOOM,
  addSceneSourcesAndLayers,
  centerHandleFC,
  edgeMidsFC,
  emptyFC,
  envelopeFC,
  midpoint,
  pointsFC,
  polyCoords,
  queryOpenFreeMapSite,
  ringToLL,
  roadLinesFC,
} from "./map/layers";
import { createCityClock } from "./ui/clock";
import { renderPanel, type DesignView } from "./ui/panel";

const CENTER: LL = { lon: 100.561, lat: 13.738 }; // central Bangkok, near Sukhumvit (Watthana, Zone ย.9)
const EXAMPLE_PLOT_M = { w: 36, h: 28 }; // ASSUMED example, not a real plot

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

// ---------- application state ----------
let model: Model = initModel();
let envResult: EnvelopeResult | null = null;
let designs: Design[] = [];
let buildingType: BuildingType = "condo";
const disabledRules = new Set<RuleId>();
let showDesign: DesignView = "A";
let recomputeMs = 0;

// Site context is loaded per tile on a fixed grid around CENTER. Only tiles near the view stay loaded.
const TILE_GRID = tileGrid(CENTER);
const TILE_CAP = 36;
const TILE_MEMORY_CAP = 96;
const VECTOR_SCENE_CACHE_CAP = 24;

let wantedTiles: TileId[] = [];
let bakedSite: SiteData | null = null;
const bakedTiles = new Map<string, SiteData>();
const tileScenes = new Map<string, { data: SiteData; inputs: string; scene: CitySceneFCs }>();
const vectorSceneCache = new Map<string, { site: SiteData; box: BBox; scene: CitySceneFCs }>();
let siteStatus = "Offline fallback ready";
let lastVectorCounts = { buildings: 0, roads: 0 };

let dragIndex: number | null = null;
let draggingPlot = false;
let plotDragLastUtm: { x: number; y: number } | null = null;
let suppressClick = false;
let mapReady = false;
let guideDismissed = false;
let guideManualOpen = false;

let activeCamView: CameraViewId | "tour" | null = "aerial";
let tourTimers: number[] = [];
let tourRaf: number | null = null;
let cameraMoving = false;
let motionSettleTimer: number | null = null;
let pendingSourceRefresh = false;
let trafficAgents: TrafficAgent[] = [];
let trafficStarted = false;

let cityKey = "";
let cityBuildingsKey = "";
const siteIds = new WeakMap<object, number>();
let nextSiteId = 1;

function isMotionActive(): boolean {
  return cameraMoving || tourRaf !== null || (mapReady && map.isMoving());
}

// ---------- map & 3D layer ----------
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
const cityClock = createCityClock({
  map,
  stylized3D,
  isTest: IS_TEST,
  isMapReady: () => mapReady,
  isMotionActive,
});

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

// ---------- camera & tour controls ----------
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
  if (activeCamView === "tour") updateCamBar(null);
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
  if (activeCamView === "tour") {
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
      map.setBearing(baseBearing + ((now - orbitStart) / 1000) * degPerSec);
      tourRaf = requestAnimationFrame(step);
    }
    tourRaf = requestAnimationFrame(step);
  }, 950);
  tourTimers.push(tid);
}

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

// ---------- live traffic loop ----------
const TRAFFIC_MIN_ZOOM = 16; // shortcut: below this, vehicles are sub-pixel; revisit if the zoom range changes
const TRAFFIC_INTERVAL_MS = 250; // shortcut: 4 Hz looks smooth enough for slow vehicles; raise for smoother motion

function setData(id: string, fc: FeatureCollection) {
  if (!mapReady) return;
  setSourceData({ getSource: (x) => map.getSource(x) as unknown as SourceLike | undefined }, id, fc);
}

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

// ---------- site tiles & city context ----------
function lruSet<K, V>(cache: Map<K, V>, key: K, val: V, cap: number) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, val);
  if (cache.size > cap) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

function siteObjectId(d: SiteData | null): string {
  if (!d) return "none";
  let id = siteIds.get(d);
  if (id === undefined) { id = nextSiteId++; siteIds.set(d, id); }
  return String(id);
}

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

function viewTileIds(): TileId[] {
  const focus = viewFocusCenter();
  const box = bboxAround([focus], RENDER_RADIUS_M);
  const lo = tileOf(TILE_GRID, { lon: box.west, lat: box.south });
  const hi = tileOf(TILE_GRID, { lon: box.east, lat: box.north });
  const mid = tileOf(TILE_GRID, focus);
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
  if (!d) d = clipToBox(bakedSite, tileBox(TILE_GRID, t));
  lruSet(bakedTiles, k, d, TILE_MEMORY_CAP);
  return d;
}

function renderedTiles(): { tile: TileId; key: string; data: SiteData }[] {
  const out: { tile: TileId; key: string; data: SiteData }[] = [];
  for (const t of wantedTiles) {
    const data = bakedFor(t);
    if (data) out.push({ tile: t, key: tileKey(t), data });
  }
  return out;
}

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
  const vecEntry = vecCellKey ? vectorSceneCache.get(vecCellKey) : undefined;
  let vec: { site: SiteData; box: BBox } | null = null;
  if (vecEntry) {
    lruSet(vectorSceneCache, vecCellKey, vecEntry, VECTOR_SCENE_CACHE_CAP);
    vec = { site: vecEntry.site, box: vecEntry.box };
    parts.push(vecEntry.scene);
  } else if (vecCellKey) {
    vec = queryOpenFreeMapSite(map, focus, existingBuildingKeys, activeRoadBoxes, IS_TEST, mapReady);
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
  setData("site-trees", scene.trees);
  setData("site-props", scene.props);
  setData("site-vehicles", scene.vehicles);

  // Passing buildingsKey lets stylized3D reuse cached GPU BufferGeometries in memory on pan-back.
  const buildingsKey = [
    tilesKey(tiles),
    buildingType,
    [...disabledRules].sort().join(","),
    scene.buildings.features.length,
    Math.round(focus.lon / 0.0005),
    Math.round(focus.lat / 0.0005),
  ].join("|");
  if (buildingsKey !== cityBuildingsKey) {
    cityBuildingsKey = buildingsKey;
    stylized3D.setCityBuildings(scene.buildings, focus, buildingsKey);
  }
  stylized3D.setCityExtras({ elevatedRails: scene.elevatedRails });
}

function ensureTiles() {
  wantedTiles = viewTileIds();
  updateSiteStatus();
  renderCityContext();
  updateSiteStatusDom();
}

function syncVisualGuide() {
  const el = document.getElementById("visual-guide");
  if (!el) return;
  const shouldShow = guideManualOpen || (!IS_TEST && !guideDismissed && !model.valid);
  el.classList.toggle("hidden", !shouldShow);
}

// ---------- single update path ----------
function updatePanel() {
  renderPanel(
    document.getElementById("panel")!,
    {
      model,
      envResult,
      designs,
      buildingType,
      disabledRules,
      showDesign,
      recomputeMs,
      siteStatus,
      canExportSite: renderedTiles().length > 0,
    },
    {
      onToggleRule(rule, enabled) {
        if (enabled) disabledRules.delete(rule);
        else disabledRules.add(rule);
        render();
      },
      onChangeBuildingType(next) {
        buildingType = next;
        render();
      },
      onSelectDesign(view) {
        showDesign = view;
        render();
        if (!IS_TEST) setCameraView(view === "envelope" ? "aerial" : "front", view === "envelope" ? 1100 : 1200);
      },
      onScalePlot(factor) {
        model = scalePlot(model, factor);
        render();
      },
      onSetMode(mode) {
        model = setMode(model, mode);
        render();
      },
      onLoadExample: loadExample,
      onClear() {
        dragIndex = null;
        draggingPlot = false;
        plotDragLastUtm = null;
        map.dragPan.enable();
        showDesign = "A";
        model = initModel();
        render();
      },
      onChangeRoadWidth(edgeIndex, widthM) {
        model = setRoadWidth(model, edgeIndex, widthM);
        render();
      },
      onExportSite: exportSite,
    },
  );
}

function render() {
  const t0 = performance.now();
  if (model.valid) {
    const ring = model.valid.ring;
    const metres = ring.map((p) => lonLatToUtm47N(p));
    const gen = generateDesigns(metres, roadsFor(model), buildingType, RULES, disabledRules);
    envResult = gen.envelope;
    designs = gen.designs;
    recomputeMs = performance.now() - t0;

    stylized3D.setEnvelope(envelopeFC(envResult));
    const selected = showDesign === "envelope" ? undefined : designs.find((x) => x.id === showDesign);
    const designScene = buildDesignScene(selected, ring);
    stylized3D.setDesign(designScene.extrusions);
    setData("plot-trees", designScene.plotTrees);
    setData("plot", {
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [polyCoords(ring)] } }],
    });
    setData("road-lines", roadLinesFC(ring, model.roads));
    ensureTiles();
  } else {
    envResult = null;
    designs = [];
    recomputeMs = 0;
    stylized3D.setEnvelope(emptyFC());
    stylized3D.setDesign(emptyFC());
    setData("plot-trees", emptyFC());
    setData("plot", emptyFC());
    setData("road-lines", emptyFC());
    ensureTiles();
  }
  setData("plot-points", pointsFC(model.draft));
  setData("plot-center-handle", centerHandleFC(model.valid?.ring));
  setData("road-mids", edgeMidsFC(model.valid?.ring, model.roads));
  if (mapReady) map.setLayoutProperty("road-mids", "visibility", model.mode === "edit" ? "visible" : "none");
  syncVisualGuide();
  updatePanel();
}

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
function prefillFromOsm(edge: number) {
  const v = model.valid;
  const site = renderedSite();
  if (!v || !site || model.roads[edge] === undefined) return;
  const a = v.ring[edge];
  const b = v.ring[(edge + 1) % v.ring.length];
  const hit = nearestRoad(site.roads, midpoint(a, b));
  if (hit && hit.widthM != null && hit.widthM >= ROAD_WIDTH_RANGE_M.min && hit.widthM <= ROAD_WIDTH_RANGE_M.max) {
    model = setRoadWidth(model, edge, hit.widthM);
  }
}

function loadExample() {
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
  render();
  prefillFromOsm(0);
  playAerialFlyIn(CENTER);
}

// ---------- map lifecycle & interaction wiring ----------
map.on("load", () => {
  const initTime = cityClock.initOnMapLoad();
  map.setLight({ anchor: "map", ...initTime.mapLight });
  map.setSky(initTime.mapSky);

  addSceneSourcesAndLayers(map, stylized3D.layer);
  mapReady = true;
  cityClock.apply(initTime.minutes, true);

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
    cityClock.reapply(false);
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
  cityClock.startLoop();

  // Look & Ink controls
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

  // Visual Guide controls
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

  // Camera bar
  document.querySelectorAll<HTMLButtonElement>("#cam-bar button[data-cam]").forEach((btn) => {
    btn.onclick = () => {
      const v = btn.dataset.cam;
      if (v === "tour") playBuildingTour();
      else if (v && v in CAMERA_VIEWS) setCameraView(v as CameraViewId);
    };
  });
  map.on("dragstart", () => cancelTour());
  map.on("wheel", () => cancelTour());

  // Read-only test hook for Playwright E2E tests (A8 & state machines).
  (window as unknown as { __test: unknown }).__test = {
    map: () => map,
    model: () => model,
    setTimeMinutes: (m: number) => cityClock.apply(m, true),
  };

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
    if (!wasOn && model.roads[idx] !== undefined) prefillFromOsm(idx);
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
  if (map.queryRenderedFeatures(e.point, { layers: ["plot-points"] }).length > 0) return;
  if (model.mode === "edit" && map.queryRenderedFeatures(e.point, { layers: ["road-mids"] }).length > 0) return;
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
    model = moveVertex(model, dragIndex, ll);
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
  if (IS_TEST) flushDragMove();
  else if (dragMoveRaf === null) dragMoveRaf = requestAnimationFrame(flushDragMove);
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
  // Reset on the next macrotask so a drag that doesn't emit a click never swallows a future click.
  window.setTimeout(() => { suppressClick = false; }, 0);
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
updatePanel();
