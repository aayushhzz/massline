import { describe, it, expect } from "vitest";
import md from "../../sources/rules.md?raw";
import { VERIFIED_RULES } from "./table";

// A1: every VERIFIED value in the table matches its row in sources/rules.md.
const row = (id: string) => md.split("\n").find((l: string) => l.startsWith(`| ${id} |`)) ?? "";

describe("A1: VERIFIED_RULES match sources/rules.md", () => {
  it("P01 FAR is 7 : 1", () => {
    expect(VERIFIED_RULES.FAR_MAX).toBe(7);
    expect(row("P01")).toContain("7 : 1");
    expect(row("P01")).toContain("VERIFIED");
  });

  it("P02/P03 open space is 4.5% of total floor area, 50% permeable", () => {
    expect(VERIFIED_RULES.OPEN_SPACE_MIN_OF_GFA).toBe(0.045);
    expect(row("P02")).toContain("4.5 %");
    expect(row("P02")).toContain("50 %");
    expect(row("P03")).toContain("total building floor area");
    expect(VERIFIED_RULES.OPEN_SPACE_PERMEABLE_SHARE).toBe(0.5);
  });

  it("S01 / S02 / S03 side setbacks are 2 m, 3 m and 6 m", () => {
    expect(VERIFIED_RULES.SIDE_SETBACK_OPEN_LE9_M).toBe(2);
    expect(row("S01")).toContain("**2.0 m**");
    expect(VERIFIED_RULES.SIDE_SETBACK_OPEN_9TO23_M).toBe(3);
    expect(row("S02")).toContain("**3.0 m**");
    expect(VERIFIED_RULES.SIDE_SETBACK_HIGHRISE_M).toBe(6);
    expect(row("S03")).toContain("**6.00 m**");
  });

  it("D02 high-rise threshold is 23.00 m", () => {
    expect(VERIFIED_RULES.HIGH_RISE_HEIGHT_M).toBe(23);
    expect(row("D02")).toContain("23.00 m");
  });

  it("§5.2 solid-wall reduction: 0.5 m up to 15 m (paraphrase, G8 open)", () => {
    expect(VERIFIED_RULES.SOLID_WALL_SETBACK_M).toBe(0.5);
    expect(VERIFIED_RULES.SOLID_WALL_MAX_HEIGHT_M).toBe(15);
    expect(md).toContain("at least **0.5 m** from the boundary (buildings up to 15 m)");
    expect(md).toContain("G8");
  });

  it("F02–F05 road setbacks and K01 sky-plane ratio match rules.md", () => {
    expect(VERIFIED_RULES.ROAD_CENTRE_LT10_M).toBe(6);
    expect(row("F02")).toContain("6 m from road centreline");
    expect(VERIFIED_RULES.ROAD_10_20_FRACTION).toBe(0.1);
    expect(row("F03")).toContain("1/10 of road width");
    expect(VERIFIED_RULES.ROAD_GT20_M).toBe(2);
    expect(row("F04")).toContain("**2 m**");
    expect(VERIFIED_RULES.ROAD_HIGHRISE_M).toBe(6);
    expect(row("F05")).toContain("**6.00 m**");
    expect(VERIFIED_RULES.SKY_PLANE_RATIO).toBe(2);
    expect(row("K01")).toContain("2 × (W + d)");
  });

  it("no table key claims a VERIFIED value that rules.md does not have", () => {
    // Keys that carry a value are all covered above. This guards against a new unverified key sneaking in here.
    expect(Object.keys(VERIFIED_RULES).sort()).toEqual([
      "FAR_MAX",
      "HIGH_RISE_HEIGHT_M",
      "OPEN_SPACE_MIN_OF_GFA",
      "OPEN_SPACE_PERMEABLE_SHARE",
      "ROAD_10_20_FRACTION",
      "ROAD_CENTRE_LT10_M",
      "ROAD_GT20_M",
      "ROAD_HIGHRISE_M",
      "SIDE_SETBACK_HIGHRISE_M",
      "SIDE_SETBACK_OPEN_9TO23_M",
      "SIDE_SETBACK_OPEN_LE9_M",
      "SKY_PLANE_RATIO",
      "SOLID_WALL_MAX_HEIGHT_M",
      "SOLID_WALL_SETBACK_M",
    ]);
  });
});
