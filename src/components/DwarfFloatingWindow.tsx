import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Aperture,
  Battery,
  BookmarkPlus,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Eye,
  Focus,
  FolderOpen,
  Layers,
  Loader2,
  Lock,
  Orbit,
  Maximize2,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Target,
  Telescope,
  Thermometer,
  Trash2,
  Unlock,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import { ObserverConfig, SelectedItem, ThemeMode } from '../types/astronomy';
import { equatorialToHorizontal, formatDec, formatRA, getLSTDeg } from '../utils/astronomy';
import { formatObjectDisplayName } from '../utils/catalogNames';
import { resolveSelectedCenterCoords } from '../utils/solarSystem';
import { getNightActiveClass, getUiTheme } from '../utils/themeClasses';
import type {
  DwarfControllerHandle,
  DwarfGeneralSubMode,
  DwarfShootingModeKey,
} from '../hooks/useDwarfController';
import { DwarfAngleSetPanel } from './DwarfAngleSetPanel';
import { DwarfJoystickPad } from './DwarfJoystickPad';
import { DwarfLiveMonitorView } from './DwarfLiveMonitorView';
import { DwarfManualFocusPad } from './DwarfManualFocusPad';

const FLOATING_MODES: Array<{ key: DwarfShootingModeKey; label: string; Icon: typeof Camera }> = [
  { key: 'general', label: '일반', Icon: Camera },
  { key: 'deep_sky', label: '딥스카이', Icon: Telescope },
  { key: 'solar_system', label: '태양계', Icon: Sun },
  { key: 'milky_way', label: '은하수', Icon: Sparkles },
  { key: 'star_trails', label: '별궤적', Icon: Orbit },
];

const FLOATING_GENERAL_SUBS: Array<{ key: DwarfGeneralSubMode; label: string }> = [
  { key: 'photo', label: '촬영' },
  { key: 'burst', label: '연사' },
  { key: 'video', label: '동영상' },
  { key: 'timelapse', label: '타임랩스' },
];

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

export interface DwarfFloatingWindowProps {
  open: boolean;
  onClose: () => void;
  onOpenFullModal: () => void;
  theme: ThemeMode;
  observer: ObserverConfig;
  selected: SelectedItem | null;
  dwarf: DwarfControllerHandle;
  dwarfScopeLocked?: boolean;
  onToggleDwarfScopeLock?: () => void;
  leftDrawerOpen?: boolean;
  rightDrawerOpen?: boolean;
}

