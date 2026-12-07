import { describe, it, expect } from "vitest";
import { setbackFootprint } from "./footprint";
import { area, type Pt } from "./areas";

// Regression (A8 browser run): vertices that differ only by float noise (~1e-9 m) made polygon-clipping throw
// "Unable to complete output ring". The footprint must now compute and keep the expected area.
describe("setbackFootprint with near-duplicate vertices", () => {
  it("does not throw and matches the clean plot's footprint area", () => {
    const clean: Pt[] = [
      { x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 30 }, { x: 0, y: 30 },
    ];
    const noisy: Pt[] = [
      { x: 0, y: 0 }, { x: 40 + 1e-9, y: 0 }, { x: 40, y: 30 + 1e-9 }, { x: 0, y: 30 },
    ];
    const setbacks = [2, 3, 3, 3];
    const a = setbackFootprint(clean, setbacks).reduce((s, p) => s + area(p.outer), 0);
    const b = setbackFootprint(noisy, setbacks).reduce((s, p) => s + area(p.outer), 0);
    expect(Math.abs(a - b)).toBeLessThan(0.01);
  });
});
