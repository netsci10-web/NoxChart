import { CatalogSnapshot } from '../data/catalogLoader';
import { DeepSkyObject, SolarSystemBody, Star } from '../types/astronomy';
import { angularDistanceDeg, DEG2RAD, equatorialToHorizontal, getLSTDeg, RAD2DEG } from './astronomy';
import { getSolarSystemBodies } from './solarSystem';

export interface TangentFieldStar {
  id: string;
  ra: number;
  dec: number;
  mag: number;
  bv: number;
  dEastDeg: number;
  dNorthDeg: number;
  label?: string;
}

export interface TangentFieldDso {
  id: string;
  altId?: string;
  label: string;
  type: DeepSkyObject['type'];
  ra: number;
  dec: number;
  mag: number;
  majAxArcmin: number;
  dEastDeg: number;
  dNorthDeg: number;
  sepDeg: number;
}

export interface ProperMotionInfo {
  rateArcsecPerHr: number;
  rateArcsecPerMin: number;
  paDeg: number;
  dEastArcsecPerHr: number;
  dNorthArcsecPerHr: number;
  isFastNeo: boolean;
}

export interface TrackSamplePoint {
  timestampMs: number;
  offsetHours: number;
  ra: number;
  dec: number;
  dEastDeg: number;
  dNorthDeg: number;
  mag: number;
}

export interface AnnualLightcurvePoint {
  timestampMs: number;
  offsetDays: number;
  mag: number;
  elongationDeg: number;
  distAu: number;
  helioDistAu: number;
}

export interface AnnualLightcurveResult {
  points: AnnualLightcurvePoint[];
  minMag: number;
  maxMag: number;
  brightestPoint: AnnualLightcurvePoint;
  oppositionPoint: AnnualLightcurvePoint | null;
}

export interface AtmosphericExtinctionResult {
  altDeg: number;
  azDeg: number;
  sunAltDeg: number;
  airmass: number | null;
  deltaMag: number;
  perceivedMag: number;
  aboveHorizon: boolean;
}

export interface CometCobsEstimate {
  m1: number;
  m2: number;
  comaArcmin: number;
  dc: number; // 0..9 Degree of Condensation
  dcDescKo: string;
  ionTailDeg: number;
  dustTailDeg: number;
  tailPaDeg: number;
  maxUnguidedExpSec: number;
}

const DAY_MS = 86400000;

/**
 * Exact gnomonic tangent-plane projection from (centerRaDeg, centerDecDeg)
 * returning sky offsets in degrees (+East, +North).
 */
export function projectTangentPlane(
  raDeg: number,
  decDeg: number,
  centerRaDeg: number,
  centerDecDeg: number
): { dEastDeg: number; dNorthDeg: number } | null {
  const a0 = centerRaDeg * DEG2RAD;
  const d0 = centerDecDeg * DEG2RAD;
  const a = raDeg * DEG2RAD;
  const d = decDeg * DEG2RAD;

  const sinD0 = Math.sin(d0);
  const cosD0 = Math.cos(d0);
  const sinD = Math.sin(d);
  const cosD = Math.cos(d);
  const cosDa = Math.cos(a - a0);
  const sinDa = Math.sin(a - a0);

  const cosC = sinD0 * sinD + cosD0 * cosD * cosDa;
  if (cosC <= 0.05) return null;

  const dEastDeg = ((cosD * sinDa) / cosC) * RAD2DEG;
  const dNorthDeg = ((cosD0 * sinD - sinD0 * cosD * cosDa) / cosC) * RAD2DEG;
  return { dEastDeg, dNorthDeg };
}

/**
 * Query real NoxChart catalog stars within `radiusDeg` around (centerRa, centerDec).
 */
