/**
 * In-memory ring-buffer logger for NoxChart backend (equipment, ASCOM COM bridge,
 * Alpaca, INDI, DWARF, and API diagnostics). Exposed via /api/logs so the
 * Settings -> Log viewer can merge server + client timelines and export them.
 */
import os from 'node:os';

export type ServerLogLevel = 'debug' | 'info' | 'warn' | 'error';
export type ServerLogCategory =
  | 'equipment'
  | 'ascom'
  | 'alpaca'
  | 'indi'
  | 'dwarf'
  | 'network'
  | 'system';

export interface ServerLogEntry {
  id: number;
  ts: number;
  iso: string;
  source: 'server';
  level: ServerLogLevel;
  category: ServerLogCategory;
  event: string;
  message: string;
  data?: Record<string, unknown>;
}

const MAX_ENTRIES = 3000;
const SENSITIVE_KEY_RE = /pass(word)?|secret|token|authorization|apikey|api_key|cookie|credential/i;

function sanitizeValue(val: unknown, depth = 0): unknown {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') {
    return val.length > 1500 ? `${val.slice(0, 1500)}…(${val.length} chars)` : val;
  }
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (val instanceof Error) {
    return {
      name: val.name,
      message: val.message,
      stack: val.stack ? val.stack.split('\n').slice(0, 8).join('\n') : undefined,
    };
  }
  if (Buffer.isBuffer(val)) return `<Buffer ${val.length} bytes>`;
  if (depth >= 4) return '[MaxDepth]';
  if (Array.isArray(val)) {
    const sliced = val.slice(0, 40).map((item) => sanitizeValue(item, depth + 1));
    if (val.length > 40) sliced.push(`…+${val.length - 40} more`);
    return sliced;
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(val as Record<string, unknown>).slice(0, 40);
    for (const [k, v] of entries) {
      out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : sanitizeValue(v, depth + 1);
    }
    return out;
  }
  return String(val);
}

class ServerActivityLogger {
  private entries: ServerLogEntry[] = [];
  private seq = 1;
  private readonly startedAt = Date.now();

  log(
    level: ServerLogLevel,
    category: ServerLogCategory,
    event: string,
    message: string,
    data?: Record<string, unknown>
  ): ServerLogEntry {
    const ts = Date.now();
    const entry: ServerLogEntry = {
      id: this.seq++,
      ts,
      iso: new Date(ts).toISOString(),
      source: 'server',
      level,
      category,
      event,
      message: message.length > 2000 ? `${message.slice(0, 2000)}…` : message,
      ...(data && Object.keys(data).length > 0
        ? { data: sanitizeValue(data) as Record<string, unknown> }
        : {}),
    };
    this.entries.push(entry);
    if (this.entries.length > MAX_ENTRIES) {
      this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    }
    return entry;
  }

  debug(category: ServerLogCategory, event: string, message: string, data?: Record<string, unknown>) {
    return this.log('debug', category, event, message, data);
  }

  info(category: ServerLogCategory, event: string, message: string, data?: Record<string, unknown>) {
    return this.log('info', category, event, message, data);
  }

  warn(category: ServerLogCategory, event: string, message: string, data?: Record<string, unknown>) {
    return this.log('warn', category, event, message, data);
  }

  error(category: ServerLogCategory, event: string, message: string, data?: Record<string, unknown>) {
    return this.log('error', category, event, message, data);
  }

  list(opts?: { sinceId?: number; limit?: number }): {
    entries: ServerLogEntry[];
    latestId: number;
    totalBuffered: number;
  } {
    const sinceId = typeof opts?.sinceId === 'number' && Number.isFinite(opts.sinceId) ? opts.sinceId : 0;
    const limit =
      typeof opts?.limit === 'number' && Number.isFinite(opts.limit)
        ? Math.max(1, Math.min(MAX_ENTRIES, Math.floor(opts.limit)))
        : MAX_ENTRIES;
    const filtered = sinceId > 0 ? this.entries.filter((e) => e.id > sinceId) : this.entries;
    const sliced = filtered.length > limit ? filtered.slice(filtered.length - limit) : filtered;
    return {
      entries: sliced,
      latestId: this.entries.length > 0 ? this.entries[this.entries.length - 1].id : this.seq - 1,
      totalBuffered: this.entries.length,
    };
  }

  clear(): void {
    this.entries = [];
    this.info('system', 'log.clear', '서버 로그 버퍼를 초기화했습니다.');
  }

  getMeta() {
    return {
      platform: process.platform,
      arch: process.arch,
      release: os.release(),
      nodeVersion: process.version,
      pid: process.pid,
      uptimeSec: Math.round((Date.now() - this.startedAt) / 1000),
      startedAtIso: new Date(this.startedAt).toISOString(),
      isElectron: Boolean(process.versions && (process.versions as Record<string, string>).electron),
      electronVersion: (process.versions as Record<string, string>)?.electron || null,
      envNodeEnv: process.env.NODE_ENV || 'development',
    };
  }
}

export const serverLog = new ServerActivityLogger();
