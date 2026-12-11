import crypto from 'crypto';
import { EventEmitter } from 'events';
import net from 'net';
import WebSocket from 'ws';
import {
  DWARF_CMD,
  DWARF_MODELS,
  DecodedWsPacket,
  DwarfExposureMode,
  DwarfGeneralSubMode,
  DwarfModelKey,
  DwarfModelProfile,
  DwarfShootingModeKey,
  MESSAGE_TYPE,
  MODULE_ID,
  PARAM_ID,
  SOLAR_SYSTEM_TARGET,
  decodeWireFields,
  decodeWsPacket,
  encodeReqAstroAutoFocus,
  encodeReqCaptureDarkFrameWithParam,
  encodeReqCaptureRawLiveStacking,
  encodeReqCaptureWideRawLiveStacking,
  encodeReqEnterCamera,
  encodeReqGotoDso,
  encodeReqGotoSolarSystem,
  encodeReqManualSingleStepFocus,
  encodeReqMotorGetPosition,
  encodeReqMotorReset,
  encodeReqMotorRunTo,
  encodeReqMotorServiceJoystick,
  encodeReqMotorStop,
  encodeReqOneClickGotoDso,
  encodeReqOneClickGotoSolarSystem,
  encodeReqOpenCamera,
  encodeReqSetExposureOrGain,
  encodeReqSetGeneralIntParam,
  encodeReqSetLocation,
  encodeReqSetMasterLock,
  encodeReqSetPreviewQuality,
  encodeReqSetTime,
  encodeReqSetTimezone,
  encodeReqSingleInt,
  encodeReqStartCalibration,
  encodeReqStartEqSolving,
  encodeReqSwitchShootingMode,
  encodeReqSwitchShootingTech,
  encodeWsPacket,
  fieldMap,
  resolveModelFromDeviceInfo,
  toBuf,
  toInt,
  toNumber,
  toStr,
  translateDwarfError,
} from './dwarfProtocol.js';

export type DwarfConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'occupied'
  | 'error';

export interface DwarfLogEntry {
  id: number;
  ts: number;
  level: 'info' | 'ok' | 'warn' | 'error';
  message: string;
}

export interface DwarfDarkFrameItem {
  exp: string;
  gain: string;
  bin: string;
  tempC: number | null;
}

export interface DwarfAlbumItem {
  id: string;
  fileName: string;
  title: string;
  mediaType: 'image' | 'fits';
  thumbnailUrl?: string;
  downloadUrl?: string;
  sizeBytes?: number;
  capturedAt?: number;
  simulated?: boolean;
  /** Album media type (DWARF: 0 photo, 1 video, 3 timelapse, 4 astro stack, 5 burst, 7 dark). */
  albumMediaType?: number;
}

export interface DwarfTelemetrySnapshot {
  connectionState: DwarfConnectionState;
  isSimulated: boolean;
  host: string | null;
  deviceName: string | null;
  deviceId: number | null;
  modelKey: DwarfModelKey | null;
  modelName: string | null;
  filters: DwarfModelProfile['filters'];
  exposures: Array<{ index: number; name: string; seconds: number }>;
  gains: Array<{ index: number; name: string; value: number }>;
  wideExposures: Array<{ index: number; name: string; seconds: number }>;
  wideGains: Array<{ index: number; name: string; value: number }>;
  wideAstro: boolean;
  fovWidthDeg: number;
  fovHeightDeg: number;
  wideFovWidthDeg: number;
  wideFovHeightDeg: number;

  batteryPct: number | null;
  chargingState: number | null;
  temperatureC: number | null;
  cmosTempTeleC: number | null;
  cmosTempWideC: number | null;
  sdAvailableMb: number | null;
  sdTotalMb: number | null;
  storageSource: 'emmc' | 'sdcard' | 'deviceInfo' | 'sim' | 'unknown';
  bodyMode: 'eq' | 'azi' | 'unknown';
  shootingMode: number | null;
  activeMode: DwarfShootingModeKey;
  generalSubMode: DwarfGeneralSubMode;
  isRecording: boolean;
  isBursting: boolean;
  isTimelapsing: boolean;
  starTrailDurationMin: number;
  timelapseIntervalSec: number;
  timelapseCount: number;

  rotationDeg: number | null;
  pitchDeg: number | null;
  rotationLocked: boolean;
  rotationErrorCode: number | null;
  pitchErrorCode: number | null;
  focusPosition: number | null;
  focusMoving: boolean;
  motorBusy: boolean;

  pointingRaHours: number | null;
  pointingDecDeg: number | null;
  pointingSource: 'sim' | 'goto' | 'motor' | 'sync' | 'fallback' | 'unknown';
  isSynced: boolean;
  syncedTargetName: string | null;
  syncedRaHours: number | null;
  syncedDecDeg: number | null;
  syncedAt: number | null;
  gotoStartRaHours: number | null;
  gotoStartDecDeg: number | null;
  gotoTargetRaHours: number | null;
  gotoTargetDecDeg: number | null;
  gotoProgress: number | null;

  calibrationState: number; // 0 idle, 1 running, 2 stopping, 3 stopped, 4 plate solving
  calibrationAzi: number | null;
  calibrationAlt: number | null;
  eqSolvingState: number; // 0 idle, 1 running, 2 stopping, 3 stopped
  eqAziErrDeg: number | null;
  eqAltErrDeg: number | null;
  autofocusState: number; // 0 idle, 1 running, 2 stopping, 3 stopped
  gotoState: number; // 0 idle, 1 running, 2 stopping, 3 stopped, 4 plate solving
  oneClickGotoActive: boolean;
  oneClickGotoPhase: string | null;
  trackingState: number; // 0 idle, 1 running, 2 stopping, 3 stopped
  captureState: number; // 0 idle, 1 running, 2 stopping, 3 stopped
  activeCaptureChannel: 'tele' | 'wide' | null;
  captureWarningCode: number | null;
  captureWarningMessage: string | null;
  darkCaptureState: number;
  darkProgressPct: number | null;
  darkRemainingSec: number | null;

  rgbLightOn: boolean | null;
  powerIndOn: boolean | null;
  hostLock: boolean | null;
  hostSlaveMode: number | null;

  activeTargetName: string | null;
  stackedCount: number;
  currentFrameCount: number;
  totalFrameCount: number;
  lastCaptureParams: {
    exposureName: string;
    expMode: DwarfExposureMode;
    gain: number;
    filterKey: string;
    stackCount: number;
    binning?: '1x1' | '2x2';
    stackFormat?: 'fits' | 'tiff';
  } | null;
  lastWideCaptureParams: {
    exposureName: string;
    expMode: DwarfExposureMode;
    gain: number;
    stackCount: number;
  } | null;

  darkFramesTele: DwarfDarkFrameItem[];
  darkFramesWide: DwarfDarkFrameItem[];

  preparedAt: number | null;
  lastPacketAt: number | null;
  lastError: string | null;
  logs: DwarfLogEntry[];
}

export class DwarfValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export class DwarfCommandError extends Error {
  code?: number;
  statusCode: number;
  constructor(message: string, code?: number, statusCode = 502) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

function isPrivateOrLoopbackIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  // Block unspecified (0.0.0.0) and cloud metadata (169.254.169.254)
  if (a === 0 || ip === '169.254.169.254') return false;
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local (excluding .169.254)
  return false;
}

export function validateDwarfHost(rawHost: unknown): string {
  if (typeof rawHost !== 'string') {
    throw new DwarfValidationError('망원경 IP 또는 호스트 주소를 입력해 주세요.');
  }
  const host = rawHost.trim();
  if (!host || host.length > 128) {
    throw new DwarfValidationError('올바른 망원경 IP 주소(예: 192.168.88.1)를 입력해 주세요.');
  }
  if (/[:/?#@\s\\]/.test(host)) {
    throw new DwarfValidationError('포트나 경로 없이 순수 IP 주소 또는 .local 호스트명만 입력해 주세요.');
  }
  if (host.toLowerCase() === 'localhost') {
    return 'localhost';
  }
  if (net.isIPv4(host)) {
    if (!isPrivateOrLoopbackIpv4(host)) {
      throw new DwarfValidationError(
        '보안상 로컬 네트워크(192.168.x.x, 10.x.x.x, 172.16-31.x.x) 또는 로컬 테스트 주소만 연결할 수 있습니다.'
      );
    }
    return host;
  }
  if (/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.local$/i.test(host)) {
    return host;
  }
  throw new DwarfValidationError(
    '유효한 로컬 IPv4 주소(예: 192.168.88.1) 또는 .local 호스트명을 입력해 주세요.'
  );
}

interface PendingWaiter {
  cmds: number[];
  match?: (pkt: DecodedWsPacket) => boolean;
  resolve: (pkt: DecodedWsPacket) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

function toUint64(val: Buffer | number | bigint | undefined): bigint | null {
  if (typeof val === 'bigint') return BigInt.asUintN(64, val);
  if (typeof val === 'number' && Number.isFinite(val)) {
    return BigInt.asUintN(64, BigInt(Math.trunc(val)));
  }
  return null;
}

const API_PORT = 8082;
const WS_PORT = 9900;
const STREAM_PORT = 8092;
const STREAM_RTSP_PORT = 554;
const CLOSE_DEVICE_OCCUPIED = 4409;
const MAX_LOGS = 60;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function getLstDeg(timestampMs: number, lonDeg: number): number {
  const jd = timestampMs / 86400000 + 2440587.5;
  const d = jd - 2451545.0;
  const gmst = 280.46061837 + 360.98564736629 * d;
  return (((gmst + lonDeg) % 360) + 360) % 360;
}

function horizontalToEquatorialHours(
  altDeg: number,
  azDeg: number,
  lstDeg: number,
  latDeg: number
): { raHours: number; decDeg: number } {
  const altRad = altDeg * DEG2RAD;
  const azRad = azDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;
  const sinDec =
    Math.sin(altRad) * Math.sin(latRad) +
    Math.cos(altRad) * Math.cos(latRad) * Math.cos(azRad);
  const decRad = Math.asin(Math.max(-1, Math.min(1, sinDec)));
  const y = -Math.sin(azRad) * Math.cos(altRad);
  const x =
    Math.sin(altRad) * Math.cos(latRad) -
    Math.cos(altRad) * Math.sin(latRad) * Math.cos(azRad);
  const haDeg = Math.atan2(y, x) * RAD2DEG;
  const raDeg = (((lstDeg - haDeg) % 360) + 360) % 360;
  return {
    raHours: raDeg / 15,
    decDeg: decRad * RAD2DEG,
  };
}

function equatorialHoursToHorizontal(
  raHours: number,
  decDeg: number,
  lstDeg: number,
  latDeg: number
): { altDeg: number; azDeg: number } {
  const raDeg = raHours * 15;
  const haRad = (lstDeg - raDeg) * DEG2RAD;
  const decRad = decDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;
  const sinAlt =
    Math.sin(decRad) * Math.sin(latRad) +
    Math.cos(decRad) * Math.cos(latRad) * Math.cos(haRad);
  const altRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const y = -Math.sin(haRad) * Math.cos(decRad);
  const x =
    Math.sin(decRad) * Math.cos(latRad) -
    Math.cos(decRad) * Math.sin(latRad) * Math.cos(haRad);
  return {
    altDeg: altRad * RAD2DEG,
    azDeg: ((Math.atan2(y, x) * RAD2DEG) + 360) % 360,
  };
}

function slerpEquatorialHours(
  ra1Hours: number,
  dec1Deg: number,
  ra2Hours: number,
  dec2Deg: number,
  t: number
): { raHours: number; decDeg: number } {
  const clamped = Math.max(0, Math.min(1, t));
  const a1 = ra1Hours * 15 * DEG2RAD;
  const d1 = dec1Deg * DEG2RAD;
  const a2 = ra2Hours * 15 * DEG2RAD;
  const d2 = dec2Deg * DEG2RAD;
  const v1 = [Math.cos(d1) * Math.cos(a1), Math.cos(d1) * Math.sin(a1), Math.sin(d1)];
  const v2 = [Math.cos(d2) * Math.cos(a2), Math.cos(d2) * Math.sin(a2), Math.sin(d2)];
  const dot = Math.max(-1, Math.min(1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]));
  const omega = Math.acos(dot);
  let x: number;
  let y: number;
  let z: number;
  if (omega > 1e-4) {
    const sinO = Math.sin(omega);
    const w1 = Math.sin((1 - clamped) * omega) / sinO;
    const w2 = Math.sin(clamped * omega) / sinO;
    x = w1 * v1[0] + w2 * v2[0];
    y = w1 * v1[1] + w2 * v2[1];
    z = w1 * v1[2] + w2 * v2[2];
  } else {
    x = v1[0] * (1 - clamped) + v2[0] * clamped;
    y = v1[1] * (1 - clamped) + v2[1] * clamped;
    z = v1[2] * (1 - clamped) + v2[2] * clamped;
  }
  const len = Math.hypot(x, y, z) || 1;
  const raDeg = ((Math.atan2(y / len, x / len) * RAD2DEG) + 360) % 360;
  const decDeg = Math.asin(Math.max(-1, Math.min(1, z / len))) * RAD2DEG;
  return { raHours: raDeg / 15, decDeg };
}

function pitchToAltitudeDeg(pitchDeg: number): number {
  // Clamp mechanical pitch into usable sky altitude [-5, 89.5]
  if (pitchDeg <= 90) return Math.max(-5, Math.min(89.5, pitchDeg));
  if (pitchDeg <= 180) return Math.max(-5, Math.min(89.5, 180 - pitchDeg));
  return 45;
}

/** UTC offset (hours, DST-aware) of an IANA zone at `atMs`; falls back to the host zone. */
function utcOffsetHoursForZone(timeZone: string, atMs: number): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(atMs));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    const wholeSecondMs = Math.floor(atMs / 1000) * 1000;
    const offsetHours = (asUtc - wholeSecondMs) / 3_600_000;
    if (Number.isFinite(offsetHours) && Math.abs(offsetHours) <= 14) {
      return Math.round(offsetHours * 4) / 4;
    }
  } catch {
    // invalid zone name — fall through
  }
  return -new Date(atMs).getTimezoneOffset() / 60;
}

function wrapDeg360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function shortestSignedDegDiff(fromDeg: number, toDeg: number): number {
  let diff = ((toDeg - fromDeg + 180) % 360 + 360) % 360 - 180;
  if (diff <= -180) diff += 360;
  return diff;
}

export class DwarfScopeManager extends EventEmitter {
  private ws: WebSocket | null = null;
  private pendingWs: WebSocket | null = null;
  private disconnectRequested = false;
  private pingTimer: NodeJS.Timeout | null = null;
  private joystickTimer: NodeJS.Timeout | null = null;
  private joystickStreamTimer: NodeJS.Timeout | null = null;
  private joystickPositionQueryTimer: NodeJS.Timeout | null = null;
  private joystickGen = 0;
  private lastJoystickErrLogAt = 0;
  private activeJoystickVector: { angleDeg: number; length: number; updatedAt: number } | null = null;
  private focusStreamWatchdog: NodeJS.Timeout | null = null;
  private activeFocusDirection: 'near' | 'far' | null = null;
  private focusCancelToken = 0;
  private focusOpPromise: Promise<void> | null = null;
  private cameraOpenInFlight: Map<'tele' | 'wide', Promise<void>> = new Map();
  private cameraOpenedAt: { tele: number; wide: number } = { tele: 0, wide: 0 };
  private cameraSessionEnteredAt = 0;
  private lastConnectParams: {
    host: string;
    modelOverride?: DwarfModelKey;
    simulate?: boolean;
    lat?: number;
    lon?: number;
    fallbackRaHours?: number;
    fallbackDecDeg?: number;
    teleParams?: {
      exposure?: string;
      expMode?: DwarfExposureMode;
      gain?: number;
      filterKey?: string;
      stackCount?: number;
      binning?: '1x1' | '2x2';
      stackFormat?: 'fits' | 'tiff';
    };
    wideParams?: {
      exposure?: string;
      expMode?: DwarfExposureMode;
      gain?: number;
      stackCount?: number;
    };
  } | null = null;
  private pendingInitTeleParams: {
    exposure?: string;
    expMode?: DwarfExposureMode;
    gain?: number;
    filterKey?: string;
    stackCount?: number;
    binning?: '1x1' | '2x2';
    stackFormat?: 'fits' | 'tiff';
  } | null = null;
  private pendingInitWideParams: {
    exposure?: string;
    expMode?: DwarfExposureMode;
    gain?: number;
    stackCount?: number;
  } | null = null;
  private simMode = false;
  private simTelemetryTimer: NodeJS.Timeout | null = null;
  private simTimers: Set<NodeJS.Timeout> = new Set();
  private simCaptureTimer: NodeJS.Timeout | null = null;
  private simDarkTimer: NodeJS.Timeout | null = null;
  private simGotoTimer: NodeJS.Timeout | null = null;
  private realGotoTimer: NodeJS.Timeout | null = null;
  private realGotoStartedAt = 0;
  private realMotorPollCounter = 0;
  /** Learned real/nominal joystick speed ratio per length tier (0.2 / 0.45 / 0.75). */
  private joystickSpeedScale: [number, number, number] = [1, 1, 1];
  /** Tiers whose speed scale has been measured at least once (closed loop on the pitch axis). */
  private joystickSpeedLearned: [boolean, boolean, boolean] = [false, false, false];
  /** User's frame goal for the running live-stacking session (firmware resets its own count to 999). */
  private captureGoal: number | null = null;
  private captureAutoStopSent = false;
  private captureRunningConfirmed = false;
  /** In-flight motor position query, shared so overlapping polls don't cross-match replies. */
  private motorPositionQuery: Promise<{ rotationDeg: number | null; pitchDeg: number | null }> | null = null;
  private syncedSlewToken = 0;
  private syncAzOffsetDeg = 0;
  private syncAltOffsetDeg = 0;
  private virtualPointingAzDeg: number | null = null;
  private virtualPointingAltDeg: number | null = null;
  private observerLat = 37.5665;
  private observerLon = 126.978;
  private clientId: string = DWARF_MODELS.dwarfmini.clientId;
  private model: DwarfModelProfile = DWARF_MODELS.dwarfmini;
  private waiters: Set<PendingWaiter> = new Set();
  private logSeq = 1;

  private state: DwarfTelemetrySnapshot = this.createInitialSnapshot();

  private createInitialSnapshot(): DwarfTelemetrySnapshot {
    const def = DWARF_MODELS.dwarfmini;
    return {
      connectionState: 'disconnected',
      isSimulated: false,
      host: null,
      deviceName: null,
      deviceId: null,
      modelKey: null,
      modelName: null,
      filters: def.filters,
      exposures: def.exposures,
      gains: def.gains,
      wideExposures: def.wideExposures,
      wideGains: def.wideGains,
      wideAstro: def.wideAstro,
      fovWidthDeg: def.fovWidthDeg,
      fovHeightDeg: def.fovHeightDeg,
      wideFovWidthDeg: def.wideFovWidthDeg,
      wideFovHeightDeg: def.wideFovHeightDeg,
      batteryPct: null,
      chargingState: null,
      temperatureC: null,
      cmosTempTeleC: null,
      cmosTempWideC: null,
      sdAvailableMb: null,
      sdTotalMb: null,
      storageSource: 'unknown',
      bodyMode: 'unknown',
      shootingMode: null,
      activeMode: 'deep_sky',
      generalSubMode: 'photo',
      isRecording: false,
      isBursting: false,
      isTimelapsing: false,
      starTrailDurationMin: 120,
      timelapseIntervalSec: 5,
      timelapseCount: 100,
      rotationDeg: null,
      pitchDeg: null,
      rotationLocked: false,
      rotationErrorCode: null,
      pitchErrorCode: null,
      focusPosition: null,
      focusMoving: false,
      motorBusy: false,
      pointingRaHours: null,
      pointingDecDeg: null,
      pointingSource: 'unknown',
      isSynced: false,
      syncedTargetName: null,
      syncedRaHours: null,
      syncedDecDeg: null,
      syncedAt: null,
      gotoStartRaHours: null,
      gotoStartDecDeg: null,
      gotoTargetRaHours: null,
      gotoTargetDecDeg: null,
      gotoProgress: null,
      calibrationState: 0,
      calibrationAzi: null,
      calibrationAlt: null,
      eqSolvingState: 0,
      eqAziErrDeg: null,
      eqAltErrDeg: null,
      autofocusState: 0,
      gotoState: 0,
      oneClickGotoActive: false,
      oneClickGotoPhase: null,
      trackingState: 0,
      captureState: 0,
      activeCaptureChannel: null,
      captureWarningCode: null,
      captureWarningMessage: null,
      darkCaptureState: 0,
      darkProgressPct: null,
      darkRemainingSec: null,
      rgbLightOn: null,
      powerIndOn: null,
      hostLock: null,
      hostSlaveMode: null,
      activeTargetName: null,
      stackedCount: 0,
      currentFrameCount: 0,
      totalFrameCount: 0,
      lastCaptureParams: null,
      lastWideCaptureParams: null,
      darkFramesTele: [],
      darkFramesWide: [],
      preparedAt: null,
      lastPacketAt: null,
      lastError: null,
      logs: [],
    };
  }

  public getSnapshot(): DwarfTelemetrySnapshot {
    return {
      ...this.state,
      logs: [...this.state.logs],
      darkFramesTele: [...this.state.darkFramesTele],
      darkFramesWide: [...this.state.darkFramesWide],
    };
  }

  /** Live-stream diagnostics from the RTSP hub (server.ts). */
  public logStreamEvent(level: DwarfLogEntry['level'], message: string): void {
    if (this.state.connectionState !== 'connected' || this.simMode) return;
    this.pushLog(level, message);
    this.emitStatus();
  }

  private pushLog(level: DwarfLogEntry['level'], message: string): void {
    const entry: DwarfLogEntry = {
      id: this.logSeq++,
      ts: Date.now(),
      level,
      message,
    };
    this.state.logs = [entry, ...this.state.logs].slice(0, MAX_LOGS);
    this.emitStatus();
  }

  private emitStatus(): void {
    this.emit('status', this.getSnapshot());
  }

  private normalizeStorageMb(raw: unknown, keyHint = ''): number | null {
    const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
    if (!Number.isFinite(num) || num <= 0) return null;
    if (num > 5_000_000_000) return Math.round(num / (1024 * 1024)); // bytes -> MB
    if (num > 500_000) return Math.round(num / 1024); // KB -> MB
    if (/gb/i.test(keyHint) && num <= 2048) return Math.round(num * 1024);
    return Math.round(num);
  }

  /**
   * DWARF firmware StorageInfo (15203 & 16405) reports available_size / total_size in GB
   * (e.g. 54 / 64 on DWARF mini 64GB eMMC), whereas some builds report MB.
   * When total <= 2048, values are unambiguously in GB and converted to canonical MB.
   */
  private normalizeFirmwareStoragePairMb(
    availRaw: number,
    totalRaw: number
  ): { availMb: number; totalMb: number } | null {
    if (!Number.isFinite(totalRaw) || totalRaw <= 0) return null;
    const availSafe = Number.isFinite(availRaw) && availRaw >= 0 ? availRaw : 0;
    if (totalRaw <= 2048) {
      return {
        availMb: Math.round(availSafe * 1024),
        totalMb: Math.round(totalRaw * 1024),
      };
    }
    return {
      availMb: Math.round(availSafe),
      totalMb: Math.round(totalRaw),
    };
  }

  private applyStorageFromInfoObject(info: Record<string, unknown> | null): boolean {
    if (!info) return false;
    const flatCandidates: Record<string, unknown> = { ...info };
    for (const nestedKey of ['sdCardInfo', 'sdcardInfo', 'storage', 'storageInfo', 'emmcInfo']) {
      const nested = info[nestedKey];
      if (nested && typeof nested === 'object') {
        Object.assign(flatCandidates, nested as Record<string, unknown>);
      }
    }
    const availKeys = [
      'sdAvailableMb',
      'availableSize',
      'availableSpace',
      'sdAvailableSize',
      'sdAvailable',
      'freeSize',
      'freeSpace',
      'emmcAvailable',
      'emmcFree',
      'availSize',
    ];
    const totalKeys = [
      'sdTotalMb',
      'totalSize',
      'totalSpace',
      'sdTotalSize',
      'sdTotal',
      'capacity',
      'emmcTotal',
    ];
    let availMb: number | null = null;
    let totalMb: number | null = null;
    for (const k of availKeys) {
      if (k in flatCandidates) {
        const v = this.normalizeStorageMb(flatCandidates[k], k);
        if (v !== null) {
          availMb = v;
          break;
        }
      }
    }
    for (const k of totalKeys) {
      if (k in flatCandidates) {
        const v = this.normalizeStorageMb(flatCandidates[k], k);
        if (v !== null) {
          totalMb = v;
          break;
        }
      }
    }
    if (totalMb !== null && totalMb > 0) {
      this.state.sdTotalMb = totalMb;
      this.state.sdAvailableMb = availMb ?? this.state.sdAvailableMb;
      this.state.storageSource = 'deviceInfo';
      return true;
    }
    return false;
  }

