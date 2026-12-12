import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Pause,
  Play,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ChartViewState, ObserverConfig, ThemeMode } from '../types/astronomy';
import type { EquipmentSnapshot } from '../hooks/useEquipmentController';
import {
  activityLog,
  ActivityLogEntry,
  buildLogExportBundle,
  downloadTextFile,
  formatEntriesAsCsv,
  formatEntriesAsPlainLog,
  formatLogTimestampLocal,
  LogCategory,
  LogLevel,
  LogSource,
  makeLogFileStamp,
} from '../utils/activityLogger';
import { getUiTheme } from '../utils/themeClasses';

export interface SystemLogModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  view: ChartViewState;
  observer: ObserverConfig;
  equipmentSnapshot: EquipmentSnapshot;
  dwarfConnectionState: string;
}

type CategoryGroup = 'all' | 'equipment_all' | 'chart' | 'layer' | 'time' | 'selection' | 'system_all';

const CATEGORY_GROUPS: { id: CategoryGroup; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'equipment_all', label: '장비 제어' },
  { id: 'chart', label: '성도 움직임' },
  { id: 'layer', label: '표시·레이어' },
  { id: 'time', label: '시간·관측지' },
  { id: 'selection', label: '천체 선택' },
  { id: 'system_all', label: '시스템·네트워크' },
];

const CATEGORY_LABEL: Record<LogCategory, string> = {
  equipment: '장비',
  ascom: 'ASCOM',
  alpaca: 'Alpaca',
  indi: 'INDI',
  dwarf: 'DWARF',
  chart: '성도',
  layer: '표시',
  time: '시간',
  selection: '선택',
  network: 'API',
  system: '시스템',
};

function matchesGroup(cat: LogCategory, group: CategoryGroup): boolean {
  if (group === 'all') return true;
  if (group === 'equipment_all') {
    return cat === 'equipment' || cat === 'ascom' || cat === 'alpaca' || cat === 'indi' || cat === 'dwarf';
  }
  if (group === 'system_all') {
    return cat === 'system' || cat === 'network';
  }
  return cat === group;
}