export function DwarfFloatingWindow({
  open,
  onClose,
  onOpenFullModal,
  theme,
  observer,
  selected,
  dwarf,
  dwarfScopeLocked = false,
  onToggleDwarfScopeLock,
  leftDrawerOpen = false,
  rightDrawerOpen = false,
}: DwarfFloatingWindowProps) {
  const ui = getUiTheme(theme);
  const act = getNightActiveClass(theme);
  const { status, prefs, setPrefs, busyAction, actionNotice, setActionNotice } = dwarf;
  const [collapsed, setCollapsed] = useState(false);
  const [paramLensTab, setParamLensTab] = useState<'tele' | 'wide'>('tele');
  const [showMotorPad, setShowMotorPad] = useState(false);
  const [showFocusPad, setShowFocusPad] = useState(false);
  const [showMonitor, setShowMonitor] = useState(true);
  const [confirmPowerAction, setConfirmPowerAction] = useState<'reboot' | 'shutdown' | null>(null);
  const [showDeviceMenu, setShowDeviceMenu] = useState(false);
  const [sectionOpen, setSectionOpen] = useState({ prep: true, goto: true, capture: true });
  const toggleSection = (key: 'prep' | 'goto' | 'capture') =>
    setSectionOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const prevConnectedRef = useRef<boolean>(false);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const isConnected = status.connectionState === 'connected';
  const isConnecting = status.connectionState === 'connecting' || busyAction === 'connect';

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
      label = formatObjectDisplayName(
        selected.data.name || selected.data.bayer || selected.data.disc,
        selected.data.koName,
        'ko'
      );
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

  // Estimated direction the scope points at (from the synced / GoTo pointing), used when the
  // rotation motor cannot report its angle.
  const scopeHz = useMemo(() => {
    if (status.pointingRaHours === null || status.pointingDecDeg === null) return null;
    if (!status.isSynced && status.pointingSource !== 'goto') return null;
    const lst = getLSTDeg(Date.now(), observer.lon);
    return equatorialToHorizontal(status.pointingRaHours * 15, status.pointingDecDeg, lst, observer.lat);
  }, [status.pointingRaHours, status.pointingDecDeg, status.isSynced, status.pointingSource, observer.lat, observer.lon]);

  // Clamp dragged position within viewport on resize
  useEffect(() => {
    if (!open || !pos) return;
    const onResize = () => {
      const parent = panelRef.current?.parentElement;
      const el = panelRef.current;
      if (!parent || !el) return;
      const maxX = Math.max(8, parent.clientWidth - el.offsetWidth - 8);
      const maxY = Math.max(8, parent.clientHeight - el.offsetHeight - 8);
      setPos((cur) =>
        cur
          ? {
              x: Math.max(8, Math.min(maxX, cur.x)),
              y: Math.max(8, Math.min(maxY, cur.y)),
            }
          : null
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open, pos]);

  // Auto-open live monitor when telescope transitions to connected so continuous view starts immediately
  useEffect(() => {
    if (isConnected && !prevConnectedRef.current) {
      setShowMonitor(true);
    }
    if (!isConnected) {
      setConfirmPowerAction(null);
    }
    prevConnectedRef.current = isConnected;
  }, [isConnected]);

  if (!open) return null;

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const el = panelRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const elRect = el.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    const origX = elRect.left - parentRect.left;
    const origY = elRect.top - parentRect.top;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX,
      origY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = panelRef.current;
    const parent = el?.parentElement;
    if (!drag || !el || !parent) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const maxX = Math.max(8, parent.clientWidth - el.offsetWidth - 8);
    const maxY = Math.max(8, parent.clientHeight - el.offsetHeight - 8);
    setPos({
      x: Math.max(8, Math.min(maxX, drag.origX + dx)),
      y: Math.max(8, Math.min(maxY, drag.origY + dy)),
    });
  };

  const handleHeaderPointerUp = () => {
    dragRef.current = null;
  };

  const defaultRightPx = rightDrawerOpen ? 312 : 12;
  const defaultTopPx = 56;
  const avoidLeftStyle =
    pos === null && leftDrawerOpen && !rightDrawerOpen
      ? { right: `${defaultRightPx}px`, top: `${defaultTopPx}px` }
      : pos === null
      ? { right: `${defaultRightPx}px`, top: `${defaultTopPx}px` }
      : { left: `${pos.x}px`, top: `${pos.y}px` };

  const connStatusText =
    status.connectionState === 'connected'
      ? status.isSimulated
        ? `● 시뮬레이션 · ${status.modelName || 'DWARF'}`
        : `● 연결됨 · ${status.modelName || 'DWARF'}`
      : status.connectionState === 'connecting'
      ? '● 연결 중'
      : status.connectionState === 'occupied'
      ? '▲ 점유 충돌 (4409)'
      : status.connectionState === 'error'
      ? '✖ 연결 오류'
      : '○ 대기 중';

  const teleExposures = status.exposures;
  const teleGains = status.gains;
  const wideExposures =
    status.wideExposures && status.wideExposures.length > 0
      ? status.wideExposures
      : status.exposures.filter((e) => e.seconds <= 30);
  const wideGains =
    status.wideGains && status.wideGains.length > 0 ? status.wideGains : status.gains;
  const monitorChannel: 'tele' | 'wide' = prefs.activeCameraChannel === 'wide' ? 'wide' : 'tele';
  const isTeleParamDirty = Boolean(
    isConnected &&
      status.lastCaptureParams &&
      (status.lastCaptureParams.exposureName !== prefs.exposure ||
        status.lastCaptureParams.expMode !== prefs.teleExpMode ||
        status.lastCaptureParams.gain !== prefs.gain ||
        status.lastCaptureParams.filterKey !== prefs.filterKey)
  );
  const isWideParamDirty = Boolean(
    isConnected &&
      status.lastWideCaptureParams &&
      (status.lastWideCaptureParams.exposureName !== prefs.wideExposure ||
        status.lastWideCaptureParams.expMode !== prefs.wideExpMode ||
        status.lastWideCaptureParams.gain !== prefs.wideGain)
  );
  const isActiveParamDirty = paramLensTab === 'wide' ? isWideParamDirty : isTeleParamDirty;

  const rotationShortText =
    status.rotationDeg !== null
      ? `${status.rotationDeg.toFixed(0)}°`
      : scopeHz
      ? `~${scopeHz.azDeg.toFixed(0)}°`
      : status.rotationLocked
      ? '잠김'
      : status.rotationErrorCode === -14511
      ? '리셋실패'
      : status.rotationErrorCode === -14520
      ? '원점필요'
      : '—';

  const deviceBusy =
    busyAction === 'disconnect' ||
    busyAction === 'reconnect' ||
    busyAction === 'reboot' ||
    busyAction === 'shutdown';
  const gotoActive = status.gotoState === 1 || status.gotoState === 4;
  const calibrating = status.calibrationState === 1 || status.calibrationState === 4;
  const prepDone = Boolean(status.preparedAt);
  const stepBtn = `px-1 py-1.5 border text-[10px] min-w-0 font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap`;
  const statusDotClass =
    status.connectionState === 'connected'
      ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]'
      : status.connectionState === 'connecting'
      ? 'bg-amber-400 animate-pulse'
      : status.connectionState === 'error' || status.connectionState === 'occupied'
      ? 'bg-rose-500'
      : 'bg-slate-500';

  const shootLabel =
    prefs.shootingMode === 'general'
      ? FLOATING_GENERAL_SUBS.find((s) => s.key === prefs.generalSubMode)?.label ?? '일반'
      : FLOATING_MODES.find((m) => m.key === prefs.shootingMode)?.label ?? '';

  return (
    <div
      ref={panelRef}
      role="region"
      aria-label="DWARF 망원경 제어 창"
      className={`no-print absolute z-[42] w-[360px] max-w-[calc(100%-16px)] border shadow-2xl backdrop-blur-md flex flex-col overflow-hidden select-none ${ui.hudOverlay}`}
      style={{
        borderRadius: '10px',
        ...avoidLeftStyle,
      }}
    >
      {/* Header: drag handle · connection · window buttons */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
        className={`px-3 pt-2 pb-1.5 border-b cursor-grab active:cursor-grabbing ${ui.header}`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <Telescope className={`w-4 h-4 shrink-0 ${ui.accentText}`} />
            <div className="min-w-0 leading-tight">
              <div className={`text-[12px] font-bold tracking-[-0.02em] truncate ${ui.textPrimary}`}>
                {status.modelName || 'DWARF 망원경'}
              </div>
              <div className={`flex items-center gap-1.5 text-[9.5px] ${ui.textMuted}`}>
                <span className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass}`} />
                <span className="truncate">{connStatusText.replace(/^[●○▲✖]\s*/, '')}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isConnected && onToggleDwarfScopeLock && (
              <button
                type="button"
                onClick={onToggleDwarfScopeLock}
                title={
                  dwarfScopeLocked
                    ? '성도 화면이 망원경 시야에 고정되어 있습니다. 클릭하면 해제합니다.'
                    : '성도 화면의 중심을 망원경 현재 시야에 고정합니다.'
                }
                aria-label={dwarfScopeLocked ? '성도 고정 해제' : '성도를 망원경 시야에 고정'}
                className={`p-1.5 border cursor-pointer ${dwarfScopeLocked ? act : ui.buttonIdle}`}
                style={{ borderRadius: '6px' }}
              >
                {dwarfScopeLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenFullModal}
              title="상세 제어 화면 열기 (로그 · 다크프레임 · 수동 좌표)"
              aria-label="상세 제어 화면 열기"
              className={`p-1.5 border cursor-pointer ${ui.buttonIdle}`}
              style={{ borderRadius: '6px' }}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? '제어창 펼치기' : '제어창 접기'}
              aria-expanded={!collapsed}
              className={`p-1.5 border cursor-pointer ${ui.buttonIdle}`}
              style={{ borderRadius: '6px' }}
            >
              {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="창 닫기 (연결 유지)"
              aria-label="망원경 제어창 닫기"
              className={`p-1.5 border cursor-pointer ${ui.buttonIdle}`}
              style={{ borderRadius: '6px' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Telemetry strip: battery · temperature · axes · activity */}
        {isConnected && (
          <div className={`mt-1.5 flex items-center gap-2.5 text-[10px] font-mono tabular-nums ${ui.textSecondary}`}>
            <span className="flex items-center gap-1" title="배터리">
              <Battery className="w-3 h-3 opacity-70" />
              {status.batteryPct !== null ? `${status.batteryPct}%` : '—'}
            </span>
            <span className="flex items-center gap-1" title="온도 (본체 / 망원 센서)">
              <Thermometer className="w-3 h-3 opacity-70" />
              {status.temperatureC !== null ? `${status.temperatureC}°` : '—'}
              {status.cmosTempTeleC !== null ? `/${status.cmosTempTeleC}°` : ''}
            </span>
            <span className="flex items-center gap-1 min-w-0" title="방위축 / 고도축 모터 각도">
              <Crosshair className="w-3 h-3 opacity-70 shrink-0" />
              <span className="truncate">
                {rotationShortText}/{status.pitchDeg !== null ? `${status.pitchDeg.toFixed(0)}°` : '—'}
              </span>
            </span>
            <span className="ml-auto truncate">
              {gotoActive ? (
                <span className={ui.accentText}>
                  {status.gotoState === 4 ? '별 인식 중' : `이동 ${Math.round((status.gotoProgress ?? 0) * 100)}%`}
                </span>
              ) : status.captureState === 1 ? (
                <span className={ui.accentText}>
                  촬영 {status.stackedCount}/{status.totalFrameCount || '?'}
                </span>
              ) : status.trackingState === 1 ? (
                <span className={ui.accentText}>추적 · {status.activeTargetName || '대상'}</span>
              ) : calibrating ? (
                <span className={ui.accentText}>별 정렬 중</span>
              ) : (
                <span className={ui.textMuted}>대기</span>
              )}
            </span>
          </div>
        )}
      </div>

      {/* Collapsed: one-line summary only */}
      {collapsed && !isConnected && (
        <div className={`px-3 py-1.5 text-[10.5px] ${ui.textMuted}`}>{status.host || '연결 안 됨'}</div>
      )}

      {/* Expanded Body */}
      {!collapsed && (
        <div className="p-2.5 space-y-2 text-[11px] max-h-[calc(100vh-150px)] overflow-y-auto astro-scroll">
          {/* Connect (only when not connected) */}
          {!isConnected && (
            <FloatingSection ui={ui} act={act} step="연결" title="망원경 연결" open>
              <div className="space-y-1.5">
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={prefs.host}
                    disabled={isConnecting}
                    onChange={(e) => setPrefs((p) => ({ ...p, host: e.target.value }))}
                    placeholder="192.168.88.1"
                    aria-label="망원경 IP 주소"
                    className={`flex-1 min-w-0 px-2 py-1.5 border font-mono text-[11px] ${ui.input}`}
                    style={{ borderRadius: '6px' }}
                  />
                  {(() => {
                    const isSaved = prefs.savedHosts.some(
                      (h) => h.host.toLowerCase() === prefs.host.trim().toLowerCase()
                    );
                    return (
                      <button
                        type="button"
                        disabled={!prefs.host.trim()}
                        onClick={() => dwarf.saveHost(prefs.host, undefined, prefs.modelOverride)}
                        title={isSaved ? '이미 저장된 IP (업데이트)' : '현재 IP 저장'}
                        aria-label="현재 IP 저장"
                        className={`p-1.5 border cursor-pointer disabled:opacity-45 shrink-0 ${
                          isSaved ? ui.buttonIdle : ui.buttonSave
                        }`}
                        style={{ borderRadius: '6px' }}
                      >
                        {isSaved ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                      </button>
                    );
                  })()}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    disabled={isConnecting || !prefs.host.trim()}
                    onClick={() => void dwarf.connect()}
                    className={`col-span-2 py-1.5 border font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 ${act}`}
                    style={{ borderRadius: '6px' }}
                  >
                    {isConnecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
                    <span>{isConnecting ? '연결 중…' : '연결'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={() => void dwarf.connectSimulator()}
                    title="실물 망원경 없이 시뮬레이션 모드로 연결"
                    className={`py-1.5 border font-medium cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                    style={{ borderRadius: '6px' }}
                  >
                    시뮬레이션
                  </button>
                </div>
                {prefs.savedHosts.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {prefs.savedHosts.map((entry) => {
                      const active = prefs.host.trim().toLowerCase() === entry.host.toLowerCase();
                      return (
                        <div
                          key={entry.id}
                          className={`inline-flex items-center border overflow-hidden text-[9.5px] ${
                            active ? act : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '6px' }}
                        >
                          <button
                            type="button"
                            onClick={() => dwarf.selectSavedHost(entry)}
                            className="px-1.5 py-0.5 font-mono truncate max-w-[165px] cursor-pointer"
                          >
                            {entry.label ? `${entry.label} · ${entry.host}` : entry.host}
                          </button>
                          <button
                            type="button"
                            onClick={() => dwarf.removeSavedHost(entry.id)}
                            aria-label={`${entry.host} 삭제`}
                            className="px-1 py-0.5 border-l border-current/20 opacity-70 hover:opacity-100 cursor-pointer"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </FloatingSection>
          )}

          {/* Notice / error */}
          {(actionNotice || status.lastError) && (
            <div
              className={`px-2.5 py-1.5 border flex items-center justify-between gap-1.5 text-[10px] ${
                actionNotice?.type === 'ok'
                  ? `${ui.border} ${ui.panelMuted} ${ui.accentText}`
                  : theme === 'white'
                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                  : 'border-rose-500/50 bg-rose-950/35 text-rose-200'
              }`}
              style={{ borderRadius: '6px' }}
            >
              <span className="truncate">{actionNotice?.text || status.lastError}</span>
              {actionNotice && (
                <button
                  type="button"
                  onClick={() => setActionNotice(null)}
                  aria-label="알림 닫기"
                  className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {isConnected && (
            <>
              {/* Step 1: setup */}
              <FloatingSection
                ui={ui}
                act={act}
                step="1"
                title="관측 준비"
                hint={calibrating ? '별 정렬 중' : prepDone ? '위치 설정됨' : '처음 한 번'}
                hintActive={calibrating || prepDone}
                open={sectionOpen.prep}
                onToggle={() => toggleSection('prep')}
              >
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void dwarf.prepare(observer.lat, observer.lon)}
                    title="위치·시간을 망원경에 보내고 천문 모드를 준비합니다"
                    className={`${stepBtn} ${prepDone ? act : ui.buttonIdle}`}
                    style={{ borderRadius: '6px' }}
                  >
                    {busyAction === 'prepare' ? (
                      <Loader2 className="w-3 h-3 shrink-0 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                    )}
                    <span className="truncate">위치 준비</span>
                  </button>
                  {calibrating ? (
                    <button
                      type="button"
                      onClick={() => void dwarf.stopCalibration()}
                      title="별 정렬 중단"
                      className={`${stepBtn} ${act}`}
                      style={{ borderRadius: '6px' }}
                    >
                      <Square className="w-3 h-3 shrink-0" />
                      <span className="truncate">정렬 중단</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void dwarf.startCalibration()}
                      title="별 정렬 (GoTo 정확도를 위해 필요)"
                      className={`${stepBtn} ${ui.buttonIdle}`}
                      style={{ borderRadius: '6px' }}
                    >
                      <RefreshCw className="w-3 h-3 shrink-0" />
                      <span className="truncate">별 정렬</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(busyAction) && status.autofocusState !== 1}
                    title={status.autofocusState === 1 ? 'AF 중단' : '정밀 자동 초점'}
                    onClick={() =>
                      status.autofocusState === 1 ? void dwarf.stopAutofocus() : void dwarf.runAutofocus(false)
                    }
                    className={`${stepBtn} ${status.autofocusState === 1 ? act : ui.buttonIdle}`}
                    style={{ borderRadius: '6px' }}
                  >
                    <Focus className="w-3 h-3 shrink-0" />
                    <span className="truncate">{status.autofocusState === 1 ? 'AF 중단' : '정밀 AF'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void dwarf.runAutofocus(true)}
                    title="빠른 자동 초점 (무한대)"
                    className={`${stepBtn} ${ui.buttonIdle}`}
                    style={{ borderRadius: '6px' }}
                  >
                    <Focus className="w-3 h-3 shrink-0" />
                    <span className="truncate">빠른 AF</span>
                  </button>
                </div>
              </FloatingSection>

              {/* Step 2: go to target */}
              <FloatingSection
                ui={ui}
                act={act}
                step="2"
                title="천체로 이동"
                hint={
                  gotoActive
                    ? status.gotoState === 4
                      ? '별 인식 중'
                      : `이동 중 ${Math.round((status.gotoProgress ?? 0) * 100)}%`
                    : status.isSynced
                    ? `기준: ${status.syncedTargetName || '사용자 좌표'}`
                    : undefined
                }
                hintActive={gotoActive}
                open={sectionOpen.goto}
                onToggle={() => toggleSection('goto')}
              >
                {selectedSummary ? (
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className={`text-[12.5px] font-bold truncate ${ui.textPrimary}`}>
                          {selectedSummary.label}
                        </div>
                        <div className={`text-[9.5px] font-mono tabular-nums truncate ${ui.textMuted}`}>
                          {formatRA(selectedSummary.raDeg)} · {formatDec(selectedSummary.decDeg)}
                        </div>
                      </div>
                      <div
                        className={`shrink-0 text-right text-[9.5px] font-mono tabular-nums leading-tight ${
                          selectedSummary.altDeg < 0 ? 'text-rose-400' : ui.textSecondary
                        }`}
                      >
                        <div>고도 {selectedSummary.altDeg.toFixed(0)}°</div>
                        <div className={ui.textMuted}>방위 {selectedSummary.azDeg.toFixed(0)}°</div>
                      </div>
                    </div>
                    {gotoActive && (
                      <div
                        className={`h-1 w-full overflow-hidden ${ui.panel}`}
                        style={{ borderRadius: '999px' }}
                        aria-hidden="true"
                      >
                        <div
                          className={`h-full ${act}`}
                          style={{ width: `${Math.max(4, Math.round((status.gotoProgress ?? 0) * 100))}%` }}
                        />
                      </div>
                    )}
                    <div className="flex items-center gap-1">
                      {gotoActive ? (
                        <button
                          type="button"
                          onClick={() => void dwarf.stopGoto()}
                          className={`flex-1 py-1.5 border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${act}`}
                          style={{ borderRadius: '6px' }}
                        >
                          <Square className="w-3.5 h-3.5" />
                          <span>이동 중단</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            void dwarf.gotoTarget({
                              name: selectedSummary.label,
                              raHours: selectedSummary.raHours,
                              decDeg: selectedSummary.decDeg,
                              solarSystemId: selectedSummary.solarSystemId,
                              lat: observer.lat,
                              lon: observer.lon,
                            })
                          }
                          className={`flex-1 py-1.5 border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${act}`}
                          style={{ borderRadius: '6px' }}
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                          <span>GoTo</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        title="망원경이 지금 이 천체를 보고 있다고 성도에 맞춥니다 (Sync)"
                        onClick={() =>
                          void dwarf.syncToTarget({
                            name: selectedSummary.label,
                            raHours: selectedSummary.raHours,
                            decDeg: selectedSummary.decDeg,
                            lat: observer.lat,
                            lon: observer.lon,
                          })
                        }
                        className={`px-2.5 py-1.5 border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                        style={{ borderRadius: '6px' }}
                      >
                        <Target className="w-3.5 h-3.5" />
                        <span>여기로 맞춤</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className={`text-[10px] leading-snug ${ui.textMuted}`}>
                      성도에서 천체를 클릭하면 여기에 나타납니다. 우클릭 메뉴로도 GoTo·맞춤을 할 수 있어요.
                    </div>
                    {gotoActive && (
                      <button
                        type="button"
                        onClick={() => void dwarf.stopGoto()}
                        className={`w-full py-1.5 border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${act}`}
                        style={{ borderRadius: '6px' }}
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>이동 중단 ({status.activeTargetName || '대상'})</span>
                      </button>
                    )}
                  </div>
                )}
              </FloatingSection>

              {/* Step 3: capture */}
              <FloatingSection
                ui={ui}
                act={act}
                step="3"
                title="촬영"
                hint={
                  status.captureState === 1
                    ? `${status.stackedCount}/${status.totalFrameCount || '?'} 장`
                    : status.isRecording
                    ? '녹화 중'
                    : status.isTimelapsing
                    ? '타임랩스 중'
                    : status.isBursting
                    ? '연사 중'
                    : shootLabel
                }
                hintActive={
                  status.captureState === 1 || status.isRecording || status.isTimelapsing || status.isBursting
                }
                open={sectionOpen.capture}
                onToggle={() => toggleSection('capture')}
              >
                <div className="space-y-2">
                  {/* Shooting modes */}
                  <div className="grid grid-cols-5 gap-1" role="tablist" aria-label="촬영 모드">
                    {FLOATING_MODES.map((m) => {
                      const active = prefs.shootingMode === m.key;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          disabled={Boolean(busyAction)}
                          onClick={() => void dwarf.selectShootingMode(m.key)}
                          title={m.label}
                          aria-label={m.label}
                          className={`py-1.5 border flex items-center justify-center cursor-pointer disabled:opacity-50 ${
                            active ? act : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '6px' }}
                        >
                          <m.Icon className="w-4 h-4" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>

                  {prefs.shootingMode === 'general' && (
                    <div className={`grid grid-cols-4 border overflow-hidden ${ui.border}`} style={{ borderRadius: '6px' }}>
                      {FLOATING_GENERAL_SUBS.map((sub, idx) => {
                        const active = prefs.generalSubMode === sub.key;
                        return (
                          <button
                            key={sub.key}
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void dwarf.selectShootingMode('general', { generalSubMode: sub.key })}
                            className={`py-1 text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                              idx > 0 ? `border-l ${ui.border}` : ''
                            } ${active ? act : ui.buttonIdle}`}
                          >
                            {sub.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Exposure parameters */}
                  <div className={`p-1.5 border space-y-1.5 ${ui.border}`} style={{ borderRadius: '6px' }}>
                    <div className="flex items-center justify-between gap-1.5">
                      <div
                        className={`inline-flex border overflow-hidden ${ui.border}`}
                        style={{ borderRadius: '5px' }}
                        role="tablist"
                        aria-label="설정할 렌즈"
                      >
                        {(['tele', 'wide'] as const).map((lens, idx) => (
                          <button
                            key={lens}
                            type="button"
                            role="tab"
                            aria-selected={paramLensTab === lens}
                            onClick={() => setParamLensTab(lens)}
                            className={`px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                              idx > 0 ? `border-l ${ui.border}` : ''
                            } ${paramLensTab === lens ? act : ui.buttonIdle}`}
                          >
                            {lens === 'tele' ? '망원' : '광각'}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPrefs((prev) =>
                            paramLensTab === 'wide'
                              ? { ...prev, wideExpMode: prev.wideExpMode === 'auto' ? 'manual' : 'auto' }
                              : { ...prev, teleExpMode: prev.teleExpMode === 'auto' ? 'manual' : 'auto' }
                          )
                        }
                        title="자동 노출(AE) / 수동 셔터 (적용을 눌러야 망원경에 반영)"
                        className={`px-2 py-0.5 border text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${
                          (paramLensTab === 'wide' ? prefs.wideExpMode : prefs.teleExpMode) === 'auto'
                            ? act
                            : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '5px' }}
                      >
                        <Aperture className="w-3 h-3" />
                        <span>
                          {(paramLensTab === 'wide' ? prefs.wideExpMode : prefs.teleExpMode) === 'auto'
                            ? '자동 노출'
                            : '수동 노출'}
                        </span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {paramLensTab === 'tele' ? (
                        <>
                          <select
                            value={prefs.exposure}
                            disabled={prefs.teleExpMode === 'auto'}
                            onChange={(e) => setPrefs((p) => ({ ...p, exposure: e.target.value }))}
                            aria-label="망원 노출 시간"
                            title="노출 시간"
                            className={`px-1.5 py-1 border font-mono text-[10.5px] disabled:opacity-55 ${ui.input}`}
                            style={{ borderRadius: '5px' }}
                          >
                            {teleExposures.map((exp) => (
                              <option key={exp.index} value={exp.name}>
                                {exp.name}s
                              </option>
                            ))}
                          </select>
                          <select
                            value={prefs.gain}
                            onChange={(e) => setPrefs((p) => ({ ...p, gain: Number(e.target.value) }))}
                            aria-label="망원 게인"
                            title="게인"
                            className={`px-1.5 py-1 border font-mono text-[10.5px] ${ui.input}`}
                            style={{ borderRadius: '5px' }}
                          >
                            {teleGains.map((g) => (
                              <option key={g.index} value={g.value}>
                                G{g.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={prefs.filterKey}
                            onChange={(e) =>
                              setPrefs((p) => ({ ...p, filterKey: e.target.value as 'vis' | 'astro' | 'duo' }))
                            }
                            aria-label="망원 필터"
                            title="필터"
                            className={`px-1.5 py-1 border text-[10px] ${ui.input}`}
                            style={{ borderRadius: '5px' }}
                          >
                            {status.filters.map((f) => (
                              <option key={f.key} value={f.key}>
                                {f.key.toUpperCase()}
                              </option>
                            ))}
                          </select>
                        </>
                      ) : (
                        <>
                          <select
                            value={prefs.wideExposure}
                            disabled={prefs.wideExpMode === 'auto'}
                            onChange={(e) => setPrefs((p) => ({ ...p, wideExposure: e.target.value }))}
                            aria-label="광각 노출 시간"
                            title="노출 시간"
                            className={`px-1.5 py-1 border font-mono text-[10.5px] disabled:opacity-55 ${ui.input}`}
                            style={{ borderRadius: '5px' }}
                          >
                            {wideExposures.map((exp) => (
                              <option key={exp.index} value={exp.name}>
                                {exp.name}s
                              </option>
                            ))}
                          </select>
                          <select
                            value={prefs.wideGain}
                            onChange={(e) => setPrefs((p) => ({ ...p, wideGain: Number(e.target.value) }))}
                            aria-label="광각 게인"
                            title="게인"
                            className={`px-1.5 py-1 border font-mono text-[10.5px] ${ui.input}`}
                            style={{ borderRadius: '5px' }}
                          >
                            {wideGains.map((g) => (
                              <option key={g.index} value={g.value}>
                                G{g.name}
                              </option>
                            ))}
                          </select>
                          <div
                            className={`px-1.5 py-1 border text-[9.5px] flex items-center justify-center opacity-60 truncate ${ui.input}`}
                            style={{ borderRadius: '5px' }}
                          >
                            필터 없음
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          paramLensTab === 'wide'
                            ? void dwarf.applyWideCaptureParams()
                            : void dwarf.applyCaptureParams()
                        }
                        title={isActiveParamDirty ? '바뀐 설정이 있습니다. 눌러서 망원경에 반영하세요.' : '설정을 망원경에 반영'}
                        className={`flex-1 py-1 border text-[10px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                          isActiveParamDirty ? act : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '5px' }}
                      >
                        {isActiveParamDirty ? '● ' : ''}
                        {paramLensTab === 'tele' ? '망원에 적용' : '광각에 적용'}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void dwarf.applyBothCaptureParams()}
                        title="망원·광각 설정을 함께 적용"
                        className={`px-2 py-1 border text-[10px] font-medium cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                        style={{ borderRadius: '5px' }}
                      >
                        둘 다 적용
                      </button>
                    </div>
                  </div>

                  {/* Primary shutter */}
                  {(() => {
                    const primary = `w-full py-2 border text-[11.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${act}`;
                    if (prefs.shootingMode === 'general') {
                      if (prefs.generalSubMode === 'photo') {
                        return (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void dwarf.triggerGeneralShoot('photo', monitorChannel)}
                            className={primary}
                            style={{ borderRadius: '7px' }}
                          >
                            <Camera className="w-4 h-4" />
                            <span>사진 촬영 ({monitorChannel === 'wide' ? '광각' : '망원'})</span>
                          </button>
                        );
                      }
                      if (prefs.generalSubMode === 'burst') {
                        return (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              void dwarf.triggerGeneralShoot(status.isBursting ? 'burst_stop' : 'burst_start', monitorChannel)
                            }
                            className={primary}
                            style={{ borderRadius: '7px' }}
                          >
                            {status.isBursting ? <Square className="w-4 h-4" /> : <Layers className="w-4 h-4" />}
                            <span>{status.isBursting ? '연사 중지' : '연사 시작'}</span>
                          </button>
                        );
                      }
                      if (prefs.generalSubMode === 'video') {
                        return (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              void dwarf.triggerGeneralShoot(status.isRecording ? 'record_stop' : 'record_start', monitorChannel)
                            }
                            className={primary}
                            style={{ borderRadius: '7px' }}
                          >
                            {status.isRecording ? <Square className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                            <span>{status.isRecording ? '녹화 중지' : '동영상 녹화'}</span>
                          </button>
                        );
                      }
                      return (
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            void dwarf.triggerGeneralShoot(
                              status.isTimelapsing ? 'timelapse_stop' : 'timelapse_start',
                              monitorChannel
                            )
                          }
                          className={primary}
                          style={{ borderRadius: '7px' }}
                        >
                          {status.isTimelapsing ? <Square className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                          <span>{status.isTimelapsing ? '타임랩스 중지' : '타임랩스 시작'}</span>
                        </button>
                      );
                    }
                    if (status.captureState === 1) {
                      return (
                        <button
                          type="button"
                          onClick={() => void dwarf.stopCapture()}
                          className={primary}
                          style={{ borderRadius: '7px' }}
                        >
                          <Square className="w-4 h-4" />
                          <span>
                            촬영 중지 · {status.stackedCount}/{status.totalFrameCount || '?'}
                          </span>
                        </button>
                      );
                    }
                    return (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void dwarf.startCapture()}
                        className={primary}
                        style={{ borderRadius: '7px' }}
                      >
                        <Play className="w-4 h-4" />
                        <span>{prefs.shootingMode === 'star_trails' ? '별 궤적 촬영 시작' : '스태킹 촬영 시작'}</span>
                      </button>
                    );
                  })()}
                </div>
              </FloatingSection>

              {/* Live view */}
              <FloatingSection
                ui={ui}
                act={act}
                icon={<Eye className="w-3 h-3" />}
                title="실시간 화면"
                hint={monitorChannel === 'wide' ? '광각 메인' : '망원 메인'}
                open={showMonitor}
                onToggle={() => setShowMonitor((v) => !v)}
                flush
              >
                <DwarfLiveMonitorView
                  compact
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
                  onMainChannelChange={dwarf.switchCameraChannel}
                  onToggleExpMode={dwarf.toggleExposureMode}
                  streamRefreshToken={dwarf.streamRefreshToken}
                  teleRefreshToken={dwarf.teleRefreshToken}
                  wideRefreshToken={dwarf.wideRefreshToken}
                  busyAction={busyAction}
                  onOpenCameraStream={dwarf.openCameraStream}
                  onSaveLiveSnapshot={dwarf.saveLiveSnapshot}
                  onCenterByOffset={dwarf.centerByViewOffset}
                />
              </FloatingSection>

              {/* Manual focus */}
              <FloatingSection
                ui={ui}
                act={act}
                icon={<Focus className="w-3 h-3" />}
                title="수동 초점"
                hint={status.focusPosition !== null && status.focusPosition !== undefined ? `위치 ${status.focusPosition}` : undefined}
                open={showFocusPad}
                onToggle={() => setShowFocusPad((v) => !v)}
              >
                <DwarfManualFocusPad
                  compact
                  theme={theme}
                  disabled={!isConnected}
                  focusPosition={status.focusPosition}
                  focusMoving={status.focusMoving}
                  autofocusState={status.autofocusState}
                  isLiveStacking={status.captureState === 1}
                  onStepFocus={dwarf.manualFocusStep}
                  onStartContinuousFocus={dwarf.startManualFocus}
                  onStopContinuousFocus={dwarf.stopManualFocus}
                  onMoveToFocusPosition={dwarf.moveFocusToPosition}
                  onRunAutofocus={dwarf.runAutofocus}
                  onStopAutofocus={dwarf.stopAutofocus}
                />
              </FloatingSection>

              {/* Manual motor */}
              <FloatingSection
                ui={ui}
                act={act}
                icon={<Sliders className="w-3 h-3" />}
                title="수동 이동 (조이스틱)"
                open={showMotorPad}
                onToggle={() => setShowMotorPad((v) => !v)}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => void dwarf.motorAction('position')}
                      title="모터 각도 다시 읽기"
                      className={`px-2 py-0.5 border text-[9.5px] cursor-pointer ${ui.buttonIdle}`}
                      style={{ borderRadius: '5px' }}
                    >
                      각도 읽기
                    </button>
                    <button
                      type="button"
                      onClick={() => void dwarf.motorAction('reset')}
                      title="두 축을 원점으로 리셋"
                      className={`px-2 py-0.5 border text-[9.5px] cursor-pointer ${ui.buttonIdle}`}
                      style={{ borderRadius: '5px' }}
                    >
                      원점 리셋
                    </button>
                    {status.modelKey === 'dwarf3' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void dwarf.motorAction('zenith')}
                          className={`px-2 py-0.5 border text-[9.5px] cursor-pointer ${ui.buttonIdle}`}
                          style={{ borderRadius: '5px' }}
                        >
                          천정
                        </button>
                        <button
                          type="button"
                          onClick={() => void dwarf.motorAction('close')}
                          className={`px-2 py-0.5 border text-[9.5px] cursor-pointer ${ui.buttonIdle}`}
                          style={{ borderRadius: '5px' }}
                        >
                          파킹
                        </button>
                      </>
                    )}
                  </div>
                  <DwarfJoystickPad
                    compact
                    theme={theme}
                    disabled={!isConnected}
                    onStartStream={dwarf.startJoystick}
                    onStopStream={dwarf.stopJoystick}
                    onEmergencyStop={() => dwarf.motorAction('stop').then(() => undefined)}
                  />
                  <div className={`pt-2 border-t ${ui.divider}`}>
                    <DwarfAngleSetPanel
                      theme={theme}
                      busy={Boolean(busyAction)}
                      currentAzDeg={scopeHz?.azDeg ?? null}
                      currentAltDeg={scopeHz?.altDeg ?? null}
                      onSet={dwarf.syncToHorizontal}
                    />
                  </div>
                </div>
              </FloatingSection>
            </>
          )}

          {/* Footer: save folder · device menu */}
          <div className="pt-0.5 space-y-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void dwarf.openFolderPicker()}
                title={dwarf.photoSaveDir ? `사진 저장 위치: ${dwarf.photoSaveDir} (클릭하여 변경)` : '사진 저장 위치 지정'}
                className={`flex-1 min-w-0 px-2 py-1 border text-[10px] font-medium flex items-center gap-1 cursor-pointer ${ui.buttonIdle}`}
                style={{ borderRadius: '6px' }}
              >
                <FolderOpen className="w-3 h-3 shrink-0" />
                <span className="truncate">{dwarf.photoSaveDir ? dwarf.photoSaveDir : '사진 저장 폴더 지정'}</span>
              </button>
              {(isConnected || status.connectionState === 'error' || status.connectionState === 'occupied') && (
                <button
                  type="button"
                  onClick={() => setShowDeviceMenu((v) => !v)}
                  aria-expanded={showDeviceMenu}
                  className={`px-2 py-1 border text-[10px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showDeviceMenu ? act : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '6px' }}
                >
                  <Power className="w-3 h-3" />
                  <span>장치</span>
                  {showDeviceMenu ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}
            </div>

            {showDeviceMenu &&
              (isConnected || status.connectionState === 'error' || status.connectionState === 'occupied') && (
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={deviceBusy}
                    onClick={() => void dwarf.reconnect()}
                    title="응답이 없거나 오류가 났을 때 연결을 끊고 새로 연결"
                    className={`px-2 py-1 border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                    style={{ borderRadius: '6px' }}
                  >
                    <RotateCcw className={`w-3 h-3 ${busyAction === 'reconnect' ? 'animate-spin' : ''}`} />
                    <span>{busyAction === 'reconnect' ? '재연결 중' : '다시 연결'}</span>
                  </button>
                  {isConnected && (
                    <>
                      <button
                        type="button"
                        disabled={deviceBusy}
                        onClick={() => void dwarf.disconnect()}
                        className={`px-2 py-1 border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                        style={{ borderRadius: '6px' }}
                      >
                        <WifiOff className="w-3 h-3" />
                        <span>연결 해제</span>
                      </button>
                      <button
                        type="button"
                        disabled={deviceBusy}
                        onClick={() => setConfirmPowerAction((prev) => (prev === 'reboot' ? null : 'reboot'))}
                        title="망원경을 재부팅합니다 (한 번 더 확인)"
                        className={`px-2 py-1 border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${
                          confirmPowerAction === 'reboot' ? act : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '6px' }}
                      >
                        <RefreshCw className={`w-3 h-3 ${busyAction === 'reboot' ? 'animate-spin' : ''}`} />
                        <span>{busyAction === 'reboot' ? '재부팅 중' : '재부팅'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={deviceBusy}
                        onClick={() => setConfirmPowerAction((prev) => (prev === 'shutdown' ? null : 'shutdown'))}
                        title="망원경 전원을 끕니다 (한 번 더 확인)"
                        className={`px-2 py-1 border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${
                          confirmPowerAction === 'shutdown'
                            ? theme === 'red'
                              ? 'bg-red-900/50 border-red-500/70 text-red-100'
                              : theme === 'white'
                              ? 'bg-red-100 border-red-500 text-red-900'
                              : 'bg-red-500/20 border-red-500/60 text-red-200'
                            : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '6px' }}
                      >
                        <Power className="w-3 h-3" />
                        <span>{busyAction === 'shutdown' ? '종료 중' : '전원 끄기'}</span>
                      </button>
                    </>
                  )}
                </div>
              )}

            {isConnected && confirmPowerAction && (
              <div
                className={`px-2.5 py-2 border flex items-center justify-between gap-2 text-[10px] ${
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
                style={{ borderRadius: '6px' }}
              >
                <span className="leading-snug">
                  {confirmPowerAction === 'reboot'
                    ? '망원경을 재부팅할까요? 현재 연결이 끊어집니다.'
                    : '망원경 전원을 끌까요? 다시 켜려면 본체 버튼을 눌러야 합니다.'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction === 'reboot' || busyAction === 'shutdown'}
                    onClick={() => {
                      const action = confirmPowerAction;
                      setConfirmPowerAction(null);
                      if (action === 'reboot') {
                        void dwarf.rebootDevice();
                      } else {
                        void dwarf.shutdownDevice();
                      }
                    }}
                    className={`px-2 py-1 border text-[10px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                      confirmPowerAction === 'shutdown'
                        ? 'bg-red-600/80 border-red-400/70 text-white hover:bg-red-600'
                        : 'bg-amber-600/80 border-amber-400/70 text-white hover:bg-amber-600'
                    }`}
                    style={{ borderRadius: '5px' }}
                  >
                    {confirmPowerAction === 'reboot' ? '재부팅' : '전원 끄기'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPowerAction(null)}
                    className={`px-2 py-1 border text-[10px] font-medium cursor-pointer whitespace-nowrap ${ui.buttonIdle}`}
                    style={{ borderRadius: '5px' }}
                  >
                    취소
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Collapsible step section used by the floating DWARF window. */
function FloatingSection({
  ui,
  act,
  step,
  icon,
  title,
  hint,
  hintActive = false,
  open,
  onToggle,
  flush = false,
  children,
}: {
  ui: ReturnType<typeof getUiTheme>;
  act: string;
  step?: string;
  icon?: React.ReactNode;
  title: string;
  hint?: string;
  hintActive?: boolean;
  open: boolean;
  onToggle?: () => void;
  flush?: boolean;
  children: React.ReactNode;
}) {
  const head = (
    <>
      {step ? (
        <span
          className={`shrink-0 min-w-[18px] h-[18px] px-1 flex items-center justify-center text-[10px] font-bold border ${act}`}
          style={{ borderRadius: '999px' }}
        >
          {step}
        </span>
      ) : (
        <span className={`shrink-0 w-[18px] h-[18px] flex items-center justify-center ${ui.textMuted}`}>{icon}</span>
      )}
      <span className={`text-[11px] font-bold tracking-[-0.01em] ${ui.textPrimary}`}>{title}</span>
      {hint && (
        <span
          className={`ml-auto min-w-0 truncate text-[9.5px] font-mono tabular-nums ${
            hintActive ? ui.accentText : ui.textMuted
          }`}
        >
          {hint}
        </span>
      )}
      {onToggle && (
        <span className={`${hint ? '' : 'ml-auto'} shrink-0 ${ui.textMuted}`}>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      )}
    </>
  );
  return (
    <section className={`border ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '8px' }}>
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="w-full px-2.5 py-1.5 flex items-center gap-2 cursor-pointer text-left"
        >
          {head}
        </button>
      ) : (
        <div className="px-2.5 py-1.5 flex items-center gap-2">{head}</div>
      )}
      {open && <div className={flush ? 'px-1.5 pb-1.5' : 'px-2.5 pb-2.5'}>{children}</div>}
    </section>
  );
}
