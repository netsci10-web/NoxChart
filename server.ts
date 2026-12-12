import express from 'express';
import fs from 'fs';
import type http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import {
  DwarfCommandError,
  DwarfValidationError,
  dwarfScopeManager,
} from './server/dwarfClient.js';
import type { DwarfModelKey } from './server/dwarfProtocol.js';
import { dwarfRtspHub, probeTcpPort } from './server/dwarfRtspBridge.js';
import { registerEquipmentRoutes } from './server/equipment/routes.js';
import { serverLog } from './server/activityLogger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('-')) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const eqArg = process.argv.find((a) => a.startsWith(prefix));
  return eqArg ? eqArg.slice(prefix.length) : undefined;
}

const cliPort = Number(parseCliArg('--port'));
const envPort = Number(process.env.PORT);
const nginxPort = Number(process.env.NGINX_PORT);
const defaultAppPort = Number(process.env.DEFAULT_APP_PORT) || 3000;
const PORT =
  Number.isFinite(cliPort) && cliPort > 0
    ? cliPort
    : Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort
    ? envPort
    : defaultAppPort;
const HOST = parseCliArg('--host') || process.env.NOXCHART_HOST || process.env.HOST || '0.0.0.0';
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
const DOWNLOADS_LUNA_DIR = path.join(DOWNLOADS_ROOT_DIR, 'luna');
const DEFAULT_DWARF_PHOTOS_DIR = path.join(DOWNLOADS_ROOT_DIR, 'dwarf-photos');
const DWARF_SETTINGS_DISK_PATH = path.join(DOWNLOADS_ROOT_DIR, 'dwarf-settings.json');
const ASTEROIDS_DISK_PATH = path.join(DOWNLOADS_ASTEROIDS_DIR, 'mpc-bright-asteroids.json');
const COMETS_DISK_PATH = path.join(DOWNLOADS_COMETS_DIR, 'mpc-comets.json');
const STAR_PACK_FILENAME_RE = /^noxchart_stars_tier[1-6]\.noxstars$/;

