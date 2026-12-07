import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Eye,
  Maximize2,
  Minimize2,
  Orbit,
  Sparkles,
} from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import {
  formatUtDateTimeShort,
  formatUtTime,
} from '../utils/jupiterSatellites';
import {
  computeSaturnEvents,
  computeSaturnSystem,
  computeSaturnWaveData,
  SATURN_FLATTENING,
  SATURN_MOONS_META,
  SATURN_RING_RADII,
  SaturnMoonId,
} from '../utils/saturnSystem';
import { checkPlanetEventObservability } from '../utils/planetEventVisibility';
import { usePlanetPhotoDisc } from '../utils/planetTextureRenderer';
import { getUiTheme } from '../utils/themeClasses';
import { OpticalOrientation } from './JupiterSimulatorPanel';
import { SimulatorTargetHighlight, useEventTargetHighlight } from './SimulatorTargetHighlight';
import { SimulatorTimeStepper } from './SimulatorTimeStepper';

interface SaturnSimulatorPanelProps {
  /** Global NoxChart observation timestamp (ms UTC) */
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

const EQUIP_GUIDES = [
  {
    id: 'bino',
    title: '쌍안경 (10×50 이상)',
    summary: '길쭉한 타원형 본체 윤곽 · 8.4등급 타이탄 확인',
    detail:
      '안정적으로 거치한 10×50 쌍안경으로도 토성이 원형이 아닌 길쭉한 타원형으로 보이며, 최대 이각 부근에 놓인 주황빛 8등급대 위성 타이탄을 어렵지 않게 찾아낼 수 있습니다.',
  },
  {
    id: 'small',
    title: '소형 망원경 (구경 80~100mm)',
    summary: '고리와 본체 사이 틈 분리 · 타이탄 및 9.7등급 레아 관측',
    detail:
      '80~140배 배율에서 고리와 본체 사이의 어두운 공간과 고리에 드리워진 토성 본체의 그림자가 또렷이 보입니다. 어두운 하늘에서는 타이탄과 함께 레아·테티스·디오네까지 확인 가능합니다.',
  },
  {
    id: 'large',
    title: '중·대구경 반사 · 돕소니언 (8~12인치 이상)',
    summary: '카시니 간극 분리 · 안쪽 C고리 · 11.7등급 엔셀라두스 추적',
    detail:
      '200배 이상 고배율에서 A고리와 B고리 사이의 검은 카시니 간극(Cassini Division)과 반투명 안쪽 C고리(크레이프 고리), 본체 표면의 은은한 구름 띠가 드러납니다. 고리 끝단 바깥을 비껴 볼 때 11.7등급 엔셀라두스까지 추적할 수 있습니다.',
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

export function SaturnSimulatorPanel({
  chartTimestampMs,
  observerLatDeg = 37.5665,
  observerLonDeg = 126.978,
  theme,
  expanded = false,
  onToggleExpanded,
  onApplyToChartTime,
}: SaturnSimulatorPanelProps) {
  const ui = getUiTheme(theme);
  const svgUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const globeClipId = `${svgUid}-sat-globe-clip`;
  const bandsGradId = `${svgUid}-sat-bands-grad`;
  const limbShadeId = `${svgUid}-sat-limb-shade`;
  const backRingClipId = `${svgUid}-sat-back-ring-clip`;

  const [simTimeMs, setSimTimeMs] = useState<number>(chartTimestampMs);
  const [syncWithChart, setSyncWithChart] = useState<boolean>(true);
  const [orientation, setOrientation] = useState<OpticalOrientation>('upright');
  const [spanDays, setSpanDays] = useState<1 | 3 | 7>(3);
  const [showOrbits, setShowOrbits] = useState<boolean>(true);
  const [showIapetus, setShowIapetus] = useState<boolean>(false);
  const [openGuideId, setOpenGuideId] = useState<string | null>('large');
  const [isDraggingWave, setIsDraggingWave] = useState(false);
  const [hoverMs, setHoverMs] = useState<number | null>(null);
  const [eventAnchorMs, setEventAnchorMs] = useState<number>(chartTimestampMs);
  const [expandedRightTab, setExpandedRightTab] = useState<'wave' | 'events'>('wave');
  const { highlight: targetHighlight, triggerHighlight } = useEventTargetHighlight<{
    moonId: SaturnMoonId;
    preferShadow: boolean;
    label: string;
    color: string;
  }>(2000);

  const lastChartSyncRef = useRef<number>(chartTimestampMs);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientY: number;
    startSimMs: number;
    moved: boolean;
  } | null>(null);

  const applySimTime = useCallback(
    (nextMs: number, _recenterWave = true) => {
      setSimTimeMs(nextMs);
      if (syncWithChart && onApplyToChartTime) {
        lastChartSyncRef.current = nextMs;
        onApplyToChartTime(nextMs);
      }
    },
    [syncWithChart, onApplyToChartTime]
  );

  useEffect(() => {
    if (!syncWithChart || isDraggingWave) return;
    if (Math.abs(chartTimestampMs - lastChartSyncRef.current) >= 1000) {
      lastChartSyncRef.current = chartTimestampMs;
      setSimTimeMs(chartTimestampMs);
    }
  }, [chartTimestampMs, syncWithChart, isDraggingWave]);

  useEffect(() => {
    if (isDraggingWave) return;
    if (Math.abs(simTimeMs - eventAnchorMs) >= 30 * 60000) {
      setEventAnchorMs(simTimeMs);
    }
  }, [simTimeMs, isDraggingWave, eventAnchorMs]);

  const orientMeta = useMemo(
    () => ORIENTATION_OPTIONS.find((o) => o.id === orientation) ?? ORIENTATION_OPTIONS[0],
    [orientation]
  );

  const snapshot = useMemo(() => computeSaturnSystem(simTimeMs), [simTimeMs]);

  // Wave window is ALWAYS centered on simTimeMs so the center line stays fixed and curves scroll underneath!
  const totalWaveHours = spanDays * 24;
  const waveWindowStartMs = useMemo(
    () => simTimeMs - (totalWaveHours / 2) * 3600000,
    [simTimeMs, totalWaveHours]
  );

  const waveSamples = useMemo(
    () => computeSaturnWaveData(waveWindowStartMs, spanDays),
    [waveWindowStartMs, spanDays]
  );

  const saturnEvents = useMemo(
    () => computeSaturnEvents(eventAnchorMs - (totalWaveHours / 2) * 3600000, spanDays),
    [eventAnchorMs, totalWaveHours, spanDays]
  );

  const isRed = theme === 'red';
  const isWhite = theme === 'white';
  const saturnPhotoUrl = usePlanetPhotoDisc({
    planet: 'saturn',
    centerLonEDeg: ((simTimeMs / 3600000) * (360 / 10.656)) % 360,
    subEarthLatDeg: snapshot.ringTiltDeg,
    xSign: orientMeta.xSign,
    ySign: orientMeta.ySign,
    size: expanded ? 220 : 180,
    theme,
    limbExp: 0.38,
    limbMin: 0.56,
    contrast: 1.08,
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

  const getMoonColor = (raw: string, id: SaturnMoonId): string => {
    if (!isRed) return raw;
    switch (id) {
      case 'Titan':
        return '#FCA5A5';
      case 'Rhea':
        return '#F87171';
      case 'Dione':
        return '#EF4444';
      case 'Tethys':
        return '#DC2626';
      case 'Enceladus':
        return '#FECACA';
      case 'Iapetus':
        return '#B91C1C';
    }
  };

  const localTzLabel = getLocalTzLabel();
  const localDateValue = formatLocalDateStr(simTimeMs);
  const localTimeValue = formatLocalTime(simTimeMs);
  const utTimeValue = formatUtTime(simTimeMs);

  const handleToggleSyncWithChart = (checked: boolean) => {
    setSyncWithChart(checked);
    if (checked) {
      lastChartSyncRef.current = chartTimestampMs;
      setSimTimeMs(chartTimestampMs);
    }
  };

  // ---------------------------------------------------------------------------
  // 2D Real-time 3D-layered Saturn Rings + 5 (+1) Moons Viewport
  // ---------------------------------------------------------------------------
  const viewW = expanded ? 560 : 340;
  const viewH = expanded ? 214 : 172;
  const viewCx = viewW / 2;
  const viewCy = viewH / 2 + 2;

  // Saturn globe radius (detailed enough to show Cassini Division & C-ring clearly!)
  const satRx = expanded ? 28 : 22;
  const satRy = satRx * (1 - SATURN_FLATTENING);
  const maxSpanRs = showIapetus ? 61.0 : 22.5;
  const halfInnerW = viewW * 0.455;

  // Piece-wise monotonic radial mapping so the globe+rings (0..2.35 R_S) stay richly detailed
  // while Titan (20.3 R_S) or Iapetus (59 R_S) fits inside the stage cleanly.
  const ringScale = satRx; // 1 R_S inside ring zone = satRx pixels
  const ringOuterRs = SATURN_RING_RADII.aOuter; // 2.269 R_S
  const ringOuterPx = ringOuterRs * ringScale;

  const mapRsX = (xRs: number): number => {
    const sx = xRs * orientMeta.xSign;
    const absX = Math.abs(sx);
    if (absX <= ringOuterRs) {
      return viewCx + sx * ringScale;
    }
    const t = Math.min(1.04, (absX - ringOuterRs) / (maxSpanRs - ringOuterRs));
    return viewCx + Math.sign(sx) * (ringOuterPx + t * (halfInnerW - ringOuterPx));
  };

  const mapRsY = (yRs: number): number => {
    const sy = yRs * orientMeta.ySign;
    const absY = Math.abs(sy);
    if (absY <= ringOuterRs) {
      return viewCy - sy * ringScale;
    }
    const maxY = viewH * 0.43;
    const t = Math.min(1.0, (absY - ringOuterRs) / Math.max(1, maxSpanRs * 0.5 - ringOuterRs));
    return viewCy - Math.sign(sy) * (ringOuterPx + t * Math.max(0, maxY - ringOuterPx));
  };

  const sinB = Math.sin((snapshot.ringTiltDeg * Math.PI) / 180);
  const absSinB = Math.abs(sinB);
  const ringYScale = Math.max(0.015, absSinB);

  // Determine which half of the ring ellipse is in FRONT of Saturn!
  // In North-up view (ySign = +1): when B > 0 (North pole tilted toward Earth),
  // the NEAR (front) half of the rings lies SOUTH of center (SVG +Y, lower half, angles 0..PI in SVG!).
  // When B < 0 (South pole tilted toward Earth), the NEAR half lies NORTH of center (SVG -Y, upper half!).
  // Flipping ySign (-1 for inverted Newtonian) swaps top/bottom!
  const frontIsLowerHalf = snapshot.ringTiltDeg * orientMeta.ySign >= 0;

  // Build exact SVG elliptical arc for a ring band (outerRadius -> innerRadius) for either upper or lower half
  const buildRingBandHalfPath = (
    rOuterRs: number,
    rInnerRs: number,
    lowerHalf: boolean
  ): string => {
    const rxO = rOuterRs * ringScale;
    const ryO = rxO * ringYScale;
    const rxI = rInnerRs * ringScale;
    const ryI = rxI * ringYScale;
    const sweepOuter = lowerHalf ? 1 : 0;
    const sweepInner = lowerHalf ? 0 : 1;
    // Start at right end (+rxO, 0) -> sweep to left (-rxO, 0) -> line to (-rxI, 0) -> sweep back to (+rxI, 0)
    return [
      `M ${(viewCx + rxO).toFixed(2)} ${viewCy.toFixed(2)}`,
      `A ${rxO.toFixed(2)} ${ryO.toFixed(2)} 0 0 ${sweepOuter} ${(viewCx - rxO).toFixed(2)} ${viewCy.toFixed(2)}`,
      `L ${(viewCx - rxI).toFixed(2)} ${viewCy.toFixed(2)}`,
      `A ${rxI.toFixed(2)} ${ryI.toFixed(2)} 0 0 ${sweepInner} ${(viewCx + rxI).toFixed(2)} ${viewCy.toFixed(2)}`,
      'Z',
    ].join(' ');
  };

  // Saturn globe shadow cast across the back ring (shifts opposite to Sun X direction)
  const globeShadowDirX = -(snapshot.lightInCam[0] >= 0 ? 1 : -1) * orientMeta.xSign;

  const visibleMoons = useMemo(
    () => snapshot.moons.filter((m) => showIapetus || m.isCoreFive),
    [snapshot.moons, showIapetus]
  );

  // Stagger moon labels cleanly
  const placedMoons = useMemo(() => {
    const raw = visibleMoons.map((m) => ({
      moon: m,
      px: mapRsX(m.x),
      py: mapRsY(m.y),
      shadowPx: m.shadowX !== null ? viewCx + m.shadowX * orientMeta.xSign * satRx : null,
      shadowPy: m.shadowY !== null ? viewCy - m.shadowY * orientMeta.ySign * satRy : null,
      labelYOffset: -16,
    }));
    const sorted = [...raw].sort((a, b) => a.px - b.px);
    const lanes = [-18, 20, -32, 34, -46, 48];
    for (let i = 0; i < sorted.length; i++) {
      let chosen = 0;
      for (let l = 0; l < lanes.length; l++) {
        let clash = false;
        for (let j = 0; j < i; j++) {
          if (Math.abs(sorted[i].px - sorted[j].px) < 52 && sorted[j].labelYOffset === lanes[l]) {
            clash = true;
            break;
          }
        }
        if (!clash) {
          chosen = l;
          break;
        }
      }
      sorted[i].labelYOffset = lanes[chosen];
    }
    return raw;
  }, [visibleMoons, orientMeta.xSign, orientMeta.ySign, viewW, viewH, showIapetus, expanded]);

  const backMoons = placedMoons.filter((p) => p.moon.z > 0 && !p.moon.isOcculted);
  const frontMoons = placedMoons.filter((p) => p.moon.z <= 0);
  const activeShadows = placedMoons.filter(
    (p) => p.moon.isShadowTransiting && p.shadowPx !== null && p.shadowPy !== null
  );

  // ---------------------------------------------------------------------------
  // Sky & Telescope Multi-Day Wave Graph (1d / 3d / 7d) + 60fps Dragging
  // ---------------------------------------------------------------------------
  const waveSvgRef = useRef<SVGSVGElement | null>(null);
  const waveW = expanded ? 380 : 340;
  const waveH = expanded ? 320 : 210;
  const padL = 42;
  const padR = 14;
  const padT = 18;
  const padB = 18;
  const plotW = waveW - padL - padR;
  const plotH = waveH - padT - padB;
  const waveMaxRs = 22.0; // Focus on Core 5 (Titan max = 20.3 R_S) so curves are crisp and spacious
  const waveCx = padL + plotW / 2;

  const waveX = (xRs: number) =>
    waveCx + ((xRs * orientMeta.xSign) / waveMaxRs) * (plotW * 0.48);
  const waveGlobeHalfW = Math.max(3.5, (1.0 / waveMaxRs) * (plotW * 0.48));
  const waveRingHalfW = Math.max(7.5, (SATURN_RING_RADII.aOuter / waveMaxRs) * (plotW * 0.48));
  const waveY = (offsetHrs: number) => padT + (offsetHrs / totalWaveHours) * plotH;

  const currentOffsetHours = totalWaveHours / 2;
  const cursorY = padT + plotH / 2;

  const getWaveSvgY = (clientY: number): number | null => {
    const svg = waveSvgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const scaleY = waveH / Math.max(1, rect.height);
    return (clientY - rect.top) * scaleY;
  };

  const msFromWaveSvgY = (localY: number): number => {
    const frac = Math.max(0, Math.min(1, (localY - padT) / plotH));
    return Math.round(waveWindowStartMs + frac * totalWaveHours * 3600000);
  };

  const handleWavePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientY: e.clientY,
      startSimMs: simTimeMs,
      moved: false,
    };
  };

  const handleWavePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragStateRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const svg = waveSvgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dyPx = e.clientY - drag.startClientY;
      if (!drag.moved && Math.abs(dyPx) < 3) return;
      drag.moved = true;
      if (!isDraggingWave) setIsDraggingWave(true);
      setHoverMs(null);
      const scaleY = waveH / Math.max(1, rect.height);
      const dySvg = dyPx * scaleY;
      // Dragging background UP (dySvg < 0) pulls future times up to the fixed center line -> time increases!
      const deltaMs = -(dySvg / plotH) * totalWaveHours * 3600000;
      applySimTime(Math.round(drag.startSimMs + deltaMs), true);
      return;
    }
    const localY = getWaveSvgY(e.clientY);
    if (localY !== null && localY >= padT && localY <= padT + plotH) {
      setHoverMs(msFromWaveSvgY(localY));
    } else {
      setHoverMs(null);
    }
  };

