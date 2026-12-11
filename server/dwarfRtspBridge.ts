import { spawn, spawnSync, type ChildProcess } from 'child_process';
import fs from 'fs';
import { createRequire } from 'module';
import net from 'net';

export type DwarfStreamChannel = 'tele' | 'wide';

export interface DwarfRtspChannelDiag {
  active: boolean;
  source: string | null;
  transport: 'tcp' | 'udp' | null;
  hasFrame: boolean;
  frameAgeMs: number | null;
  lastError: string | null;
  ffmpegAvailable: boolean;
  ffmpegPath: string | null;
}

const JPEG_SOI = Buffer.from([0xff, 0xd8]);
const JPEG_EOI = Buffer.from([0xff, 0xd9]);
const MAX_FRAME_BUFFER_BYTES = 4 * 1024 * 1024;
const IDLE_SHUTDOWN_MS = 18_000;

let cachedFfmpegPath: string | null | undefined;

function testExecutable(cmd: string): boolean {
  try {
    const res = spawnSync(cmd, ['-version'], {
      stdio: 'ignore',
      timeout: 3000,
      windowsHide: true,
    });
    return res.status === 0;
  } catch {
    return false;
  }
}

export function resolveFfmpegPath(): string | null {
  if (cachedFfmpegPath !== undefined) return cachedFfmpegPath;

  const candidates: string[] = [];
  if (process.env.FFMPEG_PATH && process.env.FFMPEG_PATH.trim()) {
    candidates.push(process.env.FFMPEG_PATH.trim());
  }

  try {
    const req = createRequire(import.meta.url);
    const staticPath = req('ffmpeg-static') as string | null | undefined;
    if (typeof staticPath === 'string' && staticPath.trim()) {
      // Handle Electron ASAR unpacked path if present
      const unpacked = staticPath.replace('app.asar', 'app.asar.unpacked');
      if (unpacked !== staticPath && fs.existsSync(unpacked)) {
        candidates.push(unpacked);
      }
      candidates.push(staticPath);
    }
  } catch {
    // ffmpeg-static is optional; fall back to system PATH
  }

  candidates.push('ffmpeg');

  if (process.platform === 'win32') {
    candidates.push(
      'C:\\ffmpeg\\bin\\ffmpeg.exe',
      'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe',
      'C:\\Program Files (x86)\\ffmpeg\\bin\\ffmpeg.exe'
    );
  } else {
    candidates.push('/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg');
  }

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (candidate !== 'ffmpeg' && !fs.existsSync(candidate)) continue;
    if (testExecutable(candidate)) {
      cachedFfmpegPath = candidate;
      return cachedFfmpegPath;
    }
  }

  cachedFfmpegPath = null;
  return null;
}

export function probeTcpPort(host: string, port: number, timeoutMs = 1400): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(ok);
    };

    const socket = net.createConnection({ host, port });
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

interface ChannelWorker {
  channel: DwarfStreamChannel;
  host: string;
  rtspUrl: string;
  transport: 'tcp' | 'udp';
  proc: ChildProcess;
  generation: number;
  buffer: Buffer;
  latestFrame: Buffer | null;
  latestFrameAt: number;
  subscribers: Set<(frame: Buffer) => void>;
  frameWaiters: Set<(frame: Buffer | null) => void>;
  idleTimer: NodeJS.Timeout | null;
  lastError: string | null;
  stderrTail: string;
  exited: boolean;
}

/** Resolve with null as soon as `signal` aborts, without cancelling the shared work. */
function raceAbort<T>(work: Promise<T>, signal?: AbortSignal): Promise<T | null> {
  if (!signal) return work;
  if (signal.aborted) return Promise.resolve(null);
  return new Promise((resolve) => {
    const onAbort = () => resolve(null);
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      () => {
        signal.removeEventListener('abort', onAbort);
        resolve(null);
      }
    );
  });
}

type LiveWorkerResult = { worker: ChannelWorker; initialFrame: Buffer } | null;

