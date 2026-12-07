// MapLibre scene source/layer setup, GeoJSON feature builders, and offline vector-tile extraction.
import type { CustomLayerInterface, Map as MaplibreMap } from "maplibre-gl";
import type { Feature, FeatureCollection, LineString, Point, Polygon } from "geojson";
import { RULES } from "../rules/table";
import type { EnvelopeResult } from "../envelope/envelope";
import { utm47NToLonLat } from "../geometry/projection";
import type { LL, Model } from "../state/model";
import { bboxAround, type BBox, type Building, type GreenArea, type Road, type SiteData } from "../site/overpass";

export const VECTOR_DETAIL_ZOOM = 13.0;
export const RENDER_RADIUS_M = 2500;
const VECTOR_BUILDING_CAP = 5000;
const VECTOR_ROAD_CAP = 900;
const VECTOR_GREEN_CAP = 200;

const ROAD_CLASS_MAP: Record<string, string> = {
  motorway: "motorway",
  trunk: "trunk",
  primary: "primary",
  secondary: "secondary",
  tertiary: "tertiary",
  minor: "residential",
  service: "service",
};

export const emptyFC = (): FeatureCollection => ({ type: "FeatureCollection", features: [] });

export function ringToLL(ring: { x: number; y: number }[]): LL[] {
  return ring.map((p) => {
    const ll = utm47NToLonLat(p);
    return { lon: ll.lon, lat: ll.lat };
  });
}

export const polyCoords = (ring: LL[]) => [...ring, ring[0]].map((p) => [p.lon, p.lat]);
export const midpoint = (a: LL, b: LL): LL => ({ lon: (a.lon + b.lon) / 2, lat: (a.lat + b.lat) / 2 });

export function envelopeFC(e: EnvelopeResult): FeatureCollection {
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

export function centerHandleFC(ring: LL[] | undefined): FeatureCollection<Point> {
  if (!ring || ring.length < 3) return emptyFC() as FeatureCollection<Point>;
  let lon = 0, lat = 0;
  for (const p of ring) { lon += p.lon; lat += p.lat; }
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lon / ring.length, lat / ring.length] } }],
  };
}

export function pointsFC(draft: LL[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: draft.map((p, i) => ({ type: "Feature", properties: { i }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })),
  };
}

export function edgeMidsFC(ring: LL[] | undefined, roads: Model["roads"]): FeatureCollection<Point> {
  if (!ring) return emptyFC() as FeatureCollection<Point>;
  return {
    type: "FeatureCollection",
    features: ring.map((a, i) => {
      const m = midpoint(a, ring[(i + 1) % ring.length]);
      return { type: "Feature", properties: { i, road: roads[i] !== undefined }, geometry: { type: "Point", coordinates: [m.lon, m.lat] } };
    }),
  };
}

export function roadLinesFC(ring: LL[], roads: Model["roads"]): FeatureCollection<LineString> {
  return {
    type: "FeatureCollection",
    features: Object.keys(roads).map(Number).filter((i) => i < ring.length).map((i) => ({
      type: "Feature",
      properties: { i },
      geometry: { type: "LineString", coordinates: [[ring[i].lon, ring[i].lat], [ring[(i + 1) % ring.length].lon, ring[(i + 1) % ring.length].lat]] },
    })),
  };
}

// Extract decoded offline vector-tile buildings, roads, and parks within RENDER_RADIUS_M of the camera
// so the city renders in the stylized-3D + city3D look with zero network API calls.
export function queryOpenFreeMapSite(
  map: MaplibreMap,
  center: LL,
  existingBuildingKeys: Set<string>,
  excludeRoadBoxes: BBox[],
  isTest: boolean,
  mapReady: boolean,
): { site: SiteData; box: BBox } | null {
  if (isTest || !mapReady || map.getZoom() < VECTOR_DETAIL_ZOOM || !map.getSource("openfreemap")) return null;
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

export function addSceneSourcesAndLayers(map: MaplibreMap, stylizedLayer: CustomLayerInterface): void {
  const geojsonSources = [
    "site-grass",
    "site-roads",
    "site-crosswalks",
    "site-trees",
    "site-props",
    "site-vehicles",
    "plot-trees",
    "plot",
    "road-lines",
    "plot-points",
    "plot-center-handle",
    "road-mids",
  ];
  for (const id of geojsonSources) {
    map.addSource(id, { type: "geojson", data: emptyFC() });
  }

  // 1. Grass, parks, and landscaped plot ground (low 3D turf pad)
  map.addLayer({
    id: "site-grass",
    type: "fill-extrusion",
    source: "site-grass",
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-opacity": 0.92,
    },
  });

  // 2. Multi-layer city roads: sidewalk curb casing, slate asphalt, dashed centerline
  map.addLayer({
    id: "site-roads-casing",
    type: "line",
    source: "site-roads",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": "#cfcac0",
      "line-width": ["interpolate", ["exponential", 2], ["zoom"], 14, 2, 16.5, ["+", ["*", ["get", "widthM"], 1.35], 4], 19, ["+", ["*", ["get", "widthM"], 7.5], 18]],
    },
  });
  map.addLayer({
    id: "site-roads",
    type: "line",
    source: "site-roads",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": "#454952",
      "line-width": ["interpolate", ["exponential", 2], ["zoom"], 14, 1.5, 16.5, ["*", ["get", "widthM"], 1.35], 19, ["*", ["get", "widthM"], 7.5]],
    },
  });
  map.addLayer({
    id: "site-roads-centerline",
    type: "line",
    source: "site-roads",
    filter: [">=", ["get", "widthM"], 7],
    paint: {
      "line-color": "#ead68c",
      "line-width": 1.2,
      "line-dasharray": [2, 2.5],
      "line-opacity": 0.75,
    },
  });
  map.addLayer({
    id: "site-crosswalks",
    type: "fill-extrusion",
    source: "site-crosswalks",
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-opacity": 0.92,
    },
  });
  map.addLayer({
    id: "site-vehicles",
    type: "fill-extrusion",
    source: "site-vehicles",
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
  for (const id of ["site-trees", "site-props", "plot-trees"] as const) {
    map.addLayer({
      id,
      type: "fill-extrusion",
      source: id,
      paint: {
        "fill-extrusion-color": ["get", "color"],
        "fill-extrusion-height": ["get", "top"],
        "fill-extrusion-base": ["get", "base"],
        "fill-extrusion-vertical-gradient": true,
        "fill-extrusion-opacity": 0.96,
      },
    });
  }

  // 5. Three.js custom layer (photoreal PBR city buildings, subject design, frosted envelope, ink outlines, cached shadows)
  map.addLayer(stylizedLayer);

  map.addLayer({
    id: "road-mids",
    type: "circle",
    source: "road-mids",
    layout: { visibility: "none" },
    paint: {
      "circle-radius": 8,
      "circle-color": ["case", ["get", "road"], "#e67e22", "#ffffff"],
      "circle-stroke-color": "#333",
      "circle-stroke-width": 1.5,
    },
  });
  map.addLayer({
    id: "plot-points",
    type: "circle",
    source: "plot-points",
    paint: { "circle-radius": 7, "circle-color": "#c0392b", "circle-stroke-color": "#fff", "circle-stroke-width": 2 },
  });
  map.addLayer({
    id: "plot-center-handle",
    type: "circle",
    source: "plot-center-handle",
    paint: { "circle-radius": 9, "circle-color": "#f09d51", "circle-opacity": 0.9, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 },
  });
}
