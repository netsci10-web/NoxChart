/**
 * Client-side unified activity logger for NoxChart.
 * Captures star chart movements, equipment control actions, layer/time/selection changes,
 * network requests, console warnings/errors, and merges them with server-side logs
 * (/api/logs) for live inspection and external export (JSON / TXT / CSV).
 */
import type { ChartViewState } from '../types/astronomy';

export type LogSource = 'client' | 'server';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LogCategory =
  | 'equipment'
  | 'ascom'
  | 'alpaca'
  | 'indi'
  | 'dwarf'
  | 'chart'
  | 'layer'
  | 'time'
  | 'selection'
  | 'network'
  | 'system';

export interface ActivityLogEntry {
  uid: string;
  id: number;
  ts: number;
  iso: string;
  source: LogSource;
  level: LogLevel;
  category: LogCategory;
  event: string;
  message: string;
  data?: Record<string, unknown>;
}

export interface ServerLogMeta {
  platform: string;
  arch: string;
  release: string;
  nodeVersion: string;
  pid: number;
  uptimeSec: number;
  startedAtIso: string;
  isElectron: boolean;
  electronVersion: string | null;
  envNodeEnv: string;
}

const MAX_CLIENT_ENTRIES = 4000;
const MAX_SERVER_ENTRIES = 3000;
const SENSITIVE_KEY_RE = /pass(word)?|secret|token|authorization|apikey|api_key|cookie|credential/i;

function sanitize(val: unknown, depth = 0): unknown {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') {
    return val.length > 1200 ? `${val.slice(0, 1200)}…(${val.length} chars)` : val;
  }
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (val instanceof Error) {
    return {
      name: val.name,
      message: val.message,
      stack: val.stack ? val.stack.split('\n').slice(0, 8).join('\n') : undefined,
    };
  }
  if (depth >= 4) return '[MaxDepth]';
  if (Array.isArray(val)) {
    const out = val.slice(0, 30).map((item) => sanitize(item, depth + 1));
    if (val.length > 30) out.push(`…+${val.length - 30} more`);
    return out;
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>).slice(0, 35)) {
      out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : sanitize(v, depth + 1);
    }
    return out;
  }
  return String(val);
}

