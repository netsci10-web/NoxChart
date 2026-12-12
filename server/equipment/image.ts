/**
 * Frame utilities for generic cameras: FITS writing/reading and a stretched PNG
 * preview (no external dependencies — PNG is encoded with node:zlib).
 */
import zlib from 'node:zlib';
import type { RawFrame } from './types.js';

export interface MonoImage {
  width: number;
  height: number;
  /** Row-major, top row first */
  data: Float32Array;
}

/** ASCOM-ordered raw frame -> row-major mono image (colour planes averaged). */
export function rawFrameToMono(frame: RawFrame): MonoImage {
  const { width: W, height: H, data, planes } = frame;
  const out = new Float32Array(W * H);
  const P = Math.max(1, planes);
  for (let x = 0; x < W; x++) {
    const colBase = x * H;
    for (let y = 0; y < H; y++) {
      const i = (colBase + y) * P;
      let v = data[i] as number;
      if (P > 1) {
        let s = 0;
        for (let p = 0; p < P; p++) s += data[i + p] as number;
        v = s / P;
      }
      out[y * W + x] = v;
    }
  }
  return { width: W, height: H, data: out };
}

function card(key: string, value: string | number | boolean, comment = ''): string {
  let v: string;
  if (typeof value === 'string') v = `'${value.replace(/'/g, "''").slice(0, 66)}'`.padEnd(20, ' ');
  else if (typeof value === 'boolean') v = (value ? 'T' : 'F').padStart(20, ' ');
  else v = (Number.isInteger(value) ? String(value) : value.toPrecision(10)).padStart(20, ' ');
  let line = `${key.padEnd(8, ' ').slice(0, 8)}= ${v}`;
  if (comment) line += ` / ${comment}`;
  return line.padEnd(80, ' ').slice(0, 80);
}

export interface FitsMeta {
  exposureSec?: number;
  dateObs?: Date;
  imageType?: 'Light' | 'Dark';
  instrument?: string;
  gain?: number | null;
  binX?: number | null;
  ccdTempC?: number | null;
  object?: string | null;
  raDeg?: number | null;
  decDeg?: number | null;
  bayerPattern?: string | null;
}

/** 16-bit unsigned FITS (BZERO 32768), TOP-DOWN row order like NINA/ASCOM writers. */
export function encodeFits16(img: MonoImage, meta: FitsMeta = {}): Buffer {
  const { width: W, height: H, data } = img;
  let maxV = 0;
  for (let i = 0; i < data.length; i++) if (data[i] > maxV) maxV = data[i];
  // Normalised float frames (0..1) are scaled up to 16-bit.
  const scale = maxV > 0 && maxV <= 1.0001 ? 65535 : 1;
  const cards = [
    card('SIMPLE', true, 'conforms to FITS standard'),
    card('BITPIX', 16, 'array data type'),
    card('NAXIS', 2),
    card('NAXIS1', W),
    card('NAXIS2', H),
    card('BZERO', 32768),
    card('BSCALE', 1),
    card('ROWORDER', 'TOP-DOWN'),
  ];
  if (meta.imageType) cards.push(card('IMAGETYP', meta.imageType));
  if (meta.exposureSec !== undefined) cards.push(card('EXPTIME', meta.exposureSec, '[s]'));
  if (meta.dateObs) cards.push(card('DATE-OBS', meta.dateObs.toISOString().replace('Z', '')));
  if (meta.instrument) cards.push(card('INSTRUME', meta.instrument));
  if (typeof meta.gain === 'number') cards.push(card('GAIN', meta.gain));
  if (typeof meta.binX === 'number') {
    cards.push(card('XBINNING', meta.binX));
    cards.push(card('YBINNING', meta.binX));
  }
  if (typeof meta.ccdTempC === 'number') cards.push(card('CCD-TEMP', meta.ccdTempC, '[C]'));
  if (meta.object) cards.push(card('OBJECT', meta.object));
  if (typeof meta.raDeg === 'number') cards.push(card('RA', meta.raDeg, '[deg] J2000'));
  if (typeof meta.decDeg === 'number') cards.push(card('DEC', meta.decDeg, '[deg] J2000'));
  if (meta.bayerPattern) cards.push(card('BAYERPAT', meta.bayerPattern));
  cards.push(card('SWCREATE', 'NoxChart'));
  cards.push('END'.padEnd(80, ' '));
  let header = cards.join('');
  header = header.padEnd(Math.ceil(header.length / 2880) * 2880, ' ');
  const dataBytes = W * H * 2;
  const padded = Math.ceil(dataBytes / 2880) * 2880;
  const buf = Buffer.alloc(header.length + padded, 0);
  buf.write(header, 0, 'ascii');
  let off = header.length;
  for (let i = 0; i < W * H; i++) {
    const v = Math.max(0, Math.min(65535, Math.round(data[i] * scale)));
    buf.writeInt16BE(v - 32768, off);
    off += 2;
  }
  return buf;
}

