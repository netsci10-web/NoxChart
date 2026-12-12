/**
 * Holds the connected equipment per role, polls status, and runs camera exposures
 * (download -> FITS on disk -> stretched PNG preview).
 */
import fs from 'node:fs';
import path from 'node:path';
import { AlpacaTransport, ALPACA_DEVICE_TYPE } from './alpaca.js';
import { AscomCamera, AscomFilterWheel, AscomFocuser, AscomTelescope, AscomTransport } from './ascomDevices.js';
import { ComTransport } from './ascomCom.js';
import { decodeFits, encodeFits16, makePreviewPng, MonoImage, rawFrameToMono } from './image.js';
import { IndiCamera, IndiFilterWheel, IndiFocuser, IndiMount } from './indi.js';
import { serverLog } from '../activityLogger.js';
import {
  AnyDriver,
  CameraDriver,
  DeviceRef,
  EQUIPMENT_ROLES,
  EquipmentError,
  EquipmentRole,
  FilterWheelDriver,
  FocuserDriver,
  MountDriver,
  ROLE_KIND,
  SiteInfo,
} from './types.js';

export interface ExposureOptions {
  durationSec: number;
  light: boolean;
  gain?: number | null;
  bin?: number | null;
  save: boolean;
  loop: boolean;
  target?: string | null;
  raDeg?: number | null;
  decDeg?: number | null;
}

interface LastImage {
  id: string;
  width: number;
  height: number;
  previewWidth: number;
  previewHeight: number;
  durationSec: number;
  light: boolean;
  at: number;
  savedPath: string | null;
  median: number;
  max: number;
}

interface ExposureJob {
  id: number;
  opts: ExposureOptions;
  state: 'exposing' | 'downloading' | 'saving' | 'done' | 'error' | 'aborted';
  startedAt: number;
  error: string | null;
  frames: number;
  cancelled: boolean;
}

interface RoleSlot {
  role: EquipmentRole;
  ref: DeviceRef;
  driver: AnyDriver;
  status: unknown;
  statusAt: number;
  statusError: string | null;
  polling: Promise<void> | null;
  job: ExposureJob | null;
  lastImage: LastImage | null;
  previewPng: Buffer | null;
}

async function createDriver(ref: DeviceRef): Promise<AnyDriver> {
  if (ref.protocol === 'indi') {
    if (!ref.indiDevice) throw new EquipmentError('INDI 장치 이름이 없습니다.');
    switch (ref.kind) {
      case 'telescope': return new IndiMount(ref);
      case 'camera': return new IndiCamera(ref);
      case 'focuser': return new IndiFocuser(ref);
      default: return new IndiFilterWheel(ref);
    }
  }
  let t: AscomTransport;
  if (ref.protocol === 'alpaca') {
    if (!ref.host || !ref.port) throw new EquipmentError('Alpaca 서버 주소가 없습니다.');
    t = new AlpacaTransport(ref.host, ref.port, ALPACA_DEVICE_TYPE[ref.kind], ref.deviceNumber ?? 0);
  } else {
    if (!ref.progId) throw new EquipmentError('ASCOM 드라이버(ProgID)가 없습니다.');
    t = await ComTransport.create(ref.progId);
  }
  switch (ref.kind) {
    case 'telescope': return new AscomTelescope(t);
    case 'camera': return new AscomCamera(t);
    case 'focuser': return new AscomFocuser(t);
    default: return new AscomFilterWheel(t);
  }
}

/** Resolves when p settles or after ms, whichever comes first (never rejects). */
function within(p: Promise<unknown>, ms: number): Promise<void> {
  return Promise.race([p.then(() => undefined, () => undefined), new Promise<void>((r) => setTimeout(r, ms))]);
}

function safeName(s: string): string {
  return s.replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/_+/g, '_').slice(0, 60) || 'frame';
}

export class EquipmentManager {
  private slots = new Map<EquipmentRole, RoleSlot>();
  private jobSeq = 1;
  /** Connect / disconnect of one role run one at a time (a double click must not leak a driver). */
  private roleLocks = new Map<EquipmentRole, Promise<unknown>>();

