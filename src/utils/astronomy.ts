import {
  ChartViewState,
  Constellation,
  ConstellationLineStyle,
  CoordSystem,
  DsoType,
  ObjectNameLanguage,
  ProjectionMode,
  Star,
  StarHopGuide,
  ThemeMode,
} from '../types/astronomy';
import { clampBortleClass, computeBortleMagPenalty, getBortleInfo } from './bortle';

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

// ============================================================================
// Precession (IAU 1976, Lieske) — J2000.0 mean equator/equinox <-> mean of date
// ============================================================================
// All catalog coordinates in the app (stars, DSOs, constellation lines, J2000 orbital
// elements) are J2000. Local sidereal time and the horizon are tied to the equinox of
// date, so converting J2000 RA/Dec straight to Alt/Az ignores ~50"/yr of precession
// (≈0.37° in 2026). equatorialToHorizontal / horizontalToEquatorial now precess
// internally so callers keep passing / receiving J2000 coordinates.

export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** Rotation matrix P with v_date = P · v_J2000 for the given Julian Date (TT≈UT). */
export function precessionMatrixJ2000ToDate(jd: number): Mat3 {
  const T = (jd - 2451545.0) / 36525;
  const as = DEG2RAD / 3600;
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T) * as;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T) * as;
  const theta = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T) * as;
  const cZ = Math.cos(zeta);
  const sZ = Math.sin(zeta);
  const cz = Math.cos(z);
  const sz = Math.sin(z);
  const cT = Math.cos(theta);
  const sT = Math.sin(theta);
  return [
    cZ * cz * cT - sZ * sz,
    -sZ * cz * cT - cZ * sz,
    -cz * sT,
    cZ * sz * cT + sZ * cz,
    -sZ * sz * cT + cZ * cz,
    -sz * sT,
    cZ * sT,
    -sZ * sT,
    cT,
  ];
}

function applyMat3(m: Mat3, x: number, y: number, z: number, transpose = false): [number, number, number] {
  if (transpose) {
    return [
      m[0] * x + m[3] * y + m[6] * z,
      m[1] * x + m[4] * y + m[7] * z,
      m[2] * x + m[5] * y + m[8] * z,
    ];
  }
  return [
    m[0] * x + m[1] * y + m[2] * z,
    m[3] * x + m[4] * y + m[5] * z,
    m[6] * x + m[7] * y + m[8] * z,
  ];
}

function rotateRaDec(raDeg: number, decDeg: number, m: Mat3, transpose: boolean): { raDeg: number; decDeg: number } {
  const a = raDeg * DEG2RAD;
  const d = decDeg * DEG2RAD;
  const cd = Math.cos(d);
  const [x, y, z] = applyMat3(m, cd * Math.cos(a), cd * Math.sin(a), Math.sin(d), transpose);
  return {
    raDeg: ((Math.atan2(y, x) * RAD2DEG) % 360 + 360) % 360,
    decDeg: Math.asin(Math.max(-1, Math.min(1, z))) * RAD2DEG,
  };
}

/** J2000 RA/Dec -> mean equator/equinox of `jd`. */
export function precessJ2000ToDate(raDeg: number, decDeg: number, jd: number) {
  return rotateRaDec(raDeg, decDeg, precessionMatrixJ2000ToDate(jd), false);
}

/** Mean equator/equinox of `jd` -> J2000 RA/Dec. */
export function precessDateToJ2000(raDeg: number, decDeg: number, jd: number) {
  return rotateRaDec(raDeg, decDeg, precessionMatrixJ2000ToDate(jd), true);
}

// Epoch used by the Alt/Az conversions (they only receive LST, not a date). Precession
// moves ~0.14"/day, so following the observer clock to within a day is exact enough.
let apparentEpochJd = Date.now() / 86400000 + 2440587.5;
let apparentPrecession: Mat3 = precessionMatrixJ2000ToDate(apparentEpochJd);

/** Set the observation epoch used by equatorialToHorizontal / horizontalToEquatorial. */
export function setApparentEpochMs(timestampMs: number): void {
  if (!Number.isFinite(timestampMs)) return;
  const jd = timestampMs / 86400000 + 2440587.5;
  if (Math.abs(jd - apparentEpochJd) < 1) return;
  apparentEpochJd = jd;
  apparentPrecession = precessionMatrixJ2000ToDate(jd);
}

export interface ProjectionModeInfo {
  id: ProjectionMode;
  modeIndex: number;
  label: string;
  shortLabel: string;
  code: string;
  description: string;
}

export const PROJECTION_MODES: readonly ProjectionModeInfo[] = [
  {
    id: 'hybrid',
    modeIndex: 0,
    label: '하이브리드 방위 투영법',
    shortLabel: '하이브리드',
    code: 'AUTO',
    description: '시야각에 따라 심사(≤70°) ↔ 평사(≥115°) 자동 전환',
  },
  {
    id: 'lambert-aea',
    modeIndex: 1,
    label: '램베르트 정적방위도법',
    shortLabel: '램베르트 정적',
    code: 'ZEA',
    description: '천구의 면적 비율을 정확히 보존하는 방위 투영',
  },
  {
    id: 'azimuthal-equidistant',
    modeIndex: 2,
    label: '정거리방위도법',
    shortLabel: '정거리방위',
    code: 'ARC',
    description: '중심으로부터의 각거리와 방위를 비례 보존',
  },
  {
    id: 'orthographic',
    modeIndex: 3,
    label: '정사도법',
    shortLabel: '정사도법',
    code: 'SIN',
    description: '무한 원거리에서 천구를 바라보는 정투영 (반구)',
  },
  {
    id: 'equirectangular',
    modeIndex: 4,
    label: '등거리원통투영',
    shortLabel: '등거리원통',
    code: 'CAR',
    description: '적경·적위(방위·고도)를 직교 격자로 원통 전개',
  },
  {
    id: 'stereographic',
    modeIndex: 5,
    label: '극평사도법',
    shortLabel: '극평사도법',
    code: 'STG',
    description: '국소 각도와 원형 형태를 보존하는 광시야 투영',
  },
  {
    id: 'gnomonic',
    modeIndex: 6,
    label: '심사도법',
    shortLabel: '심사도법',
    code: 'TAN',
    description: '모든 대원을 직선으로 표시하는 접평면 투영',
  },
] as const;

export function isValidProjectionMode(v: unknown): v is ProjectionMode {
  return (
    v === 'hybrid' ||
    v === 'lambert-aea' ||
    v === 'azimuthal-equidistant' ||
    v === 'orthographic' ||
    v === 'equirectangular' ||
    v === 'stereographic' ||
    v === 'gnomonic'
  );
}

export function getProjectionModeInfo(mode: ProjectionMode = 'hybrid'): ProjectionModeInfo {
  return PROJECTION_MODES.find((m) => m.id === mode) ?? PROJECTION_MODES[0];
}

export function getProjectionMaxRho(mode: ProjectionMode = 'hybrid'): number {
  switch (mode) {
    case 'orthographic':
      return 1.0;
    case 'lambert-aea':
      return 2.0;
    case 'azimuthal-equidistant':
      return Math.PI;
    default:
      return Infinity;
  }
}

export interface ProjectionParams {
  ra0Deg: number;
  dec0Deg: number;
  fovDeg: number;
  projection: ProjectionMode;
  projModeId: number; // 0..6 matching GLSL shader uniform uProjMode
  projD: number; // Perspective parameter d in [0, 1]: 0 = Gnomonic, 1 = Stereographic
  width: number;
  height: number;
  flipH: boolean;
  flipV: boolean;
  rotationDeg: number; // Clockwise screen rotation in degrees (0..360)
  cosRot: number;
  sinRot: number;
  coordSystem: CoordSystem;
  lstDeg: number;
  latDeg: number;
  // Precomputed horizontal center (populated automatically via createProjectionParams)
  alt0Deg: number;
  az0Deg: number;
  scale: number;
  northAngleDeg: number; // Clockwise rotation of Celestial North from screen-up (0° in equatorial)
}

export interface ProjectedPoint {
  x: number;
  y: number;
  cosC: number;
  scale: number;
}

/**
 * FOV-coupled hybrid azimuthal perspective parameter d in [0, 1]:
 * - fovDeg <= 70° : d = 0 (Pure Gnomonic — every great circle is a ruler-straight line)
 * - 70° < fovDeg < 115° : C1 smoothstep blend
 * - fovDeg >= 115° : d = 1 (Pure Stereographic — distortion-safe ultra-wide sky view)
 */
export function getProjectionPerspectiveD(
  fovDeg: number,
  projection: ProjectionMode = 'hybrid'
): number {
  if (projection === 'gnomonic') return 0;
  if (projection === 'stereographic') return 1;
  if (fovDeg <= 70) return 0;
  if (fovDeg >= 115) return 1;
  const t = (fovDeg - 70) / 45;
  return t * t * (3 - 2 * t);
}

/**
 * Forward radial projection factor r(c) with exact unit differential scale dr/dc|_{c=0} = 1.
 */
export function projectRadialFactor(
  angleRad: number,
  projD: number,
  projection: ProjectionMode = 'hybrid'
): number {
  const c = Math.max(0, angleRad);
  switch (projection) {
    case 'lambert-aea':
      return 2 * Math.sin(Math.min(c, Math.PI) * 0.5);
    case 'azimuthal-equidistant':
    case 'equirectangular':
      return Math.min(c, Math.PI);
    case 'orthographic':
      return Math.sin(Math.min(c, Math.PI * 0.5));
    case 'stereographic':
      return 2 * Math.tan(Math.min(c, 174 * DEG2RAD) * 0.5);
    case 'gnomonic':
      return Math.tan(Math.min(c, 84 * DEG2RAD));
    case 'hybrid':
    default: {
      const clamped = Math.min(Math.PI * 0.96, c);
      const denom = projD + Math.cos(clamped);
      if (denom <= 1e-4) return 1e4;
      return ((1 + projD) * Math.sin(clamped)) / denom;
    }
  }
}

/**
 * Exact closed-form inverse of projectRadialFactor: returns angular radius c (rad) from rho.
 */
export function unprojectRadialAngle(
  rho: number,
  projD: number,
  projection: ProjectionMode = 'hybrid'
): number {
  if (rho <= 0) return 0;
  switch (projection) {
    case 'lambert-aea':
      return rho >= 2 ? Math.PI : 2 * Math.asin(rho * 0.5);
    case 'azimuthal-equidistant':
    case 'equirectangular':
      return Math.min(Math.PI, rho);
    case 'orthographic':
      return rho >= 1 ? Math.PI * 0.5 : Math.asin(rho);
    case 'stereographic':
      return 2 * Math.atan(rho * 0.5);
    case 'gnomonic':
      return Math.atan(rho);
    case 'hybrid':
    default: {
      if (projD <= 1e-6) return Math.atan(rho);
      if (projD >= 1 - 1e-6) return 2 * Math.atan(rho * 0.5);
      const a = 1 + projD;
      const sinArg = Math.max(-1, Math.min(1, (rho * projD) / Math.hypot(a, rho)));
      return Math.atan2(rho, a) + Math.asin(sinArg);
    }
  }
}

/**
 * Radial scale multiplier k(cosC) = r(c) / sin(c) for azimuthal projections.
 * Returns null when cosC falls behind the projection's visibility cutoff.
 */
export function getAzimuthalScaleFactor(
  cosC: number,
  projection: ProjectionMode,
  projD: number,
  minCosC: number
): number | null {
  switch (projection) {
    case 'orthographic': {
      const cutoff = Math.max(minCosC, 0);
      if (cosC < cutoff) return null;
      return 1;
    }
    case 'lambert-aea': {
      const cutoff = Math.max(minCosC, -0.985);
      if (cosC < cutoff) return null;
      return Math.sqrt(2 / Math.max(1e-6, 1 + cosC));
    }
    case 'azimuthal-equidistant': {
      const cutoff = Math.max(minCosC, -0.985);
      if (cosC < cutoff) return null;
      const clamped = Math.max(-1, Math.min(1, cosC));
      const c = Math.acos(clamped);
      const s = Math.sin(c);
      return s < 1e-6 ? 1 : c / s;
    }
    case 'gnomonic': {
      const cutoff = Math.max(minCosC, 0.04);
      if (cosC < cutoff) return null;
      return 1 / cosC;
    }
    case 'stereographic': {
      const cutoff = Math.max(minCosC, -0.96);
      if (cosC < cutoff) return null;
      return 2 / (1 + cosC);
    }
    case 'hybrid':
    default: {
      const cutoff = Math.max(minCosC, -projD + 0.04);
      if (cosC < cutoff) return null;
      return (1 + projD) / (projD + cosC);
    }
  }
}

