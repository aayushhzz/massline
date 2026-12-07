import { describe, it, expect } from "vitest";
import { buildCityScene, buildDesignScene, buildTrafficFC, buildTreeFeatures } from "./city3d";
import { lonLatToUtm47N, utm47NToLonLat } from "../geometry/projection";
import { area as polyArea } from "../geometry/areas";
import { generateDesigns } from "../designs/designs";
import { RULES } from "../rules/table";
import type { RuleId } from "../envelope/envelope";

const CENTER = { lon: 100.561, lat: 13.738 };

describe("city3d polygon 3D scene", () => {
  it("builds low-poly 3D trees with a trunk and 3 canopy tiers", () => {
    const fc = buildTreeFeatures([{ pt: lonLatToUtm47N(CENTER), heightM: 8, radiusM: 2.5 }]);
    expect(fc.features).toHaveLength(4);
    expect(fc.features[0].properties?.kind).toBe("trunk");
    expect(fc.features[0].properties?.base).toBe(0);
    expect(fc.features[1].properties?.kind).toBe("canopy");
    expect(fc.features[3].properties?.top).toBeCloseTo(8, 6);
  });

  it("generates procedural city buildings, roads, grass, and trees when site is null", () => {
    const c = lonLatToUtm47N(CENTER);
    const plotRing = [
      { x: c.x - 18, y: c.y - 14 },
      { x: c.x + 18, y: c.y - 14 },
      { x: c.x + 18, y: c.y + 14 },
      { x: c.x - 18, y: c.y + 14 },
    ].map(utm47NToLonLat);

    const scene = buildCityScene({ site: null, plotRing, center: CENTER });
    expect(scene.buildings.features.length).toBeGreaterThan(10);
    expect(scene.roads.features.length).toBeGreaterThan(6);
    expect(scene.grass.features.length).toBeGreaterThan(1);
    expect(scene.trees.features.length).toBeGreaterThan(10);
    // Every road carries a positive numeric widthM for multi-lane rendering
    expect(scene.roads.features.every((r) => typeof r.properties?.widthM === "number" && r.properties.widthM > 0)).toBe(true);
  });

  it("builds subject design with floor slabs, rooftop crown, and plot courtyard trees", () => {
    const c = lonLatToUtm47N(CENTER);
    const metres = [
      { x: c.x - 18, y: c.y - 14 },
      { x: c.x + 18, y: c.y - 14 },
      { x: c.x + 18, y: c.y + 14 },
      { x: c.x - 18, y: c.y + 14 },
    ];
    const plotRing = metres.map(utm47NToLonLat);
    const { designs } = generateDesigns(metres, [{ edgeIndex: 0, widthM: 12 }], "condo", RULES);
    const designA = designs.find((d) => d.id === "A");
    expect(designA).toBeDefined();

    const { extrusions, plotTrees } = buildDesignScene(designA, plotRing);
    // Each floor has facade + slab, plus a rooftop crown
    expect(extrusions.features.length).toBeGreaterThan(designA!.floors.length * 2);
    expect(plotTrees.features.length).toBeGreaterThan(0);
  });

  it("animates traffic vehicles along roads over elapsed time", () => {
    const scene = buildCityScene({ site: null, plotRing: null, center: CENTER });
    expect(scene.traffic.length).toBeGreaterThan(5);
    const frame0 = buildTrafficFC(scene.traffic, 0);
    const frame2 = buildTrafficFC(scene.traffic, 2);
    expect(frame0.features.length).toBe(frame2.features.length);
    expect(frame0.features[0].geometry.coordinates).not.toEqual(frame2.features[0].geometry.coordinates);
  });

  it("enforces Bangkok Zone ย.9 height cap and stepped setbacks on surrounding buildings", () => {
    const c = lonLatToUtm47N(CENTER);
    // Place a 50m x 40m high-rise parcel requesting 120 m next to a 12 m road
    const bPts = [
      { x: c.x + 60, y: c.y - 20 },
      { x: c.x + 110, y: c.y - 20 },
      { x: c.x + 110, y: c.y + 20 },
      { x: c.x + 60, y: c.y + 20 },
    ];
    const site = {
      buildings: [{ kind: "building" as const, coords: [...bPts, bPts[0]].map(utm47NToLonLat), heightM: 120, heightSource: "tag" as const }],
      roads: [{
        kind: "road" as const,
        coords: [{ x: c.x + 50, y: c.y - 50 }, { x: c.x + 50, y: c.y + 50 }].map(utm47NToLonLat),
        name: "Test Soi",
        widthM: 12,
        widthSource: "tag" as const,
        highway: "secondary",
      }],
    };

    const compliant = buildCityScene({ site, plotRing: null, center: CENTER, buildingType: "condo" });
    // Every building feature obeys HEIGHT_CAP_M (80 m) + optional 2.2 m rooftop crown
    const maxTop = Math.max(...compliant.buildings.features.map((f) => Number(f.properties?.top ?? 0)));
    expect(maxTop).toBeLessThanOrEqual(RULES.HEIGHT_CAP_M + 2.5);

    // Inspect floor plates of our test building (near c.x + 85): upper floor above 9 m / 23 m is narrower than ground floor
    const nearFeats = compliant.buildings.features.filter((f) => {
      const ring = f.geometry.coordinates[0];
      const p = lonLatToUtm47N({ lon: ring[0][0], lat: ring[0][1] });
      return Math.hypot(p.x - (c.x + 85), p.y - c.y) < 40 && Number(f.properties?.top ?? 0) > 1;
    });
    const ground = nearFeats.find((f) => Number(f.properties?.base ?? 0) < 1 && Number(f.properties?.top ?? 0) <= 3.5);
    const upper = nearFeats.find((f) => Number(f.properties?.base ?? 0) >= 12);
    expect(ground).toBeDefined();
    expect(upper).toBeDefined();
    const gArea = polyArea(ground!.geometry.coordinates[0].slice(0, -1).map(([lon, lat]) => lonLatToUtm47N({ lon, lat })));
    const uArea = polyArea(upper!.geometry.coordinates[0].slice(0, -1).map(([lon, lat]) => lonLatToUtm47N({ lon, lat })));
    expect(uArea).toBeLessThan(gArea);

    // Turning off setbacks + sky plane keeps the upper floor plate larger than the compliant stepped plate
    const noSetbacks = new Set<RuleId>(["SIDE_REAR_SETBACK", "ROAD_SETBACK", "SKY_PLANE"]);
    const relaxed = buildCityScene({ site, plotRing: null, center: CENTER, buildingType: "condo", disabledRules: noSetbacks });
    const relaxedNear = relaxed.buildings.features.filter((f) => {
      const ring = f.geometry.coordinates[0];
      const p = lonLatToUtm47N({ lon: ring[0][0], lat: ring[0][1] });
      return Math.hypot(p.x - (c.x + 85), p.y - c.y) < 40 && Number(f.properties?.top ?? 0) > 1;
    });
    const rUpper = relaxedNear.find((f) => Number(f.properties?.base ?? 0) >= 12);
    expect(rUpper).toBeDefined();
    const rUpperArea = polyArea(rUpper!.geometry.coordinates[0].slice(0, -1).map(([lon, lat]) => lonLatToUtm47N({ lon, lat })));
    expect(rUpperArea).toBeGreaterThan(uArea);
  });

  it("randomizes procedural city by seed while staying deterministic for the same seed", () => {
    const a1 = buildCityScene({ site: null, plotRing: null, center: CENTER, seed: 101 });
    const a2 = buildCityScene({ site: null, plotRing: null, center: CENTER, seed: 101 });
    const b1 = buildCityScene({ site: null, plotRing: null, center: CENTER, seed: 202 });
    expect(a1.buildings.features).toEqual(a2.buildings.features);
    expect(a1.buildings.features).not.toEqual(b1.buildings.features);
  });

  it("preserveRealContext keeps true Bangkok skyscraper heights, BTS viaducts, water, and skips overlapping plot buildings", () => {
    const c = lonLatToUtm47N(CENTER);
    const towerPts = [
      { x: c.x + 80, y: c.y - 15 },
      { x: c.x + 115, y: c.y - 15 },
      { x: c.x + 115, y: c.y + 15 },
      { x: c.x + 80, y: c.y + 15 },
    ];
    const plotPts = [
      { x: c.x - 18, y: c.y - 14 },
      { x: c.x + 18, y: c.y - 14 },
      { x: c.x + 18, y: c.y + 14 },
      { x: c.x - 18, y: c.y + 14 },
    ];
    const site = {
      buildings: [
        { kind: "building" as const, coords: [...towerPts, towerPts[0]].map(utm47NToLonLat), heightM: 165, heightSource: "tag" as const, name: "Interchange 21" },
        { kind: "building" as const, coords: [...plotPts, plotPts[0]].map(utm47NToLonLat), heightM: 24, heightSource: "tag" as const },
      ],
      roads: [{
        kind: "road" as const,
        coords: [{ x: c.x - 50, y: c.y + 40 }, { x: c.x + 150, y: c.y + 40 }].map(utm47NToLonLat),
        name: "Sukhumvit Road",
        widthM: 30,
        widthSource: "tag" as const,
        highway: "primary",
      }],
      elevatedRails: [{
        kind: "rail" as const,
        coords: [{ x: c.x - 50, y: c.y + 40 }, { x: c.x + 150, y: c.y + 40 }].map(utm47NToLonLat),
        name: "BTS Sukhumvit Line",
        layer: 3,
      }],
      waters: [{
        kind: "water" as const,
        coords: [
          { x: c.x - 80, y: c.y - 80 },
          { x: c.x - 50, y: c.y - 80 },
          { x: c.x - 50, y: c.y - 50 },
          { x: c.x - 80, y: c.y - 50 },
        ].map(utm47NToLonLat),
        name: "Park Pond",
      }],
    };
    const scene = buildCityScene({ site, plotRing: plotPts.map(utm47NToLonLat), center: CENTER, preserveRealContext: true });
    // True 165m height preserved (not capped at 80m), no fake grid roads added
    const maxTop = Math.max(...scene.buildings.features.map((f) => Number(f.properties?.top ?? 0)));
    expect(maxTop).toBeGreaterThanOrEqual(165);
    expect(scene.roads.features).toHaveLength(1);
    expect(scene.elevatedRails.features).toHaveLength(1);
    expect(scene.waters.features).toHaveLength(1);
    // Building overlapping the drawn plot was skipped (only the 165m tower's podium/shaft/crown remain)
    expect(scene.buildings.features.length).toBeLessThanOrEqual(3);
  });
});
