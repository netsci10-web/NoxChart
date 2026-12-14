import React, { useEffect, useRef, useState, useCallback, forwardRef, useImperativeHandle } from 'react';
import {
  ArrowUpRight,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  Circle,
  Compass,
  Crosshair,
  FlipHorizontal2,
  FlipVertical2,
  Hexagon,
  Info,
  Layers,
  Lock,
  Map as MapIcon,
  MapPin,
  Minus,
  MousePointer2,
  Plus,
  RefreshCw,
  Route,
  Ruler,
  Search,
  Settings2,
  SlidersHorizontal,
  Spline,
  Star as StarIcon,
  StickyNote,
  Sun,
  Target,
  Telescope,
  Trash2,
  Trophy,
  Type,
  Undo2,
  Unlock,
  Waypoints,
  WifiOff,
  X,
  GripVertical,
} from 'lucide-react';
import { useDraggablePanel } from '../hooks/useDraggablePanel';
import { CatalogSnapshot, GAIA_LIVE_MAX_FSZ } from '../data/catalogLoader';
import {
  AsterismDraftState,
  AsterismGroup,
  AsterismObject,
  AsterismSnapPreview,
  AsterismStoreState,
  AsterismTool,
  AsterismToolboxPopover,
  AsterismVertex,
  CaldwellEntry,
  ChallengeTrack,
  ChartHoverPreview,
  ChartViewState,
  DEFAULT_SENSOR_EXPORT_CAPTION,
  DeepSkyObject,
  DwarfChartOverlayState,
  EquipmentPointingOverlay,
  HipsSettings,
  LayerSettings,
  ObserverConfig,
  ObservingSessionEntry,
  OpticsLabelDirection,
  OpticsSettings,
  RulerMeasurement,
  RulerPoint,
  ScreenTarget,
  SelectedItem,
  StarHopAnchor,
  StarHopRoute,
  ThemeMode,
  UiThemePresetId,
} from '../types/astronomy';
import {
  angularDistanceDeg,
  createProjectionParams,
  DEG2RAD,
  equatorialToHorizontal,
  formatAngularDistanceDMS,
  formatCardinalLabel,
  formatDec,
  formatRA,
  getCompassDirection,
  getDsoTypeLabel,
  getHorizonSensorScreenAngleDeg,
  getLSTDeg,
  getProjectionPerspectiveD,
  getStereographicRadiusPx,
  panProjectionCenter,
  positionAngleDeg,
  projectRadialFactor,
  projectStereographic,
  RAD2DEG,
  unprojectRadialAngle,
  unprojectStereographic,
} from '../utils/astronomy';
import {
  computeNoteBoxLayout,
  destinationPointSpherical,
  formatLinkedReticleTitle,
  hitTestAsterismNote,
  hitTestAsterisms,
  isLightHexColor,
} from '../utils/asterismRenderer';
import { formatCatalogCode, formatObjectDisplayName } from '../utils/catalogNames';
import { renderStarChart, RenderResult } from '../utils/chartRenderer';
import { subscribeConstellationArtLoad } from '../utils/constellationArtRenderer';
import { getPlanetRenderer } from '../utils/planetRenderer';
import {
  getSolarSystemBodies,
  resolveCenterTargetBody,
  resolveSelectedCenterCoords,
  subscribeMpcAsteroids,
} from '../utils/solarSystem';
import { getUiTheme } from '../utils/themeClasses';
import { AsterismToolbox } from './AsterismToolbox';
import { HipsBackground, HipsBackgroundHandle } from './HipsBackground';
import { LunarToolMode } from './LunarToolModal';
import { SolarWeatherTab } from './SolarWeatherPanel';
import { WideFieldInset } from './WideFieldInset';

export interface StarChartCanvasHandle {
  exportPng: () => void;
  exportSensorFovPng: (equipmentName?: string) => Promise<void>;
  renderPrintableChart: (options?: {
    title?: string;
    mode?: 'as-is' | 'inverted';
    sensorFovOnly?: boolean;
    sensorEquipmentLabel?: string;
    /** Inverted mode only: keep the HiPS photo as a negative (dark sky features on white). */
    negativeHips?: boolean;
    negativeHipsOpacity?: number;
  }) => string | null;
  cancelSmoothCenter: () => void;
  smoothCenterOn: (
    targetRaDeg: number,
    targetDecDeg: number,
    options?: {
      targetFsz?: number;
      durationMs?: number;
      arcZoomOut?: boolean;
      onComplete?: () => void;
    }
  ) => void;
}

interface StarChartCanvasProps {
  view: ChartViewState;
  theme: ThemeMode;
  uiThemePreset?: UiThemePresetId;
  layers: LayerSettings;
  optics: OpticsSettings;
  observer: ObserverConfig;
  hips: HipsSettings;
  catalogs: CatalogSnapshot;
  selected: SelectedItem | null;
  centerLocked?: boolean;
  solarTrails?: Record<string, number>;
  sessionIds: Set<string>;
  sessionPlan: ObservingSessionEntry[];
  challenges: ChallengeTrack[];
  hoverPreview?: ChartHoverPreview | null;
  leftDrawerOpen?: boolean;
  rightDrawerOpen?: boolean;
  challengePickMode?: boolean;
  challengePickAllowEmpty?: boolean;
  challengeDraftCount?: number;
  onChangeView: (updater: (prev: ChartViewState) => ChartViewState) => void;
  onSelect: (
    item: SelectedItem | null,
    options?: {
      hideSelectionMark?: boolean;
      toggleDetailIfSame?: boolean;
      forceOpenDetail?: boolean;
    }
  ) => void;
  onUnlockCenter?: () => void;
  onUserCameraInteract?: () => void;
  onChallengeChartPick?: (pick: {
    item: SelectedItem | null;
    raDeg: number;
    decDeg: number;
  }) => void;
  onUndoChallengeCheckpoint?: () => void;
  // Angular Distance Ruler Tool (척도)
  rulerMode?: boolean;
  rulerMeasurement?: RulerMeasurement | null;
  onRulerPickPoint?: (point: RulerPoint) => void;
  onClearRuler?: () => void;
  onCloseRulerMode?: () => void;
  // Interactive Star Hopping Guide (스타 호핑)
  starHopMode?: boolean;
  starHopStart?: StarHopAnchor | null;
  starHopTarget?: StarHopAnchor | null;
  starHopRoute?: StarHopRoute | null;
  starHopActiveLegIndex?: number | null;
  starHopShowFinderCircles?: boolean;
  starHopCleanView?: boolean;
  starHopMagLimit?: number;
  starHopDsoMagLimit?: number;
  starHopMagOffset?: number;
  starHopMagTempActive?: boolean;
  onStarHopChangeMagOffset?: (nextMagOffset: number) => void;
  onStarHopResetMagOffset?: () => void;
  onStarHopPickAnchor?: (anchor: StarHopAnchor) => void;
  onStarHopSelectLeg?: (legIndex: number | null) => void;
  onStarHopFitRoute?: () => void;
  onStarHopToggleFinderCircles?: () => void;
  onStarHopToggleCleanView?: () => void;
  onClearStarHop?: () => void;
  onCloseStarHopMode?: () => void;
  onToggleStarHopMode?: () => void;
  onToggleAsterismMode?: () => void;
  onOpenQuickSearch?: () => void;
  onOpenLunarTool?: (mode: LunarToolMode) => void;
  onOpenSolarWeather?: (tab?: SolarWeatherTab) => void;
  onToggleSessionItem?: (item: SelectedItem, targetListId?: string) => void;
  onJumpCardinal?: (azDeg: number) => void;
  dwarfConnected?: boolean;
  dwarfCalibrating?: boolean;
  dwarfScopeLocked?: boolean;
  dwarfSynced?: boolean;
  dwarfSyncedTargetName?: string | null;
  dwarfOverlay?: DwarfChartOverlayState | null;
  equipmentPointing?: EquipmentPointingOverlay | null;
  onOpenDwarfControl?: () => void;
  onDwarfStartCalibration?: () => void;
  onDwarfStopCalibration?: () => void;
  onToggleDwarfScopeLock?: () => void;
  onDwarfDisconnect?: () => void;
  onDwarfGotoPoint?: (payload: {
    name: string;
    raHours: number;
    decDeg: number;
    target?: SelectedItem | null;
  }) => void;
  onDwarfSyncPoint?: (payload: {
    name: string;
    raHours: number;
    decDeg: number;
    target?: SelectedItem | null;
  }) => void;
  // Custom Asterism & Star Chain Drawing Mode
  asterismMode: boolean;
  asterismStore: AsterismStoreState;
  asterismTool: AsterismTool;
  asterismPopover: AsterismToolboxPopover;
  asterismSelectedId: string | null;
  asterismDraft: AsterismDraftState | null;
  asterismCanUndo: boolean;
  asterismCanRedo: boolean;
  onChangeAsterismTool: (tool: AsterismTool) => void;
  onChangeAsterismPopover: (next: AsterismToolboxPopover) => void;
  onOpenAsterismShapeProps: (asterismId: string, objectId: string) => void;
  onSelectAsterism: (id: string | null) => void;
  onAddAsterismDraftPoint: (vertex: AsterismVertex) => void;
  onFinishAsterismDraft: () => void;
  onUndoAsterismDraftPoint: () => void;
  onCancelAsterismDraft: () => void;
  onCreateAsterismLabel: (vertex: AsterismVertex) => void;
  onCreateAsterismNote: (vertex: AsterismVertex) => string;
  onLiveEditAsterismNote: (objectId: string, memo: string) => void;
  onToggleAsterismNoteCollapsed: (objectId: string) => void;
  onCreateAsterismCircle: (
    center: AsterismVertex,
    radiusDeg: number,
    linkedOptions?: {
      lineWidth?: number;
      opacity?: number;
      linkedTitle?: string;
      linkedTitleDirection?: OpticsLabelDirection;
    },
    explicitEdge?: AsterismVertex
  ) => void;
  onStartNewAsterismFromStar: (vertex: AsterismVertex) => void;
  onMoveAsterismVertex: (objectId: string, vertexIndex: number, vertex: AsterismVertex) => void;
  onInsertAsterismVertex: (objectId: string, segmentIndex: number, vertex: AsterismVertex) => void;
  onDeleteAsterismVertex: (objectId: string, vertexIndex: number) => void;
  onCommitAsterismDrag: () => void;
  onUndoAsterism: () => void;
  onRedoAsterism: () => void;
  onCloseAsterismMode: () => void;
  onUpdateAsterismObject: (id: string, patch: Partial<AsterismObject>) => void;
  onDeleteAsterismObject: (id: string) => void;
  onUpdateAsterismSettings: (patch: Partial<AsterismStoreState['settings']>) => void;
  onSetAsterismActiveLayer: (layerId: string) => void;
  onToggleAsterismLayerVisible: (layerId: string) => void;
  onCreateAsterismLayer: (name: string) => void;
  onRenameAsterismLayer: (layerId: string, name: string) => void;
  onDeleteAsterismLayer: (layerId: string) => void;
  onSetActiveAsterism: (asterismId: string | null) => void;
  onCreateAsterismGroup: (name?: string) => string;
  onRequestNewAsterism?: (defaultLayerId?: string) => void;
  onUpdateAsterismGroup: (asterismId: string, patch: Partial<AsterismGroup>) => void;
  onDeleteAsterismGroup: (asterismId: string) => void;
  onToggleAsterismGroupVisible: (asterismId: string) => void;
  onApplyDefaultsToAsterismGroup: (asterismId: string) => void;
  onSaveAsterismGroupView: (asterismId: string) => void;
  onFocusAsterismGroup: (grp: AsterismGroup) => void;
  onLoadAsterismPresets: () => number;
  onImportAsterismBundle: (
    layers: AsterismStoreState['layers'],
    asterisms: AsterismGroup[],
    objects: AsterismObject[]
  ) => { addedCount: number };
  onChangeOptics: (updater: (prev: OpticsSettings) => OpticsSettings) => void;
}

const MIN_FSZ_DEG = 0.008;

