import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  Download,
  Eye,
  EyeOff,
  Hexagon,
  Layers,
  Magnet,
  MapPin,
  MousePointer2,
  Navigation,
  Plus,
  Redo2,
  Settings2,
  SlidersHorizontal,
  Spline,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  AsterismDraftState,
  AsterismGroup,
  AsterismLayer,
  AsterismLineStyle,
  AsterismObject,
  AsterismStoreState,
  AsterismTool,
  AsterismToolboxPopover,
  ChartViewState,
  OpticsLabelDirection,
  OpticsSettings,
  ThemeMode,
} from '../types/astronomy';
import {
  ASTERISM_CATEGORIES,
  ASTERISM_COLOR_SWATCHES,
  NOTE_BOX_BG_SWATCHES,
  downloadAsterismsJson,
  downloadSingleAsterismJson,
  getAsterismCategoryLabel,
  normalizeAsterismCategory,
  parseAsterismsFromJson,
} from '../utils/asterismStorage';
import {
  computeNoteBoxScale,
  formatAngularSeparation,
  formatCompactDeg,
  formatLinkedReticleTitle,
  getCircleRadiusDeg,
  resolveNoteRefFovDeg,
} from '../utils/asterismRenderer';
import { getUiTheme } from '../utils/themeClasses';

interface AsterismToolboxProps {
  theme: ThemeMode;
  rightDrawerOpen: boolean;
  view: ChartViewState;
  optics: OpticsSettings;
  store: AsterismStoreState;
  activeTool: AsterismTool;
  popover: AsterismToolboxPopover;
  onChangePopover: (next: AsterismToolboxPopover) => void;
  selectedObjectId: string | null;
  draft: AsterismDraftState | null;
  canUndo: boolean;
  canRedo: boolean;
  onChangeTool: (tool: AsterismTool) => void;
  onFinishDraft: () => void;
  onUndoDraftPoint: () => void;
  onCancelDraft: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCloseDrawingMode: () => void;
  onSelectObject: (id: string | null) => void;
  onUpdateObject: (id: string, patch: Partial<AsterismObject>) => void;
  onDeleteObject: (id: string) => void;
  onUpdateSettings: (patch: Partial<AsterismStoreState['settings']>) => void;
  onSetActiveLayer: (layerId: string) => void;
  onToggleLayerVisible: (layerId: string) => void;
  onCreateLayer: (name: string) => void;
  onRenameLayer: (layerId: string, name: string) => void;
  onDeleteLayer: (layerId: string) => void;
  onSetActiveAsterism: (asterismId: string | null) => void;
  onCreateAsterismGroup: (name?: string) => string;
  onRequestNewAsterism?: (defaultLayerId?: string) => void;
  onUpdateAsterismGroup: (asterismId: string, patch: Partial<AsterismGroup>) => void;
  onDeleteAsterismGroup: (asterismId: string) => void;
  onToggleAsterismGroupVisible: (asterismId: string) => void;
  onApplyDefaultsToAsterismGroup: (asterismId: string) => void;
  onSaveAsterismGroupView: (asterismId: string) => void;
  onFocusAsterismGroup: (grp: AsterismGroup) => void;
  onLoadPresets: () => number;
  onImportBundle: (
    layers: AsterismLayer[],
    asterisms: AsterismGroup[],
    objects: AsterismObject[]
  ) => { addedCount: number };
  onChangeOptics: (updater: (prev: OpticsSettings) => OpticsSettings) => void;
  onChangeView: (updater: (prev: ChartViewState) => ChartViewState) => void;
}

function DividerLineIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="8" x2="3" y2="16" />
      <line x1="7.5" y1="9.5" x2="7.5" y2="14.5" />
      <line x1="12" y1="7.5" x2="12" y2="16.5" />
      <line x1="16.5" y1="9.5" x2="16.5" y2="14.5" />
      <line x1="21" y1="8" x2="21" y2="16" />
    </svg>
  );
}

const TOOL_BUTTONS: {
  id: AsterismTool;
  label: string;
  shortLabel: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'select',
    label: '선택 · 편집',
    shortLabel: '선택',
    hint: '도형 클릭 선택 · 꼭짓점 드래그 · 미선택 시 항성 클릭으로 새 그리기 생성',
    icon: MousePointer2,
  },
  {
    id: 'polyline',
    label: '폴리라인 (선 / 원호)',
    shortLabel: '폴리라인',
    hint: '항성을 차례로 클릭 연결 (속성에서 직선/원호 선택 · 더블클릭 또는 Enter로 완료)',
    icon: Spline,
  },
  {
    id: 'polygon',
    label: '다각형 (폐합)',
    shortLabel: '다각형',
    hint: '삼각형·사각형 등 폐합 패턴 (3점 이상 찍고 더블클릭/Enter)',
    icon: Hexagon,
  },
  {
    id: 'circle',
    label: '원 그리기',
    shortLabel: '원',
    hint: '중심·반경 2클릭 또는 아이피스·파인더 시야 연동 1클릭 원 그리기',
    icon: Circle,
  },
  {
    id: 'arrow',
    label: '방향 지시선',
    shortLabel: '방향선',
    hint: 'A→B 두 지점으로 방향선 생성 (시작·끝 화살표 및 1×~5× 연장 지원)',
    icon: ArrowUpRight,
  },
  {
    id: 'divider',
    label: '등분선 넣기',
    shortLabel: '등분선',
    hint: '두 지점 사이를 균등 분할하는 등분 눈금선 그리기 (2~12등분)',
    icon: DividerLineIcon,
  },
  {
    id: 'label',
    label: '텍스트 요소',
    shortLabel: '텍스트',
    hint: '클릭한 위치에 여러 줄 관측 텍스트 배치',
    icon: Type,
  },
  {
    id: 'note',
    label: '메모상자',
    shortLabel: '메모상자',
    hint: '클릭한 위치에 줄바꿈 메모상자 부착 (상단 클릭으로 접기/펼치기)',
    icon: StickyNote,
  },
];

const FOV_PRESETS: { label: string; range: [number, number] }[] = [
  { label: '전역', range: [0.05, 120] },
  { label: '파인더', range: [1.0, 25] },
  { label: '성단', range: [0.1, 8] },
  { label: '고배율', range: [0.05, 2.5] },
];

const LABEL_DIRECTION_GRID: (
  | { dir: OpticsLabelDirection; glyph: string; title: string }
  | null
)[] = [
  { dir: 'nw', glyph: '↖', title: '좌상 (북서)' },
  { dir: 'n', glyph: '↑', title: '상 (북)' },
  { dir: 'ne', glyph: '↗', title: '우상 (북동)' },
  { dir: 'w', glyph: '←', title: '좌 (서)' },
  null,
  { dir: 'e', glyph: '→', title: '우 (동)' },
  { dir: 'sw', glyph: '↙', title: '좌하 (남서)' },
  { dir: 's', glyph: '↓', title: '하 (남)' },
  { dir: 'se', glyph: '↘', title: '우하 (남동)' },
];

const DIVISION_MIN = 2;
const DIVISION_MAX = 12;
const DIVISION_STEPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const ARROW_HEAD_PRESETS: {
  label: string;
  title: string;
  start: boolean;
  end: boolean;
}[] = [
  { label: '→', title: '끝점 화살표', start: false, end: true },
  { label: '←', title: '시작점 화살표', start: true, end: false },
  { label: '↔', title: '양쪽 화살표', start: true, end: true },
  { label: '—', title: '화살표 없음', start: false, end: false },
];

function getShapeTypeLabel(obj: AsterismObject): string {
  if (obj.type === 'polyline') return obj.smooth ? '원호' : '선';
  if (obj.type === 'polygon') return '다각형';
  if (obj.type === 'circle') return '원';
  if (obj.type === 'arrow') return '방향선';
  if (obj.type === 'divider') return '등분선';
  if (obj.type === 'note') return '메모상자';
  return '텍스트';
}

function getToolPropertiesTitle(tool: AsterismTool): string {
  switch (tool) {
    case 'polyline':
      return '폴리라인 도구 속성';
    case 'polygon':
      return '다각형 도구 속성';
    case 'circle':
      return '원 도구 속성';
    case 'arrow':
      return '방향선 도구 속성';
    case 'divider':
      return '등분선 도구 속성';
    case 'label':
      return '텍스트 도구 속성';
    case 'note':
      return '메모상자 도구 속성';
    default:
      return '그리기 속성';
  }
}

