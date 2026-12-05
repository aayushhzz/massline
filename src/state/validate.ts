// Plot validation (SPEC §4). Input is the plot in metres (local UTM 47N).
import { area, openRing, type Pt } from "../geometry/areas";

export const PLOT_AREA_RANGE_M2 = { min: 100, max: 50_000 }; // SPEC §4

export type PlotCheck =
  | { ok: true; areaM2: number }
  | { ok: false; reason: "too_few_vertices" | "self_intersection" | "area_out_of_range" | "duplicate_vertex"; message: string };

// True if segments p1-p2 and p3-p4 cross or touch at a point other than a shared endpoint.
export function segmentsIntersect(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const d1 = cross(p3, p4, p1);
  const d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3);
  const d4 = cross(p1, p2, p4);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const onSeg = (p: Pt, a: Pt, b: Pt, d: number) =>
    d === 0 && Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y);
  return onSeg(p1, p3, p4, d1) || onSeg(p2, p3, p4, d2) || onSeg(p3, p1, p2, d3) || onSeg(p4, p1, p2, d4);
}

// A ring is simple if no two non-adjacent edges touch.
export function isSimple(ring: Pt[]): boolean {
  const r = openRing(ring);
  const n = r.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue; // adjacent edges share a vertex
      if (segmentsIntersect(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n])) return false;
    }
  }
  return true;
}

export function validatePlot(ring: Pt[]): PlotCheck {
  const r = openRing(ring);
  if (r.length < 3) {
    return { ok: false, reason: "too_few_vertices", message: "A plot needs at least 3 corners." };
  }
  for (let i = 0; i < r.length; i++) {
    const j = (i + 1) % r.length;
    if (r[i].x === r[j].x && r[i].y === r[j].y) {
      return { ok: false, reason: "duplicate_vertex", message: "Two corners are at the same point." };
    }
  }
  if (!isSimple(r)) {
    return { ok: false, reason: "self_intersection", message: "The outline crosses itself. Move the corner back." };
  }
  const a = area(r);
  if (a < PLOT_AREA_RANGE_M2.min || a > PLOT_AREA_RANGE_M2.max) {
    return {
      ok: false,
      reason: "area_out_of_range",
      message: `Plot area ${a.toFixed(0)} m² is outside ${PLOT_AREA_RANGE_M2.min}–${PLOT_AREA_RANGE_M2.max.toLocaleString("en")} m².`,
    };
  }
  return { ok: true, areaM2: a };
}
