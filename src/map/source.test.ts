import { describe, it, expect, vi } from "vitest";
import { setSourceData } from "./source";

describe("setSourceData guard", () => {
  it("updates an existing source", () => {
    const setData = vi.fn();
    const map = { getSource: vi.fn(() => ({ setData })) };
    expect(setSourceData(map, "plot", { type: "FeatureCollection", features: [] })).toBe(true);
    expect(setData).toHaveBeenCalledTimes(1);
  });

  it("skips a missing source without throwing (the startup race)", () => {
    const map = { getSource: () => undefined };
    expect(() => setSourceData(map, "design", { type: "FeatureCollection", features: [] })).not.toThrow();
    expect(setSourceData(map, "design", {})).toBe(false);
  });
});
