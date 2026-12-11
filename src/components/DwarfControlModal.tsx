import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Aperture,
  Battery,
  BookmarkPlus,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Crosshair,
  Download,
  Film,
  Focus,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Info,
  Layers,
  Lightbulb,
  Loader2,
  Lock,
  Moon,
  Orbit,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Target,
  Thermometer,
  Trash2,
  Unlock,
  Usb,
  Video,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { ObserverConfig, SelectedItem, ThemeMode } from '../types/astronomy';
import { equatorialToHorizontal, formatDec, formatRA, getLSTDeg } from '../utils/astronomy';
import { formatObjectDisplayName } from '../utils/catalogNames';
import { getSolarSystemBodies, resolveSelectedCenterCoords } from '../utils/solarSystem';
import { getNightActiveClass, getUiTheme } from '../utils/themeClasses';
import type {
  DwarfAlbumItem,
  DwarfControllerPrefs,
  DwarfGeneralShootAction,
  DwarfGeneralSubMode,
  DwarfModelKey,
  DwarfSavedHost,
  DwarfSavedPhotoFile,
  DwarfShootingModeKey,
  DwarfTelemetrySnapshot,
} from '../hooks/useDwarfController';
import { DwarfAngleSetPanel } from './DwarfAngleSetPanel';
import { DwarfJoystickPad } from './DwarfJoystickPad';
import { DwarfLiveMonitorView } from './DwarfLiveMonitorView';
import { DwarfManualFocusPad } from './DwarfManualFocusPad';

const SOLAR_SYSTEM_IDS = new Set([
  'Mercury',
  'Venus',
  'Mars',
  'Jupiter',
  'Saturn',
  'Uranus',
  'Neptune',
  'Moon',
  'Sun',
]);

const DWARF_SHOOTING_MODES: Array<{
  key: DwarfShootingModeKey;
  label: string;
  hint: string;
}> = [
  { key: 'general', label: '일반', hint: '주간·풍경 · 촬영/연사/동영상/타임랩스 (AE)' },
  { key: 'deep_sky', label: '딥 스카이', hint: '심우주 DSO 도입 · 캘리브레이션 · 라이브 스태킹' },
  { key: 'solar_system', label: '태양계', hint: '태양·달·행성 전용 GoTo 및 자동 노출' },
  { key: 'milky_way', label: '은하수', hint: '광각(Wide) 10s · G40 · EQ 모드 권장' },
  { key: 'star_trails', label: '별 궤적', hint: '광각(Wide) 일주운동 장노출 합성' },
];

const DWARF_GENERAL_SUB_MODES: Array<{
  key: DwarfGeneralSubMode;
  label: string;
}> = [
  { key: 'photo', label: '촬영' },
  { key: 'burst', label: '연사' },
  { key: 'video', label: '동영상 1080p' },
  { key: 'timelapse', label: '타임랩스' },
];

const SOLAR_SYSTEM_QUICK_TARGETS: Array<{
  id: string;
  label: string;
  requiresNdFilter?: boolean;
}> = [
  { id: 'Sun', label: '태양', requiresNdFilter: true },
  { id: 'Moon', label: '달' },
  { id: 'Mercury', label: '수성' },
  { id: 'Venus', label: '금성' },
  { id: 'Mars', label: '화성' },
  { id: 'Jupiter', label: '목성' },
  { id: 'Saturn', label: '토성' },
  { id: 'Uranus', label: '천왕성' },
  { id: 'Neptune', label: '해왕성' },
];

const STAR_TRAIL_DURATION_PRESETS = [60, 120, 180, 240];

export interface DwarfControlModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  observer: ObserverConfig;
  selected: SelectedItem | null;
  status: DwarfTelemetrySnapshot;
  prefs: DwarfControllerPrefs;
  onChangePrefs: React.Dispatch<React.SetStateAction<DwarfControllerPrefs>>;
  busyAction: string | null;
  actionNotice: { type: 'ok' | 'error'; text: string } | null;
  onClearNotice: () => void;
  onConnect: (host?: string, modelOverride?: 'auto' | DwarfModelKey) => Promise<boolean>;
  onConnectSimulator?: (modelOverride?: 'auto' | DwarfModelKey) => Promise<boolean>;
  onDisconnect: () => Promise<boolean>;
  onReconnect?: () => Promise<boolean>;
  onRebootDevice?: () => Promise<boolean>;
  onShutdownDevice?: () => Promise<boolean>;
  onPrepare: (lat: number, lon: number) => Promise<boolean>;
  onStartCalibration: () => Promise<boolean>;
  onStopCalibration: () => Promise<boolean>;
  onRunAutofocus: (fast: boolean) => Promise<boolean>;
  onStopAutofocus: () => Promise<boolean>;
  onManualFocusStep?: (direction: 'near' | 'far', steps?: number) => Promise<boolean>;
  onStartManualFocus?: (direction: 'near' | 'far', speed?: number) => Promise<void>;
  onStopManualFocus?: () => Promise<void>;
  onMoveFocusToPosition?: (targetPosition: number) => Promise<boolean>;
  onSyncToHorizontal?: (azDeg: number, altDeg: number) => Promise<boolean>;
  onSyncToTarget?: (payload: {
    name: string;
    raHours: number;
    decDeg: number;
    lat?: number;
    lon?: number;
  }) => Promise<boolean>;
  onGotoTarget: (payload: {
    name: string;
    raHours: number;
    decDeg: number;
    solarSystemId?: string;
    lat?: number;
    lon?: number;
  }) => Promise<boolean>;
  onOneClickGotoTarget?: (payload: {
    name: string;
    raHours: number;
    decDeg: number;
    solarSystemId?: string;
    lat?: number;
    lon?: number;
  }) => Promise<boolean>;
  onStopGoto: () => Promise<boolean>;
  onStartEqSolving?: (lat?: number, lon?: number) => Promise<boolean>;
  onStopEqSolving?: () => Promise<boolean>;
  onApplyCaptureParams: () => Promise<boolean>;
  onApplyWideCaptureParams?: () => Promise<boolean>;
  onApplyBothCaptureParams?: () => Promise<boolean>;
  onToggleExposureMode?: (channel: 'tele' | 'wide') => Promise<boolean>;
  onSelectShootingMode?: (
    mode: DwarfShootingModeKey,
    options?: {
      generalSubMode?: DwarfGeneralSubMode;
      starTrailDurationMin?: number;
      timelapseIntervalSec?: number;
      timelapseCount?: number;
    }
  ) => Promise<boolean>;
  onTriggerGeneralShoot?: (
    action: DwarfGeneralShootAction,
    channelOverride?: 'tele' | 'wide'
  ) => Promise<boolean>;
  onSwitchCameraChannel?: (next: 'tele' | 'wide') => Promise<boolean>;
  streamRefreshToken?: number;
  teleRefreshToken?: number;
  wideRefreshToken?: number;
  onStartCapture: () => Promise<boolean>;
  onStopCapture: () => Promise<boolean>;
  onContinueCapture?: () => Promise<boolean>;
  onSetRgbLight?: (on: boolean) => Promise<boolean>;
  onSetPowerIndicator?: (on: boolean) => Promise<boolean>;
  onSetMasterLock?: (lock: boolean) => Promise<boolean>;
  onListDarks: (wide?: boolean) => Promise<boolean>;
  onStartDark: (params: {
    exposure: string;
    gain: number;
    frames: number;
    wide?: boolean;
  }) => Promise<boolean>;
  onStopDark?: (wide?: boolean) => Promise<boolean>;
  onMotorAction: (
    endpoint: 'position' | 'reset' | 'zenith' | 'close' | 'stop' | 'move' | 'joystick',
    body?: Record<string, unknown>
  ) => Promise<boolean>;
  onStartJoystick?: (angleDeg: number, length: number) => Promise<void>;
  onStopJoystick?: () => Promise<void>;
  onSaveHost?: (
    hostOverride?: string,
    label?: string,
    modelOverride?: 'auto' | DwarfModelKey
  ) => boolean;
  onSelectSavedHost?: (entry: DwarfSavedHost) => void;
  onRemoveSavedHost?: (idOrHost: string) => void;
  photoSaveDir?: string;
  defaultPhotoSaveDir?: string;
  savedPhotos?: DwarfSavedPhotoFile[];
  albumItems?: DwarfAlbumItem[];
  onUpdatePhotoSaveDir?: (dir: string, resetDefault?: boolean) => Promise<boolean>;
  onPickPhotoSaveDir?: () => Promise<boolean>;
  onOpenFolderPicker?: () => Promise<void> | void;
  onFetchAlbum?: () => Promise<DwarfAlbumItem[]>;
  onSaveAlbumPhoto?: (item: DwarfAlbumItem) => Promise<boolean>;
  onOpenCameraStream?: (
    channel: 'tele' | 'wide' | 'both',
    silent?: boolean,
    applyParams?: boolean,
    restart?: boolean,
    wake?: boolean
  ) => Promise<boolean>;
  onSaveLiveSnapshot?: (channel: 'tele' | 'wide') => Promise<boolean>;
  onCenterByOffset?: (
    channel: 'wide' | 'tele',
    normX: number,
    normY: number
  ) => Promise<boolean>;
  canPickNativeDirectory?: boolean;
}

function formatOperationLabel(state: number, activeLabel: string, idleLabel = '대기'): string {
  if (state === 1) return activeLabel;
  if (state === 2) return '중단 중';
  if (state === 4) return '별 인식(Solving) 중';
  return idleLabel;
}

