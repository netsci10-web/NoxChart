import { useCallback, useEffect, useRef, useState } from 'react';

export type DwarfModelKey = 'dwarfmini' | 'dwarf3' | 'dwarf2';
export type DwarfShootingModeKey =
  | 'general'
  | 'deep_sky'
  | 'solar_system'
  | 'milky_way'
  | 'star_trails';
export type DwarfGeneralSubMode = 'photo' | 'burst' | 'video' | 'timelapse';
export type DwarfExposureMode = 'auto' | 'manual';
export type DwarfGeneralShootAction =
  | 'photo'
  | 'burst_start'
  | 'burst_stop'
  | 'record_start'
  | 'record_stop'
  | 'timelapse_start'
  | 'timelapse_stop';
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

declare global {
  interface Window {
    noxchartDesktop?: {
      isElectron?: boolean;
      platform?: string;
      pickDirectory?: (defaultPath?: string) => Promise<string | null>;
    };
  }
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
}

export interface DwarfSavedPhotoFile {
  fileName: string;
  sizeBytes: number;
  savedAt: number;
}

export interface DwarfDirBrowseResult {
  currentPath: string;
  parentPath: string | null;
  defaultDir: string;
  folders: Array<{ name: string; fullPath: string }>;
  shortcuts: Array<{ label: string; path: string }>;
  roots: string[];
}

export interface DwarfTelemetrySnapshot {
  connectionState: DwarfConnectionState;
  isSimulated: boolean;
  host: string | null;
  deviceName: string | null;
  deviceId: number | null;
  modelKey: DwarfModelKey | null;
  modelName: string | null;
  fovWidthDeg: number | null;
  fovHeightDeg: number | null;
  wideFovWidthDeg?: number | null;
  wideFovHeightDeg?: number | null;
  filters: DwarfFilterOption[];
  exposures: Array<{ index: number; name: string; seconds: number }>;
  gains: Array<{ index: number; name: string; value: number }>;
  wideExposures: Array<{ index: number; name: string; seconds: number }>;
  wideGains: Array<{ index: number; name: string; value: number }>;
  wideAstro: boolean;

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
  pointingSource: 'sim' | 'goto' | 'motor' | 'sync' | 'fallback' | 'unknown' | null;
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

  calibrationState: number;
  calibrationAzi: number | null;
  calibrationAlt: number | null;
  eqSolvingState: number;
  eqAziErrDeg: number | null;
  eqAltErrDeg: number | null;
  autofocusState: number;
  gotoState: number;
  oneClickGotoActive: boolean;
  oneClickGotoPhase: string | null;
  trackingState: number;
  captureState: number;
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
  teleExpMode: DwarfExposureMode;
  gain: number;
  filterKey: 'vis' | 'astro' | 'duo';
  stackCount: number;
  binning: '1x1' | '2x2';
  stackFormat: 'fits' | 'tiff';
  wideExposure: string;
  wideExpMode: DwarfExposureMode;
  wideGain: number;
  wideStackCount: number;
  activeCameraChannel: 'tele' | 'wide';
  shootingMode: DwarfShootingModeKey;
  generalSubMode: DwarfGeneralSubMode;
  starTrailDurationMin: number;
  timelapseIntervalSec: number;
  timelapseCount: number;
  expModeDefaultV2?: boolean;
  savedHosts: DwarfSavedHost[];
}

const PREFS_KEY = 'noxchart_dwarf_prefs_v1';

const DEFAULT_PREFS: DwarfControllerPrefs = {
  host: '192.168.88.1',
  modelOverride: 'auto',
  exposure: '1',
  teleExpMode: 'auto',
  gain: 120,
  filterKey: 'astro',
  stackCount: 100,
  binning: '1x1',
  stackFormat: 'fits',
  wideExposure: '1/30',
  wideExpMode: 'auto',
  wideGain: 120,
  wideStackCount: 10,
  activeCameraChannel: 'tele',
  shootingMode: 'deep_sky',
  generalSubMode: 'photo',
  starTrailDurationMin: 120,
  timelapseIntervalSec: 5,
  timelapseCount: 100,
  expModeDefaultV2: true,
  savedHosts: [],
};

const DEFAULT_TELE_EXPOSURES: Array<{ index: number; name: string; seconds: number }> = [
  { index: 0, name: '1/10000', seconds: 0.0001 },
  { index: 24, name: '1/1000', seconds: 0.001 },
  { index: 48, name: '1/250', seconds: 0.004 },
  { index: 60, name: '1/100', seconds: 0.01 },
  { index: 66, name: '1/60', seconds: 1 / 60 },
  { index: 75, name: '1/30', seconds: 1 / 30 },
  { index: 84, name: '1/15', seconds: 1 / 15 },
  { index: 90, name: '1/10', seconds: 0.1 },
  { index: 93, name: '1/8', seconds: 0.125 },
  { index: 96, name: '1/6', seconds: 1 / 6 },
  { index: 102, name: '1/4', seconds: 0.25 },
  { index: 105, name: '1/3', seconds: 1 / 3 },
  { index: 111, name: '0.5', seconds: 0.5 },
  { index: 120, name: '1', seconds: 1 },
  { index: 129, name: '2', seconds: 2 },
  { index: 135, name: '3', seconds: 3 },
  { index: 141, name: '5', seconds: 5 },
  { index: 147, name: '8', seconds: 8 },
  { index: 150, name: '10', seconds: 10 },
  { index: 156, name: '15', seconds: 15 },
  { index: 159, name: '30', seconds: 30 },
  { index: 162, name: '60', seconds: 60 },
  { index: 163, name: '90', seconds: 90 },
  { index: 165, name: '120', seconds: 120 },
  { index: 168, name: '180', seconds: 180 },
];

const DEFAULT_WIDE_EXPOSURES: Array<{ index: number; name: string; seconds: number }> =
  DEFAULT_TELE_EXPOSURES.filter((e) => e.seconds <= 30);

const DEFAULT_GAINS: Array<{ index: number; name: string; value: number }> = [
  0, 2, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 130, 150, 180, 210, 240,
].map((v) => ({ index: v, name: String(v), value: v }));

