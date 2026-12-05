// Polygon measures in metres (local projected coordinates). Rings are open: the closing edge is implicit.

export type Pt = { x: number; y: number };
export type Edge = { index: number; a: Pt; b: Pt; length: number };

// Drop a repeated closing vertex so callers may pass GeoJSON-style rings.
export function openRing(ring: Pt[]): Pt[] {
  const n = ring.length;
  if (n > 1 && ring[0].x === ring[n - 1].x && ring[0].y === ring[n - 1].y) return ring.slice(0, -1);
  return ring;
}

// Shoelace formula. Positive for counter-clockwise rings.
export function signedArea(ring: Pt[]): number {
  const r = openRing(ring);
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i];
    const q = r[(i + 1) % r.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

export function area(ring: Pt[]): number {
  return Math.abs(signedArea(ring));
}

export function edges(ring: Pt[]): Edge[] {
  const r = openRing(ring);
  return r.map((a, i) => {
    const b = r[(i + 1) % r.length];
    return { index: i, a, b, length: Math.hypot(b.x - a.x, b.y - a.y) };
  });
}

export function perimeter(ring: Pt[]): number {
  return edges(ring).reduce((s, e) => s + e.length, 0);
}
