import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Eye,
  MapPin,
  Maximize2,
  Minimize2,
  Scale,
  Sparkles,
} from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import { formatUtDateTimeShort, formatUtTime } from '../utils/jupiterSatellites';
import {
  computeMarsLandmarkTransits,
  computeMarsSystem,
  findNextMarsOpposition,
  MARS_ALBEDO_REGIONS,
  MARS_MAX_DIAMETER_ARCSEC,
  MARS_ROTATION_PERIOD_LABEL,
  projectMarsSurfacePoint,
} from '../utils/marsSystem';
import { checkPlanetEventObservability } from '../utils/planetEventVisibility';
import { usePlanetPhotoDisc } from '../utils/planetTextureRenderer';
import { getUiTheme } from '../utils/themeClasses';
import { OpticalOrientation } from './JupiterSimulatorPanel';
import { SimulatorTargetHighlight, useEventTargetHighlight } from './SimulatorTargetHighlight';
import { SimulatorTimeStepper } from './SimulatorTimeStepper';

interface MarsSimulatorPanelProps {
  chartTimestampMs: number;
  observerLatDeg?: number;
  observerLonDeg?: number;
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
    leftDir: 'E (동)',
    rightDir: 'W (서)',
    topDir: 'N (북)',
    bottomDir: 'S (남)',
  },
  {
    id: 'inverted',
    label: '상하좌우 반전',
    shortDesc: '반사 · 돕소니언 (-x, -y)',
    xSign: -1,
    ySign: -1,
    leftDir: 'W (서)',
    rightDir: 'E (동)',
    topDir: 'S (남)',
    bottomDir: 'N (북)',
  },
  {
    id: 'mirrored',
    label: '좌우 반전',
    shortDesc: '굴절 · SCT 천정미러 (-x, +y)',
    xSign: -1,
    ySign: 1,
    leftDir: 'W (서)',
    rightDir: 'E (동)',
    topDir: 'N (북)',
    bottomDir: 'S (남)',
  },
];

const MARS_GUIDES = [
  {
    id: 'size',
    title: '시직경별 관측 난이도 가이드',
    summary: '6″ 미만(위상 확인) · 10~14″(극관·대시르티스) · 15″ 이상(충 최적기)',
    detail:
      '• 6″ 미만: 붉은 별 수준의 작은 원반으로 구(Quadrature) 부근의 찌그러진 위상 정도만 구분됩니다.\n• 10″~14″: 구경 100mm 이상에서 극관의 흰 반짝임과 대시르티스·아키달리아 등 대형 어두운 지형(마레)이 식별됩니다.\n• 15″ 이상(충 전후): 200~300배 고배율에서 극관 경계, 솔리스 라쿠스, 헬라스 분지 서리, 타르시스 산악 구름까지 세밀하게 관측할 수 있습니다.',
  },
  {
    id: 'filters',
    title: '행성 컬러 필터 활용법 (#21 · #23A · #80A)',
    summary: '주황/적색 필터는 지형 대비 극대화 · 청색 필터는 구름/먼지 폭풍 포착',
    detail:
      '• 주황(#21) · 적색(#23A) 필터: 붉은 사막과 어두운 현무암 지대(대시르티스, 메리디아니 만) 사이의 대비를 크게 높여 안시 관측에 가장 효과적입니다.\n• 청색(#80A) 필터: 지표면은 어둡게 가라앉고 대기 상층부의 하얀 산악 구름(올림푸스·타르시스 오후 구름), 극관 후드, 황사 먼지 폭풍(Dust Storm)이 도드라집니다.',
  },
] as const;

