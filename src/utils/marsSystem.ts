/**
 * Mars Physical Ephemeris, Albedo Map Projection, Polar Cap Season & Opposition Engine
 * Pure client-side TypeScript implementation based on Jean Meeus (Astronomical Algorithms Ch. 42)
 * and IAU WGCCRE 2015 Mars Rotational Elements.
 */

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const AU_KM = 149597870.7;
const MARS_EQ_RADIUS_KM = 3396.19;
const LIGHT_TIME_DAYS_PER_AU = 0.0057755183;
export const MARS_ROTATION_PERIOD_HOURS = 24.622962; // 24h 37m 22.66s
export const MARS_ROTATION_PERIOD_LABEL = '24h 37m 23s';
export const MARS_MAX_DIAMETER_ARCSEC = 25.1; // Perihelic opposition reference

export interface MarsLandmark {
  id: string;
  name: string;
  koName: string;
  /** West longitude (0..360° W, classic astronomical convention) */
  lonW: number;
  /** Planetocentric latitude (-90..+90° N) */
  latDeg: number;
  kind: 'dark' | 'bright' | 'volcano';
  shortDesc: string;
}

export const MARS_LANDMARKS: MarsLandmark[] = [
  {
    id: 'syrtis_major',
    name: 'Syrtis Major',
    koName: '대시르티스',
    lonW: 290,
    latDeg: 10,
    kind: 'dark',
    shortDesc: '가장 어둡고 뚜렷한 삼각형 현무암 지대 · 자전 확인 1순위',
  },
  {
    id: 'acidalium',
    name: 'Mare Acidalium',
    koName: '아키달리아 평원',
    lonW: 30,
    latDeg: 45,
    kind: 'dark',
    shortDesc: '북반구의 넓고 어두운 대표 평원 지대',
  },
  {
    id: 'meridiani',
    name: 'Sinus Meridiani',
    koName: '메리디아니 만',
    lonW: 0,
    latDeg: -5,
    kind: 'dark',
    shortDesc: '화성 본초자오선(0°) 기준이 되는 두 갈래 어두운 만',
  },
  {
    id: 'solis_lacus',
    name: 'Solis Lacus',
    koName: '솔리스 라쿠스',
    lonW: 90,
    latDeg: -27,
    kind: 'dark',
    shortDesc: '밝은 원형 지대 속 검은 반점 — 화성의 눈(Eye of Mars)',
  },
  {
    id: 'hellas',
    name: 'Hellas Planitia',
    koName: '헬라스 분지',
    lonW: 290,
    latDeg: -42,
    kind: 'bright',
    shortDesc: '대시르티스 남쪽의 거대 밝은 분지 · 서리/먼지 시 극관처럼 백색 반짝임',
  },
  {
    id: 'olympus_tharsis',
    name: 'Olympus / Tharsis',
    koName: '올림푸스 · 타르시스',
    lonW: 124,
    latDeg: 14,
    kind: 'volcano',
    shortDesc: '오후 시간대 산 정상 위 흰 산악 구름(Orographic clouds) 관측 가능',
  },
];

export interface MarsAlbedoRegion {
  id: string;
  tone: 'dark' | 'mid-dark' | 'bright' | 'cloud';
  /** Polygon vertices in [lonW_deg, lat_deg] */
  points: [number, number][];
}

/**
 * Telescopic Mars albedo map polygons in West-longitude / planetocentric-latitude coordinates.
 * Designed to match visual & planetary-imaging landmarks across all 360° of rotation.
 */