  const handleWavePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setIsDraggingWave(false);
  };

  const handleWavePointerLeave = () => {
    if (!dragStateRef.current) {
      setHoverMs(null);
    }
  };

  const handleWaveDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const localY = getWaveSvgY(e.clientY);
    if (localY === null) return;
    const clickedMs = msFromWaveSvgY(localY);
    setHoverMs(null);
    applySimTime(clickedMs, true);
  };

  const coreWaveMoons = SATURN_MOONS_META.filter((m) => m.isCoreFive);
  const moonPolylines = useMemo(() => {
    return coreWaveMoons.map((meta) => {
      const pts = waveSamples
        .map((s) => `${waveX(s.moons[meta.id].x).toFixed(1)},${waveY(s.offsetHours).toFixed(1)}`)
        .join(' ');
      return {
        meta,
        pts,
        color: getMoonColor(meta.color, meta.id),
      };
    });
  }, [waveSamples, orientMeta.xSign, spanDays, waveW, waveH, isRed]);

  const timeTicks = useMemo(() => {
    const ticks: { offsetHrs: number; label: string; isMidnight: boolean }[] = [];
    const stepHrs = spanDays === 1 ? 3 : spanDays === 3 ? 12 : 24;
    const windowEndMs = waveWindowStartMs + totalWaveHours * 3600000;
    const startD = new Date(waveWindowStartMs);
    startD.setMinutes(0, 0, 0);
    const rem = startD.getHours() % stepHrs;
    if (rem !== 0) {
      startD.setHours(startD.getHours() + (stepHrs - rem));
    }
    if (startD.getTime() < waveWindowStartMs) {
      startD.setHours(startD.getHours() + stepHrs);
    }
    for (let t = startD.getTime(); t <= windowEndMs + 1000; t += stepHrs * 3600000) {
      const offsetHrs = (t - waveWindowStartMs) / 3600000;
      if (offsetHrs < -0.001 || offsetHrs > totalWaveHours + 0.001) continue;
      const d = new Date(t);
      const hr = d.getHours();
      const isMid = hr === 0;
      const label = isMid
        ? `${d.getMonth() + 1}/${d.getDate()}`
        : spanDays === 1
        ? `${String(hr).padStart(2, '0')}:00`
        : `${String(hr).padStart(2, '0')}h`;
      ticks.push({ offsetHrs, label, isMidnight: isMid });
    }
    return ticks;
  }, [waveWindowStartMs, spanDays, totalWaveHours]);

  // Helper to render ring layers for either back half or front half
  const renderRingHalf = (isLower: boolean) => {
    const dimFactor = snapshot.isDarkRingSide ? 0.55 : 1.0;
    const cFill = isRed
      ? `rgba(185,28,28,${0.26 * dimFactor})`
      : `rgba(148,136,118,${0.32 * dimFactor})`;
    const bFill = isRed
      ? `rgba(239,68,68,${0.78 * dimFactor})`
      : `rgba(234,218,180,${0.92 * dimFactor})`;
    const aFill = isRed
      ? `rgba(220,38,38,${0.62 * dimFactor})`
      : `rgba(202,188,158,${0.78 * dimFactor})`;
    return (
      <g>
        {/* C Ring (translucent crepe ring) */}
        <path
          d={buildRingBandHalfPath(SATURN_RING_RADII.cOuter, SATURN_RING_RADII.cInner, isLower)}
          fill={cFill}
        />
        {/* B Ring (brightest, densest) */}
        <path
          d={buildRingBandHalfPath(SATURN_RING_RADII.bOuter, SATURN_RING_RADII.bInner, isLower)}
          fill={bFill}
        />
        {/* Cassini Division (sharp dark gap) */}
        <path
          d={buildRingBandHalfPath(
            SATURN_RING_RADII.cassiniOuter,
            SATURN_RING_RADII.cassiniInner,
            isLower
          )}
          fill={stageBg}
          opacity={0.92}
        />
        {/* A Ring (outer band) */}
        <path
          d={buildRingBandHalfPath(SATURN_RING_RADII.aOuter, SATURN_RING_RADII.aInner, isLower)}
          fill={aFill}
        />
      </g>
    );
  };

  const ringFaceLabel = snapshot.isEdgeOn
    ? '고리 소실기 (Edge-on)'
    : snapshot.ringTiltDeg >= 0
    ? '북면 노출'
    : '남면 노출';

  // Resolve 2-second clicked event target coordinates inside the Saturn SVG viewport
  const resolvedHighlight = useMemo(() => {
    if (!targetHighlight) return null;
    const pm = placedMoons.find((p) => p.moon.id === targetHighlight.moonId);
    if (pm) {
      if (targetHighlight.preferShadow && pm.shadowPx !== null && pm.shadowPy !== null) {
        return { x: pm.shadowPx, y: pm.shadowPy, baseRadius: 7, isGhost: false };
      }
      return { x: pm.px, y: pm.py, baseRadius: 8, isGhost: pm.moon.isOcculted };
    }
    const rawMoon = snapshot.moons.find((m) => m.id === targetHighlight.moonId);
    if (!rawMoon) return null;
    return {
      x: mapRsX(rawMoon.x),
      y: mapRsY(rawMoon.y),
      baseRadius: 8,
      isGhost: rawMoon.isOcculted,
    };
  }, [targetHighlight, placedMoons, snapshot.moons, orientMeta.xSign, orientMeta.ySign, viewW, viewH, showIapetus, expanded]);

  const headerControlsSection = (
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
  );

  const edgeOnBanner = snapshot.isEdgeOn ? (
    <div
      className={`px-2 py-1.5 border flex items-center gap-1.5 text-[10px] font-medium ${
        isRed
          ? 'bg-red-950/70 border-red-700/70 text-red-200'
          : isWhite
          ? 'bg-amber-50 border-amber-300 text-amber-900'
          : 'bg-amber-950/50 border-amber-500/45 text-amber-200'
      }`}
      style={{ borderRadius: '6px' }}
    >
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      <span>
        고리 소실기 (Edge-on · B = {snapshot.ringTiltDeg >= 0 ? '+' : ''}
        {snapshot.ringTiltDeg.toFixed(2)}°): 고리가 매우 가늘게 보이며 타이탄 면통과·그림자 통과가 발생할 수 있는 시기입니다.
      </span>
    </div>
  ) : null;

  const orientationSection = (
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
  );

  const viewportSection = (
    <div className="space-y-2">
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
          <span className="font-mono tabular-nums">
            B = {snapshot.ringTiltDeg >= 0 ? '+' : ''}
            {snapshot.ringTiltDeg.toFixed(1)}° ({ringFaceLabel})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowOrbits((v) => !v)}
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[9px] cursor-pointer transition-colors ${
                showOrbits ? ui.buttonActive : ui.buttonIdle
              }`}
            >
              <Orbit className="w-2.5 h-2.5" />
              <span>궤도선</span>
            </button>
            <button
              type="button"
              onClick={() => setShowIapetus((v) => !v)}
              className={`px-1.5 py-0.5 rounded border text-[9px] cursor-pointer transition-colors ${
                showIapetus ? ui.buttonActive : ui.buttonIdle
              }`}
            >
              이아페투스
            </button>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="실시간 토성 고리 기울기 및 5대 위성 입체 배치도"
        >
          <defs>
            <clipPath id={globeClipId}>
              <ellipse cx={viewCx} cy={viewCy} rx={satRx} ry={satRy} />
            </clipPath>
            <linearGradient id={bandsGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isRed ? '#6B1111' : '#8C7A56'} />
              <stop offset="22%" stopColor={isRed ? '#991B1B' : '#C9B382'} />
              <stop offset="44%" stopColor={isRed ? '#DC2626' : '#F3E5BE'} />
              <stop offset="56%" stopColor={isRed ? '#DC2626' : '#EFE0B6'} />
              <stop offset="76%" stopColor={isRed ? '#991B1B' : '#C4AC7B'} />
              <stop offset="100%" stopColor={isRed ? '#5A0E0E' : '#7D6C4C'} />
            </linearGradient>
            <radialGradient id={limbShadeId} cx="44%" cy="42%" r="60%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.08)" />
              <stop offset="68%" stopColor="rgba(0,0,0,0)" />
              <stop offset="100%" stopColor="rgba(5,7,14,0.66)" />
            </radialGradient>
            <clipPath id={backRingClipId}>
              <rect
                x={0}
                y={frontIsLowerHalf ? 0 : viewCy}
                width={viewW}
                height={viewH / 2 + 2}
              />
            </clipPath>
          </defs>

          {/* Compass direction markers */}
          <text
            x={8}
            y={viewCy - 6}
            fill={isRed ? '#EF4444' : '#94A3B8'}
            fontSize={9}
            fontFamily="IBM Plex Mono, monospace"
          >
            {orientMeta.leftDir}
          </text>
          <text
            x={viewW - 8}
            y={viewCy - 6}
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

          {/* Optional satellite orbital ellipse guide lines */}
          {showOrbits &&
            visibleMoons.map((m) => {
              const rx = Math.abs(mapRsX(m.orbitRadiusRs) - viewCx);
              const ry = Math.max(1.5, Math.abs(mapRsY(m.orbitRadiusRs * absSinB) - viewCy));
              return (
                <ellipse
                  key={`orb_${m.id}`}
                  cx={viewCx}
                  cy={viewCy}
                  rx={rx}
                  ry={ry}
                  fill="none"
                  stroke={getMoonColor(m.color, m.id)}
                  strokeOpacity={m.id === 'Titan' ? 0.28 : 0.16}
                  strokeDasharray="2.5 3"
                  strokeWidth={0.75}
                />
              );
            })}

          {/* Z-Layer 1: Back Half of Saturn's Rings */}
          {snapshot.isEdgeOn ? (
            <line
              x1={viewCx - SATURN_RING_RADII.aOuter * ringScale}
              y1={viewCy}
              x2={viewCx + SATURN_RING_RADII.aOuter * ringScale}
              y2={viewCy}
              stroke={isRed ? '#F87171' : '#E6D6AE'}
              strokeWidth={1.6}
              opacity={0.85}
            />
          ) : (
            <g>
              {renderRingHalf(!frontIsLowerHalf)}
              <g clipPath={`url(#${backRingClipId})`}>
                <ellipse
                  cx={viewCx + globeShadowDirX * satRx * 0.42}
                  cy={viewCy + (frontIsLowerHalf ? -satRy * 0.48 : satRy * 0.48)}
                  rx={satRx * 0.92}
                  ry={satRy * 0.85}
                  fill="#04070E"
                  opacity={0.72}
                />
              </g>
            </g>
          )}

          {/* Z-Layer 2: Back-Hemisphere Moons */}
          {backMoons.map(({ moon, px, py, labelYOffset }) => {
            const col = getMoonColor(moon.color, moon.id);
            const r = moon.id === 'Titan' ? 3.8 : moon.id === 'Rhea' ? 2.9 : 2.3;
            return (
              <g key={moon.id}>
                <circle
                  cx={px}
                  cy={py}
                  r={r}
                  fill={moon.isEclipsed ? '#7F1D1D' : col}
                  opacity={moon.isEclipsed ? 0.6 : 0.9}
                />
                <line
                  x1={px}
                  y1={py + (labelYOffset > 0 ? r + 1 : -r - 1)}
                  x2={px}
                  y2={py + labelYOffset + (labelYOffset > 0 ? -7 : 5)}
                  stroke={col}
                  strokeOpacity={0.35}
                  strokeWidth={0.7}
                />
                <text
                  x={px}
                  y={py + labelYOffset}
                  textAnchor="middle"
                  fill={col}
                  fontSize={expanded ? 9.5 : 8.4}
                  fontWeight={moon.id === 'Titan' ? 700 : 500}
                  fontFamily="IBM Plex Mono, Pretendard, sans-serif"
                >
                  {moon.name} {moon.mag.toFixed(1)}m
                </text>
              </g>
            );
          })}

          {/* Z-Layer 3: Oblate Saturn Globe (Real NASA Cassini Photo) */}
          <g clipPath={`url(#${globeClipId})`}>
            {saturnPhotoUrl ? (
              <image
                href={saturnPhotoUrl}
                x={viewCx - satRx}
                y={viewCy - satRy}
                width={satRx * 2}
                height={satRy * 2}
                preserveAspectRatio="none"
              />
            ) : (
              <>
                <ellipse
                  cx={viewCx}
                  cy={viewCy}
                  rx={satRx}
                  ry={satRy}
                  fill={`url(#${bandsGradId})`}
                />
                <rect
                  x={viewCx - satRx}
                  y={viewCy - satRy * 0.14}
                  width={satRx * 2}
                  height={satRy * 0.28}
                  fill={isRed ? 'rgba(252,165,165,0.16)' : 'rgba(255,248,225,0.22)'}
                />
                <rect
                  x={viewCx - satRx}
                  y={viewCy - satRy * 0.42}
                  width={satRx * 2}
                  height={satRy * 0.12}
                  fill={isRed ? 'rgba(127,29,29,0.28)' : 'rgba(150,124,84,0.22)'}
                />
                <rect
                  x={viewCx - satRx}
                  y={viewCy + satRy * 0.3}
                  width={satRx * 2}
                  height={satRy * 0.12}
                  fill={isRed ? 'rgba(127,29,29,0.28)' : 'rgba(150,124,84,0.22)'}
                />
                <ellipse
                  cx={viewCx}
                  cy={viewCy}
                  rx={satRx}
                  ry={satRy}
                  fill={`url(#${limbShadeId})`}
                />
              </>
            )}
            {activeShadows.map(({ moon, shadowPx, shadowPy }) => (
              <circle
                key={`sh_${moon.id}`}
                cx={shadowPx!}
                cy={shadowPy!}
                r={moon.id === 'Titan' ? Math.max(2.2, satRx * 0.095) : 1.5}
                fill="#02040A"
              />
            ))}
          </g>

          <ellipse
            cx={viewCx}
            cy={viewCy}
            rx={satRx}
            ry={satRy}
            fill="none"
            stroke={isRed ? 'rgba(248,113,113,0.35)' : 'rgba(243,229,190,0.28)'}
            strokeWidth={0.8}
          />

          {/* Z-Layer 4: Front Half of Saturn's Rings */}
          {!snapshot.isEdgeOn && renderRingHalf(frontIsLowerHalf)}

          {/* Z-Layer 5: Front-Hemisphere Moons */}
          {frontMoons.map(({ moon, px, py, labelYOffset }) => {
            const col = getMoonColor(moon.color, moon.id);
            const r = moon.id === 'Titan' ? 3.8 : moon.id === 'Rhea' ? 2.9 : 2.3;
            return (
              <g key={moon.id}>
                {moon.isTransiting && (
                  <circle
                    cx={px}
                    cy={py}
                    r={r + 1.5}
                    fill="none"
                    stroke="#020617"
                    strokeWidth={1.5}
                  />
                )}
                <circle
                  cx={px}
                  cy={py}
                  r={r}
                  fill={col}
                  stroke={moon.isTransiting ? '#FFFFFF' : 'none'}
                  strokeWidth={moon.isTransiting ? 0.8 : 0}
                />
                <line
                  x1={px}
                  y1={py + (labelYOffset > 0 ? r + 1 : -r - 1)}
                  x2={px}
                  y2={py + labelYOffset + (labelYOffset > 0 ? -7 : 5)}
                  stroke={col}
                  strokeOpacity={0.42}
                  strokeWidth={0.7}
                />
                <text
                  x={px}
                  y={py + labelYOffset}
                  textAnchor="middle"
                  fill={col}
                  fontSize={expanded ? 9.5 : 8.4}
                  fontWeight={moon.id === 'Titan' ? 700 : 500}
                  fontFamily="IBM Plex Mono, Pretendard, sans-serif"
                >
                  {moon.name} {moon.mag.toFixed(1)}m
                </text>
              </g>
            );
          })}

          {/* 2-Second Clicked Event Target Highlight */}
          {targetHighlight && resolvedHighlight && (
            <SimulatorTargetHighlight
              x={resolvedHighlight.x}
              y={resolvedHighlight.y}
              viewW={viewW}
              viewH={viewH}
              label={targetHighlight.label}
              color={targetHighlight.color}
              triggerKey={targetHighlight.key}
              baseRadius={resolvedHighlight.baseRadius}
              isGhost={resolvedHighlight.isGhost}
            />
          )}
        </svg>

        {/* Bottom Status Bar */}
        <div
          className={`px-2 py-1.5 border-t grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] ${
            isRed
              ? 'border-red-900/50 bg-[#120202] text-red-200'
              : 'border-slate-800/90 bg-[#0A101D] text-slate-300'
          }`}
        >
          <div className="font-mono tabular-nums truncate">
            본체 {snapshot.globeEqArcsec.toFixed(1)}″ · 고리 {snapshot.ringMajorArcsec.toFixed(1)}″×
            {snapshot.ringMinorArcsec.toFixed(1)}″
          </div>
          <div className="text-right truncate font-medium text-amber-300">
            타이탄: {snapshot.titanPositionLabelKo}
          </div>
        </div>
      </div>

      {/* Ring / Tilt Summary Metrics */}
      <div className="grid grid-cols-3 gap-1 text-[9.5px] font-mono tabular-nums">
        <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
          <div className={`font-sans text-[9px] ${ui.textMuted}`}>고리 기울기</div>
          <div className={`font-semibold ${ui.textPrimary}`}>
            {snapshot.ringTiltDeg >= 0 ? '+' : ''}
            {snapshot.ringTiltDeg.toFixed(1)}°
          </div>
        </div>
        <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
          <div className={`font-sans text-[9px] ${ui.textMuted}`}>고리 외경</div>
          <div className={`font-semibold ${ui.textPrimary}`}>
            {snapshot.ringMajorArcsec.toFixed(1)}″
          </div>
        </div>
        <div className={`px-1.5 py-1 border rounded ${ui.border} ${ui.panelMuted}`}>
          <div className={`font-sans text-[9px] ${ui.textMuted}`}>자전축 PA</div>
          <div className={`font-semibold ${ui.textPrimary}`}>
            {snapshot.northPolePaDeg.toFixed(1)}°
          </div>
        </div>
      </div>
    </div>
  );

  const waveSection = (
    <div className={expanded ? 'space-y-1.5' : `border p-2 space-y-1.5 ${surfaceCls}`} style={expanded ? undefined : { borderRadius: '6px' }}>
      <div className="flex items-center justify-between gap-1.5">
        <span className={`text-[10.5px] font-semibold tracking-[-0.03em] truncate ${ui.textPrimary}`}>
          {expanded ? '배경 드래그 · 더블클릭 이동' : '위성 이각 궤적 (배경 드래그 · 더블클릭 이동)'}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {([1, 3, 7] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setSpanDays(days)}
              className={`px-1.5 py-0.5 border text-[9.5px] font-mono cursor-pointer transition-colors ${
                spanDays === days ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {days}일
            </button>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center justify-between gap-1.5 text-[9.5px] flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {coreWaveMoons.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1">
              <span
                className="inline-block w-2.5 h-0.5 rounded-full"
                style={{ background: getMoonColor(m.color, m.id) }}
              />
              <span className={ui.textSecondary}>{m.koName}</span>
            </span>
          ))}
        </div>
        <span className={`font-mono text-[9px] ${ui.textMuted}`}>
          {orientMeta.leftDir.split(' ')[0]} ← ♄ → {orientMeta.rightDir.split(' ')[0]}
        </span>
      </div>

      <div
        className={`border overflow-hidden ${stageBorder}`}
        style={{ background: stageBg, borderRadius: '5px' }}
      >
        <svg
          ref={waveSvgRef}
          viewBox={`0 0 ${waveW} ${waveH}`}
          onPointerDown={handleWavePointerDown}
          onPointerMove={handleWavePointerMove}
          onPointerUp={handleWavePointerUp}
          onPointerCancel={handleWavePointerUp}
          onPointerLeave={handleWavePointerLeave}
          onDoubleClick={handleWaveDoubleClick}
          className={`w-full h-auto block touch-none select-none ${
            isDraggingWave ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          role="slider"
          aria-label="토성 위성 시간대별 궤적 (배경을 위아래로 드래그해 시간 이동, 더블클릭 시 해당 시각으로 즉시 이동)"
          aria-valuemin={0}
          aria-valuemax={totalWaveHours}
          aria-valuenow={Number(currentOffsetHours.toFixed(2))}
        >
          <rect
            x={waveCx - waveRingHalfW}
            y={padT}
            width={waveRingHalfW * 2}
            height={plotH}
            fill={isRed ? 'rgba(220,38,38,0.12)' : 'rgba(234,218,180,0.10)'}
          />
          <rect
            x={waveCx - waveGlobeHalfW}
            y={padT}
            width={waveGlobeHalfW * 2}
            height={plotH}
            fill={isRed ? 'rgba(220,38,38,0.26)' : 'rgba(234,218,180,0.22)'}
          />

          {[-20, -10, 10, 20].map((rs) => (
            <line
              key={rs}
              x1={waveX(rs)}
              y1={padT}
              x2={waveX(rs)}
              y2={padT + plotH}
              stroke={isRed ? 'rgba(185,28,28,0.18)' : 'rgba(148,163,184,0.12)'}
              strokeDasharray="2 3"
              strokeWidth={0.7}
            />
          ))}

          {timeTicks.map((tk) => {
            const y = waveY(tk.offsetHrs);
            return (
              <g key={tk.offsetHrs.toFixed(3)}>
                <line
                  x1={padL}
                  y1={y}
                  x2={waveW - padR}
                  y2={y}
                  stroke={
                    tk.isMidnight
                      ? isRed
                        ? 'rgba(248,113,113,0.42)'
                        : 'rgba(148,163,184,0.34)'
                      : isRed
                      ? 'rgba(185,28,28,0.16)'
                      : 'rgba(148,163,184,0.12)'
                  }
                  strokeWidth={tk.isMidnight ? 1 : 0.7}
                />
                <text
                  x={padL - 4}
                  y={y + 3}
                  textAnchor="end"
                  fill={isRed ? '#FCA5A5' : '#94A3B8'}
                  fontSize={8.2}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {tk.label}
                </text>
              </g>
            );
          })}

          <text
            x={padL + 2}
            y={11}
            fill={isRed ? '#EF4444' : '#94A3B8'}
            fontSize={8.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            {orientMeta.leftDir}
          </text>
          <text
            x={waveCx}
            y={11}
            textAnchor="middle"
            fill={isRed ? '#FCA5A5' : '#F3E5BE'}
            fontSize={8.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            ♄ 토성 · 고리
          </text>
          <text
            x={waveW - padR - 2}
            y={11}
            textAnchor="end"
            fill={isRed ? '#EF4444' : '#94A3B8'}
            fontSize={8.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            {orientMeta.rightDir}
          </text>

          {moonPolylines.map(({ meta, pts, color }) => (
            <polyline
              key={meta.id}
              points={pts}
              fill="none"
              stroke={color}
              strokeWidth={meta.id === 'Titan' ? 1.85 : meta.id === 'Rhea' ? 1.45 : 1.15}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={meta.id === 'Titan' ? 0.96 : 0.85}
            />
          ))}

          {hoverMs !== null && !isDraggingWave && (() => {
            const hy = waveY((hoverMs - waveWindowStartMs) / 3600000);
            return (
              <g pointerEvents="none">
                <line
                  x1={padL}
                  y1={hy}
                  x2={waveW - padR}
                  y2={hy}
                  stroke={isRed ? 'rgba(252,165,165,0.45)' : 'rgba(148,163,184,0.48)'}
                  strokeDasharray="2 2"
                  strokeWidth={0.9}
                />
                <rect
                  x={1}
                  y={hy - 6.5}
                  width={padL - 3}
                  height={13}
                  rx={2.5}
                  fill={isRed ? 'rgba(127,29,29,0.85)' : 'rgba(30,41,59,0.92)'}
                />
                <text
                  x={(padL - 2) / 2}
                  y={hy + 2.8}
                  textAnchor="middle"
                  fill={isRed ? '#FECACA' : '#CBD5E1'}
                  fontSize={7.6}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {formatLocalTime(hoverMs)}
                </text>
              </g>
            );
          })()}

          <line
            x1={padL}
            y1={cursorY}
            x2={waveW - padR}
            y2={cursorY}
            stroke={isRed ? '#FF5252' : '#22D3EE'}
            strokeWidth={isDraggingWave ? 2.1 : 1.6}
          />
          {coreWaveMoons.map((meta) => {
            const m = snapshot.moons.find((mm) => mm.id === meta.id)!;
            return (
              <circle
                key={meta.id}
                cx={waveX(m.x)}
                cy={cursorY}
                r={meta.id === 'Titan' ? 3.1 : 2.3}
                fill={getMoonColor(meta.color, meta.id)}
                stroke="#020617"
                strokeWidth={0.8}
              />
            );
          })}
          <rect
            x={1}
            y={cursorY - 7.5}
            width={padL - 3}
            height={15}
            rx={3}
            fill={
              isDraggingWave
                ? isRed
                  ? '#DC2626'
                  : '#06B6D4'
                : isRed
                ? '#B91C1C'
                : '#0891B2'
            }
          />
          <text
            x={(padL - 2) / 2}
            y={cursorY + 3}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize={8}
            fontWeight={700}
            fontFamily="IBM Plex Mono, monospace"
          >
            {localTimeValue}
          </text>
        </svg>
      </div>
    </div>
  );

  const eventsSection = (
    <div className={expanded ? 'space-y-1.5' : `border p-2 space-y-1.5 ${surfaceCls}`} style={expanded ? undefined : { borderRadius: '6px' }}>
      <div className="flex items-center justify-between gap-1">
        <span className={`text-[10.5px] font-semibold flex items-center gap-1 ${ui.textPrimary}`}>
          <Sparkles className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
          <span>주요 위성 이벤트 ({spanDays}일간)</span>
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {expanded &&
            ([1, 3, 7] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setSpanDays(days)}
                className={`px-1.5 py-0.5 border text-[9px] font-mono cursor-pointer transition-colors ${
                  spanDays === days ? ui.buttonActive : ui.buttonIdle
                }`}
                style={{ borderRadius: '4px' }}
              >
                {days}일
              </button>
            ))}
          <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
            {saturnEvents.length}건
          </span>
        </div>
      </div>

      {saturnEvents.length === 0 ? (
        <div className={`text-[10px] py-3 text-center ${ui.textMuted}`}>
          선택한 {spanDays}일 기간 내 주요 통과·타이탄 최대 이각 이벤트가 없습니다. (7일 보기로 확장해 보세요)
        </div>
      ) : (
        <div
          className={`${
            expanded ? 'max-h-[365px]' : 'max-h-[126px]'
          } overflow-y-auto astro-scroll divide-y divide-slate-800/60`}
        >
          {saturnEvents.map((ev) => {
            const isNear = Math.abs(ev.timestampMs - simTimeMs) < 15 * 60000;
            const vis = checkPlanetEventObservability(
              'Saturn',
              ev.timestampMs,
              observerLatDeg,
              observerLonDeg
            );
            const dUtc = new Date(ev.timestampMs);
            const utcDateTag = `${dUtc.getUTCMonth() + 1}/${dUtc.getUTCDate()}`;
            const localDateTag = `${dUtc.getMonth() + 1}/${dUtc.getDate()}`;
            const utcTimeStr = formatUtTime(ev.timestampMs);
            const localTimeStr = formatLocalTime(ev.timestampMs);
            const localLabel =
              localDateTag !== utcDateTag ? `${localDateTag} ${localTimeStr}` : localTimeStr;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => {
                  if (ev.moonId === 'Iapetus' && !showIapetus) {
                    setShowIapetus(true);
                  }
                  applySimTime(ev.timestampMs, true);
                  triggerHighlight({
                    moonId: ev.moonId,
                    preferShadow:
                      ev.shortTag.includes('영') || ev.labelKo.includes('그림자'),
                    label: ev.labelKo,
                    color: isRed ? '#FCA5A5' : ev.color,
                  });
                }}
                title={`${formatUtDateTimeShort(ev.timestampMs)} (로컬 ${localDateTag} ${localTimeStr}) · ${
                  vis.observable
                    ? `관측 가능 (고도 ${vis.planetAltDeg.toFixed(0)}°)`
                    : `${vis.reasonKo} (토성 ${vis.planetAltDeg.toFixed(0)}°, 태양 ${vis.sunAltDeg.toFixed(0)}°)`
                } · 클릭하여 이동 및 대상 2초 강조`}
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
                  <span
                    className="truncate text-[10.5px] font-medium"
                    style={{ color: isRed ? '#FECACA' : ev.color }}
                  >
                    {ev.labelKo}
                  </span>
                </div>
                <span className={`font-mono text-[9px] shrink-0 ${ui.textMuted}`}>
                  {vis.observable ? ev.shortTag : vis.reasonKo}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const guideSection = (
    <div className={`border p-2 space-y-1 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
      <div className={`text-[10.5px] font-semibold mb-1 ${ui.textPrimary}`}>
        장비별 토성 관측 가이드
      </div>
      {EQUIP_GUIDES.map((g) => {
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
  );

  if (expanded) {
    return (
      <div className="space-y-2.5 text-[11px]">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] gap-3 items-start">
          {/* Left: Controls + Edge-on + Orientation + Saturn Viewport + Metrics + Guide */}
          <div className="space-y-2.5 min-w-0">
            {headerControlsSection}
            {edgeOnBanner}
            {orientationSection}
            {viewportSection}
            {guideSection}
          </div>

          {/* Right: Tabbed Wave Trajectory & Major Events Panel */}
          <div className={`border p-2 space-y-2 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
            <div
              className="grid grid-cols-2 gap-1 p-0.5 rounded-md border bg-[var(--ui-bg-main)] border-[var(--ui-border)]"
              role="tablist"
              aria-label="토성 위성 궤적 및 주요 이벤트 탭"
            >
              <button
                type="button"
                role="tab"
                aria-selected={expandedRightTab === 'wave'}
                onClick={() => setExpandedRightTab('wave')}
                className={`py-1 px-2 rounded text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  expandedRightTab === 'wave' ? ui.buttonActive : ui.textSecondary
                }`}
              >
                시간대별 위성 궤적
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={expandedRightTab === 'events'}
                onClick={() => setExpandedRightTab('events')}
                className={`py-1 px-2 rounded text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  expandedRightTab === 'events' ? ui.buttonActive : ui.textSecondary
                }`}
              >
                주요 이벤트 ({saturnEvents.length})
              </button>
            </div>
            {expandedRightTab === 'wave' ? waveSection : eventsSection}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 text-[11px]">
      {headerControlsSection}
      {edgeOnBanner}
      {orientationSection}
      {viewportSection}
      {waveSection}
      {eventsSection}
      {guideSection}
    </div>
  );
}
