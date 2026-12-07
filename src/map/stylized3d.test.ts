import { describe, expect, it } from "vitest";
import type { FeatureCollection } from "geojson";
import {
  buildExtrudedBundle,
  isInForeground,
  LOOK_PRESETS,
  lonLatToLocalEN,
  makeLocalOrigin,
  ringToLocalEN,
  TIME_PRESETS,
} from "./stylized3d";
import { buildPhotorealCityLOD } from "./archGeometry";

const CENTER = { lon: 100.561, lat: 13.738 };

function boxRing(lon0: number, lat0: number, dLon: number, dLat: number): number[][] {
  return [
    [lon0, lat0],
    [lon0 + dLon, lat0],
    [lon0 + dLon, lat0 + dLat],
    [lon0, lat0 + dLat],
    [lon0, lat0],
  ];
}

describe("stylized3d geometry & presets", () => {
  it("projects lon/lat into local East/North metres around origin", () => {
    const origin = makeLocalOrigin(CENTER);
    const atOrigin = lonLatToLocalEN(CENTER, origin);
    expect(Math.abs(atOrigin.x)).toBeLessThan(1e-6);
    expect(Math.abs(atOrigin.y)).toBeLessThan(1e-6);

    // ~0.001 deg north at Bangkok (~111 m) and ~0.001 deg east (~108 m)
    const ne = lonLatToLocalEN({ lon: CENTER.lon + 0.001, lat: CENTER.lat + 0.001 }, origin);
    expect(ne.x).toBeGreaterThan(100);
    expect(ne.x).toBeLessThan(115);
    expect(ne.y).toBeGreaterThan(105);
    expect(ne.y).toBeLessThan(118);

    const ring = ringToLocalEN(boxRing(CENTER.lon, CENTER.lat, 0.0002, 0.0002), origin);
    expect(ring).toHaveLength(4);
  });

  it("merges extruded polygons into one mesh and applies foreground LOD to ink outlines", () => {
    const origin = makeLocalOrigin(CENTER);
    const fc: FeatureCollection = {
      type: "FeatureCollection",
      features: [
        // Near building (~20 m from origin -> inside 220 m foreground zone)
        {
          type: "Feature",
          properties: { base: 0, top: 24, color: "#2d5d72" },
          geometry: { type: "Polygon", coordinates: [boxRing(CENTER.lon, CENTER.lat, 0.0002, 0.0002)] },
        },
        // Far building (~450 m east -> outside 220 m foreground zone)
        {
          type: "Feature",
          properties: { base: 0, top: 18, color: "#b55c46" },
          geometry: { type: "Polygon", coordinates: [boxRing(CENTER.lon + 0.0042, CENTER.lat, 0.0002, 0.0002)] },
        },
        // Degenerate flat feature -> ignored
        {
          type: "Feature",
          properties: { base: 5, top: 5, color: "#ffffff" },
          geometry: { type: "Polygon", coordinates: [boxRing(CENTER.lon, CENTER.lat, 0.0001, 0.0001)] },
        },
      ],
    };

    const bundle = buildExtrudedBundle(fc, origin, {
      defaultColor: "#cccccc",
      focusLL: CENTER,
      foregroundRadiusM: 220,
    });

    expect(bundle.featureCount).toBe(2);
    expect(bundle.foregroundCount).toBe(1);
    expect(bundle.meshGeom).not.toBeNull();
    expect(bundle.lineGeom).not.toBeNull();
    expect(bundle.meshGeom!.attributes.position.count).toBeGreaterThan(0);
    expect(bundle.meshGeom!.attributes.normal.count).toBe(bundle.meshGeom!.attributes.position.count);
    expect(bundle.meshGeom!.attributes.color.count).toBe(bundle.meshGeom!.attributes.position.count);
    expect(bundle.lineGeom!.attributes.position.count).toBeGreaterThan(0);

    // Check foreground helper directly
    expect(isInForeground([{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 }], { x: 0, y: 0 }, 50)).toBe(true);
    expect(isInForeground([{ x: 300, y: 10 }, { x: 320, y: 10 }, { x: 320, y: 20 }], { x: 0, y: 0 }, 50)).toBe(false);

    bundle.meshGeom!.dispose();
    bundle.lineGeom!.dispose();
  });

  it("exposes all World Gacha look modes and time-of-day lighting presets", () => {
    expect(Object.keys(LOOK_PRESETS)).toEqual(["color-lines", "line-art", "plain"]);
    expect(LOOK_PRESETS["line-art"].paperClay).toBe(true);
    expect(LOOK_PRESETS["plain"].showLines).toBe(false);

    expect(Object.keys(TIME_PRESETS)).toEqual(["day", "dusk", "night"]);
    expect(TIME_PRESETS.night.designEmissiveIntensity).toBeGreaterThan(TIME_PRESETS.day.designEmissiveIntensity);
  });

  it("builds photoreal city big/small LOD buckets and foreground ink outlines in one pass", () => {
    const origin = makeLocalOrigin(CENTER);
    const fc: FeatureCollection = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { base: 0, top: 32, color: "#2d5d72" },
          geometry: { type: "Polygon", coordinates: [boxRing(CENTER.lon, CENTER.lat, 0.0002, 0.0002)] },
        },
        {
          type: "Feature",
          properties: { base: 0, top: 8, color: "#e2d5be" },
          geometry: { type: "Polygon", coordinates: [boxRing(CENTER.lon + 0.0003, CENTER.lat, 0.00015, 0.00015)] },
        },
      ],
    };

    const lod = buildPhotorealCityLOD(fc, origin, { x: 0, y: 0 }, 500, 15);
    expect(lod.big.featureCount).toBe(1);
    expect(lod.small.featureCount).toBe(1);
    expect(lod.big.buckets.glass).not.toBeNull();
    expect(lod.small.buckets.masonry).not.toBeNull();
    expect(lod.bigLines).not.toBeNull();
    expect(lod.smallLines).not.toBeNull();
    expect(lod.bigLines!.attributes.position.count).toBeGreaterThan(0);
    expect(lod.smallLines!.attributes.position.count).toBeGreaterThan(0);

    for (const g of Object.values(lod.big.buckets)) g?.dispose();
    for (const g of Object.values(lod.small.buckets)) g?.dispose();
    lod.bigLines?.dispose();
    lod.smallLines?.dispose();
  });
});
