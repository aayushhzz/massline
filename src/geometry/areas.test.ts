import { describe, it, expect } from "vitest";
import { area, perimeter, edges, signedArea, type Pt } from "./areas";

const square: Pt[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

// 10 x 10 m square with the 5 x 5 m top-right corner removed. Concave.
// Area = 100 - 25 = 75 m². Perimeter = 10 + 5 + 5 + 5 + 5 + 10 = 40 m.
const lShape: Pt[] = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 5 },
  { x: 5, y: 5 },
  { x: 5, y: 10 },
  { x: 0, y: 10 },
];

// Regular 40-gon, circumradius R = 20 m.
// Area = (n/2) R² sin(2π/n) ≈ 1251.476 m². Perimeter = 2 n R sin(π/n) ≈ 125.535 m.
const N = 40;
const R = 20;
const fortyGon: Pt[] = Array.from({ length: N }, (_, i) => {
  const t = (2 * Math.PI * i) / N;
  return { x: R * Math.cos(t), y: R * Math.sin(t) };
});

describe("polygon measures in metres", () => {
  it("unit square: area 1, perimeter 4, four edges of length 1", () => {
    expect(area(square)).toBeCloseTo(1, 12);
    expect(perimeter(square)).toBeCloseTo(4, 12);
    const es = edges(square);
    expect(es).toHaveLength(4);
    expect(es.every((e) => Math.abs(e.length - 1) < 1e-12)).toBe(true);
  });

  it("concave L plot: area 75 m², perimeter 40 m", () => {
    expect(area(lShape)).toBeCloseTo(75, 9);
    expect(perimeter(lShape)).toBeCloseTo(40, 9);
  });

  it("L plot: signed area sign is consistent for counter-clockwise input", () => {
    expect(signedArea(lShape)).toBeGreaterThan(0);
    expect(signedArea([...lShape].reverse())).toBeLessThan(0);
    expect(area([...lShape].reverse())).toBeCloseTo(75, 9);
  });

  it("40-vertex plot: area and perimeter match the closed form", () => {
    const expectedArea = (N / 2) * R * R * Math.sin((2 * Math.PI) / N); // ≈ 1251.476 m²
    const expectedPerimeter = 2 * N * R * Math.sin(Math.PI / N); // ≈ 125.535 m
    expect(area(fortyGon)).toBeCloseTo(expectedArea, 6);
    expect(perimeter(fortyGon)).toBeCloseTo(expectedPerimeter, 6);
    expect(edges(fortyGon)).toHaveLength(N);
  });

  it("accepts a closed ring (repeated first vertex) without double counting", () => {
    const closed = [...lShape, lShape[0]];
    expect(area(closed)).toBeCloseTo(75, 9);
    expect(perimeter(closed)).toBeCloseTo(40, 9);
    expect(edges(closed)).toHaveLength(6);
  });
});
