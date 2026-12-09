import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Battery,
  BookmarkPlus,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Download,
  Eye,
  Focus,
  FolderOpen,
  GripHorizontal,
  Loader2,
  Lock,
  Maximize2,
  Play,
  RefreshCw,
  RotateCcw,
  Sliders,
  Square,
  Telescope,
  Thermometer,
  Trash2,
  Unlock,
  WifiOff,
  X,
} from 'lucide-react';
import { ObserverConfig, SelectedItem, ThemeMode } from '../types/astronomy';
import { equatorialToHorizontal, formatDec, formatRA, getLSTDeg } from '../utils/astronomy';
import { formatObjectDisplayName } from '../utils/catalogNames';
import { resolveSelectedCenterCoords } from '../utils/solarSystem';
import { getUiTheme } from '../utils/themeClasses';
import type { DwarfControllerHandle } from '../hooks/useDwarfController';
import { DwarfJoystickPad } from './DwarfJoystickPad';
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
  const [showMotorPad, setShowMotorPad] = useState(false);
  const [showFocusPad, setShowFocusPad] = useState(false);
  const [showMonitor, setShowMonitor] = useState(false);
  const [monitorChannel, setMonitorChannel] = useState<'tele' | 'wide'>('tele');
  const [monitorNonce, setMonitorNonce] = useState(1);
  const [monitorError, setMonitorError] = useState(false);
  const [simTick, setSimTick] = useState(1);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!open || !showMonitor || status.connectionState !== 'connected' || !status.isSimulated) {
      return;
    }
    const timer = window.setInterval(() => {
      setSimTick((t) => t + 1);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [open, showMonitor, status.connectionState, status.isSimulated]);

  useEffect(() => {
    if (!open || !showMonitor || !status.isSimulated || status.connectionState !== 'connected') {
      return;
    }
    setSimTick((t) => t + 1);
  }, [open, showMonitor, status.isSimulated, status.connectionState, status.focusPosition]);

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

  const longExposures = status.exposures.filter((e) => e.seconds >= 0.5 || e.name === '1/30');
  const gainOptions = status.gains.filter((g) => g.value === 0 || g.value >= 20);

  const rotationShortText =
    status.rotationDeg !== null
      ? `${status.rotationDeg.toFixed(0)}°`
      : status.rotationLocked || status.rotationErrorCode === -14511
      ? '잠김'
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
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              onClick={() => void dwarf.prepare(observer.lat, observer.lon)}
              className={`px-2 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                status.preparedAt ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {busyAction === 'prepare' ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3 h-3" />
              )}
              <span>1. 위치·천문 준비</span>
            </button>

            {status.calibrationState === 1 || status.calibrationState === 4 ? (
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => void dwarf.stopCalibration()}
                className={`px-2 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${ui.buttonActive}`}
                style={{ borderRadius: '4px' }}
              >
                <Square className="w-3 h-3" />
                <span>정렬 중단</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!isConnected || Boolean(busyAction)}
                onClick={() => void dwarf.startCalibration()}
                className={`px-2 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                <RefreshCw className="w-3 h-3" />
                <span>2. 별 정렬</span>
              </button>
            )}

            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              onClick={() =>
                status.autofocusState === 1
                  ? void dwarf.stopAutofocus()
                  : void dwarf.runAutofocus(false)
              }
              className={`px-2 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                status.autofocusState === 1 ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              <Focus className="w-3 h-3" />
              <span>{status.autofocusState === 1 ? 'AF 중단' : '3. 정밀 AF'}</span>
            </button>

            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              onClick={() => void dwarf.runAutofocus(true)}
              className={`px-2 py-1.5 border text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              <Focus className="w-3 h-3" />
              <span>빠른 AF (무한대)</span>
            </button>
          </div>

          {/* Selected Target GoTo */}
          <div className={`p-2 border space-y-1.5 ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[10px] font-semibold ${ui.textSecondary}`}>
                선택 천체 GoTo
              </span>
              {selectedSummary && (
                <span className={`text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
                  고도 {selectedSummary.altDeg.toFixed(0)}° · 방위 {selectedSummary.azDeg.toFixed(0)}°
                </span>
              )}
            </div>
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
                성도에서 천체를 클릭하거나 우클릭 메뉴로 바로 GoTo 하세요.
              </div>
            )}
          </div>

          {/* Quick Capture & Stacking Controls */}
          <div className={`p-2 border space-y-1.5 ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
            <div className="flex items-center justify-between gap-1.5">
              <span className={`text-[10px] font-semibold flex items-center gap-1 ${ui.textSecondary}`}>
                <Camera className="w-3 h-3" />
                <span>노출·스태킹</span>
              </span>
              <span className={`text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
                {prefs.exposure}s · G{prefs.gain} · {prefs.stackCount}매
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              <select
                value={prefs.exposure}
                onChange={(e) => setPrefs((p) => ({ ...p, exposure: e.target.value }))}
                aria-label="노출 시간"
                className={`px-1.5 py-1 border font-mono text-[10.5px] ${ui.input}`}
                style={{ borderRadius: '4px' }}
              >
                {longExposures.map((exp) => (
                  <option key={exp.index} value={exp.name}>
                    {exp.name}s
                  </option>
                ))}
              </select>
              <select
                value={prefs.gain}
                onChange={(e) => setPrefs((p) => ({ ...p, gain: Number(e.target.value) }))}
                aria-label="게인"
                className={`px-1.5 py-1 border font-mono text-[10.5px] ${ui.input}`}
                style={{ borderRadius: '4px' }}
              >
                {gainOptions.map((g) => (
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
                aria-label="필터"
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

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!isConnected || Boolean(busyAction)}
                onClick={() => void dwarf.applyCaptureParams()}
                className={`px-2 py-1.5 border text-[10.5px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                설정 적용
              </button>
              {status.captureState === 1 ? (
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
                  <span>스태킹 시작</span>
                </button>
              )}
            </div>
          </div>

          {/* Toggleable Compact Live Camera & Stacking Monitor (placed above Focus & Joystick so user watches live feed while adjusting) */}
          {showMonitor && (
            <div className={`p-2 border space-y-1.5 ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
              <div className="flex items-center justify-between gap-1.5">
                <span className={`text-[10px] font-semibold flex items-center gap-1 ${ui.textSecondary}`}>
                  <Eye className="w-3 h-3" />
                  <span>라이브 모니터</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMonitorChannel('tele');
                      setMonitorError(false);
                      setMonitorNonce((n) => n + 1);
                    }}
                    className={`px-1.5 py-0.5 border text-[9.5px] cursor-pointer ${
                      monitorChannel === 'tele' ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '3px' }}
                  >
                    망원
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMonitorChannel('wide');
                      setMonitorError(false);
                      setMonitorNonce((n) => n + 1);
                    }}
                    className={`px-1.5 py-0.5 border text-[9.5px] cursor-pointer ${
                      monitorChannel === 'wide' ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '3px' }}
                  >
                    광각
                  </button>
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
                    onClick={() => {
                      setMonitorError(false);
                      void dwarf.openCameraStream(monitorChannel).finally(() => {
                        setMonitorNonce((n) => n + 1);
                        setSimTick((t) => t + 1);
                      });
                    }}
                    title="카메라 스트림 새로고침"
                    className={`p-1 border cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                    style={{ borderRadius: '3px' }}
                  >
                    <RefreshCw className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!isConnected || Boolean(busyAction)}
                    onClick={() => void dwarf.saveLiveSnapshot(monitorChannel)}
                    title="현재 라이브 프레임 저장"
                    className={`px-1.5 py-0.5 border text-[9.5px] font-semibold flex items-center gap-0.5 cursor-pointer disabled:opacity-45 ${ui.buttonSave}`}
                    style={{ borderRadius: '3px' }}
                  >
                    <Download className="w-2.5 h-2.5" />
                    <span>저장</span>
                  </button>
                </div>
              </div>
              <div
                className={`relative w-full aspect-video bg-[#040711] border overflow-hidden flex items-center justify-center ${ui.border}`}
                style={{ borderRadius: '4px' }}
              >
                {!isConnected ? (
                  <span className={`text-[10px] px-2 text-center ${ui.textMuted}`}>
                    망원경 연결 후 실시간 영상이 표시됩니다.
                  </span>
                ) : (
                  <>
                    <img
                      key={`${monitorChannel}-${status.isSimulated ? 'sim' : monitorNonce}`}
                      src={
                        status.isSimulated
                          ? `/api/dwarf/stream-snapshot/${monitorChannel}?t=${simTick}`
                          : `/api/dwarf/stream/${monitorChannel}?n=${monitorNonce}`
                      }
                      alt="DWARF 라이브 모니터"
                      onLoad={() => setMonitorError(false)}
                      onError={() => setMonitorError(true)}
                      className="w-full h-full object-contain"
                    />
                    {monitorError && !status.isSimulated && (
                      <div className="absolute inset-0 bg-black/75 flex items-center justify-center text-[10px] text-slate-200 px-2 text-center">
                        스트림(:8092) 연결 대기 중 · 위 새로고침 아이콘을 눌러보세요.
                      </div>
                    )}
                    {status.focusPosition !== null && (
                      <div
                        className="pointer-events-none absolute top-1 right-1 px-1.5 py-0.5 bg-black/70 font-mono text-[9.5px] tabular-nums text-sky-300"
                        style={{ borderRadius: '3px' }}
                      >
                        초점 {status.focusPosition}
                      </div>
                    )}
                    <div
                      className="pointer-events-none absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/70 font-mono text-[9.5px] tabular-nums text-emerald-300"
                      style={{ borderRadius: '3px' }}
                    >
                      {status.gotoState === 1
                        ? `GoTo 이동 (${Math.round((status.gotoProgress ?? 0) * 100)}%)`
                        : status.captureState === 1
                        ? `스태킹 ${status.stackedCount}/${status.totalFrameCount || prefs.stackCount}`
                        : status.activeTargetName || (monitorChannel === 'tele' ? '망원 라이브' : '광각 라이브')}
                    </div>
                  </>
                )}
              </div>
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
                autofocusState={status.autofocusState}
                isLiveStacking={status.captureState === 1}
                onStepFocus={dwarf.manualFocusStep}
                onStartContinuousFocus={dwarf.startManualFocus}
                onStopContinuousFocus={dwarf.stopManualFocus}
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
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  disabled={busyAction === 'reconnect' || busyAction === 'disconnect'}
                  onClick={() => void dwarf.reconnect()}
                  title="제어가 응답하지 않거나 오류가 났을 때 연결을 완전히 끊고 새롭게 재연결"
                  className={`px-2 py-1 border text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                  style={{ borderRadius: '4px' }}
                >
                  <RotateCcw className={`w-3 h-3 ${busyAction === 'reconnect' ? 'animate-spin' : ''}`} />
                  <span>{busyAction === 'reconnect' ? '재연결 중' : '완전 재연결'}</span>
                </button>
                {isConnected && (
                  <button
                    type="button"
                    disabled={busyAction === 'disconnect' || busyAction === 'reconnect'}
                    onClick={() => void dwarf.disconnect()}
                    className={`px-2 py-1 border text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <WifiOff className="w-3 h-3" />
                    <span>연결 해제</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