  private withRoleLock<T>(role: EquipmentRole, fn: () => Promise<T>): Promise<T> {
    const prev = this.roleLocks.get(role) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(fn);
    this.roleLocks.set(role, next);
    return next;
  }

  constructor(private getSaveDir: () => string) {}

  private slot(role: EquipmentRole): RoleSlot {
    const s = this.slots.get(role);
    if (!s) throw new EquipmentError('장비가 연결되어 있지 않습니다.', 'not_connected', 409);
    return s;
  }

  connect(role: EquipmentRole, ref: DeviceRef, site?: SiteInfo) {
    if (!EQUIPMENT_ROLES.includes(role)) return Promise.reject(new EquipmentError('알 수 없는 장비 역할입니다.'));
    return this.withRoleLock(role, () => this.connectLocked(role, ref, site));
  }

  private async connectLocked(role: EquipmentRole, ref: DeviceRef, site?: SiteInfo) {
    if (ROLE_KIND[role] !== ref.kind) throw new EquipmentError('선택한 장치 종류가 이 역할과 맞지 않습니다.');
    for (const other of this.slots.values()) {
      if (other.role !== role && other.ref.id && other.ref.id === ref.id) {
        throw new EquipmentError(`이 장치는 이미 다른 역할(${other.role})로 연결되어 있습니다.`, 'in_use', 409);
      }
    }
    await this.disconnectLocked(role).catch(() => undefined);
    serverLog.info('equipment', 'equipment.connect.start', `장비 연결 시작: [${role}] ${ref.name} (${ref.protocol})`, {
      role,
      ref,
      site: site ?? null,
    });
    const driver = await createDriver(ref);
    try {
      if (driver.kind === 'telescope') await driver.connect(site);
      else await driver.connect();
    } catch (err) {
      serverLog.error('equipment', 'equipment.connect.fail', `장비 연결 실패: [${role}] ${ref.name} — ${(err as Error)?.message ?? String(err)}`, {
        role,
        ref,
      });
      // Release the COM object / INDI socket reference of the half-open driver.
      await driver.disconnect().catch(() => undefined);
      throw err;
    }
    const slot: RoleSlot = {
      role,
      ref,
      driver,
      status: null,
      statusAt: 0,
      statusError: null,
      polling: null,
      job: null,
      lastImage: null,
      previewPng: null,
    };
    this.slots.set(role, slot);
    await this.refresh(slot);
    serverLog.info('equipment', 'equipment.connect.ok', `장비 연결 완료: [${role}] ${ref.name}`, {
      role,
      ref,
      statusError: slot.statusError,
    });
  }

  disconnect(role: EquipmentRole) {
    return this.withRoleLock(role, () => this.disconnectLocked(role));
  }

  private async disconnectLocked(role: EquipmentRole) {
    const s = this.slots.get(role);
    if (!s) return;
    serverLog.info('equipment', 'equipment.disconnect', `장비 연결 해제: [${role}] ${s.ref.name}`, {
      role,
      ref: s.ref,
    });
    this.slots.delete(role);
    const d = s.driver;
    // Leave the hardware in a safe state: no axis left moving, no exposure left running.
    if (d.kind === 'telescope') await within(d.move(null, 0), 5000);
    if (s.job && ['exposing', 'downloading'].includes(s.job.state) && d.kind === 'camera') {
      s.job.cancelled = true;
      await within(d.abortExposure(), 5000);
    }
    if (s.job) s.job.cancelled = true;
    await within(d.disconnect(), 15000);
  }

  async disconnectAll() {
    await Promise.all([...this.slots.keys()].map((role) => this.disconnect(role)));
  }

  private refresh(slot: RoleSlot): Promise<void> {
    if (slot.polling) return slot.polling;
    slot.polling = (async () => {
      try {
        slot.status = await (slot.driver as { status(): Promise<unknown> }).status();
        slot.statusError = null;
      } catch (err) {
        const msg = (err as Error)?.message ?? String(err);
        if (slot.statusError !== msg) {
          serverLog.warn('equipment', 'equipment.status.error', `장비 상태 폴링 오류 [${slot.role}]: ${msg}`, {
            role: slot.role,
            device: slot.ref.name,
            error: msg,
          });
        }
        slot.statusError = msg;
      } finally {
        slot.statusAt = Date.now();
        slot.polling = null;
      }
    })();
    return slot.polling;
  }