function formatShortRa(raDeg: number): string {
  const h = (((raDeg / 15) % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}h${String(mm).padStart(2, '0')}m`;
}

function formatShortDec(decDeg: number): string {
  const sign = decDeg >= 0 ? '+' : '-';
  const abs = Math.abs(decDeg);
  const dd = Math.floor(abs);
  const mm = Math.floor((abs - dd) * 60);
  return `${sign}${String(dd).padStart(2, '0')}°${String(mm).padStart(2, '0')}′`;
}

export function AsterismToolbox({
  theme,
  rightDrawerOpen,
  view,
  optics,
  store,
  activeTool,
  popover,
  onChangePopover,
  selectedObjectId,
  draft,
  canUndo,
  canRedo,
  onChangeTool,
  onFinishDraft,
  onUndoDraftPoint,
  onCancelDraft,
  onUndo,
  onRedo,
  onCloseDrawingMode,
  onSelectObject,
  onUpdateObject,
  onDeleteObject,
  onUpdateSettings,
  onSetActiveAsterism,
  onCreateAsterismGroup,
  onRequestNewAsterism,
  onUpdateAsterismGroup,
  onDeleteAsterismGroup,
  onToggleAsterismGroupVisible,
  onApplyDefaultsToAsterismGroup,
  onSaveAsterismGroupView,
  onFocusAsterismGroup,
  onImportBundle,
}: AsterismToolboxProps) {
  const ui = getUiTheme(theme);
  const [backupOpen, setBackupOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [popoverAutoHidden, setPopoverAutoHidden] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const pointerInPopoverRef = useRef(false);
  const pointerInActiveTriggerRef = useRef(false);
  const pointerDownInPopoverRef = useRef(false);
  const nativePickerOpenRef = useRef(false);

  const clearHideTimer = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const schedulePopoverHide = (delayMs = 190) => {
    clearHideTimer();
    // Properties panels ("속성", "그리기 속성") open and close strictly on click — never auto-hide on hover leave
    if (popover === 'none' || popover === 'props' || popover === 'drawing') return;
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      if (
        pointerInPopoverRef.current ||
        pointerInActiveTriggerRef.current ||
        pointerDownInPopoverRef.current ||
        nativePickerOpenRef.current
      ) {
        return;
      }
      setPopoverAutoHidden(true);
    }, delayMs);
  };

  useEffect(() => {
    clearHideTimer();
    setPopoverAutoHidden(false);
    if (popover === 'none') {
      pointerInPopoverRef.current = false;
      pointerInActiveTriggerRef.current = false;
      pointerDownInPopoverRef.current = false;
      nativePickerOpenRef.current = false;
    }
  }, [popover]);

  useEffect(() => {
    const handleWinPointerUp = () => {
      if (!pointerDownInPopoverRef.current) return;
      pointerDownInPopoverRef.current = false;
      if (
        popover !== 'none' &&
        !pointerInPopoverRef.current &&
        !pointerInActiveTriggerRef.current &&
        !nativePickerOpenRef.current
      ) {
        schedulePopoverHide(180);
      }
    };
    const handleWinFocus = () => {
      if (!nativePickerOpenRef.current) return;
      nativePickerOpenRef.current = false;
      if (
        popover !== 'none' &&
        !pointerInPopoverRef.current &&
        !pointerInActiveTriggerRef.current
      ) {
        schedulePopoverHide(180);
      }
    };
    window.addEventListener('pointerup', handleWinPointerUp);
    window.addEventListener('pointercancel', handleWinPointerUp);
    window.addEventListener('focus', handleWinFocus);
    return () => {
      window.removeEventListener('pointerup', handleWinPointerUp);
      window.removeEventListener('pointercancel', handleWinPointerUp);
      window.removeEventListener('focus', handleWinFocus);
    };
  }, [popover]);

  useEffect(() => {
    return () => {
      clearHideTimer();
    };
  }, []);

  const handlePopoverTriggerClick = (target: Exclude<AsterismToolboxPopover, 'none'>) => {
    clearHideTimer();
    if (popover === target) {
      pointerInActiveTriggerRef.current = false;
      onChangePopover('none');
    } else {
      pointerInActiveTriggerRef.current = true;
      setPopoverAutoHidden(false);
      onChangePopover(target);
    }
  };

  const handlePopoverTriggerEnter = (target: Exclude<AsterismToolboxPopover, 'none'>) => {
    if (popover !== target) return;
    pointerInActiveTriggerRef.current = true;
    clearHideTimer();
    setPopoverAutoHidden(false);
  };

  const handlePopoverTriggerLeave = (target: Exclude<AsterismToolboxPopover, 'none'>) => {
    if (popover !== target) return;
    pointerInActiveTriggerRef.current = false;
    schedulePopoverHide(220);
  };

  const finderFovDeg = optics.finderFovDeg ?? 7.0;

  const selectedObj = selectedObjectId
    ? store.objects.find((o) => o.id === selectedObjectId) ?? null
    : null;

  const propsBtnDisabled = activeTool === 'select' && !selectedObj;

  useEffect(() => {
    if (popover === 'props' && propsBtnDisabled) {
      onChangePopover('none');
    }
  }, [popover, propsBtnDisabled, onChangePopover]);

  const activeAsterism =
    (selectedObj
      ? store.asterisms.find((g) => g.id === selectedObj.asterismId)
      : null) ??
    (store.activeAsterismId
      ? store.asterisms.find((g) => g.id === store.activeAsterismId) ?? null
      : null);

  const activeAsterismShapes = activeAsterism
    ? store.objects.filter((o) => o.asterismId === activeAsterism.id)
    : [];
  const isPinnedPopover = popover === 'props' || popover === 'drawing';
  const isPopoverHidden = !isPinnedPopover && popoverAutoHidden;

  const activeAsterismLayer = activeAsterism
    ? store.layers.find((l) => l.id === activeAsterism.layerId) ?? null
    : null;

  const triggerNewAsterism = () => {
    if (onRequestNewAsterism) {
      onRequestNewAsterism(activeAsterism?.layerId ?? store.activeLayerId);
    } else {
      onCreateAsterismGroup();
    }
  };

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(t);
  }, [notice]);

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = parseAsterismsFromJson(text, store.activeLayerId);
      if (res.error) {
        setNotice(res.error);
      } else {
        const { addedCount } = onImportBundle(res.layers, res.asterisms, res.objects);
        setNotice(
          addedCount > 0
            ? `그리기·도형 ${addedCount}개 항목을 불러왔습니다.`
            : '이미 동일한 그리기 데이터가 모두 존재합니다.'
        );
      }
      if (importInputRef.current) importInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleToggleCircleLinkEyepiece = (checked: boolean) => {
    onUpdateSettings({
      circleLinkEyepiece: checked,
      circleLinkFinder: checked ? false : store.settings.circleLinkFinder,
    });
  };

  const handleToggleCircleLinkFinder = (checked: boolean) => {
    onUpdateSettings({
      circleLinkFinder: checked,
      circleLinkEyepiece: checked ? false : store.settings.circleLinkEyepiece,
    });
  };

  const rightEdgeOffsetPx = rightDrawerOpen ? 304 : 28;
  const popoverRightPx = rightEdgeOffsetPx + 58;

  const accentRangeCls =
    theme === 'white'
      ? 'accent-blue-600'
      : theme === 'red'
      ? 'accent-[#EF4444]'
      : 'accent-cyan-400';

  const currentEyepieceTag = (() => {
    const mag =
      optics.eyepieceFocalLengthMm > 0
        ? Math.round(optics.telescopeFocalLengthMm / optics.eyepieceFocalLengthMm)
        : 0;
    return `${optics.eyepieceFocalLengthMm}mm ${optics.eyepieceAfovDeg}°${mag > 0 ? ` · ${mag}×` : ''}`;
  })();

  const popoverTitle =
    popover === 'drawing'
      ? '그리기 속성'
      : popover === 'props'
      ? activeTool !== 'select'
        ? getToolPropertiesTitle(activeTool)
        : '선택된 도형 속성'
      : '그리기 레이어 관리';

  const renderColorPalette = (
    currentColor: string,
    onPick: (hex: string) => void,
    swatches: { hex: string; label: string }[] = ASTERISM_COLOR_SWATCHES
  ) => {
    const normalized = (currentColor || '#FFFFFF').toUpperCase();
    const isPreset = swatches.some((sw) => sw.hex.toUpperCase() === normalized);
    const isCustomSelected = !isPreset;
    const pickerValue = /^#[0-9A-F]{6}$/.test(normalized) ? normalized : '#FFFFFF';
    const activeRingCls =
      theme === 'white'
        ? 'scale-115 ring-2 ring-slate-800'
        : 'scale-115 ring-2 ring-white';

    return (
      <div className="flex items-center gap-1.5 flex-wrap justify-end">
        {swatches.map((sw) => {
          const isSelected = normalized === sw.hex.toUpperCase();
          const isWhiteSwatch =
            sw.hex.toUpperCase() === '#FFFFFF' || sw.hex.toUpperCase() === '#F8FAFC';
          return (
            <button
              key={sw.hex}
              type="button"
              title={sw.label}
              aria-label={sw.label}
              onClick={() => onPick(sw.hex)}
              className={`w-4 h-4 rounded-full border transition-transform shrink-0 ${
                isSelected ? activeRingCls : 'opacity-85 hover:opacity-100'
              }`}
              style={{
                backgroundColor: sw.hex,
                borderColor:
                  theme === 'white'
                    ? isSelected
                      ? '#0F172A'
                      : isWhiteSwatch
                      ? '#94A3B8'
                      : 'rgba(15,23,42,0.28)'
                    : isSelected
                    ? '#FFFFFF'
                    : 'rgba(255,255,255,0.35)',
              }}
            />
          );
        })}
        <label
          title={`색선택${isCustomSelected ? ` (${pickerValue})` : ''}`}
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 border text-[9.5px] font-medium cursor-pointer transition-colors shrink-0 ${
            isCustomSelected ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '4px' }}
        >
          <span
            className="w-3 h-3 rounded-full border shrink-0"
            style={
              isCustomSelected
                ? {
                    backgroundColor: pickerValue,
                    borderColor:
                      theme === 'white' ? 'rgba(15,23,42,0.4)' : 'rgba(255,255,255,0.65)',
                  }
                : {
                    background:
                      'conic-gradient(from 0deg, #EF4444, #F97316, #EAB308, #22C55E, #3B82F6, #A855F7, #EF4444)',
                    borderColor:
                      theme === 'white' ? 'rgba(15,23,42,0.28)' : 'rgba(255,255,255,0.45)',
                  }
            }
          />
          <span>색선택</span>
          <input
            type="color"
            value={pickerValue}
            onChange={(e) => onPick(e.target.value.toUpperCase())}
            aria-label="색선택"
            className="sr-only"
          />
        </label>
      </div>
    );
  };

  return (
    <>
      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleImportJsonFile}
      />

      {/* Minimal Action Pill ONLY while actively plotting draft vertices or showing a brief save toast */}
      {(draft || notice) && (
        <div
          className={`no-print absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1 border text-[10.5px] shadow-sm backdrop-blur-sm ${ui.hudOverlay}`}
          style={{ borderRadius: '6px' }}
        >
          {draft && (
            <div className="flex items-center gap-1">
              {draft.type !== 'circle' && (
                <button
                  type="button"
                  onClick={onFinishDraft}
                  disabled={draft.vertices.length < (draft.type === 'polygon' ? 3 : 2)}
                  className={`px-1.5 py-0.5 border text-[10px] font-semibold flex items-center gap-0.5 ${
                    draft.vertices.length >= (draft.type === 'polygon' ? 3 : 2)
                      ? ui.buttonActive
                      : `${ui.buttonIdle} opacity-45 cursor-not-allowed`
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  <Check className="w-3 h-3" />
                  <span>완료</span>
                </button>
              )}
              <button
                type="button"
                onClick={onUndoDraftPoint}
                className={`px-1.5 py-0.5 border text-[10px] ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
                title="마지막 점 되돌리기 (Backspace)"
              >
                점 취소
              </button>
              <button
                type="button"
                onClick={onCancelDraft}
                className={`px-1.5 py-0.5 border text-[10px] ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
                title="그리기 취소 (ESC)"
              >
                취소
              </button>
            </div>
          )}
          {notice && <span className={`text-[10px] font-medium ${ui.accentText}`}>{notice}</span>}
        </div>
      )}

      {/* Right-Edge Vertical Floating Drawing Toolbox */}
      <div
        className={`no-print absolute top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1 p-1.5 border shadow-md backdrop-blur-sm transition-[right] duration-200 ease-out ${ui.hudOverlay}`}
        style={{ right: `${rightEdgeOffsetPx}px`, borderRadius: '8px' }}
        aria-label="그리기 도구"
      >
        {/* 6 Vector Tools */}
        {TOOL_BUTTONS.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onChangeTool(tool.id)}
              title={`${tool.label} — ${tool.hint}`}
              className={`w-9 h-9 border flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '5px' }}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="text-[8px] leading-none font-medium tracking-[-0.04em]">
                {tool.shortLabel}
              </span>
            </button>
          );
        })}

        <div className={`w-6 h-px my-0.5 ${ui.divider} border-t`} />

        {/* Magnetic Snap Quick Toggle */}
        <button
          type="button"
          onClick={() => onUpdateSettings({ snapEnabled: !store.settings.snapEnabled })}
          title={
            store.settings.snapEnabled
              ? `별 스냅 켜짐 (반경 ${store.settings.snapRadiusPx}px, ≤${store.settings.snapMaxMag}m)`
              : '별 스냅 꺼짐 (자유 좌표)'
          }
          className={`w-9 h-8 border flex flex-col items-center justify-center gap-0.5 transition-colors ${
            store.settings.snapEnabled ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '5px' }}
        >
          <Magnet className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[8px] leading-none font-medium">스냅</span>
        </button>

        {/* Properties Popover Toggle ("속성" — disabled in select mode when no shape is selected) */}
        <button
          type="button"
          disabled={propsBtnDisabled}
          onClick={() => {
            if (propsBtnDisabled) return;
            handlePopoverTriggerClick('props');
          }}
          title={
            propsBtnDisabled
              ? '선택 모드에서는 도형을 선택해야 속성을 열 수 있습니다'
              : popover === 'props'
              ? '속성 창 닫기 (클릭)'
              : activeTool !== 'select'
              ? `${getToolPropertiesTitle(activeTool)} 열기 (클릭)`
              : '선택된 도형 속성 열기 (클릭)'
          }
          className={`w-9 h-8 border flex flex-col items-center justify-center gap-0.5 transition-colors ${
            propsBtnDisabled
              ? `${ui.buttonIdle} opacity-40 cursor-not-allowed`
              : popover === 'props'
              ? ui.buttonActive
              : ui.buttonIdle
          }`}
          style={{ borderRadius: '5px' }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[8px] leading-none font-medium">속성</span>
        </button>

        {/* Active Asterism Layer Manager Popover Toggle */}
        <button
          type="button"
          onClick={() => handlePopoverTriggerClick('layers')}
          onMouseEnter={() => handlePopoverTriggerEnter('layers')}
          onMouseLeave={() => handlePopoverTriggerLeave('layers')}
          title={
            popover === 'layers'
              ? '레이어 창 활성화됨 (마우스를 올리면 표시 · 다시 클릭하면 닫기)'
              : '현재 제작중인 그리기 레이어 관리'
          }
          className={`w-9 h-8 border flex flex-col items-center justify-center gap-0.5 transition-colors relative ${
            popover === 'layers' ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '5px' }}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[8px] leading-none font-medium">레이어</span>
          {activeAsterismShapes.length > 0 && (
            <span className="absolute -top-1 -right-1 px-1 min-w-[14px] h-[14px] rounded-full bg-cyan-500 text-slate-950 font-mono text-[8px] font-bold flex items-center justify-center">
              {activeAsterismShapes.length}
            </span>
          )}
        </button>

        <div className={`w-6 h-px my-0.5 ${ui.divider} border-t`} />

        {/* Undo / Redo */}
        <div className="flex flex-col gap-1 w-full items-center">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="실행 취소 (Ctrl+Z)"
            className={`w-9 h-7 border flex items-center justify-center ${
              canUndo ? ui.buttonIdle : `${ui.buttonIdle} opacity-40 cursor-not-allowed`
            }`}
            style={{ borderRadius: '5px' }}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="다시 실행 (Ctrl+Y)"
            className={`w-9 h-7 border flex items-center justify-center ${
              canRedo ? ui.buttonIdle : `${ui.buttonIdle} opacity-40 cursor-not-allowed`
            }`}
            style={{ borderRadius: '5px' }}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Drawing Properties Popover Toggle ("그리기 속성" — replaces Backup icon) */}
        <button
          type="button"
          onClick={() => handlePopoverTriggerClick('drawing')}
          title={
            popover === 'drawing'
              ? '그리기 속성 창 닫기 (클릭)'
              : '그리기 속성 (이름·분류·그룹·표시 시야각·기본 스타일·백업)'
          }
          className={`w-9 h-8 border flex flex-col items-center justify-center gap-0.5 transition-colors ${
            popover === 'drawing' ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '5px' }}
        >
          <Settings2 className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[7.5px] leading-none font-medium tracking-[-0.04em]">그리기</span>
        </button>

        {/* Close Drawing Mode */}
        <button
          type="button"
          onClick={onCloseDrawingMode}
          title="그리기 모드 종료"
          className={`w-9 h-7 border flex items-center justify-center transition-colors ${ui.buttonIdle}`}
          style={{ borderRadius: '5px' }}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Contextual Floating Popover Panel (to the left of the vertical toolbox) */}
      {popover !== 'none' && (
        <div
          ref={popoverRef}
          aria-hidden={isPopoverHidden}
          onMouseEnter={() => {
            if (isPinnedPopover || isPopoverHidden) return;
            pointerInPopoverRef.current = true;
            clearHideTimer();
          }}
          onMouseLeave={() => {
            if (isPinnedPopover) return;
            pointerInPopoverRef.current = false;
            schedulePopoverHide(180);
          }}
          onPointerDownCapture={(e) => {
            pointerDownInPopoverRef.current = true;
            const target = e.target as HTMLElement | null;
            if (
              target &&
              (target.tagName === 'SELECT' ||
                (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'color') ||
                Boolean(target.closest('label')?.querySelector('input[type="color"]')))
            ) {
              nativePickerOpenRef.current = true;
            }
          }}
          onChangeCapture={(e) => {
            const target = e.target as HTMLElement | null;
            if (
              target &&
              (target.tagName === 'SELECT' ||
                (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'color'))
            ) {
              nativePickerOpenRef.current = false;
            }
          }}
          onBlurCapture={(e) => {
            const target = e.target as HTMLElement | null;
            if (
              target &&
              (target.tagName === 'SELECT' ||
                (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'color'))
            ) {
              nativePickerOpenRef.current = false;
              if (!isPinnedPopover && !pointerInPopoverRef.current && !pointerInActiveTriggerRef.current) {
                schedulePopoverHide(180);
              }
            }
          }}
          className={`no-print absolute top-1/2 -translate-y-1/2 z-20 w-[284px] max-h-[80vh] overflow-y-auto astro-scroll border p-3 shadow-lg backdrop-blur-md text-[11px] space-y-3 transition-all duration-150 ${
            isPopoverHidden
              ? 'opacity-0 translate-x-1.5 pointer-events-none'
              : 'opacity-100 translate-x-0 pointer-events-auto'
          } ${ui.panel}`}
          style={{ right: `${popoverRightPx}px`, borderRadius: '8px' }}
        >
          <div className={`flex items-center justify-between pb-1.5 border-b ${ui.divider}`}>
            <span className={`font-semibold text-[11.5px] ${ui.textPrimary}`}>{popoverTitle}</span>
            <button
              type="button"
              onClick={() => onChangePopover('none')}
              aria-label="닫기"
              className={`p-0.5 border ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              <X className="w-3 h-3" />
            </button>
          </div>

          {/* POPOVER 1: PROPERTIES ("속성") */}
          {popover === 'props' && (
            <div className="space-y-2.5">
              {/* CASE 0: A DRAWING TOOL OTHER THAN SELECT IS ACTIVE -> SHOW THAT TOOL'S PROPERTIES */}
              {activeTool !== 'select' ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 border text-[9.5px] font-semibold ${ui.buttonActive}`}
                      style={{ borderRadius: '4px' }}
                    >
                      {getToolPropertiesTitle(activeTool)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangePopover('drawing')}
                      title="그리기 속성 열기"
                      className={`px-1.5 py-0.5 border text-[9.5px] ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      그리기 속성
                    </button>
                  </div>

                  {/* Tool-specific controls */}
                  {activeTool === 'polyline' && (
                    <div className="space-y-1">
                      <span className={`text-[10px] block ${ui.textSecondary}`}>폴리라인 형태</span>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ defaultSmooth: false })}
                          className={`py-1 border text-[10px] font-medium ${
                            !store.settings.defaultSmooth ? ui.buttonActive : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          선 (직선)
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ defaultSmooth: true })}
                          className={`py-1 border text-[10px] font-medium ${
                            store.settings.defaultSmooth ? ui.buttonActive : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          원호 (곡선)
                        </button>
                      </div>
                    </div>
                  )}

                  {activeTool === 'polygon' && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={ui.textSecondary}>내부 채우기 투명도</span>
                        <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                          {Math.round(store.settings.defaultFillAlpha * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.45}
                        step={0.02}
                        value={store.settings.defaultFillAlpha}
                        onChange={(e) =>
                          onUpdateSettings({ defaultFillAlpha: Number(e.target.value) })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </div>
                  )}

                  {activeTool === 'circle' && (
                    <div
                      className={`p-2 border space-y-1.5 ${ui.panelMuted} ${ui.border}`}
                      style={{ borderRadius: '5px' }}
                    >
                      <label className="flex items-center justify-between cursor-pointer text-[10px]">
                        <span className={ui.textSecondary}>원 내부 채우기</span>
                        <input
                          type="checkbox"
                          checked={store.settings.defaultCircleFillEnabled}
                          onChange={(e) =>
                            onUpdateSettings({ defaultCircleFillEnabled: e.target.checked })
                          }
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                      {store.settings.defaultCircleFillEnabled && (
                        <div>
                          <div className="flex items-center justify-between text-[9.5px]">
                            <span className={ui.textMuted}>채우기 투명도</span>
                            <span className={`font-mono ${ui.textPrimary}`}>
                              {Math.round(store.settings.defaultFillAlpha * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.02}
                            max={0.45}
                            step={0.01}
                            value={store.settings.defaultFillAlpha}
                            onChange={(e) =>
                              onUpdateSettings({ defaultFillAlpha: Number(e.target.value) })
                            }
                            className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                          />
                        </div>
                      )}
                      <label className="flex items-center justify-between cursor-pointer text-[10px] pt-0.5">
                        <span className={ui.textSecondary}>
                          아이피스 시야 연동 (Ø{optics.eyepieceFovDeg.toFixed(2)}°)
                        </span>
                        <input
                          type="checkbox"
                          checked={store.settings.circleLinkEyepiece}
                          onChange={(e) => handleToggleCircleLinkEyepiece(e.target.checked)}
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer text-[10px]">
                        <span className={ui.textSecondary}>
                          파인더 시야 연동 (Ø{finderFovDeg.toFixed(2)}°)
                        </span>
                        <input
                          type="checkbox"
                          checked={store.settings.circleLinkFinder}
                          onChange={(e) => handleToggleCircleLinkFinder(e.target.checked)}
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                    </div>
                  )}

                  {activeTool === 'arrow' && (
                    <div
                      className={`p-2 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                      style={{ borderRadius: '5px' }}
                    >
                      <div className="space-y-1">
                        <span className={`text-[10px] block font-medium ${ui.textSecondary}`}>
                          화살표 방향 설정
                        </span>
                        <div className="grid grid-cols-4 gap-1">
                          {ARROW_HEAD_PRESETS.map((preset) => {
                            const isActive =
                              Boolean(store.settings.defaultArrowStart) === preset.start &&
                              Boolean(store.settings.defaultArrowEnd) === preset.end;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                title={preset.title}
                                onClick={() =>
                                  onUpdateSettings({
                                    defaultArrowStart: preset.start,
                                    defaultArrowEnd: preset.end,
                                  })
                                }
                                className={`py-1 border text-[11px] font-semibold ${
                                  isActive ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '4px' }}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          <label className="flex items-center justify-between cursor-pointer text-[10px]">
                            <span className={ui.textSecondary}>시작점 화살표</span>
                            <input
                              type="checkbox"
                              checked={Boolean(store.settings.defaultArrowStart)}
                              onChange={(e) =>
                                onUpdateSettings({ defaultArrowStart: e.target.checked })
                              }
                              className={`w-3.5 h-3.5 ${accentRangeCls}`}
                            />
                          </label>
                          <label className="flex items-center justify-between cursor-pointer text-[10px]">
                            <span className={ui.textSecondary}>끝점 화살표</span>
                            <input
                              type="checkbox"
                              checked={store.settings.defaultArrowEnd !== false}
                              onChange={(e) =>
                                onUpdateSettings({ defaultArrowEnd: e.target.checked })
                              }
                              className={`w-3.5 h-3.5 ${accentRangeCls}`}
                            />
                          </label>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>방향 연장 배수 (1×~5×)</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {store.settings.defaultExtensionFactor.toFixed(1)}×
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={5}
                          step={0.5}
                          value={store.settings.defaultExtensionFactor}
                          onChange={(e) =>
                            onUpdateSettings({ defaultExtensionFactor: Number(e.target.value) })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                    </div>
                  )}

                  {activeTool === 'divider' && (
                    <div
                      className={`p-2 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                      style={{ borderRadius: '5px' }}
                    >
                      {(() => {
                        const divVal = Math.max(
                          DIVISION_MIN,
                          Math.min(DIVISION_MAX, Math.round(store.settings.defaultDivisionCount ?? 4))
                        );
                        return (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className={`font-medium ${ui.textSecondary}`}>등분 수 (N등분)</span>
                              <span className={`font-mono tabular-nums font-semibold ${ui.textPrimary}`}>
                                {divVal}등분
                              </span>
                            </div>
                            <input
                              type="range"
                              min={DIVISION_MIN}
                              max={DIVISION_MAX}
                              step={1}
                              value={divVal}
                              onChange={(e) =>
                                onUpdateSettings({ defaultDivisionCount: Number(e.target.value) })
                              }
                              className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                            />
                            <div className="relative h-6 mx-[7px] select-none">
                              {DIVISION_STEPS.map((n) => {
                                const pct =
                                  ((n - DIVISION_MIN) / (DIVISION_MAX - DIVISION_MIN)) * 100;
                                const active = divVal === n;
                                return (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() => onUpdateSettings({ defaultDivisionCount: n })}
                                    style={{ left: `${pct}%` }}
                                    className="absolute top-0 -translate-x-1/2 flex flex-col items-center cursor-pointer group"
                                    title={`${n}등분`}
                                  >
                                    <span
                                      className={`w-px h-1 mb-0.5 transition-colors ${
                                        active ? 'bg-current opacity-90' : 'bg-current opacity-25 group-hover:opacity-60'
                                      }`}
                                    />
                                    <span
                                      className={`px-0.5 min-w-[14px] text-center text-[9px] leading-[13px] font-mono tabular-nums rounded transition-colors ${
                                        active
                                          ? `${ui.buttonActive} font-bold border`
                                          : `${ui.textMuted} group-hover:opacity-100`
                                      }`}
                                    >
                                      {n}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                      <label className="flex items-center justify-between cursor-pointer text-[10px]">
                        <span className={ui.textSecondary}>등분 눈금 번호 표시</span>
                        <input
                          type="checkbox"
                          checked={store.settings.defaultDivisionShowLabels !== false}
                          onChange={(e) =>
                            onUpdateSettings({ defaultDivisionShowLabels: e.target.checked })
                          }
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                      <label
                        className={`flex items-center justify-between cursor-pointer text-[10px] ${
                          store.settings.defaultDivisionShowLabels === false ? 'opacity-50' : ''
                        }`}
                      >
                        <span className={ui.textSecondary}>눈금 번호 반대로 표시</span>
                        <input
                          type="checkbox"
                          checked={Boolean(store.settings.defaultDivisionReverseLabels)}
                          disabled={store.settings.defaultDivisionShowLabels === false}
                          onChange={(e) =>
                            onUpdateSettings({ defaultDivisionReverseLabels: e.target.checked })
                          }
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                    </div>
                  )}

                  {activeTool === 'label' && (
                    <div className="space-y-2">
                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>텍스트 크기</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round(store.settings.defaultTextSize)}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={32}
                          step={1}
                          value={store.settings.defaultTextSize}
                          onChange={(e) =>
                            onUpdateSettings({ defaultTextSize: Number(e.target.value) })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>텍스트 투명도</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round(store.settings.defaultTextOpacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1.0}
                          step={0.05}
                          value={store.settings.defaultTextOpacity}
                          onChange={(e) =>
                            onUpdateSettings({ defaultTextOpacity: Number(e.target.value) })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                    </div>
                  )}

                  {activeTool === 'note' && (
                    <div className="space-y-2">
                      <div className="space-y-1">
                        <span className={`text-[10px] block ${ui.textSecondary}`}>
                          텍스트 박스 배경색
                        </span>
                        {renderColorPalette(
                          store.settings.defaultNoteBgColor ?? '#1E293B',
                          (hex) => onUpdateSettings({ defaultNoteBgColor: hex }),
                          NOTE_BOX_BG_SWATCHES
                        )}
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>배경 투명도</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round((store.settings.defaultNoteBgOpacity ?? 0.92) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={1.0}
                          step={0.05}
                          value={store.settings.defaultNoteBgOpacity ?? 0.92}
                          onChange={(e) =>
                            onUpdateSettings({ defaultNoteBgOpacity: Number(e.target.value) })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>텍스트 크기</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round(store.settings.defaultTextSize)}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={24}
                          step={1}
                          value={Math.min(24, store.settings.defaultTextSize)}
                          onChange={(e) =>
                            onUpdateSettings({ defaultTextSize: Number(e.target.value) })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>상자 너비 (자동 줄바꿈)</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round(store.settings.defaultNoteWidthPx ?? 185)}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={110}
                          max={340}
                          step={5}
                          value={store.settings.defaultNoteWidthPx ?? 185}
                          onChange={(e) =>
                            onUpdateSettings({ defaultNoteWidthPx: Number(e.target.value) })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                      <p className={`text-[9.5px] leading-snug ${ui.textMuted}`}>
                        성도 클릭으로 메모상자를 붙인 뒤, 메모 상단 제목줄을 클릭하면 접기/펼치기 됩니다.
                      </p>
                    </div>
                  )}

                  {/* Stroke properties for non-label/non-note drawing tools */}
                  {activeTool !== 'label' && activeTool !== 'note' && (
                    <div className={`pt-2 border-t space-y-2 ${ui.divider}`}>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['solid', '실선'],
                            ['dashed', '점선'],
                            ['dashdot', '일점쇄선'],
                          ] as [AsterismLineStyle, string][]
                        ).map(([st, lbl]) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onUpdateSettings({ defaultLineStyle: st })}
                            className={`py-1 border text-[10px] ${
                              store.settings.defaultLineStyle === st
                                ? ui.buttonActive
                                : ui.buttonIdle
                            }`}
                            style={{ borderRadius: '4px' }}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>선 두께</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {store.settings.defaultLineWidth.toFixed(1)}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={10.0}
                          step={0.1}
                          value={store.settings.defaultLineWidth}
                          onChange={(e) =>
                            onUpdateSettings({ defaultLineWidth: Number(e.target.value) })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>선 투명도</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round(store.settings.defaultOpacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1.0}
                          step={0.05}
                          value={store.settings.defaultOpacity}
                          onChange={(e) =>
                            onUpdateSettings({ defaultOpacity: Number(e.target.value) })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Color Swatches */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className={`text-[10px] shrink-0 ${ui.textSecondary}`}>
                      {activeTool === 'note' ? '강조색' : '색상'}
                    </span>
                    {renderColorPalette(store.settings.defaultColor, (hex) =>
                      onUpdateSettings({ defaultColor: hex })
                    )}
                  </div>

                  {/* Compact Snap Controls */}
                  <div className={`pt-2 border-t space-y-1.5 ${ui.divider}`}>
                    <label className="flex items-center justify-between cursor-pointer text-[10px]">
                      <span className={ui.textMuted}>항성·DSO 자동 스냅</span>
                      <input
                        type="checkbox"
                        checked={store.settings.snapEnabled}
                        onChange={(e) => onUpdateSettings({ snapEnabled: e.target.checked })}
                        className={`w-3.5 h-3.5 ${accentRangeCls}`}
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer text-[10px]">
                      <span className={ui.textMuted}>빈 공간 자유 좌표 허용</span>
                      <input
                        type="checkbox"
                        checked={store.settings.allowFreeSpace}
                        onChange={(e) => onUpdateSettings({ allowFreeSpace: e.target.checked })}
                        className={`w-3.5 h-3.5 ${accentRangeCls}`}
                      />
                    </label>
                  </div>
                </div>
              ) : selectedObj ? (
                /* CASE A: A SHAPE IS SELECTED -> "선택된 도형 속성" */
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 border text-[9.5px] font-semibold ${ui.buttonActive}`}
                      style={{ borderRadius: '4px' }}
                    >
                      {getShapeTypeLabel(selectedObj)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onChangePopover('drawing')}
                        title="그리기 속성 열기"
                        className={`px-1.5 py-0.5 border text-[9.5px] ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        그리기 속성
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteObject(selectedObj.id)}
                        title="선택된 도형 삭제"
                        className={`p-1 border text-red-400 hover:bg-red-500/15 ${ui.border}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Read-only Layer & Parent Drawing summary right below shape type */}
                  {(() => {
                    const parentGrp =
                      store.asterisms.find((g) => g.id === selectedObj.asterismId) ??
                      activeAsterism;
                    const parentLayerId = parentGrp?.layerId ?? selectedObj.layerId;
                    const parentLayer = store.layers.find((l) => l.id === parentLayerId);
                    return (
                      <div
                        className={`px-2 py-1.5 border grid grid-cols-2 gap-2 ${ui.panelMuted} ${ui.border}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <div className="min-w-0">
                          <div className={`text-[9px] leading-tight ${ui.textMuted}`}>레이어</div>
                          <div
                            className={`text-[10.5px] font-medium truncate mt-0.5 ${ui.textPrimary}`}
                            title={parentLayer?.name ?? '기본'}
                          >
                            {parentLayer?.name ?? '기본'}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className={`text-[9px] leading-tight ${ui.textMuted}`}>소속 그리기</div>
                          <div
                            className={`text-[10.5px] font-medium truncate mt-0.5 ${ui.textPrimary}`}
                            title={parentGrp?.name ?? '-'}
                          >
                            {parentGrp?.name ?? '-'}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Shape Name (rendered in memo header bar for 'note', hidden on chart for others) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className={`text-[10px] ${ui.textSecondary}`}>
                        {selectedObj.type === 'note' ? '메모 제목' : '도형 이름'}
                      </label>
                      <span className={`text-[9px] ${ui.textMuted}`}>
                        {selectedObj.type === 'note' ? '메모 상단 표시' : '성도에 미표시'}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={selectedObj.label}
                      onChange={(e) => onUpdateObject(selectedObj.id, { label: e.target.value })}
                      placeholder={selectedObj.type === 'note' ? '예: 관측 메모' : '예: 선 1, 원 2'}
                      className={`w-full px-2 py-1 border text-[11px] ${ui.input}`}
                      style={{ borderRadius: '4px' }}
                    />
                  </div>

                  {/* Polyline Mode: 선 (직선) vs 원호 (곡선) */}
                  {selectedObj.type === 'polyline' && (
                    <div className="space-y-1">
                      <span className={`text-[10px] block ${ui.textSecondary}`}>폴리라인 형태</span>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateObject(selectedObj.id, { smooth: false })}
                          className={`py-1 border text-[10px] font-medium ${
                            !selectedObj.smooth ? ui.buttonActive : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          선 (직선 연결)
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateObject(selectedObj.id, { smooth: true })}
                          className={`py-1 border text-[10px] font-medium ${
                            selectedObj.smooth ? ui.buttonActive : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          원호 (부드러운 곡선)
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Circle Properties: Interior Fill + Eyepiece/Finder FOV Link */}
                  {selectedObj.type === 'circle' && (
                    <div className={`space-y-2 p-2 border ${ui.panelMuted} ${ui.border}`} style={{ borderRadius: '5px' }}>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={ui.textSecondary}>현재 원 크기</span>
                        <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                          R {formatAngularSeparation(getCircleRadiusDeg(selectedObj))} · Ø{' '}
                          {formatAngularSeparation(getCircleRadiusDeg(selectedObj) * 2)}
                        </span>
                      </div>

                      <label className="flex items-center justify-between cursor-pointer text-[10px]">
                        <span className={ui.textSecondary}>내부 채우기</span>
                        <input
                          type="checkbox"
                          checked={(selectedObj.fillAlpha ?? 0) > 0}
                          onChange={(e) =>
                            onUpdateObject(selectedObj.id, {
                              fillAlpha: e.target.checked
                                ? Math.max(0.08, store.settings.defaultFillAlpha || 0.12)
                                : 0,
                            })
                          }
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>

                      {(selectedObj.fillAlpha ?? 0) > 0 && (
                        <div>
                          <div className="flex items-center justify-between text-[10px]">
                            <span className={ui.textMuted}>채우기 투명도</span>
                            <span className={`font-mono ${ui.textPrimary}`}>
                              {Math.round((selectedObj.fillAlpha ?? 0) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.02}
                            max={0.45}
                            step={0.01}
                            value={selectedObj.fillAlpha ?? 0.12}
                            onChange={(e) =>
                              onUpdateObject(selectedObj.id, { fillAlpha: Number(e.target.value) })
                            }
                            className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                          />
                        </div>
                      )}

                      <div className={`pt-1.5 border-t space-y-1 ${ui.divider}`}>
                        <span className={`text-[9.5px] block ${ui.textMuted}`}>
                          광학 시야 크기로 원 크기 맞추기
                        </span>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateObject(selectedObj.id, {
                                radiusDeg: Math.max(0.02, optics.eyepieceFovDeg / 2),
                              })
                            }
                            className={`py-1 px-1.5 border text-[9.5px] font-mono ${ui.buttonIdle}`}
                            style={{ borderRadius: '4px' }}
                          >
                            아이피스 Ø{optics.eyepieceFovDeg.toFixed(2)}°
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateObject(selectedObj.id, {
                                radiusDeg: Math.max(0.1, finderFovDeg / 2),
                              })
                            }
                            className={`py-1 px-1.5 border text-[9.5px] font-mono ${ui.buttonIdle}`}
                            style={{ borderRadius: '4px' }}
                          >
                            파인더 Ø{finderFovDeg.toFixed(2)}°
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Polygon Interior Fill */}
                  {selectedObj.type === 'polygon' && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={ui.textSecondary}>내부 채우기 투명도</span>
                        <span className={`font-mono ${ui.textPrimary}`}>
                          {Math.round((selectedObj.fillAlpha ?? 0.08) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.45}
                        step={0.02}
                        value={selectedObj.fillAlpha ?? 0.08}
                        onChange={(e) =>
                          onUpdateObject(selectedObj.id, { fillAlpha: Number(e.target.value) })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </div>
                  )}

                  {/* Circle Linked Optical Title & 8-Direction Position */}
                  {selectedObj.type === 'circle' && (
                    <div className={`pt-2 border-t space-y-1.5 ${ui.divider}`}>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span className={`text-[10px] ${ui.textSecondary}`}>
                          시야 연동 제목 표시
                        </span>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedObj.linkedTitle)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              const diam = getCircleRadiusDeg(selectedObj) * 2;
                              onUpdateObject(selectedObj.id, {
                                linkedTitle: formatLinkedReticleTitle('finder', diam),
                                linkedTitleDirection:
                                  selectedObj.linkedTitleDirection ??
                                  optics.reticleLabelDirection ??
                                  'ne',
                              });
                            } else {
                              onUpdateObject(selectedObj.id, { linkedTitle: undefined });
                            }
                          }}
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                      {selectedObj.linkedTitle && (
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={selectedObj.linkedTitle}
                            onChange={(e) =>
                              onUpdateObject(selectedObj.id, { linkedTitle: e.target.value })
                            }
                            placeholder="예: 파인더(7°)"
                            className={`w-full px-2 py-1 border text-[10.5px] ${ui.input}`}
                            style={{ borderRadius: '4px' }}
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-[10px] ${ui.textSecondary}`}>제목 위치</span>
                            <div className="grid grid-cols-3 gap-0.5 w-[78px]">
                              {LABEL_DIRECTION_GRID.map((cell, idx) =>
                                cell ? (
                                  <button
                                    key={cell.dir}
                                    type="button"
                                    title={cell.title}
                                    onClick={() =>
                                      onUpdateObject(selectedObj.id, {
                                        linkedTitleDirection: cell.dir,
                                      })
                                    }
                                    className={`h-5 border text-[10px] leading-none flex items-center justify-center ${
                                      (selectedObj.linkedTitleDirection ?? 'ne') === cell.dir
                                        ? ui.buttonActive
                                        : ui.buttonIdle
                                    }`}
                                    style={{ borderRadius: '3px' }}
                                  >
                                    {cell.glyph}
                                  </button>
                                ) : (
                                  <div
                                    key={`center-${idx}`}
                                    className={`h-5 flex items-center justify-center text-[9px] ${ui.textMuted}`}
                                  >
                                    ○
                                  </div>
                                )
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Arrow Start/End Arrowheads & Extension Multiplier */}
                  {selectedObj.type === 'arrow' && (
                    <div
                      className={`p-2 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                      style={{ borderRadius: '5px' }}
                    >
                      <div className="space-y-1">
                        <span className={`text-[10px] block font-medium ${ui.textSecondary}`}>
                          화살표 방향 설정
                        </span>
                        <div className="grid grid-cols-4 gap-1">
                          {ARROW_HEAD_PRESETS.map((preset) => {
                            const isActive =
                              Boolean(selectedObj.arrowStart) === preset.start &&
                              (selectedObj.arrowEnd !== false) === preset.end;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                title={preset.title}
                                onClick={() =>
                                  onUpdateObject(selectedObj.id, {
                                    arrowStart: preset.start,
                                    arrowEnd: preset.end,
                                  })
                                }
                                className={`py-1 border text-[11px] font-semibold ${
                                  isActive ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '4px' }}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          <label className="flex items-center justify-between cursor-pointer text-[10px]">
                            <span className={ui.textSecondary}>시작점 화살표</span>
                            <input
                              type="checkbox"
                              checked={Boolean(selectedObj.arrowStart)}
                              onChange={(e) =>
                                onUpdateObject(selectedObj.id, { arrowStart: e.target.checked })
                              }
                              className={`w-3.5 h-3.5 ${accentRangeCls}`}
                            />
                          </label>
                          <label className="flex items-center justify-between cursor-pointer text-[10px]">
                            <span className={ui.textSecondary}>끝점 화살표</span>
                            <input
                              type="checkbox"
                              checked={selectedObj.arrowEnd !== false}
                              onChange={(e) =>
                                onUpdateObject(selectedObj.id, { arrowEnd: e.target.checked })
                              }
                              className={`w-3.5 h-3.5 ${accentRangeCls}`}
                            />
                          </label>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>방향 연장 배수 (1×~5×)</span>
                          <span className={`font-mono ${ui.textPrimary}`}>
                            {(selectedObj.extensionFactor ?? 1).toFixed(1)}×
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={5}
                          step={0.5}
                          value={selectedObj.extensionFactor ?? 1}
                          onChange={(e) =>
                            onUpdateObject(selectedObj.id, {
                              extensionFactor: Number(e.target.value),
                            })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Equal Division Line Controls */}
                  {selectedObj.type === 'divider' && (
                    <div
                      className={`p-2 border space-y-2 ${ui.panelMuted} ${ui.border}`}
                      style={{ borderRadius: '5px' }}
                    >
                      {(() => {
                        const divVal = Math.max(
                          DIVISION_MIN,
                          Math.min(DIVISION_MAX, Math.round(selectedObj.divisionCount ?? 4))
                        );
                        return (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className={`font-medium ${ui.textSecondary}`}>등분 수 (N등분)</span>
                              <span className={`font-mono tabular-nums font-semibold ${ui.textPrimary}`}>
                                {divVal}등분
                              </span>
                            </div>
                            <input
                              type="range"
                              min={DIVISION_MIN}
                              max={DIVISION_MAX}
                              step={1}
                              value={divVal}
                              onChange={(e) =>
                                onUpdateObject(selectedObj.id, {
                                  divisionCount: Number(e.target.value),
                                })
                              }
                              className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                            />
                            <div className="relative h-6 mx-[7px] select-none">
                              {DIVISION_STEPS.map((n) => {
                                const pct =
                                  ((n - DIVISION_MIN) / (DIVISION_MAX - DIVISION_MIN)) * 100;
                                const active = divVal === n;
                                return (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() =>
                                      onUpdateObject(selectedObj.id, { divisionCount: n })
                                    }
                                    style={{ left: `${pct}%` }}
                                    className="absolute top-0 -translate-x-1/2 flex flex-col items-center cursor-pointer group"
                                    title={`${n}등분`}
                                  >
                                    <span
                                      className={`w-px h-1 mb-0.5 transition-colors ${
                                        active ? 'bg-current opacity-90' : 'bg-current opacity-25 group-hover:opacity-60'
                                      }`}
                                    />
                                    <span
                                      className={`px-0.5 min-w-[14px] text-center text-[9px] leading-[13px] font-mono tabular-nums rounded transition-colors ${
                                        active
                                          ? `${ui.buttonActive} font-bold border`
                                          : `${ui.textMuted} group-hover:opacity-100`
                                      }`}
                                    >
                                      {n}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                      <label className="flex items-center justify-between cursor-pointer text-[10px]">
                        <span className={ui.textSecondary}>등분 눈금 번호 표시</span>
                        <input
                          type="checkbox"
                          checked={selectedObj.divisionShowLabels !== false}
                          onChange={(e) =>
                            onUpdateObject(selectedObj.id, {
                              divisionShowLabels: e.target.checked,
                            })
                          }
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                      <label
                        className={`flex items-center justify-between cursor-pointer text-[10px] ${
                          selectedObj.divisionShowLabels === false ? 'opacity-50' : ''
                        }`}
                      >
                        <span className={ui.textSecondary}>눈금 번호 반대로 표시</span>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedObj.divisionReverseLabels)}
                          disabled={selectedObj.divisionShowLabels === false}
                          onChange={(e) =>
                            onUpdateObject(selectedObj.id, {
                              divisionReverseLabels: e.target.checked,
                            })
                          }
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                    </div>
                  )}

                  {/* Text Element: Multiline Content Box + Dedicated Text Opacity */}
                  {selectedObj.type === 'label' && (
                    <div className="space-y-2">
                      <div className="space-y-1">
                        <label className={`text-[10px] block ${ui.textSecondary}`}>
                          텍스트 내용 (관측 메모 · 여러 줄 가능)
                        </label>
                        <textarea
                          rows={3}
                          value={selectedObj.memo ?? ''}
                          onChange={(e) => onUpdateObject(selectedObj.id, { memo: e.target.value })}
                          placeholder={'성도에 표시할 텍스트를 입력하세요.\nEnter로 줄바꿈할 수 있습니다.'}
                          className={`w-full px-2 py-1.5 border text-[10.5px] leading-snug resize-y ${ui.input}`}
                          style={{ borderRadius: '4px' }}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>텍스트 크기</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round(selectedObj.textSize ?? 11)}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={32}
                          step={1}
                          value={selectedObj.textSize ?? 11}
                          onChange={(e) =>
                            onUpdateObject(selectedObj.id, {
                              textSize: Number(e.target.value),
                            })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>텍스트 투명도</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round((selectedObj.textOpacity ?? selectedObj.opacity ?? 0.95) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1.0}
                          step={0.05}
                          value={selectedObj.textOpacity ?? selectedObj.opacity ?? 0.95}
                          onChange={(e) =>
                            onUpdateObject(selectedObj.id, {
                              textOpacity: Number(e.target.value),
                            })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Memo Box ('note'): Multiline auto-wrap content, background color picker, fold toggle */}
                  {selectedObj.type === 'note' && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateObject(selectedObj.id, {
                            noteCollapsed: !selectedObj.noteCollapsed,
                          })
                        }
                        className={`w-full px-2 py-1 border text-[10px] font-medium flex items-center justify-between ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <span className="flex items-center gap-1">
                          {selectedObj.noteCollapsed ? (
                            <ChevronRight className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                          <span>
                            {selectedObj.noteCollapsed
                              ? '접힌 상태 (클릭하여 펼치기)'
                              : '펼친 상태 (상단 클릭 시 접힘)'}
                          </span>
                        </span>
                        <span className={`text-[9px] font-mono ${ui.textMuted}`}>
                          {selectedObj.noteCollapsed ? '펼치기' : '접기'}
                        </span>
                      </button>

                      <p className={`text-[9.5px] leading-snug ${ui.textMuted}`}>
                        성도의 메모상자 본문을 클릭하여 내용을 직접 입력·수정할 수 있습니다.
                      </p>

                      {/* Reference FOV Fit Control (크기 화각 연동) */}
                      <div
                        className={`p-1.5 border space-y-1.5 ${ui.panelMuted} ${ui.border}`}
                        style={{ borderRadius: '5px' }}
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>크기 기준 화각</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {(() => {
                              const parentGrp =
                                store.asterisms.find((g) => g.id === selectedObj.asterismId) ??
                                activeAsterism;
                              const fovRange = parentGrp
                                ? parentGrp.visibleFovRange
                                : selectedObj.visibleFovRange;
                              const fbRef =
                                parentGrp?.savedView?.fsz ??
                                Math.max(0.5, Math.min(15, fovRange[1] * 0.25));
                              const effRef = resolveNoteRefFovDeg(selectedObj, fbRef);
                              const sc = computeNoteBoxScale(selectedObj, view.fsz, fbRef);
                              return `${formatCompactDeg(effRef)} (${sc.toFixed(2)}×)`;
                            })()}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateObject(selectedObj.id, {
                              noteRefFovDeg: Number(
                                Math.max(0.02, Math.min(180, view.fsz)).toFixed(4)
                              ),
                            })
                          }
                          className={`w-full px-2 py-1 border text-[10px] font-medium flex items-center justify-between transition-colors ${ui.buttonActive}`}
                          style={{ borderRadius: '4px' }}
                        >
                          <span>현 화각에 맞추기</span>
                          <span className="font-mono text-[9.5px] opacity-90">
                            {formatCompactDeg(view.fsz)}
                          </span>
                        </button>
                      </div>

                      <div className="space-y-1">
                        <span className={`text-[10px] block ${ui.textSecondary}`}>
                          텍스트 박스 배경색
                        </span>
                        {renderColorPalette(
                          selectedObj.noteBgColor ?? '#1E293B',
                          (hex) => onUpdateObject(selectedObj.id, { noteBgColor: hex }),
                          NOTE_BOX_BG_SWATCHES
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>배경 투명도</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round((selectedObj.noteBgOpacity ?? 0.92) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={1.0}
                          step={0.05}
                          value={selectedObj.noteBgOpacity ?? 0.92}
                          onChange={(e) =>
                            onUpdateObject(selectedObj.id, {
                              noteBgOpacity: Number(e.target.value),
                            })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>텍스트 크기</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round(selectedObj.textSize ?? 11)}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={24}
                          step={1}
                          value={Math.min(24, selectedObj.textSize ?? 11)}
                          onChange={(e) =>
                            onUpdateObject(selectedObj.id, {
                              textSize: Number(e.target.value),
                            })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>상자 너비 (자동 줄바꿈)</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {Math.round(selectedObj.noteWidthPx ?? 185)}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={110}
                          max={340}
                          step={5}
                          value={selectedObj.noteWidthPx ?? 185}
                          onChange={(e) =>
                            onUpdateObject(selectedObj.id, {
                              noteWidthPx: Number(e.target.value),
                            })
                          }
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Stroke Style / Width (up to 10px) / Opacity for non-label/non-note shapes */}
                  {selectedObj.type !== 'label' && selectedObj.type !== 'note' && (
                    <div className={`pt-2 border-t space-y-2 ${ui.divider}`}>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['solid', '실선'],
                            ['dashed', '점선'],
                            ['dashdot', '일점쇄선'],
                          ] as [AsterismLineStyle, string][]
                        ).map(([st, lbl]) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onUpdateObject(selectedObj.id, { lineStyle: st })}
                            className={`py-1 border text-[10px] ${
                              selectedObj.lineStyle === st ? ui.buttonActive : ui.buttonIdle
                            }`}
                            style={{ borderRadius: '4px' }}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="flex items-center justify-between text-[10px]">
                            <span className={ui.textSecondary}>선 두께</span>
                            <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                              {selectedObj.lineWidth.toFixed(1)}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.5}
                            max={10.0}
                            step={0.1}
                            value={selectedObj.lineWidth}
                            onChange={(e) =>
                              onUpdateObject(selectedObj.id, { lineWidth: Number(e.target.value) })
                            }
                            className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[10px]">
                            <span className={ui.textSecondary}>선 투명도</span>
                            <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                              {Math.round(selectedObj.opacity * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={1.0}
                            step={0.05}
                            value={selectedObj.opacity}
                            onChange={(e) =>
                              onUpdateObject(selectedObj.id, { opacity: Number(e.target.value) })
                            }
                            className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Color Swatches + Custom Color Picker */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className={`text-[10px] shrink-0 ${ui.textSecondary}`}>
                      {selectedObj.type === 'note' ? '강조색' : '색상'}
                    </span>
                    {renderColorPalette(selectedObj.color, (hex) =>
                      onUpdateObject(selectedObj.id, { color: hex })
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* POPOVER 1B: DRAWING PROPERTIES ("그리기 속성") */}
          {popover === 'drawing' && (
            <div className="space-y-3">
                  {activeAsterism ? (
                    <div className="space-y-2">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`px-1.5 py-0.5 border text-[9.5px] font-semibold ${
                              theme === 'white'
                                ? 'border-amber-400/70 bg-amber-50 text-amber-800'
                                : theme === 'red'
                                ? 'border-red-800 bg-[#260606] text-red-300'
                                : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                            }`}
                            style={{ borderRadius: '4px' }}
                          >
                            {getAsterismCategoryLabel(activeAsterism.category)} · 도형 {activeAsterismShapes.length}개
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onFocusAsterismGroup(activeAsterism)}
                              title="이 그리기 위치·시야로 바로가기"
                              className={`p-1 border ${ui.buttonIdle}`}
                              style={{ borderRadius: '4px' }}
                            >
                              <Navigation className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setBackupOpen(true)}
                              title="그리기 백업관리 (개별/전체 JSON 백업 및 불러오기)"
                              className={`p-1 border ${ui.buttonIdle}`}
                              style={{ borderRadius: '4px' }}
                            >
                              <Download className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Asterism Name (NOT rendered on chart) */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <label className={`text-[10px] ${ui.textSecondary}`}>그리기 이름</label>
                          <span className={`text-[9px] ${ui.textMuted}`}>성도에 미표시</span>
                        </div>
                        <input
                          type="text"
                          value={activeAsterism.name}
                          onChange={(e) =>
                            onUpdateAsterismGroup(activeAsterism.id, { name: e.target.value })
                          }
                          placeholder="예: 약혼반지, M45 별 사슬"
                          className={`w-full px-2 py-1 border text-[11px] ${ui.input}`}
                          style={{ borderRadius: '4px' }}
                        />
                      </div>

                      {/* Classification Selector (성군 / 호핑 / 스타체인 / 기타) */}
                      <div className="space-y-1">
                        <label className={`text-[10px] block ${ui.textSecondary}`}>분류</label>
                        <div className="grid grid-cols-4 gap-1">
                          {ASTERISM_CATEGORIES.map((cat) => {
                            const active =
                              normalizeAsterismCategory(activeAsterism.category) === cat.id;
                            return (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() =>
                                  onUpdateAsterismGroup(activeAsterism.id, { category: cat.id })
                                }
                                className={`py-1 px-1 border text-[10px] font-medium text-center transition-colors cursor-pointer ${
                                  active ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '4px' }}
                              >
                                {cat.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Layer Selector ABOVE Observation Memo + Apply View Button underneath */}
                      <div className="space-y-1.5">
                        <label className={`text-[10px] block ${ui.textSecondary}`}>
                          레이어 (그룹)
                        </label>
                        <select
                          value={activeAsterism.layerId}
                          onChange={(e) =>
                            onUpdateAsterismGroup(activeAsterism.id, { layerId: e.target.value })
                          }
                          className={`w-full px-2 py-1 border text-[10.5px] ${ui.input}`}
                          style={{ borderRadius: '4px' }}
                        >
                          {store.layers.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                        </select>

                        {/* Save Current Position & FOV Button directly beneath Layer */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onSaveAsterismGroupView(activeAsterism.id);
                              setNotice('현재 성도 위치와 시야각을 저장했습니다.');
                            }}
                            className={`flex-1 py-1 px-2 border text-[10px] font-medium flex items-center justify-center gap-1 ${ui.buttonActive}`}
                            style={{ borderRadius: '4px' }}
                            title="현재 성도 중심 좌표와 시야각을 저장하여 바로가기 시 그대로 이동합니다"
                          >
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>위치·시야 적용</span>
                          </button>
                          {activeAsterism.savedView && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateAsterismGroup(activeAsterism.id, { savedView: undefined })
                              }
                              title="저장된 위치·시야 초기화"
                              className={`px-1.5 py-1 border text-[9.5px] ${ui.buttonIdle}`}
                              style={{ borderRadius: '4px' }}
                            >
                              초기화
                            </button>
                          )}
                        </div>
                        {activeAsterism.savedView && (
                          <div
                            className={`text-[9.5px] font-mono tabular-nums px-1.5 py-1 border ${ui.panelMuted} ${ui.border} ${ui.textSecondary}`}
                            style={{ borderRadius: '4px' }}
                          >
                            저장 시야: {formatShortRa(activeAsterism.savedView.raDeg)}{' '}
                            {formatShortDec(activeAsterism.savedView.decDeg)} ·{' '}
                            {activeAsterism.savedView.fsz.toFixed(2)}°
                          </div>
                        )}
                      </div>

                      {/* Observation Memo (Multiline Textarea) */}
                      <div className="space-y-1">
                        <label className={`text-[10px] block ${ui.textSecondary}`}>
                          관측 메모 (여러 줄)
                        </label>
                        <textarea
                          rows={3}
                          value={activeAsterism.memo ?? ''}
                          onChange={(e) =>
                            onUpdateAsterismGroup(activeAsterism.id, { memo: e.target.value })
                          }
                          placeholder={'관측 포인트나 호핑 안내를 여러 줄로 기록하세요.'}
                          className={`w-full px-2 py-1.5 border text-[10.5px] leading-snug resize-y ${ui.input}`}
                          style={{ borderRadius: '4px' }}
                        />
                      </div>

                      {/* Recommended Magnification (Line-broken cleanly) */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <label className={`text-[10px] ${ui.textSecondary}`}>권장 배율</label>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateAsterismGroup(activeAsterism.id, {
                                eyepieceTag: currentEyepieceTag,
                              })
                            }
                            title={`현재 장비(${currentEyepieceTag}) 자동 입력`}
                            className={`px-1.5 py-0.5 border text-[9.5px] ${ui.buttonIdle}`}
                            style={{ borderRadius: '4px' }}
                          >
                            현재장비 적용
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={activeAsterism.eyepieceTag ?? ''}
                          onChange={(e) =>
                            onUpdateAsterismGroup(activeAsterism.id, {
                              eyepieceTag: e.target.value,
                            })
                          }
                          placeholder={'예: 30mm 82° · 50×\n저배율 광시야 권장'}
                          className={`w-full px-2 py-1 border text-[10.5px] leading-snug resize-y ${ui.input}`}
                          style={{ borderRadius: '4px' }}
                        />
                      </div>

                      {/* Display FOV Range ("표시 시야각") */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textSecondary}>표시 시야각</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {activeAsterism.visibleFovRange[0]}° ~{' '}
                            {activeAsterism.visibleFovRange[1]}°
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className={`text-[9.5px] ${ui.textMuted}`}>
                            최소 시야각(°)
                            <input
                              type="number"
                              min={0.02}
                              max={180}
                              step={0.05}
                              value={activeAsterism.visibleFovRange[0]}
                              onChange={(e) => {
                                const minV = Math.max(0.02, Number(e.target.value) || 0.05);
                                onUpdateAsterismGroup(activeAsterism.id, {
                                  visibleFovRange: [
                                    minV,
                                    Math.max(minV, activeAsterism.visibleFovRange[1]),
                                  ],
                                });
                              }}
                              className={`w-full mt-0.5 px-1.5 py-0.5 border font-mono text-[10px] ${ui.input}`}
                              style={{ borderRadius: '4px' }}
                            />
                          </label>
                          <label className={`text-[9.5px] ${ui.textMuted}`}>
                            최대 시야각(°)
                            <input
                              type="number"
                              min={0.05}
                              max={180}
                              step={0.5}
                              value={activeAsterism.visibleFovRange[1]}
                              onChange={(e) => {
                                const maxV = Math.max(
                                  activeAsterism.visibleFovRange[0],
                                  Number(e.target.value) || 15
                                );
                                onUpdateAsterismGroup(activeAsterism.id, {
                                  visibleFovRange: [activeAsterism.visibleFovRange[0], maxV],
                                });
                              }}
                              className={`w-full mt-0.5 px-1.5 py-0.5 border font-mono text-[10px] ${ui.input}`}
                              style={{ borderRadius: '4px' }}
                            />
                          </label>
                        </div>
                        <div className="grid grid-cols-4 gap-1 pt-0.5">
                          {FOV_PRESETS.map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() =>
                                onUpdateAsterismGroup(activeAsterism.id, {
                                  visibleFovRange: [p.range[0], p.range[1]],
                                })
                              }
                              className={`py-0.5 border text-[9px] ${ui.buttonIdle}`}
                              style={{ borderRadius: '4px' }}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`p-2.5 border text-center ${ui.panelMuted} ${ui.border}`}
                      style={{ borderRadius: '6px' }}
                    >
                      <p className={`text-[10px] leading-snug break-keep ${ui.textSecondary}`}>
                        현재 선택된 그리기가 없습니다. 오른쪽 그리기 패널에서 그리기를 선택하거나 성도의 항성을 클릭해 시작하세요.
                      </p>
                    </div>
                  )}

                  {/* Tool-specific & Default Drawing Style Settings */}
                  <div
                    className={`p-2.5 border space-y-2 ${
                      theme === 'white'
                        ? 'bg-sky-50/90 border-sky-200'
                        : theme === 'red'
                        ? 'bg-[#1D0404] border-[#5A1414]'
                        : 'bg-[#0B2030]/90 border-[#1C4866]'
                    }`}
                    style={{ borderRadius: '6px' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`text-[10.5px] font-semibold ${
                          theme === 'white'
                            ? 'text-sky-900'
                            : theme === 'red'
                            ? 'text-[#FCA5A5]'
                            : 'text-cyan-300'
                        }`}
                      >
                        새 도형 기본 그리기 속성
                      </div>
                      <button
                        type="button"
                        disabled={!activeAsterism || activeAsterismShapes.length === 0}
                        onClick={() => {
                          if (!activeAsterism) return;
                          onApplyDefaultsToAsterismGroup(activeAsterism.id);
                          setNotice(
                            `‘${activeAsterism.name}’ 도형 ${activeAsterismShapes.length}개에 일괄 적용했습니다.`
                          );
                        }}
                        title="현재 그리기의 모든 도형에 선 두께·선 투명도·텍스트 크기·텍스트 투명도를 일괄 적용"
                        className={`px-2 py-0.5 border text-[9.5px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          !activeAsterism || activeAsterismShapes.length === 0
                            ? `${ui.buttonIdle} opacity-45 cursor-not-allowed`
                            : ui.buttonActive
                        }`}
                        style={{ borderRadius: '4px' }}
                      >
                        적용
                      </button>
                    </div>

                    {/* Polyline Mode Default: 선 vs 원호 */}
                    <div className="space-y-1">
                      <span className={`text-[9.5px] block ${ui.textMuted}`}>
                        폴리라인 모드
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ defaultSmooth: false })}
                          className={`py-1 border text-[10px] font-medium ${
                            !store.settings.defaultSmooth ? ui.buttonActive : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          선 (직선)
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ defaultSmooth: true })}
                          className={`py-1 border text-[10px] font-medium ${
                            store.settings.defaultSmooth ? ui.buttonActive : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          원호 (곡선)
                        </button>
                      </div>
                    </div>

                    {/* Circle Properties Default: Interior Fill + Eyepiece / Finder FOV Link */}
                    <div
                      className={`p-2 border space-y-1.5 ${ui.panelMuted} ${ui.border}`}
                      style={{ borderRadius: '5px' }}
                    >
                      <div className={`text-[10px] font-semibold ${ui.textPrimary}`}>
                        원 그리기 속성
                      </div>
                      <label className="flex items-center justify-between cursor-pointer text-[10px]">
                        <span className={ui.textSecondary}>원 내부 채우기</span>
                        <input
                          type="checkbox"
                          checked={store.settings.defaultCircleFillEnabled}
                          onChange={(e) =>
                            onUpdateSettings({ defaultCircleFillEnabled: e.target.checked })
                          }
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                      {store.settings.defaultCircleFillEnabled && (
                        <div>
                          <div className="flex items-center justify-between text-[9.5px]">
                            <span className={ui.textMuted}>채우기 투명도</span>
                            <span className={`font-mono ${ui.textPrimary}`}>
                              {Math.round(store.settings.defaultFillAlpha * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.02}
                            max={0.45}
                            step={0.01}
                            value={store.settings.defaultFillAlpha}
                            onChange={(e) =>
                              onUpdateSettings({ defaultFillAlpha: Number(e.target.value) })
                            }
                            className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                          />
                        </div>
                      )}
                      <label className="flex items-center justify-between cursor-pointer text-[10px] pt-0.5">
                        <span className={ui.textSecondary}>
                          아이피스 시야 연동 (Ø{optics.eyepieceFovDeg.toFixed(2)}°)
                        </span>
                        <input
                          type="checkbox"
                          checked={store.settings.circleLinkEyepiece}
                          onChange={(e) => handleToggleCircleLinkEyepiece(e.target.checked)}
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer text-[10px]">
                        <span className={ui.textSecondary}>
                          파인더 시야 연동 (Ø{finderFovDeg.toFixed(2)}°)
                        </span>
                        <input
                          type="checkbox"
                          checked={store.settings.circleLinkFinder}
                          onChange={(e) => handleToggleCircleLinkFinder(e.target.checked)}
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                      {(store.settings.circleLinkEyepiece || store.settings.circleLinkFinder) && (
                        <p className={`text-[9px] leading-snug break-keep ${ui.accentText}`}>
                          원 도구 활성화 후 성도를 클릭하면 시야 크기의 원이 즉시 그려집니다.
                        </p>
                      )}
                    </div>

                    {/* Line Style */}
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['solid', '실선'],
                          ['dashed', '점선'],
                          ['dashdot', '일점쇄선'],
                        ] as [AsterismLineStyle, string][]
                      ).map(([st, lbl]) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => onUpdateSettings({ defaultLineStyle: st })}
                          className={`py-1 border text-[10px] ${
                            store.settings.defaultLineStyle === st
                              ? ui.buttonActive
                              : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    {/* Color Swatches + Custom Color Picker */}
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[10px] shrink-0 ${ui.textMuted}`}>기본 색상</span>
                      {renderColorPalette(store.settings.defaultColor, (hex) =>
                        onUpdateSettings({ defaultColor: hex })
                      )}
                    </div>

                    {/* Line Width up to 10.0px */}
                    <div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={ui.textMuted}>선 두께</span>
                        <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                          {store.settings.defaultLineWidth.toFixed(1)}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={10.0}
                        step={0.1}
                        value={store.settings.defaultLineWidth}
                        onChange={(e) =>
                          onUpdateSettings({ defaultLineWidth: Number(e.target.value) })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </div>

                    {/* Line Opacity */}
                    <div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={ui.textMuted}>선 투명도</span>
                        <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                          {Math.round(store.settings.defaultOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1.0}
                        step={0.05}
                        value={store.settings.defaultOpacity}
                        onChange={(e) =>
                          onUpdateSettings({ defaultOpacity: Number(e.target.value) })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </div>

                    {/* Text Size */}
                    <div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={ui.textMuted}>텍스트 크기</span>
                        <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                          {Math.round(store.settings.defaultTextSize)}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={8}
                        max={32}
                        step={1}
                        value={store.settings.defaultTextSize}
                        onChange={(e) =>
                          onUpdateSettings({ defaultTextSize: Number(e.target.value) })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </div>

                    {/* Dedicated Text Opacity */}
                    <div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={ui.textMuted}>텍스트 투명도</span>
                        <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                          {Math.round(store.settings.defaultTextOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1.0}
                        step={0.05}
                        value={store.settings.defaultTextOpacity}
                        onChange={(e) =>
                          onUpdateSettings({ defaultTextOpacity: Number(e.target.value) })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </div>
                  </div>

                  {/* Magnetic Snap Settings */}
                  <div className={`pt-2 border-t space-y-1.5 ${ui.divider}`}>
                    <div className={`text-[10px] font-semibold ${ui.textSecondary}`}>
                      별 자석 스냅 설정
                    </div>
                      <label className="flex items-center justify-between cursor-pointer text-[10px]">
                        <span className={ui.textMuted}>항성·DSO 자동 스냅</span>
                        <input
                          type="checkbox"
                          checked={store.settings.snapEnabled}
                          onChange={(e) => onUpdateSettings({ snapEnabled: e.target.checked })}
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer text-[10px]">
                        <span className={ui.textMuted}>빈 공간 자유 좌표 허용</span>
                        <input
                          type="checkbox"
                          checked={store.settings.allowFreeSpace}
                          onChange={(e) => onUpdateSettings({ allowFreeSpace: e.target.checked })}
                          className={`w-3.5 h-3.5 ${accentRangeCls}`}
                        />
                      </label>
                      <div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textMuted}>스냅 반경 / 한계 등급</span>
                          <span className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {store.settings.snapRadiusPx}px · ≤{store.settings.snapMaxMag.toFixed(1)}m
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 mt-1">
                          <input
                            type="range"
                            min={8}
                            max={36}
                            step={2}
                            value={store.settings.snapRadiusPx}
                            onChange={(e) =>
                              onUpdateSettings({ snapRadiusPx: Number(e.target.value) })
                            }
                            className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                          />
                          <input
                            type="range"
                            min={4.0}
                            max={14.0}
                            step={0.5}
                            value={store.settings.snapMaxMag}
                            onChange={(e) =>
                              onUpdateSettings({ snapMaxMag: Number(e.target.value) })
                            }
                            className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                          />
                        </div>
                      </div>
                    </div>
            </div>
          )}

          {/* POPOVER 2: ACTIVE ASTERISM LAYER MANAGER (ONLY CURRENT WORKING ASTERISM!) */}
          {popover === 'layers' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-1.5">
                <span className={`text-[10.5px] ${ui.textSecondary}`}>현재 제작중인 그리기</span>
                <button
                  type="button"
                  onClick={triggerNewAsterism}
                  className={`px-2.5 py-1.5 border text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                    theme === 'white'
                      ? 'bg-emerald-600 border-emerald-700 text-white hover:bg-emerald-700'
                      : theme === 'red'
                      ? 'bg-[#3D080A] border-[#FF5C5C] text-[#FFD4D4] hover:bg-[#520B0E]'
                      : 'bg-emerald-500/22 border-emerald-400/80 text-emerald-200 hover:bg-emerald-500/32'
                  }`}
                  style={{ borderRadius: '5px' }}
                >
                  <Plus
                    className={`w-3.5 h-3.5 shrink-0 ${
                      theme === 'white'
                        ? 'text-white'
                        : theme === 'red'
                        ? 'text-[#FF8585]'
                        : 'text-emerald-300'
                    }`}
                    strokeWidth={2.5}
                  />
                  <span>새 그리기</span>
                </button>
              </div>

              {activeAsterism ? (
                <div
                  className={`border overflow-hidden ${ui.border}`}
                  style={{ borderRadius: '6px' }}
                >
                  {/* Active Asterism Header (Amber tinted) */}
                  <div
                    className={`px-2 py-1.5 flex items-center gap-1.5 ${
                      theme === 'white'
                        ? 'bg-amber-50/90'
                        : theme === 'red'
                        ? 'bg-[#260606]'
                        : 'bg-amber-500/12'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleAsterismGroupVisible(activeAsterism.id)}
                      title={activeAsterism.visible ? '그리기 숨기기' : '그리기 표시'}
                      className={`p-0.5 shrink-0 ${
                        activeAsterism.visible ? ui.accentText : ui.textMuted
                      }`}
                    >
                      {activeAsterism.visible ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 opacity-50" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSetActiveAsterism(activeAsterism.id);
                        onSelectObject(null);
                        onChangePopover('drawing');
                      }}
                      title="클릭하여 그리기 속성 편집"
                      className="min-w-0 flex-1 text-left rounded px-1 -mx-1 py-0.5 transition-colors hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      <div className={`text-[11px] font-semibold truncate ${ui.textPrimary}`}>
                        {activeAsterism.name}
                      </div>
                      <div className={`text-[9px] truncate ${ui.textMuted}`}>
                        그룹: {activeAsterismLayer?.name ?? '기본'} · 표시 시야각{' '}
                        {activeAsterism.visibleFovRange[0]}°~{activeAsterism.visibleFovRange[1]}°
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onFocusAsterismGroup(activeAsterism)}
                      title="이 그리기 위치·시야로 바로가기"
                      className={`p-1 border shrink-0 ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <Navigation className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAsterismGroup(activeAsterism.id)}
                      title="현재 그리기 삭제"
                      className={`p-1 ${ui.textMuted} hover:text-red-400 shrink-0`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Child Shapes of Current Working Asterism ONLY (NO quick-jump icon on shapes!) */}
                  <div className={`border-t divide-y ${ui.divider}`}>
                    {activeAsterismShapes.length === 0 ? (
                      <div className={`px-2.5 py-3 text-center text-[10px] ${ui.textMuted}`}>
                        도형 도구를 선택해 성도에 도형을 추가하세요.
                      </div>
                    ) : (
                      activeAsterismShapes.map((obj) => {
                        const isSel = obj.id === selectedObjectId;
                        return (
                          <div
                            key={obj.id}
                            className={`px-2 py-1.5 flex items-center gap-1.5 text-[10px] transition-colors ${
                              isSel
                                ? theme === 'white'
                                  ? 'bg-sky-100/90'
                                  : theme === 'red'
                                  ? 'bg-red-950/50'
                                  : 'bg-cyan-500/20'
                                : theme === 'white'
                                ? 'bg-sky-50/40 hover:bg-sky-50'
                                : theme === 'red'
                                ? 'bg-[#140303] hover:bg-[#1E0505]'
                                : 'bg-slate-900/40 hover:bg-slate-800/50'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                theme === 'white' ? 'border border-slate-400/70' : ''
                              }`}
                              style={{
                                backgroundColor: theme === 'red' ? '#EF4444' : obj.color,
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onSelectObject(obj.id);
                                onChangePopover('props');
                              }}
                              className="flex-1 text-left min-w-0 flex items-center gap-1.5"
                              title="클릭하여 도형 선택 및 속성 편집"
                            >
                              <span
                                className={`px-1 py-[0.5px] border text-[8.5px] shrink-0 ${ui.border} ${ui.textMuted}`}
                                style={{ borderRadius: '3px' }}
                              >
                                {getShapeTypeLabel(obj)}
                              </span>
                              <span className={`truncate font-medium ${ui.textPrimary}`}>
                                {obj.label || '(이름 없음)'}
                              </span>
                            </button>
                            <span className={`font-mono text-[9px] tabular-nums shrink-0 ${ui.textMuted}`}>
                              {obj.type === 'circle'
                                ? `Ø${formatAngularSeparation(getCircleRadiusDeg(obj) * 2)}`
                                : obj.type === 'label'
                                ? '텍스트'
                                : obj.type === 'note'
                                ? obj.noteCollapsed
                                  ? '메모(접힘)'
                                  : '메모'
                                : `${obj.vertices.length}점`}
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteObject(obj.id)}
                              title="도형 삭제"
                              className={`p-0.5 ${ui.textMuted} hover:text-red-400 shrink-0`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                <div
                  className={`p-3 border text-center space-y-2 ${ui.panelMuted} ${ui.border}`}
                  style={{ borderRadius: '6px' }}
                >
                  <p className={`text-[10px] leading-snug break-keep ${ui.textMuted}`}>
                    현재 제작중인 그리기가 없습니다. 성도의 항성을 클릭하거나 새 그리기를 만들어 시작하세요.
                  </p>
                  <button
                    type="button"
                    onClick={triggerNewAsterism}
                    className={`w-full py-1.5 border text-[10px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      theme === 'white'
                        ? 'bg-emerald-600 border-emerald-700 text-white hover:bg-emerald-700'
                        : theme === 'red'
                        ? 'bg-[#3D080A] border-[#FF5C5C] text-[#FFD4D4] hover:bg-[#520B0E]'
                        : 'bg-emerald-500/22 border-emerald-400/80 text-emerald-200 hover:bg-emerald-500/32'
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    <Plus className="w-3 h-3" strokeWidth={2.5} />
                    <span>새 그리기 시작</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Individual / Full Backup Modal ("성군 백업관리") */}
      {backupOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={() => setBackupOpen(false)}
        >
          <div
            className={`w-full max-w-md border p-4 space-y-3 text-xs shadow-xl ${ui.panel}`}
            style={{ borderRadius: '8px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center justify-between pb-2 border-b ${ui.divider}`}>
              <div className="flex items-center gap-1.5">
                <Download className={`w-4 h-4 ${ui.accentText}`} />
                <h3 className={`font-semibold text-sm ${ui.textPrimary}`}>그리기 백업관리</h3>
              </div>
              <button
                type="button"
                onClick={() => setBackupOpen(false)}
                aria-label="백업 모달 닫기"
                className={`p-1 border ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Individual & Full JSON Backup / Import */}
            <div className="space-y-1.5">
              <div className={`text-[11px] font-semibold ${ui.textSecondary}`}>
                JSON 백업 파일 ({store.layers.length}그룹 · {store.asterisms.length}그리기 ·{' '}
                {store.objects.length}도형)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!activeAsterism}
                  onClick={() => {
                    if (activeAsterism) {
                      downloadSingleAsterismJson(store, activeAsterism.id);
                      setNotice(`‘${activeAsterism.name}’ 개별 백업 완료`);
                    }
                  }}
                  className={`py-1.5 px-2.5 border font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    !activeAsterism
                      ? `${ui.buttonSave} opacity-45 cursor-not-allowed`
                      : `${ui.buttonSave} cursor-pointer`
                  }`}
                  style={{ borderRadius: '5px' }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>개별 그리기 백업</span>
                </button>
                <button
                  type="button"
                  disabled={store.asterisms.length === 0}
                  onClick={() => downloadAsterismsJson(store)}
                  className={`py-1.5 px-2.5 border font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    store.asterisms.length === 0
                      ? `${ui.buttonSave} opacity-45 cursor-not-allowed`
                      : `${ui.buttonSave} cursor-pointer`
                  }`}
                  style={{ borderRadius: '5px' }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>전체 그리기 백업</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className={`w-full py-1.5 px-2.5 border font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${ui.buttonLoad}`}
                style={{ borderRadius: '5px' }}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>JSON 백업 불러오기 (개별 / 전체)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
