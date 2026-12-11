import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Crosshair,
  Expand,
  ExternalLink,
  Loader2,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  Route,
  Share2,
  Star,
  Sun,
  Target,
  Telescope,
  Trash2,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import { useDraggablePanel } from '../hooks/useDraggablePanel';
import {
  CobsCometDetails,
  fetchCobsCometDetails,
  formatCobsShortDate,
  formatCobsTailUnit,
} from '../utils/cobsApi';
import { CatalogSnapshot } from '../data/catalogLoader';
import { isMagCoveredByLocalCatalog } from '../utils/localStarCatalogs';
import {
  ChartViewState,
  ConstellationLineStyle,
  EquipmentLockerState,
  ObservationLogEntry,
  ObservationLogStoreState,
  ObservationSeeingGrade,
  ObjectNameLanguage,
  ObserverConfig,
  ObservingListGroup,
  ObservingSessionEntry,
  OpticsSettings,
  SavedObservingSite,
  SelectedItem,
  StarHopGuide,
  ThemeMode,
} from '../types/astronomy';
import {
  angularDistanceDeg,
  DEG2RAD,
  equatorialToHorizontal,
  findStarHopGuides,
  formatDec,
  formatRA,
  getAltitudeProfile24h,
  getCompassDirection,
  getDsoTypeLabel,
  getLSTDeg,
  RAD2DEG,
} from '../utils/astronomy';
import {
  formatCatalogCode,
  formatConstellationDisplayName,
  formatObjectDisplayName,
  getBayerExpandedNames,
  getCatalogDesignationPriority,
  getFlamsteedExpandedNames,
  getSecondaryDesignations,
  getStarExtraDesignations,
  normalizeCatalogToken,
  sortCatalogDesignations,
} from '../utils/catalogNames';
import {
  buildActiveEquipmentSummary,
  formatObservationDateTime,
  fromDateTimeLocalValue,
  getSeeingLabel,
  getSelectedObjectMeta,
  SEEING_OPTIONS,
  toDateTimeLocalValue,
} from '../utils/observationLogStorage';
import { computePlanetOrientation } from '../utils/planetRenderer';
import { getSolarSystemBodies } from '../utils/solarSystem';
import {
  fetchSupernovaDetails,
  formatSupernovaDistanceFromZ,
  getSupernovaTypeDescriptionKo,
  SupernovaDetails,
} from '../utils/supernovae';
import { getUiTheme } from '../utils/themeClasses';
import { CobsLightcurveChart } from './CobsLightcurveChart';
import { CelestialTelemetryGrid, TelemetryRowItem } from './CelestialTelemetryGrid';
import { LunarToolMode } from './LunarToolModal';
import { JupiterSimulatorPanel } from './JupiterSimulatorPanel';
import { SaturnSimulatorPanel } from './SaturnSimulatorPanel';
import { MarsSimulatorPanel } from './MarsSimulatorPanel';
import { InferiorPlanetSimulatorPanel } from './InferiorPlanetSimulatorPanel';
import { IceGiantSimulatorPanel } from './IceGiantSimulatorPanel';
import { AsteroidSimulatorPanel } from './AsteroidSimulatorPanel';
import { CometSimulatorPanel } from './CometSimulatorPanel';
import { SolarWeatherPanel, SolarWeatherTab } from './SolarWeatherPanel';
import { TargetShareModal } from './TargetShareModal';

const IAU_CONSTELLATION_NAMES: Record<string, string> = {
  and: 'Andromeda',
  ant: 'Antlia',
  aps: 'Apus',
  aqr: 'Aquarius',
  aql: 'Aquila',
  ara: 'Ara',
  ari: 'Aries',
  aur: 'Auriga',
  boo: 'Bootes',
  cae: 'Caelum',
  cam: 'Camelopardalis',
  cnc: 'Cancer',
  cvn: 'Canes Venatici',
  cma: 'Canis Major',
  cmi: 'Canis Minor',
  cap: 'Capricornus',
  car: 'Carina',
  cas: 'Cassiopeia',
  cen: 'Centaurus',
  cep: 'Cepheus',
  cet: 'Cetus',
  cha: 'Chamaeleon',
  cir: 'Circinus',
  col: 'Columba',
  com: 'Coma Berenices',
  cra: 'Corona Australis',
  crb: 'Corona Borealis',
  crv: 'Corvus',
  crt: 'Crater',
  cru: 'Crux',
  cyg: 'Cygnus',
  del: 'Delphinus',
  dor: 'Dorado',
  dra: 'Draco',
  equ: 'Equuleus',
  eri: 'Eridanus',
  for: 'Fornax',
  gem: 'Gemini',
  gru: 'Grus',
  her: 'Hercules',
  hor: 'Horologium',
  hya: 'Hydra',
  hyi: 'Hydrus',
  ind: 'Indus',
  lac: 'Lacerta',
  leo: 'Leo',
  lmi: 'Leo Minor',
  lep: 'Lepus',
  lib: 'Libra',
  lup: 'Lupus',
  lyn: 'Lynx',
  lyr: 'Lyra',
  men: 'Mensa',
  mic: 'Microscopium',
  mon: 'Monoceros',
  mus: 'Musca',
  nor: 'Norma',
  oct: 'Octans',
  oph: 'Ophiuchus',
  ori: 'Orion',
  pav: 'Pavo',
  peg: 'Pegasus',
  per: 'Perseus',
  phe: 'Phoenix',
  pic: 'Pictor',
  psc: 'Pisces',
  psa: 'Piscis Austrinus',
  pup: 'Puppis',
  pyx: 'Pyxis',
  ret: 'Reticulum',
  sge: 'Sagitta',
  sgr: 'Sagittarius',
  sco: 'Scorpius',
  scl: 'Sculptor',
  sct: 'Scutum',
  ser: 'Serpens',
  sex: 'Sextans',
  tau: 'Taurus',
  tel: 'Telescopium',
  tri: 'Triangulum',
  tra: 'Triangulum Australe',
  tuc: 'Tucana',
  uma: 'Ursa Major',
  umi: 'Ursa Minor',
  vel: 'Vela',
  vir: 'Virgo',
  vol: 'Volans',
  vul: 'Vulpecula',
};

export interface CelestialInfoWindowProps {
  selected: SelectedItem;
  centerLocked: boolean;
  solarTrails: Record<string, number>;
  theme: ThemeMode;
  nameLanguage?: ObjectNameLanguage;
  constellationLineStyle?: ConstellationLineStyle;
  observer: ObserverConfig;
  optics: OpticsSettings;
  equipmentLocker: EquipmentLockerState;
  savedSites: SavedObservingSite[];
  catalogs: CatalogSnapshot;
  sessionPlan: ObservingSessionEntry[];
  observingLists: ObservingListGroup[];
  tonightListId: string | null;
  observationLogStore: ObservationLogStoreState;
  asterismMode: boolean;
  leftDrawerOpen: boolean;
  rightDrawerOpen: boolean;
  dockSide: 'left' | 'right';
  onChangeDockSide: (side: 'left' | 'right') => void;
  onClose: () => void;
  onToggleCenterLock: () => void;
  onToggleSolarTrail: (bodyId: string) => void;
  onClearSolarTrails: () => void;
  onChangeView: (updater: (prev: ChartViewState) => ChartViewState) => void;
  onChangeOptics: (updater: (prev: OpticsSettings) => OpticsSettings) => void;
  onToggleSessionItem: (item: SelectedItem, targetListId?: string) => void;
  onSaveObservationLog: (entry: ObservationLogEntry) => void;
  onDeleteObservationLog: (id: string) => void;
  onToggleObjectObserved: (
    meta: {
      objectId: string;
      objectKind: ObservationLogEntry['objectKind'];
      objectName: string;
      constellation?: string;
      raDeg: number;
      decDeg: number;
    },
    observed: boolean
  ) => void;
  onOpenObservationLogsTab: () => void;
  activeStarHopStartId?: string | null;
  onStartStarHopFromGuide?: (guide: StarHopGuide) => void;
  onClearInteractiveStarHop?: () => void;
  onSelectObject?: (item: SelectedItem) => void;
  onOpenLunarTool?: (mode: LunarToolMode) => void;
  onOpenSolarWeather?: (tab?: SolarWeatherTab) => void;
  onScrubTime?: (nextTimestampMs: number) => void;
  onJumpToNow?: () => void;
  dwarfConnected?: boolean;
  onSendToDwarf?: (item: SelectedItem) => void;
  onOpenDwarfModal?: () => void;
}

