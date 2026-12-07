import { describe, it, expect } from "vitest";
import zoneText from "../../public/zone-y9.geojson?raw";
import { centroid, autoZone, zonePolygonsFromGeoJSON, zoneStatus, setZoneOverride, MODELLED_ZONE, type ZonePolygons } from "./zone";
import { initModel, type LL } from "./model";

// Hand-computed fixtures. At latitude 0 on the central meridian (lon 99) UTM 47N gives x = 500000, y = 0.
// One degree of longitude at the equator is about 111,320 m, times k0 = 0.9996.
// Fixture square: lon 98.99..99.01 (x about 498,888..501,112 m), lat -0.01..0.01 (y about -1,112..1,112 m).
const ZONE_FC = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { LUP_ZONE: MODELLED_ZONE },
      geometry: {
        type: "Polygon",
        coordinates: [[[98.99, -0.01], [99.01, -0.01], [99.01, 0.01], [98.99, 0.01], [98.99, -0.01]]],
      },
    },
    {
      type: "Feature",
      properties: { LUP_ZONE: "ย.๘" }, // a different zone: must be ignored
      geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
    },
  ],
};
const ZONE: ZonePolygons = zonePolygonsFromGeoJSON(ZONE_FC);

// Plots as lon/lat rings.
const INSIDE_PLOT: LL[] = [
  { lon: 98.999, lat: -0.001 },
  { lon: 99.001, lat: -0.001 },
  { lon: 99.001, lat: 0.001 },
  { lon: 98.999, lat: 0.001 },
];
// Centred at lon 99.5: x about 555,637 m, well outside the square's x max of about 501,112 m.
const OUTSIDE_PLOT: LL[] = INSIDE_PLOT.map((p) => ({ lon: p.lon + 0.5, lat: p.lat }));

describe("centroid (metres)", () => {
  it("square 10 m: centre (5, 5)", () => {
    expect(centroid([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }])).toEqual({ x: 5, y: 5 });
  });
  it("triangle (0,0),(6,0),(0,3): centroid (2, 1)", () => {
    const c = centroid([{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 0, y: 3 }]);
    expect(c.x).toBeCloseTo(2, 9);
    expect(c.y).toBeCloseTo(1, 9);
  });
});

describe("zone polygons and auto zone", () => {
  it("keeps only the ย.๙ features; the centre of the fixture square is at x = 500000, y = 0", () => {
    expect(ZONE.length).toBe(1);
    const c = centroid(ZONE[0]);
    expect(c.x).toBeCloseTo(500000, 0);
    expect(c.y).toBeCloseTo(0, 0);
  });
  it("plot inside the square sets ย.๙", () => {
    expect(autoZone(INSIDE_PLOT, ZONE)).toBe(MODELLED_ZONE);
  });
  it("plot centred at lon 99.5 is outside and gets null", () => {
    expect(autoZone(OUTSIDE_PLOT, ZONE)).toBeNull();
  });
  it("the real boundary file yields ย.๙ polygons", () => {
    const polys = zonePolygonsFromGeoJSON(JSON.parse(zoneText));
    expect(polys.length).toBeGreaterThan(0);
  });
});

describe("zoneStatus and override", () => {
  const plot = (ring: LL[]) => ({ ...initModel(), valid: { ring, areaM2: 1000 } });

  it("inside plot, no override: zone ย.๙, no warning", () => {
    expect(zoneStatus(plot(INSIDE_PLOT), ZONE)).toEqual({ zone: MODELLED_ZONE, auto: MODELLED_ZONE, outside: false });
  });
  it("outside plot, no override: zone null, warning on", () => {
    expect(zoneStatus(plot(OUTSIDE_PLOT), ZONE)).toEqual({ zone: null, auto: null, outside: true });
  });
  it("outside plot with override ย.๙: zone ย.๙, warning still on (rules are not blocked)", () => {
    const m = setZoneOverride(plot(OUTSIDE_PLOT), MODELLED_ZONE);
    expect(zoneStatus(m, ZONE)).toEqual({ zone: MODELLED_ZONE, auto: null, outside: true });
  });
  it("no valid plot: nothing to check", () => {
    expect(zoneStatus(initModel(), ZONE)).toEqual({ zone: null, auto: null, outside: false });
  });
  it("setZoneOverride returns a new model and clears back to automatic", () => {
    const m = setZoneOverride(initModel(), MODELLED_ZONE);
    expect(m.zoneOverride).toBe(MODELLED_ZONE);
    expect(setZoneOverride(m, null).zoneOverride).toBeNull();
  });
});
