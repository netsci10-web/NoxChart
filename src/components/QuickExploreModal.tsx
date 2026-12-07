import React, { useEffect } from 'react';
import { PanelLeftOpen, Search, X } from 'lucide-react';
import { CatalogSnapshot } from '../data/catalogLoader';
import {
  ChartViewState,
  LayerSettings,
  ObserverConfig,
  SelectedItem,
  ThemeMode,
} from '../types/astronomy';
import { getUiTheme } from '../utils/themeClasses';
import { ExplorePanel } from './ExplorePanel';
import { SolarExploreToolId } from './SolarExplorerModal';

interface QuickExploreModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSidebarExplore: () => void;
  theme: ThemeMode;
  view: ChartViewState;
  layers: LayerSettings;
  observer: ObserverConfig;
  catalogs: CatalogSnapshot;
  selected?: SelectedItem | null;
  onChangeView: (updater: (prev: ChartViewState) => ChartViewState) => void;
  onChangeLayers: (updater: (prev: LayerSettings) => LayerSettings) => void;
  onSelect: (item: SelectedItem | null, options?: { forceOpenDetail?: boolean }) => void;
  onUnlockCenter?: () => void;
  onSearchActiveChange?: (active: boolean) => void;
  onOpenCometFilterSettings?: () => void;
  onOpenSolarExploreTool?: (tool: SolarExploreToolId) => void;
}

export const QuickExploreModal: React.FC<QuickExploreModalProps> = ({
  open,
  onClose,
  onOpenSidebarExplore,
  theme,
  view,
  layers,
  observer,
  catalogs,
  selected = null,
  onChangeView,
  onChangeLayers,
  onSelect,
  onUnlockCenter,
  onSearchActiveChange,
  onOpenCometFilterSettings,
  onOpenSolarExploreTool,
}) => {
  const ui = getUiTheme(theme);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print absolute inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="천체 탐색"
        className="w-[min(560px,94%)] h-[min(680px,86%)] flex flex-col rounded-xl border shadow-2xl overflow-hidden bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)]"
      >
        {/* Header */}
        <div
          className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 bg-[var(--ui-bg-surface)] ${ui.divider}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Search className={`w-4 h-4 shrink-0 ${ui.accentText}`} />
            <span className="text-sm font-bold tracking-tight truncate">천체 탐색</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSidebarExplore();
              }}
              title="왼쪽 사이드바 탐색 탭으로 열기"
              className={`px-2 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${ui.buttonIdle}`}
            >
              <PanelLeftOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">사이드바로 열기</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title="닫기 (Esc)"
              aria-label="탐색 창 닫기"
              className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${ui.buttonIdle}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Shared Full-Featured Explore Engine (identical filter stages & sorting to Sidebar Explore) */}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <ExplorePanel
            mode="modal"
            view={view}
            theme={theme}
            layers={layers}
            observer={observer}
            catalogs={catalogs}
            selected={selected}
            onChangeView={onChangeView}
            onChangeLayers={onChangeLayers}
            onSelect={(item) => onSelect(item, { forceOpenDetail: true })}
            onSearchActiveChange={(active) => onSearchActiveChange?.(active)}
            onUnlockCenter={onUnlockCenter}
            onAfterJump={onClose}
            onOpenCometFilterSettings={onOpenCometFilterSettings}
            onOpenSolarExploreTool={onOpenSolarExploreTool}
            autoFocusInput={open}
          />
        </div>

        {/* Footer Hint */}
        <div
          className={`px-3.5 py-1.5 border-t flex items-center justify-between text-[10.5px] shrink-0 bg-[var(--ui-bg-surface)] ${ui.divider} ${ui.textMuted}`}
        >
          <span>Enter: 최상단 결과 이동 · 좌표 입력 지원 (예: 05h 35m -05° 23&apos;)</span>
          <span>ESC 닫기</span>
        </div>
      </div>
    </div>
  );
};
