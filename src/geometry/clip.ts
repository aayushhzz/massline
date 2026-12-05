// Polygon boolean helpers on metre rings (outer ring plus holes), built on polygon-clipping.
import polygonClipping from "polygon-clipping";
import { area, openRing, type Pt } from "./areas";

export type Poly = { outer: Pt[]; holes: Pt[][] };
type Geom = Parameters<typeof polygonClipping.intersection>[0];
type Ring = [number, number][];

const toRing = (r: Pt[]): Ring => openRing(r).map((p) => [p.x, p.y] as [number, number]);
const toMulti = (ps: Poly[]): Geom => ps.map((p) => [toRing(p.outer), ...p.holes.map(toRing)]) as Geom;
const toPts = (r: Ring): Pt[] => openRing(r.map(([x, y]) => ({ x, y })));
const fromMulti = (m: ReturnType<typeof polygonClipping.intersection>): Poly[] =>
  m.map(([outer, ...holes]) => ({ outer: toPts(outer), holes: holes.map(toPts) }));

export function intersectPolys(a: Poly[], b: Poly[]): Poly[] {
  if (a.length === 0 || b.length === 0) return [];
  return fromMulti(polygonClipping.intersection(toMulti(a), toMulti(b)));
}

export function differencePolys(a: Poly[], b: Poly[]): Poly[] {
  if (a.length === 0) return [];
  if (b.length === 0) return a;
  return fromMulti(polygonClipping.difference(toMulti(a), toMulti(b)));
}

export function areaPolys(ps: Poly[]): number {
  return ps.reduce((s, p) => s + area(p.outer) - p.holes.reduce((h, r) => h + area(r), 0), 0);
}
