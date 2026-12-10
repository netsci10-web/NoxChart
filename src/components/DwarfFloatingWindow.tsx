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
  GripHorizontal,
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
import { getUiTheme } from '../utils/themeClasses';
import type {
  DwarfControllerHandle,
  DwarfGeneralSubMode,
  DwarfShootingModeKey,
} from '../hooks/useDwarfController';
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

function formatOpState(state: number, activeLabel: string, idleLabel = '대기'): string {
  if (state === 1) return activeLabel;
  if (state === 2) return '중단 중';
  if (state === 4) return '별 인식 중';
  return idleLabel;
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
  const { status, prefs, setPrefs, busyAction, actionNotice, setActionNotice } = dwarf;
  const [collapsed, setCollapsed] = useState(false);
  const [paramLensTab, setParamLensTab] = useState<'tele' | 'wide'>('tele');
  const [showMotorPad, setShowMotorPad] = useState(false);
  const [showFocusPad, setShowFocusPad] = useState(false);
  const [showMonitor, setShowMonitor] = useState(true);
  const [confirmPowerAction, setConfirmPowerAction] = useState<'reboot' | 'shutdown' | null>(null);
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
      : status.rotationLocked
      ? '잠김'
      : status.rotationErrorCode === -14511
      ? '리셋실패'
      : status.rotationErrorCode === -14520
      ? '원점필요'
      : '—';

  return (
    <div
      ref={panelRef}
      role="region"
      aria-label="DWARF 망원경 제어 창"
      className={`no-print absolute z-[42] w-[352px] max-w-[calc(100%-16px)] border shadow-2xl backdrop-blur-md flex flex-col overflow-hidden select-none ${ui.hudOverlay}`}
      style={{
        borderRadius: '8px',
        ...avoidLeftStyle,
      }}
    >
      {/* Draggable Header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
        className={`px-2.5 py-2 border-b flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing ${ui.header}`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className={`w-3.5 h-3.5 shrink-0 opacity-60 ${ui.textMuted}`} />
          <Telescope className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className={`text-[11.5px] font-bold tracking-[-0.03em] truncate ${ui.textPrimary}`}>
                DWARF 망원경 제어
              </span>
              <span
                className={`text-[10px] font-mono tabular-nums truncate ${
                  isConnected ? ui.accentText : ui.textMuted
                }`}
              >
                {connStatusText}
              </span>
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
                  ? '현재 화면이 망원경에 고정되어 있습니다. 클릭하면 고정을 해제합니다.'
                  : '성도 화면의 중심을 망원경 현재 시야에 고정합니다.'
              }
              className={`px-1.5 py-1 border text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                dwarfScopeLocked ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {dwarfScopeLocked ? (
                <Unlock className="w-3 h-3" />
              ) : (
                <Lock className="w-3 h-3" />
              )}
              <span>{dwarfScopeLocked ? 'Unlock' : 'Lock'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenFullModal}
            title="상세 제어 콘솔 열기 (로그 · 다크프레임 · 수동좌표)"
            className={`px-1.5 py-1 border text-[10px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            <Maximize2 className="w-3 h-3" />
            <span>상세</span>
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? '제어창 펼치기' : '제어창 접기'}
            aria-expanded={!collapsed}
            className={`p-1 border cursor-pointer ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="창 닫기 (연결 유지)"
            aria-label="망원경 제어창 닫기"
            className={`p-1 border cursor-pointer ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsed Quick Telemetry Strip */}
      {collapsed && (
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums">
          <span className={`truncate ${ui.textSecondary}`}>
            {status.trackingState === 1
              ? `추적: ${status.activeTargetName || '대상'}`
              : status.captureState === 1
              ? `촬영: ${status.stackedCount}/${status.totalFrameCount || '?'}`
              : status.host || '연결 상태 확인'}
          </span>
          <span className={`shrink-0 ${ui.textMuted}`}>
            {status.batteryPct !== null ? `${status.batteryPct}%` : '—'} ·{' '}
            {status.temperatureC !== null ? `${status.temperatureC}°C` : '—'}
          </span>
        </div>
      )}

      {/* Expanded Body */}
      {!collapsed && (
        <div className="p-2.5 space-y-2 text-[11px] max-h-[calc(100vh-140px)] overflow-y-auto astro-scroll">
          {/* Quick Connect Form when disconnected */}
          {!isConnected && (
            <div className={`p-2 border space-y-1.5 ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '6px' }}>
              <div className={`text-[10px] leading-snug ${ui.textMuted}`}>
                망원경 연결이 해제되었습니다. IP를 확인해 다시 연결하세요.
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={prefs.host}
                  disabled={isConnecting}
                  onChange={(e) => setPrefs((p) => ({ ...p, host: e.target.value }))}
                  placeholder="192.168.88.1"
                  className={`flex-1 min-w-0 px-2 py-1 border font-mono text-[11px] ${ui.input}`}
                  style={{ borderRadius: '4px' }}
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
                      style={{ borderRadius: '4px' }}
                    >
                      {isSaved ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <BookmarkPlus className="w-3.5 h-3.5" />
                      )}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  disabled={isConnecting || !prefs.host.trim()}
                  onClick={() => void dwarf.connect()}
                  className={`px-2 py-1 border font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${ui.buttonActive}`}
                  style={{ borderRadius: '4px' }}
                >
                  {isConnecting ? '연결 중' : '연결'}
                </button>
                <button
                  type="button"
                  disabled={isConnecting}
                  onClick={() => void dwarf.connectSimulator()}
                  title="실물 망원경 없이 시뮬레이션 모드로 연결"
                  className={`px-2 py-1 border font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                  style={{ borderRadius: '4px' }}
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
                          active ? ui.buttonActive : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '4px' }}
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
          )}

          {/* Action / Error Banner */}
          {(actionNotice || status.lastError) && (
            <div
              className={`px-2 py-1 border flex items-center justify-between gap-1.5 text-[10px] ${
                actionNotice?.type === 'ok'
                  ? `${ui.border} ${ui.panelMuted} ${ui.accentText}`
                  : theme === 'white'
                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                  : 'border-rose-500/50 bg-rose-950/35 text-rose-200'
              }`}
              style={{ borderRadius: '4px' }}
            >
              <span className="truncate">{actionNotice?.text || status.lastError}</span>
              {actionNotice && (
                <button
                  type="button"
                  onClick={() => setActionNotice(null)}
                  className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* Telemetry Readout Grid */}
          <div className={`grid grid-cols-3 gap-1.5 font-mono tabular-nums`}>
            <div className={`px-2 py-1 border ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '4px' }}>
              <div className={`text-[9px] flex items-center gap-1 ${ui.textMuted}`}>
                <Battery className="w-2.5 h-2.5" />
                <span>배터리</span>
              </div>
              <div className={`text-[11.5px] font-bold ${ui.textPrimary}`}>
                {status.batteryPct !== null ? `${status.batteryPct}%` : '—'}
              </div>
            </div>
            <div className={`px-2 py-1 border ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '4px' }}>
              <div className={`text-[9px] flex items-center gap-1 ${ui.textMuted}`}>
                <Thermometer className="w-2.5 h-2.5" />
                <span>온도</span>
              </div>
              <div className={`text-[11.5px] font-bold ${ui.textPrimary}`}>
                {status.temperatureC !== null ? `${status.temperatureC}°` : '—'}
                {status.cmosTempTeleC !== null ? `/${status.cmosTempTeleC}°` : ''}
              </div>
            </div>
            <div className={`px-2 py-1 border ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '4px' }}>
              <div className={`text-[9px] flex items-center gap-1 ${ui.textMuted}`}>
                <Crosshair className="w-2.5 h-2.5" />
                <span>방위/고도</span>
              </div>
              <div className={`text-[11px] font-bold truncate ${ui.textPrimary}`}>
                {rotationShortText}/
                {status.pitchDeg !== null ? `${status.pitchDeg.toFixed(0)}°` : '—'}
              </div>
            </div>
          </div>

          {/* Live Operation Status Summary */}
          <div
            className={`px-2 py-1 border flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono tabular-nums ${ui.panelMuted} ${ui.border}`}
            style={{ borderRadius: '4px' }}
          >
            <span>
              정렬:{' '}
              <strong className={ui.textPrimary}>
                {formatOpState(status.calibrationState, '진행')}
              </strong>
            </span>
            <span aria-hidden="true" className={ui.textMuted}>·</span>
            <span>
              GoTo:{' '}
              <strong className={ui.textPrimary}>
                {formatOpState(status.gotoState, '이동')}
              </strong>
            </span>
            <span aria-hidden="true" className={ui.textMuted}>·</span>
            <span>
              촬영:{' '}
              <strong className={status.captureState === 1 ? ui.accentText : ui.textPrimary}>
                {status.captureState === 1
                  ? `${status.stackedCount}/${status.totalFrameCount || '?'}`
                  : '대기'}
              </strong>
            </span>
            {status.trackingState === 1 && (
              <>
                <span aria-hidden="true" className={ui.textMuted}>·</span>
                <span className={ui.accentText}>
                  추적({status.activeTargetName || '대상'})
                </span>
              </>
            )}
          </div>

          {/* Step 1-2-3 Setup & Focus Controls */}
          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              onClick={() => void dwarf.prepare(observer.lat, observer.lon)}
              title="1. 위치·천문 준비"
              className={`px-1 py-1.5 border text-[10px] min-w-0 font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                status.preparedAt ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {busyAction === 'prepare' ? (
                <Loader2 className="w-3 h-3 shrink-0 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3 h-3 shrink-0" />
              )}
              <span className="truncate">1. 위치 준비</span>
            </button>

            {status.calibrationState === 1 || status.calibrationState === 4 ? (
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => void dwarf.stopCalibration()}
              title="별 정렬 중단"
                className={`px-1 py-1.5 border text-[10px] min-w-0 font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${ui.buttonActive}`}
                style={{ borderRadius: '4px' }}
              >
                <Square className="w-3 h-3 shrink-0" />
                <span className="truncate">정렬 중단</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!isConnected || Boolean(busyAction)}
                onClick={() => void dwarf.startCalibration()}
              title="2. 별 정렬"
                className={`px-1 py-1.5 border text-[10px] min-w-0 font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                <RefreshCw className="w-3 h-3 shrink-0" />
                <span className="truncate">2. 별 정렬</span>
              </button>
            )}

            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              title={status.autofocusState === 1 ? 'AF 중단' : '3. 정밀 AF'}
              onClick={() =>
                status.autofocusState === 1
                  ? void dwarf.stopAutofocus()
                  : void dwarf.runAutofocus(false)
              }
              className={`px-1 py-1.5 border text-[10px] min-w-0 font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                status.autofocusState === 1 ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              <Focus className="w-3 h-3 shrink-0" />
              <span className="truncate">{status.autofocusState === 1 ? 'AF 중단' : '3. 정밀 AF'}</span>
            </button>

            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              onClick={() => void dwarf.runAutofocus(true)}
              title="빠른 AF (무한대)"
              className={`px-1 py-1.5 border text-[10px] min-w-0 font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              <Focus className="w-3 h-3 shrink-0" />
              <span className="truncate">빠른 AF</span>
            </button>
          </div>

          {/* Selected Target GoTo & Sky Sync */}
          <div className={`p-2 border space-y-1.5 ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[10px] font-semibold ${ui.textSecondary}`}>
                선택 천체 GoTo · 성도 정렬
              </span>
              {selectedSummary ? (
                <span className={`text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
                  고도 {selectedSummary.altDeg.toFixed(0)}° · 방위 {selectedSummary.azDeg.toFixed(0)}°
                </span>
              ) : status.isSynced ? (
                <span className={`text-[9.5px] font-semibold ${ui.accentText}`}>
                  정렬됨: {status.syncedTargetName || '사용자 좌표'}
                </span>
              ) : null}
            </div>
            {status.isSynced && selectedSummary && (
              <div className={`text-[9.5px] flex items-center gap-1 ${ui.accentText}`}>
                <Target className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">
                  현재 성도 정렬 기준: {status.syncedTargetName || '사용자 지정 좌표'}
                </span>
              </div>
            )}
            {selectedSummary ? (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className={`text-[11.5px] font-bold truncate ${ui.textPrimary}`}>
                    {selectedSummary.label}
                  </div>
                  <div className={`text-[9.5px] font-mono tabular-nums truncate ${ui.textMuted}`}>
                    {formatRA(selectedSummary.raDeg)} · {formatDec(selectedSummary.decDeg)}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
                    title="현재 망원경이 이 천체를 바라보고 있다고 간주하여 성도와 정렬 동기화합니다."
                    onClick={() =>
                      void dwarf.syncToTarget({
                        name: selectedSummary.label,
                        raHours: selectedSummary.raHours,
                        decDeg: selectedSummary.decDeg,
                        lat: observer.lat,
                        lon: observer.lon,
                      })
                    }
                    className={`px-2 py-1 border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                      status.isSynced ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    <Target className="w-3 h-3" />
                    <span>정렬(Sync)</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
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
                    className={`px-2.5 py-1 border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonActive}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <Crosshair className="w-3 h-3" />
                    <span>GoTo</span>
                  </button>
                  {(status.gotoState === 1 || status.gotoState === 4) && (
                    <button
                      type="button"
                      onClick={() => void dwarf.stopGoto()}
                      className={`px-2 py-1 border text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      중단
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className={`text-[10px] ${ui.textMuted}`}>
                성도에서 천체를 클릭하거나 우클릭 메뉴로 바로 정렬(Sync) 또는 GoTo 하세요.
              </div>
            )}
          </div>

          {/* Compact 5-Mode Selector + Quick Capture & Stacking Controls (Tele / Wide Dual-Lens) */}
          <div className={`p-2 border space-y-1.5 ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
            {/* 5 Shooting Modes Row */}
            <div
              className={`grid grid-cols-5 border overflow-hidden ${ui.border}`}
              style={{ borderRadius: '4px' }}
              role="tablist"
              aria-label="촬영 모드"
            >
              {FLOATING_MODES.map((m, idx) => {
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
                    className={`py-1.5 flex items-center justify-center cursor-pointer disabled:opacity-50 ${
                      idx > 0 ? `border-l ${ui.border}` : ''
                    } ${active ? ui.buttonActive : ui.buttonIdle}`}
                  >
                    <m.Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                );
              })}
            </div>

            {prefs.shootingMode === 'general' && (
              <div className="grid grid-cols-4 gap-1">
                {FLOATING_GENERAL_SUBS.map((sub) => {
                  const active = prefs.generalSubMode === sub.key;
                  return (
                    <button
                      key={sub.key}
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() =>
                        void dwarf.selectShootingMode('general', { generalSubMode: sub.key })
                      }
                      className={`py-0.5 border text-[9.5px] font-semibold cursor-pointer whitespace-nowrap ${
                        active ? ui.buttonActive : ui.buttonIdle
                      }`}
                      style={{ borderRadius: '3px' }}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <span className={`text-[10px] font-semibold flex items-center gap-1 ${ui.textSecondary}`}>
                  <Camera className="w-3 h-3" />
                  <span>파라미터</span>
                </span>
                <div
                  className={`inline-flex border overflow-hidden ${ui.border}`}
                  style={{ borderRadius: '3px' }}
                  role="tablist"
                  aria-label="파라미터 편집 렌즈 선택"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={paramLensTab === 'tele'}
                    onClick={() => setParamLensTab('tele')}
                    className={`px-1.5 py-[1px] text-[9.5px] font-semibold cursor-pointer ${
                      paramLensTab === 'tele' ? ui.buttonActive : ui.buttonIdle
                    }`}
                  >
                    망원
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={paramLensTab === 'wide'}
                    onClick={() => setParamLensTab('wide')}
                    className={`px-1.5 py-[1px] text-[9.5px] font-semibold border-l cursor-pointer ${ui.border} ${
                      paramLensTab === 'wide' ? ui.buttonActive : ui.buttonIdle
                    }`}
                  >
                    광각
                  </button>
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
                  title="자동 노출(AE) / 수동 셔터 선택 (적용 버튼으로 모니터 반영)"
                  className={`px-1.5 py-[1px] border font-mono text-[9px] font-semibold flex items-center gap-0.5 cursor-pointer ${
                    (paramLensTab === 'wide' ? prefs.wideExpMode : prefs.teleExpMode) === 'auto'
                      ? ui.buttonActive
                      : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '3px' }}
                >
                  <Aperture className="w-2.5 h-2.5" />
                  <span>
                    {(paramLensTab === 'wide' ? prefs.wideExpMode : prefs.teleExpMode) === 'auto'
                      ? 'AE'
                      : '수동'}
                  </span>
                </button>
              </div>
              <span className={`text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
                {paramLensTab === 'tele'
                  ? `${prefs.teleExpMode === 'auto' ? 'AE' : `${prefs.exposure}s`} · G${prefs.gain}`
                  : `${prefs.wideExpMode === 'auto' ? 'AE' : `${prefs.wideExposure}s`} · G${prefs.wideGain}`}
              </span>
            </div>

            {paramLensTab === 'tele' ? (
              <div className="grid grid-cols-3 gap-1">
                <select
                  value={prefs.exposure}
                  disabled={prefs.teleExpMode === 'auto'}
                  onChange={(e) => setPrefs((p) => ({ ...p, exposure: e.target.value }))}
                  aria-label="망원 노출 시간"
                  className={`px-1.5 py-1 border font-mono text-[10.5px] disabled:opacity-55 ${ui.input}`}
                  style={{ borderRadius: '4px' }}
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
                  className={`px-1.5 py-1 border font-mono text-[10.5px] ${ui.input}`}
                  style={{ borderRadius: '4px' }}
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
                  className={`px-1.5 py-1 border text-[10px] ${ui.input}`}
                  style={{ borderRadius: '4px' }}
                >
                  {status.filters.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.key.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1">
                <select
                  value={prefs.wideExposure}
                  disabled={prefs.wideExpMode === 'auto'}
                  onChange={(e) => setPrefs((p) => ({ ...p, wideExposure: e.target.value }))}
                  aria-label="광각 노출 시간"
                  className={`px-1.5 py-1 border font-mono text-[10.5px] disabled:opacity-55 ${ui.input}`}
                  style={{ borderRadius: '4px' }}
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
                  className={`px-1.5 py-1 border font-mono text-[10.5px] ${ui.input}`}
                  style={{ borderRadius: '4px' }}
                >
                  {wideGains.map((g) => (
                    <option key={g.index} value={g.value}>
                      G{g.name}
                    </option>
                  ))}
                </select>
                <div
                  className={`px-1.5 py-1 border text-[9.5px] flex items-center justify-center opacity-70 truncate ${ui.input}`}
                  style={{ borderRadius: '4px' }}
                >
                  필터 없음
                </div>
              </div>
            )}

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!isConnected || Boolean(busyAction)}
                onClick={() =>
                  paramLensTab === 'wide'
                    ? void dwarf.applyWideCaptureParams()
                    : void dwarf.applyCaptureParams()
                }
                className={`px-2 py-1.5 border text-[10px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                  isActiveParamDirty ? ui.buttonActive : ui.buttonIdle
                }`}
                style={{ borderRadius: '4px' }}
              >
                {paramLensTab === 'tele' ? '망원 적용' : '광각 적용'}
              </button>
              <button
                type="button"
                disabled={!isConnected || Boolean(busyAction)}
                onClick={() => void dwarf.applyBothCaptureParams()}
                title="망원·광각 파라미터 동시 적용"
                className={`px-1.5 py-1.5 border text-[10px] font-medium cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                동시
              </button>

              {prefs.shootingMode === 'general' ? (
                prefs.generalSubMode === 'photo' ? (
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
                    onClick={() => void dwarf.triggerGeneralShoot('photo', monitorChannel)}
                    className={`flex-1 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonActive}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <Camera className="w-3 h-3" />
                    <span>사진 촬영</span>
                  </button>
                ) : prefs.generalSubMode === 'burst' ? (
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
                    onClick={() =>
                      void dwarf.triggerGeneralShoot(
                        status.isBursting ? 'burst_stop' : 'burst_start',
                        monitorChannel
                      )
                    }
                    className={`flex-1 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonActive}`}
                    style={{ borderRadius: '4px' }}
                  >
                    {status.isBursting ? <Square className="w-3 h-3" /> : <Layers className="w-3 h-3" />}
                    <span>{status.isBursting ? '연사 중지' : '연사 시작'}</span>
                  </button>
                ) : prefs.generalSubMode === 'video' ? (
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
                    onClick={() =>
                      void dwarf.triggerGeneralShoot(
                        status.isRecording ? 'record_stop' : 'record_start',
                        monitorChannel
                      )
                    }
                    className={`flex-1 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonActive}`}
                    style={{ borderRadius: '4px' }}
                  >
                    {status.isRecording ? <Square className="w-3 h-3" /> : <Video className="w-3 h-3" />}
                    <span>{status.isRecording ? '녹화 중지' : '동영상 녹화'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
                    onClick={() =>
                      void dwarf.triggerGeneralShoot(
                        status.isTimelapsing ? 'timelapse_stop' : 'timelapse_start',
                        monitorChannel
                      )
                    }
                    className={`flex-1 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonActive}`}
                    style={{ borderRadius: '4px' }}
                  >
                    {status.isTimelapsing ? <Square className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                    <span>{status.isTimelapsing ? '타임랩스 중지' : '타임랩스 시작'}</span>
                  </button>
                )
              ) : status.captureState === 1 ? (
                <button
                  type="button"
                  disabled={!isConnected}
                  onClick={() => void dwarf.stopCapture()}
                  className={`flex-1 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${ui.buttonActive}`}
                  style={{ borderRadius: '4px' }}
                >
                  <Square className="w-3 h-3" />
                  <span>촬영 중지</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!isConnected || Boolean(busyAction)}
                  onClick={() => void dwarf.startCapture()}
                  className={`flex-1 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonActive}`}
                  style={{ borderRadius: '4px' }}
                >
                  <Play className="w-3 h-3" />
                  <span>
                    {prefs.shootingMode === 'star_trails' ? '별 궤적 시작' : '스태킹 시작'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Toggleable Compact Live Camera & Stacking Monitor (Main + PIP Tele/Wide + Key Parameter Bar) */}
          {showMonitor && (
            <div className={`p-2 border ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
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
            </div>
          )}

          {/* Toggleable Live Manual Focus Pad (usable concurrently with Live Monitor & Live Stacking) */}
          {showFocusPad && (
            <div className={`p-2 border ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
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
            </div>
          )}

          {/* Toggleable Quick Analog Joystick Pad + Utility Bar */}
          {showMotorPad && (
            <div className={`p-2 border space-y-2 ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[10px] font-semibold ${ui.textSecondary}`}>
                  수동 모터 제어
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!isConnected}
                    onClick={() => void dwarf.motorAction('position')}
                    className={`px-1.5 py-0.5 border text-[9.5px] cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                    style={{ borderRadius: '3px' }}
                  >
                    각도
                  </button>
                  <button
                    type="button"
                    disabled={!isConnected}
                    onClick={() => void dwarf.motorAction('reset')}
                    className={`px-1.5 py-0.5 border text-[9.5px] cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                    style={{ borderRadius: '3px' }}
                  >
                    원점
                  </button>
                  {status.modelKey === 'dwarf3' && (
                    <>
                      <button
                        type="button"
                        disabled={!isConnected}
                        onClick={() => void dwarf.motorAction('zenith')}
                        className={`px-1.5 py-0.5 border text-[9.5px] cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                        style={{ borderRadius: '3px' }}
                      >
                        천정
                      </button>
                      <button
                        type="button"
                        disabled={!isConnected}
                        onClick={() => void dwarf.motorAction('close')}
                        className={`px-1.5 py-0.5 border text-[9.5px] cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                        style={{ borderRadius: '3px' }}
                      >
                        파킹
                      </button>
                    </>
                  )}
                </div>
              </div>
              <DwarfJoystickPad
                compact
                theme={theme}
                disabled={!isConnected}
                onStartStream={dwarf.startJoystick}
                onStopStream={dwarf.stopJoystick}
                onEmergencyStop={() => dwarf.motorAction('stop').then(() => undefined)}
              />
            </div>
          )}

          {/* Footer Action Row */}
          <div className="space-y-1.5 pt-0.5">
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => setShowMonitor((v) => !v)}
                className={`px-1.5 py-1 border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                  showMonitor ? ui.buttonActive : ui.buttonIdle
                }`}
                style={{ borderRadius: '4px' }}
              >
                <Eye className="w-3 h-3 shrink-0" />
                <span>모니터</span>
              </button>
              <button
                type="button"
                onClick={() => setShowFocusPad((v) => !v)}
                className={`px-1.5 py-1 border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                  showFocusPad ? ui.buttonActive : ui.buttonIdle
                }`}
                style={{ borderRadius: '4px' }}
              >
                <Focus className="w-3 h-3 shrink-0" />
                <span>수동초점</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMotorPad((v) => !v)}
                className={`px-1.5 py-1 border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                  showMotorPad ? ui.buttonActive : ui.buttonIdle
                }`}
                style={{ borderRadius: '4px' }}
              >
                <Sliders className="w-3 h-3 shrink-0" />
                <span>조이스틱</span>
              </button>
              <button
                type="button"
                onClick={() => void dwarf.openFolderPicker()}
                title={
                  dwarf.photoSaveDir
                    ? `사진 저장 위치: ${dwarf.photoSaveDir} (클릭하여 변경)`
                    : '사진 저장 위치 지정'
                }
                className={`px-1.5 py-1 border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                <FolderOpen className="w-3 h-3 shrink-0" />
                <span>저장폴더</span>
              </button>
            </div>

            {(isConnected || status.connectionState === 'error' || status.connectionState === 'occupied') && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    disabled={
                      busyAction === 'reconnect' ||
                      busyAction === 'disconnect' ||
                      busyAction === 'reboot' ||
                      busyAction === 'shutdown'
                    }
                    onClick={() => void dwarf.reconnect()}
                    title="제어가 응답하지 않거나 오류가 났을 때 연결을 완전히 끊고 새롭게 재연결"
                    className={`px-2 py-1 border text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <RotateCcw className={`w-3 h-3 ${busyAction === 'reconnect' ? 'animate-spin' : ''}`} />
                    <span>{busyAction === 'reconnect' ? '재연결 중' : '완전 재연결'}</span>
                  </button>
                  {isConnected && (
                    <>
                      <button
                        type="button"
                        disabled={
                          busyAction === 'disconnect' ||
                          busyAction === 'reconnect' ||
                          busyAction === 'reboot' ||
                          busyAction === 'shutdown'
                        }
                        onClick={() =>
                          setConfirmPowerAction((prev) => (prev === 'reboot' ? null : 'reboot'))
                        }
                        title="망원경 장치 전원을 재부팅합니다 (2단계 확인)"
                        className={`px-2 py-1 border text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                          confirmPowerAction === 'reboot' ? ui.buttonActive : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '4px' }}
                      >
                        <RefreshCw className={`w-3 h-3 ${busyAction === 'reboot' ? 'animate-spin' : ''}`} />
                        <span>{busyAction === 'reboot' ? '재부팅 중' : '재부팅'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={
                          busyAction === 'disconnect' ||
                          busyAction === 'reconnect' ||
                          busyAction === 'reboot' ||
                          busyAction === 'shutdown'
                        }
                        onClick={() =>
                          setConfirmPowerAction((prev) => (prev === 'shutdown' ? null : 'shutdown'))
                        }
                        title="망원경 장치 전원을 끕니다 (2단계 확인)"
                        className={`px-2 py-1 border text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${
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
                        <Power className="w-3 h-3" />
                        <span>{busyAction === 'shutdown' ? '종료 중' : '전원 끄기'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={
                          busyAction === 'disconnect' ||
                          busyAction === 'reconnect' ||
                          busyAction === 'reboot' ||
                          busyAction === 'shutdown'
                        }
                        onClick={() => void dwarf.disconnect()}
                        className={`px-2 py-1 border text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <WifiOff className="w-3 h-3" />
                        <span>연결 해제</span>
                      </button>
                    </>
                  )}
                </div>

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
                    style={{ borderRadius: '4px' }}
                  >
                    <span className="leading-snug">
                      {confirmPowerAction === 'reboot'
                        ? '망원경 전원을 재부팅할까요? 현재 연결이 끊어집니다.'
                        : '망원경 전원을 완전히 끌까요? 다시 켜려면 본체 버튼을 눌러야 합니다.'}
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
                        style={{ borderRadius: '4px' }}
                      >
                        {confirmPowerAction === 'reboot' ? '재부팅 실행' : '전원 끄기 실행'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmPowerAction(null)}
                        className={`px-2 py-1 border text-[10px] font-medium cursor-pointer whitespace-nowrap ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        취소
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
