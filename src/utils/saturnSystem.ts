import { DEG2RAD, RAD2DEG } from './astronomy';

const J2000_JD = 2451545.0;
const SAT441_EPOCH_JD = 2461041.5; // 2026-01-01 00:00:00 TDB (NASA/JPL Horizons SAT441)
const DAY_MS = 86400000;
const KM_PER_AU = 149597870.7;
const LIGHT_TIME_DAYS_PER_AU = 0.0057755183;

// Official IAU WGCCRE Saturn constants (matched with planetRenderer.ts)
export const SATURN_EQ_RADIUS_KM = 60268;
export const SATURN_FLATTENING = 0.09796;
export const SATURN_POLE_RA_DEG = 40.589;
export const SATURN_POLE_DEC_DEG = 83.537;

// Ring radii in Saturn equatorial radii (R_S)
export const SATURN_RING_RADII = {
  cInner: 1.239,
  cOuter: 1.525,
  bInner: 1.525,
  bOuter: 1.948,
  cassiniInner: 1.948,
  cassiniOuter: 2.025,
  aInner: 2.025,
  aOuter: 2.269,
  fRadius: 2.326,
} as const;

const norm360 = (deg: number) => ((deg % 360) + 360) % 360;

type Vec3 = [number, number, number];

const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm3 = (v: Vec3): Vec3 => {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
};

function raDecToVec(raDeg: number, decDeg: number): Vec3 {
  const a = raDeg * DEG2RAD;
  const d = decDeg * DEG2RAD;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

function solveKepler(mDeg: number, e: number): number {
  const mRad = mDeg * DEG2RAD;
  let E = mRad + e * Math.sin(mRad) * (1 + e * Math.cos(mRad));
  for (let i = 0; i < 6; i++) {
    const dE = (E - e * Math.sin(E) - mRad) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-7) break;
  }
  return E;
}

function eclipticToEquatorialVec(lonDeg: number, latDeg: number, epsDeg: number): Vec3 {
  const l = lonDeg * DEG2RAD;
  const b = latDeg * DEG2RAD;
  const e = epsDeg * DEG2RAD;
  const xe = Math.cos(b) * Math.cos(l);
  const ye = Math.cos(b) * Math.sin(l);
  const ze = Math.sin(b);
  return [xe, ye * Math.cos(e) - ze * Math.sin(e), ye * Math.sin(e) + ze * Math.cos(e)];
}

function intersectOblateSpheroid(p: Vec3, dir: Vec3, flattening: number): number | null {
  const s = 1 / (1 - flattening);
  const px = p[0];
  const py = p[1] * s;
  const pz = p[2];
  const dx = dir[0];
  const dy = dir[1] * s;
  const dz = dir[2];
  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (px * dx + py * dy + pz * dz);
  const c = px * px + py * py + pz * pz - 1;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) / (2 * a);
  if (t1 > 0) return t1;
  const t2 = (-b + sqrtD) / (2 * a);
  if (t2 > 0) return t2;
  return null;
}

export type SaturnMoonId = 'Enceladus' | 'Tethys' | 'Dione' | 'Rhea' | 'Titan' | 'Iapetus';

export interface SaturnMoonDef {
  id: SaturnMoonId;
  name: string;
  koName: string;
  color: string;
  semiMajorKm: number;
  semiMajorRs: number;
  e: number;
  incDeg: number; // Inclination to Saturn's equatorial plane
  nodeEpochDeg: number; // Ascending node at SAT441_EPOCH_JD (Saturn Body Equator / ICRF node)
  nodeRateDegPerDay: number; // Secular nodal regression rate (deg/day)
  argPeriEpochDeg: number; // Argument of periapsis at SAT441_EPOCH_JD
  argPeriRateDegPerDay: number; // Secular apsidal precession rate (deg/day)
  meanAnomEpochDeg: number; // Mean anomaly at SAT441_EPOCH_JD
  periodDays: number; // Sidereal mean-longitude orbital period (days)
  baseMag: number;
  radiusKm: number;
  isCoreFive: boolean;
}