export const MARS_ALBEDO_REGIONS: MarsAlbedoRegion[] = [
  // Syrtis Major (iconic dark triangular wedge)
  {
    id: 'syrtis',
    tone: 'dark',
    points: [
      [298, 22],
      [286, 16],
      [280, 4],
      [284, -7],
      [297, -10],
      [304, 2],
      [301, 14],
    ],
  },
  // Sinus Sabaeus & Sinus Meridiani (equatorial dark belt 310°..12° W)
  {
    id: 'sabaeus_meridiani',
    tone: 'dark',
    points: [
      [304, -6],
      [325, -4],
      [345, -5],
      [356, 2],
      [6, 1],
      [11, -8],
      [355, -13],
      [330, -14],
      [306, -15],
    ],
  },
  // Mare Acidalium & Niliacus Lacus (large dark northern feature ~15°..55° W)
  {
    id: 'acidalium',
    tone: 'dark',
    points: [
      [18, 56],
      [42, 58],
      [56, 46],
      [50, 32],
      [36, 26],
      [20, 31],
      [14, 43],
    ],
  },
  // Margaritifer Sinus, Aurorae Sinus & Mare Erythraeum (15°..65° W, south)
  {
    id: 'erythraeum',
    tone: 'mid-dark',
    points: [
      [14, -10],
      [28, -5],
      [48, -10],
      [64, -16],
      [68, -28],
      [52, -36],
      [24, -36],
      [10, -24],
    ],
  },
  // Solis Lacus ("Eye of Mars", dark core inside Thaumasia)
  {
    id: 'solis_lacus',
    tone: 'dark',
    points: [
      [81, -22],
      [96, -22],
      [101, -28],
      [94, -33],
      [82, -31],
      [78, -26],
    ],
  },
  // Mare Sirenum (130°..195° W, southern dark band)
  {
    id: 'sirenum',
    tone: 'dark',
    points: [
      [128, -24],
      [152, -21],
      [176, -24],
      [196, -22],
      [194, -35],
      [168, -38],
      [140, -37],
      [126, -32],
    ],
  },
  // Mare Cimmerium & Mare Tyrrhenum (200°..282° W, southern dark diagonal belt)
  {
    id: 'cimmerium_tyrrhenum',
    tone: 'dark',
    points: [
      [200, -18],
      [224, -15],
      [252, -14],
      [280, -12],
      [282, -26],
      [256, -31],
      [226, -33],
      [199, -31],
    ],
  },
  // Utopia / Casius (northern dark shading near 255°..295° W)
  {
    id: 'utopia',
    tone: 'mid-dark',
    points: [
      [254, 48],
      [278, 52],
      [298, 46],
      [294, 34],
      [272, 33],
      [252, 38],
    ],
  },
  // Boreosyrtis / Acidalia extension (northern dusky collar)
  {
    id: 'mare_boreum_west',
    tone: 'mid-dark',
    points: [
      [140, 56],
      [175, 58],
      [215, 55],
      [210, 44],
      [170, 46],
      [138, 46],
    ],
  },
  // Hellas Planitia (huge bright basin directly south of Syrtis Major)
  {
    id: 'hellas_basin',
    tone: 'bright',
    points: [
      [278, -31],
      [294, -29],
      [309, -36],
      [308, -48],
      [292, -53],
      [275, -48],
      [272, -38],
    ],
  },
  // Argyre Planitia (bright circular basin)
  {
    id: 'argyre_basin',
    tone: 'bright',
    points: [
      [34, -43],
      [48, -43],
      [54, -50],
      [46, -56],
      [32, -55],
      [28, -48],
    ],
  },
  // Olympus Mons / Tharsis Orographic Cloud highlight
  {
    id: 'tharsis_clouds',
    tone: 'cloud',
    points: [
      [112, 22],
      [134, 24],
      [140, 14],
      [126, 2],
      [106, -4],
      [102, 8],
    ],
  },
];

type Vec3 = [number, number, number];

function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function solveKepler(mRad: number, e: number): number {
  let E = mRad + e * Math.sin(mRad) * (1 + e * Math.cos(mRad));
  for (let i = 0; i < 8; i++) {
    const dE = (E - e * Math.sin(E) - mRad) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-8) break;
  }
  return E;
}

function toJde(timestampMs: number): number {
  return timestampMs / 86400000 + 2440587.5;
}

