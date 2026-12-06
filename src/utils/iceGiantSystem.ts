import { DEG2RAD, RAD2DEG } from './astronomy';
import { getSolarSystemBodies } from './solarSystem';

export type IceGiantId = 'Uranus' | 'Neptune';

export interface IceGiantMeta {
  id: IceGiantId;
  koName: string;
  enName: string;
  eqRadiusKm: number;
  meanArcsec: number;
  discColor: string;
  discHighlight: string;
  discEdge: string;
  discTintKo: string;
  axialTiltDeg: number;
  synodicDays: number;
  poleRaDeg: number;
  poleDecDeg: number;
}

export const ICE_GIANT_META: Record<IceGiantId, IceGiantMeta> = {
  Uranus: {
    id: 'Uranus',
    koName: '천왕성',
    enName: 'Uranus',
    eqRadiusKm: 25559,
    meanArcsec: 3.7,
    discColor: '#5EEAD4',
    discHighlight: '#CCFBF1',
    discEdge: '#0D9488',
    discTintKo: '청록색(Cyan)',
    axialTiltDeg: 97.77,
    synodicDays: 369.66,
    poleRaDeg: 257.311,
    poleDecDeg: -15.175,
  },
  Neptune: {
    id: 'Neptune',
    koName: '해왕성',
    enName: 'Neptune',
    eqRadiusKm: 24764,
    meanArcsec: 2.3,
    discColor: '#3B82F6',
    discHighlight: '#93C5FD',
    discEdge: '#1D4ED8',
    discTintKo: '진한 코발트 블루',
    axialTiltDeg: 28.32,
    synodicDays: 367.49,
    poleRaDeg: 299.36,
    poleDecDeg: 43.46,
  },
};

export interface IceGiantMoonState {
  id: string;
  name: string;
  koName: string;
  color: string;
  /** Sky offsets in arcseconds (+East, +North) */
  dEastArcsec: number;
  dNorthArcsec: number;
  /** Line-of-sight depth in planet radii (> 0 in front of planet) */
  zRp: number;
  sepArcsec: number;
  paDeg: number;
  mag: number;
  periodDays: number;
  retrograde: boolean;
  orbitPoints: { dEastArcsec: number; dNorthArcsec: number }[];
}

export interface IceGiantSystemState {
  planetId: IceGiantId;
  timestampMs: number;
  ra: number;
  dec: number;
  mag: number;
  distAu: number;
  elongationDeg: number;
  apparentDiameterArcsec: number;
  subEarthLatDeg: number;
  polePaDeg: number;
  nakedEyeChallenge: boolean;
  moons: IceGiantMoonState[];
}

export interface IceGiantOppositionInfo {
  timestampMs: number;
  daysFromRef: number;
  mag: number;
  apparentDiameterArcsec: number;
  distAu: number;
}

export interface TritonElongationEvent {
  id: string;
  timestampMs: number;
  directionKo: string;
  sepArcsec: number;
  paDeg: number;
}

const KM_PER_AU = 149597870.7;
const J2000_JD = 2451545.0;
const DAY_MS = 86400000;

