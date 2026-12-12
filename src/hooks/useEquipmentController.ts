import { useCallback, useEffect, useRef, useState } from 'react';

/** Mirrors server/equipment/types.ts (kept separate: client bundle). */
export type EquipmentRole = 'mount' | 'camera' | 'finder' | 'focuser' | 'filterwheel';
export type EquipmentProtocol = 'alpaca' | 'ascom' | 'indi';
export type EquipmentDeviceKind = 'telescope' | 'camera' | 'focuser' | 'filterwheel';

export const ROLE_KIND: Record<EquipmentRole, EquipmentDeviceKind> = {
  mount: 'telescope',
  camera: 'camera',
  finder: 'camera',
  focuser: 'focuser',
  filterwheel: 'filterwheel',
};

export interface EquipmentDeviceRef {
  id: string;
  protocol: EquipmentProtocol;
  kind: EquipmentDeviceKind;
  name: string;
  host?: string;
  port?: number;
  deviceNumber?: number;
  progId?: string;
  indiDevice?: string;
  serverName?: string;
}

export interface EquipmentMountStatus {
  raHours: number | null;
  decDeg: number | null;
  altDeg: number | null;
  azDeg: number | null;
  tracking: boolean | null;
  slewing: boolean;
  atPark: boolean | null;
  canPark: boolean;
  canUnpark: boolean;
  canSync: boolean;
  canSetTracking: boolean;
  canMoveAxis: boolean;
  maxAxisRateDegPerSec: number | null;
  pierSide?: 'east' | 'west' | null;
  slewRateLabels?: string[];
}

export interface EquipmentCameraStatus {
  state: 'idle' | 'waiting' | 'exposing' | 'reading' | 'downloading' | 'error';
  ccdTempC: number | null;
  coolerOn: boolean | null;
  canSetCcdTemp: boolean;
  gain: number | null;
  gainMin: number | null;
  gainMax: number | null;
  gainNames?: string[];
  binX: number;
  maxBin: number;
  widthPx: number | null;
  heightPx: number | null;
  pixelSizeUm: number | null;
  exposureMinSec: number | null;
  exposureMaxSec: number | null;
  percentCompleted: number | null;
  canAbort: boolean;
}

export interface EquipmentFocuserStatus {
  position: number | null;
  isMoving: boolean;
  tempC: number | null;
  maxStep: number | null;
  absolute: boolean;
}

export interface EquipmentFilterStatus {
  names: string[];
  position: number;
}

export interface EquipmentExposureState {
  state: 'exposing' | 'downloading' | 'saving' | 'done' | 'error' | 'aborted';
  startedAt: number;
  durationSec: number;
  loop: boolean;
  frames: number;
  error: string | null;
}

export interface EquipmentLastImage {
  id: string;
  width: number;
  height: number;
  previewWidth: number;
  previewHeight: number;
  durationSec: number;
  light: boolean;
  at: number;
  savedPath: string | null;
}

export interface EquipmentRoleState {
  connected: boolean;
  device?: EquipmentDeviceRef;
  status?: unknown;
  error?: string | null;
  exposure?: EquipmentExposureState | null;
  lastImage?: EquipmentLastImage | null;
}

export interface EquipmentSnapshot {
  roles: Record<EquipmentRole, EquipmentRoleState>;
  platform: string;
  saveDir: string;
}

const EMPTY: EquipmentSnapshot = {
  roles: {
    mount: { connected: false },
    camera: { connected: false },
    finder: { connected: false },
    focuser: { connected: false },
    filterwheel: { connected: false },
  },
  platform: '',
  saveDir: '',
};

async function api<T = any>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined
    ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.error || `요청 실패 (${res.status})`);
  }
  return data as T;
}

const SAVED_KEY = 'noxchart_equipment_roles_v1';

