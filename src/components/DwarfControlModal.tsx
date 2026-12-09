import React, { useEffect, useMemo, useState } from 'react';
import {
  Battery,
  BookmarkPlus,
  Camera,
  Check,
  CheckCircle2,
  Compass,
  Crosshair,
  Download,
  Focus,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Moon,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Sliders,
  Square,
  Thermometer,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ObserverConfig, SelectedItem, ThemeMode } from '../types/astronomy';
import { equatorialToHorizontal, formatDec, formatRA, getLSTDeg } from '../utils/astronomy';
import { formatObjectDisplayName } from '../utils/catalogNames';
import { resolveSelectedCenterCoords } from '../utils/solarSystem';
import { getUiTheme } from '../utils/themeClasses';
import type {
  DwarfAlbumItem,
  DwarfControllerPrefs,
  DwarfModelKey,
  DwarfSavedHost,
  DwarfSavedPhotoFile,
  DwarfTelemetrySnapshot,
} from '../hooks/useDwarfController';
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
  onGotoTarget: (payload: {
    name: string;
    raHours: number;
    decDeg: number;
    solarSystemId?: string;
    lat?: number;
    lon?: number;
  }) => Promise<boolean>;
  onStopGoto: () => Promise<boolean>;
  onApplyCaptureParams: () => Promise<boolean>;
  onApplyWideCaptureParams?: () => Promise<boolean>;
  onApplyBothCaptureParams?: () => Promise<boolean>;
  onSwitchCameraChannel?: (next: 'tele' | 'wide') => Promise<boolean>;
  streamRefreshToken?: number;
  onStartCapture: () => Promise<boolean>;
  onStopCapture: () => Promise<boolean>;
  onListDarks: (wide?: boolean) => Promise<boolean>;
  onStartDark: (params: {
    exposure: string;
    gain: number;
    frames: number;
    wide?: boolean;
  }) => Promise<boolean>;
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
    applyParams?: boolean
  ) => Promise<boolean>;
  onSaveLiveSnapshot?: (channel: 'tele' | 'wide') => Promise<boolean>;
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
  onGotoTarget,
  onStopGoto,
  onApplyCaptureParams,
  onApplyWideCaptureParams,
  onApplyBothCaptureParams,
  onSwitchCameraChannel,
  streamRefreshToken = 0,
  onStartCapture,
  onStopCapture,
  onListDarks,
  onStartDark,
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
  canPickNativeDirectory = false,
}: DwarfControlModalProps) {
  const ui = getUiTheme(theme);
  const [activeTab, setActiveTab] = useState<'goto' | 'capture' | 'motor' | 'dark'>('goto');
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
    }
  }, [isConnected]);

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
  const activeLens: 'tele' | 'wide' = prefs.activeCameraChannel === 'wide' ? 'wide' : 'tele';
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

  const handleSelectLensChannel = (next: 'tele' | 'wide') => {
    if (onSwitchCameraChannel) {
      void onSwitchCameraChannel(next);
    } else {
      onChangePrefs((prev) => ({ ...prev, activeCameraChannel: next }));
    }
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

          {/* Connection Bar */}
          <div
            className={`p-2.5 border space-y-2 ${ui.panelMuted} ${ui.border}`}
            style={{ borderRadius: '6px' }}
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
                    className={`px-3 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${ui.buttonActive}`}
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
                        confirmPowerAction === 'reboot' ? ui.buttonActive : ui.buttonIdle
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

            {prefs.savedHosts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className={`font-medium ${ui.textMuted}`}>저장된 IP:</span>
                {prefs.savedHosts.map((entry) => {
                  const active = prefs.host.trim().toLowerCase() === entry.host.toLowerCase();
                  return (
                    <div
                      key={entry.id}
                      className={`inline-flex items-center border overflow-hidden ${
                        active ? ui.buttonActive : ui.buttonIdle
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
          </div>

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
                  : status.rotationLocked || status.rotationErrorCode === -14511
                  ? '잠김(EQ)'
                  : status.rotationErrorCode === -14520
                  ? '원점 필요'
                  : '—'}{' '}
                / {status.pitchDeg !== null ? `${status.pitchDeg.toFixed(1)}°` : '—'}
              </div>
            </div>
          </div>

          {/* Quick Observation Workflow Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              onClick={() => void onPrepare(observer.lat, observer.lon)}
              title={`현재 관측지(${observer.lat.toFixed(2)}°, ${observer.lon.toFixed(2)}°)와 시간 동기화 후 천문 모드 진입`}
              className={`px-2 py-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${
                status.preparedAt ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '5px' }}
            >
              {busyAction === 'prepare' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>1. 위치·천문 준비</span>
            </button>

            {status.calibrationState === 1 || status.calibrationState === 4 ? (
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => void onStopCalibration()}
                className={`px-2 py-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${ui.buttonActive}`}
                style={{ borderRadius: '5px' }}
              >
                <Square className="w-3.5 h-3.5" />
                <span>캘리브레이션 중단</span>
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
                <span>2. 별 정렬 (Calibration)</span>
              </button>
            )}

            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              onClick={() =>
                status.autofocusState === 1 ? void onStopAutofocus() : void onRunAutofocus(false)
              }
              className={`px-2 py-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${
                status.autofocusState === 1 ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '5px' }}
            >
              <Focus className="w-3.5 h-3.5" />
              <span>{status.autofocusState === 1 ? 'AF 중단' : '3. 정밀 AF (Slow)'}</span>
            </button>

            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              onClick={() => void onRunAutofocus(true)}
              className={`px-2 py-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
              style={{ borderRadius: '5px' }}
            >
              <Focus className="w-3.5 h-3.5" />
              <span>빠른 AF (무한대)</span>
            </button>
          </div>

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
              { id: 'goto' as const, label: 'GoTo 대상 도입', icon: Crosshair },
              { id: 'capture' as const, label: '라이브·스태킹·조정', icon: Camera },
              { id: 'motor' as const, label: '축 리셋·모터', icon: Sliders },
              { id: 'dark' as const, label: '다크프레임·로그', icon: Moon },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`py-1.5 px-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    active ? ui.buttonActive : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '5px' }}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab 1: GoTo */}
          {activeTab === 'goto' && (
            <div className="space-y-3">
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
                    <div className="flex items-center gap-1.5 shrink-0">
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
                        className={`px-3 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${ui.buttonActive}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>이 천체로 GoTo</span>
                      </button>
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
                    성도에서 별, 은하, 성운, 행성, 달 등을 클릭하면 여기에서 곧바로 GoTo 할 수 있습니다.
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
                    className={`px-3 py-1.5 border font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>좌표 GoTo</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Live Camera Monitor + Live Manual Focus + Live Motor Joystick + Capture */}
          {activeTab === 'capture' && (
            <div className="space-y-3">
              {/* Side-by-side Live Monitor (Left) + Live Manual Focus & Motor Joystick (Right) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
                {/* Live Camera Monitor & Live Stacking Preview (Main + PIP Tele/Wide) */}
                <div
                  className={`lg:col-span-7 p-2.5 border ${ui.panelMuted} ${ui.border}`}
                  style={{ borderRadius: '6px' }}
                >
                  <DwarfLiveMonitorView
                    theme={theme}
                    status={status}
                    exposureLabel={prefs.exposure}
                    gainValue={prefs.gain}
                    targetStackCount={prefs.stackCount}
                    wideExposureLabel={prefs.wideExposure}
                    wideGainValue={prefs.wideGain}
                    wideTargetStackCount={prefs.wideStackCount}
                    mainChannel={activeLens}
                    onMainChannelChange={handleSelectLensChannel}
                    streamRefreshToken={streamRefreshToken}
                    busyAction={busyAction}
                    onOpenCameraStream={onOpenCameraStream}
                    onSaveLiveSnapshot={onSaveLiveSnapshot}
                  />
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
                </div>
              </div>

              <div
                className={`p-2.5 border space-y-2.5 ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                {/* Dual-lens (Tele / Wide) Parameter Header synced with Main/PIP Monitor */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-current/10">
                  <div className="flex items-center gap-1.5">
                    <div
                      className={`inline-flex border overflow-hidden ${ui.border}`}
                      style={{ borderRadius: '4px' }}
                      role="tablist"
                      aria-label="카메라 파라미터 선택"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeLens === 'tele'}
                        disabled={Boolean(busyAction)}
                        onClick={() => handleSelectLensChannel('tele')}
                        className={`px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer disabled:opacity-60 transition-colors ${
                          activeLens === 'tele' ? ui.buttonActive : ui.buttonIdle
                        }`}
                      >
                        망원 (롱포커스)
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeLens === 'wide'}
                        disabled={Boolean(busyAction)}
                        onClick={() => handleSelectLensChannel('wide')}
                        className={`px-2.5 py-1 text-[10.5px] font-semibold border-l cursor-pointer disabled:opacity-60 transition-colors ${ui.border} ${
                          activeLens === 'wide' ? ui.buttonActive : ui.buttonIdle
                        }`}
                      >
                        광각 (Wide)
                      </button>
                    </div>
                    <span className={`text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
                      {activeLens === 'tele'
                        ? `범위 ${teleExpRangeLabel} · G 0~${teleGainMax}`
                        : `범위 ${wideExpRangeLabel} · G 0~${wideGainMax}`}
                    </span>
                  </div>

                  <div className={`text-[9.5px] font-mono tabular-nums flex flex-wrap items-center gap-2 ${ui.textMuted}`}>
                    <span>
                      망원:{' '}
                      <strong className={ui.textSecondary}>
                        {status.lastCaptureParams
                          ? `${status.lastCaptureParams.exposureName}s G${status.lastCaptureParams.gain}`
                          : `${prefs.exposure}s G${prefs.gain}`}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      광각:{' '}
                      <strong className={ui.textSecondary}>
                        {status.lastWideCaptureParams
                          ? `${status.lastWideCaptureParams.exposureName}s G${status.lastWideCaptureParams.gain}`
                          : `${prefs.wideExposure}s G${prefs.wideGain}`}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Active Lens Parameter Inputs */}
                {activeLens === 'tele' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>
                        망원 셔터 ({teleExpRangeLabel})
                      </label>
                      <select
                        value={prefs.exposure}
                        onChange={(e) =>
                          onChangePrefs((prev) => ({ ...prev, exposure: e.target.value }))
                        }
                        className={`w-full px-2 py-1.5 border font-mono text-[11px] ${ui.input}`}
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
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>
                        광각 셔터 ({wideExpRangeLabel})
                      </label>
                      <select
                        value={prefs.wideExposure}
                        onChange={(e) =>
                          onChangePrefs((prev) => ({ ...prev, wideExposure: e.target.value }))
                        }
                        className={`w-full px-2 py-1.5 border font-mono text-[11px] ${ui.input}`}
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
                      activeLens === 'wide' && onApplyWideCaptureParams
                        ? void onApplyWideCaptureParams()
                        : void onApplyCaptureParams()
                    }
                    className={`px-3 py-1.5 border font-semibold cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    {busyAction === 'params' || busyAction === 'paramsWide'
                      ? '적용 중...'
                      : activeLens === 'tele'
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
                  {status.captureState === 1 ? (
                    <button
                      type="button"
                      disabled={!isConnected}
                      onClick={() => void onStopCapture()}
                      className={`px-3.5 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer ${ui.buttonActive}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>스태킹 촬영 중지</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!isConnected || Boolean(busyAction)}
                      onClick={() => void onStartCapture()}
                      className={`px-3.5 py-1.5 border font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${ui.buttonActive}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>라이브 스태킹 시작</span>
                    </button>
                  )}
                  <span className={`text-[10px] font-mono tabular-nums ${ui.textMuted}`}>
                    진행: {status.stackedCount} 스택 / {status.currentFrameCount} 촬영 (목표{' '}
                    {status.totalFrameCount || prefs.stackCount}장)
                  </span>
                </div>
              </div>

              {/* Photo Save Location & Telescope Album */}
              <div
                className={`p-2.5 border space-y-2.5 ${ui.panelMuted} ${ui.border}`}
                style={{ borderRadius: '6px' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className={`text-[10.5px] font-semibold flex items-center gap-1.5 ${ui.textSecondary}`}>
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>사진 저장 위치 설정 및 앨범 저장</span>
                  </div>
                  {defaultPhotoSaveDir && photoSaveDir !== defaultPhotoSaveDir && onUpdatePhotoSaveDir && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void onUpdatePhotoSaveDir(defaultPhotoSaveDir, true)}
                      className={`px-2 py-0.5 border text-[10px] cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      기본 폴더로 복원
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={photoDirDraft}
                    onChange={(e) => setPhotoDirDraft(e.target.value)}
                    placeholder={defaultPhotoSaveDir || '예: C:\\Users\\user\\Pictures\\NoxChart'}
                    aria-label="사진 저장 폴더 경로"
                    className={`flex-1 min-w-[200px] px-2 py-1.5 border font-mono text-[10.5px] ${ui.input}`}
                    style={{ borderRadius: '4px' }}
                  />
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
                      className={`px-2.5 py-1.5 border text-[10.5px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>폴더 찾아보기</span>
                    </button>
                  )}
                  {onUpdatePhotoSaveDir && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction) || !photoDirDraft.trim()}
                      onClick={() => void onUpdatePhotoSaveDir(photoDirDraft.trim(), false)}
                      className={`px-2.5 py-1.5 border text-[10.5px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonActive}`}
                      style={{ borderRadius: '4px' }}
                    >
                      저장 위치 적용
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className={`text-[10px] ${ui.textMuted}`}>
                    현재 저장 폴더 파일: <strong className={ui.textPrimary}>{savedPhotos.length}개</strong>
                  </span>
                  {onFetchAlbum && (
                    <button
                      type="button"
                      disabled={!isConnected || Boolean(busyAction)}
                      onClick={() => void onFetchAlbum()}
                      className={`px-2.5 py-1 border text-[10.5px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <Download className="w-3 h-3" />
                      <span>망원경 사진 불러오기</span>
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
                    <div className="max-h-[150px] overflow-y-auto astro-scroll space-y-1">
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
                                  className="w-12 h-8 border border-white/15 bg-black overflow-hidden shrink-0 cursor-pointer"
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
                    {savedPhotos.slice(0, 4).map((f) => (
                      <div key={f.fileName} className={`truncate ${ui.textSecondary}`}>
                        • {f.fileName} ({Math.max(1, Math.round(f.sizeBytes / 1024))} KB)
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 3: Motor & Joystick */}
          {activeTab === 'motor' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    {status.rotationLocked || status.rotationErrorCode === -14511
                      ? 'EQ(적도의) 모드에서 회전축이 잠겨 있기 때문입니다.'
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
                      {[30, 40, 50, 60, 80, 100, 120, 150].map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={`block text-[9.5px] mb-1 ${ui.textMuted}`}>매수</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={darkFrames}
                      onChange={(e) =>
                        setDarkFrames(Math.max(1, Math.min(30, Number(e.target.value) || 5)))
                      }
                      className={`w-full px-2 py-1 border font-mono text-[11px] ${ui.input}`}
                      style={{ borderRadius: '4px' }}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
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
                </div>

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
