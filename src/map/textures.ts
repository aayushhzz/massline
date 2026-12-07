// Procedural PBR texture atlas and sky PMREM environment generator for photorealistic urban rendering.
// Tuned for photographic contrast, realistic weathering, varied night-window luminance, and zero checkerboard artifacts.
import * as THREE from "three";

export type FacadeKind = "glass" | "concrete" | "masonry" | "storefront" | "designA" | "designB";

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap?: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
  dispose(): void;
}

export interface CityTextures {
  glass: PBRTextureSet;
  concrete: PBRTextureSet;
  masonry: PBRTextureSet;
  storefront: PBRTextureSet;
  designA: PBRTextureSet;
  designB: PBRTextureSet;
  roof: PBRTextureSet;
  asphalt: PBRTextureSet;
  paving: PBRTextureSet;
  ground: PBRTextureSet;
  turf: PBRTextureSet;
  foliageAlpha: THREE.CanvasTexture;
  dispose(): void;
}

function hash(x: number, y: number, seed = 0): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement, srgb: boolean, anisotropy = srgb ? 4 : 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addFineNoise(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  amount: number,
  seed: number,
) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const px = (i >> 2) % w;
    const py = ((i >> 2) / w) | 0;
    const n = (hash(px, py, seed) - 0.5) * 2 * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

// Helper: paint a realistic, non-uniform lit interior window into emissive canvas
function paintLitWindow(
  ex: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  h1: number,
  h2: number,
  h3: number,
  officeBias = false,
) {
  // Varied intensity: many dim cozy rooms (0.28..0.55), fewer medium (0.55..0.8), rare bright (0.85..1.0)
  const brightness = 0.25 + Math.pow(h3, 1.5) * 0.72;
  let r: number, g: number, b: number;
  if (officeBias && h2 > 0.42) {
    // Cool-neutral office LED (4000K-5200K)
    r = 228;
    g = 236;
    b = 248;
  } else if (h2 > 0.72) {
    // Soft neutral white (3500K)
    r = 250;
    g = 234;
    b = 205;
  } else {
    // Warm residential tungsten/amber (2700K-3000K)
    r = 255;
    g = 192 + ((h2 * 38) | 0);
    b = 112 + ((h1 * 48) | 0);
  }
  const grad = ex.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, `rgb(${(r * brightness * 0.95) | 0},${(g * brightness * 0.95) | 0},${(b * brightness * 0.95) | 0})`);
  grad.addColorStop(0.55, `rgb(${(r * brightness * 0.65) | 0},${(g * brightness * 0.62) | 0},${(b * brightness * 0.56) | 0})`);
  grad.addColorStop(1, `rgb(${(r * brightness * 0.22) | 0},${(g * brightness * 0.20) | 0},${(b * brightness * 0.16) | 0})`);
  ex.fillStyle = grad;
  ex.fillRect(x, y, w, h);

  // Subtle curtain / interior furniture silhouette blocking part of some windows
  if (h1 > 0.12) {
    ex.fillStyle = `rgba(0,0,0,${(0.25 + h2 * 0.35).toFixed(2)})`;
    if (h3 > 0.5) ex.fillRect(x, y, w * 0.28, h);
    else ex.fillRect(x + w * 0.68, y, w * 0.32, h);
  }
}

