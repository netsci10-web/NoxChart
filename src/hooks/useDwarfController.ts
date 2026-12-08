import { useCallback, useEffect, useRef, useState } from 'react';

export type DwarfModelKey = 'dwarfmini' | 'dwarf3' | 'dwarf2';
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

export interface DwarfFilterOption {
  key: 'vis' | 'astro' | 'duo';
  label: string;
  index: number;
}

export interface DwarfTelemetrySnapshot {
  connectionState: DwarfConnectionState;
  host: string | null;
  deviceName: string | null;
  deviceId: number | null;
  modelKey: DwarfModelKey | null;
  modelName: string | null;
  filters: DwarfFilterOption[];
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

  calibrationState: number;
  calibrationAzi: number | null;
  calibrationAlt: number | null;
  autofocusState: number;
  gotoState: number;
  trackingState: number;
  captureState: number;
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

export interface DwarfSavedHost {
  id: string;
  host: string;
  label?: string;
  modelOverride?: 'auto' | DwarfModelKey;
  lastConnectedAt?: number;
}

export interface DwarfControllerPrefs {
  host: string;
  modelOverride: 'auto' | DwarfModelKey;
  exposure: string;
  gain: number;
  filterKey: 'vis' | 'astro' | 'duo';
  stackCount: number;
  savedHosts: DwarfSavedHost[];
}

const PREFS_KEY = 'noxchart_dwarf_prefs_v1';

const DEFAULT_PREFS: DwarfControllerPrefs = {
  host: '192.168.88.1',
  modelOverride: 'auto',
  exposure: '15',
  gain: 80,
  filterKey: 'astro',
  stackCount: 100,
  savedHosts: [],
};

const INITIAL_STATUS: DwarfTelemetrySnapshot = {
  connectionState: 'disconnected',
  host: null,
  deviceName: null,
  deviceId: null,
  modelKey: null,
  modelName: null,
  filters: [
    { key: 'astro', label: 'Astro 필터 (IR-Pass)', index: 1 },
    { key: 'duo', label: 'Duo-Band (듀오밴드)', index: 2 },
  ],
  exposures: [
    { index: 120, name: '1', seconds: 1 },
    { index: 129, name: '2', seconds: 2 },
    { index: 141, name: '5', seconds: 5 },
    { index: 150, name: '10', seconds: 10 },
    { index: 156, name: '15', seconds: 15 },
    { index: 159, name: '30', seconds: 30 },
    { index: 162, name: '60', seconds: 60 },
    { index: 163, name: '90', seconds: 90 },
    { index: 165, name: '120', seconds: 120 },
    { index: 168, name: '180', seconds: 180 },
  ],
  gains: [0, 2, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 180, 210, 240].map(
    (v) => ({ index: v, name: String(v), value: v })
  ),
  wideAstro: true,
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

function sanitizeSavedHosts(raw: unknown): DwarfSavedHost[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const list: DwarfSavedHost[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<DwarfSavedHost>;
    const host = typeof obj.host === 'string' ? obj.host.trim() : '';
    if (!host) continue;
    const key = host.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : undefined;
    const modelOverride =
      obj.modelOverride === 'dwarfmini' ||
      obj.modelOverride === 'dwarf3' ||
      obj.modelOverride === 'dwarf2' ||
      obj.modelOverride === 'auto'
        ? obj.modelOverride
        : undefined;
    list.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : `dwarf_host_${key}`,
      host,
      label,
      modelOverride,
      lastConnectedAt:
        typeof obj.lastConnectedAt === 'number' && Number.isFinite(obj.lastConnectedAt)
          ? obj.lastConnectedAt
          : undefined,
    });
  }
  return list.slice(0, 20);
}