function formatExportDateTime(timestampMs: number): string {
  const d = new Date(timestampMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDsoFooterName(dso: DeepSkyObject, caldwellId?: string): string {
  const primaryCode =
    caldwellId && !/^M\d+$/i.test(dso.id) ? `${caldwellId} (${dso.id})` : dso.id;
  const common = dso.koName || dso.name;
  return common ? `${primaryCode} ${common}` : primaryCode;
}

function formatSelectedFooterObject(
  selected: SelectedItem,
  caldwell: CaldwellEntry[]
): { label: string; conAbbr?: string } {
  if (selected.kind === 'dso') {
    const dso = selected.data;
    const calMatch = caldwell.find(
      (c) =>
        c.id.replace(/\s+/g, '').toUpperCase() === dso.id.replace(/\s+/g, '').toUpperCase() ||
        (dso.altId &&
          c.id.replace(/\s+/g, '').toUpperCase() === dso.altId.replace(/\s+/g, '').toUpperCase())
    );
    return {
      label: formatDsoFooterName(dso, calMatch?.caldwellId),
      conAbbr: dso.con,
    };
  }
  if (selected.kind === 'planet') {
    const b = selected.data;
    return {
      label: b.name && b.name !== b.koName ? `${b.koName} (${b.name})` : b.koName,
    };
  }
  if (selected.kind === 'double') {
    const ds = selected.data;
    const common = ds.koName || ds.name || ds.bayer;
    return {
      label: common ? `${common} (${ds.disc})` : ds.disc,
      conAbbr: ds.con,
    };
  }
  const st = selected.data;
  const common = st.koName || st.name || st.bayer || st.id;
  return {
    label:
      st.koName && st.bayer && st.koName !== st.bayer ? `${st.koName} (${st.bayer})` : common,
    conAbbr: st.con,
  };
}

function findCenterNamedObject(
  centerRaDeg: number,
  centerDecDeg: number,
  sensorMinDeg: number,
  observer: ObserverConfig,
  catalogs: CatalogSnapshot,
  selected: SelectedItem | null
): { label: string; conAbbr?: string } | null {
  const baseThresholdDeg = Math.min(0.45, Math.max(0.05, sensorMinDeg * 0.14));

  // 1. Prefer the currently selected object if it is centered in the sensor frame
  if (selected) {
    const dist = angularDistanceDeg(
      centerRaDeg,
      centerDecDeg,
      selected.data.ra,
      selected.data.dec
    );
    const dsoRadiusDeg =
      selected.kind === 'dso'
        ? Math.min(2.0, ((selected.data.majAx || 0) / 60) * 0.55)
        : 0;
    if (dist <= Math.max(baseThresholdDeg, dsoRadiusDeg)) {
      return formatSelectedFooterObject(selected, catalogs.caldwell);
    }
  }

  // 2. Solar System objects (Sun, Moon, Planets, Dwarf Planets, Asteroids, Planetary Moons)
  const solarBodies = getSolarSystemBodies(observer.timestampMs);
  let bestSolar: { label: string; dist: number } | null = null;
  for (const body of solarBodies) {
    const dist = angularDistanceDeg(centerRaDeg, centerDecDeg, body.ra, body.dec);
    const bodyRadiusDeg =
      body.id === 'Sun' || body.id === 'Moon' ? 0.35 : baseThresholdDeg;
    if (dist <= Math.max(baseThresholdDeg, bodyRadiusDeg)) {
      if (!bestSolar || dist < bestSolar.dist) {
        bestSolar = {
          label:
            body.name && body.name !== body.koName
              ? `${body.koName} (${body.name})`
              : body.koName,
          dist,
        };
      }
    }
  }
  if (bestSolar) {
    return { label: bestSolar.label };
  }

  // 3. Deep Sky Objects (Messier, Caldwell, NGC, IC, Dark Nebulae)
  const caldwellByKey = new Map<string, string>();
  for (const c of catalogs.caldwell) {
    caldwellByKey.set(c.id.replace(/\s+/g, '').toUpperCase(), c.caldwellId);
  }

  const bestDsoState: { best: { label: string; conAbbr?: string; score: number } | null } = {
    best: null,
  };
  const evalDso = (dso: DeepSkyObject, explicitCaldwellId?: string) => {
    const dist = angularDistanceDeg(centerRaDeg, centerDecDeg, dso.ra, dso.dec);
    const radiusDeg = Math.min(2.0, ((dso.majAx || 0) / 60) * 0.55);
    const tol = Math.max(baseThresholdDeg, radiusDeg);
    if (dist > tol) return;

    const isMessier = /^M\d+$/i.test(dso.id);
    const calId =
      explicitCaldwellId ??
      caldwellByKey.get(dso.id.replace(/\s+/g, '').toUpperCase()) ??
      (dso.altId ? caldwellByKey.get(dso.altId.replace(/\s+/g, '').toUpperCase()) : undefined);
    const tierPenalty = isMessier ? 0 : calId ? 0.04 : dso.type !== 'DARK' ? 0.09 : 0.14;
    const normDist = dist / Math.max(0.02, tol);
    const magPenalty = Math.max(0, Math.min(18, dso.mag || 12)) * 0.015;
    const score = normDist + tierPenalty + magPenalty;
    if (!bestDsoState.best || score < bestDsoState.best.score) {
      bestDsoState.best = {
        label: formatDsoFooterName(dso, calId),
        conAbbr: dso.con,
        score,
      };
    }
  };

  for (const c of catalogs.caldwell) evalDso(c, c.caldwellId);
  for (const dso of catalogs.dsosBright) evalDso(dso);
  for (const dso of catalogs.dsosDeep) evalDso(dso);
  for (const dso of catalogs.darkNebulae) evalDso(dso);
  if (bestDsoState.best) {
    return { label: bestDsoState.best.label, conAbbr: bestDsoState.best.conAbbr };
  }

  // 4. WDS Double & Multiple Stars
  const tightStarTol = Math.min(0.25, Math.max(0.035, sensorMinDeg * 0.1));
  let bestDouble: { label: string; conAbbr?: string; score: number } | null = null;
  for (const ds of catalogs.doubleStars) {
    const dist = angularDistanceDeg(centerRaDeg, centerDecDeg, ds.ra, ds.dec);
    if (dist > tightStarTol) continue;
    const score = dist * 4 + (ds.mag || 8) * 0.05;
    if (!bestDouble || score < bestDouble.score) {
      const common = ds.koName || ds.name || ds.bayer;
      bestDouble = {
        label: common ? `${common} (${ds.disc})` : ds.disc,
        conAbbr: ds.con,
        score,
      };
    }
  }
  if (bestDouble) {
    return { label: bestDouble.label, conAbbr: bestDouble.conAbbr };
  }

  // 5. Named / Bayer Bright Stars
  let bestStar: { label: string; conAbbr?: string; score: number } | null = null;
  for (const st of catalogs.brightStars) {
    if (!st.koName && !st.name && !st.bayer) continue;
    const dist = angularDistanceDeg(centerRaDeg, centerDecDeg, st.ra, st.dec);
    if (dist > tightStarTol) continue;
    const score = dist * 4 + (st.mag || 6) * 0.05;
    if (!bestStar || score < bestStar.score) {
      const primary = st.koName || st.name || st.bayer || st.id;
      bestStar = {
        label:
          st.koName && st.bayer && st.koName !== st.bayer
            ? `${st.koName} (${st.bayer})`
            : primary,
        conAbbr: st.con,
        score,
      };
    }
  }
  if (bestStar) {
    return { label: bestStar.label, conAbbr: bestStar.conAbbr };
  }

  return null;
}

function findConstellationLabel(
  centerRaDeg: number,
  centerDecDeg: number,
  preferredAbbr: string | undefined,
  catalogs: CatalogSnapshot
): string {
  const byAbbr = new Map(
    catalogs.constellations.map((c) => [c.abbr.toUpperCase(), c] as const)
  );

  if (preferredAbbr) {
    const matched = byAbbr.get(preferredAbbr.toUpperCase());
    if (matched) return `${matched.koName} (${matched.abbr})`;
  }

  // Determine exact IAU constellation from nearest cataloged bright star or DSO carrying `.con`
  let nearestCon: string | null = null;
  let nearestDist = 15;
  for (const st of catalogs.brightStars) {
    if (!st.con) continue;
    const d = angularDistanceDeg(centerRaDeg, centerDecDeg, st.ra, st.dec);
    if (d < nearestDist) {
      nearestDist = d;
      nearestCon = st.con;
    }
  }
  for (const dso of catalogs.dsosBright) {
    if (!dso.con) continue;
    const d = angularDistanceDeg(centerRaDeg, centerDecDeg, dso.ra, dso.dec);
    if (d < nearestDist) {
      nearestDist = d;
      nearestCon = dso.con;
    }
  }
  if (nearestCon) {
    const matched = byAbbr.get(nearestCon.toUpperCase());
    if (matched) return `${matched.koName} (${matched.abbr})`;
  }

  // Fallback to nearest constellation center
  let fallback = catalogs.constellations[0];
  let fallbackDist = Infinity;
  for (const c of catalogs.constellations) {
    const d = angularDistanceDeg(centerRaDeg, centerDecDeg, c.ra, c.dec);
    if (d < fallbackDist) {
      fallbackDist = d;
      fallback = c;
    }
  }
  return fallback ? `${fallback.koName} (${fallback.abbr})` : '';
}

export const StarChartCanvas = forwardRef<StarChartCanvasHandle, StarChartCanvasProps>(
  function StarChartCanvas(
    {
      view,
      theme,
      uiThemePreset,
      layers,
      optics,
      observer,
      hips,
      catalogs,
      selected,
      centerLocked = false,
      solarTrails,
      sessionIds,
      sessionPlan,
      challenges,
      hoverPreview = null,
      leftDrawerOpen = false,
      rightDrawerOpen = false,
      challengePickMode = false,
      challengePickAllowEmpty = true,
      challengeDraftCount = 0,
      onChangeView,
      onSelect,
      onUnlockCenter,
      onUserCameraInteract,
      onChallengeChartPick,
      onUndoChallengeCheckpoint,
      rulerMode = false,
      rulerMeasurement = null,
      onRulerPickPoint,
      onClearRuler,
      onCloseRulerMode,
      starHopMode = false,
      starHopStart = null,
      starHopTarget = null,
      starHopRoute = null,
      starHopActiveLegIndex = null,
      starHopShowFinderCircles = false,
      starHopCleanView = false,
      starHopMagLimit,
      starHopDsoMagLimit,
      starHopMagOffset,
      starHopMagTempActive = false,
      onStarHopChangeMagOffset,
      onStarHopResetMagOffset,
      onStarHopPickAnchor,
      onStarHopSelectLeg,
      onStarHopFitRoute,
      onStarHopToggleFinderCircles,
      onStarHopToggleCleanView,
      onClearStarHop,
      onCloseStarHopMode,
      onToggleStarHopMode,
      onToggleAsterismMode,
      onOpenQuickSearch,
      onOpenLunarTool,
      onOpenSolarWeather,
      onToggleSessionItem,
      onJumpCardinal,
      dwarfConnected = false,
      dwarfCalibrating = false,
      dwarfScopeLocked = false,
      dwarfSynced = false,
      dwarfSyncedTargetName = null,
      dwarfOverlay = null,
      equipmentPointing = null,
      onOpenDwarfControl,
      onDwarfStartCalibration,
      onDwarfStopCalibration,
      onToggleDwarfScopeLock,
      onDwarfDisconnect,
      onDwarfGotoPoint,
      onDwarfSyncPoint,
      asterismMode,
      asterismStore,
      asterismTool,
      asterismPopover,
      asterismSelectedId,
      asterismDraft,
      asterismCanUndo,
      asterismCanRedo,
      onChangeAsterismTool,
      onChangeAsterismPopover,
      onOpenAsterismShapeProps,
      onSelectAsterism,
      onAddAsterismDraftPoint,
      onFinishAsterismDraft,
      onUndoAsterismDraftPoint,
      onCancelAsterismDraft,
      onCreateAsterismLabel,
      onCreateAsterismNote,
      onLiveEditAsterismNote,
      onToggleAsterismNoteCollapsed,
      onCreateAsterismCircle,
      onStartNewAsterismFromStar,
      onMoveAsterismVertex,
      onInsertAsterismVertex,
      onDeleteAsterismVertex,
      onCommitAsterismDrag,
      onUndoAsterism,
      onRedoAsterism,
      onCloseAsterismMode,
      onUpdateAsterismObject,
      onDeleteAsterismObject,
      onUpdateAsterismSettings,
      onSetAsterismActiveLayer,
      onToggleAsterismLayerVisible,
      onCreateAsterismLayer,
      onRenameAsterismLayer,
      onDeleteAsterismLayer,
      onSetActiveAsterism,
      onCreateAsterismGroup,
      onRequestNewAsterism,
      onUpdateAsterismGroup,
      onDeleteAsterismGroup,
      onToggleAsterismGroupVisible,
      onApplyDefaultsToAsterismGroup,
      onSaveAsterismGroupView,
      onFocusAsterismGroup,
      onLoadAsterismPresets,
      onImportAsterismBundle,
      onChangeOptics,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const hipsRef = useRef<HipsBackgroundHandle>(null);
    const targetsRef = useRef<ScreenTarget[]>([]);
    const centerAnimRef = useRef<number | null>(null);
    const lastClickedTargetRef = useRef<{
      item: SelectedItem;
      timeMs: number;
      clientX: number;
      clientY: number;
    } | null>(null);
    const dragRef = useRef<{
      active: boolean;
      startX: number;
      startY: number;
      moved: boolean;
      startView: ChartViewState;
      startRotationDeg: number;
    } | null>(null);
    const vertexDragRef = useRef<{
      objectId: string;
      vertexIndex: number;
      moved: boolean;
    } | null>(null);
    const circleDragRef = useRef<{
      startX: number;
      startY: number;
      center: AsterismVertex;
      moved: boolean;
    } | null>(null);
    const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
    const pinchRef = useRef<{
      active: boolean;
      initialDist: number;
      initialMidX: number;
      initialMidY: number;
      initialView: ChartViewState;
    } | null>(null);

    const cancelCenterAnim = useCallback(() => {
      if (centerAnimRef.current !== null) {
        cancelAnimationFrame(centerAnimRef.current);
        centerAnimRef.current = null;
      }
    }, []);

    useEffect(() => () => cancelCenterAnim(), [cancelCenterAnim]);

    const [size, setSize] = useState({ width: 900, height: 680 });
    const [hoveredTarget, setHoveredTarget] = useState<ScreenTarget | null>(null);
    const [hoverNoteZone, setHoverNoteZone] = useState<'header' | 'body' | null>(null);
    const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
    const noteTextareaRef = useRef<HTMLTextAreaElement>(null);
    const [asterismHoverSnap, setAsterismHoverSnap] = useState<AsterismSnapPreview | null>(null);
    const [rulerHoverPoint, setRulerHoverPoint] = useState<RulerPoint | null>(null);
    const [starHopHoverAnchor, setStarHopHoverAnchor] = useState<StarHopAnchor | null>(null);
    // Movable overlay windows (drag the title area; NoxChart title click resets them)
    const starHopDrag = useDraggablePanel('star-hop-guide');
    const rulerDrag = useDraggablePanel('ruler-banner');
    const challengePickDrag = useDraggablePanel('challenge-pick-banner');
    const [contextMenu, setContextMenu] = useState<
      | {
          mode: 'chart';
          x: number;
          y: number;
          target: SelectedItem | null;
          raDeg?: number;
          decDeg?: number;
        }
      | {
          mode: 'asterism';
          x: number;
          y: number;
          target: SelectedItem | null;
          raDeg?: number;
          decDeg?: number;
          deleteTarget:
            | { kind: 'vertex'; objectId: string; vertexIndex: number }
            | { kind: 'object'; objectId: string }
            | null;
        }
      | null
    >(null);
    const contextMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      setContextMenu(null);
    }, [asterismMode]);

    // Auto-focus inline memo textarea when editing starts; close if note disappears or collapses
    useEffect(() => {
      if (!editingNoteId) return;
      const obj = asterismStore.objects.find(
        (o) => o.id === editingNoteId && o.type === 'note'
      );
      if (!obj || obj.noteCollapsed) {
        setEditingNoteId(null);
        return;
      }
      const raf = requestAnimationFrame(() => {
        const el = noteTextareaRef.current;
        if (el && document.activeElement !== el) {
          el.focus();
          const len = el.value.length;
          el.setSelectionRange(len, len);
        }
      });
      return () => cancelAnimationFrame(raf);
    }, [editingNoteId, asterismStore.objects]);
    const [pointerEq, setPointerEq] = useState<{ raDeg: number; decDeg: number } | null>(null);
    const [pointerScreen, setPointerScreen] = useState<{ x: number; y: number } | null>(null);
    const [renderStats, setRenderStats] = useState<{
      magLimit: number;
      dsoMagLimit: number;
      stars: number;
      gaiaStars: number;
      dsos: number;
      doubles: number;
      solar: number;
      northAngleDeg: number;
    }>({
      magLimit: 6.2,
      dsoMagLimit: 9.7,
      stars: 0,
      gaiaStars: 0,
      dsos: 0,
      doubles: 0,
      solar: 0,
      northAngleDeg: 0,
    });
    const [planetTexRev, setPlanetTexRev] = useState(0);
    const [mpcCatalogRev, setMpcCatalogRev] = useState(0);
    const [constellationArtRev, setConstellationArtRev] = useState(0);
    useEffect(() => {
      return subscribeMpcAsteroids(() => setMpcCatalogRev((r) => r + 1));
    }, []);
    useEffect(() => {
      return subscribeConstellationArtLoad(() => setConstellationArtRev((r) => r + 1));
    }, []);
    const [fovEditing, setFovEditing] = useState(false);
    const [fovInputDraft, setFovInputDraft] = useState('');
    const fovCancelRef = useRef(false);

    useEffect(() => {
      if (!contextMenu) return;
      const handleOutsidePointerDown = (e: PointerEvent) => {
        if (contextMenuRef.current && contextMenuRef.current.contains(e.target as Node)) {
          return;
        }
        setContextMenu(null);
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setContextMenu(null);
        }
      };
      const handleBlur = () => setContextMenu(null);
      window.addEventListener('pointerdown', handleOutsidePointerDown, true);
      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('blur', handleBlur);
      return () => {
        window.removeEventListener('pointerdown', handleOutsidePointerDown, true);
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('blur', handleBlur);
      };
    }, [contextMenu]);

    useEffect(() => {
      if (!asterismMode) {
        setAsterismHoverSnap(null);
        vertexDragRef.current = null;
      }
    }, [asterismMode]);

    useEffect(() => {
      if (!rulerMode) {
        setRulerHoverPoint(null);
      }
    }, [rulerMode]);

    useEffect(() => {
      if (!starHopMode) {
        setStarHopHoverAnchor(null);
      }
    }, [starHopMode]);

    useEffect(() => {
      return getPlanetRenderer().onTextureReady(() => {
        setPlanetTexRev((n) => n + 1);
      });
    }, []);

    const ui = getUiTheme(theme);

    const latestViewRef = useRef(view);
    latestViewRef.current = view;

    const smoothCenterOn = useCallback(
      (
        targetRaDeg: number,
        targetDecDeg: number,
        options?: {
          targetFsz?: number;
          durationMs?: number;
          arcZoomOut?: boolean;
          onComplete?: () => void;
        }
      ) => {
        cancelCenterAnim();
        const curView = latestViewRef.current;
        const startRaRad = curView.ra * 15 * DEG2RAD;
        const startDecRad = curView.dec * DEG2RAD;
        const endRaRad = targetRaDeg * DEG2RAD;
        const endDecRad = targetDecDeg * DEG2RAD;
        const startFsz = curView.fsz;
        const endFsz =
          options?.targetFsz !== undefined
            ? Math.max(MIN_FSZ_DEG, Math.min(180, options.targetFsz))
            : startFsz;
        const hasFszChange = Math.abs(endFsz - startFsz) > 1e-4;

        const v0: [number, number, number] = [
          Math.cos(startDecRad) * Math.cos(startRaRad),
          Math.cos(startDecRad) * Math.sin(startRaRad),
          Math.sin(startDecRad),
        ];
        const v1: [number, number, number] = [
          Math.cos(endDecRad) * Math.cos(endRaRad),
          Math.cos(endDecRad) * Math.sin(endRaRad),
          Math.sin(endDecRad),
        ];

        const dot = Math.max(-1, Math.min(1, v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2]));
        const omega = Math.acos(dot);
        if (omega < 1e-7 && !hasFszChange) {
          onChangeView((prev) => ({
            ...prev,
            ra: ((targetRaDeg / 15) % 24 + 24) % 24,
            dec: Math.max(-89.999, Math.min(89.999, targetDecDeg)),
            fsz: endFsz,
          }));
          options?.onComplete?.();
          return;
        }

        const angularDeg = omega * RAD2DEG;
        const useArc = Boolean(options?.arcZoomOut && angularDeg >= 6);
        const midFsz = useArc
          ? Math.min(115, Math.max(startFsz, endFsz, Math.min(95, angularDeg * 1.15)))
          : Math.max(startFsz, endFsz);
        const animateFsz = hasFszChange || (useArc && midFsz > startFsz * 1.15);

        const autoDuration = useArc
          ? Math.round(Math.min(2500, Math.max(1150, 1050 + angularDeg * 14)))
          : Math.round(
              Math.min(780, Math.max(420, 380 + angularDeg * 4.5 + (hasFszChange ? 160 : 0)))
            );
        const durationMs = options?.durationMs ?? autoDuration;
        const t0 = performance.now();
        const sinOmega = Math.sin(omega);
        const logStartFsz = Math.log(Math.max(MIN_FSZ_DEG, startFsz));
        const logMidFsz = Math.log(Math.max(MIN_FSZ_DEG, midFsz));
        const logEndFsz = Math.log(Math.max(MIN_FSZ_DEG, endFsz));

        const step = (now: number) => {
          const raw = Math.min(1, (now - t0) / durationMs);
          // Smooth cubic ease-in-out when zooming + slewing, cubic ease-out for short pans
          const eased = animateFsz
            ? raw < 0.5
              ? 4 * raw * raw * raw
              : 1 - Math.pow(-2 * raw + 2, 3) / 2
            : 1 - Math.pow(1 - raw, 3);

          let x: number;
          let y: number;
          let z: number;
          if (sinOmega > 1e-4) {
            const w0 = Math.sin((1 - eased) * omega) / sinOmega;
            const w1 = Math.sin(eased * omega) / sinOmega;
            x = w0 * v0[0] + w1 * v1[0];
            y = w0 * v0[1] + w1 * v1[1];
            z = w0 * v0[2] + w1 * v1[2];
          } else {
            x = v0[0] * (1 - eased) + v1[0] * eased;
            y = v0[1] * (1 - eased) + v1[1] * eased;
            z = v0[2] * (1 - eased) + v1[2] * eased;
          }
          const len = Math.hypot(x, y, z) || 1;
          const raDeg = ((Math.atan2(y / len, x / len) * RAD2DEG) + 360) % 360;
          const decDeg = Math.asin(Math.max(-1, Math.min(1, z / len))) * RAD2DEG;
          const nextFsz = animateFsz
            ? useArc
              ? Math.exp(
                  (1 - eased) * (1 - eased) * logStartFsz +
                    2 * (1 - eased) * eased * logMidFsz +
                    eased * eased * logEndFsz
                )
              : Math.exp(logStartFsz * (1 - eased) + logEndFsz * eased)
            : startFsz;

          onChangeView((prev) => ({
            ...prev,
            ra: ((raDeg / 15) % 24 + 24) % 24,
            dec: Math.max(-89.999, Math.min(89.999, decDeg)),
            ...(animateFsz ? { fsz: nextFsz } : {}),
          }));

          if (raw < 1) {
            centerAnimRef.current = requestAnimationFrame(step);
          } else {
            centerAnimRef.current = null;
            options?.onComplete?.();
          }
        };

        centerAnimRef.current = requestAnimationFrame(step);
      },
      [onChangeView, cancelCenterAnim]
    );

    useImperativeHandle(ref, () => ({
      smoothCenterOn,
      cancelSmoothCenter: cancelCenterAnim,
      exportPng: () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `noxchart-${view.coordSystem}-ra${view.ra.toFixed(2)}-dec${view.dec.toFixed(1)}-fsz${view.fsz < 1 ? view.fsz.toFixed(3) : view.fsz.toFixed(0)}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
      },
      renderPrintableChart: (options?: {
        title?: string;
        mode?: 'as-is' | 'inverted';
        sensorFovOnly?: boolean;
        sensorEquipmentLabel?: string;
        negativeHips?: boolean;
        negativeHipsOpacity?: number;
      }) => {
        const mode: 'as-is' | 'inverted' = options?.mode ?? 'inverted';
        const outW = 2200;
        const chartH = 1440;
        const footerH = 115;
        const totalH = chartH + footerH;

        const outCanvas = document.createElement('canvas');
        outCanvas.width = outW;
        outCanvas.height = totalH;
        const outCtx = outCanvas.getContext('2d');
        if (!outCtx) return null;

        const renderTheme: ThemeMode =
          mode === 'as-is' ? theme : theme === 'white' ? 'dark' : 'white';
        const isDarkPrint = renderTheme === 'dark';
        const isRedPrint = renderTheme === 'red';
        // Inverted print can optionally keep the HiPS photo as a paper-friendly negative
        // (shader's white-atlas mode: bright sky → dark ink, empty sky → white).
        const useNegativeHips =
          mode === 'inverted' && Boolean(options?.negativeHips) && hips.enabled && hips.opacity > 0.02;
        const useHips = (mode === 'as-is' && hips.enabled && hips.opacity > 0.02) || useNegativeHips;

        const bgFill = isRedPrint ? '#060000' : isDarkPrint ? '#020306' : '#FFFFFF';
        outCtx.fillStyle = bgFill;
        outCtx.fillRect(0, 0, outW, totalH);

        const useSensorFov =
          Boolean(options?.sensorFovOnly) &&
          optics.showSensorBox &&
          optics.sensorWidthDeg > 0 &&
          optics.sensorHeightDeg > 0;

        let chartDrawX = 0;
        let chartDrawY = 0;
        let chartDrawW = outW;
        let chartDrawH = chartH;
        let effectiveView: ChartViewState = view;
        let effectiveOptics: OpticsSettings = optics;
        let effectiveRotDeg: number | undefined = undefined;
        let sensorMetaText = '';

        if (useSensorFov) {
          const mosaicSupported = Boolean(optics.sensorMosaicSupported);
          const mosaicMax = Math.max(1.2, Math.min(4.0, optics.sensorMosaicMaxScale ?? 2.0));
          const mosaicScaleW = mosaicSupported
            ? Math.max(1.0, Math.min(mosaicMax, optics.sensorMosaicScaleW ?? 1.0))
            : 1.0;
          const mosaicScaleH = mosaicSupported
            ? Math.max(1.0, Math.min(mosaicMax, optics.sensorMosaicScaleH ?? 1.0))
            : 1.0;
          const isMosaicExpanded =
            mosaicSupported && (mosaicScaleW > 1.001 || mosaicScaleH > 1.001);
          const sensorW = Math.max(0.05, optics.sensorWidthDeg * mosaicScaleW);
          const sensorH = Math.max(0.05, optics.sensorHeightDeg * mosaicScaleH);
          const exportProjD = getProjectionPerspectiveD(Math.min(sensorW, sensorH));
          const tanW = projectRadialFactor((sensorW * DEG2RAD) / 2, exportProjD);
          const tanH = projectRadialFactor((sensorH * DEG2RAD) / 2, exportProjD);
          const pad = 28;
          const availW = outW - pad * 2;
          const availH = chartH - pad * 2;
          const aspect = tanW / Math.max(1e-6, tanH);
          if (availW / availH >= aspect) {
            chartDrawH = availH;
            chartDrawW = Math.max(120, Math.round(availH * aspect));
          } else {
            chartDrawW = availW;
            chartDrawH = Math.max(120, Math.round(availW / aspect));
          }
          chartDrawX = Math.round((outW - chartDrawW) / 2);
          chartDrawY = Math.round((chartH - chartDrawH) / 2);

          effectiveView = {
            ...view,
            fsz: Math.min(sensorW, sensorH),
          };
          effectiveOptics = {
            ...optics,
            showSensorBox: false,
          };

          const rawSensorRot = optics.sensorRotationLocked
            ? 0
            : optics.sensorRotationDeg ?? 0;
          const normSensorRot = ((rawSensorRot % 360) + 360) % 360;
          const exportLstDeg = getLSTDeg(observer.timestampMs, observer.lon);
          const baseExportProj = createProjectionParams(
            effectiveView,
            chartDrawW,
            chartDrawH,
            exportLstDeg,
            observer.lat,
            0
          );
          const { screenDeg: screenBoxDeg } = getHorizonSensorScreenAngleDeg(
            baseExportProj,
            normSensorRot
          );
          effectiveRotDeg =
            screenBoxDeg > 0.05 && screenBoxDeg < 359.95 ? (360 - screenBoxDeg) % 360 : 0;

          const equipName =
            options?.sensorEquipmentLabel?.trim() ||
            optics.sensorEquipmentLabel?.trim() ||
            '촬영 센서';
          const mosaicSuffix = isMosaicExpanded
            ? ` · 모자이크 ${mosaicScaleW.toFixed(1)}×${mosaicScaleH.toFixed(1)}`
            : '';
          const rotSuffix =
            normSensorRot > 0.05 && normSensorRot < 359.95
              ? ` · 회전 ${Math.round(normSensorRot)}°`
              : '';
          sensorMetaText = `${equipName} (${sensorW.toFixed(2)}°×${sensorH.toFixed(2)}°${mosaicSuffix}${rotSuffix})`;

          // Subtle matte backdrop outside cropped sensor frame
          outCtx.fillStyle = isRedPrint ? '#100303' : isDarkPrint ? '#0D1322' : '#F1F5F9';
          outCtx.fillRect(0, 0, outW, chartH);
          outCtx.fillStyle = bgFill;
          outCtx.fillRect(chartDrawX, chartDrawY, chartDrawW, chartDrawH);
        }

        if (useHips) {
          outCtx.save();
          outCtx.beginPath();
          outCtx.rect(chartDrawX, chartDrawY, chartDrawW, chartDrawH);
          outCtx.clip();
          outCtx.translate(chartDrawX, chartDrawY);
          hipsRef.current?.renderSnapshotToCanvas(
            outCtx,
            chartDrawW,
            chartDrawH,
            effectiveView,
            effectiveRotDeg ?? 0,
            useNegativeHips
              ? {
                  theme: renderTheme,
                  opacity: Math.max(
                    0.05,
                    Math.min(1, options?.negativeHipsOpacity ?? Math.min(hips.opacity, 0.6))
                  ),
                }
              : undefined
          );
          outCtx.restore();
        }

        const printHips: HipsSettings = useHips
          ? hips
          : { ...hips, enabled: false, opacity: 0 };
        const vecCanvas = document.createElement('canvas');
        vecCanvas.width = chartDrawW;
        vecCanvas.height = chartDrawH;
        const vecCtx = vecCanvas.getContext('2d');
        if (!vecCtx) return null;

        const stats = renderStarChart(
          vecCtx,
          chartDrawW,
          chartDrawH,
          effectiveView,
          renderTheme,
          layers,
          effectiveOptics,
          observer,
          printHips,
          catalogs,
          selected,
          null,
          sessionIds,
          solarTrails,
          sessionPlan,
          challenges,
          effectiveRotDeg,
          false,
          {
            store: asterismStore,
            drawingActive: false,
            selectedObjectId: null,
            draft: null,
            hoverSnap: null,
          },
          rulerMeasurement
            ? {
                active: false,
                measurement: rulerMeasurement,
                hoverPoint: null,
              }
            : undefined,
          undefined,
          starHopRoute || starHopStart || starHopTarget
            ? {
                active: false,
                start: starHopStart,
                target: starHopTarget,
                route: starHopRoute,
                hoverAnchor: null,
                activeLegIndex: starHopActiveLegIndex,
                showFinderCircles: starHopShowFinderCircles,
                finderFovDeg: optics.finderFovDeg ?? 7.0,
              }
            : undefined,
          undefined,
          undefined,
          uiThemePreset
        );

        outCtx.drawImage(vecCanvas, chartDrawX, chartDrawY);

        const footerBg = isRedPrint ? '#0D0202' : isDarkPrint ? '#0B1120' : '#FFFFFF';
        const frameBorder = isRedPrint ? '#7F1D1D' : isDarkPrint ? '#334155' : '#0F172A';
        const dividerStroke = isRedPrint ? '#450A0A' : isDarkPrint ? '#1E293B' : '#CBD5E1';
        const headingColor = isRedPrint ? '#FCA5A5' : isDarkPrint ? '#F1F5F9' : '#0F172A';
        const subColor = isRedPrint ? '#DC2626' : isDarkPrint ? '#94A3B8' : '#334155';
        const metaTopColor = isRedPrint ? '#F87171' : isDarkPrint ? '#E2E8F0' : '#0F172A';
        const metaSubColor = isRedPrint ? '#B91C1C' : isDarkPrint ? '#94A3B8' : '#475569';

        // Crisp chart frame border (and sensor framing border when cropped to sensor FOV)
        outCtx.save();
        if (useSensorFov) {
          const sensorFrameCol =
            mode === 'inverted' && renderTheme === 'white'
              ? '#1D4ED8'
              : optics.sensorBoxColor || '#38BDF8';
          outCtx.strokeStyle = sensorFrameCol;
          outCtx.lineWidth = 3;
          outCtx.strokeRect(chartDrawX, chartDrawY, chartDrawW, chartDrawH);
          const cl = 26;
          outCtx.lineWidth = 5;
          outCtx.beginPath();
          outCtx.moveTo(chartDrawX, chartDrawY + cl);
          outCtx.lineTo(chartDrawX, chartDrawY);
          outCtx.lineTo(chartDrawX + cl, chartDrawY);
          outCtx.moveTo(chartDrawX + chartDrawW - cl, chartDrawY);
          outCtx.lineTo(chartDrawX + chartDrawW, chartDrawY);
          outCtx.lineTo(chartDrawX + chartDrawW, chartDrawY + cl);
          outCtx.moveTo(chartDrawX, chartDrawY + chartDrawH - cl);
          outCtx.lineTo(chartDrawX, chartDrawY + chartDrawH);
          outCtx.lineTo(chartDrawX + cl, chartDrawY + chartDrawH);
          outCtx.moveTo(chartDrawX + chartDrawW - cl, chartDrawY + chartDrawH);
          outCtx.lineTo(chartDrawX + chartDrawW, chartDrawY + chartDrawH);
          outCtx.lineTo(chartDrawX + chartDrawW, chartDrawY + chartDrawH - cl);
          outCtx.stroke();
        }
        outCtx.strokeStyle = frameBorder;
        outCtx.lineWidth = 2;
        outCtx.strokeRect(1, 1, outW - 2, chartH - 2);

        // Theme-matched metadata footer bar
        outCtx.fillStyle = footerBg;
        outCtx.fillRect(0, chartH, outW, footerH);
        outCtx.strokeStyle = dividerStroke;
        outCtx.lineWidth = 1.5;
        outCtx.beginPath();
        outCtx.moveTo(0, chartH + 1);
        outCtx.lineTo(outW, chartH + 1);
        outCtx.stroke();

        const centerRaDeg = ((view.ra * 15) % 360 + 360) % 360;
        const centerDecDeg = view.dec;
        const centerObj = findCenterNamedObject(
          centerRaDeg,
          centerDecDeg,
          effectiveView.fsz,
          observer,
          catalogs,
          selected
        );
        const constellationLabel = findConstellationLabel(
          centerRaDeg,
          centerDecDeg,
          centerObj?.conAbbr,
          catalogs
        );
        const padX = 28;
        const heading = options?.title?.trim()
          ? `${options.title.trim()} — NoxChart`
          : useSensorFov
          ? centerObj
            ? `${centerObj.label} — 촬영센서 화각 인쇄`
            : 'NoxChart 촬영센서 화각 인쇄'
          : centerObj
          ? `${centerObj.label} — NoxChart 인쇄용 성도`
          : 'NoxChart 인쇄용 성도';
        const coordLine = `중심 RA ${formatRA(centerRaDeg)} · Dec ${formatDec(centerDecDeg)}${
          constellationLabel ? ` · ${constellationLabel}` : ''
        } · ${view.coordSystem === 'horizontal' ? '지평좌표계(Alt/Az)' : '적도좌표계(RA/Dec)'}${
          view.flipH || view.flipV
            ? ` · 반전(${view.flipH ? '좌우' : ''}${view.flipH && view.flipV ? '+' : ''}${
                view.flipV ? '상하' : ''
              })`
            : ''
        }`;

        const fovTxt =
          view.fsz >= 10
            ? `${view.fsz.toFixed(1)}°`
            : view.fsz >= 1
            ? `${view.fsz.toFixed(2)}°`
            : `${(view.fsz * 60).toFixed(1)}′`;
        const rightTop = useSensorFov
          ? `${sensorMetaText}  ·  항성 ≤${stats.magLimit.toFixed(1)}m  ·  DSO ${
              layers.showDso ? `≤${stats.dsoMagLimit.toFixed(1)}m` : 'OFF'
            }`
          : `시야각(FOV) ${fovTxt}  ·  항성 ≤${stats.magLimit.toFixed(1)}m  ·  DSO ${
              layers.showDso ? `≤${stats.dsoMagLimit.toFixed(1)}m` : 'OFF'
            }`;
        const dateTimeTxt = formatExportDateTime(observer.timestampMs);
        const latStr = `${Math.abs(observer.lat).toFixed(2)}°${observer.lat >= 0 ? 'N' : 'S'}`;
        const lonStr = `${Math.abs(observer.lon).toFixed(2)}°${observer.lon >= 0 ? 'E' : 'W'}`;
        const rightBottom = `${dateTimeTxt}  ·  ${observer.name || '관측지'} (${latStr}, ${lonStr})`;

        outCtx.fillStyle = headingColor;
        outCtx.textBaseline = 'middle';
        outCtx.textAlign = 'left';
        outCtx.font = '700 30px "Pretendard", "Noto Sans KR", "IBM Plex Sans", sans-serif';
        outCtx.fillText(heading, padX, chartH + 40);

        outCtx.fillStyle = subColor;
        outCtx.font = '500 21px "IBM Plex Mono", "Noto Sans KR", monospace';
        outCtx.fillText(coordLine, padX, chartH + 82);

        outCtx.textAlign = 'right';
        outCtx.fillStyle = metaTopColor;
        outCtx.font = '600 22px "IBM Plex Mono", "Noto Sans KR", monospace';
        outCtx.fillText(rightTop, outW - padX, chartH + 40);

        outCtx.fillStyle = metaSubColor;
        outCtx.font = '500 20px "IBM Plex Mono", "Noto Sans KR", monospace';
        outCtx.fillText(rightBottom, outW - padX, chartH + 82);

        outCtx.restore();
        return outCanvas.toDataURL('image/png');
      },
      exportSensorFovPng: async (equipmentName?: string) => {
        if (
          !optics.showSensorBox ||
          optics.sensorWidthDeg <= 0 ||
          optics.sensorHeightDeg <= 0
        ) {
          return;
        }
        const mosaicSupported = Boolean(optics.sensorMosaicSupported);
        const mosaicMax = Math.max(1.2, Math.min(4.0, optics.sensorMosaicMaxScale ?? 2.0));
        const mosaicScaleW = mosaicSupported
          ? Math.max(1.0, Math.min(mosaicMax, optics.sensorMosaicScaleW ?? 1.0))
          : 1.0;
        const mosaicScaleH = mosaicSupported
          ? Math.max(1.0, Math.min(mosaicMax, optics.sensorMosaicScaleH ?? 1.0))
          : 1.0;
        const isMosaicExpanded =
          mosaicSupported && (mosaicScaleW > 1.001 || mosaicScaleH > 1.001);
        const sensorW = Math.max(0.05, optics.sensorWidthDeg * mosaicScaleW);
        const sensorH = Math.max(0.05, optics.sensorHeightDeg * mosaicScaleH);
        const exportProjD = getProjectionPerspectiveD(Math.min(sensorW, sensorH));
        const tanW = projectRadialFactor((sensorW * DEG2RAD) / 2, exportProjD);
        const tanH = projectRadialFactor((sensorH * DEG2RAD) / 2, exportProjD);
        const LONG_SIDE = 1800;
        let outW: number;
        let photoH: number;
        if (tanW >= tanH) {
          outW = LONG_SIDE;
          photoH = Math.max(64, Math.round(LONG_SIDE * (tanH / tanW)));
        } else {
          photoH = LONG_SIDE;
          outW = Math.max(64, Math.round(LONG_SIDE * (tanW / tanH)));
        }

        const rawSensorRot = optics.sensorRotationLocked
          ? 0
          : optics.sensorRotationDeg ?? 0;
        const normSensorRot = ((rawSensorRot % 360) + 360) % 360;
        const sensorRotActive = normSensorRot > 0.05 && normSensorRot < 359.95;

        const captionCfg = {
          ...DEFAULT_SENSOR_EXPORT_CAPTION,
          ...(optics.sensorExportCaption ?? {}),
        };

        // Precompute footer caption strings based on user's configured caption items
        const centerRaDeg = ((view.ra * 15) % 360 + 360) % 360;
        const centerDecDeg = view.dec;
        const coordCompact = `RA ${formatRA(centerRaDeg)}, Dec ${formatDec(centerDecDeg)}`;
        const centerObj =
          captionCfg.showTargetName || captionCfg.showConstellation
            ? findCenterNamedObject(
                centerRaDeg,
                centerDecDeg,
                Math.min(sensorW, sensorH),
                observer,
                catalogs,
                selected
              )
            : null;

        let row1Left = '';
        if (captionCfg.showTargetName && centerObj) {
          row1Left = captionCfg.showCoordinates
            ? `${centerObj.label} (${coordCompact})`
            : centerObj.label;
        } else if (captionCfg.showCoordinates) {
          row1Left = `RA ${formatRA(centerRaDeg)} · Dec ${formatDec(centerDecDeg)}`;
        }

        const dateTimeText = formatExportDateTime(observer.timestampMs);
        const locationText = observer.name.trim();
        const row1RightParts: string[] = [];
        if (captionCfg.showLocation && locationText) row1RightParts.push(locationText);
        if (captionCfg.showDateTime) row1RightParts.push(dateTimeText);
        const row1Right = row1RightParts.join('  ·  ');

        const constellationLabel = captionCfg.showConstellation
          ? findConstellationLabel(
              centerRaDeg,
              centerDecDeg,
              centerObj?.conAbbr,
              catalogs
            )
          : null;
        const rawEquipName = (equipmentName ?? '').trim();
        const equipDisplayName =
          rawEquipName && !rawEquipName.startsWith('FOV_') ? rawEquipName : '촬영 센서';
        const fovSizeText = `${sensorW.toFixed(2)}° × ${sensorH.toFixed(2)}°`;
        const customNoteText = captionCfg.customNote.trim();

        const row2LeftParts: string[] = [];
        if (captionCfg.showConstellation && constellationLabel) {
          row2LeftParts.push(constellationLabel);
        }
        if (captionCfg.showEquipmentFov) {
          const mosaicSuffix = isMosaicExpanded
            ? ` · 모자이크 ${mosaicScaleW.toFixed(1)}×${mosaicScaleH.toFixed(1)}`
            : '';
          row2LeftParts.push(`${equipDisplayName}${mosaicSuffix} (${fovSizeText})`);
        }
        if (customNoteText) {
          row2LeftParts.push(customNoteText);
        }
        const row2Left = row2LeftParts.join('  /  ');

        const rotationNote = captionCfg.showRotation
          ? sensorRotActive
            ? `J2000 · 지평 회전 ${Math.round(normSensorRot)}°`
            : 'J2000 적도좌표'
          : '';
        const showBrand = captionCfg.showNoxChartBrand;

        const hasRow1 = Boolean(row1Left || row1Right);
        const hasRow2 = Boolean(row2Left || rotationNote || showBrand);
        const barH =
          hasRow1 && hasRow2
            ? Math.round(Math.max(82, Math.min(116, outW * 0.066)))
            : hasRow1 || hasRow2
            ? Math.round(Math.max(54, Math.min(76, outW * 0.044)))
            : 0;
        const totalH = photoH + barH;

        const sensorView: ChartViewState = {
          ...view,
          fsz: Math.min(sensorW, sensorH),
        };

        // Sensor FOV frame is referenced to observer horizon/ground and rotates with time
        const exportLstDeg = getLSTDeg(observer.timestampMs, observer.lon);
        const baseExportProj = createProjectionParams(
          sensorView,
          outW,
          photoH,
          exportLstDeg,
          observer.lat,
          0
        );
        const { screenDeg: screenBoxDeg } = getHorizonSensorScreenAngleDeg(
          baseExportProj,
          normSensorRot
        );
        // Rotating the sensor frame clockwise by +screenBoxDeg aligns sky rotated by -screenBoxDeg upright
        const exportRotDeg =
          screenBoxDeg > 0.05 && screenBoxDeg < 359.95 ? (360 - screenBoxDeg) % 360 : 0;

        const cleanOptics: OpticsSettings = {
          ...optics,
          showCrosshair: false,
          showTelrad: false,
          showFinder7x50: false,
          showEyepiece: false,
          showSensorBox: false,
          showSelectionMark: false,
          showStarHop: false,
        };

        // Label-only photographic sky layer configuration: suppress grids, constellation lines, DSO symbols, contours, orbits, terrain, and highlights
        const photoLayers: LayerSettings = {
          ...layers,
          showGridEq: false,
          showGridAltAz: false,
          showHorizon: false,
          showTerrain: false,
          showEcliptic: false,
          showLunarOrbit: false,
          showCelestialPoles: false,
          showMilkyWay: false,
          showNebulaContours: false,
          showConstellationLines: false,
          showConstellationBoundaries: false,
          showConstellationNames: false,
          showSolarSystemOrbits: false,
          highlightSessionPlan: false,
          showDayNightTwilight: false,
          showDso: true,
          showDsoLabels: true,
          showMessierCatalog: true,
          showCaldwellCatalog: true,
          showNgcIcCatalog: layers.showNgcIcCatalog,
          showSolarSystemLabels: true,
        };

        const outCanvas = document.createElement('canvas');
        outCanvas.width = outW;
        outCanvas.height = totalH;
        const outCtx = outCanvas.getContext('2d');
        if (!outCtx) return;

        const emptySessionIds = new Set<string>();
        const hipsVisible = hips.enabled && hips.opacity > 0.02;

        if (hipsVisible && hipsRef.current) {
          await hipsRef.current.preloadSnapshotTiles(
            outW,
            photoH,
            sensorView,
            exportRotDeg,
            15000
          );
        }

        // Render sky photograph into exact (0, 0, outW, photoH) region
        outCtx.save();
        outCtx.beginPath();
        outCtx.rect(0, 0, outW, photoH);
        outCtx.clip();

        if (hipsVisible) {
          outCtx.fillStyle =
            theme === 'white' ? '#FFFFFF' : theme === 'red' ? '#060000' : '#020306';
          outCtx.fillRect(0, 0, outW, photoH);
          hipsRef.current?.renderSnapshotToCanvas(
            outCtx,
            outW,
            photoH,
            sensorView,
            exportRotDeg
          );
        }

        const vecCanvas = document.createElement('canvas');
        vecCanvas.width = outW;
        vecCanvas.height = photoH;
        const vecCtx = vecCanvas.getContext('2d');
        if (vecCtx) {
          renderStarChart(
            vecCtx,
            outW,
            photoH,
            sensorView,
            theme,
            photoLayers,
            cleanOptics,
            observer,
            hips,
            catalogs,
            null,
            null,
            emptySessionIds,
            undefined,
            undefined,
            undefined,
            exportRotDeg,
            true,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            uiThemePreset
          );
          outCtx.drawImage(vecCanvas, 0, 0);
        }
        outCtx.restore();

        // Draw crisp white metadata footer bar below the photographic frame (if any item enabled)
        if (barH > 0) {
          outCtx.save();
          outCtx.fillStyle = '#FFFFFF';
          outCtx.fillRect(0, photoH, outW, barH);

          // Subtle top separator hairline
          outCtx.strokeStyle = '#CBD5E1';
          outCtx.lineWidth = 1.5;
          outCtx.beginPath();
          outCtx.moveTo(0, photoH + 0.75);
          outCtx.lineTo(outW, photoH + 0.75);
          outCtx.stroke();

          const padX = Math.round(Math.max(22, outW * 0.022));
          const twoRows = hasRow1 && hasRow2;
          const row1Y = twoRows
            ? photoH + Math.round(barH * 0.36)
            : photoH + Math.round(barH * 0.52);
          const row2Y = twoRows
            ? photoH + Math.round(barH * 0.72)
            : photoH + Math.round(barH * 0.52);
          const refBarH = twoRows ? barH : Math.round(barH * 1.48);
          const baseFontPx = Math.round(Math.max(14, Math.min(22, refBarH * 0.21)));
          const subFontPx = Math.round(Math.max(12, Math.min(18, refBarH * 0.17)));
          const dateFontPx = Math.round(Math.max(13, Math.min(19, refBarH * 0.185)));
          const fontFamily =
            '"Pretendard", "Noto Sans KR", "IBM Plex Sans", -apple-system, BlinkMacSystemFont, sans-serif';
          const monoFontFamily = '"IBM Plex Mono", "Pretendard", monospace';

          outCtx.textBaseline = 'middle';

          // Row 1: Target + Coordinates (Left) | Location + DateTime (Right)
          if (hasRow1) {
            let row1RightWidth = 0;
            if (row1Right) {
              outCtx.textAlign = 'right';
              let datePx = dateFontPx;
              const maxRightW = row1Left ? Math.round((outW - padX * 2) * 0.48) : outW - padX * 2;
              outCtx.font = `600 ${datePx}px ${monoFontFamily}`;
              while (datePx > 10 && outCtx.measureText(row1Right).width > maxRightW) {
                datePx -= 1;
                outCtx.font = `600 ${datePx}px ${monoFontFamily}`;
              }
              outCtx.fillStyle = '#334155';
              row1RightWidth = Math.min(maxRightW, outCtx.measureText(row1Right).width);
              outCtx.fillText(row1Right, outW - padX, row1Y, maxRightW);
            }

            if (row1Left) {
              const maxPrimaryW = Math.max(
                160,
                outW - padX * 2 - (row1RightWidth > 0 ? row1RightWidth + 28 : 0)
              );
              let primaryPx = baseFontPx;
              outCtx.textAlign = 'left';
              outCtx.font = `700 ${primaryPx}px ${fontFamily}`;
              while (primaryPx > 11 && outCtx.measureText(row1Left).width > maxPrimaryW) {
                primaryPx -= 1;
                outCtx.font = `700 ${primaryPx}px ${fontFamily}`;
              }
              outCtx.fillStyle = '#0F172A';
              outCtx.fillText(row1Left, padX, row1Y, maxPrimaryW);
            }
          }

          // Row 2: Constellation / Equipment (FOV) / Custom Note (Left) | J2000 Rotation + NoxChart Attribution (Right)
          if (hasRow2) {
            const rightPx = Math.max(11, subFontPx - 1);
            const brandPrefix = 'Created with ';
            const brandName = 'NoxChart';
            const sepText = '  ·  ';

            let row2RightWidth = 0;
            if (showBrand || rotationNote) {
              let cursorX = outW - padX;
              outCtx.textAlign = 'right';

              if (showBrand) {
                outCtx.font = `700 ${rightPx}px ${fontFamily}`;
                const brandNameW = outCtx.measureText(brandName).width;
                outCtx.fillStyle = '#0F172A';
                outCtx.fillText(brandName, cursorX, row2Y);
                cursorX -= brandNameW;

                outCtx.font = `500 ${rightPx}px ${fontFamily}`;
                const prefixW = outCtx.measureText(brandPrefix).width;
                outCtx.fillStyle = '#64748B';
                outCtx.fillText(brandPrefix, cursorX, row2Y);
                cursorX -= prefixW;
              }

              if (rotationNote) {
                if (showBrand) {
                  outCtx.font = `500 ${rightPx}px ${monoFontFamily}`;
                  const sepW = outCtx.measureText(sepText).width;
                  outCtx.fillStyle = '#94A3B8';
                  outCtx.fillText(sepText, cursorX, row2Y);
                  cursorX -= sepW;
                }
                outCtx.font = `500 ${Math.max(11, rightPx - 1)}px ${monoFontFamily}`;
                const rotW = outCtx.measureText(rotationNote).width;
                outCtx.fillStyle = '#64748B';
                outCtx.fillText(rotationNote, cursorX, row2Y);
                cursorX -= rotW;
              }

              row2RightWidth = outW - padX - cursorX;
            }

            if (row2Left) {
              const maxSubW = Math.max(
                140,
                outW - padX * 2 - (row2RightWidth > 0 ? row2RightWidth + 24 : 0)
              );
              let subPx = subFontPx;
              outCtx.textAlign = 'left';
              outCtx.font = `500 ${subPx}px ${fontFamily}`;
              while (subPx > 10 && outCtx.measureText(row2Left).width > maxSubW) {
                subPx -= 1;
                outCtx.font = `500 ${subPx}px ${fontFamily}`;
              }
              outCtx.fillStyle = '#475569';
              outCtx.fillText(row2Left, padX, row2Y, maxSubW);
            }
          }

          outCtx.restore();
        }

        const safeEquip = (equipmentName ?? '')
          .trim()
          .replace(/[\\/:*?"<>|]+/g, '')
          .replace(/\s+/g, '_')
          .replace(/_+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 64);
        const equipSegment = safeEquip ? `-${safeEquip}` : '';
        const rotSegment = sensorRotActive ? `-rot${Math.round(normSensorRot)}` : '';
        const filename = `noxchart-sensor-fov${equipSegment}-${sensorW.toFixed(2)}x${sensorH.toFixed(2)}deg${rotSegment}-ra${view.ra.toFixed(2)}-dec${view.dec.toFixed(1)}.png`;

        const link = document.createElement('a');
        link.download = filename;
        link.href = outCanvas.toDataURL('image/png');
        link.click();
      },
    }));

    // Track container dimensions with ResizeObserver
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(320, Math.floor(entry.contentRect.width));
          const h = Math.max(320, Math.floor(entry.contentRect.height));
          setSize((prev) =>
            prev.width === w && prev.height === h ? prev : { width: w, height: h }
          );
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    // Render loop whenever view/state/size changes
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // Assigning canvas.width/height — even the same value — clears the bitmap immediately,
      // while the redraw only happens on the next animation frame. Doing it on every pan/zoom
      // effect run let the browser paint a blank chart in between (flicker). Resize only.
      const nextW = Math.floor(size.width * dpr);
      const nextH = Math.floor(size.height * dpr);
      if (canvas.width !== nextW) canvas.width = nextW;
      if (canvas.height !== nextH) canvas.height = nextH;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let rafId = 0;
      rafId = requestAnimationFrame(() => {
        // Start every frame from a clean context (the width/height reset used to do this
        // implicitly): drops any save()/clip/alpha/shadow state a previous frame left behind.
        // Done inside the frame callback, so no blank frame is ever painted.
        const resettable = ctx as CanvasRenderingContext2D & { reset?: () => void };
        if (typeof resettable.reset === 'function') {
          resettable.reset();
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const result: RenderResult = renderStarChart(
          ctx,
          size.width,
          size.height,
          view,
          theme,
          layers,
          optics,
          observer,
          hips,
          catalogs,
          selected,
          hoveredTarget?.id ?? null,
          sessionIds,
          solarTrails,
          sessionPlan,
          challenges,
          undefined,
          false,
          {
            store: asterismStore,
            drawingActive: asterismMode,
            activeTool: asterismTool,
            selectedObjectId: asterismSelectedId,
            editingNoteId,
            draft: asterismDraft,
            hoverSnap: asterismHoverSnap,
          },
          rulerMode || rulerMeasurement
            ? {
                active: rulerMode,
                measurement: rulerMeasurement,
                hoverPoint: rulerMode ? rulerHoverPoint : null,
              }
            : undefined,
          hoverPreview,
          starHopMode || starHopStart || starHopTarget || starHopRoute
            ? {
                active: starHopMode,
                start: starHopStart,
                target: starHopTarget,
                route: starHopRoute,
                hoverAnchor: starHopMode ? starHopHoverAnchor : null,
                activeLegIndex: starHopActiveLegIndex,
                showFinderCircles: starHopShowFinderCircles,
                finderFovDeg: optics.finderFovDeg ?? 7.0,
              }
            : undefined,
          dwarfOverlay,
          equipmentPointing,
          uiThemePreset
        );
        targetsRef.current = result.targets;
        setRenderStats((prev) => {
          if (
            prev.magLimit === result.magLimit &&
            prev.dsoMagLimit === result.dsoMagLimit &&
            prev.stars === result.visibleStarCount &&
            prev.gaiaStars === result.visibleGaiaCount &&
            prev.dsos === result.visibleDsoCount &&
            prev.doubles === result.visibleDoubleCount &&
            prev.solar === result.visibleSolarCount &&
            prev.northAngleDeg === result.northAngleDeg
          ) {
            return prev;
          }
          return {
            magLimit: result.magLimit,
            dsoMagLimit: result.dsoMagLimit,
            stars: result.visibleStarCount,
            gaiaStars: result.visibleGaiaCount,
            dsos: result.visibleDsoCount,
            doubles: result.visibleDoubleCount,
            solar: result.visibleSolarCount,
            northAngleDeg: result.northAngleDeg,
          };
        });
      });

      return () => cancelAnimationFrame(rafId);
    }, [
      size,
      view,
      theme,
      uiThemePreset,
      layers,
      optics,
      observer,
      hips,
      catalogs,
      selected,
      hoveredTarget?.id,
      sessionIds,
      sessionPlan,
      challenges,
      hoverPreview,
      solarTrails,
      planetTexRev,
      mpcCatalogRev,
      constellationArtRev,
      asterismStore,
      asterismMode,
      asterismTool,
      asterismSelectedId,
      editingNoteId,
      asterismDraft,
      asterismHoverSnap,
      rulerMode,
      rulerMeasurement,
      rulerHoverPoint,
      starHopMode,
      starHopStart,
      starHopTarget,
      starHopRoute,
      starHopHoverAnchor,
      starHopActiveLegIndex,
      starHopShowFinderCircles,
      dwarfOverlay,
      equipmentPointing,
    ]);

    const findHitTarget = useCallback(
      (x: number, y: number, extraPadding = 4): ScreenTarget | null => {
        let best: ScreenTarget | null = null;
        let bestScore = Infinity;
        for (const t of targetsRef.current) {
          const d = Math.hypot(t.x - x, t.y - y);
          if (d <= t.radius + extraPadding) {
            const kindBonus = t.kind === 'dso' ? -1.4 : t.kind === 'double' ? -1.2 : 0;
            const magPenalty = Math.min(1.2, Math.max(0, t.mag) * 0.06);
            const score = d + kindBonus + magPenalty;
            if (score < bestScore) {
              bestScore = score;
              best = t;
            }
          }
        }
        return best;
      },
      []
    );

    const obsTimeMs = observer.timestampMs;
    const lstDeg = getLSTDeg(obsTimeMs, observer.lon);

    const getEffectiveTransformAtPoint = (
      x: number,
      y: number,
      baseView: ChartViewState
    ): { view: ChartViewState; rotationDeg: number } => {
      const dist = Math.hypot(x - size.width / 2, y - size.height / 2);
      const finderFov = Math.max(0.5, Math.min(30, optics.finderFovDeg ?? 7.0));
      const finderFlipH = optics.showFinder7x50 && Boolean(optics.finderFlipH);
      const finderFlipV = optics.showFinder7x50 && Boolean(optics.finderFlipV);
      const finderTransformActive = finderFlipH || finderFlipV;
      const finderR = optics.showFinder7x50
        ? getStereographicRadiusPx(
            finderFov,
            baseView.fsz,
            size.width,
            size.height,
            baseView.projection
          )
        : 0;

      const epFlipH = optics.showEyepiece && Boolean(optics.eyepieceFlipH);
      const epFlipV = optics.showEyepiece && Boolean(optics.eyepieceFlipV);
      const normRot = optics.showEyepiece
        ? ((optics.eyepieceRotationDeg % 360) + 360) % 360
        : 0;
      const rotActive = normRot > 0.05 && normRot < 359.95;
      const epTransformActive = epFlipH || epFlipV || rotActive;
      const epR = optics.showEyepiece
        ? getStereographicRadiusPx(
            optics.eyepieceFovDeg,
            baseView.fsz,
            size.width,
            size.height,
            baseView.projection
          )
        : 0;

      const zones: { r: number; view: ChartViewState; rot: number }[] = [];
      if (finderTransformActive && finderR >= 4) {
        zones.push({
          r: finderR,
          view: {
            ...baseView,
            flipH: baseView.flipH !== finderFlipH,
            flipV: baseView.flipV !== finderFlipV,
          },
          rot: 0,
        });
      }
      if (epTransformActive && epR >= 3) {
        zones.push({
          r: epR,
          view: {
            ...baseView,
            flipH: baseView.flipH !== epFlipH,
            flipV: baseView.flipV !== epFlipV,
          },
          rot: normRot,
        });
      }
      zones.sort((a, b) => a.r - b.r);
      for (const z of zones) {
        if (dist <= z.r) {
          return { view: z.view, rotationDeg: z.rot };
        }
      }
      return { view: baseView, rotationDeg: 0 };
    };

    const getActivePinchGeometry = () => {
      const pts = Array.from(activePointersRef.current.values());
      if (pts.length < 2) return null;
      const [a, b] = pts;
      return {
        dist: Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)),
        midX: (a.x + b.x) / 2,
        midY: (a.y + b.y) / 2,
      };
    };

    const findNearestDividerTickSnap = (
      x: number,
      y: number,
      proj: ReturnType<typeof createProjectionParams>,
      curFov: number,
      radius: number
    ): { snap: AsterismSnapPreview; dist: number } | null => {
      if (asterismStore.objects.length === 0) return null;
      const visibleLayerIds = new Set(
        asterismStore.layers.filter((l) => l.visible).map((l) => l.id)
      );
      const groupById = new Map(asterismStore.asterisms.map((g) => [g.id, g]));
      let bestSnap: AsterismSnapPreview | null = null;
      let bestDist = Infinity;

      for (const obj of asterismStore.objects) {
        if (obj.type !== 'divider' || obj.vertices.length < 2) continue;
        if (!visibleLayerIds.has(obj.layerId)) continue;
        const grp = groupById.get(obj.asterismId);
        if (grp && !grp.visible) continue;
        const [minFov, maxFov] = grp ? grp.visibleFovRange : obj.visibleFovRange;
        if (curFov < minFov * 0.85 || curFov > maxFov * 1.15) continue;

        const vA = obj.vertices[0];
        const vB = obj.vertices[obj.vertices.length - 1];
        const divCount = Math.max(2, Math.min(12, Math.round(obj.divisionCount ?? 4)));
        const totalSep = angularDistanceDeg(vA.raDeg, vA.decDeg, vB.raDeg, vB.decDeg);
        const pa = positionAngleDeg(vA.raDeg, vA.decDeg, vB.raDeg, vB.decDeg);

        for (let k = 0; k <= divCount; k++) {
          const frac = k / divCount;
          const ptCel =
            k === 0
              ? { raDeg: vA.raDeg, decDeg: vA.decDeg }
              : k === divCount
              ? { raDeg: vB.raDeg, decDeg: vB.decDeg }
              : destinationPointSpherical(vA.raDeg, vA.decDeg, pa, totalSep * frac);
          const projPt = projectStereographic(ptCel.raDeg, ptCel.decDeg, proj, 40);
          if (!projPt) continue;
          const d = Math.hypot(projPt.x - x, projPt.y - y);
          if (d <= radius && d < bestDist) {
            bestDist = d;
            const tickIdx = obj.divisionReverseLabels ? divCount - k : k;
            bestSnap = {
              x: projPt.x,
              y: projPt.y,
              raDeg: ptCel.raDeg,
              decDeg: ptCel.decDeg,
              snapped: true,
              starName:
                k === 0 || k === divCount
                  ? `등분 끝점 (${tickIdx}/${divCount})`
                  : `등분 눈금 ${tickIdx}/${divCount}`,
            };
          }
        }
      }

      return bestSnap ? { snap: bestSnap, dist: bestDist } : null;
    };

    const computeSnapAtPoint = (x: number, y: number): AsterismSnapPreview | null => {
      const eff = getEffectiveTransformAtPoint(x, y, view);
      const proj = createProjectionParams(
        eff.view,
        size.width,
        size.height,
        lstDeg,
        observer.lat,
        eff.rotationDeg
      );
      const freeEq = unprojectStereographic(x, y, proj);
      if (!freeEq) return null;

      if (asterismStore.settings.snapEnabled) {
        const radius = Math.max(6, asterismStore.settings.snapRadiusPx);
        const maxMag = asterismStore.settings.snapMaxMag;
        let bestTarget: ScreenTarget | null = null;
        let bestScore = Infinity;

        for (const t of targetsRef.current) {
          if (t.kind === 'star' || t.kind === 'double') {
            if (t.mag > maxMag) continue;
          }
          const d = Math.hypot(t.x - x, t.y - y);
          if (d <= radius) {
            const magWeight = t.kind === 'dso' ? 2.4 : Math.max(0, t.mag) * 0.55;
            const score = d + magWeight;
            if (score < bestScore) {
              bestScore = score;
              bestTarget = t;
            }
          }
        }

        const dividerHit = findNearestDividerTickSnap(x, y, proj, eff.view.fsz, radius);
        if (dividerHit && dividerHit.dist + 0.6 < bestScore) {
          return dividerHit.snap;
        }

        if (bestTarget) {
          const item = bestTarget.item;
          let catalogId: string | undefined;
          let starName: string | undefined;
          let mag: number | undefined = bestTarget.mag;
          if (item.kind === 'star') {
            catalogId = item.data.gaiaId
              ? `Gaia ${item.data.gaiaId}`
              : item.data.id.startsWith('HIP')
              ? item.data.id
              : `HIP ${item.data.id}`;
            starName = item.data.koName || item.data.name || item.data.bayer || catalogId;
            mag = item.data.mag;
          } else if (item.kind === 'double') {
            catalogId = item.data.disc;
            starName = item.data.koName || item.data.name || item.data.bayer || item.data.disc;
            mag = item.data.mag1;
          } else if (item.kind === 'dso') {
            catalogId = item.data.id;
            starName = item.data.koName ? `${item.data.id} ${item.data.koName}` : item.data.id;
            mag = item.data.mag;
          } else if (item.kind === 'planet') {
            catalogId = item.data.id;
            starName = item.data.koName;
            mag = item.data.mag;
          }
          return {
            x: bestTarget.x,
            y: bestTarget.y,
            raDeg: item.data.ra,
            decDeg: item.data.dec,
            snapped: true,
            catalogId,
            starName,
            mag,
          };
        }
      }

      return {
        x,
        y,
        raDeg: freeEq.raDeg,
        decDeg: freeEq.decDeg,
        snapped: false,
      };
    };

    const snapToVertex = (snap: AsterismSnapPreview): AsterismVertex => ({
      raDeg: snap.raDeg,
      decDeg: snap.decDeg,
      catalogId: snap.catalogId,
      starName: snap.starName,
      mag: snap.mag,
    });

    const resolveRulerPointAt = (
      x: number,
      y: number
    ): { point: RulerPoint; hit: ScreenTarget | null } | null => {
      const hit = findHitTarget(x, y, 6);
      if (hit) {
        const item = hit.item;
        let label: string | undefined;
        if (item.kind === 'dso') {
          label = item.data.koName ? `${item.data.id} ${item.data.koName}` : item.data.id;
        } else if (item.kind === 'planet') {
          label = item.data.koName || item.data.name || item.data.id;
        } else if (item.kind === 'double') {
          label = item.data.koName || item.data.name || item.data.bayer || item.data.disc;
        } else {
          label = item.data.koName || item.data.name || item.data.bayer || item.data.id;
        }
        return {
          point: {
            raDeg: item.data.ra,
            decDeg: item.data.dec,
            snapped: true,
            label,
          },
          hit,
        };
      }
      const eff = getEffectiveTransformAtPoint(x, y, view);
      const proj = createProjectionParams(
        eff.view,
        size.width,
        size.height,
        lstDeg,
        observer.lat,
        eff.rotationDeg
      );
      const dividerHit = findNearestDividerTickSnap(
        x,
        y,
        proj,
        eff.view.fsz,
        Math.max(10, asterismStore.settings.snapRadiusPx)
      );
      if (dividerHit) {
        return {
          point: {
            raDeg: dividerHit.snap.raDeg,
            decDeg: dividerHit.snap.decDeg,
            snapped: true,
            label: dividerHit.snap.starName,
          },
          hit: null,
        };
      }
      const unproj = unprojectStereographic(x, y, proj);
      if (!unproj) return null;
      return {
        point: {
          raDeg: unproj.raDeg,
          decDeg: unproj.decDeg,
          snapped: false,
        },
        hit: null,
      };
    };

    const resolveStarHopAnchorAt = (
      x: number,
      y: number
    ): { anchor: StarHopAnchor; hit: ScreenTarget } | null => {
      const needTargetDso = Boolean(starHopStart && !starHopTarget);
      const needStartStar = Boolean(!starHopStart && starHopTarget);
      let best: ScreenTarget | null = null;
      let bestScore = Infinity;

      for (const t of targetsRef.current) {
        const d = Math.hypot(t.x - x, t.y - y);
        const maxRad =
          t.kind === 'dso'
            ? Math.max(t.radius + 10, needTargetDso ? 28 : 20)
            : Math.max(t.radius + 8, 22);
        if (d > maxRad) continue;

        let kindAdjust = 0;
        if (needTargetDso) {
          kindAdjust = t.kind === 'dso' ? -10 : t.kind === 'planet' ? -4 : 3;
        } else if (needStartStar) {
          kindAdjust = t.kind === 'star' || t.kind === 'double' ? -8 : 5;
        } else {
          // Picking initial anchor: bright stars preferred, DSO still selectable on direct hit
          kindAdjust = t.kind === 'star' ? -2 : t.kind === 'dso' ? -1.5 : 0;
        }
        const magAdjust =
          t.kind === 'star' || t.kind === 'double'
            ? Math.min(4, Math.max(-2, (t.mag - 3.0) * 0.45))
            : 0;
        const score = d + kindAdjust + magAdjust;
        if (score < bestScore) {
          bestScore = score;
          best = t;
        }
      }

      if (!best) return null;
      const item = best.item;
      if (item.kind === 'dso') {
        const displayName = formatObjectDisplayName(
          item.data.koName,
          item.data.name,
          '',
          nameLang
        );
        const code = formatCatalogCode(item.data.id);
        return {
          anchor: {
            kind: 'dso',
            id: item.data.id,
            label: displayName ? `${code} ${displayName}` : code,
            raDeg: item.data.ra,
            decDeg: item.data.dec,
            mag: item.data.mag,
            con: item.data.con,
            dsoType: item.data.type,
          },
          hit: best,
        };
      }
      if (item.kind === 'planet') {
        const displayName = formatObjectDisplayName(
          item.data.koName,
          item.data.name,
          item.data.id,
          nameLang
        );
        return {
          anchor: {
            kind: 'planet',
            id: item.data.id,
            label: displayName,
            raDeg: item.data.ra,
            decDeg: item.data.dec,
            mag: item.data.mag,
          },
          hit: best,
        };
      }
      if (item.kind === 'double') {
        const displayName = formatObjectDisplayName(
          item.data.koName,
          item.data.name,
          item.data.bayer || item.data.disc || item.data.id,
          nameLang
        );
        return {
          anchor: {
            kind: 'double',
            id: item.data.id,
            label: displayName,
            raDeg: item.data.ra,
            decDeg: item.data.dec,
            mag: item.data.mag,
            con: item.data.con,
            bayer: item.data.bayer,
          },
          hit: best,
        };
      }
      const proper = formatObjectDisplayName(item.data.koName, item.data.name, '', nameLang);
      const starLabel = proper
        ? item.data.bayer
          ? `${proper} (${item.data.bayer})`
          : proper
        : item.data.bayer || item.data.flamsteed || (item.data.hip ? `HIP ${item.data.hip}` : item.data.id);
      return {
        anchor: {
          kind: 'star',
          id: item.data.id,
          label: starLabel,
          raDeg: item.data.ra,
          decDeg: item.data.dec,
          mag: item.data.mag,
          con: item.data.con,
          bayer: item.data.bayer,
        },
        hit: best,
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (contextMenu) {
        setContextMenu(null);
      }

      // Secondary (right) mouse button: handled strictly in onContextMenu after e.preventDefault()
      // so opening a confirm modal (e.g. vertex deletion) never leaks the OS/browser context menu
      if (e.button === 2) {
        return;
      }

      cancelCenterAnim();
      onUserCameraInteract?.();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Multi-touch pinch-to-zoom (mobile / tablet)
      if (activePointersRef.current.size >= 2) {
        dragRef.current = null;
        vertexDragRef.current = null;
        circleDragRef.current = null;
        const geom = getActivePinchGeometry();
        if (geom) {
          pinchRef.current = {
            active: true,
            initialDist: geom.dist,
            initialMidX: geom.midX,
            initialMidY: geom.midY,
            initialView: { ...view },
          };
          onUnlockCenter?.();
          setHoveredTarget(null);
        }
        return;
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const eff = getEffectiveTransformAtPoint(x, y, view);

      // Interactive vertex drag & midpoint (+) insertion when Select tool is active in Asterism Mode
      if (asterismMode && !challengePickMode && asterismTool === 'select') {
        const proj = createProjectionParams(
          eff.view,
          size.width,
          size.height,
          lstDeg,
          observer.lat,
          eff.rotationDeg
        );
        const hitAst = hitTestAsterisms(
          x,
          y,
          asterismStore,
          asterismSelectedId,
          view.fsz,
          {
            project: (raDeg, decDeg, margin = 200) =>
              projectStereographic(raDeg, decDeg, proj, margin),
          }
        );
        if (hitAst?.kind === 'vertex' && hitAst.vertexIndex !== undefined) {
          if (e.altKey) {
            onDeleteAsterismVertex(hitAst.objectId, hitAst.vertexIndex);
            return;
          }
          vertexDragRef.current = {
            objectId: hitAst.objectId,
            vertexIndex: hitAst.vertexIndex,
            moved: false,
          };
          return;
        }
        if (hitAst?.kind === 'midpoint' && hitAst.segmentIndex !== undefined) {
          const snap = computeSnapAtPoint(x, y);
          if (snap) {
            onInsertAsterismVertex(hitAst.objectId, hitAst.segmentIndex, snapToVertex(snap));
            vertexDragRef.current = {
              objectId: hitAst.objectId,
              vertexIndex: hitAst.segmentIndex + 1,
              moved: true,
            };
          }
          return;
        }
      }

      // Interactive circle drawing: supports both click-and-drag (center -> release rim) and 2-click (center -> rim)
      if (
        !rulerMode &&
        asterismMode &&
        !challengePickMode &&
        asterismTool === 'circle' &&
        !asterismStore.settings.circleLinkEyepiece &&
        !asterismStore.settings.circleLinkFinder
      ) {
        const snap = computeSnapAtPoint(x, y);
        if (snap && (snap.snapped || asterismStore.settings.allowFreeSpace)) {
          if (asterismDraft && asterismDraft.type === 'circle' && asterismDraft.vertices.length >= 1) {
            circleDragRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              center: asterismDraft.vertices[0],
              moved: true,
            };
            setAsterismHoverSnap(snap);
            return;
          }
          const centerV = snapToVertex(snap);
          circleDragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            center: centerV,
            moved: false,
          };
          onAddAsterismDraftPoint(centerV);
          setAsterismHoverSnap(snap);
          return;
        }
      }

      dragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
        startView: { ...eff.view },
        startRotationDeg: eff.rotationDeg,
      };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // Active 2-finger pinch zoom + gentle midpoint pan
      const pinch = pinchRef.current;
      if (pinch && pinch.active && activePointersRef.current.size >= 2) {
        const geom = getActivePinchGeometry();
        if (geom) {
          const ratio = pinch.initialDist / geom.dist;
          const initProjD = getProjectionPerspectiveD(pinch.initialView.fsz);
          const initRho = projectRadialFactor((pinch.initialView.fsz * DEG2RAD) / 2, initProjD);
          const nextFsz = Math.max(
            MIN_FSZ_DEG,
            Math.min(180, 2 * unprojectRadialAngle(initRho * ratio, initProjD) * RAD2DEG)
          );
          const dxMid = geom.midX - pinch.initialMidX;
          const dyMid = geom.midY - pinch.initialMidY;
          let nextRa = pinch.initialView.ra;
          let nextDec = pinch.initialView.dec;
          if (Math.hypot(dxMid, dyMid) > 1.5) {
            const panProj = createProjectionParams(
              { ...pinch.initialView, fsz: nextFsz },
              size.width,
              size.height,
              lstDeg,
              observer.lat,
              0
            );
            const nextCenter = panProjectionCenter(panProj, dxMid, dyMid);
            nextRa = ((nextCenter.raDeg / 15) % 24 + 24) % 24;
            nextDec = Math.max(-89.99, Math.min(89.99, nextCenter.decDeg));
          }
          onChangeView((prev) => ({
            ...prev,
            fsz: nextFsz,
            ra: nextRa,
            dec: nextDec,
          }));
          setHoveredTarget(null);
        }
        return;
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      setPointerScreen({ x, y });

      const eff = getEffectiveTransformAtPoint(x, y, view);
      const proj = createProjectionParams(
        eff.view,
        size.width,
        size.height,
        lstDeg,
        observer.lat,
        eff.rotationDeg
      );
      setPointerEq(unprojectStereographic(x, y, proj));

      // Active Asterism Vertex Dragging with live Magnetic Star Snapping
      const vDrag = vertexDragRef.current;
      if (vDrag) {
        vDrag.moved = true;
        const snap = computeSnapAtPoint(x, y);
        if (snap) {
          setAsterismHoverSnap(snap);
          onMoveAsterismVertex(vDrag.objectId, vDrag.vertexIndex, snapToVertex(snap));
        }
        setHoveredTarget(null);
        return;
      }

      // Active Asterism Circle Dragging (live radius preview without panning chart)
      const cDrag = circleDragRef.current;
      if (cDrag) {
        if (!cDrag.moved && Math.hypot(e.clientX - cDrag.startX, e.clientY - cDrag.startY) > 5) {
          cDrag.moved = true;
        }
        const snap = computeSnapAtPoint(x, y);
        setAsterismHoverSnap(
          snap && (snap.snapped || asterismStore.settings.allowFreeSpace) ? snap : null
        );
        setHoveredTarget(null);
        return;
      }

      const drag = dragRef.current;
      if (drag && drag.active) {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (Math.hypot(dx, dy) > 4) {
          if (!drag.moved) {
            drag.moved = true;
            onUnlockCenter?.();
          }
        }
        if (drag.moved) {
          const startProj = createProjectionParams(
            drag.startView,
            size.width,
            size.height,
            lstDeg,
            observer.lat,
            drag.startRotationDeg
          );
          const nextCenter = panProjectionCenter(startProj, dx, dy);
          onChangeView((prev) => ({
            ...prev,
            ra: ((nextCenter.raDeg / 15) % 24 + 24) % 24,
            dec: Math.max(-89.99, Math.min(89.99, nextCenter.decDeg)),
          }));
          setHoveredTarget(null);
          setAsterismHoverSnap(null);
          return;
        }
      }

      if (rulerMode && !challengePickMode) {
        const resolved = resolveRulerPointAt(x, y);
        setRulerHoverPoint(resolved ? resolved.point : null);
        setHoveredTarget(resolved ? resolved.hit : null);
        return;
      } else if (rulerHoverPoint !== null) {
        setRulerHoverPoint(null);
      }

      if (starHopMode && !challengePickMode) {
        const resolved = resolveStarHopAnchorAt(x, y);
        setStarHopHoverAnchor(resolved ? resolved.anchor : null);
        setHoveredTarget(resolved ? resolved.hit : null);
        return;
      } else if (starHopHoverAnchor !== null) {
        setStarHopHoverAnchor(null);
      }

      if (asterismMode && !challengePickMode && asterismTool !== 'select') {
        const snap = computeSnapAtPoint(x, y);
        setAsterismHoverSnap(
          snap && (snap.snapped || asterismStore.settings.allowFreeSpace) ? snap : null
        );
        setHoveredTarget(null);
        return;
      } else if (
        asterismMode &&
        !challengePickMode &&
        asterismTool === 'select' &&
        asterismStore.activeAsterismId === null
      ) {
        // Show subtle snap preview when hovering a star to hint that clicking starts a new asterism
        const snap = computeSnapAtPoint(x, y);
        setAsterismHoverSnap(snap && snap.snapped ? snap : null);
      } else if (asterismHoverSnap !== null) {
        setAsterismHoverSnap(null);
      }

      if (!rulerMode && !challengePickMode) {
        const effHover = getEffectiveTransformAtPoint(x, y, view);
        const projHover = createProjectionParams(
          effHover.view,
          size.width,
          size.height,
          lstDeg,
          observer.lat,
          effHover.rotationDeg
        );
        const hitNote = hitTestAsterismNote(
          x,
          y,
          asterismStore,
          view.fsz,
          {
            project: (raDeg, decDeg, margin = 200) =>
              projectStereographic(raDeg, decDeg, projHover, margin),
          },
          editingNoteId
        );
        const nextZone = hitNote ? hitNote.zone : null;
        if (nextZone !== hoverNoteZone) {
          setHoverNoteZone(nextZone);
        }
        if (nextZone) {
          setHoveredTarget(null);
          return;
        }
      } else if (hoverNoteZone !== null) {
        setHoverNoteZone(null);
      }

      const hit = findHitTarget(x, y);
      setHoveredTarget(hit);
    };

    const finishPointer = (
      e: React.PointerEvent<HTMLCanvasElement>,
      isCancel: boolean
    ) => {
      activePointersRef.current.delete(e.pointerId);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }

      if (vertexDragRef.current) {
        const wasMoved = vertexDragRef.current.moved;
        vertexDragRef.current = null;
        setAsterismHoverSnap(null);
        if (!isCancel && wasMoved) {
          onCommitAsterismDrag();
        }
        return;
      }

      if (circleDragRef.current) {
        const cDrag = circleDragRef.current;
        circleDragRef.current = null;
        if (isCancel) {
          onCancelAsterismDraft();
          return;
        }
        if (cDrag.moved) {
          const rect = e.currentTarget.getBoundingClientRect();
          const upX = e.clientX - rect.left;
          const upY = e.clientY - rect.top;
          const snap = computeSnapAtPoint(upX, upY);
          if (snap && (snap.snapped || asterismStore.settings.allowFreeSpace)) {
            const edgeV = snapToVertex(snap);
            const rDeg = angularDistanceDeg(
              cDrag.center.raDeg,
              cDrag.center.decDeg,
              edgeV.raDeg,
              edgeV.decDeg
            );
            if (rDeg > 0.0005) {
              onCreateAsterismCircle(cDrag.center, Math.max(0.02, rDeg), undefined, edgeV);
            }
          }
        }
        return;
      }

      if (pinchRef.current?.active) {
        if (activePointersRef.current.size < 2) {
          pinchRef.current = null;
          // If one finger remains on screen after pinch, continue panning smoothly without stray click
          if (activePointersRef.current.size === 1) {
            const remaining = Array.from(activePointersRef.current.values())[0];
            const rect = e.currentTarget.getBoundingClientRect();
            const eff = getEffectiveTransformAtPoint(
              remaining.x - rect.left,
              remaining.y - rect.top,
              view
            );
            dragRef.current = {
              active: true,
              startX: remaining.x,
              startY: remaining.y,
              moved: true,
              startView: { ...eff.view },
              startRotationDeg: eff.rotationDeg,
            };
          } else {
            dragRef.current = null;
          }
        }
        return;
      }

      const drag = dragRef.current;
      dragRef.current = null;
      if (isCancel) return;

      if (drag && !drag.moved) {
        const rect = e.currentTarget.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;

        // Angular Distance Ruler Mode clicks (celestial object or empty space)
        if (rulerMode && !challengePickMode && onRulerPickPoint) {
          const resolved = resolveRulerPointAt(clickX, clickY);
          if (resolved) {
            onRulerPickPoint(resolved.point);
          }
          return;
        }

        // Interactive Star Hopping Mode clicks (snap to bright star / DSO)
        if (starHopMode && !challengePickMode && onStarHopPickAnchor) {
          const resolved = resolveStarHopAnchorAt(clickX, clickY);
          if (resolved) {
            onStarHopPickAnchor(resolved.anchor);
          }
          return;
        }

        // Custom Asterism & Star Chain Drawing Mode clicks
        if (asterismMode && !challengePickMode) {
          if (asterismTool === 'select') {
            const eff = getEffectiveTransformAtPoint(clickX, clickY, view);
            const proj = createProjectionParams(
              eff.view,
              size.width,
              size.height,
              lstDeg,
              observer.lat,
              eff.rotationDeg
            );
            const hitAst = hitTestAsterisms(
              clickX,
              clickY,
              asterismStore,
              asterismSelectedId,
              view.fsz,
              {
                project: (raDeg, decDeg, margin = 200) =>
                  projectStereographic(raDeg, decDeg, proj, margin),
              }
            );
            if (hitAst) {
              if (hitAst.kind === 'note_header') {
                if (editingNoteId === hitAst.objectId) {
                  onCommitAsterismDrag();
                  setEditingNoteId(null);
                }
                onToggleAsterismNoteCollapsed(hitAst.objectId);
              } else if (hitAst.kind === 'body') {
                const hitObj = asterismStore.objects.find((o) => o.id === hitAst.objectId);
                if (hitObj?.type === 'note' && !hitObj.noteCollapsed) {
                  setEditingNoteId(hitObj.id);
                }
              }
              onSelectAsterism(hitAst.objectId);
              return;
            }
            // If no asterism is currently selected and user clicks a star, auto-create a new asterism!
            if (asterismStore.activeAsterismId === null) {
              const snap = computeSnapAtPoint(clickX, clickY);
              if (snap && snap.snapped) {
                onStartNewAsterismFromStar(snapToVertex(snap));
                return;
              }
            }
            onSelectAsterism(null);
            // In drawing mode, clicking celestial targets must not open celestial info
            return;
          } else {
            const snap = computeSnapAtPoint(clickX, clickY);
            if (!snap) return;
            if (!snap.snapped && !asterismStore.settings.allowFreeSpace) return;

            if (asterismTool === 'label') {
              onCreateAsterismLabel(snapToVertex(snap));
            } else if (asterismTool === 'note') {
              const newNoteId = onCreateAsterismNote(snapToVertex(snap));
              if (newNoteId) {
                setEditingNoteId(newNoteId);
              }
            } else if (
              asterismTool === 'circle' &&
              (asterismStore.settings.circleLinkEyepiece || asterismStore.settings.circleLinkFinder)
            ) {
              const isEyepiece = asterismStore.settings.circleLinkEyepiece;
              const linkedFovDeg = isEyepiece
                ? Math.max(0.04, optics.eyepieceFovDeg)
                : Math.max(0.2, optics.finderFovDeg ?? 7.0);
              const linkedRadiusDeg = linkedFovDeg / 2;
              onCreateAsterismCircle(snapToVertex(snap), linkedRadiusDeg, {
                lineWidth: Math.max(0.5, Math.min(6.0, optics.reticleLineWidth ?? 1.4)),
                opacity: Math.max(0.1, Math.min(1.0, optics.reticleOpacity ?? 0.85)),
                linkedTitle:
                  optics.showReticleLabel !== false
                    ? formatLinkedReticleTitle(isEyepiece ? 'eyepiece' : 'finder', linkedFovDeg)
                    : undefined,
                linkedTitleDirection: optics.reticleLabelDirection ?? 'ne',
              });
            } else {
              onAddAsterismDraftPoint(snapToVertex(snap));
            }
            return;
          }
        }

        // Allow collapsing/expanding AND direct inline typing inside pinned Memo Boxes even when Drawing Mode is OFF
        if (!challengePickMode && !rulerMode && !starHopMode) {
          const effNote = getEffectiveTransformAtPoint(clickX, clickY, view);
          const projNote = createProjectionParams(
            effNote.view,
            size.width,
            size.height,
            lstDeg,
            observer.lat,
            effNote.rotationDeg
          );
          const hitNote = hitTestAsterismNote(
            clickX,
            clickY,
            asterismStore,
            view.fsz,
            {
              project: (raDeg, decDeg, margin = 200) =>
                projectStereographic(raDeg, decDeg, projNote, margin),
            },
            editingNoteId
          );
          if (hitNote) {
            if (hitNote.zone === 'header') {
              if (editingNoteId === hitNote.objectId) {
                onCommitAsterismDrag();
                setEditingNoteId(null);
              }
              onToggleAsterismNoteCollapsed(hitNote.objectId);
            } else {
              setEditingNoteId(hitNote.objectId);
            }
            return;
          }
        }

        const hit = findHitTarget(clickX, clickY);

        if (challengePickMode && onChallengeChartPick) {
          if (hit) {
            onChallengeChartPick({
              item: hit.item,
              raDeg: hit.item.data.ra,
              decDeg: hit.item.data.dec,
            });
          } else {
            const eff = getEffectiveTransformAtPoint(clickX, clickY, view);
            const proj = createProjectionParams(
              eff.view,
              size.width,
              size.height,
              lstDeg,
              observer.lat,
              eff.rotationDeg
            );
            const unproj = unprojectStereographic(clickX, clickY, proj);
            if (unproj) {
              onChallengeChartPick({
                item: null,
                raDeg: unproj.raDeg,
                decDeg: unproj.decDeg,
              });
            }
          }
          return;
        }

        const nowMs = Date.now();
        const prevClick = lastClickedTargetRef.current;
        const isRapidSecondClickOnSame = Boolean(
          hit &&
            prevClick &&
            prevClick.item.kind === hit.item.kind &&
            prevClick.item.data.id === hit.item.data.id &&
            nowMs - prevClick.timeMs < 400 &&
            Math.hypot(e.clientX - prevClick.clientX, e.clientY - prevClick.clientY) < 14
        );
        if (hit) {
          lastClickedTargetRef.current = {
            item: hit.item,
            timeMs: nowMs,
            clientX: e.clientX,
            clientY: e.clientY,
          };
        }
        onSelect(hit ? hit.item : null, {
          toggleDetailIfSame: Boolean(hit) && !isRapidSecondClickOnSame,
        });
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      finishPointer(e, false);
    };

    const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
      finishPointer(e, true);
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (challengePickMode || rulerMode || starHopMode) return;
      if (asterismMode && (asterismDraft || asterismTool !== 'select')) {
        if (asterismDraft && asterismDraft.vertices.length >= 2) {
          onFinishAsterismDraft();
        }
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      // Double-click on a drawn shape or text element in Select mode -> open Properties popover
      const tryHitAsterismShape = () => {
        if (asterismStore.objects.length === 0) return null;
        const eff = getEffectiveTransformAtPoint(x, y, view);
        const proj = createProjectionParams(
          eff.view,
          size.width,
          size.height,
          lstDeg,
          observer.lat,
          eff.rotationDeg
        );
        const hitAst = hitTestAsterisms(
          x,
          y,
          asterismStore,
          asterismSelectedId,
          view.fsz,
          {
            project: (raDeg, decDeg, margin = 200) =>
              projectStereographic(raDeg, decDeg, proj, margin),
          }
        );
        if (!hitAst) return null;
        return asterismStore.objects.find((o) => o.id === hitAst.objectId) ?? null;
      };

      if (asterismMode && asterismTool === 'select') {
        const hitObj = tryHitAsterismShape();
        if (hitObj) {
          onOpenAsterismShapeProps(hitObj.asterismId, hitObj.id);
        }
        return;
      }

      const hit = findHitTarget(x, y, 8);
      let targetItem: SelectedItem | null = hit ? hit.item : null;

      if (!targetItem && lastClickedTargetRef.current) {
        const last = lastClickedTargetRef.current;
        if (
          Date.now() - last.timeMs < 550 &&
          Math.hypot(e.clientX - last.clientX, e.clientY - last.clientY) < 14
        ) {
          targetItem = last.item;
        }
      }

      if (!targetItem) {
        if (!asterismMode) {
          const hitObj = tryHitAsterismShape();
          if (hitObj) {
            onOpenAsterismShapeProps(hitObj.asterismId, hitObj.id);
          }
        }
        return;
      }
      lastClickedTargetRef.current = null;
      onSelect(targetItem);
      const centerCoords = resolveSelectedCenterCoords(targetItem, observer.timestampMs);
      smoothCenterOn(centerCoords.ra, centerCoords.dec);
    };

    const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      const hit = findHitTarget(x, y, 8);
      const target = hit ? hit.item : selected;
      const clickEff = getEffectiveTransformAtPoint(x, y, view);
      const clickProj = createProjectionParams(
        clickEff.view,
        size.width,
        size.height,
        lstDeg,
        observer.lat,
        clickEff.rotationDeg
      );
      const clickEq = unprojectStereographic(x, y, clickProj);
      const dwarfMenuExtraH = onOpenDwarfControl ? (dwarfConnected ? 102 : 34) : 0;

      // In Asterism Drawing Mode:
      // Show the drawing menu (tools, props/layers, delete) + divider + original star chart menu.
      // Right-clicking empty space selects that empty location (clears previous shape selection
      // and never targets a previously selected shape for deletion).
      if (asterismMode && !challengePickMode) {
        let deleteTarget:
          | { kind: 'vertex'; objectId: string; vertexIndex: number }
          | { kind: 'object'; objectId: string }
          | null = null;

        if (!asterismDraft) {
          const hitAst = hitTestAsterisms(
            x,
            y,
            asterismStore,
            asterismSelectedId,
            view.fsz,
            {
              project: (raDeg, decDeg, margin = 200) =>
                projectStereographic(raDeg, decDeg, clickProj, margin),
            }
          );
          if (hitAst) {
            const hitObj = asterismStore.objects.find((o) => o.id === hitAst.objectId);
            if (hitObj) {
              if (asterismSelectedId !== hitAst.objectId) {
                onSelectAsterism(hitAst.objectId);
              }
              const canDeleteVertex =
                hitAst.kind === 'vertex' &&
                hitAst.vertexIndex !== undefined &&
                ((hitObj.type === 'polyline' && hitObj.vertices.length > 2) ||
                  (hitObj.type === 'polygon' && hitObj.vertices.length > 3));
              if (canDeleteVertex && hitAst.vertexIndex !== undefined) {
                deleteTarget = {
                  kind: 'vertex',
                  objectId: hitAst.objectId,
                  vertexIndex: hitAst.vertexIndex,
                };
              } else {
                deleteTarget = { kind: 'object', objectId: hitAst.objectId };
              }
            }
          } else if (asterismSelectedId !== null) {
            onSelectAsterism(null);
          }
        }

        const extraPlanetH =
          target?.kind === 'planet' && target.data.id === 'Moon'
            ? 64
            : target?.kind === 'planet' && target.data.id === 'Sun'
            ? 34
            : 0;
        const menuW = dwarfConnected ? (target ? 214 : 186) : target ? 196 : 164;
        const menuH = (target ? 496 : 374) + extraPlanetH + dwarfMenuExtraH;
        const clampedX = Math.max(8, Math.min(size.width - menuW - 8, x));
        const clampedY = Math.max(8, Math.min(size.height - menuH - 8, y));
        setContextMenu({
          mode: 'asterism',
          x: clampedX,
          y: clampedY,
          target,
          raDeg: clickEq?.raDeg,
          decDeg: clickEq?.decDeg,
          deleteTarget,
        });
        return;
      }

      const extraPlanetH =
        target?.kind === 'planet' && target.data.id === 'Moon'
          ? 64
          : target?.kind === 'planet' && target.data.id === 'Sun'
          ? 34
          : 0;
      const menuW = dwarfConnected ? (target ? 214 : 186) : target ? 196 : 164;
      const menuH = (target ? 372 : 232) + extraPlanetH + dwarfMenuExtraH;
      const clampedX = Math.max(8, Math.min(size.width - menuW - 8, x));
      const clampedY = Math.max(8, Math.min(size.height - menuH - 8, y));

      setContextMenu({
        mode: 'chart',
        x: clampedX,
        y: clampedY,
        target,
        raDeg: clickEq?.raDeg,
        decDeg: clickEq?.decDeg,
      });
    };

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      if (contextMenu) setContextMenu(null);
      cancelCenterAnim();
      onUserCameraInteract?.();
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.14 : 0.875;
      onChangeView((prev) => ({
        ...prev,
        fsz: Math.max(MIN_FSZ_DEG, Math.min(180, prev.fsz * factor)),
      }));
    };

    const centerAltAz = equatorialToHorizontal(view.ra * 15, view.dec, lstDeg, observer.lat);
    const pointerAltAz = pointerEq
      ? equatorialToHorizontal(pointerEq.raDeg, pointerEq.decDeg, lstDeg, observer.lat)
      : null;

    const nameLang = layers.starLabelLanguage ?? 'ko';
    const gaiaActive =
      layers.enableGaiaLive && view.fsz <= GAIA_LIVE_MAX_FSZ && renderStats.magLimit > 8.3;

    const formattedFov =
      view.fsz >= 10
        ? `${view.fsz.toFixed(1)}°`
        : view.fsz >= 1
        ? `${view.fsz.toFixed(2)}°`
        : view.fsz >= 0.1
        ? `${(view.fsz * 60).toFixed(1)}′`
        : `${(view.fsz * 60).toFixed(2)}′`;

    const parseFovInputDeg = (raw: string): number | null => {
      const cleaned = raw.trim().replace(/,/g, '');
      if (!cleaned) return null;
      const match = cleaned.match(/^([+-]?\d*(?:\.\d+)?)\s*(°|deg|도|'|′|arcmin|m|분|"|″|arcsec|s|초)?$/i);
      if (!match || !match[1]) return null;
      const val = Number(match[1]);
      if (!Number.isFinite(val) || val <= 0) return null;
      const unit = (match[2] || '').toLowerCase();
      let deg = val;
      if (unit === "'" || unit === '′' || unit === 'arcmin' || unit === 'm' || unit === '분') {
        deg = val / 60;
      } else if (unit === '"' || unit === '″' || unit === 'arcsec' || unit === 's' || unit === '초') {
        deg = val / 3600;
      }
      return Math.max(MIN_FSZ_DEG, Math.min(180, deg));
    };

    const commitFovInput = (raw: string) => {
      const parsed = parseFovInputDeg(raw);
      if (parsed !== null) {
        cancelCenterAnim();
        onUserCameraInteract?.();
        onChangeView((p) => ({ ...p, fsz: parsed }));
      }
    };

    const hudLeftPx = leftDrawerOpen && size.width >= 640 ? 282 : size.width >= 1024 ? 16 : 12;
    const hudRightPx = rightDrawerOpen && size.width >= 640 ? 282 : 12;
    const topControlsWidthPx = 288;
    const topRowAvailablePx = size.width - hudLeftPx - hudRightPx - topControlsWidthPx;
    const stackHudBelowControls = size.width < 768 || topRowAvailablePx < 420;
    const hudMaxWidthPx = stackHudBelowControls
      ? Math.max(200, size.width - hudLeftPx - hudRightPx)
      : Math.max(240, topRowAvailablePx - 12);

    const handleInsetPanTo = useCallback(
      (raDeg: number, decDeg: number) => {
        cancelCenterAnim();
        onUserCameraInteract?.();
        onUnlockCenter?.();
        const normRaH = (((raDeg % 360) + 360) % 360) / 15;
        const clampedDec = Math.max(-89.9, Math.min(89.9, decDeg));
        onChangeView((prev) => ({
          ...prev,
          ra: normRaH,
          dec: clampedDec,
        }));
      },
      [cancelCenterAnim, onUserCameraInteract, onUnlockCenter, onChangeView]
    );

    const handleCloseFinderInset = useCallback(() => {
      onChangeOptics((prev) => ({ ...prev, showFinderInset: false }));
    }, [onChangeOptics]);

    return (
      <div
        id="chart-stage"
        ref={containerRef}
        onContextMenu={(e) => e.preventDefault()}
        className="relative flex-1 h-full overflow-hidden select-none"
      >
        {/* Native WebGL HEALPix HiPS Photographic Sky Background */}
        <HipsBackground
          ref={hipsRef}
          hips={hips}
          view={view}
          optics={optics}
          observer={observer}
          theme={theme}
          width={size.width}
          height={size.height}
        />

        {/* Vector Star Chart Canvas Layer */}
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onDoubleClick={handleDoubleClick}
          onPointerLeave={() => {
            setHoveredTarget(null);
            setHoverNoteZone(null);
            setAsterismHoverSnap(null);
            setRulerHoverPoint(null);
            setStarHopHoverAnchor(null);
            setPointerEq(null);
            setPointerScreen(null);
          }}
          onContextMenu={handleContextMenu}
          onWheel={handleWheel}
          className={`relative z-10 block w-full h-full touch-none ${
            hoverNoteZone === 'header'
              ? 'cursor-pointer'
              : hoverNoteZone === 'body'
              ? 'cursor-text'
              : !rulerMode && !starHopMode && asterismMode && asterismTool === 'select'
              ? 'cursor-default'
              : 'cursor-crosshair'
          }`}
          style={{ touchAction: 'none' }}
        />

        {/* Direct On-Chart Inline Editor Overlay for Pinned Memo Box ('note') */}
        {editingNoteId &&
          (() => {
            const noteObj = asterismStore.objects.find(
              (o) => o.id === editingNoteId && o.type === 'note' && !o.noteCollapsed
            );
            if (!noteObj || noteObj.vertices.length === 0) return null;
            const proj = createProjectionParams(view, size.width, size.height, lstDeg, observer.lat, 0);
            const anchorPt = projectStereographic(
              noteObj.vertices[0].raDeg,
              noteObj.vertices[0].decDeg,
              proj,
              220
            );
            if (!anchorPt) return null;
            const parentGrp = asterismStore.asterisms.find((g) => g.id === noteObj.asterismId);
            const fovRange = parentGrp ? parentGrp.visibleFovRange : noteObj.visibleFovRange;
            const fallbackRefFov =
              parentGrp?.savedView?.fsz ?? Math.max(0.5, Math.min(15, fovRange[1] * 0.25));
            const layout = computeNoteBoxLayout(
              anchorPt,
              noteObj,
              null,
              true,
              view.fsz,
              fallbackRefFov
            );
            const {
              boxRect,
              headerRect,
              baseWidth,
              baseBodyH,
              baseFontSize,
              baseLineHeight,
              basePaddingX,
              baseBodyPadTop,
              baseBodyPadBottom,
              baseBorderRadius,
              scale,
            } = layout;
            const bodyHeight = Math.max(
              baseLineHeight * 3 + baseBodyPadTop + baseBodyPadBottom,
              baseBodyH
            );
            const rawBg =
              noteObj.noteBgColor && /^#[0-9a-fA-F]{6}$/.test(noteObj.noteBgColor)
                ? noteObj.noteBgColor
                : '#1E293B';
            const isLightBg = theme === 'red' ? false : isLightHexColor(rawBg);
            const textColor =
              theme === 'red' ? '#FCA5A5' : isLightBg ? '#1E293B' : '#F8FAFC';

            return (
              <textarea
                ref={noteTextareaRef}
                value={noteObj.memo ?? ''}
                onChange={(e) => onLiveEditAsterismNote(noteObj.id, e.target.value)}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                    e.preventDefault();
                    onCommitAsterismDrag();
                    setEditingNoteId(null);
                  }
                }}
                onBlur={() => {
                  onCommitAsterismDrag();
                  setEditingNoteId(null);
                }}
                placeholder="메모를 입력하세요... (Enter 줄바꿈 · Esc 완료)"
                aria-label="메모상자 내용 직접 입력"
                className="no-print absolute z-20 bg-transparent border-0 outline-none resize-none overflow-hidden"
                style={{
                  left: `${boxRect.x}px`,
                  top: `${headerRect.y + headerRect.h}px`,
                  width: `${baseWidth}px`,
                  height: `${bodyHeight}px`,
                  padding: `${baseBodyPadTop}px ${basePaddingX}px ${baseBodyPadBottom}px ${basePaddingX}px`,
                  fontSize: `${baseFontSize}px`,
                  lineHeight: `${baseLineHeight}px`,
                  fontFamily: '"IBM Plex Sans", "Noto Sans KR", sans-serif',
                  fontWeight: 500,
                  color: textColor,
                  caretColor: textColor,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  borderBottomLeftRadius: `${baseBorderRadius}px`,
                  borderBottomRightRadius: `${baseBorderRadius}px`,
                  transform: `scale(${scale})`,
                  transformOrigin: 'top left',
                }}
              />
            );
          })()}

        {/* Custom Star Chart / Asterism Drawing Right-Click Context Menu */}
        {contextMenu && (
          <div
            ref={contextMenuRef}
            role="menu"
            aria-label={contextMenu.mode === 'asterism' ? '그리기 도구 빠른 메뉴' : '성도 빠른 메뉴'}
            onContextMenu={(e) => e.preventDefault()}
            className={`no-print absolute z-50 py-1 border shadow-2xl backdrop-blur-md text-[12px] max-h-[calc(100%-16px)] overflow-y-auto bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)] ${
              contextMenu.target
                ? 'min-w-[178px]'
                : contextMenu.mode === 'asterism'
                ? 'min-w-[152px]'
                : 'min-w-[140px]'
            }`}
            style={{
              left: `${contextMenu.x}px`,
              top: `${contextMenu.y}px`,
              borderRadius: '6px',
            }}
          >
            {(() => {
              const dividerCls = 'border-[var(--ui-border)]';
              const rowPad = contextMenu.mode === 'asterism' ? 'py-1' : 'py-1.5';
              const baseItemCls = `w-full px-2.5 ${rowPad} flex items-center gap-2 text-left text-[11.5px] font-medium text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-accent-text)] transition-colors cursor-pointer`;

              const renderOriginalChartMenu = (target: SelectedItem | null) => {
                const inTonight = target ? sessionIds.has(target.data.id) : false;
                const targetTitle = target
                  ? formatSelectedFooterObject(target, catalogs.caldwell).label
                  : '';
                const targetMagStr =
                  target && Number.isFinite(target.data.mag)
                    ? `${target.data.mag.toFixed(1)}m`
                    : null;
                return (
                  <>
                    {target && (
                      <>
                        <div
                          className={`px-2.5 py-1.5 mb-0.5 border-b flex items-center justify-between gap-2 select-none bg-[var(--ui-bg-surface)] text-[var(--ui-accent-text)] ${dividerCls}`}
                          title={targetTitle}
                        >
                          <span className="text-[11.5px] font-semibold truncate max-w-[148px]">
                            {targetTitle}
                          </span>
                          {targetMagStr && (
                            <span className="font-mono text-[10px] opacity-75 shrink-0 tabular-nums">
                              {targetMagStr}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onSelect(target, { forceOpenDetail: true });
                            setContextMenu(null);
                          }}
                          className={baseItemCls}
                        >
                          <Info className="w-3.5 h-3.5 shrink-0 opacity-80" />
                          <span>천체 정보 보기</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onUnlockCenter?.();
                            const centerCoords = resolveSelectedCenterCoords(
                              target,
                              observer.timestampMs
                            );
                            smoothCenterOn(centerCoords.ra, centerCoords.dec);
                            setContextMenu(null);
                          }}
                          className={baseItemCls}
                        >
                          <Crosshair className="w-3.5 h-3.5 shrink-0 opacity-80" />
                          <span>시야 중심 가기</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onToggleSessionItem?.(target, '__tonight__');
                            setContextMenu(null);
                          }}
                          className={baseItemCls}
                        >
                          {inTonight ? (
                            <BookmarkCheck className="w-3.5 h-3.5 shrink-0 opacity-85" />
                          ) : (
                            <BookmarkPlus className="w-3.5 h-3.5 shrink-0 opacity-80" />
                          )}
                          <span>
                            {inTonight ? '오늘밤 관측목록 빼기' : '오늘밤 관측목록 넣기'}
                          </span>
                        </button>
                        {target.kind === 'planet' &&
                          target.data.id === 'Moon' &&
                          onOpenLunarTool && (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onOpenLunarTool('luna100');
                                  setContextMenu(null);
                                }}
                                className={baseItemCls}
                              >
                                <Trophy className="w-3.5 h-3.5 shrink-0 opacity-85" />
                                <span>루나 100 챌린지</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onOpenLunarTool('lunarexplorer');
                                  setContextMenu(null);
                                }}
                                className={baseItemCls}
                              >
                                <MapIcon className="w-3.5 h-3.5 shrink-0 opacity-85" />
                                <span>달 지형 탐색</span>
                              </button>
                            </>
                          )}
                        {target.kind === 'planet' &&
                          target.data.id === 'Sun' &&
                          onOpenSolarWeather && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onOpenSolarWeather('sun');
                                setContextMenu(null);
                              }}
                              className={baseItemCls}
                            >
                              <Sun className="w-3.5 h-3.5 shrink-0 opacity-85" />
                              <span>실시간 태양 · 우주날씨</span>
                            </button>
                          )}
                        <div className={`my-1 border-t ${dividerCls}`} />
                      </>
                    )}
                    {onOpenQuickSearch && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setContextMenu(null);
                          onOpenQuickSearch();
                        }}
                        className={baseItemCls}
                      >
                        <Search className="w-3.5 h-3.5 shrink-0 opacity-80" />
                        <span>탐색</span>
                      </button>
                    )}
                    {onToggleAsterismMode && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setContextMenu(null);
                          onToggleAsterismMode();
                        }}
                        className={`w-full px-2.5 ${rowPad} flex items-center justify-between gap-2 text-left text-[11.5px] font-medium transition-colors cursor-pointer ${
                          asterismMode
                            ? 'bg-[var(--ui-bg-hover)] text-[var(--ui-accent-text)]'
                            : 'text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-accent-text)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Waypoints className="w-3.5 h-3.5 shrink-0 opacity-80" />
                          <span>그리기</span>
                        </span>
                        {asterismMode && <Check className="w-3 h-3 shrink-0 opacity-90" />}
                      </button>
                    )}
                    {onToggleStarHopMode && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setContextMenu(null);
                          onToggleStarHopMode();
                        }}
                        className={`w-full px-2.5 ${rowPad} flex items-center justify-between gap-2 text-left text-[11.5px] font-medium transition-colors cursor-pointer ${
                          starHopMode || starHopRoute
                            ? 'bg-[var(--ui-bg-hover)] text-[var(--ui-accent-text)]'
                            : 'text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-accent-text)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Route className="w-3.5 h-3.5 shrink-0 opacity-80" />
                          <span>스타 호핑</span>
                        </span>
                        {(starHopMode || starHopRoute) && (
                          <Check className="w-3 h-3 shrink-0 opacity-90" />
                        )}
                      </button>
                    )}
                    {onOpenDwarfControl && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={dwarfConnected}
                        aria-disabled={dwarfConnected}
                        onClick={() => {
                          if (dwarfConnected) return;
                          setContextMenu(null);
                          onOpenDwarfControl();
                        }}
                        className={`w-full px-2.5 ${rowPad} flex items-center justify-between gap-2 text-left text-[11.5px] font-medium transition-colors ${
                          dwarfConnected
                            ? 'opacity-50 cursor-not-allowed text-[var(--ui-text-muted)]'
                            : 'cursor-pointer text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-accent-text)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Telescope className="w-3.5 h-3.5 shrink-0 opacity-85" />
                          <span>망원경 제어 (DWARF)</span>
                        </span>
                        {dwarfConnected && (
                          <span className="font-mono text-[10px] opacity-85">연결됨</span>
                        )}
                      </button>
                    )}
                    {dwarfConnected &&
                      ((onDwarfStartCalibration || onDwarfStopCalibration) ||
                        onToggleDwarfScopeLock ||
                        onDwarfDisconnect ||
                        ((onDwarfGotoPoint || onDwarfSyncPoint) &&
                          (target ||
                            (contextMenu.raDeg !== undefined &&
                              contextMenu.decDeg !== undefined)))) && (
                        <div className="ml-3.5 pl-1.5 pr-1 my-0.5 border-l-2 border-[var(--ui-border)] space-y-0.5">
                          {(onDwarfStartCalibration || onDwarfStopCalibration) && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                if (dwarfCalibrating) {
                                  onDwarfStopCalibration?.();
                                } else {
                                  onDwarfStartCalibration?.();
                                }
                                setContextMenu(null);
                              }}
                              className={`w-full px-2 ${rowPad} flex items-center gap-1.5 text-left text-[11px] font-medium rounded-sm text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-accent-text)] transition-colors cursor-pointer`}
                            >
                              <RefreshCw
                                className={`w-3 h-3 shrink-0 opacity-85 ${
                                  dwarfCalibrating ? 'animate-spin' : ''
                                }`}
                              />
                              <span>
                                {dwarfCalibrating ? '별 정렬 중단' : '별 정렬 (Calibration)'}
                              </span>
                            </button>
                          )}
                          {onDwarfGotoPoint &&
                            (target ||
                              (contextMenu.raDeg !== undefined &&
                                contextMenu.decDeg !== undefined)) && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  const obsMs = observer.timestampMs;
                                  if (target) {
                                    const coords = resolveSelectedCenterCoords(target, obsMs);
                                    const raHours = ((coords.ra / 15) % 24 + 24) % 24;
                                    onDwarfGotoPoint({
                                      name: targetTitle || '선택 천체',
                                      raHours,
                                      decDeg: coords.dec,
                                      target,
                                    });
                                  } else if (
                                    contextMenu.raDeg !== undefined &&
                                    contextMenu.decDeg !== undefined
                                  ) {
                                    const raHours = ((contextMenu.raDeg / 15) % 24 + 24) % 24;
                                    onDwarfGotoPoint({
                                      name: `${formatRA(contextMenu.raDeg)} · ${formatDec(
                                        contextMenu.decDeg
                                      )}`,
                                      raHours,
                                      decDeg: contextMenu.decDeg,
                                      target: null,
                                    });
                                  }
                                  setContextMenu(null);
                                }}
                                className={`w-full px-2 ${rowPad} flex items-center gap-1.5 text-left text-[11px] font-medium rounded-sm text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-accent-text)] transition-colors cursor-pointer`}
                              >
                                <Crosshair className="w-3 h-3 shrink-0 opacity-85" />
                                <span className="truncate max-w-[155px]">
                                  {target
                                    ? `DWARF GoTo (${targetTitle})`
                                    : 'DWARF GoTo (클릭 위치)'}
                                </span>
                              </button>
                            )}
                          {onDwarfSyncPoint &&
                            (target ||
                              (contextMenu.raDeg !== undefined &&
                                contextMenu.decDeg !== undefined)) && (
                              <button
                                type="button"
                                role="menuitem"
                                title={
                                  dwarfSynced && dwarfSyncedTargetName
                                    ? `현재 망원경이 이 지점을 향하고 있는 것으로 성도와 정렬 동기화합니다. (현재 기준: ${dwarfSyncedTargetName})`
                                    : '현재 망원경이 이 지점을 향하고 있는 것으로 성도와 정렬 동기화합니다.'
                                }
                                onClick={() => {
                                  const obsMs = observer.timestampMs;
                                  if (target) {
                                    const coords = resolveSelectedCenterCoords(target, obsMs);
                                    const raHours = ((coords.ra / 15) % 24 + 24) % 24;
                                    onDwarfSyncPoint({
                                      name: targetTitle || '선택 천체',
                                      raHours,
                                      decDeg: coords.dec,
                                      target,
                                    });
                                  } else if (
                                    contextMenu.raDeg !== undefined &&
                                    contextMenu.decDeg !== undefined
                                  ) {
                                    const raHours = ((contextMenu.raDeg / 15) % 24 + 24) % 24;
                                    onDwarfSyncPoint({
                                      name: `${formatRA(contextMenu.raDeg)} · ${formatDec(
                                        contextMenu.decDeg
                                      )}`,
                                      raHours,
                                      decDeg: contextMenu.decDeg,
                                      target: null,
                                    });
                                  }
                                  setContextMenu(null);
                                }}
                                className={`w-full px-2 ${rowPad} flex items-center gap-1.5 text-left text-[11px] font-medium rounded-sm transition-colors cursor-pointer ${
                                  dwarfSynced
                                    ? 'text-[var(--ui-accent-text)] bg-[var(--ui-bg-hover)]'
                                    : 'text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-accent-text)]'
                                }`}
                              >
                                <Target className="w-3 h-3 shrink-0 opacity-85" />
                                <span className="truncate max-w-[165px]">
                                  {target
                                    ? `정렬 동기화 Sync (${targetTitle})`
                                    : '정렬 동기화 Sync (클릭 위치)'}
                                </span>
                              </button>
                            )}
                          {onToggleDwarfScopeLock && (
                            <button
                              type="button"
                              role="menuitem"
                              title={
                                dwarfScopeLocked
                                  ? '현재 성도 중심이 망원경 시야에 고정되어 있습니다. 누르면 고정이 해제됩니다.'
                                  : '성도 중심을 망원경 현재 시야에 고정합니다. 망원경 이동 시 배경 밤하늘이 따라 움직입니다.'
                              }
                              onClick={() => {
                                onToggleDwarfScopeLock();
                                setContextMenu(null);
                              }}
                              className={`w-full px-2 ${rowPad} flex items-center justify-between gap-2 text-left text-[11px] font-medium rounded-sm transition-colors cursor-pointer ${
                                dwarfScopeLocked
                                  ? 'text-[var(--ui-accent-text)] bg-[var(--ui-bg-hover)]'
                                  : 'text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-accent-text)]'
                              }`}
                            >
                              <span className="flex items-center gap-1.5">
                                {dwarfScopeLocked ? (
                                  <Unlock className="w-3 h-3 shrink-0 opacity-90" />
                                ) : (
                                  <Lock className="w-3 h-3 shrink-0 opacity-85" />
                                )}
                                <span>{dwarfScopeLocked ? 'Unlock (고정 해제)' : 'Lock (시야 고정)'}</span>
                              </span>
                            </button>
                          )}
                          {onDwarfDisconnect && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onDwarfDisconnect();
                                setContextMenu(null);
                              }}
                              className={`w-full px-2 ${rowPad} flex items-center gap-1.5 text-left text-[11px] font-medium rounded-sm text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer`}
                            >
                              <WifiOff className="w-3 h-3 shrink-0 opacity-90" />
                              <span>망원경 연결 끊기</span>
                            </button>
                          )}
                        </div>
                      )}
                    {(onOpenQuickSearch ||
                      onToggleAsterismMode ||
                      onToggleStarHopMode ||
                      onOpenDwarfControl) && (
                      <div className={`my-1 border-t ${dividerCls}`} />
                    )}
                    {(
                      [
                        { az: 0 },
                        { az: 90 },
                        { az: 180 },
                        { az: 270 },
                      ] as const
                    ).map((dir) => {
                      const dirLabel = formatCardinalLabel(dir.az, nameLang);
                      return (
                      <button
                        key={dir.az}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onJumpCardinal?.(dir.az);
                          setContextMenu(null);
                        }}
                        className={`w-full px-2.5 ${rowPad} flex items-center justify-between text-left text-[11.5px] font-medium transition-colors cursor-pointer text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-accent-text)]`}
                      >
                        <span className="flex items-center gap-2">
                          <Compass className="w-3.5 h-3.5 shrink-0 opacity-75" />
                          <span>{dirLabel}</span>
                        </span>
                        <span className="font-mono text-[10px] opacity-60 tabular-nums">
                          {dir.az}°
                        </span>
                      </button>
                      );
                    })}
                  </>
                );
              };

              if (contextMenu.mode === 'asterism') {
                const itemCls = (active: boolean) =>
                  `w-full px-2.5 ${rowPad} flex items-center justify-between gap-2 text-left text-[11.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--ui-bg-hover)] text-[var(--ui-accent-text)]'
                      : 'text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-accent-text)]'
                  }`;
                const deleteTarget = contextMenu.deleteTarget;
                const deleteTag =
                  deleteTarget?.kind === 'vertex'
                    ? '꼭짓점'
                    : deleteTarget?.kind === 'object'
                    ? '도형'
                    : null;
                const deleteItemCls = deleteTarget
                  ? theme === 'white'
                    ? `w-full px-2.5 ${rowPad} flex items-center justify-between gap-2 text-left text-[11.5px] font-medium text-rose-600 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer`
                    : theme === 'red'
                    ? `w-full px-2.5 ${rowPad} flex items-center justify-between gap-2 text-left text-[11.5px] font-medium text-[#FF6B6B] hover:bg-[#2A0505] transition-colors cursor-pointer`
                    : `w-full px-2.5 ${rowPad} flex items-center justify-between gap-2 text-left text-[11.5px] font-medium text-rose-400 hover:bg-rose-950/60 hover:text-rose-300 transition-colors cursor-pointer`
                  : `w-full px-2.5 ${rowPad} flex items-center justify-between gap-2 text-left text-[11.5px] font-medium opacity-40 cursor-not-allowed`;

                const toolItems: { id: AsterismTool; label: string; icon: React.ReactNode }[] = [
                  { id: 'select', label: '선택', icon: <MousePointer2 className="w-3.5 h-3.5 shrink-0 opacity-80" /> },
                  { id: 'polyline', label: '폴리라인', icon: <Spline className="w-3.5 h-3.5 shrink-0 opacity-80" /> },
                  { id: 'polygon', label: '다각형', icon: <Hexagon className="w-3.5 h-3.5 shrink-0 opacity-80" /> },
                  { id: 'circle', label: '원', icon: <Circle className="w-3.5 h-3.5 shrink-0 opacity-80" /> },
                  { id: 'arrow', label: '방향선', icon: <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-80" /> },
                  {
                    id: 'divider',
                    label: '등분선',
                    icon: (
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        className="w-3.5 h-3.5 shrink-0 opacity-80"
                        aria-hidden="true"
                      >
                        <line x1="3" y1="12" x2="21" y2="12" />
                        <line x1="3" y1="8" x2="3" y2="16" />
                        <line x1="9" y1="9.5" x2="9" y2="14.5" />
                        <line x1="15" y1="9.5" x2="15" y2="14.5" />
                        <line x1="21" y1="8" x2="21" y2="16" />
                      </svg>
                    ),
                  },
                  { id: 'label', label: '텍스트', icon: <Type className="w-3.5 h-3.5 shrink-0 opacity-80" /> },
                  { id: 'note', label: '메모상자', icon: <StickyNote className="w-3.5 h-3.5 shrink-0 opacity-80" /> },
                ];
                return (
                  <>
                    {toolItems.map((item) => {
                      const isActive = asterismTool === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            if (asterismTool !== item.id) {
                              onChangeAsterismTool(item.id);
                            }
                            setContextMenu(null);
                          }}
                          className={itemCls(isActive)}
                        >
                          <span className="flex items-center gap-2">
                            {item.icon}
                            <span>{item.label}</span>
                          </span>
                          {isActive && <Check className="w-3 h-3 shrink-0 opacity-90" />}
                        </button>
                      );
                    })}
                    <div className={`my-1 border-t ${dividerCls}`} />
                    {(() => {
                      const propsDisabled = asterismTool === 'select' && !asterismSelectedId;
                      return (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={propsDisabled}
                          onClick={() => {
                            if (propsDisabled) return;
                            onChangeAsterismPopover(asterismPopover === 'props' ? 'none' : 'props');
                            setContextMenu(null);
                          }}
                          className={
                            propsDisabled
                              ? `${itemCls(false)} opacity-40 cursor-not-allowed`
                              : itemCls(asterismPopover === 'props')
                          }
                        >
                          <span className="flex items-center gap-2">
                            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 opacity-80" />
                            <span>속성</span>
                          </span>
                          {asterismPopover === 'props' && (
                            <Check className="w-3 h-3 shrink-0 opacity-90" />
                          )}
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onChangeAsterismPopover(asterismPopover === 'drawing' ? 'none' : 'drawing');
                        setContextMenu(null);
                      }}
                      className={itemCls(asterismPopover === 'drawing')}
                    >
                      <span className="flex items-center gap-2">
                        <Settings2 className="w-3.5 h-3.5 shrink-0 opacity-80" />
                        <span>그리기 속성</span>
                      </span>
                      {asterismPopover === 'drawing' && (
                        <Check className="w-3 h-3 shrink-0 opacity-90" />
                      )}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onChangeAsterismPopover(asterismPopover === 'layers' ? 'none' : 'layers');
                        setContextMenu(null);
                      }}
                      className={itemCls(asterismPopover === 'layers')}
                    >
                      <span className="flex items-center gap-2">
                        <Layers className="w-3.5 h-3.5 shrink-0 opacity-80" />
                        <span>레이어</span>
                      </span>
                      {asterismPopover === 'layers' && <Check className="w-3 h-3 shrink-0 opacity-90" />}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!deleteTarget}
                      onClick={() => {
                        if (!deleteTarget) return;
                        setContextMenu(null);
                        if (deleteTarget.kind === 'vertex') {
                          onDeleteAsterismVertex(deleteTarget.objectId, deleteTarget.vertexIndex);
                        } else {
                          onDeleteAsterismObject(deleteTarget.objectId);
                        }
                      }}
                      className={deleteItemCls}
                    >
                      <span className="flex items-center gap-2">
                        <Trash2 className="w-3.5 h-3.5 shrink-0 opacity-85" />
                        <span>삭제</span>
                      </span>
                      {deleteTag && (
                        <span className="text-[10px] opacity-70">{deleteTag}</span>
                      )}
                    </button>
                    <div className={`my-1 border-t ${dividerCls}`} />
                    {renderOriginalChartMenu(contextMenu.target)}
                  </>
                );
              }

              return renderOriginalChartMenu(contextMenu.target);
            })()}
          </div>
        )}

        {/* Top-Left Live Coordinate & Object Count Telemetry HUD (strictly single line, matched h-9 height with right FOV controls) */}
        <div
          className={`no-print pointer-events-none absolute z-20 h-9 flex items-center border px-2.5 sm:px-3 text-[10.5px] sm:text-[11px] lg:text-xs font-mono tabular-nums backdrop-blur-sm transition-[left,top] duration-200 ease-out overflow-hidden ${ui.hudOverlay}`}
          style={{
            borderRadius: '6px',
            left: `${hudLeftPx}px`,
            top: stackHudBelowControls ? '54px' : '12px',
            maxWidth: `${hudMaxWidthPx}px`,
          }}
        >
          <div className="flex flex-nowrap items-center gap-x-1.5 sm:gap-x-2 whitespace-nowrap overflow-hidden">
            <span className={`shrink-0 ${ui.accentText}`}>
              {view.coordSystem === 'horizontal' ? (
                <>
                  지평<span className="hidden sm:inline"> (Alt/Az)</span>
                </>
              ) : (
                <>
                  적도<span className="hidden sm:inline"> (RA/Dec)</span>
                </>
              )}
            </span>
            <span aria-hidden="true" className={`shrink-0 ${ui.textMuted}`}>·</span>
            <span className={`shrink-0 ${ui.textPrimary}`}>
              {view.coordSystem === 'horizontal'
                ? `고도 ${centerAltAz.altDeg.toFixed(1)}° · 방위각 ${centerAltAz.azDeg.toFixed(1)}° (${getCompassDirection(centerAltAz.azDeg, nameLang)})`
                : `RA ${formatRA(view.ra * 15)} · Dec ${formatDec(view.dec)}`}
            </span>
            <span aria-hidden="true" className={`shrink-0 ${ui.textMuted}`}>·</span>
            <span className={`shrink-0 ${ui.textMuted}`}>
              천체{' '}
              {(
                renderStats.stars +
                renderStats.dsos +
                renderStats.doubles +
                renderStats.solar
              ).toLocaleString()}
              개
            </span>
            {observer.minAltitudeDeg > -90 && (
              <>
                <span aria-hidden="true" className={`shrink-0 ${ui.textMuted}`}>·</span>
                <span className={`shrink-0 ${ui.accentText}`}>
                  고도 ≥{observer.minAltitudeDeg}° ({observer.highlightAboveMinAlt ? '흐림' : '숨김'})
                </span>
              </>
            )}
            {centerLocked && selected && (
              <>
                <span aria-hidden="true" className={`shrink-0 ${ui.textMuted}`}>·</span>
                <span className={`truncate ${ui.accentText}`}>
                  중심 추적:{' '}
                  {selected.kind === 'dso'
                    ? formatObjectDisplayName(
                        selected.data.koName,
                        selected.data.name,
                        formatCatalogCode(selected.data.id) || selected.data.id,
                        nameLang
                      )
                    : selected.kind === 'planet'
                    ? (() => {
                        const centerBody = resolveCenterTargetBody(
                          selected.data,
                          observer.timestampMs
                        );
                        return formatObjectDisplayName(
                          centerBody.koName,
                          centerBody.name,
                          centerBody.id,
                          nameLang
                        );
                      })()
                    : selected.kind === 'double'
                    ? formatObjectDisplayName(
                        selected.data.koName,
                        selected.data.name,
                        selected.data.bayer || selected.data.disc,
                        nameLang
                      )
                    : formatObjectDisplayName(
                        selected.data.koName,
                        selected.data.name,
                        selected.data.bayer || selected.data.id,
                        nameLang
                      )}
                </span>
              </>
            )}
            {dwarfConnected && dwarfScopeLocked && (
              <>
                <span aria-hidden="true" className={`shrink-0 ${ui.textMuted}`}>·</span>
                <span className={`shrink-0 ${ui.accentText}`}>
                  망원경 시야 고정 (Lock)
                </span>
              </>
            )}
            {(gaiaActive || (catalogs.localStarCount > 0 && renderStats.magLimit > 8.0)) && (
              <>
                <span aria-hidden="true" className={`shrink-0 ${ui.textMuted}`}>·</span>
                <span className={`shrink-0 ${ui.accentText}`}>
                  {catalogs.gaiaLoading
                    ? catalogs.gaiaProgress.mode === 'tile' && catalogs.gaiaProgress.totalTiles > 0
                      ? `Gaia ${catalogs.localStarCount > 0 ? '보완 ' : ''}로딩 (${catalogs.gaiaProgress.loadedTiles}/${catalogs.gaiaProgress.totalTiles})`
                      : catalogs.localStarCount > 0
                      ? 'Gaia 보완 로딩...'
                      : 'Gaia 로딩...'
                    : catalogs.gaiaProgress.status === 'local'
                    ? `로컬 성표 (≤${catalogs.localContinuousMaxMag.toFixed(1)}m)`
                    : catalogs.gaiaProgress.status === 'error'
                    ? catalogs.localStarCount > 0
                      ? `로컬 성표 (Gaia 지연)`
                      : 'Gaia 지연'
                    : renderStats.gaiaStars > 0
                    ? catalogs.localStarCount > 0 && catalogs.gaiaStars.length > 0
                      ? `로컬+Gaia (${renderStats.gaiaStars.toLocaleString()})`
                      : catalogs.localStarCount > 0
                      ? `로컬 성표 (${renderStats.gaiaStars.toLocaleString()})`
                      : `Gaia DR3 (${renderStats.gaiaStars.toLocaleString()})`
                    : catalogs.gaiaStars.length > 0
                    ? 'Gaia DR3 (0)'
                    : catalogs.localStarCount > 0
                    ? `로컬 성표 (≤${catalogs.localContinuousMaxMag.toFixed(1)}m)`
                    : 'Hipparcos'}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Bottom-Left Crosshair Pointer Telemetry */}
        {pointerEq && pointerAltAz && (
          <div
            className={`no-print pointer-events-none absolute z-20 bottom-3 border px-2 sm:px-3 py-1 sm:py-1.5 text-[10px] sm:text-[11px] font-mono tabular-nums backdrop-blur-sm transition-[left] duration-200 ease-out overflow-hidden shadow-sm ${ui.hudOverlay}`}
            style={{
              borderRadius: '6px',
              left: `${hudLeftPx}px`,
              maxWidth: `${Math.max(200, size.width - hudLeftPx - 12)}px`,
            }}
          >
            <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2 whitespace-nowrap overflow-hidden">
              <Crosshair className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
              <span className="shrink-0">
                <span className={ui.accentText}>RA</span>{' '}
                <span className={ui.textPrimary}>{formatRA(pointerEq.raDeg)}</span>{' '}
                <span className={ui.textMuted}>·</span>{' '}
                <span className={ui.accentText}>Dec</span>{' '}
                <span className={ui.textPrimary}>{formatDec(pointerEq.decDeg)}</span>
              </span>
              <span aria-hidden="true" className={`shrink-0 ${ui.textMuted}`}>|</span>
              <span className="shrink-0">
                <span className={ui.textSecondary}>고도</span>{' '}
                <span className={ui.textPrimary}>{pointerAltAz.altDeg.toFixed(1)}°</span>{' '}
                <span className={ui.textMuted}>·</span>{' '}
                <span className={ui.textSecondary}>방위각</span>{' '}
                <span className={ui.textPrimary}>
                  {pointerAltAz.azDeg.toFixed(1)}° ({getCompassDirection(pointerAltAz.azDeg, nameLang)})
                </span>
              </span>
            </div>
          </div>
        )}

        {/* Bottom-Left Wide-Field Finder Inset (PiP Minimap) */}
        {Boolean(optics.showFinderInset) && (
          <WideFieldInset
            view={view}
            theme={theme}
            uiThemePreset={uiThemePreset}
            layers={layers}
            optics={optics}
            observer={observer}
            catalogs={catalogs}
            selected={selected}
            asterismStore={asterismStore}
            mainSize={size}
            hudLeftPx={hudLeftPx}
            onPanTo={handleInsetPanTo}
            onCloseInset={handleCloseFinderInset}
          />
        )}

        {/* Bottom-Right Challenge Route Picking Banner */}
        {challengePickMode && (
          <div
            ref={challengePickDrag.panelRef}
            {...challengePickDrag.handleProps}
            title={challengePickDrag.handleTitle}
            className={`no-print absolute z-20 bottom-[92px] border px-2.5 py-1.5 text-[11px] backdrop-blur-sm transition-[right] duration-200 ease-out flex items-center gap-2 shadow-lg ${ui.hudOverlay}`}
            style={{
              borderRadius: '6px',
              right: rightDrawerOpen ? '304px' : '12px',
              ...challengePickDrag.handleProps.style,
              ...challengePickDrag.transformStyle,
            }}
          >
            <MapPin className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className={`font-semibold ${ui.accentText}`}>
                체크포인트 지정 중 ({challengeDraftCount})
              </span>
              <span className={`hidden sm:inline text-[10.5px] ${ui.textMuted}`}>
                · {challengePickAllowEmpty ? '천체 또는 빈 위치 클릭' : '천체 클릭으로 추가'}
              </span>
            </div>
            {challengeDraftCount > 0 && onUndoChallengeCheckpoint && (
              <button
                type="button"
                onClick={onUndoChallengeCheckpoint}
                title="방금 추가한 체크포인트 취소"
                className={`px-1.5 py-0.5 border text-[10px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                <Undo2 className="w-3 h-3" />
                <span>실행 취소</span>
              </button>
            )}
          </div>
        )}

        {/* Bottom-Right Angular Distance Ruler Banner */}
        {rulerMode && !challengePickMode && (
          <div
            ref={rulerDrag.panelRef}
            {...rulerDrag.handleProps}
            title={rulerDrag.handleTitle}
            className={`no-print absolute z-20 bottom-[92px] border px-2.5 py-1.5 text-[11px] backdrop-blur-sm transition-[right] duration-200 ease-out flex items-center gap-2 shadow-lg ${ui.hudOverlay}`}
            style={{
              borderRadius: '6px',
              right: rightDrawerOpen ? '304px' : '12px',
              ...rulerDrag.handleProps.style,
              ...rulerDrag.transformStyle,
            }}
          >
            <Ruler className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              {!rulerMeasurement ? (
                <>
                  <span className={`font-semibold ${ui.accentText}`}>척도</span>
                  <span className={`text-[10.5px] ${ui.textMuted}`}>
                    · 첫 번째 점(천체 또는 빈 공간)을 클릭하세요
                  </span>
                </>
              ) : !rulerMeasurement.end ? (
                <>
                  <span className={`font-semibold ${ui.accentText}`}>척도</span>
                  <span className={`text-[10.5px] ${ui.textMuted}`}>
                    · 두 번째 점을 클릭하세요
                    {rulerHoverPoint && (() => {
                      const sepDeg = angularDistanceDeg(
                        rulerMeasurement.start.raDeg,
                        rulerMeasurement.start.decDeg,
                        rulerHoverPoint.raDeg,
                        rulerHoverPoint.decDeg
                      );
                      if (sepDeg < 1e-5) return null;
                      const paDeg = positionAngleDeg(
                        rulerMeasurement.start.raDeg,
                        rulerMeasurement.start.decDeg,
                        rulerHoverPoint.raDeg,
                        rulerHoverPoint.decDeg
                      );
                      return (
                        <span className={`ml-1.5 font-mono font-semibold ${ui.textPrimary}`}>
                          {formatAngularDistanceDMS(sepDeg)} · 방위 {paDeg.toFixed(1)}° ({getCompassDirection(paDeg, nameLang)})
                        </span>
                      );
                    })()}
                  </span>
                </>
              ) : (() => {
                const sepDeg = angularDistanceDeg(
                  rulerMeasurement.start.raDeg,
                  rulerMeasurement.start.decDeg,
                  rulerMeasurement.end.raDeg,
                  rulerMeasurement.end.decDeg
                );
                const paDeg = positionAngleDeg(
                  rulerMeasurement.start.raDeg,
                  rulerMeasurement.start.decDeg,
                  rulerMeasurement.end.raDeg,
                  rulerMeasurement.end.decDeg
                );
                return (
                  <>
                    <span className={`font-semibold ${ui.accentText}`}>척도</span>
                    <span className={`font-mono font-semibold ${ui.textPrimary}`}>
                      {formatAngularDistanceDMS(sepDeg)}
                      {sepDeg >= 1e-5 && (
                        <> · 방위 {paDeg.toFixed(1)}° ({getCompassDirection(paDeg, nameLang)})</>
                      )}
                    </span>
                    <span className={`hidden sm:inline text-[10.5px] ${ui.textMuted}`}>
                      · 다른 곳 클릭 시 새 측정
                    </span>
                  </>
                );
              })()}
            </div>
            {rulerMeasurement && onClearRuler && (
              <button
                type="button"
                onClick={onClearRuler}
                title="측정선 지우기"
                className={`px-1.5 py-0.5 border text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                지우기
              </button>
            )}
            {onCloseRulerMode && (
              <button
                type="button"
                onClick={onCloseRulerMode}
                title="척도 종료 (Esc)"
                aria-label="척도 종료"
                className={`p-0.5 border transition-colors shrink-0 cursor-pointer ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Bottom-Right Interactive Star Hopping Guide HUD */}
        {(starHopMode || starHopRoute) && !challengePickMode && !rulerMode && (
          <div
            ref={starHopDrag.panelRef}
            className={`no-print absolute z-20 bottom-[92px] border px-2.5 py-2 text-[11px] backdrop-blur-sm transition-[right] duration-200 ease-out shadow-lg max-w-[376px] w-[min(376px,calc(100vw-24px))] ${ui.hudOverlay}`}
            style={{
              borderRadius: '6px',
              right: rightDrawerOpen ? '304px' : '12px',
              ...starHopDrag.transformStyle,
            }}
          >
            <div
              {...starHopDrag.handleProps}
              title={starHopDrag.handleTitle}
              className="flex items-center justify-between gap-1.5"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <GripVertical className={`w-3 h-3 shrink-0 -ml-1 ${ui.textMuted}`} aria-hidden="true" />
                <Route className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
                <span className={`font-semibold truncate ${ui.accentText}`}>스타 호핑</span>
                {starHopRoute && (
                  <span className={`text-[10px] font-mono shrink-0 ${ui.textMuted}`}>
                    {starHopRoute.legs.length}단계 · {starHopRoute.totalHopDeg.toFixed(1)}°
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onStarHopToggleCleanView && (
                  <button
                    type="button"
                    onClick={onStarHopToggleCleanView}
                    title="하이브리드 실사배경·관측챌린지·관측목록·그리기·관측기록·천체정보 별호핑을 잠시 숨깁니다 (창을 닫으면 원복)"
                    aria-pressed={starHopCleanView}
                    className={`px-1.5 py-0.5 border text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      starHopCleanView ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    집중
                  </button>
                )}
                {starHopRoute && onStarHopToggleFinderCircles && (
                  <button
                    type="button"
                    onClick={onStarHopToggleFinderCircles}
                    title={`파인더 시야원 (${(optics.finderFovDeg ?? 7.0).toFixed(1)}°) 표시 전환`}
                    className={`px-1.5 py-0.5 border text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      starHopShowFinderCircles ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    파인더원
                  </button>
                )}
                {starHopRoute && onStarHopFitRoute && (
                  <button
                    type="button"
                    onClick={onStarHopFitRoute}
                    title="전체 호핑 경로에 맞춰 성도 배율 조정"
                    className={`px-1.5 py-0.5 border text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    전체
                  </button>
                )}
                {(starHopStart || starHopTarget) && onClearStarHop && (
                  <button
                    type="button"
                    onClick={onClearStarHop}
                    title="호핑 경로 초기화"
                    className={`px-1.5 py-0.5 border text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    지우기
                  </button>
                )}
                {onCloseStarHopMode && (
                  <button
                    type="button"
                    onClick={onCloseStarHopMode}
                    title="스타 호핑 종료 (Esc)"
                    aria-label="스타 호핑 종료"
                    className={`p-0.5 border transition-colors cursor-pointer ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {onStarHopChangeMagOffset &&
              starHopMagLimit !== undefined &&
              starHopDsoMagLimit !== undefined &&
              starHopMagOffset !== undefined && (
                <div
                  className={`mt-1.5 flex items-center justify-between gap-2 border px-2 py-1 text-[10px] ${
                    starHopMagTempActive
                      ? 'border-[var(--ui-accent)] bg-[var(--ui-bg-hover)]'
                      : 'border-[var(--ui-border)] bg-[var(--ui-bg-surface)]'
                  }`}
                  style={{ borderRadius: '4px' }}
                  title="스타 호핑 중 임시 한계등급 조절 (저장된 설정을 바꾸지 않으며 창을 닫으면 자동 원복)"
                >
                  <div className="flex items-center gap-1 min-w-0 leading-none">
                    <span className="rounded border px-1 py-[1px] flex items-center gap-0.5 font-mono text-[10px] font-bold tabular-nums whitespace-nowrap bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-accent-text)]">
                      <StarIcon className="w-2.5 h-2.5 fill-current shrink-0" />
                      <span>{starHopMagLimit.toFixed(1)}</span>
                    </span>
                    <span className="rounded border px-1 py-[1px] flex items-center font-mono text-[10px] font-bold tabular-nums whitespace-nowrap bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-secondary)]">
                      DSO{' '}
                      {layers.showDso
                        ? starHopDsoMagLimit.toFixed(1)
                        : [
                            layers.showMessierCatalog ? 'M' : '',
                            layers.showCaldwellCatalog ? 'C' : '',
                            layers.showNgcIcCatalog ? 'N' : '',
                          ]
                            .filter(Boolean)
                            .join('+') || 'OFF'}
                    </span>
                    {starHopMagTempActive && (
                      <span className="text-[9px] font-semibold text-[var(--ui-accent-text)] whitespace-nowrap">
                        임시
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 leading-none shrink-0">
                    <input
                      type="range"
                      min={-3.0}
                      max={3.0}
                      step={0.2}
                      value={starHopMagOffset}
                      onChange={(e) => onStarHopChangeMagOffset(Number(e.target.value))}
                      aria-label="스타 호핑 임시 한계 등급 보정"
                      title="임시 한계 등급 보정 (-3.0m ~ +3.0m · 창 닫기 시 원복)"
                      className="w-[74px] h-1.5 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={onStarHopResetMagOffset}
                      title={
                        starHopMagTempActive
                          ? '클릭하여 원래 한계 등급 설정으로 복원'
                          : '클릭하여 임시 한계 등급 0.0m로 전환'
                      }
                      className={`font-mono text-[9.5px] tabular-nums whitespace-nowrap w-8 text-right hover:opacity-100 transition-opacity cursor-pointer ${
                        starHopMagTempActive || starHopMagOffset !== 0
                          ? 'text-[var(--ui-accent-text)] font-semibold'
                          : ui.textMuted
                      }`}
                    >
                      {starHopMagOffset >= 0
                        ? `+${starHopMagOffset.toFixed(1)}`
                        : starHopMagOffset.toFixed(1)}
                      m
                    </button>
                  </div>
                </div>
              )}

            {!starHopRoute ? (
              <div className={`mt-1.5 space-y-1 text-[10.5px] ${ui.textMuted}`}>
                <div className="flex items-center gap-1.5">
                  <span className={starHopStart ? `font-semibold ${ui.textPrimary}` : ''}>
                    {starHopStart
                      ? `★ 출발: ${starHopStart.label}${starHopStart.mag != null ? ` (${starHopStart.mag.toFixed(1)}m)` : ''}`
                      : '1. 출발할 밝은 별을 성도에서 클릭하세요'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={starHopTarget ? `font-semibold ${ui.textPrimary}` : ''}>
                    {starHopTarget
                      ? `◎ 목표: ${starHopTarget.label}`
                      : starHopStart
                      ? '2. 목표 딥스카이 천체(DSO)를 클릭하세요'
                      : '2. 이어서 목표 딥스카이 천체(DSO)를 클릭하세요'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-1.5 space-y-1">
                <div className={`flex items-center justify-between gap-2 text-[10px] ${ui.textMuted}`}>
                  <span className="truncate">
                    ★ {starHopRoute.start.label} → ◎ {starHopRoute.target.label}
                  </span>
                  {starHopRoute.patterns.length > 0 && (
                    <span className={`shrink-0 font-medium ${ui.accentText}`}>
                      패턴 {starHopRoute.patterns.length}개
                    </span>
                  )}
                </div>
                <div className="max-h-60 overflow-y-auto space-y-1 pr-0.5">
                  {starHopRoute.legs.map((leg, idx) => {
                    const isActive = starHopActiveLegIndex === idx;
                    const pattern = starHopRoute.patterns.find(
                      (p) => p.waypointId === leg.to.id
                    );
                    const isEpLeg = leg.recommendedOptic === 'eyepiece';
                    const opticBadgeText = isEpLeg
                      ? `아이피스 ${(leg.eyepieceSteps ?? leg.sepDeg / Math.max(0.15, starHopRoute.eyepieceFovDeg)).toFixed(1)}×`
                      : `파인더 ${leg.finderSteps.toFixed(1)}×`;
                    const stepBadgeCls = isActive
                      ? theme === 'white'
                        ? 'bg-sky-600 text-white'
                        : theme === 'red'
                        ? 'bg-red-300 text-black'
                        : 'bg-sky-400 text-slate-950'
                      : theme === 'white'
                      ? 'bg-amber-600 text-white'
                      : theme === 'red'
                      ? 'bg-red-500 text-black'
                      : 'bg-amber-400 text-slate-950';
                    return (
                      <button
                        key={`${leg.from.id}-${leg.to.id}-${idx}`}
                        type="button"
                        onClick={() =>
                          onStarHopSelectLeg?.(isActive ? null : idx)
                        }
                        className={`w-full text-left px-1.5 py-1.5 border text-[10.5px] transition-colors space-y-0.5 cursor-pointer ${
                          isActive ? ui.buttonActive : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '4px' }}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-4 h-4 rounded-full font-mono font-bold text-[9.5px] flex items-center justify-center shrink-0 ${stepBadgeCls}`}
                            >
                              {idx + 1}
                            </span>
                            <span className="truncate font-medium">
                              {leg.from.label} → {leg.to.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0 font-mono text-[9.5px]">
                            <span className="px-1 py-0.2 rounded border border-current/20 opacity-85 text-[9px]">
                              {opticBadgeText}
                            </span>
                            <span>
                              {leg.sepDeg >= 1 ? `${leg.sepDeg.toFixed(1)}°` : `${Math.round(leg.sepDeg * 60)}′`}
                            </span>
                            <span className="opacity-75">{leg.compass}</span>
                          </div>
                        </div>
                        {leg.directionHint && (
                          <div className={`pl-5 text-[9.5px] leading-snug flex items-start gap-1 ${isActive ? 'opacity-95' : ui.textMuted}`}>
                            <Compass className="w-2.5 h-2.5 shrink-0 mt-0.5 opacity-80" aria-hidden="true" />
                            <span>{leg.directionHint}</span>
                          </div>
                        )}
                        {leg.arrivalHint && (
                          <div className={`pl-5 text-[9.5px] leading-snug flex items-start gap-1 ${isActive ? 'opacity-90' : ui.textMuted}`}>
                            <span className="shrink-0 opacity-80" aria-hidden="true">
                              {pattern ? (pattern.kind === 'triangle' ? '△' : '⫶') : '◎'}
                            </span>
                            <span>{leg.arrivalHint}</span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className={`text-[9.5px] flex items-center justify-between ${ui.textMuted}`}>
                  <span>구간 클릭 시 해당 시야·길잡이 별 강조</span>
                  <span className="flex items-center gap-0.5">
                    <Target className="w-2.5 h-2.5" />
                    직선 {starHopRoute.directSepDeg.toFixed(1)}°
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Top-Right Quick Viewport Controls (Zoom, 180° All-Sky, Flip H/V — exact h-9 height matching left HUD) */}
        <div
          className={`no-print absolute z-20 top-3 h-9 flex items-center gap-1 border px-1 backdrop-blur-sm transition-[right] duration-200 ease-out ${ui.hudOverlay}`}
          style={{ borderRadius: '6px', right: rightDrawerOpen ? '282px' : '12px' }}
        >
          <button
            type="button"
            onClick={() =>
              onChangeView((p) => ({ ...p, fsz: Math.max(MIN_FSZ_DEG, p.fsz * 0.72) }))
            }
            title="확대 (Zoom In)"
            aria-label="확대"
            className={`w-7 h-7 flex items-center justify-center border transition-colors whitespace-nowrap shrink-0 ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <input
            type="text"
            inputMode="decimal"
            value={fovEditing ? fovInputDraft : formattedFov}
            onFocus={(e) => {
              fovCancelRef.current = false;
              const initialDeg =
                view.fsz >= 10
                  ? view.fsz.toFixed(1)
                  : view.fsz >= 1
                  ? view.fsz.toFixed(2)
                  : Number(view.fsz.toFixed(3)).toString();
              setFovInputDraft(initialDeg);
              setFovEditing(true);
              const inputEl = e.currentTarget;
              requestAnimationFrame(() => inputEl.select());
            }}
            onChange={(e) => setFovInputDraft(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                commitFovInput(fovInputDraft);
                setFovEditing(false);
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                fovCancelRef.current = true;
                setFovEditing(false);
                e.currentTarget.blur();
              }
            }}
            onBlur={() => {
              if (!fovCancelRef.current && fovEditing) {
                commitFovInput(fovInputDraft);
              }
              fovCancelRef.current = false;
              setFovEditing(false);
            }}
            aria-label="시야각(FOV) 직접 입력 (도 단위, 예: 15, 1.5, 30′)"
            title={`현재 시야각 (FOV): ${formattedFov} — 클릭하여 숫자 직접 입력 (예: 60, 2.5, 30′ · Enter 적용)`}
            className={`h-7 w-[62px] px-1 border text-center font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 outline-none transition-colors ${
              fovEditing
                ? ui.input
                : `border-transparent hover:border-current/25 bg-transparent cursor-text ${ui.accentText}`
            }`}
            style={{ borderRadius: '4px' }}
          />
          <button
            type="button"
            onClick={() =>
              onChangeView((p) => ({ ...p, fsz: Math.min(180, p.fsz * 1.38) }))
            }
            title="축소 (Zoom Out)"
            aria-label="축소"
            className={`w-7 h-7 flex items-center justify-center border transition-colors whitespace-nowrap shrink-0 ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeView((p) => ({ ...p, flipH: !p.flipH }))}
            title="좌우 반전 (전체 성도)"
            className={`h-7 px-2 border text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              view.flipH ? ui.buttonActive : ui.buttonIdle
            }`}
            style={{ borderRadius: '4px' }}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">좌우반전</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView((p) => ({ ...p, flipV: !p.flipV }))}
            title="상하 반전 (전체 성도)"
            className={`h-7 px-2 border text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              view.flipV ? ui.buttonActive : ui.buttonIdle
            }`}
            style={{ borderRadius: '4px' }}
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">상하반전</span>
          </button>
        </div>

        {/* Right-Edge Vertical Floating Asterism & Star Chain Toolbox (visible only when Drawing Mode is active) */}
        {asterismMode && (
          <AsterismToolbox
            theme={theme}
            rightDrawerOpen={rightDrawerOpen}
            view={view}
            optics={optics}
            store={asterismStore}
            activeTool={asterismTool}
            popover={asterismPopover}
            onChangePopover={onChangeAsterismPopover}
            selectedObjectId={asterismSelectedId}
            draft={asterismDraft}
            canUndo={asterismCanUndo}
            canRedo={asterismCanRedo}
            onChangeTool={onChangeAsterismTool}
            onFinishDraft={onFinishAsterismDraft}
            onUndoDraftPoint={onUndoAsterismDraftPoint}
            onCancelDraft={onCancelAsterismDraft}
            onUndo={onUndoAsterism}
            onRedo={onRedoAsterism}
            onCloseDrawingMode={onCloseAsterismMode}
            onSelectObject={onSelectAsterism}
            onUpdateObject={onUpdateAsterismObject}
            onDeleteObject={onDeleteAsterismObject}
            onUpdateSettings={onUpdateAsterismSettings}
            onSetActiveLayer={onSetAsterismActiveLayer}
            onToggleLayerVisible={onToggleAsterismLayerVisible}
            onCreateLayer={onCreateAsterismLayer}
            onRenameLayer={onRenameAsterismLayer}
            onDeleteLayer={onDeleteAsterismLayer}
            onSetActiveAsterism={onSetActiveAsterism}
            onCreateAsterismGroup={onCreateAsterismGroup}
            onRequestNewAsterism={onRequestNewAsterism}
            onUpdateAsterismGroup={onUpdateAsterismGroup}
            onDeleteAsterismGroup={onDeleteAsterismGroup}
            onToggleAsterismGroupVisible={onToggleAsterismGroupVisible}
            onApplyDefaultsToAsterismGroup={onApplyDefaultsToAsterismGroup}
            onSaveAsterismGroupView={onSaveAsterismGroupView}
            onFocusAsterismGroup={onFocusAsterismGroup}
            onLoadPresets={onLoadAsterismPresets}
            onImportBundle={onImportAsterismBundle}
            onChangeOptics={onChangeOptics}
            onChangeView={onChangeView}
          />
        )}

        {/* Hover Tooltip */}
        {hoveredTarget &&
          pointerScreen &&
          !dragRef.current?.moved &&
          !asterismMode && (
          <div
            className={`no-print pointer-events-none absolute z-30 border px-2.5 py-1.5 text-xs shadow-sm ${ui.hudOverlay}`}
            style={{
              left: Math.min(size.width - 220, pointerScreen.x + 14),
              top: Math.max(10, pointerScreen.y - 44),
              borderRadius: '6px',
            }}
          >
            {hoveredTarget.item.kind === 'dso' ? (
              <div>
                <div className="font-semibold font-mono">
                  {formatCatalogCode(hoveredTarget.item.data.id) || hoveredTarget.item.data.id}
                  {(() => {
                    const displayName = formatObjectDisplayName(
                      hoveredTarget.item.data.koName,
                      hoveredTarget.item.data.name,
                      '',
                      nameLang
                    );
                    return displayName ? ` · ${displayName}` : '';
                  })()}
                </div>
                <div className={`text-[11px] font-mono tabular-nums ${ui.textMuted}`}>
                  {hoveredTarget.item.data.altId
                    ? `${formatCatalogCode(hoveredTarget.item.data.altId)} · `
                    : ''}
                  {getDsoTypeLabel(hoveredTarget.item.data.type)} · {hoveredTarget.item.data.mag.toFixed(1)}m ·{' '}
                  {hoveredTarget.item.data.majAx.toFixed(1)}′
                </div>
              </div>
            ) : hoveredTarget.item.kind === 'planet' ? (
              <div>
                <div className="font-semibold">
                  {hoveredTarget.item.data.symbol}{' '}
                  {formatObjectDisplayName(
                    hoveredTarget.item.data.koName,
                    hoveredTarget.item.data.name,
                    hoveredTarget.item.data.id,
                    nameLang
                  )}
                </div>
                <div className={`text-[11px] font-mono tabular-nums ${ui.textMuted}`}>
                  {hoveredTarget.item.data.category} · {hoveredTarget.item.data.mag.toFixed(1)}m ·{' '}
                  {hoveredTarget.item.data.id === 'Moon'
                    ? `위상 ${hoveredTarget.item.data.phasePct}%`
                    : `${hoveredTarget.item.data.distAu.toFixed(2)} AU`}
                </div>
              </div>
            ) : hoveredTarget.item.kind === 'double' ? (
              <div>
                <div className="font-semibold">
                  {formatObjectDisplayName(
                    hoveredTarget.item.data.koName,
                    hoveredTarget.item.data.name,
                    hoveredTarget.item.data.bayer || hoveredTarget.item.data.disc,
                    nameLang
                  )}
                  {' · '}
                  <span className={ui.accentText}>
                    {hoveredTarget.item.data.isMultiple
                      ? `다중성 (${hoveredTarget.item.data.compCount}성)`
                      : '이중성'}
                  </span>
                </div>
                <div className={`text-[11px] font-mono tabular-nums ${ui.textMuted}`}>
                  {hoveredTarget.item.data.disc} · {hoveredTarget.item.data.mag1.toFixed(1)}/
                  {hoveredTarget.item.data.mag2.toFixed(1)}m · {hoveredTarget.item.data.sep.toFixed(1)}″ · PA{' '}
                  {hoveredTarget.item.data.pa}°
                </div>
              </div>
            ) : (
              <div>
                <div className="font-semibold">
                  {formatObjectDisplayName(
                    hoveredTarget.item.data.koName,
                    hoveredTarget.item.data.name,
                    hoveredTarget.item.data.bayer || hoveredTarget.item.data.id,
                    nameLang
                  )}
                </div>
                <div className={`text-[11px] font-mono tabular-nums ${ui.textMuted}`}>
                  {hoveredTarget.item.data.bayer ||
                    (hoveredTarget.item.data.gaiaId ? 'Gaia DR3' : hoveredTarget.item.data.con || 'HIP')}{' '}
                  · {hoveredTarget.item.data.mag.toFixed(2)}m · B-V{' '}
                  {hoveredTarget.item.data.bv.toFixed(2)}
                </div>
              </div>
            )}
            {challengePickMode && (
              <div className={`mt-1 pt-1 border-t text-[10.5px] font-semibold flex items-center gap-1 ${ui.divider} ${ui.accentText}`}>
                <Plus className="w-3 h-3 shrink-0" />
                <span>클릭하여 체크포인트 추가</span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);