// ---------- 1. Architectural Glass Curtain Wall (16m x 16m = 5 floors x 8 bays) ----------
function createGlassFacadeSet(opts: {
  glassBase: [number, number, number];
  spandrelHex: string;
  mullionHex: string;
  seed: number;
  litChance?: number;
}): PBRTextureSet {
  const W = 512, H = 512;
  const [ac, ax] = makeCanvas(W, H)!;
  const [rc, rx] = makeCanvas(W, H)!;
  const [mc, mx] = makeCanvas(W, H)!;
  const [bc, bx] = makeCanvas(W, H)!;
  const [ec, ex] = makeCanvas(W, H)!;

  ax.fillStyle = opts.spandrelHex;
  ax.fillRect(0, 0, W, H);
  rx.fillStyle = "#686868";
  rx.fillRect(0, 0, W, H);
  mx.fillStyle = "#404040";
  mx.fillRect(0, 0, W, H);
  bx.fillStyle = "#b0b0b0";
  bx.fillRect(0, 0, W, H);
  ex.fillStyle = "#000000";
  ex.fillRect(0, 0, W, H);

  const floors = 5;
  const bays = 8;
  const fh = H / floors;
  const bw = W / bays;
  const spandrelH = fh * 0.28;
  const mullionW = 3;
  const litChance = opts.litChance ?? 0.24;

  for (let f = 0; f < floors; f++) {
    const y0 = f * fh;
    const winY = y0 + spandrelH;
    const winH = fh - spandrelH - 2;
    const floorLit = hash(f * 3.1, opts.seed, 19) < 0.65;

    // Subtle anodized aluminum spandrel band with top highlight & bottom shadow
    const sGrad = ax.createLinearGradient(0, y0, 0, y0 + spandrelH);
    sGrad.addColorStop(0, "rgba(255,255,255,0.08)");
    sGrad.addColorStop(0.75, "rgba(0,0,0,0.06)");
    sGrad.addColorStop(1, "rgba(0,0,0,0.28)");
    ax.fillStyle = sGrad;
    ax.fillRect(0, y0, W, spandrelH);
    bx.fillStyle = "#d8d8d8";
    bx.fillRect(0, y0, W, spandrelH);

    for (let b = 0; b < bays; b++) {
      const x0 = b * bw;
      const paneX = x0 + mullionW;
      const paneW = bw - mullionW * 2;
      const h1 = hash(b + f * 13, f * 3.7, opts.seed);
      const h2 = hash(b * 5.3, f + 17, opts.seed + 9);
      const h3 = hash(b * 2.9, f * 7.1, opts.seed + 23);

      const [gr, gg, gb] = opts.glassBase;
      const v = (h1 - 0.5) * 14;
      const gGrad = ax.createLinearGradient(paneX, winY, paneX, winY + winH);
      gGrad.addColorStop(0, `rgb(${Math.min(210, gr + v + 22) | 0},${Math.min(220, gg + v + 24) | 0},${Math.min(230, gb + v + 26) | 0})`);
      gGrad.addColorStop(0.5, `rgb(${(gr + v) | 0},${(gg + v) | 0},${(gb + v) | 0})`);
      gGrad.addColorStop(1, `rgb(${Math.max(24, gr + v - 14) | 0},${Math.max(28, gg + v - 12) | 0},${Math.max(32, gb + v - 10) | 0})`);
      ax.fillStyle = gGrad;
      ax.fillRect(paneX, winY, paneW, winH);

      // Subtle interior blinds/ceiling reflection
      if (h2 > 0.42) {
        const blindH = winH * (0.18 + h1 * 0.42);
        ax.fillStyle = "rgba(195, 204, 212, 0.12)";
        ax.fillRect(paneX + 2, winY + 2, paneW - 4, blindH);
      }
      // Subtle interior ceiling slab behind glass
      ax.fillStyle = "rgba(16, 22, 28, 0.18)";
      ax.fillRect(paneX, winY, paneW, 5);

      const rVal = (20 + h1 * 18) | 0;
      rx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rx.fillRect(paneX, winY, paneW, winH);

      const mVal = (82 + h2 * 24) | 0;
      mx.fillStyle = `rgb(${mVal},${mVal},${mVal})`;
      mx.fillRect(paneX, winY, paneW, winH);

      bx.fillStyle = "#626262";
      bx.fillRect(paneX, winY, paneW, winH);

      if (floorLit && h1 < litChance) {
        paintLitWindow(ex, paneX + 2, winY + 3, paneW - 4, winH - 5, h1, h2, h3, true);
      }

      // Fine vertical mullions
      ax.fillStyle = opts.mullionHex;
      ax.fillRect(x0, winY, mullionW, winH + 2);
      ax.fillRect(x0 + bw - mullionW, winY, mullionW, winH + 2);
      rx.fillStyle = "#707070";
      rx.fillRect(x0, winY, mullionW, winH + 2);
      rx.fillRect(x0 + bw - mullionW, winY, mullionW, winH + 2);
      mx.fillStyle = "#b0b0b0";
      mx.fillRect(x0, winY, mullionW, winH + 2);
      mx.fillRect(x0 + bw - mullionW, winY, mullionW, winH + 2);
      bx.fillStyle = "#e8e8e8";
      bx.fillRect(x0, winY, mullionW, winH + 2);
      bx.fillRect(x0 + bw - mullionW, winY, mullionW, winH + 2);
    }
  }

  addFineNoise(ax, W, H, 4, opts.seed + 31);

  const map = toTexture(ac, true);
  const roughnessMap = toTexture(rc, false);
  const metalnessMap = toTexture(mc, false);
  const bumpMap = toTexture(bc, false);
  const emissiveMap = toTexture(ec, true);
  return {
    map, roughnessMap, metalnessMap, bumpMap, emissiveMap,
    dispose() { map.dispose(); roughnessMap.dispose(); metalnessMap.dispose(); bumpMap.dispose(); emissiveMap.dispose(); },
  };
}

