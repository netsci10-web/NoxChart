import { useEffect, useMemo, useState } from 'react';
import { ThemeMode } from '../types/astronomy';

export type PlanetTextureId =
  | 'mercury'
  | 'venus'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

interface CachedEquirectTexture {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

interface TextureLoadEntry {
  status: 'loading' | 'loaded' | 'error';
  texture: CachedEquirectTexture | null;
}

const textureCache = new Map<PlanetTextureId, TextureLoadEntry>();
const listeners = new Set<() => void>();

// Small LRU cache for rendered orthographic planet disc PNG data URLs
const MAX_DISC_CACHE = 40;
const renderedDiscCache = new Map<string, string>();

// Shared offscreen canvas reused across orthographic projections
let sharedCanvas: HTMLCanvasElement | null = null;
let sharedCtx: CanvasRenderingContext2D | null = null;

function notifyListeners(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

function getPlanetTextureUrl(planet: PlanetTextureId): string {
  const baseUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL.replace(/\/?$/, '/')
      : '/';
  return `${baseUrl}assets/planets/${planet}.jpg`;
}

export function ensurePlanetTextureLoaded(planet: PlanetTextureId): CachedEquirectTexture | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const existing = textureCache.get(planet);
  if (existing) {
    return existing.status === 'loaded' ? existing.texture : null;
  }

  const entry: TextureLoadEntry = { status: 'loading', texture: null };
  textureCache.set(planet, entry);

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const w = img.naturalWidth || 1024;
      const h = img.naturalHeight || 512;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) {
        entry.status = 'error';
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      entry.texture = { width: w, height: h, data: imgData.data };
      entry.status = 'loaded';
      notifyListeners();
    } catch {
      entry.status = 'error';
    }
  };
  img.onerror = () => {
    entry.status = 'error';
  };
  img.src = getPlanetTextureUrl(planet);
  return null;
}

export interface OrthographicPlanetOptions {
  planet: PlanetTextureId;
  /** Planetocentric East longitude at disc center (deg, -180..+180; increases rightward in North-up view) */
  centerLonEDeg: number;
  /** Sub-Earth planetocentric latitude De (deg; + = North pole tilted toward observer) */
  subEarthLatDeg?: number;
  /** Telescope horizontal sign (+1 = East left / West right; -1 = horizontally flipped) */
  xSign?: 1 | -1;
  /** Telescope vertical sign (+1 = North up; -1 = vertically inverted) */
  ySign?: 1 | -1;
  /** Render resolution in px (square canvas, stretched to oblate ellipse by SVG <image>) */
  size?: number;
  /** Theme mode ('red' converts to authentic night-vision red luminance) */
  theme?: ThemeMode;
  /** Spherical limb darkening exponent (default 0.36; higher = stronger darkening near edge) */
  limbExp?: number;
  /** Limb edge minimum brightness factor (default 0.64) */
  limbMin?: number;
  /** Contrast multiplier around midtone (default 1.08) */
  contrast?: number;
  /** Optional brightness multiplier (default 1.02) */
  brightness?: number;
}

/**
 * Calibrated Great Red Spot East longitude in public/assets/planets/jupiter.jpg
 * (measured at x = 380.7 / 1024 -> u = 0.3717 -> -46.18 deg East).
 */
export const JUPITER_TEXTURE_GRS_LON_E_DEG = -46.18;

/**
 * Render an orthographic, bilinearly sampled photographic planet globe from a real
 * equirectangular NASA/ESA global texture into a PNG data URL.
 */
