import { describe, it, expect } from "vitest";
import { type Pt } from "../geometry/areas";
import { validatePlot, isSimple } from "./validate";

const rect = (w: number, h: number): Pt[] => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
];

// A9: invalid input shows an error and does not crash.
describe("A9 plot validation", () => {
  it("accepts a 40 x 30 m rectangle (1200 m²)", () => {
    const r = validatePlot(rect(40, 30));
    expect(r).toEqual({ ok: true, areaM2: 1200 });
  });

  it("rejects a self-intersecting bowtie with a message, without throwing", () => {
    const bow: Pt[] = [
      { x: 0, y: 0 },
      { x: 20, y: 20 },
      { x: 20, y: 0 },
      { x: 0, y: 20 },
    ];
    expect(isSimple(bow)).toBe(false);
    const r = validatePlot(bow);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("self_intersection");
  });

  it("rejects areas below 100 m² and above 50,000 m²", () => {
    const small = validatePlot(rect(9, 9)); // 81 m²
    const big = validatePlot(rect(300, 200)); // 60,000 m²
    expect(small.ok).toBe(false);
    expect(big.ok).toBe(false);
    if (!small.ok) expect(small.reason).toBe("area_out_of_range");
    if (!big.ok) expect(big.reason).toBe("area_out_of_range");
  });

  it("accepts the 100 m² and 50,000 m² edges", () => {
    expect(validatePlot(rect(10, 10)).ok).toBe(true);
    expect(validatePlot(rect(250, 200)).ok).toBe(true);
  });

  it("rejects fewer than 3 corners and duplicate corners", () => {
    expect(validatePlot([{ x: 0, y: 0 }, { x: 1, y: 1 }]).ok).toBe(false);
    const dup = [...rect(20, 20)];
    dup.splice(1, 0, { x: 0, y: 0 });
    expect(validatePlot(dup).ok).toBe(false);
  });

  it("accepts a concave L plot of 300 m²", () => {
    const l: Pt[] = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ]; // 300 m²
    expect(validatePlot(l)).toEqual({ ok: true, areaM2: 300 });
  });
});
