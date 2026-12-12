/**
 * /api/equipment/* — generic mount / camera / finder / focuser / filter-wheel control
 * over ASCOM Alpaca, classic ASCOM (Windows) and INDI.
 */
import type { Express, Request, Response } from 'express';
import express from 'express';
import os from 'node:os';
import { discoverAlpacaServers, listAlpacaDevices } from './alpaca.js';
import { chooseAscomDriver, listAscomDrivers, stopAscomBridges } from './ascomCom.js';
import { discoverIndiDevices } from './indi.js';
import { EquipmentManager } from './manager.js';
import { serverLog } from '../activityLogger.js';
import { DeviceKind, DeviceRef, EQUIPMENT_ROLES, EquipmentError, EquipmentRole, SiteInfo } from './types.js';

const KINDS: DeviceKind[] = ['telescope', 'camera', 'focuser', 'filterwheel'];

function sendError(res: Response, err: unknown) {
  const e = err as EquipmentError;
  const status = typeof e?.status === 'number' ? e.status : 500;
  res.status(status).json({ ok: false, error: e?.message || String(err), code: e?.code || 'error' });
}

function parseRole(v: unknown): EquipmentRole {
  if (typeof v === 'string' && (EQUIPMENT_ROLES as string[]).includes(v)) return v as EquipmentRole;
  throw new EquipmentError('알 수 없는 장비 역할입니다.');
}

