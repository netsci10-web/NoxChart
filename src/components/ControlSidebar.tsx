import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  BookmarkPlus,
  Check,
  ChevronDown,
  Cloud,
  CloudAlert,
  CloudCheck,
  CloudFog,
  Compass,
  Crosshair,
  Download,
  Eye,
  FileCode2,
  FileText,
  FlipHorizontal2,
  FlipVertical2,
  Focus,
  FolderOpen,
  Globe2,
  GripVertical,
  HardDrive,
  Image,
  Languages,
  Layers,
  LayoutGrid,
  Link2,
  Loader2,
  LogOut,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minus,
  PanelLeft,
  Pin,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  Target,
  Telescope,
  Trash2,
  Type,
  Upload,
  Wifi,
  WifiOff,
  X,
  Orbit,
  Star as StarIcon,
  Zap,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import {
  CatalogSnapshot,
  GAIA_LIVE_MAX_FSZ,
  retryGaiaLiveFetch,
} from '../data/catalogLoader';
import {
  getSmartTelescopeMosaicMaxScale,
  isSmartTelescopeMosaicSupported,
  isSmartTelescopeRotatable,
  normalizeTelescopeOpticalType,
  SMART_TELESCOPE_PRESETS,
} from '../data/equipmentCatalog';
import {
  ChartViewState,
  ConstellationNameStyle,
  ConstellationProjectionMode,
  DEFAULT_SENSOR_EXPORT_CAPTION,
  DsoNameStyle,
  DsoType,
  EquipmentCategory,
  EquipmentItem,
  EquipmentLockerState,
  HipsSettings,
  HipsSurveyId,
  LayerSettings,
  ObserverConfig,
  OpticsSettings,
  SavedObservingSite,
  SelectedItem,
  SensorExportCaptionConfig,
  StarNameStyle,
  ThemeMode,
  UiThemePresetId,
} from '../types/astronomy';
import {
  computeAtmosphericExtinctionMag,
  equatorialToHorizontal,
  evaluateMagLinkedHips,
  formatCardinalLabel,
  getDsoLimitingMagnitude,
  getLimitingMagnitude,
  getLSTDeg,
  getProjectionModeInfo,
  PROJECTION_MODES,
  RAD2DEG,
} from '../utils/astronomy';
import {
  BORTLE_SCALE,
  clampBortleClass,
  estimateSiteBortleClass,
  getBortleInfo,
} from '../utils/bortle';
import {
  clampUiFontSizeStep,
  getUiFontSizeMetrics,
  UI_FONT_OPTIONS,
  UI_FONT_SIZE_MAX_STEP,
  UI_FONT_SIZE_MIN_STEP,
  UiFontFamily,
} from '../utils/uiTypography';
import {
  clearTranslationCache,
  getLiveTranslationState,
  LiveTranslationState,
  setUiLanguage,
  subscribeLiveTranslation,
  UI_LANGUAGE_OPTIONS,
  UiLanguageCode,
} from '../utils/liveTranslator';
import {
  DEFAULT_HEADER_TOOLBAR_ORDER,
  DEFAULT_HEADER_TOOLBAR_VISIBILITY,
  HEADER_TOOLBAR_ITEM_MAP,
  HEADER_TOOLBAR_ITEMS,
  HeaderToolbarItemId,
  HeaderToolbarVisibility,
  reorderHeaderToolbar,
} from '../utils/headerToolbarConfig';
import {
  cancelStarPackDownload,
  connectNoxchartFolder,
  disconnectNoxchartFolder,
  downloadAllRemainingStarTiersFromGitHub,
  downloadStarCatalogTier,
  exportAllInstalledStarPacksForGitHub,
  exportStarPackToFile,
  formatByteSize,
  getLocalStarCatalogState,
  getNextAvailableTier,
  importStarPackFiles,
  LocalStarCatalogState,
  pickAndImportStarPackFiles,
  removeStarCatalogTier,
  setStarPackGitHubMirrorUrl,
  setStarPackMirrorMode,
  STAR_CATALOG_TIERS,
  STAR_PACK_MIRROR_OPTIONS,
  StarPackMirrorMode,
  subscribeLocalStarCatalogs,
} from '../utils/localStarCatalogs';
import {
  formatConstellationDisplayName,
  formatDsoChartLabel,
  formatStarLabelByStyle,
} from '../utils/catalogNames';
import {
  downloadLayerSettingsFile,
  LayerSettingsBundle,
  parseLayerSettingsFromJson,
} from '../utils/layerStorage';
import {
  clampLat,
  clampLon,
  downloadObservingSitesFile,
  formatCoordsShort,
  parseObservingSitesFromJson,
} from '../utils/observingSites';
import { CloudSyncStatus } from '../utils/cloudSync';
import {
  clearMpcBrightAsteroids,
  clearMpcComets,
  getBuiltinCometCount,
  getMpcAsteroidSyncMeta,
  getMpcAutoRefreshConfig,
  getMpcCometSyncMeta,
  getSolarSystemBodies,
  importMpcCometFile,
  isAsteroidVisibleByFilter,
  isCometVisibleByFilter,
  isMpcAutoRefreshDue,
  MPC_AUTO_REFRESH_OPTIONS,
  MpcAsteroidSyncMeta,
  MpcAutoRefreshConfig,
  MpcAutoRefreshInterval,
  MpcCometSyncMeta,
  resolveSelectedCenterCoords,
  setMpcAutoRefreshSetting,
  subscribeMpcAsteroids,
  subscribeMpcComets,
  syncMpcBrightAsteroids,
  syncMpcComets,
} from '../utils/solarSystem';
import {
  clearStoredSupernovae,
  getSupernovaAutoRefresh,
  getSupernovaSyncMeta,
  isSupernovaAutoRefreshDue,
  setSupernovaAutoRefresh,
  subscribeSupernovae,
  SUPERNOVA_AUTO_REFRESH_OPTIONS,
  SupernovaAutoRefreshConfig,
  SupernovaAutoRefreshInterval,
  SupernovaSyncMeta,
  syncSupernovae,
} from '../utils/supernovae';
import type { DwarfControllerHandle, DwarfModelKey } from '../hooks/useDwarfController';
import {
  getNightActiveClass,
  getUiTheme,
  getUiThemePreset,
  UI_THEME_PRESETS,
} from '../utils/themeClasses';
import { getThemePalette } from '../utils/chartRenderer';
import {
  getUserCustomThemeAccentPreview,
  UserCustomThemeSnapshot,
} from '../utils/userCustomTheme';
import { DATA_SOURCE_GROUP_LABELS, DataSourceGroup, getDataSources } from '../data/dataSources';
import { ColorCirclePopover } from './ColorCirclePopover';
import { ActiveEquipmentRigSummary, EquipmentLockerPanel } from './EquipmentLockerPanel';
import { ExplorePanel } from './ExplorePanel';
import { SolarExploreToolId } from './SolarExplorerModal';
import {
  activityLog,
  buildLogExportBundle,
  downloadTextFile,
  formatEntriesAsPlainLog,
  makeLogFileStamp,
} from '../utils/activityLogger';

type SidebarTab = 'explore' | 'layers' | 'optics' | 'observer' | 'settings';

interface ControlSidebarProps {
  view: ChartViewState;
  theme: ThemeMode;
  layers: LayerSettings;
  optics: OpticsSettings;
  observer: ObserverConfig;
  hips: HipsSettings;
  catalogs: CatalogSnapshot;
  selected: SelectedItem | null;
  equipmentLocker: EquipmentLockerState;
  savedSites: SavedObservingSite[];
  sessionPlanCount: number;
  onChangeView: (updater: (prev: ChartViewState) => ChartViewState) => void;
  onChangeLayers: (updater: (prev: LayerSettings) => LayerSettings) => void;
  onChangeOptics: (updater: (prev: OpticsSettings) => OpticsSettings) => void;
  onChangeObserver: (updater: (prev: ObserverConfig) => ObserverConfig) => void;
  onChangeHips: (updater: (prev: HipsSettings) => HipsSettings) => void;
  onSelect: (item: SelectedItem) => void;
  onSearchActiveChange: (active: boolean) => void;
  onAddOrUpdateEquipment: (item: EquipmentItem) => void;
  onDeleteEquipment: (id: string) => void | Promise<boolean>;
  onToggleActiveEquipment: (category: EquipmentCategory, id: string) => void;
  onSelectActiveEquipment: (
    category: EquipmentCategory,
    id: string | null,
    scopeTarget?: 'eyepiece' | 'sensor'
  ) => void;
  onImportEquipmentLocker: (imported: EquipmentLockerState) => void;
  onOpenSiteMap: (focus?: SavedObservingSite | null) => void;
  onSaveSite: (site: SavedObservingSite) => void;
  onDeleteSite: (id: string) => void | Promise<boolean>;
  onImportSites: (
    sites: SavedObservingSite[]
  ) => { addedCount: number; updatedCount: number };
  onImportLayerSettings: (bundle: LayerSettingsBundle) => void;
  onResetLayerSettings: () => void;
  onChangeTheme: (theme: ThemeMode) => void;
  uiThemePreset: UiThemePresetId;
  onChangeUiThemePreset: (preset: UiThemePresetId) => void;
  activeThemeIsCustom: boolean;
  userCustomTheme: UserCustomThemeSnapshot | null;
  onSelectUserCustomTheme: () => void;
  redIntensity: number;
  onChangeRedIntensity: (val: number) => void;
  uiFontFamily: UiFontFamily;
  onChangeUiFontFamily: (family: UiFontFamily) => void;
  uiFontSizeStep: number;
  onChangeUiFontSizeStep: (step: number) => void;
  sidebarsPinned: boolean;
  onChangeSidebarsPinned: (pinned: boolean) => void;
  sidebarsPushChart: boolean;
  onChangeSidebarsPushChart: (push: boolean) => void;
  headerToolbarVisibility: HeaderToolbarVisibility;
  onChangeHeaderToolbarVisibility: (
    updater: (prev: HeaderToolbarVisibility) => HeaderToolbarVisibility
  ) => void;
  headerToolbarOrder: HeaderToolbarItemId[];
  onChangeHeaderToolbarOrder: (
    updater: (prev: HeaderToolbarItemId[]) => HeaderToolbarItemId[]
  ) => void;
  headerEditMode: boolean;
  onChangeHeaderEditMode: (editing: boolean) => void;
  authUser: User | null;
  authReady: boolean;
  authBusy: boolean;
  syncStatus: CloudSyncStatus;
  lastSyncedAt: number | null;
  syncError: string | null;
  authError: string | null;
  onLogin: () => void;
  onLogout: () => void;
  onManualSync: () => void;
  onDismissAuthError: () => void;
  onOpenSolarExploreTool?: (tool: SolarExploreToolId) => void;
  requestedTab?: { tab: SidebarTab; seq: number } | null;
  dwarf?: DwarfControllerHandle;
  dwarfHudOpen?: boolean;
  onToggleDwarfHud?: () => void;
  onOpenDwarfModal?: () => void;
  onOpenLogModal?: () => void;
}

const SITE_PRESETS = [
  { name: '서울 (Seoul)', lat: 37.5665, lon: 126.978 },
  { name: '한우산 (팔각정)', lat: 35.3947, lon: 128.1928 },
  { name: '황매산 (미리내 공원)', lat: 35.4835, lon: 127.9718 },
  { name: '보현산 천문대', lat: 36.1647, lon: 128.9767 },
  { name: '소백산 천문대', lat: 36.9342, lon: 128.4575 },
  { name: '화천 조경철천문대', lat: 38.1211, lon: 127.4342 },
  { name: '제주 별빛누리공원', lat: 33.4439, lon: 126.5486 },
  { name: '하와이 마우나케아', lat: 19.8207, lon: -155.4681 },
  { name: '칠레 아타카마', lat: -24.6272, lon: -70.4042 },
];

const EXTINCTION_PRESETS = [
  { label: '고산', k: 0.15, desc: '고산·건조 맑은 하늘 (k=0.15)' },
  { label: '표준', k: 0.25, desc: '표준 맑은 밤하늘 (k=0.25)' },
  { label: '습윤', k: 0.4, desc: '평지·습도 높음 (k=0.40)' },
  { label: '연무', k: 0.6, desc: '연무·박무·도심 (k=0.60)' },
];

const AFOV_PRESETS = [50, 68, 82, 100];

const HIPS_SURVEY_OPTIONS: { id: HipsSurveyId; label: string }[] = [
  { id: 'dss2', label: 'DSS2 광학' },
  { id: '2mass', label: '2MASS 적외선' },
  { id: 'allwise', label: 'AllWISE' },
];

const SIDEBAR_OPEN_SECTIONS_STORAGE_KEY = 'noxchart_sidebar_open_sections_v1';

function loadSavedOpenSections(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SIDEBAR_OPEN_SECTIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const res: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof v === 'boolean') res[k] = v;
        }
        return res;
      }
    }
  } catch {
    // Ignore storage parse failure
  }
  return {};
}

export function ControlSidebar({
  view,
  theme,
  layers,
  optics,
  observer,
  hips,
  catalogs,
  selected,
  equipmentLocker,
  savedSites,
  sessionPlanCount: _sessionPlanCount,
  onChangeView,
  onChangeLayers,
  onChangeOptics,
  onChangeObserver,
  onChangeHips,
  onSelect,
  onSearchActiveChange,
  onAddOrUpdateEquipment,
  onDeleteEquipment,
  onToggleActiveEquipment,
  onSelectActiveEquipment,
  onImportEquipmentLocker,
  onOpenSiteMap,
  onSaveSite,
  onDeleteSite,
  onImportSites,
  onImportLayerSettings,
  onResetLayerSettings,
  uiThemePreset,
  onChangeUiThemePreset,
  activeThemeIsCustom,
  userCustomTheme,
  onSelectUserCustomTheme,
  redIntensity,
  onChangeRedIntensity,
  uiFontFamily,
  onChangeUiFontFamily,
  uiFontSizeStep,
  onChangeUiFontSizeStep,
  sidebarsPinned,
  onChangeSidebarsPinned,
  sidebarsPushChart,
  onChangeSidebarsPushChart,
  headerToolbarVisibility,
  onChangeHeaderToolbarVisibility,
  headerToolbarOrder,
  onChangeHeaderToolbarOrder,
  headerEditMode,
  onChangeHeaderEditMode,
  authUser,
  authReady,
  authBusy,
  syncStatus,
  lastSyncedAt,
  syncError,
  authError,
  onLogin,
  onLogout,
  onManualSync,
  onDismissAuthError,
  onOpenSolarExploreTool,
  requestedTab,
  dwarf,
  dwarfHudOpen = false,
  onToggleDwarfHud,
  onOpenDwarfModal,
  onOpenLogModal,
}: ControlSidebarProps) {
  const chartPalette = getThemePalette(theme, uiThemePreset);
  const [tab, setTab] = useState<SidebarTab>('explore');
  const [logSummary, setLogSummary] = useState(() => activityLog.getCounts());
  const [logQuickNotice, setLogQuickNotice] = useState<string | null>(null);
  useEffect(() => {
    if (tab !== 'settings') return;
    setLogSummary(activityLog.getCounts());
    void activityLog.syncServerLogs(false);
    return activityLog.subscribe(() => setLogSummary(activityLog.getCounts()));
  }, [tab]);
  useEffect(() => {
    if (requestedTab) {
      setTab(requestedTab.tab);
    }
  }, [requestedTab]);
  const [themePresetDropdownOpen, setThemePresetDropdownOpen] = useState(false);
  const [draggingToolbarListId, setDraggingToolbarListId] = useState<HeaderToolbarItemId | null>(null);
  const [dragOverToolbarList, setDragOverToolbarList] = useState<{
    id: HeaderToolbarItemId;
    side: 'before' | 'after';
  } | null>(null);
  const [sensorFrameMode, setSensorFrameMode] = useState<'combo' | 'smart'>(() => {
    const activeCamId = equipmentLocker.activeIds.camera;
    const activeCam = activeCamId
      ? equipmentLocker.items.find((i) => i.id === activeCamId && i.category === 'camera')
      : null;
    return activeCam?.isSmartTelescope ? 'smart' : 'combo';
  });
  const [presetMosaicOverrides, setPresetMosaicOverrides] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('noxchart_smart_mosaic_presets_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed as Record<string, boolean>;
        }
      }
    } catch {
      // Ignore storage read failure
    }
    return {};
  });
  const [mosaicScaleLinked, setMosaicScaleLinked] = useState(true);
  const [quickSaveOpen, setQuickSaveOpen] = useState(false);
  const [quickSiteName, setQuickSiteName] = useState('');
  const [quickSiteNote, setQuickSiteNote] = useState('');
  const [siteStatusMsg, setSiteStatusMsg] = useState<string | null>(null);
  const [layerStatusMsg, setLayerStatusMsg] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(loadSavedOpenSections);
  const siteFileInputRef = useRef<HTMLInputElement>(null);
  const layerFileInputRef = useRef<HTMLInputElement>(null);
  const ui = getUiTheme(theme);
  const act = getNightActiveClass(theme);
  const [dataSourcesOpen, setDataSourcesOpen] = useState<DataSourceGroup | null>(null);
  const nameLang = layers.starLabelLanguage ?? 'ko';

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_OPEN_SECTIONS_STORAGE_KEY, JSON.stringify(openSections));
    } catch {
      // Ignore storage write failure
    }
  }, [openSections]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'noxchart_smart_mosaic_presets_v1',
        JSON.stringify(presetMosaicOverrides)
      );
    } catch {
      // Ignore storage write failure
    }
  }, [presetMosaicOverrides]);

  const [liveTranslation, setLiveTranslation] = useState<LiveTranslationState>(() =>
    getLiveTranslationState()
  );

  useEffect(() => {
    return subscribeLiveTranslation((st) => setLiveTranslation(st));
  }, []);

  const handleSelectUiLanguage = (code: UiLanguageCode) => {
    setUiLanguage(code);
    onChangeLayers((prev) => {
      const targetStarLang = code === 'ko' ? 'ko' : 'en';
      if (prev.starLabelLanguage === targetStarLang) return prev;
      return { ...prev, starLabelLanguage: targetStarLang };
    });
  };

  const isSectionOpen = (id: string) => Boolean(openSections[id]);
  const toggleSection = (id: string) =>
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  const openSection = (id: string) =>
    setOpenSections((prev) => (prev[id] ? prev : { ...prev, [id]: true }));

  const showSiteNotice = (msg: string) => {
    setSiteStatusMsg(msg);
    window.setTimeout(() => {
      setSiteStatusMsg((cur) => (cur === msg ? null : cur));
    }, 3600);
  };

  const showLayerNotice = (msg: string) => {
    setLayerStatusMsg(msg);
    window.setTimeout(() => {
      setLayerStatusMsg((cur) => (cur === msg ? null : cur));
    }, 3600);
  };

  const obsTimeMs = observer.timestampMs;
  const lstDeg = getLSTDeg(obsTimeMs, observer.lon);

  const [mpcRev, setMpcRev] = useState(0);
  const [mpcMeta, setMpcMeta] = useState<MpcAsteroidSyncMeta | null>(() => getMpcAsteroidSyncMeta());
  const [mpcSyncing, setMpcSyncing] = useState(false);
  const [mpcStatusMsg, setMpcStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const [cometMeta, setCometMeta] = useState<MpcCometSyncMeta | null>(() => getMpcCometSyncMeta());
  const [cometSyncing, setCometSyncing] = useState(false);
  const [cometStatusMsg, setCometStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const cometFileInputRef = useRef<HTMLInputElement>(null);

  const [mpcAutoRefresh, setMpcAutoRefresh] = useState<MpcAutoRefreshConfig>(() =>
    getMpcAutoRefreshConfig()
  );

  const [snMeta, setSnMeta] = useState<SupernovaSyncMeta | null>(() => getSupernovaSyncMeta());
  const [snSyncing, setSnSyncing] = useState(false);
  const [snStatusMsg, setSnStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [snAutoRefresh, setSnAutoRefresh] = useState<SupernovaAutoRefreshConfig>(() =>
    getSupernovaAutoRefresh()
  );
  const [serverDownloadInfo, setServerDownloadInfo] = useState<{
    rootDir: string;
    starsCount: number;
    asteroidsCount: number;
    cometsCount: number;
  } | null>(null);

  const refreshServerDownloadInfo = async () => {
    try {
      const res = await fetch('/api/local-data/status', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        rootDir?: string;
        stars?: { files?: unknown[] };
        asteroids?: { files?: unknown[] };
        comets?: { files?: unknown[] };
      };
      setServerDownloadInfo({
        rootDir: data.rootDir || 'downloads',
        starsCount: Array.isArray(data.stars?.files) ? data.stars!.files!.length : 0,
        asteroidsCount: Array.isArray(data.asteroids?.files) ? data.asteroids!.files!.length : 0,
        cometsCount: Array.isArray(data.comets?.files) ? data.comets!.files!.length : 0,
      });
    } catch {
      // Offline / static host without backend
    }
  };

  useEffect(() => {
    void refreshServerDownloadInfo();
  }, []);

  useEffect(() => {
    const unsubAst = subscribeMpcAsteroids(() => {
      setMpcMeta(getMpcAsteroidSyncMeta());
      setMpcRev((r) => r + 1);
      void refreshServerDownloadInfo();
    });
    const unsubCom = subscribeMpcComets(() => {
      setCometMeta(getMpcCometSyncMeta());
      setMpcRev((r) => r + 1);
      void refreshServerDownloadInfo();
    });
    const unsubSn = subscribeSupernovae(() => {
      setSnMeta(getSupernovaSyncMeta());
    });
    return () => {
      unsubAst();
      unsubCom();
      unsubSn();
    };
  }, []);

  // Periodic automatic MPC orbital elements refresh when enabled & interval elapsed
  useEffect(() => {
    let cancelled = false;
    const runCheck = async () => {
      if (cancelled) return;
      if (isMpcAutoRefreshDue('asteroids')) {
        try {
          const meta = await syncMpcBrightAsteroids(false);
          if (!cancelled) {
            setMpcMeta(meta);
            setMpcStatusMsg({
              text: `자동 갱신 완료: 기존 ${meta.updatedExistingCount}개 · 신규 ${meta.addedCount}개`,
            });
          }
        } catch {
          // Retry on next cycle
        }
      }
      if (cancelled) return;
      if (isMpcAutoRefreshDue('comets')) {
        try {
          const meta = await syncMpcComets(false);
          if (!cancelled) {
            setCometMeta(meta);
            setCometStatusMsg({
              text: `자동 갱신 완료: 혜성 ${meta.totalCount}개`,
            });
          }
        } catch {
          // Retry on next cycle
        }
      }
      if (cancelled) return;
      if (isSupernovaAutoRefreshDue()) {
        try {
          const meta = await syncSupernovae(false);
          if (!cancelled) {
            setSnMeta(meta);
            setSnStatusMsg({
              text: `자동 갱신 완료: 최신 초신성 ${meta.totalCount}개`,
            });
          }
        } catch {
          // Retry on next cycle
        }
      }
    };
    const initTimer = window.setTimeout(() => {
      void runCheck();
    }, 3500);
    const intervalId = window.setInterval(() => {
      void runCheck();
    }, 30 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
    };
  }, [
    mpcAutoRefresh.asteroids.enabled,
    mpcAutoRefresh.asteroids.interval,
    mpcAutoRefresh.comets.enabled,
    mpcAutoRefresh.comets.interval,
    snAutoRefresh.enabled,
    snAutoRefresh.interval,
  ]);

  const handleToggleMpcAutoRefresh = (target: 'asteroids' | 'comets', enabled: boolean) => {
    const next = setMpcAutoRefreshSetting(target, { enabled });
    setMpcAutoRefresh(next);
  };

  const handleChangeMpcAutoRefreshInterval = (
    target: 'asteroids' | 'comets',
    interval: MpcAutoRefreshInterval
  ) => {
    const next = setMpcAutoRefreshSetting(target, { interval });
    setMpcAutoRefresh(next);
  };

  const handleSyncMpcAsteroids = async () => {
    if (mpcSyncing) return;
    setMpcSyncing(true);
    setMpcStatusMsg(null);
    try {
      const meta = await syncMpcBrightAsteroids(true);
      setMpcMeta(meta);
      setMpcStatusMsg({
        text: `갱신 완료: 기존 ${meta.updatedExistingCount}개 갱신 · 신규 ${meta.addedCount}개 추가`,
      });
    } catch (err) {
      setMpcStatusMsg({
        text: err instanceof Error ? err.message : 'MPC 소행성 목록 갱신에 실패했습니다.',
        isError: true,
      });
    } finally {
      setMpcSyncing(false);
    }
  };

  const handleResetMpcAsteroids = () => {
    clearMpcBrightAsteroids();
    setMpcMeta(null);
    setMpcStatusMsg({ text: '기본 내장 소행성 목록으로 복원했습니다.' });
  };

  const handleSyncMpcComets = async () => {
    if (cometSyncing) return;
    setCometSyncing(true);
    setCometStatusMsg(null);
    try {
      const meta = await syncMpcComets(true);
      setCometMeta(meta);
      setCometStatusMsg({
        text: `최신 혜성 ${meta.totalCount}개의 궤도 요소를 불러왔습니다.`,
      });
    } catch (err) {
      setCometStatusMsg({
        text: err instanceof Error ? err.message : 'MPC 혜성 목록 갱신에 실패했습니다.',
        isError: true,
      });
    } finally {
      setCometSyncing(false);
    }
  };

  const handleImportCometFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setCometStatusMsg({
        text: '파일 크기가 12MB를 초과합니다. Soft00Cmt.txt 또는 CometEls.txt 파일을 사용해 주세요.',
        isError: true,
      });
      return;
    }
    setCometStatusMsg(null);
    try {
      const meta = await importMpcCometFile(file);
      setCometMeta(meta);
      setCometStatusMsg({
        text: `${file.name}에서 혜성 ${meta.totalCount}개를 불러왔습니다.`,
      });
    } catch (err) {
      setCometStatusMsg({
        text: err instanceof Error ? err.message : '혜성 궤도 파일을 불러오지 못했습니다.',
        isError: true,
      });
    }
  };

  const handleResetMpcComets = () => {
    clearMpcComets();
    setCometMeta(null);
    setCometStatusMsg({ text: `기본 내장 주요 혜성(${getBuiltinCometCount()}개)으로 복원했습니다.` });
  };

  const handleToggleSnAutoRefresh = (enabled: boolean) => {
    setSnAutoRefresh(setSupernovaAutoRefresh({ enabled }));
  };

  const handleChangeSnAutoRefreshInterval = (interval: SupernovaAutoRefreshInterval) => {
    setSnAutoRefresh(setSupernovaAutoRefresh({ interval }));
  };

  const handleSyncSupernovae = async () => {
    if (snSyncing) return;
    setSnSyncing(true);
    setSnStatusMsg(null);
    try {
      const meta = await syncSupernovae(true);
      setSnMeta(meta);
      setSnStatusMsg({
        text: `최신 초신성 ${meta.totalCount}개 (17등급 이내 주요 ${meta.activeBrightCount}개)를 불러왔습니다.`,
      });
    } catch (err) {
      setSnStatusMsg({
        text: err instanceof Error ? err.message : 'Rochester 초신성 목록 갱신에 실패했습니다.',
        isError: true,
      });
    } finally {
      setSnSyncing(false);
    }
  };

  const handleResetSupernovae = () => {
    clearStoredSupernovae();
    setSnMeta(null);
    setSnStatusMsg({ text: '저장된 초신성 목록을 초기화했습니다.' });
  };

  // Stellarium-style tiered local star catalog manager (문서/noxchart + IndexedDB)
  const [localStarState, setLocalStarState] = useState<LocalStarCatalogState>(() =>
    getLocalStarCatalogState()
  );
  const [starPackNotice, setStarPackNotice] = useState<{ text: string; isError?: boolean } | null>(
    null
  );
  const starPackFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return subscribeLocalStarCatalogs(() => {
      setLocalStarState(getLocalStarCatalogState());
    });
  }, []);

  const nextStarTier = useMemo(() => {
    void localStarState.revision;
    return getNextAvailableTier();
  }, [localStarState.revision]);

  const handleConnectNoxchartFolder = async () => {
    setStarPackNotice(null);
    const res = await connectNoxchartFolder();
    setStarPackNotice({ text: res.message, isError: !res.ok });
  };

  const handleDisconnectNoxchartFolder = async () => {
    await disconnectNoxchartFolder();
    setStarPackNotice({
      text: '로컬 폴더 연결을 해제했습니다. 내려받은 목록은 브라우저 영구 저장소에 유지됩니다.',
    });
  };

  const handleDownloadStarTier = async (tierNum: number) => {
    setStarPackNotice(null);
    const res = await downloadStarCatalogTier(tierNum);
    setStarPackNotice({
      text: res.message,
      isError: !res.ok && !res.cancelled,
    });
  };

  const applyImportedStarPackNotice = (res: {
    importedTiers: number[];
    totalStars: number;
    failedCount: number;
  }) => {
    if (res.importedTiers.length > 0) {
      setStarPackNotice({
        text: `별 목록 ${res.importedTiers.length}개 (${res.totalStars.toLocaleString()}개 항성) 불러오기 완료`,
      });
    } else {
      setStarPackNotice({
        text: '올바른 NoxChart 별 목록(.noxstars) 파일이 아닙니다.',
        isError: true,
      });
    }
  };

  const handleOpenStarPackPicker = async () => {
    setStarPackNotice(null);
    const picked = await pickAndImportStarPackFiles();
    if (picked.status === 'imported') {
      applyImportedStarPackNotice(picked);
      return;
    }
    if (picked.status === 'fallback') {
      starPackFileInputRef.current?.click();
    }
  };

  const handleImportStarPackFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setStarPackNotice(null);
    const res = await importStarPackFiles(files);
    e.target.value = '';
    applyImportedStarPackNotice(res);
  };

  const handleExportStarPack = async (tierNum: number) => {
    const ok = await exportStarPackToFile(tierNum);
    if (ok) {
      setStarPackNotice({
        text: `${tierNum}단계 별 목록(.noxstars) 파일을 내려받았습니다. 문서/noxchart 폴더에 보관해 두세요.`,
      });
    }
  };

  const [githubMirrorDraft, setGithubMirrorDraft] = useState<string>(
    () => getLocalStarCatalogState().githubMirrorUrl
  );

  const handleSaveGitHubMirrorUrl = () => {
    const trimmed = githubMirrorDraft.trim();
    setStarPackGitHubMirrorUrl(trimmed);
    if (trimmed) {
      setStarPackMirrorMode('github');
      setStarPackNotice({
        text: 'GitHub 별 목록 미러 주소를 저장했습니다. 이제 단일 파일 고속 다운로드를 사용할 수 있습니다.',
      });
    } else {
      setStarPackNotice({ text: 'GitHub 미러 주소를 비웠습니다.' });
    }
  };

  const handleDownloadAllFromGitHub = async () => {
    setStarPackNotice(null);
    const trimmed = githubMirrorDraft.trim();
    if (trimmed && trimmed !== localStarState.githubMirrorUrl) {
      setStarPackGitHubMirrorUrl(trimmed);
    }
    const res = await downloadAllRemainingStarTiersFromGitHub();
    setStarPackNotice({ text: res.message, isError: !res.ok });
  };

  const handleExportAllForGitHub = async () => {
    setStarPackNotice(null);
    const res = await exportAllInstalledStarPacksForGitHub();
    setStarPackNotice({ text: res.message, isError: !res.ok });
  };

  const handleRemoveStarPack = async (tierNum: number) => {
    await removeStarCatalogTier(tierNum);
    setStarPackNotice({ text: `${tierNum}단계 별 목록을 삭제했습니다.` });
  };

  const solarBodies = useMemo(() => {
    void mpcRev;
    return getSolarSystemBodies(obsTimeMs);
  }, [obsTimeMs, mpcRev]);

  const solarSkyPhase = useMemo(() => {
    const sun = solarBodies.find((b) => b.id === 'Sun');
    if (!sun) return { altDeg: -90, label: '천문 밤' };
    const { altDeg } = equatorialToHorizontal(sun.ra, sun.dec, lstDeg, observer.lat);
    const label =
      altDeg >= 0
        ? '낮'
        : altDeg >= -6
        ? '시민 박명'
        : altDeg >= -12
        ? '항해 박명'
        : altDeg >= -18
        ? '천문 박명'
        : '천문 밤';
    return { altDeg, label };
  }, [solarBodies, lstDeg, observer.lat]);

  const asteroidFilterCounts = useMemo(() => {
    let total = 0;
    let visible = 0;
    const needAlt = layers.asteroidHideBelowHorizon ?? false;
    for (const b of solarBodies) {
      if (b.group !== 'asteroid') continue;
      total++;
      const altDeg = needAlt
        ? equatorialToHorizontal(b.ra, b.dec, lstDeg, observer.lat).altDeg
        : undefined;
      if (isAsteroidVisibleByFilter(b, layers, altDeg)) {
        visible++;
      }
    }
    return { total, visible };
  }, [
    solarBodies,
    layers.asteroidMaxMag,
    layers.asteroidHideBelowHorizon,
    layers.asteroidHideNearSun,
    lstDeg,
    observer.lat,
  ]);

  const cometFilterCounts = useMemo(() => {
    let total = 0;
    let visible = 0;
    const needAlt = layers.cometHideBelowHorizon ?? false;
    for (const b of solarBodies) {
      if (b.group !== 'comet') continue;
      total++;
      const altDeg = needAlt
        ? equatorialToHorizontal(b.ra, b.dec, lstDeg, observer.lat).altDeg
        : undefined;
      if (isCometVisibleByFilter(b, layers, altDeg)) {
        visible++;
      }
    }
    return { total, visible };
  }, [
    solarBodies,
    layers.cometObservableOnly,
    layers.cometMaxMag,
    layers.cometHideBelowHorizon,
    layers.cometHideNearSun,
    lstDeg,
    observer.lat,
  ]);

  const cardIdleCls =
    theme === 'white'
      ? 'bg-white border-slate-200 hover:border-slate-400'
      : theme === 'red'
      ? 'bg-[#0C0000] border-[#2C0808] hover:border-[#5C1212]'
      : 'bg-[#0B1220] border-[#1E2B42] hover:border-[#33496E]';

  const sectionHeaderCls = (open: boolean) =>
    open
      ? theme === 'white'
        ? 'bg-sky-100/95 border-sky-300 border-l-2 border-l-blue-600 hover:bg-sky-200/85 hover:border-blue-400'
        : theme === 'red'
        ? 'bg-[#300606] border-[#7F1D1D] border-l-2 border-l-[#FF5252] hover:bg-[#440909] hover:border-[#B91C1C]'
        : 'bg-[#12263A] border-cyan-500/50 border-l-2 border-l-cyan-400 hover:bg-[#19344E] hover:border-cyan-400/75'
      : theme === 'white'
      ? 'bg-transparent border-transparent hover:bg-slate-200/80 hover:border-slate-300'
      : theme === 'red'
      ? 'bg-transparent border-transparent hover:bg-[#220404] hover:border-[#5C1212]'
      : 'bg-transparent border-transparent hover:bg-[#192338] hover:border-slate-700/80';

  const sectionChevronCls = (open: boolean) =>
    open
      ? theme === 'white'
        ? 'text-blue-600'
        : theme === 'red'
        ? 'text-[#FF5252]'
        : 'text-cyan-400'
      : ui.textMuted;

  const sectionBodyCls =
    theme === 'white'
      ? 'bg-sky-50/55 border border-sky-200/75 rounded-md p-2'
      : theme === 'red'
      ? 'bg-[#130202]/90 border border-[#450A0A] rounded-md p-2'
      : 'bg-[#0F1728]/85 border border-cyan-500/20 rounded-md p-2';

  return (
    <aside
      className={`no-print w-[270px] shrink-0 h-full border-r flex flex-col overflow-hidden ${ui.panel}`}
    >
      {/* Tab Navigation */}
      <div className={`grid grid-cols-5 border-b p-1 gap-1 ${ui.divider}`}>
        <button
          type="button"
          onClick={() => setTab('explore')}
          className={`flex flex-col items-center justify-center py-1.5 px-0.5 text-[10px] tracking-[-0.05em] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'explore' ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '4px' }}
        >
          <Search className="w-3.5 h-3.5 mb-0.5" />
          <span>탐색</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('layers')}
          className={`flex flex-col items-center justify-center py-1.5 px-0.5 text-[10px] tracking-[-0.05em] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'layers' ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '4px' }}
        >
          <Layers className="w-3.5 h-3.5 mb-0.5" />
          <span>표시</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('optics')}
          className={`flex flex-col items-center justify-center py-1.5 px-0.5 text-[10px] tracking-[-0.05em] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'optics' ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '4px' }}
        >
          <Target className="w-3.5 h-3.5 mb-0.5" />
          <span>광학계</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('observer')}
          className={`flex flex-col items-center justify-center py-1.5 px-0.5 text-[10px] tracking-[-0.05em] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'observer' ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '4px' }}
        >
          <MapPin className="w-3.5 h-3.5 mb-0.5" />
          <span>관측지</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('settings')}
          className={`relative flex flex-col items-center justify-center py-1.5 px-0.5 text-[10px] tracking-[-0.05em] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'settings' ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '4px' }}
        >
          <Settings className="w-3.5 h-3.5 mb-0.5" />
          <span>설정</span>
          {(authUser || authError || syncStatus === 'error') && (
            <span
              className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                authError || syncStatus === 'error'
                  ? 'bg-amber-400'
                  : theme === 'red'
                  ? 'bg-[#EF4444]'
                  : 'bg-emerald-400'
              }`}
              aria-hidden="true"
            />
          )}
        </button>
      </div>

      {/* Live Gaia DR3 Async Loading / Error Progress Strip (visible across all sidebar tabs) */}
      {layers.enableGaiaLive &&
        (catalogs.gaiaLoading || catalogs.gaiaProgress.status === 'error') && (() => {
          const gp = catalogs.gaiaProgress;
          const isTileProgress = gp.mode === 'tile' && gp.totalTiles > 0;
          const pct = isTileProgress
            ? Math.max(8, Math.min(100, Math.round((gp.loadedTiles / gp.totalTiles) * 100)))
            : 0;
          const isError = !catalogs.gaiaLoading && gp.status === 'error';
          const stripCls = isError
            ? theme === 'white'
              ? 'bg-amber-50/95 border-amber-200 text-amber-800'
              : theme === 'red'
              ? 'bg-[#250404] border-[#6B1111] text-[#FCA5A5]'
              : 'bg-amber-950/45 border-amber-500/35 text-amber-200'
            : theme === 'white'
            ? 'bg-sky-50/90 border-sky-200 text-sky-900'
            : theme === 'red'
            ? 'bg-[#1C0303] border-[#5A1212] text-[#FCA5A5]'
            : 'bg-cyan-950/40 border-cyan-500/30 text-cyan-200';
          const trackCls =
            theme === 'white'
              ? 'bg-sky-200/80'
              : theme === 'red'
              ? 'bg-[#3A0707]'
              : 'bg-slate-800/90';
          const barCls =
            theme === 'white'
              ? 'bg-sky-600'
              : theme === 'red'
              ? 'bg-[#EF4444]'
              : 'bg-cyan-400';

          return (
            <div
              role="status"
              aria-live="polite"
              className={`px-2.5 py-1.5 border-b shrink-0 space-y-1 text-[10px] tracking-[-0.04em] ${stripCls}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 min-w-0 font-medium truncate">
                  {isError ? (
                    <CloudAlert className="w-3 h-3 shrink-0" />
                  ) : (
                    <Loader2 className="w-3 h-3 shrink-0 animate-spin" />
                  )}
                  <span className="truncate">
                    {isError
                      ? 'Gaia DR3 응답 지연'
                      : isTileProgress
                      ? `Gaia DR3 타일 로딩 (${gp.loadedTiles}/${gp.totalTiles})`
                      : 'Gaia DR3 심층 별 로딩 중...'}
                  </span>
                </span>
                {isError ? (
                  <button
                    type="button"
                    onClick={() => retryGaiaLiveFetch()}
                    className={`px-1.5 py-0.5 border text-[9.5px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <RefreshCw className="w-2.5 h-2.5" />
                    <span>재시도</span>
                  </button>
                ) : (
                  <span className="font-mono text-[9.5px] tabular-nums shrink-0 opacity-85">
                    {gp.loadedStars > 0
                      ? `${gp.loadedStars.toLocaleString()}개`
                      : `≤${gp.targetMag.toFixed(1)}m`}
                  </span>
                )}
              </div>
              {!isError && (
                <div className={`w-full h-1 rounded-full overflow-hidden ${trackCls}`}>
                  {isTileProgress ? (
                    <div
                      className={`h-full rounded-full transition-[width] duration-200 ease-out ${barCls}`}
                      style={{ width: `${pct}%` }}
                    />
                  ) : (
                    <div className={`h-full rounded-full gaia-progress-indeterminate ${barCls}`} />
                  )}
                </div>
              )}
            </div>
          );
        })()}

      {/* Explore Tab: 7-Category Segmented Bar + Search + Sort + Full-Height Card List */}
      {tab === 'explore' ? (
        <ExplorePanel
          mode="sidebar"
          view={view}
          theme={theme}
          layers={layers}
          observer={observer}
          catalogs={catalogs}
          selected={selected}
          onChangeView={onChangeView}
          onChangeLayers={onChangeLayers}
          onSelect={onSelect}
          onSearchActiveChange={onSearchActiveChange}
          onOpenCometFilterSettings={() => {
            setTab('layers');
            openSection('layers_solar');
          }}
          onOpenSolarExploreTool={onOpenSolarExploreTool}
        />
      ) : (
      /* Scrollable Body for Layers / Optics / Observer Tabs */
      <div className="flex-1 overflow-y-auto astro-scroll px-2.5 py-3 space-y-4 text-[11px] tracking-[-0.04em]">

        {tab === 'layers' && (
          <>
            {/* 0. 한계등급 기준 (Star & DSO Limiting Magnitude Baseline) */}
            <div className="space-y-1.5">
              <div
                className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border transition-colors ${sectionHeaderCls(
                  isSectionOpen('layers_mag')
                )}`}
              >
                <button
                  type="button"
                  onClick={() => toggleSection('layers_mag')}
                  aria-expanded={isSectionOpen('layers_mag')}
                  className={`flex-1 flex items-center gap-1 min-w-0 text-left font-semibold whitespace-nowrap tracking-[-0.05em] cursor-pointer ${ui.textPrimary}`}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('layers_mag')
                    )} ${isSectionOpen('layers_mag') ? '' : '-rotate-90'}`}
                  />
                  <span>한계등급 기준 (60°: 6.0 / 10.0)</span>
                </button>
                {(layers.magOffset !== 0 || layers.dsoMagOffset !== 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeLayers((p) => ({ ...p, magOffset: 0, dsoMagOffset: 0 }))
                    }
                    className={`text-[9.5px] tracking-[-0.05em] whitespace-nowrap opacity-80 hover:opacity-100 shrink-0 ${ui.accentText}`}
                  >
                    초기화
                  </button>
                )}
              </div>

              {isSectionOpen('layers_mag') && (
              <div className={`space-y-2 ${sectionBodyCls}`}>

              {/* 항성 한계등급 기준 슬라이드바 */}
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>항성 한계등급</span>
                  </span>
                  <span className={`font-mono tabular-nums whitespace-nowrap ${ui.textPrimary}`}>
                    {getLimitingMagnitude(view.fsz, layers.magOffset).toFixed(1)}m{' '}
                    <span className={ui.textMuted}>
                      ({layers.magOffset >= 0 ? `+${layers.magOffset.toFixed(1)}` : layers.magOffset.toFixed(1)})
                    </span>
                  </span>
                </div>
                <input
                  type="range"
                  min={-3.0}
                  max={4.0}
                  step={0.2}
                  value={layers.magOffset}
                  onChange={(e) =>
                    onChangeLayers((p) => ({ ...p, magOffset: Number(e.target.value) }))
                  }
                  aria-label="항성 한계등급 기준"
                  className={`w-full h-1.5 cursor-pointer ${
                    theme === 'red' ? 'accent-red-600' : 'accent-cyan-500'
                  }`}
                />
              </div>

              {/* DSO 한계등급 기준 슬라이드바 */}
              <div
                className={`space-y-0.5 transition-opacity ${
                  layers.showDso ? '' : 'opacity-45 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between text-[10px]">
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>DSO 한계등급</span>
                  </span>
                  <span className={`font-mono tabular-nums whitespace-nowrap ${ui.textPrimary}`}>
                    {layers.showDso ? (
                      <>
                        {getDsoLimitingMagnitude(view.fsz, layers.dsoMagOffset).toFixed(1)}m{' '}
                        <span className={ui.textMuted}>
                          ({layers.dsoMagOffset >= 0 ? `+${layers.dsoMagOffset.toFixed(1)}` : layers.dsoMagOffset.toFixed(1)})
                        </span>
                      </>
                    ) : (
                      <span className={ui.textMuted}>OFF</span>
                    )}
                  </span>
                </div>
                <input
                  type="range"
                  min={-4.0}
                  max={4.0}
                  step={0.2}
                  disabled={!layers.showDso}
                  value={layers.dsoMagOffset}
                  onChange={(e) =>
                    onChangeLayers((p) => ({ ...p, dsoMagOffset: Number(e.target.value) }))
                  }
                  aria-label="DSO 한계등급 기준"
                  className={`w-full h-1.5 ${
                    theme === 'red' ? 'accent-red-600' : 'accent-emerald-500'
                  } ${layers.showDso ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                />
              </div>
              </div>
              )}
            </div>

            {/* 0.5. 성도 표기 설정 (Constellations · Stars · DSOs · Cardinals) */}
            {(() => {
              const conStyle: ConstellationNameStyle = layers.constellationNameStyle ?? 'name_abbr';
              const starStyle: StarNameStyle = layers.starNameStyle ?? 'traditional';
              const dsoStyle: DsoNameStyle = layers.dsoNameStyle ?? 'code_name';

              const batchPresets: Array<{
                id: 'traditional' | 'abbr' | 'catalog' | 'name';
                label: string;
                title: string;
                con: ConstellationNameStyle;
                star: StarNameStyle;
                dso: DsoNameStyle;
              }> = [
                {
                  id: 'traditional',
                  label: '전통',
                  title: '별자리 전통 라틴명 · 항성 고유명 · 성운/은하 고유명 중심',
                  con: 'traditional',
                  star: 'traditional',
                  dso: 'name',
                },
                {
                  id: 'abbr',
                  label: '약어',
                  title: '별자리 IAU 3자 약어 · 항성 바이어 기호 · 심우주 분류 약어 중심',
                  con: 'abbr',
                  star: 'bayer',
                  dso: 'abbr',
                },
                {
                  id: 'catalog',
                  label: '번호',
                  title: '별자리 약어 · 항성 HIP/Gaia 번호 · 심우주 M/NGC/IC 번호 중심',
                  con: 'abbr',
                  star: 'catalog',
                  dso: 'code',
                },
                {
                  id: 'name',
                  label: '이름',
                  title: '별자리 이름+약어 · 항성 이름+바이어 · 심우주 번호+이름 병기',
                  con: 'name_abbr',
                  star: 'full',
                  dso: 'code_name',
                },
              ];

              const previewCon = formatConstellationDisplayName(
                { koName: '오리온자리', name: 'Orion', abbr: 'Ori' },
                nameLang,
                conStyle === 'name_abbr',
                conStyle
              );
              const previewStar =
                formatStarLabelByStyle(
                  {
                    id: 'Betelgeuse',
                    hip: 27989,
                    koName: '베텔게우스',
                    name: 'Betelgeuse',
                    bayer: 'α Ori',
                  },
                  nameLang,
                  starStyle,
                  30
                ) ?? '베텔게우스';
              const previewDso = formatDsoChartLabel(
                'M42',
                '오리온 대성운',
                'Orion Nebula',
                nameLang,
                true,
                dsoStyle,
                'DN'
              );
              const previewDir = `${formatCardinalLabel(0, nameLang)}/${formatCardinalLabel(90, nameLang)}`;

              return (
                <div
                  id="layers-notation-section"
                  className={`pt-2 border-t ${ui.divider} space-y-1.5`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSection('settings_notation')}
                    aria-expanded={isSectionOpen('settings_notation')}
                    className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                      isSectionOpen('settings_notation')
                    )}`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                          isSectionOpen('settings_notation')
                        )} ${isSectionOpen('settings_notation') ? '' : '-rotate-90'}`}
                      />
                      <Type className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">성도 표기 설정</span>
                    </span>
                    <span className={`text-[9.5px] font-normal shrink-0 tracking-[-0.04em] ${ui.textMuted}`}>
                      별자리 · 항성 · 성운
                    </span>
                  </button>

                  {isSectionOpen('settings_notation') && (
                    <div className={`space-y-2.5 ${sectionBodyCls}`}>
                      {/* Quick Visibility Toggles (별자리 이름 / 항성 이름 / 성운·DSO 이름) */}
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { key: 'showConstellationNames', label: '별자리 이름' },
                            { key: 'showStarLabels', label: '항성 이름' },
                            { key: 'showDsoLabels', label: '성운·DSO' },
                          ] as const
                        ).map((item) => {
                          const checked = Boolean(layers[item.key]);
                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() =>
                                onChangeLayers((p) => ({ ...p, [item.key]: !p[item.key] }))
                              }
                              aria-pressed={checked}
                              className={`py-1 px-1 border rounded text-[9.5px] font-medium whitespace-nowrap tracking-[-0.04em] transition-colors cursor-pointer ${
                                checked ? ui.buttonActive : ui.buttonIdle
                              }`}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Batch Presets (전통 / 약어 / 번호 / 이름) - Single Line */}
                      <div className={`pt-2 border-t flex items-center justify-between gap-1.5 ${ui.divider}`}>
                        <span
                          title="전체 천체 한번에 적용"
                          className={`text-[10px] font-medium whitespace-nowrap tracking-[-0.05em] shrink-0 ${ui.textSecondary}`}
                        >
                          일괄 표기법
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {batchPresets.map((preset) => {
                            const isMatch =
                              conStyle === preset.con &&
                              starStyle === preset.star &&
                              dsoStyle === preset.dso;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                title={preset.title}
                                onClick={() =>
                                  onChangeLayers((p) => ({
                                    ...p,
                                    constellationNameStyle: preset.con,
                                    starNameStyle: preset.star,
                                    dsoNameStyle: preset.dso,
                                  }))
                                }
                                aria-pressed={isMatch}
                                className={`py-0.5 px-1.5 border rounded text-[9.5px] font-semibold whitespace-nowrap tracking-[-0.04em] transition-colors cursor-pointer ${
                                  isMatch ? ui.buttonActive : ui.buttonIdle
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Global Language Notation (한글 / 영어 / 한글(영어)) - Single Line */}
                      <div className={`pt-1.5 border-t flex items-center justify-between gap-1.5 ${ui.divider}`}>
                        <span
                          title="천체 · 동서남북 방위 표기 언어"
                          className={`text-[10px] font-medium whitespace-nowrap tracking-[-0.05em] shrink-0 ${ui.textSecondary}`}
                        >
                          표기 언어
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {(
                            [
                              { id: 'ko', label: '한글' },
                              { id: 'en', label: '영어' },
                              { id: 'ko_en', label: '한글(영어)' },
                            ] as const
                          ).map((opt) => {
                            const active = nameLang === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  onChangeLayers((p) => ({ ...p, starLabelLanguage: opt.id }))
                                }
                                aria-pressed={active}
                                className={`py-0.5 px-1.5 border rounded text-[9.5px] font-medium whitespace-nowrap tracking-[-0.04em] transition-colors cursor-pointer ${
                                  active ? ui.buttonActive : ui.buttonIdle
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Per-Category Detailed Notation Controls - Each Single Line */}
                      <div className={`pt-1.5 border-t space-y-1.5 ${ui.divider}`}>
                        {/* 1. 별자리 이름 표기 */}
                        <div className="flex items-center justify-between gap-1">
                          <span
                            title="별자리 이름 표기"
                            className={`text-[10px] font-medium whitespace-nowrap tracking-[-0.06em] shrink-0 ${ui.textSecondary}`}
                          >
                            별자리 이름
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {(
                              [
                                { id: 'traditional', label: '전통' },
                                { id: 'abbr', label: '약어' },
                                { id: 'name', label: '이름' },
                                { id: 'name_abbr', label: '이름+약어' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  onChangeLayers((p) => ({
                                    ...p,
                                    constellationNameStyle: opt.id,
                                  }))
                                }
                                aria-pressed={conStyle === opt.id}
                                className={`py-0.5 px-1 border rounded text-[9px] font-medium whitespace-nowrap tracking-[-0.06em] transition-colors cursor-pointer ${
                                  conStyle === opt.id ? ui.buttonActive : ui.buttonIdle
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 2. 항성 이름 표기 */}
                        <div className="flex items-center justify-between gap-1">
                          <span
                            title="항성 이름 표기"
                            className={`text-[10px] font-medium whitespace-nowrap tracking-[-0.06em] shrink-0 ${ui.textSecondary}`}
                          >
                            항성 이름
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {(
                              [
                                { id: 'traditional', label: '전통' },
                                { id: 'bayer', label: '약어' },
                                { id: 'catalog', label: '번호' },
                                { id: 'full', label: '이름+약어' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  onChangeLayers((p) => ({
                                    ...p,
                                    starNameStyle: opt.id,
                                  }))
                                }
                                aria-pressed={starStyle === opt.id}
                                className={`py-0.5 px-1 border rounded text-[9px] font-medium whitespace-nowrap tracking-[-0.06em] transition-colors cursor-pointer ${
                                  starStyle === opt.id ? ui.buttonActive : ui.buttonIdle
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 3. 성운·심우주(DSO) 표기 */}
                        <div className="flex items-center justify-between gap-1">
                          <span
                            title="성운·심우주 표기"
                            className={`text-[10px] font-medium whitespace-nowrap tracking-[-0.06em] shrink-0 ${ui.textSecondary}`}
                          >
                            성운·심우주
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {(
                              [
                                { id: 'name', label: '전통·이름' },
                                { id: 'abbr', label: '약어' },
                                { id: 'code', label: '번호' },
                                { id: 'code_name', label: '번호+이름' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  onChangeLayers((p) => ({
                                    ...p,
                                    dsoNameStyle: opt.id,
                                  }))
                                }
                                aria-pressed={dsoStyle === opt.id}
                                className={`py-0.5 px-1 border rounded text-[9px] font-medium whitespace-nowrap tracking-[-0.06em] transition-colors cursor-pointer ${
                                  dsoStyle === opt.id ? ui.buttonActive : ui.buttonIdle
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Live Preview */}
                      <div
                        className={`px-2 py-1.5 rounded border text-[9.5px] space-y-0.5 tracking-[-0.03em] ${ui.panelMuted} ${ui.border} ${ui.textSecondary}`}
                      >
                        <div className={`text-[9px] font-medium ${ui.textMuted}`}>성도 표기 미리보기</div>
                        <div className="truncate font-mono text-[9.5px]">
                          {previewCon} · {previewStar} · {previewDso} · {previewDir}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 1. 별자리 (Constellations) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <button
                type="button"
                onClick={() => toggleSection('layers_constellations')}
                aria-expanded={isSectionOpen('layers_constellations')}
                className={`w-full flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${sectionHeaderCls(
                  isSectionOpen('layers_constellations')
                )}`}
              >
                <span className={`flex items-center gap-1 font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('layers_constellations')
                    )} ${isSectionOpen('layers_constellations') ? '' : '-rotate-90'}`}
                  />
                  <span>별자리 (Constellations)</span>
                </span>
                <span className={`font-mono text-[9.5px] tracking-[-0.05em] tabular-nums whitespace-nowrap shrink-0 ${ui.textMuted}`}>
                  88개 · {layers.constellationLineStyle === 'modern' ? 'IAU 843선' : '전통 695선'}
                </span>
              </button>

              {isSectionOpen('layers_constellations') && (
              <div className={`space-y-1.5 ${sectionBodyCls}`}>

              <div className="grid grid-cols-2 gap-1 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeLayers((p) => ({
                      ...p,
                      showConstellationLines: true,
                      constellationLineStyle: 'modern',
                    }))
                  }
                  className={`py-1.5 px-1 border text-[10px] tracking-[-0.06em] font-medium whitespace-nowrap shrink-0 ${
                    layers.showConstellationLines && layers.constellationLineStyle === 'modern'
                      ? ui.buttonActive
                      : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  현대 별자리선 (IAU)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeLayers((p) => ({
                      ...p,
                      showConstellationLines: true,
                      constellationLineStyle: 'traditional',
                    }))
                  }
                  className={`py-1.5 px-1 border text-[10px] tracking-[-0.06em] font-medium whitespace-nowrap shrink-0 ${
                    layers.showConstellationLines && layers.constellationLineStyle === 'traditional'
                      ? ui.buttonActive
                      : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  전통 별자리선 (고전)
                </button>
              </div>

              <div className="flex items-center justify-between gap-1.5 py-0.5">
                <label
                  htmlFor="layers-chk-constellation-lines"
                  className="shrink-0 cursor-pointer"
                >
                  <span className={`flex items-center gap-1 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>별자리 선</span>
                  </span>
                </label>
                <div
                  className={`flex-1 min-w-[44px] flex items-center gap-1 transition-opacity ${
                    layers.showConstellationLines ? '' : 'opacity-45 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    disabled={!layers.showConstellationLines}
                    value={layers.constellationLineOpacity ?? 0.35}
                    onChange={(e) =>
                      onChangeLayers((p) => ({
                        ...p,
                        constellationLineOpacity: Number(e.target.value),
                      }))
                    }
                    title={`별자리 선 진하기 (${Math.round((layers.constellationLineOpacity ?? 0.35) * 100)}%)`}
                    aria-label="별자리 선 진하기"
                    className={`w-full min-w-0 h-1 accent-cyan-500 ${
                      layers.showConstellationLines ? 'cursor-pointer' : 'cursor-not-allowed'
                    }`}
                  />
                  <span className={`font-mono text-[9.5px] tabular-nums w-[27px] text-right shrink-0 ${ui.textSecondary}`}>
                    {Math.round((layers.constellationLineOpacity ?? 0.35) * 100)}%
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <ColorCirclePopover
                    theme={theme}
                    targetName="별자리 선"
                    currentHex={layers.constellationLineColor || ''}
                    defaultHex={chartPalette.constellationLineHex}
                    onPick={(hex) =>
                      onChangeLayers((p) => ({
                        ...p,
                        constellationLineColor: hex,
                        ...(hex ? { showConstellationLines: true } : {}),
                      }))
                    }
                  />
                  <input
                    id="layers-chk-constellation-lines"
                    type="checkbox"
                    checked={layers.showConstellationLines}
                    onChange={(e) =>
                      onChangeLayers((p) => ({ ...p, showConstellationLines: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5 py-0.5">
                <label
                  htmlFor="layers-chk-constellation-boundaries"
                  className="shrink-0 cursor-pointer"
                >
                  <span className={`flex items-center gap-1 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>별자리 경계선</span>
                  </span>
                </label>
                <div
                  className={`flex-1 min-w-[44px] flex items-center gap-1 transition-opacity ${
                    layers.showConstellationBoundaries ? '' : 'opacity-45 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    disabled={!layers.showConstellationBoundaries}
                    value={
                      layers.constellationBoundaryOpacity ?? layers.constellationLineOpacity ?? 0.35
                    }
                    onChange={(e) =>
                      onChangeLayers((p) => ({
                        ...p,
                        constellationBoundaryOpacity: Number(e.target.value),
                      }))
                    }
                    title={`별자리 경계선 진하기 (${Math.round(
                      (layers.constellationBoundaryOpacity ??
                        layers.constellationLineOpacity ??
                        0.35) * 100
                    )}%)`}
                    aria-label="별자리 경계선 진하기"
                    className={`w-full min-w-0 h-1 accent-cyan-500 ${
                      layers.showConstellationBoundaries ? 'cursor-pointer' : 'cursor-not-allowed'
                    }`}
                  />
                  <span className={`font-mono text-[9.5px] tabular-nums w-[27px] text-right shrink-0 ${ui.textSecondary}`}>
                    {Math.round(
                      (layers.constellationBoundaryOpacity ??
                        layers.constellationLineOpacity ??
                        0.35) * 100
                    )}
                    %
                  </span>
                </div>
                <input
                  id="layers-chk-constellation-boundaries"
                  type="checkbox"
                  checked={layers.showConstellationBoundaries}
                  onChange={(e) =>
                    onChangeLayers((p) => ({
                      ...p,
                      showConstellationBoundaries: e.target.checked,
                    }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between gap-1 py-0.5">
                <div className="flex items-center gap-1 shrink-0">
                  <label
                    htmlFor="layers-chk-constellation-names"
                    className="shrink-0 cursor-pointer"
                  >
                    <span className={`flex items-center gap-1 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                      <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                      <span>별자리 이름</span>
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      openSection('settings_notation');
                      document
                        .getElementById('layers-notation-section')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    title="표시 탭 상단의 성도 표기 설정에서 표기법(전통·약어·이름) 변경"
                    className={`px-1 py-0.5 border rounded text-[9px] tracking-[-0.05em] whitespace-nowrap cursor-pointer ${ui.buttonIdle}`}
                  >
                    표기
                  </button>
                </div>
                <div
                  className={`flex-1 min-w-[30px] flex items-center gap-1 transition-opacity ${
                    layers.showConstellationNames ? '' : 'opacity-45 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    disabled={!layers.showConstellationNames}
                    value={layers.constellationNameOpacity ?? layers.constellationLineOpacity ?? 0.35}
                    onChange={(e) =>
                      onChangeLayers((p) => ({
                        ...p,
                        constellationNameOpacity: Number(e.target.value),
                      }))
                    }
                    title={`별자리 이름 진하기 (${Math.round(
                      (layers.constellationNameOpacity ??
                        layers.constellationLineOpacity ??
                        0.35) * 100
                    )}%)`}
                    aria-label="별자리 이름 진하기"
                    className={`w-full min-w-0 h-1 accent-cyan-500 ${
                      layers.showConstellationNames ? 'cursor-pointer' : 'cursor-not-allowed'
                    }`}
                  />
                  <span className={`font-mono text-[9px] tabular-nums w-[25px] text-right shrink-0 ${ui.textSecondary}`}>
                    {Math.round(
                      (layers.constellationNameOpacity ??
                        layers.constellationLineOpacity ??
                        0.35) * 100
                    )}
                    %
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <ColorCirclePopover
                    theme={theme}
                    targetName="별자리 이름"
                    currentHex={layers.constellationNameColor || ''}
                    defaultHex={chartPalette.constellationNameHex}
                    onPick={(hex) =>
                      onChangeLayers((p) => ({
                        ...p,
                        constellationNameColor: hex,
                        ...(hex ? { showConstellationNames: true } : {}),
                      }))
                    }
                  />
                  <input
                    id="layers-chk-constellation-names"
                    type="checkbox"
                    checked={layers.showConstellationNames}
                    onChange={(e) =>
                      onChangeLayers((p) => ({ ...p, showConstellationNames: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* Independent Rendering Layer: Classical Constellation Art (IAU Boundary Clipped) */}
              {(() => {
                const artVisible =
                  layers.showConstellationArt ?? layers.constellationProjectionMode === 'classical';
                const artScope = layers.constellationArtScope ?? 'all';
                const artOpacity = layers.constellationArtOpacity ?? 0.45;
                return (
                  <div className={`pt-1.5 mt-1 border-t space-y-1 ${ui.divider}`}>
                    <div className="flex items-center justify-between gap-1.5 py-0.5">
                      <label className="flex items-center gap-1.5 cursor-pointer min-w-0">
                        <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                          <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                          <span>별자리 그림 도안 투영</span>
                        </span>
                      </label>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="checkbox"
                          checked={artVisible}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            onChangeLayers((p) => ({
                              ...p,
                              showConstellationArt: checked,
                              ...(checked ? { constellationProjectionMode: 'classical' as ConstellationProjectionMode } : {}),
                            }));
                          }}
                          className="w-3.5 h-3.5 shrink-0 [accent-color:var(--ui-accent)] cursor-pointer"
                        />
                      </div>
                    </div>

                    <div
                      className={`pl-2 pb-0.5 space-y-1 transition-opacity ${
                        artVisible ? '' : 'opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            { id: 'all' as const, label: '전체', title: '화면에 보이는 모든 별자리 도안 표시' },
                            { id: 'center' as const, label: '중심', title: '화면 중심에 해당하는 별자리 도안만 표시' },
                          ] as const
                        ).map((opt) => {
                          const active = artScope === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={!artVisible}
                              title={opt.title}
                              onClick={() =>
                                onChangeLayers((p) => ({
                                  ...p,
                                  constellationArtScope: opt.id,
                                }))
                              }
                              aria-pressed={active}
                              className={`py-0.5 px-1.5 border rounded text-[9.5px] font-medium whitespace-nowrap transition-colors ${
                                artVisible ? 'cursor-pointer' : 'cursor-not-allowed'
                              } ${active ? ui.buttonActive : ui.buttonIdle}`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                          별자리 그림 투영 진하기
                        </span>
                        <span className={`font-mono tabular-nums ${ui.textSecondary}`}>
                          {Math.round(artOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        disabled={!artVisible}
                        value={artOpacity}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            constellationArtOpacity: Number(e.target.value),
                          }))
                        }
                        aria-label="별자리 그림 투영 진하기"
                        className={`w-full h-1.5 [accent-color:var(--ui-accent)] ${
                          artVisible ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      />
                    </div>
                  </div>
                );
              })()}
              </div>
              )}
            </div>

            {/* 1.5. 태양계 (Solar System) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <button
                type="button"
                onClick={() => toggleSection('layers_solar')}
                aria-expanded={isSectionOpen('layers_solar')}
                className={`w-full flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${sectionHeaderCls(
                  isSectionOpen('layers_solar')
                )}`}
              >
                <span className={`flex items-center gap-1 font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('layers_solar')
                    )} ${isSectionOpen('layers_solar') ? '' : '-rotate-90'}`}
                  />
                  <span>태양계 (Solar System)</span>
                </span>
                <span className={`font-mono text-[9.5px] tracking-[-0.04em] tabular-nums whitespace-nowrap shrink-0 ${ui.textMuted}`}>
                  {solarBodies.length} 천체
                </span>
              </button>

              {isSectionOpen('layers_solar') && (() => {
                const solarSubs: {
                  key:
                    | 'showSolarSun'
                    | 'showSolarPlanets'
                    | 'showSolarMoons'
                    | 'showSolarDwarfs'
                    | 'showSolarAsteroids'
                    | 'showSolarComets';
                  label: string;
                }[] = [
                  { key: 'showSolarSun', label: '태양' },
                  { key: 'showSolarPlanets', label: '행성' },
                  { key: 'showSolarMoons', label: '달·위성' },
                  { key: 'showSolarDwarfs', label: '왜소행성' },
                  { key: 'showSolarAsteroids', label: '소행성' },
                  { key: 'showSolarComets', label: '혜성' },
                ];
                const enabledCount = layers.showSolarSystem
                  ? solarSubs.filter((s) => layers[s.key] ?? true).length
                  : 0;
                const allSolarSelected = enabledCount === solarSubs.length;
                const partialSolarSelected = enabledCount > 0 && enabledCount < solarSubs.length;

                return (
              <div className={`space-y-1.5 ${sectionBodyCls}`}>

              <label className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer">
                <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                  <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                  <span>태양계 천체</span>
                  {partialSolarSelected && (
                    <span className={`font-mono text-[9px] tabular-nums ${ui.accentText}`}>
                      ({enabledCount}/{solarSubs.length})
                    </span>
                  )}
                </span>
                <input
                  ref={(el) => {
                    if (el) el.indeterminate = partialSolarSelected;
                  }}
                  type="checkbox"
                  checked={allSolarSelected}
                  onChange={() => {
                    const nextAll = !allSolarSelected;
                    onChangeLayers((p) => ({
                      ...p,
                      showSolarSystem: nextAll,
                      showSolarSun: nextAll,
                      showSolarPlanets: nextAll,
                      showSolarMoons: nextAll,
                      showSolarDwarfs: nextAll,
                      showSolarAsteroids: nextAll,
                      showSolarComets: nextAll,
                    }));
                  }}
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                />
              </label>

              <div className={`ml-1.5 pl-2.5 border-l ${ui.divider} grid grid-cols-2 gap-x-2.5 gap-y-1 py-0.5`}>
                {solarSubs.map((sub) => {
                  const subChecked = layers.showSolarSystem && (layers[sub.key] ?? true);
                  return (
                    <label
                      key={sub.key}
                      className="flex items-center justify-between gap-1 cursor-pointer text-[10.5px]"
                    >
                      <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                        {sub.label}
                      </span>
                      <input
                        type="checkbox"
                        checked={subChecked}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          onChangeLayers((p) => {
                            const baseOn = p.showSolarSystem;
                            const nextState = {
                              showSolarSun: baseOn ? (p.showSolarSun ?? true) : false,
                              showSolarPlanets: baseOn ? (p.showSolarPlanets ?? true) : false,
                              showSolarMoons: baseOn ? (p.showSolarMoons ?? true) : false,
                              showSolarDwarfs: baseOn ? (p.showSolarDwarfs ?? true) : false,
                              showSolarAsteroids: baseOn ? (p.showSolarAsteroids ?? true) : false,
                              showSolarComets: baseOn ? (p.showSolarComets ?? true) : false,
                              [sub.key]: checked,
                            };
                            const anyOn = Object.values(nextState).some(Boolean);
                            return {
                              ...p,
                              ...nextState,
                              showSolarSystem: anyOn,
                            };
                          });
                        }}
                        className="w-3 h-3 shrink-0 accent-cyan-500"
                      />
                    </label>
                  );
                })}
              </div>

              <label
                className={`flex items-center justify-between gap-1.5 py-0.5 ${
                  layers.showSolarSystem ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
                }`}
              >
                <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                  <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                  <span>행성 위성의 표면</span>
                </span>
                <input
                  type="checkbox"
                  checked={layers.showPlanetSurface}
                  disabled={!layers.showSolarSystem}
                  onChange={(e) =>
                    onChangeLayers((p) => ({ ...p, showPlanetSurface: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                />
              </label>

              <label
                className={`flex items-center justify-between gap-1.5 py-0.5 ${
                  layers.showSolarSystem ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
                }`}
              >
                <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                  <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                  <span>태양·달·행성 궤도</span>
                </span>
                <input
                  type="checkbox"
                  checked={layers.showSolarSystemOrbits}
                  disabled={!layers.showSolarSystem}
                  onChange={(e) =>
                    onChangeLayers((p) => ({ ...p, showSolarSystemOrbits: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                />
              </label>

              {(() => {
                const solarLabelsActive = layers.showSolarSystem && layers.showSolarSystemLabels;
                const solarLabelOp = layers.solarSystemLabelOpacity ?? 1.0;
                return (
                  <div
                    className={`flex items-center justify-between gap-1.5 py-0.5 ${
                      layers.showSolarSystem ? '' : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <label
                      htmlFor="layers-chk-solar-labels"
                      className={`shrink-0 ${layers.showSolarSystem ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                    >
                      <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                        <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                        <span>태양계 이름</span>
                      </span>
                    </label>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      disabled={!solarLabelsActive}
                      value={solarLabelOp}
                      onChange={(e) =>
                        onChangeLayers((p) => ({
                          ...p,
                          solarSystemLabelOpacity: Number(e.target.value),
                        }))
                      }
                      title={`태양계 이름 진하기: ${Math.round(solarLabelOp * 100)}%`}
                      aria-label="태양계 이름 진하기"
                      className={`flex-1 min-w-[36px] max-w-[82px] h-1 accent-cyan-500 ${
                        solarLabelsActive ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
                      }`}
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ColorCirclePopover
                        theme={theme}
                        targetName="태양계 이름"
                        currentHex={layers.solarSystemLabelColor || ''}
                        defaultHex={chartPalette.solarSystemLabel}
                        onPick={(hex) =>
                          onChangeLayers((p) => ({
                            ...p,
                            solarSystemLabelColor: hex,
                            ...(hex ? { showSolarSystem: true, showSolarSystemLabels: true } : {}),
                          }))
                        }
                      />
                      <input
                        id="layers-chk-solar-labels"
                        type="checkbox"
                        checked={layers.showSolarSystemLabels}
                        disabled={!layers.showSolarSystem}
                        onChange={(e) =>
                          onChangeLayers((p) => ({ ...p, showSolarSystemLabels: e.target.checked }))
                        }
                        className={`w-3.5 h-3.5 shrink-0 accent-cyan-500 ${
                          layers.showSolarSystem ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      />
                    </div>
                  </div>
                );
              })()}

              {(() => {
                const asteroidsActive = layers.showSolarSystem && (layers.showSolarAsteroids ?? true);
                const asteroidMaxMag = layers.asteroidMaxMag ?? 15.0;
                const asteroidPresets = [
                  { mag: 10.0, label: '쌍안경' },
                  { mag: 13.5, label: '12″안시' },
                  { mag: 15.0, label: '전자관측' },
                  { mag: 18.0, label: '전체' },
                ];
                return (
                  <div className={`space-y-1.5 ${asteroidsActive ? '' : 'opacity-45'}`}>
                    <div className="flex items-center justify-between gap-1 py-0.5">
                      <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                        <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                        <span>소행성 관측 필터</span>
                      </span>
                      <span className={`font-mono text-[9.5px] tabular-nums ${ui.accentText}`}>
                        {asteroidFilterCounts.visible}/{asteroidFilterCounts.total}
                      </span>
                    </div>
                    <div
                      className={`ml-1.5 pl-2.5 pr-1.5 py-1.5 border-l space-y-1.5 rounded-r-md ${ui.divider} ${
                        theme === 'white'
                          ? 'bg-slate-50/80'
                          : theme === 'red'
                          ? 'bg-[#160404]/70'
                          : 'bg-slate-900/45'
                      }`}
                    >

                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between gap-1 text-[10.5px]">
                        <span className={`tracking-[-0.05em] ${ui.textSecondary}`}>
                          소행성 한계 등급
                        </span>
                        <span className={`font-mono text-[10px] tabular-nums ${ui.accentText}`}>
                          ≤ {asteroidMaxMag.toFixed(1)}m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={6.0}
                        max={18.0}
                        step={0.5}
                        value={asteroidMaxMag}
                        disabled={!asteroidsActive}
                        aria-label="소행성 한계 등급"
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            asteroidMaxMag: parseFloat(e.target.value),
                          }))
                        }
                        className={`w-full h-1.5 accent-cyan-500 ${
                          asteroidsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      />
                      <div className="grid grid-cols-4 gap-1">
                        {asteroidPresets.map((preset) => {
                          const isSelectedPreset = Math.abs(asteroidMaxMag - preset.mag) < 0.05;
                          return (
                            <button
                              key={preset.mag}
                              type="button"
                              disabled={!asteroidsActive}
                              onClick={() =>
                                onChangeLayers((p) => ({ ...p, asteroidMaxMag: preset.mag }))
                              }
                              title={`${preset.label} (${preset.mag.toFixed(1)}등급 이하)`}
                              className={`px-1 py-0.5 rounded border text-[9px] leading-tight tracking-[-0.04em] transition-colors ${
                                asteroidsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                              } ${
                                isSelectedPreset
                                  ? theme === 'white'
                                    ? 'bg-sky-600 text-white border-sky-600'
                                    : theme === 'red'
                                    ? 'bg-red-900/90 text-red-100 border-red-700'
                                    : 'bg-cyan-500/25 text-cyan-200 border-cyan-500/60'
                                  : theme === 'white'
                                  ? 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                                  : theme === 'red'
                                  ? 'bg-[#200606] text-red-400/90 border-red-950/70 hover:bg-[#2d0808]'
                                  : 'bg-slate-800/70 text-slate-400 border-slate-700/80 hover:text-slate-200'
                              }`}
                            >
                              <div>{preset.label}</div>
                              <div className="font-mono text-[8.5px] opacity-85">
                                {preset.mag.toFixed(1)}m
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label
                      className={`flex items-center justify-between gap-1.5 pt-0.5 ${
                        asteroidsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                      }`}
                    >
                      <span className={`text-[10.5px] whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                        지평선 아래 소행성 숨기기
                      </span>
                      <input
                        type="checkbox"
                        checked={layers.asteroidHideBelowHorizon ?? false}
                        disabled={!asteroidsActive}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            asteroidHideBelowHorizon: e.target.checked,
                          }))
                        }
                        className="w-3 h-3 shrink-0 accent-cyan-500"
                      />
                    </label>

                    <label
                      className={`flex items-center justify-between gap-1.5 ${
                        asteroidsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                      }`}
                    >
                      <span className={`text-[10.5px] whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                        태양 근처 숨기기 (이각 &lt; 15°)
                      </span>
                      <input
                        type="checkbox"
                        checked={layers.asteroidHideNearSun ?? false}
                        disabled={!asteroidsActive}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            asteroidHideNearSun: e.target.checked,
                          }))
                        }
                      className="w-3 h-3 shrink-0 accent-cyan-500"
                      />
                    </label>
                    </div>
                  </div>
                );
              })()}

              {(() => {
                const cometsActive = layers.showSolarSystem && (layers.showSolarComets ?? true);
                const cometMaxMag = layers.cometMaxMag ?? 15.0;
                const cometPresets = [
                  { mag: 10.0, label: '쌍안경' },
                  { mag: 13.5, label: '12″안시' },
                  { mag: 15.0, label: '전자관측' },
                  { mag: 18.0, label: '전체' },
                ];
                return (
                  <div className={`space-y-1.5 ${cometsActive ? '' : 'opacity-45'}`}>
                    <div className="flex items-center justify-between gap-1 py-0.5">
                      <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                        <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                        <span>혜성 관측 필터</span>
                      </span>
                      <span className={`font-mono text-[9.5px] tabular-nums ${ui.accentText}`}>
                        {cometFilterCounts.visible}/{cometFilterCounts.total}
                      </span>
                    </div>
                    <div
                      className={`ml-1.5 pl-2.5 pr-1.5 py-1.5 border-l space-y-1.5 rounded-r-md ${ui.divider} ${
                        theme === 'white'
                          ? 'bg-slate-50/80'
                          : theme === 'red'
                          ? 'bg-[#160404]/70'
                          : 'bg-slate-900/45'
                      }`}
                    >

                    <label
                      className={`flex items-start justify-between gap-1.5 ${
                        cometsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className={`text-[10.5px] leading-tight tracking-[-0.05em] ${ui.textSecondary}`}>
                          관측 가능한 혜성만 표시
                        </div>
                        <div className={`text-[9.5px] leading-tight mt-0.5 tracking-[-0.04em] ${ui.textMuted}`}>
                          D/ 소멸 · 근일점 1년 경과 어두운 혜성 제외
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={layers.cometObservableOnly ?? true}
                        disabled={!cometsActive}
                        onChange={(e) =>
                          onChangeLayers((p) => ({ ...p, cometObservableOnly: e.target.checked }))
                        }
                        className="w-3 h-3 mt-0.5 shrink-0 accent-cyan-500"
                      />
                    </label>

                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between gap-1 text-[10.5px]">
                        <span className={`tracking-[-0.05em] ${ui.textSecondary}`}>
                          혜성 한계 등급
                        </span>
                        <span className={`font-mono text-[10px] tabular-nums ${ui.accentText}`}>
                          ≤ {cometMaxMag.toFixed(1)}m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={6.0}
                        max={18.0}
                        step={0.5}
                        value={cometMaxMag}
                        disabled={!cometsActive}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            cometMaxMag: parseFloat(e.target.value),
                          }))
                        }
                        className={`w-full h-1.5 accent-cyan-500 ${
                          cometsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      />
                      <div className="grid grid-cols-4 gap-1">
                        {cometPresets.map((preset) => {
                          const isSelectedPreset = Math.abs(cometMaxMag - preset.mag) < 0.05;
                          return (
                            <button
                              key={preset.mag}
                              type="button"
                              disabled={!cometsActive}
                              onClick={() =>
                                onChangeLayers((p) => ({ ...p, cometMaxMag: preset.mag }))
                              }
                              title={`${preset.label} (${preset.mag.toFixed(1)}등급 이하)`}
                              className={`px-1 py-0.5 rounded border text-[9px] leading-tight tracking-[-0.04em] transition-colors ${
                                cometsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                              } ${
                                isSelectedPreset
                                  ? theme === 'white'
                                    ? 'bg-sky-600 text-white border-sky-600'
                                    : theme === 'red'
                                    ? 'bg-red-900/90 text-red-100 border-red-700'
                                    : 'bg-cyan-500/25 text-cyan-200 border-cyan-500/60'
                                  : theme === 'white'
                                  ? 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                                  : theme === 'red'
                                  ? 'bg-[#200606] text-red-400/90 border-red-950/70 hover:bg-[#2d0808]'
                                  : 'bg-slate-800/70 text-slate-400 border-slate-700/80 hover:text-slate-200'
                              }`}
                            >
                              <div>{preset.label}</div>
                              <div className="font-mono text-[8.5px] opacity-85">
                                {preset.mag.toFixed(1)}m
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label
                      className={`flex items-center justify-between gap-1.5 pt-0.5 ${
                        cometsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                      }`}
                    >
                      <span className={`text-[10.5px] whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                        지평선 아래 혜성 숨기기
                      </span>
                      <input
                        type="checkbox"
                        checked={layers.cometHideBelowHorizon ?? false}
                        disabled={!cometsActive}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            cometHideBelowHorizon: e.target.checked,
                          }))
                        }
                        className="w-3 h-3 shrink-0 accent-cyan-500"
                      />
                    </label>

                    <label
                      className={`flex items-center justify-between gap-1.5 ${
                        cometsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                      }`}
                    >
                      <span className={`text-[10.5px] whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                        태양 근처 숨기기 (이각 &lt; 15°)
                      </span>
                      <input
                        type="checkbox"
                        checked={layers.cometHideNearSun ?? true}
                        disabled={!cometsActive}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            cometHideNearSun: e.target.checked,
                          }))
                        }
                        className="w-3 h-3 shrink-0 accent-cyan-500"
                      />
                    </label>
                    </div>
                  </div>
                );
              })()}
              </div>
                );
              })()}
            </div>

            {/* 2. 항성 (Stars) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <button
                type="button"
                onClick={() => toggleSection('layers_stars')}
                aria-expanded={isSectionOpen('layers_stars')}
                className={`w-full flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${sectionHeaderCls(
                  isSectionOpen('layers_stars')
                )}`}
              >
                <span className={`flex items-center gap-1 font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('layers_stars')
                    )} ${isSectionOpen('layers_stars') ? '' : '-rotate-90'}`}
                  />
                  <span>항성 (Stars)</span>
                </span>
                <span className={`font-mono text-[9.5px] tracking-[-0.04em] tabular-nums whitespace-nowrap shrink-0 flex items-center gap-1 ${ui.textMuted}`}>
                  {layers.enableGaiaLive && catalogs.gaiaLoading ? (
                    <span className={`inline-flex items-center gap-1 ${ui.accentText}`}>
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      <span>Gaia</span>
                    </span>
                  ) : catalogs.gaiaProgress.status === 'local' ? (
                    <span className={ui.accentText}>
                      로컬 ≤{catalogs.localContinuousMaxMag.toFixed(1)}m
                    </span>
                  ) : layers.enableGaiaLive && catalogs.gaiaStars.length > 0 && view.fsz <= GAIA_LIVE_MAX_FSZ ? (
                    <span className={ui.accentText}>
                      {catalogs.localStarCount > 0 ? '로컬+Gaia' : 'Gaia'} {catalogs.gaiaStars.length.toLocaleString()}
                    </span>
                  ) : catalogs.localStarCount > 0 ? (
                    <span className={ui.accentText}>
                      로컬 ≤{catalogs.localContinuousMaxMag.toFixed(1)}m
                    </span>
                  ) : (
                    <span>
                      LoD {layers.magOffset >= 0 ? `+${layers.magOffset.toFixed(1)}` : layers.magOffset.toFixed(1)}m
                    </span>
                  )}
                </span>
              </button>

              {isSectionOpen('layers_stars') && (
              <div className={`space-y-1.5 ${sectionBodyCls}`}>

              <div className="flex items-center justify-between gap-1.5 py-0.5">
                <label
                  htmlFor="layers-chk-star-outlines"
                  className="flex-1 min-w-0 cursor-pointer"
                >
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>항성표시</span>
                  </span>
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <ColorCirclePopover
                    theme={theme}
                    targetName="항성표시"
                    currentHex={layers.starOutlineColor || ''}
                    defaultHex={chartPalette.starOutline}
                    onPick={(hex) =>
                      onChangeLayers((p) => ({
                        ...p,
                        starOutlineColor: hex,
                        ...(hex ? { showStarOutlines: true } : {}),
                      }))
                    }
                  />
                  <input
                    id="layers-chk-star-outlines"
                    type="checkbox"
                    checked={layers.showStarOutlines}
                    onChange={(e) =>
                      onChangeLayers((p) => ({ ...p, showStarOutlines: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                  />
                </div>
              </div>

              {layers.showStarOutlines && (
                <div className="pl-3 pb-0.5 space-y-0.5">
                  <div className="flex items-center justify-between text-[9.5px]">
                    <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                      항성표시 진하기
                    </span>
                    <span className={`font-mono tabular-nums ${ui.textSecondary}`}>
                      {Math.round((layers.starOutlineOpacity ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={layers.starOutlineOpacity ?? 1}
                    onChange={(e) =>
                      onChangeLayers((p) => ({
                        ...p,
                        starOutlineOpacity: Number(e.target.value),
                      }))
                    }
                    aria-label="항성표시 진하기"
                    className="w-full h-1 accent-cyan-500 cursor-pointer"
                  />
                </div>
              )}

              <label className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer">
                <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                  <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                  <span>항성 B-V 분광 색상</span>
                </span>
                <input
                  type="checkbox"
                  checked={layers.showStarColors}
                  onChange={(e) =>
                    onChangeLayers((p) => ({ ...p, showStarColors: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                />
              </label>

              <div className="flex items-center justify-between gap-1.5 py-0.5">
                <div className="flex items-center gap-1 shrink-0">
                  <label
                    htmlFor="layers-chk-star-labels"
                    className="shrink-0 cursor-pointer"
                  >
                    <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                      <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                      <span>항성 이름</span>
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      openSection('settings_notation');
                      document
                        .getElementById('layers-notation-section')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    title="표시 탭 상단의 성도 표기 설정에서 항성 표기법 변경"
                    className={`px-1 py-0.5 border rounded text-[9px] tracking-[-0.05em] whitespace-nowrap cursor-pointer ${ui.buttonIdle}`}
                  >
                    표기
                  </button>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <ColorCirclePopover
                    theme={theme}
                    targetName="항성 이름"
                    currentHex={layers.starLabelColor || ''}
                    defaultHex={chartPalette.starLabel}
                    onPick={(hex) =>
                      onChangeLayers((p) => ({
                        ...p,
                        starLabelColor: hex,
                        ...(hex ? { showStarLabels: true } : {}),
                      }))
                    }
                  />
                  <input
                    id="layers-chk-star-labels"
                    type="checkbox"
                    checked={layers.showStarLabels}
                    onChange={(e) =>
                      onChangeLayers((p) => ({ ...p, showStarLabels: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                  />
                </div>
              </div>

              {(() => {
                const starOpacityActive = layers.showStarLabels || layers.showProperStarNames;
                return (
                  <div className="pl-3 pt-0.5 pb-1 grid grid-cols-2 gap-2">
                    <div
                      className={`min-w-0 space-y-0.5 transition-opacity ${
                        layers.showStarLabels ? '' : 'opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[9.5px]">
                        <span
                          className={`whitespace-nowrap tracking-[-0.05em] truncate ${ui.textMuted}`}
                          title="항성 표시 밀도"
                        >
                          표시 밀도
                        </span>
                        <span className={`font-mono tabular-nums shrink-0 ${ui.textSecondary}`}>
                          {layers.starLabelDensityPct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        disabled={!layers.showStarLabels}
                        value={layers.starLabelDensityPct}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            starLabelDensityPct: Number(e.target.value),
                          }))
                        }
                        title={`항성 표시 밀도: ${layers.starLabelDensityPct}%`}
                        aria-label="항성표시밀도"
                        className={`w-full h-1 accent-cyan-500 ${
                          layers.showStarLabels ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      />
                    </div>
                    <div
                      className={`min-w-0 space-y-0.5 transition-opacity ${
                        starOpacityActive ? '' : 'opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[9.5px]">
                        <span
                          className={`whitespace-nowrap tracking-[-0.05em] truncate ${ui.textMuted}`}
                          title="항성 이름 표시 진하기"
                        >
                          진하기
                        </span>
                        <span className={`font-mono tabular-nums shrink-0 ${ui.textSecondary}`}>
                          {Math.round((layers.starLabelOpacity ?? 1) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        disabled={!starOpacityActive}
                        value={layers.starLabelOpacity ?? 1}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            starLabelOpacity: Number(e.target.value),
                          }))
                        }
                        title={`항성 이름 표시 진하기: ${Math.round((layers.starLabelOpacity ?? 1) * 100)}%`}
                        aria-label="항성 이름 표시 진하기"
                        className={`w-full h-1 accent-cyan-500 ${
                          starOpacityActive ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      />
                    </div>
                  </div>
                );
              })()}

              <div
                className="flex items-center justify-between gap-1.5 py-0.5"
                title="따로 별칭(고유 이름)을 가진 항성만 별칭으로 표시합니다 (예: 시리우스, 베텔게우스, 리겔)"
              >
                <label
                  htmlFor="layers-chk-proper-star-names"
                  className="shrink-0 cursor-pointer"
                >
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>알려진 항성 이름</span>
                  </span>
                </label>
                <div
                  className={`flex-1 min-w-0 flex items-center gap-1 transition-opacity ${
                    layers.showProperStarNames ? '' : 'opacity-45 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    disabled={!layers.showProperStarNames}
                    value={layers.properStarNameDensityPct ?? 100}
                    onChange={(e) =>
                      onChangeLayers((p) => ({
                        ...p,
                        properStarNameDensityPct: Number(e.target.value),
                      }))
                    }
                    title={`알려진 항성 이름 표시 밀도: ${layers.properStarNameDensityPct ?? 100}%`}
                    aria-label="알려진 항성 이름 표시 밀도"
                    className={`w-full min-w-[44px] h-1 accent-cyan-500 ${
                      layers.showProperStarNames ? 'cursor-pointer' : 'cursor-not-allowed'
                    }`}
                  />
                  <span className={`text-[9.5px] font-mono tabular-nums shrink-0 w-[26px] text-right ${ui.textSecondary}`}>
                    {layers.properStarNameDensityPct ?? 100}%
                  </span>
                </div>
                <input
                  id="layers-chk-proper-star-names"
                  type="checkbox"
                  checked={layers.showProperStarNames}
                  onChange={(e) =>
                    onChangeLayers((p) => ({ ...p, showProperStarNames: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                />
              </div>

              <label className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer">
                <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.06em] ${ui.textSecondary}`}>
                  <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                  <span>Gaia DR3 실시간 심층 별 (≤10°)</span>
                </span>
                <input
                  type="checkbox"
                  checked={layers.enableGaiaLive}
                  onChange={(e) =>
                    onChangeLayers((p) => ({ ...p, enableGaiaLive: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                />
              </label>

              {layers.enableGaiaLive && (() => {
                const gp = catalogs.gaiaProgress;
                const isTileProgress = gp.mode === 'tile' && gp.totalTiles > 0;
                const isLocalCovered = gp.status === 'local';
                const isSupplemental = Boolean(gp.minMag && gp.minMag > 8.35);
                const pct = isTileProgress
                  ? Math.max(
                      catalogs.gaiaLoading ? 8 : 0,
                      Math.min(100, Math.round((gp.loadedTiles / gp.totalTiles) * 100))
                    )
                  : gp.status === 'loaded' || isLocalCovered
                  ? 100
                  : 0;
                const cardCls =
                  theme === 'white'
                    ? 'bg-white/80 border-slate-200/90'
                    : theme === 'red'
                    ? 'bg-[#180303] border-[#4A0D0D]'
                    : 'bg-[#0B1220]/90 border-slate-700/70';
                const trackCls =
                  theme === 'white'
                    ? 'bg-slate-200'
                    : theme === 'red'
                    ? 'bg-[#360707]'
                    : 'bg-slate-800';
                const barCls =
                  gp.status === 'error'
                    ? 'bg-amber-500'
                    : gp.status === 'loaded' || isLocalCovered
                    ? theme === 'red'
                      ? 'bg-[#EF4444]'
                      : theme === 'white'
                      ? 'bg-emerald-600'
                      : 'bg-emerald-400'
                    : theme === 'white'
                    ? 'bg-sky-600'
                    : theme === 'red'
                    ? 'bg-[#EF4444]'
                    : 'bg-cyan-400';

                return (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`rounded-md border px-2 py-1.5 space-y-1 text-[10px] tracking-[-0.04em] ${cardCls}`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5 min-w-0 font-medium">
                        {catalogs.gaiaLoading ? (
                          <Loader2 className={`w-3 h-3 shrink-0 animate-spin ${ui.accentText}`} />
                        ) : gp.status === 'loaded' || isLocalCovered ? (
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              theme === 'red'
                                ? 'bg-[#EF4444]'
                                : theme === 'white'
                                ? 'bg-emerald-500'
                                : 'bg-emerald-400'
                            }`}
                          />
                        ) : gp.status === 'error' ? (
                          <CloudAlert className="w-3 h-3 shrink-0 text-amber-400" />
                        ) : (
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              theme === 'white'
                                ? 'bg-slate-400'
                                : theme === 'red'
                                ? 'bg-[#7F1D1D]'
                                : 'bg-slate-500'
                            }`}
                          />
                        )}
                        <span className={`truncate ${ui.textPrimary}`}>
                          {catalogs.gaiaLoading
                            ? isTileProgress
                              ? `Gaia DR3 ${isSupplemental ? '보완 ' : ''}로딩 (${gp.loadedTiles}/${gp.totalTiles})`
                              : `Gaia DR3 ${isSupplemental ? '심층 보완' : '심층 별'} 로딩 중...`
                            : isLocalCovered
                            ? `로컬 별목록 적용 중 (≤${catalogs.localContinuousMaxMag.toFixed(2)}m)`
                            : gp.status === 'loaded'
                            ? `Gaia DR3 ${isSupplemental ? '보완 완료' : '적용 완료'} (${catalogs.gaiaStars.length.toLocaleString()}개)`
                            : gp.status === 'error'
                            ? 'Gaia DR3 응답 지연'
                            : 'Gaia DR3 대기 중'}
                        </span>
                      </span>

                      {(gp.status === 'error' || gp.status === 'loaded') && !catalogs.gaiaLoading ? (
                        <button
                          type="button"
                          onClick={() => retryGaiaLiveFetch()}
                          title="현재 시야의 Gaia DR3 데이터 다시 불러오기"
                          className={`px-1.5 py-0.5 border text-[9px] font-medium flex items-center gap-0.5 shrink-0 cursor-pointer transition-colors ${ui.buttonIdle}`}
                          style={{ borderRadius: '4px' }}
                        >
                          <RefreshCw className="w-2.5 h-2.5" />
                          <span>{gp.status === 'error' ? '재시도' : '새로고침'}</span>
                        </button>
                      ) : (
                        <span className={`font-mono text-[9.5px] tabular-nums shrink-0 ${ui.textMuted}`}>
                          {catalogs.gaiaLoading
                            ? isSupplemental && gp.minMag
                              ? `${gp.minMag.toFixed(1)}~${gp.targetMag.toFixed(1)}m`
                              : `≤${gp.targetMag.toFixed(1)}m`
                            : isLocalCovered
                            ? `${catalogs.localStarCount.toLocaleString()}개`
                            : `시야 ${view.fsz.toFixed(1)}°`}
                        </span>
                      )}
                    </div>

                    {(catalogs.gaiaLoading || gp.status === 'loaded') && (
                      <div className={`w-full h-1.5 rounded-full overflow-hidden ${trackCls}`}>
                        {catalogs.gaiaLoading && !isTileProgress ? (
                          <div className={`h-full rounded-full gaia-progress-indeterminate ${barCls}`} />
                        ) : (
                          <div
                            className={`h-full rounded-full transition-[width] duration-200 ease-out ${barCls}`}
                            style={{ width: `${pct}%` }}
                          />
                        )}
                      </div>
                    )}

                    <div className={`text-[9.5px] leading-snug ${ui.textMuted}`}>
                      {catalogs.gaiaLoading
                        ? gp.loadedStars > 0
                          ? `현재 ${gp.loadedStars.toLocaleString()}개 수신됨 · 완료된 영역부터 성도에 표시됩니다.`
                          : isSupplemental && gp.minMag
                          ? `로컬 별목록(${gp.minMag.toFixed(2)}m)을 초과한 ~${gp.targetMag.toFixed(1)}m 별만 Gaia DR3에서 조회 중입니다.`
                          : `최대 ${gp.targetMag.toFixed(1)}등급 심층 별을 비동기 조회하고 있습니다.`
                        : isLocalCovered
                        ? gp.reason || `다운로드된 별목록을 내장별처럼 즉시 표시하며, 범위 초과 시 Gaia DR3로 자동 보완합니다.`
                        : gp.status === 'loaded'
                        ? gp.errorMessage
                          ? `${gp.errorMessage} · 성도에서 별을 클릭해 세부 정보를 확인하세요.`
                          : isSupplemental && gp.minMag
                          ? `로컬(≤${gp.minMag.toFixed(2)}m) + Gaia 보완(~${gp.targetMag.toFixed(1)}m) 반영됨`
                          : `≤${gp.targetMag.toFixed(1)}m 반영됨 · 성도의 별을 클릭하면 Gaia DR3 세부 정보가 열립니다.`
                        : gp.status === 'error'
                        ? gp.errorMessage || '서버 응답이 지연되어 로컬·Hipparcos 성표를 유지 중입니다.'
                        : gp.reason || `시야각 ${GAIA_LIVE_MAX_FSZ}° 이하로 확대 시 자동 로딩됩니다.`}
                    </div>
                  </div>
                );
              })()}

              <label className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer">
                <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                  <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                  <span>오프라인 배경 성야 보강</span>
                </span>
                <input
                  type="checkbox"
                  checked={layers.showFieldStars}
                  onChange={(e) =>
                    onChangeLayers((p) => ({ ...p, showFieldStars: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                />
              </label>

              {!layers.enableGaiaLive && (
                <p className={`pt-0.5 text-[10px] tracking-[-0.04em] leading-snug ${ui.textMuted}`}>
                  시야각 10° 이하에서 파인더 타일 캐싱 및 고배율 Gaia DR3 심층 별(최대 20.0m)이 자동 로딩됩니다.
                </p>
              )}
              </div>
              )}
            </div>

            {/* 2.5. 이중성 · 다중성 (WDS Double & Multiple Stars) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <button
                type="button"
                onClick={() => toggleSection('layers_doubles')}
                aria-expanded={isSectionOpen('layers_doubles')}
                className={`w-full flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${sectionHeaderCls(
                  isSectionOpen('layers_doubles')
                )}`}
              >
                <span className={`flex items-center gap-1 font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('layers_doubles')
                    )} ${isSectionOpen('layers_doubles') ? '' : '-rotate-90'}`}
                  />
                  <span>이중성 · 다중성 (WDS)</span>
                </span>
                <span className={`font-mono text-[9.5px] tracking-[-0.05em] tabular-nums whitespace-nowrap shrink-0 ${ui.textMuted}`}>
                  {catalogs.doubleStarsLoaded
                    ? `${catalogs.doubleStars.length.toLocaleString()}계`
                    : '로딩 중...'}
                </span>
              </button>

              {isSectionOpen('layers_doubles') && (
              <div className={`space-y-1.5 ${sectionBodyCls}`}>

              <div className="flex items-center justify-between gap-1.5 py-0.5">
                <label
                  htmlFor="layers-chk-double-stars"
                  className="flex-1 min-w-0 cursor-pointer"
                >
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>이중성 · 다중성 표기</span>
                  </span>
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <ColorCirclePopover
                    theme={theme}
                    targetName="이중성 · 다중성"
                    currentHex={layers.doubleStarColor || ''}
                    defaultHex={chartPalette.doubleStarStroke}
                    onPick={(hex) =>
                      onChangeLayers((p) => ({
                        ...p,
                        doubleStarColor: hex,
                        ...(hex ? { showDoubleStars: true } : {}),
                      }))
                    }
                  />
                  <input
                    id="layers-chk-double-stars"
                    type="checkbox"
                    checked={layers.showDoubleStars}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onChangeLayers((p) => ({
                        ...p,
                        showDoubleStars: checked,
                        ...(checked ? { showDoublePairs: true, showMultipleStars: true } : {}),
                      }));
                    }}
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                  />
                </div>
              </div>

              {layers.showDoubleStars && (
                <div className="space-y-2 pt-0.5">

                  <div className="pl-2 pb-0.5 grid grid-cols-2 gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-1 text-[9.5px]">
                        <span
                          className={`whitespace-nowrap tracking-[-0.05em] truncate ${ui.textMuted}`}
                          title="이중성·다중성 표시 밀도 (시야각·등급 기준)"
                        >
                          표시 밀도
                        </span>
                        <span className={`font-mono tabular-nums shrink-0 ${ui.textSecondary}`}>
                          {layers.doubleStarDensityPct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={layers.doubleStarDensityPct}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            doubleStarDensityPct: Number(e.target.value),
                          }))
                        }
                        title={`이중성·다중성 표시 밀도: ${layers.doubleStarDensityPct}% (시야각·등급 기준)`}
                        aria-label="이중성 다중성 표시 밀도"
                        className="w-full h-1 accent-cyan-500 cursor-pointer"
                      />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-1 text-[9.5px]">
                        <span
                          className={`whitespace-nowrap tracking-[-0.05em] truncate ${ui.textMuted}`}
                          title="이중성 심볼 진하기"
                        >
                          진하기
                        </span>
                        <span className={`font-mono tabular-nums shrink-0 ${ui.textSecondary}`}>
                          {Math.round((layers.doubleStarSymbolOpacity ?? 1) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        value={layers.doubleStarSymbolOpacity ?? 1}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            doubleStarSymbolOpacity: Number(e.target.value),
                          }))
                        }
                        title={`이중성 심볼 진하기: ${Math.round((layers.doubleStarSymbolOpacity ?? 1) * 100)}%`}
                        aria-label="이중성 다중성 심볼 진하기"
                        className="w-full h-1 accent-cyan-500 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] pl-2">
                      <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                        최소 이격각 (ρ)
                      </span>
                      <span className={`font-mono tabular-nums ${ui.textSecondary}`}>
                        {layers.doubleStarMinSepArcsec === 0
                          ? '전체 (≥0.4″)'
                          : `≥ ${layers.doubleStarMinSepArcsec}″`}
                      </span>
                    </div>
                    <div className="grid grid-cols-6 gap-0.5">
                      {(
                        [
                          [0, '전체'],
                          [1, '1″+'],
                          [5, '5″+'],
                          [10, '10″+'],
                          [20, '20″+'],
                          [30, '30″+'],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            onChangeLayers((p) => ({ ...p, doubleStarMinSepArcsec: val }))
                          }
                          className={`py-1 px-0.5 border text-[9px] font-mono tracking-[-0.06em] font-medium whitespace-nowrap shrink-0 ${
                            layers.doubleStarMinSepArcsec === val ? ui.buttonActive : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer">
                    <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                      <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                      <span>이중성 · 다중성 이름</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={layers.showDoubleStarLabels}
                      onChange={(e) =>
                        onChangeLayers((p) => ({ ...p, showDoubleStarLabels: e.target.checked }))
                      }
                      className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                    />
                  </label>

                  {layers.showDoubleStarLabels && (
                    <div className="pl-2 pb-0.5 grid grid-cols-2 gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center justify-between gap-1 text-[9.5px]">
                          <span
                            className={`whitespace-nowrap tracking-[-0.05em] truncate ${ui.textMuted}`}
                            title="이중성 이름 표시 밀도 (시야각·등급 기준)"
                          >
                            표시 밀도
                          </span>
                          <span className={`font-mono tabular-nums shrink-0 ${ui.textSecondary}`}>
                            {layers.doubleStarLabelDensityPct}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={layers.doubleStarLabelDensityPct}
                          onChange={(e) =>
                            onChangeLayers((p) => ({
                              ...p,
                              doubleStarLabelDensityPct: Number(e.target.value),
                            }))
                          }
                          title={`이중성 이름 표시 밀도: ${layers.doubleStarLabelDensityPct}% (시야각·등급 기준)`}
                          aria-label="이중성 다중성 이름 밀도"
                          className="w-full h-1 accent-cyan-500 cursor-pointer"
                        />
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center justify-between gap-1 text-[9.5px]">
                          <span
                            className={`whitespace-nowrap tracking-[-0.05em] truncate ${ui.textMuted}`}
                            title="이중성 이름 진하기"
                          >
                            진하기
                          </span>
                          <span className={`font-mono tabular-nums shrink-0 ${ui.textSecondary}`}>
                            {Math.round((layers.doubleStarLabelOpacity ?? 1) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.05}
                          value={layers.doubleStarLabelOpacity ?? 1}
                          onChange={(e) =>
                            onChangeLayers((p) => ({
                              ...p,
                              doubleStarLabelOpacity: Number(e.target.value),
                            }))
                          }
                          title={`이중성 이름 진하기: ${Math.round((layers.doubleStarLabelOpacity ?? 1) * 100)}%`}
                          aria-label="이중성 다중성 이름 진하기"
                          className="w-full h-1 accent-cyan-500 cursor-pointer"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <p className={`pt-0.5 text-[10px] tracking-[-0.04em] leading-snug ${ui.textMuted}`}>
                고배율 확대 시 WDS 실측 이격각(ρ)·방위각(PA) 위치에 동반성이 분리 표기됩니다.
              </p>
              </div>
              )}
            </div>

            {/* 3. 심우주 천체 & 은하수 (Deep Sky & Milky Way) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <button
                type="button"
                onClick={() => toggleSection('layers_dso')}
                aria-expanded={isSectionOpen('layers_dso')}
                className={`w-full flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${sectionHeaderCls(
                  isSectionOpen('layers_dso')
                )}`}
              >
                <span className={`flex items-center gap-1 font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('layers_dso')
                    )} ${isSectionOpen('layers_dso') ? '' : '-rotate-90'}`}
                  />
                  <span>심우주 천체 & 은하수</span>
                </span>
                <span className={`font-mono text-[9.5px] tracking-[-0.05em] tabular-nums whitespace-nowrap shrink-0 ${ui.textMuted}`}>
                  {(
                    catalogs.dsosBright.length +
                    catalogs.dsosDeep.length +
                    catalogs.darkNebulae.length +
                    catalogs.dsosExtra.length +
                    catalogs.dsosGalaxies.length
                  ).toLocaleString()}{' '}
                  DSO
                </span>
              </button>

              {isSectionOpen('layers_dso') && (() => {
                const dsoSubs: { key: DsoType; label: string }[] = [
                  { key: 'GX', label: '은하' },
                  { key: 'OC', label: '산개성단' },
                  { key: 'GC', label: '구상성단' },
                  { key: 'DN', label: '발광·반사성운' },
                  { key: 'DARK', label: '암흑성운' },
                  { key: 'PN', label: '행성상성운' },
                  { key: 'SNR', label: '초신성 잔해' },
                  { key: 'AST', label: '성협·성군' },
                ];
                const enabledDsoCount = layers.showDso
                  ? dsoSubs.filter((s) => layers.dsoCategories?.[s.key] ?? true).length
                  : 0;
                const allDsoSelected = enabledDsoCount === dsoSubs.length;
                const partialDsoSelected = enabledDsoCount > 0 && enabledDsoCount < dsoSubs.length;

                return (
              <div className={`space-y-1 ${sectionBodyCls}`}>
                <div className="flex items-center justify-between gap-1.5 py-0.5">
                  <label
                    htmlFor="layers-chk-dso"
                    className="flex-1 min-w-0 cursor-pointer"
                  >
                    <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                      <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                      <span>심우주 천체 (DSO)</span>
                      {partialDsoSelected && (
                        <span className={`font-mono text-[9px] tabular-nums ${ui.accentText}`}>
                          ({enabledDsoCount}/{dsoSubs.length})
                        </span>
                      )}
                    </span>
                  </label>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <ColorCirclePopover
                      theme={theme}
                      targetName="심우주 천체 (DSO)"
                      currentHex={layers.dsoColor || ''}
                      defaultHex={chartPalette.dsoPrimaryHex}
                      onPick={(hex) =>
                        onChangeLayers((p) => {
                          if (!hex) return { ...p, dsoColor: hex };
                          const anyCatOn = dsoSubs.some((s) => p.dsoCategories?.[s.key] ?? true);
                          return {
                            ...p,
                            dsoColor: hex,
                            showDso: true,
                            showDsoLabels: true,
                            ...(anyCatOn
                              ? {}
                              : {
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
                                }),
                          };
                        })
                      }
                    />
                    <input
                      id="layers-chk-dso"
                      ref={(el) => {
                        if (el) el.indeterminate = partialDsoSelected;
                      }}
                      type="checkbox"
                      checked={allDsoSelected}
                      onChange={() => {
                        const nextAll = !allDsoSelected;
                        onChangeLayers((p) => ({
                          ...p,
                          showDso: nextAll,
                          showDsoLabels: nextAll,
                          dsoCategories: {
                            GX: nextAll,
                            OC: nextAll,
                            GC: nextAll,
                            DN: nextAll,
                            DARK: nextAll,
                            PN: nextAll,
                            SNR: nextAll,
                            AST: nextAll,
                          },
                        }));
                      }}
                      className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                    />
                  </div>
                </div>

                <div className={`ml-1.5 pl-2.5 border-l ${ui.divider} grid grid-cols-2 gap-x-2.5 gap-y-1 py-0.5`}>
                  {dsoSubs.map((sub) => {
                    const subChecked = layers.showDso && (layers.dsoCategories?.[sub.key] ?? true);
                    return (
                      <label
                        key={sub.key}
                        className="flex items-center justify-between gap-1 cursor-pointer text-[10.5px]"
                      >
                        <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                          {sub.label}
                        </span>
                        <input
                          type="checkbox"
                          checked={subChecked}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            onChangeLayers((p) => {
                              const baseOn = p.showDso;
                              const nextCats: Record<DsoType, boolean> = {
                                GX: baseOn ? (p.dsoCategories?.GX ?? true) : false,
                                OC: baseOn ? (p.dsoCategories?.OC ?? true) : false,
                                GC: baseOn ? (p.dsoCategories?.GC ?? true) : false,
                                DN: baseOn ? (p.dsoCategories?.DN ?? true) : false,
                                DARK: baseOn ? (p.dsoCategories?.DARK ?? true) : false,
                                PN: baseOn ? (p.dsoCategories?.PN ?? true) : false,
                                SNR: baseOn ? (p.dsoCategories?.SNR ?? true) : false,
                                AST: baseOn ? (p.dsoCategories?.AST ?? true) : false,
                                [sub.key]: checked,
                              };
                              const anyOn = Object.values(nextCats).some(Boolean);
                              return {
                                ...p,
                                dsoCategories: nextCats,
                                showDso: anyOn,
                                showDsoLabels: anyOn,
                              };
                            });
                          }}
                          className="w-3 h-3 shrink-0 accent-cyan-500 cursor-pointer"
                        />
                      </label>
                    );
                  })}
                </div>

                <div className="pl-2 pt-0.5 pb-1 grid grid-cols-2 gap-2">
                  <div
                    className={`min-w-0 space-y-0.5 transition-opacity ${
                      layers.showDso ? '' : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[9.5px]">
                      <span
                        className={`whitespace-nowrap tracking-[-0.05em] truncate ${ui.textMuted}`}
                        title="DSO 심볼 및 이름 표시 밀도 (시야각·등급 기준)"
                      >
                        표시 밀도
                      </span>
                      <span className={`font-mono tabular-nums shrink-0 ${ui.textSecondary}`}>
                        {layers.dsoSymbolDensityPct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      disabled={!layers.showDso}
                      value={layers.dsoSymbolDensityPct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onChangeLayers((p) => ({
                          ...p,
                          dsoSymbolDensityPct: val,
                          dsoLabelDensityPct: val,
                        }));
                      }}
                      title={`DSO 심볼 및 이름 표시 밀도: ${layers.dsoSymbolDensityPct}% (시야각·등급 기준)`}
                      aria-label="심우주 천체 심볼 및 이름 시각화 비율"
                      className={`w-full h-1 accent-cyan-500 ${
                        layers.showDso ? 'cursor-pointer' : 'cursor-not-allowed'
                      }`}
                    />
                  </div>

                  <div
                    className={`min-w-0 space-y-0.5 transition-opacity ${
                      layers.showDso ? '' : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[9.5px]">
                      <span
                        className={`whitespace-nowrap tracking-[-0.05em] truncate ${ui.textMuted}`}
                        title="DSO 심볼 및 이름 진하기"
                      >
                        진하기
                      </span>
                      <span className={`font-mono tabular-nums shrink-0 ${ui.textSecondary}`}>
                        {Math.round(layers.dsoSymbolOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      disabled={!layers.showDso}
                      value={layers.dsoSymbolOpacity}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onChangeLayers((p) => ({
                          ...p,
                          dsoSymbolOpacity: val,
                          dsoLabelOpacity: val,
                        }));
                      }}
                      title={`DSO 심볼 및 이름 진하기: ${Math.round(layers.dsoSymbolOpacity * 100)}%`}
                      aria-label="심우주 천체 심볼 및 이름 진하기"
                      className={`w-full h-1 accent-cyan-500 ${
                        layers.showDso ? 'cursor-pointer' : 'cursor-not-allowed'
                      }`}
                    />
                  </div>
                </div>

                {/* 알려진 심우주 천체 (심우주 천체 비활성화 시에도 독립 표시) */}
                <div
                  className={`my-1.5 px-2 py-1.5 border space-y-1.5 ${ui.border}`}
                  style={{ borderRadius: '5px' }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}
                    >
                      알려진 심우주 천체
                    </span>
                    <span
                      className={`text-[9px] tracking-[-0.05em] whitespace-nowrap ${ui.textMuted}`}
                    >
                      DSO 무관 · 전체 표시
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1 py-0.5">
                    <label
                      htmlFor="layers-chk-messier"
                      className="cursor-pointer shrink-0"
                    >
                      <span className={`flex items-center gap-1 text-[10px] whitespace-nowrap tracking-[-0.06em] ${ui.textSecondary}`}>
                        <span aria-hidden="true" className="text-[12px] leading-none opacity-80 shrink-0">•</span>
                        <span>메시에 천체 (M1–M110)</span>
                      </span>
                    </label>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      disabled={!layers.showMessierCatalog}
                      value={layers.messierLabelOpacity ?? layers.dsoLabelOpacity ?? 1}
                      onChange={(e) =>
                        onChangeLayers((p) => ({
                          ...p,
                          messierLabelOpacity: Number(e.target.value),
                        }))
                      }
                      title={`메시에 천체 진하기 (심볼·라벨): ${Math.round(
                        (layers.messierLabelOpacity ?? layers.dsoLabelOpacity ?? 1) * 100
                      )}%`}
                      aria-label="메시에 천체 진하기"
                      className="flex-1 min-w-[32px] max-w-[78px] h-1 accent-cyan-500 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ColorCirclePopover
                        theme={theme}
                        targetName="메시에 천체"
                        currentHex={layers.messierColor || ''}
                        defaultHex={chartPalette.dsoPrimaryHex}
                        onPick={(hex) =>
                          onChangeLayers((p) => ({
                            ...p,
                            messierColor: hex,
                            ...(hex ? { showMessierCatalog: true } : {}),
                          }))
                        }
                      />
                      <input
                        id="layers-chk-messier"
                        type="checkbox"
                        checked={layers.showMessierCatalog}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            showMessierCatalog: e.target.checked,
                          }))
                        }
                        className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className={`pt-1 border-t ${ui.divider}`}>
                    <div className="flex items-center justify-between gap-1 py-0.5">
                      <label
                        htmlFor="layers-chk-caldwell"
                        className="cursor-pointer shrink-0"
                      >
                        <span className={`flex items-center gap-1 text-[10px] whitespace-nowrap tracking-[-0.06em] ${ui.textSecondary}`}>
                          <span aria-hidden="true" className="text-[12px] leading-none opacity-80 shrink-0">•</span>
                          <span>콜드웰 천체 (C1–C109)</span>
                        </span>
                      </label>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        disabled={!layers.showCaldwellCatalog}
                        value={layers.caldwellLabelOpacity ?? layers.dsoLabelOpacity ?? 1}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            caldwellLabelOpacity: Number(e.target.value),
                          }))
                        }
                        title={`콜드웰 천체 진하기 (심볼·라벨): ${Math.round(
                          (layers.caldwellLabelOpacity ?? layers.dsoLabelOpacity ?? 1) * 100
                        )}%`}
                        aria-label="콜드웰 천체 진하기"
                        className="flex-1 min-w-[32px] max-w-[78px] h-1 accent-cyan-500 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <ColorCirclePopover
                          theme={theme}
                          targetName="콜드웰 천체"
                          currentHex={layers.caldwellColor || ''}
                          defaultHex={chartPalette.dsoPrimaryHex}
                          onPick={(hex) =>
                            onChangeLayers((p) => ({
                              ...p,
                              caldwellColor: hex,
                              ...(hex ? { showCaldwellCatalog: true } : {}),
                            }))
                          }
                        />
                        <input
                          id="layers-chk-caldwell"
                          type="checkbox"
                          checked={layers.showCaldwellCatalog}
                          onChange={(e) =>
                            onChangeLayers((p) => ({
                              ...p,
                              showCaldwellCatalog: e.target.checked,
                            }))
                          }
                          className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  <div className={`pt-1 border-t ${ui.divider}`}>
                    <div className="flex items-center justify-between gap-1 py-0.5">
                      <label
                        htmlFor="layers-chk-ngcic"
                        className="cursor-pointer shrink-0"
                        title="잘 알려지고 밝아 쌍안경·소구경 망원경으로 관측하기 쉬운 대표 NGC/IC 천체만 선별 표시합니다"
                      >
                        <span className={`flex items-center gap-1 text-[10px] whitespace-nowrap tracking-[-0.06em] ${ui.textSecondary}`}>
                          <span aria-hidden="true" className="text-[12px] leading-none opacity-80 shrink-0">•</span>
                          <span>NGC/IC 천체 (주요 대상)</span>
                        </span>
                      </label>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        disabled={!layers.showNgcIcCatalog}
                        value={layers.ngcIcLabelOpacity ?? layers.dsoLabelOpacity ?? 1}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            ngcIcLabelOpacity: Number(e.target.value),
                          }))
                        }
                        title={`NGC/IC 대표 천체 진하기 (심볼·라벨): ${Math.round(
                          (layers.ngcIcLabelOpacity ?? layers.dsoLabelOpacity ?? 1) * 100
                        )}%`}
                        aria-label="NGC/IC 대표 천체 진하기"
                        className="flex-1 min-w-[32px] max-w-[78px] h-1 accent-cyan-500 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <ColorCirclePopover
                          theme={theme}
                          targetName="NGC/IC 천체"
                          currentHex={layers.ngcIcColor || ''}
                          defaultHex={chartPalette.dsoPrimaryHex}
                          onPick={(hex) =>
                            onChangeLayers((p) => ({
                              ...p,
                              ngcIcColor: hex,
                              ...(hex ? { showNgcIcCatalog: true } : {}),
                            }))
                          }
                        />
                        <input
                          id="layers-chk-ngcic"
                          type="checkbox"
                          checked={layers.showNgcIcCatalog}
                          onChange={(e) =>
                            onChangeLayers((p) => ({
                              ...p,
                              showNgcIcCatalog: e.target.checked,
                            }))
                          }
                          className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <label
                  className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer"
                  title="최신 관측 가능한 초신성 심볼과 이름 라벨을 성도에 표시합니다 (DSO 심볼 진하기·이름 라벨 연동)"
                >
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] min-w-0 ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>초신성 대상 표시</span>
                    {catalogs.supernovae.length > 0 && (
                      <span className={`text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
                        ({catalogs.supernovae.length})
                      </span>
                    )}
                  </span>
                  <input
                    type="checkbox"
                    checked={layers.showSupernovae ?? true}
                    onChange={(e) =>
                      onChangeLayers((p) => ({ ...p, showSupernovae: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer">
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>성운 다단계 등고선 (Contours)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={layers.showNebulaContours}
                    onChange={(e) =>
                      onChangeLayers((p) => ({ ...p, showNebulaContours: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer">
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>은하수 대역 (Galactic Plane)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={layers.showMilkyWay}
                    onChange={(e) =>
                      onChangeLayers((p) => ({ ...p, showMilkyWay: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                  />
                </label>
              </div>
                );
              })()}
            </div>

            {/* 4. 좌표 그리드 & 기준선 (Grids & Reference Lines) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <button
                type="button"
                onClick={() => toggleSection('layers_grids')}
                aria-expanded={isSectionOpen('layers_grids')}
                className={`w-full flex items-center gap-1 px-2 py-1.5 rounded-md border text-left font-semibold whitespace-nowrap tracking-[-0.05em] transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                  isSectionOpen('layers_grids')
                )}`}
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                    isSectionOpen('layers_grids')
                  )} ${isSectionOpen('layers_grids') ? '' : '-rotate-90'}`}
                />
                <span>좌표 그리드 & 기준선</span>
              </button>
              {isSectionOpen('layers_grids') && (
              <div className={`space-y-1.5 ${sectionBodyCls}`}>
              <div className="flex items-center justify-between gap-1.5 py-0.5">
                <label
                  htmlFor="layers-chk-grid-eq"
                  className="flex-1 min-w-0 cursor-pointer"
                >
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>적도 좌표 그리드 (RA/Dec)</span>
                  </span>
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <ColorCirclePopover
                    theme={theme}
                    targetName="적도 좌표 그리드"
                    currentHex={layers.gridEqColor || ''}
                    defaultHex={chartPalette.gridEqHex}
                    onPick={(hex) =>
                      onChangeLayers((p) => ({
                        ...p,
                        gridEqColor: hex,
                        ...(hex ? { showGridEq: true } : {}),
                      }))
                    }
                  />
                  <input
                    id="layers-chk-grid-eq"
                    type="checkbox"
                    checked={Boolean(layers.showGridEq)}
                    onChange={(e) =>
                      onChangeLayers((p) => ({ ...p, showGridEq: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5 py-0.5">
                <label
                  htmlFor="layers-chk-grid-altaz"
                  className="flex-1 min-w-0 cursor-pointer"
                >
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>지평 좌표 그리드 (Alt/Az)</span>
                  </span>
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <ColorCirclePopover
                    theme={theme}
                    targetName="지평 좌표 그리드"
                    currentHex={layers.gridAltAzColor || ''}
                    defaultHex={chartPalette.gridAltAzHex}
                    onPick={(hex) =>
                      onChangeLayers((p) => ({
                        ...p,
                        gridAltAzColor: hex,
                        ...(hex ? { showGridAltAz: true } : {}),
                      }))
                    }
                  />
                  <input
                    id="layers-chk-grid-altaz"
                    type="checkbox"
                    checked={Boolean(layers.showGridAltAz)}
                    onChange={(e) =>
                      onChangeLayers((p) => ({ ...p, showGridAltAz: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer">
                <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                  <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                  <span>그리드 숫자 표시 (적경·적위·방위·고도)</span>
                </span>
                <input
                  type="checkbox"
                  checked={layers.showGridLabels !== false}
                  onChange={(e) =>
                    onChangeLayers((p) => ({ ...p, showGridLabels: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                />
              </label>
              {(() => {
                const anyGridActive = layers.showGridEq || layers.showGridAltAz;
                const gridLabelsActive = anyGridActive && layers.showGridLabels !== false;
                const labelYPct = Math.round(layers.gridLabelYPercent ?? 80);
                const labelXPct = Math.round(layers.gridLabelXPercent ?? 20);
                const isCustomPos = labelYPct !== 80 || labelXPct !== 20;
                return (
                  <div
                    className={`pl-2 pt-0.5 pb-1 space-y-2 transition-opacity ${
                      anyGridActive ? '' : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <div
                      className={`rounded-md border p-2 space-y-1.5 transition-opacity ${ui.panelMuted} ${ui.border} ${
                        gridLabelsActive ? '' : 'opacity-45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[10px] font-semibold whitespace-nowrap tracking-[-0.04em] ${ui.textPrimary}`}
                        >
                          그리드 좌표 숫자 위치 설정
                        </span>
                        <button
                          type="button"
                          disabled={!gridLabelsActive || !isCustomPos}
                          onClick={() =>
                            onChangeLayers((p) => ({
                              ...p,
                              gridLabelYPercent: 80,
                              gridLabelXPercent: 20,
                            }))
                          }
                          title="기준 위치로 되돌리기 (가로 위 80% · 세로 좌 20%)"
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-mono tabular-nums transition-colors ${
                            gridLabelsActive && isCustomPos
                              ? `${ui.buttonIdle} cursor-pointer`
                              : `${ui.border} ${ui.textMuted} opacity-50 cursor-default`
                          }`}
                        >
                          기본 80·20
                        </button>
                      </div>

                      {/* Mini viewport guide showing horizontal (top %) & vertical (left %) number lines */}
                      <div
                        aria-hidden="true"
                        className="relative w-full h-11 rounded border overflow-hidden select-none"
                        style={{
                          backgroundColor: 'var(--ui-bg-main)',
                          borderColor: 'var(--ui-border)',
                        }}
                      >
                        <div
                          className="absolute inset-x-0 border-t border-dashed"
                          style={{
                            top: `${labelYPct}%`,
                            borderColor: 'var(--ui-accent)',
                            opacity: 0.85,
                          }}
                        />
                        <div
                          className="absolute inset-y-0 border-l border-dashed"
                          style={{
                            left: `${labelXPct}%`,
                            borderColor: 'var(--ui-accent)',
                            opacity: 0.85,
                          }}
                        />
                        <div
                          className="absolute w-1.5 h-1.5 rounded-full -translate-x-1/2 -translate-y-1/2"
                          style={{
                            left: `${labelXPct}%`,
                            top: `${labelYPct}%`,
                            backgroundColor: 'var(--ui-accent)',
                          }}
                        />
                        <span
                          className="absolute top-0.5 left-1 text-[8px] font-mono opacity-65"
                          style={{ color: 'var(--ui-text-muted)' }}
                        >
                          좌상단 0%
                        </span>
                        <span
                          className="absolute bottom-0.5 right-1 text-[8px] font-mono tabular-nums"
                          style={{ color: 'var(--ui-accent-text)' }}
                        >
                          가로 {labelYPct}% · 세로 {labelXPct}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span
                              title="가로 줄 위치 (적경·방위 / 위에서)"
                              className={`whitespace-nowrap tracking-[-0.05em] truncate ${ui.textMuted}`}
                            >
                              가로줄 위치
                            </span>
                            <span className={`font-mono tabular-nums shrink-0 ${ui.textSecondary}`}>
                              {labelYPct}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={5}
                            max={95}
                            step={1}
                            disabled={!gridLabelsActive}
                            value={labelYPct}
                            onChange={(e) =>
                              onChangeLayers((p) => ({
                                ...p,
                                gridLabelYPercent: Number(e.target.value),
                              }))
                            }
                            aria-label="그리드 가로 숫자 줄 위치 (위에서 %)"
                            className={`w-full h-1.5 [accent-color:var(--ui-accent)] ${
                              gridLabelsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                            }`}
                          />
                        </div>

                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span
                              title="세로 줄 위치 (적위·고도 / 왼쪽에서)"
                              className={`whitespace-nowrap tracking-[-0.05em] truncate ${ui.textMuted}`}
                            >
                              세로줄 위치
                            </span>
                            <span className={`font-mono tabular-nums shrink-0 ${ui.textSecondary}`}>
                              {labelXPct}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={5}
                            max={95}
                            step={1}
                            disabled={!gridLabelsActive}
                            value={labelXPct}
                            onChange={(e) =>
                              onChangeLayers((p) => ({
                                ...p,
                                gridLabelXPercent: Number(e.target.value),
                              }))
                            }
                            aria-label="그리드 세로 숫자 줄 위치 (왼쪽에서 %)"
                            className={`w-full h-1.5 [accent-color:var(--ui-accent)] ${
                              gridLabelsActive ? 'cursor-pointer' : 'cursor-not-allowed'
                            }`}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                            선 굵기
                          </span>
                          <span className={`font-mono tabular-nums ${ui.textSecondary}`}>
                            {layers.gridLineWidth.toFixed(1)}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={2.5}
                          step={0.1}
                          disabled={!anyGridActive}
                          value={layers.gridLineWidth}
                          onChange={(e) =>
                            onChangeLayers((p) => ({
                              ...p,
                              gridLineWidth: Number(e.target.value),
                            }))
                          }
                          aria-label="좌표 그리드 선 굵기"
                          className={`w-full h-1.5 [accent-color:var(--ui-accent)] ${
                            anyGridActive ? 'cursor-pointer' : 'cursor-not-allowed'
                          }`}
                        />
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                            선 진하기
                          </span>
                          <span className={`font-mono tabular-nums ${ui.textSecondary}`}>
                            {Math.round((layers.gridLineOpacity ?? 0.35) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.05}
                          disabled={!anyGridActive}
                          value={layers.gridLineOpacity ?? 0.35}
                          onChange={(e) =>
                            onChangeLayers((p) => ({
                              ...p,
                              gridLineOpacity: Number(e.target.value),
                            }))
                          }
                          aria-label="좌표 그리드 선 진하기"
                          className={`w-full h-1.5 [accent-color:var(--ui-accent)] ${
                            anyGridActive ? 'cursor-pointer' : 'cursor-not-allowed'
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}
              {(
                [
                  ['showHorizon', '관측지 지평선 및 방위'],
                  ['showEcliptic', '황도선 (Ecliptic)'],
                  ['showLunarOrbit', '백도선 (Lunar Orbit)'],
                  ['showCelestialPoles', '천구의 북극·남극 십자 (NCP/SCP)'],
                ] as [keyof LayerSettings, string][]
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer"
                >
                  <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                    <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                    <span>{label}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(layers[key])}
                    onChange={(e) =>
                      onChangeLayers((p) => ({ ...p, [key]: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                  />
                </label>
              ))}
              </div>
              )}
            </div>

            {/* 5. 실사 배경 서베이 (Aladin Lite v3 HiPS) */}
            {(() => {
              const viewCenterAltDeg =
                view.coordSystem === 'horizontal'
                  ? view.dec
                  : equatorialToHorizontal(view.ra * 15, view.dec, lstDeg, observer.lat).altDeg;
              const magLinkedEval = evaluateMagLinkedHips({
                baseOpacity: hips.opacity,
                fszDeg: view.fsz,
                magOffset: layers.magOffset,
                bortleEnabled: Boolean(observer.bortleEnabled),
                bortleClass: observer.bortleClass ?? 4,
                twilightEnabled: Boolean(layers.showDayNightTwilight),
                sunAltDeg: solarSkyPhase.altDeg,
                extinctionEnabled: Boolean(layers.showAtmosphericExtinction),
                extinctionCoeff: layers.extinctionCoeff ?? 0.25,
                viewCenterAltDeg,
              });
              const currentMagLimit = magLinkedEval.effectiveMagLimit;
              const isMagLinked = Boolean(hips.linkToMagLimit);
              const linkedOpacity = isMagLinked ? magLinkedEval.effectiveOpacity : hips.opacity;
              const linkedPct = Math.round(linkedOpacity * 100);
              const linkedFactors = [
                observer.bortleEnabled
                  ? `보틀 ${clampBortleClass(observer.bortleClass ?? 4)}등급`
                  : null,
                layers.showDayNightTwilight ? solarSkyPhase.label : null,
                layers.showAtmosphericExtinction
                  ? `대기소광 ${Math.round(viewCenterAltDeg)}°`
                  : null,
              ].filter((v): v is string => Boolean(v));

              return (
                <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
                  <div
                    className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border transition-colors ${sectionHeaderCls(
                      isSectionOpen('layers_hips')
                    )}`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSection('layers_hips')}
                      aria-expanded={isSectionOpen('layers_hips')}
                      className={`flex-1 flex items-center gap-1 min-w-0 text-left font-semibold whitespace-nowrap tracking-[-0.05em] cursor-pointer ${ui.textPrimary}`}
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                          isSectionOpen('layers_hips')
                        )} ${isSectionOpen('layers_hips') ? '' : '-rotate-90'}`}
                      />
                      <Image className="w-3.5 h-3.5 shrink-0" />
                      <span>하이브리드 실사 배경 (HiPS)</span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {hips.enabled && isMagLinked && (
                        <span
                          className={`font-mono text-[9.5px] tracking-[-0.04em] tabular-nums whitespace-nowrap ${ui.accentText}`}
                        >
                          {linkedPct}%
                        </span>
                      )}
                      <input
                        type="checkbox"
                        checked={hips.enabled}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          onChangeHips((p) => ({ ...p, enabled: checked }));
                          if (checked) openSection('layers_hips');
                        }}
                        aria-label="하이브리드 실사 배경 활성화"
                        className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                      />
                    </div>
                  </div>

                  {isSectionOpen('layers_hips') && (
                    <div className={`space-y-2 ${sectionBodyCls}`}>
                      {hips.enabled && (
                        <div className="space-y-2 pt-0.5">
                          <div className="grid grid-cols-3 gap-1">
                            {HIPS_SURVEY_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onChangeHips((p) => ({ ...p, survey: opt.id }))}
                                className={`py-1.5 px-0.5 border text-[9.5px] tracking-[-0.06em] font-medium whitespace-nowrap shrink-0 ${
                                  hips.survey === opt.id ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '4px' }}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          <div>
                            <div className="flex justify-between mb-1">
                              <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                                {isMagLinked ? '최대 불투명도' : '실사 배경 불투명도'}
                              </span>
                              <span className="font-mono tabular-nums whitespace-nowrap">
                                {Math.round(hips.opacity * 100)}%
                                {isMagLinked && (
                                  <span className={`ml-1 text-[9.5px] ${ui.accentText}`}>
                                    (적용 {linkedPct}%)
                                  </span>
                                )}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.1}
                              max={1.0}
                              step={0.05}
                              value={hips.opacity}
                              onChange={(e) =>
                                onChangeHips((p) => ({ ...p, opacity: Number(e.target.value) }))
                              }
                              className="w-full accent-cyan-500"
                            />
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onChangeHips((p) => {
                            const nextLinked = !p.linkToMagLimit;
                            return {
                              ...p,
                              enabled: nextLinked ? true : p.enabled,
                              linkToMagLimit: nextLinked,
                            };
                          })
                        }
                        aria-pressed={isMagLinked}
                        className={`w-full py-1.5 px-2 border text-[10px] tracking-[-0.04em] font-medium flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                          isMagLinked ? ui.buttonActive : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '5px' }}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <Link2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="whitespace-nowrap">한계등급 연동</span>
                        </span>
                        <span className="font-mono text-[9.5px] tabular-nums whitespace-nowrap shrink-0">
                          {isMagLinked
                            ? `ON · ${currentMagLimit.toFixed(1)}m → ${linkedPct}%`
                            : 'OFF'}
                        </span>
                      </button>

                      {isMagLinked && (
                        <div
                          className={`text-[9.5px] tracking-[-0.04em] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 px-0.5 ${ui.textMuted}`}
                        >
                          <span className={ui.accentText}>연동:</span>
                          <span>화각·한계등급</span>
                          {linkedFactors.map((label) => (
                            <span key={label}>· {label}</span>
                          ))}
                        </div>
                      )}

                      <p className={`text-[10px] tracking-[-0.04em] leading-snug ${ui.textMuted}`}>
                        {isMagLinked
                          ? '현재 시야각·한계등급과 보틀 등급, 낮·박명 효과, 대기 소광(고도) 상태에 맞춰 실사 배경 밝기·불투명도를 자동 조절합니다.'
                          : 'ESA 천구 실사 서베이(DSS2/2MASS/AllWISE)를 벡터 성도 아래 실시간 투영·정합합니다.'}
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 5.5. 대기 · 박명 효과 (Day/Night Twilight & Atmospheric Extinction) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <div
                className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border transition-colors ${sectionHeaderCls(
                  isSectionOpen('layers_extinction')
                )}`}
              >
                <button
                  type="button"
                  onClick={() => toggleSection('layers_extinction')}
                  aria-expanded={isSectionOpen('layers_extinction')}
                  className={`flex-1 flex items-center gap-1 min-w-0 text-left font-semibold whitespace-nowrap tracking-[-0.05em] cursor-pointer ${ui.textPrimary}`}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('layers_extinction')
                    )} ${isSectionOpen('layers_extinction') ? '' : '-rotate-90'}`}
                  />
                  <CloudFog className="w-3.5 h-3.5 shrink-0" />
                  <span>대기 · 박명 효과</span>
                </button>
                <label className="flex items-center gap-1.5 shrink-0 cursor-pointer">
                  <span className={`font-mono text-[9.5px] tracking-[-0.04em] whitespace-nowrap ${
                    layers.showDayNightTwilight || layers.showAtmosphericExtinction
                      ? ui.accentText
                      : ui.textMuted
                  }`}>
                    {solarSkyPhase.label}
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(
                      layers.showAtmosphericExtinction || layers.showDayNightTwilight
                    )}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onChangeLayers((p) => ({
                        ...p,
                        showDayNightTwilight: checked,
                        showAtmosphericExtinction: checked,
                      }));
                      if (checked) openSection('layers_extinction');
                    }}
                    aria-label="대기 소광 및 낮·밤 박명 효과 함께 활성화"
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                  />
                </label>
              </div>

              {isSectionOpen('layers_extinction') && (
              <div className={`space-y-2.5 ${sectionBodyCls}`}>
                {/* 낮과 밤 · 박명 효과 */}
                <div className="space-y-1">
                  <label className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer">
                    <span className={`flex items-center gap-1.5 font-medium whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}>
                      <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                      <span>낮 · 밤 박명 효과</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
                        태양 {solarSkyPhase.altDeg >= 0 ? '+' : ''}
                        {solarSkyPhase.altDeg.toFixed(1)}°
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(layers.showDayNightTwilight)}
                        onChange={(e) =>
                          onChangeLayers((p) => ({
                            ...p,
                            showDayNightTwilight: e.target.checked,
                          }))
                        }
                        aria-label="낮과 밤 박명 효과 활성화"
                        className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                      />
                    </span>
                  </label>
                  <p className={`text-[10px] tracking-[-0.04em] leading-snug ${ui.textMuted}`}>
                    태양 고도에 따라 낮의 푸른 하늘, 시민·항해·천문 박명의 노을빛과 밤하늘 전환 및 별·은하수 감광을 실시간 표현합니다.
                  </p>
                </div>

                {/* 대기 소광 효과 */}
                <div className={`pt-2 border-t space-y-1.5 ${ui.divider}`}>
                  <label className="flex items-center justify-between gap-1.5 py-0.5 cursor-pointer">
                    <span className={`flex items-center gap-1.5 font-medium whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}>
                      <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                      <span>대기 소광 효과</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(layers.showAtmosphericExtinction)}
                      onChange={(e) =>
                        onChangeLayers((p) => ({
                          ...p,
                          showAtmosphericExtinction: e.target.checked,
                        }))
                      }
                      aria-label="대기 소광 효과 활성화"
                      className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                    />
                  </label>

                  <div className="grid grid-cols-4 gap-1">
                    {EXTINCTION_PRESETS.map((preset) => {
                      const active = Math.abs((layers.extinctionCoeff ?? 0.25) - preset.k) < 0.01;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          title={preset.desc}
                          onClick={() =>
                            onChangeLayers((p) => ({
                              ...p,
                              showAtmosphericExtinction: true,
                              extinctionCoeff: preset.k,
                            }))
                          }
                          className={`py-1 px-0.5 border text-[9.5px] tracking-[-0.05em] font-medium whitespace-nowrap cursor-pointer ${
                            active && layers.showAtmosphericExtinction
                              ? ui.buttonActive
                              : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <div className="flex justify-between mb-1 text-[10px]">
                      <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                        소광 계수 (k)
                      </span>
                      <span className="font-mono tabular-nums whitespace-nowrap font-semibold">
                        {(layers.extinctionCoeff ?? 0.25).toFixed(2)} mag/airmass
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={0.8}
                      step={0.05}
                      value={layers.extinctionCoeff ?? 0.25}
                      onChange={(e) =>
                        onChangeLayers((p) => ({
                          ...p,
                          showAtmosphericExtinction: true,
                          extinctionCoeff: Number(e.target.value),
                        }))
                      }
                      aria-label="대기 소광 계수"
                      className="w-full accent-cyan-500 cursor-pointer"
                    />
                  </div>

                  <div
                    className={`px-2 py-1 rounded border text-[9.5px] font-mono tabular-nums flex items-center justify-between gap-1 ${ui.panelMuted}`}
                  >
                    <span className={ui.textMuted}>감광</span>
                    <span className={ui.textPrimary}>
                      30° +{computeAtmosphericExtinctionMag(30, layers.extinctionCoeff ?? 0.25).toFixed(2)}m · 10° +{computeAtmosphericExtinctionMag(10, layers.extinctionCoeff ?? 0.25).toFixed(2)}m · 5° +{computeAtmosphericExtinctionMag(5, layers.extinctionCoeff ?? 0.25).toFixed(2)}m
                    </span>
                  </div>

                  <p className={`text-[10px] tracking-[-0.04em] leading-snug ${ui.textMuted}`}>
                    지평선 근처의 두꺼운 대기를 지나는 천체의 밝기 감소(감광)와 적색화 현상을 고도에 따라 실시간 반영합니다.
                  </p>
                </div>
              </div>
              )}
            </div>

            {/* 6. 표시 설정 관리 (파일 저장 / 불러오기 / 자동 로컬 저장) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <div
                className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border transition-colors ${sectionHeaderCls(
                  isSectionOpen('layers_manage')
                )}`}
              >
                <button
                  type="button"
                  onClick={() => toggleSection('layers_manage')}
                  aria-expanded={isSectionOpen('layers_manage')}
                  className={`flex-1 flex items-center gap-1 min-w-0 text-left font-semibold whitespace-nowrap tracking-[-0.05em] cursor-pointer ${ui.textPrimary}`}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('layers_manage')
                    )} ${isSectionOpen('layers_manage') ? '' : '-rotate-90'}`}
                  />
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>표시 설정 관리</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetLayerSettings();
                    showLayerNotice('표시 설정을 기본값으로 복원했습니다.');
                  }}
                  title="표시 설정 기본값 복원"
                  className={`px-1.5 py-0.5 border text-[10px] tracking-[-0.04em] flex items-center gap-0.5 transition-colors whitespace-nowrap shrink-0 ${ui.buttonIdle}`}
                  style={{ borderRadius: '4px' }}
                >
                  <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                  <span>기본값</span>
                </button>
              </div>

              {isSectionOpen('layers_manage') && (
              <div className={`space-y-2 ${sectionBodyCls}`}>

              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    downloadLayerSettingsFile(layers, hips);
                    showLayerNotice('전체 표시 설정을 .json 파일로 저장했습니다.');
                  }}
                  className={`py-1.5 px-1.5 border text-[10px] tracking-[-0.04em] font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${ui.buttonSave}`}
                  style={{ borderRadius: '4px' }}
                >
                  <Download className="w-3 h-3 shrink-0" />
                  <span>파일 저장</span>
                </button>
                <button
                  type="button"
                  onClick={() => layerFileInputRef.current?.click()}
                  className={`py-1.5 px-1.5 border text-[10px] tracking-[-0.04em] font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${ui.buttonLoad}`}
                  style={{ borderRadius: '4px' }}
                >
                  <Upload className="w-3 h-3 shrink-0" />
                  <span>파일 불러오기</span>
                </button>
              </div>

              {layerStatusMsg && (
                <div className={`px-2 py-1 border rounded text-[10px] leading-snug ${cardIdleCls} ${ui.accentText}`}>
                  {layerStatusMsg}
                </div>
              )}

              <p className={`text-[10px] tracking-[-0.04em] leading-snug ${ui.textMuted}`}>
                변경한 모든 레이어·HiPS 세팅은 로컬에 자동 저장되어 다음 접속 시 복원됩니다.
              </p>
              </div>
              )}
            </div>
          </>
        )}

        {tab === 'optics' && (
          <>
            {/* Multi-select FOV Rings (시야 링 - 중복 표시 가능) */}
            <div className="space-y-1.5">
              {(() => {
                const activeRingCount =
                  Number(optics.showCrosshair) +
                  Number(optics.showTelrad) +
                  Number(optics.showFinder7x50) +
                  Number(optics.showEyepiece) +
                  Number(optics.showSensorBox);
                return (
                  <div
                    className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border transition-colors ${sectionHeaderCls(
                      isSectionOpen('optics_rings')
                    )}`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSection('optics_rings')}
                      aria-expanded={isSectionOpen('optics_rings')}
                      className={`flex-1 flex items-center gap-1 min-w-0 text-left font-semibold whitespace-nowrap tracking-[-0.05em] cursor-pointer ${ui.textPrimary}`}
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                          isSectionOpen('optics_rings')
                        )} ${isSectionOpen('optics_rings') ? '' : '-rotate-90'}`}
                      />
                      <span>시야 링 (중복 표시 가능)</span>
                    </button>
                    {activeRingCount > 0 ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`font-mono text-[9.5px] tabular-nums ${ui.accentText}`}>
                          {activeRingCount}개
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeOptics((p) => ({
                              ...p,
                              showCrosshair: false,
                              showTelrad: false,
                              showFinder7x50: false,
                              showEyepiece: false,
                              showSensorBox: false,
                            }))
                          }
                          title="활성화된 시야 링을 모두 끄기"
                          className={`px-1.5 py-0.5 border rounded text-[9.5px] leading-none font-medium tracking-[-0.04em] whitespace-nowrap cursor-pointer transition-colors ${ui.buttonIdle}`}
                        >
                          전체 끄기
                        </button>
                      </div>
                    ) : (
                      <span className={`text-[9.5px] whitespace-nowrap shrink-0 ${ui.textMuted}`}>
                        꺼짐
                      </span>
                    )}
                  </div>
                );
              })()}

              {isSectionOpen('optics_rings') && (
              <div className={`space-y-2 ${sectionBodyCls}`}>

              <div className="space-y-1.5">
                {/* 1. 중앙 십자선 */}
                <div
                  className={`relative rounded-md transition-colors border ${
                    optics.showCrosshair
                      ? theme === 'white'
                        ? 'bg-sky-50 border-sky-200'
                        : theme === 'red'
                        ? 'bg-[#1D0505] border-[#5A1212]'
                        : 'bg-[#0C2130] border-[#1A4B64]'
                      : 'border-transparent hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 px-2 py-1.5">
                    <label
                      htmlFor="reticle-chk-crosshair"
                      className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer"
                    >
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
                      <span className={`truncate tracking-[-0.05em] ${ui.textPrimary}`}>
                        중앙 십자선
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ColorCirclePopover
                        theme={theme}
                        targetName="중앙 십자선"
                        currentHex={optics.crosshairColor || ''}
                        defaultHex={
                          theme === 'white' ? '#0369A1' : theme === 'red' ? '#EF4444' : '#06B6D4'
                        }
                        onPick={(hex) =>
                          onChangeOptics((p) => ({
                            ...p,
                            crosshairColor: hex || undefined,
                            ...(hex ? { showCrosshair: true } : {}),
                          }))
                        }
                      />
                      <input
                        id="reticle-chk-crosshair"
                        type="checkbox"
                        checked={optics.showCrosshair}
                        onChange={(e) =>
                          onChangeOptics((p) => ({ ...p, showCrosshair: e.target.checked }))
                        }
                        className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Telrad */}
                <div
                  className={`relative rounded-md transition-colors border ${
                    optics.showTelrad
                      ? theme === 'white'
                        ? 'bg-rose-50 border-rose-200'
                        : theme === 'red'
                        ? 'bg-[#1D0505] border-[#5A1212]'
                        : 'bg-[#261117] border-[#612331]'
                      : 'border-transparent hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 px-2 py-1.5">
                    <label
                      htmlFor="reticle-chk-telrad"
                      className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer"
                    >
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
                      <span className={`truncate tracking-[-0.05em] ${ui.textSecondary}`}>
                        Telrad (0.5°·2°·4°)
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ColorCirclePopover
                        theme={theme}
                        targetName="Telrad"
                        currentHex={optics.telradColor || ''}
                        defaultHex={
                          theme === 'white' ? '#E11D48' : theme === 'red' ? '#DC2626' : '#F43F5E'
                        }
                        onPick={(hex) =>
                          onChangeOptics((p) => ({
                            ...p,
                            telradColor: hex || undefined,
                            ...(hex ? { showTelrad: true } : {}),
                          }))
                        }
                      />
                      <input
                        id="reticle-chk-telrad"
                        type="checkbox"
                        checked={optics.showTelrad}
                        onChange={(e) =>
                          onChangeOptics((p) => ({ ...p, showTelrad: e.target.checked }))
                        }
                        className="w-3.5 h-3.5 shrink-0 accent-rose-500 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. 내 파인더 (미등록 시 7×50 파인더 7.0° 기본 표시 · 여러 개면 기본 1개 선택) */}
                {(() => {
                  const myFinders = equipmentLocker.items.filter((it) => it.category === 'finder');
                  const activeFinder =
                    myFinders.length > 0
                      ? myFinders.find((f) => f.id === equipmentLocker.activeIds.finder) ??
                        myFinders[0]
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

                  return (
                    <div
                      className={`relative rounded-md transition-colors border ${
                        optics.showFinder7x50
                          ? theme === 'white'
                            ? 'bg-sky-50 border-sky-200'
                            : theme === 'red'
                            ? 'bg-[#1D0505] border-[#5A1212]'
                            : 'bg-[#0C2130] border-[#1A4B64]'
                          : 'border-transparent hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 px-2 py-1.5">
                        <label
                          htmlFor="reticle-chk-finder"
                          className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer"
                        >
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
                          <span className={`truncate tracking-[-0.05em] ${ui.textSecondary}`}>
                            {finderTitle} ({finderFov.toFixed(1)}°)
                          </span>
                        </label>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <ColorCirclePopover
                            theme={theme}
                            targetName="파인더"
                            currentHex={finderCustomColor || ''}
                            defaultHex={
                              theme === 'white' ? '#0284C7' : theme === 'red' ? '#EF4444' : '#22D3EE'
                            }
                            onPick={(hex) =>
                              onChangeOptics((p) => ({
                                ...p,
                                finderFovDeg: finderFov,
                                finderLabel: finderTitle,
                                finderCrosshair,
                                finderColor: hex || undefined,
                                ...(hex ? { showFinder7x50: true } : {}),
                              }))
                            }
                          />
                          <input
                            id="reticle-chk-finder"
                            type="checkbox"
                            checked={optics.showFinder7x50}
                            onChange={(e) =>
                              onChangeOptics((p) => ({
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
                        </div>
                      </div>
                      {myFinders.length > 1 && activeFinder && (
                        <div className="px-2 pb-1.5">
                          <select
                            aria-label="기본 파인더 선택"
                            value={activeFinder.id}
                            onChange={(e) => onSelectActiveEquipment('finder', e.target.value)}
                            className={`w-full px-1.5 py-1 border text-[10px] tracking-[-0.04em] ${ui.input}`}
                            style={{ borderRadius: '4px' }}
                          >
                            {myFinders.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name} ({(f.fovDeg ?? 7.0).toFixed(1)}°)
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div
                        className={`px-2 pb-2 pt-1.5 border-t space-y-1 ${
                          theme === 'white'
                            ? 'border-sky-200/70'
                            : theme === 'red'
                            ? 'border-[#4A1010]'
                            : 'border-[#163447]/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className={`text-[10px] font-medium tracking-[-0.04em] truncate ${ui.textSecondary}`}>
                            파인더 상 반전 (원 내부)
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onChangeOptics((p) => {
                                  const nextFlipH = !p.finderFlipH;
                                  return {
                                    ...p,
                                    finderFovDeg: finderFov,
                                    finderLabel: finderTitle,
                                    finderCrosshair,
                                    finderFlipH: nextFlipH,
                                    ...(nextFlipH ? { showFinder7x50: true } : {}),
                                  };
                                })
                              }
                              title="좌우 반전 (미러)"
                              aria-label="파인더 좌우 반전 (미러)"
                              aria-pressed={optics.finderFlipH}
                              className={`w-6 h-6 border flex items-center justify-center transition-colors cursor-pointer ${
                                optics.finderFlipH ? ui.buttonActive : ui.buttonIdle
                              }`}
                              style={{ borderRadius: '4px' }}
                            >
                              <FlipHorizontal2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onChangeOptics((p) => {
                                  const nextFlipV = !p.finderFlipV;
                                  return {
                                    ...p,
                                    finderFovDeg: finderFov,
                                    finderLabel: finderTitle,
                                    finderCrosshair,
                                    finderFlipV: nextFlipV,
                                    ...(nextFlipV ? { showFinder7x50: true } : {}),
                                  };
                                })
                              }
                              title="상하 반전 (도립)"
                              aria-label="파인더 상하 반전 (도립)"
                              aria-pressed={optics.finderFlipV}
                              className={`w-6 h-6 border flex items-center justify-center transition-colors cursor-pointer ${
                                optics.finderFlipV ? ui.buttonActive : ui.buttonIdle
                              }`}
                              style={{ borderRadius: '4px' }}
                            >
                              <FlipVertical2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className={`text-[9.5px] tracking-[-0.04em] leading-snug ${ui.textMuted}`}>
                          직시형(도립)·천정미러 등 파인더 원 내부의 성도·HiPS 사진만 반전합니다.
                        </p>
                      </div>
                    </div>
                  );
                })()}

                {/* 4. 망원경 아이피스 */}
                <div
                  className={`relative rounded-md transition-colors border ${
                    optics.showEyepiece
                      ? theme === 'white'
                        ? 'bg-amber-50 border-amber-300'
                        : theme === 'red'
                        ? 'bg-[#1D0505] border-[#5A1212]'
                        : 'bg-[#261B0A] border-[#784912]'
                      : 'border-transparent hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 px-2 py-1.5">
                    <label
                      htmlFor="reticle-chk-eyepiece"
                      className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer"
                    >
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
                      <span className={`truncate tracking-[-0.05em] ${ui.textSecondary}`}>
                        망원경 아이피스 ({optics.eyepieceFovDeg.toFixed(2)}°)
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ColorCirclePopover
                        theme={theme}
                        targetName="망원경 아이피스"
                        currentHex={optics.eyepieceColor || ''}
                        defaultHex={
                          theme === 'white' ? '#D97706' : theme === 'red' ? '#DC2626' : '#F59E0B'
                        }
                        onPick={(hex) =>
                          onChangeOptics((p) => ({
                            ...p,
                            eyepieceColor: hex || undefined,
                            ...(hex ? { showEyepiece: true } : {}),
                          }))
                        }
                      />
                      <input
                        id="reticle-chk-eyepiece"
                        type="checkbox"
                        checked={optics.showEyepiece}
                        onChange={(e) =>
                          onChangeOptics((p) => ({ ...p, showEyepiece: e.target.checked }))
                        }
                        className="w-3.5 h-3.5 shrink-0 accent-amber-500 cursor-pointer"
                      />
                    </div>
                  </div>
                  {(() => {
                    const activeScope = equipmentLocker.activeIds.telescope
                      ? equipmentLocker.items.find(
                          (it) =>
                            it.id === equipmentLocker.activeIds.telescope &&
                            it.category === 'telescope'
                        )
                      : null;
                    const isReflector =
                      activeScope !== null &&
                      activeScope !== undefined &&
                      normalizeTelescopeOpticalType(activeScope.opticalType) === '반사';
                    const epStatus =
                      optics.showEyepiece &&
                      isReflector &&
                      optics.eyepieceFlipH &&
                      optics.eyepieceFlipV
                        ? '반사 도립 자동'
                        : optics.eyepieceFlipH && optics.eyepieceFlipV
                        ? '상하·좌우'
                        : optics.eyepieceFlipH
                        ? '좌우반전'
                        : optics.eyepieceFlipV
                        ? '상하반전'
                        : '정립';
                    return (
                      <div
                        className={`px-2 pb-2 pt-1.5 border-t space-y-1 ${
                          theme === 'white'
                            ? 'border-amber-200/80'
                            : theme === 'red'
                            ? 'border-[#4A1010]'
                            : 'border-[#543410]/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className={`flex items-center gap-1 min-w-0 text-[10px] font-medium tracking-[-0.04em] ${ui.textSecondary}`}>
                            <span className="truncate">아이피스 상 반전 (원 내부)</span>
                            {epStatus === '반사 도립 자동' && (
                              <span className={`text-[9px] font-mono shrink-0 ${ui.accentText}`}>
                                (자동)
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onChangeOptics((p) => {
                                  const nextFlipH = !p.eyepieceFlipH;
                                  return {
                                    ...p,
                                    eyepieceFlipH: nextFlipH,
                                    ...(nextFlipH ? { showEyepiece: true } : {}),
                                  };
                                })
                              }
                              title="좌우 반전 (미러)"
                              aria-label="아이피스 좌우 반전 (미러)"
                              aria-pressed={optics.eyepieceFlipH}
                              className={`w-6 h-6 border flex items-center justify-center transition-colors cursor-pointer ${
                                optics.eyepieceFlipH ? ui.buttonActive : ui.buttonIdle
                              }`}
                              style={{ borderRadius: '4px' }}
                            >
                              <FlipHorizontal2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onChangeOptics((p) => {
                                  const nextFlipV = !p.eyepieceFlipV;
                                  return {
                                    ...p,
                                    eyepieceFlipV: nextFlipV,
                                    ...(nextFlipV ? { showEyepiece: true } : {}),
                                  };
                                })
                              }
                              title="상하 반전 (반사)"
                              aria-label="아이피스 상하 반전 (반사)"
                              aria-pressed={optics.eyepieceFlipV}
                              className={`w-6 h-6 border flex items-center justify-center transition-colors cursor-pointer ${
                                optics.eyepieceFlipV ? ui.buttonActive : ui.buttonIdle
                              }`}
                              style={{ borderRadius: '4px' }}
                            >
                              <FlipVertical2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className={`text-[9.5px] tracking-[-0.04em] leading-snug ${ui.textMuted}`}>
                          아이피스 원 내부만 반전되며, 반사 경통 선택 시 상하+좌우 반전(도립상)이 자동 적용됩니다.
                        </p>
                      </div>
                    );
                  })()}
                </div>

                {/* 5. 천체 촬영 */}
                <div
                  className={`relative rounded-md transition-colors border ${
                    optics.showSensorBox
                      ? theme === 'white'
                        ? 'bg-emerald-50 border-emerald-300'
                        : theme === 'red'
                        ? 'bg-[#1D0505] border-[#5A1212]'
                        : 'bg-[#092320] border-[#155E54]'
                      : 'border-transparent hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 px-2 py-1.5">
                    <label
                      htmlFor="reticle-chk-sensor"
                      className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer"
                    >
                      <span
                        className={`w-3 h-2.5 rounded-[2px] border-2 shrink-0 inline-block ${
                          optics.sensorBoxColor
                            ? ''
                            : theme === 'red'
                            ? 'border-[#EF4444]'
                            : 'border-emerald-400'
                        }`}
                        style={optics.sensorBoxColor ? { borderColor: optics.sensorBoxColor } : undefined}
                        aria-hidden="true"
                      />
                      {(() => {
                        const mOn = Boolean(optics.sensorMosaicSupported);
                        const sw = mOn ? Math.max(1, optics.sensorMosaicScaleW ?? 1) : 1;
                        const sh = mOn ? Math.max(1, optics.sensorMosaicScaleH ?? 1) : 1;
                        const ew = optics.sensorWidthDeg * sw;
                        const eh = optics.sensorHeightDeg * sh;
                        let equipLabel =
                          optics.sensorEquipmentLabel &&
                          optics.sensorEquipmentLabel.trim() &&
                          !optics.sensorEquipmentLabel.trim().startsWith('FOV_')
                            ? optics.sensorEquipmentLabel.trim()
                            : '';
                        if (!equipLabel) {
                          const activeCam = equipmentLocker.activeIds.camera
                            ? equipmentLocker.items.find(
                                (it) =>
                                  it.id === equipmentLocker.activeIds.camera &&
                                  it.category === 'camera'
                              )
                            : undefined;
                          if (activeCam) {
                            if (activeCam.isSmartTelescope) {
                              equipLabel = activeCam.name;
                            } else {
                              const scopeId =
                                equipmentLocker.sensorActiveIds !== undefined
                                  ? equipmentLocker.sensorActiveIds.telescope
                                  : equipmentLocker.activeIds.telescope;
                              const barlowId =
                                equipmentLocker.sensorActiveIds !== undefined
                                  ? equipmentLocker.sensorActiveIds.barlow
                                  : equipmentLocker.activeIds.barlow;
                              const scope = scopeId
                                ? equipmentLocker.items.find(
                                    (it) => it.id === scopeId && it.category === 'telescope'
                                  )
                                : undefined;
                              const barlow = barlowId
                                ? equipmentLocker.items.find(
                                    (it) => it.id === barlowId && it.category === 'barlow'
                                  )
                                : undefined;
                              equipLabel = [scope?.name, barlow?.name, activeCam.name]
                                .filter(Boolean)
                                .join(' + ');
                            }
                          } else {
                            const matchedSmart = SMART_TELESCOPE_PRESETS.find((sp) => {
                              if (!sp.focalLengthMm || !sp.sensorWidthMm || !sp.sensorHeightMm) {
                                return false;
                              }
                              const w =
                                2 *
                                Math.atan(sp.sensorWidthMm / (2 * sp.focalLengthMm)) *
                                (180 / Math.PI);
                              const h =
                                2 *
                                Math.atan(sp.sensorHeightMm / (2 * sp.focalLengthMm)) *
                                (180 / Math.PI);
                              return (
                                Math.abs(optics.sensorWidthDeg - w) < 0.03 &&
                                Math.abs(optics.sensorHeightDeg - h) < 0.03
                              );
                            });
                            if (matchedSmart) equipLabel = matchedSmart.name;
                          }
                        }
                        return (
                          <span className="min-w-0 flex flex-col">
                            <span className={`truncate leading-tight tracking-[-0.05em] ${ui.textSecondary}`}>
                              {`천체 촬영 (${ew.toFixed(2)}°×${eh.toFixed(2)}°)`}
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
                        );
                      })()}
                    </label>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ColorCirclePopover
                        theme={theme}
                        targetName="천체 촬영"
                        currentHex={optics.sensorBoxColor || ''}
                        defaultHex={
                          theme === 'white' ? '#059669' : theme === 'red' ? '#EF4444' : '#34D399'
                        }
                        onPick={(hex) =>
                          onChangeOptics((p) => ({
                            ...p,
                            sensorBoxColor: hex || undefined,
                            ...(hex ? { showSensorBox: true } : {}),
                          }))
                        }
                      />
                      <input
                        id="reticle-chk-sensor"
                        type="checkbox"
                        checked={optics.showSensorBox}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          onChangeOptics((p) => ({ ...p, showSensorBox: checked }));
                        }}
                        className="w-3.5 h-3.5 shrink-0 accent-emerald-500 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className={`pt-1.5 mt-1 border-t space-y-0.5 ${ui.divider}`}>
              {/* FOV Ring Label Toggle */}
              <label className="flex items-center justify-between gap-1.5 pt-0.5 px-1 cursor-pointer">
                <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                  <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                  <span>시야링 옆 종류·시야각 표시</span>
                </span>
                <input
                  type="checkbox"
                  checked={optics.showReticleLabel !== false}
                  onChange={(e) =>
                    onChangeOptics((p) => ({ ...p, showReticleLabel: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                />
              </label>

              {/* Wide-Field Finder Inset (PiP Minimap) Toggle */}
              <label
                className="flex items-center justify-between gap-1.5 pt-0.5 px-1 cursor-pointer"
                title="망원경 아이피스 또는 촬영 센서 화각이 활성화되면 자동으로 켜집니다. 인셋을 닫으면 비활성화되며 다시 체크해 켤 수 있습니다."
              >
                <span
                  className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${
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
                    onChangeOptics((p) => ({ ...p, showFinderInset: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                />
              </label>

              {/* Star Hopping Path Toggle */}
              <label className="flex items-center justify-between gap-1.5 pt-0.5 px-1 cursor-pointer">
                <span className={`flex items-center gap-1.5 whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                  <span aria-hidden="true" className="text-[13px] leading-none opacity-80 shrink-0">•</span>
                  <span>선택된 천체대상 호핑(경로) 가이드</span>
                </span>
                <input
                  type="checkbox"
                  checked={optics.showStarHop}
                  onChange={(e) =>
                    onChangeOptics((p) => ({ ...p, showStarHop: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                />
              </label>
              </div>
              </div>
              )}
            </div>

            {/* Full Star Chart Flip (성도 반전 · 하단 성도 화각 메뉴와 연동) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <button
                type="button"
                onClick={() => toggleSection('optics_flip')}
                aria-expanded={isSectionOpen('optics_flip')}
                className={`w-full flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${sectionHeaderCls(
                  isSectionOpen('optics_flip')
                )}`}
              >
                <span className={`flex items-center gap-1 font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('optics_flip')
                    )} ${isSectionOpen('optics_flip') ? '' : '-rotate-90'}`}
                  />
                  <span>성도 반전 (Flip)</span>
                </span>
                <span
                  className={`font-mono text-[9.5px] tracking-[-0.05em] whitespace-nowrap shrink-0 ${
                    view.flipH || view.flipV ? ui.accentText : ui.textMuted
                  }`}
                >
                  {view.flipH && view.flipV
                    ? '좌우·상하'
                    : view.flipH
                    ? '좌우 반전'
                    : view.flipV
                    ? '상하 반전'
                    : '전체 성도'}
                </span>
              </button>
              {isSectionOpen('optics_flip') && (
              <div className={`space-y-1.5 ${sectionBodyCls}`}>
              <div className="flex items-center justify-between gap-1.5">
                <span className={`text-[10px] font-medium tracking-[-0.04em] truncate ${ui.textSecondary}`}>
                  전체 성도 상 반전
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onChangeView((p) => ({ ...p, flipH: !p.flipH }))}
                    title="좌우 반전 (전체)"
                    aria-label="전체 성도 좌우 반전"
                    aria-pressed={view.flipH}
                    className={`w-6 h-6 border flex items-center justify-center transition-colors cursor-pointer ${
                      view.flipH ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeView((p) => ({ ...p, flipV: !p.flipV }))}
                    title="상하 반전 (전체)"
                    aria-label="전체 성도 상하 반전"
                    aria-pressed={view.flipV}
                    className={`w-6 h-6 border flex items-center justify-center transition-colors cursor-pointer ${
                      view.flipV ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    <FlipVertical2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <p className={`text-[10px] tracking-[-0.04em] leading-snug ${ui.textMuted}`}>
                하단 성도 화각(FOV) 메뉴의 반전 아이콘과 함께 성도 전체를 좌우·상하 반전합니다. 파인더·아이피스 원 내부 반전은 위 각 시야 링 항목에서 설정하세요.
              </p>
              </div>
              )}
            </div>

            {/* My Equipment Locker (내 장비함 · .skylist 통합) */}
            <div className={`pt-2 border-t ${ui.divider}`}>
              <EquipmentLockerPanel
                theme={theme}
                locker={equipmentLocker}
                isOpen={isSectionOpen('optics_equipment')}
                onToggleOpen={() => toggleSection('optics_equipment')}
                onAddOrUpdateItem={onAddOrUpdateEquipment}
                onDeleteItem={onDeleteEquipment}
                onToggleActiveItem={onToggleActiveEquipment}
                onImportLocker={onImportEquipmentLocker}
              />
            </div>

            {/* Eyepiece TFOV Settings (내 장비 조합 / 시야각 직접 입력 / 수치 계산) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <button
                type="button"
                onClick={() => toggleSection('optics_eyepiece')}
                aria-expanded={isSectionOpen('optics_eyepiece')}
                className={`w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${sectionHeaderCls(
                  isSectionOpen('optics_eyepiece')
                )}`}
              >
                <span className="flex items-center gap-1 min-w-0">
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('optics_eyepiece')
                    )} ${isSectionOpen('optics_eyepiece') ? '' : '-rotate-90'}`}
                  />
                  <SlidersHorizontal
                    className={`w-3.5 h-3.5 shrink-0 ${
                      theme === 'red' ? 'text-[#FF5555]' : 'text-amber-400'
                    }`}
                  />
                  <span
                    className={`font-semibold whitespace-nowrap tracking-[-0.05em] ${
                      theme === 'white'
                        ? 'text-amber-700'
                        : theme === 'red'
                        ? 'text-[#FF6666]'
                        : 'text-amber-400'
                    }`}
                  >
                    아이피스 시야각 설정
                  </span>
                </span>
                <span className={`font-mono text-[9.5px] tabular-nums shrink-0 ${ui.textMuted}`}>
                  {optics.eyepieceFovDeg.toFixed(2)}°
                </span>
              </button>

              {isSectionOpen('optics_eyepiece') && (
              <div className={`space-y-2.5 ${sectionBodyCls}`}>

              {/* 3-Mode Segmented Switcher */}
              <div
                className={`grid grid-cols-3 gap-0.5 p-0.5 rounded-md border ${
                  theme === 'white'
                    ? 'bg-slate-100 border-slate-300'
                    : theme === 'red'
                    ? 'bg-[#120101] border-[#420C0C]'
                    : 'bg-[#0B1220] border-[#25334D]'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptics((p) => ({ ...p, eyepieceInputMode: 'equipment' }))
                  }
                  className={`py-1 px-0.5 rounded text-[9.5px] font-semibold tracking-[-0.06em] whitespace-nowrap transition-colors ${
                    optics.eyepieceInputMode === 'equipment'
                      ? theme === 'red'
                        ? 'bg-[#7F1D1D] text-[#FF5252]'
                        : 'bg-amber-500 text-slate-950'
                      : `${ui.textMuted} hover:opacity-100`
                  }`}
                >
                  내 장비 조합
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptics((p) => ({ ...p, eyepieceInputMode: 'direct' }))
                  }
                  className={`py-1 px-0.5 rounded text-[9.5px] font-semibold tracking-[-0.06em] whitespace-nowrap transition-colors ${
                    optics.eyepieceInputMode === 'direct'
                      ? theme === 'red'
                        ? 'bg-[#7F1D1D] text-[#FF5252]'
                        : 'bg-amber-500 text-slate-950'
                      : `${ui.textMuted} hover:opacity-100`
                  }`}
                >
                  직접 입력
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptics((p) => {
                      const mag =
                        p.eyepieceFocalLengthMm > 0
                          ? p.telescopeFocalLengthMm / p.eyepieceFocalLengthMm
                          : 40;
                      const tfov = Math.max(0.05, Math.min(20, p.eyepieceAfovDeg / mag));
                      return {
                        ...p,
                        eyepieceInputMode: 'calc',
                        eyepieceFovDeg: Number(tfov.toFixed(2)),
                      };
                    })
                  }
                  className={`py-1 px-0.5 rounded text-[9.5px] font-semibold tracking-[-0.06em] whitespace-nowrap transition-colors ${
                    optics.eyepieceInputMode === 'calc'
                      ? theme === 'red'
                        ? 'bg-[#7F1D1D] text-[#FF5252]'
                        : 'bg-amber-500 text-slate-950'
                      : `${ui.textMuted} hover:opacity-100`
                  }`}
                >
                  수치 계산
                </button>
              </div>

              {optics.eyepieceInputMode === 'equipment' ? (
                (() => {
                  const scopes = equipmentLocker.items.filter(
                    (it) => it.category === 'telescope'
                  );
                  const eyepieces = equipmentLocker.items.filter(
                    (it) => it.category === 'eyepiece'
                  );
                  const barlows = equipmentLocker.items.filter(
                    (it) => it.category === 'barlow'
                  );
                  const activeScope = scopes.find(
                    (s) => s.id === equipmentLocker.activeIds.telescope
                  );
                  const activeEp = eyepieces.find(
                    (ep) => ep.id === equipmentLocker.activeIds.eyepiece
                  );
                  const activeBarlow = barlows.find(
                    (b) => b.id === equipmentLocker.activeIds.barlow
                  );
                  const factor =
                    activeBarlow?.factor && activeBarlow.factor > 0
                      ? activeBarlow.factor
                      : 1;
                  const effFl = activeScope?.focalLengthMm
                    ? activeScope.focalLengthMm * factor
                    : null;
                  const mag =
                    effFl && activeEp?.focalLengthMm && activeEp.focalLengthMm > 0
                      ? effFl / activeEp.focalLengthMm
                      : null;
                  const tfov = mag && activeEp?.afovDeg ? activeEp.afovDeg / mag : null;
                  const exitPupil =
                    mag && activeScope?.apertureMm ? activeScope.apertureMm / mag : null;

                  return (
                    <div className="space-y-2">
                      <div>
                        <label
                          className={`block mb-0.5 text-[10px] tracking-[-0.05em] ${ui.textMuted}`}
                        >
                          경통 선택
                        </label>
                        <select
                          value={equipmentLocker.activeIds.telescope ?? ''}
                          onChange={(e) =>
                            onSelectActiveEquipment('telescope', e.target.value || null, 'eyepiece')
                          }
                          className={`w-full px-2 py-1.5 border text-[10.5px] ${ui.input}`}
                          style={{ borderRadius: '5px' }}
                        >
                          <option value="">경통 선택 안함</option>
                          {scopes.map((sc) => (
                            <option key={sc.id} value={sc.id}>
                              {sc.name}
                              {sc.focalLengthMm ? ` (${sc.focalLengthMm}mm)` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          className={`block mb-0.5 text-[10px] tracking-[-0.05em] ${ui.textMuted}`}
                        >
                          아이피스 선택
                        </label>
                        <select
                          value={equipmentLocker.activeIds.eyepiece ?? ''}
                          onChange={(e) =>
                            onSelectActiveEquipment('eyepiece', e.target.value || null, 'eyepiece')
                          }
                          className={`w-full px-2 py-1.5 border text-[10.5px] ${ui.input}`}
                          style={{ borderRadius: '5px' }}
                        >
                          <option value="">아이피스 선택 안함</option>
                          {eyepieces.map((ep) => (
                            <option key={ep.id} value={ep.id}>
                              {ep.name}
                              {ep.focalLengthMm && ep.afovDeg
                                ? ` (${ep.focalLengthMm}mm · ${ep.afovDeg}°)`
                                : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          className={`block mb-0.5 text-[10px] tracking-[-0.05em] ${ui.textMuted}`}
                        >
                          바로우 / 리듀서
                        </label>
                        <select
                          value={equipmentLocker.activeIds.barlow ?? ''}
                          onChange={(e) =>
                            onSelectActiveEquipment('barlow', e.target.value || null, 'eyepiece')
                          }
                          className={`w-full px-2 py-1.5 border text-[10.5px] ${ui.input}`}
                          style={{ borderRadius: '5px' }}
                        >
                          <option value="">사용 안함 (1×)</option>
                          {barlows.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                              {b.factor ? ` (${b.factor}×)` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      {effFl && mag && tfov ? (
                        <div
                          className={`rounded-md border px-2.5 py-2 space-y-1 text-[10.5px] ${
                            theme === 'white'
                              ? 'bg-amber-50 border-amber-300'
                              : theme === 'red'
                              ? 'bg-[#1D0404] border-[#5A1212]'
                              : 'bg-[#1D160B] border-[#6B4514]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className={ui.textMuted}>유효 초점거리 :</span>
                            <span className={`font-mono font-semibold tabular-nums ${ui.textPrimary}`}>
                              {Math.round(effFl)}mm{factor !== 1 ? ` (${factor}×)` : ''}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className={ui.textMuted}>배율 / 사출동공 :</span>
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                theme === 'white'
                                  ? 'text-amber-700'
                                  : theme === 'red'
                                  ? 'text-[#FF3B3B]'
                                  : 'text-amber-400'
                              }`}
                            >
                              {mag.toFixed(1)}×
                              {exitPupil ? ` · ${exitPupil.toFixed(1)}mm` : ''}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className={ui.textMuted}>실시야각 (TFOV) :</span>
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                theme === 'white'
                                  ? 'text-amber-700'
                                  : theme === 'red'
                                  ? 'text-[#FF3B3B]'
                                  : 'text-amber-400'
                              }`}
                            >
                              {tfov.toFixed(2)}°
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`px-2 py-2 border rounded text-[10px] leading-snug ${cardIdleCls} ${ui.textMuted}`}
                        >
                          {scopes.length === 0 || eyepieces.length === 0
                            ? '위 내 장비함에서 경통과 아이피스를 먼저 등록해 주세요.'
                            : '경통과 아이피스를 선택하면 시야각이 자동으로 계산·표시됩니다.'}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : optics.eyepieceInputMode === 'direct' ? (
                <div className="space-y-2">
                  <div>
                    <label className={`block mb-1 text-[10.5px] tracking-[-0.05em] ${ui.textMuted}`}>
                      아이피스 실시야각 직접 입력 (TFOV, °)
                    </label>
                    <input
                      type="number"
                      min={0.05}
                      max={20}
                      step={0.05}
                      value={optics.eyepieceFovDeg}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (!Number.isFinite(v)) return;
                        onChangeOptics((p) => ({
                          ...p,
                          showEyepiece: true,
                          eyepieceFovDeg: Math.max(0.05, Math.min(20, v)),
                          eyepieceLabel: '망원경 아이피스',
                        }));
                      }}
                      className={`w-full px-2 py-1.5 border text-xs font-mono tabular-nums ${ui.input}`}
                      style={{ borderRadius: '5px' }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={8.0}
                    step={0.05}
                    value={Math.min(8.0, optics.eyepieceFovDeg)}
                    onChange={(e) =>
                      onChangeOptics((p) => ({
                        ...p,
                        showEyepiece: true,
                        eyepieceFovDeg: Number(e.target.value),
                        eyepieceLabel: '망원경 아이피스',
                      }))
                    }
                    className="w-full accent-amber-500"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <div>
                    <label className={`block mb-1 text-[10.5px] tracking-[-0.05em] ${ui.textMuted}`}>
                      망원경 초점거리 (mm)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={10000}
                      step={10}
                      value={optics.telescopeFocalLengthMm}
                      onChange={(e) => {
                        const fl = parseFloat(e.target.value);
                        if (!Number.isFinite(fl) || fl <= 0) return;
                        onChangeOptics((p) => {
                          const mag = fl / Math.max(1, p.eyepieceFocalLengthMm);
                          const tfov = Math.max(0.05, Math.min(20, p.eyepieceAfovDeg / mag));
                          return {
                            ...p,
                            showEyepiece: true,
                            telescopeFocalLengthMm: fl,
                            eyepieceFovDeg: Number(tfov.toFixed(2)),
                          };
                        });
                      }}
                      className={`w-full px-2 py-1.5 border text-xs font-mono tabular-nums ${ui.input}`}
                      style={{ borderRadius: '5px' }}
                    />
                  </div>

                  <div>
                    <label className={`block mb-1 text-[10.5px] tracking-[-0.05em] ${ui.textMuted}`}>
                      아이피스 초점거리 (mm)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      step={0.1}
                      value={optics.eyepieceFocalLengthMm}
                      onChange={(e) => {
                        const epFl = parseFloat(e.target.value);
                        if (!Number.isFinite(epFl) || epFl <= 0) return;
                        onChangeOptics((p) => {
                          const mag = p.telescopeFocalLengthMm / epFl;
                          const tfov = Math.max(0.05, Math.min(20, p.eyepieceAfovDeg / mag));
                          return {
                            ...p,
                            showEyepiece: true,
                            eyepieceFocalLengthMm: epFl,
                            eyepieceFovDeg: Number(tfov.toFixed(2)),
                          };
                        });
                      }}
                      className={`w-full px-2 py-1.5 border text-xs font-mono tabular-nums ${ui.input}`}
                      style={{ borderRadius: '5px' }}
                    />
                  </div>

                  <div>
                    <label className={`block mb-1 text-[10.5px] tracking-[-0.05em] ${ui.textMuted}`}>
                      아이피스 겉보기 시야각 (AFOV, °)
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={120}
                      step={1}
                      value={optics.eyepieceAfovDeg}
                      onChange={(e) => {
                        const afov = parseFloat(e.target.value);
                        if (!Number.isFinite(afov) || afov <= 0) return;
                        onChangeOptics((p) => {
                          const mag =
                            p.telescopeFocalLengthMm / Math.max(1, p.eyepieceFocalLengthMm);
                          const tfov = Math.max(0.05, Math.min(20, afov / mag));
                          return {
                            ...p,
                            showEyepiece: true,
                            eyepieceAfovDeg: afov,
                            eyepieceFovDeg: Number(tfov.toFixed(2)),
                          };
                        });
                      }}
                      className={`w-full px-2 py-1.5 border text-xs font-mono tabular-nums ${ui.input}`}
                      style={{ borderRadius: '5px' }}
                    />
                    <div className="grid grid-cols-4 gap-1 mt-1.5">
                      {AFOV_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            onChangeOptics((p) => {
                              const mag =
                                p.telescopeFocalLengthMm /
                                Math.max(1, p.eyepieceFocalLengthMm);
                              const tfov = Math.max(0.05, Math.min(20, preset / mag));
                              return {
                                ...p,
                                showEyepiece: true,
                                eyepieceAfovDeg: preset,
                                eyepieceFovDeg: Number(tfov.toFixed(2)),
                              };
                            })
                          }
                          className={`py-1 border text-[10.5px] font-mono tabular-nums font-semibold rounded transition-colors ${
                            Math.abs(optics.eyepieceAfovDeg - preset) < 0.5
                              ? theme === 'red'
                                ? 'bg-[#7F1D1D] border-[#DC2626] text-[#FF5252]'
                                : 'bg-amber-500 border-amber-400 text-slate-950'
                              : ui.buttonIdle
                          }`}
                        >
                          {preset}°
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Magnification & TFOV Result Box */}
                  {(() => {
                    const mag =
                      optics.eyepieceFocalLengthMm > 0
                        ? optics.telescopeFocalLengthMm / optics.eyepieceFocalLengthMm
                        : 0;
                    const tfov = mag > 0 ? optics.eyepieceAfovDeg / mag : 0;
                    return (
                      <div
                        className={`rounded-md border px-2.5 py-2 space-y-1 text-[11px] ${
                          theme === 'white'
                            ? 'bg-amber-50 border-amber-300'
                            : theme === 'red'
                            ? 'bg-[#1D0404] border-[#5A1212]'
                            : 'bg-[#1D160B] border-[#6B4514]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className={ui.textMuted}>배율 :</span>
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              theme === 'white'
                                ? 'text-amber-700'
                                : theme === 'red'
                                ? 'text-[#FF3B3B]'
                                : 'text-amber-400'
                            }`}
                          >
                            {mag.toFixed(1)}×
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className={ui.textMuted}>실시야각 (TFOV) :</span>
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              theme === 'white'
                                ? 'text-amber-700'
                                : theme === 'red'
                                ? 'text-[#FF3B3B]'
                                : 'text-amber-400'
                            }`}
                          >
                            {tfov.toFixed(2)}°
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
              </div>
              )}
            </div>

            {/* 장착 조합 요약 (아이피스 시야각 설정 아래) */}
            <ActiveEquipmentRigSummary theme={theme} locker={equipmentLocker} />

            {/* Astrophotography Sensor Frame (내 장비 조합 + 스마트망원경 바로 적용 + 모자이크 화각 + 회전) */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <button
                type="button"
                onClick={() => toggleSection('optics_sensor')}
                aria-expanded={isSectionOpen('optics_sensor')}
                className={`w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${sectionHeaderCls(
                  isSectionOpen('optics_sensor')
                )}`}
              >
                <span
                  className={`flex items-center gap-1 min-w-0 font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('optics_sensor')
                    )} ${isSectionOpen('optics_sensor') ? '' : '-rotate-90'}`}
                  />
                  <span>천체 촬영</span>
                </span>
                <span className={`font-mono text-[9.5px] tabular-nums shrink-0 ${ui.textMuted}`}>
                  {(() => {
                    const mOn = Boolean(optics.sensorMosaicSupported);
                    const sw = mOn ? Math.max(1, optics.sensorMosaicScaleW ?? 1) : 1;
                    const sh = mOn ? Math.max(1, optics.sensorMosaicScaleH ?? 1) : 1;
                    return `${(optics.sensorWidthDeg * sw).toFixed(2)}°×${(
                      optics.sensorHeightDeg * sh
                    ).toFixed(2)}°`;
                  })()}
                </span>
              </button>

              {isSectionOpen('optics_sensor') && (
              <div className={`space-y-2 ${sectionBodyCls}`}>

              {/* 2-Mode Switcher: 장비 조합 vs 스마트망원경 바로 적용 */}
              <div
                className={`grid grid-cols-2 gap-0.5 p-0.5 rounded-md border ${
                  theme === 'white'
                    ? 'bg-slate-100 border-slate-300'
                    : theme === 'red'
                    ? 'bg-[#120101] border-[#420C0C]'
                    : 'bg-[#0B1220] border-[#25334D]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSensorFrameMode('combo')}
                  className={`py-1 px-1 rounded text-[10px] font-semibold tracking-[-0.06em] whitespace-nowrap transition-colors ${
                    sensorFrameMode === 'combo' ? ui.buttonActive : `${ui.textMuted} hover:opacity-100`
                  }`}
                >
                  장비 조합
                </button>
                <button
                  type="button"
                  onClick={() => setSensorFrameMode('smart')}
                  className={`py-1 px-1 rounded text-[10px] font-semibold tracking-[-0.06em] whitespace-nowrap transition-colors ${
                    sensorFrameMode === 'smart' ? ui.buttonActive : `${ui.textMuted} hover:opacity-100`
                  }`}
                >
                  스마트망원경
                </button>
              </div>

              {sensorFrameMode === 'combo' ? (
                (() => {
                  const scopes = equipmentLocker.items.filter(
                    (it) => it.category === 'telescope'
                  );
                  const barlows = equipmentLocker.items.filter(
                    (it) => it.category === 'barlow'
                  );
                  const cameras = equipmentLocker.items.filter(
                    (it) => it.category === 'camera'
                  );
                  const sensorScopeId =
                    equipmentLocker.sensorActiveIds !== undefined
                      ? equipmentLocker.sensorActiveIds.telescope
                      : equipmentLocker.activeIds.telescope;
                  const sensorBarlowId =
                    equipmentLocker.sensorActiveIds !== undefined
                      ? equipmentLocker.sensorActiveIds.barlow
                      : equipmentLocker.activeIds.barlow;
                  const activeScope = scopes.find((s) => s.id === sensorScopeId);
                  const activeBarlow = barlows.find((b) => b.id === sensorBarlowId);
                  const activeCam = cameras.find(
                    (c) => c.id === equipmentLocker.activeIds.camera
                  );
                  const isSmartCam = Boolean(
                    activeCam?.isSmartTelescope && activeCam.focalLengthMm
                  );
                  const factor =
                    activeBarlow?.factor && activeBarlow.factor > 0
                      ? activeBarlow.factor
                      : 1;
                  const effFl = isSmartCam
                    ? activeCam!.focalLengthMm!
                    : activeScope?.focalLengthMm
                    ? activeScope.focalLengthMm * factor
                    : null;
                  const fovW =
                    effFl && activeCam?.sensorWidthMm
                      ? 2 * Math.atan(activeCam.sensorWidthMm / (2 * effFl)) * RAD2DEG
                      : null;
                  const fovH =
                    effFl && activeCam?.sensorHeightMm
                      ? 2 * Math.atan(activeCam.sensorHeightMm / (2 * effFl)) * RAD2DEG
                      : null;
                  const pixelScale =
                    effFl && activeCam?.pixelSizeUm
                      ? (activeCam.pixelSizeUm / effFl) * 206.265
                      : null;

                  return (
                    <div className="space-y-2">
                      <div>
                        <label
                          className={`block mb-0.5 text-[10px] tracking-[-0.05em] ${ui.textMuted}`}
                        >
                          카메라 / 스마트망원경 선택
                        </label>
                        <select
                          value={equipmentLocker.activeIds.camera ?? ''}
                          onChange={(e) =>
                            onSelectActiveEquipment('camera', e.target.value || null, 'sensor')
                          }
                          className={`w-full px-2 py-1.5 border text-[10.5px] ${ui.input}`}
                          style={{ borderRadius: '5px' }}
                        >
                          <option value="">카메라 선택 안함</option>
                          {cameras.map((cam) => (
                            <option key={cam.id} value={cam.id}>
                              {cam.isSmartTelescope ? `[스마트] ${cam.name}` : cam.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {!isSmartCam && (
                        <>
                          <div>
                            <label
                              className={`block mb-0.5 text-[10px] tracking-[-0.05em] ${ui.textMuted}`}
                            >
                              경통 선택
                            </label>
                            <select
                              value={sensorScopeId ?? ''}
                              onChange={(e) =>
                                onSelectActiveEquipment(
                                  'telescope',
                                  e.target.value || null,
                                  'sensor'
                                )
                              }
                              className={`w-full px-2 py-1.5 border text-[10.5px] ${ui.input}`}
                              style={{ borderRadius: '5px' }}
                            >
                              <option value="">경통 선택 안함</option>
                              {scopes.map((sc) => (
                                <option key={sc.id} value={sc.id}>
                                  {sc.name}
                                  {sc.focalLengthMm ? ` (${sc.focalLengthMm}mm)` : ''}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label
                              className={`block mb-0.5 text-[10px] tracking-[-0.05em] ${ui.textMuted}`}
                            >
                              리듀서 / 바로우
                            </label>
                            <select
                              value={sensorBarlowId ?? ''}
                              onChange={(e) =>
                                onSelectActiveEquipment(
                                  'barlow',
                                  e.target.value || null,
                                  'sensor'
                                )
                              }
                              className={`w-full px-2 py-1.5 border text-[10.5px] ${ui.input}`}
                              style={{ borderRadius: '5px' }}
                            >
                              <option value="">사용 안함 (1×)</option>
                              {barlows.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                  {b.factor ? ` (${b.factor}×)` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}

                      {effFl && fovW && fovH ? (
                        <div
                          className={`rounded-md border px-2.5 py-2 space-y-1 text-[10.5px] ${cardIdleCls}`}
                        >
                          <div className="flex items-center justify-between">
                            <span className={ui.textMuted}>
                              {isSmartCam ? '내장 초점거리 :' : '유효 초점거리 :'}
                            </span>
                            <span className={`font-mono font-semibold tabular-nums ${ui.textPrimary}`}>
                              {Math.round(effFl)}mm
                              {!isSmartCam && factor !== 1 ? ` (${factor}×)` : ''}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className={ui.textMuted}>센서 화각 :</span>
                            <span className={`font-mono font-bold tabular-nums ${ui.accentText}`}>
                              {fovW.toFixed(2)}° × {fovH.toFixed(2)}°
                            </span>
                          </div>
                          {pixelScale && (
                            <div className="flex items-center justify-between">
                              <span className={ui.textMuted}>픽셀 스케일 :</span>
                              <span className={`font-mono tabular-nums ${ui.textSecondary}`}>
                                {pixelScale.toFixed(2)}″/px
                              </span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div
                          className={`px-2 py-2 border rounded text-[10px] leading-snug ${cardIdleCls} ${ui.textMuted}`}
                        >
                          {cameras.length === 0
                            ? '위 내 장비함의 카메라 탭에서 카메라 또는 스마트망원경을 등록해 주세요.'
                            : '카메라와 경통을 선택하면 화각 프레임이 자동 계산되어 성도에 표시됩니다.'}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                (() => {
                  const mySmartScopes = equipmentLocker.items.filter(
                    (it) =>
                      it.category === 'camera' &&
                      it.isSmartTelescope &&
                      it.focalLengthMm &&
                      it.sensorWidthMm &&
                      it.sensorHeightMm
                  );
                  return (
                    <div className="space-y-1.5">
                      {mySmartScopes.length > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`text-[9.5px] font-semibold ${ui.textMuted}`}>
                              내 장비함 등록 스마트망원경
                            </span>
                            <span className={`text-[9px] tracking-[-0.04em] ${ui.textMuted}`}>
                              모자이크 지원
                            </span>
                          </div>
                          {mySmartScopes.map((sc) => {
                            const w = Number(
                              (
                                2 *
                                Math.atan(sc.sensorWidthMm! / (2 * sc.focalLengthMm!)) *
                                RAD2DEG
                              ).toFixed(2)
                            );
                            const h = Number(
                              (
                                2 *
                                Math.atan(sc.sensorHeightMm! / (2 * sc.focalLengthMm!)) *
                                RAD2DEG
                              ).toFixed(2)
                            );
                            const isApplied =
                              optics.showSensorBox &&
                              Math.abs(optics.sensorWidthDeg - w) < 0.02 &&
                              Math.abs(optics.sensorHeightDeg - h) < 0.02 &&
                              (!optics.sensorEquipmentLabel ||
                                optics.sensorEquipmentLabel === sc.name);
                            const canRot = isSmartTelescopeRotatable(sc);
                            const canMosaic = isSmartTelescopeMosaicSupported(sc);
                            const maxMosaic = getSmartTelescopeMosaicMaxScale(sc);
                            return (
                              <div
                                key={sc.id}
                                className={`w-full px-1.5 py-1 border flex items-center gap-1 text-[10px] tracking-[-0.05em] ${
                                  isApplied ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '4px' }}
                              >
                                <button
                                  type="button"
                                  onClick={() => onSelectActiveEquipment('camera', sc.id, 'sensor')}
                                  className="flex-1 min-w-0 text-left flex items-center justify-between gap-1 cursor-pointer"
                                >
                                  <span className="truncate font-medium">
                                    {sc.name}
                                    {canRot ? ' · 회전' : ''}
                                  </span>
                                  <span className="font-mono tabular-nums whitespace-nowrap shrink-0 text-[9.5px]">
                                    {w.toFixed(2)}°×{h.toFixed(2)}°
                                  </span>
                                </button>
                                <label
                                  title={`${sc.name} 모자이크 촬영 지원 체크`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="flex items-center gap-0.5 pl-1 border-l border-current/20 shrink-0 cursor-pointer select-none"
                                >
                                  <input
                                    type="checkbox"
                                    checked={canMosaic}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      onAddOrUpdateEquipment({
                                        ...sc,
                                        supportsMosaic: checked,
                                        mosaicMaxScale: sc.mosaicMaxScale ?? maxMosaic,
                                      });
                                      if (isApplied) {
                                        onChangeOptics((p) => ({
                                          ...p,
                                          sensorMosaicSupported: checked,
                                          sensorMosaicMaxScale: maxMosaic,
                                          sensorMosaicScaleW: checked
                                            ? Math.min(maxMosaic, Math.max(1.0, p.sensorMosaicScaleW ?? 1.0))
                                            : 1.0,
                                          sensorMosaicScaleH: checked
                                            ? Math.min(maxMosaic, Math.max(1.0, p.sensorMosaicScaleH ?? 1.0))
                                            : 1.0,
                                        }));
                                      }
                                    }}
                                    className="w-3 h-3 shrink-0 accent-emerald-500 cursor-pointer"
                                  />
                                  <span className="text-[8.5px] opacity-85 whitespace-nowrap">
                                    모자이크
                                  </span>
                                </label>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-[9.5px] font-semibold ${ui.textMuted}`}>
                            주요 스마트망원경 바로 적용
                          </span>
                          <span className={`text-[9px] tracking-[-0.04em] ${ui.textMuted}`}>
                            모자이크 지원
                          </span>
                        </div>
                        <div className="space-y-1 max-h-48 overflow-y-auto astro-scroll pr-0.5">
                          {SMART_TELESCOPE_PRESETS.map((sp) => {
                            const w = Number(
                              (
                                2 *
                                Math.atan(
                                  (sp.sensorWidthMm ?? 5.6) / (2 * (sp.focalLengthMm ?? 150))
                                ) *
                                RAD2DEG
                              ).toFixed(2)
                            );
                            const h = Number(
                              (
                                2 *
                                Math.atan(
                                  (sp.sensorHeightMm ?? 3.1) / (2 * (sp.focalLengthMm ?? 150))
                                ) *
                                RAD2DEG
                              ).toFixed(2)
                            );
                            const canRot = isSmartTelescopeRotatable(sp);
                            const canMosaic =
                              typeof presetMosaicOverrides[sp.id] === 'boolean'
                                ? presetMosaicOverrides[sp.id]
                                : isSmartTelescopeMosaicSupported(sp);
                            const maxMosaic = getSmartTelescopeMosaicMaxScale(sp);
                            const isApplied =
                              optics.showSensorBox &&
                              Math.abs(optics.sensorWidthDeg - w) < 0.02 &&
                              Math.abs(optics.sensorHeightDeg - h) < 0.02 &&
                              (!optics.sensorEquipmentLabel ||
                                optics.sensorEquipmentLabel === sp.name);
                            return (
                              <div
                                key={sp.id}
                                className={`w-full px-1.5 py-1 border flex items-center gap-1 text-[10px] tracking-[-0.05em] ${
                                  isApplied ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '4px' }}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onChangeOptics((p) => ({
                                      ...p,
                                      showSensorBox: true,
                                      sensorWidthDeg: w,
                                      sensorHeightDeg: h,
                                      sensorEquipmentLabel: sp.name,
                                      sensorRotationLocked: !canRot,
                                      sensorRotationDeg: canRot ? p.sensorRotationDeg : 0,
                                      sensorMosaicSupported: canMosaic,
                                      sensorMosaicMaxScale: maxMosaic,
                                      sensorMosaicScaleW: canMosaic
                                        ? Math.min(maxMosaic, Math.max(1.0, p.sensorMosaicScaleW ?? 1.0))
                                        : 1.0,
                                      sensorMosaicScaleH: canMosaic
                                        ? Math.min(maxMosaic, Math.max(1.0, p.sensorMosaicScaleH ?? 1.0))
                                        : 1.0,
                                    }))
                                  }
                                  className="flex-1 min-w-0 text-left flex items-center justify-between gap-1 cursor-pointer"
                                >
                                  <span className="truncate">
                                    {sp.name} · {sp.focalLengthMm}mm
                                    {canRot ? ' · 회전' : ''}
                                  </span>
                                  <span className="font-mono tabular-nums whitespace-nowrap shrink-0 text-[9.5px]">
                                    {w.toFixed(2)}°×{h.toFixed(2)}°
                                  </span>
                                </button>
                                <label
                                  title={`${sp.name} 모자이크 촬영 지원 체크`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="flex items-center gap-0.5 pl-1 border-l border-current/20 shrink-0 cursor-pointer select-none"
                                >
                                  <input
                                    type="checkbox"
                                    checked={canMosaic}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      setPresetMosaicOverrides((prev) => ({
                                        ...prev,
                                        [sp.id]: checked,
                                      }));
                                      if (isApplied) {
                                        onChangeOptics((p) => ({
                                          ...p,
                                          sensorMosaicSupported: checked,
                                          sensorMosaicMaxScale: maxMosaic,
                                          sensorMosaicScaleW: checked
                                            ? Math.min(maxMosaic, Math.max(1.0, p.sensorMosaicScaleW ?? 1.0))
                                            : 1.0,
                                          sensorMosaicScaleH: checked
                                            ? Math.min(maxMosaic, Math.max(1.0, p.sensorMosaicScaleH ?? 1.0))
                                            : 1.0,
                                        }));
                                      }
                                    }}
                                    className="w-3 h-3 shrink-0 accent-emerald-500 cursor-pointer"
                                  />
                                  <span className="text-[8.5px] opacity-85 whitespace-nowrap">
                                    모자이크
                                  </span>
                                </label>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}

              {/* 모자이크 촬영 화각 (촬영 센서 화각 회전 위 · 모자이크 지원 스마트 망원경 선택 시 활성화) */}
              {(() => {
                const mosaicEnabled = Boolean(optics.sensorMosaicSupported);
                const maxScale = Math.max(1.2, Math.min(4.0, optics.sensorMosaicMaxScale ?? 2.0));
                const scaleW = mosaicEnabled
                  ? Math.max(1.0, Math.min(maxScale, optics.sensorMosaicScaleW ?? 1.0))
                  : 1.0;
                const scaleH = mosaicEnabled
                  ? Math.max(1.0, Math.min(maxScale, optics.sensorMosaicScaleH ?? 1.0))
                  : 1.0;
                const isExpanded = mosaicEnabled && (scaleW > 1.001 || scaleH > 1.001);
                const effW = optics.sensorWidthDeg * scaleW;
                const effH = optics.sensorHeightDeg * scaleH;

                const updateMosaicScale = (nextW: number, nextH: number) => {
                  const clampedW = Number(Math.max(1.0, Math.min(maxScale, nextW)).toFixed(1));
                  const clampedH = Number(Math.max(1.0, Math.min(maxScale, nextH)).toFixed(1));
                  onChangeOptics((p) => ({
                    ...p,
                    showSensorBox: true,
                    sensorMosaicScaleW: clampedW,
                    sensorMosaicScaleH: clampedH,
                  }));
                };

                const quickMultipliers = Array.from(
                  new Set([1.0, 1.5, Math.min(2.0, maxScale), maxScale])
                ).sort((a, b) => a - b);

                return (
                  <div className={`pt-2.5 mt-1 border-t ${ui.divider} space-y-2`}>
                    <div className="flex items-center justify-between gap-1 text-[10.5px]">
                      <span
                        className={`flex items-center gap-1 font-semibold whitespace-nowrap tracking-[-0.05em] ${
                          mosaicEnabled ? ui.textPrimary : ui.textMuted
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                        <span>모자이크 촬영 화각</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {mosaicEnabled ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setMosaicScaleLinked((v) => !v)}
                              title={
                                mosaicScaleLinked
                                  ? '가로·세로 배율 동시 조절 중 (클릭 시 개별 조절)'
                                  : '가로·세로 개별 조절 중 (클릭 시 동시 조절)'
                              }
                              className={`inline-flex items-center gap-0.5 px-1 py-0.5 border text-[9px] tracking-[-0.04em] transition-colors ${
                                mosaicScaleLinked ? ui.buttonActive : ui.buttonIdle
                              }`}
                              style={{ borderRadius: '4px' }}
                            >
                              <Link2 className="w-2.5 h-2.5" />
                              <span>연동</span>
                            </button>
                            {isExpanded && (
                              <button
                                type="button"
                                onClick={() => updateMosaicScale(1.0, 1.0)}
                                className={`text-[9.5px] tracking-[-0.05em] opacity-80 hover:opacity-100 ${ui.accentText}`}
                              >
                                1.0×
                              </button>
                            )}
                          </>
                        ) : (
                          <span className={`text-[9.5px] tracking-[-0.04em] ${ui.textMuted}`}>
                            비활성
                          </span>
                        )}
                      </div>
                    </div>

                    {mosaicEnabled ? (
                      <div className="space-y-2">
                        <div
                          className={`rounded-md border px-2 py-1.5 space-y-0.5 text-[10px] ${cardIdleCls}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className={ui.textMuted}>모자이크 화각 :</span>
                            <span className={`font-mono font-bold tabular-nums ${ui.accentText}`}>
                              {effW.toFixed(2)}° × {effH.toFixed(2)}°
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 text-[9.5px]">
                            <span className={ui.textMuted}>
                              단일 {optics.sensorWidthDeg.toFixed(2)}°×{optics.sensorHeightDeg.toFixed(2)}°
                            </span>
                            <span className={`font-mono tabular-nums ${ui.textSecondary}`}>
                              {scaleW.toFixed(1)}× / {scaleH.toFixed(1)}× (최대 {maxScale.toFixed(1)}×)
                            </span>
                          </div>
                        </div>

                        {/* Horizontal Scale Slider */}
                        <div className="space-y-0.5">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className={ui.textSecondary}>가로 화각 배율 (W)</span>
                            <span className={`font-mono font-semibold tabular-nums ${ui.textPrimary}`}>
                              {scaleW.toFixed(1)}배 ({effW.toFixed(2)}°)
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1.0}
                            max={maxScale}
                            step={0.1}
                            value={scaleW}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              updateMosaicScale(next, mosaicScaleLinked ? next : scaleH);
                            }}
                            aria-label="모자이크 가로 화각 배율"
                            className={`w-full h-1.5 cursor-pointer ${
                              theme === 'red' ? 'accent-red-600' : 'accent-emerald-500'
                            }`}
                          />
                        </div>

                        {/* Vertical Scale Slider */}
                        <div className="space-y-0.5">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className={ui.textSecondary}>세로 화각 배율 (H)</span>
                            <span className={`font-mono font-semibold tabular-nums ${ui.textPrimary}`}>
                              {scaleH.toFixed(1)}배 ({effH.toFixed(2)}°)
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1.0}
                            max={maxScale}
                            step={0.1}
                            value={scaleH}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              updateMosaicScale(mosaicScaleLinked ? next : scaleW, next);
                            }}
                            aria-label="모자이크 세로 화각 배율"
                            className={`w-full h-1.5 cursor-pointer ${
                              theme === 'red' ? 'accent-red-600' : 'accent-emerald-500'
                            }`}
                          />
                        </div>

                        {/* Quick Scale Presets */}
                        <div className="grid grid-cols-4 gap-1">
                          {quickMultipliers.map((mult) => {
                            const active =
                              Math.abs(scaleW - mult) < 0.05 && Math.abs(scaleH - mult) < 0.05;
                            return (
                              <button
                                key={mult}
                                type="button"
                                onClick={() => updateMosaicScale(mult, mult)}
                                className={`py-1 border text-[10px] font-mono tabular-nums transition-colors ${
                                  active ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '4px' }}
                              >
                                {mult.toFixed(1)}×
                              </button>
                            );
                          })}
                        </div>

                        {/* Max Supported Mosaic Multiplier */}
                        <div className="flex items-center justify-between gap-1 text-[9.5px]">
                          <span className={ui.textMuted}>기기 최대 지원 배율</span>
                          <div className="flex items-center gap-1">
                            {[2.0, 2.5, 3.0].map((cap) => (
                              <button
                                key={cap}
                                type="button"
                                onClick={() =>
                                  onChangeOptics((p) => ({
                                    ...p,
                                    sensorMosaicMaxScale: cap,
                                    sensorMosaicScaleW: Math.min(cap, Math.max(1.0, p.sensorMosaicScaleW ?? 1.0)),
                                    sensorMosaicScaleH: Math.min(cap, Math.max(1.0, p.sensorMosaicScaleH ?? 1.0)),
                                  }))
                                }
                                className={`px-1.5 py-0.5 border font-mono text-[9px] tabular-nums transition-colors ${
                                  Math.abs(maxScale - cap) < 0.05 ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '4px' }}
                              >
                                {cap.toFixed(1)}×
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p
                        className={`text-[9.5px] leading-snug tracking-[-0.03em] break-keep ${ui.textMuted}`}
                      >
                        스마트망원경 목록에서 ‘모자이크’가 체크된 망원경을 선택하면 가로·세로 1.0배부터
                        지원 화각까지 넓게 표시할 수 있습니다.
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* 천체 촬영 회전 (스마트망원경 중 Draco 등 회전 가능 기종 제외 시 회전 잠금) */}
              {(() => {
                const activeCam = equipmentLocker.activeIds.camera
                  ? equipmentLocker.items.find(
                      (it) => it.id === equipmentLocker.activeIds.camera && it.category === 'camera'
                    )
                  : undefined;
                const lockedByActiveCam =
                  Boolean(activeCam?.isSmartTelescope) &&
                  !isSmartTelescopeRotatable(activeCam) &&
                  (!optics.sensorEquipmentLabel ||
                    optics.sensorEquipmentLabel === activeCam?.name);
                const sensorCanRotate = !optics.sensorRotationLocked && !lockedByActiveCam;
                const effectiveRot = sensorCanRotate ? optics.sensorRotationDeg ?? 0 : 0;
                const canInteract = optics.showSensorBox && sensorCanRotate;

                return (
                  <div className={`pt-2.5 mt-1 border-t ${ui.divider} space-y-1.5`}>
                    <div className="flex items-center justify-between gap-1 text-[10.5px]">
                      <span
                        className={`font-semibold whitespace-nowrap tracking-[-0.05em] ${ui.textPrimary}`}
                      >
                        촬영 센서 화각 회전 (지평)
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!sensorCanRotate ? (
                          <span
                            className={`text-[9.5px] font-medium tracking-[-0.05em] whitespace-nowrap ${ui.textMuted}`}
                          >
                            고정 (0°)
                          </span>
                        ) : optics.showSensorBox ? (
                          <>
                            {effectiveRot !== 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onChangeOptics((p) => ({ ...p, sensorRotationDeg: 0 }))
                                }
                                className={`text-[9.5px] tracking-[-0.05em] opacity-80 hover:opacity-100 ${ui.accentText}`}
                              >
                                0° 초기화
                              </button>
                            )}
                            <span
                              className={`font-mono tabular-nums font-semibold ${ui.textPrimary}`}
                            >
                              {Math.round(effectiveRot)}°
                            </span>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onChangeOptics((p) => ({ ...p, showSensorBox: true }))
                            }
                            className={`text-[9.5px] tracking-[-0.05em] underline underline-offset-2 ${ui.accentText}`}
                          >
                            화각 켜기
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={1}
                      disabled={!canInteract}
                      value={effectiveRot}
                      onChange={(e) =>
                        onChangeOptics((p) => ({
                          ...p,
                          sensorRotationDeg: Number(e.target.value),
                        }))
                      }
                      aria-label="천체 촬영 회전 각도"
                      className={`w-full h-1.5 ${
                        theme === 'red' ? 'accent-red-600' : 'accent-cyan-500'
                      } ${canInteract ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'}`}
                    />

                    <div className="grid grid-cols-4 gap-1">
                      {[0, 90, 180, 270].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          disabled={!canInteract}
                          onClick={() =>
                            onChangeOptics((p) => ({ ...p, sensorRotationDeg: deg }))
                          }
                          className={`py-1 border text-[10px] font-mono tabular-nums transition-colors ${
                            canInteract && Math.round(effectiveRot) % 360 === deg
                              ? ui.buttonActive
                              : ui.buttonIdle
                          } ${!canInteract ? 'opacity-45 cursor-not-allowed' : ''}`}
                          style={{ borderRadius: '4px' }}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>

                    {!sensorCanRotate ? (
                      <p
                        className={`text-[9.5px] leading-snug tracking-[-0.03em] break-keep ${ui.textMuted}`}
                      >
                        지상 지평선 기준으로 시간에 따라 시야가 회전하며, 현재 스마트 망원경은
                        로테이터를 지원하지 않아 지평 0°로 고정됩니다. (DWARFLAB Draco 등 회전 지원 모델은 회전 가능)
                      </p>
                    ) : (
                      <p
                        className={`text-[9.5px] leading-snug tracking-[-0.03em] break-keep ${ui.textMuted}`}
                      >
                        지상(지평좌표계) 기준으로 시간에 따라 프레임 각도가 회전합니다.
                      </p>
                    )}
                  </div>
                );
              })()}
              </div>
              )}
            </div>

            {/* Sensor FOV PNG Footer Caption Settings (제일 아래쪽 배치) */}
            {(() => {
              const captionCfg: SensorExportCaptionConfig = {
                ...DEFAULT_SENSOR_EXPORT_CAPTION,
                ...(optics.sensorExportCaption ?? {}),
              };
              const updateCaption = (patch: Partial<SensorExportCaptionConfig>) => {
                onChangeOptics((prev) => ({
                  ...prev,
                  sensorExportCaption: {
                    ...DEFAULT_SENSOR_EXPORT_CAPTION,
                    ...(prev.sensorExportCaption ?? {}),
                    ...patch,
                  },
                }));
              };
              const toggleItems: {
                key: Exclude<keyof SensorExportCaptionConfig, 'customNote'>;
                label: string;
              }[] = [
                { key: 'showTargetName', label: '중심 천체명' },
                { key: 'showCoordinates', label: '적경·적위 좌표' },
                { key: 'showDateTime', label: '관측 일시' },
                { key: 'showLocation', label: '관측지 이름' },
                { key: 'showConstellation', label: '별자리명' },
                { key: 'showEquipmentFov', label: '장비·센서 화각' },
                { key: 'showRotation', label: '좌표계·회전각' },
                { key: 'showNoxChartBrand', label: 'NoxChart 표기' },
              ];
              const enabledCount = toggleItems.filter((item) => captionCfg[item.key]).length;
              const isModified =
                toggleItems.some(
                  (item) => captionCfg[item.key] !== DEFAULT_SENSOR_EXPORT_CAPTION[item.key]
                ) || captionCfg.customNote.length > 0;

              // Build compact live preview matching exportSensorFovPng layout
              const previewEquip =
                optics.sensorEquipmentLabel && !optics.sensorEquipmentLabel.startsWith('FOV_')
                  ? optics.sensorEquipmentLabel
                  : '촬영 센서';
              const mOn = Boolean(optics.sensorMosaicSupported);
              const mSw = mOn ? Math.max(1, optics.sensorMosaicScaleW ?? 1) : 1;
              const mSh = mOn ? Math.max(1, optics.sensorMosaicScaleH ?? 1) : 1;
              const previewMosaicTag =
                mOn && (mSw > 1.001 || mSh > 1.001)
                  ? ` · 모자이크 ${mSw.toFixed(1)}×${mSh.toFixed(1)}`
                  : '';
              const previewFov = `${(optics.sensorWidthDeg * mSw).toFixed(2)}° × ${(
                optics.sensorHeightDeg * mSh
              ).toFixed(2)}°`;
              const previewRow1Left = captionCfg.showTargetName
                ? captionCfg.showCoordinates
                  ? 'M42 오리온 대성운 (RA 05h 35m, Dec -05° 23′)'
                  : 'M42 오리온 대성운'
                : captionCfg.showCoordinates
                ? 'RA 05h 35m · Dec -05° 23′'
                : '';
              const previewDate = new Date(observer.timestampMs);
              const previewDateStr = `${previewDate.getFullYear()}-${String(
                previewDate.getMonth() + 1
              ).padStart(2, '0')}-${String(previewDate.getDate()).padStart(2, '0')} ${String(
                previewDate.getHours()
              ).padStart(2, '0')}:${String(previewDate.getMinutes()).padStart(2, '0')}`;
              const previewRow1Right = [
                captionCfg.showLocation && observer.name.trim() ? observer.name.trim() : '',
                captionCfg.showDateTime ? previewDateStr : '',
              ]
                .filter(Boolean)
                .join(' · ');
              const previewRow2Left = [
                captionCfg.showConstellation ? '오리온자리 (Ori)' : '',
                captionCfg.showEquipmentFov
                  ? `${previewEquip}${previewMosaicTag} (${previewFov})`
                  : '',
                captionCfg.customNote.trim(),
              ]
                .filter(Boolean)
                .join(' / ');
              const normRot = optics.sensorRotationLocked
                ? 0
                : ((optics.sensorRotationDeg % 360) + 360) % 360;
              const previewRot = captionCfg.showRotation
                ? normRot > 0.05 && normRot < 359.95
                  ? `J2000 · 지평 회전 ${Math.round(normRot)}°`
                  : 'J2000 적도좌표'
                : '';
              const hasPreviewRow1 = Boolean(previewRow1Left || previewRow1Right);
              const hasPreviewRow2 = Boolean(
                previewRow2Left || previewRot || captionCfg.showNoxChartBrand
              );

              return (
                <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
                  <div
                    className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border transition-colors ${sectionHeaderCls(
                      isSectionOpen('optics_sensor_caption')
                    )}`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSection('optics_sensor_caption')}
                      aria-expanded={isSectionOpen('optics_sensor_caption')}
                      className={`flex-1 flex items-center gap-1 min-w-0 text-left font-semibold whitespace-nowrap tracking-[-0.05em] cursor-pointer ${ui.textPrimary}`}
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                          isSectionOpen('optics_sensor_caption')
                        )} ${isSectionOpen('optics_sensor_caption') ? '' : '-rotate-90'}`}
                      />
                      <Image className="w-3.5 h-3.5 shrink-0" />
                      <span>촬영센서 PNG 하단 설명</span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isModified && (
                        <button
                          type="button"
                          onClick={() =>
                            updateCaption({ ...DEFAULT_SENSOR_EXPORT_CAPTION })
                          }
                          title="하단 설명 항목을 기본값으로 되돌립니다"
                          className={`inline-flex items-center gap-0.5 text-[9.5px] tracking-[-0.04em] underline underline-offset-2 ${ui.accentText} hover:opacity-80`}
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>기본값</span>
                        </button>
                      )}
                      <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
                        {enabledCount}/{toggleItems.length}
                      </span>
                    </div>
                  </div>

                  {isSectionOpen('optics_sensor_caption') && (
                    <div className={`space-y-2 ${sectionBodyCls}`}>
                      <p
                        className={`text-[9.5px] leading-snug tracking-[-0.03em] break-keep ${ui.textMuted}`}
                      >
                        촬영센서 화각 PNG 저장 시 사진 하단 여백에 포함할 설명 항목을 선택합니다.
                      </p>

                      {/* 2-Column Checkbox Grid */}
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                        {toggleItems.map((item) => (
                          <label
                            key={item.key}
                            className={`flex items-center justify-between gap-1.5 px-2 py-1 border rounded text-[10.5px] cursor-pointer select-none transition-colors ${
                              captionCfg[item.key] ? ui.panelMuted : ui.panel
                            } ${ui.border}`}
                          >
                            <span
                              className={`truncate tracking-[-0.04em] ${
                                captionCfg[item.key] ? ui.textPrimary : ui.textMuted
                              }`}
                            >
                              {item.label}
                            </span>
                            <input
                              type="checkbox"
                              checked={captionCfg[item.key]}
                              onChange={(e) =>
                                updateCaption({ [item.key]: e.target.checked })
                              }
                              className={`w-3.5 h-3.5 shrink-0 cursor-pointer ${
                                theme === 'red' ? 'accent-red-600' : 'accent-cyan-500'
                              }`}
                            />
                          </label>
                        ))}
                      </div>

                      {/* Custom Note / Photographer Input */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <label
                            htmlFor="sensor-caption-custom-note"
                            className={`text-[10px] font-medium tracking-[-0.04em] ${ui.textSecondary}`}
                          >
                            추가 메모 · 촬영자 표기
                          </label>
                          {captionCfg.customNote.length > 0 && (
                            <button
                              type="button"
                              onClick={() => updateCaption({ customNote: '' })}
                              className={`text-[9.5px] tracking-[-0.04em] underline underline-offset-2 ${ui.textMuted} hover:opacity-80`}
                            >
                              지우기
                            </button>
                          )}
                        </div>
                        <input
                          id="sensor-caption-custom-note"
                          type="text"
                          maxLength={80}
                          value={captionCfg.customNote}
                          onChange={(e) => updateCaption({ customNote: e.target.value })}
                          placeholder="예: 촬영자 홍길동 · 듀얼밴드 필터"
                          className={`w-full px-2 py-1.5 text-[10.5px] border rounded focus:outline-none ${ui.input}`}
                        />
                      </div>

                      {/* Live Mini Preview of PNG Footer Bar */}
                      <div className="space-y-1">
                        <div className={`text-[9.5px] font-medium tracking-[-0.04em] ${ui.textMuted}`}>
                          하단 설명 미리보기
                        </div>
                        {hasPreviewRow1 || hasPreviewRow2 ? (
                          <div className="rounded border border-slate-300 bg-white px-2 py-1.5 text-slate-900 space-y-0.5 shadow-inner">
                            {hasPreviewRow1 && (
                              <div className="flex items-baseline justify-between gap-2 text-[9px] leading-tight">
                                <span className="font-bold text-slate-900 truncate">
                                  {previewRow1Left}
                                </span>
                                {previewRow1Right && (
                                  <span className="font-mono text-[8.5px] text-slate-600 shrink-0 truncate max-w-[48%]">
                                    {previewRow1Right}
                                  </span>
                                )}
                              </div>
                            )}
                            {hasPreviewRow2 && (
                              <div className="flex items-baseline justify-between gap-2 text-[8.5px] leading-tight">
                                <span className="text-slate-600 truncate">
                                  {previewRow2Left}
                                </span>
                                {(previewRot || captionCfg.showNoxChartBrand) && (
                                  <span className="shrink-0 whitespace-nowrap text-[8px] text-slate-500">
                                    {previewRot}
                                    {previewRot && captionCfg.showNoxChartBrand ? ' · ' : ''}
                                    {captionCfg.showNoxChartBrand && (
                                      <>
                                        <span>Created with </span>
                                        <span className="font-bold text-slate-900">NoxChart</span>
                                      </>
                                    )}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div
                            className={`rounded border border-dashed px-2 py-1.5 text-center text-[9.5px] ${ui.border} ${ui.textMuted}`}
                          >
                            하단 설명 없음 (천체 사진만 저장)
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* DWARF Smart Telescope Connection & Quick Control Module */}
            {dwarf && (() => {
              const isDwarfOpen = openSections.optics_dwarf_control ?? true;
              const { status, prefs, setPrefs, busyAction, actionNotice, setActionNotice } = dwarf;
              const isConnected = status.connectionState === 'connected';
              const isConnecting = status.connectionState === 'connecting' || busyAction === 'connect';
              const stateText =
                status.connectionState === 'connected'
                  ? `${status.isSimulated ? '시뮬레이션' : '연결됨'}${
                      status.batteryPct !== null ? ` · ${status.batteryPct}%` : ''
                    }`
                  : status.connectionState === 'connecting'
                  ? '연결 중'
                  : status.connectionState === 'occupied'
                  ? '점유 충돌'
                  : status.connectionState === 'error'
                  ? '오류'
                  : '미연결';
              const rotText =
                status.rotationDeg !== null
                  ? `${status.rotationDeg.toFixed(0)}°`
                  : status.rotationLocked
                  ? '잠김'
                  : status.rotationErrorCode === -14511
                  ? '리셋실패'
                  : status.rotationErrorCode === -14520
                  ? '원점필요'
                  : '—';
              const pitchText =
                status.pitchDeg !== null ? `${status.pitchDeg.toFixed(0)}°` : '—';

              const selectedGotoPayload = (() => {
                if (!selected) return null;
                const coords = resolveSelectedCenterCoords(selected, observer.timestampMs);
                const raHours = ((coords.ra / 15) % 24 + 24) % 24;
                const label =
                  selected.kind === 'dso'
                    ? selected.data.koName
                      ? `${selected.data.id} (${selected.data.koName})`
                      : selected.data.id
                    : selected.kind === 'planet'
                    ? selected.data.koName || selected.data.name || selected.data.id
                    : selected.kind === 'double'
                    ? selected.data.koName || selected.data.name || selected.data.disc
                    : selected.data.koName || selected.data.name || selected.data.id;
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
                  selected.kind === 'planet' && solarIds.has(selected.data.id)
                    ? selected.data.id
                    : undefined;
                return {
                  name: label,
                  raHours,
                  decDeg: coords.dec,
                  solarSystemId,
                  lat: observer.lat,
                  lon: observer.lon,
                };
              })();

              return (
                <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
                  <div
                    className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border transition-colors ${sectionHeaderCls(
                      isDwarfOpen
                    )}`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setOpenSections((prev) => ({
                          ...prev,
                          optics_dwarf_control: !(prev.optics_dwarf_control ?? true),
                        }))
                      }
                      aria-expanded={isDwarfOpen}
                      className={`flex-1 flex items-center gap-1 min-w-0 text-left font-semibold whitespace-nowrap tracking-[-0.05em] cursor-pointer ${ui.textPrimary}`}
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                          isDwarfOpen
                        )} ${isDwarfOpen ? '' : '-rotate-90'}`}
                      />
                      <Telescope className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
                      <span className="truncate">망원경 연결 · 제어 (DWARF)</span>
                    </button>
                    <span
                      className={`font-mono text-[9.5px] tabular-nums shrink-0 ${
                        isConnected ? ui.accentText : ui.textMuted
                      }`}
                    >
                      {stateText}
                    </span>
                  </div>

                  {isDwarfOpen && (
                    <div className={`space-y-2 ${sectionBodyCls}`}>
                      {/* Host & Model Connection Row */}
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={prefs.host}
                            disabled={isConnected || isConnecting}
                            onChange={(e) =>
                              setPrefs((prev) => ({ ...prev, host: e.target.value }))
                            }
                            placeholder="192.168.88.1"
                            aria-label="DWARF 망원경 IP 주소"
                            className={`flex-1 min-w-0 px-2 py-1 border font-mono text-[10.5px] rounded ${ui.input}`}
                          />
                          <select
                            value={prefs.modelOverride}
                            disabled={isConnected || isConnecting}
                            onChange={(e) =>
                              setPrefs((prev) => ({
                                ...prev,
                                modelOverride: e.target.value as 'auto' | DwarfModelKey,
                              }))
                            }
                            aria-label="DWARF 모델 선택"
                            className={`w-[78px] px-1 py-1 border text-[10px] rounded ${ui.input}`}
                          >
                            <option value="auto">자동</option>
                            <option value="dwarfmini">mini</option>
                            <option value="dwarf3">DWARF 3</option>
                            <option value="dwarf2">DWARF II</option>
                          </select>
                          {(() => {
                            const isSaved = prefs.savedHosts.some(
                              (h) => h.host.toLowerCase() === prefs.host.trim().toLowerCase()
                            );
                            return (
                              <button
                                type="button"
                                disabled={!prefs.host.trim()}
                                onClick={() => dwarf.saveHost(prefs.host, undefined, prefs.modelOverride)}
                                title={isSaved ? '이미 저장된 IP (설정 업데이트)' : '현재 IP 주소 저장'}
                                aria-label="현재 망원경 IP 저장"
                                className={`p-1.5 border rounded cursor-pointer disabled:opacity-45 shrink-0 ${
                                  isSaved ? ui.buttonIdle : ui.buttonSave
                                }`}
                              >
                                {isSaved ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <BookmarkPlus className="w-3 h-3" />
                                )}
                              </button>
                            );
                          })()}
                        </div>

                        {prefs.savedHosts.length > 0 && (
                          <div className="space-y-1">
                            <div className={`text-[9px] font-medium ${ui.textMuted}`}>
                              저장된 연결 IP ({prefs.savedHosts.length})
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {prefs.savedHosts.map((entry) => {
                                const active =
                                  prefs.host.trim().toLowerCase() === entry.host.toLowerCase();
                                return (
                                  <div
                                    key={entry.id}
                                    className={`inline-flex items-center border rounded overflow-hidden text-[9.5px] max-w-full ${
                                      active ? ui.buttonActive : ui.buttonIdle
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      disabled={isConnected || isConnecting}
                                      onClick={() => dwarf.selectSavedHost(entry)}
                                      title={
                                        entry.label
                                          ? `${entry.label} (${entry.host})`
                                          : entry.host
                                      }
                                      className="px-1.5 py-0.5 font-mono truncate max-w-[155px] cursor-pointer disabled:cursor-default"
                                    >
                                      {entry.label ? `${entry.label} · ${entry.host}` : entry.host}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => dwarf.removeSavedHost(entry.id)}
                                      aria-label={`${entry.host} 삭제`}
                                      title="삭제"
                                      className="px-1 py-0.5 border-l border-current/20 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                                    >
                                      <Trash2 className="w-2.5 h-2.5" />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {!isConnected && (
                          <div className="flex items-center gap-1 text-[9.5px]">
                            <button
                              type="button"
                              onClick={() =>
                                setPrefs((prev) => ({ ...prev, host: '192.168.88.1' }))
                              }
                              className={`px-1.5 py-0.5 border font-mono rounded cursor-pointer ${ui.buttonIdle}`}
                            >
                              192.168.88.1
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPrefs((prev) => ({ ...prev, host: '127.0.0.1' }))
                              }
                              className={`px-1.5 py-0.5 border font-mono rounded cursor-pointer ${ui.buttonIdle}`}
                            >
                              127.0.0.1
                            </button>
                            <span className={`ml-auto truncate ${ui.textMuted}`}>
                              DWARF mini · 3 · II
                            </span>
                          </div>
                        )}

                        <div className="flex items-center gap-1">
                          {!isConnected ? (
                            <>
                              <button
                                type="button"
                                disabled={isConnecting || !prefs.host.trim()}
                                onClick={() => void dwarf.connect()}
                                className={`flex-1 py-1.5 px-2 border rounded text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonActive}`}
                              >
                                {isConnecting ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Wifi className="w-3.5 h-3.5" />
                                )}
                                <span>{isConnecting ? '연결 중...' : '망원경 연결'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isConnecting}
                                onClick={() => void dwarf.connectSimulator()}
                                title="실제 장비 없이 DWARF 제어/고투/조이스틱을 테스트합니다"
                                className={`py-1.5 px-2 border rounded text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 shrink-0 ${ui.buttonIdle}`}
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>시뮬레이션</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => void dwarf.disconnect()}
                              className={`flex-1 py-1.5 px-2 border rounded text-[10.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                            >
                              <WifiOff className="w-3.5 h-3.5" />
                              <span>{status.isSimulated ? '시뮬레이션 종료' : '연결 해제'}</span>
                            </button>
                          )}

                          {onOpenDwarfModal && (
                            <button
                              type="button"
                              onClick={onOpenDwarfModal}
                              title="상세 제어 콘솔 창 열기"
                              className={`py-1.5 px-2 border rounded text-[10.5px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${ui.buttonIdle}`}
                            >
                              <Maximize2 className="w-3 h-3" />
                              <span>콘솔</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Photo Save Folder Quick Row */}
                      <div
                        className={`px-2 py-1.5 border rounded flex items-center justify-between gap-1.5 text-[9.5px] ${cardIdleCls}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className={`text-[9px] font-medium ${ui.textMuted}`}>
                            사진 저장 위치
                          </div>
                          <div
                            title={dwarf.photoSaveDir || dwarf.defaultPhotoSaveDir}
                            className={`font-mono truncate ${ui.textPrimary}`}
                          >
                            {dwarf.photoSaveDir || dwarf.defaultPhotoSaveDir || '기본 폴더'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void dwarf.openFolderPicker()}
                          className={`px-1.5 py-1 border rounded text-[9.5px] font-medium flex items-center gap-1 cursor-pointer shrink-0 ${ui.buttonIdle}`}
                        >
                          <FolderOpen className="w-3 h-3" />
                          <span>변경</span>
                        </button>
                      </div>

                      {/* Notice / Error */}
                      {(actionNotice || status.lastError) && (
                        <div
                          className={`px-2 py-1 border rounded flex items-center justify-between gap-1.5 text-[9.5px] leading-snug ${
                            actionNotice?.type === 'ok'
                              ? `${ui.border} ${ui.panelMuted} ${ui.accentText}`
                              : theme === 'white'
                              ? 'border-rose-300 bg-rose-50 text-rose-800'
                              : 'border-rose-500/50 bg-rose-950/35 text-rose-200'
                          }`}
                        >
                          <span className="truncate">
                            {actionNotice?.text || status.lastError}
                          </span>
                          {actionNotice && (
                            <button
                              type="button"
                              onClick={() => setActionNotice(null)}
                              className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Connected Telemetry + Quick Controls */}
                      {isConnected && (
                        <div className="space-y-1.5">
                          <div
                            className={`px-2 py-1.5 border rounded grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[9.5px] tabular-nums ${cardIdleCls}`}
                          >
                            <span className={ui.textMuted}>
                              모델:{' '}
                              <strong className={ui.textPrimary}>
                                {status.modelName || 'DWARF'}
                              </strong>
                            </span>
                            <span className={ui.textMuted}>
                              배터리/온도:{' '}
                              <strong className={ui.textPrimary}>
                                {status.batteryPct !== null ? `${status.batteryPct}%` : '—'}/
                                {status.temperatureC !== null ? `${status.temperatureC}°` : '—'}
                              </strong>
                            </span>
                            <span className={ui.textMuted}>
                              방위/고도:{' '}
                              <strong className={ui.textPrimary}>
                                {rotText}/{pitchText}
                              </strong>
                            </span>
                            <span className={ui.textMuted}>
                              스택:{' '}
                              <strong
                                className={
                                  status.captureState === 1 ? ui.accentText : ui.textPrimary
                                }
                              >
                                {status.captureState === 1
                                  ? `${status.currentFrameCount}/${status.totalFrameCount || '?'} · 스택 ${status.stackedCount}`
                                  : status.trackingState === 1
                                  ? '추적 중'
                                  : '대기'}
                              </strong>
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => void dwarf.prepare(observer.lat, observer.lon)}
                              className={`py-1 px-1.5 border rounded text-[10px] font-medium cursor-pointer disabled:opacity-45 truncate ${
                                status.preparedAt ? ui.buttonActive : ui.buttonIdle
                              }`}
                            >
                              1. 위치·천문 준비
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() =>
                                status.calibrationState === 1 || status.calibrationState === 4
                                  ? void dwarf.stopCalibration()
                                  : void dwarf.startCalibration()
                              }
                              className={`py-1 px-1.5 border rounded text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 truncate ${
                                status.calibrationState === 1 || status.calibrationState === 4
                                  ? ui.buttonActive
                                  : ui.buttonIdle
                              }`}
                            >
                              <RefreshCw className="w-2.5 h-2.5 shrink-0" />
                              <span>
                                {status.calibrationState === 1 || status.calibrationState === 4
                                  ? '정렬 중단'
                                  : '2. 별 정렬'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() =>
                                status.autofocusState === 1
                                  ? void dwarf.stopAutofocus()
                                  : void dwarf.runAutofocus(true)
                              }
                              className={`py-1 px-1.5 border rounded text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 truncate ${
                                status.autofocusState === 1 ? ui.buttonActive : ui.buttonIdle
                              }`}
                            >
                              <Focus className="w-2.5 h-2.5 shrink-0" />
                              <span>
                                {status.autofocusState === 1 ? 'AF 중단' : '빠른 AF'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() =>
                                status.captureState === 1
                                  ? void dwarf.stopCapture()
                                  : void dwarf.startCapture()
                              }
                              className={`py-1 px-1.5 border rounded text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 truncate ${
                                status.captureState === 1 ? ui.buttonActive : ui.buttonIdle
                              }`}
                            >
                              {status.captureState === 1 ? (
                                <>
                                  <Square className="w-2.5 h-2.5 shrink-0" />
                                  <span>촬영 중지</span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-2.5 h-2.5 shrink-0" />
                                  <span>스태킹 시작</span>
                                </>
                              )}
                            </button>
                          </div>

                          {selectedGotoPayload && (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => void dwarf.gotoTarget(selectedGotoPayload)}
                              className={`w-full py-1 px-2 border rounded text-[10px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                            >
                              <Crosshair className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                GoTo → {selectedGotoPayload.name}
                              </span>
                            </button>
                          )}

                          {onToggleDwarfHud && (
                            <button
                              type="button"
                              onClick={onToggleDwarfHud}
                              className={`w-full py-1 px-2 border rounded text-[10px] font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                                dwarfHudOpen ? ui.buttonActive : ui.buttonIdle
                              }`}
                            >
                              <Telescope className="w-3 h-3 shrink-0" />
                              <span>
                                {dwarfHudOpen ? '화면 제어창 숨기기' : '화면 제어창 띄우기'}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        )}

        {tab === 'observer' && (
          <>
            {/* Current Site Summary + Interactive Map Picker */}
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => toggleSection('observer_current')}
                aria-expanded={isSectionOpen('observer_current')}
                className={`w-full font-semibold flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.05em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                  isSectionOpen('observer_current')
                )}`}
              >
                <span className="flex items-center gap-1">
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('observer_current')
                    )} ${isSectionOpen('observer_current') ? '' : '-rotate-90'}`}
                  />
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span>현재 관측지</span>
                </span>
                <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
                  {formatCoordsShort(observer.lat, observer.lon)}
                </span>
              </button>

              {isSectionOpen('observer_current') && (
              <div className={`space-y-2 ${sectionBodyCls}`}>

              <div className={`p-2 border rounded-md space-y-2 ${cardIdleCls}`}>
                <div className="flex items-center justify-between gap-1.5">
                  <span className={`text-[11.5px] font-semibold truncate ${ui.textPrimary}`}>
                    {observer.name}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenSiteMap(null)}
                  className={`w-full py-1.5 px-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    theme === 'white'
                      ? 'bg-blue-700 hover:bg-blue-800 text-white border-blue-800'
                      : theme === 'red'
                      ? 'bg-[#7F1D1D] hover:bg-[#991B1B] text-[#FFE0E0] border-[#B91C1C]'
                      : 'bg-[#0094B8] hover:bg-[#00A8D0] text-white border-[#06B6D4]'
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  <MapIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>지도에서 관측지 선택</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className={`block mb-1 whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                    위도 Lat (°)
                  </label>
                  <input
                    type="number"
                    min={-90}
                    max={90}
                    step={0.001}
                    value={Number(observer.lat.toFixed(4))}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val)) {
                        onChangeObserver((p) => ({
                          ...p,
                          name: '사용자 지정',
                          lat: clampLat(val),
                        }));
                      }
                    }}
                    className={`w-full px-2 py-1.5 border font-mono tabular-nums text-[11px] ${ui.input}`}
                    style={{ borderRadius: '4px' }}
                  />
                </div>
                <div>
                  <label className={`block mb-1 whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                    경도 Lon (°)
                  </label>
                  <input
                    type="number"
                    min={-180}
                    max={180}
                    step={0.001}
                    value={Number(observer.lon.toFixed(4))}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val)) {
                        onChangeObserver((p) => ({
                          ...p,
                          name: '사용자 지정',
                          lon: clampLon(val),
                        }));
                      }
                    }}
                    className={`w-full px-2 py-1.5 border font-mono tabular-nums text-[11px] ${ui.input}`}
                    style={{ borderRadius: '4px' }}
                  />
                </div>
              </div>
              </div>
              )}
            </div>

            {/* Saved Observing Sites + Local File Export/Import */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <div
                className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border transition-colors ${sectionHeaderCls(
                  isSectionOpen('observer_saved')
                )}`}
              >
                <button
                  type="button"
                  onClick={() => toggleSection('observer_saved')}
                  aria-expanded={isSectionOpen('observer_saved')}
                  className={`flex-1 font-semibold flex items-center gap-1 min-w-0 text-left whitespace-nowrap tracking-[-0.05em] cursor-pointer ${ui.textPrimary}`}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('observer_saved')
                    )} ${isSectionOpen('observer_saved') ? '' : '-rotate-90'}`}
                  />
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>내 저장 관측지 ({savedSites.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    openSection('observer_saved');
                    setQuickSiteName(observer.name === '사용자 지정' ? '' : observer.name);
                    setQuickSiteNote('');
                    setQuickSaveOpen((v) => !v);
                  }}
                  className={`px-1.5 py-0.5 border text-[10px] font-medium flex items-center gap-0.5 transition-colors shrink-0 ${
                    quickSaveOpen ? ui.buttonActive : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  <BookmarkPlus className="w-3 h-3 shrink-0" />
                  <span>현재 저장</span>
                </button>
              </div>

              {isSectionOpen('observer_saved') && (
              <div className={`space-y-2 ${sectionBodyCls}`}>

              {quickSaveOpen && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleanName =
                      quickSiteName.trim() ||
                      `관측지 (${observer.lat.toFixed(3)}, ${observer.lon.toFixed(3)})`;
                    const newSite: SavedObservingSite = {
                      id: `site_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                      name: cleanName,
                      lat: Number(clampLat(observer.lat).toFixed(6)),
                      lon: Number(clampLon(observer.lon).toFixed(6)),
                      note: quickSiteNote.trim() || undefined,
                      createdAt: Date.now(),
                    };
                    onSaveSite(newSite);
                    onChangeObserver((p) => ({ ...p, name: cleanName }));
                    setQuickSaveOpen(false);
                    showSiteNotice(`"${cleanName}" 관측지가 저장되었습니다.`);
                  }}
                  className={`p-2 border rounded-md space-y-1.5 ${cardIdleCls}`}
                >
                  <input
                    type="text"
                    value={quickSiteName}
                    onChange={(e) => setQuickSiteName(e.target.value)}
                    placeholder="관측지 이름 (예: 양평 벗고개)"
                    className={`w-full px-2 py-1 border rounded text-[11px] ${ui.input}`}
                  />
                  <input
                    type="text"
                    value={quickSiteNote}
                    onChange={(e) => setQuickSiteNote(e.target.value)}
                    placeholder="메모 (선택)"
                    className={`w-full px-2 py-1 border rounded text-[10.5px] ${ui.input}`}
                  />
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="submit"
                      className={`py-1 px-2 border text-[10.5px] font-semibold ${ui.buttonActive}`}
                      style={{ borderRadius: '4px' }}
                    >
                      저장
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickSaveOpen(false)}
                      className={`py-1 px-2 border text-[10.5px] ${ui.buttonIdle}`}
                      style={{ borderRadius: '4px' }}
                    >
                      취소
                    </button>
                  </div>
                </form>
              )}

              {/* Local File Save / Load Buttons */}
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (savedSites.length === 0) {
                      showSiteNotice('저장된 관측지가 없습니다.');
                      return;
                    }
                    downloadObservingSitesFile(savedSites);
                    showSiteNotice(`${savedSites.length}개 관측지를 .json 파일로 저장했습니다.`);
                  }}
                  className={`py-1.5 px-1.5 border text-[10px] tracking-[-0.04em] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer ${ui.buttonSave}`}
                  style={{ borderRadius: '4px' }}
                >
                  <Download className="w-3 h-3 shrink-0" />
                  <span>파일 저장</span>
                </button>
                <button
                  type="button"
                  onClick={() => siteFileInputRef.current?.click()}
                  className={`py-1.5 px-1.5 border text-[10px] tracking-[-0.04em] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer ${ui.buttonLoad}`}
                  style={{ borderRadius: '4px' }}
                >
                  <Upload className="w-3 h-3 shrink-0" />
                  <span>파일 불러오기</span>
                </button>
                <input
                  ref={siteFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      const text = await file.text();
                      const parsed = parseObservingSitesFromJson(text);
                      if (parsed.error) {
                        showSiteNotice(parsed.error);
                        return;
                      }
                      const { addedCount, updatedCount } = onImportSites(parsed.sites);
                      showSiteNotice(
                        `불러오기 완료: 신규 ${addedCount}개${
                          updatedCount > 0 ? ` · 갱신 ${updatedCount}개` : ''
                        }`
                      );
                    } catch {
                      showSiteNotice('파일을 읽는 중 오류가 발생했습니다.');
                    }
                  }}
                  className="hidden"
                />
              </div>

              {siteStatusMsg && (
                <div className={`px-2 py-1 border rounded text-[10px] leading-snug ${cardIdleCls} ${ui.accentText}`}>
                  {siteStatusMsg}
                </div>
              )}

              {savedSites.length === 0 ? (
                <div className={`px-2 py-2.5 border rounded text-[10px] text-center leading-relaxed ${cardIdleCls} ${ui.textMuted}`}>
                  저장된 관측지가 없습니다. 지도에서 선택하거나 현재 위치를 저장해 보세요.
                </div>
              ) : (
                <div className="space-y-1 max-h-44 overflow-y-auto astro-scroll pr-0.5">
                  {savedSites.map((site) => {
                    const isActive =
                      observer.name === site.name &&
                      Math.abs(observer.lat - site.lat) < 0.0005 &&
                      Math.abs(observer.lon - site.lon) < 0.0005;
                    return (
                      <div
                        key={site.id}
                        className={`border flex items-center justify-between gap-1 px-1.5 py-1 transition-colors ${
                          isActive ? ui.buttonActive : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '4px' }}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onChangeObserver((p) => ({
                              ...p,
                              name: site.name,
                              lat: site.lat,
                              lon: site.lon,
                            }))
                          }
                          title={site.name}
                          className="flex-1 text-left min-w-0 py-0.5"
                        >
                          <div className="text-[10.5px] font-medium truncate">
                            {site.name}
                          </div>
                          <div className="font-mono text-[9.5px] tabular-nums opacity-75 truncate">
                            {site.lat.toFixed(3)}°, {site.lon.toFixed(3)}°
                            {site.bortle ? ` · B${site.bortle}` : ''}
                          </div>
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenSiteMap(site)}
                            title="지도에서 보기 / 편집"
                            aria-label={`${site.name} 지도에서 보기`}
                            className="p-1 opacity-75 hover:opacity-100"
                          >
                            <MapIcon className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSite(site.id)}
                            title="삭제"
                            aria-label={`${site.name} 삭제`}
                            className="p-1 opacity-70 hover:opacity-100 hover:text-red-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
              )}
            </div>

            {/* Built-in Observatory Presets */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <div className="flex items-center justify-between gap-1">
                <label
                  htmlFor="preset-site-select"
                  className={`font-semibold text-[10.5px] tracking-[-0.05em] ${ui.textPrimary}`}
                >
                  기본 추천 관측지
                </label>
                <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
                  {SITE_PRESETS.length}곳
                </span>
              </div>
              <select
                id="preset-site-select"
                value={
                  SITE_PRESETS.some((s) => s.name === observer.name) ? observer.name : ''
                }
                onChange={(e) => {
                  const chosen = SITE_PRESETS.find((s) => s.name === e.target.value);
                  if (!chosen) return;
                  onChangeObserver((p) => ({
                    ...p,
                    name: chosen.name,
                    lat: chosen.lat,
                    lon: chosen.lon,
                  }));
                }}
                aria-label="기본 추천 관측지 선택"
                className={`w-full px-2 py-1.5 border text-[10.5px] cursor-pointer ${ui.input}`}
                style={{ borderRadius: '5px' }}
              >
                <option value="">추천 관측지 선택...</option>
                {SITE_PRESETS.map((site) => (
                  <option key={site.name} value={site.name}>
                    {site.name} ({site.lat.toFixed(2)}°, {site.lon.toFixed(2)}°)
                  </option>
                ))}
              </select>
            </div>

            {/* Observing Site Bortle Scale Light Pollution Effect */}
            {(() => {
              const siteEstBortle = estimateSiteBortleClass(
                observer.lat,
                observer.lon,
                observer.name
              ).bortle;
              const currentBortle = clampBortleClass(observer.bortleClass ?? siteEstBortle);
              const info = getBortleInfo(currentBortle);
              const estInfo = getBortleInfo(siteEstBortle);
              const isManualOverride = currentBortle !== siteEstBortle;
              return (
                <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
                  <div
                    className={`w-full flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border transition-colors ${sectionHeaderCls(
                      isSectionOpen('observer_bortle')
                    )}`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSection('observer_bortle')}
                      aria-expanded={isSectionOpen('observer_bortle')}
                      className={`flex-1 min-w-0 flex items-center gap-1 font-semibold whitespace-nowrap tracking-[-0.05em] text-left cursor-pointer ${ui.textPrimary}`}
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                          isSectionOpen('observer_bortle')
                        )} ${isSectionOpen('observer_bortle') ? '' : '-rotate-90'}`}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/35"
                        style={{ backgroundColor: info.swatch }}
                        aria-hidden="true"
                      />
                      <span>관측지 보틀 등급 효과</span>
                    </button>
                    <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
                      B{currentBortle}
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(observer.bortleEnabled)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        onChangeObserver((p) => ({ ...p, bortleEnabled: checked }));
                        if (checked) openSection('observer_bortle');
                      }}
                      aria-label="관측지 보틀 등급 효과 활성화"
                      className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                    />
                  </div>

                  {isSectionOpen('observer_bortle') && (
                    <div className={`space-y-2 ${sectionBodyCls}`}>
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className={`truncate tracking-[-0.04em] ${ui.textMuted}`}>
                          관측지 기준:{' '}
                          <strong className={ui.textSecondary}>
                            Bortle {siteEstBortle} ({estInfo.shortLabel})
                          </strong>
                        </span>
                        {isManualOverride && (
                          <button
                            type="button"
                            onClick={() =>
                              onChangeObserver((p) => ({
                                ...p,
                                bortleClass: siteEstBortle,
                              }))
                            }
                            className={`px-1.5 py-0.5 border text-[9.5px] whitespace-nowrap shrink-0 cursor-pointer ${ui.buttonIdle}`}
                            style={{ borderRadius: '4px' }}
                          >
                            관측지 기준
                          </button>
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={`whitespace-nowrap tracking-[-0.04em] ${ui.textSecondary}`}>
                            <span
                              className="inline-block w-2 h-2 rounded-full mr-1 align-middle border border-white/30"
                              style={{ backgroundColor: info.swatch }}
                            />
                            Bortle {currentBortle} · {info.label}
                          </span>
                          <span className={`font-mono tabular-nums ${ui.textMuted}`}>
                            NELM {info.nelm.toFixed(1)}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={9}
                          step={1}
                          value={currentBortle}
                          onChange={(e) =>
                            onChangeObserver((p) => ({
                              ...p,
                              bortleClass: clampBortleClass(Number(e.target.value)),
                            }))
                          }
                          aria-label="관측지 보틀 등급 조절 (1~9)"
                          className="w-full h-1.5 accent-cyan-500 cursor-pointer"
                        />
                        <div className="grid grid-cols-9 gap-0.5">
                          {BORTLE_SCALE.map((b) => {
                            const active = currentBortle === b.bortle;
                            return (
                              <button
                                key={b.bortle}
                                type="button"
                                title={`Bortle ${b.bortle}: ${b.label} (SQM ${b.sqm})`}
                                onClick={() =>
                                  onChangeObserver((p) => ({
                                    ...p,
                                    bortleClass: b.bortle,
                                  }))
                                }
                                className={`py-1 px-0 border text-[9.5px] font-mono tabular-nums text-center cursor-pointer ${
                                  active ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '3px' }}
                              >
                                {b.bortle}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div
                        className={`px-2 py-1.5 border text-[9.5px] space-y-0.5 ${ui.border} ${ui.textMuted}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <div className="flex items-center justify-between font-mono tabular-nums">
                          <span>SQM {info.sqm}</span>
                          <span>은하수 {Math.round(info.milkyWayAlpha * 100)}%</span>
                        </div>
                        <div className="tracking-[-0.04em]">{info.milkyWayDesc}</div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Minimum Altitude Filter */}
            <div className={`pt-2 border-t ${ui.divider} space-y-1.5`}>
              <button
                type="button"
                onClick={() => toggleSection('observer_alt')}
                aria-expanded={isSectionOpen('observer_alt')}
                className={`w-full font-semibold flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.05em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                  isSectionOpen('observer_alt')
                )}`}
              >
                <span className="flex items-center gap-1">
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                      isSectionOpen('observer_alt')
                    )} ${isSectionOpen('observer_alt') ? '' : '-rotate-90'}`}
                  />
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  <span>고도 기반 관측 필터</span>
                </span>
                <span className={`font-mono text-[9.5px] tabular-nums ${ui.textMuted}`}>
                  {observer.minAltitudeDeg > -90 ? `≥${observer.minAltitudeDeg}°` : '전체'}
                </span>
              </button>
              {isSectionOpen('observer_alt') && (
              <div className={`space-y-2 ${sectionBodyCls}`}>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    onChangeObserver((p) => ({ ...p, minAltitudeDeg: -90 }));
                    onChangeLayers((p) => ({
                      ...p,
                      showTerrain: false,
                    }));
                  }}
                  className={`w-full py-1 px-1.5 border text-[10px] tracking-[-0.05em] font-medium whitespace-nowrap cursor-pointer ${
                    observer.minAltitudeDeg === -90 ? ui.buttonActive : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  <span>전체 (필터 해제)</span>
                </button>
                <div className="grid grid-cols-6 gap-0.5">
                  {[
                    { val: 0, lbl: '≥0°' },
                    { val: 10, lbl: '≥10°' },
                    { val: 15, lbl: '≥15°' },
                    { val: 20, lbl: '≥20°' },
                    { val: 25, lbl: '≥25°' },
                    { val: 30, lbl: '≥30°' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => {
                        onChangeObserver((p) => ({ ...p, minAltitudeDeg: opt.val }));
                        onChangeLayers((p) => ({
                          ...p,
                          showTerrain: false,
                        }));
                      }}
                      className={`py-1.5 px-0.5 border text-[9.5px] tracking-[-0.06em] font-mono tabular-nums whitespace-nowrap shrink-0 cursor-pointer ${
                        observer.minAltitudeDeg === opt.val ? ui.buttonActive : ui.buttonIdle
                      }`}
                      style={{ borderRadius: '4px' }}
                    >
                      {opt.lbl}
                    </button>
                  ))}
                </div>
              </div>
              <label
                className={`flex items-center justify-between gap-1.5 py-0.5 ${
                  observer.minAltitudeDeg === -90
                    ? 'cursor-pointer'
                    : 'opacity-45 cursor-not-allowed'
                }`}
              >
                <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textSecondary}`}>
                  지형 표시
                </span>
                <input
                  type="checkbox"
                  checked={observer.minAltitudeDeg === -90 && layers.showTerrain}
                  disabled={observer.minAltitudeDeg !== -90}
                  onChange={(e) =>
                    onChangeLayers((p) => ({ ...p, showTerrain: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 shrink-0 accent-cyan-500"
                />
              </label>
              {observer.minAltitudeDeg > -90 && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeObserver((p) => ({ ...p, highlightAboveMinAlt: false }))
                      }
                      className={`py-1.5 px-1 border text-[10.5px] tracking-[-0.05em] font-medium whitespace-nowrap shrink-0 ${
                        !observer.highlightAboveMinAlt ? ui.buttonActive : ui.buttonIdle
                      }`}
                      style={{ borderRadius: '4px' }}
                    >
                      기준 미달 숨김
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeObserver((p) => ({ ...p, highlightAboveMinAlt: true }))
                      }
                      className={`py-1.5 px-1 border text-[10.5px] tracking-[-0.05em] font-medium whitespace-nowrap shrink-0 ${
                        observer.highlightAboveMinAlt ? ui.buttonActive : ui.buttonIdle
                      }`}
                      style={{ borderRadius: '4px' }}
                    >
                      희미하게 표시
                    </button>
                  </div>
                  <p className={`text-[10px] tracking-[-0.04em] leading-snug ${ui.textMuted}`}>
                    항성·DSO·성운 등고선에 고도 {observer.minAltitudeDeg}° 필터가 적용되며 성도에 최소고도 기준선이 표시됩니다.
                  </p>
                </div>
              )}
              </div>
              )}
            </div>
          </>
        )}

        {tab === 'settings' && (() => {
          const activeAuthNotice = authError || (syncStatus === 'error' ? syncError : null);
          const displayName =
            authUser?.displayName || authUser?.email?.split('@')[0] || '사용자';
          const initialChar = displayName.trim().charAt(0).toUpperCase() || 'U';
          const lastSyncLabel = lastSyncedAt
            ? (() => {
                const d = new Date(lastSyncedAt);
                return `${String(d.getHours()).padStart(2, '0')}:${String(
                  d.getMinutes()
                ).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
              })()
            : '';
          const syncText =
            syncStatus === 'loading'
              ? '불러오는 중...'
              : syncStatus === 'checking'
              ? '동기화 확인 중...'
              : syncStatus === 'saving' || syncStatus === 'pending'
              ? '클라우드 저장 중...'
              : syncStatus === 'updated'
              ? `최신 데이터 반영됨${lastSyncLabel ? ` (${lastSyncLabel})` : ''}`
              : syncStatus === 'saved'
              ? `클라우드 저장됨${lastSyncLabel ? ` (${lastSyncLabel})` : ''}`
              : syncStatus === 'error'
              ? '동기화 오류'
              : '실시간 동기화 준비됨';

          const SETTINGS_SECTION_IDS = [
            'settings_account',
            'settings_translate',
            'settings_theme',
            'settings_notation',
            'settings_font',
            'settings_sidebar_pin',
            'settings_header_toolbar',
            'settings_star_catalog',
            'settings_mpc_asteroids',
            'settings_mpc_comets',
            'settings_supernovae',
            'settings_layer_backup',
            'settings_logs',
          ] as const;
          const allSettingsOpen = SETTINGS_SECTION_IDS.every((id) => isSectionOpen(id));
          const anySettingsOpen = SETTINGS_SECTION_IDS.some((id) => isSectionOpen(id));
          const setAllSettingsSections = (open: boolean) =>
            setOpenSections((prev) => {
              const next = { ...prev };
              for (const id of SETTINGS_SECTION_IDS) next[id] = open;
              return next;
            });

          const activeThemePreset =
            UI_THEME_PRESETS.find((p) => p.id === uiThemePreset) ?? UI_THEME_PRESETS[0];

          return (
            <div className="space-y-2">
              {/* Quick Expand All / Collapse All bar for Settings subsections */}
              <div className="flex items-center justify-between gap-1.5 px-0.5">
                <span className={`text-[10px] font-medium ${ui.textMuted}`}>
                  소제목 클릭으로 접기·펼치기
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={allSettingsOpen}
                    onClick={() => setAllSettingsSections(true)}
                    className={`px-1.5 py-0.5 border rounded text-[9.5px] font-medium transition-colors ${
                      allSettingsOpen
                        ? `${ui.buttonIdle} opacity-45 cursor-not-allowed`
                        : `${ui.buttonIdle} cursor-pointer`
                    }`}
                  >
                    모두 펼치기
                  </button>
                  <button
                    type="button"
                    disabled={!anySettingsOpen}
                    onClick={() => setAllSettingsSections(false)}
                    className={`px-1.5 py-0.5 border rounded text-[9.5px] font-medium transition-colors ${
                      !anySettingsOpen
                        ? `${ui.buttonIdle} opacity-45 cursor-not-allowed`
                        : `${ui.buttonIdle} cursor-pointer`
                    }`}
                  >
                    모두 접기
                  </button>
                </div>
              </div>

              {/* 1. Account & Cloud Sync Section */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => toggleSection('settings_account')}
                  aria-expanded={isSectionOpen('settings_account')}
                  className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                    isSectionOpen('settings_account')
                  )}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                        isSectionOpen('settings_account')
                      )} ${isSectionOpen('settings_account') ? '' : '-rotate-90'}`}
                    />
                    <Cloud className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">계정 · 클라우드 동기화</span>
                  </span>
                  <span className={`text-[9.5px] font-normal truncate max-w-[82px] shrink-0 ${authUser ? ui.accentText : ui.textMuted}`}>
                    {!authReady ? '확인 중' : authUser ? displayName : '미로그인'}
                  </span>
                </button>

                {isSectionOpen('settings_account') && (
                  <div className={`space-y-2.5 ${sectionBodyCls}`}>
                    {!authReady ? (
                      <div className={`flex items-center gap-2 py-2 text-[10.5px] ${ui.textMuted}`}>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>로그인 상태 확인 중...</span>
                      </div>
                    ) : !authUser ? (
                      <div className="space-y-2">
                        <p className={`text-[10px] leading-relaxed break-keep ${ui.textMuted}`}>
                          Google 계정으로 로그인하면 관측지, 장비, 관측목록, 챌린지, 그리기, 관측기록 및 설정이 여러 기기에 실시간 동기화됩니다.
                        </p>
                        <button
                          type="button"
                          onClick={onLogin}
                          disabled={authBusy}
                          className={`w-full py-2 px-3 rounded-md border flex items-center justify-center gap-2 text-[11.5px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                            theme === 'white'
                              ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50 shadow-xs'
                              : theme === 'red'
                              ? 'bg-[#260404] border-[#7F1D1D] text-[#FF6B6B] hover:bg-[#380707]'
                              : 'bg-[#122038] border-cyan-500/50 text-slate-100 hover:bg-[#1A2D4F]'
                          }`}
                        >
                          {authBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          ) : (
                            <svg viewBox="0 0 18 18" className="w-4 h-4 shrink-0" aria-hidden="true">
                              {theme === 'red' ? (
                                <path
                                  fill="#FF5A5A"
                                  d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615zM9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18zM3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332zM9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
                                />
                              ) : (
                                <>
                                  <path
                                    fill="#4285F4"
                                    d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"
                                  />
                                  <path
                                    fill="#34A853"
                                    d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
                                  />
                                  <path
                                    fill="#FBBC05"
                                    d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
                                  />
                                  <path
                                    fill="#EA4335"
                                    d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
                                  />
                                </>
                              )}
                            </svg>
                          )}
                          <span>Google 로그인</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          {authUser.photoURL ? (
                            <img
                              src={authUser.photoURL}
                              alt={displayName}
                              referrerPolicy="no-referrer"
                              className={`w-8 h-8 rounded-full object-cover shrink-0 border ${
                                theme === 'red'
                                  ? 'border-[#7F1D1D] opacity-80 sepia hue-rotate-[-50deg]'
                                  : theme === 'white'
                                  ? 'border-slate-300'
                                  : 'border-cyan-400/50'
                              }`}
                            />
                          ) : (
                            <span
                              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                theme === 'white'
                                  ? 'bg-blue-600 text-white'
                                  : theme === 'red'
                                  ? 'bg-[#7F1D1D] text-[#FCA5A5]'
                                  : 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                              }`}
                            >
                              {initialChar}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className={`text-[11.5px] font-semibold truncate ${ui.textPrimary}`}>
                              {displayName}
                            </div>
                            {authUser.email && (
                              <div className={`text-[10px] truncate ${ui.textMuted}`}>
                                {authUser.email}
                              </div>
                            )}
                          </div>
                        </div>

                        <div
                          className={`px-2 py-1.5 rounded border flex items-center gap-1.5 text-[10px] ${
                            syncStatus === 'error'
                              ? theme === 'white'
                                ? 'bg-rose-50 border-rose-200 text-rose-700'
                                : theme === 'red'
                                ? 'bg-[#2A0505] border-[#7F1D1D] text-[#FF6B6B]'
                                : 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                              : theme === 'white'
                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-700'
                              : theme === 'red'
                              ? 'bg-[#1A0303] border-[#5A1212] text-[#EF4444]'
                              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          }`}
                        >
                          {syncStatus === 'loading' ||
                          syncStatus === 'checking' ||
                          syncStatus === 'saving' ||
                          syncStatus === 'pending' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : syncStatus === 'error' ? (
                            <CloudAlert className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <CloudCheck className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate font-medium">{syncText}</span>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={onManualSync}
                            disabled={authBusy}
                            className={`py-1.5 px-2 border rounded text-[10.5px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                          >
                            <Cloud className="w-3.5 h-3.5 shrink-0" />
                            <span>지금 동기화</span>
                          </button>
                          <button
                            type="button"
                            onClick={onLogout}
                            disabled={authBusy}
                            className={`py-1.5 px-2 border rounded text-[10.5px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
                          >
                            <LogOut className="w-3.5 h-3.5 shrink-0" />
                            <span>로그아웃</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {activeAuthNotice && (
                      <div
                        className={`p-2 rounded border text-[10px] leading-snug flex items-start gap-1.5 ${
                          theme === 'white'
                            ? 'bg-rose-50 border-rose-300 text-rose-800'
                            : theme === 'red'
                            ? 'bg-[#2A0505] border-[#991B1B] text-[#FCA5A5]'
                            : 'bg-amber-500/10 border-amber-500/50 text-amber-200'
                        }`}
                      >
                        <CloudAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="flex-1 break-keep">{activeAuthNotice}</span>
                        <button
                          type="button"
                          onClick={onDismissAuthError}
                          aria-label="오류 닫기"
                          className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Left & Right Sidebar Pin Lock Toggle */}
              <div className="space-y-1.5">
                <div
                  className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border transition-colors ${sectionHeaderCls(
                    isSectionOpen('settings_sidebar_pin')
                  )}`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSection('settings_sidebar_pin')}
                    aria-expanded={isSectionOpen('settings_sidebar_pin')}
                    className={`flex-1 font-semibold text-[11px] flex items-center gap-1.5 min-w-0 text-left whitespace-nowrap tracking-[-0.04em] cursor-pointer ${ui.textPrimary}`}
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                        isSectionOpen('settings_sidebar_pin')
                      )} ${isSectionOpen('settings_sidebar_pin') ? '' : '-rotate-90'}`}
                    />
                    <Pin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">좌우 사이드바 고정</span>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sidebarsPinned}
                    aria-label="좌우 사이드바 고정 토글"
                    onClick={() => onChangeSidebarsPinned(!sidebarsPinned)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                      sidebarsPinned
                        ? theme === 'white'
                          ? 'bg-blue-600 border-blue-700'
                          : theme === 'red'
                          ? 'bg-red-700 border-red-500'
                          : 'bg-cyan-500 border-cyan-400'
                        : theme === 'white'
                        ? 'bg-slate-300 border-slate-400'
                        : theme === 'red'
                        ? 'bg-red-950/70 border-red-900'
                        : 'bg-slate-800 border-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        sidebarsPinned ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                {isSectionOpen('settings_sidebar_pin') && (
                  <div className={sectionBodyCls}>
                    <p className={`text-[10px] leading-relaxed break-keep ${ui.textMuted}`}>
                      {sidebarsPinned
                        ? '고정 활성화됨: 평소에는 탭이 숨겨져 있으며, 화면 좌우 가장자리에 마우스를 가까이 대면 나타나는 탭을 클릭해 메뉴를 여닫습니다.'
                        : '비활성화됨: 화면 양끝에 마우스를 올리면 자동으로 열리고 벗어나면 닫힙니다.'}
                    </p>
                  </div>
                )}

                {/* 1.4b. Push Star Chart When Sidebars Open */}
                <label
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border transition-colors cursor-pointer ${sectionHeaderCls(
                    sidebarsPushChart
                  )}`}
                  title="활성화하면 좌우 사이드바가 열릴 때 성도를 덮지 않고 옆으로 밀어냅니다."
                >
                  <span
                    className={`flex items-center gap-1.5 min-w-0 font-semibold text-[11px] whitespace-nowrap tracking-[-0.04em] ${ui.textPrimary}`}
                  >
                    <PanelLeft className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">사이드바 밀어내기</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={sidebarsPushChart}
                    onChange={(e) => onChangeSidebarsPushChart(e.target.checked)}
                    aria-label="사이드바 밀어내기"
                    className="w-3.5 h-3.5 shrink-0 accent-cyan-500 cursor-pointer"
                  />
                </label>
              </div>

              {/* 1.5. Real-Time UI Translation (Default: Korean) */}
              {(() => {
                const activeLangOpt =
                  UI_LANGUAGE_OPTIONS.find((o) => o.code === liveTranslation.lang) ??
                  UI_LANGUAGE_OPTIONS[0];
                return (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => toggleSection('settings_translate')}
                      aria-expanded={isSectionOpen('settings_translate')}
                      className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                        isSectionOpen('settings_translate')
                      )}`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <ChevronDown
                          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                            isSectionOpen('settings_translate')
                          )} ${isSectionOpen('settings_translate') ? '' : '-rotate-90'}`}
                        />
                        {liveTranslation.translating ? (
                          <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                        ) : (
                          <Languages className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">실시간 번역</span>
                      </span>
                      <span
                        data-no-translate="true"
                        className={`text-[9.5px] font-normal truncate max-w-[92px] shrink-0 ${
                          liveTranslation.lang !== 'ko' ? ui.accentText : ui.textMuted
                        }`}
                      >
                        {activeLangOpt.nativeName}
                        {activeLangOpt.isDefault ? ' (기본)' : ''}
                      </span>
                    </button>

                    {isSectionOpen('settings_translate') && (
                      <div className={`space-y-2 ${sectionBodyCls}`}>
                        <p className={`text-[10px] leading-relaxed break-keep ${ui.textMuted}`}>
                          메뉴·천체 정보·설정을 선택한 언어로 실시간 번역합니다. 기본 언어는 한국어이며, 다른 언어를 선택하면 성도 천체 이름 표기도 함께 전환됩니다.
                        </p>
                        <div className="grid grid-cols-2 gap-1" data-no-translate="true">
                          {UI_LANGUAGE_OPTIONS.map((opt) => {
                            const active = liveTranslation.lang === opt.code;
                            return (
                              <button
                                key={opt.code}
                                type="button"
                                onClick={() => handleSelectUiLanguage(opt.code)}
                                className={`px-2 py-1.5 border rounded text-[10.5px] flex items-center justify-between gap-1 transition-colors cursor-pointer ${
                                  active ? ui.buttonActive : ui.buttonIdle
                                }`}
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-mono text-[9.5px] opacity-80 shrink-0">
                                    {opt.shortBadge}
                                  </span>
                                  <span className="truncate font-medium">
                                    {opt.nativeName}
                                  </span>
                                </span>
                                {active ? (
                                  <Check className="w-3 h-3 shrink-0" />
                                ) : opt.isDefault ? (
                                  <span className="text-[9px] opacity-65 shrink-0">기본</span>
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                        {liveTranslation.lang !== 'ko' && (
                          <div className="flex items-center justify-between gap-1.5 pt-0.5">
                            <span className={`text-[9.5px] ${ui.textMuted}`}>
                              {liveTranslation.translating
                                ? `실시간 번역 적용 중... (${liveTranslation.pendingCount})`
                                : '번역 캐시 적용됨'}
                            </span>
                            <button
                              type="button"
                              onClick={() => clearTranslationCache()}
                              className={`px-2 py-0.5 border rounded text-[9.5px] transition-colors cursor-pointer ${ui.buttonIdle}`}
                            >
                              번역 캐시 초기화
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 2. Screen Theme Preset Selector (9 Curated Presets + Red Night-Vision Intensity) */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => toggleSection('settings_theme')}
                  aria-expanded={isSectionOpen('settings_theme')}
                  className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                    isSectionOpen('settings_theme')
                  )}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                        isSectionOpen('settings_theme')
                      )} ${isSectionOpen('settings_theme') ? '' : '-rotate-90'}`}
                    />
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">화면 테마</span>
                  </span>
                  <span className={`text-[9.5px] font-normal truncate max-w-[105px] shrink-0 ${ui.textMuted}`}>
                    {activeThemeIsCustom ? '사용자 테마' : activeThemePreset.name}
                  </span>
                </button>

                {/* 9 Curated UI Theme Presets + Saved User Custom Theme (Dropdown Selector) */}
                {isSectionOpen('settings_theme') && (() => {
                  const activePreset = activeThemePreset;
                  const isRedNightActive = uiThemePreset === 'red-night' || theme === 'red';
                  const customBasePreset = userCustomTheme
                    ? getUiThemePreset(userCustomTheme.basePresetId)
                    : activePreset;
                  const customAccent = getUserCustomThemeAccentPreview(
                    userCustomTheme,
                    customBasePreset.accent
                  );
                  return (
                    <div className={`space-y-1.5 ${sectionBodyCls}`}>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setThemePresetDropdownOpen((o) => !o)}
                          aria-expanded={themePresetDropdownOpen}
                          aria-haspopup="listbox"
                          className={`w-full flex items-center justify-between gap-1.5 px-2 py-1.5 border rounded-md text-left transition-colors cursor-pointer ${ui.input}`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="inline-flex items-center shrink-0 rounded overflow-hidden border"
                              style={{ borderColor: activePreset.border }}
                              aria-hidden="true"
                            >
                              <span
                                className="w-2 h-3.5 block"
                                style={{ backgroundColor: activePreset.bgMain }}
                              />
                              <span
                                className="w-2 h-3.5 block"
                                style={{ backgroundColor: activePreset.bgSurface }}
                              />
                              <span
                                className="w-2 h-3.5 block"
                                style={{
                                  backgroundColor: activeThemeIsCustom
                                    ? customAccent
                                    : activePreset.accent,
                                }}
                              />
                            </span>
                            <span className={`text-[10.5px] font-semibold truncate ${ui.textPrimary}`}>
                              {activeThemeIsCustom
                                ? `사용자 테마 (${activePreset.name})`
                                : `${activePreset.order}. ${activePreset.name}`}
                            </span>
                          </span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${ui.textMuted} ${
                              themePresetDropdownOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        {themePresetDropdownOpen && (
                          <div
                            role="listbox"
                            aria-label="테마 프리셋 선택"
                            className={`mt-1 border rounded-md p-1 space-y-1 max-h-[300px] overflow-y-auto astro-scroll shadow-md ${ui.panel}`}
                          >
                            {userCustomTheme && (
                              <button
                                type="button"
                                role="option"
                                aria-selected={activeThemeIsCustom}
                                onClick={() => {
                                  onSelectUserCustomTheme();
                                  setThemePresetDropdownOpen(false);
                                }}
                                className={`w-full text-left p-1.5 border rounded transition-colors cursor-pointer space-y-0.5 ${
                                  activeThemeIsCustom
                                    ? ui.buttonActive
                                    : `${ui.panelMuted} ${ui.border} hover:opacity-95`
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className="inline-flex items-center shrink-0 rounded overflow-hidden border"
                                      style={{ borderColor: customBasePreset.border }}
                                      aria-hidden="true"
                                    >
                                      <span
                                        className="w-2 h-3 block"
                                        style={{ backgroundColor: customBasePreset.bgMain }}
                                      />
                                      <span
                                        className="w-2 h-3 block"
                                        style={{ backgroundColor: customBasePreset.bgSurface }}
                                      />
                                      <span
                                        className="w-2 h-3 block"
                                        style={{ backgroundColor: customAccent }}
                                      />
                                    </span>
                                    <span
                                      className={`text-[10px] font-semibold truncate ${
                                        activeThemeIsCustom ? '' : ui.textPrimary
                                      }`}
                                    >
                                      사용자 테마
                                    </span>
                                  </span>
                                  <span
                                    className={`text-[8.5px] shrink-0 px-1 py-0.5 rounded border ${
                                      activeThemeIsCustom
                                        ? 'border-current/40 bg-black/10'
                                        : `${ui.border} ${ui.textMuted}`
                                    }`}
                                  >
                                    자동 저장
                                  </span>
                                </div>
                                <p
                                  className={`text-[9px] leading-snug break-keep ${
                                    activeThemeIsCustom ? 'opacity-95' : ui.textSecondary
                                  }`}
                                >
                                  {customBasePreset.name} 기반 · 사용자가 변경한 색상 및 표시 설정을 저장합니다.
                                </p>
                              </button>
                            )}
                            {UI_THEME_PRESETS.map((preset) => {
                              const isActive = !activeThemeIsCustom && uiThemePreset === preset.id;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  role="option"
                                  aria-selected={isActive}
                                  onClick={() => {
                                    onChangeUiThemePreset(preset.id);
                                    setThemePresetDropdownOpen(false);
                                  }}
                                  className={`w-full text-left p-1.5 border rounded transition-colors cursor-pointer space-y-0.5 ${
                                    isActive
                                      ? ui.buttonActive
                                      : `${ui.panelMuted} ${ui.border} hover:opacity-95`
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="flex items-center gap-1.5 min-w-0">
                                      <span
                                        className="inline-flex items-center shrink-0 rounded overflow-hidden border"
                                        style={{ borderColor: preset.border }}
                                        aria-hidden="true"
                                      >
                                        <span
                                          className="w-2 h-3 block"
                                          style={{ backgroundColor: preset.bgMain }}
                                        />
                                        <span
                                          className="w-2 h-3 block"
                                          style={{ backgroundColor: preset.bgSurface }}
                                        />
                                        <span
                                          className="w-2 h-3 block"
                                          style={{ backgroundColor: preset.accent }}
                                        />
                                      </span>
                                      <span
                                        className={`text-[10px] font-semibold truncate ${
                                          isActive ? '' : ui.textPrimary
                                        }`}
                                      >
                                        {preset.order}. {preset.name}
                                      </span>
                                    </span>
                                    <span
                                      className={`text-[8.5px] shrink-0 px-1 py-0.5 rounded border ${
                                        isActive
                                          ? 'border-current/40 bg-black/10'
                                          : `${ui.border} ${ui.textMuted}`
                                      }`}
                                    >
                                      {preset.subtitle}
                                    </span>
                                  </div>
                                  <div
                                    className={`flex items-center justify-between gap-1 text-[8.5px] font-mono ${
                                      isActive ? 'opacity-90' : ui.textMuted
                                    }`}
                                  >
                                    <span>
                                      {preset.bgMain} / {preset.bgSurface}
                                    </span>
                                    <span className="inline-flex items-center gap-1 shrink-0">
                                      <span
                                        className="w-2 h-2 rounded-full inline-block border border-white/30"
                                        style={{ backgroundColor: preset.accent }}
                                      />
                                      <span>{preset.accentName}</span>
                                    </span>
                                  </div>
                                  <p
                                    className={`text-[9px] leading-snug break-keep ${
                                      isActive ? 'opacity-95' : ui.textSecondary
                                    }`}
                                  >
                                    {preset.description}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {!themePresetDropdownOpen && (
                        <div
                          className={`p-1.5 border rounded space-y-0.5 ${ui.panelMuted} ${ui.border}`}
                        >
                          <div className={`flex items-center justify-between gap-1 text-[9px] font-mono ${ui.textMuted}`}>
                            <span>
                              {activePreset.bgMain} / {activePreset.bgSurface}
                            </span>
                            <span className="inline-flex items-center gap-1 shrink-0">
                              <span
                                className="w-2 h-2 rounded-full inline-block border border-white/30"
                                style={{
                                  backgroundColor: activeThemeIsCustom
                                    ? customAccent
                                    : activePreset.accent,
                                }}
                              />
                              <span>
                                {activeThemeIsCustom ? '사용자 테마' : activePreset.accentName}
                              </span>
                            </span>
                          </div>
                          <p className={`text-[9.5px] leading-snug break-keep ${ui.textSecondary}`}>
                            {activeThemeIsCustom
                              ? `${activePreset.name} 테마를 기반으로 사용자가 변경한 색상·표시 설정이 자동 저장되고 있습니다.`
                              : activePreset.description}
                          </p>
                          {!activeThemeIsCustom && (
                            <p className={`text-[9px] leading-snug break-keep ${ui.textMuted}`}>
                              색상이나 표시 설정을 변경하면 자동으로 사용자 테마로 저장됩니다.
                            </p>
                          )}
                        </div>
                      )}

                      {isRedNightActive && (
                        <div className={`pt-2 border-t space-y-1.5 ${ui.divider}`}>
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className={`font-medium ${ui.textSecondary}`}>적색 정도</span>
                            <div className="flex items-center gap-1.5">
                              <span className={`font-mono tabular-nums font-semibold ${ui.textPrimary}`}>
                                {redIntensity}%
                              </span>
                              {redIntensity !== 50 && (
                                <button
                                  type="button"
                                  onClick={() => onChangeRedIntensity(50)}
                                  title="적색 정도 기본값(50%) 복원"
                                  className={`px-1 py-0.5 border rounded text-[9px] cursor-pointer ${ui.buttonIdle}`}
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
                            onChange={(e) => onChangeRedIntensity(Number(e.target.value))}
                            aria-label="적색 정도 조절"
                            className="w-full h-1.5 cursor-pointer accent-red-600"
                          />
                          <div className={`flex items-center justify-between text-[9px] ${ui.textMuted}`}>
                            <span>연하게 (밝음)</span>
                            <span>표준</span>
                            <span>진하게 (암적응)</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* 3. Font Family & Font Size +/- with Auto Single-Line Condensation */}
              {(() => {
                const fontMetrics = getUiFontSizeMetrics(uiFontSizeStep);
                const canDec = fontMetrics.step > UI_FONT_SIZE_MIN_STEP;
                const canInc = fontMetrics.step < UI_FONT_SIZE_MAX_STEP;
                return (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => toggleSection('settings_font')}
                      aria-expanded={isSectionOpen('settings_font')}
                      className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                        isSectionOpen('settings_font')
                      )}`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <ChevronDown
                          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                            isSectionOpen('settings_font')
                          )} ${isSectionOpen('settings_font') ? '' : '-rotate-90'}`}
                        />
                        <Type className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">글꼴 및 크기</span>
                      </span>
                      <span className={`font-mono text-[9.5px] tabular-nums shrink-0 ${ui.textMuted}`}>
                        {fontMetrics.pct}%
                      </span>
                    </button>

                    {isSectionOpen('settings_font') && (
                      <div className={`space-y-2.5 ${sectionBodyCls}`}>
                        {(uiFontFamily !== 'default' || fontMetrics.step !== 0) && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                onChangeUiFontFamily('default');
                                onChangeUiFontSizeStep(0);
                              }}
                              title="글꼴 및 크기를 기본값으로 복원"
                              className={`px-1.5 py-0.5 border rounded text-[9.5px] cursor-pointer ${ui.buttonIdle}`}
                            >
                              기본 복원
                            </button>
                          </div>
                        )}

                        {/* Font Family Selector */}
                        <div className="space-y-1">
                          <div className={`text-[10px] font-medium ${ui.textSecondary}`}>글꼴</div>
                          <select
                            value={uiFontFamily}
                            onChange={(e) => onChangeUiFontFamily(e.target.value as UiFontFamily)}
                            aria-label="화면 글꼴 선택"
                            className={`w-full px-2 py-1.5 border rounded text-[11px] focus:outline-none cursor-pointer ${ui.input}`}
                          >
                            {UI_FONT_OPTIONS.map((opt) => (
                              <option
                                key={opt.id}
                                value={opt.id}
                                style={{ fontFamily: opt.cssFamily }}
                              >
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Font Size - / Actual Size / + / 100% */}
                        <div className={`pt-2 border-t space-y-1.5 ${ui.divider}`}>
                          <div className={`text-[10px] font-medium ${ui.textSecondary}`}>글꼴 크기</div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!canDec}
                              onClick={() =>
                                onChangeUiFontSizeStep(clampUiFontSizeStep(fontMetrics.step - 1))
                              }
                              title="글꼴 크기 작게 (-)"
                              aria-label="글꼴 크기 줄이기"
                              className={`w-8 py-1.5 border rounded text-[11px] font-semibold flex items-center justify-center shrink-0 transition-colors ${
                                canDec
                                  ? `${ui.buttonIdle} cursor-pointer`
                                  : `${ui.buttonIdle} opacity-40 cursor-not-allowed`
                              }`}
                            >
                              <Minus className="w-3.5 h-3.5 shrink-0" />
                            </button>
                            <div
                              className={`flex-1 min-w-0 py-1.5 px-1.5 border rounded text-center font-mono tabular-nums text-[11px] font-semibold ${ui.panelMuted} ${ui.border} ${ui.textPrimary}`}
                              title="현재 글꼴 크기"
                            >
                              {fontMetrics.pct}%
                            </div>
                            <button
                              type="button"
                              disabled={!canInc}
                              onClick={() =>
                                onChangeUiFontSizeStep(clampUiFontSizeStep(fontMetrics.step + 1))
                              }
                              title="글꼴 크기 크게 (+)"
                              aria-label="글꼴 크기 키우기"
                              className={`w-8 py-1.5 border rounded text-[11px] font-semibold flex items-center justify-center shrink-0 transition-colors ${
                                canInc
                                  ? `${ui.buttonIdle} cursor-pointer`
                                  : `${ui.buttonIdle} opacity-40 cursor-not-allowed`
                              }`}
                            >
                              <Plus className="w-3.5 h-3.5 shrink-0" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onChangeUiFontSizeStep(0)}
                              title="글꼴 크기 기본(100%)으로 초기화"
                              aria-label="글꼴 크기 100%로 초기화"
                              className={`px-2 py-1.5 border rounded text-[10.5px] font-mono tabular-nums font-medium shrink-0 transition-colors cursor-pointer ${ui.buttonActive}`}
                            >
                              <span>100%</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 5. Map Projection (투영법) */}
              {(() => {
                const activeProjection = view.projection ?? 'hybrid';
                const activeProjInfo = getProjectionModeInfo(activeProjection);
                const isOpen = isSectionOpen('settings_projection');
                return (
                  <div id="settings-projection-section" className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => toggleSection('settings_projection')}
                      aria-expanded={isOpen}
                      className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                        isOpen
                      )}`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <ChevronDown
                          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                            isOpen
                          )} ${isOpen ? '' : '-rotate-90'}`}
                        />
                        <Globe2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">투영법</span>
                      </span>
                      <span className={`text-[9.5px] font-normal shrink-0 tracking-[-0.04em] ${ui.textMuted}`}>
                        {activeProjInfo.shortLabel}
                      </span>
                    </button>

                    {isOpen && (
                      <div
                        role="radiogroup"
                        aria-label="천구 투영법 선택"
                        className={`space-y-1 ${sectionBodyCls}`}
                      >
                        {PROJECTION_MODES.map((mode) => {
                          const isSelected = activeProjection === mode.id;
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              title={mode.description}
                              onClick={() =>
                                onChangeView((p) => ({
                                  ...p,
                                  projection: mode.id,
                                }))
                              }
                              className={`w-full flex items-start gap-2 px-2 py-1.5 rounded border text-left transition-colors cursor-pointer ${
                                isSelected ? ui.buttonActive : ui.buttonIdle
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`mt-1 w-2 h-2 rounded-full shrink-0 border transition-colors ${
                                  isSelected
                                    ? 'bg-current border-current'
                                    : 'bg-transparent border-current opacity-35'
                                }`}
                              />
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center justify-between gap-1.5">
                                  <span className="text-[10.5px] font-semibold leading-tight tracking-[-0.03em] truncate">
                                    {mode.label}
                                  </span>
                                  <span className="font-mono text-[9px] opacity-75 shrink-0">
                                    {mode.code}
                                  </span>
                                </span>
                                <span className="block text-[9px] leading-snug opacity-75 mt-0.5 tracking-[-0.02em]">
                                  {mode.description}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 5.2. Top Menu Bar Item Customization */}
              {(() => {
                const visibleToolbarCount = HEADER_TOOLBAR_ITEMS.filter(
                  (it) => headerToolbarVisibility[it.id]
                ).length;
                const toggleToolbarItem = (id: HeaderToolbarItemId) => {
                  onChangeHeaderToolbarVisibility((prev) => ({
                    ...prev,
                    [id]: !prev[id],
                  }));
                };
                return (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => toggleSection('settings_header_toolbar')}
                      aria-expanded={isSectionOpen('settings_header_toolbar')}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border font-semibold text-[11px] text-left whitespace-nowrap tracking-[-0.04em] transition-colors cursor-pointer ${sectionHeaderCls(
                        isSectionOpen('settings_header_toolbar')
                      )} ${ui.textPrimary}`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <ChevronDown
                          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                            isSectionOpen('settings_header_toolbar')
                          )} ${isSectionOpen('settings_header_toolbar') ? '' : '-rotate-90'}`}
                        />
                        <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">상단 메뉴바 설정</span>
                      </span>
                      <span className={`font-mono text-[10px] tabular-nums shrink-0 ${ui.textMuted}`}>
                        {visibleToolbarCount}/{HEADER_TOOLBAR_ITEMS.length}
                      </span>
                    </button>

                    {isSectionOpen('settings_header_toolbar') && (
                      <div className={`${sectionBodyCls} space-y-2`}>
                        <p className={`text-[10px] leading-relaxed break-keep ${ui.textMuted}`}>
                          {headerEditMode
                            ? '편집 모드: 상단 메뉴바의 아이콘이나 아래 목록을 마우스로 드래그하여 순서를 바꿀 수 있습니다.'
                            : '상단 메뉴바에 표시할 아이콘과 도구를 선택합니다. 편집을 누르면 마우스 드래그로 위치를 바꿀 수 있습니다.'}
                        </p>
                        <div className="grid grid-cols-4 gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeHeaderToolbarVisibility(() => ({
                                ...DEFAULT_HEADER_TOOLBAR_VISIBILITY,
                              }))
                            }
                            className={`py-1 px-1 border rounded text-[9.5px] font-medium whitespace-nowrap tracking-[-0.04em] cursor-pointer transition-colors ${ui.buttonIdle}`}
                          >
                            전체표시
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeHeaderToolbarVisibility(() => {
                                const minimal = {} as HeaderToolbarVisibility;
                                for (const it of HEADER_TOOLBAR_ITEMS) {
                                  minimal[it.id] =
                                    it.id === 'quickSearch' ||
                                    it.id === 'coordSystem' ||
                                    it.id === 'magLimit' ||
                                    it.id === 'themeMenu' ||
                                    it.id === 'rightTools' ||
                                    it.id === 'account';
                                }
                                return minimal;
                              })
                            }
                            className={`py-1 px-1 border rounded text-[9.5px] font-medium whitespace-nowrap tracking-[-0.04em] cursor-pointer transition-colors ${ui.buttonIdle}`}
                          >
                            간편구성
                          </button>
                          <button
                            type="button"
                            aria-pressed={headerEditMode}
                            onClick={() => onChangeHeaderEditMode(!headerEditMode)}
                            className={`py-1 px-1 border rounded text-[9.5px] font-medium whitespace-nowrap tracking-[-0.04em] cursor-pointer transition-colors ${
                              headerEditMode ? ui.buttonActive : ui.buttonIdle
                            }`}
                          >
                            편집
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onChangeHeaderToolbarVisibility(() => ({
                                ...DEFAULT_HEADER_TOOLBAR_VISIBILITY,
                              }));
                              onChangeHeaderToolbarOrder(() => [...DEFAULT_HEADER_TOOLBAR_ORDER]);
                              onChangeHeaderEditMode(false);
                            }}
                            className={`py-1 px-1 border rounded text-[9.5px] font-medium whitespace-nowrap tracking-[-0.04em] cursor-pointer transition-colors ${ui.buttonIdle}`}
                          >
                            기본값
                          </button>
                        </div>
                        <div className="space-y-1 max-h-60 overflow-y-auto astro-scroll pr-0.5">
                          {headerToolbarOrder.map((id) => {
                            const item = HEADER_TOOLBAR_ITEM_MAP[id];
                            if (!item) return null;
                            const checked = headerToolbarVisibility[item.id];
                            const isDragging = draggingToolbarListId === item.id;
                            const isDropBefore =
                              headerEditMode &&
                              dragOverToolbarList?.id === item.id &&
                              dragOverToolbarList.side === 'before';
                            const isDropAfter =
                              headerEditMode &&
                              dragOverToolbarList?.id === item.id &&
                              dragOverToolbarList.side === 'after';
                            return (
                              <div
                                key={item.id}
                                draggable={headerEditMode}
                                onDragStart={(e) => {
                                  if (!headerEditMode) return;
                                  setDraggingToolbarListId(item.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', item.id);
                                }}
                                onDragOver={(e) => {
                                  if (!headerEditMode) return;
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = 'move';
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const side: 'before' | 'after' =
                                    e.clientY < rect.top + rect.height * 0.5 ? 'before' : 'after';
                                  if (
                                    dragOverToolbarList?.id !== item.id ||
                                    dragOverToolbarList?.side !== side
                                  ) {
                                    setDragOverToolbarList({ id: item.id, side });
                                  }
                                }}
                                onDrop={(e) => {
                                  if (!headerEditMode) return;
                                  e.preventDefault();
                                  const srcId = (draggingToolbarListId ||
                                    e.dataTransfer.getData('text/plain')) as HeaderToolbarItemId;
                                  if (srcId && srcId !== item.id) {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const side: 'before' | 'after' =
                                      e.clientY < rect.top + rect.height * 0.5 ? 'before' : 'after';
                                    onChangeHeaderToolbarOrder((prev) =>
                                      reorderHeaderToolbar(prev, srcId, item.id, side)
                                    );
                                  }
                                  setDraggingToolbarListId(null);
                                  setDragOverToolbarList(null);
                                }}
                                onDragEnd={() => {
                                  setDraggingToolbarListId(null);
                                  setDragOverToolbarList(null);
                                }}
                                className={`relative flex items-center justify-between gap-2 px-2 py-1 rounded border text-[10.5px] transition-colors ${
                                  headerEditMode
                                    ? `cursor-grab active:cursor-grabbing ${
                                        isDragging ? 'opacity-40' : ''
                                      }`
                                    : 'cursor-pointer'
                                } ${
                                  checked
                                    ? `${ui.panelMuted} ${ui.border} ${ui.textPrimary}`
                                    : `border-transparent ${ui.textMuted} hover:bg-[var(--ui-bg-hover)]`
                                }`}
                                onClick={() => {
                                  if (!headerEditMode) toggleToolbarItem(item.id);
                                }}
                              >
                                {isDropBefore && (
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute -top-0.5 left-1 right-1 h-0.5 rounded-full bg-[var(--ui-accent)]"
                                  />
                                )}
                                <span className="flex items-center gap-1.5 min-w-0">
                                  {headerEditMode && (
                                    <GripVertical
                                      className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`}
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span className="truncate">{item.label}</span>
                                </span>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={() => toggleToolbarItem(item.id)}
                                  className="w-3.5 h-3.5 shrink-0 cursor-pointer"
                                />
                                {isDropAfter && (
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute -bottom-0.5 left-1 right-1 h-0.5 rounded-full bg-[var(--ui-accent)]"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 5.5. Unified Download Storage Folder (별 목록 · 소행성 · 혜성 통합 저장) */}
              <div className={`p-2 rounded-md border space-y-1.5 ${ui.panelMuted} ${ui.border}`}>
                <div className="flex items-center justify-between gap-1.5 text-[10.5px]">
                  <span className={`flex items-center gap-1.5 font-semibold ${ui.textPrimary}`}>
                    <HardDrive className="w-3.5 h-3.5 shrink-0" />
                    <span>통합 다운로드 저장 폴더</span>
                  </span>
                  <span
                    className={`font-mono text-[9.5px] truncate ${
                      localStarState.folderStatus === 'connected'
                        ? ui.accentText
                        : ui.textMuted
                    }`}
                  >
                    {localStarState.folderStatus === 'connected'
                      ? localStarState.folderDisplayName || '문서/noxchart'
                      : localStarState.folderStatus === 'needs-permission'
                      ? '재연결 필요'
                      : serverDownloadInfo
                      ? serverDownloadInfo.rootDir
                      : '브라우저 영구저장'}
                  </span>
                </div>
                <p className={`text-[9.5px] leading-relaxed break-keep ${ui.textMuted}`}>
                  별 목록(stars) · 소행성(asteroids) · 혜성(comets) 다운로드 데이터를 하나의 폴더에서 함께 저장·동기화합니다.
                </p>
                {/* One-tap update hub: 별 목록 · 소행성 · 혜성 · 초신성 */}
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      {
                        group: 'stars' as const,
                        icon: <StarIcon className="w-4 h-4" />,
                        label: '별 목록',
                        status: localStarState.downloading
                          ? `${localStarState.downloading.tier}단계 받는 중`
                          : `${localStarState.installedTiers.length}/${STAR_CATALOG_TIERS.length}단계`,
                        busy: Boolean(localStarState.downloading),
                        title: localStarState.downloading
                          ? '별 목록 다운로드 진행 중 (자세히 보기)'
                          : nextStarTier
                          ? `${nextStarTier.tier}단계 별 목록 받기 (${nextStarTier.estSizeLabel} · ${nextStarTier.estStarsLabel})`
                          : '모든 단계 설치됨 (자세히 보기)',
                        onClick: () => {
                          if (!isSectionOpen('settings_star_catalog')) toggleSection('settings_star_catalog');
                          if (!localStarState.downloading && nextStarTier) {
                            void handleDownloadStarTier(nextStarTier.tier);
                          }
                        },
                      },
                      {
                        group: 'asteroids' as const,
                        icon: <Orbit className="w-4 h-4" />,
                        label: '소행성',
                        status: mpcSyncing ? '갱신 중' : mpcMeta ? `${mpcMeta.totalCount}개` : '기본',
                        busy: mpcSyncing,
                        title: 'IAU MPC 밝은 소행성 궤도요소 최신으로 갱신',
                        onClick: () => void handleSyncMpcAsteroids(),
                      },
                      {
                        group: 'comets' as const,
                        icon: <Sparkles className="w-4 h-4" />,
                        label: '혜성',
                        status: cometSyncing
                          ? '갱신 중'
                          : cometMeta
                          ? `${cometMeta.totalCount}개`
                          : `${getBuiltinCometCount()}개`,
                        busy: cometSyncing,
                        title: 'IAU MPC 혜성 궤도요소 최신으로 갱신',
                        onClick: () => void handleSyncMpcComets(),
                      },
                      {
                        group: 'supernovae' as const,
                        icon: <Zap className="w-4 h-4" />,
                        label: '초신성',
                        status: snSyncing ? '갱신 중' : snMeta ? `${snMeta.totalCount}개` : '미수신',
                        busy: snSyncing,
                        title: '최신 초신성 목록(Rochester) 받아오기',
                        onClick: () => void handleSyncSupernovae(),
                      },
                    ]
                  ).map((tile) => (
                    <button
                      key={tile.group}
                      type="button"
                      onClick={tile.onClick}
                      disabled={tile.busy && tile.group !== 'stars'}
                      title={tile.title}
                      aria-label={tile.title}
                      className={`min-w-0 border flex flex-col items-center justify-center gap-0.5 pt-1.5 pb-1 px-0.5 cursor-pointer disabled:cursor-wait ${
                        tile.busy ? act : ui.buttonIdle
                      }`}
                      style={{ borderRadius: '7px' }}
                    >
                      <span className="relative shrink-0 flex items-center justify-center">
                        {tile.busy ? <Loader2 className="w-4 h-4 animate-spin" /> : tile.icon}
                        {!tile.busy && (
                          <RefreshCw className="w-2 h-2 absolute -right-1.5 -bottom-0.5 opacity-70" aria-hidden="true" />
                        )}
                      </span>
                      <span className="text-[9px] font-semibold leading-none max-w-full truncate">{tile.label}</span>
                      <span className="text-[8px] font-mono tabular-nums leading-none opacity-75 max-w-full truncate">
                        {tile.status}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Verified download sources */}
                <div className="flex items-center gap-1 flex-wrap">
                  <span className={`flex items-center gap-0.5 text-[9px] ${ui.textMuted}`}>
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                    <span>출처</span>
                  </span>
                  {(['stars', 'asteroids', 'comets', 'supernovae'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setDataSourcesOpen((cur) => (cur === g ? null : g))}
                      aria-pressed={dataSourcesOpen === g}
                      className={`px-1.5 py-0.5 border text-[9px] cursor-pointer ${
                        dataSourcesOpen === g ? act : ui.buttonIdle
                      }`}
                      style={{ borderRadius: '4px' }}
                    >
                      {g === 'stars' ? '별' : g === 'asteroids' ? '소행성' : g === 'comets' ? '혜성' : '초신성'}
                    </button>
                  ))}
                </div>
                {dataSourcesOpen && (
                  <div className={`border divide-y ${ui.border} ${ui.divider}`} style={{ borderRadius: '5px' }}>
                    <div className={`px-2 py-1 text-[9.5px] font-semibold ${ui.textPrimary}`}>
                      {DATA_SOURCE_GROUP_LABELS[dataSourcesOpen]} · 실패 시 위에서부터 자동 전환
                    </div>
                    {getDataSources(dataSourcesOpen).map((src, idx) => (
                      <div key={src.id} className="px-2 py-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-[9.5px] font-medium truncate ${ui.textPrimary}`}>
                            {idx + 1}. {src.label}
                          </span>
                          <span
                            className={`text-[8px] px-1 border shrink-0 ${
                              src.status === 'verified'
                                ? theme === 'red'
                                  ? 'text-red-300 border-red-800'
                                  : 'text-emerald-400 border-emerald-500/40'
                                : `${ui.textMuted} ${ui.border}`
                            }`}
                            style={{ borderRadius: '3px' }}
                            title={src.status === 'verified' ? '제공처 문서로 주소·테이블 확인됨' : '예비 경로'}
                          >
                            {src.status === 'verified' ? '확인됨' : '예비'}
                          </span>
                        </div>
                        <div className={`text-[8.5px] font-mono break-all leading-snug ${ui.textMuted}`}>
                          {src.url} · {src.target}
                        </div>
                        {src.note && (
                          <div className={`text-[8.5px] leading-snug break-keep ${ui.textMuted}`}>{src.note}</div>
                        )}
                        <a
                          href={src.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={`inline-flex items-center gap-0.5 text-[8.5px] ${ui.accentText} hover:underline`}
                        >
                          <ExternalLink className="w-2.5 h-2.5" />
                          <span>제공처 문서</span>
                        </a>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1">
                  {localStarState.folderStatus === 'connected' ? (
                    <>
                      <button
                        type="button"
                        onClick={handleConnectNoxchartFolder}
                        className={`flex-1 py-1 px-1.5 border rounded text-[9.5px] font-medium flex items-center justify-center gap-1 cursor-pointer ${ui.buttonIdle}`}
                      >
                        <FolderOpen className="w-3 h-3 shrink-0" />
                        <span>폴더 변경</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDisconnectNoxchartFolder}
                        className={`py-1 px-1.5 border rounded text-[9.5px] cursor-pointer ${ui.buttonIdle}`}
                      >
                        해제
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleConnectNoxchartFolder}
                      className={`flex-1 py-1 px-1.5 border rounded text-[9.5px] font-medium flex items-center justify-center gap-1 cursor-pointer ${ui.buttonIdle}`}
                    >
                      <FolderOpen className="w-3 h-3 shrink-0" />
                      <span>
                        {localStarState.folderStatus === 'needs-permission'
                          ? '통합 폴더 다시 연결'
                          : '통합 저장 폴더 연결'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleOpenStarPackPicker}
                    title="통합 폴더(문서/noxchart/stars 등)에서 .noxstars 별 파일 불러오기"
                    className={`py-1 px-1.5 border rounded text-[9.5px] font-medium flex items-center justify-center gap-1 shrink-0 cursor-pointer ${ui.buttonLoad}`}
                  >
                    <Upload className="w-3 h-3 shrink-0" />
                    <span>별 불러오기</span>
                  </button>
                  <input
                    ref={starPackFileInputRef}
                    type="file"
                    accept=".noxstars"
                    multiple
                    onChange={handleImportStarPackFiles}
                    className="hidden"
                  />
                </div>
                {starPackNotice && !isSectionOpen('settings_star_catalog') && (
                  <div
                    className={`text-[9.5px] leading-snug break-keep ${
                      starPackNotice.isError
                        ? theme === 'white'
                          ? 'text-red-600'
                          : 'text-red-400'
                        : ui.accentText
                    }`}
                  >
                    {starPackNotice.text}
                  </div>
                )}
              </div>

              {/* 6. Stellarium-Style Tiered Local Star Catalog Downloader */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => toggleSection('settings_star_catalog')}
                  aria-expanded={isSectionOpen('settings_star_catalog')}
                  className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                    isSectionOpen('settings_star_catalog')
                  )}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                        isSectionOpen('settings_star_catalog')
                      )} ${isSectionOpen('settings_star_catalog') ? '' : '-rotate-90'}`}
                    />
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">별 목록 업데이트</span>
                  </span>
                  <span className={`font-mono text-[9.5px] tabular-nums shrink-0 ${ui.accentText}`}>
                    {localStarState.downloading
                      ? '받는 중...'
                      : `${localStarState.installedTiers.length}/${STAR_CATALOG_TIERS.length}단계`}
                  </span>
                </button>

                {isSectionOpen('settings_star_catalog') && (
                  <div className={`space-y-2.5 ${sectionBodyCls}`}>
                    <p className={`text-[10px] leading-relaxed break-keep ${ui.textMuted}`}>
                      단계별로 별 목록을 통합 다운로드 폴더(stars)에 내려받아 더 어두운 별까지 빠르게 표시합니다. 기본 내장(8.0등급) 외 확장 팩을 영구 보관할 수 있습니다.
                    </p>

                    {/* Download Mirror / Route Selector (Server 5-Mirrors + Direct Browser CORS for GitHub Pages) */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[9.5px]">
                        <span className={ui.textMuted}>다운로드 경로 (실패 시 자동 전환)</span>
                      </div>
                      <select
                        value={localStarState.mirrorMode}
                        disabled={Boolean(localStarState.downloading)}
                        onChange={(e) => setStarPackMirrorMode(e.target.value as StarPackMirrorMode)}
                        className={`w-full px-2 py-1 border rounded text-[10px] ${ui.input} disabled:opacity-50`}
                      >
                        {STAR_PACK_MIRROR_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* GitHub Fast Mirror URL (Repo / Releases / Raw / Pages) */}
                    <div className={`p-2 rounded border space-y-1.5 ${ui.panelMuted} ${ui.border}`}>
                      <div className="flex items-center justify-between gap-1 text-[9.5px]">
                        <span className={`font-semibold ${ui.textPrimary}`}>
                          GitHub 고속 다운로드 주소
                        </span>
                        {localStarState.githubMirrorUrl && (
                          <span className={`text-[9px] font-mono ${ui.accentText}`}>연결됨</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={githubMirrorDraft}
                          disabled={Boolean(localStarState.downloading)}
                          onChange={(e) => setGithubMirrorDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveGitHubMirrorUrl();
                            }
                          }}
                          placeholder="owner/repo 또는 GitHub 릴리즈·폴더 URL"
                          className={`flex-1 min-w-0 px-2 py-1 border rounded text-[10px] font-mono ${ui.input}`}
                        />
                        <button
                          type="button"
                          disabled={Boolean(localStarState.downloading)}
                          onClick={handleSaveGitHubMirrorUrl}
                          className={`px-2 py-1 border rounded text-[10px] font-medium shrink-0 cursor-pointer ${ui.buttonIdle}`}
                        >
                          적용
                        </button>
                      </div>
                      <p className={`text-[9px] leading-relaxed break-keep ${ui.textMuted}`}>
                        <span className="font-mono">noxchart_stars_tier1~6.noxstars</span> 파일을 GitHub 저장소(<span className="font-mono">stars/</span>)나 Releases에 올려두면 1~3초 만에 고속 다운로드합니다.
                      </p>
                      {localStarState.githubMirrorUrl && nextStarTier && !localStarState.downloading && (
                        <button
                          type="button"
                          onClick={handleDownloadAllFromGitHub}
                          className={`w-full py-1 px-2 border rounded text-[10px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${ui.buttonActive}`}
                        >
                          <Download className="w-3 h-3" />
                          <span>
                            GitHub에서 남은 {STAR_CATALOG_TIERS.length - localStarState.installedTiers.length}단계 일괄 고속 받기
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Stellarium-Style Sequential Download Button & Metadata */}
                    {localStarState.downloading ? (
                      <div className={`p-2 rounded border space-y-2 ${ui.panelMuted} ${ui.border}`}>
                        <div className="flex items-center justify-between gap-1.5 text-[10.5px]">
                          <span className={`font-semibold flex items-center gap-1.5 ${ui.textPrimary}`}>
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span>
                              {STAR_CATALOG_TIERS.length}개 중 {localStarState.downloading.tier}번째 목록 받는 중
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={cancelStarPackDownload}
                            className={`px-1.5 py-0.5 border rounded text-[9.5px] cursor-pointer ${ui.buttonIdle}`}
                          >
                            취소
                          </button>
                        </div>
                        <div className={`w-full h-1.5 rounded-full overflow-hidden ${theme === 'white' ? 'bg-slate-300' : 'bg-slate-800'}`}>
                          <div
                            className={`h-full transition-all duration-200 ${
                              theme === 'white'
                                ? 'bg-blue-600'
                                : theme === 'red'
                                ? 'bg-red-600'
                                : 'bg-cyan-400'
                            }`}
                            style={{
                              width: `${Math.max(
                                3,
                                Math.round(
                                  (localStarState.downloading.completedChunks /
                                    Math.max(1, localStarState.downloading.totalChunks)) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                        <div className={`text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
                          {localStarState.downloading.statusText}
                        </div>
                      </div>
                    ) : nextStarTier ? (
                      <div className={`p-2 rounded border space-y-2 ${ui.panelMuted} ${ui.border}`}>
                        <button
                          type="button"
                          onClick={() => handleDownloadStarTier(nextStarTier.tier)}
                          className={`w-full py-2 px-2.5 border rounded text-left flex items-center gap-2 transition-colors cursor-pointer ${ui.buttonActive}`}
                        >
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                              theme === 'white'
                                ? 'bg-blue-600 text-white'
                                : theme === 'red'
                                ? 'bg-red-700 text-red-100'
                                : 'bg-emerald-500/90 text-slate-950'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5 stroke-[2.5]" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold leading-tight">
                              {STAR_CATALOG_TIERS.length}개 중 {nextStarTier.tier}번째 목록 받기
                            </div>
                            <div className="text-[9.5px] opacity-85 leading-tight mt-0.5 break-keep">
                              {localStarState.githubMirrorUrl
                                ? 'GitHub 미러에서 단일 파일로 빠르게 내려받기'
                                : '더 많은 별을 볼 수 있게 파일 내려받기'}
                            </div>
                          </div>
                        </button>
                        <div className={`grid grid-cols-1 gap-0.5 text-[10px] px-0.5 ${ui.textSecondary}`}>
                          <div className="flex items-center justify-between gap-1">
                            <span className={ui.textMuted}>다운로드 용량</span>
                            <span className="font-mono tabular-nums font-medium">{nextStarTier.estSizeLabel}</span>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span className={ui.textMuted}>별 개수</span>
                            <span className="font-mono tabular-nums font-medium">{nextStarTier.estStarsLabel}</span>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span className={ui.textMuted}>등급 범위</span>
                            <span className="font-mono tabular-nums font-medium">
                              {nextStarTier.magMin.toFixed(2)} - {nextStarTier.magMax.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`p-2 rounded border text-[10px] flex items-center gap-1.5 ${ui.panelMuted} ${ui.border} ${ui.accentText}`}
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          전체 {STAR_CATALOG_TIERS.length}단계 별 목록이 설치되었습니다 (최대 {localStarState.maxMag.toFixed(2)}등급).
                        </span>
                      </div>
                    )}

                    {/* Installed Local Star Packs List */}
                    {localStarState.installedTiers.length > 0 && (
                      <div className="space-y-1">
                        <div className={`flex items-center justify-between gap-1 text-[9.5px] ${ui.textMuted}`}>
                          <span>
                            설치된 로컬 목록 ({localStarState.totalStars.toLocaleString()}개)
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono tabular-nums">
                              {formatByteSize(localStarState.totalBytes)}
                            </span>
                            <button
                              type="button"
                              onClick={handleExportAllForGitHub}
                              title="설치된 모든 단계(.noxstars)를 GitHub 업로드용으로 일괄 저장"
                              className={`px-1.5 py-0.5 border rounded text-[9px] font-medium cursor-pointer ${ui.buttonIdle}`}
                            >
                              전체 내보내기
                            </button>
                          </div>
                        </div>
                        <div className="space-y-1 max-h-36 overflow-y-auto astro-scroll pr-0.5">
                          {localStarState.installedTiers.map((pack) => (
                            <div
                              key={pack.tier}
                              className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded border text-[9.5px] ${ui.panelMuted} ${ui.border}`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className={`font-semibold flex items-center gap-1 ${ui.textPrimary}`}>
                                  <span>{pack.tier}단계</span>
                                  <span className={`font-mono font-normal ${ui.textMuted}`}>
                                    {pack.magMin.toFixed(2)}~{pack.magMax.toFixed(2)}m
                                  </span>
                                </div>
                                <div className={`font-mono tabular-nums text-[9px] ${ui.textMuted}`}>
                                  {pack.starCount.toLocaleString()}개 · {formatByteSize(pack.byteLength)}
                                  {pack.savedToFolder ? ' · 폴더 저장' : ''}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleExportStarPack(pack.tier)}
                                  title="로컬 파일(.noxstars)로 저장"
                                  className={`p-1 border rounded cursor-pointer ${ui.buttonIdle}`}
                                >
                                  <Download className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveStarPack(pack.tier)}
                                  title={`${pack.tier}단계 목록 삭제`}
                                  className={`p-1 border rounded cursor-pointer ${ui.buttonIdle}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {starPackNotice && (
                      <div
                        className={`text-[10px] leading-snug break-keep ${
                          starPackNotice.isError
                            ? theme === 'white'
                              ? 'text-red-600'
                              : 'text-red-400'
                            : ui.accentText
                        }`}
                      >
                        {starPackNotice.text}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 7. IAU MPC Bright Minor Planets (Soft00Bright.txt) Orbital Elements Update */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => toggleSection('settings_mpc_asteroids')}
                  aria-expanded={isSectionOpen('settings_mpc_asteroids')}
                  className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                    isSectionOpen('settings_mpc_asteroids')
                  )}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                        isSectionOpen('settings_mpc_asteroids')
                      )} ${isSectionOpen('settings_mpc_asteroids') ? '' : '-rotate-90'}`}
                    />
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${mpcSyncing ? 'animate-spin' : ''}`} />
                    <span className="truncate">MPC 밝은 소행성 궤도 갱신</span>
                  </span>
                  <span className={`font-mono text-[9.5px] tabular-nums shrink-0 ${mpcMeta ? ui.accentText : ui.textMuted}`}>
                    {mpcMeta ? `${mpcMeta.totalCount}개` : '기본'}
                  </span>
                </button>

                {isSectionOpen('settings_mpc_asteroids') && (
                  <div className={`space-y-2 ${sectionBodyCls}`}>
                    <p className={`text-[10px] leading-relaxed break-keep ${ui.textMuted}`}>
                      국제천문연맹 소행성센터(MPC)의 최신 Soft00Bright.txt를 내려받아 기존 소행성 궤도 요소를 갱신하고 밝은 소행성을 일괄 추가합니다.
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={mpcSyncing}
                        onClick={handleSyncMpcAsteroids}
                        className={`flex-1 min-w-0 py-1.5 px-1.5 border rounded text-[10px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 ${ui.buttonActive}`}
                      >
                        {mpcSyncing ? (
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        ) : (
                          <RefreshCw className="w-3 h-3 shrink-0" />
                        )}
                        <span className="truncate">
                          {mpcSyncing ? '받는 중...' : '최신 소행성 갱신'}
                        </span>
                      </button>
                      <label
                        title="소행성 궤도 자동갱신 사용"
                        className={`inline-flex items-center gap-1 px-1.5 py-1 border rounded shrink-0 cursor-pointer select-none ${ui.panelMuted} ${ui.border}`}
                      >
                        <input
                          type="checkbox"
                          checked={mpcAutoRefresh.asteroids.enabled}
                          onChange={(e) =>
                            handleToggleMpcAutoRefresh('asteroids', e.target.checked)
                          }
                          aria-label="소행성 자동갱신"
                          className="w-3 h-3 accent-cyan-400 cursor-pointer"
                        />
                        <select
                          value={mpcAutoRefresh.asteroids.interval}
                          onChange={(e) =>
                            handleChangeMpcAutoRefreshInterval(
                              'asteroids',
                              e.target.value as MpcAutoRefreshInterval
                            )
                          }
                          aria-label="소행성 자동갱신 주기"
                          title="소행성 자동갱신 주기"
                          className={`bg-transparent text-[9.5px] font-medium focus:outline-none cursor-pointer ${
                            mpcAutoRefresh.asteroids.enabled ? ui.textPrimary : ui.textMuted
                          }`}
                        >
                          {MPC_AUTO_REFRESH_OPTIONS.map((opt) => (
                            <option
                              key={opt.id}
                              value={opt.id}
                              className={
                                theme === 'white'
                                  ? 'bg-white text-slate-900'
                                  : theme === 'red'
                                  ? 'bg-[#1a0506] text-red-100'
                                  : 'bg-slate-900 text-slate-100'
                              }
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {mpcMeta && (
                        <button
                          type="button"
                          disabled={mpcSyncing}
                          onClick={handleResetMpcAsteroids}
                          title="내장 기본 소행성 궤도로 복원"
                          aria-label="소행성 기본 복원"
                          className={`p-1.5 border rounded shrink-0 cursor-pointer disabled:opacity-60 ${ui.buttonIdle}`}
                        >
                          <RotateCcw className="w-3 h-3 shrink-0" />
                        </button>
                      )}
                    </div>
                    {mpcMeta && (
                      <div className={`px-2 py-1.5 rounded border text-[9.5px] space-y-0.5 ${ui.panelMuted} ${ui.border}`}>
                        <div className={`flex items-center justify-between gap-1 ${ui.textSecondary}`}>
                          <span>기존 갱신 {mpcMeta.updatedExistingCount}개 · 신규 추가 {mpcMeta.addedCount}개</span>
                          {mpcMeta.epochIso && (
                            <span className="font-mono tabular-nums">역기점 {mpcMeta.epochIso}</span>
                          )}
                        </div>
                        <div className={`font-mono tabular-nums text-[9px] ${ui.textMuted}`}>
                          최근 갱신: {new Date(mpcMeta.updatedAt).toLocaleString('ko-KR', { hour12: false })}
                        </div>
                      </div>
                    )}
                    {mpcStatusMsg && (
                      <div
                        className={`text-[10px] leading-snug ${
                          mpcStatusMsg.isError
                            ? theme === 'white'
                              ? 'text-red-600'
                              : 'text-red-400'
                            : ui.accentText
                        }`}
                      >
                        {mpcStatusMsg.text}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 8. IAU MPC Observable Comets (Soft00Cmt.txt / CometEls.txt / cometels.json) Update */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => toggleSection('settings_mpc_comets')}
                  aria-expanded={isSectionOpen('settings_mpc_comets')}
                  className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                    isSectionOpen('settings_mpc_comets')
                  )}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                        isSectionOpen('settings_mpc_comets')
                      )} ${isSectionOpen('settings_mpc_comets') ? '' : '-rotate-90'}`}
                    />
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${cometSyncing ? 'animate-spin' : ''}`} />
                    <span className="truncate">MPC 최신 혜성 궤도 갱신</span>
                  </span>
                  <span className={`font-mono text-[9.5px] tabular-nums shrink-0 ${ui.accentText}`}>
                    {cometMeta ? `${cometMeta.totalCount}개` : `기본 ${getBuiltinCometCount()}개`}
                  </span>
                </button>

                {isSectionOpen('settings_mpc_comets') && (
                  <div className={`space-y-2 ${sectionBodyCls}`}>
                    <p className={`text-[10px] leading-relaxed break-keep ${ui.textMuted}`}>
                      국제천문연맹 소행성센터(MPC)의 공식 혜성 궤도 요소 JSON(cometels.json.gz)을 내려받거나 로컬 파일(.json · .json.gz · Soft00Cmt.txt)을 불러와 태양-혜성 벡터 기반 코마와 이온·먼지 꼬리를 성도에 표시합니다.
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={cometSyncing}
                        onClick={handleSyncMpcComets}
                        className={`flex-1 min-w-0 py-1.5 px-1.5 border rounded text-[10px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 ${ui.buttonActive}`}
                      >
                        {cometSyncing ? (
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        ) : (
                          <RefreshCw className="w-3 h-3 shrink-0" />
                        )}
                        <span className="truncate">
                          {cometSyncing ? '받는 중...' : '최신 혜성 갱신'}
                        </span>
                      </button>
                      <label
                        title="혜성 궤도 자동갱신 사용"
                        className={`inline-flex items-center gap-1 px-1.5 py-1 border rounded shrink-0 cursor-pointer select-none ${ui.panelMuted} ${ui.border}`}
                      >
                        <input
                          type="checkbox"
                          checked={mpcAutoRefresh.comets.enabled}
                          onChange={(e) =>
                            handleToggleMpcAutoRefresh('comets', e.target.checked)
                          }
                          aria-label="혜성 자동갱신"
                          className="w-3 h-3 accent-cyan-400 cursor-pointer"
                        />
                        <select
                          value={mpcAutoRefresh.comets.interval}
                          onChange={(e) =>
                            handleChangeMpcAutoRefreshInterval(
                              'comets',
                              e.target.value as MpcAutoRefreshInterval
                            )
                          }
                          aria-label="혜성 자동갱신 주기"
                          title="혜성 자동갱신 주기"
                          className={`bg-transparent text-[9.5px] font-medium focus:outline-none cursor-pointer ${
                            mpcAutoRefresh.comets.enabled ? ui.textPrimary : ui.textMuted
                          }`}
                        >
                          {MPC_AUTO_REFRESH_OPTIONS.map((opt) => (
                            <option
                              key={opt.id}
                              value={opt.id}
                              className={
                                theme === 'white'
                                  ? 'bg-white text-slate-900'
                                  : theme === 'red'
                                  ? 'bg-[#1a0506] text-red-100'
                                  : 'bg-slate-900 text-slate-100'
                              }
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        disabled={cometSyncing}
                        onClick={() => cometFileInputRef.current?.click()}
                        title="cometels.json / cometels.json.gz / Soft00Cmt.txt 파일 직접 불러오기"
                        aria-label="혜성 파일 불러오기"
                        className={`p-1.5 border rounded shrink-0 cursor-pointer disabled:opacity-60 ${ui.buttonLoad}`}
                      >
                        <Upload className="w-3 h-3 shrink-0" />
                      </button>
                      {cometMeta && (
                        <button
                          type="button"
                          disabled={cometSyncing}
                          onClick={handleResetMpcComets}
                          title="내장 기본 혜성 목록으로 복원"
                          aria-label="혜성 기본 복원"
                          className={`p-1.5 border rounded shrink-0 cursor-pointer disabled:opacity-60 ${ui.buttonIdle}`}
                        >
                          <RotateCcw className="w-3 h-3 shrink-0" />
                        </button>
                      )}
                    </div>
                    {cometMeta && (
                      <div className={`px-2 py-1.5 rounded border text-[9.5px] space-y-0.5 ${ui.panelMuted} ${ui.border}`}>
                        <div className={`flex items-center justify-between gap-1 ${ui.textSecondary}`}>
                          <span className="truncate">{cometMeta.sourceLabel}</span>
                          <span className="font-mono tabular-nums shrink-0">{cometMeta.totalCount}개</span>
                        </div>
                        <div className={`font-mono tabular-nums text-[9px] ${ui.textMuted}`}>
                          최근 갱신: {new Date(cometMeta.updatedAt).toLocaleString('ko-KR', { hour12: false })}
                        </div>
                      </div>
                    )}
                    {cometStatusMsg && (
                      <div
                        className={`text-[10px] leading-snug ${
                          cometStatusMsg.isError
                            ? theme === 'white'
                              ? 'text-red-600'
                              : 'text-red-400'
                            : ui.accentText
                        }`}
                      >
                        {cometStatusMsg.text}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 8.5. Latest Supernovae (Rochester Astronomy) */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => toggleSection('settings_supernovae')}
                  aria-expanded={isSectionOpen('settings_supernovae')}
                  className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                    isSectionOpen('settings_supernovae')
                  )}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                        isSectionOpen('settings_supernovae')
                      )} ${isSectionOpen('settings_supernovae') ? '' : '-rotate-90'}`}
                    />
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${snSyncing ? 'animate-spin' : ''}`} />
                    <span className="truncate">최신 초신성 목록 (Rochester)</span>
                  </span>
                  <span className={`font-mono text-[9.5px] tabular-nums shrink-0 ${ui.accentText}`}>
                    {snMeta ? `${snMeta.totalCount}개` : '대기'}
                  </span>
                </button>

                {isSectionOpen('settings_supernovae') && (
                  <div className={`space-y-2 ${sectionBodyCls}`}>
                    <p className={`text-[10px] leading-relaxed break-keep ${ui.textMuted}`}>
                      Latest Supernovae (Rochester Astronomy · rochesterastronomy.org/supernova.html)에서 현재 관측 가능한 최신 초신성 목록을 가져와 모은하·별자리 정보와 함께 성도에 표시합니다.
                    </p>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={snSyncing}
                        onClick={handleSyncSupernovae}
                        className={`flex-1 min-w-0 py-1.5 px-1.5 border rounded text-[10px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 ${ui.buttonActive}`}
                      >
                        {snSyncing ? (
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        ) : (
                          <RefreshCw className="w-3 h-3 shrink-0" />
                        )}
                        <span className="truncate">
                          {snSyncing ? '받는 중...' : '최신 초신성 갱신'}
                        </span>
                      </button>
                      <label
                        title="최신 초신성 자동갱신 사용"
                        className={`inline-flex items-center gap-1 px-1.5 py-1 border rounded shrink-0 cursor-pointer select-none ${ui.panelMuted} ${ui.border}`}
                      >
                        <input
                          type="checkbox"
                          checked={snAutoRefresh.enabled}
                          onChange={(e) => handleToggleSnAutoRefresh(e.target.checked)}
                          aria-label="초신성 자동갱신"
                          className="w-3 h-3 accent-cyan-400 cursor-pointer"
                        />
                        <select
                          value={snAutoRefresh.interval}
                          onChange={(e) =>
                            handleChangeSnAutoRefreshInterval(
                              e.target.value as SupernovaAutoRefreshInterval
                            )
                          }
                          aria-label="초신성 자동갱신 주기"
                          title="초신성 자동갱신 주기"
                          className={`bg-transparent text-[9.5px] font-medium focus:outline-none cursor-pointer ${
                            snAutoRefresh.enabled ? ui.textPrimary : ui.textMuted
                          }`}
                        >
                          {SUPERNOVA_AUTO_REFRESH_OPTIONS.map((opt) => (
                            <option
                              key={opt.id}
                              value={opt.id}
                              className={
                                theme === 'white'
                                  ? 'bg-white text-slate-900'
                                  : theme === 'red'
                                  ? 'bg-[#1a0506] text-red-100'
                                  : 'bg-slate-900 text-slate-100'
                              }
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {snMeta && (
                        <button
                          type="button"
                          disabled={snSyncing}
                          onClick={handleResetSupernovae}
                          title="저장된 초신성 데이터 초기화"
                          aria-label="초신성 초기화"
                          className={`p-1.5 border rounded shrink-0 cursor-pointer disabled:opacity-60 ${ui.buttonIdle}`}
                        >
                          <RotateCcw className="w-3 h-3 shrink-0" />
                        </button>
                      )}
                    </div>

                    {/* Supernova Display & Filter Controls */}
                    <div className={`px-2 py-1.5 rounded border space-y-1.5 ${ui.panelMuted} ${ui.border}`}>
                      <label className="flex items-center justify-between gap-2 cursor-pointer text-[10px]">
                        <span className={ui.textSecondary}>성도에 초신성 표시</span>
                        <input
                          type="checkbox"
                          checked={layers.showSupernovae ?? true}
                          onChange={(e) =>
                            onChangeLayers((p) => ({
                              ...p,
                              showSupernovae: e.target.checked,
                            }))
                          }
                          className="w-3.5 h-3.5 [accent-color:var(--ui-accent)] cursor-pointer"
                        />
                      </label>

                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={ui.textMuted}>초신성 한계 등급</span>
                          <span className={`font-mono tabular-nums ${ui.textSecondary}`}>
                            ≤{(layers.supernovaMaxMag ?? 17.5).toFixed(1)}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={12.0}
                          max={19.0}
                          step={0.5}
                          disabled={!(layers.showSupernovae ?? true)}
                          value={layers.supernovaMaxMag ?? 17.5}
                          onChange={(e) =>
                            onChangeLayers((p) => ({
                              ...p,
                              supernovaMaxMag: Number(e.target.value),
                            }))
                          }
                          aria-label="초신성 한계 등급"
                          className="w-full h-1.5 [accent-color:var(--ui-accent)] cursor-pointer disabled:opacity-40"
                        />
                      </div>

                      <label className="flex items-center justify-between gap-2 cursor-pointer text-[10px]">
                        <span className={ui.textMuted}>1개월 이상 미관측(*) 숨기기</span>
                        <input
                          type="checkbox"
                          disabled={!(layers.showSupernovae ?? true)}
                          checked={layers.supernovaHideStale ?? false}
                          onChange={(e) =>
                            onChangeLayers((p) => ({
                              ...p,
                              supernovaHideStale: e.target.checked,
                            }))
                          }
                          className="w-3.5 h-3.5 [accent-color:var(--ui-accent)] cursor-pointer disabled:opacity-40"
                        />
                      </label>
                    </div>

                    {snMeta && (
                      <div className={`px-2 py-1.5 rounded border text-[9.5px] space-y-0.5 ${ui.panelMuted} ${ui.border}`}>
                        <div className={`flex items-center justify-between gap-1 ${ui.textSecondary}`}>
                          <span className="truncate">{snMeta.sourceLabel}</span>
                          <span className="font-mono tabular-nums shrink-0">
                            {snMeta.totalCount}개 (≤17m {snMeta.activeBrightCount}개)
                          </span>
                        </div>
                        <div className={`font-mono tabular-nums text-[9px] ${ui.textMuted}`}>
                          최근 갱신: {new Date(snMeta.updatedAt).toLocaleString('ko-KR', { hour12: false })}
                        </div>
                      </div>
                    )}
                    {snStatusMsg && (
                      <div
                        className={`text-[10px] leading-snug ${
                          snStatusMsg.isError
                            ? theme === 'white'
                              ? 'text-red-600'
                              : 'text-red-400'
                            : ui.accentText
                        }`}
                      >
                        {snStatusMsg.text}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 9. Layer Settings File Backup & Reset */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => toggleSection('settings_layer_backup')}
                  aria-expanded={isSectionOpen('settings_layer_backup')}
                  className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                    isSectionOpen('settings_layer_backup')
                  )}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                        isSectionOpen('settings_layer_backup')
                      )} ${isSectionOpen('settings_layer_backup') ? '' : '-rotate-90'}`}
                    />
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">표시 설정 파일 관리</span>
                  </span>
                  <span className={`text-[9.5px] font-normal shrink-0 ${ui.textMuted}`}>
                    JSON · 복원
                  </span>
                </button>

                {isSectionOpen('settings_layer_backup') && (
                  <div className={`space-y-2 ${sectionBodyCls}`}>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          downloadLayerSettingsFile(layers, hips);
                          showLayerNotice('표시 설정을 .json 파일로 저장했습니다.');
                        }}
                        className={`py-1.5 px-2 border rounded text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors ${ui.buttonSave}`}
                      >
                        <Download className="w-3 h-3 shrink-0" />
                        <span>설정 저장</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => layerFileInputRef.current?.click()}
                        className={`py-1.5 px-2 border rounded text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors ${ui.buttonLoad}`}
                      >
                        <Upload className="w-3 h-3 shrink-0" />
                        <span>불러오기</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onResetLayerSettings();
                        showLayerNotice('표시 설정을 기본값으로 복원했습니다.');
                      }}
                      className={`w-full py-1.5 px-2 border rounded text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer ${ui.buttonIdle}`}
                    >
                      <RotateCcw className="w-3 h-3 shrink-0" />
                      <span>표시 설정 기본값 복원</span>
                    </button>
                    {layerStatusMsg && (
                      <div className={`text-[10px] ${ui.accentText}`}>{layerStatusMsg}</div>
                    )}
                  </div>
                )}
              </div>

              {/* 10. Internal Activity & Diagnostic Logs */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => toggleSection('settings_logs')}
                  aria-expanded={isSectionOpen('settings_logs')}
                  className={`w-full font-semibold text-[11px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border whitespace-nowrap tracking-[-0.04em] text-left transition-colors cursor-pointer ${ui.textPrimary} ${sectionHeaderCls(
                    isSectionOpen('settings_logs')
                  )}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${sectionChevronCls(
                        isSectionOpen('settings_logs')
                      )} ${isSectionOpen('settings_logs') ? '' : '-rotate-90'}`}
                    />
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">로그</span>
                  </span>
                  <span
                    className={`text-[9.5px] font-mono tabular-nums shrink-0 ${
                      logSummary.errors > 0
                        ? theme === 'white'
                          ? 'text-rose-600 font-semibold'
                          : 'text-rose-400 font-semibold'
                        : ui.textMuted
                    }`}
                  >
                    {logSummary.total}건{logSummary.errors > 0 ? ` · 오류 ${logSummary.errors}` : ''}
                  </span>
                </button>

                {isSectionOpen('settings_logs') && (
                  <div className={`space-y-2 ${sectionBodyCls}`}>
                    <p className={`text-[10px] leading-relaxed break-keep ${ui.textMuted}`}>
                      장비 제어(ASCOM·Alpaca·INDI·DWARF), 성도 이동·줌, 표시·시간 변경 및 서버 오류 등 내부 동작 기록을 확인하고 파일로 저장합니다.
                    </p>
                    <div className={`px-2 py-1.5 rounded border text-[9.5px] grid grid-cols-3 gap-1 text-center font-mono tabular-nums ${ui.panelMuted} ${ui.border}`}>
                      <div>
                        <div className={ui.textMuted}>장비</div>
                        <div className={`font-semibold ${ui.textPrimary}`}>{logSummary.equipment}</div>
                      </div>
                      <div>
                        <div className={ui.textMuted}>성도</div>
                        <div className={`font-semibold ${ui.textPrimary}`}>{logSummary.chart}</div>
                      </div>
                      <div>
                        <div className={ui.textMuted}>오류</div>
                        <div
                          className={`font-semibold ${
                            logSummary.errors > 0
                              ? theme === 'white'
                                ? 'text-rose-600'
                                : 'text-rose-400'
                              : ui.textPrimary
                          }`}
                        >
                          {logSummary.errors}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenLogModal?.()}
                      className={`w-full py-1.5 px-2.5 border rounded text-[10.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${ui.buttonActive}`}
                    >
                      <Activity className="w-3.5 h-3.5 shrink-0" />
                      <span>로그 뷰어 열기</span>
                    </button>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await activityLog.syncServerLogs(false);
                          const entries = activityLog.getAllEntries();
                          const bundle = buildLogExportBundle(entries, {
                            chartView: {
                              raHours: Number(view.ra.toFixed(5)),
                              decDeg: Number(view.dec.toFixed(4)),
                              fovDeg: Number(view.fsz.toFixed(3)),
                              projection: view.projection,
                              coordSystem: view.coordSystem,
                            },
                            observer: {
                              name: observer.name,
                              lat: observer.lat,
                              lon: observer.lon,
                              timestampIso: new Date(observer.timestampMs).toISOString(),
                            },
                          });
                          const file = `noxchart-log-${makeLogFileStamp()}.json`;
                          downloadTextFile(file, JSON.stringify(bundle, null, 2), 'application/json;charset=utf-8');
                          setLogQuickNotice(`${file} 저장됨 (${entries.length}건)`);
                          window.setTimeout(() => setLogQuickNotice(null), 3000);
                        }}
                        className={`py-1.5 px-2 border rounded text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors ${ui.buttonSave}`}
                      >
                        <FileCode2 className="w-3 h-3 shrink-0" />
                        <span>JSON 저장</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await activityLog.syncServerLogs(false);
                          const entries = activityLog.getAllEntries();
                          const text = formatEntriesAsPlainLog(entries, {
                            chartView: {
                              raHours: Number(view.ra.toFixed(5)),
                              decDeg: Number(view.dec.toFixed(4)),
                              fovDeg: Number(view.fsz.toFixed(3)),
                              projection: view.projection,
                              coordSystem: view.coordSystem,
                            },
                          });
                          const file = `noxchart-log-${makeLogFileStamp()}.log`;
                          downloadTextFile(file, text, 'text/plain;charset=utf-8');
                          setLogQuickNotice(`${file} 저장됨 (${entries.length}건)`);
                          window.setTimeout(() => setLogQuickNotice(null), 3000);
                        }}
                        className={`py-1.5 px-2 border rounded text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors ${ui.buttonLoad}`}
                      >
                        <FileText className="w-3 h-3 shrink-0" />
                        <span>LOG 저장</span>
                      </button>
                    </div>
                    {logQuickNotice && (
                      <div className={`text-[10px] ${ui.accentText}`}>{logQuickNotice}</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>
      )}
      <input
        ref={cometFileInputRef}
        type="file"
        accept=".json,.gz,.txt,application/json,application/gzip,text/plain"
        onChange={handleImportCometFile}
        className="hidden"
      />
      <input
        ref={layerFileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            const text = await file.text();
            const parsed = parseLayerSettingsFromJson(text, layers, hips);
            if (parsed.error || !parsed.bundle) {
              showLayerNotice(parsed.error || '레이어 세팅을 불러오지 못했습니다.');
              return;
            }
            onImportLayerSettings(parsed.bundle);
            showLayerNotice('레이어 세팅 파일을 불러와 적용했습니다.');
          } catch {
            showLayerNotice('파일을 읽는 중 오류가 발생했습니다.');
          }
        }}
        className="hidden"
      />
    </aside>
  );
}
