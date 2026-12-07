import { describe, it, expect, vi } from "vitest";
import { parseOverpass, toGeoJSON, fromGeoJSON, bboxAround, overpassQuery, loadSite, OSM_LEVEL_HEIGHT_M, tileGrid, tileOf, tileBox, clipToBox, type Building, type SiteData } from "./overpass";

// Hand-written fixture in Overpass `out geom` shape. It is NOT real OSM data.
const fixture = {
  elements: [
    {
      type: "way",
      tags: { building: "yes", height: "45 m" },
      geometry: [{ lat: 13.738, lon: 100.56 }, { lat: 13.738, lon: 100.561 }, { lat: 13.739, lon: 100.561 }, { lat: 13.738, lon: 100.56 }],
    },
    {
      type: "way",
      tags: { building: "yes", "building:levels": "5" },
      geometry: [{ lat: 13.74, lon: 100.56 }, { lat: 13.74, lon: 100.561 }, { lat: 13.741, lon: 100.561 }],
    },
    {
      type: "way",
      tags: { building: "yes" },
      geometry: [{ lat: 13.742, lon: 100.56 }, { lat: 13.742, lon: 100.561 }, { lat: 13.743, lon: 100.561 }],
    },
    {
      type: "way",
      tags: { highway: "residential", name: "Soi Test", width: "8" },
      geometry: [{ lat: 13.737, lon: 100.559 }, { lat: 13.737, lon: 100.562 }],
    },
    {
      type: "way",
      tags: { highway: "primary", lanes: "2" },
      geometry: [{ lat: 13.736, lon: 100.559 }, { lat: 13.736, lon: 100.562 }],
    },
    { type: "node", tags: { amenity: "bench" } },
  ],
};

describe("parseOverpass (fixture)", () => {
  const data = parseOverpass(fixture);

  it("uses the height tag when present", () => {
    expect(data.buildings[0].heightM).toBe(45);
    expect(data.buildings[0].heightSource).toBe("tag");
  });

  it("uses levels × 3.2 m when height is missing", () => {
    expect(data.buildings[1].heightM).toBeCloseTo(5 * OSM_LEVEL_HEIGHT_M, 9);
    expect(data.buildings[1].heightSource).toBe("levels");
  });

  it("falls back to an ASSUMED default height when neither is tagged, and says so", () => {
    expect(data.buildings[2].heightSource).toBe("assumed");
    expect(data.buildings[2].heightM).toBeCloseTo(3 * OSM_LEVEL_HEIGHT_M, 9);
  });

  it("reads road width from the width tag, or lanes × 3.5 m, and skips non-way elements", () => {
    expect(data.buildings).toHaveLength(3);
    expect(data.roads).toHaveLength(2);
    expect(data.roads[0]).toMatchObject({ widthM: 8, widthSource: "tag", name: "Soi Test" });
    expect(data.roads[1]).toMatchObject({ widthM: 7, widthSource: "lanes" });
  });
});