export function queryFieldStars(
  centerRa: number,
  centerDec: number,
  radiusDeg: number,
  catalogs: CatalogSnapshot,
  maxMag = 11.5,
  limit = 220
): TangentFieldStar[] {
  const decMin = centerDec - radiusDeg - 0.15;
  const decMax = centerDec + radiusDeg + 0.15;
  const cosDec = Math.max(0.08, Math.cos(centerDec * DEG2RAD));
  const raSpan = Math.min(180, (radiusDeg + 0.2) / cosDec);

  const inRaBox = (ra: number) => {
    let diff = Math.abs(ra - centerRa);
    if (diff > 180) diff = 360 - diff;
    return diff <= raSpan;
  };

  const results: TangentFieldStar[] = [];
  const seenKeys = new Set<string>();

  const pushStar = (st: Star) => {
    if (st.mag > maxMag) return;
    if (st.dec < decMin || st.dec > decMax) return;
    if (!inRaBox(st.ra)) return;
    const proj = projectTangentPlane(st.ra, st.dec, centerRa, centerDec);
    if (!proj) return;
    if (Math.hypot(proj.dEastDeg, proj.dNorthDeg) > radiusDeg * 1.18) return;

    const bucketKey = `${Math.round(st.ra * 180)}_${Math.round(st.dec * 180)}`;
    if (seenKeys.has(bucketKey)) return;
    seenKeys.add(bucketKey);

    results.push({
      id: st.id,
      ra: st.ra,
      dec: st.dec,
      mag: st.mag,
      bv: st.bv ?? 0.5,
      dEastDeg: proj.dEastDeg,
      dNorthDeg: proj.dNorthDeg,
      label: st.koName || st.bayer || st.flamsteed || st.name,
    });
  };

  for (const st of catalogs.brightStars) pushStar(st);
  for (const st of catalogs.deepStars) pushStar(st);
  for (const st of catalogs.gaiaStars) pushStar(st);

  results.sort((a, b) => a.mag - b.mag);
  return results.slice(0, limit);
}

/**
 * Query real NoxChart DSOs (Messier, Caldwell, NGC/IC) within `radiusDeg` for comet/asteroid conjunction alerts.
 */
export function queryFieldDsos(
  centerRa: number,
  centerDec: number,
  radiusDeg: number,
  catalogs: CatalogSnapshot,
  maxMag = 12.5
): TangentFieldDso[] {
  const results: TangentFieldDso[] = [];
  const seen = new Set<string>();

  const pushDso = (dso: DeepSkyObject) => {
    if (dso.mag > maxMag && !/^M\s?\d+/i.test(dso.id)) return;
    if (Math.abs(dso.dec - centerDec) > radiusDeg + 0.25) return;
    const sepDeg = angularDistanceDeg(centerRa, centerDec, dso.ra, dso.dec);
    if (sepDeg > radiusDeg * 1.15) return;
    const normId = dso.id.replace(/\s+/g, '').toUpperCase();
    if (seen.has(normId)) return;
    seen.add(normId);

    const proj = projectTangentPlane(dso.ra, dso.dec, centerRa, centerDec);
    if (!proj) return;

    results.push({
      id: dso.id,
      altId: dso.altId,
      label: dso.koName ? `${dso.id} ${dso.koName}` : dso.id,
      type: dso.type,
      ra: dso.ra,
      dec: dso.dec,
      mag: dso.mag,
      majAxArcmin: Number.isFinite(dso.majAx) && dso.majAx > 0 ? dso.majAx : 4,
      dEastDeg: proj.dEastDeg,
      dNorthDeg: proj.dNorthDeg,
      sepDeg,
    });
  };

  for (const d of catalogs.dsosBright) pushDso(d);
  for (const d of catalogs.caldwell) pushDso(d);
  for (const d of catalogs.dsosDeep) pushDso(d);

  results.sort((a, b) => a.sepDeg - b.sepDeg);
  return results.slice(0, 18);
}

/**
 * Compute real-time sky proper motion speed ("/hr, "/min, PA) for any solar system body.
 */
