import { ThemeMode } from '../types/astronomy';

export type StarSpriteTier = 0 | 1 | 2;

export interface SkySafariStarMetrics {
  tier: StarSpriteTier;
  coreRadius: number;
  spriteRadius: number;
  baseAlpha: number;
}

/**
 * SkySafari-calibrated B-V color index stops (vivid spectral halos around pure white cores).
 * Calibrated directly against real Hipparcos stars:
 *   -0.11 (ζ² CrB)   -> icy sky-blue
 *   +0.08 (ν² Boo)   -> cool silver-white
 *   +0.19 (Seginus)  -> luminous pearl-white
 *   +0.31 (Alkalurops) -> warm champagne-white
 *   +0.88 (φ Boo)    -> vivid golden-yellow
 *   +0.96 (Nekkar)   -> rich warm gold
 *   +1.16 (A Boo)    -> honey-amber
 *   +1.53 (μ CrB)    -> fiery tangerine-orange
 *   +1.60 (ν¹ Boo)   -> deep amber-orange
 */
const BV_COLOR_STOPS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.35, 108, 188, 255],
  [-0.12, 146, 214, 255],
  [0.06, 206, 232, 255],
  [0.2, 248, 245, 226],
  [0.36, 255, 244, 196],
  [0.6, 255, 232, 128],
  [0.88, 255, 214, 66],
  [1.15, 255, 184, 50],
  [1.45, 255, 134, 38],
  [1.68, 255, 98, 28],
  [2.1, 255, 68, 26],
];

const RED_NIGHT_STOPS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.35, 255, 132, 122],
  [0.35, 252, 92, 82],
  [1.05, 238, 60, 52],
  [2.1, 214, 38, 34],
];

const BV_MIN = -0.35;
const BV_MAX = 2.05;
const BV_BINS = 24;

const spriteCache = new Map<string, HTMLCanvasElement>();

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function interpolateStops(
  bv: number,
  stops: ReadonlyArray<readonly [number, number, number, number]>
): [number, number, number] {
  const clampedBv = Number.isFinite(bv) ? bv : 0.6;
  if (clampedBv <= stops[0][0]) {
    return [stops[0][1], stops[0][2], stops[0][3]];
  }
  const last = stops[stops.length - 1];
  if (clampedBv >= last[0]) {
    return [last[1], last[2], last[3]];
  }
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (clampedBv <= b[0]) {
      const t = (clampedBv - a[0]) / (b[0] - a[0]);
      return [
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t),
        Math.round(a[3] + (b[3] - a[3]) * t),
      ];
    }
  }
  return [last[1], last[2], last[3]];
}

/**
 * Continuous SkySafari-style spectral RGB color from B-V index.
 */
export function bvToSkySafariRgb(bv: number): [number, number, number] {
  return interpolateStops(bv, BV_COLOR_STOPS);
}