/**
 * Unprojects normalized screen plane coords (px, py) into view-local unit basis (vx, vy, vz),
 * where +vx is view-East/Right, +vy is view-North/Up, +vz is Forward.
 * Returns null if (px, py) lies outside the projection's valid celestial domain.
 */
export function unprojectNormalizedToBasis(
  px: number,
  py: number,
  p: ProjectionParams
): { vx: number; vy: number; vz: number } | null {
  const mode = p.projection;
  if (mode === 'equirectangular') {
    if (Math.abs(px) > Math.PI) return null;
    const lat0 = (p.coordSystem === 'horizontal' ? p.alt0Deg : p.dec0Deg) * DEG2RAD;
    const lat = lat0 + py;
    if (Math.abs(lat) > Math.PI * 0.5) return null;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    const cosLat0 = Math.cos(lat0);
    const sinLat0 = Math.sin(lat0);
    const cosDLon = Math.cos(px);
    const sinDLon = Math.sin(px);
    return {
      vx: cosLat * sinDLon,
      vy: cosLat0 * sinLat - sinLat0 * cosLat * cosDLon,
      vz: sinLat0 * sinLat + cosLat0 * cosLat * cosDLon,
    };
  }

  const rho = Math.hypot(px, py);
  const maxRho = getProjectionMaxRho(mode);
  if (rho > maxRho) return null;
  if (rho < 1e-9) {
    return { vx: 0, vy: 0, vz: 1 };
  }
  const c = unprojectRadialAngle(rho, p.projD, mode);
  if (c > Math.PI * 0.96) return null;
  const kxy = Math.sin(c) / rho;
  return {
    vx: px * kxy,
    vy: py * kxy,
    vz: Math.cos(c),
  };
}

function getEffectiveViewRadiusRad(fovDeg: number, projection: ProjectionMode): number {
  const raw = (fovDeg / 2) * DEG2RAD;
  if (projection === 'gnomonic') return Math.min(raw, 82 * DEG2RAD);
  if (projection === 'orthographic') return Math.min(raw, 89.5 * DEG2RAD);
  return Math.min(raw, 176 * DEG2RAD);
}

/**
 * Create precomputed ProjectionParams supporting both Equatorial (North-up)
 * and Horizontal (Alt-Az, Zenith-up) across all 7 celestial map projections.
 */
/**
 * Angular distance (deg) from the view centre to the farthest screen corner. Catalog
 * look-ups must cover this whole circle: on a wide window the corners are much farther
 * from the centre than fov/2 (fsz is measured across the shorter screen side).
 */
export function getViewCornerRadiusDeg(p: ProjectionParams): number {
  if (p.projection === 'equirectangular') return 180;
  const rho = Math.hypot(p.width, p.height) / 2 / Math.max(1e-9, p.scale);
  return Math.min(180, unprojectRadialAngle(rho, p.projD, p.projection) * RAD2DEG);
}

export function getStereographicRadiusPx(
  diameterDeg: number,
  fovDeg: number,
  width: number,
  height: number,
  projection: ProjectionMode = 'hybrid'
): number {
  const projD = getProjectionPerspectiveD(fovDeg, projection);
  const viewRadiusRad = getEffectiveViewRadiusRad(fovDeg, projection);
  const scale =
    (Math.min(width, height) / 2) / projectRadialFactor(viewRadiusRad, projD, projection);
  return scale * projectRadialFactor((diameterDeg * DEG2RAD) / 2, projD, projection);
}

export function createProjectionParams(
  view: ChartViewState,
  width: number,
  height: number,
  lstDeg: number,
  latDeg: number,
  rotationDeg = 0
): ProjectionParams {
  const ra0Deg = view.ra * 15;
  const dec0Deg = view.dec;
  const projection: ProjectionMode = view.projection ?? 'hybrid';
  const projModeId = getProjectionModeInfo(projection).modeIndex;
  const projD = getProjectionPerspectiveD(view.fsz, projection);
  const viewRadiusRad = getEffectiveViewRadiusRad(view.fsz, projection);
  const scale =
    (Math.min(width, height) / 2) / projectRadialFactor(viewRadiusRad, projD, projection);
  const hz0 = equatorialToHorizontal(ra0Deg, dec0Deg, lstDeg, latDeg);
  const normRot = ((rotationDeg % 360) + 360) % 360;
  const rotRad = normRot * DEG2RAD;

  const base: ProjectionParams = {
    ra0Deg,
    dec0Deg,
    fovDeg: view.fsz,
    projection,
    projModeId,
    projD,
    width,
    height,
    flipH: view.flipH,
    flipV: view.flipV,
    rotationDeg: normRot,
    cosRot: Math.cos(rotRad),
    sinRot: Math.sin(rotRad),
    coordSystem: view.coordSystem,
    lstDeg,
    latDeg,
    alt0Deg: hz0.altDeg,
    az0Deg: hz0.azDeg,
    scale,
    northAngleDeg: 0,
  };

  if (view.coordSystem === 'horizontal') {
    // Compute exact clockwise angle of Celestial North relative to Zenith-up
    const unflipped: ProjectionParams = {
      ...base,
      flipH: false,
      flipV: false,
      rotationDeg: 0,
      cosRot: 1,
      sinRot: 0,
    };
    const delta = dec0Deg > 89.5 ? -0.1 : 0.1;
    const pN = projectStereographicRaw(ra0Deg, dec0Deg + delta, unflipped);
    if (pN) {
      const sign = delta > 0 ? 1 : -1;
      const dx = (pN.x - width / 2) * sign;
      const dy = (pN.y - height / 2) * sign;
      // Screen up is (0, -1). Clockwise angle from (0, -1) to (dx, dy) is atan2(dx, -dy).
      base.northAngleDeg = Math.atan2(dx, -dy) * RAD2DEG;
    }
  }

  return base;
}

/**
 * Hybrid Azimuthal Projection: J2000 (RA, Dec) in degrees -> 2D screen pixel (x, y).
 * Supports both Equatorial (RA/Dec, North up) and Horizontal (Alt/Az, Zenith up).
 */
export function projectStereographic(
  raDeg: number,
  decDeg: number,
  p: ProjectionParams,
  margin = 80
): ProjectedPoint | null {
  const pt = projectStereographicRaw(raDeg, decDeg, p, -0.15);
  if (!pt) return null;
  if (
    pt.x < -margin ||
    pt.x > p.width + margin ||
    pt.y < -margin ||
    pt.y > p.height + margin
  ) {
    return null;
  }
  return pt;
}

/**
 * Project without screen clipping (used for great-circle arcs, grids, and contours).
 */
export function projectStereographicRaw(
  raDeg: number,
  decDeg: number,
  p: ProjectionParams,
  minCosC = -0.35
): ProjectedPoint | null {
  // Single fused path for both frames: J2000 unit vector -> view-local (east, north, centre)
  // via one cached 3x3 matrix per ProjectionParams. Equivalent to the former
  // equatorialToHorizontal + projectHorizontalRaw chain, without asin/atan2 per object.
  const a = raDeg * DEG2RAD;
  const d = decDeg * DEG2RAD;
  const cosD = Math.cos(d);
  return projectUnitVectorRaw(cosD * Math.cos(a), cosD * Math.sin(a), Math.sin(d), p, minCosC);
}

/**
 * Per-frame view matrix cache. Rows: [east·dirX, north·dirY, centre], each expressed against the
 * J2000 unit vector, so a projection is three dot products. Keyed by the (immutable) params object
 * and invalidated when the apparent-epoch precession matrix changes.
 */
interface ViewMatrixEntry {
  m: Float64Array;
  h: Float64Array | null; // J2000 -> local horizontal (north, east, up) for equirectangular
  prec: Mat3 | null;
}
const viewMatrixCache = new WeakMap<ProjectionParams, ViewMatrixEntry>();

function buildViewMatrices(p: ProjectionParams): { m: Float64Array; h: Float64Array | null } {
  const out = new Float64Array(9);
  if (p.coordSystem === 'horizontal') {
    const az0 = p.az0Deg * DEG2RAD;
    const alt0 = p.alt0Deg * DEG2RAD;
    const sA = Math.sin(az0);
    const cA = Math.cos(az0);
    const sH = Math.sin(alt0);
    const cH = Math.cos(alt0);
    const dirX = p.flipH ? -1 : 1;
    const dirY = p.flipV ? 1 : -1;
    // Rows in local horizontal space (x = north, y = east, z = up)
    const rows = [
      [-sA * dirX, cA * dirX, 0],
      [-sH * cA * dirY, -sH * sA * dirY, cH * dirY],
      [cH * cA, cH * sA, sH],
    ];
    // Local horizontal <- equinox-of-date equatorial (same algebra as equatorialToHorizontal)
    const lst = p.lstDeg * DEG2RAD;
    const lat = p.latDeg * DEG2RAD;
    const cL = Math.cos(lst);
    const sL = Math.sin(lst);
    const cP = Math.cos(lat);
    const sP = Math.sin(lat);
    const L = [
      [-sP * cL, -sP * sL, cP],
      [-sL, cL, 0],
      [cP * cL, cP * sL, sP],
    ];
    const P = apparentPrecession;
    const hMat = new Float64Array(9);
    for (let r = 0; r < 3; r++) {
      hMat[r * 3] = L[r][0] * P[0] + L[r][1] * P[3] + L[r][2] * P[6];
      hMat[r * 3 + 1] = L[r][0] * P[1] + L[r][1] * P[4] + L[r][2] * P[7];
      hMat[r * 3 + 2] = L[r][0] * P[2] + L[r][1] * P[5] + L[r][2] * P[8];

      // row_h · L
      const t0 = rows[r][0] * L[0][0] + rows[r][1] * L[1][0] + rows[r][2] * L[2][0];
      const t1 = rows[r][0] * L[0][1] + rows[r][1] * L[1][1] + rows[r][2] * L[2][1];
      const t2 = rows[r][0] * L[0][2] + rows[r][1] * L[1][2] + rows[r][2] * L[2][2];
      // (row_h · L) · P   (P is row-major: v_date = P · e)
      out[r * 3] = t0 * P[0] + t1 * P[3] + t2 * P[6];
      out[r * 3 + 1] = t0 * P[1] + t1 * P[4] + t2 * P[7];
      out[r * 3 + 2] = t0 * P[2] + t1 * P[5] + t2 * P[8];
    }
    return { m: out, h: hMat };
  }
  const a0 = p.ra0Deg * DEG2RAD;
  const d0 = p.dec0Deg * DEG2RAD;
  const sA = Math.sin(a0);
  const cA = Math.cos(a0);
  const sD = Math.sin(d0);
  const cD = Math.cos(d0);
  const dirX = p.flipH ? 1 : -1;
  const dirY = p.flipV ? 1 : -1;
  out[0] = -sA * dirX;
  out[1] = cA * dirX;
  out[2] = 0;
  out[3] = -sD * cA * dirY;
  out[4] = -sD * sA * dirY;
  out[5] = cD * dirY;
  out[6] = cD * cA;
  out[7] = cD * sA;
  out[8] = sD;
  return { m: out, h: null };
}

let lastViewParams: ProjectionParams | null = null;
let lastViewPrec: Mat3 | null = null;
let lastViewMatrix: Float64Array = new Float64Array(9);
let lastHorizMatrix: Float64Array | null = null;

function getViewMatrices(p: ProjectionParams): { m: Float64Array; h: Float64Array | null } {
  const prec = p.coordSystem === 'horizontal' ? apparentPrecession : null;
  // Hot path: consecutive calls almost always use the same params object.
  if (p === lastViewParams && prec === lastViewPrec) {
    return { m: lastViewMatrix, h: lastHorizMatrix };
  }
  const hit = viewMatrixCache.get(p);
  let m: Float64Array;
  let h: Float64Array | null;
  if (hit && hit.prec === prec) {
    m = hit.m;
    h = hit.h;
  } else {
    const built = buildViewMatrices(p);
    m = built.m;
    h = built.h;
    viewMatrixCache.set(p, { m, h, prec });
  }
  lastViewParams = p;
  lastViewPrec = prec;
  lastViewMatrix = m;
  lastHorizMatrix = h;
  return { m, h };
}