  /** Snapshot for the UI; stale entries are refreshed in the background. */
  async snapshot() {
    const roles: Record<string, unknown> = {};
    const waits: Promise<void>[] = [];
    for (const slot of this.slots.values()) {
      if (Date.now() - slot.statusAt > 800) {
        const p = this.refresh(slot);
        // First poll after connect: wait briefly so the UI gets values.
        if (!slot.status) waits.push(p);
      }
    }
    if (waits.length) await Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 1500))]);
    for (const role of EQUIPMENT_ROLES) {
      const s = this.slots.get(role);
      roles[role] = s
        ? {
            connected: true,
            device: s.ref,
            status: s.status,
            error: s.statusError,
            exposure: s.job
              ? {
                  state: s.job.state,
                  startedAt: s.job.startedAt,
                  durationSec: s.job.opts.durationSec,
                  loop: s.job.opts.loop,
                  frames: s.job.frames,
                  error: s.job.error,
                }
              : null,
            lastImage: s.lastImage,
          }
        : { connected: false };
    }
    return { roles, platform: process.platform, saveDir: path.join(this.getSaveDir(), 'Equipment') };
  }

  mount(): MountDriver {
    const d = this.slot('mount').driver;
    if (d.kind !== 'telescope') throw new EquipmentError('마운트가 아닙니다.');
    return d;
  }

  camera(role: EquipmentRole): CameraDriver {
    const d = this.slot(role).driver;
    if (d.kind !== 'camera') throw new EquipmentError('카메라가 아닙니다.');
    return d;
  }

  focuser(): FocuserDriver {
    const d = this.slot('focuser').driver;
    if (d.kind !== 'focuser') throw new EquipmentError('포커서가 아닙니다.');
    return d;
  }

  filterWheel(): FilterWheelDriver {
    const d = this.slot('filterwheel').driver;
    if (d.kind !== 'filterwheel') throw new EquipmentError('필터휠이 아닙니다.');
    return d;
  }

  /** Force the next snapshot to re-read a role (after a command). */
  touch(role: EquipmentRole) {
    const s = this.slots.get(role);
    if (s) s.statusAt = 0;
  }

  previewPng(role: EquipmentRole): Buffer | null {
    return this.slots.get(role)?.previewPng ?? null;
  }

  async startExposure(role: EquipmentRole, opts: ExposureOptions) {
    const slot = this.slot(role);
    const cam = this.camera(role);
    if (slot.job && ['exposing', 'downloading', 'saving'].includes(slot.job.state)) {
      throw new EquipmentError('이미 촬영 중입니다.', 'busy', 409);
    }
    if (!(opts.durationSec > 0) || opts.durationSec > 3600) throw new EquipmentError('노출 시간은 0초 초과 3600초 이하로 입력하세요.');
    const job: ExposureJob = {
      id: this.jobSeq++,
      opts,
      state: 'exposing',
      startedAt: Date.now(),
      error: null,
      frames: 0,
      cancelled: false,
    };
    slot.job = job;
    serverLog.info('equipment', 'camera.expose.start', `카메라 촬영 시작 [${role}]: ${opts.durationSec}초 (${opts.light ? 'Light' : 'Dark'})`, {
      role,
      device: slot.ref.name,
      durationSec: opts.durationSec,
      light: opts.light,
      gain: opts.gain ?? null,
      bin: opts.bin ?? null,
      loop: opts.loop,
      target: opts.target ?? null,
    });
    try {
      await cam.startExposure(opts);
    } catch (err) {
      // A rejected start must not leave the role stuck in "already exposing".
      job.state = 'error';
      job.error = (err as Error)?.message ?? String(err);
      serverLog.error('equipment', 'camera.expose.start_fail', `촬영 시작 실패 [${role}]: ${job.error}`, { role });
      throw err;
    }
    void this.runJob(slot, cam, job);
  }

  async abortExposure(role: EquipmentRole) {
    const slot = this.slot(role);
    serverLog.info('equipment', 'camera.expose.abort', `촬영 중단 요청 [${role}]`, { role, device: slot.ref.name });
    if (slot.job) {
      slot.job.cancelled = true;
      slot.job.state = 'aborted';
    }
    await this.camera(role).abortExposure().catch(() => undefined);
  }

  private async runJob(slot: RoleSlot, cam: CameraDriver, job: ExposureJob) {
    try {
      for (;;) {
        const durMs = job.opts.durationSec * 1000;
        await new Promise((r) => setTimeout(r, Math.max(0, durMs - 300)));
        const deadline = Date.now() + Math.max(120000, durMs * 0.5);
        for (;;) {
          if (job.cancelled) return;
          if (await cam.imageReady()) break;
          if (Date.now() > deadline) throw new EquipmentError('이미지 준비 대기 시간이 초과되었습니다.', 'timeout', 504);
          await new Promise((r) => setTimeout(r, 400));
        }
        job.state = 'downloading';
        const frame = await cam.readFrame();
        if (job.cancelled) return;
        job.state = 'saving';
        let mono: MonoImage;
        let fitsBuf: Buffer;
        const status = slot.status as { gain?: number | null; binX?: number; ccdTempC?: number | null } | null;
        if ('fits' in frame) {
          fitsBuf = frame.fits;
          mono = decodeFits(frame.fits);
        } else {
          mono = rawFrameToMono(frame);
          fitsBuf = encodeFits16(mono, {
            exposureSec: job.opts.durationSec,
            dateObs: new Date(Date.now() - durMs),
            imageType: job.opts.light ? 'Light' : 'Dark',
            instrument: slot.ref.name,
            gain: job.opts.gain ?? status?.gain ?? null,
            binX: job.opts.bin ?? status?.binX ?? null,
            ccdTempC: status?.ccdTempC ?? null,
            object: job.opts.target ?? null,
            raDeg: job.opts.raDeg ?? null,
            decDeg: job.opts.decDeg ?? null,
          });
        }
        let savedPath: string | null = null;
        if (job.opts.save) {
          const day = new Date();
          const dir = path.join(
            this.getSaveDir(),
            'Equipment',
            `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
          );
          fs.mkdirSync(dir, { recursive: true });
          const stamp = day.toTimeString().slice(0, 8).replace(/:/g, '');
          const base = safeName(
            `${slot.role === 'finder' ? 'Finder' : 'Camera'}_${job.opts.target || (job.opts.light ? 'Light' : 'Dark')}_${job.opts.durationSec}s_${stamp}`
          );
          savedPath = path.join(dir, `${base}.fits`);
          let n = 1;
          while (fs.existsSync(savedPath)) savedPath = path.join(dir, `${base}_${n++}.fits`);
          fs.writeFileSync(savedPath, fitsBuf);
        }
        const preview = makePreviewPng(mono);
        slot.previewPng = preview.png;
        job.frames++;
        slot.lastImage = {
          id: `${job.id}-${job.frames}`,
          width: mono.width,
          height: mono.height,
          previewWidth: preview.width,
          previewHeight: preview.height,
          durationSec: job.opts.durationSec,
          light: job.opts.light,
          at: Date.now(),
          savedPath,
          median: preview.stats.median,
          max: preview.stats.max,
        };
        serverLog.info('equipment', 'camera.frame.saved', `프레임 수신 완료 [${slot.role}] #${job.frames} (${mono.width}x${mono.height})`, {
          role: slot.role,
          frame: job.frames,
          width: mono.width,
          height: mono.height,
          savedPath,
        });
        if (!job.opts.loop || job.cancelled || this.slots.get(slot.role) !== slot) {
          job.state = 'done';
          return;
        }
        job.state = 'exposing';
        job.startedAt = Date.now();
        await cam.startExposure(job.opts);
      }
    } catch (err) {
      if (!job.cancelled) {
        job.state = 'error';
        job.error = (err as Error)?.message ?? String(err);
        serverLog.error('equipment', 'camera.expose.error', `촬영 중 오류 [${slot.role}]: ${job.error}`, {
          role: slot.role,
          error: job.error,
        });
      }
    }
  }
}