export function bvToSkySafariHex(bv: number): string {
  const [r, g, b] = bvToSkySafariRgb(bv);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`;
}

/**
 * Physically modeled Moffat + Gaussian PSF star sprite baked once into an offscreen canvas.
 * Produces a crisp white-hot core melting smoothly into a vivid, ring-free spectral halo.
 */
function buildPsfSprite(
  rgb: [number, number, number],
  tier: StarSpriteTier,
  isRedNight: boolean
): HTMLCanvasElement {
  const size = tier === 2 ? 128 : tier === 1 ? 64 : 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = size * 0.5;
  const sr = rgb[0] / 255;
  const sg = rgb[1] / 255;
  const sb = rgb[2] / 255;

  // Core highlight target: blazing pure white in dark theme, soft bright rose-red in scotopic red theme
  const coreTargetR = 1.0;
  const coreTargetG = isRedNight ? 0.62 : 1.0;
  const coreTargetB = isRedNight ? 0.58 : 1.0;

  for (let y = 0; y < size; y++) {
    const dy = y + 0.5 - half;
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - half;
      const u = Math.hypot(dx, dy) / half;
      if (u >= 1.0) continue;

      let energy = 0;
      let alpha = 0;
      let coreWhiteMix = 0;

      if (tier === 2) {
        // Bright landmark star: compact white-hot core + rich chromatic corona + wide gossamer Moffat halo
        const coreI = 3.25 * Math.exp(-Math.pow(u / 0.142, 2.25));
        const coronaI = 0.88 * Math.pow(1 + (u / 0.245) * (u / 0.245), -2.05);
        const outerHaloI = 0.195 * Math.pow(1 + (u / 0.48) * (u / 0.48), -1.75);
        const edgeWin = smoothstep(1.0, 0.72, u);
        energy = (coreI + coronaI + outerHaloI) * edgeWin;
        alpha = Math.min(1, 1 - Math.exp(-1.42 * energy));
        coreWhiteMix = Math.pow(clamp((energy - 0.82) / 1.95, 0, 1), 0.85);
      } else if (tier === 1) {
        // Medium star: crisp tight white core + saturated spectral collar + delicate fade
        const coreI = 2.45 * Math.exp(-Math.pow(u / 0.198, 2.2));
        const coronaI = 0.62 * Math.pow(1 + (u / 0.315) * (u / 0.315), -2.25);
        const edgeWin = smoothstep(1.0, 0.68, u);
        energy = (coreI + coronaI) * edgeWin;
        alpha = Math.min(1, 1 - Math.exp(-1.52 * energy));
        coreWhiteMix = Math.pow(clamp((energy - 0.72) / 1.72, 0, 1), 0.88);
      } else {
        // Faint field star: razor-crisp softly anti-aliased colored pinpoint
        const edgeWin = smoothstep(1.0, 0.62, u);
        energy = 1.48 * Math.exp(-Math.pow(u / 0.34, 2.15)) * edgeWin;
        alpha = Math.min(1, 1 - Math.exp(-1.58 * energy));
        // Keep faint pinpoints richly colored (golden-yellow / amber / blue-white) instead of flat white
        coreWhiteMix = clamp((energy - 0.88) / 1.35, 0, 0.48);
      }

      if (alpha <= 0.002) continue;

      const r = sr + (coreTargetR - sr) * coreWhiteMix;
      const g = sg + (coreTargetG - sg) * coreWhiteMix;
      const b = sb + (coreTargetB - sb) * coreWhiteMix;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(clamp(r, 0, 1) * 255);
      data[idx + 1] = Math.round(clamp(g, 0, 1) * 255);
      data[idx + 2] = Math.round(clamp(b, 0, 1) * 255);
      data[idx + 3] = Math.round(clamp(alpha, 0, 1) * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Retrieve (or lazily bake and cache) the PSF star sprite for a given B-V index, theme, and tier.
 */
export function getSkySafariStarSprite(
  bv: number,
  theme: ThemeMode,
  useSpectralColors: boolean,
  tier: StarSpriteTier,
  monoRgb?: [number, number, number]
): HTMLCanvasElement {
  const isRed = theme === 'red';
  if (!useSpectralColors && !isRed) {
    const rgb: [number, number, number] = monoRgb ?? [236, 244, 255];
    const monoKey = `dark:mono:${rgb[0]},${rgb[1]},${rgb[2]}:${tier}`;
    let cached = spriteCache.get(monoKey);
    if (!cached) {
      cached = buildPsfSprite(rgb, tier, false);
      spriteCache.set(monoKey, cached);
    }
    return cached;
  }

  const safeBv = Number.isFinite(bv) ? bv : 0.6;
  const binNorm = clamp((safeBv - BV_MIN) / (BV_MAX - BV_MIN), 0, 1);
  const binIdx = Math.round(binNorm * BV_BINS);
  const key = `${isRed ? 'red' : 'dark'}:${binIdx}:${tier}`;

  let cached = spriteCache.get(key);
  if (!cached) {
    const quantizedBv = BV_MIN + (binIdx / BV_BINS) * (BV_MAX - BV_MIN);
    const rgb = isRed
      ? interpolateStops(quantizedBv, RED_NIGHT_STOPS)
      : bvToSkySafariRgb(quantizedBv);
    cached = buildPsfSprite(rgb, tier, isRed);
    spriteCache.set(key, cached);
  }
  return cached;
}

/**
 * SkySafari-calibrated continuous star size, halo reach, and faint-end luminance profile.
 * Produces compact pinpoint cores (cleanly separating tight pairs like ν¹/ν² Boo),
 * luminous spectral coronas for 3-6m stars, wide silky halos for landmark stars,
 * and delicate brightness-graded golden/white/blue pinpoints down to magLimit.
 */
export function computeSkySafariStarMetrics(
  effMag: number,
  magLimit: number,
  fszDeg: number,
  haloScaleMul = 1.0
): SkySafariStarMetrics {
  const rawDm = Math.max(0, magLimit - effMag);
  // Preserve visual prominence of 0-3m landmark stars on wide 45°-120° constellation views
  const shallowBoost =
    magLimit < 9.5 && effMag < 4.2
      ? (4.2 - effMag) * Math.min(1, (9.5 - magLimit) / 4.2) * 0.42
      : 0;
  const effDm = rawDm + shallowBoost;

  const deepFactor = clamp((magLimit - 13.5) / 6.5, 0, 1);
  const fovScale =
    fszDeg <= 0.8
      ? 1.15
      : fszDeg <= 4.0
      ? 1.08
      : fszDeg <= 18.0
      ? 1.0
      : fszDeg <= 55.0
      ? 0.88
      : 0.78;

  const exp = 0.214 - 0.036 * deepFactor;
  const rawCoreR = (0.72 + 0.35 * (Math.pow(2.5118864, effDm * exp) - 1)) * fovScale;
  const maxCoreR = fszDeg <= 15 ? 5.6 : 4.4;
  const coreRadius = clamp(rawCoreR, 0.66, maxCoreR);

  // Smooth faint-end brightness roll-off: faint stars near magLimit appear as delicate glowing pinpoints
  const faintT = clamp(rawDm / 2.75, 0, 1);
  const baseAlpha = 0.27 + 0.73 * Math.pow(faintT, 0.76);

  let tier: StarSpriteTier;
  let spriteRadius: number;

  if (effDm >= 5.6 || effMag <= 3.6) {
    tier = 2;
    const brightHaloBoost = 1 + clamp((effDm - 5.6) / 14, 0, 0.26);
    spriteRadius = (coreRadius / 0.142) * brightHaloBoost * haloScaleMul;
  } else if (effDm >= 2.35) {
    tier = 1;
    spriteRadius = (coreRadius / 0.198) * haloScaleMul;
  } else {
    tier = 0;
    spriteRadius = (coreRadius / 0.34) * Math.max(0.85, haloScaleMul);
  }

  return {
    tier,
    coreRadius,
    spriteRadius,
    baseAlpha,
  };
}

/**
 * Draw a single SkySafari-style star sprite centered at (x, y).
 */
export function drawSkySafariStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bv: number,
  effMag: number,
  magLimit: number,
  fszDeg: number,
  theme: ThemeMode,
  useSpectralColors: boolean,
  alphaMul = 1.0,
  haloScaleMul = 1.0,
  monoRgb?: [number, number, number]
): void {
  const metrics = computeSkySafariStarMetrics(effMag, magLimit, fszDeg, haloScaleMul);
  const finalAlpha = clamp(metrics.baseAlpha * alphaMul, 0.04, 1);
  const sprite = getSkySafariStarSprite(bv, theme, useSpectralColors, metrics.tier, monoRgb);
  const r = metrics.spriteRadius;
  ctx.globalAlpha = finalAlpha;
  ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
}
