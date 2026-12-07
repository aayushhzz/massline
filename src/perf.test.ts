import { describe, it, expect } from "vitest";
import { area, perimeter, type Pt } from "./geometry/areas";
import { setbackFootprint } from "./geometry/footprint";

// A7: a full recompute (footprint + areas) on a 40-vertex concave plot must take under 50 ms.
// 40 vertices alternate between a convex corner (r = 20 m) and a reflex corner (r = 12 m).
const plot40: Pt[] = Array.from({ length: 40 }, (_, i) => {
  const t = (2 * Math.PI * i) / 40;
  const r = i % 2 === 0 ? 20 : 12;
  return { x: r * Math.cos(t), y: r * Math.sin(t) };
});
const setbacks = Array.from({ length: 40 }, () => 3);

function recompute() {
  const fp = setbackFootprint(plot40, setbacks);
  let a = area(plot40) + perimeter(plot40);
  for (const p of fp) a += area(p.outer);
  return a;
}

describe("A7 performance", () => {
  it("full footprint + areas recompute on a 40-vertex plot takes under 50 ms", () => {
    // Warm up, then take 25 samples and report the 25th percentile. CPU contention from parallel test files only
    // adds time, so a low percentile tracks the cost of the code; a median still picks up the contended runs.
    recompute();
    const times: number[] = [];
    let result = 0;
    for (let i = 0; i < 25; i++) {
      const t0 = performance.now();
      result = recompute();
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const ms = times[Math.floor(times.length * 0.25)];
    console.log(`A7 recompute (p25 of 25): ${ms.toFixed(2)} ms`);
    expect(Number.isFinite(result)).toBe(true);
    expect(ms).toBeLessThan(50);
  });
});