const INITIAL_STATUS: DwarfTelemetrySnapshot = {
  connectionState: 'disconnected',
  isSimulated: false,
  host: null,
  deviceName: null,
  deviceId: null,
  modelKey: null,
  modelName: null,
  fovWidthDeg: null,
  fovHeightDeg: null,
  wideFovWidthDeg: null,
  wideFovHeightDeg: null,
  filters: [
    { key: 'astro', label: 'Astro 필터 (IR-Pass)', index: 1 },
    { key: 'duo', label: 'Duo-Band (듀오밴드)', index: 2 },
  ],
  exposures: DEFAULT_TELE_EXPOSURES,
  gains: DEFAULT_GAINS,
  wideExposures: DEFAULT_WIDE_EXPOSURES,
  wideGains: DEFAULT_GAINS,
  wideAstro: true,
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
  pointingSource: null,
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
    const migratedExpDefault = parsed.expModeDefaultV2 === true;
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
      teleExpMode: migratedExpDefault
        ? parsed.teleExpMode === 'manual'
          ? 'manual'
          : 'auto'
        : 'auto',
      gain: Number.isFinite(parsed.gain) ? Number(parsed.gain) : DEFAULT_PREFS.gain,
      filterKey:
        parsed.filterKey === 'vis' || parsed.filterKey === 'astro' || parsed.filterKey === 'duo'
          ? parsed.filterKey
          : DEFAULT_PREFS.filterKey,
      stackCount:
        Number.isFinite(parsed.stackCount) && Number(parsed.stackCount) >= 1
          ? Math.min(999, Math.round(Number(parsed.stackCount)))
          : DEFAULT_PREFS.stackCount,
      binning: parsed.binning === '2x2' ? '2x2' : '1x1',
      stackFormat: parsed.stackFormat === 'tiff' ? 'tiff' : 'fits',
      wideExposure:
        typeof parsed.wideExposure === 'string' && parsed.wideExposure
          ? parsed.wideExposure
          : DEFAULT_PREFS.wideExposure,
      wideExpMode: migratedExpDefault
        ? parsed.wideExpMode === 'manual'
          ? 'manual'
          : 'auto'
        : 'auto',
      wideGain: Number.isFinite(parsed.wideGain) ? Number(parsed.wideGain) : DEFAULT_PREFS.wideGain,
      wideStackCount:
        Number.isFinite(parsed.wideStackCount) && Number(parsed.wideStackCount) >= 1
          ? Math.min(999, Math.round(Number(parsed.wideStackCount)))
          : DEFAULT_PREFS.wideStackCount,
      activeCameraChannel: parsed.activeCameraChannel === 'wide' ? 'wide' : 'tele',
      shootingMode:
        parsed.shootingMode === 'general' ||
        parsed.shootingMode === 'deep_sky' ||
        parsed.shootingMode === 'solar_system' ||
        parsed.shootingMode === 'milky_way' ||
        parsed.shootingMode === 'star_trails'
          ? parsed.shootingMode
          : DEFAULT_PREFS.shootingMode,
      generalSubMode:
        parsed.generalSubMode === 'photo' ||
        parsed.generalSubMode === 'burst' ||
        parsed.generalSubMode === 'video' ||
        parsed.generalSubMode === 'timelapse'
          ? parsed.generalSubMode
          : DEFAULT_PREFS.generalSubMode,
      starTrailDurationMin:
        Number.isFinite(parsed.starTrailDurationMin) && Number(parsed.starTrailDurationMin) >= 10
          ? Math.min(480, Math.round(Number(parsed.starTrailDurationMin)))
          : DEFAULT_PREFS.starTrailDurationMin,
      timelapseIntervalSec:
        Number.isFinite(parsed.timelapseIntervalSec) && Number(parsed.timelapseIntervalSec) >= 1
          ? Math.min(300, Math.round(Number(parsed.timelapseIntervalSec)))
          : DEFAULT_PREFS.timelapseIntervalSec,
      timelapseCount:
        Number.isFinite(parsed.timelapseCount) && Number(parsed.timelapseCount) >= 1
          ? Math.min(999, Math.round(Number(parsed.timelapseCount)))
          : DEFAULT_PREFS.timelapseCount,
      expModeDefaultV2: true,
      savedHosts: sanitizeSavedHosts(parsed.savedHosts),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export interface DwarfConnectContextCoords {
  lat: number;
  lon: number;
  fallbackRaHours?: number;
  fallbackDecDeg?: number;
}

export function useDwarfController(
  listenLive: boolean,
  connectContext?: DwarfConnectContextCoords
) {
  const [status, setStatus] = useState<DwarfTelemetrySnapshot>(INITIAL_STATUS);
  const [prefs, setPrefs] = useState<DwarfControllerPrefs>(loadPrefs);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );
  const [photoSaveDir, setPhotoSaveDir] = useState<string>('');
  const [defaultPhotoSaveDir, setDefaultPhotoSaveDir] = useState<string>('');
  const [folderPickerOpen, setFolderPickerOpen] = useState<boolean>(false);
  const [savedPhotos, setSavedPhotos] = useState<DwarfSavedPhotoFile[]>([]);
  const [albumItems, setAlbumItems] = useState<DwarfAlbumItem[]>([]);
  const [teleRefreshToken, setTeleRefreshToken] = useState<number>(0);
  const [wideRefreshToken, setWideRefreshToken] = useState<number>(0);
  const streamRefreshToken = teleRefreshToken + wideRefreshToken;
  const eventSourceRef = useRef<EventSource | null>(null);
  const busyCountRef = useRef(0);
  const joystickInFlightRef = useRef<boolean>(false);
  const joystickNextCmdRef = useRef<
    { type: 'start'; angleDeg: number; length: number } | { type: 'stop' } | null
  >(null);
  const focusInFlightRef = useRef<boolean>(false);
  const focusNextCmdRef = useRef<
    { type: 'start'; direction: 'near' | 'far'; speed: number } | { type: 'stop' } | null
  >(null);
  const connectContextRef = useRef<DwarfConnectContextCoords | undefined>(connectContext);
  connectContextRef.current = connectContext;

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [prefs]);

  // Keep Tele & Wide preferences clamped within the currently connected model's valid parameter ranges
  useEffect(() => {
    const teleExps = status.exposures ?? [];
    const teleGains = status.gains ?? [];
    const wideExps = status.wideExposures ?? [];
    const wideGains = status.wideGains ?? [];
    const filters = status.filters ?? [];

    setPrefs((prev) => {
      let changed = false;
      let nextExposure = prev.exposure;
      let nextGain = prev.gain;
      let nextFilter = prev.filterKey;
      let nextWideExposure = prev.wideExposure;
      let nextWideGain = prev.wideGain;

      if (teleExps.length > 0 && !teleExps.some((e) => e.name === prev.exposure)) {
        nextExposure =
          teleExps.find((e) => e.name === '1')?.name ??
          teleExps[teleExps.length - 1].name;
        changed = true;
      }
      if (teleGains.length > 0 && !teleGains.some((g) => g.value === prev.gain)) {
        const nearest = teleGains.reduce((best, cur) =>
          Math.abs(cur.value - prev.gain) < Math.abs(best.value - prev.gain) ? cur : best
        );
        nextGain = nearest.value;
        changed = true;
      }
      if (filters.length > 0 && !filters.some((f) => f.key === prev.filterKey)) {
        nextFilter = filters[0].key;
        changed = true;
      }
      if (wideExps.length > 0 && !wideExps.some((e) => e.name === prev.wideExposure)) {
        nextWideExposure =
          wideExps.find((e) => e.name === '1/30')?.name ??
          wideExps.find((e) => e.name === '1')?.name ??
          wideExps[wideExps.length - 1].name;
        changed = true;
      }
      if (wideGains.length > 0 && !wideGains.some((g) => g.value === prev.wideGain)) {
        const nearest = wideGains.reduce((best, cur) =>
          Math.abs(cur.value - prev.wideGain) < Math.abs(best.value - prev.wideGain) ? cur : best
        );
        nextWideGain = nearest.value;
        changed = true;
      }

      if (!changed) return prev;
      return {
        ...prev,
        exposure: nextExposure,
        gain: nextGain,
        filterKey: nextFilter,
        wideExposure: nextWideExposure,
        wideGain: nextWideGain,
      };
    });
  }, [status.modelKey, status.exposures, status.gains, status.wideExposures, status.wideGains, status.filters]);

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

  const refreshPhotoSaveDir = useCallback(async () => {
    try {
      const resp = await fetch('/api/dwarf/storage-dir');
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        photoSaveDir?: string;
        defaultDir?: string;
        files?: DwarfSavedPhotoFile[];
      };
      if (typeof data.photoSaveDir === 'string') setPhotoSaveDir(data.photoSaveDir);
      if (typeof data.defaultDir === 'string') setDefaultPhotoSaveDir(data.defaultDir);
      if (Array.isArray(data.files)) setSavedPhotos(data.files);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    void refreshPhotoSaveDir();
  }, [refreshStatus, refreshPhotoSaveDir]);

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
      busyCountRef.current += 1;
      setBusyAction(actionName);
      setActionNotice(null);
      // Upper bound so a hung request can never leave every control disabled (busyAction).
      // The slowest server call is a full motor reset (2 × 90 s).
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 200000);
      try {
        const resp = await fetch(url, {
          headers: { 'Content-Type': 'application/json' },
          ...options,
          signal: options?.signal ?? controller.signal,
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
          text: controller.signal.aborted
            ? '망원경 제어 요청 응답 시간이 초과되었습니다.'
            : 'NoxChart 로컬 제어 서버와 통신할 수 없습니다.',
        });
        return null;
      } finally {
        window.clearTimeout(timeoutId);
        busyCountRef.current = Math.max(0, busyCountRef.current - 1);
        // With overlapping actions, the first one to finish used to clear busyAction while
        // the other was still running. Only clear once nothing is in flight.
        if (busyCountRef.current === 0) {
          setBusyAction(null);
        }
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
    async (
      hostOverride?: string,
      modelOverride?: 'auto' | DwarfModelKey,
      coordsOverride?: Partial<DwarfConnectContextCoords>
    ) => {
      const targetHost = (hostOverride ?? prefs.host).trim();
      const targetModel = modelOverride ?? prefs.modelOverride;
      const ctx = connectContextRef.current;
      const lat = coordsOverride?.lat ?? ctx?.lat;
      const lon = coordsOverride?.lon ?? ctx?.lon;
      const fallbackRaHours = coordsOverride?.fallbackRaHours ?? ctx?.fallbackRaHours;
      const fallbackDecDeg = coordsOverride?.fallbackDecDeg ?? ctx?.fallbackDecDeg;
      const res = await callApi('connect', '/api/dwarf/connect', {
        method: 'POST',
        body: JSON.stringify({
          host: targetHost,
          modelOverride: targetModel === 'auto' ? undefined : targetModel,
          lat,
          lon,
          fallbackRaHours,
          fallbackDecDeg,
          teleParams: {
            exposure: prefs.exposure,
            expMode: prefs.teleExpMode,
            gain: prefs.gain,
            filterKey: prefs.filterKey,
            stackCount: prefs.stackCount,
            binning: prefs.binning,
            stackFormat: prefs.stackFormat,
          },
          wideParams: {
            exposure: prefs.wideExposure,
            expMode: prefs.wideExpMode,
            gain: prefs.wideGain,
            stackCount: prefs.wideStackCount,
          },
        }),
      });
      if (res?.ok) {
        const detectedModelKey = res.status?.modelKey ?? undefined;
        const detectedLabel = res.status?.modelName || undefined;
        setTeleRefreshToken((t) => t + 1);
        setWideRefreshToken((t) => t + 1);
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
          text: `${res.status?.modelName || 'DWARF'} 연결 완료 (${targetHost}) — 망원·광각 파라미터 자동 적용`,
        });
      }
      return Boolean(res?.ok);
    },
    [
      callApi,
      prefs.host,
      prefs.modelOverride,
      prefs.exposure,
      prefs.teleExpMode,
      prefs.gain,
      prefs.filterKey,
      prefs.stackCount,
      prefs.binning,
      prefs.stackFormat,
      prefs.wideExposure,
      prefs.wideExpMode,
      prefs.wideGain,
      prefs.wideStackCount,
    ]
  );

  const connectSimulator = useCallback(
    async (
      modelOverride?: 'auto' | DwarfModelKey,
      coordsOverride?: Partial<DwarfConnectContextCoords>
    ) => {
      const chosen = modelOverride ?? prefs.modelOverride;
      const effectiveModel: DwarfModelKey = chosen === 'auto' ? 'dwarfmini' : chosen;
      const ctx = connectContextRef.current;
      const lat = coordsOverride?.lat ?? ctx?.lat;
      const lon = coordsOverride?.lon ?? ctx?.lon;
      const fallbackRaHours = coordsOverride?.fallbackRaHours ?? ctx?.fallbackRaHours;
      const fallbackDecDeg = coordsOverride?.fallbackDecDeg ?? ctx?.fallbackDecDeg;
      const res = await callApi('connect', '/api/dwarf/connect', {
        method: 'POST',
        body: JSON.stringify({
          host: 'sim',
          simulate: true,
          modelOverride: effectiveModel,
          lat,
          lon,
          fallbackRaHours,
          fallbackDecDeg,
          teleParams: {
            exposure: prefs.exposure,
            expMode: prefs.teleExpMode,
            gain: prefs.gain,
            filterKey: prefs.filterKey,
            stackCount: prefs.stackCount,
            binning: prefs.binning,
            stackFormat: prefs.stackFormat,
          },
          wideParams: {
            exposure: prefs.wideExposure,
            expMode: prefs.wideExpMode,
            gain: prefs.wideGain,
            stackCount: prefs.wideStackCount,
          },
        }),
      });
      if (res?.ok) {
        setTeleRefreshToken((t) => t + 1);
        setWideRefreshToken((t) => t + 1);
        setActionNotice({
          type: 'ok',
          text: `${res.status?.modelName || 'DWARF'} 시뮬레이션 모드로 연결했습니다.`,
        });
      }
      return Boolean(res?.ok);
    },
    [
      callApi,
      prefs.modelOverride,
      prefs.exposure,
      prefs.teleExpMode,
      prefs.gain,
      prefs.filterKey,
      prefs.stackCount,
      prefs.binning,
      prefs.stackFormat,
      prefs.wideExposure,
      prefs.wideExpMode,
      prefs.wideGain,
      prefs.wideStackCount,
    ]
  );

  const disconnect = useCallback(async () => {
    const res = await callApi('disconnect', '/api/dwarf/disconnect', { method: 'POST' });
    if (res?.ok) {
      setActionNotice({ type: 'ok', text: '망원경 연결을 해제했습니다.' });
    }
    return Boolean(res?.ok);
  }, [callApi]);

  const reconnect = useCallback(async () => {
    const ctx = connectContextRef.current;
    const isSim = status.isSimulated;
    const targetHost = isSim ? 'sim' : (status.host || prefs.host || '').trim();
    const targetModel = prefs.modelOverride === 'auto' ? undefined : prefs.modelOverride;
    const res = await callApi('reconnect', '/api/dwarf/reconnect', {
      method: 'POST',
      body: JSON.stringify({
        host: targetHost || undefined,
        modelOverride: targetModel,
        simulate: isSim ? true : undefined,
        lat: ctx?.lat,
        lon: ctx?.lon,
        fallbackRaHours: ctx?.fallbackRaHours,
        fallbackDecDeg: ctx?.fallbackDecDeg,
        teleParams: {
          exposure: prefs.exposure,
          expMode: prefs.teleExpMode,
          gain: prefs.gain,
          filterKey: prefs.filterKey,
          stackCount: prefs.stackCount,
          binning: prefs.binning,
          stackFormat: prefs.stackFormat,
        },
        wideParams: {
          exposure: prefs.wideExposure,
          expMode: prefs.wideExpMode,
          gain: prefs.wideGain,
          stackCount: prefs.wideStackCount,
        },
      }),
    });
    if (res?.ok) {
      setTeleRefreshToken((t) => t + 1);
      setWideRefreshToken((t) => t + 1);
      setActionNotice({
        type: 'ok',
        text: `${res.status?.modelName || 'DWARF'} 연결을 완전히 초기화하고 망원·광각 파라미터를 다시 적용했습니다.`,
      });
    }
    return Boolean(res?.ok);
  }, [
    callApi,
    prefs.host,
    prefs.modelOverride,
    prefs.exposure,
    prefs.teleExpMode,
    prefs.gain,
    prefs.filterKey,
    prefs.stackCount,
    prefs.binning,
    prefs.stackFormat,
    prefs.wideExposure,
    prefs.wideExpMode,
    prefs.wideGain,
    prefs.wideStackCount,
    status.host,
    status.isSimulated,
  ]);

  const rebootDevice = useCallback(async () => {
    const res = await callApi('reboot', '/api/dwarf/power/reboot', {
      method: 'POST',
      body: JSON.stringify({ confirm: true }),
    });
    if (res?.ok) {
      setActionNotice({
        type: 'ok',
        text: '망원경 전원 재부팅 명령을 전송하고 연결을 종료했습니다. 재부팅 완료 후(약 30~60초) 다시 연결해 주세요.',
      });
    }
    return Boolean(res?.ok);
  }, [callApi]);

  const shutdownDevice = useCallback(async () => {
    const res = await callApi('shutdown', '/api/dwarf/power/shutdown', {
      method: 'POST',
      body: JSON.stringify({ confirm: true }),
    });
    if (res?.ok) {
      setActionNotice({
        type: 'ok',
        text: '망원경 전원 끄기 명령을 전송하고 연결을 해제했습니다.',
      });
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

  const manualFocusStep = useCallback(async (direction: 'near' | 'far', steps = 1) => {
    try {
      const resp = await fetch('/api/dwarf/focus/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction, steps }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: DwarfTelemetrySnapshot;
        error?: string;
      };
      if (data.status) setStatus(data.status);
      if (!resp.ok || data.error) {
        setActionNotice({ type: 'error', text: data.error || '수동 초점 이동에 실패했습니다.' });
        return false;
      }
      return Boolean(data.ok);
    } catch {
      setActionNotice({ type: 'error', text: '수동 초점 명령 전송 중 통신 오류가 발생했습니다.' });
      return false;
    }
  }, []);

  const flushFocusQueue = useCallback(async () => {
    if (focusInFlightRef.current) return;
    focusInFlightRef.current = true;
    try {
      while (focusNextCmdRef.current) {
        const cmd = focusNextCmdRef.current;
        focusNextCmdRef.current = null;
        try {
          if (cmd.type === 'start') {
            const resp = await fetch('/api/dwarf/focus/start', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ direction: cmd.direction, speed: cmd.speed }),
            });
            if (resp.ok) {
              const data = (await resp.json().catch(() => ({}))) as {
                status?: DwarfTelemetrySnapshot;
              };
              if (data.status) setStatus(data.status);
            }
          } else {
            const resp = await fetch('/api/dwarf/focus/stop', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
            });
            if (resp.ok) {
              const data = (await resp.json().catch(() => ({}))) as {
                status?: DwarfTelemetrySnapshot;
              };
              if (data.status) setStatus(data.status);
            }
          }
        } catch {
          // ignore transient focus transport errors; next queued command will proceed
        }
      }
    } finally {
      focusInFlightRef.current = false;
      if (focusNextCmdRef.current) {
        void flushFocusQueue();
      }
    }
  }, []);

  const startManualFocus = useCallback(
    async (direction: 'near' | 'far', speed = 1) => {
      focusNextCmdRef.current = { type: 'start', direction, speed };
      await flushFocusQueue();
    },
    [flushFocusQueue]
  );

  const stopManualFocus = useCallback(async () => {
    focusNextCmdRef.current = { type: 'stop' };
    await flushFocusQueue();
  }, [flushFocusQueue]);

  const moveFocusToPosition = useCallback(
    async (targetPosition: number): Promise<boolean> => {
      const res = await callApi('focusMoveTo', '/api/dwarf/focus/move-to', {
        method: 'POST',
        body: JSON.stringify({ targetPosition }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: `수동 초점을 목표 위치(${Math.round(targetPosition)})로 이동합니다.`,
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const syncToTarget = useCallback(
    async (payload: {
      name: string;
      raHours: number;
      decDeg: number;
      lat?: number;
      lon?: number;
    }): Promise<boolean> => {
      const ctx = connectContextRef.current;
      const res = await callApi('sync', '/api/dwarf/sync', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          lat: payload.lat ?? ctx?.lat,
          lon: payload.lon ?? ctx?.lon,
        }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: `${payload.name} 위치를 현재 망원경 지향점으로 정렬 동기화했습니다.`,
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  /** Tell NoxChart where the scope points now (azimuth / altitude), e.g. leveled and facing north. */
  const syncToHorizontal = useCallback(
    async (azDeg: number, altDeg: number): Promise<boolean> => {
      const ctx = connectContextRef.current;
      const res = await callApi('sync', '/api/dwarf/sync-horizontal', {
        method: 'POST',
        body: JSON.stringify({ azDeg, altDeg, lat: ctx?.lat, lon: ctx?.lon }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: `현재 방향을 방위 ${azDeg.toFixed(1)}° · 고도 ${altDeg.toFixed(1)}°로 설정했습니다.`,
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const handoverConsole = useCallback(async (_target: 'modal' | 'floating'): Promise<void> => {
    focusNextCmdRef.current = null;
    joystickNextCmdRef.current = null;
    try {
      const resp = await fetch('/api/dwarf/handover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as {
          status?: DwarfTelemetrySnapshot;
        };
        if (data.status) setStatus(data.status);
      }
    } catch {
      // ignore transient handover transport errors
    } finally {
      window.setTimeout(() => {
        setTeleRefreshToken((n) => n + 1);
        setWideRefreshToken((n) => n + 1);
      }, 120);
    }
  }, []);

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

  const oneClickGotoTarget = useCallback(
    async (payload: {
      name: string;
      raHours: number;
      decDeg: number;
      solarSystemId?: string;
      lat?: number;
      lon?: number;
    }) => {
      const ctx = connectContextRef.current;
      const res = await callApi('oneClickGoto', '/api/dwarf/goto/one-click', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          lat: payload.lat ?? ctx?.lat,
          lon: payload.lon ?? ctx?.lon,
        }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: `${payload.name} 원클릭 GoTo (별 정렬 + 도입)를 시작했습니다.`,
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const startEqSolving = useCallback(
    async (lat?: number, lon?: number) => {
      const ctx = connectContextRef.current;
      const res = await callApi('eqStart', '/api/dwarf/eq/start', {
        method: 'POST',
        body: JSON.stringify({
          lat: lat ?? ctx?.lat,
          lon: lon ?? ctx?.lon,
        }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: 'EQ 극축 정렬(Polar Alignment) 오차 측정을 시작했습니다.',
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const stopEqSolving = useCallback(async () => {
    const res = await callApi('eqStop', '/api/dwarf/eq/stop', { method: 'POST' });
    if (res?.ok) {
      setActionNotice({ type: 'ok', text: 'EQ 극축 정렬 측정을 중단했습니다.' });
    }
    return Boolean(res?.ok);
  }, [callApi]);

  const applyCaptureParams = useCallback(
    async (override?: {
      exposure?: string;
      expMode?: DwarfExposureMode;
      gain?: number;
      filterKey?: string;
      stackCount?: number;
      binning?: '1x1' | '2x2';
      stackFormat?: 'fits' | 'tiff';
    }) => {
      const exposure = override?.exposure ?? prefs.exposure;
      const expMode = override?.expMode ?? prefs.teleExpMode;
      const gain = override?.gain ?? prefs.gain;
      const filterKey = override?.filterKey ?? prefs.filterKey;
      const stackCount = override?.stackCount ?? prefs.stackCount;
      const binning = override?.binning ?? prefs.binning;
      const stackFormat = override?.stackFormat ?? prefs.stackFormat;
      const res = await callApi('params', '/api/dwarf/capture/params', {
        method: 'POST',
        body: JSON.stringify({
          channel: 'tele',
          exposure,
          expMode,
          gain,
          filterKey,
          stackCount,
          binning,
          stackFormat,
        }),
      });
      if (res?.ok) {
        setTeleRefreshToken((t) => t + 1);
        setActionNotice({
          type: 'ok',
          text: `망원(롱포커스) 파라미터 적용: ${expMode === 'auto' ? 'AE(자동)' : `${exposure}s`} · G${gain} · ${stackCount}장 · ${binning} · ${stackFormat.toUpperCase()}`,
        });
      }
      return Boolean(res?.ok);
    },
    [
      callApi,
      prefs.exposure,
      prefs.teleExpMode,
      prefs.filterKey,
      prefs.gain,
      prefs.stackCount,
      prefs.binning,
      prefs.stackFormat,
    ]
  );

  const applyWideCaptureParams = useCallback(
    async (override?: {
      exposure?: string;
      expMode?: DwarfExposureMode;
      gain?: number;
      stackCount?: number;
    }) => {
      const exposure = override?.exposure ?? prefs.wideExposure;
      const expMode = override?.expMode ?? prefs.wideExpMode;
      const gain = override?.gain ?? prefs.wideGain;
      const stackCount = override?.stackCount ?? prefs.wideStackCount;
      const res = await callApi('paramsWide', '/api/dwarf/capture/params', {
        method: 'POST',
        body: JSON.stringify({
          channel: 'wide',
          exposure,
          expMode,
          gain,
          stackCount,
        }),
      });
      if (res?.ok) {
        setWideRefreshToken((t) => t + 1);
        setActionNotice({
          type: 'ok',
          text: `광각(Wide) 파라미터 적용: ${expMode === 'auto' ? 'AE(자동)' : `${exposure}s`} · G${gain} · ${stackCount}장`,
        });
      }
      return Boolean(res?.ok);
    },
    [callApi, prefs.wideExposure, prefs.wideExpMode, prefs.wideGain, prefs.wideStackCount]
  );

  const applyBothCaptureParams = useCallback(async () => {
    const res = await callApi('paramsBoth', '/api/dwarf/capture/params', {
      method: 'POST',
      body: JSON.stringify({
        channel: 'both',
        tele: {
          exposure: prefs.exposure,
          expMode: prefs.teleExpMode,
          gain: prefs.gain,
          filterKey: prefs.filterKey,
          stackCount: prefs.stackCount,
          binning: prefs.binning,
          stackFormat: prefs.stackFormat,
        },
        wide: {
          exposure: prefs.wideExposure,
          expMode: prefs.wideExpMode,
          gain: prefs.wideGain,
          stackCount: prefs.wideStackCount,
        },
      }),
    });
    if (res?.ok) {
      setTeleRefreshToken((t) => t + 1);
      setWideRefreshToken((t) => t + 1);
      setActionNotice({
        type: 'ok',
        text: `망원(${prefs.teleExpMode === 'auto' ? 'AE' : `${prefs.exposure}s`} G${prefs.gain}) · 광각(${prefs.wideExpMode === 'auto' ? 'AE' : `${prefs.wideExposure}s`} G${prefs.wideGain}) 동시 적용 완료`,
      });
    }
    return Boolean(res?.ok);
  }, [
    callApi,
    prefs.exposure,
    prefs.teleExpMode,
    prefs.gain,
    prefs.filterKey,
    prefs.stackCount,
    prefs.binning,
    prefs.stackFormat,
    prefs.wideExposure,
    prefs.wideExpMode,
    prefs.wideGain,
    prefs.wideStackCount,
  ]);

  const toggleExposureMode = useCallback(
    async (channel: 'tele' | 'wide'): Promise<boolean> => {
      const nextExpMode: DwarfExposureMode =
        channel === 'wide'
          ? prefs.wideExpMode === 'auto'
            ? 'manual'
            : 'auto'
          : prefs.teleExpMode === 'auto'
          ? 'manual'
          : 'auto';

      setPrefs((prev) =>
        channel === 'wide'
          ? { ...prev, wideExpMode: nextExpMode }
          : { ...prev, teleExpMode: nextExpMode }
      );

      if (status.connectionState !== 'connected') {
        return true;
      }
      if (channel === 'wide') {
        const applied = status.lastWideCaptureParams;
        return await applyWideCaptureParams({
          exposure: applied?.exposureName ?? prefs.wideExposure,
          expMode: nextExpMode,
          gain: applied?.gain ?? prefs.wideGain,
          stackCount: applied?.stackCount ?? prefs.wideStackCount,
        });
      }
      const applied = status.lastCaptureParams;
      return await applyCaptureParams({
        exposure: applied?.exposureName ?? prefs.exposure,
        expMode: nextExpMode,
        gain: applied?.gain ?? prefs.gain,
        filterKey: applied?.filterKey ?? prefs.filterKey,
        stackCount: applied?.stackCount ?? prefs.stackCount,
        binning: applied?.binning ?? prefs.binning,
        stackFormat: applied?.stackFormat ?? prefs.stackFormat,
      });
    },
    [
      prefs.teleExpMode,
      prefs.wideExpMode,
      prefs.exposure,
      prefs.gain,
      prefs.filterKey,
      prefs.stackCount,
      prefs.binning,
      prefs.stackFormat,
      prefs.wideExposure,
      prefs.wideGain,
      prefs.wideStackCount,
      status.connectionState,
      status.lastCaptureParams,
      status.lastWideCaptureParams,
      applyCaptureParams,
      applyWideCaptureParams,
    ]
  );

  const selectShootingMode = useCallback(
    async (
      mode: DwarfShootingModeKey,
      options?: {
        generalSubMode?: DwarfGeneralSubMode;
        starTrailDurationMin?: number;
        timelapseIntervalSec?: number;
        timelapseCount?: number;
      }
    ): Promise<boolean> => {
      const nextSubMode = options?.generalSubMode ?? prefs.generalSubMode;
      const nextStarTrailMin = options?.starTrailDurationMin ?? prefs.starTrailDurationMin;
      const nextTlInterval = options?.timelapseIntervalSec ?? prefs.timelapseIntervalSec;
      const nextTlCount = options?.timelapseCount ?? prefs.timelapseCount;

      const wideExps =
        status.wideExposures && status.wideExposures.length > 0
          ? status.wideExposures
          : DEFAULT_WIDE_EXPOSURES;
      const wideGains =
        status.wideGains && status.wideGains.length > 0 ? status.wideGains : DEFAULT_GAINS;
      const pickWide10s =
        wideExps.find((e) => e.name === '10')?.name ??
        wideExps.reduce((best, cur) =>
          Math.abs(cur.seconds - 10) < Math.abs(best.seconds - 10) ? cur : best
        ).name;
      const pickWideGain40 =
        wideGains.find((g) => g.value === 40)?.value ??
        wideGains.reduce((best, cur) =>
          Math.abs(cur.value - 40) < Math.abs(best.value - 40) ? cur : best
        ).value;

      let nextChannel: 'tele' | 'wide' = prefs.activeCameraChannel;
      let nextTeleExpMode: DwarfExposureMode = prefs.teleExpMode;
      let nextWideExpMode: DwarfExposureMode = prefs.wideExpMode;
      let nextWideExposure = prefs.wideExposure;
      let nextWideGain = prefs.wideGain;
      let nextWideStackCount = prefs.wideStackCount;

      const enteringMode = mode !== prefs.shootingMode;
      if (mode === 'general') {
        if (enteringMode) {
          nextTeleExpMode = 'auto';
          nextWideExpMode = 'auto';
        }
      } else if (mode === 'deep_sky') {
        // Keep current AE / Manual shutter preference so live view stays bright until user adjusts shutter
      } else if (mode === 'solar_system') {
        nextChannel = 'tele';
        if (enteringMode) {
          nextTeleExpMode = 'auto';
        }
      } else if (mode === 'milky_way') {
        nextChannel = 'wide';
        nextWideExpMode = 'manual';
        nextWideExposure = pickWide10s;
        nextWideGain = pickWideGain40;
        nextWideStackCount = 100;
      } else if (mode === 'star_trails') {
        nextChannel = 'wide';
        nextWideExpMode = 'manual';
        nextWideExposure = pickWide10s;
        nextWideGain = pickWideGain40;
      }

      setPrefs((prev) => ({
        ...prev,
        shootingMode: mode,
        generalSubMode: nextSubMode,
        starTrailDurationMin: nextStarTrailMin,
        timelapseIntervalSec: nextTlInterval,
        timelapseCount: nextTlCount,
        activeCameraChannel: nextChannel,
        teleExpMode: nextTeleExpMode,
        wideExpMode: nextWideExpMode,
        wideExposure: nextWideExposure,
        wideGain: nextWideGain,
        wideStackCount: nextWideStackCount,
      }));

      const modeLabelMap: Record<DwarfShootingModeKey, string> = {
        general: '일반 (주간·풍경)',
        deep_sky: '딥 스카이 (DSO)',
        solar_system: '태양계 (태양·달·행성)',
        milky_way: '은하수 (광각)',
        star_trails: `별 궤적 (${nextStarTrailMin}분)`,
      };

      if (status.connectionState !== 'connected') {
        setActionNotice({
          type: 'ok',
          text: `${modeLabelMap[mode]} 모드로 설정했습니다.`,
        });
        return true;
      }

      const res = await callApi('mode', '/api/dwarf/mode', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          generalSubMode: nextSubMode,
          starTrailDurationMin: nextStarTrailMin,
          timelapseIntervalSec: nextTlInterval,
          timelapseCount: nextTlCount,
        }),
      });
      if (!res?.ok) return false;

      if (nextChannel === 'wide') {
        await applyWideCaptureParams({
          exposure: nextWideExposure,
          expMode: nextWideExpMode,
          gain: nextWideGain,
          stackCount: nextWideStackCount,
        });
      } else {
        await applyCaptureParams({
          expMode: nextTeleExpMode,
        });
      }
      setActionNotice({
        type: 'ok',
        text: `${modeLabelMap[mode]} 모드 전환 완료`,
      });
      return true;
    },
    [
      callApi,
      prefs.shootingMode,
      prefs.generalSubMode,
      prefs.starTrailDurationMin,
      prefs.timelapseIntervalSec,
      prefs.timelapseCount,
      prefs.activeCameraChannel,
      prefs.teleExpMode,
      prefs.wideExpMode,
      prefs.wideExposure,
      prefs.wideGain,
      prefs.wideStackCount,
      status.connectionState,
      status.wideExposures,
      status.wideGains,
      applyCaptureParams,
      applyWideCaptureParams,
    ]
  );

  const triggerGeneralShoot = useCallback(
    async (
      action: DwarfGeneralShootAction,
      channelOverride?: 'tele' | 'wide'
    ): Promise<boolean> => {
      const channel = channelOverride ?? prefs.activeCameraChannel;
      if (action === 'timelapse_start' && status.connectionState === 'connected') {
        const intervalSec = Math.max(1, Math.min(300, Math.round(prefs.timelapseIntervalSec || 5)));
        const count = Math.max(1, Math.min(999, Math.round(prefs.timelapseCount || 60)));
        const modeRes = await callApi('mode', '/api/dwarf/mode', {
          method: 'POST',
          body: JSON.stringify({
            mode: 'general',
            generalSubMode: 'timelapse',
            timelapseIntervalSec: intervalSec,
            timelapseCount: count,
          }),
        });
        if (!modeRes?.ok) return false;
      }
      const res = await callApi(`shoot_${action}`, '/api/dwarf/shoot', {
        method: 'POST',
        body: JSON.stringify({ action, channel }),
      });
      if (res?.ok) {
        const chLabel = channel === 'wide' ? '광각' : '망원';
        const labels: Record<DwarfGeneralShootAction, string> = {
          photo: `${chLabel} 사진 1매 촬영 완료`,
          burst_start: `${chLabel} 연사(Burst) 촬영을 시작했습니다.`,
          burst_stop: `${chLabel} 연사(Burst) 촬영을 중지했습니다.`,
          record_start: `${chLabel} 1080p 동영상 녹화를 시작했습니다.`,
          record_stop: `${chLabel} 동영상 녹화를 중지하고 저장했습니다.`,
          timelapse_start: `${chLabel} 타임랩스 촬영을 시작했습니다.`,
          timelapse_stop: `${chLabel} 타임랩스 촬영을 중지했습니다.`,
        };
        setActionNotice({ type: 'ok', text: labels[action] });
      }
      return Boolean(res?.ok);
    },
    [
      callApi,
      prefs.activeCameraChannel,
      prefs.timelapseIntervalSec,
      prefs.timelapseCount,
      status.connectionState,
    ]
  );

  const switchCameraChannel = useCallback(
    async (nextChannel: 'tele' | 'wide'): Promise<boolean> => {
      setPrefs((prev) =>
        prev.activeCameraChannel === nextChannel
          ? prev
          : { ...prev, activeCameraChannel: nextChannel }
      );
      if (status.connectionState !== 'connected' || status.isSimulated) {
        return true;
      }
      try {
        // Swapping Main/PIP is a display change: both cameras are already open, so only ask
        // the server to make sure the channel was opened once (no params, no restart).
        // Re-applying exposure/gain here sent a burst of camera commands on every swap.
        await fetch('/api/dwarf/stream/open', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: nextChannel, applyParams: false }),
        });
      } catch {
        // non-fatal wake failure; stream client will still connect cleanly
      }
      return true;
    },
    [status.connectionState, status.isSimulated]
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

  const continueCapture = useCallback(async () => {
    const res = await callApi('captureContinue', '/api/dwarf/capture/continue', {
      method: 'POST',
    });
    if (res?.ok) {
      setActionNotice({ type: 'ok', text: '경고를 무시하고 라이브 스태킹 촬영을 계속 진행합니다.' });
    }
    return Boolean(res?.ok);
  }, [callApi]);

  const setRgbLight = useCallback(
    async (on: boolean) => {
      const res = await callApi('deviceRgb', '/api/dwarf/device/rgb', {
        method: 'POST',
        body: JSON.stringify({ on }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: on ? 'RGB 링 LED를 켰습니다.' : 'RGB 링 LED를 껐습니다.',
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const setPowerIndicator = useCallback(
    async (on: boolean) => {
      const res = await callApi('devicePowerInd', '/api/dwarf/device/power-ind', {
        method: 'POST',
        body: JSON.stringify({ on }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: on ? '본체 전원 표시 LED를 켰습니다.' : '본체 전원 표시 LED를 껐습니다.',
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const setMasterLock = useCallback(
    async (lock: boolean) => {
      const res = await callApi('deviceMasterLock', '/api/dwarf/device/master-lock', {
        method: 'POST',
        body: JSON.stringify({ lock }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: lock
            ? '호스트 제어 잠금(Master Lock)을 설정했습니다.'
            : '호스트 제어 잠금(Master Lock)을 해제했습니다.',
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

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

  const stopDark = useCallback(
    async (wide = false) => {
      const res = await callApi('darkStop', '/api/dwarf/dark/stop', {
        method: 'POST',
        body: JSON.stringify({ wide }),
      });
      if (res?.ok) {
        setActionNotice({ type: 'ok', text: '다크프레임 촬영 중지 명령을 전송했습니다.' });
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

  const flushJoystickQueue = useCallback(async () => {
    if (joystickInFlightRef.current) return;
    joystickInFlightRef.current = true;
    try {
      while (joystickNextCmdRef.current) {
        const cmd = joystickNextCmdRef.current;
        joystickNextCmdRef.current = null;
        try {
          if (cmd.type === 'start') {
            await fetch('/api/dwarf/motor/joystick/start', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ angleDeg: cmd.angleDeg, length: cmd.length }),
            });
          } else {
            const resp = await fetch('/api/dwarf/motor/joystick/stop', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
            });
            if (resp.ok) {
              const data = (await resp.json().catch(() => ({}))) as {
                status?: DwarfTelemetrySnapshot;
              };
              if (data.status) setStatus(data.status);
            }
          }
        } catch {
          // ignore transient network error and continue processing latest command
        }
      }
    } finally {
      joystickInFlightRef.current = false;
      if (joystickNextCmdRef.current) {
        void flushJoystickQueue();
      }
    }
  }, []);

  const startJoystick = useCallback(
    async (angleDeg: number, length: number) => {
      joystickNextCmdRef.current = { type: 'start', angleDeg, length };
      await flushJoystickQueue();
    },
    [flushJoystickQueue]
  );

  const stopJoystick = useCallback(async () => {
    joystickNextCmdRef.current = { type: 'stop' };
    await flushJoystickQueue();
  }, [flushJoystickQueue]);

  const centerByViewOffset = useCallback(
    async (
      channel: 'wide' | 'tele',
      normX: number,
      normY: number
    ): Promise<boolean> => {
      const res = await callApi('centerOffset', '/api/dwarf/motor/center-offset', {
        method: 'POST',
        body: JSON.stringify({ channel, normX, normY }),
      });
      if (res?.ok) {
        setActionNotice({
          type: 'ok',
          text: `${channel === 'wide' ? '광각' : '망원'} 화면에서 선택한 지점을 중심으로 이동했습니다.`,
        });
      }
      return Boolean(res?.ok);
    },
    [callApi]
  );

  const updatePhotoSaveDir = useCallback(
    async (nextDir: string, resetDefault = false): Promise<boolean> => {
      setBusyAction('photoDir');
      setActionNotice(null);
      try {
        const resp = await fetch('/api/dwarf/storage-dir', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photoSaveDir: nextDir, resetDefault }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          photoSaveDir?: string;
          defaultDir?: string;
          files?: DwarfSavedPhotoFile[];
          error?: string;
        };
        if (!resp.ok || data.error) {
          setActionNotice({ type: 'error', text: data.error || '사진 저장 경로를 설정하지 못했습니다.' });
          return false;
        }
        if (typeof data.photoSaveDir === 'string') setPhotoSaveDir(data.photoSaveDir);
        if (typeof data.defaultDir === 'string') setDefaultPhotoSaveDir(data.defaultDir);
        if (Array.isArray(data.files)) setSavedPhotos(data.files);
        setActionNotice({
          type: 'ok',
          text: `사진 저장 위치를 설정했습니다: ${data.photoSaveDir}`,
        });
        return true;
      } catch {
        setActionNotice({ type: 'error', text: '사진 저장 위치 설정 중 통신 오류가 발생했습니다.' });
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    []
  );

  const browseDirectories = useCallback(
    async (dirPath?: string): Promise<DwarfDirBrowseResult | null> => {
      try {
        const qs = dirPath ? `?path=${encodeURIComponent(dirPath)}` : '';
        const resp = await fetch(`/api/dwarf/browse-dirs${qs}`);
        if (!resp.ok) return null;
        const data = (await resp.json()) as { ok?: boolean } & Partial<DwarfDirBrowseResult>;
        if (!data.ok || typeof data.currentPath !== 'string') return null;
        return {
          currentPath: data.currentPath,
          parentPath: typeof data.parentPath === 'string' ? data.parentPath : null,
          defaultDir: typeof data.defaultDir === 'string' ? data.defaultDir : '',
          folders: Array.isArray(data.folders) ? data.folders : [],
          shortcuts: Array.isArray(data.shortcuts) ? data.shortcuts : [],
          roots: Array.isArray(data.roots) ? data.roots : [],
        };
      } catch {
        return null;
      }
    },
    []
  );

  const pickPhotoSaveDir = useCallback(async (): Promise<boolean> => {
    const picker = window.noxchartDesktop?.pickDirectory;
    if (!picker) return false;
    try {
      const chosen = await picker(photoSaveDir || defaultPhotoSaveDir || undefined);
      if (!chosen) return false;
      return await updatePhotoSaveDir(chosen, false);
    } catch {
      setActionNotice({ type: 'error', text: '폴더 선택 대화상자를 열지 못했습니다.' });
      return false;
    }
  }, [defaultPhotoSaveDir, photoSaveDir, updatePhotoSaveDir]);

  const openFolderPicker = useCallback(async (): Promise<void> => {
    const picker = window.noxchartDesktop?.pickDirectory;
    if (picker) {
      try {
        const chosen = await picker(photoSaveDir || defaultPhotoSaveDir || undefined);
        if (chosen) {
          await updatePhotoSaveDir(chosen, false);
        }
        return;
      } catch {
        // Fallback to in-app directory picker modal
      }
    }
    setFolderPickerOpen(true);
  }, [defaultPhotoSaveDir, photoSaveDir, updatePhotoSaveDir]);

  const fetchDwarfAlbum = useCallback(async (): Promise<DwarfAlbumItem[]> => {
    setBusyAction('albumList');
    try {
      const resp = await fetch('/api/dwarf/photos');
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        items?: DwarfAlbumItem[];
        photoSaveDir?: string;
        error?: string;
      };
      if (!resp.ok || data.error) {
        setActionNotice({ type: 'error', text: data.error || '망원경 사진 목록 조회 실패' });
        return [];
      }
      const list = Array.isArray(data.items) ? data.items : [];
      setAlbumItems(list);
      if (typeof data.photoSaveDir === 'string') setPhotoSaveDir(data.photoSaveDir);
      setActionNotice({
        type: 'ok',
        text:
          list.length > 0
            ? `망원경 앨범 ${list.length}건을 불러왔습니다.`
            : '망원경 앨범에서 조회된 사진이 없습니다.',
      });
      return list;
    } catch {
      setActionNotice({ type: 'error', text: '망원경 사진 목록 조회 중 오류가 발생했습니다.' });
      return [];
    } finally {
      setBusyAction(null);
    }
  }, []);

  const saveDwarfAlbumPhoto = useCallback(async (item: DwarfAlbumItem): Promise<boolean> => {
    setBusyAction('albumSave');
    try {
      const resp = await fetch('/api/dwarf/photos/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: item.fileName,
          downloadUrl: item.downloadUrl,
          simulated: item.simulated,
          targetName: item.title,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        savedPath?: string;
        fileName?: string;
        files?: DwarfSavedPhotoFile[];
        error?: string;
      };
      if (!resp.ok || data.error) {
        setActionNotice({ type: 'error', text: data.error || '사진 저장 실패' });
        return false;
      }
      if (Array.isArray(data.files)) setSavedPhotos(data.files);
      setActionNotice({
        type: 'ok',
        text: `사진 저장 완료: ${data.savedPath || data.fileName}`,
      });
      return true;
    } catch {
      setActionNotice({ type: 'error', text: '사진 저장 중 오류가 발생했습니다.' });
      return false;
    } finally {
      setBusyAction(null);
    }
  }, []);

  const openCameraStream = useCallback(
    async (
      channel: 'tele' | 'wide' | 'both' = 'tele',
      silent = false,
      applyParams = false,
      restart = false,
      wake = true
    ): Promise<boolean> => {
      if (silent) {
        try {
          const resp = await fetch('/api/dwarf/stream/open', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channel, applyParams, restart, wake }),
          });
          if (resp.ok) {
            const data = (await resp.json().catch(() => ({}))) as {
              status?: DwarfTelemetrySnapshot;
            };
            if (data.status) setStatus(data.status);
          }
          return resp.ok;
        } catch {
          return false;
        }
      }
      const actionKey =
        restart && channel === 'tele'
          ? 'restartStreamTele'
          : restart && channel === 'wide'
          ? 'restartStreamWide'
          : 'streamOpen';
      const res = await callApi(actionKey, '/api/dwarf/stream/open', {
        method: 'POST',
        body: JSON.stringify({ channel, applyParams, restart }),
      });
      if (!res?.ok) return false;
      if (channel === 'tele' || channel === 'both') {
        setTeleRefreshToken((n) => n + 1);
      }
      if (channel === 'wide' || channel === 'both') {
        setWideRefreshToken((n) => n + 1);
      }
      if (restart) {
        setActionNotice({
          type: 'ok',
          text:
            channel === 'tele'
              ? '망원(Telephoto) 비디오 스트림을 재시작했습니다.'
              : channel === 'wide'
              ? '광각(Wide-angle) 비디오 스트림을 재시작했습니다.'
              : '망원·광각 비디오 스트림을 재시작했습니다.',
        });
      }
      return true;
    },
    [callApi]
  );

  const saveLiveSnapshot = useCallback(
    async (channel: 'tele' | 'wide' = 'tele'): Promise<boolean> => {
      setBusyAction('saveLiveSnapshot');
      setActionNotice(null);
      try {
        const resp = await fetch('/api/dwarf/photos/save-live-snapshot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          savedPath?: string;
          fileName?: string;
          files?: DwarfSavedPhotoFile[];
          error?: string;
        };
        if (!resp.ok || data.error) {
          setActionNotice({ type: 'error', text: data.error || '현재 모니터 화면을 저장하지 못했습니다.' });
          return false;
        }
        if (Array.isArray(data.files)) setSavedPhotos(data.files);
        setActionNotice({
          type: 'ok',
          text: `라이브 모니터 프레임 저장 완료: ${data.fileName || data.savedPath}`,
        });
        return true;
      } catch {
        setActionNotice({ type: 'error', text: '라이브 프레임 저장 중 통신 오류가 발생했습니다.' });
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    []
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
    connectSimulator,
    disconnect,
    reconnect,
    rebootDevice,
    shutdownDevice,
    prepare,
    startCalibration,
    stopCalibration,
    runAutofocus,
    stopAutofocus,
    manualFocusStep,
    startManualFocus,
    stopManualFocus,
    moveFocusToPosition,
    syncToTarget,
    syncToHorizontal,
    handoverConsole,
    gotoTarget,
    oneClickGotoTarget,
    stopGoto,
    startEqSolving,
    stopEqSolving,
    applyCaptureParams,
    applyWideCaptureParams,
    applyBothCaptureParams,
    toggleExposureMode,
    selectShootingMode,
    triggerGeneralShoot,
    switchCameraChannel,
    streamRefreshToken,
    teleRefreshToken,
    wideRefreshToken,
    startCapture,
    stopCapture,
    continueCapture,
    setRgbLight,
    setPowerIndicator,
    setMasterLock,
    listDarks,
    startDark,
    stopDark,
    motorAction,
    startJoystick,
    stopJoystick,
    centerByViewOffset,
    saveHost,
    selectSavedHost,
    removeSavedHost,
    photoSaveDir,
    defaultPhotoSaveDir,
    folderPickerOpen,
    setFolderPickerOpen,
    savedPhotos,
    albumItems,
    refreshPhotoSaveDir,
    updatePhotoSaveDir,
    browseDirectories,
    pickPhotoSaveDir,
    openFolderPicker,
    fetchDwarfAlbum,
    saveDwarfAlbumPhoto,
    openCameraStream,
    saveLiveSnapshot,
    canPickNativeDirectory: typeof window !== 'undefined' && Boolean(window.noxchartDesktop?.pickDirectory),
  };
}

export type DwarfControllerHandle = ReturnType<typeof useDwarfController>;

