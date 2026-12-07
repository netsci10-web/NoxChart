import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Compass,
  Eye,
  Maximize2,
  Minimize2,
  Scale,
  Sparkles,
  Sun,
} from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import { formatUtTime } from '../utils/jupiterSatellites';
import {
  computeInferiorOrbitPath,
  computeInferiorPlanetSystem,
  computeInferiorTrendData,
  computeInferiorTwilightGuide,
  findUpcomingInferiorEvents,
  INFERIOR_PLANET_META,
  InferiorPlanetId,
} from '../utils/inferiorPlanetSystem';
import { usePlanetPhotoDisc } from '../utils/planetTextureRenderer';
import { getUiTheme } from '../utils/themeClasses';
import { OpticalOrientation } from './JupiterSimulatorPanel';
import { SimulatorTargetHighlight, useEventTargetHighlight } from './SimulatorTargetHighlight';
import { SimulatorTimeStepper } from './SimulatorTimeStepper';

interface InferiorPlanetSimulatorPanelProps {
  planetId: InferiorPlanetId;
  chartTimestampMs: number;
  observerLatDeg: number;
  observerLonDeg: number;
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

const PLANET_GUIDES: Record<
  InferiorPlanetId,
  readonly { id: string; title: string; summary: string; detail: string }[]
> = {
  Venus: [
    {
      id: 'clouds',
      title: '금성 대기 상층 구름 & 필터 활용 (#47 · UV)',
      summary: '두꺼운 황산 구름층 · 보라색(#47)/UV 필터로 V자 구름 띠 포착',
      detail:
        '금성은 지표면이 가려져 있어 가시광선에서는 눈부신 백색 원반으로 보이지만, 보라색(#47) 또는 자외선(UV) 필터를 장착해 관측·촬영하면 상층 대기 특유의 어두운 V자형 구름 줄무늬와 극지방의 밝은 구름(Polar hood)을 포착할 수 있습니다.',
    },
    {
      id: 'daytime',
      title: '금성 주간 관측 & 태양 안전 수칙',
      summary: '최대 -4.7등급 · 이각 20° 이상 시 주간 관측 가능 (태양 근접 절대 주의)',
      detail:
        '금성은 이각이 충분히 클 때(20° 이상) 대낮에도 GoTo 마운트나 정밀 세팅서클로 찾을 수 있으며, 박명보다 대비가 부드러워 초승달 뿔(Cusp)을 선명히 보기 좋습니다. 단, 태양과 15° 이내로 가까워진 합 부근에서는 시력 손상 위험이 있으므로 절대로 맨눈·파인더 탐색을 하지 마세요.',
    },
  ],
  Mercury: [
    {
      id: 'window',
      title: '수성 관측창 & 저고도 박명 공략 팁',
      summary: '연 6~7회 최대이각 전후 1~2주가 핵심 · 시민박명 직후 서/동 지평선 탐색',
      detail:
        '수성은 태양으로부터 최대 18°~28°밖에 떨어지지 않아 한밤중에는 볼 수 없습니다. 동방최대이각 전후에는 일몰 후 20~40분 사이 서쪽 지평선 위 5°~15° 부근을, 서방최대이각 전후에는 일출 전 동쪽 지평선을 쌍안경으로 먼저 포착한 뒤 망원경으로 전환하는 것이 가장 확실합니다.',
    },
    {
      id: 'dispersion',
      title: '시직경(4.5″~13″) & 대기 분산 대처법',
      summary: '고도가 낮아 대기 색수차 심함 · 해 질 녘 고도가 가장 높을 때 선명',
      detail:
        '지평선 근처에서는 지구 대기의 분산으로 수성 가장자리가 붉고 푸르게 번져 보입니다. 하늘이 완전히 어두워지길 기다리지 말고 일몰 직전~직후(고도가 가장 높을 때) 주황(#21) 필터나 대기분산보정기(ADC)를 활용하면 찌그러진 반달·초승달 위상을 훨씬 깔끔하게 분해할 수 있습니다.',
    },
  ],
};

const DAY_MS = 86400000;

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

function buildPhaseShadowPath(
  cx: number,
  cy: number,
  r: number,
  phaseFraction: number,
  brightSide: 1 | -1
): string | null {
  if (phaseFraction >= 0.996) return null;
  if (phaseFraction <= 0.004) {
    return `M ${(cx - r).toFixed(2)} ${cy.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(cx + r).toFixed(2)} ${cy.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(cx - r).toFixed(2)} ${cy.toFixed(2)} Z`;
  }
  const darkSide = -brightSide;
  const cosPhase = Math.max(-1, Math.min(1, 2 * phaseFraction - 1));
  const termRx = Math.max(0.25, Math.abs(cosPhase) * r);
  const outerSweep = darkSide > 0 ? 1 : 0;
  const termSweep =
    cosPhase >= 0 ? (darkSide > 0 ? 0 : 1) : darkSide > 0 ? 1 : 0;

  return [
    `M ${cx.toFixed(2)} ${(cy - r).toFixed(2)}`,
    `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 ${outerSweep} ${cx.toFixed(2)} ${(cy + r).toFixed(2)}`,
    `A ${termRx.toFixed(2)} ${r.toFixed(2)} 0 0 ${termSweep} ${cx.toFixed(2)} ${(cy - r).toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function InferiorPlanetSimulatorPanel({
  planetId,
  chartTimestampMs,
  observerLatDeg,
  observerLonDeg,
  theme,
  expanded = false,
  onToggleExpanded,
  onApplyToChartTime,
}: InferiorPlanetSimulatorPanelProps) {
  const ui = getUiTheme(theme);
  const meta = INFERIOR_PLANET_META[planetId];
  const isVenus = planetId === 'Venus';

  const svgUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const discClipId = `${svgUid}-inf-disc-clip`;
  const bodyGradId = `${svgUid}-inf-body-grad`;
  const limbShadeId = `${svgUid}-inf-limb-shade`;
  const haloGradId = `${svgUid}-inf-halo`;

  const [simTimeMs, setSimTimeMs] = useState<number>(chartTimestampMs);
  const [trendCenterMs, setTrendCenterMs] = useState<number>(chartTimestampMs);
  const [syncWithChart, setSyncWithChart] = useState<boolean>(true);
  const [orientation, setOrientation] = useState<OpticalOrientation>('upright');
  const [fixedScale, setFixedScale] = useState<boolean>(true);
  const [trendSpanDays, setTrendSpanDays] = useState<30 | 90 | 180>(isVenus ? 180 : 90);
  const [openGuideId, setOpenGuideId] = useState<string | null>(
    isVenus ? 'clouds' : 'window'
  );
  const [expandedRightTab, setExpandedRightTab] = useState<'trajectory' | 'events'>('trajectory');
  const [isDraggingTrend, setIsDraggingTrend] = useState(false);
  const [hoverMs, setHoverMs] = useState<number | null>(null);
  const { highlight: targetHighlight, triggerHighlight } = useEventTargetHighlight<{
    eventType: string;
    label: string;
    color: string;
  }>(2000);
  const dragStateRef = useRef<{
    pointerId: number;
    startSvgX: number;
    startSimMs: number;
    moved: boolean;
  } | null>(null);

  const lastChartSyncRef = useRef<number>(chartTimestampMs);

  const applySimTime = useCallback(
    (nextMs: number, _recenterTrend = true) => {
      setSimTimeMs(nextMs);
      setTrendCenterMs(nextMs);
      if (syncWithChart && onApplyToChartTime) {
        lastChartSyncRef.current = nextMs;
        onApplyToChartTime(nextMs);
      }
    },
    [syncWithChart, onApplyToChartTime]
  );

  useEffect(() => {
    if (!syncWithChart || isDraggingTrend) return;
    if (Math.abs(chartTimestampMs - lastChartSyncRef.current) >= 1000) {
      lastChartSyncRef.current = chartTimestampMs;
      setSimTimeMs(chartTimestampMs);
      setTrendCenterMs(chartTimestampMs);
    }
  }, [chartTimestampMs, syncWithChart, isDraggingTrend]);

  const orientMeta = useMemo(
    () => ORIENTATION_OPTIONS.find((o) => o.id === orientation) ?? ORIENTATION_OPTIONS[0],
    [orientation]
  );

  const snapshot = useMemo(
    () => computeInferiorPlanetSystem(planetId, simTimeMs),
    [planetId, simTimeMs]
  );

  const orbitPath = useMemo(
    () => computeInferiorOrbitPath(planetId, simTimeMs, 72),
    [planetId, Math.floor(simTimeMs / (30 * DAY_MS))]
  );

  const upcomingEvents = useMemo(
    () => findUpcomingInferiorEvents(planetId, simTimeMs),
    [planetId, Math.floor(simTimeMs / DAY_MS)]
  );

  const trendStartMs = useMemo(
    () => trendCenterMs - (trendSpanDays / 2) * DAY_MS,
    [trendCenterMs, trendSpanDays]
  );

  const trendSamples = useMemo(
    () => computeInferiorTrendData(planetId, trendCenterMs, trendSpanDays, 64),
    [planetId, trendCenterMs, trendSpanDays]
  );

  const twilightGuide = useMemo(
    () => computeInferiorTwilightGuide(planetId, simTimeMs, observerLatDeg, observerLonDeg),
    [planetId, Math.floor(simTimeMs / (6 * 3600000)), observerLatDeg, observerLonDeg]
  );

  const isRed = theme === 'red';
  const isWhite = theme === 'white';
  const planetPhotoUrl = usePlanetPhotoDisc({
    planet: isVenus ? 'venus' : 'mercury',
    centerLonEDeg: isVenus
      ? -((simTimeMs / 86400000) * (360 / 4.0)) % 360
      : ((simTimeMs / 86400000) * (360 / 58.646)) % 360,
    subEarthLatDeg: 0,
    xSign: orientMeta.xSign,
    ySign: orientMeta.ySign,
    size: expanded ? 240 : 200,
    theme,
    limbExp: isVenus ? 0.28 : 0.34,
    limbMin: isVenus ? 0.72 : 0.62,
    contrast: isVenus ? 1.12 : 1.14,
    brightness: isVenus ? 1.04 : 1.04,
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
      setTrendCenterMs(chartTimestampMs);
    }
  };

  // ---------------------------------------------------------------------------
  // ① Left Stage: Phase & Apparent Size Renderer Geometry
  // ---------------------------------------------------------------------------
  const phaseW = expanded ? 270 : 172;
  const phaseH = expanded ? 204 : 164;
  const phaseCx = phaseW / 2;
  const phaseCy = phaseH / 2 + 2;
  const maxDiscR = expanded ? 66 : 48;
  const discR = fixedScale
    ? Math.max(
        6,
        (snapshot.apparentDiameterArcsec / meta.maxApparentArcsec) * maxDiscR
      )
    : maxDiscR * 0.82;

  const brightSideOnScreen: 1 | -1 =
    snapshot.brightLimbSignX * orientMeta.xSign >= 0 ? 1 : -1;
  const phaseShadowPath = useMemo(
    () =>
      buildPhaseShadowPath(
        phaseCx,
        phaseCy,
        discR + 0.5,
        snapshot.phaseFraction,
        brightSideOnScreen
      ),
    [phaseCx, phaseCy, discR, snapshot.phaseFraction, brightSideOnScreen]
  );

  // ---------------------------------------------------------------------------
  // ② Right Stage: Top-Down Heliocentric Orbital Minimap (Earth anchored at bottom!)
  // ---------------------------------------------------------------------------
  const mapW = expanded ? 270 : 168;
  const mapH = expanded ? 204 : 164;
  const mapCx = mapW / 2;
  const mapCy = mapH / 2;
  const auScale = (Math.min(mapW, mapH) * 0.37) / 1.04; // 1 AU = earth orbit radius

  // Rotate heliocentric coordinates so Earth always sits at (0, +1 AU) = bottom of minimap.
  // Looking from Ecliptic North, planets orbit counterclockwise:
  // East of Sun (Evening) lies to the LEFT of the Earth-Sun line; West of Sun (Morning) lies to the RIGHT!
  const earthAngle = Math.atan2(snapshot.earthHelio.y, snapshot.earthHelio.x);
  const rotOffset = -Math.PI / 2 - earthAngle; // sends Earth to angle -PI/2 -> in SVG (+Y down) we invert Y so Earth sits at bottom!
  const toMapXY = (hx: number, hy: number): { x: number; y: number } => {
    const c = Math.cos(rotOffset);
    const s = Math.sin(rotOffset);
    const rx = hx * c - hy * s;
    const ry = hx * s + hy * c;
    return {
      x: mapCx + rx * auScale,
      y: mapCy - ry * auScale,
    };
  };

  const earthMapPt = toMapXY(snapshot.earthHelio.x, snapshot.earthHelio.y);
  const planetMapPt = toMapXY(snapshot.planetHelio.x, snapshot.planetHelio.y);
  const orbitPolyStr = useMemo(
    () =>
      orbitPath
        .map((pt) => {
          const p = toMapXY(pt.x, pt.y);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' '),
    [orbitPath, earthAngle, mapW, mapH]
  );

  // Key tangent / conjunction pins in Earth-fixed minimap coordinates
  const planetOrbR = meta.a0 * auScale;
  const sinMaxE = Math.min(0.95, meta.a0 / 1.0);
  const cosMaxE = Math.sqrt(1 - sinMaxE * sinMaxE);
  // Tangent points from Earth (0, +auScale in SVG) to circle of radius a0*auScale around Sun (0,0)
  const geePin = {
    x: mapCx - planetOrbR * cosMaxE,
    y: mapCy + planetOrbR * sinMaxE,
  };
  const gwePin = {
    x: mapCx + planetOrbR * cosMaxE,
    y: mapCy + planetOrbR * sinMaxE,
  };
  const icPin = { x: mapCx, y: mapCy + planetOrbR };
  const scPin = { x: mapCx, y: mapCy - planetOrbR };

  // ---------------------------------------------------------------------------
  // ③ Interactive Phase (%) vs Apparent Diameter (") Inverse Paradox Graph
  // ---------------------------------------------------------------------------
  const trendSvgRef = useRef<SVGSVGElement | null>(null);
  const trendW = expanded ? 360 : 340;
  const trendH = expanded ? 172 : 126;
  const tPadL = 30;
  const tPadR = 32;
  const tPadT = 16;
  const tPadB = 20;
  const tPlotW = trendW - tPadL - tPadR;
  const tPlotH = trendH - tPadT - tPadB;

  const trendX = (ms: number) =>
    tPadL + Math.max(0, Math.min(1, (ms - trendStartMs) / (trendSpanDays * DAY_MS))) * tPlotW;
  const phaseY = (pct: number) => tPadT + (1 - pct / 100) * tPlotH;
  const diamY = (arcsec: number) =>
    tPadT + (1 - Math.min(1, arcsec / meta.maxApparentArcsec)) * tPlotH;

  const trendCenterX = tPadL + tPlotW / 2;

  const phasePolyline = useMemo(
    () =>
      trendSamples
        .map((s) => `${trendX(s.timestampMs).toFixed(1)},${phaseY(s.phasePct).toFixed(1)}`)
        .join(' '),
    [trendSamples, trendW, trendH]
  );

  const diamPolyline = useMemo(
    () =>
      trendSamples
        .map((s) => `${trendX(s.timestampMs).toFixed(1)},${diamY(s.diameterArcsec).toFixed(1)}`)
        .join(' '),
    [trendSamples, trendW, trendH, meta.maxApparentArcsec]
  );

  const getTrendSvgX = (clientX: number): number | null => {
    const svg = trendSvgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const scaleX = trendW / Math.max(1, rect.width);
    return (clientX - rect.left) * scaleX;
  };

  const msFromTrendSvgX = (localX: number): number => {
    const frac = Math.max(0, Math.min(1, (localX - tPadL) / tPlotW));
    return Math.round(trendStartMs + frac * trendSpanDays * DAY_MS);
  };

  const handleTrendPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const lx = getTrendSvgX(e.clientX);
    if (lx === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startSvgX: lx,
      startSimMs: simTimeMs,
      moved: false,
    };
    setHoverMs(null);
  };

  const handleTrendPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const lx = getTrendSvgX(e.clientX);
    if (lx === null) return;
    const drag = dragStateRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const dxSvg = lx - drag.startSvgX;
      if (!drag.moved && Math.abs(dxSvg) < 3) return;
      if (!drag.moved) {
        drag.moved = true;
        setIsDraggingTrend(true);
      }
      const deltaMs = -(dxSvg / tPlotW) * trendSpanDays * DAY_MS;
      applySimTime(Math.round(drag.startSimMs + deltaMs), true);
      return;
    }
    if (lx >= tPadL && lx <= tPadL + tPlotW) {
      setHoverMs(msFromTrendSvgX(lx));
    } else {
      setHoverMs(null);
    }
  };

  const handleTrendPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setIsDraggingTrend(false);
  };

  const handleTrendDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const lx = getTrendSvgX(e.clientX);
    if (lx === null) return;
    setHoverMs(null);
    applySimTime(msFromTrendSvgX(lx), true);
  };

  // Next Greatest Elongation summary
  const nextGreatestElong = upcomingEvents.find(
    (ev) => ev.type === 'greatest_east' || ev.type === 'greatest_west'
  );

  // Twilight curve SVG geometry
  const twiW = expanded ? 360 : 340;
  const twiH = expanded ? 104 : 88;
  const twPadL = 28;
  const twPadR = 12;
  const twPadT = 12;
  const twPadB = 18;
  const twPlotW = twiW - twPadL - twPadR;
  const twPlotH = twiH - twPadT - twPadB;
  const maxAltScale = isVenus ? 45 : 25;

  const twilightCurvePoints = useMemo(() => {
    if (twilightGuide.curve.length === 0) return '';
    const minOff = twilightGuide.curve[0].offsetMinFromSunEvent;
    const maxOff = twilightGuide.curve[twilightGuide.curve.length - 1].offsetMinFromSunEvent;
    const span = Math.max(1, maxOff - minOff);
    return twilightGuide.curve
      .map((pt) => {
        const x = twPadL + ((pt.offsetMinFromSunEvent - minOff) / span) * twPlotW;
        const clampedAlt = Math.max(0, Math.min(maxAltScale, pt.planetAltDeg));
        const y = twPadT + (1 - clampedAlt / maxAltScale) * twPlotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [twilightGuide.curve, twiW, maxAltScale]);

  const mapTwilightX = (ms: number | null): number | null => {
    if (ms === null || twilightGuide.curve.length === 0) return null;
    const t0 = twilightGuide.curve[0].timestampMs;
    const t1 = twilightGuide.curve[twilightGuide.curve.length - 1].timestampMs;
    const frac = (ms - t0) / Math.max(1, t1 - t0);
    if (frac < 0 || frac > 1) return null;
    return twPadL + frac * twPlotW;
  };

  const guides = PLANET_GUIDES[planetId];

  const renderTwilightSection = (inExpandedTab = false) => (
    <div
      className={inExpandedTab ? 'space-y-1.5' : `border p-2 space-y-1.5 ${surfaceCls}`}
      style={inExpandedTab ? undefined : { borderRadius: '6px' }}
    >
      <div className="flex items-center justify-between gap-1 text-[10px]">
        <span className={`font-semibold flex items-center gap-1 ${ui.textPrimary}`}>
          <Sun className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
          <span>
            {twilightGuide.mode === 'evening'
              ? '일몰 후 서쪽 지평선 박명 고도'
              : '일출 전 동쪽 지평선 박명 고도'}
          </span>
        </span>
        <span className={`font-mono text-[9px] tabular-nums ${ui.textMuted}`}>
          {twilightGuide.sunEventMs !== null
            ? `${twilightGuide.mode === 'evening' ? '일몰' : '일출'} ${formatLocalTime(twilightGuide.sunEventMs)}`
            : '박명 없음'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1 text-[9px] font-mono tabular-nums">
        <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
          <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>
            {twilightGuide.mode === 'evening' ? '일몰 시 고도' : '일출 시 고도'}
          </div>
          <div className={`font-semibold ${ui.textPrimary}`}>
            {twilightGuide.planetAltAtSunEventDeg !== null
              ? `${twilightGuide.planetAltAtSunEventDeg.toFixed(1)}°`
              : '—'}
          </div>
        </div>
        <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
          <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>시민박명 (-6°)</div>
          <div className={`font-semibold ${ui.textPrimary}`}>
            {twilightGuide.planetAltAtCivilDeg !== null
              ? `${twilightGuide.planetAltAtCivilDeg.toFixed(1)}°`
              : '—'}
          </div>
        </div>
        <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
          <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>지평선 위 유지</div>
          <div className={`font-semibold ${ui.textPrimary}`}>
            {twilightGuide.visibleMinutesAfterSun !== null
              ? `${twilightGuide.visibleMinutesAfterSun}분`
              : '—'}
          </div>
        </div>
      </div>

      {twilightGuide.curve.length > 0 && (
        <div
          className={`border overflow-hidden ${stageBorder}`}
          style={{ background: stageBg, borderRadius: '5px' }}
        >
          <svg viewBox={`0 0 ${twiW} ${twiH}`} className="w-full h-auto block select-none">
            {(() => {
              const xSun = mapTwilightX(twilightGuide.sunEventMs);
              const xCiv = mapTwilightX(twilightGuide.civilTwilightMs);
              const xNau = mapTwilightX(twilightGuide.nauticalTwilightMs);
              const xAst = mapTwilightX(twilightGuide.astroTwilightMs);
              const band = (a: number | null, b: number | null, fill: string, label?: string) => {
                if (a === null || b === null) return null;
                const x0 = Math.min(a, b);
                const w = Math.abs(b - a);
                return (
                  <g>
                    <rect x={x0} y={twPadT} width={w} height={twPlotH} fill={fill} />
                    {label && w > 22 && (
                      <text
                        x={x0 + w / 2}
                        y={twPadT + 9}
                        textAnchor="middle"
                        fill="rgba(203,213,225,0.65)"
                        fontSize={7.2}
                        fontFamily="Pretendard, sans-serif"
                      >
                        {label}
                      </text>
                    )}
                  </g>
                );
              };
              return (
                <>
                  {band(xSun, xCiv, 'rgba(251,146,60,0.16)', '시민')}
                  {band(xCiv, xNau, 'rgba(56,189,248,0.13)', '항해')}
                  {band(xNau, xAst, 'rgba(99,102,241,0.12)', '천문')}
                </>
              );
            })()}

            {[0, 10, 20].map((alt) => {
              if (alt > maxAltScale) return null;
              const y = twPadT + (1 - alt / maxAltScale) * twPlotH;
              return (
                <g key={alt}>
                  <line
                    x1={twPadL}
                    y1={y}
                    x2={twiW - twPadR}
                    y2={y}
                    stroke={alt === 0 ? 'rgba(148,163,184,0.45)' : 'rgba(148,163,184,0.16)'}
                    strokeDasharray={alt === 0 ? undefined : '2 2'}
                    strokeWidth={0.75}
                  />
                  <text
                    x={twPadL - 4}
                    y={y + 2.5}
                    textAnchor="end"
                    fill="#94A3B8"
                    fontSize={7.5}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {alt}°
                  </text>
                </g>
              );
            })}

            <polyline
              points={twilightCurvePoints}
              fill="none"
              stroke={isRed ? '#FCA5A5' : isVenus ? '#FDE047' : '#38BDF8'}
              strokeWidth={1.8}
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            <text
              x={twPadL}
              y={twiH - 4}
              fill="#94A3B8"
              fontSize={7.5}
              fontFamily="IBM Plex Mono, monospace"
            >
              {formatLocalTime(twilightGuide.curve[0].timestampMs)}
            </text>
            {twilightGuide.civilTwilightMs && (
              <text
                x={mapTwilightX(twilightGuide.civilTwilightMs) ?? twiW / 2}
                y={twiH - 4}
                textAnchor="middle"
                fill="#CBD5E1"
                fontSize={7.5}
                fontFamily="IBM Plex Mono, monospace"
              >
                시민 {formatLocalTime(twilightGuide.civilTwilightMs)}
              </text>
            )}
            <text
              x={twiW - twPadR}
              y={twiH - 4}
              textAnchor="end"
              fill="#94A3B8"
              fontSize={7.5}
              fontFamily="IBM Plex Mono, monospace"
            >
              {formatLocalTime(twilightGuide.curve[twilightGuide.curve.length - 1].timestampMs)}
            </text>
          </svg>
        </div>
      )}
    </div>
  );

  const renderTrendSection = (inExpandedTab = false) => (
    <div
      className={inExpandedTab ? 'space-y-1.5' : `border p-2 space-y-1.5 ${surfaceCls}`}
      style={inExpandedTab ? undefined : { borderRadius: '6px' }}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className={`text-[10.5px] font-semibold tracking-[-0.03em] truncate ${ui.textPrimary}`}>
          시직경 · 위상 역전 곡선 (드래그 · 더블클릭)
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {([30, 90, 180] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setTrendSpanDays(days)}
              className={`px-1.5 py-0.5 border text-[9.5px] font-mono cursor-pointer transition-colors ${
                trendSpanDays === days ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {days}일
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[9px]">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block w-2.5 h-0.5 rounded-full"
              style={{ background: isRed ? '#FCA5A5' : '#38BDF8' }}
            />
            <span className={ui.textSecondary}>위상 (%)</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block w-2.5 h-0.5 rounded-full"
              style={{ background: isRed ? '#EF4444' : '#F59E0B' }}
            />
            <span className={ui.textSecondary}>시직경 (″)</span>
          </span>
        </div>
        <span className={`font-mono text-[8.5px] ${ui.textMuted}`}>
          최대 {meta.maxApparentArcsec}″
        </span>
      </div>

      <div
        className={`border overflow-hidden ${stageBorder}`}
        style={{ background: stageBg, borderRadius: '5px' }}
      >
        <svg
          ref={trendSvgRef}
          viewBox={`0 0 ${trendW} ${trendH}`}
          onPointerDown={handleTrendPointerDown}
          onPointerMove={handleTrendPointerMove}
          onPointerUp={handleTrendPointerUp}
          onPointerCancel={handleTrendPointerUp}
          onPointerLeave={() => {
            if (!isDraggingTrend) {
              setHoverMs(null);
            }
          }}
          onDoubleClick={handleTrendDoubleClick}
          className={`w-full h-auto block touch-none select-none ${
            isDraggingTrend ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          role="slider"
          aria-label={`${meta.koName} 시직경 및 위상 역전 그래프`}
        >
          {[0, 50, 100].map((pct) => {
            const y = phaseY(pct);
            const diamLabel = Math.round((pct / 100) * meta.maxApparentArcsec);
            return (
              <g key={pct}>
                <line
                  x1={tPadL}
                  y1={y}
                  x2={trendW - tPadR}
                  y2={y}
                  stroke="rgba(148,163,184,0.14)"
                  strokeWidth={0.7}
                />
                <text
                  x={tPadL - 4}
                  y={y + 2.5}
                  textAnchor="end"
                  fill={isRed ? '#FCA5A5' : '#38BDF8'}
                  fontSize={7.5}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {pct}%
                </text>
                <text
                  x={trendW - tPadR + 4}
                  y={y + 2.5}
                  fill={isRed ? '#EF4444' : '#F59E0B'}
                  fontSize={7.5}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {diamLabel}″
                </text>
              </g>
            );
          })}

          <polyline
            points={phasePolyline}
            fill="none"
            stroke={isRed ? '#FCA5A5' : '#38BDF8'}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <polyline
            points={diamPolyline}
            fill="none"
            stroke={isRed ? '#EF4444' : '#F59E0B'}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />

          {hoverMs !== null && !isDraggingTrend && (
            <line
              x1={trendX(hoverMs)}
              y1={tPadT}
              x2={trendX(hoverMs)}
              y2={tPadT + tPlotH}
              stroke="rgba(148,163,184,0.45)"
              strokeDasharray="2 2"
              strokeWidth={0.9}
              pointerEvents="none"
            />
          )}

          <line
            x1={trendCenterX}
            y1={tPadT}
            x2={trendCenterX}
            y2={tPadT + tPlotH}
            stroke={isRed ? '#FF5252' : '#22D3EE'}
            strokeWidth={isDraggingTrend ? 2.1 : 1.5}
          />
          <circle
            cx={trendCenterX}
            cy={phaseY(snapshot.phaseFraction * 100)}
            r={3}
            fill={isRed ? '#FCA5A5' : '#38BDF8'}
            stroke="#020617"
            strokeWidth={0.8}
          />
          <circle
            cx={trendCenterX}
            cy={diamY(snapshot.apparentDiameterArcsec)}
            r={3}
            fill={isRed ? '#EF4444' : '#F59E0B'}
            stroke="#020617"
            strokeWidth={0.8}
          />

          {[0, 0.5, 1].map((frac) => {
            const tMs = trendStartMs + frac * trendSpanDays * DAY_MS;
            const d = new Date(tMs);
            const x = tPadL + frac * tPlotW;
            return (
              <text
                key={frac}
                x={x}
                y={trendH - 5}
                textAnchor={frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'}
                fill="#94A3B8"
                fontSize={7.8}
                fontFamily="IBM Plex Mono, monospace"
              >
                {d.getMonth() + 1}/{d.getDate()}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );

  const renderEventsSection = (inExpandedTab = false) => (
    <div
      className={inExpandedTab ? 'space-y-1.5' : `border p-2 space-y-1.5 ${surfaceCls}`}
      style={inExpandedTab ? undefined : { borderRadius: '6px' }}
    >
      <div className="flex items-center justify-between gap-1">
        <span className={`text-[10.5px] font-semibold flex items-center gap-1 ${ui.textPrimary}`}>
          <Compass className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
          <span>주요 회합 일정 (최대이각 · 내합 · 외합)</span>
        </span>
        {nextGreatestElong && (
          <span className={`font-mono text-[9px] tabular-nums ${ui.accentText}`}>
            최대이각 D-{Math.max(0, nextGreatestElong.daysFromRef)}일
          </span>
        )}
      </div>

      <div
        className={`${inExpandedTab ? 'max-h-[380px] overflow-y-auto astro-scroll' : ''} divide-y divide-slate-800/60`}
      >
        {upcomingEvents.map((ev) => {
          const dEv = new Date(ev.timestampMs);
          const dateStr = `${dEv.getFullYear()}.${String(dEv.getMonth() + 1).padStart(2, '0')}.${String(dEv.getDate()).padStart(2, '0')}`;
          const isNear = Math.abs(ev.timestampMs - simTimeMs) < 2 * DAY_MS;
          const isObservable =
            ev.type !== 'inferior_conj' &&
            ev.type !== 'superior_conj' &&
            ev.elongationDeg >= 12;
          const tagColor =
            ev.type === 'greatest_east' || ev.type === 'greatest_west'
              ? '#34D399'
              : ev.type === 'inferior_conj'
              ? '#FBBF24'
              : '#94A3B8';
          return (
            <button
              key={ev.id}
              type="button"
              onClick={() => {
                applySimTime(ev.timestampMs, true);
                triggerHighlight({
                  eventType: ev.type,
                  label: `${meta.koName} · ${ev.labelKo}`,
                  color: isRed ? '#FCA5A5' : tagColor,
                });
              }}
              title={
                isObservable
                  ? '관측 호기 · 클릭하여 해당 회합 시점으로 시뮬레이터 이동'
                  : '태양 근접(관측 불가) · 클릭하여 해당 회합 시점으로 시뮬레이터 이동'
              }
              className={`w-full py-1.5 px-1 text-left flex items-center justify-between gap-1.5 transition-all cursor-pointer ${
                isObservable ? 'opacity-100' : 'opacity-35 hover:opacity-75'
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
                <span className={`font-mono text-[9px] tabular-nums shrink-0 ${ui.textMuted}`}>
                  {dateStr} (D+{Math.max(0, ev.daysFromRef)})
                </span>
                <span
                  className="truncate text-[10px] font-medium"
                  style={{ color: isRed ? '#FECACA' : tagColor }}
                >
                  {ev.labelKo}
                </span>
              </div>
              <span className={`font-mono text-[9px] tabular-nums shrink-0 ${ui.textMuted}`}>
                {ev.elongationDeg.toFixed(0)}° · {ev.diameterArcsec.toFixed(1)}″{!isObservable ? ' · 관측불가' : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      className={
        expanded
          ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] gap-3 items-start text-[11px]'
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

        {/* Quick 1일 / 7일 / 30일 step controls for phase-size animation */}
        <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono tabular-nums">
          <span className={`truncate ${ui.textMuted}`}>
            {localTzLabel} {localDateValue} {localTimeValue} · UT {utTimeValue}
          </span>
          <div className="flex items-center gap-0.5 shrink-0">
            {[
              { label: '-30d', d: -30 },
              { label: '-7d', d: -7 },
              { label: '-1d', d: -1 },
              { label: '+1d', d: 1 },
              { label: '+7d', d: 7 },
              { label: '+30d', d: 30 },
            ].map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={() => applySimTime(simTimeMs + b.d * DAY_MS, true)}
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

      {/* Solar Proximity Safety Warning Banner */}
      {snapshot.solarHazardWarning && (
        <div
          className={`px-2 py-1.5 border flex items-center gap-1.5 text-[10px] font-medium ${
            isRed
              ? 'bg-red-950/80 border-red-600/80 text-red-200'
              : isWhite
              ? 'bg-rose-50 border-rose-300 text-rose-900'
              : 'bg-rose-950/60 border-rose-500/50 text-rose-200'
          }`}
          style={{ borderRadius: '6px' }}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
          <span>
            태양 근접 경고 (이각 {snapshot.elongationDeg.toFixed(1)}°): 태양과 매우 가까워 위험합니다. 절대로 맨눈·파인더·망원경으로 직접 탐색하지 마세요.
          </span>
        </div>
      )}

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

      {/* ② Composite 2-Column Viewport: Left = Phase & Scale Renderer, Right = Top-Down Orbital Minimap */}
      <div className="grid grid-cols-2 gap-1.5">
        {/* Left: Phase & Apparent Size Renderer */}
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
            <span className="font-mono tabular-nums truncate">
              위상 {(snapshot.phaseFraction * 100).toFixed(0)}% · {snapshot.apparentDiameterArcsec.toFixed(1)}″
            </span>
            <button
              type="button"
              onClick={() => setFixedScale((v) => !v)}
              title={`동일 배율 고정 축척 비교 (최대 ${meta.maxApparentArcsec}″ 기준)`}
              className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded border text-[8.5px] cursor-pointer shrink-0 transition-colors ${
                fixedScale ? ui.buttonActive : ui.buttonIdle
              }`}
            >
              <Scale className="w-2.5 h-2.5" />
              <span>고정축척</span>
            </button>
          </div>

          <svg
            viewBox={`0 0 ${phaseW} ${phaseH}`}
            className="w-full h-auto block select-none flex-1"
            role="img"
            aria-label={`${meta.koName} 실시간 위상 및 시직경 시뮬레이터`}
          >
            <defs>
              <clipPath id={discClipId}>
                <circle cx={phaseCx} cy={phaseCy} r={discR} />
              </clipPath>
              <radialGradient id={bodyGradId} cx="42%" cy="38%" r="68%">
                <stop
                  offset="0%"
                  stopColor={isRed ? '#FCA5A5' : isVenus ? '#FFFBEB' : '#E2E8F0'}
                />
                <stop
                  offset="65%"
                  stopColor={isRed ? '#DC2626' : isVenus ? '#FDE68A' : '#94A3B8'}
                />
                <stop
                  offset="100%"
                  stopColor={isRed ? '#7F1D1D' : isVenus ? '#D97706' : '#475569'}
                />
              </radialGradient>
              <radialGradient id={limbShadeId} cx="48%" cy="46%" r="58%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.06)" />
                <stop offset="70%" stopColor="rgba(0,0,0,0)" />
                <stop offset="100%" stopColor="rgba(2,6,18,0.45)" />
              </radialGradient>
              <radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
                <stop
                  offset="48%"
                  stopColor={
                    isRed
                      ? 'rgba(239,68,68,0.16)'
                      : isVenus
                      ? 'rgba(254,243,199,0.22)'
                      : 'rgba(148,163,184,0.16)'
                  }
                />
                <stop offset="100%" stopColor="rgba(0,0,0,0)" />
              </radialGradient>
            </defs>

            {/* Orientation compass markers */}
            <text
              x={5}
              y={phaseCy + 3}
              fill={isRed ? '#EF4444' : '#64748B'}
              fontSize={7.8}
              fontFamily="IBM Plex Mono, monospace"
            >
              {orientMeta.leftDir.split(' ')[0]}
            </text>
            <text
              x={phaseW - 5}
              y={phaseCy + 3}
              textAnchor="end"
              fill={isRed ? '#EF4444' : '#64748B'}
              fontSize={7.8}
              fontFamily="IBM Plex Mono, monospace"
            >
              {orientMeta.rightDir.split(' ')[0]}
            </text>
            <text
              x={phaseCx}
              y={10}
              textAnchor="middle"
              fill={isRed ? '#DC2626' : '#64748B'}
              fontSize={7.5}
              fontFamily="IBM Plex Mono, monospace"
            >
              {orientMeta.topDir.split(' ')[0]}
            </text>

            {/* Fixed-scale reference circle showing max inner-conjunction size */}
            {fixedScale && (
              <g>
                <circle
                  cx={phaseCx}
                  cy={phaseCy}
                  r={maxDiscR}
                  fill="none"
                  stroke={isRed ? 'rgba(248,113,113,0.28)' : 'rgba(148,163,184,0.28)'}
                  strokeDasharray="2.5 2.5"
                  strokeWidth={0.85}
                />
                <text
                  x={phaseCx}
                  y={phaseH - 5}
                  textAnchor="middle"
                  fill={isRed ? '#FCA5A5' : '#94A3B8'}
                  fontSize={7.5}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  최대 {meta.maxApparentArcsec}″ 기준
                </text>
              </g>
            )}

            {/* Soft planetary halo */}
            <circle cx={phaseCx} cy={phaseCy} r={discR * 1.28} fill={`url(#${haloGradId})`} />

            {/* Illuminated Planet Disc + Real NASA Photo Texture + Phase Terminator */}
            <g clipPath={`url(#${discClipId})`}>
              {planetPhotoUrl ? (
                <image
                  href={planetPhotoUrl}
                  x={phaseCx - discR}
                  y={phaseCy - discR}
                  width={discR * 2}
                  height={discR * 2}
                  preserveAspectRatio="none"
                />
              ) : (
                <>
                  <circle cx={phaseCx} cy={phaseCy} r={discR} fill={`url(#${bodyGradId})`} />

                  {/* Fallback Venus UV cloud V-bands or Mercury mottled surface hints */}
                  {isVenus ? (
                    <g opacity={isRed ? 0.14 : 0.18}>
                      <path
                        d={`M ${phaseCx - discR} ${phaseCy - discR * 0.28} Q ${phaseCx} ${phaseCy} ${phaseCx + discR} ${phaseCy - discR * 0.28}`}
                        fill="none"
                        stroke={isRed ? '#7F1D1D' : '#92400E'}
                        strokeWidth={Math.max(2, discR * 0.12)}
                      />
                      <path
                        d={`M ${phaseCx - discR} ${phaseCy + discR * 0.28} Q ${phaseCx} ${phaseCy} ${phaseCx + discR} ${phaseCy + discR * 0.28}`}
                        fill="none"
                        stroke={isRed ? '#7F1D1D' : '#92400E'}
                        strokeWidth={Math.max(2, discR * 0.1)}
                      />
                    </g>
                  ) : (
                    <g opacity={0.22}>
                      <circle cx={phaseCx - discR * 0.22} cy={phaseCy - discR * 0.18} r={discR * 0.22} fill="#334155" />
                      <circle cx={phaseCx + discR * 0.26} cy={phaseCy + discR * 0.2} r={discR * 0.18} fill="#334155" />
                      <circle cx={phaseCx - discR * 0.08} cy={phaseCy + discR * 0.34} r={discR * 0.15} fill="#1E293B" />
                    </g>
                  )}

                  <circle cx={phaseCx} cy={phaseCy} r={discR} fill={`url(#${limbShadeId})`} />
                </>
              )}

              {/* Exact phase shadow */}
              {phaseShadowPath && <path d={phaseShadowPath} fill="rgba(4,7,15,0.92)" />}
            </g>

            {/* Faint full-disc contour so razor-thin crescents show unlit limb */}
            <circle
              cx={phaseCx}
              cy={phaseCy}
              r={discR}
              fill="none"
              stroke={isRed ? 'rgba(248,113,113,0.32)' : 'rgba(148,163,184,0.28)'}
              strokeWidth={0.75}
            />

            {/* 2-second Event Target Highlight */}
            {targetHighlight && (
              <SimulatorTargetHighlight
                x={phaseCx}
                y={phaseCy}
                viewW={phaseW}
                viewH={phaseH}
                label={targetHighlight.label}
                color={targetHighlight.color}
                triggerKey={targetHighlight.key}
                baseRadius={Math.min(discR + 3, maxDiscR * 0.72)}
              />
            )}
          </svg>
        </div>

        {/* Right: Top-Down Heliocentric Orbital Minimap */}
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
            <span className="font-mono tabular-nums truncate">
              {snapshot.elongationSide === 'east' ? '동방' : '서방'} {snapshot.elongationDeg.toFixed(1)}°
            </span>
            <span className="text-[8.5px] font-medium text-amber-300 shrink-0">
              {snapshot.elongationSide === 'east' ? '저녁 서쪽' : '새벽 동쪽'}
            </span>
          </div>

          <svg
            viewBox={`0 0 ${mapW} ${mapH}`}
            className="w-full h-auto block select-none flex-1"
            role="img"
            aria-label={`태양-지구-${meta.koName} 공전 궤도 미니맵`}
          >
            {/* Earth 1 AU orbit */}
            <circle
              cx={mapCx}
              cy={mapCy}
              r={auScale}
              fill="none"
              stroke={isRed ? 'rgba(248,113,113,0.22)' : 'rgba(56,189,248,0.26)'}
              strokeDasharray="2.5 2.5"
              strokeWidth={0.85}
            />
            {/* Actual eccentric planet orbit */}
            <polygon
              points={orbitPolyStr}
              fill="none"
              stroke={
                isRed
                  ? 'rgba(252,165,165,0.45)'
                  : isVenus
                  ? 'rgba(253,224,71,0.45)'
                  : 'rgba(203,213,225,0.45)'
              }
              strokeWidth={1.0}
            />

            {/* Sightlines: Earth -> Sun & Earth -> Planet */}
            <line
              x1={earthMapPt.x}
              y1={earthMapPt.y}
              x2={mapCx}
              y2={mapCy}
              stroke="rgba(251,191,36,0.38)"
              strokeDasharray="2 2"
              strokeWidth={0.85}
            />
            <line
              x1={earthMapPt.x}
              y1={earthMapPt.y}
              x2={planetMapPt.x}
              y2={planetMapPt.y}
              stroke={isRed ? '#FCA5A5' : '#22D3EE'}
              strokeWidth={1.1}
            />

            {/* Key Orbital Configuration Pins (GEE / GWE / IC / SC) */}
            {[
              { pt: scPin, label: '외합', dy: -6, anchor: 'middle' as const },
              { pt: icPin, label: '내합', dy: 9, anchor: 'middle' as const },
              { pt: geePin, label: '동방최대', dy: 3, dx: -5, anchor: 'end' as const },
              { pt: gwePin, label: '서방최대', dy: 3, dx: 5, anchor: 'start' as const },
            ].map((pin) => (
              <g key={pin.label}>
                <circle
                  cx={pin.pt.x}
                  cy={pin.pt.y}
                  r={1.7}
                  fill={isRed ? '#EF4444' : '#64748B'}
                />
                <text
                  x={pin.pt.x + (pin.dx ?? 0)}
                  y={pin.pt.y + pin.dy}
                  textAnchor={pin.anchor}
                  fill={isRed ? '#FCA5A5' : '#94A3B8'}
                  fontSize={7.2}
                  fontFamily="Pretendard, sans-serif"
                >
                  {pin.label}
                </text>
              </g>
            ))}

            {/* Sun at center */}
            <circle cx={mapCx} cy={mapCy} r={5.2} fill={isRed ? '#EF4444' : '#FACC15'} />
            <circle
              cx={mapCx}
              cy={mapCy}
              r={8.5}
              fill={isRed ? 'rgba(239,68,68,0.22)' : 'rgba(250,204,21,0.22)'}
            />

            {/* Earth at bottom */}
            <circle
              cx={earthMapPt.x}
              cy={earthMapPt.y}
              r={3.6}
              fill={isRed ? '#F87171' : '#38BDF8'}
              stroke="#020617"
              strokeWidth={0.8}
            />
            <text
              x={earthMapPt.x + 6}
              y={earthMapPt.y + 3}
              fill={isRed ? '#FCA5A5' : '#7DD3FC'}
              fontSize={7.5}
              fontFamily="Pretendard, sans-serif"
            >
              지구
            </text>

            {/* Target Planet current position */}
            <circle
              cx={planetMapPt.x}
              cy={planetMapPt.y}
              r={4.2}
              fill={isRed ? '#FECACA' : isVenus ? '#FEF08A' : '#E2E8F0'}
              stroke="#020617"
              strokeWidth={1}
            />

            {/* 2-second Event Target Highlight on Orbital Minimap */}
            {targetHighlight && (
              <SimulatorTargetHighlight
                x={planetMapPt.x}
                y={planetMapPt.y}
                viewW={mapW}
                viewH={mapH}
                label={targetHighlight.label}
                color={targetHighlight.color}
                triggerKey={targetHighlight.key}
                baseRadius={7}
              />
            )}
          </svg>
        </div>
      </div>

      {/* Observing Window & Status Summary Strip */}
      <div className={`border p-2 space-y-1.5 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className="flex items-center justify-between gap-1.5 text-[10px]">
          <span className={`font-semibold truncate ${ui.textPrimary}`}>
            {snapshot.phaseLabelKo}
          </span>
          <span
            className={`font-medium shrink-0 text-[9.5px] ${
              snapshot.observingWindowStatus === 'optimal'
                ? 'text-emerald-400'
                : snapshot.observingWindowStatus === 'marginal'
                ? 'text-amber-300'
                : 'text-rose-400'
            }`}
          >
            {snapshot.observingWindowLabelKo}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1 text-[9.5px] font-mono tabular-nums">
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>위상</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {(snapshot.phaseFraction * 100).toFixed(0)}%
            </div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>시직경</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {snapshot.apparentDiameterArcsec.toFixed(1)}″
            </div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>태양 이각</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {snapshot.elongationDeg.toFixed(1)}°
            </div>
          </div>
          <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
            <div className={`font-sans text-[8.5px] ${ui.textMuted}`}>등급</div>
            <div className={`font-semibold ${ui.textPrimary}`}>
              {snapshot.magnitude.toFixed(1)}m
            </div>
          </div>
        </div>
      </div>

      {!expanded && (
        <>
          {renderTwilightSection(false)}
          {renderTrendSection(false)}
          {renderEventsSection(false)}
        </>
      )}

      {/* Planet-Specific Observing Guide Accordions */}
      <div className={`border p-2 space-y-1 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className={`text-[10.5px] font-semibold mb-1 flex items-center gap-1 ${ui.textPrimary}`}>
          <Sparkles className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
          <span>{meta.koName} 특화 관측 가이드</span>
        </div>
        {guides.map((g) => {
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

      {expanded && (
        <div
          className={`border p-2.5 space-y-2.5 ${surfaceCls}`}
          style={{ borderRadius: '6px' }}
        >
          <div className="grid grid-cols-2 gap-1" role="tablist" aria-label={`${meta.koName} 시뮬레이션 탭`}>
            <button
              type="button"
              role="tab"
              aria-selected={expandedRightTab === 'trajectory'}
              onClick={() => setExpandedRightTab('trajectory')}
              className={`py-1.5 px-2 border text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
                expandedRightTab === 'trajectory' ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              위상 · 박명 궤적
            </button>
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
              주요 이벤트 ({upcomingEvents.length})
            </button>
          </div>
          {expandedRightTab === 'trajectory' ? (
            <div className="space-y-3">
              {renderTrendSection(true)}
              <div className={`border-t pt-2.5 ${ui.divider}`}>
                {renderTwilightSection(true)}
              </div>
            </div>
          ) : (
            renderEventsSection(true)
          )}
        </div>
      )}
    </div>
  );
}