const TWO_PI = Math.PI * 2;
function wrapSignedPi(rad: number): number {
  let r = (rad + Math.PI) % TWO_PI;
  if (r < 0) r += TWO_PI;
  return r - Math.PI;
}

/**
 * Project a J2000 unit vector (x, y, z) without screen clipping.
 * Hot loops can pass cached unit vectors (see getCachedUnitVectors) to skip all trig.
 */
export function projectUnitVectorRaw(
  x: number,
  y: number,
  z: number,
  p: ProjectionParams,
  minCosC = -0.35
): ProjectedPoint | null {
  const { m, h } = getViewMatrices(p);
  const cosC = m[6] * x + m[7] * y + m[8] * z;

  if (p.projection === 'equirectangular') {
    let dLon: number;
    let dLat: number;
    let dirX: number;
    const dirY = p.flipV ? 1 : -1;
    if (p.coordSystem === 'horizontal' && h) {
      const hx = h[0] * x + h[1] * y + h[2] * z;
      const hy = h[3] * x + h[4] * y + h[5] * z;
      const hz = h[6] * x + h[7] * y + h[8] * z;
      const alt = Math.asin(Math.max(-1, Math.min(1, hz)));
      const az = Math.atan2(hy, hx);
      dLon = wrapSignedPi(az - p.az0Deg * DEG2RAD);
      dLat = alt - p.alt0Deg * DEG2RAD;
      dirX = p.flipH ? -1 : 1;
    } else {
      const dec = Math.asin(Math.max(-1, Math.min(1, z)));
      const ra = Math.atan2(y, x);
      dLon = wrapSignedPi(ra - p.ra0Deg * DEG2RAD);
      dLat = dec - p.dec0Deg * DEG2RAD;
      dirX = p.flipH ? 1 : -1;
    }
    const u = dLon * p.scale * dirX;
    const v = dLat * p.scale * dirY;
    const rx = p.rotationDeg !== 0 ? u * p.cosRot - v * p.sinRot : u;
    const ry = p.rotationDeg !== 0 ? u * p.sinRot + v * p.cosRot : v;
    return {
      x: p.width / 2 + rx,
      y: p.height / 2 + ry,
      cosC,
      scale: p.scale,
    };
  }

  const k = getAzimuthalScaleFactor(cosC, p.projection, p.projD, minCosC);
  if (k === null) return null;
  const ks = k * p.scale;
  const u = ks * (m[0] * x + m[1] * y + m[2] * z);
  const v = ks * (m[3] * x + m[4] * y + m[5] * z);
  const rx = p.rotationDeg !== 0 ? u * p.cosRot - v * p.sinRot : u;
  const ry = p.rotationDeg !== 0 ? u * p.sinRot + v * p.cosRot : v;
  return {
    x: p.width / 2 + rx,
    y: p.height / 2 + ry,
    cosC,
    scale: p.scale,
  };
}

/** projectUnitVectorRaw + the same screen-margin clip as projectStereographic. */
export function projectUnitVector(
  x: number,
  y: number,
  z: number,
  p: ProjectionParams,
  margin = 80
): ProjectedPoint | null {
  const pt = projectUnitVectorRaw(x, y, z, p, -0.15);
  if (!pt) return null;
  if (pt.x < -margin || pt.x > p.width + margin || pt.y < -margin || pt.y > p.height + margin) {
    return null;
  }
  return pt;
}

/**
 * J2000 unit vectors for a catalog array (x,y,z interleaved), computed once per array identity.
 * Catalog arrays are replaced (not mutated) when they change, so identity is a safe key.
 */
const unitVectorCache = new WeakMap<object, Float64Array>();
export function getCachedUnitVectors(list: ReadonlyArray<{ ra: number; dec: number }>): Float64Array {
  const hit = unitVectorCache.get(list);
  if (hit && hit.length === list.length * 3) return hit;
  const out = new Float64Array(list.length * 3);
  for (let i = 0; i < list.length; i++) {
    const a = list[i].ra * DEG2RAD;
    const d = list[i].dec * DEG2RAD;
    const cosD = Math.cos(d);
    out[i * 3] = cosD * Math.cos(a);
    out[i * 3 + 1] = cosD * Math.sin(a);
    out[i * 3 + 2] = Math.sin(d);
  }
  unitVectorCache.set(list, out);
  return out;
}

/**
 * Direct Horizontal (Alt, Az) hybrid projection when Alt/Az are already known.
 * Increasing azimuth runs clockwise looking outward (+X on screen by default).
 */
export function projectHorizontalRaw(
  altDeg: number,
  azDeg: number,
  p: ProjectionParams,
  minCosC = -0.35
): ProjectedPoint | null {
  const alt = altDeg * DEG2RAD;
  const az = azDeg * DEG2RAD;
  const alt0 = p.alt0Deg * DEG2RAD;
  const az0 = p.az0Deg * DEG2RAD;

  const sinAlt = Math.sin(alt);
  const cosAlt = Math.cos(alt);
  const sinAlt0 = Math.sin(alt0);
  const cosAlt0 = Math.cos(alt0);
  const dAz = az - az0;
  const cosDAz = Math.cos(dAz);

  const cosC = sinAlt0 * sinAlt + cosAlt0 * cosAlt * cosDAz;
  const dirX = p.flipH ? -1 : 1;
  const dirY = p.flipV ? 1 : -1;

  if (p.projection === 'equirectangular') {
    const dLon = wrapSignedPi(dAz);
    const dLat = alt - alt0;
    const u = dLon * p.scale * dirX;
    const v = dLat * p.scale * dirY;
    const rx = p.rotationDeg !== 0 ? u * p.cosRot - v * p.sinRot : u;
    const ry = p.rotationDeg !== 0 ? u * p.sinRot + v * p.cosRot : v;
    return {
      x: p.width / 2 + rx,
      y: p.height / 2 + ry,
      cosC,
      scale: p.scale,
    };
  }

  const k = getAzimuthalScaleFactor(cosC, p.projection, p.projD, minCosC);
  if (k === null) return null;

  const projX = k * cosAlt * Math.sin(dAz);
  const projY = k * (cosAlt0 * sinAlt - sinAlt0 * cosAlt * cosDAz);

  // Facing sky: increasing Azimuth is to the RIGHT (+X) by default; Zenith is UP (-Y)
  const u = projX * p.scale * dirX;
  const v = projY * p.scale * dirY;
  const rx = p.rotationDeg !== 0 ? u * p.cosRot - v * p.sinRot : u;
  const ry = p.rotationDeg !== 0 ? u * p.sinRot + v * p.cosRot : v;

  return {
    x: p.width / 2 + rx,
    y: p.height / 2 + ry,
    cosC,
    scale: p.scale,
  };
}

/**
 * Inverse Projection: 2D screen pixel (x, y) -> J2000 (RA deg, Dec deg).
 * Works seamlessly across all 7 map projections in both Equatorial and Horizontal frames.
 */
export function unprojectStereographic(
  x: number,
  y: number,
  p: ProjectionParams
): { raDeg: number; decDeg: number } | null {
  const dx = x - p.width / 2;
  const dy = y - p.height / 2;
  const u = p.rotationDeg !== 0 ? dx * p.cosRot + dy * p.sinRot : dx;
  const v = p.rotationDeg !== 0 ? -dx * p.sinRot + dy * p.cosRot : dy;

  if (p.projection === 'equirectangular') {
    if (p.coordSystem === 'horizontal') {
      const dirX = p.flipH ? -1 : 1;
      const dirY = p.flipV ? 1 : -1;
      const px = u / (p.scale * dirX);
      const py = v / (p.scale * dirY);
      if (Math.abs(px) > Math.PI) return null;
      const altRad = p.alt0Deg * DEG2RAD + py;
      if (Math.abs(altRad) > Math.PI * 0.5) return null;
      const azDeg = (((p.az0Deg + px * RAD2DEG) % 360) + 360) % 360;
      return horizontalToEquatorial(altRad * RAD2DEG, azDeg, p.lstDeg, p.latDeg);
    }
    const dirX = p.flipH ? 1 : -1;
    const dirY = p.flipV ? 1 : -1;
    const px = u / (p.scale * dirX);
    const py = v / (p.scale * dirY);
    if (Math.abs(px) > Math.PI) return null;
    const decRad = p.dec0Deg * DEG2RAD + py;
    if (Math.abs(decRad) > Math.PI * 0.5) return null;
    const raDeg = (((p.ra0Deg + px * RAD2DEG) % 360) + 360) % 360;
    return { raDeg, decDeg: decRad * RAD2DEG };
  }

  const maxRho = getProjectionMaxRho(p.projection);
  const maxC =
    p.projection === 'orthographic'
      ? Math.PI * 0.5
      : p.projection === 'lambert-aea' || p.projection === 'azimuthal-equidistant'
        ? Math.PI
        : Math.PI * 0.92;

  if (p.coordSystem === 'horizontal') {
    const dirX = p.flipH ? -1 : 1;
    const dirY = p.flipV ? 1 : -1;

    const px = u / (p.scale * dirX);
    const py = v / (p.scale * dirY);
    const rho = Math.hypot(px, py);

    if (rho === 0) {
      return { raDeg: ((p.ra0Deg % 360) + 360) % 360, decDeg: p.dec0Deg };
    }
    if (rho > maxRho) return null;

    const c = unprojectRadialAngle(rho, p.projD, p.projection);
    if (c > maxC) return null;

    const sinC = Math.sin(c);
    const cosC = Math.cos(c);
    const alt0 = p.alt0Deg * DEG2RAD;
    const az0 = p.az0Deg * DEG2RAD;
    const sinAlt0 = Math.sin(alt0);
    const cosAlt0 = Math.cos(alt0);

    const sinAlt = cosC * sinAlt0 + (py * sinC * cosAlt0) / rho;
    const altDeg = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD2DEG;
    const azRad =
      az0 + Math.atan2(px * sinC, rho * cosAlt0 * cosC - py * sinAlt0 * sinC);
    const azDeg = ((azRad * RAD2DEG) % 360 + 360) % 360;

    return horizontalToEquatorial(altDeg, azDeg, p.lstDeg, p.latDeg);
  }

  const dirX = p.flipH ? 1 : -1;
  const dirY = p.flipV ? 1 : -1;

  const px = u / (p.scale * dirX);
  const py = v / (p.scale * dirY);

  const rho = Math.hypot(px, py);
  if (rho === 0) {
    return { raDeg: ((p.ra0Deg % 360) + 360) % 360, decDeg: p.dec0Deg };
  }
  if (rho > maxRho) return null;

  const c = unprojectRadialAngle(rho, p.projD, p.projection);
  if (c > maxC) return null;

  const sinC = Math.sin(c);
  const cosC = Math.cos(c);
  const a0 = p.ra0Deg * DEG2RAD;
  const d0 = p.dec0Deg * DEG2RAD;
  const sinD0 = Math.sin(d0);
  const cosD0 = Math.cos(d0);

  const sinD = cosC * sinD0 + (py * sinC * cosD0) / rho;
  const d = Math.asin(Math.max(-1, Math.min(1, sinD)));

  const a =
    a0 + Math.atan2(px * sinC, rho * cosD0 * cosC - py * sinD0 * sinC);

  return {
    raDeg: ((a * RAD2DEG) % 360 + 360) % 360,
    decDeg: d * RAD2DEG,
  };
}

/**
 * Parallel-preserving spherical pan from a pointer drag offset `(dx, dy)` in screen pixels.
 */
