import { describe, expect, it, vi } from "vitest";
import type { Map as MaplibreMap } from "maplibre-gl";
import {
  BANGKOK_BASEMAP_PALETTES,
  applyBasemapTime,
  createBangkokMapStyle,
  setBasemapBuildingExclusion,
} from "./bangkokBasemap";

describe("bangkokBasemap", () => {
  it("includes 3D extruded openfreemap buildings in the online style", () => {
    const style = createBangkokMapStyle(false);
    expect(style.sources).toHaveProperty("openfreemap");
    const bldg = style.layers.find((l) => l.id === "bkk-buildings");
    expect(bldg).toBeDefined();
    expect(bldg?.type).toBe("fill-extrusion");
    if (bldg && "source-layer" in bldg) {
      expect(bldg["source-layer"]).toBe("building");
    }
  });

  it("omits vector tile sources and buildings in offline test mode", () => {
    const style = createBangkokMapStyle(true);
    expect(Object.keys(style.sources)).toEqual([]);
    expect(style.layers.find((l) => l.id === "bkk-buildings")).toBeUndefined();
  });

  it("updates bkk-buildings paint properties on time-of-day change", () => {
    const setPaintProperty = vi.fn();
    const fakeMap = {
      getLayer: (id: string) => (id === "bkk-buildings" ? {} : undefined),
      setPaintProperty,
    } as unknown as MaplibreMap;

    applyBasemapTime(fakeMap, "night");
    expect(setPaintProperty).toHaveBeenCalledWith(
      "bkk-buildings",
      "fill-extrusion-opacity",
      BANGKOK_BASEMAP_PALETTES.night.buildingOpacity,
    );
    expect(setPaintProperty).toHaveBeenCalledWith(
      "bkk-buildings",
      "fill-extrusion-color",
      expect.arrayContaining([BANGKOK_BASEMAP_PALETTES.night.buildingLow, BANGKOK_BASEMAP_PALETTES.night.buildingHigh]),
    );
  });

  it("sets and clears building exclusion filter for active 3D tiles", () => {
    const setFilter = vi.fn();
    const fakeMap = {
      getLayer: (id: string) => (id === "bkk-buildings" ? {} : undefined),
      setFilter,
    } as unknown as MaplibreMap;

    setBasemapBuildingExclusion(fakeMap, []);
    expect(setFilter).toHaveBeenLastCalledWith("bkk-buildings", [
      "all",
      ["!=", ["get", "hide_3d"], true],
    ]);

    setBasemapBuildingExclusion(fakeMap, [{ south: 13.7, north: 13.71, west: 100.55, east: 100.56 }]);
    const filter = setFilter.mock.calls[1][1] as unknown[];
    expect(filter[0]).toBe("all");
    expect(JSON.stringify(filter[2])).toContain("within");

    setBasemapBuildingExclusion(fakeMap, [], { lon: 100.561, lat: 13.738, radiusM: 600 });
    const circleFilter = setFilter.mock.calls[2][1] as unknown[];
    expect(circleFilter[0]).toBe("all");
    expect(JSON.stringify(circleFilter[2])).toContain("within");
  });
});
