// App shell: MapLibre map, plot drawing and drag, road picking, envelope and OSM context in one scene.
import { Map as MaplibreMap, config as maplibreConfig, type MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// Vite emits the worker file into dist and gives its hashed URL. Without this, MapLibre looks for the
// worker next to its own module URL, which does not exist in the production build.
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
maplibreConfig.WORKER_URL = maplibreWorkerUrl;
import type { FeatureCollection, Feature, Polygon, LineString, Point } from "geojson";
import { RULES } from "./rules/table";
import { MODELLED_ZONE, setZoneOverride, zonePolygonsFromGeoJSON, zoneStatus, type ZonePolygons } from "./state/zone";
import { type EnvelopeResult, type BuildingType, type RuleId, roadBaseSetback, sideSetbackAt } from "./envelope/envelope";
import { setSourceData, type SourceLike } from "./map/source";
import { buildCityScene, buildDesignScene, buildTrafficFC, type TrafficAgent } from "./map/city3d";
import { createStylized3DLayer, TIME_PRESETS, type LookMode, type TimeOfDay } from "./map/stylized3d";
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
import { initModel, addVertex, moveVertex, toggleRoad, setRoadWidth, roadsFor, setMode, DEFAULT_ROAD_WIDTH_M, ROAD_WIDTH_RANGE_M, type LL, type Model } from "./state/model";
import { bboxAround, bboxKey, loadSite, toGeoJSON, type BBox, type SiteData } from "./site/overpass";
import { nearestRoad } from "./site/match";

const CENTER: LL = { lon: 100.561, lat: 13.738 }; // central Bangkok, near Sukhumvit (Watthana, Zone ย.9)
const EXAMPLE_PLOT_M = { w: 36, h: 28 }; // ASSUMED example, not a real plot

let model: Model = initModel();
let envResult: EnvelopeResult | null = null;
let designs: Design[] = [];
let buildingType: BuildingType = "condo";
const disabledRules = new Set<RuleId>();
let showDesign: "envelope" | "A" | "B" = "envelope";
let recomputeMs = 0;
let site: SiteData | null = null;
let siteBox: BBox | null = null;
let siteStatus = "Draw a plot to load site context.";
let dragIndex: number | null = null;
let suppressClick = false;
let prefillSource: Record<number, string> = {};
let mapReady = false;

const $ = (id: string) => document.getElementById(id)!;
const fmt = (n: number, d = 0) => n.toLocaleString("en", { maximumFractionDigits: d, minimumFractionDigits: d });

// Modelled zone boundary (public/zone-y9.geojson). Approximate: see docs/DECISIONS.md.
let zonePolygons: ZonePolygons | null = null;
let zoneBoundaryState: "loading" | "ready" | "failed" = "loading";
fetch("zone-y9.geojson")
  .then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  })
  .then((fc) => {
    zonePolygons = zonePolygonsFromGeoJSON(fc);
    zoneBoundaryState = "ready";
    render();
  })
  .catch(() => {
    zoneBoundaryState = "failed";
    render();
  });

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

let activeCamView: CameraViewId | "tour" = "aerial";
let tourTimers: number[] = [];
let tourRaf: number | null = null;
let trafficAgents: TrafficAgent[] = [];
let trafficStarted = false;

const map = new MaplibreMap({
  container: "map",
  style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#7db850" } }] },
  center: [CENTER.lon, CENTER.lat],
  zoom: IS_TEST ? 16.5 : AERIAL_VIEW.zoom,
  pitch: IS_TEST ? 55 : AERIAL_VIEW.pitch,
  bearing: IS_TEST ? -20 : AERIAL_VIEW.bearing,
  maxPitch: 80,
});
const stylized3D = createStylized3DLayer("stylized-3d", CENTER);

function plotCenter(): LL {
  const ring = model.valid?.ring;
  if (!ring || ring.length === 0) return CENTER;
  let lon = 0, lat = 0;
  for (const p of ring) { lon += p.lon; lat += p.lat; }
  return { lon: lon / ring.length, lat: lat / ring.length };
}

function updateCamBar(view: CameraViewId | "tour") {
  activeCamView = view;
  document.querySelectorAll<HTMLButtonElement>("#cam-bar button[data-cam]").forEach((btn) => {
    btn.classList.toggle("on", btn.dataset.cam === activeCamView);
  });
}

