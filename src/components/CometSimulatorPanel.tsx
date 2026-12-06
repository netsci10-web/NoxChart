import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  Clock,
  Crosshair,
  Eye,
  Maximize2,
  Minimize2,
  Repeat,
  Sparkles,
} from 'lucide-react';
import { CatalogSnapshot } from '../data/catalogLoader';
import { SolarSystemBody, ThemeMode } from '../types/astronomy';
import { DEG2RAD } from '../utils/astronomy';
import { formatUtTime } from '../utils/jupiterSatellites';
import {
  computeAnnualLightcurve,
  computeAtmosphericExtinction,
  computeBodyProperMotion,
  computeBodySkyTrack,
  estimateCometCobsMetrics,
  queryFieldDsos,
  queryFieldStars,
  starBvToHex,
} from '../utils/smallBodySim';
import { getSolarBodyOrbitalMinimapData, getSolarSystemBodies } from '../utils/solarSystem';
import { getUiTheme } from '../utils/themeClasses';
import { OpticalOrientation } from './JupiterSimulatorPanel';
import { SimulatorTimeStepper } from './SimulatorTimeStepper';

interface CometSimulatorPanelProps {
  body: SolarSystemBody;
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
}[] = [
  { id: 'upright', label: '정립', shortDesc: '맨눈 · 쌍안경 (+x, +y)', xSign: 1, ySign: 1 },
  { id: 'inverted', label: '상하좌우 반전', shortDesc: '반사 · 돕소니언 (-x, -y)', xSign: -1, ySign: -1 },
  { id: 'mirrored', label: '좌우 반전', shortDesc: '굴절 · SCT 천정미러 (-x, +y)', xSign: -1, ySign: 1 },
];

const COMET_GUIDES = [
  {
    id: 'dc',
    title: '혜성 응축도(DC 0~9)와 저고도 대기 소광 대처법',
    summary: '면광원 특성상 같은 등급의 별보다 2~3등급 어둡게 느껴짐 · 저배율·큰 사출동공 유리',
    detail:
      '혜성 코마는 넓게 퍼진 면광원이므로 DC(응축도)가 낮을수록 도심 광공해와 저고도 대기 소광에 급격히 묻힙니다. 쌍안경(7×50, 10×50)이나 대구경 망원경의 저배율(30~60배) 아이피스를 사용해 사출동공을 4~6mm로 확보하면 코마와 꼬리의 미세한 대비를 극대화할 수 있습니다.',
  },
  {
    id: 'photo',
    title: '스마트 망원경 & 천체사진 핵 추적·노출 가이드',
    summary: '고유운동 빠르면 장노출 시 핵이 늘어짐 · 단노출 다매 스택 권장',
    detail:
      '혜성은 배경 별과 다른 속도로 움직이므로 위 표기된 "핵 흐름 한계 노출"을 넘기면 혜성 핵이 길쭉하게 흐릅니다. 스마트 망원경(Seestar/Dwarf 등)이나 일반 적도의 촬영 시 10~30초 단노출을 여러 장 찍어 혜성 기준 스택(Comet Align)하면 이온·먼지 꼬리를 또렷이 살릴 수 있습니다.',
  },
] as const;

const DAY_MS = 86400000;

function formatShortDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export function CometSimulatorPanel({
  body,
  chartTimestampMs,
  observerLatDeg,
  observerLonDeg,
  catalogs,
  theme,
  expanded = false,
  onToggleExpanded,
  onApplyToChartTime,
}: CometSimulatorPanelProps) {
  const ui = getUiTheme(theme);
  const svgUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const finderClipId = `${svgUid}-cmt-clip`;
  const comaGradId = `${svgUid}-cmt-coma`;
  const ionGradId = `${svgUid}-cmt-ion`;
  const dustGradId = `${svgUid}-cmt-dust`;

  const [simTimeMs, setSimTimeMs] = useState<number>(chartTimestampMs);
  const [syncWithChart, setSyncWithChart] = useState<boolean>(true);
  const [orientation, setOrientation] = useState<OpticalOrientation>('upright');
  const [finderFovDeg, setFinderFovDeg] = useState<6 | 5 | 1>(5);
  const [trackSpanMode, setTrackSpanMode] = useState<'12h' | '7d'>('12h');
  const [blinkPhase, setBlinkPhase] = useState<0 | 1>(0);
  const [autoBlink, setAutoBlink] = useState<boolean>(false);
  const [openGuideId, setOpenGuideId] = useState<string | null>('dc');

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
    if (!autoBlink) return;
    const id = window.setInterval(() => setBlinkPhase((p) => (p === 0 ? 1 : 0)), 700);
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

  const cobsMetrics = useMemo(
    () => estimateCometCobsMetrics(liveBody, motion),
    [liveBody, motion]
  );

  const extinction = useMemo(
    () =>
      computeAtmosphericExtinction(
        liveBody.ra,
        liveBody.dec,
        liveBody.mag,
        simTimeMs,
        observerLatDeg,
        observerLonDeg,
        0.25
      ),
    [liveBody.ra, liveBody.dec, liveBody.mag, simTimeMs, observerLatDeg, observerLonDeg]
  );

  const trackOffsetsHours = useMemo(
    () =>
      trackSpanMode === '12h'
        ? [-12, -9, -6, -3, -1, 0, 1, 3, 6, 9, 12]
        : [-7, -5, -3, -1, 0, 1, 3, 5, 7].map((d) => d * 24),
    [trackSpanMode]
  );

  const track = useMemo(
    () =>
      computeBodySkyTrack(
        body.id,
        simTimeMs,
        trackSpanMode === '12h' ? 12 : 7 * 24,
        trackOffsetsHours
      ),
    [body.id, simTimeMs, trackSpanMode, trackOffsetsHours]
  );

  const blinkOffset = useMemo(() => {
    const pt = track.points.find((p) => Math.abs(p.offsetHours - 1) < 0.05);
    if (pt) return { dEastDeg: pt.dEastDeg, dNorthDeg: pt.dNorthDeg };
    return {
      dEastDeg: motion.dEastArcsecPerHr / 3600,
      dNorthDeg: motion.dNorthArcsecPerHr / 3600,
    };
  }, [track.points, motion]);

  const finderStars = useMemo(
    () =>
      queryFieldStars(
        liveBody.ra,
        liveBody.dec,
        finderFovDeg * 0.68,
        catalogs,
        finderFovDeg <= 1 ? 12.2 : 10.2,
        240
      ),
    [
      Math.round(liveBody.ra * 25),
      Math.round(liveBody.dec * 25),
      finderFovDeg,
      catalogs.brightStars,
      catalogs.deepStars,
      catalogs.gaiaStars,
    ]
  );

  const fieldDsos = useMemo(
    () => queryFieldDsos(liveBody.ra, liveBody.dec, finderFovDeg * 0.65, catalogs, 12.5),
    [
      Math.round(liveBody.ra * 25),
      Math.round(liveBody.dec * 25),
      finderFovDeg,
      catalogs.dsosBright,
      catalogs.caldwell,
      catalogs.dsosDeep,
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

  // Left: Coma + Ion/Dust Tail Real-Time Vector Star-Field View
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

  const cometOrigin =
    blinkPhase === 0 ? { x: findCx, y: findCy } : skyToXY(blinkOffset.dEastDeg, blinkOffset.dNorthDeg);

  // Tail geometry in SVG pixels using exact ionTailPaDeg & dustTailPaDeg
  const ionPaRad = (liveBody.cometVector?.ionTailPaDeg ?? cobsMetrics.tailPaDeg) * DEG2RAD;
  const dustPaRad = (liveBody.cometVector?.dustTailPaDeg ?? (cobsMetrics.tailPaDeg + 14)) * DEG2RAD;
  const ionLenPx = Math.max(22, Math.min(findR * 0.85, cobsMetrics.ionTailDeg * degToPx));
  const dustLenPx = Math.max(18, Math.min(findR * 0.78, cobsMetrics.dustTailDeg * degToPx));

  const paToSvgUnit = (paRad: number) => ({
    ux: -Math.sin(paRad) * orientMeta.xSign,
    uy: -Math.cos(paRad) * orientMeta.ySign,
  });

  const ionDir = paToSvgUnit(ionPaRad);
  const dustDir = paToSvgUnit(dustPaRad);
  const ionTip = {
    x: cometOrigin.x + ionDir.ux * ionLenPx,
    y: cometOrigin.y + ionDir.uy * ionLenPx,
  };
  const dustTip = {
    x: cometOrigin.x + dustDir.ux * dustLenPx,
    y: cometOrigin.y + dustDir.uy * dustLenPx,
  };
  const dustPerp = { x: -dustDir.uy, y: dustDir.ux };
  const dustSpread = Math.max(6, dustLenPx * 0.24);
  const dustPath = `M ${cometOrigin.x.toFixed(1)} ${cometOrigin.y.toFixed(1)} Q ${(
    cometOrigin.x +
    dustDir.ux * dustLenPx * 0.55 +
    dustPerp.x * dustSpread * 0.4
  ).toFixed(1)} ${(
    cometOrigin.y +
    dustDir.uy * dustLenPx * 0.55 +
    dustPerp.y * dustSpread * 0.4
  ).toFixed(1)} ${(dustTip.x + dustPerp.x * dustSpread).toFixed(1)} ${(
    dustTip.y +
    dustPerp.y * dustSpread
  ).toFixed(1)} L ${(dustTip.x - dustPerp.x * dustSpread * 0.45).toFixed(1)} ${(
    dustTip.y -
    dustPerp.y * dustSpread * 0.45
  ).toFixed(1)} Z`;

  const comaRadiusPx = Math.max(6, Math.min(18, (cobsMetrics.comaArcmin / 120) * degToPx + 5));

  // Right: Top-Down Orbital & Anti-Solar Tail Minimap
  const mapW = expanded ? 280 : 168;
  const mapH = expanded ? 228 : 178;
  const mapCx = mapW / 2;
  const mapCy = mapH / 2;
  const maxAuExtent = useMemo(() => {
    if (!orbitData) return 3.2;
    let m = 1.45;
    m = Math.max(m, Math.hypot(orbitData.bodyXY.x, orbitData.bodyXY.y) * 1.35);
    if (orbitData.perihelionXY) {
      m = Math.max(m, Math.hypot(orbitData.perihelionXY.x, orbitData.perihelionXY.y) * 1.4);
    }
    return Math.min(12, Math.max(2.0, m));
  }, [orbitData]);
  const auScale = (Math.min(mapW, mapH) * 0.4) / maxAuExtent;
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

  const nearestDso = fieldDsos[0] ?? null;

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
              className={`px-1.5 py-0.5 border text-[10px] font-medium cursor-pointer ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              Now
            </button>
            <label
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 border text-[10px] font-medium cursor-pointer select-none whitespace-nowrap ${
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
                className={`p-1 border cursor-pointer ${ui.buttonIdle}`}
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
              { label: '-3d', ms: -3 * DAY_MS },
              { label: '-1d', ms: -DAY_MS },
              { label: '-3h', ms: -3 * 3600000 },
              { label: '+3h', ms: 3 * 3600000 },
              { label: '+1d', ms: DAY_MS },
              { label: '+3d', ms: 3 * DAY_MS },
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

      {/* Solar Proximity / DSO Conjunction Alerts */}
      {liveBody.elongationDeg < 20 && (
        <div
          className={`px-2 py-1 border flex items-center gap-1.5 text-[10px] ${
            isRed
              ? 'bg-red-950/80 border-red-600 text-red-200'
              : 'bg-rose-950/60 border-rose-500/50 text-rose-200'
          }`}
          style={{ borderRadius: '6px' }}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
          <span>
            태양 근접 주의 (이각 {liveBody.elongationDeg.toFixed(1)}°) · 박명 저고도 관측 시 태양 직시 금지
          </span>
        </div>
      )}

      {nearestDso && nearestDso.sepDeg <= 2.5 && (
        <div
          className={`px-2 py-1 border flex items-center justify-between gap-1.5 text-[10px] ${
            isRed
              ? 'bg-red-950/60 border-red-800 text-red-200'
              : 'bg-cyan-950/50 border-cyan-500/45 text-cyan-200'
          }`}
          style={{ borderRadius: '6px' }}
        >
          <span className="truncate font-medium">
            ✨ DSO 근접 포착: {nearestDso.label} ({nearestDso.mag.toFixed(1)}m)
          </span>
          <span className="font-mono text-[9.5px] shrink-0">
            이격 {nearestDso.sepDeg < 1 ? `${(nearestDso.sepDeg * 60).toFixed(0)}′` : `${nearestDso.sepDeg.toFixed(2)}°`}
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

      {/* 2-Column Viewport: Left = Coma & Ion/Dust Tail Star-Field View, Right = Orbital & Tail Vector Minimap */}
      <div className="grid grid-cols-2 gap-1.5">
        {/* Left: Coma + Ion/Dust Tail on real Star + DSO field */}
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
              <Crosshair className="w-2.5 h-2.5 text-cyan-400" />
              <span>코마 · 꼬리 ({finderFovDeg}°)</span>
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              {([6, 5, 1] as const).map((fov) => (
                <button
                  key={fov}
                  type="button"
                  onClick={() => setFinderFovDeg(fov)}
                  title={fov === 6 ? '쌍안경 6°' : fov === 5 ? '파인더 5°' : '망원경 1°'}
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
              <radialGradient id={comaGradId} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={isRed ? '#FECACA' : '#FFFFFF'} stopOpacity="0.95" />
                <stop offset="32%" stopColor={isRed ? '#F87171' : '#5EEAD4'} stopOpacity="0.65" />
                <stop offset="100%" stopColor={isRed ? '#7F1D1D' : '#0D9488'} stopOpacity="0" />
              </radialGradient>
              <linearGradient
                id={ionGradId}
                x1={cometOrigin.x}
                y1={cometOrigin.y}
                x2={ionTip.x}
                y2={ionTip.y}
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor={isRed ? '#FCA5A5' : '#38BDF8'} stopOpacity="0.72" />
                <stop offset="100%" stopColor={isRed ? '#EF4444' : '#38BDF8'} stopOpacity="0" />
              </linearGradient>
              <linearGradient
                id={dustGradId}
                x1={cometOrigin.x}
                y1={cometOrigin.y}
                x2={dustTip.x}
                y2={dustTip.y}
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor={isRed ? '#F87171' : '#FDE68A'} stopOpacity="0.48" />
                <stop offset="100%" stopColor={isRed ? '#991B1B' : '#F59E0B'} stopOpacity="0" />
              </linearGradient>
            </defs>

            <circle
              cx={findCx}
              cy={findCy}
              r={findR}
              fill={isRed ? '#070101' : '#030712'}
              stroke={isRed ? 'rgba(248,113,113,0.45)' : 'rgba(103,232,249,0.42)'}
              strokeWidth={1}
            />

            <g clipPath={`url(#${finderClipId})`}>
              {/* Background Stars */}
              {finderStars.map((st) => {
                const pt = skyToXY(st.dEastDeg, st.dNorthDeg);
                const r = Math.max(0.7, Math.min(3.4, (11.5 - st.mag) * 0.38));
                return (
                  <circle
                    key={st.id}
                    cx={pt.x}
                    cy={pt.y}
                    r={r}
                    fill={isRed ? '#FCA5A5' : starBvToHex(st.bv)}
                    opacity={st.mag > 9.5 ? 0.7 : 0.94}
                  />
                );
              })}

              {/* Nearby DSO markers (Messier / NGC conjunction) */}
              {fieldDsos.map((d) => {
                const pt = skyToXY(d.dEastDeg, d.dNorthDeg);
                return (
                  <g key={d.id}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={4}
                      fill="none"
                      stroke={isRed ? '#FCA5A5' : '#C084FC'}
                      strokeDasharray="1.8 1.5"
                      strokeWidth={0.9}
                    />
                    <text
                      x={pt.x + 5}
                      y={pt.y + 2.5}
                      fill={isRed ? '#FECACA' : '#E9D5FF'}
                      fontSize={6.8}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {d.id}
                    </text>
                  </g>
                );
              })}

              {/* Track */}
              {track.points.length >= 2 && (
                <polyline
                  points={track.points
                    .map((p) => {
                      const xy = skyToXY(p.dEastDeg, p.dNorthDeg);
                      return `${xy.x.toFixed(1)},${xy.y.toFixed(1)}`;
                    })
                    .join(' ')}
                  fill="none"
                  stroke={isRed ? 'rgba(248,113,113,0.65)' : 'rgba(103,232,249,0.58)'}
                  strokeDasharray="2.5 2"
                  strokeWidth={1}
                />
              )}

              {/* Type II Curved Dust Tail */}
              <path d={dustPath} fill={`url(#${dustGradId})`} />

              {/* Type I Straight Blue Ion Tail */}
              <line
                x1={cometOrigin.x}
                y1={cometOrigin.y}
                x2={ionTip.x}
                y2={ionTip.y}
                stroke={`url(#${ionGradId})`}
                strokeWidth={2.4}
                strokeLinecap="round"
              />

              {/* Green/Cyan Coma + Bright Pseudo-Nucleus */}
              <circle cx={cometOrigin.x} cy={cometOrigin.y} r={comaRadiusPx} fill={`url(#${comaGradId})`} />
              <circle cx={cometOrigin.x} cy={cometOrigin.y} r={2.0} fill="#FFFFFF" />
            </g>

            {/* Footer controls */}
            <text x={5} y={findH - 4} fill="#67E8F9" fontSize={6.8} fontFamily="IBM Plex Mono, monospace">
              PA {cobsMetrics.tailPaDeg.toFixed(0)}° {blinkPhase === 1 ? '(+1h)' : ''}
            </text>
            <g
              onClick={() => setTrackSpanMode((m) => (m === '12h' ? '7d' : '12h'))}
              className="cursor-pointer"
            >
              <text x={findW - 5} y={findH - 4} textAnchor="end" fill="#CBD5E1" fontSize={6.8} fontFamily="IBM Plex Mono, monospace">
                궤적: {trackSpanMode === '12h' ? '±12h' : '±7d'}
              </text>
            </g>
          </svg>
        </div>

        {/* Right: Top-Down Orbital & Anti-Solar Tail Vector Minimap */}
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
            <span className="font-semibold truncate">공전 궤도 & 반태양 꼬리</span>
            <span className="font-mono text-[8.5px] text-cyan-300 shrink-0">
              q={orbitData ? `${orbitData.perihelionAu.toFixed(2)}AU` : '—'}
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
            {/* Comet orbit */}
            {orbitData && orbitData.orbitPoints.length > 2 && (
              orbitData.isClosedOrbit ? (
                <polygon
                  points={orbitData.orbitPoints
                    .map((p) => {
                      const xy = toOrbXY(p.x, p.y);
                      return `${xy.x.toFixed(1)},${xy.y.toFixed(1)}`;
                    })
                    .join(' ')}
                  fill="none"
                  stroke={isRed ? 'rgba(252,165,165,0.5)' : 'rgba(103,232,249,0.5)'}
                  strokeWidth={1}
                />
              ) : (
                <polyline
                  points={orbitData.orbitPoints
                    .map((p) => {
                      const xy = toOrbXY(p.x, p.y);
                      return `${xy.x.toFixed(1)},${xy.y.toFixed(1)}`;
                    })
                    .join(' ')}
                  fill="none"
                  stroke={isRed ? 'rgba(252,165,165,0.55)' : 'rgba(103,232,249,0.55)'}
                  strokeWidth={1.1}
                />
              )
            )}

            {/* Perihelion Pin, Earth, Comet & Anti-Solar Tail Vector */}
            {orbitData && (() => {
              const ePt = toOrbXY(orbitData.earthXY.x, orbitData.earthXY.y);
              const cPt = toOrbXY(orbitData.bodyXY.x, orbitData.bodyXY.y);
              const rLen = Math.hypot(orbitData.bodyXY.x, orbitData.bodyXY.y) || 1;
              const tailEnd = toOrbXY(
                orbitData.bodyXY.x + (orbitData.bodyXY.x / rLen) * (maxAuExtent * 0.28),
                orbitData.bodyXY.y + (orbitData.bodyXY.y / rLen) * (maxAuExtent * 0.28)
              );
              const periPt = orbitData.perihelionXY
                ? toOrbXY(orbitData.perihelionXY.x, orbitData.perihelionXY.y)
                : null;
              return (
                <>
                  {periPt && (
                    <g>
                      <circle cx={periPt.x} cy={periPt.y} r={2.2} fill="#F59E0B" />
                      <text x={periPt.x + 4} y={periPt.y + 2} fill="#FCD34D" fontSize={6.6} fontFamily="IBM Plex Mono, monospace">
                        Tp
                      </text>
                    </g>
                  )}
                  <line x1={cPt.x} y1={cPt.y} x2={tailEnd.x} y2={tailEnd.y} stroke={isRed ? '#FCA5A5' : '#38BDF8'} strokeWidth={2} strokeLinecap="round" opacity={0.85} />
                  <line x1={ePt.x} y1={ePt.y} x2={cPt.x} y2={cPt.y} stroke="rgba(148,163,184,0.35)" strokeDasharray="2 2" strokeWidth={0.8} />
                  <circle cx={ePt.x} cy={ePt.y} r={3.2} fill={isRed ? '#F87171' : '#38BDF8'} stroke="#020617" strokeWidth={0.7} />
                  <circle cx={cPt.x} cy={cPt.y} r={3.6} fill={isRed ? '#FECACA' : '#5EEAD4'} stroke="#020617" strokeWidth={0.8} />
                </>
              );
            })()}

            <circle cx={mapCx} cy={mapCy} r={4.2} fill={isRed ? '#EF4444' : '#FACC15'} />
            <text x={5} y={mapH - 4} fill="#94A3B8" fontSize={6.8} fontFamily="IBM Plex Mono, monospace">
              r {(liveBody.helioDistAu ?? orbitData?.helioDistAu ?? 1).toFixed(2)}AU · Δ {liveBody.distAu.toFixed(2)}AU
            </text>
          </svg>
        </div>
      </div>

      {/* COBS Standard Metrics & Blink + Atmospheric Extinction */}
      <div className={`border p-2 space-y-1.5 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className="flex items-center justify-between gap-1 text-[10px]">
          <span className={`font-semibold ${ui.textPrimary}`}>
            COBS 표준 관측 제원 · 대기 소광 보정
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setAutoBlink(false);
                setBlinkPhase((p) => (p === 0 ? 1 : 0));
              }}
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 border text-[9px] cursor-pointer ${
                blinkPhase === 1 ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '3px' }}
            >
              <Repeat className="w-2.5 h-2.5" />
              <span>{blinkPhase === 0 ? '현재↔+1h' : '+1h 표시중'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAutoBlink((v) => !v)}
              className={`px-1.5 py-0.5 border text-[9px] cursor-pointer ${
                autoBlink ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '3px' }}
            >
              {autoBlink ? '자동 ON' : '자동'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1 text-[9.5px] font-mono tabular-nums">
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>통합 m1 / 핵 m2</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {cobsMetrics.m1.toFixed(1)} / {cobsMetrics.m2.toFixed(1)}
            </div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>코마 / DC</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {cobsMetrics.comaArcmin}′ · DC{cobsMetrics.dc}
            </div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>고도 / 체감</div>
            <div className={`font-semibold ${extinction.aboveHorizon ? ui.textPrimary : 'text-rose-400'}`}>
              {extinction.altDeg.toFixed(0)}° ·{' '}
              {extinction.aboveHorizon ? `${extinction.perceivedMag.toFixed(1)}m` : '지평아래'}
            </div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>고유운동</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {motion.rateArcsecPerMin.toFixed(2)}″/m
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 text-[9.5px]">
          <span className={`truncate ${ui.textSecondary}`}>{cobsMetrics.dcDescKo}</span>
          <span className={`inline-flex items-center gap-1 font-mono text-[9px] shrink-0 ${ui.accentText}`}>
            <Camera className="w-2.5 h-2.5" />
            <span>흐름한계 ~{cobsMetrics.maxUnguidedExpSec}초</span>
          </span>
        </div>
      </div>

      {/* Annual Perihelion Lightcurve */}
      {lightcurve && (
        <div className={`border p-2 space-y-1 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span className={`font-semibold ${ui.textPrimary}`}>
              근일점 광도 변화 (±180일)
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {orbitData?.perihelionMs && (
                <button
                  type="button"
                  onClick={() => applySimTime(orbitData.perihelionMs!)}
                  className="font-mono text-[9px] text-amber-300 underline underline-offset-2 cursor-pointer"
                >
                  근일점 {formatShortDate(orbitData.perihelionMs)}
                </button>
              )}
              <button
                type="button"
                onClick={() => applySimTime(lightcurve.brightestPoint.timestampMs)}
                className={`font-mono text-[9px] underline underline-offset-2 cursor-pointer ${ui.accentText}`}
              >
                최대 {lightcurve.minMag.toFixed(1)}m
              </button>
            </div>
          </div>

          <div
            className={`border overflow-hidden ${stageBorder}`}
            style={{ background: stageBg, borderRadius: '5px' }}
          >
            <svg viewBox={`0 0 ${lcW} ${lcH}`} className="w-full h-auto block select-none">
              {(() => {
                const spanMag = Math.max(1.0, lightcurve.maxMag - lightcurve.minMag);
                const yMin = lightcurve.minMag - spanMag * 0.12;
                const yMax = lightcurve.maxMag + spanMag * 0.12;
                const toX = (offDays: number) => lcPadL + ((offDays + 180) / 360) * lcPlotW;
                const toY = (m: number) => lcPadT + ((m - yMin) / Math.max(0.2, yMax - yMin)) * lcPlotH;
                const poly = lightcurve.points
                  .map((p) => `${toX(p.offsetDays).toFixed(1)},${toY(p.mag).toFixed(1)}`)
                  .join(' ');
                const peak = lightcurve.brightestPoint;
                const tpOffDays = orbitData?.perihelionMs
                  ? (orbitData.perihelionMs - simTimeMs) / DAY_MS
                  : null;
                return (
                  <>
                    <text x={lcPadL - 3} y={toY(lightcurve.minMag) + 2.5} textAnchor="end" fill="#94A3B8" fontSize={7.2} fontFamily="IBM Plex Mono, monospace">
                      {lightcurve.minMag.toFixed(1)}
                    </text>
                    <text x={lcPadL - 3} y={toY(lightcurve.maxMag) + 2.5} textAnchor="end" fill="#94A3B8" fontSize={7.2} fontFamily="IBM Plex Mono, monospace">
                      {lightcurve.maxMag.toFixed(1)}
                    </text>
                    {tpOffDays !== null && Math.abs(tpOffDays) <= 180 && (
                      <line
                        x1={toX(tpOffDays)}
                        y1={lcPadT}
                        x2={toX(tpOffDays)}
                        y2={lcPadT + lcPlotH}
                        stroke="#F59E0B"
                        strokeDasharray="2 2"
                        strokeWidth={1}
                      />
                    )}
                    <line x1={toX(0)} y1={lcPadT} x2={toX(0)} y2={lcPadT + lcPlotH} stroke="#22D3EE" strokeDasharray="2.5 2" strokeWidth={1} />
                    <polyline points={poly} fill="none" stroke={isRed ? '#FCA5A5' : '#5EEAD4'} strokeWidth={1.6} />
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
          <span>혜성 관측 · 촬영 특화 가이드</span>
        </div>
        {COMET_GUIDES.map((g) => {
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