describe("GeoJSON fallback round trip", () => {
  it("toGeoJSON then fromGeoJSON keeps heights and widths", () => {
    const data = parseOverpass(fixture);
    const back = fromGeoJSON(JSON.parse(JSON.stringify(toGeoJSON(data))));
    expect(back.buildings.map((b) => b.heightM)).toEqual(data.buildings.map((b) => b.heightM));
    expect(back.roads.map((r) => r.widthM)).toEqual(data.roads.map((r) => r.widthM));
  });

  it("parses and round-trips building:part min_height, elevated BTS viaducts (skipping tunnels), and water", () => {
    const rich = parseOverpass({
      elements: [
        {
          type: "way",
          tags: { "building:part": "yes", height: "60", min_height: "12", "building:colour": "#486e88" },
          geometry: [{ lat: 13.738, lon: 100.56 }, { lat: 13.738, lon: 100.561 }, { lat: 13.739, lon: 100.561 }],
        },
        {
          type: "way",
          tags: { railway: "subway", bridge: "viaduct", layer: "3", name: "BTS Sukhumvit Line" },
          geometry: [{ lat: 13.737, lon: 100.558 }, { lat: 13.737, lon: 100.564 }],
        },
        {
          type: "way",
          tags: { railway: "subway", tunnel: "yes", layer: "-2", name: "MRT Blue Line" },
          geometry: [{ lat: 13.735, lon: 100.56 }, { lat: 13.741, lon: 100.56 }],
        },
        {
          type: "way",
          tags: { natural: "water", name: "Benchasiri Lake" },
          geometry: [{ lat: 13.73, lon: 100.567 }, { lat: 13.73, lon: 100.568 }, { lat: 13.731, lon: 100.568 }],
        },
      ],
    });
    expect(rich.buildings).toHaveLength(1);
    expect(rich.buildings[0]).toMatchObject({ heightM: 60, minHeightM: 12, colour: "#486e88", isPart: true });
    expect(rich.elevatedRails).toHaveLength(1);
    expect(rich.elevatedRails![0].name).toBe("BTS Sukhumvit Line");
    expect(rich.waters).toHaveLength(1);

    const back = fromGeoJSON(JSON.parse(JSON.stringify(toGeoJSON(rich))));
    expect(back.buildings[0]).toMatchObject({ heightM: 60, minHeightM: 12, colour: "#486e88", isPart: true });
    expect(back.elevatedRails).toHaveLength(1);
    expect(back.waters).toHaveLength(1);
  });
});

describe("query and bbox", () => {
  const ring = [
    { lon: 100.56, lat: 13.738 },
    { lon: 100.561, lat: 13.738 },
    { lon: 100.561, lat: 13.739 },
  ];
  it("bbox contains the plot with a margin", () => {
    const b = bboxAround(ring, 150);
    expect(b.south).toBeLessThan(13.738);
    expect(b.north).toBeGreaterThan(13.739);
    expect(b.west).toBeLessThan(100.56);
    expect(b.east).toBeGreaterThan(100.561);
  });
  it("query asks for buildings and roads with geometry", () => {
    const q = overpassQuery(bboxAround(ring));
    expect(q).toContain('way["building"]');
    expect(q).toContain('way["highway"');
    expect(q).toContain("out geom tags;");
  });
});

describe("loadSite: fetch is called as a plain function (browser 'Illegal invocation' regression)", () => {
  it("Overpass request goes through fetch with the global object as this", async () => {
    // Mock that behaves like the browser: it throws unless `this` is the global object.
    let calls = 0;
    const strictFetch = function (this: unknown) {
      calls++;
      if (this !== globalThis) throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      return Promise.resolve(new Response(JSON.stringify(fixture), { status: 200 }));
    };
    const b = bboxAround([{ lon: 100.8, lat: 13.8 }, { lon: 100.801, lat: 13.801 }]);
    const r = await loadSite(b, { fetch: strictFetch as unknown as typeof fetch, storage: null });
    expect(r.source).toBe("network");
    expect(r.data.buildings).toHaveLength(3);
    expect(calls).toBe(1);
  });
});

