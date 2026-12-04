import express from 'express';
import fs from 'fs';
import type http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.NOXCHART_HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';
const PUBLIC_DATA_DIR = process.env.NOXCHART_PUBLIC_DATA_DIR
  ? path.resolve(process.env.NOXCHART_PUBLIC_DATA_DIR)
  : path.resolve(__dirname, 'public', 'data');
const DOWNLOADS_ROOT_DIR = process.env.NOXCHART_DOWNLOADS_DIR
  ? path.resolve(process.env.NOXCHART_DOWNLOADS_DIR)
  : path.resolve(PUBLIC_DATA_DIR, 'downloads');
const DOWNLOADS_STARS_DIR = path.join(DOWNLOADS_ROOT_DIR, 'stars');
const DOWNLOADS_ASTEROIDS_DIR = path.join(DOWNLOADS_ROOT_DIR, 'asteroids');
const DOWNLOADS_COMETS_DIR = path.join(DOWNLOADS_ROOT_DIR, 'comets');
const ASTEROIDS_DISK_PATH = path.join(DOWNLOADS_ASTEROIDS_DIR, 'mpc-bright-asteroids.json');
const COMETS_DISK_PATH = path.join(DOWNLOADS_COMETS_DIR, 'mpc-comets.json');
const STAR_PACK_FILENAME_RE = /^noxchart_stars_tier[1-6]\.noxstars$/;

function ensureDownloadDirs(): void {
  try {
    fs.mkdirSync(DOWNLOADS_STARS_DIR, { recursive: true });
    fs.mkdirSync(DOWNLOADS_ASTEROIDS_DIR, { recursive: true });
    fs.mkdirSync(DOWNLOADS_COMETS_DIR, { recursive: true });
  } catch {
    // Ignore read-only filesystem environments
  }
}

function writeFileAtomic(filePath: string, data: string | Buffer): boolean {
  try {
    ensureDownloadDirs();
    const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch {
    return false;
  }
}

function readJsonDiskFile<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function refreshStarsDiskManifest(): void {
  try {
    ensureDownloadDirs();
    const entries = fs
      .readdirSync(DOWNLOADS_STARS_DIR)
      .filter((name) => STAR_PACK_FILENAME_RE.test(name))
      .sort()
      .map((fileName) => {
        const full = path.join(DOWNLOADS_STARS_DIR, fileName);
        const stat = fs.statSync(full);
        const match = fileName.match(/tier([1-6])/);
        return {
          fileName,
          tier: match ? Number(match[1]) : 0,
          byteLength: stat.size,
          savedAt: Math.round(stat.mtimeMs),
        };
      });
    writeFileAtomic(
      path.join(DOWNLOADS_STARS_DIR, 'manifest.json'),
      JSON.stringify({ format: 'noxchart-stars-v1', updatedAt: Date.now(), packs: entries }, null, 2)
    );
  } catch {
    // Ignore manifest write failure
  }
}

ensureDownloadDirs();

interface GzippedAsset {
  raw: Buffer;
  gzip: Buffer;
}

const DATA_ASSET_CACHE = new Map<string, GzippedAsset>();
let coreBundleAsset: GzippedAsset | null = null;

function getGzippedDataFile(relPath: string): GzippedAsset | null {
  const safeRel = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(PUBLIC_DATA_DIR, safeRel);
  if (!fullPath.startsWith(PUBLIC_DATA_DIR + path.sep)) return null;

  const cached = DATA_ASSET_CACHE.get(safeRel);
  if (cached) return cached;

  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return null;
  const raw = fs.readFileSync(fullPath);
  const gzip = zlib.gzipSync(raw, { level: 6 });
  const asset = { raw, gzip };
  DATA_ASSET_CACHE.set(safeRel, asset);
  return asset;
}

function getCoreBundleAsset(): GzippedAsset | null {
  if (coreBundleAsset) return coreBundleAsset;
  try {
    const readJsonText = (name: string) => {
      const p = path.join(PUBLIC_DATA_DIR, name);
      return fs.existsSync(p) ? fs.readFileSync(p, 'utf-8') : '[]';
    };
    const combinedJson =
      '{' +
      `"starsBright":${readJsonText('stars-bright.json')},` +
      `"dsosBright":${readJsonText('dsos-bright.json')},` +
      `"caldwell":${readJsonText('caldwell.json')},` +
      `"constellations":${readJsonText('constellations.json')},` +
      `"milkyWay":${readJsonText('milkyway.json')},` +
      `"nebulaContours":${readJsonText('nebula-contours.json')},` +
      `"darkNebulae":${readJsonText('dark-nebulae.json')},` +
      `"constellationBoundaries":${readJsonText('constellation-boundaries.json')}` +
      '}';
    const raw = Buffer.from(combinedJson, 'utf-8');
    const gzip = zlib.gzipSync(raw, { level: 6 });
    coreBundleAsset = { raw, gzip };
    return coreBundleAsset;
  } catch {
    return null;
  }
}

type HipIndexTuple = [
  number, // hip
  number, // ra
  number, // dec
  number, // mag
  number, // bv
  string, // name
  string, // koName
  string, // bayer
  string, // con
  string? // flamsteed
];

let hipAllIndex: { byHip: Map<number, HipIndexTuple>; list: HipIndexTuple[] } | null = null;

function getHipIndex() {
  if (hipAllIndex) return hipAllIndex;
  const byHip = new Map<number, HipIndexTuple>();
  const readArr = (rel: string): unknown[][] => {
    const full = path.join(PUBLIC_DATA_DIR, rel);
    if (!fs.existsSync(full)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(full, 'utf-8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
  for (const r of readArr('stars-bright.json')) {
    const hip = Number(r[0]);
    if (!Number.isFinite(hip)) continue;
    const tuple: HipIndexTuple = [
      hip,
      Number(r[1]),
      Number(r[2]),
      Number(r[3]),
      Number(r[4]),
      String(r[5] ?? ''),
      String(r[6] ?? ''),
      String(r[7] ?? ''),
      String(r[8] ?? ''),
    ];
    if (r[9]) tuple.push(String(r[9]));
    byHip.set(hip, tuple);
  }
  const addCompact = (rows: unknown[][], hasExtendedMeta = false) => {
    for (const r of rows) {
      const hip = Number(r[0]);
      if (!Number.isFinite(hip) || byHip.has(hip)) continue;
      if (hasExtendedMeta && r.length > 5) {
        const flam = String(r[5] ?? '');
        const con = String(r[6] ?? '');
        const bayer = String(r[7] ?? '') || flam;
        const name = String(r[8] ?? '');
        const koName = String(r[9] ?? '');
        const tuple: HipIndexTuple = [
          hip,
          Number(r[1]),
          Number(r[2]),
          Number(r[3]),
          Number(r[4]),
          name,
          koName,
          bayer,
          con,
        ];
        if (flam && flam !== bayer) tuple.push(flam);
        byHip.set(hip, tuple);
      } else {
        byHip.set(hip, [
          hip,
          Number(r[1]),
          Number(r[2]),
          Number(r[3]),
          Number(r[4]),
          '',
          '',
          '',
          '',
        ]);
      }
    }
  };
  addCompact(readArr('stars-deep.json'), true);
  const ultraDir = path.join(PUBLIC_DATA_DIR, 'stars-ultra');
  if (fs.existsSync(ultraDir)) {
    for (const file of fs.readdirSync(ultraDir)) {
      if (file.endsWith('.json')) {
        addCompact(readArr(path.join('stars-ultra', file)));
      }
    }
  }
  const list = Array.from(byHip.values()).sort((a, b) => a[3] - b[3]);
  hipAllIndex = { byHip, list };
  return hipAllIndex;
}

function sendJsonAsset(req: express.Request, res: express.Response, asset: GzippedAsset) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (acceptEncoding.includes('gzip')) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.end(asset.gzip);
  } else {
    res.end(asset.raw);
  }
}

// Compact Gaia star tuple: [sourceIdShort, raDeg, decDeg, gMag, bvApprox]
type GaiaStarTuple = [string, number, number, number, number];

interface CacheEntry {
  stars: GaiaStarTuple[];
  centerRa: number;
  centerDec: number;
  radius: number;
  minMag: number;
  requestedMag: number;
  effectiveMaxMag: number;
  truncated: boolean;
  fetchedAt: number;
}

const GAIA_CACHE = new Map<string, CacheEntry>();
const GAIA_TILE_CACHE = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 480;
const CACHE_TTL_MS = 1000 * 60 * 120; // 2 hours

function quantizeConeParams(ra: number, dec: number, radius: number, magLimit: number) {
  const step =
    radius <= 0.06 ? 0.01 : radius <= 0.25 ? 0.05 : radius <= 1.2 ? 0.25 : 0.5;
  const qRa = ((Math.round(ra / step) * step) % 360 + 360) % 360;
  const qDec = Math.max(-90, Math.min(90, Math.round(dec / step) * step));
  const qRad =
    radius <= 0.06
      ? Math.ceil(radius * 50) / 50
      : radius <= 0.25
      ? Math.ceil(radius * 20) / 20
      : Math.ceil(radius * 4) / 4;
  const qMag = Math.ceil(magLimit * 2) / 2;
  return { qRa, qDec, qRad, qMag };
}

function getCacheKey(
  qRa: number,
  qDec: number,
  qRad: number,
  qMag: number,
  qMinMag = 8.3
): string {
  return `${qRa.toFixed(3)}_${qDec.toFixed(3)}_${qRad.toFixed(3)}_${qMinMag.toFixed(2)}_${qMag.toFixed(1)}`;
}

function setMapLruCache(
  cache: Map<string, CacheEntry>,
  key: string,
  entry: Omit<CacheEntry, 'fetchedAt'>
) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { ...entry, fetchedAt: Date.now() });
}

function angularDistDegServer(ra1: number, dec1: number, ra2: number, dec2: number): number {
  const toRad = Math.PI / 180;
  const a1 = ra1 * toRad;
  const d1 = dec1 * toRad;
  const a2 = ra2 * toRad;
  const d2 = dec2 * toRad;
  const c = Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(a1 - a2);
  return Math.acos(Math.max(-1, Math.min(1, c))) * (180 / Math.PI);
}