// ---------- 2. Photographic Concrete / Balcony Condo (16m x 16m = 5 floors x 4 wide bays) ----------
// Low-contrast realistic Bangkok condo: weathered warm-grey concrete, cantilevered balcony shadow bands,
// glazed sliding doors with soft sky reflection (never harsh black squares!), and natural sparse night lighting.
function createConcreteCondoSet(seed = 21): PBRTextureSet {
  const W = 512, H = 512;
  const [ac, ax] = makeCanvas(W, H)!;
  const [rc, rx] = makeCanvas(W, H)!;
  const [mc, mx] = makeCanvas(W, H)!;
  const [bc, bx] = makeCanvas(W, H)!;
  const [ec, ex] = makeCanvas(W, H)!;

  // Muted weathered Bangkok precast concrete (realistic albedo ~0.72, not blown-out white)
  ax.fillStyle = "#bdb8ae";
  ax.fillRect(0, 0, W, H);
  rx.fillStyle = "#dedede";
  rx.fillRect(0, 0, W, H);
  mx.fillStyle = "#080808";
  mx.fillRect(0, 0, W, H);
  bx.fillStyle = "#c8c8c8";
  bx.fillRect(0, 0, W, H);
  ex.fillStyle = "#000000";
  ex.fillRect(0, 0, W, H);

  const floors = 5;
  const bays = 4;
  const fh = H / floors;
  const bw = W / bays;

  for (let f = 0; f < floors; f++) {
    const y0 = f * fh;
    const slabH = fh * 0.21;
    const winY = y0 + slabH + 5;
    const winH = fh - slabH - 10;

    // Horizontal precast balcony slab + subtle weathering & soft cast shadow below
    ax.fillStyle = "#ccc7bd";
    ax.fillRect(0, y0, W, slabH);
    ax.fillStyle = "rgba(60, 56, 50, 0.16)";
    ax.fillRect(0, y0 + slabH - 2, W, 2);
    const shGrad = ax.createLinearGradient(0, y0 + slabH, 0, y0 + slabH + 20);
    shGrad.addColorStop(0, "rgba(28, 30, 34, 0.34)");
    shGrad.addColorStop(1, "rgba(28, 30, 34, 0)");
    ax.fillStyle = shGrad;
    ax.fillRect(0, y0 + slabH, W, 20);
    bx.fillStyle = "#f2f2f2";
    bx.fillRect(0, y0, W, slabH);

    for (let b = 0; b < bays; b++) {
      const x0 = b * bw;
      const h1 = hash(b + f * 7, f * 2.9, seed);
      const h2 = hash(b * 3.3, f + 13, seed + 5);
      const h3 = hash(b * 5.7, f * 4.1, seed + 17);

      // Subtle concrete panel weathering & rain streaks
      ax.fillStyle = `rgba(90, 84, 76, ${(0.03 + h2 * 0.07).toFixed(3)})`;
      ax.fillRect(x0, y0 + slabH, bw, fh - slabH);
      ax.fillStyle = "rgba(65, 62, 56, 0.16)";
      ax.fillRect(x0, y0 + slabH, 2, fh - slabH);

      // Recessed balcony bay (soft architectural grey-blue glass, NOT pure black!)
      const padX = 16;
      const gx = x0 + padX;
      const gw = bw - padX * 2;

      // Soft shaded alcove
      ax.fillStyle = "#525962";
      ax.fillRect(gx, winY, gw, winH);

      // Realistic sky-reflecting sliding glass doors
      const glassGrad = ax.createLinearGradient(gx, winY, gx, winY + winH);
      glassGrad.addColorStop(0, "#687a87");
      glassGrad.addColorStop(0.45, "#4c5c68");
      glassGrad.addColorStop(1, "#3b4752");
      ax.fillStyle = glassGrad;
      ax.fillRect(gx + 3, winY + 3, gw - 6, winH - 6);

      // Subtle light curtains inside some condos (breaks up dark window uniformity!)
      if (h2 > 0.38) {
        ax.fillStyle = "rgba(218, 214, 205, 0.24)";
        ax.fillRect(gx + 5, winY + 4, (gw - 10) * (0.35 + h1 * 0.45), winH * 0.62);
      }

      // Slim dark aluminum door frames
      ax.fillStyle = "#3a4048";
      ax.fillRect(gx + gw * 0.5 - 1.5, winY + 2, 3, winH - 4);
      ax.fillRect(gx + 2, winY + 2, gw - 4, 2.5);

      // Frosted/tinted glass balcony balustrade on lower 42% (brightens lower bay naturally!)
      const railY = winY + winH * 0.56;
      const railH = winH * 0.44;
      ax.fillStyle = "rgba(182, 198, 208, 0.34)";
      ax.fillRect(gx - 2, railY, gw + 4, railH);
      ax.fillStyle = "#586068";
      ax.fillRect(gx - 2, railY, gw + 4, 2.5);

      // Glass roughness & metalness
      rx.fillStyle = "#2c2c2c";
      rx.fillRect(gx + 3, winY + 3, gw - 6, winH - 6);
      mx.fillStyle = "#4c4c4c";
      mx.fillRect(gx + 3, winY + 3, gw - 6, winH - 6);

      bx.fillStyle = "#454545";
      bx.fillRect(gx, winY, gw, winH);
      bx.fillStyle = "#dcdcdc";
      bx.fillRect(gx - 2, railY, gw + 4, 4);

      // Sparse, natural-luminance residential night lighting (~24% lit)
      if (h1 < 0.24) {
        paintLitWindow(ex, gx + 4, winY + 4, gw - 8, winH * 0.54, h1, h2, h3, false);
      }
    }
  }

  addFineNoise(ax, W, H, 9, seed + 19);
  addFineNoise(rx, W, H, 14, seed + 23);

  const map = toTexture(ac, true);
  const roughnessMap = toTexture(rc, false);
  const metalnessMap = toTexture(mc, false);
  const bumpMap = toTexture(bc, false);
  const emissiveMap = toTexture(ec, true);
  return {
    map, roughnessMap, metalnessMap, bumpMap, emissiveMap,
    dispose() { map.dispose(); roughnessMap.dispose(); metalnessMap.dispose(); bumpMap.dispose(); emissiveMap.dispose(); },
  };
}

