/**
 * INDI client (XML over TCP, default port 7624) with mount / CCD / focuser / filter
 * drivers built on the standard INDI property names.
 */
import net from 'node:net';
import zlib from 'node:zlib';
import { j2000ToJNow, jNowToJ2000, normalizeHours } from './astro.js';
import {
  CameraDriver,
  CameraStatus,
  DeviceKind,
  DeviceRef,
  EquipmentError,
  ExposureRequest,
  FilterWheelDriver,
  FilterWheelStatus,
  FitsFrame,
  FocuserDriver,
  FocuserStatus,
  MountDriver,
  MountStatus,
  RawFrame,
  SiteInfo,
} from './types.js';

// ── Tiny streaming XML parser for INDI's top-level elements ────────────────
interface XmlEl {
  name: string;
  attrs: Record<string, string>;
  children: XmlEl[];
  text: string;
}

function decodeEntities(s: string): string {
  if (s.indexOf('&') < 0) return s;
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, '&');
}

function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));
}

class IndiXmlStream {
  private buf = '';
  private stack: XmlEl[] = [];
  constructor(private onElement: (el: XmlEl) => void) {}

  push(chunk: string) {
    this.buf += chunk;
    let pos = 0;
    const b = this.buf;
    while (pos < b.length) {
      const lt = b.indexOf('<', pos);
      if (lt < 0) {
        if (this.stack.length) this.stack[this.stack.length - 1].text += b.slice(pos);
        pos = b.length;
        break;
      }
      if (lt > pos && this.stack.length) this.stack[this.stack.length - 1].text += b.slice(pos, lt);
      // find end of tag, honouring quotes
      let i = lt + 1;
      let quote: string | null = null;
      for (; i < b.length; i++) {
        const c = b[i];
        if (quote) {
          if (c === quote) quote = null;
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '>') break;
      }
      if (i >= b.length) {
        pos = lt; // incomplete tag: wait for more data
        break;
      }
      const tag = b.slice(lt + 1, i);
      pos = i + 1;
      if (tag.startsWith('?') || tag.startsWith('!')) continue;
      if (tag.startsWith('/')) {
        const el = this.stack.pop();
        if (el) {
          el.text = decodeEntities(el.text);
          if (this.stack.length) this.stack[this.stack.length - 1].children.push(el);
          else this.onElement(el);
        }
        continue;
      }
      const selfClosing = tag.endsWith('/');
      const body = selfClosing ? tag.slice(0, -1) : tag;
      const sp = body.search(/\s/);
      const name = sp < 0 ? body : body.slice(0, sp);
      const attrs: Record<string, string> = {};
      const re = /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
      let m: RegExpExecArray | null;
      const rest = sp < 0 ? '' : body.slice(sp);
      while ((m = re.exec(rest))) attrs[m[1]] = decodeEntities(m[3] ?? m[4] ?? '');
      const el: XmlEl = { name, attrs, children: [], text: '' };
      if (selfClosing) {
        if (this.stack.length) this.stack[this.stack.length - 1].children.push(el);
        else this.onElement(el);
      } else {
        this.stack.push(el);
      }
    }
    this.buf = b.slice(pos);
  }
}

// ── Property model ──────────────────────────────────────────────────────────
type PropType = 'number' | 'switch' | 'text' | 'light' | 'blob';
interface IndiProp {
  device: string;
  name: string;
  type: PropType;
  state: string;
  perm: string;
  rule?: string;
  elements: Map<string, string>;
  labels: Map<string, string>;
}

const VECTOR_TYPES: Record<string, PropType> = {
  Number: 'number',
  Switch: 'switch',
  Text: 'text',
  Light: 'light',
  BLOB: 'blob',
};

type BlobListener = (device: string, prop: string, data: Buffer, format: string) => void;

export class IndiClient {
  private sock: net.Socket | null = null;
  private stream: IndiXmlStream;
  private connecting: Promise<void> | null = null;
  readonly props = new Map<string, Map<string, IndiProp>>();
  private blobListeners = new Set<BlobListener>();
  lastMessage = '';
  refs = 0;

  constructor(public readonly host: string, public readonly port: number) {
    this.stream = new IndiXmlStream((el) => this.handle(el));
  }

