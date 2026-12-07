import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Compass,
  Crosshair,
  Eye,
  Maximize2,
  Minimize2,
  Sparkles,
} from 'lucide-react';
import { CatalogSnapshot } from '../data/catalogLoader';
import { ThemeMode } from '../types/astronomy';
import {
  computeIceGiantSystem,
  findNextIceGiantOpposition,
  findUpcomingTritonElongations,
  ICE_GIANT_META,
  IceGiantId,
} from '../utils/iceGiantSystem';
import { formatUtTime } from '../utils/jupiterSatellites';
import { checkPlanetEventObservability } from '../utils/planetEventVisibility';
import { computeBodySkyTrack, queryFieldStars, starBvToHex } from '../utils/smallBodySim';
import { usePlanetPhotoDisc } from '../utils/planetTextureRenderer';
import { getUiTheme } from '../utils/themeClasses';
import { OpticalOrientation } from './JupiterSimulatorPanel';
import { SimulatorTargetHighlight, useEventTargetHighlight } from './SimulatorTargetHighlight';
import { SimulatorTimeStepper } from './SimulatorTimeStepper';

interface IceGiantSimulatorPanelProps {
  planetId: IceGiantId;
  chartTimestampMs: number;
  observerLatDeg: number;
  observerLonDeg: number;
  catalogs: CatalogSnapshot;
  theme: ThemeMode;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onApplyToChartTime?: (timestampMs: number) => void;
}

const ORIENTATION_OPTIONS: {
  id: OpticalOrientation;
  label: string;
  shortDesc: string;
  xSign: 1 | -1;
  ySign: 1 | -1;
  leftDir: string;
  rightDir: string;
  topDir: string;
  bottomDir: string;
}[] = [
  {
    id: 'upright',
    label: '정립',
    shortDesc: '맨눈 · 쌍안경 (+x, +y)',
    xSign: 1,
    ySign: 1,
    leftDir: 'E',
    rightDir: 'W',
    topDir: 'N',
    bottomDir: 'S',
  },
  {
    id: 'inverted',
    label: '상하좌우 반전',
    shortDesc: '반사 · 돕소니언 (-x, -y)',
    xSign: -1,
    ySign: -1,
    leftDir: 'W',
    rightDir: 'E',
    topDir: 'S',
    bottomDir: 'N',
  },
  {
    id: 'mirrored',
    label: '좌우 반전',
    shortDesc: '굴절 · SCT 천정미러 (-x, +y)',
    xSign: -1,
    ySign: 1,
    leftDir: 'W',
    rightDir: 'E',
    topDir: 'N',
    bottomDir: 'S',
  },
];

const ICE_GIANT_GUIDES: Record<
  IceGiantId,
  readonly { id: string; title: string; summary: string; detail: string }[]
> = {
  Uranus: [
    {
      id: 'bino',
      title: '쌍안경 & 소구경(4인치) Star Hopping 팁',
      summary: '5.7등급 · 7×50 쌍안경 포착 가능 · 150배 이상에서 청록색 원반(3.7″) 식별',
      detail:
        '천왕성은 5.7등급으로 어두운 하늘(Bortle 1~4)에서는 맨눈 도전도 가능하며 쌍안경으로 쉽게 보입니다. 4인치(100mm) 이상 망원경에서 150~200배로 올리면 점으로 보이는 주변 항성과 달리 또렷한 청록색 원반(3.7″)을 구별할 수 있습니다.',
    },
    {
      id: 'moons',
      title: '대구경(8~12인치+) 4대 위성 관측 도전',
      summary: '티타니아(13.9m) · 오베론(14.1m) · 아리엘(14.4m) · 엄브리엘(15.0m)',
      detail:
        '천왕성은 자전축이 98° 누워 있어 4대 위성이 행성 주위를 원형에 가깝게 빙 둘러 돕니다. 10~12인치 돕소니언으로 250~300배 고배율과 비껴보기(Averted Vision)를 사용하면 천왕성에서 20″~45″ 떨어진 티타니아와 오베론부터 차례로 포착할 수 있습니다.',
    },
  ],
  Neptune: [
    {
      id: 'bino',
      title: '쌍안경 & 4인치 망원경 해왕성 탐색법',
      summary: '7.8등급 · 삼각·직선 별 배열 대조 필수 · 200배 이상 코발트 블루(2.3″)',
      detail:
        '해왕성은 7.8등급으로 맨눈으로는 보이지 않으므로 오른쪽 정밀 파인더 차트의 6~10등급 배경 별 배열과 ±15일 이동 궤적을 대조해 찾는 것이 핵심입니다. 200~250배 고배율에서 진한 푸른빛의 미세한 원반(2.3″)으로 확인됩니다.',
    },
    {
      id: 'triton',
      title: '대구경(8~12인치+) 트리톤(13.5m) 역행 위성 공략',
      summary: '공전주기 5.877일 역행 궤도 · 최대이각(~16.5″) 시점이 관측 최적기',
      detail:
        '해왕성의 최대 위성 트리톤(13.5등급)은 행성과 거리가 최대 16~17″로 매우 가까워 시상(Seeing)이 좋은 밤 최대이각 시점을 노려야 합니다. 8~10인치 이상 망원경에서 250~350배를 걸고 행성 눈부심을 피해 비껴보기로 확인하세요.',
    },
  ],
};