function eclipticToEquatorial(eclip: Vec3): Vec3 {
  const eps = 23.4392911 * DEG2RAD;
  const c = Math.cos(eps);
  const s = Math.sin(eps);
  return [eclip[0], eclip[1] * c - eclip[2] * s, eclip[1] * s + eclip[2] * c];
}

function computeEarthHelioEclip(jde: number): Vec3 {
  const d = jde - 2451543.5;
  const w = (282.9404 + 4.70935e-5 * d) * DEG2RAD;
  const e = 0.016709 - 1.151e-9 * d;
  const M = norm360(356.047 + 0.9856002585 * d) * DEG2RAD;
  const E = solveKepler(M, e);
  const xv = Math.cos(E) - e;
  const yv = Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(yv, xv);
  const r = Math.hypot(xv, yv);
  const lon = v + w;
  return [r * Math.cos(lon), r * Math.sin(lon), 0];
}

function computeMarsHelioEclip(jde: number): Vec3 {
  const d = jde - 2451543.5;
  const N = (49.5574 + 2.11081e-5 * d) * DEG2RAD;
  const i = (1.8497 - 1.78e-8 * d) * DEG2RAD;
  const w = (286.5016 + 2.92961e-5 * d) * DEG2RAD;
  const a = 1.523688;
  const e = 0.093405 + 2.516e-9 * d;
  const M = norm360(18.6021 + 0.5240207766 * d) * DEG2RAD;
  const E = solveKepler(M, e);
  const xv = a * (Math.cos(E) - e);
  const yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(yv, xv);
  const r = Math.hypot(xv, yv);
  const u = v + w;
  const cosN = Math.cos(N);
  const sinN = Math.sin(N);
  const cosU = Math.cos(u);
  const sinU = Math.sin(u);
  const cosI = Math.cos(i);
  const sinI = Math.sin(i);
  return [
    r * (cosN * cosU - sinN * sinU * cosI),
    r * (sinN * cosU + cosN * sinU * cosI),
    r * (sinU * sinI),
  ];
}

export interface MarsProjectedLandmark {
  landmark: MarsLandmark;
  /** Normalized disc X (-1..+1; -1 = Celestial East, +1 = Celestial West in upright view) */
  x: number;
  /** Normalized disc Y (-1..+1; +1 = Celestial North, -1 = Celestial South in upright view) */
  y: number;
  /** Depth toward Earth (> 0 visible on front hemisphere) */
  z: number;
  visible: boolean;
  /** Signed longitude offset from Central Meridian (-180..+180°; 0° = on CM) */
  offsetFromCmDeg: number;
  /** True when close to Central Meridian (|offset| <= 12°) */
  isTransitingCm: boolean;
}

export interface MarsOppositionInfo {
  timestampMs: number;
  daysFromNow: number;
  minDistanceAu: number;
  peakDiameterArcsec: number;
  isPerihelic: boolean;
}

export interface MarsLandmarkTransitEvent {
  id: string;
  landmarkId: string;
  name: string;
  koName: string;
  timestampMs: number;
  kind: MarsLandmark['kind'];
}