export interface DwarfRtspEvent {
  channel: DwarfStreamChannel;
  kind: 'start' | 'exit';
  url: string;
  transport: 'tcp' | 'udp';
  reason?: string;
}

/**
 * When an RTSP session is (re)opened on one channel, the DWARF mini briefly sends that
 * camera's picture on the other channel's stream too (seen as ~1 s of tele frames in the wide
 * Main view). Frames of the other channel are held back for this long after such a start; the
 * viewer keeps the last good frame instead.
 */
const CROSS_CHANNEL_HOLD_MS = 1800;

export class DwarfRtspHub {
  private workers = new Map<DwarfStreamChannel, ChannelWorker>();
  private lastErrors = new Map<DwarfStreamChannel, string | null>();
  private generationSeq = 0;
  /**
   * One FFmpeg start per channel at a time. Without this, two requests for the same channel
   * (main MJPEG + PIP snapshot, or an old and a new MJPEG request during a Main/PIP swap)
   * each called spawnWorker(), and spawnWorker() kills the existing worker — so the two
   * requests kept killing each other's FFmpeg and no frame ever arrived.
   */
  private pendingStarts = new Map<DwarfStreamChannel, Promise<LiveWorkerResult>>();
  /** Bumped by stopChannel() so an in-flight start stops retrying after a restart/abort. */
  private channelEpoch: Record<DwarfStreamChannel, number> = { tele: 0, wide: 0 };
  /**
   * Expected time between camera frames per channel. With a long manual exposure (e.g. 4 s)
   * the live view delivers one frame per exposure; the fixed 3 s "stalled" rule then kept
   * killing and respawning a healthy stream ("재연결 중" forever).
   */
  private frameIntervalMs: Record<DwarfStreamChannel, number> = { tele: 1000, wide: 1000 };

  public setFrameIntervalMs(channel: DwarfStreamChannel, ms: number): void {
    if (Number.isFinite(ms) && ms > 0) {
      this.frameIntervalMs[channel] = Math.max(100, Math.min(120000, ms));
    }
  }

  /** A worker whose last frame is older than this is treated as stalled. */
  private staleAfterMs(channel: DwarfStreamChannel): number {
    return Math.max(3000, this.frameIntervalMs[channel] * 1.5 + 1000);
  }

  /** Until when frames of a channel are held back (see CROSS_CHANNEL_HOLD_MS). */
  private holdFramesUntil: Record<DwarfStreamChannel, number> = { tele: 0, wide: 0 };
  /** Diagnostics hook: RTSP worker starts/exits (forwarded to the control log by server.ts). */
  public onEvent: ((event: DwarfRtspEvent) => void) | null = null;

  private emitEvent(event: DwarfRtspEvent): void {
    try {
      this.onEvent?.(event);
    } catch {
      // diagnostics must never break streaming
    }
  }

  public isFfmpegAvailable(): boolean {
    return resolveFfmpegPath() !== null;
  }

  public getChannelDiag(channel: DwarfStreamChannel): DwarfRtspChannelDiag {
    const ffmpegPath = resolveFfmpegPath();
    const w = this.workers.get(channel);
    if (!w || w.exited) {
      return {
        active: false,
        source: null,
        transport: null,
        hasFrame: false,
        frameAgeMs: null,
        lastError: this.lastErrors.get(channel) ?? null,
        ffmpegAvailable: ffmpegPath !== null,
        ffmpegPath,
      };
    }
    return {
      active: true,
      source: w.rtspUrl,
      transport: w.transport,
      hasFrame: w.latestFrame !== null,
      frameAgeMs: w.latestFrame ? Math.max(0, Date.now() - w.latestFrameAt) : null,
      lastError: w.lastError ?? this.lastErrors.get(channel) ?? null,
      ffmpegAvailable: ffmpegPath !== null,
      ffmpegPath,
    };
  }

  public stopChannel(channel: DwarfStreamChannel | 'both'): void {
    const targets: DwarfStreamChannel[] = channel === 'both' ? ['tele', 'wide'] : [channel];
    for (const ch of targets) {
      this.channelEpoch[ch] += 1;
      const w = this.workers.get(ch);
      if (w) {
        this.destroyWorker(w);
      }
    }
  }