export function renderOrthographicPlanetDataUrl(
  opts: OrthographicPlanetOptions
): string | null {
  const tex = ensurePlanetTextureLoaded(opts.planet);
  if (!tex) return null;

  const size = Math.max(64, Math.min(360, Math.round(opts.size ?? 220)));
  const xSign = opts.xSign ?? 1;
  const ySign = opts.ySign ?? 1;
  const isRed = opts.theme === 'red';
  const limbExp = opts.limbExp ?? 0.36;
  const limbMin = opts.limbMin ?? 0.64;
  const contrast = opts.contrast ?? 1.08;
  const brightness = opts.brightness ?? 1.02;

  // Quantize angles to 0.25° for high cache hit rates while keeping rotation silky smooth
  const qLonE = Math.round((((opts.centerLonEDeg % 360) + 540) % 360 - 180) * 4) / 4;
  const qLat = Math.round(Math.max(-89, Math.min(89, opts.subEarthLatDeg ?? 0)) * 4) / 4;

  const cacheKey = `${opts.planet}|${qLonE}|${qLat}|${xSign}|${ySign}|${size}|${isRed ? 'r' : 'c'}|${limbMin}|${contrast}`;
  const cached = renderedDiscCache.get(cacheKey);
  if (cached) {
    // Refresh LRU position
    renderedDiscCache.delete(cacheKey);
    renderedDiscCache.set(cacheKey, cached);
    return cached;
  }

  if (!sharedCanvas) {
    sharedCanvas = document.createElement('canvas');
    sharedCtx = sharedCanvas.getContext('2d');
  }
  if (!sharedCanvas || !sharedCtx) return null;
  if (sharedCanvas.width !== size || sharedCanvas.height !== size) {
    sharedCanvas.width = size;
    sharedCanvas.height = size;
  }

  const dstImg = sharedCtx.createImageData(size, size);
  const dst = dstImg.data;
  const srcW = tex.width;
  const srcH = tex.height;
  const src = tex.data;

  const half = size * 0.5;
  const R = half - 0.8;
  const deRad = (qLat * Math.PI) / 180;
  const cosDe = Math.cos(deRad);
  const sinDe = Math.sin(deRad);
  const radToDeg = 180 / Math.PI;
  const inv360W = srcW / 360;
  const inv180H = srcH / 180;
  const limbSpan = 1.04 - limbMin;

  for (let py = 0; py < size; py++) {
    const dy = (py + 0.5 - half) / R;
    const dy2 = dy * dy;
    const ySky = -dy * ySign; // +1 = North
    for (let px = 0; px < size; px++) {
      const dx = (px + 0.5 - half) / R;
      const r2 = dx * dx + dy2;
      if (r2 > 1.0) continue;

      const xSky = dx * xSign; // +1 = Celestial West (prograde East lon increases rightward)
      const z = Math.sqrt(Math.max(0, 1.0 - r2));

      // Inverse orthographic rotation by sub-Earth latitude De around X-axis
      const sinLat = Math.max(-1, Math.min(1, ySky * cosDe + z * sinDe));
      const latDeg = Math.asin(sinLat) * radToDeg;
      const cosLatCosDLon = -ySky * sinDe + z * cosDe;
      const dLonEDeg = Math.atan2(xSky, cosLatCosDLon) * radToDeg;

      let lonEDeg = qLonE + dLonEDeg;
      if (lonEDeg > 180) lonEDeg -= 360;
      else if (lonEDeg < -180) lonEDeg += 360;
      if (lonEDeg > 180) lonEDeg -= 360;
      else if (lonEDeg < -180) lonEDeg += 360;

      // Bilinear sampling from equirectangular map (u=0 -> -180E, u=srcW -> +180E; v=0 -> +90N)
      const u = (lonEDeg + 180) * inv360W - 0.5;
      const v = (90 - latDeg) * inv180H - 0.5;

      const uFloor = Math.floor(u);
      const vFloor = Math.floor(v);
      let x0 = uFloor % srcW;
      if (x0 < 0) x0 += srcW;
      const x1 = x0 + 1 < srcW ? x0 + 1 : 0;
      const y0 = vFloor < 0 ? 0 : vFloor >= srcH ? srcH - 1 : vFloor;
      const y1 = y0 + 1 < srcH ? y0 + 1 : srcH - 1;
      const fx = u - uFloor;
      const fy = Math.max(0, Math.min(1, v - vFloor));

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;

      let r = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
      let g = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
      let b = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;

      // Photographic contrast + natural spherical limb darkening
      const shade = (limbMin + limbSpan * Math.pow(z, limbExp)) * brightness;
      r = ((r - 120) * contrast + 120) * shade;
      g = ((g - 120) * contrast + 120) * shade;
      b = ((b - 120) * contrast + 120) * shade;

      const di = (py * size + px) * 4;
      if (isRed) {
        const lum = Math.max(0, Math.min(255, r * 0.34 + g * 0.54 + b * 0.12));
        dst[di] = Math.min(255, Math.round(lum * 1.05));
        dst[di + 1] = Math.round(lum * 0.24);
        dst[di + 2] = Math.round(lum * 0.22);
      } else {
        dst[di] = Math.max(0, Math.min(255, Math.round(r)));
        dst[di + 1] = Math.max(0, Math.min(255, Math.round(g)));
        dst[di + 2] = Math.max(0, Math.min(255, Math.round(b)));
      }
      dst[di + 3] = r2 > 0.96 ? Math.max(0, Math.min(255, Math.round(((1 - r2) / 0.04) * 255))) : 255;
    }
  }

  sharedCtx.putImageData(dstImg, 0, 0);
  const dataUrl = sharedCanvas.toDataURL('image/png');

  renderedDiscCache.set(cacheKey, dataUrl);
  if (renderedDiscCache.size > MAX_DISC_CACHE) {
    const firstKey = renderedDiscCache.keys().next().value;
    if (firstKey !== undefined) renderedDiscCache.delete(firstKey);
  }
  return dataUrl;
}

/**
 * React hook returning a crisp orthographic real-photo planet disc PNG data URL.
 * Automatically re-renders as soon as the bundled NASA texture finishes loading.
 */
export function usePlanetPhotoDisc(opts: OrthographicPlanetOptions): string | null {
  const [texRev, setTexRev] = useState(0);

  useEffect(() => {
    const onUpdate = () => setTexRev((v) => v + 1);
    listeners.add(onUpdate);
    ensurePlanetTextureLoaded(opts.planet);
    return () => {
      listeners.delete(onUpdate);
    };
  }, [opts.planet]);

  return useMemo(() => {
    void texRev;
    return renderOrthographicPlanetDataUrl(opts);
  }, [
    texRev,
    opts.planet,
    opts.centerLonEDeg,
    opts.subEarthLatDeg,
    opts.xSign,
    opts.ySign,
    opts.size,
    opts.theme,
    opts.limbExp,
    opts.limbMin,
    opts.contrast,
    opts.brightness,
  ]);
}