export function DwarfControlModal({
  open,
  onClose,
  theme,
  observer,
  selected,
  status,
  prefs,
  onChangePrefs,
  busyAction,
  actionNotice,
  onClearNotice,
  onConnect,
  onConnectSimulator,
  onDisconnect,
  onReconnect,
  onRebootDevice,
  onShutdownDevice,
  onPrepare,
  onStartCalibration,
  onStopCalibration,
  onRunAutofocus,
  onStopAutofocus,
  onManualFocusStep,
  onStartManualFocus,
  onStopManualFocus,
  onMoveFocusToPosition,
  onSyncToHorizontal,
  onSyncToTarget,
  onGotoTarget,
  onOneClickGotoTarget,
  onStopGoto,
  onStartEqSolving,
  onStopEqSolving,
  onApplyCaptureParams,
  onApplyWideCaptureParams,
  onApplyBothCaptureParams,
  onToggleExposureMode,
  onSelectShootingMode,
  onTriggerGeneralShoot,
  onSwitchCameraChannel,
  streamRefreshToken = 0,
  teleRefreshToken,
  wideRefreshToken,
  onStartCapture,
  onStopCapture,
  onContinueCapture,
  onSetRgbLight,
  onSetPowerIndicator,
  onSetMasterLock,
  onListDarks,
  onStartDark,
  onStopDark,
  onMotorAction,
  onStartJoystick,
  onStopJoystick,
  onSaveHost,
  onSelectSavedHost,
  onRemoveSavedHost,
  photoSaveDir = '',
  defaultPhotoSaveDir = '',
  savedPhotos = [],
  albumItems = [],
  onUpdatePhotoSaveDir,
  onPickPhotoSaveDir,
  onOpenFolderPicker,
  onFetchAlbum,
  onSaveAlbumPhoto,
  onOpenCameraStream,
  onSaveLiveSnapshot,
  onCenterByOffset,
  canPickNativeDirectory = false,
}: DwarfControlModalProps) {
  const ui = getUiTheme(theme);
  const act = getNightActiveClass(theme);
  const [showConnDetails, setShowConnDetails] = useState(false);
  // Estimated direction the scope points at (from the synced / GoTo pointing), used when the
  // rotation motor cannot report its angle.
  const scopeHz = useMemo(() => {
    if (status.pointingRaHours === null || status.pointingDecDeg === null) return null;
    if (!status.isSynced && status.pointingSource !== 'goto') return null;
    const lst = getLSTDeg(Date.now(), observer.lon);
    return equatorialToHorizontal(status.pointingRaHours * 15, status.pointingDecDeg, lst, observer.lat);
  }, [status.pointingRaHours, status.pointingDecDeg, status.isSynced, status.pointingSource, observer.lat, observer.lon]);
  const [activeTab, setActiveTab] = useState<'goto' | 'capture' | 'motor' | 'dark'>('capture');
  const [paramLensTab, setParamLensTab] = useState<'tele' | 'wide'>('tele');
  const [hostLabelInput, setHostLabelInput] = useState('');
  const [manualTargetName, setManualTargetName] = useState('M 42');
  const [manualRaHours, setManualRaHours] = useState('5.5881');
  const [manualDecDeg, setManualDecDeg] = useState('-5.3911');
  const [photoDirDraft, setPhotoDirDraft] = useState(photoSaveDir);
  const [darkExposure, setDarkExposure] = useState('15');
  const [darkGain, setDarkGain] = useState(60);
  const [darkFrames, setDarkFrames] = useState(10);
  const [darkWide, setDarkWide] = useState(false);
  const [previewAlbumItem, setPreviewAlbumItem] = useState<DwarfAlbumItem | null>(null);
  const [confirmPowerAction, setConfirmPowerAction] = useState<'reboot' | 'shutdown' | null>(null);
  const [confirmSunGoto, setConfirmSunGoto] = useState(false);
  const [showRtspGuide, setShowRtspGuide] = useState(false);
  const [copiedRtspUrl, setCopiedRtspUrl] = useState<string | null>(null);

  const rtspHost = (prefs.host.trim() || status.host || '192.168.88.1').replace(/^https?:\/\//i, '').split(/[/:]/)[0] || '192.168.88.1';
  const teleRtspUrl = `rtsp://${rtspHost}/ch0/stream0`;
  const wideRtspUrl = `rtsp://${rtspHost}/ch1/stream0`;

  const handleCopyRtspUrl = async (url: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setCopiedRtspUrl(url);
        window.setTimeout(() => {
          setCopiedRtspUrl((prev) => (prev === url ? null : prev));
        }, 1800);
      }
    } catch {
      // Ignore clipboard write restrictions
    }
  };

  useEffect(() => {
    setPhotoDirDraft(photoSaveDir);
  }, [photoSaveDir]);

  const isCurrentHostSaved = prefs.savedHosts.some(
    (h) => h.host.toLowerCase() === prefs.host.trim().toLowerCase()
  );

  const isConnected = status.connectionState === 'connected';
  const isConnecting = status.connectionState === 'connecting' || busyAction === 'connect';

  useEffect(() => {
    if (!isConnected) {
      setConfirmPowerAction(null);
      setConfirmSunGoto(false);
    }
  }, [isConnected]);

  useEffect(() => {
    if (prefs.shootingMode !== 'solar_system') {
      setConfirmSunGoto(false);
    }
  }, [prefs.shootingMode]);

  const isRemoteHttps = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const h = window.location.hostname;
    return (
      window.location.protocol === 'https:' &&
      h !== 'localhost' &&
      h !== '127.0.0.1' &&
      !h.endsWith('.local')
    );
  }, []);

  const selectedSummary = useMemo(() => {
    if (!selected) return null;
    const obsTimeMs = observer.useLiveTime ? Date.now() : observer.timestampMs;
    const center = resolveSelectedCenterCoords(selected, obsTimeMs);
    const raHours = ((center.ra / 15) % 24 + 24) % 24;
    const decDeg = center.dec;
    const lstDeg = getLSTDeg(obsTimeMs, observer.lon);
    const hz = equatorialToHorizontal(center.ra, center.dec, lstDeg, observer.lat);
    let label = '';
    if (selected.kind === 'dso') {
      label = selected.data.koName
        ? `${selected.data.id} (${selected.data.koName})`
        : selected.data.id;
    } else if (selected.kind === 'planet') {
      label = selected.data.koName || selected.data.name || selected.data.id;
    } else if (selected.kind === 'double') {
      label = formatObjectDisplayName(selected.data.name || selected.data.bayer || selected.data.disc, selected.data.koName, 'ko');
    } else {
      label = formatObjectDisplayName(
        selected.data.name || selected.data.bayer || selected.data.id,
        selected.data.koName,
        'ko'
      );
    }
    const solarSystemId =
      selected.kind === 'planet' && SOLAR_SYSTEM_IDS.has(selected.data.id)
        ? selected.data.id
        : undefined;
    return {
      label,
      raDeg: center.ra,
      raHours,
      decDeg,
      altDeg: hz.altDeg,
      azDeg: hz.azDeg,
      solarSystemId,
    };
  }, [selected, observer]);

  // Keep selected exposure/filter aligned with detected model capabilities
  useEffect(() => {
    if (status.filters.length > 0 && !status.filters.some((f) => f.key === prefs.filterKey)) {
      onChangePrefs((prev) => ({ ...prev, filterKey: status.filters[0].key }));
    }
  }, [status.filters, prefs.filterKey, onChangePrefs]);

  useEffect(() => {
    if (status.exposures.length > 0 && !status.exposures.some((e) => e.name === prefs.exposure)) {
      const fallback = status.exposures[status.exposures.length - 1]?.name ?? '15';
      onChangePrefs((prev) => ({ ...prev, exposure: fallback }));
    }
  }, [status.exposures, prefs.exposure, onChangePrefs]);

  // Keep dark frame exposure & gain aligned when toggling Wide vs Tele or when model capabilities load
  useEffect(() => {
    const validExps = darkWide
      ? status.wideExposures && status.wideExposures.length > 0
        ? status.wideExposures
        : status.exposures.filter((e) => e.seconds <= 30)
      : status.exposures.filter((e) => e.seconds >= 0.5 || e.name === '1/30');
    if (validExps.length > 0 && !validExps.some((e) => e.name === darkExposure)) {
      const preferred =
        validExps.find((e) => e.name === '15')?.name ??
        validExps.find((e) => e.name === '10')?.name ??
        validExps[validExps.length - 1].name;
      setDarkExposure(preferred);
    }

    const validGains = darkWide
      ? status.wideGains && status.wideGains.length > 0
        ? status.wideGains
        : status.gains
      : status.gains;
    if (validGains.length > 0 && !validGains.some((g) => g.value === darkGain)) {
      const nearest = validGains.reduce((best, cur) =>
        Math.abs(cur.value - darkGain) < Math.abs(best.value - darkGain) ? cur : best
      );
      setDarkGain(nearest.value);
    }
  }, [darkWide, darkExposure, darkGain, status.exposures, status.wideExposures, status.gains, status.wideGains]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const connLabel =
    status.connectionState === 'connected'
      ? status.isSimulated
        ? `시뮬레이션 모드 · ${status.modelName || 'DWARF'}`
        : `연결됨 · ${status.modelName || 'DWARF'}`
      : status.connectionState === 'connecting'
      ? '연결 중...'
      : status.connectionState === 'occupied'
      ? '앱 점유 충돌 (4409)'
      : status.connectionState === 'error'
      ? '연결 오류'
      : '연결 안 됨';

  const teleExposures = status.exposures;
  const teleGains = status.gains;
  const wideExposures =
    status.wideExposures && status.wideExposures.length > 0
      ? status.wideExposures
      : status.exposures.filter((e) => e.seconds <= 30);
  const wideGains =
    status.wideGains && status.wideGains.length > 0 ? status.wideGains : status.gains;
  const longExposures = status.exposures.filter((e) => e.seconds >= 0.5 || e.name === '1/30');
  const monitorChannel: 'tele' | 'wide' = prefs.activeCameraChannel === 'wide' ? 'wide' : 'tele';
  const teleExpRangeLabel =
    teleExposures.length > 0
      ? `${teleExposures[0].name}s~${teleExposures[teleExposures.length - 1].name}s`
      : '1/10000s~180s';
  const wideExpRangeLabel =
    wideExposures.length > 0
      ? `${wideExposures[0].name}s~${wideExposures[wideExposures.length - 1].name}s`
      : '1/10000s~30s';
  const teleGainMax = teleGains.length > 0 ? teleGains[teleGains.length - 1].value : 240;
  const wideGainMax = wideGains.length > 0 ? wideGains[wideGains.length - 1].value : 240;

  const isTeleParamDirty = Boolean(
    isConnected &&
      status.lastCaptureParams &&
      (status.lastCaptureParams.exposureName !== prefs.exposure ||
        status.lastCaptureParams.expMode !== prefs.teleExpMode ||
        status.lastCaptureParams.gain !== prefs.gain ||
        status.lastCaptureParams.filterKey !== prefs.filterKey ||
        status.lastCaptureParams.stackCount !== prefs.stackCount ||
        (status.lastCaptureParams.binning ?? '1x1') !== prefs.binning ||
        (status.lastCaptureParams.stackFormat ?? 'fits') !== prefs.stackFormat)
  );
  const isWideParamDirty = Boolean(
    isConnected &&
      status.lastWideCaptureParams &&
      (status.lastWideCaptureParams.exposureName !== prefs.wideExposure ||
        status.lastWideCaptureParams.expMode !== prefs.wideExpMode ||
        status.lastWideCaptureParams.gain !== prefs.wideGain ||
        status.lastWideCaptureParams.stackCount !== prefs.wideStackCount)
  );
  const isActiveParamDirty = paramLensTab === 'wide' ? isWideParamDirty : isTeleParamDirty;

  // Switching Monitor Main/PIP never mutates Parameter editing tabs or applies draft prefs
  const handleSwapMonitorChannel = (next: 'tele' | 'wide') => {
    if (onSwitchCameraChannel) {
      void onSwitchCameraChannel(next);
    } else {
      onChangePrefs((prev) => ({ ...prev, activeCameraChannel: next }));
    }
  };

  const resolveSolarTargetCoords = (targetId: string): { raHours: number; decDeg: number } => {
    const obsTimeMs = observer.useLiveTime ? Date.now() : observer.timestampMs;
    const body = getSolarSystemBodies(obsTimeMs).find((b) => b.id === targetId);
    if (!body) return { raHours: 0, decDeg: 0 };
    return {
      raHours: ((body.ra / 15) % 24 + 24) % 24,
      decDeg: body.dec,
    };
  };

  return (
    <div
      className="no-print fixed inset-0 z-[115] flex items-center justify-center p-2 sm:p-4 bg-black/65"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="DWARF 스마트 망원경 제어 콘솔"
    >
      <div
        className={`w-full max-w-[880px] max-h-[92vh] border shadow-2xl flex flex-col overflow-hidden ${ui.panel}`}
        style={{ borderRadius: '8px' }}
      >
        {/* Modal Header */}
        <div
          className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${ui.header}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Compass className={`w-4 h-4 shrink-0 ${ui.accentText}`} />
            <div className="min-w-0">
              <h2 className={`text-[13px] font-bold tracking-[-0.03em] truncate ${ui.textPrimary}`}>
                DWARF 스마트 망원경 직접 제어
              </h2>
              <p className={`text-[10px] font-mono tabular-nums truncate ${ui.textMuted}`}>
                {connLabel}
                {status.host ? ` · ${status.host}` : ''}
                {status.bodyMode !== 'unknown'
                  ? ` · ${status.bodyMode === 'eq' ? 'EQ(적도의)' : 'AZI(경위대)'}`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="DWARF 제어창 닫기"
            className={`p-1.5 border cursor-pointer transition-colors ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto astro-scroll p-3 space-y-3 text-[11.5px]">
          {isRemoteHttps && (
            <div
              className={`px-2.5 py-2 border text-[10.5px] leading-relaxed ${ui.panelMuted} ${ui.border}`}
              style={{ borderRadius: '5px' }}
            >
              <strong className={ui.textPrimary}>로컬 Wi-Fi 안내:</strong> 현재 원격 HTTPS 웹 환경에서
              실행 중입니다. 원격 서버는 가정 내 망원경 IP(<code>192.168.x.x</code>)에 접근할 수
              없으므로, 실제 망원경 연동 시 NoxChart 데스크톱 앱(Electron) 또는 로컬 PC 서버(
              <code>npm run dev</code>)를 망원경과 같은 Wi-Fi에서 실행해 주세요.
            </div>
          )}

          {/* Connection: one-line summary while connected; full settings on demand */}
          {isConnected && (
            <div
              className={`px-2.5 py-1.5 border flex items-center gap-2 ${ui.panelMuted} ${ui.border}`}
              style={{ borderRadius: '8px' }}
            >
              <span className="inline-block w-2 h-2 rounded-full shrink-0 bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]" />
              <span className={`text-[11px] font-semibold truncate ${ui.textPrimary}`}>
                {status.modelName || 'DWARF'}
              </span>
              <span className={`text-[10px] font-mono truncate ${ui.textMuted}`}>{status.host}</span>
              <button
                type="button"
                onClick={() => setShowConnDetails((v) => !v)}
                aria-expanded={showConnDetails}
                className={`ml-auto px-2 py-0.5 border text-[10px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  showConnDetails ? act : ui.buttonIdle
                }`}
                style={{ borderRadius: '6px' }}
              >
                <span>연결 설정·장치</span>
                {showConnDetails ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>
          )}

          {(!isConnected || showConnDetails) && (
          <div
            className={`p-2.5 border space-y-2 ${ui.panelMuted} ${ui.border}`}
            style={{ borderRadius: '8px' }}
          >
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[165px]">
                <label className={`block text-[10px] mb-1 ${ui.textMuted}`}>
                  망원경 IP / 호스트명 (포트 :9900 / :8082)
                </label>
                <input
                  type="text"
                  value={prefs.host}
                  disabled={isConnected || isConnecting}
                  onChange={(e) =>
                    onChangePrefs((prev) => ({ ...prev, host: e.target.value }))
                  }
                  placeholder="예: 192.168.88.1 또는 192.168.0.50"
                  className={`w-full px-2 py-1.5 border font-mono text-[11.5px] ${ui.input}`}
                  style={{ borderRadius: '4px' }}
                />
              </div>

              <div className="w-[128px]">
                <label className={`block text-[10px] mb-1 ${ui.textMuted}`}>별칭 (선택)</label>
                <input
                  type="text"
                  value={hostLabelInput}
                  maxLength={24}
                  onChange={(e) => setHostLabelInput(e.target.value)}
                  placeholder="예: 홈 공유기"
                  className={`w-full px-2 py-1.5 border text-[11px] ${ui.input}`}
                  style={{ borderRadius: '4px' }}
                />
              </div>

              <div className="w-[140px]">
                <label className={`block text-[10px] mb-1 ${ui.textMuted}`}>모델 프로파일</label>
                <select
                  value={prefs.modelOverride}
                  disabled={isConnected || isConnecting}
                  onChange={(e) =>
                    onChangePrefs((prev) => ({
                      ...prev,
                      modelOverride: e.target.value as 'auto' | DwarfModelKey,
                    }))
                  }
                  className={`w-full px-2 py-1.5 border text-[11px] ${ui.input}`}
                  style={{ borderRadius: '4px' }}
                >
                  <option value="auto">자동 감지 (/deviceInfo)</option>
                  <option value="dwarfmini">DWARF mini</option>
                  <option value="dwarf3">DWARF 3</option>
                  <option value="dwarf2">DWARF II</option>
                </select>
              </div>

              {onSaveHost && (
                <button
                  type="button"
                  disabled={!prefs.host.trim()}
                  onClick={() => {
                    const ok = onSaveHost(prefs.host, hostLabelInput, prefs.modelOverride);
                    if (ok && hostLabelInput.trim()) setHostLabelInput('');
                  }}
                  title="현재 입력한 IP와 모델 설정을 목록에 저장"
                  className={`px-2.5 py-1.5 border font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                    isCurrentHostSaved ? ui.buttonIdle : ui.buttonSave
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  {isCurrentHostSaved && !hostLabelInput.trim() ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <BookmarkPlus className="w-3.5 h-3.5" />
                  )}
                  <span>{isCurrentHostSaved && !hostLabelInput.trim() ? '저장됨' : 'IP 저장'}</span>
                </button>
              )}

              {!isConnected ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isConnecting || !prefs.host.trim()}
                    onClick={() => void onConnect()}
                    className={`px-3 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${act}`}
                    style={{ borderRadius: '4px' }}
                  >
                    {isConnecting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wifi className="w-3.5 h-3.5" />
                    )}
                    <span>{isConnecting ? '연결 중' : '연결'}</span>
                  </button>
                  {onReconnect && (status.connectionState === 'error' || status.connectionState === 'occupied') && (
                    <button
                      type="button"
                      disabled={isConnecting || busyAction === 'reconnect'}
                      onClick={() => void onReconnect()}
                      title="기존 소켓과 제어 상태를 강제 초기화하고 새 세션으로 재연결"
                      className={`px-2.5 py-1.5 border font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <RotateCcw className={`w-3.5 h-3.5 ${busyAction === 'reconnect' ? 'animate-spin' : ''}`} />
                      <span>완전 재연결</span>
                    </button>
                  )}
                  {onConnectSimulator && (
                    <button
                      type="button"
                      disabled={isConnecting}
                      onClick={() => void onConnectSimulator()}
                      title="실물 망원경 없이 연결된 상태처럼 시뮬레이션 모드로 실행"
                      className={`px-2.5 py-1.5 border font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      시뮬레이션 연결
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  {onReconnect && (
                    <button
                      type="button"
                      disabled={
                        busyAction === 'reconnect' ||
                        busyAction === 'disconnect' ||
                        busyAction === 'reboot' ||
                        busyAction === 'shutdown'
                      }
                      onClick={() => void onReconnect()}
                      title="제어가 먹통이거나 응답이 멈췄을 때 연결을 완전히 끊고 새롭게 재연결"
                      className={`px-2.5 py-1.5 border font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <RotateCcw className={`w-3.5 h-3.5 ${busyAction === 'reconnect' ? 'animate-spin' : ''}`} />
                      <span>{busyAction === 'reconnect' ? '재연결 중' : '완전 재연결'}</span>
                    </button>
                  )}
                  {onRebootDevice && (
                    <button
                      type="button"
                      disabled={
                        busyAction === 'reconnect' ||
                        busyAction === 'disconnect' ||
                        busyAction === 'reboot' ||
                        busyAction === 'shutdown'
                      }
                      onClick={() =>
                        setConfirmPowerAction((prev) => (prev === 'reboot' ? null : 'reboot'))
                      }
                      title="망원경 장치 전원을 재부팅합니다 (2단계 확인)"
                      className={`px-2.5 py-1.5 border font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                        confirmPowerAction === 'reboot' ? act : ui.buttonIdle
                      }`}
                      style={{ borderRadius: '4px' }}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'reboot' ? 'animate-spin' : ''}`} />
                      <span>{busyAction === 'reboot' ? '재부팅 중' : '재부팅'}</span>
                    </button>
                  )}
                  {onShutdownDevice && (
                    <button
                      type="button"
                      disabled={
                        busyAction === 'reconnect' ||
                        busyAction === 'disconnect' ||
                        busyAction === 'reboot' ||
                        busyAction === 'shutdown'
                      }
                      onClick={() =>
                        setConfirmPowerAction((prev) => (prev === 'shutdown' ? null : 'shutdown'))
                      }
                      title="망원경 장치 전원을 끕니다 (2단계 확인)"
                      className={`px-2.5 py-1.5 border font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                        confirmPowerAction === 'shutdown'
                          ? theme === 'red'
                            ? 'bg-red-900/50 border-red-500/70 text-red-100'
                            : theme === 'white'
                            ? 'bg-red-100 border-red-500 text-red-900'
                            : 'bg-red-500/20 border-red-500/60 text-red-200'
                          : ui.buttonIdle
                      }`}
                      style={{ borderRadius: '4px' }}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{busyAction === 'shutdown' ? '종료 중' : '전원 끄기'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={
                      busyAction === 'disconnect' ||
                      busyAction === 'reconnect' ||
                      busyAction === 'reboot' ||
                      busyAction === 'shutdown'
                    }
                    onClick={() => void onDisconnect()}
                    className={`px-3 py-1.5 border font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>연결 해제</span>
                  </button>
                </div>
              )}
            </div>

            {isConnected && confirmPowerAction && (
              <div
                className={`px-3 py-2 border flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                  confirmPowerAction === 'shutdown'
                    ? theme === 'red'
                      ? 'bg-red-950/60 border-red-700/60 text-red-200'
                      : theme === 'white'
                      ? 'bg-red-50 border-red-400 text-red-900'
                      : 'bg-red-500/12 border-red-500/45 text-red-200'
                    : theme === 'red'
                    ? 'bg-amber-950/50 border-amber-700/50 text-amber-200'
                    : theme === 'white'
                    ? 'bg-amber-50 border-amber-400 text-amber-950'
                    : 'bg-amber-500/12 border-amber-500/45 text-amber-200'
                }`}
                style={{ borderRadius: '4px' }}
              >
                <span>
                  {confirmPowerAction === 'reboot'
                    ? '망원경 전원을 재부팅할까요? 현재 연결이 종료되며 재부팅까지 약 30~60초 소요됩니다.'
                    : '망원경 전원을 완전히 끌까요? 다시 켜려면 본체의 전원 버튼을 눌러야 합니다.'}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction === 'reboot' || busyAction === 'shutdown'}
                    onClick={() => {
                      const action = confirmPowerAction;
                      setConfirmPowerAction(null);
                      if (action === 'reboot' && onRebootDevice) {
                        void onRebootDevice();
                      } else if (action === 'shutdown' && onShutdownDevice) {
                        void onShutdownDevice();
                      }
                    }}
                    className={`px-2.5 py-1 border text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                      confirmPowerAction === 'shutdown'
                        ? 'bg-red-600/80 border-red-400/70 text-white hover:bg-red-600'
                        : 'bg-amber-600/80 border-amber-400/70 text-white hover:bg-amber-600'
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    {confirmPowerAction === 'reboot' ? '재부팅 실행' : '전원 끄기 실행'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPowerAction(null)}
                    className={`px-2.5 py-1 border text-[11px] font-medium cursor-pointer whitespace-nowrap ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    취소
                  </button>
                </div>
              </div>
            )}

            {isConnected && (onSetRgbLight || onSetPowerIndicator || onSetMasterLock) && (
              <div className={`pt-1.5 border-t flex flex-wrap items-center gap-1.5 text-[10px] ${ui.divider}`}>
                <span className={`font-semibold mr-0.5 ${ui.textMuted}`}>본체 LED · 제어권:</span>
                {onSetRgbLight && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void onSetRgbLight(!(status.rgbLightOn ?? true))}
                    title="DWARF 전면 RGB 링 LED 켜기/끄기 (암순응 보호)"
                    className={`px-2 py-0.5 border font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 ${
                      status.rgbLightOn ? act : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    <Lightbulb className="w-3 h-3" />
                    <span>
                      RGB 링 LED {status.rgbLightOn === null ? '' : status.rgbLightOn ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}
                {onSetPowerIndicator && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void onSetPowerIndicator(!(status.powerIndOn ?? true))}
                    title="본체 전원 표시 LED 켜기/끄기"
                    className={`px-2 py-0.5 border font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 ${
                      status.powerIndOn ? act : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    <Power className="w-3 h-3" />
                    <span>
                      전원 LED {status.powerIndOn === null ? '' : status.powerIndOn ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}
                {onSetMasterLock && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void onSetMasterLock(!(status.hostLock ?? false))}
                    title="다른 앱/클라이언트의 호스트 제어권 탈취를 방지하는 Master Lock 토글"
                    className={`px-2 py-0.5 border font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 ${
                      status.hostLock ? act : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    {status.hostLock ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    <span>호스트 잠금 {status.hostLock ? 'ON' : 'OFF'}</span>
                  </button>
                )}
                {status.hostSlaveMode !== null && (
                  <span className={`ml-auto font-mono text-[9.5px] ${ui.textMuted}`}>
                    세션: {status.hostSlaveMode === 0 ? 'Host (제어권 보유)' : 'Slave (관찰 모드)'}
                  </span>
                )}
              </div>
            )}

            {prefs.savedHosts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className={`font-medium ${ui.textMuted}`}>저장된 IP:</span>
                {prefs.savedHosts.map((entry) => {
                  const active = prefs.host.trim().toLowerCase() === entry.host.toLowerCase();
                  return (
                    <div
                      key={entry.id}
                      className={`inline-flex items-center border overflow-hidden ${
                        active ? act : ui.buttonIdle
                      }`}
                      style={{ borderRadius: '4px' }}
                    >
                      <button
                        type="button"
                        disabled={isConnected || isConnecting}
                        onClick={() =>
                          onSelectSavedHost
                            ? onSelectSavedHost(entry)
                            : onChangePrefs((prev) => ({
                                ...prev,
                                host: entry.host,
                                modelOverride: entry.modelOverride ?? prev.modelOverride,
                              }))
                        }
                        title={
                          entry.label ? `${entry.label} (${entry.host})` : entry.host
                        }
                        className="px-2 py-0.5 font-mono cursor-pointer disabled:cursor-default flex items-center gap-1 whitespace-nowrap"
                      >
                        {entry.label && (
                          <span className="font-sans font-semibold">{entry.label}</span>
                        )}
                        <span className={entry.label ? 'opacity-80' : ''}>{entry.host}</span>
                      </button>
                      {onRemoveSavedHost && (
                        <button
                          type="button"
                          onClick={() => onRemoveSavedHost(entry.id)}
                          aria-label={`${entry.host} 저장 목록에서 삭제`}
                          title="저장 목록에서 삭제"
                          className="px-1 py-0.5 border-l border-current/20 opacity-70 hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {!isConnected && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className={ui.textMuted}>빠른 주소:</span>
                {['192.168.88.1', '127.0.0.1'].map((presetHost) => (
                  <button
                    key={presetHost}
                    type="button"
                    onClick={() => onChangePrefs((prev) => ({ ...prev, host: presetHost }))}
                    className={`px-1.5 py-0.5 border font-mono cursor-pointer ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    {presetHost === '192.168.88.1' ? '192.168.88.1 (AP 직결)' : '127.0.0.1 (로컬)'}
                  </button>
                ))}
                <span className={`ml-auto ${ui.textMuted}`}>
                  * DWARFLAB 모바일 앱이 열려 있으면 4409 충돌이 발생합니다.
                </span>
              </div>
            )}

            {/* DWARF mini RTSP Streaming URLs & USB-C Port Guide */}
            <div className={`pt-1.5 border-t ${ui.divider}`}>
              <button
                type="button"
                aria-expanded={showRtspGuide}
                onClick={() => setShowRtspGuide((prev) => !prev)}
                className={`w-full flex items-center justify-between gap-2 text-left text-[10px] py-0.5 cursor-pointer transition-colors ${ui.textSecondary} hover:opacity-90`}
              >
                <span className="flex items-center gap-1.5 font-semibold min-w-0">
                  <Info className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    DWARF mini 실시간 RTSP 스트리밍 주소(:554) · USB-C 포트 안내
                  </span>
                </span>
                <span className="flex items-center gap-1 shrink-0 font-mono text-[9.5px] opacity-80">
                  <span>{showRtspGuide ? '접기' : '보기'}</span>
                  {showRtspGuide ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </span>
              </button>

              {showRtspGuide && (
                <div
                  className={`mt-1.5 p-2.5 border space-y-2 text-[10.5px] leading-relaxed ${ui.panel} ${ui.border}`}
                  style={{ borderRadius: '5px' }}
                >
                  <div className="space-y-1.5">
                    <div className={`font-semibold flex items-center gap-1.5 ${ui.textPrimary}`}>
                      <Video className="w-3.5 h-3.5 shrink-0" />
                      <span>1. 실시간 라이브 영상 스트리밍 주소 (RTSP, 기본 포트 554 · DWARF 3 동일)</span>
                    </div>
                    <p className={`text-[10px] ${ui.textMuted}`}>
                      PC나 외부 플레이어(VLC, OBS 등)에서 수신할 때 사용하며 DWARF 3와 동일한 스트리밍 구조를 사용합니다. 별도의 포트 번호를 입력하지 않으면 RTSP 표준 포트인 554번으로 자동 연결됩니다.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {[
                        { label: '망원 렌즈 (Telephoto)', url: teleRtspUrl },
                        { label: '광각 렌즈 (Wide-angle)', url: wideRtspUrl },
                      ].map((row) => {
                        const copied = copiedRtspUrl === row.url;
                        return (
                          <div
                            key={row.url}
                            className={`px-2 py-1.5 border flex items-center justify-between gap-2 ${ui.panelMuted} ${ui.border}`}
                            style={{ borderRadius: '4px' }}
                          >
                            <div className="min-w-0">
                              <div className={`text-[9.5px] font-medium ${ui.textMuted}`}>
                                {row.label}
                              </div>
                              <div className={`font-mono text-[10px] truncate ${ui.textPrimary}`}>
                                {row.url}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopyRtspUrl(row.url)}
                              title={`${row.url} 복사`}
                              className={`px-1.5 py-0.5 border text-[9.5px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                                copied ? act : ui.buttonIdle
                              }`}
                              style={{ borderRadius: '3px' }}
                            >
                              {copied ? (
                                <>
                                  <Check className="w-2.5 h-2.5" />
                                  <span>복사됨</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-2.5 h-2.5" />
                                  <span>복사</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    <p className={`text-[10px] ${ui.textMuted}`}>
                      ※ 가정용 공유기(STA) 모드 사용 시 <code className="font-mono">192.168.88.1</code> 대신{' '}
                      <strong className={ui.textSecondary}>
                        DWARFLAB 앱 &gt; 설정(Settings) &gt; 내 기기(My Device) &gt; IP 주소
                      </strong>
                      에 표시된 기기 IP를 입력해야 합니다.
                    </p>
                  </div>

                  <div className={`pt-2 border-t space-y-1 ${ui.divider}`}>
                    <div className={`font-semibold flex items-center gap-1.5 ${ui.textPrimary}`}>
                      <Usb className="w-3.5 h-3.5 shrink-0" />
                      <span>2. 물리적 연결 포트 (USB-C) 및 외부 플레이어 주의사항</span>
                    </div>
                    <p className={`text-[10px] ${ui.textSecondary}`}>
                      드워프 미니 본체 측면에는 <strong className={ui.textPrimary}>USB-C 포트 1개</strong>만 탑재되어 있으며,
                      충전 및 PC/스마트폰 데이터 전송(RAW 파일 백업 등) 용도로 사용됩니다. HDMI 같은 별도의 영상 출력 단자는 없으며
                      라이브 뷰는 <strong className={ui.textPrimary}>Wi-Fi(RTSP/HTTP) 네트워크 스트리밍</strong>을 통해서만 지원됩니다.
                    </p>
                    <ul className={`text-[10px] space-y-0.5 list-disc pl-4 ${ui.textMuted}`}>
                      <li>
                        <strong className={ui.textSecondary}>앱 실행 필수:</strong> 외부 플레이어(VLC, OBS 등)에서 RTSP 주소를 열기 전에,
                        먼저 스마트폰 DWARFLAB 앱에서 기기를 연결하고 <strong className={ui.textSecondary}>[LIVE]</strong> 버튼을 눌러
                        카메라 화면을 띄워둔 상태여야 스트림이 활성화됩니다.
                      </li>
                      <li>
                        <strong className={ui.textSecondary}>동일 네트워크:</strong> 드워프 미니와 영상을 볼 PC/태블릿이 반드시 같은 Wi-Fi 네트워크에 연결되어 있어야 합니다.
                      </li>
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </div>
          )}

          {/* Action Notice / Error Banner */}
          {(actionNotice || status.lastError) && (
            <div
              className={`px-2.5 py-1.5 border flex items-center justify-between gap-2 text-[11px] ${
                actionNotice?.type === 'ok'
                  ? `${ui.border} ${ui.panelMuted} ${ui.accentText}`
                  : theme === 'white'
                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                  : 'border-rose-500/50 bg-rose-950/35 text-rose-200'
              }`}
              style={{ borderRadius: '5px' }}
            >
              <span className="truncate">{actionNotice?.text || status.lastError}</span>
              {actionNotice && (
                <button
                  type="button"
                  onClick={onClearNotice}
                  className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Telemetry Readout Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className={`px-2.5 py-2 border ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
              <div className={`text-[9.5px] flex items-center gap-1 ${ui.textMuted}`}>
                <Battery className="w-3 h-3" />
                <span>배터리</span>
              </div>
              <div className={`mt-0.5 font-mono text-[13px] font-bold tabular-nums ${ui.textPrimary}`}>
                {status.batteryPct !== null ? `${status.batteryPct}%` : '—'}
              </div>
            </div>
            <div className={`px-2.5 py-2 border ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
              <div className={`text-[9.5px] flex items-center gap-1 ${ui.textMuted}`}>
                <Thermometer className="w-3 h-3" />
                <span>본체 / 센서 온도</span>
              </div>
              <div className={`mt-0.5 font-mono text-[13px] font-bold tabular-nums ${ui.textPrimary}`}>
                {status.temperatureC !== null ? `${status.temperatureC}°C` : '—'}
                {status.cmosTempTeleC !== null ? ` / ${status.cmosTempTeleC}°` : ''}
              </div>
            </div>
            <div
              className={`px-2.5 py-2 border ${ui.panelMuted} ${ui.border}`}
              style={{ borderRadius: '5px' }}
              title={
                isConnected && !(status.sdTotalMb && status.sdTotalMb > 0)
                  ? 'DWARF mini는 내장 eMMC 메모리를 사용하며, 펌웨어가 별도 SD 용량을 0으로 보고할 수 있습니다 (별 정렬 여부와 무관).'
                  : undefined
              }
            >
              <div className={`text-[9.5px] flex items-center gap-1 ${ui.textMuted}`}>
                <HardDrive className="w-3 h-3" />
                <span>{status.modelKey === 'dwarfmini' ? '저장공간 (eMMC)' : 'SD 저장공간'}</span>
              </div>
              <div className={`mt-0.5 font-mono text-[13px] font-bold tabular-nums ${ui.textPrimary}`}>
                {status.sdTotalMb !== null && status.sdTotalMb > 0
                  ? `${status.sdAvailableMb !== null ? (status.sdAvailableMb / 1024).toFixed(1) : '—'} GB / ${(status.sdTotalMb / 1024).toFixed(0)}G`
                  : isConnected
                  ? '내장 eMMC (미응답)'
                  : '—'}
              </div>
            </div>
            <div
              className={`px-2.5 py-2 border ${ui.panelMuted} ${ui.border}`}
              style={{ borderRadius: '5px' }}
              title={
                isConnected && status.rotationDeg === null
                  ? '별 정렬과 무관 — 모터 원점 리셋이 필요(-14520)하거나 EQ 모드 회전축 잠김(-14511) 상태입니다.'
                  : undefined
              }
            >
              <div className={`text-[9.5px] flex items-center gap-1 ${ui.textMuted}`}>
                <Crosshair className="w-3 h-3" />
                <span>모터 각도 (방위/고도)</span>
              </div>
              <div className={`mt-0.5 font-mono text-[13px] font-bold tabular-nums ${ui.textPrimary}`}>
                {status.rotationDeg !== null
                  ? `${status.rotationDeg.toFixed(1)}°`
                  : scopeHz
                  ? `약 ${scopeHz.azDeg.toFixed(0)}°`
                  : status.rotationLocked
                  ? '잠김(EQ)'
                  : status.rotationErrorCode === -14511
                  ? '리셋 실패'
                  : status.rotationErrorCode === -14520
                  ? '원점 필요'
                  : '—'}{' '}
                / {status.pitchDeg !== null ? `${status.pitchDeg.toFixed(1)}°` : '—'}
              </div>
            </div>
          </div>

          {/* Step 1: observation setup */}
          {isConnected && (
          <div className={`p-2.5 border space-y-2 ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '8px' }}>
          <div className="flex items-center gap-2">
            <span
              className={`min-w-[20px] h-[20px] px-1 flex items-center justify-center text-[10.5px] font-bold border ${act}`}
              style={{ borderRadius: '999px' }}
            >
              1
            </span>
            <span className={`text-[12px] font-bold ${ui.textPrimary}`}>관측 준비</span>
            <span className={`ml-auto text-[10px] ${ui.textMuted}`}>
              위치 준비 → 별 정렬 → 초점 순서로 한 번씩
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              onClick={() => void onPrepare(observer.lat, observer.lon)}
              title={`현재 관측지(${observer.lat.toFixed(2)}°, ${observer.lon.toFixed(2)}°)와 시간 동기화 후 천문 모드 진입`}
              className={`px-2 py-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${
                status.preparedAt ? act : ui.buttonIdle
              }`}
              style={{ borderRadius: '5px' }}
            >
              {busyAction === 'prepare' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>위치·천문 준비</span>
            </button>

            {status.calibrationState === 1 || status.calibrationState === 4 ? (
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => void onStopCalibration()}
                className={`px-2 py-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${act}`}
                style={{ borderRadius: '5px' }}
              >
                <Square className="w-3.5 h-3.5" />
                <span>별 정렬 중단</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!isConnected || Boolean(busyAction)}
                onClick={() => void onStartCalibration()}
                className={`px-2 py-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                style={{ borderRadius: '5px' }}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>별 정렬</span>
              </button>
            )}

            <button
              type="button"
              disabled={!isConnected || (status.autofocusState !== 1 && Boolean(busyAction))}
              onClick={() =>
                status.autofocusState === 1 ? void onStopAutofocus() : void onRunAutofocus(false)
              }
              className={`px-2 py-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${
                status.autofocusState === 1 ? act : ui.buttonIdle
              }`}
              style={{ borderRadius: '5px' }}
            >
              <Focus className="w-3.5 h-3.5" />
              <span>{status.autofocusState === 1 ? 'AF 중단' : '정밀 AF'}</span>
            </button>

            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction) || status.autofocusState === 1}
              onClick={() => void onRunAutofocus(true)}
              className={`px-2 py-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
              style={{ borderRadius: '5px' }}
            >
              <Focus className="w-3.5 h-3.5" />
              <span>빠른 AF (무한대)</span>
            </button>
          </div>
          </div>
          )}

          {/* Live Operation Status Bar */}
          <div
            className={`px-2.5 py-1.5 border flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] font-mono tabular-nums ${ui.panelMuted} ${ui.border}`}
            style={{ borderRadius: '5px' }}
          >
            <span>
              정렬:{' '}
              <strong className={ui.textPrimary}>
                {formatOperationLabel(status.calibrationState, '진행 중')}
              </strong>
            </span>
            <span>
              GoTo:{' '}
              <strong className={ui.textPrimary}>
                {formatOperationLabel(status.gotoState, '이동 중')}
              </strong>
            </span>
            <span>
              추적:{' '}
              <strong className={status.trackingState === 1 ? ui.accentText : ui.textPrimary}>
                {status.trackingState === 1 ? `추적 중 (${status.activeTargetName || '대상'})` : '정지'}
              </strong>
            </span>
            <span>
              촬영:{' '}
              <strong className={status.captureState === 1 ? ui.accentText : ui.textPrimary}>
                {status.captureState === 1
                  ? `스태킹 중 (${status.stackedCount}/${status.totalFrameCount || '?'})`
                  : '대기'}
              </strong>
            </span>
            {status.focusPosition !== null && (
              <span>
                초점 위치: <strong className={ui.textPrimary}>{status.focusPosition}</strong>
              </span>
            )}
          </div>

          {/* Sub-Tabs */}
          <div className={`grid grid-cols-4 gap-1 border-b pb-2 ${ui.divider}`}>
            {[
              { id: 'goto' as const, step: '2', label: '천체로 이동', icon: Crosshair },
              { id: 'capture' as const, step: '3', label: '촬영·실시간 화면', icon: Camera },
              { id: 'motor' as const, step: '', label: '축 리셋·모터', icon: Sliders },
              { id: 'dark' as const, step: '', label: '다크프레임·로그', icon: Moon },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`py-1.5 px-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    active ? act : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '5px' }}
                >
                  {t.step ? (
                    <span
                      className={`shrink-0 min-w-[16px] h-[16px] px-0.5 flex items-center justify-center text-[9.5px] font-bold border ${
                        active ? 'border-current' : ui.border
                      }`}
                      style={{ borderRadius: '999px' }}
                    >
                      {t.step}
                    </span>
                  ) : (
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab 1: GoTo */}
          {activeTab === 'goto' && (
            <div className="space-y-3">
              {/* Active GoTo Banner — always shown while slewing/solving even if no chart target is selected */}
              {(status.gotoState === 1 || status.gotoState === 4) && (
                <div
                  className={`px-2.5 py-2 border flex flex-wrap items-center justify-between gap-2 ${ui.panelMuted} ${ui.border}`}
                  style={{ borderRadius: '6px' }}
                >
                  <div className="flex items-center gap-2 text-[11px]">
                    <Loader2 className={`w-3.5 h-3.5 animate-spin shrink-0 ${ui.accentText}`} />
                    <span className={`font-semibold ${ui.textPrimary}`}>
                      {status.activeTargetName || '대상'}{' '}
                      {status.oneClickGotoActive && status.oneClickGotoPhase
                        ? `원클릭 GoTo — ${status.oneClickGotoPhase}`
                        : status.gotoState === 4
                        ? '플레이트 솔빙(정밀 보정) 중...'
                        : 'GoTo 이동 중...'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!isConnected}
                    onClick={() => void onStopGoto()}
                    className={`px-2.5 py-1 border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 ${act}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <Square className="w-3 h-3" />
                    <span>GoTo 중단</span>
                  </button>
                </div>
              )}

              {/* Sky Alignment Sync Status Banner */}
              {status.isSynced && (
                <div
                  className={`px-2.5 py-2 border flex flex-wrap items-center justify-between gap-2 ${ui.panelMuted} ${ui.border}`}
                  style={{ borderRadius: '6px' }}
                >
                  <div className="flex items-center gap-2 text-[11px]">
                    <Target className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
                    <span className={`font-semibold ${ui.textPrimary}`}>
                      성도 기준 정렬 동기화됨: {status.syncedTargetName || '사용자 지정 좌표'}
                    </span>
                  </div>
                  <span className={`text-[10px] ${ui.textMuted}`}>
                    별 정렬 미실행 상태에서도 동기화된 성도 좌표 기준으로 모터 GoTo가 동작합니다.
                  </span>
                </div>
              )}

              {/* Active Chart Selection Card */}
              <div
                className={`p-2.5 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[10.5px] font-semibold ${ui.textSecondary}`}>
                    성도에서 현재 선택한 천체
                  </span>
                  {selectedSummary && (
                    <span className={`font-mono text-[10px] tabular-nums ${ui.textMuted}`}>
                      고도 {selectedSummary.altDeg.toFixed(1)}° · 방위{' '}
                      {selectedSummary.azDeg.toFixed(0)}°
                    </span>
                  )}
                </div>

                {selectedSummary ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className={`text-[13px] font-bold truncate ${ui.textPrimary}`}>
                        {selectedSummary.label}
                      </div>
                      <div className={`text-[10.5px] font-mono tabular-nums ${ui.textMuted}`}>
                        RA {formatRA(selectedSummary.raDeg)} ({selectedSummary.raHours.toFixed(4)}h) · Dec{' '}
                        {formatDec(selectedSummary.decDeg)} ({selectedSummary.decDeg.toFixed(3)}°)
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {onSyncToTarget && (
                        <button
                          type="button"
                          disabled={!isConnected || Boolean(busyAction)}
                          onClick={() =>
                            void onSyncToTarget({
                              name: selectedSummary.label,
                              raHours: selectedSummary.raHours,
                              decDeg: selectedSummary.decDeg,
                              lat: observer.lat,
                              lon: observer.lon,
                            })
                          }
                          title="현재 망원경이 이 천체를 바라보고 있는 것으로 간주하여 성도와 정렬 동기화합니다."
                          className={`px-2.5 py-1.5 border font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 ${
                            status.isSynced ? act : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          <Target className="w-3.5 h-3.5" />
                          <span>현재 시야로 정렬(Sync)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!isConnected || Boolean(busyAction)}
                        onClick={() =>
                          void onGotoTarget({
                            name: selectedSummary.label,
                            raHours: selectedSummary.raHours,
                            decDeg: selectedSummary.decDeg,
                            solarSystemId: selectedSummary.solarSystemId,
                            lat: observer.lat,
                            lon: observer.lon,
                          })
                        }
                        className={`px-3 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${act}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>이 천체로 GoTo</span>
                      </button>
                      {onOneClickGotoTarget && (
                        <button
                          type="button"
                          disabled={!isConnected || Boolean(busyAction)}
                          onClick={() =>
                            void onOneClickGotoTarget({
                              name: selectedSummary.label,
                              raHours: selectedSummary.raHours,
                              decDeg: selectedSummary.decDeg,
                              solarSystemId: selectedSummary.solarSystemId,
                              lat: observer.lat,
                              lon: observer.lon,
                            })
                          }
                          title="미정렬 상태에서도 캘리브레이션과 GoTo를 한 번에 자동 수행합니다 (DWARF 원클릭 GoTo)"
                          className={`px-2.5 py-1.5 border font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                          style={{ borderRadius: '4px' }}
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>원클릭 GoTo (정렬+도입)</span>
                        </button>
                      )}
                      {(status.gotoState === 1 || status.gotoState === 4) && (
                        <button
                          type="button"
                          onClick={() => void onStopGoto()}
                          className={`px-2.5 py-1.5 border font-semibold cursor-pointer ${ui.buttonIdle}`}
                          style={{ borderRadius: '4px' }}
                        >
                          GoTo 중단
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className={`text-[11px] ${ui.textMuted}`}>
                    성도에서 별, 은하, 성운, 행성, 달 등을 클릭하면 여기에서 곧바로 정렬 동기화(Sync) 또는 GoTo 할 수 있습니다.
                  </div>
                )}
              </div>

              {/* Manual Coordinate GoTo */}
              <div
                className={`p-2.5 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                <div className={`text-[10.5px] font-semibold ${ui.textSecondary}`}>
                  직접 좌표 입력 GoTo (J2000 적경 시 / 적위 도)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                  <div>
                    <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>대상 이름</label>
                    <input
                      type="text"
                      value={manualTargetName}
                      onChange={(e) => setManualTargetName(e.target.value)}
                      className={`w-full px-2 py-1.5 border text-[11px] ${ui.input}`}
                      style={{ borderRadius: '4px' }}
                    />
                  </div>
                  <div>
                    <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>
                      적경 RA (시간 0~24)
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      min={0}
                      max={24}
                      value={manualRaHours}
                      onChange={(e) => setManualRaHours(e.target.value)}
                      className={`w-full px-2 py-1.5 border font-mono text-[11px] ${ui.input}`}
                      style={{ borderRadius: '4px' }}
                    />
                  </div>
                  <div>
                    <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>
                      적위 Dec (-90~+90°)
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      min={-90}
                      max={90}
                      value={manualDecDeg}
                      onChange={(e) => setManualDecDeg(e.target.value)}
                      className={`w-full px-2 py-1.5 border font-mono text-[11px] ${ui.input}`}
                      style={{ borderRadius: '4px' }}
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onSyncToTarget && (
                      <button
                        type="button"
                        disabled={!isConnected || Boolean(busyAction)}
                        onClick={() =>
                          void onSyncToTarget({
                            name: manualTargetName.trim() || 'Target',
                            raHours: Number(manualRaHours),
                            decDeg: Number(manualDecDeg),
                            lat: observer.lat,
                            lon: observer.lon,
                          })
                        }
                        title="입력한 적경/적위 좌표를 현재 망원경 시야로 정렬 동기화합니다."
                        className={`px-2 py-1.5 border font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <Target className="w-3.5 h-3.5" />
                        <span>Sync</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!isConnected || Boolean(busyAction)}
                      onClick={() =>
                        void onGotoTarget({
                          name: manualTargetName.trim() || 'Target',
                          raHours: Number(manualRaHours),
                          decDeg: Number(manualDecDeg),
                        })
                      }
                      className={`flex-1 px-2.5 py-1.5 border font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>좌표 GoTo</span>
                    </button>
                    {onOneClickGotoTarget && (
                      <button
                        type="button"
                        disabled={!isConnected || Boolean(busyAction)}
                        onClick={() =>
                          void onOneClickGotoTarget({
                            name: manualTargetName.trim() || 'Target',
                            raHours: Number(manualRaHours),
                            decDeg: Number(manualDecDeg),
                            lat: observer.lat,
                            lon: observer.lon,
                          })
                        }
                        title="캘리브레이션 + 좌표 GoTo 원클릭 실행"
                        className={`px-2 py-1.5 border font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>원클릭</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* EQ Polar Alignment (Polar Alignment Solving) */}
              {onStartEqSolving && (
                <div
                  className={`p-2.5 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                  style={{ borderRadius: '6px' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className={`text-[10.5px] font-semibold flex items-center gap-1.5 ${ui.textSecondary}`}>
                        <Compass className="w-3.5 h-3.5" />
                        <span>EQ 극축 정렬 (Polar Alignment Solving)</span>
                      </div>
                      <p className={`text-[10px] mt-0.5 ${ui.textMuted}`}>
                        적도의 웨지 장착 후 별 인식으로 방위각(Azimuth)·고도각(Altitude) 오차를 측정합니다.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {status.eqSolvingState === 1 || status.eqSolvingState === 4 ? (
                        <button
                          type="button"
                          disabled={!isConnected}
                          onClick={() => onStopEqSolving && void onStopEqSolving()}
                          className={`px-2.5 py-1.5 border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${act}`}
                          style={{ borderRadius: '4px' }}
                        >
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>극축 측정 중단</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!isConnected || Boolean(busyAction)}
                          onClick={() => void onStartEqSolving(observer.lat, observer.lon)}
                          className={`px-2.5 py-1.5 border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                          style={{ borderRadius: '4px' }}
                        >
                          <Compass className="w-3.5 h-3.5" />
                          <span>극축 오차 측정 시작</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {(status.eqAziErrDeg !== null || status.eqAltErrDeg !== null) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[
                        {
                          label: '방위각 오차 (Azimuth)',
                          err: status.eqAziErrDeg,
                          posDir: '시계 방향 회전',
                          negDir: '반시계 방향 회전',
                        },
                        {
                          label: '고도각 오차 (Altitude)',
                          err: status.eqAltErrDeg,
                          posDir: '웨지 위로 올림',
                          negDir: '웨지 아래로 내림',
                        },
                      ].map((axis) => {
                        const absErr = axis.err !== null ? Math.abs(axis.err) : null;
                        const qualityLabel =
                          absErr === null
                            ? '—'
                            : absErr <= 0.1
                            ? '우수 (≤0.1°)'
                            : absErr <= 0.5
                            ? '미세 조정'
                            : '조정 필요';
                        const qualityClass =
                          absErr === null
                            ? ui.textMuted
                            : absErr <= 0.1
                            ? theme === 'white'
                              ? 'text-emerald-700'
                              : 'text-emerald-400'
                            : absErr <= 0.5
                            ? theme === 'white'
                              ? 'text-amber-700'
                              : 'text-amber-300'
                            : theme === 'white'
                            ? 'text-rose-700'
                            : 'text-rose-300';
                        const dirHint =
                          axis.err === null
                            ? '측정 대기'
                            : Math.abs(axis.err) <= 0.05
                            ? '정렬 완료'
                            : axis.err > 0
                            ? axis.posDir
                            : axis.negDir;
                        return (
                          <div
                            key={axis.label}
                            className={`px-2.5 py-2 border flex items-center justify-between gap-2 ${ui.panel} ${ui.border}`}
                            style={{ borderRadius: '4px' }}
                          >
                            <div>
                              <div className={`text-[9.5px] ${ui.textMuted}`}>{axis.label}</div>
                              <div className={`font-mono text-[13px] font-bold tabular-nums ${ui.textPrimary}`}>
                                {absErr !== null ? `${absErr.toFixed(2)}°` : '—'}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className={`text-[10px] font-semibold ${qualityClass}`}>
                                {qualityLabel}
                              </div>
                              <div className={`text-[10px] ${ui.textSecondary}`}>{dirHint}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Live Camera Monitor + Shooting Modes + Live Manual Focus + Motor Joystick + Capture */}
          {activeTab === 'capture' && (
            <div className="space-y-2.5">
              {/* Official DWARF mini 5-Mode Bar + Mode-Specific Controls */}
              <div
                className={`p-2.5 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`text-[10px] font-semibold mr-1 ${ui.textSecondary}`}>
                      촬영 모드
                    </span>
                    <div
                      className={`inline-flex flex-wrap border overflow-hidden ${ui.border}`}
                      style={{ borderRadius: '4px' }}
                      role="tablist"
                      aria-label="DWARF mini 촬영 모드 선택"
                    >
                      {DWARF_SHOOTING_MODES.map((m, idx) => {
                        const active = prefs.shootingMode === m.key;
                        return (
                          <button
                            key={m.key}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            disabled={Boolean(busyAction)}
                            onClick={() => {
                              if (onSelectShootingMode) {
                                void onSelectShootingMode(m.key);
                              } else {
                                onChangePrefs((prev) => ({ ...prev, shootingMode: m.key }));
                              }
                            }}
                            title={m.hint}
                            className={`px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-55 transition-colors ${
                              idx > 0 ? `border-l ${ui.border}` : ''
                            } ${active ? act : ui.buttonIdle}`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <span className={`text-[10px] ${ui.textMuted}`}>
                    {DWARF_SHOOTING_MODES.find((m) => m.key === prefs.shootingMode)?.hint}
                  </span>
                </div>

                {/* Contextual Controls per Selected Mode */}
                {prefs.shootingMode === 'general' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-current/10">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`text-[9.5px] font-semibold ${ui.textMuted}`}>일반 서브모드:</span>
                      {DWARF_GENERAL_SUB_MODES.map((sub) => {
                        const active = prefs.generalSubMode === sub.key;
                        return (
                          <button
                            key={sub.key}
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => {
                              if (onSelectShootingMode) {
                                void onSelectShootingMode('general', { generalSubMode: sub.key });
                              } else {
                                onChangePrefs((prev) => ({ ...prev, generalSubMode: sub.key }));
                              }
                            }}
                            className={`px-2 py-0.5 border text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                              active ? act : ui.buttonIdle
                            }`}
                            style={{ borderRadius: '4px' }}
                          >
                            {sub.key === 'photo' && <Camera className="w-3 h-3" />}
                            {sub.key === 'burst' && <Layers className="w-3 h-3" />}
                            {sub.key === 'video' && <Video className="w-3 h-3" />}
                            {sub.key === 'timelapse' && <Clock className="w-3 h-3" />}
                            <span>{sub.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {prefs.generalSubMode === 'timelapse' && (
                      <div className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums">
                        <label className={ui.textMuted}>간격(초)</label>
                        <input
                          type="number"
                          min={1}
                          max={300}
                          value={prefs.timelapseIntervalSec}
                          onChange={(e) =>
                            onChangePrefs((prev) => ({
                              ...prev,
                              timelapseIntervalSec: Math.max(
                                1,
                                Math.min(300, Number(e.target.value) || 1)
                              ),
                            }))
                          }
                          className={`w-14 px-1.5 py-0.5 border text-[10.5px] ${ui.input}`}
                          style={{ borderRadius: '3px' }}
                        />
                        <label className={ui.textMuted}>매수</label>
                        <input
                          type="number"
                          min={1}
                          max={999}
                          value={prefs.timelapseCount}
                          onChange={(e) =>
                            onChangePrefs((prev) => ({
                              ...prev,
                              timelapseCount: Math.max(1, Math.min(999, Number(e.target.value) || 1)),
                            }))
                          }
                          className={`w-16 px-1.5 py-0.5 border text-[10.5px] ${ui.input}`}
                          style={{ borderRadius: '3px' }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {prefs.shootingMode === 'solar_system' && (
                  <div className="space-y-1.5 pt-1.5 border-t border-current/10">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className={`text-[9.5px] font-semibold mr-1 flex items-center gap-1 ${ui.textMuted}`}>
                        <Orbit className="w-3 h-3" />
                        <span>빠른 GoTo:</span>
                      </span>
                      {SOLAR_SYSTEM_QUICK_TARGETS.map((target) => (
                        <button
                          key={target.id}
                          type="button"
                          disabled={!isConnected || Boolean(busyAction)}
                          onClick={() => {
                            if (target.requiresNdFilter) {
                              setConfirmSunGoto(true);
                              return;
                            }
                            setConfirmSunGoto(false);
                            const coords = resolveSolarTargetCoords(target.id);
                            void onGotoTarget({
                              name: target.label,
                              raHours: coords.raHours,
                              decDeg: coords.decDeg,
                              solarSystemId: target.id,
                              lat: observer.lat,
                              lon: observer.lon,
                            });
                          }}
                          className={`px-2 py-0.5 border text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-45 ${
                            target.requiresNdFilter
                              ? theme === 'white'
                                ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                : 'border-amber-500/50 bg-amber-950/30 text-amber-200 hover:bg-amber-950/50'
                              : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          {target.id === 'Sun' && <Sun className="w-2.5 h-2.5" />}
                          {target.id === 'Moon' && <Moon className="w-2.5 h-2.5" />}
                          <span>{target.label}</span>
                        </button>
                      ))}
                    </div>

                    {confirmSunGoto && (
                      <div
                        className={`px-2.5 py-1.5 border flex flex-wrap items-center justify-between gap-2 text-[10.5px] ${
                          theme === 'white'
                            ? 'border-amber-400 bg-amber-50 text-amber-950'
                            : 'border-amber-500/60 bg-amber-950/40 text-amber-200'
                        }`}
                        style={{ borderRadius: '4px' }}
                      >
                        <span className="flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            태양 관측 전 <strong>전용 ND 태양 필터</strong>를 망원·광각 렌즈에 장착했는지 반드시 확인하세요. 미장착 시 센서가 영구 손상됩니다.
                          </span>
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmSunGoto(false);
                              const coords = resolveSolarTargetCoords('Sun');
                              void onGotoTarget({
                                name: '태양',
                                raHours: coords.raHours,
                                decDeg: coords.decDeg,
                                solarSystemId: 'Sun',
                                lat: observer.lat,
                                lon: observer.lon,
                              });
                            }}
                            className={`px-2 py-0.5 border text-[10px] font-semibold cursor-pointer ${
                              theme === 'white'
                                ? 'border-amber-600 bg-amber-600 text-white'
                                : 'border-amber-400 bg-amber-500/25 text-amber-100'
                            }`}
                            style={{ borderRadius: '3px' }}
                          >
                            ND 필터 장착 확인 · 태양 GoTo
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmSunGoto(false)}
                            className={`px-2 py-0.5 border text-[10px] cursor-pointer ${ui.buttonIdle}`}
                            style={{ borderRadius: '3px' }}
                          >
                            취소
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {prefs.shootingMode === 'milky_way' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-current/10 text-[10px]">
                    <span className={`flex items-center gap-1.5 ${ui.textSecondary}`}>
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        은하수 모드: 광각 렌즈 자동 전환 · 권장 노출 <strong>10s / G40</strong> · 별점상 촬영을 위해 <strong>EQ 모드</strong>를 권장합니다.
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={onClose}
                      className={`px-2 py-0.5 border text-[10px] font-semibold cursor-pointer whitespace-nowrap ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      별 지도(성도)에서 구도 잡기
                    </button>
                  </div>
                )}

                {prefs.shootingMode === 'star_trails' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-current/10 text-[10px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`font-semibold flex items-center gap-1 ${ui.textSecondary}`}>
                        <Film className="w-3.5 h-3.5" />
                        <span>별 궤적 총 촬영 시간:</span>
                      </span>
                      {STAR_TRAIL_DURATION_PRESETS.map((mins) => {
                        const active = prefs.starTrailDurationMin === mins;
                        return (
                          <button
                            key={mins}
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => {
                              if (onSelectShootingMode) {
                                void onSelectShootingMode('star_trails', {
                                  starTrailDurationMin: mins,
                                });
                              } else {
                                onChangePrefs((prev) => ({
                                  ...prev,
                                  starTrailDurationMin: mins,
                                }));
                              }
                            }}
                            className={`px-2 py-0.5 border font-mono tabular-nums text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                              active ? act : ui.buttonIdle
                            }`}
                            style={{ borderRadius: '4px' }}
                          >
                            {mins}분
                          </button>
                        );
                      })}
                    </div>
                    <span className={ui.textMuted}>
                      광각(Wide) 10s · G40 자동 적용 (키 파라미터 바에 {prefs.starTrailDurationMin}min 표시)
                    </span>
                  </div>
                )}

                {prefs.shootingMode === 'deep_sky' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-current/10 text-[10px]">
                    <span className={ui.textMuted}>
                      심우주 딥 스카이 촬영: 별 정렬 후 대상을 GoTo하고 라이브 스태킹을 시작하세요.
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('goto')}
                        className={`px-2 py-0.5 border text-[10px] font-semibold cursor-pointer whitespace-nowrap ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        GoTo 대상 탭
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        className={`px-2 py-0.5 border text-[10px] font-semibold cursor-pointer whitespace-nowrap ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        별 지도로 이동
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Side-by-side Live Monitor (Left) + Live Manual Focus & Motor Joystick (Right) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
                {/* Live Camera Monitor & Live Stacking Preview (Main + PIP Tele/Wide + Key Parameter Bar) */}
                <div className="lg:col-span-7 space-y-2.5">
                <div
                  className={`p-2.5 border ${ui.panelMuted} ${ui.border}`}
                  style={{ borderRadius: '6px' }}
                >
                  <DwarfLiveMonitorView
                    theme={theme}
                    status={status}
                    exposureLabel={prefs.exposure}
                    expMode={prefs.teleExpMode}
                    gainValue={prefs.gain}
                    filterKey={prefs.filterKey}
                    targetStackCount={prefs.stackCount}
                    wideExposureLabel={prefs.wideExposure}
                    wideExpMode={prefs.wideExpMode}
                    wideGainValue={prefs.wideGain}
                    wideTargetStackCount={prefs.wideStackCount}
                    activeMode={prefs.shootingMode}
                    generalSubMode={prefs.generalSubMode}
                    starTrailDurationMin={prefs.starTrailDurationMin}
                    mainChannel={monitorChannel}
                    onMainChannelChange={handleSwapMonitorChannel}
                    onToggleExpMode={onToggleExposureMode}
                    streamRefreshToken={streamRefreshToken}
                    teleRefreshToken={teleRefreshToken}
                    wideRefreshToken={wideRefreshToken}
                    busyAction={busyAction}
                    onOpenCameraStream={onOpenCameraStream}
                    onSaveLiveSnapshot={onSaveLiveSnapshot}
                    onCenterByOffset={onCenterByOffset}
                  />
                </div>

                {/* Camera parameters, as wide as the monitor */}
              <div
                className={`p-2.5 border space-y-2.5 ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                {/* Independent Dual-lens (Tele / Wide) Parameter Editor (does not switch Monitor above) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-current/10">
                  <div className="flex items-center gap-1.5">
                    <div
                      className={`inline-flex border overflow-hidden ${ui.border}`}
                      style={{ borderRadius: '4px' }}
                      role="tablist"
                      aria-label="카메라 파라미터 편집 탭"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={paramLensTab === 'tele'}
                        onClick={() => setParamLensTab('tele')}
                        className={`px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer transition-colors ${
                          paramLensTab === 'tele' ? act : ui.buttonIdle
                        }`}
                      >
                        망원 (롱포커스)
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={paramLensTab === 'wide'}
                        onClick={() => setParamLensTab('wide')}
                        className={`px-2.5 py-1 text-[10.5px] font-semibold border-l cursor-pointer transition-colors ${ui.border} ${
                          paramLensTab === 'wide' ? act : ui.buttonIdle
                        }`}
                      >
                        광각 (Wide)
                      </button>
                    </div>
                    <span className={`text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
                      {paramLensTab === 'tele'
                        ? `범위 ${teleExpRangeLabel} · G 0~${teleGainMax}`
                        : `범위 ${wideExpRangeLabel} · G 0~${wideGainMax}`}
                    </span>
                  </div>

                  <div className={`text-[9.5px] font-mono tabular-nums flex flex-wrap items-center gap-2 ${ui.textMuted}`}>
                    <span>
                      모니터 적용값 — 망원:{' '}
                      <strong className={ui.textSecondary}>
                        {status.lastCaptureParams
                          ? `${status.lastCaptureParams.expMode === 'auto' ? 'AE' : `${status.lastCaptureParams.exposureName}s`} G${status.lastCaptureParams.gain}`
                          : '미적용'}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      광각:{' '}
                      <strong className={ui.textSecondary}>
                        {status.lastWideCaptureParams
                          ? `${status.lastWideCaptureParams.expMode === 'auto' ? 'AE' : `${status.lastWideCaptureParams.exposureName}s`} G${status.lastWideCaptureParams.gain}`
                          : '미적용'}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Active Parameter Editing Tab Inputs (draft until Apply is clicked) */}
                {paramLensTab === 'tele' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label className={`text-[9.5px] ${ui.textMuted}`}>
                          망원 셔터 ({teleExpRangeLabel})
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            onChangePrefs((prev) => ({
                              ...prev,
                              teleExpMode: prev.teleExpMode === 'auto' ? 'manual' : 'auto',
                            }))
                          }
                          title="망원 자동 노출(AE) / 수동 셔터 선택 (적용 버튼으로 모니터 반영)"
                          className={`px-1.5 py-[1px] border font-mono text-[9px] font-semibold flex items-center gap-0.5 cursor-pointer ${
                            prefs.teleExpMode === 'auto' ? act : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '3px' }}
                        >
                          <Aperture className="w-2.5 h-2.5" />
                          <span>{prefs.teleExpMode === 'auto' ? 'AE' : '수동'}</span>
                        </button>
                      </div>
                      <select
                        value={prefs.exposure}
                        disabled={prefs.teleExpMode === 'auto'}
                        onChange={(e) =>
                          onChangePrefs((prev) => ({ ...prev, exposure: e.target.value }))
                        }
                        className={`w-full px-2 py-1.5 border font-mono text-[11px] disabled:opacity-55 ${ui.input}`}
                        style={{ borderRadius: '4px' }}
                      >
                        {teleExposures.map((exp) => (
                          <option key={exp.index} value={exp.name}>
                            {exp.name}s
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>
                        망원 게인 (0~{teleGainMax})
                      </label>
                      <select
                        value={prefs.gain}
                        onChange={(e) =>
                          onChangePrefs((prev) => ({ ...prev, gain: Number(e.target.value) }))
                        }
                        className={`w-full px-2 py-1.5 border font-mono text-[11px] ${ui.input}`}
                        style={{ borderRadius: '4px' }}
                      >
                        {teleGains.map((g) => (
                          <option key={g.index} value={g.value}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>광학 필터</label>
                      <select
                        value={prefs.filterKey}
                        onChange={(e) =>
                          onChangePrefs((prev) => ({
                            ...prev,
                            filterKey: e.target.value as 'vis' | 'astro' | 'duo',
                          }))
                        }
                        className={`w-full px-2 py-1.5 border text-[11px] ${ui.input}`}
                        style={{ borderRadius: '4px' }}
                      >
                        {status.filters.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>망원 촬영 매수</label>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={prefs.stackCount}
                        onChange={(e) =>
                          onChangePrefs((prev) => ({
                            ...prev,
                            stackCount: Math.max(1, Math.min(999, Number(e.target.value) || 1)),
                          }))
                        }
                        className={`w-full px-2 py-1.5 border font-mono text-[11px] ${ui.input}`}
                        style={{ borderRadius: '4px' }}
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-2">
                      <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>
                        천문 비닝 (Binning)
                      </label>
                      <div className="grid grid-cols-2 gap-1">
                        {(['1x1', '2x2'] as const).map((bin) => (
                          <button
                            key={bin}
                            type="button"
                            onClick={() =>
                              onChangePrefs((prev) => ({ ...prev, binning: bin }))
                            }
                            className={`px-2 py-1 border font-mono text-[10.5px] font-semibold cursor-pointer ${
                              prefs.binning === bin ? act : ui.buttonIdle
                            }`}
                            style={{ borderRadius: '4px' }}
                          >
                            {bin === '1x1' ? '1×1 (고해상도)' : '2×2 (고감도)'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="col-span-2 sm:col-span-2">
                      <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>
                        스태킹 저장 포맷
                      </label>
                      <div className="grid grid-cols-2 gap-1">
                        {(['fits', 'tiff'] as const).map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() =>
                              onChangePrefs((prev) => ({ ...prev, stackFormat: fmt }))
                            }
                            className={`px-2 py-1 border font-mono text-[10.5px] font-semibold uppercase cursor-pointer ${
                              prefs.stackFormat === fmt ? act : ui.buttonIdle
                            }`}
                            style={{ borderRadius: '4px' }}
                          >
                            {fmt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label className={`text-[9.5px] ${ui.textMuted}`}>
                          광각 셔터 ({wideExpRangeLabel})
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            onChangePrefs((prev) => ({
                              ...prev,
                              wideExpMode: prev.wideExpMode === 'auto' ? 'manual' : 'auto',
                            }))
                          }
                          title="광각 자동 노출(AE) / 수동 셔터 선택 (적용 버튼으로 모니터 반영)"
                          className={`px-1.5 py-[1px] border font-mono text-[9px] font-semibold flex items-center gap-0.5 cursor-pointer ${
                            prefs.wideExpMode === 'auto' ? act : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '3px' }}
                        >
                          <Aperture className="w-2.5 h-2.5" />
                          <span>{prefs.wideExpMode === 'auto' ? 'AE' : '수동'}</span>
                        </button>
                      </div>
                      <select
                        value={prefs.wideExposure}
                        disabled={prefs.wideExpMode === 'auto'}
                        onChange={(e) =>
                          onChangePrefs((prev) => ({ ...prev, wideExposure: e.target.value }))
                        }
                        className={`w-full px-2 py-1.5 border font-mono text-[11px] disabled:opacity-55 ${ui.input}`}
                        style={{ borderRadius: '4px' }}
                      >
                        {wideExposures.map((exp) => (
                          <option key={exp.index} value={exp.name}>
                            {exp.name}s
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>
                        광각 게인 (0~{wideGainMax})
                      </label>
                      <select
                        value={prefs.wideGain}
                        onChange={(e) =>
                          onChangePrefs((prev) => ({ ...prev, wideGain: Number(e.target.value) }))
                        }
                        className={`w-full px-2 py-1.5 border font-mono text-[11px] ${ui.input}`}
                        style={{ borderRadius: '4px' }}
                      >
                        {wideGains.map((g) => (
                          <option key={g.index} value={g.value}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>광각 필터</label>
                      <div
                        className={`w-full px-2 py-1.5 border text-[11px] opacity-70 ${ui.input}`}
                        style={{ borderRadius: '4px' }}
                      >
                        고정 광학계 (필터 없음)
                      </div>
                    </div>

                    <div>
                      <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>광각 촬영 매수</label>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={prefs.wideStackCount}
                        onChange={(e) =>
                          onChangePrefs((prev) => ({
                            ...prev,
                            wideStackCount: Math.max(1, Math.min(999, Number(e.target.value) || 1)),
                          }))
                        }
                        className={`w-full px-2 py-1.5 border font-mono text-[11px] ${ui.input}`}
                        style={{ borderRadius: '4px' }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
                    onClick={() =>
                      paramLensTab === 'wide' && onApplyWideCaptureParams
                        ? void onApplyWideCaptureParams()
                        : void onApplyCaptureParams()
                    }
                    className={`px-3 py-1.5 border font-semibold cursor-pointer disabled:opacity-45 ${
                      isActiveParamDirty ? act : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    {busyAction === 'params' || busyAction === 'paramsWide'
                      ? '적용 중...'
                      : paramLensTab === 'tele'
                      ? '망원 파라미터 적용'
                      : '광각 파라미터 적용'}
                  </button>
                  {onApplyBothCaptureParams && (
                    <button
                      type="button"
                      disabled={!isConnected || Boolean(busyAction)}
                      onClick={() => void onApplyBothCaptureParams()}
                      title="망원(롱포커스)과 광각(Wide) 파라미터를 동시에 적용하여 메인·PIP 스트림을 즉시 활성화합니다."
                      className={`px-2.5 py-1.5 border font-medium cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      {busyAction === 'paramsBoth' ? '동시 적용 중...' : '망원·광각 동시 적용'}
                    </button>
                  )}

                  {/* Mode-Aware Primary Shutter / Stacking Button */}
                  {prefs.shootingMode === 'general' && onTriggerGeneralShoot ? (
                    prefs.generalSubMode === 'photo' ? (
                      <button
                        type="button"
                        disabled={!isConnected || Boolean(busyAction)}
                        onClick={() => void onTriggerGeneralShoot('photo', monitorChannel)}
                        className={`px-3.5 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${act}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{monitorChannel === 'wide' ? '광각 사진 촬영' : '망원 사진 촬영'}</span>
                      </button>
                    ) : prefs.generalSubMode === 'burst' ? (
                      <button
                        type="button"
                        disabled={!isConnected || Boolean(busyAction)}
                        onClick={() =>
                          void onTriggerGeneralShoot(
                            status.isBursting ? 'burst_stop' : 'burst_start',
                            monitorChannel
                          )
                        }
                        className={`px-3.5 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${act}`}
                        style={{ borderRadius: '4px' }}
                      >
                        {status.isBursting ? (
                          <>
                            <Square className="w-3.5 h-3.5" />
                            <span>연사 중지</span>
                          </>
                        ) : (
                          <>
                            <Layers className="w-3.5 h-3.5" />
                            <span>연사 시작</span>
                          </>
                        )}
                      </button>
                    ) : prefs.generalSubMode === 'video' ? (
                      <button
                        type="button"
                        disabled={!isConnected || Boolean(busyAction)}
                        onClick={() =>
                          void onTriggerGeneralShoot(
                            status.isRecording ? 'record_stop' : 'record_start',
                            monitorChannel
                          )
                        }
                        className={`px-3.5 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${act}`}
                        style={{ borderRadius: '4px' }}
                      >
                        {status.isRecording ? (
                          <>
                            <Square className="w-3.5 h-3.5" />
                            <span>녹화 중지</span>
                          </>
                        ) : (
                          <>
                            <Video className="w-3.5 h-3.5" />
                            <span>동영상 녹화 시작</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!isConnected || Boolean(busyAction)}
                        onClick={() =>
                          void onTriggerGeneralShoot(
                            status.isTimelapsing ? 'timelapse_stop' : 'timelapse_start',
                            monitorChannel
                          )
                        }
                        className={`px-3.5 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${act}`}
                        style={{ borderRadius: '4px' }}
                      >
                        {status.isTimelapsing ? (
                          <>
                            <Square className="w-3.5 h-3.5" />
                            <span>타임랩스 중지</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            <span>타임랩스 시작</span>
                          </>
                        )}
                      </button>
                    )
                  ) : status.captureState === 1 ? (
                    <button
                      type="button"
                      disabled={!isConnected}
                      onClick={() => void onStopCapture()}
                      className={`px-3.5 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer ${act}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>
                        {prefs.shootingMode === 'star_trails'
                          ? '별 궤적 촬영 중지'
                          : '스태킹 촬영 중지'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!isConnected || Boolean(busyAction)}
                      onClick={() => void onStartCapture()}
                      className={`px-3.5 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${act}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>
                        {prefs.shootingMode === 'star_trails'
                          ? `별 궤적 촬영 시작 (${prefs.starTrailDurationMin}분)`
                          : prefs.shootingMode === 'milky_way'
                          ? '은하수 스태킹 시작'
                          : '라이브 스태킹 시작'}
                      </span>
                    </button>
                  )}

                  {isActiveParamDirty && (
                    <span className={`text-[10px] font-medium ${ui.accentText}`}>
                      · {paramLensTab === 'wide' ? '광각' : '망원'} 변경 미적용
                    </span>
                  )}

                  {prefs.shootingMode !== 'general' ? (
                    <span className={`text-[10px] font-mono tabular-nums ${ui.textMuted}`}>
                      진행: {status.stackedCount} 스택 / {status.currentFrameCount} 촬영 (목표{' '}
                      {status.totalFrameCount ||
                        (monitorChannel === 'wide'
                          ? status.lastWideCaptureParams?.stackCount ?? prefs.wideStackCount
                          : status.lastCaptureParams?.stackCount ?? prefs.stackCount)}
                      장)
                    </span>
                  ) : (
                    <span className={`text-[10px] font-mono tabular-nums ${ui.textMuted}`}>
                      {status.isRecording
                        ? '● 1080p 동영상 녹화 중'
                        : status.isBursting
                        ? '● 연사 촬영 중'
                        : status.isTimelapsing
                        ? `● 타임랩스 진행 중 (${prefs.timelapseIntervalSec}s · ${prefs.timelapseCount}매)`
                        : `일반 모드 (${monitorChannel === 'wide' ? '광각' : '망원'}) 대기`}
                    </span>
                  )}
                </div>

                {status.captureWarningMessage && onContinueCapture && (
                  <div
                    className={`px-2.5 py-2 border flex flex-wrap items-center justify-between gap-2 text-[10.5px] ${
                      theme === 'white'
                        ? 'border-amber-400 bg-amber-50 text-amber-950'
                        : 'border-amber-500/60 bg-amber-950/35 text-amber-200'
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {status.captureWarningMessage}
                        {status.captureWarningCode ? ` (${status.captureWarningCode})` : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={!isConnected || Boolean(busyAction)}
                      onClick={() => void onContinueCapture()}
                      className={`px-2.5 py-1 border text-[10.5px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                        theme === 'white'
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-amber-400 bg-amber-500/25 text-amber-100'
                      }`}
                      style={{ borderRadius: '4px' }}
                    >
                      경고 무시하고 계속 촬영
                    </button>
                  </div>
                )}
              </div>
                </div>

                {/* Right Live Tuning Column: Manual Focus + Motor Joystick side-by-side with Monitor */}
                <div className="lg:col-span-5 space-y-2.5">
                  {/* Live Manual Focus Panel */}
                  <div
                    className={`p-2.5 border ${ui.panelMuted} ${ui.border}`}
                    style={{ borderRadius: '6px' }}
                  >
                    <DwarfManualFocusPad
                      compact
                      theme={theme}
                      disabled={!isConnected}
                      focusPosition={status.focusPosition}
                      focusMoving={status.focusMoving}
                      autofocusState={status.autofocusState}
                      isLiveStacking={status.captureState === 1}
                      onStepFocus={
                        onManualFocusStep ?? (async () => false)
                      }
                      onStartContinuousFocus={
                        onStartManualFocus ?? (async () => undefined)
                      }
                      onStopContinuousFocus={
                        onStopManualFocus ?? (async () => undefined)
                      }
                      onMoveToFocusPosition={onMoveFocusToPosition}
                      onRunAutofocus={onRunAutofocus}
                      onStopAutofocus={onStopAutofocus}
                    />
                  </div>

                  {/* Live Motor Joystick Panel */}
                  <div
                    className={`p-2.5 border ${ui.panelMuted} ${ui.border}`}
                    style={{ borderRadius: '6px' }}
                  >
                    <DwarfJoystickPad
                      compact
                      theme={theme}
                      disabled={!isConnected}
                      onStartStream={
                        onStartJoystick ??
                        ((angleDeg, length) =>
                          onMotorAction('joystick', { angleDeg, length, durationMs: 250 }).then(() => undefined))
                      }
                      onStopStream={
                        onStopJoystick ??
                        (() => onMotorAction('stop').then(() => undefined))
                      }
                      onEmergencyStop={() => onMotorAction('stop').then(() => undefined)}
                    />
                  </div>

                  {/* Photo Save Location & Telescope Album (compact, beside the parameters) */}
                  <div
                    className={`p-2.5 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className={`text-[10.5px] font-semibold flex items-center gap-1.5 ${ui.textSecondary}`}>
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>사진 저장 위치</span>
                  </div>
                  {defaultPhotoSaveDir && photoSaveDir !== defaultPhotoSaveDir && onUpdatePhotoSaveDir && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void onUpdatePhotoSaveDir(defaultPhotoSaveDir, true)}
                      className={`px-2 py-0.5 border text-[10px] cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      기본값
                    </button>
                  )}
                </div>

                <div className="space-y-1">
                  <input
                    type="text"
                    value={photoDirDraft}
                    onChange={(e) => setPhotoDirDraft(e.target.value)}
                    placeholder={defaultPhotoSaveDir || '예: C:\\Users\\user\\Pictures\\NoxChart'}
                    aria-label="사진 저장 폴더 경로"
                    className={`w-full min-w-0 px-2 py-1 border font-mono text-[10px] ${ui.input}`}
                    style={{ borderRadius: '4px' }}
                  />
                  <div className="flex items-center gap-1">
                  {(onOpenFolderPicker || (canPickNativeDirectory && onPickPhotoSaveDir)) && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => {
                        if (onOpenFolderPicker) {
                          void onOpenFolderPicker();
                        } else if (onPickPhotoSaveDir) {
                          void onPickPhotoSaveDir();
                        }
                      }}
                      className={`flex-1 px-2 py-1 border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <FolderOpen className="w-3 h-3" />
                      <span>찾아보기</span>
                    </button>
                  )}
                  {onUpdatePhotoSaveDir && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction) || !photoDirDraft.trim()}
                      onClick={() => void onUpdatePhotoSaveDir(photoDirDraft.trim(), false)}
                      className={`flex-1 px-2 py-1 border text-[10px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${act}`}
                      style={{ borderRadius: '4px' }}
                    >
                      적용
                    </button>
                  )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className={`text-[10px] ${ui.textMuted}`}>
                    저장된 파일 <strong className={ui.textPrimary}>{savedPhotos.length}개</strong>
                  </span>
                  {onFetchAlbum && (
                    <button
                      type="button"
                      disabled={!isConnected || Boolean(busyAction)}
                      onClick={() => void onFetchAlbum()}
                      className={`px-2 py-0.5 border text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <Download className="w-3 h-3" />
                      <span>망원경 사진</span>
                    </button>
                  )}
                </div>

                {albumItems.length > 0 && onSaveAlbumPhoto && (
                  <div className="space-y-2 pt-1">
                    {previewAlbumItem && (
                      <div
                        className={`p-2 border space-y-1.5 ${ui.panel} ${ui.border}`}
                        style={{ borderRadius: '5px' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-[10.5px] font-semibold truncate flex items-center gap-1.5 ${ui.textPrimary}`}>
                            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>스태킹 결과 미리보기 · {previewAlbumItem.title}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setPreviewAlbumItem(null)}
                            className={`p-0.5 border cursor-pointer ${ui.buttonIdle}`}
                            style={{ borderRadius: '3px' }}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="w-full max-h-[220px] bg-[#040711] border border-white/10 overflow-hidden flex items-center justify-center" style={{ borderRadius: '4px' }}>
                          <img
                            src={
                              previewAlbumItem.simulated || status.isSimulated
                                ? `/api/dwarf/photos/preview?sim=1&title=${encodeURIComponent(previewAlbumItem.title)}`
                                : `/api/dwarf/photos/preview?url=${encodeURIComponent(
                                    previewAlbumItem.thumbnailUrl || previewAlbumItem.downloadUrl || ''
                                  )}`
                            }
                            alt={previewAlbumItem.title}
                            className="max-h-[220px] w-full object-contain"
                          />
                        </div>
                      </div>
                    )}
                    <div className="max-h-[180px] overflow-y-auto astro-scroll space-y-1">
                      {albumItems.map((item) => {
                        const thumbUrl =
                          item.simulated || status.isSimulated
                            ? `/api/dwarf/photos/preview?sim=1&title=${encodeURIComponent(item.title)}`
                            : item.thumbnailUrl || item.downloadUrl
                            ? `/api/dwarf/photos/preview?url=${encodeURIComponent(
                                item.thumbnailUrl || item.downloadUrl || ''
                              )}`
                            : null;
                        return (
                          <div
                            key={item.id}
                            className={`px-2 py-1 border flex items-center justify-between gap-2 text-[10.5px] ${ui.panel} ${ui.border}`}
                            style={{ borderRadius: '4px' }}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {thumbUrl && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewAlbumItem(item)}
                                  title="사진 미리보기 확대"
                                  className="w-10 h-7 border border-white/15 bg-black overflow-hidden shrink-0 cursor-pointer"
                                  style={{ borderRadius: '3px' }}
                                >
                                  <img
                                    src={thumbUrl}
                                    alt={item.title}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              )}
                              <div className="min-w-0">
                                <div className={`font-medium truncate ${ui.textPrimary}`}>{item.title}</div>
                                <div className={`font-mono text-[9.5px] truncate ${ui.textMuted}`}>
                                  {item.fileName}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {thumbUrl && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewAlbumItem(item)}
                                  className={`px-2 py-1 border text-[10px] cursor-pointer ${ui.buttonIdle}`}
                                  style={{ borderRadius: '4px' }}
                                >
                                  보기
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() => void onSaveAlbumPhoto(item)}
                                className={`px-2 py-1 border text-[10px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonSave}`}
                                style={{ borderRadius: '4px' }}
                              >
                                <Download className="w-3 h-3" />
                                <span>저장</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {savedPhotos.length > 0 && (
                  <div className={`text-[10px] font-mono tabular-nums space-y-0.5 pt-1 border-t ${ui.divider}`}>
                    <div className={ui.textMuted}>최근 저장된 사진:</div>
                    {savedPhotos.slice(0, 3).map((f) => (
                      <div key={f.fileName} className={`truncate ${ui.textSecondary}`}>
                        • {f.fileName} ({Math.max(1, Math.round(f.sizeBytes / 1024))} KB)
                      </div>
                    ))}
                  </div>
                )}
              </div>
                </div>
              </div>

            </div>
          )}

          {/* Tab 3: Motor & Joystick */}
          {activeTab === 'motor' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {onSyncToHorizontal && (
                <div
                  className={`sm:col-span-2 p-2.5 border ${ui.panelMuted} ${ui.border}`}
                  style={{ borderRadius: '6px' }}
                >
                  <DwarfAngleSetPanel
                    theme={theme}
                    disabled={!isConnected}
                    busy={Boolean(busyAction)}
                    currentAzDeg={scopeHz?.azDeg ?? null}
                    currentAltDeg={scopeHz?.altDeg ?? null}
                    onSet={onSyncToHorizontal}
                  />
                </div>
              )}
              <div
                className={`p-2.5 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                <div className={`text-[10.5px] font-semibold ${ui.textSecondary}`}>
                  축 제어 및 원점 리셋
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
                    onClick={() => void onMotorAction('position')}
                    className={`px-2 py-1.5 border font-medium cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    현재 각도 조회
                  </button>
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
                    onClick={() => void onMotorAction('reset')}
                    className={`px-2 py-1.5 border font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>원점 리셋</span>
                  </button>
                  {status.modelKey === 'dwarf3' && (
                    <>
                      <button
                        type="button"
                        disabled={!isConnected || Boolean(busyAction)}
                        onClick={() => void onMotorAction('zenith')}
                        className={`px-2 py-1.5 border font-medium cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        하늘(천정) 정렬
                      </button>
                      <button
                        type="button"
                        disabled={!isConnected || Boolean(busyAction)}
                        onClick={() => void onMotorAction('close')}
                        className={`px-2 py-1.5 border font-medium cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        경통 닫기
                      </button>
                    </>
                  )}
                </div>
                {isConnected && status.rotationDeg === null && (
                  <p className={`text-[10px] leading-relaxed ${ui.textMuted}`}>
                    방위축 각도가 표시되지 않는 것은 별 정렬 여부가 아니라{' '}
                    {status.rotationLocked
                      ? 'EQ(적도의) 모드에서 회전축이 잠겨 있기 때문입니다.'
                      : status.rotationErrorCode === -14511
                      ? '방위축 원점 리셋이 끝나지 않았기(-14511) 때문입니다. 방위축이 걸리지 않고 돌 수 있는지 확인한 뒤 원점 리셋을 다시 눌러 주세요.'
                      : '전원 켠 직후 모터 원점 리셋이 필요(-14520)하기 때문입니다. 위 원점 리셋을 누르면 각도가 표시됩니다.'}
                  </p>
                )}
              </div>

              <div
                className={`p-2.5 border ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                <DwarfJoystickPad
                  theme={theme}
                  disabled={!isConnected}
                  onStartStream={
                    onStartJoystick ??
                    ((angleDeg, length) =>
                      onMotorAction('joystick', { angleDeg, length, durationMs: 250 }).then(() => undefined))
                  }
                  onStopStream={
                    onStopJoystick ??
                    (() => onMotorAction('stop').then(() => undefined))
                  }
                  onEmergencyStop={() => onMotorAction('stop').then(() => undefined)}
                />
              </div>
            </div>
          )}

          {/* Tab 4: Dark Frames & Logs */}
          {activeTab === 'dark' && (
            <div className="space-y-3">
              <div
                className={`p-2.5 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-[10.5px] font-semibold ${ui.textSecondary}`}>
                    마스터 다크프레임 관리
                  </span>
                  <div className="flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-1 text-[10px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={darkWide}
                        onChange={(e) => setDarkWide(e.target.checked)}
                      />
                      <span>광각 카메라</span>
                    </label>
                    <button
                      type="button"
                      disabled={!isConnected || Boolean(busyAction)}
                      onClick={() => void onListDarks(darkWide)}
                      className={`px-2 py-1 border text-[10.5px] cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      목록 조회
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 items-end">
                  <div>
                    <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>노출(s)</label>
                    <select
                      value={darkExposure}
                      onChange={(e) => setDarkExposure(e.target.value)}
                      className={`w-full px-2 py-1 border font-mono text-[11px] ${ui.input}`}
                      style={{ borderRadius: '4px' }}
                    >
                      {(darkWide ? wideExposures : longExposures).map((e) => (
                        <option key={e.index} value={e.name}>
                          {e.name}s
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>게인</label>
                    <select
                      value={darkGain}
                      onChange={(e) => setDarkGain(Number(e.target.value))}
                      className={`w-full px-2 py-1 border font-mono text-[11px] ${ui.input}`}
                      style={{ borderRadius: '4px' }}
                    >
                      {(darkWide ? wideGains : teleGains).map((g) => (
                        <option key={g.index} value={g.value}>
                          {g.value}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>매수</label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={darkFrames}
                      onChange={(e) =>
                        setDarkFrames(Math.max(1, Math.min(50, Number(e.target.value) || 5)))
                      }
                      className={`w-full px-2 py-1 border font-mono text-[11px] ${ui.input}`}
                      style={{ borderRadius: '4px' }}
                    />
                  </div>
                  {status.darkCaptureState === 1 && onStopDark ? (
                    <button
                      type="button"
                      disabled={!isConnected}
                      onClick={() => void onStopDark(darkWide)}
                      className={`px-2 py-1 border font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${act}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <Square className="w-3 h-3" />
                      <span>다크 중단</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!isConnected || Boolean(busyAction) || status.darkCaptureState === 1}
                      onClick={() =>
                        void onStartDark({
                          exposure: darkExposure,
                          gain: darkGain,
                          frames: darkFrames,
                          wide: darkWide,
                        })
                      }
                      className={`px-2 py-1 border font-semibold cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      다크 촬영
                    </button>
                  )}
                </div>

                {status.darkCaptureState === 1 && (
                  <div className={`flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums pt-0.5 ${ui.accentText}`}>
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>
                        다크프레임 촬영 중
                        {status.darkProgressPct !== null ? ` · ${status.darkProgressPct}%` : '...'}
                      </span>
                    </span>
                    {status.darkRemainingSec !== null && (
                      <span className={ui.textMuted}>남은 시간 약 {status.darkRemainingSec}초</span>
                    )}
                  </div>
                )}

                {(darkWide ? status.darkFramesWide : status.darkFramesTele).length > 0 && (
                  <div className="max-h-[90px] overflow-y-auto astro-scroll text-[10px] font-mono tabular-nums space-y-0.5 pt-1">
                    {(darkWide ? status.darkFramesWide : status.darkFramesTele).map((row, idx) => (
                      <div key={idx} className={ui.textMuted}>
                        • 노출 {row.exp}s · 게인 {row.gain} · Bin {row.bin}
                        {row.tempC !== null ? ` · ${row.tempC}°C` : ''}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Event Log */}
              <div
                className={`p-2.5 border space-y-1.5 ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                <div className={`text-[10.5px] font-semibold ${ui.textSecondary}`}>
                  실시간 망원경 제어 로그
                </div>
                <div className="max-h-[130px] overflow-y-auto astro-scroll font-mono text-[10px] space-y-1">
                  {status.logs.length === 0 ? (
                    <div className={ui.textMuted}>아직 수신된 제어 기록이 없습니다.</div>
                  ) : (
                    status.logs.map((entry) => (
                      <div key={entry.id} className="flex items-start gap-2">
                        <span className={`shrink-0 tabular-nums ${ui.textMuted}`}>
                          {new Date(entry.ts).toLocaleTimeString('ko-KR', { hour12: false })}
                        </span>
                        <span
                          className={
                            entry.level === 'error'
                              ? 'text-rose-400'
                              : entry.level === 'ok'
                              ? ui.accentText
                              : ui.textPrimary
                          }
                        >
                          {entry.message}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