// ---------- 3. Bangkok Weathered Masonry / Plaster Shophouse & Mid-Rise ----------
function createMasonryFacadeSet(seed = 43): PBRTextureSet {
  const W = 512, H = 512;
  const [ac, ax] = makeCanvas(W, H)!;
  const [rc, rx] = makeCanvas(W, H)!;
  const [mc, mx] = makeCanvas(W, H)!;
  const [bc, bx] = makeCanvas(W, H)!;
  const [ec, ex] = makeCanvas(W, H)!;

  ax.fillStyle = "#bab2a5";
  ax.fillRect(0, 0, W, H);
  rx.fillStyle = "#e6e6e6";
  rx.fillRect(0, 0, W, H);
  mx.fillStyle = "#060606";
  mx.fillRect(0, 0, W, H);
  bx.fillStyle = "#c0c0c0";
  bx.fillRect(0, 0, W, H);
  ex.fillStyle = "#000000";
  ex.fillRect(0, 0, W, H);

  // Subtle horizontal plaster/concrete weathering bands
  for (let y = 0; y < H; y += 12) {
    ax.fillStyle = y % 24 === 0 ? "rgba(65,58,50,0.07)" : "rgba(255,255,255,0.04)";
    ax.fillRect(0, y, W, 1.5);
  }

  const floors = 5;
  const bays = 6;
  const fh = H / floors;
  const bw = W / bays;

  for (let f = 0; f < floors; f++) {
    const y0 = f * fh;
    // Weathered concrete floor band & rain staining underneath
    ax.fillStyle = "#c8c0b4";
    ax.fillRect(0, y0, W, 11);
    const stain = ax.createLinearGradient(0, y0 + 11, 0, y0 + 26);
    stain.addColorStop(0, "rgba(48,44,38,0.24)");
    stain.addColorStop(1, "rgba(48,44,38,0)");
    ax.fillStyle = stain;
    ax.fillRect(0, y0 + 11, W, 15);
    bx.fillStyle = "#ececec";
    bx.fillRect(0, y0, W, 11);

    for (let b = 0; b < bays; b++) {
      const x0 = b * bw;
      const h1 = hash(b + f * 9, f * 5.3, seed);
      const h2 = hash(b * 4.7, f + 3, seed + 11);
      const h3 = hash(b * 3.1, f * 8.3, seed + 29);

      // Smaller, realistic residential window proportions (less blocky!)
      const wx = x0 + 18;
      const wy = y0 + 24;
      const ww = bw - 36;
      const wh = fh - 42;

      // Subtle Bangkok sun-hood / brow above window
      ax.fillStyle = "#cec7bc";
      ax.fillRect(wx - 4, wy - 6, ww + 8, 5);
      ax.fillStyle = "rgba(35,32,28,0.28)";
      ax.fillRect(wx - 3, wy - 1, ww + 6, 4);

      // Soft rain streak under sill
      const streak = ax.createLinearGradient(wx, wy + wh, wx, wy + wh + 18);
      streak.addColorStop(0, "rgba(58,52,46,0.20)");
      streak.addColorStop(1, "rgba(58,52,46,0)");
      ax.fillStyle = streak;
      ax.fillRect(wx - 2, wy + wh, ww + 4, 18);

      // Window frame & muted sky-reflecting glass (not stark black!)
      ax.fillStyle = "#484d54";
      ax.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      const wg = ax.createLinearGradient(wx, wy, wx, wy + wh);
      wg.addColorStop(0, "#5e6e7a");
      wg.addColorStop(1, "#3f4c57");
      ax.fillStyle = wg;
      ax.fillRect(wx, wy, ww, wh);

      if (h2 > 0.45) {
        ax.fillStyle = "rgba(215, 208, 198, 0.25)";
        ax.fillRect(wx + 2, wy + 2, ww * 0.45, wh - 4);
      }

      // Thin cross mullion & concrete sill
      ax.fillStyle = "#3e434a";
      ax.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      ax.fillRect(wx, wy + wh * 0.46, ww, 2);
      ax.fillStyle = "#cfc8bc";
      ax.fillRect(wx - 4, wy + wh + 1, ww + 8, 4);

      rx.fillStyle = "#2c2c2c";
      rx.fillRect(wx, wy, ww, wh);
      mx.fillStyle = "#444444";
      mx.fillRect(wx, wy, ww, wh);
      bx.fillStyle = "#484848";
      bx.fillRect(wx, wy, ww, wh);
      bx.fillStyle = "#f0f0f0";
      bx.fillRect(wx - 4, wy - 6, ww + 8, 5);

      if (h1 < 0.21) {
        paintLitWindow(ex, wx + 2, wy + 2, ww - 4, wh - 4, h1, h2, h3, false);
      }
    }
  }

  addFineNoise(ax, W, H, 11, seed + 41);
  addFineNoise(rx, W, H, 15, seed + 47);

  const map = toTexture(ac, true);
  const roughnessMap = toTexture(rc, false);
  const metalnessMap = toTexture(mc, false);
  const bumpMap = toTexture(bc, false);
  const emissiveMap = toTexture(ec, true);
  return {
    map, roughnessMap, metalnessMap, bumpMap, emissiveMap,
    dispose() { map.dispose(); roughnessMap.dispose(); metalnessMap.dispose(); bumpMap.dispose(); emissiveMap.dispose(); },
  };
}

