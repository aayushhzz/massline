// Editing state for the plot. Pure: every function returns a new model.
// The last valid plot is kept, so an invalid edit shows an error but the envelope stays on the last good plot.
import { lonLatToUtm47N, utm47NToLonLat } from "../geometry/projection";
import { validatePlot } from "./validate";
import type { RoadEdge } from "../envelope/envelope";

export type LL = { lon: number; lat: number };
export type Mode = "draw" | "edit";

// ASSUMED default road width (m), used until the user enters one or OSM matches a road.
export const DEFAULT_ROAD_WIDTH_M = 12;
export const ROAD_WIDTH_RANGE_M = { min: 2, max: 60 }; // SPEC §4

export type Model = {
  draft: LL[]; // what the user has drawn, valid or not
  roads: Record<number, number>; // edge index -> road width (m), keyed to the valid ring
  valid: { ring: LL[]; areaM2: number } | null; // last valid plot
  error: string | null;
  mode: Mode;
};

export function initModel(): Model {
  return { draft: [], roads: {}, valid: null, error: null, mode: "draw" };
}

function recheck(m: Model): Model {
  const metres = m.draft.map((p) => lonLatToUtm47N(p));
  const check = validatePlot(metres);
  if (check.ok) {
    const valid = { ring: m.draft, areaM2: check.areaM2 };
    return { ...m, valid, error: null };
  }
  return { ...m, error: check.message }; // keep the last valid plot
}

export function addVertex(m: Model, p: LL): Model {
  // The old closing edge (last vertex -> first) becomes an interior edge, so its road flag is dropped.
  const roads = { ...m.roads };
  delete roads[m.draft.length - 1];
  return recheck({ ...m, draft: [...m.draft, p], roads });
}

export function moveVertex(m: Model, i: number, p: LL): Model {
  if (i < 0 || i >= m.draft.length) return m;
  const draft = m.draft.slice();
  draft[i] = p;
  return recheck({ ...m, draft });
}

/** Shift the entire plot by (dxM, dyM) in UTM 47N metres. */
export function translatePlot(m: Model, dxM: number, dyM: number): Model {
  if (m.draft.length === 0 || (!Number.isFinite(dxM) || !Number.isFinite(dyM))) return m;
  const draft = m.draft.map((p) => {
    const u = lonLatToUtm47N(p);
    return utm47NToLonLat({ x: u.x + dxM, y: u.y + dyM });
  });
  return recheck({ ...m, draft });
}

/** Scale the entire plot uniformly around its metric centroid by `factor` (> 0). */
export function scalePlot(m: Model, factor: number): Model {
  if (m.draft.length < 3 || !Number.isFinite(factor) || factor <= 0) return m;
  const pts = m.draft.map((p) => lonLatToUtm47N(p));
  let cx = 0;
  let cy = 0;
  for (const p of pts) { cx += p.x; cy += p.y; }
  cx /= pts.length;
  cy /= pts.length;
  const draft = pts.map((p) => utm47NToLonLat({ x: cx + (p.x - cx) * factor, y: cy + (p.y - cy) * factor }));
  return recheck({ ...m, draft });
}

export function setMode(m: Model, mode: Mode): Model {
  return { ...m, mode };
}

export function toggleRoad(m: Model, edge: number): Model {
  if (!m.valid || edge < 0 || edge >= m.valid.ring.length) return m;
  const roads = { ...m.roads };
  if (roads[edge] !== undefined) delete roads[edge];
  else roads[edge] = DEFAULT_ROAD_WIDTH_M;
  return { ...m, roads };
}

// Returns the model unchanged with an error if the width is outside 2-60 m.
export function setRoadWidth(m: Model, edge: number, widthM: number): Model {
  if (!(widthM >= ROAD_WIDTH_RANGE_M.min && widthM <= ROAD_WIDTH_RANGE_M.max)) {
    return { ...m, error: `Road width must be ${ROAD_WIDTH_RANGE_M.min}–${ROAD_WIDTH_RANGE_M.max} m.` };
  }
  if (!m.valid || m.roads[edge] === undefined) return m;
  // Clear a previous road-width error when the current draft is valid; preserve any active plot-geometry error.
  const clearErr = m.draft === m.valid.ring;
  return { ...m, roads: { ...m.roads, [edge]: widthM }, error: clearErr ? null : m.error };
}

// Roads for the envelope, only on edges of the valid ring.
export function roadsFor(m: Model): RoadEdge[] {
  if (!m.valid) return [];
  return Object.entries(m.roads)
    .map(([k, w]) => ({ edgeIndex: Number(k), widthM: w }))
    .filter((r) => r.edgeIndex < (m.valid?.ring.length ?? 0));
}