function loadPrefs(): DwarfControllerPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<DwarfControllerPrefs>;
    return {
      host: typeof parsed.host === 'string' && parsed.host ? parsed.host : DEFAULT_PREFS.host,
      modelOverride:
        parsed.modelOverride === 'dwarfmini' ||
        parsed.modelOverride === 'dwarf3' ||
        parsed.modelOverride === 'dwarf2' ||
        parsed.modelOverride === 'auto'
          ? parsed.modelOverride
          : 'auto',
      exposure:
        typeof parsed.exposure === 'string' && parsed.exposure
          ? parsed.exposure
          : DEFAULT_PREFS.exposure,
      gain: Number.isFinite(parsed.gain) ? Number(parsed.gain) : DEFAULT_PREFS.gain,
      filterKey:
        parsed.filterKey === 'vis' || parsed.filterKey === 'astro' || parsed.filterKey === 'duo'
          ? parsed.filterKey
          : DEFAULT_PREFS.filterKey,
      stackCount:
        Number.isFinite(parsed.stackCount) && Number(parsed.stackCount) >= 1
          ? Math.min(999, Math.round(Number(parsed.stackCount)))
          : DEFAULT_PREFS.stackCount,
      savedHosts: sanitizeSavedHosts(parsed.savedHosts),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function useDwarfController(listenLive: boolean) {
  const [status, setStatus] = useState<DwarfTelemetrySnapshot>(INITIAL_STATUS);
  const [prefs, setPrefs] = useState<DwarfControllerPrefs>(loadPrefs);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );
  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [prefs]);

  const refreshStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/dwarf/status');
      if (!resp.ok) return;
      const data = (await resp.json()) as { status?: DwarfTelemetrySnapshot };
      if (data.status) {
        setStatus(data.status);
      }
    } catch {
      // ignore network error on background poll
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const shouldSubscribeSse =
    listenLive ||
    status.connectionState === 'connected' ||
    status.connectionState === 'connecting';

  useEffect(() => {
    if (!shouldSubscribeSse) {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      return;
    }

    const es = new EventSource('/api/dwarf/events');
    eventSourceRef.current = es;
    const onStatusEvent = (ev: MessageEvent) => {
      try {
        const next = JSON.parse(ev.data) as DwarfTelemetrySnapshot;
        setStatus(next);
      } catch {
        // ignore parse errors
      }
    };
    es.addEventListener('status', onStatusEvent);
    return () => {
      es.removeEventListener('status', onStatusEvent);
      es.close();
      if (eventSourceRef.current === es) {
        eventSourceRef.current = null;
      }
    };
  }, [shouldSubscribeSse]);

  const callApi = useCallback(
    async <T extends { ok?: boolean; status?: DwarfTelemetrySnapshot; error?: string }>(
      actionName: string,
      url: string,
      options?: RequestInit
    ): Promise<T | null> => {
      setBusyAction(actionName);
      setActionNotice(null);
      try {
        const resp = await fetch(url, {
          headers: { 'Content-Type': 'application/json' },
          ...options,
        });
        const data = (await resp.json().catch(() => ({}))) as T;
        if (data.status) {
          setStatus(data.status);
        }
        if (!resp.ok || data.error) {
          const msg = data.error || `요청 실패 (${resp.status})`;
          setActionNotice({ type: 'error', text: msg });
          return null;
        }
        return data;
      } catch {
        setActionNotice({
          type: 'error',
          text: 'NoxChart 로컬 제어 서버와 통신할 수 없습니다.',
        });
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    []
  );

  const saveHost = useCallback(
    (
      hostOverride?: string,
      label?: string,
      modelOverride?: 'auto' | DwarfModelKey
    ): boolean => {
      const targetHost = (hostOverride ?? prefs.host).trim();
      if (!targetHost) {
        setActionNotice({ type: 'error', text: '저장할 망원경 IP 주소를 입력하세요.' });
        return false;
      }
      const cleanLabel = label?.trim() || undefined;
      const chosenModel = modelOverride ?? prefs.modelOverride;
      setPrefs((prev) => {
        const key = targetHost.toLowerCase();
        const existingIdx = prev.savedHosts.findIndex((h) => h.host.toLowerCase() === key);
        const nextList = [...prev.savedHosts];
        if (existingIdx >= 0) {
          nextList[existingIdx] = {
            ...nextList[existingIdx],
            host: targetHost,
            label: cleanLabel ?? nextList[existingIdx].label,
            modelOverride: chosenModel,
          };
        } else {
          nextList.unshift({
            id: `dwarf_host_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            host: targetHost,
            label: cleanLabel,
            modelOverride: chosenModel,
          });
        }
        return {
          ...prev,
          host: targetHost,
          modelOverride: chosenModel,
          savedHosts: nextList.slice(0, 20),
        };
      });
      setActionNotice({
        type: 'ok',
        text: cleanLabel
          ? `망원경 IP를 저장했습니다: ${cleanLabel} (${targetHost})`
          : `망원경 IP를 저장했습니다 (${targetHost})`,
      });
      return true;
    },
    [prefs.host, prefs.modelOverride]
  );

  const selectSavedHost = useCallback((entry: DwarfSavedHost) => {
    setPrefs((prev) => ({
      ...prev,
      host: entry.host,
      modelOverride: entry.modelOverride ?? prev.modelOverride,
    }));
  }, []);

  const removeSavedHost = useCallback((idOrHost: string) => {
    setPrefs((prev) => ({
      ...prev,
      savedHosts: prev.savedHosts.filter(
        (h) => h.id !== idOrHost && h.host.toLowerCase() !== idOrHost.toLowerCase()
      ),
    }));
  }, []);

  const connect = useCallback(
    async (hostOverride?: string, modelOverride?: 'auto' | DwarfModelKey) => {
      const targetHost = (hostOverride ?? prefs.host).trim();
      const targetModel = modelOverride ?? prefs.modelOverride;
      const res = await callApi('connect', '/api/dwarf/connect', {
        method: 'POST',
        body: JSON.stringify({
          host: targetHost,
          modelOverride: targetModel === 'auto' ? undefined : targetModel,
        }),
      });
      if (res?.ok) {
        const detectedModelKey = res.status?.modelKey ?? undefined;
        const detectedLabel = res.status?.modelName || undefined;
        setPrefs((prev) => {
          const key = targetHost.toLowerCase();
          const idx = prev.savedHosts.findIndex((h) => h.host.toLowerCase() === key);
          const nextList = [...prev.savedHosts];
          if (idx >= 0) {
            nextList[idx] = {
              ...nextList[idx],
              lastConnectedAt: Date.now(),
              label: nextList[idx].label || detectedLabel,
              modelOverride: nextList[idx].modelOverride ?? detectedModelKey ?? targetModel,
            };
          } else if (targetHost !== '192.168.88.1' && targetHost !== '127.0.0.1') {
            nextList.unshift({
              id: `dwarf_host_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              host: targetHost,
              label: detectedLabel,
              modelOverride: targetModel !== 'auto' ? targetModel : detectedModelKey,
              lastConnectedAt: Date.now(),
            });
          }
          return {
            ...prev,
            host: targetHost,
            savedHosts: nextList.slice(0, 20),
          };
        });
        setActionNotice({
          type: 'ok',
          text: `${res.status?.modelName || 'DWARF'} 연결 완료 (${targetHost})`,
        });
      }
      return Boolean(res?.ok);
    },
    [callApi, prefs.host, prefs.modelOverride]
  );

  const disconnect = useCallback(async () => {
    const res = await callApi('disconnect', '/api/dwarf/disconnect', { method: 'POST' });
    if (res?.ok) {
      setActionNotice({ type: 'ok', text: '망원경 연결을 해제했습니다.' });
    }
    return Boolean(res?.ok);
  }, [callApi]);

  const prepare = useCallback(
    async (lat: number, lon: number) => {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const res = await callApi('prepare', '/api/dwarf/prepare', {
        method: 'POST',
        body: JSON.stringify({ lat, lon, timezone }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: '관측지·시간 동기화 및 천문 모드 진입이 완료되었습니다.',
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const startCalibration = useCallback(async () => {
    const res = await callApi('calibrate', '/api/dwarf/calibrate/start', { method: 'POST' });
    if (res?.ok) {
      setActionNotice({ type: 'ok', text: '천문 캘리브레이션(별 정렬)을 시작했습니다.' });
    }
    return Boolean(res?.ok);
  }, [callApi]);

  const stopCalibration = useCallback(async () => {
    return Boolean(await callApi('calibrateStop', '/api/dwarf/calibrate/stop', { method: 'POST' }));
  }, [callApi]);

  const runAutofocus = useCallback(
    async (fast: boolean) => {
      const res = await callApi(fast ? 'afFast' : 'afSlow', '/api/dwarf/autofocus', {
        method: 'POST',
        body: JSON.stringify({ fast }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: fast ? '빠른 무한대 자동 초점(Fast AF) 전송됨' : '정밀 자동 초점(Slow AF) 시작됨',
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const stopAutofocus = useCallback(async () => {
    return Boolean(await callApi('afStop', '/api/dwarf/autofocus/stop', { method: 'POST' }));
  }, [callApi]);

  const gotoTarget = useCallback(
    async (payload: {
      name: string;
      raHours: number;
      decDeg: number;
      solarSystemId?: string;
      lat?: number;
      lon?: number;
      gotoOnly?: boolean;
    }) => {
      const res = await callApi('goto', '/api/dwarf/goto', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: `${payload.name} 방향으로 DWARF GoTo 명령을 전송했습니다.`,
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const stopGoto = useCallback(async () => {
    return Boolean(await callApi('gotoStop', '/api/dwarf/goto/stop', { method: 'POST' }));
  }, [callApi]);

  const applyCaptureParams = useCallback(
    async (override?: {
      exposure?: string;
      gain?: number;
      filterKey?: string;
      stackCount?: number;
    }) => {
      const res = await callApi('params', '/api/dwarf/capture/params', {
        method: 'POST',
        body: JSON.stringify({
          exposure: override?.exposure ?? prefs.exposure,
          gain: override?.gain ?? prefs.gain,
          filterKey: override?.filterKey ?? prefs.filterKey,
          stackCount: override?.stackCount ?? prefs.stackCount,
        }),
      });
      if (res?.ok) {
        setActionNotice({ type: 'ok', text: '촬영 노출·게인·필터 설정을 적용했습니다.' });
      }
      return Boolean(res?.ok);
    },
    [callApi, prefs.exposure, prefs.filterKey, prefs.gain, prefs.stackCount]
  );

  const startCapture = useCallback(
    async (filterKey?: string) => {
      const res = await callApi('captureStart', '/api/dwarf/capture/start', {
        method: 'POST',
        body: JSON.stringify({ filterKey: filterKey ?? prefs.filterKey }),
      });
      if (res?.ok) {
        setActionNotice({ type: 'ok', text: '라이브 스태킹 촬영을 시작했습니다.' });
      }
      return Boolean(res?.ok);
    },
    [callApi, prefs.filterKey]
  );

  const stopCapture = useCallback(async () => {
    const res = await callApi('captureStop', '/api/dwarf/capture/stop', { method: 'POST' });
    if (res?.ok) {
      setActionNotice({ type: 'ok', text: '촬영 중지 명령을 전송했습니다.' });
    }
    return Boolean(res?.ok);
  }, [callApi]);

  const listDarks = useCallback(
    async (wide = false) => {
      return Boolean(
        await callApi('darkList', `/api/dwarf/dark/list?wide=${wide ? '1' : '0'}`, {
          method: 'GET',
        })
      );
    },
    [callApi]
  );

  const startDark = useCallback(
    async (params: { exposure: string; gain: number; frames: number; wide?: boolean }) => {
      const res = await callApi('darkStart', '/api/dwarf/dark/start', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      if (res?.ok) {
        setActionNotice({ type: 'ok', text: '다크프레임 촬영을 시작했습니다.' });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const motorAction = useCallback(
    async (
      endpoint: 'position' | 'reset' | 'zenith' | 'close' | 'stop' | 'move' | 'joystick',
      body?: Record<string, unknown>
    ) => {
      return Boolean(
        await callApi(`motor_${endpoint}`, `/api/dwarf/motor/${endpoint}`, {
          method: 'POST',
          body: body ? JSON.stringify(body) : undefined,
        })
      );
    },
    [callApi]
  );

  return {
    status,
    prefs,
    setPrefs,
    busyAction,
    actionNotice,
    setActionNotice,
    refreshStatus,
    connect,
    disconnect,
    prepare,
    startCalibration,
    stopCalibration,
    runAutofocus,
    stopAutofocus,
    gotoTarget,
    stopGoto,
    applyCaptureParams,
    startCapture,
    stopCapture,
    listDarks,
    startDark,
    motorAction,
    saveHost,
    selectSavedHost,
    removeSavedHost,
  };
}

export type DwarfControllerHandle = ReturnType<typeof useDwarfController>;