/** Read the primary HDU of a FITS file into a mono image (first plane for 3-D data). */
export function decodeFits(buf: Buffer): MonoImage {
  const cards = new Map<string, string>();
  let pos = 0;
  let ended = false;
  while (pos + 80 <= buf.length && !ended) {
    for (let i = 0; i < 36; i++) {
      const line = buf.toString('ascii', pos + i * 80, pos + i * 80 + 80);
      const key = line.slice(0, 8).trim();
      if (key === 'END') {
        ended = true;
        break;
      }
      if (line[8] === '=') {
        let val = line.slice(10);
        const q = val.indexOf("'");
        if (q >= 0) {
          const q2 = val.indexOf("'", q + 1);
          val = val.slice(q + 1, q2 >= 0 ? q2 : undefined).trim();
        } else {
          val = val.split('/')[0].trim();
        }
        cards.set(key, val);
      }
    }
    pos += 2880;
  }
  if (!ended) throw new Error('FITS 헤더를 읽지 못했습니다.');
  const bitpix = Number(cards.get('BITPIX'));
  const W = Number(cards.get('NAXIS1'));
  const H = Number(cards.get('NAXIS2'));
  if (!W || !H || ![8, 16, 32, -32, -64].includes(bitpix)) throw new Error('지원하지 않는 FITS 형식입니다.');
  const bzero = Number(cards.get('BZERO') ?? 0) || 0;
  const bscale = Number(cards.get('BSCALE') ?? 1) || 1;
  const bpp = Math.abs(bitpix) / 8;
  const out = new Float32Array(W * H);
  const n = W * H;
  if (pos + n * bpp > buf.length) throw new Error('FITS 데이터가 잘렸습니다.');
  for (let i = 0; i < n; i++) {
    const o = pos + i * bpp;
    let v: number;
    switch (bitpix) {
      case 8: v = buf.readUInt8(o); break;
      case 16: v = buf.readInt16BE(o); break;
      case 32: v = buf.readInt32BE(o); break;
      case -32: v = buf.readFloatBE(o); break;
      default: v = buf.readDoubleBE(o); break;
    }
    out[i] = v * bscale + bzero;
  }
  const rowOrder = (cards.get('ROWORDER') || '').toUpperCase();
  if (rowOrder === 'BOTTOM-UP') {
    const flipped = new Float32Array(n);
    for (let y = 0; y < H; y++) flipped.set(out.subarray(y * W, y * W + W), (H - 1 - y) * W);
    return { width: W, height: H, data: flipped };
  }
  return { width: W, height: H, data: out };
}

// ── PNG preview ────────────────────────────────────────────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

export function encodePngGray8(width: number, height: number, pixels: Uint8Array): Buffer {
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0;
    raw.set(pixels.subarray(y * width, y * width + width), y * (width + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function mtf(m: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (m === x) return 0.5;
  return ((m - 1) * x) / ((2 * m - 1) * x - m);
}

export interface PreviewStats {
  min: number;
  max: number;
  median: number;
}

/**
 * Box-downsample to <= maxSize and apply an automatic screen-transfer stretch
 * (median-based, PixInsight STF style) so faint sky shows up.
 */
export function makePreviewPng(img: MonoImage, maxSize = 1280): { png: Buffer; width: number; height: number; stats: PreviewStats } {
  const f = Math.max(1, Math.ceil(Math.max(img.width, img.height) / maxSize));
  const w = Math.max(1, Math.floor(img.width / f));
  const h = Math.max(1, Math.floor(img.height / f));
  const small = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let dy = 0; dy < f; dy++) {
        const row = (y * f + dy) * img.width + x * f;
        for (let dx = 0; dx < f; dx++) s += img.data[row + dx];
      }
      small[y * w + x] = s / (f * f);
    }
  }
  // Statistics on a sample
  const step = Math.max(1, Math.floor(small.length / 200000));
  const sample: number[] = [];
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < small.length; i += step) {
    const v = small[i];
    if (!Number.isFinite(v)) continue;
    sample.push(v);
    if (v < min) min = v;
    if (v > max) max = v;
  }
  sample.sort((a, b) => a - b);
  const pct = (p: number) => sample[Math.min(sample.length - 1, Math.max(0, Math.floor(p * (sample.length - 1))))] ?? 0;
  const median = pct(0.5);
  const devs = sample.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
  const mad = (devs[Math.floor(devs.length / 2)] ?? 0) * 1.4826;
  const white = Math.max(pct(0.9998), median + 1e-6);
  const black = Math.min(median, Math.max(min, median - 2.8 * mad));
  const range = Math.max(1e-9, white - black);
  const mNorm = (median - black) / range;
  const m = mNorm > 0 && mNorm < 1 ? mtf(0.25, mNorm) : 0.5;
  const px = new Uint8Array(w * h);
  for (let i = 0; i < small.length; i++) {
    const x = (small[i] - black) / range;
    px[i] = Math.round(mtf(m, Math.max(0, Math.min(1, x))) * 255);
  }
  return { png: encodePngGray8(w, h, px), width: w, height: h, stats: { min, max, median } };
}
