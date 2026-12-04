import type { CometVectorData, SolarSystemBody, ThemeMode } from '../types/astronomy';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const GAUSS_K = 0.01720209895; // Gaussian gravitational constant (rad / day)

/**
 * Official IAU Minor Planet Center (MPC) comet orbital elements JSON record
 * (`cometels.json` / `cometels.json.gz`).
 */
export interface MpcCometJsonRecord {
  Comet_num?: number | string;
  Orbit_type?: string;
  Provisional_packed_desig?: string;
  Number?: string | number;
  Year_of_perihelion?: number | string;
  Month_of_perihelion?: number | string;
  Day_of_perihelion?: number | string;
  Perihelion_dist?: number | string;
  e?: number | string;
  Peri?: number | string;
  Node?: number | string;
  i?: number | string;
  Epoch_year?: number | string;
  Epoch_month?: number | string;
  Epoch_day?: number | string;
  H?: number | string;
  G?: number | string;
  Designation_and_name?: string;
  Name?: string;
  Ref?: string;
  // Also tolerate normalized camelCase fields when reading saved local bundles
  id?: string;
  packedId?: string;
  name?: string;
  koName?: string;
  orbitType?: string;
  tpJd?: number;
  tpIso?: string;
  q?: number;
  w0?: number;
  N0?: number;
  i0?: number;
  H0?: number;
  K0?: number;
  epochIso?: string;
}

export interface NormalizedMpcComet {
  id: string;
  packedId: string;
  cometNum?: number;
  name: string;
  koName?: string;
  orbitType: string;
  tpJd: number;
  tpIso: string;
  q: number;
  e: number;
  w0: number;
  N0: number;
  i0: number;
  H0: number;
  K0: number;
  epochIso?: string;
  ref?: string;
}

export interface ParseMpcCometJsonOptions {
  excludeDisappeared?: boolean;
  maxCount?: number;
  resolveKoName?: (name: string, explicitKo?: string) => string;
  referenceJd?: number;
}

export interface CometOrbitalPlaneState {
  xOrb: number; // AU along perihelion axis P
  yOrb: number; // AU along perpendicular axis Q
  vxOrb: number; // AU/day along P
  vyOrb: number; // AU/day along Q
  r: number; // Heliocentric distance (AU)
}

export interface SunCometVectorResult {
  raDeg: number;
  decDeg: number;
  distAu: number; // Geocentric distance Δ (AU)
  helioDistAu: number; // Heliocentric distance r (AU)
  phasePct: number;
  elongationDeg: number;
  tailPaDeg: number; // Anti-solar Ion (Type I) tail position angle (0..360°, N through E)
  cometVector: CometVectorData;
}

export interface CometDrawOptions {
  ctx: CanvasRenderingContext2D;
  body: SolarSystemBody;
  pt: { x: number; y: number };
  baseR: number;
  isSelected: boolean;
  theme: ThemeMode;
  fovDeg: number;
  pxPerDeg: number;
  projectSkyPoint: (raDeg: number, decDeg: number) => { x: number; y: number } | null;
}

export const MPC_COMET_JSON_URLS = [
  'https://minorplanetcenter.net/Extended_Files/cometels.json.gz',
  'https://www.minorplanetcenter.net/Extended_Files/cometels.json.gz',
] as const;

function norm360(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

export function gregorianDateToJd(year: number, month: number, dayFloat: number): number {
  const intDay = Math.floor(dayFloat);
  const fracDay = dayFloat - intDay;
  const utcMs = Date.UTC(year, month - 1, intDay, 0, 0, 0);
  return utcMs / 86400000 + 2440587.5 + fracDay;
}

function jdToIsoDate(jd: number): string {
  const ms = (jd - 2440587.5) * 86400000;
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return '';
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

export function isDisappearedCometRecord(name: string, orbitType?: string): boolean {
  if ((orbitType || '').trim().toUpperCase() === 'D') return true;
  return /^(?:\d+)?D\//i.test(name.trim());
}

/**
 * Decompress a gzipped ArrayBuffer in modern browsers using DecompressionStream.
 * If the buffer is already plain UTF-8 text/JSON, decodes it directly.
 */
export async function decodePossiblyGzippedText(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGzip) {
    return new TextDecoder('utf-8').decode(bytes);
  }
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('이 브라우저는 .gz 압축 해제를 지원하지 않습니다. 압축을 푼 JSON 파일을 사용해 주세요.');
  }
  const ds = new DecompressionStream('gzip');
  const stream = new Response(bytes).body;
  if (!stream) {
    throw new Error('GZIP 스트림을 읽을 수 없습니다.');
  }
  const decompressedStream = stream.pipeThrough(ds);
  return await new Response(decompressedStream).text();
}

/**
 * Parse MPC official comet orbital elements JSON (`cometels.json` array or `{ comets: [...] }` bundle)
 * into clean, validated orbital elements ready for Keplerian propagation.
 */
