import { describe, it, expect } from "vitest";
import { initModel, addVertex, moveVertex, translatePlot, scalePlot, toggleRoad, setRoadWidth, roadsFor, DEFAULT_ROAD_WIDTH_M, type LL } from "./model";
import { lonLatToUtm47N, utm47NToLonLat } from "../geometry/projection";

// Build a plot of width w x h metres anchored at a Bangkok point (lon/lat, via the real projection).
const origin = utm47NToLonLat({ x: 660000, y: 1520000 });
const at = (x: number, y: number): LL => utm47NToLonLat({ x: 660000 + x, y: 1520000 + y });
const rectPts = (w: number, h: number): LL[] => [at(0, 0), at(w, 0), at(w, h), at(0, h)];

function build(pts: LL[]) {
  return pts.reduce((m, p) => addVertex(m, p), initModel());
}

describe("plot model", () => {
  it("builds a valid plot from four corners and reports its area", () => {
    const m = build(rectPts(40, 30));
    expect(m.error).toBeNull();
    expect(m.valid?.areaM2).toBeCloseTo(1200, 3);
    expect(origin.lat).toBeGreaterThan(13); // sanity: Bangkok
  });

  it("an invalid edit shows an error but keeps the last valid plot", () => {
    const m = build(rectPts(40, 30));
    // Drag the top-right corner below the bottom edge so the outline crosses it (a bowtie).
    const bad = moveVertex(m, 2, at(20, -10));
    expect(bad.error).toMatch(/crosses itself/);
    expect(bad.valid).toBe(m.valid);
  });

  it("dragging back to a valid position clears the error", () => {
    const m = build(rectPts(40, 30));
    const bad = moveVertex(m, 2, at(20, -10));
    const fixed = moveVertex(bad, 2, at(40, 30));
    expect(fixed.error).toBeNull();
    expect(fixed.valid?.areaM2).toBeCloseTo(1200, 3);
  });

  it("rejects a plot outside 100-50,000 m² and keeps the last valid one", () => {
    const m = build(rectPts(40, 30));
    const tiny = moveVertex(m, 2, at(2, 2)); // quadrilateral area 70 m²
    expect(tiny.error).toMatch(/outside 100/);
    expect(tiny.valid).toBe(m.valid);
  });

  it("translates the whole plot in metres while preserving area", () => {
    const m = build(rectPts(40, 30));
    const moved = translatePlot(m, 25, -15);
    expect(moved.error).toBeNull();
    expect(moved.valid?.areaM2).toBeCloseTo(1200, 1);
    const p0 = lonLatToUtm47N(m.valid!.ring[0]);
    const p1 = lonLatToUtm47N(moved.valid!.ring[0]);
    expect(p1.x - p0.x).toBeCloseTo(25, 2);
    expect(p1.y - p0.y).toBeCloseTo(-15, 2);
  });

  it("scales the whole plot around its centroid (area scales by factor²)", () => {
    const m = build(rectPts(40, 30)); // 1200 m²
    const bigger = scalePlot(m, 1.25); // 1200 * 1.5625 = 1875 m²
    expect(bigger.error).toBeNull();
    expect(bigger.valid?.areaM2).toBeCloseTo(1875, 1);
    const smaller = scalePlot(m, 0.8); // 1200 * 0.64 = 768 m²
    expect(smaller.error).toBeNull();
    expect(smaller.valid?.areaM2).toBeCloseTo(768, 1);
  });
});

describe("roads", () => {
  it("toggling an edge sets the default width; widths outside 2-60 m are refused", () => {
    let m = build(rectPts(40, 30));
    m = toggleRoad(m, 0);
    expect(roadsFor(m)).toEqual([{ edgeIndex: 0, widthM: DEFAULT_ROAD_WIDTH_M }]);
    const bad = setRoadWidth(m, 0, 1);
    expect(bad.error).toMatch(/2–60/);
    expect(roadsFor(bad)[0].widthM).toBe(DEFAULT_ROAD_WIDTH_M);
    const ok = setRoadWidth(bad, 0, 18);
    expect(ok.error).toBeNull();
    expect(roadsFor(ok)).toEqual([{ edgeIndex: 0, widthM: 18 }]);
  });

  it("toggling twice removes the road", () => {
    const m = toggleRoad(toggleRoad(build(rectPts(40, 30)), 1), 1);
    expect(roadsFor(m)).toEqual([]);
  });

  it("adding a vertex drops the old closing-edge road flag", () => {
    let m = toggleRoad(build(rectPts(40, 30)), 3); // closing edge of the rectangle
    m = addVertex(m, at(20, 35)); // a new vertex turns that edge into an interior one
    expect(m.roads[3]).toBeUndefined();
  });

  it("road edges are metres-consistent: edge 0 of a 40 m side has length 40 m", () => {
    const m = build(rectPts(40, 30));
    const [a, b] = [m.valid!.ring[0], m.valid!.ring[1]];
    const pa = lonLatToUtm47N(a), pb = lonLatToUtm47N(b);
    expect(Math.hypot(pb.x - pa.x, pb.y - pa.y)).toBeCloseTo(40, 3);
  });
});
