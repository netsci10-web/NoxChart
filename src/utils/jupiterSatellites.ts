import { DEG2RAD, RAD2DEG } from './astronomy';

const J2000_JD = 2451545.0;
const DAY_MS = 86400000;
const KM_PER_AU = 149597870.7;
const LIGHT_TIME_DAYS_PER_AU = 0.0057755183;

// IAU WGCCRE Jupiter physical & rotational constants
export const JUPITER_EQ_RADIUS_KM = 71492;
export const JUPITER_FLATTENING = 0.06487;
export const JUPITER_POLE_RA_DEG = 268.056595;
export const JUPITER_POLE_DEC_DEG = 64.495303;
// System II rotation: 9h 55m 40.632s = 870.27003539 deg/day (GRS synoptic ~9h 55m 29.7s)
export const JUPITER_SYS2_RATE_DEG_PER_DAY = 870.27003539;
export const JUPITER_SYS2_W0_J2000 = 43.3;
export const JUPITER_ROTATION_PERIOD_LABEL = '9h 55m 29.7s';

// 2026 Great Red Spot System II reference (Sky & Telescope / JUPOS: ~91.0° W on 2026-06-01, drift +1.75°/month)
const GRS_REF_JD = 2461192.5; // 2026-06-01 00:00 TT
const GRS_REF_LON_SYS2_DEG = 91.0;
const GRS_DRIFT_DEG_PER_DAY = 1.75 / 30.4375;

const norm360 = (deg: number) => ((deg % 360) + 360) % 360;
const norm180 = (deg: number) => {
  const n = norm360(deg);
  return n > 180 ? n - 360 : n;
};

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

export type GalileanMoonId = 'Io' | 'Europa' | 'Ganymede' | 'Callisto';

export interface GalileanMoonMeta {
  id: GalileanMoonId;
  roman: 'I' | 'II' | 'III' | 'IV';
  name: string;
  koName: string;
  color: string;
  orbitRadiusRj: number;
  radiusKm: number;
  radiusRj: number;
  periodDays: number;
  baseMag: number;
}

export const GALILEAN_MOONS_META: readonly GalileanMoonMeta[] = [
  {
    id: 'Io',
    roman: 'I',
    name: 'Io',
    koName: '이오',
    color: '#F59E0B',
    orbitRadiusRj: 5.9057,
    radiusKm: 1821.6,
    radiusRj: 1821.6 / JUPITER_EQ_RADIUS_KM,
    periodDays: 1.7691378,
    baseMag: 5.02,
  },
  {
    id: 'Europa',
    roman: 'II',
    name: 'Europa',
    koName: '유로파',
    color: '#38BDF8',
    orbitRadiusRj: 9.3966,
    radiusKm: 1560.8,
    radiusRj: 1560.8 / JUPITER_EQ_RADIUS_KM,
    periodDays: 3.551181,
    baseMag: 5.29,
  },
  {
    id: 'Ganymede',
    roman: 'III',
    name: 'Ganymede',
    koName: '가니메데',
    color: '#4ADE80',
    orbitRadiusRj: 14.9883,
    radiusKm: 2634.1,
    radiusRj: 2634.1 / JUPITER_EQ_RADIUS_KM,
    periodDays: 7.154553,
    baseMag: 4.61,
  },
  {
    id: 'Callisto',
    roman: 'IV',
    name: 'Callisto',
    koName: '칼리스토',
    color: '#C084FC',
    orbitRadiusRj: 26.3627,
    radiusKm: 2410.3,
    radiusRj: 2410.3 / JUPITER_EQ_RADIUS_KM,
    periodDays: 16.689018,
    baseMag: 5.65,
  },
] as const;

export type GalileanPhenomenon =
  | 'transit'
  | 'shadow'
  | 'occultation'
  | 'eclipse'
  | 'none';