  private async fetchDeviceInfo(host: string): Promise<Record<string, unknown> | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const resp = await fetch(`http://${host}:${API_PORT}/deviceInfo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const json = (await resp.json()) as { data?: Record<string, unknown> };
      return json?.data ?? null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchSdCardHttpInfo(host: string): Promise<void> {
    for (const endpoint of ['/sdCardInfo', '/getSdCardInfo', '/getStorageInfo']) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      try {
        const resp = await fetch(`http://${host}:${API_PORT}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
          signal: controller.signal,
        });
        if (!resp.ok) continue;
        const json = (await resp.json()) as { data?: Record<string, unknown> } & Record<string, unknown>;
        const candidate = (json?.data && typeof json.data === 'object' ? json.data : json) as Record<
          string,
          unknown
        >;
        if (this.applyStorageFromInfoObject(candidate)) {
          this.emitStatus();
          return;
        }
      } catch {
        // optional endpoint
      } finally {
        clearTimeout(timer);
      }
    }
  }

  private scheduleSimTimer(fn: () => void, delayMs: number): NodeJS.Timeout {
    const t = setTimeout(() => {
      this.simTimers.delete(t);
      if (this.simMode && this.state.connectionState === 'connected') {
        fn();
      }
    }, delayMs);
    this.simTimers.add(t);
    return t;
  }

  private clearSimTimers(): void {
    if (this.simTelemetryTimer) {
      clearInterval(this.simTelemetryTimer);
      this.simTelemetryTimer = null;
    }
    if (this.simCaptureTimer) {
      clearInterval(this.simCaptureTimer);
      this.simCaptureTimer = null;
    }
    if (this.simDarkTimer) {
      clearInterval(this.simDarkTimer);
      this.simDarkTimer = null;
    }
    if (this.simGotoTimer) {
      clearInterval(this.simGotoTimer);
      this.simGotoTimer = null;
    }
    if (this.realGotoTimer) {
      clearInterval(this.realGotoTimer);
      this.realGotoTimer = null;
    }
    for (const t of this.simTimers) {
      clearTimeout(t);
    }
    this.simTimers.clear();
  }

  private stopGotoTimers(): void {
    this.syncedSlewToken += 1;
    if (this.simGotoTimer) {
      clearInterval(this.simGotoTimer);
      this.simGotoTimer = null;
    }
    if (this.realGotoTimer) {
      clearInterval(this.realGotoTimer);
      this.realGotoTimer = null;
    }
  }

  private syncPointingFromMotorOrFallback(
    sourceHint?: 'sim' | 'goto' | 'motor' | 'sync' | 'fallback'
  ): void {
    if (this.state.gotoState === 1 || this.state.gotoState === 4) return;
    // While the scope tracks a GoTo target, the target coordinates are the best pointing we
    // have. Raw motor angles are not sky az/alt (e.g. DWARF 3 zenith is pitch ≈172.5°, and the
    // mini's angles are unknown — dwarf-relay), so a motor poll used to yank the chart reticle
    // away from the tracked target.
    if (
      this.state.trackingState === 1 &&
      this.state.pointingSource === 'goto' &&
      this.state.gotoTargetRaHours !== null &&
      this.state.gotoTargetDecDeg !== null &&
      sourceHint !== 'sim'
    ) {
      return;
    }
    if (this.state.rotationDeg !== null && this.state.pitchDeg !== null) {
      const lst = getLstDeg(Date.now(), this.observerLon);
      const rawAlt = pitchToAltitudeDeg(this.state.pitchDeg);
      const az = this.state.isSynced
        ? wrapDeg360(this.state.rotationDeg + this.syncAzOffsetDeg)
        : this.state.rotationDeg;
      const alt = this.state.isSynced
        ? Math.max(-5, Math.min(89.5, rawAlt + this.syncAltOffsetDeg))
        : rawAlt;
      const eq = horizontalToEquatorialHours(alt, az, lst, this.observerLat);
      this.state.pointingRaHours = Number(eq.raHours.toFixed(5));
      this.state.pointingDecDeg = Number(eq.decDeg.toFixed(4));
      this.state.pointingSource =
        sourceHint ?? (this.state.isSynced ? 'sync' : this.simMode ? 'sim' : 'motor');
    } else if (
      this.state.isSynced &&
      this.virtualPointingAzDeg !== null &&
      this.virtualPointingAltDeg !== null
    ) {
      const lst = getLstDeg(Date.now(), this.observerLon);
      const alt =
        this.state.pitchDeg !== null
          ? Math.max(
              -5,
              Math.min(89.5, pitchToAltitudeDeg(this.state.pitchDeg) + this.syncAltOffsetDeg)
            )
          : this.virtualPointingAltDeg;
      const az = this.virtualPointingAzDeg;
      const eq = horizontalToEquatorialHours(alt, az, lst, this.observerLat);
      this.state.pointingRaHours = Number(eq.raHours.toFixed(5));
      this.state.pointingDecDeg = Number(eq.decDeg.toFixed(4));
      this.state.pointingSource = sourceHint ?? 'sync';
    } else if (this.state.pointingRaHours === null || this.state.pointingDecDeg === null) {
      const lst = getLstDeg(Date.now(), this.observerLon);
      const alt = this.state.pitchDeg !== null ? pitchToAltitudeDeg(this.state.pitchDeg) : 45;
      const eq = horizontalToEquatorialHours(alt, 180, lst, this.observerLat);
      this.state.pointingRaHours = Number(eq.raHours.toFixed(5));
      this.state.pointingDecDeg = Number(eq.decDeg.toFixed(4));
      this.state.pointingSource = 'fallback';
    }
  }

  private resolveTeleParamsForModel(override?: {
    exposure?: string;
    expMode?: DwarfExposureMode;
    gain?: number;
    filterKey?: string;
    stackCount?: number;
    binning?: '1x1' | '2x2';
    stackFormat?: 'fits' | 'tiff';
  } | null): {
    exposure: string;
    expMode: DwarfExposureMode;
    gain: number;
    filterKey: string;
    stackCount: number;
    binning: '1x1' | '2x2';
    stackFormat: 'fits' | 'tiff';
  } {
    const reqExp = override?.exposure ? String(override.exposure).trim() : '';
    const expOpt =
      this.model.exposures.find((e) => e.name === reqExp) ??
      this.model.exposures.find((e) => e.name === '1') ??
      this.model.exposures[0];
    const expMode: DwarfExposureMode = override?.expMode === 'manual' ? 'manual' : 'auto';
    const reqGain = typeof override?.gain === 'number' && Number.isFinite(override.gain) ? override.gain : 80;
    const gainOpt =
      this.model.gains.find((g) => g.value === reqGain) ??
      this.model.gains.reduce((best, cur) =>
        Math.abs(cur.value - reqGain) < Math.abs(best.value - reqGain) ? cur : best
      );
    const filterOpt =
      this.model.filters.find((f) => f.key === override?.filterKey) ??
      this.model.filters.find((f) => f.key === 'astro') ??
      this.model.filters[0];
    const rawCount =
      typeof override?.stackCount === 'number' && Number.isFinite(override.stackCount)
        ? Math.trunc(override.stackCount)
        : 100;
    const stackCount = Math.max(1, Math.min(999, rawCount));
    const binning: '1x1' | '2x2' = override?.binning === '2x2' ? '2x2' : '1x1';
    const stackFormat: 'fits' | 'tiff' = override?.stackFormat === 'tiff' ? 'tiff' : 'fits';
    return {
      exposure: expOpt.name,
      expMode,
      gain: gainOpt.value,
      filterKey: filterOpt.key,
      stackCount,
      binning,
      stackFormat,
    };
  }

  private resolveWideParamsForModel(override?: {
    exposure?: string;
    expMode?: DwarfExposureMode;
    gain?: number;
    stackCount?: number;
  } | null): {
    exposure: string;
    expMode: DwarfExposureMode;
    gain: number;
    stackCount: number;
  } {
    const reqExp = override?.exposure ? String(override.exposure).trim() : '';
    const expOpt =
      this.model.wideExposures.find((e) => e.name === reqExp) ??
      this.model.wideExposures.find((e) => e.name === '1/30') ??
      this.model.wideExposures.find((e) => e.name === '1') ??
      this.model.wideExposures[0];
    const expMode: DwarfExposureMode = override?.expMode === 'manual' ? 'manual' : 'auto';
    const reqGain = typeof override?.gain === 'number' && Number.isFinite(override.gain) ? override.gain : 120;
    const gainOpt =
      this.model.wideGains.find((g) => g.value === reqGain) ??
      this.model.wideGains.reduce((best, cur) =>
        Math.abs(cur.value - reqGain) < Math.abs(best.value - reqGain) ? cur : best
      );
    const rawCount =
      typeof override?.stackCount === 'number' && Number.isFinite(override.stackCount)
        ? Math.trunc(override.stackCount)
        : 10;
    const stackCount = Math.max(1, Math.min(999, rawCount));
    return {
      exposure: expOpt.name,
      expMode,
      gain: gainOpt.value,
      stackCount,
    };
  }

  public async connect(
    rawHost: string,
    modelOverride?: DwarfModelKey,
    options?: {
      simulate?: boolean;
      lat?: number;
      lon?: number;
      fallbackRaHours?: number;
      fallbackDecDeg?: number;
      teleParams?: {
        exposure?: string;
        expMode?: DwarfExposureMode;
        gain?: number;
        filterKey?: string;
        stackCount?: number;
        binning?: '1x1' | '2x2';
        stackFormat?: 'fits' | 'tiff';
      };
      wideParams?: {
        exposure?: string;
        expMode?: DwarfExposureMode;
        gain?: number;
        stackCount?: number;
      };
    }
  ): Promise<DwarfTelemetrySnapshot> {
    if (typeof options?.lat === 'number' && Number.isFinite(options.lat)) {
      this.observerLat = Math.max(-90, Math.min(90, options.lat));
    }
    if (typeof options?.lon === 'number' && Number.isFinite(options.lon)) {
      this.observerLon = Math.max(-180, Math.min(180, options.lon));
    }
    const trimmedRaw = typeof rawHost === 'string' ? rawHost.trim() : '';
    const wantsSim =
      Boolean(options?.simulate) ||
      trimmedRaw.toLowerCase() === 'sim' ||
      trimmedRaw.toLowerCase() === '__sim__';

    this.pendingInitTeleParams = options?.teleParams ?? null;
    this.pendingInitWideParams = options?.wideParams ?? null;

    this.lastConnectParams = {
      host: wantsSim ? 'sim' : trimmedRaw,
      modelOverride,
      simulate: wantsSim,
      lat: this.observerLat,
      lon: this.observerLon,
      fallbackRaHours: options?.fallbackRaHours,
      fallbackDecDeg: options?.fallbackDecDeg,
      teleParams: options?.teleParams,
      wideParams: options?.wideParams,
    };

    if (wantsSim) {
      await this.disconnect(false, true);
      this.simMode = true;
      this.syncAzOffsetDeg = 0;
      this.syncAltOffsetDeg = 0;
      this.virtualPointingAzDeg = null;
      this.virtualPointingAltDeg = null;
      this.model = DWARF_MODELS[modelOverride ?? 'dwarfmini'];
      const initTele = this.resolveTeleParamsForModel(options?.teleParams);
      const initWide = this.resolveWideParamsForModel(options?.wideParams);
      const simHost = `SIM-${this.model.key.toUpperCase()}`;
      const initRot = 180.0;
      const initPitch = 45.0;
      const lst = getLstDeg(Date.now(), this.observerLon);
      const initEq = horizontalToEquatorialHours(initPitch, initRot, lst, this.observerLat);
      this.state = {
        ...this.createInitialSnapshot(),
        connectionState: 'connected',
        isSimulated: true,
        host: simHost,
        deviceName: `${this.model.name} (시뮬레이션)`,
        deviceId: this.model.deviceId,
        modelKey: this.model.key,
        modelName: this.model.name,
        filters: this.model.filters,
        exposures: this.model.exposures,
        gains: this.model.gains,
        wideExposures: this.model.wideExposures,
        wideGains: this.model.wideGains,
        wideAstro: this.model.wideAstro,
        fovWidthDeg: this.model.fovWidthDeg,
        fovHeightDeg: this.model.fovHeightDeg,
        wideFovWidthDeg: this.model.wideFovWidthDeg,
        wideFovHeightDeg: this.model.wideFovHeightDeg,
        batteryPct: 88,
        chargingState: 0,
        temperatureC: 24,
        cmosTempTeleC: 25,
        cmosTempWideC: 23,
        sdAvailableMb: 48200,
        sdTotalMb: 59400,
        storageSource: 'sim',
        bodyMode: 'azi',
        shootingMode: 0,
        rotationDeg: initRot,
        pitchDeg: initPitch,
        rotationLocked: false,
        focusPosition: 625,
        pointingRaHours: Number(initEq.raHours.toFixed(5)),
        pointingDecDeg: Number(initEq.decDeg.toFixed(4)),
        pointingSource: 'sim',
        rgbLightOn: true,
        powerIndOn: true,
        hostLock: true,
        hostSlaveMode: 0,
        lastCaptureParams: {
          exposureName: initTele.exposure,
          expMode: initTele.expMode,
          gain: initTele.gain,
          filterKey: initTele.filterKey,
          stackCount: initTele.stackCount,
          binning: initTele.binning,
          stackFormat: initTele.stackFormat,
        },
        lastWideCaptureParams: {
          exposureName: initWide.exposure,
          expMode: initWide.expMode,
          gain: initWide.gain,
          stackCount: initWide.stackCount,
        },
        totalFrameCount: initTele.stackCount,
        darkFramesTele: [
          { exp: '15', gain: '60', bin: '1x1', tempC: 24 },
          { exp: '30', gain: '80', bin: '1x1', tempC: 24 },
          { exp: '60', gain: '80', bin: '1x1', tempC: 25 },
        ],
        lastPacketAt: Date.now(),
      };
      this.simTelemetryTimer = setInterval(() => {
        if (!this.simMode || this.state.connectionState !== 'connected') return;
        this.state.lastPacketAt = Date.now();
        this.emitStatus();
      }, 4000);
      this.pushLog(
        'ok',
        `${this.model.name} 시뮬레이션 연결 완료 — 망원(${initTele.expMode === 'auto' ? 'AE' : `${initTele.exposure}s`} G${initTele.gain}) · 광각(${initWide.expMode === 'auto' ? 'AE' : `${initWide.exposure}s`} G${initWide.gain}) 자동 적용`
      );
      return this.getSnapshot();
    }

    const host = validateDwarfHost(rawHost);
    this.lastConnectParams = {
      host,
      modelOverride,
      simulate: false,
      lat: this.observerLat,
      lon: this.observerLon,
      fallbackRaHours: options?.fallbackRaHours,
      fallbackDecDeg: options?.fallbackDecDeg,
      teleParams: options?.teleParams,
      wideParams: options?.wideParams,
    };
    await this.disconnect(false, true);
    this.simMode = false;
    this.captureGoal = null;
    this.captureAutoStopSent = false;
    this.captureRunningConfirmed = false;
    this.motorPositionQuery = null;
    this.syncAzOffsetDeg = 0;
    this.syncAltOffsetDeg = 0;
    this.virtualPointingAzDeg = null;
    this.virtualPointingAltDeg = null;

    this.state = {
      ...this.createInitialSnapshot(),
      connectionState: 'connecting',
      isSimulated: false,
      host,
      lastError: null,
    };
    this.clientId = crypto.randomUUID();
    this.pushLog('info', `${host} 망원경 탐색 및 연결 중...`);

    const info = await this.fetchDeviceInfo(host);
    if (modelOverride && DWARF_MODELS[modelOverride]) {
      this.model = DWARF_MODELS[modelOverride];
    } else if (info) {
      this.model = resolveModelFromDeviceInfo(info);
    } else {
      this.model = DWARF_MODELS.dwarfmini;
    }
    this.clientId = this.model.clientId || crypto.randomUUID();

    this.state.deviceName =
      typeof info?.deviceName === 'string' && info.deviceName ? info.deviceName : this.model.name;
    this.state.deviceId =
      typeof info?.deviceId === 'number' ? info.deviceId : this.model.deviceId;
    this.state.modelKey = this.model.key;
    this.state.modelName = this.model.name;
    this.state.filters = this.model.filters;
    this.state.exposures = this.model.exposures;
    this.state.gains = this.model.gains;
    this.state.wideExposures = this.model.wideExposures;
    this.state.wideGains = this.model.wideGains;
    this.state.wideAstro = this.model.wideAstro;
    this.state.fovWidthDeg = this.model.fovWidthDeg;
    this.state.fovHeightDeg = this.model.fovHeightDeg;
    this.state.wideFovWidthDeg = this.model.wideFovWidthDeg;
    this.state.wideFovHeightDeg = this.model.wideFovHeightDeg;
    if (
      typeof options?.fallbackRaHours === 'number' &&
      Number.isFinite(options.fallbackRaHours) &&
      typeof options?.fallbackDecDeg === 'number' &&
      Number.isFinite(options.fallbackDecDeg)
    ) {
      this.state.pointingRaHours = ((options.fallbackRaHours % 24) + 24) % 24;
      this.state.pointingDecDeg = Math.max(-89.9, Math.min(89.9, options.fallbackDecDeg));
      this.state.pointingSource = 'fallback';
    } else {
      this.syncPointingFromMotorOrFallback('fallback');
    }
    if (info) {
      this.applyStorageFromInfoObject(info);
    }

    if (info) {
      this.pushLog('info', `모델 확인: ${this.model.name} (${this.state.deviceName})`);
    } else {
      this.pushLog(
        'warn',
        `HTTP :8082 /deviceInfo 응답 없음 — ${this.model.name} 프로파일로 WebSocket 연결 시도`
      );
    }

    this.disconnectRequested = false;
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`ws://${host}:${WS_PORT}/`, {
        handshakeTimeout: 5000,
        perMessageDeflate: false,
      });
      this.pendingWs = ws;
      let settled = false;

      const failConnect = (msg: string, connState: DwarfConnectionState = 'error') => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        if (this.pendingWs === ws) this.pendingWs = null;
        this.cleanupSocketOnly(true);
        this.state.connectionState = connState;
        this.state.lastError = msg;
        this.pushLog('error', msg);
        reject(new DwarfCommandError(msg, connState === 'occupied' ? CLOSE_DEVICE_OCCUPIED : undefined, 502));
      };

      const connectTimer = setTimeout(() => {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        failConnect(
          `${host}:${WS_PORT} WebSocket 연결 시간이 초과되었습니다. 같은 Wi-Fi 네트워크와 망원경 전원을 확인해 주세요.`
        );
      }, 6000);

      ws.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        if (this.pendingWs === ws) this.pendingWs = null;
        if (this.disconnectRequested) {
          try {
            ws.close(1000, 'cancelled');
          } catch {
            ws.terminate();
          }
          reject(new DwarfCommandError('연결 시도 중 연결 해제가 요청되었습니다.', undefined, 499));
          return;
        }
        this.ws = ws;
        this.state.connectionState = 'connected';
        this.state.lastError = null;
        this.state.lastPacketAt = Date.now();
        this.startPingLoop();
        this.pushLog('ok', `${this.model.name} WebSocket 제어 연결 완료 (${host})`);
        resolve();
        void this.refreshInitialTelemetry();
        if (this.state.sdTotalMb === null) {
          void this.fetchSdCardHttpInfo(host);
        }
      });

      ws.on('message', (data, isBinary) => {
        if (!isBinary) return;
        const buf = Buffer.isBuffer(data)
          ? data
          : Array.isArray(data)
          ? Buffer.concat(data)
          : Buffer.from(data);
        this.handleIncomingPacket(buf);
      });

      ws.on('close', (code) => {
        const wasConnected = this.state.connectionState === 'connected' && this.ws === ws;
        if (this.pendingWs === ws) this.pendingWs = null;
        if (this.ws === ws) {
          this.cleanupSocketOnly(false);
        }
        if (!settled) {
          if (this.disconnectRequested) {
            settled = true;
            clearTimeout(connectTimer);
            reject(new DwarfCommandError('연결 시도가 취소되었습니다.', undefined, 499));
            return;
          }
          if (code === CLOSE_DEVICE_OCCUPIED) {
            failConnect(
              'DWARFLAB 모바일 앱 등 다른 기기가 이미 망원경 제어권을 점유 중입니다 (4409). 앱을 닫고 다시 연결해 주세요.',
              'occupied'
            );
          } else {
            failConnect(`망원경 연결이 거부되거나 종료되었습니다 (코드 ${code}).`);
          }
          return;
        }
        if (this.disconnectRequested) {
          return;
        }
        this.emit('abortStreams');
        if (code === CLOSE_DEVICE_OCCUPIED) {
          const msg =
            '다른 클라이언트(DWARFLAB 앱 등)가 제어권을 가져가 연결이 해제되었습니다 (4409).';
          this.state.connectionState = 'occupied';
          this.state.lastError = msg;
          this.state.focusMoving = false;
          this.state.motorBusy = false;
          this.pushLog('error', msg);
        } else if (wasConnected) {
          const msg = `망원경과 WebSocket 연결이 종료되었습니다 (코드 ${code}).`;
          this.state.connectionState = 'disconnected';
          this.state.lastError = msg;
          this.state.focusMoving = false;
          this.state.motorBusy = false;
          this.pushLog('warn', msg);
        }
      });

      ws.on('error', (err) => {
        if (!settled) {
          const msg =
            err.message.includes('ECONNREFUSED')
              ? `${host}:${WS_PORT} 연결이 거부되었습니다. 망원경 전원·Wi-Fi 또는 시뮬레이터를 확인해 주세요.`
              : err.message.includes('EHOSTUNREACH') || err.message.includes('ENETUNREACH')
              ? `${host} 네트워크 경로에 도달할 수 없습니다. PC/단말이 망원경과 같은 Wi-Fi에 연결되어 있는지 확인해 주세요.`
              : `망원경 연결 실패: ${err.message}`;
          failConnect(msg);
          return;
        }
        if (this.disconnectRequested) return;
        this.state.lastError = err.message;
        this.pushLog('error', `WebSocket 오류: ${err.message}`);
      });
    });

    return this.getSnapshot();
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async closeSocketGracefully(sock: WebSocket, forceTerminate = false): Promise<void> {
    if (sock.readyState === WebSocket.CLOSED) {
      sock.removeAllListeners();
      return;
    }
    if (sock.readyState === WebSocket.CONNECTING) {
      try {
        sock.removeAllListeners();
        sock.on('error', () => undefined);
        sock.terminate();
      } catch {
        // ignore
      }
      await this.delay(80);
      sock.removeAllListeners();
      return;
    }

    // Remove previous app listeners and attach a dedicated close handshake waiter
    sock.removeAllListeners();
    sock.on('error', () => undefined);
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        sock.removeAllListeners();
        resolve();
      };
      const timeoutMs = forceTerminate ? 450 : 1200;
      const timer = setTimeout(() => {
        try {
          sock.terminate();
        } catch {
          // ignore
        }
        finish();
      }, timeoutMs);
      sock.once('close', finish);
      try {
        if (sock.readyState === WebSocket.OPEN) {
          sock.close(1000, 'client disconnect');
        } else if (sock.readyState !== WebSocket.CLOSING) {
          finish();
        }
      } catch {
        try {
          sock.terminate();
        } catch {
          // ignore
        }
        finish();
      }
    });
  }

  public async disconnect(logAction = true, forceTerminate = false): Promise<DwarfTelemetrySnapshot> {
    this.disconnectRequested = true;
    const hadJoystick = Boolean(this.activeJoystickVector);
    const hadFocus = Boolean(this.activeFocusDirection || this.state.focusMoving);
    this.activeJoystickVector = null;
    this.stopJoystickTimer();
    this.stopFocusTimers();
    this.stopGotoTimers();
    const wasSim = this.simMode;
    this.clearSimTimers();
    this.simMode = false;
    this.cameraOpenInFlight.clear();
    this.cameraOpenedAt = { tele: 0, wide: 0 };
    this.cameraSessionEnteredAt = 0;

    // Immediately abort all live RTSP / MJPEG / snapshot proxy connections
    this.emit('abortStreams');

    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(new DwarfCommandError('연결이 종료되어 응답을 기다릴 수 없습니다.', undefined, 502));
    }
    this.waiters.clear();

    const activeSock = this.ws;
    const pendingSock = this.pendingWs;
    this.ws = null;
    this.pendingWs = null;

    const hadSession =
      Boolean(activeSock) ||
      Boolean(pendingSock) ||
      wasSim ||
      this.state.connectionState !== 'disconnected';

    // Best-effort safe mechanical stop before closing the WebSocket gracefully (code 1000)
    if (activeSock && activeSock.readyState === WebSocket.OPEN) {
      try {
        if (hadJoystick) {
          const stopJoyPkt = encodeWsPacket({
            majorVersion: this.model.header.majorVersion,
            minorVersion: this.model.header.minorVersion,
            deviceId: this.model.header.deviceId,
            moduleId: MODULE_ID.MOTOR,
            cmd: DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP,
            type: MESSAGE_TYPE.REQUEST,
            data: Buffer.alloc(0),
            clientId: this.clientId,
          });
          activeSock.send(stopJoyPkt, { binary: true });
        }
        if (hadFocus) {
          const stopFocusPkt = encodeWsPacket({
            majorVersion: this.model.header.majorVersion,
            minorVersion: this.model.header.minorVersion,
            deviceId: this.model.header.deviceId,
            moduleId: MODULE_ID.FOCUS,
            cmd: DWARF_CMD.FOCUS_STOP_MANUAL_CONTINU_FOCUS,
            type: MESSAGE_TYPE.REQUEST,
            data: Buffer.alloc(0),
            clientId: this.clientId,
          });
          activeSock.send(stopFocusPkt, { binary: true });
        }
        if (hadJoystick || hadFocus) {
          await this.delay(140);
        }
      } catch {
        // ignore send errors on closing socket
      }
      await this.closeSocketGracefully(activeSock, forceTerminate);
    } else if (activeSock) {
      await this.closeSocketGracefully(activeSock, true);
    }

    if (pendingSock && pendingSock !== activeSock) {
      await this.closeSocketGracefully(pendingSock, true);
    }

    // Brief settle window so DWARF firmware completes TCP FIN/ACK and releases the client slot
    if (!wasSim && (activeSock || pendingSock)) {
      await this.delay(180);
    }

    this.state.connectionState = 'disconnected';
    this.state.isSimulated = false;
    this.state.lastError = null;
    this.state.calibrationState = 0;
    this.state.eqSolvingState = 0;
    this.state.eqAziErrDeg = null;
    this.state.eqAltErrDeg = null;
    this.state.autofocusState = 0;
    this.state.gotoState = 0;
    this.state.oneClickGotoActive = false;
    this.state.oneClickGotoPhase = null;
    this.state.trackingState = 0;
    this.state.captureState = 0;
    this.state.activeCaptureChannel = null;
    this.state.captureWarningCode = null;
    this.state.captureWarningMessage = null;
    this.state.darkCaptureState = 0;
    this.state.rgbLightOn = null;
    this.state.powerIndOn = null;
    this.state.hostLock = null;
    this.state.hostSlaveMode = null;
    this.state.focusMoving = false;
    this.state.motorBusy = false;
    this.syncAzOffsetDeg = 0;
    this.syncAltOffsetDeg = 0;
    this.virtualPointingAzDeg = null;
    this.virtualPointingAltDeg = null;
    this.state.pointingRaHours = null;
    this.state.pointingDecDeg = null;
    this.state.pointingSource = 'unknown';
    this.state.isSynced = false;
    this.state.syncedTargetName = null;
    this.state.syncedRaHours = null;
    this.state.syncedDecDeg = null;
    this.state.syncedAt = null;
    this.state.gotoStartRaHours = null;
    this.state.gotoStartDecDeg = null;
    this.state.gotoTargetRaHours = null;
    this.state.gotoTargetDecDeg = null;
    this.state.gotoProgress = null;
    if (logAction && hadSession) {
      this.pushLog(
        'info',
        forceTerminate
          ? '망원경 제어 세션을 완전히 초기화하고 연결을 해제했습니다.'
          : wasSim
          ? '시뮬레이션 연결을 해제했습니다.'
          : '망원경 연결 및 카메라 스트림을 정상 종료했습니다.'
      );
    } else {
      this.emitStatus();
    }
    return this.getSnapshot();
  }

  public async reconnect(override?: {
    host?: string;
    modelOverride?: DwarfModelKey;
    simulate?: boolean;
    lat?: number;
    lon?: number;
    fallbackRaHours?: number;
    fallbackDecDeg?: number;
    teleParams?: {
      exposure?: string;
      expMode?: DwarfExposureMode;
      gain?: number;
      filterKey?: string;
      stackCount?: number;
      binning?: '1x1' | '2x2';
      stackFormat?: 'fits' | 'tiff';
    };
    wideParams?: {
      exposure?: string;
      expMode?: DwarfExposureMode;
      gain?: number;
      stackCount?: number;
    };
  }): Promise<DwarfTelemetrySnapshot> {
    const prev = this.lastConnectParams;
    const isSim =
      override?.simulate !== undefined
        ? Boolean(override.simulate)
        : Boolean(prev?.simulate || this.simMode);
    const candidateHost =
      (typeof override?.host === 'string' && override.host.trim()) ||
      prev?.host ||
      (!this.simMode && this.state.host ? this.state.host : '') ||
      (isSim ? 'sim' : '');

    if (!isSim && !candidateHost) {
      throw new DwarfValidationError('재연결할 망원경 IP 정보가 없습니다. IP를 입력해 연결해 주세요.');
    }

    const modelOverride = override?.modelOverride ?? prev?.modelOverride ?? this.state.modelKey ?? undefined;
    const lat = override?.lat ?? prev?.lat ?? this.observerLat;
    const lon = override?.lon ?? prev?.lon ?? this.observerLon;
    const fallbackRaHours = override?.fallbackRaHours ?? prev?.fallbackRaHours;
    const fallbackDecDeg = override?.fallbackDecDeg ?? prev?.fallbackDecDeg;
    const teleParams = override?.teleParams ?? prev?.teleParams;
    const wideParams = override?.wideParams ?? prev?.wideParams;

    this.pushLog('warn', '망원경 연결을 정상 해제·초기화한 뒤 새 세션으로 재연결합니다...');
    await this.disconnect(false, false);
    // Give the telescope firmware ample time to release the prior WS client slot cleanly
    await this.delay(isSim ? 140 : 520);

    return this.connect(isSim ? 'sim' : candidateHost, modelOverride, {
      simulate: isSim,
      lat,
      lon,
      fallbackRaHours,
      fallbackDecDeg,
      teleParams,
      wideParams,
    });
  }

  private cleanupSocketOnly(forceTerminate = false): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.stopJoystickTimer();
    this.stopFocusTimers();
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(new DwarfCommandError('연결이 종료되어 응답을 기다릴 수 없습니다.', undefined, 502));
    }
    this.waiters.clear();
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      try {
        sock.removeAllListeners();
        sock.on('error', () => undefined);
        if (forceTerminate || sock.readyState === WebSocket.CONNECTING) {
          sock.terminate();
        } else if (sock.readyState === WebSocket.OPEN) {
          sock.close(1000, 'cleanup');
        }
      } catch {
        try {
          sock.terminate();
        } catch {
          // ignore
        }
      }
    }
  }

  private startPingLoop(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.ping();
        } catch {
          // ignore
        }
      }
    }, 5000);
  }

  private ensureConnected(): WebSocket | null {
    if (this.simMode && this.state.connectionState === 'connected') {
      return null;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new DwarfCommandError('먼저 DWARF 망원경에 연결해 주세요.', undefined, 409);
    }
    return this.ws;
  }

  private sendRaw(moduleId: number, cmd: number, data: Buffer = Buffer.alloc(0)): void {
    const ws = this.ensureConnected();
    if (!ws) return;
    const packet = encodeWsPacket({
      majorVersion: this.model.header.majorVersion,
      minorVersion: this.model.header.minorVersion,
      deviceId: this.model.header.deviceId,
      moduleId,
      cmd,
      type: MESSAGE_TYPE.REQUEST,
      data,
      clientId: this.clientId,
    });
    ws.send(packet, { binary: true });
  }

  private waitForAnyPacket(
    cmds: number[],
    timeoutMs = 15000,
    match?: (pkt: DecodedWsPacket) => boolean
  ): Promise<DecodedWsPacket> {
    return new Promise((resolve, reject) => {
      const waiter: PendingWaiter = {
        cmds,
        match,
        resolve: (pkt) => {
          clearTimeout(waiter.timer);
          this.waiters.delete(waiter);
          resolve(pkt);
        },
        reject: (err) => {
          clearTimeout(waiter.timer);
          this.waiters.delete(waiter);
          reject(err);
        },
        timer: setTimeout(() => {
          this.waiters.delete(waiter);
          reject(
            new DwarfCommandError(
              `망원경 명령(${cmds.join('/')}) 응답 시간이 초과되었습니다 (${Math.round(timeoutMs / 1000)}초).`,
              undefined,
              504
            )
          );
        }, timeoutMs),
      };
      this.waiters.add(waiter);
    });
  }

  private waitForPacket(
    cmd: number,
    timeoutMs = 15000,
    match?: (pkt: DecodedWsPacket) => boolean
  ): Promise<DecodedWsPacket> {
    return this.waitForAnyPacket([cmd], timeoutMs, match);
  }

  private async callAnyCommand(
    moduleId: number,
    cmd: number,
    data: Buffer = Buffer.alloc(0),
    replyCmds: number[] = [cmd],
    timeoutMs = 15000,
    match?: (pkt: DecodedWsPacket) => boolean
  ): Promise<{ pkt: DecodedWsPacket; fields: Map<number, Buffer | number | bigint> }> {
    const pending = this.waitForAnyPacket(replyCmds, timeoutMs, match);
    this.sendRaw(moduleId, cmd, data);
    const pkt = await pending;
    const fields = decodeWireFields(pkt.data);
    return { pkt, fields: fieldMap(fields) };
  }

  private async callCommand(
    moduleId: number,
    cmd: number,
    data: Buffer = Buffer.alloc(0),
    timeoutMs = 15000
  ): Promise<Map<number, Buffer | number | bigint>> {
    const { fields } = await this.callAnyCommand(moduleId, cmd, data, [cmd], timeoutMs);
    return fields;
  }

  private async callParamCommand(
    cmd: number,
    paramId: bigint,
    data: Buffer,
    actionLabel: string,
    timeoutMs = 4500
  ): Promise<void> {
    const { pkt, fields } = await this.callAnyCommand(
      MODULE_ID.CAMERA_PARAMS,
      cmd,
      data,
      [cmd, DWARF_CMD.NOTIFY_GENERAL_INT_PARAM],
      timeoutMs,
      (incoming) => {
        if (incoming.cmd === cmd) return true;
        if (incoming.cmd === DWARF_CMD.NOTIFY_GENERAL_INT_PARAM) {
          try {
            const m = fieldMap(decodeWireFields(incoming.data));
            return toUint64(m.get(1)) === paramId;
          } catch {
            return false;
          }
        }
        return false;
      }
    );
    if (pkt.cmd === cmd) {
      this.assertReplyOk(actionLabel, fields);
    }
  }

  private assertReplyOk(
    actionLabel: string,
    fields: Map<number, Buffer | number | bigint>,
    codeField = 1,
    allowedNonZeroCodes: number[] = []
  ): number {
    const code = toInt(fields.get(codeField), 0);
    if (code !== 0 && !allowedNonZeroCodes.includes(code)) {
      const msg = `${actionLabel}: ${translateDwarfError(code)}`;
      this.pushLog('error', msg);
      throw new DwarfCommandError(msg, code, 502);
    }
    return code;
  }

  private async refreshInitialTelemetry(): Promise<void> {
    try {
      await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_GET_STATE_INFO,
        Buffer.alloc(0),
        4000
      );
    } catch {
      // Optional on older firmware
    }
    await this.delay(100);

    // Acquire Host Master Lock right after connecting (verified against stevejcl/dwarfium connect_utils.ts)
    // so new WebSocket sessions don't stay in read-only Slave mode.
    if (!this.state.hostLock || this.state.hostSlaveMode !== 0) {
      await this.setMasterLock(true).catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.pushLog('warn', `초기 호스트 제어권(Master Lock) 확인 중: ${msg}`);
      });
      await this.delay(100);
    }

    // Follow official DWARF 3 / DWARF mini preview activation order (verified against stevejcl/dwarfium):
    // 1. switchShootingMode (14, 16402, mode = 2)
    // 2. enterCamera (14, 16404, encodeType = 1)
    // 3. goLiveTele (3, 11010) + goLiveWide (3, 11020)
    // 4. telePreviewQuality (1, 10050, level = 1) + widePreviewQuality (2, 12036, level = 1)
    await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_MODE,
      encodeReqSwitchShootingMode(2),
      3000
    ).catch(() => undefined);
    await this.delay(100);

    await this.openCameraStream('both', false).catch(() => undefined);
    await this.delay(120);

    // Auto-apply initial Tele and Wide camera parameters right after connect so BOTH sensors
    // exit idle / long 15s firmware defaults and immediately start delivering live frames.
    const initTele = this.resolveTeleParamsForModel(
      this.pendingInitTeleParams ?? this.lastConnectParams?.teleParams
    );
    const initWide = this.resolveWideParamsForModel(
      this.pendingInitWideParams ?? this.lastConnectParams?.wideParams
    );
    await this.setCaptureParams(initTele, true).catch(() => undefined);
    await this.delay(120);
    await this.setWideCaptureParams(initWide, true).catch(() => undefined);
    await this.delay(100);

    this.pushLog(
      'ok',
      `카메라 스트림 및 초기 노출 적용 완료 — 망원(${initTele.expMode === 'auto' ? 'AE' : `${initTele.exposure}s`} G${initTele.gain}) · 광각(${initWide.expMode === 'auto' ? 'AE' : `${initWide.exposure}s`} G${initWide.gain})`
    );

    // Legacy DWARF II tele-param / focus-stop probe (V3/mini already exposes focus via 16405 / 15257)
    if (!this.isRtspPrimaryModel()) {
      await this.callCommand(
        MODULE_ID.CAMERA_TELE,
        DWARF_CMD.CAMERA_TELE_GET_ALL_PARAMS,
        Buffer.alloc(0),
        3000
      ).catch(() => undefined);
      await this.delay(100);
      if (this.state.focusPosition === null && this.ws && this.ws.readyState === WebSocket.OPEN) {
        await this.callCommand(
          MODULE_ID.FOCUS,
          DWARF_CMD.FOCUS_STOP_MANUAL_CONTINU_FOCUS,
          Buffer.alloc(0),
          1500
        ).catch(() => undefined);
        await this.delay(100);
      }
    }
    await this.queryMotorPositions(false).catch(() => undefined);
  }

  public async queryMotorPositions(
    manualTrigger = false
  ): Promise<{ rotationDeg: number | null; pitchDeg: number | null }> {
    if (this.simMode) {
      this.ensureConnected();
      this.emitStatus();
      return {
        rotationDeg: this.state.rotationDeg,
        pitchDeg: this.state.pitchDeg,
      };
    }

    // GoTo progress polls this every ~600 ms with `void`, and each axis can take up to 3.5 s
    // to answer. Overlapping calls used to resolve the rotation waiter with the pitch reply
    // (both are cmd 14011), writing the pitch angle into rotationDeg. Share one in-flight
    // query and match each reply by ResMotorPosition.id (field 1).
    if (this.motorPositionQuery) {
      if (manualTrigger) {
        await this.motorPositionQuery.catch(() => undefined);
      } else {
        return this.motorPositionQuery;
      }
    }
    const query = this.queryMotorPositionsOnce(manualTrigger);
    this.motorPositionQuery = query;
    try {
      return await query;
    } finally {
      if (this.motorPositionQuery === query) this.motorPositionQuery = null;
    }
  }

  private async callMotorPosition(motorId: 1 | 2): Promise<Map<number, Buffer | number | bigint>> {
    const { fields } = await this.callAnyCommand(
      MODULE_ID.MOTOR,
      DWARF_CMD.STEP_MOTOR_GET_POSITION,
      encodeReqMotorGetPosition(motorId),
      [DWARF_CMD.STEP_MOTOR_GET_POSITION],
      3500,
      (pkt) => {
        try {
          const id = toInt(fieldMap(decodeWireFields(pkt.data)).get(1), 0);
          // id is omitted on the wire when 0; accept an id-less error reply as ours.
          return id === motorId || id === 0;
        } catch {
          return false;
        }
      }
    );
    return fields;
  }

  private async queryMotorPositionsOnce(
    manualTrigger: boolean
  ): Promise<{ rotationDeg: number | null; pitchDeg: number | null }> {
    const prevRotErr = this.state.rotationErrorCode;
    try {
      const rot = await this.callMotorPosition(1);
      const rotCode = toInt(rot.get(2), 0);
      if (rotCode === 0 && rot.has(3)) {
        this.state.rotationDeg = toNumber(rot.get(3), 0);
        this.state.rotationErrorCode = null;
        this.state.rotationLocked = false;
      } else if (rotCode !== 0) {
        this.state.rotationErrorCode = rotCode;
        if (rotCode === -14511) {
          this.state.rotationLocked = this.state.bodyMode === 'eq';
        }
        if (manualTrigger || prevRotErr !== rotCode) {
          if (rotCode === -14520 && !manualTrigger) {
            this.pushLog(
              'info',
              '초기 축 상태 안내: 방위축 원점 미초기화 (-14520) — 전원 인가 직후 정상 상태이며 [축 리셋] 또는 별 정렬 시 자동 설정됩니다.'
            );
          } else {
            this.pushLog(
              'warn',
              `방위축(Motor 1) 각도 미표시: ${translateDwarfError(rotCode)} (별 정렬 문제가 아니라 원점 리셋/축 상태 응답입니다)`
            );
          }
        }
      }
    } catch {
      // ignore timeout
    }
    try {
      const pitch = await this.callMotorPosition(2);
      const pitchCode = toInt(pitch.get(2), 0);
      if (pitchCode === 0 && pitch.has(3)) {
        this.state.pitchDeg = toNumber(pitch.get(3), 0);
        this.state.pitchErrorCode = null;
      } else if (pitchCode !== 0) {
        this.state.pitchErrorCode = pitchCode;
      }
    } catch {
      // ignore timeout
    }
    this.syncPointingFromMotorOrFallback();
    this.emitStatus();
    return {
      rotationDeg: this.state.rotationDeg,
      pitchDeg: this.state.pitchDeg,
    };
  }

  private handleIncomingPacket(buf: Buffer): void {
    let pkt: DecodedWsPacket;
    try {
      pkt = decodeWsPacket(buf);
    } catch {
      return;
    }
    this.state.lastPacketAt = Date.now();

    this.applyNotificationOrReply(pkt);

    if (pkt.type !== MESSAGE_TYPE.REQUEST) {
      for (const waiter of [...this.waiters]) {
        if (waiter.cmds.includes(pkt.cmd) && (!waiter.match || waiter.match(pkt))) {
          waiter.resolve(pkt);
        }
      }
    }
  }

  /** True while a start*() call is still waiting for this command's reply itself. */
  private isAwaitingReply(cmd: number): boolean {
    for (const waiter of this.waiters) {
      if (waiter.cmds.includes(cmd)) return true;
    }
    return false;
  }

  /**
   * Long-running astro commands (calibration, AF, GoTo, one-click GoTo, capture start) reply
   * when the job ENDS — dwarf-relay measured calibration failure (-11504) after ~80 s and
   * AF replies only when the sweep finishes. The start*() methods only wait 2–2.5 s for an
   * immediate refusal, so a late failure code used to be dropped silently and the UI stayed
   * in a "running" state. Handle those late replies here.
   */
  private applyLateAstroReply(pkt: DecodedWsPacket, map: Map<number, Buffer | number | bigint>): void {
    if (pkt.type === MESSAGE_TYPE.REQUEST || pkt.type === MESSAGE_TYPE.NOTIFICATION) return;
    if (this.isAwaitingReply(pkt.cmd)) return;

    switch (pkt.cmd) {
      case DWARF_CMD.ASTRO_START_CALIBRATION: {
        const code = toInt(map.get(1), 0);
        if (code !== 0) {
          this.state.calibrationState = 0;
          this.pushLog('error', `캘리브레이션 실패: ${translateDwarfError(code)}`);
        }
        break;
      }
      case DWARF_CMD.FOCUS_START_ASTRO_AUTO_FOCUS: {
        const code = toInt(map.get(1), 0);
        this.state.autofocusState = 0;
        if (code !== 0) {
          this.pushLog('error', `자동 초점 실패: ${translateDwarfError(code)}`);
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.ASTRO_START_GOTO_DSO:
      case DWARF_CMD.ASTRO_START_GOTO_SOLAR_SYSTEM: {
        const code = toInt(map.get(1), 0);
        if (code === 0) break;
        // Keep the synced-motor fallback slew (started on these codes) running.
        const syncedFallback =
          this.state.isSynced &&
          (code === -11511 || code === -11512 || code === -11500 || code === -11504 || code === -11505);
        if (syncedFallback) break;
        this.stopGotoTimers();
        this.state.gotoState = 0;
        this.state.gotoProgress = null;
        this.syncPointingFromMotorOrFallback();
        this.pushLog('error', `GoTo 실패: ${translateDwarfError(code)}`);
        break;
      }
      case DWARF_CMD.ASTRO_START_ONE_CLICK_GOTO_DSO:
      case DWARF_CMD.ASTRO_START_ONE_CLICK_GOTO_SOLAR_SYSTEM: {
        // ResOneClickGoto / ResOneClickGotoSolarSystem: step = 1, code = 2, all_end = 3
        const code = toInt(map.get(2), 0);
        const allEnd = toInt(map.get(3), 0) !== 0;
        if (code !== 0) {
          this.stopGotoTimers();
          this.state.oneClickGotoActive = false;
          this.state.oneClickGotoPhase = null;
          this.state.gotoState = 0;
          this.state.gotoProgress = null;
          this.syncPointingFromMotorOrFallback();
          this.pushLog('error', `원클릭 GoTo 실패 (단계 ${toInt(map.get(1), 0)}): ${translateDwarfError(code)}`);
        } else if (allEnd && this.state.oneClickGotoActive) {
          this.state.oneClickGotoActive = false;
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.ASTRO_START_CAPTURE_RAW_LIVE_STACKING:
      case DWARF_CMD.ASTRO_START_WIDE_CAPTURE_LIVE_STACKING: {
        const code = toInt(map.get(1), 0);
        if (code === 0) break;
        if (code === -11503 || code === -11530 || code === -11526) {
          this.state.captureState = 0;
          this.state.captureWarningCode = code;
          this.state.captureWarningMessage = `${translateDwarfError(code)} — '경고 무시하고 계속 촬영'을 눌러 진행할 수 있습니다.`;
          this.pushLog('warn', `촬영 경고: ${this.state.captureWarningMessage}`);
        } else if (code === -11513) {
          // dwarf-relay: "With no goto, 11005 returned -11513, but the capture ran."
          this.pushLog('warn', `촬영 시작 응답: ${translateDwarfError(code)} — 실제 촬영 상태는 망원경 알림으로 확인합니다.`);
        } else {
          this.state.captureState = 0;
          this.state.activeCaptureChannel = null;
          this.captureGoal = null;
          this.pushLog('error', `촬영 실패: ${translateDwarfError(code)}`);
        }
        break;
      }
      default:
        break;
    }
  }

  private applyNotificationOrReply(pkt: DecodedWsPacket): void {
    let map: Map<number, Buffer | number | bigint>;
    try {
      map = fieldMap(decodeWireFields(pkt.data));
    } catch {
      return;
    }

    this.applyLateAstroReply(pkt, map);

    switch (pkt.cmd) {
      case DWARF_CMD.NOTIFY_ELE: {
        if (map.has(1)) this.state.batteryPct = toInt(map.get(1), 0);
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_CHARGE: {
        if (map.has(1)) this.state.chargingState = toInt(map.get(1), 0);
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_SDCARD_INFO: {
        const avail = map.has(1) ? toNumber(map.get(1), 0) : 0;
        const total = map.has(2) ? toNumber(map.get(2), 0) : 0;
        const normalized = this.normalizeFirmwareStoragePairMb(avail, total);
        if (normalized) {
          this.state.sdAvailableMb = normalized.availMb;
          this.state.sdTotalMb = normalized.totalMb;
          this.state.storageSource = this.model.key === 'dwarfmini' ? 'emmc' : 'sdcard';
        }
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_RGB_STATE: {
        if (map.has(1)) this.state.rgbLightOn = toInt(map.get(1), 0) !== 0;
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_POWER_IND_STATE: {
        if (map.has(1)) this.state.powerIndOn = toInt(map.get(1), 0) !== 0;
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_WS_HOST_SLAVE_MODE: {
        if (map.has(1)) this.state.hostSlaveMode = toInt(map.get(1), 0);
        if (map.has(2)) this.state.hostLock = toInt(map.get(2), 0) !== 0;
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_TEMPERATURE: {
        if (map.has(2)) this.state.temperatureC = toInt(map.get(2), 0);
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_CMOS_TEMPERATURE: {
        const temp = map.has(1) ? toInt(map.get(1), 0) : null;
        const camType = toInt(map.get(2), 0);
        if (temp !== null) {
          if (camType === 1) this.state.cmosTempWideC = temp;
          else this.state.cmosTempTeleC = temp;
        }
        this.emitStatus();
        break;
      }
      // NOTE: 15262 was previously parsed as EQ/AZI body status, but it is a state-latch
      // notification that reports 1 — which wrongly flipped the UI to "EQ". Body status is
      // read only from 16405 DeviceStateInfo.body_status (field 6 → 8) below.
      case DWARF_CMD.NOTIFY_STATE_ASTRO_CALIBRATION: {
        const st = toInt(map.get(1), 0);
        const prev = this.state.calibrationState;
        this.state.calibrationState = st;
        if (st !== prev) {
          const text =
            st === 1
              ? '캘리브레이션 진행 중...'
              : st === 4
              ? '캘리브레이션 플레이트 솔빙(별 인식) 중...'
              : st === 0
              ? '캘리브레이션 대기'
              : `캘리브레이션 상태(${st})`;
          this.pushLog('info', text);
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_CALIBRATION_RESULT: {
        if (map.has(1)) this.state.calibrationAzi = toNumber(map.get(1), 0);
        if (map.has(2)) this.state.calibrationAlt = toNumber(map.get(2), 0);
        this.state.calibrationState = 0;
        this.pushLog('ok', '천문 캘리브레이션(별 정렬) 완료');
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_ASTRO_GOTO: {
        const st = toInt(map.get(1), 0);
        const name = toStr(map.get(2));
        if (name) this.state.activeTargetName = name;
        const prev = this.state.gotoState;
        this.state.gotoState = st;
        if (st === 4 && this.state.gotoTargetRaHours !== null && this.state.gotoTargetDecDeg !== null) {
          this.stopGotoTimers();
          this.state.pointingRaHours = this.state.gotoTargetRaHours;
          this.state.pointingDecDeg = this.state.gotoTargetDecDeg;
          this.state.pointingSource = 'goto';
          this.state.gotoProgress = 1;
        } else if (st === 0 || st === 3) {
          this.stopGotoTimers();
          // AstroState: 0 IDLE, 3 STOPPED. Neither proves the scope reached the target
          // (dwarfium mountState.ts: "No ACK or idle event proves a solve"). Only treat it as
          // arrival when the GoTo went through plate solving (4) first; otherwise drop the
          // simulated 94% reticle and fall back to the motor-derived pointing.
          const solved = st === 0 && prev === 4;
          if (solved && this.state.gotoTargetRaHours !== null && this.state.gotoTargetDecDeg !== null) {
            this.state.pointingRaHours = this.state.gotoTargetRaHours;
            this.state.pointingDecDeg = this.state.gotoTargetDecDeg;
            this.state.pointingSource = 'goto';
            this.state.gotoProgress = 1;
          } else if (prev === 1) {
            this.state.gotoProgress = null;
            this.syncPointingFromMotorOrFallback();
          }
        }
        if (st !== prev) {
          if (st === 1) this.pushLog('info', `${this.state.activeTargetName || '대상'} GoTo 이동 중...`);
          else if (st === 4) this.pushLog('info', 'GoTo 정밀 보정(플레이트 솔빙) 중...');
          else if (st === 3) this.pushLog('warn', 'GoTo 중단됨 (대상 도입이 확인되지 않았습니다)');
          else if (st === 0) this.pushLog('info', 'GoTo 이동 종료');
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_ASTRO_TRACKING:
      case DWARF_CMD.NOTIFY_STATE_ASTRO_TRACKING_SPECIAL: {
        const st = toInt(map.get(1), 0);
        const name = toStr(map.get(2));
        if (name) this.state.activeTargetName = name;
        const prev = this.state.trackingState;
        this.state.trackingState = st;
        if (st === 1) {
          this.stopGotoTimers();
          this.state.gotoState = 0;
          if (this.state.gotoTargetRaHours !== null && this.state.gotoTargetDecDeg !== null) {
            this.state.pointingRaHours = this.state.gotoTargetRaHours;
            this.state.pointingDecDeg = this.state.gotoTargetDecDeg;
            this.state.pointingSource = 'goto';
            this.state.gotoProgress = 1;
          }
        }
        if (st !== prev) {
          if (st === 1) {
            this.pushLog('ok', `${this.state.activeTargetName || '대상'} 자동 추적 중`);
          } else if (st === 0 || st === 3) {
            this.pushLog('info', '대상 추적 정지됨');
          }
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_ASTRO_ONE_CLICK_GOTO: {
        // notify.proto: message OneClickGotoState { oneof current_state { AstroAutoFocusState = 1; AstroCalibrationState = 2; AstroGotoState = 3; AstroTrackingState = 4; } }
        const f1 = map.get(1);
        const f2 = toBuf(map.get(2));
        const f3 = toBuf(map.get(3));
        const f4 = toBuf(map.get(4));

        if (f1 !== undefined && !Buffer.isBuffer(f1)) {
          // Scalar fallback if a firmware build sends legacy enum state directly in field 1
          const st = toInt(f1, 0);
          const name = toStr(map.get(2));
          if (name) this.state.activeTargetName = name;
          const phaseLabels: Record<number, string> = {
            0: '대기',
            1: '초기화',
            2: '별 정렬(캘리브레이션)',
            3: 'GoTo 이동 중',
            4: '플레이트 솔빙 보정 중',
            5: '도입 완료 · 추적 중',
          };
          if (st >= 1 && st <= 4) {
            this.state.oneClickGotoActive = true;
            this.state.oneClickGotoPhase = phaseLabels[st] ?? `진행 중 (${st})`;
            this.state.gotoState = st === 4 ? 4 : 1;
          } else {
            this.state.oneClickGotoActive = false;
            this.state.oneClickGotoPhase = st === 5 ? phaseLabels[5] : null;
            if (st === 5) {
              this.stopGotoTimers();
              this.state.gotoState = 0;
              this.state.trackingState = 1;
              if (this.state.gotoTargetRaHours !== null && this.state.gotoTargetDecDeg !== null) {
                this.state.pointingRaHours = this.state.gotoTargetRaHours;
                this.state.pointingDecDeg = this.state.gotoTargetDecDeg;
                this.state.pointingSource = 'goto';
                this.state.gotoProgress = 1;
              }
            } else {
              this.state.gotoState = 0;
            }
          }
        } else if (Buffer.isBuffer(f1)) {
          try {
            const afMap = fieldMap(decodeWireFields(f1));
            const afSt = toInt(afMap.get(1), 0);
            this.state.autofocusState = afSt;
            this.state.oneClickGotoActive = afSt === 1;
            this.state.oneClickGotoPhase = afSt === 1 ? '원클릭 GoTo: 자동 초점(AF)' : null;
          } catch {
            // ignore nested parse error
          }
        } else if (f2) {
          try {
            const calMap = fieldMap(decodeWireFields(f2));
            const calSt = toInt(calMap.get(1), 0);
            this.state.calibrationState = calSt;
            this.state.oneClickGotoActive = calSt === 1 || calSt === 4;
            this.state.oneClickGotoPhase =
              calSt === 4
                ? '원클릭 GoTo: 별 정렬 플레이트 솔빙 중'
                : calSt === 1
                ? '원클릭 GoTo: 별 정렬(캘리브레이션) 중'
                : null;
          } catch {
            // ignore nested parse error
          }
        } else if (f3) {
          try {
            const gotoMap = fieldMap(decodeWireFields(f3));
            const gotoSt = toInt(gotoMap.get(1), 0);
            const name = toStr(gotoMap.get(2));
            if (name) this.state.activeTargetName = name;
            const prevGotoSt = this.state.gotoState;
            this.state.gotoState = gotoSt;
            if (gotoSt === 1 || gotoSt === 4) {
              this.state.oneClickGotoActive = true;
              this.state.oneClickGotoPhase =
                gotoSt === 4 ? '원클릭 GoTo: 플레이트 솔빙 보정 중' : '원클릭 GoTo: 대상 이동 중';
            } else {
              this.state.oneClickGotoActive = false;
              this.state.oneClickGotoPhase = null;
              // IDLE only counts as arrival after a plate-solving (4) phase.
              if (
                gotoSt === 0 &&
                prevGotoSt === 4 &&
                this.state.gotoTargetRaHours !== null &&
                this.state.gotoTargetDecDeg !== null
              ) {
                this.stopGotoTimers();
                this.state.pointingRaHours = this.state.gotoTargetRaHours;
                this.state.pointingDecDeg = this.state.gotoTargetDecDeg;
                this.state.pointingSource = 'goto';
                this.state.gotoProgress = 1;
              }
            }
          } catch {
            // ignore nested parse error
          }
        } else if (f4) {
          try {
            const trkMap = fieldMap(decodeWireFields(f4));
            const trkSt = toInt(trkMap.get(1), 0);
            const name = toStr(trkMap.get(2));
            if (name) this.state.activeTargetName = name;
            this.state.trackingState = trkSt;
            this.state.oneClickGotoActive = false;
            if (trkSt === 1) {
              this.stopGotoTimers();
              this.state.gotoState = 0;
              this.state.oneClickGotoPhase = '도입 완료 · 추적 중';
              if (this.state.gotoTargetRaHours !== null && this.state.gotoTargetDecDeg !== null) {
                this.state.pointingRaHours = this.state.gotoTargetRaHours;
                this.state.pointingDecDeg = this.state.gotoTargetDecDeg;
                this.state.pointingSource = 'goto';
                this.state.gotoProgress = 1;
              }
            } else {
              this.state.oneClickGotoPhase = null;
            }
          } catch {
            // ignore nested parse error
          }
        }
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_EQ_SOLVING_STATE: {
        const st = toInt(map.get(1), 0);
        const prev = this.state.eqSolvingState;
        this.state.eqSolvingState = st;
        if (st !== prev) {
          this.pushLog(
            'info',
            st === 1
              ? 'EQ 극축 정렬(별 인식) 계산 진행 중...'
              : st === 0 || st === 3
              ? 'EQ 극축 정렬 상태 대기'
              : `EQ 극축 정렬 상태(${st})`
          );
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.ASTRO_START_EQ_SOLVING: {
        // ResStartEqSolving: double azi_err = 1; double alt_err = 2; int32 code = 3;
        const code = toInt(map.get(3), 0);
        if (code === 0 && (map.has(1) || map.has(2))) {
          const aziErr = toNumber(map.get(1), 0);
          const altErr = toNumber(map.get(2), 0);
          this.state.eqAziErrDeg = Number(aziErr.toFixed(2));
          this.state.eqAltErrDeg = Number(altErr.toFixed(2));
          this.state.eqSolvingState = 0;
          this.pushLog(
            'ok',
            `EQ 극축 정렬 측정 완료 — 방위 오차 ${aziErr >= 0 ? '+' : ''}${aziErr.toFixed(2)}° · 고도 오차 ${altErr >= 0 ? '+' : ''}${altErr.toFixed(2)}°`
          );
        } else if (code !== 0 && !this.isAwaitingReply(pkt.cmd)) {
          // (When startEqSolving() is still waiting, it reports the error itself.)
          this.state.eqSolvingState = 0;
          this.pushLog('error', `EQ 극축 정렬 실패: ${translateDwarfError(code)}`);
        }
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_CAPTURE_RAW_LIVE_STACKING:
      case DWARF_CMD.NOTIFY_STATE_WIDE_CAPTURE_RAW_LIVE_STACKING: {
        const st = toInt(map.get(1), 0);
        const isWideNotif = pkt.cmd === DWARF_CMD.NOTIFY_STATE_WIDE_CAPTURE_RAW_LIVE_STACKING;
        const prev = this.state.captureState;
        this.state.captureState = st;
        if (st === 1) {
          this.captureRunningConfirmed = true;
          this.state.activeCaptureChannel = isWideNotif ? 'wide' : 'tele';
          this.state.captureWarningCode = null;
          this.state.captureWarningMessage = null;
        } else if (st === 0 || st === 3) {
          this.state.activeCaptureChannel = null;
          // Only a running → idle/stopped transition ends the session goal; an idle echo
          // that arrives right after the start request must not clear it.
          // (startCapture() sets captureState = 1 locally, so use the notification-confirmed flag.)
          if (this.captureRunningConfirmed) {
            this.captureGoal = null;
            this.captureAutoStopSent = false;
            this.captureRunningConfirmed = false;
          }
        }
        if (st !== prev) {
          this.pushLog(
            st === 1 ? 'ok' : 'info',
            st === 1
              ? `${isWideNotif ? '광각 ' : ''}라이브 스태킹 촬영 시작됨`
              : `${isWideNotif ? '광각 ' : ''}라이브 스태킹 촬영 종료됨`
          );
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_PROGRESS_CAPTURE_RAW_LIVE_STACKING:
      case DWARF_CMD.NOTIFY_PROGRESS_WIDE_CAPTURE_RAW_LIVE_STACKING: {
        // ProgressCaptureRawLiveStacking: total_count=1, current_count=3, stacked_count=4, target_name=7
        const fwTotal = toInt(map.get(1), this.state.totalFrameCount);
        this.state.totalFrameCount = this.captureGoal ?? fwTotal;
        this.state.currentFrameCount = toInt(map.get(3), this.state.currentFrameCount);
        this.state.stackedCount = toInt(map.get(4), this.state.stackedCount);
        const tName = toStr(map.get(7));
        if (tName) this.state.activeTargetName = tName;
        // The firmware resets the stack count to 999 at capture start (dwarf-relay protocol
        // notes), so it may keep shooting past the user's goal. Stop it ourselves.
        if (
          this.captureGoal !== null &&
          !this.captureAutoStopSent &&
          this.state.currentFrameCount >= this.captureGoal
        ) {
          this.captureAutoStopSent = true;
          const isWideProgress = pkt.cmd === DWARF_CMD.NOTIFY_PROGRESS_WIDE_CAPTURE_RAW_LIVE_STACKING;
          try {
            this.sendRaw(
              MODULE_ID.ASTRO,
              isWideProgress
                ? DWARF_CMD.ASTRO_STOP_WIDE_CAPTURE_LIVE_STACKING
                : DWARF_CMD.ASTRO_STOP_CAPTURE_RAW_LIVE_STACKING,
              Buffer.alloc(0)
            );
            this.pushLog(
              'ok',
              `목표 ${this.captureGoal}장 촬영 완료 (스택 성공 ${this.state.stackedCount}장) — 라이브 스태킹 자동 정지 요청`
            );
            if (this.state.stackedCount < Math.ceil(this.state.currentFrameCount / 2)) {
              // Frames were shot but most could not be aligned into the stack.
              this.pushLog(
                'warn',
                `찍은 ${this.state.currentFrameCount}장 중 ${this.state.stackedCount}장만 스택에 합쳐졌습니다. 별을 맞추지 못한 프레임은 빠집니다 — GoTo로 대상을 잡은 뒤(별 정렬 필요) 촬영하거나, 초점·구름·노출을 확인하세요.`
              );
            }
            break;
          } catch {
            // socket closed; state notifications / reconnect will resolve it
          }
        }
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_CAPTURE_RAW_DARK:
      case DWARF_CMD.NOTIFY_STATE_CAPTURE_WIDE_RAW_DARK: {
        this.state.darkCaptureState = toInt(map.get(1), 0);
        if (this.state.darkCaptureState === 0) {
          this.state.darkProgressPct = null;
          this.state.darkRemainingSec = null;
        }
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_PROGRESS_CAPTURE_RAW_DARK: {
        this.state.darkProgressPct = toInt(map.get(1), 0);
        this.state.darkRemainingSec = toInt(map.get(2), 0);
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_FOCUS_POSITION: {
        // Some DWARF firmware builds send { 1: focus }, others send { 1: code(0), 2: focus }.
        const f1 = map.has(1) ? toNumber(map.get(1), -1) : -1;
        const f2 = map.has(2) ? toNumber(map.get(2), -1) : -1;
        if (f1 === 0 && f2 > 0 && f2 <= 5000) {
          this.state.focusPosition = Math.round(f2);
        } else if (f1 >= 0 && f1 <= 5000) {
          this.state.focusPosition = Math.round(f1);
        } else if (f2 >= 0 && f2 <= 5000) {
          this.state.focusPosition = Math.round(f2);
        }
        this.emitStatus();
        break;
      }
      case DWARF_CMD.FOCUS_MANUAL_SINGLE_STEP_FOCUS:
      case DWARF_CMD.FOCUS_STOP_MANUAL_CONTINU_FOCUS: {
        const code = toInt(map.get(1), 0);
        if (code === 0 && map.has(2)) {
          const reportedPos = toNumber(map.get(2), -1);
          if (reportedPos >= 0 && reportedPos <= 5000) {
            this.state.focusPosition = Math.round(reportedPos);
            this.emitStatus();
          }
        }
        break;
      }
      case DWARF_CMD.CAMERA_TELE_GET_ALL_PARAMS: {
        // Parse repeated CommonParam (field 1) for any focus param entry if exposed by firmware
        try {
          const allFields = decodeWireFields(pkt.data);
          for (const f of allFields) {
            if (f.field === 1 && Buffer.isBuffer(f.value)) {
              const pMap = fieldMap(decodeWireFields(f.value));
              const id = toInt(pMap.get(1), -1);
              // Focus parameter IDs in DWARF camera params (typically 7 or 8 on D2/D3/mini when exposed)
              if (id === 7 || id === 8) {
                const cont = pMap.has(4) ? toNumber(pMap.get(4), -1) : -1;
                const idx = pMap.has(3) ? toNumber(pMap.get(3), -1) : -1;
                const candidate = cont >= 0 && cont <= 2000 ? cont : idx >= 0 && idx <= 2000 ? idx : -1;
                if (candidate >= 0 && this.state.focusPosition === null) {
                  this.state.focusPosition = Math.round(candidate);
                }
              }
            }
          }
          if (this.state.focusPosition !== null) {
            this.emitStatus();
          }
        } catch {
          // ignore parse mismatch across firmware versions
        }
        break;
      }
      case DWARF_CMD.NOTIFY_ASTRO_AUTO_FOCUS_STATE:
      case DWARF_CMD.NOTIFY_ASTRO_AUTO_FOCUS_FAST_STATE: {
        const st = toInt(map.get(1), 0);
        const prev = this.state.autofocusState;
        this.state.autofocusState = st;
        if (st !== prev) {
          this.pushLog(
            st === 1 ? 'info' : 'ok',
            st === 1 ? '천문 자동 초점(AF) 진행 중...' : '천문 자동 초점(AF) 종료'
          );
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_SWITCH_SHOOTING_MODE: {
        if (map.has(3)) this.state.shootingMode = toInt(map.get(3), 0);
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_GENERAL_INT_PARAM: {
        // notify.proto GeneralIntParam: uint64 param_id = 1; int32 mode = 2; int32 value = 3;
        const paramId = toUint64(map.get(1));
        const mode = toInt(map.get(2), 1);
        const val = toInt(map.get(3), 0);
        let updated = false;
        if (paramId === PARAM_ID.ASTRO_EXPOSURE && this.state.lastCaptureParams) {
          const expOpt = this.model.exposures.find((e) => e.index === val);
          this.state.lastCaptureParams = {
            ...this.state.lastCaptureParams,
            expMode: mode === 0 ? 'auto' : 'manual',
            exposureName: expOpt ? expOpt.name : this.state.lastCaptureParams.exposureName,
          };
          updated = true;
        } else if (paramId === PARAM_ID.ASTRO_GAIN && this.state.lastCaptureParams) {
          const gainOpt =
            this.model.gains.find((g) => g.value === val) ??
            this.model.gains.find((g) => g.index === val);
          if (gainOpt) {
            this.state.lastCaptureParams = { ...this.state.lastCaptureParams, gain: gainOpt.value };
            updated = true;
          }
        } else if (paramId === PARAM_ID.ASTRO_IR_FILTER_TELE && this.state.lastCaptureParams) {
          const filterOpt = this.model.filters.find((f) => f.index === val);
          if (filterOpt) {
            this.state.lastCaptureParams = {
              ...this.state.lastCaptureParams,
              filterKey: filterOpt.key,
            };
            updated = true;
          }
        } else if (paramId === PARAM_ID.ASTRO_STACK_COUNT_TELE && this.captureGoal !== null) {
          // dwarf-relay: "Capture start resets stackCount to 999". Don't let that echo
          // overwrite the user's frame goal while a capture is running.
        } else if (paramId === PARAM_ID.ASTRO_STACK_COUNT_TELE && val >= 1 && val <= 999) {
          this.state.totalFrameCount = val;
          if (this.state.lastCaptureParams) {
            this.state.lastCaptureParams = { ...this.state.lastCaptureParams, stackCount: val };
          }
          updated = true;
        } else if (paramId === PARAM_ID.ASTRO_STACK_BINNING && this.state.lastCaptureParams) {
          this.state.lastCaptureParams = {
            ...this.state.lastCaptureParams,
            binning: val === 1 ? '2x2' : '1x1',
          };
          updated = true;
        } else if (paramId === PARAM_ID.ASTRO_STACK_FORMAT && this.state.lastCaptureParams) {
          this.state.lastCaptureParams = {
            ...this.state.lastCaptureParams,
            stackFormat: val === 1 ? 'tiff' : 'fits',
          };
          updated = true;
        } else if (paramId === PARAM_ID.ASTRO_EXPOSURE_WIDE && this.state.lastWideCaptureParams) {
          const expOpt = this.model.wideExposures.find((e) => e.index === val);
          this.state.lastWideCaptureParams = {
            ...this.state.lastWideCaptureParams,
            expMode: mode === 0 ? 'auto' : 'manual',
            exposureName: expOpt ? expOpt.name : this.state.lastWideCaptureParams.exposureName,
          };
          updated = true;
        } else if (paramId === PARAM_ID.ASTRO_GAIN_WIDE && this.state.lastWideCaptureParams) {
          const gainOpt =
            this.model.wideGains.find((g) => g.value === val) ??
            this.model.wideGains.find((g) => g.index === val);
          if (gainOpt) {
            this.state.lastWideCaptureParams = {
              ...this.state.lastWideCaptureParams,
              gain: gainOpt.value,
            };
            updated = true;
          }
        } else if (paramId === PARAM_ID.ASTRO_STACK_COUNT_WIDE && this.captureGoal !== null) {
          // Same 999 reset echo on the wide channel — keep the user's goal.
        } else if (
          paramId === PARAM_ID.ASTRO_STACK_COUNT_WIDE &&
          this.state.lastWideCaptureParams &&
          val >= 1 &&
          val <= 999
        ) {
          this.state.lastWideCaptureParams = {
            ...this.state.lastWideCaptureParams,
            stackCount: val,
          };
          updated = true;
        }
        if (updated) {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK: {
        // Firmware reply carries error code in field 1 (or field 2 on some motor replies)
        const code = map.has(1) ? toInt(map.get(1), 0) : map.has(2) ? toInt(map.get(2), 0) : 0;
        if (code !== 0) {
          const now = Date.now();
          if (now - this.lastJoystickErrLogAt >= 2000) {
            this.lastJoystickErrLogAt = now;
            this.pushLog('warn', `아날로그 조이스틱 응답: ${translateDwarfError(code)}`);
          }
        }
        break;
      }
      case DWARF_CMD.STEP_MOTOR_GET_POSITION: {
        const id = toInt(map.get(1), 0);
        const code = toInt(map.get(2), 0);
        if (code === 0 && map.has(3)) {
          const pos = toNumber(map.get(3), 0);
          if (id === 1) this.state.rotationDeg = pos;
          if (id === 2) this.state.pitchDeg = pos;
          this.syncPointingFromMotorOrFallback();
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.DEVICE_CONFIG_GET_STATE_INFO: {
        if (map.has(1)) this.state.shootingMode = toInt(map.get(1), 0);
        // Field 2: TeleCameraStateInfo (h_fov=3, v_fov=4, cmos_temperature=7)
        const teleBuf = toBuf(map.get(2));
        if (teleBuf) {
          try {
            const teleMap = fieldMap(decodeWireFields(teleBuf));
            const hFov = teleMap.has(3) ? toNumber(teleMap.get(3), 0) : 0;
            const vFov = teleMap.has(4) ? toNumber(teleMap.get(4), 0) : 0;
            if (hFov > 0.2 && hFov < 20) this.state.fovWidthDeg = Number(hFov.toFixed(2));
            if (vFov > 0.2 && vFov < 20) this.state.fovHeightDeg = Number(vFov.toFixed(2));
            const cmosBuf = toBuf(teleMap.get(7));
            if (cmosBuf) {
              const cMap = fieldMap(decodeWireFields(cmosBuf));
              if (cMap.has(1)) this.state.cmosTempTeleC = toInt(cMap.get(1), 0);
            }
          } catch {
            // ignore nested parse error
          }
        }
        // Field 3: WideCameraStateInfo (h_fov=3, v_fov=4, cmos_temperature=7)
        const wideBuf = toBuf(map.get(3));
        if (wideBuf) {
          try {
            const wideMap = fieldMap(decodeWireFields(wideBuf));
            const hFov = wideMap.has(3) ? toNumber(wideMap.get(3), 0) : 0;
            const vFov = wideMap.has(4) ? toNumber(wideMap.get(4), 0) : 0;
            if (hFov > 10 && hFov < 120) this.state.wideFovWidthDeg = Number(hFov.toFixed(2));
            if (vFov > 5 && vFov < 90) this.state.wideFovHeightDeg = Number(vFov.toFixed(2));
            const cmosBuf = toBuf(wideMap.get(7));
            if (cmosBuf) {
              const cMap = fieldMap(decodeWireFields(cmosBuf));
              if (cMap.has(1)) this.state.cmosTempWideC = toInt(cMap.get(1), 0);
            }
          } catch {
            // ignore nested parse error
          }
        }
        // Field 4: FocusMotorStateInfo (focus_position=2 -> pos=1)
        const focusBuf = toBuf(map.get(4));
        if (focusBuf) {
          try {
            const fMap = fieldMap(decodeWireFields(focusBuf));
            const posBuf = toBuf(fMap.get(2));
            if (posBuf) {
              const pMap = fieldMap(decodeWireFields(posBuf));
              if (pMap.has(1)) {
                const pos = toNumber(pMap.get(1), -1);
                if (pos >= 0 && pos <= 5000) this.state.focusPosition = Math.round(pos);
              }
            }
          } catch {
            // ignore nested parse error
          }
        }
        // Field 6: DeviceStateInfo
        const devBuf = toBuf(map.get(6));
        if (devBuf) {
          try {
            const devMap = fieldMap(decodeWireFields(devBuf));
            const rgbBuf = toBuf(devMap.get(1));
            if (rgbBuf) {
              const rMap = fieldMap(decodeWireFields(rgbBuf));
              if (rMap.has(1)) this.state.rgbLightOn = toInt(rMap.get(1), 0) !== 0;
            }
            const pindBuf = toBuf(devMap.get(2));
            if (pindBuf) {
              const pMap = fieldMap(decodeWireFields(pindBuf));
              if (pMap.has(1)) this.state.powerIndOn = toInt(pMap.get(1), 0) !== 0;
            }
            const chgBuf = toBuf(devMap.get(3));
            if (chgBuf) {
              const chgMap = fieldMap(decodeWireFields(chgBuf));
              if (chgMap.has(1)) this.state.chargingState = toInt(chgMap.get(1), 0);
            }
            const storageBuf = toBuf(devMap.get(4));
            if (storageBuf) {
              const sMap = fieldMap(decodeWireFields(storageBuf));
              const avail = toNumber(sMap.get(1), 0);
              const total = toNumber(sMap.get(2), 0);
              const normalized = this.normalizeFirmwareStoragePairMb(avail, total);
              if (normalized) {
                this.state.sdAvailableMb = normalized.availMb;
                this.state.sdTotalMb = normalized.totalMb;
                this.state.storageSource = this.model.key === 'dwarfmini' ? 'emmc' : 'sdcard';
              }
            }
            const tempBuf = toBuf(devMap.get(7));
            if (tempBuf) {
              const tMap = fieldMap(decodeWireFields(tempBuf));
              if (tMap.has(2)) this.state.temperatureC = toInt(tMap.get(2), 0);
            }
            const bodyBuf = toBuf(devMap.get(8));
            if (bodyBuf) {
              const bMap = fieldMap(decodeWireFields(bodyBuf));
              const bm = toInt(bMap.get(1), 0);
              this.state.bodyMode = bm === 1 ? 'eq' : bm === 2 ? 'azi' : 'unknown';
            }
            const batBuf = toBuf(devMap.get(9));
            if (batBuf) {
              const batMap = fieldMap(decodeWireFields(batBuf));
              if (batMap.has(1)) this.state.batteryPct = toInt(batMap.get(1), 0);
            }
          } catch {
            // ignore nested parse error
          }
        }
        // Field 8: ConnectionStateInfo (host_slave_mode=1 -> mode=1, lock=2)
        const connBuf = toBuf(map.get(8));
        if (connBuf) {
          try {
            const cMap = fieldMap(decodeWireFields(connBuf));
            const hsBuf = toBuf(cMap.get(1));
            if (hsBuf) {
              const hsMap = fieldMap(decodeWireFields(hsBuf));
              if (hsMap.has(1)) this.state.hostSlaveMode = toInt(hsMap.get(1), 0);
              if (hsMap.has(2)) this.state.hostLock = toInt(hsMap.get(2), 0) !== 0;
            }
          } catch {
            // ignore nested parse error
          }
        }
        this.emitStatus();
        break;
      }
      default:
        break;
    }
  }

  // ==========================================================================
  // High-Level Telescope Control Commands
  // ==========================================================================

  public async prepare(lat: number, lon: number, timezone: string): Promise<DwarfTelemetrySnapshot> {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new DwarfValidationError('관측지 위도(-90 ~ 90)가 올바르지 않습니다.');
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      throw new DwarfValidationError('관측지 경도(-180 ~ 180)가 올바르지 않습니다.');
    }
    this.observerLat = lat;
    this.observerLon = lon;
    const tz = timezone?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    // ReqSetTime.timezone_offset must match the zone sent with 13001. Derive it from `tz`
    // instead of the server's own clock zone (they differ when the browser's zone differs
    // from the PC/Electron host running server.ts).
    const utcOffsetHours = utcOffsetHoursForZone(tz, Date.now());
    const timestampSec = Math.floor(Date.now() / 1000);

    this.ensureConnected();
    this.pushLog('info', `시간·위치(${lat.toFixed(2)}°, ${lon.toFixed(2)}°) 및 천문 모드 초기화 중...`);

    if (this.simMode) {
      this.state.preparedAt = Date.now();
      this.state.shootingMode = 2;
      this.pushLog('ok', `[시뮬레이션] 관측지(${lat.toFixed(2)}°, ${lon.toFixed(2)}°)·시간(${tz}) 및 천문 모드 준비 완료`);
      return this.getSnapshot();
    }

    const rTime = await this.callCommand(
      MODULE_ID.SYSTEM,
      DWARF_CMD.SYSTEM_SET_TIME,
      encodeReqSetTime(timestampSec, utcOffsetHours)
    );
    this.assertReplyOk('시간 동기화', rTime);
    await this.delay(120);

    const rTz = await this.callCommand(
      MODULE_ID.SYSTEM,
      DWARF_CMD.SYSTEM_SET_TIME_ZONE,
      encodeReqSetTimezone(tz)
    );
    this.assertReplyOk('시간대 설정', rTz);
    await this.delay(120);

    const rLoc = await this.callCommand(
      MODULE_ID.SYSTEM,
      DWARF_CMD.SYSTEM_SET_LOCATION,
      encodeReqSetLocation(lat, lon)
    );
    this.assertReplyOk('GPS 좌표 설정', rLoc);
    await this.delay(150);

    await this.callCommand(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_GO_LIVE, Buffer.alloc(0), 8000).catch(
      () => undefined
    );
    await this.delay(200);

    const rMode = await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_MODE,
      encodeReqSwitchShootingMode(2)
    );
    this.assertReplyOk('천문 촬영 모드 전환', rMode, 1, [-16602]);
    await this.delay(220);

    const rEnter = await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
      encodeReqEnterCamera(this.getCameraEncodeType())
    );
    this.assertReplyOk('망원 카메라 진입', rEnter, 1, [-16602]);
    await this.delay(220);

    const rTech = await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_TECH,
      encodeReqSwitchShootingTech(2)
    );
    this.assertReplyOk('딥스카이 촬영 기법 선택', rTech, 1, [-16602]);
    await this.delay(180);

    this.state.preparedAt = Date.now();
    this.state.shootingMode = 2;
    this.pushLog('ok', '관측지·시간 동기화 및 천문 모드 준비 완료');
    return this.getSnapshot();
  }

  public async startCalibration(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.state.calibrationState = 1;
    this.pushLog('info', '천문 캘리브레이션(별 정렬) 요청 전송');

    if (this.simMode) {
      this.scheduleSimTimer(() => {
        if (this.state.calibrationState !== 1) return;
        this.state.calibrationState = 4;
        this.pushLog('info', '[시뮬레이션] 캘리브레이션 플레이트 솔빙(별 인식) 중...');
      }, 1100);
      this.scheduleSimTimer(() => {
        if (this.state.calibrationState === 0) return;
        this.state.calibrationState = 0;
        this.state.calibrationAzi = this.state.rotationDeg ?? 180;
        this.state.calibrationAlt = this.state.pitchDeg ?? 45;
        this.pushLog('ok', '[시뮬레이션] 천문 캘리브레이션(별 정렬) 완료');
      }, 2600);
      return this.getSnapshot();
    }

    this.sendRaw(
      MODULE_ID.ASTRO,
      DWARF_CMD.ASTRO_START_CALIBRATION,
      encodeReqStartCalibration(this.observerLon, this.observerLat)
    );

    // Watch briefly (2s) for an immediate synchronous refusal code
    try {
      const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_CALIBRATION, 2000);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      if (code !== 0) {
        this.state.calibrationState = 0;
        const msg = `캘리브레이션 시작 실패: ${translateDwarfError(code)}`;
        this.pushLog('error', msg);
        throw new DwarfCommandError(msg, code, 502);
      }
      // code === 0 is the firmware ACK that calibration started; completion arrives via NOTIFY_CALIBRATION_RESULT / NOTIFY_STATE_ASTRO_CALIBRATION
      this.pushLog('info', '캘리브레이션 명령 승인됨 (진행 중...)');
    } catch (err) {
      if (err instanceof DwarfCommandError && err.statusCode === 504) {
        // Running asynchronously; status notifications will update calibrationState
      } else {
        throw err;
      }
    }
    return this.getSnapshot();
  }

  public async stopCalibration(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!this.simMode) {
      this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_STOP_CALIBRATION, Buffer.alloc(0));
    }
    this.state.calibrationState = 0;
    this.pushLog('info', '캘리브레이션 중단 요청');
    return this.getSnapshot();
  }

  public async startEqSolving(lat?: number, lon?: number): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (typeof lat === 'number' && Number.isFinite(lat)) {
      this.observerLat = Math.max(-90, Math.min(90, lat));
    }
    if (typeof lon === 'number' && Number.isFinite(lon)) {
      this.observerLon = Math.max(-180, Math.min(180, lon));
    }
    this.state.eqSolvingState = 1;
    this.pushLog(
      'info',
      `EQ 극축 정렬(Polar Alignment) 측정 시작 (${this.observerLat.toFixed(2)}°, ${this.observerLon.toFixed(2)}°)`
    );

    if (this.simMode) {
      this.scheduleSimTimer(() => {
        if (this.state.eqSolvingState !== 1) return;
        // Simulated small polar alignment error so user can inspect directional adjustment guides
        const prevAzi = this.state.eqAziErrDeg;
        const prevAlt = this.state.eqAltErrDeg;
        const nextAzi = prevAzi !== null ? Number((prevAzi * 0.35).toFixed(2)) : 1.45;
        const nextAlt = prevAlt !== null ? Number((prevAlt * 0.35).toFixed(2)) : -0.82;
        this.state.eqAziErrDeg = nextAzi;
        this.state.eqAltErrDeg = nextAlt;
        this.state.eqSolvingState = 0;
        this.pushLog(
          'ok',
          `[시뮬레이션] EQ 극축 오차 계산 완료 — 방위 ${nextAzi >= 0 ? '+' : ''}${nextAzi}°, 고도 ${nextAlt >= 0 ? '+' : ''}${nextAlt}°`
        );
      }, 2200);
      return this.getSnapshot();
    }

    this.sendRaw(
      MODULE_ID.ASTRO,
      DWARF_CMD.ASTRO_START_EQ_SOLVING,
      encodeReqStartEqSolving(this.observerLon, this.observerLat)
    );

    try {
      const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_EQ_SOLVING, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(3), 0);
      if (code !== 0) {
        this.state.eqSolvingState = 0;
        const msg = `EQ 극축 정렬 실패: ${translateDwarfError(code)}`;
        this.pushLog('error', msg);
        throw new DwarfCommandError(msg, code, 502);
      }
    } catch (err) {
      if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
    }
    return this.getSnapshot();
  }

  public async stopEqSolving(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!this.simMode) {
      this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_STOP_EQ_SOLVING, Buffer.alloc(0));
    }
    this.state.eqSolvingState = 0;
    this.pushLog('info', 'EQ 극축 정렬 중단 요청');
    return this.getSnapshot();
  }

  public async setRgbLight(on: boolean): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!this.simMode) {
      const cmd = on ? DWARF_CMD.RGB_POWER_OPEN_RGB : DWARF_CMD.RGB_POWER_CLOSE_RGB;
      const res = await this.callCommand(MODULE_ID.RGB_POWER, cmd, Buffer.alloc(0), 4000);
      this.assertReplyOk('RGB 링 LED 제어', res);
    }
    this.state.rgbLightOn = on;
    this.pushLog('ok', `본체 RGB 링 LED ${on ? '켜짐' : '꺼짐 (야간 관측 모드)'}`);
    return this.getSnapshot();
  }

  public async setPowerIndicator(on: boolean): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!this.simMode) {
      const cmd = on ? DWARF_CMD.RGB_POWER_POWERIND_ON : DWARF_CMD.RGB_POWER_POWERIND_OFF;
      const res = await this.callCommand(MODULE_ID.RGB_POWER, cmd, Buffer.alloc(0), 4000);
      this.assertReplyOk('전원 표시 LED 제어', res);
    }
    this.state.powerIndOn = on;
    this.pushLog('ok', `전원 표시 LED ${on ? '켜짐' : '꺼짐'}`);
    return this.getSnapshot();
  }

  public async setMasterLock(lock: boolean): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    let effectiveLock = lock;
    if (!this.simMode) {
      // DWARF mini / DWARF 3 firmware often answers SYSTEM_SET_MASTERLOCK (13004)
      // via NOTIFY_WS_HOST_SLAVE_MODE (15223: field 1 = mode, field 2 = lock) instead of 13004.
      const { pkt, fields } = await this.callAnyCommand(
        MODULE_ID.SYSTEM,
        DWARF_CMD.SYSTEM_SET_MASTERLOCK,
        encodeReqSetMasterLock(lock),
        [DWARF_CMD.SYSTEM_SET_MASTERLOCK, DWARF_CMD.NOTIFY_WS_HOST_SLAVE_MODE],
        5000
      );
      if (pkt.cmd === DWARF_CMD.SYSTEM_SET_MASTERLOCK) {
        this.assertReplyOk('호스트 제어권 잠금(Master Lock)', fields);
        this.state.hostSlaveMode = lock ? 0 : this.state.hostSlaveMode;
      } else {
        const mode = toInt(fields.get(1), 0);
        const reportedLock = fields.has(2) ? toInt(fields.get(2), 0) !== 0 : lock;
        this.state.hostSlaveMode = mode;
        effectiveLock = reportedLock;
        if (lock && !reportedLock && mode !== 0) {
          const msg =
            '다른 클라이언트(DWARFLAB 앱 등)가 호스트 제어권을 점유 중이라 Master Lock을 획득할 수 없습니다.';
          this.pushLog('warn', msg);
          throw new DwarfCommandError(msg, undefined, 409);
        }
      }
    }
    this.state.hostLock = effectiveLock;
    this.pushLog('ok', `호스트 제어권 잠금(Master Lock) ${effectiveLock ? '활성화' : '해제'}`);
    return this.getSnapshot();
  }

  public async autofocus(fast: boolean): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.state.autofocusState = 1;
    this.pushLog('info', fast ? '빠른 무한대 자동 초점(Fast AF) 시작' : '정밀 천문 자동 초점(Slow AF) 시작');

    if (this.simMode) {
      this.scheduleSimTimer(() => {
        if (this.state.autofocusState !== 1) return;
        this.state.autofocusState = 0;
        const baseFocus = this.state.focusPosition ?? 625;
        this.state.focusPosition = baseFocus + (fast ? 2 : 5);
        this.pushLog('ok', `[시뮬레이션] 자동 초점 완료 (초점 위치 ${this.state.focusPosition})`);
      }, fast ? 1400 : 2600);
      return this.getSnapshot();
    }

    this.sendRaw(
      MODULE_ID.FOCUS,
      DWARF_CMD.FOCUS_START_ASTRO_AUTO_FOCUS,
      encodeReqAstroAutoFocus(fast ? 1 : 0)
    );

    try {
      const pkt = await this.waitForPacket(DWARF_CMD.FOCUS_START_ASTRO_AUTO_FOCUS, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      if (code !== 0) {
        this.state.autofocusState = 0;
        const msg = `자동 초점 실패: ${translateDwarfError(code)}`;
        this.pushLog('error', msg);
        throw new DwarfCommandError(msg, code, 502);
      }
      // code === 0 acknowledges the AF sweep started; completion arrives via NOTIFY_ASTRO_AUTO_FOCUS_STATE
      this.pushLog('info', '자동 초점 명령 승인됨 (초점 스캔 중...)');
    } catch (err) {
      if (err instanceof DwarfCommandError && err.statusCode === 504) {
        // Still sweeping asynchronously; notifications will report completion
      } else {
        throw err;
      }
    }
    return this.getSnapshot();
  }

  public async stopAutofocus(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!this.simMode) {
      this.sendRaw(MODULE_ID.FOCUS, DWARF_CMD.FOCUS_STOP_ASTRO_AUTO_FOCUS, Buffer.alloc(0));
    }
    this.state.autofocusState = 0;
    this.pushLog('info', '자동 초점 중단 요청');
    return this.getSnapshot();
  }

  private async waitInterruptibleFocusPause(ms: number, token: number): Promise<boolean> {
    const endAt = Date.now() + ms;
    while (Date.now() < endAt) {
      if (token !== this.focusCancelToken || this.state.connectionState !== 'connected') {
        return false;
      }
      await this.delay(Math.min(40, Math.max(10, endAt - Date.now())));
    }
    return token === this.focusCancelToken && this.state.connectionState === 'connected';
  }

  private async executeVerifiedSingleFocusStep(
    direction: 'near' | 'far',
    token: number
  ): Promise<boolean> {
    if (token !== this.focusCancelToken || this.state.connectionState !== 'connected') {
      return false;
    }
    const dirSign = direction === 'far' ? 1 : -1;
    const protoDir: 0 | 1 = direction === 'far' ? 0 : 1;

    if (this.simMode) {
      // Simulate real stepper mechanical pulse & settle confirmation
      const ok = await this.waitInterruptibleFocusPause(110, token);
      if (!ok) return false;
      const current = this.state.focusPosition ?? 625;
      this.state.focusPosition = Math.max(0, Math.min(5000, current + dirSign));
      this.state.lastPacketAt = Date.now();
      this.emitStatus();
      return true;
    }

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }

    const prevPos = this.state.focusPosition;
    const startedAt = Date.now();
    // Wait for EITHER firmware command ACK (15001) OR position notification (15257)
    // so we confirm mechanical completion before ever sending the next step.
    const hwWait = this.waitForAnyPacket(
      [DWARF_CMD.FOCUS_MANUAL_SINGLE_STEP_FOCUS, DWARF_CMD.NOTIFY_FOCUS_POSITION],
      1800
    );
    try {
      this.sendRaw(
        MODULE_ID.FOCUS,
        DWARF_CMD.FOCUS_MANUAL_SINGLE_STEP_FOCUS,
        encodeReqManualSingleStepFocus(protoDir)
      );
    } catch {
      hwWait.catch(() => undefined);
      return false;
    }

    let hwRejected = false;
    try {
      const pkt = await hwWait;
      if (pkt.cmd === DWARF_CMD.FOCUS_MANUAL_SINGLE_STEP_FOCUS) {
        const fields = fieldMap(decodeWireFields(pkt.data));
        const code = toInt(fields.get(1), 0);
        if (code !== 0) {
          hwRejected = true;
          this.pushLog('warn', `수동 초점 스텝 거절/한계: ${translateDwarfError(code)}`);
        }
      }
    } catch {
      // Timeout waiting for ACK/notify: allow mechanical settle time before returning
    }

    // Ensure a minimum mechanical stepper travel duration (180ms) before any next step
    const elapsed = Date.now() - startedAt;
    if (elapsed < 180) {
      const stillActive = await this.waitInterruptibleFocusPause(180 - elapsed, token);
      if (!stillActive) return false;
    }

    if (hwRejected) {
      return false;
    }

    // If hardware didn't send an updated NOTIFY_FOCUS_POSITION yet, update local estimate conservatively
    if (this.state.focusPosition !== null && this.state.focusPosition === prevPos) {
      this.state.focusPosition = Math.max(0, Math.min(5000, this.state.focusPosition + dirSign));
    }
    this.emitStatus();
    return true;
  }

  public async moveFocusToPosition(targetPosition: number): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!Number.isFinite(targetPosition)) {
      throw new DwarfValidationError('목표 초점 위치 숫자를 입력해 주세요.');
    }
    const target = Math.round(targetPosition);
    if (target < 0 || target > 5000) {
      throw new DwarfValidationError('초점 위치는 0 ~ 5000 범위여야 합니다.');
    }

    this.stopFocusTimers();
    const prevOp = this.focusOpPromise;
    if (prevOp) {
      await Promise.race([prevOp, this.delay(1500)]).catch(() => undefined);
    }

    if (this.state.focusPosition === null && !this.simMode) {
      await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_GET_STATE_INFO,
        Buffer.alloc(0),
        2500
      ).catch(() => undefined);
    }

    if (this.state.focusPosition === null) {
      throw new DwarfValidationError(
        '현재 초점 위치를 아직 알 수 없습니다. 먼저 -1/+1 이동 또는 자동 초점(AF)을 1회 실행해 주세요.'
      );
    }

    if (this.state.focusPosition === target) {
      this.pushLog('ok', `현재 초점이 이미 목표 위치(${target})에 있습니다.`);
      return this.getSnapshot();
    }

    const token = ++this.focusCancelToken;
    const initialDir: 'near' | 'far' = this.state.focusPosition < target ? 'far' : 'near';
    const initialDiff = Math.abs(target - this.state.focusPosition);
    this.activeFocusDirection = initialDir;
    this.state.focusMoving = true;
    this.pushLog('info', `수동 초점 목표 위치 이동 시작: ${this.state.focusPosition} → ${target}`);

    this.focusStreamWatchdog = setTimeout(() => {
      if (token === this.focusCancelToken) {
        void this.stopManualFocusStream().catch(() => undefined);
      }
    }, 120000);

    const maxIterations = Math.min(5200, initialDiff + 24);
    const op = (async () => {
      try {
        let lastDir: 'near' | 'far' | null = null;
        for (let i = 0; i < maxIterations; i++) {
          if (token !== this.focusCancelToken || this.state.connectionState !== 'connected') {
            break;
          }
          const current = this.state.focusPosition;
          if (current === null || current === target) {
            break;
          }
          const stepDir: 'near' | 'far' = current < target ? 'far' : 'near';
          if (lastDir !== null && stepDir !== lastDir) {
            // One hardware step moved more than 1 unit and jumped past the target. Reversing
            // would just bounce around it until maxIterations, so stop at the closest point.
            this.pushLog(
              'info',
              `초점 목표(${target}) 근처에서 정지 — 현재 위치 ${current} (1스텝 이동량이 1보다 큼)`
            );
            break;
          }
          lastDir = stepDir;
          this.activeFocusDirection = stepDir;
          const moved = await this.executeVerifiedSingleFocusStep(stepDir, token);
          if (!moved) break;
          if (this.state.focusPosition === target) {
            break;
          }
          const keepGoing = await this.waitInterruptibleFocusPause(45, token);
          if (!keepGoing) break;
        }
        if (
          token === this.focusCancelToken &&
          this.state.connectionState === 'connected' &&
          this.state.focusPosition === target
        ) {
          this.pushLog('ok', `수동 초점 목표 위치(${target}) 이동 완료`);
        }
      } finally {
        if (token === this.focusCancelToken) {
          if (this.focusStreamWatchdog) {
            clearTimeout(this.focusStreamWatchdog);
            this.focusStreamWatchdog = null;
          }
          this.activeFocusDirection = null;
          this.state.focusMoving = false;
          this.emitStatus();
        }
      }
    })();

    this.focusOpPromise = op;
    return this.getSnapshot();
  }

  public async manualFocusStep(
    direction: 'near' | 'far',
    steps = 1
  ): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (direction !== 'near' && direction !== 'far') {
      throw new DwarfValidationError('초점 방향은 near 또는 far 여야 합니다.');
    }
    const clampedSteps = Math.max(
      1,
      Math.min(20, Number.isFinite(steps) ? Math.round(steps) : 1)
    );

    // Cancel any active hold/step loop and wait cleanly for the in-flight mechanical step to finish
    this.stopFocusTimers();
    const prevOp = this.focusOpPromise;
    if (prevOp) {
      await Promise.race([prevOp, this.delay(1500)]).catch(() => undefined);
    }

    const token = ++this.focusCancelToken;
    this.activeFocusDirection = direction;
    this.state.focusMoving = true;
    this.emitStatus();

    const op = (async () => {
      try {
        for (let i = 0; i < clampedSteps; i++) {
          const moved = await this.executeVerifiedSingleFocusStep(direction, token);
          if (!moved) break;
          if (i + 1 < clampedSteps) {
            // Mechanical settle pause between consecutive multi-step pulses
            const cont = await this.waitInterruptibleFocusPause(200, token);
            if (!cont) break;
          }
        }
      } finally {
        if (token === this.focusCancelToken) {
          this.activeFocusDirection = null;
          this.state.focusMoving = false;
          this.emitStatus();
        }
      }
    })();

    this.focusOpPromise = op;
    await op;
    return this.getSnapshot();
  }

  public async startManualFocusStream(
    direction: 'near' | 'far',
    speed = 1
  ): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (direction !== 'near' && direction !== 'far') {
      throw new DwarfValidationError('초점 방향은 near 또는 far 여야 합니다.');
    }
    // Map speed tiers (1=초미세, 2=미세, 3=보통) to safe mechanical settle intervals after hardware ACK.
    // Never use FOCUS_MANUAL_CONTINU_FOCUS (15002), which slews too fast for astronomical fine focus.
    const clampedSpeed = Math.max(
      1,
      Math.min(3, Number.isFinite(speed) ? Math.round(speed) : 1)
    );
    const settleMs = clampedSpeed === 1 ? 620 : clampedSpeed === 2 ? 340 : 170;

    this.stopFocusTimers();
    const prevOp = this.focusOpPromise;
    if (prevOp) {
      await Promise.race([prevOp, this.delay(1200)]).catch(() => undefined);
    }

    const token = ++this.focusCancelToken;
    this.activeFocusDirection = direction;
    this.state.focusMoving = true;
    this.emitStatus();

    // Safety watchdog so focus cannot run forever if browser tab disconnects mid-hold
    this.focusStreamWatchdog = setTimeout(() => {
      if (token === this.focusCancelToken) {
        void this.stopManualFocusStream().catch(() => undefined);
      }
    }, 15000);

    const op = (async () => {
      try {
        while (token === this.focusCancelToken && this.state.connectionState === 'connected') {
          const moved = await this.executeVerifiedSingleFocusStep(direction, token);
          if (!moved) break;
          const keepGoing = await this.waitInterruptibleFocusPause(settleMs, token);
          if (!keepGoing) break;
        }
      } finally {
        if (token === this.focusCancelToken) {
          if (this.focusStreamWatchdog) {
            clearTimeout(this.focusStreamWatchdog);
            this.focusStreamWatchdog = null;
          }
          this.activeFocusDirection = null;
          this.state.focusMoving = false;
          this.emitStatus();
        }
      }
    })();

    this.focusOpPromise = op;
    return this.getSnapshot();
  }

  public async stopManualFocusStream(): Promise<DwarfTelemetrySnapshot> {
    const wasRunning = this.activeFocusDirection !== null || this.state.focusMoving;
    this.stopFocusTimers();
    const inFlight = this.focusOpPromise;
    if (inFlight) {
      await Promise.race([inFlight, this.delay(800)]).catch(() => undefined);
    }
    if (!this.simMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.sendRaw(MODULE_ID.FOCUS, DWARF_CMD.FOCUS_STOP_MANUAL_CONTINU_FOCUS, Buffer.alloc(0));
      } catch {
        // ignore if already closing
      }
    }
    this.state.focusMoving = false;
    this.activeFocusDirection = null;
    if (wasRunning) {
      this.emitStatus();
    }
    return this.getSnapshot();
  }

  public async gotoTarget(params: {
    name: string;
    raHours: number;
    decDeg: number;
    solarSystemId?: string;
    lat?: number;
    lon?: number;
    gotoOnly?: boolean;
  }): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const cleanName = String(params.name || 'Target').trim().slice(0, 80) || 'Target';
    const { raHours, decDeg } = params;

    if (typeof params.lat === 'number' && Number.isFinite(params.lat)) {
      this.observerLat = Math.max(-90, Math.min(90, params.lat));
    }
    if (typeof params.lon === 'number' && Number.isFinite(params.lon)) {
      this.observerLon = Math.max(-180, Math.min(180, params.lon));
    }

    if (!params.solarSystemId) {
      if (!Number.isFinite(raHours) || raHours < 0 || raHours >= 24.0001) {
        throw new DwarfValidationError('적경(RA)은 0~24시간 범위여야 합니다.');
      }
      if (!Number.isFinite(decDeg) || decDeg < -90 || decDeg > 90) {
        throw new DwarfValidationError('적위(Dec)는 -90° ~ +90° 범위여야 합니다.');
      }
    }

    const validTargetRa = Number.isFinite(raHours) ? ((raHours % 24) + 24) % 24 : (this.state.pointingRaHours ?? 0);
    const validTargetDec = Number.isFinite(decDeg) ? Math.max(-89.9, Math.min(89.9, decDeg)) : (this.state.pointingDecDeg ?? 0);

    this.stopGotoTimers();
    this.syncPointingFromMotorOrFallback();
    const startRa = this.state.pointingRaHours ?? validTargetRa;
    const startDec = this.state.pointingDecDeg ?? validTargetDec;
    this.state.gotoStartRaHours = startRa;
    this.state.gotoStartDecDeg = startDec;
    this.state.gotoTargetRaHours = validTargetRa;
    this.state.gotoTargetDecDeg = validTargetDec;
    this.state.gotoProgress = 0;

    if (this.simMode) {
      this.state.activeTargetName = cleanName;
      this.state.gotoState = 1;
      this.state.trackingState = 0;
      this.pushLog('info', `[시뮬레이션] ${cleanName} 방향으로 GoTo 이동 시작...`);

      const slewDurationMs = 2200;
      const startedAt = Date.now();
      this.simGotoTimer = setInterval(() => {
        if (!this.simMode || this.state.connectionState !== 'connected' || this.state.gotoState !== 1) {
          this.stopGotoTimers();
          return;
        }
        const rawT = Math.min(1, (Date.now() - startedAt) / slewDurationMs);
        const eased = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
        const pos = slerpEquatorialHours(startRa, startDec, validTargetRa, validTargetDec, eased);
        const lst = getLstDeg(Date.now(), this.observerLon);
        const hz = equatorialHoursToHorizontal(pos.raHours, pos.decDeg, lst, this.observerLat);
        this.state.pointingRaHours = Number(pos.raHours.toFixed(5));
        this.state.pointingDecDeg = Number(pos.decDeg.toFixed(4));
        this.state.pointingSource = this.state.isSynced ? 'sync' : 'sim';
        this.state.gotoProgress = Number(eased.toFixed(3));
        const motorAz = this.state.isSynced ? wrapDeg360(hz.azDeg - this.syncAzOffsetDeg) : hz.azDeg;
        const motorAlt = this.state.isSynced ? hz.altDeg - this.syncAltOffsetDeg : hz.altDeg;
        this.state.rotationDeg = Number(motorAz.toFixed(1));
        this.state.pitchDeg = Number(Math.max(0, Math.min(90, motorAlt)).toFixed(1));

        if (rawT >= 1) {
          this.stopGotoTimers();
          this.state.gotoState = 4;
          this.state.gotoProgress = 1;
          this.pushLog('info', `[시뮬레이션] ${cleanName} 정밀 플레이트 솔빙 보정 중...`);
          this.scheduleSimTimer(() => {
            if (this.state.gotoState === 0) return;
            this.state.gotoState = 0;
            this.state.trackingState = 1;
            this.state.pointingRaHours = validTargetRa;
            this.state.pointingDecDeg = validTargetDec;
            this.state.pointingSource = this.state.isSynced ? 'sync' : 'goto';
            this.pushLog('ok', `[시뮬레이션] ${cleanName} 도입 완료 — 자동 추적 중`);
          }, 700);
        } else {
          this.emitStatus();
        }
      }, 65);
      return this.getSnapshot();
    }

    const startRealGotoProgress = () => {
      this.realGotoStartedAt = Date.now();
      this.realMotorPollCounter = 0;
      // Follow the real slew: the DWARF moves its two axes (rotation = azimuth, pitch =
      // altitude) independently, so the chart frame is driven by how far each motor has
      // actually turned compared with the az/alt distance it has to cover. Raw motor angles
      // are not sky az/alt (zero points differ per model), but their *change* is, so only
      // deltas from the angles at GoTo start are used. If the motors cannot be read, fall
      // back to the old timed great-circle animation.
      const lst0 = getLstDeg(this.realGotoStartedAt, this.observerLon);
      const eqMount = this.state.bodyMode === 'eq'; // rotation = hour angle, pitch = Dec
      const startHz = eqMount
        ? { azDeg: wrapDeg360(lst0 - startRa * 15), altDeg: startDec }
        : equatorialHoursToHorizontal(startRa, startDec, lst0, this.observerLat);
      const destHz = eqMount
        ? { azDeg: wrapDeg360(lst0 - validTargetRa * 15), altDeg: validTargetDec }
        : equatorialHoursToHorizontal(validTargetRa, validTargetDec, lst0, this.observerLat);
      const needAz = shortestSignedDegDiff(startHz.azDeg, destHz.azDeg);
      const needAlt = destHz.altDeg - startHz.altDeg;
      const baseRot = this.state.rotationDeg;
      const basePitch = this.state.pitchDeg;
      let motorDriven = baseRot !== null && basePitch !== null;
      let lastMotorKey = `${baseRot}|${basePitch}`;
      let sawMotorMove = false;
      let animStartedAt = this.realGotoStartedAt;
      let shownFracAz = 0;
      let shownFracAlt = 0;
      const axisFrac = (base: number | null, now: number | null, need: number, prev: number) => {
        if (Math.abs(need) < 0.05) return 1;
        if (base === null || now === null) return prev;
        const moved = Math.abs(shortestSignedDegDiff(base, now));
        // Never step backwards (a stale reply must not pull the frame back).
        return Math.max(prev, Math.min(1, moved / Math.abs(need)));
      };
      if (motorDriven) {
        void this.queryMotorPositions().catch(() => undefined);
      }
      this.realGotoTimer = setInterval(() => {
        if (this.simMode || this.state.connectionState !== 'connected') {
          this.stopGotoTimers();
          return;
        }
        if (this.state.gotoState !== 1) {
          this.stopGotoTimers();
          return;
        }
        const now = Date.now();
        const elapsed = now - this.realGotoStartedAt;
        this.realMotorPollCounter += 1;
        const pollNow = this.realMotorPollCounter % 2 === 0;

        if (motorDriven) {
          const key = `${this.state.rotationDeg}|${this.state.pitchDeg}`;
          if (key !== lastMotorKey) {
            lastMotorKey = key;
            sawMotorMove = true;
          }
          // Motors never report movement (unsupported query / no replies) → timed animation.
          if (!sawMotorMove && elapsed > 3000) {
            motorDriven = false;
            animStartedAt = now; // start the estimated path from here, without a jump
            this.pushLog('info', '모터 위치를 읽을 수 없어 GoTo 경로를 예상 이동으로 표시합니다.');
          }
        }

        if (motorDriven) {
          shownFracAz = axisFrac(baseRot, this.state.rotationDeg, needAz, shownFracAz);
          shownFracAlt = axisFrac(basePitch, this.state.pitchDeg, needAlt, shownFracAlt);
          const lst = getLstDeg(now, this.observerLon);
          const az = wrapDeg360(startHz.azDeg + needAz * shownFracAz);
          const alt = Math.max(-5, Math.min(89.9, startHz.altDeg + needAlt * shownFracAlt));
          const eq =
            shownFracAz >= 1 && shownFracAlt >= 1
              ? { raHours: validTargetRa, decDeg: validTargetDec }
              : eqMount
              ? {
                  raHours: wrapDeg360(lst - az) / 15,
                  decDeg: Math.max(-90, Math.min(90, startHz.altDeg + needAlt * shownFracAlt)),
                }
              : horizontalToEquatorialHours(alt, az, lst, this.observerLat);
          this.state.pointingRaHours = Number(eq.raHours.toFixed(5));
          this.state.pointingDecDeg = Number(eq.decDeg.toFixed(4));
          const wAz = Math.abs(needAz);
          const wAlt = Math.abs(needAlt);
          const progress =
            wAz + wAlt > 0.05 ? (shownFracAz * wAz + shownFracAlt * wAlt) / (wAz + wAlt) : 1;
          this.state.gotoProgress = Number(Math.min(0.99, progress).toFixed(3));
        } else {
          // Smoothly slew visual reticle along great-circle path toward target (~8s typical slew),
          // pausing at 94% until hardware plate-solving / tracking confirms arrival.
          const rawT = Math.min(0.94, (now - animStartedAt) / 7500);
          const eased = 1 - Math.pow(1 - rawT, 2);
          const pos = slerpEquatorialHours(startRa, startDec, validTargetRa, validTargetDec, eased);
          this.state.pointingRaHours = Number(pos.raHours.toFixed(5));
          this.state.pointingDecDeg = Number(pos.decDeg.toFixed(4));
          this.state.gotoProgress = Number(eased.toFixed(3));
        }
        this.state.pointingSource = 'goto';
        if (pollNow && (motorDriven || this.realMotorPollCounter % 4 === 0)) {
          void this.queryMotorPositions().catch(() => undefined);
        }
        this.emitStatus();
      }, 150);
    };

    const canFallbackToSyncedMotor = (code: number) =>
      this.state.isSynced &&
      (code === -11511 || code === -11512 || code === -11500 || code === -11504 || code === -11505);

    const solarIndex = params.solarSystemId ? SOLAR_SYSTEM_TARGET[params.solarSystemId] : undefined;
    if (solarIndex !== undefined) {
      const lat = params.lat ?? this.observerLat;
      const lon = params.lon ?? this.observerLon;
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
        throw new DwarfValidationError('관측지 위도/경도 값이 올바르지 않습니다.');
      }
      this.state.activeTargetName = cleanName;
      this.state.gotoState = 1;
      this.state.trackingState = 0;
      this.pushLog('info', `태양계 천체 GoTo 전송: ${cleanName}`);
      this.sendRaw(
        MODULE_ID.ASTRO,
        DWARF_CMD.ASTRO_START_GOTO_SOLAR_SYSTEM,
        encodeReqGotoSolarSystem(solarIndex, lon, lat, cleanName, true)
      );
      try {
        const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_GOTO_SOLAR_SYSTEM, 2500);
        const map = fieldMap(decodeWireFields(pkt.data));
        const code = toInt(map.get(1), 0);
        if (code !== 0) {
          if (canFallbackToSyncedMotor(code)) {
            this.pushLog(
              'info',
              `펌웨어 미정렬(${code}) — 성도 정렬 동기화(${this.state.syncedTargetName || '기준점'}) 오프셋으로 모터를 이동합니다: ${cleanName}`
            );
            this.startSyncedMotorSlew(cleanName, validTargetRa, validTargetDec, startRa, startDec);
            return this.getSnapshot();
          }
          this.state.gotoState = 0;
          this.state.gotoProgress = null;
          const msg = `태양계 GoTo 실패: ${translateDwarfError(code)}`;
          this.pushLog('error', msg);
          throw new DwarfCommandError(msg, code, 502);
        }
      } catch (err) {
        if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
      }
      startRealGotoProgress();
      return this.getSnapshot();
    }

    this.state.activeTargetName = cleanName;
    this.state.gotoState = 1;
    this.state.trackingState = 0;
    this.pushLog(
      'info',
      `GoTo 시작: ${cleanName} (RA ${raHours.toFixed(4)}h, Dec ${decDeg >= 0 ? '+' : ''}${decDeg.toFixed(3)}°)`
    );
    // 11002 takes RA in degrees on V3 firmware (DWARF mini / DWARF 3); sending hours made the
    // scope slew to a completely different place (e.g. M42 5.59h was read as 5.59°).
    // The one-click GoTo (11013) keeps RA in hours. DWARF II (V2-era) is left in hours.
    const raField = this.isRtspPrimaryModel() ? validTargetRa * 15 : validTargetRa;
    this.sendRaw(
      MODULE_ID.ASTRO,
      DWARF_CMD.ASTRO_START_GOTO_DSO,
      encodeReqGotoDso(raField, decDeg, cleanName, Boolean(params.gotoOnly))
    );

    try {
      const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_GOTO_DSO, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      if (code !== 0) {
        if (canFallbackToSyncedMotor(code)) {
          this.pushLog(
            'info',
            `펌웨어 미정렬(${code}) — 성도 정렬 동기화(${this.state.syncedTargetName || '기준점'}) 오프셋으로 모터를 이동합니다: ${cleanName}`
          );
          this.startSyncedMotorSlew(cleanName, validTargetRa, validTargetDec, startRa, startDec);
          return this.getSnapshot();
        }
        this.state.gotoState = 0;
        this.state.gotoProgress = null;
        const msg = `GoTo 거절: ${translateDwarfError(code)}`;
        this.pushLog('error', msg);
        throw new DwarfCommandError(msg, code, 502);
      }
    } catch (err) {
      if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
    }

    startRealGotoProgress();
    return this.getSnapshot();
  }

  /**
   * Set where the scope points now in horizontal coordinates (e.g. after leveling it and
   * pointing it north). Works even when the firmware cannot report the rotation angle
   * (-14520 / -14511): NoxChart then keeps an estimated azimuth from here on.
   */
  public async syncToHorizontal(params: {
    azDeg: number;
    altDeg: number;
    lat?: number;
    lon?: number;
  }): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!Number.isFinite(params.azDeg) || !Number.isFinite(params.altDeg)) {
      throw new DwarfValidationError('방위와 고도를 숫자로 입력해 주세요.');
    }
    if (params.altDeg < -10 || params.altDeg > 90) {
      throw new DwarfValidationError('고도는 -10° ~ 90° 범위여야 합니다.');
    }
    if (typeof params.lat === 'number' && Number.isFinite(params.lat)) {
      this.observerLat = Math.max(-90, Math.min(90, params.lat));
    }
    if (typeof params.lon === 'number' && Number.isFinite(params.lon)) {
      this.observerLon = Math.max(-180, Math.min(180, params.lon));
    }
    const az = wrapDeg360(params.azDeg);
    const alt = Math.max(-10, Math.min(89.9, params.altDeg));
    const lst = getLstDeg(Date.now(), this.observerLon);
    const eq = horizontalToEquatorialHours(alt, az, lst, this.observerLat);
    return this.syncToCoordinates({
      name: `수동 각도 (방위 ${az.toFixed(1)}°, 고도 ${alt.toFixed(1)}°)`,
      raHours: eq.raHours,
      decDeg: eq.decDeg,
    });
  }

  public async syncToCoordinates(params: {
    name: string;
    raHours: number;
    decDeg: number;
    lat?: number;
    lon?: number;
  }): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const cleanName = String(params.name || '정렬 기준점').trim().slice(0, 80) || '정렬 기준점';
    if (!Number.isFinite(params.raHours) || params.raHours < 0 || params.raHours >= 24.0001) {
      throw new DwarfValidationError('적경(RA)은 0~24시간 범위여야 합니다.');
    }
    if (!Number.isFinite(params.decDeg) || params.decDeg < -90 || params.decDeg > 90) {
      throw new DwarfValidationError('적위(Dec)는 -90° ~ +90° 범위여야 합니다.');
    }
    if (typeof params.lat === 'number' && Number.isFinite(params.lat)) {
      this.observerLat = Math.max(-90, Math.min(90, params.lat));
    }
    if (typeof params.lon === 'number' && Number.isFinite(params.lon)) {
      this.observerLon = Math.max(-180, Math.min(180, params.lon));
    }

    if (!this.simMode && this.state.rotationDeg === null && this.state.pitchDeg === null) {
      await this.queryMotorPositions(false).catch(() => undefined);
    }

    const validRa = ((params.raHours % 24) + 24) % 24;
    const validDec = Math.max(-89.9, Math.min(89.9, params.decDeg));
    const lst = getLstDeg(Date.now(), this.observerLon);
    const hz = equatorialHoursToHorizontal(validRa, validDec, lst, this.observerLat);

    if (this.state.rotationDeg !== null) {
      this.syncAzOffsetDeg = shortestSignedDegDiff(this.state.rotationDeg, hz.azDeg);
      this.virtualPointingAzDeg = null;
    } else {
      this.syncAzOffsetDeg = 0;
      this.virtualPointingAzDeg = wrapDeg360(hz.azDeg);
    }

    if (this.state.pitchDeg !== null) {
      this.syncAltOffsetDeg = hz.altDeg - pitchToAltitudeDeg(this.state.pitchDeg);
      this.virtualPointingAltDeg = null;
    } else {
      this.syncAltOffsetDeg = 0;
      this.virtualPointingAltDeg = Math.max(-5, Math.min(89.5, hz.altDeg));
    }

    this.state.isSynced = true;
    this.state.syncedTargetName = cleanName;
    this.state.syncedRaHours = Number(validRa.toFixed(5));
    this.state.syncedDecDeg = Number(validDec.toFixed(4));
    this.state.syncedAt = Date.now();
    this.state.pointingRaHours = Number(validRa.toFixed(5));
    this.state.pointingDecDeg = Number(validDec.toFixed(4));
    this.state.pointingSource = 'sync';
    this.state.activeTargetName = cleanName;

    this.pushLog(
      'ok',
      `성도 정렬 동기화 완료: ${cleanName} (방위 ${hz.azDeg.toFixed(1)}°, 고도 ${hz.altDeg.toFixed(1)}°)`
    );
    return this.getSnapshot();
  }

  private startSyncedMotorSlew(
    cleanName: string,
    targetRaHours: number,
    targetDecDeg: number,
    startRaHours: number,
    startDecDeg: number
  ): void {
    const token = ++this.syncedSlewToken;
    const nowMs = Date.now();
    const lst = getLstDeg(nowMs, this.observerLon);
    // Alt-az mount: rotation = azimuth, pitch = altitude. EQ mode (on a wedge): rotation turns
    // about the polar axis (hour angle) and pitch moves in declination.
    const eqMount = this.state.bodyMode === 'eq';
    const toAxes = (raH: number, decD: number) =>
      eqMount
        ? { azDeg: wrapDeg360(lst - raH * 15), altDeg: decD }
        : equatorialHoursToHorizontal(raH, decD, lst, this.observerLat);
    const curHz = toAxes(startRaHours, startDecDeg);
    const destHz = toAxes(targetRaHours, targetDecDeg);
    const deltaAz = shortestSignedDegDiff(curHz.azDeg, destHz.azDeg);
    const deltaAlt = destHz.altDeg - curHz.altDeg;
    // Joystick at 0.75: measured on a DWARF mini, a 90° burst planned at 16°/s and cut at
    // 3.5 s turned ~45°, i.e. ~13°/s. Long bursts are no longer cut at 3.5 s.
    const joyDegPerSec = 13;
    const joyMs = (deg: number) => Math.max(150, Math.min(40000, Math.round((Math.abs(deg) / joyDegPerSec) * 1000)));
    this.pushLog(
      'info',
      `성도 동기화 기반 이동 계획: ${eqMount ? '시간각' : '방위'} ${deltaAz >= 0 ? '+' : ''}${deltaAz.toFixed(1)}°, ${eqMount ? '적위' : '고도'} ${deltaAlt >= 0 ? '+' : ''}${deltaAlt.toFixed(1)}°` +
        (this.state.rotationDeg === null ? ` (방위축 각도 미확인 → 조이스틱 ${(joyMs(deltaAz) / 1000).toFixed(1)}초)` : '')
    );

    this.state.activeTargetName = cleanName;
    this.state.gotoState = 1;
    this.state.trackingState = 0;
    this.state.motorBusy = true;
    this.state.gotoProgress = 0;
    this.emitStatus();

    const startedAt = Date.now();
    const estDurationMs = Math.max(
      1400,
      Math.min(60000, Math.round(((Math.abs(deltaAz) + Math.abs(deltaAlt)) / joyDegPerSec) * 1000))
    );

    this.realGotoTimer = setInterval(() => {
      if (
        token !== this.syncedSlewToken ||
        this.simMode ||
        this.state.connectionState !== 'connected'
      ) {
        return;
      }
      const rawT = Math.min(0.95, (Date.now() - startedAt) / estDurationMs);
      const eased = 1 - Math.pow(1 - rawT, 2);
      const pos = slerpEquatorialHours(startRaHours, startDecDeg, targetRaHours, targetDecDeg, eased);
      this.state.pointingRaHours = Number(pos.raHours.toFixed(5));
      this.state.pointingDecDeg = Number(pos.decDeg.toFixed(4));
      this.state.pointingSource = 'sync';
      this.state.gotoProgress = Number(eased.toFixed(3));
      this.emitStatus();
    }, 140);

    void (async () => {
      try {
        const pitchStart = this.state.pitchDeg;
        if (this.state.pitchDeg !== null && Math.abs(deltaAlt) > 0.05) {
          const targetPitch = Math.max(0, Math.min(90, this.state.pitchDeg + deltaAlt));
          await this.callCommand(
            MODULE_ID.MOTOR,
            DWARF_CMD.STEP_MOTOR_RUN_TO,
            encodeReqMotorRunTo(2, targetPitch, 22, 400, 0),
            35000
          ).catch(() => undefined);
          if (token !== this.syncedSlewToken) return;
        } else if (this.state.pitchDeg === null && Math.abs(deltaAlt) > 0.2) {
          const angle = deltaAlt >= 0 ? 90 : 270;
          await this.motorJoystick(angle, 0.75, joyMs(deltaAlt), 40000).catch(() => undefined);
          if (token !== this.syncedSlewToken) return;
        }

        if (!this.state.rotationLocked) {
          if (this.state.rotationDeg !== null && Math.abs(deltaAz) > 0.05) {
            const targetRot = wrapDeg360(this.state.rotationDeg + deltaAz);
            await this.callCommand(
              MODULE_ID.MOTOR,
              DWARF_CMD.STEP_MOTOR_RUN_TO,
              encodeReqMotorRunTo(1, targetRot, 22, 400, 0),
              35000
            ).catch(() => undefined);
            if (token !== this.syncedSlewToken) return;
          } else if (this.state.rotationDeg === null && Math.abs(deltaAz) > 0.2) {
            const angle = deltaAz >= 0 ? 0 : 180;
            await this.motorJoystick(angle, 0.75, joyMs(deltaAz), 40000).catch(() => undefined);
            if (token !== this.syncedSlewToken) return;
          }
        }

        if (token !== this.syncedSlewToken || this.state.connectionState !== 'connected') {
          return;
        }

        await this.queryMotorPositions(false).catch(() => undefined);
        if (token !== this.syncedSlewToken || this.state.connectionState !== 'connected') {
          return;
        }
        if (pitchStart !== null && this.state.pitchDeg !== null && Math.abs(deltaAlt) > 0.5) {
          this.pushLog(
            'info',
            `고도축 이동 확인: 계획 ${deltaAlt >= 0 ? '+' : ''}${deltaAlt.toFixed(1)}° → 모터 ${this.state.pitchDeg - pitchStart >= 0 ? '+' : ''}${(this.state.pitchDeg - pitchStart).toFixed(1)}°`
          );
        }

        const arriveLst = getLstDeg(Date.now(), this.observerLon);
        const arriveHz = equatorialHoursToHorizontal(
          targetRaHours,
          targetDecDeg,
          arriveLst,
          this.observerLat
        );
        if (!eqMount) {
          if (this.state.rotationDeg !== null) {
            this.syncAzOffsetDeg = shortestSignedDegDiff(this.state.rotationDeg, arriveHz.azDeg);
            this.virtualPointingAzDeg = null;
          } else {
            this.virtualPointingAzDeg = wrapDeg360(arriveHz.azDeg);
          }
          if (this.state.pitchDeg !== null) {
            this.syncAltOffsetDeg = arriveHz.altDeg - pitchToAltitudeDeg(this.state.pitchDeg);
            this.virtualPointingAltDeg = null;
          } else {
            this.virtualPointingAltDeg = Math.max(-5, Math.min(89.5, arriveHz.altDeg));
          }
        }

        this.stopGotoTimers();
        this.state.gotoState = 0;
        this.state.trackingState = 1;
        this.state.gotoProgress = 1;
        this.state.pointingRaHours = Number(targetRaHours.toFixed(5));
        this.state.pointingDecDeg = Number(targetDecDeg.toFixed(4));
        this.state.pointingSource = 'sync';
        this.pushLog('ok', `성도 동기화 기반 이동 완료: ${cleanName}`);
      } finally {
        this.state.motorBusy = false;
        this.emitStatus();
      }
    })();
  }

  public async oneClickGotoTarget(params: {
    name: string;
    raHours: number;
    decDeg: number;
    solarSystemId?: string;
    lat?: number;
    lon?: number;
    gotoOnly?: boolean;
  }): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const cleanName = String(params.name || 'Target').trim().slice(0, 80) || 'Target';
    const { raHours, decDeg } = params;

    if (typeof params.lat === 'number' && Number.isFinite(params.lat)) {
      this.observerLat = Math.max(-90, Math.min(90, params.lat));
    }
    if (typeof params.lon === 'number' && Number.isFinite(params.lon)) {
      this.observerLon = Math.max(-180, Math.min(180, params.lon));
    }

    if (!params.solarSystemId) {
      if (!Number.isFinite(raHours) || raHours < 0 || raHours >= 24.0001) {
        throw new DwarfValidationError('적경(RA)은 0~24시간 범위여야 합니다.');
      }
      if (!Number.isFinite(decDeg) || decDeg < -90 || decDeg > 90) {
        throw new DwarfValidationError('적위(Dec)는 -90° ~ +90° 범위여야 합니다.');
      }
    }

    if (this.simMode) {
      this.state.oneClickGotoActive = true;
      this.state.oneClickGotoPhase = '원클릭 정렬·도입 중';
      const snap = await this.gotoTarget(params);
      this.scheduleSimTimer(() => {
        this.state.oneClickGotoActive = false;
        this.state.oneClickGotoPhase = null;
        this.emitStatus();
      }, 3100);
      return snap;
    }

    const validTargetRa = Number.isFinite(raHours)
      ? ((raHours % 24) + 24) % 24
      : this.state.pointingRaHours ?? 0;
    const validTargetDec = Number.isFinite(decDeg)
      ? Math.max(-89.9, Math.min(89.9, decDeg))
      : this.state.pointingDecDeg ?? 0;

    this.stopGotoTimers();
    this.syncPointingFromMotorOrFallback();
    this.state.gotoStartRaHours = this.state.pointingRaHours ?? validTargetRa;
    this.state.gotoStartDecDeg = this.state.pointingDecDeg ?? validTargetDec;
    this.state.gotoTargetRaHours = validTargetRa;
    this.state.gotoTargetDecDeg = validTargetDec;
    this.state.gotoProgress = 0;
    this.state.activeTargetName = cleanName;
    this.state.oneClickGotoActive = true;
    this.state.oneClickGotoPhase = '원클릭 정렬·도입 시작';
    this.state.gotoState = 1;
    this.state.trackingState = 0;

    const solarIndex = params.solarSystemId ? SOLAR_SYSTEM_TARGET[params.solarSystemId] : undefined;
    if (solarIndex !== undefined) {
      this.pushLog('info', `원클릭 태양계 GoTo 전송: ${cleanName}`);
      this.sendRaw(
        MODULE_ID.ASTRO,
        DWARF_CMD.ASTRO_START_ONE_CLICK_GOTO_SOLAR_SYSTEM,
        encodeReqOneClickGotoSolarSystem(solarIndex, this.observerLon, this.observerLat, cleanName, 8, false)
      );
      try {
        const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_ONE_CLICK_GOTO_SOLAR_SYSTEM, 2500);
        const map = fieldMap(decodeWireFields(pkt.data));
        // ResOneClickGotoSolarSystem: int32 step = 1; int32 code = 2; bool all_end = 3;
        const code = toInt(map.get(2), 0);
        if (code !== 0) {
          this.state.oneClickGotoActive = false;
          this.state.oneClickGotoPhase = null;
          this.state.gotoState = 0;
          const msg = `원클릭 태양계 GoTo 실패: ${translateDwarfError(code)}`;
          this.pushLog('error', msg);
          throw new DwarfCommandError(msg, code, 502);
        }
      } catch (err) {
        if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
      }
      return this.getSnapshot();
    }

    this.pushLog(
      'info',
      `원클릭 GoTo 시작 (자동 정렬+도입): ${cleanName} (RA ${raHours.toFixed(4)}h, Dec ${decDeg >= 0 ? '+' : ''}${decDeg.toFixed(3)}°)`
    );
    this.sendRaw(
      MODULE_ID.ASTRO,
      DWARF_CMD.ASTRO_START_ONE_CLICK_GOTO_DSO,
      encodeReqOneClickGotoDso(
        raHours,
        decDeg,
        cleanName,
        this.observerLon,
        this.observerLat,
        2,
        Boolean(params.gotoOnly)
      )
    );
    try {
      const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_ONE_CLICK_GOTO_DSO, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      // ResOneClickGoto: int32 step = 1; int32 code = 2; bool all_end = 3;
      // (field 1 is the workflow step, not an error code — reading it as one rejected
      // every one-click GoTo that replied with a non-zero step.)
      const code = toInt(map.get(2), 0);
      if (code !== 0) {
        this.state.oneClickGotoActive = false;
        this.state.oneClickGotoPhase = null;
        this.state.gotoState = 0;
        const msg = `원클릭 GoTo 거절: ${translateDwarfError(code)}`;
        this.pushLog('error', msg);
        throw new DwarfCommandError(msg, code, 502);
      }
    } catch (err) {
      if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
    }
    return this.getSnapshot();
  }

  public async stopGoto(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.stopGotoTimers();
    if (!this.simMode) {
      if (this.state.oneClickGotoActive) {
        this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_STOP_ONE_CLICK_GOTO, Buffer.alloc(0));
      }
      this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_STOP_GOTO, Buffer.alloc(0));
      this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP, Buffer.alloc(0));
      this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_STOP, encodeReqMotorStop(1));
      this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_STOP, encodeReqMotorStop(2));
    }
    this.state.motorBusy = false;
    this.state.gotoState = 0;
    this.state.oneClickGotoActive = false;
    this.state.oneClickGotoPhase = null;
    this.state.gotoProgress = null;
    this.pushLog('info', 'GoTo 정지 요청 전송');
    return this.getSnapshot();
  }

  public async setCaptureParams(
    params: {
      exposure: string;
      expMode?: DwarfExposureMode;
      gain: number;
      filterKey: string;
      stackCount?: number;
      binning?: '1x1' | '2x2';
      stackFormat?: 'fits' | 'tiff';
    },
    silent = false
  ): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const expMode: DwarfExposureMode = params.expMode === 'manual' ? 'manual' : 'auto';
    const expOption = this.model.exposures.find((e) => e.name === String(params.exposure).trim());
    if (!expOption) {
      throw new DwarfValidationError(
        `${this.model.name} 망원 카메라에서 지원하지 않는 노출 시간(${params.exposure})입니다.`
      );
    }
    const gainOption = this.model.gains.find((g) => g.value === Number(params.gain));
    if (!gainOption) {
      throw new DwarfValidationError(
        `${this.model.name} 망원 카메라에서 지원하지 않는 게인(${params.gain})입니다.`
      );
    }
    const filterOption = this.model.filters.find((f) => f.key === params.filterKey);
    if (!filterOption) {
      throw new DwarfValidationError(
        `${this.model.name}에서 지원하지 않는 필터(${params.filterKey})입니다.`
      );
    }

    let stackCount = this.state.lastCaptureParams?.stackCount ?? 100;
    if (params.stackCount !== undefined) {
      const sc = Math.trunc(Number(params.stackCount));
      if (!Number.isInteger(sc) || sc < 1 || sc > 999) {
        throw new DwarfValidationError('망원 스태킹 매수는 1~999 사이여야 합니다.');
      }
      stackCount = sc;
    }

    const firmwareExpMode = expMode === 'auto' ? 0 : 1;

    if (!this.simMode) {
      // Only open Tele once per session so parameter updates don't reset the live encoder.
      if (this.cameraOpenedAt.tele === 0) {
        if (this.isRtspPrimaryModel()) {
          await this.openCameraStream('tele', false);
        } else {
          const encType = this.getCameraEncodeType();
          await this.callCommand(
            MODULE_ID.DEVICE_CONFIG,
            DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
            encodeReqEnterCamera(encType),
            3000
          ).catch(() => undefined);
          await this.callCommand(
            MODULE_ID.CAMERA_TELE,
            DWARF_CMD.CAMERA_TELE_OPEN_CAMERA,
            encodeReqOpenCamera(false, encType),
            3000
          ).catch(() => undefined);
          this.cameraOpenedAt.tele = Date.now();
          await this.delay(140);
        }
      }

      let v3Applied = false;
      try {
        await this.callParamCommand(
          DWARF_CMD.PARAM_SET_EXPOSURE,
          PARAM_ID.ASTRO_EXPOSURE,
          encodeReqSetExposureOrGain(PARAM_ID.ASTRO_EXPOSURE, expOption.index, firmwareExpMode),
          '망원 노출 설정',
          4500
        );
        await this.delay(100);

        await this.callParamCommand(
          DWARF_CMD.PARAM_SET_GAIN,
          PARAM_ID.ASTRO_GAIN,
          encodeReqSetExposureOrGain(PARAM_ID.ASTRO_GAIN, gainOption.value, 1),
          '망원 게인 설정',
          4500
        );
        await this.delay(100);

        await this.callParamCommand(
          DWARF_CMD.PARAM_SET_GENERAL_INT_PARAM,
          PARAM_ID.ASTRO_IR_FILTER_TELE,
          encodeReqSetGeneralIntParam(PARAM_ID.ASTRO_IR_FILTER_TELE, filterOption.index),
          '망원 필터 설정',
          4500
        );
        // Allow physical filter wheel mechanical settle time
        await this.delay(220);

        if (params.stackCount !== undefined) {
          await this.callParamCommand(
            DWARF_CMD.PARAM_SET_GENERAL_INT_PARAM,
            PARAM_ID.ASTRO_STACK_COUNT_TELE,
            encodeReqSetGeneralIntParam(PARAM_ID.ASTRO_STACK_COUNT_TELE, stackCount),
            '망원 목표 매수 설정',
            4000
          );
          await this.delay(100);
        }
        if (params.binning !== undefined) {
          await this.callParamCommand(
            DWARF_CMD.PARAM_SET_GENERAL_INT_PARAM,
            PARAM_ID.ASTRO_STACK_BINNING,
            encodeReqSetGeneralIntParam(
              PARAM_ID.ASTRO_STACK_BINNING,
              params.binning === '2x2' ? 1 : 0
            ),
            '망원 비닝 설정',
            3000
          ).catch(() => undefined);
          await this.delay(80);
        }
        if (params.stackFormat !== undefined) {
          await this.callParamCommand(
            DWARF_CMD.PARAM_SET_GENERAL_INT_PARAM,
            PARAM_ID.ASTRO_STACK_FORMAT,
            encodeReqSetGeneralIntParam(
              PARAM_ID.ASTRO_STACK_FORMAT,
              params.stackFormat === 'tiff' ? 1 : 0
            ),
            '망원 저장 포맷 설정',
            3000
          ).catch(() => undefined);
          await this.delay(80);
        }
        v3Applied = true;
      } catch (err) {
        if (this.model.key !== 'dwarf2' && !silent) {
          throw err;
        }
      }

      // Legacy DWARF II / explicit General Mode native Tele camera params
      // (Avoid sending legacy 10007-10015 timeouts in V3/mini Astro mode when 16700-16703 succeeded)
      if (!v3Applied || !this.isRtspPrimaryModel() || this.state.activeMode === 'general') {
        await this.callCommand(
          MODULE_ID.CAMERA_TELE,
          DWARF_CMD.CAMERA_TELE_SET_EXP_MODE,
          encodeReqSingleInt(firmwareExpMode),
          2500
        ).catch(() => undefined);
        await this.delay(80);

        if (expMode === 'manual') {
          await this.callCommand(
            MODULE_ID.CAMERA_TELE,
            DWARF_CMD.CAMERA_TELE_SET_EXP,
            encodeReqSingleInt(expOption.index),
            2500
          ).catch(() => undefined);
          await this.delay(80);
        }
        await this.callCommand(
          MODULE_ID.CAMERA_TELE,
          DWARF_CMD.CAMERA_TELE_SET_GAIN_MODE,
          encodeReqSingleInt(expMode === 'auto' ? 0 : 1),
          2500
        ).catch(() => undefined);
        await this.delay(80);
        if (expMode === 'manual') {
          await this.callCommand(
            MODULE_ID.CAMERA_TELE,
            DWARF_CMD.CAMERA_TELE_SET_GAIN,
            encodeReqSingleInt(gainOption.index),
            2500
          ).catch(() => undefined);
          await this.delay(80);
        }
        await this.callCommand(
          MODULE_ID.CAMERA_TELE,
          DWARF_CMD.CAMERA_TELE_SET_IRCUT,
          encodeReqSingleInt(filterOption.index),
          2500
        ).catch(() => undefined);
        await this.delay(140);
      }
    }

    const nextBinning: '1x1' | '2x2' =
      params.binning ?? this.state.lastCaptureParams?.binning ?? '1x1';
    const nextFormat: 'fits' | 'tiff' =
      params.stackFormat ?? this.state.lastCaptureParams?.stackFormat ?? 'fits';
    this.state.lastCaptureParams = {
      exposureName: expOption.name,
      expMode,
      gain: gainOption.value,
      filterKey: filterOption.key,
      stackCount,
      binning: nextBinning,
      stackFormat: nextFormat,
    };
    this.state.totalFrameCount = stackCount;
    if (!silent) {
      this.pushLog(
        'ok',
        `망원 파라미터 적용: ${expMode === 'auto' ? 'AE(자동)' : `${expOption.name}s`} · 게인 ${gainOption.value} · ${filterOption.label} · ${stackCount}장 · ${nextBinning} ${nextFormat.toUpperCase()}`
      );
    } else {
      this.emitStatus();
    }
    return this.getSnapshot();
  }

  public async setWideCaptureParams(
    params: {
      exposure: string;
      expMode?: DwarfExposureMode;
      gain: number;
      stackCount?: number;
    },
    silent = false
  ): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const expMode: DwarfExposureMode = params.expMode === 'manual' ? 'manual' : 'auto';
    const expOption = this.model.wideExposures.find(
      (e) => e.name === String(params.exposure).trim()
    );
    if (!expOption) {
      throw new DwarfValidationError(
        `${this.model.name} 광각 카메라에서 지원하지 않는 노출 시간(${params.exposure})입니다.`
      );
    }
    const gainOption = this.model.wideGains.find((g) => g.value === Number(params.gain));
    if (!gainOption) {
      throw new DwarfValidationError(
        `${this.model.name} 광각 카메라에서 지원하지 않는 게인(${params.gain})입니다.`
      );
    }

    let stackCount = this.state.lastWideCaptureParams?.stackCount ?? 10;
    if (params.stackCount !== undefined) {
      const sc = Math.trunc(Number(params.stackCount));
      if (!Number.isInteger(sc) || sc < 1 || sc > 999) {
        throw new DwarfValidationError('광각 촬영 매수는 1~999 사이여야 합니다.');
      }
      stackCount = sc;
    }

    const firmwareExpMode = expMode === 'auto' ? 0 : 1;

    if (!this.simMode) {
      // 1. Only open Wide camera if not yet opened in this session so parameter changes don't reset the stream
      if (this.cameraOpenedAt.wide === 0) {
        if (this.isRtspPrimaryModel()) {
          await this.openCameraStream('wide', false);
        } else {
          const encType = this.getCameraEncodeType();
          await this.callCommand(
            MODULE_ID.DEVICE_CONFIG,
            DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
            encodeReqEnterCamera(encType),
            3000
          ).catch(() => undefined);
          await this.delay(120);
          await this.callCommand(
            MODULE_ID.CAMERA_WIDE,
            DWARF_CMD.CAMERA_WIDE_OPEN_CAMERA,
            Buffer.alloc(0),
            3500
          ).catch(() => undefined);
          this.cameraOpenedAt.wide = Date.now();
          await this.delay(160);
        }
      }

      // 2. On V3 wideAstro models (DWARF mini / DWARF 3) in Astro modes, send V3 CAMERA_PARAMS first
      //    and avoid stalling on legacy CAMERA_WIDE_* timeouts unless needed.
      let v3WideApplied = false;
      if (this.model.wideAstro && this.state.activeMode !== 'general') {
        try {
          await this.callParamCommand(
            DWARF_CMD.PARAM_SET_EXPOSURE,
            PARAM_ID.ASTRO_EXPOSURE_WIDE,
            encodeReqSetExposureOrGain(PARAM_ID.ASTRO_EXPOSURE_WIDE, expOption.index, firmwareExpMode),
            '광각 노출 설정',
            4000
          );
          await this.delay(100);

          await this.callParamCommand(
            DWARF_CMD.PARAM_SET_GAIN,
            PARAM_ID.ASTRO_GAIN_WIDE,
            encodeReqSetExposureOrGain(PARAM_ID.ASTRO_GAIN_WIDE, gainOption.value, 1),
            '광각 게인 설정',
            4000
          );
          await this.delay(100);

          if (params.stackCount !== undefined) {
            await this.callParamCommand(
              DWARF_CMD.PARAM_SET_GENERAL_INT_PARAM,
              PARAM_ID.ASTRO_STACK_COUNT_WIDE,
              encodeReqSetGeneralIntParam(PARAM_ID.ASTRO_STACK_COUNT_WIDE, stackCount),
              '광각 목표 매수 설정',
              3500
            ).catch(() => undefined);
            await this.delay(100);
          }
          v3WideApplied = true;
        } catch {
          v3WideApplied = false;
        }
      }

      // 3. Legacy DWARF II / General Mode / fallback native CAMERA_WIDE (module 2)
      if (!v3WideApplied || !this.model.wideAstro || this.state.activeMode === 'general') {
        await this.callCommand(
          MODULE_ID.CAMERA_WIDE,
          DWARF_CMD.CAMERA_WIDE_SET_EXP_MODE,
          encodeReqSingleInt(firmwareExpMode),
          2500
        ).catch(() => undefined);
        await this.delay(80);

        if (expMode === 'manual') {
          await this.callCommand(
            MODULE_ID.CAMERA_WIDE,
            DWARF_CMD.CAMERA_WIDE_SET_EXP,
            encodeReqSingleInt(expOption.index),
            2500
          ).catch(() => undefined);
          await this.delay(80);
        }

        await this.callCommand(
          MODULE_ID.CAMERA_WIDE,
          DWARF_CMD.CAMERA_WIDE_SET_GAIN,
          encodeReqSingleInt(gainOption.index),
          2500
        ).catch(() => undefined);
        await this.delay(100);
      }
    }

    this.state.lastWideCaptureParams = {
      exposureName: expOption.name,
      expMode,
      gain: gainOption.value,
      stackCount,
    };
    if (!silent) {
      this.pushLog(
        'ok',
        `광각 파라미터 적용: ${expMode === 'auto' ? 'AE(자동)' : `${expOption.name}s`} · 게인 ${gainOption.value} · ${stackCount}장`
      );
    } else {
      this.emitStatus();
    }
    return this.getSnapshot();
  }

  public async setShootingMode(params: {
    mode: DwarfShootingModeKey;
    generalSubMode?: DwarfGeneralSubMode;
    starTrailDurationMin?: number;
    timelapseIntervalSec?: number;
    timelapseCount?: number;
  }): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();

    const modeLabels: Record<DwarfShootingModeKey, string> = {
      general: '일반 모드 (주간·풍경)',
      deep_sky: '딥 스카이 모드 (심우주)',
      solar_system: '태양계 모드 (태양·달·행성)',
      milky_way: '은하수 모드 (광각)',
      star_trails: '별 궤적 모드 (광각)',
    };
    const subLabels: Record<DwarfGeneralSubMode, string> = {
      photo: '촬영',
      burst: '연사',
      video: '동영상',
      timelapse: '타임랩스',
    };

    const nextSubMode: DwarfGeneralSubMode = params.generalSubMode ?? this.state.generalSubMode;
    if (params.starTrailDurationMin !== undefined) {
      const mins = Math.trunc(Number(params.starTrailDurationMin));
      if (!Number.isInteger(mins) || mins < 10 || mins > 480) {
        throw new DwarfValidationError('별 궤적 촬영 시간은 10~480분 사이여야 합니다.');
      }
      this.state.starTrailDurationMin = mins;
    }
    if (params.timelapseIntervalSec !== undefined) {
      const iv = Math.trunc(Number(params.timelapseIntervalSec));
      if (!Number.isInteger(iv) || iv < 1 || iv > 300) {
        throw new DwarfValidationError('타임랩스 간격은 1~300초 사이여야 합니다.');
      }
      this.state.timelapseIntervalSec = iv;
    }
    if (params.timelapseCount !== undefined) {
      const cnt = Math.trunc(Number(params.timelapseCount));
      if (!Number.isInteger(cnt) || cnt < 1 || cnt > 999) {
        throw new DwarfValidationError('타임랩스 촬영 매수는 1~999 사이여야 합니다.');
      }
      this.state.timelapseCount = cnt;
    }

    const firmwareMode = params.mode === 'general' ? 1 : 2;
    const firmwareTech =
      params.mode === 'general'
        ? nextSubMode === 'burst'
          ? 1
          : nextSubMode === 'video'
          ? 2
          : nextSubMode === 'timelapse'
          ? 3
          : 0
        : params.mode === 'deep_sky'
        ? 2
        : params.mode === 'solar_system'
        ? 3
        : params.mode === 'milky_way'
        ? 4
        : 5;

    if (!this.simMode) {
      if (params.mode !== 'general') {
        await this.callCommand(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_GO_LIVE, Buffer.alloc(0), 4000).catch(
          () => undefined
        );
        await this.delay(140);
      }

      // A refusal (e.g. -16602 while a capture/recording runs) used to be swallowed and the
      // app showed the new mode while the scope stayed in the old one. Timeouts stay tolerated.
      const modeReply = await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_MODE,
        encodeReqSwitchShootingMode(firmwareMode),
        5000
      ).catch((err) => {
        if (err instanceof DwarfCommandError && err.statusCode === 504) return null;
        throw err;
      });
      if (modeReply) {
        this.assertReplyOk('촬영 모드 전환', modeReply);
      }
      await this.delay(180);

      await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
        encodeReqEnterCamera(this.getCameraEncodeType()),
        4000
      ).catch(() => undefined);
      await this.delay(140);

      const techReply = await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_TECH,
        encodeReqSwitchShootingTech(firmwareTech),
        4000
      ).catch((err) => {
        if (err instanceof DwarfCommandError && err.statusCode === 504) return null;
        throw err;
      });
      if (techReply) {
        this.assertReplyOk('촬영 기법 전환', techReply);
      }
      await this.delay(140);
    }

    this.state.activeMode = params.mode;
    this.state.shootingMode = firmwareMode;
    this.state.generalSubMode = nextSubMode;
    this.state.isRecording = false;
    this.state.isBursting = false;
    this.state.isTimelapsing = false;

    const detail =
      params.mode === 'general'
        ? ` · ${subLabels[nextSubMode]}`
        : params.mode === 'star_trails'
        ? ` · ${this.state.starTrailDurationMin}분`
        : '';
    this.pushLog('ok', `촬영 모드 전환: ${modeLabels[params.mode]}${detail}`);
    return this.getSnapshot();
  }

  public async triggerGeneralShoot(params: {
    action:
      | 'photo'
      | 'burst_start'
      | 'burst_stop'
      | 'record_start'
      | 'record_stop'
      | 'timelapse_start'
      | 'timelapse_stop';
    channel: 'tele' | 'wide';
  }): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const isWide = params.channel === 'wide';
    const lensLabel = isWide ? '광각' : '망원';

    if (!this.simMode) {
      let moduleId: number = isWide ? MODULE_ID.CAMERA_WIDE : MODULE_ID.CAMERA_TELE;
      let cmd: number = DWARF_CMD.CAMERA_TELE_PHOTOGRAPH;
      switch (params.action) {
        case 'photo':
          cmd = isWide ? DWARF_CMD.CAMERA_WIDE_PHOTOGRAPH : DWARF_CMD.CAMERA_TELE_PHOTOGRAPH;
          break;
        case 'burst_start':
          cmd = isWide ? DWARF_CMD.CAMERA_WIDE_BURST : DWARF_CMD.CAMERA_TELE_BURST;
          break;
        case 'burst_stop':
          cmd = isWide ? DWARF_CMD.CAMERA_WIDE_STOP_BURST : DWARF_CMD.CAMERA_TELE_STOP_BURST;
          break;
        case 'record_start':
          if (isWide && this.isRtspPrimaryModel()) {
            moduleId = MODULE_ID.CAMERA_WIDE;
            cmd = DWARF_CMD.CAMERA_WIDE_START_RECORD;
          } else {
            moduleId = MODULE_ID.CAMERA_TELE;
            cmd = DWARF_CMD.CAMERA_TELE_START_RECORD;
          }
          break;
        case 'record_stop':
          if (isWide && this.isRtspPrimaryModel()) {
            moduleId = MODULE_ID.CAMERA_WIDE;
            cmd = DWARF_CMD.CAMERA_WIDE_STOP_RECORD;
          } else {
            moduleId = MODULE_ID.CAMERA_TELE;
            cmd = DWARF_CMD.CAMERA_TELE_STOP_RECORD;
          }
          break;
        case 'timelapse_start':
          cmd = isWide ? DWARF_CMD.CAMERA_WIDE_START_TIMELAPSE : DWARF_CMD.CAMERA_TELE_START_TIMELAPSE;
          break;
        case 'timelapse_stop':
          cmd = isWide ? DWARF_CMD.CAMERA_WIDE_STOP_TIMELAPSE : DWARF_CMD.CAMERA_TELE_STOP_TIMELAPSE;
          break;
      }
      // Check the reply instead of always logging success: a refused photo/record/burst
      // (busy, storage full, wrong mode) used to show "시작했습니다" and flip the UI state.
      let reply: Map<number, Buffer | number | bigint> | null = null;
      try {
        reply = await this.callCommand(moduleId, cmd, Buffer.alloc(0), 5000);
      } catch (err) {
        if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
        this.pushLog('warn', `${lensLabel} 촬영 명령(${cmd}) 응답이 없습니다 — 망원경 화면에서 실제 동작을 확인해 주세요.`);
      }
      if (reply) {
        this.assertReplyOk(`${lensLabel} 촬영 명령`, reply);
      }
    }

    switch (params.action) {
      case 'photo':
        this.pushLog('ok', `${lensLabel} 단일 사진 촬영 명령을 전송했습니다.`);
        break;
      case 'burst_start':
        this.state.isBursting = true;
        this.pushLog('ok', `${lensLabel} 연사(Burst) 촬영을 시작했습니다.`);
        break;
      case 'burst_stop':
        this.state.isBursting = false;
        this.pushLog('info', `${lensLabel} 연사(Burst) 촬영을 중지했습니다.`);
        break;
      case 'record_start':
        this.state.isRecording = true;
        this.pushLog(
          'ok',
          isWide && this.isRtspPrimaryModel()
            ? '광각 1080p 동영상 녹화를 시작했습니다.'
            : '망원 1080p 동영상 녹화를 시작했습니다.'
        );
        break;
      case 'record_stop':
        this.state.isRecording = false;
        this.pushLog(
          'info',
          isWide && this.isRtspPrimaryModel()
            ? '광각 동영상 녹화를 종료했습니다.'
            : '망원 동영상 녹화를 종료했습니다.'
        );
        break;
      case 'timelapse_start':
        this.state.isTimelapsing = true;
        this.pushLog(
          'ok',
          `${lensLabel} 타임랩스 시작 (${this.state.timelapseIntervalSec}초 간격 · 목표 ${this.state.timelapseCount}매)`
        );
        break;
      case 'timelapse_stop':
        this.state.isTimelapsing = false;
        this.pushLog('info', `${lensLabel} 타임랩스를 중지했습니다.`);
        break;
    }

    return this.getSnapshot();
  }

  public async startCapture(filterKey?: string): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const chosenKey = filterKey || this.state.lastCaptureParams?.filterKey || this.model.filters[0].key;
    const filterOption = this.model.filters.find((f) => f.key === chosenKey);
    if (!filterOption) {
      throw new DwarfValidationError(`${this.model.name}에서 지원하지 않는 필터입니다.`);
    }

    this.state.captureState = 1;
    this.state.stackedCount = 0;
    this.state.currentFrameCount = 0;
    const isWideAstroMode =
      this.state.activeMode === 'milky_way' || this.state.activeMode === 'star_trails';
    const goal =
      (isWideAstroMode
        ? this.state.lastWideCaptureParams?.stackCount
        : this.state.lastCaptureParams?.stackCount) ??
      (this.state.totalFrameCount || 100);
    this.state.totalFrameCount = goal;
    this.pushLog(
      'info',
      isWideAstroMode
        ? `광각 라이브 스태킹 촬영 시작 요청 (목표 ${goal}장)`
        : `라이브 스태킹 촬영 시작 요청 (${filterOption.label} · 목표 ${goal}장)`
    );

    if (this.simMode) {
      if (this.simCaptureTimer) clearInterval(this.simCaptureTimer);
      this.simCaptureTimer = setInterval(() => {
        if (!this.simMode || this.state.connectionState !== 'connected' || this.state.captureState !== 1) {
          if (this.simCaptureTimer) {
            clearInterval(this.simCaptureTimer);
            this.simCaptureTimer = null;
          }
          return;
        }
        this.state.currentFrameCount += 1;
        this.state.stackedCount = Math.min(goal, this.state.stackedCount + 1);
        if (this.state.sdAvailableMb !== null && this.state.sdAvailableMb > 20) {
          this.state.sdAvailableMb -= 12;
        }
        if (this.state.stackedCount >= goal) {
          this.state.captureState = 0;
          if (this.simCaptureTimer) {
            clearInterval(this.simCaptureTimer);
            this.simCaptureTimer = null;
          }
          this.pushLog('ok', `[시뮬레이션] 라이브 스태킹 ${goal}장 촬영 완료`);
        } else {
          this.emitStatus();
        }
      }, 1200);
      return this.getSnapshot();
    }

    this.state.captureWarningCode = null;
    this.state.captureWarningMessage = null;
    this.state.activeCaptureChannel = isWideAstroMode && this.model.wideAstro ? 'wide' : 'tele';
    this.captureGoal = goal;
    this.captureAutoStopSent = false;
    this.captureRunningConfirmed = false;

    const startCmd =
      isWideAstroMode && this.model.wideAstro
        ? DWARF_CMD.ASTRO_START_WIDE_CAPTURE_LIVE_STACKING
        : DWARF_CMD.ASTRO_START_CAPTURE_RAW_LIVE_STACKING;
    const startPayload =
      isWideAstroMode && this.model.wideAstro
        ? encodeReqCaptureWideRawLiveStacking(true)
        : encodeReqCaptureRawLiveStacking(filterOption.index, true);

    this.sendRaw(MODULE_ID.ASTRO, startCmd, startPayload);

    const RECOVERABLE_WARNING_CODES = new Set([-11503, -11530, -11526]);
    try {
      const pkt = await this.waitForPacket(startCmd, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      if (code === -11513) {
        // dwarf-relay protocol notes: "With no goto, 11005 returned -11513, but the capture
        // ran. Read the state after any start reply." Don't report a failure (or forget the
        // frame goal) while the scope may actually be shooting; the 15208/15236 state
        // notification decides.
        if (!this.captureRunningConfirmed) {
          this.state.captureState = 0;
        }
        this.pushLog(
          'warn',
          `촬영 시작 응답: ${translateDwarfError(code)} — 망원경이 촬영을 시작하면 상태가 자동으로 갱신됩니다.`
        );
        return this.getSnapshot();
      }
      if (code !== 0) {
        this.state.captureState = 0;
        const msg = translateDwarfError(code);
        if (RECOVERABLE_WARNING_CODES.has(code)) {
          // Keep captureGoal: "continue shooting" (11050) resumes this same session.
          this.state.captureWarningCode = code;
          this.state.captureWarningMessage = `${msg} — '경고 무시하고 계속 촬영'을 눌러 진행할 수 있습니다.`;
          this.pushLog('warn', `촬영 경고: ${this.state.captureWarningMessage}`);
          return this.getSnapshot();
        }
        this.state.activeCaptureChannel = null;
        this.captureGoal = null;
        const fullMsg = `촬영 시작 거절: ${msg}`;
        this.pushLog('error', fullMsg);
        throw new DwarfCommandError(fullMsg, code, 502);
      }
    } catch (err) {
      if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
    }

    return this.getSnapshot();
  }

  public async continueCapture(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.state.captureWarningCode = null;
    this.state.captureWarningMessage = null;
    this.state.captureState = 1;
    if (!this.simMode) {
      this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_CONTINUE_SHOOTING, Buffer.alloc(0));
      try {
        const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_CONTINUE_SHOOTING, 2500);
        const map = fieldMap(decodeWireFields(pkt.data));
        const code = toInt(map.get(1), 0);
        if (code !== 0) {
          this.state.captureState = 0;
          const msg = `계속 촬영 요청 거절: ${translateDwarfError(code)}`;
          this.pushLog('error', msg);
          throw new DwarfCommandError(msg, code, 502);
        }
      } catch (err) {
        if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
      }
    }
    this.pushLog('ok', '경고를 무시하고 라이브 스태킹 촬영을 계속 진행합니다 (11050).');
    return this.getSnapshot();
  }

  public async stopCapture(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (this.simCaptureTimer) {
      clearInterval(this.simCaptureTimer);
      this.simCaptureTimer = null;
    }
    const stopWide =
      this.state.activeCaptureChannel === 'wide' ||
      (this.model.wideAstro &&
        (this.state.activeMode === 'milky_way' || this.state.activeMode === 'star_trails'));
    if (!this.simMode) {
      this.sendRaw(
        MODULE_ID.ASTRO,
        stopWide
          ? DWARF_CMD.ASTRO_STOP_WIDE_CAPTURE_LIVE_STACKING
          : DWARF_CMD.ASTRO_STOP_CAPTURE_RAW_LIVE_STACKING,
        Buffer.alloc(0)
      );
    }
    this.state.captureState = 0;
    this.state.activeCaptureChannel = null;
    this.state.captureWarningCode = null;
    this.state.captureWarningMessage = null;
    this.captureGoal = null;
    this.captureAutoStopSent = false;
    this.captureRunningConfirmed = false;
    this.pushLog('info', `${stopWide ? '광각 ' : ''}라이브 스태킹 촬영 중지 요청 전송`);
    return this.getSnapshot();
  }

  public async fetchDarkFrames(wide = false): Promise<DwarfDarkFrameItem[]> {
    this.ensureConnected();
    if (this.simMode) {
      const rows = wide ? this.state.darkFramesWide : this.state.darkFramesTele;
      this.pushLog('info', `[시뮬레이션] ${wide ? '광각' : '망원'} 다크프레임 ${rows.length}건 조회`);
      return [...rows];
    }
    const cmd = wide
      ? DWARF_CMD.ASTRO_GET_WIDE_DARK_FRAME_LIST
      : DWARF_CMD.ASTRO_GET_DARK_FRAME_LIST;
    const pending = this.waitForPacket(cmd, 10000);
    this.sendRaw(MODULE_ID.ASTRO, cmd, Buffer.alloc(0));
    const pkt = await pending;
    const topFields = decodeWireFields(pkt.data);
    const rows: DwarfDarkFrameItem[] = [];
    for (const f of topFields) {
      if (f.field === 2 && Buffer.isBuffer(f.value)) {
        const sub = fieldMap(decodeWireFields(f.value));
        rows.push({
          exp: toStr(sub.get(4)),
          gain: toStr(sub.get(5)),
          bin: toStr(sub.get(6)),
          tempC: sub.has(7) ? toInt(sub.get(7), 0) : null,
        });
      }
    }
    if (wide) this.state.darkFramesWide = rows;
    else this.state.darkFramesTele = rows;
    this.pushLog('info', `${wide ? '광각' : '망원'} 다크프레임 ${rows.length}건 조회`);
    return rows;
  }

  public async startDarkCapture(params: {
    exposure: string;
    gain: number;
    frames: number;
    wide?: boolean;
  }): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const isWide = Boolean(params.wide);
    const expList = isWide ? this.model.wideExposures : this.model.exposures;
    const gainList = isWide ? this.model.wideGains : this.model.gains;
    const expOption = expList.find((e) => e.name === String(params.exposure).trim());
    if (!expOption) {
      throw new DwarfValidationError(
        `${this.model.name} ${isWide ? '광각' : '망원'}에서 지원하지 않는 다크프레임 노출(${params.exposure})입니다.`
      );
    }
    const gainOption = gainList.find((g) => g.value === Number(params.gain));
    if (!gainOption) {
      throw new DwarfValidationError(
        `${this.model.name} ${isWide ? '광각' : '망원'}에서 지원하지 않는 다크프레임 게인(${params.gain})입니다.`
      );
    }
    const frames = Math.trunc(Number(params.frames));
    if (!Number.isInteger(frames) || frames < 1 || frames > 50) {
      throw new DwarfValidationError('다크프레임 매수는 1~50장 사이여야 합니다.');
    }

    this.state.darkCaptureState = 1;
    this.state.darkProgressPct = 0;
    this.state.darkRemainingSec = null;

    if (this.simMode) {
      this.pushLog(
        'info',
        `[시뮬레이션] ${isWide ? '광각' : '망원'} 다크프레임 촬영 시작 (${expOption.name}s · 게인 ${gainOption.value} · ${frames}장)`
      );
      if (this.simDarkTimer) clearInterval(this.simDarkTimer);
      let step = 0;
      this.simDarkTimer = setInterval(() => {
        if (!this.simMode || this.state.connectionState !== 'connected' || this.state.darkCaptureState !== 1) {
          if (this.simDarkTimer) {
            clearInterval(this.simDarkTimer);
            this.simDarkTimer = null;
          }
          return;
        }
        step += 1;
        this.state.darkProgressPct = Math.min(100, step * 25);
        this.state.darkRemainingSec = Math.max(0, (4 - step) * 1);
        if (step >= 4) {
          if (this.simDarkTimer) {
            clearInterval(this.simDarkTimer);
            this.simDarkTimer = null;
          }
          this.state.darkCaptureState = 0;
          this.state.darkProgressPct = null;
          this.state.darkRemainingSec = null;
          const item: DwarfDarkFrameItem = {
            exp: expOption.name,
            gain: String(gainOption.value),
            bin: '1x1',
            tempC: (isWide ? this.state.cmosTempWideC : this.state.cmosTempTeleC) ?? 24,
          };
          if (isWide) {
            this.state.darkFramesWide = [item, ...this.state.darkFramesWide];
          } else {
            this.state.darkFramesTele = [item, ...this.state.darkFramesTele];
          }
          this.pushLog('ok', '[시뮬레이션] 마스터 다크프레임 생성 완료');
        } else {
          this.emitStatus();
        }
      }, 650);
      return this.getSnapshot();
    }

    const cmd = isWide
      ? DWARF_CMD.ASTRO_START_CAPTURE_WIDE_RAW_DARK_WITH_PARAM
      : DWARF_CMD.ASTRO_START_CAPTURE_RAW_DARK_WITH_PARAM;
    this.sendRaw(
      MODULE_ID.ASTRO,
      cmd,
      encodeReqCaptureDarkFrameWithParam(expOption.index, gainOption.index, 0, frames)
    );
    this.pushLog(
      'info',
      `${isWide ? '광각' : '망원'} 다크프레임 촬영 시작 (${expOption.name}s · 게인 ${gainOption.value} · ${frames}장)`
    );

    try {
      const pkt = await this.waitForPacket(cmd, 2000);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      if (code !== 0) {
        this.state.darkCaptureState = 0;
        this.state.darkProgressPct = null;
        this.state.darkRemainingSec = null;
        const msg = `다크프레임 촬영 거절: ${translateDwarfError(code)}`;
        this.pushLog('error', msg);
        throw new DwarfCommandError(msg, code, 502);
      }
    } catch (err) {
      if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
    }

    return this.getSnapshot();
  }

  public async stopDarkCapture(wide = false): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (this.simDarkTimer) {
      clearInterval(this.simDarkTimer);
      this.simDarkTimer = null;
    }
    if (!this.simMode) {
      const cmd = wide
        ? DWARF_CMD.ASTRO_STOP_CAPTURE_WIDE_RAW_DARK_WITH_PARAM
        : DWARF_CMD.ASTRO_STOP_CAPTURE_RAW_DARK_WITH_PARAM;
      this.sendRaw(MODULE_ID.ASTRO, cmd, Buffer.alloc(0));
    }
    this.state.darkCaptureState = 0;
    this.state.darkProgressPct = null;
    this.state.darkRemainingSec = null;
    this.pushLog('info', `${wide ? '광각' : '망원'} 다크프레임 촬영 중지 요청`);
    return this.getSnapshot();
  }

  public async motorReset(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.state.motorBusy = true;
    this.pushLog('info', '모터 원점 리셋(회전축/고도축) 시작...');
    try {
      if (this.simMode) {
        await this.delay(300);
        this.state.rotationLocked = false;
        this.state.rotationErrorCode = null;
        this.state.pitchErrorCode = null;
        this.state.rotationDeg = 180.0;
        this.state.pitchDeg = 0.0;
        this.pushLog('ok', '[시뮬레이션] 모터 원점 리셋 완료 (180.0° / 0.0°)');
        return this.getSnapshot();
      }

      const rot = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_RESET,
        encodeReqMotorReset(1, false),
        90000
      );
      const rotCode = toInt(rot.get(2), 0);
      if (rotCode === -14511) {
        // -14511 is CODE_STEP_MOTOR_OVERTIME_GET_RESET_RETURN (the reset did not report back in
        // time). The firmware also answers it in EQ mode, but only the scope's own body status
        // (16405) says whether it really is in EQ mode.
        const eq = this.state.bodyMode === 'eq';
        this.state.rotationLocked = eq;
        this.state.rotationErrorCode = -14511;
        this.pushLog(
          'warn',
          eq
            ? '적도의(EQ) 모드에서는 회전축 리셋이 잠겨 있어 건너뜁니다.'
            : '방위축 원점 리셋이 끝나지 않았습니다 (-14511: 리셋 응답 시간 초과). 방위축이 걸리는 곳 없이 돌 수 있는지 확인한 뒤 다시 시도하세요.'
        );
      } else {
        this.state.rotationLocked = false;
        this.state.rotationErrorCode = null;
        this.assertReplyOk('회전축 리셋', rot, 2);
      }
      await this.delay(350);

      const pitch = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_RESET,
        encodeReqMotorReset(2, true),
        90000
      );
      this.assertReplyOk('고도축(Pitch) 리셋', pitch, 2);
      await this.delay(350);
      await this.queryMotorPositions();
      this.pushLog('ok', '모터 원점 리셋 완료');
      return this.getSnapshot();
    } finally {
      this.state.motorBusy = false;
      this.emitStatus();
    }
  }

  /** A manual move means the scope no longer points at the GoTo target. */
  private releaseGotoPointing(): void {
    if (this.state.pointingSource === 'goto') {
      this.state.pointingSource = 'motor';
    }
  }

  public async motorMoveTo(motorId: 1 | 2, positionDeg: number): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!Number.isFinite(positionDeg) || positionDeg < -360 || positionDeg > 360) {
      throw new DwarfValidationError('이동 목표 각도는 -360° ~ +360° 범위여야 합니다.');
    }
    this.releaseGotoPointing();
    this.state.motorBusy = true;
    this.emitStatus();
    try {
      if (this.simMode) {
        await this.delay(220);
        if (motorId === 1) this.state.rotationDeg = ((positionDeg % 360) + 360) % 360;
        else this.state.pitchDeg = Math.max(0, Math.min(180, positionDeg));
        this.syncPointingFromMotorOrFallback('sim');
        this.pushLog('ok', `[시뮬레이션] ${motorId === 1 ? '방위축' : '고도축'} ${positionDeg.toFixed(1)}° 이동 완료`);
        return this.getSnapshot();
      }
      const res = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_RUN_TO,
        encodeReqMotorRunTo(motorId, positionDeg, 30.0, 500, 0),
        45000
      );
      this.assertReplyOk(motorId === 1 ? '방위/회전축 이동' : '고도축 이동', res, 2);
      await this.delay(280);
      await this.queryMotorPositions();
      return this.getSnapshot();
    } finally {
      this.state.motorBusy = false;
      this.emitStatus();
    }
  }

  public async motorPointZenith(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (this.model.pitchZenith === null) {
      throw new DwarfValidationError(
        `${this.model.name} 모델의 천정(Zenith) 기준 모터 각도는 아직 고정값이 없어 수동 조이스틱이나 캘리브레이션으로 조정해야 합니다.`
      );
    }
    if (!this.state.rotationLocked && this.model.rotationCenter !== null) {
      await this.motorMoveTo(1, this.model.rotationCenter);
      await this.delay(250);
    }
    await this.motorMoveTo(2, this.model.pitchZenith);
    this.pushLog('ok', '경통 천정(하늘 방향) 정렬 완료');
    return this.getSnapshot();
  }

  public async motorCloseBarrel(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (this.model.pitchClosed === null) {
      throw new DwarfValidationError(
        `${this.model.name} 모델의 경통 닫기 각도는 아직 고정값이 없어 지원되지 않습니다.`
      );
    }
    this.state.motorBusy = true;
    this.emitStatus();
    try {
      if (this.simMode) {
        await this.delay(250);
        this.state.pitchDeg = this.model.pitchClosed;
        this.syncPointingFromMotorOrFallback('sim');
        this.pushLog('ok', '[시뮬레이션] 경통 닫기 완료');
        return this.getSnapshot();
      }
      const res = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_RUN_TO,
        encodeReqMotorRunTo(2, this.model.pitchClosed, 30.0, 500, 2),
        45000
      );
      this.assertReplyOk('경통 닫기', res, 2);
      await this.delay(300);
      await this.queryMotorPositions();
      this.pushLog('ok', '경통 닫기 완료');
      return this.getSnapshot();
    } finally {
      this.state.motorBusy = false;
      this.emitStatus();
    }
  }

  private applySimulatedJoystickStep(angleDeg: number, length: number, dtSec: number): void {
    const rad = (angleDeg * Math.PI) / 180;
    const vx = Math.cos(rad) * length;
    const vy = Math.sin(rad) * length;
    const speedDegPerSec = 24;
    const curRot = this.state.rotationDeg ?? 180;
    const curPitch = this.state.pitchDeg ?? 45;
    if (!this.state.rotationLocked) {
      const nextRot = ((curRot + vx * speedDegPerSec * dtSec) % 360 + 360) % 360;
      this.state.rotationDeg = Number(nextRot.toFixed(2));
    }
    const nextPitch = Math.max(0, Math.min(180, curPitch + vy * speedDegPerSec * dtSec));
    this.state.pitchDeg = Number(nextPitch.toFixed(2));
    this.syncPointingFromMotorOrFallback('sim');
    this.emitStatus();
  }

  /**
   * Sky altitude the scope points at, for converting a sideways offset into an azimuth turn.
   * The raw pitch motor angle is NOT the altitude on V3 models (DWARF 3: about 82.5° at the
   * horizon and 172.5° at the zenith; DWARF mini unknown), and reading it as altitude made a
   * pitch of ~100° look like 80° altitude — so centering turned 2–3× too far sideways.
   * Use the pointing NoxChart tracks (after a sync / GoTo); otherwise a typical 35°.
   */
  private estimateSkyAltitudeDeg(): number {
    const { pointingRaHours, pointingDecDeg } = this.state;
    const pointingKnown =
      pointingRaHours !== null &&
      pointingDecDeg !== null &&
      (this.state.isSynced || this.state.pointingSource === 'goto' || this.state.trackingState === 1);
    if (pointingKnown) {
      const lst = getLstDeg(Date.now(), this.observerLon);
      return equatorialHoursToHorizontal(pointingRaHours!, pointingDecDeg!, lst, this.observerLat).altDeg;
    }
    if (this.virtualPointingAltDeg !== null) return this.virtualPointingAltDeg;
    if (this.model.key === 'dwarf3' && this.state.pitchDeg !== null && this.state.pitchErrorCode === null) {
      return Math.max(-5, Math.min(89.5, this.state.pitchDeg - 82.5));
    }
    return 35;
  }

  public async centerByViewOffset(params: {
    channel: 'wide' | 'tele';
    normX: number;
    normY: number;
  }): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const { channel, normX, normY } = params;
    if (!Number.isFinite(normX) || !Number.isFinite(normY) || Math.abs(normX) > 0.55 || Math.abs(normY) > 0.55) {
      throw new DwarfValidationError('화면 중심 이동 좌표가 유효 범위를 벗어났습니다.');
    }

    const fovW =
      channel === 'wide'
        ? this.state.wideFovWidthDeg || this.model.wideFovWidthDeg
        : this.state.fovWidthDeg || this.model.fovWidthDeg;
    const fovH =
      channel === 'wide'
        ? this.state.wideFovHeightDeg || this.model.wideFovHeightDeg
        : this.state.fovHeightDeg || this.model.fovHeightDeg;

    const clampedX = Math.max(-0.5, Math.min(0.5, normX));
    const clampedY = Math.max(-0.5, Math.min(0.5, normY));
    const dxDeg = clampedX * fovW;
    const dyDeg = -clampedY * fovH;
    const angDistDeg = Math.hypot(dxDeg, dyDeg);
    if (angDistDeg < 0.08) {
      return this.getSnapshot();
    }

    this.stopGotoTimers();
    this.releaseGotoPointing();
    this.activeJoystickVector = null;
    this.stopJoystickTimer();

    const curAltDeg = this.estimateSkyAltitudeDeg();
    // cos(alt) floor 0.5 (alt 60°): a wrong altitude must not turn a click into a huge slew.
    const cosAlt = Math.max(0.5, Math.cos((Math.max(0, Math.min(80, curAltDeg)) * Math.PI) / 180));
    const deltaAzDeg = dxDeg / cosAlt;

    if (this.simMode) {
      this.state.motorBusy = true;
      this.emitStatus();
      try {
        await this.delay(180);
        if (!this.state.rotationLocked) {
          this.state.rotationDeg = Number(wrapDeg360((this.state.rotationDeg ?? 180) + deltaAzDeg).toFixed(2));
        }
        const nextPitch = Math.max(0, Math.min(180, (this.state.pitchDeg ?? 45) + dyDeg));
        this.state.pitchDeg = Number(nextPitch.toFixed(2));
        this.syncPointingFromMotorOrFallback('sim');
        this.pushLog(
          'ok',
          `[시뮬레이션] ${channel === 'wide' ? '광각' : '망원'} 더블클릭 위치 중심으로 이동 (${dxDeg >= 0 ? '+' : ''}${dxDeg.toFixed(1)}°, ${dyDeg >= 0 ? '+' : ''}${dyDeg.toFixed(1)}°)`
        );
        return this.getSnapshot();
      } finally {
        this.state.motorBusy = false;
        this.emitStatus();
      }
    }

    // The joystick drives the two motors (azimuth, altitude). A sideways sky offset dx needs an
    // azimuth turn of dx / cos(altitude) — without this the horizontal part of a move fell
    // short (by ~30 % at 45° altitude). Plan the move in motor degrees.
    const motorDistDeg = Math.hypot(deltaAzDeg, dyDeg);
    const angleDeg = ((Math.atan2(dyDeg, deltaAzDeg) * 180) / Math.PI + 360) % 360;
    let length = 0.2;
    let degPerSec = 4.0;
    let tier: 0 | 1 | 2 = 0;
    if (motorDistDeg >= 4.0) {
      length = 0.75;
      degPerSec = 15.0;
      tier = 2;
    } else if (motorDistDeg >= 1.0) {
      length = 0.45;
      degPerSec = 9.0;
      tier = 1;
    }
    // The joystick moves at an unknown real speed (firmware ramping, model, length); the
    // nominal °/s above are guesses. Scale them by what earlier moves actually achieved.
    // Until a tier has been measured, aim a bit short: the scope keeps moving briefly after
    // the stop command (deceleration ramp + network delay), so an unmeasured move tended to
    // overshoot. The closed loop below finishes a short move and learns the speed.
    const STOP_LAG_MS = 90;
    // Aim short only when the pitch closed loop below can measure and finish the move.
    const canMeasure = this.state.pitchErrorCode === null && this.state.pitchDeg !== null && Math.abs(dyDeg) >= 0.3;
    const aimFraction = this.joystickSpeedLearned[tier] || !canMeasure ? 1 : 0.85;
    let effDegPerSec = degPerSec * this.joystickSpeedScale[tier];
    // A move shorter than the shortest pulse (110 ms + stop lag) at this speed: slow the
    // joystick down (speed scales with stick length) instead of overshooting.
    let lengthFactor = 1;
    const minPulseDeg = (effDegPerSec * (110 + STOP_LAG_MS)) / 1000;
    if (motorDistDeg * aimFraction < minPulseDeg * 1.2) {
      lengthFactor = Math.max(0.2, (motorDistDeg * aimFraction) / (minPulseDeg * 1.5));
      length = Math.max(0.05, length * lengthFactor);
      effDegPerSec *= lengthFactor;
    }
    const durationMs = Math.max(
      110,
      Math.min(3500, Math.round(((motorDistDeg * aimFraction) / effDegPerSec) * 1000) - STOP_LAG_MS)
    );
    this.pushLog(
      'info',
      `${channel === 'wide' ? '광각' : '망원'} 선택 지점 중심 이동 (${dxDeg >= 0 ? '+' : ''}${dxDeg.toFixed(1)}°, ${dyDeg >= 0 ? '+' : ''}${dyDeg.toFixed(1)}° · ${(durationMs / 1000).toFixed(2)}s)`
    );

    const pitchBefore = this.state.pitchErrorCode === null ? this.state.pitchDeg : null;
    let snap = await this.motorJoystick(angleDeg, length, durationMs);

    // Closed loop on the pitch axis: pitch motor degrees are sky degrees, so the measured pitch
    // change tells how far the move really went (both axes share the same burst). Learn the
    // speed for this tier and correct a clear undershoot or overshoot with one more pulse.
    const pitchAfter = this.state.pitchErrorCode === null ? this.state.pitchDeg : null;
    if (pitchBefore !== null && pitchAfter !== null && Math.abs(dyDeg) >= 0.3) {
      const ratio = Math.abs(pitchAfter - pitchBefore) / Math.abs(dyDeg);
      if (ratio > 0.2 && ratio < 3) {
        // Model: travel = speed × (burst + stop lag). Measure the real speed for this tier.
        const movedDeg = ratio * motorDistDeg;
        const realDegPerSec = movedDeg / ((durationMs + STOP_LAG_MS) / 1000);
        const measuredScale = realDegPerSec / (degPerSec * lengthFactor);
        const firstMeasure = !this.joystickSpeedLearned[tier];
        this.joystickSpeedScale[tier] = Math.max(
          0.2,
          Math.min(4, firstMeasure ? measuredScale : 0.5 * this.joystickSpeedScale[tier] + 0.5 * measuredScale)
        );
        this.joystickSpeedLearned[tier] = true;
        const remainingDeg = motorDistDeg - movedDeg; // < 0 means overshoot
        // The shortest pulse (110 ms + stop lag) moves this far; correcting an error smaller
        // than that would only overshoot the other way.
        const minStepDeg = (realDegPerSec * (110 + STOP_LAG_MS)) / 1000;
        if (
          Math.abs(remainingDeg) >= Math.max(0.15, 0.6 * minStepDeg) &&
          (ratio < 0.85 || ratio > 1.15) &&
          realDegPerSec > 0
        ) {
          const corrMs = Math.max(
            110,
            Math.min(3500, Math.round((Math.abs(remainingDeg) / realDegPerSec) * 1000) - STOP_LAG_MS)
          );
          const corrAngle = remainingDeg > 0 ? angleDeg : (angleDeg + 180) % 360;
          this.pushLog(
            'info',
            `중심 이동 보정: ${remainingDeg > 0 ? '남은' : '지나친'} ${Math.abs(remainingDeg).toFixed(2)}° ${
              remainingDeg > 0 ? '추가' : '되돌림'
            } (${(corrMs / 1000).toFixed(2)}s)`
          );
          snap = await this.motorJoystick(corrAngle, length, corrMs);
        }
      }
    }
    if (this.state.isSynced && this.state.rotationDeg === null && this.virtualPointingAzDeg !== null) {
      if (!this.state.rotationLocked) {
        this.virtualPointingAzDeg = wrapDeg360(this.virtualPointingAzDeg + deltaAzDeg);
      }
      if (this.state.pitchDeg === null && this.virtualPointingAltDeg !== null) {
        this.virtualPointingAltDeg = Math.max(-5, Math.min(89.5, this.virtualPointingAltDeg + dyDeg));
      }
      this.syncPointingFromMotorOrFallback('sync');
      this.emitStatus();
      return this.getSnapshot();
    }
    return snap;
  }

  public async startJoystickStream(
    angleDeg: number,
    length: number
  ): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!Number.isFinite(angleDeg) || angleDeg < 0 || angleDeg > 360) {
      throw new DwarfValidationError('조이스틱 각도는 0~360° 범위여야 합니다.');
    }
    if (!Number.isFinite(length) || length <= 0 || length > 1) {
      throw new DwarfValidationError('조이스틱 강도는 0 초과 ~ 1.0 이하 범위여야 합니다.');
    }

    // Cancel any pending post-stop position query or fixed-duration timer immediately
    this.joystickGen += 1;
    if (this.joystickPositionQueryTimer) {
      clearTimeout(this.joystickPositionQueryTimer);
      this.joystickPositionQueryTimer = null;
    }
    if (this.joystickTimer) {
      clearInterval(this.joystickTimer);
      this.joystickTimer = null;
    }

    const wasAlreadyStreaming = Boolean(this.joystickStreamTimer && this.activeJoystickVector);
    const normalizedAngle = ((angleDeg % 360) + 360) % 360;
    const clampedLength = Math.max(0.01, Math.min(1, length));
    this.activeJoystickVector = {
      angleDeg: normalizedAngle,
      length: clampedLength,
      updatedAt: Date.now(),
    };

    const wasBusy = this.state.motorBusy;
    this.releaseGotoPointing();
    this.state.motorBusy = true;

    if (this.simMode) {
      this.applySimulatedJoystickStep(normalizedAngle, clampedLength, 0.12);
      if (!wasAlreadyStreaming) {
        this.joystickStreamTimer = setInterval(() => {
          const vec = this.activeJoystickVector;
          if (!vec || !this.simMode || this.state.connectionState !== 'connected') {
            this.stopJoystickStreamTimerOnly();
            this.state.motorBusy = false;
            this.emitStatus();
            return;
          }
          if (Date.now() - vec.updatedAt > 3500) {
            this.activeJoystickVector = null;
            this.stopJoystickStreamTimerOnly();
            this.state.motorBusy = false;
            this.emitStatus();
            return;
          }
          this.applySimulatedJoystickStep(vec.angleDeg, vec.length, 0.12);
        }, 130);
      }
      return this.getSnapshot();
    }

    const sendCurrent = () => {
      const vec = this.activeJoystickVector;
      if (!vec || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const payload = encodeReqMotorServiceJoystick(vec.angleDeg, vec.length);
      this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK, payload);
      if (this.state.isSynced && this.state.rotationDeg === null && this.virtualPointingAzDeg !== null) {
        const rad = (vec.angleDeg * Math.PI) / 180;
        const stepAz = Math.cos(rad) * vec.length * 10 * 0.12;
        if (!this.state.rotationLocked) {
          this.virtualPointingAzDeg = wrapDeg360(this.virtualPointingAzDeg + stepAz);
        }
        if (this.state.pitchDeg === null && this.virtualPointingAltDeg !== null) {
          const stepAlt = Math.sin(rad) * vec.length * 10 * 0.12;
          this.virtualPointingAltDeg = Math.max(-5, Math.min(89.5, this.virtualPointingAltDeg + stepAlt));
        }
        this.syncPointingFromMotorOrFallback('sync');
      }
    };
    sendCurrent();

    // Reuse existing interval when updating vector mid-drag so motor stream cadence stays smooth
    if (!wasAlreadyStreaming) {
      this.joystickStreamTimer = setInterval(() => {
        const vec = this.activeJoystickVector;
        if (!vec || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
          this.stopJoystickStreamTimerOnly();
          this.state.motorBusy = false;
          return;
        }
        if (Date.now() - vec.updatedAt > 3500) {
          // Safety watchdog stop if client connection drops mid-drag
          this.activeJoystickVector = null;
          this.stopJoystickStreamTimerOnly();
          this.state.motorBusy = false;
          try {
            this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP, Buffer.alloc(0));
          } catch {
            // ignore
          }
          this.emitStatus();
          return;
        }
        try {
          sendCurrent();
        } catch {
          this.stopJoystickStreamTimerOnly();
        }
      }, 120);
    }

    // Only broadcast SSE on idle->busy transition to avoid flooding React renders during drag
    if (!wasBusy) {
      this.emitStatus();
    }
    return this.getSnapshot();
  }

  public async stopJoystickStream(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const stopGen = ++this.joystickGen;
    this.activeJoystickVector = null;
    this.stopJoystickStreamTimerOnly();
    if (!this.simMode) {
      // Send STOP immediately without blocking the next drag on a 1.2s+ RPC timeout
      try {
        this.sendRaw(
          MODULE_ID.MOTOR,
          DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP,
          Buffer.alloc(0)
        );
      } catch {
        // ignore if socket closed
      }
      // Query resting motor angles after mechanical settle ONLY if no new drag started since
      this.joystickPositionQueryTimer = setTimeout(() => {
        this.joystickPositionQueryTimer = null;
        if (
          this.joystickGen !== stopGen ||
          this.activeJoystickVector !== null ||
          this.state.connectionState !== 'connected'
        ) {
          return;
        }
        void this.queryMotorPositions().catch(() => undefined);
      }, 320);
    }
    this.state.motorBusy = false;
    this.emitStatus();
    return this.getSnapshot();
  }

  public async motorJoystick(
    angleDeg: number,
    length: number,
    durationMs = 450,
    maxDurationMs = 3500
  ): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!Number.isFinite(angleDeg) || angleDeg < 0 || angleDeg > 360) {
      throw new DwarfValidationError('조이스틱 각도는 0~360° 범위여야 합니다.');
    }
    if (!Number.isFinite(length) || length <= 0 || length > 1) {
      throw new DwarfValidationError('조이스틱 강도는 0 초과 ~ 1.0 이하 범위여야 합니다.');
    }
    const clampedMs = Math.max(100, Math.min(maxDurationMs, Math.trunc(durationMs)));
    this.releaseGotoPointing();
    this.stopJoystickTimer();
    this.state.motorBusy = true;
    this.emitStatus();

    try {
      if (this.simMode) {
        await this.delay(Math.min(250, clampedMs));
        this.applySimulatedJoystickStep(angleDeg, length, clampedMs / 1000);
        return this.getSnapshot();
      }

      const payload = encodeReqMotorServiceJoystick(angleDeg, length);
      this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK, payload);

      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(stopAt);
          this.stopJoystickTimer();
          resolve();
        };
        // Stop exactly on time. (Checking the time only inside the 120 ms heartbeat let every
        // burst run up to 120 ms long, which made short moves — e.g. double-click centering —
        // overshoot.)
        const stopAt = setTimeout(finish, clampedMs);
        this.joystickTimer = setInterval(() => {
          if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            finish();
            return;
          }
          try {
            this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK, payload);
          } catch {
            finish();
          }
        }, 120);
      });

      await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP,
        Buffer.alloc(0),
        1200
      ).catch(() => undefined);
      await this.delay(250);
      await this.queryMotorPositions().catch(() => undefined);
      return this.getSnapshot();
    } finally {
      this.state.motorBusy = false;
      this.emitStatus();
    }
  }

  public async motorStopAll(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.activeJoystickVector = null;
    this.stopJoystickTimer();
    if (!this.simMode) {
      await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP,
        Buffer.alloc(0),
        1000
      ).catch(() => undefined);
      await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_STOP,
        encodeReqMotorStop(1),
        1200
      ).catch(() => undefined);
      await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_STOP,
        encodeReqMotorStop(2),
        1200
      ).catch(() => undefined);
      this.pushLog('info', '모터 정지 명령 확인 완료');
      await this.delay(250);
      await this.queryMotorPositions().catch(() => undefined);
    } else {
      this.pushLog('info', '[시뮬레이션] 모터 정지 완료');
    }
    this.state.motorBusy = false;
    this.emitStatus();
    return this.getSnapshot();
  }

  public async rebootDevice(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const modelName = this.state.modelName || this.model.name;
    this.activeJoystickVector = null;
    this.stopJoystickTimer();
    this.stopFocusTimers();
    this.stopGotoTimers();
    this.emit('abortStreams');

    if (this.simMode) {
      this.pushLog('info', `[시뮬레이션] ${modelName} 전원 재부팅 명령 전송...`);
      await this.delay(260);
      this.pushLog('info', `[시뮬레이션] ${modelName} 재부팅을 시작하여 연결을 종료합니다.`);
      return this.disconnect(false, false);
    }

    this.pushLog('info', `${modelName} 전원 재부팅(13505) 명령 전송 중...`);
    try {
      await this.callCommand(
        MODULE_ID.RGB_POWER,
        DWARF_CMD.RGB_POWER_REBOOT,
        Buffer.alloc(0),
        2500
      );
      this.pushLog('info', `${modelName} 재부팅 명령 응답 수신 — 장치가 재시작됩니다.`);
    } catch (err) {
      // Device may drop the WebSocket immediately upon initiating reboot
      const msg = err instanceof Error ? err.message : String(err);
      this.pushLog('info', `${modelName} 재부팅 명령 전송 완료 (${msg})`);
    }
    await this.delay(250);
    return this.disconnect(false, false);
  }

  public async powerDownDevice(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const modelName = this.state.modelName || this.model.name;
    this.activeJoystickVector = null;
    this.stopJoystickTimer();
    this.stopFocusTimers();
    this.stopGotoTimers();
    this.emit('abortStreams');

    if (this.simMode) {
      this.pushLog('info', `[시뮬레이션] ${modelName} 전원 끄기 명령 전송...`);
      await this.delay(260);
      this.pushLog('info', `[시뮬레이션] ${modelName} 전원을 종료하고 연결을 해제합니다.`);
      return this.disconnect(false, false);
    }

    this.pushLog('info', `${modelName} 전원 끄기(13502) 명령 전송 중...`);
    try {
      await this.callCommand(
        MODULE_ID.RGB_POWER,
        DWARF_CMD.RGB_POWER_POWER_DOWN,
        Buffer.alloc(0),
        2500
      );
      this.pushLog('info', `${modelName} 전원 끄기 명령 응답 수신 — 장치가 종료됩니다.`);
    } catch (err) {
      // Device may power off and drop the WebSocket immediately
      const msg = err instanceof Error ? err.message : String(err);
      this.pushLog('info', `${modelName} 전원 끄기 명령 전송 완료 (${msg})`);
    }
    await this.delay(250);
    return this.disconnect(false, false);
  }

  public async fetchAlbumPhotos(opts: { quiet?: boolean } = {}): Promise<DwarfAlbumItem[]> {
    this.ensureConnected();
    if (this.simMode) {
      const target = this.state.activeTargetName || 'M42_Orion';
      const safeName = target.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'AstroTarget';
      return [
        {
          id: `sim_${safeName}_1`,
          fileName: `${this.model.namePrefix}${safeName}_stack_${this.state.stackedCount || 24}f.png`,
          title: `${target} 라이브 스태킹 (${this.state.stackedCount || 24}프레임)`,
          mediaType: 'image',
          capturedAt: Date.now() - 120000,
          simulated: true,
        },
        {
          id: 'sim_M31_Andromeda',
          fileName: `${this.model.namePrefix}M31_Andromeda_30s_G80.png`,
          title: 'M31 안드로메다 은하 (시뮬레이션 샘플)',
          mediaType: 'image',
          capturedAt: Date.now() - 900000,
          simulated: true,
        },
      ];
    }

    const host = this.state.host;
    if (!host) return [];

    // Current DWARF firmware (DWARF II / 3 / mini): POST :8082/album/list/mediaInfos, files served
    // from the plain web server on port 80 at their filePath (dwarfii_api HTTP_API.md).
    let albumFailure = '';
    try {
      const result = await this.fetchAlbumMediaInfos(host);
      if (Array.isArray(result)) {
        if (!opts.quiet) this.pushLog('info', `망원경 앨범 목록: ${result.length}건 (album/list/mediaInfos)`);
        return result;
      }
      albumFailure = result.reason;
    } catch (err) {
      albumFailure =
        err instanceof Error && err.name === 'AbortError'
          ? '응답 시간 초과'
          : err instanceof Error
          ? err.message
          : '알 수 없는 오류';
    }
    if (!opts.quiet) {
      this.pushLog('warn', `망원경 앨범 목록을 읽지 못했습니다 (album/list/mediaInfos): ${albumFailure}`);
    }

    const candidateEndpoints = ['/getMediaList', '/album/list', '/media/list', '/getAlbumList'];
    for (const ep of candidateEndpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const resp = await fetch(`http://${host}:${API_PORT}${ep}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mediaType: 0, pageIndex: 0, pageSize: 30 }),
          signal: controller.signal,
        });
        if (!resp.ok) continue;
        const json = (await resp.json()) as { data?: unknown } & Record<string, unknown>;
        const rawList = Array.isArray(json?.data)
          ? json.data
          : json?.data && typeof json.data === 'object' && Array.isArray((json.data as Record<string, unknown>).list)
          ? ((json.data as Record<string, unknown>).list as unknown[])
          : Array.isArray((json as Record<string, unknown>).list)
          ? ((json as Record<string, unknown>).list as unknown[])
          : null;
        if (!rawList) continue;
        const items: DwarfAlbumItem[] = [];
        for (let i = 0; i < rawList.length; i++) {
          const row = rawList[i] as Record<string, unknown>;
          if (!row || typeof row !== 'object') continue;
          const filePath = String(
            row.filePath || row.path || row.url || row.mediaUrl || row.fileName || row.name || ''
          ).trim();
          const fileName =
            String(row.fileName || row.name || filePath.split('/').pop() || `dwarf_${i + 1}.jpg`).trim();
          const downloadUrl = filePath.startsWith('http')
            ? filePath
            : filePath
            ? `http://${host}:${API_PORT}${filePath.startsWith('/') ? '' : '/'}${filePath}`
            : undefined;
          const thumbRaw = typeof row.thumbnail === 'string' ? row.thumbnail : typeof row.thumbUrl === 'string' ? row.thumbUrl : '';
          const thumbnailUrl = thumbRaw
            ? thumbRaw.startsWith('http')
              ? thumbRaw
              : `http://${host}:${API_PORT}${thumbRaw.startsWith('/') ? '' : '/'}${thumbRaw}`
            : undefined;
          items.push({
            id: String(row.id ?? `${i}_${fileName}`),
            fileName,
            title: String(row.title || row.targetName || fileName),
            mediaType: /\.fits?$/i.test(fileName) ? 'fits' : 'image',
            thumbnailUrl,
            downloadUrl,
            sizeBytes: typeof row.fileSize === 'number' ? row.fileSize : undefined,
            capturedAt: typeof row.createTime === 'number' ? row.createTime : undefined,
          });
        }
        return items;
      } catch {
        // try next endpoint
      } finally {
        clearTimeout(timer);
      }
    }
    return [];
  }

  /** POST :8082/album/list/mediaInfos with `body`; returns the raw rows or why it failed. */
  private async postAlbumMediaInfos(
    host: string,
    body: Record<string, unknown>,
    timeoutMs: number
  ): Promise<unknown[] | { reason: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(`http://${host}:${API_PORT}/album/list/mediaInfos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!resp.ok) return { reason: `HTTP ${resp.status}` };
      const text = await resp.text();
      let json: { code?: number; data?: unknown; list?: unknown } & Record<string, unknown>;
      try {
        json = JSON.parse(text);
      } catch {
        return { reason: `JSON이 아닌 응답: ${text.slice(0, 80)}` };
      }
      if (typeof json.code === 'number' && json.code !== 0) {
        return { reason: `망원경 응답 코드 ${json.code}` };
      }
      // Firmware versions differ: the list may be data itself or data.list / data.mediaInfos.
      const dataObj = json.data && typeof json.data === 'object' ? (json.data as Record<string, unknown>) : null;
      const rawList: unknown[] | null = Array.isArray(json.data)
        ? json.data
        : dataObj && Array.isArray(dataObj.list)
        ? (dataObj.list as unknown[])
        : dataObj && Array.isArray(dataObj.mediaInfos)
        ? (dataObj.mediaInfos as unknown[])
        : dataObj && Array.isArray(dataObj.mediaInfoList)
        ? (dataObj.mediaInfoList as unknown[])
        : dataObj && Array.isArray(dataObj.items)
        ? (dataObj.items as unknown[])
        : dataObj && Array.isArray(dataObj.records)
        ? (dataObj.records as unknown[])
        : Array.isArray(json.list)
        ? (json.list as unknown[])
        : json.data === null || json.data === undefined
        ? []
        : null;
      if (!rawList) return { reason: `알 수 없는 응답 형식: ${text.slice(0, 80)}` };
      return rawList;
    } catch (err) {
      return {
        reason:
          err instanceof Error && err.name === 'AbortError'
            ? '응답 시간 초과'
            : err instanceof Error
            ? err.message
            : '알 수 없는 오류',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * The DWARF app (APK MediaInfoRequest) lists the album one media type at a time:
   * { mediaType, pageIndex, pageSize } — 1 = photos, 4 = astro stacks (dwarfAlp). The
   * { mediaTypeList: [...] } body from the dwarfii_api notes came back empty on a DWARF mini,
   * so ask per type and merge; that body is kept only as a last fallback.
   */
  private async fetchAlbumMediaInfos(
    host: string
  ): Promise<DwarfAlbumItem[] | { reason: string }> {
    const TYPES = [4, 1, 0, 2, 3, 5, 6];
    const rows: Array<{ row: unknown; type: number | undefined }> = [];
    const failures: string[] = [];
    let anyOk = false;
    for (const t of TYPES) {
      const res = await this.postAlbumMediaInfos(host, { mediaType: t, pageIndex: 0, pageSize: 60 }, 8000);
      if (Array.isArray(res)) {
        anyOk = true;
        for (const row of res) rows.push({ row, type: t });
      } else {
        failures.push(`종류 ${t}: ${res.reason}`);
        if (res.reason.startsWith('HTTP 4') || res.reason === '응답 시간 초과') break;
      }
    }
    if (rows.length === 0) {
      const legacy = await this.postAlbumMediaInfos(
        host,
        { mediaTypeList: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] },
        15000
      );
      if (Array.isArray(legacy)) {
        anyOk = true;
        for (const row of legacy) rows.push({ row, type: undefined });
      } else {
        failures.push(`목록 요청: ${legacy.reason}`);
      }
    }
    if (!anyOk) return { reason: failures.slice(0, 3).join(' · ') || '응답 없음' };

    const seen = new Set<string>();
    const rawList: unknown[] = [];
    const requestedType = new Map<unknown, number | undefined>();
    for (const { row, type } of rows) {
      const r = row as Record<string, unknown>;
      const key = r && typeof r === 'object' && typeof r.filePath === 'string' ? r.filePath : null;
      if (key) {
        if (seen.has(key)) continue;
        seen.add(key);
      }
      rawList.push(row);
      requestedType.set(row, type);
    }
    const fileUrl = (p: string) =>
      p.startsWith('http') ? p : `http://${host}${p.startsWith('/') ? '' : '/'}${encodeURI(p)}`;
    const items: DwarfAlbumItem[] = [];
    rawList.forEach((raw, i) => {
      const row = raw as Record<string, unknown>;
      if (!row || typeof row !== 'object') return;
      const filePath = typeof row.filePath === 'string' ? row.filePath.trim() : '';
      const fileName =
        (typeof row.fileName === 'string' && row.fileName.trim()) ||
        filePath.split('/').pop() ||
        `dwarf_${i + 1}.jpg`;
      const mediaType = typeof row.mediaType === 'number' ? row.mediaType : requestedType.get(raw);
      const details =
        row.astroImageDetails && typeof row.astroImageDetails === 'object'
          ? (row.astroImageDetails as Record<string, unknown>)
          : null;
      const target =
        (typeof row.astroTargetName === 'string' && row.astroTargetName.trim()) ||
        (details && typeof details.target === 'string' && details.target.trim()) ||
        '';
      const stacked = details && typeof details.shotsStacked === 'number' ? details.shotsStacked : null;
      const mtime = typeof row.modificationTime === 'number' ? row.modificationTime : undefined;
      const thumbPath = typeof row.thumbnailPath === 'string' ? row.thumbnailPath.trim() : '';
      items.push({
        id: filePath || `${i}_${fileName}`,
        fileName,
        title:
          mediaType === 4 && target
            ? `${target} 스태킹${stacked !== null ? ` (${stacked}장)` : ''}`
            : target || fileName,
        mediaType: /\.fits?$/i.test(fileName) ? 'fits' : 'image',
        thumbnailUrl: thumbPath ? fileUrl(thumbPath) : undefined,
        downloadUrl: filePath ? fileUrl(filePath) : undefined,
        sizeBytes: typeof row.fileSize === 'number' ? row.fileSize : undefined,
        // modificationTime is in seconds
        capturedAt: mtime !== undefined ? (mtime < 1e12 ? mtime * 1000 : mtime) : undefined,
        albumMediaType: mediaType,
      });
    });
    items.sort((a, b) => (b.capturedAt ?? 0) - (a.capturedAt ?? 0));
    return items;
  }

  /** General-purpose control-log line from server.ts (e.g. automatic photo saving). */
  public logServerEvent(level: DwarfLogEntry['level'], message: string): void {
    if (this.state.connectionState !== 'connected') return;
    this.pushLog(level, message);
  }

  public isRtspPrimaryModel(): boolean {
    return this.model.key === 'dwarfmini' || this.model.key === 'dwarf3';
  }

  /**
   * Verified against stevejcl/dwarfium (previewSession.ts & task_center.proto):
   * ReqEnterCamera { ClientParams client_param = 3 { int32 encode_type = 1 } } expects encode_type = 1
   * on DWARF mini / DWARF 3 as well as DWARF II.
   */
  public getCameraEncodeType(): 0 | 1 {
    return 1;
  }

  public shouldPreferRtsp(channel: 'tele' | 'wide'): boolean {
    if (!this.isRtspPrimaryModel()) return false;
    // During active Astro Live Stacking on the corresponding lens, DWARF 3 / DWARF mini outputs
    // the live-stacked preview over HTTP :8092.
    if (this.state.captureState === 1) {
      if (channel === 'tele' && this.state.activeCaptureChannel !== 'wide') return false;
      if (channel === 'wide' && this.state.activeCaptureChannel === 'wide') return false;
    }
    return true;
  }

  public async openCameraStream(
    channel: 'tele' | 'wide' | 'both',
    applySavedParams = false,
    forceReopen = false
  ): Promise<void> {
    this.ensureConnected();
    if (this.simMode) return;
    if (channel === 'both') {
      await this.openCameraStream('tele', applySavedParams, forceReopen);
      await this.delay(180);
      await this.openCameraStream('wide', applySavedParams, forceReopen);
      return;
    }
    const existing = this.cameraOpenInFlight.get(channel);
    if (existing) {
      await existing;
      return;
    }
    const recentlyOpened =
      !forceReopen &&
      this.cameraOpenedAt[channel] > 0 &&
      Date.now() - this.cameraOpenedAt[channel] < 5000;
    // A plain open (no restart, no params) for a channel already opened in this session is a
    // no-op. Re-sending ENTER_CAMERA / GO_LIVE / preview quality on every Main↔PIP swap made
    // the scope restart its encoders, which dropped both RTSP streams and started a
    // reconnect → restart → drop loop.
    if (!forceReopen && !applySavedParams && this.cameraOpenedAt[channel] > 0) {
      return;
    }
    if (recentlyOpened && !applySavedParams) {
      return;
    }
    const task = (async () => {
      try {
        const encType = this.getCameraEncodeType();
        if (forceReopen || !recentlyOpened) {
          // 1. Enter camera task session once per session (avoid repeating on 'both' tele+wide)
          const needsEnterCamera =
            this.cameraSessionEnteredAt === 0 ||
            (forceReopen && Date.now() - this.cameraSessionEnteredAt > 3000);
          if (needsEnterCamera) {
            await this.callCommand(
              MODULE_ID.DEVICE_CONFIG,
              DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
              encodeReqEnterCamera(encType),
              3000
            ).catch(() => undefined);
            this.cameraSessionEnteredAt = Date.now();
            await this.delay(100);
          }

          if (this.isRtspPrimaryModel()) {
            // No GO_LIVE here. Tele GO_LIVE (11010) and Wide GO_LIVE (11020) switch the scope's
            // live pipeline, so waking one camera this way dropped the other camera's stream;
            // the monitor's recovery then woke the other one, and the two kept flipping
            // (endless tele <-> wide switching). They also interrupt a running capture.
            // dwarfium's openDevicePreview() only sends enterCamera + preview quality and uses
            // GO_LIVE solely for an explicit "return to live" when the camera is idle.

            // 2. Activate V3 live preview stream (10050 Tele / 12036 Wide, level = 1)
            await this.callCommand(
              channel === 'wide' ? MODULE_ID.CAMERA_WIDE : MODULE_ID.CAMERA_TELE,
              channel === 'wide'
                ? DWARF_CMD.CAMERA_WIDE_SET_PREVIEW_QUALITY
                : DWARF_CMD.CAMERA_TELE_SET_PREVIEW_QUALITY,
              encodeReqSetPreviewQuality(1),
              3000
            ).catch(() => undefined);
            this.cameraOpenedAt[channel] = Date.now();
            await this.delay(140);
          } else {
            // 4. Legacy DWARF II openCamera command (not used on DWARF mini / DWARF 3)
            const openModule = channel === 'wide' ? MODULE_ID.CAMERA_WIDE : MODULE_ID.CAMERA_TELE;
            const openCmd =
              channel === 'wide'
                ? DWARF_CMD.CAMERA_WIDE_OPEN_CAMERA
                : DWARF_CMD.CAMERA_TELE_OPEN_CAMERA;
            const openPayload =
              channel === 'wide' ? Buffer.alloc(0) : encodeReqOpenCamera(false, encType);
            await this.callCommand(openModule, openCmd, openPayload, 3500).catch(() => undefined);
            this.cameraOpenedAt[channel] = Date.now();
            await this.delay(200);
          }
        }

        if (applySavedParams) {
          if (channel === 'tele') {
            const teleCfg = this.resolveTeleParamsForModel(
              this.state.lastCaptureParams
                ? {
                    exposure: this.state.lastCaptureParams.exposureName,
                    expMode: this.state.lastCaptureParams.expMode,
                    gain: this.state.lastCaptureParams.gain,
                    filterKey: this.state.lastCaptureParams.filterKey,
                    stackCount: this.state.lastCaptureParams.stackCount,
                    binning: this.state.lastCaptureParams.binning,
                    stackFormat: this.state.lastCaptureParams.stackFormat,
                  }
                : this.pendingInitTeleParams
            );
            await this.setCaptureParams(teleCfg, true).catch(() => undefined);
          } else {
            const wideCfg = this.resolveWideParamsForModel(
              this.state.lastWideCaptureParams
                ? {
                    exposure: this.state.lastWideCaptureParams.exposureName,
                    expMode: this.state.lastWideCaptureParams.expMode,
                    gain: this.state.lastWideCaptureParams.gain,
                    stackCount: this.state.lastWideCaptureParams.stackCount,
                  }
                : this.pendingInitWideParams
            );
            await this.setWideCaptureParams(wideCfg, true).catch(() => undefined);
          }
        }
        // Allow hardware RTSP/MJPEG encoder to spin up cleanly before client connects
        await this.delay(280);
      } catch {
        // Non-fatal: stream endpoint may already be open on device
      } finally {
        this.cameraOpenInFlight.delete(channel);
      }
    })();
    this.cameraOpenInFlight.set(channel, task);
    await task;
  }

  public getRtspCandidateUrls(channel: 'tele' | 'wide'): string[] {
    this.ensureConnected();
    if (this.simMode || !this.state.host) return [];
    const host = this.state.host;
    if (channel === 'wide') {
      return [
        `rtsp://${host}:${STREAM_RTSP_PORT}/ch1/stream0`,
        `rtsp://${host}:${STREAM_RTSP_PORT}/ch1/stream1`,
      ];
    }
    return [
      `rtsp://${host}:${STREAM_RTSP_PORT}/ch0/stream0`,
      `rtsp://${host}:${STREAM_RTSP_PORT}/ch0/stream1`,
    ];
  }

  public getStreamCandidateUrls(channel: 'tele' | 'wide'): string[] {
    this.ensureConnected();
    if (this.simMode || !this.state.host) return [];
    const host = this.state.host;
    if (channel === 'wide') {
      return this.isRtspPrimaryModel()
        ? [
            `http://${host}:${STREAM_PORT}/thirdstream`,
            `http://${host}:${STREAM_PORT}/secondstream`,
          ]
        : [
            `http://${host}:${STREAM_PORT}/secondstream`,
            `http://${host}:${STREAM_PORT}/thirdstream`,
          ];
    }
    return [`http://${host}:${STREAM_PORT}/mainstream`];
  }

  /** Expected time between live-view frames: one manual exposure, about 1 s in auto exposure. */
  public getFrameIntervalMs(channel: 'tele' | 'wide'): number {
    const params = channel === 'wide' ? this.state.lastWideCaptureParams : this.state.lastCaptureParams;
    if (!params || params.expMode !== 'manual') return 1000;
    const list = channel === 'wide' ? this.model.wideExposures : this.model.exposures;
    const matched = list.find((e) => e.name === params.exposureName);
    return matched ? Math.max(100, Math.round(matched.seconds * 1000) + 300) : 1000;
  }

  public getStreamTimeoutMs(channel: 'tele' | 'wide'): number {
    const expName =
      channel === 'wide'
        ? this.state.lastWideCaptureParams?.exposureName
        : this.state.lastCaptureParams?.exposureName;
    const list = channel === 'wide' ? this.model.wideExposures : this.model.exposures;
    const matched = expName ? list.find((e) => e.name === expName) : null;
    const expSec = matched ? matched.seconds : 1;
    // Allow at least 1 full exposure + encode overhead so long-exposure frames never time out prematurely
    return Math.max(8000, Math.min(45000, Math.round(expSec * 1000 + 6000)));
  }

  public async downloadAlbumUrl(rawUrl: string): Promise<{ buffer: Buffer; contentType: string }> {
    this.ensureConnected();
    const host = this.state.host;
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new DwarfValidationError('유효한 DWARF 미디어 URL이 아닙니다.');
    }
    if (!host || parsed.hostname !== host || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
      throw new DwarfValidationError('연결된 DWARF 망원경 주소의 파일만 다운로드할 수 있습니다.');
    }
    // The timeout also covers reading the body: a stacked FITS/TIFF from the album can be
    // tens of MB over the scope's Wi-Fi, which a flat 15 s limit aborted half-way.
    // Allow 20 s to get a response, then 180 s for the transfer.
    const controller = new AbortController();
    let timer = setTimeout(() => controller.abort(), 20000);
    try {
      const resp = await fetch(parsed.toString(), { signal: controller.signal });
      if (!resp.ok) {
        throw new DwarfCommandError(`망원경 사진 다운로드 실패 (${resp.status})`, undefined, 502);
      }
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), 180000);
      const arr = await resp.arrayBuffer();
      const contentType = resp.headers.get('content-type') || 'image/jpeg';
      return { buffer: Buffer.from(arr), contentType };
    } finally {
      clearTimeout(timer);
    }
  }

  private stopJoystickStreamTimerOnly(): void {
    if (this.joystickStreamTimer) {
      clearInterval(this.joystickStreamTimer);
      this.joystickStreamTimer = null;
    }
    if (this.joystickPositionQueryTimer) {
      clearTimeout(this.joystickPositionQueryTimer);
      this.joystickPositionQueryTimer = null;
    }
  }

  private stopJoystickTimer(): void {
    this.stopJoystickStreamTimerOnly();
    if (this.joystickTimer) {
      clearInterval(this.joystickTimer);
      this.joystickTimer = null;
    }
  }

  public async handoverSession(): Promise<DwarfTelemetrySnapshot> {
    if (this.state.connectionState !== 'connected') {
      return this.getSnapshot();
    }
    if (this.activeFocusDirection !== null || this.state.focusMoving) {
      await this.stopManualFocusStream().catch(() => undefined);
    }
    if (this.activeJoystickVector || this.joystickStreamTimer || this.joystickTimer) {
      await this.stopJoystickStream().catch(() => undefined);
    }
    this.emit('abortStreams');
    if (!this.simMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (!this.state.hostLock || this.state.hostSlaveMode !== 0) {
        await this.setMasterLock(true).catch(() => undefined);
      }
      await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_GET_STATE_INFO,
        Buffer.alloc(0),
        2200
      ).catch(() => undefined);
      await this.queryMotorPositions(false).catch(() => undefined);
    }
    this.emitStatus();
    return this.getSnapshot();
  }

  private stopFocusTimers(): void {
    this.focusCancelToken += 1;
    this.activeFocusDirection = null;
    if (this.focusStreamWatchdog) {
      clearTimeout(this.focusStreamWatchdog);
      this.focusStreamWatchdog = null;
    }
  }
}

export const dwarfScopeManager = new DwarfScopeManager();