// ---------- 4. Ground-Floor Storefront / Retail Podium ----------
function createStorefrontSet(seed = 67): PBRTextureSet {
  const W = 512, H = 256;
  const [ac, ax] = makeCanvas(W, H)!;
  const [rc, rx] = makeCanvas(W, H)!;
  const [mc, mx] = makeCanvas(W, H)!;
  const [bc, bx] = makeCanvas(W, H)!;
  const [ec, ex] = makeCanvas(W, H)!;

  ax.fillStyle = "#62615e";
  ax.fillRect(0, 0, W, H);
  rx.fillStyle = "#a0a0a0";
  rx.fillRect(0, 0, W, H);
  mx.fillStyle = "#161616";
  mx.fillRect(0, 0, W, H);
  bx.fillStyle = "#d0d0d0";
  bx.fillRect(0, 0, W, H);
  ex.fillStyle = "#000000";
  ex.fillRect(0, 0, W, H);

  const bays = 4;
  const bw = W / bays;

  // Canopy / fascia band at top
  ax.fillStyle = "#44474d";
  ax.fillRect(0, 0, W, 38);
  bx.fillStyle = "#f2f2f2";
  bx.fillRect(0, 0, W, 38);

  for (let b = 0; b < bays; b++) {
    const x0 = b * bw;
    const h1 = hash(b * 3.1, 7.7, seed);
    const h2 = hash(b * 6.3, 2.1, seed + 5);
    const h3 = hash(b * 2.7, 9.4, seed + 11);
    const colW = 22;
    const sx = x0 + colW * 0.5;
    const sw = bw - colW;
    const sy = 50;
    const sh = H - 62;

    const gGrad = ax.createLinearGradient(sx, sy, sx, sy + sh);
    gGrad.addColorStop(0, "#38434d");
    gGrad.addColorStop(0.6, "#2c3640");
    gGrad.addColorStop(1, "#20272e");
    ax.fillStyle = gGrad;
    ax.fillRect(sx, sy, sw, sh);

    ax.fillStyle = "rgba(225, 198, 152, 0.14)";
    ax.fillRect(sx + 6, sy + sh * 0.28, sw - 12, sh * 0.62);

    ax.fillStyle = "#32373e";
    ax.fillRect(sx + sw * 0.33, sy, 3, sh);
    ax.fillRect(sx + sw * 0.67, sy, 3, sh);
    ax.fillRect(sx, sy + sh * 0.24, sw, 3);

    ax.fillStyle = "#7a7872";
    ax.fillRect(x0, 38, colW * 0.5, H - 38);
    ax.fillRect(x0 + bw - colW * 0.5, 38, colW * 0.5, H - 38);

    rx.fillStyle = "#222222";
    rx.fillRect(sx, sy, sw, sh);
    mx.fillStyle = "#4c4c4c";
    mx.fillRect(sx, sy, sw, sh);
    bx.fillStyle = "#404040";
    bx.fillRect(sx, sy, sw, sh);

    if (h1 < 0.58) {
      paintLitWindow(ex, sx + 4, sy + sh * 0.24, sw - 8, sh * 0.72, h1, h2, h3, false);
    }
  }

  addFineNoise(ax, W, H, 7, seed + 13);

  const map = toTexture(ac, true);
  const roughnessMap = toTexture(rc, false);
  const metalnessMap = toTexture(mc, false);
  const bumpMap = toTexture(bc, false);
  const emissiveMap = toTexture(ec, true);
  return {
    map, roughnessMap, metalnessMap, bumpMap, emissiveMap,
    dispose() { map.dispose(); roughnessMap.dispose(); metalnessMap.dispose(); bumpMap.dispose(); emissiveMap.dispose(); },
  };
}

// ---------- 5. Roof Concrete / Gravel Membrane ----------
function createRoofSet(seed = 81): PBRTextureSet {
  const W = 256, H = 256;
  const [ac, ax] = makeCanvas(W, H)!;
  const [rc, rx] = makeCanvas(W, H)!;
  const [bc, bx] = makeCanvas(W, H)!;

  ax.fillStyle = "#85837d";
  ax.fillRect(0, 0, W, H);
  rx.fillStyle = "#e8e8e8";
  rx.fillRect(0, 0, W, H);
  bx.fillStyle = "#808080";
  bx.fillRect(0, 0, W, H);

  for (let i = 0; i < 4; i++) {
    const pos = i * 64;
    ax.fillStyle = "rgba(45,44,40,0.18)";
    ax.fillRect(pos, 0, 2, H);
    ax.fillRect(0, pos, W, 2);
    bx.fillStyle = "#484848";
    bx.fillRect(pos, 0, 2, H);
    bx.fillRect(0, pos, W, 2);
  }
  for (let p = 0; p < 22; p++) {
    const px = hash(p, 1.3, seed) * W;
    const py = hash(p, 5.7, seed) * H;
    const pr = 12 + hash(p, 9.1, seed) * 34;
    const grad = ax.createRadialGradient(px, py, 2, px, py, pr);
    grad.addColorStop(0, "rgba(44,42,38,0.18)");
    grad.addColorStop(1, "rgba(44,42,38,0)");
    ax.fillStyle = grad;
    ax.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }

  addFineNoise(ax, W, H, 15, seed + 5);
  addFineNoise(rx, W, H, 18, seed + 7);
  addFineNoise(bx, W, H, 26, seed + 9);

  const map = toTexture(ac, true);
  const roughnessMap = toTexture(rc, false);
  const bumpMap = toTexture(bc, false);
  return {
    map, roughnessMap, bumpMap,
    dispose() { map.dispose(); roughnessMap.dispose(); bumpMap.dispose(); },
  };
}

