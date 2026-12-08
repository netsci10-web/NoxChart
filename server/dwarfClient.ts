import crypto from 'crypto';
import { EventEmitter } from 'events';
import net from 'net';
import WebSocket from 'ws';
import {
  DWARF_CMD,
  DWARF_MODELS,
  DecodedWsPacket,
  DwarfModelKey,
  DwarfModelProfile,
  MESSAGE_TYPE,
  MODULE_ID,
  PARAM_ID,
  SOLAR_SYSTEM_TARGET,
  decodeWireFields,
  decodeWsPacket,
  encodeReqAstroAutoFocus,
  encodeReqCaptureDarkFrameWithParam,
  encodeReqCaptureRawLiveStacking,
  encodeReqEnterCamera,
  encodeReqGotoDso,
  encodeReqGotoSolarSystem,
  encodeReqMotorGetPosition,
  encodeReqMotorReset,
  encodeReqMotorRunTo,
  encodeReqMotorServiceJoystick,
  encodeReqMotorStop,
  encodeReqSetExposureOrGain,
  encodeReqSetGeneralIntParam,
  encodeReqSetLocation,
  encodeReqSetTime,
  encodeReqSetTimezone,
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

export interface DwarfTelemetrySnapshot {
  connectionState: DwarfConnectionState;
  host: string | null;
  deviceName: string | null;
  deviceId: number | null;
  modelKey: DwarfModelKey | null;
  modelName: string | null;
  filters: DwarfModelProfile['filters'];
  exposures: Array<{ index: number; name: string; seconds: number }>;
  gains: Array<{ index: number; name: string; value: number }>;
  wideAstro: boolean;

  batteryPct: number | null;
  chargingState: number | null;
  temperatureC: number | null;
  cmosTempTeleC: number | null;
  cmosTempWideC: number | null;
  sdAvailableMb: number | null;
  sdTotalMb: number | null;
  bodyMode: 'eq' | 'azi' | 'unknown';
  shootingMode: number | null;

  rotationDeg: number | null;
  pitchDeg: number | null;
  rotationLocked: boolean;
  focusPosition: number | null;

  calibrationState: number; // 0 idle, 1 running, 2 stopping, 3 stopped, 4 plate solving
  calibrationAzi: number | null;
  calibrationAlt: number | null;
  autofocusState: number; // 0 idle, 1 running, 2 stopping, 3 stopped
  gotoState: number; // 0 idle, 1 running, 2 stopping, 3 stopped, 4 plate solving
  trackingState: number; // 0 idle, 1 running, 2 stopping, 3 stopped
  captureState: number; // 0 idle, 1 running, 2 stopping, 3 stopped
  darkCaptureState: number;
  darkProgressPct: number | null;
  darkRemainingSec: number | null;

  activeTargetName: string | null;
  stackedCount: number;
  currentFrameCount: number;
  totalFrameCount: number;
  lastCaptureParams: {
    exposureName: string;
    gain: number;
    filterKey: string;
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
  cmd: number;
  resolve: (pkt: DecodedWsPacket) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

const API_PORT = 8082;
const WS_PORT = 9900;
const CLOSE_DEVICE_OCCUPIED = 4409;
const MAX_LOGS = 60;

export class DwarfScopeManager extends EventEmitter {
  private ws: WebSocket | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private joystickTimer: NodeJS.Timeout | null = null;
  private clientId = crypto.randomUUID();
  private model: DwarfModelProfile = DWARF_MODELS.dwarfmini;
  private waiters: Set<PendingWaiter> = new Set();
  private logSeq = 1;

  private state: DwarfTelemetrySnapshot = this.createInitialSnapshot();

  private createInitialSnapshot(): DwarfTelemetrySnapshot {
    const def = DWARF_MODELS.dwarfmini;
    return {
      connectionState: 'disconnected',
      host: null,
      deviceName: null,
      deviceId: null,
      modelKey: null,
      modelName: null,
      filters: def.filters,
      exposures: def.exposures,
      gains: def.gains,
      wideAstro: def.wideAstro,
      batteryPct: null,
      chargingState: null,
      temperatureC: null,
      cmosTempTeleC: null,
      cmosTempWideC: null,
      sdAvailableMb: null,
      sdTotalMb: null,
      bodyMode: 'unknown',
      shootingMode: null,
      rotationDeg: null,
      pitchDeg: null,
      rotationLocked: false,
      focusPosition: null,
      calibrationState: 0,
      calibrationAzi: null,
      calibrationAlt: null,
      autofocusState: 0,
      gotoState: 0,
      trackingState: 0,
      captureState: 0,
      darkCaptureState: 0,
      darkProgressPct: null,
      darkRemainingSec: null,
      activeTargetName: null,
      stackedCount: 0,
      currentFrameCount: 0,
      totalFrameCount: 0,
      lastCaptureParams: null,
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

  public async connect(rawHost: string, modelOverride?: DwarfModelKey): Promise<DwarfTelemetrySnapshot> {
    const host = validateDwarfHost(rawHost);
    await this.disconnect(false);

    this.state = {
      ...this.createInitialSnapshot(),
      connectionState: 'connecting',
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

    this.state.deviceName =
      typeof info?.deviceName === 'string' && info.deviceName ? info.deviceName : this.model.name;
    this.state.deviceId =
      typeof info?.deviceId === 'number' ? info.deviceId : this.model.deviceId;
    this.state.modelKey = this.model.key;
    this.state.modelName = this.model.name;
    this.state.filters = this.model.filters;
    this.state.exposures = this.model.exposures;
    this.state.gains = this.model.gains;
    this.state.wideAstro = this.model.wideAstro;

    if (info) {
      this.pushLog('info', `모델 확인: ${this.model.name} (${this.state.deviceName})`);
    } else {
      this.pushLog(
        'warn',
        `HTTP :8082 /deviceInfo 응답 없음 — ${this.model.name} 프로파일로 WebSocket 연결 시도`
      );
    }

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`ws://${host}:${WS_PORT}/`, {
        handshakeTimeout: 5000,
        perMessageDeflate: false,
      });
      let settled = false;

      const failConnect = (msg: string, connState: DwarfConnectionState = 'error') => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        this.cleanupSocketOnly();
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
        this.ws = ws;
        this.state.connectionState = 'connected';
        this.state.lastError = null;
        this.state.lastPacketAt = Date.now();
        this.startPingLoop();
        this.pushLog('ok', `${this.model.name} WebSocket 제어 연결 완료 (${host})`);
        resolve();
        void this.refreshInitialTelemetry();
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
        const wasConnected = this.state.connectionState === 'connected';
        this.cleanupSocketOnly();
        if (!settled) {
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
        if (code === CLOSE_DEVICE_OCCUPIED) {
          const msg =
            '다른 클라이언트(DWARFLAB 앱 등)가 제어권을 가져가 연결이 해제되었습니다 (4409).';
          this.state.connectionState = 'occupied';
          this.state.lastError = msg;
          this.pushLog('error', msg);
        } else if (wasConnected) {
          const msg = `망원경과 WebSocket 연결이 종료되었습니다 (코드 ${code}).`;
          this.state.connectionState = 'disconnected';
          this.state.lastError = msg;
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
        this.state.lastError = err.message;
        this.pushLog('error', `WebSocket 오류: ${err.message}`);
      });
    });

    return this.getSnapshot();
  }

  public async disconnect(logAction = true): Promise<DwarfTelemetrySnapshot> {
    this.stopJoystickTimer();
    const hadSocket = Boolean(this.ws);
    this.cleanupSocketOnly();
    this.state.connectionState = 'disconnected';
    this.state.lastError = null;
    if (logAction && hadSocket) {
      this.pushLog('info', '망원경 연결을 해제했습니다.');
    } else {
      this.emitStatus();
    }
    return this.getSnapshot();
  }

  private cleanupSocketOnly(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.stopJoystickTimer();
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(new DwarfCommandError('연결이 종료되어 응답을 기다릴 수 없습니다.', undefined, 502));
    }
    this.waiters.clear();
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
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

  private ensureConnected(): WebSocket {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new DwarfCommandError('먼저 DWARF 망원경에 연결해 주세요.', undefined, 409);
    }
    return this.ws;
  }

  private sendRaw(moduleId: number, cmd: number, data: Buffer = Buffer.alloc(0)): void {
    const ws = this.ensureConnected();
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

  private waitForPacket(cmd: number, timeoutMs = 15000): Promise<DecodedWsPacket> {
    return new Promise((resolve, reject) => {
      const waiter: PendingWaiter = {
        cmd,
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
              `망원경 명령(${cmd}) 응답 시간이 초과되었습니다 (${Math.round(timeoutMs / 1000)}초).`,
              undefined,
              504
            )
          );
        }, timeoutMs),
      };
      this.waiters.add(waiter);
    });
  }

  private async callCommand(
    moduleId: number,
    cmd: number,
    data: Buffer = Buffer.alloc(0),
    timeoutMs = 15000
  ): Promise<Map<number, Buffer | number | bigint>> {
    const pending = this.waitForPacket(cmd, timeoutMs);
    this.sendRaw(moduleId, cmd, data);
    const pkt = await pending;
    const fields = decodeWireFields(pkt.data);
    return fieldMap(fields);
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
        6000
      );
    } catch {
      // Optional on older firmware
    }
    await this.queryMotorPositions().catch(() => undefined);
  }

  public async queryMotorPositions(): Promise<{ rotationDeg: number | null; pitchDeg: number | null }> {
    try {
      const rot = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_GET_POSITION,
        encodeReqMotorGetPosition(1),
        6000
      );
      if (toInt(rot.get(2), 0) === 0 && rot.has(3)) {
        this.state.rotationDeg = toNumber(rot.get(3), 0);
      }
    } catch {
      // ignore timeout
    }
    try {
      const pitch = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_GET_POSITION,
        encodeReqMotorGetPosition(2),
        6000
      );
      if (toInt(pitch.get(2), 0) === 0 && pitch.has(3)) {
        this.state.pitchDeg = toNumber(pitch.get(3), 0);
      }
    } catch {
      // ignore timeout
    }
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

    if (pkt.type !== MESSAGE_TYPE.REQUEST) {
      for (const waiter of [...this.waiters]) {
        if (waiter.cmd === pkt.cmd) {
          waiter.resolve(pkt);
        }
      }
    }

    this.applyNotificationOrReply(pkt);
  }

  private applyNotificationOrReply(pkt: DecodedWsPacket): void {
    let map: Map<number, Buffer | number | bigint>;
    try {
      map = fieldMap(decodeWireFields(pkt.data));
    } catch {
      return;
    }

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
        if (map.has(1)) this.state.sdAvailableMb = toInt(map.get(1), 0);
        if (map.has(2)) this.state.sdTotalMb = toInt(map.get(2), 0);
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
      case DWARF_CMD.NOTIFY_BODY_STATUS: {
        const v = toInt(map.get(1), 0);
        this.state.bodyMode = v === 1 ? 'eq' : v === 2 ? 'azi' : 'unknown';
        this.emitStatus();
        break;
      }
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
        if (st !== prev) {
          if (st === 1) this.pushLog('info', `${this.state.activeTargetName || '대상'} GoTo 이동 중...`);
          else if (st === 4) this.pushLog('info', 'GoTo 정밀 보정(플레이트 솔빙) 중...');
          else if (st === 0 || st === 3) this.pushLog('info', 'GoTo 이동 종료');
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
          this.state.gotoState = 0;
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
      case DWARF_CMD.NOTIFY_STATE_CAPTURE_RAW_LIVE_STACKING: {
        const st = toInt(map.get(1), 0);
        const prev = this.state.captureState;
        this.state.captureState = st;
        if (st !== prev) {
          this.pushLog(
            st === 1 ? 'ok' : 'info',
            st === 1 ? '라이브 스태킹 촬영 시작됨' : '라이브 스태킹 촬영 종료됨'
          );
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_PROGRESS_CAPTURE_RAW_LIVE_STACKING: {
        this.state.totalFrameCount = toInt(map.get(1), this.state.totalFrameCount);
        this.state.currentFrameCount = toInt(map.get(3), this.state.currentFrameCount);
        this.state.stackedCount = toInt(map.get(4), this.state.stackedCount);
        const tName = toStr(map.get(7));
        if (tName) this.state.activeTargetName = tName;
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_CAPTURE_RAW_DARK: {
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
        if (map.has(1)) this.state.focusPosition = toInt(map.get(1), 0);
        this.emitStatus();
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
      case DWARF_CMD.STEP_MOTOR_GET_POSITION: {
        const id = toInt(map.get(1), 0);
        const code = toInt(map.get(2), 0);
        if (code === 0 && map.has(3)) {
          const pos = toNumber(map.get(3), 0);
          if (id === 1) this.state.rotationDeg = pos;
          if (id === 2) this.state.pitchDeg = pos;
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.DEVICE_CONFIG_GET_STATE_INFO: {
        if (map.has(1)) this.state.shootingMode = toInt(map.get(1), 0);
        const devBuf = toBuf(map.get(6));
        if (devBuf) {
          try {
            const devMap = fieldMap(decodeWireFields(devBuf));
            const storageBuf = toBuf(devMap.get(4));
            if (storageBuf) {
              const sMap = fieldMap(decodeWireFields(storageBuf));
              this.state.sdAvailableMb = toInt(sMap.get(1), 0);
              this.state.sdTotalMb = toInt(sMap.get(2), 0);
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
    const tz = timezone?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const utcOffsetHours = -new Date().getTimezoneOffset() / 60;
    const timestampSec = Math.floor(Date.now() / 1000);

    this.ensureConnected();
    this.pushLog('info', `시간·위치(${lat.toFixed(2)}°, ${lon.toFixed(2)}°) 및 천문 모드 초기화 중...`);

    const rTime = await this.callCommand(
      MODULE_ID.SYSTEM,
      DWARF_CMD.SYSTEM_SET_TIME,
      encodeReqSetTime(timestampSec, utcOffsetHours)
    );
    this.assertReplyOk('시간 동기화', rTime);

    const rTz = await this.callCommand(
      MODULE_ID.SYSTEM,
      DWARF_CMD.SYSTEM_SET_TIME_ZONE,
      encodeReqSetTimezone(tz)
    );
    this.assertReplyOk('시간대 설정', rTz);

    const rLoc = await this.callCommand(
      MODULE_ID.SYSTEM,
      DWARF_CMD.SYSTEM_SET_LOCATION,
      encodeReqSetLocation(lat, lon)
    );
    this.assertReplyOk('GPS 좌표 설정', rLoc);

    await this.callCommand(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_GO_LIVE, Buffer.alloc(0), 8000).catch(
      () => undefined
    );

    const rMode = await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_MODE,
      encodeReqSwitchShootingMode(2)
    );
    this.assertReplyOk('천문 촬영 모드 전환', rMode, 1, [-16602]);

    const rEnter = await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
      encodeReqEnterCamera(1)
    );
    this.assertReplyOk('망원 카메라 진입', rEnter, 1, [-16602]);

    const rTech = await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_TECH,
      encodeReqSwitchShootingTech(2)
    );
    this.assertReplyOk('딥스카이 촬영 기법 선택', rTech, 1, [-16602]);

    this.state.preparedAt = Date.now();
    this.state.shootingMode = 2;
    this.pushLog('ok', '관측지·시간 동기화 및 천문 모드 준비 완료');
    return this.getSnapshot();
  }

  public async startCalibration(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.state.calibrationState = 1;
    this.pushLog('info', '천문 캘리브레이션(별 정렬) 요청 전송');
    this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_START_CALIBRATION, Buffer.alloc(0));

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
      this.state.calibrationState = 0;
      this.pushLog('ok', '캘리브레이션 완료');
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
    this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_STOP_CALIBRATION, Buffer.alloc(0));
    this.state.calibrationState = 0;
    this.pushLog('info', '캘리브레이션 중단 요청');
    return this.getSnapshot();
  }

  public async autofocus(fast: boolean): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.state.autofocusState = 1;
    this.pushLog('info', fast ? '빠른 무한대 자동 초점(Fast AF) 시작' : '정밀 천문 자동 초점(Slow AF) 시작');
    this.sendRaw(
      MODULE_ID.FOCUS,
      DWARF_CMD.FOCUS_START_ASTRO_AUTO_FOCUS,
      encodeReqAstroAutoFocus(fast ? 1 : 0)
    );

    try {
      const pkt = await this.waitForPacket(DWARF_CMD.FOCUS_START_ASTRO_AUTO_FOCUS, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      this.state.autofocusState = 0;
      if (code !== 0) {
        const msg = `자동 초점 실패: ${translateDwarfError(code)}`;
        this.pushLog('error', msg);
        throw new DwarfCommandError(msg, code, 502);
      }
      this.pushLog('ok', '자동 초점 완료');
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
    this.sendRaw(MODULE_ID.FOCUS, DWARF_CMD.FOCUS_STOP_ASTRO_AUTO_FOCUS, Buffer.alloc(0));
    this.state.autofocusState = 0;
    this.pushLog('info', '자동 초점 중단 요청');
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

    const solarIndex = params.solarSystemId ? SOLAR_SYSTEM_TARGET[params.solarSystemId] : undefined;
    if (solarIndex !== undefined) {
      const lat = params.lat ?? 37.5665;
      const lon = params.lon ?? 126.978;
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
        throw new DwarfValidationError('관측지 위도/경도 값이 올바르지 않습니다.');
      }
      this.state.activeTargetName = cleanName;
      this.state.gotoState = 1;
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
          this.state.gotoState = 0;
          const msg = `태양계 GoTo 실패: ${translateDwarfError(code)}`;
          this.pushLog('error', msg);
          throw new DwarfCommandError(msg, code, 502);
        }
      } catch (err) {
        if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
      }
      return this.getSnapshot();
    }

    const { raHours, decDeg } = params;
    if (!Number.isFinite(raHours) || raHours < 0 || raHours >= 24.0001) {
      throw new DwarfValidationError('적경(RA)은 0~24시간 범위여야 합니다.');
    }
    if (!Number.isFinite(decDeg) || decDeg < -90 || decDeg > 90) {
      throw new DwarfValidationError('적위(Dec)는 -90° ~ +90° 범위여야 합니다.');
    }

    this.state.activeTargetName = cleanName;
    this.state.gotoState = 1;
    this.pushLog(
      'info',
      `GoTo 시작: ${cleanName} (RA ${raHours.toFixed(4)}h, Dec ${decDeg >= 0 ? '+' : ''}${decDeg.toFixed(3)}°)`
    );
    this.sendRaw(
      MODULE_ID.ASTRO,
      DWARF_CMD.ASTRO_START_GOTO_DSO,
      encodeReqGotoDso(raHours, decDeg, cleanName, Boolean(params.gotoOnly))
    );

    try {
      const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_GOTO_DSO, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      if (code !== 0) {
        this.state.gotoState = 0;
        const msg = `GoTo 거절: ${translateDwarfError(code)}`;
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
    this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_STOP_GOTO, Buffer.alloc(0));
    this.state.gotoState = 0;
    this.pushLog('info', 'GoTo 정지 요청 전송');
    return this.getSnapshot();
  }

  public async setCaptureParams(params: {
    exposure: string;
    gain: number;
    filterKey: string;
    stackCount?: number;
  }): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    const expOption = this.model.exposures.find((e) => e.name === String(params.exposure).trim());
    if (!expOption) {
      throw new DwarfValidationError(
        `${this.model.name}에서 지원하지 않는 노출 시간(${params.exposure})입니다.`
      );
    }
    const gainOption = this.model.gains.find((g) => g.value === Number(params.gain));
    if (!gainOption) {
      throw new DwarfValidationError(
        `${this.model.name}에서 지원하지 않는 게인(${params.gain})입니다.`
      );
    }
    const filterOption = this.model.filters.find((f) => f.key === params.filterKey);
    if (!filterOption) {
      throw new DwarfValidationError(
        `${this.model.name}에서 지원하지 않는 필터(${params.filterKey})입니다.`
      );
    }

    const rExp = await this.callCommand(
      MODULE_ID.CAMERA_PARAMS,
      DWARF_CMD.PARAM_SET_EXPOSURE,
      encodeReqSetExposureOrGain(PARAM_ID.ASTRO_EXPOSURE, expOption.index, 1)
    );
    this.assertReplyOk('노출 설정', rExp);

    const rGain = await this.callCommand(
      MODULE_ID.CAMERA_PARAMS,
      DWARF_CMD.PARAM_SET_GAIN,
      encodeReqSetExposureOrGain(PARAM_ID.ASTRO_GAIN, gainOption.value, 1)
    );
    this.assertReplyOk('게인 설정', rGain);

    const rFilter = await this.callCommand(
      MODULE_ID.CAMERA_PARAMS,
      DWARF_CMD.PARAM_SET_GENERAL_INT_PARAM,
      encodeReqSetGeneralIntParam(PARAM_ID.ASTRO_IR_FILTER_TELE, filterOption.index)
    );
    this.assertReplyOk('필터 설정', rFilter);

    let stackCount = this.state.lastCaptureParams?.stackCount ?? 100;
    if (params.stackCount !== undefined) {
      const sc = Math.trunc(Number(params.stackCount));
      if (!Number.isInteger(sc) || sc < 1 || sc > 999) {
        throw new DwarfValidationError('스태킹 매수는 1~999 사이여야 합니다.');
      }
      const rCount = await this.callCommand(
        MODULE_ID.CAMERA_PARAMS,
        DWARF_CMD.PARAM_SET_GENERAL_INT_PARAM,
        encodeReqSetGeneralIntParam(PARAM_ID.ASTRO_STACK_COUNT_TELE, sc)
      );
      this.assertReplyOk('목표 매수 설정', rCount);
      stackCount = sc;
    }

    this.state.lastCaptureParams = {
      exposureName: expOption.name,
      gain: gainOption.value,
      filterKey: filterOption.key,
      stackCount,
    };
    this.pushLog(
      'ok',
      `촬영 파라미터 적용: 노출 ${expOption.name}s · 게인 ${gainOption.value} · ${filterOption.label} · ${stackCount}장`
    );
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
    this.pushLog('info', `라이브 스태킹 촬영 시작 요청 (${filterOption.label})`);
    this.sendRaw(
      MODULE_ID.ASTRO,
      DWARF_CMD.ASTRO_START_CAPTURE_RAW_LIVE_STACKING,
      encodeReqCaptureRawLiveStacking(filterOption.index, true)
    );

    try {
      const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_CAPTURE_RAW_LIVE_STACKING, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      if (code !== 0) {
        this.state.captureState = 0;
        const msg = `촬영 시작 거절: ${translateDwarfError(code)}`;
        this.pushLog('error', msg);
        throw new DwarfCommandError(msg, code, 502);
      }
    } catch (err) {
      if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
    }

    return this.getSnapshot();
  }

  public async stopCapture(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.sendRaw(
      MODULE_ID.ASTRO,
      DWARF_CMD.ASTRO_STOP_CAPTURE_RAW_LIVE_STACKING,
      Buffer.alloc(0)
    );
    this.state.captureState = 0;
    this.pushLog('info', '라이브 스태킹 촬영 중지 요청 전송');
    return this.getSnapshot();
  }

  public async fetchDarkFrames(wide = false): Promise<DwarfDarkFrameItem[]> {
    this.ensureConnected();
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
    const expOption = this.model.exposures.find((e) => e.name === String(params.exposure).trim());
    if (!expOption) {
      throw new DwarfValidationError(`지원하지 않는 다크프레임 노출(${params.exposure})입니다.`);
    }
    const gainOption = this.model.gains.find((g) => g.value === Number(params.gain));
    if (!gainOption) {
      throw new DwarfValidationError(`지원하지 않는 다크프레임 게인(${params.gain})입니다.`);
    }
    const frames = Math.trunc(Number(params.frames));
    if (!Number.isInteger(frames) || frames < 1 || frames > 50) {
      throw new DwarfValidationError('다크프레임 매수는 1~50장 사이여야 합니다.');
    }

    const cmd = params.wide
      ? DWARF_CMD.ASTRO_START_CAPTURE_WIDE_RAW_DARK_WITH_PARAM
      : DWARF_CMD.ASTRO_START_CAPTURE_RAW_DARK_WITH_PARAM;
    this.state.darkCaptureState = 1;
    this.state.darkProgressPct = 0;
    this.sendRaw(
      MODULE_ID.ASTRO,
      cmd,
      encodeReqCaptureDarkFrameWithParam(expOption.index, gainOption.index, 0, frames)
    );
    this.pushLog(
      'info',
      `${params.wide ? '광각' : '망원'} 다크프레임 촬영 시작 (${expOption.name}s · 게인 ${gainOption.value} · ${frames}장)`
    );
    return this.getSnapshot();
  }

  public async motorReset(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.pushLog('info', '모터 원점 리셋(회전축/고도축) 시작...');
    const rot = await this.callCommand(
      MODULE_ID.MOTOR,
      DWARF_CMD.STEP_MOTOR_RESET,
      encodeReqMotorReset(1, false),
      90000
    );
    const rotCode = toInt(rot.get(2), 0);
    if (rotCode === -14511) {
      this.state.rotationLocked = true;
      this.pushLog('warn', '적도의(EQ) 모드에서는 회전축 리셋이 잠겨 있어 건너뜁니다.');
    } else {
      this.state.rotationLocked = false;
      this.assertReplyOk('회전축 리셋', rot, 2);
    }

    const pitch = await this.callCommand(
      MODULE_ID.MOTOR,
      DWARF_CMD.STEP_MOTOR_RESET,
      encodeReqMotorReset(2, true),
      90000
    );
    this.assertReplyOk('고도축(Pitch) 리셋', pitch, 2);
    await this.queryMotorPositions();
    this.pushLog('ok', '모터 원점 리셋 완료');
    return this.getSnapshot();
  }

  public async motorMoveTo(motorId: 1 | 2, positionDeg: number): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!Number.isFinite(positionDeg) || positionDeg < -360 || positionDeg > 360) {
      throw new DwarfValidationError('이동 목표 각도는 -360° ~ +360° 범위여야 합니다.');
    }
    const res = await this.callCommand(
      MODULE_ID.MOTOR,
      DWARF_CMD.STEP_MOTOR_RUN_TO,
      encodeReqMotorRunTo(motorId, positionDeg, 30.0, 500, 0),
      45000
    );
    this.assertReplyOk(motorId === 1 ? '방위/회전축 이동' : '고도축 이동', res, 2);
    await this.queryMotorPositions();
    return this.getSnapshot();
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
    const res = await this.callCommand(
      MODULE_ID.MOTOR,
      DWARF_CMD.STEP_MOTOR_RUN_TO,
      encodeReqMotorRunTo(2, this.model.pitchClosed, 30.0, 500, 2),
      45000
    );
    this.assertReplyOk('경통 닫기', res, 2);
    await this.queryMotorPositions();
    this.pushLog('ok', '경통 닫기 완료');
    return this.getSnapshot();
  }

  public async motorJoystick(
    angleDeg: number,
    length: number,
    durationMs = 450
  ): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    if (!Number.isFinite(angleDeg) || angleDeg < 0 || angleDeg > 360) {
      throw new DwarfValidationError('조이스틱 각도는 0~360° 범위여야 합니다.');
    }
    if (!Number.isFinite(length) || length <= 0 || length > 1) {
      throw new DwarfValidationError('조이스틱 강도는 0 초과 ~ 1.0 이하 범위여야 합니다.');
    }
    const clampedMs = Math.max(100, Math.min(3000, Math.trunc(durationMs)));
    this.stopJoystickTimer();

    const payload = encodeReqMotorServiceJoystick(angleDeg, length);
    this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK, payload);

    await new Promise<void>((resolve) => {
      const started = Date.now();
      this.joystickTimer = setInterval(() => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
          this.stopJoystickTimer();
          resolve();
          return;
        }
        if (Date.now() - started >= clampedMs) {
          this.stopJoystickTimer();
          try {
            this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP, Buffer.alloc(0));
          } catch {
            // ignore
          }
          resolve();
          return;
        }
        try {
          this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK, payload);
        } catch {
          this.stopJoystickTimer();
          resolve();
        }
      }, 60);
    });

    await this.queryMotorPositions().catch(() => undefined);
    return this.getSnapshot();
  }

  public async motorStopAll(): Promise<DwarfTelemetrySnapshot> {
    this.ensureConnected();
    this.stopJoystickTimer();
    this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP, Buffer.alloc(0));
    this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_STOP, encodeReqMotorStop(1));
    this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_STOP, encodeReqMotorStop(2));
    this.pushLog('info', '모터 정지 명령 전송');
    await this.queryMotorPositions().catch(() => undefined);
    return this.getSnapshot();
  }

  private stopJoystickTimer(): void {
    if (this.joystickTimer) {
      clearInterval(this.joystickTimer);
      this.joystickTimer = null;
    }
  }
}

export const dwarfScopeManager = new DwarfScopeManager();
