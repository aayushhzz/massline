// Point-in-polygon in metres (local UTM 47N). Used for the zone check (SPEC §4).
import { openRing, type Pt } from "./areas";

// Ray casting: count edge crossings of a horizontal ray from p. Odd means inside.
// Points exactly on an edge may go either way; the zone check does not need that precision.
export function pointInPolygon(p: Pt, ring: Pt[]): boolean {
  const r = openRing(ring);
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i];
    const b = r[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}
