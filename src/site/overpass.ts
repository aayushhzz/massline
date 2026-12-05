// OSM site context: Overpass query, parsing to heights and widths, cache, and the offline GeoJSON fallback.
import { type LL } from "../state/model";

export const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
export const FALLBACK_URL = "site-fallback.geojson"; // relative to the app base, served from public/
export const OSM_LEVEL_HEIGHT_M = 3.2; // SPEC §5: levels × 3.2 m when height is missing
export const OVERPASS_TIMEOUT_MS = 15_000; // client-side limit, below the server's 25 s query timeout
// ASSUMED: used when a building has neither height nor levels. Not an OSM value.
export const ASSUMED_DEFAULT_LEVELS = 3;
// ASSUMED: lane width for roads that have lanes but no width tag.
export const ASSUMED_LANE_WIDTH_M = 3.5;

export type BBox = { south: number; west: number; north: number; east: number };

export type Building = { kind: "building"; coords: LL[]; heightM: number; heightSource: "tag" | "levels" | "assumed" };
export type Road = { kind: "road"; coords: LL[]; name: string | null; widthM: number | null; widthSource: "tag" | "lanes" | "unknown" };
export type SiteData = { buildings: Building[]; roads: Road[] };

// Bounding box around the plot plus a margin in metres. The margin is converted with a flat approximation, fine for a query window.
export function bboxAround(ring: LL[], marginM = 150): BBox {
  const lats = ring.map((p) => p.lat);
  const lons = ring.map((p) => p.lon);
  const south = Math.min(...lats), north = Math.max(...lats);
  const west = Math.min(...lons), east = Math.max(...lons);
  const midLat = (south + north) / 2;
  const dLat = marginM / 110_574;
  const dLon = marginM / (111_320 * Math.cos((midLat * Math.PI) / 180));
  return { south: south - dLat, north: north + dLat, west: west - dLon, east: east + dLon };
}

export function bboxKey(b: BBox): string {
  // Round to about 1 m so that small drags reuse the cache.
  const r = (v: number) => v.toFixed(5);
  return [b.south, b.west, b.north, b.east].map(r).join(",");
}

export function overpassQuery(b: BBox): string {
  const box = `${b.south},${b.west},${b.north},${b.east}`;
  return [
    "[out:json][timeout:25];",
    "(",
    `way["building"](${box});`,
    `way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|service|living_street)$"](${box});`,
    ");",
    "out geom tags;",
  ].join("\n");
}