export function loadSavedEquipmentRefs(): Partial<Record<EquipmentRole, EquipmentDeviceRef>> {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveRef(role: EquipmentRole, ref: EquipmentDeviceRef | null) {
  try {
    const cur = loadSavedEquipmentRefs();
    if (ref) cur[role] = ref;
    else delete cur[role];
    localStorage.setItem(SAVED_KEY, JSON.stringify(cur));
  } catch {
    // ignore storage errors
  }
}

export function useEquipmentController(active: boolean) {
  const [snapshot, setSnapshot] = useState<EquipmentSnapshot>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [previewVersion, setPreviewVersion] = useState<Record<string, string>>({});
  const anyConnected = Object.values(snapshot.roles).some((r) => r.connected);
  const timerRef = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const s = await api<EquipmentSnapshot & { ok: boolean }>('/api/equipment/state');
      setSnapshot({ roles: s.roles, platform: s.platform, saveDir: s.saveDir });
      setPreviewVersion((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const role of ['camera', 'finder'] as const) {
          const id = s.roles[role]?.lastImage?.id;
          if (id && prev[role] !== id) {
            next[role] = id;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    } catch {
      // server not ready yet; keep last snapshot
    }
  }, []);

  // Poll while the window is open, or in the background (slower) while anything is connected
  useEffect(() => {
    if (!active && !anyConnected) return;
    void refresh();
    const iv = window.setInterval(() => void refresh(), active ? 1000 : 3000);
    timerRef.current = iv;
    return () => window.clearInterval(iv);
  }, [active, anyConnected, refresh]);

  const run = useCallback(
    async <T,>(label: string, fn: () => Promise<T>, okText?: string): Promise<T | null> => {
      setBusy(label);
      setNotice(null);
      try {
        const out = await fn();
        if (okText) setNotice({ kind: 'info', text: okText });
        void refresh();
        return out;
      } catch (err) {
        setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
        return null;
      } finally {
        setBusy(null);
      }
    },
    [refresh]
  );

  const discover = useCallback(
    (protocol: EquipmentProtocol, opts: { host?: string; port?: number; kind?: EquipmentDeviceKind } = {}) =>
      run('discover', async () => {
        const r = await api<{ devices: EquipmentDeviceRef[]; errors?: string[] }>('/api/equipment/discover', { protocol, ...opts });
        if (r.errors?.length && !r.devices.length) throw new Error(r.errors.join(' / '));
        return r.devices;
      }),
    [run]
  );

  const chooseAscom = useCallback(
    (kind: EquipmentDeviceKind, progId?: string) =>
      run('choose', async () => (await api<{ device: EquipmentDeviceRef | null }>('/api/equipment/ascom/choose', { kind, progId })).device),
    [run]
  );

  const connect = useCallback(
    (role: EquipmentRole, device: EquipmentDeviceRef, site?: { latDeg: number; lonDeg: number; elevationM?: number }) =>
      run(`connect:${role}`, async () => {
        await api('/api/equipment/connect', { role, device, site });
        saveRef(role, device);
        return true;
      }, `${device.name} 연결됨`),
    [run]
  );

  const disconnect = useCallback(
    (role: EquipmentRole | 'all') =>
      run(`disconnect:${role}`, async () => {
        await api('/api/equipment/disconnect', { role });
        return true;
      }),
    [run]
  );

  const mount = useCallback(
    (action: 'goto' | 'sync' | 'abort' | 'tracking' | 'park' | 'unpark' | 'move', body: Record<string, unknown> = {}, okText?: string) =>
      run(`mount:${action}`, () => api(`/api/equipment/mount/${action}`, body), okText),
    [run]
  );

  /**
   * Direction-pad moves bypass the busy flag so press/release stay responsive, but are
   * strictly ordered: a "stop" can never overtake the "move" it follows. While a key is
   * held the move is re-sent every 3 s (the server stops the mount if that heartbeat ends).
   */
  const moveChainRef = useRef<Promise<void>>(Promise.resolve());
  const heartbeatRef = useRef<number | null>(null);
  const mountMove = useCallback((dir: 'N' | 'S' | 'E' | 'W' | null, speed: number) => {
    if (heartbeatRef.current !== null) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
    const send = () => {
      moveChainRef.current = moveChainRef.current.then(async () => {
        try {
          await api('/api/equipment/mount/move', { dir, speed });
        } catch (err) {
          setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
        }
      });
      return moveChainRef.current;
    };
    if (dir) heartbeatRef.current = window.setInterval(() => void send(), 3000);
    return send();
  }, []);

  useEffect(
    () => () => {
      if (heartbeatRef.current !== null) window.clearInterval(heartbeatRef.current);
    },
    []
  );

  const camera = useCallback(
    (role: 'camera' | 'finder', action: 'expose' | 'abort' | 'cooler', body: Record<string, unknown> = {}) =>
      run(`${role}:${action}`, () => api(`/api/equipment/camera/${role}/${action}`, body)),
    [run]
  );

  const focuser = useCallback(
    (action: 'move' | 'step' | 'halt', body: Record<string, unknown> = {}) =>
      run(`focuser:${action}`, () => api(`/api/equipment/focuser/${action}`, body)),
    [run]
  );

  const setFilter = useCallback(
    (index: number) => run('filter', () => api('/api/equipment/filterwheel/set', { index })),
    [run]
  );

  return {
    snapshot,
    busy,
    notice,
    setNotice,
    previewVersion,
    refresh,
    discover,
    chooseAscom,
    connect,
    disconnect,
    mount,
    mountMove,
    camera,
    focuser,
    setFilter,
  };
}

export type EquipmentController = ReturnType<typeof useEquipmentController>;
