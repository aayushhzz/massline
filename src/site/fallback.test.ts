import { describe, it, expect } from "vitest";
import fallbackText from "../../public/site-fallback.geojson?raw";
import { loadSite, loadFallbackSite, bboxAround, type BBox } from "./overpass";

// The pre-baked site context (public/site-fallback.geojson) must load when the live Overpass fetch fails.
// The bbox is the one the app uses for the example plot (36 × 28 m at the map centre, 250 m margin).
const EXAMPLE_CENTRE = { lon: 100.561, lat: 13.738 };
const ring = [
  { lon: EXAMPLE_CENTRE.lon - 0.00016, lat: EXAMPLE_CENTRE.lat - 0.00013 },
  { lon: EXAMPLE_CENTRE.lon + 0.00016, lat: EXAMPLE_CENTRE.lat - 0.00013 },
  { lon: EXAMPLE_CENTRE.lon + 0.00016, lat: EXAMPLE_CENTRE.lat + 0.00013 },
  { lon: EXAMPLE_CENTRE.lon - 0.00016, lat: EXAMPLE_CENTRE.lat + 0.00013 },
];
const box: BBox = bboxAround(ring, 250);

// Fails the live request, serves the baked file for the fallback URL.
function failingOverpass(): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("overpass")) return new Response("busy", { status: 502 });
    return new Response(fallbackText, { status: 200, headers: { "content-type": "application/geo+json" } });
  }) as typeof fetch;
}

describe("pre-baked site fallback", () => {
  it("loads public/site-fallback.geojson when the live Overpass request returns 502", async () => {
    const r = await loadSite(box, { fetch: failingOverpass(), storage: null });
    expect(r.source).toBe("fallback");
    expect(r.data.buildings.length).toBeGreaterThan(0);
    expect(r.data.roads.length).toBeGreaterThan(0);
  });

  it("the baked file has building heights that are tagged, from levels, or assumed", () => {
    const gj = JSON.parse(fallbackText) as { features: { properties: { kind: string; heightSource?: string } }[] };
    const buildings = gj.features.filter((f) => f.properties.kind === "building");
    expect(buildings.length).toBeGreaterThan(0);
    for (const b of buildings) expect(["tag", "levels", "assumed"]).toContain(b.properties.heightSource);
  });

  it("loads fallback GeoJSON when static server returns application/octet-stream, and rejects text/html", async () => {
    const octetFetch = (async () => new Response(fallbackText, { status: 200, headers: { "content-type": "application/octet-stream" } })) as typeof fetch;
    const loaded = await loadFallbackSite({ fetch: octetFetch });
    expect(loaded?.buildings.length).toBeGreaterThan(0);

    const htmlFetch = (async () => new Response("<!doctype html><html></html>", { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch;
    const rejected = await loadFallbackSite({ fetch: htmlFetch });
    expect(rejected).toBeNull();
  });
});