export function computeBodyProperMotion(
  bodyId: string,
  timestampMs: number
): ProperMotionInfo {
  const halfStepMs = 1800000; // ±30 min = 1 hour total
  const prev = getSolarSystemBodies(timestampMs - halfStepMs).find((b) => b.id === bodyId);
  const next = getSolarSystemBodies(timestampMs + halfStepMs).find((b) => b.id === bodyId);
  const mid = getSolarSystemBodies(timestampMs).find((b) => b.id === bodyId);

  if (!prev || !next || !mid) {
    return {
      rateArcsecPerHr: 0,
      rateArcsecPerMin: 0,
      paDeg: 90,
      dEastArcsecPerHr: 0,
      dNorthArcsecPerHr: 0,
      isFastNeo: false,
    };
  }

  let dRa = next.ra - prev.ra;
  if (dRa > 180) dRa -= 360;
  if (dRa < -180) dRa += 360;
  const dEastArcsecPerHr = dRa * Math.cos(mid.dec * DEG2RAD) * 3600;
  const dNorthArcsecPerHr = (next.dec - prev.dec) * 3600;
  const rateArcsecPerHr = Math.hypot(dEastArcsecPerHr, dNorthArcsecPerHr);
  const rateArcsecPerMin = rateArcsecPerHr / 60;
  let paDeg = Math.atan2(dEastArcsecPerHr, dNorthArcsecPerHr) * RAD2DEG;
  if (paDeg < 0) paDeg += 360;

  return {
    rateArcsecPerHr,
    rateArcsecPerMin,
    paDeg,
    dEastArcsecPerHr,
    dNorthArcsecPerHr,
    isFastNeo: rateArcsecPerHr >= 120,
  };
}

/**
 * Sample a sky track centered on `centerMs` over `±halfSpanHours` relative to center body coords.
 */
export function computeBodySkyTrack(
  bodyId: string,
  centerMs: number,
  halfSpanHours: number,
  sampleOffsetsHours: number[]
): { center: SolarSystemBody | null; points: TrackSamplePoint[] } {
  const center = getSolarSystemBodies(centerMs).find((b) => b.id === bodyId) ?? null;
  if (!center) return { center: null, points: [] };

  const points: TrackSamplePoint[] = [];
  for (const offH of sampleOffsetsHours) {
    if (Math.abs(offH) > halfSpanHours + 0.001) continue;
    const t = centerMs + offH * 3600000;
    const b = getSolarSystemBodies(t).find((x) => x.id === bodyId);
    if (!b) continue;
    const proj = projectTangentPlane(b.ra, b.dec, center.ra, center.dec);
    if (!proj) continue;
    points.push({
      timestampMs: t,
      offsetHours: offH,
      ra: b.ra,
      dec: b.dec,
      dEastDeg: proj.dEastDeg,
      dNorthDeg: proj.dNorthDeg,
      mag: b.mag,
    });
  }
  return { center, points };
}

/**
 * Compute annual (±180d) brightness & elongation lightcurve for asteroids and comets.
 */
export function computeAnnualLightcurve(
  bodyId: string,
  centerMs: number,
  spanDays = 360,
  samples = 72
): AnnualLightcurveResult | null {
  const half = spanDays / 2;
  const points: AnnualLightcurvePoint[] = [];

  for (let i = 0; i <= samples; i++) {
    const offDays = -half + (i / samples) * spanDays;
    const t = centerMs + offDays * DAY_MS;
    const b = getSolarSystemBodies(t).find((x) => x.id === bodyId);
    if (!b) continue;
    points.push({
      timestampMs: t,
      offsetDays: offDays,
      mag: b.mag,
      elongationDeg: b.elongationDeg,
      distAu: b.distAu,
      helioDistAu: b.helioDistAu ?? b.distAu,
    });
  }

  if (points.length === 0) return null;

  let minMag = Infinity;
  let maxMag = -Infinity;
  let brightestPoint = points[0];
  let oppositionPoint: AnnualLightcurvePoint | null = null;
  let bestElong = -1;

  for (const pt of points) {
    if (pt.mag < minMag) {
      minMag = pt.mag;
      brightestPoint = pt;
    }
    if (pt.mag > maxMag) maxMag = pt.mag;
    if (pt.elongationDeg > bestElong) {
      bestElong = pt.elongationDeg;
      oppositionPoint = pt;
    }
  }
  if (bestElong < 135) oppositionPoint = null;

  return {
    points,
    minMag,
    maxMag,
    brightestPoint,
    oppositionPoint,
  };
}

