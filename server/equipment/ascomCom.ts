/**
 * Classic ASCOM (COM) drivers on Windows, without native Node modules:
 * a long-lived PowerShell process holds the COM objects and executes JSON-line
 * requests (create / get / set / call / image / chooser / registered list).
 *
 * Every connected device gets its own PowerShell process: a driver that blocks (a
 * synchronous Park, a long image download, a hung serial port) or the modal ASCOM
 * Chooser can then never freeze the other devices.
 *
 * In-process 32-bit-only drivers cannot load into 64-bit PowerShell, so a 32-bit
 * (SysWOW64) bridge is started on demand when a driver reports "class not registered".
 */
import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AscomParamValue, AscomTransport } from './ascomDevices.js';
import { serverLog } from '../activityLogger.js';
import { DeviceKind, DeviceRef, EquipmentError, RawFrame } from './types.js';

const PS_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$objs = @{}
function Obj($h) {
  if (-not $objs.ContainsKey($h)) { throw "ASCOM device handle not found: $h" }
  return ,$objs[$h]
}
function ConvArg($v) {
  if ($v -is [decimal]) { return [double]$v }
  if ($v -is [long] -and $v -ge [int]::MinValue -and $v -le [int]::MaxValue) { return [int]$v }
  return $v
}
function ErrText($e) {
  $ex = $e.Exception
  while ($ex.InnerException) { $ex = $ex.InnerException }
  $code = ''
  if ($ex.HResult) { $code = ' [0x{0:X8}]' -f $ex.HResult }
  return $ex.Message + $code
}
[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  if ($line.Trim() -eq '') { continue }
  $id = $null
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $res = $null
    switch ($req.op) {
      'ping' { $res = [Environment]::Is64BitProcess }
      'list' {
        $p = New-Object -ComObject ASCOM.Utilities.Profile
        $p.DeviceType = $req.kind
        $res = @()
        foreach ($kv in $p.RegisteredDevices($req.kind)) { $res += @{ progId = [string]$kv.Key; name = [string]$kv.Value } }
      }
      'choose' {
        $c = New-Object -ComObject ASCOM.Utilities.Chooser
        $c.DeviceType = $req.kind
        $res = [string]$c.Choose([string]$req.progId)
      }
      'create' { $objs[$req.handle] = New-Object -ComObject $req.progId; $res = $true }
      'get' { $o = Obj $req.handle; $res = $o.($req.name) }
      'set' { $o = Obj $req.handle; $o.($req.name) = (ConvArg $req.value); $res = $true }
      'call' {
        $o = Obj $req.handle
        $m = $o.PSObject.Methods[$req.name]
        if ($m -eq $null) { throw "Method not found: $($req.name)" }
        $a = @()
        foreach ($x in @($req.args)) { $a += ,(ConvArg $x) }
        if ($a.Count -eq 0) { $res = $m.Invoke() } else { $res = $m.Invoke([object[]]$a) }
        if ($res -ne $null -and -not ($res -is [ValueType]) -and -not ($res -is [string])) { $res = $null }
      }
      'axisrates' {
        $o = Obj $req.handle
        $r = $o.AxisRates([int]$req.axis)
        $res = @()
        for ($i = 1; $i -le $r.Count; $i++) { $it = $r.Item($i); $res += @{ min = [double]$it.Minimum; max = [double]$it.Maximum } }
      }
      'image' {
        $o = Obj $req.handle
        $arr = $o.ImageArray
        if ($arr -eq $null) { throw 'ImageArray is empty' }
        $et = $arr.GetType().GetElementType()
        if (-not $et.IsPrimitive) {
          # Variant (object) arrays: unbox into Int32 so they can be block-copied.
          if ($arr.Rank -eq 3) { $conv = New-Object 'int[,,]' $arr.GetLength(0), $arr.GetLength(1), $arr.GetLength(2) }
          else { $conv = New-Object 'int[,]' $arr.GetLength(0), $arr.GetLength(1) }
          [System.Array]::Copy($arr, $conv, $arr.Length)
          $arr = $conv
          $et = [int]
        }
        $size = [System.Runtime.InteropServices.Marshal]::SizeOf($et)
        $bytes = New-Object byte[] ($arr.Length * $size)
        [System.Buffer]::BlockCopy($arr, 0, $bytes, 0, $bytes.Length)
        [System.IO.File]::WriteAllBytes([string]$req.path, $bytes)
        $planes = 1
        if ($arr.Rank -eq 3) { $planes = $arr.GetLength(2) }
        $res = @{ width = $arr.GetLength(0); height = $arr.GetLength(1); planes = $planes; type = $et.Name }
      }
      'release' {
        if ($objs.ContainsKey($req.handle)) {
          try { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($objs[$req.handle]) } catch {}
          $objs.Remove($req.handle)
        }
        $res = $true
      }
      default { throw "Unknown op $($req.op)" }
    }
    # NaN / Infinity are not valid JSON (e.g. a temperature a camera cannot read).
    if (($res -is [double] -or $res -is [single]) -and ([double]::IsNaN($res) -or [double]::IsInfinity($res))) { $res = $null }
    $out = @{ id = $id; ok = $true; value = $res } | ConvertTo-Json -Compress -Depth 5
  } catch {
    $out = @{ id = $id; ok = $false; error = (ErrText $_) } | ConvertTo-Json -Compress
  }
  [Console]::Out.WriteLine($out)
  [Console]::Out.Flush()
}
`;

type Arch = 'native' | 'x86';

interface Pending {
  op: string;
  startedAt: number;
  resolve: (v: any) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

class PowerShellComBridge {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private buffer = '';
  private stderrTail = '';
  /** Device bridges hold COM objects: once their process is gone they must not restart silently. */
  private exited: string | null = null;

  constructor(
    private arch: Arch,
    readonly label: string,
    private restartable = false
  ) {}

  get isX86() {
    return this.arch === 'x86';
  }

  private exe(): string {
    const root = process.env.SystemRoot || 'C:\\Windows';
    return this.arch === 'x86'
      ? path.join(root, 'SysWOW64', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      : path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    if (this.exited && !this.restartable) {
      return Promise.reject(new EquipmentError(`${this.exited} 장비를 다시 연결하세요.`, 'ascom_bridge', 409));
    }
    const exePath = this.exe();
    const scriptPath = path.join(os.tmpdir(), `noxchart-ascom-bridge-${process.pid}.ps1`);
    // UTF-8 BOM so Windows PowerShell 5.1 reads the script (and Korean text) correctly.
    // Written once per app run; every bridge process runs the same script.
    if (!scriptWritten) {
      fs.writeFileSync(scriptPath, '\ufeff' + PS_SCRIPT, 'utf8');
      scriptWritten = true;
    }
    this.buffer = '';
    const spawnStartedAt = Date.now();
    this.stderrTail = '';
    serverLog.info('ascom', 'ascom.bridge.spawn', `ASCOM PowerShell 브리지 시작 (${this.arch})`, {
      arch: this.arch,
      exePath,
      scriptPath,
    });
    this.ready = new Promise<void>((resolve, reject) => {
      const proc = spawn(exePath, ['-NoLogo', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.proc = proc;
      serverLog.debug('ascom', 'ascom.bridge.pid', `PowerShell 프로세스 생성됨 (PID ${proc.pid ?? 'unknown'})`, {
        arch: this.arch,
        pid: proc.pid ?? null,
      });
      let started = false;
      const startTimer = setTimeout(() => {
        if (!started) {
          serverLog.error('ascom', 'ascom.bridge.start_timeout', `ASCOM PowerShell 브리지 시작 시간 초과 (${this.arch})`, {
            arch: this.arch,
            pid: proc.pid ?? null,
            elapsedMs: Date.now() - spawnStartedAt,
            stderrTail: this.stderrTail || null,
          });
          // Don't keep a half-started process (or the rejected promise) around: the next
          // request starts a fresh one.
          started = true;
          this.ready = null;
          this.proc = null;
          try {
            proc.kill();
          } catch {
            // ignore
          }
          reject(new EquipmentError('ASCOM 연결용 PowerShell이 시작되지 않았습니다.', 'ascom_bridge', 500));
        }
      }, 20000);
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (chunk: string) => {
        this.buffer += chunk;
        let nl: number;
        while ((nl = this.buffer.indexOf('\n')) >= 0) {
          const line = this.buffer.slice(0, nl).trim();
          this.buffer = this.buffer.slice(nl + 1);
          if (!line) continue;
          let msg: any;
          try {
            msg = JSON.parse(line.replace(/^\ufeff/, ''));
          } catch {
            serverLog.debug('ascom', 'ascom.bridge.stdout_nonjson', `PowerShell stdout(비-JSON): ${line.slice(0, 300)}`, {
              arch: this.arch,
            });
            continue;
          }
          if (msg?.ready) {
            started = true;
            clearTimeout(startTimer);
            serverLog.info('ascom', 'ascom.bridge.ready', `ASCOM PowerShell 브리지 준비 완료 (${this.arch}, ${Date.now() - spawnStartedAt}ms)`, {
              arch: this.arch,
              pid: proc.pid ?? null,
              elapsedMs: Date.now() - spawnStartedAt,
            });
            resolve();
            continue;
          }
          const p = this.pending.get(Number(msg?.id));
          if (!p) continue;
          this.pending.delete(Number(msg.id));
          clearTimeout(p.timer);
          const elapsedMs = Date.now() - p.startedAt;
          if (msg.ok) {
            if (p.op !== 'get') {
              serverLog.debug('ascom', `ascom.com.${p.op}.ok`, `COM ${p.op} 성공 (${elapsedMs}ms)`, {
                arch: this.arch,
                op: p.op,
                elapsedMs,
              });
            }
            p.resolve(msg.value);
          } else {
            const errText = String(msg.error || 'ASCOM 오류');
            serverLog.error('ascom', `ascom.com.${p.op}.error`, `COM ${p.op} 실패: ${errText}`, {
              arch: this.arch,
              op: p.op,
              elapsedMs,
              error: errText,
            });
            p.reject(new EquipmentError(errText, 'ascom_error', 400));
          }
        }
      });
      proc.stderr.setEncoding('utf8');
      proc.stderr.on('data', (chunk: string) => {
        const text = chunk.trim();
        if (!text) return;
        this.stderrTail = (this.stderrTail + '\n' + text).slice(-2000).trim();
        serverLog.warn('ascom', 'ascom.bridge.stderr', `PowerShell stderr (${this.arch}): ${text.slice(0, 400)}`, {
          arch: this.arch,
          pid: proc.pid ?? null,
          stderr: text,
        });
      });
      const fail = (why: string) => {
        clearTimeout(startTimer);
        if (this.proc !== proc) return; // an old process we already replaced/stopped
        this.exited = why;
        serverLog.error('ascom', 'ascom.bridge.fail', why, {
          arch: this.arch,
          started,
          pendingOps: Array.from(this.pending.values()).map((p) => p.op),
          stderrTail: this.stderrTail || null,
        });
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(new EquipmentError(why, 'ascom_bridge', 500));
        }
        this.pending.clear();
        this.proc = null;
        this.ready = null;
        if (!started) reject(new EquipmentError(why, 'ascom_bridge', 500));
      };
      proc.on('error', (err) => fail(`PowerShell 실행 실패: ${err.message}`));
      proc.on('exit', (code, signal) => fail(`ASCOM 연결용 PowerShell이 종료되었습니다 (code ${code}, signal ${signal ?? 'none'}).`));
    });
    return this.ready;
  }

  async request(op: string, payload: Record<string, unknown> = {}, timeoutMs = 30000): Promise<any> {
    await this.start();
    const proc = this.proc;
    if (!proc || proc.exitCode !== null || !proc.stdin.writable) {
      throw new EquipmentError(`ASCOM 연결용 PowerShell이 종료되었습니다. ${this.restartable ? '다시 시도하세요.' : '장비를 다시 연결하세요.'}`, 'ascom_bridge', 409);
    }
    const id = this.nextId++;
    const startedAt = Date.now();
    if (op !== 'get') {
      serverLog.debug('ascom', `ascom.com.${op}.start`, `COM 요청 전송: ${op}`, {
        arch: this.arch,
        id,
        op,
        timeoutMs,
        ...payload,
      });
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        serverLog.error('ascom', `ascom.com.${op}.timeout`, `ASCOM 응답 시간 초과 (${op}, ${timeoutMs}ms)`, {
          arch: this.arch,
          id,
          op,
          timeoutMs,
          stderrTail: this.stderrTail || null,
        });
        reject(new EquipmentError(`ASCOM 응답 시간 초과 (${op})`, 'timeout', 504));
      }, timeoutMs);
      this.pending.set(id, { op, startedAt, resolve, reject, timer });
      proc.stdin.write(JSON.stringify({ id, op, ...payload }) + '\n');
    });
  }

  /** Ends the process; pending requests fail right away instead of waiting for their timeouts. */
  stop() {
    if (this.proc) {
      serverLog.info('ascom', 'ascom.bridge.stop', `ASCOM PowerShell 브리지 종료 (${this.arch})`, {
        arch: this.arch,
        pid: this.proc.pid ?? null,
      });
    }
    const proc = this.proc;
    this.proc = null;
    this.ready = null;
    this.exited = 'ASCOM 연결이 닫혔습니다.';
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new EquipmentError('ASCOM 연결이 닫혔습니다.', 'ascom_bridge', 409));
    }
    this.pending.clear();
    allBridges.delete(this);
    try {
      proc?.stdin.end();
      proc?.kill();
    } catch {
      // ignore
    }
  }
}

let scriptWritten = false;
const allBridges = new Set<PowerShellComBridge>();

function assertWindows() {
  if (process.platform !== 'win32') {
    serverLog.warn('ascom', 'ascom.unsupported_os', `비-Windows 환경(${process.platform})에서 ASCOM(COM) 호출 차단`, {
      platform: process.platform,
    });
    throw new EquipmentError('ASCOM(COM) 드라이버는 Windows에서만 사용할 수 있습니다. 다른 OS에서는 Alpaca 또는 INDI를 사용하세요.', 'unsupported', 400);
  }
}

function newBridge(arch: Arch, label: string, restartable = false): PowerShellComBridge {
  assertWindows();
  const b = new PowerShellComBridge(arch, label, restartable);
  allBridges.add(b);
  return b;
}

/** Shared, restartable bridge for listing registered drivers. */
let listBridge: PowerShellComBridge | null = null;
function getListBridge() {
  assertWindows();
  if (!listBridge || !allBridges.has(listBridge)) listBridge = newBridge('native', 'list', true);
  return listBridge;
}

const ASCOM_TYPE: Record<DeviceKind, string> = {
  telescope: 'Telescope',
  camera: 'Camera',
  focuser: 'Focuser',
  filterwheel: 'FilterWheel',
};

export async function listAscomDrivers(kind: DeviceKind): Promise<DeviceRef[]> {
  serverLog.info('ascom', 'ascom.list.start', `ASCOM 드라이버 목록 조회 시작 (${ASCOM_TYPE[kind]})`, { kind });
  const list = await getListBridge().request('list', { kind: ASCOM_TYPE[kind] }, 20000);
  const arr: any[] = Array.isArray(list) ? list : list ? [list] : [];
  const devices = arr
    .filter((d) => d?.progId)
    .map((d) => ({
      id: `ascom:${d.progId}`,
      protocol: 'ascom' as const,
      kind,
      name: String(d.name || d.progId),
      progId: String(d.progId),
    }));
  serverLog.info('ascom', 'ascom.list.done', `ASCOM 드라이버 ${devices.length}개 조회됨 (${ASCOM_TYPE[kind]})`, {
    kind,
    count: devices.length,
    progIds: devices.map((d) => d.progId),
  });
  return devices;
}

let chooserOpen = false;

/**
 * Opens the standard ASCOM Chooser dialog in its own short-lived process (it is modal
 * and can stay open for minutes); resolves the chosen ProgID or null.
 */
export async function chooseAscomDriver(kind: DeviceKind, current?: string): Promise<DeviceRef | null> {
  if (chooserOpen) throw new EquipmentError('ASCOM 선택창이 이미 열려 있습니다. 작업 표시줄에서 선택창을 찾아 닫아 주세요.', 'busy', 409);
  serverLog.info('ascom', 'ascom.choose.start', `ASCOM 선택창(Chooser) 열기 요청 (${ASCOM_TYPE[kind]})`, {
    kind,
    current: current || null,
  });
  const b = newBridge('native', 'chooser');
  chooserOpen = true;
  let progId: unknown;
  try {
    progId = await b.request('choose', { kind: ASCOM_TYPE[kind], progId: current || '' }, 10 * 60 * 1000);
  } finally {
    chooserOpen = false;
    b.stop();
  }
  if (!progId) {
    serverLog.info('ascom', 'ascom.choose.cancel', `ASCOM 선택창 취소됨 (${ASCOM_TYPE[kind]})`, { kind });
    return null;
  }
  serverLog.info('ascom', 'ascom.choose.selected', `ASCOM 드라이버 선택됨: ${progId}`, { kind, progId: String(progId) });
  return { id: `ascom:${progId}`, protocol: 'ascom', kind, name: String(progId), progId: String(progId) };
}

let handleSeq = 1;

export class ComTransport implements AscomTransport {
  private constructor(private b: PowerShellComBridge, private handle: string) {}

  static async create(progId: string): Promise<ComTransport> {
    const handle = `h${handleSeq++}`;
    const b = newBridge('native', progId);
    try {
      await b.request('create', { handle, progId }, 60000);
      return new ComTransport(b, handle);
    } catch (err) {
      b.stop();
      const msg = String((err as Error)?.message || '');
      // REGDB_E_CLASSNOTREG: typically a 32-bit only in-process driver
      if (!/80040154|class not registered|클래스가 등록되지/i.test(msg)) throw err;
      const b32 = newBridge('x86', progId);
      try {
        await b32.request('create', { handle, progId }, 60000);
      } catch (err32) {
        b32.stop();
        throw err32;
      }
      return new ComTransport(b32, handle);
    }
  }

  async get(name: string, params?: Array<[string, AscomParamValue]>) {
    if (params && params.length) return this.call(name, params);
    return this.b.request('get', { handle: this.handle, name });
  }

  async setProp(name: string, value: AscomParamValue) {
    await this.b.request('set', { handle: this.handle, name, value }, name === 'Connected' ? 90000 : 30000);
  }

  call(name: string, args: Array<[string, AscomParamValue]>) {
    // Synchronous COM methods (e.g. SlewToCoordinates) can block for a while.
    return this.b.request('call', { handle: this.handle, name, args: args.map(([, v]) => v) }, 5 * 60 * 1000);
  }

  async axisRates(axis: number) {
    const v = await this.b.request('axisrates', { handle: this.handle, axis });
    const arr: any[] = Array.isArray(v) ? v : v ? [v] : [];
    return arr.map((r) => ({ min: Number(r?.min) || 0, max: Number(r?.max) || 0 }));
  }

  async readImage(): Promise<RawFrame> {
    const file = path.join(os.tmpdir(), `noxchart-ascom-${this.handle}-${Date.now()}.bin`);
    try {
      const info = await this.b.request('image', { handle: this.handle, path: file }, 5 * 60 * 1000);
      const raw = fs.readFileSync(file);
      const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
      const type = String(info?.type || 'Int32');
      let data: RawFrame['data'];
      switch (type) {
        case 'Int16': data = Int32Array.from(new Int16Array(ab)); break;
        case 'UInt16': data = new Uint16Array(ab); break;
        case 'Double': data = new Float64Array(ab); break;
        case 'Single': data = new Float32Array(ab); break;
        case 'Byte': data = new Uint8Array(ab); break;
        case 'UInt32': data = Float64Array.from(new Uint32Array(ab)); break;
        default: data = new Int32Array(ab); break;
      }
      return { width: Number(info.width), height: Number(info.height), data, planes: Number(info.planes) || 1 };
    } finally {
      fs.rm(file, { force: true }, () => undefined);
    }
  }

  async close() {
    await this.b.request('release', { handle: this.handle }, 10000).catch(() => undefined);
    this.b.stop();
  }
}

export function stopAscomBridges() {
  for (const b of [...allBridges]) b.stop();
}