export interface MarsSystemSnapshot {
  timestampMs: number;
  /** Apparent equatorial diameter in arcseconds (3.5" .. 25.1") */
  apparentDiameterArcsec: number;
  /** True when apparent diameter >= 10" (recommended observing threshold) */
  isObservingRecommended: boolean;
  /** Geocentric distance in AU */
  distanceAu: number;
  /** Heliocentric distance in AU */
  heliocentricAu: number;
  /** Illuminated fraction (0..1) */
  phaseFraction: number;
  /** Phase angle (Sun-Mars-Earth) in degrees (0° = full at opposition, max ~47°) */
  phaseAngleDeg: number;
  /**
   * Illuminated limb X sign in upright celestial frame:
   * -1 = Celestial East (left) limb bright (before opposition),
   * +1 = Celestial West (right) limb bright (after opposition).
   */
  brightLimbSignX: 1 | -1;
  /** Apparent visual magnitude */
  magnitude: number;
  /** Solar elongation in degrees (180° = opposition, 0° = conjunction) */
  elongationDeg: number;
  /** Central Meridian West Longitude (0..360° W) */
  cmWestDeg: number;
  /** Sub-Earth planetocentric latitude De (-26..+26°; + = North pole tilted toward Earth) */
  subEarthLatDeg: number;
  /** Sub-solar planetocentric latitude Ds */
  subSolarLatDeg: number;
  /** Martian Solar Longitude Ls (0..360°; 0=N Spring, 90=N Summer, 180=N Autumn, 270=N Winter) */
  solarLongitudeLsDeg: number;
  /** Korean season label for Mars Northern Hemisphere */
  marsSeasonKo: string;
  /** Angular radius of North Polar Cap from North Pole (degrees, ~9°..28°) */
  northCapRadiusDeg: number;
  /** Angular radius of South Polar Cap from South Pole (degrees, ~6°..33°) */
  southCapRadiusDeg: number;
  /** Which polar cap is primarily tilted toward Earth */
  dominantPole: 'north' | 'south' | 'equatorial';
  /** Position angle of Mars North Pole (deg E of N) */
  northPolePaDeg: number;
  /** Projected 6 core landmarks */
  landmarks: MarsProjectedLandmark[];
}

function getMarsSeasonLabel(lsDeg: number): string {
  if (lsDeg < 90) return '북반구 봄 · 남반구 가을';
  if (lsDeg < 180) return '북반구 여름 · 남반구 겨울';
  if (lsDeg < 270) return '북반구 가을 · 남반구 봄';
  return '북반구 겨울 · 남반구 여름';
}

/**
 * Project a Mars surface point (lonW, latDeg) onto the normalized camera disc
 * (x in [-1, 1] where -1 = East, +1 = West; y in [-1, 1] where +1 = North; z > 0 front hemisphere).
 */
export function projectMarsSurfacePoint(
  lonW: number,
  latDeg: number,
  cmWestDeg: number,
  subEarthLatDeg: number
): { x: number; y: number; z: number } {
  const dLonRad = (lonW - cmWestDeg) * DEG2RAD;
  const latRad = latDeg * DEG2RAD;
  const deRad = subEarthLatDeg * DEG2RAD;

  const cosLat = Math.cos(latRad);
  const sinLat = Math.sin(latRad);
  const cosDe = Math.cos(deRad);
  const sinDe = Math.sin(deRad);
  const cosDLon = Math.cos(dLonRad);
  const sinDLon = Math.sin(dLonRad);

  // West longitude increases with time -> features with lonW > CM sit on East (left, x < 0)
  // and move from East (-x) toward West (+x) as CM increases!
  const x = -cosLat * sinDLon;
  const y = sinLat * cosDe - cosLat * cosDLon * sinDe;
  const z = sinLat * sinDe + cosLat * cosDLon * cosDe;
  return { x, y, z };
}

/**
 * Compute full Mars physical ephemeris snapshot at a given UTC timestamp.
 */
