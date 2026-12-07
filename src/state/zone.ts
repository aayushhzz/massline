// Zone check (SPEC §4). The zone is set from the plot's centroid when the centroid is inside the
// modelled zone polygon; a manual override is shown; a plot outside the modelled zone gets a warning
// but the rules still run. Pure: no DOM, no fetch.
import { lonLatToUtm47N, type LonLat } from "../geometry/projection";
import { pointInPolygon } from "../geometry/zone";
import { openRing, type Pt } from "../geometry/areas";
import type { Model, LL } from "./model";

// Thai digit nine, as tagged in public/zone-y9.geojson (LUP_ZONE). Not "ย.9" with an ASCII 9.
export const MODELLED_ZONE = "ย.๙";

// Outer rings of the modelled zone, in metres (UTM 47N). Holes are ignored: approximate boundary.
export type ZonePolygons = Pt[][];

type GeoJsonFc = {
  features: { properties?: Record<string, unknown> | null; geometry: { type: string; coordinates: unknown } | null }[];
};

export function zonePolygonsFromGeoJSON(fc: GeoJsonFc): ZonePolygons {
  const out: ZonePolygons = [];
  const toMetres = (ring: number[][]): Pt[] => ring.map(([lon, lat]) => lonLatToUtm47N({ lon, lat } as LonLat));
  for (const f of fc.features) {
    if (f.properties?.LUP_ZONE !== MODELLED_ZONE || !f.geometry) continue;
    const { type, coordinates } = f.geometry;
    if (type === "Polygon") out.push(toMetres((coordinates as number[][][])[0]));
    else if (type === "MultiPolygon") for (const poly of coordinates as number[][][][]) out.push(toMetres(poly[0]));
  }
  return out;
}

// Area centroid of a simple ring (shoelace). Falls back to the vertex mean for a zero-area ring.
export function centroid(ring: Pt[]): Pt {
  const r = openRing(ring);
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i];
    const q = r[(i + 1) % r.length];
    const c = p.x * q.y - q.x * p.y;
    a += c;
    cx += (p.x + q.x) * c;
    cy += (p.y + q.y) * c;
  }
  if (Math.abs(a) < 1e-9) {
    return { x: r.reduce((s, p) => s + p.x, 0) / r.length, y: r.reduce((s, p) => s + p.y, 0) / r.length };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

// Zone that the plot's centroid falls in, or null if outside every modelled polygon.
export function autoZone(plotRingLL: LL[], polygons: ZonePolygons): string | null {
  const c = centroid(plotRingLL.map((p) => lonLatToUtm47N(p)));
  return polygons.some((poly) => pointInPolygon(c, poly)) ? MODELLED_ZONE : null;
}

export type ZoneStatus = {
  zone: string | null; // the zone in use: override if set, else the auto zone
  auto: string | null; // zone from the plot's location
  outside: boolean; // true when a valid plot's centroid is outside the modelled zone
};

// Manual override; null returns to the automatic zone.
export function setZoneOverride(m: Model, zone: string | null): Model {
  return { ...m, zoneOverride: zone };
}

// Pure zone status for the current model. With no valid plot there is nothing to check.
export function zoneStatus(m: Pick<Model, "valid" | "zoneOverride">, polygons: ZonePolygons | null): ZoneStatus {
  if (!m.valid || !polygons) return { zone: m.zoneOverride, auto: null, outside: false };
  const auto = autoZone(m.valid.ring, polygons);
  return { zone: m.zoneOverride ?? auto, auto, outside: auto === null };
}