export interface GalileanMoonState {
  id: GalileanMoonId;
  roman: 'I' | 'II' | 'III' | 'IV';
  name: string;
  koName: string;
  color: string;
  /** Sky & Telescope / observer coordinates in Jupiter equatorial radii (R_J):
   *  +x = West (right in upright view), +y = North (up in upright view),
   *  z < 0 = IN FRONT of Jupiter (toward Earth), z > 0 = BEHIND Jupiter */
  x: number;
  y: number;
  z: number;
  /** 3D position in Jupiter body-fixed equatorial frame (R_J, +Y = north spin pole, +Z = sub-Earth meridian) */
  pBody: Vec3;
  /** Moon radius in R_J */
  radiusRj: number;
  /** Apparent visual magnitude at current distance */
  mag: number;
  /** Orbital phase angle u from inferior geocentric conjunction (deg, 0..360) */
  uDeg: number;
  /** True when moon is in front of Jupiter's oblate disc (z < 0 and within disc) */
  isTransiting: boolean;
  /** True when moon is hidden behind Jupiter's oblate disc (z > 0 and within disc) */
  isOcculted: boolean;
  /** True when moon sits inside Jupiter's shadow cone away from Sun */
  isEclipsed: boolean;
  /** True when moon casts a visible shadow onto Jupiter's Earth-facing sunlit disc */
  isShadowTransiting: boolean;
  /** Shadow center position on Jupiter disc in R_J camera coords (+x West, +y North), if isShadowTransiting */
  shadowX: number | null;
  shadowY: number | null;
  /** Primary phenomenon badge for concise UI labeling */
  phenomenon: GalileanPhenomenon;
}

export interface GreatRedSpotState {
  /** Current System II central meridian longitude (deg, 0..360) */
  cmSys2Deg: number;
  /** Current estimated GRS System II longitude (deg, 0..360) */
  grsLonSys2Deg: number;
  /** Signed offset (cmSys2 - grsLon) in [-180, +180]: 0 = exact Central Meridian Transit,
   *  negative = approaching from East limb, positive = receding toward West limb */
  offsetFromCmDeg: number;
  /** True when GRS is on the Earth-facing hemisphere (|offset| < 82°) */
  isVisibleOnFace: boolean;
  /** True when GRS is actively crossing near the Central Meridian (|offset| <= 12°) */
  isTransitingCm: boolean;
  /** Projected X position on Jupiter's disc in [-1, 1] (+x = West), null if on far side */
  discX: number | null;
  /** Projected Y position on Jupiter's disc (~ -0.37 R_J for 22°S latitude) */
  discY: number;
  /** Foreshortening factor cos(offset) in [0, 1] */
  foreshortening: number;
  /** Next Central Meridian Transit timestamp in ms (or current transit center if within ±15m) */
  nextTransitMs: number;
  /** Minutes until next GRS transit (can be negative if just passed within 15 min) */
  minutesToNextTransit: number;
}

export interface JupiterSystemSnapshot {
  timestampMs: number;
  jd: number;
  /** Geocentric distance Δ (AU) */
  distAu: number;
  /** Heliocentric distance r (AU) */
  helioDistAu: number;
  /** Apparent equatorial angular diameter (arcsec) */
  eqDiameterArcsec: number;
  /** Apparent polar angular diameter (arcsec) */
  polDiameterArcsec: number;
  /** Sub-Earth planetocentric latitude D_E (deg) */
  subEarthLatDeg: number;
  /** Sub-Sun planetocentric latitude D_S (deg) */
  subSunLatDeg: number;
  /** Position angle of Jupiter's north rotational pole East of celestial North (deg) */
  northPolePaDeg: number;
  /** Phase angle in degrees (positive = after opposition, shadows follow moons) */
  phaseAngleDeg: number;
  /** Sun light direction in Jupiter body frame (unit vector Jupiter -> Sun) */
  lightInBody: Vec3;
  /** Jupiter equatorial RA & Dec (deg, J2000) */
  jupiterRaDeg: number;
  jupiterDecDeg: number;
  /** 4 Galilean moons */
  moons: GalileanMoonState[];
  /** Great Red Spot & System II state */
  grs: GreatRedSpotState;
}