function formatLocalDateStr(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatLocalTime(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getLocalTzLabel(): string {
  return new Date().getTimezoneOffset() === -540 ? 'KST' : '로컬';
}

/**
 * Build a spherical-projected SVG polygon path for an albedo region on Mars's front hemisphere.
 * Vertices slightly behind the limb are smoothly clamped to the disc limb so shapes never pop abruptly.
 */
function buildProjectedAlbedoPath(
  points: [number, number][],
  cmWestDeg: number,
  subEarthLatDeg: number,
  cx: number,
  cy: number,
  radius: number,
  xSign: 1 | -1,
  ySign: 1 | -1
): string | null {
  const projected = points.map(([lonW, lat]) =>
    projectMarsSurfacePoint(lonW, lat, cmWestDeg, subEarthLatDeg)
  );
  if (!projected.some((p) => p.z > 0.02)) return null;

  const coords: [number, number][] = projected.map((p) => {
    let nx = p.x;
    let ny = p.y;
    if (p.z < 0) {
      const r2d = Math.hypot(nx, ny) || 1;
      nx = (nx / r2d) * 1.02;
      ny = (ny / r2d) * 1.02;
    }
    return [cx + nx * xSign * radius, cy - ny * ySign * radius];
  });

  return (
    coords
      .map(([px, py], idx) => `${idx === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`)
      .join(' ') + ' Z'
  );
}

/**
 * Build a spherical-projected polar cap polygon (ring of latitude +/- (90 - capRadiusDeg)).
 */
function buildPolarCapPath(
  pole: 'north' | 'south',
  capRadiusDeg: number,
  cmWestDeg: number,
  subEarthLatDeg: number,
  cx: number,
  cy: number,
  radius: number,
  xSign: 1 | -1,
  ySign: 1 | -1
): string | null {
  const latDeg = pole === 'north' ? 90 - capRadiusDeg : -90 + capRadiusDeg;
  const pts: { x: number; y: number; z: number }[] = [];
  const steps = 36;
  for (let i = 0; i < steps; i++) {
    const lon = (i / steps) * 360;
    pts.push(projectMarsSurfacePoint(lon, latDeg, cmWestDeg, subEarthLatDeg));
  }
  if (!pts.some((p) => p.z > -0.02)) return null;

  const coords = pts.map((p) => {
    let nx = p.x;
    let ny = p.y;
    if (p.z < 0) {
      const r2d = Math.hypot(nx, ny) || 1;
      nx = (nx / r2d) * 1.02;
      ny = (ny / r2d) * 1.02;
    }
    return [cx + nx * xSign * radius, cy - ny * ySign * radius] as [number, number];
  });

  return (
    coords
      .map(([px, py], idx) => `${idx === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`)
      .join(' ') + ' Z'
  );
}

/**
 * Build the unlit (night-side) shadow mask path over a circular disc of radius `r` centered at `(cx, cy)`.
 * `brightSide` = +1 means right side illuminated (left side shadowed); -1 means left side illuminated.
 */
function buildPhaseShadowPath(
  cx: number,
  cy: number,
  r: number,
  phaseFraction: number,
  brightSide: 1 | -1
): string | null {
  if (phaseFraction >= 0.996) return null;
  // Dark limb is opposite to brightSide
  const darkSide = -brightSide;
  // Semi-minor axis of terminator ellipse: cos(phaseAngle) = 2*k - 1
  const cosPhase = Math.max(-1, Math.min(1, 2 * phaseFraction - 1));
  const termRx = Math.max(0.2, Math.abs(cosPhase) * r);

  // Outer semicircle on the dark side from top (cx, cy - r) to bottom (cx, cy + r)
  const outerSweep = darkSide > 0 ? 1 : 0;
  // Terminator arc returning from bottom (cx, cy + r) to top (cx, cy - r):
  // For gibbous (k > 0.5, cosPhase > 0), terminator curves TOWARD the dark limb (shadow is a thin crescent).
  // For crescent (k < 0.5, cosPhase < 0), terminator curves TOWARD the bright limb (shadow covers > 50%).
  const termSweep =
    cosPhase >= 0 ? (darkSide > 0 ? 0 : 1) : darkSide > 0 ? 1 : 0;

  return [
    `M ${cx.toFixed(2)} ${(cy - r).toFixed(2)}`,
    `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 ${outerSweep} ${cx.toFixed(2)} ${(cy + r).toFixed(2)}`,
    `A ${termRx.toFixed(2)} ${r.toFixed(2)} 0 0 ${termSweep} ${cx.toFixed(2)} ${(cy - r).toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function MarsSimulatorPanel({
  chartTimestampMs,
  observerLatDeg = 37.5665,
  observerLonDeg = 126.978,
  theme,
  expanded = false,
  onToggleExpanded,
  onApplyToChartTime,
}: MarsSimulatorPanelProps) {
  const ui = getUiTheme(theme);
  const svgUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const discClipId = `${svgUid}-mars-disc-clip`;
  const bodyGradId = `${svgUid}-mars-body-grad`;
  const limbShadeId = `${svgUid}-mars-limb-shade`;
  const haloGradId = `${svgUid}-mars-halo`;

  const [simTimeMs, setSimTimeMs] = useState<number>(chartTimestampMs);
  const [syncWithChart, setSyncWithChart] = useState<boolean>(true);
  const [orientation, setOrientation] = useState<OpticalOrientation>('upright');
  const [fixedScale, setFixedScale] = useState<boolean>(false);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [openGuideId, setOpenGuideId] = useState<string | null>('size');
  const [expandedRightTab, setExpandedRightTab] = useState<'events' | 'guide'>('events');
  const [scrubBaseMs, setScrubBaseMs] = useState<number>(chartTimestampMs);

  const { highlight: targetHighlight, triggerHighlight } = useEventTargetHighlight<{
    kind: 'landmark' | 'globe';
    landmarkId?: string;
    label: string;
    color: string;
  }>(2000);

  const lastChartSyncRef = useRef<number>(chartTimestampMs);

  const applySimTime = useCallback(
    (nextMs: number, recenterScrub: boolean) => {
      setSimTimeMs(nextMs);
      if (recenterScrub) {
        setScrubBaseMs(nextMs);
      }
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
      setScrubBaseMs(chartTimestampMs);
    }
  }, [chartTimestampMs, syncWithChart]);

  const orientMeta = useMemo(
    () => ORIENTATION_OPTIONS.find((o) => o.id === orientation) ?? ORIENTATION_OPTIONS[0],
    [orientation]
  );

  const snapshot = useMemo(() => computeMarsSystem(simTimeMs), [simTimeMs]);

  // Compute next opposition only when day changes (fast & cached)
  const dayKey = Math.floor(simTimeMs / 86400000);
  const nextOpposition = useMemo(() => findNextMarsOpposition(simTimeMs), [dayKey]);

  // Landmark Central Meridian transits for a 25-hour window starting 1h before scrubBaseMs
  const transitWindowStartMs = useMemo(() => scrubBaseMs - 3600000, [scrubBaseMs]);
  const landmarkTransits = useMemo(
    () => computeMarsLandmarkTransits(transitWindowStartMs, 25),
    [transitWindowStartMs]
  );

  const isRed = theme === 'red';
  const isWhite = theme === 'white';
  const marsPhotoUrl = usePlanetPhotoDisc({
    planet: 'mars',
    centerLonEDeg: -snapshot.cmWestDeg,
    subEarthLatDeg: snapshot.subEarthLatDeg,
    xSign: orientMeta.xSign,
    ySign: orientMeta.ySign,
    size: expanded ? 260 : 220,
    theme,
    limbExp: 0.38,
    limbMin: 0.58,
    contrast: 1.12,
    brightness: 1.04,
  });
  const stageBg = isRed ? '#0A0101' : isWhite ? '#0F172A' : '#070B14';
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
  const localDateValue = formatLocalDateStr(simTimeMs);
  const localTimeValue = formatLocalTime(simTimeMs);
  const utTimeValue = formatUtTime(simTimeMs);

  const handleToggleSyncWithChart = (checked: boolean) => {
    setSyncWithChart(checked);
    if (checked) {
      lastChartSyncRef.current = chartTimestampMs;
      setSimTimeMs(chartTimestampMs);
      setScrubBaseMs(chartTimestampMs);
    }
  };

  // ---------------------------------------------------------------------------
  // Mars 2D Globe Viewport Geometry
  // ---------------------------------------------------------------------------
  const viewW = expanded ? 560 : 340;
  const viewH = expanded ? 236 : 196;
  const viewCx = viewW / 2;
  const viewCy = viewH / 2 + 2;
  const maxRefRadius = expanded ? 86 : 68;
  const marsR = fixedScale
    ? Math.max(
        10,
        (snapshot.apparentDiameterArcsec / MARS_MAX_DIAMETER_ARCSEC) * maxRefRadius
      )
    : maxRefRadius;

  // Project albedo polygons & seasonal polar caps
  const albedoPaths = useMemo(() => {
    return MARS_ALBEDO_REGIONS.map((reg) => ({
      id: reg.id,
      tone: reg.tone,
      d: buildProjectedAlbedoPath(
        reg.points,
        snapshot.cmWestDeg,
        snapshot.subEarthLatDeg,
        viewCx,
        viewCy,
        marsR,
        orientMeta.xSign,
        orientMeta.ySign
      ),
    })).filter((item): item is { id: string; tone: 'dark' | 'mid-dark' | 'bright' | 'cloud'; d: string } => item.d !== null);
  }, [snapshot.cmWestDeg, snapshot.subEarthLatDeg, viewCx, viewCy, marsR, orientMeta.xSign, orientMeta.ySign]);

  const northCapPath = useMemo(
    () =>
      buildPolarCapPath(
        'north',
        snapshot.northCapRadiusDeg,
        snapshot.cmWestDeg,
        snapshot.subEarthLatDeg,
        viewCx,
        viewCy,
        marsR,
        orientMeta.xSign,
        orientMeta.ySign
      ),
    [
      snapshot.northCapRadiusDeg,
      snapshot.cmWestDeg,
      snapshot.subEarthLatDeg,
      viewCx,
      viewCy,
      marsR,
      orientMeta.xSign,
      orientMeta.ySign,
    ]
  );

  const southCapPath = useMemo(
    () =>
      buildPolarCapPath(
        'south',
        snapshot.southCapRadiusDeg,
        snapshot.cmWestDeg,
        snapshot.subEarthLatDeg,
        viewCx,
        viewCy,
        marsR,
        orientMeta.xSign,
        orientMeta.ySign
      ),
    [
      snapshot.southCapRadiusDeg,
      snapshot.cmWestDeg,
      snapshot.subEarthLatDeg,
      viewCx,
      viewCy,
      marsR,
      orientMeta.xSign,
      orientMeta.ySign,
    ]
  );

  const brightSideOnScreen: 1 | -1 = (snapshot.brightLimbSignX * orientMeta.xSign) >= 0 ? 1 : -1;
  const phaseShadowPath = useMemo(
    () =>
      buildPhaseShadowPath(
        viewCx,
        viewCy,
        marsR + 0.5,
        snapshot.phaseFraction,
        brightSideOnScreen
      ),
    [viewCx, viewCy, marsR, snapshot.phaseFraction, brightSideOnScreen]
  );

  const visibleLandmarks = useMemo(
    () =>
      snapshot.landmarks
        .filter((lm) => lm.visible)
        .map((lm) => ({
          ...lm,
          px: viewCx + lm.x * orientMeta.xSign * marsR,
          py: viewCy - lm.y * orientMeta.ySign * marsR,
        })),
    [snapshot.landmarks, viewCx, viewCy, marsR, orientMeta.xSign, orientMeta.ySign]
  );

  const highlightOverlay = useMemo(() => {
    if (!targetHighlight) return null;
    if (targetHighlight.kind === 'globe') {
      return {
        x: viewCx,
        y: viewCy,
        baseRadius: Math.min(marsR + 4, 48),
        label: targetHighlight.label,
        color: targetHighlight.color,
        isGhost: false,
      };
    }
    const lm = snapshot.landmarks.find((item) => item.landmark.id === targetHighlight.landmarkId);
    if (!lm) return null;
    return {
      x: viewCx + lm.x * orientMeta.xSign * marsR,
      y: viewCy - lm.y * orientMeta.ySign * marsR,
      baseRadius: 8,
      label: targetHighlight.label,
      color: targetHighlight.color,
      isGhost: !lm.visible,
    };
  }, [targetHighlight, snapshot.landmarks, viewCx, viewCy, marsR, orientMeta.xSign, orientMeta.ySign]);

  // Rotation slider offset in hours [-12..+12] around scrubBaseMs
  const sliderHours = Math.max(-12, Math.min(12, (simTimeMs - scrubBaseMs) / 3600000));

  const poleExposureText =
    snapshot.dominantPole === 'north'
      ? `북극관 +${snapshot.subEarthLatDeg.toFixed(1)}° 노출`
      : snapshot.dominantPole === 'south'
      ? `남극관 ${snapshot.subEarthLatDeg.toFixed(1)}° 노출`
      : `적도 정면 (${snapshot.subEarthLatDeg >= 0 ? '+' : ''}${snapshot.subEarthLatDeg.toFixed(1)}°)`;

  const getRegionFill = (tone: 'dark' | 'mid-dark' | 'bright' | 'cloud') => {
    if (isRed) {
      switch (tone) {
        case 'dark':
          return 'rgba(69, 10, 10, 0.72)';
        case 'mid-dark':
          return 'rgba(105, 18, 18, 0.48)';
        case 'bright':
          return 'rgba(252, 165, 165, 0.36)';
        case 'cloud':
          return 'rgba(254, 202, 202, 0.28)';
      }
    }
    switch (tone) {
      case 'dark':
        return 'rgba(72, 34, 22, 0.74)';
      case 'mid-dark':
        return 'rgba(106, 52, 32, 0.48)';
      case 'bright':
        return 'rgba(254, 226, 195, 0.44)';
      case 'cloud':
        return 'rgba(224, 242, 254, 0.30)';
    }
  };

  const oppDate = new Date(nextOpposition.timestampMs);
  const oppDateStr = `${oppDate.getFullYear()}.${String(oppDate.getMonth() + 1).padStart(2, '0')}.${String(oppDate.getDate()).padStart(2, '0')}`;

  const renderEventsContent = (inExpandedTab = false) => (
    <div className={inExpandedTab ? 'space-y-1.5' : `border p-2 space-y-1.5 ${surfaceCls}`} style={inExpandedTab ? undefined : { borderRadius: '6px' }}>
      <div className="flex items-center justify-between gap-1">
        <span className={`text-[10.5px] font-semibold flex items-center gap-1 ${ui.textPrimary}`}>
          <Sparkles className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
          <span>주요 지형 정면 통과(CM) 시간표 (24h)</span>
        </span>
        <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
          UTC(로컬)
        </span>
      </div>

      <div
        className={`${inExpandedTab ? 'max-h-[390px]' : 'max-h-[132px]'} overflow-y-auto astro-scroll divide-y divide-slate-800/60`}
      >
        {landmarkTransits.map((ev) => {
          const isNear = Math.abs(ev.timestampMs - simTimeMs) < 35 * 60000;
          const vis = checkPlanetEventObservability(
            'Mars',
            ev.timestampMs,
            observerLatDeg,
            observerLonDeg
          );
          const dEv = new Date(ev.timestampMs);
          const utcDateTag = `${dEv.getUTCMonth() + 1}/${dEv.getUTCDate()}`;
          const localDateTag = `${dEv.getMonth() + 1}/${dEv.getDate()}`;
          const utcTimeStr = formatUtTime(ev.timestampMs);
          const localTimeStr = formatLocalTime(ev.timestampMs);
          const localLabel =
            localDateTag !== utcDateTag ? `${localDateTag} ${localTimeStr}` : localTimeStr;
          const labelColor =
            ev.kind === 'bright'
              ? '#FDE047'
              : ev.kind === 'volcano'
              ? '#7DD3FC'
              : isRed
              ? '#FECACA'
              : '#FDBA74';

          return (
            <button
              key={ev.id}
              type="button"
              onClick={() => {
                applySimTime(ev.timestampMs, true);
                triggerHighlight({
                  kind: 'landmark',
                  landmarkId: ev.landmarkId,
                  label: `${ev.koName} · 정면 통과`,
                  color: isRed ? '#FCA5A5' : labelColor,
                });
              }}
              title={`${formatUtDateTimeShort(ev.timestampMs)} (로컬 ${localDateTag} ${localTimeStr}) · ${
                vis.observable
                  ? `관측 가능 (고도 ${vis.planetAltDeg.toFixed(0)}°)`
                  : `${vis.reasonKo} (화성 ${vis.planetAltDeg.toFixed(0)}°, 태양 ${vis.sunAltDeg.toFixed(0)}°)`
              } · 클릭하여 정면 통과 시각으로 이동`}
              className={`w-full py-1 px-1 text-left flex items-center justify-between gap-1.5 transition-all cursor-pointer ${
                vis.observable ? 'opacity-100' : 'opacity-35 hover:opacity-75'
              } ${
                isNear
                  ? isRed
                    ? 'bg-red-950/70'
                    : isWhite
                    ? 'bg-sky-100/80'
                    : 'bg-cyan-950/60'
                  : 'hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`font-mono text-[9px] tabular-nums shrink-0 whitespace-nowrap ${ui.textMuted}`}>
                  {utcDateTag} {utcTimeStr} UTC ({localLabel})
                </span>
                <span className="truncate text-[10.5px] font-medium" style={{ color: labelColor }}>
                  {ev.koName}
                </span>
              </div>
              <span className={`font-mono text-[9px] shrink-0 ${ui.textMuted}`}>
                {vis.observable ? 'CM' : vis.reasonKo}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderGuidesContent = (inExpandedTab = false) => (
    <div className={inExpandedTab ? 'space-y-1.5' : `border p-2 space-y-1 ${surfaceCls}`} style={inExpandedTab ? undefined : { borderRadius: '6px' }}>
      <div className={`text-[10.5px] font-semibold mb-1 ${ui.textPrimary}`}>
        화성 관측 & 컬러 필터 가이드
      </div>
      {MARS_GUIDES.map((g) => {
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
              <div className={`mt-1 pb-1 space-y-1 text-[10px] leading-relaxed whitespace-pre-line ${ui.textSecondary}`}>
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
      {/* Header Controls: Date/Time Stepper + Chart-Time Sync Checkbox + Now / Expand */}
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
              onClick={() => applySimTime(Date.now(), true)}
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
          onChangeTimestamp={(nextMs) => applySimTime(nextMs, true)}
        />

        <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums">
          <span className={ui.textMuted}>
            {localTzLabel} {localDateValue} {localTimeValue} · UT {utTimeValue}
          </span>
          {!syncWithChart && onApplyToChartTime && (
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
          )}
        </div>
      </div>

      {/* ① Optical Orientation 3-way Toggle */}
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

      {/* ② Real-time Mars 2D Globe: Albedo Map + Polar Caps + Phase Terminator + 6 Landmarks */}
      <div
        className={`border overflow-hidden ${stageBorder}`}
        style={{ background: stageBg, borderRadius: '6px' }}
      >
        <div
          className={`px-2 py-1 border-b flex items-center justify-between gap-1 text-[9.5px] ${
            isRed
              ? 'border-red-900/50 bg-[#120202] text-red-200'
              : 'border-slate-800/80 bg-[#0A101D] text-slate-300'
          }`}
        >
          <span className="font-mono tabular-nums truncate">
            CM {snapshot.cmWestDeg.toFixed(1)}°W · 위상 {(snapshot.phaseFraction * 100).toFixed(0)}% ·{' '}
            {snapshot.apparentDiameterArcsec.toFixed(1)}″
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setFixedScale((v) => !v)}
              title="최대 충 시직경(25.1″) 대비 실제 크기 비율 비교"
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[9px] cursor-pointer transition-colors ${
                fixedScale ? ui.buttonActive : ui.buttonIdle
              }`}
            >
              <Scale className="w-2.5 h-2.5" />
              <span>실제크기</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[9px] cursor-pointer transition-colors ${
                showLabels ? ui.buttonActive : ui.buttonIdle
              }`}
            >
              <MapPin className="w-2.5 h-2.5" />
              <span>지형</span>
            </button>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="실시간 화성 자전, 극관, 위상 및 주요 알베도 지형 시뮬레이터"
        >
          <defs>
            <clipPath id={discClipId}>
              <circle cx={viewCx} cy={viewCy} r={marsR} />
            </clipPath>
            <radialGradient id={bodyGradId} cx="42%" cy="38%" r="65%">
              <stop offset="0%" stopColor={isRed ? '#DC2626' : '#E8915C'} />
              <stop offset="55%" stopColor={isRed ? '#B91C1C' : '#C96637'} />
              <stop offset="100%" stopColor={isRed ? '#7F1D1D' : '#8C3E1E'} />
            </radialGradient>
            <radialGradient id={limbShadeId} cx="46%" cy="44%" r="58%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.06)" />
              <stop offset="72%" stopColor="rgba(0,0,0,0)" />
              <stop offset="100%" stopColor="rgba(10,4,2,0.58)" />
            </radialGradient>
            <radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
              <stop
                offset="52%"
                stopColor={isRed ? 'rgba(220,38,38,0.18)' : 'rgba(249,115,22,0.18)'}
              />
              <stop offset="100%" stopColor="rgba(0,0,0,0)" />
            </radialGradient>
          </defs>

          {/* Compass orientation markers */}
          <text
            x={8}
            y={viewCy + 3}
            fill={isRed ? '#EF4444' : '#94A3B8'}
            fontSize={9}
            fontFamily="IBM Plex Mono, monospace"
          >
            {orientMeta.leftDir}
          </text>
          <text
            x={viewW - 8}
            y={viewCy + 3}
            textAnchor="end"
            fill={isRed ? '#EF4444' : '#94A3B8'}
            fontSize={9}
            fontFamily="IBM Plex Mono, monospace"
          >
            {orientMeta.rightDir}
          </text>
          <text
            x={viewCx}
            y={12}
            textAnchor="middle"
            fill={isRed ? '#DC2626' : '#64748B'}
            fontSize={8.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            {orientMeta.topDir}
          </text>
          <text
            x={viewCx}
            y={viewH - 5}
            textAnchor="middle"
            fill={isRed ? '#DC2626' : '#64748B'}
            fontSize={8.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            {orientMeta.bottomDir}
          </text>

          {/* Fixed-scale reference ring showing max perihelic opposition diameter (25.1") */}
          {fixedScale && (
            <g>
              <circle
                cx={viewCx}
                cy={viewCy}
                r={maxRefRadius}
                fill="none"
                stroke={isRed ? 'rgba(248,113,113,0.3)' : 'rgba(148,163,184,0.32)'}
                strokeDasharray="3 3"
                strokeWidth={0.9}
              />
              <text
                x={viewCx + maxRefRadius + 5}
                y={viewCy - maxRefRadius + 10}
                fill={isRed ? '#FCA5A5' : '#94A3B8'}
                fontSize={8}
                fontFamily="IBM Plex Mono, monospace"
              >
                충 최대 {MARS_MAX_DIAMETER_ARCSEC}″
              </text>
            </g>
          )}

          {/* Subtle warm Mars atmospheric halo */}
          <circle cx={viewCx} cy={viewCy} r={marsR * 1.24} fill={`url(#${haloGradId})`} />

          {/* Mars Globe Layer (clipped to disc) */}
          <g clipPath={`url(#${discClipId})`}>
            {marsPhotoUrl ? (
              <image
                href={marsPhotoUrl}
                x={viewCx - marsR}
                y={viewCy - marsR}
                width={marsR * 2}
                height={marsR * 2}
                preserveAspectRatio="none"
              />
            ) : (
              <>
                {/* Fallback base dusty ochre-orange Mars sphere */}
                <circle cx={viewCx} cy={viewCy} r={marsR} fill={`url(#${bodyGradId})`} />

                {/* Projected 3D Albedo Map Regions */}
                {albedoPaths.map((reg) => (
                  <path key={reg.id} d={reg.d} fill={getRegionFill(reg.tone)} />
                ))}
              </>
            )}

            {/* Subtle Central Meridian guideline */}
            <line
              x1={viewCx}
              y1={viewCy - marsR}
              x2={viewCx}
              y2={viewCy + marsR}
              stroke={isRed ? 'rgba(252,165,165,0.16)' : 'rgba(255,255,255,0.14)'}
              strokeDasharray="2 3"
              strokeWidth={0.7}
            />

            {/* Seasonal North & South Polar Ice Caps */}
            {northCapPath && (
              <path
                d={northCapPath}
                fill={isRed ? '#FECACA' : '#F8FAFC'}
                opacity={marsPhotoUrl ? 0.55 : 0.9}
              />
            )}
            {southCapPath && (
              <path
                d={southCapPath}
                fill={isRed ? '#FECACA' : '#F8FAFC'}
                opacity={marsPhotoUrl ? 0.55 : 0.9}
              />
            )}

            {/* Fallback limb darkening when photo not yet loaded */}
            {!marsPhotoUrl && (
              <circle cx={viewCx} cy={viewCy} r={marsR} fill={`url(#${limbShadeId})`} />
            )}

            {/* Real-time Phase Terminator Shadow (Gibbous shading) */}
            {phaseShadowPath && (
              <path d={phaseShadowPath} fill="rgba(3,6,14,0.86)" />
            )}
          </g>

          {/* Subtle planetary limb rim */}
          <circle
            cx={viewCx}
            cy={viewCy}
            r={marsR}
            fill="none"
            stroke={isRed ? 'rgba(248,113,113,0.45)' : 'rgba(253,186,116,0.38)'}
            strokeWidth={0.9}
          />

          {/* 6 Core Albedo Landmark Pins */}
          {showLabels &&
            visibleLandmarks.map((lm) => {
              const pinColor = isRed
                ? lm.landmark.kind === 'bright'
                  ? '#FECACA'
                  : lm.landmark.kind === 'volcano'
                  ? '#FCA5A5'
                  : '#EF4444'
                : lm.landmark.kind === 'bright'
                ? '#FEF08A'
                : lm.landmark.kind === 'volcano'
                ? '#7DD3FC'
                : '#38BDF8';
              const placeRight = lm.px >= viewCx;
              const labelX = placeRight ? lm.px + 6 : lm.px - 6;
              return (
                <g key={lm.landmark.id} opacity={Math.min(1, 0.45 + lm.z * 0.7)}>
                  <circle
                    cx={lm.px}
                    cy={lm.py}
                    r={lm.isTransitingCm ? 3.2 : 2.3}
                    fill={pinColor}
                    stroke="#020617"
                    strokeWidth={0.9}
                  />
                  <text
                    x={labelX}
                    y={lm.py + 3}
                    textAnchor={placeRight ? 'start' : 'end'}
                    fill={isRed ? '#FECACA' : '#F8FAFC'}
                    stroke="#020617"
                    strokeWidth={2.4}
                    paintOrder="stroke"
                    fontSize={expanded ? 9.5 : 8.2}
                    fontWeight={lm.isTransitingCm ? 700 : 600}
                    fontFamily="Pretendard, sans-serif"
                  >
                    {lm.landmark.koName}
                  </text>
                </g>
              );
            })}

          {/* 2-second Event Target Highlight */}
          {highlightOverlay && targetHighlight && (
            <SimulatorTargetHighlight
              x={highlightOverlay.x}
              y={highlightOverlay.y}
              viewW={viewW}
              viewH={viewH}
              label={highlightOverlay.label}
              color={highlightOverlay.color}
              triggerKey={targetHighlight.key}
              baseRadius={highlightOverlay.baseRadius}
              isGhost={highlightOverlay.isGhost}
            />
          )}
        </svg>

        {/* Bottom 1-line Mars Rotation & Season Strip */}
        <div
          className={`px-2 py-1 border-t flex flex-nowrap items-center justify-between gap-1.5 text-[9.5px] whitespace-nowrap overflow-hidden ${
            isRed
              ? 'border-red-900/50 bg-[#120202] text-red-200'
              : 'border-slate-800/90 bg-[#0A101D] text-slate-300'
          }`}
        >
          <span className="truncate font-medium">{poleExposureText}</span>
          <span className="font-mono tabular-nums shrink-0 text-slate-400">
            Ls {snapshot.solarLongitudeLsDeg.toFixed(0)}° ({snapshot.marsSeasonKo.split(' · ')[0]})
          </span>
        </div>
      </div>

      {/* ③ Interactive Mars Rotation Time Slider (-12h .. +12h) + Quick Step Buttons */}
      <div className={`border p-2 space-y-1.5 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className="flex items-center justify-between gap-1">
          <span className={`text-[10.5px] font-semibold tracking-[-0.03em] ${ui.textPrimary}`}>
            화성 자전 탐색 (자전 주기 {MARS_ROTATION_PERIOD_LABEL})
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {[
              { label: '-1h', ms: -3600000 },
              { label: '+1h', ms: 3600000 },
              { label: '+1일', ms: 86400000 },
              { label: '+7일', ms: 7 * 86400000 },
            ].map((btn) => (
              <button
                key={btn.label}
                type="button"
                onClick={() => applySimTime(simTimeMs + btn.ms, true)}
                className={`px-1.5 py-0.5 border font-mono text-[9.5px] cursor-pointer transition-colors ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`font-mono text-[9px] shrink-0 ${ui.textMuted}`}>-12h</span>
          <input
            type="range"
            min={-12}
            max={12}
            step={0.1}
            value={sliderHours}
            aria-label="화성 자전 시간 슬라이더 (±12시간)"
            onChange={(e) => {
              const hrs = Number(e.target.value);
              applySimTime(Math.round(scrubBaseMs + hrs * 3600000), false);
            }}
            className="w-full accent-cyan-400 cursor-pointer h-1.5"
          />
          <span className={`font-mono text-[9px] shrink-0 ${ui.textMuted}`}>+12h</span>
        </div>
      </div>

      {/* ④ Current Mars Status Summary Card + Opposition Countdown */}
      <div className={`border p-2 space-y-1.5 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className="grid grid-cols-3 gap-1 text-[9.5px] font-mono tabular-nums">
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[9px] ${ui.textMuted}`}>시직경</div>
            <div
              className={`font-semibold ${
                snapshot.isObservingRecommended ? 'text-emerald-400' : ui.textPrimary
              }`}
            >
              {snapshot.apparentDiameterArcsec.toFixed(1)}″
            </div>
            <div className={`font-sans text-[8.5px] truncate ${ui.textMuted}`}>
              {snapshot.isObservingRecommended ? '관측 권장 (≥10″)' : '소형 (10″ 미만)'}
            </div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[9px] ${ui.textMuted}`}>중앙자오선 · 극축</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              CM {snapshot.cmWestDeg.toFixed(0)}°
            </div>
            <div className={`font-sans text-[8.5px] truncate ${ui.textMuted}`}>
              De {snapshot.subEarthLatDeg >= 0 ? '+' : ''}
              {snapshot.subEarthLatDeg.toFixed(1)}°
            </div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[9px] ${ui.textMuted}`}>위상 · 등급</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {(snapshot.phaseFraction * 100).toFixed(0)}% · {snapshot.magnitude.toFixed(1)}m
            </div>
            <div className={`font-sans text-[8.5px] truncate ${ui.textMuted}`}>
              거리 {snapshot.distanceAu.toFixed(2)} AU
            </div>
          </div>
        </div>

        {/* Next Opposition Countdown Row (clickable to preview opposition) */}
        <button
          type="button"
          onClick={() => {
            applySimTime(nextOpposition.timestampMs, true);
            triggerHighlight({
              kind: 'globe',
              label: `화성 충 · 최대 ${nextOpposition.peakDiameterArcsec.toFixed(1)}″`,
              color: isRed ? '#FCA5A5' : '#FB923C',
            });
          }}
          title="클릭하여 다음 화성 충(최대 시직경) 시점으로 시뮬레이터 이동"
          className={`w-full px-2 py-1.5 border rounded flex items-center justify-between gap-1.5 text-left transition-colors cursor-pointer ${ui.border} ${ui.panelMuted} hover:border-cyan-500/60`}
        >
          <div className="min-w-0">
            <div className={`text-[9.5px] font-semibold ${ui.accentText}`}>
              다음 충 (Opposition) · D-{Math.max(0, nextOpposition.daysFromNow)}일
            </div>
            <div className={`text-[9px] font-mono tabular-nums ${ui.textMuted}`}>
              {oppDateStr} · 최대 시직경 {nextOpposition.peakDiameterArcsec.toFixed(1)}″ (
              {nextOpposition.isPerihelic ? '대접근' : '원일점 충'})
            </div>
          </div>
          <span className={`text-[9.5px] font-medium shrink-0 underline underline-offset-2 ${ui.accentText}`}>
            미리보기
          </span>
        </button>
      </div>

      {!expanded && (
        <>
          {renderEventsContent(false)}
          {renderGuidesContent(false)}
        </>
      )}
      </div>

      {expanded && (
        <div
          className={`border p-2.5 space-y-2 ${surfaceCls}`}
          style={{ borderRadius: '6px' }}
        >
          <div className="grid grid-cols-2 gap-1" role="tablist" aria-label="화성 정보 탭">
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
              주요 이벤트 ({landmarkTransits.length})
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
              관측 · 필터 가이드
            </button>
          </div>
          {expandedRightTab === 'events'
            ? renderEventsContent(true)
            : renderGuidesContent(true)}
        </div>
      )}
    </div>
  );
}
