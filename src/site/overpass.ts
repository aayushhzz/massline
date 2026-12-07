// OSM site context: Overpass query, parsing to heights and widths, cache, and the offline GeoJSON fallback.
import { type LL } from "../state/model";

export const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
export const OVERPASS_MIRROR_URL = "https://maps.mail.ru/osm/tools/overpass/api/interpreter";
export const FALLBACK_URL = "site-fallback.geojson"; // relative to the app base, served from public/
export const OSM_LEVEL_HEIGHT_M = 3.2; // SPEC §5: levels × 3.2 m when height is missing
export const OVERPASS_TIMEOUT_MS = 20_000; // client-side limit, below the server's 25 s query timeout; shortcut: a slow server can need more for a dense tile
// ASSUMED: used when a building has neither height nor levels. Not an OSM value.
export const ASSUMED_DEFAULT_LEVELS = 3;
// ASSUMED: lane width for roads that have lanes but no width tag.
export const ASSUMED_LANE_WIDTH_M = 3.5;

export type BBox = { south: number; west: number; north: number; east: number };

export type Building = {
  kind: "building";
  coords: LL[];
  heightM: number;
  minHeightM?: number;
  heightSource: "tag" | "levels" | "assumed";
  colour?: string | null;
  name?: string | null;
  isPart?: boolean;
};
export type Road = { kind: "road"; coords: LL[]; name: string | null; widthM: number | null; widthSource: "tag" | "lanes" | "unknown"; highway?: string };
export type GreenArea = { kind: "green"; coords: LL[]; name: string | null };
export type WaterArea = { kind: "water"; coords: LL[]; name: string | null };
export type ElevatedRail = { kind: "rail"; coords: LL[]; name: string | null; layer?: number };
export type Tree = { kind: "tree"; coord: LL };
export type SiteData = {
  buildings: Building[];
  roads: Road[];
  greens?: GreenArea[];
  waters?: WaterArea[];
  elevatedRails?: ElevatedRail[];
  trees?: Tree[];
};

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

// Fixed tile grid in metres from an origin. A tile's box and key never depend on the view, so caches can key on them.
// shortcut: fixed tile size; smaller tiles mean more Overpass queries, larger ones mean bigger responses.
export const TILE_M = 400;
export type TileGrid = { origin: LL; dLat: number; dLon: number };
export type TileId = { i: number; j: number };

export function tileGrid(origin: LL, tileM = TILE_M): TileGrid {
  return { origin, dLat: tileM / 110_574, dLon: tileM / (111_320 * Math.cos((origin.lat * Math.PI) / 180)) };
}

export function tileOf(g: TileGrid, p: LL): TileId {
  return { i: Math.floor((p.lon - g.origin.lon) / g.dLon), j: Math.floor((p.lat - g.origin.lat) / g.dLat) };
}

export function tileBox(g: TileGrid, t: TileId): BBox {
  const south = g.origin.lat + t.j * g.dLat;
  const west = g.origin.lon + t.i * g.dLon;
  return { south, north: south + g.dLat, west, east: west + g.dLon };
}

export const tileKey = (t: TileId) => `${t.i},${t.j}`;

// Keep only the elements whose centre point lies in the box (half-open). Each element then belongs to one tile,
// so neighbouring tiles never duplicate a building, road or tree. Works for every source, including the offline fallback.
export function clipToBox(data: SiteData, b: BBox): SiteData {
  const inBox = (c: LL) => c.lat >= b.south && c.lat < b.north && c.lon >= b.west && c.lon < b.east;
  const centre = (coords: LL[]): LL => {
    let lon = 0, lat = 0;
    for (const p of coords) { lon += p.lon; lat += p.lat; }
    return { lon: lon / coords.length, lat: lat / coords.length };
  };
  const keep = <T extends { coords: LL[] }>(xs: T[] | undefined): T[] => (xs ?? []).filter((x) => x.coords.length > 0 && inBox(centre(x.coords)));
  return {
    buildings: keep(data.buildings),
    roads: keep(data.roads),
    greens: keep(data.greens),
    waters: keep(data.waters),
    elevatedRails: keep(data.elevatedRails),
    trees: (data.trees ?? []).filter((t) => inBox(t.coord)),
  };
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
    `way["building:part"](${box});`,
    `way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|service|living_street)$"](${box});`,
    `way["railway"~"^(subway|light_rail|monorail)$"](${box});`,
    `way["landuse"~"^(grass|meadow|recreation_ground|forest|village_green)$"](${box});`,
    `way["leisure"~"^(park|garden|playground)$"](${box});`,
    `way["natural"~"^(grassland|wood|water)$"](${box});`,
    `way["waterway"~"^(canal|river|stream)$"](${box});`,
    `node["natural"="tree"](${box});`,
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
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
};

