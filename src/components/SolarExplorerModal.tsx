import React, { useEffect } from 'react';
import { Crosshair, X } from 'lucide-react';
import { CatalogSnapshot } from '../data/catalogLoader';
import { ObserverConfig, ThemeMode } from '../types/astronomy';
import { getUiTheme } from '../utils/themeClasses';
import { IceGiantSimulatorPanel } from './IceGiantSimulatorPanel';
import { InferiorPlanetSimulatorPanel } from './InferiorPlanetSimulatorPanel';
import { JupiterSimulatorPanel } from './JupiterSimulatorPanel';
import { MarsSimulatorPanel } from './MarsSimulatorPanel';
import { SaturnSimulatorPanel } from './SaturnSimulatorPanel';

export type PlanetSimulatorToolId =
  | 'mercury'
  | 'venus'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

export type SolarExploreToolId =
  | 'sun'
  | 'luna100'
  | 'lunarexplorer'
  | PlanetSimulatorToolId;

export interface SolarExploreToolItem {
  id: SolarExploreToolId;
  symbol: string;
  title: string;
  subtitle: string;
  categoryLabel: string;
  planetId?: string;
  keywords: string;
}

export const SOLAR_EXPLORE_TOOLS: readonly SolarExploreToolItem[] = [
  {
    id: 'sun',
    symbol: '☉',
    title: '실시간 태양관측',
    subtitle: 'NASA SDO 실시간 태양 영상 · 흑점 · 우주날씨 & 오로라',
    categoryLabel: '실시간 관측',
    planetId: 'Sun',
    keywords: '태양 sun sdo 흑점 우주날씨 오로라 실시간 태양관측 solar weather',
  },
  {
    id: 'luna100',
    symbol: '☽',
    title: '루나 100 챌린지',
    subtitle: '달 관측 100대 명소 체크리스트 · 오늘 월령 관측 필터 · 장비 화각',
    categoryLabel: '달 관측',
    planetId: 'Moon',
    keywords: '달 moon 루나 100 luna 100 챌린지 challenge 크레이터 월령',
  },
  {
    id: 'lunarexplorer',
    symbol: '☾',
    title: '달 지형 탐색',
    subtitle: 'NASA LRO 2D/3D 달 지도 · 장비 화각 · 광시야 인셋',
    categoryLabel: '달 지도',
    planetId: 'Moon',
    keywords: '달 moon 지형 탐색 lunar explorer lro 지도 크레이터 바다 뤼클',
  },
  {
    id: 'mercury',
    symbol: '☿',
    title: '수성 위상 & 이각 시뮬레이터',
    subtitle: '최대이각 · 위상 · 시직경 변화 · 공전 궤도 & 박명 고도',
    categoryLabel: '내행성 시뮬레이터',
    planetId: 'Mercury',
    keywords: '수성 mercury 내행성 위상 이각 최대이각 시직경 박명 시뮬레이터',
  },
  {
    id: 'venus',
    symbol: '♀',
    title: '금성 위상 & 이각 시뮬레이터',
    subtitle: '위상 · 시직경 6.6배 역전 · 공전 궤도 & 박명 고도',
    categoryLabel: '내행성 시뮬레이터',
    planetId: 'Venus',
    keywords: '금성 venus 내행성 위상 이각 최대이각 시직경 샛별 개밥바라기 박명 시뮬레이터',
  },
  {
    id: 'mars',
    symbol: '♂',
    title: '화성 자전 · 극관 시뮬레이터',
    subtitle: '중앙자오선 경도(CM) · 계절별 극관 · 6대 지형 통과 시간표',
    categoryLabel: '행성 시뮬레이터',
    planetId: 'Mars',
    keywords: '화성 mars 자전 극관 시르티스 알베도 충 중앙자오선 시뮬레이터',
  },
  {
    id: 'jupiter',
    symbol: '♃',
    title: '목성 4대 위성 시뮬레이터',
    subtitle: '갈릴레이 4대 위성 실시간 배치 · 대적점(GRS) · 식/경과 타임라인',
    categoryLabel: '행성 시뮬레이터',
    planetId: 'Jupiter',
    keywords: '목성 jupiter 4대위성 갈릴레이 이오 유로파 가니메데 칼리스토 대적점 시뮬레이터',
  },
  {
    id: 'saturn',
    symbol: '♄',
    title: '토성 고리 & 위성 시뮬레이터',
    subtitle: '실시간 고리 기울기(B) · 카시니 간극 · 5대 위성(+이아페투스)',
    categoryLabel: '행성 시뮬레이터',
    planetId: 'Saturn',
    keywords: '토성 saturn 고리 카시니 타이탄 레아 디오네 테티스 엔셀라두스 위성 시뮬레이터',
  },
  {
    id: 'uranus',
    symbol: '♅',
    title: '천왕성 파인더 · 위성 시뮬레이터',
    subtitle: '98° 자전축 4대 위성 배치 · 실제 성도 파인더 · ±15일 궤적',
    categoryLabel: '얼음거인 파인더',
    planetId: 'Uranus',
    keywords: '천왕성 uranus 파인더 위성 티타니아 오베론 아리엘 움브리엘 시뮬레이터',
  },
  {
    id: 'neptune',
    symbol: '♆',
    title: '해왕성 파인더 · 트리톤 시뮬레이터',
    subtitle: '트리톤 역행 궤도 & 최대이각 일정 · 실제 성도 파인더',
    categoryLabel: '얼음거인 파인더',
    planetId: 'Neptune',
    keywords: '해왕성 neptune 파인더 파이더 트리톤 트리론 triton 위성 시뮬레이터',
  },
] as const;