export function panProjectionCenter(
  p: ProjectionParams,
  dx: number,
  dy: number
): { raDeg: number; decDeg: number } {
  if (
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    !Number.isFinite(p.scale) ||
    p.scale <= 0
  ) {
    return { raDeg: ((p.ra0Deg % 360) + 360) % 360, decDeg: p.dec0Deg };
  }

  // Positive (dx, dy) drags the sky along with the pointer, shifting the view center toward (-dx, -dy).
  const sdx = -dx;
  const sdy = -dy;
  const u = p.rotationDeg !== 0 ? sdx * p.cosRot + sdy * p.sinRot : sdx;
  const v = p.rotationDeg !== 0 ? -sdx * p.sinRot + sdy * p.cosRot : sdy;

  if (p.coordSystem === 'horizontal') {
    const dirX = p.flipH ? -1 : 1;
    const dirY = p.flipV ? 1 : -1;
    const px = u / (p.scale * dirX);
    const py = v / (p.scale * dirY);

    const nextAlt = Math.max(-89.5, Math.min(89.5, p.alt0Deg + py * RAD2DEG));
    const cosAltScale =
      p.projection === 'equirectangular' ? 1 : Math.max(0.22, Math.cos(p.alt0Deg * DEG2RAD));
    const nextAz = ((p.az0Deg + (px * RAD2DEG) / cosAltScale) % 360 + 360) % 360;
    const eq = horizontalToEquatorial(nextAlt, nextAz, p.lstDeg, p.latDeg);
    return {
      raDeg: ((eq.raDeg % 360) + 360) % 360,
      decDeg: Math.max(-89.99, Math.min(89.99, eq.decDeg)),
    };
  }

  const dirX = p.flipH ? 1 : -1;
  const dirY = p.flipV ? 1 : -1;
  const px = u / (p.scale * dirX);
  const py = v / (p.scale * dirY);

  const nextDec = Math.max(-89.5, Math.min(89.5, p.dec0Deg + py * RAD2DEG));
  const cosDecScale =
    p.projection === 'equirectangular' ? 1 : Math.max(0.22, Math.cos(p.dec0Deg * DEG2RAD));
  const nextRa = ((p.ra0Deg + (px * RAD2DEG) / cosDecScale) % 360 + 360) % 360;
  return {
    raDeg: nextRa,
    decDeg: nextDec,
  };
}

/**
 * Exact horizontal FOV (degrees) matching the active projection scale.
 */
export function getHorizontalFovDeg(
  fovMinDimDeg: number,
  width: number,
  height: number,
  projection: ProjectionMode = 'hybrid'
): number {
  const minDim = Math.min(width, height);
  if (minDim <= 0) return fovMinDimDeg;
  const projD = getProjectionPerspectiveD(fovMinDimDeg, projection);
  const halfRad = getEffectiveViewRadiusRad(fovMinDimDeg, projection);
  const rhoH = (width / minDim) * projectRadialFactor(halfRad, projD, projection);
  return Math.min(
    projection === 'equirectangular' ? 360 : 179.5,
    2 * unprojectRadialAngle(rhoH, projD, projection) * RAD2DEG
  );
}

export function getPixelsPerDeg(
  fovDeg: number,
  width: number,
  height: number,
  projection: ProjectionMode = 'hybrid'
): number {
  const projD = getProjectionPerspectiveD(fovDeg, projection);
  const viewRadiusRad = getEffectiveViewRadiusRad(fovDeg, projection);
  const scale =
    (Math.min(width, height) / 2) / projectRadialFactor(viewRadiusRad, projD, projection);
  // Exact differential scale at center: dr/dc |_{c=0} = 1 for all projections -> scale (px/rad)
  return scale * DEG2RAD;
}

/**
 * Pogson's Ratio logarithmic/exponential star radius formula coupled to FOV & limiting magnitude.
 * Keeps faint 12-15m stars crisp pinpoints while giving bright stars proportional visual weight
 * without clumping open clusters like M45 or Double Cluster.
 */
export function getStarRadiusPogson(
  mag: number,
  magLimit: number,
  fszDeg: number
): number {
  const rawDm = Math.max(0, magLimit - mag);
  // Keep 0-3m landmark stars visually prominent even at shallow wide-field limits
  const shallowBoost =
    magLimit < 9.5 && mag < 4.2
      ? (4.2 - mag) * Math.min(1, (9.5 - magLimit) / 4.2) * 0.42
      : 0;
  const dm = rawDm + shallowBoost;
  // Smoothly compress growth exponent when displaying 14–20m deep fields so bright stars don't bloat
  const deepFactor = Math.max(0, Math.min(1, (magLimit - 13.5) / 6.5));
  // Subtle zoom-in boost so faint stars remain delicate pinpoints rather than chunky discs
  const zoomInFactor =
    fszDeg < 8
      ? Math.max(
          0,
          Math.min(1, Math.log10(8 / Math.max(0.05, fszDeg)) / Math.log10(8 / 0.05))
        )
      : 0;

  const fovScale =
    fszDeg <= 0.8
      ? 1.15 - 0.05 * deepFactor
      : fszDeg <= 4.0
      ? 1.08 - 0.04 * deepFactor
      : fszDeg <= 18
      ? 1.0
      : fszDeg <= 55
      ? 0.88
      : 0.78;
  const baseFloor = 0.72 - 0.08 * deepFactor + 0.28 * zoomInFactor;
  const slope = 0.36 - 0.05 * deepFactor + 0.05 * zoomInFactor;
  const exp = 0.214 - 0.036 * deepFactor;
  const minFloor = Math.max(0.62, 0.66 - 0.08 * deepFactor + 0.34 * zoomInFactor);
  const base = baseFloor + slope * (Math.pow(2.5118864, dm * exp) - 1);
  const maxR =
    fszDeg <= 15
      ? 5.6 + 0.8 * zoomInFactor
      : fszDeg <= 60
      ? 4.6
      : 4.0;
  return Math.max(minFloor, Math.min(maxR, base * fovScale));
}

/**
 * Angular separation between two J2000 points in degrees.
 */
export function angularDistanceDeg(
  ra1Deg: number,
  dec1Deg: number,
  ra2Deg: number,
  dec2Deg: number
): number {
  const a1 = ra1Deg * DEG2RAD;
  const d1 = dec1Deg * DEG2RAD;
  const a2 = ra2Deg * DEG2RAD;
  const d2 = dec2Deg * DEG2RAD;
  const dA = a2 - a1;
  const sinD1 = Math.sin(d1);
  const cosD1 = Math.cos(d1);
  const sinD2 = Math.sin(d2);
  const cosD2 = Math.cos(d2);
  const sinDA = Math.sin(dA);
  const cosDA = Math.cos(dA);
  const y = Math.hypot(
    cosD2 * sinDA,
    cosD1 * sinD2 - sinD1 * cosD2 * cosDA
  );
  const x = sinD1 * sinD2 + cosD1 * cosD2 * cosDA;
  return Math.atan2(y, x) * RAD2DEG;
}

/**
 * Format angular separation (degrees >= 0) as "0°0'0"" (D°M'S").
 */
export function formatAngularDistanceDMS(deg: number): string {
  const safeDeg = Number.isFinite(deg) ? Math.max(0, deg) : 0;
  const totalArcsec = Math.round(safeDeg * 3600);
  const d = Math.floor(totalArcsec / 3600);
  const rem = totalArcsec % 3600;
  const m = Math.floor(rem / 60);
  const s = rem % 60;
  return `${d}°${m}'${s}"`;
}

/**
 * Position angle from point 1 to point 2 in degrees (0 = North, 90 = East).
 */
export function positionAngleDeg(
  ra1Deg: number,
  dec1Deg: number,
  ra2Deg: number,
  dec2Deg: number
): number {
  const a1 = ra1Deg * DEG2RAD;
  const d1 = dec1Deg * DEG2RAD;
  const a2 = ra2Deg * DEG2RAD;
  const d2 = dec2Deg * DEG2RAD;
  const y = Math.sin(a2 - a1) * Math.cos(d2);
  const x =
    Math.cos(d1) * Math.sin(d2) -
    Math.sin(d1) * Math.cos(d2) * Math.cos(a2 - a1);
  return ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;
}

/**
 * Format RA (degrees 0..360) -> "05h 35m 17.3s"
 */
export function formatRA(raDeg: number): string {
  const norm = ((raDeg % 360) + 360) % 360;
  // Round to 0.1 s first so 59.96 s carries into the minute (was printed as "60.0s").
  const tenthsTotal = Math.round((norm / 15) * 36000) % (24 * 36000);
  const h = Math.floor(tenthsTotal / 36000);
  const m = Math.floor((tenthsTotal % 36000) / 600);
  const s = (tenthsTotal % 600) / 10;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${s.toFixed(1).padStart(4, '0')}s`;
}

/**
 * Format Dec (degrees -90..90) -> "-05° 23' 28""
 */
export function formatDec(decDeg: number): string {
  const sign = decDeg < 0 ? '-' : '+';
  // Round to whole arcseconds first so 59.6" carries into minutes AND degrees
  // (previously 59'60" became 60'00" instead of the next degree).
  const totalArcsec = Math.round(Math.abs(decDeg) * 3600);
  const d = Math.floor(totalArcsec / 3600);
  const m = Math.floor((totalArcsec % 3600) / 60);
  const s = totalArcsec % 60;
  return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}' ${String(s).padStart(2, '0')}"`;
}

/**
 * Greenwich Mean Sidereal Time (GMST) in degrees for given epoch ms.
 */
export function getGMSTDeg(timestampMs: number): number {
  const jd = timestampMs / 86400000 + 2440587.5;
  const d = jd - 2451545.0;
  const gmst = 280.46061837 + 360.98564736629 * d;
  return ((gmst % 360) + 360) % 360;
}

/**
 * Local Sidereal Time (LST) in degrees.
 */
export function getLSTDeg(timestampMs: number, lonDeg: number): number {
  return (((getGMSTDeg(timestampMs) + lonDeg) % 360) + 360) % 360;
}

/**
 * Equatorial (RA, Dec) -> Horizontal (Altitude, Azimuth) in degrees.
 * Azimuth: 0° = North, 90° = East, 180° = South, 270° = West.
 */
const trigCache = { lstDeg: NaN, cosLst: 1, sinLst: 0, latDeg: NaN, cosLat: 1, sinLat: 0 };

export function equatorialToHorizontal(
  raDeg: number,
  decDeg: number,
  lstDeg: number,
  latDeg: number
): { altDeg: number; azDeg: number } {
  // Input is J2000; precess to the equinox of date (the frame LST refers to) in vector form.
  const a = raDeg * DEG2RAD;
  const d = decDeg * DEG2RAD;
  const cosD = Math.cos(d);
  const ex = cosD * Math.cos(a);
  const ey = cosD * Math.sin(a);
  const ez = Math.sin(d);
  // Inlined P·e (hot path: no array allocation per star)
  const m = apparentPrecession;
  const vx = m[0] * ex + m[1] * ey + m[2] * ez;
  const vy = m[3] * ex + m[4] * ey + m[5] * ez;
  const vz = m[6] * ex + m[7] * ey + m[8] * ez;
  // LST and latitude are identical for every object drawn in a frame: reuse their sin/cos.
  if (lstDeg !== trigCache.lstDeg) {
    trigCache.lstDeg = lstDeg;
    trigCache.cosLst = Math.cos(lstDeg * DEG2RAD);
    trigCache.sinLst = Math.sin(lstDeg * DEG2RAD);
  }
  if (latDeg !== trigCache.latDeg) {
    trigCache.latDeg = latDeg;
    trigCache.cosLat = Math.cos(latDeg * DEG2RAD);
    trigCache.sinLat = Math.sin(latDeg * DEG2RAD);
  }
  const cosLst = trigCache.cosLst;
  const sinLst = trigCache.sinLst;
  const cosLat = trigCache.cosLat;
  const sinLat = trigCache.sinLat;
  // cosδ·cosH and cosδ·sinH with H = LST − α (of date)
  const cosDcosH = cosLst * vx + sinLst * vy;
  const cosDsinH = sinLst * vx - cosLst * vy;
  const sinDec = Math.max(-1, Math.min(1, vz));

  const sinAlt = sinDec * sinLat + cosLat * cosDcosH;
  const altRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));

  const y = -cosDsinH;
  const x = sinDec * cosLat - sinLat * cosDcosH;
  const azDeg = ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;

  return {
    altDeg: altRad * RAD2DEG,
    azDeg,
  };
}

/**
 * Horizontal (Alt, Az) -> Equatorial (RA, Dec) in degrees.
 */
