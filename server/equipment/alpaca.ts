/**
 * ASCOM Alpaca client: UDP discovery (port 32227), management API and the device
 * REST API (GET properties, PUT form-encoded commands, ImageBytes images).
 * Also used for dwarfAlp, which exposes a DWARF as Telescope/Camera/Focuser/FilterWheel.
 */
import dgram from 'node:dgram';
import os from 'node:os';
import type { AscomParamValue, AscomTransport } from './ascomDevices.js';
import { DeviceKind, DeviceRef, EquipmentError, RawFrame } from './types.js';

const CLIENT_ID = Math.floor(Math.random() * 60000) + 1000;
let transactionId = 1;

const ALPACA_TYPES: Record<string, DeviceKind> = {
  telescope: 'telescope',
  camera: 'camera',
  focuser: 'focuser',
  filterwheel: 'filterwheel',
};

function fmt(v: AscomParamValue): string {
  return typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v);
}

interface AlpacaResponse {
  ok: boolean;
  status: number;
  statusText: string;
  contentType: string;
  body: Buffer;
}

/**
 * The timeout covers the whole exchange, body included: a server that stalls in the
 * middle of an image or JSON body must not hang the request forever.
 */
async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<AlpacaResponse> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const shortUrl = url.split('?')[0];
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const body = Buffer.from(await res.arrayBuffer());
    return { ok: res.ok, status: res.status, statusText: res.statusText, contentType: res.headers.get('content-type') || '', body };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw new EquipmentError(`Alpaca 응답 시간 초과 (${shortUrl})`, 'timeout', 504);
    throw new EquipmentError(`Alpaca 서버에 연결하지 못했습니다: ${(err as Error)?.message ?? err}`, 'unreachable', 502);
  } finally {
    clearTimeout(timer);
  }
}

/** Methods that may legitimately block for a long time on ASCOM V3 drivers. */
const LONG_METHODS = new Set(['park', 'unpark', 'findhome', 'slewtocoordinates', 'slewtotarget', 'slewtoaltaz']);

async function parseAlpacaJson(res: AlpacaResponse, what: string): Promise<any> {
  const text = res.body.toString('utf8');
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    // Some servers (dwarfAlp/FastAPI) answer errors with HTTP 400 + {"detail": "..."}.
    const detail = body?.ErrorMessage || body?.detail || text || res.statusText;
    throw new EquipmentError(`${what}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`, 'alpaca_http', 400);
  }
  if (body && typeof body.ErrorNumber === 'number' && body.ErrorNumber !== 0) {
    throw new EquipmentError(`${what}: ${body.ErrorMessage || `Alpaca 오류 ${body.ErrorNumber}`}`, 'alpaca_error', 400);
  }
  return body;
}

export class AlpacaTransport implements AscomTransport {
  private base: string;
  constructor(public readonly host: string, public readonly port: number, deviceType: string, deviceNumber: number) {
    this.base = `http://${host.includes(':') ? `[${host}]` : host}:${port}/api/v1/${deviceType.toLowerCase()}/${deviceNumber}/`;
  }

  private common() {
    return { ClientID: String(CLIENT_ID), ClientTransactionID: String(transactionId++) };
  }

  async get(name: string, params?: Array<[string, AscomParamValue]>) {
    const q = new URLSearchParams(this.common());
    for (const [k, v] of params ?? []) q.set(k, fmt(v));
    const res = await fetchWithTimeout(`${this.base}${name.toLowerCase()}?${q}`, { method: 'GET' }, 10000);
    return (await parseAlpacaJson(res, name))?.Value;
  }

  private async put(name: string, args: Array<[string, AscomParamValue]>, timeoutMs = 15000) {
    const form = new URLSearchParams(this.common());
    for (const [k, v] of args) form.set(k, fmt(v));
    const res = await fetchWithTimeout(
      `${this.base}${name.toLowerCase()}`,
      { method: 'PUT', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() },
      timeoutMs
    );
    return (await parseAlpacaJson(res, name))?.Value;
  }