  connect(): Promise<void> {
    if (this.sock && !this.sock.destroyed) return Promise.resolve();
    if (this.connecting) return this.connecting;
    this.connecting = new Promise<void>((resolve, reject) => {
      // A fresh connection must not inherit half-parsed XML from a dropped one.
      this.stream = new IndiXmlStream((el) => this.handle(el));
      this.props.clear();
      const sock = net.createConnection({ host: this.host, port: this.port });
      const timer = setTimeout(() => {
        sock.destroy();
        reject(new EquipmentError(`INDI 서버(${this.host}:${this.port})에 연결하지 못했습니다.`, 'unreachable', 502));
      }, 6000);
      sock.setEncoding('utf8');
      sock.on('connect', () => {
        clearTimeout(timer);
        this.sock = sock;
        this.send('<getProperties version="1.7"/>');
        resolve();
      });
      sock.on('data', (d: string) => {
        if (this.sock === sock || !this.sock) this.stream.push(d);
      });
      sock.on('error', (err) => {
        clearTimeout(timer);
        reject(new EquipmentError(`INDI 연결 오류: ${err.message}`, 'unreachable', 502));
      });
      sock.on('close', () => {
        clearTimeout(timer);
        if (this.sock !== sock) return; // an older socket
        this.sock = null;
        this.props.clear();
      });
    }).finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  close() {
    this.sock?.destroy();
    this.sock = null;
  }

  get connected() {
    return !!this.sock && !this.sock.destroyed;
  }

  send(xml: string) {
    if (!this.sock) throw new EquipmentError('INDI 서버와 연결되어 있지 않습니다.', 'not_connected', 409);
    this.sock.write(xml + '\n');
  }

  onBlob(fn: BlobListener) {
    this.blobListeners.add(fn);
    return () => this.blobListeners.delete(fn);
  }

  private handle(el: XmlEl) {
    const n = el.name;
    if (n === 'message') {
      if (el.attrs.message) this.lastMessage = `${el.attrs.device ?? ''} ${el.attrs.message}`.trim();
      return;
    }
    if (n === 'delProperty') {
      const dev = this.props.get(el.attrs.device);
      if (!dev) return;
      if (el.attrs.name) dev.delete(el.attrs.name);
      else this.props.delete(el.attrs.device);
      return;
    }
    const m = /^(def|set)(Number|Switch|Text|Light|BLOB)Vector$/.exec(n);
    if (!m) return;
    const device = el.attrs.device;
    const name = el.attrs.name;
    if (!device || !name) return;
    let dev = this.props.get(device);
    if (!dev) this.props.set(device, (dev = new Map()));
    let prop = dev.get(name);
    if (m[1] === 'def' || !prop) {
      prop = {
        device,
        name,
        type: VECTOR_TYPES[m[2]],
        state: el.attrs.state ?? 'Idle',
        perm: el.attrs.perm ?? 'rw',
        rule: el.attrs.rule,
        elements: prop?.elements ?? new Map(),
        labels: prop?.labels ?? new Map(),
      };
      dev.set(name, prop);
    }
    if (el.attrs.state) prop.state = el.attrs.state;
    if (el.attrs.message) this.lastMessage = `${device} ${el.attrs.message}`;
    for (const child of el.children) {
      const en = child.attrs.name;
      if (!en) continue;
      if (child.attrs.label) prop.labels.set(en, child.attrs.label);
      if (prop.type === 'blob' && child.name === 'oneBLOB') {
        const b64 = child.text.replace(/\s+/g, '');
        if (b64) {
          const data = Buffer.from(b64, 'base64');
          for (const fn of this.blobListeners) fn(device, name, data, child.attrs.format ?? '');
        }
        continue;
      }
      prop.elements.set(en, child.text.trim());
    }
  }

  prop(device: string, name: string): IndiProp | undefined {
    return this.props.get(device)?.get(name);
  }

  numberValue(device: string, prop: string, el: string): number | null {
    const v = this.prop(device, prop)?.elements.get(el);
    if (v === undefined) return null;
    const n = parseSexagesimal(v);
    return Number.isFinite(n) ? n : null;
  }

  switchOn(device: string, prop: string, el: string): boolean | null {
    const v = this.prop(device, prop)?.elements.get(el);
    return v === undefined ? null : v === 'On';
  }

  setNumber(device: string, prop: string, values: Record<string, number>) {
    const inner = Object.entries(values)
      .map(([k, v]) => `<oneNumber name="${escapeXml(k)}">${v}</oneNumber>`)
      .join('');
    this.send(`<newNumberVector device="${escapeXml(device)}" name="${escapeXml(prop)}">${inner}</newNumberVector>`);
  }

  setSwitch(device: string, prop: string, values: Record<string, boolean>) {
    const inner = Object.entries(values)
      .map(([k, v]) => `<oneSwitch name="${escapeXml(k)}">${v ? 'On' : 'Off'}</oneSwitch>`)
      .join('');
    this.send(`<newSwitchVector device="${escapeXml(device)}" name="${escapeXml(prop)}">${inner}</newSwitchVector>`);
  }

  enableBlob(device: string) {
    this.send(`<enableBLOB device="${escapeXml(device)}">Also</enableBLOB>`);
  }

  async waitFor(check: () => boolean, timeoutMs: number, what: string) {
    const t0 = Date.now();
    while (!check()) {
      if (Date.now() - t0 > timeoutMs) throw new EquipmentError(`INDI: ${what} 응답 시간 초과${this.lastMessage ? ` (${this.lastMessage})` : ''}`, 'timeout', 504);
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

function parseSexagesimal(v: string): number {
  const s = v.trim();
  if (/^[-+]?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(s)) return Number(s);
  const m = /^([-+])?(\d+)[:\s](\d+)(?:[:\s](\d+(?:\.\d+)?))?$/.exec(s);
  if (!m) return Number(s);
  const val = Number(m[2]) + Number(m[3]) / 60 + Number(m[4] ?? 0) / 3600;
  return m[1] === '-' ? -val : val;
}

// INDI DRIVER_INTERFACE bitmask
const IF_TELESCOPE = 1;
const IF_CCD = 2;
const IF_FOCUSER = 8;
const IF_FILTER = 16;

const clients = new Map<string, IndiClient>();
export function getIndiClient(host: string, port: number): IndiClient {
  const key = `${host}:${port}`;
  let c = clients.get(key);
  if (!c) clients.set(key, (c = new IndiClient(host, port)));
  return c;
}

export async function discoverIndiDevices(host: string, port: number, waitMs = 2000): Promise<DeviceRef[]> {
  const client = getIndiClient(host, port);
  await client.connect();
  // Hold a reference while browsing so a device connecting meanwhile keeps the socket.
  client.refs++;
  try {
    await new Promise((r) => setTimeout(r, waitMs));
  } finally {
    client.refs = Math.max(0, client.refs - 1);
  }
  // Don't keep an idle socket open just for browsing; connecting re-opens it.
  const closeIfIdle = () => {
    if (client.refs === 0) client.close();
  };
  const refs: DeviceRef[] = [];
  for (const [device, props] of client.props) {
    const ifaceText = props.get('DRIVER_INFO')?.elements.get('DRIVER_INTERFACE');
    const iface = ifaceText ? Number(ifaceText) : NaN;
    const kinds: DeviceKind[] = [];
    const has = (p: string) => props.has(p);
    if (Number.isFinite(iface)) {
      if (iface & IF_TELESCOPE) kinds.push('telescope');
      if (iface & IF_CCD) kinds.push('camera');
      if (iface & IF_FOCUSER) kinds.push('focuser');
      if (iface & IF_FILTER) kinds.push('filterwheel');
    } else {
      if (has('EQUATORIAL_EOD_COORD') || has('EQUATORIAL_COORD')) kinds.push('telescope');
      if (has('CCD_EXPOSURE')) kinds.push('camera');
      if (has('ABS_FOCUS_POSITION') || has('REL_FOCUS_POSITION')) kinds.push('focuser');
      if (has('FILTER_SLOT')) kinds.push('filterwheel');
    }
    for (const kind of kinds) {
      refs.push({ id: `indi:${host}:${port}:${device}:${kind}`, protocol: 'indi', kind, name: device, host, port, indiDevice: device });
    }
  }
  closeIfIdle();
  return refs;
}

abstract class IndiBase {
  protected c: IndiClient;
  constructor(protected ref: DeviceRef) {
    this.c = getIndiClient(ref.host || 'localhost', ref.port || 7624);
  }
  protected get dev() {
    return this.ref.indiDevice!;
  }
  private holding = false;
  protected async connectDevice() {
    await this.c.connect();
    this.c.refs++;
    this.holding = true;
    try {
      await this.c.waitFor(() => !!this.c.prop(this.dev, 'CONNECTION'), 8000, `${this.dev} 장치 정보`);
      if (!this.c.switchOn(this.dev, 'CONNECTION', 'CONNECT')) {
        this.c.setSwitch(this.dev, 'CONNECTION', { CONNECT: true, DISCONNECT: false });
        await this.c.waitFor(() => this.c.switchOn(this.dev, 'CONNECTION', 'CONNECT') === true, 30000, `${this.dev} 연결`);
      }
    } catch (err) {
      await this.disconnect();
      throw err;
    }
    // give the driver a moment to define its connected-only properties
    await new Promise((r) => setTimeout(r, 600));
  }
  async disconnect() {
    if (!this.holding) return;
    this.holding = false;
    // Leave the hardware connected for other INDI clients; just drop our socket when unused.
    this.c.refs = Math.max(0, this.c.refs - 1);
    if (this.c.refs === 0) this.c.close();
  }
  /** Status reads come from the cached properties; fail loudly if the server went away. */
  protected alive() {
    if (!this.c.connected) {
      throw new EquipmentError(`INDI 서버(${this.c.host}:${this.c.port}) 연결이 끊어졌습니다. 다시 연결하세요.`, 'not_connected', 409);
    }
    if (this.c.switchOn(this.dev, 'CONNECTION', 'CONNECT') === false) {
      throw new EquipmentError(`${this.dev} 장치가 INDI에서 연결 해제되었습니다.`, 'not_connected', 409);
    }
  }
  protected busy(prop: string) {
    return this.c.prop(this.dev, prop)?.state === 'Busy';
  }
}

export class IndiMount extends IndiBase implements MountDriver {
  readonly kind = 'telescope' as const;
  private moving = new Set<string>();

  async connect(site?: SiteInfo) {
    await this.connectDevice();
    if (site && this.c.prop(this.dev, 'GEOGRAPHIC_COORD')) {
      const lon = site.lonDeg < 0 ? site.lonDeg + 360 : site.lonDeg;
      try {
        this.c.setNumber(this.dev, 'GEOGRAPHIC_COORD', { LAT: site.latDeg, LONG: lon, ELEV: site.elevationM ?? 0 });
      } catch {
        // optional
      }
    }
  }

  private coordProp(): { name: string; j2000: boolean } {
    if (this.c.prop(this.dev, 'EQUATORIAL_EOD_COORD')) return { name: 'EQUATORIAL_EOD_COORD', j2000: false };
    return { name: 'EQUATORIAL_COORD', j2000: true };
  }

  async status(): Promise<MountStatus> {
    this.alive();
    const cp = this.coordProp();
    let ra = this.c.numberValue(this.dev, cp.name, 'RA');
    let dec = this.c.numberValue(this.dev, cp.name, 'DEC');
    if (ra !== null && dec !== null && !cp.j2000) {
      const j = jNowToJ2000(ra, dec);
      ra = j.raHours;
      dec = j.decDeg;
    }
    const parkProp = this.c.prop(this.dev, 'TELESCOPE_PARK');
    const rate = this.c.prop(this.dev, 'TELESCOPE_SLEW_RATE');
    const side = this.c.prop(this.dev, 'TELESCOPE_PIER_SIDE');
    return {
      raHours: ra === null ? null : normalizeHours(ra),
      decDeg: dec,
      altDeg: this.c.numberValue(this.dev, 'HORIZONTAL_COORD', 'ALT'),
      azDeg: this.c.numberValue(this.dev, 'HORIZONTAL_COORD', 'AZ'),
      tracking: this.c.prop(this.dev, 'TELESCOPE_TRACK_STATE')
        ? this.c.switchOn(this.dev, 'TELESCOPE_TRACK_STATE', 'TRACK_ON')
        : null,
      slewing: this.busy(cp.name) || this.moving.size > 0,
      atPark: parkProp ? this.c.switchOn(this.dev, 'TELESCOPE_PARK', 'PARK') : null,
      canPark: !!parkProp,
      canUnpark: !!parkProp,
      canSync: !!this.c.prop(this.dev, 'ON_COORD_SET')?.elements.has('SYNC'),
      canSetTracking: !!this.c.prop(this.dev, 'TELESCOPE_TRACK_STATE'),
      canMoveAxis: !!this.c.prop(this.dev, 'TELESCOPE_MOTION_NS'),
      maxAxisRateDegPerSec: null,
      pierSide: side ? (side.elements.get('PIER_EAST') === 'On' ? 'east' : side.elements.get('PIER_WEST') === 'On' ? 'west' : null) : null,
      slewRateLabels: rate ? [...rate.elements.keys()].map((k) => rate.labels.get(k) || k) : undefined,
    };
  }

  private goCoords(raHours: number, decDeg: number, mode: 'TRACK' | 'SYNC') {
    const set = this.c.prop(this.dev, 'ON_COORD_SET');
    if (set) {
      const vals: Record<string, boolean> = {};
      for (const k of set.elements.keys()) vals[k] = k === mode || (mode === 'TRACK' && !set.elements.has('TRACK') && k === 'SLEW');
      this.c.setSwitch(this.dev, 'ON_COORD_SET', vals);
    }
    const cp = this.coordProp();
    const c = cp.j2000 ? { raHours, decDeg } : j2000ToJNow(raHours, decDeg);
    this.c.setNumber(this.dev, cp.name, { RA: normalizeHours(c.raHours), DEC: c.decDeg });
  }

  async slewJ2000(raHours: number, decDeg: number) {
    if (this.c.switchOn(this.dev, 'TELESCOPE_PARK', 'PARK')) throw new EquipmentError('마운트가 파킹 상태입니다. 먼저 파킹 해제하세요.');
    this.goCoords(raHours, decDeg, 'TRACK');
  }

  async syncJ2000(raHours: number, decDeg: number) {
    this.goCoords(raHours, decDeg, 'SYNC');
  }

  async abort() {
    await this.move(null, 0);
    if (this.c.prop(this.dev, 'TELESCOPE_ABORT_MOTION')) this.c.setSwitch(this.dev, 'TELESCOPE_ABORT_MOTION', { ABORT: true });
  }

  async setTracking(on: boolean) {
    if (!this.c.prop(this.dev, 'TELESCOPE_TRACK_STATE')) throw new EquipmentError('이 마운트는 추적 켜기/끄기를 지원하지 않습니다.');
    this.c.setSwitch(this.dev, 'TELESCOPE_TRACK_STATE', { TRACK_ON: on, TRACK_OFF: !on });
  }

  async park() {
    this.c.setSwitch(this.dev, 'TELESCOPE_PARK', { PARK: true, UNPARK: false });
  }

  async unpark() {
    this.c.setSwitch(this.dev, 'TELESCOPE_PARK', { PARK: false, UNPARK: true });
  }

  async move(dir: 'N' | 'S' | 'E' | 'W' | null, speed: number) {
    if (dir === null) {
      if (this.c.prop(this.dev, 'TELESCOPE_MOTION_NS')) this.c.setSwitch(this.dev, 'TELESCOPE_MOTION_NS', { MOTION_NORTH: false, MOTION_SOUTH: false });
      if (this.c.prop(this.dev, 'TELESCOPE_MOTION_WE')) this.c.setSwitch(this.dev, 'TELESCOPE_MOTION_WE', { MOTION_WEST: false, MOTION_EAST: false });
      this.moving.clear();
      return;
    }
    const rate = this.c.prop(this.dev, 'TELESCOPE_SLEW_RATE');
    if (rate && rate.elements.size) {
      const keys = [...rate.elements.keys()];
      const idx = Math.max(0, Math.min(keys.length - 1, Math.round(Math.max(0, Math.min(1, speed)) * (keys.length - 1))));
      const vals: Record<string, boolean> = {};
      keys.forEach((k, i) => (vals[k] = i === idx));
      this.c.setSwitch(this.dev, 'TELESCOPE_SLEW_RATE', vals);
    }
    if (dir === 'N' || dir === 'S') {
      this.c.setSwitch(this.dev, 'TELESCOPE_MOTION_NS', { MOTION_NORTH: dir === 'N', MOTION_SOUTH: dir === 'S' });
      this.moving.add('NS');
    } else {
      this.c.setSwitch(this.dev, 'TELESCOPE_MOTION_WE', { MOTION_WEST: dir === 'W', MOTION_EAST: dir === 'E' });
      this.moving.add('WE');
    }
  }
}

export class IndiCamera extends IndiBase implements CameraDriver {
  readonly kind = 'camera' as const;
  private pendingFits: Buffer | null = null;
  private blobError: string | null = null;
  private waitingBlob = false;
  private unsub: (() => void) | null = null;
  private exposureStart = 0;
  private exposureSec = 0;

  async connect() {
    await this.connectDevice();
    this.c.enableBlob(this.dev);
    // Compressed uploads (.fits.fz / .fits.z) need extra decoding: ask for plain FITS.
    const comp = this.c.prop(this.dev, 'CCD_COMPRESSION');
    if (comp) {
      const vals: Record<string, boolean> = {};
      for (const k of comp.elements.keys()) vals[k] = /DISABLED|RAW/i.test(k);
      if (Object.values(vals).some(Boolean)) this.c.setSwitch(this.dev, 'CCD_COMPRESSION', vals);
    }
    if (this.c.prop(this.dev, 'UPLOAD_MODE')) {
      this.c.setSwitch(this.dev, 'UPLOAD_MODE', { UPLOAD_CLIENT: true, UPLOAD_LOCAL: false, UPLOAD_BOTH: false });
    }
    if (this.c.prop(this.dev, 'CCD_TRANSFER_FORMAT')) {
      const p = this.c.prop(this.dev, 'CCD_TRANSFER_FORMAT')!;
      if (p.elements.has('FORMAT_FITS')) {
        const vals: Record<string, boolean> = {};
        for (const k of p.elements.keys()) vals[k] = k === 'FORMAT_FITS';
        this.c.setSwitch(this.dev, 'CCD_TRANSFER_FORMAT', vals);
      }
    }
    this.unsub = this.c.onBlob((device, prop, data, format) => {
      // CCD1 is the primary chip; CCD2 (guide head) and video streams are other BLOBs.
      if (device !== this.dev || prop !== 'CCD1' || !this.waitingBlob) return;
      const f = format.toLowerCase();
      if (f && !/\.?fits?(\.z)?$/.test(f)) {
        this.blobError = `지원하지 않는 이미지 형식입니다 (${format}). 드라이버의 전송 형식을 FITS(압축 없음)로 바꾸세요.`;
        this.waitingBlob = false;
        return;
      }
      try {
        this.pendingFits = f.endsWith('.z') ? zlib.inflateSync(data) : data;
      } catch (err) {
        this.blobError = `압축된 이미지를 풀지 못했습니다: ${(err as Error).message}`;
      }
      this.waitingBlob = false;
    });
  }

  async disconnect() {
    this.unsub?.();
    await super.disconnect();
  }

  private gainEl(): { prop: string; el: string } | null {
    if (this.c.prop(this.dev, 'CCD_GAIN')) return { prop: 'CCD_GAIN', el: 'GAIN' };
    const ctl = this.c.prop(this.dev, 'CCD_CONTROLS');
    if (ctl) {
      const k = [...ctl.elements.keys()].find((e) => /^gain$/i.test(e));
      if (k) return { prop: 'CCD_CONTROLS', el: k };
    }
    return null;
  }

  async status(): Promise<CameraStatus> {
    this.alive();
    const exp = this.c.prop(this.dev, 'CCD_EXPOSURE');
    const g = this.gainEl();
    const remaining = this.c.numberValue(this.dev, 'CCD_EXPOSURE', 'CCD_EXPOSURE_VALUE');
    const exposing = exp?.state === 'Busy';
    let pct: number | null = null;
    if (exposing && this.exposureSec > 0 && remaining !== null) {
      pct = Math.max(0, Math.min(100, Math.round((1 - remaining / this.exposureSec) * 100)));
    }
    return {
      state: exp?.state === 'Alert' ? 'error' : exposing ? 'exposing' : this.waitingBlob ? 'downloading' : 'idle',
      ccdTempC: this.c.numberValue(this.dev, 'CCD_TEMPERATURE', 'CCD_TEMPERATURE_VALUE'),
      coolerOn: this.c.prop(this.dev, 'CCD_COOLER') ? this.c.switchOn(this.dev, 'CCD_COOLER', 'COOLER_ON') : null,
      canSetCcdTemp: this.c.prop(this.dev, 'CCD_TEMPERATURE')?.perm !== 'ro' && !!this.c.prop(this.dev, 'CCD_TEMPERATURE'),
      gain: g ? this.c.numberValue(this.dev, g.prop, g.el) : null,
      gainMin: null,
      gainMax: null,
      binX: this.c.numberValue(this.dev, 'CCD_BINNING', 'HOR_BIN') ?? 1,
      maxBin: this.c.prop(this.dev, 'CCD_BINNING') ? 4 : 1,
      widthPx: this.c.numberValue(this.dev, 'CCD_INFO', 'CCD_MAX_X'),
      heightPx: this.c.numberValue(this.dev, 'CCD_INFO', 'CCD_MAX_Y'),
      pixelSizeUm: this.c.numberValue(this.dev, 'CCD_INFO', 'CCD_PIXEL_SIZE'),
      exposureMinSec: null,
      exposureMaxSec: null,
      percentCompleted: pct,
      canAbort: !!this.c.prop(this.dev, 'CCD_ABORT_EXPOSURE'),
    };
  }

  async startExposure(req: ExposureRequest) {
    if (!this.c.prop(this.dev, 'CCD_EXPOSURE')) throw new EquipmentError('카메라 노출 속성(CCD_EXPOSURE)을 찾지 못했습니다.');
    if (typeof req.bin === 'number' && this.c.prop(this.dev, 'CCD_BINNING')) {
      this.c.setNumber(this.dev, 'CCD_BINNING', { HOR_BIN: req.bin, VER_BIN: req.bin });
    }
    const g = this.gainEl();
    if (g && typeof req.gain === 'number') this.c.setNumber(this.dev, g.prop, { [g.el]: req.gain });
    const ft = this.c.prop(this.dev, 'CCD_FRAME_TYPE');
    if (ft) {
      const vals: Record<string, boolean> = {};
      for (const k of ft.elements.keys()) vals[k] = k === (req.light ? 'FRAME_LIGHT' : 'FRAME_DARK');
      this.c.setSwitch(this.dev, 'CCD_FRAME_TYPE', vals);
    }
    this.pendingFits = null;
    this.blobError = null;
    this.waitingBlob = true;
    this.exposureStart = Date.now();
    this.exposureSec = req.durationSec;
    this.c.setNumber(this.dev, 'CCD_EXPOSURE', { CCD_EXPOSURE_VALUE: req.durationSec });
    // Until the driver answers, don't let a previous exposure's Alert state count as a failure.
    const exp = this.c.prop(this.dev, 'CCD_EXPOSURE');
    if (exp) exp.state = 'Busy';
  }

  async abortExposure() {
    this.waitingBlob = false;
    if (this.c.prop(this.dev, 'CCD_ABORT_EXPOSURE')) this.c.setSwitch(this.dev, 'CCD_ABORT_EXPOSURE', { ABORT: true });
  }

  async imageReady() {
    if (this.pendingFits) return true;
    if (this.blobError) {
      const msg = this.blobError;
      this.blobError = null;
      throw new EquipmentError(msg);
    }
    this.alive();
    if (this.c.prop(this.dev, 'CCD_EXPOSURE')?.state === 'Alert') {
      this.waitingBlob = false;
      throw new EquipmentError(`INDI 카메라 노출 실패${this.c.lastMessage ? `: ${this.c.lastMessage}` : ''}`);
    }
    return false;
  }

  async readFrame(): Promise<RawFrame | FitsFrame> {
    if (!this.pendingFits) throw new EquipmentError('아직 이미지가 도착하지 않았습니다.');
    const fits = this.pendingFits;
    this.pendingFits = null;
    return { fits };
  }

  async setCooler(on: boolean, targetC?: number | null) {
    if (on && typeof targetC === 'number' && this.c.prop(this.dev, 'CCD_TEMPERATURE')) {
      this.c.setNumber(this.dev, 'CCD_TEMPERATURE', { CCD_TEMPERATURE_VALUE: targetC });
    }
    if (this.c.prop(this.dev, 'CCD_COOLER')) this.c.setSwitch(this.dev, 'CCD_COOLER', { COOLER_ON: on, COOLER_OFF: !on });
  }
}

export class IndiFocuser extends IndiBase implements FocuserDriver {
  readonly kind = 'focuser' as const;

  async connect() {
    await this.connectDevice();
  }

  async status(): Promise<FocuserStatus> {
    this.alive();
    const abs = !!this.c.prop(this.dev, 'ABS_FOCUS_POSITION');
    return {
      position: abs ? this.c.numberValue(this.dev, 'ABS_FOCUS_POSITION', 'FOCUS_ABSOLUTE_POSITION') : null,
      isMoving: this.busy('ABS_FOCUS_POSITION') || this.busy('REL_FOCUS_POSITION'),
      tempC: this.c.numberValue(this.dev, 'FOCUS_TEMPERATURE', 'TEMPERATURE'),
      maxStep: this.c.numberValue(this.dev, 'FOCUS_MAX', 'FOCUS_MAX_VALUE'),
      absolute: abs,
    };
  }

  async moveTo(position: number) {
    if (!this.c.prop(this.dev, 'ABS_FOCUS_POSITION')) throw new EquipmentError('상대 이동식 포커서입니다. +/- 이동을 사용하세요.');
    this.c.setNumber(this.dev, 'ABS_FOCUS_POSITION', { FOCUS_ABSOLUTE_POSITION: Math.max(0, Math.round(position)) });
  }

  async moveBy(steps: number) {
    if (this.c.prop(this.dev, 'REL_FOCUS_POSITION') && this.c.prop(this.dev, 'FOCUS_MOTION')) {
      this.c.setSwitch(this.dev, 'FOCUS_MOTION', { FOCUS_INWARD: steps < 0, FOCUS_OUTWARD: steps >= 0 });
      this.c.setNumber(this.dev, 'REL_FOCUS_POSITION', { FOCUS_RELATIVE_POSITION: Math.abs(Math.round(steps)) });
      return;
    }
    const cur = this.c.numberValue(this.dev, 'ABS_FOCUS_POSITION', 'FOCUS_ABSOLUTE_POSITION');
    if (cur === null) throw new EquipmentError('포커서 위치를 읽지 못했습니다.');
    await this.moveTo(cur + steps);
  }

  async halt() {
    if (this.c.prop(this.dev, 'FOCUS_ABORT_MOTION')) this.c.setSwitch(this.dev, 'FOCUS_ABORT_MOTION', { ABORT: true });
  }
}

export class IndiFilterWheel extends IndiBase implements FilterWheelDriver {
  readonly kind = 'filterwheel' as const;

  async connect() {
    await this.connectDevice();
  }

  async status(): Promise<FilterWheelStatus> {
    this.alive();
    const names = this.c.prop(this.dev, 'FILTER_NAME');
    const list = names ? [...names.elements.values()] : [];
    const slot = this.c.numberValue(this.dev, 'FILTER_SLOT', 'FILTER_SLOT_VALUE');
    return { names: list, position: this.busy('FILTER_SLOT') ? -1 : slot === null ? -1 : Math.round(slot) - 1 };
  }

  async setPosition(index: number) {
    this.c.setNumber(this.dev, 'FILTER_SLOT', { FILTER_SLOT_VALUE: Math.round(index) + 1 });
  }
}
