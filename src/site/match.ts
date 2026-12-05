// Match a drawn road edge to the nearest OSM road, for the width prefill (SPEC §4).
import { lonLatToUtm47N } from "../geometry/projection";
import { type LL } from "../state/model";
import { type Road } from "./overpass";

export const ROAD_MATCH_MAX_M = 15; // ASSUMED matching radius, metres

// Distance in metres from point p to the polyline coords, in the local projection.
export function distToPolylineM(p: LL, coords: LL[]): number {
  const q = lonLatToUtm47N(p);
  const pts = coords.map((c) => lonLatToUtm47N(c));
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / len2));
    best = Math.min(best, Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy)));
  }
  return best;
}

// Nearest OSM road to the midpoint of a drawn edge, or null if none is within the radius.
export function nearestRoad(roads: Road[], mid: LL, maxM = ROAD_MATCH_MAX_M): Road | null {
  let best: Road | null = null;
  let bestD = maxM;
  for (const r of roads) {
    const d = distToPolylineM(mid, r.coords);
    if (d <= bestD) {
      best = r;
      bestD = d;
    }
  }
  return best;
}
