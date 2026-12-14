import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Eye,
  Maximize2,
  Minimize2,
  Sparkles,
} from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import {
  computeJupiterDailyEvents,
  computeJupiterSystem,
  computeJupiterWaveData,
  formatUtDateTimeShort,
  formatUtTime,
  GALILEAN_MOONS_META,
  GalileanMoonId,
  JUPITER_FLATTENING,
  JUPITER_ROTATION_PERIOD_LABEL,
} from '../utils/jupiterSatellites';
import {
  equatorialToHorizontal,
  getAltitudeProfile24h,
  getLSTDeg,
  getSunEquatorialDeg,
} from '../utils/astronomy';
import { checkPlanetEventObservability } from '../utils/planetEventVisibility';
import { JUPITER_TEXTURE_GRS_LON_E_DEG, usePlanetPhotoDisc } from '../utils/planetTextureRenderer';
import { getSolarSystemBodies } from '../utils/solarSystem';
import { getUiTheme } from '../utils/themeClasses';
import { SimulatorTargetHighlight, useEventTargetHighlight } from './SimulatorTargetHighlight';
import { SimulatorTimeStepper } from './SimulatorTimeStepper';

export type OpticalOrientation = 'upright' | 'inverted' | 'mirrored';

interface JupiterSimulatorPanelProps {
  /** Global NoxChart observation timestamp (ms UTC) used to initialize & sync */
  chartTimestampMs: number;
  observerLatDeg?: number;
  observerLonDeg?: number;
  theme: ThemeMode;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  /** Optional callback to push the simulator's scrubbed timestamp back to the main NoxChart canvas */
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
    summary: '4대 갈릴레이 위성 배열 확인 · 1~2시간 간격 이동 추적',
    detail:
      '삼각대에 고정하면 4~5등급대의 이오·유로파·가니메데·칼리스토가 목성 적도 일직선상에 늘어선 모습을 또렷이 볼 수 있습니다. 하룻밤 사이에도 이오의 위치 변화가 뚜렷합니다.',
  },
  {
    id: 'small',
    title: '소형 망원경 (구경 70~100mm)',
    summary: 'NEB/SEB 두 주적도띠 분리 · 위성 엄폐 및 그림자 통과 입문',
    detail:
      '100~150배 배율에서 북적도띠(NEB)와 남적도띠(SEB)가 선명히 갈라지며, 위성이 목성 원반 앞을 지날 때 드리우는 검은 그림자(영통과)는 위성 본체보다 훨씬 뚜렷해 소구경으로도 추적하기 좋습니다.',
  },
  {
    id: 'large',
    title: '중·대구경 반사 · 돕소니언 (8~12인치 이상)',
    summary: '대적점(GRS) 소용돌이 · 위성 본체 면통과 · 이중 영통과 분해',
    detail:
      '200배 이상 고배율과 좋은 시상에서는 대적점의 붉은 핵과 주변 흰 공동(Hollow), 페스툰(Festoon), 가니메데·칼리스토 원반 크기 차이 및 위성 본체와 그림자가 나란히 이동하는 장면을 고대비로 관측할 수 있습니다.',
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

export function JupiterSimulatorPanel({
  chartTimestampMs,
  observerLatDeg = 37.5665,
  observerLonDeg = 126.978,
  theme,
  expanded = false,
  onToggleExpanded,
  onApplyToChartTime,
}: JupiterSimulatorPanelProps) {
  const ui = getUiTheme(theme);
  const svgUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const discClipId = `${svgUid}-jup-disc-clip`;
  const limbShadeId = `${svgUid}-jup-limb-shade`;
  const haloGradId = `${svgUid}-jup-halo`;
  const belowHatchId = `${svgUid}-jup-below-hatch`;
  const altBgClipId = `${svgUid}-jup-alt-bg-clip`;

  // Bind initial simulator timestamp to NoxChart global observer timestamp
  const [simTimeMs, setSimTimeMs] = useState<number>(chartTimestampMs);
  const [syncWithChart, setSyncWithChart] = useState<boolean>(true);
  const [orientation, setOrientation] = useState<OpticalOrientation>('upright');
  const [waveHours, setWaveHours] = useState<24 | 48>(24);
  const [openGuideId, setOpenGuideId] = useState<string | null>('small');
  const [isDraggingWave, setIsDraggingWave] = useState(false);
  const [isDraggingAlt, setIsDraggingAlt] = useState(false);
  const [hoverMs, setHoverMs] = useState<number | null>(null);
  const [eventAnchorMs, setEventAnchorMs] = useState<number>(chartTimestampMs);
  const [expandedRightTab, setExpandedRightTab] = useState<'wave' | 'events'>('wave');
  const { highlight: targetHighlight, triggerHighlight } = useEventTargetHighlight<{
    kind: 'moon' | 'shadow' | 'grs';
    moonId?: GalileanMoonId;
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
  const altDragRef = useRef<{
    pointerId: number;
    startX: number;
    startMs: number;
    width: number;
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

  // Keep synced when user changes global NoxChart time while sync checkbox is ON
  useEffect(() => {
    if (!syncWithChart || isDraggingWave || isDraggingAlt) return;
    if (Math.abs(chartTimestampMs - lastChartSyncRef.current) >= 1000) {
      lastChartSyncRef.current = chartTimestampMs;
      setSimTimeMs(chartTimestampMs);
    }
  }, [chartTimestampMs, syncWithChart, isDraggingWave, isDraggingAlt]);

  // Update event list anchor lazily when not dragging (prevents event scan stutter during 60fps scroll)
  useEffect(() => {
    if (isDraggingWave || isDraggingAlt) return;
    if (Math.abs(simTimeMs - eventAnchorMs) >= 15 * 60000) {
      setEventAnchorMs(simTimeMs);
    }
  }, [simTimeMs, isDraggingWave, isDraggingAlt, eventAnchorMs]);

  const orientMeta = useMemo(
    () => ORIENTATION_OPTIONS.find((o) => o.id === orientation) ?? ORIENTATION_OPTIONS[0],
    [orientation]
  );

  // Wave window is ALWAYS centered on simTimeMs so the center line stays fixed and curves scroll underneath!
  const waveWindowStartMs = useMemo(
    () => simTimeMs - (waveHours / 2) * 3600000,
    [simTimeMs, waveHours]
  );

  // Real-time snapshot at simTimeMs (fast < 0.05ms, safe for 60fps pointer drag)
  const snapshot = useMemo(() => computeJupiterSystem(simTimeMs), [simTimeMs]);

  // Precomputed 24h / 48h wave samples centered on simTimeMs
  const waveSamples = useMemo(
    () => computeJupiterWaveData(waveWindowStartMs, waveHours, 15),
    [waveWindowStartMs, waveHours]
  );

  // Automatic chronological events for the centered 24h / 48h window
  const dailyEvents = useMemo(
    () => computeJupiterDailyEvents(eventAnchorMs - (waveHours / 2) * 3600000, waveHours),
    [eventAnchorMs, waveHours]
  );

  // Jupiter J2000 equatorial coordinates (quantized to 1-hour bucket for fast 60fps scrubbing)
  const jupPosHourBucket = Math.floor(simTimeMs / 3600000);
  const jupiterCoords = useMemo(() => {
    const tMs = jupPosHourBucket * 3600000 + 1800000;
    const jup = getSolarSystemBodies(tMs).find((b) => b.id === 'Jupiter');
    return jup ? { raDeg: jup.ra, decDeg: jup.dec } : null;
  }, [jupPosHourBucket]);

  // 24-hour altitude profile centered on simTimeMs (-12h .. +12h)
  const jupiterAltProfile = useMemo(() => {
    if (!jupiterCoords) return null;
    return getAltitudeProfile24h(
      jupiterCoords.raDeg,
      jupiterCoords.decDeg,
      observerLatDeg,
      observerLonDeg,
      simTimeMs
    );
  }, [jupiterCoords, observerLatDeg, observerLonDeg, simTimeMs]);

  // Current Jupiter & Sun altitude at simTimeMs
  const currentObsState = useMemo(() => {
    if (!jupiterCoords) {
      return { jupAltDeg: 0, sunAltDeg: -18, status: 'observable' as const };
    }
    const lst = getLSTDeg(simTimeMs, observerLonDeg);
    const jupAltDeg = equatorialToHorizontal(
      jupiterCoords.raDeg,
      jupiterCoords.decDeg,
      lst,
      observerLatDeg
    ).altDeg;
    const sunEq = getSunEquatorialDeg(simTimeMs);
    const sunAltDeg = equatorialToHorizontal(
      sunEq.raDeg,
      sunEq.decDeg,
      lst,
      observerLatDeg
    ).altDeg;
    const status: 'observable' | 'daylight' | 'below_horizon' =
      jupAltDeg <= 0 ? 'below_horizon' : sunAltDeg >= -6 ? 'daylight' : 'observable';
    return { jupAltDeg, sunAltDeg, status };
  }, [jupiterCoords, simTimeMs, observerLatDeg, observerLonDeg]);

  // Altitude & daylight shading bands + horizon rise/set crossings across [0, waveHours]
  const waveVisibility = useMemo(() => {
    type VisKind = 'observable' | 'daylight' | 'below_horizon';
    const bands: { startOffsetHrs: number; endOffsetHrs: number; kind: VisKind }[] = [];
    const crossings: { offsetHrs: number; kind: 'rise' | 'set'; label: string }[] = [];
    if (!jupiterCoords) return { bands, crossings };

    const stepMin = 10;
    const totalSteps = Math.round((waveHours * 60) / stepMin);
    const classify = (tMs: number): { kind: VisKind; jupAltDeg: number } => {
      const lst = getLSTDeg(tMs, observerLonDeg);
      const jupAltDeg = equatorialToHorizontal(
        jupiterCoords.raDeg,
        jupiterCoords.decDeg,
        lst,
        observerLatDeg
      ).altDeg;
      if (jupAltDeg <= 0) return { kind: 'below_horizon', jupAltDeg };
      const sunEq = getSunEquatorialDeg(tMs);
      const sunAltDeg = equatorialToHorizontal(
        sunEq.raDeg,
        sunEq.decDeg,
        lst,
        observerLatDeg
      ).altDeg;
      return { kind: sunAltDeg >= -6 ? 'daylight' : 'observable', jupAltDeg };
    };

    let prevT = waveWindowStartMs;
    let prev = classify(prevT);
    let bandStartHrs = 0;
    let currentKind: VisKind = prev.kind;

    for (let i = 1; i <= totalSteps; i++) {
      const offsetHrs = (i * stepMin) / 60;
      const tMs = waveWindowStartMs + offsetHrs * 3600000;
      const cur = classify(tMs);

      // Detect exact 0° horizon crossing via linear interpolation
      if ((prev.jupAltDeg <= 0 && cur.jupAltDeg > 0) || (prev.jupAltDeg > 0 && cur.jupAltDeg <= 0)) {
        const denom = cur.jupAltDeg - prev.jupAltDeg;
        const frac = Math.abs(denom) > 1e-6 ? Math.max(0, Math.min(1, -prev.jupAltDeg / denom)) : 0.5;
        const crossHrs = ((i - 1 + frac) * stepMin) / 60;
        const crossMs = waveWindowStartMs + crossHrs * 3600000;
        crossings.push({
          offsetHrs: crossHrs,
          kind: cur.jupAltDeg > 0 ? 'rise' : 'set',
          label: formatLocalTime(crossMs),
        });
      }

      if (cur.kind !== currentKind) {
        const boundaryHrs = ((i - 0.5) * stepMin) / 60;
        bands.push({ startOffsetHrs: bandStartHrs, endOffsetHrs: boundaryHrs, kind: currentKind });
        bandStartHrs = boundaryHrs;
        currentKind = cur.kind;
      }

      prevT = tMs;
      prev = cur;
    }

    bands.push({ startOffsetHrs: bandStartHrs, endOffsetHrs: waveHours, kind: currentKind });
    return { bands, crossings };
  }, [jupiterCoords, waveWindowStartMs, waveHours, observerLatDeg, observerLonDeg]);

  // Palette adapted to NoxChart themes (dark / red / white)
  const isRed = theme === 'red';
  const isWhite = theme === 'white';
  const jupiterPhotoUrl = usePlanetPhotoDisc({
    planet: 'jupiter',
    centerLonEDeg: JUPITER_TEXTURE_GRS_LON_E_DEG - snapshot.grs.offsetFromCmDeg,
    subEarthLatDeg: snapshot.subEarthLatDeg,
    xSign: orientMeta.xSign,
    ySign: orientMeta.ySign,
    size: expanded ? 240 : 200,
    theme,
    limbExp: 0.4,
    limbMin: 0.56,
    contrast: 1.1,
    brightness: 1.03,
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

  const getMoonColor = (rawColor: string, id: GalileanMoonId): string => {
    if (!isRed) return rawColor;
    switch (id) {
      case 'Io':
        return '#FCA5A5';
      case 'Europa':
        return '#F87171';
      case 'Ganymede':
        return '#EF4444';
      case 'Callisto':
        return '#DC2626';
    }
  };

  // Local & UT formatted readouts
  const localTzLabel = getLocalTzLabel();
  const localDateValue = formatLocalDateStr(simTimeMs);
  const localTimeValue = formatLocalTime(simTimeMs);
  const utTimeValue = formatUtTime(simTimeMs);

  const handleJumpNow = () => {
    applySimTime(Date.now(), true);
  };

  const handleToggleSyncWithChart = (checked: boolean) => {
    setSyncWithChart(checked);
    if (checked) {
      lastChartSyncRef.current = chartTimestampMs;
      setSimTimeMs(chartTimestampMs);
    }
  };

  // ---------------------------------------------------------------------------
  // 2D Real-time Jupiter + 4 Moons Viewport Geometry
  // ---------------------------------------------------------------------------
  const viewW = expanded ? 560 : 340;
  const viewH = expanded ? 196 : 156;
  const viewCx = viewW / 2;
  const viewCy = viewH / 2 + 2;
  // Max orbit ~26.5 R_J (Callisto). Use generous scale so Jupiter disc is detailed and Callisto fits cleanly.
  const maxSpanRj = 28.5;
  const pxPerRj = (viewW * 0.455) / maxSpanRj;
  const jupRx = Math.max(expanded ? 28 : 22, pxPerRj * 1.0);
  // Display scale for moons outside Jupiter so visual separation from enlarged planet disc stays accurate:
  // Inside |x| <= 1 R_J we map linearly to jupRx (exact transit/shadow alignment!).
  // Outside |x| > 1 R_J we smoothly map 1..28.5 R_J to jupRx..halfW so Jupiter is crisp while all 4 moons stay in frame!
  const halfInnerW = viewW * 0.455;
  const mapRjX = (xRj: number): number => {
    const sx = xRj * orientMeta.xSign;
    const absX = Math.abs(sx);
    if (absX <= 1.0) {
      return viewCx + sx * jupRx;
    }
    const t = (absX - 1.0) / (maxSpanRj - 1.0);
    return viewCx + Math.sign(sx) * (jupRx + t * (halfInnerW - jupRx));
  };
  const jupRy = jupRx * (1 - JUPITER_FLATTENING);
  const mapRjY = (yRj: number): number => {
    // SVG +Y is down, celestial +y is North (up)
    const sy = yRj * orientMeta.ySign;
    return viewCy - sy * jupRx;
  };

  // Non-overlapping horizontal label positions for the 4 moons
  const placedMoons = useMemo(() => {
    const raw = snapshot.moons.map((m) => ({
      moon: m,
      px: mapRjX(m.x),
      py: mapRjY(m.y),
      shadowPx: m.shadowX !== null ? mapRjX(m.shadowX) : null,
      shadowPy: m.shadowY !== null ? mapRjY(m.shadowY) : null,
      labelYOffset: -18,
    }));
    // Stagger labels vertically if two moons are horizontally close (< 44px)
    const sorted = [...raw].sort((a, b) => a.px - b.px);
    const lanes = [-20, 22, -34, 36];
    for (let i = 0; i < sorted.length; i++) {
      let chosenLane = 0;
      for (let lane = 0; lane < lanes.length; lane++) {
        let conflict = false;
        for (let j = 0; j < i; j++) {
          if (Math.abs(sorted[i].px - sorted[j].px) < 46 && sorted[j].labelYOffset === lanes[lane]) {
            conflict = true;
            break;
          }
        }
        if (!conflict) {
          chosenLane = lane;
          break;
        }
      }
      sorted[i].labelYOffset = lanes[chosenLane];
    }
    return raw;
  }, [snapshot, orientMeta.xSign, orientMeta.ySign, viewW, expanded]);

  // Separate moons by Z-order: behind (z > 0) vs front (z <= 0)
  const backMoons = placedMoons.filter((p) => p.moon.z > 0 && !p.moon.isOcculted);
  const frontMoons = placedMoons.filter((p) => p.moon.z <= 0);
  const activeShadows = placedMoons.filter(
    (p) => p.moon.isShadowTransiting && p.shadowPx !== null && p.shadowPy !== null
  );

  // GRS projected coordinates on disc
  const grsDraw = useMemo(() => {
    const g = snapshot.grs;
    if (!g.isVisibleOnFace || g.discX === null) return null;
    const gx = viewCx + g.discX * orientMeta.xSign * jupRx;
    const gy = viewCy - g.discY * orientMeta.ySign * jupRy;
    const rx = Math.max(1.8, jupRx * 0.22 * g.foreshortening);
    const ry = jupRy * 0.115;
    return { gx, gy, rx, ry };
  }, [snapshot.grs, orientMeta.xSign, orientMeta.ySign, viewCx, viewCy, jupRx, jupRy]);

  // ---------------------------------------------------------------------------
  // Sky & Telescope Wavy Curve Graph Geometry & 60fps Pointer Dragging
  // ---------------------------------------------------------------------------
  const waveSvgRef = useRef<SVGSVGElement | null>(null);
  const waveW = expanded ? 380 : 340;
  const waveH = expanded ? 320 : 210;
  const padL = 38;
  const padR = 14;
  const padT = 18;
  const padB = 18;
  const plotW = waveW - padL - padR;
  const plotH = waveH - padT - padB;
  const waveMaxRj = 28.0;
  const waveCx = padL + plotW / 2;

  const waveX = (xRj: number) =>
    waveCx + ((xRj * orientMeta.xSign) / waveMaxRj) * (plotW * 0.48);
  const waveBandHalfW = Math.max(4, (1.0 / waveMaxRj) * (plotW * 0.48));
  const waveY = (offsetHrs: number) => padT + (offsetHrs / waveHours) * plotH;

  const currentOffsetHours = waveHours / 2;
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
    return Math.round(waveWindowStartMs + frac * waveHours * 3600000);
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
      const deltaMs = -(dySvg / plotH) * waveHours * 3600000;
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

  // Build SVG polyline point strings per moon
  const moonPolylines = useMemo(() => {
    return GALILEAN_MOONS_META.map((meta) => {
      const pts = waveSamples
        .map((s) => `${waveX(s.moons[meta.id].x).toFixed(1)},${waveY(s.offsetHours).toFixed(1)}`)
        .join(' ');
      return {
        meta,
        pts,
        color: getMoonColor(meta.color, meta.id),
      };
    });
  }, [waveSamples, orientMeta.xSign, waveHours, waveW, waveH, isRed]);

  // Clean clock-aligned local-hour ticks inside [waveWindowStartMs, waveWindowEndMs]
  const timeTicks = useMemo(() => {
    const ticks: { offsetHrs: number; label: string; isMidnight: boolean }[] = [];
    const stepHrs = waveHours === 24 ? 3 : 6;
    const windowEndMs = waveWindowStartMs + waveHours * 3600000;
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
      if (offsetHrs < -0.001 || offsetHrs > waveHours + 0.001) continue;
      const d = new Date(t);
      const hr = d.getHours();
      const isMidnight = hr === 0;
      const label = isMidnight
        ? `${d.getMonth() + 1}/${d.getDate()}`
        : `${String(hr).padStart(2, '0')}:00`;
      ticks.push({ offsetHrs, label, isMidnight });
    }
    return ticks;
  }, [waveWindowStartMs, waveHours]);

  // Jupiter cloud band pattern (normalized Y in [-1..1] relative to North-up)
  const jupiterBands = [
    { y0: -1.0, h: 0.25, col: isRed ? '#5A1010' : '#85715B' }, // NPR
    { y0: -0.66, h: 0.1, col: isRed ? '#7F1D1D' : '#B58D64' }, // NTB
    { y0: -0.42, h: 0.22, col: isRed ? '#991B1B' : '#A95D38' }, // NEB
    { y0: -0.2, h: 0.24, col: isRed ? '#DC2626' : '#F4EAD2' }, // EZ (bright cream)
    { y0: 0.04, h: 0.28, col: isRed ? '#7F1D1D' : '#9F5030' }, // SEB
    { y0: 0.4, h: 0.11, col: isRed ? '#991B1B' : '#BA936A' }, // STB
    { y0: 0.68, h: 0.34, col: isRed ? '#5A1010' : '#7C6650' }, // SPR
  ];

  // Active phenomenon banner chips (only real live events)
  const activePhenomenaSummary = useMemo(() => {
    const items: { key: string; text: string; color: string }[] = [];
    for (const m of snapshot.moons) {
      if (m.isTransiting) {
        items.push({
          key: `${m.id}_tr`,
          text: `${m.koName} 면통과 중`,
          color: getMoonColor(m.color, m.id),
        });
      }
      if (m.isShadowTransiting) {
        items.push({
          key: `${m.id}_sh`,
          text: `${m.koName} 그림자 통과(영)`,
          color: isRed ? '#FCA5A5' : '#F8FAFC',
        });
      }
      if (m.isOcculted) {
        items.push({
          key: `${m.id}_occ`,
          text: `${m.koName} 엄폐 (목성 뒤)`,
          color: '#94A3B8',
        });
      }
      if (m.isEclipsed) {
        items.push({
          key: `${m.id}_ecl`,
          text: `${m.koName} 식 (그림자 진입)`,
          color: '#F87171',
        });
      }
    }
    return items;
  }, [snapshot.moons, isRed]);

  // Resolve 2-second clicked event target coordinates inside the Jupiter SVG viewport
  const resolvedHighlight = useMemo(() => {
    if (!targetHighlight) return null;
    if (targetHighlight.kind === 'grs') {
      if (grsDraw) {
        return {
          x: grsDraw.gx,
          y: grsDraw.gy,
          baseRadius: Math.max(9, grsDraw.rx + 4),
          isGhost: false,
        };
      }
      return { x: viewCx, y: viewCy, baseRadius: 11, isGhost: true };
    }
    const pm = placedMoons.find((p) => p.moon.id === targetHighlight.moonId);
    if (!pm) return null;
    if (targetHighlight.kind === 'shadow' && pm.shadowPx !== null && pm.shadowPy !== null) {
      return { x: pm.shadowPx, y: pm.shadowPy, baseRadius: 7, isGhost: false };
    }
    return { x: pm.px, y: pm.py, baseRadius: 8, isGhost: pm.moon.isOcculted };
  }, [targetHighlight, grsDraw, placedMoons, viewCx, viewCy]);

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
            onClick={handleJumpNow}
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
      {/* ② Real-time 2D Jupiter + 4 Moons + GRS + Shadow Transit Viewport */}
      <div
        className={`border overflow-hidden ${stageBorder}`}
        style={{ background: stageBg, borderRadius: '6px' }}
      >
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="실시간 목성 및 4대 갈릴레이 위성 배치도"
        >
          <defs>
            <clipPath id={discClipId}>
              <ellipse cx={viewCx} cy={viewCy} rx={jupRx} ry={jupRy} />
            </clipPath>
            <radialGradient id={limbShadeId} cx="42%" cy="40%" r="62%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.08)" />
              <stop offset="68%" stopColor="rgba(0,0,0,0)" />
              <stop offset="100%" stopColor="rgba(4,6,12,0.68)" />
            </radialGradient>
            <radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
              <stop
                offset="45%"
                stopColor={isRed ? 'rgba(220,38,38,0.16)' : 'rgba(253,230,138,0.14)'}
              />
              <stop offset="100%" stopColor="rgba(0,0,0,0)" />
            </radialGradient>
          </defs>

          {/* Subtle equatorial orbital reference axis */}
          <line
            x1={12}
            y1={viewCy}
            x2={viewW - 12}
            y2={viewCy}
            stroke={isRed ? 'rgba(239,68,68,0.16)' : 'rgba(148,163,184,0.16)'}
            strokeDasharray="3 3"
            strokeWidth={0.8}
          />

          {/* Compass orientation markers matching telescope eyepiece flip */}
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

          {/* Soft glow behind Jupiter */}
          <circle cx={viewCx} cy={viewCy} r={jupRx * 1.55} fill={`url(#${haloGradId})`} />

          {/* Z-Layer 1: Moons behind Jupiter (z > 0, not occulted) */}
          {backMoons.map(({ moon, px, py, labelYOffset }) => {
            const col = getMoonColor(moon.color, moon.id);
            const r = moon.id === 'Ganymede' ? 3.8 : moon.id === 'Callisto' ? 3.4 : 3.0;
            return (
              <g key={moon.id}>
                {moon.isEclipsed ? (
                  <circle
                    cx={px}
                    cy={py}
                    r={r + 1.2}
                    fill="rgba(127,29,29,0.45)"
                    stroke="#F87171"
                    strokeDasharray="2 1.5"
                    strokeWidth={0.9}
                  />
                ) : (
                  <circle cx={px} cy={py} r={r} fill={col} opacity={0.92} />
                )}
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
                  fill={moon.isEclipsed ? '#F87171' : col}
                  fontSize={expanded ? 10 : 8.8}
                  fontWeight={600}
                  fontFamily="IBM Plex Mono, Pretendard, sans-serif"
                >
                  {moon.roman}: {moon.name}
                </text>
              </g>
            );
          })}

          {/* Z-Layer 2: Oblate Jupiter Globe (Real NASA Photo) + Shadow Transit Dots */}
          <g clipPath={`url(#${discClipId})`}>
            {jupiterPhotoUrl ? (
              <image
                href={jupiterPhotoUrl}
                x={viewCx - jupRx}
                y={viewCy - jupRy}
                width={jupRx * 2}
                height={jupRy * 2}
                preserveAspectRatio="none"
              />
            ) : (
              <>
                <rect
                  x={viewCx - jupRx}
                  y={viewCy - jupRy}
                  width={jupRx * 2}
                  height={jupRy * 2}
                  fill={isRed ? '#B91C1C' : '#EDE0C4'}
                />
                {jupiterBands.map((b, i) => {
                  const topNorm = orientMeta.ySign === 1 ? b.y0 : -(b.y0 + b.h);
                  return (
                    <rect
                      key={i}
                      x={viewCx - jupRx - 1}
                      y={viewCy + topNorm * jupRy}
                      width={jupRx * 2 + 2}
                      height={b.h * jupRy + 0.5}
                      fill={b.col}
                    />
                  );
                })}

                {/* Fallback Great Red Spot (GRS) with hollow collar */}
                {grsDraw && (
                  <g>
                    <ellipse
                      cx={grsDraw.gx}
                      cy={grsDraw.gy}
                      rx={grsDraw.rx * 1.24}
                      ry={grsDraw.ry * 1.28}
                      fill={isRed ? '#FCA5A5' : '#F3E5CA'}
                      opacity={0.72}
                    />
                    <ellipse
                      cx={grsDraw.gx}
                      cy={grsDraw.gy}
                      rx={grsDraw.rx}
                      ry={grsDraw.ry}
                      fill={isRed ? '#7F1D1D' : '#C84B22'}
                    />
                  </g>
                )}

                {/* Limb darkening */}
                <ellipse
                  cx={viewCx}
                  cy={viewCy}
                  rx={jupRx}
                  ry={jupRy}
                  fill={`url(#${limbShadeId})`}
                />
              </>
            )}

            {/* Shadow Transit Dots cast onto Jupiter's cloud deck */}
            {activeShadows.map(({ moon, shadowPx, shadowPy }) => (
              <g key={`${moon.id}_sh`}>
                <circle
                  cx={shadowPx!}
                  cy={shadowPy!}
                  r={Math.max(2.6, jupRx * 0.11)}
                  fill="rgba(0,0,0,0.45)"
                />
                <circle
                  cx={shadowPx!}
                  cy={shadowPy!}
                  r={Math.max(1.9, jupRx * 0.08)}
                  fill="#020409"
                />
              </g>
            ))}
          </g>

          {/* Subtle globe rim */}
          <ellipse
            cx={viewCx}
            cy={viewCy}
            rx={jupRx}
            ry={jupRy}
            fill="none"
            stroke={isRed ? 'rgba(248,113,113,0.4)' : 'rgba(253,230,138,0.32)'}
            strokeWidth={0.9}
          />

          {/* Z-Layer 3: Moons in front of Jupiter (z <= 0, including Transits) */}
          {frontMoons.map(({ moon, px, py, labelYOffset }) => {
            const col = getMoonColor(moon.color, moon.id);
            const r = moon.id === 'Ganymede' ? 3.8 : moon.id === 'Callisto' ? 3.4 : 3.0;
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
                  fontSize={expanded ? 10 : 8.8}
                  fontWeight={600}
                  fontFamily="IBM Plex Mono, Pretendard, sans-serif"
                >
                  {moon.roman}: {moon.name}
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

        {/* Bottom Viewport Strip: GRS Status */}
        <div
          className={`px-2 py-1 border-t flex flex-nowrap items-center justify-between gap-1.5 text-[10px] whitespace-nowrap overflow-hidden ${
            isRed
              ? 'border-red-900/50 bg-[#120202] text-red-200'
              : 'border-slate-800/90 bg-[#0A101D] text-slate-300'
          }`}
        >
          <div
            className="flex items-center gap-1 min-w-0 overflow-hidden"
            title={`대적점(GRS): ${
              snapshot.grs.isTransitingCm
                ? '정면 통과 중'
                : snapshot.grs.isVisibleOnFace
                ? `정면 관측 가능 (${snapshot.grs.offsetFromCmDeg >= 0 ? '+' : ''}${snapshot.grs.offsetFromCmDeg.toFixed(0)}°)`
                : '뒷면 위치'
            }`}
          >
            <span
              className="inline-block w-2 h-2 rounded-full shrink-0"
              style={{
                background: snapshot.grs.isVisibleOnFace
                  ? isRed
                    ? '#EF4444'
                    : '#E05A2B'
                  : '#475569',
              }}
            />
            <span className="font-medium truncate">
              {snapshot.grs.isTransitingCm
                ? 'GRS 통과 중'
                : snapshot.grs.isVisibleOnFace
                ? `GRS 관측 (${snapshot.grs.offsetFromCmDeg >= 0 ? '+' : ''}${snapshot.grs.offsetFromCmDeg.toFixed(0)}°)`
                : 'GRS 뒷면'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              applySimTime(snapshot.grs.nextTransitMs, true);
              triggerHighlight({
                kind: 'grs',
                label: '대적점(GRS) 정면 통과',
                color: isRed ? '#FCA5A5' : '#FB923C',
              });
            }}
            title={`클릭하여 다음 대적점(GRS) 정면 통과 시각(${formatUtTime(snapshot.grs.nextTransitMs)} UTC / ${formatLocalTime(snapshot.grs.nextTransitMs)})으로 이동`}
            className="font-mono text-[9.5px] tabular-nums text-slate-300 hover:text-cyan-300 hover:underline cursor-pointer text-right shrink-0 whitespace-nowrap"
          >
            다음 {formatUtTime(snapshot.grs.nextTransitMs)} UTC(
            {formatLocalTime(snapshot.grs.nextTransitMs)}) · CM II{' '}
            {snapshot.grs.cmSys2Deg.toFixed(0)}°
          </button>
        </div>

        {/* Fixed 1-line Active Phenomena Strip */}
        <div
          className={`px-2 py-1 border-t flex flex-nowrap items-center gap-2 text-[10px] whitespace-nowrap overflow-hidden ${
            isRed
              ? 'border-red-900/40 bg-[#180404]'
              : 'border-slate-800/80 bg-[#0F172A]'
          }`}
        >
          {activePhenomenaSummary.length > 0 ? (
            activePhenomenaSummary.map((item) => (
              <span
                key={item.key}
                className="font-medium truncate"
                style={{ color: item.color }}
                title={item.text}
              >
                ● {item.text}
              </span>
            ))
          ) : (
            <span className={`text-[9.5px] truncate ${ui.textMuted}`}>
              현재 진행 중인 위성 경과·영현상·식 없음
            </span>
          )}
        </div>
      </div>

      {/* Live Satellite Coordinates Readout (clickable to highlight moon for 2s) */}
      <div className={`border px-2 py-1.5 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className="flex flex-nowrap items-center justify-between gap-1.5 text-[9.5px] mb-1 whitespace-nowrap overflow-hidden">
          <span className={`font-semibold truncate ${ui.textSecondary}`}>
            4대 위성 상대 좌표 (단위: R_J · 자전 {JUPITER_ROTATION_PERIOD_LABEL})
          </span>
          <span className={`font-mono tabular-nums shrink-0 ${ui.textMuted}`}>
            Ø {snapshot.eqDiameterArcsec.toFixed(1)}″
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[9.5px] tabular-nums">
          {snapshot.moons.map((m) => {
            const col = getMoonColor(m.color, m.id);
            const stateText = m.isTransiting
              ? '면통과'
              : m.isShadowTransiting
              ? '영통과'
              : m.isEclipsed
              ? '식'
              : m.isOcculted
              ? '엄폐'
              : m.x < 0
              ? '동'
              : '서';
            return (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  triggerHighlight({
                    kind: 'moon',
                    moonId: m.id,
                    label: `${m.roman} ${m.koName} (${stateText})`,
                    color: col,
                  })
                }
                title={`${m.koName} 위치 시뮬레이션에서 강조 보기`}
                className="flex items-center justify-between gap-1 px-1 py-0.5 rounded hover:bg-slate-800/40 cursor-pointer text-left"
              >
                <span className="truncate font-sans font-medium" style={{ color: col }}>
                  {m.roman} {m.koName}
                </span>
                <span className={ui.textMuted}>
                  {m.x >= 0 ? '+' : ''}
                  {m.x.toFixed(1)} · {stateText}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const waveSection = (
    <div className={expanded ? 'space-y-1.5' : `border p-2 space-y-1.5 ${surfaceCls}`} style={expanded ? undefined : { borderRadius: '6px' }}>
      <div className="flex items-center justify-between gap-1.5">
        <span className={`text-[10.5px] font-semibold tracking-[-0.03em] truncate ${ui.textPrimary}`}>
          {expanded ? '배경 드래그 · 더블클릭 이동' : '시간대별 위성 궤적 (배경 드래그 · 더블클릭 이동)'}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {([24, 48] as const).map((hrs) => (
            <button
              key={hrs}
              type="button"
              onClick={() => setWaveHours(hrs)}
              className={`px-1.5 py-0.5 border text-[9.5px] font-mono cursor-pointer transition-colors ${
                waveHours === hrs ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {hrs}h
            </button>
          ))}
        </div>
      </div>

      {/* Color legend + altitude status */}
      <div className="flex items-center justify-between gap-2 text-[9.5px] flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          {GALILEAN_MOONS_META.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1">
              <span
                className="inline-block w-2.5 h-0.5 rounded-full"
                style={{ background: getMoonColor(m.color, m.id) }}
              />
              <span className={ui.textSecondary}>{m.koName}</span>
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2 font-mono text-[9px]">
          <span
            className={
              currentObsState.status === 'observable'
                ? isRed
                  ? 'text-red-300'
                  : isWhite
                  ? 'text-emerald-700 font-semibold'
                  : 'text-emerald-400'
                : currentObsState.status === 'daylight'
                ? isRed
                  ? 'text-red-400/80'
                  : isWhite
                  ? 'text-amber-700'
                  : 'text-sky-300/90'
                : ui.textMuted
            }
            title="현재 시각 기준 목성 고도 및 관측 가능 여부"
          >
            고도 {currentObsState.jupAltDeg >= 0 ? '+' : ''}
            {currentObsState.jupAltDeg.toFixed(0)}°
            {currentObsState.status === 'below_horizon'
              ? ' (지평선 아래)'
              : currentObsState.status === 'daylight'
              ? ' (낮)'
              : ''}
          </span>
          <span className={ui.textMuted}>
            {orientMeta.leftDir.split(' ')[0]} ← ♃ → {orientMeta.rightDir.split(' ')[0]}
          </span>
        </div>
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
          aria-label="목성 위성 시간대별 궤적 (배경을 위아래로 드래그해 시간 이동, 더블클릭 시 해당 시각으로 즉시 이동)"
          aria-valuemin={0}
          aria-valuemax={waveHours}
          aria-valuenow={Number(currentOffsetHours.toFixed(2))}
        >
          <defs>
            <pattern
              id={belowHatchId}
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="7"
                stroke={isRed ? 'rgba(239,68,68,0.16)' : 'rgba(148,163,184,0.16)'}
                strokeWidth="1.2"
              />
            </pattern>
          </defs>
          {/* Central translucent Jupiter diameter band */}
          <rect
            x={waveCx - waveBandHalfW}
            y={padT}
            width={waveBandHalfW * 2}
            height={plotH}
            fill={isRed ? 'rgba(220,38,38,0.22)' : 'rgba(253,230,138,0.16)'}
          />
          <line
            x1={waveCx - waveBandHalfW}
            y1={padT}
            x2={waveCx - waveBandHalfW}
            y2={padT + plotH}
            stroke={isRed ? 'rgba(248,113,113,0.35)' : 'rgba(253,230,138,0.35)'}
            strokeWidth={0.7}
          />
          <line
            x1={waveCx + waveBandHalfW}
            y1={padT}
            x2={waveCx + waveBandHalfW}
            y2={padT + plotH}
            stroke={isRed ? 'rgba(248,113,113,0.35)' : 'rgba(253,230,138,0.35)'}
            strokeWidth={0.7}
          />

          {/* Vertical distance reference lines (±10, ±20 R_J) */}
          {[-20, -10, 10, 20].map((rj) => (
            <line
              key={rj}
              x1={waveX(rj)}
              y1={padT}
              x2={waveX(rj)}
              y2={padT + plotH}
              stroke={isRed ? 'rgba(185,28,28,0.18)' : 'rgba(148,163,184,0.12)'}
              strokeDasharray="2 3"
              strokeWidth={0.7}
            />
          ))}

          {/* Horizontal clock-aligned local hour grid lines */}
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
                        ? 'rgba(248,113,113,0.45)'
                        : 'rgba(148,163,184,0.38)'
                      : isRed
                      ? 'rgba(185,28,28,0.18)'
                      : 'rgba(148,163,184,0.14)'
                  }
                  strokeWidth={tk.isMidnight ? 1 : 0.7}
                />
                <text
                  x={padL - 4}
                  y={y + 3}
                  textAnchor="end"
                  fill={isRed ? '#FCA5A5' : '#94A3B8'}
                  fontSize={8.5}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {tk.label}
                </text>
              </g>
            );
          })}

          {/* Top axis direction & scale labels */}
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
            fill={isRed ? '#FCA5A5' : '#FDE68A'}
            fontSize={8.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            ♃ 목성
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

          {/* 4 Galilean satellite sine-like trajectories */}
          {moonPolylines.map(({ meta, pts, color }) => (
            <polyline
              key={meta.id}
              points={pts}
              fill="none"
              stroke={color}
              strokeWidth={meta.id === 'Io' || meta.id === 'Ganymede' ? 1.65 : 1.4}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={0.92}
            />
          ))}

          {/* Altitude & Daylight Visibility Shading Overlays (dims non-observable segments) */}
          <g pointerEvents="none">
            {waveVisibility.bands.map((band, idx) => {
              if (band.kind === 'observable') return null;
              const y1 = waveY(band.startOffsetHrs);
              const y2 = waveY(band.endOffsetHrs);
              const h = Math.max(0.5, y2 - y1);
              if (band.kind === 'below_horizon') {
                return (
                  <g key={`vis-band-${idx}`}>
                    <rect
                      x={padL}
                      y={y1}
                      width={plotW}
                      height={h}
                      fill={isRed ? 'rgba(10, 1, 1, 0.72)' : 'rgba(2, 6, 23, 0.68)'}
                    />
                    <rect
                      x={padL}
                      y={y1}
                      width={plotW}
                      height={h}
                      fill={`url(#${belowHatchId})`}
                    />
                    {h >= 22 && (
                      <text
                        x={waveW - padR - 4}
                        y={y1 + h / 2 + 2.8}
                        textAnchor="end"
                        fill={isRed ? 'rgba(252,165,165,0.52)' : 'rgba(148,163,184,0.55)'}
                        fontSize={7.8}
                        fontWeight={600}
                        fontFamily="Pretendard, sans-serif"
                      >
                        지평선 아래
                      </text>
                    )}
                  </g>
                );
              }
              return (
                <g key={`vis-band-${idx}`}>
                  <rect
                    x={padL}
                    y={y1}
                    width={plotW}
                    height={h}
                    fill={isRed ? 'rgba(127, 29, 29, 0.34)' : 'rgba(56, 189, 248, 0.14)'}
                  />
                  <rect
                    x={padL}
                    y={y1}
                    width={plotW}
                    height={h}
                    fill={isRed ? 'rgba(10, 1, 1, 0.35)' : 'rgba(2, 6, 23, 0.34)'}
                  />
                  {h >= 20 && (
                    <text
                      x={waveW - padR - 4}
                      y={y1 + h / 2 + 2.8}
                      textAnchor="end"
                      fill={isRed ? 'rgba(254,202,202,0.55)' : 'rgba(125,211,252,0.65)'}
                      fontSize={7.8}
                      fontWeight={600}
                      fontFamily="Pretendard, sans-serif"
                    >
                      주간 (낮)
                    </text>
                  )}
                </g>
              );
            })}

            {/* Exact 0° horizon rise/set transition lines */}
            {waveVisibility.crossings.map((c, idx) => {
              const cy = waveY(c.offsetHrs);
              const stroke =
                c.kind === 'rise'
                  ? isRed
                    ? 'rgba(254,202,202,0.55)'
                    : 'rgba(52,211,153,0.55)'
                  : isRed
                  ? 'rgba(248,113,113,0.5)'
                  : 'rgba(251,191,36,0.5)';
              return (
                <g key={`vis-cross-${idx}`}>
                  <line
                    x1={padL}
                    y1={cy}
                    x2={waveW - padR}
                    y2={cy}
                    stroke={stroke}
                    strokeWidth={0.85}
                    strokeDasharray="3 2"
                  />
                  <text
                    x={waveW - padR - 3}
                    y={c.kind === 'rise' ? Math.max(padT + 8, cy - 2.5) : Math.min(padT + plotH - 2, cy + 8.5)}
                    textAnchor="end"
                    fill={stroke}
                    fontSize={7.5}
                    fontWeight={700}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {c.kind === 'rise' ? `↑${c.label}` : `↓${c.label}`}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Hover preview line for double-click centering */}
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
                  fontSize={7.8}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {formatLocalTime(hoverMs)}
                </text>
              </g>
            );
          })()}

          {/* Fixed center horizontal time line */}
          <line
            x1={padL}
            y1={cursorY}
            x2={waveW - padR}
            y2={cursorY}
            stroke={isRed ? '#FF5252' : '#22D3EE'}
            strokeWidth={isDraggingWave ? 2.1 : 1.6}
          />
          {snapshot.moons.map((m) => (
            <circle
              key={m.id}
              cx={waveX(m.x)}
              cy={cursorY}
              r={2.8}
              fill={getMoonColor(m.color, m.id)}
              stroke="#020617"
              strokeWidth={0.8}
            />
          ))}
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
            fontSize={8.2}
            fontWeight={700}
            fontFamily="IBM Plex Mono, monospace"
          >
            {localTimeValue}
          </text>
        </svg>
      </div>

      {/* Shading Legend */}
      <div className={`flex items-center justify-end gap-2.5 text-[8.5px] tracking-[-0.03em] ${ui.textMuted}`}>
        <span className="inline-flex items-center gap-1">
          <span
            className="inline-block w-2.5 h-2 border border-current/30"
            style={{
              backgroundColor: isRed ? 'rgba(10, 1, 1, 0.85)' : 'rgba(2, 6, 23, 0.8)',
              backgroundImage: isRed
                ? 'repeating-linear-gradient(45deg, rgba(239,68,68,0.35) 0 1px, transparent 1px 3.5px)'
                : 'repeating-linear-gradient(45deg, rgba(148,163,184,0.35) 0 1px, transparent 1px 3.5px)',
              borderRadius: '1.5px',
            }}
          />
          지평선 아래(음영)
        </span>
        <span className="inline-flex items-center gap-1">
          <span
            className="inline-block w-2.5 h-2 border border-current/30"
            style={{
              backgroundColor: isRed ? 'rgba(127, 29, 29, 0.45)' : 'rgba(56, 189, 248, 0.25)',
              borderRadius: '1.5px',
            }}
          />
          주간(낮)
        </span>
        <span className="inline-flex items-center gap-1">
          <span
            className="inline-block w-2.5 h-2 border border-current/30"
            style={{
              backgroundColor: stageBg,
              borderRadius: '1.5px',
            }}
          />
          야간 관측 가능
        </span>
      </div>
    </div>
  );

  // 24-Hour Altitude Chart Section (shown below hourly satellite tracks in expanded view)
  const altitude24hSection = (() => {
    if (!jupiterAltProfile) return null;
    const altSvgW = 350;
    const altSvgH = 108;
    const altPlotTop = 14;
    const altPlotBottom = 94;
    const altPlotH = altPlotBottom - altPlotTop;
    const offsetToX = (offsetHours: number) => ((offsetHours + 12) / 24) * altSvgW;
    const altToY = (alt: number) => {
      const clamped = Math.max(-10, Math.min(90, alt));
      return altPlotTop + ((90 - clamped) / 100) * altPlotH;
    };
    const horizonY = altToY(0);
    const optimalY = altToY(30);
    const alt60Y = altToY(60);
    const curvePoints = jupiterAltProfile.points
      .map((pt) => `${offsetToX(pt.offsetHours).toFixed(1)},${altToY(pt.altDeg).toFixed(1)}`)
      .join(' ');
    const nowPt = jupiterAltProfile.points.find((p) => Math.abs(p.offsetHours) < 1e-6);
    const nowX = offsetToX(0);
    const nowY = nowPt ? altToY(nowPt.altDeg) : horizonY;
    const maxAlt = jupiterAltProfile.maxAlt;
    const dNow = new Date(simTimeMs);
    const centerDateTimeLabel = `${String(dNow.getMonth() + 1).padStart(2, '0')}/${String(
      dNow.getDate()
    ).padStart(2, '0')} ${String(dNow.getHours()).padStart(2, '0')}:${String(
      dNow.getMinutes()
    ).padStart(2, '0')}`;

    const strokeColor = isRed ? '#EF4444' : isWhite ? '#2563EB' : '#06B6D4';
    const riseColor = isRed ? '#FECACA' : isWhite ? '#047857' : '#34D399';
    const setColor = isRed ? '#F87171' : isWhite ? '#B45309' : '#FBBF24';
    const labelHaloColor = isWhite
      ? 'rgba(255,255,255,0.92)'
      : isRed
      ? 'rgba(18,3,3,0.92)'
      : 'rgba(10,16,28,0.92)';
    const dayBarFill = isRed
      ? 'rgba(185, 28, 28, 0.34)'
      : isWhite
      ? 'rgba(125, 211, 252, 0.36)'
      : 'rgba(56, 189, 248, 0.24)';
    const twilightBarFill = isRed
      ? 'rgba(127, 29, 29, 0.26)'
      : isWhite
      ? 'rgba(148, 163, 184, 0.30)'
      : 'rgba(99, 102, 241, 0.22)';
    const nightBarFill = isRed
      ? 'rgba(10, 1, 1, 0.78)'
      : isWhite
      ? 'rgba(15, 23, 42, 0.22)'
      : 'rgba(2, 6, 23, 0.72)';
    const clampLabelX = (x: number) => Math.max(24, Math.min(altSvgW - 24, x));

    return (
      <div className={`border p-2 space-y-1.5 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={`text-[10.5px] font-semibold whitespace-nowrap tracking-[-0.03em] ${ui.textPrimary}`}>
              24시간 고도
            </span>
            <span className={`font-mono text-[9.5px] tabular-nums ${ui.accentText}`}>
              현재 {currentObsState.jupAltDeg >= 0 ? '+' : ''}
              {currentObsState.jupAltDeg.toFixed(0)}°
            </span>
          </div>
          <button
            type="button"
            onClick={() => applySimTime(simTimeMs + maxAlt.offsetHours * 3600000, true)}
            title="클릭하여 목성 최고 고도(남중) 시각으로 이동"
            className={`font-mono text-[9.5px] tracking-[-0.04em] tabular-nums whitespace-nowrap hover:underline cursor-pointer ${ui.textMuted}`}
          >
            최고 {maxAlt.altDeg.toFixed(0)}° ({maxAlt.label})
          </button>
        </div>

        {jupiterAltProfile.isCircumpolar ? (
          <div className={`text-[10px] font-medium ${ui.textSecondary}`}>
            항상 지평선 위 (주극성)
          </div>
        ) : jupiterAltProfile.isNeverRises ? (
          <div className={`text-[10px] font-medium ${ui.textSecondary}`}>
            항상 지평선 아래
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!jupiterAltProfile.primaryRise}
              onClick={() => {
                if (!jupiterAltProfile.primaryRise) return;
                applySimTime(
                  simTimeMs + jupiterAltProfile.primaryRise.offsetHours * 3600000,
                  true
                );
              }}
              title={
                jupiterAltProfile.primaryRise
                  ? `클릭하여 뜨는 시각(${jupiterAltProfile.primaryRise.label})으로 이동`
                  : undefined
              }
              className={`flex items-center justify-between gap-1 px-2 py-1 border text-left transition-all ${
                jupiterAltProfile.primaryRise
                  ? 'cursor-pointer hover:brightness-110 active:scale-[0.98]'
                  : 'cursor-default opacity-75'
              } ${
                isWhite
                  ? 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100/80'
                  : isRed
                  ? 'bg-red-950/60 border-red-800/70 hover:border-red-600/80'
                  : 'bg-emerald-950/45 border-emerald-500/35 hover:border-emerald-400/70'
              }`}
              style={{ borderRadius: '4px' }}
            >
              <span
                className="text-[10px] font-semibold whitespace-nowrap tracking-[-0.04em]"
                style={{ color: riseColor }}
              >
                ↑ 뜨는 시간
              </span>
              <span
                className={`font-mono text-[10.5px] font-bold tabular-nums whitespace-nowrap ${
                  isWhite ? 'text-emerald-950' : isRed ? 'text-[#FEE2E2]' : 'text-white'
                }`}
              >
                {jupiterAltProfile.primaryRise?.label ?? '--:--'}
              </span>
            </button>
            <button
              type="button"
              disabled={!jupiterAltProfile.primarySet}
              onClick={() => {
                if (!jupiterAltProfile.primarySet) return;
                applySimTime(
                  simTimeMs + jupiterAltProfile.primarySet.offsetHours * 3600000,
                  true
                );
              }}
              title={
                jupiterAltProfile.primarySet
                  ? `클릭하여 지는 시각(${jupiterAltProfile.primarySet.label})으로 이동`
                  : undefined
              }
              className={`flex items-center justify-between gap-1 px-2 py-1 border text-left transition-all ${
                jupiterAltProfile.primarySet
                  ? 'cursor-pointer hover:brightness-110 active:scale-[0.98]'
                  : 'cursor-default opacity-75'
              } ${
                isWhite
                  ? 'bg-amber-50 border-amber-200 hover:bg-amber-100/80'
                  : isRed
                  ? 'bg-red-950/35 border-red-900/65 hover:border-red-600/80'
                  : 'bg-amber-950/45 border-amber-500/35 hover:border-amber-400/70'
              }`}
              style={{ borderRadius: '4px' }}
            >
              <span
                className="text-[10px] font-semibold whitespace-nowrap tracking-[-0.04em]"
                style={{ color: setColor }}
              >
                ↓ 지는 시간
              </span>
              <span
                className={`font-mono text-[10.5px] font-bold tabular-nums whitespace-nowrap ${
                  isWhite ? 'text-amber-950' : isRed ? 'text-[#FECACA]' : 'text-white'
                }`}
              >
                {jupiterAltProfile.primarySet?.label ?? '--:--'}
              </span>
            </button>
          </div>
        )}

        <svg
          viewBox={`0 0 ${altSvgW} ${altSvgH}`}
          className={`w-full overflow-visible select-none touch-none ${
            isDraggingAlt ? 'cursor-grabbing' : 'cursor-ew-resize'
          }`}
          style={{ height: `${altSvgH}px` }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width <= 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            altDragRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startMs: simTimeMs,
              width: rect.width,
            };
            setIsDraggingAlt(true);
          }}
          onPointerMove={(e) => {
            const drag = altDragRef.current;
            if (!drag || drag.pointerId !== e.pointerId) return;
            const dx = e.clientX - drag.startX;
            if (Math.abs(dx) < 1) return;
            const deltaHours = -(dx / drag.width) * 24;
            applySimTime(Math.round(drag.startMs + deltaHours * 3600000), true);
          }}
          onPointerUp={(e) => {
            if (altDragRef.current?.pointerId === e.pointerId) {
              altDragRef.current = null;
              setIsDraggingAlt(false);
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }
          }}
          onPointerCancel={(e) => {
            if (altDragRef.current?.pointerId === e.pointerId) {
              altDragRef.current = null;
              setIsDraggingAlt(false);
            }
          }}
          onDoubleClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width <= 0) return;
            const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const offsetHours = (relX - 0.5) * 24;
            applySimTime(Math.round(simTimeMs + offsetHours * 3600000), true);
          }}
        >
          <title>좌우로 드래그해 시간 이동 · 더블클릭으로 해당 시각으로 이동</title>
          <defs>
            <clipPath id={altBgClipId}>
              <rect x={0} y={altPlotTop} width={altSvgW} height={altPlotH} rx={3} ry={3} />
            </clipPath>
          </defs>

          <g clipPath={`url(#${altBgClipId})`}>
            {jupiterAltProfile.skySegments.map((seg, idx) => {
              const x1 = offsetToX(seg.startOffsetHours);
              const x2 = offsetToX(seg.endOffsetHours);
              const w = Math.max(0.5, x2 - x1);
              const fill =
                seg.phase === 'day'
                  ? dayBarFill
                  : seg.phase === 'twilight'
                  ? twilightBarFill
                  : nightBarFill;
              return (
                <rect
                  key={`jup-sky-seg-${idx}`}
                  x={x1}
                  y={altPlotTop}
                  width={w}
                  height={altPlotH}
                  fill={fill}
                />
              );
            })}

            {/* Below-horizon dark shading band */}
            <rect
              x={0}
              y={horizonY}
              width={altSvgW}
              height={Math.max(0, altPlotBottom - horizonY)}
              fill={isRed ? 'rgba(10, 1, 1, 0.45)' : 'rgba(2, 6, 23, 0.4)'}
            />

            {/* Gridlines (+60°, +30°, 0° horizon) */}
            <line
              x1={0}
              y1={alt60Y}
              x2={altSvgW}
              y2={alt60Y}
              stroke="currentColor"
              strokeOpacity={0.14}
              strokeDasharray="2 3"
            />
            <line
              x1={0}
              y1={optimalY}
              x2={altSvgW}
              y2={optimalY}
              stroke="currentColor"
              strokeOpacity={0.24}
              strokeDasharray="3 3"
            />
            <line
              x1={0}
              y1={horizonY}
              x2={altSvgW}
              y2={horizonY}
              stroke="currentColor"
              strokeOpacity={0.5}
              strokeWidth={0.9}
            />

            {/* Altitude Curve */}
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth={1.75}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={curvePoints}
            />
          </g>

          {/* Border */}
          <rect
            x={0.4}
            y={altPlotTop + 0.4}
            width={altSvgW - 0.8}
            height={altPlotH - 0.8}
            rx={3}
            ry={3}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.32}
            strokeWidth={0.8}
          />

          {/* Center Current Time Playhead */}
          <line
            x1={nowX}
            y1={altPlotTop - 1}
            x2={nowX}
            y2={altPlotBottom}
            stroke={strokeColor}
            strokeOpacity={0.85}
            strokeWidth={1.15}
            strokeDasharray="2.5 2"
          />
          <g>
            <rect
              x={nowX - 36}
              y={0.5}
              width={72}
              height={12}
              rx={3}
              fill={isWhite ? '#EFF6FF' : isRed ? '#2A0505' : '#0C1A2E'}
              stroke={strokeColor}
              strokeWidth={0.8}
            />
            <text
              x={nowX}
              y={9.2}
              textAnchor="middle"
              fontSize={8.4}
              fontWeight={700}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fill={strokeColor}
            >
              {centerDateTimeLabel}
            </text>
          </g>

          {/* Scale Ticks */}
          <g pointerEvents="none">
            {[
              { label: '60°', y: alt60Y, strong: false },
              { label: '30°', y: optimalY, strong: false },
              { label: '0°', y: horizonY, strong: true },
            ].map((tick) => (
              <text
                key={`jup-alt-tick-${tick.label}`}
                x={nowX}
                y={tick.y + 2.7}
                textAnchor="middle"
                fontSize={7.8}
                fontWeight={tick.strong ? 700 : 600}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                fill={
                  tick.strong
                    ? isWhite
                      ? '#0F172A'
                      : isRed
                      ? '#FEE2E2'
                      : '#F8FAFC'
                    : isWhite
                    ? '#334155'
                    : isRed
                    ? '#FCA5A5'
                    : '#CBD5E1'
                }
                stroke={labelHaloColor}
                strokeWidth={3}
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {tick.label}
              </text>
            ))}
          </g>

          {/* Rise & Set Markers */}
          {jupiterAltProfile.rises.map((crossing, idx) => {
            const cx = offsetToX(crossing.offsetHours);
            const isPrimary = jupiterAltProfile.primaryRise === crossing;
            return (
              <g key={`jup-rise-${idx}`}>
                <circle
                  cx={cx}
                  cy={horizonY}
                  r={3}
                  fill={riseColor}
                  stroke={labelHaloColor}
                  strokeWidth={1.1}
                />
                {isPrimary && (
                  <text
                    x={clampLabelX(cx)}
                    y={horizonY - 8}
                    textAnchor="middle"
                    fontSize={9.2}
                    fontWeight={700}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    fill={riseColor}
                    stroke={labelHaloColor}
                    strokeWidth={3}
                    strokeLinejoin="round"
                    paintOrder="stroke"
                  >
                    ↑{crossing.label}
                  </text>
                )}
              </g>
            );
          })}
          {jupiterAltProfile.sets.map((crossing, idx) => {
            const cx = offsetToX(crossing.offsetHours);
            const isPrimary = jupiterAltProfile.primarySet === crossing;
            const primaryRiseX = jupiterAltProfile.primaryRise
              ? offsetToX(jupiterAltProfile.primaryRise.offsetHours)
              : null;
            const setLabelY =
              primaryRiseX !== null && Math.abs(cx - primaryRiseX) < 40
                ? horizonY - 20
                : horizonY - 8;
            return (
              <g key={`jup-set-${idx}`}>
                <circle
                  cx={cx}
                  cy={horizonY}
                  r={3}
                  fill={setColor}
                  stroke={labelHaloColor}
                  strokeWidth={1.1}
                />
                {isPrimary && (
                  <text
                    x={clampLabelX(cx)}
                    y={setLabelY}
                    textAnchor="middle"
                    fontSize={9.2}
                    fontWeight={700}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    fill={setColor}
                    stroke={labelHaloColor}
                    strokeWidth={3}
                    strokeLinejoin="round"
                    paintOrder="stroke"
                  >
                    ↓{crossing.label}
                  </text>
                )}
              </g>
            );
          })}
          <circle
            cx={nowX}
            cy={nowY}
            r={3.2}
            fill={strokeColor}
            stroke={labelHaloColor}
            strokeWidth={1}
          />
        </svg>

        <div className={`flex justify-between text-[9px] font-mono tracking-[-0.04em] tabular-nums ${ui.textMuted}`}>
          <span>-12h</span>
          <span>-10°~90° · 드래그·더블클릭 시간 이동</span>
          <span>+12h</span>
        </div>
        <div className={`flex items-center justify-end gap-2.5 text-[8.5px] tracking-[-0.03em] ${ui.textMuted}`}>
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block w-2.5 h-2 border border-current/30"
              style={{ backgroundColor: dayBarFill, borderRadius: '1.5px' }}
            />
            낮
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block w-2.5 h-2 border border-current/30"
              style={{ backgroundColor: twilightBarFill, borderRadius: '1.5px' }}
            />
            박명
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block w-2.5 h-2 border border-current/30"
              style={{ backgroundColor: nightBarFill, borderRadius: '1.5px' }}
            />
            밤
          </span>
        </div>
      </div>
    );
  })();

  const eventsSection = (
    <div className={expanded ? 'space-y-1.5' : `border p-2 space-y-1.5 ${surfaceCls}`} style={expanded ? undefined : { borderRadius: '6px' }}>
      <div className="flex items-center justify-between gap-1">
        <span className={`text-[10.5px] font-semibold flex items-center gap-1 ${ui.textPrimary}`}>
          <Sparkles className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
          <span>주요 위성 · 대적점 이벤트 ({waveHours}h)</span>
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {expanded &&
            ([24, 48] as const).map((hrs) => (
              <button
                key={hrs}
                type="button"
                onClick={() => setWaveHours(hrs)}
                className={`px-1.5 py-0.5 border text-[9px] font-mono cursor-pointer transition-colors ${
                  waveHours === hrs ? ui.buttonActive : ui.buttonIdle
                }`}
                style={{ borderRadius: '4px' }}
              >
                {hrs}h
              </button>
            ))}
          <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
            {dailyEvents.length}건
          </span>
        </div>
      </div>

      {dailyEvents.length === 0 ? (
        <div className={`text-[10px] py-4 text-center ${ui.textMuted}`}>
          선택한 {waveHours}시간 동안 주요 통과·엄폐 이벤트가 없습니다.
        </div>
      ) : (
        <div
          className={`${
            expanded ? 'max-h-[365px]' : 'max-h-[146px]'
          } overflow-y-auto astro-scroll divide-y divide-slate-800/60`}
        >
          {dailyEvents.map((ev) => {
            const isNear = Math.abs(ev.timestampMs - simTimeMs) < 12 * 60000;
            const vis = checkPlanetEventObservability(
              'Jupiter',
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
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => {
                  applySimTime(ev.timestampMs, true);
                  triggerHighlight({
                    kind:
                      ev.type === 'grs_transit'
                        ? 'grs'
                        : ev.type === 'shadow_start' || ev.type === 'shadow_end'
                        ? 'shadow'
                        : 'moon',
                    moonId: ev.moonId,
                    label: ev.labelKo,
                    color: isRed ? '#FCA5A5' : ev.color,
                  });
                }}
                title={`${formatUtDateTimeShort(ev.timestampMs)} (로컬 ${localDateTag} ${localTimeStr}) · ${
                  vis.observable
                    ? `관측 가능 (고도 ${vis.planetAltDeg.toFixed(0)}°)`
                    : `${vis.reasonKo} (목성 ${vis.planetAltDeg.toFixed(0)}°, 태양 ${vis.sunAltDeg.toFixed(0)}°)`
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
                  <span
                    className="font-mono text-[9.5px] tabular-nums shrink-0 whitespace-nowrap"
                    style={{ color: isRed ? '#FCA5A5' : '#94A3B8' }}
                  >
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
        장비별 목성 관측 가이드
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
          {/* Left: Controls + Orientation + Simulation Viewport + Coordinates + Guide */}
          <div className="space-y-2.5 min-w-0">
            {headerControlsSection}
            {orientationSection}
            {viewportSection}
            {guideSection}
          </div>

          {/* Right: Tabbed Wave Trajectory & Major Events Panel + 24h Altitude */}
          <div className="space-y-2.5 min-w-0">
            <div className={`border p-2 space-y-2 ${surfaceCls}`} style={{ borderRadius: '6px' }}>
              <div
                className="grid grid-cols-2 gap-1 p-0.5 rounded-md border bg-[var(--ui-bg-main)] border-[var(--ui-border)]"
                role="tablist"
                aria-label="목성 위성 궤적 및 주요 이벤트 탭"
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
                  주요 이벤트 ({dailyEvents.length})
                </button>
              </div>
              {expandedRightTab === 'wave' ? waveSection : eventsSection}
            </div>
            {altitude24hSection}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 text-[11px]">
      {headerControlsSection}
      {orientationSection}
      {viewportSection}
      {waveSection}
      {eventsSection}
      {guideSection}
    </div>
  );
}