// ---------- 6. Weathered Asphalt Road Surface ----------
function createAsphaltSet(seed = 101): PBRTextureSet {
  const W = 512, H = 512;
  const [ac, ax] = makeCanvas(W, H)!;
  const [rc, rx] = makeCanvas(W, H)!;
  const [bc, bx] = makeCanvas(W, H)!;

  ax.fillStyle = "#34373c";
  ax.fillRect(0, 0, W, H);
  rx.fillStyle = "#d2d2d2";
  rx.fillRect(0, 0, W, H);
  bx.fillStyle = "#808080";
  bx.fillRect(0, 0, W, H);

  // Subtle darker oil-stained lane centers & polished tire tracks
  const tracks = [0.22, 0.34, 0.66, 0.78];
  for (const t of tracks) {
    const tx = t * W;
    const tg = ax.createLinearGradient(tx - 26, 0, tx + 26, 0);
    tg.addColorStop(0, "rgba(18,20,24,0)");
    tg.addColorStop(0.5, "rgba(18,20,24,0.26)");
    tg.addColorStop(1, "rgba(18,20,24,0)");
    ax.fillStyle = tg;
    ax.fillRect(tx - 26, 0, 52, H);

    const rg = rx.createLinearGradient(tx - 26, 0, tx + 26, 0);
    rg.addColorStop(0, "rgba(155,155,155,0)");
    rg.addColorStop(0.5, "rgba(105,105,105,0.52)");
    rg.addColorStop(1, "rgba(155,155,155,0)");
    rx.fillStyle = rg;
    rx.fillRect(tx - 26, 0, 52, H);
  }

  for (let i = 0; i < 18; i++) {
    const px = hash(i, 2.1, seed) * W;
    const py = hash(i, 6.3, seed) * H;
    const pw = 24 + hash(i, 4.4, seed) * 65;
    const ph = 18 + hash(i, 8.8, seed) * 55;
    ax.fillStyle = i % 2 === 0 ? "rgba(24,26,30,0.18)" : "rgba(86,90,94,0.10)";
    ax.fillRect(px, py, pw, ph);
  }

  addFineNoise(ax, W, H, 16, seed + 3);
  addFineNoise(rx, W, H, 22, seed + 5);
  addFineNoise(bx, W, H, 36, seed + 7);

  const map = toTexture(ac, true);
  const roughnessMap = toTexture(rc, false);
  const bumpMap = toTexture(bc, false);
  return {
    map, roughnessMap, bumpMap,
    dispose() { map.dispose(); roughnessMap.dispose(); bumpMap.dispose(); },
  };
}

// ---------- 7. Concrete Sidewalk & Paving ----------
function createPavingSet(seed = 121): PBRTextureSet {
  const W = 256, H = 256;
  const [ac, ax] = makeCanvas(W, H)!;
  const [rc, rx] = makeCanvas(W, H)!;
  const [bc, bx] = makeCanvas(W, H)!;

  ax.fillStyle = "#aea99f";
  ax.fillRect(0, 0, W, H);
  rx.fillStyle = "#dedede";
  rx.fillRect(0, 0, W, H);
  bx.fillStyle = "#909090";
  bx.fillRect(0, 0, W, H);

  const tile = 32;
  for (let y = 0; y < H; y += tile) {
    for (let x = 0; x < W; x += tile) {
      const v = (hash(x, y, seed) - 0.5) * 16;
      ax.fillStyle = `rgb(${(172 + v) | 0},${(168 + v) | 0},${(160 + v) | 0})`;
      ax.fillRect(x + 1, y + 1, tile - 2, tile - 2);
      ax.fillStyle = "rgba(62,58,52,0.34)";
      ax.fillRect(x, y, tile, 1.5);
      ax.fillRect(x, y, 1.5, tile);
      bx.fillStyle = "#505050";
      bx.fillRect(x, y, tile, 1.5);
      bx.fillRect(x, y, 1.5, tile);
    }
  }
  addFineNoise(ax, W, H, 9, seed + 11);
  addFineNoise(bx, W, H, 18, seed + 13);

  const map = toTexture(ac, true);
  const roughnessMap = toTexture(rc, false);
  const bumpMap = toTexture(bc, false);
  return {
    map, roughnessMap, bumpMap,
    dispose() { map.dispose(); roughnessMap.dispose(); bumpMap.dispose(); },
  };
}

