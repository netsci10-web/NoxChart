import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  Gauge,
  Mountain,
  PenTool,
  Trophy,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Circle,
  Clock,
  Download,
  FolderPlus,
  ListChecks,
  Pencil,
  Sparkles,
  Square,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CatalogSnapshot } from '../data/catalogLoader';
import {
  AsterismGroup,
  AsterismLayer,
  AsterismObject,
  AsterismStoreState,
  ChallengeCheckpoint,
  ChallengeTrack,
  ChartHoverPreview,
  ChartViewState,
  EquipmentLockerState,
  ObservationLogEntry,
  ObservationLogStoreState,
  ObjectNameLanguage,
  ObserverConfig,
  ObservingListGroup,
  ObservingSessionEntry,
  OpticsSettings,
  SavedObservingSite,
  SelectedItem,
  ThemeMode,
} from '../types/astronomy';
import {
  equatorialToHorizontal,
  evaluateTargetObservingWindow,
  formatTimeHHMM,
  getCompassDirection,
  getLSTDeg,
  resolveTonightTimeWindow,
  TargetWindowEvaluation,
} from '../utils/astronomy';
import {
  formatCatalogCode,
  formatObjectDisplayName,
} from '../utils/catalogNames';
import { getSolarSystemBodies, resolveSelectedCenterCoords } from '../utils/solarSystem';
import { BuiltInAsterismPreset } from '../utils/asterismStorage';
import { GuidedTourState, TourStop } from '../utils/tonightTour';
import { getUiTheme } from '../utils/themeClasses';
import { AsterismPanel } from './AsterismPanel';
import { ChallengePanel } from './ChallengePanel';
import { ColorCirclePopover } from './ColorCirclePopover';
import { useConfirmDialog } from './ConfirmDialog';
import { IconTile } from './DwarfIconTile';
import { MetaChip } from './MetaChip';
import { getNightActiveClass } from '../utils/themeClasses';
import { ObservationLogPanel } from './ObservationLogPanel';
import { ObservingWeatherCard } from './ObservingWeatherCard';

interface ObjectInspectorProps {
  selected: SelectedItem | null;
  activeTab: 'session' | 'challenge' | 'asterism' | 'log';
  theme: ThemeMode;
  nameLanguage?: ObjectNameLanguage;
  observer: ObserverConfig;
  onChangeObserver?: (updater: (prev: ObserverConfig) => ObserverConfig) => void;
  optics: OpticsSettings;
  equipmentLocker: EquipmentLockerState;
  savedSites: SavedObservingSite[];
  catalogs: CatalogSnapshot;
  sessionPlan: ObservingSessionEntry[];
  tonightManualEntries: ObservingSessionEntry[];
  observingLists: ObservingListGroup[];
  tonightListId: string | null;
  challenges: ChallengeTrack[];
  onHoverPreview?: (preview: ChartHoverPreview | null) => void;
  onTabChange: (tab: 'session' | 'challenge' | 'asterism' | 'log') => void;
  onClose: () => void;
  onSelect: (item: SelectedItem | null) => void;
  onChangeView: (updater: (prev: ChartViewState) => ChartViewState) => void;
  onSetTonightList: (listId: string | null) => void;
  onCreateObservingList: (name: string) => string;
  onRenameObservingList: (listId: string, newName: string) => void;
  onDeleteObservingList: (listId: string) => void | Promise<boolean>;
  onToggleSessionItem: (item: SelectedItem, targetListId?: string) => void;
  onToggleObserved: (id: string, targetListId?: string) => void;
  onUpdateNotes: (id: string, notes: string, targetListId?: string) => void;
  onAddRecommendedTonight: (items: SelectedItem[]) => void;
  onReorderTonightEntries: (fromId: string, toId: string) => void;
  onReorderObservingLists: (fromId: string, toId: string) => void;
  onReorderObservingListEntries: (listId: string, fromId: string, toId: string) => void;
  onImportSkylist: (
    text: string,
    options?: { fileName?: string; targetListId?: string; makeTonight?: boolean }
  ) => Promise<{
    matchedCount: number;
    addedCount: number;
    totalCount: number;
    unmatchedNames: string[];
    listName: string;
    createdNewList: boolean;
  }>;
  onExportSkylist: (listId?: string) => void;
  highlightSessionPlan: boolean;
  onToggleHighlightSessionPlan: (enabled: boolean) => void;
  sessionPlanColor: string;
  onChangeSessionPlanColor: (color: string) => void;
  sessionPlanOpacity: number;
  onChangeSessionPlanOpacity: (opacity: number) => void;
  challengeColor: string;
  onChangeChallengeColor: (color: string) => void;
  onToggleAllChallengesOnChart: (enabled: boolean, preferredTrackId?: string | null) => void;
  challengeOpacity: number;
  onChangeChallengeOpacity: (opacity: number) => void;
  challengeLineWidth: number;
  onChangeChallengeLineWidth: (lineWidth: number) => void;
  challengeDraft: ChallengeTrack | null;
  challengeDraftIsNew: boolean;
  challengePickAllowEmpty: boolean;
  challengeDraftNotice: string | null;
  onStartCreateChallengeDraft: () => void;
  onStartEditChallengeDraft: (track: ChallengeTrack) => void;
  onChangeChallengeDraft: React.Dispatch<React.SetStateAction<ChallengeTrack | null>>;
  onCancelChallengeDraft: () => void;
  onChangeChallengePickAllowEmpty: (allow: boolean) => void;
  onClearChallengeDraftNotice: () => void;
  currentFovDeg: number;
  onAddCenterChallengeCheckpoint: () => void;
  onToggleChallengeOnChart: (trackId: string) => void;
  onToggleChallengeCheckpoint: (trackId: string, checkpointId: string) => void;
  onUpdateChallengeCheckpointNote: (trackId: string, checkpointId: string, note: string) => void;
  onUpdateChallengeCheckpointFov: (
    trackId: string,
    checkpointId: string,
    fovDeg: number | undefined
  ) => void;
  onSelectChallengeCheckpoint: (track: ChallengeTrack, checkpoint: ChallengeCheckpoint) => void;
  onFrameChallengeTrack: (track: ChallengeTrack) => void;
  onPrintChallengeCertificate: (track: ChallengeTrack) => void;
  onSaveChallengeTrack: (track: ChallengeTrack) => void;
  onDeleteChallengeTrack: (trackId: string) => void;
  onResetBuiltInChallenge: (trackId: string) => void;
  onImportChallenges: (tracks: ChallengeTrack[]) => { addedCount: number; updatedCount: number };
  onReorderChallengeTracks: (fromId: string, toId: string) => void;
  onReorderChallengeCheckpoints: (trackId: string, fromId: string, toId: string) => void;
  // Guided Auto-Tour ("오늘의 투어" & Challenge Track Auto-Tour)
  tourState: GuidedTourState;
  tonightTourStops: TourStop[];
  onStartTonightTour: (startIndex?: number, selectedStopIds?: string[]) => void;
  onStartChallengeTour: (track: ChallengeTrack, startIndex?: number) => void;
  onToggleTourPlay: () => void;
  onStopTour: () => void;
  onJumpTourStop: (index: number) => void;
  onChangeTourDwellSec: (sec: number) => void;
  // Custom Asterism Layers, Groups & Presets
  asterismStore: AsterismStoreState;
  asterismMode: boolean;
  asterismSelectedId: string | null;
  onToggleAsterismMode: () => void;
  onSelectAsterism: (id: string | null) => void;
  onDeleteAsterismObject: (id: string) => void;
  onSetAsterismActiveLayer: (layerId: string) => void;
  onToggleAsterismLayerVisible: (layerId: string) => void;
  onSetAllAsterismLayersVisible: (visible: boolean) => void;
  onCreateAsterismLayer: (name: string) => void;
  onRenameAsterismLayer: (layerId: string, name: string) => void;
  onDeleteAsterismLayer: (layerId: string) => void;
  onSetActiveAsterism: (asterismId: string | null) => void;
  onOpenAsterismLayers: (asterismId: string) => void;
  onOpenAsterismShapeProps: (asterismId: string, objectId: string) => void;
  onCreateAsterismGroup: (name?: string, layerId?: string, category?: AsterismGroup['category']) => string;
  onRequestNewAsterism?: (defaultLayerId?: string) => void;
  onUpdateAsterismGroup: (asterismId: string, patch: Partial<AsterismGroup>) => void;
  onDeleteAsterismGroup: (asterismId: string) => void;
  onToggleAsterismGroupVisible: (asterismId: string) => void;
  onFocusAsterismGroup: (grp: AsterismGroup) => void;
  onReorderAsterismLayers: (fromId: string, toId: string) => void;
  onReorderAsterismGroups: (layerId: string, fromId: string, toId: string) => void;
  onReorderAsterismObjects: (asterismId: string, fromId: string, toId: string) => void;
  onLoadAsterismPresets: () => number;
  onToggleAsterismPreset: (preset: BuiltInAsterismPreset) => boolean;
  onFocusAsterismPreset: (preset: BuiltInAsterismPreset) => void;
  onImportAsterismBundle: (
    layers: AsterismLayer[],
    asterisms: AsterismGroup[],
    objects: AsterismObject[]
  ) => { addedCount: number };
  // Observation Logbook & Observed Status
  observationLogStore: ObservationLogStoreState;
  onSaveObservationLog: (entry: ObservationLogEntry) => void;
  onDeleteObservationLog: (logId: string) => void | boolean | Promise<boolean>;
  onToggleObjectObserved: (
    meta: {
      objectId: string;
      objectKind: 'star' | 'dso' | 'planet' | 'double';
      objectName: string;
      constellation?: string;
      raDeg: number;
      decDeg: number;
    },
    forceObserved?: boolean
  ) => void;
  onFocusObservationTarget: (target: {
    objectId: string;
    objectKind: 'star' | 'dso' | 'planet' | 'double';
    raDeg: number;
    decDeg: number;
  }) => void;
  onImportObservationLogs: (incoming: ObservationLogStoreState) => {
    addedLogs: number;
    updatedLogs: number;
  };
  onReorderObservationLogs: (orderedIds: string[]) => void;
}