export function computeMarsSystem(timestampMs: number): MarsSystemSnapshot {
  const jde = toJde(timestampMs);
  const earthEclip = computeEarthHelioEclip(jde);
  const marsEclip0 = computeMarsHelioEclip(jde);

  // Geocentric distance & light-time iteration
  const dx0 = marsEclip0[0] - earthEclip[0];
  const dy0 = marsEclip0[1] - earthEclip[1];
  const dz0 = marsEclip0[2] - earthEclip[2];
  const dist0 = Math.hypot(dx0, dy0, dz0);
  const tauDays = dist0 * LIGHT_TIME_DAYS_PER_AU;
  const jdeLight = jde - tauDays;
  const marsEclip = computeMarsHelioEclip(jdeLight);

  const geoEclip: Vec3 = [
    marsEclip[0] - earthEclip[0],
    marsEclip[1] - earthEclip[1],
    marsEclip[2] - earthEclip[2],
  ];
  const distAu = Math.hypot(geoEclip[0], geoEclip[1], geoEclip[2]);
  const rMarsAu = Math.hypot(marsEclip[0], marsEclip[1], marsEclip[2]);
  const rEarthAu = Math.hypot(earthEclip[0], earthEclip[1], earthEclip[2]);

  const geoEq = eclipticToEquatorial(geoEclip);
  const marsEq = eclipticToEquatorial(marsEclip);
  const earthEq = eclipticToEquatorial(earthEclip);

  // Unit vectors from Mars toward Earth and toward Sun (equatorial J2000)
  const eFromMars = normalize([-geoEq[0], -geoEq[1], -geoEq[2]]);
  const sFromMars = normalize([-marsEq[0], -marsEq[1], -marsEq[2]]);

  // Phase angle & illuminated fraction
  const cosPhase = Math.max(-1, Math.min(1, dot(eFromMars, sFromMars)));
  const phaseAngleDeg = Math.acos(cosPhase) * RAD2DEG;
  const phaseFraction = (1 + cosPhase) * 0.5;

  // Solar elongation (Mars-Earth-Sun angle)
  const sunFromEarth = normalize([-earthEq[0], -earthEq[1], -earthEq[2]]);
  const marsFromEarth = normalize(geoEq);
  const cosElong = Math.max(-1, Math.min(1, dot(sunFromEarth, marsFromEarth)));
  const elongationDeg = Math.acos(cosElong) * RAD2DEG;

  // Apparent equatorial diameter & visual magnitude (Meeus Ch. 41)
  const apparentDiameterArcsec = 2 * ((MARS_EQ_RADIUS_KM / (distAu * AU_KM)) * RAD2DEG * 3600);
  const magnitude = -1.52 + 5 * Math.log10(rMarsAu * distAu) + 0.016 * phaseAngleDeg;

  // IAU 2015 Mars North Pole & Prime Meridian W
  const T = (jdeLight - 2451545.0) / 36525.0;
  const alpha0 = (317.68143 - 0.1061 * T) * DEG2RAD;
  const delta0 = (52.8865 - 0.0609 * T) * DEG2RAD;
  const W = norm360(176.63 + 350.89198226 * (jdeLight - 2451545.0));

  const poleVec: Vec3 = [
    Math.cos(delta0) * Math.cos(alpha0),
    Math.cos(delta0) * Math.sin(alpha0),
    Math.sin(delta0),
  ];

  // Sub-Earth and Sub-Solar latitudes (planetocentric)
  const subEarthLatDeg = Math.asin(Math.max(-1, Math.min(1, dot(poleVec, eFromMars)))) * RAD2DEG;
  const subSolarLatDeg = Math.asin(Math.max(-1, Math.min(1, dot(poleVec, sFromMars)))) * RAD2DEG;

  // Ascending node Q of Mars equator on ICRF equator
  const qNode: Vec3 = [-Math.sin(alpha0), Math.cos(alpha0), 0];
  const pCrossQ = cross(poleVec, qNode);
  const lambdaEarthFromQ = Math.atan2(dot(eFromMars, pCrossQ), dot(eFromMars, qNode)) * RAD2DEG;
  const cmWestDeg = norm360(W - lambdaEarthFromQ);

  // Mars orbital plane normal (ecliptic -> equatorial) to compute Mars Solar Longitude Ls
  const marsVelEclip = computeMarsHelioEclip(jdeLight + 0.5);
  const orbNormEclip = normalize(cross(marsEclip, marsVelEclip));
  const orbNormEq = normalize(eclipticToEquatorial(orbNormEclip));
  // Vernal equinox vector of Mars (Sun crosses Mars equator northward -> direction from Mars to Sun = -rMars)
  const marsVernalEq = normalize(cross(orbNormEq, poleVec));
  const marsSolsticeAxis = cross(orbNormEq, marsVernalEq);
  const solarLongitudeLsDeg = norm360(
    Math.atan2(dot(sFromMars, marsSolsticeAxis), dot(sFromMars, marsVernalEq)) * RAD2DEG
  );

  // Seasonal polar cap angular radii (degrees from pole)
  // NPC peaks around Ls = 270° (~28°), reaches minimum around Ls = 105° (~9°)
  const northCapRadiusDeg = 18.5 + 9.5 * Math.cos((solarLongitudeLsDeg - 280) * DEG2RAD);
  // SPC peaks around Ls = 90° (~33°), shrinks dramatically around Ls = 285° (~6°)
  const southCapRadiusDeg = 19.5 + 13.5 * Math.cos((solarLongitudeLsDeg - 100) * DEG2RAD);

  const dominantPole: MarsSystemSnapshot['dominantPole'] =
    subEarthLatDeg > 3 ? 'north' : subEarthLatDeg < -3 ? 'south' : 'equatorial';

  // Camera East/North basis vectors on sky at Mars position for bright-limb & PA
  const decM = Math.asin(Math.max(-1, Math.min(1, marsFromEarth[2])));
  const raM = Math.atan2(marsFromEarth[1], marsFromEarth[0]);
  const camEast: Vec3 = [-Math.sin(raM), Math.cos(raM), 0];
  const camNorth: Vec3 = [
    -Math.sin(decM) * Math.cos(raM),
    -Math.sin(decM) * Math.sin(raM),
    Math.cos(decM),
  ];

  // Position angle of Mars North Pole (deg East of Celestial North)
  const northPolePaDeg = norm360(
    Math.atan2(dot(poleVec, camEast), dot(poleVec, camNorth)) * RAD2DEG
  );

  // Determine whether Celestial East (-1) or Celestial West (+1) limb is illuminated by Sun
  const sunEastProj = dot(sFromMars, camEast);
  // In upright view, x < 0 is East, x > 0 is West. If sunEastProj > 0, East (-1) is illuminated!
  const brightLimbSignX: 1 | -1 = sunEastProj >= 0 ? -1 : 1;

  // Project the 6 core landmarks
  const landmarks: MarsProjectedLandmark[] = MARS_LANDMARKS.map((lm) => {
    const p = projectMarsSurfacePoint(lm.lonW, lm.latDeg, cmWestDeg, subEarthLatDeg);
    let diff = norm360(lm.lonW - cmWestDeg);
    if (diff > 180) diff -= 360;
    return {
      landmark: lm,
      x: p.x,
      y: p.y,
      z: p.z,
      visible: p.z > 0.08,
      offsetFromCmDeg: diff,
      isTransitingCm: p.z > 0.1 && Math.abs(diff) <= 12,
    };
  });

  // Unused rEarthAu guard (kept for clarity)
  void rEarthAu;

  return {
    timestampMs,
    apparentDiameterArcsec,
    isObservingRecommended: apparentDiameterArcsec >= 10.0,
    distanceAu: distAu,
    heliocentricAu: rMarsAu,
    phaseFraction,
    phaseAngleDeg,
    brightLimbSignX,
    magnitude,
    elongationDeg,
    cmWestDeg,
    subEarthLatDeg,
    subSolarLatDeg,
    solarLongitudeLsDeg,
    marsSeasonKo: getMarsSeasonLabel(solarLongitudeLsDeg),
    northCapRadiusDeg,
    southCapRadiusDeg,
    dominantPole,
    northPolePaDeg,
    landmarks,
  };
}