function parseMeters(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const n = parseFloat(v.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

type OsmElement = {
  type?: string;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
};

// Parse an Overpass `out geom` response. Unknown or malformed elements are skipped.
export function parseOverpass(json: unknown): SiteData {
  const elements: OsmElement[] = (json as { elements?: OsmElement[] })?.elements ?? [];
  const buildings: Building[] = [];
  const roads: Road[] = [];
  for (const el of elements) {
    if (el.type !== "way" || !el.geometry || el.geometry.length < 2) continue;
    const coords = el.geometry.map((g) => ({ lon: g.lon, lat: g.lat }));
    const tags = el.tags ?? {};
    if (tags.building) {
      const tagH = parseMeters(tags.height);
      const levels = parseMeters(tags["building:levels"]);
      const heightM = tagH ?? (levels ? levels * OSM_LEVEL_HEIGHT_M : ASSUMED_DEFAULT_LEVELS * OSM_LEVEL_HEIGHT_M);
      const heightSource = tagH ? "tag" : levels ? "levels" : "assumed";
      buildings.push({ kind: "building", coords, heightM, heightSource });
    } else if (tags.highway) {
      const tagW = parseMeters(tags.width);
      const lanes = parseMeters(tags.lanes);
      const widthM = tagW ?? (lanes ? lanes * ASSUMED_LANE_WIDTH_M : null);
      const widthSource = tagW ? "tag" : lanes ? "lanes" : "unknown";
      roads.push({ kind: "road", coords, name: tags.name ?? null, widthM, widthSource });
    }
  }
  return { buildings, roads };
}

// GeoJSON form used for the offline fallback. Coordinates are [lon, lat].
export function toGeoJSON(data: SiteData) {
  const features = [
    ...data.buildings.map((b) => ({
      type: "Feature" as const,
      properties: { kind: "building", heightM: b.heightM, heightSource: b.heightSource },
      geometry: { type: "LineString" as const, coordinates: b.coords.map((p) => [p.lon, p.lat]) },
    })),
    ...data.roads.map((r) => ({
      type: "Feature" as const,
      properties: { kind: "road", name: r.name, widthM: r.widthM, widthSource: r.widthSource },
      geometry: { type: "LineString" as const, coordinates: r.coords.map((p) => [p.lon, p.lat]) },
    })),
  ];
  return { type: "FeatureCollection" as const, features };
}

export function fromGeoJSON(gj: unknown): SiteData {
  const feats = (gj as { features?: { properties: Record<string, unknown>; geometry: { coordinates: number[][] } }[] })?.features ?? [];
  const data: SiteData = { buildings: [], roads: [] };
  for (const f of feats) {
    const coords = f.geometry.coordinates.map(([lon, lat]) => ({ lon, lat }));
    if (f.properties.kind === "building") {
      data.buildings.push({
        kind: "building",
        coords,
        heightM: Number(f.properties.heightM),
        heightSource: f.properties.heightSource as Building["heightSource"],
      });
    } else if (f.properties.kind === "road") {
      data.roads.push({
        kind: "road",
        coords,
        name: (f.properties.name as string) ?? null,
        widthM: f.properties.widthM == null ? null : Number(f.properties.widthM),
        widthSource: f.properties.widthSource as Road["widthSource"],
      });
    }
  }
  return data;
}

// Call fetch with the global object as `this`. Calling `deps.fetch(...)` passes `deps` as `this`,
// and browsers then throw "Illegal invocation".
function callFetch(f: typeof fetch, input: string, init?: RequestInit): Promise<Response> {
  return f.call(globalThis, input, init);
}

export type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;
const memory = new Map<string, SiteData>();

// Load site data: memory or localStorage cache, then Overpass, then the offline fallback.
// Storage and fetch are injected so the logic can be tested. Storage errors are ignored.
export async function loadSite(
  b: BBox,
  deps: { fetch: typeof fetch; storage?: Storage | null; fallbackUrl?: string } = { fetch },
): Promise<{ data: SiteData; source: "memory" | "cache" | "network" | "fallback" }> {
  const key = bboxKey(b);
  const hit = memory.get(key);
  if (hit) return { data: hit, source: "memory" };
  const storageKey = `site-cache-v1:${key}`;
  try {
    const raw = deps.storage?.getItem(storageKey);
    if (raw) {
      const data = JSON.parse(raw) as SiteData;
      memory.set(key, data);
      return { data, source: "cache" };
    }
  } catch {
    // unreadable cache: fall through to the network
  }
  // Client timeout: a stalled request must not leave the panel on "Loading" forever.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), OVERPASS_TIMEOUT_MS);
  try {
    const res = await callFetch(deps.fetch, OVERPASS_URL, {
      method: "POST",
      body: new URLSearchParams({ data: overpassQuery(b) }),
      signal: ctl.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
    const data = parseOverpass(await res.json());
    memory.set(key, data);
    try {
      deps.storage?.setItem(storageKey, JSON.stringify(data));
    } catch {
      // quota or private mode: keep the memory copy only
    }
    return { data, source: "network" };
  } catch (netErr) {
    const why = ctl.signal.aborted ? `Overpass timed out after ${OVERPASS_TIMEOUT_MS / 1000} s` : netErr instanceof Error ? netErr.message : String(netErr);
    const noFallback = `Site data unavailable (${why}). No offline fallback in public/site-fallback.geojson.`;
    let res: Response;
    try {
      res = await callFetch(deps.fetch, deps.fallbackUrl ?? FALLBACK_URL);
    } catch {
      throw new Error(noFallback);
    }
    // The dev server answers a missing file with index.html (200), so check the type before parsing.
    const isJson = (res.headers.get("content-type") ?? "").includes("json") || (res.headers.get("content-type") ?? "").includes("geo+json");
    if (!res.ok || !isJson) throw new Error(noFallback);
    return { data: fromGeoJSON(await res.json()), source: "fallback" };
  }
}
