/**
 * Inferior Planets (Mercury & Venus) Ephemeris, Phase/Size Paradox,
 * Top-Down Orbital Geometry, Greatest Elongation Countdown & Twilight Altitude Engine.
 * Pure client-side TypeScript (Jean Meeus / Schlyter J2000 elements).
 */

import { DEG2RAD, equatorialToHorizontal, getLSTDeg, RAD2DEG } from './astronomy';

export type InferiorPlanetId = 'Mercury' | 'Venus';

const AU_KM = 149597870.7;
const DAY_MS = 86400000;

interface InferiorElements {
  id: InferiorPlanetId;
  koName: string;
  symbol: string;
  radiusKm: number;
  maxApparentArcsec: number;
  minApparentArcsec: number;
  synodicDays: number;
  N0: number;
  Nd: number;
  i0: number;
  id_: number;
  w0: number;
  wd: number;
  a0: number;
  e0: number;
  ed: number;
  M0: number;
  Md: number;
}

export const INFERIOR_PLANET_META: Record<InferiorPlanetId, InferiorElements> = {
  Mercury: {
    id: 'Mercury',
    koName: '수성',
    symbol: '☿',
    radiusKm: 2439.7,
    maxApparentArcsec: 13.0,
    minApparentArcsec: 4.5,
    synodicDays: 115.88,
    N0: 48.3313,
    Nd: 3.24587e-5,
    i0: 7.0047,
    id_: 5.0e-8,
    w0: 29.1241,
    wd: 1.01444e-5,
    a0: 0.387098,
    e0: 0.205635,
    ed: 5.59e-10,
    M0: 168.6562,
    Md: 4.0923344368,
  },
  Venus: {
    id: 'Venus',
    koName: '금성',
    symbol: '♀',
    radiusKm: 6051.8,
    maxApparentArcsec: 66.0,
    minApparentArcsec: 9.7,
    synodicDays: 583.92,
    N0: 76.6799,
    Nd: 2.4659e-5,
    i0: 3.3946,
    id_: 2.75e-8,
    w0: 54.891,
    wd: 1.38374e-5,
    a0: 0.72333,
    e0: 0.006773,
    ed: -1.302e-9,
    M0: 48.0052,
    Md: 1.6021302244,
  },
};

type Vec3 = [number, number, number];

function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360;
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
  return timestampMs / DAY_MS + 2440587.5;
}

function eclipticToEquatorial(eclip: Vec3): Vec3 {
  const eps = 23.4392911 * DEG2RAD;
  const c = Math.cos(eps);
  const s = Math.sin(eps);
  return [eclip[0], eclip[1] * c - eclip[2] * s, eclip[1] * s + eclip[2] * c];
}