function parseGaiaVotableTuples(
  xml: string,
  hasSourceId: boolean,
  keepFullId = false
): GaiaStarTuple[] | null {
  if (!xml || xml.includes('value="ERROR"')) return null;
  const stars: GaiaStarTuple[] = [];
  const trRegex = /<TR>([\s\S]*?)<\/TR>/g;
  const tdRegex = /<TD>([^<]*)<\/TD>/g;
  let trMatch: RegExpExecArray | null;
  let idx = 0;
  while ((trMatch = trRegex.exec(xml)) !== null) {
    const trBody = trMatch[1];
    const cols: string[] = [];
    tdRegex.lastIndex = 0;
    let tdMatch: RegExpExecArray | null;
    while ((tdMatch = tdRegex.exec(trBody)) !== null) {
      cols.push(tdMatch[1].trim());
    }
    const offset = hasSourceId ? 1 : 0;
    if (cols.length < offset + 3) continue;
    const sid = hasSourceId ? cols[0] || String(idx) : String(idx);
    const sRa = Number(cols[offset]);
    const sDec = Number(cols[offset + 1]);
    const gMag = Number(cols[offset + 2]);
    const bpRpRaw = cols.length > offset + 3 && cols[offset + 3] !== '' ? Number(cols[offset + 3]) : NaN;
    const bpRp = Number.isFinite(bpRpRaw) ? bpRpRaw : 0.8;
    if (!Number.isFinite(sRa) || !Number.isFinite(sDec) || !Number.isFinite(gMag)) continue;

    const bvApprox = Math.max(-0.35, Math.min(2.2, (bpRp - 0.15) * 0.78));
    stars.push([
      keepFullId ? sid : sid.slice(-8),
      Number(sRa.toFixed(5)),
      Number(sDec.toFixed(5)),
      Number(gMag.toFixed(2)),
      Number(bvApprox.toFixed(2)),
    ]);
    idx++;
  }
  return stars;
}

async function queryGaiaAipTap(
  adql: string,
  hasSourceId: boolean,
  timeoutMs = 22000,
  keepFullId = false
): Promise<GaiaStarTuple[] | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch('https://gaia.aip.de/tap/sync', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        REQUEST: 'doQuery',
        LANG: 'ADQL',
        QUERY: adql,
      }),
    });
    clearTimeout(timeout);
    if (!upstream.ok) return null;
    const xml = await upstream.text();
    if (!xml.includes('<VOTABLE')) return null;
    return parseGaiaVotableTuples(xml, hasSourceId, keepFullId);
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function queryGaiaEsaTap(
  adql: string,
  timeoutMs = 12000,
  keepFullId = false
): Promise<GaiaStarTuple[] | null> {
  const tapUrl =
    'https://gea.esac.esa.int/tap-server/tap/sync?' +
    new URLSearchParams({
      REQUEST: 'doQuery',
      LANG: 'ADQL',
      FORMAT: 'json',
      QUERY: adql,
    }).toString();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const upstream = await fetch(tapUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timeout);
    if (!upstream.ok) return null;
    const ct = upstream.headers.get('content-type') || '';
    if (ct.includes('text/html')) return null;

    const text = await upstream.text();
    if (text.trimStart().startsWith('<')) return null;
    const payload = JSON.parse(text) as {
      data?: [string | number, number, number, number, number | null][];
    };
    const rows = Array.isArray(payload.data) ? payload.data : [];
    const stars: GaiaStarTuple[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const sid = String(row[0] ?? i);
      const sRa = Number(row[1]);
      const sDec = Number(row[2]);
      const gMag = Number(row[3]);
      const bpRp = row[4] !== null && Number.isFinite(Number(row[4])) ? Number(row[4]) : 0.8;
      if (!Number.isFinite(sRa) || !Number.isFinite(sDec) || !Number.isFinite(gMag)) continue;

      const bvApprox = Math.max(-0.35, Math.min(2.2, (bpRp - 0.15) * 0.78));
      stars.push([
        keepFullId ? sid : sid.slice(-8),
        Number(sRa.toFixed(5)),
        Number(sDec.toFixed(5)),
        Number(gMag.toFixed(2)),
        Number(bvApprox.toFixed(2)),
      ]);
    }
    return stars;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

function parseGaiaCsvTuples(
  csv: string,
  keepFullId = true
): GaiaStarTuple[] | null {
  if (!csv || csv.trimStart().startsWith('<')) return null;
  const lines = csv.split(/\r?\n/);
  if (lines.length < 2) return [];
  const header = lines[0].toLowerCase().split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const hasSeparateBpRp =
    header.includes('phot_bp_mean_mag') && header.includes('phot_rp_mean_mag');
  const stars: GaiaStarTuple[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split(',');
    if (cols.length < 4) continue;
    const sid = cols[0].trim().replace(/^"|"$/g, '');
    const sRa = Number(cols[1]);
    const sDec = Number(cols[2]);
    const gMag = Number(cols[3]);
    if (!sid || !Number.isFinite(sRa) || !Number.isFinite(sDec) || !Number.isFinite(gMag)) continue;
    let bpRp = 0.8;
    if (hasSeparateBpRp && cols.length >= 6) {
      const bp = cols[4].trim() !== '' ? Number(cols[4]) : NaN;
      const rp = cols[5].trim() !== '' ? Number(cols[5]) : NaN;
      if (Number.isFinite(bp) && Number.isFinite(rp)) bpRp = bp - rp;
    } else if (cols.length >= 5 && cols[4].trim() !== '') {
      const parsedBpRp = Number(cols[4]);
      if (Number.isFinite(parsedBpRp)) bpRp = parsedBpRp;
    }
    const bvApprox = Math.max(-0.35, Math.min(2.2, (bpRp - 0.15) * 0.78));
    stars.push([
      keepFullId ? sid : sid.slice(-8),
      Number(sRa.toFixed(5)),
      Number(sDec.toFixed(5)),
      Number(gMag.toFixed(2)),
      Number(bvApprox.toFixed(2)),
    ]);
  }
  return stars;
}

async function queryGaiaAriTap(
  adql: string,
  timeoutMs = 18000,
  keepFullId = true
): Promise<GaiaStarTuple[] | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch('https://gaia.ari.uni-heidelberg.de/tap/sync', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        REQUEST: 'doQuery',
        LANG: 'ADQL',
        FORMAT: 'csv',
        QUERY: adql,
      }),
    });
    clearTimeout(timeout);
    if (!upstream.ok) return null;
    const csv = await upstream.text();
    return parseGaiaCsvTuples(csv, keepFullId);
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function queryGaiaIrsaTap(
  adqlOnGaiaSource: string,
  timeoutMs = 20000,
  keepFullId = true
): Promise<GaiaStarTuple[] | null> {
  const irsaAdql = adqlOnGaiaSource.replace(/gaiadr3\.gaia_source/gi, 'gaia_dr3_source');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch('https://irsa.ipac.caltech.edu/TAP/sync', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        REQUEST: 'doQuery',
        LANG: 'ADQL',
        QUERY: irsaAdql,
      }),
    });
    clearTimeout(timeout);
    if (!upstream.ok) return null;
    const xml = await upstream.text();
    if (!xml.includes('<VOTABLE')) return null;
    return parseGaiaVotableTuples(xml, true, keepFullId);
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function queryGaiaGavoTapRaw(
  adql: string,
  timeoutMs = 18000,
  keepFullId = true
): Promise<GaiaStarTuple[] | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch('https://dc.g-vo.org/tap/sync', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        REQUEST: 'doQuery',
        LANG: 'ADQL',
        FORMAT: 'csv',
        QUERY: adql,
      }),
    });
    clearTimeout(timeout);
    if (!upstream.ok) return null;
    const csv = await upstream.text();
    return parseGaiaCsvTuples(csv, keepFullId);
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function queryGaiaGavoBox(
  cRaMin: number,
  cRaMax: number,
  cDecMin: number,
  cDecMax: number,
  cMagMin: number,
  cMagMax: number,
  maxRows: number
): Promise<GaiaStarTuple[] | null> {
  const raSpan = cRaMax - cRaMin;
  const decSpan = cDecMax - cDecMin;
  const raSubs = Math.max(1, Math.ceil(raSpan / 30));
  const decSubs = Math.max(1, Math.ceil(decSpan / 30));
  const perSubLimit = Math.max(1000, Math.ceil(maxRows / (raSubs * decSubs)) + 500);
  const all: GaiaStarTuple[] = [];
  let anySucceeded = false;

  for (let d = 0; d < decSubs; d++) {
    const d0 = cDecMin + (decSpan * d) / decSubs;
    const d1 = d === decSubs - 1 ? cDecMax : cDecMin + (decSpan * (d + 1)) / decSubs;
    const dOp = d1 >= 89.99 ? '<=' : '<';
    for (let r = 0; r < raSubs; r++) {
      const r0 = cRaMin + (raSpan * r) / raSubs;
      const r1 = r === raSubs - 1 ? cRaMax : cRaMin + (raSpan * (r + 1)) / raSubs;
      const rOp = r1 >= 359.99 ? '<=' : '<';

      let spatialClause: string;
      if (d1 >= 85) {
        const capRad = Math.min(45, 90 - d0 + 0.5);
        spatialClause = `1=CONTAINS(POINT('', ra, dec), CIRCLE('', 0, 90, ${capRad.toFixed(2)}))`;
      } else if (d0 <= -85) {
        const capRad = Math.min(45, 90 + d1 + 0.5);
        spatialClause = `1=CONTAINS(POINT('', ra, dec), CIRCLE('', 0, -90, ${capRad.toFixed(2)}))`;
      } else {
        const pD0 = Math.max(-89.8, d0 - 1.5);
        const pD1 = Math.min(89.8, d1 + 1.5);
        spatialClause = `1=CONTAINS(POINT('', ra, dec), POLYGON('', ${r0.toFixed(3)}, ${pD0.toFixed(
          3
        )}, ${r1.toFixed(3)}, ${pD0.toFixed(3)}, ${r1.toFixed(3)}, ${pD1.toFixed(
          3
        )}, ${r0.toFixed(3)}, ${pD1.toFixed(3)}))`;
      }

      const adql =
        `SELECT TOP ${perSubLimit} source_id, ra, dec, phot_g_mean_mag, phot_bp_mean_mag, phot_rp_mean_mag ` +
        `FROM gaia.dr3lite ` +
        `WHERE ${spatialClause} ` +
        `AND ra >= ${r0.toFixed(4)} AND ra ${rOp} ${r1.toFixed(4)} ` +
        `AND dec >= ${d0.toFixed(4)} AND dec ${dOp} ${d1.toFixed(4)} ` +
        `AND phot_g_mean_mag > ${cMagMin.toFixed(2)} AND phot_g_mean_mag <= ${cMagMax.toFixed(2)}`;

      const sub = await queryGaiaGavoTapRaw(adql, 18000, true);
      if (sub) {
        anySucceeded = true;
        for (let i = 0; i < sub.length; i++) all.push(sub[i]);
      }
    }
  }
  return anySucceeded ? all : null;
}