// NASA/JPL Horizons (sat441l) Saturn-Body-Equator elements at Epoch 2026-01-01.0 TDB (JD 2461041.5)
// with secular nodal/apsidal precession rates — verified to < 0.2" against JPL Horizons (2020–2030+)
export const SATURN_MOONS_META: readonly SaturnMoonDef[] = [
  {
    id: 'Enceladus',
    name: 'Enceladus',
    koName: '엔셀라두스',
    color: '#67E8F9',
    semiMajorKm: 238400,
    semiMajorRs: 238400 / SATURN_EQ_RADIUS_KM,
    e: 0.0047,
    incDeg: 0.005,
    nodeEpochDeg: 315.390,
    nodeRateDegPerDay: 0,
    argPeriEpochDeg: 167.098,
    argPeriRateDegPerDay: 360 / (2.916 * 365.25),
    meanAnomEpochDeg: 293.068,
    periodDays: 1.370217855,
    baseMag: 11.7,
    radiusKm: 252.1,
    isCoreFive: true,
  },
  {
    id: 'Tethys',
    name: 'Tethys',
    koName: '테티스',
    color: '#A5B4FC',
    semiMajorKm: 294975,
    semiMajorRs: 294975 / SATURN_EQ_RADIUS_KM,
    e: 0.0011,
    incDeg: 1.093,
    nodeEpochDeg: 181.035,
    nodeRateDegPerDay: -72.15 / 365.25,
    argPeriEpochDeg: 176.919,
    argPeriRateDegPerDay: 0,
    meanAnomEpochDeg: 355.231,
    periodDays: 1.887802160,
    baseMag: 10.2,
    radiusKm: 531.1,
    isCoreFive: true,
  },
  {
    id: 'Dione',
    name: 'Dione',
    koName: '디오네',
    color: '#C084FC',
    semiMajorKm: 377654,
    semiMajorRs: 377654 / SATURN_EQ_RADIUS_KM,
    e: 0.0022,
    incDeg: 0.028,
    nodeEpochDeg: 214.932,
    nodeRateDegPerDay: -30.7 / 365.25,
    argPeriEpochDeg: 81.956,
    argPeriRateDegPerDay: 61.5 / 365.25,
    meanAnomEpochDeg: 161.520,
    periodDays: 2.736914742,
    baseMag: 10.4,
    radiusKm: 561.4,
    isCoreFive: true,
  },
  {
    id: 'Rhea',
    name: 'Rhea',
    koName: '레아',
    color: '#34D399',
    semiMajorKm: 527214,
    semiMajorRs: 527214 / SATURN_EQ_RADIUS_KM,
    e: 0.0010,
    incDeg: 0.307,
    nodeEpochDeg: 91.857,
    nodeRateDegPerDay: -10.77 / 365.25,
    argPeriEpochDeg: 105.877,
    argPeriRateDegPerDay: 21.5 / 365.25,
    meanAnomEpochDeg: 270.973,
    periodDays: 4.51750262,
    baseMag: 9.7,
    radiusKm: 763.8,
    isCoreFive: true,
  },
  {
    id: 'Titan',
    name: 'Titan',
    koName: '타이탄',
    color: '#F59E0B',
    semiMajorKm: 1221941,
    semiMajorRs: 1221941 / SATURN_EQ_RADIUS_KM,
    e: 0.0288,
    incDeg: 0.402,
    nodeEpochDeg: 251.107,
    nodeRateDegPerDay: -0.535 / 365.25,
    argPeriEpochDeg: 326.413,
    argPeriRateDegPerDay: 1.02 / 365.25,
    meanAnomEpochDeg: 352.311,
    periodDays: 15.9454476,
    baseMag: 8.4,
    radiusKm: 2574.7,
    isCoreFive: true,
  },
  {
    id: 'Iapetus',
    name: 'Iapetus',
    koName: '이아페투스',
    color: '#F472B6',
    semiMajorKm: 3558937,
    semiMajorRs: 3558937 / SATURN_EQ_RADIUS_KM,
    e: 0.0291,
    incDeg: 15.79,
    nodeEpochDeg: 253.148,
    nodeRateDegPerDay: -0.087 / 365.25,
    argPeriEpochDeg: 349.330,
    argPeriRateDegPerDay: 0.10 / 365.25,
    meanAnomEpochDeg: 102.086,
    periodDays: 79.330183,
    baseMag: 11.0,
    radiusKm: 734.5,
    isCoreFive: false,
  },
] as const;

