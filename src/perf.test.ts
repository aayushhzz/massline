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
    recompute(); // warm-up: first call pays module and JIT setup
    const t0 = performance.now();
    const result = recompute();
    const ms = performance.now() - t0;
    console.log(`A7 recompute: ${ms.toFixed(2)} ms`);
    expect(Number.isFinite(result)).toBe(true);
    expect(ms).toBeLessThan(50);
  });
});