/**
 * Find the next Mars opposition (closest Earth approach / peak apparent diameter)
 * starting from `fromMs`.
 */
export function findNextMarsOpposition(fromMs: number): MarsOppositionInfo {
  const DAY_MS = 86400000;
  const distAt = (ms: number): number => {
    const jde = toJde(ms);
    const e = computeEarthHelioEclip(jde);
    const m = computeMarsHelioEclip(jde);
    return Math.hypot(m[0] - e[0], m[1] - e[1], m[2] - e[2]);
  };

  // Scan forward up to 840 days (synodic period is ~779.9 days)
  let bestMs = fromMs;
  let bestDist = Infinity;
  let prevDist = distAt(fromMs - 4 * DAY_MS);
  let curDist = distAt(fromMs);

  for (let day = 4; day <= 840; day += 4) {
    const tMs = fromMs + day * DAY_MS;
    const nextDist = distAt(tMs);
    if (curDist <= prevDist && curDist <= nextDist && curDist < 0.85) {
      bestMs = fromMs + (day - 4) * DAY_MS;
      bestDist = curDist;
      break;
    }
    prevDist = curDist;
    curDist = nextDist;
  }

  // Fallback global minimum if we started right inside opposition trough
  if (!Number.isFinite(bestDist)) {
    for (let day = 0; day <= 840; day += 4) {
      const tMs = fromMs + day * DAY_MS;
      const d = distAt(tMs);
      if (d < bestDist) {
        bestDist = d;
        bestMs = tMs;
      }
    }
  }

  // Golden-section / ternary refinement to ~10 minute precision
  let lo = bestMs - 6 * DAY_MS;
  let hi = bestMs + 6 * DAY_MS;
  for (let iter = 0; iter < 18; iter++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (distAt(m1) < distAt(m2)) {
      hi = m2;
    } else {
      lo = m1;
    }
  }
  const exactMs = Math.round((lo + hi) * 0.5);
  const minDistanceAu = distAt(exactMs);
  const peakDiameterArcsec =
    2 * ((MARS_EQ_RADIUS_KM / (minDistanceAu * AU_KM)) * RAD2DEG * 3600);

  return {
    timestampMs: exactMs,
    daysFromNow: Math.round((exactMs - fromMs) / DAY_MS),
    minDistanceAu,
    peakDiameterArcsec,
    isPerihelic: peakDiameterArcsec >= 20.0,
  };
}

