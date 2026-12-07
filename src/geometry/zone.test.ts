import { describe, it, expect } from "vitest";
import { pointInPolygon } from "./zone";

// Hand-computed cases, metres.
// Square 0..10 x 0..10.
const SQUARE = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];
// L-shape: the notch is x in (4,10], y in (4,10].
const L = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 4 },
  { x: 4, y: 4 },
  { x: 4, y: 10 },
  { x: 0, y: 10 },
];

describe("pointInPolygon (metres)", () => {
  it("square: centre is inside, outside points are outside", () => {
    expect(pointInPolygon({ x: 5, y: 5 }, SQUARE)).toBe(true);
    expect(pointInPolygon({ x: 15, y: 5 }, SQUARE)).toBe(false);
    expect(pointInPolygon({ x: -1, y: 5 }, SQUARE)).toBe(false);
    expect(pointInPolygon({ x: 5, y: -3 }, SQUARE)).toBe(false);
  });

  it("closed ring gives the same answer as open ring", () => {
    const closed = [...SQUARE, SQUARE[0]];
    expect(pointInPolygon({ x: 5, y: 5 }, closed)).toBe(true);
    expect(pointInPolygon({ x: 15, y: 5 }, closed)).toBe(false);
  });

  it("L-shape: point in the notch is outside, arms are inside", () => {
    expect(pointInPolygon({ x: 7, y: 7 }, L)).toBe(false); // in the notch
    expect(pointInPolygon({ x: 2, y: 7 }, L)).toBe(true); // upper arm
    expect(pointInPolygon({ x: 7, y: 2 }, L)).toBe(true); // right arm
  });
});