const DAY_MS = 86400000;
const TRACK_OFFSETS_DAYS = [-15, -10, -5, 0, 5, 10, 15];
const TRACK_OFFSETS_HOURS = TRACK_OFFSETS_DAYS.map((d) => d * 24);

function formatLocalDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatLocalShort(ms: number): string {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getLocalTzLabel(): string {
  return new Date().getTimezoneOffset() === -540 ? 'KST' : '로컬';
}

export function IceGiantSimulatorPanel({
  planetId,
  chartTimestampMs,
  observerLatDeg,
  observerLonDeg,
  catalogs,
  theme,
  expanded = false,
  onToggleExpanded,
  onApplyToChartTime,
}: IceGiantSimulatorPanelProps) {
  const ui = getUiTheme(theme);
  const meta = ICE_GIANT_META[planetId];
  const isUranus = planetId === 'Uranus';

  const svgUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const discGradId = `${svgUid}-ig-disc`;
  const discClipId = `${svgUid}-ig-disc-clip`;
  const haloGradId = `${svgUid}-ig-halo`;
  const finderClipId = `${svgUid}-ig-finder`;

  const [simTimeMs, setSimTimeMs] = useState<number>(chartTimestampMs);
  const [syncWithChart, setSyncWithChart] = useState<boolean>(true);
  const [orientation, setOrientation] = useState<OpticalOrientation>('upright');
  const [finderFovDeg, setFinderFovDeg] = useState<5 | 2 | 1>(2);
  const [showProperTrack, setShowProperTrack] = useState<boolean>(true);
  const [openGuideId, setOpenGuideId] = useState<string | null>('bino');
  const [expandedRightTab, setExpandedRightTab] = useState<'events' | 'guide'>('events');
  const { highlight: targetHighlight, triggerHighlight } = useEventTargetHighlight<{
    moonId: string;
    label: string;
    color: string;
  }>(2000);

  const lastChartSyncRef = useRef<number>(chartTimestampMs);

  const applySimTime = useCallback(
    (nextMs: number) => {
      setSimTimeMs(nextMs);
      if (syncWithChart && onApplyToChartTime) {
        lastChartSyncRef.current = nextMs;
        onApplyToChartTime(nextMs);
      }
    },
    [syncWithChart, onApplyToChartTime]
  );

  useEffect(() => {
    if (!syncWithChart) return;
    if (Math.abs(chartTimestampMs - lastChartSyncRef.current) >= 1000) {
      lastChartSyncRef.current = chartTimestampMs;
      setSimTimeMs(chartTimestampMs);
    }
  }, [chartTimestampMs, syncWithChart]);

  const handleToggleSyncWithChart = (checked: boolean) => {
    setSyncWithChart(checked);
    if (checked) {
      lastChartSyncRef.current = chartTimestampMs;
      setSimTimeMs(chartTimestampMs);
    }
  };

  const orientMeta = useMemo(
    () => ORIENTATION_OPTIONS.find((o) => o.id === orientation) ?? ORIENTATION_OPTIONS[0],
    [orientation]
  );

  const system = useMemo(
    () => computeIceGiantSystem(planetId, simTimeMs),
    [planetId, simTimeMs]
  );

  const nextOpp = useMemo(
    () => findNextIceGiantOpposition(planetId, simTimeMs),
    [planetId, Math.floor(simTimeMs / DAY_MS)]
  );

  const tritonEvents = useMemo(
    () => (planetId === 'Neptune' ? findUpcomingTritonElongations(simTimeMs) : []),
    [planetId, Math.floor(simTimeMs / (6 * 3600000))]
  );

  const tritonEventsWithVis = useMemo(
    () =>
      tritonEvents.map((ev) => ({
        ...ev,
        vis: checkPlanetEventObservability('Neptune', ev.timestampMs, observerLatDeg, observerLonDeg),
      })),
    [tritonEvents, observerLatDeg, observerLonDeg]
  );

  // Star-hopping finder field stars (±finderFovDeg/2)
  const finderStars = useMemo(
    () =>
      queryFieldStars(
        system.ra,
        system.dec,
        finderFovDeg * 0.68,
        catalogs,
        finderFovDeg <= 1 ? 12.0 : finderFovDeg <= 2 ? 11.2 : 10.2,
        240
      ),
    [
      Math.round(system.ra * 20),
      Math.round(system.dec * 20),
      finderFovDeg,
      catalogs.brightStars,
      catalogs.deepStars,
      catalogs.gaiaStars,
    ]
  );

  // ±15 day proper motion track relative to current position
  const motionTrack = useMemo(
    () => computeBodySkyTrack(planetId, simTimeMs, 15 * 24, TRACK_OFFSETS_HOURS),
    [planetId, Math.floor(simTimeMs / (12 * 3600000))]
  );

  const isRed = theme === 'red';
  const isWhite = theme === 'white';
  const planetPhotoUrl = usePlanetPhotoDisc({
    planet: isUranus ? 'uranus' : 'neptune',
    centerLonEDeg: isUranus ? 0 : 14,
    subEarthLatDeg: system.subEarthLatDeg,
    xSign: orientMeta.xSign,
    ySign: orientMeta.ySign,
    size: 160,
    theme,
    limbExp: 0.34,
    limbMin: 0.62,
    contrast: 1.08,
    brightness: 1.05,
  });
  const stageBg = isRed ? '#0A0101' : isWhite ? '#0F172A' : '#060B14';
  const stageBorder = isRed
    ? 'border-red-900/70'
    : isWhite
    ? 'border-slate-300'
    : 'border-slate-800';
  const surfaceCls = isRed
    ? 'bg-[#120303] border-red-900/60'
    : isWhite
    ? 'bg-slate-50 border-slate-200'
    : 'bg-[#0B1220] border-slate-800/90';

  const localTzLabel = getLocalTzLabel();

  // Left Viewport: High-mag planet disc & major moons placement
  const moonW = expanded ? 280 : 170;
  const moonH = expanded ? 228 : 176;
  const moonCx = moonW / 2;
  const moonCy = moonH / 2 + 2;
  const maxSepArcsec = isUranus ? 48 : 22;
  const arcsecScale = (Math.min(moonW, moonH) * 0.41) / maxSepArcsec;
  // Exaggerate planet disc slightly so its cyan/cobalt tint is clearly visible while showing true arcsec scale
  const discDisplayR = Math.max(expanded ? 9 : 6.5, (system.apparentDiameterArcsec / 2) * arcsecScale * 2.4);

  // Map sky (+East left in upright! Because looking at sky North-up, East is LEFT, West is RIGHT)
  // Using orientMeta.xSign: upright => East is LEFT (-x), West is RIGHT (+x); inverted => East is RIGHT (+x)
  const skyToMoonXY = (dEastArcsec: number, dNorthArcsec: number) => ({
    x: moonCx - dEastArcsec * arcsecScale * orientMeta.xSign,
    y: moonCy - dNorthArcsec * arcsecScale * orientMeta.ySign,
  });

  // Right Viewport: Star-Hopping Finder Chart
  const findW = expanded ? 280 : 170;
  const findH = expanded ? 228 : 176;
  const findCx = findW / 2;
  const findCy = findH / 2;
  const findRadiusPx = Math.min(findW, findH) * 0.45;
  const degToFindPx = findRadiusPx / (finderFovDeg / 2);

  const skyToFindXY = (dEastDeg: number, dNorthDeg: number) => ({
    x: findCx - dEastDeg * degToFindPx * orientMeta.xSign,
    y: findCy - dNorthDeg * degToFindPx * orientMeta.ySign,
  });

  const guides = ICE_GIANT_GUIDES[planetId];

  const highlightOverlay = useMemo(() => {
    if (!targetHighlight) return null;
    const moon =
      system.moons.find((m) => m.id === targetHighlight.moonId) ??
      system.moons[0];
    if (!moon) return null;
    const pt = skyToMoonXY(moon.dEastArcsec, moon.dNorthArcsec);
    return {
      x: pt.x,
      y: pt.y,
      label: targetHighlight.label,
      color: targetHighlight.color,
    };
  }, [targetHighlight, system.moons, moonCx, moonCy, arcsecScale, orientMeta.xSign, orientMeta.ySign]);

  const renderSatelliteRows = () => (
    <div className="divide-y divide-slate-800/60 text-[9.5px] font-mono tabular-nums">
      {system.moons.map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() =>
            triggerHighlight({
              moonId: m.id,
              label: `${m.koName} (${m.mag.toFixed(1)}m)`,
              color: isRed ? '#FCA5A5' : m.color,
            })
          }
          title="클릭하여 시뮬레이터에서 위성 위치 2초간 강조"
          className="w-full py-1 px-1 text-left flex items-center justify-between gap-1.5 hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="inline-block w-2 h-2 rounded-full shrink-0"
              style={{ background: isRed ? '#FCA5A5' : m.color }}
            />
            <span className={`font-sans font-medium truncate ${ui.textPrimary}`}>
              {m.koName}
            </span>
            <span className={`text-[8.5px] ${ui.textMuted}`}>{m.mag.toFixed(1)}m</span>
          </div>
          <span className={`shrink-0 ${ui.textSecondary}`}>
            이격 {m.sepArcsec.toFixed(1)}″ · PA {m.paDeg.toFixed(0)}°
          </span>
        </button>
      ))}
    </div>
  );

  const renderTritonEvents = (inExpandedTab = false) =>
    planetId === 'Neptune' && tritonEventsWithVis.length > 0 ? (
      <div
        className={inExpandedTab ? 'space-y-1.5' : `border p-2 space-y-1 ${surfaceCls}`}
        style={inExpandedTab ? undefined : { borderRadius: '6px' }}
      >
        <div className="flex items-center justify-between gap-1 text-[10px]">
          <span className={`font-semibold flex items-center gap-1 ${ui.textPrimary}`}>
            <Compass className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
            <span>트리톤 최대이각 일정 (5.88일 주기)</span>
          </span>
          <span className={`text-[8.5px] ${ui.textMuted}`}>비관측 시간대 희미</span>
        </div>
        <div
          className={`${inExpandedTab ? 'max-h-[240px] overflow-y-auto astro-scroll' : ''} divide-y divide-slate-800/60`}
        >
          {tritonEventsWithVis.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => {
                applySimTime(ev.timestampMs);
                triggerHighlight({
                  moonId: 'triton',
                  label: `트리톤 · ${ev.directionKo}`,
                  color: isRed ? '#FCA5A5' : '#67E8F9',
                });
              }}
              title={
                ev.vis.observable
                  ? `관측 가능 (해왕성 고도 ${ev.vis.planetAltDeg.toFixed(0)}°) · 클릭하여 이동`
                  : `${ev.vis.reasonKo} (해왕성 ${ev.vis.planetAltDeg.toFixed(0)}°, 태양 ${ev.vis.sunAltDeg.toFixed(0)}°) · 클릭하여 이동`
              }
              className={`w-full py-1 px-1 text-left flex items-center justify-between gap-1.5 transition-opacity cursor-pointer hover:bg-slate-800/40 ${
                ev.vis.observable ? 'opacity-100' : 'opacity-40 hover:opacity-75'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`font-mono text-[9px] tabular-nums shrink-0 ${ui.textMuted}`}>
                  {formatLocalShort(ev.timestampMs)}
                </span>
                <span className={`truncate text-[10px] font-medium ${ui.textPrimary}`}>
                  {ev.directionKo}
                </span>
              </div>
              <span className={`font-mono text-[9px] shrink-0 ${ui.textMuted}`}>
                {ev.sepArcsec.toFixed(1)}″{!ev.vis.observable ? ` · ${ev.vis.reasonKo}` : ''}
              </span>
            </button>
          ))}
        </div>
      </div>
    ) : null;

  const renderGuidesSection = (inExpandedTab = false) => (
    <div
      className={inExpandedTab ? 'space-y-1.5' : `border p-2 space-y-1 ${surfaceCls}`}
      style={inExpandedTab ? undefined : { borderRadius: '6px' }}
    >
      <div className={`text-[10.5px] font-semibold mb-1 flex items-center gap-1 ${ui.textPrimary}`}>
        <Sparkles className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
        <span>{meta.koName} 장비별 관측 가이드</span>
      </div>
      {guides.map((g) => {
        const isOpen = inExpandedTab ? true : openGuideId === g.id;
        return (
          <div key={g.id} className={`border-t first:border-t-0 pt-1.5 first:pt-0 ${ui.divider}`}>
            <button
              type="button"
              onClick={() => {
                if (!inExpandedTab) setOpenGuideId(isOpen ? null : g.id);
              }}
              aria-expanded={isOpen}
              className={`w-full py-0.5 flex items-center justify-between gap-1.5 text-left ${inExpandedTab ? 'cursor-default' : 'cursor-pointer'}`}
            >
              <span className={`text-[10.5px] font-medium ${ui.textPrimary}`}>{g.title}</span>
              {!inExpandedTab && (
                <ChevronDown
                  className={`w-3 h-3 shrink-0 transition-transform ${
                    isOpen ? '' : '-rotate-90'
                  } ${ui.textMuted}`}
                />
              )}
            </button>
            {isOpen && (
              <div className={`mt-1 pb-1 space-y-0.5 text-[10px] leading-relaxed ${ui.textSecondary}`}>
                <div className={`font-medium ${ui.accentText}`}>{g.summary}</div>
                <p>{g.detail}</p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      className={
        expanded
          ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_370px] gap-3 items-start text-[11px]'
          : 'space-y-2.5 text-[11px]'
      }
    >
      <div className="space-y-2.5 min-w-0">
      {/* Header Controls */}
      <div className={`border p-2 space-y-1.5 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Clock className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
            <span className={`font-semibold tracking-[-0.03em] truncate ${ui.textPrimary}`}>
              관측 시각 ({localTzLabel} / UT)
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => applySimTime(Date.now())}
              title="현재 시각으로 초기화"
              className={`px-1.5 py-0.5 border text-[10px] font-medium cursor-pointer transition-colors whitespace-nowrap ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              Now
            </button>
            <label
              title="체크하면 성도 시각과 시뮬레이터 시각이 실시간으로 연동됩니다"
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 border text-[10px] font-medium cursor-pointer select-none whitespace-nowrap transition-colors ${
                syncWithChart ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              <input
                type="checkbox"
                checked={syncWithChart}
                onChange={(e) => handleToggleSyncWithChart(e.target.checked)}
                className="w-3 h-3 accent-cyan-400 cursor-pointer"
              />
              <span>성도시각 연동</span>
            </label>
            {onToggleExpanded && (
              <button
                type="button"
                onClick={onToggleExpanded}
                title={expanded ? '기본 크기로 축소' : '시뮬레이터 크게 보기'}
                aria-label={expanded ? '시뮬레이터 축소' : '시뮬레이터 확대'}
                className={`p-1 border cursor-pointer transition-colors ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
            )}
          </div>
        </div>

        <SimulatorTimeStepper
          timestampMs={simTimeMs}
          theme={theme}
          onChangeTimestamp={applySimTime}
        />

        {/* Dual quick step: ±6h (moons) & ±1d / ±5d (star drift) */}
        <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono tabular-nums">
          <span className={`truncate ${ui.textMuted}`}>
            {formatLocalDate(simTimeMs)} · UT {formatUtTime(simTimeMs)}
          </span>
          <div className="flex items-center gap-0.5 shrink-0">
            {[
              { label: '-5d', ms: -5 * DAY_MS },
              { label: '-1d', ms: -DAY_MS },
              { label: '-6h', ms: -6 * 3600000 },
              { label: '+6h', ms: 6 * 3600000 },
              { label: '+1d', ms: DAY_MS },
              { label: '+5d', ms: 5 * DAY_MS },
            ].map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={() => applySimTime(simTimeMs + b.ms)}
                className={`px-1 py-0.5 border text-[9px] cursor-pointer transition-colors ${ui.buttonIdle}`}
                style={{ borderRadius: '3px' }}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>

        {!syncWithChart && onApplyToChartTime && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                lastChartSyncRef.current = simTimeMs;
                onApplyToChartTime(simTimeMs);
              }}
              className={`text-[9.5px] font-sans font-medium underline underline-offset-2 cursor-pointer ${ui.accentText}`}
            >
              성도에 적용
            </button>
          </div>
        )}
      </div>

      {/* Optical Orientation Toggle */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-1 text-[10px]">
          <span className={`font-semibold flex items-center gap-1 ${ui.textSecondary}`}>
            <Eye className="w-3 h-3 shrink-0" />
            <span>광학계 시야 방향</span>
          </span>
          <span className={`font-mono text-[9.5px] truncate ${ui.textMuted}`}>
            {orientMeta.shortDesc}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="광학계 시야 반전 선택">
          {ORIENTATION_OPTIONS.map((opt) => {
            const active = orientation === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOrientation(opt.id)}
                aria-pressed={active}
                title={opt.shortDesc}
                className={`py-1 px-1 border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                  active ? ui.buttonActive : ui.buttonIdle
                }`}
                style={{ borderRadius: '4px' }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Composite 2-Column Viewport: Left = High-Mag Disc & Moons, Right = Star-Hopping Finder Chart */}
      <div className="grid grid-cols-2 gap-1.5">
        {/* Left: High-Mag Planet Disc + Moons */}
        <div
          className={`border overflow-hidden flex flex-col ${stageBorder}`}
          style={{ background: stageBg, borderRadius: '6px' }}
        >
          <div
            className={`px-1.5 py-1 border-b flex items-center justify-between gap-1 text-[9px] ${
              isRed
                ? 'border-red-900/50 bg-[#120202] text-red-200'
                : 'border-slate-800/80 bg-[#0A101D] text-slate-300'
            }`}
          >
            <span className="font-semibold truncate">
              {isUranus ? '4대 위성 & 98° 고리' : '트리톤 역행 궤도'}
            </span>
            <span className="font-mono text-[8.5px] text-cyan-300 shrink-0">
              {system.apparentDiameterArcsec.toFixed(1)}″
            </span>
          </div>

          <svg
            viewBox={`0 0 ${moonW} ${moonH}`}
            className="w-full h-auto block select-none flex-1"
            role="img"
            aria-label={`${meta.koName} 고배율 원반 및 주요 위성 배치`}
          >
            <defs>
              <clipPath id={discClipId}>
                <circle cx={moonCx} cy={moonCy} r={discDisplayR} />
              </clipPath>
              <radialGradient id={discGradId} cx="38%" cy="35%" r="65%">
                <stop offset="0%" stopColor={isRed ? '#FECACA' : meta.discHighlight} />
                <stop offset="55%" stopColor={isRed ? '#EF4444' : meta.discColor} />
                <stop offset="100%" stopColor={isRed ? '#7F1D1D' : meta.discEdge} />
              </radialGradient>
              <radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
                <stop
                  offset="40%"
                  stopColor={
                    isRed
                      ? 'rgba(239,68,68,0.22)'
                      : isUranus
                      ? 'rgba(94,234,212,0.24)'
                      : 'rgba(59,130,246,0.28)'
                  }
                />
                <stop offset="100%" stopColor="rgba(0,0,0,0)" />
              </radialGradient>
            </defs>

            {/* Compass directions */}
            <text x={4} y={moonCy + 3} fill={isRed ? '#EF4444' : '#64748B'} fontSize={7.5} fontFamily="IBM Plex Mono, monospace">
              {orientMeta.leftDir}
            </text>
            <text x={moonW - 4} y={moonCy + 3} textAnchor="end" fill={isRed ? '#EF4444' : '#64748B'} fontSize={7.5} fontFamily="IBM Plex Mono, monospace">
              {orientMeta.rightDir}
            </text>
            <text x={moonCx} y={9.5} textAnchor="middle" fill={isRed ? '#DC2626' : '#64748B'} fontSize={7.5} fontFamily="IBM Plex Mono, monospace">
              {orientMeta.topDir}
            </text>

            {/* Faint scale ring (10" or 20") */}
            <circle
              cx={moonCx}
              cy={moonCy}
              r={(isUranus ? 30 : 15) * arcsecScale}
              fill="none"
              stroke="rgba(148,163,184,0.16)"
              strokeDasharray="2 2"
              strokeWidth={0.7}
            />

            {/* Satellite orbital ellipses */}
            {system.moons.map((m) => {
              const pts = m.orbitPoints
                .map((p) => {
                  const xy = skyToMoonXY(p.dEastArcsec, p.dNorthArcsec);
                  return `${xy.x.toFixed(1)},${xy.y.toFixed(1)}`;
                })
                .join(' ');
              return (
                <polygon
                  key={`orb-${m.id}`}
                  points={pts}
                  fill="none"
                  stroke={isRed ? 'rgba(248,113,113,0.26)' : `${m.color}44`}
                  strokeWidth={0.8}
                />
              );
            })}

            {/* Subtle vertical ring hint for Uranus (98° axial tilt) */}
            {isUranus && (
              <ellipse
                cx={moonCx}
                cy={moonCy}
                rx={discDisplayR * 1.95}
                ry={discDisplayR * 1.95 * Math.max(0.18, Math.abs(Math.sin(system.subEarthLatDeg * Math.PI / 180)))}
                transform={`rotate(${(90 - system.polePaDeg * orientMeta.xSign * orientMeta.ySign).toFixed(1)} ${moonCx} ${moonCy})`}
                fill="none"
                stroke={isRed ? 'rgba(248,113,113,0.34)' : 'rgba(165,243,252,0.32)'}
                strokeWidth={0.9}
              />
            )}

            {/* Planet halo + real NASA photo disc */}
            <circle cx={moonCx} cy={moonCy} r={discDisplayR * 1.8} fill={`url(#${haloGradId})`} />
            {planetPhotoUrl ? (
              <image
                href={planetPhotoUrl}
                x={moonCx - discDisplayR}
                y={moonCy - discDisplayR}
                width={discDisplayR * 2}
                height={discDisplayR * 2}
                clipPath={`url(#${discClipId})`}
                preserveAspectRatio="none"
              />
            ) : (
              <circle cx={moonCx} cy={moonCy} r={discDisplayR} fill={`url(#${discGradId})`} />
            )}

            {/* Moons */}
            {system.moons.map((m) => {
              const pt = skyToMoonXY(m.dEastArcsec, m.dNorthArcsec);
              const labelDx = pt.x >= moonCx ? 5 : -5;
              const anchor = pt.x >= moonCx ? 'start' : 'end';
              return (
                <g key={m.id}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={expanded ? 2.8 : 2.3}
                    fill={isRed ? '#FECACA' : m.color}
                    stroke="#020617"
                    strokeWidth={0.6}
                  />
                  <text
                    x={pt.x + labelDx}
                    y={pt.y + 2.5}
                    textAnchor={anchor}
                    fill={isRed ? '#FCA5A5' : m.color}
                    fontSize={expanded ? 8.2 : 7.0}
                    fontFamily="Pretendard, sans-serif"
                  >
                    {m.koName}
                  </text>
                </g>
              );
            })}

            {/* Bottom comparison bar: Planet Disc vs Point Star at 250x */}
            <g transform={`translate(6, ${moonH - 16})`}>
              <circle cx={5} cy={5} r={isUranus ? 3.5 : 2.3} fill={isRed ? '#EF4444' : meta.discColor} />
              <text x={12} y={7.5} fill={isRed ? '#FCA5A5' : '#CBD5E1'} fontSize={7.0} fontFamily="Pretendard, sans-serif">
                {meta.discTintKo} {system.apparentDiameterArcsec.toFixed(1)}″
              </text>
              <circle cx={moonW - 44} cy={5} r={1.1} fill={isRed ? '#FECACA' : '#FFFFFF'} />
              <text x={moonW - 39} y={7.5} fill={isRed ? '#DC2626' : '#94A3B8'} fontSize={7.0} fontFamily="Pretendard, sans-serif">
                항성(점)
              </text>
            </g>

            {/* 2-second Event / Satellite Target Highlight */}
            {highlightOverlay && targetHighlight && (
              <SimulatorTargetHighlight
                x={highlightOverlay.x}
                y={highlightOverlay.y}
                viewW={moonW}
                viewH={moonH}
                label={highlightOverlay.label}
                color={highlightOverlay.color}
                triggerKey={targetHighlight.key}
                baseRadius={7}
              />
            )}
          </svg>
        </div>

        {/* Right: Star-Hopping Finder Chart + ±15d Proper Motion Track */}
        <div
          className={`border overflow-hidden flex flex-col ${stageBorder}`}
          style={{ background: stageBg, borderRadius: '6px' }}
        >
          <div
            className={`px-1.5 py-1 border-b flex items-center justify-between gap-1 text-[9px] ${
              isRed
                ? 'border-red-900/50 bg-[#120202] text-red-200'
                : 'border-slate-800/80 bg-[#0A101D] text-slate-300'
            }`}
          >
            <span className="font-semibold truncate flex items-center gap-0.5">
              <Crosshair className="w-2.5 h-2.5 shrink-0 text-cyan-400" />
              <span>파인더 ({finderFovDeg}°)</span>
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              {([5, 2, 1] as const).map((fov) => (
                <button
                  key={fov}
                  type="button"
                  onClick={() => setFinderFovDeg(fov)}
                  className={`px-1 py-0 border text-[8px] font-mono cursor-pointer ${
                    finderFovDeg === fov ? ui.buttonActive : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '3px' }}
                >
                  {fov}°
                </button>
              ))}
            </div>
          </div>

          <svg
            viewBox={`0 0 ${findW} ${findH}`}
            className="w-full h-auto block select-none flex-1"
            role="img"
            aria-label={`${meta.koName} 주변 성도 파인더 및 30일 이동 궤적`}
          >
            <defs>
              <clipPath id={finderClipId}>
                <circle cx={findCx} cy={findCy} r={findRadiusPx} />
              </clipPath>
            </defs>

            {/* Outer eyepiece circular FOV frame */}
            <circle
              cx={findCx}
              cy={findCy}
              r={findRadiusPx}
              fill={isRed ? '#070101' : '#030712'}
              stroke={isRed ? 'rgba(248,113,113,0.45)' : 'rgba(56,189,248,0.4)'}
              strokeWidth={1}
            />

            <g clipPath={`url(#${finderClipId})`}>
              {/* Inner reference FOV reticles: 1° (low mag) & 0.3° (high mag) */}
              {finderFovDeg > 1 && (
                <circle
                  cx={findCx}
                  cy={findCy}
                  r={0.5 * degToFindPx}
                  fill="none"
                  stroke="rgba(148,163,184,0.28)"
                  strokeDasharray="2.5 2.5"
                  strokeWidth={0.75}
                />
              )}
              <circle
                cx={findCx}
                cy={findCy}
                r={0.15 * degToFindPx}
                fill="none"
                stroke={isRed ? 'rgba(252,165,165,0.45)' : 'rgba(34,211,238,0.45)'}
                strokeWidth={0.8}
              />

              {/* Real background stars from NoxChart catalog */}
              {finderStars.map((st) => {
                const pt = skyToFindXY(st.dEastDeg, st.dNorthDeg);
                const r = Math.max(0.75, Math.min(3.8, (11.5 - st.mag) * 0.42));
                return (
                  <g key={st.id}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={r}
                      fill={isRed ? '#FCA5A5' : starBvToHex(st.bv)}
                      opacity={st.mag > 9.5 ? 0.72 : 0.96}
                    />
                    {st.mag <= 7.2 && st.label && (
                      <text
                        x={pt.x + r + 2}
                        y={pt.y + 2.5}
                        fill={isRed ? '#FCA5A5' : '#94A3B8'}
                        fontSize={6.8}
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {st.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* ±15 day Proper Motion Track */}
              {showProperTrack && motionTrack.points.length >= 2 && (
                <g>
                  <polyline
                    points={motionTrack.points
                      .map((p) => {
                        const xy = skyToFindXY(p.dEastDeg, p.dNorthDeg);
                        return `${xy.x.toFixed(1)},${xy.y.toFixed(1)}`;
                      })
                      .join(' ')}
                    fill="none"
                    stroke={isRed ? '#F87171' : '#FBBF24'}
                    strokeDasharray="2.5 2"
                    strokeWidth={1.1}
                  />
                  {motionTrack.points.map((p) => {
                    const xy = skyToFindXY(p.dEastDeg, p.dNorthDeg);
                    const offDays = Math.round(p.offsetHours / 24);
                    if (offDays === 0) return null;
                    const showLbl = Math.abs(offDays) === 15;
                    return (
                      <g key={p.offsetHours}>
                        <circle
                          cx={xy.x}
                          cy={xy.y}
                          r={1.6}
                          fill={isRed ? '#FCA5A5' : '#FBBF24'}
                        />
                        {showLbl && (
                          <text
                            x={xy.x}
                            y={xy.y - 4}
                            textAnchor="middle"
                            fill={isRed ? '#FECACA' : '#FDE68A'}
                            fontSize={6.6}
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {offDays > 0 ? `+${offDays}d` : `${offDays}d`}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Target planet crosshair & dot at center */}
              <circle
                cx={findCx}
                cy={findCy}
                r={3.2}
                fill={isRed ? '#EF4444' : meta.discColor}
                stroke="#020617"
                strokeWidth={0.8}
              />
              <circle
                cx={findCx}
                cy={findCy}
                r={6.5}
                fill="none"
                stroke={isRed ? '#FCA5A5' : '#22D3EE'}
                strokeWidth={0.9}
              />
            </g>

            {/* Footer toggle & reticle legend */}
            <text
              x={6}
              y={findH - 4}
              fill={isRed ? '#DC2626' : '#94A3B8'}
              fontSize={6.8}
              fontFamily="IBM Plex Mono, monospace"
            >
              별 {finderStars.length}개 · 원 {finderFovDeg}°/0.3°
            </text>
            <g
              onClick={() => setShowProperTrack((v) => !v)}
              className="cursor-pointer"
            >
              <text
                x={findW - 6}
                y={findH - 4}
                textAnchor="end"
                fill={showProperTrack ? (isRed ? '#FCA5A5' : '#FBBF24') : '#64748B'}
                fontSize={6.8}
                fontFamily="Pretendard, sans-serif"
              >
                {showProperTrack ? '±15일 궤적 ON' : '±15일 궤적 OFF'}
              </text>
            </g>
          </svg>
        </div>
      </div>

      {/* Key Metrics & Challenge Strip */}
      <div className={`border p-2 space-y-1.5 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className="flex items-center justify-between gap-1.5 text-[10px]">
          <span className={`font-semibold truncate ${ui.textPrimary}`}>
            {meta.koName} 관측 제원 · 다음 충 D-{Math.max(0, nextOpp.daysFromRef)}일
          </span>
          {isUranus && system.nakedEyeChallenge ? (
            <span className="text-[9px] font-semibold text-emerald-400 shrink-0">
              맨눈 도전 가능 (Bortle 1~4)
            </span>
          ) : (
            <span className={`font-mono text-[9px] shrink-0 ${ui.textMuted}`}>
              {formatLocalDate(nextOpp.timestampMs)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1 text-[9.5px] font-mono tabular-nums">
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>실시등급</div>
            <div className={`font-semibold ${ui.textPrimary}`}>{system.mag.toFixed(1)}m</div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>시직경</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {system.apparentDiameterArcsec.toFixed(2)}″
            </div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>지구 거리</div>
            <div className={`font-semibold ${ui.textPrimary}`}>{system.distAu.toFixed(2)} AU</div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>태양 이각</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {system.elongationDeg.toFixed(0)}°
            </div>
          </div>
        </div>

        {/* Satellite table (compact only; moved to right tab when expanded) */}
        {!expanded && renderSatelliteRows()}
      </div>

      {!expanded && (
        <>
          {renderTritonEvents(false)}
          {renderGuidesSection(false)}
        </>
      )}
      </div>

      {expanded && (
        <div
          className={`border p-2.5 space-y-2.5 ${surfaceCls}`}
          style={{ borderRadius: '6px' }}
        >
          <div className="grid grid-cols-2 gap-1" role="tablist" aria-label={`${meta.koName} 정보 탭`}>
            <button
              type="button"
              role="tab"
              aria-selected={expandedRightTab === 'events'}
              onClick={() => setExpandedRightTab('events')}
              className={`py-1.5 px-2 border text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
                expandedRightTab === 'events' ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {planetId === 'Neptune'
                ? `주요 이벤트 · 위성 (${tritonEventsWithVis.length})`
                : `위성 위치 (${system.moons.length})`}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={expandedRightTab === 'guide'}
              onClick={() => setExpandedRightTab('guide')}
              className={`py-1.5 px-2 border text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
                expandedRightTab === 'guide' ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              관측 가이드
            </button>
          </div>
          {expandedRightTab === 'events' ? (
            <div className="space-y-2.5">
              <div className="space-y-1">
                <div className={`text-[10px] font-semibold flex items-center justify-between ${ui.textPrimary}`}>
                  <span>주요 위성 실시간 배치 (클릭 시 2초 강조)</span>
                  <span className={`font-mono text-[8.5px] ${ui.textMuted}`}>이격 · PA</span>
                </div>
                {renderSatelliteRows()}
              </div>
              {planetId === 'Neptune' && tritonEventsWithVis.length > 0 && (
                <div className={`border-t pt-2 ${ui.divider}`}>
                  {renderTritonEvents(true)}
                </div>
              )}
              {isUranus && (
                <div className={`border-t pt-2 ${ui.divider}`}>
                  <button
                    type="button"
                    onClick={() => {
                      applySimTime(nextOpp.timestampMs);
                      triggerHighlight({
                        moonId: system.moons[0]?.id ?? 'titania',
                        label: `천왕성 충 · ${formatLocalDate(nextOpp.timestampMs)}`,
                        color: isRed ? '#FCA5A5' : '#5EEAD4',
                      });
                    }}
                    className={`w-full px-2 py-1.5 border rounded flex items-center justify-between gap-1.5 text-left transition-colors cursor-pointer ${ui.border} ${ui.panelMuted} hover:border-cyan-500/60`}
                  >
                    <div className="min-w-0">
                      <div className={`text-[10px] font-semibold ${ui.accentText}`}>
                        다음 충 (Opposition) · D-{Math.max(0, nextOpp.daysFromRef)}일
                      </div>
                      <div className={`text-[9px] font-mono tabular-nums ${ui.textMuted}`}>
                        {formatLocalDate(nextOpp.timestampMs)} · 클릭하여 시점으로 이동
                      </div>
                    </div>
                    <span className={`text-[9.5px] font-medium shrink-0 underline underline-offset-2 ${ui.accentText}`}>
                      미리보기
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            renderGuidesSection(true)
          )}
        </div>
      )}
    </div>
  );
}