export const SystemLogModal: React.FC<SystemLogModalProps> = ({
  open,
  onClose,
  theme,
  view,
  observer,
  equipmentSnapshot,
  dwarfConnectionState,
}) => {
  const ui = getUiTheme(theme);
  const [logVer, setLogVer] = useState(() => activityLog.getVersion());
  const [group, setGroup] = useState<CategoryGroup>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | LogSource>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | LogLevel>('all');
  const [search, setSearch] = useState('');
  const [liveRefresh, setLiveRefresh] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [exportFilteredOnly, setExportFilteredOnly] = useState(false);
  const [expandedUids, setExpandedUids] = useState<Record<string, boolean>>({});
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    if (!open) return;
    setLogVer(activityLog.getVersion());
    return activityLog.subscribe(() => setLogVer(activityLog.getVersion()));
  }, [open]);

  const handleSyncServer = useCallback(async (forceFull = false) => {
    setSyncing(true);
    await activityLog.syncServerLogs(forceFull);
    setSyncing(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    void handleSyncServer(true);
  }, [open, handleSyncServer]);

  useEffect(() => {
    if (!open || !liveRefresh) return;
    const iv = window.setInterval(() => {
      void activityLog.syncServerLogs(false);
    }, 2000);
    return () => window.clearInterval(iv);
  }, [open, liveRefresh]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const allEntries = useMemo(() => {
    void logVer;
    return activityLog.getAllEntries();
  }, [logVer]);

  const serverMeta = useMemo(() => {
    void logVer;
    return activityLog.getServerMeta();
  }, [logVer]);

  const syncStatus = useMemo(() => {
    void logVer;
    return activityLog.getSyncStatus();
  }, [logVer]);

  const counts = useMemo(() => {
    void logVer;
    return activityLog.getCounts();
  }, [logVer]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEntries.filter((e) => {
      if (!matchesGroup(e.category, group)) return false;
      if (sourceFilter !== 'all' && e.source !== sourceFilter) return false;
      if (levelFilter !== 'all' && e.level !== levelFilter) return false;
      if (q) {
        const hay = `${e.event} ${e.message} ${e.category} ${e.data ? JSON.stringify(e.data) : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allEntries, group, sourceFilter, levelFilter, search]);

  useEffect(() => {
    if (!open || !autoScroll || !listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, autoScroll, filteredEntries.length]);

  const buildCurrentStateSnapshot = useCallback(() => {
    const connectedEquipment = Object.entries(equipmentSnapshot.roles)
      .filter(([, r]) => r.connected)
      .map(([role, r]) => ({
        role,
        device: r.device ?? null,
        error: r.error ?? null,
        exposure: r.exposure ?? null,
      }));
    return {
      chartView: {
        raHours: Number(view.ra.toFixed(5)),
        decDeg: Number(view.dec.toFixed(4)),
        fovDeg: Number(view.fsz.toFixed(3)),
        projection: view.projection,
        coordSystem: view.coordSystem,
        flipH: view.flipH,
        flipV: view.flipV,
      },
      observer: {
        name: observer.name,
        lat: observer.lat,
        lon: observer.lon,
        timestampIso: new Date(observer.timestampMs).toISOString(),
        useLiveTime: observer.useLiveTime,
        isPlaying: observer.isPlaying,
        timeRateSecPerSec: observer.timeRateSecPerSec,
      },
      equipment: {
        platform: equipmentSnapshot.platform,
        saveDir: equipmentSnapshot.saveDir,
        connected: connectedEquipment,
        dwarfConnectionState,
      },
    };
  }, [view, observer, equipmentSnapshot, dwarfConnectionState]);

  const getTargetEntries = useCallback(() => {
    return exportFilteredOnly ? filteredEntries : allEntries;
  }, [exportFilteredOnly, filteredEntries, allEntries]);

  const handleExportJson = useCallback(async () => {
    await activityLog.syncServerLogs(false);
    const target = getTargetEntries();
    const bundle = buildLogExportBundle(target, buildCurrentStateSnapshot());
    const filename = `noxchart-log-${makeLogFileStamp()}.json`;
    downloadTextFile(filename, JSON.stringify(bundle, null, 2), 'application/json;charset=utf-8');
    showNotice(`${filename} 저장됨 (${target.length}건)`);
  }, [getTargetEntries, buildCurrentStateSnapshot, showNotice]);

  const handleExportTxt = useCallback(async () => {
    await activityLog.syncServerLogs(false);
    const target = getTargetEntries();
    const text = formatEntriesAsPlainLog(target, buildCurrentStateSnapshot());
    const filename = `noxchart-log-${makeLogFileStamp()}.log`;
    downloadTextFile(filename, text, 'text/plain;charset=utf-8');
    showNotice(`${filename} 저장됨 (${target.length}건)`);
  }, [getTargetEntries, buildCurrentStateSnapshot, showNotice]);

  const handleExportCsv = useCallback(async () => {
    await activityLog.syncServerLogs(false);
    const target = getTargetEntries();
    const csv = formatEntriesAsCsv(target);
    const filename = `noxchart-log-${makeLogFileStamp()}.csv`;
    downloadTextFile(filename, csv, 'text/csv;charset=utf-8');
    showNotice(`${filename} 저장됨 (${target.length}건)`);
  }, [getTargetEntries, showNotice]);

  const handleCopy = useCallback(async () => {
    await activityLog.syncServerLogs(false);
    const target = getTargetEntries();
    const text = formatEntriesAsPlainLog(target, buildCurrentStateSnapshot());
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showNotice(`로그 ${target.length}건을 클립보드에 복사했습니다.`);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showNotice('클립보드 복사에 실패했습니다. 파일 저장을 이용해 주세요.');
    }
  }, [getTargetEntries, buildCurrentStateSnapshot, showNotice]);

  const handleClear = useCallback(async () => {
    setExpandedUids({});
    await activityLog.clearAll(true);
    showNotice('클라이언트 및 서버 로그를 초기화했습니다.');
  }, [showNotice]);

  if (!open) return null;

  const isLight = theme === 'white';
  const isRed = theme === 'red';

  const levelBadgeClass = (level: LogLevel) => {
    if (isRed) {
      if (level === 'error') return 'bg-[#450A0A] text-[#FCA5A5] border-[#DC2626]';
      if (level === 'warn') return 'bg-[#360808] text-[#F87171] border-[#991B1B]';
      if (level === 'debug') return 'bg-[#1C0404] text-[#991B1B] border-[#450A0A]';
      return 'bg-[#260606] text-[#EF4444] border-[#7F1D1D]';
    }
    if (isLight) {
      if (level === 'error') return 'bg-rose-100 text-rose-700 border-rose-300';
      if (level === 'warn') return 'bg-amber-100 text-amber-800 border-amber-300';
      if (level === 'debug') return 'bg-slate-100 text-slate-500 border-slate-300';
      return 'bg-sky-50 text-sky-700 border-sky-200';
    }
    if (level === 'error') return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
    if (level === 'warn') return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    if (level === 'debug') return 'bg-slate-700/40 text-slate-400 border-slate-600/40';
    return 'bg-sky-500/15 text-sky-300 border-sky-500/35';
  };

  const sourceBadgeClass = (source: LogSource) => {
    if (isRed) {
      return source === 'server'
        ? 'bg-[#3B0707] text-[#FCA5A5] border-[#991B1B]'
        : 'bg-[#200505] text-[#EF4444] border-[#5C1212]';
    }
    if (isLight) {
      return source === 'server'
        ? 'bg-indigo-100 text-indigo-700 border-indigo-300'
        : 'bg-emerald-100 text-emerald-700 border-emerald-300';
    }
    return source === 'server'
      ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
  };

  const rowBgClass = (entry: ActivityLogEntry) => {
    if (entry.level === 'error') {
      return isRed
        ? 'bg-[#2B0606]/70 hover:bg-[#380808]'
        : isLight
        ? 'bg-rose-50/70 hover:bg-rose-100/70'
        : 'bg-rose-950/25 hover:bg-rose-950/40';
    }
    if (entry.level === 'warn') {
      return isRed
        ? 'bg-[#220505]/50 hover:bg-[#2F0808]'
        : isLight
        ? 'bg-amber-50/60 hover:bg-amber-100/60'
        : 'bg-amber-950/20 hover:bg-amber-950/35';
    }
    return isRed
      ? 'hover:bg-[#280707]'
      : isLight
      ? 'hover:bg-slate-100/80'
      : 'hover:bg-white/[0.04]';
  };

  return (
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-2 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="내부 동작 로그 및 진단"
        className={`w-full max-w-5xl h-[86vh] max-h-[820px] flex flex-col rounded-lg border shadow-2xl overflow-hidden ${ui.shell} ${ui.border}`}
      >
        {/* Header */}
        <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${ui.header} ${ui.border}`}>
          <div className="flex items-center gap-2 min-w-0">
            <Activity className={`w-4 h-4 shrink-0 ${ui.accentText}`} />
            <div className="min-w-0">
              <div className={`text-xs sm:text-sm font-semibold truncate ${ui.textPrimary}`}>
                내부 동작 로그 · 진단 뷰어
              </div>
              <div className={`text-[10px] truncate ${ui.textMuted}`}>
                장비 제어(ASCOM·Alpaca·INDI·DWARF), 성도 이동, 표시·시간 변경 및 오류를 실시간 기록합니다.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setLiveRefresh((v) => !v)}
              className={`px-2 py-1 rounded border text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                liveRefresh ? ui.buttonActive : ui.buttonIdle
              }`}
              title="서버 로그 2초 자동 갱신 켜기/끄기"
            >
              {liveRefresh ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{liveRefresh ? '실시간' : '일시정지'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSyncServer(false)}
              disabled={syncing}
              className={`px-2 py-1 rounded border text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${ui.buttonIdle}`}
              title="서버 로그 즉시 새로고침"
            >
              <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">새로고침</span>
            </button>
            <button
              type="button"
              onClick={() => void handleClear()}
              className={`px-2 py-1 rounded border text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${ui.buttonIdle}`}
              title="기록된 로그 모두 지우기"
            >
              <Trash2 className="w-3 h-3" />
              <span className="hidden sm:inline">비우기</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className={`p-1 rounded border cursor-pointer transition-colors ${ui.buttonIdle}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Environment & Live Telemetry Summary Bar */}
        <div className={`px-3.5 py-1.5 border-b flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[10px] font-mono shrink-0 ${ui.panelMuted} ${ui.border}`}>
          <div className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 ${ui.textSecondary}`}>
            <span>
              OS: <strong>{serverMeta ? `${serverMeta.platform}/${serverMeta.arch}` : equipmentSnapshot.platform || '확인 중'}</strong>
              {serverMeta?.isElectron ? ` (Electron ${serverMeta.electronVersion ?? ''})` : ''}
            </span>
            <span>
              성도: RA {view.ra.toFixed(3)}h / Dec {view.dec >= 0 ? '+' : ''}{view.dec.toFixed(2)}° / FOV {view.fsz.toFixed(2)}° ({view.projection})
            </span>
            <span>
              전체 <strong>{counts.total}</strong>건 · 장비 <strong>{counts.equipment}</strong> · 성도 <strong>{counts.chart}</strong> · 오류{' '}
              <strong className={counts.errors > 0 ? (isLight ? 'text-rose-600' : 'text-rose-400') : ''}>
                {counts.errors}
              </strong>
            </span>
          </div>
          <div className={ui.textMuted}>
            {syncStatus.error ? (
              <span className={isLight ? 'text-rose-600' : 'text-rose-400'}>서버 동기화 오류: {syncStatus.error}</span>
            ) : syncStatus.lastSyncAt ? (
              <span>서버 동기화 {formatLogTimestampLocal(syncStatus.lastSyncAt)}</span>
            ) : (
              <span>서버 로그 불러오는 중…</span>
            )}
          </div>
        </div>

        {/* Filter Controls */}
        <div className={`px-3.5 py-2 border-b space-y-2 shrink-0 ${ui.panel} ${ui.border}`}>
          <div className="flex flex-wrap items-center gap-1">
            {CATEGORY_GROUPS.map((g) => {
              const active = group === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroup(g.id)}
                  className={`px-2 py-1 rounded border text-[10.5px] font-medium cursor-pointer transition-colors ${
                    active ? ui.buttonActive : ui.buttonIdle
                  }`}
                >
                  {g.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className={`w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none ${ui.textMuted}`} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="검색 (예: ascom, powershell, stderr, goto, chart.move, error...)"
                className={`w-full pl-7 pr-7 py-1 rounded border text-[11px] outline-none ${ui.input}`}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="검색어 지우기"
                  className={`absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 cursor-pointer ${ui.textMuted}`}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | LogSource)}
              aria-label="출처 필터"
              className={`px-2 py-1 rounded border text-[10.5px] cursor-pointer ${ui.input}`}
            >
              <option value="all">출처: 전체</option>
              <option value="client">클라이언트(UI/성도)</option>
              <option value="server">서버(장비/ASCOM)</option>
            </select>

            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as 'all' | LogLevel)}
              aria-label="레벨 필터"
              className={`px-2 py-1 rounded border text-[10.5px] cursor-pointer ${ui.input}`}
            >
              <option value="all">레벨: 전체</option>
              <option value="error">ERROR (오류)</option>
              <option value="warn">WARN (경고)</option>
              <option value="info">INFO (정보)</option>
              <option value="debug">DEBUG (상세)</option>
            </select>

            <label className={`flex items-center gap-1.5 text-[10.5px] cursor-pointer select-none ${ui.textSecondary}`}>
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
                className="w-3.5 h-3.5 [accent-color:var(--ui-accent)] cursor-pointer"
              />
              <span>자동 스크롤</span>
            </label>
          </div>
        </div>

        {/* Log Entries List */}
        <div
          ref={listRef}
          className="flex-1 overflow-y-auto font-mono text-[11px] divide-y divide-white/[0.05]"
        >
          {filteredEntries.length === 0 ? (
            <div className={`h-full flex flex-col items-center justify-center gap-1.5 p-6 text-center ${ui.textMuted}`}>
              <Activity className="w-6 h-6 opacity-40" />
              <div className="text-xs font-sans">조건에 맞는 로그 항목이 없습니다.</div>
              <div className="text-[10.5px] font-sans opacity-80">
                장비를 탐색·연결하거나 성도를 이동하면 이곳에 내부 동작이 실시간으로 기록됩니다.
              </div>
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const hasData = Boolean(entry.data && Object.keys(entry.data).length > 0);
              const isExpanded = Boolean(expandedUids[entry.uid]);
              return (
                <div key={entry.uid} className={`px-3 py-1.5 transition-colors ${rowBgClass(entry)}`}>
                  <div
                    onClick={() => {
                      if (!hasData) return;
                      setExpandedUids((prev) => ({ ...prev, [entry.uid]: !prev[entry.uid] }));
                    }}
                    className={`flex items-start gap-1.5 ${hasData ? 'cursor-pointer' : ''}`}
                  >
                    <span className={`w-3.5 mt-0.5 shrink-0 ${ui.textMuted}`}>
                      {hasData ? (
                        isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />
                      ) : null}
                    </span>
                    <span className={`shrink-0 tabular-nums text-[10px] mt-0.5 ${ui.textMuted}`}>
                      {formatLogTimestampLocal(entry.ts)}
                    </span>
                    <span
                      className={`shrink-0 px-1 py-0.2 rounded border text-[9px] font-semibold uppercase ${sourceBadgeClass(
                        entry.source
                      )}`}
                    >
                      {entry.source === 'server' ? 'SRV' : 'CLI'}
                    </span>
                    <span
                      className={`shrink-0 px-1 py-0.2 rounded border text-[9px] font-semibold uppercase ${levelBadgeClass(
                        entry.level
                      )}`}
                    >
                      {entry.level}
                    </span>
                    <span
                      className={`shrink-0 px-1 py-0.2 rounded border text-[9px] ${ui.panelMuted} ${ui.border} ${ui.textSecondary}`}
                    >
                      {CATEGORY_LABEL[entry.category] ?? entry.category}
                    </span>
                    <span className={`shrink-0 text-[10px] ${ui.accentText} opacity-85`}>
                      {entry.event}
                    </span>
                    <span className={`flex-1 min-w-0 break-words whitespace-pre-wrap ${ui.textPrimary}`}>
                      {entry.message}
                    </span>
                  </div>

                  {hasData && isExpanded && (
                    <pre
                      className={`mt-1.5 ml-5 p-2 rounded border text-[10px] leading-relaxed overflow-x-auto whitespace-pre-wrap break-all ${ui.panelMuted} ${ui.border} ${ui.textSecondary}`}
                    >
                      {JSON.stringify(entry.data, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer: Export for External Analysis */}
        <div className={`px-3.5 py-2.5 border-t flex flex-wrap items-center justify-between gap-2 shrink-0 ${ui.header} ${ui.border}`}>
          <div className="flex flex-wrap items-center gap-3 text-[10.5px]">
            <span className={ui.textMuted}>
              표시 <strong className={ui.textPrimary}>{filteredEntries.length}</strong> / 전체{' '}
              <strong className={ui.textPrimary}>{allEntries.length}</strong>건
            </span>
            <label className={`flex items-center gap-1.5 cursor-pointer select-none ${ui.textSecondary}`}>
              <input
                type="checkbox"
                checked={exportFilteredOnly}
                onChange={(e) => setExportFilteredOnly(e.target.checked)}
                className="w-3.5 h-3.5 [accent-color:var(--ui-accent)] cursor-pointer"
              />
              <span>현재 필터 결과만 저장</span>
            </label>
            {notice && <span className={`font-medium ${ui.accentText}`}>{notice}</span>}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className={`px-2.5 py-1.5 rounded border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${ui.buttonIdle}`}
              title="로그 텍스트를 클립보드에 복사"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? '복사됨' : '복사'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className={`px-2.5 py-1.5 rounded border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${ui.buttonIdle}`}
              title="엑셀·파이썬 분석용 CSV 저장"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>CSV 저장</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportTxt()}
              className={`px-2.5 py-1.5 rounded border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${ui.buttonLoad}`}
              title="읽기 쉬운 텍스트(.log) 파일 저장"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>LOG 저장</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className={`px-2.5 py-1.5 rounded border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${ui.buttonSave}`}
              title="외부 분석용 전체 진단 번들(JSON) 저장"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <Download className="w-3 h-3 -ml-0.5" />
              <span>JSON 저장</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
