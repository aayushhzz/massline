// Real Bangkok city-wide basemap & 3D horizon buildings via OpenFreeMap (open-source, zero API key).
// Uses OpenMapTiles vector tiles from https://tiles.openfreemap.org/planet for all of Bangkok:
// Chao Phraya River, khlongs, parks, roads, transit lines, and 3D extruded buildings (render_height).
import type { StyleSpecification, Map as MaplibreMap, FilterSpecification, ExpressionSpecification } from "maplibre-gl";
import type { BBox } from "../site/overpass";
import { TIME_PRESETS, type TimeOfDay } from "./stylized3d";

export const OPENFREEMAP_TILEJSON = "https://tiles.openfreemap.org/planet";
export const BANGKOK_OFFLINE_BOUNDS: [number, number, number, number] = [100.48, 13.68, 100.65, 13.82];

function offlineTilesTemplate(): string {
  const base = typeof import.meta !== "undefined" && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : "/";
  const origin = typeof location !== "undefined" ? location.origin : "";
  return `${origin}${base}tiles/{z}/{x}/{y}.pbf`;
}

export interface BasemapPalette {
  bg: string;
  park: string;
  water: string;
  roadCasing: string;
  roadMinor: string;
  roadMajor: string;
  roadMotorway: string;
  rail: string;
  buildingLow: string;
  buildingMid: string;
  buildingHigh: string;
  buildingOpacity: number;
}

export const BANGKOK_BASEMAP_PALETTES: Record<TimeOfDay, BasemapPalette> = {
  day: {
    bg: "#dfd9cc",
    park: "#b9cfa6",
    water: "#7eb4c7",
    roadCasing: "#c2bbb0",
    roadMinor: "#ece8df",
    roadMajor: "#f3e5c3",
    roadMotorway: "#e8c488",
    rail: "#88919b",
    buildingLow: "#dcd5c8",
    buildingMid: "#c9c4b9",
    buildingHigh: "#9db0be",
    buildingOpacity: 1,
  },
  dusk: {
    bg: "#584847",
    park: "#465645",
    water: "#3d5568",
    roadCasing: "#3e3437",
    roadMinor: "#6b5a58",
    roadMajor: "#8a6d59",
    roadMotorway: "#a37856",
    rail: "#646c78",
    buildingLow: "#b59d8d",
    buildingMid: "#a6958e",
    buildingHigh: "#928d96",
    buildingOpacity: 1,
  },
  night: {
    bg: "#141d2e",
    park: "#172924",
    water: "#0e2236",
    roadCasing: "#0e1522",
    roadMinor: "#222e42",
    roadMajor: "#33425c",
    roadMotorway: "#4a5368",
    rail: "#3c4b64",
    buildingLow: "#2e3d56",
    buildingMid: "#3a4d6b",
    buildingHigh: "#486082",
    buildingOpacity: 1,
  },
};

const BASE_BUILDING_FILTER: FilterSpecification = [
  "all",
  ["!=", ["get", "hide_3d"], true],
];

export function createBangkokMapStyle(offlineOnly = false): StyleSpecification {
  const p = BANGKOK_BASEMAP_PALETTES.night;
  if (offlineOnly) {
    return {
      version: 8,
      sources: {},
      layers: [{ id: "bg", type: "background", paint: { "background-color": TIME_PRESETS.night.bgColor } }],
    };
  }

  return {
    version: 8,
    sources: {
      openfreemap: {
        type: "vector",
        tiles: [offlineTilesTemplate()],
        minzoom: 14,
        maxzoom: 14,
        bounds: BANGKOK_OFFLINE_BOUNDS,
        attribution: "© OpenFreeMap · © OpenStreetMap contributors",
      },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": p.bg } },
      {
        id: "bkk-park",
        type: "fill",
        source: "openfreemap",
        "source-layer": "park",
        paint: { "fill-color": p.park, "fill-opacity": 0.85 },
      },
      {
        id: "bkk-landcover-green",
        type: "fill",
        source: "openfreemap",
        "source-layer": "landcover",
        filter: ["in", ["get", "class"], ["literal", ["grass", "wood", "park"]]],
        paint: { "fill-color": p.park, "fill-opacity": 0.72 },
      },
      {
        id: "bkk-water",
        type: "fill",
        source: "openfreemap",
        "source-layer": "water",
        paint: { "fill-color": p.water },
      },
      {
        id: "bkk-waterway",
        type: "line",
        source: "openfreemap",
        "source-layer": "waterway",
        paint: { "line-color": p.water, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 1.5, 16, 6] },
      },
      {
        id: "bkk-road-casing",
        type: "line",
        source: "openfreemap",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": p.roadCasing,
          "line-width": [
            "interpolate", ["exponential", 1.6], ["zoom"],
            12, ["match", ["get", "class"], ["motorway", "trunk", "primary"], 3.5, ["secondary", "tertiary"], 2.2, 1.0],
            16, ["match", ["get", "class"], ["motorway", "trunk"], 18, "primary", 15, ["secondary", "tertiary"], 10, 5.5],
            18, ["match", ["get", "class"], ["motorway", "trunk"], 32, "primary", 28, ["secondary", "tertiary"], 18, 10],
          ],
        },
      },
      {
        id: "bkk-road-minor",
        type: "line",
        source: "openfreemap",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["minor", "service", "tertiary"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": p.roadMinor,
          "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 12, 0.8, 16, 4.2, 18, 8.2],
        },
      },
      {
        id: "bkk-road-major",
        type: "line",
        source: "openfreemap",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["primary", "secondary"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": p.roadMajor,
          "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 12, 2.2, 16, 12, 18, 22],
        },
      },
      {
        id: "bkk-road-motorway",
        type: "line",
        source: "openfreemap",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": p.roadMotorway,
          "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 12, 2.8, 16, 15, 18, 26],
        },
      },
      {
        id: "bkk-rail",
        type: "line",
        source: "openfreemap",
        "source-layer": "transportation",
        filter: ["==", ["get", "class"], "rail"],
        paint: {
          "line-color": p.rail,
          "line-width": ["interpolate", ["linear"], ["zoom"], 12, 1.2, 16, 3.5],
          "line-dasharray": [2, 1.2],
        },
      },
      {
        id: "bkk-buildings",
        type: "fill-extrusion",
        source: "openfreemap",
        "source-layer": "building",
        minzoom: 13,
        layout: { visibility: "none" },
        filter: BASE_BUILDING_FILTER,
        paint: {
          "fill-extrusion-color": buildingColorExpr(p),
          "fill-extrusion-height": ["min", ["coalesce", ["get", "render_height"], 10], 80],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": p.buildingOpacity,
          "fill-extrusion-vertical-gradient": true,
        },
      },
    ],
  };
}