describe("loadSite: cache and fallback", () => {
  const b = bboxAround([{ lon: 100.5, lat: 13.7 }, { lon: 100.501, lat: 13.701 }]);
  const memStore = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };

  it("fetches once, then serves the repeat from cache", async () => {
    let calls = 0;
    const fetchFn = (async () => {
      calls++;
      return new Response(JSON.stringify(fixture), { status: 200 });
    }) as unknown as typeof fetch;
    const storage = memStore();
    const first = await loadSite(b, { fetch: fetchFn, storage });
    expect(first.source).toBe("network");
    expect(calls).toBe(1);
    const second = await loadSite(b, { fetch: fetchFn, storage });
    expect(second.source).toBe("memory");
    expect(calls).toBe(1);
  });

  it("uses the offline fallback when Overpass fails", async () => {
    const fallback = toGeoJSON(parseOverpass(fixture));
    const fetchFn = (async (url: string) => {
      if (String(url).includes("overpass")) throw new TypeError("offline");
      return new Response(JSON.stringify(fallback), { status: 200, headers: { "content-type": "application/geo+json" } });
    }) as unknown as typeof fetch;
    const r = await loadSite(bboxAround([{ lon: 100.6, lat: 13.6 }, { lon: 100.601, lat: 13.601 }]), { fetch: fetchFn, storage: null });
    expect(r.source).toBe("fallback");
    expect(r.data.buildings).toHaveLength(3);
  });

  it("a fallback that answers with HTML (missing file on the dev server) is rejected with a clear message", async () => {
    const fetchFn = (async (url: string) => {
      if (String(url).includes("overpass")) return new Response("bad gateway", { status: 502 });
      return new Response("<!doctype html><html></html>", { status: 200, headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;
    const b = bboxAround([{ lon: 100.9, lat: 13.9 }, { lon: 100.901, lat: 13.901 }]);
    await expect(loadSite(b, { fetch: fetchFn, storage: null })).rejects.toThrow(/No offline fallback/);
  });

  it("reports a clear error when both Overpass and the fallback are unavailable", async () => {
    const fetchFn = (async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    await expect(loadSite(bboxAround([{ lon: 100.7, lat: 13.5 }, { lon: 100.701, lat: 13.501 }]), { fetch: fetchFn, storage: null })).rejects.toThrow(/no offline fallback|offline/);
  });
});

describe("tile grid: each element belongs to exactly one tile", () => {
  const g = tileGrid({ lon: 100.5, lat: 13.7 });
  it("tileOf and tileBox agree", () => {
    const p = { lon: 100.5123, lat: 13.7045 };
    const box = tileBox(g, tileOf(g, p));
    expect(p.lon).toBeGreaterThanOrEqual(box.west);
    expect(p.lon).toBeLessThan(box.east);
    expect(p.lat).toBeGreaterThanOrEqual(box.south);
    expect(p.lat).toBeLessThan(box.north);
  });
  it("a building straddling a tile edge is kept by one tile only", () => {
    const edge = tileBox(g, { i: 1, j: 0 }).west;
    const straddle: Building = {
      kind: "building",
      coords: [{ lon: edge - 0.0001, lat: 13.7001 }, { lon: edge + 0.0001, lat: 13.7001 }, { lon: edge + 0.0001, lat: 13.7002 }, { lon: edge - 0.0001, lat: 13.7002 }],
      heightM: 20,
      heightSource: "tag",
    };
    const data: SiteData = { buildings: [straddle], roads: [] };
    const left = clipToBox(data, tileBox(g, { i: 0, j: 0 }));
    const right = clipToBox(data, tileBox(g, { i: 1, j: 0 }));
    expect(left.buildings.length + right.buildings.length).toBe(1);
  });
});

describe("loadFallbackSite: the global fetch is parsed once", () => {
  it("reuses the parsed fallback on a second call", async () => {
    const { loadFallbackSite } = await import("./overpass");
    let calls = 0;
    const body = JSON.stringify({ type: "FeatureCollection", features: [] });
    const fake = (async () => {
      calls++;
      return new Response(body, { status: 200, headers: { "content-type": "application/geo+json" } });
    }) as unknown as typeof fetch;
    vi.stubGlobal("fetch", fake);
    try {
      const url = "memo-test.geojson";
      const a = await loadFallbackSite({ fetch: globalThis.fetch, fallbackUrl: url });
      const b = await loadFallbackSite({ fetch: globalThis.fetch, fallbackUrl: url });
      expect(a).not.toBeNull();
      expect(b).toBe(a);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(calls).toBe(1);
  });
});

describe("loadSite: cancellation", () => {
  it("a load cancelled before it starts makes no request", async () => {
    let calls = 0;
    const fetchFn = (async () => { calls++; return new Response("{}", { status: 200 }); }) as unknown as typeof fetch;
    const ctl = new AbortController();
    ctl.abort();
    await expect(loadSite(bboxAround([{ lon: 100.4, lat: 13.4 }, { lon: 100.401, lat: 13.401 }]), { fetch: fetchFn, storage: null, signal: ctl.signal })).rejects.toThrow(/cancelled/);
    expect(calls).toBe(0);
  });
});