export function CelestialInfoWindow({
  selected,
  centerLocked,
  solarTrails,
  theme,
  nameLanguage = 'ko',
  constellationLineStyle = 'traditional',
  observer,
  optics,
  equipmentLocker,
  savedSites,
  catalogs,
  sessionPlan,
  observingLists,
  tonightListId,
  observationLogStore,
  asterismMode,
  leftDrawerOpen,
  rightDrawerOpen,
  dockSide,
  onChangeDockSide,
  onClose,
  onToggleCenterLock,
  onToggleSolarTrail,
  onClearSolarTrails,
  onChangeView,
  onChangeOptics,
  onToggleSessionItem,
  onSaveObservationLog,
  onDeleteObservationLog,
  onToggleObjectObserved,
  onOpenObservationLogsTab,
  activeStarHopStartId = null,
  onStartStarHopFromGuide,
  onClearInteractiveStarHop,
  onSelectObject,
  onOpenLunarTool,
  onOpenSolarWeather,
  onScrubTime,
  onJumpToNow,
  dwarfConnected = false,
  onSendToDwarf,
  onOpenDwarfModal,
}: CelestialInfoWindowProps) {
  const ui = getUiTheme(theme);
  const [detailTargetListId, setDetailTargetListId] = useState<string>('__tonight__');
  const [shareOpen, setShareOpen] = useState(false);
  const infoDrag = useDraggablePanel('celestial-info-window');
  // Picking a dock side means "put it there": drop any manual drag offset.
  const prevDockSideRef = useRef(dockSide);
  useEffect(() => {
    if (prevDockSideRef.current !== dockSide) {
      prevDockSideRef.current = dockSide;
      infoDrag.resetOffset();
    }
  }, [dockSide, infoDrag.resetOffset]);
  const [solarWeatherExpanded, setSolarWeatherExpanded] = useState(true);
  const [solarRefreshTick, setSolarRefreshTick] = useState(0);
  const [solarActiveTab, setSolarActiveTab] = useState<SolarWeatherTab>('sun');
  const [solarLoading, setSolarLoading] = useState(false);
  const [altGraphDragging, setAltGraphDragging] = useState(false);
  const altDragRef = useRef<{
    pointerId: number;
    startX: number;
    startMs: number;
    width: number;
  } | null>(null);
  const [detailLogDraft, setDetailLogDraft] = useState<{
    id: string | null;
    observedAtLocal: string;
    location: string;
    equipment: string;
    seeing: ObservationSeeingGrade;
    rating: number;
    notes: string;
  } | null>(null);

  const [cobsState, setCobsState] = useState<{
    loading: boolean;
    data: CobsCometDetails | null;
    error: string | null;
    des: string | null;
  }>({ loading: false, data: null, error: null, des: null });
  const [cobsShowAllObs, setCobsShowAllObs] = useState(false);
  const [cobsReloadTick, setCobsReloadTick] = useState(0);
  const [cobsPoppedOut, setCobsPoppedOut] = useState(false);

  const [snDetailState, setSnDetailState] = useState<{
    loading: boolean;
    data: SupernovaDetails | null;
    error: string | null;
    snId: string | null;
  }>({ loading: false, data: null, error: null, snId: null });
  const [snShowAllObs, setSnShowAllObs] = useState(false);
  const [snReloadTick, setSnReloadTick] = useState(0);
  const [snPoppedOut, setSnPoppedOut] = useState(false);

  const [dsoPhotoStatus, setDsoPhotoStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [dsoPhotoModalOpen, setDsoPhotoModalOpen] = useState(false);

  const isJupiterSelected = selected.kind === 'planet' && selected.data.id === 'Jupiter';
  const isSaturnSelected = selected.kind === 'planet' && selected.data.id === 'Saturn';
  const isMarsSelected = selected.kind === 'planet' && selected.data.id === 'Mars';
  const isMercurySelected = selected.kind === 'planet' && selected.data.id === 'Mercury';
  const isVenusSelected = selected.kind === 'planet' && selected.data.id === 'Venus';
  const isUranusSelected = selected.kind === 'planet' && selected.data.id === 'Uranus';
  const isNeptuneSelected = selected.kind === 'planet' && selected.data.id === 'Neptune';
  const isAsteroidOrDwarfSelected =
    selected.kind === 'planet' &&
    (selected.data.group === 'asteroid' || selected.data.group === 'dwarf');
  const isCometSelected = selected.kind === 'planet' && selected.data.group === 'comet';
  const hasPlanetSimulator =
    isJupiterSelected ||
    isSaturnSelected ||
    isMarsSelected ||
    isMercurySelected ||
    isVenusSelected ||
    isUranusSelected ||
    isNeptuneSelected ||
    isAsteroidOrDwarfSelected ||
    isCometSelected;
  const planetSimMeta = isJupiterSelected
    ? {
        tabAria: '목성 정보 탭',
        tabLabel: '4대 위성 & 시뮬레이터',
        modalAria: '목성 4대 갈릴레이 위성 & 대적점 관측 시뮬레이터',
        modalTitle: '목성 (Jupiter) · 4대 갈릴레이 위성 & 대적점 시뮬레이터',
        modalSubtitle: 'Sky & Telescope 스타일 실시간 배치 · 궤적 그래프 · 경과/영현상/엄폐/식 타임라인',
      }
    : isSaturnSelected
    ? {
        tabAria: '토성 정보 탭',
        tabLabel: '고리 & 위성 시뮬레이터',
        modalAria: '토성 고리 기울기 & 주요 5대 위성 관측 시뮬레이터',
        modalTitle: '토성 (Saturn) · 실시간 고리 기울기 & 주요 5대 위성 시뮬레이터',
        modalSubtitle: '실시간 고리 기울기(B) · 카시니 간극 · 5대 위성(+이아페투스) 입체 배치 & 이각 그래프',
      }
    : isMarsSelected
    ? {
        tabAria: '화성 정보 탭',
        tabLabel: '자전 · 극관 시뮬레이터',
        modalAria: '화성 자전 · 극관 · 위상 & 지형 관측 시뮬레이터',
        modalTitle: '화성 (Mars) · 실시간 자전 · 극관 · 알베도 지형 시뮬레이터',
        modalSubtitle: '중앙자오선 경도(CM) · 계절별 극관 크기 · 6대 핵심 지형 통과 시간표 & 충 카운트다운',
      }
    : isMercurySelected
    ? {
        tabAria: '수성 정보 탭',
        tabLabel: '위상 · 이각 시뮬레이터',
        modalAria: '수성 위상 · 시직경 · 공전 궤도 & 박명 고도 시뮬레이터',
        modalTitle: '수성 (Mercury) · 위상 · 시직경 · 공전 궤도 & 박명 시뮬레이터',
        modalSubtitle: '고정 축척 위상 비교 · 공전 미니맵 · 일출/일몰 박명 고도 & 최적 관측창 가이드',
      }
    : isVenusSelected
    ? {
        tabAria: '금성 정보 탭',
        tabLabel: '위상 · 이각 시뮬레이터',
        modalAria: '금성 위상 · 시직경 · 공전 궤도 & 박명 고도 시뮬레이터',
        modalTitle: '금성 (Venus) · 위상 · 시직경 역전 · 공전 궤도 시뮬레이터',
        modalSubtitle: '고정 축척 6.6배 크기 비교 · 공전 미니맵 · 위상/시직경 역전 곡선 & 박명 고도 가이드',
      }
    : isUranusSelected
    ? {
        tabAria: '천왕성 정보 탭',
        tabLabel: '파인더 · 위성 시뮬레이터',
        modalAria: '천왕성 파인더 · 4대 위성 & 이동 궤적 시뮬레이터',
        modalTitle: '천왕성 (Uranus) · Star Hopping 파인더 & 4대 위성 시뮬레이터',
        modalSubtitle: '98° 자전축 4대 위성 실시간 배치 · 실제 성도 파인더 · ±15일 이동 궤적 & 맨눈 도전 가이드',
      }
    : isNeptuneSelected
    ? {
        tabAria: '해왕성 정보 탭',
        tabLabel: '파인더 · 트리톤 시뮬레이터',
        modalAria: '해왕성 파인더 · 트리톤 역행 궤도 시뮬레이터',
        modalTitle: '해왕성 (Neptune) · Star Hopping 파인더 & 트리톤 시뮬레이터',
        modalSubtitle: '트리톤 역행 공전 궤도 & 최대이각 일정 · 실제 성도 파인더 · ±15일 이동 궤적',
      }
    : isAsteroidOrDwarfSelected
    ? {
        tabAria: '소행성 정보 탭',
        tabLabel: '추적 · 블링크 시뮬레이터',
        modalAria: '소행성 · 왜소행성 항성 추적 & 블링크 비교 시뮬레이터',
        modalTitle: `${selected.kind === 'planet' ? selected.data.koName : '소행성'} · 항성 추적 & 블링크 비교 시뮬레이터`,
        modalSubtitle: '실제 성도 이동 궤적 · 블링크 비교(Blink Comparator) · 태양계 공전 미니맵 & 연간 광도 곡선',
      }
    : {
        tabAria: '혜성 정보 탭',
        tabLabel: '코마 · 꼬리 시뮬레이터',
        modalAria: '혜성 코마 · 이온/먼지 꼬리 & 궤도 시뮬레이터',
        modalTitle: `${selected.kind === 'planet' ? selected.data.koName : '혜성'} · 실시간 코마 · 이온/먼지 꼬리 시뮬레이터`,
        modalSubtitle: '반태양 꼬리 벡터 · 주변 메시에/NGC 근접 포착 · COBS 제원 · 대기 소광 & 근일점 광도 곡선',
      };
  const [planetSimTab, setPlanetSimTab] = useState<'info' | 'simulator'>('info');
  const [planetSimExpanded, setPlanetSimExpanded] = useState(false);

  useEffect(() => {
    setPlanetSimTab('info');
    setPlanetSimExpanded(false);
  }, [selected.kind, selected.data.id]);

  useEffect(() => {
    if (!planetSimExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlanetSimExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [planetSimExpanded]);

  const selectedCometDes =
    selected.kind === 'planet' && selected.data.group === 'comet'
      ? selected.data.name || selected.data.id
      : null;

  const selectedSnMeta =
    selected.kind === 'star' && selected.data.supernova ? selected.data.supernova : null;
  const selectedSnId = selectedSnMeta?.snId ?? null;
  const selectedSnSubPageUrl = selectedSnMeta?.subPageUrl;

  const dsoPhotoPreview = useMemo(() => {
    if (selected.kind === 'star' && selected.data.supernova) {
      const sn = selected.data;
      const fovDeg = 8 / 60; // 8 arcmin DSS2 field centered on host galaxy / supernova
      const raStr = sn.ra.toFixed(5);
      const decStr = sn.dec.toFixed(5);
      const fovStr = fovDeg.toFixed(4);
      const buildUrl = (px: number) =>
        `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS%2FP%2FDSS2%2Fcolor&ra=${raStr}&dec=${decStr}&fov=${fovStr}&width=${px}&height=${px}&projection=TAN&format=jpg`;
      return {
        thumbUrl: buildUrl(192),
        largeUrl: buildUrl(560),
        fovArcmin: fovDeg * 60,
      };
    }
    if (selected.kind !== 'dso') return null;
    const dso = selected.data;
    const fallbackArcmin =
      dso.type === 'PN'
        ? 2.5
        : dso.type === 'GC'
        ? 9
        : dso.type === 'OC' || dso.type === 'AST'
        ? 18
        : dso.type === 'GX'
        ? 6
        : dso.type === 'DN' || dso.type === 'SNR'
        ? 24
        : dso.type === 'DARK'
        ? 30
        : 12;
    const baseArcmin = Number.isFinite(dso.majAx) && dso.majAx > 0 ? dso.majAx : fallbackArcmin;
    const fovDeg = Math.max(0.1, Math.min(3.5, (baseArcmin / 60) * 2.25));
    const raStr = dso.ra.toFixed(5);
    const decStr = dso.dec.toFixed(5);
    const fovStr = fovDeg.toFixed(4);
    const buildUrl = (px: number) =>
      `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS%2FP%2FDSS2%2Fcolor&ra=${raStr}&dec=${decStr}&fov=${fovStr}&width=${px}&height=${px}&projection=TAN&format=jpg`;
    return {
      thumbUrl: buildUrl(192),
      largeUrl: buildUrl(560),
      fovArcmin: fovDeg * 60,
    };
  }, [selected]);

  useEffect(() => {
    setDetailLogDraft(null);
    setShareOpen(false);
    setCobsShowAllObs(false);
    setCobsPoppedOut(false);
    setSnShowAllObs(false);
    setSnPoppedOut(false);
    setDsoPhotoStatus('loading');
    setDsoPhotoModalOpen(false);
  }, [selected.data.id]);

  useEffect(() => {
    if (!cobsPoppedOut) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCobsPoppedOut(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [cobsPoppedOut]);

  useEffect(() => {
    if (!snPoppedOut) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSnPoppedOut(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [snPoppedOut]);

  useEffect(() => {
    if (!dsoPhotoModalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDsoPhotoModalOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [dsoPhotoModalOpen]);

  useEffect(() => {
    if (!selectedCometDes) {
      setCobsState({ loading: false, data: null, error: null, des: null });
      return;
    }
    const ctrl = new AbortController();
    setCobsState((prev) => ({
      loading: true,
      data: prev.des === selectedCometDes ? prev.data : null,
      error: null,
      des: selectedCometDes,
    }));
    void fetchCobsCometDetails(selectedCometDes, {
      force: cobsReloadTick > 0,
      signal: ctrl.signal,
    }).then((res) => {
      if (ctrl.signal.aborted) return;
      setCobsState({
        loading: false,
        data: res.data,
        error: res.error ?? null,
        des: selectedCometDes,
      });
    });
    return () => ctrl.abort();
  }, [selectedCometDes, cobsReloadTick]);

  useEffect(() => {
    if (!selectedSnId) {
      setSnDetailState({ loading: false, data: null, error: null, snId: null });
      return;
    }
    let cancelled = false;
    setSnDetailState((prev) => ({
      loading: true,
      data: prev.snId === selectedSnId ? prev.data : null,
      error: null,
      snId: selectedSnId,
    }));
    void fetchSupernovaDetails(selectedSnId, selectedSnSubPageUrl, snReloadTick > 0)
      .then((data) => {
        if (cancelled) return;
        setSnDetailState({
          loading: false,
          data,
          error: null,
          snId: selectedSnId,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setSnDetailState((prev) => ({
          loading: false,
          data: prev.snId === selectedSnId ? prev.data : null,
          error: err instanceof Error ? err.message : '초신성 상세 정보를 불러오지 못했습니다.',
          snId: selectedSnId,
        }));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSnId, selectedSnSubPageUrl, snReloadTick]);

  useEffect(() => {
    if (
      detailTargetListId !== '__tonight__' &&
      !observingLists.some((l) => l.id === detailTargetListId)
    ) {
      setDetailTargetListId('__tonight__');
    }
  }, [detailTargetListId, observingLists]);

  const effectiveDetailListId =
    detailTargetListId === '__tonight__' ||
    observingLists.some((l) => l.id === detailTargetListId)
      ? detailTargetListId
      : '__tonight__';

  const detailTargetList =
    effectiveDetailListId === '__tonight__'
      ? null
      : observingLists.find((l) => l.id === effectiveDetailListId) ?? null;

  const obsTimeMs = observer.useLiveTime ? Date.now() : observer.timestampMs;
  const lstDeg = getLSTDeg(obsTimeMs, observer.lon);

  const selectedAltAz = useMemo(
    () => equatorialToHorizontal(selected.data.ra, selected.data.dec, lstDeg, observer.lat),
    [selected.data.ra, selected.data.dec, lstDeg, observer.lat]
  );

  const selectedPlanetPhys = useMemo(() => {
    if (selected.kind !== 'planet') return null;
    const bodies = getSolarSystemBodies(obsTimeMs);
    const sun = bodies.find((b) => b.id === 'Sun');
    return computePlanetOrientation(selected.data, sun, obsTimeMs)?.phys ?? null;
  }, [selected, obsTimeMs]);

  const altProfile = useMemo(
    () =>
      getAltitudeProfile24h(
        selected.data.ra,
        selected.data.dec,
        observer.lat,
        observer.lon,
        obsTimeMs
      ),
    [selected.data.ra, selected.data.dec, observer.lat, observer.lon, obsTimeMs]
  );

  const hopGuides = useMemo(() => {
    const isEn = nameLanguage === 'en';
    const label =
      selected.kind === 'dso'
        ? selected.data.id
        : selected.kind === 'planet'
        ? isEn
          ? selected.data.name || selected.data.koName
          : selected.data.koName
        : selected.kind === 'double'
        ? isEn
          ? selected.data.name || selected.data.bayer || selected.data.disc
          : selected.data.koName || selected.data.name || selected.data.bayer || selected.data.disc
        : isEn
        ? selected.data.name || selected.data.bayer || selected.data.id
        : selected.data.koName || selected.data.name || selected.data.bayer || selected.data.id;
    return findStarHopGuides(
      selected.data.ra,
      selected.data.dec,
      label,
      catalogs.brightStars,
      selected.kind === 'star' ? selected.data.id : undefined,
      selected.kind === 'star' ? selected.data.hip : undefined,
      catalogs.constellations,
      constellationLineStyle,
      nameLanguage
    );
  }, [selected, catalogs.brightStars, catalogs.constellations, constellationLineStyle, nameLanguage]);

  const activeHopAnchorId = useMemo(() => {
    if (activeStarHopStartId && hopGuides.some((g) => g.fromStar.id === activeStarHopStartId)) {
      return activeStarHopStartId;
    }
    if (
      optics.showStarHop &&
      optics.starHopAnchorStarId &&
      hopGuides.some((g) => g.fromStar.id === optics.starHopAnchorStarId)
    ) {
      return optics.starHopAnchorStarId;
    }
    return null;
  }, [activeStarHopStartId, optics.showStarHop, optics.starHopAnchorStarId, hopGuides]);

  const orderedHopGuidesForShare = useMemo(() => {
    if (!activeHopAnchorId) return hopGuides;
    const chosen = hopGuides.find((g) => g.fromStar.id === activeHopAnchorId);
    if (!chosen) return hopGuides;
    return [chosen, ...hopGuides.filter((g) => g.fromStar.id !== activeHopAnchorId)];
  }, [hopGuides, activeHopAnchorId]);

  const focusHopRoute = (guide: StarHopGuide) => {
    const isCurrentlyFocused =
      activeStarHopStartId === guide.fromStar.id ||
      (optics.showStarHop && optics.starHopAnchorStarId === guide.fromStar.id);

    // Clicking '보기' again on the already-active anchor star releases/deactivates it
    if (isCurrentlyFocused) {
      if (activeStarHopStartId) {
        onClearInteractiveStarHop?.();
      }
      onChangeOptics((p) => ({
        ...p,
        showStarHop: false,
        starHopAnchorStarId: null,
      }));
      return;
    }

    if (activeStarHopStartId && onStartStarHopFromGuide) {
      onStartStarHopFromGuide(guide);
      return;
    }

    const a1 = guide.fromStar.ra * DEG2RAD;
    const d1 = guide.fromStar.dec * DEG2RAD;
    const a2 = guide.toRa * DEG2RAD;
    const d2 = guide.toDec * DEG2RAD;
    const mx = Math.cos(d1) * Math.cos(a1) + Math.cos(d2) * Math.cos(a2);
    const my = Math.cos(d1) * Math.sin(a1) + Math.cos(d2) * Math.sin(a2);
    const mz = Math.sin(d1) + Math.sin(d2);
    const len = Math.hypot(mx, my, mz) || 1;
    const midRaDeg = (((Math.atan2(my / len, mx / len) * RAD2DEG) + 360) % 360);
    const midDecDeg = Math.asin(Math.max(-1, Math.min(1, mz / len))) * RAD2DEG;
    onChangeOptics((p) => ({
      ...p,
      showStarHop: true,
      starHopAnchorStarId: guide.fromStar.id,
    }));
    onChangeView((p) => ({
      ...p,
      ra: ((midRaDeg / 15) % 24 + 24) % 24,
      dec: midDecDeg,
      fsz: Math.max(10, Math.min(95, guide.distanceDeg * 1.95)),
    }));
  };

  const focusAnchorStar = (guide: StarHopGuide) => {
    if (activeStarHopStartId) {
      onClearInteractiveStarHop?.();
    }
    onChangeOptics((p) => ({
      ...p,
      showStarHop: true,
      starHopAnchorStarId: guide.fromStar.id,
    }));
    onChangeView((p) => ({
      ...p,
      ra: ((guide.fromStar.ra / 15) % 24 + 24) % 24,
      dec: guide.fromStar.dec,
      fsz: Math.max(12, Math.min(60, Math.max(18, guide.distanceDeg * 2.4))),
    }));
  };

  const focusAllHopRoutes = () => {
    if (activeStarHopStartId) {
      onClearInteractiveStarHop?.();
    }
    onChangeOptics((p) => ({
      ...p,
      showStarHop: true,
      starHopAnchorStarId: null,
    }));
    const pts: Array<{ ra: number; dec: number }> = [
      { ra: selected.data.ra, dec: selected.data.dec },
      ...hopGuides.map((g) => ({ ra: g.fromStar.ra, dec: g.fromStar.dec })),
    ];
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const pt of pts) {
      const a = pt.ra * DEG2RAD;
      const d = pt.dec * DEG2RAD;
      sx += Math.cos(d) * Math.cos(a);
      sy += Math.cos(d) * Math.sin(a);
      sz += Math.sin(d);
    }
    const len = Math.hypot(sx, sy, sz) || 1;
    const midRaDeg = (((Math.atan2(sy / len, sx / len) * RAD2DEG) + 360) % 360);
    const midDecDeg = Math.asin(Math.max(-1, Math.min(1, sz / len))) * RAD2DEG;
    let maxRadiusDeg = 6;
    for (const pt of pts) {
      const d = angularDistanceDeg(midRaDeg, midDecDeg, pt.ra, pt.dec);
      if (d > maxRadiusDeg) maxRadiusDeg = d;
    }
    onChangeView((p) => ({
      ...p,
      ra: ((midRaDeg / 15) % 24 + 24) % 24,
      dec: midDecDeg,
      fsz: Math.max(16, Math.min(110, maxRadiusDeg * 2.45 + 6)),
    }));
  };

  const sessionEntry =
    effectiveDetailListId === '__tonight__'
      ? sessionPlan.find((e) => e.id === selected.data.id)
      : detailTargetList?.entries.find((e) => e.id === selected.data.id);

  // Collect ALL names & cross-catalog designations (Messier & Caldwell ALWAYS prioritized first)
  const objectNamesSummary = useMemo(() => {
    const names: string[] = [];
    const rawDesignations: string[] = [];
    const seenNames = new Set<string>();
    const seenDesigs = new Set<string>();

    const pushName = (raw?: string) => {
      const s = raw?.trim();
      if (!s) return;
      const key = s.toLowerCase().replace(/\s+/g, ' ');
      if (seenNames.has(key)) return;
      seenNames.add(key);
      names.push(s);
    };

    const pushDesig = (raw?: string) => {
      const formatted = formatCatalogCode(raw) || raw?.trim() || '';
      if (!formatted) return;
      const norm = normalizeCatalogToken(formatted);
      if (!norm || seenDesigs.has(norm)) return;
      seenDesigs.add(norm);
      rawDesignations.push(formatted);
    };

    let conAbbr = '';
    if (selected.kind === 'dso') {
      const dso = selected.data;
      conAbbr = dso.con || '';
      pushName(dso.koName);
      pushName(dso.name);

      const primaryCode = formatCatalogCode(dso.id) || dso.id;
      pushDesig(primaryCode);
      pushDesig(dso.altId);
      for (const sec of getSecondaryDesignations(primaryCode, dso.altId)) {
        pushDesig(sec);
      }

      // Cross-match Caldwell & all DSO catalogs (by token OR close coordinates) to pull every catalog number
      const collectBaseTokens = () =>
        new Set<string>(
          [dso.id, dso.altId, ...rawDesignations]
            .map((t) => normalizeCatalogToken(t))
            .filter(Boolean)
        );
      let baseTokens = collectBaseTokens();

      for (const c of catalogs.caldwell) {
        const cTokens = [
          normalizeCatalogToken(c.caldwellId),
          normalizeCatalogToken(c.id),
          normalizeCatalogToken(c.altId),
        ].filter(Boolean);
        const posMatch =
          Math.abs(c.dec - dso.dec) < 0.05 &&
          angularDistanceDeg(c.ra, c.dec, dso.ra, dso.dec) < 0.035;
        if (cTokens.some((t) => baseTokens.has(t)) || posMatch) {
          pushDesig(c.caldwellId);
          pushDesig(c.id);
          pushDesig(c.altId);
          for (const sec of getSecondaryDesignations(c.caldwellId, c.altId || c.id)) {
            pushDesig(sec);
          }
          pushName(c.koName);
          pushName(c.name);
        }
      }

      baseTokens = collectBaseTokens();
      for (const other of [
        ...catalogs.dsosBright,
        ...catalogs.darkNebulae,
        ...catalogs.dsosDeep,
      ]) {
        const oTokens = [
          normalizeCatalogToken(other.id),
          normalizeCatalogToken(other.altId),
        ].filter(Boolean);
        const tokenMatch = oTokens.some((t) => baseTokens.has(t));
        const posMatch =
          !tokenMatch &&
          Math.abs(other.dec - dso.dec) < 0.025 &&
          angularDistanceDeg(other.ra, other.dec, dso.ra, dso.dec) < 0.015;
        if (tokenMatch || posMatch) {
          pushDesig(other.id);
          pushDesig(other.altId);
          for (const sec of getSecondaryDesignations(other.id, other.altId)) {
            pushDesig(sec);
          }
          pushName(other.koName);
          pushName(other.name);
        }
      }

      // Second pass over EXTRA_KNOWN_ALIASES for any newly discovered Messier/Caldwell/NGC IDs
      for (const code of [...rawDesignations]) {
        for (const sec of getSecondaryDesignations(code)) {
          pushDesig(sec);
        }
      }
    } else if (selected.kind === 'star') {
      const st = selected.data;
      conAbbr = st.con || '';
      pushName(st.koName);
      pushName(st.name);
      pushDesig(st.bayer);
      pushDesig(st.flamsteed);

      let matchedHip = st.hip;
      if (st.hip) {
        pushDesig(`HIP ${st.hip}`);
        for (const extra of getStarExtraDesignations(st.hip)) {
          pushDesig(extra);
        }
      }
      if (st.gaiaId) pushDesig(`Gaia DR3 ${st.gaiaId}`);
      if (st.id && normalizeCatalogToken(st.id) !== normalizeCatalogToken(st.name)) {
        pushDesig(st.id);
      }

      // Cross-match bright star record (by HIP or close coordinates if picked from Gaia/deep layer)
      const matchBright = st.hip
        ? catalogs.brightStars.find((b) => b.hip === st.hip)
        : catalogs.brightStars.find(
            (b) =>
              Math.abs(b.dec - st.dec) < 0.015 &&
              angularDistanceDeg(b.ra, b.dec, st.ra, st.dec) < 0.008
          );
      if (matchBright) {
        if (!conAbbr && matchBright.con) conAbbr = matchBright.con;
        pushName(matchBright.koName);
        pushName(matchBright.name);
        pushDesig(matchBright.bayer);
        pushDesig(matchBright.flamsteed);
        if (matchBright.hip) {
          matchedHip = matchBright.hip;
          pushDesig(`HIP ${matchBright.hip}`);
          for (const extra of getStarExtraDesignations(matchBright.hip)) {
            pushDesig(extra);
          }
        }
      }

      // Cross-match deep Hipparcos record when picked from Gaia layer without HIP
      if (!matchedHip) {
        const matchDeep = catalogs.deepStars.find(
          (d) =>
            Math.abs(d.dec - st.dec) < 0.012 &&
            angularDistanceDeg(d.ra, d.dec, st.ra, st.dec) < 0.006
        );
        if (matchDeep) {
          if (!conAbbr && matchDeep.con) conAbbr = matchDeep.con;
          pushName(matchDeep.koName);
          pushName(matchDeep.name);
          pushDesig(matchDeep.bayer);
          pushDesig(matchDeep.flamsteed);
          if (matchDeep.hip) {
            pushDesig(`HIP ${matchDeep.hip}`);
            for (const extra of getStarExtraDesignations(matchDeep.hip)) {
              pushDesig(extra);
            }
          }
        }
      }

      // Cross-match loaded Gaia DR3 star at the same position
      if (!st.gaiaId && catalogs.gaiaStars.length > 0) {
        const matchGaia = catalogs.gaiaStars.find(
          (g) =>
            g.gaiaId &&
            Math.abs(g.dec - st.dec) < 0.01 &&
            angularDistanceDeg(g.ra, g.dec, st.ra, st.dec) < 0.005
        );
        if (matchGaia?.gaiaId) {
          pushDesig(`Gaia DR3 ${matchGaia.gaiaId}`);
        }
      }

      // Cross-match WDS double/multiple star record at the same position
      for (const dbl of catalogs.doubleStars) {
        if (
          Math.abs(dbl.dec - st.dec) < 0.03 &&
          angularDistanceDeg(dbl.ra, dbl.dec, st.ra, st.dec) < 0.015
        ) {
          if (!conAbbr && dbl.con) conAbbr = dbl.con;
          pushName(dbl.koName);
          pushName(dbl.name);
          pushDesig(dbl.bayer);
          pushDesig(dbl.disc);
          pushDesig(dbl.id);
          if (dbl.pairs) {
            for (const pair of dbl.pairs) {
              pushDesig(pair.disc);
            }
          }
        }
      }
    } else if (selected.kind === 'double') {
      const dbl = selected.data;
      conAbbr = dbl.con || '';
      pushName(dbl.koName);
      pushName(dbl.name);
      pushDesig(dbl.bayer);
      pushDesig(dbl.disc);
      pushDesig(dbl.id);
      if (dbl.pairs) {
        for (const pair of dbl.pairs) {
          pushDesig(pair.disc);
        }
      }

      // Cross-match bright star record at same position for HIP/HR/HD/SAO/Flamsteed/Bayer/proper names
      for (const st of catalogs.brightStars) {
        if (
          Math.abs(st.dec - dbl.dec) < 0.03 &&
          angularDistanceDeg(st.ra, st.dec, dbl.ra, dbl.dec) < 0.015
        ) {
          if (!conAbbr && st.con) conAbbr = st.con;
          pushName(st.koName);
          pushName(st.name);
          pushDesig(st.bayer);
          pushDesig(st.flamsteed);
          if (st.hip) {
            pushDesig(`HIP ${st.hip}`);
            for (const extra of getStarExtraDesignations(st.hip)) {
              pushDesig(extra);
            }
          }
          break;
        }
      }

      // Cross-match Gaia DR3 star if loaded
      if (catalogs.gaiaStars.length > 0) {
        const matchGaia = catalogs.gaiaStars.find(
          (g) =>
            g.gaiaId &&
            Math.abs(g.dec - dbl.dec) < 0.012 &&
            angularDistanceDeg(g.ra, g.dec, dbl.ra, dbl.dec) < 0.008
        );
        if (matchGaia?.gaiaId) {
          pushDesig(`Gaia DR3 ${matchGaia.gaiaId}`);
        }
      }
    } else {
      const pl = selected.data;
      pushName(pl.koName);
      pushName(pl.name);
      pushDesig(pl.id);
    }

    // Remove designations that duplicate a proper name verbatim, then sort with Messier & Caldwell ALWAYS first
    const designations = sortCatalogDesignations(
      rawDesignations.filter((d) => !seenNames.has(d.toLowerCase().replace(/\s+/g, ' ')))
    );

    let resolvedConAbbr = conAbbr;
    if (!resolvedConAbbr && catalogs.constellations.length > 0) {
      let nearestCon = '';
      let nearestDist = 15;
      const objRa = selected.data.ra;
      const objDec = selected.data.dec;
      for (const st of catalogs.brightStars) {
        if (!st.con) continue;
        const d = angularDistanceDeg(objRa, objDec, st.ra, st.dec);
        if (d < nearestDist) {
          nearestDist = d;
          nearestCon = st.con;
        }
      }
      for (const dso of catalogs.dsosBright) {
        if (!dso.con) continue;
        const d = angularDistanceDeg(objRa, objDec, dso.ra, dso.dec);
        if (d < nearestDist) {
          nearestDist = d;
          nearestCon = dso.con;
        }
      }
      if (!nearestCon) {
        let bestConDist = Infinity;
        for (const c of catalogs.constellations) {
          const d = angularDistanceDeg(objRa, objDec, c.ra, c.dec);
          if (d < bestConDist) {
            bestConDist = d;
            nearestCon = c.abbr;
          }
        }
      }
      resolvedConAbbr = nearestCon;
    }

    const constellation = resolvedConAbbr
      ? catalogs.constellations.find(
          (c) => c.abbr.toLowerCase() === resolvedConAbbr.toLowerCase()
        )
      : undefined;
    const iauConstellationName = constellation
      ? IAU_CONSTELLATION_NAMES[constellation.abbr.toLowerCase()] || constellation.name
      : '';
    const conLabel = constellation
      ? formatConstellationDisplayName(
          {
            koName: constellation.koName,
            name: iauConstellationName || constellation.name,
            abbr: constellation.abbr,
          },
          nameLanguage,
          true
        )
      : resolvedConAbbr;

    const topFallbackCode =
      designations[0] ||
      (selected.kind === 'dso'
        ? formatCatalogCode(selected.data.id) || selected.data.id
        : selected.kind === 'planet'
        ? selected.data.id
        : selected.kind === 'double'
        ? selected.data.bayer || selected.data.disc
        : selected.data.bayer || selected.data.id);

    const primaryTitle = formatObjectDisplayName(
      names[0] && /[가-힣]/.test(names[0]) ? names[0] : selected.data.koName,
      names.find((n) => !/[가-힣]/.test(n)) || selected.data.name,
      topFallbackCode,
      nameLanguage
    );

    // Header designation summary: Messier / Caldwell always first, alongside secondary NGC/IC/HD/HIP numbers
    const headerDesignations = designations.slice(0, 3);

    const allLabels: string[] = [];
    const seenAll = new Set<string>();
    const pushAllLabel = (item: string) => {
      const k = item.toLowerCase().replace(/\s+/g, ' ');
      if (!seenAll.has(k)) {
        seenAll.add(k);
        allLabels.push(item);
      }
    };
    // Put sorted catalog designations FIRST (Messier -> Caldwell -> NGC -> IC -> Bayer (+ expanded forms) -> Flamsteed -> HR -> HD -> HIP...), then alternate names
    for (const item of designations) {
      pushAllLabel(item);
      for (const expanded of getBayerExpandedNames(item)) {
        pushAllLabel(expanded);
      }
      for (const expanded of getFlamsteedExpandedNames(item)) {
        pushAllLabel(expanded);
      }
    }
    for (const item of names) {
      pushAllLabel(item);
      for (const expanded of getBayerExpandedNames(item)) {
        pushAllLabel(expanded);
      }
      for (const expanded of getFlamsteedExpandedNames(item)) {
        pushAllLabel(expanded);
      }
    }

    return {
      primaryTitle,
      names,
      designations,
      headerDesignations,
      allLabels,
      conLabel,
    };
  }, [
    selected,
    catalogs.caldwell,
    catalogs.dsosBright,
    catalogs.dsosDeep,
    catalogs.darkNebulae,
    catalogs.brightStars,
    catalogs.deepStars,
    catalogs.gaiaStars,
    catalogs.doubleStars,
    catalogs.constellations,
    nameLanguage,
  ]);

  // Compact SVG polyline for 24h altitude curve (-10°..+90° clamped) with full-height sky-phase background
  const svgW = 230;
  const svgH = 88;
  const plotTop = 14;
  const plotBottom = svgH - 2;
  const plotH = plotBottom - plotTop;
  const offsetToX = (offsetHours: number) => ((offsetHours + 12) / 24) * svgW;
  const altToY = (alt: number) => {
    const clamped = Math.max(-10, Math.min(90, alt));
    return plotTop + ((90 - clamped) / 100) * plotH;
  };
  const horizonY = altToY(0);
  const optimalY = altToY(30);
  const alt60Y = altToY(60);
  const altCurve = altProfile.points;
  const curvePoints = altCurve
    .map((pt) => `${offsetToX(pt.offsetHours).toFixed(1)},${altToY(pt.altDeg).toFixed(1)}`)
    .join(' ');
  const nowPoint = altCurve.find((p) => Math.abs(p.offsetHours) < 1e-6);
  const nowX = offsetToX(0);
  const nowY = nowPoint ? altToY(nowPoint.altDeg) : horizonY;
  const maxAlt = altProfile.maxAlt;
  const centerDateTimeLabel = (() => {
    const d = new Date(obsTimeMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  })();

  const strokeColor =
    theme === 'red' ? '#EF4444' : theme === 'white' ? '#2563EB' : '#06B6D4';
  const riseColor =
    theme === 'red' ? '#FECACA' : theme === 'white' ? '#047857' : '#34D399';
  const setColor =
    theme === 'red' ? '#F87171' : theme === 'white' ? '#B45309' : '#FBBF24';
  const labelHaloColor =
    theme === 'white'
      ? 'rgba(255,255,255,0.92)'
      : theme === 'red'
      ? 'rgba(18,3,3,0.92)'
      : 'rgba(10,16,28,0.92)';
  const dayBarFill =
    theme === 'red'
      ? 'rgba(185, 28, 28, 0.34)'
      : theme === 'white'
      ? 'rgba(125, 211, 252, 0.36)'
      : 'rgba(56, 189, 248, 0.24)';
  const twilightBarFill =
    theme === 'red'
      ? 'rgba(127, 29, 29, 0.26)'
      : theme === 'white'
      ? 'rgba(148, 163, 184, 0.30)'
      : 'rgba(99, 102, 241, 0.22)';
  const nightBarFill =
    theme === 'red'
      ? 'rgba(10, 1, 1, 0.78)'
      : theme === 'white'
      ? 'rgba(15, 23, 42, 0.22)'
      : 'rgba(2, 6, 23, 0.72)';
  const clampLabelX = (x: number) => Math.max(24, Math.min(svgW - 24, x));

  const targetMeta = getSelectedObjectMeta(selected);
  const objectLogs = observationLogStore.logs.filter(
    (l) => l.objectId === targetMeta.objectId
  );
  const explicitStatus = observationLogStore.observedMap[targetMeta.objectId];
  const isObserved = explicitStatus
    ? explicitStatus.observed
    : objectLogs.length > 0 || Boolean(sessionEntry?.observed);
  const activeEquipSummary = buildActiveEquipmentSummary(equipmentLocker, optics);

  const openNewDetailLog = () => {
    setDetailLogDraft({
      id: null,
      observedAtLocal: toDateTimeLocalValue(obsTimeMs),
      location: observer.name.trim(),
      equipment: activeEquipSummary,
      seeing: '',
      rating: 0,
      notes: '',
    });
  };

  const openEditDetailLog = (log: ObservationLogEntry) => {
    setDetailLogDraft({
      id: log.id,
      observedAtLocal: toDateTimeLocalValue(log.observedAt),
      location: log.location,
      equipment: log.equipment,
      seeing: log.seeing ?? '',
      rating: log.rating ?? 0,
      notes: log.notes,
    });
  };

  const handleSaveDetailLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailLogDraft) return;
    const now = Date.now();
    const existing = detailLogDraft.id
      ? observationLogStore.logs.find((l) => l.id === detailLogDraft.id)
      : undefined;
    const entry: ObservationLogEntry = {
      id: existing?.id ?? `obslog_${now}_${Math.random().toString(36).slice(2, 7)}`,
      objectId: targetMeta.objectId,
      objectKind: targetMeta.objectKind,
      objectName: targetMeta.objectName,
      constellation: targetMeta.constellation,
      raDeg: targetMeta.raDeg,
      decDeg: targetMeta.decDeg,
      observedAt: fromDateTimeLocalValue(detailLogDraft.observedAtLocal, obsTimeMs),
      location: detailLogDraft.location.trim(),
      equipment: detailLogDraft.equipment.trim(),
      seeing: detailLogDraft.seeing,
      transparency: existing?.transparency ?? '',
      rating: detailLogDraft.rating > 0 ? detailLogDraft.rating : undefined,
      notes: detailLogDraft.notes.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    onSaveObservationLog(entry);
    setDetailLogDraft(null);
  };

  return (
    <section
      ref={infoDrag.panelRef}
      aria-label="천체 정보"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={`no-print absolute z-20 top-14 ${
        hasPlanetSimulator && planetSimTab === 'simulator' ? 'w-[376px]' : 'w-[286px]'
      } max-w-[calc(100vw-24px)] max-h-[calc(100%-68px)] border shadow-2xl backdrop-blur-md flex flex-col overflow-hidden transition-[left,right,width] duration-200 ${ui.panel}`}
      style={{
        ...(dockSide === 'left'
          ? { left: `${leftDrawerOpen ? 282 : 12}px` }
          : { right: `${(rightDrawerOpen ? 292 : 0) + (asterismMode ? 84 : 12)}px` }),
        borderRadius: '8px',
        ...infoDrag.transformStyle,
      }}
    >
      {/* Window Header (drag handle) */}
      <div
        {...infoDrag.handleProps}
        title={infoDrag.handleTitle}
        className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-b shrink-0 ${ui.divider}`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Target className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
          <span className={`text-[11px] font-semibold tracking-[-0.04em] truncate ${ui.textPrimary}`}>
            천체 정보
          </span>
          <div className="flex items-center gap-0.5 ml-1 shrink-0" role="group" aria-label="천체 정보 표시 위치">
            <button
              type="button"
              onClick={() => onChangeDockSide('left')}
              title="천체 정보를 왼쪽에 표시"
              aria-label="왼쪽에 표시"
              aria-pressed={dockSide === 'left'}
              className={`p-0.5 border transition-colors ${
                dockSide === 'left' ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onChangeDockSide('right')}
              title="천체 정보를 오른쪽에 표시"
              aria-label="오른쪽에 표시"
              aria-pressed={dockSide === 'right'}
              className={`p-0.5 border transition-colors ${
                dockSide === 'right' ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="천체 정보 닫기"
          aria-label="천체 정보 닫기"
          className={`p-1 border transition-colors shrink-0 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Dedicated Planet Simulator Tabs (Mercury / Venus / Mars / Jupiter / Saturn) */}
      {hasPlanetSimulator && (
        <div
          role="tablist"
          aria-label={planetSimMeta.tabAria}
          className={`grid grid-cols-2 gap-1 px-2 py-1.5 border-b shrink-0 ${ui.divider} ${ui.panelMuted}`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={planetSimTab === 'info'}
            onClick={() => setPlanetSimTab('info')}
            className={`py-1 px-2 border text-[10.5px] font-semibold tracking-[-0.04em] whitespace-nowrap transition-colors cursor-pointer ${
              planetSimTab === 'info' ? ui.buttonActive : ui.buttonIdle
            }`}
            style={{ borderRadius: '5px' }}
          >
            기본 정보
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={planetSimTab === 'simulator'}
            onClick={() => setPlanetSimTab('simulator')}
            className={`py-1 px-2 border text-[10.5px] font-semibold tracking-[-0.04em] whitespace-nowrap transition-colors cursor-pointer ${
              planetSimTab === 'simulator' ? ui.buttonActive : ui.buttonIdle
            }`}
            style={{ borderRadius: '5px' }}
          >
            {planetSimMeta.tabLabel}
          </button>
        </div>
      )}

      {/* Scrollable Detail Body */}
      <div className="flex-1 min-h-0 overflow-y-auto astro-scroll p-2.5 text-[11px] space-y-3">
        {hasPlanetSimulator && planetSimTab === 'simulator' ? (
          isJupiterSelected ? (
            <JupiterSimulatorPanel
              chartTimestampMs={obsTimeMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              theme={theme}
              expanded={false}
              onToggleExpanded={() => setPlanetSimExpanded(true)}
              onApplyToChartTime={onScrubTime}
            />
          ) : isSaturnSelected ? (
            <SaturnSimulatorPanel
              chartTimestampMs={obsTimeMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              theme={theme}
              expanded={false}
              onToggleExpanded={() => setPlanetSimExpanded(true)}
              onApplyToChartTime={onScrubTime}
            />
          ) : isMarsSelected ? (
            <MarsSimulatorPanel
              chartTimestampMs={obsTimeMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              theme={theme}
              expanded={false}
              onToggleExpanded={() => setPlanetSimExpanded(true)}
              onApplyToChartTime={onScrubTime}
            />
          ) : isMercurySelected || isVenusSelected ? (
            <InferiorPlanetSimulatorPanel
              key={isMercurySelected ? 'Mercury' : 'Venus'}
              planetId={isMercurySelected ? 'Mercury' : 'Venus'}
              chartTimestampMs={obsTimeMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              theme={theme}
              expanded={false}
              onToggleExpanded={() => setPlanetSimExpanded(true)}
              onApplyToChartTime={onScrubTime}
            />
          ) : isUranusSelected || isNeptuneSelected ? (
            <IceGiantSimulatorPanel
              key={isUranusSelected ? 'Uranus' : 'Neptune'}
              planetId={isUranusSelected ? 'Uranus' : 'Neptune'}
              chartTimestampMs={obsTimeMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              catalogs={catalogs}
              theme={theme}
              expanded={false}
              onToggleExpanded={() => setPlanetSimExpanded(true)}
              onApplyToChartTime={onScrubTime}
            />
          ) : isAsteroidOrDwarfSelected && selected.kind === 'planet' ? (
            <AsteroidSimulatorPanel
              key={selected.data.id}
              body={selected.data}
              chartTimestampMs={obsTimeMs}
              catalogs={catalogs}
              theme={theme}
              expanded={false}
              onToggleExpanded={() => setPlanetSimExpanded(true)}
              onApplyToChartTime={onScrubTime}
            />
          ) : isCometSelected && selected.kind === 'planet' ? (
            <CometSimulatorPanel
              key={selected.data.id}
              body={selected.data}
              chartTimestampMs={obsTimeMs}
              observerLatDeg={observer.lat}
              observerLonDeg={observer.lon}
              catalogs={catalogs}
              theme={theme}
              expanded={false}
              onToggleExpanded={() => setPlanetSimExpanded(true)}
              onApplyToChartTime={onScrubTime}
            />
          ) : null
        ) : (
          <>
        {/* Title, Classification, DSO Thumbnail & All Alternate Names / Catalog Designations */}
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              {objectNamesSummary.conLabel && (
                <div className={`text-[10px] tracking-[-0.03em] leading-snug break-words ${ui.textMuted}`}>
                  {objectNamesSummary.conLabel}
                </div>
              )}
              <h2
                className={`text-[15px] font-semibold leading-tight tracking-[-0.04em] break-keep ${ui.textPrimary}`}
              >
                {objectNamesSummary.primaryTitle}
              </h2>
              <div className={`text-[10.5px] tracking-[-0.04em] truncate ${ui.textSecondary}`}>
                {selected.kind === 'dso'
                  ? getDsoTypeLabel(selected.data.type)
                  : selected.kind === 'planet'
                  ? selected.data.category
                  : selected.kind === 'double'
                  ? selected.data.isMultiple
                    ? `다중성 (Multiple Star · ${selected.data.compCount}구성성)`
                    : '이중성 (Double Star · 2구성성)'
                  : selected.data.supernova
                  ? `초신성 (Supernova${
                      selected.data.supernova.snType &&
                      selected.data.supernova.snType.toLowerCase() !== 'unk'
                        ? ` · Type ${selected.data.supernova.snType}`
                        : ''
                    })`
                  : selected.data.gaiaId
                  ? 'Gaia DR3 항성 (ESA Gaia DR3)'
                  : '항성 (Fixed Star)'}
              </div>
            </div>

            {dsoPhotoPreview && dsoPhotoStatus !== 'error' && (
              <button
                type="button"
                onClick={() => setDsoPhotoModalOpen(true)}
                title={`${objectNamesSummary.primaryTitle} DSS2 실사 사진 확대 보기 (시야 ${
                  dsoPhotoPreview.fovArcmin >= 60
                    ? `${(dsoPhotoPreview.fovArcmin / 60).toFixed(1)}°`
                    : `${dsoPhotoPreview.fovArcmin.toFixed(0)}′`
                })`}
                aria-label={`${objectNamesSummary.primaryTitle} 사진 확대 보기`}
                className={`relative w-[76px] h-[76px] shrink-0 overflow-hidden border transition-transform hover:scale-[1.03] cursor-pointer group ${ui.border} ${
                  theme === 'white' ? 'bg-slate-900' : 'bg-black'
                }`}
                style={{ borderRadius: '6px' }}
              >
                {dsoPhotoStatus === 'loading' && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Loader2 className={`w-3.5 h-3.5 animate-spin ${ui.textMuted}`} />
                  </div>
                )}
                <img
                  key={dsoPhotoPreview.thumbUrl}
                  src={dsoPhotoPreview.thumbUrl}
                  alt={objectNamesSummary.primaryTitle}
                  loading="eager"
                  onLoad={() => setDsoPhotoStatus('loaded')}
                  onError={() => setDsoPhotoStatus('error')}
                  className={`w-full h-full object-cover transition-opacity duration-200 ${
                    dsoPhotoStatus === 'loaded' ? 'opacity-100' : 'opacity-0'
                  } ${
                    theme === 'red'
                      ? 'grayscale sepia hue-rotate-[-50deg] saturate-[3.5] brightness-75'
                      : ''
                  }`}
                />
                {dsoPhotoStatus === 'loaded' && (
                  <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-black/65 text-[8px] font-mono text-white/80 leading-tight opacity-85 group-hover:opacity-100">
                    DSS2
                  </span>
                )}
              </button>
            )}
          </div>
          {objectNamesSummary.allLabels.length > 0 && (
            <div className="pt-1 flex flex-wrap gap-1">
              {objectNamesSummary.allLabels.map((lbl) => {
                const prio = getCatalogDesignationPriority(lbl);
                const isMessierOrCaldwell = prio === 0 || prio === 1;
                return (
                  <span
                    key={lbl}
                    className={`px-1.5 py-0.5 border font-mono text-[9.5px] leading-tight tracking-[-0.03em] break-words ${
                      isMessierOrCaldwell
                        ? `${ui.buttonActive} font-semibold`
                        : `${ui.border} ${ui.panelMuted} ${ui.textSecondary}`
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    {lbl}
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* Action Icon Row: 시야중심 | 목록추가 | 망원경제어 | 궤적그리기 | 공유(맨 오른쪽) */}
        {(() => {
          const isPlanet = selected.kind === 'planet';
          const trailStartMs = isPlanet ? solarTrails[selected.data.id] : undefined;
          const isTrailActive = trailStartMs !== undefined;
          const activeTrailCount = Object.keys(solarTrails).length;
          const rangeText = isPlanet
            ? (() => {
                const baseMs = isTrailActive ? trailStartMs : Date.now();
                const d0 = new Date(baseMs);
                const d10 = new Date(baseMs + 10 * 86400000);
                return `${d0.getMonth() + 1}/${d0.getDate()}~${d10.getMonth() + 1}/${d10.getDate()}`;
              })()
            : '';

          return (
            <>
              <div className="flex items-center gap-1" role="toolbar" aria-label="천체 빠른 동작">
                {/* 1. 시야 중심 */}
                <button
                  type="button"
                  onClick={onToggleCenterLock}
                  title={
                    centerLocked
                      ? '시야 중심 추적 중 (클릭 또는 하늘 배경 클릭 시 해제)'
                      : '시야 중심 고정 (시간 가속 시 자동 추적)'
                  }
                  aria-label="시야 중심"
                  aria-pressed={centerLocked}
                  className={`flex-1 h-8 border flex items-center justify-center cursor-pointer transition-colors ${
                    centerLocked ? ui.buttonActive : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '5px' }}
                >
                  <Crosshair className="w-4 h-4 shrink-0" />
                </button>

                {/* 2. 목록 추가 / 저장됨 */}
                <button
                  type="button"
                  onClick={() => onToggleSessionItem(selected, effectiveDetailListId)}
                  title={
                    sessionEntry
                      ? `‘${
                          effectiveDetailListId === '__tonight__'
                            ? '오늘 밤 관측목록'
                            : detailTargetList?.name ?? '관측 목록'
                        }’에서 제거`
                      : `‘${
                          effectiveDetailListId === '__tonight__'
                            ? '오늘 밤 관측목록'
                            : detailTargetList?.name ?? '관측 목록'
                        }’에 추가`
                  }
                  aria-label={sessionEntry ? '관측 목록에서 제거' : '관측 목록 추가'}
                  aria-pressed={Boolean(sessionEntry)}
                  className={`flex-1 h-8 border flex items-center justify-center cursor-pointer transition-colors ${
                    sessionEntry ? ui.buttonActive : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '5px' }}
                >
                  {sessionEntry ? (
                    <BookmarkCheck className="w-4 h-4 shrink-0" />
                  ) : (
                    <BookmarkPlus className="w-4 h-4 shrink-0" />
                  )}
                </button>

                {/* 3. DWARF 망원경 제어 / GoTo */}
                {(onSendToDwarf || onOpenDwarfModal) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (dwarfConnected && onSendToDwarf) {
                        onSendToDwarf(selected);
                      } else if (onOpenDwarfModal) {
                        onOpenDwarfModal();
                      }
                    }}
                    title={
                      dwarfConnected && onSendToDwarf
                        ? '연결된 DWARF 망원경으로 현재 천체 GoTo 전송'
                        : 'DWARF 망원경 제어 · GoTo'
                    }
                    aria-label={
                      dwarfConnected && onSendToDwarf
                        ? 'DWARF 망원경 GoTo 전송'
                        : 'DWARF 망원경 제어'
                    }
                    className={`flex-1 h-8 border flex items-center justify-center cursor-pointer transition-colors ${
                      dwarfConnected ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '5px' }}
                  >
                    <Telescope className="w-4 h-4 shrink-0" />
                  </button>
                )}

                {/* 4. 궤적 그리기 (태양계 천체) */}
                {isPlanet && (
                  <button
                    type="button"
                    onClick={() => onToggleSolarTrail(selected.data.id)}
                    title={
                      isTrailActive
                        ? `궤적 표시 중 (10일 · ${rangeText}) — 클릭하여 숨기기`
                        : `궤적 그리기 (10일 · ${rangeText})`
                    }
                    aria-label={isTrailActive ? '궤적 숨기기' : '궤적 그리기'}
                    aria-pressed={isTrailActive}
                    className={`flex-1 h-8 border flex items-center justify-center cursor-pointer transition-colors ${
                      isTrailActive ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '5px' }}
                  >
                    <Route className="w-4 h-4 shrink-0" />
                  </button>
                )}

                {/* 5. 공유 (맨 오른쪽) */}
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  title="공유 — 천체 정보를 텍스트 카드 또는 PNG 이미지로 공유·저장"
                  aria-label="천체 정보 공유"
                  aria-pressed={shareOpen}
                  className={`flex-1 h-8 border flex items-center justify-center cursor-pointer transition-colors ${
                    shareOpen ? ui.buttonActive : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '5px' }}
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                </button>
              </div>

              {/* Target Observing List Category Selector (Tonight vs Managed Lists) */}
              {observingLists.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-[10px] tracking-[-0.05em] whitespace-nowrap shrink-0 ${ui.textMuted}`}
                  >
                    대상 목록
                  </span>
                  <select
                    value={effectiveDetailListId}
                    onChange={(e) => setDetailTargetListId(e.target.value)}
                    aria-label="대상을 담을 관측 목록 선택"
                    className={`flex-1 min-w-0 px-1.5 py-1 border text-[10px] truncate ${ui.input}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <option value="__tonight__">
                      ★ 오늘 밤 관측목록 ({sessionPlan.length})
                      {sessionPlan.some((e) => e.id === selected.data.id) ? ' ✓' : ''}
                    </option>
                    {observingLists.map((list) => {
                      const hasItem = list.entries.some((e) => e.id === selected.data.id);
                      const isTonight = list.id === tonightListId;
                      return (
                        <option key={list.id} value={list.id}>
                          {isTonight ? '[오늘관측] ' : ''}
                          {list.name} ({list.entries.length})
                          {hasItem ? ' ✓' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {/* Active Solar Trail Indicator & Clear-All Strip (only shown when trails are active) */}
              {isPlanet && activeTrailCount > 0 && (
                <div className="flex items-center justify-between gap-1.5 text-[10px]">
                  <span className={`truncate ${ui.textMuted}`}>
                    {isTrailActive
                      ? `궤적 표시 중 (10일 · ${rangeText})`
                      : `표시 중인 행성 궤적 ${activeTrailCount}개`}
                  </span>
                  <button
                    type="button"
                    onClick={onClearSolarTrails}
                    title="표시된 모든 궤적 지우기"
                    className={`px-2 py-0.5 border text-[10px] tracking-[-0.05em] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    궤적 지우기
                  </button>
                </div>
              )}
            </>
          );
        })()}

        {/* Moon Dedicated Tools: Lunar 100 Challenge & Lunar Explorer */}
        {selected.kind === 'planet' && selected.data.id === 'Moon' && onOpenLunarTool && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onOpenLunarTool('luna100')}
              title="루나 100 챌린지 창 열기 (성도 중앙)"
              className={`py-1.5 px-2 border text-[10.5px] tracking-[-0.04em] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${ui.buttonActive}`}
              style={{ borderRadius: '5px' }}
            >
              <Trophy className="w-3.5 h-3.5 shrink-0" />
              <span>루나 100 챌린지</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenLunarTool('lunarexplorer')}
              title="달 지형 탐색 (2D/3D 달 지도) 창 열기 (성도 중앙)"
              className={`py-1.5 px-2 border text-[10.5px] tracking-[-0.04em] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${ui.buttonIdle}`}
              style={{ borderRadius: '5px' }}
            >
              <MapIcon className="w-3.5 h-3.5 shrink-0" />
              <span>달 지형 탐색</span>
            </button>
          </div>
        )}

        {/* Precision Telemetry Grid */}
        {(() => {
          const altAzText = `${selectedAltAz.altDeg.toFixed(1)}° / ${selectedAltAz.azDeg.toFixed(0)}° (${getCompassDirection(selectedAltAz.azDeg, nameLanguage)})`;
          const telemetryItems: TelemetryRowItem[] = [
            {
              key: 'ra',
              icon: 'ra',
              label: '적경 RA',
              value: formatRA(selected.data.ra),
              valueTitle: formatRA(selected.data.ra),
            },
            {
              key: 'dec',
              icon: 'dec',
              label: '적위 Dec',
              value: formatDec(selected.data.dec),
              valueTitle: formatDec(selected.data.dec),
            },
            {
              key: 'altaz',
              icon: 'altaz',
              label: '고도 / 방위',
              value: altAzText,
              valueTitle: altAzText,
            },
            {
              key: 'mag',
              icon: 'mag',
              label:
                selected.kind === 'star' && selected.data.gaiaId
                  ? 'Gaia G 등급'
                  : '겉보기 등급',
              value: `${selected.data.mag.toFixed(2)}m`,
              valueTitle: `${selected.data.mag.toFixed(2)}m`,
              magValue: selected.data.mag,
            },
          ];

          if (selected.kind === 'dso') {
            const sizeText = `${selected.data.majAx.toFixed(1)}′×${selected.data.minAx.toFixed(1)}′ / ${selected.data.pa}°`;
            telemetryItems.push({
              key: 'size',
              icon: 'size',
              label: '시직경 / PA',
              value: sizeText,
              valueTitle: sizeText,
            });
          } else if (selected.kind === 'planet') {
            const distText =
              selected.data.id === 'Moon'
                ? `${Math.round(selected.data.distAu * 149597870.7).toLocaleString()} km`
                : `${selected.data.distAu.toFixed(3)} AU`;
            telemetryItems.push({
              key: 'distance',
              icon: 'distance',
              label: '지구 거리',
              value: distText,
              valueTitle: distText,
            });

            const phaseText = `${selected.data.phasePct}% / ${selected.data.elongationDeg.toFixed(1)}°`;
            const isNearSunComet =
              selected.data.group === 'comet' && selected.data.elongationDeg < 20;
            telemetryItems.push({
              key: 'phase',
              icon: 'phase',
              label: '위상 / 이각',
              valueTitle: isNearSunComet ? `태양근접 · ${phaseText}` : phaseText,
              phasePct: selected.data.phasePct,
              value: isNearSunComet ? (
                <span className="inline-flex items-center gap-1 min-w-0">
                  <span className="truncate">{phaseText}</span>
                  <span
                    className={`font-sans text-[9px] font-semibold shrink-0 ${
                      theme === 'white'
                        ? 'text-amber-700'
                        : theme === 'red'
                        ? 'text-red-300'
                        : 'text-amber-300'
                    }`}
                  >
                    · 태양근접
                  </span>
                </span>
              ) : (
                phaseText
              ),
            });

            if (selected.data.group === 'comet') {
              if (selected.data.helioDistAu !== undefined) {
                const helioText = `${selected.data.helioDistAu.toFixed(3)} AU`;
                telemetryItems.push({
                  key: 'sunDist',
                  icon: 'sunDist',
                  label: '태양 거리 (r)',
                  value: helioText,
                  valueTitle: helioText,
                });
              }
              if (selected.data.perihelionIso) {
                telemetryItems.push({
                  key: 'perihelion',
                  icon: 'perihelion',
                  label: '근일점 통과',
                  value: selected.data.perihelionIso,
                  valueTitle: selected.data.perihelionIso,
                });
              }
              if (selected.data.eccentricity !== undefined) {
                const eccText = `e=${selected.data.eccentricity.toFixed(4)}${
                  selected.data.cometVector
                    ? ` / ${selected.data.cometVector.ionTailPaDeg.toFixed(0)}°·${selected.data.cometVector.dustTailPaDeg.toFixed(0)}°`
                    : selected.data.tailPaDeg !== undefined
                    ? ` / PA ${selected.data.tailPaDeg.toFixed(0)}°`
                    : ''
                }`;
                telemetryItems.push({
                  key: 'ecc',
                  icon: 'comet',
                  label: '이심률 / 꼬리',
                  value: eccText,
                  valueTitle: eccText,
                });
              }
              if (selected.data.cometVector) {
                const comaText = `Ø${(selected.data.cometVector.comaRadiusArcmin * 2).toFixed(1)}′ / ${selected.data.cometVector.ionTailLengthDeg.toFixed(2)}° (${Math.round(selected.data.cometVector.foreshortening * 100)}%)`;
                telemetryItems.push({
                  key: 'coma',
                  icon: 'comet',
                  label: '코마 / 꼬리',
                  value: comaText,
                  valueTitle: `Ø${(selected.data.cometVector.comaRadiusArcmin * 2).toFixed(1)}′ · 꼬리 ${selected.data.cometVector.ionTailLengthDeg.toFixed(2)}° (sinψ ${Math.round(selected.data.cometVector.foreshortening * 100)}%)`,
                });
              }
            }

            if (selectedPlanetPhys) {
              const axisText = selectedPlanetPhys.hasRings
                ? `${selectedPlanetPhys.ringTiltDeg >= 0 ? '+' : ''}${selectedPlanetPhys.ringTiltDeg.toFixed(1)}° / PA ${selectedPlanetPhys.northPolePaDeg.toFixed(0)}°`
                : `PA ${selectedPlanetPhys.northPolePaDeg.toFixed(0)}° / ${selectedPlanetPhys.subEarthLatDeg >= 0 ? '+' : ''}${selectedPlanetPhys.subEarthLatDeg.toFixed(1)}°`;
              telemetryItems.push({
                key: 'axis',
                icon: 'axis',
                label: selectedPlanetPhys.hasRings ? '고리 / 자전축' : '자전축 PA / B',
                value: axisText,
                valueTitle: axisText,
              });
            }
          } else if (selected.kind === 'double') {
            const pairText = `${selected.data.mag1.toFixed(2)}m / ${selected.data.mag2.toFixed(2)}m (Δ${Math.abs(selected.data.mag2 - selected.data.mag1).toFixed(1)})`;
            telemetryItems.push({
              key: 'doubleMag',
              icon: 'double',
              label: '주성 / 동반성',
              value: pairText,
              valueTitle: pairText,
            });
            const sepText = `${selected.data.sep.toFixed(1)}″ / ${selected.data.pa}° (${selected.data.lastYear})`;
            telemetryItems.push({
              key: 'doubleSep',
              icon: 'sep',
              label: '이격각 / PA',
              value: sepText,
              valueTitle: sepText,
            });
            if (selected.data.spec) {
              telemetryItems.push({
                key: 'doubleSpec',
                icon: 'spectral',
                label: '분광형',
                value: selected.data.spec,
                valueTitle: selected.data.spec,
              });
            }
          } else if (selected.data.supernova) {
            telemetryItems.push({
              key: 'snCatalog',
              icon: 'catalog',
              label: '카탈로그 출처',
              value: 'Latest Supernovae (Rochester)',
              valueTitle: 'Latest Supernovae (Rochester)',
            });
          } else {
            const bv = selected.data.bv;
            const spec =
              bv < -0.25
                ? 'O형'
                : bv < 0.0
                ? 'B형'
                : bv < 0.3
                ? 'A형'
                : bv < 0.58
                ? 'F형'
                : bv < 0.82
                ? 'G형'
                : bv < 1.4
                ? 'K형'
                : 'M형';
            const teffK = Math.round(
              4600 *
                (1 / (0.92 * Math.max(-0.4, bv) + 1.7) +
                  1 / (0.92 * Math.max(-0.4, bv) + 0.62))
            );
            const bvStr = `${bv >= 0 ? '+' : ''}${bv.toFixed(2)}`;
            const spectralText = `${bvStr} / ${spec} (~${teffK.toLocaleString()} K)`;
            telemetryItems.push({
              key: 'spectral',
              icon: 'spectral',
              label: '색지수 / 분광',
              value: spectralText,
              valueTitle: spectralText,
              bvValue: bv,
            });

            if (selected.data.gaiaId) {
              telemetryItems.push({
                key: 'gaiaId',
                icon: 'catalog',
                label: 'Gaia ID',
                value: selected.data.gaiaId,
                valueTitle: `Gaia Source ID: ${selected.data.gaiaId}`,
                selectAll: true,
              });
            }

            const catalogText = selected.data.gaiaId
              ? catalogs.localStarCount > 0 && isMagCoveredByLocalCatalog(selected.data.mag)
                ? '로컬 별목록 · Gaia DR3'
                : 'ESA Gaia DR3 (실시간)'
              : selected.data.hip
              ? catalogs.localStarCount > 0 &&
                selected.data.mag > 8.0 &&
                isMagCoveredByLocalCatalog(selected.data.mag)
                ? `로컬 별목록 · HIP ${selected.data.hip}`
                : `Hipparcos (HIP ${selected.data.hip})`
              : selected.data.id;
            telemetryItems.push({
              key: 'catalog',
              icon: 'catalog',
              label: '카탈로그 출처',
              value: catalogText,
              valueTitle: catalogText,
            });
          }

          return <CelestialTelemetryGrid items={telemetryItems} theme={theme} />;
        })()}

        {/* Live Supernova Observation Info (Rochester Astronomy) */}
        {selected.kind === 'star' &&
          selected.data.supernova &&
          (() => {
            const sn = selected.data.supernova;
            const hasHost =
              Boolean(sn.hostGalaxy) &&
              sn.hostGalaxy.toLowerCase() !== 'none' &&
              sn.hostGalaxy.toLowerCase() !== 'anonymous' &&
              sn.hostGalaxy.toLowerCase() !== 'anonymous galaxy';
            const hostDsoMatch = sn.hostDsoId
              ? catalogs.dsosBright.find((d) => d.id === sn.hostDsoId) ??
                catalogs.dsosDeep.find((d) => d.id === sn.hostDsoId) ??
                null
              : null;
            const DockBackArrowIcon = dockSide === 'left' ? ArrowLeftToLine : ArrowRightToLine;
            const snTypeInfo = getSupernovaTypeDescriptionKo(sn.snType);
            const snDist = formatSupernovaDistanceFromZ(sn.redshift);
            const detail = snDetailState.snId === sn.snId ? snDetailState.data : null;
            const totalObsCount = detail?.summary.totalObservations ?? 0;

            const renderSupernovaBody = (expanded: boolean) => {
              const latestMag = detail?.summary.latestMag ?? selected.data.mag;
              const latestDate = detail?.summary.latestDate ?? sn.lastObsDate ?? null;
              const latestFilter = detail?.summary.latestFilter ?? null;
              const peakMag = detail?.summary.peakMag ?? null;
              const peakDate = detail?.summary.peakDate ?? null;
              const visibleObs =
                expanded || snShowAllObs
                  ? detail?.recentObservations ?? []
                  : (detail?.recentObservations ?? []).slice(0, 4);

              return (
                <div className={expanded ? 'space-y-3' : 'space-y-2'}>
                  {/* Photometry, Type & Distance Summary Grid (2 cols inline, 4 cols popped out) */}
                  <div
                    className={`grid ${
                      expanded
                        ? 'grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]'
                        : 'grid-cols-2 gap-1 text-[10px]'
                    }`}
                  >
                    <div className={`px-2 py-1.5 border rounded ${ui.panelMuted} ${ui.border}`}>
                      <div className={`${expanded ? 'text-[10px]' : 'text-[9px]'} ${ui.textMuted}`}>
                        최근 관측 등급
                      </div>
                      <div className={`font-mono font-semibold tabular-nums ${ui.textPrimary}`}>
                        {latestMag.toFixed(1)}m
                        {sn.isStaleOverMonth ? '*' : ''}
                        {(latestFilter || latestDate) && (
                          <span className={`ml-1 font-normal text-[9px] ${ui.textMuted}`}>
                            {latestFilter ? `${latestFilter} ` : ''}
                            {latestDate ? latestDate.replace(/^\d{4}\//, '').slice(0, 5) : ''}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className={`px-2 py-1.5 border rounded ${ui.panelMuted} ${ui.border}`}>
                      <div className={`${expanded ? 'text-[10px]' : 'text-[9px]'} ${ui.textMuted}`}>
                        최대 밝기 (Peak)
                      </div>
                      <div className={`font-mono font-semibold tabular-nums ${ui.textPrimary}`}>
                        {peakMag !== null ? `${peakMag.toFixed(1)}m` : `${selected.data.mag.toFixed(1)}m`}
                        {peakDate && (
                          <span className={`ml-1 font-normal text-[9px] ${ui.textMuted}`}>
                            {peakDate.replace(/^\d{4}\//, '').slice(0, 5)}
                          </span>
                        )}
                      </div>
                    </div>

                    {(expanded || sn.snType || snDist) && (
                      <>
                        <div className={`px-2 py-1.5 border rounded ${ui.panelMuted} ${ui.border}`}>
                          <div className={`${expanded ? 'text-[10px]' : 'text-[9px]'} ${ui.textMuted}`}>
                            초신성 유형
                          </div>
                          <div className={`font-mono font-semibold truncate ${ui.textPrimary}`}>
                            {sn.snType && sn.snType.toLowerCase() !== 'unk'
                              ? `Type ${sn.snType}`
                              : '미분류 (AT)'}
                          </div>
                        </div>
                        <div className={`px-2 py-1.5 border rounded ${ui.panelMuted} ${ui.border}`}>
                          <div className={`${expanded ? 'text-[10px]' : 'text-[9px]'} ${ui.textMuted}`}>
                            추정 거리 · z
                          </div>
                          <div className={`font-mono truncate tabular-nums ${ui.textPrimary}`}>
                            {snDist ? snDist.mlyText : sn.redshift ? `z=${sn.redshift}` : '—'}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Loading indicator while fetching Rochester detail page */}
                  {snDetailState.loading && !detail && (
                    <div className={`flex items-center gap-1.5 py-1 text-[10px] ${ui.textMuted}`}>
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                      <span>Rochester Astronomy 상세 관측 기록 조회 중...</span>
                    </div>
                  )}

                  {/* Interactive Supernova Lightcurve Chart (when >= 2 photometry measurements exist) */}
                  {detail && detail.lightcurve.length >= 2 && (
                    <CobsLightcurveChart
                      points={detail.lightcurve}
                      perihelionDate={sn.discoveryDate ?? null}
                      eventMarkerLabel="발견일"
                      title={`최신 광도 곡선 (등급 · 측광 ${detail.summary.photometryCount}건)`}
                      ariaLabel={`${sn.displayName} 초신성 최신 광도 곡선`}
                      visualLabel="필터 측광 (V/R/g)"
                      ccdLabel="CCD/무필터"
                      theme={theme}
                      expanded={expanded}
                    />
                  )}

                  {/* Expanded Thumbnail & Rochester Summary Notes */}
                  {expanded && (detail?.thumbnailUrl || detail?.summaryText) && (
                    <div
                      className={`border rounded p-2.5 flex items-start gap-3 ${ui.panelMuted} ${ui.border}`}
                    >
                      {detail.thumbnailUrl && (
                        <a
                          href={detail.subPageUrl || sn.rochesterUrl || detail.thumbnailUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`shrink-0 border rounded overflow-hidden block hover:opacity-90 transition-opacity ${ui.border}`}
                          title="Rochester Astronomy 원본 관측 페이지 열기"
                        >
                          <img
                            src={detail.thumbnailUrl}
                            alt={`${sn.displayName} 관측 썸네일`}
                            className="w-24 h-24 object-cover bg-black block"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                        </a>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className={`text-[10.5px] font-semibold ${ui.textPrimary}`}>
                          {snTypeInfo.short}
                        </div>
                        <p className={`text-[10.5px] leading-relaxed ${ui.textSecondary}`}>
                          {snTypeInfo.detail}
                        </p>
                        {detail.summaryText && (
                          <p className={`text-[10px] leading-relaxed pt-1 border-t ${ui.divider} ${ui.textMuted}`}>
                            {detail.summaryText}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Detailed Key-Value Table */}
                  <div
                    className={`divide-y ${ui.divider} border rounded ${
                      expanded ? 'text-[11px]' : 'text-[10px]'
                    } ${ui.border}`}
                  >
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                      <span className={`shrink-0 ${ui.textMuted}`}>모은하 (소속 천체)</span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`font-mono font-semibold truncate ${ui.textPrimary}`}>
                          {hasHost
                            ? sn.hostDsoName && sn.hostDsoName !== sn.hostGalaxy
                              ? `${sn.hostGalaxy} (${sn.hostDsoName})`
                              : sn.hostGalaxy
                            : '미확인 은하 (Anonymous)'}
                        </span>
                        {hostDsoMatch && onSelectObject && (
                          <button
                            type="button"
                            onClick={() => {
                              setSnPoppedOut(false);
                              onSelectObject({ kind: 'dso', data: hostDsoMatch });
                              onChangeView((p) => ({
                                ...p,
                                ra: ((hostDsoMatch.ra / 15) % 24 + 24) % 24,
                                dec: hostDsoMatch.dec,
                                fsz: Math.min(p.fsz, 2.5),
                              }));
                            }}
                            className={`px-1.5 py-0.5 border text-[9px] font-medium shrink-0 cursor-pointer ${ui.buttonActive}`}
                            style={{ borderRadius: '4px' }}
                            title={`${hostDsoMatch.id} 모은하 정보로 이동`}
                          >
                            은하 보기
                          </button>
                        )}
                      </div>
                    </div>

                    {!expanded && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className={`shrink-0 ${ui.textMuted}`}>분광 분류</span>
                        <span className={`text-right truncate ${ui.textSecondary}`}>
                          {snTypeInfo.short}
                        </span>
                      </div>
                    )}

                    {sn.discoveryDate && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className={`shrink-0 ${ui.textMuted}`}>발견일 · 발견자</span>
                        <span
                          className={`font-mono text-right ${
                            expanded ? 'whitespace-normal' : 'truncate'
                          } ${ui.textSecondary}`}
                        >
                          {sn.discoveryDate}
                          {sn.discoverer ? ` · ${sn.discoverer}` : ''}
                        </span>
                      </div>
                    )}

                    {sn.offsetText && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className={`shrink-0 ${ui.textMuted}`}>모은하 중심 오프셋</span>
                        <span
                          className={`font-mono text-right ${
                            expanded ? 'whitespace-normal' : 'truncate text-[9.5px]'
                          } ${ui.textSecondary}`}
                        >
                          {sn.offsetText}
                        </span>
                      </div>
                    )}

                    {sn.redshift && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className={`shrink-0 ${ui.textMuted}`}>적색편이 · 추정 거리</span>
                        <span className={`font-mono tabular-nums text-right ${ui.textSecondary}`}>
                          z = {sn.redshift}
                          {snDist ? ` (${snDist.mlyText} · ${snDist.mpcText})` : ''}
                        </span>
                      </div>
                    )}

                    {detail?.summary.firstObsDate && detail?.summary.lastObsDate && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className={`shrink-0 ${ui.textMuted}`}>관측 기록 기간</span>
                        <span className={`font-mono tabular-nums text-right ${ui.textSecondary}`}>
                          {detail.summary.firstObsDate.slice(0, 10)} ~{' '}
                          {detail.summary.lastObsDate.slice(0, 10)} ({detail.summary.totalObservations}건)
                        </span>
                      </div>
                    )}

                    {sn.aliases && sn.aliases.length > 0 && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className={`shrink-0 ${ui.textMuted}`}>서베이 별칭</span>
                        <span
                          className={`font-mono text-right ${
                            expanded ? 'whitespace-normal' : 'truncate text-[9.5px]'
                          } ${ui.textSecondary}`}
                        >
                          {sn.aliases.join(', ')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Chronological Worldwide Observation & Image Reports */}
                  {visibleObs.length > 0 && (
                    <div className="space-y-1">
                      <div
                        className={`flex items-center justify-between ${
                          expanded ? 'text-[10.5px]' : 'text-[9.5px]'
                        }`}
                      >
                        <span className={`font-medium ${ui.textSecondary}`}>
                          최근 관측·촬영 보고 (UTC · {detail!.recentObservations.length}건)
                        </span>
                        {!expanded && detail!.recentObservations.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setSnShowAllObs((v) => !v)}
                            className={`text-[9.5px] underline cursor-pointer ${ui.accentText}`}
                          >
                            {snShowAllObs
                              ? '접기'
                              : `더 보기 (${detail!.recentObservations.length}건)`}
                          </button>
                        )}
                      </div>
                      <div
                        className={`divide-y ${ui.divider} border rounded ${ui.border} ${
                          expanded ? 'max-h-60' : 'max-h-44'
                        } overflow-y-auto astro-scroll`}
                      >
                        {visibleObs.map((obs, idx) => (
                          <div
                            key={`${obs.date}-${obs.observer}-${idx}`}
                            className={`${
                              expanded ? 'px-2.5 py-1.5 text-[10.5px]' : 'px-2 py-1 text-[9.5px]'
                            } space-y-0.5`}
                          >
                            <div className="flex items-center justify-between gap-1 font-mono tabular-nums">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {obs.filter && (
                                  <span
                                    className={`px-1 py-0.2 rounded text-[8.5px] font-sans font-semibold shrink-0 ${
                                      ['V', 'R', 'B', 'I', 'G', 'VIS', 'CV'].includes(
                                        obs.filter.toUpperCase()
                                      )
                                        ? theme === 'white'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-emerald-500/20 text-emerald-300'
                                        : theme === 'white'
                                        ? 'bg-fuchsia-100 text-fuchsia-800'
                                        : 'bg-fuchsia-500/20 text-fuchsia-300'
                                    }`}
                                  >
                                    {obs.filter}
                                  </span>
                                )}
                                <span className={ui.textMuted}>
                                  {obs.date.slice(0, 10)}
                                </span>
                                {obs.imageUrl && (
                                  <a
                                    href={obs.imageUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={`inline-flex items-center gap-0.5 text-[9px] font-sans hover:underline ${ui.accentText}`}
                                    title="관측 사진 열기"
                                  >
                                    <span>사진</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                )}
                              </div>
                              <span className={`font-semibold shrink-0 ${ui.textPrimary}`}>
                                {obs.mag !== null ? `${obs.mag.toFixed(1)}m` : '촬영'}
                              </span>
                            </div>
                            <div
                              className={`flex items-center justify-between gap-2 ${
                                expanded ? 'text-[9.5px]' : 'text-[9px]'
                              } ${ui.textMuted}`}
                            >
                              <span className="truncate">{obs.observer}</span>
                              {obs.comments && (
                                <span className="truncate text-right opacity-85">
                                  {obs.comments}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Related Articles & Light Curves / Spectra Links (in expanded view) */}
                  {expanded &&
                    detail &&
                    (detail.references.length > 0 || detail.spectraLinks.length > 0) && (
                      <div className="space-y-1.5">
                        <div className={`text-[10.5px] font-medium ${ui.textSecondary}`}>
                          관련 자료 · 광도곡선 및 스펙트럼
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {detail.spectraLinks.map((lnk, idx) => (
                            <a
                              key={`spec-${idx}`}
                              href={lnk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`px-2 py-1 border text-[10px] inline-flex items-center gap-1 transition-colors ${ui.buttonActive}`}
                              style={{ borderRadius: '4px' }}
                            >
                              <span className="truncate max-w-[220px]">{lnk.label}</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                          ))}
                          {detail.references.map((lnk, idx) => (
                            <a
                              key={`ref-${idx}`}
                              href={lnk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`px-2 py-1 border text-[10px] inline-flex items-center gap-1 transition-colors ${ui.buttonIdle}`}
                              style={{ borderRadius: '4px' }}
                            >
                              <span className="truncate max-w-[220px]">
                                {lnk.source ? `${lnk.source}: ${lnk.label}` : lnk.label}
                              </span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* Info note when no dedicated Rochester sub-page exists yet */}
                  {expanded && detail && !detail.hasSubPage && (
                    <div
                      className={`border rounded px-2.5 py-2 text-[10px] leading-relaxed ${ui.panelMuted} ${ui.border} ${ui.textMuted}`}
                    >
                      이 초신성은 아직 Rochester Astronomy 개별 관측 사진·측광 페이지가 개설되지 않았습니다. 상단의{' '}
                      <span className="font-semibold">Rochester</span> 또는{' '}
                      <span className="font-semibold">TNS</span> 링크에서 최신 보고 내역을 확인할 수 있습니다.
                    </div>
                  )}

                  {sn.isStaleOverMonth && (
                    <div className={`text-[9.5px] leading-snug ${ui.textMuted}`}>
                      * 마지막 관측 보고가 1개월 이상 경과한 초신성입니다.
                    </div>
                  )}
                </div>
              );
            };

            return (
              <>
                <div
                  className={`border p-2 space-y-2 ${ui.border}`}
                  style={{ borderRadius: '6px' }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSnPoppedOut((v) => !v)}
                      title={
                        snPoppedOut
                          ? '천체 정보창에 다시 넣기'
                          : '초신성 관측 정보를 가운데 큰 창으로 열기'
                      }
                      className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer hover:opacity-90"
                    >
                      <Star className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
                      <span
                        className={`font-semibold whitespace-nowrap tracking-[-0.05em] group-hover:underline ${ui.textPrimary}`}
                      >
                        초신성 관측 정보
                      </span>
                      {totalObsCount > 0 && (
                        <span className={`font-mono text-[9.5px] tabular-nums shrink-0 ${ui.accentText}`}>
                          {totalObsCount.toLocaleString()}건
                        </span>
                      )}
                      {!snPoppedOut && (
                        <Maximize2
                          className={`w-2.5 h-2.5 shrink-0 opacity-60 group-hover:opacity-100 ${ui.textMuted}`}
                        />
                      )}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {snPoppedOut ? (
                        <button
                          type="button"
                          onClick={() => setSnPoppedOut(false)}
                          title="천체 정보창에 다시 넣기"
                          className={`px-1.5 py-0.5 border text-[9.5px] flex items-center gap-1 transition-colors cursor-pointer ${ui.buttonActive}`}
                          style={{ borderRadius: '4px' }}
                        >
                          <DockBackArrowIcon className="w-2.5 h-2.5" />
                          <span>넣기</span>
                        </button>
                      ) : (
                        <>
                          {sn.rochesterUrl && (
                            <a
                              href={detail?.subPageUrl || sn.subPageUrl || sn.rochesterUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`px-1.5 py-0.5 border text-[9.5px] font-medium inline-flex items-center gap-0.5 whitespace-nowrap ${ui.buttonIdle}`}
                              style={{ borderRadius: '4px' }}
                              title="Latest Supernovae (Rochester Astronomy)에서 보기"
                            >
                              <span>Rochester</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                          {sn.tnsUrl && (
                            <a
                              href={sn.tnsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`px-1.5 py-0.5 border text-[9.5px] font-medium inline-flex items-center gap-0.5 whitespace-nowrap ${ui.buttonIdle}`}
                              style={{ borderRadius: '4px' }}
                              title="IAU Transient Name Server(TNS)에서 보기"
                            >
                              <span>TNS</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={snDetailState.loading}
                            onClick={() => setSnReloadTick((n) => n + 1)}
                            title="초신성 상세 관측 정보 새로고침"
                            aria-label="초신성 상세 정보 새로고침"
                            className={`p-1 border transition-colors cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                            style={{ borderRadius: '4px' }}
                          >
                            <RefreshCw
                              className={`w-2.5 h-2.5 ${snDetailState.loading ? 'animate-spin' : ''}`}
                            />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {snPoppedOut ? (
                    <div className={`text-[10px] py-0.5 flex items-center justify-between gap-2 ${ui.textMuted}`}>
                      <span>가운데 창에서 상세 보기 중입니다.</span>
                    </div>
                  ) : (
                    renderSupernovaBody(false)
                  )}
                </div>

                {/* Popped-Out Center Window for Supernova Observation Details (identical choreography to COBS) */}
                {snPoppedOut &&
                  typeof document !== 'undefined' &&
                  createPortal(
                    <div
                      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
                      onClick={() => setSnPoppedOut(false)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onWheel={(e) => e.stopPropagation()}
                      role="dialog"
                      aria-modal="true"
                      aria-label={`초신성 관측 정보 - ${objectNamesSummary.primaryTitle}`}
                    >
                      <div
                        className={`border shadow-2xl backdrop-blur-md flex flex-col max-w-[660px] w-[min(660px,calc(100vw-32px))] max-h-[calc(100vh-64px)] overflow-hidden ${ui.panel}`}
                        style={{ borderRadius: '10px' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {/* Centered Window Header with Dock-Back Arrow */}
                        <div
                          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 border-b shrink-0 ${ui.divider}`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Star className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
                            <span className={`text-[13px] font-semibold truncate ${ui.textPrimary}`}>
                              초신성 관측 정보
                            </span>
                            <span className={`text-[11px] truncate ${ui.textSecondary}`}>
                              · {objectNamesSummary.primaryTitle}
                            </span>
                            {totalObsCount > 0 && (
                              <span
                                className={`font-mono text-[10.5px] tabular-nums shrink-0 ${ui.accentText}`}
                              >
                                ({totalObsCount.toLocaleString()}건)
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {(detail?.subPageUrl || sn.subPageUrl || sn.rochesterUrl) && (
                              <a
                                href={detail?.subPageUrl || sn.subPageUrl || sn.rochesterUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Rochester Astronomy 페이지 열기"
                                className={`px-2 py-1 border text-[10.5px] flex items-center gap-1 transition-colors ${ui.buttonIdle}`}
                                style={{ borderRadius: '5px' }}
                              >
                                <span>Rochester</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            {sn.tnsUrl && (
                              <a
                                href={sn.tnsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="IAU TNS 공식 페이지 열기"
                                className={`px-2 py-1 border text-[10.5px] flex items-center gap-1 transition-colors ${ui.buttonIdle}`}
                                style={{ borderRadius: '5px' }}
                              >
                                <span>TNS</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={snDetailState.loading}
                              onClick={() => setSnReloadTick((n) => n + 1)}
                              title="초신성 상세 관측 정보 새로고침"
                              aria-label="초신성 상세 정보 새로고침"
                              className={`p-1.5 border transition-colors cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                              style={{ borderRadius: '5px' }}
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${snDetailState.loading ? 'animate-spin' : ''}`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSnPoppedOut(false)}
                              title="천체 정보창에 다시 넣기 (Esc)"
                              aria-label="천체 정보창에 넣기"
                              className={`px-2 py-1 border text-[10.5px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${ui.buttonActive}`}
                              style={{ borderRadius: '5px' }}
                            >
                              <DockBackArrowIcon className="w-3.5 h-3.5" />
                              <span>넣기</span>
                            </button>
                          </div>
                        </div>

                        {/* Centered Window Scrollable Body */}
                        <div className="flex-1 min-h-0 overflow-y-auto astro-scroll p-3.5">
                          {renderSupernovaBody(true)}
                        </div>
                      </div>
                    </div>,
                    document.body
                  )}
              </>
            );
          })()}

        {/* Real-Time Sun (NASA SDO) & Space Weather / Aurora (NOAA SWPC) */}
        {selected.kind === 'planet' && selected.data.id === 'Sun' && (
          <div className={`border p-2 space-y-2 ${ui.border}`} style={{ borderRadius: '6px' }}>
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => setSolarWeatherExpanded((v) => !v)}
                aria-expanded={solarWeatherExpanded}
                className={`flex items-center gap-1.5 min-w-0 text-left font-semibold text-[11px] tracking-[-0.04em] cursor-pointer ${ui.textPrimary}`}
              >
                <Sun className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
                <span className="truncate">실시간 태양 · 우주날씨</span>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!solarWeatherExpanded) setSolarWeatherExpanded(true);
                    setSolarRefreshTick((v) => v + 1);
                  }}
                  title="최신 태양·우주날씨 데이터 새로고침"
                  aria-label="새로고침"
                  className={`h-5 px-1.5 rounded border flex items-center justify-center text-[9.5px] font-medium cursor-pointer transition-colors ${ui.buttonIdle}`}
                >
                  <RefreshCw className={`w-2.5 h-2.5 ${solarLoading ? 'animate-spin' : ''}`} />
                </button>
                {onOpenSolarWeather && (
                  <button
                    type="button"
                    onClick={() => onOpenSolarWeather(solarActiveTab)}
                    title="성도 가운데에 고해상도 창으로 크게 보기"
                    aria-label="실시간 태양 크게 보기"
                    className={`h-5 px-1.5 rounded border flex items-center gap-1 text-[9.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${ui.buttonIdle}`}
                  >
                    <Expand className="w-2.5 h-2.5 shrink-0" />
                    <span>크게 보기</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSolarWeatherExpanded((v) => !v)}
                  aria-expanded={solarWeatherExpanded}
                  aria-label={solarWeatherExpanded ? '접기' : '펼치기'}
                  className={`p-0.5 cursor-pointer ${ui.textMuted}`}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                      solarWeatherExpanded ? '' : '-rotate-90'
                    }`}
                  />
                </button>
              </div>
            </div>
            {solarWeatherExpanded && (
              <SolarWeatherPanel
                theme={theme}
                compact
                hideCompactActions
                refreshSignal={solarRefreshTick}
                onTabChange={setSolarActiveTab}
                onLoadingChange={setSolarLoading}
                onExpandModal={(tab) => onOpenSolarWeather?.(tab)}
              />
            )}
          </div>
        )}

        {/* COBS (Comet Observation Database) Live Details & Recent Observations */}
        {selected.kind === 'planet' &&
          selected.data.group === 'comet' &&
          (() => {
            const DockBackArrowIcon = dockSide === 'left' ? ArrowLeftToLine : ArrowRightToLine;

            const renderCobsBody = (expanded: boolean) => {
              if (cobsState.loading && !cobsState.data) {
                return (
                  <div className={`flex items-center gap-1.5 py-2 text-[10px] ${ui.textMuted}`}>
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    <span>COBS 관측 데이터베이스 조회 중...</span>
                  </div>
                );
              }
              if (cobsState.error && !cobsState.data) {
                return <div className={`text-[10px] py-1 ${ui.textMuted}`}>{cobsState.error}</div>;
              }
              if (!cobsState.data) {
                return (
                  <div className={`text-[10px] py-1 ${ui.textMuted}`}>
                    COBS에 등록된 이 혜성의 관측 데이터가 없습니다.
                  </div>
                );
              }

              const cobs = cobsState.data;
              const { object: co, orbit: corb, physPar: cphys, summary: csum } = cobs;
              const visibleObs =
                expanded || cobsShowAllObs
                  ? cobs.recentObservations
                  : cobs.recentObservations.slice(0, 4);

              return (
                <div className={expanded ? 'space-y-3' : 'space-y-2'}>
                  {/* Observed Photometry & Peak/Physical Summary Grid */}
                  <div
                    className={`grid ${
                      expanded ? 'grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]' : 'grid-cols-2 gap-1 text-[10px]'
                    }`}
                  >
                    <div className={`px-2 py-1.5 border rounded ${ui.panelMuted} ${ui.border}`}>
                      <div className={`${expanded ? 'text-[10px]' : 'text-[9px]'} ${ui.textMuted}`}>
                        최근 관측 등급
                      </div>
                      <div className={`font-mono font-semibold tabular-nums ${ui.textPrimary}`}>
                        {csum.medianRecentMag !== null
                          ? `${csum.medianRecentMag.toFixed(1)}m`
                          : co.currentMag !== null
                          ? `${co.currentMag.toFixed(1)}m`
                          : '—'}
                        {co.currentMag !== null && csum.medianRecentMag !== null && (
                          <span className={`ml-1 font-normal text-[9px] ${ui.textMuted}`}>
                            (예측 {co.currentMag.toFixed(1)}m)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className={`px-2 py-1.5 border rounded ${ui.panelMuted} ${ui.border}`}>
                      <div className={`${expanded ? 'text-[10px]' : 'text-[9px]'} ${ui.textMuted}`}>
                        최대 밝기 (Peak)
                      </div>
                      <div className={`font-mono font-semibold tabular-nums ${ui.textPrimary}`}>
                        {co.peakMag !== null ? `${co.peakMag.toFixed(1)}m` : '—'}
                        {co.peakMagDate && (
                          <span className={`ml-1 font-normal text-[9px] ${ui.textMuted}`}>
                            {formatCobsShortDate(co.peakMagDate)}
                          </span>
                        )}
                      </div>
                    </div>

                    {(expanded || csum.latestVisualMag !== null || csum.latestCcdMag !== null) && (
                      <>
                        <div className={`px-2 py-1.5 border rounded ${ui.panelMuted} ${ui.border}`}>
                          <div className={`${expanded ? 'text-[10px]' : 'text-[9px]'} ${ui.textMuted}`}>
                            최근 안시 (Visual)
                          </div>
                          <div className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {csum.latestVisualMag !== null
                              ? `${csum.latestVisualMag.toFixed(1)}m`
                              : '—'}
                            {csum.latestVisualDate && (
                              <span className={`ml-1 text-[9px] ${ui.textMuted}`}>
                                {formatCobsShortDate(csum.latestVisualDate).slice(5)}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className={`px-2 py-1.5 border rounded ${ui.panelMuted} ${ui.border}`}>
                          <div className={`${expanded ? 'text-[10px]' : 'text-[9px]'} ${ui.textMuted}`}>
                            최근 CCD/CMOS
                          </div>
                          <div className={`font-mono tabular-nums ${ui.textPrimary}`}>
                            {csum.latestCcdMag !== null ? `${csum.latestCcdMag.toFixed(1)}m` : '—'}
                            {csum.latestCcdDate && (
                              <span className={`ml-1 text-[9px] ${ui.textMuted}`}>
                                {formatCobsShortDate(csum.latestCcdDate).slice(5)}
                              </span>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Interactive COBS Lightcurve Graph */}
                  {cobs.lightcurve && cobs.lightcurve.length >= 2 && (
                    <CobsLightcurveChart
                      points={cobs.lightcurve}
                      perihelionDate={co.perihelionDate}
                      theme={theme}
                      expanded={expanded}
                    />
                  )}

                  {/* Detailed Key-Value Table (Observed Coma/DC/Tail, Phys Par, Orbit) */}
                  <div
                    className={`divide-y ${ui.divider} border rounded ${
                      expanded ? 'text-[11px]' : 'text-[10px]'
                    } ${ui.border}`}
                  >
                    {(csum.latestComaArcmin !== null ||
                      csum.latestDc !== null ||
                      csum.latestTailLength !== null) && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className={`shrink-0 ${ui.textMuted}`}>실측 코마 · DC · 꼬리</span>
                        <span
                          className={`font-mono tabular-nums text-right ${
                            expanded ? 'whitespace-normal' : 'truncate'
                          }`}
                        >
                          {csum.latestComaArcmin !== null ? `Ø${csum.latestComaArcmin.toFixed(1)}′` : '—'}
                          {csum.latestDc ? ` · DC ${csum.latestDc}` : ''}
                          {csum.latestTailLength !== null
                            ? ` · 꼬리 ${csum.latestTailLength}${formatCobsTailUnit(csum.latestTailUnit)}${
                                csum.latestTailPa !== null ? ` (PA ${csum.latestTailPa}°)` : ''
                              }`
                            : ''}
                        </span>
                      </div>
                    )}

                    {cphys && (cphys.H0 !== null || cphys.n !== null) && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className={`shrink-0 ${ui.textMuted}`}>광도 파라미터 (H₀ / n)</span>
                        <span className="font-mono tabular-nums text-right">
                          {cphys.H0 !== null ? `H₀=${cphys.H0.toFixed(1)}` : '—'}
                          {cphys.n !== null ? ` · n=${cphys.n.toFixed(1)}` : ''}
                        </span>
                      </div>
                    )}

                    {co.perihelionDate && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className={`shrink-0 ${ui.textMuted}`}>근일점 통과 · 예상 등급</span>
                        <span className="font-mono tabular-nums text-right">
                          {formatCobsShortDate(co.perihelionDate)}
                          {co.perihelionMag !== null ? ` · ${co.perihelionMag.toFixed(1)}m` : ''}
                        </span>
                      </div>
                    )}

                    {corb && (
                      <>
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                          <span className={`shrink-0 ${ui.textMuted}`}>근일점(q) · 원일점(Q)</span>
                          <span
                            className={`font-mono tabular-nums text-right ${
                              expanded ? 'whitespace-normal' : 'truncate'
                            }`}
                          >
                            {corb.q !== null ? `${corb.q.toFixed(3)} AU` : '—'}
                            {corb.ad !== null ? ` / ${corb.ad.toFixed(2)} AU` : ''}
                            {corb.periodYears !== null && corb.periodYears > 0
                              ? ` · P=${corb.periodYears.toFixed(1)}년`
                              : ''}
                          </span>
                        </div>
                        {(corb.i !== null || corb.om !== null || corb.w !== null) && (
                          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                            <span className={`shrink-0 ${ui.textMuted}`}>궤도면 (i / Ω / ω)</span>
                            <span className="font-mono tabular-nums text-right">
                              {corb.i !== null ? `${corb.i.toFixed(1)}°` : '—'} /{' '}
                              {corb.om !== null ? `${corb.om.toFixed(1)}°` : '—'} /{' '}
                              {corb.w !== null ? `${corb.w.toFixed(1)}°` : '—'}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Recent Worldwide Observation Reports */}
                  {visibleObs.length > 0 && (
                    <div className="space-y-1">
                      <div className={`flex items-center justify-between ${expanded ? 'text-[10.5px]' : 'text-[9.5px]'}`}>
                        <span className={`font-medium ${ui.textSecondary}`}>
                          최근 관측 보고 (UTC · {cobs.recentObservations.length}건)
                        </span>
                        {!expanded && cobs.recentObservations.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setCobsShowAllObs((v) => !v)}
                            className={`text-[9.5px] underline cursor-pointer ${ui.accentText}`}
                          >
                            {cobsShowAllObs
                              ? '접기'
                              : `더 보기 (${cobs.recentObservations.length}건)`}
                          </button>
                        )}
                      </div>
                      <div
                        className={`divide-y ${ui.divider} border rounded ${ui.border} ${
                          expanded ? 'max-h-60' : 'max-h-44'
                        } overflow-y-auto astro-scroll`}
                      >
                        {visibleObs.map((obs, idx) => (
                          <div
                            key={`${obs.obsDate}-${obs.observer}-${idx}`}
                            className={`${expanded ? 'px-2.5 py-1.5 text-[10.5px]' : 'px-2 py-1 text-[9.5px]'} space-y-0.5`}
                          >
                            <div className="flex items-center justify-between gap-1 font-mono tabular-nums">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`px-1 py-0.2 rounded text-[8.5px] font-sans font-semibold shrink-0 ${
                                    obs.type === 'V'
                                      ? theme === 'white'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-emerald-500/20 text-emerald-300'
                                      : theme === 'white'
                                      ? 'bg-sky-100 text-sky-800'
                                      : 'bg-sky-500/20 text-sky-300'
                                  }`}
                                >
                                  {obs.type === 'V' ? '안시' : 'CCD'}
                                </span>
                                <span className={ui.textMuted}>
                                  {formatCobsShortDate(obs.obsDate)}
                                </span>
                                {expanded && obs.instrumentApertureCm !== null && (
                                  <span className={`text-[9.5px] ${ui.textMuted}`}>
                                    · Ø{Math.round(obs.instrumentApertureCm * 10)}mm
                                  </span>
                                )}
                              </div>
                              <span className={`font-semibold shrink-0 ${ui.textPrimary}`}>
                                {obs.magnitude !== null ? `${obs.magnitude.toFixed(1)}m` : '—'}
                                {obs.comaArcmin !== null ? ` · Ø${obs.comaArcmin.toFixed(1)}′` : ''}
                                {obs.dc ? ` · DC${obs.dc}` : ''}
                              </span>
                            </div>
                            <div className={`flex items-center justify-between gap-1 ${expanded ? 'text-[9.5px]' : 'text-[9px]'} ${ui.textMuted}`}>
                              <span className="truncate">
                                {obs.observer}
                                {obs.country ? ` (${obs.country})` : ''}
                                {expanded && obs.location ? ` · ${obs.location}` : ''}
                              </span>
                              {obs.tailLength !== null && (
                                <span className="font-mono shrink-0">
                                  꼬리 {obs.tailLength}
                                  {formatCobsTailUnit(obs.tailUnit)}
                                  {obs.tailPa !== null ? ` PA ${obs.tailPa}°` : ''}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            };

            return (
              <>
                <div className={`border p-2 space-y-2 ${ui.border}`} style={{ borderRadius: '6px' }}>
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCobsPoppedOut((v) => !v)}
                      title={
                        cobsPoppedOut
                          ? '천체 정보창에 다시 넣기'
                          : 'COBS 혜성 관측 정보를 가운데 큰 창으로 열기'
                      }
                      className={`flex items-center gap-1.5 min-w-0 text-left group cursor-pointer hover:opacity-90`}
                    >
                      <span
                        className={`font-semibold whitespace-nowrap tracking-[-0.05em] group-hover:underline ${ui.textPrimary}`}
                      >
                        COBS 혜성 관측 정보
                      </span>
                      {cobsState.data && cobsState.data.summary.totalObservations > 0 && (
                        <span className={`font-mono text-[9.5px] tabular-nums shrink-0 ${ui.accentText}`}>
                          {cobsState.data.summary.totalObservations.toLocaleString()}건
                        </span>
                      )}
                      {!cobsPoppedOut && (
                        <Maximize2 className={`w-2.5 h-2.5 shrink-0 opacity-60 group-hover:opacity-100 ${ui.textMuted}`} />
                      )}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {cobsPoppedOut ? (
                        <button
                          type="button"
                          onClick={() => setCobsPoppedOut(false)}
                          title="천체 정보창에 다시 넣기"
                          className={`px-1.5 py-0.5 border text-[9.5px] flex items-center gap-1 transition-colors cursor-pointer ${ui.buttonActive}`}
                          style={{ borderRadius: '4px' }}
                        >
                          <DockBackArrowIcon className="w-2.5 h-2.5" />
                          <span>넣기</span>
                        </button>
                      ) : (
                        <>
                          {cobsState.data?.cobsUrl && /^https:\/\/cobs\.si\//.test(cobsState.data.cobsUrl) && (
                            <a
                              href={cobsState.data.cobsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="COBS 공식 페이지에서 광도곡선 및 상세 관측 기록 보기"
                              className={`px-1.5 py-0.5 border text-[9.5px] flex items-center gap-0.5 transition-colors ${ui.buttonIdle}`}
                              style={{ borderRadius: '4px' }}
                            >
                              <span>COBS</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={cobsState.loading}
                            onClick={() => setCobsReloadTick((n) => n + 1)}
                            title="COBS 최신 관측 정보 새로고침"
                            aria-label="COBS 새로고침"
                            className={`p-1 border transition-colors cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                            style={{ borderRadius: '4px' }}
                          >
                            <RefreshCw className={`w-2.5 h-2.5 ${cobsState.loading ? 'animate-spin' : ''}`} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {cobsPoppedOut ? (
                    <div className={`text-[10px] py-0.5 flex items-center justify-between gap-2 ${ui.textMuted}`}>
                      <span>가운데 창에서 상세 보기 중입니다.</span>
                    </div>
                  ) : (
                    renderCobsBody(false)
                  )}
                </div>

                {/* Popped-Out Center Window for COBS Comet Observation Details */}
                {cobsPoppedOut &&
                  typeof document !== 'undefined' &&
                  createPortal(
                    <div
                      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
                      onClick={() => setCobsPoppedOut(false)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onWheel={(e) => e.stopPropagation()}
                      role="dialog"
                      aria-modal="true"
                      aria-label={`COBS 혜성 관측 정보 - ${objectNamesSummary.primaryTitle}`}
                    >
                      <div
                        className={`border shadow-2xl backdrop-blur-md flex flex-col max-w-[660px] w-[min(660px,calc(100vw-32px))] max-h-[calc(100vh-64px)] overflow-hidden ${ui.panel}`}
                        style={{ borderRadius: '10px' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {/* Centered Window Header with Dock-Back Arrow */}
                        <div
                          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 border-b shrink-0 ${ui.divider}`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`text-[13px] font-semibold truncate ${ui.textPrimary}`}>
                              COBS 혜성 관측 정보
                            </span>
                            <span className={`text-[11px] truncate ${ui.textSecondary}`}>
                              · {objectNamesSummary.primaryTitle}
                            </span>
                            {cobsState.data && cobsState.data.summary.totalObservations > 0 && (
                              <span className={`font-mono text-[10.5px] tabular-nums shrink-0 ${ui.accentText}`}>
                                ({cobsState.data.summary.totalObservations.toLocaleString()}건)
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {cobsState.data?.cobsUrl && /^https:\/\/cobs\.si\//.test(cobsState.data.cobsUrl) && (
                              <a
                                href={cobsState.data.cobsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="COBS 공식 페이지 열기"
                                className={`px-2 py-1 border text-[10.5px] flex items-center gap-1 transition-colors ${ui.buttonIdle}`}
                                style={{ borderRadius: '5px' }}
                              >
                                <span>COBS</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={cobsState.loading}
                              onClick={() => setCobsReloadTick((n) => n + 1)}
                              title="COBS 최신 관측 정보 새로고침"
                              aria-label="COBS 새로고침"
                              className={`p-1.5 border transition-colors cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                              style={{ borderRadius: '5px' }}
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${cobsState.loading ? 'animate-spin' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setCobsPoppedOut(false)}
                              title="천체 정보창에 다시 넣기 (Esc)"
                              aria-label="천체 정보창에 넣기"
                              className={`px-2 py-1 border text-[10.5px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${ui.buttonActive}`}
                              style={{ borderRadius: '5px' }}
                            >
                              <DockBackArrowIcon className="w-3.5 h-3.5" />
                              <span>넣기</span>
                            </button>
                          </div>
                        </div>

                        {/* Centered Window Scrollable Body */}
                        <div className="flex-1 min-h-0 overflow-y-auto astro-scroll p-3.5">
                          {renderCobsBody(true)}
                        </div>
                      </div>
                    </div>,
                    document.body
                  )}
              </>
            );
          })()}

        {/* Multiple Star Component Pairs Breakdown */}
        {selected.kind === 'double' && selected.data.pairs && selected.data.pairs.length > 1 && (
          <div className={`border p-2 space-y-1.5 ${ui.border}`} style={{ borderRadius: '6px' }}>
            <div className="flex items-center justify-between gap-1">
              <span className={`font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}>
                구성성 페어 목록 (WDS)
              </span>
              <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
                {selected.data.pairs.length}쌍
              </span>
            </div>
            <div className={`divide-y ${ui.divider} font-mono text-[10px] tabular-nums`}>
              {selected.data.pairs.map((pair, idx) => (
                <div
                  key={`${pair.comp}-${idx}`}
                  className="py-1 flex items-center justify-between gap-1"
                >
                  <span className={`font-semibold shrink-0 ${ui.accentText}`}>{pair.comp}</span>
                  <span className={`truncate ${ui.textSecondary}`}>
                    {pair.mag1.toFixed(1)}/{pair.mag2.toFixed(1)}m
                  </span>
                  <span className={`shrink-0 ${ui.textMuted}`}>
                    {pair.sep.toFixed(1)}″ · {pair.pa}°
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 24-Hour Altitude Curve */}
        <div className={`border p-2 space-y-1.5 ${ui.border}`} style={{ borderRadius: '6px' }}>
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={`font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}>
                24시간 고도
              </span>
              {(onJumpToNow || onScrubTime) && (
                <button
                  type="button"
                  onClick={() => {
                    if (onJumpToNow) {
                      onJumpToNow();
                    } else if (onScrubTime) {
                      onScrubTime(Date.now());
                    }
                  }}
                  title="현재 시각으로 이동"
                  className={`px-1.5 py-0.5 text-[9.5px] font-semibold leading-none whitespace-nowrap border transition-colors cursor-pointer ${
                    !observer.useLiveTime
                      ? theme === 'white'
                        ? 'bg-blue-50 border-blue-300 text-blue-700 hover:bg-blue-100'
                        : theme === 'red'
                        ? 'bg-red-900/70 border-red-500/80 text-red-100 hover:bg-red-800/80'
                        : 'bg-cyan-950/70 border-cyan-400/60 text-cyan-200 hover:bg-cyan-900/70'
                      : theme === 'white'
                      ? 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      : theme === 'red'
                      ? 'bg-red-950/50 border-red-900/70 text-red-300/85 hover:bg-red-900/60 hover:text-red-100'
                      : 'bg-slate-900/70 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  현재시간
                </button>
              )}
            </div>
            {onScrubTime ? (
              <button
                type="button"
                onClick={() =>
                  onScrubTime(obsTimeMs + maxAlt.offsetHours * 3600 * 1000)
                }
                title="클릭하여 최고 고도(남중) 시각으로 이동"
                className={`font-mono text-[9.5px] tracking-[-0.04em] tabular-nums whitespace-nowrap hover:underline cursor-pointer ${ui.textMuted}`}
              >
                최고 {maxAlt.altDeg.toFixed(0)}° ({maxAlt.label})
              </button>
            ) : (
              <span className={`font-mono text-[9.5px] tracking-[-0.04em] tabular-nums whitespace-nowrap ${ui.textMuted}`}>
                최고 {maxAlt.altDeg.toFixed(0)}° ({maxAlt.label})
              </span>
            )}
          </div>
          {altProfile.isCircumpolar ? (
            <div className={`text-[10.5px] font-medium ${ui.textSecondary}`}>
              항상 지평선 위 (주극성)
            </div>
          ) : altProfile.isNeverRises ? (
            <div className={`text-[10.5px] font-medium ${ui.textSecondary}`}>
              항상 지평선 아래
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!altProfile.primaryRise || !onScrubTime}
                onClick={() => {
                  if (!altProfile.primaryRise || !onScrubTime) return;
                  onScrubTime(obsTimeMs + altProfile.primaryRise.offsetHours * 3600 * 1000);
                }}
                title={
                  altProfile.primaryRise && onScrubTime
                    ? `클릭하여 뜨는 시각(${altProfile.primaryRise.label})으로 이동`
                    : undefined
                }
                className={`flex items-center justify-between gap-1 px-2 py-1 border text-left transition-all ${
                  altProfile.primaryRise && onScrubTime
                    ? 'cursor-pointer hover:brightness-110 active:scale-[0.98]'
                    : 'cursor-default opacity-80'
                } ${
                  theme === 'white'
                    ? 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100/80'
                    : theme === 'red'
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
                  className={`font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${
                    theme === 'white'
                      ? 'text-emerald-950'
                      : theme === 'red'
                      ? 'text-[#FEE2E2]'
                      : 'text-white'
                  }`}
                >
                  {altProfile.primaryRise?.label ?? '--:--'}
                </span>
              </button>
              <button
                type="button"
                disabled={!altProfile.primarySet || !onScrubTime}
                onClick={() => {
                  if (!altProfile.primarySet || !onScrubTime) return;
                  onScrubTime(obsTimeMs + altProfile.primarySet.offsetHours * 3600 * 1000);
                }}
                title={
                  altProfile.primarySet && onScrubTime
                    ? `클릭하여 지는 시각(${altProfile.primarySet.label})으로 이동`
                    : undefined
                }
                className={`flex items-center justify-between gap-1 px-2 py-1 border text-left transition-all ${
                  altProfile.primarySet && onScrubTime
                    ? 'cursor-pointer hover:brightness-110 active:scale-[0.98]'
                    : 'cursor-default opacity-80'
                } ${
                  theme === 'white'
                    ? 'bg-amber-50 border-amber-200 hover:bg-amber-100/80'
                    : theme === 'red'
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
                  className={`font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${
                    theme === 'white'
                      ? 'text-amber-950'
                      : theme === 'red'
                      ? 'text-[#FECACA]'
                      : 'text-white'
                  }`}
                >
                  {altProfile.primarySet?.label ?? '--:--'}
                </span>
              </button>
            </div>
          )}
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className={`w-full overflow-visible select-none touch-none ${
              onScrubTime
                ? altGraphDragging
                  ? 'cursor-grabbing'
                  : 'cursor-ew-resize'
                : ''
            }`}
            style={{ height: `${svgH}px` }}
            onPointerDown={(e) => {
              if (!onScrubTime || e.button !== 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              altDragRef.current = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startMs: obsTimeMs,
                width: rect.width,
              };
              setAltGraphDragging(true);
            }}
            onPointerMove={(e) => {
              const drag = altDragRef.current;
              if (!drag || !onScrubTime || drag.pointerId !== e.pointerId) return;
              const dx = e.clientX - drag.startX;
              if (Math.abs(dx) < 1) return;
              const deltaHours = -(dx / drag.width) * 24;
              onScrubTime(drag.startMs + deltaHours * 3600 * 1000);
            }}
            onPointerUp={(e) => {
              if (altDragRef.current?.pointerId === e.pointerId) {
                altDragRef.current = null;
                setAltGraphDragging(false);
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }
            }}
            onPointerCancel={(e) => {
              if (altDragRef.current?.pointerId === e.pointerId) {
                altDragRef.current = null;
                setAltGraphDragging(false);
              }
            }}
            onDoubleClick={(e) => {
              if (!onScrubTime) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const offsetHours = (relX - 0.5) * 24;
              onScrubTime(obsTimeMs + offsetHours * 3600 * 1000);
            }}
          >
            <title>좌우로 드래그해 시간 이동 · 더블클릭으로 해당 시각을 중심으로 이동</title>
            <defs>
              <clipPath id="nox-sky-phase-bg-clip">
                <rect x={0} y={plotTop} width={svgW} height={plotH} rx={3} ry={3} />
              </clipPath>
            </defs>

            {/* Full-height Day / Twilight / Night background bands */}
            <g clipPath="url(#nox-sky-phase-bg-clip)">
              {altProfile.skySegments.map((seg, idx) => {
                const x1 = offsetToX(seg.startOffsetHours);
                const x2 = offsetToX(seg.endOffsetHours);
                const w = Math.max(0.5, x2 - x1);
                const fill =
                  seg.phase === 'day'
                    ? dayBarFill
                    : seg.phase === 'twilight'
                    ? twilightBarFill
                    : nightBarFill;
                const phaseTitle =
                  seg.phase === 'day'
                    ? `낮 (${seg.startLabel}~${seg.endLabel})`
                    : seg.phase === 'twilight'
                    ? `박명 (${seg.startLabel}~${seg.endLabel})`
                    : `밤 (${seg.startLabel}~${seg.endLabel})`;
                return (
                  <rect
                    key={`sky-seg-${idx}`}
                    x={x1}
                    y={plotTop}
                    width={w}
                    height={plotH}
                    fill={fill}
                  >
                    <title>{phaseTitle}</title>
                  </rect>
                );
              })}

              {/* Subtle gridlines (+60°, +30°, 0° horizon) */}
              <line
                x1={0}
                y1={alt60Y}
                x2={svgW}
                y2={alt60Y}
                stroke="currentColor"
                strokeOpacity={0.14}
                strokeDasharray="2 3"
              />
              <line
                x1={0}
                y1={optimalY}
                x2={svgW}
                y2={optimalY}
                stroke="currentColor"
                strokeOpacity={0.24}
                strokeDasharray="3 3"
              />
              <line
                x1={0}
                y1={horizonY}
                x2={svgW}
                y2={horizonY}
                stroke="currentColor"
                strokeOpacity={0.5}
                strokeWidth={0.9}
              />

              {/* Altitude Curve (flattened at -10° floor) */}
              <polyline
                fill="none"
                stroke={strokeColor}
                strokeWidth={1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={curvePoints}
              />
            </g>

            {/* Plot border */}
            <rect
              x={0.4}
              y={plotTop + 0.4}
              width={svgW - 0.8}
              height={plotH - 0.8}
              rx={3}
              ry={3}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.32}
              strokeWidth={0.8}
            />

            {/* Center Current Date & Time Playhead */}
            <line
              x1={nowX}
              y1={plotTop - 1}
              x2={nowX}
              y2={plotBottom}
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
                fill={
                  theme === 'white'
                    ? '#EFF6FF'
                    : theme === 'red'
                    ? '#2A0505'
                    : '#0C1A2E'
                }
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

            {/* Centered Altitude Scale Numbers (60°, 30°, 0°) */}
            <g pointerEvents="none">
              {[
                { label: '60°', y: alt60Y, strong: false },
                { label: '30°', y: optimalY, strong: false },
                { label: '0°', y: horizonY, strong: true },
              ].map((tick) => (
                <text
                  key={`alt-tick-${tick.label}`}
                  x={nowX}
                  y={tick.y + 2.7}
                  textAnchor="middle"
                  fontSize={7.8}
                  fontWeight={tick.strong ? 700 : 600}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fill={
                    tick.strong
                      ? theme === 'white'
                        ? '#0F172A'
                        : theme === 'red'
                        ? '#FEE2E2'
                        : '#F8FAFC'
                      : theme === 'white'
                      ? '#334155'
                      : theme === 'red'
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
            {altProfile.rises.map((crossing, idx) => {
              const cx = offsetToX(crossing.offsetHours);
              const isPrimary = altProfile.primaryRise === crossing;
              return (
                <g key={`rise-${idx}`}>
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
                      fontSize={9.4}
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
            {altProfile.sets.map((crossing, idx) => {
              const cx = offsetToX(crossing.offsetHours);
              const isPrimary = altProfile.primarySet === crossing;
              const primaryRiseX = altProfile.primaryRise
                ? offsetToX(altProfile.primaryRise.offsetHours)
                : null;
              const setLabelY =
                primaryRiseX !== null && Math.abs(cx - primaryRiseX) < 40
                  ? horizonY - 20
                  : horizonY - 8;
              return (
                <g key={`set-${idx}`}>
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
                      fontSize={9.4}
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
          <div
            className={`flex justify-between text-[9.5px] font-mono tracking-[-0.05em] tabular-nums ${ui.textMuted}`}
          >
            <span>-12h</span>
            <span>-10°~90° · 드래그·더블클릭 시간 이동</span>
            <span>+12h</span>
          </div>
          <div
            className={`flex items-center justify-end gap-2.5 text-[8.5px] tracking-[-0.03em] ${ui.textMuted}`}
          >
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
                className="inline-block w-2.5 h-2 border border-current/35"
                style={{ backgroundColor: nightBarFill, borderRadius: '1.5px' }}
              />
              밤
            </span>
          </div>
        </div>

        {/* Star-Hopping Guide(s) */}
        {hopGuides.length > 0 && (() => {
          const isAnyHopVisible = optics.showStarHop || Boolean(activeStarHopStartId);
          const focusedGuideForStep =
            (activeHopAnchorId
              ? hopGuides.find((g) => g.fromStar.id === activeHopAnchorId)
              : null) ?? hopGuides[0];
          const focusedStarLabel =
            nameLanguage === 'en'
              ? focusedGuideForStep.fromStar.name ||
                focusedGuideForStep.fromStar.bayer ||
                focusedGuideForStep.fromStar.flamsteed ||
                focusedGuideForStep.fromStar.id
              : focusedGuideForStep.fromStar.koName ||
                focusedGuideForStep.fromStar.name ||
                focusedGuideForStep.fromStar.bayer ||
                focusedGuideForStep.fromStar.id;
          return (
            <div className={`border p-2 space-y-2 ${ui.border}`} style={{ borderRadius: '6px' }}>
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`font-semibold flex items-center gap-1 whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}
                >
                  <Navigation className="w-3 h-3 shrink-0" />
                  <span>별 호핑{hopGuides.length > 1 ? ` (${hopGuides.length})` : ''}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (isAnyHopVisible) {
                      onChangeOptics((p) => ({
                        ...p,
                        showStarHop: false,
                        starHopAnchorStarId: null,
                      }));
                      if (activeStarHopStartId) {
                        onClearInteractiveStarHop?.();
                      }
                    } else {
                      onChangeOptics((p) => ({
                        ...p,
                        showStarHop: true,
                        starHopAnchorStarId: null,
                      }));
                    }
                  }}
                  className={`px-1.5 py-0.5 border text-[10px] tracking-[-0.05em] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    isAnyHopVisible ? ui.buttonActive : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  {isAnyHopVisible ? '표시 중' : '경로 표시'}
                </button>
              </div>

              <div className={`divide-y ${ui.divider}`}>
                {hopGuides.map((guide, idx) => {
                  const isFocusedGuide = activeHopAnchorId === guide.fromStar.id;
                  return (
                    <div
                      key={guide.fromStar.id}
                      className={`${idx > 0 ? 'pt-2 mt-2' : ''} space-y-1 ${
                        isFocusedGuide
                          ? 'pl-1.5 border-l-2 border-l-[var(--ui-accent)]'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div
                          className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums truncate ${
                            isFocusedGuide ? ui.textPrimary : ui.textSecondary
                          }`}
                        >
                          {hopGuides.length > 1 ? `${idx + 1}. ` : ''}
                          {(nameLanguage === 'en'
                            ? guide.fromConstellationName || guide.fromConstellationAbbr
                            : guide.fromConstellationKo || guide.fromConstellationName) && (
                            <span className={`${ui.accentText} mr-1`}>
                              {nameLanguage === 'en'
                                ? guide.fromConstellationName || guide.fromConstellationAbbr
                                : guide.fromConstellationKo || guide.fromConstellationName}
                            </span>
                          )}
                          <span className="font-semibold">
                            {nameLanguage === 'en'
                              ? guide.fromStar.name ||
                                guide.fromStar.bayer ||
                                guide.fromStar.flamsteed ||
                                guide.fromStar.koName ||
                                guide.fromStar.id
                              : guide.fromStar.koName ||
                                guide.fromStar.name ||
                                guide.fromStar.bayer ||
                                guide.fromStar.id}
                          </span>{' '}
                          ({guide.fromStar.mag.toFixed(1)}m)
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => focusAnchorStar(guide)}
                            title="출발 별자리 항성을 중심으로 이동"
                            className={`px-1.5 py-0.5 border text-[9.5px] tracking-[-0.05em] font-medium whitespace-nowrap shrink-0 cursor-pointer ${ui.buttonIdle}`}
                            style={{ borderRadius: '4px' }}
                          >
                            기준별
                          </button>
                          <button
                            type="button"
                            onClick={() => focusHopRoute(guide)}
                            title={
                              isFocusedGuide
                                ? '이 기준별 호핑 경로 보기 해제'
                                : hopGuides.length > 1
                                ? '이 기준별에서 대상 천체까지의 호핑 경로만 단독 보기 (다시 클릭 시 해제)'
                                : '출발 별자리 항성과 대상 천체 경로 보기 (다시 클릭 시 해제)'
                            }
                            aria-pressed={isFocusedGuide}
                            className={`px-1.5 py-0.5 border text-[9.5px] tracking-[-0.05em] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                              isFocusedGuide ? ui.buttonActive : ui.buttonIdle
                            }`}
                            style={{ borderRadius: '4px' }}
                          >
                            보기
                          </button>
                        </div>
                      </div>
                      <div
                        className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums ${ui.textMuted}`}
                      >
                        {`이격 ${guide.distanceDeg.toFixed(2)}° · 방위 ${guide.paDeg.toFixed(0)}° (${getCompassDirection(guide.paDeg, nameLanguage)})`}
                      </div>
                      {guide.note && (
                        <div
                          className={`text-[10px] tracking-[-0.03em] leading-snug break-keep ${ui.textMuted}`}
                        >
                          {guide.note}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div
                className={
                  hopGuides.length > 1 && onStartStarHopFromGuide
                    ? 'grid grid-cols-2 gap-1'
                    : 'flex flex-col gap-1'
                }
              >
                {hopGuides.length > 1 && (
                  <button
                    type="button"
                    onClick={focusAllHopRoutes}
                    title="모든 기준별의 호핑 경로를 한눈에 보기"
                    className={`py-1 px-1.5 border text-[10px] tracking-[-0.05em] font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                      optics.showStarHop && !activeHopAnchorId && !activeStarHopStartId
                        ? ui.buttonActive
                        : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    {hopGuides.length === 2
                      ? '두 경로 한눈에'
                      : `전체 ${hopGuides.length}경로 보기`}
                  </button>
                )}
                {onStartStarHopFromGuide && (
                  <button
                    type="button"
                    onClick={() => onStartStarHopFromGuide(focusedGuideForStep)}
                    title={`${focusedStarLabel}에서 중간별 패턴을 따라가는 단계별 호핑 경로 보기`}
                    className={`py-1 px-1.5 border text-[10px] tracking-[-0.05em] font-medium transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap truncate ${
                      activeStarHopStartId ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    <Route className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {hopGuides.length > 1
                        ? activeHopAnchorId
                          ? `${focusedStarLabel} 단계별`
                          : '단계별 호핑'
                        : '단계별 호핑 (중간별 경로)'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Observed Status & Observation Logs for Selected Object */}
        <div className={`border p-2 space-y-2 ${ui.border}`} style={{ borderRadius: '6px' }}>
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={`font-semibold flex items-center gap-1 whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}
            >
              <BookOpen className="w-3 h-3 shrink-0" />
              <span>관측 여부 · 기록</span>
              {objectLogs.length > 0 && (
                <span className={`font-mono text-[9.5px] ${ui.textMuted}`}>
                  ({objectLogs.length})
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => (detailLogDraft ? setDetailLogDraft(null) : openNewDetailLog())}
              className={`px-1.5 py-0.5 border text-[9.5px] font-medium flex items-center gap-0.5 whitespace-nowrap shrink-0 transition-colors ${
                detailLogDraft ? ui.buttonIdle : ui.buttonActive
              }`}
              style={{ borderRadius: '4px' }}
            >
              {detailLogDraft ? (
                <>
                  <X className="w-2.5 h-2.5" />
                  <span>닫기</span>
                </>
              ) : (
                <>
                  <Plus className="w-2.5 h-2.5" />
                  <span>기록 작성</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => onToggleObjectObserved(targetMeta, !isObserved)}
            className={`w-full py-1.5 px-2 border text-[10.5px] font-semibold flex items-center justify-between gap-1.5 transition-colors ${
              isObserved
                ? theme === 'white'
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                  : theme === 'red'
                  ? 'bg-[#2A0505] border-[#DC2626] text-[#FF6B6B]'
                  : 'bg-emerald-950/60 border-emerald-500/60 text-emerald-300'
                : ui.buttonIdle
            }`}
            style={{ borderRadius: '5px' }}
          >
            <span className="flex items-center gap-1.5">
              {isObserved ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Circle className="w-3.5 h-3.5 shrink-0 opacity-60" />
              )}
              <span>{isObserved ? '관측 완료' : '미관측 (클릭하여 완료 표시)'}</span>
            </span>
            {isObserved && explicitStatus?.updatedAt && (
              <span className="font-mono text-[9px] opacity-75">
                {formatObservationDateTime(explicitStatus.updatedAt).slice(0, 10)}
              </span>
            )}
          </button>

          {detailLogDraft && (
            <form
              onSubmit={handleSaveDetailLog}
              className={`border p-2 space-y-1.5 ${ui.panelMuted} ${ui.border}`}
              style={{ borderRadius: '5px' }}
            >
              <div className="space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <label className={`text-[9.5px] ${ui.textMuted}`}>관측 일시</label>
                  <button
                    type="button"
                    onClick={() =>
                      setDetailLogDraft({
                        ...detailLogDraft,
                        observedAtLocal: toDateTimeLocalValue(Date.now()),
                      })
                    }
                    className={`text-[9px] underline underline-offset-2 ${ui.accentText}`}
                  >
                    현재 시각
                  </button>
                </div>
                <input
                  type="datetime-local"
                  value={detailLogDraft.observedAtLocal}
                  onChange={(e) =>
                    setDetailLogDraft({
                      ...detailLogDraft,
                      observedAtLocal: e.target.value,
                    })
                  }
                  className={`w-full px-1.5 py-1 border text-[10px] font-mono ${ui.input}`}
                  style={{ borderRadius: '4px' }}
                />
              </div>

              <div className="space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <label className={`text-[9.5px] ${ui.textMuted}`}>관측 장소</label>
                  {savedSites.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          setDetailLogDraft({
                            ...detailLogDraft,
                            location: e.target.value,
                          });
                        }
                      }}
                      aria-label="저장된 관측지 선택"
                      className={`max-w-[120px] px-1 py-0.5 border text-[9px] ${ui.input}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <option value="">관측지 선택…</option>
                      {savedSites.map((site) => (
                        <option key={site.id} value={site.name}>
                          {site.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <input
                  type="text"
                  value={detailLogDraft.location}
                  onChange={(e) =>
                    setDetailLogDraft({ ...detailLogDraft, location: e.target.value })
                  }
                  placeholder="예: 강원 화천 조경철천문대"
                  className={`w-full px-1.5 py-1 border text-[10px] ${ui.input}`}
                  style={{ borderRadius: '4px' }}
                />
              </div>

              <div className="space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <label className={`text-[9.5px] ${ui.textMuted}`}>사용 장비</label>
                  {activeEquipSummary && (
                    <button
                      type="button"
                      onClick={() =>
                        setDetailLogDraft({
                          ...detailLogDraft,
                          equipment: activeEquipSummary,
                        })
                      }
                      className={`text-[9px] underline underline-offset-2 ${ui.accentText}`}
                    >
                      활성 장비
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={detailLogDraft.equipment}
                  onChange={(e) =>
                    setDetailLogDraft({ ...detailLogDraft, equipment: e.target.value })
                  }
                  placeholder="예: 150mm 뉴턴 + 25mm 아이피스"
                  className={`w-full px-1.5 py-1 border text-[10px] ${ui.input}`}
                  style={{ borderRadius: '4px' }}
                />
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <select
                  value={detailLogDraft.seeing}
                  onChange={(e) =>
                    setDetailLogDraft({
                      ...detailLogDraft,
                      seeing: e.target.value as ObservationSeeingGrade,
                    })
                  }
                  aria-label="시상 등급"
                  className={`flex-1 px-1.5 py-1 border text-[9.5px] ${ui.input}`}
                  style={{ borderRadius: '4px' }}
                >
                  {SEEING_OPTIONS.map((opt) => (
                    <option key={opt.value || 'none'} value={opt.value}>
                      시상: {opt.label}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-0.5 shrink-0">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() =>
                        setDetailLogDraft({
                          ...detailLogDraft,
                          rating: detailLogDraft.rating === n ? 0 : n,
                        })
                      }
                      className="p-0.5"
                      title={`별점 ${n}점`}
                    >
                      <Star
                        className={`w-3 h-3 ${
                          n <= detailLogDraft.rating
                            ? theme === 'red'
                              ? 'fill-red-500 text-red-500'
                              : 'fill-amber-400 text-amber-400'
                            : ui.textMuted
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={3}
                value={detailLogDraft.notes}
                onChange={(e) =>
                  setDetailLogDraft({ ...detailLogDraft, notes: e.target.value })
                }
                placeholder="관측 소감, 보인 형태, 배율·필터 느낌 등..."
                className={`w-full p-1.5 border text-[10px] leading-snug resize-y ${ui.input}`}
                style={{ borderRadius: '4px' }}
              />

              <div className="flex items-center justify-end gap-1">
                <button
                  type="button"
                  onClick={() => setDetailLogDraft(null)}
                  className={`px-2 py-1 border text-[9.5px] ${ui.buttonIdle}`}
                  style={{ borderRadius: '4px' }}
                >
                  취소
                </button>
                <button
                  type="submit"
                  className={`px-2 py-1 border text-[9.5px] font-semibold ${ui.buttonActive}`}
                  style={{ borderRadius: '4px' }}
                >
                  {detailLogDraft.id ? '수정 저장' : '기록 저장'}
                </button>
              </div>
            </form>
          )}

          {objectLogs.length > 0 ? (
            <div className={`divide-y ${ui.divider}`}>
              {objectLogs.map((log) => {
                const seeingTxt = getSeeingLabel(log.seeing);
                return (
                  <div key={log.id} className="py-1.5 first:pt-0.5 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[9.5px] tabular-nums ${ui.textSecondary}`}
                      >
                        <Calendar className={`w-2.5 h-2.5 shrink-0 ${ui.textMuted}`} />
                        <span>{formatObservationDateTime(log.observedAt)}</span>
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {seeingTxt && (
                          <span className={`text-[9px] font-mono ${ui.accentText}`}>
                            {seeingTxt}
                          </span>
                        )}
                        {log.rating && log.rating > 0 ? (
                          <span
                            className={`text-[9px] ${
                              theme === 'red' ? 'text-red-400' : 'text-amber-400'
                            }`}
                          >
                            {'★'.repeat(log.rating)}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openEditDetailLog(log)}
                          title="기록 수정"
                          className={`p-0.5 ${ui.textMuted} hover:opacity-100`}
                        >
                          <Pencil className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteObservationLog(log.id)}
                          title="기록 삭제"
                          className={`p-0.5 ${ui.textMuted} hover:text-rose-400`}
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                    {(log.location || log.equipment) && (
                      <div className={`space-y-0.5 text-[9.5px] ${ui.textMuted}`}>
                        {log.location && (
                          <div className="flex items-center gap-1 min-w-0">
                            <MapPin className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{log.location}</span>
                          </div>
                        )}
                        {log.equipment && (
                          <div className="flex items-center gap-1 min-w-0">
                            <Wrench className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{log.equipment}</span>
                          </div>
                        )}
                      </div>
                    )}
                    {log.notes && (
                      <p
                        className={`text-[10px] leading-snug whitespace-pre-wrap break-keep ${ui.textPrimary}`}
                      >
                        {log.notes}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            !detailLogDraft && (
              <p className={`text-[10px] leading-snug break-keep ${ui.textMuted}`}>
                아직 기록이 없습니다. ‘기록 작성’을 눌러 일시·장소·장비·관측 내용을 남겨보세요.
              </p>
            )
          )}

          <button
            type="button"
            onClick={onOpenObservationLogsTab}
            className={`w-full py-1 px-1.5 border text-[9.5px] tracking-[-0.04em] font-medium transition-colors ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            전체 관측기록 탭에서 관리 ({observationLogStore.logs.length}건) →
          </button>
        </div>
          </>
        )}
      </div>

      <TargetShareModal
        open={shareOpen}
        theme={theme}
        onClose={() => setShareOpen(false)}
        data={{
          selected,
          primaryTitle: objectNamesSummary.primaryTitle,
          conLabel: objectNamesSummary.conLabel,
          designations: objectNamesSummary.designations,
          altDeg: selectedAltAz.altDeg,
          azDeg: selectedAltAz.azDeg,
          altProfile,
          hopGuides: orderedHopGuidesForShare,
          observer,
          obsTimeMs,
          nameLanguage,
          activeEquipSummary,
        }}
      />

      {dsoPhotoModalOpen &&
        dsoPhotoPreview &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
            onClick={() => setDsoPhotoModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label={`${objectNamesSummary.primaryTitle} 천체 사진`}
          >
            <div
              className={`border shadow-2xl overflow-hidden max-w-[440px] w-full ${ui.panel}`}
              style={{ borderRadius: '10px' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={`flex items-center justify-between gap-2 px-3 py-2 border-b ${ui.divider}`}>
                <div className="min-w-0">
                  <div className={`text-[12.5px] font-semibold truncate ${ui.textPrimary}`}>
                    {objectNamesSummary.primaryTitle}
                  </div>
                  <div className={`text-[10px] ${ui.textMuted}`}>
                    DSS2 Color 광학 실사 · 시야{' '}
                    {dsoPhotoPreview.fovArcmin >= 60
                      ? `${(dsoPhotoPreview.fovArcmin / 60).toFixed(2)}°`
                      : `${dsoPhotoPreview.fovArcmin.toFixed(1)}′`}{' '}
                    ×{' '}
                    {dsoPhotoPreview.fovArcmin >= 60
                      ? `${(dsoPhotoPreview.fovArcmin / 60).toFixed(2)}°`
                      : `${dsoPhotoPreview.fovArcmin.toFixed(1)}′`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDsoPhotoModalOpen(false)}
                  aria-label="사진 닫기"
                  className={`p-1 border transition-colors cursor-pointer shrink-0 ${ui.buttonIdle}`}
                  style={{ borderRadius: '4px' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="relative bg-black aspect-square w-full">
                <img
                  src={dsoPhotoPreview.largeUrl}
                  alt={objectNamesSummary.primaryTitle}
                  className={`w-full h-full object-contain ${
                    theme === 'red'
                      ? 'grayscale sepia hue-rotate-[-50deg] saturate-[3.5] brightness-75'
                      : ''
                  }`}
                />
                <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/65 text-[9.5px] font-mono text-white/80">
                  CDS Aladin · DSS2 Color (N↑ E←)
                </span>
              </div>
            </div>
          </div>,
          document.body
        )}

      {planetSimExpanded &&
        hasPlanetSimulator &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-5"
            onClick={() => setPlanetSimExpanded(false)}
            role="dialog"
            aria-modal="true"
            aria-label={planetSimMeta.modalAria}
          >
            <div
              className={`border shadow-2xl flex flex-col overflow-hidden w-full max-w-[1040px] max-h-[90vh] ${ui.panel}`}
              style={{ borderRadius: '10px' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className={`flex items-center justify-between gap-2 px-3.5 py-2.5 border-b shrink-0 ${ui.divider}`}
              >
                <div className="min-w-0">
                  <div className={`text-[13px] font-semibold truncate ${ui.textPrimary}`}>
                    {planetSimMeta.modalTitle}
                  </div>
                  <div className={`text-[10.5px] ${ui.textMuted}`}>
                    {planetSimMeta.modalSubtitle}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPlanetSimExpanded(false)}
                  aria-label="시뮬레이터 확대 창 닫기"
                  className={`p-1.5 border transition-colors cursor-pointer shrink-0 ${ui.buttonIdle}`}
                  style={{ borderRadius: '5px' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto astro-scroll p-3.5 text-[11.5px]">
                {isJupiterSelected ? (
                  <JupiterSimulatorPanel
                    chartTimestampMs={obsTimeMs}
                    observerLatDeg={observer.lat}
                    observerLonDeg={observer.lon}
                    theme={theme}
                    expanded={true}
                    onToggleExpanded={() => setPlanetSimExpanded(false)}
                    onApplyToChartTime={onScrubTime}
                  />
                ) : isSaturnSelected ? (
                  <SaturnSimulatorPanel
                    chartTimestampMs={obsTimeMs}
                    observerLatDeg={observer.lat}
                    observerLonDeg={observer.lon}
                    theme={theme}
                    expanded={true}
                    onToggleExpanded={() => setPlanetSimExpanded(false)}
                    onApplyToChartTime={onScrubTime}
                  />
                ) : isMarsSelected ? (
                  <MarsSimulatorPanel
                    chartTimestampMs={obsTimeMs}
                    observerLatDeg={observer.lat}
                    observerLonDeg={observer.lon}
                    theme={theme}
                    expanded={true}
                    onToggleExpanded={() => setPlanetSimExpanded(false)}
                    onApplyToChartTime={onScrubTime}
                  />
                ) : isMercurySelected || isVenusSelected ? (
                  <InferiorPlanetSimulatorPanel
                    key={`exp_${isMercurySelected ? 'Mercury' : 'Venus'}`}
                    planetId={isMercurySelected ? 'Mercury' : 'Venus'}
                    chartTimestampMs={obsTimeMs}
                    observerLatDeg={observer.lat}
                    observerLonDeg={observer.lon}
                    theme={theme}
                    expanded={true}
                    onToggleExpanded={() => setPlanetSimExpanded(false)}
                    onApplyToChartTime={onScrubTime}
                  />
                ) : isUranusSelected || isNeptuneSelected ? (
                  <IceGiantSimulatorPanel
                    key={`exp_${isUranusSelected ? 'Uranus' : 'Neptune'}`}
                    planetId={isUranusSelected ? 'Uranus' : 'Neptune'}
                    chartTimestampMs={obsTimeMs}
                    observerLatDeg={observer.lat}
                    observerLonDeg={observer.lon}
                    catalogs={catalogs}
                    theme={theme}
                    expanded={true}
                    onToggleExpanded={() => setPlanetSimExpanded(false)}
                    onApplyToChartTime={onScrubTime}
                  />
                ) : isAsteroidOrDwarfSelected && selected.kind === 'planet' ? (
                  <AsteroidSimulatorPanel
                    key={`exp_${selected.data.id}`}
                    body={selected.data}
                    chartTimestampMs={obsTimeMs}
                    catalogs={catalogs}
                    theme={theme}
                    expanded={true}
                    onToggleExpanded={() => setPlanetSimExpanded(false)}
                    onApplyToChartTime={onScrubTime}
                  />
                ) : isCometSelected && selected.kind === 'planet' ? (
                  <CometSimulatorPanel
                    key={`exp_${selected.data.id}`}
                    body={selected.data}
                    chartTimestampMs={obsTimeMs}
                    observerLatDeg={observer.lat}
                    observerLonDeg={observer.lon}
                    catalogs={catalogs}
                    theme={theme}
                    expanded={true}
                    onToggleExpanded={() => setPlanetSimExpanded(false)}
                    onApplyToChartTime={onScrubTime}
                  />
                ) : null}
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