function finiteOrNull(v: unknown): number | null {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

function requireNum(v: unknown, what: string): number {
  const n = finiteOrNull(v);
  if (n === null) throw new EquipmentError(`${what} 값이 필요합니다.`);
  return n;
}

function parseSite(v: any): SiteInfo | undefined {
  const lat = finiteOrNull(v?.latDeg);
  const lon = finiteOrNull(v?.lonDeg);
  if (lat === null || lon === null) return undefined;
  return { latDeg: lat, lonDeg: lon, elevationM: finiteOrNull(v?.elevationM) ?? undefined };
}

function parseRef(v: any): DeviceRef {
  if (!v || typeof v !== 'object') throw new EquipmentError('장치 정보가 필요합니다.');
  const protocol = v.protocol;
  const kind = v.kind;
  if (!['alpaca', 'ascom', 'indi'].includes(protocol) || !KINDS.includes(kind)) {
    throw new EquipmentError('장치 정보가 올바르지 않습니다.');
  }
  return {
    id: String(v.id ?? ''),
    protocol,
    kind,
    name: String(v.name ?? ''),
    host: typeof v.host === 'string' ? v.host.trim() : undefined,
    port: finiteOrNull(v.port) ?? undefined,
    deviceNumber: finiteOrNull(v.deviceNumber) ?? undefined,
    progId: typeof v.progId === 'string' ? v.progId : undefined,
    indiDevice: typeof v.indiDevice === 'string' ? v.indiDevice : undefined,
    serverName: typeof v.serverName === 'string' ? v.serverName : undefined,
  };
}

/** Only allow plain hostnames / IPs for Alpaca/INDI targets. */
function parseHost(v: unknown, fallback: string): string {
  const h = typeof v === 'string' && v.trim() ? v.trim() : fallback;
  if (!/^[A-Za-z0-9.\-:]+$/.test(h)) throw new EquipmentError('주소 형식이 올바르지 않습니다.');
  return h;
}

export function registerEquipmentRoutes(app: Express, opts: { getSaveDir: () => string }) {
  const manager = new EquipmentManager(opts.getSaveDir);
  // Safety: a held direction key is refreshed by the client every few seconds; if the
  // refresh stops (window closed, network hiccup, app crash) the mount is stopped.
  let moveWatchdog: NodeJS.Timeout | null = null;
  const clearMoveWatchdog = () => {
    if (moveWatchdog) clearTimeout(moveWatchdog);
    moveWatchdog = null;
  };
  const json = express.json({ limit: '64kb' });
  const wrap =
    (fn: (req: Request, res: Response) => Promise<unknown>, optsWrap?: { silentOk?: boolean }) =>
    async (req: Request, res: Response) => {
      const startedAt = Date.now();
      const isStatePoll = optsWrap?.silentOk === true;
      if (!isStatePoll) {
        serverLog.info('equipment', 'equipment.api.request', `${req.method} ${req.path}`, {
          method: req.method,
          path: req.path,
          body: req.body && typeof req.body === 'object' ? req.body : undefined,
        });
      }
      try {
        const out = await fn(req, res);
        if (!isStatePoll) {
          serverLog.debug('equipment', 'equipment.api.ok', `${req.method} ${req.path} 완료 (${Date.now() - startedAt}ms)`, {
            method: req.method,
            path: req.path,
            elapsedMs: Date.now() - startedAt,
          });
        }
        if (!res.headersSent) res.json({ ok: true, ...(out && typeof out === 'object' ? out : {}) });
      } catch (err) {
        const e = err as EquipmentError;
        serverLog.error('equipment', 'equipment.api.error', `${req.method} ${req.path} 실패: ${e?.message || String(err)}`, {
          method: req.method,
          path: req.path,
          status: typeof e?.status === 'number' ? e.status : 500,
          code: e?.code || 'error',
          elapsedMs: Date.now() - startedAt,
        });
        sendError(res, err);
      }
    };

  app.get('/api/equipment/state', wrap(async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return manager.snapshot();
  }, { silentOk: true }));

  app.post('/api/equipment/discover', json, wrap(async (req) => {
    const body = req.body ?? {};
    const protocol = body.protocol;
    if (protocol === 'alpaca') {
      const servers: Array<{ host: string; port: number }> = [];
      if (typeof body.host === 'string' && body.host.trim()) {
        servers.push({ host: parseHost(body.host, 'localhost'), port: finiteOrNull(body.port) ?? 11111 });
      } else {
        servers.push(...(await discoverAlpacaServers()));
      }
      const devices: DeviceRef[] = [];
      const errors: string[] = [];
      // A server on this PC answers both on 127.0.0.1 and on its LAN address(es): treat as one.
      const local = new Set<string>(['127.0.0.1', 'localhost', '::1']);
      for (const list of Object.values(os.networkInterfaces())) for (const ni of list ?? []) local.add(ni.address);
      const uniq = new Map<string, { host: string; port: number }>();
      for (const s of servers) {
        const key = `${local.has(s.host) ? 'local' : s.host}:${s.port}`;
        const prev = uniq.get(key);
        if (!prev || s.host === '127.0.0.1') uniq.set(key, s);
      }
      for (const s of uniq.values()) {
        try {
          devices.push(...(await listAlpacaDevices(s.host, s.port)));
        } catch (err) {
          errors.push(`${s.host}:${s.port} — ${(err as Error).message}`);
        }
      }
      serverLog.info('alpaca', 'alpaca.discover.done', `Alpaca 탐색 완료: 서버 ${servers.length}개, 장치 ${devices.length}개`, {
        servers,
        deviceCount: devices.length,
        devices: devices.map((d) => ({ kind: d.kind, name: d.name, host: d.host, port: d.port })),
        errors,
      });
      return { devices, servers, errors };
    }
    if (protocol === 'indi') {
      const host = parseHost(body.host, 'localhost');
      const port = finiteOrNull(body.port) ?? 7624;
      const devices = await discoverIndiDevices(host, port);
      serverLog.info('indi', 'indi.discover.done', `INDI 탐색 완료 (${host}:${port}): 장치 ${devices.length}개`, {
        host,
        port,
        deviceCount: devices.length,
        devices: devices.map((d) => ({ kind: d.kind, name: d.name })),
      });
      return { devices };
    }
    if (protocol === 'ascom') {
      const kinds: DeviceKind[] = KINDS.includes(body.kind) ? [body.kind] : KINDS;
      const devices: DeviceRef[] = [];
      for (const k of kinds) devices.push(...(await listAscomDrivers(k)));
      serverLog.info('ascom', 'ascom.discover.done', `ASCOM 탐색 완료: 총 ${devices.length}개 드라이버`, {
        kinds,
        deviceCount: devices.length,
        devices: devices.map((d) => ({ kind: d.kind, progId: d.progId, name: d.name })),
      });
      return { devices };
    }
    throw new EquipmentError('지원하지 않는 연결 방식입니다.');
  }));

  app.post('/api/equipment/ascom/choose', json, wrap(async (req) => {
    const kind = req.body?.kind;
    if (!KINDS.includes(kind)) throw new EquipmentError('장치 종류가 필요합니다.');
    return { device: await chooseAscomDriver(kind, typeof req.body?.progId === 'string' ? req.body.progId : undefined) };
  }));

  app.post('/api/equipment/connect', json, wrap(async (req) => {
    const role = parseRole(req.body?.role);
    await manager.connect(role, parseRef(req.body?.device), parseSite(req.body?.site));
    return manager.snapshot();
  }));

  app.post('/api/equipment/disconnect', json, wrap(async (req) => {
    if (req.body?.role === 'all' || req.body?.role === 'mount') clearMoveWatchdog();
    if (req.body?.role === 'all') await manager.disconnectAll();
    else await manager.disconnect(parseRole(req.body?.role));
    return manager.snapshot();
  }));

  app.post('/api/equipment/mount/:action', json, wrap(async (req) => {
    const m = manager.mount();
    const b = req.body ?? {};
    switch (req.params.action) {
      case 'goto':
        await m.slewJ2000(requireNum(b.raHours, 'RA'), requireNum(b.decDeg, 'Dec'));
        break;
      case 'sync':
        await m.syncJ2000(requireNum(b.raHours, 'RA'), requireNum(b.decDeg, 'Dec'));
        break;
      case 'abort':
        clearMoveWatchdog();
        await m.abort();
        break;
      case 'tracking':
        await m.setTracking(!!b.on);
        break;
      case 'park':
        await m.park();
        break;
      case 'unpark':
        await m.unpark();
        break;
      case 'move': {
        const dir = ['N', 'S', 'E', 'W'].includes(b.dir) ? b.dir : null;
        clearMoveWatchdog();
        await m.move(dir, finiteOrNull(b.speed) ?? 0.5);
        if (dir) {
          moveWatchdog = setTimeout(() => {
            moveWatchdog = null;
            void m.move(null, 0).catch(() => undefined);
          }, 8000);
        }
        break;
      }
      default:
        throw new EquipmentError('알 수 없는 마운트 명령입니다.');
    }
    manager.touch('mount');
  }));

  app.post('/api/equipment/camera/:role/:action', json, wrap(async (req) => {
    const role = parseRole(req.params.role);
    if (role !== 'camera' && role !== 'finder') throw new EquipmentError('카메라 역할이 아닙니다.');
    const b = req.body ?? {};
    switch (req.params.action) {
      case 'expose':
        await manager.startExposure(role, {
          durationSec: requireNum(b.durationSec, '노출 시간'),
          light: b.light !== false,
          gain: finiteOrNull(b.gain),
          bin: finiteOrNull(b.bin),
          save: b.save !== false,
          loop: !!b.loop,
          target: typeof b.target === 'string' ? b.target.slice(0, 80) : null,
          raDeg: finiteOrNull(b.raDeg),
          decDeg: finiteOrNull(b.decDeg),
        });
        break;
      case 'abort':
        await manager.abortExposure(role);
        break;
      case 'cooler':
        await manager.camera(role).setCooler(!!b.on, finiteOrNull(b.targetC));
        break;
      default:
        throw new EquipmentError('알 수 없는 카메라 명령입니다.');
    }
    manager.touch(role);
  }));

  app.get('/api/equipment/camera/:role/preview.png', (req: Request, res: Response) => {
    try {
      const png = manager.previewPng(parseRole(req.params.role));
      if (!png) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-store');
      res.end(png);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/equipment/focuser/:action', json, wrap(async (req) => {
    const f = manager.focuser();
    const b = req.body ?? {};
    switch (req.params.action) {
      case 'move':
        await f.moveTo(requireNum(b.position, '위치'));
        break;
      case 'step':
        await f.moveBy(requireNum(b.steps, '스텝'));
        break;
      case 'halt':
        await f.halt();
        break;
      default:
        throw new EquipmentError('알 수 없는 포커서 명령입니다.');
    }
    manager.touch('focuser');
  }));

  app.post('/api/equipment/filterwheel/set', json, wrap(async (req) => {
    await manager.filterWheel().setPosition(requireNum(req.body?.index, '필터 번호'));
    manager.touch('filterwheel');
  }));

  return {
    /** Stops motion, disconnects every device (bounded time), then ends the ASCOM processes. */
    shutdown: async () => {
      clearMoveWatchdog();
      await Promise.race([manager.disconnectAll().catch(() => undefined), new Promise((r) => setTimeout(r, 2500))]);
      stopAscomBridges();
    },
    /** Synchronous last resort for process exit: kill the PowerShell bridges. */
    killBridges: () => stopAscomBridges(),
  };
}
