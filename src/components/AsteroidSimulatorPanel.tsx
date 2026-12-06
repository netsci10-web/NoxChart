import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Crosshair,
  Eye,
  Maximize2,
  Minimize2,
  Repeat,
  Sparkles,
  Zap,
} from 'lucide-react';
import { CatalogSnapshot } from '../data/catalogLoader';
import { SolarSystemBody, ThemeMode } from '../types/astronomy';
import { formatUtTime } from '../utils/jupiterSatellites';
import {
  computeAnnualLightcurve,
  computeBodyProperMotion,
  computeBodySkyTrack,
  queryFieldStars,
  starBvToHex,
} from '../utils/smallBodySim';
import { getSolarBodyOrbitalMinimapData, getSolarSystemBodies } from '../utils/solarSystem';
import { getUiTheme } from '../utils/themeClasses';
import { OpticalOrientation } from './JupiterSimulatorPanel';
import { SimulatorTimeStepper } from './SimulatorTimeStepper';

interface AsteroidSimulatorPanelProps {
  body: SolarSystemBody;
  chartTimestampMs: number;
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
}[] = [
  { id: 'upright', label: '정립', shortDesc: '맨눈 · 쌍안경 (+x, +y)', xSign: 1, ySign: 1, leftDir: 'E', rightDir: 'W', topDir: 'N' },
  { id: 'inverted', label: '상하좌우 반전', shortDesc: '반사 · 돕소니언 (-x, -y)', xSign: -1, ySign: -1, leftDir: 'W', rightDir: 'E', topDir: 'S' },
  { id: 'mirrored', label: '좌우 반전', shortDesc: '굴절 · SCT 천정미러 (-x, +y)', xSign: -1, ySign: 1, leftDir: 'W', rightDir: 'E', topDir: 'N' },
];

const DAY_MS = 86400000;
const KM_PER_AU = 149597870.7;

const ASTEROID_GUIDES = [
  {
    id: 'blink',
    title: '블링크 비교(Blink Comparator)로 소행성 100% 확신하기',
    summary: '항성과 똑같은 점광원 · 1~3시간 간격으로 배경 별 사이 이동 확인',
    detail:
      '소행성은 대형 망원경으로도 원반이 보이지 않는 완벽한 점광원입니다. 위 블링크 비교 버튼으로 [현재]와 [+1시간/+3시간] 시점을 교차하며 주변 배경 별과 이루는 삼각형 모양이 어떻게 찌그러지는지 확인하면 현장에서 100% 판별할 수 있습니다.',
  },
  {
    id: 'equip',
    title: '등급대별 추천 장비 & 스마트 망원경 궤적 촬영 팁',
    summary: '6~8등급(베스타·세레스) 쌍안경 · 9~11등급 8~12인치 · 스마트망원경 30분 궤적',
    detail:
      '충 무렵 6~8등급까지 밝아지는 베스타(4 Vesta)와 세레스(1 Ceres)는 10×50 쌍안경으로 추적 가능합니다. 9~12등급대 소행성은 8~12인치 반사망원경 또는 스마트 망원경(Seestar/Dwarf)으로 15~30분 간격 스택 2장을 비교하면 이동 선(Trail)이 선명하게 잡힙니다.',
  },
] as const;

function formatShortDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export function AsteroidSimulatorPanel({
  body,
  chartTimestampMs,
  catalogs,
  theme,
  expanded = false,
  onToggleExpanded,
  onApplyToChartTime,
}: AsteroidSimulatorPanelProps) {
  const ui = getUiTheme(theme);
  const svgUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const finderClipId = `${svgUid}-ast-clip`;

  const [simTimeMs, setSimTimeMs] = useState<number>(chartTimestampMs);
  const [syncWithChart, setSyncWithChart] = useState<boolean>(true);
  const [orientation, setOrientation] = useState<OpticalOrientation>('upright');
  const [finderFovDeg, setFinderFovDeg] = useState<5 | 1 | 0.3>(1);
  const [trackSpanMode, setTrackSpanMode] = useState<'6h' | '7d'>('6h');
  const [blinkStepHours, setBlinkStepHours] = useState<1 | 3>(3);
  const [blinkPhase, setBlinkPhase] = useState<0 | 1>(0);
  const [autoBlink, setAutoBlink] = useState<boolean>(false);
  const [openGuideId, setOpenGuideId] = useState<string | null>('blink');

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

  useEffect(() => {
    if (!autoBlink) {
      return;
    }
    const id = window.setInterval(() => {
      setBlinkPhase((p) => (p === 0 ? 1 : 0));
    }, 650);
    return () => window.clearInterval(id);
  }, [autoBlink]);

  const orientMeta = useMemo(
    () => ORIENTATION_OPTIONS.find((o) => o.id === orientation) ?? ORIENTATION_OPTIONS[0],
    [orientation]
  );

  const liveBody = useMemo(
    () => getSolarSystemBodies(simTimeMs).find((b) => b.id === body.id) ?? body,
    [body, simTimeMs]
  );

  const motion = useMemo(
    () => computeBodyProperMotion(body.id, simTimeMs),
    [body.id, Math.floor(simTimeMs / 600000)]
  );

  // Track offsets: ±6h (1h ticks) or ±7d (1d ticks)
  const trackOffsetsHours = useMemo(
    () =>
      trackSpanMode === '6h'
        ? [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]
        : [-7, -5, -3, -1, 0, 1, 3, 5, 7].map((d) => d * 24),
    [trackSpanMode]
  );

  const track = useMemo(
    () =>
      computeBodySkyTrack(
        body.id,
        simTimeMs,
        trackSpanMode === '6h' ? 6 : 7 * 24,
        trackOffsetsHours
      ),
    [body.id, simTimeMs, trackSpanMode, trackOffsetsHours]
  );

  // Blink offset position relative to simTimeMs star field
  const blinkOffset = useMemo(() => {
    const future = getSolarSystemBodies(simTimeMs + blinkStepHours * 3600000).find(
      (b) => b.id === body.id
    );
    if (!future) return { dEastDeg: 0, dNorthDeg: 0 };
    const trackPt = track.points.find((p) => Math.abs(p.offsetHours - blinkStepHours) < 0.05);
    if (trackPt) return { dEastDeg: trackPt.dEastDeg, dNorthDeg: trackPt.dNorthDeg };
    return {
      dEastDeg: (motion.dEastArcsecPerHr * blinkStepHours) / 3600,
      dNorthDeg: (motion.dNorthArcsecPerHr * blinkStepHours) / 3600,
    };
  }, [body.id, simTimeMs, blinkStepHours, track.points, motion]);

  const finderStars = useMemo(
    () =>
      queryFieldStars(
        liveBody.ra,
        liveBody.dec,
        finderFovDeg * 0.68,
        catalogs,
        finderFovDeg <= 0.3 ? 13.0 : finderFovDeg <= 1 ? 11.8 : 10.0,
        240
      ),
    [
      Math.round(liveBody.ra * 40),
      Math.round(liveBody.dec * 40),
      finderFovDeg,
      catalogs.brightStars,
      catalogs.deepStars,
      catalogs.gaiaStars,
    ]
  );

  const orbitData = useMemo(
    () => getSolarBodyOrbitalMinimapData(body.id, simTimeMs),
    [body.id, Math.floor(simTimeMs / (12 * 3600000))]
  );

  const lightcurve = useMemo(
    () => computeAnnualLightcurve(body.id, simTimeMs, 360, 72),
    [body.id, Math.floor(simTimeMs / (7 * DAY_MS))]
  );

  const isRed = theme === 'red';
  const isWhite = theme === 'white';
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

  const localTzLabel = new Date().getTimezoneOffset() === -540 ? 'KST' : '로컬';

  // Left: Star-Field Track & Blink Comparator
  const findW = expanded ? 280 : 172;
  const findH = expanded ? 228 : 178;
  const findCx = findW / 2;
  const findCy = findH / 2;
  const findR = Math.min(findW, findH) * 0.45;
  const degToPx = findR / (finderFovDeg / 2);

  const skyToXY = (dEastDeg: number, dNorthDeg: number) => ({
    x: findCx - dEastDeg * degToPx * orientMeta.xSign,
    y: findCy - dNorthDeg * degToPx * orientMeta.ySign,
  });

  const activeAstXY =
    blinkPhase === 0 ? { x: findCx, y: findCy } : skyToXY(blinkOffset.dEastDeg, blinkOffset.dNorthDeg);

  // Right: Top-Down Ecliptic Orbital Minimap
  const mapW = expanded ? 280 : 168;
  const mapH = expanded ? 228 : 178;
  const mapCx = mapW / 2;
  const mapCy = mapH / 2;
  const maxAuExtent = useMemo(() => {
    if (!orbitData) return 4;
    let m = 1.35;
    for (const p of orbitData.orbitPoints) {
      m = Math.max(m, Math.hypot(p.x, p.y));
    }
    m = Math.max(m, Math.hypot(orbitData.bodyXY.x, orbitData.bodyXY.y));
    return Math.min(45, m * 1.12);
  }, [orbitData]);
  const auScale = (Math.min(mapW, mapH) * 0.41) / maxAuExtent;

  const toOrbXY = (x: number, y: number) => ({
    x: mapCx + x * auScale,
    y: mapCy - y * auScale,
  });

  // Lightcurve SVG
  const lcW = expanded ? 560 : 340;
  const lcH = 98;
  const lcPadL = 28;
  const lcPadR = 12;
  const lcPadT = 14;
  const lcPadB = 18;
  const lcPlotW = lcW - lcPadL - lcPadR;
  const lcPlotH = lcH - lcPadT - lcPadB;

  const distMillionKm = (liveBody.distAu * KM_PER_AU) / 1e6;

  return (
    <div className="space-y-2.5 text-[11px]">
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
              className={`px-1.5 py-0.5 border text-[10px] font-medium cursor-pointer transition-colors ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              Now
            </button>
            <label
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 border text-[10px] font-medium cursor-pointer select-none whitespace-nowrap transition-colors ${
                syncWithChart ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              <input
                type="checkbox"
                checked={syncWithChart}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setSyncWithChart(checked);
                  if (checked) {
                    lastChartSyncRef.current = chartTimestampMs;
                    setSimTimeMs(chartTimestampMs);
                  }
                }}
                className="w-3 h-3 accent-cyan-400 cursor-pointer"
              />
              <span>성도시각 연동</span>
            </label>
            {onToggleExpanded && (
              <button
                type="button"
                onClick={onToggleExpanded}
                title={expanded ? '기본 크기로 축소' : '시뮬레이터 크게 보기'}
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

        <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono tabular-nums">
          <span className={`truncate ${ui.textMuted}`}>
            {formatShortDate(simTimeMs)} · UT {formatUtTime(simTimeMs)}
          </span>
          <div className="flex items-center gap-0.5 shrink-0">
            {[
              { label: '-1d', ms: -DAY_MS },
              { label: '-3h', ms: -3 * 3600000 },
              { label: '-1h', ms: -3600000 },
              { label: '+1h', ms: 3600000 },
              { label: '+3h', ms: 3 * 3600000 },
              { label: '+1d', ms: DAY_MS },
            ].map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={() => applySimTime(simTimeMs + b.ms)}
                className={`px-1 py-0.5 border text-[9px] cursor-pointer ${ui.buttonIdle}`}
                style={{ borderRadius: '3px' }}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* NEO Fast-Track Notice */}
      {(motion.isFastNeo || orbitData?.isNeo) && (
        <div
          className={`px-2 py-1 border flex items-center gap-1.5 text-[10px] ${
            isRed
              ? 'bg-red-950/70 border-red-700 text-red-200'
              : 'bg-amber-950/50 border-amber-500/45 text-amber-200'
          }`}
          style={{ borderRadius: '6px' }}
        >
          <Zap className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          <span>
            근지구 고속 이동 천체 ({motion.rateArcsecPerMin.toFixed(2)}″/분) · 접안렌즈 내 수 분 간격으로 위치 이동 확인 가능
          </span>
        </div>
      )}

      {/* Optical Orientation */}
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
        <div className="grid grid-cols-3 gap-1">
          {ORIENTATION_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setOrientation(opt.id)}
              className={`py-1 px-1 border text-[10px] font-medium cursor-pointer truncate ${
                orientation === opt.id ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2-Column Viewport: Left = Star-Field Track & Blink Comparator, Right = Top-Down Ecliptic Minimap */}
      <div className="grid grid-cols-2 gap-1.5">
        {/* Left: Star-Field Finder + Blink Comparator */}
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
              <Crosshair className="w-2.5 h-2.5 text-amber-400" />
              <span>항성 추적 ({finderFovDeg}°)</span>
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              {([5, 1, 0.3] as const).map((fov) => (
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

          <svg viewBox={`0 0 ${findW} ${findH}`} className="w-full h-auto block select-none flex-1">
            <defs>
              <clipPath id={finderClipId}>
                <circle cx={findCx} cy={findCy} r={findR} />
              </clipPath>
            </defs>

            <circle
              cx={findCx}
              cy={findCy}
              r={findR}
              fill={isRed ? '#070101' : '#030712'}
              stroke={isRed ? 'rgba(248,113,113,0.45)' : 'rgba(251,191,36,0.4)'}
              strokeWidth={1}
            />

            <g clipPath={`url(#${finderClipId})`}>
              {/* Background Stars (fixed during Blink!) */}
              {finderStars.map((st) => {
                const pt = skyToXY(st.dEastDeg, st.dNorthDeg);
                const r = Math.max(0.75, Math.min(3.5, (12 - st.mag) * 0.38));
                return (
                  <circle
                    key={st.id}
                    cx={pt.x}
                    cy={pt.y}
                    r={r}
                    fill={isRed ? '#FCA5A5' : starBvToHex(st.bv)}
                    opacity={st.mag > 10 ? 0.7 : 0.95}
                  />
                );
              })}

              {/* Motion track polyline + ticks */}
              {track.points.length >= 2 && (
                <g>
                  <polyline
                    points={track.points
                      .map((p) => {
                        const xy = skyToXY(p.dEastDeg, p.dNorthDeg);
                        return `${xy.x.toFixed(1)},${xy.y.toFixed(1)}`;
                      })
                      .join(' ')}
                    fill="none"
                    stroke={isRed ? '#F87171' : '#F59E0B'}
                    strokeDasharray="2.5 2"
                    strokeWidth={1.1}
                  />
                  {track.points.map((p) => {
                    const xy = skyToXY(p.dEastDeg, p.dNorthDeg);
                    return (
                      <circle
                        key={p.offsetHours}
                        cx={xy.x}
                        cy={xy.y}
                        r={p.offsetHours === 0 ? 1.8 : 1.3}
                        fill={p.offsetHours >= 0 ? (isRed ? '#FECACA' : '#FDE047') : '#94A3B8'}
                      />
                    );
                  })}
                </g>
              )}

              {/* Active Blink Asteroid Position */}
              <circle
                cx={activeAstXY.x}
                cy={activeAstXY.y}
                r={3.2}
                fill={blinkPhase === 0 ? (isRed ? '#EF4444' : '#FBBF24') : '#22D3EE'}
                stroke="#020617"
                strokeWidth={0.8}
              />
              <circle
                cx={activeAstXY.x}
                cy={activeAstXY.y}
                r={6.8}
                fill="none"
                stroke={blinkPhase === 0 ? (isRed ? '#FCA5A5' : '#FBBF24') : '#22D3EE'}
                strokeWidth={0.95}
              />
            </g>

            {/* Track span toggle & Blink indicator */}
            <text x={5} y={findH - 4} fill={blinkPhase === 0 ? '#FBBF24' : '#22D3EE'} fontSize={6.8} fontFamily="IBM Plex Mono, monospace">
              {blinkPhase === 0 ? '현재 시각' : `+${blinkStepHours}시간 후`}
            </text>
            <g
              onClick={() => setTrackSpanMode((m) => (m === '6h' ? '7d' : '6h'))}
              className="cursor-pointer"
            >
              <text x={findW - 5} y={findH - 4} textAnchor="end" fill="#CBD5E1" fontSize={6.8} fontFamily="IBM Plex Mono, monospace">
                궤적: {trackSpanMode === '6h' ? '±6h (1h)' : '±7d (1d)'}
              </text>
            </g>
          </svg>
        </div>

        {/* Right: Top-Down Ecliptic Orbital Minimap */}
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
            <span className="font-semibold truncate">태양계 공전 미니맵</span>
            <span className="font-mono text-[8.5px] text-amber-300 shrink-0">
              i={orbitData ? `${orbitData.inclinationDeg.toFixed(1)}°` : '—'}
            </span>
          </div>

          <svg viewBox={`0 0 ${mapW} ${mapH}`} className="w-full h-auto block select-none flex-1">
            {/* Earth 1 AU orbit */}
            <circle
              cx={mapCx}
              cy={mapCy}
              r={1.0 * auScale}
              fill="none"
              stroke="rgba(56,189,248,0.34)"
              strokeDasharray="2.5 2"
              strokeWidth={0.85}
            />
            {/* Asteroid orbit */}
            {orbitData && orbitData.orbitPoints.length > 2 && (
              <polygon
                points={orbitData.orbitPoints
                  .map((p) => {
                    const xy = toOrbXY(p.x, p.y);
                    return `${xy.x.toFixed(1)},${xy.y.toFixed(1)}`;
                  })
                  .join(' ')}
                fill="none"
                stroke={isRed ? 'rgba(252,165,165,0.55)' : 'rgba(251,191,36,0.55)'}
                strokeWidth={1.05}
              />
            )}

            {/* Earth -> Asteroid sightline */}
            {orbitData && (() => {
              const ePt = toOrbXY(orbitData.earthXY.x, orbitData.earthXY.y);
              const bPt = toOrbXY(orbitData.bodyXY.x, orbitData.bodyXY.y);
              return (
                <>
                  <line
                    x1={ePt.x}
                    y1={ePt.y}
                    x2={bPt.x}
                    y2={bPt.y}
                    stroke={isRed ? '#FCA5A5' : '#22D3EE'}
                    strokeDasharray="2 2"
                    strokeWidth={0.95}
                  />
                  <circle cx={ePt.x} cy={ePt.y} r={3.2} fill={isRed ? '#F87171' : '#38BDF8'} stroke="#020617" strokeWidth={0.7} />
                  <circle cx={bPt.x} cy={bPt.y} r={3.8} fill={isRed ? '#FECACA' : '#FBBF24'} stroke="#020617" strokeWidth={0.8} />
                </>
              );
            })()}

            {/* Sun */}
            <circle cx={mapCx} cy={mapCy} r={4.2} fill={isRed ? '#EF4444' : '#FACC15'} />
            <text x={5} y={mapH - 4} fill="#94A3B8" fontSize={6.8} fontFamily="IBM Plex Mono, monospace">
              Δ {liveBody.distAu.toFixed(2)}AU ({distMillionKm.toFixed(0)}M km)
            </text>
          </svg>
        </div>
      </div>

      {/* Interactive Blink Comparator Control Strip */}
      <div className={`border p-2 space-y-1.5 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className="flex items-center justify-between gap-1 text-[10px]">
          <span className={`font-semibold flex items-center gap-1 ${ui.textPrimary}`}>
            <Repeat className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
            <span>블링크 비교 (Blink Comparator)</span>
          </span>
          <div className="flex items-center gap-1">
            {([1, 3] as const).map((hr) => (
              <button
                key={hr}
                type="button"
                onClick={() => setBlinkStepHours(hr)}
                className={`px-1.5 py-0.5 border text-[9px] font-mono cursor-pointer ${
                  blinkStepHours === hr ? ui.buttonActive : ui.buttonIdle
                }`}
                style={{ borderRadius: '3px' }}
              >
                +{hr}시간
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => {
              setAutoBlink(false);
              setBlinkPhase(0);
            }}
            className={`py-1 px-1.5 border text-[10px] font-medium cursor-pointer ${
              !autoBlink && blinkPhase === 0 ? ui.buttonActive : ui.buttonIdle
            }`}
            style={{ borderRadius: '4px' }}
          >
            현재 시각
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoBlink(false);
              setBlinkPhase(1);
            }}
            className={`py-1 px-1.5 border text-[10px] font-medium cursor-pointer ${
              !autoBlink && blinkPhase === 1 ? ui.buttonActive : ui.buttonIdle
            }`}
            style={{ borderRadius: '4px' }}
          >
            +{blinkStepHours}시간 후
          </button>
          <button
            type="button"
            onClick={() => setAutoBlink((v) => !v)}
            className={`py-1 px-1.5 border text-[10px] font-medium cursor-pointer ${
              autoBlink ? ui.buttonActive : ui.buttonIdle
            }`}
            style={{ borderRadius: '4px' }}
          >
            {autoBlink ? '자동 깜빡임 ON' : '자동 깜빡임'}
          </button>
        </div>

        {/* 4 Key Telemetry Cards */}
        <div className="grid grid-cols-4 gap-1 text-[9.5px] font-mono tabular-nums pt-0.5">
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>이동 속도</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {motion.rateArcsecPerHr.toFixed(1)}″/h
            </div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>방향 (PA)</div>
            <div className={`font-semibold ${ui.textPrimary}`}>{motion.paDeg.toFixed(0)}°</div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>실시등급</div>
            <div className={`font-semibold ${ui.textPrimary}`}>{liveBody.mag.toFixed(1)}m</div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>태양 이각</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {liveBody.elongationDeg.toFixed(0)}°
            </div>
          </div>
        </div>
      </div>

      {/* Annual Opposition & Magnitude Lightcurve */}
      {lightcurve && (
        <div className={`border p-2 space-y-1 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span className={`font-semibold ${ui.textPrimary}`}>
              연간 광도 곡선 (±180일 · 충 피크 클릭 이동)
            </span>
            <button
              type="button"
              onClick={() =>
                applySimTime(
                  (lightcurve.oppositionPoint ?? lightcurve.brightestPoint).timestampMs
                )
              }
              className={`font-mono text-[9px] underline underline-offset-2 cursor-pointer ${ui.accentText}`}
            >
              최대광도 {lightcurve.minMag.toFixed(1)}m ({formatShortDate(lightcurve.brightestPoint.timestampMs)})
            </button>
          </div>

          <div
            className={`border overflow-hidden ${stageBorder}`}
            style={{ background: stageBg, borderRadius: '5px' }}
          >
            <svg viewBox={`0 0 ${lcW} ${lcH}`} className="w-full h-auto block select-none">
              {(() => {
                const spanMag = Math.max(0.8, lightcurve.maxMag - lightcurve.minMag);
                const yMin = lightcurve.minMag - spanMag * 0.12;
                const yMax = lightcurve.maxMag + spanMag * 0.12;
                const toX = (offDays: number) => lcPadL + ((offDays + 180) / 360) * lcPlotW;
                const toY = (m: number) => lcPadT + ((m - yMin) / Math.max(0.2, yMax - yMin)) * lcPlotH;
                const poly = lightcurve.points
                  .map((p) => `${toX(p.offsetDays).toFixed(1)},${toY(p.mag).toFixed(1)}`)
                  .join(' ');
                const peak = lightcurve.brightestPoint;
                return (
                  <>
                    <line x1={lcPadL} y1={toY(lightcurve.minMag)} x2={lcW - lcPadR} y2={toY(lightcurve.minMag)} stroke="rgba(148,163,184,0.16)" strokeWidth={0.7} />
                    <text x={lcPadL - 3} y={toY(lightcurve.minMag) + 2.5} textAnchor="end" fill="#94A3B8" fontSize={7.2} fontFamily="IBM Plex Mono, monospace">
                      {lightcurve.minMag.toFixed(1)}
                    </text>
                    <text x={lcPadL - 3} y={toY(lightcurve.maxMag) + 2.5} textAnchor="end" fill="#94A3B8" fontSize={7.2} fontFamily="IBM Plex Mono, monospace">
                      {lightcurve.maxMag.toFixed(1)}
                    </text>
                    <line x1={toX(0)} y1={lcPadT} x2={toX(0)} y2={lcPadT + lcPlotH} stroke="#22D3EE" strokeDasharray="2.5 2" strokeWidth={1} />
                    <polyline points={poly} fill="none" stroke={isRed ? '#FCA5A5' : '#FBBF24'} strokeWidth={1.6} />
                    <circle cx={toX(peak.offsetDays)} cy={toY(peak.mag)} r={3} fill="#34D399" stroke="#020617" strokeWidth={0.8} />
                    <text x={lcPadL} y={lcH - 4} fill="#94A3B8" fontSize={7} fontFamily="IBM Plex Mono, monospace">-180d</text>
                    <text x={toX(0)} y={lcH - 4} textAnchor="middle" fill="#22D3EE" fontSize={7} fontFamily="IBM Plex Mono, monospace">현재</text>
                    <text x={lcW - lcPadR} y={lcH - 4} textAnchor="end" fill="#94A3B8" fontSize={7} fontFamily="IBM Plex Mono, monospace">+180d</text>
                  </>
                );
              })()}
            </svg>
          </div>
        </div>
      )}

      {/* Guides */}
      <div className={`border p-2 space-y-1 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className={`text-[10.5px] font-semibold mb-1 flex items-center gap-1 ${ui.textPrimary}`}>
          <Sparkles className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
          <span>소행성 · 왜소행성 관측 가이드</span>
        </div>
        {ASTEROID_GUIDES.map((g) => {
          const isOpen = openGuideId === g.id;
          return (
            <div key={g.id} className={`border-t first:border-t-0 pt-1 first:pt-0 ${ui.divider}`}>
              <button
                type="button"
                onClick={() => setOpenGuideId(isOpen ? null : g.id)}
                aria-expanded={isOpen}
                className="w-full py-0.5 flex items-center justify-between gap-1.5 text-left cursor-pointer"
              >
                <span className={`text-[10.5px] font-medium ${ui.textPrimary}`}>{g.title}</span>
                <ChevronDown
                  className={`w-3 h-3 shrink-0 transition-transform ${
                    isOpen ? '' : '-rotate-90'
                  } ${ui.textMuted}`}
                />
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
    </div>
  );
}