function cancelTour() {
  for (const id of tourTimers) window.clearTimeout(id);
  tourTimers = [];
  if (tourRaf !== null) {
    cancelAnimationFrame(tourRaf);
    tourRaf = null;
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
function startTrafficLoop() {
  if (trafficStarted || IS_TEST) return;
  trafficStarted = true;
  const t0 = performance.now();
  let lastUpdate = 0;
  function tick(now: number) {
    if (mapReady && trafficAgents.length > 0 && now - lastUpdate >= 60) {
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
function renderCityContext() {
  const scene = buildCityScene({ site, plotRing: model.valid?.ring ?? null, center: CENTER, buildingType, disabledRules });
  trafficAgents = scene.traffic;
  setData("site-grass", scene.grass);
  setData("site-roads", scene.roads);
  setData("site-crosswalks", scene.crosswalks);
  setData("site-buildings", scene.buildings);
  setData("site-trees", scene.trees);
  setData("site-props", scene.props);
  setData("site-vehicles", scene.vehicles);
  stylized3D.setCityBuildings(scene.buildings, plotCenter());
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

// ---------- site loading (reuses the loaded box while the plot stays inside it) ----------
function contains(outer: BBox, inner: BBox) {
  return outer.south <= inner.south && outer.north >= inner.north && outer.west <= inner.west && outer.east >= inner.east;
}

function ensureSite(ring: LL[]) {
  const box = bboxAround(ring, 250);
  if (siteBox && contains(siteBox, box)) return;
  siteBox = box;
  const key = bboxKey(box);
  siteStatus = "Loading site context (OSM)…";
  loadSite(box)
    .then((res) => {
      if (!siteBox || bboxKey(siteBox) !== key) return; // a newer box replaced this one
      site = res.data;
      const srcName: Record<string, string> = { network: "live Overpass", cache: "cached", memory: "cached", fallback: "offline fallback" };
      siteStatus = `${res.data.buildings.length} buildings, ${res.data.roads.length} roads (${srcName[res.source]}).`;
      renderCityContext();
      renderPanel();
    })
    .catch((err: Error) => {
      site = null;
      siteStatus = err.message;
      renderCityContext();
      renderPanel();
    });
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
    setData("envelope", envGeo);
    stylized3D.setEnvelope(envGeo);
    const selected = showDesign === "envelope" ? undefined : designs.find((x) => x.id === showDesign);
    const designScene = buildDesignScene(selected, ring);
    setData("design", designScene.extrusions);
    stylized3D.setDesign(designScene.extrusions);
    setData("plot-trees", designScene.plotTrees);
    setData("plot", { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [polyCoords(ring)] } }] });
    setData("road-lines", roadLinesFC(ring, model.roads));
    renderCityContext();
    ensureSite(ring);
  } else {
    envResult = null;
    designs = [];
    recomputeMs = 0;
    setData("envelope", empty());
    setData("design", empty());
    stylized3D.setEnvelope(empty());
    stylized3D.setDesign(empty());
    setData("plot-trees", empty());
    setData("plot", empty());
    setData("road-lines", empty());
    renderCityContext();
  }
  setData("plot-points", pointsFC(model.draft));
  setData("road-mids", edgeMidsFC(model.valid?.ring, model.roads));
  if (mapReady) map.setLayoutProperty("road-mids", "visibility", model.mode === "edit" ? "visible" : "none");
  renderPanel();
}

// ---------- panel ----------
const designHtml = (d: Design) => `
  <div class="design ${d.pass ? "pass" : "fail"}">
    <h3>${d.id}: ${d.name} <span class="verdict">${d.pass ? "PASS" : "FAIL"}</span></h3>
    <dl>
      <dt>Floors</dt><dd>${d.floors.length} floors</dd>
      <dt>Height</dt><dd>${fmt(d.heightM, 1)} m</dd>
      <dt>GFA per floor</dt><dd>${d.floors.map((f) => fmt(f.areaM2)).join(", ") || "none"} m²</dd>
      <dt>GFA total</dt><dd>${fmt(d.gfaM2)} m²</dd>
      <dt>Footprint (ground)</dt><dd>${fmt(d.footprintM2)} m²</dd>
      <dt>Open space</dt><dd>${fmt(d.openSpacePct)}% of total floor area</dd>
      <dt>FAR used</dt><dd>${d.farUsed.toFixed(2)} : 1</dd>
    </dl>
    <ul class="checks">${d.checklist
      .map((c) => `<li class="${c.pass === null ? "skip" : c.pass ? "ok" : "bad"}"><strong>${c.rule}</strong>: ${c.pass === null ? "rule off" : c.pass ? "pass" : "FAIL"}<br>required ${c.required}; actual ${c.actual}<br><span class="muted small">${c.source}</span></li>`)
      .join("")}</ul>
  </div>`;

// Source row per rule (sources/rules.md). ASSUMED rules say so instead of showing a citation.
const RULES_MD = "https://github.com/aayushhzz/massline/blob/main/sources/rules.md";
const RULE_SRC: Record<RuleId, { ids: string; status: string }> = {
  FAR: { ids: "P01", status: "VERIFIED" },
  HEIGHT_CAP: { ids: "no statutory cap in ย.9", status: "DESIGN" },
  ROAD_SETBACK: { ids: "F02–F05", status: "VERIFIED" },
  SKY_PLANE: { ids: "K01", status: "VERIFIED" },
  SIDE_REAR_SETBACK: { ids: "S01–S03", status: "VERIFIED" },
};

// One rule row: label, value with units, citation link, and the number it gives for this plot.
function ruleRow(r: RuleId, area: number | undefined, buildingType: BuildingType): string {
  const src = RULE_SRC[r];
  let value = "";
  let number = "";
  if (r === "FAR") {
    value = `${RULES.FAR_MAX} : 1`;
    number = area ? `Max floor area = ${RULES.FAR_MAX} × ${fmt(area)} m² = ${fmt(RULES.FAR_MAX * area)} m²` : "Draw a plot to see the number.";
  } else if (r === "HEIGHT_CAP") {
    value = `${RULES.HEIGHT_CAP_M} m`;
    number = `Max height = ${RULES.HEIGHT_CAP_M} m, ${Math.floor(RULES.HEIGHT_CAP_M / RULES.FLOOR_TO_FLOOR_M)} floors at ${RULES.FLOOR_TO_FLOOR_M} m each`;
  } else if (r === "ROAD_SETBACK") {
    value = "6 m from road centerline (road < 10 m), 0.1 × W from edge (10–20 m), 2 m (> 20 m); 6 m from 23 m height";
    const roads = roadWidths();
    number = roads.length
      ? roads
          .map((w) => `Road ${fmt(w, 1)} m → ${fmt(roadBaseSetback(w, 0, RULES), 1)} m from plot edge${w < 10 ? " (6.0 m from centerline)" : ""}`)
          .join("; ")
      : "No road edge marked.";
  } else if (r === "SKY_PLANE") {
    value = `${RULES.SKY_PLANE_RATIO} × (W + d)`;
    const roads = roadWidths();
    number = roads.length ? roads.map((w) => `Road ${fmt(w, 1)} m: slope ${RULES.SKY_PLANE_RATIO} × (${fmt(w, 1)} + d)`).join("; ") : "No road edge marked.";
  } else {
    value = `${RULES.SIDE_SETBACK_OPEN_LE9_M} / ${RULES.SIDE_SETBACK_OPEN_9TO23_M} / ${RULES.SIDE_SETBACK_HIGHRISE_M} m`;
    number = `Ground side setback (${buildingType}) = ${fmt(sideSetbackAt(0, buildingType, RULES), 1)} m`;
  }
  const cite = r === "HEIGHT_CAP"
    ? `<span class="tag">${src.status}</span> ${src.ids}`
    : `<a href="${RULES_MD}" target="_blank" rel="noopener">${src.ids} (${src.status})</a>`;
  return `<label class="row"><input type="checkbox" data-rule="${r}" ${disabledRules.has(r) ? "" : "checked"}> <strong>${RULE_LABEL[r]}</strong></label>
    <p class="small">Value: ${value}. Source: ${cite}.</p>
    <p class="small muted">${number}</p>`;
}

function roadWidths(): number[] {
  return roadsFor(model).map((r) => r.widthM);
}

function renderPanel() {
  const panel = $("panel");
  const activeEl = document.activeElement as HTMLInputElement | null;
  const activeEdge = activeEl?.dataset?.edge;
  const activeSelStart = activeEl && activeEdge !== undefined ? activeEl.selectionStart : null;
  const activeSelEnd = activeEl && activeEdge !== undefined ? activeEl.selectionEnd : null;

  const v = model.valid;
  const zs = zoneStatus(model, zonePolygons);
  const plotLine = v
    ? `Plot ${fmt(v.areaM2)} m², ${v.ring.length} corners.`
    : `Draw at least 3 corners. Area must be 100–50,000 m².`;
  const err = model.error
    ? `<p class="err" role="alert">${model.error}${v ? " The envelope still shows the last valid plot." : ""}</p>`
    : "";
  const roadRows = v
    ? roadsFor(model)
        .map((r) => {
          const src = prefillSource[r.edgeIndex] ?? "default (assumed)";
          return `<label class="row">Edge ${r.edgeIndex + 1} road width
            <input type="number" data-edge="${r.edgeIndex}" min="${ROAD_WIDTH_RANGE_M.min}" max="${ROAD_WIDTH_RANGE_M.max}" step="0.5" value="${r.widthM}"> m
            <span class="muted">${src}</span></label>`;
        })
        .join("")
    : "";
  const roadHint = v
    ? roadsFor(model).length
      ? roadRows
      : `<p class="muted">No road edge yet. In Edit mode, click an edge's dot to mark it as facing a road.</p>`
    : "";
  const env = envResult
    ? `<dl>
        <dt>Floors in envelope</dt><dd>${envResult.floors.length} floors</dd>
        <dt>Height of envelope</dt><dd>${fmt(envResult.heightM, 1)} m</dd>
        <dt>Max GFA (FAR used)</dt><dd>${fmt(envResult.gfaM2)} m² (${fmt(envResult.gfaM2 / (v?.areaM2 ?? 1), 2)} : 1 vs FAR ${RULES.FAR_MAX} : 1, verified P01)</dd>
        <dt>Envelope volume</dt><dd>${fmt(envResult.volumeM3)} m³</dd>
        <dt>Recompute</dt><dd>${fmt(recomputeMs, 1)} ms</dd>
      </dl>`
    : `<p class="muted">No envelope until a valid plot exists.</p>`;
  panel.innerHTML = `
    <section>
      <h2>Plot</h2>
      <p>${plotLine}</p>
      <div class="zone">
        <p class="small">Zone in use: <strong>${zs.zone ?? "none"}</strong>${zs.zone ? " (R.9, ที่ดินประเภทที่อยู่อาศัยหนาแน่นมาก)" : ""}.
          ${zoneBoundaryState === "loading" ? "Zone boundary loading." : zoneBoundaryState === "failed" ? "Zone boundary could not be loaded." : zs.auto ? "Set from the plot's location." : ""}</p>
        <label class="row small">Zone override
          <select id="zone-override">
            <option value="">Auto (from plot location)</option>
            <option value="${MODELLED_ZONE}"${model.zoneOverride === MODELLED_ZONE ? " selected" : ""}>${MODELLED_ZONE} (R.9)</option>
          </select></label>
        ${zs.outside ? `<p role="status" style="color:#8a4b00;font-weight:600">Outside modelled zone ${MODELLED_ZONE}: the plot's centre is not inside the zone boundary. The rules still run; check the zone before relying on them.</p>` : ""}
      </div>
      ${err}
      <div class="btns">
        <button id="mode-draw" class="${model.mode === "draw" ? "on" : ""}">Draw corners</button>
        <button id="mode-edit" class="${model.mode === "edit" ? "on" : ""}">Edit roads</button>
        <button id="example">Example plot</button>
        <button id="fly-in">Aerial fly-in</button>
        <button id="clear">Clear</button>
      </div>
      <p class="muted">${model.mode === "draw" ? "Click the map to add corners. Drag a corner to move it." : "Click a grey dot on an edge to mark it as a road. Drag a corner to move it."}</p>
    </section>
    <section>
      <h2>Roads</h2>
      ${roadHint}
    </section>
    <section>
      <h2>Envelope <span class="tag">VERIFIED ย.9</span></h2>
      ${env}
      <p class="muted small">Verified (rules.md): FAR ${RULES.FAR_MAX} : 1 (P01); open space ≥ ${RULES.OPEN_SPACE_MIN_OF_GFA * 100}% of total floor area (P02); road setback (F02–F05); sky plane ${RULES.SKY_PLANE_RATIO} × (W + d) (K01); boundary side setback ${RULES.SIDE_SETBACK_OPEN_LE9_M} m to 9 m, ${RULES.SIDE_SETBACK_OPEN_9TO23_M} m to 23 m, ${RULES.SIDE_SETBACK_HIGHRISE_M} m at 23 m+ (S01–S03).</p>
      <p class="muted small">Design defaults (no statutory value in ย.9): ${RULES.HEIGHT_CAP_M} m search height cap; ${RULES.FLOOR_TO_FLOOR_M} m floor-to-floor.</p>
    </section>
    <section>
      <h2>Rules <span class="tag">BMA 2556 · ย.9</span></h2>
      <label class="row">Building type
        <select id="btype">
          <option value="condo"${buildingType === "condo" ? " selected" : ""}>Condo (open walls, 2 m side)</option>
          <option value="office"${buildingType === "office" ? " selected" : ""}>Office (solid walls up to 15 m, 0.5 m side; G8 design call)</option>
        </select>
      </label>
      ${RULE_IDS.map((r) => ruleRow(r, v?.areaM2, buildingType)).join("")}
      <p class="muted small">Unticking a rule removes it from the envelope and both designs.</p>
    </section>
    <section>
      <h2>Designs <span class="tag">Concept</span></h2>
      <div class="btns">
        <button id="show-env" class="${showDesign === "envelope" ? "on" : ""}">Envelope only</button>
        <button id="show-A" class="${showDesign === "A" ? "on" : ""}">Show A</button>
        <button id="show-B" class="${showDesign === "B" ? "on" : ""}">Show B</button>
      </div>
      ${designs.length ? designs.map(designHtml).join("") : `<p class="muted">Designs appear once the plot is valid.</p>`}
    </section>
    <section>
      <h2>Site context <span class="tag">OSM</span></h2>
      <p>${siteStatus}</p>
      <div class="btns"><button id="export-site" ${site ? "" : "disabled"}>Export site as fallback GeoJSON</button></div>
      <p class="muted small">Save the download as public/site-fallback.geojson to ship it as the offline fallback.</p>
    </section>`;
  $("export-site").onclick = () => exportSite();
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
  (document.getElementById("zone-override") as HTMLSelectElement).onchange = (e) => {
    model = setZoneOverride(model, (e.target as HTMLSelectElement).value || null);
    render();
  };
  $("show-env").onclick = () => {
    showDesign = "envelope";
    render();
    if (!IS_TEST) setCameraView("aerial", 1100);
  };
  $("show-A").onclick = () => {
    showDesign = "A";
    render();
    if (!IS_TEST) setCameraView("front", 1200);
  };
  $("show-B").onclick = () => {
    showDesign = "B";
    render();
    if (!IS_TEST) setCameraView("front", 1200);
  };

  $("mode-draw").onclick = () => { model = setMode(model, "draw"); render(); };
  $("mode-edit").onclick = () => { model = setMode(model, "edit"); render(); };
  $("example").onclick = () => { loadExample(); };
  $("fly-in").onclick = () => { playAerialFlyIn(); };
  $("clear").onclick = () => { model = initModel(); prefillSource = {}; site = null; siteBox = null; siteStatus = "Draw a plot to load site context."; render(); };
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

map.on("load", () => {
  map.setLight({ anchor: "map", color: "#fff6e5", intensity: 0.55, position: [1.35, 205, 40] });
  map.setSky({
    "sky-color": "#6ec1f0",
    "horizon-color": "#d8eefc",
    "fog-color": "#cfe7f5",
    "sky-horizon-blend": 0.45,
    "horizon-fog-blend": 0.65,
    "fog-ground-blend": 0.55,
  });

  map.addSource("site-grass", { type: "geojson", data: empty() });
  map.addSource("site-roads", { type: "geojson", data: empty() });
  map.addSource("site-crosswalks", { type: "geojson", data: empty() });
  map.addSource("site-buildings", { type: "geojson", data: empty() });
  map.addSource("site-trees", { type: "geojson", data: empty() });
  map.addSource("site-props", { type: "geojson", data: empty() });
  map.addSource("site-vehicles", { type: "geojson", data: empty() });
  map.addSource("plot-trees", { type: "geojson", data: empty() });
  map.addSource("envelope", { type: "geojson", data: empty() });
  map.addSource("plot", { type: "geojson", data: empty() });
  map.addSource("design", { type: "geojson", data: empty() });
  map.addSource("road-lines", { type: "geojson", data: empty() });
  map.addSource("plot-points", { type: "geojson", data: empty() });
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

  // 4. Surrounding city buildings (rendered by Three.js stylized-3d layer; keep MapLibre layer hidden as source)
  map.addLayer({
    id: "site-buildings", type: "fill-extrusion", source: "site-buildings",
    layout: { visibility: "none" },
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-vertical-gradient": true,
      "fill-extrusion-opacity": 0.94,
    },
  });

  // 5. Polygon 3D low-poly trees (street trees, park trees, and plot courtyard trees)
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

  // 6. Subject building (Design A / B) and Envelope (rendered by Three.js stylized-3d layer)
  map.addLayer({
    id: "design", type: "fill-extrusion", source: "design",
    layout: { visibility: "none" },
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-vertical-gradient": true,
      "fill-extrusion-opacity": 0.95,
    },
  });
  map.addLayer({
    id: "envelope", type: "fill-extrusion", source: "envelope",
    layout: { visibility: "none" },
    paint: {
      "fill-extrusion-color": "#3b82c4",
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-vertical-gradient": true,
      "fill-extrusion-opacity": 0.42,
    },
  });

  // 7. World Gacha-style Three.js custom layer (flat-shaded buildings + EdgesGeometry ink outlines + Day/Dusk/Night)
  map.addLayer(stylized3D.layer);

  map.addLayer({
    id: "road-mids", type: "circle", source: "road-mids", layout: { visibility: "none" },
    paint: { "circle-radius": 8, "circle-color": ["case", ["get", "road"], "#e67e22", "#ffffff"], "circle-stroke-color": "#333", "circle-stroke-width": 1.5 },
  });
  map.addLayer({
    id: "plot-points", type: "circle", source: "plot-points",
    paint: { "circle-radius": 7, "circle-color": "#c0392b", "circle-stroke-color": "#fff", "circle-stroke-width": 2 },
  });
  mapReady = true;
  render();
  startTrafficLoop();
  // Wire World Gacha-style look & lighting toolbar (Plain + Lines / Line Art / Plain, Day / Dusk / Night, Ink)
  document.querySelectorAll<HTMLButtonElement>("#style-bar button[data-look]").forEach((btn) => {
    btn.onclick = () => {
      const next = btn.dataset.look as LookMode;
      stylized3D.setLook(next);
      document.querySelectorAll<HTMLButtonElement>("#style-bar button[data-look]").forEach((b) => {
        b.classList.toggle("on", b.dataset.look === next);
      });
    };
  });
  document.querySelectorAll<HTMLButtonElement>("#style-bar button[data-time]").forEach((btn) => {
    btn.onclick = () => {
      const next = btn.dataset.time as TimeOfDay;
      const tp = TIME_PRESETS[next];
      stylized3D.setTime(next);
      map.setPaintProperty("bg", "background-color", tp.bgColor);
      map.setSky(tp.sky);
      map.setLight({ anchor: "map", ...tp.mapLight });
      document.querySelectorAll<HTMLButtonElement>("#style-bar button[data-time]").forEach((b) => {
        b.classList.toggle("on", b.dataset.time === next);
      });
    };
  });
  const inkSlider = document.getElementById("ink-slider") as HTMLInputElement | null;
  if (inkSlider) {
    inkSlider.oninput = () => stylized3D.setLineOpacity(Number(inkSlider.value) / 100);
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
  (window as unknown as { __test: unknown }).__test = { map: () => map, model: () => model };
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
map.on("mouseleave", "plot-points", () => { if (dragIndex === null) map.getCanvas().style.cursor = ""; });
map.on("mouseenter", "road-mids", () => { if (model.mode === "edit") map.getCanvas().style.cursor = "pointer"; });
map.on("mouseleave", "road-mids", () => { map.getCanvas().style.cursor = ""; });

map.on("mousedown", "plot-points", (e: MapMouseEvent & { features?: { properties: Record<string, unknown> }[] }) => {
  e.preventDefault();
  dragIndex = Number(e.features?.[0]?.properties?.i);
  map.dragPan.disable();
  map.getCanvas().style.cursor = "grabbing";
});
map.on("mousemove", (e) => {
  if (dragIndex === null) return;
  const prev = model.valid?.ring.length ?? 0;
  model = moveVertex(model, dragIndex, { lon: e.lngLat.lng, lat: e.lngLat.lat });
  if ((model.valid?.ring.length ?? 0) !== prev) prefillSource = {};
  render();
});
map.on("mouseup", () => {
  if (dragIndex === null) return;
  dragIndex = null;
  suppressClick = true;
  map.dragPan.enable();
  map.getCanvas().style.cursor = "";
});

renderPanel();