function norm360(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

interface MoonElementDef {
  id: string;
  name: string;
  koName: string;
  color: string;
  semiMajorKm: number;
  periodDays: number;
  phaseJ2000Deg: number;
  baseMag: number;
  refDistAu: number;
  inclinationToEqDeg: number;
  nodeDeg: number;
  retrograde: boolean;
}

const URANUS_MOONS: MoonElementDef[] = [
  {
    id: 'Ariel',
    name: 'Ariel (U I)',
    koName: '아리엘',
    color: '#E0F2FE',
    semiMajorKm: 190900,
    periodDays: 2.520379,
    phaseJ2000Deg: 156.2,
    baseMag: 14.4,
    refDistAu: 18.2,
    inclinationToEqDeg: 0.04,
    nodeDeg: 0,
    retrograde: false,
  },
  {
    id: 'Umbriel',
    name: 'Umbriel (U II)',
    koName: '엄브리엘',
    color: '#94A3B8',
    semiMajorKm: 266000,
    periodDays: 4.144176,
    phaseJ2000Deg: 12.7,
    baseMag: 15.0,
    refDistAu: 18.2,
    inclinationToEqDeg: 0.13,
    nodeDeg: 0,
    retrograde: false,
  },
  {
    id: 'Titania',
    name: 'Titania (U III)',
    koName: '티타니아',
    color: '#67E8F9',
    semiMajorKm: 435910,
    periodDays: 8.706234,
    phaseJ2000Deg: 64.2,
    baseMag: 13.9,
    refDistAu: 18.2,
    inclinationToEqDeg: 0.08,
    nodeDeg: 0,
    retrograde: false,
  },
  {
    id: 'Oberon',
    name: 'Oberon (U IV)',
    koName: '오베론',
    color: '#FDE68A',
    semiMajorKm: 583520,
    periodDays: 13.463234,
    phaseJ2000Deg: 198.7,
    baseMag: 14.1,
    refDistAu: 18.2,
    inclinationToEqDeg: 0.07,
    nodeDeg: 0,
    retrograde: false,
  },
];

const NEPTUNE_MOONS: MoonElementDef[] = [
  {
    id: 'Triton',
    name: 'Triton (N I)',
    koName: '트리톤',
    color: '#7DD3FC',
    semiMajorKm: 354759,
    periodDays: -5.876854,
    phaseJ2000Deg: 215.4,
    baseMag: 13.47,
    refDistAu: 29.0,
    inclinationToEqDeg: 23.0, // 156.8° retrograde relative to Neptune equator
    nodeDeg: 148.0,
    retrograde: true,
  },
];

function unitVecEq(raDeg: number, decDeg: number): [number, number, number] {
  const a = raDeg * DEG2RAD;
  const d = decDeg * DEG2RAD;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

function cross(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize(v: [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

/**
 * Compute real-time Uranus or Neptune apparent geometry, axial pole orientation,
 * and 3D satellite sky projections in arcseconds (+East, +North).
 */
export function computeIceGiantSystem(
  planetId: IceGiantId,
  timestampMs: number
): IceGiantSystemState {
  const meta = ICE_GIANT_META[planetId];
  const bodies = getSolarSystemBodies(timestampMs);
  const body = bodies.find((b) => b.id === planetId);
  const ra = body?.ra ?? 0;
  const dec = body?.dec ?? 0;
  const distAu = body?.distAu ?? (planetId === 'Uranus' ? 19.2 : 29.9);
  const mag = body?.mag ?? (planetId === 'Uranus' ? 5.7 : 7.8);
  const elongationDeg = body?.elongationDeg ?? 120;

  const apparentDiameterArcsec =
    ((2 * meta.eqRadiusKm) / (distAu * KM_PER_AU)) * RAD2DEG * 3600;

  // Planet-to-Earth unit vector = -uTarget
  const uTarget = unitVecEq(ra, dec);
  const toEarth: [number, number, number] = [-uTarget[0], -uTarget[1], -uTarget[2]];

  // Sky East and North basis vectors at (ra, dec)
  const aRad = ra * DEG2RAD;
  const dRad = dec * DEG2RAD;
  const eEast: [number, number, number] = [-Math.sin(aRad), Math.cos(aRad), 0];
  const eNorth: [number, number, number] = [
    -Math.sin(dRad) * Math.cos(aRad),
    -Math.sin(dRad) * Math.sin(aRad),
    Math.cos(dRad),
  ];

  // Planet north pole vector
  const pole = unitVecEq(meta.poleRaDeg, meta.poleDecDeg);
  const subEarthSin = Math.max(-1, Math.min(1, dot(pole, toEarth)));
  const subEarthLatDeg = Math.asin(subEarthSin) * RAD2DEG;

  // Projected north pole PA on sky (N through E)
  const poleE = dot(pole, eEast);
  const poleN = dot(pole, eNorth);
  const polePaDeg = norm360(Math.atan2(poleE, poleN) * RAD2DEG);

  // Build planet-equatorial orthonormal frame (eqX, eqY, pole)
  // eqX = ascending node of planet equator on Earth's J2000 equator
  const eqX = normalize(cross([0, 0, 1], pole));
  const eqY = normalize(cross(pole, eqX));

  const jd = timestampMs / DAY_MS + 2440587.5;
  const dJ2000 = jd - J2000_JD;
  const kmToArcsec = (1 / (distAu * KM_PER_AU)) * RAD2DEG * 3600;
  const moonDefs = planetId === 'Uranus' ? URANUS_MOONS : NEPTUNE_MOONS;

  const moons: IceGiantMoonState[] = moonDefs.map((m) => {
    // Tilt moon orbital plane relative to planet equator if inclined (Triton)
    const incRad = m.inclinationToEqDeg * DEG2RAD;
    const nodePrecess =
      m.id === 'Triton' ? m.nodeDeg + (dJ2000 / 365.25) * (360 / 637) : m.nodeDeg;
    const nRad = nodePrecess * DEG2RAD;

    const orbX: [number, number, number] = [
      eqX[0] * Math.cos(nRad) + eqY[0] * Math.sin(nRad),
      eqX[1] * Math.cos(nRad) + eqY[1] * Math.sin(nRad),
      eqX[2] * Math.cos(nRad) + eqY[2] * Math.sin(nRad),
    ];
    const eqPerp: [number, number, number] = [
      -eqX[0] * Math.sin(nRad) + eqY[0] * Math.cos(nRad),
      -eqX[1] * Math.sin(nRad) + eqY[1] * Math.cos(nRad),
      -eqX[2] * Math.sin(nRad) + eqY[2] * Math.cos(nRad),
    ];
    const orbY: [number, number, number] = [
      eqPerp[0] * Math.cos(incRad) + pole[0] * Math.sin(incRad),
      eqPerp[1] * Math.cos(incRad) + pole[1] * Math.sin(incRad),
      eqPerp[2] * Math.cos(incRad) + pole[2] * Math.sin(incRad),
    ];

    const projectPhase = (phaseDeg: number) => {
      const th = phaseDeg * DEG2RAD;
      const vx = (orbX[0] * Math.cos(th) + orbY[0] * Math.sin(th)) * m.semiMajorKm;
      const vy = (orbX[1] * Math.cos(th) + orbY[1] * Math.sin(th)) * m.semiMajorKm;
      const vz = (orbX[2] * Math.cos(th) + orbY[2] * Math.sin(th)) * m.semiMajorKm;
      const v: [number, number, number] = [vx, vy, vz];
      const dEastArcsec = dot(v, eEast) * kmToArcsec;
      const dNorthArcsec = dot(v, eNorth) * kmToArcsec;
      const zRp = dot(v, toEarth) / meta.eqRadiusKm;
      return { dEastArcsec, dNorthArcsec, zRp };
    };

    const currentPhase = norm360(m.phaseJ2000Deg + (dJ2000 / m.periodDays) * 360);
    const cur = projectPhase(currentPhase);
    const sepArcsec = Math.hypot(cur.dEastArcsec, cur.dNorthArcsec);
    const paDeg = norm360(Math.atan2(cur.dEastArcsec, cur.dNorthArcsec) * RAD2DEG);
    const moonMag = m.baseMag + 5 * Math.log10(Math.max(0.25, distAu / m.refDistAu));

    const orbitPoints: { dEastArcsec: number; dNorthArcsec: number }[] = [];
    const steps = 60;
    for (let k = 0; k < steps; k++) {
      const p = projectPhase((k / steps) * 360);
      orbitPoints.push({ dEastArcsec: p.dEastArcsec, dNorthArcsec: p.dNorthArcsec });
    }

    return {
      id: m.id,
      name: m.name,
      koName: m.koName,
      color: m.color,
      dEastArcsec: cur.dEastArcsec,
      dNorthArcsec: cur.dNorthArcsec,
      zRp: cur.zRp,
      sepArcsec,
      paDeg,
      mag: Number(moonMag.toFixed(1)),
      periodDays: Math.abs(m.periodDays),
      retrograde: m.retrograde,
      orbitPoints,
    };
  });

  return {
    planetId,
    timestampMs,
    ra,
    dec,
    mag,
    distAu,
    elongationDeg,
    apparentDiameterArcsec,
    subEarthLatDeg,
    polePaDeg,
    nakedEyeChallenge: planetId === 'Uranus' && mag <= 5.85,
    moons,
  };
}

/**
 * Find the next opposition (maximum solar elongation) for Uranus or Neptune within ~380 days.
 */
export function findNextIceGiantOpposition(
  planetId: IceGiantId,
  refMs: number
): IceGiantOppositionInfo {
  const meta = ICE_GIANT_META[planetId];
  let bestMs = refMs;
  let bestElong = -1;
  // Coarse 2-day scan over 385 days forward
  for (let d = 0; d <= 385; d += 2) {
    const t = refMs + d * DAY_MS;
    const b = getSolarSystemBodies(t).find((x) => x.id === planetId);
    if (b && b.elongationDeg > bestElong) {
      bestElong = b.elongationDeg;
      bestMs = t;
    }
  }
  // Fine 4-hour refinement around peak
  let refinedMs = bestMs;
  let refinedElong = bestElong;
  for (let h = -48; h <= 48; h += 4) {
    const t = bestMs + h * 3600000;
    if (t < refMs) continue;
    const b = getSolarSystemBodies(t).find((x) => x.id === planetId);
    if (b && b.elongationDeg > refinedElong) {
      refinedElong = b.elongationDeg;
      refinedMs = t;
    }
  }
  const peakBody = getSolarSystemBodies(refinedMs).find((x) => x.id === planetId);
  const distAu = peakBody?.distAu ?? (planetId === 'Uranus' ? 18.6 : 28.9);
  const apparentDiameterArcsec =
    ((2 * meta.eqRadiusKm) / (distAu * KM_PER_AU)) * RAD2DEG * 3600;

  return {
    timestampMs: refinedMs,
    daysFromRef: Math.round((refinedMs - refMs) / DAY_MS),
    mag: peakBody?.mag ?? (planetId === 'Uranus' ? 5.6 : 7.8),
    apparentDiameterArcsec,
    distAu,
  };
}

/**
 * Find upcoming Triton greatest elongations over the next 12 days (Neptune's 5.877d retrograde orbit).
 */
export function findUpcomingTritonElongations(refMs: number): TritonElongationEvent[] {
  const stepMs = 3 * 3600000; // 3-hour step
  const totalSteps = Math.ceil((12 * DAY_MS) / stepMs);
  const samples: { t: number; sep: number; dE: number; dN: number; pa: number }[] = [];

  for (let i = 0; i <= totalSteps; i++) {
    const t = refMs + i * stepMs;
    const sys = computeIceGiantSystem('Neptune', t);
    const triton = sys.moons[0];
    if (triton) {
      samples.push({
        t,
        sep: triton.sepArcsec,
        dE: triton.dEastArcsec,
        dN: triton.dNorthArcsec,
        pa: triton.paDeg,
      });
    }
  }

  const events: TritonElongationEvent[] = [];
  for (let i = 1; i < samples.length - 1; i++) {
    if (samples[i].sep >= samples[i - 1].sep && samples[i].sep > samples[i + 1].sep) {
      const s = samples[i];
      const compass =
        s.dE >= 0
          ? s.dN >= 0
            ? '북동방 최대이각'
            : '남동방 최대이각'
          : s.dN >= 0
          ? '북서방 최대이각'
          : '남서방 최대이각';
      events.push({
        id: `triton_ge_${s.t}`,
        timestampMs: s.t,
        directionKo: compass,
        sepArcsec: s.sep,
        paDeg: s.pa,
      });
    }
  }
  return events.slice(0, 4);
}