// ---------- 8. Subtle Weathered Urban Ground (soft low-contrast concrete & urban earth, zero grid pattern) ----------
function createUrbanGroundSet(seed = 141): PBRTextureSet {
  const W = 512, H = 512;
  const [ac, ax] = makeCanvas(W, H)!;
  const [rc, rx] = makeCanvas(W, H)!;
  const [bc, bx] = makeCanvas(W, H)!;

  ax.fillStyle = "#7f7e78";
  ax.fillRect(0, 0, W, H);
  rx.fillStyle = "#ececec";
  rx.fillRect(0, 0, W, H);
  bx.fillStyle = "#808080";
  bx.fillRect(0, 0, W, H);

  // Soft overlapping organic weathered concrete / tarmac / subtle urban soil patches (tile-wrapped cleanly)
  for (let i = 0; i < 90; i++) {
    const px = hash(i, 1.7, seed) * W;
    const py = hash(i, 4.9, seed) * H;
    const pr = 26 + hash(i, 7.1, seed) * 78;
    const tone = hash(i, 12.1, seed);
    let rgba = "rgba(116, 115, 110, 0.24)";
    if (tone < 0.35) rgba = "rgba(100, 100, 96, 0.22)";
    else if (tone < 0.7) rgba = "rgba(138, 135, 128, 0.22)";
    else rgba = "rgba(104, 110, 96, 0.16)";

    for (const ox of [-W, 0, W]) {
      for (const oy of [-H, 0, H]) {
        const cx = px + ox, cy = py + oy;
        if (cx + pr < 0 || cx - pr > W || cy + pr < 0 || cy - pr > H) continue;
        const g = ax.createRadialGradient(cx, cy, 4, cx, cy, pr);
        g.addColorStop(0, rgba);
        g.addColorStop(1, "rgba(128,128,124,0)");
        ax.fillStyle = g;
        ax.fillRect(cx - pr, cy - pr, pr * 2, pr * 2);
      }
    }
  }
  addFineNoise(ax, W, H, 10, seed + 5);
  addFineNoise(bx, W, H, 18, seed + 7);

  const map = toTexture(ac, true);
  const roughnessMap = toTexture(rc, false);
  const bumpMap = toTexture(bc, false);
  return {
    map, roughnessMap, bumpMap,
    dispose() { map.dispose(); roughnessMap.dispose(); bumpMap.dispose(); },
  };
}