  private destroyWorker(w: ChannelWorker): void {
    if (w.idleTimer) {
      clearTimeout(w.idleTimer);
      w.idleTimer = null;
    }
    w.exited = true;
    if (this.workers.get(w.channel)?.generation === w.generation) {
      this.workers.delete(w.channel);
    }
    for (const waiter of [...w.frameWaiters]) {
      w.frameWaiters.delete(waiter);
      waiter(null);
    }
    w.subscribers.clear();
    try {
      if (!w.proc.killed) {
        w.proc.kill('SIGKILL');
      }
    } catch {
      // ignore
    }
  }

  private scheduleIdleCheck(w: ChannelWorker): void {
    if (w.idleTimer) clearTimeout(w.idleTimer);
    if (w.subscribers.size > 0 || w.frameWaiters.size > 0) return;
    w.idleTimer = setTimeout(() => {
      if (w.subscribers.size === 0 && w.frameWaiters.size === 0) {
        this.destroyWorker(w);
      }
    }, IDLE_SHUTDOWN_MS);
  }

  private spawnWorker(
    host: string,
    channel: DwarfStreamChannel,
    rtspUrl: string,
    transport: 'tcp' | 'udp'
  ): ChannelWorker | null {
    const ffmpegPath = resolveFfmpegPath();
    if (!ffmpegPath) {
      this.lastErrors.set(channel, 'FFmpeg 실행 파일을 찾을 수 없어 RTSP(:554) 스트림을 디코딩할 수 없습니다.');
      return null;
    }

    const existing = this.workers.get(channel);
    if (existing) {
      this.destroyWorker(existing);
    }

    const other: DwarfStreamChannel = channel === 'tele' ? 'wide' : 'tele';
    const otherWorker = this.workers.get(other);
    if (otherWorker && !otherWorker.exited && otherWorker.latestFrame) {
      this.holdFramesUntil[other] = Date.now() + CROSS_CHANNEL_HOLD_MS;
    }

    const generation = ++this.generationSeq;
    const args = [
      '-hide_banner',
      '-loglevel',
      'warning',
      '-rtsp_transport',
      transport,
      '-fflags',
      'nobuffer',
      '-flags',
      'low_delay',
      '-analyzeduration',
      // Long exposures deliver few frames: give the stream probe enough time to see them.
      String(Math.round(Math.max(1.5, Math.min(30, (this.frameIntervalMs[channel] * 2.5) / 1000)) * 1_000_000)),
      '-probesize',
      '1000000',
      '-i',
      rtspUrl,
      '-an',
      '-sn',
      '-dn',
      '-vf',
      'scale=min(1280\\,iw):-2',
      '-r',
      '10',
      '-q:v',
      '6',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      'pipe:1',
    ];

    let proc: ChildProcess;
    try {
      proc = spawn(ffmpegPath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      this.lastErrors.set(
        channel,
        err instanceof Error ? `FFmpeg 실행 실패: ${err.message}` : 'FFmpeg 실행 실패'
      );
      return null;
    }

    const worker: ChannelWorker = {
      channel,
      host,
      rtspUrl,
      transport,
      proc,
      generation,
      buffer: Buffer.alloc(0),
      latestFrame: null,
      latestFrameAt: 0,
      subscribers: new Set(),
      frameWaiters: new Set(),
      idleTimer: null,
      lastError: null,
      stderrTail: '',
      exited: false,
    };

    this.workers.set(channel, worker);
    this.emitEvent({ channel, kind: 'start', url: rtspUrl, transport });

    proc.stdout?.on('data', (chunk: Buffer) => {
      if (worker.exited) return;
      if (worker.buffer.length + chunk.length > MAX_FRAME_BUFFER_BYTES) {
        worker.buffer = chunk.subarray(Math.max(0, chunk.length - 256 * 1024));
      } else {
        worker.buffer = worker.buffer.length === 0 ? chunk : Buffer.concat([worker.buffer, chunk]);
      }

      while (true) {
        const soi = worker.buffer.indexOf(JPEG_SOI);
        if (soi < 0) {
          if (worker.buffer.length > 2) {
            worker.buffer = worker.buffer.subarray(worker.buffer.length - 1);
          }
          break;
        }
        const eoi = worker.buffer.indexOf(JPEG_EOI, soi + 2);
        if (eoi < 0) {
          if (soi > 0) {
            worker.buffer = worker.buffer.subarray(soi);
          }
          break;
        }
        const frame = Buffer.from(worker.buffer.subarray(soi, eoi + 2));
        worker.buffer = worker.buffer.subarray(eoi + 2);
        if (worker.latestFrame && Date.now() < this.holdFramesUntil[channel]) {
          // The other channel's session just (re)started: this frame may be the other camera.
          continue;
        }
        worker.latestFrame = frame;
        worker.latestFrameAt = Date.now();
        worker.lastError = null;
        this.lastErrors.set(channel, null);

        for (const waiter of [...worker.frameWaiters]) {
          worker.frameWaiters.delete(waiter);
          waiter(frame);
        }
        for (const sub of [...worker.subscribers]) {
          try {
            sub(frame);
          } catch {
            worker.subscribers.delete(sub);
          }
        }
      }
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim();
      if (!text) return;
      worker.stderrTail = `${worker.stderrTail}\n${text}`.slice(-400).trim();
    });

    const handleFinish = (reason: string) => {
      if (worker.exited) return;
      worker.lastError = worker.stderrTail || reason;
      this.emitEvent({ channel, kind: 'exit', url: rtspUrl, transport, reason });
      this.lastErrors.set(channel, worker.lastError);
      this.destroyWorker(worker);
    };

    proc.once('error', (err) => handleFinish(err.message || 'FFmpeg 프로세스 오류'));
    proc.once('exit', (code, signal) =>
      handleFinish(`RTSP 스트림 종료 (code=${code ?? 'null'}, sig=${signal ?? 'none'})`)
    );

    return worker;
  }

  private waitForNextFrame(
    worker: ChannelWorker,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<Buffer | null> {
    if (worker.exited) return Promise.resolve(null);
    return new Promise((resolve) => {
      let settled = false;
      const done = (frame: Buffer | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.frameWaiters.delete(onFrame);
        signal?.removeEventListener('abort', onAbort);
        resolve(frame);
      };
      const onFrame = (frame: Buffer | null) => done(frame);
      const onAbort = () => done(null);
      const timer = setTimeout(() => done(null), timeoutMs);
      worker.frameWaiters.add(onFrame);
      if (signal) {
        if (signal.aborted) {
          done(null);
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  }

  private async ensureLiveWorker(
    host: string,
    channel: DwarfStreamChannel,
    rtspUrls: string[],
    firstFrameTimeoutMs: number,
    signal?: AbortSignal
  ): Promise<LiveWorkerResult> {
    if (!this.isFfmpegAvailable() || rtspUrls.length === 0) return null;
    if (signal?.aborted) return null;

    let pending = this.pendingStarts.get(channel);
    if (!pending) {
      const started = this.startLiveWorker(host, channel, rtspUrls, firstFrameTimeoutMs);
      pending = started;
      this.pendingStarts.set(channel, started);
      void started.finally(() => {
        if (this.pendingStarts.get(channel) === started) this.pendingStarts.delete(channel);
      });
    }
    // Each caller may give up (client closed the tab/img) without cancelling the shared start.
    const result = await raceAbort(pending, signal);
    if (!result || result.worker.exited) return null;
    return {
      worker: result.worker,
      initialFrame: result.worker.latestFrame ?? result.initialFrame,
    };
  }

  private async startLiveWorker(
    host: string,
    channel: DwarfStreamChannel,
    rtspUrls: string[],
    firstFrameTimeoutMs: number
  ): Promise<LiveWorkerResult> {
    const epoch = this.channelEpoch[channel];
    const existing = this.workers.get(channel);
    if (existing && !existing.exited && existing.host === host) {
      if (existing.latestFrame && Date.now() - existing.latestFrameAt < this.staleAfterMs(channel)) {
        // Restart the idle countdown (subscribe() cancels it when a client attaches).
        this.scheduleIdleCheck(existing);
        return { worker: existing, initialFrame: existing.latestFrame };
      }
      // A worker that was already producing frames (10 fps) and has gone quiet for 3 s is
      // stalled; give it 2.5 s more instead of 6.5 s before respawning, so a camera switch
      // doesn't sit on a dead stream. A worker still starting up gets the full allowance.
      const interval = this.frameIntervalMs[channel];
      const next = await this.waitForNextFrame(
        existing,
        existing.latestFrame
          ? Math.max(2500, interval * 1.5 + 1500)
          : Math.max(Math.min(firstFrameTimeoutMs, 6500), interval * 2 + 4000)
      );
      if (next && !existing.exited) {
        this.scheduleIdleCheck(existing);
        return { worker: existing, initialFrame: next };
      }
      if (epoch !== this.channelEpoch[channel]) return null;
      this.destroyWorker(existing);
    }

    const attempts: Array<{ url: string; transport: 'tcp' | 'udp' }> = [];
    for (const url of rtspUrls) {
      attempts.push({ url, transport: 'tcp' });
    }
    if (rtspUrls.length > 0) {
      attempts.push({ url: rtspUrls[0], transport: 'udp' });
    }

    const perAttemptMs = Math.max(
      Math.max(4500, Math.min(9000, firstFrameTimeoutMs)),
      Math.min(60000, this.frameIntervalMs[channel] * 2.5 + 5000)
    );
    for (const attempt of attempts) {
      if (epoch !== this.channelEpoch[channel]) return null;
      const worker = this.spawnWorker(host, channel, attempt.url, attempt.transport);
      if (!worker) return null;
      const firstFrame = await this.waitForNextFrame(worker, perAttemptMs);
      if (firstFrame && !worker.exited) {
        // Nobody may be left to subscribe (all callers gave up); let it idle out.
        this.scheduleIdleCheck(worker);
        return { worker, initialFrame: firstFrame };
      }
      this.destroyWorker(worker);
    }

    return null;
  }

  public async subscribe(
    host: string,
    channel: DwarfStreamChannel,
    rtspUrls: string[],
    onFrame: (jpeg: Buffer) => void,
    firstFrameTimeoutMs = 8000,
    signal?: AbortSignal
  ): Promise<{ unsubscribe: () => void; source: string; transport: 'tcp' | 'udp' } | null> {
    const ready = await this.ensureLiveWorker(host, channel, rtspUrls, firstFrameTimeoutMs, signal);
    if (!ready || signal?.aborted) return null;

    const { worker, initialFrame } = ready;
    if (worker.idleTimer) {
      clearTimeout(worker.idleTimer);
      worker.idleTimer = null;
    }
    worker.subscribers.add(onFrame);
    try {
      onFrame(initialFrame);
    } catch {
      worker.subscribers.delete(onFrame);
    }

    const unsubscribe = () => {
      worker.subscribers.delete(onFrame);
      if (!worker.exited) {
        this.scheduleIdleCheck(worker);
      }
    };

    return {
      unsubscribe,
      source: worker.rtspUrl,
      transport: worker.transport,
    };
  }

  public async captureSnapshot(
    host: string,
    channel: DwarfStreamChannel,
    rtspUrls: string[],
    timeoutMs = 8000,
    signal?: AbortSignal
  ): Promise<{ jpeg: Buffer; source: string } | null> {
    const ready = await this.ensureLiveWorker(host, channel, rtspUrls, timeoutMs, signal);
    if (!ready) return null;
    this.scheduleIdleCheck(ready.worker);
    return {
      jpeg: ready.initialFrame,
      source: ready.worker.rtspUrl,
    };
  }
}

export const dwarfRtspHub = new DwarfRtspHub();