/**
 * Compute Central Meridian transit times for the 6 core Mars landmarks
 * within [windowStartMs, windowStartMs + spanHours].
 */
export function computeMarsLandmarkTransits(
  windowStartMs: number,
  spanHours = 25
): MarsLandmarkTransitEvent[] {
  const startSnap = computeMarsSystem(windowStartMs);
  const degPerHour = 360 / MARS_ROTATION_PERIOD_HOURS; // ~14.6205 deg/hr
  const events: MarsLandmarkTransitEvent[] = [];

  for (const lm of MARS_LANDMARKS) {
    const deltaDeg = norm360(lm.lonW - startSnap.cmWestDeg);
    const hrsToFirst = deltaDeg / degPerHour;
    for (let k = 0; k < 2; k++) {
      const h = hrsToFirst + k * MARS_ROTATION_PERIOD_HOURS;
      if (h >= 0 && h <= spanHours) {
        // Refine once with actual CM calculation to account for phase/light-time drift
        let estMs = windowStartMs + h * 3600000;
        const checkSnap = computeMarsSystem(estMs);
        let errDeg = norm360(lm.lonW - checkSnap.cmWestDeg);
        if (errDeg > 180) errDeg -= 360;
        estMs = Math.round(estMs + (errDeg / degPerHour) * 3600000);
        if (estMs >= windowStartMs && estMs <= windowStartMs + spanHours * 3600000) {
          events.push({
            id: `${lm.id}_${estMs}`,
            landmarkId: lm.id,
            name: lm.name,
            koName: lm.koName,
            timestampMs: estMs,
            kind: lm.kind,
          });
        }
      }
    }
  }

  events.sort((a, b) => a.timestampMs - b.timestampMs);
  return events;
}