const GREEN_LANDUSE = new Set(["grass", "meadow", "recreation_ground", "forest", "village_green"]);
const GREEN_LEISURE = new Set(["park", "garden", "playground"]);
const GREEN_NATURAL = new Set(["grassland", "wood"]);

// Parse an Overpass `out geom` response. Unknown or malformed elements are skipped.
export function parseOverpass(json: unknown): SiteData {
  const elements: OsmElement[] = (json as { elements?: OsmElement[] })?.elements ?? [];
  const buildings: Building[] = [];
  const roads: Road[] = [];
  const greens: GreenArea[] = [];
  const waters: WaterArea[] = [];
  const elevatedRails: ElevatedRail[] = [];
  const trees: Tree[] = [];
  for (const el of elements) {
    const tags = el.tags ?? {};
    if (el.type === "node" && tags.natural === "tree" && typeof el.lat === "number" && typeof el.lon === "number") {
      trees.push({ kind: "tree", coord: { lon: el.lon, lat: el.lat } });
      continue;
    }
    if (el.type !== "way" || !el.geometry || el.geometry.length < 2) continue;
    const coords = el.geometry.map((g) => ({ lon: g.lon, lat: g.lat }));
    if (tags.building || tags["building:part"]) {
      const tagH = parseMeters(tags.height);
      const levels = parseMeters(tags["building:levels"]);
      const heightM = tagH ?? (levels ? levels * OSM_LEVEL_HEIGHT_M : ASSUMED_DEFAULT_LEVELS * OSM_LEVEL_HEIGHT_M);
      const heightSource = tagH ? "tag" : levels ? "levels" : "assumed";
      const tagMinH = parseMeters(tags.min_height);
      const minLevels = parseMeters(tags["building:min_level"]);
      const minHeightM = tagMinH ?? (minLevels ? minLevels * OSM_LEVEL_HEIGHT_M : 0);
      const b: Building = { kind: "building", coords, heightM, heightSource };
      if (minHeightM > 0 && minHeightM < heightM) b.minHeightM = minHeightM;
      if (tags["building:colour"]) b.colour = tags["building:colour"];
      if (tags.name) b.name = tags.name;
      if (tags["building:part"] && !tags.building) b.isPart = true;
      buildings.push(b);
    } else if (tags.railway && (tags.railway === "subway" || tags.railway === "light_rail" || tags.railway === "monorail")) {
      const layerNum = tags.layer !== undefined ? Number(tags.layer) : 0;
      const isElevated = Boolean(tags.bridge && tags.bridge !== "no") || (Number.isFinite(layerNum) && layerNum > 0);
      const isTunnel = Boolean(tags.tunnel && tags.tunnel !== "no") || (Number.isFinite(layerNum) && layerNum < 0);
      if (isElevated && !isTunnel) {
        elevatedRails.push({
          kind: "rail",
          coords,
          name: tags.name ?? null,
          layer: Number.isFinite(layerNum) && layerNum > 0 ? layerNum : 1,
        });
      }
    } else if (tags.highway) {
      const tagW = parseMeters(tags.width);
      const lanes = parseMeters(tags.lanes);
      const widthM = tagW ?? (lanes ? lanes * ASSUMED_LANE_WIDTH_M : null);
      const widthSource = tagW ? "tag" : lanes ? "lanes" : "unknown";
      roads.push({ kind: "road", coords, name: tags.name ?? null, widthM, widthSource, highway: tags.highway });
    } else if (coords.length >= 3 && (tags.natural === "water" || tags.waterway === "canal" || tags.waterway === "river" || tags.waterway === "stream")) {
      waters.push({ kind: "water", coords, name: tags.name ?? null });
    } else if (
      coords.length >= 3 &&
      (GREEN_LANDUSE.has(tags.landuse) || GREEN_LEISURE.has(tags.leisure) || GREEN_NATURAL.has(tags.natural))
    ) {
      greens.push({ kind: "green", coords, name: tags.name ?? null });
    }
  }
  return { buildings, roads, greens, waters, elevatedRails, trees };
}

