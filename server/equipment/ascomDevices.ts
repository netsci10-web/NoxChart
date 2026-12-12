/**
 * ASCOM device semantics shared by both transports:
 *  - ASCOM Alpaca (HTTP REST, any OS, also dwarfAlp's DWARF bridge)
 *  - classic ASCOM COM drivers (Windows, through the PowerShell bridge)
 *
 * The interface names/parameters follow the ASCOM standard (ITelescopeV3, ICameraV3,
 * IFocuserV3, IFilterWheelV2); only the transport differs.
 */
import { j2000ToJNow, jNowToJ2000, normalizeHours } from './astro.js';
import {
  CameraDriver,
  CameraStateName,
  CameraStatus,
  EquipmentError,
  ExposureRequest,
  FilterWheelDriver,
  FilterWheelStatus,
  FocuserDriver,
  FocuserStatus,
  MountDriver,
  MountStatus,
  RawFrame,
  SiteInfo,
} from './types.js';

export type AscomParamValue = string | number | boolean;

export interface AscomTransport {
  /** Property read; with params it is a parameterised query (e.g. CanMoveAxis(Axis)). */
  get(name: string, params?: Array<[string, AscomParamValue]>): Promise<any>;
  setProp(name: string, value: AscomParamValue): Promise<void>;
  call(name: string, args: Array<[string, AscomParamValue]>): Promise<any>;
  readImage(): Promise<RawFrame>;
  axisRates(axis: number): Promise<Array<{ min: number; max: number }>>;
  close(): Promise<void>;
}

/** Errors that mean "the device/server is gone", not "this property is not implemented". */
const LINK_ERRORS = new Set(['ascom_bridge', 'unreachable', 'timeout']);