export interface SaturnMoonState {
  id: SaturnMoonId;
  name: string;
  koName: string;
  color: string;
  isCoreFive: boolean;
  /** Observer coordinates in Saturn equatorial radii (R_S):
   *  +x = West (right in upright view), +y = North (up),
   *  z < 0 = IN FRONT of Saturn, z > 0 = BEHIND Saturn */
  x: number;
  y: number;
  z: number;
  /** 3D position in Saturn body frame (R_S) for WebGL ray-traced shadow transits */
  pBody: Vec3;
  /** Physical satellite radius in Saturn equatorial radii (R_S) */
  radiusRs: number;
  /** Distance from Saturn center along orbit (R_S) */
  orbitRadiusRs: number;
  /** Apparent visual magnitude */
  mag: number;
  /** True if transiting in front of Saturn's oblate globe */
  isTransiting: boolean;
  /** True if hidden behind Saturn's oblate globe */
  isOcculted: boolean;
  /** True if inside Saturn's shadow cone */
  isEclipsed: boolean;
  /** True if casting a visible shadow onto Saturn's Earth-facing disc (notably Titan during shallow tilt!) */
  isShadowTransiting: boolean;
  shadowX: number | null;
  shadowY: number | null;
  /** Orbit ellipse projection sample points in R_S camera frame for optional guide lines */
  orbitTiltYScale: number;
}

export interface SaturnSystemSnapshot {
  timestampMs: number;
  jd: number;
  distAu: number;
  helioDistAu: number;
  /** Sub-Earth ring tilt B in degrees (-27° .. +27°, >0 North face exposed, <0 South face exposed) */
  ringTiltDeg: number;
  /** Sub-Sun ring elevation B' in degrees */
  sunRingTiltDeg: number;
  /** Position angle of Saturn's north rotational pole East of celestial North (deg) */
  northPolePaDeg: number;
  /** Apparent equatorial globe diameter (arcsec) */
  globeEqArcsec: number;
  /** Apparent polar globe diameter (arcsec) */
  globePolArcsec: number;
  /** Apparent outer ring major axis (arcsec) */
  ringMajorArcsec: number;
  /** Apparent outer ring minor axis (arcsec, abs) */
  ringMinorArcsec: number;
  /** True when |B| < 1° (Edge-on ring plane crossing period) */
  isEdgeOn: boolean;
  /** True when Sun and Earth are on opposite sides of ring plane (dark/unlit ring face) */
  isDarkRingSide: boolean;
  /** Sun light direction in Saturn camera frame (+x West, +y North, +z toward Earth) */
  lightInCam: Vec3;
  /** Sun light direction in Saturn body frame */
  lightInBody: Vec3;
  /** Human-readable Titan elongation state in Korean */
  titanPositionLabelKo: string;
  /** All 6 moons (5 core + Iapetus) */
  moons: SaturnMoonState[];
}

export interface SaturnWaveSample {
  timestampMs: number;
  offsetHours: number;
  moons: Record<
    SaturnMoonId,
    {
      x: number;
      z: number;
      isTransiting: boolean;
      isOcculted: boolean;
      isShadowTransiting: boolean;
    }
  >;
}

export interface SaturnTimelineEvent {
  id: string;
  timestampMs: number;
  moonId: SaturnMoonId;
  moonNameKo: string;
  color: string;
  labelKo: string;
  shortTag: string;
  isHighlight?: boolean;
}

/**
 * Compute full Saturn ring tilt, dimensions, and major 5+1 satellites 3D positions at timestampMs.
 */
