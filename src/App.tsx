import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bookmark,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Compass,
  Crosshair,
  Download,
  ExternalLink,
  FileText,
  Globe2,
  Grid3x3,
  Languages,
  Loader2,
  LogIn,
  Mountain,
  Palette,
  Printer,
  Route,
  Ruler,
  Search,
  Share2,
  Star,
  Sun,
  Target,
  Telescope,
  Trophy,
  Waypoints,
  X,
  Contrast as ContrastIcon,
  Frame as FrameIcon,
  MonitorSmartphone,
  Image as ImageIcon,
  NotebookPen,
  RectangleHorizontal,
  Cable,
} from 'lucide-react';
import { EquipmentControlWindow } from './components/EquipmentControlWindow';
import { SystemLogModal } from './components/SystemLogModal';
import { EquipmentMountStatus, useEquipmentController } from './hooks/useEquipmentController';
import { activityLog } from './utils/activityLogger';
import { resetAllPanelPositions } from './hooks/useDraggablePanel';
import { IconTile } from './components/DwarfIconTile';
import { composePrintPage, PRINT_PAPER_MM, PrintLayout, PrintPaper, printSheetMm } from './utils/printPageLayout';
import { createPrintPdfBlob, tryBrowserWindowPrint } from './utils/pdfPrint';
import { AuthSyncControls } from './components/AuthSyncControls';
import {
  ConfirmDialogContext,
  ConfirmDialogModal,
  ConfirmDialogOptions,
  PendingConfirmRequest,
} from './components/ConfirmDialog';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import { CelestialInfoWindow } from './components/CelestialInfoWindow';
import { ControlSidebar } from './components/ControlSidebar';
import { DwarfControlModal } from './components/DwarfControlModal';
import { DwarfFloatingWindow } from './components/DwarfFloatingWindow';
import { DwarfFolderPickerModal } from './components/DwarfFolderPickerModal';
import { LunarToolModal, LunarToolModalHandle, LunarToolMode } from './components/LunarToolModal';
import { NewAsterismModal } from './components/NewAsterismModal';
import { ObjectInspector } from './components/ObjectInspector';
import { ObservingSiteMapModal } from './components/ObservingSiteMapModal';
import { QuickExploreModal } from './components/QuickExploreModal';
import {
  PlanetSimulatorToolId,
  SolarExplorerModal,
  SolarExploreToolId,
} from './components/SolarExplorerModal';
import { SolarWeatherModal, SolarWeatherTab } from './components/SolarWeatherPanel';
import { StarChartCanvas, StarChartCanvasHandle } from './components/StarChartCanvas';
import { TimeControlBar } from './components/TimeControlBar';
import { TourGuideOverlay } from './components/TourGuideOverlay';
import { useDwarfController } from './hooks/useDwarfController';
import {
  HEADER_TOOLBAR_ITEM_MAP,
  HeaderToolbarItemId,
  HeaderToolbarVisibility,
  loadHeaderToolbarOrder,
  loadHeaderToolbarVisibility,
  reorderHeaderToolbar,
  saveHeaderToolbarOrder,
  saveHeaderToolbarVisibility,
} from './utils/headerToolbarConfig';
import {
  createDefaultChallengeTracks,
  hydrateChallengeTracksWithCatalog,
} from './data/challenges';
import {
  getSmartTelescopeMosaicMaxScale,
  isSmartTelescopeMosaicSupported,
  isSmartTelescopeRotatable,
  normalizeTelescopeOpticalType,
  SMART_TELESCOPE_PRESETS,
} from './data/equipmentCatalog';
import {
  ensureCoreCatalogs,
  ensureDeepDsos,
  ensureDeepStars,
  ensureDoubleStars,
  getCatalogSnapshot,
  useCatalogData,
} from './data/catalogLoader';
import { findLocalStarById } from './utils/localStarCatalogs';
import {
  AsterismCategory,
  AsterismDraftState,
  AsterismGroup,
  AsterismLayer,
  AsterismObject,
  AsterismStoreState,
  AsterismTool,
  AsterismToolboxPopover,
  AsterismVertex,
  ChallengeCheckpoint,
  ChallengeTrack,
  ChartHoverPreview,
  ChartViewState,
  CoordSystem,
  DEFAULT_SENSOR_EXPORT_CAPTION,
  DeepSkyObject,
  DwarfChartOverlayState,
  EquipmentPointingOverlay,
  EquipmentCategory,
  EquipmentItem,
  EquipmentLockerState,
  HipsSettings,
  LayerSettings,
  ObservationLogEntry,
  ObservationLogStoreState,
  ObserverConfig,
  ObservingListGroup,
  ObservingListsState,
  ObservingSessionEntry,
  OpticsLabelDirection,
  OpticsSettings,
  ProjectionMode,
  RulerMeasurement,
  RulerPoint,
  SavedObservingSite,
  SelectedItem,
  SensorExportCaptionConfig,
  Star as StarType,
  StarHopAnchor,
  StarHopGuide,
  ThemeMode,
  UiThemePresetId,
} from './types/astronomy';
import { computeStarHopRoute } from './utils/starHopping';
import {
  getLiveTranslationState,
  initLiveTranslator,
  LiveTranslationState,
  registerAstronomyNameGlossary,
  setUiLanguage,
  subscribeLiveTranslation,
  UI_LANGUAGE_OPTIONS,
  UiLanguageCode,
} from './utils/liveTranslator';
import {
  angularDistanceDeg,
  DEG2RAD,
  equatorialToHorizontal,
  evaluateMagLinkedHips,
  formatCardinalLabel,
  formatDec,
  formatRA,
  getDsoLimitingMagnitude,
  getLimitingMagnitude,
  getLSTDeg,
  horizontalToEquatorial,
  isValidProjectionMode,
  parseUrlState,
  RAD2DEG,
  syncUrlState,
  setApparentEpochMs,
} from './utils/astronomy';
import {
  BuiltInAsterismPreset,
  createBuiltInPresetAsterismBundles,
  decodeAsterismsFromUrlParam,
  DEFAULT_ASTERISM_LAYERS,
  getNextAsterismGroupName,
  getNextShapeName,
  loadAsterismStateFromLocal,
  makeAsterismId,
  saveAsterismStateToLocal,
} from './utils/asterismStorage';
import { destinationPointSpherical, getCircleRadiusDeg } from './utils/asterismRenderer';
import { CHALLENGES_STORAGE_KEY, mergeChallengeTracks } from './utils/challengeStorage';
import {
  formatObservationDateTime,
  loadObservationLogStore,
  mergeObservationLogStores,
  saveObservationLogStore,
} from './utils/observationLogStorage';
import {
  downloadSkylistFile,
  exportObservingListToSkylist,
  parseSkylistObjects,
  resolveSkylistObjects,
} from './utils/skylist';
import {
  buildChallengeTourStops,
  buildTonightTourStops,
  formatFovLabel,
  GuidedTourState,
  TOUR_DWELL_OPTIONS,
  TourStop,
} from './utils/tonightTour';
import {
  LayerSettingsBundle,
  loadSavedLayerSettings,
  sanitizeHipsSettings,
  sanitizeLayerSettings,
  saveLayerSettingsToLocal,
} from './utils/layerStorage';
import {
  CloudSubDocKey,
  CloudSyncPayload,
  CloudSyncStatus,
  computePayloadHashes,
  formatFriendlyAuthError,
  formatFriendlySyncError,
  LoadedCloudData,
  loadUserCloudData,
  saveUserCloudRoot,
  saveUserCloudSubdoc,
  stripEphemeralAsterisms,
  stripEphemeralChallenges,
  stripEphemeralOptics,
  stripUndefinedDeep,
  subscribeUserCloudData,
  SyncHashes,
} from './utils/cloudSync';
import {
  ACTIVE_SITE_STORAGE_KEY,
  mergeObservingSites,
  SAVED_SITES_STORAGE_KEY,
} from './utils/observingSites';
import {
  clampBortleClass,
  computeBortleMagPenalty,
  estimateSiteBortleClass,
} from './utils/bortle';
import {
  clampUiFontSizeStep,
  getUiFontOption,
  getUiFontSizeMetrics,
  isValidUiFontFamily,
  UiFontFamily,
} from './utils/uiTypography';
import {
  getSelectedCenterTargetKey,
  getSolarSystemBodies,
  getSolarSystemDailyTrail,
  resolveCenterTargetBody,
  resolveSelectedCenterCoords,
  setSolarSystemObserver,
} from './utils/solarSystem';
import {
  applyUiThemePresetToDom,
  getDefaultPresetForThemeMode,
  getNightActiveClass,
  getUiTheme,
  getUiThemePreset,
  isValidUiThemePresetId,
  UI_THEME_PRESETS,
} from './utils/themeClasses';
import {
  buildUserCustomThemeSnapshot,
  computeThemeStyleSignature,
  getUserCustomThemeAccentPreview,
  loadUserCustomTheme,
  sanitizeUserCustomTheme,
  saveUserCustomTheme,
  THEME_LINKED_LAYER_COLOR_RESET,
  UserCustomThemeSnapshot,
} from './utils/userCustomTheme';

const SESSION_STORAGE_KEY = 'sidereal_atlas_session_v1';
const OBSERVING_LISTS_STORAGE_KEY = 'sidereal_atlas_observing_lists_v1';
const INFO_DOCK_SIDE_STORAGE_KEY = 'sidereal_atlas_info_dock_side_v1';
const DEFAULT_OBSERVING_LIST_ID = 'list_default';
const DEFAULT_OBSERVING_LIST_NAME = '기본 관측 목록';

function stripSkylistExtension(fileName?: string): string {
  if (!fileName) return '';
  return fileName
    .trim()
    .replace(/\.(skylist|txt)$/i, '')
    .trim();
}

function makeUniqueListName(baseName: string, existing: ObservingListGroup[]): string {
  const cleaned = baseName.trim() || DEFAULT_OBSERVING_LIST_NAME;
  const used = new Set(existing.map((l) => l.name.trim().toLowerCase()));
  if (!used.has(cleaned.toLowerCase())) return cleaned;
  let n = 2;
  while (used.has(`${cleaned} (${n})`.toLowerCase())) n++;
  return `${cleaned} (${n})`;
}

function makeObservingListId(): string {
  return `olist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}
const EQUIPMENT_STORAGE_KEY = 'noxchart_equipment_v1';
const OPTICS_STORAGE_KEY = 'noxchart_optics_v1';
const APP_PREFS_STORAGE_KEY = 'noxchart_app_prefs_v1';

interface SavedAppPrefs {
  theme?: ThemeMode;
  uiThemePreset?: UiThemePresetId;
  useUserCustomTheme?: boolean;
  redIntensity?: number;
  uiFontFamily?: UiFontFamily;
  uiFontSizeStep?: number;
  sidebarsPinned?: boolean;
  sidebarsPushChart?: boolean;
  coordSystem?: CoordSystem;
  projection?: ProjectionMode;
  fsz?: number;
  flipH?: boolean;
  flipV?: boolean;
}

const DEFAULT_EQUIPMENT_LOCKER: EquipmentLockerState = {
  items: [
    {
      id: 'eq_default_scope_102',
      category: 'telescope',
      name: '102mm F7 ED 굴절',
      apertureMm: 102,
      focalLengthMm: 714,
      opticalType: '굴절',
    },
    {
      id: 'eq_default_ep_25',
      category: 'eyepiece',
      name: '25mm 광시야 아이피스',
      focalLengthMm: 25,
      afovDeg: 68,
    },
    {
      id: 'eq_default_ep_10',
      category: 'eyepiece',
      name: '10mm 초광시야 아이피스',
      focalLengthMm: 10,
      afovDeg: 82,
    },
    {
      id: 'eq_default_barlow_2x',
      category: 'barlow',
      name: '2× APO 바로우',
      factor: 2.0,
    },
    {
      id: 'eq_default_filter_uhc',
      category: 'filter',
      name: '2" UHC 성운 필터',
      filterType: 'UHC',
    },
    {
      id: 'eq_default_cam_533',
      category: 'camera',
      name: 'IMX533 냉각 카메라',
      sensorWidthMm: 11.31,
      sensorHeightMm: 11.31,
      pixelSizeUm: 3.76,
    },
  ],
  activeIds: {},
  sensorActiveIds: {},
};

const DEFAULT_VIEW: ChartViewState = {
  ra: 5.58,
  dec: 4.5,
  fsz: 95,
  flipH: false,
  flipV: false,
  coordSystem: 'horizontal',
  projection: 'hybrid',
};

const DEFAULT_THEME: ThemeMode = 'dark';

const DEFAULT_LAYERS: LayerSettings = {
  showGridEq: false,
  gridEqColor: '',
  showGridAltAz: true,
  gridAltAzColor: '',
  showGridLabels: true,
  gridLabelYPercent: 80,
  gridLabelXPercent: 20,
  gridLineWidth: 0.8,
  gridLineOpacity: 0.35,
  showHorizon: true,
  showTerrain: true,
  showEcliptic: false,
  showLunarOrbit: false,
  showCelestialPoles: false,
  showMilkyWay: false,
  showNebulaContours: false,
  showConstellationLines: true,
  constellationLineColor: '',
  constellationLineStyle: 'traditional',
  constellationLineOpacity: 0.35,
  constellationProjectionMode: 'modern',
  showConstellationArt: false,
  constellationArtScope: 'all',
  constellationArtOpacity: 0.45,
  showConstellationBoundaries: false,
  constellationBoundaryOpacity: 0.35,
  showConstellationNames: true,
  constellationNameColor: '',
  constellationNameOpacity: 0.35,
  showSolarSystem: true,
  showSolarSun: true,
  showSolarPlanets: true,
  showSolarMoons: true,
  showSolarDwarfs: true,
  showSolarAsteroids: true,
  asteroidMaxMag: 15.0,
  asteroidHideBelowHorizon: false,
  asteroidHideNearSun: false,
  showSolarComets: true,
  cometObservableOnly: true,
  cometMaxMag: 15.0,
  cometHideBelowHorizon: false,
  cometHideNearSun: true,
  showSupernovae: true,
  supernovaMaxMag: 17.5,
  supernovaHideStale: false,
  showPlanetSurface: true,
  showSolarSystemOrbits: false,
  showSolarSystemLabels: true,
  solarSystemLabelColor: '',
  solarSystemLabelOpacity: 1.0,
  showStarOutlines: false,
  starOutlineColor: '',
  starOutlineOpacity: 1.0,
  showStarColors: true,
  showDoubleStars: true,
  doubleStarColor: '',
  showDoublePairs: true,
  showMultipleStars: true,
  doubleStarDensityPct: 30,
  doubleStarMinSepArcsec: 1,
  showDoubleStarLabels: true,
  doubleStarLabelDensityPct: 12,
  doubleStarSymbolOpacity: 1.0,
  doubleStarLabelOpacity: 1.0,
  showDso: true,
  dsoColor: '',
  showMessierCatalog: false,
  messierColor: '',
  messierLabelOpacity: 1.0,
  showCaldwellCatalog: false,
  caldwellColor: '',
  caldwellLabelOpacity: 1.0,
  showNgcIcCatalog: false,
  ngcIcColor: '',
  ngcIcLabelOpacity: 1.0,
  dsoSymbolDensityPct: 30,
  showDsoLabels: true,
  dsoLabelDensityPct: 30,
  dsoSymbolOpacity: 1.0,
  dsoLabelOpacity: 1.0,
  showStarLabels: true,
  starLabelLanguage: 'ko',
  constellationNameStyle: 'name_abbr',
  starNameStyle: 'traditional',
  dsoNameStyle: 'code_name',
  showProperStarNames: false,
  properStarNameDensityPct: 100,
  starLabelDensityPct: 25,
  starLabelColor: '',
  starLabelOpacity: 1.0,
  showFieldStars: true,
  enableGaiaLive: true,
  magOffset: 0,
  dsoMagOffset: 0,
  catalogFilter: 'all',
  dsoCategories: {
    GX: true,
    OC: true,
    GC: true,
    DN: true,
    DARK: true,
    PN: true,
    SNR: true,
    AST: true,
  },
  highlightSessionPlan: false,
  sessionPlanColor: '#F59E0B',
  sessionPlanOpacity: 1.0,
  challengeColor: '',
  challengeOpacity: 1.0,
  challengeLineWidth: 0.8,
  showAtmosphericExtinction: false,
  extinctionCoeff: 0.25,
  showDayNightTwilight: false,
};

const DEFAULT_HIPS: HipsSettings = {
  enabled: true,
  survey: 'dss2',
  opacity: 0.7,
  linkToMagLimit: false,
};

const DEFAULT_OPTICS: OpticsSettings = {
  showCrosshair: false,
  crosshairColor: undefined,
  showTelrad: false,
  telradColor: undefined,
  showFinder7x50: false,
  finderFovDeg: 7.0,
  finderLabel: '7×50 파인더',
  finderColor: undefined,
  finderCrosshair: false,
  finderFlipH: false,
  finderFlipV: false,
  showEyepiece: false,
  eyepieceColor: undefined,
  eyepieceFlipH: false,
  eyepieceFlipV: false,
  eyepieceFovDeg: 1.7,
  eyepieceRotationDeg: 0,
  eyepieceLabel: '망원경 아이피스',
  eyepieceInputMode: 'equipment',
  telescopeFocalLengthMm: 1000,
  eyepieceFocalLengthMm: 25,
  eyepieceAfovDeg: 68,
  reticleLineWidth: 1.4,
  reticleOpacity: 0.85,
  showReticleLabel: true,
  reticleLabelDirection: 'ne',
  showSensorBox: false,
  sensorBoxColor: undefined,
  sensorWidthDeg: 2.15,
  sensorHeightDeg: 1.21,
  sensorRotationDeg: 0,
  sensorEquipmentLabel: undefined,
  sensorRotationLocked: false,
  sensorMosaicSupported: false,
  sensorMosaicMaxScale: 2.0,
  sensorMosaicScaleW: 1.0,
  sensorMosaicScaleH: 1.0,
  sensorExportCaption: { ...DEFAULT_SENSOR_EXPORT_CAPTION },
  showStarHop: false,
  starHopAnchorStarId: null,
  showSelectionMark: true,
  showFinderInset: false,
};

const DEFAULT_OBSERVER: ObserverConfig = {
  name: '서울 (Seoul)',
  lat: 37.5665,
  lon: 126.978,
  timestampMs: Date.now(),
  useLiveTime: false,
  isPlaying: false,
  timeRateSecPerSec: 1,
  minAltitudeDeg: -90,
  highlightAboveMinAlt: false,
  bortleEnabled: false,
  bortleClass: estimateSiteBortleClass(37.5665, 126.978, '서울 (Seoul)').bortle,
};

function reorderItemsById<T extends { id: string }>(
  items: T[],
  fromId: string,
  toId: string
): T[] {
  if (fromId === toId) return items;
  const fromIdx = items.findIndex((item) => item.id === fromId);
  const toIdx = items.findIndex((item) => item.id === toId);
  if (fromIdx < 0 || toIdx < 0) return items;
  const next = [...items];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

function loadSavedAppPrefs(): SavedAppPrefs {
  try {
    const raw = localStorage.getItem(APP_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        const res: SavedAppPrefs = {};
        if (parsed.theme === 'dark' || parsed.theme === 'white' || parsed.theme === 'red') {
          res.theme = parsed.theme;
        }
        if (isValidUiThemePresetId(parsed.uiThemePreset)) {
          res.uiThemePreset = parsed.uiThemePreset;
        }
        if (typeof parsed.useUserCustomTheme === 'boolean') {
          res.useUserCustomTheme = parsed.useUserCustomTheme;
        }
        if (typeof parsed.redIntensity === 'number' && Number.isFinite(parsed.redIntensity)) {
          res.redIntensity = Math.max(0, Math.min(100, Math.round(parsed.redIntensity)));
        }
        if (isValidUiFontFamily(parsed.uiFontFamily)) {
          res.uiFontFamily = parsed.uiFontFamily;
        }
        if (typeof parsed.uiFontSizeStep === 'number' && Number.isFinite(parsed.uiFontSizeStep)) {
          res.uiFontSizeStep = clampUiFontSizeStep(parsed.uiFontSizeStep);
        }
        if (typeof parsed.sidebarsPinned === 'boolean') {
          res.sidebarsPinned = parsed.sidebarsPinned;
        }
        if (typeof parsed.sidebarsPushChart === 'boolean') {
          res.sidebarsPushChart = parsed.sidebarsPushChart;
        }
        if (parsed.coordSystem === 'horizontal' || parsed.coordSystem === 'equatorial') {
          res.coordSystem = parsed.coordSystem;
        }
        if (isValidProjectionMode(parsed.projection)) {
          res.projection = parsed.projection;
        }
        if (typeof parsed.fsz === 'number' && Number.isFinite(parsed.fsz)) {
          res.fsz = Math.max(0.008, Math.min(180, parsed.fsz));
        }
        if (typeof parsed.flipH === 'boolean') res.flipH = parsed.flipH;
        if (typeof parsed.flipV === 'boolean') res.flipV = parsed.flipV;
        return res;
      }
    }
  } catch {
    // Ignore storage parse failure
  }
  return {};
}

function sanitizeOpticsSettings(raw: unknown): OpticsSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_OPTICS,
      sensorExportCaption: { ...DEFAULT_SENSOR_EXPORT_CAPTION },
    };
  }
  const parsed = raw as Record<string, unknown>;
  const boolOr = (k: keyof OpticsSettings, fallback: boolean): boolean =>
    typeof parsed[k] === 'boolean' ? (parsed[k] as boolean) : fallback;
  const numOr = (k: keyof OpticsSettings, fallback: number, min: number, max: number): number =>
    typeof parsed[k] === 'number' && Number.isFinite(parsed[k] as number)
      ? Math.max(min, Math.min(max, parsed[k] as number))
      : fallback;
  const mode: OpticsSettings['eyepieceInputMode'] =
    parsed.eyepieceInputMode === 'direct' ||
    parsed.eyepieceInputMode === 'calc' ||
    parsed.eyepieceInputMode === 'equipment'
      ? parsed.eyepieceInputMode
      : DEFAULT_OPTICS.eyepieceInputMode;

  const hexColorOr = (k: keyof OpticsSettings): string | undefined => {
    const val = parsed[k];
    return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())
      ? val.trim().toUpperCase()
      : undefined;
  };

  return {
    ...DEFAULT_OPTICS,
          showCrosshair: boolOr('showCrosshair', DEFAULT_OPTICS.showCrosshair),
          crosshairColor: hexColorOr('crosshairColor'),
          showTelrad: boolOr('showTelrad', DEFAULT_OPTICS.showTelrad),
          telradColor: hexColorOr('telradColor'),
          showFinder7x50: boolOr('showFinder7x50', DEFAULT_OPTICS.showFinder7x50),
          finderFovDeg: numOr('finderFovDeg', DEFAULT_OPTICS.finderFovDeg ?? 7.0, 0.5, 25),
          finderLabel:
            typeof parsed.finderLabel === 'string' && parsed.finderLabel.trim()
              ? parsed.finderLabel
              : DEFAULT_OPTICS.finderLabel,
          finderColor: hexColorOr('finderColor'),
          finderCrosshair: boolOr('finderCrosshair', Boolean(DEFAULT_OPTICS.finderCrosshair)),
          finderFlipH: boolOr('finderFlipH', Boolean(DEFAULT_OPTICS.finderFlipH)),
          finderFlipV: boolOr('finderFlipV', Boolean(DEFAULT_OPTICS.finderFlipV)),
          showEyepiece: boolOr('showEyepiece', DEFAULT_OPTICS.showEyepiece),
          eyepieceColor: hexColorOr('eyepieceColor'),
          eyepieceFlipH: boolOr('eyepieceFlipH', Boolean(DEFAULT_OPTICS.eyepieceFlipH)),
          eyepieceFlipV: boolOr('eyepieceFlipV', Boolean(DEFAULT_OPTICS.eyepieceFlipV)),
          eyepieceFovDeg: numOr('eyepieceFovDeg', DEFAULT_OPTICS.eyepieceFovDeg, 0.05, 20),
          eyepieceRotationDeg: numOr('eyepieceRotationDeg', DEFAULT_OPTICS.eyepieceRotationDeg, 0, 360),
          eyepieceLabel:
            typeof parsed.eyepieceLabel === 'string' && parsed.eyepieceLabel.trim()
              ? parsed.eyepieceLabel
              : DEFAULT_OPTICS.eyepieceLabel,
          eyepieceInputMode: mode,
          telescopeFocalLengthMm: numOr(
            'telescopeFocalLengthMm',
            DEFAULT_OPTICS.telescopeFocalLengthMm,
            50,
            10000
          ),
          eyepieceFocalLengthMm: numOr(
            'eyepieceFocalLengthMm',
            DEFAULT_OPTICS.eyepieceFocalLengthMm,
            1,
            100
          ),
          eyepieceAfovDeg: numOr('eyepieceAfovDeg', DEFAULT_OPTICS.eyepieceAfovDeg, 20, 120),
          reticleLineWidth: numOr(
            'reticleLineWidth',
            DEFAULT_OPTICS.reticleLineWidth ?? 1.4,
            0.5,
            6.0
          ),
          reticleOpacity: numOr(
            'reticleOpacity',
            DEFAULT_OPTICS.reticleOpacity ?? 0.85,
            0.1,
            1.0
          ),
          showReticleLabel: boolOr(
            'showReticleLabel',
            DEFAULT_OPTICS.showReticleLabel ?? true
          ),
          reticleLabelDirection: (
            ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as OpticsLabelDirection[]
          ).includes(parsed.reticleLabelDirection as OpticsLabelDirection)
            ? (parsed.reticleLabelDirection as OpticsLabelDirection)
            : DEFAULT_OPTICS.reticleLabelDirection ?? 'ne',
          showSensorBox: boolOr('showSensorBox', DEFAULT_OPTICS.showSensorBox),
          sensorBoxColor: hexColorOr('sensorBoxColor'),
          sensorWidthDeg: numOr('sensorWidthDeg', DEFAULT_OPTICS.sensorWidthDeg, 0.02, 40),
          sensorHeightDeg: numOr('sensorHeightDeg', DEFAULT_OPTICS.sensorHeightDeg, 0.02, 40),
          sensorRotationDeg: numOr('sensorRotationDeg', DEFAULT_OPTICS.sensorRotationDeg, 0, 360),
          sensorEquipmentLabel:
            typeof parsed.sensorEquipmentLabel === 'string' && parsed.sensorEquipmentLabel.trim()
              ? parsed.sensorEquipmentLabel.trim()
              : undefined,
          sensorRotationLocked: boolOr('sensorRotationLocked', false),
          sensorMosaicSupported: boolOr('sensorMosaicSupported', false),
          sensorMosaicMaxScale: numOr('sensorMosaicMaxScale', 2.0, 1.2, 4.0),
          sensorMosaicScaleW: numOr('sensorMosaicScaleW', 1.0, 1.0, 4.0),
          sensorMosaicScaleH: numOr('sensorMosaicScaleH', 1.0, 1.0, 4.0),
          sensorExportCaption: (() => {
            const rawCap = parsed.sensorExportCaption;
            if (!rawCap || typeof rawCap !== 'object') {
              return { ...DEFAULT_SENSOR_EXPORT_CAPTION };
            }
            const c = rawCap as Record<string, unknown>;
            const capBool = (k: keyof SensorExportCaptionConfig, fb: boolean): boolean =>
              typeof c[k] === 'boolean' ? (c[k] as boolean) : fb;
            return {
              showTargetName: capBool(
                'showTargetName',
                DEFAULT_SENSOR_EXPORT_CAPTION.showTargetName
              ),
              showCoordinates: capBool(
                'showCoordinates',
                DEFAULT_SENSOR_EXPORT_CAPTION.showCoordinates
              ),
              showDateTime: capBool('showDateTime', DEFAULT_SENSOR_EXPORT_CAPTION.showDateTime),
              showLocation: capBool('showLocation', DEFAULT_SENSOR_EXPORT_CAPTION.showLocation),
              showConstellation: capBool(
                'showConstellation',
                DEFAULT_SENSOR_EXPORT_CAPTION.showConstellation
              ),
              showEquipmentFov: capBool(
                'showEquipmentFov',
                DEFAULT_SENSOR_EXPORT_CAPTION.showEquipmentFov
              ),
              showRotation: capBool('showRotation', DEFAULT_SENSOR_EXPORT_CAPTION.showRotation),
              showNoxChartBrand: capBool(
                'showNoxChartBrand',
                DEFAULT_SENSOR_EXPORT_CAPTION.showNoxChartBrand
              ),
              customNote:
                typeof c.customNote === 'string' ? c.customNote.slice(0, 80) : '',
            };
          })(),
    showStarHop: boolOr('showStarHop', DEFAULT_OPTICS.showStarHop),
    starHopAnchorStarId: null,
    showSelectionMark: boolOr('showSelectionMark', DEFAULT_OPTICS.showSelectionMark),
    showFinderInset: boolOr('showFinderInset', DEFAULT_OPTICS.showFinderInset ?? false),
  };
}

function loadSavedOpticsSettings(): OpticsSettings {
  try {
    const raw = localStorage.getItem(OPTICS_STORAGE_KEY);
    if (raw) {
      return sanitizeOpticsSettings(JSON.parse(raw) as unknown);
    }
  } catch {
    // Ignore storage parse failure
  }
  return {
    ...DEFAULT_OPTICS,
    sensorExportCaption: { ...DEFAULT_SENSOR_EXPORT_CAPTION },
  };
}

function createInitialObserver(): ObserverConfig {
  try {
    const raw = localStorage.getItem(ACTIVE_SITE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        name?: string;
        lat?: number;
        lon?: number;
        minAltitudeDeg?: number;
        highlightAboveMinAlt?: boolean;
        bortleEnabled?: boolean;
        bortleClass?: number;
      };
      if (
        typeof parsed.lat === 'number' &&
        Number.isFinite(parsed.lat) &&
        typeof parsed.lon === 'number' &&
        Number.isFinite(parsed.lon)
      ) {
        const siteName =
          typeof parsed.name === 'string' && parsed.name.trim()
            ? parsed.name
            : DEFAULT_OBSERVER.name;
        const siteLat = Math.max(-90, Math.min(90, parsed.lat));
        const siteLon = Math.max(-180, Math.min(180, parsed.lon));
        const estimatedBortle = estimateSiteBortleClass(siteLat, siteLon, siteName).bortle;
        return {
          ...DEFAULT_OBSERVER,
          name: siteName,
          lat: siteLat,
          lon: siteLon,
          minAltitudeDeg:
            typeof parsed.minAltitudeDeg === 'number' && Number.isFinite(parsed.minAltitudeDeg)
              ? Math.max(-90, Math.min(85, parsed.minAltitudeDeg))
              : DEFAULT_OBSERVER.minAltitudeDeg,
          highlightAboveMinAlt:
            typeof parsed.highlightAboveMinAlt === 'boolean'
              ? parsed.highlightAboveMinAlt
              : DEFAULT_OBSERVER.highlightAboveMinAlt,
          bortleEnabled:
            typeof parsed.bortleEnabled === 'boolean'
              ? parsed.bortleEnabled
              : DEFAULT_OBSERVER.bortleEnabled,
          bortleClass:
            typeof parsed.bortleClass === 'number' && Number.isFinite(parsed.bortleClass)
              ? clampBortleClass(parsed.bortleClass)
              : estimatedBortle,
          timestampMs: Date.now(),
        };
      }
    }
  } catch {
    // Ignore storage parse failure
  }
  return { ...DEFAULT_OBSERVER, timestampMs: Date.now() };
}

function getDefaultHorizontalCenter(obs: ObserverConfig): { ra: number; dec: number } {
  const lstDeg = getLSTDeg(obs.timestampMs, obs.lon);
  const eq = horizontalToEquatorial(30, 180, lstDeg, obs.lat);
  return {
    ra: ((eq.raDeg / 15) % 24 + 24) % 24,
    dec: Math.max(-89.5, Math.min(89.5, eq.decDeg)),
  };
}

export default function App() {
  const initialUrl = useMemo(() => parseUrlState(), []);
  const initialAppPrefs = useMemo(() => loadSavedAppPrefs(), []);
  const initialObserver = useMemo(() => createInitialObserver(), []);
  const canvasHandleRef = useRef<StarChartCanvasHandle>(null);

  const initialCoordSystem = useMemo<CoordSystem>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('coord')
      ? initialUrl.view.coordSystem
      : initialAppPrefs.coordSystem ?? initialUrl.view.coordSystem;
  }, [initialUrl.view.coordSystem, initialAppPrefs.coordSystem]);

  const [view, setView] = useState<ChartViewState>(() => {
    const params = new URLSearchParams(window.location.search);
    const coordSystem = initialCoordSystem;
    const fsz = params.has('fsz')
      ? initialUrl.view.fsz
      : initialAppPrefs.fsz ?? initialUrl.view.fsz;
    const flipH = params.has('flipH')
      ? initialUrl.view.flipH
      : initialAppPrefs.flipH ?? initialUrl.view.flipH;
    const flipV = params.has('flipV')
      ? initialUrl.view.flipV
      : initialAppPrefs.flipV ?? initialUrl.view.flipV;
    const projection: ProjectionMode =
      initialAppPrefs.projection ?? initialUrl.view.projection ?? 'hybrid';

    if (coordSystem === 'horizontal' && !initialUrl.hasExplicitCoords) {
      const center = getDefaultHorizontalCenter(initialObserver);
      return {
        ...initialUrl.view,
        coordSystem,
        projection,
        fsz,
        flipH,
        flipV,
        ra: center.ra,
        dec: center.dec,
      };
    }
    return {
      ...initialUrl.view,
      coordSystem,
      projection,
      fsz,
      flipH,
      flipV,
    };
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('mode')) return initialUrl.theme;
    return initialAppPrefs.theme ?? initialUrl.theme;
  });
  const [uiThemePreset, setUiThemePreset] = useState<UiThemePresetId>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('mode')) return getDefaultPresetForThemeMode(initialUrl.theme);
    if (initialAppPrefs.uiThemePreset) return initialAppPrefs.uiThemePreset;
    return getDefaultPresetForThemeMode(initialAppPrefs.theme ?? initialUrl.theme);
  });
  const [userCustomTheme, setUserCustomTheme] = useState<UserCustomThemeSnapshot | null>(() =>
    loadUserCustomTheme()
  );
  const [activeThemeIsCustom, setActiveThemeIsCustom] = useState<boolean>(() =>
    Boolean(initialAppPrefs.useUserCustomTheme && loadUserCustomTheme())
  );
  const uiThemePresetRef = useRef<UiThemePresetId>(uiThemePreset);
  uiThemePresetRef.current = uiThemePreset;
  const userCustomThemeRef = useRef<UserCustomThemeSnapshot | null>(userCustomTheme);
  userCustomThemeRef.current = userCustomTheme;
  const activeThemeIsCustomRef = useRef<boolean>(activeThemeIsCustom);
  activeThemeIsCustomRef.current = activeThemeIsCustom;
  const themeBaselineSigRef = useRef<string | null>(null);
  const pendingThemeBaselineSyncRef = useRef<boolean>(false);

  const handleChangeTheme = useCallback((nextMode: ThemeMode) => {
    setTheme(nextMode);
    const curPreset = getUiThemePreset(uiThemePresetRef.current);
    const nextPresetId =
      curPreset.chartMode === nextMode ? curPreset.id : getDefaultPresetForThemeMode(nextMode);
    if (nextPresetId !== uiThemePresetRef.current || activeThemeIsCustomRef.current) {
      pendingThemeBaselineSyncRef.current = true;
      setActiveThemeIsCustom(false);
      setLayers((prev) => ({ ...prev, ...THEME_LINKED_LAYER_COLOR_RESET }));
      setOptics((prev) => ({
        ...prev,
        crosshairColor: undefined,
        telradColor: undefined,
        eyepieceColor: undefined,
        sensorBoxColor: undefined,
      }));
    }
    setUiThemePreset(nextPresetId);
  }, []);
  const handleSelectUiThemePreset = useCallback((presetId: UiThemePresetId) => {
    const preset = getUiThemePreset(presetId);
    if (uiThemePresetRef.current !== preset.id || activeThemeIsCustomRef.current) {
      pendingThemeBaselineSyncRef.current = true;
      setActiveThemeIsCustom(false);
      setLayers((prev) => ({ ...prev, ...THEME_LINKED_LAYER_COLOR_RESET }));
      setOptics((prev) => ({
        ...prev,
        crosshairColor: undefined,
        telradColor: undefined,
        eyepieceColor: undefined,
        sensorBoxColor: undefined,
      }));
    }
    setUiThemePreset(preset.id);
    setTheme(preset.chartMode);
  }, []);
  const handleSelectUserCustomTheme = useCallback(() => {
    const saved = userCustomThemeRef.current;
    if (!saved) return;
    const basePreset = getUiThemePreset(saved.basePresetId);
    pendingThemeBaselineSyncRef.current = true;
    setActiveThemeIsCustom(true);
    setUiThemePreset(basePreset.id);
    setTheme(basePreset.chartMode);
    setLayers((prev) => ({
      ...prev,
      ...THEME_LINKED_LAYER_COLOR_RESET,
      ...saved.layers,
    }));
    setOptics((prev) => ({
      ...prev,
      crosshairColor: saved.opticsColors?.crosshairColor,
      telradColor: saved.opticsColors?.telradColor,
      eyepieceColor: saved.opticsColors?.eyepieceColor,
      sensorBoxColor: saved.opticsColors?.sensorBoxColor,
    }));
    if (typeof saved.redIntensity === 'number') {
      setRedIntensity(saved.redIntensity);
    }
    if (saved.uiFontFamily) {
      setUiFontFamily(saved.uiFontFamily);
    }
    if (typeof saved.uiFontSizeStep === 'number') {
      setUiFontSizeStep(saved.uiFontSizeStep);
    }
  }, []);
  const [redIntensity, setRedIntensity] = useState<number>(
    () => initialAppPrefs.redIntensity ?? 50
  );
  const [uiFontFamily, setUiFontFamily] = useState<UiFontFamily>(
    () => initialAppPrefs.uiFontFamily ?? 'default'
  );
  const [uiFontSizeStep, setUiFontSizeStep] = useState<number>(
    () => initialAppPrefs.uiFontSizeStep ?? 0
  );
  const [sidebarsPinned, setSidebarsPinned] = useState<boolean>(
    () => initialAppPrefs.sidebarsPinned ?? false
  );
  const sidebarsPinnedRef = useRef<boolean>(sidebarsPinned);
  sidebarsPinnedRef.current = sidebarsPinned;
  const [sidebarsPushChart, setSidebarsPushChart] = useState<boolean>(
    () => initialAppPrefs.sidebarsPushChart ?? false
  );
  const [requestedSidebarTab, setRequestedSidebarTab] = useState<{
    tab: 'explore' | 'layers' | 'optics' | 'observer' | 'settings';
    seq: number;
  } | null>(null);

  // Sync UI font family and clean proportional font-size scaling (without altering letter-spacing or stretch)
  useEffect(() => {
    const htmlEl = document.documentElement;
    const fontOpt = getUiFontOption(uiFontFamily);
    const metrics = getUiFontSizeMetrics(uiFontSizeStep);
    htmlEl.style.setProperty('--font-sans', fontOpt.cssFamily);
    htmlEl.style.setProperty(
      '--font-mono',
      uiFontFamily === 'default'
        ? '"IBM Plex Mono", "IBM Plex Sans", "Noto Sans KR", ui-monospace, SFMono-Regular, Menlo, monospace'
        : fontOpt.cssFamily
    );
    htmlEl.dataset.fontFamily = uiFontFamily;
    htmlEl.style.setProperty('--ui-font-scale', metrics.scale.toFixed(3));
    htmlEl.dataset.fontStep = String(metrics.step);
    delete htmlEl.dataset.fontEnlarged;
  }, [uiFontFamily, uiFontSizeStep]);

  // Keep CSS theme variables, browser chrome, iOS status bar & safe-area background synced with active theme preset
  useEffect(() => {
    const preset = getUiThemePreset(uiThemePreset);
    applyUiThemePresetToDom(preset.id);
    const headerBg = preset.bgMain;
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.backgroundColor = headerBg;
    document.documentElement.style.colorScheme = preset.isLight ? 'light' : 'dark';
    document.body.style.backgroundColor = headerBg;

    let themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!themeMeta) {
      themeMeta = document.createElement('meta');
      themeMeta.name = 'theme-color';
      document.head.appendChild(themeMeta);
    }
    themeMeta.content = headerBg;

    let appleStatusMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="apple-mobile-web-app-status-bar-style"]'
    );
    if (!appleStatusMeta) {
      appleStatusMeta = document.createElement('meta');
      appleStatusMeta.name = 'apple-mobile-web-app-status-bar-style';
      document.head.appendChild(appleStatusMeta);
    }
    appleStatusMeta.content = preset.isLight ? 'default' : 'black-translucent';
  }, [theme, uiThemePreset]);

  // Apply adjustable red night-vision intensity (brightness / saturation / contrast) when red theme is active
  const redOverlayAlpha = useMemo(() => {
    if (theme !== 'red') return 0;
    const t = Math.max(0, Math.min(1, redIntensity / 100));
    if (t <= 0.5) return 0;
    return Number((((t - 0.5) / 0.5) * 0.42).toFixed(3));
  }, [theme, redIntensity]);

  useEffect(() => {
    const rootEl = document.getElementById('root');
    if (!rootEl) return;
    if (theme !== 'red') {
      rootEl.style.filter = '';
      return;
    }
    const t = Math.max(0, Math.min(1, redIntensity / 100));
    let brightness = 1;
    let saturate = 1;
    let contrast = 1;
    if (t <= 0.5) {
      const u = t / 0.5;
      brightness = 1.85 - 0.85 * u;
      saturate = 0.62 + 0.38 * u;
      contrast = 0.92 + 0.08 * u;
    } else {
      const u = (t - 0.5) / 0.5;
      brightness = 1.0 - 0.46 * u;
      saturate = 1.0 + 0.35 * u;
      contrast = 1.0 + 0.08 * u;
    }
    rootEl.style.filter = `brightness(${brightness.toFixed(3)}) saturate(${saturate.toFixed(
      3
    )}) contrast(${contrast.toFixed(3)})`;
    return () => {
      rootEl.style.filter = '';
    };
  }, [theme, redIntensity]);
  const initialLayerBundle = useMemo<LayerSettingsBundle>(() => {
    const coordMatchedDefaultLayers: LayerSettings = {
      ...DEFAULT_LAYERS,
      dsoCategories: { ...DEFAULT_LAYERS.dsoCategories },
      showGridEq: initialCoordSystem === 'equatorial',
      showGridAltAz: initialCoordSystem === 'horizontal',
      showHorizon: initialCoordSystem === 'horizontal',
      showTerrain: initialCoordSystem === 'horizontal',
    };
    const saved = loadSavedLayerSettings(coordMatchedDefaultLayers, DEFAULT_HIPS);
    if (saved) return saved;
    return {
      layers: coordMatchedDefaultLayers,
      hips: { ...DEFAULT_HIPS },
    };
  }, [initialCoordSystem]);
  const [layers, setLayers] = useState<LayerSettings>(() => initialLayerBundle.layers);
  const [optics, setOptics] = useState<OpticsSettings>(() => loadSavedOpticsSettings());
  const opticsRef = useRef<OpticsSettings>(optics);
  opticsRef.current = optics;

  // Auto-enable Wide-Field Finder Inset whenever Eyepiece or Camera Sensor FOV is activated
  const prevOpticalInsetTriggerRef = useRef<{ eyepiece: boolean; sensor: boolean }>({
    eyepiece: optics.showEyepiece,
    sensor: optics.showSensorBox,
  });
  useEffect(() => {
    const prev = prevOpticalInsetTriggerRef.current;
    const eyepieceActivated = !prev.eyepiece && optics.showEyepiece;
    const sensorActivated = !prev.sensor && optics.showSensorBox;
    prevOpticalInsetTriggerRef.current = {
      eyepiece: optics.showEyepiece,
      sensor: optics.showSensorBox,
    };
    if ((eyepieceActivated || sensorActivated) && !optics.showFinderInset) {
      setOptics((p) => (p.showFinderInset ? p : { ...p, showFinderInset: true }));
    }
  }, [optics.showEyepiece, optics.showSensorBox, optics.showFinderInset]);
  const [observer, setObserver] = useState<ObserverConfig>(initialObserver);
  // Keep the astronomy modules' observing context in step with the observer *before* any child
  // renders this frame: the precession epoch for J2000 <-> Alt/Az and the site used for the
  // Moon's topocentric parallax. Both setters are idempotent and cheap.
  setApparentEpochMs(observer.timestampMs);
  setSolarSystemObserver(observer.lat, observer.lon);
  const [hips, setHips] = useState<HipsSettings>(() => initialLayerBundle.hips);
  const [tempHiddenLayers, setTempHiddenLayers] = useState<{
    constellations: boolean;
    solar: boolean;
    stars: boolean;
    doubles: boolean;
    dso: boolean;
    grids: boolean;
    hips: boolean;
  }>({
    constellations: false,
    solar: false,
    stars: false,
    doubles: false,
    dso: false,
    grids: false,
    hips: false,
  });

  const toggleTempHiddenLayer = useCallback(
    (key: 'constellations' | 'solar' | 'stars' | 'doubles' | 'dso' | 'grids' | 'hips') => {
      setTempHiddenLayers((prev) => ({ ...prev, [key]: !prev[key] }));
    },
    []
  );

  const [starHopMode, setStarHopMode] = useState(false);
  const [starHopFromGuide, setStarHopFromGuide] = useState(false);
  const [starHopStart, setStarHopStart] = useState<StarHopAnchor | null>(null);
  const [starHopTarget, setStarHopTarget] = useState<StarHopAnchor | null>(null);
  const [starHopActiveLegIndex, setStarHopActiveLegIndex] = useState<number | null>(null);
  const [starHopShowFinderCircles, setStarHopShowFinderCircles] = useState(false);
  const [starHopCleanView, setStarHopCleanView] = useState(false);
  const [starHopTempMagOffset, setStarHopTempMagOffset] = useState<number | null>(null);
  const starHopCleanPrevRightOpenRef = useRef<boolean | null>(null);
  const starHopMagHudVisible = Boolean(starHopMode || (starHopStart && starHopTarget));

  const effectiveLayers = useMemo<LayerSettings>(() => {
    const anyLayerHidden =
      tempHiddenLayers.constellations ||
      tempHiddenLayers.solar ||
      tempHiddenLayers.stars ||
      tempHiddenLayers.doubles ||
      tempHiddenLayers.dso ||
      tempHiddenLayers.grids;
    const starHopMagOverride =
      starHopMagHudVisible && starHopTempMagOffset !== null
        ? {
            magOffset: starHopTempMagOffset,
            dsoMagOffset: Math.max(
              -4.0,
              Math.min(
                4.0,
                Number((layers.dsoMagOffset + (starHopTempMagOffset - layers.magOffset)).toFixed(1))
              )
            ),
          }
        : null;
    if (!anyLayerHidden) {
      return starHopMagOverride ? { ...layers, ...starHopMagOverride } : layers;
    }
    return {
      ...layers,
      ...(starHopMagOverride ?? {}),
      // 별자리
      ...(tempHiddenLayers.constellations
        ? {
            showConstellationLines: false,
            showConstellationBoundaries: false,
            showConstellationNames: false,
          }
        : {}),
      // 태양계
      ...(tempHiddenLayers.solar
        ? {
            showSolarSystem: false,
            showSolarSun: false,
            showSolarPlanets: false,
            showSolarMoons: false,
            showSolarDwarfs: false,
            showSolarAsteroids: false,
            showSolarComets: false,
            showPlanetSurface: false,
            showSolarSystemOrbits: false,
            showSolarSystemLabels: false,
          }
        : {}),
      // 항성 표시 옵션
      ...(tempHiddenLayers.stars
        ? {
            showStarOutlines: false,
            showStarColors: false,
            showStarLabels: false,
            showProperStarNames: false,
            enableGaiaLive: false,
            showFieldStars: false,
          }
        : {}),
      // 이중성
      ...(tempHiddenLayers.doubles
        ? {
            showDoubleStars: false,
            showDoublePairs: false,
            showMultipleStars: false,
            showDoubleStarLabels: false,
          }
        : {}),
      // 심우주
      ...(tempHiddenLayers.dso
        ? {
            showDso: false,
            showMessierCatalog: false,
            showCaldwellCatalog: false,
            showNgcIcCatalog: false,
            showDsoLabels: false,
            showNebulaContours: false,
            showMilkyWay: false,
          }
        : {}),
      // 좌표 그리드 & 기준선
      ...(tempHiddenLayers.grids
        ? {
            showGridEq: false,
            showGridAltAz: false,
            showHorizon: false,
            showTerrain: false,
            showEcliptic: false,
            showLunarOrbit: false,
            showCelestialPoles: false,
          }
        : {}),
    };
  }, [tempHiddenLayers, layers, starHopMagHudVisible, starHopTempMagOffset]);

  const effectiveHips = useMemo<HipsSettings>(
    () => (tempHiddenLayers.hips ? { ...hips, enabled: false } : hips),
    [tempHiddenLayers.hips, hips]
  );

  const emptySolarTrails = useMemo<Record<string, number>>(() => ({}), []);
  const emptySessionIds = useMemo<Set<string>>(() => new Set<string>(), []);

  const [savedSites, setSavedSites] = useState<SavedObservingSite[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_SITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedObservingSite[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage parse failure
    }
    return [];
  });
  const savedSitesRef = useRef<SavedObservingSite[]>(savedSites);
  savedSitesRef.current = savedSites;
  const [siteMapOpen, setSiteMapOpen] = useState(false);
  const [siteMapFocus, setSiteMapFocus] = useState<SavedObservingSite | null>(null);

  const [selected, setSelected] = useState<SelectedItem | null>(null);
  const [infoWindowEnabled, setInfoWindowEnabled] = useState(true);
  const infoWindowEnabledRef = useRef<boolean>(infoWindowEnabled);
  infoWindowEnabledRef.current = infoWindowEnabled;
  const [detailWindowOpen, setDetailWindowOpen] = useState(false);
  const detailWindowOpenRef = useRef<boolean>(detailWindowOpen);
  detailWindowOpenRef.current = detailWindowOpen;
  const [infoWindowDockSide, setInfoWindowDockSide] = useState<'left' | 'right'>(() => {
    try {
      const saved = localStorage.getItem(INFO_DOCK_SIDE_STORAGE_KEY);
      if (saved === 'left' || saved === 'right') return saved;
    } catch {
      // Ignore storage read failure
    }
    return 'right';
  });
  useEffect(() => {
    try {
      localStorage.setItem(INFO_DOCK_SIDE_STORAGE_KEY, infoWindowDockSide);
    } catch {
      // Ignore storage write failure
    }
  }, [infoWindowDockSide]);
  const [centerLocked, setCenterLocked] = useState(false);
  const [solarTrails, setSolarTrails] = useState<Record<string, number>>({});
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [timeControlOpen, setTimeControlOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('noxchart_time_control_open_v1') !== '0';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('noxchart_time_control_open_v1', timeControlOpen ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [timeControlOpen]);
  const [inspectorTab, setInspectorTab] = useState<
    'session' | 'challenge' | 'asterism' | 'log'
  >('session');
  const [chartHoverPreview, setChartHoverPreview] = useState<ChartHoverPreview | null>(null);

  useEffect(() => {
    setChartHoverPreview(null);
  }, [rightOpen, inspectorTab]);

  // Auto-collapse left & right drawers when mouse leaves them (with drag & native-picker guards)
  const leftHideTimerRef = useRef<number | null>(null);
  const rightHideTimerRef = useRef<number | null>(null);
  const pointerInLeftRef = useRef(false);
  const pointerInRightRef = useRef(false);
  const pointerDownInLeftRef = useRef(false);
  const pointerDownInRightRef = useRef(false);
  const nativePickerInLeftRef = useRef(false);
  const nativePickerInRightRef = useRef(false);
  const draggingInRightRef = useRef(false);
  const siteMapOpenRef = useRef(siteMapOpen);
  siteMapOpenRef.current = siteMapOpen;

  const clearLeftHideTimer = useCallback(() => {
    if (leftHideTimerRef.current !== null) {
      window.clearTimeout(leftHideTimerRef.current);
      leftHideTimerRef.current = null;
    }
  }, []);

  const clearRightHideTimer = useCallback(() => {
    if (rightHideTimerRef.current !== null) {
      window.clearTimeout(rightHideTimerRef.current);
      rightHideTimerRef.current = null;
    }
  }, []);

  const scheduleLeftHide = useCallback(
    (delayMs = 260) => {
      clearLeftHideTimer();
      if (sidebarsPinnedRef.current) return;
      leftHideTimerRef.current = window.setTimeout(() => {
        leftHideTimerRef.current = null;
        if (
          sidebarsPinnedRef.current ||
          pointerInLeftRef.current ||
          pointerDownInLeftRef.current ||
          nativePickerInLeftRef.current ||
          siteMapOpenRef.current ||
          confirmRequestRef.current
        ) {
          return;
        }
        setLeftOpen(false);
      }, delayMs);
    },
    [clearLeftHideTimer]
  );

  const scheduleRightHide = useCallback(
    (delayMs = 260) => {
      clearRightHideTimer();
      if (sidebarsPinnedRef.current) return;
      rightHideTimerRef.current = window.setTimeout(() => {
        rightHideTimerRef.current = null;
        if (
          sidebarsPinnedRef.current ||
          pointerInRightRef.current ||
          pointerDownInRightRef.current ||
          nativePickerInRightRef.current ||
          draggingInRightRef.current ||
          confirmRequestRef.current
        ) {
          return;
        }
        setRightOpen(false);
      }, delayMs);
    },
    [clearRightHideTimer]
  );

  const mainWorkspaceRef = useRef<HTMLElement | null>(null);
  const leftOpenRef = useRef(leftOpen);
  leftOpenRef.current = leftOpen;
  const rightOpenRef = useRef(rightOpen);
  rightOpenRef.current = rightOpen;
  const [pinnedLeftTabVisible, setPinnedLeftTabVisible] = useState(false);
  const [pinnedRightTabVisible, setPinnedRightTabVisible] = useState(false);
  const pointerOnPinnedLeftTabRef = useRef(false);
  const pointerOnPinnedRightTabRef = useRef(false);
  const pinnedLeftTabHideTimerRef = useRef<number | null>(null);
  const pinnedRightTabHideTimerRef = useRef<number | null>(null);

  const clearPinnedLeftTabHideTimer = useCallback(() => {
    if (pinnedLeftTabHideTimerRef.current !== null) {
      window.clearTimeout(pinnedLeftTabHideTimerRef.current);
      pinnedLeftTabHideTimerRef.current = null;
    }
  }, []);

  const clearPinnedRightTabHideTimer = useCallback(() => {
    if (pinnedRightTabHideTimerRef.current !== null) {
      window.clearTimeout(pinnedRightTabHideTimerRef.current);
      pinnedRightTabHideTimerRef.current = null;
    }
  }, []);

  const schedulePinnedLeftTabHide = useCallback(
    (delayMs = 180) => {
      clearPinnedLeftTabHideTimer();
      pinnedLeftTabHideTimerRef.current = window.setTimeout(() => {
        pinnedLeftTabHideTimerRef.current = null;
        if (pointerOnPinnedLeftTabRef.current) return;
        setPinnedLeftTabVisible(false);
      }, delayMs);
    },
    [clearPinnedLeftTabHideTimer]
  );

  const schedulePinnedRightTabHide = useCallback(
    (delayMs = 180) => {
      clearPinnedRightTabHideTimer();
      pinnedRightTabHideTimerRef.current = window.setTimeout(() => {
        pinnedRightTabHideTimerRef.current = null;
        if (pointerOnPinnedRightTabRef.current) return;
        setPinnedRightTabVisible(false);
      }, delayMs);
    },
    [clearPinnedRightTabHideTimer]
  );

  const handleMainMouseMove = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const el = mainWorkspaceRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;

      if (sidebarsPinnedRef.current) {
        const nearLeft = !leftOpenRef.current && x >= 0 && x <= 72;
        if (nearLeft || pointerOnPinnedLeftTabRef.current) {
          clearPinnedLeftTabHideTimer();
          setPinnedLeftTabVisible(true);
        } else {
          schedulePinnedLeftTabHide(160);
        }

        const distFromRight = rect.right - e.clientX;
        const nearRight =
          !rightOpenRef.current && distFromRight >= 0 && distFromRight <= 72;
        if (nearRight || pointerOnPinnedRightTabRef.current) {
          clearPinnedRightTabHideTimer();
          setPinnedRightTabVisible(true);
        } else {
          schedulePinnedRightTabHide(160);
        }
      }
    },
    [
      clearPinnedLeftTabHideTimer,
      clearPinnedRightTabHideTimer,
      schedulePinnedLeftTabHide,
      schedulePinnedRightTabHide,
    ]
  );

  const handleMainMouseLeave = useCallback(() => {
    if (!sidebarsPinnedRef.current) return;
    pointerOnPinnedLeftTabRef.current = false;
    pointerOnPinnedRightTabRef.current = false;
    schedulePinnedLeftTabHide(140);
    schedulePinnedRightTabHide(140);
  }, [schedulePinnedLeftTabHide, schedulePinnedRightTabHide]);

  useEffect(() => {
    if (sidebarsPinned) {
      clearLeftHideTimer();
      clearRightHideTimer();
    }
    clearPinnedLeftTabHideTimer();
    clearPinnedRightTabHideTimer();
    pointerOnPinnedLeftTabRef.current = false;
    pointerOnPinnedRightTabRef.current = false;
    setPinnedLeftTabVisible(false);
    setPinnedRightTabVisible(false);
  }, [
    sidebarsPinned,
    clearLeftHideTimer,
    clearRightHideTimer,
    clearPinnedLeftTabHideTimer,
    clearPinnedRightTabHideTimer,
  ]);

  useEffect(() => {
    if (!leftOpen) {
      clearLeftHideTimer();
      pointerInLeftRef.current = false;
      pointerDownInLeftRef.current = false;
      nativePickerInLeftRef.current = false;
    }
  }, [leftOpen, clearLeftHideTimer]);

  useEffect(() => {
    if (!rightOpen) {
      clearRightHideTimer();
      pointerInRightRef.current = false;
      pointerDownInRightRef.current = false;
      nativePickerInRightRef.current = false;
      draggingInRightRef.current = false;
    }
  }, [rightOpen, clearRightHideTimer]);

  useEffect(() => {
    const onWinPointerUp = () => {
      if (pointerDownInLeftRef.current) {
        pointerDownInLeftRef.current = false;
        if (!pointerInLeftRef.current && !nativePickerInLeftRef.current) {
          scheduleLeftHide(220);
        }
      }
      if (pointerDownInRightRef.current) {
        pointerDownInRightRef.current = false;
        if (!pointerInRightRef.current && !nativePickerInRightRef.current && !draggingInRightRef.current) {
          scheduleRightHide(220);
        }
      }
    };
    const onWinDragEnd = () => {
      if (draggingInRightRef.current) {
        draggingInRightRef.current = false;
        if (!pointerInRightRef.current && !nativePickerInRightRef.current) {
          scheduleRightHide(220);
        }
      }
    };
    const onWinFocus = () => {
      if (nativePickerInLeftRef.current) {
        nativePickerInLeftRef.current = false;
        if (!pointerInLeftRef.current) {
          scheduleLeftHide(220);
        }
      }
      if (nativePickerInRightRef.current) {
        nativePickerInRightRef.current = false;
        if (!pointerInRightRef.current) {
          scheduleRightHide(220);
        }
      }
    };
    window.addEventListener('pointerup', onWinPointerUp);
    window.addEventListener('pointercancel', onWinPointerUp);
    window.addEventListener('dragend', onWinDragEnd);
    window.addEventListener('focus', onWinFocus);
    return () => {
      window.removeEventListener('pointerup', onWinPointerUp);
      window.removeEventListener('pointercancel', onWinPointerUp);
      window.removeEventListener('dragend', onWinDragEnd);
      window.removeEventListener('focus', onWinFocus);
      clearLeftHideTimer();
      clearRightHideTimer();
    };
  }, [scheduleLeftHide, scheduleRightHide, clearLeftHideTimer, clearRightHideTimer]);
  const [observationLogStore, setObservationLogStore] = useState<ObservationLogStoreState>(() =>
    loadObservationLogStore()
  );
  const observationLogStoreRef = useRef<ObservationLogStoreState>(observationLogStore);
  observationLogStoreRef.current = observationLogStore;
  const [wallClockNowMs, setWallClockNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      setWallClockNowMs(Date.now());
    }, 60000);
    return () => window.clearInterval(id);
  }, []);

  const [confirmRequest, setConfirmRequest] = useState<PendingConfirmRequest | null>(null);
  const confirmRequestRef = useRef<PendingConfirmRequest | null>(null);
  confirmRequestRef.current = confirmRequest;
  const requestConfirm = useCallback((options: ConfirmDialogOptions): Promise<boolean> => {
    if (confirmRequestRef.current) {
      confirmRequestRef.current.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      const nextReq: PendingConfirmRequest = { options, resolve };
      confirmRequestRef.current = nextReq;
      setConfirmRequest(nextReq);
    });
  }, []);
  const handleResolveConfirm = useCallback((confirmed: boolean) => {
    const cur = confirmRequestRef.current;
    confirmRequestRef.current = null;
    setConfirmRequest(null);
    cur?.resolve(confirmed);
  }, []);

  const [challengeDraft, setChallengeDraft] = useState<ChallengeTrack | null>(null);
  const challengeDraftRef = useRef<ChallengeTrack | null>(challengeDraft);
  challengeDraftRef.current = challengeDraft;
  const [challengeDraftIsNew, setChallengeDraftIsNew] = useState(false);
  const [challengePickAllowEmpty, setChallengePickAllowEmpty] = useState(true);
  const [challengeDraftNotice, setChallengeDraftNotice] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [sensorPngExporting, setSensorPngExporting] = useState(false);
  const [searchActive, setSearchActive] = useState(false);
  const [resetCount, setResetCount] = useState(0);

  // Custom Asterism & Star Chain Drawing Mode State
  const [asterismStore, setAsterismStore] = useState<AsterismStoreState>(() => {
    const base = loadAsterismStateFromLocal();
    try {
      const astParam = new URLSearchParams(window.location.search).get('ast');
      if (astParam) {
        const decoded = decodeAsterismsFromUrlParam(astParam, base.activeLayerId);
        if (decoded && (decoded.asterisms.length > 0 || decoded.objects.length > 0)) {
          const existingLayerIds = new Set(base.layers.map((l) => l.id));
          const mergedLayers = [...base.layers];
          for (const l of decoded.layers) {
            if (!existingLayerIds.has(l.id)) {
              mergedLayers.push({ ...l, visible: true });
              existingLayerIds.add(l.id);
            }
          }
          const existingGrpIds = new Set(base.asterisms.map((g) => g.id));
          const mergedAsterisms = [...base.asterisms];
          for (const g of decoded.asterisms) {
            if (!existingGrpIds.has(g.id)) {
              mergedAsterisms.push(g);
              existingGrpIds.add(g.id);
            }
          }
          const existingObjIds = new Set(base.objects.map((o) => o.id));
          const mergedObjects = [...base.objects];
          for (const o of decoded.objects) {
            if (!existingObjIds.has(o.id)) {
              mergedObjects.push(o);
              existingObjIds.add(o.id);
            }
          }
          return {
            ...base,
            layers: mergedLayers,
            asterisms: mergedAsterisms,
            objects: mergedObjects,
          };
        }
      }
    } catch {
      // Ignore malformed ?ast parameter
    }
    return base;
  });
  const [asterismMode, setAsterismMode] = useState(false);
  const prevAsterismModeForInfoRef = useRef<boolean>(false);
  const infoWindowBeforeAsterismRef = useRef<boolean>(true);
  const infoWindowUserOverrodeInAsterismRef = useRef<boolean>(false);
  useEffect(() => {
    const prev = prevAsterismModeForInfoRef.current;
    prevAsterismModeForInfoRef.current = asterismMode;
    if (!prev && asterismMode) {
      infoWindowBeforeAsterismRef.current = infoWindowEnabledRef.current;
      infoWindowUserOverrodeInAsterismRef.current = false;
      infoWindowEnabledRef.current = false;
      setInfoWindowEnabled(false);
      detailWindowOpenRef.current = false;
      setDetailWindowOpen(false);
    } else if (prev && !asterismMode) {
      if (!infoWindowUserOverrodeInAsterismRef.current) {
        const restoreEnabled = infoWindowBeforeAsterismRef.current;
        infoWindowEnabledRef.current = restoreEnabled;
        setInfoWindowEnabled(restoreEnabled);
      }
    }
  }, [asterismMode]);
  const [asterismTool, setAsterismTool] = useState<AsterismTool>('select');
  const [asterismPopover, setAsterismPopover] = useState<AsterismToolboxPopover>('none');
  const [asterismSelectedId, setAsterismSelectedId] = useState<string | null>(null);
  const [asterismDraft, setAsterismDraft] = useState<AsterismDraftState | null>(null);
  type AsterismHistorySnap = {
    layers: AsterismLayer[];
    activeLayerId: string;
    asterisms: AsterismGroup[];
    activeAsterismId: string | null;
    objects: AsterismObject[];
  };
  const [asterismPast, setAsterismPast] = useState<AsterismHistorySnap[]>([]);
  const [asterismFuture, setAsterismFuture] = useState<AsterismHistorySnap[]>([]);
  const asterismStoreRef = useRef<AsterismStoreState>(asterismStore);
  asterismStoreRef.current = asterismStore;
  const asterismDragSnapRef = useRef<AsterismHistorySnap | null>(null);

  useEffect(() => {
    saveAsterismStateToLocal(asterismStore);
  }, [asterismStore]);

  const [cardinalMenuOpen, setCardinalMenuOpen] = useState(false);
  const [cardinalMenuPos, setCardinalMenuPos] = useState<{ left: number; top: number } | null>(
    null
  );
  const headerRef = useRef<HTMLElement>(null);
  const headerContentRef = useRef<HTMLDivElement>(null);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [lunarToolMode, setLunarToolMode] = useState<LunarToolMode | null>(null);
  const [solarWeatherModal, setSolarWeatherModal] = useState<{
    open: boolean;
    tab: SolarWeatherTab;
  }>({ open: false, tab: 'sun' });
  const [solarSimModal, setSolarSimModal] = useState<PlanetSimulatorToolId | null>(null);
  const [dwarfModalOpen, setDwarfModalOpen] = useState(false);
  const [dwarfHudOpen, setDwarfHudOpen] = useState(false);
  const [equipmentOpen, setEquipmentOpen] = useState(false);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const equipment = useEquipmentController(equipmentOpen);
  const equipmentPointing = useMemo<EquipmentPointingOverlay | null>(() => {
    const m = equipment.snapshot.roles.mount;
    const st = m.connected ? (m.status as EquipmentMountStatus | undefined) : undefined;
    if (!st || st.raHours === null || st.decDeg === null) return null;
    return {
      raDeg: st.raHours * 15,
      decDeg: st.decDeg,
      label: m.device?.name || '마운트',
      slewing: st.slewing,
      tracking: st.tracking,
    };
  }, [equipment.snapshot]);
  const dwarf = useDwarfController(dwarfModalOpen || dwarfHudOpen || leftOpen, {
    lat: observer.lat,
    lon: observer.lon,
    fallbackRaHours: view.ra,
    fallbackDecDeg: view.dec,
  });

  const [dwarfScopeLocked, setDwarfScopeLocked] = useState(false);
  const dwarfScopeLockedRef = useRef(false);
  dwarfScopeLockedRef.current = dwarfScopeLocked;
  const slewingToDwarfLockRef = useRef(false);

  const prevDwarfConnStateRef = useRef(dwarf.status.connectionState);
  const prevOpticsBeforeDwarfRef = useRef<OpticsSettings | null>(null);
  const prevViewBeforeDwarfRef = useRef<{ ra: number; dec: number; fsz: number } | null>(null);
  const prevDwarfGotoKeyRef = useRef<string>('');

  useEffect(() => {
    const prev = prevDwarfConnStateRef.current;
    const curr = dwarf.status.connectionState;
    prevDwarfConnStateRef.current = curr;

    if (prev !== 'connected' && curr === 'connected') {
      setDwarfHudOpen(true);
      if (!prevOpticsBeforeDwarfRef.current) {
        prevOpticsBeforeDwarfRef.current = { ...opticsRef.current };
      }
      if (!prevViewBeforeDwarfRef.current) {
        prevViewBeforeDwarfRef.current = {
          ra: viewRef.current.ra,
          dec: viewRef.current.dec,
          fsz: viewRef.current.fsz,
        };
      }
      const fovW = dwarf.status.fovWidthDeg ?? 2.15;
      const fovH = dwarf.status.fovHeightDeg ?? 1.21;
      const modelKey = dwarf.status.modelKey;
      setOptics((p) => ({
        ...p,
        showSensorBox: false,
        sensorWidthDeg: fovW,
        sensorHeightDeg: fovH,
        sensorEquipmentLabel: dwarf.status.modelName || 'DWARF',
        sensorRotationLocked: modelKey === 'dwarfmini',
        sensorMosaicSupported: modelKey !== 'dwarf2',
        sensorMosaicMaxScale: modelKey === 'dwarfmini' || modelKey === 'dwarf3' ? 2.0 : 1.0,
        sensorMosaicScaleW: 1.0,
        sensorMosaicScaleH: 1.0,
      }));
      if (
        dwarf.status.pointingRaHours !== null &&
        dwarf.status.pointingDecDeg !== null &&
        canvasHandleRef.current
      ) {
        if (centerLockedRef.current) {
          centerLockedRef.current = false;
          setCenterLocked(false);
        }
        const targetRaDeg = ((dwarf.status.pointingRaHours * 15) % 360 + 360) % 360;
        const curFsz = viewRef.current.fsz;
        const nextFsz = curFsz > 42 ? 16 : curFsz < 4 ? 10 : curFsz;
        canvasHandleRef.current.smoothCenterOn(targetRaDeg, dwarf.status.pointingDecDeg, {
          targetFsz: nextFsz,
          durationMs: 650,
        });
      }
    } else if (prev === 'connected' && curr !== 'connected') {
      prevDwarfGotoKeyRef.current = '';
      slewingToDwarfLockRef.current = false;
      if (dwarfScopeLockedRef.current) {
        dwarfScopeLockedRef.current = false;
        setDwarfScopeLocked(false);
      }
      if (prevOpticsBeforeDwarfRef.current) {
        setOptics(prevOpticsBeforeDwarfRef.current);
        prevOpticsBeforeDwarfRef.current = null;
      }
      if (prevViewBeforeDwarfRef.current && canvasHandleRef.current) {
        const savedV = prevViewBeforeDwarfRef.current;
        prevViewBeforeDwarfRef.current = null;
        canvasHandleRef.current.smoothCenterOn(savedV.ra * 15, savedV.dec, {
          targetFsz: savedV.fsz,
          durationMs: 650,
        });
      }
    }
  }, [
    dwarf.status.connectionState,
    dwarf.status.fovWidthDeg,
    dwarf.status.fovHeightDeg,
    dwarf.status.modelKey,
    dwarf.status.modelName,
    dwarf.status.pointingRaHours,
    dwarf.status.pointingDecDeg,
  ]);

  // SkySafari-style Lock: keep star chart centered on telescope live pointing while locked
  useEffect(() => {
    if (
      !dwarfScopeLocked ||
      dwarf.status.connectionState !== 'connected' ||
      dwarf.status.pointingRaHours === null ||
      dwarf.status.pointingDecDeg === null ||
      slewingToDwarfLockRef.current
    ) {
      return;
    }
    const targetRaHours = ((dwarf.status.pointingRaHours % 24) + 24) % 24;
    const targetDecDeg = Math.max(-89.999, Math.min(89.999, dwarf.status.pointingDecDeg));
    setView((prev) => {
      if (
        Math.abs(prev.ra - targetRaHours) < 1e-5 &&
        Math.abs(prev.dec - targetDecDeg) < 1e-4
      ) {
        return prev;
      }
      return {
        ...prev,
        ra: targetRaHours,
        dec: targetDecDeg,
      };
    });
  }, [
    dwarfScopeLocked,
    dwarf.status.connectionState,
    dwarf.status.pointingRaHours,
    dwarf.status.pointingDecDeg,
  ]);

  const handleToggleDwarfScopeLock = useCallback(() => {
    if (dwarf.status.connectionState !== 'connected') {
      slewingToDwarfLockRef.current = false;
      dwarfScopeLockedRef.current = false;
      setDwarfScopeLocked(false);
      return;
    }
    if (dwarfScopeLockedRef.current) {
      slewingToDwarfLockRef.current = false;
      dwarfScopeLockedRef.current = false;
      setDwarfScopeLocked(false);
      return;
    }
    if (centerLockedRef.current) {
      centerLockedRef.current = false;
      setCenterLocked(false);
    }
    lockedHzRef.current = null;
    dwarfScopeLockedRef.current = true;
    setDwarfScopeLocked(true);

    const pRaHours = dwarf.status.pointingRaHours;
    const pDecDeg = dwarf.status.pointingDecDeg;
    if (pRaHours !== null && pDecDeg !== null) {
      const targetRaDeg = ((pRaHours * 15) % 360 + 360) % 360;
      if (canvasHandleRef.current) {
        slewingToDwarfLockRef.current = true;
        canvasHandleRef.current.smoothCenterOn(targetRaDeg, pDecDeg, {
          durationMs: 420,
          onComplete: () => {
            slewingToDwarfLockRef.current = false;
          },
        });
      } else {
        setView((prev) => ({
          ...prev,
          ra: ((pRaHours % 24) + 24) % 24,
          dec: Math.max(-89.999, Math.min(89.999, pDecDeg)),
        }));
      }
    }
  }, [
    dwarf.status.connectionState,
    dwarf.status.pointingRaHours,
    dwarf.status.pointingDecDeg,
  ]);

  // Smoothly frame DWARF's slew path whenever GoTo starts (only when Unlocked; Locked mode tracks reticle continuously)
  useEffect(() => {
    const s = dwarf.status;
    if (
      s.connectionState !== 'connected' ||
      s.gotoState !== 1 ||
      s.gotoTargetRaHours === null ||
      s.gotoTargetDecDeg === null
    ) {
      if (s.gotoState === 0) {
        prevDwarfGotoKeyRef.current = '';
      }
      return;
    }
    const gotoKey = `${s.gotoTargetRaHours.toFixed(4)}_${s.gotoTargetDecDeg.toFixed(4)}`;
    if (prevDwarfGotoKeyRef.current === gotoKey) return;
    prevDwarfGotoKeyRef.current = gotoKey;

    if (dwarfScopeLockedRef.current) return;
    if (!canvasHandleRef.current) return;
    if (centerLockedRef.current) {
      centerLockedRef.current = false;
      setCenterLocked(false);
    }

    const tRaDeg = ((s.gotoTargetRaHours * 15) % 360 + 360) % 360;
    const tDecDeg = s.gotoTargetDecDeg;
    const startRaHours = s.gotoStartRaHours ?? s.pointingRaHours;
    const startDecDeg = s.gotoStartDecDeg ?? s.pointingDecDeg;

    if (startRaHours !== null && startDecDeg !== null) {
      const sRaDeg = ((startRaHours * 15) % 360 + 360) % 360;
      const distDeg = angularDistanceDeg(sRaDeg, startDecDeg, tRaDeg, tDecDeg);
      if (distDeg > 1.5) {
        const sRaRad = sRaDeg * DEG2RAD;
        const sDecRad = startDecDeg * DEG2RAD;
        const tRaRad = tRaDeg * DEG2RAD;
        const tDecRad = tDecDeg * DEG2RAD;
        const sx = Math.cos(sDecRad) * Math.cos(sRaRad);
        const sy = Math.cos(sDecRad) * Math.sin(sRaRad);
        const sz = Math.sin(sDecRad);
        const tx = Math.cos(tDecRad) * Math.cos(tRaRad);
        const ty = Math.cos(tDecRad) * Math.sin(tRaRad);
        const tz = Math.sin(tDecRad);
        const mx = sx + tx;
        const my = sy + ty;
        const mz = sz + tz;
        const mag = Math.hypot(mx, my, mz);
        const midRaDeg = mag > 1e-5 ? (((Math.atan2(my, mx) * RAD2DEG) % 360) + 360) % 360 : tRaDeg;
        const midDecDeg =
          mag > 1e-5 ? Math.asin(Math.max(-1, Math.min(1, mz / mag))) * RAD2DEG : tDecDeg;
        const desiredFsz = Math.min(130, Math.max(12, Math.min(viewRef.current.fsz, 18), distDeg * 1.48));
        canvasHandleRef.current.smoothCenterOn(midRaDeg, midDecDeg, {
          targetFsz: desiredFsz,
          durationMs: 650,
        });
        return;
      }
    }

    const desiredFsz = Math.min(viewRef.current.fsz, 14);
    canvasHandleRef.current.smoothCenterOn(tRaDeg, tDecDeg, {
      targetFsz: desiredFsz < 4 ? 10 : desiredFsz,
      durationMs: 650,
    });
  }, [
    dwarf.status.connectionState,
    dwarf.status.gotoState,
    dwarf.status.gotoStartRaHours,
    dwarf.status.gotoStartDecDeg,
    dwarf.status.gotoTargetRaHours,
    dwarf.status.gotoTargetDecDeg,
    dwarf.status.pointingRaHours,
    dwarf.status.pointingDecDeg,
  ]);

  const dwarfOverlay = useMemo<DwarfChartOverlayState | null>(() => {
    const s = dwarf.status;
    if (
      s.connectionState !== 'connected' ||
      s.pointingRaHours === null ||
      s.pointingDecDeg === null
    ) {
      return null;
    }
    return {
      connected: true,
      isSimulated: s.isSimulated,
      modelName: s.modelName || 'DWARF',
      // DWARF mini optics: Tele 150 mm ≈ 2.1° × 1.2°, Wide 6.7 mm ≈ 45° × 26° (16:9).
      // The scope's own 16405 report (h_fov/v_fov) overrides these when available.
      fovWidthDeg: s.fovWidthDeg ?? 2.1,
      fovHeightDeg: s.fovHeightDeg ?? 1.2,
      wideFovWidthDeg: s.wideFovWidthDeg ?? 45,
      wideFovHeightDeg: s.wideFovHeightDeg ?? 26,
      mainChannel: dwarf.prefs.activeCameraChannel === 'wide' ? 'wide' : 'tele',
      pointingRaDeg: ((s.pointingRaHours * 15) % 360 + 360) % 360,
      pointingDecDeg: s.pointingDecDeg,
      gotoState: s.gotoState,
      trackingState: s.trackingState,
      captureState: s.captureState,
      activeTargetName: s.activeTargetName,
      gotoStartRaDeg:
        s.gotoStartRaHours !== null ? ((s.gotoStartRaHours * 15) % 360 + 360) % 360 : null,
      gotoStartDecDeg: s.gotoStartDecDeg,
      gotoTargetRaDeg:
        s.gotoTargetRaHours !== null ? ((s.gotoTargetRaHours * 15) % 360 + 360) % 360 : null,
      gotoTargetDecDeg: s.gotoTargetDecDeg,
      gotoProgress: s.gotoProgress,
    };
  }, [dwarf.status, dwarf.prefs.activeCameraChannel]);

  // While a GoTo slews (and during the plate-solve that follows), keep the chart centred on
  // the scope so the chart's field moves together with the telescope. Following ends when
  // the GoTo finishes; the chart then stays where the scope arrived.
  const dwarfGotoActive =
    dwarf.status.connectionState === 'connected' &&
    (dwarf.status.gotoState === 1 || dwarf.status.gotoState === 4);
  const dwarfFollowRa = dwarfGotoActive ? dwarf.status.pointingRaHours : null;
  const dwarfFollowDec = dwarfGotoActive ? dwarf.status.pointingDecDeg : null;
  useEffect(() => {
    if (dwarfFollowRa === null || dwarfFollowDec === null) return;
    const ra = ((dwarfFollowRa % 24) + 24) % 24;
    const dec = Math.max(-89.999, Math.min(89.999, dwarfFollowDec));
    setView((v) =>
      Math.abs(v.ra - ra) < 1e-5 && Math.abs(v.dec - dec) < 1e-4 ? v : { ...v, ra, dec }
    );
  }, [dwarfFollowRa, dwarfFollowDec]);

  // When the wide camera becomes Main in the live monitor, show the chart at a wide-camera
  // scale (whole 45° × 26° frame visible, centred on the scope); switching back to the tele
  // camera restores the field size the chart had before.
  const prevDwarfMainChannelRef = useRef<'tele' | 'wide'>(
    dwarf.prefs.activeCameraChannel === 'wide' ? 'wide' : 'tele'
  );
  const fszBeforeWideMainRef = useRef<number | null>(null);
  useEffect(() => {
    const next: 'tele' | 'wide' = dwarf.prefs.activeCameraChannel === 'wide' ? 'wide' : 'tele';
    const prev = prevDwarfMainChannelRef.current;
    prevDwarfMainChannelRef.current = next;
    if (next === prev || dwarf.status.connectionState !== 'connected') return;
    const s = dwarf.status;
    const hasPointing = s.pointingRaHours !== null && s.pointingDecDeg !== null;
    if (next === 'wide') {
      const wideW = s.wideFovWidthDeg ?? 45;
      const wideH = s.wideFovHeightDeg ?? 26;
      const targetFsz = Math.min(120, Math.max(60, Math.hypot(wideW, wideH) * 1.35));
      setView((v) => {
        if (fszBeforeWideMainRef.current === null) fszBeforeWideMainRef.current = v.fsz;
        return {
          ...v,
          fsz: v.fsz < targetFsz ? targetFsz : v.fsz,
          ...(hasPointing
            ? {
                ra: ((s.pointingRaHours! % 24) + 24) % 24,
                dec: Math.max(-89.999, Math.min(89.999, s.pointingDecDeg!)),
              }
            : {}),
        };
      });
    } else {
      const restoreFsz = fszBeforeWideMainRef.current;
      fszBeforeWideMainRef.current = null;
      if (restoreFsz !== null) {
        setView((v) => ({
          ...v,
          fsz: restoreFsz,
          ...(hasPointing
            ? {
                ra: ((s.pointingRaHours! % 24) + 24) % 24,
                dec: Math.max(-89.999, Math.min(89.999, s.pointingDecDeg!)),
              }
            : {}),
        }));
      }
    }
    // Only react to Main-camera changes; status is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dwarf.prefs.activeCameraChannel]);

  const handleOpenDwarfModal = useCallback(() => {
    setDwarfModalOpen(true);
    if (dwarf.status.connectionState === 'connected') {
      void dwarf.handoverConsole('modal');
    }
  }, [dwarf.status.connectionState, dwarf.handoverConsole]);

  const handleCloseDwarfModal = useCallback(() => {
    setDwarfModalOpen(false);
    if (dwarf.status.connectionState === 'connected' && dwarfHudOpen) {
      void dwarf.handoverConsole('floating');
    }
  }, [dwarf.status.connectionState, dwarfHudOpen, dwarf.handoverConsole]);

  const handleOpenDwarfControl = useCallback(() => {
    if (dwarf.status.connectionState === 'connected') {
      setDwarfHudOpen(true);
    } else {
      handleOpenDwarfModal();
    }
  }, [dwarf.status.connectionState, handleOpenDwarfModal]);

  const handleDwarfGotoPoint = useCallback(
    (payload: {
      name: string;
      raHours: number;
      decDeg: number;
      target?: SelectedItem | null;
    }) => {
      const solarIds = new Set([
        'Mercury',
        'Venus',
        'Mars',
        'Jupiter',
        'Saturn',
        'Uranus',
        'Neptune',
        'Moon',
        'Sun',
      ]);
      const solarSystemId =
        payload.target?.kind === 'planet' && solarIds.has(payload.target.data.id)
          ? payload.target.data.id
          : undefined;
      setDwarfHudOpen(true);
      void dwarf.gotoTarget({
        name: payload.name,
        raHours: payload.raHours,
        decDeg: payload.decDeg,
        solarSystemId,
        lat: observer.lat,
        lon: observer.lon,
      });
    },
    [dwarf, observer.lat, observer.lon]
  );

  const handleDwarfSyncPoint = useCallback(
    (payload: {
      name: string;
      raHours: number;
      decDeg: number;
      target?: SelectedItem | null;
    }) => {
      if (!dwarfModalOpen) {
        setDwarfHudOpen(true);
      }
      void dwarf.syncToTarget({
        name: payload.name,
        raHours: payload.raHours,
        decDeg: payload.decDeg,
        lat: observer.lat,
        lon: observer.lon,
      });
    },
    [dwarf, dwarfModalOpen, observer.lat, observer.lon]
  );

  const handleSendSelectedToDwarf = useCallback(
    (item: SelectedItem) => {
      const obsTimeMs = observer.useLiveTime ? Date.now() : observer.timestampMs;
      const center = resolveSelectedCenterCoords(item, obsTimeMs);
      const raHours = ((center.ra / 15) % 24 + 24) % 24;
      const name =
        item.kind === 'dso'
          ? item.data.koName
            ? `${item.data.id} (${item.data.koName})`
            : item.data.id
          : item.kind === 'planet'
          ? item.data.koName || item.data.name || item.data.id
          : item.kind === 'double'
          ? item.data.koName || item.data.name || item.data.bayer || item.data.disc
          : item.data.koName || item.data.name || item.data.bayer || item.data.id;
      const solarIds = new Set([
        'Mercury',
        'Venus',
        'Mars',
        'Jupiter',
        'Saturn',
        'Uranus',
        'Neptune',
        'Moon',
        'Sun',
      ]);
      const solarSystemId =
        item.kind === 'planet' && solarIds.has(item.data.id) ? item.data.id : undefined;
      setDwarfHudOpen(true);
      void dwarf.gotoTarget({
        name,
        raHours,
        decDeg: center.dec,
        solarSystemId,
        lat: observer.lat,
        lon: observer.lon,
      });
    },
    [dwarf, observer.lat, observer.lon, observer.timestampMs, observer.useLiveTime]
  );

  const handleOpenSolarExploreTool = useCallback((tool: SolarExploreToolId) => {
    if (tool === 'sun') {
      setLunarToolMode(null);
      setSolarSimModal(null);
      setSolarWeatherModal({ open: true, tab: 'sun' });
      return;
    }
    if (tool === 'luna100' || tool === 'lunarexplorer') {
      setSolarWeatherModal((prev) => ({ ...prev, open: false }));
      setSolarSimModal(null);
      setLunarToolMode(tool);
      return;
    }
    setLunarToolMode(null);
    setSolarWeatherModal((prev) => ({ ...prev, open: false }));
    setSolarSimModal(tool);
  }, []);
  const [headerToolbarVisibility, setHeaderToolbarVisibility] = useState<HeaderToolbarVisibility>(
    () => loadHeaderToolbarVisibility()
  );
  const [headerToolbarOrder, setHeaderToolbarOrder] = useState<HeaderToolbarItemId[]>(() =>
    loadHeaderToolbarOrder()
  );
  const [headerEditMode, setHeaderEditMode] = useState(false);
  const [draggingToolbarId, setDraggingToolbarId] = useState<HeaderToolbarItemId | null>(null);
  const [dragOverToolbar, setDragOverToolbar] = useState<{
    id: HeaderToolbarItemId;
    side: 'before' | 'after';
  } | null>(null);
  const [headerScrollState, setHeaderScrollState] = useState<{
    canLeft: boolean;
    canRight: boolean;
  }>({ canLeft: false, canRight: false });

  useEffect(() => {
    saveHeaderToolbarVisibility(headerToolbarVisibility);
  }, [headerToolbarVisibility]);

  useEffect(() => {
    saveHeaderToolbarOrder(headerToolbarOrder);
  }, [headerToolbarOrder]);

  const headerToolbarOrderIndex = useMemo(() => {
    const map = {} as Record<HeaderToolbarItemId, number>;
    headerToolbarOrder.forEach((id, idx) => {
      map[id] = idx;
    });
    return map;
  }, [headerToolbarOrder]);

  const handleReorderHeaderToolbar = useCallback(
    (sourceId: HeaderToolbarItemId, targetId: HeaderToolbarItemId, side: 'before' | 'after') => {
      setHeaderToolbarOrder((prev) => reorderHeaderToolbar(prev, sourceId, targetId, side));
    },
    []
  );

  const handleSetHeaderEditMode = useCallback((editing: boolean) => {
    setHeaderEditMode(editing);
    if (editing) {
      setCardinalMenuOpen(false);
      setThemeMenuOpen(false);
      setFovMenuOpen(false);
      setLangMenuOpen(false);
    } else {
      setDraggingToolbarId(null);
      setDragOverToolbar(null);
    }
  }, []);

  const renderToolbarSlot = (id: HeaderToolbarItemId, content: React.ReactNode) => {
    if (!headerToolbarVisibility[id]) return null;
    const isDragging = draggingToolbarId === id;
    const isDropBefore =
      headerEditMode && dragOverToolbar?.id === id && dragOverToolbar.side === 'before';
    const isDropAfter =
      headerEditMode && dragOverToolbar?.id === id && dragOverToolbar.side === 'after';
    return (
      <div
        key={id}
        data-toolbar-slot={id}
        draggable={headerEditMode}
        onDragStart={(e) => {
          if (!headerEditMode) return;
          setDraggingToolbarId(id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', id);
        }}
        onDragOver={(e) => {
          if (!headerEditMode) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          const rect = e.currentTarget.getBoundingClientRect();
          const side: 'before' | 'after' =
            e.clientX < rect.left + rect.width * 0.5 ? 'before' : 'after';
          if (dragOverToolbar?.id !== id || dragOverToolbar?.side !== side) {
            setDragOverToolbar({ id, side });
          }
        }}
        onDrop={(e) => {
          if (!headerEditMode) return;
          e.preventDefault();
          const srcId = (draggingToolbarId ||
            e.dataTransfer.getData('text/plain')) as HeaderToolbarItemId;
          if (srcId && srcId !== id) {
            const rect = e.currentTarget.getBoundingClientRect();
            const side: 'before' | 'after' =
              e.clientX < rect.left + rect.width * 0.5 ? 'before' : 'after';
            handleReorderHeaderToolbar(srcId, id, side);
          }
          setDraggingToolbarId(null);
          setDragOverToolbar(null);
        }}
        onDragEnd={() => {
          setDraggingToolbarId(null);
          setDragOverToolbar(null);
        }}
        style={{ order: headerToolbarOrderIndex[id] ?? 99 }}
        title={
          headerEditMode
            ? `${HEADER_TOOLBAR_ITEM_MAP[id]?.label ?? id} · 드래그하여 위치 이동`
            : undefined
        }
        className={`relative flex items-center shrink-0 transition-opacity ${
          headerEditMode
            ? `cursor-grab active:cursor-grabbing rounded-lg px-0.5 py-0.5 border border-dashed ${
                isDragging
                  ? 'opacity-40 border-[var(--ui-accent)]'
                  : 'border-[var(--ui-accent)]/65 bg-[var(--ui-accent)]/5 hover:border-[var(--ui-accent)]'
              }`
            : ''
        }`}
      >
        {isDropBefore && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-1.5 top-0.5 bottom-0.5 w-1 rounded-full bg-[var(--ui-accent)] z-30"
          />
        )}
        <div className={headerEditMode ? 'pointer-events-none flex items-center' : 'contents'}>
          {content}
        </div>
        {isDropAfter && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-1.5 top-0.5 bottom-0.5 w-1 rounded-full bg-[var(--ui-accent)] z-30"
          />
        )}
      </div>
    );
  };

  const updateHeaderScrollState = useCallback(() => {
    const el = headerRef.current;
    if (!el) return;
    const canLeft = el.scrollLeft > 2;
    const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setHeaderScrollState((prev) =>
      prev.canLeft === canLeft && prev.canRight === canRight ? prev : { canLeft, canRight }
    );
  }, []);

  const scrollHeaderBy = useCallback((deltaPx: number) => {
    const el = headerRef.current;
    if (!el) return;
    el.scrollBy({ left: deltaPx, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    updateHeaderScrollState();
    const raf = window.requestAnimationFrame(updateHeaderScrollState);
    const el = headerRef.current;
    const contentEl = headerContentRef.current;
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => updateHeaderScrollState());
      if (el) ro.observe(el);
      if (contentEl) ro.observe(contentEl);
    }
    window.addEventListener('resize', updateHeaderScrollState);
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', updateHeaderScrollState);
    };
  }, [updateHeaderScrollState, headerToolbarVisibility, headerToolbarOrder, headerEditMode]);

  const cardinalMenuRef = useRef<HTMLDivElement>(null);
  const cardinalDropdownRef = useRef<HTMLDivElement>(null);
  const lunarToolModalRef = useRef<LunarToolModalHandle>(null);
  const [printPreview, setPrintPreview] = useState<{
    dataUrl: string;
    title: string;
    customTitle?: string;
    mode: 'as-is' | 'inverted';
    source?: 'chart' | 'lunar';
    filenameBase?: string;
    sensorFovAvailable?: boolean;
    sensorFovOnly?: boolean;
  } | null>(null);
  // Inverted (white-paper) print: keep the HiPS photo as a negative background
  const [printNegativeHips, setPrintNegativeHips] = useState<boolean>(() => {
    try {
      return localStorage.getItem('noxchart_print_negative_hips_v1') !== '0';
    } catch {
      return true;
    }
  });
  const [printBusy, setPrintBusy] = useState(false);
  // Paper size + layout (landscape full sheet, or portrait with a notes box)
  const [printPaper, setPrintPaper] = useState<PrintPaper>(() => {
    try {
      const v = localStorage.getItem('noxchart_print_paper_v1');
      return v === 'B4' || v === 'A3' ? v : 'A4';
    } catch {
      return 'A4';
    }
  });
  const [printLayout, setPrintLayout] = useState<PrintLayout>(() => {
    try {
      return localStorage.getItem('noxchart_print_layout_v1') === 'portrait-notes' ? 'portrait-notes' : 'landscape';
    } catch {
      return 'landscape';
    }
  });
  const [printNotes, setPrintNotes] = useState('');
  const [printPageUrl, setPrintPageUrl] = useState<string | null>(null);
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const [printBlockedInPreview, setPrintBlockedInPreview] = useState(false);
  const [printPdfUrl, setPrintPdfUrl] = useState<string | null>(null);
  const printNegativeHipsRef = useRef(printNegativeHips);
  printNegativeHipsRef.current = printNegativeHips;

  const updateCardinalMenuPos = useCallback(() => {
    const btn = cardinalMenuRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 96;
    const centeredLeft = rect.left + rect.width / 2 - menuWidth / 2;
    const clampedLeft = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, centeredLeft));
    setCardinalMenuPos({ left: clampedLeft, top: rect.bottom + 6 });
  }, []);

  useEffect(() => {
    if (!cardinalMenuOpen) return;
    updateCardinalMenuPos();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        cardinalMenuRef.current &&
        !cardinalMenuRef.current.contains(target) &&
        (!cardinalDropdownRef.current || !cardinalDropdownRef.current.contains(target))
      ) {
        setCardinalMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCardinalMenuOpen(false);
      }
    };
    const handleResize = () => updateCardinalMenuPos();
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleResize);
    };
  }, [cardinalMenuOpen, updateCardinalMenuPos]);

  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [themeMenuPos, setThemeMenuPos] = useState<{ left: number; top: number } | null>(null);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const themeDropdownRef = useRef<HTMLDivElement>(null);

  const [liveTranslation, setLiveTranslation] = useState<LiveTranslationState>(() =>
    getLiveTranslationState()
  );
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [langMenuPos, setLangMenuPos] = useState<{ left: number; top: number } | null>(null);
  const langMenuRef = useRef<HTMLDivElement>(null);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    initLiveTranslator();
    return subscribeLiveTranslation((st) => setLiveTranslation(st));
  }, []);

  const handleSelectUiLanguage = useCallback((code: UiLanguageCode) => {
    setUiLanguage(code);
    setLayers((prev) => {
      const targetStarLang = code === 'ko' ? 'ko' : 'en';
      if (prev.starLabelLanguage === targetStarLang) return prev;
      return { ...prev, starLabelLanguage: targetStarLang };
    });
    setLangMenuOpen(false);
  }, []);

  const updateLangMenuPos = useCallback(() => {
    const btn = langMenuRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 176;
    const clampedLeft = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
    setLangMenuPos({ left: clampedLeft, top: rect.bottom + 6 });
  }, []);

  useEffect(() => {
    if (!langMenuOpen) return;
    updateLangMenuPos();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        langMenuRef.current &&
        !langMenuRef.current.contains(target) &&
        (!langDropdownRef.current || !langDropdownRef.current.contains(target))
      ) {
        setLangMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    const handleResize = () => updateLangMenuPos();
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleResize);
    };
  }, [langMenuOpen, updateLangMenuPos]);

  const updateThemeMenuPos = useCallback(() => {
    const btn = themeMenuRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 232;
    const centeredLeft = rect.left + rect.width / 2 - menuWidth / 2;
    const clampedLeft = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, centeredLeft));
    setThemeMenuPos({ left: clampedLeft, top: rect.bottom + 6 });
  }, []);

  useEffect(() => {
    if (!themeMenuOpen) return;
    updateThemeMenuPos();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        themeMenuRef.current &&
        !themeMenuRef.current.contains(target) &&
        (!themeDropdownRef.current || !themeDropdownRef.current.contains(target))
      ) {
        setThemeMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setThemeMenuOpen(false);
      }
    };
    const handleResize = () => updateThemeMenuPos();
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleResize);
    };
  }, [themeMenuOpen, updateThemeMenuPos]);

  const [fovMenuOpen, setFovMenuOpen] = useState(false);
  const [fovMenuPos, setFovMenuPos] = useState<{ left: number; top: number } | null>(null);
  const fovMenuRef = useRef<HTMLDivElement>(null);
  const fovDropdownRef = useRef<HTMLDivElement>(null);

  const updateFovMenuPos = useCallback(() => {
    const btn = fovMenuRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 256;
    const centeredLeft = rect.left + rect.width / 2 - menuWidth / 2;
    const clampedLeft = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, centeredLeft));
    setFovMenuPos({ left: clampedLeft, top: rect.bottom + 6 });
  }, []);

  useEffect(() => {
    if (!fovMenuOpen) return;
    updateFovMenuPos();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        fovMenuRef.current &&
        !fovMenuRef.current.contains(target) &&
        (!fovDropdownRef.current || !fovDropdownRef.current.contains(target))
      ) {
        setFovMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFovMenuOpen(false);
      }
    };
    const handleResize = () => updateFovMenuPos();
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleResize);
    };
  }, [fovMenuOpen, updateFovMenuPos]);

  const [rulerMode, setRulerMode] = useState(false);
  const [rulerMeasurement, setRulerMeasurement] = useState<RulerMeasurement | null>(null);

  const restoreStarHopCleanView = useCallback(() => {
    setStarHopCleanView(false);
    if (starHopCleanPrevRightOpenRef.current !== null) {
      const prevRight = starHopCleanPrevRightOpenRef.current;
      starHopCleanPrevRightOpenRef.current = null;
      if (prevRight) {
        setRightOpen(true);
      }
    }
  }, []);

  const handleToggleStarHopCleanView = useCallback(() => {
    setStarHopCleanView((prev) => {
      if (!prev) {
        starHopCleanPrevRightOpenRef.current = rightOpenRef.current;
        if (rightOpenRef.current) {
          setRightOpen(false);
        }
        return true;
      }
      if (starHopCleanPrevRightOpenRef.current !== null) {
        const prevRight = starHopCleanPrevRightOpenRef.current;
        starHopCleanPrevRightOpenRef.current = null;
        if (prevRight) {
          setRightOpen(true);
        }
      }
      return false;
    });
  }, []);

  const handleToggleRulerMode = useCallback(() => {
    setRulerMode((prev) => {
      if (prev) {
        setRulerMeasurement(null);
        return false;
      }
      setStarHopMode(false);
      setStarHopFromGuide(false);
      setAsterismMode(false);
      setAsterismDraft(null);
      setAsterismSelectedId(null);
      setAsterismPopover('none');
      return true;
    });
  }, []);

  const handleToggleStarHopMode = useCallback(() => {
    if (starHopMode || starHopStart || starHopTarget) {
      setStarHopMode(false);
      setStarHopFromGuide(false);
      setStarHopStart(null);
      setStarHopTarget(null);
      setStarHopActiveLegIndex(null);
      setStarHopTempMagOffset(null);
      restoreStarHopCleanView();
      return;
    }
    setRulerMode(false);
    setRulerMeasurement(null);
    setAsterismMode(false);
    setAsterismDraft(null);
    setAsterismSelectedId(null);
    setAsterismPopover('none');
    setStarHopFromGuide(false);
    void ensureDeepStars();
    setStarHopMode(true);
  }, [starHopMode, starHopStart, starHopTarget, restoreStarHopCleanView]);

  const handleStarHopPickAnchor = useCallback((anchor: StarHopAnchor) => {
    setStarHopActiveLegIndex(null);
    if (anchor.kind === 'dso') {
      setStarHopTarget(anchor);
      return;
    }
    setStarHopStart((prevStart) => {
      if (!prevStart) {
        return anchor;
      }
      if (!starHopTarget) {
        if (prevStart.id === anchor.id && prevStart.kind === anchor.kind) {
          return prevStart;
        }
        setStarHopTarget(anchor);
        return prevStart;
      }
      setStarHopTarget(null);
      return anchor;
    });
  }, [starHopTarget]);

  const handleStarHopToggleFinderCircles = useCallback(() => {
    setStarHopShowFinderCircles((prev) => !prev);
  }, []);

  const handleClearStarHop = useCallback(() => {
    setStarHopFromGuide(false);
    setStarHopStart(null);
    setStarHopTarget(null);
    setStarHopActiveLegIndex(null);
  }, []);

  const handleCloseStarHopMode = useCallback(() => {
    setStarHopMode(false);
    setStarHopFromGuide(false);
    setStarHopStart(null);
    setStarHopTarget(null);
    setStarHopActiveLegIndex(null);
    setStarHopTempMagOffset(null);
    restoreStarHopCleanView();
  }, [restoreStarHopCleanView]);

  const handleRulerPickPoint = useCallback((point: RulerPoint) => {
    setRulerMeasurement((prev) => {
      if (!prev || prev.end !== null) {
        return { start: point, end: null };
      }
      return { start: prev.start, end: point };
    });
  }, []);

  const handleClearRuler = useCallback(() => {
    setRulerMeasurement(null);
  }, []);

  const handleCloseRulerMode = useCallback(() => {
    setRulerMode(false);
    setRulerMeasurement(null);
  }, []);

  useEffect(() => {
    if (!rulerMode) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      setRulerMeasurement((prev) => {
        if (prev) return null;
        setRulerMode(false);
        return null;
      });
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [rulerMode]);

  useEffect(() => {
    if (!starHopMode && !starHopStart && !starHopTarget) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (starHopStart || starHopTarget) {
        setStarHopFromGuide(false);
        setStarHopStart(null);
        setStarHopTarget(null);
        setStarHopActiveLegIndex(null);
      } else {
        setStarHopMode(false);
        setStarHopFromGuide(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [starHopMode, starHopStart, starHopTarget]);

  useEffect(() => {
    if (!printPreview) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPrintPreview(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [printPreview]);

  const viewRef = useRef<ChartViewState>(view);
  viewRef.current = view;
  const observerRef = useRef<ObserverConfig>(observer);
  observerRef.current = observer;
  const selectedRef = useRef<SelectedItem | null>(selected);
  selectedRef.current = selected;
  const centerLockedRef = useRef<boolean>(centerLocked);
  centerLockedRef.current = centerLocked;
  const solarTrailsRef = useRef<Record<string, number>>(solarTrails);
  solarTrailsRef.current = solarTrails;
  const autoReflectorFlipRestoreRef = useRef<{ flipH: boolean; flipV: boolean } | null>(null);
  const prevReflectorEyepieceRef = useRef<boolean | null>(null);
  const lockedHzRef = useRef<{
    altDeg: number;
    azDeg: number;
    ra: number;
    dec: number;
    lat: number;
  } | null>(null);

  const handleChangeView = useCallback(
    (updater: React.SetStateAction<ChartViewState>) => {
      const prev = viewRef.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      viewRef.current = next;
      if (next.coordSystem !== 'horizontal') {
        lockedHzRef.current = null;
      }
      setView(next);
    },
    []
  );

  // Unified internal activity logging for star chart movements, observer/time, selections, layers, and equipment UI
  const prevLoggedViewRef = useRef<ChartViewState | null>(null);
  useEffect(() => {
    if (prevLoggedViewRef.current) {
      activityLog.logChartViewChange(prevLoggedViewRef.current, view);
    } else {
      activityLog.info(
        'chart',
        'chart.init',
        `초기 성도 뷰: RA ${view.ra.toFixed(3)}h Dec ${view.dec >= 0 ? '+' : ''}${view.dec.toFixed(2)}° FOV ${view.fsz.toFixed(1)}° (${view.projection}/${view.coordSystem})`,
        {
          raH: Number(view.ra.toFixed(4)),
          decDeg: Number(view.dec.toFixed(3)),
          fovDeg: Number(view.fsz.toFixed(2)),
          projection: view.projection,
          coordSystem: view.coordSystem,
        }
      );
    }
    prevLoggedViewRef.current = view;
  }, [view]);

  const prevLoggedObsRef = useRef<ObserverConfig | null>(null);
  useEffect(() => {
    const prev = prevLoggedObsRef.current;
    prevLoggedObsRef.current = observer;
    if (!prev) {
      activityLog.info(
        'time',
        'observer.init',
        `초기 관측지: ${observer.name || '미지정'} (${observer.lat.toFixed(3)}°, ${observer.lon.toFixed(3)}°)`,
        {
          name: observer.name,
          lat: observer.lat,
          lon: observer.lon,
          timestampIso: new Date(observer.timestampMs).toISOString(),
        }
      );
      return;
    }
    const siteChanged =
      Math.abs(observer.lat - prev.lat) > 1e-4 ||
      Math.abs(observer.lon - prev.lon) > 1e-4 ||
      observer.name !== prev.name;
    if (siteChanged) {
      activityLog.info(
        'time',
        'observer.site',
        `관측지 변경: ${observer.name || '사용자 지정'} (${observer.lat.toFixed(4)}°, ${observer.lon.toFixed(4)}°)`,
        {
          from: { name: prev.name, lat: prev.lat, lon: prev.lon },
          to: { name: observer.name, lat: observer.lat, lon: observer.lon, bortle: observer.bortleClass },
        }
      );
    }
    if (
      observer.useLiveTime !== prev.useLiveTime ||
      observer.isPlaying !== prev.isPlaying ||
      observer.timeRateSecPerSec !== prev.timeRateSecPerSec
    ) {
      activityLog.info(
        'time',
        'observer.time_mode',
        `시간 제어 변경: 실시간=${observer.useLiveTime ? 'ON' : 'OFF'}, 재생=${observer.isPlaying ? 'ON' : 'OFF'}, 배속=${observer.timeRateSecPerSec}x`,
        {
          useLiveTime: observer.useLiveTime,
          isPlaying: observer.isPlaying,
          timeRateSecPerSec: observer.timeRateSecPerSec,
          timestampIso: new Date(observer.timestampMs).toISOString(),
        }
      );
    } else {
      const jumpSec = Math.abs(observer.timestampMs - prev.timestampMs) / 1000;
      const expectedMaxStep = Math.max(5, Math.abs(observer.timeRateSecPerSec) * 3);
      if (jumpSec > expectedMaxStep) {
        activityLog.info(
          'time',
          'observer.time_jump',
          `관측 시각 이동: ${new Date(observer.timestampMs).toISOString()}`,
          {
            fromIso: new Date(prev.timestampMs).toISOString(),
            toIso: new Date(observer.timestampMs).toISOString(),
            deltaSec: Math.round((observer.timestampMs - prev.timestampMs) / 1000),
          }
        );
      }
    }
  }, [observer]);

  const prevLoggedSelectedRef = useRef<SelectedItem | null | undefined>(undefined);
  useEffect(() => {
    if (prevLoggedSelectedRef.current === undefined) {
      prevLoggedSelectedRef.current = selected;
      return;
    }
    if (prevLoggedSelectedRef.current === selected) return;
    prevLoggedSelectedRef.current = selected;
    if (!selected) {
      activityLog.info('selection', 'object.deselect', '천체 선택 해제');
      return;
    }
    const d = selected.data as unknown as Record<string, unknown>;
    const label = String(d?.koName || d?.name || d?.id || d?.designation || selected.kind);
    activityLog.info('selection', 'object.select', `천체 선택: [${selected.kind}] ${label}`, {
      kind: selected.kind,
      id: d?.id ?? d?.hip ?? null,
      name: label,
      ra: typeof d?.ra === 'number' ? Number(d.ra.toFixed(4)) : null,
      dec: typeof d?.dec === 'number' ? Number(d.dec.toFixed(4)) : null,
    });
  }, [selected]);

  const prevLoggedLayersRef = useRef<LayerSettings | null>(null);
  useEffect(() => {
    const prev = prevLoggedLayersRef.current;
    prevLoggedLayersRef.current = layers;
    if (!prev) return;
    const diffs: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of Object.keys(layers) as (keyof LayerSettings)[]) {
      if (prev[key] !== layers[key]) {
        diffs[String(key)] = { from: prev[key], to: layers[key] };
      }
    }
    const keys = Object.keys(diffs);
    if (keys.length === 0) return;
    const summary = keys
      .slice(0, 4)
      .map((k) => `${k}: ${String(diffs[k].from)} → ${String(diffs[k].to)}`)
      .join(', ');
    activityLog.info(
      'layer',
      'layers.change',
      `표시 설정 변경 (${keys.length}개): ${summary}${keys.length > 4 ? ' …' : ''}`,
      diffs
    );
  }, [layers]);

  const prevLoggedHipsRef = useRef<HipsSettings | null>(null);
  useEffect(() => {
    const prev = prevLoggedHipsRef.current;
    prevLoggedHipsRef.current = hips;
    if (!prev) return;
    const diffs: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of Object.keys(hips) as (keyof HipsSettings)[]) {
      if (prev[key] !== hips[key]) {
        diffs[String(key)] = { from: prev[key], to: hips[key] };
      }
    }
    const keys = Object.keys(diffs);
    if (keys.length === 0) return;
    activityLog.info(
      'layer',
      'hips.change',
      `실사배경(HiPS) 변경: ${keys.map((k) => `${k}=${String(diffs[k].to)}`).join(', ')}`,
      diffs
    );
  }, [hips]);

  const prevEquipOpenRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (prevEquipOpenRef.current === null) {
      prevEquipOpenRef.current = equipmentOpen;
      return;
    }
    if (prevEquipOpenRef.current !== equipmentOpen) {
      prevEquipOpenRef.current = equipmentOpen;
      activityLog.info('equipment', equipmentOpen ? 'ui.equipment.open' : 'ui.equipment.close', equipmentOpen ? '장비 제어 창 열림' : '장비 제어 창 닫힘');
    }
  }, [equipmentOpen]);

  const prevDwarfLogRef = useRef<{ conn: string; gotoState: number; target: string | null; err: string | null } | null>(null);
  useEffect(() => {
    const cur = {
      conn: dwarf.status.connectionState,
      gotoState: dwarf.status.gotoState,
      target: dwarf.status.syncedTargetName ?? null,
      err: dwarf.status.lastError ?? null,
    };
    const prev = prevDwarfLogRef.current;
    prevDwarfLogRef.current = cur;
    if (!prev) return;
    if (prev.conn !== cur.conn) {
      activityLog.info('dwarf', 'dwarf.connection', `DWARF 연결 상태 변경: ${prev.conn} → ${cur.conn}`, {
        from: prev.conn,
        to: cur.conn,
        model: dwarf.status.modelName ?? null,
        host: dwarf.status.host ?? null,
      });
    }
    if (prev.gotoState !== cur.gotoState || (prev.target !== cur.target && cur.target)) {
      activityLog.info('dwarf', 'dwarf.goto', `DWARF GoTo/동기화 상태 변경 (state=${cur.gotoState}${cur.target ? `, ${cur.target}` : ''})`, {
        gotoState: cur.gotoState,
        target: cur.target,
        gotoTargetRaHours: dwarf.status.gotoTargetRaHours,
        gotoTargetDecDeg: dwarf.status.gotoTargetDecDeg,
        pointingRaHours: dwarf.status.pointingRaHours,
        pointingDecDeg: dwarf.status.pointingDecDeg,
      });
    }
    if (prev.err !== cur.err && cur.err) {
      activityLog.error('dwarf', 'dwarf.error', `DWARF 오류: ${cur.err}`, { error: cur.err });
    }
  }, [
    dwarf.status.connectionState,
    dwarf.status.gotoState,
    dwarf.status.syncedTargetName,
    dwarf.status.gotoTargetRaHours,
    dwarf.status.gotoTargetDecDeg,
    dwarf.status.lastError,
    dwarf.status.modelName,
    dwarf.status.host,
    dwarf.status.pointingRaHours,
    dwarf.status.pointingDecDeg,
  ]);

  const handleChangeObserver = useCallback(
    (updater: (prev: ObserverConfig) => ObserverConfig) => {
      const prevObs = observerRef.current;
      let nextObs = updater(prevObs);
      const siteChanged =
        Math.abs(nextObs.lat - prevObs.lat) > 1e-5 ||
        Math.abs(nextObs.lon - prevObs.lon) > 1e-5 ||
        nextObs.name !== prevObs.name;
      if (siteChanged && nextObs.bortleClass === prevObs.bortleClass) {
        nextObs = {
          ...nextObs,
          bortleClass: estimateSiteBortleClass(nextObs.lat, nextObs.lon, nextObs.name).bortle,
        };
      }
      observerRef.current = nextObs;
      setObserver(nextObs);

      // Keep selected Solar System body's live ephemeris synchronized as time advances
      let activeSelected = selectedRef.current;
      let freshBodies: ReturnType<typeof getSolarSystemBodies> | undefined;
      if (
        activeSelected?.kind === 'planet' &&
        nextObs.timestampMs !== prevObs.timestampMs
      ) {
        freshBodies = getSolarSystemBodies(nextObs.timestampMs);
        const freshBody = freshBodies.find(
          (b) => b.id === activeSelected!.data.id
        );
        if (freshBody) {
          activeSelected = { kind: 'planet', data: freshBody };
          selectedRef.current = activeSelected;
          setSelected(activeSelected);
        }
      }

      // If Center-Lock Tracking is active, keep the tracked object locked to viewport center
      // across time acceleration in BOTH Horizontal (Alt/Az) and Equatorial (RA/Dec) modes.
      // For planetary moons, keep the host planet locked at viewport center.
      if (centerLockedRef.current && activeSelected && !slewingToCenterRef.current) {
        lockedHzRef.current = null;
        const centerCoords = resolveSelectedCenterCoords(
          activeSelected,
          nextObs.timestampMs,
          freshBodies
        );
        const targetRa = ((centerCoords.ra / 15) % 24 + 24) % 24;
        const targetDec = Math.max(-89.999, Math.min(89.999, centerCoords.dec));
        const curView = viewRef.current;
        if (
          Math.abs(curView.ra - targetRa) > 1e-7 ||
          Math.abs(curView.dec - targetDec) > 1e-7
        ) {
          const nextView: ChartViewState = {
            ...curView,
            ra: targetRa,
            dec: targetDec,
          };
          viewRef.current = nextView;
          setView(nextView);
        }
        return;
      }

      const curView = viewRef.current;
      if (
        curView.coordSystem === 'horizontal' &&
        (nextObs.timestampMs !== prevObs.timestampMs ||
          nextObs.lon !== prevObs.lon ||
          nextObs.lat !== prevObs.lat)
      ) {
        const prevLst = getLSTDeg(prevObs.timestampMs, prevObs.lon);
        const nextLst = getLSTDeg(nextObs.timestampMs, nextObs.lon);

        let altDeg: number;
        let azDeg: number;
        if (
          lockedHzRef.current &&
          Math.abs(lockedHzRef.current.ra - curView.ra) < 1e-7 &&
          Math.abs(lockedHzRef.current.dec - curView.dec) < 1e-7 &&
          Math.abs(lockedHzRef.current.lat - prevObs.lat) < 1e-7
        ) {
          altDeg = lockedHzRef.current.altDeg;
          azDeg = lockedHzRef.current.azDeg;
        } else {
          const hz = equatorialToHorizontal(
            curView.ra * 15,
            curView.dec,
            prevLst,
            prevObs.lat
          );
          altDeg = Math.max(-89.99, Math.min(89.99, hz.altDeg));
          azDeg = hz.azDeg;
        }

        const nextEq = horizontalToEquatorial(altDeg, azDeg, nextLst, nextObs.lat);
        const nextRa = ((nextEq.raDeg / 15) % 24 + 24) % 24;
        const nextDec = Math.max(-89.999, Math.min(89.999, nextEq.decDeg));
        lockedHzRef.current = {
          altDeg,
          azDeg,
          ra: nextRa,
          dec: nextDec,
          lat: nextObs.lat,
        };

        const nextView: ChartViewState = {
          ...curView,
          ra: nextRa,
          dec: nextDec,
        };
        viewRef.current = nextView;
        setView(nextView);
      } else if (curView.coordSystem !== 'horizontal') {
        lockedHzRef.current = null;
      }
    },
    []
  );

  const effectiveCatalogMagOffset =
    effectiveLayers.magOffset -
    (observer.bortleEnabled
      ? computeBortleMagPenalty(clampBortleClass(observer.bortleClass ?? 4), view.fsz)
      : 0);

  const catalogs = useCatalogData(
    view.ra,
    view.dec,
    view.fsz,
    effectiveCatalogMagOffset,
    searchActive,
    layers.enableGaiaLive,
    layers.showDoubleStars,
    effectiveLayers.dsoMagOffset
  );

  // Feed loaded Korean -> English/IAU astronomy proper names into the live translator glossary
  useEffect(() => {
    const pairs: [string | undefined, string | undefined][] = [];
    for (const c of catalogs.constellations) {
      if (c.koName && c.name) pairs.push([c.koName, c.name]);
    }
    for (const s of catalogs.brightStars) {
      if (s.koName && (s.name || s.bayer)) pairs.push([s.koName, s.name || s.bayer]);
    }
    for (const d of catalogs.dsosBright) {
      if (d.koName && d.name) pairs.push([d.koName, d.name]);
    }
    for (const d of catalogs.darkNebulae) {
      if (d.koName && d.name) pairs.push([d.koName, d.name]);
    }
    for (const ds of catalogs.doubleStars) {
      if (ds.koName && (ds.name || ds.bayer)) pairs.push([ds.koName, ds.name || ds.bayer]);
    }
    if (pairs.length > 0) {
      registerAstronomyNameGlossary(pairs);
    }
  }, [
    catalogs.constellations,
    catalogs.brightStars,
    catalogs.dsosBright,
    catalogs.darkNebulae,
    catalogs.doubleStars,
  ]);

  const starHopRoute = useMemo(() => {
    if (!starHopStart || !starHopTarget) return null;
    return computeStarHopRoute(
      starHopStart,
      starHopTarget,
      catalogs.brightStars,
      catalogs.deepStars,
      optics.finderFovDeg ?? 7.0,
      optics.eyepieceFovDeg,
      layers.starLabelLanguage ?? 'ko'
    );
  }, [
    starHopStart,
    starHopTarget,
    catalogs.brightStars,
    catalogs.deepStars,
    optics.finderFovDeg,
    optics.eyepieceFovDeg,
    layers.starLabelLanguage,
  ]);

  const starHopHudVisible = Boolean(starHopMode || starHopRoute);
  const starHopCleanActive = starHopCleanView && starHopHudVisible;

  useEffect(() => {
    if (!starHopHudVisible) {
      if (starHopCleanView) {
        restoreStarHopCleanView();
      }
      if (starHopTempMagOffset !== null) {
        setStarHopTempMagOffset(null);
      }
    }
  }, [starHopHudVisible, starHopCleanView, starHopTempMagOffset, restoreStarHopCleanView]);

  const handleStarHopSelectLeg = useCallback(
    (legIndex: number | null) => {
      setStarHopActiveLegIndex(legIndex);
      if (legIndex === null || !starHopRoute) return;
      const leg = starHopRoute.legs[legIndex];
      if (!leg) return;
      const aRa = leg.from.raDeg * DEG2RAD;
      const aDec = leg.from.decDeg * DEG2RAD;
      const bRa = leg.to.raDeg * DEG2RAD;
      const bDec = leg.to.decDeg * DEG2RAD;
      const mx = Math.cos(aDec) * Math.cos(aRa) + Math.cos(bDec) * Math.cos(bRa);
      const my = Math.cos(aDec) * Math.sin(aRa) + Math.cos(bDec) * Math.sin(bRa);
      const mz = Math.sin(aDec) + Math.sin(bDec);
      const norm = Math.hypot(mx, my, mz) || 1;
      const midRaDeg = (((Math.atan2(my / norm, mx / norm) * RAD2DEG) % 360) + 360) % 360;
      const midDecDeg = Math.asin(Math.max(-1, Math.min(1, mz / norm))) * RAD2DEG;
      const targetFsz =
        leg.recommendedOptic === 'eyepiece'
          ? Math.max(
              1.0,
              Math.min(12, Math.max(leg.sepDeg * 2.8, optics.eyepieceFovDeg * 2.4))
            )
          : Math.max(
              2.2,
              Math.min(28, Math.max(leg.sepDeg * 2.2, (optics.finderFovDeg ?? 7.0) * 1.45))
            );
      setCenterLocked(false);
      setView((prev) => ({
        ...prev,
        ra: midRaDeg / 15,
        dec: Math.max(-89.5, Math.min(89.5, midDecDeg)),
        fsz: targetFsz,
      }));
    },
    [starHopRoute, optics.finderFovDeg, optics.eyepieceFovDeg]
  );

  const handleStarHopFitRoute = useCallback(() => {
    if (!starHopRoute) return;
    setStarHopActiveLegIndex(null);
    const aRa = starHopRoute.start.raDeg * DEG2RAD;
    const aDec = starHopRoute.start.decDeg * DEG2RAD;
    const bRa = starHopRoute.target.raDeg * DEG2RAD;
    const bDec = starHopRoute.target.decDeg * DEG2RAD;
    const mx = Math.cos(aDec) * Math.cos(aRa) + Math.cos(bDec) * Math.cos(bRa);
    const my = Math.cos(aDec) * Math.sin(aRa) + Math.cos(bDec) * Math.sin(bRa);
    const mz = Math.sin(aDec) + Math.sin(bDec);
    const norm = Math.hypot(mx, my, mz) || 1;
    const midRaDeg = (((Math.atan2(my / norm, mx / norm) * RAD2DEG) % 360) + 360) % 360;
    const midDecDeg = Math.asin(Math.max(-1, Math.min(1, mz / norm))) * RAD2DEG;
    const targetFsz = Math.max(4, Math.min(75, starHopRoute.directSepDeg * 1.65 + 2.5));
    setCenterLocked(false);
    setView((prev) => ({
      ...prev,
      ra: midRaDeg / 15,
      dec: Math.max(-89.5, Math.min(89.5, midDecDeg)),
      fsz: targetFsz,
    }));
  }, [starHopRoute]);

  const selectedObjectKey = selected ? `${selected.kind}:${selected.data.id}` : null;
  const prevSelectedObjectKeyRef = useRef<string | null>(selectedObjectKey);
  useEffect(() => {
    const prevKey = prevSelectedObjectKeyRef.current;
    prevSelectedObjectKeyRef.current = selectedObjectKey;
    if (prevKey === selectedObjectKey) return;

    setOptics((prev) =>
      prev.starHopAnchorStarId ? { ...prev, starHopAnchorStarId: null } : prev
    );
    if (starHopFromGuide) {
      setStarHopMode(false);
      setStarHopFromGuide(false);
      setStarHopStart(null);
      setStarHopTarget(null);
      setStarHopActiveLegIndex(null);
    }
  }, [selectedObjectKey, starHopFromGuide]);

  const handleStartStarHopFromGuide = useCallback(
    (guide: StarHopGuide) => {
      if (!selected) return;
      const lang = layers.starLabelLanguage ?? 'ko';
      const star = guide.fromStar;
      const startLabel =
        lang === 'en'
          ? star.name || star.bayer || star.flamsteed || star.id
          : star.koName || star.name || star.bayer || star.flamsteed || star.id;
      const startAnchor: StarHopAnchor = {
        kind: 'star',
        id: star.id,
        label: startLabel,
        raDeg: star.ra,
        decDeg: star.dec,
        mag: star.mag,
        con: star.con,
        bayer: star.bayer,
      };
      const targetAnchor: StarHopAnchor =
        selected.kind === 'dso'
          ? {
              kind: 'dso',
              id: selected.data.id,
              label:
                lang === 'en'
                  ? selected.data.name || selected.data.id
                  : selected.data.koName
                  ? `${selected.data.id} (${selected.data.koName})`
                  : selected.data.id,
              raDeg: selected.data.ra,
              decDeg: selected.data.dec,
              mag: selected.data.mag,
              con: selected.data.con,
              dsoType: selected.data.type,
            }
          : selected.kind === 'planet'
          ? {
              kind: 'planet',
              id: selected.data.id,
              label: lang === 'en' ? selected.data.name : selected.data.koName,
              raDeg: selected.data.ra,
              decDeg: selected.data.dec,
              mag: selected.data.mag,
            }
          : selected.kind === 'double'
          ? {
              kind: 'double',
              id: selected.data.id,
              label:
                lang === 'en'
                  ? selected.data.name || selected.data.bayer || selected.data.disc
                  : selected.data.koName || selected.data.name || selected.data.bayer || selected.data.disc,
              raDeg: selected.data.ra,
              decDeg: selected.data.dec,
              mag: selected.data.mag1,
              con: selected.data.con,
              bayer: selected.data.bayer,
            }
          : {
              kind: 'star',
              id: selected.data.id,
              label:
                lang === 'en'
                  ? selected.data.name || selected.data.bayer || selected.data.id
                  : selected.data.koName || selected.data.name || selected.data.bayer || selected.data.id,
              raDeg: selected.data.ra,
              decDeg: selected.data.dec,
              mag: selected.data.mag,
              con: selected.data.con,
              bayer: selected.data.bayer,
            };

      void ensureDeepStars();
      setRulerMode(false);
      setRulerMeasurement(null);
      setAsterismMode(false);
      setAsterismDraft(null);
      setAsterismSelectedId(null);
      setAsterismPopover('none');
      setStarHopStart(startAnchor);
      setStarHopTarget(targetAnchor);
      setStarHopActiveLegIndex(null);
      // Launch guide step-by-step route without interactive click-capture so clicking another star deactivates Star Hopping
      setStarHopMode(false);
      setStarHopFromGuide(true);
      setOptics((prev) => ({
        ...prev,
        showStarHop: false,
        starHopAnchorStarId: star.id,
      }));

      const aRa = star.ra * DEG2RAD;
      const aDec = star.dec * DEG2RAD;
      const bRa = selected.data.ra * DEG2RAD;
      const bDec = selected.data.dec * DEG2RAD;
      const mx = Math.cos(aDec) * Math.cos(aRa) + Math.cos(bDec) * Math.cos(bRa);
      const my = Math.cos(aDec) * Math.sin(aRa) + Math.cos(bDec) * Math.sin(bRa);
      const mz = Math.sin(aDec) + Math.sin(bDec);
      const norm = Math.hypot(mx, my, mz) || 1;
      const midRaDeg = (((Math.atan2(my / norm, mx / norm) * RAD2DEG) % 360) + 360) % 360;
      const midDecDeg = Math.asin(Math.max(-1, Math.min(1, mz / norm))) * RAD2DEG;
      const targetFsz = Math.max(4, Math.min(75, guide.distanceDeg * 1.65 + 2.5));
      setCenterLocked(false);
      setView((prev) => ({
        ...prev,
        ra: midRaDeg / 15,
        dec: Math.max(-89.5, Math.min(89.5, midDecDeg)),
        fsz: targetFsz,
      }));
    },
    [selected, layers.starLabelLanguage, ensureDeepStars]
  );

  const [observingListsState, setObservingListsState] = useState<ObservingListsState>(() => {
    try {
      const rawLists = localStorage.getItem(OBSERVING_LISTS_STORAGE_KEY);
      if (rawLists) {
        const parsed = JSON.parse(rawLists) as Partial<ObservingListsState>;
        if (parsed && Array.isArray(parsed.lists)) {
          const validLists = parsed.lists.map((l, idx) => ({
            id: typeof l.id === 'string' && l.id ? l.id : `olist_restored_${idx}`,
            name: typeof l.name === 'string' && l.name.trim() ? l.name.trim() : `관측 목록 ${idx + 1}`,
            createdAt: typeof l.createdAt === 'number' ? l.createdAt : Date.now() + idx,
            entries: Array.isArray(l.entries) ? l.entries : [],
          }));
          const hasTonight =
            typeof parsed.tonightListId === 'string' &&
            validLists.some((l) => l.id === parsed.tonightListId);
          return {
            lists: validLists,
            tonightListId: hasTonight ? parsed.tonightListId! : null,
            tonightEntries: Array.isArray(parsed.tonightEntries) ? parsed.tonightEntries : [],
            tonightOrder: Array.isArray(parsed.tonightOrder)
              ? parsed.tonightOrder.filter((id): id is string => typeof id === 'string')
              : undefined,
            tonightLinkedOverrides:
              parsed.tonightLinkedOverrides && typeof parsed.tonightLinkedOverrides === 'object'
                ? parsed.tonightLinkedOverrides
                : {},
          };
        }
      }
      // One-time migration from legacy flat observing list
      const legacyRaw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (legacyRaw) {
        const legacyEntries = JSON.parse(legacyRaw) as ObservingSessionEntry[];
        if (Array.isArray(legacyEntries)) {
          return {
            lists: [
              {
                id: DEFAULT_OBSERVING_LIST_ID,
                name: DEFAULT_OBSERVING_LIST_NAME,
                createdAt: Date.now(),
                entries: [],
              },
            ],
            tonightListId: null,
            tonightEntries: legacyEntries,
            tonightLinkedOverrides: {},
          };
        }
      }
    } catch {
      // Ignore storage parse failure
    }
    return {
      lists: [
        {
          id: DEFAULT_OBSERVING_LIST_ID,
          name: DEFAULT_OBSERVING_LIST_NAME,
          createdAt: Date.now(),
          entries: [],
        },
      ],
      tonightListId: null,
      tonightEntries: [],
      tonightLinkedOverrides: {},
    };
  });
  const observingListsRef = useRef<ObservingListsState>(observingListsState);
  observingListsRef.current = observingListsState;

  const activeTonightList = useMemo(() => {
    if (!observingListsState.tonightListId) return null;
    return (
      observingListsState.lists.find((l) => l.id === observingListsState.tonightListId) ?? null
    );
  }, [observingListsState.lists, observingListsState.tonightListId]);

  const sessionPlan = useMemo(() => {
    const manual = observingListsState.tonightEntries;
    const manualIds = new Set(manual.map((e) => e.id));
    let combined: ObservingSessionEntry[] = manual;

    if (activeTonightList) {
      const overrides = observingListsState.tonightLinkedOverrides ?? {};
      const linkedProjected: ObservingSessionEntry[] = [];
      for (const entry of activeTonightList.entries) {
        if (manualIds.has(entry.id)) continue;
        const ov = overrides[entry.id];
        if (ov?.excluded) continue;
        linkedProjected.push({
          ...entry,
          observed: ov?.observed !== undefined ? ov.observed : entry.observed,
          notes: ov?.notes !== undefined ? ov.notes : entry.notes,
        });
      }
      combined = [...manual, ...linkedProjected];
    }

    const order = observingListsState.tonightOrder;
    if (!order || order.length === 0) return combined;
    const rank = new Map<string, number>();
    order.forEach((id, i) => rank.set(id, i));
    return [...combined].sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id)! : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.id) ? rank.get(b.id)! : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }, [
    observingListsState.tonightEntries,
    observingListsState.tonightOrder,
    observingListsState.tonightLinkedOverrides,
    activeTonightList,
  ]);

  const [challenges, setChallenges] = useState<ChallengeTrack[]>(() => {
    try {
      const raw = localStorage.getItem(CHALLENGES_STORAGE_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw) as ChallengeTrack[];
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage parse failure
    }
    return createDefaultChallengeTracks();
  });
  const challengesRef = useRef<ChallengeTrack[]>(challenges);
  challengesRef.current = challenges;

  // Hydrate built-in challenge checkpoints once external /public/data/dsos-bright.json loads
  useEffect(() => {
    if (catalogs.dsosBright.length === 0) return;
    setChallenges((prev) => hydrateChallengeTracksWithCatalog(prev, catalogs.dsosBright));
  }, [catalogs.dsosBright]);

  const [equipmentLocker, setEquipmentLocker] = useState<EquipmentLockerState>(() => {
    try {
      const raw = localStorage.getItem(EQUIPMENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as EquipmentLockerState;
        if (parsed && Array.isArray(parsed.items)) {
          const activeIds = parsed.activeIds ?? {};
          const sensorActiveIds =
            parsed.sensorActiveIds !== undefined
              ? {
                  ...(parsed.sensorActiveIds.telescope
                    ? { telescope: parsed.sensorActiveIds.telescope }
                    : {}),
                  ...(parsed.sensorActiveIds.barlow
                    ? { barlow: parsed.sensorActiveIds.barlow }
                    : {}),
                }
              : {
                  ...(activeIds.telescope ? { telescope: activeIds.telescope } : {}),
                  ...(activeIds.barlow ? { barlow: activeIds.barlow } : {}),
                };
          return {
            items: parsed.items,
            activeIds,
            sensorActiveIds,
          };
        }
      }
    } catch {
      // Ignore storage parse failure
    }
    return DEFAULT_EQUIPMENT_LOCKER;
  });

  // Ensure deep catalogs are loaded if any saved observing list or tonight session contains NGC/IC/HIP/WDS objects
  useEffect(() => {
    const allEntries = [
      ...observingListsState.tonightEntries,
      ...observingListsState.lists.flatMap((l) => l.entries),
    ];
    if (allEntries.length === 0) return;
    if (allEntries.some((e) => e.kind === 'dso')) {
      void ensureDeepDsos();
    }
    if (allEntries.some((e) => e.kind === 'star')) {
      void ensureDeepStars();
    }
    if (allEntries.some((e) => e.kind === 'double')) {
      void ensureDoubleStars();
    }
  }, [observingListsState]);

  // Sync URL query params continuously using History API replaceState
  useEffect(() => {
    const timer = window.setTimeout(() => {
      syncUrlState(view, theme);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [view, theme]);

  // Persist categorized observing lists locally
  useEffect(() => {
    try {
      localStorage.setItem(OBSERVING_LISTS_STORAGE_KEY, JSON.stringify(observingListsState));
    } catch {
      // Ignore storage quota errors
    }
  }, [observingListsState]);

  // Persist Challenge Tracks & progress locally
  useEffect(() => {
    try {
      localStorage.setItem(CHALLENGES_STORAGE_KEY, JSON.stringify(challenges));
    } catch {
      // Ignore storage quota errors
    }
  }, [challenges]);

  // Persist Equipment Locker locally
  useEffect(() => {
    try {
      localStorage.setItem(EQUIPMENT_STORAGE_KEY, JSON.stringify(equipmentLocker));
    } catch {
      // Ignore storage quota errors
    }
  }, [equipmentLocker]);

  // Persist Saved Observing Sites locally
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_SITES_STORAGE_KEY, JSON.stringify(savedSites));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedSites]);

  // Persist active observing site coordinates, Bortle class & altitude filter locally
  useEffect(() => {
    try {
      localStorage.setItem(
        ACTIVE_SITE_STORAGE_KEY,
        JSON.stringify({
          name: observer.name,
          lat: observer.lat,
          lon: observer.lon,
          minAltitudeDeg: observer.minAltitudeDeg,
          highlightAboveMinAlt: observer.highlightAboveMinAlt,
          bortleEnabled: observer.bortleEnabled,
          bortleClass: observer.bortleClass,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    observer.name,
    observer.lat,
    observer.lon,
    observer.minAltitudeDeg,
    observer.highlightAboveMinAlt,
    observer.bortleEnabled,
    observer.bortleClass,
  ]);

  // Persist layer & HiPS settings locally so they are restored on next load
  useEffect(() => {
    saveLayerSettingsToLocal(layers, hips);
  }, [layers, hips]);

  // Persist optics settings (eyepiece, sensor framing, finder, overlays) locally
  useEffect(() => {
    try {
      localStorage.setItem(OPTICS_STORAGE_KEY, JSON.stringify(optics));
    } catch {
      // Ignore storage quota errors
    }
  }, [optics]);

  // Auto-save into 사용자 테마 whenever the user modifies colors or visual style settings after selecting a theme
  useEffect(() => {
    const sig = computeThemeStyleSignature({
      layers,
      optics,
      redIntensity,
      uiFontFamily,
      uiFontSizeStep,
    });
    if (
      themeBaselineSigRef.current === null ||
      pendingThemeBaselineSyncRef.current ||
      hydratingCloudRef.current
    ) {
      themeBaselineSigRef.current = sig;
      pendingThemeBaselineSyncRef.current = false;
      return;
    }
    if (sig !== themeBaselineSigRef.current) {
      themeBaselineSigRef.current = sig;
      const nextSnapshot = buildUserCustomThemeSnapshot({
        basePresetId: uiThemePresetRef.current,
        layers,
        optics,
        redIntensity,
        uiFontFamily,
        uiFontSizeStep,
      });
      setUserCustomTheme(nextSnapshot);
      saveUserCustomTheme(nextSnapshot);
      if (!activeThemeIsCustomRef.current) {
        setActiveThemeIsCustom(true);
      }
    }
  }, [layers, optics, redIntensity, uiFontFamily, uiFontSizeStep]);

  // Persist theme & core chart view preferences locally
  useEffect(() => {
    try {
      const prefs: SavedAppPrefs = {
        theme,
        uiThemePreset,
        useUserCustomTheme: activeThemeIsCustom,
        redIntensity,
        uiFontFamily,
        uiFontSizeStep,
        sidebarsPinned,
        sidebarsPushChart,
        coordSystem: view.coordSystem,
        projection: view.projection ?? 'hybrid',
        fsz: view.fsz,
        flipH: view.flipH,
        flipV: view.flipV,
      };
      localStorage.setItem(APP_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    theme,
    uiThemePreset,
    activeThemeIsCustom,
    redIntensity,
    uiFontFamily,
    uiFontSizeStep,
    sidebarsPinned,
    sidebarsPushChart,
    view.coordSystem,
    view.projection,
    view.fsz,
    view.flipH,
    view.flipV,
  ]);

  // Firebase Authentication & Real-time Cloud Firestore Synchronization (onSnapshot on users/{uid} & users/{uid}/data)
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [cloudReconnectKey, setCloudReconnectKey] = useState(0);

  const authUserRef = useRef<User | null>(null);
  authUserRef.current = authUser;
  const syncStatusRef = useRef<CloudSyncStatus>(syncStatus);
  syncStatusRef.current = syncStatus;
  const hydratingCloudRef = useRef(false);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const lastSyncedHashesRef = useRef<SyncHashes | null>(null);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const updatedBadgeTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);
  const pullInFlightRef = useRef(false);
  const realtimeListenerFailedRef = useRef(false);

  const currentCloudPayload = useMemo<CloudSyncPayload>(
    () => ({
      root: {
        profile: authUser
          ? {
              displayName: authUser.displayName,
              email: authUser.email,
              photoURL: authUser.photoURL,
            }
          : undefined,
        prefs: {
          theme,
          uiThemePreset,
          useUserCustomTheme: activeThemeIsCustom,
          userCustomTheme,
          coordSystem: view.coordSystem,
          flipH: view.flipH,
          flipV: view.flipV,
          infoWindowDockSide,
          sidebarsPinned,
          sidebarsPushChart,
        },
        layers,
        hips,
        optics,
        activeSite: {
          name: observer.name,
          lat: observer.lat,
          lon: observer.lon,
          minAltitudeDeg: observer.minAltitudeDeg,
          highlightAboveMinAlt: observer.highlightAboveMinAlt,
          bortleEnabled: observer.bortleEnabled,
          bortleClass: observer.bortleClass,
        },
        savedSites,
        equipmentLocker,
      },
      observingLists: observingListsState,
      observationLogs: observationLogStore,
      challenges,
      asterisms: asterismStore,
    }),
    [
      authUser,
      theme,
      uiThemePreset,
      activeThemeIsCustom,
      userCustomTheme,
      view.coordSystem,
      view.flipH,
      view.flipV,
      infoWindowDockSide,
      sidebarsPinned,
      sidebarsPushChart,
      layers,
      hips,
      optics,
      observer.name,
      observer.lat,
      observer.lon,
      observer.minAltitudeDeg,
      observer.highlightAboveMinAlt,
      observer.bortleEnabled,
      observer.bortleClass,
      savedSites,
      equipmentLocker,
      observingListsState,
      observationLogStore,
      challenges,
      asterismStore,
    ]
  );
  const currentCloudPayloadRef = useRef<CloudSyncPayload>(currentCloudPayload);
  currentCloudPayloadRef.current = currentCloudPayload;

  const scheduleUpdatedBadgeClear = useCallback(() => {
    if (updatedBadgeTimerRef.current !== null) {
      window.clearTimeout(updatedBadgeTimerRef.current);
    }
    updatedBadgeTimerRef.current = window.setTimeout(() => {
      updatedBadgeTimerRef.current = null;
      setSyncStatus((prev) => (prev === 'updated' ? 'saved' : prev));
    }, 3500);
  }, []);

  const applyLoadedCloudData = useCallback(
    (
      loaded: LoadedCloudData,
      user: User,
      mode: 'initial' | 'poll',
      removedSubdocs: CloudSubDocKey[] = []
    ): { changed: boolean } => {
      const basePayload = currentCloudPayloadRef.current;
      const currentHashes = computePayloadHashes(basePayload);
      const prevHashes = lastSyncedHashesRef.current;
      const removedSet = new Set<CloudSubDocKey>(removedSubdocs);

      const localDirtyRoot =
        mode === 'poll' && Boolean(prevHashes && prevHashes.root !== currentHashes.root);
      const localDirtyLists =
        mode === 'poll' &&
        Boolean(prevHashes && prevHashes.observingLists !== currentHashes.observingLists);
      const localDirtyLogs =
        mode === 'poll' &&
        Boolean(prevHashes && prevHashes.observationLogs !== currentHashes.observationLogs);
      const localDirtyChallenges =
        mode === 'poll' &&
        Boolean(prevHashes && prevHashes.challenges !== currentHashes.challenges);
      const localDirtyAsterisms =
        mode === 'poll' &&
        Boolean(prevHashes && prevHashes.asterisms !== currentHashes.asterisms);

      let changed = false;

      let nextTheme = basePayload.root.prefs?.theme ?? DEFAULT_THEME;
      let nextCoordSystem = basePayload.root.prefs?.coordSystem ?? DEFAULT_VIEW.coordSystem;
      let nextFlipH = basePayload.root.prefs?.flipH ?? false;
      let nextFlipV = basePayload.root.prefs?.flipV ?? false;
      let nextInfoDockSide: 'left' | 'right' = basePayload.root.prefs?.infoWindowDockSide ?? 'right';
      let nextSidebarsPinned = basePayload.root.prefs?.sidebarsPinned ?? false;
      let nextSidebarsPushChart = basePayload.root.prefs?.sidebarsPushChart ?? false;
      let nextLayers = basePayload.root.layers ?? DEFAULT_LAYERS;
      let nextHips = basePayload.root.hips ?? DEFAULT_HIPS;
      let nextOptics = basePayload.root.optics ?? DEFAULT_OPTICS;
      let nextActiveSite = basePayload.root.activeSite ?? {
        name: DEFAULT_OBSERVER.name,
        lat: DEFAULT_OBSERVER.lat,
        lon: DEFAULT_OBSERVER.lon,
        minAltitudeDeg: DEFAULT_OBSERVER.minAltitudeDeg,
        highlightAboveMinAlt: DEFAULT_OBSERVER.highlightAboveMinAlt,
        bortleEnabled: DEFAULT_OBSERVER.bortleEnabled,
        bortleClass: DEFAULT_OBSERVER.bortleClass,
      };
      let nextSavedSites = basePayload.root.savedSites ?? [];
      let nextEquipment = basePayload.root.equipmentLocker ?? DEFAULT_EQUIPMENT_LOCKER;
      let nextObservingLists = basePayload.observingLists;
      let nextObservationLogs = basePayload.observationLogs;
      let nextChallenges = basePayload.challenges;
      let nextAsterisms = basePayload.asterisms;

      const serialize = (val: unknown) => JSON.stringify(stripUndefinedDeep(val));

      hydratingCloudRef.current = true;
      try {
        const cloudRoot = !localDirtyRoot ? loaded.root : null;
        if (cloudRoot) {
          if (cloudRoot.prefs) {
            const p = cloudRoot.prefs;
            if (p.theme === 'dark' || p.theme === 'white' || p.theme === 'red') {
              nextTheme = p.theme;
            }
            if (isValidUiThemePresetId(p.uiThemePreset) && p.uiThemePreset !== uiThemePresetRef.current) {
              pendingThemeBaselineSyncRef.current = true;
              setUiThemePreset(p.uiThemePreset);
              changed = true;
            }
            if (p.userCustomTheme !== undefined) {
              const sanitizedCustom = sanitizeUserCustomTheme(p.userCustomTheme);
              if (serialize(sanitizedCustom) !== serialize(userCustomThemeRef.current)) {
                setUserCustomTheme(sanitizedCustom);
                saveUserCustomTheme(sanitizedCustom);
                changed = true;
              }
            }
            if (
              typeof p.useUserCustomTheme === 'boolean' &&
              p.useUserCustomTheme !== activeThemeIsCustomRef.current
            ) {
              pendingThemeBaselineSyncRef.current = true;
              setActiveThemeIsCustom(p.useUserCustomTheme);
              changed = true;
            }
            if (p.coordSystem === 'horizontal' || p.coordSystem === 'equatorial') {
              nextCoordSystem = p.coordSystem;
            }
            if (typeof p.flipH === 'boolean') nextFlipH = p.flipH;
            if (typeof p.flipV === 'boolean') nextFlipV = p.flipV;
            if (p.infoWindowDockSide === 'left' || p.infoWindowDockSide === 'right') {
              nextInfoDockSide = p.infoWindowDockSide;
            }
            if (typeof p.sidebarsPinned === 'boolean') {
              nextSidebarsPinned = p.sidebarsPinned;
            }
            if (typeof p.sidebarsPushChart === 'boolean') {
              nextSidebarsPushChart = p.sidebarsPushChart;
            }

            const basePrefs = basePayload.root.prefs;
            if (nextTheme !== (basePrefs?.theme ?? DEFAULT_THEME)) {
              pendingThemeBaselineSyncRef.current = true;
              setTheme(nextTheme);
              changed = true;
            }
            if (
              nextCoordSystem !== (basePrefs?.coordSystem ?? DEFAULT_VIEW.coordSystem) ||
              nextFlipH !== (basePrefs?.flipH ?? false) ||
              nextFlipV !== (basePrefs?.flipV ?? false)
            ) {
              setView((prev) => ({
                ...prev,
                coordSystem: nextCoordSystem,
                flipH: nextFlipH,
                flipV: nextFlipV,
              }));
              changed = true;
            }
            if (nextInfoDockSide !== (basePrefs?.infoWindowDockSide ?? 'right')) {
              setInfoWindowDockSide(nextInfoDockSide);
              changed = true;
            }
            if (nextSidebarsPinned !== (basePrefs?.sidebarsPinned ?? false)) {
              setSidebarsPinned(nextSidebarsPinned);
              changed = true;
            }
            if (nextSidebarsPushChart !== (basePrefs?.sidebarsPushChart ?? false)) {
              setSidebarsPushChart(nextSidebarsPushChart);
              changed = true;
            }
          }

          if (cloudRoot.layers) {
            const candidate = sanitizeLayerSettings(cloudRoot.layers, DEFAULT_LAYERS);
            if (serialize(candidate) !== serialize(nextLayers)) {
              nextLayers = candidate;
              setLayers(nextLayers);
              changed = true;
            }
          }

          if (cloudRoot.hips) {
            const candidate = sanitizeHipsSettings(cloudRoot.hips, DEFAULT_HIPS);
            if (serialize(candidate) !== serialize(nextHips)) {
              nextHips = candidate;
              setHips(nextHips);
              changed = true;
            }
          }

          if (cloudRoot.optics) {
            const candidate = sanitizeOpticsSettings(cloudRoot.optics);
            if (
              serialize(stripEphemeralOptics(candidate)) !==
              serialize(stripEphemeralOptics(nextOptics))
            ) {
              nextOptics = {
                ...candidate,
                showSelectionMark: nextOptics.showSelectionMark,
                starHopAnchorStarId: nextOptics.starHopAnchorStarId ?? null,
              };
              setOptics(nextOptics);
              changed = true;
            }
          }

          if (
            cloudRoot.activeSite &&
            typeof cloudRoot.activeSite.lat === 'number' &&
            Number.isFinite(cloudRoot.activeSite.lat) &&
            typeof cloudRoot.activeSite.lon === 'number' &&
            Number.isFinite(cloudRoot.activeSite.lon)
          ) {
            const siteName =
              typeof cloudRoot.activeSite.name === 'string' && cloudRoot.activeSite.name.trim()
                ? cloudRoot.activeSite.name
                : DEFAULT_OBSERVER.name;
            const siteLat = Math.max(-90, Math.min(90, cloudRoot.activeSite.lat));
            const siteLon = Math.max(-180, Math.min(180, cloudRoot.activeSite.lon));
            const estimatedBortle = estimateSiteBortleClass(siteLat, siteLon, siteName).bortle;
            const candidate = {
              name: siteName,
              lat: siteLat,
              lon: siteLon,
              minAltitudeDeg:
                typeof cloudRoot.activeSite.minAltitudeDeg === 'number' &&
                Number.isFinite(cloudRoot.activeSite.minAltitudeDeg)
                  ? Math.max(-90, Math.min(85, cloudRoot.activeSite.minAltitudeDeg))
                  : DEFAULT_OBSERVER.minAltitudeDeg,
              highlightAboveMinAlt:
                typeof cloudRoot.activeSite.highlightAboveMinAlt === 'boolean'
                  ? cloudRoot.activeSite.highlightAboveMinAlt
                  : DEFAULT_OBSERVER.highlightAboveMinAlt,
              bortleEnabled:
                typeof cloudRoot.activeSite.bortleEnabled === 'boolean'
                  ? cloudRoot.activeSite.bortleEnabled
                  : DEFAULT_OBSERVER.bortleEnabled,
              bortleClass:
                typeof cloudRoot.activeSite.bortleClass === 'number' &&
                Number.isFinite(cloudRoot.activeSite.bortleClass)
                  ? clampBortleClass(cloudRoot.activeSite.bortleClass)
                  : estimatedBortle,
            };
            if (serialize(candidate) !== serialize(nextActiveSite)) {
              nextActiveSite = candidate;
              setObserver((prev) => ({
                ...prev,
                ...nextActiveSite,
              }));
              changed = true;
            }
          }

          if (Array.isArray(cloudRoot.savedSites)) {
            if (serialize(cloudRoot.savedSites) !== serialize(nextSavedSites)) {
              nextSavedSites = cloudRoot.savedSites;
              setSavedSites(nextSavedSites);
              changed = true;
            }
          }

          if (cloudRoot.equipmentLocker && Array.isArray(cloudRoot.equipmentLocker.items)) {
            const cloudActiveIds = cloudRoot.equipmentLocker.activeIds ?? {};
            const cloudSensorActiveIds =
              cloudRoot.equipmentLocker.sensorActiveIds !== undefined
                ? {
                    ...(cloudRoot.equipmentLocker.sensorActiveIds.telescope
                      ? { telescope: cloudRoot.equipmentLocker.sensorActiveIds.telescope }
                      : {}),
                    ...(cloudRoot.equipmentLocker.sensorActiveIds.barlow
                      ? { barlow: cloudRoot.equipmentLocker.sensorActiveIds.barlow }
                      : {}),
                  }
                : {
                    ...(cloudActiveIds.telescope ? { telescope: cloudActiveIds.telescope } : {}),
                    ...(cloudActiveIds.barlow ? { barlow: cloudActiveIds.barlow } : {}),
                  };
            const candidate: EquipmentLockerState = {
              items: cloudRoot.equipmentLocker.items,
              activeIds: cloudActiveIds,
              sensorActiveIds: cloudSensorActiveIds,
            };
            if (serialize(candidate) !== serialize(nextEquipment)) {
              nextEquipment = candidate;
              setEquipmentLocker(nextEquipment);
              changed = true;
            }
          }
        }

        if (!localDirtyLists) {
          if (loaded.observingLists && Array.isArray(loaded.observingLists.lists)) {
            const validLists = loaded.observingLists.lists.map((l, idx) => ({
              id: typeof l.id === 'string' && l.id ? l.id : `olist_cloud_${idx}`,
              name:
                typeof l.name === 'string' && l.name.trim()
                  ? l.name.trim()
                  : `관측 목록 ${idx + 1}`,
              createdAt: typeof l.createdAt === 'number' ? l.createdAt : Date.now() + idx,
              entries: Array.isArray(l.entries) ? l.entries : [],
            }));
            const hasTonight =
              typeof loaded.observingLists.tonightListId === 'string' &&
              validLists.some((l) => l.id === loaded.observingLists?.tonightListId);
            const candidate: ObservingListsState = {
              lists:
                validLists.length > 0
                  ? validLists
                  : [
                      {
                        id: DEFAULT_OBSERVING_LIST_ID,
                        name: DEFAULT_OBSERVING_LIST_NAME,
                        createdAt: Date.now(),
                        entries: [],
                      },
                    ],
              tonightListId: hasTonight ? loaded.observingLists.tonightListId : null,
              tonightEntries: Array.isArray(loaded.observingLists.tonightEntries)
                ? loaded.observingLists.tonightEntries
                : [],
              tonightOrder: Array.isArray(loaded.observingLists.tonightOrder)
                ? loaded.observingLists.tonightOrder.filter(
                    (id): id is string => typeof id === 'string'
                  )
                : undefined,
              tonightLinkedOverrides:
                loaded.observingLists.tonightLinkedOverrides &&
                typeof loaded.observingLists.tonightLinkedOverrides === 'object'
                  ? loaded.observingLists.tonightLinkedOverrides
                  : {},
            };
            if (serialize(candidate) !== currentHashes.observingLists) {
              nextObservingLists = candidate;
              setObservingListsState(nextObservingLists);
              changed = true;
            }
          } else if (removedSet.has('observingLists')) {
            const emptyLists: ObservingListsState = {
              lists: [
                {
                  id: DEFAULT_OBSERVING_LIST_ID,
                  name: DEFAULT_OBSERVING_LIST_NAME,
                  createdAt: Date.now(),
                  entries: [],
                },
              ],
              tonightListId: null,
              tonightEntries: [],
              tonightOrder: undefined,
              tonightLinkedOverrides: {},
            };
            if (serialize(emptyLists) !== currentHashes.observingLists) {
              nextObservingLists = emptyLists;
              setObservingListsState(nextObservingLists);
              changed = true;
            }
          }
        }

        if (!localDirtyLogs) {
          if (
            loaded.observationLogs &&
            Array.isArray(loaded.observationLogs.logs) &&
            loaded.observationLogs.observedMap &&
            typeof loaded.observationLogs.observedMap === 'object'
          ) {
            const candidate: ObservationLogStoreState = {
              observedMap: loaded.observationLogs.observedMap,
              logs: loaded.observationLogs.logs,
            };
            if (serialize(candidate) !== currentHashes.observationLogs) {
              nextObservationLogs = candidate;
              setObservationLogStore(nextObservationLogs);
              changed = true;
            }
          } else if (removedSet.has('observationLogs')) {
            const emptyLogs: ObservationLogStoreState = { observedMap: {}, logs: [] };
            if (serialize(emptyLogs) !== currentHashes.observationLogs) {
              nextObservationLogs = emptyLogs;
              setObservationLogStore(nextObservationLogs);
              changed = true;
            }
          }
        }

        if (!localDirtyChallenges) {
          if (loaded.challenges && Array.isArray(loaded.challenges)) {
            const snap = getCatalogSnapshot();
            const hydrated =
              snap.dsosBright.length > 0
                ? hydrateChallengeTracksWithCatalog(loaded.challenges, snap.dsosBright)
                : loaded.challenges;
            if (serialize(stripEphemeralChallenges(hydrated)) !== currentHashes.challenges) {
              const localActiveById = new Map(
                basePayload.challenges.map((t) => [t.id, Boolean(t.activeOnChart)])
              );
              nextChallenges = hydrated.map((t) => ({
                ...t,
                activeOnChart: localActiveById.get(t.id) ?? false,
              }));
              setChallenges(nextChallenges);
              changed = true;
            }
          } else if (removedSet.has('challenges')) {
            if (serialize([]) !== currentHashes.challenges) {
              nextChallenges = [];
              setChallenges(nextChallenges);
              changed = true;
            }
          }
        }

        if (!localDirtyAsterisms) {
          if (
            loaded.asterisms &&
            Array.isArray(loaded.asterisms.layers) &&
            Array.isArray(loaded.asterisms.asterisms) &&
            Array.isArray(loaded.asterisms.objects)
          ) {
            if (serialize(stripEphemeralAsterisms(loaded.asterisms)) !== currentHashes.asterisms) {
              const remoteAst = loaded.asterisms;
              const keepActiveLayerId =
                mode === 'poll' &&
                remoteAst.layers.some((l) => l.id === basePayload.asterisms.activeLayerId)
                  ? basePayload.asterisms.activeLayerId
                  : remoteAst.activeLayerId;
              const keepActiveAsterismId =
                mode === 'poll' &&
                basePayload.asterisms.activeAsterismId &&
                remoteAst.asterisms.some((g) => g.id === basePayload.asterisms.activeAsterismId)
                  ? basePayload.asterisms.activeAsterismId
                  : remoteAst.activeAsterismId;
              nextAsterisms = {
                ...remoteAst,
                activeLayerId: keepActiveLayerId,
                activeAsterismId: keepActiveAsterismId,
              };
              setAsterismStore(nextAsterisms);
              changed = true;
            }
          } else if (removedSet.has('asterisms')) {
            const clearedAst: AsterismStoreState = {
              ...basePayload.asterisms,
              asterisms: [],
              activeAsterismId: null,
              objects: [],
            };
            if (serialize(stripEphemeralAsterisms(clearedAst)) !== currentHashes.asterisms) {
              nextAsterisms = clearedAst;
              setAsterismStore(nextAsterisms);
              changed = true;
            }
          }
        }

        const mergedPayload: CloudSyncPayload = {
          root: {
            profile: {
              displayName: user.displayName,
              email: user.email,
              photoURL: user.photoURL,
            },
            prefs: {
              theme: nextTheme,
              coordSystem: nextCoordSystem,
              flipH: nextFlipH,
              flipV: nextFlipV,
              infoWindowDockSide: nextInfoDockSide,
              sidebarsPinned: nextSidebarsPinned,
              sidebarsPushChart: nextSidebarsPushChart,
            },
            layers: nextLayers,
            hips: nextHips,
            optics: nextOptics,
            activeSite: nextActiveSite,
            savedSites: nextSavedSites,
            equipmentLocker: nextEquipment,
          },
          observingLists: nextObservingLists,
          observationLogs: nextObservationLogs,
          challenges: nextChallenges,
          asterisms: nextAsterisms,
        };
        const computedHashes = computePayloadHashes(mergedPayload);
        lastSyncedHashesRef.current = {
          root: localDirtyRoot && prevHashes ? prevHashes.root : computedHashes.root,
          observingLists:
            localDirtyLists && prevHashes
              ? prevHashes.observingLists
              : computedHashes.observingLists,
          observationLogs:
            localDirtyLogs && prevHashes
              ? prevHashes.observationLogs
              : computedHashes.observationLogs,
          challenges:
            localDirtyChallenges && prevHashes
              ? prevHashes.challenges
              : computedHashes.challenges,
          asterisms:
            localDirtyAsterisms && prevHashes ? prevHashes.asterisms : computedHashes.asterisms,
        };
        cloudHydratedUidRef.current = user.uid;
      } finally {
        hydratingCloudRef.current = false;
      }

      return { changed };
    },
    []
  );

  const flushCloudSync = useCallback(async (uid: string, forceAll = false) => {
    if (syncInFlightRef.current || hydratingCloudRef.current) return;
    const payload = currentCloudPayloadRef.current;
    const nextHashes = computePayloadHashes(payload);
    const prevHashes = lastSyncedHashesRef.current;

    const dirtyRoot = forceAll || !prevHashes || prevHashes.root !== nextHashes.root;
    const dirtyLists =
      forceAll || !prevHashes || prevHashes.observingLists !== nextHashes.observingLists;
    const dirtyLogs =
      forceAll || !prevHashes || prevHashes.observationLogs !== nextHashes.observationLogs;
    const dirtyChallenges =
      forceAll || !prevHashes || prevHashes.challenges !== nextHashes.challenges;
    const dirtyAsterisms =
      forceAll || !prevHashes || prevHashes.asterisms !== nextHashes.asterisms;

    if (!dirtyRoot && !dirtyLists && !dirtyLogs && !dirtyChallenges && !dirtyAsterisms) {
      setSyncStatus('saved');
      return;
    }

    syncInFlightRef.current = true;
    setSyncStatus('saving');
    setSyncError(null);

    try {
      const ops: Promise<void>[] = [];
      if (dirtyRoot) {
        ops.push(saveUserCloudRoot(uid, payload.root));
      }
      if (dirtyLists) {
        ops.push(saveUserCloudSubdoc(uid, 'observingLists', payload.observingLists));
      }
      if (dirtyLogs) {
        ops.push(saveUserCloudSubdoc(uid, 'observationLogs', payload.observationLogs));
      }
      if (dirtyChallenges) {
        ops.push(saveUserCloudSubdoc(uid, 'challenges', payload.challenges));
      }
      if (dirtyAsterisms) {
        ops.push(saveUserCloudSubdoc(uid, 'asterisms', payload.asterisms));
      }
      await Promise.all(ops);
      lastSyncedHashesRef.current = nextHashes;
      cloudHydratedUidRef.current = uid;
      const now = Date.now();
      setSyncStatus('saved');
      setLastSyncedAt(now);
    } catch (err) {
      setSyncStatus('error');
      setSyncError(formatFriendlySyncError(err));
    } finally {
      syncInFlightRef.current = false;
    }
  }, []);

  const pullCloudUpdates = useCallback(
    async (user: User) => {
      if (pullInFlightRef.current || hydratingCloudRef.current || syncInFlightRef.current) return;
      pullInFlightRef.current = true;
      setSyncStatus('checking');
      setSyncError(null);

      try {
        const loaded = await loadUserCloudData(user.uid, { fromServer: true });
        if (authUserRef.current?.uid !== user.uid) return;

        const now = Date.now();
        if (loaded.hasAnyCloudData) {
          const isInitial = cloudHydratedUidRef.current !== user.uid;
          const { changed } = applyLoadedCloudData(loaded, user, isInitial ? 'initial' : 'poll');
          setSyncError(null);
          setLastSyncedAt(now);
          if (changed) {
            setSyncStatus('updated');
            scheduleUpdatedBadgeClear();
          } else {
            setSyncStatus('saved');
          }
        } else if (cloudHydratedUidRef.current !== user.uid) {
          await flushCloudSync(user.uid, true);
        } else {
          setLastSyncedAt(now);
          setSyncStatus('saved');
        }
      } catch (err) {
        if (authUserRef.current?.uid !== user.uid) return;
        setSyncStatus('error');
        setSyncError(formatFriendlySyncError(err));
      } finally {
        pullInFlightRef.current = false;
      }
    },
    [applyLoadedCloudData, flushCloudSync, scheduleUpdatedBadgeClear]
  );

  // 1. Subscribe to Firebase Auth state (login/logout persistence)
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
      if (updatedBadgeTimerRef.current !== null) {
        window.clearTimeout(updatedBadgeTimerRef.current);
        updatedBadgeTimerRef.current = null;
      }

      setAuthUser(user);
      setAuthReady(true);
      setAuthError(null);

      if (!user) {
        hydratingCloudRef.current = false;
        cloudHydratedUidRef.current = null;
        lastSyncedHashesRef.current = null;
        setSyncStatus('idle');
        setSyncError(null);
        setLastSyncedAt(null);
      }
    }, (err) => {
      console.warn('Firebase Auth state listener error:', err);
      setAuthReady(true);
    });

    return () => {
      unsubscribeAuth();
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
      if (updatedBadgeTimerRef.current !== null) {
        window.clearTimeout(updatedBadgeTimerRef.current);
        updatedBadgeTimerRef.current = null;
      }
    };
  }, []);

  // 2. Attach real-time Firestore onSnapshot listeners to users/{uid} & users/{uid}/data while signed in
  useEffect(() => {
    if (!authUser) return;

    const user = authUser;
    let active = true;
    realtimeListenerFailedRef.current = false;
    hydratingCloudRef.current = true;
    setSyncStatus('loading');
    setSyncError(null);

    const unsubscribeFirestore = subscribeUserCloudData(user.uid, {
      onInitialSnapshot: (loaded) => {
        if (!active || authUserRef.current?.uid !== user.uid) return;
        const now = Date.now();

        if (loaded.hasAnyCloudData) {
          applyLoadedCloudData(loaded, user, 'initial');
          setSyncError(null);
          setSyncStatus('saved');
          setLastSyncedAt(now);
          return;
        }

        // First-time sign-in with empty cloud: seed Firestore with existing local settings & data
        void (async () => {
          try {
            const basePayload = currentCloudPayloadRef.current;
            const seedPayload: CloudSyncPayload = {
              ...basePayload,
              root: {
                ...basePayload.root,
                profile: {
                  displayName: user.displayName,
                  email: user.email,
                  photoURL: user.photoURL,
                },
              },
            };
            await Promise.all([
              saveUserCloudRoot(user.uid, seedPayload.root),
              saveUserCloudSubdoc(user.uid, 'observingLists', seedPayload.observingLists),
              saveUserCloudSubdoc(user.uid, 'observationLogs', seedPayload.observationLogs),
              saveUserCloudSubdoc(user.uid, 'challenges', seedPayload.challenges),
              saveUserCloudSubdoc(user.uid, 'asterisms', seedPayload.asterisms),
            ]);
            if (!active || authUserRef.current?.uid !== user.uid) return;
            lastSyncedHashesRef.current = computePayloadHashes(seedPayload);
            cloudHydratedUidRef.current = user.uid;
            hydratingCloudRef.current = false;
            setSyncError(null);
            setSyncStatus('saved');
            setLastSyncedAt(Date.now());
          } catch (err) {
            if (!active || authUserRef.current?.uid !== user.uid) return;
            hydratingCloudRef.current = false;
            setSyncStatus('error');
            setSyncError(formatFriendlySyncError(err));
          }
        })();
      },
      onRemoteUpdate: (loaded, removedSubdocs) => {
        if (!active || authUserRef.current?.uid !== user.uid) return;
        if (hydratingCloudRef.current) return;

        const { changed } = applyLoadedCloudData(loaded, user, 'poll', removedSubdocs);
        setSyncError(null);
        if (changed) {
          setLastSyncedAt(Date.now());
          setSyncStatus('updated');
          scheduleUpdatedBadgeClear();
        } else {
          setSyncStatus((prev) => (prev === 'error' ? 'saved' : prev));
        }
      },
      onError: (err) => {
        if (!active || authUserRef.current?.uid !== user.uid) return;
        realtimeListenerFailedRef.current = true;
        hydratingCloudRef.current = false;
        setSyncStatus('error');
        setSyncError(formatFriendlySyncError(err));
      },
    });

    return () => {
      active = false;
      unsubscribeFirestore();
    };
  }, [authUser, cloudReconnectKey, applyLoadedCloudData, scheduleUpdatedBadgeClear]);

  // Debounced auto-save (1.5s) to Firestore whenever settings or user data change while logged in
  useEffect(() => {
    if (!authUser) return;
    if (hydratingCloudRef.current || cloudHydratedUidRef.current !== authUser.uid) return;

    const nextHashes = computePayloadHashes(currentCloudPayload);
    const prevHashes = lastSyncedHashesRef.current;
    const isDirty =
      !prevHashes ||
      prevHashes.root !== nextHashes.root ||
      prevHashes.observingLists !== nextHashes.observingLists ||
      prevHashes.observationLogs !== nextHashes.observationLogs ||
      prevHashes.challenges !== nextHashes.challenges ||
      prevHashes.asterisms !== nextHashes.asterisms;

    if (!isDirty) return;

    if (syncStatusRef.current !== 'pending') {
      setSyncStatus('pending');
    }
    if (cloudSyncTimerRef.current !== null) {
      window.clearTimeout(cloudSyncTimerRef.current);
    }
    const uid = authUser.uid;
    cloudSyncTimerRef.current = window.setTimeout(() => {
      cloudSyncTimerRef.current = null;
      void flushCloudSync(uid, false);
    }, 1500);

    return () => {
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
    };
  }, [authUser, currentCloudPayload, flushCloudSync]);

  const handleGoogleLogin = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const friendly = formatFriendlyAuthError(err);
      if (friendly) setAuthError(friendly);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleGoogleLogout = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
      if (updatedBadgeTimerRef.current !== null) {
        window.clearTimeout(updatedBadgeTimerRef.current);
        updatedBadgeTimerRef.current = null;
      }
      await signOutUser();
    } catch (err) {
      setAuthError(formatFriendlyAuthError(err) || '로그아웃 중 오류가 발생했습니다.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleManualCloudSync = useCallback(() => {
    if (!authUser) return;
    if (cloudSyncTimerRef.current !== null) {
      window.clearTimeout(cloudSyncTimerRef.current);
      cloudSyncTimerRef.current = null;
    }
    const user = authUser;
    if (cloudHydratedUidRef.current !== user.uid || realtimeListenerFailedRef.current) {
      setCloudReconnectKey((k) => k + 1);
      return;
    }
    void (async () => {
      const nextHashes = computePayloadHashes(currentCloudPayloadRef.current);
      const prevHashes = lastSyncedHashesRef.current;
      const hasLocalDirty =
        !prevHashes ||
        prevHashes.root !== nextHashes.root ||
        prevHashes.observingLists !== nextHashes.observingLists ||
        prevHashes.observationLogs !== nextHashes.observationLogs ||
        prevHashes.challenges !== nextHashes.challenges ||
        prevHashes.asterisms !== nextHashes.asterisms;

      if (hasLocalDirty) {
        await flushCloudSync(user.uid, false);
      } else {
        await pullCloudUpdates(user);
      }
    })();
  }, [authUser, flushCloudSync, pullCloudUpdates]);

  const handleDismissAuthSyncError = useCallback(() => {
    setAuthError(null);
    setSyncError(null);
    if (syncStatus === 'error') {
      setSyncStatus(authUser ? 'saved' : 'idle');
    }
  }, [authUser, syncStatus]);

  // Automatically apply reflector inversion (상하 + 좌우 반전) when eyepiece FOV ring is shown with a reflector telescope
  const isActiveScopeReflector = useMemo(() => {
    const scopeId = equipmentLocker.activeIds.telescope;
    if (!scopeId) return false;
    const scope = equipmentLocker.items.find(
      (it) => it.id === scopeId && it.category === 'telescope'
    );
    return scope ? normalizeTelescopeOpticalType(scope.opticalType) === '반사' : false;
  }, [equipmentLocker]);

  useEffect(() => {
    const shouldApplyReflectorFlip = optics.showEyepiece && isActiveScopeReflector;
    const prevActive = prevReflectorEyepieceRef.current;
    prevReflectorEyepieceRef.current = shouldApplyReflectorFlip;

    // Do not override restored localStorage/URL flip state on initial mount
    if (prevActive === null) return;
    if (shouldApplyReflectorFlip === prevActive) return;

    if (shouldApplyReflectorFlip) {
      const cur = opticsRef.current;
      if (!cur.eyepieceFlipH || !cur.eyepieceFlipV) {
        autoReflectorFlipRestoreRef.current = {
          flipH: Boolean(cur.eyepieceFlipH),
          flipV: Boolean(cur.eyepieceFlipV),
        };
        setOptics((prev) => ({
          ...prev,
          eyepieceFlipH: true,
          eyepieceFlipV: true,
        }));
      }
    } else if (autoReflectorFlipRestoreRef.current) {
      const restore = autoReflectorFlipRestoreRef.current;
      autoReflectorFlipRestoreRef.current = null;
      setOptics((prev) => {
        if (
          Boolean(prev.eyepieceFlipH) === restore.flipH &&
          Boolean(prev.eyepieceFlipV) === restore.flipV
        ) {
          return prev;
        }
        return {
          ...prev,
          eyepieceFlipH: restore.flipH,
          eyepieceFlipV: restore.flipV,
        };
      });
    }
  }, [optics.showEyepiece, isActiveScopeReflector]);

  // Time remains completely frozen whenever playback is paused (observer.isPlaying === false).
  // Real-time 1x & time-lapse updates are handled exclusively by the playback ticker below.

  // Smooth time-lapse / real-time 1x simulation ticker when Play is active
  const isRealtimeRate = Math.abs(observer.timeRateSecPerSec) === 1;
  useEffect(() => {
    if (!observer.isPlaying) return;
    let lastTick = performance.now();
    const intervalMs = isRealtimeRate ? 250 : 50;
    const maxDtSec = isRealtimeRate ? 1.0 : 0.25;
    const id = window.setInterval(() => {
      const now = performance.now();
      const dtSec = Math.min(maxDtSec, (now - lastTick) / 1000);
      lastTick = now;
      handleChangeObserver((p) => {
        if (!p.isPlaying) return p;
        if (p.useLiveTime && p.timeRateSecPerSec === 1) {
          return {
            ...p,
            timestampMs: Date.now(),
          };
        }
        return {
          ...p,
          useLiveTime: false,
          timestampMs: p.timestampMs + dtSec * p.timeRateSecPerSec * 1000,
        };
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [observer.isPlaying, isRealtimeRate, handleChangeObserver]);

  const sessionIds = useMemo(
    () => new Set(sessionPlan.map((s) => s.id)),
    [sessionPlan]
  );

  const handleSelectCoordSystem = (nextSystem: CoordSystem) => {
    lockedHzRef.current = null;
    handleChangeView((prev) => ({ ...prev, coordSystem: nextSystem }));
    if (nextSystem === 'horizontal') {
      handleChangeObserver((prev) =>
        prev.minAltitudeDeg !== -90 ? { ...prev, minAltitudeDeg: -90 } : prev
      );
    }
    setLayers((prev) =>
      nextSystem === 'horizontal'
        ? {
            ...prev,
            showGridAltAz: true,
            showHorizon: true,
            showGridEq: false,
            showTerrain: true,
          }
        : {
            ...prev,
            showGridEq: true,
            showGridAltAz: false,
            showTerrain: false,
          }
    );
  };

  const slewingToCenterRef = useRef(false);

  const handleUnlockCenter = useCallback(() => {
    slewingToCenterRef.current = false;
    slewingToDwarfLockRef.current = false;
    if (centerLockedRef.current) {
      centerLockedRef.current = false;
      setCenterLocked(false);
    }
    if (dwarfScopeLockedRef.current) {
      dwarfScopeLockedRef.current = false;
      setDwarfScopeLocked(false);
    }
  }, []);

  const handleJumpCardinal = useCallback(
    (azDeg: number) => {
      handleUnlockCenter();
      const lstDeg = getLSTDeg(observer.timestampMs, observer.lon);
      const eq = horizontalToEquatorial(30, azDeg, lstDeg, observer.lat);
      const nextRa = ((eq.raDeg / 15) % 24 + 24) % 24;
      const nextDec = Math.max(-89.999, Math.min(89.999, eq.decDeg));
      lockedHzRef.current = {
        altDeg: 30,
        azDeg,
        ra: nextRa,
        dec: nextDec,
        lat: observer.lat,
      };
      handleChangeView((prev) => ({
        ...prev,
        ra: nextRa,
        dec: nextDec,
        fsz: 60,
      }));
    },
    [handleUnlockCenter, observer.timestampMs, observer.lon, observer.lat, handleChangeView]
  );

  const handleToggleCenterLock = useCallback(() => {
    const curSel = selectedRef.current;
    if (!curSel) {
      slewingToCenterRef.current = false;
      centerLockedRef.current = false;
      setCenterLocked(false);
      return;
    }
    if (centerLockedRef.current) {
      slewingToCenterRef.current = false;
      centerLockedRef.current = false;
      setCenterLocked(false);
      return;
    }

    // Activate center-lock tracking, deactivate selection mark, and smoothly slew to the target
    // (for planetary moons, center and lock on the host planet)
    let targetItem = curSel;
    let centerRaDeg = curSel.data.ra;
    let centerDecDeg = curSel.data.dec;
    if (curSel.kind === 'planet') {
      const obsMs = observerRef.current.useLiveTime
        ? Date.now()
        : observerRef.current.timestampMs;
      const bodies = getSolarSystemBodies(obsMs);
      const freshBody = bodies.find((b) => b.id === curSel.data.id);
      const planetData = freshBody ?? curSel.data;
      if (freshBody) {
        targetItem = { kind: 'planet', data: freshBody };
        selectedRef.current = targetItem;
        setSelected(targetItem);
      }
      const centerBody = resolveCenterTargetBody(planetData, obsMs, bodies);
      centerRaDeg = centerBody.ra;
      centerDecDeg = centerBody.dec;
    }

    setOptics((prev) =>
      prev.showSelectionMark ? { ...prev, showSelectionMark: false } : prev
    );

    if (dwarfScopeLockedRef.current) {
      slewingToDwarfLockRef.current = false;
      dwarfScopeLockedRef.current = false;
      setDwarfScopeLocked(false);
    }
    centerLockedRef.current = true;
    setCenterLocked(true);
    lockedHzRef.current = null;

    const targetFsz =
      targetItem.kind === 'dso'
        ? Math.max(2.5, Math.min(20, (targetItem.data.majAx / 60) * 6))
        : targetItem.kind === 'planet'
        ? targetItem.data.id === 'Moon' || targetItem.data.id === 'Sun'
          ? 1.8
          : targetItem.data.group === 'planet'
          ? 0.06
          : targetItem.data.group === 'moon' &&
            targetItem.data.parentId &&
            targetItem.data.parentId !== 'Earth'
          ? targetItem.data.parentId === 'Jupiter'
            ? 0.35
            : targetItem.data.parentId === 'Saturn'
            ? 0.25
            : 0.08
          : 1.5
        : targetItem.kind === 'double'
        ? Math.max(0.05, Math.min(2.5, (targetItem.data.sep / 3600) * 80))
        : 14;

    const desiredFsz = Math.min(viewRef.current.fsz, targetFsz);
    if (canvasHandleRef.current) {
      slewingToCenterRef.current = true;
      canvasHandleRef.current.smoothCenterOn(centerRaDeg, centerDecDeg, {
        targetFsz: desiredFsz,
        durationMs: 650,
        onComplete: () => {
          slewingToCenterRef.current = false;
        },
      });
    } else {
      handleChangeView((p) => ({
        ...p,
        ra: ((centerRaDeg / 15) % 24 + 24) % 24,
        dec: Math.max(-89.999, Math.min(89.999, centerDecDeg)),
        fsz: desiredFsz,
      }));
    }
  }, [handleChangeView]);

  const handleToggleSolarTrail = useCallback(
    (bodyId: string) => {
      const cur = solarTrailsRef.current;
      if (cur[bodyId] !== undefined) {
        const next = { ...cur };
        delete next[bodyId];
        solarTrailsRef.current = next;
        setSolarTrails(next);
        return;
      }

      const obs = observerRef.current;
      const startMs = obs.useLiveTime ? Date.now() : obs.timestampMs;
      const next = { ...cur, [bodyId]: startMs };
      solarTrailsRef.current = next;
      setSolarTrails(next);
      setLayers((l) => {
        const body = getSolarSystemBodies(startMs).find((b) => b.id === bodyId);
        const groupPatch: Partial<LayerSettings> =
          body?.group === 'star'
            ? { showSolarSun: true }
            : body?.group === 'planet'
            ? { showSolarPlanets: true }
            : body?.group === 'moon'
            ? { showSolarMoons: true }
            : body?.group === 'dwarf'
            ? { showSolarDwarfs: true }
            : body?.group === 'asteroid'
            ? { showSolarAsteroids: true }
            : body?.group === 'comet'
            ? { showSolarComets: true }
            : {};
        return { ...l, showSolarSystem: true, ...groupPatch };
      });

      const trail = getSolarSystemDailyTrail(bodyId, startMs, 10);
      if (trail) {
        centerLockedRef.current = false;
        setCenterLocked(false);
        lockedHzRef.current = null;
        const targetFsz = Math.max(0.05, Math.min(155, Math.max(trail.spanDeg * 1.75, 0.08)));
        handleChangeView((p) => ({
          ...p,
          ra: ((trail.centerRaDeg / 15) % 24 + 24) % 24,
          dec: Math.max(-89.5, Math.min(89.5, trail.centerDecDeg)),
          fsz: targetFsz,
        }));
      }
    },
    [handleChangeView]
  );

  const handleClearSolarTrails = useCallback(() => {
    solarTrailsRef.current = {};
    setSolarTrails({});
  }, []);

  const handleSelect = (
    item: SelectedItem | null,
    options?: {
      hideSelectionMark?: boolean;
      toggleDetailIfSame?: boolean;
      forceOpenDetail?: boolean;
    }
  ) => {
    const prev = selectedRef.current;
    const isSameTarget = Boolean(
      item && prev && prev.kind === item.kind && prev.data.id === item.data.id
    );
    if (isSameTarget && options?.toggleDetailIfSame && detailWindowOpenRef.current) {
      detailWindowOpenRef.current = false;
      setDetailWindowOpen(false);
      return;
    }

    const prevCenterKey = getSelectedCenterTargetKey(prev);
    const nextCenterKey = getSelectedCenterTargetKey(item);
    if (!item || nextCenterKey !== prevCenterKey) {
      slewingToCenterRef.current = false;
      centerLockedRef.current = false;
      setCenterLocked(false);
    }
    selectedRef.current = item;
    setSelected(item);
    if (item && options?.forceOpenDetail && !infoWindowEnabledRef.current) {
      infoWindowEnabledRef.current = true;
      setInfoWindowEnabled(true);
    }
    const shouldOpenDetail =
      Boolean(item) && (Boolean(options?.forceOpenDetail) || infoWindowEnabledRef.current);
    detailWindowOpenRef.current = shouldOpenDetail;
    setDetailWindowOpen(shouldOpenDetail);
    if (item && options?.hideSelectionMark) {
      setOptics((prevOptics) =>
        prevOptics.showSelectionMark
          ? { ...prevOptics, showSelectionMark: false }
          : prevOptics
      );
    }
  };

  const handleSetTonightList = useCallback((listId: string | null) => {
    setObservingListsState((prev) => {
      if (listId === null || prev.tonightListId === listId) {
        return {
          ...prev,
          tonightListId: null,
          tonightLinkedOverrides: {},
        };
      }
      if (!prev.lists.some((l) => l.id === listId)) return prev;
      return {
        ...prev,
        tonightListId: listId,
        tonightLinkedOverrides: {},
      };
    });
  }, []);

  const handleCreateObservingList = useCallback((rawName: string): string => {
    const newId = makeObservingListId();
    setObservingListsState((prev) => {
      const trimmed = rawName.trim();
      const fallbackName = `관측 목록 ${prev.lists.length + 1}`;
      const uniqueName = makeUniqueListName(trimmed || fallbackName, prev.lists);
      const nextList: ObservingListGroup = {
        id: newId,
        name: uniqueName,
        createdAt: Date.now(),
        entries: [],
      };
      return {
        ...prev,
        lists: [...prev.lists, nextList],
      };
    });
    return newId;
  }, []);

  const handleRenameObservingList = useCallback((listId: string, rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    setObservingListsState((prev) => ({
      ...prev,
      lists: prev.lists.map((l) => (l.id === listId ? { ...l, name: trimmed } : l)),
    }));
  }, []);

  const handleReorderObservingLists = useCallback((fromId: string, toId: string) => {
    setObservingListsState((prev) => ({
      ...prev,
      lists: reorderItemsById(prev.lists, fromId, toId),
    }));
  }, []);

  const handleReorderObservingListEntries = useCallback(
    (listId: string, fromId: string, toId: string) => {
      setObservingListsState((prev) => ({
        ...prev,
        lists: prev.lists.map((l) =>
          l.id === listId ? { ...l, entries: reorderItemsById(l.entries, fromId, toId) } : l
        ),
      }));
    },
    []
  );

  const handleReorderTonightEntries = useCallback((fromId: string, toId: string) => {
    if (fromId === toId) return;
    setObservingListsState((prev) => {
      const manual = prev.tonightEntries;
      const manualIds = new Set(manual.map((e) => e.id));
      const linkedList = prev.tonightListId
        ? prev.lists.find((l) => l.id === prev.tonightListId) ?? null
        : null;
      const overrides = prev.tonightLinkedOverrides ?? {};
      const allIds: string[] = [...manual.map((e) => e.id)];
      if (linkedList) {
        for (const e of linkedList.entries) {
          if (manualIds.has(e.id) || overrides[e.id]?.excluded) continue;
          allIds.push(e.id);
        }
      }
      const existingOrder = prev.tonightOrder ?? [];
      const rank = new Map<string, number>();
      existingOrder.forEach((id, i) => rank.set(id, i));
      const currentOrder = [...allIds].sort((a, b) => {
        const ra = rank.has(a) ? rank.get(a)! : Number.MAX_SAFE_INTEGER;
        const rb = rank.has(b) ? rank.get(b)! : Number.MAX_SAFE_INTEGER;
        return ra - rb;
      });
      const fromIdx = currentOrder.indexOf(fromId);
      const toIdx = currentOrder.indexOf(toId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const nextOrder = [...currentOrder];
      const [moved] = nextOrder.splice(fromIdx, 1);
      nextOrder.splice(toIdx, 0, moved);
      return {
        ...prev,
        tonightOrder: nextOrder,
      };
    });
  }, []);

  const observingListsStateRef = useRef<ObservingListsState>(observingListsState);
  observingListsStateRef.current = observingListsState;

  const handleDeleteObservingList = useCallback(
    async (listId: string): Promise<boolean> => {
      const target = observingListsStateRef.current.lists.find((l) => l.id === listId);
      if (!target) return false;
      const ok = await requestConfirm({
        title: '관측목록 삭제 확인',
        message: `‘${target.name}’ 관측목록(${target.entries.length}개 대상)을 삭제하시겠습니까?`,
        detail:
          observingListsStateRef.current.tonightListId === listId
            ? '현재 오늘 밤 관측목록으로 연동된 목록입니다. 삭제 시 연동도 함께 해제됩니다.'
            : '삭제한 관측목록은 되돌릴 수 없습니다.',
        confirmLabel: '삭제',
      });
      if (!ok) return false;
      setObservingListsState((prev) => {
        const remaining = prev.lists.filter((l) => l.id !== listId);
        const wasTonight = prev.tonightListId === listId;
        return {
          ...prev,
          lists: remaining,
          tonightListId: wasTonight ? null : prev.tonightListId,
          tonightLinkedOverrides: wasTonight ? {} : prev.tonightLinkedOverrides,
        };
      });
      return true;
    },
    [requestConfirm]
  );

  const handleToggleSessionItem = useCallback(
    (item: SelectedItem, targetListId?: string) => {
      setObservingListsState((prev) => {
        // Tonight's own session: NEVER mutates managed lists in 목록관리
        if (!targetListId || targetListId === '__tonight__') {
          const itemId = item.data.id;
          const inManual = prev.tonightEntries.some((e) => e.id === itemId);
          const linkedList = prev.tonightListId
            ? prev.lists.find((l) => l.id === prev.tonightListId) ?? null
            : null;
          const inLinked = Boolean(linkedList?.entries.some((e) => e.id === itemId));
          const overrides = prev.tonightLinkedOverrides ?? {};
          const isExcluded = Boolean(overrides[itemId]?.excluded);

          if (inManual) {
            const nextManual = prev.tonightEntries.filter((e) => e.id !== itemId);
            const nextOverrides = inLinked
              ? { ...overrides, [itemId]: { ...overrides[itemId], excluded: true } }
              : overrides;
            return {
              ...prev,
              tonightEntries: nextManual,
              tonightLinkedOverrides: nextOverrides,
            };
          }

          if (inLinked && !isExcluded) {
            return {
              ...prev,
              tonightLinkedOverrides: {
                ...overrides,
                [itemId]: { ...overrides[itemId], excluded: true },
              },
            };
          }

          const nextOverrides = { ...overrides };
          if (nextOverrides[itemId]?.excluded) {
            delete nextOverrides[itemId];
          }
          return {
            ...prev,
            tonightEntries: [
              ...prev.tonightEntries,
              {
                id: itemId,
                kind: item.kind,
                addedAt: Date.now(),
                observed: false,
                notes: '',
              },
            ],
            tonightLinkedOverrides: nextOverrides,
          };
        }

        // Explicit managed list edit (목록관리 or selected target list in 천체 정보)
        return {
          ...prev,
          lists: prev.lists.map((l) => {
            if (l.id !== targetListId) return l;
            const exists = l.entries.some((e) => e.id === item.data.id);
            const nextEntries = exists
              ? l.entries.filter((e) => e.id !== item.data.id)
              : [
                  ...l.entries,
                  {
                    id: item.data.id,
                    kind: item.kind,
                    addedAt: Date.now(),
                    observed: false,
                    notes: '',
                  },
                ];
            return { ...l, entries: nextEntries };
          }),
        };
      });
    },
    []
  );

  const handleToggleObserved = useCallback((id: string, targetListId?: string) => {
    setObservingListsState((prev) => {
      if (!targetListId || targetListId === '__tonight__') {
        const inManual = prev.tonightEntries.some((e) => e.id === id);
        if (inManual) {
          return {
            ...prev,
            tonightEntries: prev.tonightEntries.map((e) =>
              e.id === id ? { ...e, observed: !e.observed } : e
            ),
          };
        }
        const linkedList = prev.tonightListId
          ? prev.lists.find((l) => l.id === prev.tonightListId) ?? null
          : null;
        const linkedEntry = linkedList?.entries.find((e) => e.id === id);
        if (!linkedEntry) return prev;
        const overrides = prev.tonightLinkedOverrides ?? {};
        const currentObserved =
          overrides[id]?.observed !== undefined ? overrides[id].observed : linkedEntry.observed;
        return {
          ...prev,
          tonightLinkedOverrides: {
            ...overrides,
            [id]: { ...overrides[id], observed: !currentObserved },
          },
        };
      }

      return {
        ...prev,
        lists: prev.lists.map((l) =>
          l.id === targetListId
            ? {
                ...l,
                entries: l.entries.map((e) =>
                  e.id === id ? { ...e, observed: !e.observed } : e
                ),
              }
            : l
        ),
      };
    });
  }, []);

  useEffect(() => {
    saveObservationLogStore(observationLogStore);
  }, [observationLogStore]);

  const syncObservedToSessionLists = useCallback((objectId: string, observed: boolean) => {
    setObservingListsState((prev) => {
      let changed = false;
      const nextTonightEntries = prev.tonightEntries.map((e) => {
        if (e.id === objectId && e.observed !== observed) {
          changed = true;
          return { ...e, observed };
        }
        return e;
      });
      const nextLists = prev.lists.map((l) => {
        let listChanged = false;
        const entries = l.entries.map((e) => {
          if (e.id === objectId && e.observed !== observed) {
            listChanged = true;
            changed = true;
            return { ...e, observed };
          }
          return e;
        });
        return listChanged ? { ...l, entries } : l;
      });
      const overrides = prev.tonightLinkedOverrides ?? {};
      let nextOverrides = overrides;
      const linkedList = prev.tonightListId
        ? prev.lists.find((l) => l.id === prev.tonightListId) ?? null
        : null;
      if (linkedList?.entries.some((e) => e.id === objectId)) {
        if (overrides[objectId]?.observed !== observed) {
          changed = true;
          nextOverrides = {
            ...overrides,
            [objectId]: { ...overrides[objectId], observed },
          };
        }
      }
      if (!changed) return prev;
      return {
        ...prev,
        tonightEntries: nextTonightEntries,
        lists: nextLists,
        tonightLinkedOverrides: nextOverrides,
      };
    });
  }, []);

  const handleToggleObjectObserved = useCallback(
    (
      meta: {
        objectId: string;
        objectKind: 'star' | 'dso' | 'planet' | 'double';
        objectName: string;
        constellation?: string;
        raDeg: number;
        decDeg: number;
      },
      forceObserved?: boolean
    ) => {
      const now = Date.now();
      let nextObserved = true;
      setObservationLogStore((prev) => {
        const current = prev.observedMap[meta.objectId]?.observed;
        const hasLogs = prev.logs.some((l) => l.objectId === meta.objectId);
        const resolvedCurrent = current !== undefined ? current : hasLogs;
        nextObserved = forceObserved !== undefined ? forceObserved : !resolvedCurrent;
        return {
          ...prev,
          observedMap: {
            ...prev.observedMap,
            [meta.objectId]: {
              objectId: meta.objectId,
              objectKind: meta.objectKind,
              objectName: meta.objectName,
              constellation: meta.constellation,
              raDeg: meta.raDeg,
              decDeg: meta.decDeg,
              observed: nextObserved,
              updatedAt: now,
            },
          },
        };
      });
      syncObservedToSessionLists(meta.objectId, nextObserved);
    },
    [syncObservedToSessionLists]
  );

  const handleSaveObservationLog = useCallback(
    (entry: ObservationLogEntry) => {
      setObservationLogStore((prev) => {
        const exists = prev.logs.some((l) => l.id === entry.id);
        const nextLogs = (
          exists ? prev.logs.map((l) => (l.id === entry.id ? entry : l)) : [entry, ...prev.logs]
        ).sort((a, b) => b.observedAt - a.observedAt);
        return {
          observedMap: {
            ...prev.observedMap,
            [entry.objectId]: {
              objectId: entry.objectId,
              objectKind: entry.objectKind,
              objectName: entry.objectName,
              constellation: entry.constellation,
              raDeg: entry.raDeg,
              decDeg: entry.decDeg,
              observed: true,
              updatedAt: entry.updatedAt,
            },
          },
          logs: nextLogs,
        };
      });
      syncObservedToSessionLists(entry.objectId, true);
    },
    [syncObservedToSessionLists]
  );

  const handleDeleteObservationLog = useCallback(
    async (logId: string): Promise<boolean> => {
      const target = observationLogStoreRef.current.logs.find((l) => l.id === logId);
      if (!target) return false;
      const ok = await requestConfirm({
        title: '관측기록 삭제 확인',
        message: `‘${target.objectName}’ (${formatObservationDateTime(target.observedAt)}) 관측기록을 삭제하시겠습니까?`,
        detail: '삭제한 관측기록은 복구할 수 없습니다.',
        confirmLabel: '삭제',
      });
      if (!ok) return false;
      setObservationLogStore((prev) => ({
        ...prev,
        logs: prev.logs.filter((l) => l.id !== logId),
      }));
      return true;
    },
    [requestConfirm]
  );

  const handleImportObservationLogs = useCallback((incoming: ObservationLogStoreState) => {
    const res = mergeObservationLogStores(observationLogStoreRef.current, incoming);
    observationLogStoreRef.current = res.merged;
    setObservationLogStore(res.merged);
    return { addedLogs: res.addedLogs, updatedLogs: res.updatedLogs };
  }, []);

  const handleFocusObservationTarget = useCallback(
    (target: {
      objectId: string;
      objectKind: 'star' | 'dso' | 'planet' | 'double';
      raDeg: number;
      decDeg: number;
    }) => {
      const snap = getCatalogSnapshot();
      let found: SelectedItem | null = null;
      if (target.objectKind === 'dso') {
        const d =
          snap.dsosBright.find((x) => x.id === target.objectId) ??
          snap.darkNebulae.find((x) => x.id === target.objectId) ??
          snap.dsosDeep.find((x) => x.id === target.objectId) ??
          snap.caldwell.find((x) => x.id === target.objectId) ??
          snap.dsosExtra.find((x) => x.id === target.objectId) ??
          snap.dsosGalaxies.find((x) => x.id === target.objectId);
        if (d) found = { kind: 'dso', data: d };
      } else if (target.objectKind === 'planet') {
        const bodies = getSolarSystemBodies(observer.useLiveTime ? Date.now() : observer.timestampMs);
        const p = bodies.find((x) => x.id === target.objectId);
        if (p) found = { kind: 'planet', data: p };
      } else if (target.objectKind === 'double') {
        const dbl = snap.doubleStars.find((x) => x.id === target.objectId);
        if (dbl) found = { kind: 'double', data: dbl };
      } else {
        let st =
          snap.brightStars.find((x) => x.id === target.objectId) ??
          snap.deepStars.find((x) => x.id === target.objectId) ??
          findLocalStarById(target.objectId) ??
          snap.gaiaStars.find((x) => x.id === target.objectId);
        if (!st) {
          for (const tile of snap.ultraStarTiles.values()) {
            const hit = tile.find((x) => x.id === target.objectId);
            if (hit) {
              st = hit;
              break;
            }
          }
        }
        if (st) found = { kind: 'star', data: st };
      }

      detailWindowOpenRef.current = false;
      setDetailWindowOpen(false);
      if (found) {
        selectedRef.current = found;
        setSelected(found);
      }

      const obsMs = observer.useLiveTime ? Date.now() : observer.timestampMs;
      const centerCoords = found
        ? resolveSelectedCenterCoords(found, obsMs)
        : { ra: target.raDeg, dec: target.decDeg };
      const raDeg = centerCoords.ra;
      const decDeg = centerCoords.dec;
      const targetFsz =
        target.objectKind === 'planet'
          ? 0.08
          : target.objectKind === 'double'
          ? 1.5
          : target.objectKind === 'dso'
          ? 10
          : 16;

      if (canvasHandleRef.current) {
        canvasHandleRef.current.smoothCenterOn(raDeg, decDeg, {
          targetFsz,
          durationMs: 750,
          arcZoomOut: true,
        });
      } else {
        setView((p) => ({
          ...p,
          ra: ((raDeg / 15) % 24 + 24) % 24,
          dec: decDeg,
          fsz: targetFsz,
        }));
      }
    },
    [observer.timestampMs, observer.useLiveTime]
  );

  const handleUpdateNotes = useCallback(
    (id: string, notes: string, targetListId?: string) => {
      setObservingListsState((prev) => {
        if (!targetListId || targetListId === '__tonight__') {
          const inManual = prev.tonightEntries.some((e) => e.id === id);
          if (inManual) {
            return {
              ...prev,
              tonightEntries: prev.tonightEntries.map((e) =>
                e.id === id ? { ...e, notes } : e
              ),
            };
          }
          const linkedList = prev.tonightListId
            ? prev.lists.find((l) => l.id === prev.tonightListId) ?? null
            : null;
          const linkedEntry = linkedList?.entries.find((e) => e.id === id);
          if (!linkedEntry) return prev;
          const overrides = prev.tonightLinkedOverrides ?? {};
          return {
            ...prev,
            tonightLinkedOverrides: {
              ...overrides,
              [id]: { ...overrides[id], notes },
            },
          };
        }

        return {
          ...prev,
          lists: prev.lists.map((l) => {
            if (l.id !== targetListId) return l;
            if (!l.entries.some((e) => e.id === id)) return l;
            return {
              ...l,
              entries: l.entries.map((e) => (e.id === id ? { ...e, notes } : e)),
            };
          }),
        };
      });
    },
    []
  );

  const handleAddRecommendedTonight = useCallback((items: SelectedItem[]) => {
    setObservingListsState((prev) => {
      const linkedList = prev.tonightListId
        ? prev.lists.find((l) => l.id === prev.tonightListId) ?? null
        : null;
      const overrides = prev.tonightLinkedOverrides ?? {};
      const visibleIds = new Set<string>(prev.tonightEntries.map((e) => e.id));
      if (linkedList) {
        for (const e of linkedList.entries) {
          if (!overrides[e.id]?.excluded) visibleIds.add(e.id);
        }
      }
      const additions: ObservingSessionEntry[] = items
        .filter((it) => !visibleIds.has(it.data.id))
        .map((it) => ({
          id: it.data.id,
          kind: it.kind,
          addedAt: Date.now(),
          observed: false,
          notes: '',
        }));
      if (additions.length === 0) return prev;
      return {
        ...prev,
        tonightEntries: [...prev.tonightEntries, ...additions],
      };
    });
  }, []);

  const resolveSensorActiveIds = (locker: EquipmentLockerState) => {
    if (locker.sensorActiveIds !== undefined) {
      return locker.sensorActiveIds;
    }
    return {
      ...(locker.activeIds.telescope ? { telescope: locker.activeIds.telescope } : {}),
      ...(locker.activeIds.barlow ? { barlow: locker.activeIds.barlow } : {}),
    };
  };

  const applyEquipmentToOptics = useCallback(
    (
      nextLocker: EquipmentLockerState,
      triggeredCat?: EquipmentCategory,
      scopeTarget: 'eyepiece' | 'sensor' | 'all' = 'all',
      autoShowOverlay: boolean = false
    ) => {
      const byId = new Map(nextLocker.items.map((it) => [it.id, it]));
      const sensorIds = resolveSensorActiveIds(nextLocker);

      // Eyepiece optical train (completely independent from sensor train)
      const epScope = nextLocker.activeIds.telescope
        ? byId.get(nextLocker.activeIds.telescope)
        : undefined;
      const eyepiece = nextLocker.activeIds.eyepiece
        ? byId.get(nextLocker.activeIds.eyepiece)
        : undefined;
      const epBarlow = nextLocker.activeIds.barlow
        ? byId.get(nextLocker.activeIds.barlow)
        : undefined;

      // Finder optical train
      const finders = nextLocker.items.filter((it) => it.category === 'finder');
      const activeFinder =
        (nextLocker.activeIds.finder ? byId.get(nextLocker.activeIds.finder) : undefined) ??
        finders[0];

      // Camera sensor optical train (completely independent telescope & reducer/barlow)
      const sensorScope = sensorIds.telescope ? byId.get(sensorIds.telescope) : undefined;
      const sensorBarlow = sensorIds.barlow ? byId.get(sensorIds.barlow) : undefined;
      const camera = nextLocker.activeIds.camera
        ? byId.get(nextLocker.activeIds.camera)
        : undefined;

      const epFactor = epBarlow?.factor && epBarlow.factor > 0 ? epBarlow.factor : 1;
      const sensorFactor =
        sensorBarlow?.factor && sensorBarlow.factor > 0 ? sensorBarlow.factor : 1;

      const updateEyepiece = scopeTarget === 'eyepiece' || scopeTarget === 'all';
      const updateSensor = scopeTarget === 'sensor' || scopeTarget === 'all';
      const updateFinder = scopeTarget === 'all' || triggeredCat === 'finder';

      setOptics((prev) => {
        const next: OpticsSettings = { ...prev };

        // 1. Update Eyepiece FOV only when eyepiece scope is targeted
        if (updateEyepiece) {
          const epBaseFl =
            epScope?.focalLengthMm && epScope.focalLengthMm > 0
              ? epScope.focalLengthMm
              : prev.telescopeFocalLengthMm;
          const epEffFl = Math.max(30, epBaseFl * epFactor);
          const epFl =
            eyepiece?.focalLengthMm && eyepiece.focalLengthMm > 0
              ? eyepiece.focalLengthMm
              : prev.eyepieceFocalLengthMm;
          const epAfov =
            eyepiece?.afovDeg && eyepiece.afovDeg > 0 ? eyepiece.afovDeg : prev.eyepieceAfovDeg;
          const mag = epEffFl / Math.max(1, epFl);
          const tfov = Math.max(0.05, Math.min(20, epAfov / mag));

          const shouldShowEyepiece = autoShowOverlay
            ? triggeredCat === 'eyepiece'
              ? Boolean(eyepiece)
              : (triggeredCat === 'telescope' || triggeredCat === 'barlow') && Boolean(eyepiece)
              ? true
              : prev.showEyepiece
            : prev.showEyepiece;

          const labelParts = [
            eyepiece?.name || prev.eyepieceLabel,
            epBarlow?.factor && epBarlow.factor !== 1 ? `${epBarlow.factor}×` : '',
          ].filter(Boolean);

          next.eyepieceInputMode = prev.eyepieceInputMode === 'equipment' ? 'equipment' : 'calc';
          next.telescopeFocalLengthMm = Math.round(epEffFl);
          next.eyepieceFocalLengthMm = epFl;
          next.eyepieceAfovDeg = epAfov;
          next.eyepieceFovDeg = Number(tfov.toFixed(2));
          next.eyepieceLabel = eyepiece ? labelParts.join(' · ') : prev.eyepieceLabel;
          next.showEyepiece = shouldShowEyepiece;
        }

        // 2. Update Finder FOV only when finder/all is targeted
        if (updateFinder) {
          const shouldShowFinder = autoShowOverlay
            ? triggeredCat === 'finder'
              ? Boolean(nextLocker.activeIds.finder)
              : prev.showFinder7x50
            : prev.showFinder7x50;
          next.finderFovDeg =
            activeFinder?.fovDeg && activeFinder.fovDeg > 0 ? activeFinder.fovDeg : 7.0;
          next.finderLabel = activeFinder?.name?.trim() || '7×50 파인더';
          next.finderColor = activeFinder?.finderColor;
          next.finderCrosshair = Boolean(activeFinder?.finderCrosshair);
          next.showFinder7x50 = shouldShowFinder;
        }

        // 3. Update Camera Sensor FOV only when sensor scope is targeted
        if (updateSensor) {
          let sensorW = prev.sensorWidthDeg;
          let sensorH = prev.sensorHeightDeg;
          const isSmartCam = Boolean(
            camera?.isSmartTelescope && camera.focalLengthMm && camera.focalLengthMm > 0
          );
          const sensorEffFl = isSmartCam
            ? camera!.focalLengthMm!
            : sensorScope?.focalLengthMm && sensorScope.focalLengthMm > 0
            ? Math.max(30, sensorScope.focalLengthMm * sensorFactor)
            : null;
          if (camera?.sensorWidthMm && camera?.sensorHeightMm && sensorEffFl) {
            sensorW = Number(
              Math.max(
                0.05,
                Math.min(45, 2 * Math.atan(camera.sensorWidthMm / (2 * sensorEffFl)) * RAD2DEG)
              ).toFixed(2)
            );
            sensorH = Number(
              Math.max(
                0.05,
                Math.min(45, 2 * Math.atan(camera.sensorHeightMm / (2 * sensorEffFl)) * RAD2DEG)
              ).toFixed(2)
            );
          }

          const shouldShowSensor = autoShowOverlay
            ? triggeredCat === 'camera'
              ? Boolean(camera)
              : (triggeredCat === 'telescope' || triggeredCat === 'barlow') && Boolean(camera)
              ? true
              : prev.showSensorBox
            : prev.showSensorBox;

          const canRotateSensor = camera ? isSmartTelescopeRotatable(camera) : true;
          const canMosaicSensor = camera ? isSmartTelescopeMosaicSupported(camera) : false;
          const mosaicMaxScale = camera ? getSmartTelescopeMosaicMaxScale(camera) : 2.0;
          const nextMosaicScaleW = canMosaicSensor
            ? Math.max(1.0, Math.min(mosaicMaxScale, prev.sensorMosaicScaleW ?? 1.0))
            : 1.0;
          const nextMosaicScaleH = canMosaicSensor
            ? Math.max(1.0, Math.min(mosaicMaxScale, prev.sensorMosaicScaleH ?? 1.0))
            : 1.0;
          const sensorEquipLabel = camera
            ? camera.isSmartTelescope
              ? camera.name
              : [sensorScope?.name, sensorBarlow?.name, camera.name].filter(Boolean).join(' + ')
            : sensorScope
            ? [sensorScope.name, sensorBarlow?.name].filter(Boolean).join(' + ')
            : prev.sensorEquipmentLabel;

          next.sensorWidthDeg = sensorW;
          next.sensorHeightDeg = sensorH;
          next.sensorEquipmentLabel = sensorEquipLabel;
          next.sensorRotationLocked = !canRotateSensor;
          next.sensorRotationDeg = canRotateSensor ? prev.sensorRotationDeg : 0;
          next.sensorMosaicSupported = canMosaicSensor;
          next.sensorMosaicMaxScale = mosaicMaxScale;
          next.sensorMosaicScaleW = nextMosaicScaleW;
          next.sensorMosaicScaleH = nextMosaicScaleH;
          next.showSensorBox = shouldShowSensor;
        }

        return next;
      });
    },
    []
  );

  // Active photographic equipment name used in sensor FOV PNG filenames
  const activeSensorEquipmentName = useMemo(() => {
    if (optics.sensorEquipmentLabel && optics.sensorEquipmentLabel.trim()) {
      return optics.sensorEquipmentLabel.trim();
    }
    const cam = equipmentLocker.activeIds.camera
      ? equipmentLocker.items.find(
          (it) => it.id === equipmentLocker.activeIds.camera && it.category === 'camera'
        )
      : undefined;
    if (cam) {
      if (cam.isSmartTelescope) return cam.name;
      const sensorIds = resolveSensorActiveIds(equipmentLocker);
      const scope = sensorIds.telescope
        ? equipmentLocker.items.find(
            (it) => it.id === sensorIds.telescope && it.category === 'telescope'
          )
        : undefined;
      const barlow = sensorIds.barlow
        ? equipmentLocker.items.find(
            (it) => it.id === sensorIds.barlow && it.category === 'barlow'
          )
        : undefined;
      return [scope?.name, barlow?.name, cam.name].filter(Boolean).join(' + ');
    }
    const matchedSmart = SMART_TELESCOPE_PRESETS.find((sp) => {
      if (!sp.focalLengthMm || !sp.sensorWidthMm || !sp.sensorHeightMm) return false;
      const w = 2 * Math.atan(sp.sensorWidthMm / (2 * sp.focalLengthMm)) * RAD2DEG;
      const h = 2 * Math.atan(sp.sensorHeightMm / (2 * sp.focalLengthMm)) * RAD2DEG;
      return (
        Math.abs(optics.sensorWidthDeg - w) < 0.03 &&
        Math.abs(optics.sensorHeightDeg - h) < 0.03
      );
    });
    if (matchedSmart) return matchedSmart.name;
    return `FOV_${optics.sensorWidthDeg.toFixed(2)}x${optics.sensorHeightDeg.toFixed(2)}`;
  }, [
    optics.sensorEquipmentLabel,
    optics.sensorWidthDeg,
    optics.sensorHeightDeg,
    equipmentLocker,
  ]);

  // Keep sensor rotation locked at 0° when a non-rotatable smart telescope is active (including restored localStorage state)
  useEffect(() => {
    const cam = equipmentLocker.activeIds.camera
      ? equipmentLocker.items.find(
          (it) => it.id === equipmentLocker.activeIds.camera && it.category === 'camera'
        )
      : undefined;
    if (
      cam?.isSmartTelescope &&
      !isSmartTelescopeRotatable(cam) &&
      (!optics.sensorEquipmentLabel || optics.sensorEquipmentLabel === cam.name)
    ) {
      if (!optics.sensorRotationLocked || optics.sensorRotationDeg !== 0) {
        setOptics((prev) => ({
          ...prev,
          sensorRotationLocked: true,
          sensorRotationDeg: 0,
        }));
      }
    }
  }, [
    equipmentLocker,
    optics.sensorEquipmentLabel,
    optics.sensorRotationLocked,
    optics.sensorRotationDeg,
  ]);

  // Keep finder FOV ring synced when equipmentLocker finder selection/properties change
  const lastSyncedEquipmentFinderSigRef = useRef<string | null>(null);
  useEffect(() => {
    const finders = equipmentLocker.items.filter((it) => it.category === 'finder');
    const resolved =
      (equipmentLocker.activeIds.finder
        ? finders.find((f) => f.id === equipmentLocker.activeIds.finder)
        : undefined) ?? finders[0];
    const nextFov = resolved?.fovDeg && resolved.fovDeg > 0 ? resolved.fovDeg : 7.0;
    const nextLabel = resolved?.name?.trim() || '7×50 파인더';
    const nextColor = resolved?.finderColor;
    const nextCrosshair = Boolean(resolved?.finderCrosshair);
    const sig = `${resolved?.id ?? 'default'}|${nextFov}|${nextLabel}|${nextColor ?? ''}|${nextCrosshair}`;
    if (lastSyncedEquipmentFinderSigRef.current === null) {
      // On mount, sync FOV/label/crosshair and apply locker finderColor only if optics.finderColor isn't already customized
      lastSyncedEquipmentFinderSigRef.current = sig;
      setOptics((prev) => {
        const effColor = prev.finderColor ?? nextColor;
        if (
          prev.finderFovDeg === nextFov &&
          prev.finderLabel === nextLabel &&
          prev.finderColor === effColor &&
          Boolean(prev.finderCrosshair) === nextCrosshair
        ) {
          return prev;
        }
        return {
          ...prev,
          finderFovDeg: nextFov,
          finderLabel: nextLabel,
          finderColor: effColor,
          finderCrosshair: nextCrosshair,
        };
      });
      return;
    }
    if (lastSyncedEquipmentFinderSigRef.current === sig) return;
    lastSyncedEquipmentFinderSigRef.current = sig;
    setOptics((prev) => ({
      ...prev,
      finderFovDeg: nextFov,
      finderLabel: nextLabel,
      finderColor: nextColor ?? prev.finderColor,
      finderCrosshair: nextCrosshair,
    }));
  }, [equipmentLocker]);

  const handleAddOrUpdateEquipment = useCallback(
    (item: EquipmentItem) => {
      setEquipmentLocker((prev) => {
        const exists = prev.items.some((it) => it.id === item.id);
        const items = exists
          ? prev.items.map((it) => (it.id === item.id ? item : it))
          : [...prev.items, item];
        const activeIds =
          !exists && item.category === 'finder' && !prev.activeIds.finder
            ? { ...prev.activeIds, finder: item.id }
            : prev.activeIds;
        const sensorActiveIds = resolveSensorActiveIds(prev);
        const next: EquipmentLockerState = {
          items,
          activeIds,
          sensorActiveIds,
        };
        const activeInEyepiece =
          prev.activeIds[item.category] === item.id && item.category !== 'camera';
        const activeInSensor =
          (item.category === 'camera' && prev.activeIds.camera === item.id) ||
          (item.category === 'telescope' && sensorActiveIds.telescope === item.id) ||
          (item.category === 'barlow' && sensorActiveIds.barlow === item.id);
        if (activeInEyepiece && activeInSensor) {
          applyEquipmentToOptics(next, undefined, 'all');
        } else if (activeInEyepiece) {
          applyEquipmentToOptics(next, item.category === 'finder' ? 'finder' : undefined, item.category === 'finder' ? 'all' : 'eyepiece');
        } else if (activeInSensor) {
          applyEquipmentToOptics(next, undefined, 'sensor');
        }
        return next;
      });
    },
    [applyEquipmentToOptics]
  );

  const equipmentLockerRef = useRef<EquipmentLockerState>(equipmentLocker);
  equipmentLockerRef.current = equipmentLocker;

  const handleDeleteEquipment = useCallback(
    async (id: string): Promise<boolean> => {
      const target = equipmentLockerRef.current.items.find((it) => it.id === id);
      if (!target) return false;
      const curSensorIds = resolveSensorActiveIds(equipmentLockerRef.current);
      const isActiveAnywhere =
        equipmentLockerRef.current.activeIds[target.category] === id ||
        (target.category === 'telescope' && curSensorIds.telescope === id) ||
        (target.category === 'barlow' && curSensorIds.barlow === id);
      const ok = await requestConfirm({
        title: '장비 삭제 확인',
        message: `‘${target.name}’ 장비를 보유 장비 목록에서 삭제하시겠습니까?`,
        detail: isActiveAnywhere
          ? '현재 활성화된 장비입니다. 삭제 시 광학계 선택이 해제됩니다.'
          : undefined,
        confirmLabel: '삭제',
      });
      if (!ok) return false;
      setEquipmentLocker((prev) => {
        const curTarget = prev.items.find((it) => it.id === id);
        const items = prev.items.filter((it) => it.id !== id);
        const activeIds = { ...prev.activeIds };
        const sensorActiveIds = { ...resolveSensorActiveIds(prev) };
        const wasInMain = Boolean(curTarget && activeIds[curTarget.category] === id);
        const wasInSensor = Boolean(
          curTarget &&
            ((curTarget.category === 'camera' && activeIds.camera === id) ||
              (curTarget.category === 'telescope' && sensorActiveIds.telescope === id) ||
              (curTarget.category === 'barlow' && sensorActiveIds.barlow === id))
        );
        if (curTarget && activeIds[curTarget.category] === id) {
          delete activeIds[curTarget.category];
        }
        if (curTarget?.category === 'telescope' && sensorActiveIds.telescope === id) {
          delete sensorActiveIds.telescope;
        }
        if (curTarget?.category === 'barlow' && sensorActiveIds.barlow === id) {
          delete sensorActiveIds.barlow;
        }
        const next: EquipmentLockerState = { items, activeIds, sensorActiveIds };
        if (curTarget && (wasInMain || wasInSensor)) {
          const scopeTarget: 'eyepiece' | 'sensor' | 'all' =
            wasInMain && wasInSensor
              ? 'all'
              : wasInSensor && curTarget.category !== 'finder'
              ? 'sensor'
              : curTarget.category === 'finder'
              ? 'all'
              : 'eyepiece';
          applyEquipmentToOptics(next, curTarget.category, scopeTarget);
        }
        return next;
      });
      return true;
    },
    [applyEquipmentToOptics, requestConfirm]
  );

  const handleToggleActiveEquipment = useCallback(
    (category: EquipmentCategory, id: string) => {
      setEquipmentLocker((prev) => {
        const activeIds = { ...prev.activeIds };
        const sensorActiveIds = { ...resolveSensorActiveIds(prev) };
        if (activeIds[category] === id) {
          delete activeIds[category];
        } else {
          activeIds[category] = id;
        }
        const next: EquipmentLockerState = { ...prev, activeIds, sensorActiveIds };
        const scopeTarget: 'eyepiece' | 'sensor' | 'all' =
          category === 'camera'
            ? 'sensor'
            : category === 'finder'
            ? 'all'
            : 'eyepiece';
        applyEquipmentToOptics(next, category, scopeTarget);
        return next;
      });
    },
    [applyEquipmentToOptics]
  );

  const handleSelectActiveEquipment = useCallback(
    (
      category: EquipmentCategory,
      id: string | null,
      scopeTarget?: 'eyepiece' | 'sensor'
    ) => {
      setEquipmentLocker((prev) => {
        const currentSensorIds = { ...resolveSensorActiveIds(prev) };
        if (scopeTarget === 'sensor' && (category === 'telescope' || category === 'barlow')) {
          if (!id) {
            delete currentSensorIds[category];
          } else {
            currentSensorIds[category] = id;
          }
          const next: EquipmentLockerState = {
            ...prev,
            sensorActiveIds: currentSensorIds,
          };
          applyEquipmentToOptics(next, category, 'sensor', true);
          return next;
        }

        const activeIds = { ...prev.activeIds };
        if (!id) {
          delete activeIds[category];
        } else {
          activeIds[category] = id;
        }
        const next: EquipmentLockerState = {
          ...prev,
          activeIds,
          sensorActiveIds: currentSensorIds,
        };
        const resolvedScope: 'eyepiece' | 'sensor' | 'all' =
          scopeTarget ??
          (category === 'camera'
            ? 'sensor'
            : category === 'eyepiece'
            ? 'eyepiece'
            : category === 'finder'
            ? 'all'
            : 'eyepiece');
        applyEquipmentToOptics(next, category, resolvedScope, true);
        return next;
      });
    },
    [applyEquipmentToOptics]
  );

  const handleImportEquipmentLocker = useCallback(
    (imported: EquipmentLockerState) => {
      const normalized: EquipmentLockerState = {
        ...imported,
        sensorActiveIds: resolveSensorActiveIds(imported),
      };
      setEquipmentLocker(normalized);
      applyEquipmentToOptics(normalized, undefined, 'all');
    },
    [applyEquipmentToOptics]
  );

  const handleImportSkylistSession = useCallback(
    async (
      fileText: string,
      options?: { fileName?: string; targetListId?: string; makeTonight?: boolean }
    ) => {
      await Promise.all([
        ensureCoreCatalogs(),
        ensureDeepDsos(),
        ensureDeepStars(),
        ensureDoubleStars(),
      ]);
      const parsed = parseSkylistObjects(fileText);
      const snap = getCatalogSnapshot();
      const obsMs = observerRef.current.useLiveTime
        ? Date.now()
        : observerRef.current.timestampMs;
      const resolved = resolveSkylistObjects(parsed, snap, obsMs);

      const prevState = observingListsRef.current;

      if (resolved.totalCount === 0) {
        return {
          matchedCount: 0,
          addedCount: 0,
          totalCount: 0,
          unmatchedNames: [],
          listName: '',
          createdNewList: false,
        };
      }

      // Case 1: Importing into an existing pre-created / selected list category
      if (options?.targetListId) {
        const targetList = prevState.lists.find((l) => l.id === options.targetListId);
        if (targetList) {
          const existingMap = new Map(targetList.entries.map((e) => [e.id, e]));
          const nextEntries = [...targetList.entries];
          let addedCount = 0;
          for (const entry of resolved.entries) {
            const existing = existingMap.get(entry.id);
            if (!existing) {
              nextEntries.push(entry);
              existingMap.set(entry.id, entry);
              addedCount++;
            } else {
              const idx = nextEntries.findIndex((x) => x.id === entry.id);
              if (idx >= 0) {
                nextEntries[idx] = {
                  ...existing,
                  observed: existing.observed || entry.observed,
                  notes: existing.notes || entry.notes,
                };
              }
            }
          }
          const nextState: ObservingListsState = {
            ...prevState,
            lists: prevState.lists.map((l) =>
              l.id === targetList.id ? { ...l, entries: nextEntries } : l
            ),
            tonightListId: options.makeTonight ? targetList.id : prevState.tonightListId,
            tonightLinkedOverrides: options.makeTonight ? {} : prevState.tonightLinkedOverrides,
          };
          observingListsRef.current = nextState;
          setObservingListsState(nextState);
          return {
            matchedCount: resolved.matchedCount,
            addedCount,
            totalCount: resolved.totalCount,
            unmatchedNames: resolved.unmatchedNames,
            listName: targetList.name,
            createdNewList: false,
          };
        }
      }

      // Case 2: Importing as a brand-new list named after the imported file
      const baseName = stripSkylistExtension(options?.fileName) || '가져온 관측 목록';
      const newListName = makeUniqueListName(baseName, prevState.lists);
      const newListId = makeObservingListId();
      const newList: ObservingListGroup = {
        id: newListId,
        name: newListName,
        createdAt: Date.now(),
        entries: resolved.entries,
      };
      const shouldActivateTonight = Boolean(options?.makeTonight);

      const nextState: ObservingListsState = {
        ...prevState,
        lists: [...prevState.lists, newList],
        tonightListId: shouldActivateTonight ? newListId : prevState.tonightListId,
        tonightLinkedOverrides: shouldActivateTonight ? {} : prevState.tonightLinkedOverrides,
      };
      observingListsRef.current = nextState;
      setObservingListsState(nextState);

      return {
        matchedCount: resolved.matchedCount,
        addedCount: resolved.entries.length,
        totalCount: resolved.totalCount,
        unmatchedNames: resolved.unmatchedNames,
        listName: newListName,
        createdNewList: true,
      };
    },
    []
  );

  const handleExportSkylistSession = useCallback((listId?: string) => {
    const obsMs = observerRef.current.useLiveTime
      ? Date.now()
      : observerRef.current.timestampMs;
    const snap = getCatalogSnapshot();
    const state = observingListsRef.current;

    let entriesToExport: ObservingSessionEntry[] = [];
    let exportLabel = '오늘밤_관측목록';

    if (listId && listId !== '__tonight__') {
      const targetList = state.lists.find((l) => l.id === listId);
      if (!targetList || targetList.entries.length === 0) return;
      entriesToExport = targetList.entries;
      exportLabel = targetList.name;
    } else {
      const manual = state.tonightEntries;
      const manualIds = new Set(manual.map((e) => e.id));
      const linkedList = state.tonightListId
        ? state.lists.find((l) => l.id === state.tonightListId) ?? null
        : null;
      const overrides = state.tonightLinkedOverrides ?? {};
      const linkedProjected = linkedList
        ? linkedList.entries
            .filter((e) => !manualIds.has(e.id) && !overrides[e.id]?.excluded)
            .map((e) => ({
              ...e,
              observed: overrides[e.id]?.observed ?? e.observed,
              notes: overrides[e.id]?.notes ?? e.notes,
            }))
        : [];
      entriesToExport = [...manual, ...linkedProjected];
      if (entriesToExport.length === 0) return;
      exportLabel = linkedList ? `오늘밤_${linkedList.name}` : '오늘밤_관측목록';
    }

    const content = exportObservingListToSkylist(entriesToExport, snap, obsMs);
    const safeListName = exportLabel
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 60);
    const today = new Date().toISOString().slice(0, 10);
    const filename = safeListName
      ? `${safeListName}.skylist`
      : `noxchart-observing-list-${today}.skylist`;
    downloadSkylistFile(content, filename);
  }, []);

  const handleApplySite = useCallback(
    (site: { name: string; lat: number; lon: number }) => {
      handleChangeObserver((prev) => ({
        ...prev,
        name: site.name,
        lat: Math.max(-90, Math.min(90, site.lat)),
        lon: Math.max(-180, Math.min(180, site.lon)),
      }));
    },
    [handleChangeObserver]
  );

  const handleSaveSite = useCallback((site: SavedObservingSite) => {
    setSavedSites((prev) => {
      const idx = prev.findIndex((s) => s.id === site.id);
      const next =
        idx >= 0 ? prev.map((s) => (s.id === site.id ? site : s)) : [site, ...prev];
      savedSitesRef.current = next;
      return next;
    });
  }, []);

  const handleDeleteSite = useCallback(
    async (id: string): Promise<boolean> => {
      const target = savedSitesRef.current.find((s) => s.id === id);
      if (!target) return false;
      const ok = await requestConfirm({
        title: '관측지 삭제 확인',
        message: `‘${target.name}’ 관측지를 삭제하시겠습니까?`,
        detail: '저장된 관측지 목록에서 영구적으로 제거됩니다.',
        confirmLabel: '삭제',
      });
      if (!ok) return false;
      setSavedSites((prev) => {
        const next = prev.filter((s) => s.id !== id);
        savedSitesRef.current = next;
        return next;
      });
      return true;
    },
    [requestConfirm]
  );

  const handleImportSites = useCallback((incoming: SavedObservingSite[]) => {
    const result = mergeObservingSites(savedSitesRef.current, incoming);
    savedSitesRef.current = result.merged;
    setSavedSites(result.merged);
    return { addedCount: result.addedCount, updatedCount: result.updatedCount };
  }, []);

  const handleOpenSiteMap = useCallback((focus?: SavedObservingSite | null) => {
    setSiteMapFocus(focus ?? null);
    setSiteMapOpen(true);
  }, []);

  const handleToggleChallengeOnChart = useCallback((trackId: string) => {
    setChallenges((prev) => {
      const target = prev.find((t) => t.id === trackId);
      const nextActive = target ? !target.activeOnChart : false;
      return prev.map((t) => ({
        ...t,
        activeOnChart: nextActive && t.id === trackId,
      }));
    });
  }, []);

  const handleToggleAllChallengesOnChart = useCallback(
    (enabled: boolean, preferredTrackId?: string | null) => {
      setChallenges((prev) => {
        if (!enabled) {
          return prev.map((t) => (t.activeOnChart ? { ...t, activeOnChart: false } : t));
        }
        if (prev.some((t) => t.activeOnChart)) return prev;
        const target =
          (preferredTrackId ? prev.find((t) => t.id === preferredTrackId) : undefined) ??
          prev.find((t) => t.checkpoints.length > 0) ??
          prev[0];
        if (!target) return prev;
        return prev.map((t) => ({
          ...t,
          activeOnChart: t.id === target.id,
        }));
      });
    },
    []
  );

  const handleReorderChallengeTracks = useCallback((fromId: string, toId: string) => {
    setChallenges((prev) => reorderItemsById(prev, fromId, toId));
  }, []);

  const handleReorderChallengeCheckpoints = useCallback(
    (trackId: string, fromId: string, toId: string) => {
      setChallenges((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? { ...t, checkpoints: reorderItemsById(t.checkpoints, fromId, toId) }
            : t
        )
      );
    },
    []
  );

  const handleReorderObservationLogs = useCallback((orderedIds: string[]) => {
    setObservationLogStore((prev) => {
      const byId = new Map(prev.logs.map((l) => [l.id, l]));
      const nextLogs: ObservationLogEntry[] = [];
      for (const id of orderedIds) {
        const hit = byId.get(id);
        if (hit) {
          nextLogs.push(hit);
          byId.delete(id);
        }
      }
      for (const rest of byId.values()) {
        nextLogs.push(rest);
      }
      return {
        ...prev,
        logs: nextLogs,
      };
    });
  }, []);

  const handleToggleChallengeCheckpoint = useCallback((trackId: string, checkpointId: string) => {
    setChallenges((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        return {
          ...t,
          checkpoints: t.checkpoints.map((cp) =>
            cp.id === checkpointId
              ? {
                  ...cp,
                  observed: !cp.observed,
                  observedAt: !cp.observed ? Date.now() : undefined,
                }
              : cp
          ),
        };
      })
    );
  }, []);

  const handleUpdateChallengeCheckpointNote = useCallback(
    (trackId: string, checkpointId: string, note: string) => {
      setChallenges((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          return {
            ...t,
            checkpoints: t.checkpoints.map((cp) =>
              cp.id === checkpointId ? { ...cp, logNote: note } : cp
            ),
          };
        })
      );
    },
    []
  );

  const handleUpdateChallengeCheckpointFov = useCallback(
    (trackId: string, checkpointId: string, fovDeg: number | undefined) => {
      setChallenges((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          return {
            ...t,
            checkpoints: t.checkpoints.map((cp) =>
              cp.id === checkpointId ? { ...cp, fovDeg } : cp
            ),
          };
        })
      );
    },
    []
  );

  const handleSaveChallengeTrack = useCallback((track: ChallengeTrack) => {
    setChallenges((prev) => {
      const idx = prev.findIndex((t) => t.id === track.id);
      const base = idx >= 0 ? prev.map((t) => (t.id === track.id ? track : t)) : [track, ...prev];
      const next = track.activeOnChart
        ? base.map((t) => ({ ...t, activeOnChart: t.id === track.id }))
        : base;
      challengesRef.current = next;
      return next;
    });
  }, []);

  const handleDeleteChallengeTrack = useCallback((trackId: string) => {
    setChallenges((prev) => {
      const next = prev.filter((t) => t.id !== trackId);
      challengesRef.current = next;
      return next;
    });
    setChallengeDraft((prev) => (prev?.id === trackId ? null : prev));
  }, []);

  const handleStartCreateChallengeDraft = useCallback(() => {
    const now = Date.now();
    const fresh: ChallengeTrack = {
      id: `custom_track_${now}`,
      title: '',
      subtitle: '',
      description: '',
      season: 'all',
      lineColor: '#38BDF8',
      completedColor: '#FBBF24',
      activeOnChart: true,
      builtIn: false,
      badges: [
        {
          id: `master_${now}`,
          title: '코스 완주 마스터',
          description: '모든 체크포인트 관측 완료',
          requiredCheckpointIds: [],
          isMaster: true,
        },
      ],
      checkpoints: [],
      createdAt: now,
    };
    setChallengeDraft(fresh);
    setChallengeDraftIsNew(true);
    setChallengeDraftNotice(null);
  }, []);

  const handleStartEditChallengeDraft = useCallback((track: ChallengeTrack) => {
    setChallengeDraft({
      ...track,
      checkpoints: track.checkpoints.map((c) => ({ ...c })),
    });
    setChallengeDraftIsNew(false);
    setChallengeDraftNotice(null);
  }, []);

  const handleCancelChallengeDraft = useCallback(() => {
    setChallengeDraft(null);
    setChallengeDraftIsNew(false);
    setChallengeDraftNotice(null);
  }, []);

  const handleChallengeChartPick = useCallback(
    ({
      item,
      raDeg,
      decDeg,
    }: {
      item: SelectedItem | null;
      raDeg: number;
      decDeg: number;
    }) => {
      const prev = challengeDraftRef.current;
      if (!prev) return;

      if (!item && !challengePickAllowEmpty) {
        setChallengeDraftNotice(
          '천체만 선택 모드입니다. 천체를 클릭하거나 "천체 + 빈 위치"로 전환하세요.'
        );
        return;
      }

      const normRa = ((raDeg % 360) + 360) % 360;
      const normDec = Math.max(-90, Math.min(90, decDeg));
      const idx = prev.checkpoints.length + 1;
      const code = `CP ${String(idx).padStart(2, '0')}`;
      const lastStage =
        prev.checkpoints[prev.checkpoints.length - 1]?.stage || '1구간 · 기본 코스';

      if (item) {
        let catalogId: string;
        let name: string;
        let constellation: string | undefined;
        let objectType: string | undefined;
        let mag: number | undefined;
        const kind = item.kind;

        if (item.kind === 'dso') {
          catalogId = item.data.id;
          name = item.data.koName
            ? `${item.data.id} ${item.data.koName}`
            : item.data.name
            ? `${item.data.id} (${item.data.name})`
            : item.data.id;
          constellation = item.data.con;
          objectType = item.data.type;
          mag = item.data.mag;
        } else if (item.kind === 'star') {
          catalogId = item.data.hip ? `HIP ${item.data.hip}` : item.data.id;
          name = item.data.koName
            ? `${item.data.koName} (${item.data.name || item.data.bayer || item.data.id})`
            : item.data.name || item.data.bayer || item.data.id;
          constellation = item.data.con;
          objectType = '항성';
          mag = item.data.mag;
        } else if (item.kind === 'double') {
          catalogId = item.data.id;
          name = item.data.koName || item.data.name || item.data.bayer || item.data.disc;
          constellation = item.data.con;
          objectType = item.data.isMultiple ? '다중성' : '이중성';
          mag = item.data.mag;
        } else {
          catalogId = item.data.id;
          name = `${item.data.koName} (${item.data.name})`;
          objectType = item.data.category;
          mag = item.data.mag;
        }

        const normCatKey = catalogId.replace(/\s+/g, '').toUpperCase();
        const alreadyExists = prev.checkpoints.some(
          (cp) =>
            cp.catalogId && cp.catalogId.replace(/\s+/g, '').toUpperCase() === normCatKey
        );
        if (alreadyExists) {
          setChallengeDraftNotice(`'${name}' 대상은 이미 체크포인트에 포함되어 있습니다.`);
          return;
        }

        const newCp: ChallengeCheckpoint = {
          id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          code,
          name,
          catalogId,
          kind,
          stage: lastStage,
          constellation,
          objectType,
          mag,
          ra: item.data.ra,
          dec: item.data.dec,
          observed: false,
        };
        const nextDraft: ChallengeTrack = {
          ...prev,
          checkpoints: [...prev.checkpoints, newCp],
        };
        challengeDraftRef.current = nextDraft;
        setChallengeDraft(nextDraft);
        setChallengeDraftNotice(`'${name}' (${code}) 체크포인트를 추가했습니다.`);
        return;
      }

      const newCp: ChallengeCheckpoint = {
        id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        code,
        name: `관측 지점 ${idx}`,
        kind: 'dso',
        stage: lastStage,
        objectType: '지정 위치',
        ra: normRa,
        dec: normDec,
        guideNote: `RA ${formatRA(normRa)} · Dec ${formatDec(normDec)}`,
        observed: false,
      };
      const nextDraft: ChallengeTrack = {
        ...prev,
        checkpoints: [...prev.checkpoints, newCp],
      };
      challengeDraftRef.current = nextDraft;
      setChallengeDraft(nextDraft);
      setChallengeDraftNotice(`성도 지정 위치 (${code})를 체크포인트로 추가했습니다.`);
    },
    [challengePickAllowEmpty]
  );

  const handleAddCenterChallengeCheckpoint = useCallback(() => {
    const prev = challengeDraftRef.current;
    if (!prev) return;
    const curView = viewRef.current;
    const raDeg = ((curView.ra * 15) % 360 + 360) % 360;
    const decDeg = Math.max(-90, Math.min(90, curView.dec));
    const fovDeg = Number(Math.max(0.05, Math.min(180, curView.fsz)).toFixed(2));
    const idx = prev.checkpoints.length + 1;
    const code = `CP ${String(idx).padStart(2, '0')}`;
    const lastStage =
      prev.checkpoints[prev.checkpoints.length - 1]?.stage || '1구간 · 기본 코스';
    const newCp: ChallengeCheckpoint = {
      id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code,
      name: `화면 중심 지점 ${idx}`,
      kind: 'dso',
      stage: lastStage,
      objectType: '지정 위치',
      ra: raDeg,
      dec: decDeg,
      fovDeg,
      guideNote: `RA ${formatRA(raDeg)} · Dec ${formatDec(decDeg)} · 화각 ${formatFovLabel(fovDeg)}`,
      observed: false,
    };
    const nextDraft: ChallengeTrack = {
      ...prev,
      checkpoints: [...prev.checkpoints, newCp],
    };
    challengeDraftRef.current = nextDraft;
    setChallengeDraft(nextDraft);
    setChallengeDraftNotice(
      `현재 성도 중심위치 및 화각(${formatFovLabel(fovDeg)})을 체크포인트(${code})로 추가했습니다.`
    );
  }, []);

  const handleUndoChallengeCheckpoint = useCallback(() => {
    const prev = challengeDraftRef.current;
    if (!prev || prev.checkpoints.length === 0) return;
    const last = prev.checkpoints[prev.checkpoints.length - 1];
    const nextDraft: ChallengeTrack = {
      ...prev,
      checkpoints: prev.checkpoints.slice(0, -1),
    };
    challengeDraftRef.current = nextDraft;
    setChallengeDraft(nextDraft);
    setChallengeDraftNotice(`'${last.name}' 체크포인트 추가를 취소했습니다.`);
  }, []);

  const handleResetBuiltInChallenge = useCallback((trackId: string) => {
    const fresh = createDefaultChallengeTracks().find((t) => t.id === trackId);
    if (!fresh) return;
    setChallenges((prev) =>
      prev.map((t) => (t.id === trackId ? { ...fresh, activeOnChart: t.activeOnChart } : t))
    );
  }, []);

  const handleImportChallenges = useCallback((incoming: ChallengeTrack[]) => {
    const res = mergeChallengeTracks(challengesRef.current, incoming);
    challengesRef.current = res.merged;
    setChallenges(res.merged);
    return { addedCount: res.addedCount, updatedCount: res.updatedCount };
  }, []);

  const handleFrameChallengeTrack = useCallback(
    (track: ChallengeTrack, immediate = false) => {
      setChallenges((prev) =>
        prev.map((t) => (t.id === track.id ? { ...t, activeOnChart: true } : t))
      );

      const coords: { ra: number; dec: number }[] = [];
      for (const cp of track.checkpoints) {
        if (cp.ra !== undefined && cp.dec !== undefined) {
          coords.push({ ra: cp.ra, dec: cp.dec });
        } else if (cp.catalogId) {
          const key = cp.catalogId.replace(/\s+/g, '').toUpperCase();
          const dsoHit =
            catalogs.dsosBright.find(
              (d) =>
                d.id.replace(/\s+/g, '').toUpperCase() === key ||
                (d.altId && d.altId.replace(/\s+/g, '').toUpperCase() === key)
            ) ??
            catalogs.caldwell.find(
              (d) =>
                d.id.replace(/\s+/g, '').toUpperCase() === key ||
                (d.altId && d.altId.replace(/\s+/g, '').toUpperCase() === key)
            ) ??
            catalogs.dsosDeep.find(
              (d) =>
                d.id.replace(/\s+/g, '').toUpperCase() === key ||
                (d.altId && d.altId.replace(/\s+/g, '').toUpperCase() === key)
            ) ??
            catalogs.darkNebulae.find((d) => d.id.replace(/\s+/g, '').toUpperCase() === key) ??
            catalogs.dsosExtra.find(
              (d) =>
                d.id.replace(/\s+/g, '').toUpperCase() === key ||
                (d.altId && d.altId.replace(/\s+/g, '').toUpperCase() === key)
            );
          if (dsoHit) {
            coords.push({ ra: dsoHit.ra, dec: dsoHit.dec });
          } else {
            const starHit = catalogs.brightStars.find(
              (s) =>
                s.id.replace(/\s+/g, '').toUpperCase() === key ||
                (s.hip && `HIP${s.hip}` === key) ||
                (s.name && s.name.replace(/\s+/g, '').toUpperCase() === key)
            );
            if (starHit) {
              coords.push({ ra: starHit.ra, dec: starHit.dec });
            } else {
              const dblHit = catalogs.doubleStars.find(
                (d) => d.id.replace(/\s+/g, '').toUpperCase() === key
              );
              if (dblHit) coords.push({ ra: dblHit.ra, dec: dblHit.dec });
            }
          }
        }
      }
      if (track.guidePolygons) {
        for (const poly of track.guidePolygons) {
          for (const p of poly.points) {
            coords.push({ ra: p.ra, dec: p.dec });
          }
        }
      }
      if (coords.length === 0) return;

      const unitVecs = coords.map((c) => {
        const a = c.ra * DEG2RAD;
        const d = c.dec * DEG2RAD;
        const cosD = Math.cos(d);
        return { x: cosD * Math.cos(a), y: cosD * Math.sin(a), z: Math.sin(d) };
      });

      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const v of unitVecs) {
        sx += v.x;
        sy += v.y;
        sz += v.z;
      }
      const len = Math.hypot(sx, sy, sz);

      centerLockedRef.current = false;
      setCenterLocked(false);
      lockedHzRef.current = null;

      if (len < 1e-4) {
        // Full-sky marathon (like Messier 110): frame at wide FOV centered on first active checkpoint
        const firstTarget =
          track.checkpoints.find((c) => !c.observed && c.ra !== undefined && c.dec !== undefined) ??
          track.checkpoints.find((c) => c.ra !== undefined && c.dec !== undefined);
        if (firstTarget && firstTarget.ra !== undefined && firstTarget.dec !== undefined) {
          const targetRaDeg = ((firstTarget.ra % 360) + 360) % 360;
          const targetDecDeg = Math.max(-85, Math.min(85, firstTarget.dec));
          if (!immediate && canvasHandleRef.current) {
            canvasHandleRef.current.smoothCenterOn(targetRaDeg, targetDecDeg, { targetFsz: 150 });
          } else {
            handleChangeView((p) => ({
              ...p,
              ra: ((targetRaDeg / 15) % 24 + 24) % 24,
              dec: targetDecDeg,
              fsz: 150,
            }));
          }
        }
        return;
      }

      // Refine spherical center toward the minimum enclosing circle center so the entire course fits tightly
      let cx = sx / len;
      let cy = sy / len;
      let cz = sz / len;
      if (unitVecs.length >= 2) {
        for (let iter = 0; iter < 12; iter++) {
          let minDot = 2;
          let farIdx = 0;
          for (let i = 0; i < unitVecs.length; i++) {
            const dot = cx * unitVecs[i].x + cy * unitVecs[i].y + cz * unitVecs[i].z;
            if (dot < minDot) {
              minDot = dot;
              farIdx = i;
            }
          }
          // Stop nudging if course spans more than a hemisphere
          if (minDot <= 0) break;
          const step = 0.45 / (iter + 1);
          cx += step * unitVecs[farIdx].x;
          cy += step * unitVecs[farIdx].y;
          cz += step * unitVecs[farIdx].z;
          const n = Math.hypot(cx, cy, cz) || 1;
          cx /= n;
          cy /= n;
          cz /= n;
        }
      }

      const centerRaDeg = (((Math.atan2(cy, cx) * RAD2DEG) % 360) + 360) % 360;
      const centerDecDeg = Math.max(
        -85,
        Math.min(85, Math.asin(Math.max(-1, Math.min(1, cz))) * RAD2DEG)
      );

      let maxDist = 0;
      for (const c of coords) {
        const d = angularDistanceDeg(centerRaDeg, centerDecDeg, c.ra, c.dec);
        if (d > maxDist) maxDist = d;
      }

      // Fit entire course with comfortable ~25% padding, zooming in tightly for compact courses
      const targetFsz =
        coords.length === 1
          ? 6
          : maxDist > 68
          ? Math.min(175, Math.max(145, maxDist * 2.15))
          : Math.max(1.2, Math.min(170, maxDist * 2.5));

      if (!immediate && canvasHandleRef.current) {
        canvasHandleRef.current.smoothCenterOn(centerRaDeg, centerDecDeg, { targetFsz });
      } else {
        handleChangeView((p) => ({
          ...p,
          ra: ((centerRaDeg / 15) % 24 + 24) % 24,
          dec: centerDecDeg,
          fsz: targetFsz,
        }));
      }
    },
    [catalogs, handleChangeView]
  );

  const handlePrintChallengeCertificate = useCallback(
    (track: ChallengeTrack) => {
      handleFrameChallengeTrack(track, true);
      window.setTimeout(() => {
        const customTitle = `${track.title} 관측 투어 성도`;
        const dataUrl = canvasHandleRef.current?.renderPrintableChart({
          negativeHips: printNegativeHipsRef.current,
          title: customTitle,
          mode: 'inverted',
        });
        if (dataUrl) {
          setPrintPreview({
            dataUrl,
            title: customTitle,
            customTitle,
            mode: 'inverted',
          });
        }
      }, 120);
    },
    [handleFrameChallengeTrack]
  );

  const handleSelectChallengeCheckpoint = useCallback(
    (track: ChallengeTrack, cp: ChallengeCheckpoint) => {
      setChallenges((prev) =>
        prev.map((t) => (t.id === track.id ? { ...t, activeOnChart: true } : t))
      );

      const snap = getCatalogSnapshot();
      const key = cp.catalogId ? cp.catalogId.replace(/\s+/g, '').toUpperCase() : '';
      let item: SelectedItem | null = null;

      if (cp.kind === 'dso' && key) {
        const allDsos = [
          ...snap.dsosBright,
          ...snap.darkNebulae,
          ...snap.dsosDeep,
          ...snap.caldwell,
          ...snap.dsosExtra,
        ];
        const found = allDsos.find(
          (d) =>
            d.id.replace(/\s+/g, '').toUpperCase() === key ||
            (d.altId && d.altId.replace(/\s+/g, '').toUpperCase() === key)
        );
        if (found) item = { kind: 'dso', data: found };
      } else if (cp.kind === 'star' && key) {
        const matchStar = (s: StarType) =>
          s.id.replace(/\s+/g, '').toUpperCase() === key ||
          (s.hip && `HIP${s.hip}` === key) ||
          (s.name && s.name.replace(/\s+/g, '').toUpperCase() === key);
        let found =
          snap.brightStars.find(matchStar) ?? snap.deepStars.find(matchStar);
        if (!found) {
          for (const tile of snap.ultraStarTiles.values()) {
            const hit = tile.find(matchStar);
            if (hit) {
              found = hit;
              break;
            }
          }
        }
        if (found) item = { kind: 'star', data: found };
      } else if (cp.kind === 'double' && key) {
        const found = snap.doubleStars.find(
          (d) => d.id.replace(/\s+/g, '').toUpperCase() === key
        );
        if (found) item = { kind: 'double', data: found };
      }

      if (!item && cp.ra !== undefined && cp.dec !== undefined) {
        if (cp.kind === 'star') {
          const synthStar: StarType = {
            id: cp.catalogId || cp.id,
            ra: cp.ra,
            dec: cp.dec,
            mag: cp.mag ?? 2.0,
            bv: 0.4,
            koName: cp.name,
            name: cp.name,
            con: cp.constellation || '',
          };
          item = { kind: 'star', data: synthStar };
        } else {
          const synthDso: DeepSkyObject = {
            id: cp.catalogId || cp.code,
            type: 'DN',
            ra: cp.ra,
            dec: cp.dec,
            mag: cp.mag ?? 7.0,
            majAx: 20,
            minAx: 15,
            pa: 0,
            koName: cp.name,
            name: cp.name,
            con: cp.constellation || '',
          };
          item = { kind: 'dso', data: synthDso };
        }
      }

      if (item) {
        detailWindowOpenRef.current = false;
        setDetailWindowOpen(false);
        selectedRef.current = item;
        setSelected(item);
        centerLockedRef.current = false;
        setCenterLocked(false);
        lockedHzRef.current = null;
        const targetFov =
          cp.fovDeg !== undefined && Number.isFinite(cp.fovDeg) && cp.fovDeg > 0
            ? Math.max(0.05, Math.min(180, cp.fovDeg))
            : null;
        handleChangeView((p) => ({
          ...p,
          ra: ((item!.data.ra / 15) % 24 + 24) % 24,
          dec: Math.max(-89.5, Math.min(89.5, item!.data.dec)),
          fsz: targetFov ?? Math.min(p.fsz, item!.kind === 'dso' ? 18 : 24),
        }));
      }
    },
    [handleChangeView]
  );

  // =================== Guided Auto-Tour ("오늘의 투어" & Challenge Auto-Tour) ===================
  const [tourState, setTourState] = useState<GuidedTourState>({
    active: false,
    title: '오늘의 투어',
    trackId: null,
    stops: [],
    currentIndex: 0,
    playing: false,
    pausedByUser: false,
    completed: false,
    dwellSec: 8,
    phase: 'dwelling',
  });
  const [tourDwellProgress, setTourDwellProgress] = useState(0);
  const tourStateRef = useRef<GuidedTourState>(tourState);
  tourStateRef.current = tourState;
  const tourRunTokenRef = useRef(0);

  const tonightTourTimeBucket = Math.floor(observer.timestampMs / 300000);
  const tonightTourStops = useMemo(
    () => buildTonightTourStops(observer, catalogs, 10),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      observer.lat,
      observer.lon,
      tonightTourTimeBucket,
      catalogs.coreLoaded,
      catalogs.doubleStarsLoaded,
    ]
  );

  const navigateTourToStop = useCallback(
    (
      stops: TourStop[],
      index: number,
      autoPlay: boolean,
      meta?: { title: string; trackId: string | null }
    ) => {
      if (stops.length === 0) return;
      const safeIdx = Math.max(0, Math.min(stops.length - 1, index));
      const stop = stops[safeIdx];
      const token = ++tourRunTokenRef.current;

      setTourDwellProgress(0);
      detailWindowOpenRef.current = false;
      setDetailWindowOpen(false);
      selectedRef.current = stop.selectedItem;
      setSelected(stop.selectedItem);
      centerLockedRef.current = false;
      setCenterLocked(false);
      lockedHzRef.current = null;

      // Ensure the target's catalog layer is visible during the guided tour
      setLayers((prev) => {
        if (stop.kind === 'planet' && !prev.showSolarSystem) {
          return { ...prev, showSolarSystem: true };
        }
        if (stop.kind === 'double' && !prev.showDoubleStars) {
          return { ...prev, showDoubleStars: true };
        }
        if (stop.kind === 'dso') {
          const isMessier = /^M\d+$/i.test(stop.selectedItem.data.id);
          const isCaldwell =
            /^C\d+$/i.test(stop.selectedItem.data.id) ||
            (stop.selectedItem.kind === 'dso' &&
              Boolean(stop.selectedItem.data.altId && /^C\d+$/i.test(stop.selectedItem.data.altId)));
          if (isMessier && !prev.showMessierCatalog && !prev.showDso) {
            return { ...prev, showMessierCatalog: true };
          }
          if (isCaldwell && !prev.showCaldwellCatalog && !prev.showDso) {
            return { ...prev, showCaldwellCatalog: true };
          }
          if (!isMessier && !isCaldwell && !prev.showDso) {
            return { ...prev, showDso: true };
          }
        }
        return prev;
      });

      setTourState((prev) => ({
        ...prev,
        active: true,
        title: meta ? meta.title : prev.title,
        trackId: meta !== undefined ? meta.trackId : prev.trackId,
        stops,
        currentIndex: safeIdx,
        playing: autoPlay,
        pausedByUser: false,
        completed: false,
        phase: 'slewing',
      }));

      canvasHandleRef.current?.smoothCenterOn(stop.ra, stop.dec, {
        targetFsz: stop.recommendedFovDeg,
        arcZoomOut: true,
        onComplete: () => {
          if (tourRunTokenRef.current !== token) return;
          setTourState((prev) => (prev.active ? { ...prev, phase: 'dwelling' } : prev));
        },
      });
    },
    []
  );

  const handleStartTonightTour = useCallback(
    (startIndex = 0) => {
      const playable = challengesRef.current.filter((t) => t.checkpoints.length > 0);
      if (playable.length === 0) return;
      const currentTrackId = tourStateRef.current.active ? tourStateRef.current.trackId : null;
      const candidates =
        playable.length > 1 && currentTrackId
          ? playable.filter((t) => t.id !== currentTrackId)
          : playable;
      const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? playable[0];
      setChallenges((prev) =>
        prev.map((t) => ({ ...t, activeOnChart: t.id === picked.id }))
      );
      const stops = buildChallengeTourStops(picked, observer, getCatalogSnapshot());
      if (stops.length === 0) return;
      navigateTourToStop(stops, startIndex, true, {
        title: `오늘의 투어 · ${picked.title}`,
        trackId: picked.id,
      });
    },
    [observer, navigateTourToStop]
  );

  const handleStartChallengeTour = useCallback(
    (track: ChallengeTrack, startIndex = 0) => {
      setChallenges((prev) =>
        prev.map((t) => ({ ...t, activeOnChart: t.id === track.id }))
      );
      const stops = buildChallengeTourStops(track, observer, getCatalogSnapshot());
      if (stops.length === 0) return;
      navigateTourToStop(stops, startIndex, true, {
        title: track.title,
        trackId: track.id,
      });
    },
    [observer, navigateTourToStop]
  );

  const handleStopTour = useCallback(() => {
    tourRunTokenRef.current++;
    canvasHandleRef.current?.cancelSmoothCenter();
    setTourDwellProgress(0);
    setTourState((prev) => ({
      ...prev,
      active: false,
      playing: false,
      pausedByUser: false,
      completed: false,
      phase: 'dwelling',
    }));
  }, []);

  const handleToggleTourPlay = useCallback(() => {
    const cur = tourStateRef.current;
    if (!cur.active || cur.stops.length === 0) return;
    if (cur.completed) {
      navigateTourToStop(cur.stops, 0, true);
      return;
    }
    if (cur.playing) {
      tourRunTokenRef.current++;
      canvasHandleRef.current?.cancelSmoothCenter();
      setTourState((prev) => ({
        ...prev,
        playing: false,
        pausedByUser: false,
        phase: 'dwelling',
      }));
    } else {
      // If paused after manual panning/zooming, smoothly re-frame current stop before resuming dwell
      if (cur.pausedByUser) {
        navigateTourToStop(cur.stops, cur.currentIndex, true);
      } else {
        setTourState((prev) => ({
          ...prev,
          playing: true,
          pausedByUser: false,
          phase: 'dwelling',
        }));
      }
    }
  }, [navigateTourToStop]);

  const handleJumpTourStop = useCallback(
    (index: number) => {
      const cur = tourStateRef.current;
      if (!cur.active || cur.stops.length === 0) return;
      navigateTourToStop(cur.stops, index, cur.playing || cur.completed);
    },
    [navigateTourToStop]
  );

  const handlePrevTourStop = useCallback(() => {
    const cur = tourStateRef.current;
    if (!cur.active || cur.currentIndex <= 0) return;
    navigateTourToStop(cur.stops, cur.currentIndex - 1, cur.playing);
  }, [navigateTourToStop]);

  const handleNextTourStop = useCallback(() => {
    const cur = tourStateRef.current;
    if (!cur.active || cur.currentIndex >= cur.stops.length - 1) return;
    navigateTourToStop(cur.stops, cur.currentIndex + 1, cur.playing);
  }, [navigateTourToStop]);

  const handleChangeTourDwellSec = useCallback((sec: number) => {
    setTourState((prev) => ({ ...prev, dwellSec: sec }));
  }, []);

  const handleCycleTourDwellSec = useCallback(() => {
    setTourState((prev) => {
      const idx = TOUR_DWELL_OPTIONS.indexOf(
        prev.dwellSec as (typeof TOUR_DWELL_OPTIONS)[number]
      );
      const nextSec = TOUR_DWELL_OPTIONS[(idx + 1) % TOUR_DWELL_OPTIONS.length];
      return { ...prev, dwellSec: nextSec };
    });
  }, []);

  const handleUserCameraInteract = useCallback(() => {
    const cur = tourStateRef.current;
    if (!cur.active || !cur.playing) return;
    tourRunTokenRef.current++;
    setTourState((prev) =>
      prev.active && prev.playing
        ? { ...prev, playing: false, pausedByUser: true, phase: 'dwelling' }
        : prev
    );
  }, []);

  // Auto-advance dwell countdown timer while tour is playing & dwelling on a stop
  useEffect(() => {
    if (
      !tourState.active ||
      !tourState.playing ||
      tourState.completed ||
      tourState.phase !== 'dwelling'
    ) {
      return;
    }

    const dwellMs = Math.max(2000, tourState.dwellSec * 1000);
    const startMs = performance.now();
    let rafId = 0;
    let lastPaintMs = 0;

    const tick = (now: number) => {
      const elapsed = now - startMs;
      const ratio = Math.min(1, elapsed / dwellMs);
      if (now - lastPaintMs >= 60 || ratio >= 1) {
        setTourDwellProgress(ratio);
        lastPaintMs = now;
      }

      if (ratio >= 1) {
        const cur = tourStateRef.current;
        if (!cur.active || !cur.playing) return;
        if (cur.currentIndex + 1 < cur.stops.length) {
          navigateTourToStop(cur.stops, cur.currentIndex + 1, true);
        } else {
          setTourState((prev) => ({
            ...prev,
            playing: false,
            completed: true,
            phase: 'dwelling',
          }));
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    tourState.active,
    tourState.playing,
    tourState.completed,
    tourState.phase,
    tourState.currentIndex,
    tourState.dwellSec,
    navigateTourToStop,
  ]);

  // Keyboard shortcuts while Guided Auto-Tour is active
  useEffect(() => {
    if (!tourState.active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        handleStopTour();
      } else if (e.key === ' ' && tag !== 'BUTTON') {
        e.preventDefault();
        handleToggleTourPlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextTourStop();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevTourStop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    tourState.active,
    handleStopTour,
    handleToggleTourPlay,
    handleNextTourStop,
    handlePrevTourStop,
  ]);

  const currentTourStop = tourState.active ? tourState.stops[tourState.currentIndex] : undefined;
  const isCurrentTourCheckpointObserved = useMemo(() => {
    if (!tourState.trackId || !currentTourStop?.checkpointId) return false;
    const tr = challenges.find((t) => t.id === tourState.trackId);
    const cp = tr?.checkpoints.find((c) => c.id === currentTourStop.checkpointId);
    return Boolean(cp?.observed);
  }, [challenges, tourState.trackId, currentTourStop]);

  const handleCopyShareUrl = async () => {
    syncUrlState(view, theme);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handlePrintLunarView = useCallback(
    async (initialMode: 'as-is' | 'inverted' = 'as-is', sensorFovOnly = false) => {
      const result = await lunarToolModalRef.current?.capturePrint(initialMode, { sensorFovOnly });
      if (result?.dataUrl) {
        setPrintPreview({
          dataUrl: result.dataUrl,
          title: result.title,
          mode: result.mode,
          source: 'lunar',
          filenameBase: result.filenameBase,
          sensorFovAvailable: Boolean(result.sensorFovAvailable),
          sensorFovOnly: Boolean(result.sensorFovOnly),
        });
      }
    },
    []
  );

  const handlePrintWhiteChart = (initialMode: 'as-is' | 'inverted' = 'as-is') => {
    if (lunarToolMode) {
      void handlePrintLunarView(initialMode, false);
      return;
    }
    const sensorFovAvailable = Boolean(
      optics.showSensorBox && optics.sensorWidthDeg > 0 && optics.sensorHeightDeg > 0
    );
    const dataUrl = canvasHandleRef.current?.renderPrintableChart({
          negativeHips: printNegativeHipsRef.current,
      mode: initialMode,
      sensorFovOnly: false,
      sensorEquipmentLabel: activeSensorEquipmentName,
    });
    if (dataUrl) {
      setPrintPreview({
        dataUrl,
        title: 'NoxChart 인쇄용 성도',
        mode: initialMode,
        source: 'chart',
        sensorFovAvailable,
        sensorFovOnly: false,
      });
    } else {
      window.print();
    }
  };

  const handleTogglePrintNegativeHips = () => {
    const next = !printNegativeHipsRef.current;
    printNegativeHipsRef.current = next;
    setPrintNegativeHips(next);
    try {
      localStorage.setItem('noxchart_print_negative_hips_v1', next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    setPrintPreview((prev) => {
      if (!prev || prev.source === 'lunar' || prev.mode !== 'inverted') return prev;
      const dataUrl = canvasHandleRef.current?.renderPrintableChart({
        negativeHips: next,
        title: prev.customTitle,
        mode: prev.mode,
        sensorFovOnly: Boolean(prev.sensorFovOnly),
        sensorEquipmentLabel: activeSensorEquipmentName,
      });
      return dataUrl ? { ...prev, dataUrl } : prev;
    });
  };

  const handleChangePrintMode = (nextMode: 'as-is' | 'inverted') => {
    if (printPreview?.source === 'lunar') {
      if (printPreview.mode === nextMode) return;
      const keepSensorOnly = Boolean(printPreview.sensorFovOnly);
      void lunarToolModalRef.current
        ?.capturePrint(nextMode, { sensorFovOnly: keepSensorOnly })
        .then((result) => {
          if (!result?.dataUrl) return;
          setPrintPreview((prev) =>
            prev
              ? {
                  ...prev,
                  dataUrl: result.dataUrl,
                  title: result.title,
                  mode: result.mode,
                  filenameBase: result.filenameBase,
                  sensorFovAvailable: Boolean(result.sensorFovAvailable),
                  sensorFovOnly: Boolean(result.sensorFovOnly),
                }
              : null
          );
        });
      return;
    }
    setPrintPreview((prev) => {
      if (!prev || prev.mode === nextMode) return prev;
      const dataUrl = canvasHandleRef.current?.renderPrintableChart({
          negativeHips: printNegativeHipsRef.current,
        title: prev.customTitle,
        mode: nextMode,
        sensorFovOnly: Boolean(prev.sensorFovOnly),
        sensorEquipmentLabel: activeSensorEquipmentName,
      });
      if (!dataUrl) return prev;
      return {
        ...prev,
        dataUrl,
        mode: nextMode,
      };
    });
  };

  const handleTogglePrintSensorFov = (checked: boolean) => {
    if (!printPreview || !printPreview.sensorFovAvailable) return;
    if (printPreview.source === 'lunar') {
      void lunarToolModalRef.current
        ?.capturePrint(printPreview.mode, { sensorFovOnly: checked })
        .then((result) => {
          if (!result?.dataUrl) return;
          setPrintPreview((prev) =>
            prev
              ? {
                  ...prev,
                  dataUrl: result.dataUrl,
                  title: result.title,
                  mode: result.mode,
                  filenameBase: result.filenameBase,
                  sensorFovAvailable: Boolean(result.sensorFovAvailable),
                  sensorFovOnly: Boolean(result.sensorFovOnly),
                }
              : null
          );
        });
      return;
    }
    setPrintPreview((prev) => {
      if (!prev) return prev;
      const dataUrl = canvasHandleRef.current?.renderPrintableChart({
          negativeHips: printNegativeHipsRef.current,
        title: prev.customTitle,
        mode: prev.mode,
        sensorFovOnly: checked,
        sensorEquipmentLabel: activeSensorEquipmentName,
      });
      if (!dataUrl) return prev;
      return {
        ...prev,
        dataUrl,
        title: checked
          ? `촬영센서 화각 인쇄 · ${activeSensorEquipmentName}`
          : prev.customTitle || 'NoxChart 인쇄용 성도',
        sensorFovOnly: checked,
      };
    });
  };

  const buildPrintFilename = (ext: 'png' | 'pdf') => {
    if (!printPreview) return `noxchart-print.${ext}`;
    const modeTag = printPreview.mode === 'as-is' ? 'asis' : 'inverted';
    const fovTag = printPreview.sensorFovOnly ? '-sensor-fov' : '';
    let name = printPreview.filenameBase
      ? `${printPreview.filenameBase}-${modeTag}.${ext}`
      : `noxchart-print-${modeTag}${fovTag}-${view.coordSystem}-ra${view.ra.toFixed(2)}-dec${view.dec.toFixed(1)}.${ext}`;
    if (printLayout !== 'landscape' || printPaper !== 'A4') {
      const suffix = `-${printPaper}-${printLayout === 'landscape' ? 'landscape' : 'notes'}.${ext}`;
      name = name.slice(0, -(ext.length + 1)) + suffix;
    }
    return name;
  };

  const handleDownloadPrintablePdf = async () => {
    if (!printPreview || printBusy) return;
    setPrintNotice(null);
    const downloadName = buildPrintFilename('pdf');
    if (printPdfUrl) {
      const link = document.createElement('a');
      link.href = printPdfUrl;
      link.download = downloadName;
      link.click();
      return;
    }
    setPrintBusy(true);
    try {
      const pageUrl =
        printPageUrl ??
        (await composePrintPage(printPreview.dataUrl, {
          paper: printPaper,
          layout: printLayout,
          notes: printNotes,
          title: printPreview.title,
        }));
      const sheet = printSheetMm(printPaper, printLayout);
      const pdfBlob = await createPrintPdfBlob(pageUrl, {
        title: printPreview.title,
        widthMm: sheet.w,
        heightMm: sheet.h,
      });
      const blobUrl = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = downloadName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
    } catch (err) {
      setPrintNotice(
        `PDF를 생성하지 못했습니다 (${err instanceof Error ? err.message : String(err)}). “PNG 저장” 후 인쇄해 주세요.`
      );
    } finally {
      setPrintBusy(false);
    }
  };

  const handlePrintPreviewNow = async () => {
    if (!printPreview || printBusy) return;
    setPrintNotice(null);
    setPrintBlockedInPreview(false);
    const sheet = printSheetMm(printPaper, printLayout);
    const desktopPrint = window.noxchartDesktop?.printImage;
    if (!desktopPrint) {
      // Browser: the dedicated .print-only sheet is what @media print shows; set the sheet size.
      const style = document.createElement('style');
      style.id = 'noxchart-print-page-size';
      style.textContent = `@page { size: ${sheet.w}mm ${sheet.h}mm; margin: 8mm; }`;
      document.getElementById(style.id)?.remove();
      document.head.appendChild(style);
      const cleanup = () => {
        style.remove();
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);

      const printed = tryBrowserWindowPrint();
      if (printed) return;

      // Sandboxed preview iframes silently ignore window.print(); open/download a sheet-sized PDF instead.
      cleanup();
      setPrintBlockedInPreview(true);
      setPrintNotice(
        '현재 프리뷰 창은 브라우저 보안 제한으로 시스템 인쇄 창을 직접 열 수 없습니다. 인쇄용 PDF를 새 탭으로 열거나 저장해서 인쇄해 주세요.'
      );
      if (printPdfUrl) {
        const link = document.createElement('a');
        link.href = printPdfUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.click();
      } else {
        void handleDownloadPrintablePdf();
      }
      return;
    }

    setPrintBusy(true);
    try {
      const pageUrl =
        printPageUrl ??
        (await composePrintPage(printPreview.dataUrl, {
          paper: printPaper,
          layout: printLayout,
          notes: printNotes,
          title: printPreview.title,
        }));
      const res = await desktopPrint({
        dataUrl: pageUrl,
        title: printPreview.title,
        landscape: printLayout === 'landscape',
        paper: printPaper,
      });
      if (!res.ok) {
        const reason = (res.reason || '').toLowerCase();
        if (reason === 'cancelled' || reason === 'canceled') return;
        setPrintNotice(
          reason.includes('no valid printers')
            ? '사용 가능한 프린터가 없습니다. 프린터를 연결하거나 “PDF 저장” 또는 “PNG 저장” 후 인쇄해 주세요.'
            : `인쇄하지 못했습니다${res.reason ? ` (${res.reason})` : ''}. “PDF 저장” 또는 “PNG 저장” 후 인쇄해 주세요.`
        );
      }
    } catch (err) {
      setPrintNotice(
        `인쇄 창을 열지 못했습니다 (${err instanceof Error ? err.message : String(err)}). “PDF 저장” 또는 “PNG 저장” 후 인쇄해 주세요.`
      );
    } finally {
      setPrintBusy(false);
    }
  };

  const handleDownloadPrintablePng = () => {
    if (!printPreview) return;
    const link = document.createElement('a');
    link.download = buildPrintFilename('png');
    link.href = printPageUrl ?? printPreview.dataUrl;
    link.click();
  };

  // Compose the final sheet (chart + optional notes box) whenever inputs change.
  useEffect(() => {
    if (!printPreview) {
      setPrintPageUrl(null);
      return;
    }
    if (printLayout === 'landscape') {
      setPrintPageUrl(printPreview.dataUrl);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      composePrintPage(printPreview.dataUrl, {
        paper: printPaper,
        layout: printLayout,
        notes: printNotes,
        title: printPreview.title,
      })
        .then((url) => {
          if (!cancelled) setPrintPageUrl(url);
        })
        .catch(() => {
          if (!cancelled) setPrintPageUrl(printPreview.dataUrl);
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [printPreview, printPaper, printLayout, printNotes]);

  // Pre-build a sheet-sized PDF blob URL so clicking Print inside a sandboxed preview iframe
  // can immediately open or download the PDF inside the same user gesture.
  useEffect(() => {
    if (!printPreview) {
      setPrintPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    const sourceUrl = printPageUrl ?? printPreview.dataUrl;
    const sheet = printSheetMm(printPaper, printLayout);
    let cancelled = false;
    setPrintPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    void createPrintPdfBlob(sourceUrl, {
      title: printPreview.title,
      widthMm: sheet.w,
      heightMm: sheet.h,
    })
      .then((blob) => {
        const nextUrl = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        setPrintPdfUrl((prev) => {
          if (prev && prev !== nextUrl) URL.revokeObjectURL(prev);
          return nextUrl;
        });
      })
      .catch(() => {
        if (!cancelled) {
          setPrintPdfUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [printPreview, printPageUrl, printPaper, printLayout]);

  useEffect(() => {
    try {
      localStorage.setItem('noxchart_print_paper_v1', printPaper);
      localStorage.setItem('noxchart_print_layout_v1', printLayout);
    } catch {
      // ignore storage errors
    }
  }, [printPaper, printLayout]);

  const handleImportLayerSettings = useCallback((bundle: LayerSettingsBundle) => {
    setLayers(bundle.layers);
    setHips(bundle.hips);
  }, []);

  const handleResetLayerSettings = useCallback(() => {
    const isHorizontal = viewRef.current.coordSystem === 'horizontal';
    pendingThemeBaselineSyncRef.current = true;
    setActiveThemeIsCustom(false);
    setLayers({
      ...DEFAULT_LAYERS,
      dsoCategories: { ...DEFAULT_LAYERS.dsoCategories },
      showGridEq: !isHorizontal,
      showGridAltAz: isHorizontal,
      showHorizon: isHorizontal,
      showTerrain: isHorizontal,
    });
    setHips({ ...DEFAULT_HIPS });
  }, []);

  const handleResetToDefaults = () => {
    lockedHzRef.current = null;
    pendingThemeBaselineSyncRef.current = true;
    setActiveThemeIsCustom(false);
    const resetObs: ObserverConfig = {
      ...DEFAULT_OBSERVER,
      timestampMs: Date.now(),
    };
    const defaultHzCenter = getDefaultHorizontalCenter(resetObs);
    handleChangeView({
      ...DEFAULT_VIEW,
      ra: defaultHzCenter.ra,
      dec: defaultHzCenter.dec,
    });
    setTheme(DEFAULT_THEME);
    setUiThemePreset(getDefaultPresetForThemeMode(DEFAULT_THEME));
    setLayers({
      ...DEFAULT_LAYERS,
      dsoCategories: { ...DEFAULT_LAYERS.dsoCategories },
    });
    setOptics({ ...DEFAULT_OPTICS });
    observerRef.current = resetObs;
    setObserver(resetObs);
    setHips({ ...DEFAULT_HIPS });
    centerLockedRef.current = false;
    setCenterLocked(false);
    solarTrailsRef.current = {};
    setSolarTrails({});
    selectedRef.current = null;
    setSelected(null);
    setDetailWindowOpen(false);
    setRightOpen(false);
    setLeftOpen(false);
    setInspectorTab('session');
    setChallengeDraft(null);
    setChallengeDraftIsNew(false);
    setChallengeDraftNotice(null);
    setSearchActive(false);
    setResetCount((c) => c + 1);
  };

  // Clicking "NoxChart" resets ONLY the camera/FOV back to initial view, keeping all settings intact
  const handleResetViewOnly = useCallback(() => {
    // Also put every movable window (wide-field inset, star hopping, info window, …) back home.
    resetAllPanelPositions();
    lockedHzRef.current = null;
    centerLockedRef.current = false;
    setCenterLocked(false);
    canvasHandleRef.current?.cancelSmoothCenter();
    const defaultHzCenter = getDefaultHorizontalCenter(observerRef.current);
    handleChangeView((prev) => ({
      ...prev,
      ra: defaultHzCenter.ra,
      dec: defaultHzCenter.dec,
      fsz: DEFAULT_VIEW.fsz,
      flipH: false,
      flipV: false,
    }));
  }, [handleChangeView]);

  const isChallengePicking = Boolean(challengeDraft);

  const chartChallenges = useMemo(() => {
    if (tourState.active || starHopCleanActive) return [];
    if (!challengeDraft) return challenges;
    const draftOverlay: ChallengeTrack = { ...challengeDraft, activeOnChart: true };
    const exists = challenges.some((t) => t.id === challengeDraft.id);
    return exists
      ? challenges.map((t) => (t.id === challengeDraft.id ? draftOverlay : t))
      : [draftOverlay, ...challenges];
  }, [challenges, challengeDraft, tourState.active, starHopCleanActive]);

  // During active tour: display ONLY constellation lines, solar system, star labels,
  // DSO labels (no symbols), and hybrid real-sky background; hide all other clutter.
  const tourAwareLayers = useMemo<LayerSettings>(() => {
    if (!tourState.active) {
      if (starHopCleanActive && effectiveLayers.highlightSessionPlan) {
        return { ...effectiveLayers, highlightSessionPlan: false };
      }
      return effectiveLayers;
    }
    return {
      ...effectiveLayers,
      showConstellationLines: true,
      showConstellationBoundaries: false,
      showConstellationNames: false,
      showSolarSystem: true,
      showSolarSun: true,
      showSolarPlanets: true,
      showSolarMoons: true,
      showSolarDwarfs: true,
      showSolarAsteroids: true,
      showSolarComets: true,
      showPlanetSurface: true,
      showSolarSystemLabels: true,
      showSolarSystemOrbits: false,
      showStarLabels: true,
      showProperStarNames: true,
      showDso: true,
      showMessierCatalog: true,
      showCaldwellCatalog: true,
      showNgcIcCatalog: false,
      showDsoLabels: true,
      hideDsoSymbols: true,
      showDoubleStars: false,
      showDoublePairs: false,
      showMultipleStars: false,
      showDoubleStarLabels: false,
      showNebulaContours: false,
      showMilkyWay: false,
      showGridEq: false,
      showGridAltAz: false,
      showHorizon: false,
      showTerrain: false,
      showEcliptic: false,
      showLunarOrbit: false,
      showCelestialPoles: false,
      showFieldStars: false,
      highlightSessionPlan: false,
    };
  }, [tourState.active, starHopCleanActive, effectiveLayers]);

  const sunAltDeg = useMemo(() => {
    const sunBody = getSolarSystemBodies(observer.timestampMs).find((b) => b.id === 'Sun');
    if (!sunBody) return -90;
    const lstDeg = getLSTDeg(observer.timestampMs, observer.lon);
    return equatorialToHorizontal(sunBody.ra, sunBody.dec, lstDeg, observer.lat).altDeg;
  }, [observer.timestampMs, observer.lat, observer.lon]);

  const viewCenterAltDeg = useMemo(() => {
    if (view.coordSystem === 'horizontal') return view.dec;
    const lstDeg = getLSTDeg(observer.timestampMs, observer.lon);
    return equatorialToHorizontal(view.ra * 15, view.dec, lstDeg, observer.lat).altDeg;
  }, [view.coordSystem, view.ra, view.dec, observer.timestampMs, observer.lat, observer.lon]);

  const tourAwareHips = useMemo<HipsSettings>(() => {
    if (tourState.active) {
      return {
        ...effectiveHips,
        enabled: true,
        opacity: Math.max(effectiveHips.opacity, 0.78),
      };
    }
    if (starHopCleanActive) {
      return {
        ...effectiveHips,
        enabled: false,
      };
    }
    if (effectiveHips.enabled && effectiveHips.linkToMagLimit) {
      const evaluated = evaluateMagLinkedHips({
        baseOpacity: effectiveHips.opacity,
        fszDeg: view.fsz,
        magOffset: effectiveLayers.magOffset,
        bortleEnabled: Boolean(observer.bortleEnabled),
        bortleClass: observer.bortleClass ?? 4,
        twilightEnabled: Boolean(effectiveLayers.showDayNightTwilight),
        sunAltDeg,
        extinctionEnabled: Boolean(effectiveLayers.showAtmosphericExtinction),
        extinctionCoeff: effectiveLayers.extinctionCoeff ?? 0.25,
        viewCenterAltDeg,
      });
      return {
        ...effectiveHips,
        opacity: evaluated.effectiveOpacity,
      };
    }
    return effectiveHips;
  }, [
    tourState.active,
    starHopCleanActive,
    effectiveHips,
    view.fsz,
    effectiveLayers.magOffset,
    effectiveLayers.showDayNightTwilight,
    effectiveLayers.showAtmosphericExtinction,
    effectiveLayers.extinctionCoeff,
    observer.bortleEnabled,
    observer.bortleClass,
    sunAltDeg,
    viewCenterAltDeg,
  ]);

  const tourAwareOptics = useMemo<OpticsSettings>(() => {
    const resolvedSensorLabel =
      optics.sensorEquipmentLabel && optics.sensorEquipmentLabel.trim()
        ? optics.sensorEquipmentLabel.trim()
        : activeSensorEquipmentName && !activeSensorEquipmentName.startsWith('FOV_')
        ? activeSensorEquipmentName
        : undefined;
    if (!tourState.active) {
      if (starHopCleanActive && optics.showStarHop) {
        return {
          ...optics,
          sensorEquipmentLabel: resolvedSensorLabel,
          showStarHop: false,
        };
      }
      return resolvedSensorLabel === optics.sensorEquipmentLabel
        ? optics
        : { ...optics, sensorEquipmentLabel: resolvedSensorLabel };
    }
    return {
      ...optics,
      sensorEquipmentLabel: resolvedSensorLabel,
      showCrosshair: false,
      showTelrad: false,
      showFinder7x50: false,
      showEyepiece: false,
      showSensorBox: false,
      showStarHop: false,
      showSelectionMark: false,
      showFinderInset: false,
    };
  }, [tourState.active, starHopCleanActive, optics, activeSensorEquipmentName]);

  const tourAwareAsterismStore = useMemo<AsterismStoreState>(() => {
    if (!tourState.active && !starHopCleanActive) return asterismStore;
    return {
      ...asterismStore,
      objects: [],
    };
  }, [tourState.active, starHopCleanActive, asterismStore]);

  // ---------------------------------------------------------------------------
  // Custom Asterism & Star Chain Drawing Handlers (Group > Asterism > Shape)
  // ---------------------------------------------------------------------------
  const commitAsterismMutation = useCallback(
    (mutator: (prev: AsterismStoreState) => AsterismStoreState) => {
      const prev = asterismStoreRef.current;
      const next = mutator(prev);
      if (next === prev) return;
      setAsterismPast((hist) => [
        ...hist.slice(-49),
        {
          layers: prev.layers,
          activeLayerId: prev.activeLayerId,
          asterisms: prev.asterisms,
          activeAsterismId: prev.activeAsterismId,
          objects: prev.objects,
        },
      ]);
      setAsterismFuture([]);
      asterismStoreRef.current = next;
      setAsterismStore(next);
    },
    []
  );

  const handleUndoAsterism = useCallback(() => {
    setAsterismPast((past) => {
      if (past.length === 0) return past;
      const prevSnap = past[past.length - 1];
      const cur = asterismStoreRef.current;
      setAsterismFuture((fut) => [
        {
          layers: cur.layers,
          activeLayerId: cur.activeLayerId,
          asterisms: cur.asterisms,
          activeAsterismId: cur.activeAsterismId,
          objects: cur.objects,
        },
        ...fut.slice(0, 49),
      ]);
      const restored: AsterismStoreState = {
        ...cur,
        layers: prevSnap.layers,
        activeLayerId: prevSnap.activeLayerId,
        asterisms: prevSnap.asterisms,
        activeAsterismId: prevSnap.activeAsterismId,
        objects: prevSnap.objects,
      };
      asterismStoreRef.current = restored;
      setAsterismStore(restored);
      setAsterismDraft(null);
      return past.slice(0, -1);
    });
  }, []);

  const handleRedoAsterism = useCallback(() => {
    setAsterismFuture((fut) => {
      if (fut.length === 0) return fut;
      const nextSnap = fut[0];
      const cur = asterismStoreRef.current;
      setAsterismPast((past) => [
        ...past.slice(-49),
        {
          layers: cur.layers,
          activeLayerId: cur.activeLayerId,
          asterisms: cur.asterisms,
          activeAsterismId: cur.activeAsterismId,
          objects: cur.objects,
        },
      ]);
      const restored: AsterismStoreState = {
        ...cur,
        layers: nextSnap.layers,
        activeLayerId: nextSnap.activeLayerId,
        asterisms: nextSnap.asterisms,
        activeAsterismId: nextSnap.activeAsterismId,
        objects: nextSnap.objects,
      };
      asterismStoreRef.current = restored;
      setAsterismStore(restored);
      setAsterismDraft(null);
      return fut.slice(1);
    });
  }, []);

  const ensureWorkingAsterism = (
    prev: AsterismStoreState
  ): { state: AsterismStoreState; asterism: AsterismGroup } => {
    if (prev.activeAsterismId) {
      const found = prev.asterisms.find((g) => g.id === prev.activeAsterismId);
      if (found) {
        return { state: prev, asterism: found };
      }
    }
    const newGrp: AsterismGroup = {
      id: makeAsterismId('grp'),
      layerId: prev.activeLayerId,
      name: getNextAsterismGroupName(prev.asterisms),
      visible: true,
      visibleFovRange: [
        prev.settings.defaultVisibleFovRange[0],
        prev.settings.defaultVisibleFovRange[1],
      ],
      createdAt: Date.now(),
    };
    return {
      state: {
        ...prev,
        layers: prev.layers.map((l) =>
          l.id === prev.activeLayerId ? { ...l, visible: true } : l
        ),
        asterisms: [...prev.asterisms, newGrp],
        activeAsterismId: newGrp.id,
      },
      asterism: newGrp,
    };
  };

  const handleChangeAsterismTool = useCallback((tool: AsterismTool) => {
    setAsterismDraft(null);
    setAsterismTool((prev) => {
      const next = tool !== 'select' && prev === tool ? 'select' : tool;
      if (next !== 'select') {
        setAsterismSelectedId(null);
      }
      return next;
    });
  }, []);

  const handleCloseAsterismMode = useCallback(() => {
    setAsterismDraft(null);
    setAsterismSelectedId(null);
    setAsterismTool('select');
    setAsterismPopover('none');
    setAsterismMode(false);
  }, []);

  const handleSelectAsterism = useCallback((id: string | null) => {
    setAsterismSelectedId(id);
    if (id) {
      const obj = asterismStoreRef.current.objects.find((o) => o.id === id);
      if (obj && obj.asterismId && asterismStoreRef.current.activeAsterismId !== obj.asterismId) {
        setAsterismStore((prev) => {
          const next = { ...prev, activeAsterismId: obj.asterismId };
          asterismStoreRef.current = next;
          return next;
        });
      }
    }
  }, []);

  const handleSetActiveAsterism = useCallback((asterismId: string | null) => {
    const cur = asterismStoreRef.current;
    if (asterismId === null || cur.asterisms.some((g) => g.id === asterismId)) {
      const grp = asterismId ? cur.asterisms.find((g) => g.id === asterismId) : null;
      asterismStoreRef.current = {
        ...cur,
        activeAsterismId: asterismId,
        activeLayerId: grp ? grp.layerId : cur.activeLayerId,
      };
    }
    setAsterismStore((prev) => {
      if (asterismId !== null && !prev.asterisms.some((g) => g.id === asterismId)) return prev;
      const grp = asterismId ? prev.asterisms.find((g) => g.id === asterismId) : null;
      const next: AsterismStoreState = {
        ...prev,
        activeAsterismId: asterismId,
        activeLayerId: grp ? grp.layerId : prev.activeLayerId,
      };
      asterismStoreRef.current = next;
      return next;
    });
  }, []);

  const handleOpenAsterismLayers = useCallback(
    (asterismId: string) => {
      handleSetActiveAsterism(asterismId);
      setAsterismSelectedId(null);
      setAsterismDraft(null);
      setAsterismTool('select');
      setDetailWindowOpen(false);
      setAsterismMode(true);
      setAsterismPopover('layers');
    },
    [handleSetActiveAsterism]
  );

  const handleOpenAsterismShapeProps = useCallback(
    (asterismId: string, objectId: string) => {
      handleSetActiveAsterism(asterismId);
      setAsterismSelectedId(objectId);
      setAsterismDraft(null);
      setAsterismTool('select');
      setDetailWindowOpen(false);
      setAsterismMode(true);
      setAsterismPopover('props');
    },
    [handleSetActiveAsterism]
  );

  const [newAsterismModalLayerId, setNewAsterismModalLayerId] = useState<string | null>(null);

  const handleCreateAsterismGroup = useCallback(
    (name?: string, layerId?: string, category?: AsterismCategory): string => {
      const cur = asterismStoreRef.current;
      const resolvedLayerId =
        layerId && cur.layers.some((l) => l.id === layerId) ? layerId : cur.activeLayerId;
      const newGrp: AsterismGroup = {
        id: makeAsterismId('grp'),
        layerId: resolvedLayerId,
        name: name?.trim() || getNextAsterismGroupName(cur.asterisms),
        category: category ?? 'asterism',
        visible: true,
        visibleFovRange: [
          cur.settings.defaultVisibleFovRange[0],
          cur.settings.defaultVisibleFovRange[1],
        ],
        createdAt: Date.now(),
      };
      commitAsterismMutation((prev) => ({
        ...prev,
        layers: prev.layers.map((l) =>
          l.id === resolvedLayerId ? { ...l, visible: true } : l
        ),
        activeLayerId: resolvedLayerId,
        asterisms: [...prev.asterisms, newGrp],
        activeAsterismId: newGrp.id,
      }));
      setAsterismSelectedId(null);
      setAsterismDraft(null);
      return newGrp.id;
    },
    [commitAsterismMutation]
  );

  const handleRequestNewAsterism = useCallback((defaultLayerId?: string) => {
    const cur = asterismStoreRef.current;
    const resolved =
      defaultLayerId && cur.layers.some((l) => l.id === defaultLayerId)
        ? defaultLayerId
        : cur.activeLayerId;
    setNewAsterismModalLayerId(resolved);
  }, []);

  const handleConfirmNewAsterismModal = useCallback(
    (payload: { name: string; category: AsterismCategory; layerId: string }) => {
      handleCreateAsterismGroup(payload.name, payload.layerId, payload.category);
      setNewAsterismModalLayerId(null);
      setDetailWindowOpen(false);
      setAsterismDraft(null);
      setAsterismTool('select');
      setAsterismPopover('none');
      setAsterismMode(true);
    },
    [handleCreateAsterismGroup]
  );

  const handleStartNewAsterismFromStar = useCallback(
    (vertex: AsterismVertex) => {
      handleCreateAsterismGroup();
      setAsterismTool('polyline');
      setAsterismDraft({ type: 'polyline', vertices: [vertex] });
    },
    [handleCreateAsterismGroup]
  );

  const handleUpdateAsterismGroup = useCallback(
    (asterismId: string, patch: Partial<AsterismGroup>) => {
      commitAsterismMutation((prev) => {
        const nextAsterisms = prev.asterisms.map((g) =>
          g.id === asterismId ? { ...g, ...patch } : g
        );
        const nextObjects =
          patch.layerId !== undefined
            ? prev.objects.map((o) =>
                o.asterismId === asterismId ? { ...o, layerId: patch.layerId! } : o
              )
            : prev.objects;
        return {
          ...prev,
          activeLayerId:
            patch.layerId !== undefined && prev.activeAsterismId === asterismId
              ? patch.layerId
              : prev.activeLayerId,
          asterisms: nextAsterisms,
          objects: nextObjects,
        };
      });
    },
    [commitAsterismMutation]
  );

  const handleDeleteAsterismGroup = useCallback(
    async (asterismId: string): Promise<boolean> => {
      const cur = asterismStoreRef.current;
      const target = cur.asterisms.find((g) => g.id === asterismId);
      if (!target) return false;
      const childCount = cur.objects.filter((o) => o.asterismId === asterismId).length;
      const ok = await requestConfirm({
        title: '그리기 삭제 확인',
        message: `‘${target.name}’ 그리기를 삭제하시겠습니까?`,
        detail:
          childCount > 0
            ? `이 그리기에 포함된 도형 요소 ${childCount}개도 함께 삭제됩니다.`
            : undefined,
        confirmLabel: '삭제',
      });
      if (!ok) return false;
      const wasActiveAsterism = asterismStoreRef.current.activeAsterismId === asterismId;
      commitAsterismMutation((prev) => {
        const remainingAsterisms = prev.asterisms.filter((g) => g.id !== asterismId);
        const remainingObjects = prev.objects.filter((o) => o.asterismId !== asterismId);
        return {
          ...prev,
          asterisms: remainingAsterisms,
          activeAsterismId: prev.activeAsterismId === asterismId ? null : prev.activeAsterismId,
          objects: remainingObjects,
        };
      });
      if (wasActiveAsterism) {
        handleCloseAsterismMode();
      } else {
        setAsterismSelectedId((sel) => {
          if (!sel) return null;
          const stillExists = asterismStoreRef.current.objects.some((o) => o.id === sel);
          return stillExists ? sel : null;
        });
      }
      return true;
    },
    [commitAsterismMutation, handleCloseAsterismMode, requestConfirm]
  );

  const handleToggleAsterismGroupVisible = useCallback((asterismId: string) => {
    setAsterismStore((prev) => {
      const target = prev.asterisms.find((g) => g.id === asterismId);
      if (!target) return prev;
      const nextAsterisms = prev.asterisms.map((g) =>
        g.id === asterismId ? { ...g, visible: !g.visible } : g
      );
      const anySiblingVisible = nextAsterisms.some(
        (g) => g.layerId === target.layerId && g.visible
      );
      const nextLayers = prev.layers.map((l) =>
        l.id === target.layerId ? { ...l, visible: anySiblingVisible } : l
      );
      const next: AsterismStoreState = {
        ...prev,
        layers: nextLayers,
        asterisms: nextAsterisms,
      };
      asterismStoreRef.current = next;
      return next;
    });
  }, []);

  const handleApplyDefaultsToAsterismGroup = useCallback(
    (asterismId: string) => {
      commitAsterismMutation((prev) => {
        const s = prev.settings;
        const hasAny = prev.objects.some((o) => o.asterismId === asterismId);
        if (!hasAny) return prev;
        return {
          ...prev,
          objects: prev.objects.map((o) =>
            o.asterismId === asterismId
              ? {
                  ...o,
                  lineWidth: s.defaultLineWidth,
                  opacity: s.defaultOpacity,
                  textSize: s.defaultTextSize,
                  textOpacity: s.defaultTextOpacity,
                }
              : o
          ),
        };
      });
    },
    [commitAsterismMutation]
  );

  const handleSaveAsterismGroupView = useCallback(
    (asterismId: string) => {
      const v = viewRef.current;
      const savedView = {
        raDeg: (((v.ra * 15) % 360) + 360) % 360,
        decDeg: Math.max(-90, Math.min(90, v.dec)),
        fsz: Math.max(0.05, Math.min(180, v.fsz)),
      };
      handleUpdateAsterismGroup(asterismId, { savedView });
    },
    [handleUpdateAsterismGroup]
  );

  const handleCreateAsterismCircle = useCallback(
    (
      center: AsterismVertex,
      radiusDeg: number,
      linkedOptions?: {
        lineWidth?: number;
        opacity?: number;
        linkedTitle?: string;
        linkedTitleDirection?: OpticsLabelDirection;
      },
      explicitEdge?: AsterismVertex
    ) => {
      const safeR = Math.max(0.01, Math.min(89, radiusDeg));
      const edgePt =
        explicitEdge ??
        (() => {
          const p = destinationPointSpherical(center.raDeg, center.decDeg, 90, safeR);
          return { raDeg: p.raDeg, decDeg: p.decDeg };
        })();
      let createdId = '';
      commitAsterismMutation((prev) => {
        const { state: base, asterism } = ensureWorkingAsterism(prev);
        const s = base.settings;
        const newObj: AsterismObject = {
          id: makeAsterismId('cir'),
          layerId: asterism.layerId,
          asterismId: asterism.id,
          type: 'circle',
          vertices: [center, edgePt],
          radiusDeg: safeR,
          color: s.defaultColor,
          lineWidth: linkedOptions?.lineWidth ?? s.defaultLineWidth,
          opacity: linkedOptions?.opacity ?? s.defaultOpacity,
          lineStyle: s.defaultLineStyle,
          smooth: false,
          fillAlpha: s.defaultCircleFillEnabled ? s.defaultFillAlpha : 0,
          visibleFovRange: [asterism.visibleFovRange[0], asterism.visibleFovRange[1]],
          label: getNextShapeName('circle', false, base.objects, asterism.id),
          linkedTitle: linkedOptions?.linkedTitle,
          linkedTitleDirection: linkedOptions?.linkedTitleDirection,
          labelAnchor: s.defaultLabelAnchor,
          createdAt: Date.now(),
        };
        createdId = newObj.id;
        return {
          ...base,
          layers: base.layers.map((l) =>
            l.id === asterism.layerId ? { ...l, visible: true } : l
          ),
          asterisms: base.asterisms.map((g) =>
            g.id === asterism.id ? { ...g, visible: true } : g
          ),
          objects: [...base.objects, newObj],
        };
      });
      setAsterismDraft(null);
      if (createdId) setAsterismSelectedId(createdId);
    },
    [commitAsterismMutation]
  );

  const finalizeAsterismVertices = useCallback(
    (
      tool: 'polyline' | 'polygon' | 'circle' | 'arrow' | 'divider',
      rawVertices: AsterismVertex[]
    ) => {
      if (tool === 'circle') {
        if (rawVertices.length < 2) {
          setAsterismDraft(null);
          return;
        }
        const rDeg = angularDistanceDeg(
          rawVertices[0].raDeg,
          rawVertices[0].decDeg,
          rawVertices[1].raDeg,
          rawVertices[1].decDeg
        );
        handleCreateAsterismCircle(rawVertices[0], Math.max(0.02, rDeg), undefined, rawVertices[1]);
        return;
      }

      const cleaned: AsterismVertex[] = [];
      for (const v of rawVertices) {
        const last = cleaned[cleaned.length - 1];
        if (!last || angularDistanceDeg(last.raDeg, last.decDeg, v.raDeg, v.decDeg) > 0.0004) {
          cleaned.push(v);
        }
      }
      const minPts = tool === 'polygon' ? 3 : 2;
      if (cleaned.length < minPts) {
        setAsterismDraft(null);
        return;
      }
      let createdId = '';
      commitAsterismMutation((prev) => {
        const { state: base, asterism } = ensureWorkingAsterism(prev);
        const s = base.settings;
        const smooth = tool === 'polyline' ? s.defaultSmooth : false;
        const newObj: AsterismObject = {
          id: makeAsterismId('ast'),
          layerId: asterism.layerId,
          asterismId: asterism.id,
          type: tool,
          vertices: cleaned,
          color: s.defaultColor,
          lineWidth: s.defaultLineWidth,
          opacity: s.defaultOpacity,
          lineStyle: s.defaultLineStyle,
          smooth,
          fillAlpha: tool === 'polygon' ? s.defaultFillAlpha : undefined,
          extensionFactor: tool === 'arrow' ? s.defaultExtensionFactor : undefined,
          arrowStart: tool === 'arrow' ? Boolean(s.defaultArrowStart) : undefined,
          arrowEnd: tool === 'arrow' ? s.defaultArrowEnd !== false : undefined,
          divisionCount: tool === 'divider' ? s.defaultDivisionCount : undefined,
          divisionShowLabels:
            tool === 'divider' ? s.defaultDivisionShowLabels !== false : undefined,
          divisionReverseLabels:
            tool === 'divider' ? Boolean(s.defaultDivisionReverseLabels) : undefined,
          visibleFovRange: [asterism.visibleFovRange[0], asterism.visibleFovRange[1]],
          label: getNextShapeName(tool, smooth, base.objects, asterism.id),
          labelAnchor: s.defaultLabelAnchor,
          createdAt: Date.now(),
        };
        createdId = newObj.id;
        return {
          ...base,
          layers: base.layers.map((l) =>
            l.id === asterism.layerId ? { ...l, visible: true } : l
          ),
          asterisms: base.asterisms.map((g) =>
            g.id === asterism.id ? { ...g, visible: true } : g
          ),
          objects: [...base.objects, newObj],
        };
      });
      setAsterismDraft(null);
      if (createdId) setAsterismSelectedId(createdId);
    },
    [commitAsterismMutation, handleCreateAsterismCircle]
  );

  const handleAddAsterismDraftPoint = useCallback(
    (vertex: AsterismVertex) => {
      if (
        asterismTool !== 'polyline' &&
        asterismTool !== 'polygon' &&
        asterismTool !== 'circle' &&
        asterismTool !== 'arrow' &&
        asterismTool !== 'divider'
      ) {
        return;
      }
      if (!asterismDraft || asterismDraft.type !== asterismTool) {
        setAsterismDraft({ type: asterismTool, vertices: [vertex] });
        return;
      }
      const last = asterismDraft.vertices[asterismDraft.vertices.length - 1];
      if (last && angularDistanceDeg(last.raDeg, last.decDeg, vertex.raDeg, vertex.decDeg) < 0.0002) {
        return;
      }
      const nextVerts = [...asterismDraft.vertices, vertex];
      if (asterismTool === 'arrow' && nextVerts.length >= 2) {
        finalizeAsterismVertices('arrow', nextVerts);
        return;
      }
      if (asterismTool === 'divider' && nextVerts.length >= 2) {
        finalizeAsterismVertices('divider', nextVerts);
        return;
      }
      if (asterismTool === 'circle' && nextVerts.length >= 2) {
        finalizeAsterismVertices('circle', nextVerts);
        return;
      }
      setAsterismDraft({ type: asterismTool, vertices: nextVerts });
    },
    [asterismTool, asterismDraft, finalizeAsterismVertices]
  );

  const handleFinishAsterismDraft = useCallback(() => {
    if (!asterismDraft) return;
    finalizeAsterismVertices(asterismDraft.type, asterismDraft.vertices);
  }, [asterismDraft, finalizeAsterismVertices]);

  const handleUndoAsterismDraftPoint = useCallback(() => {
    setAsterismDraft((prev) => {
      if (!prev) return null;
      if (prev.vertices.length <= 1) return null;
      return { ...prev, vertices: prev.vertices.slice(0, -1) };
    });
  }, []);

  const handleCancelAsterismDraft = useCallback(() => {
    setAsterismDraft(null);
  }, []);

  const handleCreateAsterismLabel = useCallback(
    (vertex: AsterismVertex) => {
      let createdId = '';
      commitAsterismMutation((prev) => {
        const { state: base, asterism } = ensureWorkingAsterism(prev);
        const s = base.settings;
        const newObj: AsterismObject = {
          id: makeAsterismId('lbl'),
          layerId: asterism.layerId,
          asterismId: asterism.id,
          type: 'label',
          vertices: [vertex],
          color: s.defaultColor,
          lineWidth: s.defaultLineWidth,
          opacity: s.defaultOpacity,
          textOpacity: s.defaultTextOpacity,
          textSize: s.defaultTextSize,
          lineStyle: 'solid',
          smooth: false,
          visibleFovRange: [asterism.visibleFovRange[0], asterism.visibleFovRange[1]],
          label: getNextShapeName('label', false, base.objects, asterism.id),
          memo: vertex.starName ? `${vertex.starName}` : '관측 텍스트',
          labelAnchor: s.defaultLabelAnchor,
          createdAt: Date.now(),
        };
        createdId = newObj.id;
        return {
          ...base,
          layers: base.layers.map((l) =>
            l.id === asterism.layerId ? { ...l, visible: true } : l
          ),
          asterisms: base.asterisms.map((g) =>
            g.id === asterism.id ? { ...g, visible: true } : g
          ),
          objects: [...base.objects, newObj],
        };
      });
      if (createdId) setAsterismSelectedId(createdId);
      setAsterismTool('select');
    },
    [commitAsterismMutation]
  );

  const handleCreateAsterismNote = useCallback(
    (vertex: AsterismVertex): string => {
      let createdId = '';
      commitAsterismMutation((prev) => {
        const { state: base, asterism } = ensureWorkingAsterism(prev);
        const s = base.settings;
        const defaultTitle = vertex.starName
          ? `${vertex.starName}`
          : getNextShapeName('note', false, base.objects, asterism.id);
        const newObj: AsterismObject = {
          id: makeAsterismId('note'),
          layerId: asterism.layerId,
          asterismId: asterism.id,
          type: 'note',
          vertices: [vertex],
          color: s.defaultColor,
          lineWidth: s.defaultLineWidth,
          opacity: s.defaultOpacity,
          textOpacity: s.defaultTextOpacity,
          textSize: Math.min(24, Math.max(8, Math.round(s.defaultTextSize ?? 11))),
          noteBgColor: s.defaultNoteBgColor ?? '#1E293B',
          noteBgOpacity: s.defaultNoteBgOpacity ?? 0.92,
          noteWidthPx: s.defaultNoteWidthPx ?? 185,
          noteRefFovDeg: Number(Math.max(0.02, Math.min(180, viewRef.current.fsz)).toFixed(4)),
          noteCollapsed: false,
          lineStyle: 'solid',
          smooth: false,
          visibleFovRange: [asterism.visibleFovRange[0], asterism.visibleFovRange[1]],
          label: defaultTitle,
          memo: '',
          labelAnchor: s.defaultLabelAnchor,
          createdAt: Date.now(),
        };
        createdId = newObj.id;
        return {
          ...base,
          layers: base.layers.map((l) =>
            l.id === asterism.layerId ? { ...l, visible: true } : l
          ),
          asterisms: base.asterisms.map((g) =>
            g.id === asterism.id ? { ...g, visible: true } : g
          ),
          objects: [...base.objects, newObj],
        };
      });
      if (createdId) {
        setAsterismSelectedId(createdId);
      }
      setAsterismTool('select');
      return createdId;
    },
    [commitAsterismMutation]
  );

  const handleLiveEditAsterismNote = useCallback((objectId: string, memo: string) => {
    const cur = asterismStoreRef.current;
    if (!asterismDragSnapRef.current) {
      asterismDragSnapRef.current = {
        layers: cur.layers,
        activeLayerId: cur.activeLayerId,
        asterisms: cur.asterisms,
        activeAsterismId: cur.activeAsterismId,
        objects: cur.objects,
      };
    }
    const next: AsterismStoreState = {
      ...cur,
      objects: cur.objects.map((o) =>
        o.id === objectId && o.type === 'note' ? { ...o, memo } : o
      ),
    };
    asterismStoreRef.current = next;
    setAsterismStore(next);
  }, []);

  const handleToggleAsterismNoteCollapsed = useCallback((objectId: string) => {
    setAsterismStore((prev) => {
      let changed = false;
      const objects = prev.objects.map((o) => {
        if (o.id !== objectId || o.type !== 'note') return o;
        changed = true;
        return { ...o, noteCollapsed: !o.noteCollapsed };
      });
      if (!changed) return prev;
      const next = { ...prev, objects };
      asterismStoreRef.current = next;
      return next;
    });
  }, []);

  const handleMoveAsterismVertex = useCallback(
    (objectId: string, vertexIndex: number, vertex: AsterismVertex) => {
      const cur = asterismStoreRef.current;
      if (!asterismDragSnapRef.current) {
        asterismDragSnapRef.current = {
          layers: cur.layers,
          activeLayerId: cur.activeLayerId,
          asterisms: cur.asterisms,
          activeAsterismId: cur.activeAsterismId,
          objects: cur.objects,
        };
      }
      const next: AsterismStoreState = {
        ...cur,
        objects: cur.objects.map((o) => {
          if (o.id !== objectId) return o;
          if (o.type === 'circle') {
            if (vertexIndex === 0) {
              const rDeg = getCircleRadiusDeg(o);
              const edge = destinationPointSpherical(vertex.raDeg, vertex.decDeg, 90, rDeg);
              return {
                ...o,
                vertices: [vertex, { raDeg: edge.raDeg, decDeg: edge.decDeg }],
                radiusDeg: rDeg,
              };
            }
            if (vertexIndex === 1 && o.vertices[0]) {
              const newR = Math.max(
                0.01,
                angularDistanceDeg(
                  o.vertices[0].raDeg,
                  o.vertices[0].decDeg,
                  vertex.raDeg,
                  vertex.decDeg
                )
              );
              return {
                ...o,
                vertices: [o.vertices[0], vertex],
                radiusDeg: newR,
              };
            }
            return o;
          }
          if (vertexIndex < 0 || vertexIndex >= o.vertices.length) return o;
          const verts = o.vertices.slice();
          verts[vertexIndex] = vertex;
          return { ...o, vertices: verts };
        }),
      };
      asterismStoreRef.current = next;
      setAsterismStore(next);
    },
    []
  );

  const handleCommitAsterismDrag = useCallback(() => {
    const snap = asterismDragSnapRef.current;
    asterismDragSnapRef.current = null;
    if (!snap) return;
    setAsterismPast((hist) => [...hist.slice(-49), snap]);
    setAsterismFuture([]);
  }, []);

  const handleInsertAsterismVertex = useCallback(
    (objectId: string, segmentIndex: number, vertex: AsterismVertex) => {
      commitAsterismMutation((prev) => ({
        ...prev,
        objects: prev.objects.map((o) => {
          if (o.id !== objectId || o.type === 'circle') return o;
          const verts = o.vertices.slice();
          verts.splice(segmentIndex + 1, 0, vertex);
          return { ...o, vertices: verts };
        }),
      }));
    },
    [commitAsterismMutation]
  );

  const handleDeleteAsterismVertex = useCallback(
    async (objectId: string, vertexIndex: number): Promise<boolean> => {
      const target = asterismStoreRef.current.objects.find((o) => o.id === objectId);
      if (!target || target.type === 'label' || target.type === 'note' || target.type === 'circle') {
        return false;
      }
      const minV = target.type === 'polygon' ? 3 : 2;
      if (target.vertices.length <= minV) return false;
      const ok = await requestConfirm({
        title: '꼭짓점 삭제 확인',
        message: `‘${target.label || '도형 요소'}’의 ${vertexIndex + 1}번 꼭짓점을 삭제하시겠습니까?`,
        confirmLabel: '삭제',
      });
      if (!ok) return false;
      commitAsterismMutation((prev) => {
        const curTarget = prev.objects.find((o) => o.id === objectId);
        if (
          !curTarget ||
          curTarget.type === 'label' ||
          curTarget.type === 'note' ||
          curTarget.type === 'circle'
        ) {
          return prev;
        }
        const curMinV = curTarget.type === 'polygon' ? 3 : 2;
        if (curTarget.vertices.length <= curMinV) return prev;
        return {
          ...prev,
          objects: prev.objects.map((o) =>
            o.id === objectId
              ? { ...o, vertices: o.vertices.filter((_, idx) => idx !== vertexIndex) }
              : o
          ),
        };
      });
      return true;
    },
    [commitAsterismMutation, requestConfirm]
  );

  const handleUpdateAsterismObject = useCallback(
    (id: string, patch: Partial<AsterismObject>) => {
      commitAsterismMutation((prev) => ({
        ...prev,
        objects: prev.objects.map((o) => {
          if (o.id !== id) return o;
          const nextObj = { ...o, ...patch };
          if (
            nextObj.type === 'circle' &&
            patch.radiusDeg !== undefined &&
            nextObj.vertices[0]
          ) {
            const edge = destinationPointSpherical(
              nextObj.vertices[0].raDeg,
              nextObj.vertices[0].decDeg,
              90,
              patch.radiusDeg
            );
            nextObj.vertices = [nextObj.vertices[0], { raDeg: edge.raDeg, decDeg: edge.decDeg }];
          }
          return nextObj;
        }),
      }));
    },
    [commitAsterismMutation]
  );

  const handleDeleteAsterismObject = useCallback(
    async (id: string): Promise<boolean> => {
      const target = asterismStoreRef.current.objects.find((o) => o.id === id);
      if (!target) return false;
      const ok = await requestConfirm({
        title: '도형 삭제 확인',
        message: `‘${target.label || '도형 요소'}’를 삭제하시겠습니까?`,
        confirmLabel: '삭제',
      });
      if (!ok) return false;
      commitAsterismMutation((prev) => ({
        ...prev,
        objects: prev.objects.filter((o) => o.id !== id),
      }));
      setAsterismSelectedId((cur) => (cur === id ? null : cur));
      return true;
    },
    [commitAsterismMutation, requestConfirm]
  );

  const handleUpdateAsterismSettings = useCallback(
    (patch: Partial<AsterismStoreState['settings']>) => {
      setAsterismStore((prev) => {
        const next: AsterismStoreState = {
          ...prev,
          settings: { ...prev.settings, ...patch },
        };
        asterismStoreRef.current = next;
        return next;
      });
    },
    []
  );

  const handleSetAsterismActiveLayer = useCallback((layerId: string) => {
    setAsterismStore((prev) => {
      if (!prev.layers.some((l) => l.id === layerId)) return prev;
      const next = { ...prev, activeLayerId: layerId };
      asterismStoreRef.current = next;
      return next;
    });
  }, []);

  const handleToggleAsterismLayerVisible = useCallback((layerId: string) => {
    setAsterismStore((prev) => {
      const targetLayer = prev.layers.find((l) => l.id === layerId);
      if (!targetLayer) return prev;
      const layerAsterisms = prev.asterisms.filter((g) => g.layerId === layerId);
      const allGroupVisible =
        layerAsterisms.length > 0
          ? targetLayer.visible && layerAsterisms.every((g) => g.visible)
          : targetLayer.visible;
      const nextVisible = !allGroupVisible;
      const next: AsterismStoreState = {
        ...prev,
        layers: prev.layers.map((l) =>
          l.id === layerId ? { ...l, visible: nextVisible } : l
        ),
        asterisms: prev.asterisms.map((g) =>
          g.layerId === layerId ? { ...g, visible: nextVisible } : g
        ),
      };
      asterismStoreRef.current = next;
      return next;
    });
  }, []);

  const handleSetAllAsterismLayersVisible = useCallback((visible: boolean) => {
    setAsterismStore((prev) => {
      const next: AsterismStoreState = {
        ...prev,
        layers: prev.layers.map((l) => ({ ...l, visible })),
        asterisms: prev.asterisms.map((g) => ({ ...g, visible })),
      };
      asterismStoreRef.current = next;
      return next;
    });
  }, []);

  const handleCreateAsterismLayer = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const newLayer: AsterismLayer = {
        id: makeAsterismId('layer'),
        name: trimmed,
        visible: true,
        createdAt: Date.now(),
      };
      commitAsterismMutation((prev) => ({
        ...prev,
        layers: [...prev.layers, newLayer],
        activeLayerId: newLayer.id,
      }));
    },
    [commitAsterismMutation]
  );

  const handleRenameAsterismLayer = useCallback(
    (layerId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      commitAsterismMutation((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => (l.id === layerId ? { ...l, name: trimmed } : l)),
      }));
    },
    [commitAsterismMutation]
  );

  const handleDeleteAsterismLayer = useCallback(
    async (layerId: string): Promise<boolean> => {
      const cur = asterismStoreRef.current;
      if (cur.layers.length <= 1) return false;
      const target = cur.layers.find((l) => l.id === layerId);
      if (!target) return false;
      const grpCount = cur.asterisms.filter((g) => g.layerId === layerId).length;
      const ok = await requestConfirm({
        title: '그리기 그룹 삭제 확인',
        message: `‘${target.name}’ 그룹을 삭제하시겠습니까?`,
        detail:
          grpCount > 0
            ? `이 그룹의 그리기 ${grpCount}개는 기본 그룹으로 이동됩니다.`
            : undefined,
        confirmLabel: '삭제',
      });
      if (!ok) return false;
      commitAsterismMutation((prev) => {
        if (prev.layers.length <= 1) return prev;
        const remaining = prev.layers.filter((l) => l.id !== layerId);
        const fallbackId = remaining[0].id;
        return {
          ...prev,
          layers: remaining,
          activeLayerId: prev.activeLayerId === layerId ? fallbackId : prev.activeLayerId,
          asterisms: prev.asterisms.map((g) =>
            g.layerId === layerId ? { ...g, layerId: fallbackId } : g
          ),
          objects: prev.objects.map((o) =>
            o.layerId === layerId ? { ...o, layerId: fallbackId } : o
          ),
        };
      });
      return true;
    },
    [commitAsterismMutation, requestConfirm]
  );

  const handleFocusAsterismGroup = useCallback((grp: AsterismGroup) => {
    const cur = asterismStoreRef.current;
    // Ensure group & parent layer are visible and mark active
    setAsterismStore((prev) => {
      const next: AsterismStoreState = {
        ...prev,
        activeAsterismId: grp.id,
        activeLayerId: grp.layerId,
        layers: prev.layers.map((l) => (l.id === grp.layerId ? { ...l, visible: true } : l)),
        asterisms: prev.asterisms.map((g) => (g.id === grp.id ? { ...g, visible: true } : g)),
      };
      asterismStoreRef.current = next;
      return next;
    });
    setAsterismSelectedId(null);

    // If user saved a specific chart center & FOV via "위치·시야 적용", honor it directly!
    if (grp.savedView) {
      canvasHandleRef.current?.smoothCenterOn(grp.savedView.raDeg, grp.savedView.decDeg, {
        targetFsz: grp.savedView.fsz,
      });
      return;
    }

    const childObjs = cur.objects.filter((o) => o.asterismId === grp.id);
    const allVerts: AsterismVertex[] = [];
    let extraRadius = 0;
    for (const o of childObjs) {
      if (o.type === 'circle' && o.vertices[0]) {
        allVerts.push(o.vertices[0]);
        extraRadius = Math.max(extraRadius, getCircleRadiusDeg(o));
      } else {
        for (const v of o.vertices) allVerts.push(v);
      }
    }
    if (allVerts.length === 0) return;

    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const v of allVerts) {
      const a = v.raDeg * DEG2RAD;
      const d = v.decDeg * DEG2RAD;
      sx += Math.cos(d) * Math.cos(a);
      sy += Math.cos(d) * Math.sin(a);
      sz += Math.sin(d);
    }
    const len = Math.hypot(sx, sy, sz) || 1;
    const centerRaDeg = (((Math.atan2(sy / len, sx / len) * RAD2DEG) % 360) + 360) % 360;
    const centerDecDeg = Math.asin(Math.max(-1, Math.min(1, sz / len))) * RAD2DEG;

    let maxDist = extraRadius;
    for (const v of allVerts) {
      const d = angularDistanceDeg(centerRaDeg, centerDecDeg, v.raDeg, v.decDeg);
      if (d > maxDist) maxDist = d;
    }
    const [minFov, maxFov] = grp.visibleFovRange;
    const spanFov = Math.max(0.8, maxDist * 3.2);
    const targetFsz = Math.max(
      minFov * 1.15,
      Math.min(maxFov * 0.85, Math.min(90, spanFov))
    );

    canvasHandleRef.current?.smoothCenterOn(centerRaDeg, centerDecDeg, {
      targetFsz,
    });
  }, []);

  const handleLoadAsterismPresets = useCallback((): number => {
    const presets = createBuiltInPresetAsterismBundles();
    const cur = asterismStoreRef.current;
    const existingGrpIds = new Set(cur.asterisms.map((g) => g.id));
    const toAdd = presets.filter((p) => !existingGrpIds.has(p.asterism.id));
    if (toAdd.length === 0) return 0;

    commitAsterismMutation((prev) => {
      const layerIds = new Set(prev.layers.map((l) => l.id));
      const nextLayers = prev.layers.map((l) =>
        toAdd.some((p) => p.asterism.layerId === l.id) ? { ...l, visible: true } : l
      );
      for (const def of DEFAULT_ASTERISM_LAYERS) {
        if (toAdd.some((p) => p.asterism.layerId === def.id) && !layerIds.has(def.id)) {
          nextLayers.push({ ...def, visible: true });
          layerIds.add(def.id);
        }
      }
      const existingObjIds = new Set(prev.objects.map((o) => o.id));
      const newObjs = toAdd
        .flatMap((p) => p.objects)
        .filter((o) => !existingObjIds.has(o.id));
      return {
        ...prev,
        layers: nextLayers,
        asterisms: [...prev.asterisms, ...toAdd.map((p) => p.asterism)],
        objects: [...prev.objects, ...newObjs],
      };
    });
    return toAdd.length;
  }, [commitAsterismMutation]);

  const handleImportAsterismBundle = useCallback(
    (
      incomingLayers: AsterismLayer[],
      incomingAsterisms: AsterismGroup[],
      incomingObjects: AsterismObject[]
    ): { addedCount: number } => {
      const cur = asterismStoreRef.current;
      const existingGrpIds = new Set(cur.asterisms.map((g) => g.id));
      const existingObjIds = new Set(cur.objects.map((o) => o.id));
      const freshGroups = incomingAsterisms.filter((g) => !existingGrpIds.has(g.id));
      const freshObjects = incomingObjects.filter((o) => !existingObjIds.has(o.id));
      if (freshGroups.length === 0 && freshObjects.length === 0) return { addedCount: 0 };

      commitAsterismMutation((prev) => {
        const layerMap = new Map(prev.layers.map((l) => [l.id, l]));
        for (const l of incomingLayers) {
          if (!layerMap.has(l.id)) {
            layerMap.set(l.id, { ...l, visible: true });
          } else {
            layerMap.set(l.id, { ...layerMap.get(l.id)!, visible: true });
          }
        }
        const validIds = new Set(layerMap.keys());
        const normalizedGroups = freshGroups.map((g) =>
          validIds.has(g.layerId) ? g : { ...g, layerId: prev.activeLayerId }
        );
        const normalizedObjs = freshObjects.map((o) =>
          validIds.has(o.layerId) ? o : { ...o, layerId: prev.activeLayerId }
        );
        return {
          ...prev,
          layers: Array.from(layerMap.values()),
          asterisms: [...prev.asterisms, ...normalizedGroups],
          activeAsterismId: normalizedGroups[0]?.id ?? prev.activeAsterismId,
          objects: [...prev.objects, ...normalizedObjs],
        };
      });
      return { addedCount: freshGroups.length + freshObjects.length };
    },
    [commitAsterismMutation]
  );

  const handleToggleAsterismPreset = useCallback(
    (preset: BuiltInAsterismPreset): boolean => {
      const cur = asterismStoreRef.current;
      const exists = cur.asterisms.some((g) => g.id === preset.asterism.id);
      if (exists) {
        commitAsterismMutation((prev) => ({
          ...prev,
          asterisms: prev.asterisms.filter((g) => g.id !== preset.asterism.id),
          activeAsterismId:
            prev.activeAsterismId === preset.asterism.id ? null : prev.activeAsterismId,
          objects: prev.objects.filter((o) => o.asterismId !== preset.asterism.id),
        }));
        return false;
      }
      commitAsterismMutation((prev) => {
        const hasLayer = prev.layers.some((l) => l.id === preset.asterism.layerId);
        let nextLayers = prev.layers.map((l) =>
          l.id === preset.asterism.layerId ? { ...l, visible: true } : l
        );
        if (!hasLayer) {
          const defLayer = DEFAULT_ASTERISM_LAYERS.find((d) => d.id === preset.asterism.layerId);
          if (defLayer) {
            nextLayers = [...nextLayers, { ...defLayer, visible: true }];
          }
        }
        const resolvedLayerId = nextLayers.some((l) => l.id === preset.asterism.layerId)
          ? preset.asterism.layerId
          : prev.activeLayerId;
        const grp: AsterismGroup = { ...preset.asterism, layerId: resolvedLayerId, visible: true };
        const existingObjIds = new Set(prev.objects.map((o) => o.id));
        const objs = preset.objects
          .filter((o) => !existingObjIds.has(o.id))
          .map((o) => ({ ...o, layerId: resolvedLayerId }));
        return {
          ...prev,
          layers: nextLayers,
          asterisms: [...prev.asterisms, grp],
          activeAsterismId: grp.id,
          objects: [...prev.objects, ...objs],
        };
      });
      return true;
    },
    [commitAsterismMutation]
  );

  const handleFocusAsterismPreset = useCallback(
    (preset: BuiltInAsterismPreset) => {
      const cur = asterismStoreRef.current;
      const existing = cur.asterisms.find((g) => g.id === preset.asterism.id);
      if (!existing) {
        handleToggleAsterismPreset(preset);
        window.setTimeout(() => {
          const latest = asterismStoreRef.current.asterisms.find(
            (g) => g.id === preset.asterism.id
          );
          if (latest) handleFocusAsterismGroup(latest);
        }, 20);
      } else {
        handleFocusAsterismGroup(existing);
      }
    },
    [handleToggleAsterismPreset, handleFocusAsterismGroup]
  );

  const handleReorderAsterismLayers = useCallback(
    (fromId: string, toId: string) => {
      commitAsterismMutation((prev) => ({
        ...prev,
        layers: reorderItemsById(prev.layers, fromId, toId),
      }));
    },
    [commitAsterismMutation]
  );

  const handleReorderAsterismGroups = useCallback(
    (layerId: string, fromId: string, toId: string) => {
      if (fromId === toId) return;
      commitAsterismMutation((prev) => {
        const inLayer = prev.asterisms.filter((g) => g.layerId === layerId);
        const reordered = reorderItemsById(inLayer, fromId, toId);
        let cursor = 0;
        const nextAsterisms = prev.asterisms.map((g) =>
          g.layerId === layerId ? reordered[cursor++] : g
        );
        return {
          ...prev,
          asterisms: nextAsterisms,
        };
      });
    },
    [commitAsterismMutation]
  );

  const handleReorderAsterismObjects = useCallback(
    (asterismId: string, fromId: string, toId: string) => {
      if (fromId === toId) return;
      commitAsterismMutation((prev) => {
        const inGrp = prev.objects.filter((o) => o.asterismId === asterismId);
        const reordered = reorderItemsById(inGrp, fromId, toId);
        let cursor = 0;
        const nextObjects = prev.objects.map((o) =>
          o.asterismId === asterismId ? reordered[cursor++] : o
        );
        return {
          ...prev,
          objects: nextObjects,
        };
      });
    },
    [commitAsterismMutation]
  );

  const handleToggleAsterismMode = useCallback(() => {
    setAsterismMode((prev) => {
      setAsterismDraft(null);
      setAsterismTool('select');
      if (prev) {
        setAsterismSelectedId(null);
        setAsterismPopover('none');
      } else {
        setDetailWindowOpen(false);
        const cur = asterismStoreRef.current;
        if (!cur.activeAsterismId && cur.asterisms.length > 0) {
          const fallbackGrp =
            cur.asterisms.find((g) => g.layerId === cur.activeLayerId) ?? cur.asterisms[0];
          if (fallbackGrp) {
            setAsterismStore((s) => {
              const next = {
                ...s,
                activeAsterismId: fallbackGrp.id,
                activeLayerId: fallbackGrp.layerId,
              };
              asterismStoreRef.current = next;
              return next;
            });
          }
        }
      }
      return !prev;
    });
  }, []);

  // Keyboard shortcuts while Asterism Drawing Mode is active
  useEffect(() => {
    if (!asterismMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedoAsterism();
        } else {
          handleUndoAsterism();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedoAsterism();
        return;
      }
      if (e.key === 'Enter' && asterismDraft) {
        e.preventDefault();
        handleFinishAsterismDraft();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (asterismDraft) {
          handleCancelAsterismDraft();
        } else if (asterismSelectedId) {
          setAsterismSelectedId(null);
        } else if (asterismTool !== 'select') {
          setAsterismTool('select');
        }
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        if (asterismDraft) {
          e.preventDefault();
          handleUndoAsterismDraftPoint();
        } else if (asterismSelectedId) {
          e.preventDefault();
          handleDeleteAsterismObject(asterismSelectedId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    asterismMode,
    asterismTool,
    asterismDraft,
    asterismSelectedId,
    handleUndoAsterism,
    handleRedoAsterism,
    handleFinishAsterismDraft,
    handleCancelAsterismDraft,
    handleUndoAsterismDraftPoint,
    handleDeleteAsterismObject,
  ]);

  const ui = getUiTheme(theme);
  const magLimit = getLimitingMagnitude(view.fsz, layers.magOffset);
  const dsoMagLimit = getDsoLimitingMagnitude(view.fsz, layers.dsoMagOffset);
  const starHopMagLimit = getLimitingMagnitude(view.fsz, effectiveLayers.magOffset);
  const starHopDsoMagLimit = getDsoLimitingMagnitude(view.fsz, effectiveLayers.dsoMagOffset);

  return (
    <ConfirmDialogContext.Provider value={requestConfirm}>
    <div
      data-theme={theme}
      className={`w-screen h-[100dvh] flex flex-col overflow-hidden ${ui.shell}`}
    >
      {/* Top Precision Telemetry Ribbon (extends seamlessly behind mobile/tablet status bar safe-area) */}
      <div
        className={`no-print relative z-40 shrink-0 px-1.5 sm:px-2 pb-1 bg-[var(--ui-bg-main)] text-[var(--ui-text-primary)] ${
          theme === 'white'
            ? 'shadow-[0_2px_10px_rgba(15,23,42,0.10)]'
            : theme === 'red'
            ? 'shadow-[0_4px_14px_rgba(0,0,0,0.82)]'
            : 'shadow-[0_4px_16px_rgba(0,0,0,0.68)]'
        }`}
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 4px)' }}
      >
        <div
          className={`relative h-11 flex items-center rounded-xl border overflow-hidden bg-[var(--ui-header-bg,var(--ui-bg-surface))] border-[var(--ui-header-border,var(--ui-border))] ${
            theme === 'white'
              ? 'shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]'
              : theme === 'red'
              ? 'shadow-[inset_0_1px_0_rgba(255,120,120,0.10)]'
              : 'shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
          }`}
        >
          {/* Far-Left: Star Chart Name Only */}
          <div className="h-full pl-2.5 sm:pl-3.5 pr-2 flex items-center shrink-0">
            <button
              type="button"
              onClick={handleResetViewOnly}
              title="초기 화각 · 창 위치를 처음 배치로 되돌리기 (설정은 유지)"
              className="text-sm font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
            >
              NoxChart
            </button>
          </div>

          {/* Centered Reorderable Top Menu Bar */}
          <div className="relative flex-1 min-w-0 h-full">
            {headerScrollState.canLeft && (
              <button
                type="button"
                onClick={() => scrollHeaderBy(-240)}
                title="상단 메뉴바 왼쪽으로 이동"
                aria-label="상단 메뉴바 왼쪽으로 슬라이드"
                className="absolute left-0 top-0 bottom-0 z-20 w-8 flex items-center justify-start pl-1 cursor-pointer transition-opacity text-[var(--ui-text-primary)] hover:text-[var(--ui-accent-text)]"
                style={{
                  background:
                    'linear-gradient(to right, var(--ui-header-bg, var(--ui-bg-main)) 62%, transparent 100%)',
                }}
              >
                <span className="w-6 h-7 rounded-md border flex items-center justify-center shadow-sm bg-[var(--ui-bg-surface)] border-[var(--ui-border)]">
                  <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                </span>
              </button>
            )}

        <header
          ref={headerRef}
          onScroll={() => {
            updateHeaderScrollState();
            if (cardinalMenuOpen) setCardinalMenuOpen(false);
            if (themeMenuOpen) setThemeMenuOpen(false);
            if (fovMenuOpen) setFovMenuOpen(false);
            if (langMenuOpen) setLangMenuOpen(false);
          }}
          onWheel={(e) => {
            const el = headerRef.current;
            if (!el || el.scrollWidth <= el.clientWidth) return;
            const target = e.target as HTMLElement | null;
            if (target?.tagName === 'INPUT') return;
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              el.scrollLeft += e.deltaY;
            }
          }}
          className="h-full w-full overflow-x-auto overflow-y-hidden header-scroll touch-pan-x"
        >
          <div
            ref={headerContentRef}
            className="h-full min-w-max w-full px-2 sm:px-3 flex items-center"
          >
        {/* Unified Reorderable Header Toolbar Items (Center-Aligned) */}
        <div
          className={`mx-auto flex items-center gap-1.5 shrink-0 ${
            headerEditMode ? 'px-1 py-0.5 rounded-lg bg-[var(--ui-accent)]/5' : ''
          }`}
        >
          {headerEditMode && (
            <button
              type="button"
              onClick={() => handleSetHeaderEditMode(false)}
              title="상단 메뉴바 위치 편집 종료"
              className="h-6 px-2 rounded-md border text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)] hover:opacity-90"
            >
              편집 완료
            </button>
          )}
          {/* Equatorial vs Horizontal Coordinate System Icon-Only Switcher */}
          {renderToolbarSlot('coordSystem', (
          <div
            className="flex items-center gap-1 p-0.5 rounded-lg border bg-[var(--ui-bg-surface)] border-[var(--ui-border)]"
            role="group"
            aria-label="좌표계 전환"
          >
            <button
              type="button"
              onClick={() => handleSelectCoordSystem('equatorial')}
              title="적도좌표계 (RA/Dec · 천구의 북극 위)"
              aria-label="적도좌표계"
              className={`w-8 h-7 rounded-md flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                view.coordSystem === 'equatorial'
                  ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                  : 'text-[var(--ui-text-muted)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]'
              }`}
            >
              <Globe2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleSelectCoordSystem('horizontal')}
              title="지평좌표계 (Alt/Az · 관측지 지평선 수평 · 지형 활성화)"
              aria-label="지평좌표계"
              className={`w-8 h-7 rounded-md flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                view.coordSystem === 'horizontal'
                  ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                  : 'text-[var(--ui-text-muted)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]'
              }`}
            >
              <Mountain className="w-4 h-4" />
            </button>
          </div>
          ))}

          {/* Terrain Visibility Icon Toggle next to Horizontal Coordinate System */}
          {renderToolbarSlot('terrain', (
          <button
            type="button"
            onClick={() => {
              setLayers((prev) => {
                const next = !prev.showTerrain;
                return {
                  ...prev,
                  showTerrain: next,
                  showHorizon: next,
                };
              });
            }}
            title={
              layers.showTerrain
                ? '지평선 및 지형 실루엣 숨기기'
                : '지평선 및 지형 실루엣 표시'
            }
            aria-label="지형 표시"
            aria-pressed={Boolean(layers.showTerrain)}
            className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              layers.showTerrain
                ? 'bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)] shadow-xs'
                : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)] text-[var(--ui-text-muted)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              className="w-[17px] h-[17px] shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.85"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path
                d="M3 18.5C5.4 11.8 10.6 11.8 14.2 18.5Z"
                fill="currentColor"
                fillOpacity="0.2"
              />
              <path
                d="M12.2 18.5C14.6 15.2 18.6 15.2 21 18.5Z"
                fill="currentColor"
                fillOpacity="0.2"
              />
              <path d="M16.8 5.8 13.8 11.8h6Z" fill="currentColor" fillOpacity="0.16" />
              <path d="M16.8 11.8v4" />
              <path d="M2.5 18.5h19" />
            </svg>
          </button>
          ))}

          {/* Day/Night Twilight & Atmospheric Extinction Quick Toggle (Sun icon next to Terrain) */}
          {renderToolbarSlot('twilight', (
          <button
            type="button"
            onClick={() =>
              setLayers((prev) => {
                const next = !(prev.showDayNightTwilight || prev.showAtmosphericExtinction);
                return {
                  ...prev,
                  showDayNightTwilight: next,
                  showAtmosphericExtinction: next,
                };
              })
            }
            title={
              layers.showDayNightTwilight || layers.showAtmosphericExtinction
                ? '낮·밤 박명 및 대기 소광 효과 끄기'
                : '낮·밤 박명 및 대기 소광 효과 켜기'
            }
            aria-label="낮·밤 박명 및 대기 소광 효과"
            aria-pressed={Boolean(
              layers.showDayNightTwilight || layers.showAtmosphericExtinction
            )}
            className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              layers.showDayNightTwilight || layers.showAtmosphericExtinction
                ? 'bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)] shadow-xs'
                : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)] text-[var(--ui-text-muted)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]'
            }`}
          >
            <Sun className="w-4 h-4 shrink-0" />
          </button>
          ))}

          {/* Cardinal Direction Quick-Jump Dropdown (Compass icon -> 동/서/남/북 downward) */}
          {renderToolbarSlot('cardinal', (
          <div ref={cardinalMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setCardinalMenuOpen((o) => !o)}
              title="방위 바로가기 (동·서·남·북)"
              aria-label="방위 바로가기 메뉴"
              aria-expanded={cardinalMenuOpen}
              aria-haspopup="menu"
              className={`h-8 px-2 rounded-lg border flex items-center justify-center gap-1 transition-colors shrink-0 cursor-pointer ${
                cardinalMenuOpen
                  ? 'bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                  : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)] text-[var(--ui-text-secondary)] hover:text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]'
              }`}
            >
              <Compass className="w-4 h-4 shrink-0" />
              <ChevronDown
                className={`w-3 h-3 shrink-0 transition-transform ${
                  cardinalMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {cardinalMenuOpen &&
              cardinalMenuPos &&
              createPortal(
                <div
                  ref={cardinalDropdownRef}
                  role="menu"
                  aria-label="동서남북 방위 선택"
                  style={{ left: cardinalMenuPos.left, top: cardinalMenuPos.top }}
                  className="fixed z-[120] min-w-28 p-1 rounded-lg border shadow-xl flex flex-col gap-0.5 bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)]"
                >
                  {(
                    [
                      { full: '동쪽', az: 90 },
                      { full: '서쪽', az: 270 },
                      { full: '남쪽', az: 180 },
                      { full: '북쪽', az: 0 },
                    ] as const
                  ).map((dir) => {
                    const dirLabel = formatCardinalLabel(dir.az, layers.starLabelLanguage ?? 'ko');
                    return (
                    <button
                      key={dir.az}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        handleJumpCardinal(dir.az);
                        setCardinalMenuOpen(false);
                      }}
                      title={`${dir.full} 하늘 바로가기 (방위각 ${dir.az}° · 고도 30° · 화각 60°)`}
                      className="w-full h-7 px-2 rounded-md flex items-center justify-between gap-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer text-[var(--ui-text-primary)] hover:text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]"
                    >
                      <span>{dirLabel}</span>
                      <span className="font-mono text-[10px] opacity-65 tabular-nums">
                        {dir.az}°
                      </span>
                    </button>
                    );
                  })}
                </div>,
                document.body
              )}
          </div>
          ))}

          {/* Limiting Magnitude Display + Slider (2-row compact layout: badges on top, slider below) */}
          {renderToolbarSlot('magLimit', (
          <div
            className="flex flex-col justify-center gap-0.5 rounded-lg border px-2 py-0.5 shrink-0 bg-[var(--ui-bg-surface)] border-[var(--ui-border)] text-[var(--ui-text-secondary)]"
            title="현재 시야각 기준 항성 및 DSO 한계등급 조절"
          >
            <div className="flex items-center justify-center gap-1 leading-none">
              <span className="rounded border px-1 py-[1px] flex items-center gap-0.5 font-mono text-[10px] font-bold tabular-nums whitespace-nowrap bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-accent-text)]">
                <Star className="w-2.5 h-2.5 fill-current shrink-0" />
                <span>{magLimit.toFixed(1)}</span>
              </span>
              <span className="rounded border px-1 py-[1px] flex items-center font-mono text-[10px] font-bold tabular-nums whitespace-nowrap bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-secondary)]">
                DSO{' '}
                {layers.showDso
                  ? dsoMagLimit.toFixed(1)
                  : [
                      layers.showMessierCatalog ? 'M' : '',
                      layers.showCaldwellCatalog ? 'C' : '',
                      layers.showNgcIcCatalog ? 'N' : '',
                    ]
                      .filter(Boolean)
                      .join('+') || 'OFF'}
              </span>
            </div>
            <div className="flex items-center gap-1 leading-none">
              <input
                type="range"
                min={-3.0}
                max={3.0}
                step={0.2}
                value={layers.magOffset}
                onChange={(e) => {
                  const nextMag = Number(e.target.value);
                  setLayers((p) => {
                    const delta = nextMag - p.magOffset;
                    const nextDso = Math.max(
                      -4.0,
                      Math.min(4.0, Number((p.dsoMagOffset + delta).toFixed(1)))
                    );
                    return { ...p, magOffset: nextMag, dsoMagOffset: nextDso };
                  });
                }}
                aria-label="한계 등급 보정"
                title="한계 등급 보정 (-3.0m ~ +3.0m)"
                className="w-[68px] h-1.5 cursor-pointer"
              />
              <button
                type="button"
                onClick={() =>
                  setLayers((p) => ({ ...p, magOffset: 0, dsoMagOffset: 0 }))
                }
                title="클릭하여 한계 등급 보정 초기화 (0.0m)"
                className={`font-mono text-[9.5px] tabular-nums whitespace-nowrap w-7 text-right hover:opacity-100 transition-opacity cursor-pointer ${
                  layers.magOffset !== 0 || layers.dsoMagOffset !== 0
                    ? 'text-[var(--ui-accent-text)] font-semibold'
                    : 'text-[var(--ui-text-muted)]'
                }`}
              >
                {layers.magOffset >= 0
                  ? `+${layers.magOffset.toFixed(1)}`
                  : layers.magOffset.toFixed(1)}
                m
              </button>
            </div>
          </div>
          ))}

          {/* Time Control Panel Toggle (Clock icon right of Limiting Magnitude) */}
          {renderToolbarSlot('timeControl', (
          <button
            type="button"
            onClick={() => setTimeControlOpen((prev) => !prev)}
            title={
              timeControlOpen
                ? '시간 제어판 숨기기'
                : '시간 제어판 표시'
            }
            aria-label="시간 제어판"
            aria-pressed={timeControlOpen}
            className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              timeControlOpen
                ? 'bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)] shadow-xs'
                : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)] text-[var(--ui-text-muted)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]'
            }`}
          >
            <Clock3 className="w-4 h-4 shrink-0" />
          </button>
          ))}

          {/* Temporary Hide Sky Layers — 7 Individual Category Icons */}
          {renderToolbarSlot('layerQuickHide', (
          <div
            className="flex items-center gap-0.5 p-0.5 rounded-lg border shrink-0 bg-[var(--ui-bg-surface)] border-[var(--ui-border)]"
            role="group"
            aria-label="레이어 일시 숨김 (별자리, 태양계, 항성, 이중성, 심우주, 좌표그리드, 하이브리드 실사배경)"
          >
            {(
              [
                {
                  key: 'constellations' as const,
                  label: '별자리',
                  configuredOn:
                    layers.showConstellationLines ||
                    layers.showConstellationBoundaries ||
                    layers.showConstellationNames,
                  icon: (
                    <svg
                      viewBox="0 0 24 24"
                      className="w-[17px] h-[17px] shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M4.5 18.5 9 13.5 14 15 19.5 6.5" />
                      <path d="M9 13.5 7 7.5" />
                      <circle cx="4.5" cy="18.5" r="1.6" fill="currentColor" stroke="none" />
                      <circle cx="9" cy="13.5" r="1.7" fill="currentColor" stroke="none" />
                      <circle cx="14" cy="15" r="1.6" fill="currentColor" stroke="none" />
                      <circle cx="19.5" cy="6.5" r="1.8" fill="currentColor" stroke="none" />
                      <circle cx="7" cy="7.5" r="1.5" fill="currentColor" stroke="none" />
                    </svg>
                  ),
                },
                {
                  key: 'solar' as const,
                  label: '태양계',
                  configuredOn: layers.showSolarSystem || Object.keys(solarTrails).length > 0,
                  icon: (
                    <svg
                      viewBox="0 0 24 24"
                      className="w-[17px] h-[17px] shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="4" />
                      <ellipse
                        cx="12"
                        cy="12"
                        rx="9.5"
                        ry="4.2"
                        transform="rotate(-28 12 12)"
                      />
                      <circle cx="18.6" cy="7.8" r="1.6" fill="currentColor" stroke="none" />
                    </svg>
                  ),
                },
                {
                  key: 'stars' as const,
                  label: '항성',
                  configuredOn:
                    layers.showStarOutlines ||
                    layers.showStarColors ||
                    layers.showStarLabels ||
                    layers.showProperStarNames ||
                    layers.enableGaiaLive ||
                    layers.showFieldStars,
                  icon: (
                    <svg
                      viewBox="0 0 24 24"
                      className="w-[17px] h-[17px] shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 3.5 14.3 9.7 20.5 12 14.3 14.3 12 20.5 9.7 14.3 3.5 12 9.7 9.7Z" />
                    </svg>
                  ),
                },
                {
                  key: 'doubles' as const,
                  label: '이중성',
                  configuredOn: layers.showDoubleStars,
                  icon: (
                    <svg
                      viewBox="0 0 24 24"
                      className="w-[17px] h-[17px] shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="9" cy="14.5" r="4" />
                      <circle cx="16.5" cy="7.5" r="2.7" />
                      <path d="M5 14.5h8" strokeOpacity="0.7" />
                    </svg>
                  ),
                },
                {
                  key: 'dso' as const,
                  label: '심우주',
                  configuredOn:
                    layers.showDso ||
                    layers.showDsoLabels ||
                    layers.showMessierCatalog ||
                    layers.showCaldwellCatalog ||
                    layers.showNgcIcCatalog ||
                    layers.showNebulaContours ||
                    layers.showMilkyWay,
                  icon: (
                    <svg
                      viewBox="0 0 24 24"
                      className="w-[17px] h-[17px] shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="2.2" />
                      <path d="M12 9.8C13.8 7 18.2 6.8 19.6 10.6" />
                      <path d="M12 14.2C10.2 17 5.8 17.2 4.4 13.4" />
                      <path d="M14.2 12C17 13.8 17.2 18.2 13.4 19.6" />
                      <path d="M9.8 12C7 10.2 6.8 5.8 10.6 4.4" />
                    </svg>
                  ),
                },
                {
                  key: 'grids' as const,
                  label: '좌표그리드',
                  configuredOn:
                    layers.showGridEq ||
                    layers.showGridAltAz ||
                    layers.showHorizon ||
                    layers.showTerrain ||
                    layers.showEcliptic ||
                    layers.showLunarOrbit ||
                    layers.showCelestialPoles,
                  icon: <Grid3x3 className="w-[17px] h-[17px] shrink-0" strokeWidth={1.9} />,
                },
                {
                  key: 'hips' as const,
                  label: '하이브리드 실사배경',
                  configuredOn: hips.enabled,
                  icon: (
                    <svg
                      viewBox="0 0 24 24"
                      className="w-[17px] h-[17px] shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
                      <path
                        d="M11.5 8.5 12.6 11.4 15.5 12.5 12.6 13.6 11.5 16.5 10.4 13.6 7.5 12.5 10.4 11.4Z"
                        fill="currentColor"
                        stroke="none"
                      />
                      <circle cx="16.5" cy="9" r="1.2" fill="currentColor" stroke="none" />
                      <circle cx="7.8" cy="15.8" r="1.1" fill="currentColor" stroke="none" />
                    </svg>
                  ),
                },
              ]
            ).map((item) => {
              const isHidden = tempHiddenLayers[item.key];
              const btnTone = isHidden
                ? theme === 'white'
                  ? 'bg-amber-100 border-amber-500 text-amber-800 shadow-xs'
                  : theme === 'red'
                  ? 'bg-[#450A0A] border-[#EF4444] text-[#FCA5A5]'
                  : 'bg-amber-500/20 border-amber-400/75 text-amber-300'
                : item.configuredOn
                ? 'border-transparent text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]'
                : 'border-transparent text-[var(--ui-text-muted)] opacity-55 hover:opacity-95 hover:bg-[var(--ui-bg-hover)]';

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleTempHiddenLayer(item.key)}
                  aria-pressed={isHidden}
                  aria-label={`${item.label} 일시 숨김`}
                  title={
                    isHidden
                      ? `${item.label} 일시 숨김 중 (클릭하여 기존 설정 복원)`
                      : item.configuredOn
                      ? `${item.label} 일시 숨김 (클릭 시 기존 설정 유지한 채 숨김)`
                      : `${item.label} (현재 설정 꺼짐 · 클릭 시 일시 숨김 전환)`
                  }
                  className={`relative w-6 h-6 rounded-[5px] border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${btnTone}`}
                >
                  <span className={isHidden ? 'opacity-55' : ''}>{item.icon}</span>
                  {isHidden && (
                    <svg
                      viewBox="0 0 16 16"
                      className="pointer-events-none absolute inset-0 w-full h-full"
                      aria-hidden="true"
                    >
                      <line
                        x1="3"
                        y1="13"
                        x2="13"
                        y2="3"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
          ))}

          {/* Optical FOV Rings Quick-Check Dropdown */}
          {renderToolbarSlot('fovRings', (() => {
            const activeFovRingCount =
              Number(optics.showCrosshair) +
              Number(optics.showTelrad) +
              Number(optics.showFinder7x50) +
              Number(optics.showEyepiece) +
              Number(optics.showSensorBox);
            const myFinders = equipmentLocker.items.filter((it) => it.category === 'finder');
            const activeFinder =
              myFinders.length > 0
                ? myFinders.find((f) => f.id === equipmentLocker.activeIds.finder) ?? myFinders[0]
                : null;
            const finderFov =
              activeFinder?.fovDeg && activeFinder.fovDeg > 0 ? activeFinder.fovDeg : 7.0;
            const finderTitle = activeFinder ? activeFinder.name : '7×50 파인더';
            const finderCustomColor =
              optics.finderColor && /^#[0-9a-fA-F]{6}$/.test(optics.finderColor)
                ? optics.finderColor
                : activeFinder?.finderColor && /^#[0-9a-fA-F]{6}$/.test(activeFinder.finderColor)
                ? activeFinder.finderColor
                : undefined;
            const finderCrosshair = Boolean(activeFinder?.finderCrosshair);
            const mOn = Boolean(optics.sensorMosaicSupported);
            const sw = mOn ? Math.max(1, optics.sensorMosaicScaleW ?? 1) : 1;
            const sh = mOn ? Math.max(1, optics.sensorMosaicScaleH ?? 1) : 1;
            const sensorEffW = optics.sensorWidthDeg * sw;
            const sensorEffH = optics.sensorHeightDeg * sh;

            return (
              <div ref={fovMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setFovMenuOpen((o) => !o)}
                  title={
                    activeFovRingCount > 0
                      ? `광학계 시야링 (${activeFovRingCount}개 표시 중 · 클릭하여 선택)`
                      : '광학계 시야링 표시 선택'
                  }
                  aria-label="광학계 시야링 메뉴"
                  aria-expanded={fovMenuOpen}
                  aria-haspopup="menu"
                  className={`relative h-8 px-2 rounded-lg border flex items-center justify-center gap-1 transition-colors shrink-0 cursor-pointer ${
                    fovMenuOpen
                      ? 'bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                      : activeFovRingCount > 0
                      ? 'bg-[var(--ui-bg-hover)] border-[var(--ui-accent)] text-[var(--ui-accent-text)] hover:opacity-95'
                      : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)] text-[var(--ui-text-secondary)] hover:text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]'
                  }`}
                >
                  <Target className="w-4 h-4 shrink-0" />
                  <ChevronDown
                    className={`w-3 h-3 shrink-0 transition-transform ${
                      fovMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                  {activeFovRingCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full text-[8.5px] font-mono font-bold leading-[14px] text-center bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]">
                      {activeFovRingCount}
                    </span>
                  )}
                </button>

                {fovMenuOpen &&
                  fovMenuPos &&
                  createPortal(
                    <div
                      ref={fovDropdownRef}
                      role="menu"
                      aria-label="광학계 시야링 선택"
                      style={{ left: fovMenuPos.left, top: fovMenuPos.top }}
                      className="fixed z-[120] w-64 p-2 rounded-lg border shadow-xl text-xs space-y-1.5 bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)]"
                    >
                      <div
                        className={`flex items-center justify-between gap-2 pb-1.5 border-b ${ui.divider}`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Target className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
                          <span className={`font-semibold text-[11px] truncate ${ui.textPrimary}`}>
                            광학계 시야링
                          </span>
                          <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
                            {activeFovRingCount > 0 ? `${activeFovRingCount}개` : '꺼짐'}
                          </span>
                        </div>
                        {activeFovRingCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setOptics((p) => ({
                                ...p,
                                showCrosshair: false,
                                showTelrad: false,
                                showFinder7x50: false,
                                showEyepiece: false,
                                showSensorBox: false,
                              }))
                            }
                            className={`px-1.5 py-0.5 border rounded text-[9.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${ui.buttonIdle}`}
                          >
                            전체 끄기
                          </button>
                        )}
                      </div>

                      <div className="space-y-1">
                        {/* 1. 중앙 십자선 */}
                        <label
                          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition-colors border ${
                            optics.showCrosshair
                              ? theme === 'white'
                                ? 'bg-sky-50 border-sky-200'
                                : theme === 'red'
                                ? 'bg-[#1D0505] border-[#5A1212]'
                                : 'bg-[#0C2130] border-[#1A4B64]'
                              : theme === 'white'
                              ? 'border-transparent hover:bg-slate-100'
                              : 'border-transparent hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Crosshair
                              className={`w-3.5 h-3.5 shrink-0 ${
                                optics.crosshairColor
                                  ? ''
                                  : theme === 'red'
                                  ? 'text-[#EF4444]'
                                  : 'text-cyan-400'
                              }`}
                              style={optics.crosshairColor ? { color: optics.crosshairColor } : undefined}
                            />
                            <span className={`truncate text-[11px] tracking-[-0.04em] ${ui.textPrimary}`}>
                              중앙 십자선
                            </span>
                          </span>
                          <input
                            type="checkbox"
                            checked={optics.showCrosshair}
                            onChange={(e) =>
                              setOptics((p) => ({ ...p, showCrosshair: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                          />
                        </label>

                        {/* 2. Telrad */}
                        <label
                          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition-colors border ${
                            optics.showTelrad
                              ? theme === 'white'
                                ? 'bg-rose-50 border-rose-200'
                                : theme === 'red'
                                ? 'bg-[#1D0505] border-[#5A1212]'
                                : 'bg-[#261117] border-[#612331]'
                              : theme === 'white'
                              ? 'border-transparent hover:bg-slate-100'
                              : 'border-transparent hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-3 h-3 rounded-full border-2 shrink-0 inline-block ${
                                optics.telradColor
                                  ? ''
                                  : theme === 'red'
                                  ? 'border-[#DC2626]'
                                  : 'border-rose-500'
                              }`}
                              style={optics.telradColor ? { borderColor: optics.telradColor } : undefined}
                              aria-hidden="true"
                            />
                            <span className={`truncate text-[11px] tracking-[-0.04em] ${ui.textSecondary}`}>
                              Telrad (0.5°·2°·4°)
                            </span>
                          </span>
                          <input
                            type="checkbox"
                            checked={optics.showTelrad}
                            onChange={(e) =>
                              setOptics((p) => ({ ...p, showTelrad: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 shrink-0 accent-rose-500 cursor-pointer"
                          />
                        </label>

                        {/* 3. 광학 파인더 */}
                        <label
                          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition-colors border ${
                            optics.showFinder7x50
                              ? theme === 'white'
                                ? 'bg-sky-50 border-sky-200'
                                : theme === 'red'
                                ? 'bg-[#1D0505] border-[#5A1212]'
                                : 'bg-[#0C2130] border-[#1A4B64]'
                              : theme === 'white'
                              ? 'border-transparent hover:bg-slate-100'
                              : 'border-transparent hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-3 h-3 rounded-full border-2 shrink-0 inline-flex items-center justify-center relative ${
                                finderCustomColor
                                  ? ''
                                  : theme === 'red'
                                  ? 'border-[#EF4444]'
                                  : 'border-cyan-400'
                              }`}
                              style={finderCustomColor ? { borderColor: finderCustomColor } : undefined}
                              aria-hidden="true"
                            >
                              {finderCrosshair && (
                                <>
                                  <span
                                    className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px]"
                                    style={{
                                      backgroundColor:
                                        finderCustomColor ??
                                        (theme === 'red' ? '#EF4444' : '#22D3EE'),
                                    }}
                                  />
                                  <span
                                    className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1px]"
                                    style={{
                                      backgroundColor:
                                        finderCustomColor ??
                                        (theme === 'red' ? '#EF4444' : '#22D3EE'),
                                    }}
                                  />
                                </>
                              )}
                            </span>
                            <span className={`truncate text-[11px] tracking-[-0.04em] ${ui.textSecondary}`}>
                              {finderTitle} ({finderFov.toFixed(1)}°)
                            </span>
                          </span>
                          <input
                            type="checkbox"
                            checked={optics.showFinder7x50}
                              onChange={(e) =>
                                setOptics((p) => ({
                                  ...p,
                                  showFinder7x50: e.target.checked,
                                  finderFovDeg: finderFov,
                                  finderLabel: finderTitle,
                                  finderColor: p.finderColor ?? finderCustomColor,
                                  finderCrosshair,
                                }))
                              }
                            className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                          />
                        </label>

                        {/* 4. 망원경 아이피스 */}
                        <label
                          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition-colors border ${
                            optics.showEyepiece
                              ? theme === 'white'
                                ? 'bg-amber-50 border-amber-300'
                                : theme === 'red'
                                ? 'bg-[#1D0505] border-[#5A1212]'
                                : 'bg-[#261B0A] border-[#784912]'
                              : theme === 'white'
                              ? 'border-transparent hover:bg-slate-100'
                              : 'border-transparent hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-3 h-3 rounded-full border-2 shrink-0 inline-block ${
                                optics.eyepieceColor
                                  ? ''
                                  : theme === 'red'
                                  ? 'border-[#B91C1C]'
                                  : 'border-amber-400'
                              }`}
                              style={optics.eyepieceColor ? { borderColor: optics.eyepieceColor } : undefined}
                              aria-hidden="true"
                            />
                            <span className={`truncate text-[11px] tracking-[-0.04em] ${ui.textSecondary}`}>
                              망원경 아이피스 ({optics.eyepieceFovDeg.toFixed(2)}°)
                            </span>
                          </span>
                          <input
                            type="checkbox"
                            checked={optics.showEyepiece}
                            onChange={(e) =>
                              setOptics((p) => ({ ...p, showEyepiece: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 shrink-0 accent-amber-500 cursor-pointer"
                          />
                        </label>

                        {/* 5. 천체 촬영 */}
                        <label
                          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition-colors border ${
                            optics.showSensorBox
                              ? theme === 'white'
                                ? 'bg-emerald-50 border-emerald-300'
                                : theme === 'red'
                                ? 'bg-[#1D0505] border-[#5A1212]'
                                : 'bg-[#092320] border-[#155E54]'
                              : theme === 'white'
                              ? 'border-transparent hover:bg-slate-100'
                              : 'border-transparent hover:bg-white/5'
                          }`}
                        >
                          {(() => {
                            const equipLabel =
                              activeSensorEquipmentName &&
                              !activeSensorEquipmentName.startsWith('FOV_')
                                ? activeSensorEquipmentName
                                : '';
                            return (
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`w-3 h-2.5 rounded-[2px] border-2 shrink-0 inline-block ${
                                    optics.sensorBoxColor
                                      ? ''
                                      : theme === 'red'
                                      ? 'border-[#EF4444]'
                                      : 'border-emerald-400'
                                  }`}
                                  style={
                                    optics.sensorBoxColor
                                      ? { borderColor: optics.sensorBoxColor }
                                      : undefined
                                  }
                                  aria-hidden="true"
                                />
                                <span className="min-w-0 flex flex-col">
                                  <span
                                    className={`truncate text-[11px] leading-tight tracking-[-0.04em] ${ui.textSecondary}`}
                                  >
                                    천체 촬영 ({sensorEffW.toFixed(2)}°×{sensorEffH.toFixed(2)}°)
                                  </span>
                                  {equipLabel && (
                                    <span
                                      className={`truncate text-[9.5px] leading-tight mt-0.5 tracking-[-0.03em] ${
                                        optics.showSensorBox
                                          ? theme === 'white'
                                            ? 'text-emerald-700'
                                            : theme === 'red'
                                            ? 'text-[#F87171]'
                                            : 'text-emerald-300/90'
                                          : ui.textMuted
                                      }`}
                                      title={equipLabel}
                                    >
                                      {equipLabel}
                                    </span>
                                  )}
                                </span>
                              </span>
                            );
                          })()}
                          <input
                            type="checkbox"
                            checked={optics.showSensorBox}
                            onChange={(e) =>
                              setOptics((p) => ({ ...p, showSensorBox: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 shrink-0 accent-emerald-500 cursor-pointer"
                          />
                        </label>
                      </div>

                      <div className={`pt-1.5 border-t space-y-1 ${ui.divider}`}>
                        <label className="flex items-center justify-between gap-1.5 px-1 cursor-pointer">
                          <span className={`flex items-center gap-1.5 text-[10.5px] tracking-[-0.04em] ${ui.textMuted}`}>
                            <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                            <span>선택 마크 표시</span>
                          </span>
                          <input
                            type="checkbox"
                            checked={optics.showSelectionMark}
                            onChange={(e) =>
                              setOptics((p) => ({ ...p, showSelectionMark: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-1.5 px-1 cursor-pointer">
                          <span className={`flex items-center gap-1.5 text-[10.5px] tracking-[-0.04em] ${ui.textMuted}`}>
                            <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                            <span>시야링 옆 종류·시야각 표시</span>
                          </span>
                          <input
                            type="checkbox"
                            checked={optics.showReticleLabel !== false}
                            onChange={(e) =>
                              setOptics((p) => ({ ...p, showReticleLabel: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                          />
                        </label>
                        <label
                          className="flex items-center justify-between gap-1.5 px-1 cursor-pointer"
                          title="망원경 아이피스 또는 촬영 센서 화각이 활성화되면 자동으로 켜집니다. 인셋을 닫으면 비활성화되며 다시 체크해 켤 수 있습니다."
                        >
                          <span
                            className={`flex items-center gap-1.5 text-[10.5px] tracking-[-0.04em] ${
                              optics.showFinderInset ? ui.textPrimary : ui.textMuted
                            }`}
                          >
                            <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                            <span>광시야 파인더 인셋 (미니맵)</span>
                          </span>
                          <input
                            type="checkbox"
                            checked={Boolean(optics.showFinderInset)}
                            onChange={(e) =>
                              setOptics((p) => ({ ...p, showFinderInset: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>,
                    document.body
                  )}
              </div>
            );
          })())}

          {/* Quick Search Icon directly before Celestial Info Window Toggle */}
          {renderToolbarSlot('quickSearch', (
            <button
              type="button"
              onClick={() => setQuickSearchOpen((v) => !v)}
              title="천체 빠른 탐색 (별 · 초신성 · 메시에 · NGC/IC · 태양계 · 별자리 · 좌표)"
              aria-label="천체 빠른 탐색"
              aria-pressed={quickSearchOpen}
              className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                quickSearchOpen
                  ? 'bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)] shadow-xs'
                  : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)] text-[var(--ui-text-secondary)] hover:text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]'
              }`}
            >
              <Search className="w-4 h-4 shrink-0" />
            </button>
          ))}

          {/* Celestial Info Window Enable/Disable Toggle */}
          {renderToolbarSlot('infoWindowToggle', (
          <button
            type="button"
            onClick={() => {
              if (asterismMode) {
                infoWindowUserOverrodeInAsterismRef.current = true;
              }
              const nextEnabled = !infoWindowEnabledRef.current;
              infoWindowEnabledRef.current = nextEnabled;
              setInfoWindowEnabled(nextEnabled);
              if (nextEnabled) {
                if (selectedRef.current) {
                  detailWindowOpenRef.current = true;
                  setDetailWindowOpen(true);
                }
              } else {
                detailWindowOpenRef.current = false;
                setDetailWindowOpen(false);
              }
            }}
            aria-pressed={infoWindowEnabled}
            aria-label={infoWindowEnabled ? '천체정보 창 활성화됨' : '천체정보 창 비활성화됨'}
            title={
              infoWindowEnabled
                ? '천체정보 창 활성화됨 (클릭 시 비활성화 · 천체 클릭 시 정보창 숨김)'
                : '천체정보 창 비활성화됨 (클릭 시 활성화)'
            }
            className={`relative h-8 w-8 rounded-lg border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              infoWindowEnabled
                ? 'bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)] shadow-xs'
                : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)] text-[var(--ui-text-muted)] opacity-75 hover:opacity-100 hover:text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]'
            }`}
          >
            <svg
              viewBox="0 0 16 16"
              className={`w-4 h-4 shrink-0 ${infoWindowEnabled ? '' : 'opacity-60'}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5.4 3.4V2.1C5.4 1.7 5.7 1.4 6.1 1.4H10.7L12.7 3.4V4.7" />
              <path d="M10.7 1.4V3.4H12.7" />
              <path d="M5.6 5.1H2.9C2.2 5.1 1.7 5.6 1.7 6.3V13.1C1.7 13.8 2.2 14.3 2.9 14.3H12.2C12.9 14.3 13.4 13.8 13.4 13.1V10.1" />
              <circle cx="9.6" cy="5.7" r="3.0" />
              <path
                d="M9.6 4.0L10.06 5.05L11.2 5.18L10.35 5.95L10.58 7.08L9.6 6.5L8.62 7.08L8.85 5.95L8.0 5.18L9.14 5.05Z"
                fill="currentColor"
                stroke="none"
              />
              <line x1="11.8" y1="7.9" x2="14.2" y2="10.3" strokeWidth="1.75" />
              <path d="M3.2 11.9L5.0 10.6L6.7 11.7L8.6 10.4" strokeWidth="1.0" />
              <circle cx="3.2" cy="11.9" r="0.6" fill="currentColor" stroke="none" />
              <circle cx="5.0" cy="10.6" r="0.6" fill="currentColor" stroke="none" />
              <circle cx="6.7" cy="11.7" r="0.6" fill="currentColor" stroke="none" />
              <circle cx="8.6" cy="10.4" r="0.6" fill="currentColor" stroke="none" />
            </svg>
            {!infoWindowEnabled && (
              <svg
                viewBox="0 0 16 16"
                className="pointer-events-none absolute inset-0 w-full h-full p-1"
                aria-hidden="true"
              >
                <line
                  x1="2.5"
                  y1="13.5"
                  x2="13.5"
                  y2="2.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </button>
          ))}

          {/* Single-Icon Screen Theme Preset Dropdown (9 Curated Themes + Saved User Custom Theme) */}
          {renderToolbarSlot('themeMenu', (
          <div ref={themeMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setThemeMenuOpen((o) => !o)}
              title={
                activeThemeIsCustom
                  ? `화면 테마 선택 (현재: 사용자 테마 · ${getUiThemePreset(uiThemePreset).name} 기반)`
                  : `화면 테마 선택 (현재: ${getUiThemePreset(uiThemePreset).name})`
              }
              aria-label="화면 테마 메뉴"
              aria-expanded={themeMenuOpen}
              aria-haspopup="menu"
              className={`h-8 px-2 rounded-lg border flex items-center justify-center gap-1 transition-colors shrink-0 cursor-pointer ${
                themeMenuOpen
                  ? 'bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                  : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)] text-[var(--ui-text-secondary)] hover:text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]'
              }`}
            >
              <Palette className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span
                className={`w-2 h-2 rounded-full border shrink-0 ${
                  activeThemeIsCustom ? 'ring-1 ring-[var(--ui-accent)] border-white/70' : 'border-current/40'
                }`}
                style={{
                  backgroundColor: activeThemeIsCustom
                    ? getUserCustomThemeAccentPreview(
                        userCustomTheme,
                        getUiThemePreset(uiThemePreset).accent
                      )
                    : getUiThemePreset(uiThemePreset).accent,
                }}
                aria-hidden="true"
              />
              <ChevronDown
                className={`w-3 h-3 shrink-0 transition-transform ${
                  themeMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {themeMenuOpen &&
              themeMenuPos &&
              createPortal(
                <div
                  ref={themeDropdownRef}
                  role="menu"
                  aria-label="화면 테마 선택"
                  style={{ left: themeMenuPos.left, top: themeMenuPos.top }}
                  className="fixed z-[120] w-[240px] max-h-[min(450px,calc(100vh-80px))] overflow-y-auto astro-scroll p-1 rounded-lg border shadow-xl flex flex-col gap-0.5 bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)]"
                >
                  {userCustomTheme && (() => {
                    const customBase = getUiThemePreset(userCustomTheme.basePresetId);
                    const customAccent = getUserCustomThemeAccentPreview(
                      userCustomTheme,
                      customBase.accent
                    );
                    return (
                      <div className="pb-1 mb-0.5 border-b border-[var(--ui-border)]">
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={activeThemeIsCustom}
                          onClick={() => {
                            handleSelectUserCustomTheme();
                            setThemeMenuOpen(false);
                          }}
                          title={`사용자 테마 (${customBase.name} 기반 · 색상 및 표시 설정 자동 저장)`}
                          className={`w-full py-1.5 px-2 rounded-md flex items-center justify-between gap-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                            activeThemeIsCustom
                              ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                              : 'text-[var(--ui-text-primary)] hover:text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="inline-flex items-center shrink-0 rounded overflow-hidden border"
                              style={{ borderColor: customBase.border }}
                              aria-hidden="true"
                            >
                              <span
                                className="w-1.5 h-3 block"
                                style={{ backgroundColor: customBase.bgMain }}
                              />
                              <span
                                className="w-1.5 h-3 block"
                                style={{ backgroundColor: customBase.bgSurface }}
                              />
                              <span
                                className="w-1.5 h-3 block"
                                style={{ backgroundColor: customAccent }}
                              />
                            </span>
                            <span className="truncate">사용자 테마</span>
                            <span className="text-[9px] font-normal opacity-75 truncate">
                              ({customBase.name.split(' ')[0]})
                            </span>
                          </span>
                          {activeThemeIsCustom && <Check className="w-3 h-3 shrink-0" />}
                        </button>
                      </div>
                    );
                  })()}
                  {UI_THEME_PRESETS.map((preset) => {
                    const active = !activeThemeIsCustom && uiThemePreset === preset.id;
                    const isRedNightItem = preset.id === 'red-night';
                    const isRedNightActive = uiThemePreset === 'red-night' || theme === 'red';
                    return (
                      <React.Fragment key={preset.id}>
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            if (isRedNightItem && !active) {
                              handleSelectUiThemePreset(preset.id);
                              return;
                            }
                            handleSelectUiThemePreset(preset.id);
                            setThemeMenuOpen(false);
                          }}
                          title={`${preset.name} (${preset.subtitle})`}
                          className={`w-full py-1.5 px-2 rounded-md flex items-center justify-between gap-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                              : 'text-[var(--ui-text-primary)] hover:text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="inline-flex items-center shrink-0 rounded overflow-hidden border"
                              style={{ borderColor: preset.border }}
                              aria-hidden="true"
                            >
                              <span
                                className="w-1.5 h-3 block"
                                style={{ backgroundColor: preset.bgMain }}
                              />
                              <span
                                className="w-1.5 h-3 block"
                                style={{ backgroundColor: preset.bgSurface }}
                              />
                              <span
                                className="w-1.5 h-3 block"
                                style={{ backgroundColor: preset.accent }}
                              />
                            </span>
                            <span className="truncate">
                              {preset.order}. {preset.name}
                            </span>
                          </span>
                          {active && <Check className="w-3 h-3 shrink-0" />}
                        </button>

                        {isRedNightItem && isRedNightActive && (
                          <div
                            className="mx-1 mt-0.5 mb-1 p-2 rounded-md border space-y-1.5 bg-[var(--ui-bg-surface)] border-[var(--ui-border)]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-between gap-1 text-[10px]">
                              <span className="font-medium text-[var(--ui-text-secondary)]">
                                적색 정도
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono tabular-nums font-semibold text-[var(--ui-text-primary)]">
                                  {redIntensity}%
                                </span>
                                {redIntensity !== 50 && (
                                  <button
                                    type="button"
                                    onClick={() => setRedIntensity(50)}
                                    title="적색 정도 기본값(50%) 복원"
                                    className="px-1 py-0.5 border rounded text-[9px] leading-none cursor-pointer bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-secondary)] hover:text-[var(--ui-accent-text)]"
                                  >
                                    기본
                                  </button>
                                )}
                              </div>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={redIntensity}
                              onChange={(e) => setRedIntensity(Number(e.target.value))}
                              aria-label="적색 정도 조절"
                              className="w-full h-1.5 cursor-pointer accent-red-600"
                            />
                            <div className="flex items-center justify-between text-[9px] text-[var(--ui-text-muted)]">
                              <span>연하게 (밝음)</span>
                              <span>표준</span>
                              <span>진하게 (암적응)</span>
                            </div>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>,
                document.body
              )}
          </div>
          ))}

          {renderToolbarSlot('ruler', (
          <button
            type="button"
            onClick={handleToggleRulerMode}
            title={
              rulerMode
                ? '척도 종료 (두 점 사이 각거리·방위각 측정 중)'
                : '척도 (두 점 사이 각거리·방위각 측정)'
            }
            aria-label="척도"
            aria-pressed={rulerMode}
            className={`w-7 h-7 sm:w-8 sm:h-7 border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              rulerMode ? ui.buttonActive : ui.buttonIdle
            }`}
            style={{ borderRadius: '4px' }}
          >
            <Ruler className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          ))}

          {renderToolbarSlot('starHop', (
          <button
            type="button"
            onClick={handleToggleStarHopMode}
            title={
              starHopMode
                ? '스타 호핑 종료 (출발 밝은 별 → 목표 딥스카이 천체 경로 안내 중)'
                : '스타 호핑 (밝은 별에서 딥스카이 천체까지 수동 도입 경로 안내)'
            }
            aria-label="스타 호핑"
            aria-pressed={starHopMode}
            className={`w-7 h-7 sm:w-8 sm:h-7 border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              starHopMode || starHopRoute ? ui.buttonActive : ui.buttonIdle
            }`}
            style={{ borderRadius: '4px' }}
          >
            <Route className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          ))}

          {renderToolbarSlot('equipmentControl', (
          <button
            type="button"
            onClick={() => setEquipmentOpen((o) => !o)}
            title={
              equipmentPointing
                ? `장비 제어 — 마운트 연결됨 (${equipmentPointing.label})`
                : dwarf.status.connectionState === 'connected'
                ? `장비 제어 — DWARF 연결됨 (${dwarf.status.modelName || 'DWARF'})`
                : '장비 제어: DWARF · 마운트·카메라·파인더·포커서·필터 (ASCOM · Alpaca · INDI)'
            }
            aria-label="장비 제어"
            aria-pressed={equipmentOpen}
            className={`h-7 px-1.5 sm:px-2 border flex items-center justify-center gap-1 text-[10.5px] font-semibold transition-colors shrink-0 cursor-pointer ${
              equipmentOpen ||
              dwarfHudOpen ||
              dwarf.status.connectionState === 'connected' ||
              Object.values(equipment.snapshot.roles).some((r) => r.connected)
                ? ui.buttonActive
                : ui.buttonIdle
            }`}
            style={{ borderRadius: '4px' }}
          >
            <Cable className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline tracking-tight">장비</span>
          </button>
          ))}

          {/* Grouped Rectangular Box: 관측목록 · 챌린지 · 그리기 */}
          {renderToolbarSlot('rightTools', (
          <div
            className="flex items-center gap-0.5 p-0.5 rounded-lg border shrink-0 bg-[var(--ui-bg-surface)] border-[var(--ui-border)]"
            role="group"
            aria-label="관측목록, 챌린지, 그리기, 관측기록"
          >
            {(() => {
              const hasActiveChallenge = challenges.some((t) => t.activeOnChart);
              const activeBoxBtn = 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]';
              const idleBoxBtn =
                'text-[var(--ui-text-muted)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]';
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorTab('session');
                      setRightOpen((o) => (inspectorTab === 'session' ? !o : true));
                    }}
                    title={`관측목록 (${sessionPlan.length})`}
                    aria-label={`관측목록 (${sessionPlan.length})`}
                    className={`relative w-7 h-6 sm:w-7 sm:h-7 rounded-md flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                      rightOpen && inspectorTab === 'session' ? activeBoxBtn : idleBoxBtn
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    {sessionPlan.length > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[13px] h-[13px] px-0.5 rounded-full text-[8px] font-mono font-bold leading-[13px] text-center bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]">
                        {sessionPlan.length > 99 ? '99' : sessionPlan.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setInspectorTab('challenge');
                      setRightOpen((o) => (inspectorTab === 'challenge' ? !o : true));
                    }}
                    title="관측 챌린지 · 오늘의 투어"
                    aria-label="관측 챌린지"
                    className={`relative w-7 h-6 sm:w-7 sm:h-7 rounded-md flex items-center justify-center transition-colors shrink-0 ${
                      rightOpen && inspectorTab === 'challenge' ? activeBoxBtn : idleBoxBtn
                    }`}
                  >
                    <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    {(tourState.active || hasActiveChallenge) && (
                      <span
                        className={`absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full ${
                          tourState.active ? 'bg-cyan-400 animate-pulse' : 'bg-amber-400'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  {(() => {
                    const visibleLayerIds = new Set(
                      asterismStore.layers.filter((l) => l.visible).map((l) => l.id)
                    );
                    const visibleAsterismCount = asterismStore.asterisms.filter(
                      (g) => g.visible && visibleLayerIds.has(g.layerId)
                    ).length;
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setInspectorTab('asterism');
                          setRightOpen((o) => (inspectorTab === 'asterism' ? !o : true));
                        }}
                        title={
                          asterismMode
                            ? `그리기 진행 중 (성도 표시 ${visibleAsterismCount}개 · 전체 ${asterismStore.asterisms.length}개)`
                            : `그리기 (성도 표시 ${visibleAsterismCount}개 · 전체 ${asterismStore.asterisms.length}개)`
                        }
                        aria-label={`그리기 (성도 표시 ${visibleAsterismCount}개)`}
                        aria-pressed={asterismMode || (rightOpen && inspectorTab === 'asterism')}
                        className={`relative w-7 h-6 sm:w-7 sm:h-7 rounded-md flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                          asterismMode || (rightOpen && inspectorTab === 'asterism')
                            ? activeBoxBtn
                            : idleBoxBtn
                        }`}
                      >
                        <Waypoints className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        {visibleAsterismCount > 0 ? (
                          <span
                            className={`absolute -top-0.5 -right-0.5 min-w-[13px] h-[13px] px-0.5 rounded-full text-[8px] font-mono font-bold leading-[13px] text-center ${
                              asterismMode ? 'animate-pulse' : ''
                            } ${
                              theme === 'white'
                                ? 'bg-amber-600 text-white'
                                : theme === 'red'
                                ? 'bg-[#EF4444] text-black'
                                : 'bg-amber-400 text-slate-950'
                            }`}
                          >
                            {visibleAsterismCount > 99 ? '99' : visibleAsterismCount}
                          </span>
                        ) : (
                          asterismMode && (
                            <span
                              className={`absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full animate-pulse ${
                                theme === 'red' ? 'bg-[#FF9999]' : 'bg-amber-300'
                              }`}
                              aria-hidden="true"
                            />
                          )
                        )}
                      </button>
                    );
                  })()}

                  {(() => {
                    const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
                    const recentObsLogCount = observationLogStore.logs.filter(
                      (log) => wallClockNowMs - log.observedAt <= THREE_DAYS_MS
                    ).length;
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setInspectorTab('log');
                          setRightOpen((o) => (inspectorTab === 'log' ? !o : true));
                        }}
                        title={
                          recentObsLogCount > 0
                            ? `관측기록 (최근 3일 ${recentObsLogCount}건 · 전체 ${observationLogStore.logs.length}건)`
                            : `관측기록 (전체 ${observationLogStore.logs.length}건)`
                        }
                        aria-label={`관측기록 (최근 3일 ${recentObsLogCount}건)`}
                        className={`relative w-7 h-6 sm:w-7 sm:h-7 rounded-md flex items-center justify-center transition-colors shrink-0 ${
                          rightOpen && inspectorTab === 'log' ? activeBoxBtn : idleBoxBtn
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        {recentObsLogCount > 0 && (
                          <span
                            className={`absolute -top-0.5 -right-0.5 min-w-[13px] h-[13px] px-0.5 rounded-full text-[8px] font-mono font-bold leading-[13px] text-center ${
                              theme === 'white'
                                ? 'bg-emerald-600 text-white'
                                : theme === 'red'
                                ? 'bg-[#DC2626] text-black'
                                : 'bg-emerald-400 text-slate-950'
                            }`}
                          >
                            {recentObsLogCount > 99 ? '99' : recentObsLogCount}
                          </span>
                        )}
                      </button>
                    );
                  })()}
                </>
              );
            })()}
          </div>
          ))}

          {renderToolbarSlot('shareUrl', (
          <button
            type="button"
            onClick={handleCopyShareUrl}
            title={copiedUrl ? '링크 복사됨' : '현재 좌표·배율 URL 복사'}
            aria-label={copiedUrl ? '링크 복사됨' : '좌표 공유'}
            className={`w-7 h-7 sm:w-8 sm:h-7 border flex items-center justify-center transition-colors shrink-0 ${
              copiedUrl ? ui.buttonActive : ui.buttonIdle
            }`}
            style={{ borderRadius: '4px' }}
          >
            {copiedUrl ? (
              <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            ) : (
              <Share2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
          </button>
          ))}

          {renderToolbarSlot('exportPng', (
          <button
            type="button"
            onClick={() => canvasHandleRef.current?.exportPng()}
            title="성도 PNG 이미지 저장"
            aria-label="성도 PNG 이미지 저장"
            className={`w-7 h-7 sm:w-8 sm:h-7 border flex items-center justify-center transition-colors shrink-0 ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          ))}

          {renderToolbarSlot('exportSensorPng', (
          <button
            type="button"
            disabled={sensorPngExporting}
            onClick={async () => {
              if (optics.showSensorBox) {
                if (sensorPngExporting) return;
                setSensorPngExporting(true);
                try {
                  await canvasHandleRef.current?.exportSensorFovPng(activeSensorEquipmentName);
                } finally {
                  setSensorPngExporting(false);
                }
              } else {
                setOptics((p) => ({ ...p, showSensorBox: true }));
              }
            }}
            title={
              sensorPngExporting
                ? '고해상도 성야 이미지 로딩 완료를 기다린 후 PNG로 저장하는 중...'
                : optics.showSensorBox
                ? (() => {
                    const mActive = Boolean(optics.sensorMosaicSupported);
                    const sw = mActive ? Math.max(1, optics.sensorMosaicScaleW ?? 1) : 1;
                    const sh = mActive ? Math.max(1, optics.sensorMosaicScaleH ?? 1) : 1;
                    const effW = optics.sensorWidthDeg * sw;
                    const effH = optics.sensorHeightDeg * sh;
                    const mTag =
                      mActive && (sw > 1.001 || sh > 1.001)
                        ? ` 모자이크 ${sw.toFixed(1)}×${sh.toFixed(1)}`
                        : '';
                    return `사진 화각 영역만 PNG 저장 (${activeSensorEquipmentName}${mTag} · ${effW.toFixed(2)}° × ${effH.toFixed(2)}°)`;
                  })()
                : '촬영 센서 프레임 켜기 (켠 후 다시 클릭하면 사진 화각 PNG 저장)'
            }
            aria-label="사진 화각 PNG 저장"
            className={`w-7 h-7 sm:w-8 sm:h-7 border flex items-center justify-center transition-colors shrink-0 ${
              sensorPngExporting
                ? `${ui.buttonActive} cursor-wait`
                : optics.showSensorBox
                ? ui.buttonActive
                : `${ui.buttonIdle} opacity-65 hover:opacity-100`
            }`}
            style={{ borderRadius: '4px' }}
          >
            {sensorPngExporting ? (
              <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
            ) : (
              <Camera className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
          </button>
          ))}

          {renderToolbarSlot('printChart', (
          <button
            type="button"
            onClick={() => handlePrintWhiteChart('as-is')}
            title="성도 인쇄 (있는 그대로 · 반전 선택)"
            aria-label="성도 인쇄"
            className={`w-7 h-7 sm:w-8 sm:h-7 border flex items-center justify-center transition-colors shrink-0 ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          ))}

          {/* Real-Time UI Translation Button (default Korean, placed left of Login) */}
          {renderToolbarSlot('liveTranslate', (
          <>
          <div ref={langMenuRef} className="relative shrink-0" data-no-translate="true">
              {(() => {
                const activeLangOpt =
                  UI_LANGUAGE_OPTIONS.find((o) => o.code === liveTranslation.lang) ??
                  UI_LANGUAGE_OPTIONS[0];
                const isNonKo = liveTranslation.lang !== 'ko';
                return (
                  <button
                    type="button"
                    onClick={() => {
                      updateLangMenuPos();
                      setLangMenuOpen((v) => !v);
                    }}
                    title={`실시간 번역 · 현재: ${activeLangOpt.nativeName} (${activeLangOpt.koName})`}
                    aria-label="실시간 번역 언어 선택"
                    aria-expanded={langMenuOpen}
                    aria-haspopup="menu"
                    className={`h-7 px-1.5 border flex items-center gap-1 transition-colors shrink-0 cursor-pointer ${
                      langMenuOpen || isNonKo ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    {liveTranslation.translating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Languages className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="text-[10.5px] font-semibold leading-none tracking-tight">
                      {activeLangOpt.shortBadge}
                    </span>
                  </button>
                );
              })()}
            </div>

            {langMenuOpen &&
              langMenuPos &&
              createPortal(
                <div
                  ref={langDropdownRef}
                  data-no-translate="true"
                  role="menu"
                  aria-label="실시간 번역 언어 선택"
                  style={{ left: langMenuPos.left, top: langMenuPos.top }}
                  className="fixed z-[120] w-[176px] p-1 rounded-lg border shadow-xl flex flex-col gap-0.5 bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)]"
                >
                  <div className="px-2 py-1 text-[10px] font-semibold text-[var(--ui-text-muted)] flex items-center justify-between border-b border-[var(--ui-border)] mb-0.5">
                    <span>실시간 번역</span>
                    {liveTranslation.translating && (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    )}
                  </div>
                  {UI_LANGUAGE_OPTIONS.map((opt) => {
                    const active = liveTranslation.lang === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => handleSelectUiLanguage(opt.code)}
                        className={`w-full py-1.5 px-2 rounded-md flex items-center justify-between gap-2 text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)] font-semibold'
                            : 'text-[var(--ui-text-primary)] hover:text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span className="w-5 text-center font-mono text-[10px] opacity-85 shrink-0">
                            {opt.shortBadge}
                          </span>
                          <span className="truncate">{opt.nativeName}</span>
                          {opt.isDefault && (
                            <span className="text-[9px] opacity-75 shrink-0">(기본)</span>
                          )}
                        </span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>,
                document.body
              )}
            </>
            ))}

            {renderToolbarSlot('account', (
            authUser ? (
              <button
                type="button"
                onClick={() => {
                  setRequestedSidebarTab((prev) => ({
                    tab: 'settings',
                    seq: (prev?.seq ?? 0) + 1,
                  }));
                  setLeftOpen(true);
                }}
                title={`${authUser.displayName || authUser.email || 'Google 계정'} · 계정 및 클라우드 동기화 설정`}
                aria-label="로그인 계정 및 동기화 설정"
                className={`relative h-7 px-1.5 border flex items-center gap-1 transition-colors shrink-0 cursor-pointer ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="w-4 h-4 rounded-full text-[9.5px] font-bold flex items-center justify-center shrink-0 bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]">
                    {(authUser.displayName || authUser.email || 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden lg:inline text-[10.5px] font-medium max-w-[68px] truncate tracking-[-0.04em]">
                  {authUser.displayName || authUser.email?.split('@')[0] || '계정'}
                </span>
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    syncStatus === 'error'
                      ? 'bg-rose-500'
                      : syncStatus === 'saving' ||
                        syncStatus === 'loading' ||
                        syncStatus === 'checking' ||
                        syncStatus === 'pending'
                      ? 'bg-amber-400 animate-pulse'
                      : theme === 'red'
                      ? 'bg-[#EF4444]'
                      : 'bg-emerald-400'
                  }`}
                  aria-hidden="true"
                />
              </button>
            ) : (
              <button
                type="button"
                disabled={!authReady || authBusy}
                onClick={() => void handleGoogleLogin()}
                title="Google 로그인 (클라우드 자동 동기화)"
                aria-label="Google 로그인"
                className="h-7 px-2 border flex items-center gap-1 text-[10.5px] font-medium whitespace-nowrap transition-colors shrink-0 cursor-pointer disabled:opacity-50 bg-[var(--ui-bg-surface)] border-[var(--ui-accent)] text-[var(--ui-accent-text)] hover:bg-[var(--ui-bg-hover)]"
                style={{ borderRadius: '4px' }}
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline tracking-[-0.04em]">로그인</span>
              </button>
            )))}
        </div>
          </div>
        </header>

          {headerScrollState.canRight && (
            <button
              type="button"
              onClick={() => scrollHeaderBy(240)}
              title="상단 메뉴바 오른쪽으로 이동"
              aria-label="상단 메뉴바 오른쪽으로 슬라이드"
              className="absolute right-0 top-0 bottom-0 z-20 w-8 flex items-center justify-end pr-1 cursor-pointer transition-opacity text-[var(--ui-text-primary)] hover:text-[var(--ui-accent-text)]"
              style={{
                background:
                  'linear-gradient(to left, var(--ui-header-bg, var(--ui-bg-main)) 62%, transparent 100%)',
              }}
            >
              <span className="w-6 h-7 rounded-md border flex items-center justify-center shadow-sm bg-[var(--ui-bg-surface)] border-[var(--ui-border)]">
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </span>
            </button>
          )}
          </div>
          <div aria-hidden="true" className="hidden 2xl:block w-[76px] shrink pointer-events-none" />
        </div>
      </div>

      {/* Global floating error toast for Firebase Auth / Firestore Sync */}
      <AuthSyncControls
        toastOnly
        theme={theme}
        user={authUser}
        authReady={authReady}
        authBusy={authBusy}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        syncError={syncError}
        authError={authError}
        onLogin={handleGoogleLogin}
        onLogout={handleGoogleLogout}
        onManualSync={handleManualCloudSync}
        onDismissError={handleDismissAuthSyncError}
      />

      {/* Main Observatory Workspace: Left Overlay Drawer + Flex Star Chart + Right Pushed Drawer */}
      <main
        ref={mainWorkspaceRef}
        onMouseMove={handleMainMouseMove}
        onMouseLeave={handleMainMouseLeave}
        className="relative flex-1 min-h-0 overflow-hidden flex"
      >
        {/* Star Chart + Bottom Time Dock (optionally pushes sideways when sidebars open) */}
        <div
          className="flex-1 min-w-0 h-full flex flex-col min-h-0 overflow-hidden transition-[margin] duration-200 ease-out"
          style={{
            marginLeft: sidebarsPushChart && leftOpen ? '270px' : '0px',
            marginRight: sidebarsPushChart && rightOpen ? '292px' : '0px',
          }}
        >
          <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            <StarChartCanvas
              ref={canvasHandleRef}
              view={view}
              theme={theme}
              uiThemePreset={uiThemePreset}
              layers={tourAwareLayers}
              optics={tourAwareOptics}
              observer={observer}
              hips={tourAwareHips}
              catalogs={catalogs}
              selected={selected}
              centerLocked={centerLocked}
              solarTrails={
                tourState.active || tempHiddenLayers.solar ? emptySolarTrails : solarTrails
              }
              sessionIds={tourState.active || starHopCleanActive ? emptySessionIds : sessionIds}
              sessionPlan={sessionPlan}
              challenges={chartChallenges}
              hoverPreview={chartHoverPreview}
              leftDrawerOpen={leftOpen && !sidebarsPushChart}
              rightDrawerOpen={rightOpen && !sidebarsPushChart}
              challengePickMode={isChallengePicking}
              challengePickAllowEmpty={challengePickAllowEmpty}
              challengeDraftCount={challengeDraft?.checkpoints.length ?? 0}
              onChangeView={handleChangeView}
              onSelect={handleSelect}
              onUnlockCenter={handleUnlockCenter}
              onUserCameraInteract={handleUserCameraInteract}
              onChallengeChartPick={handleChallengeChartPick}
              onUndoChallengeCheckpoint={handleUndoChallengeCheckpoint}
              rulerMode={rulerMode}
              rulerMeasurement={rulerMeasurement}
              onRulerPickPoint={handleRulerPickPoint}
              onClearRuler={handleClearRuler}
              onCloseRulerMode={handleCloseRulerMode}
              starHopMode={starHopMode}
              starHopStart={starHopStart}
              starHopTarget={starHopTarget}
              starHopRoute={starHopRoute}
              starHopActiveLegIndex={starHopActiveLegIndex}
              starHopShowFinderCircles={starHopShowFinderCircles}
              starHopCleanView={starHopCleanView}
              starHopMagLimit={starHopMagLimit}
              starHopDsoMagLimit={starHopDsoMagLimit}
              starHopMagOffset={effectiveLayers.magOffset}
              starHopMagTempActive={starHopTempMagOffset !== null}
              onStarHopChangeMagOffset={(nextMag) => setStarHopTempMagOffset(nextMag)}
              onStarHopResetMagOffset={() =>
                setStarHopTempMagOffset((prev) =>
                  prev !== null ? null : layers.magOffset !== 0 ? 0 : null
                )
              }
              onStarHopPickAnchor={handleStarHopPickAnchor}
              onStarHopSelectLeg={handleStarHopSelectLeg}
              onStarHopFitRoute={handleStarHopFitRoute}
              onStarHopToggleFinderCircles={handleStarHopToggleFinderCircles}
              onStarHopToggleCleanView={handleToggleStarHopCleanView}
              onClearStarHop={handleClearStarHop}
              onCloseStarHopMode={handleCloseStarHopMode}
              onToggleStarHopMode={handleToggleStarHopMode}
              onToggleAsterismMode={handleToggleAsterismMode}
              onOpenQuickSearch={() => setQuickSearchOpen(true)}
              onOpenLunarTool={(mode) => setLunarToolMode(mode)}
              onOpenSolarWeather={(tab) =>
                setSolarWeatherModal({ open: true, tab: tab ?? 'sun' })
              }
              onToggleSessionItem={handleToggleSessionItem}
              onJumpCardinal={handleJumpCardinal}
              dwarfOverlay={dwarfOverlay}
              equipmentPointing={equipmentPointing}
              dwarfConnected={dwarf.status.connectionState === 'connected'}
              dwarfCalibrating={
                dwarf.status.calibrationState === 1 || dwarf.status.calibrationState === 4
              }
              dwarfScopeLocked={dwarfScopeLocked}
              dwarfSynced={dwarf.status.isSynced}
              dwarfSyncedTargetName={dwarf.status.syncedTargetName}
              onOpenDwarfControl={handleOpenDwarfControl}
              onDwarfStartCalibration={() => {
                setDwarfHudOpen(true);
                void dwarf.startCalibration();
              }}
              onDwarfStopCalibration={() => {
                setDwarfHudOpen(true);
                void dwarf.stopCalibration();
              }}
              onToggleDwarfScopeLock={handleToggleDwarfScopeLock}
              onDwarfDisconnect={() => {
                void dwarf.disconnect();
              }}
              onDwarfGotoPoint={handleDwarfGotoPoint}
              onDwarfSyncPoint={handleDwarfSyncPoint}
              asterismMode={asterismMode}
              asterismStore={tourAwareAsterismStore}
              asterismTool={asterismTool}
              asterismPopover={asterismPopover}
              asterismSelectedId={asterismSelectedId}
              asterismDraft={asterismDraft}
              asterismCanUndo={asterismPast.length > 0}
              asterismCanRedo={asterismFuture.length > 0}
              onChangeAsterismTool={handleChangeAsterismTool}
              onChangeAsterismPopover={setAsterismPopover}
              onOpenAsterismShapeProps={handleOpenAsterismShapeProps}
              onSelectAsterism={handleSelectAsterism}
              onAddAsterismDraftPoint={handleAddAsterismDraftPoint}
              onFinishAsterismDraft={handleFinishAsterismDraft}
              onUndoAsterismDraftPoint={handleUndoAsterismDraftPoint}
              onCancelAsterismDraft={handleCancelAsterismDraft}
              onCreateAsterismLabel={handleCreateAsterismLabel}
              onCreateAsterismNote={handleCreateAsterismNote}
              onLiveEditAsterismNote={handleLiveEditAsterismNote}
              onToggleAsterismNoteCollapsed={handleToggleAsterismNoteCollapsed}
              onCreateAsterismCircle={handleCreateAsterismCircle}
              onStartNewAsterismFromStar={handleStartNewAsterismFromStar}
              onMoveAsterismVertex={handleMoveAsterismVertex}
              onInsertAsterismVertex={handleInsertAsterismVertex}
              onDeleteAsterismVertex={handleDeleteAsterismVertex}
              onCommitAsterismDrag={handleCommitAsterismDrag}
              onUndoAsterism={handleUndoAsterism}
              onRedoAsterism={handleRedoAsterism}
              onCloseAsterismMode={handleCloseAsterismMode}
              onUpdateAsterismObject={handleUpdateAsterismObject}
              onDeleteAsterismObject={handleDeleteAsterismObject}
              onUpdateAsterismSettings={handleUpdateAsterismSettings}
              onSetAsterismActiveLayer={handleSetAsterismActiveLayer}
              onToggleAsterismLayerVisible={handleToggleAsterismLayerVisible}
              onCreateAsterismLayer={handleCreateAsterismLayer}
              onRenameAsterismLayer={handleRenameAsterismLayer}
              onDeleteAsterismLayer={handleDeleteAsterismLayer}
              onSetActiveAsterism={handleSetActiveAsterism}
              onCreateAsterismGroup={handleCreateAsterismGroup}
              onRequestNewAsterism={handleRequestNewAsterism}
              onUpdateAsterismGroup={handleUpdateAsterismGroup}
              onDeleteAsterismGroup={handleDeleteAsterismGroup}
              onToggleAsterismGroupVisible={handleToggleAsterismGroupVisible}
              onApplyDefaultsToAsterismGroup={handleApplyDefaultsToAsterismGroup}
              onSaveAsterismGroupView={handleSaveAsterismGroupView}
              onFocusAsterismGroup={handleFocusAsterismGroup}
              onLoadAsterismPresets={handleLoadAsterismPresets}
              onImportAsterismBundle={handleImportAsterismBundle}
              onChangeOptics={setOptics}
            />
            <TourGuideOverlay
              tour={tourState}
              dwellProgress={tourDwellProgress}
              theme={theme}
              isCurrentCheckpointObserved={isCurrentTourCheckpointObserved}
              onPrev={handlePrevTourStop}
              onNext={handleNextTourStop}
              onTogglePlay={handleToggleTourPlay}
              onJump={handleJumpTourStop}
              onStop={handleStopTour}
              onCycleDwellSec={handleCycleTourDwellSec}
              onToggleObserved={
                tourState.trackId && currentTourStop?.checkpointId
                  ? () =>
                      handleToggleChallengeCheckpoint(
                        tourState.trackId!,
                        currentTourStop.checkpointId!
                      )
                  : undefined
              }
            />
            <QuickExploreModal
              open={quickSearchOpen}
              onClose={() => setQuickSearchOpen(false)}
              onOpenSidebarExplore={() => {
                setRequestedSidebarTab((prev) => ({
                  tab: 'explore',
                  seq: (prev?.seq ?? 0) + 1,
                }));
                setLeftOpen(true);
              }}
              theme={theme}
              view={view}
              layers={layers}
              observer={observer}
              catalogs={catalogs}
              selected={selected}
              onChangeView={handleChangeView}
              onChangeLayers={setLayers}
              onSelect={(item, opts) => handleSelect(item, opts)}
              onUnlockCenter={handleUnlockCenter}
              onSearchActiveChange={setSearchActive}
              onOpenCometFilterSettings={() => {
                setQuickSearchOpen(false);
                setRequestedSidebarTab((prev) => ({
                  tab: 'layers',
                  seq: (prev?.seq ?? 0) + 1,
                }));
                setLeftOpen(true);
              }}
              onOpenSolarExploreTool={handleOpenSolarExploreTool}
            />
            <LunarToolModal
              ref={lunarToolModalRef}
              mode={lunarToolMode}
              onChangeMode={setLunarToolMode}
              onClose={() => setLunarToolMode(null)}
              onRequestPrint={(m) => void handlePrintLunarView(m)}
              theme={theme}
              observer={observer}
              optics={optics}
              equipmentLocker={equipmentLocker}
              sensorEquipmentLabel={activeSensorEquipmentName}
            />
            <SolarWeatherModal
              open={solarWeatherModal.open}
              initialTab={solarWeatherModal.tab}
              onClose={() => setSolarWeatherModal((prev) => ({ ...prev, open: false }))}
              theme={theme}
            />
            <SolarExplorerModal
              tool={solarSimModal}
              onClose={() => setSolarSimModal(null)}
              onJumpToPlanetId={(planetId) => {
                const body = getSolarSystemBodies(observer.timestampMs).find(
                  (b) => b.id === planetId
                );
                if (!body) return;
                handleUnlockCenter();
                setLayers((p) => (p.showSolarSystem ? p : { ...p, showSolarSystem: true }));
                handleChangeView((p) => ({
                  ...p,
                  ra: ((body.ra / 15) % 24 + 24) % 24,
                  dec: body.dec,
                  fsz: planetId === 'Uranus' || planetId === 'Neptune' ? 4 : 18,
                }));
                handleSelect({ kind: 'planet', data: body }, { forceOpenDetail: true });
              }}
              onScrubTime={(nextTimestampMs) => {
                slewingToCenterRef.current = false;
                handleChangeObserver((prev) => ({
                  ...prev,
                  timestampMs: nextTimestampMs,
                  useLiveTime: false,
                  isPlaying: false,
                }));
              }}
              observer={observer}
              catalogs={catalogs}
              theme={theme}
            />
            {selected && detailWindowOpen && !tourState.active && (
              <CelestialInfoWindow
                selected={selected}
                centerLocked={centerLocked}
                solarTrails={solarTrails}
                theme={theme}
                nameLanguage={layers.starLabelLanguage ?? 'ko'}
                constellationLineStyle={layers.constellationLineStyle}
                observer={observer}
                optics={optics}
                equipmentLocker={equipmentLocker}
                savedSites={savedSites}
                catalogs={catalogs}
                sessionPlan={sessionPlan}
                observingLists={observingListsState.lists}
                tonightListId={observingListsState.tonightListId}
                observationLogStore={observationLogStore}
                asterismMode={asterismMode}
                leftDrawerOpen={leftOpen && !sidebarsPushChart}
                rightDrawerOpen={rightOpen && !sidebarsPushChart}
                dockSide={infoWindowDockSide}
                onChangeDockSide={setInfoWindowDockSide}
                onClose={() => setDetailWindowOpen(false)}
                onToggleCenterLock={handleToggleCenterLock}
                onToggleSolarTrail={handleToggleSolarTrail}
                onClearSolarTrails={handleClearSolarTrails}
                onChangeView={handleChangeView}
                onChangeOptics={setOptics}
                onToggleSessionItem={handleToggleSessionItem}
                onSaveObservationLog={handleSaveObservationLog}
                onDeleteObservationLog={handleDeleteObservationLog}
                onToggleObjectObserved={handleToggleObjectObserved}
                onOpenObservationLogsTab={() => {
                  setInspectorTab('log');
                  setRightOpen(true);
                }}
                activeStarHopStartId={
                  starHopRoute &&
                  starHopRoute.target.kind === selected.kind &&
                  starHopRoute.target.id === selected.data.id
                    ? starHopRoute.start.id
                    : null
                }
                onStartStarHopFromGuide={handleStartStarHopFromGuide}
                onClearInteractiveStarHop={handleCloseStarHopMode}
                onSelectObject={(item) => {
                  setSelected(item);
                  setDetailWindowOpen(true);
                }}
                onOpenLunarTool={(mode) => setLunarToolMode(mode)}
                onOpenSolarWeather={(tab) =>
                  setSolarWeatherModal({ open: true, tab: tab ?? 'sun' })
                }
                onScrubTime={(nextTimestampMs) => {
                  slewingToCenterRef.current = false;
                  if (!centerLockedRef.current) {
                    centerLockedRef.current = true;
                    setCenterLocked(true);
                  }
                  handleChangeObserver((prev) => ({
                    ...prev,
                    timestampMs: nextTimestampMs,
                    useLiveTime: false,
                    isPlaying: false,
                  }));
                }}
                onJumpToNow={() => {
                  const now = Date.now();
                  slewingToCenterRef.current = false;
                  if (!centerLockedRef.current) {
                    centerLockedRef.current = true;
                    setCenterLocked(true);
                  }
                  handleChangeObserver((prev) => ({
                    ...prev,
                    useLiveTime: true,
                    isPlaying: true,
                    timeRateSecPerSec: 1,
                    timestampMs: now,
                  }));
                }}
                dwarfConnected={dwarf.status.connectionState === 'connected'}
                onSendToDwarf={handleSendSelectedToDwarf}
                onOpenDwarfModal={handleOpenDwarfModal}
              />
            )}
            <EquipmentControlWindow
              theme={theme}
              open={equipmentOpen}
              onClose={() => setEquipmentOpen(false)}
              ctl={equipment}
              observer={observer}
              selected={selected}
              dwarfConnected={dwarf.status.connectionState === 'connected'}
              onOpenDwarf={() => {
                // DWARF is opened as the small floating window (connection panel when disconnected).
                if (dwarfModalOpen) handleCloseDwarfModal();
                setDwarfHudOpen(true);
              }}
              onCenterChart={(raDeg, decDeg) => canvasHandleRef.current?.smoothCenterOn(raDeg, decDeg)}
            />
            <SystemLogModal
              open={logModalOpen}
              onClose={() => setLogModalOpen(false)}
              theme={theme}
              view={view}
              observer={observer}
              equipmentSnapshot={equipment.snapshot}
              dwarfConnectionState={dwarf.status.connectionState}
            />
            <DwarfFloatingWindow
              open={dwarfHudOpen && !dwarfModalOpen}
              onClose={() => setDwarfHudOpen(false)}
              onOpenFullModal={handleOpenDwarfModal}
              theme={theme}
              observer={observer}
              selected={selected}
              dwarf={dwarf}
              dwarfScopeLocked={dwarfScopeLocked}
              onToggleDwarfScopeLock={handleToggleDwarfScopeLock}
              leftDrawerOpen={leftOpen && !sidebarsPushChart}
              rightDrawerOpen={rightOpen && !sidebarsPushChart}
            />
            <DwarfControlModal
              open={dwarfModalOpen}
              onClose={handleCloseDwarfModal}
              theme={theme}
              observer={observer}
              selected={selected}
              status={dwarf.status}
              prefs={dwarf.prefs}
              onChangePrefs={dwarf.setPrefs}
              busyAction={dwarf.busyAction}
              actionNotice={dwarf.actionNotice}
              onClearNotice={() => dwarf.setActionNotice(null)}
              onConnect={dwarf.connect}
              onConnectSimulator={dwarf.connectSimulator}
              onDisconnect={dwarf.disconnect}
              onReconnect={dwarf.reconnect}
              onRebootDevice={dwarf.rebootDevice}
              onShutdownDevice={dwarf.shutdownDevice}
              onPrepare={dwarf.prepare}
              onStartCalibration={dwarf.startCalibration}
              onStopCalibration={dwarf.stopCalibration}
              onRunAutofocus={dwarf.runAutofocus}
              onStopAutofocus={dwarf.stopAutofocus}
              onManualFocusStep={dwarf.manualFocusStep}
              onStartManualFocus={dwarf.startManualFocus}
              onStopManualFocus={dwarf.stopManualFocus}
              onMoveFocusToPosition={dwarf.moveFocusToPosition}
              onSyncToTarget={dwarf.syncToTarget}
              onSyncToHorizontal={dwarf.syncToHorizontal}
              onGotoTarget={dwarf.gotoTarget}
              onOneClickGotoTarget={dwarf.oneClickGotoTarget}
              onStopGoto={dwarf.stopGoto}
              onStartEqSolving={dwarf.startEqSolving}
              onStopEqSolving={dwarf.stopEqSolving}
              onApplyCaptureParams={() => dwarf.applyCaptureParams()}
              onApplyWideCaptureParams={() => dwarf.applyWideCaptureParams()}
              onToggleExposureMode={dwarf.toggleExposureMode}
              onSelectShootingMode={dwarf.selectShootingMode}
              onTriggerGeneralShoot={dwarf.triggerGeneralShoot}
              onSwitchCameraChannel={dwarf.switchCameraChannel}
              streamRefreshToken={dwarf.streamRefreshToken}
              teleRefreshToken={dwarf.teleRefreshToken}
              wideRefreshToken={dwarf.wideRefreshToken}
              onStartCapture={() => dwarf.startCapture()}
              onStopCapture={dwarf.stopCapture}
              onContinueCapture={dwarf.continueCapture}
              onSetRgbLight={dwarf.setRgbLight}
              onSetPowerIndicator={dwarf.setPowerIndicator}
              onSetMasterLock={dwarf.setMasterLock}
              onListDarks={dwarf.listDarks}
              onStartDark={dwarf.startDark}
              onStopDark={dwarf.stopDark}
              onMotorAction={dwarf.motorAction}
              onStartJoystick={dwarf.startJoystick}
              onStopJoystick={dwarf.stopJoystick}
              onSaveHost={dwarf.saveHost}
              onSelectSavedHost={dwarf.selectSavedHost}
              onRemoveSavedHost={dwarf.removeSavedHost}
              photoSaveDir={dwarf.photoSaveDir}
              defaultPhotoSaveDir={dwarf.defaultPhotoSaveDir}
              savedPhotos={dwarf.savedPhotos}
              albumItems={dwarf.albumItems}
              onUpdatePhotoSaveDir={dwarf.updatePhotoSaveDir}
              onPickPhotoSaveDir={dwarf.pickPhotoSaveDir}
              onOpenFolderPicker={dwarf.openFolderPicker}
              onFetchAlbum={dwarf.fetchDwarfAlbum}
              onSaveAlbumPhoto={dwarf.saveDwarfAlbumPhoto}
              onOpenCameraStream={dwarf.openCameraStream}
              onSaveLiveSnapshot={dwarf.saveLiveSnapshot}
              onCenterByOffset={dwarf.centerByViewOffset}
              canPickNativeDirectory={dwarf.canPickNativeDirectory}
            />
            <DwarfFolderPickerModal
              open={dwarf.folderPickerOpen}
              onClose={() => dwarf.setFolderPickerOpen(false)}
              theme={theme}
              photoSaveDir={dwarf.photoSaveDir}
              defaultPhotoSaveDir={dwarf.defaultPhotoSaveDir}
              canPickNativeDirectory={dwarf.canPickNativeDirectory}
              onBrowseDirs={dwarf.browseDirectories}
              onSelectSaveDir={dwarf.updatePhotoSaveDir}
              onPickNativeDirectory={dwarf.pickPhotoSaveDir}
            />

            {/* Bottom-Center Draggable Time Control Panel */}
            {timeControlOpen && (
              <TimeControlBar
                theme={theme}
                observer={observer}
                onChangeObserver={handleChangeObserver}
                rightDrawerOpen={rightOpen && !sidebarsPushChart}
                onClose={() => setTimeControlOpen(false)}
              />
            )}
          </div>
        </div>

        {/* Left Overlay Control Drawer (270px, auto-hides on mouse leave) */}
        <div
          onMouseEnter={() => {
            pointerInLeftRef.current = true;
            clearLeftHideTimer();
          }}
          onMouseLeave={() => {
            pointerInLeftRef.current = false;
            if (leftOpen) scheduleLeftHide(260);
          }}
          onPointerDownCapture={(e) => {
            pointerDownInLeftRef.current = true;
            const target = e.target as HTMLElement | null;
            if (
              target &&
              (target.tagName === 'SELECT' ||
                (target.tagName === 'INPUT' &&
                  ['color', 'file', 'datetime-local', 'date', 'time'].includes(
                    (target as HTMLInputElement).type
                  )) ||
                Boolean(target.closest('label')?.querySelector('input[type="color"],input[type="file"]')))
            ) {
              nativePickerInLeftRef.current = true;
            }
          }}
          onChangeCapture={(e) => {
            const target = e.target as HTMLElement | null;
            if (
              target &&
              (target.tagName === 'SELECT' ||
                (target.tagName === 'INPUT' &&
                  ['color', 'file', 'datetime-local', 'date', 'time'].includes(
                    (target as HTMLInputElement).type
                  )))
            ) {
              nativePickerInLeftRef.current = false;
            }
          }}
          className={`no-print absolute inset-y-0 left-0 z-30 w-[270px] transition-transform duration-200 ease-out shadow-2xl ${
            leftOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
          }`}
        >
          <ControlSidebar
            key={resetCount}
            view={view}
            theme={theme}
            layers={layers}
            optics={optics}
            observer={observer}
            hips={hips}
            catalogs={catalogs}
            selected={selected}
            equipmentLocker={equipmentLocker}
            savedSites={savedSites}
            sessionPlanCount={sessionPlan.length}
            onChangeView={handleChangeView}
            onChangeLayers={setLayers}
            onChangeOptics={setOptics}
            onChangeObserver={handleChangeObserver}
            onChangeHips={setHips}
            onSelect={(item) => handleSelect(item)}
            onSearchActiveChange={setSearchActive}
            onAddOrUpdateEquipment={handleAddOrUpdateEquipment}
            onDeleteEquipment={handleDeleteEquipment}
            onToggleActiveEquipment={handleToggleActiveEquipment}
            onSelectActiveEquipment={handleSelectActiveEquipment}
            onImportEquipmentLocker={handleImportEquipmentLocker}
            onOpenSiteMap={handleOpenSiteMap}
            onSaveSite={handleSaveSite}
            onDeleteSite={handleDeleteSite}
            onImportSites={handleImportSites}
            onImportLayerSettings={handleImportLayerSettings}
            onResetLayerSettings={handleResetLayerSettings}
            onChangeTheme={handleChangeTheme}
            uiThemePreset={uiThemePreset}
            onChangeUiThemePreset={handleSelectUiThemePreset}
            activeThemeIsCustom={activeThemeIsCustom}
            userCustomTheme={userCustomTheme}
            onSelectUserCustomTheme={handleSelectUserCustomTheme}
            redIntensity={redIntensity}
            onChangeRedIntensity={setRedIntensity}
            uiFontFamily={uiFontFamily}
            onChangeUiFontFamily={setUiFontFamily}
            uiFontSizeStep={uiFontSizeStep}
            onChangeUiFontSizeStep={setUiFontSizeStep}
            sidebarsPinned={sidebarsPinned}
            onChangeSidebarsPinned={setSidebarsPinned}
            sidebarsPushChart={sidebarsPushChart}
            onChangeSidebarsPushChart={setSidebarsPushChart}
            headerToolbarVisibility={headerToolbarVisibility}
            onChangeHeaderToolbarVisibility={setHeaderToolbarVisibility}
            headerToolbarOrder={headerToolbarOrder}
            onChangeHeaderToolbarOrder={setHeaderToolbarOrder}
            headerEditMode={headerEditMode}
            onChangeHeaderEditMode={handleSetHeaderEditMode}
            authUser={authUser}
            authReady={authReady}
            authBusy={authBusy}
            syncStatus={syncStatus}
            lastSyncedAt={lastSyncedAt}
            syncError={syncError}
            authError={authError}
            onLogin={handleGoogleLogin}
            onLogout={handleGoogleLogout}
            onManualSync={handleManualCloudSync}
            onDismissAuthError={handleDismissAuthSyncError}
            onOpenSolarExploreTool={handleOpenSolarExploreTool}
            requestedTab={requestedSidebarTab}
            dwarf={dwarf}
            dwarfHudOpen={dwarfHudOpen}
            onToggleDwarfHud={() => setDwarfHudOpen((o) => !o)}
            onOpenDwarfModal={handleOpenDwarfModal}
            onOpenLogModal={() => setLogModalOpen(true)}
          />
        </div>

        {/* Left Screen-Edge Auto-Open Trigger Strip (disabled when sidebars are pinned) */}
        {!leftOpen && !sidebarsPinned && (
          <div
            aria-hidden="true"
            onMouseEnter={() => {
              if (sidebarsPinnedRef.current) return;
              pointerInLeftRef.current = true;
              clearLeftHideTimer();
              setLeftOpen(true);
            }}
            className="no-print absolute inset-y-0 left-0 z-30 w-2.5"
          />
        )}

        {/* Left Edge Pull-Handle Tab */}
        <button
          type="button"
          onClick={() => {
            clearLeftHideTimer();
            if (sidebarsPinnedRef.current && leftOpenRef.current) {
              clearPinnedLeftTabHideTimer();
              pointerOnPinnedLeftTabRef.current = false;
              setPinnedLeftTabVisible(false);
            }
            setLeftOpen((o) => !o);
          }}
          onMouseEnter={() => {
            if (sidebarsPinnedRef.current) {
              pointerOnPinnedLeftTabRef.current = true;
              clearPinnedLeftTabHideTimer();
              setPinnedLeftTabVisible(true);
              return;
            }
            pointerInLeftRef.current = true;
            clearLeftHideTimer();
            if (!leftOpen) setLeftOpen(true);
          }}
          onMouseLeave={() => {
            if (sidebarsPinnedRef.current) {
              pointerOnPinnedLeftTabRef.current = false;
              schedulePinnedLeftTabHide(180);
              return;
            }
            pointerInLeftRef.current = false;
            if (leftOpen) scheduleLeftHide(260);
          }}
          onFocus={() => {
            if (sidebarsPinnedRef.current) {
              clearPinnedLeftTabHideTimer();
              setPinnedLeftTabVisible(true);
            }
          }}
          onBlur={() => {
            if (sidebarsPinnedRef.current && !pointerOnPinnedLeftTabRef.current) {
              schedulePinnedLeftTabHide(140);
            }
          }}
          title={
            sidebarsPinned
              ? leftOpen
                ? '클릭하여 왼쪽 메뉴 접기 (고정 모드)'
                : '클릭하여 왼쪽 메뉴 펼치기 (고정 모드)'
              : leftOpen
              ? '왼쪽 메뉴 접기'
              : '왼쪽 메뉴 펼치기'
          }
          aria-label={leftOpen ? '왼쪽 메뉴 접기' : '왼쪽 메뉴 펼치기'}
          className={`no-print absolute z-30 top-[30%] -translate-y-1/2 h-16 w-5 border border-l-0 flex items-center justify-center transition-[left,translate,transform,opacity,background-color,box-shadow] duration-200 ease-out cursor-pointer bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)] border-[var(--ui-border)] shadow-md ${
            sidebarsPinned
              ? leftOpen || pinnedLeftTabVisible
                ? 'opacity-100 hover:opacity-90 pointer-events-auto translate-x-0'
                : 'opacity-0 pointer-events-none -translate-x-2 focus-visible:opacity-100 focus-visible:pointer-events-auto focus-visible:translate-x-0'
              : 'hover:opacity-90'
          }`}
          style={{
            left: leftOpen ? '270px' : '0px',
            borderTopRightRadius: '6px',
            borderBottomRightRadius: '6px',
          }}
        >
          {leftOpen ? (
            <ChevronLeft className="w-3.5 h-3.5 stroke-[2.5]" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
          )}
        </button>

        {/* Right Overlay Menu Drawer (292px, auto-hides on mouse leave) */}
        <div
          onMouseEnter={() => {
            pointerInRightRef.current = true;
            clearRightHideTimer();
          }}
          onMouseLeave={() => {
            pointerInRightRef.current = false;
            if (rightOpen) scheduleRightHide(260);
          }}
          onDragStartCapture={() => {
            draggingInRightRef.current = true;
            clearRightHideTimer();
          }}
          onDragEndCapture={() => {
            draggingInRightRef.current = false;
            if (!pointerInRightRef.current && rightOpen) {
              scheduleRightHide(260);
            }
          }}
          onPointerDownCapture={(e) => {
            pointerDownInRightRef.current = true;
            const target = e.target as HTMLElement | null;
            if (
              target &&
              (target.tagName === 'SELECT' ||
                (target.tagName === 'INPUT' &&
                  ['color', 'file', 'datetime-local', 'date', 'time'].includes(
                    (target as HTMLInputElement).type
                  )) ||
                Boolean(target.closest('label')?.querySelector('input[type="color"],input[type="file"]')))
            ) {
              nativePickerInRightRef.current = true;
            }
          }}
          onChangeCapture={(e) => {
            const target = e.target as HTMLElement | null;
            if (
              target &&
              (target.tagName === 'SELECT' ||
                (target.tagName === 'INPUT' &&
                  ['color', 'file', 'datetime-local', 'date', 'time'].includes(
                    (target as HTMLInputElement).type
                  )))
            ) {
              nativePickerInRightRef.current = false;
            }
          }}
          className={`no-print absolute inset-y-0 right-0 z-30 w-[292px] transition-transform duration-200 ease-out shadow-2xl ${
            rightOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
          }`}
        >
          <ObjectInspector
            selected={selected}
            activeTab={inspectorTab}
            theme={theme}
            nameLanguage={layers.starLabelLanguage ?? 'ko'}
            observer={observer}
            onChangeObserver={handleChangeObserver}
            optics={optics}
            equipmentLocker={equipmentLocker}
            savedSites={savedSites}
            catalogs={catalogs}
            sessionPlan={sessionPlan}
            tonightManualEntries={observingListsState.tonightEntries}
            observingLists={observingListsState.lists}
            tonightListId={observingListsState.tonightListId}
            challenges={challenges}
            onHoverPreview={setChartHoverPreview}
            onTabChange={setInspectorTab}
            onClose={() => setRightOpen(false)}
            onSelect={handleSelect}
            onChangeView={handleChangeView}
            onSetTonightList={handleSetTonightList}
            onCreateObservingList={handleCreateObservingList}
            onRenameObservingList={handleRenameObservingList}
            onDeleteObservingList={handleDeleteObservingList}
            onToggleSessionItem={handleToggleSessionItem}
            onToggleObserved={handleToggleObserved}
            onUpdateNotes={handleUpdateNotes}
            onAddRecommendedTonight={handleAddRecommendedTonight}
            onReorderTonightEntries={handleReorderTonightEntries}
            onReorderObservingLists={handleReorderObservingLists}
            onReorderObservingListEntries={handleReorderObservingListEntries}
            onImportSkylist={handleImportSkylistSession}
            onExportSkylist={handleExportSkylistSession}
            highlightSessionPlan={layers.highlightSessionPlan}
            onToggleHighlightSessionPlan={(enabled) =>
              setLayers((p) => ({ ...p, highlightSessionPlan: enabled }))
            }
            sessionPlanColor={layers.sessionPlanColor}
            onChangeSessionPlanColor={(color) =>
              setLayers((p) => ({ ...p, sessionPlanColor: color }))
            }
            sessionPlanOpacity={layers.sessionPlanOpacity}
            onChangeSessionPlanOpacity={(opacity) =>
              setLayers((p) => ({ ...p, sessionPlanOpacity: opacity }))
            }
            challengeColor={layers.challengeColor}
            onChangeChallengeColor={(color) =>
              setLayers((p) => ({ ...p, challengeColor: color }))
            }
            onToggleAllChallengesOnChart={handleToggleAllChallengesOnChart}
            challengeOpacity={layers.challengeOpacity}
            onChangeChallengeOpacity={(opacity) =>
              setLayers((p) => ({ ...p, challengeOpacity: opacity }))
            }
            challengeLineWidth={layers.challengeLineWidth}
            onChangeChallengeLineWidth={(lineWidth) =>
              setLayers((p) => ({ ...p, challengeLineWidth: lineWidth }))
            }
            challengeDraft={challengeDraft}
            challengeDraftIsNew={challengeDraftIsNew}
            challengePickAllowEmpty={challengePickAllowEmpty}
            challengeDraftNotice={challengeDraftNotice}
            onStartCreateChallengeDraft={handleStartCreateChallengeDraft}
            onStartEditChallengeDraft={handleStartEditChallengeDraft}
            onChangeChallengeDraft={setChallengeDraft}
            onCancelChallengeDraft={handleCancelChallengeDraft}
            onChangeChallengePickAllowEmpty={setChallengePickAllowEmpty}
            onClearChallengeDraftNotice={() => setChallengeDraftNotice(null)}
            currentFovDeg={view.fsz}
            onAddCenterChallengeCheckpoint={handleAddCenterChallengeCheckpoint}
            onToggleChallengeOnChart={handleToggleChallengeOnChart}
            onToggleChallengeCheckpoint={handleToggleChallengeCheckpoint}
            onUpdateChallengeCheckpointNote={handleUpdateChallengeCheckpointNote}
            onUpdateChallengeCheckpointFov={handleUpdateChallengeCheckpointFov}
            onSelectChallengeCheckpoint={handleSelectChallengeCheckpoint}
            onFrameChallengeTrack={handleFrameChallengeTrack}
            onPrintChallengeCertificate={handlePrintChallengeCertificate}
            onSaveChallengeTrack={handleSaveChallengeTrack}
            onDeleteChallengeTrack={handleDeleteChallengeTrack}
            onResetBuiltInChallenge={handleResetBuiltInChallenge}
            onImportChallenges={handleImportChallenges}
            onReorderChallengeTracks={handleReorderChallengeTracks}
            onReorderChallengeCheckpoints={handleReorderChallengeCheckpoints}
            tourState={tourState}
            tonightTourStops={tonightTourStops}
            onStartTonightTour={handleStartTonightTour}
            onStartChallengeTour={handleStartChallengeTour}
            onToggleTourPlay={handleToggleTourPlay}
            onStopTour={handleStopTour}
            onJumpTourStop={handleJumpTourStop}
            onChangeTourDwellSec={handleChangeTourDwellSec}
            asterismStore={asterismStore}
            asterismMode={asterismMode}
            asterismSelectedId={asterismSelectedId}
            onToggleAsterismMode={handleToggleAsterismMode}
            onSelectAsterism={handleSelectAsterism}
            onDeleteAsterismObject={handleDeleteAsterismObject}
            onSetAsterismActiveLayer={handleSetAsterismActiveLayer}
            onToggleAsterismLayerVisible={handleToggleAsterismLayerVisible}
            onSetAllAsterismLayersVisible={handleSetAllAsterismLayersVisible}
            onCreateAsterismLayer={handleCreateAsterismLayer}
            onRenameAsterismLayer={handleRenameAsterismLayer}
            onDeleteAsterismLayer={handleDeleteAsterismLayer}
            onSetActiveAsterism={handleSetActiveAsterism}
            onOpenAsterismLayers={handleOpenAsterismLayers}
            onOpenAsterismShapeProps={handleOpenAsterismShapeProps}
            onCreateAsterismGroup={handleCreateAsterismGroup}
            onRequestNewAsterism={handleRequestNewAsterism}
            onUpdateAsterismGroup={handleUpdateAsterismGroup}
            onDeleteAsterismGroup={handleDeleteAsterismGroup}
            onToggleAsterismGroupVisible={handleToggleAsterismGroupVisible}
            onFocusAsterismGroup={handleFocusAsterismGroup}
            onReorderAsterismLayers={handleReorderAsterismLayers}
            onReorderAsterismGroups={handleReorderAsterismGroups}
            onReorderAsterismObjects={handleReorderAsterismObjects}
            onLoadAsterismPresets={handleLoadAsterismPresets}
            onToggleAsterismPreset={handleToggleAsterismPreset}
            onFocusAsterismPreset={handleFocusAsterismPreset}
            onImportAsterismBundle={handleImportAsterismBundle}
            observationLogStore={observationLogStore}
            onSaveObservationLog={handleSaveObservationLog}
            onDeleteObservationLog={handleDeleteObservationLog}
            onToggleObjectObserved={handleToggleObjectObserved}
            onFocusObservationTarget={handleFocusObservationTarget}
            onImportObservationLogs={handleImportObservationLogs}
            onReorderObservationLogs={handleReorderObservationLogs}
          />
        </div>

        {/* Right Screen-Edge Auto-Open Trigger Strip (disabled when sidebars are pinned) */}
        {!rightOpen && !sidebarsPinned && (
          <div
            aria-hidden="true"
            onMouseEnter={() => {
              if (sidebarsPinnedRef.current) return;
              pointerInRightRef.current = true;
              clearRightHideTimer();
              setRightOpen(true);
            }}
            className="no-print absolute inset-y-0 right-0 z-30 w-2.5"
          />
        )}

        {/* Right Edge Pull-Handle Tab */}
        <button
          type="button"
          onClick={() => {
            clearRightHideTimer();
            if (sidebarsPinnedRef.current && rightOpenRef.current) {
              clearPinnedRightTabHideTimer();
              pointerOnPinnedRightTabRef.current = false;
              setPinnedRightTabVisible(false);
            }
            setRightOpen((o) => !o);
          }}
          onMouseEnter={() => {
            if (sidebarsPinnedRef.current) {
              pointerOnPinnedRightTabRef.current = true;
              clearPinnedRightTabHideTimer();
              setPinnedRightTabVisible(true);
              return;
            }
            pointerInRightRef.current = true;
            clearRightHideTimer();
            if (!rightOpen) setRightOpen(true);
          }}
          onMouseLeave={() => {
            if (sidebarsPinnedRef.current) {
              pointerOnPinnedRightTabRef.current = false;
              schedulePinnedRightTabHide(180);
              return;
            }
            pointerInRightRef.current = false;
            if (rightOpen) scheduleRightHide(260);
          }}
          onFocus={() => {
            if (sidebarsPinnedRef.current) {
              clearPinnedRightTabHideTimer();
              setPinnedRightTabVisible(true);
            }
          }}
          onBlur={() => {
            if (sidebarsPinnedRef.current && !pointerOnPinnedRightTabRef.current) {
              schedulePinnedRightTabHide(140);
            }
          }}
          title={
            sidebarsPinned
              ? rightOpen
                ? '클릭하여 오른쪽 메뉴 접기 (고정 모드)'
                : '클릭하여 오른쪽 메뉴 펼치기 (고정 모드)'
              : rightOpen
              ? '오른쪽 메뉴 접기'
              : '오른쪽 메뉴 펼치기'
          }
          aria-label={rightOpen ? '오른쪽 메뉴 접기' : '오른쪽 메뉴 펼치기'}
          className={`no-print absolute z-30 top-[30%] -translate-y-1/2 h-16 w-5 border border-r-0 flex items-center justify-center transition-[right,translate,transform,opacity,background-color,box-shadow] duration-200 ease-out cursor-pointer bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)] border-[var(--ui-border)] shadow-md ${
            sidebarsPinned
              ? rightOpen || pinnedRightTabVisible
                ? 'opacity-100 hover:opacity-90 pointer-events-auto translate-x-0'
                : 'opacity-0 pointer-events-none translate-x-2 focus-visible:opacity-100 focus-visible:pointer-events-auto focus-visible:translate-x-0'
              : 'hover:opacity-90'
          }`}
          style={{
            right: rightOpen ? '292px' : '0px',
            borderTopLeftRadius: '6px',
            borderBottomLeftRadius: '6px',
          }}
        >
          {rightOpen ? (
            <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
          ) : (
            <ChevronLeft className="w-3.5 h-3.5 stroke-[2.5]" />
          )}
        </button>
      </main>

      <ObservingSiteMapModal
        open={siteMapOpen}
        theme={theme}
        observer={observer}
        savedSites={savedSites}
        initialFocusSite={siteMapFocus}
        onClose={() => setSiteMapOpen(false)}
        onApplySite={handleApplySite}
        onSaveSite={handleSaveSite}
        onDeleteSite={handleDeleteSite}
        onImportSites={handleImportSites}
      />

      {/* Dedicated Print-Only Sheet (rendered exclusively by @media print) */}
      {printPreview && (
        <div className="print-only" aria-hidden="true">
          <img src={printPageUrl ?? printPreview.dataUrl} alt={printPreview.title} />
        </div>
      )}

      {/* Printable Star Chart Preview Modal (As-Is & Inverted modes) */}
      {printPreview && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="성도 인쇄 미리보기"
          onClick={() => {
            setPrintNotice(null);
            setPrintBlockedInPreview(false);
            setPrintPreview(null);
          }}
        >
          <div
            className={`w-full max-w-5xl max-h-[92vh] border flex flex-col overflow-hidden shadow-2xl ${ui.panel}`}
            style={{ borderRadius: '8px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${ui.divider}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Printer className={`w-4 h-4 shrink-0 ${ui.accentText}`} />
                <span className={`text-xs sm:text-sm font-semibold truncate ${ui.textPrimary}`}>
                  {printPreview.title}
                </span>
                <span className={`hidden md:inline text-[11px] ${ui.textMuted}`}>
                  · {printPaper} {printLayout === 'landscape' ? '가로' : '세로 + 기록란'} (
                  {printPreview.mode === 'as-is' ? '현재 화면 그대로' : '색상 반전'})
                </span>
              </div>
              {printNotice && (
                <div
                  role="alert"
                  className={`w-full order-last text-[11px] px-2.5 py-1.5 border flex flex-wrap items-center justify-between gap-2 ${
                    theme === 'white'
                      ? 'border-amber-400/70 text-amber-950 bg-amber-50'
                      : theme === 'red'
                        ? 'border-red-500/45 text-red-200 bg-red-950/50'
                        : 'border-amber-400/40 text-amber-200 bg-amber-500/10'
                  }`}
                  style={{ borderRadius: '5px' }}
                >
                  <span>{printNotice}</span>
                  {printBlockedInPreview && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleDownloadPrintablePdf()}
                        disabled={printBusy}
                        className={`h-6 px-2 border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <FileText className="w-3 h-3" />
                        PDF 저장
                      </button>
                      {printPdfUrl && (
                        <a
                          href={printPdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`h-6 px-2 border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${ui.buttonIdle}`}
                          style={{ borderRadius: '4px' }}
                        >
                          <ExternalLink className="w-3 h-3" />
                          새 탭 PDF
                        </a>
                      )}
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`h-6 px-2 border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <ExternalLink className="w-3 h-3" />
                        새 탭에서 앱 열기
                      </a>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-stretch gap-1 shrink-0">
                {(() => {
                  const printAct = getNightActiveClass(theme);
                  return (
                    <>
                      {printPreview.sensorFovAvailable && (
                        <div className="w-[64px] grid">
                          <IconTile
                            ui={ui}
                            act={printAct}
                            active={Boolean(printPreview.sensorFovOnly)}
                            icon={<FrameIcon className="w-4 h-4" />}
                            label="센서 화각"
                            title="활성화된 천체 촬영 영역에 맞춰서 인쇄합니다"
                            onClick={() => handleTogglePrintSensorFov(!printPreview.sensorFovOnly)}
                          />
                        </div>
                      )}
                      <div className="w-[64px] grid" role="radiogroup" aria-label="인쇄 색상 방식">
                        <IconTile
                          ui={ui}
                          act={printAct}
                          active={printPreview.mode === 'as-is'}
                          icon={<MonitorSmartphone className="w-4 h-4" />}
                          label="그대로"
                          title="현재 화면의 테마와 배경(HiPS 포함)을 있는 그대로 인쇄합니다"
                          onClick={() => handleChangePrintMode('as-is')}
                        />
                      </div>
                      <div className="w-[64px] grid">
                        <IconTile
                          ui={ui}
                          act={printAct}
                          active={printPreview.mode === 'inverted'}
                          icon={<ContrastIcon className="w-4 h-4" />}
                          label="색 반전"
                          title="종이 인쇄용으로 흑백 색상을 반전해 선명하게 인쇄합니다"
                          onClick={() => handleChangePrintMode('inverted')}
                        />
                      </div>
                      {printPreview.source !== 'lunar' &&
                        printPreview.mode === 'inverted' &&
                        hips.enabled &&
                        hips.opacity > 0.02 && (
                          <div className="w-[64px] grid">
                            <IconTile
                              ui={ui}
                              act={printAct}
                              active={printNegativeHips}
                              icon={<ImageIcon className="w-4 h-4" />}
                              label="실사 배경"
                              title={
                                printNegativeHips
                                  ? '흰 바탕 인쇄에 실사 배경(네거티브)을 넣는 중 — 누르면 빼기'
                                  : '흰 바탕 인쇄에 실사 배경을 네거티브(밝은 천체는 어둡게)로 넣기'
                              }
                              onClick={handleTogglePrintNegativeHips}
                            />
                          </div>
                        )}
                      <span className={`w-px mx-0.5 self-stretch ${ui.divider} border-l`} aria-hidden="true" />
                      <div className="w-[64px] grid">
                        <IconTile
                          ui={ui}
                          act={printAct}
                          icon={<Download className="w-4 h-4" />}
                          label="PNG 저장"
                          title="인쇄용 성도를 PNG 이미지로 저장"
                          onClick={handleDownloadPrintablePng}
                        />
                      </div>
                      <div className="w-[64px] grid">
                        <IconTile
                          ui={ui}
                          act={printAct}
                          disabled={printBusy}
                          icon={<FileText className="w-4 h-4" />}
                          label="PDF 저장"
                          title={`선택한 용지(${printPaper}) 규격의 인쇄용 PDF로 저장`}
                          onClick={() => void handleDownloadPrintablePdf()}
                        />
                      </div>
                      <div className="w-[64px] grid">
                        <IconTile
                          ui={ui}
                          act={printAct}
                          active
                          disabled={printBusy}
                          icon={
                            printBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Printer className="w-4 h-4" />
                            )
                          }
                          label={printBusy ? '준비 중' : '인쇄'}
                          title="프린터 선택 창을 열어 인쇄하기 (프리뷰 창에서는 인쇄용 PDF 열기)"
                          onClick={() => void handlePrintPreviewNow()}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPrintNotice(null);
                          setPrintBlockedInPreview(false);
                          setPrintPreview(null);
                        }}
                        aria-label="인쇄 미리보기 닫기"
                        title="닫기"
                        className={`w-8 border flex items-center justify-center transition-colors ${ui.buttonIdle}`}
                        style={{ borderRadius: '7px' }}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Paper size · layout */}
            <div className={`px-3.5 py-2 border-b flex flex-wrap items-center gap-2 shrink-0 ${ui.divider}`}>
              <div className="flex items-center gap-1" role="radiogroup" aria-label="용지 크기">
                <span className={`text-[10.5px] mr-0.5 ${ui.textMuted}`}>용지</span>
                {(['A4', 'B4', 'A3'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={printPaper === p}
                    onClick={() => setPrintPaper(p)}
                    title={`${p} (${PRINT_PAPER_MM[p].w}×${PRINT_PAPER_MM[p].h}mm)`}
                    className={`h-7 px-2.5 border text-[11px] font-semibold ${
                      printPaper === p ? getNightActiveClass(theme) : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '5px' }}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1" role="radiogroup" aria-label="배치">
                <span className={`text-[10.5px] mr-0.5 ${ui.textMuted}`}>배치</span>
                {(
                  [
                    ['landscape', '가로 꽉 채움', <RectangleHorizontal key="l" className="w-3.5 h-3.5" />],
                    ['portrait-notes', '세로 + 기록란', <NotebookPen key="p" className="w-3.5 h-3.5" />],
                  ] as const
                ).map(([id, label, icon]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={printLayout === id}
                    onClick={() => setPrintLayout(id)}
                    title={
                      id === 'landscape'
                        ? '용지를 가로로 놓고 성도를 가득 채워 인쇄'
                        : '용지를 세로로 놓고 위쪽 절반에 성도, 아래쪽에 관측 기록·설명 상자를 인쇄'
                    }
                    className={`h-7 px-2 border text-[11px] font-medium inline-flex items-center gap-1 ${
                      printLayout === id ? getNightActiveClass(theme) : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '5px' }}
                  >
                    {icon}
                    {label}
                  </button>
                ))}
              </div>
              {printLayout === 'portrait-notes' && (
                <textarea
                  value={printNotes}
                  onChange={(e) => setPrintNotes(e.target.value)}
                  rows={2}
                  placeholder="설명 (선택) — 적으면 기록란 줄 위에 인쇄되고, 비우면 손으로 쓸 빈 줄로 인쇄됩니다"
                  aria-label="기록란에 인쇄할 설명"
                  className={`w-full basis-full px-2 py-1 border text-[11.5px] resize-y ${ui.input}`}
                  style={{ borderRadius: '5px' }}
                />
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-4 bg-slate-900/60 flex items-center justify-center">
              <img
                src={printPageUrl ?? printPreview.dataUrl}
                alt={printPreview.title}
                className={`max-w-full max-h-[70vh] w-auto h-auto object-contain shadow-xl border ${
                  printPreview.mode === 'as-is' && theme !== 'white'
                    ? 'bg-slate-950 border-slate-700'
                    : 'bg-white border-slate-300'
                }`}
              />
            </div>
          </div>
        </div>
      )}
      <NewAsterismModal
        open={newAsterismModalLayerId !== null}
        theme={theme}
        layers={asterismStore.layers}
        defaultName={getNextAsterismGroupName(asterismStore.asterisms)}
        defaultLayerId={newAsterismModalLayerId ?? asterismStore.activeLayerId}
        onCancel={() => setNewAsterismModalLayerId(null)}
        onConfirm={handleConfirmNewAsterismModal}
      />
      <ConfirmDialogModal
        request={confirmRequest}
        theme={theme}
        onResolve={handleResolveConfirm}
      />
    </div>
      {/* Hidden SVG filter mapping full-color photos/iframes (Moon map, SDO Sun, Aurora, Avatars) into pure scotopic red channel */}
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        className="no-print pointer-events-none fixed opacity-0"
        style={{ position: 'absolute', width: 0, height: 0 }}
      >
        <defs>
          <filter id="nox-scotopic-red-media" colorInterpolationFilters="sRGB">
            <feColorMatrix
              type="matrix"
              values="0.38 0.54 0.14 0 0  0.04 0.06 0.02 0 0  0.01 0.02 0.01 0 0  0 0 0 1 0"
            />
          </filter>
        </defs>
      </svg>
      {theme === 'red' && redOverlayAlpha > 0 && (
        <div
          aria-hidden="true"
          className="no-print pointer-events-none fixed inset-0 z-[9999]"
          style={{
            backgroundColor: `rgba(150, 0, 0, ${redOverlayAlpha})`,
            mixBlendMode: 'multiply',
          }}
        />
      )}
    </ConfirmDialogContext.Provider>
  );
}