function vecToRaDec(eq: Vec3): { raDeg: number; decDeg: number } {
  const r = Math.hypot(eq[0], eq[1], eq[2]) || 1;
  return {
    raDeg: norm360(Math.atan2(eq[1], eq[0]) * RAD2DEG),
    decDeg: Math.asin(Math.max(-1, Math.min(1, eq[2] / r))) * RAD2DEG,
  };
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

function computeInferiorHelioEclip(planetId: InferiorPlanetId, jde: number): Vec3 {
  const el = INFERIOR_PLANET_META[planetId];
  const d = jde - 2451543.5;
  const N = (el.N0 + el.Nd * d) * DEG2RAD;
  const i = (el.i0 + el.id_ * d) * DEG2RAD;
  const w = (el.w0 + el.wd * d) * DEG2RAD;
  const a = el.a0;
  const e = el.e0 + el.ed * d;
  const M = norm360(el.M0 + el.Md * d) * DEG2RAD;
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

/** Sample closed ecliptic orbital path (x, y in AU) for the Top-Down Orbital Minimap */
export function computeInferiorOrbitPath(
  planetId: InferiorPlanetId,
  timestampMs: number,
  steps = 72
): { x: number; y: number }[] {
  const el = INFERIOR_PLANET_META[planetId];
  const d = toJde(timestampMs) - 2451543.5;
  const N = (el.N0 + el.Nd * d) * DEG2RAD;
  const i = (el.i0 + el.id_ * d) * DEG2RAD;
  const w = (el.w0 + el.wd * d) * DEG2RAD;
  const a = el.a0;
  const e = el.e0 + el.ed * d;
  const cosN = Math.cos(N);
  const sinN = Math.sin(N);
  const cosI = Math.cos(i);

  const pts: { x: number; y: number }[] = [];
  for (let k = 0; k <= steps; k++) {
    const E = (k / steps) * Math.PI * 2;
    const xv = a * (Math.cos(E) - e);
    const yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const v = Math.atan2(yv, xv);
    const r = Math.hypot(xv, yv);
    const u = v + w;
    pts.push({
      x: r * (cosN * Math.cos(u) - sinN * Math.sin(u) * cosI),
      y: r * (sinN * Math.cos(u) + cosN * Math.sin(u) * cosI),
    });
  }
  return pts;
}

export interface InferiorPlanetSnapshot {
  planetId: InferiorPlanetId;
  timestampMs: number;
  /** Apparent diameter in arcseconds */
  apparentDiameterArcsec: number;
  /** Geocentric distance in AU */
  distanceAu: number;
  /** Heliocentric distance in AU */
  heliocentricAu: number;
  /** Illuminated fraction (0..1) */
  phaseFraction: number;
  /** Phase angle (Sun-Planet-Earth) in degrees (0° = full, 180° = new) */
  phaseAngleDeg: number;
  /** Phase description in Korean (초승달형, 반달형, 볼록달형, 보름달형) */
  phaseLabelKo: string;
  /**
   * Bright limb X sign in upright celestial view:
   * +1 = Celestial West (right, toward setting Sun in evening),
   * -1 = Celestial East (left, toward rising Sun in morning).
   */
  brightLimbSignX: 1 | -1;
  /** Apparent visual magnitude */
  magnitude: number;
  /** Solar elongation in degrees (0..48°) */
  elongationDeg: number;
  /** 'east' = Evening (저녁 서쪽 하늘), 'west' = Morning (새벽 동쪽 하늘) */
  elongationSide: 'east' | 'west';
  /** True when too close to the Sun for safe telescope/finder aiming */
  solarHazardWarning: boolean;
  /** Observing favorability status */
  observingWindowStatus: 'optimal' | 'marginal' | 'unobservable';
  observingWindowLabelKo: string;
  /** Heliocentric ecliptic XY coordinates (AU) for Top-Down Minimap */
  earthHelio: { x: number; y: number };
  planetHelio: { x: number; y: number };
  /** Geocentric RA/Dec of planet and Sun (degrees) */
  planetRaDeg: number;
  planetDecDeg: number;
  sunRaDeg: number;
  sunDecDeg: number;
}

function getPhaseLabelKo(phaseFraction: number, elongationSide: 'east' | 'west'): string {
  const dir = elongationSide === 'east' ? '저녁' : '새벽';
  if (phaseFraction < 0.08) return `극세 초승달 (${dir} 내합 부근)`;
  if (phaseFraction < 0.43) return `초승달형 (${dir})`;
  if (phaseFraction <= 0.57) return `반달형 · 구 (${dir})`;
  if (phaseFraction < 0.92) return `볼록달형 (${dir})`;
  return `보름달형 (외합 부근)`;
}

export function computeInferiorPlanetSystem(
  planetId: InferiorPlanetId,
  timestampMs: number
): InferiorPlanetSnapshot {
  const meta = INFERIOR_PLANET_META[planetId];
  const jde = toJde(timestampMs);
  const earthEclip = computeEarthHelioEclip(jde);
  const planetEclip = computeInferiorHelioEclip(planetId, jde);

  const geoEclip: Vec3 = [
    planetEclip[0] - earthEclip[0],
    planetEclip[1] - earthEclip[1],
    planetEclip[2] - earthEclip[2],
  ];
  const distAu = Math.hypot(geoEclip[0], geoEclip[1], geoEclip[2]);
  const rPlanetAu = Math.hypot(planetEclip[0], planetEclip[1], planetEclip[2]);
  const rEarthAu = Math.hypot(earthEclip[0], earthEclip[1], earthEclip[2]);

  // Phase angle (Sun - Planet - Earth)
  const cosPhase = Math.max(
    -1,
    Math.min(1, (rPlanetAu * rPlanetAu + distAu * distAu - rEarthAu * rEarthAu) / (2 * rPlanetAu * distAu))
  );
  const phaseAngleDeg = Math.acos(cosPhase) * RAD2DEG;
  const phaseFraction = (1 + cosPhase) * 0.5;

  // Solar elongation (Planet - Earth - Sun)
  const cosElong = Math.max(
    -1,
    Math.min(1, (rEarthAu * rEarthAu + distAu * distAu - rPlanetAu * rPlanetAu) / (2 * rEarthAu * distAu))
  );
  const elongationDeg = Math.acos(cosElong) * RAD2DEG;

  // East vs West of Sun using ecliptic longitude difference
  const sunLon = Math.atan2(-earthEclip[1], -earthEclip[0]);
  const planetLon = Math.atan2(geoEclip[1], geoEclip[0]);
  let dLon = norm360((planetLon - sunLon) * RAD2DEG);
  if (dLon > 180) dLon -= 360;
  // Positive dLon = planet is East of Sun -> Evening sky (sets after Sun in West)
  const elongationSide: 'east' | 'west' = dLon >= 0 ? 'east' : 'west';

  // In upright view (East left -x, West right +x):
  // Evening (East of Sun) -> Sun is to the West (+x, right) -> right limb is bright (+1).
  // Morning (West of Sun) -> Sun is to the East (-x, left) -> left limb is bright (-1).
  const brightLimbSignX: 1 | -1 = elongationSide === 'east' ? 1 : -1;

  // Apparent diameter (arcseconds)
  const apparentDiameterArcsec = 2 * ((meta.radiusKm / (distAu * AU_KM)) * RAD2DEG * 3600);

  // Visual magnitude (Meeus Ch. 41 / Mallama & Hilton 2018 approx)
  const i = phaseAngleDeg;
  const i2 = i * i;
  const i3 = i2 * i;
  let magnitude: number;
  if (planetId === 'Mercury') {
    magnitude = -0.42 + 5 * Math.log10(rPlanetAu * distAu) + 0.038 * i - 0.000273 * i2 + 2.0e-6 * i3;
  } else {
    magnitude = -4.4 + 5 * Math.log10(rPlanetAu * distAu) + 0.0009 * i + 0.000239 * i2 - 6.5e-7 * i3;
  }

  // Solar hazard & observing window classification
  const solarHazardWarning =
    planetId === 'Venus' ? elongationDeg < 15 : elongationDeg < 10;

  let observingWindowStatus: InferiorPlanetSnapshot['observingWindowStatus'];
  let observingWindowLabelKo: string;
  if (planetId === 'Mercury') {
    if (elongationDeg >= 16) {
      observingWindowStatus = 'optimal';
      observingWindowLabelKo =
        elongationSide === 'east' ? '최적 관측창 (저녁 서쪽 박명)' : '최적 관측창 (새벽 동쪽 박명)';
    } else if (elongationDeg >= 10) {
      observingWindowStatus = 'marginal';
      observingWindowLabelKo = '저고도 주의 (쌍안경 탐색 권장)';
    } else {
      observingWindowStatus = 'unobservable';
      observingWindowLabelKo = '관측 불가 (태양 근접 구간)';
    }
  } else {
    if (elongationDeg >= 20) {
      observingWindowStatus = 'optimal';
      observingWindowLabelKo =
        elongationSide === 'east' ? '관측 호기 (저녁 서쪽 하늘)' : '관측 호기 (새벽 동쪽 하늘)';
    } else if (elongationDeg >= 12) {
      observingWindowStatus = 'marginal';
      observingWindowLabelKo = '저고도 · 큰 초승달 (태양 주의)';
    } else {
      observingWindowStatus = 'unobservable';
      observingWindowLabelKo = '태양 근접 위험 (합 부근)';
    }
  }

  // Geocentric equatorial RA/Dec of planet and Sun
  const planetRaDec = vecToRaDec(eclipticToEquatorial(geoEclip));
  const sunRaDec = vecToRaDec(
    eclipticToEquatorial([-earthEclip[0], -earthEclip[1], -earthEclip[2]])
  );

  return {
    planetId,
    timestampMs,
    apparentDiameterArcsec,
    distanceAu: distAu,
    heliocentricAu: rPlanetAu,
    phaseFraction,
    phaseAngleDeg,
    phaseLabelKo: getPhaseLabelKo(phaseFraction, elongationSide),
    brightLimbSignX,
    magnitude,
    elongationDeg,
    elongationSide,
    solarHazardWarning,
    observingWindowStatus,
    observingWindowLabelKo,
    earthHelio: { x: earthEclip[0], y: earthEclip[1] },
    planetHelio: { x: planetEclip[0], y: planetEclip[1] },
    planetRaDeg: planetRaDec.raDeg,
    planetDecDeg: planetRaDec.decDeg,
    sunRaDeg: sunRaDec.raDeg,
    sunDecDeg: sunRaDec.decDeg,
  };
}

export interface InferiorConfigEvent {
  id: string;
  type: 'greatest_east' | 'greatest_west' | 'inferior_conj' | 'superior_conj';
  labelKo: string;
  shortTag: string;
  timestampMs: number;
  daysFromRef: number;
  elongationDeg: number;
  diameterArcsec: number;
  phasePct: number;
}

/**
 * Find the next upcoming major configurations (Greatest E/W Elongation, Inferior/Superior Conjunction)
 * across one full synodic cycle from `refMs`.
 */
export function findUpcomingInferiorEvents(
  planetId: InferiorPlanetId,
  refMs: number
): InferiorConfigEvent[] {
  const meta = INFERIOR_PLANET_META[planetId];
  const scanDays = Math.ceil(meta.synodicDays * 1.05);
  const stepDays = planetId === 'Mercury' ? 1 : 3;

  const evalAt = (ms: number) => computeInferiorPlanetSystem(planetId, ms);

  const refineExtremum = (
    centerMs: number,
    windowDays: number,
    mode: 'maxElong' | 'minElong'
  ): number => {
    let lo = centerMs - windowDays * DAY_MS;
    let hi = centerMs + windowDays * DAY_MS;
    for (let iter = 0; iter < 16; iter++) {
      const m1 = lo + (hi - lo) / 3;
      const m2 = hi - (hi - lo) / 3;
      const v1 = evalAt(m1).elongationDeg;
      const v2 = evalAt(m2).elongationDeg;
      const takeLeft = mode === 'maxElong' ? v1 > v2 : v1 < v2;
      if (takeLeft) hi = m2;
      else lo = m1;
    }
    return Math.round((lo + hi) * 0.5);
  };

  const samples: { ms: number; elong: number; side: 'east' | 'west'; dist: number }[] = [];
  for (let d = -stepDays; d <= scanDays + stepDays; d += stepDays) {
    const ms = refMs + d * DAY_MS;
    const s = evalAt(ms);
    samples.push({ ms, elong: s.elongationDeg, side: s.elongationSide, dist: s.distanceAu });
  }

  const events: InferiorConfigEvent[] = [];
  const seenTypes = new Set<string>();

  for (let idx = 1; idx < samples.length - 1; idx++) {
    const prev = samples[idx - 1];
    const cur = samples[idx];
    const next = samples[idx + 1];

    // Local maximum of elongation -> Greatest Eastern or Western Elongation
    if (cur.elong >= prev.elong && cur.elong >= next.elong && cur.elong > 14) {
      const exactMs = refineExtremum(cur.ms, stepDays * 1.5, 'maxElong');
      if (exactMs >= refMs - DAY_MS * 0.5) {
        const s = evalAt(exactMs);
        const type = s.elongationSide === 'east' ? 'greatest_east' : 'greatest_west';
        if (!seenTypes.has(type)) {
          seenTypes.add(type);
          events.push({
            id: `${type}_${exactMs}`,
            type,
            labelKo:
              type === 'greatest_east'
                ? '동방최대이각 (저녁 서쪽)'
                : '서방최대이각 (새벽 동쪽)',
            shortTag: type === 'greatest_east' ? 'GEE' : 'GWE',
            timestampMs: exactMs,
            daysFromRef: Math.round((exactMs - refMs) / DAY_MS),
            elongationDeg: s.elongationDeg,
            diameterArcsec: s.apparentDiameterArcsec,
            phasePct: s.phaseFraction * 100,
          });
        }
      }
    }

    // Local minimum of elongation -> Inferior or Superior Conjunction
    if (cur.elong <= prev.elong && cur.elong <= next.elong && cur.elong < 12) {
      const exactMs = refineExtremum(cur.ms, stepDays * 1.5, 'minElong');
      if (exactMs >= refMs - DAY_MS * 0.5) {
        const s = evalAt(exactMs);
        const isInferior = s.distanceAu < 1.0;
        const type = isInferior ? 'inferior_conj' : 'superior_conj';
        if (!seenTypes.has(type)) {
          seenTypes.add(type);
          events.push({
            id: `${type}_${exactMs}`,
            type,
            labelKo: isInferior ? '내합 (최대 시직경 · 초승달)' : '외합 (최소 시직경 · 보름달)',
            shortTag: isInferior ? 'IC' : 'SC',
            timestampMs: exactMs,
            daysFromRef: Math.round((exactMs - refMs) / DAY_MS),
            elongationDeg: s.elongationDeg,
            diameterArcsec: s.apparentDiameterArcsec,
            phasePct: s.phaseFraction * 100,
          });
        }
      }
    }
  }

  events.sort((a, b) => a.timestampMs - b.timestampMs);
  return events;
}

export interface InferiorTrendSample {
  timestampMs: number;
  offsetDays: number;
  phasePct: number;
  diameterArcsec: number;
  elongationDeg: number;
  elongationSide: 'east' | 'west';
}

/**
 * Sample Phase (%) vs Apparent Diameter (") inverse trend curve centered on `centerMs`.
 */
export function computeInferiorTrendData(
  planetId: InferiorPlanetId,
  centerMs: number,
  spanDays: number,
  sampleCount = 64
): InferiorTrendSample[] {
  const halfMs = (spanDays * DAY_MS) / 2;
  const startMs = centerMs - halfMs;
  const out: InferiorTrendSample[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const frac = i / sampleCount;
    const ms = startMs + frac * spanDays * DAY_MS;
    const s = computeInferiorPlanetSystem(planetId, ms);
    out.push({
      timestampMs: ms,
      offsetDays: (ms - startMs) / DAY_MS,
      phasePct: s.phaseFraction * 100,
      diameterArcsec: s.apparentDiameterArcsec,
      elongationDeg: s.elongationDeg,
      elongationSide: s.elongationSide,
    });
  }
  return out;
}

export interface TwilightAltitudePoint {
  timestampMs: number;
  offsetMinFromSunEvent: number;
  sunAltDeg: number;
  planetAltDeg: number;
  planetAzDeg: number;
}

export interface TwilightGuideData {
  mode: 'evening' | 'morning';
  /** Timestamp of Sunset (evening) or Sunrise (morning), or null at polar day/night */
  sunEventMs: number | null;
  civilTwilightMs: number | null;
  nauticalTwilightMs: number | null;
  astroTwilightMs: number | null;
  planetAltAtSunEventDeg: number | null;
  planetAltAtCivilDeg: number | null;
  planetAltAtNauticalDeg: number | null;
  planetAzAtCivilDeg: number | null;
  /** Duration (minutes) planet remains above horizon after sunset (or before sunrise) */
  visibleMinutesAfterSun: number | null;
  /** Curve samples spanning [-15m .. +105m] around sunset (or [-105m .. +15m] around sunrise) */
  curve: TwilightAltitudePoint[];
}

/**
 * Compute Sunrise/Sunset-coupled twilight altitude curve for Mercury or Venus
 * at the observer's location (latDeg, lonDeg) on the selected local day.
 */
export function computeInferiorTwilightGuide(
  planetId: InferiorPlanetId,
  timestampMs: number,
  latDeg: number,
  lonDeg: number
): TwilightGuideData {
  const baseSnap = computeInferiorPlanetSystem(planetId, timestampMs);
  const mode: 'evening' | 'morning' = baseSnap.elongationSide === 'east' ? 'evening' : 'morning';

  // Anchor search on local noon of the selected timestamp
  const d = new Date(timestampMs);
  d.setHours(12, 0, 0, 0);
  const localNoonMs = d.getTime();

  const sunAltAt = (ms: number): number => {
    const s = computeInferiorPlanetSystem(planetId, ms);
    const lst = getLSTDeg(ms, lonDeg);
    return equatorialToHorizontal(s.sunRaDeg, s.sunDecDeg, lst, latDeg).altDeg;
  };

  const planetAltAzAt = (ms: number): { altDeg: number; azDeg: number } => {
    const s = computeInferiorPlanetSystem(planetId, ms);
    const lst = getLSTDeg(ms, lonDeg);
    return equatorialToHorizontal(s.planetRaDeg, s.planetDecDeg, lst, latDeg);
  };

  // Search for crossing of target Sun altitude (-0.833° sunset/sunrise, -6° civil, -12° nautical, -18° astro)
  const findSunCrossing = (targetAltDeg: number): number | null => {
    // Evening: search localNoon .. localNoon + 12h (descending)
    // Morning: search localNoon - 12h .. localNoon (ascending)
    const startMs = mode === 'evening' ? localNoonMs : localNoonMs - 12 * 3600000;
    const endMs = mode === 'evening' ? localNoonMs + 12 * 3600000 : localNoonMs;
    const stepMs = 15 * 60000;
    let prevMs = startMs;
    let prevAlt = sunAltAt(prevMs);

    for (let t = startMs + stepMs; t <= endMs; t += stepMs) {
      const alt = sunAltAt(t);
      const crossed =
        mode === 'evening'
          ? prevAlt >= targetAltDeg && alt <= targetAltDeg
          : prevAlt <= targetAltDeg && alt >= targetAltDeg;
      if (crossed) {
        let lo = prevMs;
        let hi = t;
        for (let iter = 0; iter < 12; iter++) {
          const mid = (lo + hi) * 0.5;
          const midAlt = sunAltAt(mid);
          if ((mode === 'evening' && midAlt > targetAltDeg) || (mode === 'morning' && midAlt < targetAltDeg)) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        return Math.round((lo + hi) * 0.5);
      }
      prevMs = t;
      prevAlt = alt;
    }
    return null;
  };

  const sunEventMs = findSunCrossing(-0.833);
  const civilTwilightMs = findSunCrossing(-6);
  const nauticalTwilightMs = findSunCrossing(-12);
  const astroTwilightMs = findSunCrossing(-18);

  const planetAltAtSunEventDeg = sunEventMs !== null ? planetAltAzAt(sunEventMs).altDeg : null;
  const civilPt = civilTwilightMs !== null ? planetAltAzAt(civilTwilightMs) : null;
  const planetAltAtCivilDeg = civilPt ? civilPt.altDeg : null;
  const planetAzAtCivilDeg = civilPt ? civilPt.azDeg : null;
  const planetAltAtNauticalDeg =
    nauticalTwilightMs !== null ? planetAltAzAt(nauticalTwilightMs).altDeg : null;

  const curve: TwilightAltitudePoint[] = [];
  let visibleMinutesAfterSun: number | null = null;

  if (sunEventMs !== null) {
    // Evening: -15m to +120m from Sunset; Morning: -120m to +15m from Sunrise
    const startOff = mode === 'evening' ? -15 : -120;
    const endOff = mode === 'evening' ? 120 : 15;
    for (let m = startOff; m <= endOff; m += 5) {
      const tMs = sunEventMs + m * 60000;
      const pAltAz = planetAltAzAt(tMs);
      curve.push({
        timestampMs: tMs,
        offsetMinFromSunEvent: m,
        sunAltDeg: sunAltAt(tMs),
        planetAltDeg: pAltAz.altDeg,
        planetAzDeg: pAltAz.azDeg,
      });
    }

    // Estimate duration planet stays above 0° after sunset (or before sunrise)
    if (planetAltAtSunEventDeg !== null && planetAltAtSunEventDeg > 0) {
      const dir = mode === 'evening' ? 1 : -1;
      let prevM = 0;
      let prevA = planetAltAtSunEventDeg;
      for (let m = 5; m <= 240; m += 5) {
        const a = planetAltAzAt(sunEventMs + dir * m * 60000).altDeg;
        if (a <= 0) {
          const frac = prevA / Math.max(0.01, prevA - a);
          visibleMinutesAfterSun = Math.round(prevM + frac * 5);
          break;
        }
        prevM = m;
        prevA = a;
      }
      if (visibleMinutesAfterSun === null) visibleMinutesAfterSun = 240;
    } else {
      visibleMinutesAfterSun = 0;
    }
  }

  return {
    mode,
    sunEventMs,
    civilTwilightMs,
    nauticalTwilightMs,
    astroTwilightMs,
    planetAltAtSunEventDeg,
    planetAltAtCivilDeg,
    planetAltAtNauticalDeg,
    planetAzAtCivilDeg,
    visibleMinutesAfterSun,
    curve,
  };
}