const PLANET_SIM_META: Record<
  PlanetSimulatorToolId,
  {
    symbol: string;
    title: string;
    subtitle: string;
    ariaLabel: string;
    defaultPlanetId: string;
  }
> = {
  mercury: {
    symbol: '☿',
    title: '수성 (Mercury) · 위상 · 이각 · 공전 궤도 & 박명 시뮬레이터',
    subtitle: '최대이각 일정 · 고정 축척 위상·시직경 비교 · 공전 궤도 미니맵 · 일출/일몰 박명 고도 가이드',
    ariaLabel: '수성 위상과 이각 시뮬레이터',
    defaultPlanetId: 'Mercury',
  },
  venus: {
    symbol: '♀',
    title: '금성 (Venus) · 위상 · 이각 · 시직경 역전 시뮬레이터',
    subtitle: '고정 축척 6.6배 시직경 변화 · 공전 궤도 미니맵 · 일출/일몰 박명 고도 가이드',
    ariaLabel: '금성 위상과 이각 시뮬레이터',
    defaultPlanetId: 'Venus',
  },
  mars: {
    symbol: '♂',
    title: '화성 (Mars) · 자전 · 극관 · 알베도 지형 시뮬레이터',
    subtitle: '중앙자오선 경도(CM) · 계절별 극관 크기 · 6대 핵심 지형 통과 시간표 & 충 카운트다운',
    ariaLabel: '화성 자전 및 극관 시뮬레이터',
    defaultPlanetId: 'Mars',
  },
  jupiter: {
    symbol: '♃',
    title: '목성 (Jupiter) · 4대 갈릴레이 위성 & 대적점 시뮬레이터',
    subtitle: '실시간 4대 위성 배치 · 궤적 그래프 · 경과/영현상/엄폐/식 타임라인',
    ariaLabel: '목성 4대 위성 시뮬레이터',
    defaultPlanetId: 'Jupiter',
  },
  saturn: {
    symbol: '♄',
    title: '토성 (Saturn) · 실시간 고리 기울기 & 주요 5대 위성 시뮬레이터',
    subtitle: '고리 기울기(B) · 카시니 간극 · 5대 위성(+이아페투스) 입체 배치 & 이각 그래프',
    ariaLabel: '토성 고리 및 위성 시뮬레이터',
    defaultPlanetId: 'Saturn',
  },
  uranus: {
    symbol: '♅',
    title: '천왕성 (Uranus) · Star Hopping 파인더 & 4대 위성 시뮬레이터',
    subtitle: '98° 자전축 4대 위성 실시간 배치 · 실제 성도 파인더 · ±15일 이동 궤적',
    ariaLabel: '천왕성 파인더 및 위성 시뮬레이터',
    defaultPlanetId: 'Uranus',
  },
  neptune: {
    symbol: '♆',
    title: '해왕성 (Neptune) · Star Hopping 파인더 & 트리톤 시뮬레이터',
    subtitle: '트리톤 역행 공전 궤도 & 최대이각 일정 · 실제 성도 파인더 · ±15일 이동 궤적',
    ariaLabel: '해왕성 파인더 및 트리톤 시뮬레이터',
    defaultPlanetId: 'Neptune',
  },
};