export function horizontalToEquatorial(
  altDeg: number,
  azDeg: number,
  lstDeg: number,
  latDeg: number
): { raDeg: number; decDeg: number } {
  const altRad = altDeg * DEG2RAD;
  const azRad = azDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;

  const sinDec =
    Math.sin(altRad) * Math.sin(latRad) +
    Math.cos(altRad) * Math.cos(latRad) * Math.cos(azRad);
  const decRad = Math.asin(Math.max(-1, Math.min(1, sinDec)));

  const y = -Math.sin(azRad) * Math.cos(altRad);
  const x =
    Math.sin(altRad) * Math.cos(latRad) -
    Math.cos(altRad) * Math.sin(latRad) * Math.cos(azRad);
  const haDeg = Math.atan2(y, x) * RAD2DEG;

  // Result is of date; return J2000 like every other coordinate in the app.
  return rotateRaDec((((lstDeg - haDeg) % 360) + 360) % 360, decRad * RAD2DEG, apparentPrecession, true);
}

/**
 * Compute the clockwise screen-space angle (0..360°) of a ground/horizon-referenced
 * photographic sensor frame (0° = local horizon level / Zenith up).
 * In Horizontal mode the frame stays level with the ground while the sky rotates;
 * in Equatorial mode the frame rotates smoothly over time with the parallactic angle.
 */
export function getHorizonSensorScreenAngleDeg(
  proj: ProjectionParams,
  sensorRotationDeg = 0
): { screenDeg: number; zenithScreenDeg: number } {
  const cx = proj.width / 2;
  const cy = proj.height / 2;
  const deltaAlt = proj.alt0Deg > 89.5 ? -0.1 : 0.1;
  const eqZenith = horizontalToEquatorial(
    proj.alt0Deg + deltaAlt,
    proj.az0Deg,
    proj.lstDeg,
    proj.latDeg
  );
  const pZenith = projectStereographicRaw(eqZenith.raDeg, eqZenith.decDeg, proj);
  let zenithScreenDeg = proj.flipV ? 180 : 0;
  if (pZenith) {
    const sign = deltaAlt > 0 ? 1 : -1;
    const dxZ = (pZenith.x - cx) * sign;
    const dyZ = (pZenith.y - cy) * sign;
    if (Math.hypot(dxZ, dyZ) > 1e-6) {
      zenithScreenDeg = Math.atan2(dxZ, -dyZ) * RAD2DEG;
    }
  }
  const normUserRot = ((sensorRotationDeg % 360) + 360) % 360;
  const handedness = proj.flipH !== proj.flipV ? -1 : 1;
  const screenDeg = (((zenithScreenDeg + handedness * normUserRot) % 360) + 360) % 360;
  return {
    screenDeg,
    zenithScreenDeg: ((zenithScreenDeg % 360) + 360) % 360,
  };
}

export interface AltitudePoint {
  offsetHours: number;
  label: string;
  altDeg: number;
}

export interface AltitudeCrossing {
  offsetHours: number;
  timestampMs: number;
  label: string;
}

export type SkyLightPhase = 'day' | 'twilight' | 'night';

export interface SkyPhaseSegment {
  phase: SkyLightPhase;
  startOffsetHours: number;
  endOffsetHours: number;
  startLabel: string;
  endLabel: string;
}

export interface AltitudeProfile24h {
  points: AltitudePoint[];
  rises: AltitudeCrossing[];
  sets: AltitudeCrossing[];
  primaryRise: AltitudeCrossing | null;
  primarySet: AltitudeCrossing | null;
  maxAlt: AltitudePoint;
  minAltDeg: number;
  isCircumpolar: boolean;
  isNeverRises: boolean;
  skySegments: SkyPhaseSegment[];
}