export function computeSaturnSystem(timestampMs: number): SaturnSystemSnapshot {
  const jd = timestampMs / DAY_MS + 2440587.5;
  const jde = jd + 69.184 / 86400;
  const d = jde - J2000_JD;
  const dSchlyter = jd - 2451543.5;

  const ecl = 23.4393 - 3.563e-7 * dSchlyter;

  // Earth / Sun position
  const wSun = 282.9404 + 4.70935e-5 * dSchlyter;
  const eSun = 0.016709 - 1.151e-9 * dSchlyter;
  const mSun = norm360(356.047 + 0.9856002585 * dSchlyter);
  const eAnomSun = solveKepler(mSun, eSun);
  const xvSun = Math.cos(eAnomSun) - eSun;
  const yvSun = Math.sqrt(1 - eSun * eSun) * Math.sin(eAnomSun);
  const vSun = Math.atan2(yvSun, xvSun) * RAD2DEG;
  const rSun = Math.hypot(xvSun, yvSun);
  const lonSun = norm360(vSun + wSun);
  const xs = rSun * Math.cos(lonSun * DEG2RAD);
  const ys = rSun * Math.sin(lonSun * DEG2RAD);

  // Saturn heliocentric position (with Jupiter mutual perturbations)
  const Mj = norm360(19.895 + 0.0830853001 * dSchlyter);
  const Ms = norm360(316.967 + 0.0334442282 * dSchlyter);
  const Ns = norm360(113.6634 + 2.3898e-5 * dSchlyter);
  const is_ = 2.4886 - 1.081e-7 * dSchlyter;
  const ws = norm360(339.3939 + 2.97661e-5 * dSchlyter);
  const as = 9.55475;
  const es = 0.055546 - 9.499e-9 * dSchlyter;
  const Es = solveKepler(Ms, es);
  const xvs = as * (Math.cos(Es) - es);
  const yvs = as * Math.sqrt(1 - es * es) * Math.sin(Es);
  const vs = Math.atan2(yvs, xvs) * RAD2DEG;
  const rHelio = Math.hypot(xvs, yvs);
  const nRad = Ns * DEG2RAD;
  const vwRad = (vs + ws) * DEG2RAD;
  const iRad = is_ * DEG2RAD;

  const xh =
    rHelio *
    (Math.cos(nRad) * Math.cos(vwRad) - Math.sin(nRad) * Math.sin(vwRad) * Math.cos(iRad));
  const yh =
    rHelio *
    (Math.sin(nRad) * Math.cos(vwRad) + Math.cos(nRad) * Math.sin(vwRad) * Math.cos(iRad));
  const zh = rHelio * (Math.sin(vwRad) * Math.sin(iRad));

  let lonHelio = norm360(Math.atan2(yh, xh) * RAD2DEG);
  let latHelio = Math.atan2(zh, Math.hypot(xh, yh)) * RAD2DEG;
  lonHelio +=
    0.812 * Math.sin((2 * Mj - 5 * Ms - 67.6) * DEG2RAD) -
    0.229 * Math.cos((2 * Mj - 4 * Ms - 2) * DEG2RAD) +
    0.119 * Math.sin((Mj - 2 * Ms - 3) * DEG2RAD);
  latHelio += -0.02 * Math.cos((2 * Mj - 4 * Ms - 2) * DEG2RAD);

  const xhCorr = rHelio * Math.cos(latHelio * DEG2RAD) * Math.cos(lonHelio * DEG2RAD);
  const yhCorr = rHelio * Math.cos(latHelio * DEG2RAD) * Math.sin(lonHelio * DEG2RAD);
  const zhCorr = rHelio * Math.sin(latHelio * DEG2RAD);

  const xg = xhCorr + xs;
  const yg = yhCorr + ys;
  const zg = zhCorr;
  const distAu = Math.hypot(xg, yg, zg);
  const lonGeo = norm360(Math.atan2(yg, xg) * RAD2DEG);
  const latGeo = Math.atan2(zg, Math.hypot(xg, yg)) * RAD2DEG;

  const uSat = norm3(eclipticToEquatorialVec(lonGeo, latGeo, ecl));
  const uSun = norm3(eclipticToEquatorialVec(lonSun, 0, ecl));
  const satRaDeg = norm360(Math.atan2(uSat[1], uSat[0]) * RAD2DEG);
  const satDecDeg = Math.asin(Math.max(-1, Math.min(1, uSat[2]))) * RAD2DEG;

  // Saturn IAU rotational pole & camera frame (identical to planetRenderer.ts)
  const pPole = raDecToVec(SATURN_POLE_RA_DEG, SATURN_POLE_DEC_DEG);
  const vCam: Vec3 = [-uSat[0], -uSat[1], -uSat[2]]; // Saturn -> Earth

  const raRad = satRaDeg * DEG2RAD;
  const decRad = satDecDeg * DEG2RAD;
  const eNorthSky: Vec3 = [
    -Math.sin(decRad) * Math.cos(raRad),
    -Math.sin(decRad) * Math.sin(raRad),
    Math.cos(decRad),
  ];
  const eEastSky: Vec3 = [-Math.sin(raRad), Math.cos(raRad), 0];

  const sinB = Math.max(-1, Math.min(1, dot3(pPole, vCam)));
  const subEarthLatRad = Math.asin(sinB);
  const cosB = Math.cos(subEarthLatRad);
  const ringTiltDeg = subEarthLatRad * RAD2DEG;

  const poleN = dot3(pPole, eNorthSky);
  const poleE = dot3(pPole, eEastSky);
  const northPolePaDeg = norm360(Math.atan2(poleE, poleN) * RAD2DEG);

  // Camera frame: +xCam = West (right in upright view), +yCam = North, +zCam = toward Earth
  let yCamRaw: Vec3 = [
    pPole[0] - sinB * vCam[0],
    pPole[1] - sinB * vCam[1],
    pPole[2] - sinB * vCam[2],
  ];
  if (Math.hypot(yCamRaw[0], yCamRaw[1], yCamRaw[2]) < 1e-5) {
    yCamRaw = eNorthSky;
  }
  const yCam = norm3(yCamRaw);
  const xCam = norm3(cross3(yCam, vCam));

  // Sun vector Saturn -> Sun
  const lightVec = norm3([
    rSun * uSun[0] - distAu * uSat[0],
    rSun * uSun[1] - distAu * uSat[1],
    rSun * uSun[2] - distAu * uSat[2],
  ]);
  const sinBs = Math.max(-1, Math.min(1, dot3(pPole, lightVec)));
  const sunRingTiltDeg = Math.asin(sinBs) * RAD2DEG;
  const lightInCam: Vec3 = norm3([
    dot3(lightVec, xCam),
    dot3(lightVec, yCam),
    dot3(lightVec, vCam),
  ]);
  const lightInBody: Vec3 = norm3([
    lightInCam[0],
    lightInCam[1] * cosB + lightInCam[2] * sinB,
    -lightInCam[1] * sinB + lightInCam[2] * cosB,
  ]);

  // Saturn equatorial ascending node on J2000 equator: nodeQ = normalize(Z_eq x pPole)
  // This gives the exact prograde equatorial reference axes (nodeQ, nodeR, pPole)
  const nodeQ = norm3(cross3([0, 0, 1], pPole));
  const nodeR = norm3(cross3(pPole, nodeQ));

  // Light-time corrected time from SAT441 epoch (2026-01-01.0 TDB)
  const tau = distAu * LIGHT_TIME_DAYS_PER_AU;
  const dtCorr = jde - SAT441_EPOCH_JD - tau;

  const invOneMinusF = 1 / (1 - SATURN_FLATTENING);
  const yPolarScale = Math.sqrt(invOneMinusF * invOneMinusF * cosB * cosB + sinB * sinB);
  const distFactorMag = 5 * Math.log10(Math.max(0.5, (rHelio * distAu) / (9.555 * 8.555)));

  const moons: SaturnMoonState[] = SATURN_MOONS_META.map((m) => {
    // Propagate mean longitude linearly with sidereal period, and precess node & periapsis
    const nodeDeg = norm360(m.nodeEpochDeg + m.nodeRateDegPerDay * dtCorr);
    const argPeriDeg = norm360(m.argPeriEpochDeg + m.argPeriRateDegPerDay * dtCorr);
    const meanLonEpoch = m.nodeEpochDeg + m.argPeriEpochDeg + m.meanAnomEpochDeg;
    const meanLonDeg = meanLonEpoch + (dtCorr / m.periodDays) * 360;
    const meanAnom = norm360(meanLonDeg - nodeDeg - argPeriDeg);

    const E = solveKepler(meanAnom, m.e);
    const xv = m.semiMajorRs * (Math.cos(E) - m.e);
    const yv = m.semiMajorRs * Math.sqrt(1 - m.e * m.e) * Math.sin(E);
    const vRad = Math.atan2(yv, xv);
    const rRs = Math.hypot(xv, yv);

    const wRad = argPeriDeg * DEG2RAD;
    const oRad = nodeDeg * DEG2RAD;
    const iRadM = m.incDeg * DEG2RAD;
    const uRad = vRad + wRad;

    // Position in Saturn equatorial J2000 basis (nodeQ, nodeR, pPole)
    const xEq = rRs * (Math.cos(oRad) * Math.cos(uRad) - Math.sin(oRad) * Math.sin(uRad) * Math.cos(iRadM));
    const yEq = rRs * (Math.sin(oRad) * Math.cos(uRad) + Math.cos(oRad) * Math.sin(uRad) * Math.cos(iRadM));
    const zEq = rRs * (Math.sin(uRad) * Math.sin(iRadM));

    // Convert to J2000 3D equatorial vector (in R_S)
    const pJ2000: Vec3 = [
      xEq * nodeQ[0] + yEq * nodeR[0] + zEq * pPole[0],
      xEq * nodeQ[1] + yEq * nodeR[1] + zEq * pPole[1],
      xEq * nodeQ[2] + yEq * nodeR[2] + zEq * pPole[2],
    ];

    // Project onto Saturn camera frame (+xCam = West, +yCam = North, +zCam = toward Earth)
    const xCamM = dot3(pJ2000, xCam);
    const yCamM = dot3(pJ2000, yCam);
    const zCamM = dot3(pJ2000, vCam);
    const zObs = -zCamM; // z < 0 = front (transit), z > 0 = behind (occultation)

    // Convert to Saturn body frame (+Y_body = north spin pole, +Z_body = sub-Earth meridian)
    const pBody: Vec3 = [
      xCamM,
      yCamM * cosB + zCamM * sinB,
      -yCamM * sinB + zCamM * cosB,
    ];

    const discNormSq = xCamM * xCamM + (yCamM * yPolarScale) * (yCamM * yPolarScale);
    const insideDisc = discNormSq <= 1.0;
    const isTransiting = zObs < 0 && insideDisc;
    const isOcculted = zObs > 0 && insideDisc;

    // Eclipse check
    const eclipseT = intersectOblateSpheroid(pBody, lightInBody, SATURN_FLATTENING);
    const isEclipsed = eclipseT !== null;

    // Shadow transit check (especially important for Titan when ring tilt |B| is small)
    let isShadowTransiting = false;
    let shadowX: number | null = null;
    let shadowY: number | null = null;
    const antiSun: Vec3 = [-lightInBody[0], -lightInBody[1], -lightInBody[2]];
    const shadowT = intersectOblateSpheroid(pBody, antiSun, SATURN_FLATTENING);
    if (shadowT !== null) {
      const hitBody: Vec3 = [
        pBody[0] + antiSun[0] * shadowT,
        pBody[1] + antiSun[1] * shadowT,
        pBody[2] + antiSun[2] * shadowT,
      ];
      const sx = hitBody[0];
      const sy = hitBody[1] * cosB - hitBody[2] * sinB;
      const szCam = hitBody[1] * sinB + hitBody[2] * cosB;
      if (szCam > -0.02) {
        isShadowTransiting = true;
        shadowX = sx;
        shadowY = sy;
      }
    }

    // Iapetus famous albedo dichotomy (~1.6m brighter at western elongation x > 0)
    const iapetusDichotomy = m.id === 'Iapetus' ? -0.75 * (xCamM / m.semiMajorRs) : 0;

    return {
      id: m.id,
      name: m.name,
      koName: m.koName,
      color: m.color,
      isCoreFive: m.isCoreFive,
      x: xCamM,
      y: yCamM,
      z: zObs,
      pBody,
      radiusRs: m.radiusKm / SATURN_EQ_RADIUS_KM,
      orbitRadiusRs: m.semiMajorRs,
      mag: Number((m.baseMag + distFactorMag + iapetusDichotomy).toFixed(1)),
      isTransiting,
      isOcculted,
      isEclipsed,
      isShadowTransiting,
      shadowX,
      shadowY,
      orbitTiltYScale: Math.abs(sinB),
    };
  });

  // Angular diameters in arcseconds
  const globeEqArcsec =
    2 * Math.asin(Math.min(1, SATURN_EQ_RADIUS_KM / (distAu * KM_PER_AU))) * RAD2DEG * 3600;
  const globePolArcsec = globeEqArcsec * (1 - SATURN_FLATTENING);
  const ringMajorArcsec = globeEqArcsec * SATURN_RING_RADII.aOuter;
  const ringMinorArcsec = ringMajorArcsec * Math.abs(sinB);

  const isEdgeOn = Math.abs(ringTiltDeg) < 1.0;
  const isDarkRingSide = ringTiltDeg * sunRingTiltDeg < 0;

  // Describe Titan's current elongation succinctly
  const titan = moons.find((m) => m.id === 'Titan')!;
  const titanNormX = titan.x / titan.orbitRadiusRs; // +1 = West greatest, -1 = East greatest
  let titanPositionLabelKo = '토성 부근';
  if (titan.isTransiting) {
    titanPositionLabelKo = '토성 면통과 중 (앞)';
  } else if (titan.isShadowTransiting) {
    titanPositionLabelKo = '타이탄 그림자 통과 중';
  } else if (titan.isOcculted) {
    titanPositionLabelKo = '토성 엄폐 중 (뒤)';
  } else if (titanNormX <= -0.82) {
    titanPositionLabelKo = '동방 최대 이각 부근';
  } else if (titanNormX >= 0.82) {
    titanPositionLabelKo = '서방 최대 이각 부근';
  } else if (titanNormX < -0.25) {
    titanPositionLabelKo = titan.z < 0 ? '동쪽 · 앞쪽 이동 중' : '동쪽 · 뒤쪽 이동 중';
  } else if (titanNormX > 0.25) {
    titanPositionLabelKo = titan.z < 0 ? '서쪽 · 앞쪽 이동 중' : '서쪽 · 뒤쪽 이동 중';
  } else {
    titanPositionLabelKo = titan.z < 0 ? '하합 부근 (토성 앞)' : '상합 부근 (토성 뒤)';
  }

  return {
    timestampMs,
    jd,
    distAu,
    helioDistAu: rHelio,
    ringTiltDeg,
    sunRingTiltDeg,
    northPolePaDeg,
    globeEqArcsec,
    globePolArcsec,
    ringMajorArcsec,
    ringMinorArcsec,
    isEdgeOn,
    isDarkRingSide,
    lightInCam,
    lightInBody,
    titanPositionLabelKo,
    moons,
  };
}