/**
 * Compute local altitude, Rozenberg airmass, and atmospheric extinction (Δm) for a target.
 */
export function computeAtmosphericExtinction(
  raDeg: number,
  decDeg: number,
  baseMag: number,
  timestampMs: number,
  latDeg: number,
  lonDeg: number,
  kCoeff = 0.25
): AtmosphericExtinctionResult {
  const lst = getLSTDeg(timestampMs, lonDeg);
  const hz = equatorialToHorizontal(raDeg, decDeg, lst, latDeg);
  const sun = getSolarSystemBodies(timestampMs).find((b) => b.id === 'Sun');
  const sunAltDeg = sun ? equatorialToHorizontal(sun.ra, sun.dec, lst, latDeg).altDeg : -18;

  if (hz.altDeg <= 0.5) {
    return {
      altDeg: hz.altDeg,
      azDeg: hz.azDeg,
      sunAltDeg,
      airmass: null,
      deltaMag: 0,
      perceivedMag: baseMag,
      aboveHorizon: hz.altDeg > 0,
    };
  }

  const sinH = Math.sin(hz.altDeg * DEG2RAD);
  const airmass = 1 / (sinH + 0.025 * Math.exp(-11 * sinH));
  const deltaMag = Math.max(0, kCoeff * (airmass - 1));
  return {
    altDeg: hz.altDeg,
    azDeg: hz.azDeg,
    sunAltDeg,
    airmass,
    deltaMag,
    perceivedMag: baseMag + deltaMag,
    aboveHorizon: true,
  };
}

/**
 * Derive COBS-standard visual observing metrics for a comet from NoxChart's live CometVectorData.
 */
export function estimateCometCobsMetrics(
  body: SolarSystemBody,
  motion: ProperMotionInfo
): CometCobsEstimate {
  const m1 = body.mag;
  const cv = body.cometVector;
  const activity = cv?.activity ?? 0.45;
  const rHelio = body.helioDistAu ?? 1.5;

  // Degree of Condensation (0 = completely diffuse, 9 = stellar)
  const dcRaw = Math.round(Math.max(1, Math.min(8, 3.2 + activity * 3.8 + (rHelio < 1.0 ? 1.2 : 0))));
  const dcDescKo =
    dcRaw >= 7
      ? '핵 응축 강함 (도심·소구경 식별 유리)'
      : dcRaw >= 4
      ? '중간 응축 (어두운 하늘 코마 선명)'
      : '확산형 코마 (광공해 취약 · 저배율 권장)';

  const m2 = Number((m1 + (dcRaw >= 6 ? 2.4 : 3.6)).toFixed(1));
  const comaArcmin = Number(((cv?.comaRadiusArcmin ?? 2.2) * 2).toFixed(1));
  const ionTailDeg = cv?.ionTailLengthDeg ?? 0.3;
  const dustTailDeg = cv?.dustTailLengthDeg ?? 0.25;
  const tailPaDeg = body.tailPaDeg ?? cv?.ionTailPaDeg ?? 90;

  // Max exposure before comet nucleus trails by > 3 arcseconds at typical astrophotography scale
  const rateArcsecPerSec = motion.rateArcsecPerHr / 3600;
  const maxUnguidedExpSec =
    rateArcsecPerSec > 0.002 ? Math.max(10, Math.min(300, Math.round(3.0 / rateArcsecPerSec))) : 300;

  return {
    m1,
    m2,
    comaArcmin,
    dc: dcRaw,
    dcDescKo,
    ionTailDeg,
    dustTailDeg,
    tailPaDeg,
    maxUnguidedExpSec,
  };
}

export function starBvToHex(bv: number): string {
  if (bv < 0.0) return '#93C5FD';
  if (bv < 0.4) return '#E0F2FE';
  if (bv < 0.8) return '#FEF9C3';
  if (bv < 1.2) return '#FDBA74';
  return '#FCA5A5';
}