export function parseMpcCometJsonData(
  input: unknown,
  options: ParseMpcCometJsonOptions = {}
): NormalizedMpcComet[] {
  const {
    excludeDisappeared = true,
    maxCount = 2000,
    resolveKoName,
    referenceJd = Date.now() / 86400000 + 2440587.5,
  } = options;

  let payload: unknown = input;
  if (typeof payload === 'string') {
    const trimmed = payload.trimStart();
    if (!trimmed || (!trimmed.startsWith('[') && !trimmed.startsWith('{'))) return [];
    try {
      payload = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }

  const rows: unknown[] = Array.isArray(payload)
    ? payload
    : payload &&
      typeof payload === 'object' &&
      Array.isArray((payload as { comets?: unknown[] }).comets)
    ? (payload as { comets: unknown[] }).comets
    : [];

  if (rows.length === 0) return [];

  const parsed: NormalizedMpcComet[] = [];
  const seenIds = new Set<string>();

  for (const rawRow of rows) {
    if (!rawRow || typeof rawRow !== 'object') continue;
    const r = rawRow as MpcCometJsonRecord;

    const year = Number(r.Year_of_perihelion);
    const month = Number(r.Month_of_perihelion);
    const day = Number(r.Day_of_perihelion);
    const q = Number(r.Perihelion_dist ?? r.q);
    const e = Number(r.e);
    const w0 = Number(r.Peri ?? r.w0);
    const N0 = Number(r.Node ?? r.N0);
    const i0 = Number(r.i ?? r.i0);

    const rawName = String(r.Designation_and_name || r.name || r.Name || '').trim();
    const cometNumRaw = Number(r.Comet_num);
    const cometNum = Number.isInteger(cometNumRaw) && cometNumRaw > 0 ? cometNumRaw : undefined;
    const rawOrbitType = String(r.Orbit_type || r.orbitType || '').trim().toUpperCase();
    const inferredOrbitMatch = rawName.match(/^(\d+[PD]|[CPADI]\b)/i);
    const orbitType =
      rawOrbitType || (inferredOrbitMatch ? inferredOrbitMatch[1].slice(-1).toUpperCase() : 'C');

    const name =
      rawName ||
      (cometNum !== undefined ? `${cometNum}${orbitType}` : String(r.Provisional_packed_desig || '').trim());

    const tpJd = Number.isFinite(Number(r.tpJd))
      ? Number(r.tpJd)
      : Number.isInteger(year) &&
        Number.isInteger(month) &&
        month >= 1 &&
        month <= 12 &&
        Number.isFinite(day) &&
        day >= 0 &&
        day <= 32
      ? gregorianDateToJd(year, month, day)
      : NaN;

    if (
      !name ||
      !Number.isFinite(tpJd) ||
      !Number.isFinite(q) ||
      q <= 0.001 ||
      q > 120 ||
      !Number.isFinite(e) ||
      e < 0 ||
      e > 25 ||
      !Number.isFinite(w0) ||
      !Number.isFinite(N0) ||
      !Number.isFinite(i0)
    ) {
      continue;
    }

    if (excludeDisappeared && isDisappearedCometRecord(name, orbitType)) {
      continue;
    }

    const packedId = String(
      r.Provisional_packed_desig ||
        r.packedId ||
        (cometNum !== undefined ? `${String(cometNum).padStart(4, '0')}${orbitType}` : '') ||
        r.Number ||
        name
    ).trim();

    const slug = (packedId || name).replace(/[^A-Za-z0-9/_-]/g, '_');
    const id = typeof r.id === 'string' && r.id.startsWith('COMET_') ? r.id : `COMET_${slug}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const H0Raw = Number(r.H ?? r.H0);
    const K0Raw = Number(r.G ?? r.K0);
    const H0 = Number.isFinite(H0Raw) ? H0Raw : 10.0;
    const K0 = Number.isFinite(K0Raw) ? K0Raw : 4.0;

    const tpIso =
      typeof r.tpIso === 'string' && r.tpIso
        ? r.tpIso
        : Number.isInteger(year) && Number.isInteger(month) && Number.isFinite(day)
        ? `${year}-${String(month).padStart(2, '0')}-${String(Math.floor(day)).padStart(2, '0')}`
        : jdToIsoDate(tpJd);

    const epochY = Number(r.Epoch_year);
    const epochM = Number(r.Epoch_month);
    const epochD = Number(r.Epoch_day);
    const epochIso =
      typeof r.epochIso === 'string' && r.epochIso
        ? r.epochIso
        : Number.isInteger(epochY) && Number.isInteger(epochM) && Number.isFinite(epochD)
        ? `${epochY}-${String(epochM).padStart(2, '0')}-${String(Math.floor(epochD)).padStart(2, '0')}`
        : undefined;

    const ref = typeof r.Ref === 'string' && r.Ref.trim() ? r.Ref.trim() : undefined;

    parsed.push({
      id,
      packedId,
      cometNum,
      name,
      koName: resolveKoName ? resolveKoName(name, r.koName) : r.koName || name,
      orbitType,
      tpJd,
      tpIso,
      q,
      e,
      w0,
      N0,
      i0,
      H0,
      K0,
      epochIso,
      ref,
    });
  }

  // If the dataset exceeds maxCount, prioritize comets nearest current perihelion and periodic comets
  if (parsed.length > maxCount) {
    parsed.sort((a, b) => {
      const scoreA = Math.abs(a.tpJd - referenceJd) * (a.orbitType === 'P' ? 0.55 : 1);
      const scoreB = Math.abs(b.tpJd - referenceJd) * (b.orbitType === 'P' ? 0.55 : 1);
      return scoreA - scoreB;
    });
    return parsed.slice(0, maxCount);
  }

  return parsed;
}

/**
 * Directly fetch & parse MPC's official gzipped JSON dataset (`cometels.json.gz`) from browser
 * (used as CORS fallback when Express proxy `/api/mpc/comets` is unavailable on static hosting).
 */
export async function fetchDirectMpcCometJson(
  resolveKoName?: (name: string, explicitKo?: string) => string
): Promise<{ sourceUrl: string; comets: NormalizedMpcComet[] }> {
  let lastError: Error | null = null;
  for (const url of MPC_COMET_JSON_URLS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/gzip,application/json,*/*;q=0.8' },
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      const text = await decodePossiblyGzippedText(buf);
      const comets = parseMpcCometJsonData(text, { resolveKoName });
      if (comets.length > 0) {
        return { sourceUrl: url, comets };
      }
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err : new Error('MPC JSON 요청 실패');
    }
  }
  throw lastError || new Error('MPC 공식 cometels.json.gz 데이터를 불러오지 못했습니다.');
}

// ---------------------------------------------------------------------------
// 2. Universal Conic-Section State Solver & 3D Sun-Comet Vector Geometry
// ---------------------------------------------------------------------------

function stumpffC2C3(z: number): { c2: number; c3: number } {
  if (z > 1e-4) {
    const s = Math.sqrt(z);
    return {
      c2: (1 - Math.cos(s)) / z,
      c3: (s - Math.sin(s)) / (s * z),
    };
  }
  if (z < -1e-4) {
    const s = Math.sqrt(-z);
    return {
      c2: (Math.cosh(s) - 1) / -z,
      c3: (Math.sinh(s) - s) / (-z * s),
    };
  }
  return {
    c2: 0.5 - z / 24 + (z * z) / 720 - (z * z * z) / 40320,
    c3: 1 / 6 - z / 120 + (z * z) / 5040 - (z * z * z) / 362880,
  };
}

/**
 * Solve comet orbital-plane position (xOrb, yOrb) [AU] AND analytical orbital velocity (vxOrb, vyOrb) [AU/day]
 * from time since perihelion dtDays = jd - tpJd, perihelion q (AU), and eccentricity e.
 * Handles elliptic (e < 1), parabolic (e = 1), and hyperbolic (e > 1, e.g. interstellar 3I/ATLAS) seamlessly.
 */
export function solveCometOrbitalState(
  dtDays: number,
  q: number,
  e: number
): CometOrbitalPlaneState | null {
  if (!Number.isFinite(dtDays) || !Number.isFinite(q) || q <= 0 || !Number.isFinite(e) || e < 0) {
    return null;
  }

  // Elliptic branch with fast orbital-period reduction
  if (e < 0.995) {
    const a = q / (1 - e);
    const nRadPerDay = GAUSS_K / Math.pow(a, 1.5);
    const twoPi = Math.PI * 2;
    let M = (nRadPerDay * dtDays) % twoPi;
    if (M > Math.PI) M -= twoPi;
    if (M < -Math.PI) M += twoPi;

    let E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
    for (let iter = 0; iter < 14; iter++) {
      const f = E - e * Math.sin(E) - M;
      const fp = 1 - e * Math.cos(E);
      const dE = f / fp;
      E -= dE;
      if (Math.abs(dE) < 1e-10) break;
    }
    const sinE = Math.sin(E);
    const cosE = Math.cos(E);
    const sqrtOneMinusE2 = Math.sqrt(Math.max(0, 1 - e * e));
    const xOrb = a * (cosE - e);
    const yOrb = a * sqrtOneMinusE2 * sinE;
    const r = Math.max(1e-6, Math.hypot(xOrb, yOrb));
    const kSqrtAOverR = (GAUSS_K * Math.sqrt(a)) / r;
    const vxOrb = -kSqrtAOverR * sinE;
    const vyOrb = kSqrtAOverR * sqrtOneMinusE2 * cosE;
    return { xOrb, yOrb, vxOrb, vyOrb, r };
  }

  // Hyperbolic explicit branch for strong hyperbolas (e > 1.05, e.g. 2I/Borisov, 3I/ATLAS)
  if (e > 1.05) {
    const aHyp = q / (e - 1);
    const Mh = (GAUSS_K / Math.pow(aHyp, 1.5)) * dtDays;
    if (!Number.isFinite(Mh) || Math.abs(Mh) > 1e8) return null;
    const sign = Mh >= 0 ? 1 : -1;
    let H = sign * Math.log((2 * Math.abs(Mh)) / e + 1.8);
    if (Math.abs(Mh) < 1) H = Mh / (e - 1);
    for (let iter = 0; iter < 18; iter++) {
      if (Math.abs(H) > 25) return null;
      const sh = Math.sinh(H);
      const ch = Math.cosh(H);
      const f = e * sh - H - Mh;
      const fp = e * ch - 1;
      if (!Number.isFinite(f) || !Number.isFinite(fp) || fp <= 1e-12) break;
      const dH = f / fp;
      H -= dH;
      if (Math.abs(dH) < 1e-10) break;
    }
    if (Math.abs(H) > 25) return null;
    const sh = Math.sinh(H);
    const ch = Math.cosh(H);
    const sqrtE2Minus1 = Math.sqrt(Math.max(0, e * e - 1));
    const xOrb = aHyp * (e - ch);
    const yOrb = aHyp * sqrtE2Minus1 * sh;
    const r = Math.max(1e-6, aHyp * (e * ch - 1));
    const kSqrtAOverR = (GAUSS_K * Math.sqrt(aHyp)) / r;
    const vxOrb = -kSqrtAOverR * sh;
    const vyOrb = kSqrtAOverR * sqrtE2Minus1 * ch;
    if (!Number.isFinite(xOrb) || !Number.isFinite(yOrb) || !Number.isFinite(r)) return null;
    return { xOrb, yOrb, vxOrb, vyOrb, r };
  }

  // Universal-variable (Stumpff) solver for near-parabolic (0.995 <= e <= 1.05)
  const alpha = (1 - e) / q;
  const target = GAUSS_K * dtDays;
  const W = (1.5 * target) / (Math.SQRT2 * Math.pow(q, 1.5));
  const Y = Math.cbrt(W + Math.sqrt(W * W + 1));
  const sBarker = Y - 1 / Y;
  let chi = Math.sqrt(2 * q) * sBarker;

  for (let iter = 0; iter < 20; iter++) {
    const z = alpha * chi * chi;
    if (z < -600) return null;
    const { c2, c3 } = stumpffC2C3(z);
    const f = q * chi + e * chi * chi * chi * c3 - target;
    const fp = q + e * chi * chi * c2;
    if (!Number.isFinite(f) || !Number.isFinite(fp) || fp <= 1e-12) break;
    const dChi = f / fp;
    chi -= dChi;
    if (Math.abs(dChi) < 1e-9) break;
  }

  const z = alpha * chi * chi;
  if (!Number.isFinite(z) || z < -600) return null;
  const { c2, c3 } = stumpffC2C3(z);
  const sqrtQ1PlusE = Math.sqrt(q * (1 + e));
  const xOrb = q - chi * chi * c2;
  const yOrb = sqrtQ1PlusE * chi * (1 - z * c3);
  const r = Math.hypot(xOrb, yOrb);
  if (!Number.isFinite(xOrb) || !Number.isFinite(yOrb) || !Number.isFinite(r) || r <= 1e-6) {
    return null;
  }
  const vxOrb = (-GAUSS_K * chi * (1 - z * c3)) / r;
  const vyOrb = (GAUSS_K * sqrtQ1PlusE * (1 - z * c2)) / r;
  return { xOrb, yOrb, vxOrb, vyOrb, r };
}

function eclipticVecToEquatorialRaDec(
  x: number,
  y: number,
  z: number,
  obliquityDeg: number
): { raDeg: number; decDeg: number } {
  const eps = obliquityDeg * DEG2RAD;
  const cosE = Math.cos(eps);
  const sinE = Math.sin(eps);
  const xEq = x;
  const yEq = y * cosE - z * sinE;
  const zEq = y * sinE + z * cosE;
  const raDeg = norm360(Math.atan2(yEq, xEq) * RAD2DEG);
  const decDeg = Math.atan2(zEq, Math.hypot(xEq, yEq)) * RAD2DEG;
  return { raDeg, decDeg };
}

function sphericalPositionAngleDeg(
  ra1Deg: number,
  dec1Deg: number,
  ra2Deg: number,
  dec2Deg: number
): number {
  const ra1 = ra1Deg * DEG2RAD;
  const dec1 = dec1Deg * DEG2RAD;
  const ra2 = ra2Deg * DEG2RAD;
  const dec2 = dec2Deg * DEG2RAD;
  const dRa = ra2 - ra1;
  return norm360(
    Math.atan2(
      Math.sin(dRa) * Math.cos(dec2),
      Math.cos(dec1) * Math.sin(dec2) - Math.sin(dec1) * Math.cos(dec2) * Math.cos(dRa)
    ) * RAD2DEG
  );
}

function sphericalSeparationDeg(
  ra1Deg: number,
  dec1Deg: number,
  ra2Deg: number,
  dec2Deg: number
): number {
  const ra1 = ra1Deg * DEG2RAD;
  const dec1 = dec1Deg * DEG2RAD;
  const ra2 = ra2Deg * DEG2RAD;
  const dec2 = dec2Deg * DEG2RAD;
  const cosSep =
    Math.sin(dec1) * Math.sin(dec2) + Math.cos(dec1) * Math.cos(dec2) * Math.cos(ra2 - ra1);
  return Math.acos(Math.max(-1, Math.min(1, cosSep))) * RAD2DEG;
}

/**
 * Compute full 3D Sun-Comet vector geometry, anti-solar Type I Ion Tail vector,
 * curved Type II Dust Tail vector (blended toward -velocity), foreshortening factor,
 * and physical coma/tail angular extents on the celestial sphere.
 */
export function computeSunCometVectorGeometry(
  comet: Pick<NormalizedMpcComet, 'tpJd' | 'q' | 'e' | 'w0' | 'N0' | 'i0' | 'H0' | 'K0'>,
  jd: number,
  sunGeoEcl: { xs: number; ys: number; zs?: number; rSun: number },
  obliquityDeg: number
): SunCometVectorResult | null {
  const dtDays = jd - comet.tpJd;
  const orb = solveCometOrbitalState(dtDays, comet.q, comet.e);
  if (!orb || orb.r > 80) return null;

  const NRad = comet.N0 * DEG2RAD;
  const iRad = comet.i0 * DEG2RAD;
  const wRad = comet.w0 * DEG2RAD;
  const cosN = Math.cos(NRad);
  const sinN = Math.sin(NRad);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);
  const cosW = Math.cos(wRad);
  const sinW = Math.sin(wRad);

  // Perifocal -> Heliocentric Ecliptic J2000 basis vectors P, Q
  const Px = cosN * cosW - sinN * sinW * cosI;
  const Py = sinN * cosW + cosN * sinW * cosI;
  const Pz = sinW * sinI;
  const Qx = -cosN * sinW - sinN * cosW * cosI;
  const Qy = -sinN * sinW + cosN * cosW * cosI;
  const Qz = cosW * sinI;

  // 1) Sun -> Comet 3D heliocentric vector r_vec = (xh, yh, zh) [AU]
  const xh = Px * orb.xOrb + Qx * orb.yOrb;
  const yh = Py * orb.xOrb + Qy * orb.yOrb;
  const zh = Pz * orb.xOrb + Qz * orb.yOrb;
  const r = Math.max(1e-6, Math.hypot(xh, yh, zh));

  // Unit anti-solar vector (Sun -> Comet direction)
  const ux = xh / r;
  const uy = yh / r;
  const uz = zh / r;

  // 2) Heliocentric orbital velocity vector v_vec [AU/day]
  const vxh = Px * orb.vxOrb + Qx * orb.vyOrb;
  const vyh = Py * orb.vxOrb + Qy * orb.vyOrb;
  const vzh = Pz * orb.vxOrb + Qz * orb.vyOrb;
  const vMag = Math.max(1e-9, Math.hypot(vxh, vyh, vzh));
  const vxU = vxh / vMag;
  const vyU = vyh / vMag;
  const vzU = vzh / vMag;

  // 3) Earth -> Comet 3D geocentric vector Δ_vec = r_vec + r_sun_geo
  const zs = sunGeoEcl.zs ?? 0;
  const xg = xh + sunGeoEcl.xs;
  const yg = yh + sunGeoEcl.ys;
  const zg = zh + zs;
  const distAu = Math.hypot(xg, yg, zg);
  if (!Number.isFinite(distAu) || distAu < 0.002) return null;

  const dxU = xg / distAu;
  const dyU = yg / distAu;
  const dzU = zg / distAu;

  const eqHead = eclipticVecToEquatorialRaDec(xg, yg, zg, obliquityDeg);

  // 4) Foreshortening: angle ψ between anti-solar vector u_hat and Earth->Comet line of sight Δ_hat
  const cosPsi = Math.max(-1, Math.min(1, ux * dxU + uy * dyU + uz * dzU));
  const foreshortening = Math.sqrt(Math.max(0, 1 - cosPsi * cosPsi)); // sin(ψ) ∈ [0..1]

  // Phase & Solar Elongation
  const rSun = sunGeoEcl.rSun;
  const cosFv = Math.max(
    -1,
    Math.min(1, (r * r + distAu * distAu - rSun * rSun) / (2 * r * distAu))
  );
  const phasePct = Math.round(((1 + cosFv) / 2) * 100);
  const cosElong = Math.max(
    -1,
    Math.min(1, (rSun * rSun + distAu * distAu - r * r) / (2 * rSun * distAu))
  );
  const elongationDeg = Math.acos(cosElong) * RAD2DEG;

  // 5) Outgassing activity index (0..1): sublimation peaks inside ~2.8 AU, modulated by intrinsic brightness H0
  const thermalFactor = Math.max(0, Math.min(1, 1.35 / Math.pow(Math.max(0.28, r), 1.45)));
  const intrinsicFactor = Math.max(0.22, Math.min(1.45, (14.5 - comet.H0) / 8.5));
  const activity = Math.max(0.05, Math.min(1.0, thermalFactor * intrinsicFactor * 0.85));

  // Physical tail length in AU (ion tail straight along u_hat; dust tail curved toward -v_hat)
  const ionPhysicalAu = Math.max(
    0.008,
    Math.min(0.45, 0.012 + 0.14 * activity * Math.pow(Math.max(0.35, 1.4 / r), 0.7))
  );
  const dustPhysicalAu = ionPhysicalAu * (0.64 + 0.16 * Math.min(1, intrinsicFactor));

  // Step 3D tip of Type I Ion Tail strictly along Sun -> Comet anti-solar vector
  const ionStepAu = Math.min(ionPhysicalAu, distAu * 0.45);
  const eqIonTip = eclipticVecToEquatorialRaDec(
    xg + ux * ionStepAu,
    yg + uy * ionStepAu,
    zg + uz * ionStepAu,
    obliquityDeg
  );
  // Accurate infinitesimal PA (avoids distortion when ionStepAu is large)
  const paStep = Math.min(0.02, distAu * 0.05);
  const eqIonPa = eclipticVecToEquatorialRaDec(
    xg + ux * paStep,
    yg + uy * paStep,
    zg + uz * paStep,
    obliquityDeg
  );
  const ionTailPaDeg = sphericalPositionAngleDeg(
    eqHead.raDeg,
    eqHead.decDeg,
    eqIonPa.raDeg,
    eqIonPa.decDeg
  );
  const ionTailLengthDeg = sphericalSeparationDeg(
    eqHead.raDeg,
    eqHead.decDeg,
    eqIonTip.raDeg,
    eqIonTip.decDeg
  );

  // Step 3D curve & tip of Type II Dust Tail: blend Sun->Comet anti-solar vector (+u) with trailing orbit vector (-v)
  const blendUnit = (wAntiSolar: number, wAntiVel: number) => {
    const bx = ux * wAntiSolar - vxU * wAntiVel;
    const by = uy * wAntiSolar - vyU * wAntiVel;
    const bz = uz * wAntiSolar - vzU * wAntiVel;
    const len = Math.hypot(bx, by, bz) || 1;
    return { x: bx / len, y: by / len, z: bz / len };
  };
  const dustMidDir = blendUnit(0.8, 0.2);
  const dustTipDir = blendUnit(0.58, 0.42);
  const dustStepAu = Math.min(dustPhysicalAu, distAu * 0.42);

  const eqDustMid = eclipticVecToEquatorialRaDec(
    xg + dustMidDir.x * (dustStepAu * 0.55),
    yg + dustMidDir.y * (dustStepAu * 0.55),
    zg + dustMidDir.z * (dustStepAu * 0.55),
    obliquityDeg
  );
  const eqDustTip = eclipticVecToEquatorialRaDec(
    xg + dustTipDir.x * dustStepAu,
    yg + dustTipDir.y * dustStepAu,
    zg + dustTipDir.z * dustStepAu,
    obliquityDeg
  );
  const eqDustPa = eclipticVecToEquatorialRaDec(
    xg + dustTipDir.x * paStep,
    yg + dustTipDir.y * paStep,
    zg + dustTipDir.z * paStep,
    obliquityDeg
  );
  const dustTailPaDeg = sphericalPositionAngleDeg(
    eqHead.raDeg,
    eqHead.decDeg,
    eqDustPa.raDeg,
    eqDustPa.decDeg
  );
  const dustTailLengthDeg = sphericalSeparationDeg(
    eqHead.raDeg,
    eqHead.decDeg,
    eqDustTip.raDeg,
    eqDustTip.decDeg
  );

  // Physical coma angular radius in arcminutes (typical coma radius 30,000 - 220,000 km)
  const comaRadiusKm = (32000 + 185000 * activity) * Math.max(0.45, Math.min(1.4, intrinsicFactor));
  const comaRadiusAu = comaRadiusKm / 149597870.7;
  const comaRadiusArcmin = Math.max(
    0.25,
    Math.min(45, (comaRadiusAu / distAu) * RAD2DEG * 60)
  );

  return {
    raDeg: eqHead.raDeg,
    decDeg: eqHead.decDeg,
    distAu,
    helioDistAu: r,
    phasePct,
    elongationDeg,
    tailPaDeg: ionTailPaDeg,
    cometVector: {
      antiSolarEcl: [Number(ux.toFixed(4)), Number(uy.toFixed(4)), Number(uz.toFixed(4))],
      ionTailPaDeg: Number(ionTailPaDeg.toFixed(1)),
      dustTailPaDeg: Number(dustTailPaDeg.toFixed(1)),
      ionTailTipRa: eqIonTip.raDeg,
      ionTailTipDec: eqIonTip.decDeg,
      dustTailCurveRa: eqDustMid.raDeg,
      dustTailCurveDec: eqDustMid.decDeg,
      dustTailTipRa: eqDustTip.raDeg,
      dustTailTipDec: eqDustTip.decDeg,
      foreshortening: Number(foreshortening.toFixed(3)),
      activity: Number(activity.toFixed(3)),
      comaRadiusArcmin: Number(comaRadiusArcmin.toFixed(2)),
      ionTailLengthDeg: Number(ionTailLengthDeg.toFixed(2)),
      dustTailLengthDeg: Number(dustTailLengthDeg.toFixed(2)),
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Star-Chart Canvas Coma & Dual-Tail (Ion + Dust) Renderer
// ---------------------------------------------------------------------------

/**
 * Visualize a comet on the 2D star chart canvas using its precomputed 3D Sun-Comet vector:
 * - Type II Dust Tail: soft curved fan lagging toward the trailing orbital velocity vector
 * - Type I Ion/Plasma Tail: crisp straight anti-solar beam aligned with the Sun->Comet vector
 * - Multi-layered Coma: C2/CN glowing radial coma scaled by activity & true angular size
 * - Pinpoint False Nucleus: crisp astrometric core
 */
export function drawCometVisualization(opts: CometDrawOptions): void {
  const { ctx, body, pt, baseR, isSelected, theme, fovDeg, pxPerDeg, projectSkyPoint } = opts;
  const cv = body.cometVector;

  // Fallback tangent screen direction along anti-solar PA if exact sky tip cannot be projected
  const computeTangentDirection = (paDeg: number): { ux: number; uy: number } => {
    const epsDeg = Math.min(0.14, Math.max(0.002, fovDeg * 0.006));
    const pN = projectSkyPoint(body.ra, Math.min(89.95, body.dec + epsDeg));
    const cosDecSafe = Math.max(0.12, Math.cos(body.dec * DEG2RAD));
    const pE = projectSkyPoint(norm360(body.ra + epsDeg / cosDecSafe), body.dec);
    if (pN && pE) {
      const nx = pN.x - pt.x;
      const ny = pN.y - pt.y;
      const nLen = Math.hypot(nx, ny) || 1;
      const ex = pE.x - pt.x;
      const ey = pE.y - pt.y;
      const eLen = Math.hypot(ex, ey) || 1;
      const paRad = paDeg * DEG2RAD;
      const tx = (nx / nLen) * Math.cos(paRad) + (ex / eLen) * Math.sin(paRad);
      const ty = (ny / nLen) * Math.cos(paRad) + (ey / eLen) * Math.sin(paRad);
      const tLen = Math.hypot(tx, ty) || 1;
      return { ux: tx / tLen, uy: ty / tLen };
    }
    return { ux: 0.72, uy: -0.69 };
  };

  const activity = cv?.activity ?? Math.max(0.25, Math.min(1, (14 - body.mag) / 9));
  const foreshortening = cv?.foreshortening ?? 0.78;
  const brightnessFactor = Math.max(0.3, Math.min(1.65, (14.5 - body.mag) / 7.5));

  // Resolve exact screen-space Sun->Comet anti-solar Ion Tail vector
  const pIonTip = cv ? projectSkyPoint(cv.ionTailTipRa, cv.ionTailTipDec) : null;
  let ionUx = 0.72;
  let ionUy = -0.69;
  let trueIonPx = 0;

  if (pIonTip) {
    const dx = pIonTip.x - pt.x;
    const dy = pIonTip.y - pt.y;
    const distPx = Math.hypot(dx, dy);
    if (distPx > 1.5 && distPx < 4000) {
      ionUx = dx / distPx;
      ionUy = dy / distPx;
      trueIonPx = distPx;
    } else {
      const fallback = computeTangentDirection(cv?.ionTailPaDeg ?? body.tailPaDeg ?? 45);
      ionUx = fallback.ux;
      ionUy = fallback.uy;
      trueIonPx = (cv?.ionTailLengthDeg ?? 0.35) * pxPerDeg;
    }
  } else {
    const fallback = computeTangentDirection(cv?.ionTailPaDeg ?? body.tailPaDeg ?? 45);
    ionUx = fallback.ux;
    ionUy = fallback.uy;
    trueIonPx = (cv?.ionTailLengthDeg ?? 0.35) * pxPerDeg;
  }

  // Blend true sky-angular length with readable chart-symbol minimum scaled by activity & foreshortening
  const minSymbolTailPx = (10 + 18 * activity * brightnessFactor) * (0.3 + 0.7 * foreshortening);
  const maxTailPx = isSelected ? 190 : 145;
  const ionTailLen = Math.max(
    minSymbolTailPx * (isSelected ? 1.18 : 1.0),
    Math.min(maxTailPx, trueIonPx)
  );

  // Coma radius: combine real angular radius (comaRadiusArcmin) with readable minimum
  const trueComaPx = cv ? (cv.comaRadiusArcmin / 60) * pxPerDeg : 0;
  const comaR = Math.max(
    Math.max(4.6, baseR * (1.25 + 0.55 * activity)),
    Math.min(34, trueComaPx * 0.85)
  );

  // Resolve curved Type II Dust Tail screen points
  const pDustMid = cv ? projectSkyPoint(cv.dustTailCurveRa, cv.dustTailCurveDec) : null;
  const pDustTip = cv ? projectSkyPoint(cv.dustTailTipRa, cv.dustTailTipDec) : null;

  let dustEndX = pt.x + ionUx * (ionTailLen * 0.72);
  let dustEndY = pt.y + ionUy * (ionTailLen * 0.72);
  let dustCtrlX = pt.x + ionUx * (ionTailLen * 0.42);
  let dustCtrlY = pt.y + ionUy * (ionTailLen * 0.42);
  let hasDistinctDustVector = false;

  if (pDustTip && pDustMid) {
    const ddx = pDustTip.x - pt.x;
    const ddy = pDustTip.y - pt.y;
    const dLen = Math.hypot(ddx, ddy);
    const mdx = pDustMid.x - pt.x;
    const mdy = pDustMid.y - pt.y;
    const mLen = Math.hypot(mdx, mdy);
    if (dLen > 1.2 && dLen < 4000 && mLen > 0.6) {
      const dustLen = Math.max(ionTailLen * 0.56, Math.min(ionTailLen * 0.92, dLen));
      const dUx = ddx / dLen;
      const dUy = ddy / dLen;
      const mUx = mdx / mLen;
      const mUy = mdy / mLen;
      dustEndX = pt.x + dUx * dustLen;
      dustEndY = pt.y + dUy * dustLen;
      dustCtrlX = pt.x + mUx * (dustLen * 0.56);
      dustCtrlY = pt.y + mUy * (dustLen * 0.56);
      hasDistinctDustVector = true;
    }
  }
  if (!hasDistinctDustVector) {
    const dustFallback = computeTangentDirection(
      cv?.dustTailPaDeg ?? norm360((body.tailPaDeg ?? 45) + 16)
    );
    const dustLen = ionTailLen * 0.74;
    dustEndX = pt.x + dustFallback.ux * dustLen;
    dustEndY = pt.y + dustFallback.uy * dustLen;
    dustCtrlX = pt.x + (ionUx * 0.65 + dustFallback.ux * 0.35) * (dustLen * 0.54);
    dustCtrlY = pt.y + (ionUy * 0.65 + dustFallback.uy * 0.35) * (dustLen * 0.54);
  }

  ctx.save();

  const ionEndX = pt.x + ionUx * ionTailLen;
  const ionEndY = pt.y + ionUy * ionTailLen;
  const ionPerpX = -ionUy;
  const ionPerpY = ionUx;

  // 1. Type II Dust Tail (broad, warm curved fan lagging behind anti-solar vector)
  if (activity > 0.12 && foreshortening > 0.12) {
    const ddx = dustEndX - pt.x;
    const ddy = dustEndY - pt.y;
    const dLen = Math.hypot(ddx, ddy) || 1;
    const dustPerpX = -ddy / dLen;
    const dustPerpY = ddx / dLen;
    const dustHalfStart = Math.max(1.6, comaR * 0.34);
    const dustHalfEnd = Math.max(5.5, comaR * 1.15 + dLen * 0.16);
    const dustAlphaScale = Math.min(1, 0.45 + 0.55 * activity) * Math.min(1, 0.35 + 0.65 * foreshortening);

    const dustGrad = ctx.createLinearGradient(pt.x, pt.y, dustEndX, dustEndY);
    if (theme === 'red') {
      dustGrad.addColorStop(0, `rgba(248, 113, 113, ${(0.34 * dustAlphaScale).toFixed(3)})`);
      dustGrad.addColorStop(0.55, `rgba(220, 38, 38, ${(0.14 * dustAlphaScale).toFixed(3)})`);
      dustGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    } else if (theme === 'white') {
      dustGrad.addColorStop(0, `rgba(180, 83, 9, ${(0.24 * dustAlphaScale).toFixed(3)})`);
      dustGrad.addColorStop(0.6, `rgba(217, 119, 6, ${(0.09 * dustAlphaScale).toFixed(3)})`);
      dustGrad.addColorStop(1, 'rgba(217, 119, 6, 0)');
    } else {
      dustGrad.addColorStop(0, `rgba(254, 243, 199, ${(0.38 * dustAlphaScale).toFixed(3)})`);
      dustGrad.addColorStop(0.45, `rgba(253, 224, 147, ${(0.18 * dustAlphaScale).toFixed(3)})`);
      dustGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    }

    ctx.fillStyle = dustGrad;
    ctx.beginPath();
    ctx.moveTo(pt.x + dustPerpX * dustHalfStart, pt.y + dustPerpY * dustHalfStart);
    ctx.quadraticCurveTo(
      dustCtrlX + dustPerpX * (dustHalfEnd * 0.52),
      dustCtrlY + dustPerpY * (dustHalfEnd * 0.52),
      dustEndX + dustPerpX * dustHalfEnd,
      dustEndY + dustPerpY * dustHalfEnd
    );
    ctx.lineTo(dustEndX - dustPerpX * dustHalfEnd, dustEndY - dustPerpY * dustHalfEnd);
    ctx.quadraticCurveTo(
      dustCtrlX - dustPerpX * (dustHalfEnd * 0.42),
      dustCtrlY - dustPerpY * (dustHalfEnd * 0.42),
      pt.x - dustPerpX * dustHalfStart,
      pt.y - dustPerpY * dustHalfStart
    );
    ctx.closePath();
    ctx.fill();
  }

  // 2. Type I Ion / Plasma Tail (straight luminous anti-solar beam along exact Sun->Comet vector)
  if (foreshortening > 0.06) {
    const ionHalfStart = Math.max(1.0, comaR * 0.2);
    const ionHalfEnd = Math.max(2.6, comaR * 0.52 + ionTailLen * 0.045);
    const ionAlphaScale = Math.min(1, 0.5 + 0.5 * activity) * Math.min(1, 0.3 + 0.7 * foreshortening);

    const ionGrad = ctx.createLinearGradient(pt.x, pt.y, ionEndX, ionEndY);
    if (theme === 'red') {
      ionGrad.addColorStop(0, `rgba(252, 165, 165, ${(0.6 * ionAlphaScale).toFixed(3)})`);
      ionGrad.addColorStop(0.55, `rgba(239, 68, 68, ${(0.24 * ionAlphaScale).toFixed(3)})`);
      ionGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    } else if (theme === 'white') {
      ionGrad.addColorStop(0, `rgba(14, 116, 144, ${(0.48 * ionAlphaScale).toFixed(3)})`);
      ionGrad.addColorStop(0.55, `rgba(2, 132, 199, ${(0.18 * ionAlphaScale).toFixed(3)})`);
      ionGrad.addColorStop(1, 'rgba(2, 132, 199, 0)');
    } else {
      ionGrad.addColorStop(0, `rgba(125, 211, 252, ${(0.64 * ionAlphaScale).toFixed(3)})`);
      ionGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(0.28 * ionAlphaScale).toFixed(3)})`);
      ionGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    }

    ctx.fillStyle = ionGrad;
    ctx.beginPath();
    ctx.moveTo(pt.x + ionPerpX * ionHalfStart, pt.y + ionPerpY * ionHalfStart);
    ctx.lineTo(ionEndX + ionPerpX * ionHalfEnd, ionEndY + ionPerpY * ionHalfEnd);
    ctx.lineTo(ionEndX - ionPerpX * ionHalfEnd, ionEndY - ionPerpY * ionHalfEnd);
    ctx.lineTo(pt.x - ionPerpX * ionHalfStart, pt.y - ionPerpY * ionHalfStart);
    ctx.closePath();
    ctx.fill();

    // Crisp central plasma spine along Sun->Comet vector
    const spineGrad = ctx.createLinearGradient(pt.x, pt.y, ionEndX, ionEndY);
    if (theme === 'red') {
      spineGrad.addColorStop(0, `rgba(254, 202, 202, ${(0.72 * ionAlphaScale).toFixed(3)})`);
      spineGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    } else if (theme === 'white') {
      spineGrad.addColorStop(0, `rgba(8, 145, 178, ${(0.6 * ionAlphaScale).toFixed(3)})`);
      spineGrad.addColorStop(1, 'rgba(8, 145, 178, 0)');
    } else {
      spineGrad.addColorStop(0, `rgba(224, 242, 254, ${(0.75 * ionAlphaScale).toFixed(3)})`);
      spineGrad.addColorStop(0.55, `rgba(103, 232, 249, ${(0.28 * ionAlphaScale).toFixed(3)})`);
      spineGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    }
    ctx.strokeStyle = spineGrad;
    ctx.lineWidth = isSelected ? 1.35 : 0.95;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(ionEndX, ionEndY);
    ctx.stroke();

    // When selected, show a subtle anti-solar vector guide arrow at the tail tip
    if (isSelected) {
      const vecEndX = pt.x + ionUx * (ionTailLen + 10);
      const vecEndY = pt.y + ionUy * (ionTailLen + 10);
      ctx.save();
      ctx.strokeStyle =
        theme === 'red'
          ? 'rgba(252, 165, 165, 0.65)'
          : theme === 'white'
          ? 'rgba(14, 116, 144, 0.55)'
          : 'rgba(125, 211, 252, 0.65)';
      ctx.lineWidth = 0.9;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(pt.x + ionUx * (comaR + 2), pt.y + ionUy * (comaR + 2));
      ctx.lineTo(vecEndX, vecEndY);
      ctx.stroke();
      ctx.setLineDash([]);
      // Small directional arrowhead showing Sun -> Comet vector
      const headLen = 5;
      ctx.beginPath();
      ctx.moveTo(vecEndX, vecEndY);
      ctx.lineTo(
        vecEndX - ionUx * headLen + ionPerpX * 2.5,
        vecEndY - ionUy * headLen + ionPerpY * 2.5
      );
      ctx.moveTo(vecEndX, vecEndY);
      ctx.lineTo(
        vecEndX - ionUx * headLen - ionPerpX * 2.5,
        vecEndY - ionUy * headLen - ionPerpY * 2.5
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3. Multi-layered Coma (outer diffuse CN/C2 halo + bright inner condensation)
  const outerComaR = comaR * 1.48;
  const outerGrad = ctx.createRadialGradient(pt.x, pt.y, comaR * 0.15, pt.x, pt.y, outerComaR);
  if (theme === 'red') {
    outerGrad.addColorStop(0, 'rgba(239, 68, 68, 0.44)');
    outerGrad.addColorStop(0.55, 'rgba(220, 38, 38, 0.16)');
    outerGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
  } else if (theme === 'white') {
    outerGrad.addColorStop(0, 'rgba(13, 148, 136, 0.30)');
    outerGrad.addColorStop(0.55, 'rgba(14, 116, 144, 0.11)');
    outerGrad.addColorStop(1, 'rgba(14, 116, 144, 0)');
  } else {
    // Classic greenish-cyan C2 Swan-band outer coma
    outerGrad.addColorStop(0, 'rgba(94, 234, 212, 0.44)');
    outerGrad.addColorStop(0.52, 'rgba(45, 212, 191, 0.17)');
    outerGrad.addColorStop(1, 'rgba(45, 212, 191, 0)');
  }
  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, outerComaR, 0, Math.PI * 2);
  ctx.fill();

  const innerComaGrad = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, comaR);
  if (theme === 'red') {
    innerComaGrad.addColorStop(0, 'rgba(254, 202, 202, 0.96)');
    innerComaGrad.addColorStop(0.45, 'rgba(239, 68, 68, 0.55)');
    innerComaGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  } else if (theme === 'white') {
    innerComaGrad.addColorStop(0, 'rgba(14, 116, 144, 0.92)');
    innerComaGrad.addColorStop(0.5, 'rgba(13, 148, 136, 0.34)');
    innerComaGrad.addColorStop(1, 'rgba(14, 116, 144, 0)');
  } else {
    innerComaGrad.addColorStop(0, 'rgba(240, 253, 255, 0.98)');
    innerComaGrad.addColorStop(0.38, 'rgba(153, 246, 228, 0.65)');
    innerComaGrad.addColorStop(0.75, 'rgba(103, 232, 249, 0.24)');
    innerComaGrad.addColorStop(1, 'rgba(103, 232, 249, 0)');
  }
  ctx.fillStyle = innerComaGrad;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, comaR, 0, Math.PI * 2);
  ctx.fill();

  // 4. Crisp astrometric false-nucleus core
  ctx.fillStyle = theme === 'white' ? '#0F766E' : theme === 'red' ? '#FECACA' : '#F0FDFA';
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, isSelected ? 2.2 : 1.65, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
