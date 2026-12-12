/**
 * Minimal coordinate helpers for mount drivers: J2000 <-> equinox-of-date (JNow)
 * using IAU 1976 precession (accurate to well under an arcsecond over decades,
 * nutation/aberration ignored — far below GoTo pointing accuracy).
 */
const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const AS2R = D2R / 3600;

export function julianDate(ms = Date.now()): number {
  return ms / 86400000 + 2440587.5;
}

type Mat3 = [number, number, number, number, number, number, number, number, number];

function precessionMatrix(jd: number): Mat3 {
  const T = (jd - 2451545.0) / 36525;
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T) * AS2R;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T) * AS2R;
  const theta = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T) * AS2R;
  const cz = Math.cos(zeta), sz = Math.sin(zeta);
  const cZ = Math.cos(z), sZ = Math.sin(z);
  const ct = Math.cos(theta), st = Math.sin(theta);
  return [
    cz * ct * cZ - sz * sZ, -sz * ct * cZ - cz * sZ, -st * cZ,
    cz * ct * sZ + sz * cZ, -sz * ct * sZ + cz * cZ, -st * sZ,
    cz * st, -sz * st, ct,
  ];
}

function apply(m: Mat3, raDeg: number, decDeg: number, transpose: boolean): { raDeg: number; decDeg: number } {
  const a = raDeg * D2R;
  const d = decDeg * D2R;
  const x = Math.cos(d) * Math.cos(a);
  const y = Math.cos(d) * Math.sin(a);
  const zz = Math.sin(d);
  const X = transpose ? m[0] * x + m[3] * y + m[6] * zz : m[0] * x + m[1] * y + m[2] * zz;
  const Y = transpose ? m[1] * x + m[4] * y + m[7] * zz : m[3] * x + m[4] * y + m[5] * zz;
  const Z = transpose ? m[2] * x + m[5] * y + m[8] * zz : m[6] * x + m[7] * y + m[8] * zz;
  let ra = Math.atan2(Y, X) * R2D;
  if (ra < 0) ra += 360;
  return { raDeg: ra, decDeg: Math.asin(Math.max(-1, Math.min(1, Z))) * R2D };
}

export function j2000ToJNow(raHours: number, decDeg: number, ms = Date.now()) {
  const r = apply(precessionMatrix(julianDate(ms)), raHours * 15, decDeg, false);
  return { raHours: r.raDeg / 15, decDeg: r.decDeg };
}

export function jNowToJ2000(raHours: number, decDeg: number, ms = Date.now()) {
  const r = apply(precessionMatrix(julianDate(ms)), raHours * 15, decDeg, true);
  return { raHours: r.raDeg / 15, decDeg: r.decDeg };
}

export function normalizeHours(h: number): number {
  return ((h % 24) + 24) % 24;
}
