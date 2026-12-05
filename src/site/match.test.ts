import { describe, it, expect } from "vitest";
import { nearestRoad, distToPolylineM } from "./match";
import { utm47NToLonLat } from "../geometry/projection";
import { type Road } from "./overpass";

// Points in metres, converted to lon/lat through the real projection.
const ll = (x: number, y: number) => utm47NToLonLat({ x: 660000 + x, y: 1520000 + y });

const road = (name: string, pts: [number, number][], widthM: number | null): Road => ({
  kind: "road",
  coords: pts.map(([x, y]) => ll(x, y)),
  name,
  widthM,
  widthSource: widthM == null ? "unknown" : "tag",
});

describe("OSM road matching", () => {
  it("distance from a point to a straight road is the perpendicular distance in metres", () => {
    const r = road("A", [[0, 0], [100, 0]], 8);
    expect(distToPolylineM(ll(50, 5), r.coords)).toBeCloseTo(5, 2);
  });

  it("matches the road within 15 m and returns its width", () => {
    const roads = [road("far", [[0, 100], [100, 100]], 20), road("near", [[0, 0], [100, 0]], 8)];
    const hit = nearestRoad(roads, ll(50, 10));
    expect(hit?.name).toBe("near");
    expect(hit?.widthM).toBe(8);
  });

  it("returns null when no road is within 15 m", () => {
    expect(nearestRoad([road("A", [[0, 0], [100, 0]], 8)], ll(50, 40))).toBeNull();
  });
});