// ---------- 9. Natural Mottled Tropical Park Turf ----------
function createTurfSet(seed = 161): PBRTextureSet {
  const W = 256, H = 256;
  const [ac, ax] = makeCanvas(W, H)!;
  const [rc, rx] = makeCanvas(W, H)!;
  const [bc, bx] = makeCanvas(W, H)!;

  ax.fillStyle = "#566b3c";
  ax.fillRect(0, 0, W, H);
  rx.fillStyle = "#f0f0f0";
  rx.fillRect(0, 0, W, H);
  bx.fillStyle = "#808080";
  bx.fillRect(0, 0, W, H);

  // Mottled grass, dry patches, shaded moss, and subtle soil variation
  for (let i = 0; i < 65; i++) {
    const px = hash(i, 1.3, seed) * W;
    const py = hash(i, 4.7, seed) * H;
    const pr = 10 + hash(i, 7.9, seed) * 28;
    const kind = hash(i, 11.1, seed);
    const g = ax.createRadialGradient(px, py, 2, px, py, pr);
    if (kind < 0.35) {
      g.addColorStop(0, "rgba(64, 82, 42, 0.38)");
      g.addColorStop(1, "rgba(64, 82, 42, 0)");
    } else if (kind < 0.72) {
      g.addColorStop(0, "rgba(102, 114, 62, 0.32)");
      g.addColorStop(1, "rgba(102, 114, 62, 0)");
    } else {
      g.addColorStop(0, "rgba(96, 86, 60, 0.28)"); // subtle bare soil / dry grass
      g.addColorStop(1, "rgba(96, 86, 60, 0)");
    }
    ax.fillStyle = g;
    ax.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
  addFineNoise(ax, W, H, 15, seed + 5);
  addFineNoise(bx, W, H, 32, seed + 9);

  const map = toTexture(ac, true);
  const roughnessMap = toTexture(rc, false);
  const bumpMap = toTexture(bc, false);
  return {
    map, roughnessMap, bumpMap,
    dispose() { map.dispose(); roughnessMap.dispose(); bumpMap.dispose(); },
  };
}

// ---------- 10. Alpha-Cutout Organic Leaf-Cluster Texture for Realistic Trees ----------
function createFoliageAlphaTexture(seed = 201): THREE.CanvasTexture {
  const W = 256, H = 256;
  const [canvas, ctx] = makeCanvas(W, H)!;
  ctx.clearRect(0, 0, W, H);

  // Paint ~120 overlapping organic tropical leaves radiating in a natural irregular cluster
  // with dark inner canopy occlusion and sunlit outer leaf tips!
  for (let i = 0; i < 130; i++) {
    const a = hash(i, 1.7, seed) * Math.PI * 2;
    const r = Math.pow(hash(i, 3.9, seed), 0.65) * 92;
    const cx = W * 0.5 + Math.cos(a) * r;
    const cy = H * 0.5 + Math.sin(a) * r;
    const rx = 10 + hash(i, 6.1, seed) * 14;
    const ry = 5 + hash(i, 8.3, seed) * 8;
    const rot = a + (hash(i, 10.7, seed) - 0.5) * 1.4;

    // Inner leaves darker (canopy AO), outer leaves brighter (sun-kissed)
    const distNorm = r / 96;
    const shade = 0.52 + distNorm * 0.48 + (hash(i, 12.9, seed) - 0.5) * 0.16;
    const lr = Math.min(255, (148 * shade) | 0);
    const lg = Math.min(255, (186 * shade) | 0);
    const lb = Math.min(255, (108 * shade) | 0);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${lr},${lg},${lb})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface FacadeTextures {
  glass: PBRTextureSet;
  concrete: PBRTextureSet;
  masonry: PBRTextureSet;
  storefront: PBRTextureSet;
  roof: PBRTextureSet;
  paving: PBRTextureSet;
  dispose(): void;
}

/** Generate only the 6 PBR facade/roof/trim texture sets actually bound by stylized3d (cuts startup CPU & GPU VRAM ~45%). */
export function createFacadeTextures(): FacadeTextures | null {
  if (typeof document === "undefined") return null;
  const glass = createGlassFacadeSet({
    glassBase: [66, 86, 100],
    spandrelHex: "#46505a",
    mullionHex: "#2d343c",
    seed: 11,
    litChance: 0.24,
  });
  const concrete = createConcreteCondoSet(21);
  const masonry = createMasonryFacadeSet(43);
  const storefront = createStorefrontSet(67);
  const roof = createRoofSet(81);
  const paving = createPavingSet(121);
  return {
    glass, concrete, masonry, storefront, roof, paving,
    dispose() {
      glass.dispose();
      concrete.dispose();
      masonry.dispose();
      storefront.dispose();
      roof.dispose();
      paving.dispose();
    },
  };
}

export function createCityTextures(): CityTextures | null {
  if (typeof document === "undefined") return null;
  const glass = createGlassFacadeSet({
    glassBase: [66, 86, 100],
    spandrelHex: "#46505a",
    mullionHex: "#2d343c",
    seed: 11,
    litChance: 0.24,
  });
  const concrete = createConcreteCondoSet(21);
  const masonry = createMasonryFacadeSet(43);
  const storefront = createStorefrontSet(67);
  const designA = createGlassFacadeSet({
    glassBase: [54, 98, 104],
    spandrelHex: "#cbc8bf",
    mullionHex: "#28343a",
    seed: 91,
    litChance: 0.34,
  });
  const designB = createGlassFacadeSet({
    glassBase: [86, 72, 62],
    spandrelHex: "#ccc2b5",
    mullionHex: "#3a2f29",
    seed: 97,
    litChance: 0.34,
  });
  const roof = createRoofSet(81);
  const asphalt = createAsphaltSet(101);
  const paving = createPavingSet(121);
  const ground = createUrbanGroundSet(141);
  const turf = createTurfSet(161);
  const foliageAlpha = createFoliageAlphaTexture(201);

  return {
    glass, concrete, masonry, storefront, designA, designB, roof, asphalt, paving, ground, turf, foliageAlpha,
    dispose() {
      glass.dispose();
      concrete.dispose();
      masonry.dispose();
      storefront.dispose();
      designA.dispose();
      designB.dispose();
      roof.dispose();
      asphalt.dispose();
      paving.dispose();
      ground.dispose();
      turf.dispose();
      foliageAlpha.dispose();
    },
  };
}

/**
 * Generates a physically-plausible PMREM sky + sun + urban ground bounce environment texture
 * for realistic reflections on glass curtain walls, vehicles, and metal surfaces.
 */
export function createSkyEnvMap(
  renderer: THREE.WebGLRenderer,
  time: "day" | "dusk" | "night",
): THREE.Texture | null {
  const pair = makeCanvas(512, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (time === "day") {
    grad.addColorStop(0.0, "#3b7ec2");
    grad.addColorStop(0.35, "#8cc2e8");
    grad.addColorStop(0.49, "#e6eef2");
    grad.addColorStop(0.52, "#9a958c");
    grad.addColorStop(1.0, "#595752");
  } else if (time === "dusk") {
    grad.addColorStop(0.0, "#1c2a52");
    grad.addColorStop(0.32, "#59527a");
    grad.addColorStop(0.48, "#f2965c");
    grad.addColorStop(0.52, "#6a4c42");
    grad.addColorStop(1.0, "#2b2524");
  } else {
    grad.addColorStop(0.0, "#070c18");
    grad.addColorStop(0.38, "#142038");
    grad.addColorStop(0.50, "#283248");
    grad.addColorStop(0.54, "#242228");
    grad.addColorStop(1.0, "#101216");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  if (time !== "night") {
    ctx.fillStyle = time === "day" ? "rgba(255,255,255,0.28)" : "rgba(255,195,140,0.22)";
    for (let i = 0; i < 16; i++) {
      const cx = hash(i, 2.3, 19) * 512;
      const cy = 36 + hash(i, 6.1, 19) * 72;
      const rx = 28 + hash(i, 8.7, 19) * 56;
      const ry = 5 + hash(i, 3.9, 19) * 11;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const sunX = time === "dusk" ? 96 : 360;
  const sunY = time === "dusk" ? 114 : 68;
  const sunR = time === "night" ? 18 : 34;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 1, sunX, sunY, sunR);
  if (time === "day") {
    sunGrad.addColorStop(0, "rgba(255, 252, 238, 1.0)");
    sunGrad.addColorStop(0.3, "rgba(255, 244, 210, 0.7)");
    sunGrad.addColorStop(1, "rgba(255, 240, 200, 0)");
  } else if (time === "dusk") {
    sunGrad.addColorStop(0, "rgba(255, 210, 145, 1.0)");
    sunGrad.addColorStop(0.35, "rgba(255, 138, 72, 0.65)");
    sunGrad.addColorStop(1, "rgba(255, 120, 60, 0)");
  } else {
    sunGrad.addColorStop(0, "rgba(190, 212, 255, 0.6)");
    sunGrad.addColorStop(1, "rgba(120, 150, 220, 0)");
  }
  ctx.fillStyle = sunGrad;
  ctx.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT.texture;
}
