// Real Bangkok city-wide basemap & 3D horizon buildings via OpenFreeMap (open-source, zero API key).
// Uses OpenMapTiles vector tiles from https://tiles.openfreemap.org/planet for all of Bangkok:
// Chao Phraya River, khlongs, parks, roads, transit lines, and 3D extruded buildings (render_height).
import type { StyleSpecification, Map as MaplibreMap } from "maplibre-gl";
import { TIME_PRESETS, type TimeOfDay } from "./stylized3d";

export const OPENFREEMAP_TILEJSON = "https://tiles.openfreemap.org/planet";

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
    buildingOpacity: 0.92,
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
    buildingLow: "#6b5b5a",
    buildingMid: "#5b5561",
    buildingHigh: "#525e73",
    buildingOpacity: 0.92,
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
    buildingLow: "#222d42",
    buildingMid: "#283750",
    buildingHigh: "#314666",
    buildingOpacity: 0.94,
  },
};

export function createBangkokMapStyle(offlineOnly = false): StyleSpecification {
  const p = BANGKOK_BASEMAP_PALETTES.day;
  if (offlineOnly) {
    return {
      version: 8,
      sources: {},
      layers: [{ id: "bg", type: "background", paint: { "background-color": TIME_PRESETS.day.bgColor } }],
    };
  }

  return {
    version: 8,
    sources: {
      openfreemap: {
        type: "vector",
        url: OPENFREEMAP_TILEJSON,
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
    ],
  };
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
}
