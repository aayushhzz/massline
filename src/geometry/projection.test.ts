import { describe, it, expect } from "vitest";
import { lonLatToUtm47N, utm47NToLonLat } from "./projection";

// Reference values from an independent Krueger n-series implementation (scratch script, Python stdlib).
describe("UTM 47N projection", () => {
  it("matches reference metres for Bangkok points", () => {
    const p1 = lonLatToUtm47N({ lon: 100.4913, lat: 13.75 });
    expect(p1.x).toBeCloseTo(661235.4777, 2);
    expect(p1.y).toBeCloseTo(1520576.6557, 2);
    const p2 = lonLatToUtm47N({ lon: 100.5018, lat: 13.7563 });
    expect(p2.x).toBeCloseTo(662366.5978, 2);
    expect(p2.y).toBeCloseTo(1521280.6551, 2);
  });

  it("maps the central meridian equator to the false origin", () => {
    const p = lonLatToUtm47N({ lon: 99, lat: 0 });
    expect(p.x).toBeCloseTo(500000, 6);
    expect(p.y).toBeCloseTo(0, 6);
  });

  it("round-trips lon/lat within 1e-9 degrees", () => {
    const pts = [
      { lon: 100.4913, lat: 13.75 },
      { lon: 100.6, lat: 13.6 },
      { lon: 99.2, lat: 14.1 },
    ];
    for (const ll of pts) {
      const back = utm47NToLonLat(lonLatToUtm47N(ll));
      expect(back.lon).toBeCloseTo(ll.lon, 9);
      expect(back.lat).toBeCloseTo(ll.lat, 9);
    }
  });
});