async function tryGet<T = any>(t: AscomTransport, name: string, params?: Array<[string, AscomParamValue]>): Promise<T | null> {
  try {
    return (await t.get(name, params)) as T;
  } catch (err) {
    // Optional properties may be missing, but a dead link must surface as an error
    // instead of a status full of blanks.
    if (err instanceof EquipmentError && LINK_ERRORS.has(err.code)) throw err;
    return null;
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * MoveAxis only accepts rates inside one of the driver's AxisRates ranges (many mounts
 * offer a few fixed rates, e.g. 0.5x / 1x / 8x sidereal): pick the allowed rate closest
 * to the wanted one.
 */
export function snapAxisRate(wanted: number, ranges: Array<{ min: number; max: number }>): number {
  const usable = ranges.filter((r) => r.max > 0 && r.max >= r.min);
  if (!usable.length) return wanted;
  let best = wanted;
  let bestErr = Infinity;
  for (const r of usable) {
    const lo = Math.max(r.min, 0);
    const v = Math.min(r.max, Math.max(lo, wanted));
    const candidate = v > 0 ? v : r.max;
    const err = Math.abs(Math.log(candidate / wanted));
    if (err < bestErr) {
      bestErr = err;
      best = candidate;
    }
  }
  return best;
}
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

// ── Telescope ──────────────────────────────────────────────────────────────
export class AscomTelescope implements MountDriver {
  readonly kind = 'telescope' as const;
  private caps = {
    canPark: false,
    canUnpark: false,
    canSync: false,
    canSetTracking: false,
    canSlewAsync: false,
    canSlew: true,
    canMoveAxis: false,
    canMoveAxis2: false,
    /** ASCOM EquatorialCoordinateType: 1 topocentric (JNow), 2 J2000 */
    eqSystem: 1,
    maxRate: null as number | null,
    rates: [[], []] as Array<Array<{ min: number; max: number }>>,
  };
  private movingAxes = new Set<number>();

  constructor(private t: AscomTransport) {}

  async connect(site?: SiteInfo) {
    await this.t.setProp('Connected', true);
    if (site) {
      // Some drivers (dwarfAlp among them) need the site for calibration / GoTo.
      await this.t.setProp('SiteLatitude', site.latDeg).catch(() => undefined);
      await this.t.setProp('SiteLongitude', site.lonDeg).catch(() => undefined);
      if (typeof site.elevationM === 'number') {
        await this.t.setProp('SiteElevation', site.elevationM).catch(() => undefined);
      }
    }
    const [canPark, canUnpark, canSync, canSetTracking, canSlewAsync, canSlew, eq, m0, m1] = await Promise.all([
      tryGet<boolean>(this.t, 'CanPark'),
      tryGet<boolean>(this.t, 'CanUnpark'),
      tryGet<boolean>(this.t, 'CanSync'),
      tryGet<boolean>(this.t, 'CanSetTracking'),
      tryGet<boolean>(this.t, 'CanSlewAsync'),
      tryGet<boolean>(this.t, 'CanSlew'),
      tryGet<number>(this.t, 'EquatorialSystem'),
      tryGet<boolean>(this.t, 'CanMoveAxis', [['Axis', 0]]),
      tryGet<boolean>(this.t, 'CanMoveAxis', [['Axis', 1]]),
    ]);
    this.caps.canPark = !!canPark;
    this.caps.canUnpark = !!canUnpark;
    this.caps.canSync = !!canSync;
    this.caps.canSetTracking = !!canSetTracking;
    this.caps.canSlewAsync = !!canSlewAsync;
    this.caps.canSlew = canSlew !== false;
    this.caps.canMoveAxis = !!m0;
    this.caps.canMoveAxis2 = !!m1;
    this.caps.eqSystem = eq === 2 ? 2 : 1;
    for (const axis of [0, 1]) {
      if (!(axis === 0 ? this.caps.canMoveAxis : this.caps.canMoveAxis2)) continue;
      try {
        this.caps.rates[axis] = await this.t.axisRates(axis);
      } catch {
        this.caps.rates[axis] = [];
      }
    }
    const max = this.caps.rates[0].reduce((m, r) => Math.max(m, r.max), 0);
    this.caps.maxRate = max > 0 ? max : null;
  }

  async disconnect() {
    await this.t.setProp('Connected', false).catch(() => undefined);
    await this.t.close();
  }

  private toDevice(raH: number, dec: number) {
    return this.caps.eqSystem === 2 ? { raHours: raH, decDeg: dec } : j2000ToJNow(raH, dec);
  }

  async status(): Promise<MountStatus> {
    const [ra, dec, alt, az, tracking, slewing, atPark, pier] = await Promise.all([
      tryGet<number>(this.t, 'RightAscension'),
      tryGet<number>(this.t, 'Declination'),
      tryGet<number>(this.t, 'Altitude'),
      tryGet<number>(this.t, 'Azimuth'),
      tryGet<boolean>(this.t, 'Tracking'),
      tryGet<boolean>(this.t, 'Slewing'),
      tryGet<boolean>(this.t, 'AtPark'),
      tryGet<number>(this.t, 'SideOfPier'),
    ]);
    let raHours = num(ra);
    let decDeg = num(dec);
    if (raHours !== null && decDeg !== null && this.caps.eqSystem !== 2) {
      const j = jNowToJ2000(raHours, decDeg);
      raHours = j.raHours;
      decDeg = j.decDeg;
    }
    return {
      raHours: raHours === null ? null : normalizeHours(raHours),
      decDeg,
      altDeg: num(alt),
      azDeg: num(az),
      tracking: bool(tracking),
      slewing: !!slewing || this.movingAxes.size > 0,
      atPark: bool(atPark),
      canPark: this.caps.canPark,
      canUnpark: this.caps.canUnpark,
      canSync: this.caps.canSync,
      canSetTracking: this.caps.canSetTracking,
      canMoveAxis: this.caps.canMoveAxis,
      maxAxisRateDegPerSec: this.caps.maxRate,
      pierSide: pier === 0 ? 'east' : pier === 1 ? 'west' : null,
    };
  }

  async slewJ2000(raHours: number, decDeg: number) {
    if (!this.caps.canSlew && !this.caps.canSlewAsync) throw new EquipmentError('이 마운트는 좌표 이동(GoTo)을 지원하지 않습니다.');
    const atPark = await tryGet<boolean>(this.t, 'AtPark');
    if (atPark) throw new EquipmentError('마운트가 파킹 상태입니다. 먼저 파킹 해제하세요.');
    if (this.caps.canSetTracking) {
      const tracking = await tryGet<boolean>(this.t, 'Tracking');
      if (tracking === false) await this.t.setProp('Tracking', true).catch(() => undefined);
    }
    const c = this.toDevice(raHours, decDeg);
    const args: Array<[string, AscomParamValue]> = [
      ['RightAscension', normalizeHours(c.raHours)],
      ['Declination', c.decDeg],
    ];
    await this.t.call(this.caps.canSlewAsync ? 'SlewToCoordinatesAsync' : 'SlewToCoordinates', args);
  }

  async syncJ2000(raHours: number, decDeg: number) {
    if (!this.caps.canSync) throw new EquipmentError('이 마운트는 동기화(Sync)를 지원하지 않습니다.');
    const c = this.toDevice(raHours, decDeg);
    await this.t.call('SyncToCoordinates', [
      ['RightAscension', normalizeHours(c.raHours)],
      ['Declination', c.decDeg],
    ]);
  }

  async abort() {
    await this.move(null, 0).catch(() => undefined);
    await this.t.call('AbortSlew', []);
  }

  async setTracking(on: boolean) {
    if (!this.caps.canSetTracking) throw new EquipmentError('이 마운트는 추적 켜기/끄기를 지원하지 않습니다.');
    await this.t.setProp('Tracking', on);
  }

  async park() {
    if (!this.caps.canPark) throw new EquipmentError('이 마운트는 파킹을 지원하지 않습니다.');
    await this.t.call('Park', []);
  }

  async unpark() {
    if (!this.caps.canUnpark) throw new EquipmentError('이 마운트는 파킹 해제를 지원하지 않습니다.');
    await this.t.call('Unpark', []);
  }

  async move(dir: 'N' | 'S' | 'E' | 'W' | null, speed: number) {
    if (dir === null) {
      const axes = this.movingAxes.size ? [...this.movingAxes] : [0, 1];
      this.movingAxes.clear();
      for (const axis of axes) {
        await this.t.call('MoveAxis', [['Axis', axis], ['Rate', 0]]).catch(() => undefined);
      }
      return;
    }
    if (!this.caps.canMoveAxis) throw new EquipmentError('이 마운트는 방향키 이동(MoveAxis)을 지원하지 않습니다.');
    const axis = dir === 'N' || dir === 'S' ? 1 : 0;
    if (axis === 1 && !this.caps.canMoveAxis2) throw new EquipmentError('이 마운트는 적위축 이동을 지원하지 않습니다.');
    const ranges = this.caps.rates[axis].length ? this.caps.rates[axis] : this.caps.rates[0];
    const axisMax = ranges.reduce((m, r) => Math.max(m, r.max), 0) || this.caps.maxRate || 2;
    const wanted = Math.max(0.0005, Math.min(axisMax, axisMax * Math.max(0.01, Math.min(1, speed))));
    const rate = snapAxisRate(wanted, ranges);
    const signed = dir === 'N' || dir === 'E' ? rate : -rate;
    this.movingAxes.add(axis);
    await this.t.call('MoveAxis', [['Axis', axis], ['Rate', Number(signed.toFixed(5))]]);
  }
}

// ── Camera ─────────────────────────────────────────────────────────────────
const CAMERA_STATES: CameraStateName[] = ['idle', 'waiting', 'exposing', 'reading', 'downloading', 'error'];

export class AscomCamera implements CameraDriver {
  readonly kind = 'camera' as const;
  private info = {
    width: null as number | null,
    height: null as number | null,
    maxBin: 1,
    canAbort: false,
    canSetCcdTemp: false,
    gainMin: null as number | null,
    gainMax: null as number | null,
    gainNames: undefined as string[] | undefined,
    pixelSize: null as number | null,
    expMin: null as number | null,
    expMax: null as number | null,
    sensorType: null as number | null,
  };

  constructor(private t: AscomTransport) {}

  async connect() {
    await this.t.setProp('Connected', true);
    const [w, h, maxBin, canAbort, canSetT, gMin, gMax, gains, px, eMin, eMax, st] = await Promise.all([
      tryGet<number>(this.t, 'CameraXSize'),
      tryGet<number>(this.t, 'CameraYSize'),
      tryGet<number>(this.t, 'MaxBinX'),
      tryGet<boolean>(this.t, 'CanAbortExposure'),
      tryGet<boolean>(this.t, 'CanSetCCDTemperature'),
      tryGet<number>(this.t, 'GainMin'),
      tryGet<number>(this.t, 'GainMax'),
      tryGet<string[]>(this.t, 'Gains'),
      tryGet<number>(this.t, 'PixelSizeX'),
      tryGet<number>(this.t, 'ExposureMin'),
      tryGet<number>(this.t, 'ExposureMax'),
      tryGet<number>(this.t, 'SensorType'),
    ]);
    this.info = {
      width: num(w),
      height: num(h),
      maxBin: num(maxBin) ?? 1,
      canAbort: !!canAbort,
      canSetCcdTemp: !!canSetT,
      gainMin: num(gMin),
      gainMax: num(gMax),
      gainNames: Array.isArray(gains) && gains.length ? gains.map(String) : undefined,
      pixelSize: num(px),
      expMin: num(eMin),
      expMax: num(eMax),
      sensorType: num(st),
    };
  }

  async disconnect() {
    await this.t.setProp('Connected', false).catch(() => undefined);
    await this.t.close();
  }

  async status(): Promise<CameraStatus> {
    const [state, temp, cooler, gain, binX, pct] = await Promise.all([
      tryGet<number>(this.t, 'CameraState'),
      tryGet<number>(this.t, 'CCDTemperature'),
      tryGet<boolean>(this.t, 'CoolerOn'),
      tryGet<number>(this.t, 'Gain'),
      tryGet<number>(this.t, 'BinX'),
      tryGet<number>(this.t, 'PercentCompleted'),
    ]);
    return {
      state: CAMERA_STATES[num(state) ?? 0] ?? 'idle',
      ccdTempC: num(temp),
      coolerOn: bool(cooler),
      canSetCcdTemp: this.info.canSetCcdTemp,
      gain: num(gain),
      gainMin: this.info.gainMin,
      gainMax: this.info.gainMax,
      gainNames: this.info.gainNames,
      binX: num(binX) ?? 1,
      maxBin: this.info.maxBin,
      widthPx: this.info.width,
      heightPx: this.info.height,
      pixelSizeUm: this.info.pixelSize,
      exposureMinSec: this.info.expMin,
      exposureMaxSec: this.info.expMax,
      sensorType: this.info.sensorType,
      percentCompleted: num(pct),
      canAbort: this.info.canAbort,
    };
  }

  async startExposure(req: ExposureRequest) {
    const bin = Math.max(1, Math.min(this.info.maxBin, Math.round(req.bin ?? 1)));
    await this.t.setProp('BinX', bin).catch(() => undefined);
    await this.t.setProp('BinY', bin).catch(() => undefined);
    if (this.info.width && this.info.height) {
      await this.t.setProp('StartX', 0).catch(() => undefined);
      await this.t.setProp('StartY', 0).catch(() => undefined);
      await this.t.setProp('NumX', Math.floor(this.info.width / bin)).catch(() => undefined);
      await this.t.setProp('NumY', Math.floor(this.info.height / bin)).catch(() => undefined);
    }
    if (typeof req.gain === 'number' && Number.isFinite(req.gain)) {
      const { gainMin, gainMax, gainNames } = this.info;
      if (gainNames) {
        // Gains-list mode: Gain is an index into Gains.
        await this.t.setProp('Gain', Math.max(0, Math.min(gainNames.length - 1, Math.round(req.gain))));
      } else if (gainMin !== null && gainMax !== null) {
        await this.t.setProp('Gain', Math.max(gainMin, Math.min(gainMax, Math.round(req.gain))));
      }
      // No gain range or list: the camera has no settable gain (e.g. a DSLR) — skip it.
    }
    let duration = req.durationSec;
    if (this.info.expMin !== null && duration < this.info.expMin) duration = this.info.expMin;
    if (this.info.expMax !== null && this.info.expMax > 0 && duration > this.info.expMax) {
      throw new EquipmentError(`이 카메라의 최대 노출 시간은 ${this.info.expMax}초입니다.`);
    }
    await this.t.call('StartExposure', [
      ['Duration', duration],
      ['Light', req.light],
    ]);
  }

  async abortExposure() {
    await this.t.call('AbortExposure', []);
  }

  async imageReady() {
    return (await this.t.get('ImageReady')) === true;
  }

  readFrame() {
    return this.t.readImage();
  }

  async setCooler(on: boolean, targetC?: number | null) {
    if (on && typeof targetC === 'number' && this.info.canSetCcdTemp) {
      await this.t.setProp('SetCCDTemperature', targetC);
    }
    await this.t.setProp('CoolerOn', on);
  }
}

// ── Focuser ────────────────────────────────────────────────────────────────
export class AscomFocuser implements FocuserDriver {
  readonly kind = 'focuser' as const;
  private absolute = true;
  private maxStep: number | null = null;

  constructor(private t: AscomTransport) {}

  async connect() {
    await this.t.setProp('Connected', true);
    const [abs, max] = await Promise.all([tryGet<boolean>(this.t, 'Absolute'), tryGet<number>(this.t, 'MaxStep')]);
    this.absolute = abs !== false;
    this.maxStep = num(max);
  }

  async disconnect() {
    await this.t.setProp('Connected', false).catch(() => undefined);
    await this.t.close();
  }

  async status(): Promise<FocuserStatus> {
    const [pos, moving, temp] = await Promise.all([
      this.absolute ? tryGet<number>(this.t, 'Position') : Promise.resolve(null),
      tryGet<boolean>(this.t, 'IsMoving'),
      tryGet<number>(this.t, 'Temperature'),
    ]);
    return { position: num(pos), isMoving: !!moving, tempC: num(temp), maxStep: this.maxStep, absolute: this.absolute };
  }

  async moveTo(position: number) {
    if (!this.absolute) throw new EquipmentError('상대 이동식 포커서입니다. +/- 이동을 사용하세요.');
    const p = Math.max(0, Math.round(this.maxStep ? Math.min(this.maxStep, position) : position));
    await this.t.call('Move', [['Position', p]]);
  }

  async moveBy(steps: number) {
    if (this.absolute) {
      const cur = num(await this.t.get('Position'));
      if (cur === null) throw new EquipmentError('포커서 위치를 읽지 못했습니다.');
      await this.moveTo(cur + steps);
    } else {
      await this.t.call('Move', [['Position', Math.round(steps)]]);
    }
  }

  async halt() {
    await this.t.call('Halt', []);
  }
}

// ── Filter wheel ───────────────────────────────────────────────────────────
export class AscomFilterWheel implements FilterWheelDriver {
  readonly kind = 'filterwheel' as const;
  constructor(private t: AscomTransport) {}

  async connect() {
    await this.t.setProp('Connected', true);
  }

  async disconnect() {
    await this.t.setProp('Connected', false).catch(() => undefined);
    await this.t.close();
  }

  async status(): Promise<FilterWheelStatus> {
    const [names, pos] = await Promise.all([tryGet<string[]>(this.t, 'Names'), tryGet<number>(this.t, 'Position')]);
    return { names: Array.isArray(names) ? names.map(String) : [], position: num(pos) ?? -1 };
  }

  async setPosition(index: number) {
    const names = await tryGet<string[]>(this.t, 'Names');
    const count = Array.isArray(names) ? names.length : 0;
    const i = Math.round(index);
    if (i < 0 || (count > 0 && i >= count)) throw new EquipmentError('필터 번호가 범위를 벗어났습니다.');
    await this.t.setProp('Position', i);
  }
}