export interface SolarExplorerModalProps {
  tool: PlanetSimulatorToolId | null;
  onClose: () => void;
  onJumpToPlanetId?: (planetId: string) => void;
  onScrubTime?: (timestampMs: number) => void;
  observer: ObserverConfig;
  catalogs: CatalogSnapshot;
  theme: ThemeMode;
}

export const SolarExplorerModal: React.FC<SolarExplorerModalProps> = ({
  tool,
  onClose,
  onJumpToPlanetId,
  onScrubTime,
  observer,
  catalogs,
  theme,
}) => {
  const ui = getUiTheme(theme);

  useEffect(() => {
    if (!tool) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tool, onClose]);

  if (!tool) return null;

  const meta = PLANET_SIM_META[tool];
  const activePlanetId = meta.defaultPlanetId;
  const activePlanetKo =
    activePlanetId === 'Mercury'
      ? '수성'
      : activePlanetId === 'Venus'
      ? '금성'
      : activePlanetId === 'Mars'
      ? '화성'
      : activePlanetId === 'Jupiter'
      ? '목성'
      : activePlanetId === 'Saturn'
      ? '토성'
      : activePlanetId === 'Uranus'
      ? '천왕성'
      : '해왕성';

  return (
    <div
      className="no-print absolute inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={meta.ariaLabel}
        className="w-[min(1080px,96%)] h-[min(860px,92%)] flex flex-col rounded-xl border shadow-2xl overflow-hidden bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)]"
      >
        {/* Header */}
        <div
          className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-3 shrink-0 bg-[var(--ui-bg-surface)] ${ui.divider}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`font-mono text-base font-bold leading-none shrink-0 ${ui.accentText}`}
              aria-hidden="true"
            >
              {meta.symbol}
            </span>
            <div className="min-w-0">
              <div className={`text-xs sm:text-sm font-bold tracking-tight truncate ${ui.textPrimary}`}>
                {meta.title}
              </div>
              <div className={`text-[10.5px] truncate ${ui.textMuted}`}>{meta.subtitle}</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onJumpToPlanetId && (
              <button
                type="button"
                onClick={() => {
                  onJumpToPlanetId(activePlanetId);
                  onClose();
                }}
                title={`${activePlanetKo} 위치로 성도 이동`}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${ui.buttonIdle}`}
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">성도에서 보기</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              title="닫기 (Esc)"
              aria-label="시뮬레이터 창 닫기"
              className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${ui.buttonIdle}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Simulator Workspace */}
        <div className="flex-1 min-h-0 overflow-y-auto astro-scroll p-3 sm:p-4 text-[11.5px]">
          {(tool === 'mercury' || tool === 'venus') && (
            <InferiorPlanetSimulatorPanel
              key={`solar_exp_${tool}`}
              planetId={tool === 'mercury' ? 'Mercury' : 'Venus'}
              chartTimestampMs={observer.timestampMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              theme={theme}
              expanded={true}
              onToggleExpanded={onClose}
              onApplyToChartTime={onScrubTime}
            />
          )}
          {tool === 'mars' && (
            <MarsSimulatorPanel
              chartTimestampMs={observer.timestampMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              theme={theme}
              expanded={true}
              onToggleExpanded={onClose}
              onApplyToChartTime={onScrubTime}
            />
          )}
          {tool === 'jupiter' && (
            <JupiterSimulatorPanel
              chartTimestampMs={observer.timestampMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              theme={theme}
              expanded={true}
              onToggleExpanded={onClose}
              onApplyToChartTime={onScrubTime}
            />
          )}
          {tool === 'saturn' && (
            <SaturnSimulatorPanel
              chartTimestampMs={observer.timestampMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              theme={theme}
              expanded={true}
              onToggleExpanded={onClose}
              onApplyToChartTime={onScrubTime}
            />
          )}
          {tool === 'uranus' && (
            <IceGiantSimulatorPanel
              key="solar_exp_Uranus"
              planetId="Uranus"
              chartTimestampMs={observer.timestampMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              catalogs={catalogs}
              theme={theme}
              expanded={true}
              onToggleExpanded={onClose}
              onApplyToChartTime={onScrubTime}
            />
          )}
          {tool === 'neptune' && (
            <IceGiantSimulatorPanel
              key="solar_exp_Neptune"
              planetId="Neptune"
              chartTimestampMs={observer.timestampMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              catalogs={catalogs}
              theme={theme}
              expanded={true}
              onToggleExpanded={onClose}
              onApplyToChartTime={onScrubTime}
            />
          )}
        </div>
      </div>
    </div>
  );
};