function roundNum(n: number, digits = 3): number {
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

function formatRaHoursShort(raHours: number): string {
  const hNorm = ((raHours % 24) + 24) % 24;
  const h = Math.floor(hNorm);
  const m = Math.floor((hNorm - h) * 60);
  return `${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}m`;
}

function formatDecShort(decDeg: number): string {
  const sign = decDeg >= 0 ? '+' : '-';
  const abs = Math.abs(decDeg);
  return `${sign}${abs.toFixed(1)}°`;
}

type Listener = () => void;

class ClientActivityLogger {
  private clientEntries: ActivityLogEntry[] = [];
  private serverEntries: ActivityLogEntry[] = [];
  private serverEntryMap = new Map<number, ActivityLogEntry>();
  private lastServerId = 0;
  private serverMeta: ServerLogMeta | null = null;
  private lastServerSyncAt: number | null = null;
  private lastServerSyncError: string | null = null;
  private seq = 1;
  private version = 0;
  private listeners = new Set<Listener>();
  private hooksInstalled = false;
  private mergedCache: { version: number; entries: ActivityLogEntry[] } = {
    version: -1,
    entries: [],
  };

  // Debounced star-chart pan/zoom gesture tracker
  private pendingChartMove: {
    startTs: number;
    from: { ra: number; dec: number; fsz: number };
    to: { ra: number; dec: number; fsz: number };
    updates: number;
    timer: number | null;
  } | null = null;

  private notify() {
    this.version++;
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // ignore listener errors
      }
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getVersion(): number {
    return this.version;
  }

  log(
    level: LogLevel,
    category: LogCategory,
    event: string,
    message: string,
    data?: Record<string, unknown>
  ): ActivityLogEntry {
    const ts = Date.now();
    const id = this.seq++;
    const entry: ActivityLogEntry = {
      uid: `c:${id}`,
      id,
      ts,
      iso: new Date(ts).toISOString(),
      source: 'client',
      level,
      category,
      event,
      message: message.length > 2000 ? `${message.slice(0, 2000)}…` : message,
      ...(data && Object.keys(data).length > 0
        ? { data: sanitize(data) as Record<string, unknown> }
        : {}),
    };
    this.clientEntries.push(entry);
    if (this.clientEntries.length > MAX_CLIENT_ENTRIES) {
      this.clientEntries.splice(0, this.clientEntries.length - MAX_CLIENT_ENTRIES);
    }
    this.notify();
    return entry;
  }

  debug(category: LogCategory, event: string, message: string, data?: Record<string, unknown>) {
    return this.log('debug', category, event, message, data);
  }

  info(category: LogCategory, event: string, message: string, data?: Record<string, unknown>) {
    return this.log('info', category, event, message, data);
  }

  warn(category: LogCategory, event: string, message: string, data?: Record<string, unknown>) {
    return this.log('warn', category, event, message, data);
  }

  error(category: LogCategory, event: string, message: string, data?: Record<string, unknown>) {
    return this.log('error', category, event, message, data);
  }

  /**
   * Smart logger for star-chart view transitions:
   * - Logs discrete mode changes immediately (projection, coordSystem, flipH, flipV).
   * - Coalesces rapid drag/wheel pan & zoom frames into clean movement entries.
   */
  logChartViewChange(prev: ChartViewState, next: ChartViewState, reason?: string): void {
    if (prev.projection !== next.projection) {
      this.info(
        'chart',
        'chart.projection',
        `투영법 변경: ${prev.projection} → ${next.projection}`,
        { from: prev.projection, to: next.projection, ra: roundNum(next.ra, 4), dec: roundNum(next.dec, 3), fsz: roundNum(next.fsz, 2) }
      );
    }
    if (prev.coordSystem !== next.coordSystem) {
      this.info(
        'chart',
        'chart.coordSystem',
        `좌표계 변경: ${prev.coordSystem} → ${next.coordSystem}`,
        { from: prev.coordSystem, to: next.coordSystem }
      );
    }
    if (prev.flipH !== next.flipH || prev.flipV !== next.flipV) {
      this.info(
        'chart',
        'chart.flip',
        `화면 반전 변경: 좌우=${next.flipH ? 'ON' : 'OFF'}, 상하=${next.flipV ? 'ON' : 'OFF'}`,
        { flipH: next.flipH, flipV: next.flipV }
      );
    }

    const dRaRaw = Math.abs(next.ra - prev.ra);
    const dRa = Math.min(dRaRaw, 24 - dRaRaw);
    const dDec = Math.abs(next.dec - prev.dec);
    const dFsz = Math.abs(next.fsz - prev.fsz);

    if (dRa < 1e-4 && dDec < 1e-3 && dFsz < 1e-3) return;

    const now = Date.now();
    if (!this.pendingChartMove) {
      this.pendingChartMove = {
        startTs: now,
        from: { ra: prev.ra, dec: prev.dec, fsz: prev.fsz },
        to: { ra: next.ra, dec: next.dec, fsz: next.fsz },
        updates: 1,
        timer: null,
      };
    } else {
      this.pendingChartMove.to = { ra: next.ra, dec: next.dec, fsz: next.fsz };
      this.pendingChartMove.updates += 1;
      if (this.pendingChartMove.timer !== null) {
        window.clearTimeout(this.pendingChartMove.timer);
      }
    }

    const flush = () => {
      const m = this.pendingChartMove;
      if (!m) return;
      this.pendingChartMove = null;
      const totRaRaw = Math.abs(m.to.ra - m.from.ra);
      const totRa = Math.min(totRaRaw, 24 - totRaRaw);
      const totDec = Math.abs(m.to.dec - m.from.dec);
      const totFsz = Math.abs(m.to.fsz - m.from.fsz);
      if (totRa < 0.002 && totDec < 0.02 && totFsz < 0.02) return;

      const movedPos = totRa >= 0.005 || totDec >= 0.05;
      const movedZoom = totFsz >= 0.05;
      const actionLabel =
        reason ||
        (movedPos && movedZoom
          ? '성도 이동 · 줌'
          : movedZoom
          ? m.to.fsz < m.from.fsz
            ? '성도 확대'
            : '성도 축소'
          : '성도 이동');

      const durationMs = Math.max(0, Date.now() - m.startTs);
      const msg = movedZoom && !movedPos
        ? `${actionLabel}: FOV ${m.from.fsz.toFixed(2)}° → ${m.to.fsz.toFixed(2)}° (${formatRaHoursShort(m.to.ra)} ${formatDecShort(m.to.dec)})`
        : `${actionLabel}: ${formatRaHoursShort(m.from.ra)} ${formatDecShort(m.from.dec)} → ${formatRaHoursShort(m.to.ra)} ${formatDecShort(m.to.dec)} (FOV ${m.to.fsz.toFixed(2)}°)`;

      this.info('chart', movedZoom && !movedPos ? 'chart.zoom' : 'chart.move', msg, {
        from: { raH: roundNum(m.from.ra, 4), decDeg: roundNum(m.from.dec, 3), fovDeg: roundNum(m.from.fsz, 3) },
        to: { raH: roundNum(m.to.ra, 4), decDeg: roundNum(m.to.dec, 3), fovDeg: roundNum(m.to.fsz, 3) },
        frames: m.updates,
        durationMs,
      });
    };

    // Flush if gesture has been running continuously for >1.5s, otherwise 350ms after settling
    if (now - this.pendingChartMove.startTs >= 1500) {
      flush();
    } else {
      this.pendingChartMove.timer = window.setTimeout(flush, 350);
    }
  }

  installGlobalHooks(): void {
    if (this.hooksInstalled || typeof window === 'undefined') return;
    this.hooksInstalled = true;

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isElectron = /Electron/i.test(ua);
    this.info('system', 'app.boot', `NoxChart 시작 (${isElectron ? 'Electron 앱' : '웹 브라우저'})`, {
      userAgent: ua,
      platform: typeof navigator !== 'undefined' ? navigator.platform : '',
      language: typeof navigator !== 'undefined' ? navigator.language : '',
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      dpr: window.devicePixelRatio || 1,
      origin: window.location.origin,
      isElectron,
    });

    window.addEventListener('error', (ev) => {
      this.error('system', 'window.error', ev.message || 'Unhandled window error', {
        filename: ev.filename,
        lineno: ev.lineno,
        colno: ev.colno,
        stack: ev.error?.stack ? String(ev.error.stack).split('\n').slice(0, 8).join('\n') : undefined,
      });
    });

    window.addEventListener('unhandledrejection', (ev) => {
      const reason = ev.reason;
      const msg = reason instanceof Error ? reason.message : String(reason ?? 'Unhandled promise rejection');
      this.error('system', 'window.unhandledrejection', msg, {
        reason: sanitize(reason),
      });
    });

    // Capture console.error & console.warn without breaking original console behavior
    const origError = console.error;
    const origWarn = console.warn;
    let insideConsoleHook = false;

    console.error = (...args: unknown[]) => {
      origError.apply(console, args);
      if (insideConsoleHook) return;
      insideConsoleHook = true;
      try {
        const text = args
          .map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : JSON.stringify(sanitize(a))))
          .join(' ');
        if (text) {
          this.error('system', 'console.error', text);
        }
      } catch {
        // ignore serialization issues
      } finally {
        insideConsoleHook = false;
      }
    };

    console.warn = (...args: unknown[]) => {
      origWarn.apply(console, args);
      if (insideConsoleHook) return;
      insideConsoleHook = true;
      try {
        const text = args
          .map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : JSON.stringify(sanitize(a))))
          .join(' ');
        // Filter out noisy WebSocket HMR warnings in preview environments
        if (text && !/vite.*websocket|HMR/i.test(text)) {
          this.warn('system', 'console.warn', text);
        }
      } catch {
        // ignore
      } finally {
        insideConsoleHook = false;
      }
    };
  }

  async syncServerLogs(forceFull = false): Promise<{ ok: boolean; error?: string }> {
    try {
      const sinceId = forceFull ? 0 : this.lastServerId;
      const res = await fetch(`/api/logs?sinceId=${sinceId}&limit=${MAX_SERVER_ENTRIES}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const msg = `서버 로그 조회 실패 (HTTP ${res.status})`;
        this.lastServerSyncError = msg;
        this.notify();
        return { ok: false, error: msg };
      }
      const payload = (await res.json()) as {
        ok?: boolean;
        entries?: Array<Omit<ActivityLogEntry, 'uid'>>;
        latestId?: number;
        meta?: ServerLogMeta;
      };
      if (forceFull) {
        this.serverEntryMap.clear();
        this.serverEntries = [];
        this.lastServerId = 0;
      }
      if (payload.meta) this.serverMeta = payload.meta;
      let added = false;
      if (Array.isArray(payload.entries)) {
        for (const raw of payload.entries) {
          if (!this.serverEntryMap.has(raw.id)) {
            const entry: ActivityLogEntry = {
              ...raw,
              source: 'server',
              uid: `s:${raw.id}`,
            };
            this.serverEntryMap.set(raw.id, entry);
            this.serverEntries.push(entry);
            added = true;
          }
          if (raw.id > this.lastServerId) this.lastServerId = raw.id;
        }
        if (this.serverEntries.length > MAX_SERVER_ENTRIES) {
          const removed = this.serverEntries.splice(0, this.serverEntries.length - MAX_SERVER_ENTRIES);
          for (const r of removed) this.serverEntryMap.delete(r.id);
        }
      }
      if (typeof payload.latestId === 'number' && payload.latestId > this.lastServerId) {
        this.lastServerId = payload.latestId;
      }
      this.lastServerSyncAt = Date.now();
      this.lastServerSyncError = null;
      if (added || forceFull) this.notify();
      else this.notify();
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastServerSyncError = msg;
      this.notify();
      return { ok: false, error: msg };
    }
  }

  async clearAll(clearServer = true): Promise<void> {
    this.clientEntries = [];
    if (clearServer) {
      this.serverEntries = [];
      this.serverEntryMap.clear();
      this.lastServerId = 0;
      try {
        await fetch('/api/logs/clear', { method: 'POST' });
      } catch {
        // ignore network errors
      }
    }
    this.info('system', 'log.clear', '로그 목록을 초기화했습니다.');
    if (clearServer) {
      void this.syncServerLogs(true);
    }
  }

  getServerMeta(): ServerLogMeta | null {
    return this.serverMeta;
  }

  getSyncStatus(): { lastSyncAt: number | null; error: string | null } {
    return { lastSyncAt: this.lastServerSyncAt, error: this.lastServerSyncError };
  }

  getAllEntries(): ActivityLogEntry[] {
    if (this.mergedCache.version === this.version) {
      return this.mergedCache.entries;
    }
    const merged = [...this.clientEntries, ...this.serverEntries].sort((a, b) => {
      if (a.ts !== b.ts) return a.ts - b.ts;
      if (a.source !== b.source) return a.source === 'client' ? -1 : 1;
      return a.id - b.id;
    });
    this.mergedCache = { version: this.version, entries: merged };
    return merged;
  }

  getCounts(): { total: number; equipment: number; chart: number; errors: number; server: number } {
    const all = this.getAllEntries();
    let equipment = 0;
    let chart = 0;
    let errors = 0;
    let server = 0;
    for (const e of all) {
      if (e.source === 'server') server++;
      if (e.level === 'error') errors++;
      if (e.category === 'chart') chart++;
      if (
        e.category === 'equipment' ||
        e.category === 'ascom' ||
        e.category === 'alpaca' ||
        e.category === 'indi' ||
        e.category === 'dwarf'
      ) {
        equipment++;
      }
    }
    return { total: all.length, equipment, chart, errors, server };
  }
}

export const activityLog = new ClientActivityLogger();

export function formatLogTimestampLocal(ts: number): string {
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${yyyy}-${mo}-${da} ${hh}:${mm}:${ss}.${ms}`;
}

export function buildLogExportBundle(
  entries: ActivityLogEntry[],
  extraState?: Record<string, unknown>
) {
  const byCategory: Record<string, number> = {};
  const byLevel: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  for (const e of entries) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    byLevel[e.level] = (byLevel[e.level] || 0) + 1;
    bySource[e.source] = (bySource[e.source] || 0) + 1;
  }
  return {
    format: 'noxchart-activity-log-v1',
    exportedAt: new Date().toISOString(),
    exportedAtLocal: formatLogTimestampLocal(Date.now()),
    clientEnv:
      typeof window !== 'undefined'
        ? {
            userAgent: navigator.userAgent,
            platform: navigator.platform,
            language: navigator.language,
            viewport: `${window.innerWidth}x${window.innerHeight}`,
            dpr: window.devicePixelRatio || 1,
            url: window.location.href,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          }
        : null,
    serverMeta: activityLog.getServerMeta(),
    currentState: extraState ?? null,
    summary: {
      totalCount: entries.length,
      bySource,
      byLevel,
      byCategory,
    },
    entries: entries.map((e) => ({
      ...e,
      localTime: formatLogTimestampLocal(e.ts),
    })),
  };
}

export function formatEntriesAsPlainLog(
  entries: ActivityLogEntry[],
  extraState?: Record<string, unknown>
): string {
  const lines: string[] = [];
  lines.push('# NoxChart Internal Activity & Diagnostic Log');
  lines.push(`# Exported: ${formatLogTimestampLocal(Date.now())} (${new Date().toISOString()})`);
  const meta = activityLog.getServerMeta();
  if (meta) {
    lines.push(
      `# Server: ${meta.platform}/${meta.arch} (${meta.release}) Node=${meta.nodeVersion} Electron=${meta.electronVersion ?? 'no'} PID=${meta.pid} Uptime=${meta.uptimeSec}s`
    );
  }
  if (typeof navigator !== 'undefined') {
    lines.push(`# Client: ${navigator.userAgent}`);
  }
  if (extraState) {
    lines.push(`# Snapshot: ${JSON.stringify(extraState)}`);
  }
  lines.push(`# Entries: ${entries.length}`);
  lines.push('');
  for (const e of entries) {
    const src = e.source === 'server' ? 'SRV' : 'CLI';
    const lvl = e.level.toUpperCase().padEnd(5, ' ');
    const cat = e.category.toUpperCase().padEnd(9, ' ');
    const dataPart = e.data ? ` | ${JSON.stringify(e.data)}` : '';
    lines.push(`[${formatLogTimestampLocal(e.ts)}] [${src}] [${lvl}] [${cat}] (${e.event}) ${e.message}${dataPart}`);
  }
  return lines.join('\n');
}

export function formatEntriesAsCsv(entries: ActivityLogEntry[]): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const header = ['local_time', 'iso', 'timestamp_ms', 'source', 'level', 'category', 'event', 'message', 'data_json'];
  const rows = [header.join(',')];
  for (const e of entries) {
    rows.push(
      [
        esc(formatLogTimestampLocal(e.ts)),
        esc(e.iso),
        String(e.ts),
        esc(e.source),
        esc(e.level),
        esc(e.category),
        esc(e.event),
        esc(e.message),
        esc(e.data ? JSON.stringify(e.data) : ''),
      ].join(',')
    );
  }
  return '\ufeff' + rows.join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function makeLogFileStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const s = String(d.getSeconds()).padStart(2, '0');
  return `${y}${mo}${da}_${h}${mi}${s}`;
}