async function queryGaiaTap(adql: string, timeoutMs = 15000): Promise<GaiaStarTuple[] | null> {
  // ARI (Heidelberg) returns clean CSV in ~1-2s; try it first so zoomed-in Gaia DR3 loads immediately
  const ari = await queryGaiaAriTap(adql, Math.min(timeoutMs, 9000), true);
  if (ari) return ari;
  const irsa = await queryGaiaIrsaTap(adql, Math.min(timeoutMs, 9000), true);
  if (irsa) return irsa;
  const aip = await queryGaiaAipTap(adql, true, Math.min(timeoutMs, 9000), true);
  if (aip) return aip;
  const gavoAdql = adql
    .replace(/phot_g_mean_mag\s*,\s*bp_rp/gi, 'phot_g_mean_mag, phot_bp_mean_mag, phot_rp_mean_mag')
    .replace(/gaiadr3\.gaia_source/gi, 'gaia.dr3lite');
  const gavo = await queryGaiaGavoTapRaw(gavoAdql, Math.min(timeoutMs, 9000), true);
  if (gavo) return gavo;
  return queryGaiaEsaTap(adql, Math.min(timeoutMs, 8000), true);
}

export interface StartNoxChartServerOptions {
  port?: number;
  host?: string;
  isProd?: boolean;
  distDir?: string;
}