export function ObjectInspector({
  selected,
  activeTab,
  theme,
  nameLanguage = 'ko',
  observer,
  onChangeObserver,
  optics,
  equipmentLocker,
  savedSites,
  catalogs,
  sessionPlan,
  tonightManualEntries,
  observingLists,
  tonightListId,
  challenges,
  onHoverPreview,
  onTabChange,
  onClose,
  onSelect,
  onChangeView,
  onSetTonightList,
  onCreateObservingList,
  onRenameObservingList,
  onDeleteObservingList,
  onToggleSessionItem,
  onToggleObserved,
  onUpdateNotes,
  onAddRecommendedTonight,
  onReorderTonightEntries,
  onReorderObservingLists,
  onReorderObservingListEntries,
  onImportSkylist,
  onExportSkylist,
  highlightSessionPlan,
  onToggleHighlightSessionPlan,
  sessionPlanColor,
  onChangeSessionPlanColor,
  sessionPlanOpacity,
  onChangeSessionPlanOpacity,
  challengeColor,
  onChangeChallengeColor,
  onToggleAllChallengesOnChart,
  challengeOpacity,
  onChangeChallengeOpacity,
  challengeLineWidth,
  onChangeChallengeLineWidth,
  challengeDraft,
  challengeDraftIsNew,
  challengePickAllowEmpty,
  challengeDraftNotice,
  onStartCreateChallengeDraft,
  onStartEditChallengeDraft,
  onChangeChallengeDraft,
  onCancelChallengeDraft,
  onChangeChallengePickAllowEmpty,
  onClearChallengeDraftNotice,
  currentFovDeg,
  onAddCenterChallengeCheckpoint,
  onToggleChallengeOnChart,
  onToggleChallengeCheckpoint,
  onUpdateChallengeCheckpointNote,
  onUpdateChallengeCheckpointFov,
  onSelectChallengeCheckpoint,
  onFrameChallengeTrack,
  onPrintChallengeCertificate,
  onSaveChallengeTrack,
  onDeleteChallengeTrack,
  onResetBuiltInChallenge,
  onImportChallenges,
  onReorderChallengeTracks,
  onReorderChallengeCheckpoints,
  tourState,
  tonightTourStops,
  onStartTonightTour,
  onStartChallengeTour,
  onToggleTourPlay,
  onStopTour,
  onJumpTourStop,
  onChangeTourDwellSec,
  asterismStore,
  asterismMode,
  asterismSelectedId,
  onToggleAsterismMode,
  onSelectAsterism,
  onDeleteAsterismObject,
  onSetAsterismActiveLayer,
  onToggleAsterismLayerVisible,
  onSetAllAsterismLayersVisible,
  onCreateAsterismLayer,
  onRenameAsterismLayer,
  onDeleteAsterismLayer,
  onSetActiveAsterism,
  onOpenAsterismLayers,
  onOpenAsterismShapeProps,
  onCreateAsterismGroup,
  onRequestNewAsterism,
  onUpdateAsterismGroup,
  onDeleteAsterismGroup,
  onToggleAsterismGroupVisible,
  onFocusAsterismGroup,
  onReorderAsterismLayers,
  onReorderAsterismGroups,
  onReorderAsterismObjects,
  onLoadAsterismPresets,
  onToggleAsterismPreset,
  onFocusAsterismPreset,
  onImportAsterismBundle,
  observationLogStore,
  onSaveObservationLog,
  onDeleteObservationLog,
  onToggleObjectObserved,
  onFocusObservationTarget,
  onImportObservationLogs,
  onReorderObservationLogs,
}: ObjectInspectorProps) {
  const act = getNightActiveClass(theme);
  const ui = getUiTheme(theme);
  const confirmDialog = useConfirmDialog();
  const skylistInputRef = useRef<HTMLInputElement>(null);
  const pendingImportTargetRef = useRef<{ targetListId?: string; makeTonight?: boolean }>({});
  const [skylistBusy, setSkylistBusy] = useState(false);
  const [skylistNotice, setSkylistNotice] = useState<string | null>(null);
  const [sessionSubTab, setSessionSubTab] = useState<'tonight' | 'manage'>('tonight');
  const [newListName, setNewListName] = useState('');
  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [dragSessionState, setDragSessionState] = useState<{
    kind: 'tonight' | 'list' | 'listEntry';
    listId?: string;
    id: string;
  } | null>(null);
  const [dragOverSessionKey, setDragOverSessionKey] = useState<string | null>(null);
  const [selectedManageListId, setSelectedManageListId] = useState<string | null>(null);
  const [lastSelectedManageListId, setLastSelectedManageListId] = useState<string | null>(null);
  const [recommend25Active, setRecommend25Active] = useState(false);
  const [reorderEditMode, setReorderEditMode] = useState(false);
  const [tonightPlanTime, setTonightPlanTime] = useState<{
    enabled: boolean;
    startTime: string;
    endTime: string;
    onlyObservable: boolean;
    sortBy: 'order' | 'alt' | 'peakTime';
  }>(() => {
    try {
      const raw = localStorage.getItem('sidereal_atlas_tonight_plan_window_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          enabled: boolean;
          startTime: string;
          endTime: string;
          onlyObservable: boolean;
          sortBy: string;
        }>;
        return {
          enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
          startTime:
            typeof parsed.startTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.startTime)
              ? parsed.startTime
              : '21:00',
          endTime:
            typeof parsed.endTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.endTime)
              ? parsed.endTime
              : '02:00',
          onlyObservable: Boolean(parsed.onlyObservable),
          sortBy:
            parsed.sortBy === 'alt' || parsed.sortBy === 'peakTime'
              ? parsed.sortBy
              : 'order',
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      enabled: true,
      startTime: '21:00',
      endTime: '02:00',
      onlyObservable: false,
      sortBy: 'order',
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        'sidereal_atlas_tonight_plan_window_v1',
        JSON.stringify(tonightPlanTime)
      );
    } catch {
      // ignore storage errors
    }
  }, [tonightPlanTime]);

  const [tonightControlsOpen, setTonightControlsOpen] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('sidereal_atlas_tonight_controls_open_v1');
      if (raw === '0' || raw === 'false') return false;
    } catch {
      // ignore storage errors
    }
    return true;
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        'sidereal_atlas_tonight_controls_open_v1',
        tonightControlsOpen ? '1' : '0'
      );
    } catch {
      // ignore storage errors
    }
  }, [tonightControlsOpen]);

  const activeManageList = useMemo(
    () =>
      selectedManageListId
        ? observingLists.find((l) => l.id === selectedManageListId) ?? null
        : null,
    [observingLists, selectedManageListId]
  );

  const activeTonightList = tonightListId
    ? observingLists.find((l) => l.id === tonightListId) ?? null
    : null;
  const manualEntryIdSet = useMemo(
    () => new Set(tonightManualEntries.map((e) => e.id)),
    [tonightManualEntries]
  );

  const obsTimeMs = observer.useLiveTime ? Date.now() : observer.timestampMs;
  const lstDeg = getLSTDeg(obsTimeMs, observer.lon);
  const obsDateAnchorKey = (() => {
    const d = new Date(obsTimeMs);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours() < 6 ? 'am' : 'pm'}`;
  })();

  const tonightWindow = useMemo(
    () =>
      resolveTonightTimeWindow(
        obsTimeMs,
        tonightPlanTime.startTime,
        tonightPlanTime.endTime
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [obsDateAnchorKey, tonightPlanTime.startTime, tonightPlanTime.endTime]
  );

  const formatObsDuration = (mins: number) => {
    if (mins <= 0) return '0분';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m}분`;
    if (m === 0) return `${h}시간`;
    return `${h}h${m}m`;
  };

  // Catalog id lookups depend only on the catalogs: build them once instead of on every clock
  // tick (live time used to rebuild maps over ~40k+ stars each render).
  const catalogIdIndex = useMemo(() => {
    const dsoById = new Map<string, (typeof catalogs.dsosBright)[number]>();
    // Same precedence as before (later pools overwrite earlier ones).
    for (const pool of [catalogs.dsosBright, catalogs.darkNebulae, catalogs.dsosDeep, catalogs.caldwell]) {
      for (const d of pool) dsoById.set(d.id, d);
    }
    const starById = new Map<string, (typeof catalogs.brightStars)[number]>();
    for (const pool of [catalogs.brightStars, catalogs.deepStars, catalogs.gaiaStars]) {
      for (const st of pool) starById.set(st.id, st);
    }
    for (const tile of catalogs.ultraStarTiles.values()) {
      for (const st of tile) starById.set(st.id, st);
    }
    const doubleById = new Map(catalogs.doubleStars.map((d) => [d.id, d] as const));
    return { dsoById, starById, doubleById };
  }, [
    catalogs.caldwell,
    catalogs.dsosDeep,
    catalogs.darkNebulae,
    catalogs.dsosBright,
    catalogs.ultraStarTiles,
    catalogs.ultraStarTiles.size,
    catalogs.gaiaStars,
    catalogs.deepStars,
    catalogs.brightStars,
    catalogs.doubleStars,
  ]);

  // Solar-system positions for list rows: 1-minute resolution is plenty for alt/az readouts.
  const solarBucketMs = Math.floor(obsTimeMs / 60000) * 60000;
  const solarById = useMemo(
    () => new Map(getSolarSystemBodies(solarBucketMs).map((b) => [b.id, b] as const)),
    [solarBucketMs]
  );

  const resolveEntriesList = useMemo(() => {
    const { dsoById, starById, doubleById } = catalogIdIndex;
    const solarSnapshotCache = new Map<number, Map<string, { ra: number; dec: number }>>();

    const getSolarBodyAtTime = (bodyId: string, tMs: number) => {
      const bucket = Math.round(tMs / 1800000) * 1800000;
      let byId = solarSnapshotCache.get(bucket);
      if (!byId) {
        byId = new Map(
          getSolarSystemBodies(bucket).map((b) => [b.id, { ra: b.ra, dec: b.dec }] as const)
        );
        solarSnapshotCache.set(bucket, byId);
      }
      return byId.get(bodyId) ?? null;
    };

    return (entries: ObservingSessionEntry[]) =>
      entries
        .map((entry) => {
          let item: SelectedItem | undefined;
          if (entry.kind === 'dso') {
            const found = dsoById.get(entry.id);
            if (found) item = { kind: 'dso', data: found };
          } else if (entry.kind === 'planet') {
            const found = solarById.get(entry.id);
            if (found) item = { kind: 'planet', data: found };
          } else if (entry.kind === 'double') {
            const found = doubleById.get(entry.id);
            if (found) item = { kind: 'double', data: found };
          } else {
            const found = starById.get(entry.id);
            if (found) item = { kind: 'star', data: found };
          }
          if (!item) return null;
          const hz = equatorialToHorizontal(item.data.ra, item.data.dec, lstDeg, observer.lat);
          const windowEval: TargetWindowEvaluation = tonightPlanTime.enabled
            ? evaluateTargetObservingWindow(
                item.data.ra,
                item.data.dec,
                tonightWindow.startMs,
                tonightWindow.endMs,
                observer.lat,
                observer.lon,
                item.kind === 'planet'
                  ? (tMs) => getSolarBodyAtTime(item!.data.id, tMs)
                  : undefined
              )
            : {
                startAltDeg: hz.altDeg,
                startAzDeg: hz.azDeg,
                endAltDeg: hz.altDeg,
                endAzDeg: hz.azDeg,
                peakAltDeg: hz.altDeg,
                peakAzDeg: hz.azDeg,
                peakTimeMs: obsTimeMs,
                minAltDeg: hz.altDeg,
                visibleStartMs: hz.altDeg >= 0 ? obsTimeMs : null,
                visibleEndMs: hz.altDeg >= 0 ? obsTimeMs : null,
                observableMinutes: hz.altDeg >= 0 ? 1 : 0,
                above25Minutes: hz.altDeg >= 25 ? 1 : 0,
                canObserve: hz.altDeg >= 0,
                isOptimal25: hz.altDeg >= 25,
              };
          return { entry, item, hz, windowEval };
        })
        .filter(Boolean) as {
        entry: ObservingSessionEntry;
        item: SelectedItem;
        hz: { altDeg: number; azDeg: number };
        windowEval: TargetWindowEvaluation;
      }[];
  }, [
    catalogIdIndex,
    solarById,
    lstDeg,
    observer.lat,
    observer.lon,
    obsTimeMs,
    tonightPlanTime.enabled,
    tonightWindow.startMs,
    tonightWindow.endMs,
  ]);

  const resolvedSessionItems = useMemo(
    () => resolveEntriesList(sessionPlan),
    [resolveEntriesList, sessionPlan]
  );

  const groupedTonightItems = useMemo(() => {
    const getAlt = (x: (typeof resolvedSessionItems)[number]) =>
      tonightPlanTime.enabled ? x.windowEval.peakAltDeg : x.hz.altDeg;
    const above25 = resolvedSessionItems
      .filter((x) => getAlt(x) >= 25)
      .sort((a, b) => getAlt(b) - getAlt(a));
    const lowAlt = resolvedSessionItems
      .filter((x) => {
        const alt = getAlt(x);
        return alt >= 0 && alt < 25;
      })
      .sort((a, b) => getAlt(b) - getAlt(a));
    const belowHorizon = resolvedSessionItems
      .filter((x) => getAlt(x) < 0)
      .sort((a, b) => getAlt(b) - getAlt(a));
    return {
      above25,
      lowAlt,
      belowHorizon,
      risenCount: above25.length + lowAlt.length,
    };
  }, [resolvedSessionItems, tonightPlanTime.enabled]);

  const triggerSkylistFilePicker = (options: {
    targetListId?: string;
    makeTonight?: boolean;
  }) => {
    pendingImportTargetRef.current = options;
    skylistInputRef.current?.click();
  };

  const handleSkylistFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const opts = pendingImportTargetRef.current;
    setSkylistBusy(true);
    setSkylistNotice('카탈로그 로딩 및 .skylist 분석 중...');
    try {
      const text = await file.text();
      const res = await onImportSkylist(text, {
        fileName: file.name,
        targetListId: opts.targetListId,
        makeTonight: opts.makeTonight,
      });
      if (res.totalCount === 0) {
        setSkylistNotice('SkySafari 관측 대상(SkyObject)이 없는 파일입니다.');
      } else {
        const extra =
          res.unmatchedNames.length > 0
            ? ` · 미일치 ${res.unmatchedNames.length}개 (${res.unmatchedNames
                .slice(0, 2)
                .join(', ')}${res.unmatchedNames.length > 2 ? '…' : ''})`
            : '';
        setSkylistNotice(
          res.createdNewList
            ? `‘${res.listName}’ 목록 생성 (${res.matchedCount}/${res.totalCount}개 일치${extra})`
            : `‘${res.listName}’에 가져오기 완료 (${res.matchedCount}/${res.totalCount}개 · 신규 ${res.addedCount}개${extra})`
        );
      }
    } catch {
      setSkylistNotice('.skylist 파일을 읽는 중 오류가 발생했습니다.');
    } finally {
      setSkylistBusy(false);
    }
  };

  const jumpToSessionObject = (item: SelectedItem) => {
    onSelect(item);
    const centerCoords = resolveSelectedCenterCoords(item, observer.timestampMs);
    onChangeView((p) => ({
      ...p,
      ra: ((centerCoords.ra / 15) % 24 + 24) % 24,
      dec: centerCoords.dec,
      fsz:
        item.kind === 'dso'
          ? 12
          : item.kind === 'planet'
          ? 0.08
          : item.kind === 'double'
          ? Math.max(0.08, Math.min(2.5, (item.data.sep / 3600) * 80))
          : 16,
    }));
  };

  const addBrightRecommendedTonight = () => {
    const candidates = catalogs.dsosBright
      .filter((d) => (d.id.startsWith('M') || d.mag <= 7.5) && d.mag <= 8.5)
      .map((d) => {
        const alt = tonightPlanTime.enabled
          ? evaluateTargetObservingWindow(
              d.ra,
              d.dec,
              tonightWindow.startMs,
              tonightWindow.endMs,
              observer.lat,
              observer.lon
            ).peakAltDeg
          : equatorialToHorizontal(d.ra, d.dec, lstDeg, observer.lat).altDeg;
        return { dso: d, alt };
      })
      .filter((x) => x.alt >= 25)
      .sort((a, b) => b.alt - a.alt || a.dso.mag - b.dso.mag)
      .slice(0, 6)
      .map((x): SelectedItem => ({ kind: 'dso', data: x.dso }));
    onAddRecommendedTonight(candidates);
  };

  const handleToggleRecommend25 = () => {
    const nextActive = !recommend25Active;
    setRecommend25Active(nextActive);
    if (nextActive && sessionPlan.length === 0) {
      addBrightRecommendedTonight();
    }
  };

  return (
    <aside
      className={`no-print w-[292px] shrink-0 h-full border-l flex flex-col overflow-hidden ${ui.panel}`}
    >
      {/* Header Tabs (4 tabs: 관측목록, 챌린지, 성군작도, 관측기록) */}
      <div className={`flex items-center justify-between gap-1 border-b px-1.5 py-1.5 ${ui.divider}`}>
        <div className="grid grid-cols-4 gap-1 min-w-0 flex-1" role="tablist">
          {(
            [
              {
                id: 'session' as const,
                icon: <ListChecks className="w-4 h-4" />,
                label: sessionPlan.length > 0 ? `관측목록 ${sessionPlan.length}` : '관측목록',
                title: '오늘 밤 관측목록 · 목록관리',
                dot: null as string | null,
              },
              {
                id: 'challenge' as const,
                icon: <Trophy className="w-4 h-4" />,
                label: '챌린지',
                title: '관측 투어 · 챌린지',
                dot: tourState.active
                  ? 'bg-cyan-400 animate-pulse'
                  : challenges.some((t) => t.activeOnChart)
                  ? 'bg-amber-400'
                  : null,
              },
              {
                id: 'asterism' as const,
                icon: <PenTool className="w-4 h-4" />,
                label:
                  asterismStore.asterisms.length > 0
                    ? `그리기 ${asterismStore.asterisms.length}`
                    : '그리기',
                title: '그리기 그룹 · 성군 · 호핑 · 스타체인 및 도형 관리',
                dot: null,
              },
              {
                id: 'log' as const,
                icon: <BookOpen className="w-4 h-4" />,
                label:
                  observationLogStore.logs.length > 0
                    ? `기록 ${observationLogStore.logs.length}`
                    : '관측기록',
                title: '관측기록 관리 (일시·장비·장소·관측내용)',
                dot: null,
              },
            ]
          ).map((tab) => (
            <div key={tab.id} className="relative min-w-0 grid">
              <IconTile
                ui={ui}
                act={act}
                role="tab"
                active={activeTab === tab.id}
                icon={tab.icon}
                label={tab.label}
                title={tab.title}
                onClick={() => onTabChange(tab.id)}
              />
              {tab.dot && (
                <span
                  className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full pointer-events-none ${tab.dot}`}
                  aria-hidden="true"
                />
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          title="패널 닫기"
          aria-label="패널 닫기"
          className={`p-1 border transition-colors shrink-0 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto astro-scroll p-2.5 text-[11px] space-y-3">
        {activeTab === 'challenge' ? (
          <ChallengePanel
            tracks={challenges}
            selected={selected}
            theme={theme}
            observer={observer}
            catalogs={catalogs}
            challengeColor={challengeColor}
            onChangeChallengeColor={onChangeChallengeColor}
            onToggleAllOnChart={onToggleAllChallengesOnChart}
            challengeOpacity={challengeOpacity}
            onChangeChallengeOpacity={onChangeChallengeOpacity}
            challengeLineWidth={challengeLineWidth}
            onChangeChallengeLineWidth={onChangeChallengeLineWidth}
            draft={challengeDraft}
            isCreatingDraft={challengeDraftIsNew}
            pickAllowEmpty={challengePickAllowEmpty}
            draftNotice={challengeDraftNotice}
            onStartCreateDraft={onStartCreateChallengeDraft}
            onStartEditDraft={onStartEditChallengeDraft}
            onChangeDraft={onChangeChallengeDraft}
            onCancelDraft={onCancelChallengeDraft}
            onChangePickAllowEmpty={onChangeChallengePickAllowEmpty}
            onClearDraftNotice={onClearChallengeDraftNotice}
            currentFovDeg={currentFovDeg}
            onAddCenterCheckpoint={onAddCenterChallengeCheckpoint}
            onToggleTrackOnChart={onToggleChallengeOnChart}
            onToggleCheckpoint={onToggleChallengeCheckpoint}
            onUpdateCheckpointNote={onUpdateChallengeCheckpointNote}
            onUpdateCheckpointFov={onUpdateChallengeCheckpointFov}
            onSelectCheckpoint={onSelectChallengeCheckpoint}
            onFrameTrack={onFrameChallengeTrack}
            onPrintCertificate={onPrintChallengeCertificate}
            onSaveTrack={onSaveChallengeTrack}
            onDeleteTrack={onDeleteChallengeTrack}
            onResetBuiltInTrack={onResetBuiltInChallenge}
            onImportTracks={onImportChallenges}
            onReorderTracks={onReorderChallengeTracks}
            onReorderCheckpoints={onReorderChallengeCheckpoints}
            tourState={tourState}
            tonightTourStops={tonightTourStops}
            onStartTonightTour={onStartTonightTour}
            onStartChallengeTour={onStartChallengeTour}
            onToggleTourPlay={onToggleTourPlay}
            onStopTour={onStopTour}
            onJumpTourStop={onJumpTourStop}
            onChangeTourDwellSec={onChangeTourDwellSec}
            onHoverPreview={onHoverPreview}
          />
        ) : activeTab === 'asterism' ? (
          <AsterismPanel
            theme={theme}
            store={asterismStore}
            asterismMode={asterismMode}
            selectedObjectId={asterismSelectedId}
            onToggleAsterismMode={onToggleAsterismMode}
            onSelectObject={onSelectAsterism}
            onDeleteObject={onDeleteAsterismObject}
            onSetActiveLayer={onSetAsterismActiveLayer}
            onToggleLayerVisible={onToggleAsterismLayerVisible}
            onSetAllLayersVisible={onSetAllAsterismLayersVisible}
            onCreateLayer={onCreateAsterismLayer}
            onRenameLayer={onRenameAsterismLayer}
            onDeleteLayer={onDeleteAsterismLayer}
            onSetActiveAsterism={onSetActiveAsterism}
            onOpenAsterismLayers={onOpenAsterismLayers}
            onOpenShapeProperties={onOpenAsterismShapeProps}
            onCreateAsterismGroup={onCreateAsterismGroup}
            onRequestNewAsterism={onRequestNewAsterism}
            onUpdateAsterismGroup={onUpdateAsterismGroup}
            onDeleteAsterismGroup={onDeleteAsterismGroup}
            onToggleAsterismGroupVisible={onToggleAsterismGroupVisible}
            onFocusAsterismGroup={onFocusAsterismGroup}
            onReorderLayers={onReorderAsterismLayers}
            onReorderAsterismGroups={onReorderAsterismGroups}
            onReorderAsterismObjects={onReorderAsterismObjects}
            onImportBundle={onImportAsterismBundle}
            onHoverPreview={onHoverPreview}
          />
        ) : activeTab === 'log' ? (
          <ObservationLogPanel
            theme={theme}
            selected={selected}
            observer={observer}
            optics={optics}
            equipmentLocker={equipmentLocker}
            savedSites={savedSites}
            store={observationLogStore}
            onSaveLog={onSaveObservationLog}
            onDeleteLog={onDeleteObservationLog}
            onToggleObservedStatus={onToggleObjectObserved}
            onFocusTarget={onFocusObservationTarget}
            onImportStore={onImportObservationLogs}
            onReorderLogs={onReorderObservationLogs}
          />
        ) : (
          /* Observing Session Plan Tab: 오늘 밤 관측목록 / 목록관리 */
          <div className="space-y-2.5">
            {/* Tonight's Observing Weather Forecast (Open-Meteo public open API) */}
            <ObservingWeatherCard
              observer={observer}
              siteName={
                savedSites.find(
                  (s) =>
                    Math.abs(s.lat - observer.lat) < 0.02 &&
                    Math.abs(s.lon - observer.lon) < 0.02
                )?.name
              }
              theme={theme}
            />

            {/* Shared hidden .skylist file input */}
            <input
              ref={skylistInputRef}
              type="file"
              accept=".skylist,.txt"
              className="hidden"
              onChange={handleSkylistFileChange}
            />

            {/* Sub-Tabs: 오늘 밤 관측목록 | 목록관리 */}
            <div className="grid grid-cols-2 gap-1" role="tablist">
              <IconTile
                ui={ui}
                act={act}
                row
                role="tab"
                active={sessionSubTab === 'tonight'}
                icon={<Star className="w-3.5 h-3.5" />}
                label="오늘 밤 관측목록"
                onClick={() => setSessionSubTab('tonight')}
              />
              <IconTile
                ui={ui}
                act={act}
                row
                role="tab"
                active={sessionSubTab === 'manage'}
                icon={<ListChecks className="w-3.5 h-3.5" />}
                label={`목록관리 ${observingLists.length}`}
                title={sessionSubTab === 'manage' ? '목록 선택 화면으로' : '관측 목록 관리'}
                onClick={() => {
                  if (sessionSubTab === 'manage') {
                    setSelectedManageListId(null);
                    setRenamingListId(null);
                  } else {
                    setSessionSubTab('manage');
                  }
                }}
              />
            </div>

            {skylistNotice && (
              <div
                className={`px-2 py-1.5 border text-[10px] tracking-[-0.04em] leading-snug break-keep flex items-start justify-between gap-1 ${ui.border} ${ui.accentText}`}
                style={{ borderRadius: '4px' }}
              >
                <span>{skylistNotice}</span>
                <button
                  type="button"
                  onClick={() => setSkylistNotice(null)}
                  className="shrink-0 opacity-70 hover:opacity-100"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {sessionSubTab === 'tonight' ? (
              /* Sub-tab 1: 오늘 밤 관측목록 (Always displays the single checked tonight list) */
              <div className="space-y-2">
                <div
                  className={`border p-1.5 space-y-1.5 ${
                    theme === 'white'
                      ? 'bg-[#E5DFD2] border-[#BFB7A6]'
                      : theme === 'red'
                      ? 'bg-[#220709] border-[#5B161B]'
                      : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)]'
                  }`}
                  style={{ borderRadius: '7px' }}
                >
                  <button
                    type="button"
                    onClick={() => setTonightControlsOpen((v) => !v)}
                    aria-expanded={tonightControlsOpen}
                    title={
                      tonightControlsOpen
                        ? '목록 설정 · 관측시간 영역 접기'
                        : '목록 설정 · 관측시간 영역 펼치기'
                    }
                    className={`w-full px-2 py-1 border flex items-center justify-between gap-1.5 text-left transition-colors cursor-pointer ${
                      theme === 'white'
                        ? 'bg-[#FAF8F4]/90 border-[#C7C0B2] hover:bg-white'
                        : theme === 'red'
                        ? 'bg-[#160405] border-[#4D1418] hover:bg-[#2A090B]'
                        : 'bg-[var(--ui-bg-main)]/75 border-[var(--ui-border)] hover:bg-[var(--ui-bg-main)]'
                    }`}
                    style={{ borderRadius: '5px' }}
                  >
                    <span className="flex items-center gap-1 min-w-0">
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${ui.textMuted} ${
                          tonightControlsOpen ? '' : '-rotate-90'
                        }`}
                      />
                      <span
                        className={`text-[10.5px] font-semibold truncate tracking-[-0.04em] ${ui.textPrimary}`}
                      >
                        {activeTonightList ? activeTonightList.name : '직접 추가 목록'}
                      </span>
                    </span>
                    <span
                      className={`text-[9px] font-mono tabular-nums whitespace-nowrap shrink-0 ${ui.textMuted}`}
                    >
                      {tonightPlanTime.enabled
                        ? `${tonightWindow.startLabel}~${tonightWindow.endLabel} · `
                        : ''}
                      <span className={ui.accentText}>
                        {groupedTonightItems.risenCount}/{sessionPlan.length}
                      </span>
                    </span>
                  </button>

                  {tonightControlsOpen && (
                    <div className="space-y-2">
                {/* Active Tonight List Banner */}
                <div
                  className={`border px-2 py-1.5 space-y-1 ${ui.border} ${
                    theme === 'white'
                      ? 'bg-[#FAF8F4]/85'
                      : theme === 'red'
                      ? 'bg-[#160405]/85'
                      : 'bg-[var(--ui-bg-main)]/75'
                  }`}
                  style={{ borderRadius: '6px' }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 min-w-0">
                      <CheckSquare
                        className={`w-3.5 h-3.5 shrink-0 ${
                          activeTonightList ? ui.accentText : ui.textMuted
                        }`}
                      />
                      <span
                        className={`text-[11px] font-semibold truncate tracking-[-0.04em] ${ui.textPrimary}`}
                        title={
                          activeTonightList
                            ? `연동 목록: ${activeTonightList.name}`
                            : '직접 추가한 대상만 표시 중'
                        }
                      >
                        {activeTonightList ? activeTonightList.name : '직접 추가 목록'}
                      </span>
                    </div>
                    {activeTonightList ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSetTonightList(null)}
                          title="연동된 오늘 관측 목록을 해제하고 직접 추가한 대상만 남깁니다"
                          className={`px-1.5 py-0.5 border text-[9.5px] tracking-[-0.05em] font-medium whitespace-nowrap shrink-0 ${ui.buttonIdle}`}
                          style={{ borderRadius: '4px' }}
                        >
                          연동 해제
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSessionSubTab('manage')}
                        className={`px-1.5 py-0.5 border text-[9.5px] tracking-[-0.05em] font-medium whitespace-nowrap shrink-0 ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        목록 연동
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono tabular-nums">
                    <span className={ui.textMuted}>
                      전체 {sessionPlan.length}
                      {activeTonightList && (
                        <>
                          {' '}
                          (직접 {tonightManualEntries.length} · 목록{' '}
                          {Math.max(0, sessionPlan.length - tonightManualEntries.length)})
                        </>
                      )}{' '}
                      ·{' '}
                      {tonightPlanTime.enabled
                        ? `관측가능 ${groupedTonightItems.risenCount} (25°+ ${groupedTonightItems.above25.length})`
                        : `출현 ${groupedTonightItems.risenCount}`}
                    </span>
                    <span className={ui.accentText}>
                      완료 {sessionPlan.filter((e) => e.observed).length}/{sessionPlan.length}
                    </span>
                  </div>

                  {/* 성도 표시 토글 · 표시색 · 진하기 */}
                  <div className={`pt-1.5 mt-1 border-t space-y-1.5 ${ui.divider}`}>
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`text-[10px] font-semibold whitespace-nowrap tracking-[-0.05em] flex items-center gap-1.5 ${ui.textPrimary}`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              theme === 'red' ? '#FF3B3B' : sessionPlanColor || '#F59E0B',
                          }}
                        />
                        <span>성도 표시</span>
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={highlightSessionPlan}
                        aria-label={
                          highlightSessionPlan
                            ? '오늘의 관측목록 성도 표시 끄기'
                            : '오늘의 관측목록 성도 표시 켜기'
                        }
                        onClick={() => onToggleHighlightSessionPlan(!highlightSessionPlan)}
                        className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 border text-[9.5px] font-mono font-semibold transition-colors shrink-0 cursor-pointer ${
                          highlightSessionPlan
                            ? theme === 'white'
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : theme === 'red'
                              ? 'bg-red-700 border-red-500 text-white'
                              : 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                            : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '9999px' }}
                      >
                        <span
                          className={`relative inline-flex h-3.5 w-6 items-center rounded-full transition-colors ${
                            highlightSessionPlan
                              ? theme === 'white'
                                ? 'bg-blue-300/60'
                                : theme === 'red'
                                ? 'bg-red-400/50'
                                : 'bg-cyan-400/60'
                              : theme === 'white'
                              ? 'bg-slate-300'
                              : theme === 'red'
                              ? 'bg-red-950'
                              : 'bg-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-2.5 w-2.5 rounded-full bg-white shadow transition-transform ${
                              highlightSessionPlan ? 'translate-x-3' : 'translate-x-0.5'
                            }`}
                          />
                        </span>
                        <span className="leading-none pr-0.5">
                          {highlightSessionPlan ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`text-[9.5px] whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}
                      >
                        표시색
                      </span>
                      <ColorCirclePopover
                        theme={theme}
                        targetName="오늘의 관측목록"
                        currentHex={sessionPlanColor || '#F59E0B'}
                        defaultHex="#F59E0B"
                        resetLabel="기본색"
                        resetValue="#F59E0B"
                        onPick={onChangeSessionPlanColor}
                      />
                    </div>

                    {highlightSessionPlan && (
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[9.5px]">
                          <span className={`whitespace-nowrap tracking-[-0.05em] ${ui.textMuted}`}>
                            진하기
                          </span>
                          <span className={`font-mono tabular-nums ${ui.textSecondary}`}>
                            {Math.round((sessionPlanOpacity ?? 1) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={sessionPlanOpacity ?? 1}
                          onChange={(e) => onChangeSessionPlanOpacity(Number(e.target.value))}
                          aria-label="오늘의 관측목록 강조 진하기"
                          className={`w-full h-1.5 cursor-pointer ${
                            theme === 'red' ? 'accent-red-600' : 'accent-amber-500'
                          }`}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Actions: 25°+ 추천 | 파일 불러오기 | 내보내기 */}
                <div className="grid grid-cols-3 gap-1">
                  <IconTile
                    ui={ui}
                    act={act}
                    active={recommend25Active}
                    icon={<Sparkles className="w-4 h-4" />}
                    label="25°+ 추천"
                    title={
                      recommend25Active
                        ? '고도 25° 이상 추천 구분 보기 해제'
                        : '고도 25° 이상 추천 대상 / 저고도 / 지평 아래로 목록 구분 표시 (빈 목록이면 밝은 천체 자동 추가)'
                    }
                    onClick={handleToggleRecommend25}
                  />
                  <IconTile
                    ui={ui}
                    act={act}
                    disabled={skylistBusy}
                    icon={<Upload className="w-4 h-4" />}
                    label={skylistBusy ? '분석 중…' : '불러오기'}
                    title="SkySafari .skylist 파일을 파일명 그대로 목록관리에 등록하고 오늘 관측으로 연동"
                    onClick={() => triggerSkylistFilePicker({ makeTonight: true })}
                  />
                  <IconTile
                    ui={ui}
                    act={act}
                    disabled={sessionPlan.length === 0}
                    icon={<Download className="w-4 h-4" />}
                    label="내보내기"
                    title="오늘 밤 관측목록을 SkySafari 호환 .skylist 파일로 내보내기"
                    onClick={() => {
                      onExportSkylist('__tonight__');
                      setSkylistNotice(
                        `‘오늘 밤 관측목록’ .skylist 저장 완료 (${sessionPlan.length}개)`
                      );
                    }}
                  />
                </div>

                {/* Tonight Observation Time Planner Card */}
                <div
                  className={`border px-2 py-1.5 space-y-1.5 ${ui.border} ${
                    theme === 'white'
                      ? 'bg-[#FAF8F4]/85'
                      : theme === 'red'
                      ? 'bg-[#160405]/85'
                      : 'bg-[var(--ui-bg-main)]/75'
                  }`}
                  style={{ borderRadius: '6px' }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] font-semibold tracking-[-0.04em] flex items-center gap-1 min-w-0 ${ui.textPrimary}`}
                    >
                      <Clock className={`w-3 h-3 shrink-0 ${tonightPlanTime.enabled ? ui.accentText : ui.textMuted}`} />
                      <span className="truncate">오늘 밤 관측시간</span>
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {tonightPlanTime.enabled && onChangeObserver && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeObserver((p) => ({
                              ...p,
                              useLiveTime: false,
                              isPlaying: false,
                              timestampMs: tonightWindow.startMs,
                            }))
                          }
                          title={`성도 시각을 ${tonightWindow.startLabel}로 맞추기`}
                          className={`px-1.5 py-0.5 border text-[9px] tracking-[-0.04em] font-medium whitespace-nowrap cursor-pointer ${ui.buttonIdle}`}
                          style={{ borderRadius: '4px' }}
                        >
                          차트적용
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setTonightPlanTime((p) => ({ ...p, enabled: !p.enabled }))
                        }
                        aria-pressed={tonightPlanTime.enabled}
                        title={
                          tonightPlanTime.enabled
                            ? '설정한 오늘 밤 관측시간 기준으로 판별 중 (클릭 시 현재 차트시각 기준)'
                            : '현재 차트시각 기준 (클릭 시 오늘 밤 관측시간 지정)'
                        }
                        className={`px-1.5 py-0.5 border text-[9px] tracking-[-0.04em] font-semibold whitespace-nowrap cursor-pointer ${
                          tonightPlanTime.enabled ? ui.buttonActive : ui.buttonIdle
                        }`}
                        style={{ borderRadius: '4px' }}
                      >
                        {tonightPlanTime.enabled ? '시간지정 ON' : '차트시각 기준'}
                      </button>
                    </div>
                  </div>

                  {tonightPlanTime.enabled && (
                    <>
                      <div className="flex items-center gap-1">
                        <input
                          type="time"
                          value={tonightPlanTime.startTime}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (/^\d{2}:\d{2}$/.test(v)) {
                              setTonightPlanTime((p) => ({ ...p, startTime: v }));
                            }
                          }}
                          aria-label="오늘 밤 관측 시작 시간"
                          className={`flex-1 min-w-0 px-1.5 py-0.5 border text-[10px] font-mono tabular-nums ${ui.input}`}
                          style={{ borderRadius: '4px' }}
                        />
                        <span className={`text-[10px] font-mono shrink-0 ${ui.textMuted}`}>~</span>
                        <input
                          type="time"
                          value={tonightPlanTime.endTime}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (/^\d{2}:\d{2}$/.test(v)) {
                              setTonightPlanTime((p) => ({ ...p, endTime: v }));
                            }
                          }}
                          aria-label="오늘 밤 관측 종료 시간"
                          className={`flex-1 min-w-0 px-1.5 py-0.5 border text-[10px] font-mono tabular-nums ${ui.input}`}
                          style={{ borderRadius: '4px' }}
                        />
                        <span
                          className={`text-[9px] font-mono tabular-nums whitespace-nowrap shrink-0 px-1 ${ui.accentText}`}
                        >
                          {tonightWindow.isSingleInstant
                            ? '단일'
                            : formatObsDuration(tonightWindow.durationMinutes)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          {(
                            [
                              { label: '19~23', s: '19:00', e: '23:00' },
                              { label: '21~02', s: '21:00', e: '02:00' },
                              { label: '00~05', s: '00:00', e: '05:00' },
                            ] as const
                          ).map((preset) => {
                            const isPreset =
                              tonightPlanTime.startTime === preset.s &&
                              tonightPlanTime.endTime === preset.e;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() =>
                                  setTonightPlanTime((p) => ({
                                    ...p,
                                    startTime: preset.s,
                                    endTime: preset.e,
                                  }))
                                }
                                className={`px-1 py-0.5 border text-[8.5px] font-mono tabular-nums whitespace-nowrap cursor-pointer ${
                                  isPreset ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '3px' }}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                        <label className="flex items-center gap-1 cursor-pointer shrink-0 select-none">
                          <input
                            type="checkbox"
                            checked={tonightPlanTime.onlyObservable}
                            onChange={(e) =>
                              setTonightPlanTime((p) => ({
                                ...p,
                                onlyObservable: e.target.checked,
                              }))
                            }
                            className="w-3 h-3 accent-cyan-500 cursor-pointer"
                          />
                          <span
                            className={`text-[9.5px] tracking-[-0.04em] whitespace-nowrap ${
                              tonightPlanTime.onlyObservable ? ui.accentText : ui.textMuted
                            }`}
                          >
                            볼 수 있는 것만
                          </span>
                        </label>
                      </div>
                    </>
                  )}
                </div>
                    </div>
                  )}
                </div>

                {resolvedSessionItems.length === 0 ? (
                  <div
                    className={`border p-4 text-center space-y-1.5 ${ui.border} ${ui.textMuted}`}
                    style={{ borderRadius: '6px' }}
                  >
                    <div className="tracking-[-0.04em]">오늘 밤 목록에 저장된 대상이 없습니다.</div>
                    <p className="text-[10px] tracking-[-0.04em] leading-snug break-keep">
                      성도에서 천체를 클릭해 직접 추가하거나, 목록관리에서 원하는 목록의 ‘오늘 관측’을 체크해 연동하세요.
                    </p>
                  </div>
                ) : (() => {
                  const renderTonightRow = (
                    {
                      entry,
                      item,
                      hz,
                      windowEval,
                    }: {
                      entry: ObservingSessionEntry;
                      item: SelectedItem;
                      hz: { altDeg: number; azDeg: number };
                      windowEval: TargetWindowEvaluation;
                    },
                    highlightRecommended = false
                  ) => {
                    const displayAltDeg = tonightPlanTime.enabled
                      ? windowEval.peakAltDeg
                      : hz.altDeg;
                    const displayAzDeg = tonightPlanTime.enabled
                      ? windowEval.peakAzDeg
                      : hz.azDeg;
                    const isBelowHorizon = displayAltDeg < 0;
                    const isManual = manualEntryIdSet.has(entry.id);
                    const title =
                      item.kind === 'dso'
                        ? (() => {
                            const displayName = formatObjectDisplayName(
                              item.data.koName,
                              item.data.name,
                              '',
                              nameLanguage
                            );
                            return `${formatCatalogCode(item.data.id) || item.data.id}${
                              displayName ? ` · ${displayName}` : ''
                            }`;
                          })()
                        : item.kind === 'double'
                        ? `${formatObjectDisplayName(
                            item.data.koName,
                            item.data.name,
                            item.data.bayer || item.data.disc,
                            nameLanguage
                          )} (${item.data.sep.toFixed(1)}″)`
                        : formatObjectDisplayName(
                            item.data.koName,
                            item.data.name,
                            item.data.id,
                            nameLanguage
                          );

                    const isSelectedRow = Boolean(
                      selected && selected.kind === item.kind && selected.data.id === item.data.id
                    );
                    const rowBgClass = isSelectedRow
                      ? theme === 'white'
                        ? 'bg-sky-100/95 hover:bg-sky-200/80 border-l-2 border-l-blue-600'
                        : theme === 'red'
                        ? 'bg-[#3D0909] hover:bg-[#4C0D0D] border-l-2 border-l-[#FF5252]'
                        : 'bg-cyan-500/25 hover:bg-cyan-500/32 border-l-2 border-l-cyan-400'
                      : isBelowHorizon
                      ? theme === 'white'
                        ? 'bg-slate-100/65 hover:bg-slate-200/80'
                        : theme === 'red'
                        ? 'bg-[#080101] hover:bg-[#190404]'
                        : 'bg-slate-950/40 hover:bg-slate-800/70'
                      : theme === 'white'
                      ? 'bg-emerald-50/75 hover:bg-emerald-200/75'
                      : theme === 'red'
                      ? 'bg-[#190507] hover:bg-[#310A0E]'
                      : 'bg-emerald-500/10 hover:bg-emerald-500/28';
                    const rowOpacityClass = isBelowHorizon
                      ? isSelectedRow
                        ? 'opacity-75'
                        : 'opacity-45 hover:opacity-80'
                      : '';
                    const titleColorClass = isSelectedRow
                      ? theme === 'white'
                        ? 'text-blue-950 font-semibold'
                        : theme === 'red'
                        ? 'text-[#FF8585] font-semibold'
                        : 'text-cyan-100 font-semibold'
                      : isBelowHorizon
                      ? theme === 'white'
                        ? 'text-slate-500'
                        : theme === 'red'
                        ? 'text-[#991B1B]'
                        : 'text-slate-400'
                      : ui.textPrimary;
                    const metaColorClass = isSelectedRow
                      ? theme === 'white'
                        ? 'text-blue-700'
                        : theme === 'red'
                        ? 'text-[#FCA5A5]'
                        : 'text-cyan-300/90'
                      : isBelowHorizon
                      ? theme === 'white'
                        ? 'text-slate-400'
                        : theme === 'red'
                        ? 'text-[#7F1D1D]'
                        : 'text-slate-500'
                      : ui.textMuted;

                    const reorderIdx = !recommend25Active
                      ? resolvedSessionItems.findIndex((r) => r.entry.id === entry.id)
                      : -1;
                    const canReorderTonight =
                      reorderEditMode &&
                      !recommend25Active &&
                      resolvedSessionItems.length > 1 &&
                      reorderIdx >= 0;

                    return (
                      <div
                        key={entry.id}
                        draggable={canReorderTonight}
                        onMouseEnter={() => onHoverPreview?.({ kind: 'session_entry', entry })}
                        onMouseLeave={() => onHoverPreview?.(null)}
                        onDragStart={(e) => {
                          if (!canReorderTonight) return;
                          setDragSessionState({ kind: 'tonight', id: entry.id });
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', entry.id);
                        }}
                        onDragOver={(e) => {
                          if (
                            !canReorderTonight ||
                            !dragSessionState ||
                            dragSessionState.kind !== 'tonight' ||
                            dragSessionState.id === entry.id
                          ) {
                            return;
                          }
                          e.preventDefault();
                          setDragOverSessionKey(`tonight:${entry.id}`);
                        }}
                        onDragLeave={() => {
                          if (dragOverSessionKey === `tonight:${entry.id}`) {
                            setDragOverSessionKey(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (
                            canReorderTonight &&
                            dragSessionState &&
                            dragSessionState.kind === 'tonight' &&
                            dragSessionState.id !== entry.id
                          ) {
                            onReorderTonightEntries(dragSessionState.id, entry.id);
                          }
                          setDragSessionState(null);
                          setDragOverSessionKey(null);
                        }}
                        onDragEnd={() => {
                          setDragSessionState(null);
                          setDragOverSessionKey(null);
                        }}
                        className={`p-2 flex items-start gap-1.5 transition-[background-color,opacity] ${rowBgClass} ${rowOpacityClass} ${
                          dragOverSessionKey === `tonight:${entry.id}`
                            ? 'ring-1 ring-inset ring-cyan-400'
                            : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleObserved(entry.id, '__tonight__')}
                          title={entry.observed ? '관측 완료 취소' : '관측 완료 표시'}
                          className="mt-0.5 shrink-0"
                        >
                          {entry.observed ? (
                            <CheckCircle2
                              className={`w-3.5 h-3.5 ${
                                isBelowHorizon ? metaColorClass : ui.accentText
                              }`}
                            />
                          ) : (
                            <Circle className={`w-3.5 h-3.5 ${metaColorClass}`} />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => jumpToSessionObject(item)}
                          title={title}
                          className="flex-1 text-left min-w-0"
                        >
                          <div className="flex items-center gap-1 min-w-0">
                            <span
                              className={`text-[11px] tracking-[-0.04em] font-medium truncate ${
                                entry.observed ? 'line-through opacity-60 ' : ''
                              }${titleColorClass}`}
                            >
                              {title}
                            </span>
                            {activeTonightList && isManual && (
                              <span
                                className={`text-[8.5px] font-mono px-1 py-0 border shrink-0 leading-tight ${
                                  isBelowHorizon
                                    ? `${ui.border} ${metaColorClass}`
                                    : `${ui.border} ${ui.accentText}`
                                }`}
                                style={{ borderRadius: '3px' }}
                                title="오늘 밤 관측목록에 직접 추가한 대상 (목록관리 미반영)"
                              >
                                직접
                              </span>
                            )}
                          </div>
                          <div className={`flex items-center gap-2 min-w-0 mt-0.5 ${metaColorClass}`}>
                            {typeof item.data.mag === 'number' &&
                              Number.isFinite(item.data.mag) &&
                              item.data.mag < 90 && (
                                <MetaChip icon={<Gauge className="w-2.5 h-2.5" />} title="등급">
                                  {item.data.mag.toFixed(1)}m
                                </MetaChip>
                              )}
                            <MetaChip
                              icon={<Mountain className="w-2.5 h-2.5" />}
                              title={
                                tonightPlanTime.enabled && !tonightWindow.isSingleInstant
                                  ? '관측시간 중 최고 고도 · 방위'
                                  : '현재 고도 · 방위'
                              }
                              className={
                                highlightRecommended && !isBelowHorizon
                                  ? `${ui.accentText} font-semibold`
                                  : ''
                              }
                            >
                              {tonightPlanTime.enabled && !tonightWindow.isSingleInstant ? '최고 ' : ''}
                              {displayAltDeg.toFixed(1)}° {getCompassDirection(displayAzDeg)}
                            </MetaChip>
                            {isBelowHorizon ? (
                              <MetaChip title="지평선 아래">
                                {tonightPlanTime.enabled ? '관측시간 지평 아래' : '지평 아래'}
                              </MetaChip>
                            ) : tonightPlanTime.enabled ? (
                              <MetaChip icon={<Clock className="w-2.5 h-2.5" />} title="최고 고도 시각">
                                {formatTimeHHMM(windowEval.peakTimeMs)}
                              </MetaChip>
                            ) : null}
                          </div>
                          {tonightPlanTime.enabled && !isBelowHorizon && !tonightWindow.isSingleInstant && windowEval.visibleStartMs !== null && windowEval.visibleEndMs !== null && (
                            <div className={`flex items-center gap-2 min-w-0 mt-0.5 ${metaColorClass}`}>
                              <MetaChip title="관측 가능 시간대">
                                가능 {formatTimeHHMM(windowEval.visibleStartMs)}~{formatTimeHHMM(windowEval.visibleEndMs)} ({formatObsDuration(windowEval.observableMinutes)})
                              </MetaChip>
                              <MetaChip title="시작 → 끝 고도">
                                {Math.round(windowEval.startAltDeg)}°→{Math.round(windowEval.endAltDeg)}°
                              </MetaChip>
                            </div>
                          )}
                        </button>
                        {tonightPlanTime.enabled && !isBelowHorizon && onChangeObserver && (
                          <button
                            type="button"
                            onClick={() => {
                              jumpToSessionObject(item);
                              onChangeObserver((p) => ({
                                ...p,
                                useLiveTime: false,
                                isPlaying: false,
                                timestampMs: windowEval.peakTimeMs,
                              }));
                            }}
                            title={`성도 시각을 최적 고도 시각(${formatTimeHHMM(windowEval.peakTimeMs)})으로 맞추고 대상 보기`}
                            aria-label={`${title} 최적 시각 보기`}
                            className={`p-0.5 ${metaColorClass} hover:opacity-100 shrink-0 cursor-pointer`}
                          >
                            <Clock className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirmDialog({
                              title: isManual ? '관측목록 항목 제거' : '오늘 밤 목록에서 숨기기',
                              message: isManual
                                ? `‘${title}’을(를) 오늘 밤 관측목록에서 제거하시겠습니까?`
                                : `‘${title}’을(를) 오늘 밤 관측목록에서 제거하시겠습니까?`,
                              detail: isManual
                                ? undefined
                                : '목록관리의 원본 목록에는 그대로 유지됩니다.',
                              confirmLabel: '제거',
                            });
                            if (ok) onToggleSessionItem(item, '__tonight__');
                          }}
                          title={
                            isManual
                              ? '오늘 밤 관측목록에서 제거'
                              : '오늘 밤 관측목록에서만 숨기기 (목록관리 원본 유지)'
                          }
                          className={`p-0.5 ${metaColorClass} hover:opacity-100 shrink-0`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        {canReorderTonight && (
                          <div className="flex flex-col shrink-0 ml-0.5">
                            <button
                              type="button"
                              disabled={reorderIdx === 0}
                              onClick={() =>
                                onReorderTonightEntries(
                                  entry.id,
                                  resolvedSessionItems[reorderIdx - 1].entry.id
                                )
                              }
                              title="위로 이동"
                              aria-label={`${title} 위로 이동`}
                              className={`p-0 leading-none disabled:opacity-25 ${metaColorClass} hover:opacity-100`}
                            >
                              <ChevronUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={reorderIdx === resolvedSessionItems.length - 1}
                              onClick={() =>
                                onReorderTonightEntries(
                                  entry.id,
                                  resolvedSessionItems[reorderIdx + 1].entry.id
                                )
                              }
                              title="아래로 이동"
                              aria-label={`${title} 아래로 이동`}
                              className={`p-0 leading-none disabled:opacity-25 ${metaColorClass} hover:opacity-100`}
                            >
                              <ChevronDown className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  };

                  if (!recommend25Active) {
                    const filteredTonightItems =
                      tonightPlanTime.enabled && tonightPlanTime.onlyObservable
                        ? resolvedSessionItems.filter((x) => x.windowEval.canObserve)
                        : resolvedSessionItems;
                    const sortedTonightItems =
                      tonightPlanTime.enabled && tonightPlanTime.sortBy === 'alt'
                        ? [...filteredTonightItems].sort(
                            (a, b) => b.windowEval.peakAltDeg - a.windowEval.peakAltDeg
                          )
                        : tonightPlanTime.enabled && tonightPlanTime.sortBy === 'peakTime'
                        ? [...filteredTonightItems].sort((a, b) => {
                            if (a.windowEval.canObserve !== b.windowEval.canObserve) {
                              return a.windowEval.canObserve ? -1 : 1;
                            }
                            return a.windowEval.peakTimeMs - b.windowEval.peakTimeMs;
                          })
                        : filteredTonightItems;
                    const tonightListContainerCls =
                      theme === 'white'
                        ? 'border-emerald-300/75 divide-emerald-200/80'
                        : theme === 'red'
                        ? 'border-[#6E1620] divide-[#4B0E16]'
                        : 'border-emerald-500/30 divide-emerald-500/20';
                    const canShowEditBtn =
                      sortedTonightItems.length > 1 &&
                      (!tonightPlanTime.enabled ||
                        (!tonightPlanTime.onlyObservable && tonightPlanTime.sortBy === 'order'));
                    return (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1 px-0.5">
                          <span className={`text-[9.5px] font-medium truncate ${ui.textMuted}`}>
                            {tonightPlanTime.enabled && tonightPlanTime.onlyObservable
                              ? `관측 가능 (${sortedTonightItems.length}/${resolvedSessionItems.length})`
                              : `관측 대상 (${sortedTonightItems.length})`}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {tonightPlanTime.enabled && sortedTonightItems.length > 1 && (
                              <select
                                value={tonightPlanTime.sortBy}
                                onChange={(e) =>
                                  setTonightPlanTime((p) => ({
                                    ...p,
                                    sortBy: e.target.value as 'order' | 'alt' | 'peakTime',
                                  }))
                                }
                                aria-label="관측목록 정렬 기준"
                                className={`px-1 py-0.5 border text-[9px] cursor-pointer ${ui.input}`}
                                style={{ borderRadius: '4px' }}
                              >
                                <option value="order">목록순</option>
                                <option value="alt">최고고도순</option>
                                <option value="peakTime">최적시각순</option>
                              </select>
                            )}
                            {canShowEditBtn && (
                              <button
                                type="button"
                                onClick={() => setReorderEditMode((v) => !v)}
                                title={reorderEditMode ? '순서 편집 종료' : '대상 순서 편집 (드래그 · 위/아래 이동)'}
                                aria-label="순서 편집"
                                aria-pressed={reorderEditMode}
                                className={`p-1 border shrink-0 transition-colors cursor-pointer ${
                                  reorderEditMode ? act : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '4px' }}
                              >
                                <ArrowUpDown className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        {sortedTonightItems.length === 0 ? (
                          <div
                            className={`border p-3 text-center text-[10px] tracking-[-0.04em] ${ui.border} ${ui.textMuted}`}
                            style={{ borderRadius: '6px' }}
                          >
                            지정한 관측시간({tonightWindow.startLabel}~{tonightWindow.endLabel})에 지평선 위로 뜨는 대상이 없습니다.
                          </div>
                        ) : (
                          <div
                            className={`border divide-y overflow-hidden ${tonightListContainerCls}`}
                            style={{ borderRadius: '6px' }}
                          >
                            {sortedTonightItems.map((row) => renderTonightRow(row, false))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const recCardBorder =
                    theme === 'white'
                      ? 'border-emerald-400/80'
                      : theme === 'red'
                      ? 'border-[#B91C1C]'
                      : 'border-emerald-400/55';
                  const recHeaderCls =
                    theme === 'white'
                      ? 'bg-emerald-100/90 text-emerald-800 border-b border-emerald-300/80'
                      : theme === 'red'
                      ? 'bg-[#26060A] text-[#FF5C5C] border-b border-[#6E1620]'
                      : 'bg-emerald-500/20 text-emerald-300 border-b border-emerald-400/35';
                  const lowCardBorder =
                    theme === 'white'
                      ? 'border-emerald-300/65'
                      : theme === 'red'
                      ? 'border-[#5C121A]'
                      : 'border-emerald-500/25';
                  const lowHeaderCls =
                    theme === 'white'
                      ? 'bg-emerald-50 text-emerald-700 border-b border-emerald-200/80'
                      : theme === 'red'
                      ? 'bg-[#190406] text-[#DC2626] border-b border-[#4B0E16]'
                      : 'bg-emerald-950/55 text-emerald-200/85 border-b border-emerald-500/25';
                  const belowCardBorder =
                    theme === 'white'
                      ? 'border-slate-200'
                      : theme === 'red'
                      ? 'border-[#3F0A0A]'
                      : 'border-slate-800/70';
                  const belowHeaderCls =
                    theme === 'white'
                      ? 'bg-slate-100 text-slate-500 border-b border-slate-200'
                      : theme === 'red'
                      ? 'bg-[#0E0101] text-[#7F1D1D] border-b border-[#3F0A0A]'
                      : 'bg-slate-900/85 text-slate-500 border-b border-slate-800/70';
                  const emeraldDividerCls =
                    theme === 'white'
                      ? 'divide-emerald-200/80'
                      : theme === 'red'
                      ? 'divide-[#4B0E16]'
                      : 'divide-emerald-500/20';

                  return (
                    <div className="space-y-2">
                      {/* Section 1: 25°+ Recommended Targets */}
                      <div
                        className={`border overflow-hidden ${recCardBorder}`}
                        style={{ borderRadius: '6px' }}
                      >
                        <div
                          className={`px-2 py-1.5 flex items-center justify-between gap-1 text-[10px] font-semibold tracking-[-0.04em] ${recHeaderCls}`}
                        >
                          <span className="flex items-center gap-1 min-w-0 truncate">
                            <Sparkles className="w-3 h-3 shrink-0" />
                            <span>고도 25° 이상 추천</span>
                          </span>
                          <span className="font-mono tabular-nums shrink-0">
                            {groupedTonightItems.above25.length}개
                          </span>
                        </div>
                        {groupedTonightItems.above25.length === 0 ? (
                          <div className={`p-2.5 text-center space-y-1.5 ${ui.textMuted}`}>
                            <div className="text-[10px] tracking-[-0.04em]">
                              현재 고도 25° 이상인 대상이 없습니다.
                            </div>
                            <button
                              type="button"
                              onClick={addBrightRecommendedTonight}
                              className={`px-2 py-1 border text-[9.5px] font-medium tracking-[-0.04em] inline-flex items-center gap-1 ${ui.buttonIdle}`}
                              style={{ borderRadius: '4px' }}
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>밝은 25°+ 추천 천체 추가</span>
                            </button>
                          </div>
                        ) : (
                          <div className={`divide-y ${emeraldDividerCls}`}>
                            {groupedTonightItems.above25.map((row) => renderTonightRow(row, true))}
                          </div>
                        )}
                      </div>

                      {/* Section 2: Low-altitude risen targets (0° ~ 25°) */}
                      {groupedTonightItems.lowAlt.length > 0 && (
                        <div
                          className={`border overflow-hidden ${lowCardBorder}`}
                          style={{ borderRadius: '6px' }}
                        >
                          <div
                            className={`px-2 py-1.5 flex items-center justify-between gap-1 text-[10px] font-semibold tracking-[-0.04em] ${lowHeaderCls}`}
                          >
                            <span>지평 위 · 25° 미만</span>
                            <span className="font-mono tabular-nums shrink-0">
                              {groupedTonightItems.lowAlt.length}개
                            </span>
                          </div>
                          <div className={`divide-y ${emeraldDividerCls}`}>
                            {groupedTonightItems.lowAlt.map((row) => renderTonightRow(row, false))}
                          </div>
                        </div>
                      )}

                      {/* Section 3: Below-horizon targets (< 0°) */}
                      {!tonightPlanTime.onlyObservable && groupedTonightItems.belowHorizon.length > 0 && (
                        <div
                          className={`border overflow-hidden ${belowCardBorder}`}
                          style={{ borderRadius: '6px' }}
                        >
                          <div
                            className={`px-2 py-1.5 flex items-center justify-between gap-1 text-[10px] font-semibold tracking-[-0.04em] opacity-75 ${belowHeaderCls}`}
                          >
                            <span>
                              {tonightPlanTime.enabled
                                ? '관측시간 중 지평 아래'
                                : '현재 뜨지 않은 대상 (지평 아래)'}
                            </span>
                            <span className="font-mono tabular-nums shrink-0">
                              {groupedTonightItems.belowHorizon.length}개
                            </span>
                          </div>
                          <div className={`divide-y ${ui.divider}`}>
                            {groupedTonightItems.belowHorizon.map((row) =>
                              renderTonightRow(row, false)
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : activeManageList ? (
              /* Sub-tab 2 Detail View: 선택한 관측목록 상세 (챌린지처럼 ← 목록으로 복귀) */
              (() => {
                const list = activeManageList;
                const isTonight = list.id === tonightListId;
                const isRenaming = renamingListId === list.id;
                const detailItems = resolveEntriesList(list.entries);
                const observedCount = list.entries.filter((e) => e.observed).length;
                const risenCount = detailItems.filter((x) =>
                  tonightPlanTime.enabled ? x.windowEval.canObserve : x.hz.altDeg >= 0
                ).length;
                const detailDividerCls =
                  theme === 'white'
                    ? 'border-emerald-300/75 divide-emerald-200/80'
                    : theme === 'red'
                    ? 'border-[#6E1620] divide-[#4B0E16]'
                    : 'border-emerald-500/30 divide-emerald-500/20';

                return (
                  <div className="space-y-2.5">
                    {/* Top Action Bar with ← 목록 button */}
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedManageListId(null);
                          setRenamingListId(null);
                        }}
                        className={`px-1.5 py-1 border text-[10px] tracking-[-0.05em] font-medium flex items-center gap-1 cursor-pointer ${ui.buttonIdle}`}
                        style={{ borderRadius: '4px' }}
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>목록</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSetTonightList(list.id)}
                          title={
                            isTonight
                              ? '클릭하여 오늘 관측 연동 해제'
                              : '이 목록을 오늘 밤 관측목록에 반영'
                          }
                          aria-checked={isTonight}
                          role="checkbox"
                          className={`px-1.5 py-1 border text-[9.5px] font-semibold tracking-[-0.05em] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            isTonight ? ui.buttonActive : ui.buttonIdle
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          {isTonight ? (
                            <CheckSquare className="w-3 h-3 shrink-0" />
                          ) : (
                            <Square className="w-3 h-3 shrink-0" />
                          )}
                          <span>오늘 관측</span>
                        </button>
                        <button
                          type="button"
                          disabled={skylistBusy}
                          onClick={() =>
                            triggerSkylistFilePicker({
                              targetListId: list.id,
                              makeTonight: false,
                            })
                          }
                          title={`‘${list.name}’ 목록으로 .skylist 파일 가져오기`}
                          aria-label="파일 가져오기"
                          className={`p-1 border shrink-0 cursor-pointer ${ui.buttonIdle} ${
                            skylistBusy ? 'opacity-50 cursor-wait' : ''
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          <Upload className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingListId(list.id);
                            setRenameDraft(list.name);
                          }}
                          title="목록명 수정"
                          aria-label="목록명 수정"
                          className={`p-1 border shrink-0 cursor-pointer ${ui.buttonIdle}`}
                          style={{ borderRadius: '4px' }}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={list.entries.length === 0}
                          onClick={() => {
                            onExportSkylist(list.id);
                            setSkylistNotice(
                              `‘${list.name}’ .skylist 저장 완료 (${list.entries.length}개)`
                            );
                          }}
                          title="이 목록을 .skylist 파일로 내보내기"
                          aria-label="내보내기"
                          className={`p-1 border shrink-0 ${
                            list.entries.length === 0
                              ? `${ui.buttonIdle} opacity-40 cursor-not-allowed`
                              : `${ui.buttonIdle} cursor-pointer`
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          <Download className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await onDeleteObservingList(list.id);
                            if (ok !== false) {
                              setSelectedManageListId(null);
                              if (lastSelectedManageListId === list.id) {
                                setLastSelectedManageListId(null);
                              }
                              if (renamingListId === list.id) {
                                setRenamingListId(null);
                              }
                            }
                          }}
                          title="이 목록 삭제"
                          aria-label="목록 삭제"
                          className={`p-1 border shrink-0 cursor-pointer transition-colors ${
                            theme === 'white'
                              ? 'border-red-300 text-red-600 hover:bg-red-50'
                              : 'border-red-500/40 text-red-400 hover:bg-red-500/15'
                          }`}
                          style={{ borderRadius: '4px' }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* List Overview Card */}
                    <div
                      className={`border px-2.5 py-2 space-y-1.5 ${ui.border}`}
                      style={{ borderRadius: '6px' }}
                    >
                      {isRenaming ? (
                        <div className="flex items-center gap-1 min-w-0">
                          <input
                            type="text"
                            value={renameDraft}
                            autoFocus
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && renameDraft.trim()) {
                                onRenameObservingList(list.id, renameDraft.trim());
                                setRenamingListId(null);
                              } else if (e.key === 'Escape') {
                                setRenamingListId(null);
                              }
                            }}
                            className={`flex-1 min-w-0 px-1.5 py-0.5 border text-[11px] ${ui.input}`}
                            style={{ borderRadius: '4px' }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (renameDraft.trim()) {
                                onRenameObservingList(list.id, renameDraft.trim());
                              }
                              setRenamingListId(null);
                            }}
                            title="이름 저장"
                            className={`p-1 border shrink-0 ${ui.buttonActive}`}
                            style={{ borderRadius: '4px' }}
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingListId(null)}
                            title="취소"
                            className={`p-1 border shrink-0 ${ui.buttonIdle}`}
                            style={{ borderRadius: '4px' }}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          <span
                            className={`text-[12px] font-semibold truncate tracking-[-0.04em] ${ui.textPrimary}`}
                          >
                            {list.name}
                          </span>
                          {isTonight && (
                            <span
                              className={`px-1.5 py-0.5 border text-[9px] font-semibold tracking-[-0.04em] shrink-0 ${ui.buttonActive}`}
                              style={{ borderRadius: '4px' }}
                            >
                              오늘 관측 연동 중
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono tabular-nums">
                        <span className={ui.textMuted}>
                          전체 {list.entries.length}개 · 출현 {risenCount}개
                        </span>
                        <span className={ui.accentText}>
                          완료 {observedCount}/{list.entries.length}
                        </span>
                      </div>
                    </div>

                    {/* Full Target List inside Selected Observing List */}
                    {detailItems.length === 0 ? (
                      <div
                        className={`border p-4 text-center space-y-1.5 ${ui.border} ${ui.textMuted}`}
                        style={{ borderRadius: '6px' }}
                      >
                        <div className="text-[10.5px] tracking-[-0.04em]">
                          비어 있는 관측목록입니다.
                        </div>
                        <p className="text-[9.5px] tracking-[-0.04em] leading-snug break-keep">
                          상단 파일 가져오기 버튼으로 .skylist를 불러오거나 성도에서 천체를 추가하세요.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {detailItems.length > 1 && (
                          <div className="flex items-center justify-between gap-1 px-0.5">
                            <span className={`text-[9.5px] font-medium ${ui.textMuted}`}>
                              목록 대상 ({detailItems.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => setReorderEditMode((v) => !v)}
                              title={reorderEditMode ? '순서 편집 종료' : '대상 순서 편집 (드래그 · 위/아래 이동)'}
                              aria-label="순서 편집"
                              aria-pressed={reorderEditMode}
                              className={`p-1 border shrink-0 transition-colors cursor-pointer ${reorderEditMode ? act : ui.buttonIdle}`}
                              style={{ borderRadius: '4px' }}
                            >
                              <ArrowUpDown className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                        <div
                          className={`border divide-y overflow-hidden ${detailDividerCls}`}
                          style={{ borderRadius: '6px' }}
                        >
                        {detailItems.map(({ entry, item, hz, windowEval }, entryIdx) => {
                          const displayAltDeg = tonightPlanTime.enabled
                            ? windowEval.peakAltDeg
                            : hz.altDeg;
                          const displayAzDeg = tonightPlanTime.enabled
                            ? windowEval.peakAzDeg
                            : hz.azDeg;
                          const isBelowHorizon = displayAltDeg < 0;
                          const isSelectedRow = Boolean(
                            selected &&
                              selected.kind === item.kind &&
                              selected.data.id === item.data.id
                          );
                          const title =
                            item.kind === 'dso'
                              ? (() => {
                                  const displayName = formatObjectDisplayName(
                                    item.data.koName,
                                    item.data.name,
                                    '',
                                    nameLanguage
                                  );
                                  return `${formatCatalogCode(item.data.id) || item.data.id}${
                                    displayName ? ` · ${displayName}` : ''
                                  }`;
                                })()
                              : item.kind === 'double'
                              ? `${formatObjectDisplayName(
                                  item.data.koName,
                                  item.data.name,
                                  item.data.bayer || item.data.disc,
                                  nameLanguage
                                )} (${item.data.sep.toFixed(1)}″)`
                              : formatObjectDisplayName(
                                  item.data.koName,
                                  item.data.name,
                                  item.data.id,
                                  nameLanguage
                                );
                          const rowBgClass = isSelectedRow
                            ? theme === 'white'
                              ? 'bg-sky-100/95 hover:bg-sky-200/80 border-l-2 border-l-blue-600'
                              : theme === 'red'
                              ? 'bg-[#3D0909] hover:bg-[#4C0D0D] border-l-2 border-l-[#FF5252]'
                              : 'bg-cyan-500/25 hover:bg-cyan-500/32 border-l-2 border-l-cyan-400'
                            : isBelowHorizon
                            ? theme === 'white'
                              ? 'bg-slate-100/65 hover:bg-slate-200/80'
                              : theme === 'red'
                              ? 'bg-[#080101] hover:bg-[#190404]'
                              : 'bg-slate-950/40 hover:bg-slate-800/70'
                            : theme === 'white'
                            ? 'bg-emerald-50/70 hover:bg-emerald-200/75'
                            : theme === 'red'
                            ? 'bg-[#190507] hover:bg-[#310A0E]'
                            : 'bg-emerald-500/10 hover:bg-emerald-500/28';
                          const rowOpacityClass = isBelowHorizon
                            ? isSelectedRow
                              ? 'opacity-75'
                              : 'opacity-45 hover:opacity-80'
                            : '';
                          const titleColorClass = isSelectedRow
                            ? theme === 'white'
                              ? 'text-blue-950 font-semibold'
                              : theme === 'red'
                              ? 'text-[#FF8585] font-semibold'
                              : 'text-cyan-100 font-semibold'
                            : isBelowHorizon
                            ? theme === 'white'
                              ? 'text-slate-500'
                              : theme === 'red'
                              ? 'text-[#991B1B]'
                              : 'text-slate-400'
                            : ui.textPrimary;
                          const metaColorClass = isSelectedRow
                            ? theme === 'white'
                              ? 'text-blue-700'
                              : theme === 'red'
                              ? 'text-[#FCA5A5]'
                              : 'text-cyan-300/90'
                            : isBelowHorizon
                            ? theme === 'white'
                              ? 'text-slate-400'
                              : theme === 'red'
                              ? 'text-[#7F1D1D]'
                              : 'text-slate-500'
                            : ui.textMuted;

                          const canReorderEntry = reorderEditMode && detailItems.length > 1;
                          return (
                            <div
                              key={entry.id}
                              draggable={canReorderEntry}
                              onMouseEnter={() =>
                                onHoverPreview?.({ kind: 'session_entry', entry })
                              }
                              onMouseLeave={() => onHoverPreview?.(null)}
                              onDragStart={(e) => {
                                if (!canReorderEntry) return;
                                e.stopPropagation();
                                setDragSessionState({
                                  kind: 'listEntry',
                                  listId: list.id,
                                  id: entry.id,
                                });
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', entry.id);
                              }}
                              onDragOver={(e) => {
                                if (
                                  !canReorderEntry ||
                                  !dragSessionState ||
                                  dragSessionState.kind !== 'listEntry' ||
                                  dragSessionState.listId !== list.id ||
                                  dragSessionState.id === entry.id
                                ) {
                                  return;
                                }
                                e.preventDefault();
                                e.stopPropagation();
                                setDragOverSessionKey(`entry:${list.id}:${entry.id}`);
                              }}
                              onDragLeave={() => {
                                if (dragOverSessionKey === `entry:${list.id}:${entry.id}`) {
                                  setDragOverSessionKey(null);
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (
                                  canReorderEntry &&
                                  dragSessionState &&
                                  dragSessionState.kind === 'listEntry' &&
                                  dragSessionState.listId === list.id &&
                                  dragSessionState.id !== entry.id
                                ) {
                                  onReorderObservingListEntries(
                                    list.id,
                                    dragSessionState.id,
                                    entry.id
                                  );
                                }
                                setDragSessionState(null);
                                setDragOverSessionKey(null);
                              }}
                              onDragEnd={() => {
                                setDragSessionState(null);
                                setDragOverSessionKey(null);
                              }}
                              className={`p-2 flex items-start gap-1.5 transition-[background-color,opacity] ${rowBgClass} ${rowOpacityClass} ${
                                dragOverSessionKey === `entry:${list.id}:${entry.id}`
                                  ? 'ring-1 ring-inset ring-cyan-400'
                                  : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => onToggleObserved(entry.id, list.id)}
                                title={entry.observed ? '관측 완료 취소' : '관측 완료 표시'}
                                className="mt-0.5 shrink-0"
                              >
                                {entry.observed ? (
                                  <CheckCircle2
                                    className={`w-3.5 h-3.5 ${
                                      isBelowHorizon ? metaColorClass : ui.accentText
                                    }`}
                                  />
                                ) : (
                                  <Circle className={`w-3.5 h-3.5 ${metaColorClass}`} />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => jumpToSessionObject(item)}
                                title={title}
                                className="flex-1 text-left min-w-0 cursor-pointer"
                              >
                                <div
                                  className={`text-[11px] truncate tracking-[-0.04em] font-medium ${
                                    entry.observed ? 'line-through opacity-60 ' : ''
                                  }${titleColorClass}`}
                                >
                                  {title}
                                </div>
<div className={`flex items-center gap-2 min-w-0 mt-0.5 ${metaColorClass}`}>
                                  {typeof item.data.mag === 'number' &&
                                    Number.isFinite(item.data.mag) &&
                                    item.data.mag < 90 && (
                                      <MetaChip icon={<Gauge className="w-2.5 h-2.5" />} title="등급">
                                        {item.data.mag.toFixed(1)}m
                                      </MetaChip>
                                    )}
                                  <MetaChip icon={<Mountain className="w-2.5 h-2.5" />} title="고도 · 방위">
                                    {tonightPlanTime.enabled && !tonightWindow.isSingleInstant ? '최고 ' : ''}
                                    {displayAltDeg.toFixed(1)}° {getCompassDirection(displayAzDeg)}
                                  </MetaChip>
                                  {isBelowHorizon ? (
                                    <MetaChip title="지평선 아래">지평 아래</MetaChip>
                                  ) : tonightPlanTime.enabled ? (
                                    <MetaChip icon={<Clock className="w-2.5 h-2.5" />} title="최고 고도 시각">
                                      {formatTimeHHMM(windowEval.peakTimeMs)}
                                    </MetaChip>
                                  ) : null}
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await confirmDialog({
                                    title: '관측목록 항목 제거',
                                    message: `‘${title}’을(를) ‘${list.name}’ 목록에서 제거하시겠습니까?`,
                                    confirmLabel: '제거',
                                  });
                                  if (ok) onToggleSessionItem(item, list.id);
                                }}
                                title="목록에서 제거"
                                className={`p-0.5 ${metaColorClass} hover:opacity-100 shrink-0`}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                              {canReorderEntry && (
                                <div className="flex flex-col shrink-0 ml-0.5">
                                  <button
                                    type="button"
                                    disabled={entryIdx === 0}
                                    onClick={() =>
                                      onReorderObservingListEntries(
                                        list.id,
                                        entry.id,
                                        detailItems[entryIdx - 1].entry.id
                                      )
                                    }
                                    title="위로 이동"
                                    aria-label={`${title} 위로 이동`}
                                    className={`p-0 leading-none disabled:opacity-25 ${metaColorClass} hover:opacity-100`}
                                  >
                                    <ChevronUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={entryIdx === detailItems.length - 1}
                                    onClick={() =>
                                      onReorderObservingListEntries(
                                        list.id,
                                        entry.id,
                                        detailItems[entryIdx + 1].entry.id
                                      )
                                    }
                                    title="아래로 이동"
                                    aria-label={`${title} 아래로 이동`}
                                    className={`p-0 leading-none disabled:opacity-25 ${metaColorClass} hover:opacity-100`}
                                  >
                                    <ChevronDown className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              /* Sub-tab 2 List View: 목록관리 (클릭 시 상세 화면으로 진입) */
              <div className="space-y-2.5">
                {/* Create New List Form */}
                <div
                  className={`border p-2 space-y-1.5 ${ui.border}`}
                  style={{ borderRadius: '6px' }}
                >
                  <div className={`text-[10px] font-semibold tracking-[-0.04em] ${ui.textPrimary}`}>
                    새 대상 목록 만들기
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newListName}
                      onChange={(e) => setNewListName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newListName.trim()) {
                          const createdName = newListName.trim();
                          onCreateObservingList(createdName);
                          setNewListName('');
                          setSkylistNotice(
                            `‘${createdName}’ 목록이 생성되었습니다. 아래에서 대상 파일을 가져오거나 천체를 추가하세요.`
                          );
                        }
                      }}
                      placeholder="예: 메시에 대상, 봄철 은하..."
                      className={`flex-1 min-w-0 px-2 py-1 border text-[10.5px] ${ui.input}`}
                      style={{ borderRadius: '4px' }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const createdName =
                          newListName.trim() || `관측 목록 ${observingLists.length + 1}`;
                        onCreateObservingList(createdName);
                        setNewListName('');
                        setSkylistNotice(`‘${createdName}’ 목록이 생성되었습니다.`);
                      }}
                      title="새 목록 생성"
                      className={`px-2 py-1 border text-[10px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 ${ui.buttonActive}`}
                      style={{ borderRadius: '4px' }}
                    >
                      <FolderPlus className="w-3 h-3 shrink-0" />
                      <span>생성</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={skylistBusy}
                    onClick={() => triggerSkylistFilePicker({ makeTonight: false })}
                    title="SkySafari .skylist 파일을 불러와 파일명으로 새 목록 자동 생성"
                    className={`w-full py-1 px-2 border text-[10px] tracking-[-0.04em] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${ui.buttonLoad} ${
                      skylistBusy ? 'opacity-50 cursor-wait' : ''
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    <Upload className="w-3 h-3 shrink-0" />
                    <span>.skylist 파일명으로 새 목록 불러오기</span>
                  </button>
                </div>

                {/* Help note about single tonight check */}
                <div className={`text-[9.5px] leading-snug tracking-[-0.04em] px-0.5 ${ui.textMuted}`}>
                  체크박스는 <span className={ui.accentText}>한 개의 목록만</span> 활성화할 수 있으며, 체크 시 해당 목록이 <strong className={ui.textSecondary}>오늘 밤 관측목록</strong>에 반영됩니다. 목록을 클릭하면 포함된 대상을 자세히 볼 수 있습니다.
                </div>

                {/* Categorized Observing Lists */}
                {observingLists.length === 0 ? (
                  <div
                    className={`border p-4 text-center space-y-1 ${ui.border} ${ui.textMuted}`}
                    style={{ borderRadius: '6px' }}
                  >
                    <div className="text-[10.5px] tracking-[-0.04em]">등록된 관리 목록이 없습니다.</div>
                    <p className="text-[9.5px] tracking-[-0.04em] leading-snug break-keep">
                      위에서 새 목록을 생성하거나 .skylist 파일을 불러오세요.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {observingLists.length > 1 && (
                      <div className="flex items-center justify-between gap-1 px-0.5">
                        <span className={`text-[9.5px] font-medium ${ui.textMuted}`}>
                          저장된 목록 ({observingLists.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setReorderEditMode((v) => !v)}
                          title={reorderEditMode ? '순서 편집 종료' : '목록 순서 편집 (드래그 · 위/아래 이동)'}
                          aria-label="순서 편집"
                          aria-pressed={reorderEditMode}
                          className={`p-1 border shrink-0 transition-colors cursor-pointer ${reorderEditMode ? act : ui.buttonIdle}`}
                          style={{ borderRadius: '4px' }}
                        >
                          <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    <div className="space-y-2">
                    {observingLists.map((list, listIdx) => {
                      const isTonight = list.id === tonightListId;
                      const isSelectedCard = lastSelectedManageListId === list.id;
                      const isRenaming = renamingListId === list.id;
                      const canReorderList = reorderEditMode && observingLists.length > 1;

                      const cardToneClass = isSelectedCard
                        ? theme === 'white'
                          ? 'border-blue-500/80 bg-sky-100/95 hover:bg-sky-200/85'
                          : theme === 'red'
                          ? 'border-[#FF4D4D] bg-[#38080C] hover:bg-[#480B10]'
                          : 'border-cyan-400/75 bg-cyan-500/22 hover:bg-cyan-500/32'
                        : isTonight
                        ? theme === 'white'
                          ? 'border-emerald-500/80 bg-emerald-100/90 hover:bg-emerald-200/85'
                          : theme === 'red'
                          ? 'border-red-500/80 bg-[#2C080C] hover:bg-[#3B0B11]'
                          : 'border-emerald-400/65 bg-emerald-500/20 hover:bg-emerald-500/30'
                        : theme === 'white'
                        ? 'border-emerald-300/70 bg-emerald-50/75 hover:bg-emerald-200/65 hover:border-emerald-400'
                        : theme === 'red'
                        ? 'border-[#6E1620] bg-[#1A0507] hover:bg-[#2E090E] hover:border-[#9E2434]'
                        : 'border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/26 hover:border-emerald-400/60';

                      return (
                        <div
                          key={list.id}
                          draggable={canReorderList}
                          onMouseEnter={() =>
                            onHoverPreview?.({
                              kind: 'observing_list',
                              listId: list.id,
                              listName: list.name,
                              entries: list.entries,
                            })
                          }
                          onMouseLeave={() => onHoverPreview?.(null)}
                          onDragStart={(e) => {
                            if (!canReorderList) return;
                            e.stopPropagation();
                            setDragSessionState({ kind: 'list', id: list.id });
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', list.id);
                          }}
                          onDragOver={(e) => {
                            if (
                              !canReorderList ||
                              !dragSessionState ||
                              dragSessionState.kind !== 'list' ||
                              dragSessionState.id === list.id
                            ) {
                              return;
                            }
                            e.preventDefault();
                            e.stopPropagation();
                            setDragOverSessionKey(`list:${list.id}`);
                          }}
                          onDragLeave={() => {
                            if (dragOverSessionKey === `list:${list.id}`) {
                              setDragOverSessionKey(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (
                              canReorderList &&
                              dragSessionState &&
                              dragSessionState.kind === 'list' &&
                              dragSessionState.id !== list.id
                            ) {
                              onReorderObservingLists(dragSessionState.id, list.id);
                            }
                            setDragSessionState(null);
                            setDragOverSessionKey(null);
                          }}
                          onDragEnd={() => {
                            setDragSessionState(null);
                            setDragOverSessionKey(null);
                          }}
                          className={`border transition-colors overflow-hidden ${cardToneClass} ${
                            dragOverSessionKey === `list:${list.id}` ? 'ring-1 ring-cyan-400' : ''
                          }`}
                          style={{ borderRadius: '6px' }}
                        >
                          <div className="px-1.5 py-1.5">
                            {/* Single compact row: Tonight Checkbox + List Name (count) + Edit/Export/Delete + Right-End Reorder */}
                            <div className="flex items-center gap-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => onSetTonightList(list.id)}
                                title={
                                  isTonight
                                    ? '클릭하여 오늘 관측 연동 해제 (직접 추가 대상만 유지)'
                                    : '이 목록을 오늘 밤 관측목록에 반영 (단 1개만 활성화)'
                                }
                                aria-label={`${list.name} 오늘 관측 연동 ${isTonight ? '해제' : '활성화'}`}
                                aria-checked={isTonight}
                                role="checkbox"
                                className={`p-1 border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                  isTonight ? ui.buttonActive : ui.buttonIdle
                                }`}
                                style={{ borderRadius: '4px' }}
                              >
                                {isTonight ? (
                                  <CheckSquare className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Square className="w-3 h-3 shrink-0" />
                                )}
                              </button>

                              {isRenaming ? (
                                <div className="flex-1 flex items-center gap-1 min-w-0">
                                  <input
                                    type="text"
                                    value={renameDraft}
                                    autoFocus
                                    onChange={(e) => setRenameDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && renameDraft.trim()) {
                                        onRenameObservingList(list.id, renameDraft.trim());
                                        setRenamingListId(null);
                                      } else if (e.key === 'Escape') {
                                        setRenamingListId(null);
                                      }
                                    }}
                                    className={`flex-1 min-w-0 px-1.5 py-0.5 border text-[10.5px] ${ui.input}`}
                                    style={{ borderRadius: '4px' }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (renameDraft.trim()) {
                                        onRenameObservingList(list.id, renameDraft.trim());
                                      }
                                      setRenamingListId(null);
                                    }}
                                    title="이름 저장"
                                    className={`p-1 border shrink-0 ${ui.buttonActive}`}
                                    style={{ borderRadius: '4px' }}
                                  >
                                    <Check className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRenamingListId(null)}
                                    title="취소"
                                    className={`p-1 border shrink-0 ${ui.buttonIdle}`}
                                    style={{ borderRadius: '4px' }}
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLastSelectedManageListId(list.id);
                                      setSelectedManageListId(list.id);
                                    }}
                                    className="flex-1 flex items-center justify-between gap-1 min-w-0 text-left cursor-pointer hover:opacity-85 transition-opacity"
                                    title={`${list.name} (${list.entries.length}개)`}
                                  >
                                    <span
                                      className={`text-[10.5px] font-semibold truncate tracking-[-0.04em] ${ui.textPrimary}`}
                                    >
                                      {list.name}
                                    </span>
                                    <span
                                      className={`text-[9px] font-mono tabular-nums shrink-0 ${ui.textMuted}`}
                                    >
                                      {list.entries.length}
                                    </span>
                                  </button>

                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingListId(list.id);
                                        setRenameDraft(list.name);
                                      }}
                                      title="목록명 수정"
                                      aria-label={`${list.name} 이름 수정`}
                                      className={`p-1 border shrink-0 cursor-pointer ${ui.buttonIdle}`}
                                      style={{ borderRadius: '4px' }}
                                    >
                                      <Pencil className="w-2.5 h-2.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={list.entries.length === 0}
                                      onClick={() => {
                                        onExportSkylist(list.id);
                                        setSkylistNotice(
                                          `‘${list.name}’ .skylist 저장 완료 (${list.entries.length}개)`
                                        );
                                      }}
                                      title="이 목록을 .skylist 파일로 내보내기"
                                      aria-label={`${list.name} 내보내기`}
                                      className={`p-1 border shrink-0 ${
                                        list.entries.length === 0
                                          ? `${ui.buttonIdle} opacity-40 cursor-not-allowed`
                                          : `${ui.buttonIdle} cursor-pointer`
                                      }`}
                                      style={{ borderRadius: '4px' }}
                                    >
                                      <Download className="w-2.5 h-2.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const ok = await onDeleteObservingList(list.id);
                                        if (ok !== false) {
                                          if (renamingListId === list.id) {
                                            setRenamingListId(null);
                                          }
                                          if (lastSelectedManageListId === list.id) {
                                            setLastSelectedManageListId(null);
                                          }
                                        }
                                      }}
                                      title="이 목록 삭제"
                                      aria-label={`${list.name} 삭제`}
                                      className={`p-1 border shrink-0 cursor-pointer ${ui.buttonIdle} hover:text-red-400`}
                                      style={{ borderRadius: '4px' }}
                                    >
                                      <Trash2 className="w-2.5 h-2.5" />
                                    </button>
                                    {canReorderList && (
                                      <div className="flex flex-col shrink-0 ml-0.5">
                                        <button
                                          type="button"
                                          disabled={listIdx === 0}
                                          onClick={() =>
                                            onReorderObservingLists(
                                              list.id,
                                              observingLists[listIdx - 1].id
                                            )
                                          }
                                          title="목록 위로 이동"
                                          aria-label={`${list.name} 위로 이동`}
                                          className={`p-0 leading-none disabled:opacity-25 ${ui.textMuted} hover:opacity-100`}
                                        >
                                          <ChevronUp className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={listIdx === observingLists.length - 1}
                                          onClick={() =>
                                            onReorderObservingLists(
                                              list.id,
                                              observingLists[listIdx + 1].id
                                            )
                                          }
                                          title="목록 아래로 이동"
                                          aria-label={`${list.name} 아래로 이동`}
                                          className={`p-0 leading-none disabled:opacity-25 ${ui.textMuted} hover:opacity-100`}
                                        >
                                          <ChevronDown className="w-3 h-3" />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
