// WGS84 lon/lat <-> UTM zone 47N (EPSG:32647) in metres.
// Hand-written transverse Mercator series (Snyder 1987). Accurate to mm within a few degrees of the central meridian.

export type LonLat = { lon: number; lat: number };
export type Xy = { x: number; y: number };

const A = 6378137.0; // WGS84 semi-major axis, m
const F = 1 / 298.257223563;
const K0 = 0.9996;
const FALSE_EASTING = 500000;
const E2 = F * (2 - F);
const EP2 = E2 / (1 - E2);
const LON0_DEG = 99; // central meridian of zone 47 (6*47 - 183)

const deg = (d: number) => (d * Math.PI) / 180;

function meridianArc(phi: number): number {
  const e4 = E2 * E2;
  const e6 = e4 * E2;
  return (
    A *
    ((1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  );
}

export function lonLatToUtm47N({ lon, lat }: LonLat): Xy {
  const phi = deg(lat);
  const dl = deg(lon - LON0_DEG);
  const sinP = Math.sin(phi);
  const cosP = Math.cos(phi);
  const tanP = Math.tan(phi);
  const N = A / Math.sqrt(1 - E2 * sinP * sinP);
  const T = tanP * tanP;
  const C = EP2 * cosP * cosP;
  const Aa = dl * cosP;
  const M = meridianArc(phi);
  const x =
    K0 *
      N *
      (Aa +
        ((1 - T + C) * Aa ** 3) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5) / 120) +
    FALSE_EASTING;
  const y =
    K0 *
    (M +
      N *
        tanP *
        ((Aa * Aa) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Aa ** 4) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6) / 720));
  return { x, y };
}

export function utm47NToLonLat({ x, y }: Xy): LonLat {
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const m = y / K0;
  const mu = m / (A * (1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 ** 3) / 256));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sinP1 = Math.sin(phi1);
  const cosP1 = Math.cos(phi1);
  const tanP1 = Math.tan(phi1);
  const C1 = EP2 * cosP1 * cosP1;
  const T1 = tanP1 * tanP1;
  const N1 = A / Math.sqrt(1 - E2 * sinP1 * sinP1);
  const R1 = (A * (1 - E2)) / Math.pow(1 - E2 * sinP1 * sinP1, 1.5);
  const D = (x - FALSE_EASTING) / (N1 * K0);
  const lat =
    phi1 -
    ((N1 * tanP1) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6) / 720);
  const lon =
    LON0_DEG +
    ((D -
      ((1 + 2 * T1 + C1) * D ** 3) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5) / 120) /
      cosP1) *
      (180 / Math.PI);
  return { lon, lat: lat * (180 / Math.PI) };
}