export async function startNoxChartServer(options: StartNoxChartServerOptions = {}): Promise<{
  app: express.Express;
  server: http.Server;
  port: number;
  host: string;
  downloadsDir: string;
}> {
  const effectivePort = options.port ?? PORT;
  const effectiveHost = options.host ?? HOST;
  const effectiveIsProd = options.isProd ?? IS_PROD;
  const effectiveDistDir = options.distDir
    ? path.resolve(options.distDir)
    : process.env.NOXCHART_DIST_DIR
    ? path.resolve(process.env.NOXCHART_DIST_DIR)
    : path.resolve(__dirname, 'dist');

  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/maps-config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      apiKey:
        process.env.VITE_GOOGLE_MAPS_API_KEY ||
        process.env.GOOGLE_MAPS_API_KEY ||
        '',
    });
  });

  // Tonight's Astronomical Observing Weather via Open-Meteo Public Open Weather API (no API key required)
  interface ObservingWeatherResponse {
    locationName: string;
    cloudCoverPct: number | null;
    humidityPct: number | null;
    tempC: number | null;
    precipProbPct: number | null;
    windowLabel: string;
    condition: 'clear' | 'partly_cloudy' | 'cloudy' | 'rain' | 'fog';
    grade: '최적' | '양호' | '보통' | '불량';
    summary: string;
    updatedAt: number;
    sources: { title: string; uri: string }[];
  }

  const WEATHER_CACHE = new Map<string, ObservingWeatherResponse>();
  const WEATHER_CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes

  app.get('/api/observing-weather', async (req, res) => {
    const rawLat = Number(req.query.lat);
    const rawLon = Number(req.query.lon);
    if (
      !Number.isFinite(rawLat) ||
      !Number.isFinite(rawLon) ||
      rawLat < -90 ||
      rawLat > 90 ||
      rawLon < -180 ||
      rawLon > 180
    ) {
      res.status(400).json({ error: '유효한 관측지 위도/경도 좌표가 필요합니다.' });
      return;
    }

    const rawSiteName =
      typeof req.query.siteName === 'string'
        ? req.query.siteName.replace(/[\r\n\t<>"{}]/g, ' ').trim().slice(0, 60)
        : '';
    const force = req.query.force === '1';

    const qLat = Math.round(rawLat * 20) / 20;
    const qLon = Math.round(rawLon * 20) / 20;
    const cacheKey = `${qLat.toFixed(2)}_${qLon.toFixed(2)}`;
    const cached = WEATHER_CACHE.get(cacheKey);
    if (!force && cached && Date.now() - cached.updatedAt < WEATHER_CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.json(cached);
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const apiUrl =
        'https://api.open-meteo.com/v1/forecast?' +
        new URLSearchParams({
          latitude: rawLat.toFixed(4),
          longitude: rawLon.toFixed(4),
          hourly: 'temperature_2m,relative_humidity_2m,cloud_cover,precipitation_probability,weather_code',
          forecast_days: '2',
          timezone: 'auto',
        }).toString();

      const upstream = await fetch(apiUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        throw new Error(`Open-Meteo HTTP ${upstream.status}`);
      }

      const payload = (await upstream.json()) as {
        utc_offset_seconds?: number;
        timezone?: string;
        hourly?: {
          time?: string[];
          temperature_2m?: (number | null)[];
          relative_humidity_2m?: (number | null)[];
          cloud_cover?: (number | null)[];
          precipitation_probability?: (number | null)[];
          weather_code?: (number | null)[];
        };
      };

      const times = payload.hourly?.time ?? [];
      if (times.length === 0) {
        throw new Error('Open-Meteo 시간별 예보 데이터가 비어 있습니다.');
      }

      const utcOffsetSec = Number.isFinite(Number(payload.utc_offset_seconds))
        ? Number(payload.utc_offset_seconds)
        : 0;
      const localNow = new Date(Date.now() + utcOffsetSec * 1000);
      const todayDateStr = localNow.toISOString().slice(0, 10);
      const localHour = localNow.getUTCHours();
      const tomorrowDateStr = new Date(localNow.getTime() + 86400_000).toISOString().slice(0, 10);

      const isLateNightNow = localHour >= 0 && localHour < 5;
      const windowLabel = isLateNightNow
        ? `${String(localHour).padStart(2, '0')}:00~05:00`
        : '20:00~04:00';

      const selectedIndices: number[] = [];
      for (let i = 0; i < times.length; i++) {
        const t = times[i];
        if (!t || t.length < 13) continue;
        const dStr = t.slice(0, 10);
        const h = Number(t.slice(11, 13));
        if (!Number.isInteger(h)) continue;
        if (isLateNightNow) {
          if (dStr === todayDateStr && h >= localHour && h <= 5) {
            selectedIndices.push(i);
          }
        } else {
          if (
            (dStr === todayDateStr && h >= 20 && h <= 23) ||
            (dStr === tomorrowDateStr && h >= 0 && h <= 4)
          ) {
            selectedIndices.push(i);
          }
        }
      }

      const idxs = selectedIndices.length > 0 ? selectedIndices : [0, 1, 2, 3].filter((i) => i < times.length);
      const avgOf = (arr?: (number | null)[]): number | null => {
        if (!arr) return null;
        let sum = 0;
        let cnt = 0;
        for (const i of idxs) {
          const v = arr[i];
          if (typeof v === 'number' && Number.isFinite(v)) {
            sum += v;
            cnt++;
          }
        }
        return cnt > 0 ? sum / cnt : null;
      };
      const maxOf = (arr?: (number | null)[]): number | null => {
        if (!arr) return null;
        let m: number | null = null;
        for (const i of idxs) {
          const v = arr[i];
          if (typeof v === 'number' && Number.isFinite(v)) {
            m = m === null ? v : Math.max(m, v);
          }
        }
        return m;
      };

      const avgCloud = avgOf(payload.hourly?.cloud_cover);
      const avgHum = avgOf(payload.hourly?.relative_humidity_2m);
      const avgTemp = avgOf(payload.hourly?.temperature_2m);
      const maxPrecip = maxOf(payload.hourly?.precipitation_probability);

      const cloudCoverPct = avgCloud !== null ? Math.max(0, Math.min(100, Math.round(avgCloud))) : null;
      const humidityPct = avgHum !== null ? Math.max(0, Math.min(100, Math.round(avgHum))) : null;
      const tempC = avgTemp !== null ? Math.round(avgTemp * 10) / 10 : null;
      const precipProbPct = maxPrecip !== null ? Math.max(0, Math.min(100, Math.round(maxPrecip))) : null;

      let hasRain = (precipProbPct ?? 0) >= 55;
      let hasFog = false;
      const codes = payload.hourly?.weather_code ?? [];
      for (const i of idxs) {
        const code = codes[i];
        if (typeof code !== 'number') continue;
        if (code >= 51) hasRain = true;
        if (code === 45 || code === 48) hasFog = true;
      }

      let condition: ObservingWeatherResponse['condition'];
      let grade: ObservingWeatherResponse['grade'];
      let summary: string;

      if (hasRain) {
        condition = 'rain';
        grade = '불량';
        summary =
          precipProbPct !== null
            ? `오늘 밤(${windowLabel}) 강수 예보(최대 ${precipProbPct}%)로 야간 관측이 어렵습니다.`
            : `오늘 밤(${windowLabel}) 비 또는 눈 예보로 야간 관측이 어렵습니다.`;
      } else if (hasFog) {
        condition = 'fog';
        grade = '불량';
        summary = `오늘 밤(${windowLabel}) 안개·박무가 예상되어 시야 확보가 어렵습니다.`;
      } else if (cloudCoverPct !== null && cloudCoverPct <= 20) {
        condition = 'clear';
        grade = (humidityPct ?? 0) >= 88 ? '양호' : '최적';
        summary =
          (humidityPct ?? 0) >= 85
            ? `오늘 밤(${windowLabel}) 맑고 관측에 좋으나 습도가 높아 결로에 유의하세요.`
            : `오늘 밤(${windowLabel}) 구름이 거의 없어 천체 관측에 매우 좋은 하늘입니다.`;
      } else if (cloudCoverPct !== null && cloudCoverPct <= 45) {
        condition = 'partly_cloudy';
        grade = '양호';
        summary =
          (humidityPct ?? 0) >= 85
            ? `오늘 밤(${windowLabel}) 구름이 약간 있으나 관측 가능합니다 (결로 주의).`
            : `오늘 밤(${windowLabel}) 구름이 다소 지나가나 대체로 관측 가능합니다.`;
      } else if (cloudCoverPct !== null && cloudCoverPct <= 75) {
        condition = 'cloudy';
        grade = '보통';
        summary = `오늘 밤(${windowLabel}) 구름이 많아 간헐적으로 관측할 수 있습니다.`;
      } else {
        condition = 'cloudy';
        grade = '불량';
        summary = `오늘 밤(${windowLabel}) 구름이 짙어 천체 관측이 어렵습니다.`;
      }

      const tzLabel =
        typeof payload.timezone === 'string' && payload.timezone.includes('/')
          ? payload.timezone.split('/').pop()?.replace(/_/g, ' ') || ''
          : '';
      const locationName =
        rawSiteName ||
        (tzLabel
          ? `${tzLabel} (${rawLat.toFixed(2)}°, ${rawLon.toFixed(2)}°)`
          : `${rawLat.toFixed(2)}°, ${rawLon.toFixed(2)}°`);

      const result: ObservingWeatherResponse = {
        locationName,
        cloudCoverPct,
        humidityPct,
        tempC,
        precipProbPct,
        windowLabel,
        condition,
        grade,
        summary,
        updatedAt: Date.now(),
        sources: [{ title: 'Open-Meteo 기상 예보', uri: 'https://open-meteo.com/' }],
      };

      if (WEATHER_CACHE.size >= 120) {
        const oldestKey = WEATHER_CACHE.keys().next().value;
        if (oldestKey) WEATHER_CACHE.delete(oldestKey);
      }
      WEATHER_CACHE.set(cacheKey, result);

      res.setHeader('Cache-Control', 'public, max-age=600');
      res.json(result);
    } catch (err) {
      clearTimeout(timeout);
      console.error('[api/observing-weather] Open-Meteo lookup failed:', err);
      res.status(502).json({
        error: '공개 기상 API(Open-Meteo)에서 오늘 밤 날씨를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
      });
    }
  });

  // IAU Minor Planet Center (MPC) Bright Minor Planets (Soft00Bright.txt) live orbital elements proxy
  interface ParsedMpcAsteroid {
    packedId: string;
    number?: number;
    name: string;
    H0: number;
    slopeG: number;
    epochJd: number;
    epochIso: string;
    M0: number;
    w0: number;
    N0: number;
    i0: number;
    e0: number;
    Md: number;
    a0: number;
  }

  let mpcBrightCache: {
    sourceUrl: string;
    year: number;
    epochIso: string;
    fetchedAt: number;
    asteroids: ParsedMpcAsteroid[];
  } | null = readJsonDiskFile(ASTEROIDS_DISK_PATH);

  const decodeMpcPackedChar = (ch: string): number | null => {
    if (!ch) return null;
    const code = ch.charCodeAt(0);
    if (code >= 48 && code <= 57) return code - 48; // '0'-'9'
    if (code >= 65 && code <= 90) return code - 55; // 'A'-'Z' -> 10..35
    if (code >= 97 && code <= 122) return code - 61; // 'a'-'z' -> 36..61
    return null;
  };

  const decodeMpcPackedEpoch = (packed: string): { jd: number; iso: string } | null => {
    const s = packed.trim();
    if (s.length !== 5) return null;
    const centuryMap: Record<string, number> = {
      I: 1800,
      J: 1900,
      K: 2000,
      L: 2100,
    };
    const century = centuryMap[s[0]];
    const yy = Number(s.slice(1, 3));
    const month = decodeMpcPackedChar(s[3]);
    const day = decodeMpcPackedChar(s[4]);
    if (
      century === undefined ||
      !Number.isInteger(yy) ||
      month === null ||
      day === null ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31
    ) {
      return null;
    }
    const year = century + yy;
    const utcMs = Date.UTC(year, month - 1, day, 0, 0, 0);
    if (!Number.isFinite(utcMs)) return null;
    const jd = utcMs / 86400000 + 2440587.5;
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { jd, iso };
  };

  const decodeMpcPackedNumber = (packed: string): number | undefined => {
    const s = packed.trim();
    if (/^\d{1,5}$/.test(s)) return Number(s);
    if (s.length === 5 && /^[A-Za-z]\d{4}$/.test(s)) {
      const lead = decodeMpcPackedChar(s[0]);
      if (lead !== null && lead >= 10) {
        return lead * 10000 + Number(s.slice(1));
      }
    }
    return undefined;
  };

  const parseMpcSoft00Bright = (rawText: string): ParsedMpcAsteroid[] => {
    const lines = rawText.split(/\r?\n/);
    const out: ParsedMpcAsteroid[] = [];
    for (const line of lines) {
      if (line.length < 103) continue;
      const packedId = line.slice(0, 7).trim();
      if (!packedId || packedId.startsWith('#') || packedId.startsWith('-')) continue;

      const H0 = parseFloat(line.slice(8, 13).trim());
      const slopeGRaw = parseFloat(line.slice(14, 19).trim());
      const epoch = decodeMpcPackedEpoch(line.slice(20, 25));
      const M0 = parseFloat(line.slice(26, 35).trim());
      const w0 = parseFloat(line.slice(37, 46).trim());
      const N0 = parseFloat(line.slice(48, 57).trim());
      const i0 = parseFloat(line.slice(59, 68).trim());
      const e0 = parseFloat(line.slice(70, 79).trim());
      const MdRaw = parseFloat(line.slice(80, 91).trim());
      const a0 = parseFloat(line.slice(92, 103).trim());

      if (
        !epoch ||
        !Number.isFinite(H0) ||
        !Number.isFinite(M0) ||
        !Number.isFinite(w0) ||
        !Number.isFinite(N0) ||
        !Number.isFinite(i0) ||
        !Number.isFinite(e0) ||
        !Number.isFinite(a0) ||
        a0 <= 0.05 ||
        e0 < 0 ||
        e0 >= 0.999
      ) {
        continue;
      }

      // Mean daily motion n (deg/day): use column value or Kepler's 3rd law fallback
      const Md =
        Number.isFinite(MdRaw) && MdRaw > 0
          ? MdRaw
          : 0.9856076686 / Math.pow(a0, 1.5);
      const slopeG = Number.isFinite(slopeGRaw) ? slopeGRaw : 0.15;

      const readableRaw = line.length >= 167 ? line.slice(166, 194).trim() : '';
      let num = decodeMpcPackedNumber(packedId);
      let displayName = readableRaw;

      const numMatch = readableRaw.match(/^\((\d+)\)\s*(.*)$/);
      if (numMatch) {
        num = Number(numMatch[1]);
        const rest = numMatch[2].trim();
        displayName = rest ? `${num} ${rest}` : `(${num})`;
      } else if (!displayName) {
        displayName = num !== undefined ? `(${num})` : packedId;
      }

      out.push({
        packedId,
        number: num,
        name: displayName,
        H0,
        slopeG,
        epochJd: epoch.jd,
        epochIso: epoch.iso,
        M0,
        w0,
        N0,
        i0,
        e0,
        Md,
        a0,
      });
    }
    return out;
  };

  app.get('/api/mpc/bright-asteroids', async (req, res) => {
    const force = req.query.force === '1' || req.query.force === 'true';
    const MPC_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
    if (!force && mpcBrightCache && Date.now() - mpcBrightCache.fetchedAt < MPC_TTL_MS) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ...mpcBrightCache, count: mpcBrightCache.asteroids.length, cached: true });
      return;
    }

    const nowYear = new Date().getUTCFullYear();
    const candidateYears = [nowYear, nowYear - 1, nowYear + 1];

    let fetchedText = '';
    let resolvedUrl = '';
    let resolvedYear = nowYear;

    for (const yr of candidateYears) {
      const url = `https://minorplanetcenter.net/iau/Ephemerides/Bright/${yr}/Soft00Bright.txt`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const upstream = await fetch(url, {
          method: 'GET',
          signal: controller.signal,
          headers: {
            Accept: 'text/plain,*/*;q=0.8',
            'User-Agent': 'NoxChart-StarAtlas/1.0 (+https://noxchart.app)',
          },
        });
        clearTimeout(timer);
        if (upstream.ok) {
          const text = await upstream.text();
          if (text.length > 200 && !text.trimStart().startsWith('<')) {
            fetchedText = text;
            resolvedUrl = url;
            resolvedYear = yr;
            break;
          }
        }
      } catch {
        clearTimeout(timer);
      }
    }

    if (!fetchedText) {
      if (mpcBrightCache) {
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ...mpcBrightCache,
          count: mpcBrightCache.asteroids.length,
          cached: true,
          stale: true,
        });
        return;
      }
      res.status(502).json({
        error: 'IAU MPC 서버에서 Soft00Bright.txt 목록을 불러오지 못했습니다.',
      });
      return;
    }

    const asteroids = parseMpcSoft00Bright(fetchedText);
    if (asteroids.length === 0) {
      res.status(502).json({
        error: 'MPC Soft00Bright.txt 궤도 요소를 해석하지 못했습니다.',
      });
      return;
    }

    const epochIso = asteroids[0].epochIso;
    mpcBrightCache = {
      sourceUrl: resolvedUrl,
      year: resolvedYear,
      epochIso,
      fetchedAt: Date.now(),
      asteroids,
    };

    // Persist downloaded asteroid catalog into public/data/downloads/asteroids/
    const savedToDisk = writeFileAtomic(ASTEROIDS_DISK_PATH, JSON.stringify(mpcBrightCache));
    if (fetchedText) {
      writeFileAtomic(path.join(DOWNLOADS_ASTEROIDS_DIR, 'Soft00Bright.txt'), fetchedText);
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ...mpcBrightCache,
      count: asteroids.length,
      cached: false,
      savedToDisk,
      savedPath: 'public/data/downloads/asteroids/mpc-bright-asteroids.json',
    });
  });

  // IAU Minor Planet Center (MPC) Observable Comets (official cometels.json.gz primary + Soft00Cmt.txt fallback)
  interface ParsedMpcComet {
    id: string;
    packedId: string;
    cometNum?: number;
    name: string;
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

  let mpcCometCache: {
    sourceUrl: string;
    fetchedAt: number;
    comets: ParsedMpcComet[];
  } | null = readJsonDiskFile(COMETS_DISK_PATH);

  const gregorianDateToJd = (year: number, month: number, dayFloat: number): number => {
    const intDay = Math.floor(dayFloat);
    const fracDay = dayFloat - intDay;
    const utcMs = Date.UTC(year, month - 1, intDay, 0, 0, 0);
    return utcMs / 86400000 + 2440587.5 + fracDay;
  };

  const parseMpcCometText = (rawText: string): ParsedMpcComet[] => {
    const lines = rawText.split(/\r?\n/);
    const out: ParsedMpcComet[] = [];
    const seenIds = new Set<string>();
    for (const line of lines) {
      if (line.length < 96) continue;
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('-')) continue;

      const packedId = line.slice(0, 12).trim();
      const year = parseInt(line.slice(14, 18).trim(), 10);
      const month = parseInt(line.slice(19, 21).trim(), 10);
      const day = parseFloat(line.slice(22, 29).trim());
      const q = parseFloat(line.slice(30, 39).trim());
      const e = parseFloat(line.slice(41, 49).trim());
      const w0 = parseFloat(line.slice(51, 59).trim());
      const N0 = parseFloat(line.slice(61, 69).trim());
      const i0 = parseFloat(line.slice(71, 79).trim());
      const epochRaw = line.slice(81, 89).trim();
      const H0Raw = parseFloat(line.slice(91, 95).trim());
      const K0Raw = parseFloat(line.slice(96, 100).trim());
      const nameRaw = line.length >= 103 ? line.slice(102, 158).trim() : '';

      if (
        !Number.isInteger(year) ||
        !Number.isInteger(month) ||
        month < 1 ||
        month > 12 ||
        !Number.isFinite(day) ||
        day < 0 ||
        day > 32 ||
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

      const tpJd = gregorianDateToJd(year, month, day);
      if (!Number.isFinite(tpJd)) continue;

      const name = nameRaw || packedId;
      if (!name) continue;
      const slug = (packedId || name).replace(/[^A-Za-z0-9/_-]/g, '_');
      const id = `COMET_${slug}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const orbitTypeMatch = name.match(/^(\d+[PD]|[CPADI]\b)/i);
      const orbitType = orbitTypeMatch ? orbitTypeMatch[1].slice(-1).toUpperCase() : 'C';
      if (orbitType === 'D' || /^(?:\d+)?D\//i.test(name)) continue;
      const tpIso = `${year}-${String(month).padStart(2, '0')}-${String(Math.floor(day)).padStart(2, '0')}`;
      const epochIso =
        /^\d{8}$/.test(epochRaw)
          ? `${epochRaw.slice(0, 4)}-${epochRaw.slice(4, 6)}-${epochRaw.slice(6, 8)}`
          : undefined;

      out.push({
        id,
        packedId: packedId || slug,
        name,
        orbitType,
        tpJd,
        tpIso,
        q,
        e,
        w0,
        N0,
        i0,
        H0: Number.isFinite(H0Raw) ? H0Raw : 10.0,
        K0: Number.isFinite(K0Raw) ? K0Raw : 4.0,
        epochIso,
      });
    }
    return out;
  };

  const parseMpcCometJson = (rows: unknown[]): ParsedMpcComet[] => {
    const out: ParsedMpcComet[] = [];
    const seenIds = new Set<string>();
    const nowJd = Date.now() / 86400000 + 2440587.5;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      const year = Number(r.Year_of_perihelion);
      const month = Number(r.Month_of_perihelion);
      const day = Number(r.Day_of_perihelion);
      const q = Number(r.Perihelion_dist);
      const e = Number(r.e);
      const w0 = Number(r.Peri);
      const N0 = Number(r.Node);
      const i0 = Number(r.i);
      const cometNumRaw = Number(r.Comet_num);
      const cometNum = Number.isInteger(cometNumRaw) && cometNumRaw > 0 ? cometNumRaw : undefined;
      const rawOrbitType = String(r.Orbit_type || '').trim().toUpperCase();
      const rawName = String(r.Designation_and_name || r.Name || '').trim();
      const inferredMatch = rawName.match(/^(\d+[PD]|[CPADI]\b)/i);
      const orbitType =
        rawOrbitType || (inferredMatch ? inferredMatch[1].slice(-1).toUpperCase() : 'C');
      const name =
        rawName ||
        (cometNum !== undefined ? `${cometNum}${orbitType}` : String(r.Provisional_packed_desig || '').trim());

      if (
        !name ||
        !Number.isInteger(year) ||
        !Number.isInteger(month) ||
        month < 1 ||
        month > 12 ||
        !Number.isFinite(day) ||
        day < 0 ||
        day > 32 ||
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
      const tpJd = gregorianDateToJd(year, month, day);
      if (!Number.isFinite(tpJd)) continue;
      if (orbitType === 'D' || /^(?:\d+)?D\//i.test(name)) continue;

      const packedId = String(
        r.Provisional_packed_desig ||
          (cometNum !== undefined ? `${String(cometNum).padStart(4, '0')}${orbitType}` : '') ||
          r.Number ||
          name
      ).trim();
      const slug = packedId.replace(/[^A-Za-z0-9/_-]/g, '_');
      const id = `COMET_${slug}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const H0 = Number.isFinite(Number(r.H)) ? Number(r.H) : 10.0;
      const K0 = Number.isFinite(Number(r.G)) ? Number(r.G) : 4.0;
      const tpIso = `${year}-${String(month).padStart(2, '0')}-${String(Math.floor(day)).padStart(2, '0')}`;
      const epochY = Number(r.Epoch_year);
      const epochM = Number(r.Epoch_month);
      const epochD = Number(r.Epoch_day);
      const epochIso =
        Number.isInteger(epochY) && Number.isInteger(epochM) && Number.isFinite(epochD)
          ? `${epochY}-${String(epochM).padStart(2, '0')}-${String(Math.floor(epochD)).padStart(2, '0')}`
          : undefined;
      const ref = typeof r.Ref === 'string' && r.Ref.trim() ? r.Ref.trim() : undefined;

      out.push({
        id,
        packedId,
        cometNum,
        name,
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
    if (out.length > 1500) {
      out.sort((a, b) => {
        const sA = Math.abs(a.tpJd - nowJd) * (a.orbitType === 'P' ? 0.55 : 1);
        const sB = Math.abs(b.tpJd - nowJd) * (b.orbitType === 'P' ? 0.55 : 1);
        return sA - sB;
      });
      return out.slice(0, 1500);
    }
    return out;
  };

  app.get('/api/mpc/comets', async (req, res) => {
    const force = req.query.force === '1' || req.query.force === 'true';
    const MPC_COMET_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
    if (!force && mpcCometCache && Date.now() - mpcCometCache.fetchedAt < MPC_COMET_TTL_MS) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ...mpcCometCache, count: mpcCometCache.comets.length, cached: true });
      return;
    }

    let comets: ParsedMpcComet[] = [];
    let resolvedUrl = '';

    // Primary: MPC official gzipped JSON orbital elements dataset (cometels.json.gz)
    const jsonCandidateUrls = [
      'https://minorplanetcenter.net/Extended_Files/cometels.json.gz',
      'https://www.minorplanetcenter.net/Extended_Files/cometels.json.gz',
    ];

    for (const gzUrl of jsonCandidateUrls) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      try {
        const upstream = await fetch(gzUrl, {
          method: 'GET',
          signal: controller.signal,
          headers: {
            Accept: 'application/gzip,application/json,*/*;q=0.8',
            'User-Agent': 'NoxChart-StarAtlas/1.0 (+https://noxchart.app)',
          },
        });
        clearTimeout(timer);
        if (upstream.ok) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length > 15 * 1024 * 1024) {
            throw new Error('Upstream comet archive exceeds size limit');
          }
          const jsonText =
            buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b
              ? zlib.gunzipSync(buf).toString('utf-8')
              : buf.toString('utf-8');
          const rows = JSON.parse(jsonText);
          if (Array.isArray(rows)) {
            const parsed = parseMpcCometJson(rows);
            if (parsed.length > 0) {
              comets = parsed;
              resolvedUrl = gzUrl;
              break;
            }
          }
        }
      } catch {
        clearTimeout(timer);
      }
    }

    // Fallback: MPC fixed-width text datasets (Soft00Cmt.txt / CometEls.txt)
    if (comets.length === 0) {
      const textCandidateUrls = [
        'https://www.minorplanetcenter.net/iau/Ephemerides/Comets/Soft00Cmt.txt',
        'https://minorplanetcenter.net/iau/Ephemerides/Comets/Soft00Cmt.txt',
        'https://www.minorplanetcenter.net/iau/MPCORB/CometEls.txt',
      ];
      for (const url of textCandidateUrls) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 14000);
        try {
          const upstream = await fetch(url, {
            method: 'GET',
            signal: controller.signal,
            headers: {
              Accept: 'text/plain,*/*;q=0.8',
              'User-Agent': 'NoxChart-StarAtlas/1.0 (+https://noxchart.app)',
            },
          });
          clearTimeout(timer);
          if (upstream.ok) {
            const text = await upstream.text();
            if (text.length > 120 && !text.trimStart().startsWith('<')) {
              const parsed = parseMpcCometText(text);
              if (parsed.length > 0) {
                comets = parsed;
                resolvedUrl = url;
                break;
              }
            }
          }
        } catch {
          clearTimeout(timer);
        }
      }
    }

    if (comets.length === 0) {
      if (mpcCometCache) {
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ...mpcCometCache,
          count: mpcCometCache.comets.length,
          cached: true,
          stale: true,
        });
        return;
      }
      res.status(502).json({
        error: 'IAU MPC 서버에서 최신 혜성 궤도 JSON(cometels.json.gz) 목록을 불러오지 못했습니다.',
      });
      return;
    }

    mpcCometCache = {
      sourceUrl: resolvedUrl,
      fetchedAt: Date.now(),
      comets,
    };

    // Persist downloaded comet catalog into public/data/downloads/comets/
    const savedToDisk = writeFileAtomic(COMETS_DISK_PATH, JSON.stringify(mpcCometCache));

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ...mpcCometCache,
      count: comets.length,
      cached: false,
      savedToDisk,
      savedPath: 'public/data/downloads/comets/mpc-comets.json',
    });
  });

  // Open API Geocoding proxy (OpenStreetMap Nominatim with Komoot Photon fallback)
  interface GeocodeResultItem {
    id: string;
    name: string;
    detail: string;
    lat: number;
    lon: number;
    boundingbox?: [number, number, number, number]; // [south, north, west, east]
  }
  const geocodeCache = new Map<string, { results: GeocodeResultItem[]; at: number }>();

  app.get('/api/geocode', async (req, res) => {
    const rawQ = String(req.query.q || '').trim().slice(0, 120);
    if (rawQ.length < 2) {
      res.json({ results: [] });
      return;
    }

    const cacheKey = rawQ.toLowerCase();
    const cached = geocodeCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 15 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.json({ results: cached.results, cached: true });
      return;
    }

    const fetchWithTimeout = async (url: string, headers: Record<string, string>, ms = 6000) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ms);
      try {
        return await fetch(url, { method: 'GET', headers, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    };

    let results: GeocodeResultItem[] = [];

    // 1. Primary: OpenStreetMap Nominatim Open API
    try {
      const nomUrl =
        'https://nominatim.openstreetmap.org/search?' +
        new URLSearchParams({
          format: 'jsonv2',
          addressdetails: '1',
          limit: '8',
          'accept-language': 'ko',
          q: rawQ,
        }).toString();
      const upstream = await fetchWithTimeout(nomUrl, {
        Accept: 'application/json',
        'Accept-Language': 'ko,en;q=0.8',
        'User-Agent': 'NoxChart-StarAtlas/1.0 (+https://noxchart.app)',
      });
      if (upstream.ok) {
        const rows = (await upstream.json()) as Array<{
          place_id?: number | string;
          name?: string;
          display_name?: string;
          lat?: string;
          lon?: string;
          boundingbox?: [string, string, string, string];
        }>;
        if (Array.isArray(rows)) {
          results = rows
            .map((r, idx): GeocodeResultItem | null => {
              const lat = Number(r.lat);
              const lon = Number(r.lon);
              if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
              const full = String(r.display_name || '').trim();
              const parts = full.split(',').map((s) => s.trim()).filter(Boolean);
              const name = (r.name && r.name.trim()) || parts[0] || rawQ;
              const detail = parts.length > 1 ? parts.slice(1).join(', ') : full;
              let bbox: [number, number, number, number] | undefined;
              if (Array.isArray(r.boundingbox) && r.boundingbox.length === 4) {
                const nums = r.boundingbox.map(Number);
                if (nums.every(Number.isFinite)) {
                  bbox = [nums[0], nums[1], nums[2], nums[3]];
                }
              }
              return {
                id: `nom_${r.place_id ?? idx}`,
                name,
                detail: detail === name ? '' : detail,
                lat,
                lon,
                boundingbox: bbox,
              };
            })
            .filter((x): x is GeocodeResultItem => x !== null);
        }
      }
    } catch {
      // Fall through to Photon open API
    }

    // 2. Fallback: Komoot Photon Open API (OSM-based, fast fuzzy matching)
    if (results.length === 0) {
      try {
        const photonUrl =
          'https://photon.komoot.io/api/?' +
          new URLSearchParams({
            q: rawQ,
            limit: '8',
          }).toString();
        const upstream = await fetchWithTimeout(photonUrl, {
          Accept: 'application/json',
          'User-Agent': 'NoxChart-StarAtlas/1.0 (+https://noxchart.app)',
        });
        if (upstream.ok) {
          const payload = (await upstream.json()) as {
            features?: Array<{
              geometry?: { coordinates?: [number, number] };
              properties?: {
                osm_id?: number;
                name?: string;
                street?: string;
                city?: string;
                county?: string;
                state?: string;
                country?: string;
                extent?: [number, number, number, number];
              };
            }>;
          };
          const feats = Array.isArray(payload?.features) ? payload.features : [];
          results = feats
            .map((f, idx): GeocodeResultItem | null => {
              const coords = f.geometry?.coordinates;
              if (!coords || coords.length < 2) return null;
              const lon = Number(coords[0]);
              const lat = Number(coords[1]);
              if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
              const p = f.properties || {};
              const name = p.name || p.street || p.city || p.state || rawQ;
              const detailParts = [p.city, p.county, p.state, p.country].filter(
                (v): v is string => Boolean(v && v !== name)
              );
              let bbox: [number, number, number, number] | undefined;
              if (Array.isArray(p.extent) && p.extent.length === 4) {
                const [west, north, east, south] = p.extent.map(Number);
                if ([west, north, east, south].every(Number.isFinite)) {
                  bbox = [south, north, west, east];
                }
              }
              return {
                id: `pho_${p.osm_id ?? idx}_${lat.toFixed(4)}`,
                name,
                detail: detailParts.join(', '),
                lat,
                lon,
                boundingbox: bbox,
              };
            })
            .filter((x): x is GeocodeResultItem => x !== null);
        }
      } catch {
        // Return empty results
      }
    }

    if (geocodeCache.size >= 200) {
      const oldest = geocodeCache.keys().next().value;
      if (oldest) geocodeCache.delete(oldest);
    }
    geocodeCache.set(cacheKey, { results, at: Date.now() });

    res.setHeader('Cache-Control', 'public, max-age=600');
    res.json({ results });
  });

  // Single pre-gzipped core catalog bundle (replaces multiple simultaneous boot fetches)
  app.get('/api/catalogs/core', (req, res) => {
    const asset = getCoreBundleAsset();
    if (!asset) {
      res.status(404).json({ error: 'Core catalogs unavailable' });
      return;
    }
    sendJsonAsset(req, res, asset);
  });

  // Complete 118,216-star Hipparcos Catalogue lookup by HIP number (exact + prefix)
  app.get('/api/catalogs/hip', (req, res) => {
    const rawQ = String(req.query.q || '').trim();
    const digits = rawQ.replace(/^hip\s*/i, '').replace(/\s+/g, '');
    if (!/^\d{1,6}$/.test(digits)) {
      res.json({ stars: [] });
      return;
    }
    const { byHip, list } = getHipIndex();
    const hits: HipIndexTuple[] = [];
    const exactNum = Number(digits);
    const exact = byHip.get(exactNum);
    if (exact) hits.push(exact);
    if (digits.length >= 2) {
      for (let i = 0; i < list.length && hits.length < 25; i++) {
        const row = list[i];
        if (row[0] === exactNum) continue;
        if (String(row[0]).startsWith(digits)) {
          hits.push(row);
        }
      }
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({ stars: hits });
  });

  // Direct Express gzipped static serving for /data/*.json (bypasses Vite dev middleware)
  app.get('/data/*', (req, res, next) => {
    const relPath = req.path.replace(/^\/data\//, '');
    if (!relPath.endsWith('.json')) {
      next();
      return;
    }
    const asset = getGzippedDataFile(relPath);
    if (!asset) {
      next();
      return;
    }
    sendJsonAsset(req, res, asset);
  });

  // Live ESA Gaia DR3 TAP proxy:
  // - mode=tile: 4° spatial tiles for finder / mid-field FOV (3.2°–10.0°, up to 15.5m) with LRU caching
  // - cone mode: adaptive eyepiece & ultra-deep high-mag queries (<= 3.2°, down to 0.015° radius, up to 20.0m)
  app.get('/api/gaia', async (req, res) => {
    const mode = String(req.query.mode || 'cone');
    const rawMinMag = Number(req.query.minMag);
    const qMinMag = Number.isFinite(rawMinMag)
      ? Math.max(8.3, Math.min(19.5, Math.round(rawMinMag * 20) / 20))
      : 8.3;

    if (mode === 'tile') {
      const raMin = Number(req.query.raMin);
      const raMax = Number(req.query.raMax);
      const decMin = Number(req.query.decMin);
      const decMax = Number(req.query.decMax);
      const rawMag = Number(req.query.magLimit);

      if (
        !Number.isFinite(raMin) ||
        !Number.isFinite(raMax) ||
        !Number.isFinite(decMin) ||
        !Number.isFinite(decMax) ||
        raMax <= raMin ||
        decMax <= decMin ||
        raMax - raMin > 360.01 ||
        decMax - decMin > 12
      ) {
        res.status(400).json({ error: 'Invalid tile parameters' });
        return;
      }

      const clampedDecMin = Math.max(-90, Math.min(90, decMin));
      const clampedDecMax = Math.max(-90, Math.min(90, decMax));
      const magLimit = Math.max(
        Math.min(15.5, qMinMag + 0.1),
        Math.min(15.5, Number.isFinite(rawMag) ? rawMag : 13.0)
      );
      const qMag = Math.ceil(magLimit * 2) / 2;

      if (qMag <= qMinMag) {
        res.json({
          mode: 'tile',
          stars: [],
          raMin,
          raMax,
          decMin: clampedDecMin,
          decMax: clampedDecMax,
          minMag: qMinMag,
          requestedMag: qMag,
          effectiveMaxMag: qMinMag,
          truncated: false,
          cached: true,
        });
        return;
      }

      const tileKey = `${raMin.toFixed(2)}_${raMax.toFixed(2)}_${clampedDecMin.toFixed(2)}_${clampedDecMax.toFixed(2)}_${qMinMag.toFixed(2)}`;
      const cached = GAIA_TILE_CACHE.get(tileKey);
      if (
        cached &&
        Date.now() - cached.fetchedAt < CACHE_TTL_MS &&
        cached.requestedMag >= qMag
      ) {
        const sliced =
          cached.requestedMag === qMag
            ? cached.stars
            : cached.stars.filter((s) => s[3] > qMinMag && s[3] <= qMag);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.json({
          mode: 'tile',
          stars: sliced,
          raMin,
          raMax,
          decMin: clampedDecMin,
          decMax: clampedDecMax,
          minMag: qMinMag,
          requestedMag: qMag,
          effectiveMaxMag: Math.min(qMag, cached.effectiveMaxMag),
          truncated: cached.truncated && cached.effectiveMaxMag < qMag,
          cached: true,
        });
        return;
      }

      const isPolarNorth = clampedDecMax >= 89.5 && raMax - raMin >= 359;
      const isPolarSouth = clampedDecMin <= -89.5 && raMax - raMin >= 359;
      const centerRa = isPolarNorth || isPolarSouth ? 0 : (raMin + raMax) / 2;
      const centerDec = isPolarNorth
        ? 90
        : isPolarSouth
        ? -90
        : (clampedDecMin + clampedDecMax) / 2;
      let circleRad = 3.5;
      if (isPolarNorth) {
        circleRad = Math.min(8, 90 - clampedDecMin + 0.15);
      } else if (isPolarSouth) {
        circleRad = Math.min(8, clampedDecMax + 90 + 0.15);
      } else {
        const d1 = angularDistDegServer(centerRa, centerDec, raMin, clampedDecMin);
        const d2 = angularDistDegServer(centerRa, centerDec, raMin, clampedDecMax);
        const d3 = angularDistDegServer(centerRa, centerDec, raMax, clampedDecMin);
        const d4 = angularDistDegServer(centerRa, centerDec, raMax, clampedDecMax);
        circleRad = Math.min(6.5, Math.max(d1, d2, d3, d4) * 1.03 + 0.05);
      }

      const maxRows = 3400;
      const boxClause =
        isPolarNorth || isPolarSouth
          ? `AND dec >= ${clampedDecMin.toFixed(4)} AND dec <= ${clampedDecMax.toFixed(4)}`
          : `AND ra >= ${raMin.toFixed(4)} AND ra < ${raMax.toFixed(4)} ` +
            `AND dec >= ${clampedDecMin.toFixed(4)} AND dec < ${clampedDecMax.toFixed(4)}`;

      const adql =
        `SELECT TOP ${maxRows} source_id, ra, dec, phot_g_mean_mag, bp_rp ` +
        `FROM gaiadr3.gaia_source ` +
        `WHERE 1=CONTAINS(POINT('ICRS',ra,dec),CIRCLE('ICRS',${centerRa.toFixed(4)},${centerDec.toFixed(4)},${circleRad.toFixed(3)})) ` +
        `${boxClause} ` +
        `AND phot_g_mean_mag > ${qMinMag.toFixed(2)} AND phot_g_mean_mag <= ${qMag.toFixed(2)} ` +
        `ORDER BY phot_g_mean_mag ASC`;

      const stars = await queryGaiaTap(adql, 15000);
      if (!stars) {
        res.json({
          mode: 'tile',
          stars: [],
          raMin,
          raMax,
          decMin: clampedDecMin,
          decMax: clampedDecMax,
          minMag: qMinMag,
          requestedMag: qMag,
          effectiveMaxMag: qMinMag,
          degraded: true,
        });
        return;
      }

      const truncated = stars.length >= maxRows;
      const effectiveMaxMag =
        truncated && stars.length > 0 ? stars[stars.length - 1][3] : qMag;

      setMapLruCache(GAIA_TILE_CACHE, tileKey, {
        stars,
        centerRa,
        centerDec,
        radius: circleRad,
        minMag: qMinMag,
        requestedMag: qMag,
        effectiveMaxMag,
        truncated,
      });

      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json({
        mode: 'tile',
        stars,
        raMin,
        raMax,
        decMin: clampedDecMin,
        decMax: clampedDecMax,
        minMag: qMinMag,
        requestedMag: qMag,
        effectiveMaxMag,
        truncated,
        cached: false,
      });
      return;
    }

    const rawRa = Number(req.query.ra);
    const rawDec = Number(req.query.dec);
    const rawRadius = Number(req.query.radius);
    const rawMag = Number(req.query.magLimit);

    if (!Number.isFinite(rawRa) || !Number.isFinite(rawDec)) {
      res.status(400).json({ error: 'Invalid ra/dec parameters' });
      return;
    }

    const ra = ((rawRa % 360) + 360) % 360;
    const dec = Math.max(-90, Math.min(90, rawDec));
    const radius = Math.max(0.015, Math.min(5.5, Number.isFinite(rawRadius) ? rawRadius : 1.5));
    const magLimit = Math.max(
      Math.min(20.0, qMinMag + 0.1),
      Math.min(20.0, Number.isFinite(rawMag) ? rawMag : 13.5)
    );

    const { qRa, qDec, qRad, qMag } = quantizeConeParams(ra, dec, radius, magLimit);
    if (qMag <= qMinMag) {
      res.json({
        stars: [],
        centerRa: qRa,
        centerDec: qDec,
        radius: qRad,
        minMag: qMinMag,
        effectiveMaxMag: qMinMag,
        truncated: false,
        cached: true,
      });
      return;
    }

    const cacheKey = getCacheKey(qRa, qDec, qRad, qMag, qMinMag);
    const cached = GAIA_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.json({
        stars: cached.stars,
        centerRa: cached.centerRa,
        centerDec: cached.centerDec,
        radius: cached.radius,
        minMag: qMinMag,
        effectiveMaxMag: cached.effectiveMaxMag,
        truncated: cached.truncated,
        cached: true,
      });
      return;
    }

    // Adaptive row budget: narrow ultra-deep cones can safely return up to 7,000 stars down to 20.0m
    const maxRows = qRad <= 0.4 ? 7000 : qRad <= 1.5 ? 5500 : 4500;
    const adql =
      `SELECT TOP ${maxRows} source_id, ra, dec, phot_g_mean_mag, bp_rp ` +
      `FROM gaiadr3.gaia_source ` +
      `WHERE 1=CONTAINS(POINT('ICRS',ra,dec),CIRCLE('ICRS',${qRa.toFixed(4)},${qDec.toFixed(4)},${qRad.toFixed(4)})) ` +
      `AND phot_g_mean_mag > ${qMinMag.toFixed(2)} AND phot_g_mean_mag <= ${qMag.toFixed(2)} ` +
      `ORDER BY phot_g_mean_mag ASC`;

    const stars = await queryGaiaTap(adql, 15000);
    if (!stars) {
      res.json({
        stars: [],
        centerRa: qRa,
        centerDec: qDec,
        radius: qRad,
        minMag: qMinMag,
        effectiveMaxMag: qMinMag,
        degraded: true,
      });
      return;
    }

    const truncated = stars.length >= maxRows;
    const effectiveMaxMag =
      truncated && stars.length > 0 ? stars[stars.length - 1][3] : qMag;

    setMapLruCache(GAIA_CACHE, cacheKey, {
      stars,
      centerRa: qRa,
      centerDec: qDec,
      radius: qRad,
      minMag: qMinMag,
      requestedMag: qMag,
      effectiveMaxMag,
      truncated,
    });

    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.json({
      stars,
      centerRa: qRa,
      centerDec: qDec,
      radius: qRad,
      minMag: qMinMag,
      effectiveMaxMag,
      truncated,
      cached: false,
    });
  });

  // Fast Gaia DR3 search endpoint:
  // 1) Instant scan of server-cached Gaia tiles & cones (matches full source_id or 4..12 digit suffix/prefix)
  // 2) Direct primary-key TAP lookup across all 1.8B Gaia DR3 stars when given a full 13..20 digit source_id
  const GAIA_SEARCH_CACHE = new Map<string, { stars: GaiaStarTuple[]; at: number }>();
  app.get('/api/gaia/search', async (req, res) => {
    const raw = String(req.query.q ?? '').trim();
    const compact = raw.replace(/\s+/g, '').toLowerCase();
    const digits = compact.replace(/^gaia(?:dr3)?/i, '');
    if (!/^\d{4,20}$/.test(digits)) {
      res.json({ stars: [] });
      return;
    }

    const cachedSearch = GAIA_SEARCH_CACHE.get(digits);
    if (cachedSearch && Date.now() - cachedSearch.at < 1000 * 60 * 30) {
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.json({ stars: cachedSearch.stars, cached: true });
      return;
    }

    const hits: GaiaStarTuple[] = [];
    const seen = new Set<string>();
    const scanMap = (map: Map<string, CacheEntry>) => {
      for (const entry of map.values()) {
        for (let i = 0; i < entry.stars.length && hits.length < 30; i++) {
          const s = entry.stars[i];
          const sid = s[0];
          if (seen.has(sid)) continue;
          if (
            sid === digits ||
            sid.endsWith(digits) ||
            sid.startsWith(digits) ||
            (digits.length >= 6 && sid.includes(digits))
          ) {
            seen.add(sid);
            hits.push(s);
          }
        }
        if (hits.length >= 30) break;
      }
    };
    scanMap(GAIA_CACHE);
    if (hits.length < 30) scanMap(GAIA_TILE_CACHE);

    const hasExact = hits.some((s) => s[0] === digits);
    if (!hasExact && digits.length >= 13 && digits.length <= 20) {
      const adql =
        `SELECT TOP 5 source_id, ra, dec, phot_g_mean_mag, bp_rp ` +
        `FROM gaiadr3.gaia_source ` +
        `WHERE source_id = ${digits}`;
      const remote = await queryGaiaTap(adql, 10000);
      if (remote && remote.length > 0) {
        for (const s of remote) {
          if (!seen.has(s[0])) {
            seen.add(s[0]);
            hits.unshift(s);
          }
        }
      }
    }

    if (hits.length > 0) {
      if (GAIA_SEARCH_CACHE.size >= 200) {
        const oldest = GAIA_SEARCH_CACHE.keys().next().value;
        if (oldest) GAIA_SEARCH_CACHE.delete(oldest);
      }
      GAIA_SEARCH_CACHE.set(digits, { stars: hits, at: Date.now() });
    }

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ stars: hits, cached: false });
  });

  // Stellarium-style tiered local star catalog chunk downloader
  // Serves compact [raDeg, decDeg, mag, bv, idTag?] tuples from local Hipparcos ultra or live Gaia DR3 TAP
  type CompactStarRow = [number, number, number, number, string?];
  const STAR_PACK_CHUNK_CACHE = new Map<string, { stars: CompactStarRow[]; at: number }>();
  const STAR_PACK_CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
  let cachedHipUltraRows: CompactStarRow[] | null = null;

  const getHipUltraCompactRows = (): CompactStarRow[] => {
    if (cachedHipUltraRows) return cachedHipUltraRows;
    const rows: CompactStarRow[] = [];
    const ultraDir = path.join(PUBLIC_DATA_DIR, 'stars-ultra');
    if (fs.existsSync(ultraDir)) {
      const files = fs.readdirSync(ultraDir).filter((f) => f.endsWith('.json')).sort();
      for (const file of files) {
        const full = path.join(ultraDir, file);
        if (!full.startsWith(ultraDir + path.sep)) continue;
        try {
          const parsed = JSON.parse(fs.readFileSync(full, 'utf-8'));
          if (!Array.isArray(parsed)) continue;
          for (let i = 0; i < parsed.length; i++) {
            const r = parsed[i];
            if (!Array.isArray(r) || r.length < 5) continue;
            const hip = Number(r[0]);
            const ra = Number(r[1]);
            const dec = Number(r[2]);
            const mag = Number(r[3]);
            const bv = Number(r[4]);
            if (!Number.isFinite(ra) || !Number.isFinite(dec) || !Number.isFinite(mag)) continue;
            rows.push([
              Number(ra.toFixed(5)),
              Number(dec.toFixed(5)),
              Number(mag.toFixed(2)),
              Number((Number.isFinite(bv) ? bv : 0.6).toFixed(2)),
              Number.isInteger(hip) && hip > 0 ? `H${hip}` : undefined,
            ]);
          }
        } catch {
          // Skip malformed tile file
        }
      }
    }
    cachedHipUltraRows = rows;
    return rows;
  };

  app.get('/api/star-packs/chunk', async (req, res) => {
    const source = req.query.source === 'hip-ultra' ? 'hip-ultra' : 'gaia';
    const tier = Math.max(1, Math.min(6, Math.round(Number(req.query.tier) || 1)));

    if (source === 'hip-ultra') {
      const rows = getHipUltraCompactRows();
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json({ tier, source, stars: rows, count: rows.length, cached: true });
      return;
    }

    const raMin = Number(req.query.raMin);
    const raMax = Number(req.query.raMax);
    const decMin = Number(req.query.decMin);
    const decMax = Number(req.query.decMax);
    const magMin = Number(req.query.magMin);
    const magMax = Number(req.query.magMax);

    if (
      !Number.isFinite(raMin) ||
      !Number.isFinite(raMax) ||
      !Number.isFinite(decMin) ||
      !Number.isFinite(decMax) ||
      !Number.isFinite(magMin) ||
      !Number.isFinite(magMax) ||
      raMin < 0 ||
      raMax > 360.01 ||
      raMax <= raMin ||
      decMin < -90.01 ||
      decMax > 90.01 ||
      decMax <= decMin ||
      magMin < 6.0 ||
      magMax > 15.0 ||
      magMax <= magMin
    ) {
      res.status(400).json({ error: 'Invalid star pack chunk parameters' });
      return;
    }

    const cRaMin = Math.max(0, Math.min(360, raMin));
    const cRaMax = Math.max(0, Math.min(360, raMax));
    const cDecMin = Math.max(-90, Math.min(90, decMin));
    const cDecMax = Math.max(-90, Math.min(90, decMax));
    const cMagMin = Math.max(6.0, Math.min(15.0, magMin));
    const cMagMax = Math.max(6.0, Math.min(15.0, magMax));

    const rawMirror = String(req.query.mirror || 'auto').toLowerCase();
    const mirror =
      rawMirror === 'aip' ||
      rawMirror === 'ari' ||
      rawMirror === 'gavo' ||
      rawMirror === 'irsa' ||
      rawMirror === 'esa'
        ? rawMirror
        : 'auto';

    const chunkKey = `v2_t${tier}_${cRaMin.toFixed(2)}_${cRaMax.toFixed(2)}_${cDecMin.toFixed(
      2
    )}_${cDecMax.toFixed(2)}_${cMagMin.toFixed(2)}_${cMagMax.toFixed(2)}`;
    const cached = STAR_PACK_CHUNK_CACHE.get(chunkKey);
    if (cached && Date.now() - cached.at < STAR_PACK_CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'public, max-age=21600');
      res.json({ tier, source, stars: cached.stars, count: cached.stars.length, cached: true, mirror: 'cache' });
      return;
    }

    const maxRows = tier <= 2 ? 20000 : tier <= 4 ? 22000 : 25000;
    const raOp = cRaMax >= 359.99 ? '<=' : '<';
    const decOp = cDecMax >= 89.99 ? '<=' : '<';
    const adqlWithId =
      `SELECT TOP ${maxRows} source_id, ra, dec, phot_g_mean_mag, bp_rp ` +
      `FROM gaiadr3.gaia_source ` +
      `WHERE ra >= ${cRaMin.toFixed(4)} AND ra ${raOp} ${cRaMax.toFixed(4)} ` +
      `AND dec >= ${cDecMin.toFixed(4)} AND dec ${decOp} ${cDecMax.toFixed(4)} ` +
      `AND phot_g_mean_mag > ${cMagMin.toFixed(2)} AND phot_g_mean_mag <= ${cMagMax.toFixed(2)}`;

    type ServerMirrorId = 'aip' | 'ari' | 'gavo' | 'irsa' | 'esa';
    const defaultOrder: ServerMirrorId[] = ['aip', 'ari', 'gavo', 'irsa', 'esa'];
    const mirrorOrder: ServerMirrorId[] =
      mirror === 'auto'
        ? defaultOrder
        : [mirror as ServerMirrorId, ...defaultOrder.filter((m) => m !== mirror)];

    let tuples: GaiaStarTuple[] | null = null;
    let usedMirror: ServerMirrorId | null = null;
    for (const m of mirrorOrder) {
      if (m === 'aip') {
        tuples = await queryGaiaAipTap(adqlWithId, true, 22000, true);
      } else if (m === 'ari') {
        tuples = await queryGaiaAriTap(adqlWithId, 20000, true);
      } else if (m === 'gavo') {
        tuples = await queryGaiaGavoBox(cRaMin, cRaMax, cDecMin, cDecMax, cMagMin, cMagMax, maxRows);
      } else if (m === 'irsa') {
        tuples = await queryGaiaIrsaTap(adqlWithId, 22000, true);
      } else if (m === 'esa') {
        tuples = await queryGaiaEsaTap(adqlWithId, 14000, true);
      }
      if (tuples) {
        usedMirror = m;
        break;
      }
    }

    if (!tuples) {
      res.json({ tier, source, stars: [], count: 0, degraded: true });
      return;
    }

    const compact: CompactStarRow[] = tuples.map((t) => [t[1], t[2], t[3], t[4], t[0]]);
    if (STAR_PACK_CHUNK_CACHE.size >= 400) {
      const oldest = STAR_PACK_CHUNK_CACHE.keys().next().value;
      if (oldest) STAR_PACK_CHUNK_CACHE.delete(oldest);
    }
    STAR_PACK_CHUNK_CACHE.set(chunkKey, { stars: compact, at: Date.now() });

    res.setHeader('Cache-Control', 'public, max-age=21600');
    res.json({ tier, source, stars: compact, count: compact.length, cached: false, mirror: usedMirror });
  });

  // Dedicated unified local download folders API (downloads/{stars,asteroids,comets})
  const downloadsRootLabel = process.env.NOXCHART_DOWNLOADS_DIR
    ? DOWNLOADS_ROOT_DIR
    : 'public/data/downloads';

  app.get('/api/local-data/status', (_req, res) => {
    ensureDownloadDirs();
    const listDirFiles = (dir: string) => {
      try {
        return fs
          .readdirSync(dir)
          .filter((n) => !n.startsWith('.') && !n.endsWith('.tmp'))
          .sort()
          .map((name) => {
            const stat = fs.statSync(path.join(dir, name));
            return { name, byteLength: stat.size, updatedAt: Math.round(stat.mtimeMs) };
          });
      } catch {
        return [];
      }
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      rootDir: downloadsRootLabel,
      stars: { dir: `${downloadsRootLabel}/stars`, files: listDirFiles(DOWNLOADS_STARS_DIR) },
      asteroids: { dir: `${downloadsRootLabel}/asteroids`, files: listDirFiles(DOWNLOADS_ASTEROIDS_DIR) },
      comets: { dir: `${downloadsRootLabel}/comets`, files: listDirFiles(DOWNLOADS_COMETS_DIR) },
    });
  });

  app.get('/api/local-data/stars', (_req, res) => {
    ensureDownloadDirs();
    try {
      const files = fs
        .readdirSync(DOWNLOADS_STARS_DIR)
        .filter((name) => STAR_PACK_FILENAME_RE.test(name))
        .sort()
        .map((fileName) => {
          const stat = fs.statSync(path.join(DOWNLOADS_STARS_DIR, fileName));
          const match = fileName.match(/tier([1-6])/);
          return {
            fileName,
            tier: match ? Number(match[1]) : 0,
            byteLength: stat.size,
            updatedAt: Math.round(stat.mtimeMs),
          };
        });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ dir: `${downloadsRootLabel}/stars`, files });
    } catch {
      res.json({ dir: `${downloadsRootLabel}/stars`, files: [] });
    }
  });

  app.get('/api/local-data/stars/:fileName', (req, res) => {
    const fileName = String(req.params.fileName || '');
    if (!STAR_PACK_FILENAME_RE.test(fileName)) {
      res.status(400).json({ error: 'Invalid star pack filename' });
      return;
    }
    const fullPath = path.resolve(DOWNLOADS_STARS_DIR, fileName);
    if (!fullPath.startsWith(DOWNLOADS_STARS_DIR + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Star pack not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(fullPath);
  });

  app.put(
    '/api/local-data/stars/:fileName',
    express.raw({ type: 'application/octet-stream', limit: '80mb' }),
    (req, res) => {
      const fileName = String(req.params.fileName || '');
      if (!STAR_PACK_FILENAME_RE.test(fileName)) {
        res.status(400).json({ error: 'Invalid star pack filename' });
        return;
      }
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length < 32) {
        res.status(400).json({ error: 'Empty or invalid binary star pack payload' });
        return;
      }
      const fullPath = path.resolve(DOWNLOADS_STARS_DIR, fileName);
      if (!fullPath.startsWith(DOWNLOADS_STARS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid target path' });
        return;
      }
      const ok = writeFileAtomic(fullPath, buf);
      if (!ok) {
        res.status(500).json({ error: 'Failed to write star pack to downloads/stars folder' });
        return;
      }
      refreshStarsDiskManifest();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        fileName,
        byteLength: buf.length,
        savedPath: `${downloadsRootLabel}/stars/${fileName}`,
      });
    }
  );

  app.delete('/api/local-data/stars/:fileName', (req, res) => {
    const fileName = String(req.params.fileName || '');
    if (!STAR_PACK_FILENAME_RE.test(fileName)) {
      res.status(400).json({ error: 'Invalid star pack filename' });
      return;
    }
    const fullPath = path.resolve(DOWNLOADS_STARS_DIR, fileName);
    if (!fullPath.startsWith(DOWNLOADS_STARS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid target path' });
      return;
    }
    try {
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
      refreshStarsDiskManifest();
      res.json({ ok: true, fileName });
    } catch {
      res.status(500).json({ error: 'Failed to delete star pack file' });
    }
  });

  if (!effectiveIsProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(effectiveDistDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(effectiveDistDir, 'index.html'));
    });
  }

  const server = await new Promise<http.Server>((resolve, reject) => {
    const srv = app.listen(effectivePort, effectiveHost, () => {
      resolve(srv);
    });
    srv.on('error', reject);
  });

  const addr = server.address();
  const boundPort = typeof addr === 'object' && addr ? addr.port : effectivePort;
  console.log(`Sidereal Atlas server running at http://${effectiveHost}:${boundPort}`);
  return {
    app,
    server,
    port: boundPort,
    host: effectiveHost,
    downloadsDir: DOWNLOADS_ROOT_DIR,
  };
}

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled rejection:', reason);
});

if (process.env.NOXCHART_EMBEDDED !== '1') {
  startNoxChartServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