// GeoJSON form used for the offline fallback. Coordinates are [lon, lat].
export function toGeoJSON(data: SiteData) {
  const features = [
    ...data.buildings.map((b) => ({
      type: "Feature" as const,
      properties: {
        kind: "building",
        heightM: b.heightM,
        heightSource: b.heightSource,
        ...(b.minHeightM ? { minHeightM: b.minHeightM } : {}),
        ...(b.colour ? { colour: b.colour } : {}),
        ...(b.name ? { name: b.name } : {}),
        ...(b.isPart ? { isPart: true } : {}),
      },
      geometry: { type: "LineString" as const, coordinates: b.coords.map((p) => [p.lon, p.lat]) },
    })),
    ...data.roads.map((r) => ({
      type: "Feature" as const,
      properties: { kind: "road", name: r.name, widthM: r.widthM, widthSource: r.widthSource, highway: r.highway ?? null },
      geometry: { type: "LineString" as const, coordinates: r.coords.map((p) => [p.lon, p.lat]) },
    })),
    ...(data.greens ?? []).map((g) => ({
      type: "Feature" as const,
      properties: { kind: "green", name: g.name },
      geometry: { type: "LineString" as const, coordinates: g.coords.map((p) => [p.lon, p.lat]) },
    })),
    ...(data.waters ?? []).map((w) => ({
      type: "Feature" as const,
      properties: { kind: "water", name: w.name },
      geometry: { type: "LineString" as const, coordinates: w.coords.map((p) => [p.lon, p.lat]) },
    })),
    ...(data.elevatedRails ?? []).map((r) => ({
      type: "Feature" as const,
      properties: { kind: "rail", name: r.name, layer: r.layer ?? 1 },
      geometry: { type: "LineString" as const, coordinates: r.coords.map((p) => [p.lon, p.lat]) },
    })),
    ...(data.trees ?? []).map((t) => ({
      type: "Feature" as const,
      properties: { kind: "tree" },
      geometry: { type: "Point" as const, coordinates: [t.coord.lon, t.coord.lat] },
    })),
  ];
  return { type: "FeatureCollection" as const, features };
}