  async setProp(name: string, value: AscomParamValue) {
    // Connecting can take a while on bridges such as dwarfAlp.
    await this.put(name, [[name, value]], name === 'Connected' ? 60000 : 15000);
  }

  call(name: string, args: Array<[string, AscomParamValue]>) {
    return this.put(name, args, LONG_METHODS.has(name.toLowerCase()) ? 5 * 60 * 1000 : 30000);
  }

  async axisRates(axis: number) {
    const v = await this.get('AxisRates', [['Axis', axis]]);
    return Array.isArray(v)
      ? v.map((r: any) => ({ min: Number(r?.Minimum) || 0, max: Number(r?.Maximum) || 0 }))
      : [];
  }

  async readImage(): Promise<RawFrame> {
    const q = new URLSearchParams(this.common());
    const res = await fetchWithTimeout(
      `${this.base}imagearray?${q}`,
      { method: 'GET', headers: { Accept: 'application/imagebytes, application/json' } },
      180000
    );
    if (res.ok && res.contentType.includes('application/imagebytes')) {
      return decodeImageBytes(res.body);
    }
    const body = await parseAlpacaJson(res, 'ImageArray');
    return jsonImageToFrame(body?.Value, Number(body?.Rank) || 2);
  }

  async close() {
    // stateless HTTP
  }
}

/** ASCOM Alpaca ImageBytes (metadata v1, little endian). */
export function decodeImageBytes(buf: Buffer): RawFrame {
  if (buf.length < 44) throw new EquipmentError('ImageBytes 응답이 너무 짧습니다.');
  const errorNumber = buf.readInt32LE(4);
  const dataStart = buf.readInt32LE(16);
  if (errorNumber !== 0) {
    throw new EquipmentError(`ImageArray: ${buf.toString('utf8', dataStart).trim() || `오류 ${errorNumber}`}`);
  }
  const transType = buf.readInt32LE(24);
  const rank = buf.readInt32LE(28);
  const d1 = buf.readInt32LE(32);
  const d2 = buf.readInt32LE(36);
  const d3 = rank === 3 ? buf.readInt32LE(40) : 1;
  const count = d1 * d2 * d3;
  const bytes = buf.subarray(dataStart);
  // Alpaca ImageArrayElementTypes: 1 Int16, 2 Int32, 3 Double, 4 Single, 5 UInt64, 6 Byte, 7 Int64, 8 UInt16, 9 UInt32
  const sizes: Record<number, number> = { 1: 2, 2: 4, 3: 8, 4: 4, 5: 8, 6: 1, 7: 8, 8: 2, 9: 4 };
  const size = sizes[transType];
  if (!size) throw new EquipmentError(`지원하지 않는 ImageBytes 형식 (${transType})`);
  if (bytes.length < count * size) throw new EquipmentError('ImageBytes 데이터가 잘렸습니다.');
  const aligned = new ArrayBuffer(count * size);
  new Uint8Array(aligned).set(bytes.subarray(0, count * size));
  let data: RawFrame['data'];
  switch (transType) {
    case 1: data = Int32Array.from(new Int16Array(aligned)); break;
    case 2: data = new Int32Array(aligned); break;
    case 3: data = new Float64Array(aligned); break;
    case 4: data = new Float32Array(aligned); break;
    case 6: data = new Uint8Array(aligned); break;
    case 8: data = new Uint16Array(aligned); break;
    case 5: data = Float64Array.from(new BigUint64Array(aligned), Number); break;
    case 7: data = Float64Array.from(new BigInt64Array(aligned), Number); break;
    default: data = Float64Array.from(new Uint32Array(aligned)); break;
  }
  return { width: d1, height: d2, data, planes: d3 };
}