export interface JupiterWaveSample {
  timestampMs: number;
  offsetHours: number;
  moons: Record<
    GalileanMoonId,
    {
      x: number;
      z: number;
      isTransiting: boolean;
      isOcculted: boolean;
      isEclipsed: boolean;
      isShadowTransiting: boolean;
      shadowX: number | null;
    }
  >;
}

export type JupiterEventType =
  | 'transit_start'
  | 'transit_end'
  | 'shadow_start'
  | 'shadow_end'
  | 'occultation_start'
  | 'occultation_end'
  | 'eclipse_start'
  | 'eclipse_end'
  | 'grs_transit';

export interface JupiterTimelineEvent {
  id: string;
  timestampMs: number;
  type: JupiterEventType;
  moonId?: GalileanMoonId;
  moonNameKo?: string;
  color: string;
  labelKo: string;
  shortTag: string;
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

/**
 * Intersect ray P + t*D (t > 0) with Jupiter's oblate spheroid x^2 + (y*s)^2 + z^2 = 1.
 * Returns smallest positive t, or null if no intersection.
 */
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

/**
 * Compute full Jupiter + 4 Galilean Moons + Great Red Spot snapshot at timestampMs
 * using Jean Meeus Astronomical Algorithms (Ch. 43 & 44) and 3D oblate ray-tracing.
 */
export function computeJupiterSystem(timestampMs: number): JupiterSystemSnapshot {
  const jd = timestampMs / DAY_MS + 2440587.5;
  const jde = jd + 69.184 / 86400; // TT approximation for 2020s
  const d = jde - J2000_JD;
  const dSchlyter = jd - 2451543.5;

  // Obliquity of the ecliptic
  const ecl = 23.4393 - 3.563e-7 * dSchlyter;

  // Earth / Sun heliocentric geometry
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

  // Jupiter heliocentric position (with main Saturn mutual perturbation)
  const Mj = norm360(19.895 + 0.0830853001 * dSchlyter);
  const Ms = norm360(316.967 + 0.0334442282 * dSchlyter);
  const Nj = norm360(100.4542 + 2.76854e-5 * dSchlyter);
  const ij = 1.303 - 1.557e-7 * dSchlyter;
  const wj = norm360(273.8777 + 1.64505e-5 * dSchlyter);
  const aj = 5.20256;
  const ej = 0.048498 + 4.469e-9 * dSchlyter;
  const Ej = solveKepler(Mj, ej);
  const xvj = aj * (Math.cos(Ej) - ej);
  const yvj = aj * Math.sqrt(1 - ej * ej) * Math.sin(Ej);
  const vj = Math.atan2(yvj, xvj) * RAD2DEG;
  const rHelio = Math.hypot(xvj, yvj);
  const nRad = Nj * DEG2RAD;
  const vwRad = (vj + wj) * DEG2RAD;
  const iRad = ij * DEG2RAD;
  const xh =
    rHelio *
    (Math.cos(nRad) * Math.cos(vwRad) - Math.sin(nRad) * Math.sin(vwRad) * Math.cos(iRad));
  const yh =
    rHelio *
    (Math.sin(nRad) * Math.cos(vwRad) + Math.cos(nRad) * Math.sin(vwRad) * Math.cos(iRad));
  const zh = rHelio * (Math.sin(vwRad) * Math.sin(iRad));

  let lonHelio = norm360(Math.atan2(yh, xh) * RAD2DEG);
  const latHelio = Math.atan2(zh, Math.hypot(xh, yh)) * RAD2DEG;
  lonHelio +=
    -0.332 * Math.sin((2 * Mj - 5 * Ms - 67.6) * DEG2RAD) -
    0.056 * Math.sin((2 * Mj - 2 * Ms + 21) * DEG2RAD) +
    0.042 * Math.sin((3 * Mj - 5 * Ms + 21) * DEG2RAD);

  const xhCorr = rHelio * Math.cos(latHelio * DEG2RAD) * Math.cos(lonHelio * DEG2RAD);
  const yhCorr = rHelio * Math.cos(latHelio * DEG2RAD) * Math.sin(lonHelio * DEG2RAD);
  const zhCorr = rHelio * Math.sin(latHelio * DEG2RAD);

  // Geocentric ecliptic position of Jupiter
  const xg = xhCorr + xs;
  const yg = yhCorr + ys;
  const zg = zhCorr;
  const distAu = Math.hypot(xg, yg, zg);
  const lonGeo = norm360(Math.atan2(yg, xg) * RAD2DEG);
  const latGeo = Math.atan2(zg, Math.hypot(xg, yg)) * RAD2DEG;

  // Geocentric equatorial unit vectors: Earth -> Jupiter and Earth -> Sun
  const uJup = norm3(eclipticToEquatorialVec(lonGeo, latGeo, ecl));
  const uSun = norm3(eclipticToEquatorialVec(lonSun, 0, ecl));
  const jupiterRaDeg = norm360(Math.atan2(uJup[1], uJup[0]) * RAD2DEG);
  const jupiterDecDeg = Math.asin(Math.max(-1, Math.min(1, uJup[2]))) * RAD2DEG;

  // IAU Jupiter North pole & camera frame (identical to planetRenderer.ts)
  const pPole = raDecToVec(JUPITER_POLE_RA_DEG, JUPITER_POLE_DEC_DEG);
  const vCam: Vec3 = [-uJup[0], -uJup[1], -uJup[2]]; // Jupiter -> Earth

  const raRad = jupiterRaDeg * DEG2RAD;
  const decRad = jupiterDecDeg * DEG2RAD;
  const eNorthSky: Vec3 = [
    -Math.sin(decRad) * Math.cos(raRad),
    -Math.sin(decRad) * Math.sin(raRad),
    Math.cos(decRad),
  ];
  const eEastSky: Vec3 = [-Math.sin(raRad), Math.cos(raRad), 0];

  const sinB = Math.max(-1, Math.min(1, dot3(pPole, vCam)));
  const subEarthLatRad = Math.asin(sinB);
  const cosB = Math.cos(subEarthLatRad);
  const subEarthLatDeg = subEarthLatRad * RAD2DEG;

  const poleN = dot3(pPole, eNorthSky);
  const poleE = dot3(pPole, eEastSky);
  const northPolePaDeg = norm360(Math.atan2(poleE, poleN) * RAD2DEG);

  // Camera right-handed frame: +xCam = West (sky right when N is up), +yCam = North, +zCam = toward Earth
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

  // Sun direction vector Jupiter -> Sun
  const lightVec = norm3([
    rSun * uSun[0] - distAu * uJup[0],
    rSun * uSun[1] - distAu * uJup[1],
    rSun * uSun[2] - distAu * uJup[2],
  ]);
  const sinBs = Math.max(-1, Math.min(1, dot3(pPole, lightVec)));
  const subSunLatDeg = Math.asin(sinBs) * RAD2DEG;

  const lightInCam: Vec3 = norm3([
    dot3(lightVec, xCam),
    dot3(lightVec, yCam),
    dot3(lightVec, vCam),
  ]);
  // Transform lightInCam -> Jupiter body frame (+Y_body = north spin pole, +Z_body = sub-Earth meridian)
  const lightInBody: Vec3 = norm3([
    lightInCam[0],
    lightInCam[1] * cosB + lightInCam[2] * sinB,
    -lightInCam[1] * sinB + lightInCam[2] * cosB,
  ]);

  // Signed phase angle in Jupiter's equatorial plane (positive = Sun East of Earth as seen from Jupiter)
  const phaseAngleDeg = Math.atan2(lightInBody[0], lightInBody[2]) * RAD2DEG;

  // Light-time corrected time (days from J2000.0)
  const tau = distAu * LIGHT_TIME_DAYS_PER_AU;
  const dCorr = d - tau;

  // Meeus Ch. 44 Galilean Satellite longitudes u1..u4 (measured from inferior geocentric conjunction)
  const V = 172.74 + 0.00111588 * d;
  const M = 357.529 + 0.9856003 * d;
  const N = 20.02 + 0.0830853 * d + 0.329 * Math.sin(V * DEG2RAD);
  const J = 66.115 + 0.9025179 * d - 0.329 * Math.sin(V * DEG2RAD);
  const A = 1.915 * Math.sin(M * DEG2RAD) + 0.02 * Math.sin(2 * M * DEG2RAD);
  const B = 5.555 * Math.sin(N * DEG2RAD) + 0.168 * Math.sin(2 * N * DEG2RAD);
  const K = J + A - B;
  const R_m = 1.00014 - 0.01671 * Math.cos(M * DEG2RAD) - 0.00014 * Math.cos(2 * M * DEG2RAD);
  const r_m = 5.20872 - 0.25208 * Math.cos(N * DEG2RAD) - 0.00611 * Math.cos(2 * N * DEG2RAD);
  const deltaM = Math.sqrt(r_m * r_m + R_m * R_m - 2 * r_m * R_m * Math.cos(K * DEG2RAD));
  const psi = Math.asin(Math.max(-1, Math.min(1, (R_m / deltaM) * Math.sin(K * DEG2RAD)))) * RAD2DEG;

  let u1 = 163.8069 + 203.4058646 * dCorr + psi - B;
  let u2 = 358.414 + 101.2916335 * dCorr + psi - B;
  let u3 = 5.7176 + 50.234518 * dCorr + psi - B;
  let u4 = 224.8092 + 21.48798 * dCorr + psi - B;

  const G = 331.18 + 50.310482 * dCorr;
  const H = 87.45 + 21.569231 * dCorr;

  u1 += 0.473 * Math.sin(2 * (u1 - u2) * DEG2RAD);
  u2 += 1.065 * Math.sin(2 * (u2 - u3) * DEG2RAD);
  u3 += 0.165 * Math.sin(G * DEG2RAD);
  u4 += 0.843 * Math.sin(H * DEG2RAD);

  const r1 = 5.9057 - 0.0244 * Math.cos(2 * (u1 - u2) * DEG2RAD);
  const r2 = 9.3966 - 0.0882 * Math.cos(2 * (u2 - u3) * DEG2RAD);
  const r3 = 14.9883 - 0.0216 * Math.cos(G * DEG2RAD);
  const r4 = 26.3627 - 0.1939 * Math.cos(H * DEG2RAD);

  const uList = [norm360(u1), norm360(u2), norm360(u3), norm360(u4)];
  const rList = [r1, r2, r3, r4];

  const invOneMinusF = 1 / (1 - JUPITER_FLATTENING);
  const distFactorMag = 5 * Math.log10(Math.max(0.5, (rHelio * distAu) / (5.203 * 4.203)));

  const moons: GalileanMoonState[] = GALILEAN_MOONS_META.map((meta, idx) => {
    const uDeg = uList[idx];
    const rRj = rList[idx];
    const uRad = uDeg * DEG2RAD;

    // 3D position in Jupiter body frame (+Y north spin pole, +Z sub-Earth meridian, +X West)
    const pBody: Vec3 = [rRj * Math.sin(uRad), 0, rRj * Math.cos(uRad)];

    // Transform body -> camera frame
    const xCam = pBody[0]; // +x = West (right in upright view)
    const yCam = -pBody[2] * sinB; // +y = North
    const zCam = pBody[2] * cosB; // +zCam = toward Earth
    const zObs = -zCam; // User spec: z < 0 = in front of Jupiter, z > 0 = behind Jupiter

    // Oblate disc radial test in projected sky plane
    const yPolarScale = Math.sqrt(
      invOneMinusF * invOneMinusF * cosB * cosB + sinB * sinB
    );
    const discNormSq = xCam * xCam + (yCam * yPolarScale) * (yCam * yPolarScale);
    const insideDisc = discNormSq <= 1.0;

    const isTransiting = zObs < 0 && insideDisc;
    const isOcculted = zObs > 0 && insideDisc;

    // 3D ray-trace Eclipse: ray from moon toward Sun (+lightInBody) hits Jupiter oblate spheroid
    const eclipseT = intersectOblateSpheroid(pBody, lightInBody, JUPITER_FLATTENING);
    const isEclipsed = eclipseT !== null;

    // 3D ray-trace Shadow Transit: ray from moon away from Sun (-lightInBody) hits Jupiter oblate spheroid
    let isShadowTransiting = false;
    let shadowX: number | null = null;
    let shadowY: number | null = null;
    const antiSun: Vec3 = [-lightInBody[0], -lightInBody[1], -lightInBody[2]];
    const shadowT = intersectOblateSpheroid(pBody, antiSun, JUPITER_FLATTENING);
    if (shadowT !== null) {
      const hitBody: Vec3 = [
        pBody[0] + antiSun[0] * shadowT,
        pBody[1] + antiSun[1] * shadowT,
        pBody[2] + antiSun[2] * shadowT,
      ];
      // Convert hit point back to camera frame to check Earth-facing hemisphere
      const sx = hitBody[0];
      const sy = hitBody[1] * cosB - hitBody[2] * sinB;
      const szCam = hitBody[1] * sinB + hitBody[2] * cosB;
      if (szCam > -0.02) {
        isShadowTransiting = true;
        shadowX = sx;
        shadowY = sy;
      }
    }

    const phenomenon: GalileanPhenomenon = isShadowTransiting && isTransiting
      ? 'transit'
      : isTransiting
      ? 'transit'
      : isShadowTransiting
      ? 'shadow'
      : isEclipsed
      ? 'eclipse'
      : isOcculted
      ? 'occultation'
      : 'none';

    return {
      id: meta.id,
      roman: meta.roman,
      name: meta.name,
      koName: meta.koName,
      color: meta.color,
      x: xCam,
      y: yCam,
      z: zObs,
      pBody,
      radiusRj: meta.radiusRj,
      mag: Number((meta.baseMag + distFactorMag).toFixed(2)),
      uDeg,
      isTransiting,
      isOcculted,
      isEclipsed,
      isShadowTransiting,
      shadowX,
      shadowY,
      phenomenon,
    };
  });

  // System II Central Meridian & Great Red Spot (exact IAU pole node geometry + light-time)
  const nodeQ = norm3(cross3([0, 0, 1], pPole));
  const nodeR = norm3(cross3(pPole, nodeQ));
  const subEarthEqX = dot3(vCam, nodeQ);
  const subEarthEqY = dot3(vCam, nodeR);
  const lonFromNodeDeg = Math.atan2(subEarthEqY, subEarthEqX) * RAD2DEG;
  const W2 = JUPITER_SYS2_W0_J2000 + JUPITER_SYS2_RATE_DEG_PER_DAY * dCorr;
  // System II longitudes increase westward (W_II = W - lonFromNode + phase_correction)
  const cmSys2Deg = norm360(W2 - lonFromNodeDeg + 0.05 * phaseAngleDeg);

  const grsLonSys2Deg = norm360(GRS_REF_LON_SYS2_DEG + (jde - GRS_REF_JD) * GRS_DRIFT_DEG_PER_DAY);
  // Offset: positive = CM has passed GRS (GRS shifted West = +x), negative = GRS approaching from East (-x)
  const offsetFromCmDeg = norm180(cmSys2Deg - grsLonSys2Deg);
  const isVisibleOnFace = Math.abs(offsetFromCmDeg) < 82;
  const isTransitingCm = Math.abs(offsetFromCmDeg) <= 12;
  const grsLatRad = -22.0 * DEG2RAD; // GRS sits in South Equatorial Belt (~22°S)
  const discX = isVisibleOnFace
    ? Math.sin(offsetFromCmDeg * DEG2RAD) * Math.cos(grsLatRad)
    : null;
  const discY = Math.sin(grsLatRad) * cosB - Math.cos(grsLatRad) * Math.cos(offsetFromCmDeg * DEG2RAD) * sinB;
  const foreshortening = isVisibleOnFace ? Math.max(0.08, Math.cos(offsetFromCmDeg * DEG2RAD)) : 0;

  // Next GRS Central Meridian transit: find smallest forward angle to 0° (or current if within ±15 min)
  const degPerMin = JUPITER_SYS2_RATE_DEG_PER_DAY / 1440;
  let degUntilTransit = norm360(grsLonSys2Deg - cmSys2Deg);
  if (degUntilTransit > 360 - 15 * degPerMin) {
    degUntilTransit -= 360; // Just passed within 15 minutes
  }
  const minutesToNextTransit = degUntilTransit / degPerMin;
  const nextTransitMs = timestampMs + minutesToNextTransit * 60000;

  const eqDiameterArcsec = (2 * Math.asin(Math.min(1, JUPITER_EQ_RADIUS_KM / (distAu * KM_PER_AU))) * RAD2DEG) * 3600;
  const polDiameterArcsec = eqDiameterArcsec * (1 - JUPITER_FLATTENING);

  return {
    timestampMs,
    jd,
    distAu,
    helioDistAu: rHelio,
    eqDiameterArcsec,
    polDiameterArcsec,
    subEarthLatDeg,
    subSunLatDeg,
    northPolePaDeg,
    phaseAngleDeg,
    lightInBody,
    jupiterRaDeg,
    jupiterDecDeg,
    moons,
    grs: {
      cmSys2Deg,
      grsLonSys2Deg,
      offsetFromCmDeg,
      isVisibleOnFace,
      isTransitingCm,
      discX,
      discY,
      foreshortening,
      nextTransitMs,
      minutesToNextTransit,
    },
  };
}

/**
 * Sample 24h or 48h Galilean satellite curves in 15-minute intervals starting at dayStartMs (e.g. 00:00 KST).
 */
export function computeJupiterWaveData(
  dayStartMs: number,
  durationHours: 24 | 48 = 24,
  stepMinutes = 15
): JupiterWaveSample[] {
  const steps = Math.round((durationHours * 60) / stepMinutes);
  const samples: JupiterWaveSample[] = [];
  for (let i = 0; i <= steps; i++) {
    const tMs = dayStartMs + i * stepMinutes * 60000;
    const snap = computeJupiterSystem(tMs);
    const moonMap = {} as JupiterWaveSample['moons'];
    for (const m of snap.moons) {
      moonMap[m.id] = {
        x: m.x,
        z: m.z,
        isTransiting: m.isTransiting,
        isOcculted: m.isOcculted,
        isEclipsed: m.isEclipsed,
        isShadowTransiting: m.isShadowTransiting,
        shadowX: m.shadowX,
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
 * Binary-search the exact transition moment (to ~15 seconds precision) between tA and tB.
 */
function refineEventTime(
  tA: number,
  tB: number,
  predicate: (snap: JupiterSystemSnapshot) => boolean,
  targetState: boolean
): number {
  let lo = tA;
  let hi = tB;
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) * 0.5;
    const val = predicate(computeJupiterSystem(mid));
    if (val === targetState) hi = mid;
    else lo = mid;
  }
  return Math.round((lo + hi) * 0.5);
}

/**
 * Automatically extract chronological Jupiter satellite phenomena & GRS transits
 * within [windowStartMs, windowStartMs + durationHours * 3600000].
 */
export function computeJupiterDailyEvents(
  windowStartMs: number,
  durationHours: 24 | 48 = 24
): JupiterTimelineEvent[] {
  const stepMin = 5;
  const totalSteps = Math.round((durationHours * 60) / stepMin);
  const events: JupiterTimelineEvent[] = [];

  let prev = computeJupiterSystem(windowStartMs);
  for (let i = 1; i <= totalSteps; i++) {
    const tMs = windowStartMs + i * stepMin * 60000;
    const cur = computeJupiterSystem(tMs);

    // Check GRS Central Meridian crossing (offset crosses from negative to positive near 0)
    if (prev.grs.offsetFromCmDeg < 0 && cur.grs.offsetFromCmDeg >= 0 && Math.abs(cur.grs.offsetFromCmDeg - prev.grs.offsetFromCmDeg) < 90) {
      const frac = -prev.grs.offsetFromCmDeg / Math.max(1e-6, cur.grs.offsetFromCmDeg - prev.grs.offsetFromCmDeg);
      const exactMs = Math.round(prev.timestampMs + frac * (cur.timestampMs - prev.timestampMs));
      events.push({
        id: `grs_${exactMs}`,
        timestampMs: exactMs,
        type: 'grs_transit',
        color: '#F87171',
        labelKo: '대적점(GRS) 정면 통과',
        shortTag: 'GRS',
      });
    }

    for (let mIdx = 0; mIdx < 4; mIdx++) {
      const pm = prev.moons[mIdx];
      const cm = cur.moons[mIdx];

      const checkTransition = (
        prevVal: boolean,
        curVal: boolean,
        startType: JupiterEventType,
        endType: JupiterEventType,
        startLabel: string,
        endLabel: string,
        startTag: string,
        endTag: string,
        pred: (s: JupiterSystemSnapshot) => boolean
      ) => {
        if (prevVal === curVal) return;
        const exactMs = refineEventTime(prev.timestampMs, cur.timestampMs, pred, curVal);
        const isStart = !prevVal && curVal;
        events.push({
          id: `${cm.id}_${isStart ? startType : endType}_${exactMs}`,
          timestampMs: exactMs,
          type: isStart ? startType : endType,
          moonId: cm.id,
          moonNameKo: cm.koName,
          color: cm.color,
          labelKo: `${cm.koName} ${isStart ? startLabel : endLabel}`,
          shortTag: isStart ? startTag : endTag,
        });
      };

      checkTransition(
        pm.isTransiting,
        cm.isTransiting,
        'transit_start',
        'transit_end',
        '면통과 시작',
        '면통과 종료',
        'Tr 시작',
        'Tr 종료',
        (s) => s.moons[mIdx].isTransiting
      );
      checkTransition(
        pm.isShadowTransiting,
        cm.isShadowTransiting,
        'shadow_start',
        'shadow_end',
        '그림자 통과(영) 시작',
        '그림자 통과(영) 종료',
        'Sh 시작',
        'Sh 종료',
        (s) => s.moons[mIdx].isShadowTransiting
      );
      checkTransition(
        pm.isOcculted,
        cm.isOcculted,
        'occultation_start',
        'occultation_end',
        '엄폐 시작 (뒤로 가려짐)',
        '엄폐 종료 (재출현)',
        'Occ 시작',
        'Occ 종료',
        (s) => s.moons[mIdx].isOcculted
      );
      checkTransition(
        pm.isEclipsed,
        cm.isEclipsed,
        'eclipse_start',
        'eclipse_end',
        '식 시작 (목성 그림자 진입)',
        '식 종료 (그림자 이탈)',
        'Ecl 시작',
        'Ecl 종료',
        (s) => s.moons[mIdx].isEclipsed
      );
    }

    prev = cur;
  }

  events.sort((a, b) => a.timestampMs - b.timestampMs);
  return events;
}

/**
 * Helper: get start of KST calendar day (00:00:00 KST = UTC-9h) in UTC milliseconds.
 */
export function getKstDayStartMs(timestampMs: number): number {
  const KST_OFFSET_MS = 9 * 3600000;
  const kstDate = new Date(timestampMs + KST_OFFSET_MS);
  const utcMidnightOfKstDay = Date.UTC(
    kstDate.getUTCFullYear(),
    kstDate.getUTCMonth(),
    kstDate.getUTCDate(),
    0,
    0,
    0,
    0
  );
  return utcMidnightOfKstDay - KST_OFFSET_MS;
}

export function formatKstTime(timestampMs: number): string {
  const d = new Date(timestampMs + 9 * 3600000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatUtTime(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatKstDateStr(timestampMs: number): string {
  const d = new Date(timestampMs + 9 * 3600000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatUtDateTimeShort(timestampMs: number): string {
  const d = new Date(timestampMs);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi} UT`;
}