function formatLocalHHMM(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Fast geocentric apparent equatorial coordinates (degrees) of the Sun for a given UTC timestamp.
 */
export function getSunEquatorialDeg(timestampMs: number): { raDeg: number; decDeg: number } {
  const jd = timestampMs / 86400000 + 2440587.5;
  const d = jd - 2451543.5;
  const ecl = (23.4393 - 3.563e-7 * d) * DEG2RAD;
  const w = (((282.9404 + 4.70935e-5 * d) % 360) + 360) % 360;
  const e = 0.016709 - 1.151e-9 * d;
  const M = (((356.047 + 0.9856002585 * d) % 360) + 360) % 360;
  const mRad = M * DEG2RAD;
  const E = mRad + e * Math.sin(mRad) * (1 + e * Math.cos(mRad));
  const xv = Math.cos(E) - e;
  const yv = Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(yv, xv) * RAD2DEG;
  const lon = ((((v + w) % 360) + 360) % 360) * DEG2RAD;
  const xe = Math.cos(lon);
  const ye = Math.sin(lon) * Math.cos(ecl);
  const ze = Math.sin(lon) * Math.sin(ecl);
  // These elements give the equinox of date; return J2000 like the rest of the app
  // (equatorialToHorizontal precesses back to date).
  return precessDateToJ2000(
    (((Math.atan2(ye, xe) * RAD2DEG) % 360) + 360) % 360,
    Math.atan2(ze, Math.hypot(xe, ye)) * RAD2DEG,
    jd
  );
}

function classifySolarPhase(sunAltDeg: number): SkyLightPhase {
  if (sunAltDeg >= -0.833) return 'day';
  if (sunAltDeg >= -18) return 'twilight';
  return 'night';
}

/**
 * Compute 24-hour altitude curve centered around the selected observation time (-12h to +12h).
 */
export function getAltitudeCurve(
  raDeg: number,
  decDeg: number,
  latDeg: number,
  lonDeg: number,
  baseTimestampMs: number
): AltitudePoint[] {
  const pts: AltitudePoint[] = [];
  for (let h = -12; h <= 12; h += 1) {
    const t = baseTimestampMs + h * 3600 * 1000;
    const lst = getLSTDeg(t, lonDeg);
    const { altDeg } = equatorialToHorizontal(raDeg, decDeg, lst, latDeg);
    const d = new Date(t);
    const hh = String(d.getHours()).padStart(2, '0');
    pts.push({ offsetHours: h, label: `${hh}:00`, altDeg });
  }
  return pts;
}

/**
 * Compute high-resolution 24-hour altitude profile (-12h to +12h) including
 * exact rise/set crossings (0° horizon) and solar day/twilight/night bands.
 */
export function getAltitudeProfile24h(
  raDeg: number,
  decDeg: number,
  latDeg: number,
  lonDeg: number,
  baseTimestampMs: number
): AltitudeProfile24h {
  const steps = 96; // 15-minute resolution across 24h
  const points: AltitudePoint[] = [];
  const altAtMs = (tMs: number): number => {
    const lst = getLSTDeg(tMs, lonDeg);
    return equatorialToHorizontal(raDeg, decDeg, lst, latDeg).altDeg;
  };
  const sunAltAtMs = (tMs: number): number => {
    const sun = getSunEquatorialDeg(tMs);
    const lst = getLSTDeg(tMs, lonDeg);
    return equatorialToHorizontal(sun.raDeg, sun.decDeg, lst, latDeg).altDeg;
  };

  let maxAlt: AltitudePoint = { offsetHours: 0, label: '--:--', altDeg: -90 };
  let minAltDeg = 90;

  for (let i = 0; i <= steps; i++) {
    const offsetHours = -12 + (24 * i) / steps;
    const tMs = baseTimestampMs + offsetHours * 3600 * 1000;
    const altDeg = altAtMs(tMs);
    const pt: AltitudePoint = {
      offsetHours,
      label: formatLocalHHMM(tMs),
      altDeg,
    };
    points.push(pt);
    if (altDeg > maxAlt.altDeg) maxAlt = pt;
    if (altDeg < minAltDeg) minAltDeg = altDeg;
  }

  // Refine rise & set crossings at 0° horizon via bisection
  const rises: AltitudeCrossing[] = [];
  const sets: AltitudeCrossing[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const isRise = p0.altDeg < 0 && p1.altDeg >= 0;
    const isSet = p0.altDeg >= 0 && p1.altDeg < 0;
    if (!isRise && !isSet) continue;

    let lo = baseTimestampMs + p0.offsetHours * 3600 * 1000;
    let hi = baseTimestampMs + p1.offsetHours * 3600 * 1000;
    for (let iter = 0; iter < 10; iter++) {
      const mid = (lo + hi) * 0.5;
      const midAlt = altAtMs(mid);
      if (isRise) {
        if (midAlt < 0) lo = mid;
        else hi = mid;
      } else {
        if (midAlt >= 0) lo = mid;
        else hi = mid;
      }
    }
    const crossMs = (lo + hi) * 0.5;
    const crossOffset = (crossMs - baseTimestampMs) / (3600 * 1000);
    const crossing: AltitudeCrossing = {
      offsetHours: crossOffset,
      timestampMs: crossMs,
      label: formatLocalHHMM(crossMs),
    };
    if (isRise) rises.push(crossing);
    else sets.push(crossing);
  }

  const pickClosestToNow = (arr: AltitudeCrossing[]): AltitudeCrossing | null => {
    if (arr.length === 0) return null;
    return arr.reduce((best, cur) =>
      Math.abs(cur.offsetHours) < Math.abs(best.offsetHours) ? cur : best
    );
  };

  // Compute solar day / twilight / night segments at 5-minute resolution (288 slices)
  const phaseSlices = 288;
  const rawSegments: SkyPhaseSegment[] = [];
  let curPhase: SkyLightPhase | null = null;
  let segStartOffset = -12;

  const refinePhaseBoundary = (
    t0: number,
    t1: number,
    phase0: SkyLightPhase
  ): number => {
    let lo = t0;
    let hi = t1;
    for (let iter = 0; iter < 8; iter++) {
      const mid = (lo + hi) * 0.5;
      if (classifySolarPhase(sunAltAtMs(mid)) === phase0) lo = mid;
      else hi = mid;
    }
    return (lo + hi) * 0.5;
  };

  let prevMs = baseTimestampMs - 12 * 3600 * 1000;
  curPhase = classifySolarPhase(sunAltAtMs(prevMs));

  for (let i = 1; i <= phaseSlices; i++) {
    const offsetH = -12 + (24 * i) / phaseSlices;
    const tMs = baseTimestampMs + offsetH * 3600 * 1000;
    const nextPhase = classifySolarPhase(sunAltAtMs(tMs));
    if (nextPhase !== curPhase) {
      const boundMs = refinePhaseBoundary(prevMs, tMs, curPhase);
      const boundOffset = (boundMs - baseTimestampMs) / (3600 * 1000);
      rawSegments.push({
        phase: curPhase,
        startOffsetHours: segStartOffset,
        endOffsetHours: boundOffset,
        startLabel: formatLocalHHMM(baseTimestampMs + segStartOffset * 3600 * 1000),
        endLabel: formatLocalHHMM(boundMs),
      });
      segStartOffset = boundOffset;
      curPhase = nextPhase;
    }
    prevMs = tMs;
  }

  rawSegments.push({
    phase: curPhase,
    startOffsetHours: segStartOffset,
    endOffsetHours: 12,
    startLabel: formatLocalHHMM(baseTimestampMs + segStartOffset * 3600 * 1000),
    endLabel: formatLocalHHMM(baseTimestampMs + 12 * 3600 * 1000),
  });

  return {
    points,
    rises,
    sets,
    primaryRise: pickClosestToNow(rises),
    primarySet: pickClosestToNow(sets),
    maxAlt,
    minAltDeg,
    isCircumpolar: minAltDeg >= 0,
    isNeverRises: maxAlt.altDeg < 0,
    skySegments: rawSegments,
  };
}

/**
 * Convert B-V color index to realistic star color depending on theme mode.
 * Uses independent curated color palettes for Dark / White Print / Red Night.
 */
export function bvToStarColor(
  bv: number,
  theme: ThemeMode,
  useSpectralColors: boolean,
  monoOverrideHex?: string
): string {
  if (theme === 'white') {
    if (!useSpectralColors) return monoOverrideHex || '#0F172A';
    // Subtle print-friendly ink tints while maintaining high white-paper contrast
    if (bv < 0.0) return '#1E3A8A';
    if (bv < 0.6) return monoOverrideHex || '#0F172A';
    if (bv < 1.2) return '#451A03';
    return '#7C2D12';
  }
  if (theme === 'red') {
    // Pure red-spectrum brightness gradation for scotopic dark adaptation
    if (bv < 0.2) return '#FCA5A5';
    if (bv < 0.9) return '#EF4444';
    return '#DC2626';
  }
  if (!useSpectralColors) {
    return monoOverrideHex || '#EEF4FF';
  }

  // Continuous SkySafari-calibrated B-V spectral color interpolation
  const stops: ReadonlyArray<readonly [number, number, number, number]> = [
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
  const safeBv = Number.isFinite(bv) ? bv : 0.6;
  let r = stops[stops.length - 1][1];
  let g = stops[stops.length - 1][2];
  let b = stops[stops.length - 1][3];
  if (safeBv <= stops[0][0]) {
    r = stops[0][1];
    g = stops[0][2];
    b = stops[0][3];
  } else {
    for (let i = 0; i < stops.length - 1; i++) {
      const s0 = stops[i];
      const s1 = stops[i + 1];
      if (safeBv <= s1[0]) {
        const t = (safeBv - s0[0]) / (s1[0] - s0[0]);
        r = Math.round(s0[1] + (s1[1] - s0[1]) * t);
        g = Math.round(s0[2] + (s1[2] - s0[2]) * t);
        b = Math.round(s0[3] + (s1[3] - s0[3]) * t);
        break;
      }
    }
  }
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`;
}

/**
 * Compute dynamic Level-of-Detail (LoD) limiting magnitude from Field Size (fsz).
 * Baseline is 6.0m at 60° FOV (offset = 0), scaling smoothly down to 20.0m at 0.008° FOV.
 */
export function getLimitingMagnitude(fszDeg: number, magOffset: number): number {
  const base = 6.0 - 3.65 * Math.log10(Math.max(0.008, fszDeg) / 60);
  return Math.max(3.0, Math.min(20.0, base + magOffset));
}

/**
 * Compute dynamic DSO limiting magnitude independently from the star offset.
 * Baseline is 10.0m at 60° FOV (offset = 0), scaling deeper as FOV narrows.
 */
export function getDsoLimitingMagnitude(fszDeg: number, dsoMagOffset: number): number {
  const base = 10.0 - 3.65 * Math.log10(Math.max(0.05, fszDeg) / 60);
  return Math.max(4.0, Math.min(19.0, base + dsoMagOffset));
}

/**
 * Compute effective HiPS real-sky opacity when linked to current limiting magnitude.
 * Smoothly fades from 0 at bright limits (<= 5.0m) up to full baseOpacity at deep limits (>= 10.5m).
 */
export function computeMagLinkedHipsOpacity(
  baseOpacity: number,
  effectiveMagLimit: number
): number {
  const clampedBase = Math.max(0, Math.min(1, baseOpacity));
  if (effectiveMagLimit <= 3.5) return 0;
  if (effectiveMagLimit >= 9.0) return clampedBase;
  const t = (effectiveMagLimit - 3.5) / (9.0 - 3.5);
  const smooth = t * t * (3 - 2 * t);
  return clampedBase * (0.25 + 0.75 * smooth);
}

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Continuous sky-brightness limiting magnitude penalty (mag) from solar altitude:
 *  <= -18° : Astronomical night (0.0m)
 *  -18..-12°: Astronomical twilight (0 -> 1.8m)
 *  -12..-6° : Nautical twilight (1.8 -> 4.6m)
 *  -6..0°   : Civil twilight (4.6 -> 8.6m)
 *  0..+12°  : Daytime brightening (8.6 -> 13.8m)
 */
export function computeTwilightMagPenalty(sunAltDeg: number): number {
  if (sunAltDeg <= -18) return 0;
  const astro = smoothstepRange(-18, -12, sunAltDeg);
  const naut = smoothstepRange(-12, -6, sunAltDeg);
  const civil = smoothstepRange(-6, 0, sunAltDeg);
  const day = smoothstepRange(0, 12, sunAltDeg);
  return astro * 1.8 + naut * 2.8 + civil * 4.0 + day * 5.2;
}

export function computeTwilightMilkyWayAlpha(sunAltDeg: number): number {
  if (sunAltDeg <= -18) return 1.0;
  if (sunAltDeg >= -8) return 0.0;
  return 1.0 - smoothstepRange(-18, -8, sunAltDeg);
}

export function computeTwilightDsoAlpha(sunAltDeg: number): number {
  if (sunAltDeg <= -18) return 1.0;
  if (sunAltDeg >= 1) return 0.14;
  return 1.0 - 0.86 * smoothstepRange(-18, 1, sunAltDeg);
}

/**
 * Daytime/civil-twilight washout multiplier (0..1) for real-sky survey imagery.
 * Atmospheric scattering washes out faint survey background during twilight/daylight.
 */
export function computeTwilightHipsWashout(sunAltDeg: number): number {
  if (sunAltDeg <= -12) return 1.0;
  if (sunAltDeg >= 2) return 0.0;
  if (sunAltDeg < -6) {
    return 1.0 - 0.28 * smoothstepRange(-12, -6, sunAltDeg);
  }
  if (sunAltDeg < 0) {
    return 0.72 * (1.0 - 0.88 * smoothstepRange(-6, 0, sunAltDeg));
  }
  return 0.0864 * (1.0 - smoothstepRange(0, 2, sunAltDeg));
}

export interface MagLinkedHipsParams {
  baseOpacity: number;
  fszDeg: number;
  magOffset: number;
  bortleEnabled: boolean;
  bortleClass: number;
  twilightEnabled: boolean;
  sunAltDeg: number;
  extinctionEnabled: boolean;
  extinctionCoeff: number;
  viewCenterAltDeg: number;
}

export interface MagLinkedHipsEvaluation {
  baseMagLimit: number;
  effectiveMagLimit: number;
  effectiveOpacity: number;
  bortlePenalty: number;
  twilightPenalty: number;
  extinctionPenalty: number;
  bortleContrast: number;
  twilightWashout: number;
}

export function evaluateMagLinkedHips(
  params: MagLinkedHipsParams
): MagLinkedHipsEvaluation {
  const baseMagLimit = getLimitingMagnitude(params.fszDeg, params.magOffset);
  const bortleClass = clampBortleClass(params.bortleClass);
  const bortlePenalty = params.bortleEnabled
    ? computeBortleMagPenalty(bortleClass, params.fszDeg)
    : 0;
  const twilightPenalty = params.twilightEnabled
    ? computeTwilightMagPenalty(params.sunAltDeg)
    : 0;
  const extinctionPenalty = params.extinctionEnabled
    ? computeAtmosphericExtinctionMag(params.viewCenterAltDeg, params.extinctionCoeff)
    : 0;

  const skyBrightnessPenalty = Math.max(bortlePenalty, twilightPenalty);
  const minFloor = params.twilightEnabled && params.sunAltDeg > -4 ? -2.0 : 2.2;
  const effectiveMagLimit = Math.max(
    minFloor,
    baseMagLimit - skyBrightnessPenalty - extinctionPenalty
  );

  const magOpacity = computeMagLinkedHipsOpacity(params.baseOpacity, effectiveMagLimit);
  const bortleContrast = params.bortleEnabled
    ? 0.42 + 0.58 * getBortleInfo(bortleClass).milkyWayAlpha
    : 1.0;
  const twilightWashout = params.twilightEnabled
    ? computeTwilightHipsWashout(params.sunAltDeg)
    : 1.0;
  const effectiveOpacity = Math.max(
    0,
    Math.min(1, magOpacity * bortleContrast * twilightWashout)
  );

  return {
    baseMagLimit,
    effectiveMagLimit,
    effectiveOpacity,
    bortlePenalty,
    twilightPenalty,
    extinctionPenalty,
    bortleContrast,
    twilightWashout,
  };
}

export function getDsoTypeLabel(type: DsoType): string {
  switch (type) {
    case 'GX':
      return '은하 (Galaxy)';
    case 'OC':
      return '산개성단 (Open Cluster)';
    case 'GC':
      return '구상성단 (Globular Cluster)';
    case 'DN':
      return '발광/반사 성운 (Nebula)';
    case 'DARK':
      return '암흑성운 (Dark Nebula)';
    case 'PN':
      return '행성상 성운 (Planetary Nebula)';
    case 'SNR':
      return '초신성 잔해 (SNR)';
    case 'AST':
      return '성협 / 별구름 (Asterism)';
  }
}

const COMPASS_16_EN = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
] as const;

const COMPASS_16_KO = [
  '북', '북북동', '북동', '동북동', '동', '동남동', '남동', '남남동',
  '남', '남남서', '남서', '서남서', '서', '서북서', '북서', '북북서',
] as const;

export function getCompassDirection(
  azDeg: number,
  lang: ObjectNameLanguage = 'en'
): string {
  const idx = Math.round((((azDeg % 360) + 360) % 360) / 22.5) % 16;
  const en = COMPASS_16_EN[idx];
  const ko = COMPASS_16_KO[idx];
  if (lang === 'ko') return ko;
  if (lang === 'ko_en') return `${ko}(${en})`;
  return en;
}

const CARDINAL_8_EN = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const CARDINAL_8_KO = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'] as const;

export function formatCardinalLabel(
  azDeg: number,
  lang: ObjectNameLanguage = 'ko'
): string {
  const idx = Math.round((((azDeg % 360) + 360) % 360) / 45) % 8;
  const en = CARDINAL_8_EN[idx];
  const ko = CARDINAL_8_KO[idx];
  if (lang === 'en') return en;
  if (lang === 'ko_en') return `${ko} (${en})`;
  return ko;
}

const FALLBACK_DUBHE: Star = {
  id: 'Dubhe',
  hip: 54061,
  ra: 165.932,
  dec: 61.751,
  mag: 1.79,
  bv: 1.07,
  name: 'Dubhe',
  koName: '두베',
  bayer: 'α UMa',
  con: 'UMa',
};

const FALLBACK_NAVI: Star = {
  id: 'Navi',
  hip: 4427,
  ra: 14.1772,
  dec: 60.7167,
  mag: 2.15,
  bv: -0.05,
  name: 'Navi',
  koName: '나비',
  bayer: 'γ Cas',
  con: 'Cas',
};

export function getKoreanCompassDirection(azDeg: number): string {
  const dirs = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
  return dirs[Math.round((((azDeg % 360) + 360) % 360) / 45) % 8];
}

interface ConstellationAnchorEntry {
  star: Star;
  conAbbr: string;
  conKoName: string;
  conName: string;
  segments: [number, number, number, number][];
  isPrimaryStyle: boolean;
}

const constellationAnchorCache = new WeakMap<
  Constellation[],
  Map<string, { starsRef: Star[]; entries: ConstellationAnchorEntry[] }>
>();

function getConstellationAnchorStars(
  constellations: Constellation[],
  stars: Star[],
  lineStyle: ConstellationLineStyle = 'traditional'
): ConstellationAnchorEntry[] {
  if (!constellations.length || !stars.length) return [];

  let styleMap = constellationAnchorCache.get(constellations);
  if (!styleMap) {
    styleMap = new Map();
    constellationAnchorCache.set(constellations, styleMap);
  }
  const cacheKey = `${lineStyle}:${stars.length}`;
  const cached = styleMap.get(cacheKey);
  if (cached && cached.starsRef === stars) {
    return cached.entries;
  }

  // Fast spatial bucket lookup for bright stars (by 2° Dec band)
  const decBuckets = new Map<number, Star[]>();
  for (const s of stars) {
    const b = Math.floor((s.dec + 90) / 2);
    let arr = decBuckets.get(b);
    if (!arr) {
      arr = [];
      decBuckets.set(b, arr);
    }
    arr.push(s);
  }

  const findNearestStarForVertex = (raDeg: number, decDeg: number): Star | null => {
    const centerBucket = Math.floor((decDeg + 90) / 2);
    let best: Star | null = null;
    let bestScore = Infinity;
    for (let b = centerBucket - 1; b <= centerBucket + 1; b++) {
      const bucket = decBuckets.get(b);
      if (!bucket) continue;
      for (const s of bucket) {
        if (Math.abs(s.dec - decDeg) > 0.25) continue;
        const d = angularDistanceDeg(s.ra, s.dec, raDeg, decDeg);
        if (d <= 0.18) {
          // Prefer exact coordinate match; tie-break by brightness for close optical doubles
          const score = d * 20 + Math.max(0, s.mag) * 0.15;
          if (score < bestScore) {
            bestScore = score;
            best = s;
          }
        }
      }
    }
    return best;
  };

  // Map by unique star id so each constellation star accumulates all touching segments
  const byStarId = new Map<string, ConstellationAnchorEntry>();

  const registerSegments = (
    c: Constellation,
    segs: [number, number, number, number][],
    isPrimaryStyle: boolean
  ) => {
    // Collect unique endpoints per constellation to avoid redundant lookups
    const vertexSegs = new Map<
      string,
      { ra: number; dec: number; segments: [number, number, number, number][] }
    >();
    const addEnd = (ra: number, dec: number, seg: [number, number, number, number]) => {
      const key = `${Math.round(ra * 100)}_${Math.round(dec * 100)}`;
      let item = vertexSegs.get(key);
      if (!item) {
        item = { ra, dec, segments: [] };
        vertexSegs.set(key, item);
      }
      item.segments.push(seg);
    };

    for (const seg of segs) {
      addEnd(seg[0], seg[1], seg);
      addEnd(seg[2], seg[3], seg);
    }

    for (const v of vertexSegs.values()) {
      const matched = findNearestStarForVertex(v.ra, v.dec);
      if (!matched) continue;
      const existing = byStarId.get(matched.id);
      if (!existing) {
        byStarId.set(matched.id, {
          star: matched,
          conAbbr: c.abbr,
          conKoName: c.koName,
          conName: c.name,
          segments: [...v.segments],
          isPrimaryStyle,
        });
      } else {
        if (isPrimaryStyle && !existing.isPrimaryStyle) {
          existing.isPrimaryStyle = true;
          existing.conAbbr = c.abbr;
          existing.conKoName = c.koName;
          existing.conName = c.name;
          existing.segments = [...v.segments];
        } else if (isPrimaryStyle === existing.isPrimaryStyle && existing.conAbbr === c.abbr) {
          existing.segments.push(...v.segments);
        }
      }
    }
  };

  for (const c of constellations) {
    const primarySegs =
      lineStyle === 'modern'
        ? c.lines
        : c.traditionalLines && c.traditionalLines.length > 0
        ? c.traditionalLines
        : c.lines;
    registerSegments(c, primarySegs, true);

    if (lineStyle !== 'modern' && c.traditionalLines && c.traditionalLines.length > 0) {
      registerSegments(c, c.lines, false);
    }
  }

  const entries = Array.from(byStarId.values());
  styleMap.set(cacheKey, { starsRef: stars, entries });
  return entries;
}

/**
 * Find one or more star-hopping guide paths for a target, prioritizing the nearest
 * fairly bright constellation-forming star so observers can hop directly from a
 * recognizable constellation figure landmark.
 * For Polaris (북극성), provides the two iconic northern-sky pointer routes:
 *   1. Ursa Major Dubhe (큰곰자리 두베, α UMa) -> Polaris
 *   2. Cassiopeia Navi (카시오페아 나비, γ Cas) -> Polaris
 */
export function findStarHopGuides(
  targetRa: number,
  targetDec: number,
  targetLabel: string,
  stars: Star[],
  excludeId?: string,
  targetHip?: number,
  constellations?: Constellation[],
  lineStyle: ConstellationLineStyle = 'traditional',
  nameLanguage: ObjectNameLanguage = 'ko'
): StarHopGuide[] {
  const lowerLabel = targetLabel.toLowerCase();
  const isPolaris =
    targetHip === 11767 ||
    excludeId === 'Polaris' ||
    excludeId === 'HIP 11767' ||
    lowerLabel.includes('polaris') ||
    targetLabel.includes('북극성') ||
    targetLabel.includes('폴라리스') ||
    angularDistanceDeg(targetRa, targetDec, 37.9545, 89.2641) < 0.35;

  const anchorEntries =
    constellations && constellations.length > 0
      ? getConstellationAnchorStars(constellations, stars, lineStyle)
      : [];

  if (isPolaris) {
    const dubhe =
      stars.find((s) => s.hip === 54061 || s.id === 'Dubhe' || s.name === 'Dubhe') ??
      FALLBACK_DUBHE;
    const navi =
      stars.find(
        (s) =>
          s.hip === 4427 ||
          s.id === 'Navi' ||
          s.id === 'Gamma Cas' ||
          s.name === 'Navi'
      ) ?? FALLBACK_NAVI;

    const dubheEntry = anchorEntries.find((e) => e.star.id === dubhe.id);
    const naviEntry = anchorEntries.find((e) => e.star.id === navi.id);

    const toLabel = nameLanguage === 'en' ? 'Polaris' : '북극성';
    return [
      {
        fromStar: dubhe,
        fromConstellationKo: dubheEntry?.conKoName ?? '큰곰자리',
        fromConstellationName: dubheEntry?.conName ?? 'Ursa Major',
        fromConstellationAbbr: dubheEntry?.conAbbr ?? 'UMa',
        isConstellationStar: true,
        anchorSegments: dubheEntry?.segments,
        toRa: targetRa,
        toDec: targetDec,
        toLabel,
        distanceDeg: angularDistanceDeg(dubhe.ra, dubhe.dec, targetRa, targetDec),
        paDeg: positionAngleDeg(dubhe.ra, dubhe.dec, targetRa, targetDec),
        note:
          nameLanguage === 'en'
            ? 'Extend 5× along the Merak → Dubhe line from Ursa Major Dubhe (α UMa)'
            : '큰곰자리 두베(α UMa)에서 메라크→두베 연장선 5배 방향',
      },
      {
        fromStar: navi,
        fromConstellationKo: naviEntry?.conKoName ?? '카시오페이아자리',
        fromConstellationName: naviEntry?.conName ?? 'Cassiopeia',
        fromConstellationAbbr: naviEntry?.conAbbr ?? 'Cas',
        isConstellationStar: true,
        anchorSegments: naviEntry?.segments,
        toRa: targetRa,
        toDec: targetDec,
        toLabel,
        distanceDeg: angularDistanceDeg(navi.ra, navi.dec, targetRa, targetDec),
        paDeg: positionAngleDeg(navi.ra, navi.dec, targetRa, targetDec),
        note:
          nameLanguage === 'en'
            ? 'Follow the Polaris line from Cassiopeia Navi (γ Cas · center of W)'
            : '카시오페아 나비(γ Cas · W자 중심)에서 북극성 연장선',
      },
    ];
  }

  const isSameStar = (s: Star, dist: number): boolean =>
    s.id === excludeId || (targetHip !== undefined && s.hip === targetHip) || dist < 0.08;

  const angleDiffDeg = (a: number, b: number): number => {
    const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
    return d;
  };

  // Index constellation anchor entries and constellation metadata by abbreviation
  const anchorByStarId = new Map<string, ConstellationAnchorEntry>();
  for (const entry of anchorEntries) {
    anchorByStarId.set(entry.star.id, entry);
  }
  const conByAbbr = new Map<string, Constellation>();
  if (constellations) {
    for (const c of constellations) {
      conByAbbr.set(c.abbr.toLowerCase(), c);
    }
  }

  interface HopCandidate {
    star: Star;
    dist: number;
    pa: number;
    score: number;
    anchor?: ConstellationAnchorEntry;
    conKo?: string;
    conName?: string;
    conAbbr?: string;
  }

  const candidates: HopCandidate[] = [];
  const seenIds = new Set<string>();

  const considerStar = (s: Star, anchor?: ConstellationAnchorEntry) => {
    if (seenIds.has(s.id)) return;
    if (s.mag > 5.2) return;
    const dist = angularDistanceDeg(s.ra, s.dec, targetRa, targetDec);
    if (isSameStar(s, dist) || dist > 35) return;
    seenIds.add(s.id);

    // Unified adjacency + brightness score (lower = better landmark):
    // Strongly favors bright naked-eye stars (<= 2.5m) close to the target,
    // gives constellation-forming stars & named stars a helpful recognition bonus,
    // without ever hiding a much brighter adjacent star.
    const brightPenalty =
      s.mag <= 2.5
        ? (s.mag + 1.5) * 0.55
        : s.mag <= 3.8
        ? (2.5 + 1.5) * 0.55 + (s.mag - 2.5) * 1.15
        : (2.5 + 1.5) * 0.55 + (3.8 - 2.5) * 1.15 + (s.mag - 3.8) * 2.25;
    const conBonus = anchor
      ? (anchor.isPrimaryStyle ? -0.75 : -0.3) + (anchor.segments.length >= 2 ? -0.25 : 0)
      : 0;
    const namedBonus = s.koName || s.name ? -0.35 : s.bayer ? -0.15 : 0;
    const score = dist + brightPenalty + conBonus + namedBonus;

    const fallbackCon = s.con ? conByAbbr.get(s.con.toLowerCase()) : undefined;
    candidates.push({
      star: s,
      dist,
      pa: positionAngleDeg(s.ra, s.dec, targetRa, targetDec),
      score,
      anchor,
      conKo: anchor?.conKoName ?? fallbackCon?.koName,
      conName: anchor?.conName ?? fallbackCon?.name,
      conAbbr: anchor?.conAbbr ?? fallbackCon?.abbr ?? s.con,
    });
  };

  for (const entry of anchorEntries) {
    considerStar(entry.star, entry);
  }
  for (const s of stars) {
    if (s.mag > 4.6) continue;
    considerStar(s, anchorByStarId.get(s.id));
  }

  if (candidates.length === 0) return [];

  candidates.sort((a, b) => a.score - b.score || a.star.mag - b.star.mag || a.dist - b.dist);

  const chosen: HopCandidate[] = [candidates[0]];
  const primary = candidates[0];
  const MAX_GUIDES = 3;

  const isWellSeparated = (cand: HopCandidate, minAngleDeg: number): boolean => {
    for (const c of chosen) {
      if (angleDiffDeg(cand.pa, c.pa) < minAngleDeg) return false;
      if (angularDistanceDeg(cand.star.ra, cand.star.dec, c.star.ra, c.star.dec) < 1.4) {
        return false;
      }
    }
    return true;
  };

  // If the primary anchor is somewhat dim (> 2.2m), guarantee we also pull in the brightest nearby
  // landmark star within 18° (if distinctly brighter and in a different direction) for easy visual acquisition.
  if (primary.star.mag > 2.2) {
    let brightestBeacon: HopCandidate | null = null;
    for (const cand of candidates) {
      if (cand === primary) continue;
      if (cand.star.mag > Math.min(3.0, primary.star.mag - 0.8)) continue;
      if (cand.dist > 18) continue;
      if (!isWellSeparated(cand, 26)) continue;
      if (
        !brightestBeacon ||
        cand.star.mag < brightestBeacon.star.mag - 0.25 ||
        (Math.abs(cand.star.mag - brightestBeacon.star.mag) <= 0.25 && cand.dist < brightestBeacon.dist)
      ) {
        brightestBeacon = cand;
      }
    }
    if (brightestBeacon) {
      chosen.push(brightestBeacon);
    }
  }

  // Fill remaining slots (up to 3 total) with the best-scoring bright adjacent stars from distinct directions
  const maxSecondaryDist = Math.min(28, Math.max(12, primary.dist * 2.2 + 4));
  const maxSecondaryMag = Math.min(4.3, Math.max(3.6, primary.star.mag + 1.1));
  const maxSecondaryScore = primary.score * 1.85 + 6.5;

  for (const cand of candidates) {
    if (chosen.length >= MAX_GUIDES) break;
    if (chosen.includes(cand)) continue;
    if (cand.dist > maxSecondaryDist) continue;
    if (cand.star.mag > maxSecondaryMag) continue;
    if (cand.score > maxSecondaryScore) continue;
    if (!isWellSeparated(cand, 32)) continue;
    chosen.push(cand);
  }

  // Sort final guides so the #1 primary stays first, followed by secondary guides ordered by score
  const ordered = [chosen[0], ...chosen.slice(1).sort((a, b) => a.score - b.score)];

  return ordered.map((item, idx) => {
    const s = item.star;
    const isEn = nameLanguage === 'en';
    const starLabel = isEn
      ? s.name || s.bayer || s.flamsteed || s.koName || s.id
      : s.koName || s.name || s.bayer || s.id;
    const conPrefix = isEn
      ? item.conName
        ? `${item.conName} `
        : item.conAbbr
        ? `${item.conAbbr} `
        : ''
      : item.conKo
      ? `${item.conKo} `
      : '';
    const dirKo = getKoreanCompassDirection(item.pa);
    const dirEn = getCompassDirection(item.pa, 'en');
    return {
      fromStar: s,
      fromConstellationKo: item.conKo,
      fromConstellationName: item.conName,
      fromConstellationAbbr: item.conAbbr,
      isConstellationStar: Boolean(item.anchor),
      isPrimary: idx === 0,
      anchorSegments: item.anchor?.segments,
      toRa: targetRa,
      toDec: targetDec,
      toLabel: targetLabel,
      distanceDeg: item.dist,
      paDeg: item.pa,
      note: isEn
        ? `Move ${item.dist.toFixed(1)}° ${dirEn} (PA ${item.pa.toFixed(0)}°) from ${conPrefix}${starLabel} (${s.mag.toFixed(1)}m)`
        : `${conPrefix}${starLabel}(${s.mag.toFixed(1)}m)에서 ${dirKo}쪽(방위 ${item.pa.toFixed(0)}°)으로 ${item.dist.toFixed(1)}° 이동`,
    };
  });
}

/**
 * Find the primary constellation-star guide (or bright naked-eye fallback) within 35° for Star Hopping.
 */
export function findStarHopGuide(
  targetRa: number,
  targetDec: number,
  targetLabel: string,
  stars: Star[],
  excludeId?: string,
  targetHip?: number,
  constellations?: Constellation[],
  lineStyle: ConstellationLineStyle = 'traditional',
  nameLanguage: ObjectNameLanguage = 'ko'
): StarHopGuide | null {
  return (
    findStarHopGuides(
      targetRa,
      targetDec,
      targetLabel,
      stars,
      excludeId,
      targetHip,
      constellations,
      lineStyle,
      nameLanguage
    )[0] ?? null
  );
}

/**
 * Parse initial state from URL query parameters (?ra=...&dec=...&fsz=...&mode=...&coord=...&flipH=...&flipV=...)
 */
export function parseUrlState(): {
  view: ChartViewState;
  theme: ThemeMode;
  hasExplicitCoords: boolean;
} {
  const params = new URLSearchParams(window.location.search);

  const rawRa = parseFloat(params.get('ra') ?? '');
  const rawDec = parseFloat(params.get('dec') ?? '');
  const rawFsz = parseFloat(params.get('fsz') ?? '');
  const rawMode = params.get('mode');
  const rawCoord = params.get('coord');
  const flipH = params.get('flipH') === '1';
  const flipV = params.get('flipV') === '1';

  const hasExplicitCoords = Number.isFinite(rawRa) && Number.isFinite(rawDec);
  const ra = Number.isFinite(rawRa) ? ((rawRa % 24) + 24) % 24 : 5.58;
  const dec = Number.isFinite(rawDec) ? Math.max(-90, Math.min(90, rawDec)) : 4.5;
  const fsz = Number.isFinite(rawFsz) ? Math.max(0.008, Math.min(180, rawFsz)) : 95;

  const theme: ThemeMode =
    rawMode === 'white' || rawMode === 'red' || rawMode === 'dark'
      ? rawMode
      : 'dark';

  const coordSystem: CoordSystem = rawCoord === 'eq' ? 'equatorial' : 'horizontal';

  return {
    view: { ra, dec, fsz, flipH, flipV, coordSystem },
    theme,
    hasExplicitCoords,
  };
}

/**
 * Sync current chart view & theme state back into URL via History API replaceState.
 */
export function syncUrlState(view: ChartViewState, theme: ThemeMode): void {
  const params = new URLSearchParams(window.location.search);
  params.set('ra', view.ra.toFixed(6));
  params.set('dec', view.dec.toFixed(6));
  params.set('fsz', view.fsz < 1 ? view.fsz.toFixed(4) : view.fsz.toFixed(2));
  params.set('mode', theme);
  if (view.coordSystem === 'equatorial') params.set('coord', 'eq');
  else params.delete('coord');
  if (view.flipH) params.set('flipH', '1');
  else params.delete('flipH');
  if (view.flipV) params.set('flipV', '1');
  else params.delete('flipV');

  const newUrl = `${window.location.pathname}?${params.toString()}`;
  window.history.replaceState(null, '', newUrl);
}

/**
 * Compute optical airmass X(h) using Rozenberg's (1966) formula,
 * accurate smoothly from zenith (h=90°, X=1.0) all the way to the horizon (h=0°, X=40.0).
 */
export function computeAirmass(altDeg: number): number {
  const h = Math.max(0, Math.min(90, altDeg));
  const sinH = Math.sin(h * DEG2RAD);
  return 1 / (sinH + 0.025 * Math.exp(-11 * sinH));
}

/**
 * Compute visual atmospheric extinction loss Δm (magnitudes, relative to zenith)
 * at altitude `altDeg` for extinction coefficient `coeffK` (mag/airmass, typically 0.15–0.60).
 * Zenith objects (h = 90°) have Δm = 0; low-altitude objects progressively dim toward the horizon.
 */
export function computeAtmosphericExtinctionMag(
  altDeg: number,
  coeffK = 0.25
): number {
  const k = Math.max(0.05, Math.min(1.0, coeffK));
  if (altDeg >= 89.5) return 0;
  if (altDeg <= 0) return k * 39;
  const airmass = computeAirmass(altDeg);
  return Math.max(0, k * (airmass - 1));
}

/**
 * Fast scalar altitude calculation (degrees) given precomputed sin(lat) and cos(lat)
 * for tight per-star rendering loops.
 */
export function computeAltitudeDegFast(
  raDeg: number,
  decDeg: number,
  lstDeg: number,
  sinLat: number,
  cosLat: number
): number {
  const decRad = decDeg * DEG2RAD;
  const haRad = (lstDeg - raDeg) * DEG2RAD;
  const sinAlt =
    sinLat * Math.sin(decRad) + cosLat * Math.cos(decRad) * Math.cos(haRad);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD2DEG;
}

export function formatTimeHHMM(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseTimeHHMM(raw: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export interface TonightTimeWindow {
  startMs: number;
  endMs: number;
  isSingleInstant: boolean;
  durationMinutes: number;
  spansNextDay: boolean;
  startLabel: string;
  endLabel: string;
}

/**
 * Resolves a local "tonight" observing time window (startHHMM ~ endHHMM) anchored around anchorMs.
 * Supports overnight wrap (e.g. 21:00 ~ 02:00) and single-instant mode (start === end).
 */
export function resolveTonightTimeWindow(
  anchorMs: number,
  startHHMM: string,
  endHHMM: string
): TonightTimeWindow {
  const parsedStart = parseTimeHHMM(startHHMM) ?? { hour: 21, minute: 0 };
  const parsedEnd = parseTimeHHMM(endHHMM) ?? { hour: 2, minute: 0 };

  const anchor = new Date(anchorMs);
  const startDate = new Date(
    anchor.getFullYear(),
    anchor.getMonth(),
    anchor.getDate(),
    parsedStart.hour,
    parsedStart.minute,
    0,
    0
  );
  // If chart clock is early post-midnight (00:00..05:59) and start is afternoon/evening, anchor session to the ongoing night.
  if (anchor.getHours() < 6 && parsedStart.hour >= 12) {
    startDate.setDate(startDate.getDate() - 1);
  }

  const startMins = parsedStart.hour * 60 + parsedStart.minute;
  const endMins = parsedEnd.hour * 60 + parsedEnd.minute;
  const isSingleInstant = startMins === endMins;
  const spansNextDay = !isSingleInstant && endMins < startMins;

  const endDate = new Date(startDate.getTime());
  if (spansNextDay) {
    endDate.setDate(endDate.getDate() + 1);
  }
  endDate.setHours(parsedEnd.hour, parsedEnd.minute, 0, 0);

  const startMs = startDate.getTime();
  const endMs = endDate.getTime();
  const durationMinutes = Math.max(0, Math.round((endMs - startMs) / 60000));

  return {
    startMs,
    endMs,
    isSingleInstant,
    durationMinutes,
    spansNextDay,
    startLabel: formatTimeHHMM(startMs),
    endLabel: formatTimeHHMM(endMs),
  };
}

export interface TargetWindowEvaluation {
  startAltDeg: number;
  startAzDeg: number;
  endAltDeg: number;
  endAzDeg: number;
  peakAltDeg: number;
  peakAzDeg: number;
  peakTimeMs: number;
  minAltDeg: number;
  visibleStartMs: number | null;
  visibleEndMs: number | null;
  observableMinutes: number;
  above25Minutes: number;
  canObserve: boolean;
  isOptimal25: boolean;
}

export function evaluateTargetObservingWindow(
  raDeg: number,
  decDeg: number,
  startMs: number,
  endMs: number,
  latDeg: number,
  lonDeg: number,
  coordsAtTimeFn?: (tMs: number) => { ra: number; dec: number } | null
): TargetWindowEvaluation {
  const spanMs = Math.max(0, endMs - startMs);
  if (spanMs < 60000) {
    const coords = coordsAtTimeFn?.(startMs);
    const r = coords ? coords.ra : raDeg;
    const d = coords ? coords.dec : decDeg;
    const hz = equatorialToHorizontal(r, d, getLSTDeg(startMs, lonDeg), latDeg);
    return {
      startAltDeg: hz.altDeg,
      startAzDeg: hz.azDeg,
      endAltDeg: hz.altDeg,
      endAzDeg: hz.azDeg,
      peakAltDeg: hz.altDeg,
      peakAzDeg: hz.azDeg,
      peakTimeMs: startMs,
      minAltDeg: hz.altDeg,
      visibleStartMs: hz.altDeg >= 0 ? startMs : null,
      visibleEndMs: hz.altDeg >= 0 ? startMs : null,
      observableMinutes: hz.altDeg >= 0 ? 1 : 0,
      above25Minutes: hz.altDeg >= 25 ? 1 : 0,
      canObserve: hz.altDeg >= 0,
      isOptimal25: hz.altDeg >= 25,
    };
  }

  const targetStepMs = 10 * 60000;
  const steps = Math.max(2, Math.min(120, Math.ceil(spanMs / targetStepMs)));
  const dtMs = spanMs / steps;
  const dtMinutes = dtMs / 60000;

  let startAltDeg = -90;
  let startAzDeg = 0;
  let endAltDeg = -90;
  let endAzDeg = 0;
  let peakAltDeg = -91;
  let peakAzDeg = 0;
  let peakTimeMs = startMs;
  let minAltDeg = 91;
  let visibleStartMs: number | null = null;
  let visibleEndMs: number | null = null;
  let observableSteps = 0;
  let above25Steps = 0;

  for (let i = 0; i <= steps; i++) {
    const tMs = i === steps ? endMs : startMs + i * dtMs;
    const coords = coordsAtTimeFn?.(tMs);
    const r = coords ? coords.ra : raDeg;
    const d = coords ? coords.dec : decDeg;
    const hz = equatorialToHorizontal(r, d, getLSTDeg(tMs, lonDeg), latDeg);

    if (i === 0) {
      startAltDeg = hz.altDeg;
      startAzDeg = hz.azDeg;
    }
    if (i === steps) {
      endAltDeg = hz.altDeg;
      endAzDeg = hz.azDeg;
    }
    if (hz.altDeg > peakAltDeg) {
      peakAltDeg = hz.altDeg;
      peakAzDeg = hz.azDeg;
      peakTimeMs = tMs;
    }
    if (hz.altDeg < minAltDeg) {
      minAltDeg = hz.altDeg;
    }
    if (hz.altDeg >= 0) {
      if (visibleStartMs === null) visibleStartMs = tMs;
      visibleEndMs = tMs;
      const weight = i === 0 || i === steps ? 0.5 : 1.0;
      observableSteps += weight;
    }
    if (hz.altDeg >= 25) {
      const weight = i === 0 || i === steps ? 0.5 : 1.0;
      above25Steps += weight;
    }
  }

  const observableMinutes = Math.min(
    Math.round(spanMs / 60000),
    Math.round(observableSteps * dtMinutes)
  );
  const above25Minutes = Math.min(
    Math.round(spanMs / 60000),
    Math.round(above25Steps * dtMinutes)
  );

  return {
    startAltDeg,
    startAzDeg,
    endAltDeg,
    endAzDeg,
    peakAltDeg,
    peakAzDeg,
    peakTimeMs,
    minAltDeg,
    visibleStartMs,
    visibleEndMs,
    observableMinutes,
    above25Minutes,
    canObserve: peakAltDeg >= 0,
    isOptimal25: peakAltDeg >= 25,
  };
}