function ensureDownloadDirs(): void {
  try {
    fs.mkdirSync(DOWNLOADS_STARS_DIR, { recursive: true });
    fs.mkdirSync(DOWNLOADS_ASTEROIDS_DIR, { recursive: true });
    fs.mkdirSync(DOWNLOADS_COMETS_DIR, { recursive: true });
    fs.mkdirSync(DOWNLOADS_LUNA_DIR, { recursive: true });
    fs.mkdirSync(DEFAULT_DWARF_PHOTOS_DIR, { recursive: true });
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
  shutdown: () => Promise<void>;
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

  // Lightweight API diagnostic tracer (DWARF commands, non-polling API actions, and HTTP >= 400 errors)
  app.use('/api', (req, res, next) => {
    const reqPath = req.path || '';
    if (reqPath.startsWith('/logs') || reqPath === '/health') {
      next();
      return;
    }
    const isNoisyPoll =
      req.method === 'GET' &&
      (reqPath === '/equipment/state' ||
        reqPath === '/dwarf/status' ||
        reqPath === '/dwarf/events' ||
        reqPath.includes('/stream') ||
        reqPath.includes('/preview.png'));
    const startedAt = Date.now();
    res.on('finish', () => {
      const status = res.statusCode;
      const elapsedMs = Date.now() - startedAt;
      if (isNoisyPoll && status < 400) return;
      // /api/equipment/* already logs richer details in equipment routes; only capture uncaught 5xx or DWARF/general API here
      if (reqPath.startsWith('/equipment/') && status < 500) return;
      const isDwarf = reqPath.startsWith('/dwarf/');
      const category = isDwarf ? 'dwarf' : 'network';
      const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : isDwarf ? 'info' : 'debug';
      serverLog.log(
        level,
        category,
        `api.${req.method.toLowerCase()}`,
        `${req.method} /api${reqPath} → ${status} (${elapsedMs}ms)`,
        {
          method: req.method,
          path: `/api${reqPath}`,
          status,
          elapsedMs,
        }
      );
    });
    next();
  });

  app.get('/api/logs', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sinceId = Number(req.query.sinceId ?? 0);
    const limit = Number(req.query.limit ?? 3000);
    const { entries, latestId, totalBuffered } = serverLog.list({
      sinceId: Number.isFinite(sinceId) ? sinceId : 0,
      limit: Number.isFinite(limit) ? limit : 3000,
    });
    res.json({
      ok: true,
      entries,
      latestId,
      totalBuffered,
      meta: serverLog.getMeta(),
    });
  });

  app.post('/api/logs/clear', (_req, res) => {
    serverLog.clear();
    res.json({ ok: true });
  });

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

  // Single pre-gzipped lunar dataset bundle (IAU moon_features + curated atlas + downloads/luna VMA Korean guide)
  let lunarBundleCache: GzippedAsset | null = null;
  app.get('/api/lunar/bundle', (req, res) => {
    try {
      if (!lunarBundleCache) {
        const readFirstExisting = (candidates: string[]): unknown => {
          for (const p of candidates) {
            try {
              if (fs.existsSync(p) && fs.statSync(p).isFile()) {
                return JSON.parse(fs.readFileSync(p, 'utf-8'));
              }
            } catch {
              // Try next candidate
            }
          }
          return null;
        };

        const publicLunarDir = path.resolve(__dirname, 'public', 'lunar');
        const distLunarDir = path.resolve(effectiveDistDir, 'lunar');
        const distLunaDownloadsDir = path.resolve(effectiveDistDir, 'data', 'downloads', 'luna');

        const moonPayload = readFirstExisting([
          path.join(publicLunarDir, 'moon_features.json'),
          path.join(distLunarDir, 'moon_features.json'),
        ]) as { features?: unknown[] } | null;

        const curatedPayload = readFirstExisting([
          path.join(publicLunarDir, 'lunar_atlas_curated.json'),
          path.join(distLunarDir, 'lunar_atlas_curated.json'),
        ]) as { features?: unknown[] } | null;

        const vmaPayload = readFirstExisting([
          path.join(DOWNLOADS_LUNA_DIR, 'vma_elger_ko.json'),
          path.resolve(__dirname, 'public', 'data', 'downloads', 'luna', 'vma_elger_ko.json'),
          path.join(distLunaDownloadsDir, 'vma_elger_ko.json'),
        ]) as { features?: unknown[] } | null;

        const bundleJson = JSON.stringify({
          moonFeatures: Array.isArray(moonPayload?.features) ? moonPayload.features : [],
          curatedAtlas: Array.isArray(curatedPayload?.features) ? curatedPayload.features : [],
          vmaElgerKo: Array.isArray(vmaPayload?.features) ? vmaPayload.features : [],
        });
        const raw = Buffer.from(bundleJson, 'utf-8');
        const gzip = zlib.gzipSync(raw, { level: 6 });
        lunarBundleCache = { raw, gzip };
      }

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      if (acceptEncoding.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.end(lunarBundleCache.gzip);
      } else {
        res.end(lunarBundleCache.raw);
      }
    } catch {
      res.status(500).json({ error: 'Lunar dataset bundle unavailable' });
    }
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
      luna: { dir: `${downloadsRootLabel}/luna`, files: listDirFiles(DOWNLOADS_LUNA_DIR) },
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

  // Allowlisted HTTPS-only GitHub star pack streaming proxy (avoids GitHub Releases CORS restrictions)
  const ALLOWED_GITHUB_HOSTS = new Set([
    'github.com',
    'raw.githubusercontent.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'cdn.jsdelivr.net',
  ]);
  const isAllowedGitHubHost = (hostname: string): boolean => {
    const h = hostname.toLowerCase();
    return ALLOWED_GITHUB_HOSTS.has(h) || /^[a-z0-9-]+\.github\.io$/.test(h);
  };

  app.get('/api/star-packs/github-proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || rawUrl.length > 1024) {
      res.status(400).json({ error: 'Missing or invalid GitHub URL' });
      return;
    }
    let currentUrl: URL;
    try {
      currentUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Malformed URL' });
      return;
    }
    if (
      currentUrl.protocol !== 'https:' ||
      !isAllowedGitHubHost(currentUrl.hostname) ||
      !/\/noxchart_stars_tier[1-6]\.noxstars$/i.test(currentUrl.pathname)
    ) {
      res.status(403).json({ error: 'Only HTTPS GitHub URLs targeting noxchart_stars_tier1~6.noxstars are allowed' });
      return;
    }

    const MAX_PACK_BYTES = 80 * 1024 * 1024;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120000);
    req.on('close', () => controller.abort());

    try {
      let upstream: globalThis.Response | null = null;
      for (let hop = 0; hop < 4; hop++) {
        const resp = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'NoxChart-StarPackMirror/1.0' },
        });
        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (!loc) break;
          const nextUrl = new URL(loc, currentUrl);
          if (nextUrl.protocol !== 'https:' || !isAllowedGitHubHost(nextUrl.hostname)) {
            clearTimeout(timeout);
            res.status(403).json({ error: 'Blocked redirect to non-GitHub host' });
            return;
          }
          currentUrl = nextUrl;
          continue;
        }
        upstream = resp;
        break;
      }

      if (!upstream || !upstream.ok || !upstream.body) {
        clearTimeout(timeout);
        res.status(upstream?.status === 404 ? 404 : 502).json({
          error: upstream?.status === 404 ? 'Star pack not found on GitHub' : 'Failed to fetch star pack from GitHub',
        });
        return;
      }

      const contentLen = Number(upstream.headers.get('content-length') || 0);
      if (contentLen > MAX_PACK_BYTES) {
        clearTimeout(timeout);
        res.status(413).json({ error: 'Star pack exceeds 80 MB limit' });
        return;
      }

      const reader = upstream.body.getReader();
      let headerChecked = false;
      let totalSent = 0;
      const magicBuf: number[] = [];
      const pendingChunks: Uint8Array[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        totalSent += value.byteLength;
        if (totalSent > MAX_PACK_BYTES) {
          await reader.cancel().catch(() => undefined);
          if (!res.headersSent) {
            res.status(413).json({ error: 'Star pack exceeds 80 MB limit' });
          } else {
            res.end();
          }
          clearTimeout(timeout);
          return;
        }

        if (!headerChecked) {
          pendingChunks.push(value);
          for (let i = 0; i < value.byteLength && magicBuf.length < 4; i++) {
            magicBuf.push(value[i]);
          }
          if (magicBuf.length < 4) continue;

          const isNxst =
            magicBuf[0] === 0x4e &&
            magicBuf[1] === 0x58 &&
            magicBuf[2] === 0x53 &&
            magicBuf[3] === 0x54;
          if (!isNxst) {
            await reader.cancel().catch(() => undefined);
            clearTimeout(timeout);
            res.status(422).json({ error: 'Remote file is not a valid .noxstars binary pack' });
            return;
          }
          headerChecked = true;
          res.setHeader('Content-Type', 'application/octet-stream');
          if (contentLen > 0) {
            res.setHeader('Content-Length', String(contentLen));
          }
          res.setHeader('Cache-Control', 'public, max-age=3600');
          for (const chunk of pendingChunks) {
            res.write(Buffer.from(chunk));
          }
          pendingChunks.length = 0;
        } else {
          res.write(Buffer.from(value));
        }
      }

      clearTimeout(timeout);
      if (!headerChecked && !res.headersSent) {
        res.status(422).json({ error: 'Empty or invalid .noxstars file' });
        return;
      }
      res.end();
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).json({ error: 'GitHub mirror download failed or timed out' });
      } else {
        res.end();
      }
    }
  });

  // COBS (Comet Observation Database - https://cobs.si) comet metadata & recent observations proxy
  interface CobsCacheEntry {
    at: number;
    payload: unknown;
  }
  const COBS_COMET_CACHE = new Map<string, CobsCacheEntry>();
  const COBS_CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes
  const COBS_MAX_CACHE = 120;

  function normalizeCometDesForCobs(raw: string): string {
    const cleaned = raw
      .trim()
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    // Periodic numbered comet e.g. "12P/Pons-Brooks" -> "12P"
    const periodic = cleaned.match(/^(\d+[PD])(?:\/|\s|$)/i);
    if (periodic) return periodic[1].toUpperCase();
    // Non-periodic / hyperbolic / interstellar e.g. "C/2023 A3 Tsuchinshan-ATLAS" -> "C/2023 A3"
    const provisional = cleaned.match(/^([CPDAXI]\/\d{4}\s+[A-Z]{1,2}\d*(?:-[A-Z0-9]+)?)/i);
    if (provisional) return provisional[1].toUpperCase();
    // Compact MPC style e.g. "C/2023A3" -> "C/2023 A3"
    const compact = cleaned.match(/^([CPDAXI]\/\d{4})([A-Z]{1,2}\d*)/i);
    if (compact) return `${compact[1].toUpperCase()} ${compact[2].toUpperCase()}`;
    return cleaned.slice(0, 36);
  }

  function parseNumericOrNull(v: unknown): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  app.get('/api/cobs/comet', async (req, res) => {
    const rawDes = String(req.query.des || '').trim();
    if (!rawDes || rawDes.length > 80) {
      res.status(400).json({ error: 'Missing comet designation' });
      return;
    }
    const des = normalizeCometDesForCobs(rawDes);
    if (!des || !/^[A-Za-z0-9][A-Za-z0-9/\-\s]{0,38}$/.test(des)) {
      res.status(400).json({ error: 'Invalid comet designation format' });
      return;
    }

    const cacheKey = des.toUpperCase();
    const cached = COBS_COMET_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.at < COBS_CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.json(cached.payload);
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const cometParams = new URLSearchParams({
        des,
        'alt-des': 'true',
        orbit: 'true',
        'phys-par': 'true',
      });
      const cometResp = await fetch(`https://cobs.si/api/comet.api?${cometParams.toString()}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'NoxChart/1.0' },
      });

      if (!cometResp.ok) {
        clearTimeout(timeout);
        res.status(cometResp.status === 404 ? 404 : 502).json({
          found: false,
          des,
          error: 'Comet not found in COBS',
        });
        return;
      }

      const cometJson = (await cometResp.json()) as {
        object?: {
          id?: number;
          type?: string;
          name?: string;
          fullname?: string;
          mpc_name?: string;
          icq_name?: string;
          current_mag?: string | number | null;
          perihelion_date?: string | null;
          perihelion_mag?: string | number | null;
          peak_mag?: string | number | null;
          peak_mag_date?: string | null;
          is_observed?: boolean;
          is_active?: boolean;
          alias?: string[];
        };
        orbit?: {
          e?: number;
          a?: number;
          q?: number;
          ad?: number;
          i?: number;
          om?: number;
          w?: number;
          ma?: number;
          tp_cd?: string;
          per?: number;
          epoch?: string;
          reference?: string;
        };
        'phys-par'?: {
          H0?: string | number | null;
          n?: string | number | null;
          source?: string | null;
        };
      };

      if (!cometJson.object) {
        clearTimeout(timeout);
        res.status(404).json({ found: false, des, error: 'Comet record unavailable in COBS' });
        return;
      }

      const queryDes = cometJson.object.mpc_name || cometJson.object.name || des;
      const fromDate = new Date(Date.now() - 1000 * 60 * 60 * 24 * 540).toISOString().slice(0, 10);
      let obsObjects: Record<string, unknown>[] = [];
      let totalObsCount = 0;

      const fetchObsList = async (withFromDate: boolean) => {
        const obsParams = new URLSearchParams({
          format: 'json',
          des: queryDes,
          page: '1',
        });
        if (withFromDate) obsParams.set('from-date', fromDate);
        const r = await fetch(`https://cobs.si/api/obs_list.api?${obsParams.toString()}`, {
          signal: controller.signal,
          headers: { Accept: 'application/json', 'User-Agent': 'NoxChart/1.0' },
        });
        if (!r.ok) return null;
        return (await r.json()) as {
          info?: { recordsTotal?: number };
          objects?: Record<string, unknown>[];
        };
      };

      try {
        let obsJson = await fetchObsList(true);
        if (!obsJson || !Array.isArray(obsJson.objects) || obsJson.objects.length === 0) {
          obsJson = await fetchObsList(false);
        }
        if (obsJson && Array.isArray(obsJson.objects)) {
          obsObjects = obsJson.objects;
          totalObsCount = Number(obsJson.info?.recordsTotal ?? obsObjects.length) || obsObjects.length;
        }
      } catch {
        // Observations fetch is non-fatal; still return comet metadata
      }

      clearTimeout(timeout);

      const recentObservations = obsObjects.slice(0, 12).map((o) => {
        const observerObj = (o.observer as Record<string, unknown> | null) || null;
        const obsMethodObj = (o.obs_method as Record<string, unknown> | null) || null;
        const instTypeObj = (o.instrument_type as Record<string, unknown> | null) || null;
        const firstName = String(observerObj?.first_name ?? '').trim();
        const lastName = String(observerObj?.last_name ?? '').trim();
        const observerName =
          [firstName, lastName].filter(Boolean).join(' ') ||
          String(observerObj?.icq_name ?? '').trim() ||
          'Observer';
        const tailLen = parseNumericOrNull(o.tail_length);
        const tailUnit = o.tail_length_unit ? String(o.tail_length_unit) : null;
        return {
          obsDate: String(o.obs_date ?? ''),
          type: String(o.type ?? ''), // 'V' visual, 'C' CCD/CMOS
          magnitude: parseNumericOrNull(o.magnitude),
          comaArcmin: parseNumericOrNull(o.coma_diameter),
          dc: o.coma_dc !== null && o.coma_dc !== undefined && String(o.coma_dc).trim() !== '' ? String(o.coma_dc).trim() : null,
          tailLength: tailLen,
          tailUnit,
          tailPa: parseNumericOrNull(o.tail_pa),
          methodKey: obsMethodObj?.key ? String(obsMethodObj.key) : null,
          methodName: obsMethodObj?.name ? String(obsMethodObj.name) : null,
          instrumentApertureCm: parseNumericOrNull(o.instrument_aperture),
          instrumentType: instTypeObj?.name ? String(instTypeObj.name) : null,
          observer: observerName,
          country: observerObj?.country ? String(observerObj.country) : null,
          location: o.location ? String(o.location) : null,
        };
      });

      const validMags = recentObservations
        .map((r) => r.magnitude)
        .filter((m): m is number => m !== null);
      const visualObs = recentObservations.find((r) => r.type === 'V' && r.magnitude !== null) ?? null;
      const ccdObs = recentObservations.find((r) => r.type !== 'V' && r.magnitude !== null) ?? null;
      const latestComaObs = recentObservations.find((r) => r.comaArcmin !== null) ?? null;
      const latestDcObs = recentObservations.find((r) => r.dc !== null) ?? null;
      const latestTailObs = recentObservations.find((r) => r.tailLength !== null) ?? null;

      let medianRecentMag: number | null = null;
      if (validMags.length > 0) {
        const sorted = [...validMags].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        medianRecentMag =
          sorted.length % 2 === 1 ? sorted[mid] : Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2));
      }

      // Build chronological lightcurve points from COBS observations (newest -> oldest in obsObjects)
      const rawLightcurve: { t: number; m: number; type: 'V' | 'C' }[] = [];
      for (let i = 0; i < obsObjects.length; i++) {
        const o = obsObjects[i];
        const mag = parseNumericOrNull(o.magnitude);
        if (mag === null || mag < -5 || mag > 26) continue;
        const dateStr = String(o.obs_date ?? '').trim();
        if (!dateStr) continue;
        const iso = dateStr.includes('T') ? dateStr : `${dateStr.replace(' ', 'T')}Z`;
        const t = Date.parse(iso);
        if (!Number.isFinite(t)) continue;
        const obsType: 'V' | 'C' = String(o.type ?? '').toUpperCase() === 'V' ? 'V' : 'C';
        rawLightcurve.push({ t, m: Number(mag.toFixed(2)), type: obsType });
      }
      rawLightcurve.sort((a, b) => a.t - b.t);
      const MAX_LIGHTCURVE_POINTS = 140;
      let lightcurve = rawLightcurve;
      if (rawLightcurve.length > MAX_LIGHTCURVE_POINTS) {
        const sampled: { t: number; m: number; type: 'V' | 'C' }[] = [];
        const step = (rawLightcurve.length - 1) / (MAX_LIGHTCURVE_POINTS - 1);
        for (let k = 0; k < MAX_LIGHTCURVE_POINTS; k++) {
          sampled.push(rawLightcurve[Math.round(k * step)]);
        }
        lightcurve = sampled;
      }

      const obj = cometJson.object;
      const orb = cometJson.orbit;
      const phys = cometJson['phys-par'];
      const payload = {
        found: true,
        des: queryDes,
        object: {
          id: obj.id ?? null,
          type: obj.type ?? null,
          name: obj.name ?? queryDes,
          fullname: obj.fullname ?? queryDes,
          mpcName: obj.mpc_name ?? queryDes,
          currentMag: parseNumericOrNull(obj.current_mag),
          perihelionDate: obj.perihelion_date ?? null,
          perihelionMag: parseNumericOrNull(obj.perihelion_mag),
          peakMag: parseNumericOrNull(obj.peak_mag),
          peakMagDate: obj.peak_mag_date ?? null,
          isObserved: Boolean(obj.is_observed),
          isActive: Boolean(obj.is_active),
          aliases: Array.isArray(obj.alias) ? obj.alias.slice(0, 6) : [],
        },
        orbit: orb
          ? {
              e: parseNumericOrNull(orb.e),
              a: parseNumericOrNull(orb.a),
              q: parseNumericOrNull(orb.q),
              ad: parseNumericOrNull(orb.ad),
              i: parseNumericOrNull(orb.i),
              om: parseNumericOrNull(orb.om),
              w: parseNumericOrNull(orb.w),
              tpCd: orb.tp_cd ?? null,
              periodYears: parseNumericOrNull(orb.per),
              epoch: orb.epoch ?? null,
              reference: orb.reference ?? null,
            }
          : null,
        physPar: phys
          ? {
              H0: parseNumericOrNull(phys.H0),
              n: parseNumericOrNull(phys.n),
              source: phys.source ?? null,
            }
          : null,
        summary: {
          totalObservations: totalObsCount,
          latestObsDate: recentObservations[0]?.obsDate ?? null,
          medianRecentMag,
          latestVisualMag: visualObs?.magnitude ?? null,
          latestVisualDate: visualObs?.obsDate ?? null,
          latestCcdMag: ccdObs?.magnitude ?? null,
          latestCcdDate: ccdObs?.obsDate ?? null,
          latestComaArcmin: latestComaObs?.comaArcmin ?? null,
          latestDc: latestDcObs?.dc ?? null,
          latestTailLength: latestTailObs?.tailLength ?? null,
          latestTailUnit: latestTailObs?.tailUnit ?? null,
          latestTailPa: latestTailObs?.tailPa ?? null,
        },
        lightcurve,
        recentObservations,
        cobsUrl: obj.id ? `https://cobs.si/comet/${obj.id}/` : `https://cobs.si/`,
        fetchedAt: Date.now(),
      };

      if (COBS_COMET_CACHE.size >= COBS_MAX_CACHE) {
        const oldest = COBS_COMET_CACHE.keys().next().value;
        if (oldest) COBS_COMET_CACHE.delete(oldest);
      }
      COBS_COMET_CACHE.set(cacheKey, { at: Date.now(), payload });

      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.json(payload);
    } catch {
      clearTimeout(timeout);
      res.status(502).json({ found: false, des, error: 'Failed to contact COBS database' });
    }
  });

  // ---------------------------------------------------------------------------
  // Latest Supernovae (Rochester Astronomy: rochesterastronomy.org/supernova.html)
  // ---------------------------------------------------------------------------
  interface ParsedSupernovaRecord {
    snId: string;
    displayName: string;
    mag: number;
    snType: string;
    raDeg: number;
    decDeg: number;
    hostGalaxy: string;
    discoveryDate?: string;
    lastObsDate?: string;
    discoverer?: string;
    offsetText?: string;
    redshift?: string;
    aliases?: string[];
    isActiveBright: boolean;
    isStaleOverMonth: boolean;
    tnsUrl: string;
    rochesterUrl: string;
    subPageUrl?: string;
  }

  interface SupernovaeCacheEntry {
    at: number;
    lastUpstreamFetchAt: number;
    payload: {
      source: string;
      sourceUrl: string;
      fetchedAt: number;
      activeBrightCount: number;
      totalCount: number;
      supernovae: ParsedSupernovaRecord[];
    };
  }

  const SUPERNOVAE_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
  const SUPERNOVAE_FORCE_COOLDOWN_MS = 30 * 1000; // 30 seconds rate-limit on ?refresh=1
  const SUPERNOVAE_UPSTREAM_URLS = [
    'https://www.rochesterastronomy.org/supernova.html',
    'https://www.physics.purdue.edu/brightsupernovae/supernova.html',
  ] as const;
  let supernovaeCache: SupernovaeCacheEntry | null = null;

  function decodeHtmlEntitiesPlain(input: string): string {
    return input
      .replace(/<[^>]*>/g, ' ')
      .replace(/<[^>\n]*$/g, ' ')
      .replace(/&deg;/gi, '°')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&#(\d+);/g, (_m, num) => {
        const code = Number(num);
        return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : '';
      })
      .replace(/\s+/g, ' ')
      .trim();
  }

  function formatSupernovaDisplayName(rawLabel: string, snId: string): string {
    const cleaned = decodeHtmlEntitiesPlain(rawLabel).slice(0, 40);
    if (!cleaned) return `SN ${snId}`;
    if (/^(SN|AT|PSN|PNV|TCP)\b/i.test(cleaned) || /^AT\d/i.test(cleaned)) {
      return cleaned;
    }
    if (/^\d{4}[a-z]{1,6}$/i.test(cleaned)) {
      return `SN ${cleaned}`;
    }
    return cleaned;
  }

  function parseRochesterSupernovaeHtml(html: string): {
    activeBrightCount: number;
    supernovae: ParsedSupernovaRecord[];
  } {
    const byId = new Map<string, ParsedSupernovaRecord>();

    // 1. Parse top summary table: "All active supernova over mag 17.0"
    const summaryTableStart = html.search(/All active supernova over mag/i);
    if (summaryTableStart >= 0) {
      const tableEnd = html.indexOf('</table>', summaryTableStart);
      if (tableEnd > summaryTableStart) {
        const tableHtml = html.slice(summaryTableStart, tableEnd);
        const rowRe =
          /<tr>\s*<td><a href="#([0-9]{4}[A-Za-z0-9_-]{1,16})"[^>]*>([^<]+)<\/a><\/td>\s*<td>([^<]+)<\/td>\s*<td>([^<]+)<\/td>\s*<td>(?:<a[^>]*ra=([0-9.\-]+)&(?:amp;)?de=([0-9.\-+]+)[^>]*>)?([^<]*)(?:<\/a>)?<\/td>\s*<\/tr>/gi;
        let m: RegExpExecArray | null;
        while ((m = rowRe.exec(tableHtml)) !== null) {
          const snId = m[1].trim();
          const rawLabel = m[2].trim();
          const rawMagStr = m[3].trim();
          const isStaleOverMonth = rawMagStr.includes('*');
          const mag = Number.parseFloat(rawMagStr.replace(/[^0-9.\-+]/g, ''));
          const snType = decodeHtmlEntitiesPlain(m[4]).slice(0, 24) || 'unk';
          const raHours = Number.parseFloat(m[5]);
          const decDeg = Number.parseFloat(m[6]);
          const hostGalaxy = decodeHtmlEntitiesPlain(m[7]).slice(0, 64) || 'none';
          if (
            !snId ||
            !Number.isFinite(mag) ||
            !Number.isFinite(raHours) ||
            !Number.isFinite(decDeg) ||
            decDeg < -90 ||
            decDeg > 90
          ) {
            continue;
          }
          const raDeg = (((raHours * 15) % 360) + 360) % 360;
          byId.set(snId.toLowerCase(), {
            snId,
            displayName: formatSupernovaDisplayName(rawLabel, snId),
            mag,
            snType,
            raDeg,
            decDeg,
            hostGalaxy,
            isActiveBright: true,
            isStaleOverMonth,
            tnsUrl: `https://www.wis-tns.org/object/${encodeURIComponent(snId)}`,
            rochesterUrl: `https://www.rochesterastronomy.org/supernova.html#${encodeURIComponent(snId)}`,
          });
        }
      }
    }

    const activeBrightCount = byId.size;

    const enrichFromBlock = (
      snId: string,
      rawLabel: string,
      blockHtml: string,
      inheritedDiscoverer?: string
    ) => {
      const key = snId.toLowerCase();
      const existing = byId.get(key);

      const coordMatch = blockHtml.match(
        /wikisky\.org\/\?ra=([0-9.\-]+)&(?:amp;)?de=([0-9.\-+]+)/i
      );
      let raDeg = existing?.raDeg;
      let decDeg = existing?.decDeg;
      if (coordMatch) {
        const rh = Number.parseFloat(coordMatch[1]);
        const dd = Number.parseFloat(coordMatch[2]);
        if (Number.isFinite(rh) && Number.isFinite(dd) && dd >= -90 && dd <= 90) {
          raDeg = (((rh * 15) % 360) + 360) % 360;
          decDeg = dd;
        }
      }
      if (raDeg === undefined || decDeg === undefined) return;

      const magMatch = blockHtml.match(/Mag\s+([0-9]+(?:\.[0-9]+)?)(?::([0-9]{1,2}\/[0-9]{1,2}(?:\/[0-9]{2,4})?))?/i);
      const parsedMag = magMatch ? Number.parseFloat(magMatch[1]) : NaN;
      const mag = existing ? existing.mag : parsedMag;
      if (!Number.isFinite(mag)) return;

      // Only keep active bright summary entries OR observable recent entries <= 18.0 mag
      if (!existing && mag > 18.0) return;

      const lastObsDate = magMatch?.[2]?.trim().slice(0, 16);

      // Type
      const typeMatch = blockHtml.match(/Type\s+([A-Za-z0-9+\-?./ ]{1,24}?)(?:\s*\(|\s*<|\s*,|\s*$)/i);
      const parsedType = typeMatch ? decodeHtmlEntitiesPlain(typeMatch[1]).slice(0, 24) : '';
      const snType =
        existing && existing.snType && existing.snType !== 'unk'
          ? existing.snType
          : parsedType && parsedType.toLowerCase() !== 'unknown'
          ? parsedType
          : existing?.snType || 'unk';

      // Discovery date
      const discDateMatch = blockHtml.match(/discovered\s+(\d{4}\/\d{1,2}\/\d{1,2}(?:\.\d+)?)/i);
      const discoveryDate = discDateMatch ? discDateMatch[1].slice(0, 10) : existing?.discoveryDate;

      // Discoverer (strip HTML tags first so links with parentheses like Wikipedia URLs parse cleanly)
      let discoverer = existing?.discoverer;
      const plainBlock = decodeHtmlEntitiesPlain(blockHtml);
      const byMatch = plainBlock.match(
        /discovered\s+\d{4}\/\d{1,2}\/\d{1,2}(?:\.\d+)?\s+by\s+(.{2,100}?)(?:\s+at\s+R\.?A\.?|\s+Found\s+in|\s+Mag\s+|\s+Located\s+|\s*\(|$)/i
      );
      if (byMatch) {
        const cleanDisc = byMatch[1].replace(/[.,;:]+$/, '').trim();
        if (cleanDisc) discoverer = cleanDisc.slice(0, 64);
      } else if (!discoverer && inheritedDiscoverer) {
        discoverer = inheritedDiscoverer.slice(0, 64);
      }

      // Host galaxy
      let hostGalaxy = existing?.hostGalaxy || 'none';
      const foundInMatch = blockHtml.match(/Found in\s+(?:<a[^>]*>)?([^<]+)(?:<\/a>)?/i);
      const hostParenMatch = blockHtml.match(/\(host\s+(?:<a[^>]*>)?([^<)]+)(?:<\/a>)?\s*\)/i);
      const candidateHost = decodeHtmlEntitiesPlain(
        foundInMatch?.[1] || hostParenMatch?.[1] || ''
      ).slice(0, 64);
      if (
        candidateHost &&
        (hostGalaxy === 'none' || hostGalaxy === 'anonymous' || !existing)
      ) {
        hostGalaxy = candidateHost;
      }

      // Offset from host center
      let offsetText = existing?.offsetText;
      const offsetMatch = blockHtml.match(
        /Located\s+([^<(\n]{4,90}?)\s+of the center/i
      );
      if (offsetMatch) {
        offsetText = decodeHtmlEntitiesPlain(offsetMatch[1]).slice(0, 80);
      }

      // Redshift
      let redshift = existing?.redshift;
      const zMatch = blockHtml.match(/z(?:host)?\s*=\s*([0-9.]+)/i);
      if (zMatch) {
        redshift = zMatch[1].slice(0, 16);
      }

      // Aliases: (= ATLAS26ncp) (= GOTO26ltt)
      const aliases: string[] = [];
      const aliasRe = /\(=\s*([^()<>]{2,40})\)/g;
      let am: RegExpExecArray | null;
      while ((am = aliasRe.exec(blockHtml.slice(0, 420))) !== null) {
        const a = decodeHtmlEntitiesPlain(am[1]).slice(0, 40);
        if (a && !aliases.includes(a)) aliases.push(a);
        if (aliases.length >= 6) break;
      }

      // Optional Rochester sub-page link (strictly relative snYYYY/sn...html)
      let subPageUrl = existing?.subPageUrl;
      const subMatch = blockHtml.match(/href="(sn\d{4}\/[A-Za-z0-9_.\-]+\.html)"/i);
      if (subMatch) {
        subPageUrl = `https://www.rochesterastronomy.org/${subMatch[1]}`;
      }

      byId.set(key, {
        snId,
        displayName: existing?.displayName || formatSupernovaDisplayName(rawLabel, snId),
        mag,
        snType,
        raDeg,
        decDeg,
        hostGalaxy,
        discoveryDate,
        lastObsDate: lastObsDate || existing?.lastObsDate,
        discoverer,
        offsetText,
        redshift,
        aliases: aliases.length > 0 ? aliases : existing?.aliases,
        isActiveBright: existing?.isActiveBright ?? false,
        isStaleOverMonth: existing?.isStaleOverMonth ?? false,
        tnsUrl: `https://www.wis-tns.org/object/${encodeURIComponent(snId)}`,
        rochesterUrl: `https://www.rochesterastronomy.org/supernova.html#${encodeURIComponent(snId)}`,
        subPageUrl,
      });
    };

    // 2. Scan featured individual supernova blocks (<a id="2026xxxx">...</a>)
    const featuredRe = /<a id="([0-9]{4}[A-Za-z0-9]{1,12})">([^<]+)<\/a>/g;
    let fm: RegExpExecArray | null;
    while ((fm = featuredRe.exec(html)) !== null) {
      const snId = fm[1].trim();
      const rawLabel = fm[2].trim();
      const startIdx = fm.index;
      const endTable = html.indexOf('</table>', startIdx);
      const endBr = html.indexOf('<br clear="all"', startIdx);
      let endIdx = startIdx + 2200;
      if (endTable > startIdx && endTable < endIdx) endIdx = endTable;
      if (endBr > startIdx && endBr < endIdx) endIdx = endBr;
      enrichFromBlock(snId, rawLabel, html.slice(startIdx, endIdx));
    }

    // 3. Scan survey list items (<li id="2026xxxx">...</li>) with preceding <label>...discovered by ...</label>
    const ulRe = /<label>([\s\S]{0,600}?)<\/label>([\s\S]*?)<\/ul>/gi;
    let um: RegExpExecArray | null;
    while ((um = ulRe.exec(html)) !== null) {
      const labelClean = decodeHtmlEntitiesPlain(um[1]);
      const discByMatch = labelClean.match(/discovered by\s+(.+)$/i);
      const groupDiscoverer = discByMatch ? discByMatch[1].trim().slice(0, 64) : undefined;
      const listHtml = um[2];
      const liRe = /<li id="([0-9]{4}[A-Za-z0-9]{1,12})">([\s\S]*?)<\/li>/gi;
      let lm: RegExpExecArray | null;
      while ((lm = liRe.exec(listHtml)) !== null) {
        const snId = lm[1].trim();
        const body = lm[2];
        const rawLabelMatch = body.match(/^([A-Za-z0-9+\-_]+)/);
        const rawLabel = rawLabelMatch ? rawLabelMatch[1] : snId;
        enrichFromBlock(snId, rawLabel, body, groupDiscoverer);
      }
    }

    // Sort: active bright (<=17m summary) first by mag, then remaining observable (<=18m) by mag
    const sorted = Array.from(byId.values())
      .sort((a, b) => {
        if (a.isActiveBright !== b.isActiveBright) return a.isActiveBright ? -1 : 1;
        if (a.isStaleOverMonth !== b.isStaleOverMonth) return a.isStaleOverMonth ? 1 : -1;
        return a.mag - b.mag || a.snId.localeCompare(b.snId);
      })
      .slice(0, 120);

    return {
      activeBrightCount,
      supernovae: sorted,
    };
  }

  app.get('/api/supernovae/latest', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    const now = Date.now();

    if (supernovaeCache) {
      const cacheFresh = now - supernovaeCache.at < SUPERNOVAE_CACHE_TTL_MS;
      const withinForceCooldown =
        forceRefresh && now - supernovaeCache.lastUpstreamFetchAt < SUPERNOVAE_FORCE_COOLDOWN_MS;
      if ((!forceRefresh && cacheFresh) || withinForceCooldown) {
        res.setHeader('Cache-Control', 'public, max-age=600');
        res.json(supernovaeCache.payload);
        return;
      }
    }

    let html: string | null = null;
    let usedUrl: string = SUPERNOVAE_UPSTREAM_URLS[0];

    for (const url of SUPERNOVAE_UPSTREAM_URLS) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 16000);
      try {
        const resp = await fetch(url, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'NoxChart/1.0 (Astronomy Sky Atlas)',
            Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          },
        });
        clearTimeout(timeout);
        if (!resp.ok) continue;
        const buf = await resp.arrayBuffer();
        // Rochester Astronomy serves ISO-8859-1 / Latin-1 HTML
        html = new TextDecoder('latin1').decode(buf);
        usedUrl = url;
        if (html.length > 5000) break;
      } catch {
        clearTimeout(timeout);
      }
    }

    if (!html) {
      if (supernovaeCache) {
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.json(supernovaeCache.payload);
        return;
      }
      res.status(502).json({
        error: 'Rochester Astronomy 초신성 목록 서버에 연결하지 못했습니다.',
      });
      return;
    }

    const parsed = parseRochesterSupernovaeHtml(html);
    const payload = {
      source: 'Latest Supernovae (Rochester Astronomy)',
      sourceUrl: usedUrl,
      fetchedAt: now,
      activeBrightCount: parsed.activeBrightCount,
      totalCount: parsed.supernovae.length,
      supernovae: parsed.supernovae,
    };

    supernovaeCache = {
      at: now,
      lastUpstreamFetchAt: now,
      payload,
    };

    res.setHeader('Cache-Control', 'public, max-age=600');
    res.json(payload);
  });

  // Per-supernova observation log, lightcurve photometry, thumbnail & reference links (Rochester Astronomy)
  interface SupernovaDetailObservationServer {
    observer: string;
    date: string;
    timestampMs: number;
    mag: number | null;
    filter: string;
    comments: string;
    imageUrl?: string;
  }

  interface SupernovaDetailLinkServer {
    source?: string;
    label: string;
    url: string;
  }

  interface SupernovaDetailPayloadServer {
    snId: string;
    hasSubPage: boolean;
    subPageUrl?: string;
    fetchedAt: number;
    title?: string;
    summaryText?: string;
    thumbnailUrl?: string;
    summary: {
      totalObservations: number;
      photometryCount: number;
      peakMag: number | null;
      peakDate: string | null;
      latestMag: number | null;
      latestDate: string | null;
      latestFilter: string | null;
      firstObsDate: string | null;
      lastObsDate: string | null;
    };
    lightcurve: {
      t: number;
      m: number;
      type: 'V' | 'C';
      filter: string;
    }[];
    recentObservations: SupernovaDetailObservationServer[];
    references: SupernovaDetailLinkServer[];
    spectraLinks: SupernovaDetailLinkServer[];
  }

  const SUPERNOVA_DETAIL_CACHE = new Map<
    string,
    { at: number; lastFetchAt: number; payload: SupernovaDetailPayloadServer }
  >();
  const SUPERNOVA_DETAIL_TTL_MS = 30 * 60 * 1000;
  const SUPERNOVA_DETAIL_COOLDOWN_MS = 20 * 1000;
  const SN_ID_RE = /^[0-9]{4}[A-Za-z0-9_-]{1,16}$/;
  const SN_SUBPAGE_RE = /^sn(\d{4})\/[A-Za-z0-9_.\-]{1,64}\.html$/;

  function sanitizeExternalHttpUrl(raw: string, baseDirUrl?: string): string | undefined {
    const trimmed = raw.trim();
    if (!trimmed || /^javascript:/i.test(trimmed) || /^data:/i.test(trimmed) || trimmed.startsWith('/cdn-cgi/')) {
      return undefined;
    }
    try {
      const resolved = baseDirUrl ? new URL(trimmed, baseDirUrl) : new URL(trimmed);
      if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return undefined;
      const host = resolved.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.')
      ) {
        return undefined;
      }
      return resolved.toString();
    } catch {
      return undefined;
    }
  }

  function parseRochesterObsTimestamp(dateStr: string): number {
    // Handles YYYY/MM/DD.ddd or YYYY/MM/DD
    const m = dateStr.trim().match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:\.(\d+))?/);
    if (!m) return NaN;
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    const frac = m[4] ? Number(`0.${m[4]}`) : 0;
    const ms = Date.UTC(year, month, day) + Math.round(frac * 86400 * 1000);
    return Number.isFinite(ms) ? ms : NaN;
  }

  function parseRochesterSupernovaDetailHtml(
    snId: string,
    subPageRel: string,
    html: string
  ): SupernovaDetailPayloadServer {
    const dirMatch = subPageRel.match(/^(sn\d{4})\/.+$/);
    const subDir = dirMatch ? dirMatch[1] : `sn${snId.slice(0, 4)}`;
    const baseDirUrl = `https://www.rochesterastronomy.org/${subDir}/`;
    const subPageUrl = `https://www.rochesterastronomy.org/${subPageRel}`;

    const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeHtmlEntitiesPlain(titleMatch[1]).slice(0, 120) : undefined;

    // Thumbnail image (typically <img alt="image" align="left" src="sn26xxxx_i.jpg" />)
    let thumbnailUrl: string | undefined;
    const imgMatch = html.match(/<img[^>]+src="([A-Za-z0-9_.\-]+\.(?:jpg|jpeg|png|gif|webp))"/i);
    if (imgMatch) {
      thumbnailUrl = `https://www.rochesterastronomy.org/${subDir}/${imgMatch[1]}`;
    }

    // Summary notes paragraph (contains "Discovered by ...")
    let summaryText: string | undefined;
    const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pRe.exec(html)) !== null) {
      const text = decodeHtmlEntitiesPlain(pm[1]);
      if (/Discovered by|Type\s+[A-Za-z0-9]|Constellation/i.test(text) && text.length > 20) {
        summaryText = text.slice(0, 480);
        break;
      }
    }

    // Dedicated web pages & Light curves / Spectra link lists
    const references: SupernovaDetailLinkServer[] = [];
    const spectraLinks: SupernovaDetailLinkServer[] = [];
    const ulRe = /<ul\b[^>]*>([\s\S]*?)<\/ul>/gi;
    let um: RegExpExecArray | null;
    while ((um = ulRe.exec(html)) !== null) {
      const ulStart = um.index;
      const beforeContext = html.slice(Math.max(0, ulStart - 120), ulStart);
      const ulBody = um[1];
      const isSpectraList = /Light curves and Spectra/i.test(beforeContext) || /Light curves and Spectra/i.test(ulBody);
      const isRefList = /Web pages dedicated/i.test(ulBody) || /Web pages dedicated/i.test(beforeContext);
      if (!isSpectraList && !isRefList) continue;

      const liParts = ulBody.split(/<li\b[^>]*>/i).slice(1);
      for (const liRaw of liParts) {
        const cleanChunk = liRaw.split(/<\/li>/i)[0] || liRaw;
        const aMatch = cleanChunk.match(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!aMatch) continue;
        const safeUrl = sanitizeExternalHttpUrl(aMatch[1], baseDirUrl);
        if (!safeUrl) continue;
        const linkText = decodeHtmlEntitiesPlain(aMatch[2]).slice(0, 80);
        const prefixText = decodeHtmlEntitiesPlain(cleanChunk.slice(0, aMatch.index)).slice(0, 48);
        const suffixText = decodeHtmlEntitiesPlain(
          cleanChunk.slice((aMatch.index ?? 0) + aMatch[0].length)
        ).slice(0, 48);
        const fullLabel = [prefixText, linkText, suffixText].filter(Boolean).join(' ').slice(0, 110);
        if (!fullLabel) continue;
        if (isSpectraList) {
          if (spectraLinks.length < 12) {
            spectraLinks.push({ label: fullLabel, url: safeUrl });
          }
        } else if (references.length < 12) {
          references.push({
            source: prefixText || undefined,
            label: linkText || fullLabel,
            url: safeUrl,
          });
        }
      }
    }

    // Chronological observation / photometry table (Image Credit | Date | Mag | Filter | Comments)
    const observations: SupernovaDetailObservationServer[] = [];
    const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tableRe.exec(html)) !== null) {
      const tableBody = tm[1];
      if (!/Image Credit|<th>Date<\/th>/i.test(tableBody)) continue;

      const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
      let rm: RegExpExecArray | null;
      while ((rm = rowRe.exec(tableBody)) !== null) {
        const rowHtml = rm[1];
        if (/<th\b/i.test(rowHtml)) continue;
        const tdRe = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
        const cells: string[] = [];
        let cm: RegExpExecArray | null;
        while ((cm = tdRe.exec(rowHtml)) !== null) {
          cells.push(cm[1]);
        }
        if (cells.length < 2) continue;

        const creditCell = cells[0] || '';
        const dateText = decodeHtmlEntitiesPlain(cells[1] || '').slice(0, 24);
        const magText = decodeHtmlEntitiesPlain(cells[2] || '').slice(0, 24);
        const filterText = decodeHtmlEntitiesPlain(cells[3] || '').slice(0, 20);
        const commentsText = decodeHtmlEntitiesPlain(cells[4] || '').slice(0, 160);

        const timestampMs = parseRochesterObsTimestamp(dateText);
        if (!Number.isFinite(timestampMs)) continue;

        const observer = decodeHtmlEntitiesPlain(creditCell).slice(0, 64) || 'Observer';
        const imgLinkMatch = creditCell.match(/<a\b[^>]*href="([^"]+)"/i);
        const imageUrl = imgLinkMatch ? sanitizeExternalHttpUrl(imgLinkMatch[1], baseDirUrl) : undefined;

        const magNumMatch = magText.match(/([0-9]+(?:\.[0-9]+)?)/);
        const parsedMag = magNumMatch ? Number.parseFloat(magNumMatch[1]) : NaN;
        const mag =
          Number.isFinite(parsedMag) && parsedMag >= 0 && parsedMag <= 25 ? parsedMag : null;

        observations.push({
          observer,
          date: dateText,
          timestampMs,
          mag,
          filter: filterText,
          comments: commentsText,
          imageUrl,
        });
      }
      if (observations.length > 0) break;
    }

    observations.sort((a, b) => a.timestampMs - b.timestampMs);

    const photoObs = observations.filter((o) => o.mag !== null);
    let peakMag: number | null = null;
    let peakDate: string | null = null;
    for (const o of photoObs) {
      if (o.mag !== null && (peakMag === null || o.mag < peakMag)) {
        peakMag = o.mag;
        peakDate = o.date;
      }
    }
    const latestPhoto = photoObs.length > 0 ? photoObs[photoObs.length - 1] : null;
    const firstObsDate = observations.length > 0 ? observations[0].date : null;
    const lastObsDate = observations.length > 0 ? observations[observations.length - 1].date : null;

    const lightcurve = photoObs.map((o) => {
      const fUp = (o.filter || '').trim().toUpperCase();
      // Classify standard photometric bands (V, B, R, I, g, r, i, Visual) as 'V' and unfiltered/Clear/Color CCD as 'C'
      const isBand =
        fUp === 'V' ||
        fUp === 'VIS' ||
        fUp === 'VISUAL' ||
        fUp === 'B' ||
        fUp === 'R' ||
        fUp === 'I' ||
        fUp === 'G' ||
        fUp === 'TG' ||
        fUp === 'CV' ||
        fUp === 'VR';
      return {
        t: o.timestampMs,
        m: o.mag as number,
        type: (isBand ? 'V' : 'C') as 'V' | 'C',
        filter: o.filter || (isBand ? 'V' : 'C'),
      };
    });

    const recentObservations = [...observations].reverse().slice(0, 120);

    return {
      snId,
      hasSubPage: true,
      subPageUrl,
      fetchedAt: Date.now(),
      title,
      summaryText,
      thumbnailUrl,
      summary: {
        totalObservations: observations.length,
        photometryCount: photoObs.length,
        peakMag,
        peakDate,
        latestMag: latestPhoto?.mag ?? null,
        latestDate: latestPhoto?.date ?? null,
        latestFilter: latestPhoto?.filter || null,
        firstObsDate,
        lastObsDate,
      },
      lightcurve,
      recentObservations,
      references,
      spectraLinks,
    };
  }

  app.get('/api/supernovae/detail', async (req, res) => {
    const rawSnId = typeof req.query.snId === 'string' ? req.query.snId.trim() : '';
    const rawSubPage = typeof req.query.subPage === 'string' ? req.query.subPage.trim() : '';
    const forceRefresh = req.query.refresh === '1';

    if (!SN_ID_RE.test(rawSnId)) {
      res.status(400).json({ error: '유효하지 않은 초신성 식별자입니다.' });
      return;
    }

    const year = rawSnId.slice(0, 4);
    const subPageRel = SN_SUBPAGE_RE.test(rawSubPage)
      ? rawSubPage
      : `sn${year}/sn${rawSnId.toLowerCase()}.html`;

    const cacheKey = `${rawSnId.toLowerCase()}|${subPageRel}`;
    const now = Date.now();
    const cached = SUPERNOVA_DETAIL_CACHE.get(cacheKey);
    if (cached) {
      const fresh = now - cached.at < SUPERNOVA_DETAIL_TTL_MS;
      const inCooldown = forceRefresh && now - cached.lastFetchAt < SUPERNOVA_DETAIL_COOLDOWN_MS;
      if ((!forceRefresh && fresh) || inCooldown) {
        res.setHeader('Cache-Control', 'public, max-age=600');
        res.json(cached.payload);
        return;
      }
    }

    const candidateUrls = [
      `https://www.rochesterastronomy.org/${subPageRel}`,
      `https://www.physics.purdue.edu/brightsupernovae/${subPageRel}`,
    ];

    let html: string | null = null;
    let got404 = false;

    for (const url of candidateUrls) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const resp = await fetch(url, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'NoxChart/1.0 (Astronomy Sky Atlas)',
            Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          },
        });
        clearTimeout(timeout);
        if (resp.status === 404) {
          got404 = true;
          continue;
        }
        if (!resp.ok) continue;
        const buf = await resp.arrayBuffer();
        html = new TextDecoder('latin1').decode(buf);
        if (html.length > 300) break;
      } catch {
        clearTimeout(timeout);
      }
    }

    let payload: SupernovaDetailPayloadServer;
    if (html) {
      payload = parseRochesterSupernovaDetailHtml(rawSnId, subPageRel, html);
    } else if (got404) {
      payload = {
        snId: rawSnId,
        hasSubPage: false,
        fetchedAt: now,
        summary: {
          totalObservations: 0,
          photometryCount: 0,
          peakMag: null,
          peakDate: null,
          latestMag: null,
          latestDate: null,
          latestFilter: null,
          firstObsDate: null,
          lastObsDate: null,
        },
        lightcurve: [],
        recentObservations: [],
        references: [],
        spectraLinks: [],
      };
    } else {
      if (cached) {
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.json(cached.payload);
        return;
      }
      res.status(502).json({ error: 'Rochester Astronomy 초신성 상세 페이지를 불러오지 못했습니다.' });
      return;
    }

    if (SUPERNOVA_DETAIL_CACHE.size >= 120) {
      const oldestKey = SUPERNOVA_DETAIL_CACHE.keys().next().value;
      if (oldestKey) SUPERNOVA_DETAIL_CACHE.delete(oldestKey);
    }
    SUPERNOVA_DETAIL_CACHE.set(cacheKey, {
      at: now,
      lastFetchAt: now,
      payload,
    });

    res.setHeader('Cache-Control', 'public, max-age=600');
    res.json(payload);
  });

  // Real-time UI Translation Proxy (Korean -> Selected Language via MyMemory with strict allowlist & LRU cache)
  const ALLOWED_TRANSLATE_LANGS = new Set(['en', 'ja', 'zh-CN', 'zh-TW', 'es', 'fr', 'de']);
  const TRANSLATION_CACHE = new Map<string, string>();
  const TRANSLATION_CACHE_MAX = 5000;
  const SERVER_HANGUL_RE = /[가-힣]/;

  async function translateSingleKoText(text: string, targetLang: string): Promise<string> {
    const cacheKey = `${targetLang}|${text}`;
    const hit = TRANSLATION_CACHE.get(cacheKey);
    if (hit !== undefined) return hit;

    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text
    )}&langpair=${encodeURIComponent(`ko|${targetLang}`)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'NoxChart/1.0 (Astronomy Sky Atlas)',
          Accept: 'application/json',
        },
      });
      clearTimeout(timer);
      if (!resp.ok) return text;
      const json = (await resp.json()) as {
        responseStatus?: number;
        responseData?: { translatedText?: string };
      };
      const rawTranslated =
        json?.responseStatus === 200 && typeof json.responseData?.translatedText === 'string'
          ? decodeHtmlEntitiesPlain(json.responseData.translatedText).slice(0, 320)
          : '';
      if (!rawTranslated || /MYMEMORY WARNING/i.test(rawTranslated)) {
        return text;
      }
      // Only cache clean translations that actually translated out of Hangul
      if (rawTranslated !== text && !SERVER_HANGUL_RE.test(rawTranslated)) {
        if (TRANSLATION_CACHE.size >= TRANSLATION_CACHE_MAX) {
          const oldestKey = TRANSLATION_CACHE.keys().next().value;
          if (oldestKey) TRANSLATION_CACHE.delete(oldestKey);
        }
        TRANSLATION_CACHE.set(cacheKey, rawTranslated);
      }
      return rawTranslated;
    } catch {
      clearTimeout(timer);
      return text;
    }
  }

  app.post('/api/translate', express.json({ limit: '64kb' }), async (req, res) => {
    const body = req.body as { targetLang?: unknown; texts?: unknown } | null;
    const targetLang = typeof body?.targetLang === 'string' ? body.targetLang.trim() : '';
    if (!ALLOWED_TRANSLATE_LANGS.has(targetLang)) {
      res.status(400).json({ error: '지원하지 않는 번역 언어입니다.' });
      return;
    }
    if (!Array.isArray(body?.texts)) {
      res.status(400).json({ error: '번역할 텍스트 배열이 필요합니다.' });
      return;
    }

    const uniqueTexts: string[] = [];
    const seen = new Set<string>();
    for (const item of body.texts) {
      if (typeof item !== 'string') continue;
      const clean = item.trim().slice(0, 240);
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      uniqueTexts.push(clean);
      if (uniqueTexts.length >= 45) break;
    }

    const translations: Record<string, string> = {};
    const toFetch: string[] = [];
    for (const t of uniqueTexts) {
      const hit = TRANSLATION_CACHE.get(`${targetLang}|${t}`);
      if (hit !== undefined) {
        translations[t] = hit;
      } else {
        toFetch.push(t);
      }
    }

    // Bounded concurrency of 6 parallel upstream requests
    let cursor = 0;
    const workerCount = Math.min(6, toFetch.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < toFetch.length) {
          const idx = cursor++;
          const src = toFetch[idx];
          translations[src] = await translateSingleKoText(src, targetLang);
        }
      })
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({ targetLang, translations });
  });

  // ── Real-Time Space Weather & Solar Activity (NASA SDO / NOAA SWPC) ──────────
  type SpaceWeatherSummaryCache = {
    fetchedAt: number;
    payload: {
      fetchedAt: string;
      regionsDate: string | null;
      regions: Array<{
        region: number;
        location: string;
        latitude: number | null;
        longitude: number | null;
        area: number | null;
        spotCount: number | null;
        magClass: string | null;
        spotClass: string | null;
        cFlareProb: number | null;
        mFlareProb: number | null;
        xFlareProb: number | null;
        protonProb: number | null;
      }>;
      solarWindSpeedKms: number | null;
      solarWindSpeedTime: string | null;
      bzNt: number | null;
      btNt: number | null;
      magFieldTime: string | null;
      kpIndex: number | null;
      kpTime: string | null;
      kpSeries: Array<{ time: string; kp: number }>;
      kpForecastSeries: Array<{ time: string; kp: number; observed: string }>;
      kpForecastMax: number | null;
      hpiNorthGw: number | null;
      hpiSouthGw: number | null;
      hpiForecastTime: string | null;
    };
  };
  let spaceWeatherCache: SpaceWeatherSummaryCache | null = null;
  const SPACE_WEATHER_TTL_MS = 5 * 60 * 1000;

  async function fetchNoaaJson(url: string, timeoutMs = 8000): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'NoxChart/1.0 (+spaceweather)' },
      });
      if (!resp.ok) return null;
      return await resp.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchNoaaText(url: string, timeoutMs = 8000): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'NoxChart/1.0 (+spaceweather)' },
      });
      if (!resp.ok) return null;
      return await resp.text();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function parseHelioLocation(loc: string | undefined): { lat: number | null; lon: number | null } {
    if (!loc || typeof loc !== 'string') return { lat: null, lon: null };
    const m = /^([NS])(\d{1,2})([EW])(\d{1,3})$/i.exec(loc.trim());
    if (!m) return { lat: null, lon: null };
    const lat = (m[1].toUpperCase() === 'S' ? -1 : 1) * Number(m[2]);
    // Solar convention: West limb is +X (right on North-up SDO disk), East limb is -X (left)
    const lon = (m[3].toUpperCase() === 'W' ? 1 : -1) * Number(m[4]);
    return { lat, lon };
  }

  app.get('/api/spaceweather/summary', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    if (
      !forceRefresh &&
      spaceWeatherCache &&
      Date.now() - spaceWeatherCache.fetchedAt < SPACE_WEATHER_TTL_MS
    ) {
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json(spaceWeatherCache.payload);
      return;
    }

    const [regionsRaw, windSpeedRaw, magFieldRaw, kpRaw, kpForecastRaw, hpiText] = await Promise.all([
      fetchNoaaJson('https://services.swpc.noaa.gov/json/solar_regions.json'),
      fetchNoaaJson('https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json'),
      fetchNoaaJson('https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json'),
      fetchNoaaJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json'),
      fetchNoaaJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json'),
      fetchNoaaText('https://services.swpc.noaa.gov/text/aurora-nowcast-hemi-power.txt'),
    ]);

    // 1. Parse latest date's active solar regions
    let regionsDate: string | null = null;
    const regions: SpaceWeatherSummaryCache['payload']['regions'] = [];
    if (Array.isArray(regionsRaw) && regionsRaw.length > 0) {
      let latestDate = '';
      for (const row of regionsRaw) {
        if (row && typeof row === 'object' && typeof (row as Record<string, unknown>).observed_date === 'string') {
          const d = (row as Record<string, string>).observed_date;
          if (d > latestDate) latestDate = d;
        }
      }
      regionsDate = latestDate || null;
      const seenRegion = new Set<number>();
      for (const row of regionsRaw) {
        if (!row || typeof row !== 'object') continue;
        const rec = row as Record<string, unknown>;
        if (latestDate && rec.observed_date !== latestDate) continue;
        const regNum = Number(rec.region);
        if (!Number.isFinite(regNum) || regNum <= 0 || seenRegion.has(regNum)) continue;
        seenRegion.add(regNum);
        const locStr = typeof rec.location === 'string' ? rec.location.trim() : '';
        const parsedLoc = parseHelioLocation(locStr);
        const latNum = Number.isFinite(Number(rec.latitude)) ? Number(rec.latitude) : parsedLoc.lat;
        // Note: NOAA solar_regions.json uses longitude as West-positive (or E/W in location string); prefer parsedLoc for disk placement
        const lonNum =
          parsedLoc.lon !== null
            ? parsedLoc.lon
            : Number.isFinite(Number(rec.longitude))
            ? Number(rec.longitude)
            : null;
        const numOrNull = (v: unknown) => {
          if (v === null || v === undefined || v === '') return null;
          const n = Number(v);
          return Number.isFinite(n) ? n : null;
        };
        regions.push({
          region: regNum,
          location: locStr || '—',
          latitude: latNum,
          longitude: lonNum,
          area: numOrNull(rec.area),
          spotCount: numOrNull(rec.number_spots),
          magClass: typeof rec.mag_class === 'string' && rec.mag_class.trim() ? rec.mag_class.trim() : null,
          spotClass: typeof rec.spot_class === 'string' && rec.spot_class.trim() ? rec.spot_class.trim() : null,
          cFlareProb: numOrNull(rec.c_flare_probability),
          mFlareProb: numOrNull(rec.m_flare_probability),
          xFlareProb: numOrNull(rec.x_flare_probability),
          protonProb: numOrNull(rec.proton_probability),
        });
      }
      regions.sort((a, b) => (b.area ?? 0) - (a.area ?? 0));
    }

    // 2. Solar wind speed (supports both 2026 array-of-objects [{proton_speed, time_tag}] & legacy {WindSpeed, TimeStamp})
    let solarWindSpeedKms: number | null = null;
    let solarWindSpeedTime: string | null = null;
    const windObj = Array.isArray(windSpeedRaw)
      ? (windSpeedRaw[windSpeedRaw.length - 1] as Record<string, unknown> | undefined)
      : windSpeedRaw && typeof windSpeedRaw === 'object'
      ? (windSpeedRaw as Record<string, unknown>)
      : undefined;
    if (windObj && typeof windObj === 'object') {
      const val = Number(windObj.proton_speed ?? windObj.WindSpeed ?? windObj.speed);
      if (Number.isFinite(val)) solarWindSpeedKms = val;
      const ts = windObj.time_tag ?? windObj.TimeStamp;
      if (typeof ts === 'string') solarWindSpeedTime = ts;
    }

    // 3. Solar wind magnetic field (Bt, Bz) (supports [{bt, bz_gsm, time_tag}] & legacy {Bt, Bz, TimeStamp})
    let bzNt: number | null = null;
    let btNt: number | null = null;
    let magFieldTime: string | null = null;
    const magObj = Array.isArray(magFieldRaw)
      ? (magFieldRaw[magFieldRaw.length - 1] as Record<string, unknown> | undefined)
      : magFieldRaw && typeof magFieldRaw === 'object'
      ? (magFieldRaw as Record<string, unknown>)
      : undefined;
    if (magObj && typeof magObj === 'object') {
      const bz = Number(magObj.bz_gsm ?? magObj.Bz ?? magObj.bz);
      const bt = Number(magObj.bt ?? magObj.Bt);
      if (Number.isFinite(bz)) bzNt = bz;
      if (Number.isFinite(bt)) btNt = bt;
      const ts = magObj.time_tag ?? magObj.TimeStamp;
      if (typeof ts === 'string') magFieldTime = ts;
    }

    // 4. Planetary K-index (last 8 intervals = 24h; supports both [{time_tag, Kp}] & legacy 2D array)
    let kpIndex: number | null = null;
    let kpTime: string | null = null;
    const kpSeries: Array<{ time: string; kp: number }> = [];
    if (Array.isArray(kpRaw) && kpRaw.length > 0) {
      const isLegacyTable = Array.isArray(kpRaw[0]);
      const rows = isLegacyTable ? kpRaw.slice(1) : kpRaw;
      for (const row of rows.slice(-8)) {
        if (Array.isArray(row) && row.length >= 2) {
          const t = String(row[0] ?? '');
          const kp = Number(row[1]);
          if (Number.isFinite(kp)) kpSeries.push({ time: t, kp });
        } else if (row && typeof row === 'object') {
          const rec = row as Record<string, unknown>;
          const t = String(rec.time_tag ?? '');
          const kp = Number(rec.Kp ?? rec.kp);
          if (Number.isFinite(kp)) kpSeries.push({ time: t, kp });
        }
      }
      if (kpSeries.length > 0) {
        const last = kpSeries[kpSeries.length - 1];
        kpIndex = last.kp;
        kpTime = last.time;
      }
    }

    // 5. 3-day Kp Forecast (upcoming 8 intervals = 24h + 3-day peak)
    const kpForecastSeries: Array<{ time: string; kp: number; observed: string }> = [];
    let kpForecastMax: number | null = null;
    if (Array.isArray(kpForecastRaw) && kpForecastRaw.length > 0) {
      const isLegacy = Array.isArray(kpForecastRaw[0]);
      const rows = isLegacy ? kpForecastRaw.slice(1) : kpForecastRaw;
      const upcoming: Array<{ time: string; kp: number; observed: string }> = [];
      for (const row of rows) {
        let t = '';
        let kp = NaN;
        let obs = '';
        if (Array.isArray(row) && row.length >= 3) {
          t = String(row[0] ?? '');
          kp = Number(row[1]);
          obs = String(row[2] ?? '');
        } else if (row && typeof row === 'object') {
          const rec = row as Record<string, unknown>;
          t = String(rec.time_tag ?? '');
          kp = Number(rec.kp ?? rec.Kp);
          obs = String(rec.observed ?? '');
        }
        if (Number.isFinite(kp) && obs !== 'observed') {
          upcoming.push({ time: t, kp, observed: obs });
        }
      }
      for (const item of upcoming) {
        if (kpForecastMax === null || item.kp > kpForecastMax) {
          kpForecastMax = item.kp;
        }
      }
      kpForecastSeries.push(...upcoming.slice(0, 8));
    }

    // 6. Aurora Hemispheric Power Index (HPI, GW) from NOAA OVATION text feed
    let hpiNorthGw: number | null = null;
    let hpiSouthGw: number | null = null;
    let hpiForecastTime: string | null = null;
    if (typeof hpiText === 'string' && hpiText.trim()) {
      const lines = hpiText.split(/\r?\n/);
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim();
        if (!line || line.startsWith('#')) continue;
        const parts = line.split(/\s+/);
        if (parts.length >= 4) {
          const nGw = Number(parts[2]);
          const sGw = Number(parts[3]);
          if (Number.isFinite(nGw) && Number.isFinite(sGw)) {
            hpiForecastTime = parts[1].replace('_', ' ');
            hpiNorthGw = nGw;
            hpiSouthGw = sGw;
            break;
          }
        }
      }
    }

    const payload: SpaceWeatherSummaryCache['payload'] = {
      fetchedAt: new Date().toISOString(),
      regionsDate,
      regions,
      solarWindSpeedKms,
      solarWindSpeedTime,
      bzNt,
      btNt,
      magFieldTime,
      kpIndex,
      kpTime,
      kpSeries,
      kpForecastSeries,
      kpForecastMax,
      hpiNorthGw,
      hpiSouthGw,
      hpiForecastTime,
    };

    spaceWeatherCache = { fetchedAt: Date.now(), payload };
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json(payload);
  });

  const ALLOWED_SPACEWEATHER_IMAGES: Record<string, string> = {
    hmiic_512: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_HMIIC.jpg',
    hmiic_1024: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_HMIIC.jpg',
    hmii_512: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_HMII.jpg',
    hmii_1024: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_HMII.jpg',
    aia304_512: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0304.jpg',
    aia304_1024: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_0304.jpg',
    aurora_north: 'https://services.swpc.noaa.gov/images/animations/ovation/north/latest.jpg',
    aurora_south: 'https://services.swpc.noaa.gov/images/animations/ovation/south/latest.jpg',
  };

  app.get('/api/spaceweather/image', async (req, res) => {
    const key = typeof req.query.key === 'string' ? req.query.key.trim() : '';
    const upstreamUrl = ALLOWED_SPACEWEATHER_IMAGES[key];
    if (!upstreamUrl) {
      res.status(400).json({ error: '지원하지 않는 태양·오로라 이미지 키입니다.' });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const bucket = Math.floor(Date.now() / 900000);
      const resp = await fetch(`${upstreamUrl}?t=${bucket}`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'NoxChart/1.0 (+spaceweather-img)' },
      });
      if (!resp.ok) {
        res.status(502).json({ error: '원천 이미지 서버 응답 오류' });
        return;
      }
      const contentType = resp.headers.get('content-type') || 'image/jpeg';
      const arrBuf = await resp.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.send(Buffer.from(arrBuf));
    } catch {
      res.status(504).json({ error: '이미지 불러오기 시간 초과' });
    } finally {
      clearTimeout(timer);
    }
  });

  // ============================================================================
  // DWARF Smart Telescope Control Routes (DWARF mini / DWARF 3 / DWARF II)
  // ============================================================================
  const dwarfJson = express.json({ limit: '32kb' });
  const handleDwarfRouteError = (res: express.Response, err: unknown) => {
    if (err instanceof DwarfValidationError) {
      res.status(err.statusCode).json({ error: err.message, status: dwarfScopeManager.getSnapshot() });
      return;
    }
    if (err instanceof DwarfCommandError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code ?? null,
        status: dwarfScopeManager.getSnapshot(),
      });
      return;
    }
    res.status(500).json({
      error: '망원경 제어 요청 처리 중 오류가 발생했습니다.',
      status: dwarfScopeManager.getSnapshot(),
    });
  };

  app.get('/api/dwarf/status', (_req, res) => {
    res.json({ ok: true, status: dwarfScopeManager.getSnapshot() });
  });

  app.get('/api/dwarf/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendSnapshot = (snap: ReturnType<typeof dwarfScopeManager.getSnapshot>) => {
      try {
        res.write(`event: status\ndata: ${JSON.stringify(snap)}\n\n`);
      } catch {
        // ignore closed response
      }
    };

    sendSnapshot(dwarfScopeManager.getSnapshot());
    const onStatus = (snap: ReturnType<typeof dwarfScopeManager.getSnapshot>) => {
      sendSnapshot(snap);
    };
    dwarfScopeManager.on('status', onStatus);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        // ignore
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      dwarfScopeManager.off('status', onStatus);
    });
  });

  app.post('/api/dwarf/connect', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        host?: unknown;
        modelOverride?: unknown;
        simulate?: unknown;
        lat?: unknown;
        lon?: unknown;
        fallbackRaHours?: unknown;
        fallbackDecDeg?: unknown;
        teleParams?: unknown;
        wideParams?: unknown;
      };
      const validModels: DwarfModelKey[] = ['dwarfmini', 'dwarf3', 'dwarf2'];
      const modelOverride =
        typeof body.modelOverride === 'string' && validModels.includes(body.modelOverride as DwarfModelKey)
          ? (body.modelOverride as DwarfModelKey)
          : undefined;
      const parseTeleParams = (raw: unknown) => {
        if (!raw || typeof raw !== 'object') return undefined;
        const obj = raw as Record<string, unknown>;
        return {
          exposure: typeof obj.exposure === 'string' ? obj.exposure : undefined,
          expMode:
            obj.expMode === 'auto'
              ? ('auto' as const)
              : obj.expMode === 'manual'
              ? ('manual' as const)
              : undefined,
          gain: typeof obj.gain === 'number' && Number.isFinite(obj.gain) ? obj.gain : undefined,
          filterKey: typeof obj.filterKey === 'string' ? obj.filterKey : undefined,
          stackCount:
            typeof obj.stackCount === 'number' && Number.isFinite(obj.stackCount)
              ? obj.stackCount
              : undefined,
          binning:
            obj.binning === '2x2'
              ? ('2x2' as const)
              : obj.binning === '1x1'
              ? ('1x1' as const)
              : undefined,
          stackFormat:
            obj.stackFormat === 'tiff'
              ? ('tiff' as const)
              : obj.stackFormat === 'fits'
              ? ('fits' as const)
              : undefined,
        };
      };
      const parseWideParams = (raw: unknown) => {
        if (!raw || typeof raw !== 'object') return undefined;
        const obj = raw as Record<string, unknown>;
        return {
          exposure: typeof obj.exposure === 'string' ? obj.exposure : undefined,
          expMode:
            obj.expMode === 'auto'
              ? ('auto' as const)
              : obj.expMode === 'manual'
              ? ('manual' as const)
              : undefined,
          gain: typeof obj.gain === 'number' && Number.isFinite(obj.gain) ? obj.gain : undefined,
          stackCount:
            typeof obj.stackCount === 'number' && Number.isFinite(obj.stackCount)
              ? obj.stackCount
              : undefined,
        };
      };
      const status = await dwarfScopeManager.connect(
        String(body.host ?? ''),
        modelOverride,
        {
          simulate: Boolean(body.simulate),
          lat: typeof body.lat === 'number' && Number.isFinite(body.lat) ? body.lat : undefined,
          lon: typeof body.lon === 'number' && Number.isFinite(body.lon) ? body.lon : undefined,
          fallbackRaHours:
            typeof body.fallbackRaHours === 'number' && Number.isFinite(body.fallbackRaHours)
              ? body.fallbackRaHours
              : undefined,
          fallbackDecDeg:
            typeof body.fallbackDecDeg === 'number' && Number.isFinite(body.fallbackDecDeg)
              ? body.fallbackDecDeg
              : undefined,
          teleParams: parseTeleParams(body.teleParams),
          wideParams: parseWideParams(body.wideParams),
        }
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/disconnect', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.disconnect(true, false);
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/reconnect', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        host?: unknown;
        modelOverride?: unknown;
        simulate?: unknown;
        lat?: unknown;
        lon?: unknown;
        fallbackRaHours?: unknown;
        fallbackDecDeg?: unknown;
        teleParams?: unknown;
        wideParams?: unknown;
      };
      const validModels: DwarfModelKey[] = ['dwarfmini', 'dwarf3', 'dwarf2'];
      const modelOverride =
        typeof body.modelOverride === 'string' && validModels.includes(body.modelOverride as DwarfModelKey)
          ? (body.modelOverride as DwarfModelKey)
          : undefined;
      const parseTeleParams = (raw: unknown) => {
        if (!raw || typeof raw !== 'object') return undefined;
        const obj = raw as Record<string, unknown>;
        return {
          exposure: typeof obj.exposure === 'string' ? obj.exposure : undefined,
          expMode:
            obj.expMode === 'auto'
              ? ('auto' as const)
              : obj.expMode === 'manual'
              ? ('manual' as const)
              : undefined,
          gain: typeof obj.gain === 'number' && Number.isFinite(obj.gain) ? obj.gain : undefined,
          filterKey: typeof obj.filterKey === 'string' ? obj.filterKey : undefined,
          stackCount:
            typeof obj.stackCount === 'number' && Number.isFinite(obj.stackCount)
              ? obj.stackCount
              : undefined,
          binning:
            obj.binning === '2x2'
              ? ('2x2' as const)
              : obj.binning === '1x1'
              ? ('1x1' as const)
              : undefined,
          stackFormat:
            obj.stackFormat === 'tiff'
              ? ('tiff' as const)
              : obj.stackFormat === 'fits'
              ? ('fits' as const)
              : undefined,
        };
      };
      const parseWideParams = (raw: unknown) => {
        if (!raw || typeof raw !== 'object') return undefined;
        const obj = raw as Record<string, unknown>;
        return {
          exposure: typeof obj.exposure === 'string' ? obj.exposure : undefined,
          expMode:
            obj.expMode === 'auto'
              ? ('auto' as const)
              : obj.expMode === 'manual'
              ? ('manual' as const)
              : undefined,
          gain: typeof obj.gain === 'number' && Number.isFinite(obj.gain) ? obj.gain : undefined,
          stackCount:
            typeof obj.stackCount === 'number' && Number.isFinite(obj.stackCount)
              ? obj.stackCount
              : undefined,
        };
      };
      const status = await dwarfScopeManager.reconnect({
        host: typeof body.host === 'string' ? body.host : undefined,
        modelOverride,
        simulate: body.simulate !== undefined ? Boolean(body.simulate) : undefined,
        lat: typeof body.lat === 'number' && Number.isFinite(body.lat) ? body.lat : undefined,
        lon: typeof body.lon === 'number' && Number.isFinite(body.lon) ? body.lon : undefined,
        fallbackRaHours:
          typeof body.fallbackRaHours === 'number' && Number.isFinite(body.fallbackRaHours)
            ? body.fallbackRaHours
            : undefined,
        fallbackDecDeg:
          typeof body.fallbackDecDeg === 'number' && Number.isFinite(body.fallbackDecDeg)
            ? body.fallbackDecDeg
            : undefined,
        teleParams: parseTeleParams(body.teleParams),
        wideParams: parseWideParams(body.wideParams),
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/power/reboot', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { confirm?: unknown };
      if (body.confirm !== true) {
        throw new DwarfValidationError('망원경 재부팅 실행 확인(confirm: true)이 필요합니다.');
      }
      const status = await dwarfScopeManager.rebootDevice();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/power/shutdown', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { confirm?: unknown };
      if (body.confirm !== true) {
        throw new DwarfValidationError('망원경 전원 끄기 실행 확인(confirm: true)이 필요합니다.');
      }
      const status = await dwarfScopeManager.powerDownDevice();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/prepare', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { lat?: unknown; lon?: unknown; timezone?: unknown };
      const status = await dwarfScopeManager.prepare(
        Number(body.lat),
        Number(body.lon),
        typeof body.timezone === 'string' ? body.timezone : ''
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/calibrate/start', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.startCalibration();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/calibrate/stop', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopCalibration();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/eq/start', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { lat?: unknown; lon?: unknown };
      const status = await dwarfScopeManager.startEqSolving(
        body.lat !== undefined ? Number(body.lat) : undefined,
        body.lon !== undefined ? Number(body.lon) : undefined
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/eq/stop', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopEqSolving();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/device/rgb', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { on?: unknown };
      const status = await dwarfScopeManager.setRgbLight(Boolean(body.on));
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/device/power-ind', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { on?: unknown };
      const status = await dwarfScopeManager.setPowerIndicator(Boolean(body.on));
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/device/master-lock', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { lock?: unknown };
      const status = await dwarfScopeManager.setMasterLock(Boolean(body.lock));
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/autofocus', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { fast?: unknown };
      const status = await dwarfScopeManager.autofocus(Boolean(body.fast));
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/autofocus/stop', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopAutofocus();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/focus/step', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { direction?: unknown; steps?: unknown };
      const dir = body.direction === 'near' ? 'near' : body.direction === 'far' ? 'far' : null;
      if (!dir) {
        throw new DwarfValidationError('초점 방향은 near 또는 far 여야 합니다.');
      }
      const steps = body.steps !== undefined ? Number(body.steps) : 1;
      const status = await dwarfScopeManager.manualFocusStep(dir, steps);
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/focus/start', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { direction?: unknown; speed?: unknown };
      const dir = body.direction === 'near' ? 'near' : body.direction === 'far' ? 'far' : null;
      if (!dir) {
        throw new DwarfValidationError('초점 방향은 near 또는 far 여야 합니다.');
      }
      const speed = body.speed !== undefined ? Number(body.speed) : 1;
      const status = await dwarfScopeManager.startManualFocusStream(dir, speed);
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/focus/stop', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopManualFocusStream();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/focus/move-to', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { targetPosition?: unknown };
      const status = await dwarfScopeManager.moveFocusToPosition(Number(body.targetPosition));
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/sync', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        name?: unknown;
        raHours?: unknown;
        decDeg?: unknown;
        lat?: unknown;
        lon?: unknown;
      };
      const status = await dwarfScopeManager.syncToCoordinates({
        name: typeof body.name === 'string' ? body.name : '정렬 기준점',
        raHours: Number(body.raHours),
        decDeg: Number(body.decDeg),
        lat: body.lat !== undefined ? Number(body.lat) : undefined,
        lon: body.lon !== undefined ? Number(body.lon) : undefined,
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/sync-horizontal', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { azDeg?: unknown; altDeg?: unknown; lat?: unknown; lon?: unknown };
      const status = await dwarfScopeManager.syncToHorizontal({
        azDeg: Number(body.azDeg),
        altDeg: Number(body.altDeg),
        lat: body.lat !== undefined ? Number(body.lat) : undefined,
        lon: body.lon !== undefined ? Number(body.lon) : undefined,
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/handover', async (_req, res) => {
    try {
      abortDwarfStreamChannel('both');
      const status = await dwarfScopeManager.handoverSession();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/goto', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        name?: unknown;
        raHours?: unknown;
        decDeg?: unknown;
        solarSystemId?: unknown;
        lat?: unknown;
        lon?: unknown;
        gotoOnly?: unknown;
      };
      const status = await dwarfScopeManager.gotoTarget({
        name: typeof body.name === 'string' ? body.name : 'Target',
        raHours: Number(body.raHours),
        decDeg: Number(body.decDeg),
        solarSystemId: typeof body.solarSystemId === 'string' ? body.solarSystemId : undefined,
        lat: body.lat !== undefined ? Number(body.lat) : undefined,
        lon: body.lon !== undefined ? Number(body.lon) : undefined,
        gotoOnly: Boolean(body.gotoOnly),
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/goto/one-click', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        name?: unknown;
        raHours?: unknown;
        decDeg?: unknown;
        solarSystemId?: unknown;
        lat?: unknown;
        lon?: unknown;
        gotoOnly?: unknown;
      };
      const status = await dwarfScopeManager.oneClickGotoTarget({
        name: typeof body.name === 'string' ? body.name : 'Target',
        raHours: Number(body.raHours),
        decDeg: Number(body.decDeg),
        solarSystemId: typeof body.solarSystemId === 'string' ? body.solarSystemId : undefined,
        lat: body.lat !== undefined ? Number(body.lat) : undefined,
        lon: body.lon !== undefined ? Number(body.lon) : undefined,
        gotoOnly: Boolean(body.gotoOnly),
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/goto/stop', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopGoto();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/capture/params', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        channel?: unknown;
        exposure?: unknown;
        expMode?: unknown;
        gain?: unknown;
        filterKey?: unknown;
        stackCount?: unknown;
        binning?: unknown;
        stackFormat?: unknown;
        tele?: {
          exposure?: unknown;
          expMode?: unknown;
          gain?: unknown;
          filterKey?: unknown;
          stackCount?: unknown;
          binning?: unknown;
          stackFormat?: unknown;
        };
        wide?: {
          exposure?: unknown;
          expMode?: unknown;
          gain?: unknown;
          stackCount?: unknown;
        };
      };
      const rawChannel = typeof body.channel === 'string' ? body.channel.trim().toLowerCase() : 'tele';
      if (rawChannel !== 'tele' && rawChannel !== 'wide') {
        res.status(400).json({ error: '지원하지 않는 카메라 채널입니다 (tele | wide).' });
        return;
      }

      const parseExpMode = (raw: unknown): 'auto' | 'manual' | undefined => {
        if (raw === undefined || raw === null || raw === '') return undefined;
        if (raw === 'auto' || raw === 'manual') return raw;
        return undefined;
      };
      const parseBinning = (raw: unknown): '1x1' | '2x2' | undefined => {
        if (raw === '1x1' || raw === '2x2') return raw;
        return undefined;
      };
      const parseStackFormat = (raw: unknown): 'fits' | 'tiff' | undefined => {
        if (raw === 'fits' || raw === 'tiff') return raw;
        return undefined;
      };

      if (rawChannel === 'wide') {
        const status = await dwarfScopeManager.setWideCaptureParams({
          exposure: String(body.exposure ?? '').trim(),
          expMode: parseExpMode(body.expMode),
          gain: Number(body.gain),
          stackCount: body.stackCount !== undefined ? Number(body.stackCount) : undefined,
        });
        res.json({ ok: true, status });
        return;
      }

      const status = await dwarfScopeManager.setCaptureParams({
        exposure: String(body.exposure ?? '').trim(),
        expMode: parseExpMode(body.expMode),
        gain: Number(body.gain),
        filterKey: String(body.filterKey ?? '').trim(),
        stackCount: body.stackCount !== undefined ? Number(body.stackCount) : undefined,
        binning: parseBinning(body.binning),
        stackFormat: parseStackFormat(body.stackFormat),
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/mode', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        mode?: unknown;
        generalSubMode?: unknown;
        starTrailDurationMin?: unknown;
        timelapseIntervalSec?: unknown;
        timelapseCount?: unknown;
      };
      const allowedModes = new Set([
        'general',
        'deep_sky',
        'solar_system',
        'milky_way',
        'star_trails',
      ]);
      const mode = typeof body.mode === 'string' ? body.mode.trim() : '';
      if (!allowedModes.has(mode)) {
        res.status(400).json({ error: '지원하지 않는 촬영 모드입니다.' });
        return;
      }
      const allowedSubModes = new Set(['photo', 'burst', 'video', 'timelapse']);
      let generalSubMode: 'photo' | 'burst' | 'video' | 'timelapse' | undefined;
      if (body.generalSubMode !== undefined) {
        const sub = typeof body.generalSubMode === 'string' ? body.generalSubMode.trim() : '';
        if (!allowedSubModes.has(sub)) {
          res.status(400).json({ error: '지원하지 않는 일반 촬영 서브 모드입니다.' });
          return;
        }
        generalSubMode = sub as 'photo' | 'burst' | 'video' | 'timelapse';
      }
      const status = await dwarfScopeManager.setShootingMode({
        mode: mode as 'general' | 'deep_sky' | 'solar_system' | 'milky_way' | 'star_trails',
        generalSubMode,
        starTrailDurationMin:
          body.starTrailDurationMin !== undefined ? Number(body.starTrailDurationMin) : undefined,
        timelapseIntervalSec:
          body.timelapseIntervalSec !== undefined ? Number(body.timelapseIntervalSec) : undefined,
        timelapseCount:
          body.timelapseCount !== undefined ? Number(body.timelapseCount) : undefined,
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/shoot', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { action?: unknown; channel?: unknown };
      const allowedActions = new Set([
        'photo',
        'burst_start',
        'burst_stop',
        'record_start',
        'record_stop',
        'timelapse_start',
        'timelapse_stop',
      ]);
      const action = typeof body.action === 'string' ? body.action.trim() : '';
      if (!allowedActions.has(action)) {
        res.status(400).json({ error: '지원하지 않는 촬영 동작입니다.' });
        return;
      }
      const channel = body.channel === 'wide' ? 'wide' : 'tele';
      const snapBefore = dwarfScopeManager.getSnapshot();
      // For a single photo, note what the album held just before, so the new file can be
      // found afterwards (by id, so a telescope clock that is off does not matter).
      const albumBefore =
        action === 'photo' && !snapBefore.isSimulated
          ? dwarfScopeManager
              .fetchAlbumPhotos({ quiet: true })
              .then((items) => new Set(items.map((it) => it.id)))
              .catch(() => null)
          : null;
      const status = await dwarfScopeManager.triggerGeneralShoot({
        action: action as
          | 'photo'
          | 'burst_start'
          | 'burst_stop'
          | 'record_start'
          | 'record_stop'
          | 'timelapse_start'
          | 'timelapse_stop',
        channel,
      });
      res.json({ ok: true, status });
      if (albumBefore) {
        void confirmAndSavePhoto(albumBefore, channel === 'wide' ? '광각' : '망원');
      }
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/capture/start', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { filterKey?: unknown };
      const status = await dwarfScopeManager.startCapture(
        typeof body.filterKey === 'string' ? body.filterKey : undefined
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/capture/continue', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.continueCapture();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/capture/stop', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopCapture();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.get('/api/dwarf/dark/list', async (req, res) => {
    try {
      const wide = req.query.wide === '1' || req.query.wide === 'true';
      const darks = await dwarfScopeManager.fetchDarkFrames(wide);
      res.json({ ok: true, darks, status: dwarfScopeManager.getSnapshot() });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/dark/start', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        exposure?: unknown;
        gain?: unknown;
        frames?: unknown;
        wide?: unknown;
      };
      const status = await dwarfScopeManager.startDarkCapture({
        exposure: String(body.exposure ?? ''),
        gain: Number(body.gain),
        frames: Number(body.frames),
        wide: Boolean(body.wide),
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/dark/stop', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { wide?: unknown };
      const status = await dwarfScopeManager.stopDarkCapture(Boolean(body.wide));
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/motor/position', async (_req, res) => {
    try {
      const positions = await dwarfScopeManager.queryMotorPositions(true);
      res.json({ ok: true, positions, status: dwarfScopeManager.getSnapshot() });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/motor/reset', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.motorReset();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/motor/zenith', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.motorPointZenith();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/motor/close', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.motorCloseBarrel();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/motor/move', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { motorId?: unknown; positionDeg?: unknown };
      const motorId = Number(body.motorId);
      if (motorId !== 1 && motorId !== 2) {
        throw new DwarfValidationError('모터 축 ID는 1(회전) 또는 2(고도)여야 합니다.');
      }
      const status = await dwarfScopeManager.motorMoveTo(motorId, Number(body.positionDeg));
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/motor/joystick', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        angleDeg?: unknown;
        length?: unknown;
        durationMs?: unknown;
      };
      const status = await dwarfScopeManager.motorJoystick(
        Number(body.angleDeg),
        Number(body.length ?? 0.6),
        body.durationMs !== undefined ? Number(body.durationMs) : 450
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/motor/joystick/start', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { angleDeg?: unknown; length?: unknown };
      const status = await dwarfScopeManager.startJoystickStream(
        Number(body.angleDeg),
        Number(body.length ?? 0.6)
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/motor/joystick/stop', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopJoystickStream();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/motor/stop', async (_req, res) => {
    try {
      const status = await dwarfScopeManager.motorStopAll();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/motor/center-offset', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        channel?: unknown;
        normX?: unknown;
        normY?: unknown;
      };
      const channel = body.channel === 'tele' ? 'tele' : 'wide';
      const status = await dwarfScopeManager.centerByViewOffset({
        channel,
        normX: Number(body.normX),
        normY: Number(body.normY),
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  // DWARF Photo Save Location & Photo Download APIs
  const getConfiguredPhotoSaveDir = (): string => {
    const saved = readJsonDiskFile<{ photoSaveDir?: unknown }>(DWARF_SETTINGS_DISK_PATH);
    if (saved && typeof saved.photoSaveDir === 'string' && saved.photoSaveDir.trim()) {
      return path.resolve(saved.photoSaveDir.trim());
    }
    return DEFAULT_DWARF_PHOTOS_DIR;
  };

  // Generic equipment (ASCOM Alpaca / ASCOM COM / INDI) — saves FITS under <photo folder>/Equipment
  const equipment = registerEquipmentRoutes(app, { getSaveDir: getConfiguredPhotoSaveDir });
  // 'exit' handlers cannot await: only kill the ASCOM PowerShell processes there. The
  // clean disconnect (mount stopped, Connected=false) runs from shutdown() below.
  process.once('exit', () => {
    equipment.killBridges();
  });

  const listSavedPhotosInDir = (dirPath: string) => {
    try {
      if (!fs.existsSync(dirPath)) return [];
      return fs
        .readdirSync(dirPath)
        .filter((name) => /\.(png|jpe?g|webp|fits?|tiff?)$/i.test(name) && !name.startsWith('.'))
        .map((name) => {
          const full = path.join(dirPath, name);
          const stat = fs.statSync(full);
          return {
            fileName: name,
            sizeBytes: stat.size,
            savedAt: Math.round(stat.mtimeMs),
          };
        })
        .sort((a, b) => b.savedAt - a.savedAt)
        .slice(0, 25);
    } catch {
      return [];
    }
  };

  const crc32Table = (() => {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();

  const pngChunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcInput = Buffer.concat([typeBuf, data]);
    let crc = 0xffffffff;
    for (let i = 0; i < crcInput.length; i++) {
      crc = crc32Table[(crc ^ crcInput[i]) & 0xff] ^ (crc >>> 8);
    }
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };

  const createSimulatedAstroPng = (opts?: {
    targetName?: string | null;
    stackedCount?: number;
    channel?: 'tele' | 'wide';
    isSlewing?: boolean;
    focusPosition?: number | null;
  }): Buffer => {
    const width = 480;
    const height = 270;
    const stride = width * 3 + 1;
    const raw = Buffer.alloc(stride * height);
    const stacked = Math.max(0, opts?.stackedCount ?? 0);
    const channel = opts?.channel === 'wide' ? 'wide' : 'tele';
    const seedStr = String(opts?.targetName || 'M42');
    let seed = 0;
    for (let i = 0; i < seedStr.length; i++) {
      seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
    }
    const focusPos = typeof opts?.focusPosition === 'number' && Number.isFinite(opts.focusPosition)
      ? opts.focusPosition
      : 625;
    const defocusAmt = Math.min(1, Math.abs(focusPos - 625) / 60);
    const starSigma = 0.85 + defocusAmt * 5.2;
    const stackGain = Math.min(1.85, 0.72 + Math.sqrt(Math.max(1, stacked)) * 0.19) * (1 - defocusAmt * 0.35);
    const noiseAmp = Math.max(2, Math.round(14 / Math.sqrt(Math.max(1, stacked + 1))));
    const scaleX = (channel === 'wide' ? 28 : 68) * (1 + defocusAmt * 0.32);
    const scaleY = (channel === 'wide' ? 20 : 46) * (1 + defocusAmt * 0.32);
    const hueShift = seed % 3;
    const tickSeed = Math.floor(Date.now() / 700) >>> 0;

    // Pre-generate deterministic bright guide stars so manual focus sharpening/blurring is clearly visible
    const brightStars: Array<{ x: number; y: number; br: number; tint: number }> = [];
    const starCount = channel === 'wide' ? 32 : 18;
    let sRng = (seed ^ 0x9e3779b9) >>> 0;
    const nextRng = () => {
      sRng = (Math.imul(sRng, 1664525) + 1013904223) >>> 0;
      return sRng / 0xffffffff;
    };
    const slewShiftX = opts?.isSlewing ? (tickSeed % 9) * 3 : 0;
    for (let i = 0; i < starCount; i++) {
      brightStars.push({
        x: (24 + nextRng() * (width - 48) + slewShiftX) % width,
        y: 20 + nextRng() * (height - 40),
        br: 0.65 + nextRng() * 0.85,
        tint: i % 4,
      });
    }
    const invTwoSigma2 = 1 / (2 * starSigma * starSigma);
    const starCutR2 = (starSigma * 3.2) * (starSigma * 3.2);
    const peakScale = 1 / (1 + defocusAmt * 1.65);

    for (let y = 0; y < height; y++) {
      const rowOff = y * stride;
      raw[rowOff] = 0;
      for (let x = 0; x < width; x++) {
        const dx = (x - width * 0.5) / scaleX;
        const dy = (y - height * 0.5) / scaleY;
        const r2 = dx * dx + dy * dy;
        const swirl = 1 + 0.22 * Math.sin(dx * 2.1 + dy * 1.4 + (seed % 7));
        const nebula = Math.exp(-r2 * 1.25) * swirl * stackGain;
        const noise = (((x * 1103515245 + y * 12345 + tickSeed * 65537) >>> 16) % noiseAmp) - noiseAmp * 0.5;
        let r = 7 + noise + nebula * (hueShift === 0 ? 132 : hueShift === 1 ? 82 : 108);
        let g = 10 + noise + nebula * (hueShift === 0 ? 68 : hueShift === 1 ? 115 : 88);
        let b = 20 + noise + nebula * (hueShift === 0 ? 148 : hueShift === 1 ? 156 : 122);

        for (let si = 0; si < brightStars.length; si++) {
          const st = brightStars[si];
          const sdx = x - st.x;
          const sdy = y - st.y;
          const d2 = sdx * sdx + sdy * sdy;
          if (d2 <= starCutR2) {
            const val = 235 * st.br * peakScale * Math.exp(-d2 * invTwoSigma2);
            r += st.tint === 0 ? val : val * 0.92;
            g += st.tint === 1 ? val * 0.9 : val * 0.96;
            b += st.tint === 0 ? val * 0.82 : val;
          }
        }

        const starDensity = channel === 'wide' ? 211 : 419;
        const sx = opts?.isSlewing ? x + (tickSeed % 7) * 2 : x;
        const starHash = ((sx * 73856093) ^ (y * 19349663) ^ seed) >>> 0;
        if (defocusAmt < 0.28 && starHash % starDensity === 0) {
          const tint = starHash % 5;
          r = Math.max(r, tint === 0 ? 245 : 225);
          g = Math.max(g, tint === 1 ? 225 : 235);
          b = Math.max(b, tint === 0 ? 200 : 245);
        }
        const px = rowOff + 1 + x * 3;
        raw[px] = Math.min(255, Math.max(4, Math.round(r)));
        raw[px + 1] = Math.min(255, Math.max(5, Math.round(g)));
        raw[px + 2] = Math.min(255, Math.max(10, Math.round(b)));
      }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // RGB
    const idat = zlib.deflateSync(raw);
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk('IHDR', ihdr),
      pngChunk('IDAT', idat),
      pngChunk('IEND', Buffer.alloc(0)),
    ]);
  };

  const sanitizePhotoFileName = (rawName: string, fallbackExt = '.png'): string => {
    const base = path.basename(String(rawName || '').trim()).replace(/[^\w.\-가-힣]+/g, '_');
    const clean = base && base !== '.' && base !== '..' ? base : `dwarf_capture_${Date.now()}${fallbackExt}`;
    return /\.[a-zA-Z0-9]{2,5}$/.test(clean) ? clean : `${clean}${fallbackExt}`;
  };

  const writeBufferToDir = (targetDir: string, fileName: string, buf: Buffer): string => {
    fs.mkdirSync(targetDir, { recursive: true });
    const parsed = path.parse(fileName);
    let candidate = path.join(targetDir, fileName);
    let n = 1;
    while (fs.existsSync(candidate) && n < 500) {
      candidate = path.join(targetDir, `${parsed.name}_${n}${parsed.ext}`);
      n++;
    }
    const resolved = path.resolve(candidate);
    if (!resolved.startsWith(path.resolve(targetDir) + path.sep)) {
      throw new DwarfValidationError('허용되지 않은 파일 이름입니다.');
    }
    fs.writeFileSync(resolved, buf);
    return resolved;
  };

  app.get('/api/dwarf/storage-dir', (_req, res) => {
    const photoSaveDir = getConfiguredPhotoSaveDir();
    try {
      fs.mkdirSync(photoSaveDir, { recursive: true });
    } catch {
      // report exists accurately below
    }
    const exists = fs.existsSync(photoSaveDir);
    const files = exists ? listSavedPhotosInDir(photoSaveDir) : [];
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      photoSaveDir,
      defaultDir: DEFAULT_DWARF_PHOTOS_DIR,
      exists,
      files,
    });
  });

  app.post('/api/dwarf/storage-dir', dwarfJson, (req, res) => {
    try {
      const body = (req.body ?? {}) as { photoSaveDir?: unknown; resetDefault?: unknown };
      let targetDir = DEFAULT_DWARF_PHOTOS_DIR;
      if (!body.resetDefault) {
        if (typeof body.photoSaveDir !== 'string' || !body.photoSaveDir.trim()) {
          throw new DwarfValidationError('사진을 저장할 폴더 경로를 입력해 주세요.');
        }
        const rawPath = body.photoSaveDir.trim();
        if (rawPath.length > 512 || rawPath.includes('\0')) {
          throw new DwarfValidationError('유효하지 않은 폴더 경로입니다.');
        }
        targetDir = path.resolve(rawPath);
        const root = path.parse(targetDir).root;
        if (targetDir === root) {
          throw new DwarfValidationError('드라이브 또는 시스템 최상위(루트) 경로는 직접 지정할 수 없습니다. 하위 폴더를 지정해 주세요.');
        }
      }
      fs.mkdirSync(targetDir, { recursive: true });
      fs.accessSync(targetDir, fs.constants.W_OK);
      const savedOk = writeFileAtomic(
        DWARF_SETTINGS_DISK_PATH,
        JSON.stringify({ photoSaveDir: targetDir, updatedAt: Date.now() }, null, 2)
      );
      if (!savedOk) {
        throw new Error('저장 위치 설정 파일 기록에 실패했습니다.');
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        photoSaveDir: targetDir,
        defaultDir: DEFAULT_DWARF_PHOTOS_DIR,
        exists: true,
        files: listSavedPhotosInDir(targetDir),
      });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.get('/api/dwarf/browse-dirs', (req, res) => {
    try {
      const requestedRaw = typeof req.query.path === 'string' ? req.query.path.trim() : '';
      let targetPath = requestedRaw ? path.resolve(requestedRaw) : getConfiguredPhotoSaveDir();
      if (!fs.existsSync(targetPath)) {
        const parent = path.dirname(targetPath);
        if (fs.existsSync(parent)) {
          targetPath = parent;
        } else {
          targetPath = os.homedir() || process.cwd();
        }
      }
      try {
        if (!fs.statSync(targetPath).isDirectory()) {
          targetPath = path.dirname(targetPath);
        }
      } catch {
        targetPath = os.homedir() || process.cwd();
      }

      const parsed = path.parse(targetPath);
      const parentPath = targetPath !== parsed.root ? path.dirname(targetPath) : null;

      let folders: Array<{ name: string; fullPath: string }> = [];
      try {
        const entries = fs.readdirSync(targetPath, { withFileTypes: true });
        folders = entries
          .filter((entry) => {
            if (!entry.isDirectory()) return false;
            const n = entry.name;
            if (!n || n.startsWith('.') || n.startsWith('$')) return false;
            if (n === 'System Volume Information' || n === 'node_modules') return false;
            return true;
          })
          .map((entry) => ({
            name: entry.name,
            fullPath: path.join(targetPath, entry.name),
          }))
          .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      } catch {
        folders = [];
      }

      const homeDir = os.homedir();
      const shortcutCandidates: Array<{ label: string; path: string }> = [
        { label: '기본 폴더', path: DEFAULT_DWARF_PHOTOS_DIR },
        ...(homeDir
          ? [
              { label: '홈', path: homeDir },
              { label: '사진 (Pictures)', path: path.join(homeDir, 'Pictures') },
              { label: '바탕화면', path: path.join(homeDir, 'Desktop') },
              { label: '문서', path: path.join(homeDir, 'Documents') },
            ]
          : []),
      ];
      const seenShortcuts = new Set<string>();
      const shortcuts = shortcutCandidates.filter((item) => {
        const key = item.path.toLowerCase();
        if (seenShortcuts.has(key)) return false;
        seenShortcuts.add(key);
        return item.label === '기본 폴더' || fs.existsSync(item.path);
      });

      const roots: string[] = [];
      if (process.platform === 'win32') {
        for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
          const driveRoot = `${letter}:\\`;
          try {
            if (fs.existsSync(driveRoot)) roots.push(driveRoot);
          } catch {
            // ignore inaccessible drives
          }
        }
      } else {
        roots.push('/');
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        currentPath: targetPath,
        parentPath,
        defaultDir: DEFAULT_DWARF_PHOTOS_DIR,
        folders,
        shortcuts,
        roots,
      });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  const activeDwarfStreamControllers = new Map<AbortController, 'tele' | 'wide'>();
  const lastStreamAutoWakeAt: { tele: number; wide: number } = { tele: 0, wide: 0 };
  const abortDwarfStreamChannel = (channel: 'tele' | 'wide' | 'both') => {
    dwarfRtspHub.stopChannel(channel);
    for (const [ctrl, ctrlChannel] of [...activeDwarfStreamControllers.entries()]) {
      if (channel === 'both' || ctrlChannel === channel) {
        try {
          ctrl.abort();
        } catch {
          // ignore
        }
        activeDwarfStreamControllers.delete(ctrl);
      }
    }
  };
  dwarfScopeManager.on('abortStreams', () => {
    abortDwarfStreamChannel('both');
  });

  // Show RTSP (re)connects in the control log: lets a live-view glitch be matched to a
  // stream reconnect on either camera.
  dwarfRtspHub.onEvent = (e) => {
    const lens = e.channel === 'wide' ? '광각' : '망원';
    const path = e.url.replace(/^rtsp:\/\/[^/]+\//, '');
    if (e.kind === 'start') {
      dwarfScopeManager.logStreamEvent('info', `${lens} RTSP 연결 시작 (${path}, ${e.transport})`);
    } else {
      dwarfScopeManager.logStreamEvent('warn', `${lens} RTSP 끊김 (${path}): ${e.reason ?? '종료'}`);
    }
  };

  // Live stacking results stay on the telescope. When a real stacking session ends, copy the
  // newest stacked image from the telescope album into the photo save folder.
  let autoSaveSessionStart: number | null = null;
  let autoSavePrevCapture = 0;
  const autoSaveStackedResult = async (sessionStart: number) => {
    const snap = dwarfScopeManager.getSnapshot();
    if (snap.connectionState !== 'connected' || snap.isSimulated) return;
    const targetDir = getConfiguredPhotoSaveDir();
    // The scope needs a few seconds to write the stacked file after stopping.
    for (const waitMs of [8000, 12000, 20000]) {
      await new Promise((r) => setTimeout(r, waitMs));
      if (dwarfScopeManager.getSnapshot().connectionState !== 'connected') return;
      let items: Awaited<ReturnType<typeof dwarfScopeManager.fetchAlbumPhotos>> = [];
      try {
        items = await dwarfScopeManager.fetchAlbumPhotos();
      } catch {
        items = [];
      }
      const fresh = items.filter(
        (it) =>
          it.albumMediaType === 4 &&
          it.downloadUrl &&
          (it.capturedAt === undefined || it.capturedAt >= sessionStart - 120000)
      );
      const pick = fresh.find((it) => it.capturedAt !== undefined) ?? null;
      if (!pick || !pick.downloadUrl) continue;
      try {
        const dl = await dwarfScopeManager.downloadAlbumUrl(pick.downloadUrl);
        const savedPath = writeBufferToDir(targetDir, sanitizePhotoFileName(pick.fileName, '.jpg'), dl.buffer);
        dwarfScopeManager.logServerEvent('ok', `스태킹 결과를 PC에 저장했습니다: ${savedPath}`);
      } catch (err) {
        dwarfScopeManager.logServerEvent(
          'warn',
          `스태킹 결과 자동 저장 실패: ${err instanceof Error ? err.message : '다운로드 오류'} — 망원경 앨범에는 남아 있습니다.`
        );
      }
      return;
    }
    dwarfScopeManager.logServerEvent(
      'info',
      '망원경 앨범에서 새 스태킹 결과를 찾지 못했습니다. 결과는 망원경 저장공간에 있으며 "망원경 사진"으로 불러올 수 있습니다.'
    );
  };
  // After a single photo: confirm the file reached the telescope album and copy it to the PC.
  const confirmAndSavePhoto = async (beforePromise: Promise<Set<string> | null>, lens: string) => {
    const before = await beforePromise;
    for (const waitMs of [2500, 4000, 8000]) {
      await new Promise((r) => setTimeout(r, waitMs));
      if (dwarfScopeManager.getSnapshot().connectionState !== 'connected') return;
      let items: Awaited<ReturnType<typeof dwarfScopeManager.fetchAlbumPhotos>> = [];
      try {
        items = await dwarfScopeManager.fetchAlbumPhotos({ quiet: true });
      } catch {
        items = [];
      }
      if (items.length === 0) continue;
      const fresh = items.filter(
        (it) =>
          it.downloadUrl &&
          it.albumMediaType !== 4 &&
          (before ? !before.has(it.id) : it.capturedAt !== undefined && it.capturedAt >= Date.now() - 60000)
      );
      if (fresh.length === 0) continue;
      const pick = fresh[0];
      try {
        const dl = await dwarfScopeManager.downloadAlbumUrl(pick.downloadUrl!);
        const savedPath = writeBufferToDir(
          getConfiguredPhotoSaveDir(),
          sanitizePhotoFileName(pick.fileName, '.jpg'),
          dl.buffer
        );
        dwarfScopeManager.logServerEvent('ok', `${lens} 사진 촬영 확인 — PC에 저장했습니다: ${savedPath}`);
      } catch (err) {
        dwarfScopeManager.logServerEvent(
          'warn',
          `${lens} 사진은 망원경에 저장됐지만 PC로 받지 못했습니다 (${pick.fileName}): ${
            err instanceof Error ? err.message : '다운로드 오류'
          }`
        );
      }
      return;
    }
    dwarfScopeManager.logServerEvent(
      'warn',
      `${lens} 사진이 망원경 앨범에 나타나지 않았습니다. 촬영이 안 됐거나 앨범 목록을 읽지 못했습니다 — "망원경 사진"으로 확인해 보세요.`
    );
  };

  dwarfScopeManager.on('status', (snap: ReturnType<typeof dwarfScopeManager.getSnapshot>) => {
    const cur = snap.connectionState === 'connected' ? snap.captureState : 0;
    if (cur === 1 && autoSavePrevCapture !== 1 && !snap.isSimulated) {
      autoSaveSessionStart = Date.now();
    }
    if (autoSavePrevCapture === 1 && cur !== 1 && autoSaveSessionStart !== null) {
      const started = autoSaveSessionStart;
      autoSaveSessionStart = null;
      if (
        snap.connectionState === 'connected' &&
        !snap.isSimulated &&
        (snap.stackedCount > 0 || Date.now() - started > 30000)
      ) {
        void autoSaveStackedResult(started);
      }
    }
    autoSavePrevCapture = cur;
  });

  const maybeAutoWakeCamera = async (channel: 'tele' | 'wide'): Promise<void> => {
    const now = Date.now();
    if (now - lastStreamAutoWakeAt[channel] < 8000) return;
    lastStreamAutoWakeAt[channel] = now;
    // Light wake only (enter camera + preview quality). Re-applying exposure/gain/filter here
    // fired a burst of camera commands on every stream hiccup and slowed recovery.
    await dwarfScopeManager.openCameraStream(channel, false, true).catch(() => undefined);
  };

  const captureSingleJpegFromStreamUrl = async (
    streamUrl: string,
    timeoutMs = 4500,
    channel: 'tele' | 'wide' = 'tele'
  ): Promise<Buffer | null> => {
    const controller = new AbortController();
    activeDwarfStreamControllers.set(controller, channel);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(streamUrl, { signal: controller.signal });
      if (!resp.ok || !resp.body) return null;
      const reader = resp.body.getReader();
      const chunks: Buffer[] = [];
      let totalLen = 0;
      const MAX_BYTES = 2 * 1024 * 1024;
      while (totalLen < MAX_BYTES && !controller.signal.aborted) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(Buffer.from(value));
        totalLen += value.length;
        const combined = Buffer.concat(chunks);
        const soi = combined.indexOf(Buffer.from([0xff, 0xd8]));
        if (soi >= 0) {
          const eoi = combined.indexOf(Buffer.from([0xff, 0xd9]), soi + 2);
          if (eoi > soi) {
            controller.abort();
            return combined.subarray(soi, eoi + 2);
          }
        }
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      activeDwarfStreamControllers.delete(controller);
    }
  };

  app.post('/api/dwarf/stream/open', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        channel?: unknown;
        applyParams?: unknown;
        restart?: unknown;
        wake?: unknown;
      };
      const channel =
        body.channel === 'both' ? 'both' : body.channel === 'wide' ? 'wide' : 'tele';
      const isRestart = Boolean(body.restart);
      if (isRestart) {
        abortDwarfStreamChannel(channel);
      }
      // wake:false = automatic recovery: only restart our FFmpeg reader for that channel and
      // send nothing to the scope (commands to one camera can disturb the other's stream).
      if (!(isRestart && body.wake === false)) {
        await dwarfScopeManager.openCameraStream(channel, Boolean(body.applyParams), isRestart);
      }
      res.json({ ok: true, channel, restarted: isRestart, status: dwarfScopeManager.getSnapshot() });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.get('/api/dwarf/stream/diag', async (_req, res) => {
    try {
      const snap = dwarfScopeManager.getSnapshot();
      const ffmpegAvailable = dwarfRtspHub.isFfmpegAvailable();
      if (snap.connectionState !== 'connected' || snap.isSimulated || !snap.host) {
        res.json({
          ok: true,
          connected: snap.connectionState === 'connected',
          simulated: snap.isSimulated,
          host: snap.host,
          modelKey: snap.modelKey,
          ffmpegAvailable,
          port554Open: false,
          port8092Open: false,
          teleDiag: dwarfRtspHub.getChannelDiag('tele'),
          wideDiag: dwarfRtspHub.getChannelDiag('wide'),
          reason: null,
        });
        return;
      }

      const [port554Open, port8092Open] = await Promise.all([
        probeTcpPort(snap.host, 554, 1500),
        probeTcpPort(snap.host, 8092, 1500),
      ]);
      const preferRtspTele = dwarfScopeManager.shouldPreferRtsp('tele');
      const preferRtspWide = dwarfScopeManager.shouldPreferRtsp('wide');
      const teleDiag = dwarfRtspHub.getChannelDiag('tele');
      const wideDiag = dwarfRtspHub.getChannelDiag('wide');

      let reason: string | null = null;
      if (port554Open && !ffmpegAvailable && !port8092Open) {
        reason = 'DWARF RTSP(:554) 포트는 열려 있으나 서버에 FFmpeg가 없어 영상을 디코딩할 수 없습니다.';
      } else if (!port554Open && !port8092Open) {
        reason =
          '카메라 스트림 포트(:554 / :8092)가 응답하지 않습니다. DWARFLAB 앱에서 [LIVE]를 띄웠거나 아래 "스트림 재시작"을 눌러 카메라를 깨워주세요.';
      } else if (port554Open && !teleDiag.hasFrame && !wideDiag.hasFrame && !port8092Open) {
        reason =
          'RTSP(:554) 포트는 열렸으나 영상 프레임이 수신되지 않았습니다. 카메라가 절전 상태일 수 있으니 "스트림 재시작"을 눌러주세요.';
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        connected: true,
        simulated: false,
        host: snap.host,
        modelKey: snap.modelKey,
        preferRtspTele,
        preferRtspWide,
        ffmpegAvailable,
        port554Open,
        port8092Open,
        teleDiag,
        wideDiag,
        reason,
      });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.get('/api/dwarf/stream/:channel', async (req, res) => {
    const channel = req.params.channel === 'wide' ? 'wide' : 'tele';
    const snap = dwarfScopeManager.getSnapshot();
    if (snap.connectionState !== 'connected') {
      res.status(409).json({ error: '먼저 DWARF 망원경에 연결해 주세요.' });
      return;
    }
    if (snap.isSimulated) {
      const png = createSimulatedAstroPng({
        targetName: snap.activeTargetName,
        stackedCount: snap.stackedCount,
        channel,
        isSlewing: snap.gotoState === 1,
        focusPosition: snap.focusPosition,
      });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-store');
      res.send(png);
      return;
    }

    const host = snap.host;
    if (!host) {
      res.status(409).json({ error: '연결된 DWARF 호스트 주소가 없습니다.' });
      return;
    }

    const httpCandidates = dwarfScopeManager.getStreamCandidateUrls(channel);
    const rtspCandidates = dwarfScopeManager.getRtspCandidateUrls(channel);
    dwarfRtspHub.setFrameIntervalMs(channel, dwarfScopeManager.getFrameIntervalMs(channel));
    const preferRtsp = dwarfScopeManager.shouldPreferRtsp(channel);
    const dynamicTimeoutMs = dwarfScopeManager.getStreamTimeoutMs(channel);
    const requestController = new AbortController();
    activeDwarfStreamControllers.set(requestController, channel);
    const onReqClose = () => {
      requestController.abort();
    };
    req.on('close', onReqClose);

    const tryOpenHttp = async (): Promise<{ resp: Response; controller: AbortController } | null> => {
      if (requestController.signal.aborted || httpCandidates.length === 0) return null;
      const port8092Open = await probeTcpPort(host, 8092, 1300);
      if (!port8092Open || requestController.signal.aborted) return null;

      for (const url of httpCandidates) {
        if (requestController.signal.aborted) return null;
        const attemptController = new AbortController();
        const abortAttempt = () => attemptController.abort();
        requestController.signal.addEventListener('abort', abortAttempt, { once: true });
        const connectTimer = setTimeout(
          () => attemptController.abort(),
          Math.min(10000, dynamicTimeoutMs)
        );
        try {
          const r = await fetch(url, { signal: attemptController.signal });
          clearTimeout(connectTimer);
          if (r.ok && r.body) {
            return { resp: r, controller: attemptController };
          }
          attemptController.abort();
          requestController.signal.removeEventListener('abort', abortAttempt);
        } catch {
          clearTimeout(connectTimer);
          requestController.signal.removeEventListener('abort', abortAttempt);
        }
      }
      return null;
    };

    const serveRtspStream = async (): Promise<boolean> => {
      if (requestController.signal.aborted || rtspCandidates.length === 0) return false;
      if (!dwarfRtspHub.isFfmpegAvailable()) return false;
      const port554Open = await probeTcpPort(host, 554, 1500);
      if (!port554Open || requestController.signal.aborted) return false;

      const boundary = 'dwarf_rtsp_frame';
      let headersWritten = false;
      let writeBusy = false;

      const sendFrame = (jpeg: Buffer) => {
        if (requestController.signal.aborted || res.writableEnded) return;
        if (!headersWritten) {
          headersWritten = true;
          res.setHeader('Content-Type', `multipart/x-mixed-replace; boundary=${boundary}`);
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          res.setHeader('X-Accel-Buffering', 'no');
          res.setHeader('X-Dwarf-Stream-Transport', 'rtsp-554');
          res.setHeader('Connection', 'close');
        }
        if (writeBusy) return; // Drop frame cleanly if browser socket is backpressured
        const header = Buffer.from(
          `--${boundary}\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`
        );
        const tail = Buffer.from('\r\n');
        const ok = res.write(Buffer.concat([header, jpeg, tail]));
        if (!ok) {
          writeBusy = true;
          res.once('drain', () => {
            writeBusy = false;
          });
        }
      };

      const sub = await dwarfRtspHub.subscribe(
        host,
        channel,
        rtspCandidates,
        sendFrame,
        Math.min(45000, Math.max(7000, dynamicTimeoutMs)),
        requestController.signal
      );
      if (!sub) return false;

      await new Promise<void>((resolve) => {
        if (requestController.signal.aborted || res.writableEnded) {
          resolve();
          return;
        }
        const finish = () => resolve();
        requestController.signal.addEventListener('abort', finish, { once: true });
        res.once('close', finish);
        res.once('error', finish);
      });
      sub.unsubscribe();
      if (!res.writableEnded) res.end();
      return true;
    };

    const serveHttpStream = async (opened: {
      resp: Response;
      controller: AbortController;
    }): Promise<void> => {
      const upstreamBody = opened.resp.body!;
      const { resp: upstream, controller: streamController } = opened;
      const contentType =
        upstream.headers.get('content-type') || 'multipart/x-mixed-replace; boundary=frame';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('X-Dwarf-Stream-Transport', 'http-8092');
      res.setHeader('Connection', 'close');

      const reader = upstreamBody.getReader();
      let stallTimer: NodeJS.Timeout | null = null;
      const stallTimeoutMs = Math.max(12000, dynamicTimeoutMs + 4000);
      const armStallWatchdog = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => {
          streamController.abort();
        }, stallTimeoutMs);
      };
      try {
        while (
          !requestController.signal.aborted &&
          !streamController.signal.aborted &&
          !res.writableEnded
        ) {
          armStallWatchdog();
          const { done, value } = await reader.read();
          if (stallTimer) {
            clearTimeout(stallTimer);
            stallTimer = null;
          }
          if (done || !value) break;
          if (!res.write(Buffer.from(value))) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }
        }
      } catch {
        // client closed, disconnect triggered, or upstream stalled
      } finally {
        if (stallTimer) clearTimeout(stallTimer);
        streamController.abort();
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
        if (!res.writableEnded) res.end();
      }
    };

    const attemptBothProtocols = async (): Promise<boolean> => {
      if (preferRtsp) {
        if (await serveRtspStream()) return true;
        const httpOpened = await tryOpenHttp();
        if (httpOpened && httpOpened.resp.body) {
          await serveHttpStream(httpOpened);
          return true;
        }
        return false;
      }
      const httpOpened = await tryOpenHttp();
      if (httpOpened && httpOpened.resp.body) {
        await serveHttpStream(httpOpened);
        return true;
      }
      return await serveRtspStream();
    };

    try {
      const served = await attemptBothProtocols();
      if (served || requestController.signal.aborted || res.headersSent) {
        return;
      }
      await maybeAutoWakeCamera(channel);
      if (!requestController.signal.aborted) {
        const retried = await attemptBothProtocols();
        if (retried || requestController.signal.aborted || res.headersSent) {
          return;
        }
      }
      if (!res.headersSent) {
        const ffmpegMissing = preferRtsp && !dwarfRtspHub.isFfmpegAvailable();
        res.status(502).json({
          error: ffmpegMissing
            ? 'DWARF RTSP(:554) 스트림 디코딩에 FFmpeg가 필요합니다.'
            : 'DWARF 카메라 스트림(RTSP :554 / HTTP :8092)에 연결할 수 없습니다. "스트림 재시작"을 눌러 카메라를 깨워주세요.',
        });
      }
    } finally {
      req.off('close', onReqClose);
      requestController.abort();
      activeDwarfStreamControllers.delete(requestController);
    }
  });

  app.get('/api/dwarf/stream-snapshot/:channel', async (req, res) => {
    const channel = req.params.channel === 'wide' ? 'wide' : 'tele';
    const requestController = new AbortController();
    const onReqClose = () => requestController.abort();
    req.on('close', onReqClose);
    try {
      const snap = dwarfScopeManager.getSnapshot();
      if (snap.connectionState !== 'connected') {
        res.status(409).json({ error: '먼저 DWARF 망원경에 연결해 주세요.' });
        return;
      }
      if (snap.isSimulated) {
        const png = createSimulatedAstroPng({
          targetName: snap.activeTargetName,
          stackedCount: snap.stackedCount,
          channel,
          isSlewing: snap.gotoState === 1,
          focusPosition: snap.focusPosition,
        });
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'no-store');
        res.send(png);
        return;
      }

      const host = snap.host;
      if (!host) {
        res.status(409).json({ error: '연결된 DWARF 호스트 주소가 없습니다.' });
        return;
      }

      const httpCandidates = dwarfScopeManager.getStreamCandidateUrls(channel);
      const rtspCandidates = dwarfScopeManager.getRtspCandidateUrls(channel);
    dwarfRtspHub.setFrameIntervalMs(channel, dwarfScopeManager.getFrameIntervalMs(channel));
      const preferRtsp = dwarfScopeManager.shouldPreferRtsp(channel);
      const snapTimeoutMs = dwarfScopeManager.getStreamTimeoutMs(channel);

      const tryHttpSnapshot = async (): Promise<Buffer | null> => {
        if (requestController.signal.aborted || httpCandidates.length === 0) return null;
        if (!(await probeTcpPort(host, 8092, 1200))) return null;
        for (const url of httpCandidates) {
          if (requestController.signal.aborted) return null;
          const jpg = await captureSingleJpegFromStreamUrl(url, snapTimeoutMs, channel);
          if (jpg) return jpg;
        }
        return null;
      };

      const tryRtspSnapshot = async (): Promise<Buffer | null> => {
        if (requestController.signal.aborted || rtspCandidates.length === 0) return null;
        if (!dwarfRtspHub.isFfmpegAvailable()) return null;
        if (!(await probeTcpPort(host, 554, 1400))) return null;
        const cap = await dwarfRtspHub.captureSnapshot(
          host,
          channel,
          rtspCandidates,
          Math.min(30000, Math.max(6500, snapTimeoutMs)),
          requestController.signal
        );
        return cap?.jpeg ?? null;
      };

      const fetchOnce = async (): Promise<{ jpg: Buffer; transport: string } | null> => {
        if (preferRtsp) {
          const rtspJpg = await tryRtspSnapshot();
          if (rtspJpg) return { jpg: rtspJpg, transport: 'rtsp-554' };
          const httpJpg = await tryHttpSnapshot();
          if (httpJpg) return { jpg: httpJpg, transport: 'http-8092' };
          return null;
        }
        const httpJpg = await tryHttpSnapshot();
        if (httpJpg) return { jpg: httpJpg, transport: 'http-8092' };
        const rtspJpg = await tryRtspSnapshot();
        if (rtspJpg) return { jpg: rtspJpg, transport: 'rtsp-554' };
        return null;
      };

      let result = await fetchOnce();
      if (!result && !requestController.signal.aborted) {
        await maybeAutoWakeCamera(channel);
        if (!requestController.signal.aborted) {
          result = await fetchOnce();
        }
      }

      if (result) {
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Dwarf-Stream-Transport', result.transport);
        res.send(result.jpg);
        return;
      }
      if (!res.headersSent) {
        res.status(502).json({ error: '라이브 카메라 프레임을 가져오지 못했습니다.' });
      }
    } catch (err) {
      handleDwarfRouteError(res, err);
    } finally {
      req.off('close', onReqClose);
      requestController.abort();
    }
  });

  app.get('/api/dwarf/photos', async (_req, res) => {
    try {
      const items = await dwarfScopeManager.fetchAlbumPhotos();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, items, photoSaveDir: getConfiguredPhotoSaveDir() });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.get('/api/dwarf/photos/preview', async (req, res) => {
    try {
      const snap = dwarfScopeManager.getSnapshot();
      if (snap.connectionState !== 'connected') {
        res.status(409).json({ error: '먼저 DWARF 망원경에 연결해 주세요.' });
        return;
      }
      const isSimReq = req.query.sim === '1' || snap.isSimulated;
      if (isSimReq) {
        const title = typeof req.query.title === 'string' ? req.query.title : snap.activeTargetName;
        const png = createSimulatedAstroPng({
          targetName: title,
          stackedCount: Math.max(12, snap.stackedCount || 24),
          channel: 'tele',
        });
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'no-store');
        res.send(png);
        return;
      }
      const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
      if (!rawUrl) {
        res.status(400).json({ error: '미리보기 이미지 URL이 필요합니다.' });
        return;
      }
      const { buffer, contentType } = await dwarfScopeManager.downloadAlbumUrl(rawUrl);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=60');
      res.send(buffer);
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/photos/save', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        fileName?: unknown;
        downloadUrl?: unknown;
        simulated?: unknown;
        targetName?: unknown;
      };
      const fileName = sanitizePhotoFileName(String(body.fileName ?? ''), '.png');
      const targetDir = getConfiguredPhotoSaveDir();
      let buf: Buffer;
      const snap = dwarfScopeManager.getSnapshot();
      if (body.simulated || snap.isSimulated) {
        buf = createSimulatedAstroPng({
          targetName:
            typeof body.targetName === 'string' && body.targetName.trim()
              ? body.targetName.trim()
              : snap.activeTargetName,
          stackedCount: snap.stackedCount || 24,
          channel: 'tele',
        });
      } else if (typeof body.downloadUrl === 'string' && body.downloadUrl.trim()) {
        const dl = await dwarfScopeManager.downloadAlbumUrl(body.downloadUrl.trim());
        buf = dl.buffer;
      } else {
        throw new DwarfValidationError('다운로드할 DWARF 사진 주소가 없습니다.');
      }
      const savedPath = writeBufferToDir(targetDir, fileName, buf);
      res.json({
        ok: true,
        savedPath,
        fileName: path.basename(savedPath),
        byteLength: buf.length,
        photoSaveDir: targetDir,
        files: listSavedPhotosInDir(targetDir),
      });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post('/api/dwarf/photos/save-live-snapshot', dwarfJson, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { channel?: unknown };
      const channel = body.channel === 'wide' ? 'wide' : 'tele';
      const snap = dwarfScopeManager.getSnapshot();
      if (snap.connectionState !== 'connected') {
        throw new DwarfValidationError('먼저 DWARF 망원경에 연결해 주세요.', 409);
      }
      const targetTag = (snap.activeTargetName || 'live')
        .replace(/[^\w.\-가-힣]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'live';
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const targetDir = getConfiguredPhotoSaveDir();
      let buf: Buffer | null = null;
      let ext = '.jpg';

      if (snap.isSimulated) {
        buf = createSimulatedAstroPng({
          targetName: snap.activeTargetName,
          stackedCount: snap.stackedCount,
          channel,
          isSlewing: snap.gotoState === 1,
        });
        ext = '.png';
      } else {
        // DWARF mini / DWARF 3 stream over RTSP :554 (decoded by FFmpeg); the HTTP :8092 MJPEG
        // endpoint is often closed on them, so trying only :8092 made "화면 저장" always fail.
        // Use the same transport order as the live monitor and reuse the running RTSP worker.
        const tryRtsp = async (): Promise<Buffer | null> => {
          const rtspCandidates = dwarfScopeManager.getRtspCandidateUrls(channel);
    dwarfRtspHub.setFrameIntervalMs(channel, dwarfScopeManager.getFrameIntervalMs(channel));
          if (!snap.host || rtspCandidates.length === 0 || !dwarfRtspHub.isFfmpegAvailable()) return null;
          const cap = await dwarfRtspHub.captureSnapshot(snap.host, channel, rtspCandidates, 9000);
          return cap?.jpeg ?? null;
        };
        const tryHttp = async (): Promise<Buffer | null> => {
          for (const url of dwarfScopeManager.getStreamCandidateUrls(channel)) {
            const jpg = await captureSingleJpegFromStreamUrl(url);
            if (jpg) return jpg;
          }
          return null;
        };
        if (dwarfScopeManager.shouldPreferRtsp(channel)) {
          buf = (await tryRtsp()) ?? (await tryHttp());
        } else {
          buf = (await tryHttp()) ?? (await tryRtsp());
        }
      }
      if (!buf || buf.length < 32) {
        throw new DwarfCommandError('현재 카메라 스트림에서 프레임을 캡처하지 못했습니다.', undefined, 502);
      }
      const fileName = sanitizePhotoFileName(
        `DWARF_${channel}_${targetTag}_${snap.stackedCount || 0}f_${stamp}${ext}`,
        ext
      );
      const savedPath = writeBufferToDir(targetDir, fileName, buf);
      res.json({
        ok: true,
        savedPath,
        fileName: path.basename(savedPath),
        byteLength: buf.length,
        photoSaveDir: targetDir,
        files: listSavedPhotosInDir(targetDir),
      });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });

  app.post(
    '/api/dwarf/photos/save-snapshot',
    express.json({ limit: '16mb' }),
    (req, res) => {
      try {
        const body = (req.body ?? {}) as { dataUrl?: unknown; fileName?: unknown };
        if (typeof body.dataUrl !== 'string') {
          throw new DwarfValidationError('저장할 이미지 데이터가 없습니다.');
        }
        const match = body.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
        if (!match) {
          throw new DwarfValidationError('PNG/JPEG/WebP 데이터 URL 형식만 저장할 수 있습니다.');
        }
        const ext = match[1].toLowerCase() === 'jpeg' ? '.jpg' : `.${match[1].toLowerCase()}`;
        const buf = Buffer.from(match[2], 'base64');
        if (buf.length < 32) {
          throw new DwarfValidationError('빈 이미지 데이터입니다.');
        }
        const targetDir = getConfiguredPhotoSaveDir();
        const fileName = sanitizePhotoFileName(
          typeof body.fileName === 'string' && body.fileName.trim()
            ? body.fileName
            : `noxchart_${new Date().toISOString().replace(/[:.]/g, '-')}${ext}`,
          ext
        );
        const savedPath = writeBufferToDir(targetDir, fileName, buf);
        res.json({
          ok: true,
          savedPath,
          fileName: path.basename(savedPath),
          byteLength: buf.length,
          photoSaveDir: targetDir,
          files: listSavedPhotosInDir(targetDir),
        });
      } catch (err) {
        handleDwarfRouteError(res, err);
      }
    }
  );

  if (!effectiveIsProd) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : undefined,
      },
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
  serverLog.info('system', 'server.listen', `NoxChart 서버 실행됨 (http://${effectiveHost}:${boundPort})`, {
    host: effectiveHost,
    port: boundPort,
    isProd: effectiveIsProd,
    platform: process.platform,
    arch: process.arch,
    downloadsDir: DOWNLOADS_ROOT_DIR,
  });
  return {
    app,
    server,
    port: boundPort,
    host: effectiveHost,
    downloadsDir: DOWNLOADS_ROOT_DIR,
    /** Stop FFmpeg RTSP decoders and release the DWARF control socket, then close HTTP. */
    shutdown: async (): Promise<void> => {
      stopBackgroundDwarfWork();
      // In parallel: Electron gives the whole shutdown about 3 s.
      await Promise.all([
        equipment.shutdown().catch(() => undefined),
        Promise.race([
          dwarfScopeManager.disconnect(false, true).catch(() => undefined),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]),
      ]);
      // SSE (/api/dwarf/events) and MJPEG streams never end on their own; drop them so
      // close() can finish.
      const closing = new Promise<void>((resolve) => server.close(() => resolve()));
      (server as http.Server & { closeAllConnections?: () => void }).closeAllConnections?.();
      await closing;
    },
  };
}

/**
 * FFmpeg workers are child processes. On Windows they are NOT killed when the parent exits,
 * so after NoxChart closed they kept decoding the scope's RTSP streams (holding its RTSP
 * sessions and Wi-Fi bandwidth) until the scope was rebooted.
 */
function stopBackgroundDwarfWork(): void {
  try {
    dwarfRtspHub.stopChannel('both');
  } catch {
    // ignore
  }
}

process.on('exit', stopBackgroundDwarfWork);
if (process.env.NOXCHART_EMBEDDED !== '1') {
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => {
      stopBackgroundDwarfWork();
      process.exit(0);
    });
  }
}

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled rejection:', reason);
  serverLog.error('system', 'server.unhandledRejection', reason instanceof Error ? reason.message : String(reason), {
    reason,
  });
});

if (process.env.NOXCHART_EMBEDDED !== '1') {
  startNoxChartServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
