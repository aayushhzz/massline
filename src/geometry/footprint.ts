import polygonClipping from "polygon-clipping";
import { openRing, type Pt } from "./areas";

export type FootprintPolygon = { outer: Pt[]; holes: Pt[][] };

type Ring = [number, number][];
type Polygon = Ring[];

const DISC_SIDES = 32;
// Circumscribed polygon: slightly larger than the disc, so the setback is never under-applied.
const DISC_SCALE = 1 / Math.cos(Math.PI / DISC_SIDES);

function disc(c: Pt, r: number): Ring {
  const rr = r * DISC_SCALE;
  return Array.from({ length: DISC_SIDES }, (_, i) => {
    const t = (2 * Math.PI * i) / DISC_SIDES;
    return [c.x + rr * Math.cos(t), c.y + rr * Math.sin(t)] as [number, number];
  });
}

// Points within distance s of segment a-b: a rectangle along the segment plus a disc at each end.
// Distance is measured to the segment, not the infinite line, so reflex corners are set back too.
function edgeStrip(a: Pt, b: Pt, s: number): Polygon[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const nx = (-dy / len) * s;
  const ny = (dx / len) * s;
  const rect: Ring = [
    [a.x + nx, a.y + ny],
    [b.x + nx, b.y + ny],
    [b.x - nx, b.y - ny],
    [a.x - nx, a.y - ny],
  ];
  return [[rect], [disc(a, s)], [disc(b, s)]];
}

// Subtracts each edge's setback strip from the plot. setbacks[i] applies to edge i (vertex i to i+1).
// Throws on a mismatched length or a negative/non-finite setback (trust-boundary check).
export function setbackFootprint(plot: Pt[], setbacks: number[]): FootprintPolygon[] {
  const ring = openRing(plot);
  if (setbacks.length !== ring.length) {
    throw new Error(`setbacks length ${setbacks.length} must equal edge count ${ring.length}`);
  }
  if (setbacks.some((s) => !Number.isFinite(s) || s < 0)) {
    throw new Error("setbacks must be finite and >= 0");
  }
  const subject: Polygon = [ring.map((p) => [p.x, p.y] as [number, number])];
  const clips: Polygon[] = [];
  ring.forEach((a, i) => {
    const s = setbacks[i];
    if (s === 0) return;
    clips.push(...edgeStrip(a, ring[(i + 1) % ring.length], s));
  });
  if (clips.length === 0) return [{ outer: ring, holes: [] }];
  const result = polygonClipping.difference(subject, ...clips);
  return result.map((poly) => {
    const [outer, ...holes] = poly;
    const toPts = (r: Ring): Pt[] => openRing(r.map(([x, y]) => ({ x, y })));
    return { outer: toPts(outer), holes: holes.map(toPts) };
  });
}