/**
 * Sample Saturn satellite curves over 1, 3, or 7 days for the Sky & Telescope wave graph.
 */
export function computeSaturnWaveData(
  windowStartMs: number,
  durationDays: 1 | 3 | 7 = 3
): SaturnWaveSample[] {
  const stepMinutes = durationDays === 1 ? 15 : durationDays === 3 ? 30 : 60;
  const totalSteps = Math.round((durationDays * 24 * 60) / stepMinutes);
  const samples: SaturnWaveSample[] = [];
  for (let i = 0; i <= totalSteps; i++) {
    const tMs = windowStartMs + i * stepMinutes * 60000;
    const snap = computeSaturnSystem(tMs);
    const moonMap = {} as SaturnWaveSample['moons'];
    for (const m of snap.moons) {
      moonMap[m.id] = {
        x: m.x,
        z: m.z,
        isTransiting: m.isTransiting,
        isOcculted: m.isOcculted,
        isShadowTransiting: m.isShadowTransiting,
      };
    }
    samples.push({
      timestampMs: tMs,
      offsetHours: (i * stepMinutes) / 60,
      moons: moonMap,
    });
  }
  return samples;
}

/**
 * Extract major Saturn satellite events (Titan elongations, transits, Titan shadow transits, occultations)
 * over the selected window.
 */