export function fromGeoJSON(gj: unknown): SiteData {
  const feats = (gj as { features?: { properties: Record<string, unknown>; geometry: { coordinates: unknown } }[] })?.features ?? [];
  const data: SiteData = { buildings: [], roads: [], greens: [], waters: [], elevatedRails: [], trees: [] };
  for (const f of feats) {
    if (f.properties.kind === "tree") {
      const [lon, lat] = f.geometry.coordinates as number[];
      data.trees!.push({ kind: "tree", coord: { lon, lat } });
      continue;
    }
    const coords = (f.geometry.coordinates as number[][]).map(([lon, lat]) => ({ lon, lat }));
    if (f.properties.kind === "building") {
      const b: Building = {
        kind: "building",
        coords,
        heightM: Number(f.properties.heightM),
        heightSource: f.properties.heightSource as Building["heightSource"],
      };
      if (typeof f.properties.minHeightM === "number" && f.properties.minHeightM > 0) b.minHeightM = f.properties.minHeightM;
      if (typeof f.properties.colour === "string") b.colour = f.properties.colour;
      if (typeof f.properties.name === "string") b.name = f.properties.name;
      if (f.properties.isPart === true) b.isPart = true;
      data.buildings.push(b);
    } else if (f.properties.kind === "road") {
      data.roads.push({
        kind: "road",
        coords,
        name: (f.properties.name as string) ?? null,
        widthM: f.properties.widthM == null ? null : Number(f.properties.widthM),
        widthSource: f.properties.widthSource as Road["widthSource"],
        highway: (f.properties.highway as string) ?? undefined,
      });
    } else if (f.properties.kind === "green") {
      data.greens!.push({
        kind: "green",
        coords,
        name: (f.properties.name as string) ?? null,
      });
    } else if (f.properties.kind === "water") {
      data.waters!.push({
        kind: "water",
        coords,
        name: (f.properties.name as string) ?? null,
      });
    } else if (f.properties.kind === "rail") {
      data.elevatedRails!.push({
        kind: "rail",
        coords,
        name: (f.properties.name as string) ?? null,
        layer: typeof f.properties.layer === "number" ? f.properties.layer : 1,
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

// Parsed offline fallback, shared by every tile. Only the real global fetch is memoised; injected test fetches are not.
const fallbackParsed = new Map<string, Promise<SiteData>>();

// Rejects when the file is missing, not JSON (the dev server answers 200 with index.html), or fails to parse.
function loadFallbackData(f: typeof fetch, url: string): Promise<SiteData> {
  const memoise = f === globalThis.fetch;
  const hit = memoise ? fallbackParsed.get(url) : undefined;
  if (hit) return hit;
  const p = (async () => {
    const res = await callFetch(f, url);
    const ct = res.headers.get("content-type") ?? "";
    const isJson = ct.includes("json") || ct.includes("geo+json");
    if (!res.ok || !isJson) throw new Error(`fallback ${url} unavailable`);
    return fromGeoJSON(await res.json());
  })();
  if (memoise) {
    fallbackParsed.set(url, p);
    p.catch(() => fallbackParsed.delete(url));
  }
  return p;
}

// Load the pre-baked real Bangkok OSM fallback directly (fast local fetch, no network wait).
export async function loadFallbackSite(
  deps: { fetch: typeof fetch; fallbackUrl?: string } = { fetch },
): Promise<SiteData | null> {
  try {
    return await loadFallbackData(deps.fetch, deps.fallbackUrl ?? FALLBACK_URL);
  } catch {
    return null;
  }
}

// Load site data: memory or localStorage cache, then Overpass (primary + mirror), then the offline fallback.
// Storage and fetch are injected so the logic can be tested. Storage errors are ignored.
export async function loadSite(
  b: BBox,
  deps: { fetch: typeof fetch; storage?: Storage | null; fallbackUrl?: string; signal?: AbortSignal } = { fetch },
): Promise<{ data: SiteData; source: "memory" | "cache" | "network" | "fallback" }> {
  const key = bboxKey(b);
  const hit = memory.get(key);
  if (hit) return { data: hit, source: "memory" };
  const storageKey = `site-cache-v2:${key}`;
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
  const queryBody = new URLSearchParams({ data: overpassQuery(b) });
  let lastErr: unknown = null;
  for (const url of [OVERPASS_URL, OVERPASS_MIRROR_URL]) {
    if (deps.signal?.aborted) throw new Error("Site load cancelled");
    // Client timeout: a stalled request must not leave the panel on "Loading" forever.
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), OVERPASS_TIMEOUT_MS);
    // The caller can cancel a load that is no longer needed (the tile left the view).
    deps.signal?.addEventListener("abort", () => ctl.abort(), { once: true });
    try {
      const res = await callFetch(deps.fetch, url, {
        method: "POST",
        body: queryBody,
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
    } catch (err) {
      lastErr = ctl.signal.aborted ? new Error(`Overpass timed out after ${OVERPASS_TIMEOUT_MS / 1000} s`) : err;
    }
  }
  if (deps.signal?.aborted) throw new Error("Site load cancelled");
  const why = lastErr instanceof Error ? lastErr.message : String(lastErr);
  console.warn(`[site] Overpass failed for ${b.south.toFixed(4)},${b.west.toFixed(4)} (${why}); using offline file`);
  const noFallback = `Site data unavailable (${why}). No offline fallback in public/site-fallback.geojson.`;
  try {
    return { data: await loadFallbackData(deps.fetch, deps.fallbackUrl ?? FALLBACK_URL), source: "fallback" };
  } catch {
    throw new Error(noFallback);
  }
}
