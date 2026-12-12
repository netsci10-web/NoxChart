/**
 * Classic ASCOM (COM) drivers on Windows, without native Node modules:
 * a long-lived PowerShell process holds the COM objects and executes JSON-line
 * requests (create / get / set / call / image / chooser / registered list).
 *
 * In-process 32-bit-only drivers cannot load into 64-bit PowerShell, so a 32-bit
 * (SysWOW64) bridge is started on demand when a driver reports "class not registered".
 */
import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AscomParamValue, AscomTransport } from './ascomDevices.js';
import { DeviceKind, DeviceRef, EquipmentError, RawFrame } from './types.js';

const PS_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$objs = @{}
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
      'get' { $res = $objs[$req.handle].($req.name) }
      'set' { $objs[$req.handle].($req.name) = (ConvArg $req.value); $res = $true }
      'call' {
        $o = $objs[$req.handle]
        $m = $o.PSObject.Methods[$req.name]
        if ($m -eq $null) { throw "Method not found: $($req.name)" }
        $a = @()
        foreach ($x in @($req.args)) { $a += ,(ConvArg $x) }
        if ($a.Count -eq 0) { $res = $m.Invoke() } else { $res = $m.Invoke([object[]]$a) }
        if ($res -ne $null -and -not ($res -is [ValueType]) -and -not ($res -is [string])) { $res = $null }
      }
      'axisrates' {
        $r = $objs[$req.handle].AxisRates([int]$req.axis)
        $res = @()
        for ($i = 1; $i -le $r.Count; $i++) { $it = $r.Item($i); $res += @{ min = [double]$it.Minimum; max = [double]$it.Maximum } }
      }
      'image' {
        $arr = $objs[$req.handle].ImageArray
        $et = $arr.GetType().GetElementType()
        if (-not $et.IsPrimitive) { throw "Unsupported ImageArray element type: $($et.Name)" }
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

  constructor(private arch: Arch) {}

  private exe(): string {
    const root = process.env.SystemRoot || 'C:\\Windows';
    return this.arch === 'x86'
      ? path.join(root, 'SysWOW64', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      : path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    const scriptPath = path.join(os.tmpdir(), `noxchart-ascom-bridge-${this.arch}.ps1`);
    // UTF-8 BOM so Windows PowerShell 5.1 reads the script (and Korean text) correctly.
    fs.writeFileSync(scriptPath, '\ufeff' + PS_SCRIPT, 'utf8');
    this.ready = new Promise<void>((resolve, reject) => {
      const proc = spawn(this.exe(), ['-NoLogo', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.proc = proc;
      let started = false;
      const startTimer = setTimeout(() => {
        if (!started) reject(new EquipmentError('ASCOM 연결용 PowerShell이 시작되지 않았습니다.', 'ascom_bridge', 500));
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
            continue;
          }
          if (msg?.ready) {
            started = true;
            clearTimeout(startTimer);
            resolve();
            continue;
          }
          const p = this.pending.get(Number(msg?.id));
          if (!p) continue;
          this.pending.delete(Number(msg.id));
          clearTimeout(p.timer);
          if (msg.ok) p.resolve(msg.value);
          else p.reject(new EquipmentError(String(msg.error || 'ASCOM 오류'), 'ascom_error', 400));
        }
      });
      proc.stderr.on('data', () => undefined);
      const fail = (why: string) => {
        clearTimeout(startTimer);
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
      proc.on('exit', (code) => fail(`ASCOM 연결용 PowerShell이 종료되었습니다 (code ${code}).`));
    });
    return this.ready;
  }

  async request(op: string, payload: Record<string, unknown> = {}, timeoutMs = 30000): Promise<any> {
    await this.start();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new EquipmentError(`ASCOM 응답 시간 초과 (${op})`, 'timeout', 504));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.proc!.stdin.write(JSON.stringify({ id, op, ...payload }) + '\n');
    });
  }

  stop() {
    try {
      this.proc?.stdin.end();
      this.proc?.kill();
    } catch {
      // ignore
    }
    this.proc = null;
    this.ready = null;
  }
}

const bridges: Partial<Record<Arch, PowerShellComBridge>> = {};
function bridge(arch: Arch): PowerShellComBridge {
  if (process.platform !== 'win32') {
    throw new EquipmentError('ASCOM(COM) 드라이버는 Windows에서만 사용할 수 있습니다. 다른 OS에서는 Alpaca 또는 INDI를 사용하세요.', 'unsupported', 400);
  }
  return (bridges[arch] ??= new PowerShellComBridge(arch));
}

const ASCOM_TYPE: Record<DeviceKind, string> = {
  telescope: 'Telescope',
  camera: 'Camera',
  focuser: 'Focuser',
  filterwheel: 'FilterWheel',
};

export async function listAscomDrivers(kind: DeviceKind): Promise<DeviceRef[]> {
  const list = await bridge('native').request('list', { kind: ASCOM_TYPE[kind] }, 20000);
  const arr: any[] = Array.isArray(list) ? list : list ? [list] : [];
  return arr
    .filter((d) => d?.progId)
    .map((d) => ({
      id: `ascom:${d.progId}`,
      protocol: 'ascom' as const,
      kind,
      name: String(d.name || d.progId),
      progId: String(d.progId),
    }));
}

/** Opens the standard ASCOM Chooser dialog; resolves the chosen ProgID or null. */
export async function chooseAscomDriver(kind: DeviceKind, current?: string): Promise<DeviceRef | null> {
  const progId = await bridge('native').request('choose', { kind: ASCOM_TYPE[kind], progId: current || '' }, 10 * 60 * 1000);
  if (!progId) return null;
  return { id: `ascom:${progId}`, protocol: 'ascom', kind, name: String(progId), progId: String(progId) };
}

let handleSeq = 1;

export class ComTransport implements AscomTransport {
  private constructor(private b: PowerShellComBridge, private handle: string) {}

  static async create(progId: string): Promise<ComTransport> {
    const handle = `h${handleSeq++}`;
    try {
      const b = bridge('native');
      await b.request('create', { handle, progId }, 60000);
      return new ComTransport(b, handle);
    } catch (err) {
      const msg = String((err as Error)?.message || '');
      // REGDB_E_CLASSNOTREG: typically a 32-bit only in-process driver
      if (!/80040154|class not registered|클래스가 등록되지/i.test(msg)) throw err;
      const b32 = bridge('x86');
      await b32.request('create', { handle, progId }, 60000);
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
    await this.b.request('release', { handle: this.handle }).catch(() => undefined);
  }
}

export function stopAscomBridges() {
  for (const b of Object.values(bridges)) b?.stop();
}