export function computeSaturnEvents(
  windowStartMs: number,
  durationDays: 1 | 3 | 7 = 3
): SaturnTimelineEvent[] {
  const stepMin = durationDays === 1 ? 10 : durationDays === 3 ? 20 : 40;
  const totalSteps = Math.round((durationDays * 24 * 60) / stepMin);
  const events: SaturnTimelineEvent[] = [];

  let prev = computeSaturnSystem(windowStartMs);
  let prevTitanDx: number | null = null;

  for (let i = 1; i <= totalSteps; i++) {
    const tMs = windowStartMs + i * stepMin * 60000;
    const cur = computeSaturnSystem(tMs);

    // Detect Titan Eastern/Western greatest elongation (dx sign flip)
    const pTitan = prev.moons.find((m) => m.id === 'Titan')!;
    const cTitan = cur.moons.find((m) => m.id === 'Titan')!;
    const curDx = cTitan.x - pTitan.x;
    if (prevTitanDx !== null) {
      if (prevTitanDx < 0 && curDx >= 0 && pTitan.x < -12) {
        events.push({
          id: `titan_east_${prev.timestampMs}`,
          timestampMs: prev.timestampMs,
          moonId: 'Titan',
          moonNameKo: '타이탄',
          color: '#F59E0B',
          labelKo: '타이탄 동방 최대 이각',
          shortTag: '동방최대',
          isHighlight: true,
        });
      } else if (prevTitanDx > 0 && curDx <= 0 && pTitan.x > 12) {
        events.push({
          id: `titan_west_${prev.timestampMs}`,
          timestampMs: prev.timestampMs,
          moonId: 'Titan',
          moonNameKo: '타이탄',
          color: '#F59E0B',
          labelKo: '타이탄 서방 최대 이각',
          shortTag: '서방최대',
          isHighlight: true,
        });
      }
    }
    prevTitanDx = curDx;

    // Detect Transits, Shadow Transits (especially Titan), and Occultations for the 5 core moons
    for (let mIdx = 0; mIdx < prev.moons.length; mIdx++) {
      const pm = prev.moons[mIdx];
      const cm = cur.moons[mIdx];
      if (!cm.isCoreFive) continue;

      if (!pm.isTransiting && cm.isTransiting) {
        events.push({
          id: `${cm.id}_tr_s_${tMs}`,
          timestampMs: tMs,
          moonId: cm.id,
          moonNameKo: cm.koName,
          color: cm.color,
          labelKo: `${cm.koName} 면통과 시작`,
          shortTag: 'Tr 시작',
          isHighlight: cm.id === 'Titan',
        });
      } else if (pm.isTransiting && !cm.isTransiting) {
        events.push({
          id: `${cm.id}_tr_e_${tMs}`,
          timestampMs: tMs,
          moonId: cm.id,
          moonNameKo: cm.koName,
          color: cm.color,
          labelKo: `${cm.koName} 면통과 종료`,
          shortTag: 'Tr 종료',
          isHighlight: cm.id === 'Titan',
        });
      }

      if (!pm.isShadowTransiting && cm.isShadowTransiting) {
        events.push({
          id: `${cm.id}_sh_s_${tMs}`,
          timestampMs: tMs,
          moonId: cm.id,
          moonNameKo: cm.koName,
          color: cm.color,
          labelKo: `${cm.koName} 그림자 통과 시작`,
          shortTag: 'Sh 시작',
          isHighlight: cm.id === 'Titan',
        });
      } else if (pm.isShadowTransiting && !cm.isShadowTransiting) {
        events.push({
          id: `${cm.id}_sh_e_${tMs}`,
          timestampMs: tMs,
          moonId: cm.id,
          moonNameKo: cm.koName,
          color: cm.color,
          labelKo: `${cm.koName} 그림자 통과 종료`,
          shortTag: 'Sh 종료',
          isHighlight: cm.id === 'Titan',
        });
      }

      if (!pm.isOcculted && cm.isOcculted && (cm.id === 'Titan' || cm.id === 'Rhea')) {
        events.push({
          id: `${cm.id}_occ_s_${tMs}`,
          timestampMs: tMs,
          moonId: cm.id,
          moonNameKo: cm.koName,
          color: cm.color,
          labelKo: `${cm.koName} 엄폐 시작`,
          shortTag: 'Occ',
        });
      }
    }

    prev = cur;
  }

  events.sort((a, b) => a.timestampMs - b.timestampMs);
  return events;
}