function buildingColorExpr(p: BasemapPalette): ExpressionSpecification {
  return [
    "step",
    ["coalesce", ["get", "render_height"], 10],
    p.buildingLow,
    18,
    p.buildingMid,
    55,
    p.buildingHigh,
  ];
}

export function setBasemapBuildingExclusion(
  map: MaplibreMap,
  boxes: BBox[],
  circle?: { lon: number; lat: number; radiusM: number },
) {
  if (!map.getLayer("bkk-buildings")) return;
  if (boxes.length === 0 && !circle) {
    map.setFilter("bkk-buildings", BASE_BUILDING_FILTER);
    return;
  }
  const polys: number[][][][] = boxes.map((b) => [[
    [b.west, b.south],
    [b.east, b.south],
    [b.east, b.north],
    [b.west, b.north],
    [b.west, b.south],
  ]]);
  if (circle && circle.radiusM > 0) {
    const steps = 24;
    const dLat = circle.radiusM / 111_320;
    const dLon = circle.radiusM / (111_320 * Math.cos((circle.lat * Math.PI) / 180));
    const ring: number[][] = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      ring.push([circle.lon + Math.cos(a) * dLon, circle.lat + Math.sin(a) * dLat]);
    }
    polys.push([ring]);
  }
  const geom = polys.length === 1
    ? { type: "Polygon" as const, coordinates: polys[0] }
    : { type: "MultiPolygon" as const, coordinates: polys };
  const feature = {
    type: "Feature" as const,
    properties: {},
    geometry: geom,
  };
  map.setFilter("bkk-buildings", ["all", BASE_BUILDING_FILTER, ["!", ["within", feature]]] as unknown as FilterSpecification);
}

export function applyBasemapTime(map: MaplibreMap, time: TimeOfDay) {
  const p = BANGKOK_BASEMAP_PALETTES[time];
  if (map.getLayer("bg")) map.setPaintProperty("bg", "background-color", p.bg);
  if (map.getLayer("bkk-park")) map.setPaintProperty("bkk-park", "fill-color", p.park);
  if (map.getLayer("bkk-landcover-green")) map.setPaintProperty("bkk-landcover-green", "fill-color", p.park);
  if (map.getLayer("bkk-water")) map.setPaintProperty("bkk-water", "fill-color", p.water);
  if (map.getLayer("bkk-waterway")) map.setPaintProperty("bkk-waterway", "line-color", p.water);
  if (map.getLayer("bkk-road-casing")) map.setPaintProperty("bkk-road-casing", "line-color", p.roadCasing);
  if (map.getLayer("bkk-road-minor")) map.setPaintProperty("bkk-road-minor", "line-color", p.roadMinor);
  if (map.getLayer("bkk-road-major")) map.setPaintProperty("bkk-road-major", "line-color", p.roadMajor);
  if (map.getLayer("bkk-road-motorway")) map.setPaintProperty("bkk-road-motorway", "line-color", p.roadMotorway);
  if (map.getLayer("bkk-rail")) map.setPaintProperty("bkk-rail", "line-color", p.rail);
  if (map.getLayer("bkk-buildings")) {
    map.setPaintProperty("bkk-buildings", "fill-extrusion-color", buildingColorExpr(p));
    map.setPaintProperty("bkk-buildings", "fill-extrusion-opacity", p.buildingOpacity);
  }
}