function jsonImageToFrame(value: any, rank: number): RawFrame {
  if (!Array.isArray(value) || !Array.isArray(value[0])) throw new EquipmentError('ImageArray 형식을 해석하지 못했습니다.');
  const W = value.length;
  const H = value[0].length;
  const P = rank === 3 && Array.isArray(value[0][0]) ? value[0][0].length : 1;
  const data = new Float64Array(W * H * P);
  for (let x = 0; x < W; x++) {
    const col = value[x];
    for (let y = 0; y < H; y++) {
      if (P === 1) data[x * H + y] = Number(col[y]) || 0;
      else for (let p = 0; p < P; p++) data[(x * H + y) * P + p] = Number(col[y][p]) || 0;
    }
  }
  return { width: W, height: H, data, planes: P };
}

// ── Discovery ──────────────────────────────────────────────────────────────
function broadcastTargets(): string[] {
  const out = new Set<string>(['255.255.255.255', '127.0.0.1']);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family !== 'IPv4' || ni.internal || !ni.netmask) continue;
      const a = ni.address.split('.').map(Number);
      const m = ni.netmask.split('.').map(Number);
      if (a.length === 4 && m.length === 4) out.add(a.map((v, i) => (v & m[i]) | (~m[i] & 255)).join('.'));
    }
  }
  return [...out];
}

/** Broadcast "alpacadiscovery1" and collect {AlpacaPort} answers. */
export function discoverAlpacaServers(timeoutMs = 1800): Promise<Array<{ host: string; port: number }>> {
  return new Promise((resolve) => {
    const found = new Map<string, { host: string; port: number }>();
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const finish = () => {
      try {
        sock.close();
      } catch {
        // already closed
      }
      resolve([...found.values()]);
    };
    sock.on('error', finish);
    sock.on('message', (msg, rinfo) => {
      try {
        const body = JSON.parse(msg.toString('utf8'));
        const port = Number(body?.AlpacaPort);
        if (port > 0) found.set(`${rinfo.address}:${port}`, { host: rinfo.address, port });
      } catch {
        // not an Alpaca answer
      }
    });
    sock.bind(0, () => {
      try {
        sock.setBroadcast(true);
      } catch {
        // ignore
      }
      const payload = Buffer.from('alpacadiscovery1');
      for (const target of broadcastTargets()) {
        sock.send(payload, 32227, target, () => undefined);
      }
      setTimeout(finish, timeoutMs);
    });
  });
}

export async function listAlpacaDevices(host: string, port: number): Promise<DeviceRef[]> {
  const base = `http://${host.includes(':') ? `[${host}]` : host}:${port}/management/v1/`;
  const q = `ClientID=${CLIENT_ID}&ClientTransactionID=${transactionId++}`;
  let serverName = '';
  try {
    const d = await parseAlpacaJson(await fetchWithTimeout(`${base}description?${q}`, { method: 'GET' }, 5000), 'description');
    serverName = String(d?.Value?.ServerName ?? '');
  } catch {
    // optional
  }
  const body = await parseAlpacaJson(
    await fetchWithTimeout(`${base}configureddevices?${q}`, { method: 'GET' }, 6000),
    'configureddevices'
  );
  const list: any[] = Array.isArray(body?.Value) ? body.Value : [];
  const refs: DeviceRef[] = [];
  for (const d of list) {
    const kind = ALPACA_TYPES[String(d?.DeviceType ?? '').toLowerCase()];
    if (!kind) continue;
    const number = Number(d?.DeviceNumber) || 0;
    refs.push({
      id: `alpaca:${host}:${port}:${kind}:${number}`,
      protocol: 'alpaca',
      kind,
      name: String(d?.DeviceName || `${d?.DeviceType} ${number}`),
      host,
      port,
      deviceNumber: number,
      serverName: serverName || undefined,
    });
  }
  return refs;
}

export const ALPACA_DEVICE_TYPE: Record<DeviceKind, string> = {
  telescope: 'telescope',
  camera: 'camera',
  focuser: 'focuser',
  filterwheel: 'filterwheel',
};
