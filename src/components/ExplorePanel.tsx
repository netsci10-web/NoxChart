import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  CatalogSnapshot,
  getVisibleUltraTileKeys,
  searchGaiaCatalog,
  searchHipparcosCatalog,
  searchLoadedGaiaStars,
} from '../data/catalogLoader';
import {
  ChartViewState,
  Constellation,
  DeepSkyObject,
  DoubleStarSystem,
  LayerSettings,
  ObserverConfig,
  SelectedItem,
  SolarSystemBody,
  Star,
  ThemeMode,
} from '../types/astronomy';
import {
  angularDistanceDeg,
  createProjectionParams,
  equatorialToHorizontal,
  formatDec,
  formatRA,
  getLimitingMagnitude,
  getLSTDeg,
  projectStereographic,
} from '../utils/astronomy';
import {
  findLocalStarById,
  getLocalStarCatalogState,
  getLocalStarsInFrame,
  LocalStarCatalogState,
  searchLocalStarCatalogs,
  subscribeLocalStarCatalogs,
} from '../utils/localStarCatalogs';
import {
  formatCatalogCode,
  formatObjectDisplayName,
  getBayerBaseSearchAliases,
  getBayerExpandedNames,
  getDsoSearchAliases,
  getExtraAliasesForKnownId,
  getFlamsteedExpandedNames,
  getSecondaryDesignations,
  getStarSearchPrimaryFields,
  getStarSearchSecondaryFields,
  normalizeCatalogToken,
  normalizeSuperscriptDigits,
} from '../utils/catalogNames';
import {
  getSolarSystemBodies,
  isAsteroidVisibleByFilter,
  isCometNearSunWarning,
  isCometVisibleByFilter,
  resolveCenterTargetBody,
  subscribeMpcAsteroids,
  subscribeMpcComets,
} from '../utils/solarSystem';
import { syncSupernovae } from '../utils/supernovae';
import { getUiTheme } from '../utils/themeClasses';
import { SOLAR_EXPLORE_TOOLS, SolarExploreToolId } from './SolarExplorerModal';

export type ExploreCategory =
  | 'all'
  | 'star'
  | 'messier'
  | 'caldwell'
  | 'ngcic'
  | 'solar'
  | 'constellation';
type ExploreSortMode = 'default' | 'category' | 'constellation' | 'name' | 'mag' | 'alt';
type ExploreSortDir = 'asc' | 'desc';
type StarSubFilter = 'all' | 'named' | 'bayer' | 'viewport' | 'supernova';

type GlobalSearchItem =
  | { kind: 'coord'; key: string; score: number; mag: number; raDeg: number; decDeg: number }
  | { kind: 'planet'; key: string; score: number; mag: number; body: SolarSystemBody }
  | { kind: 'constellation'; key: string; score: number; mag: number; con: Constellation }
  | {
      kind: 'star';
      key: string;
      score: number;
      mag: number;
      star: Star;
      sourceBadge?: string;
      detail?: string;
    }
  | { kind: 'double'; key: string; score: number; mag: number; sys: DoubleStarSystem }
  | {
      kind: 'dso';
      key: string;
      score: number;
      mag: number;
      dso: DeepSkyObject;
      badge: string;
      primaryId: string;
      secondaryId?: string;
    };

const GLOBAL_CATEGORY_INFO = (item: GlobalSearchItem): { rank: number; label: string } => {
  if (item.kind === 'coord') return { rank: -1, label: '직접 좌표' };
  if (item.kind === 'planet') return { rank: 0, label: '태양계' };
  if (item.kind === 'constellation') return { rank: 1, label: '별자리' };
  if (item.kind === 'star' && item.star.supernova) return { rank: 2, label: '초신성' };
  if (item.kind === 'star') return { rank: 2, label: '항성' };
  if (item.kind === 'double') return { rank: 3, label: '이중성/다중성' };
  if (item.badge === '메시에') return { rank: 4, label: '메시에' };
  if (item.badge === '콜드웰') return { rank: 5, label: '콜드웰' };
  if (item.badge === 'NGC') return { rank: 6, label: 'NGC' };
  if (item.badge === 'IC') return { rank: 7, label: 'IC' };
  return { rank: 8, label: item.badge || '딥스카이' };
};

const STAR_CATEGORY_INFO = (star: Star, sourceBadge?: string): { rank: number; label: string } => {
  if (star.supernova) return { rank: 0, label: '초신성 (Supernova)' };
  if (star.koName || star.name) return { rank: 1, label: '고유명 항성' };
  if (star.bayer) return { rank: 2, label: '바이어/플램스티드' };
  if (star.hip && !sourceBadge?.includes('Gaia')) return { rank: 3, label: 'HIP 항성' };
  if (star.gaiaId || sourceBadge?.includes('Gaia')) return { rank: 4, label: 'Gaia DR3' };
  return { rank: 5, label: sourceBadge || '항성' };
};

const SOLAR_GROUP_RANK: Record<string, number> = {
  star: 0,
  planet: 1,
  dwarf: 2,
  asteroid: 3,
  comet: 4,
  moon: 5,
};

function formatCompactRaDec(raDeg: number, decDeg: number): string {
  const normRa = ((raDeg % 360) + 360) % 360;
  const totalMin = Math.round((normRa / 15) * 60);
  const h = Math.floor(totalMin / 60) % 24;
  const m = totalMin % 60;
  const decSign = decDeg < 0 ? '-' : '+';
  const decAbs = Math.round(Math.abs(decDeg));
  return `${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}m ${decSign}${String(decAbs).padStart(2, '0')}°`;
}

function parseCoordinateQuery(raw: string): { raDeg: number; decDeg: number } | null {
  const s = raw.trim();
  if (!s) return null;

  // Formats: "05h 35m 17s -05° 23' 28"", "5 35 -5 23", "05h35m -05°", "5시 35분 -5도 23분",
  // "05:35:17 -05:23:28", "12h 30m +12.5", "5h35.3m -5°23'" (seconds / arc-minutes optional).
  const hmsDms =
    /^(\d{1,2})\s*[h시:\s]\s*(\d{1,2}(?:\.\d+)?)\s*(?:[m분'′:]\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*[s초"″]?)?\s*[,/\s]+\s*([+-]?\d{1,2}(?:\.\d+)?)\s*(?:[°d도:]\s*)?(?:(\d{1,2})\s*(?:['′분:]\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*["″초]?)?)?$/i.exec(
      s
    );
  if (hmsDms) {
    const rh = Number(hmsDms[1]);
    const rm = Number(hmsDms[2]);
    const rs = hmsDms[3] ? Number(hmsDms[3]) : 0;
    const decStr = hmsDms[4];
    const ddAbs = Math.abs(Number(decStr));
    const dm = hmsDms[5] ? Number(hmsDms[5]) : 0;
    const ds = hmsDms[6] ? Number(hmsDms[6]) : 0;
    const sign = decStr.startsWith('-') ? -1 : 1;
    if (rh >= 0 && rh < 24 && rm >= 0 && rm < 60 && rs < 60 && ddAbs <= 90 && dm >= 0 && dm < 60 && ds < 60) {
      const raDeg = (rh + rm / 60 + rs / 3600) * 15;
      const decDeg = sign * (ddAbs + dm / 60 + ds / 3600);
      if (Math.abs(decDeg) <= 90) return { raDeg, decDeg };
    }
  }

  // Decimal degrees: "83.82, -5.39" or "83.82 -5.39"
  const decPair = /^(\d{1,3}(?:\.\d+)?)\s*[,/\s]+\s*([+-]?\d{1,2}(?:\.\d+)?)$/.exec(s);
  if (decPair) {
    const raDeg = Number(decPair[1]);
    const decDeg = Number(decPair[2]);
    if (
      Number.isFinite(raDeg) &&
      Number.isFinite(decDeg) &&
      raDeg >= 0 &&
      raDeg <= 360 &&
      Math.abs(decDeg) <= 90
    ) {
      return { raDeg, decDeg };
    }
  }
  return null;
}

function scoreSearchMatch(
  primaryFields: (string | undefined)[],
  secondaryFields: (string | undefined)[],
  q: string,
  qCompact: string
): number {
  if (!q || !qCompact) return 0;
  const qClean = normalizeSuperscriptDigits(q);
  const qCompactClean = normalizeSuperscriptDigits(qCompact);
  const qNorm = normalizeCatalogToken(qClean);
  let best = 0;
  for (const raw of primaryFields) {
    if (!raw) continue;
    const s = normalizeSuperscriptDigits(raw).toLowerCase();
    const sc = s.replace(/\s+/g, '');
    const sn = normalizeCatalogToken(raw);
    if (s === qClean || sc === qCompactClean || (qNorm && sn === qNorm)) return 120;
    if (s.startsWith(qClean) || sc.startsWith(qCompactClean) || (qNorm && sn.startsWith(qNorm))) {
      if (best < 90) best = 90;
    } else if (s.includes(qClean) || sc.includes(qCompactClean) || (qNorm && sn.includes(qNorm))) {
      if (best < 60) best = 60;
    }
  }
  if (best >= 90) return best;
  for (const raw of secondaryFields) {
    if (!raw) continue;
    const s = normalizeSuperscriptDigits(raw).toLowerCase();
    const sc = s.replace(/\s+/g, '');
    const sn = normalizeCatalogToken(raw);
    if (s === qClean || sc === qCompactClean || (qNorm && sn === qNorm)) {
      if (best < 100) best = 100;
    } else if (s.startsWith(qClean) || sc.startsWith(qCompactClean) || (qNorm && sn.startsWith(qNorm))) {
      if (best < 72) best = 72;
    } else if (s.includes(qClean) || sc.includes(qCompactClean) || (qNorm && sn.includes(qNorm))) {
      if (best < 42) best = 42;
    }
  }
  return best;
}

function getUniqueStarKey(star: Star): string {
  if (star.supernova?.snId) return `star:sn:${star.supernova.snId}`;
  if (star.hip && star.hip > 0) return `star:hip:${star.hip}`;
  if (star.gaiaId) return `star:gaia:${star.gaiaId}`;
  return `star:${star.id}:${star.ra.toFixed(4)}:${star.dec.toFixed(4)}`;
}

function uniquifyReactKey(rawKey: string, used: Set<string>): string {
  if (!used.has(rawKey)) {
    used.add(rawKey);
    return rawKey;
  }
  let idx = 2;
  while (used.has(`${rawKey}#${idx}`)) {
    idx++;
  }
  const unique = `${rawKey}#${idx}`;
  used.add(unique);
  return unique;
}

export interface ExplorePanelProps {
  mode: 'sidebar' | 'modal';
  view: ChartViewState;
  theme: ThemeMode;
  layers: LayerSettings;
  observer: ObserverConfig;
  catalogs: CatalogSnapshot;
  selected: SelectedItem | null;
  onChangeView: (updater: (prev: ChartViewState) => ChartViewState) => void;
  onChangeLayers: (updater: (prev: LayerSettings) => LayerSettings) => void;
  onSelect: (item: SelectedItem) => void;
  onSearchActiveChange: (active: boolean) => void;
  onUnlockCenter?: () => void;
  onAfterJump?: () => void;
  onOpenCometFilterSettings?: () => void;
  onOpenSolarExploreTool?: (tool: SolarExploreToolId) => void;
  autoFocusInput?: boolean;
  snSyncing?: boolean;
  onSyncSupernovae?: () => void;
}

export const ExplorePanel: React.FC<ExplorePanelProps> = ({
  mode,
  view,
  theme,
  layers,
  observer,
  catalogs,
  selected,
  onChangeView,
  onChangeLayers,
  onSelect,
  onSearchActiveChange,
  onUnlockCenter,
  onAfterJump,
  onOpenCometFilterSettings,
  onOpenSolarExploreTool,
  autoFocusInput = false,
  snSyncing: externalSnSyncing,
  onSyncSupernovae: externalOnSyncSupernovae,
}) => {
  const ui = getUiTheme(theme);
  const nameLang = layers.starLabelLanguage ?? 'ko';
  const isModal = mode === 'modal';

  const [exploreCategory, setExploreCategory] = useState<ExploreCategory>('all');
  const [starFilter, setStarFilter] = useState<StarSubFilter>('all');
  const [exploreSort, setExploreSort] = useState<ExploreSortMode>('default');
  const [exploreSortDir, setExploreSortDir] = useState<ExploreSortDir>('asc');
  const [ngcIcFilter, setNgcIcFilter] = useState<'all' | 'ngc' | 'ic'>('all');
  const [solarGroupFilter, setSolarGroupFilter] = useState<
    'all' | 'planet' | 'explore' | 'dwarf' | 'asteroid' | 'comet' | 'moon'
  >('all');
  const [query, setQuery] = useState('');
  const cleanQuery = query.replace(/[\u200B-\u200D\uFEFF\u3164]/g, '').trim();
  const [remoteHipHits, setRemoteHipHits] = useState<Star[]>([]);
  const [remoteGaiaHits, setRemoteGaiaHits] = useState<Star[]>([]);
  const [gaiaSearching, setGaiaSearching] = useState(false);
  const [viewportResultLimit, setViewportResultLimit] = useState(150);
  const [activeConAbbr, setActiveConAbbr] = useState<string | null>(null);
  const [localSnSyncing, setLocalSnSyncing] = useState(false);
  const [mpcRev, setMpcRev] = useState(0);
  const [localStarState, setLocalStarState] = useState<LocalStarCatalogState>(() =>
    getLocalStarCatalogState()
  );

  const exploreListRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const viewCoordsRef = useRef({ ra: view.ra, dec: view.dec });
  viewCoordsRef.current = { ra: view.ra, dec: view.dec };
  const remoteHipHitsLenRef = useRef(remoteHipHits.length);
  remoteHipHitsLenRef.current = remoteHipHits.length;
  const remoteGaiaHitsLenRef = useRef(remoteGaiaHits.length);
  remoteGaiaHitsLenRef.current = remoteGaiaHits.length;
  const gaiaSearchingRef = useRef(gaiaSearching);
  gaiaSearchingRef.current = gaiaSearching;

  const snSyncing = externalSnSyncing ?? localSnSyncing;
  const handleSyncSupernovae = async () => {
    if (externalOnSyncSupernovae) {
      externalOnSyncSupernovae();
      return;
    }
    if (localSnSyncing) return;
    setLocalSnSyncing(true);
    try {
      await syncSupernovae(true);
    } catch {
      // Ignore sync error in quick explore
    } finally {
      setLocalSnSyncing(false);
    }
  };

  // The quick-explore window can close while the NGC/IC list asked the catalog loader for its
  // extra deep-sky data; release that request when the window goes away.
  const onSearchActiveChangeRef = useRef(onSearchActiveChange);
  onSearchActiveChangeRef.current = onSearchActiveChange;
  useEffect(() => {
    if (!isModal) return;
    return () => onSearchActiveChangeRef.current(false);
  }, [isModal]);

  useEffect(() => {
    if (!autoFocusInput) return;
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [autoFocusInput]);

  useEffect(() => {
    const unsubLocal = subscribeLocalStarCatalogs(() => {
      setLocalStarState(getLocalStarCatalogState());
    });
    const unsubAst = subscribeMpcAsteroids(() => setMpcRev((r) => r + 1));
    const unsubCom = subscribeMpcComets(() => setMpcRev((r) => r + 1));
    return () => {
      unsubLocal();
      unsubAst();
      unsubCom();
    };
  }, []);

  const handleSelectExploreSort = (sortMode: ExploreSortMode) => {
    if (exploreSort === sortMode) {
      if (sortMode !== 'default') {
        setExploreSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      }
      return;
    }
    setExploreSort(sortMode);
    setExploreSortDir(sortMode === 'alt' ? 'desc' : 'asc');
  };

  // Live full-sky Hipparcos fallback lookup
  useEffect(() => {
    const trimmed = cleanQuery;
    const compact = trimmed.replace(/\s+/g, '').toLowerCase();
    const hipMatch = /^(?:hip)?(\d{2,6})$/.exec(compact);
    const isHipQuery =
      (exploreCategory === 'all' || exploreCategory === 'star') && Boolean(hipMatch);
    if (!isHipQuery || !hipMatch) {
      if (remoteHipHitsLenRef.current > 0) setRemoteHipHits([]);
      return;
    }

    const hipNum = Number(hipMatch[1]);
    const hasExactBuiltInOrLocal =
      catalogs.brightStars.some((s) => s.hip === hipNum) ||
      catalogs.deepStars.some((s) => s.hip === hipNum) ||
      Boolean(findLocalStarById(`HIP ${hipNum}`));
    if (hasExactBuiltInOrLocal) {
      if (remoteHipHitsLenRef.current > 0) setRemoteHipHits([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void searchHipparcosCatalog(trimmed).then((hits) => {
        if (!cancelled) setRemoteHipHits(hits);
      });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [exploreCategory, query, catalogs.brightStars, catalogs.deepStars, catalogs.localStarRevision]);

  // Live server-cache + Gaia DR3 TAP fallback lookup
  useEffect(() => {
    const trimmed = cleanQuery;
    const compact = trimmed.replace(/\s+/g, '').toLowerCase();
    const isGaiaQuery =
      (exploreCategory === 'all' || exploreCategory === 'star') &&
      (/^gaia(?:dr3)?\d{4,20}$/i.test(compact) || /^\d{7,20}$/.test(compact));
    if (!isGaiaQuery) {
      if (remoteGaiaHitsLenRef.current > 0) setRemoteGaiaHits([]);
      if (gaiaSearchingRef.current) setGaiaSearching(false);
      return;
    }

    if (catalogs.localStarCount > 0) {
      const exactLocal = findLocalStarById(trimmed);
      if (exactLocal) {
        if (remoteGaiaHitsLenRef.current > 0) setRemoteGaiaHits([]);
        if (gaiaSearchingRef.current) setGaiaSearching(false);
        return;
      }
      const localMatches = searchLocalStarCatalogs(
        trimmed,
        { raHours: viewCoordsRef.current.ra, decDeg: viewCoordsRef.current.dec },
        5
      );
      if (localMatches.some((h) => h.score >= 112)) {
        if (remoteGaiaHitsLenRef.current > 0) setRemoteGaiaHits([]);
        if (gaiaSearchingRef.current) setGaiaSearching(false);
        return;
      }
    }

    let cancelled = false;
    if (!gaiaSearchingRef.current) setGaiaSearching(true);
    const timer = window.setTimeout(() => {
      void searchGaiaCatalog(trimmed)
        .then((hits) => {
          if (!cancelled) {
            setRemoteGaiaHits(hits);
            setGaiaSearching(false);
          }
        })
        .catch(() => {
          if (!cancelled) setGaiaSearching(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [exploreCategory, query, catalogs.localStarCount, catalogs.localStarRevision]);

  useEffect(() => {
    setViewportResultLimit(150);
    if (exploreListRef.current) {
      exploreListRef.current.scrollTop = 0;
    }
  }, [query, exploreCategory, starFilter, exploreSort, exploreSortDir]);

  // The chart clock ticks every 250 ms in live time. Altitudes / planet positions in these
  // lists only need ~15 s resolution (0.06° of sky rotation), and recomputing every search and
  // sort four times a second made typing and scrolling stutter while the panel was open.
  const obsTimeMs = Math.floor(observer.timestampMs / 15000) * 15000;
  const lstDeg = getLSTDeg(obsTimeMs, observer.lon);

  // Altitude lookups for sorting: comparators used to convert each object twice per compare
  // (O(n log n) trig). Cache per time bucket.
  const altOf = useMemo(() => {
    const cache = new Map<string, number>();
    return (raDeg: number, decDeg: number): number => {
      const key = `${raDeg}|${decDeg}`;
      let v = cache.get(key);
      if (v === undefined) {
        v = equatorialToHorizontal(raDeg, decDeg, lstDeg, observer.lat).altDeg;
        if (cache.size > 200000) cache.clear();
        cache.set(key, v);
      }
      return v;
    };
  }, [lstDeg, observer.lat]);

  // Searches only depend on the chart view in "현재창" (viewport) mode or the star viewport
  // browse; elsewhere a pan must not re-run the whole catalog search.
  const isViewportQuery = /^(?:현재\s*(?:창|화면|시야))/.test(cleanQuery.toLowerCase());
  const searchView =
    isViewportQuery || (exploreCategory === 'star' && starFilter === 'viewport') ? view : null;

  const conLookupByAbbr = useMemo(() => {
    const map = new Map<string, { koName: string; name: string; abbr: string }>();
    for (const c of catalogs.constellations) {
      map.set(c.abbr.toLowerCase(), { koName: c.koName, name: c.name, abbr: c.abbr });
    }
    return map;
  }, [catalogs.constellations]);

  const getConstellationSortInfo = (
    abbr?: string
  ): { hasCon: boolean; sortKey: string; label: string } => {
    const trimmed = abbr?.trim();
    if (!trimmed) return { hasCon: false, sortKey: '', label: '별자리 미지정' };
    const found = conLookupByAbbr.get(trimmed.toLowerCase());
    if (found) {
      const display = formatObjectDisplayName(found.koName, found.name, found.abbr, nameLang);
      return {
        hasCon: true,
        sortKey: display,
        label: `${display} (${found.abbr})`,
      };
    }
    return { hasCon: true, sortKey: trimmed, label: trimmed };
  };

  const compareConstellations = (
    abbrA: string | undefined,
    abbrB: string | undefined,
    dir: number
  ): number => {
    const a = getConstellationSortInfo(abbrA);
    const b = getConstellationSortInfo(abbrB);
    if (a.hasCon !== b.hasCon) return a.hasCon ? -1 : 1;
    if (!a.hasCon) return 0;
    return a.sortKey.localeCompare(b.sortKey, 'ko') * dir;
  };

  const getGlobalItemConAbbr = (item: GlobalSearchItem): string | undefined => {
    if (item.kind === 'constellation') return item.con.abbr;
    if (item.kind === 'star') return item.star.con;
    if (item.kind === 'double') return item.sys.con;
    if (item.kind === 'dso') return item.dso.con;
    return undefined;
  };

  const messierList = useMemo(() => {
    const map = new Map<number, DeepSkyObject>();
    for (const d of catalogs.dsosBright) {
      const m = /^M(\d+)$/.exec(d.id);
      if (m) {
        const num = Number(m[1]);
        const prev = map.get(num);
        const mergedAlt = d.altId || prev?.altId;
        map.set(num, {
          ...d,
          name: d.name || prev?.name,
          koName: d.koName || prev?.koName,
          altId: mergedAlt ? formatCatalogCode(mergedAlt) : undefined,
        });
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, item]) => item);
  }, [catalogs.dsosBright]);

  const filteredMessier = useMemo(() => {
    const q = cleanQuery.toLowerCase();
    const qCompact = q.replace(/\s+/g, '');
    const scored: { item: (typeof messierList)[number]; score: number; num: number }[] = [];
    for (const d of messierList) {
      const mNum = Number(d.id.slice(1)) || 999;
      if (!q) {
        scored.push({ item: d, score: 100, num: mNum });
        continue;
      }
      const aliases = getDsoSearchAliases(d);
      const score = scoreSearchMatch(
        [...aliases, `messier ${mNum}`, `메시에 ${mNum}`, d.koName, d.name],
        [d.con, d.type],
        q,
        qCompact
      );
      if (score > 0) scored.push({ item: d, score, num: mNum });
    }
    const dir = exploreSortDir === 'asc' ? 1 : -1;
    scored.sort((a, b) => {
      if (exploreSort === 'category') {
        const cmp = (a.item.type || '').localeCompare(b.item.type || '', 'ko');
        if (cmp !== 0) return cmp * dir;
        return a.num - b.num;
      }
      if (exploreSort === 'constellation') {
        const cmp = compareConstellations(a.item.con, b.item.con, dir);
        if (cmp !== 0) return cmp;
        return a.num - b.num;
      }
      if (exploreSort === 'name') {
        const na = formatObjectDisplayName(a.item.koName, a.item.name, a.item.id, nameLang);
        const nb = formatObjectDisplayName(b.item.koName, b.item.name, b.item.id, nameLang);
        const cmp = na.localeCompare(nb, 'ko', { numeric: true, sensitivity: 'base' });
        if (cmp !== 0) return cmp * dir;
        return a.num - b.num;
      }
      if (exploreSort === 'mag') {
        const cmp = (a.item.mag ?? 99) - (b.item.mag ?? 99);
        if (cmp !== 0) return cmp * dir;
        return a.num - b.num;
      }
      if (exploreSort === 'alt') {
        const altA = altOf(a.item.ra, a.item.dec);
        const altB = altOf(b.item.ra, b.item.dec);
        const cmp = altA - altB;
        if (cmp !== 0) return cmp * dir;
        return a.num - b.num;
      }
      return b.score - a.score || a.num - b.num;
    });
    return scored.map((s) => s.item);
  }, [messierList, query, exploreSort, exploreSortDir, conLookupByAbbr, lstDeg, observer.lat, altOf, nameLang]);

  const filteredCaldwell = useMemo(() => {
    const q = cleanQuery.toLowerCase();
    const qCompact = q.replace(/\s+/g, '');
    const scored: { item: (typeof catalogs.caldwell)[number]; score: number }[] = [];
    for (const c of catalogs.caldwell) {
      if (!q) {
        scored.push({ item: c, score: 100 });
        continue;
      }
      const aliases = getDsoSearchAliases(c, c.caldwellId);
      const score = scoreSearchMatch(
        [
          ...aliases,
          `caldwell ${c.caldwellNumber}`,
          `콜드웰 ${c.caldwellNumber}`,
          c.koName,
          c.name,
        ],
        [c.con, c.type],
        q,
        qCompact
      );
      if (score > 0) scored.push({ item: c, score });
    }
    const dir = exploreSortDir === 'asc' ? 1 : -1;
    scored.sort((a, b) => {
      if (exploreSort === 'category') {
        const cmp = (a.item.type || '').localeCompare(b.item.type || '', 'ko');
        if (cmp !== 0) return cmp * dir;
        return a.item.caldwellNumber - b.item.caldwellNumber;
      }
      if (exploreSort === 'constellation') {
        const cmp = compareConstellations(a.item.con, b.item.con, dir);
        if (cmp !== 0) return cmp;
        return a.item.caldwellNumber - b.item.caldwellNumber;
      }
      if (exploreSort === 'name') {
        const na = formatObjectDisplayName(a.item.koName, a.item.name, a.item.caldwellId, nameLang);
        const nb = formatObjectDisplayName(b.item.koName, b.item.name, b.item.caldwellId, nameLang);
        const cmp = na.localeCompare(nb, 'ko', { numeric: true, sensitivity: 'base' });
        if (cmp !== 0) return cmp * dir;
        return a.item.caldwellNumber - b.item.caldwellNumber;
      }
      if (exploreSort === 'mag') {
        const cmp = (a.item.mag ?? 99) - (b.item.mag ?? 99);
        if (cmp !== 0) return cmp * dir;
        return a.item.caldwellNumber - b.item.caldwellNumber;
      }
      if (exploreSort === 'alt') {
        const altA = altOf(a.item.ra, a.item.dec);
        const altB = altOf(b.item.ra, b.item.dec);
        const cmp = altA - altB;
        if (cmp !== 0) return cmp * dir;
        return a.item.caldwellNumber - b.item.caldwellNumber;
      }
      return b.score - a.score || a.item.caldwellNumber - b.item.caldwellNumber;
    });
    return scored.map((s) => s.item);
  }, [catalogs.caldwell, query, exploreSort, exploreSortDir, conLookupByAbbr, lstDeg, observer.lat, altOf, nameLang]);

  const ngcIcList = useMemo(() => {
    if (exploreCategory !== 'ngcic') return [];
    const byKey = new Map<
      string,
      {
        key: string;
        catalog: 'ngc' | 'ic';
        displayId: string;
        crossId?: string;
        dso: DeepSkyObject;
      }
    >();

    const extractNgcIc = (
      raw?: string
    ): { key: string; catalog: 'ngc' | 'ic'; displayId: string } | null => {
      if (!raw) return null;
      const m = /^(NGC|IC)\s*[-_]?\s*0*(\d+[A-Z]?)$/i.exec(raw.trim());
      if (!m) return null;
      const prefix = m[1].toUpperCase();
      const num = m[2].toUpperCase();
      return {
        key: `${prefix}${num}`,
        catalog: prefix === 'NGC' ? 'ngc' : 'ic',
        displayId: `${prefix} ${num}`,
      };
    };

    const mergeCrossId = (existing?: string, incoming?: string): string | undefined => {
      if (!incoming) return existing;
      if (!existing) return incoming;
      const parts = existing.split(' · ').map((p) => p.trim());
      const incomingNorm = normalizeCatalogToken(incoming);
      if (parts.some((p) => normalizeCatalogToken(p) === incomingNorm)) return existing;
      return `${existing} · ${incoming}`;
    };

    const upsertByInfo = (
      info: { key: string; catalog: 'ngc' | 'ic'; displayId: string },
      dso: DeepSkyObject,
      crossId?: string
    ) => {
      const prev = byKey.get(info.key);
      if (!prev) {
        byKey.set(info.key, {
          key: info.key,
          catalog: info.catalog,
          displayId: info.displayId,
          crossId,
          dso,
        });
      } else {
        byKey.set(info.key, {
          ...prev,
          crossId: mergeCrossId(prev.crossId, crossId),
          dso: {
            ...prev.dso,
            name: prev.dso.name || dso.name,
            koName: prev.dso.koName || dso.koName,
            altId: prev.dso.altId || dso.altId,
          },
        });
      }
    };

    const addEntry = (dso: DeepSkyObject, preferredCrossId?: string) => {
      const fromId = extractNgcIc(dso.id);
      const fromAlt = !fromId ? extractNgcIc(dso.altId) : null;
      const info = fromId || fromAlt;
      if (info) {
        const crossId =
          preferredCrossId ??
          (fromId ? dso.altId : dso.id !== info.displayId ? dso.id : undefined);
        upsertByInfo(info, dso, crossId ? formatCatalogCode(crossId) : undefined);
      }
      if (preferredCrossId) {
        for (const extra of getExtraAliasesForKnownId(preferredCrossId, dso.id)) {
          const extraInfo = extractNgcIc(extra);
          if (extraInfo) {
            upsertByInfo(extraInfo, dso, formatCatalogCode(preferredCrossId));
          }
        }
      }
    };

    for (const d of messierList) addEntry(d, d.id);
    for (const c of catalogs.caldwell) addEntry(c, c.caldwellId);
    for (const d of catalogs.dsosBright) addEntry(d);
    for (const d of catalogs.dsosDeep) addEntry(d);

    return Array.from(byKey.values()).sort((a, b) => a.dso.mag - b.dso.mag);
  }, [exploreCategory, messierList, catalogs.caldwell, catalogs.dsosBright, catalogs.dsosDeep]);

  const filteredNgcIc = useMemo(() => {
    if (exploreCategory !== 'ngcic') return { items: [], totalMatches: 0 };
    const pool =
      ngcIcFilter === 'all'
        ? ngcIcList
        : ngcIcList.filter((item) => item.catalog === ngcIcFilter);

    const q = cleanQuery.toLowerCase();
    const qCompact = q.replace(/\s+/g, '');
    const scored: { item: (typeof pool)[number]; score: number }[] = [];
    for (const item of pool) {
      if (!q) {
        scored.push({ item, score: 100 });
        continue;
      }
      const numOnly = item.key.replace(/^(NGC|IC)/, '');
      const crossParts = item.crossId ? item.crossId.split(' · ') : [];
      const score = scoreSearchMatch(
        [item.displayId, item.key, numOnly, ...crossParts, item.dso.koName, item.dso.name],
        [item.dso.con, item.dso.type],
        q,
        qCompact
      );
      if (score > 0) {
        scored.push({ item, score });
      }
    }
    const dir = exploreSortDir === 'asc' ? 1 : -1;
    scored.sort((a, b) => {
      if (exploreSort === 'category') {
        const cmpCat = a.item.catalog.localeCompare(b.item.catalog, 'en');
        if (cmpCat !== 0) return cmpCat * dir;
        const cmpType = (a.item.dso.type || '').localeCompare(b.item.dso.type || '', 'ko');
        if (cmpType !== 0) return cmpType * dir;
        return a.item.dso.mag - b.item.dso.mag;
      }
      if (exploreSort === 'constellation') {
        const cmp = compareConstellations(a.item.dso.con, b.item.dso.con, dir);
        if (cmp !== 0) return cmp;
        return a.item.dso.mag - b.item.dso.mag;
      }
      if (exploreSort === 'name') {
        const na = formatObjectDisplayName(
          a.item.dso.koName,
          a.item.dso.name,
          a.item.displayId,
          nameLang
        );
        const nb = formatObjectDisplayName(
          b.item.dso.koName,
          b.item.dso.name,
          b.item.displayId,
          nameLang
        );
        const cmp = na.localeCompare(nb, 'ko', { numeric: true, sensitivity: 'base' });
        if (cmp !== 0) return cmp * dir;
        return a.item.displayId.localeCompare(b.item.displayId, 'en', { numeric: true });
      }
      if (exploreSort === 'mag') {
        const cmp = (a.item.dso.mag ?? 99) - (b.item.dso.mag ?? 99);
        if (cmp !== 0) return cmp * dir;
        return a.item.displayId.localeCompare(b.item.displayId, 'en', { numeric: true });
      }
      if (exploreSort === 'alt') {
        const altA = altOf(a.item.dso.ra, a.item.dso.dec);
        const altB = altOf(b.item.dso.ra, b.item.dso.dec);
        const cmp = altA - altB;
        if (cmp !== 0) return cmp * dir;
        return a.item.dso.mag - b.item.dso.mag;
      }
      return b.score - a.score || a.item.dso.mag - b.item.dso.mag;
    });
    return {
      items: scored.slice(0, 100).map((s) => s.item),
      totalMatches: scored.length,
    };
  }, [
    exploreCategory,
    ngcIcList,
    ngcIcFilter,
    query,
    exploreSort,
    exploreSortDir,
    conLookupByAbbr,
    lstDeg,
    altOf,
    observer.lat,
    nameLang,
  ]);

  const solarBodies = useMemo(() => {
    void mpcRev;
    return getSolarSystemBodies(obsTimeMs);
  }, [obsTimeMs, mpcRev]);

  const asteroidFilterCounts = useMemo(() => {
    let total = 0;
    let visible = 0;
    const needAlt = layers.asteroidHideBelowHorizon ?? false;
    for (const b of solarBodies) {
      if (b.group !== 'asteroid') continue;
      total++;
      const altDeg = needAlt ? altOf(b.ra, b.dec) : undefined;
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
    altOf,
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
        ? altOf(b.ra, b.dec)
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
    altOf,
    observer.lat,
  ]);

  const filteredSolarExploreTools = useMemo(() => {
    const q = cleanQuery.toLowerCase();
    if (!q) return SOLAR_EXPLORE_TOOLS;
    return SOLAR_EXPLORE_TOOLS.filter((item) =>
      `${item.title} ${item.subtitle} ${item.categoryLabel} ${item.keywords}`
        .toLowerCase()
        .includes(q)
    );
  }, [query]);

  const filteredSolar = useMemo(() => {
    if (solarGroupFilter === 'explore') return [];
    const q = cleanQuery.toLowerCase();
    const needCometAlt = layers.cometHideBelowHorizon ?? false;
    const needAsteroidAlt = layers.asteroidHideBelowHorizon ?? false;
    const matched = solarBodies.filter((b) => {
      if (solarGroupFilter === 'planet' && b.group !== 'planet' && b.group !== 'star') {
        return false;
      }
      if (
        solarGroupFilter !== 'all' &&
        solarGroupFilter !== 'planet' &&
        b.group !== solarGroupFilter
      ) {
        return false;
      }
      if (b.group === 'asteroid') {
        const altDeg = needAsteroidAlt ? altOf(b.ra, b.dec) : undefined;
        if (!isAsteroidVisibleByFilter(b, layers, altDeg)) {
          return false;
        }
      }
      if (b.group === 'comet') {
        const altDeg = needCometAlt
          ? altOf(b.ra, b.dec)
          : undefined;
        if (!isCometVisibleByFilter(b, layers, altDeg)) {
          return false;
        }
      }
      if (!q) return true;
      return `${b.id} ${b.name} ${b.koName} ${b.category}`.toLowerCase().includes(q);
    });
    const dir = exploreSortDir === 'asc' ? 1 : -1;
    if (exploreSort === 'default') {
      if (solarGroupFilter === 'asteroid' || solarGroupFilter === 'comet') {
        return [...matched].sort((a, b) => a.mag - b.mag);
      }
      return matched;
    }
    return [...matched].sort((a, b) => {
      if (exploreSort === 'category') {
        const ra = SOLAR_GROUP_RANK[a.group] ?? 9;
        const rb = SOLAR_GROUP_RANK[b.group] ?? 9;
        if (ra !== rb) return (ra - rb) * dir;
        return a.mag - b.mag;
      }
      if (exploreSort === 'constellation') {
        return (a.ra - b.ra) * dir;
      }
      if (exploreSort === 'name') {
        const na = formatObjectDisplayName(a.koName, a.name, a.id, nameLang);
        const nb = formatObjectDisplayName(b.koName, b.name, b.id, nameLang);
        return na.localeCompare(nb, 'ko', { numeric: true }) * dir;
      }
      if (exploreSort === 'mag') {
        return (a.mag - b.mag) * dir;
      }
      const altA = altOf(a.ra, a.dec);
      const altB = altOf(b.ra, b.dec);
      return (altA - altB) * dir;
    });
  }, [
    solarBodies,
    query,
    solarGroupFilter,
    exploreSort,
    exploreSortDir,
    lstDeg,
    altOf,
    observer.lat,
    layers.asteroidMaxMag,
    layers.asteroidHideBelowHorizon,
    layers.asteroidHideNearSun,
    layers.cometObservableOnly,
    layers.cometMaxMag,
    layers.cometHideBelowHorizon,
    layers.cometHideNearSun,
    nameLang,
  ]);

  const sortedConstellations = useMemo(
    () =>
      [...catalogs.constellations].sort((a, b) =>
        formatObjectDisplayName(a.koName, a.name, a.abbr, nameLang).localeCompare(
          formatObjectDisplayName(b.koName, b.name, b.abbr, nameLang),
          'ko'
        )
      ),
    [catalogs.constellations, nameLang]
  );

  const filteredConstellations = useMemo(() => {
    const q = cleanQuery.toLowerCase();
    const matched = !q
      ? sortedConstellations
      : sortedConstellations.filter((c) =>
          `${c.abbr} ${c.name} ${c.koName}`.toLowerCase().includes(q)
        );
    const dir = exploreSortDir === 'asc' ? 1 : -1;
    if (exploreSort === 'default') return matched;
    return [...matched].sort((a, b) => {
      if (exploreSort === 'name' || exploreSort === 'constellation') {
        return (
          formatObjectDisplayName(a.koName, a.name, a.abbr, nameLang).localeCompare(
            formatObjectDisplayName(b.koName, b.name, b.abbr, nameLang),
            'ko'
          ) * dir
        );
      }
      if (exploreSort === 'category') {
        return (a.ra - b.ra) * dir;
      }
      if (exploreSort === 'alt') {
        const altA = altOf(a.ra, a.dec);
        const altB = altOf(b.ra, b.dec);
        return (altA - altB) * dir;
      }
      return a.abbr.localeCompare(b.abbr, 'en') * dir;
    });
  }, [sortedConstellations, query, exploreSort, exploreSortDir, lstDeg, observer.lat, altOf, nameLang]);

  const allSearchResults = useMemo(() => {
    if (exploreCategory !== 'all') {
      return {
        items: [] as GlobalSearchItem[],
        totalMatches: 0,
        isViewportMode: false,
        viewportMagLimit: 0,
      };
    }
    const q = cleanQuery.toLowerCase();
    const qCompact = q.replace(/\s+/g, '');

    if (!q || !qCompact) {
      return {
        items: [] as GlobalSearchItem[],
        totalMatches: 0,
        isViewportMode: false,
        viewportMagLimit: 0,
      };
    }

    // Special Mode: '현재창' (or '현재화면' / '현재시야', optionally + magnitude filter)
    const viewportMatch = /^(?:현재\s*(?:창|화면|시야))(?:\s+(.*))?$/.exec(q);
    if (viewportMatch) {
      const extraFilter = (viewportMatch[1] || '').trim();
      const currentMagLimit = getLimitingMagnitude(view.fsz, layers.magOffset);
      let magMin = -30;
      let magMax = currentMagLimit;
      if (extraFilter) {
        const rangeM = /^(\d{1,2}(?:\.\d+)?)\s*[~-]\s*(\d{1,2}(?:\.\d+)?)\s*(?:m|mag|등급)?$/i.exec(
          extraFilter
        );
        const singleM = /^(\d{1,2}(?:\.\d+)?)\s*(?:m|mag|등급)?$/i.exec(extraFilter);
        if (rangeM) {
          magMin = Math.min(Number(rangeM[1]), Number(rangeM[2]));
          magMax = Math.max(Number(rangeM[1]), Number(rangeM[2]));
        } else if (singleM) {
          const target = Number(singleM[1]);
          const hasDec = singleM[1].includes('.');
          magMin = hasDec ? target - 0.15 : target;
          magMax = hasDec ? target + 0.15 : target + 0.99;
        }
      }

      const chartW = typeof window !== 'undefined' ? Math.max(320, window.innerWidth) : 1280;
      const chartH = typeof window !== 'undefined' ? Math.max(320, window.innerHeight) : 800;
      const proj = createProjectionParams(view, chartW, chartH, lstDeg, observer.lat);
      const isInFrame = (raDeg: number, decDeg: number): boolean => {
        const pt = projectStereographic(raDeg, decDeg, proj, 0);
        return Boolean(pt && pt.x >= 0 && pt.x <= chartW && pt.y >= 0 && pt.y <= chartH);
      };
      const viewRaDeg = ((view.ra * 15) % 360 + 360) % 360;
      const formatCenterDist = (raDeg: number, decDeg: number): string => {
        const dist = angularDistanceDeg(raDeg, decDeg, viewRaDeg, view.dec);
        const arcmin = dist * 60;
        if (arcmin < 1) return `중심 ${(arcmin * 60).toFixed(0)}"`;
        if (arcmin < 60) return `중심 ${arcmin.toFixed(1)}'`;
        return `중심 ${dist.toFixed(2)}°`;
      };

      const seenHip = new Set<number>();
      const seenGaia = new Set<string>();
      const seenKeys = new Set<string>();
      const seenPos = new Set<string>();
      const vpStars: { star: Star; badge?: string }[] = [];
      let extraUncollectedLocal = 0;

      const tryAddStar = (star: Star, badge?: string) => {
        if (star.mag < magMin || star.mag > magMax) return;
        if (star.hip && seenHip.has(star.hip)) return;
        if (star.gaiaId && seenGaia.has(star.gaiaId)) return;
        const uKey = getUniqueStarKey(star);
        if (seenKeys.has(uKey)) return;
        const posKey = `${Math.round(star.ra * 300)}_${Math.round((star.dec + 90) * 300)}`;
        if (seenPos.has(posKey)) return;
        if (star.hip) seenHip.add(star.hip);
        if (star.gaiaId) seenGaia.add(star.gaiaId);
        seenKeys.add(uKey);
        seenPos.add(posKey);
        vpStars.push({ star, badge });
      };

      for (let i = 0; i < catalogs.brightStars.length; i++) {
        const s = catalogs.brightStars[i];
        if (s.mag > magMax) break;
        if (s.mag < magMin) continue;
        if (isInFrame(s.ra, s.dec)) tryAddStar(s);
      }
      if (magMax > 6.0 && catalogs.deepStars.length > 0) {
        for (let i = 0; i < catalogs.deepStars.length; i++) {
          const s = catalogs.deepStars[i];
          if (s.mag > magMax) break;
          if (s.mag < magMin) continue;
          if (isInFrame(s.ra, s.dec)) tryAddStar(s);
        }
      }
      if (magMax > 8.0 && (catalogs.localStarCount > 0 || localStarState.totalStars > 0)) {
        const localFrame = getLocalStarsInFrame(
          { raHours: view.ra, decDeg: view.dec, fszDeg: view.fsz },
          Math.max(8.0, magMin),
          magMax,
          isInFrame,
          3000
        );
        for (let i = 0; i < localFrame.stars.length; i++) {
          const s = localFrame.stars[i];
          tryAddStar(s, s.hip ? '로컬 HIP' : '로컬 Gaia');
        }
        if (localFrame.totalCount > localFrame.stars.length) {
          extraUncollectedLocal = localFrame.totalCount - localFrame.stars.length;
        }
      }
      if (magMax > 8.0 && catalogs.gaiaStars.length > 0) {
        for (let i = 0; i < catalogs.gaiaStars.length; i++) {
          const s = catalogs.gaiaStars[i];
          if (s.mag < magMin || s.mag > magMax) continue;
          if (isInFrame(s.ra, s.dec)) tryAddStar(s, 'Gaia DR3');
        }
      }
      if (magMax > 8.0 && catalogs.ultraStarTiles.size > 0) {
        const tileKeys = getVisibleUltraTileKeys(view.ra, view.dec, Math.min(180, view.fsz * 1.45));
        for (let t = 0; t < tileKeys.length; t++) {
          const list = catalogs.ultraStarTiles.get(tileKeys[t]);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const s = list[i];
            if (s.mag > magMax) break;
            if (s.mag < magMin) continue;
            if (isInFrame(s.ra, s.dec)) tryAddStar(s, 'HIP');
          }
        }
      }

      const dir = exploreSortDir === 'asc' ? 1 : -1;
      const sortNameOfStar = (s: Star) =>
        formatObjectDisplayName(s.koName, s.name, s.bayer || s.id, nameLang);
      vpStars.sort((a, b) => {
        if (exploreSort === 'category') {
          const ca = STAR_CATEGORY_INFO(a.star, a.badge).rank;
          const cb = STAR_CATEGORY_INFO(b.star, b.badge).rank;
          if (ca !== cb) return (ca - cb) * dir;
          return a.star.mag - b.star.mag;
        }
        if (exploreSort === 'constellation') {
          const cmp = compareConstellations(a.star.con, b.star.con, dir);
          if (cmp !== 0) return cmp;
          return a.star.mag - b.star.mag;
        }
        if (exploreSort === 'name') {
          const cmp = sortNameOfStar(a.star).localeCompare(sortNameOfStar(b.star), 'ko', {
            numeric: true,
            sensitivity: 'base',
          });
          if (cmp !== 0) return cmp * dir;
          return a.star.mag - b.star.mag;
        }
        if (exploreSort === 'alt') {
          const altA = altOf(a.star.ra, a.star.dec);
          const altB = altOf(b.star.ra, b.star.dec);
          if (altA !== altB) return (altA - altB) * dir;
          return a.star.mag - b.star.mag;
        }
        if (exploreSort === 'mag') {
          return (a.star.mag - b.star.mag) * dir;
        }
        return a.star.mag - b.star.mag;
      });
      const totalMatches = vpStars.length + extraUncollectedLocal;
      const usedVpKeys = new Set<string>();
      const items: GlobalSearchItem[] = vpStars
        .slice(0, viewportResultLimit)
        .map(({ star, badge }) => ({
          kind: 'star' as const,
          key: uniquifyReactKey(getUniqueStarKey(star), usedVpKeys),
          score: 100,
          mag: star.mag,
          star,
          sourceBadge: badge,
          detail: formatCenterDist(star.ra, star.dec),
        }));
      return {
        items,
        totalMatches,
        isViewportMode: true,
        viewportMagLimit: magMax,
      };
    }

    const results: GlobalSearchItem[] = [];

    // 0. Direct RA/Dec coordinate jump
    const parsedCoord = parseCoordinateQuery(cleanQuery);
    if (parsedCoord) {
      results.push({
        kind: 'coord',
        key: `coord:${parsedCoord.raDeg.toFixed(4)}:${parsedCoord.decDeg.toFixed(4)}`,
        score: 200,
        mag: -99,
        raDeg: parsedCoord.raDeg,
        decDeg: parsedCoord.decDeg,
      });
    }

    // 1. Solar System bodies
    for (const body of solarBodies) {
      const score = scoreSearchMatch(
        [body.koName, body.name, body.id],
        [body.category],
        q,
        qCompact
      );
      if (score > 0) {
        results.push({
          kind: 'planet',
          key: `planet:${body.id}`,
          score: score + 6,
          mag: body.mag,
          body,
        });
      }
    }

    // 2. Constellations
    for (const con of sortedConstellations) {
      const score = scoreSearchMatch([con.koName, con.name, con.abbr], [], q, qCompact);
      if (score > 0) {
        results.push({
          kind: 'constellation',
          key: `con:${con.abbr}`,
          score: score + 4,
          mag: 0,
          con,
        });
      }
    }

    // 3. Stars (Bright + Deep + Local + Loaded Gaia + Remote Gaia + Supernovae + Selected + Remote HIP)
    const seenStarHip = new Set<number>();
    const seenStarKeys = new Set<string>();
    const wantsHip = qCompact.startsWith('hip') || /^\d{2,}$/.test(qCompact);
    for (const star of catalogs.brightStars) {
      if (star.hip) seenStarHip.add(star.hip);
      seenStarKeys.add(getUniqueStarKey(star));
      const score = scoreSearchMatch(
        getStarSearchPrimaryFields(star),
        getStarSearchSecondaryFields(star),
        q,
        qCompact
      );
      if (score > 0) {
        results.push({
          kind: 'star',
          key: getUniqueStarKey(star),
          score,
          mag: star.mag,
          star,
        });
      }
    }
    if (catalogs.deepStars.length > 0) {
      let deepStarHits = 0;
      for (const star of catalogs.deepStars) {
        if (!wantsHip && !star.flamsteed && !star.bayer && !star.name && !star.koName) continue;
        if (star.hip && seenStarHip.has(star.hip)) continue;
        const uKey = getUniqueStarKey(star);
        if (seenStarKeys.has(uKey)) continue;
        const score = scoreSearchMatch(
          getStarSearchPrimaryFields(star),
          getStarSearchSecondaryFields(star),
          q,
          qCompact
        );
        if (score > 0) {
          if (star.hip) seenStarHip.add(star.hip);
          seenStarKeys.add(uKey);
          results.push({
            kind: 'star',
            key: uKey,
            score,
            mag: star.mag,
            star,
          });
          deepStarHits++;
          if (deepStarHits >= 30) break;
        }
      }
    }

    const seenGaiaIds = new Set<string>();
    const registerStarSeen = (st: Star) => {
      if (st.hip) seenStarHip.add(st.hip);
      seenStarKeys.add(getUniqueStarKey(st));
      if (st.gaiaId) seenGaiaIds.add(st.gaiaId);
    };
    if (catalogs.localStarCount > 0 || localStarState.totalStars > 0) {
      const localHits = searchLocalStarCatalogs(
        cleanQuery,
        { raHours: view.ra, decDeg: view.dec },
        35
      );
      for (const hit of localHits) {
        if (hit.star.hip && seenStarHip.has(hit.star.hip)) continue;
        if (seenStarKeys.has(getUniqueStarKey(hit.star))) continue;
        if (hit.star.gaiaId && seenGaiaIds.has(hit.star.gaiaId)) continue;
        registerStarSeen(hit.star);
        results.push({
          kind: 'star',
          key: getUniqueStarKey(hit.star),
          score: hit.score,
          mag: hit.star.mag,
          star: hit.star,
          sourceBadge: hit.badge,
          detail: hit.detail,
        });
      }
    }

    const loadedGaiaHits = searchLoadedGaiaStars(cleanQuery, catalogs.gaiaStars, 35);
    const gaiaDigitsClean = qCompact.replace(/^gaia(?:dr3)?/i, '');
    for (const star of loadedGaiaHits) {
      if (seenStarKeys.has(getUniqueStarKey(star))) continue;
      if (star.gaiaId && seenGaiaIds.has(star.gaiaId)) continue;
      registerStarSeen(star);
      const exactMatch =
        Boolean(star.gaiaId) &&
        Boolean(gaiaDigitsClean) &&
        (star.gaiaId === gaiaDigitsClean || star.gaiaId!.endsWith(gaiaDigitsClean));
      results.push({
        kind: 'star',
        key: getUniqueStarKey(star),
        score: exactMatch ? 124 : 98,
        mag: star.mag,
        star,
        sourceBadge: 'Gaia DR3',
      });
    }

    if (remoteGaiaHits.length > 0) {
      for (const star of remoteGaiaHits) {
        if (seenStarKeys.has(getUniqueStarKey(star))) continue;
        if (star.gaiaId && seenGaiaIds.has(star.gaiaId)) continue;
        registerStarSeen(star);
        const exactMatch =
          Boolean(star.gaiaId) &&
          Boolean(gaiaDigitsClean) &&
          (star.gaiaId === gaiaDigitsClean || star.gaiaId!.endsWith(gaiaDigitsClean));
        results.push({
          kind: 'star',
          key: getUniqueStarKey(star),
          score: exactMatch ? 123 : 95,
          mag: star.mag,
          star,
          sourceBadge: 'Gaia DR3',
        });
      }
    }

    if (catalogs.supernovae && catalogs.supernovae.length > 0) {
      for (const sn of catalogs.supernovae) {
        if (seenStarKeys.has(getUniqueStarKey(sn))) continue;
        const meta = sn.supernova;
        if (!meta) continue;
        const conMeta = sn.con ? conLookupByAbbr.get(sn.con.toLowerCase()) : undefined;
        const primaryFields = [
          meta.displayName,
          meta.snId,
          `SN ${meta.snId}`,
          meta.hostGalaxy,
          meta.hostDsoId,
          meta.hostDsoName,
          ...(meta.aliases ?? []),
        ];
        const secondaryFields = [
          '초신성',
          'supernova',
          meta.snType ? `Type ${meta.snType}` : '',
          meta.snType,
          meta.discoverer,
          sn.con,
          conMeta?.koName,
          conMeta?.name,
        ];
        const score = scoreSearchMatch(primaryFields, secondaryFields, q, qCompact);
        if (score > 0) {
          registerStarSeen(sn);
          const hasHost =
            meta.hostGalaxy &&
            meta.hostGalaxy.toLowerCase() !== 'none' &&
            meta.hostGalaxy.toLowerCase() !== 'anonymous' &&
            meta.hostGalaxy.toLowerCase() !== 'anonymous galaxy';
          const conDisp = conMeta ? `${conMeta.koName} (${conMeta.abbr})` : sn.con;
          const detailStr = [
            hasHost ? `모은하 ${meta.hostGalaxy}` : '미확인 은하',
            conDisp || undefined,
            meta.snType && meta.snType.toLowerCase() !== 'unk' ? `Type ${meta.snType}` : undefined,
          ]
            .filter(Boolean)
            .join(' · ');
          results.push({
            kind: 'star',
            key: getUniqueStarKey(sn),
            score: score + 4,
            mag: sn.mag,
            star: sn,
            sourceBadge: '초신성',
            detail: detailStr,
          });
        }
      }
    }

    if (selected?.kind === 'star') {
      const st = selected.data;
      if (
        !seenStarKeys.has(getUniqueStarKey(st)) &&
        !(st.hip && seenStarHip.has(st.hip)) &&
        !(st.gaiaId && seenGaiaIds.has(st.gaiaId))
      ) {
        const score = scoreSearchMatch(
          getStarSearchPrimaryFields(st),
          getStarSearchSecondaryFields(st),
          q,
          qCompact
        );
        if (score > 0) {
          registerStarSeen(st);
          results.push({
            kind: 'star',
            key: getUniqueStarKey(st),
            score: Math.max(100, score),
            mag: st.mag,
            star: st,
            sourceBadge: st.gaiaId ? 'Gaia DR3' : undefined,
          });
        }
      }
    }

    if (wantsHip && remoteHipHits.length > 0) {
      for (const star of remoteHipHits) {
        if (star.hip && seenStarHip.has(star.hip)) continue;
        if (seenStarKeys.has(getUniqueStarKey(star))) continue;
        registerStarSeen(star);
        const score = Math.max(
          85,
          scoreSearchMatch(
            getStarSearchPrimaryFields(star),
            getStarSearchSecondaryFields(star),
            q,
            qCompact
          )
        );
        results.push({
          kind: 'star',
          key: getUniqueStarKey(star),
          score,
          mag: star.mag,
          star,
        });
      }
    }

    // 4. DSOs (Messier -> Caldwell -> Bright DSO -> Dark Nebulae -> Deep NGC/IC)
    const seenDsoIds = new Set<string>();
    const normDsoKey = (id?: string) => normalizeCatalogToken(id);

    for (const dso of messierList) {
      const k1 = normDsoKey(dso.id);
      const k2 = normDsoKey(dso.altId);
      if (k1) seenDsoIds.add(k1);
      if (k2) seenDsoIds.add(k2);
      const mNum = dso.id.replace(/^M/i, '');
      const aliases = getDsoSearchAliases(dso);
      const score = scoreSearchMatch(
        [...aliases, `messier ${mNum}`, `메시에 ${mNum}`, dso.koName, dso.name],
        [dso.con],
        q,
        qCompact
      );
      if (score > 0) {
        const secList = getSecondaryDesignations(dso.id, dso.altId);
        results.push({
          kind: 'dso',
          key: `dso:${dso.id}`,
          score: score + 3,
          mag: dso.mag,
          dso,
          badge: '메시에',
          primaryId: dso.id,
          secondaryId: secList.length > 0 ? secList.join(' · ') : undefined,
        });
      }
    }

    for (const entry of catalogs.caldwell) {
      const k1 = normDsoKey(entry.caldwellId);
      const k2 = normDsoKey(entry.id);
      if (k1) seenDsoIds.add(k1);
      if (k2) seenDsoIds.add(k2);
      const aliases = getDsoSearchAliases(entry, entry.caldwellId);
      const score = scoreSearchMatch(
        [
          ...aliases,
          entry.koName,
          entry.name,
          `caldwell ${entry.caldwellNumber}`,
          `콜드웰 ${entry.caldwellNumber}`,
        ],
        [entry.con],
        q,
        qCompact
      );
      if (score > 0) {
        const secList = getSecondaryDesignations(entry.caldwellId, entry.id);
        results.push({
          kind: 'dso',
          key: `dso:${entry.caldwellId}`,
          score: score + 2,
          mag: entry.mag,
          dso: entry,
          badge: '콜드웰',
          primaryId: entry.caldwellId,
          secondaryId: secList.length > 0 ? secList.join(' · ') : formatCatalogCode(entry.id),
        });
      }
    }

    // The ~69k PGC/UGC/ESO-only galaxies are searched only for catalog-number queries.
    const wantsGalaxyCatalog = /^(pgc|ugc|eso|vv|mcg)\d/.test(qCompact);
    const extraPools: { list: DeepSkyObject[]; badge: string }[] = [
      { list: catalogs.dsosBright, badge: 'DSO' },
      { list: catalogs.darkNebulae, badge: '암흑' },
      { list: catalogs.dsosDeep, badge: 'DSO' },
      { list: catalogs.dsosExtra, badge: 'DSO' },
      ...(wantsGalaxyCatalog ? [{ list: catalogs.dsosGalaxies, badge: '은하' }] : []),
    ];
    for (const pool of extraPools) {
      for (const dso of pool.list) {
        const k1 = normDsoKey(dso.id);
        const k2 = normDsoKey(dso.altId);
        if ((k1 && seenDsoIds.has(k1)) || (k2 && seenDsoIds.has(k2))) continue;
        const score = scoreSearchMatch(
          [...getDsoSearchAliases(dso), dso.koName, dso.name],
          [dso.con],
          q,
          qCompact
        );
        if (score > 0) {
          if (k1) seenDsoIds.add(k1);
          if (k2) seenDsoIds.add(k2);
          results.push({
            kind: 'dso',
            key: `dso:${dso.id}`,
            score,
            mag: dso.mag,
            dso,
            badge: dso.type === 'DARK' ? '암흑' : pool.badge,
            primaryId: formatCatalogCode(dso.id),
            secondaryId: dso.altId ? formatCatalogCode(dso.altId) : undefined,
          });
        }
      }
    }

    // 5. WDS Double & Multiple Stars
    const wantsDouble =
      q.includes('이중') ||
      q.includes('다중') ||
      q.includes('double') ||
      q.includes('multiple') ||
      qCompact.startsWith('wds') ||
      qCompact.startsWith('stf') ||
      qCompact.startsWith('stt');
    let doubleHits = 0;
    for (const sys of catalogs.doubleStars) {
      let score = scoreSearchMatch(
        [
          sys.disc,
          sys.id,
          sys.wdsId,
          sys.koName,
          sys.name,
          sys.bayer,
          ...getBayerExpandedNames(sys.bayer),
          ...getFlamsteedExpandedNames(sys.bayer),
        ],
        [
          sys.con,
          ...getBayerBaseSearchAliases(sys.bayer),
          sys.isMultiple ? '다중성 multiple' : '이중성 double',
        ],
        q,
        qCompact
      );
      if (score === 0 && wantsDouble) {
        if ((q.includes('다중') || q.includes('multiple')) && sys.isMultiple) score = 55;
        else if ((q.includes('이중') || q.includes('double')) && !sys.isMultiple) score = 55;
      }
      if (score > 0) {
        results.push({
          kind: 'double',
          key: `double:${sys.id}`,
          score: score + (sys.isMultiple ? 1 : 0),
          mag: sys.mag,
          sys,
        });
        doubleHits++;
        if (doubleHits >= 40) break;
      }
    }

    const dir = exploreSortDir === 'asc' ? 1 : -1;
    const getGlobalItemName = (item: GlobalSearchItem): string => {
      if (item.kind === 'coord') return formatCompactRaDec(item.raDeg, item.decDeg);
      if (item.kind === 'planet') {
        return formatObjectDisplayName(item.body.koName, item.body.name, item.body.id, nameLang);
      }
      if (item.kind === 'constellation') {
        return formatObjectDisplayName(item.con.koName, item.con.name, item.con.abbr, nameLang);
      }
      if (item.kind === 'star') {
        return formatObjectDisplayName(
          item.star.koName,
          item.star.name,
          item.star.bayer || item.star.id,
          nameLang
        );
      }
      if (item.kind === 'double') {
        return formatObjectDisplayName(
          item.sys.koName,
          item.sys.name,
          item.sys.bayer || item.sys.disc,
          nameLang
        );
      }
      return formatObjectDisplayName(
        item.dso.koName,
        item.dso.name,
        item.primaryId || item.dso.id,
        nameLang
      );
    };
    const getGlobalItemAlt = (item: GlobalSearchItem): number => {
      const ra =
        item.kind === 'coord'
          ? item.raDeg
          : item.kind === 'planet'
          ? item.body.ra
          : item.kind === 'constellation'
          ? item.con.ra
          : item.kind === 'star'
          ? item.star.ra
          : item.kind === 'double'
          ? item.sys.ra
          : item.dso.ra;
      const dec =
        item.kind === 'coord'
          ? item.decDeg
          : item.kind === 'planet'
          ? item.body.dec
          : item.kind === 'constellation'
          ? item.con.dec
          : item.kind === 'star'
          ? item.star.dec
          : item.kind === 'double'
          ? item.sys.dec
          : item.dso.dec;
      return altOf(ra, dec);
    };

    results.sort((a, b) => {
      if (a.kind === 'coord' && b.kind !== 'coord') return -1;
      if (b.kind === 'coord' && a.kind !== 'coord') return 1;
      if (exploreSort === 'category') {
        const ra = GLOBAL_CATEGORY_INFO(a).rank;
        const rb = GLOBAL_CATEGORY_INFO(b).rank;
        if (ra !== rb) return (ra - rb) * dir;
        if (a.mag !== b.mag) return a.mag - b.mag;
        return getGlobalItemName(a).localeCompare(getGlobalItemName(b), 'ko', {
          numeric: true,
          sensitivity: 'base',
        });
      }
      if (exploreSort === 'constellation') {
        const cmp = compareConstellations(getGlobalItemConAbbr(a), getGlobalItemConAbbr(b), dir);
        if (cmp !== 0) return cmp;
        if (a.mag !== b.mag) return a.mag - b.mag;
        return getGlobalItemName(a).localeCompare(getGlobalItemName(b), 'ko', {
          numeric: true,
          sensitivity: 'base',
        });
      }
      if (exploreSort === 'name') {
        const cmp = getGlobalItemName(a).localeCompare(getGlobalItemName(b), 'ko', {
          numeric: true,
          sensitivity: 'base',
        });
        if (cmp !== 0) return cmp * dir;
        return a.mag - b.mag;
      }
      if (exploreSort === 'mag') {
        const cmp = a.mag - b.mag;
        if (cmp !== 0) return cmp * dir;
        return b.score - a.score;
      }
      if (exploreSort === 'alt') {
        const cmp = getGlobalItemAlt(a) - getGlobalItemAlt(b);
        if (cmp !== 0) return cmp * dir;
        return a.mag - b.mag;
      }
      return b.score - a.score || a.mag - b.mag;
    });
    const usedGlobalKeys = new Set<string>();
    const topResults = results.slice(0, 80).map((item) => ({
      ...item,
      key: uniquifyReactKey(item.key, usedGlobalKeys),
    }));
    return {
      items: topResults,
      totalMatches: results.length,
      isViewportMode: false,
      viewportMagLimit: 0,
    };
  }, [
    exploreCategory,
    exploreSort,
    exploreSortDir,
    conLookupByAbbr,
    query,
    cleanQuery,
    solarBodies,
    sortedConstellations,
    messierList,
    catalogs.brightStars,
    catalogs.deepStars,
    catalogs.ultraStarTiles,
    catalogs.caldwell,
    catalogs.doubleStars,
    catalogs.dsosBright,
    catalogs.darkNebulae,
    catalogs.dsosDeep,
    catalogs.dsosExtra,
    catalogs.dsosGalaxies,
    catalogs.gaiaStars,
    catalogs.supernovae,
    catalogs.localStarCount,
    catalogs.localStarRevision,
    localStarState.totalStars,
    localStarState.revision,
    searchView,
    lstDeg,
    altOf,
    observer.lat,
    layers.magOffset,
    viewportResultLimit,
    selected,
    remoteHipHits,
    remoteGaiaHits,
    nameLang,
  ]);

  const filteredStars = useMemo(() => {
    type StarBrowseEntry = {
      key: string;
      star: Star;
      score: number;
      sourceBadge?: string;
      detail?: string;
    };
    if (exploreCategory !== 'star') {
      return {
        items: [] as StarBrowseEntry[],
        totalMatches: 0,
        isViewportMode: false,
        viewportMagLimit: 0,
      };
    }

    const q = cleanQuery.toLowerCase();
    const qCompact = q.replace(/\s+/g, '');
    const viewportMatch = /^(?:현재\s*(?:창|화면|시야))(?:\s+(.*))?$/.exec(q);
    const useViewport = starFilter === 'viewport' || Boolean(viewportMatch);

    const dir = exploreSortDir === 'asc' ? 1 : -1;
    const starDisplayName = (s: Star) =>
      formatObjectDisplayName(s.koName, s.name, s.bayer || s.id, nameLang);
    const sortStarEntries = (list: StarBrowseEntry[], useScoreDefault: boolean) => {
      list.sort((a, b) => {
        if (exploreSort === 'category') {
          const ra = STAR_CATEGORY_INFO(a.star, a.sourceBadge).rank;
          const rb = STAR_CATEGORY_INFO(b.star, b.sourceBadge).rank;
          if (ra !== rb) return (ra - rb) * dir;
          return a.star.mag - b.star.mag;
        }
        if (exploreSort === 'constellation') {
          const cmp = compareConstellations(a.star.con, b.star.con, dir);
          if (cmp !== 0) return cmp;
          return a.star.mag - b.star.mag;
        }
        if (exploreSort === 'name') {
          const cmp = starDisplayName(a.star).localeCompare(starDisplayName(b.star), 'ko', {
            numeric: true,
            sensitivity: 'base',
          });
          if (cmp !== 0) return cmp * dir;
          return a.star.mag - b.star.mag;
        }
        if (exploreSort === 'mag') {
          const cmp = a.star.mag - b.star.mag;
          if (cmp !== 0) return cmp * dir;
          return starDisplayName(a.star).localeCompare(starDisplayName(b.star), 'ko');
        }
        if (exploreSort === 'alt') {
          const altA = altOf(a.star.ra, a.star.dec);
          const altB = altOf(b.star.ra, b.star.dec);
          if (altA !== altB) return (altA - altB) * dir;
          return a.star.mag - b.star.mag;
        }
        if (useScoreDefault && a.score !== b.score) {
          return b.score - a.score;
        }
        return a.star.mag - b.star.mag;
      });
    };

    if (useViewport) {
      const extraFilter = viewportMatch ? (viewportMatch[1] || '').trim() : q;
      const currentMagLimit = getLimitingMagnitude(view.fsz, layers.magOffset);
      let magMin = -30;
      let magMax = currentMagLimit;
      let textSubFilter = '';
      if (extraFilter) {
        const rangeM = /^(\d{1,2}(?:\.\d+)?)\s*[~-]\s*(\d{1,2}(?:\.\d+)?)\s*(?:m|mag|등급)?$/i.exec(
          extraFilter
        );
        const singleM = /^(\d{1,2}(?:\.\d+)?)\s*(?:m|mag|등급)?$/i.exec(extraFilter);
        if (rangeM) {
          magMin = Math.min(Number(rangeM[1]), Number(rangeM[2]));
          magMax = Math.max(Number(rangeM[1]), Number(rangeM[2]));
        } else if (singleM) {
          const target = Number(singleM[1]);
          const hasDec = singleM[1].includes('.');
          magMin = hasDec ? target - 0.15 : target;
          magMax = hasDec ? target + 0.15 : target + 0.99;
        } else {
          textSubFilter = extraFilter;
        }
      }

      const chartW = typeof window !== 'undefined' ? Math.max(320, window.innerWidth) : 1280;
      const chartH = typeof window !== 'undefined' ? Math.max(320, window.innerHeight) : 800;
      const proj = createProjectionParams(view, chartW, chartH, lstDeg, observer.lat);
      const isInFrame = (raDeg: number, decDeg: number): boolean => {
        const pt = projectStereographic(raDeg, decDeg, proj, 0);
        return Boolean(pt && pt.x >= 0 && pt.x <= chartW && pt.y >= 0 && pt.y <= chartH);
      };
      const viewRaDeg = ((view.ra * 15) % 360 + 360) % 360;
      const formatCenterDist = (raDeg: number, decDeg: number): string => {
        const dist = angularDistanceDeg(raDeg, decDeg, viewRaDeg, view.dec);
        const arcmin = dist * 60;
        if (arcmin < 1) return `중심 ${(arcmin * 60).toFixed(0)}"`;
        if (arcmin < 60) return `중심 ${arcmin.toFixed(1)}'`;
        return `중심 ${dist.toFixed(2)}°`;
      };

      const seenHip = new Set<number>();
      const seenGaia = new Set<string>();
      const seenKeys = new Set<string>();
      const seenPos = new Set<string>();
      const vpEntries: StarBrowseEntry[] = [];
      let extraUncollectedLocal = 0;
      const subCompact = textSubFilter.replace(/\s+/g, '');

      const tryAddStar = (star: Star, badge?: string) => {
        if (star.mag < magMin || star.mag > magMax) return;
        if (star.hip && seenHip.has(star.hip)) return;
        if (star.gaiaId && seenGaia.has(star.gaiaId)) return;
        const uKey = getUniqueStarKey(star);
        if (seenKeys.has(uKey)) return;
        const posKey = `${Math.round(star.ra * 300)}_${Math.round((star.dec + 90) * 300)}`;
        if (seenPos.has(posKey)) return;
        let sc = 100;
        if (textSubFilter) {
          sc = scoreSearchMatch(
            getStarSearchPrimaryFields(star),
            getStarSearchSecondaryFields(star),
            textSubFilter,
            subCompact
          );
          if (sc <= 0) return;
        }
        if (star.hip) seenHip.add(star.hip);
        if (star.gaiaId) seenGaia.add(star.gaiaId);
        seenKeys.add(uKey);
        seenPos.add(posKey);
        vpEntries.push({
          key: uKey,
          star,
          score: sc,
          sourceBadge: badge,
          detail: formatCenterDist(star.ra, star.dec),
        });
      };

      for (let i = 0; i < catalogs.brightStars.length; i++) {
        const s = catalogs.brightStars[i];
        if (s.mag > magMax) break;
        if (s.mag < magMin) continue;
        if (isInFrame(s.ra, s.dec)) tryAddStar(s);
      }
      if (magMax > 6.0 && catalogs.deepStars.length > 0) {
        for (let i = 0; i < catalogs.deepStars.length; i++) {
          const s = catalogs.deepStars[i];
          if (s.mag > magMax) break;
          if (s.mag < magMin) continue;
          if (isInFrame(s.ra, s.dec)) tryAddStar(s);
        }
      }
      if (magMax > 8.0 && (catalogs.localStarCount > 0 || localStarState.totalStars > 0)) {
        const localFrame = getLocalStarsInFrame(
          { raHours: view.ra, decDeg: view.dec, fszDeg: view.fsz },
          Math.max(8.0, magMin),
          magMax,
          isInFrame,
          3000
        );
        for (let i = 0; i < localFrame.stars.length; i++) {
          const s = localFrame.stars[i];
          tryAddStar(s, s.hip ? '로컬 HIP' : '로컬 Gaia');
        }
        if (!textSubFilter && localFrame.totalCount > localFrame.stars.length) {
          extraUncollectedLocal = localFrame.totalCount - localFrame.stars.length;
        }
      }
      if (magMax > 8.0 && catalogs.gaiaStars.length > 0) {
        for (let i = 0; i < catalogs.gaiaStars.length; i++) {
          const s = catalogs.gaiaStars[i];
          if (s.mag < magMin || s.mag > magMax) continue;
          if (isInFrame(s.ra, s.dec)) tryAddStar(s, 'Gaia DR3');
        }
      }
      if (magMax > 8.0 && catalogs.ultraStarTiles.size > 0) {
        const tileKeys = getVisibleUltraTileKeys(view.ra, view.dec, Math.min(180, view.fsz * 1.45));
        for (let t = 0; t < tileKeys.length; t++) {
          const list = catalogs.ultraStarTiles.get(tileKeys[t]);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const s = list[i];
            if (s.mag > magMax) break;
            if (s.mag < magMin) continue;
            if (isInFrame(s.ra, s.dec)) tryAddStar(s, 'HIP');
          }
        }
      }

      sortStarEntries(vpEntries, Boolean(textSubFilter));
      const usedVpEntryKeys = new Set<string>();
      const safeVpEntries = vpEntries.slice(0, viewportResultLimit).map((entry) => ({
        ...entry,
        key: uniquifyReactKey(entry.key, usedVpEntryKeys),
      }));
      return {
        items: safeVpEntries,
        totalMatches: vpEntries.length + extraUncollectedLocal,
        isViewportMode: true,
        viewportMagLimit: magMax,
      };
    }

    const entries: StarBrowseEntry[] = [];
    const seenHip = new Set<number>();
    const seenKeys = new Set<string>();
    const seenGaia = new Set<string>();
    const registerSeen = (st: Star) => {
      if (st.hip) seenHip.add(st.hip);
      seenKeys.add(getUniqueStarKey(st));
      if (st.gaiaId) seenGaia.add(st.gaiaId);
    };

    const buildSupernovaDetail = (sn: Star): string => {
      const meta = sn.supernova;
      if (!meta) return '';
      const conMeta = sn.con ? conLookupByAbbr.get(sn.con.toLowerCase()) : undefined;
      const conDisp = conMeta ? `${conMeta.koName}(${conMeta.abbr})` : sn.con;
      const hasHost =
        Boolean(meta.hostGalaxy) &&
        meta.hostGalaxy.toLowerCase() !== 'none' &&
        meta.hostGalaxy.toLowerCase() !== 'anonymous' &&
        meta.hostGalaxy.toLowerCase() !== 'anonymous galaxy';
      const hostDisp = hasHost
        ? meta.hostDsoName && meta.hostDsoName !== meta.hostGalaxy
          ? `${meta.hostGalaxy} (${meta.hostDsoName})`
          : meta.hostGalaxy
        : '모은하 미확인';
      return [
        hostDisp,
        conDisp || undefined,
        meta.snType && meta.snType.toLowerCase() !== 'unk' ? `Type ${meta.snType}` : undefined,
        meta.discoveryDate ? `발견 ${meta.discoveryDate}` : undefined,
      ]
        .filter(Boolean)
        .join(' · ');
    };

    const scoreSupernova = (sn: Star): number => {
      const meta = sn.supernova;
      if (!meta) return 0;
      if (!q) return 100;
      const conMeta = sn.con ? conLookupByAbbr.get(sn.con.toLowerCase()) : undefined;
      return scoreSearchMatch(
        [
          meta.displayName,
          meta.snId,
          `SN ${meta.snId}`,
          meta.hostGalaxy,
          meta.hostDsoId,
          meta.hostDsoName,
          ...(meta.aliases ?? []),
        ],
        [
          '초신성',
          'supernova',
          meta.snType ? `Type ${meta.snType}` : '',
          meta.snType,
          meta.discoverer,
          meta.discoveryDate,
          sn.con,
          conMeta?.koName,
          conMeta?.name,
        ],
        q,
        qCompact
      );
    };

    if (starFilter === 'supernova') {
      for (const sn of catalogs.supernovae ?? []) {
        if (!sn.supernova) continue;
        const score = scoreSupernova(sn);
        if (score > 0) {
          registerSeen(sn);
          entries.push({
            key: getUniqueStarKey(sn),
            star: sn,
            score,
            sourceBadge:
              sn.supernova.snType && sn.supernova.snType.toLowerCase() !== 'unk'
                ? `SN·${sn.supernova.snType}`
                : '초신성',
            detail: buildSupernovaDetail(sn),
          });
        }
      }
      sortStarEntries(entries, Boolean(q));
      const usedSnKeys = new Set<string>();
      return {
        items: entries.slice(0, viewportResultLimit).map((entry) => ({
          ...entry,
          key: uniquifyReactKey(entry.key, usedSnKeys),
        })),
        totalMatches: entries.length,
        isViewportMode: false,
        viewportMagLimit: 0,
      };
    }

    const matchesSubFilter = (star: Star): boolean => {
      if (starFilter === 'named') return Boolean(star.koName || star.name);
      if (starFilter === 'bayer') return Boolean(star.bayer || star.flamsteed);
      return true;
    };

    if (q && starFilter === 'all' && catalogs.supernovae && catalogs.supernovae.length > 0) {
      for (const sn of catalogs.supernovae) {
        if (!sn.supernova || seenKeys.has(getUniqueStarKey(sn))) continue;
        const score = scoreSupernova(sn);
        if (score > 0) {
          registerSeen(sn);
          entries.push({
            key: getUniqueStarKey(sn),
            star: sn,
            score: score + 4,
            sourceBadge: '초신성',
            detail: buildSupernovaDetail(sn),
          });
        }
      }
    }

    for (const star of catalogs.brightStars) {
      if (!matchesSubFilter(star)) continue;
      if (!q) {
        registerSeen(star);
        entries.push({ key: getUniqueStarKey(star), star, score: 100 });
        continue;
      }
      const score = scoreSearchMatch(
        getStarSearchPrimaryFields(star),
        getStarSearchSecondaryFields(star),
        q,
        qCompact
      );
      if (score > 0) {
        registerSeen(star);
        entries.push({ key: getUniqueStarKey(star), star, score });
      }
    }

    if (q && catalogs.deepStars.length > 0) {
      const wantsHip =
        starFilter === 'all' && (qCompact.startsWith('hip') || /^\d{2,}$/.test(qCompact));
      let deepHits = 0;
      for (const star of catalogs.deepStars) {
        if (!wantsHip && !star.flamsteed && !star.bayer && !star.name && !star.koName) continue;
        if (!matchesSubFilter(star)) continue;
        if (star.hip && seenHip.has(star.hip)) continue;
        const uKey = getUniqueStarKey(star);
        if (seenKeys.has(uKey)) continue;
        const score = scoreSearchMatch(
          getStarSearchPrimaryFields(star),
          getStarSearchSecondaryFields(star),
          q,
          qCompact
        );
        if (score > 0) {
          registerSeen(star);
          entries.push({ key: uKey, star, score });
          deepHits++;
          if (deepHits >= 40) break;
        }
      }
    }

    if (q && starFilter === 'all') {
      const wantsHip = qCompact.startsWith('hip') || /^\d{2,}$/.test(qCompact);

      if (catalogs.localStarCount > 0 || localStarState.totalStars > 0) {
        const localHits = searchLocalStarCatalogs(
          query,
          { raHours: view.ra, decDeg: view.dec },
          45
        );
        for (const hit of localHits) {
          if (hit.star.hip && seenHip.has(hit.star.hip)) continue;
          if (seenKeys.has(getUniqueStarKey(hit.star))) continue;
          if (hit.star.gaiaId && seenGaia.has(hit.star.gaiaId)) continue;
          registerSeen(hit.star);
          entries.push({
            key: getUniqueStarKey(hit.star),
            star: hit.star,
            score: hit.score,
            sourceBadge: hit.badge,
            detail: hit.detail,
          });
        }
      }

      const loadedGaiaHits = searchLoadedGaiaStars(cleanQuery, catalogs.gaiaStars, 40);
      const gaiaDigitsClean = qCompact.replace(/^gaia(?:dr3)?/i, '');
      for (const star of loadedGaiaHits) {
        if (seenKeys.has(getUniqueStarKey(star))) continue;
        if (star.gaiaId && seenGaia.has(star.gaiaId)) continue;
        registerSeen(star);
        const exactMatch =
          Boolean(star.gaiaId) &&
          Boolean(gaiaDigitsClean) &&
          (star.gaiaId === gaiaDigitsClean || star.gaiaId!.endsWith(gaiaDigitsClean));
        entries.push({
          key: getUniqueStarKey(star),
          star,
          score: exactMatch ? 124 : 98,
          sourceBadge: 'Gaia DR3',
        });
      }

      if (remoteGaiaHits.length > 0) {
        for (const star of remoteGaiaHits) {
          if (seenKeys.has(getUniqueStarKey(star))) continue;
          if (star.gaiaId && seenGaia.has(star.gaiaId)) continue;
          registerSeen(star);
          const exactMatch =
            Boolean(star.gaiaId) &&
            Boolean(gaiaDigitsClean) &&
            (star.gaiaId === gaiaDigitsClean || star.gaiaId!.endsWith(gaiaDigitsClean));
          entries.push({
            key: getUniqueStarKey(star),
            star,
            score: exactMatch ? 123 : 95,
            sourceBadge: 'Gaia DR3',
          });
        }
      }

      if (selected?.kind === 'star') {
        const st = selected.data;
        if (
          !seenKeys.has(getUniqueStarKey(st)) &&
          !(st.hip && seenHip.has(st.hip)) &&
          !(st.gaiaId && seenGaia.has(st.gaiaId))
        ) {
          const score = scoreSearchMatch(
            getStarSearchPrimaryFields(st),
            getStarSearchSecondaryFields(st),
            q,
            qCompact
          );
          if (score > 0) {
            registerSeen(st);
            entries.push({
              key: getUniqueStarKey(st),
              star: st,
              score: Math.max(100, score),
              sourceBadge: st.gaiaId ? 'Gaia DR3' : undefined,
            });
          }
        }
      }

      if (wantsHip && remoteHipHits.length > 0) {
        for (const star of remoteHipHits) {
          if (star.hip && seenHip.has(star.hip)) continue;
          if (seenKeys.has(getUniqueStarKey(star))) continue;
          registerSeen(star);
          const score = Math.max(
            85,
            scoreSearchMatch(
              getStarSearchPrimaryFields(star),
              getStarSearchSecondaryFields(star),
              q,
              qCompact
            )
          );
          entries.push({ key: getUniqueStarKey(star), star, score });
        }
      }
    }

    sortStarEntries(entries, Boolean(q));
    const usedStarKeys = new Set<string>();
    const safeItems = entries.slice(0, viewportResultLimit).map((entry) => ({
      ...entry,
      key: uniquifyReactKey(entry.key, usedStarKeys),
    }));
    return {
      items: safeItems,
      totalMatches: entries.length,
      isViewportMode: false,
      viewportMagLimit: 0,
    };
  }, [
    exploreCategory,
    starFilter,
    exploreSort,
    exploreSortDir,
    conLookupByAbbr,
    query,
    catalogs.brightStars,
    catalogs.deepStars,
    catalogs.ultraStarTiles,
    catalogs.gaiaStars,
    catalogs.localStarCount,
    catalogs.localStarRevision,
    catalogs.supernovae,
    localStarState.totalStars,
    localStarState.revision,
    searchView,
    lstDeg,
    altOf,
    observer.lat,
    layers.magOffset,
    viewportResultLimit,
    selected,
    remoteHipHits,
    remoteGaiaHits,
    nameLang,
  ]);

  const jumpToCoord = (raDeg: number, decDeg: number) => {
    setActiveConAbbr(null);
    onUnlockCenter?.();
    onChangeView((p) => ({
      ...p,
      ra: ((raDeg / 15) % 24 + 24) % 24,
      dec: decDeg,
      fsz: Math.min(p.fsz, 18),
    }));
    onAfterJump?.();
  };

  const jumpToDso = (dso: DeepSkyObject) => {
    setActiveConAbbr(null);
    onUnlockCenter?.();
    // Make sure the object is drawn (a hidden DSO layer left the jump showing an empty field).
    onChangeLayers((p) => (p.showDso ? p : { ...p, showDso: true }));
    const majAxArcmin = Number.isFinite(dso.majAx) && dso.majAx > 0 ? dso.majAx : 0;
    onChangeView((p) => ({
      ...p,
      ra: ((dso.ra / 15) % 24 + 24) % 24,
      dec: dso.dec,
      fsz: Math.max(2.5, Math.min(20, (majAxArcmin / 60) * 6)),
    }));
    onSelect({ kind: 'dso', data: dso });
    onAfterJump?.();
  };

  const jumpToPlanet = (body: SolarSystemBody) => {
    setActiveConAbbr(null);
    onUnlockCenter?.();
    const targetFsz =
      body.id === 'Sun' || body.id === 'Moon'
        ? 24
        : body.group === 'moon'
        ? body.parentId === 'Pluto'
          ? 0.015
          : body.parentId === 'Mars' ||
            body.parentId === 'Uranus' ||
            body.parentId === 'Neptune'
          ? 0.06
          : body.parentId === 'Saturn'
          ? 0.35
          : 0.9
        : body.group === 'comet'
        ? 8
        : body.group === 'dwarf' || body.group === 'asteroid'
        ? 10
        : 18;
    onChangeLayers((p) => {
      const subKey =
        body.group === 'star'
          ? 'showSolarSun'
          : body.group === 'planet'
          ? 'showSolarPlanets'
          : body.group === 'moon'
          ? 'showSolarMoons'
          : body.group === 'dwarf'
          ? 'showSolarDwarfs'
          : body.group === 'asteroid'
          ? 'showSolarAsteroids'
          : body.group === 'comet'
          ? 'showSolarComets'
          : null;
      if (!subKey) return p;
      if (p.showSolarSystem && (p[subKey] ?? true)) return p;
      return { ...p, showSolarSystem: true, [subKey]: true };
    });
    const centerBody = resolveCenterTargetBody(body, observer.timestampMs, solarBodies);
    onChangeView((p) => ({
      ...p,
      ra: ((centerBody.ra / 15) % 24 + 24) % 24,
      dec: centerBody.dec,
      fsz: targetFsz,
    }));
    onSelect({ kind: 'planet', data: body });
    onAfterJump?.();
  };

  const jumpToStar = (star: Star) => {
    setActiveConAbbr(null);
    onUnlockCenter?.();
    if (star.supernova) {
      onChangeLayers((p) => {
        const curMax = p.supernovaMaxMag ?? 17.5;
        const needEnable = !(p.showSupernovae ?? true);
        const needMag = star.mag > curMax;
        const needUnhideStale = Boolean(p.supernovaHideStale && star.supernova?.isStaleOverMonth);
        if (!needEnable && !needMag && !needUnhideStale) return p;
        return {
          ...p,
          showSupernovae: true,
          supernovaMaxMag: needMag ? Math.min(19.0, Math.ceil((star.mag + 0.5) * 2) / 2) : curMax,
          supernovaHideStale: needUnhideStale ? false : p.supernovaHideStale,
        };
      });
      onChangeView((p) => ({
        ...p,
        ra: ((star.ra / 15) % 24 + 24) % 24,
        dec: star.dec,
        fsz: 3.5,
      }));
      onSelect({ kind: 'star', data: star });
      onAfterJump?.();
      return;
    }
    const targetFsz =
      star.mag <= 8.0
        ? 12
        : Math.max(
            0.04,
            Math.min(12, 60 * Math.pow(10, -(star.mag + 0.7 - layers.magOffset - 6.0) / 3.65))
          );
    onChangeView((p) => {
      const curRaDeg = ((p.ra * 15) % 360 + 360) % 360;
      const inCurrentFrame =
        angularDistanceDeg(curRaDeg, p.dec, star.ra, star.dec) <= p.fsz * 0.95;
      return {
        ...p,
        ra: ((star.ra / 15) % 24 + 24) % 24,
        dec: star.dec,
        fsz: inCurrentFrame ? Math.min(p.fsz, targetFsz) : targetFsz,
      };
    });
    onSelect({ kind: 'star', data: star });
    onAfterJump?.();
  };

  const jumpToDouble = (sys: DoubleStarSystem) => {
    setActiveConAbbr(null);
    onUnlockCenter?.();
    onChangeLayers((p) => (p.showDoubleStars ? p : { ...p, showDoubleStars: true }));
    onChangeView((p) => ({
      ...p,
      ra: ((sys.ra / 15) % 24 + 24) % 24,
      dec: sys.dec,
      fsz:
        Number.isFinite(sys.sep) && sys.sep > 0 ? Math.max(0.18, Math.min(8, (sys.sep / 3600) * 140)) : 2,
    }));
    onSelect({ kind: 'double', data: sys });
    onAfterJump?.();
  };

  const jumpToConstellation = (con: Constellation) => {
    setActiveConAbbr(con.abbr);
    onUnlockCenter?.();
    onChangeView((p) => ({
      ...p,
      ra: ((con.ra / 15) % 24 + 24) % 24,
      dec: con.dec,
      fsz: 45,
    }));
    onAfterJump?.();
  };

  const segTrackCls = `${ui.panelMuted} ${ui.border}`;

  const segActiveCls = `${ui.buttonActive} shadow-xs`;

  const segIdleCls = `${ui.textMuted} border-transparent hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]`;

  const cardIdleCls =
    theme === 'white'
      ? 'bg-white border-slate-200 hover:border-slate-400'
      : theme === 'red'
      ? 'bg-[#0C0000] border-[#2C0808] hover:border-[#5C1212]'
      : 'bg-[#0B1220] border-[#1E2B42] hover:border-[#33496E]';

  const cardActiveCls =
    theme === 'white'
      ? 'bg-blue-50/70 border-blue-600'
      : theme === 'red'
      ? 'bg-[#260000] border-[#EF4444]'
      : 'bg-[#0E1E32] border-[#06B6D4]';

  const badgeCls =
    theme === 'white'
      ? 'bg-slate-100 text-slate-600 border-slate-200'
      : theme === 'red'
      ? 'bg-[#220000] text-[#FF6B6B] border-[#4A0D0D]'
      : 'bg-[#132138] text-slate-300 border-[#253A5E]';

  const belowHorizonTextCls =
    theme === 'white'
      ? 'text-slate-400'
      : theme === 'red'
      ? 'text-[#732626]'
      : 'text-slate-500';

  const belowHorizonSubCls =
    theme === 'white'
      ? 'text-slate-300'
      : theme === 'red'
      ? 'text-[#551B1B]'
      : 'text-slate-600';

  const belowHorizonBadgeCls =
    theme === 'white'
      ? 'bg-slate-50 text-slate-400 border-slate-200'
      : theme === 'red'
      ? 'bg-[#140000] text-[#732626] border-[#320909]'
      : 'bg-[#0E1624] text-slate-500 border-[#1C283D]';

  const searchPlaceholder =
    exploreCategory === 'all'
      ? localStarState.totalStars > 0
        ? '천체명, 현재창, HIP/Gaia, 좌표, 등급...'
        : '천체명, 현재창, M/C/NGC, 별, 행성, 좌표...'
      : exploreCategory === 'star'
      ? '항성명, 바이어(δ Cep/델타 세페이), 현재창, HIP/Gaia...'
      : exploreCategory === 'messier'
      ? 'M1~M110 번호, 이름, NGC, 별자리...'
      : exploreCategory === 'caldwell'
      ? 'C1~C109 번호, 이름, NGC, 별자리...'
      : exploreCategory === 'ngcic'
      ? 'NGC/IC 번호, 이름, M/C, 별자리...'
      : exploreCategory === 'solar'
      ? solarGroupFilter === 'explore'
        ? '태양관측, 루나100, 달 지형, 행성 시뮬레이터 검색...'
        : '행성, 왜행성, 소행성, 혜성, 위성 검색...'
      : '88개 별자리 이름, 영문, 약어...';

  return (
    <div
      className={`flex-1 flex flex-col min-h-0 ${
        isModal ? 'p-3 gap-2.5 text-[11.5px]' : 'p-2 gap-2 text-[11px]'
      } tracking-[-0.04em]`}
    >
      {/* 7-Category Segmented Bar ('별' right before '메시에') */}
      <div
        role="tablist"
        aria-label="천체 탐색 분류"
        onMouseDown={(e) => e.stopPropagation()}
        className={`flex items-center gap-0.5 p-0.5 border rounded-lg shrink-0 ${segTrackCls}`}
      >
        {(
          [
            { id: 'all', label: '전체' },
            { id: 'star', label: '별' },
            { id: 'messier', label: '메시에' },
            { id: 'caldwell', label: '콜드웰' },
            { id: 'ngcic', label: 'NGC/IC' },
            { id: 'solar', label: '태양계' },
            { id: 'constellation', label: '별자리' },
          ] as const
        ).map((cat) => {
          const isCatActive = exploreCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isCatActive}
              onClick={() => {
                setExploreCategory(cat.id);
                setQuery('');
                onSearchActiveChange(cat.id === 'ngcic');
              }}
              className={`flex-auto ${
                isModal ? 'py-1.5 px-2 text-[11px]' : 'py-1.5 px-1 text-[9.5px] tracking-[-0.07em]'
              } font-semibold border rounded-md transition-colors whitespace-nowrap text-center cursor-pointer ${
                isCatActive ? segActiveCls : segIdleCls
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Search Input */}
      <div className="relative shrink-0">
        <Search
          className={`${
            isModal ? 'w-4 h-4 left-2.5 top-2' : 'w-3.5 h-3.5 left-2 top-2'
          } absolute pointer-events-none ${ui.textMuted}`}
        />
        <input
          ref={inputRef}
          type="text"
          name="celestial-search-query"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            const val = e.target.value;
            setQuery(val);
            onSearchActiveChange(
              exploreCategory === 'ngcic' ||
                val.replace(/[\u200B-\u200D\uFEFF\u3164]/g, '').trim().length > 0
            );
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            if (exploreCategory === 'all' && allSearchResults.items.length > 0) {
              const first = allSearchResults.items[0];
              e.preventDefault();
              if (first.kind === 'coord') jumpToCoord(first.raDeg, first.decDeg);
              else if (first.kind === 'planet') jumpToPlanet(first.body);
              else if (first.kind === 'constellation') jumpToConstellation(first.con);
              else if (first.kind === 'star') jumpToStar(first.star);
              else if (first.kind === 'double') jumpToDouble(first.sys);
              else jumpToDso(first.dso);
            } else if (exploreCategory === 'star' && filteredStars.items.length > 0) {
              e.preventDefault();
              jumpToStar(filteredStars.items[0].star);
            } else if (exploreCategory === 'messier' && filteredMessier.length > 0) {
              e.preventDefault();
              jumpToDso(filteredMessier[0]);
            } else if (exploreCategory === 'caldwell' && filteredCaldwell.length > 0) {
              e.preventDefault();
              jumpToDso(filteredCaldwell[0]);
            } else if (exploreCategory === 'ngcic' && filteredNgcIc.items.length > 0) {
              e.preventDefault();
              jumpToDso(filteredNgcIc.items[0].dso);
            } else if (
              exploreCategory === 'solar' &&
              solarGroupFilter === 'explore' &&
              filteredSolarExploreTools.length > 0
            ) {
              e.preventDefault();
              onOpenSolarExploreTool?.(filteredSolarExploreTools[0].id);
              onAfterJump?.();
            } else if (exploreCategory === 'solar' && filteredSolar.length > 0) {
              e.preventDefault();
              jumpToPlanet(filteredSolar[0]);
            } else if (exploreCategory === 'constellation' && filteredConstellations.length > 0) {
              e.preventDefault();
              jumpToConstellation(filteredConstellations[0]);
            }
          }}
          placeholder={searchPlaceholder}
          className={`w-full ${isModal ? 'pl-8 py-2 text-xs' : 'pl-7 py-1.5 text-[11px]'} ${
            query.length > 0 ? 'pr-7' : 'pr-2.5'
          } border tracking-[-0.04em] rounded-md ${ui.input}`}
        />
        {query.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              onSearchActiveChange(exploreCategory === 'ngcic');
              inputRef.current?.focus();
            }}
            title="검색어 지우기"
            aria-label="검색어 지우기"
            className={`absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded transition-colors cursor-pointer ${ui.textMuted} hover:${ui.textPrimary}`}
          >
            <X className={isModal ? 'w-3.5 h-3.5' : 'w-3 h-3'} />
          </button>
        )}
      </div>

      {/* Star (항성) Sub-Category Filter Chips */}
      {exploreCategory === 'star' && (
        <div className="grid grid-cols-5 gap-1 shrink-0">
          {(
            [
              { id: 'all', label: '전체' },
              { id: 'named', label: '고유명' },
              { id: 'bayer', label: '바이어' },
              { id: 'viewport', label: '현재창' },
              { id: 'supernova', label: '초신성' },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStarFilter(chip.id)}
              className={`${
                isModal ? 'py-1.5 px-1 text-[10.5px]' : 'py-1 px-0.5 text-[9.5px] tracking-[-0.06em]'
              } border font-medium whitespace-nowrap transition-colors cursor-pointer ${
                starFilter === chip.id ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {/* NGC/IC Sub-Category Filter Chips */}
      {exploreCategory === 'ngcic' && (
        <div className="grid grid-cols-3 gap-1 shrink-0">
          {(
            [
              { id: 'all', label: '전체' },
              { id: 'ngc', label: 'NGC' },
              { id: 'ic', label: 'IC' },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setNgcIcFilter(chip.id)}
              className={`${
                isModal ? 'py-1.5 px-1.5 text-[10.5px]' : 'py-1 px-1 text-[10px]'
              } border tracking-[-0.04em] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                ngcIcFilter === chip.id ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {/* Solar System Sub-Category Filter Chips */}
      {exploreCategory === 'solar' && (
        <div
          className={
            isModal ? 'flex items-center gap-1 shrink-0' : 'grid grid-cols-12 gap-1 shrink-0'
          }
        >
          {(
            [
              { id: 'all', label: '전체', span: 'col-span-3' },
              { id: 'planet', label: '행성', span: 'col-span-4' },
              { id: 'explore', label: '태양계 탐색', span: 'col-span-5' },
              { id: 'dwarf', label: '왜행성', span: 'col-span-3' },
              { id: 'asteroid', label: '소행성', span: 'col-span-3' },
              { id: 'comet', label: '혜성', span: 'col-span-3' },
              { id: 'moon', label: '위성', span: 'col-span-3' },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setSolarGroupFilter(chip.id)}
              className={`${
                isModal
                  ? 'flex-auto py-1.5 px-1.5 text-[10.5px]'
                  : `${chip.span} py-1 px-0.5 text-[9.5px] tracking-[-0.06em]`
              } border font-medium whitespace-nowrap text-center transition-colors cursor-pointer ${
                solarGroupFilter === chip.id ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {/* Search & List Sort Bar */}
      {(exploreCategory !== 'all' || cleanQuery.length > 0) &&
        !(exploreCategory === 'solar' && solarGroupFilter === 'explore') && (
        <div className="flex items-center gap-0.5 shrink-0">
          {(
            [
              { id: 'default', label: '기본' },
              { id: 'category', label: '분류별' },
              { id: 'constellation', label: '별자리순' },
              { id: 'name', label: '이름순' },
              { id: 'mag', label: '밝기순' },
              { id: 'alt', label: '고도순' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectExploreSort(opt.id)}
              className={`flex-auto ${
                isModal ? 'py-1 px-1.5 text-[10px]' : 'py-1 px-0.5 text-[9px] tracking-[-0.07em]'
              } border font-medium whitespace-nowrap text-center transition-colors cursor-pointer ${
                exploreSort === opt.id ? ui.buttonActive : ui.buttonIdle
              }`}
              style={{ borderRadius: '4px' }}
              title={`${opt.label} 정렬${
                exploreSort === opt.id && opt.id !== 'default' ? ' (다시 클릭하여 순서 반전)' : ''
              }`}
            >
              {opt.label}
            </button>
          ))}
          {exploreSort !== 'default' && (
            <button
              type="button"
              onClick={() => setExploreSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              title={
                exploreSortDir === 'asc'
                  ? '오름차순 (클릭하여 내림차순)'
                  : '내림차순 (클릭하여 오름차순)'
              }
              className={`px-1.5 py-1 border shrink-0 flex items-center justify-center transition-colors cursor-pointer ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              {exploreSortDir === 'asc' ? (
                <ArrowUp className="w-3 h-3" />
              ) : (
                <ArrowDown className="w-3 h-3" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Scrollable Card List */}
      <div
        ref={exploreListRef}
        className="flex-1 min-h-0 overflow-y-auto astro-scroll space-y-1.5 pr-0.5"
      >
        {exploreCategory === 'all' && !cleanQuery && localStarState.totalStars > 0 && (
          <div className={`p-2.5 border rounded-lg space-y-1.5 ${cardIdleCls}`}>
            <div className="flex items-center justify-between gap-1">
              <span className={`font-semibold text-[10.5px] ${ui.textPrimary}`}>
                로컬 별 목록 빠른 검색
              </span>
              <span className={`font-mono text-[9.5px] tabular-nums ${ui.accentText}`}>
                {localStarState.totalStars.toLocaleString()}개
              </span>
            </div>
            <div className={`text-[9.5px] leading-relaxed ${ui.textMuted}`}>
              현재창, HIP · Gaia ID, 좌표(예: 05h 35m -05° 23&apos;), 등급(예: 10등급, 9~11m)으로 즉시 검색할 수 있습니다.
            </div>
            <div className="flex flex-wrap gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  setQuery('현재창');
                  onSearchActiveChange(true);
                }}
                className={`px-1.5 py-0.5 border rounded text-[9.5px] font-medium transition-colors cursor-pointer ${ui.buttonActive}`}
              >
                현재창
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuery('로컬');
                  onSearchActiveChange(true);
                }}
                className={`px-1.5 py-0.5 border rounded text-[9.5px] font-medium transition-colors cursor-pointer ${ui.buttonIdle}`}
              >
                시야 주변 로컬별
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuery('10등급');
                  onSearchActiveChange(true);
                }}
                className={`px-1.5 py-0.5 border rounded text-[9.5px] font-medium transition-colors cursor-pointer ${ui.buttonIdle}`}
              >
                10등급대
              </button>
              {localStarState.installedTiers.map((pack) => (
                <button
                  key={pack.tier}
                  type="button"
                  onClick={() => {
                    setQuery(`${pack.tier}단계`);
                    onSearchActiveChange(true);
                  }}
                  className={`px-1.5 py-0.5 border rounded text-[9.5px] font-medium transition-colors cursor-pointer ${ui.buttonIdle}`}
                >
                  {pack.tier}단계
                </button>
              ))}
            </div>
          </div>
        )}
        {exploreCategory === 'all' && !cleanQuery && localStarState.totalStars === 0 && (
          <div key="all-empty-quick" className={`p-2.5 border rounded-lg space-y-1.5 ${cardIdleCls}`}>
            <div className="flex items-center justify-between gap-1">
              <span className={`font-semibold text-[10.5px] ${ui.textPrimary}`}>빠른 탐색</span>
            </div>
            <div className={`text-[9.5px] leading-relaxed ${ui.textMuted}`}>
              &apos;현재창&apos;을 입력하면 현재 성도 구도 안에 보이는 모든 항성을 등급순으로 검색하며, 천체명·코드·좌표(예: 05h 35m -05° 23&apos;)로 바로 이동할 수 있습니다.
            </div>
            <div className="flex flex-wrap gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  setQuery('현재창');
                  onSearchActiveChange(true);
                }}
                className={`px-1.5 py-0.5 border rounded text-[9.5px] font-medium transition-colors cursor-pointer ${ui.buttonActive}`}
              >
                현재창
              </button>
            </div>
          </div>
        )}

        {exploreCategory === 'all' && cleanQuery.length > 0 && (
          <div key="all-search-results" className="space-y-1.5">
            <div className={`flex items-center justify-between px-0.5 text-[9.5px] tracking-[-0.05em] ${ui.textMuted}`}>
              <span>
                {allSearchResults.isViewportMode
                  ? `현재창 구도 내 항성 ${allSearchResults.totalMatches.toLocaleString()}개 (≤${allSearchResults.viewportMagLimit.toFixed(1)}m)`
                  : `통합 검색 결과 ${allSearchResults.totalMatches.toLocaleString()}건`}
              </span>
              {allSearchResults.totalMatches > allSearchResults.items.length && (
                <span className="font-mono">상위 {allSearchResults.items.length}</span>
              )}
            </div>

            {allSearchResults.items.length === 0 ? (
              <div className={`py-8 text-center ${ui.textMuted}`}>
                {gaiaSearching ? 'Gaia DR3 목록을 조회하는 중...' : '일치하는 천체가 없습니다.'}
              </div>
            ) : (
              allSearchResults.items.map((item, idx) => {
                const getGroupLabel = (target: GlobalSearchItem): string | null => {
                  if (exploreSort === 'category') {
                    return allSearchResults.isViewportMode
                      ? target.kind === 'star'
                        ? STAR_CATEGORY_INFO(target.star, target.sourceBadge).label
                        : GLOBAL_CATEGORY_INFO(target).label
                      : GLOBAL_CATEGORY_INFO(target).label;
                  }
                  if (exploreSort === 'constellation') {
                    return getConstellationSortInfo(getGlobalItemConAbbr(target)).label;
                  }
                  return null;
                };
                const groupLabel = getGroupLabel(item);
                const prevItem = idx > 0 ? allSearchResults.items[idx - 1] : null;
                const prevGroupLabel = prevItem ? getGroupLabel(prevItem) : null;
                const catHeader =
                  groupLabel && groupLabel !== prevGroupLabel ? (
                    <div
                      className={`pt-1.5 pb-0.5 px-1 text-[9.5px] font-semibold tracking-[-0.04em] ${ui.accentText}`}
                    >
                      {groupLabel}
                    </div>
                  ) : null;
                const wrapWithCat = (node: React.ReactNode) => (
                  <React.Fragment key={item.key}>
                    {catHeader}
                    {node}
                  </React.Fragment>
                );

                if (item.kind === 'coord') {
                  return wrapWithCat(
                    <button
                      type="button"
                      onClick={() => jumpToCoord(item.raDeg, item.decDeg)}
                      className={`w-full text-left px-2.5 py-2 border rounded-lg transition-colors cursor-pointer ${cardActiveCls}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`px-1 py-[1px] border rounded text-[9px] leading-tight font-medium shrink-0 ${badgeCls}`}
                          >
                            좌표
                          </span>
                          <span className={`font-mono font-semibold truncate ${ui.textPrimary}`}>
                            {formatRA(item.raDeg)} / {formatDec(item.decDeg)}
                          </span>
                        </div>
                      </div>
                      <div className={`mt-0.5 text-[10px] truncate ${ui.textMuted}`}>
                        지정한 적경·적위 좌표로 바로 이동
                      </div>
                    </button>
                  );
                }

                if (item.kind === 'planet') {
                  const { body } = item;
                  const isActive = selected?.kind === 'planet' && selected.data.id === body.id;
                  const hz = equatorialToHorizontal(body.ra, body.dec, lstDeg, observer.lat);
                  const below = hz.altDeg < 0;
                  return wrapWithCat(
                    <button
                      type="button"
                      onClick={() => jumpToPlanet(body)}
                      className={`w-full text-left px-2 py-2 border rounded-lg transition-colors cursor-pointer ${
                        isActive ? cardActiveCls : cardIdleCls
                      } ${below ? 'opacity-70' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span
                            className={`px-1 py-[1px] border rounded text-[9px] leading-tight font-medium shrink-0 ${
                              below ? belowHorizonBadgeCls : badgeCls
                            }`}
                          >
                            태양계
                          </span>
                          <span
                            className={`font-mono font-bold shrink-0 ${
                              below ? belowHorizonTextCls : ui.accentText
                            }`}
                          >
                            {body.symbol}
                          </span>
                          <span
                            className={`font-semibold truncate tracking-[-0.04em] ${
                              below ? belowHorizonTextCls : ui.textPrimary
                            }`}
                          >
                            {formatObjectDisplayName(body.koName, body.name, body.id, nameLang)}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums shrink-0 ${
                            below ? belowHorizonSubCls : ui.textMuted
                          }`}
                        >
                          {body.mag.toFixed(1)}m
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                          below ? belowHorizonSubCls : ui.textMuted
                        }`}
                      >
                        {body.category} · 고도 {hz.altDeg.toFixed(1)}° ·{' '}
                        {formatCompactRaDec(body.ra, body.dec)}
                      </div>
                    </button>
                  );
                }

                if (item.kind === 'constellation') {
                  const { con } = item;
                  const isActive = activeConAbbr === con.abbr;
                  const hz = equatorialToHorizontal(con.ra, con.dec, lstDeg, observer.lat);
                  const below = hz.altDeg < 0;
                  const conTitle = formatObjectDisplayName(con.koName, con.name, con.abbr, nameLang);
                  return wrapWithCat(
                    <button
                      type="button"
                      onClick={() => jumpToConstellation(con)}
                      className={`w-full text-left px-2 py-2 border rounded-lg transition-colors cursor-pointer ${
                        isActive ? cardActiveCls : cardIdleCls
                      } ${below ? 'opacity-70' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span
                            className={`px-1 py-[1px] border rounded text-[9px] leading-tight font-medium shrink-0 ${
                              below ? belowHorizonBadgeCls : badgeCls
                            }`}
                          >
                            별자리
                          </span>
                          <span
                            className={`font-mono font-bold shrink-0 ${
                              below ? belowHorizonTextCls : ui.accentText
                            }`}
                          >
                            {con.abbr}
                          </span>
                          <span
                            title={conTitle}
                            className={`font-semibold truncate tracking-[-0.04em] ${
                              below ? belowHorizonTextCls : ui.textPrimary
                            }`}
                          >
                            {conTitle}
                          </span>
                        </div>
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                          below ? belowHorizonSubCls : ui.textMuted
                        }`}
                      >
                        IAU 별자리 · {formatCompactRaDec(con.ra, con.dec)}
                      </div>
                    </button>
                  );
                }

                if (item.kind === 'star') {
                  const { star } = item;
                  const isActive = selected?.kind === 'star' && selected.data.id === star.id;
                  const hz = equatorialToHorizontal(star.ra, star.dec, lstDeg, observer.lat);
                  const below = hz.altDeg < 0;
                  const primaryTitle = formatObjectDisplayName(
                    star.koName,
                    star.name,
                    star.bayer || star.id,
                    nameLang
                  );
                  const subInfo = [
                    item.detail,
                    star.bayer && !primaryTitle.includes(star.bayer) ? star.bayer : undefined,
                    star.flamsteed &&
                    star.flamsteed !== star.bayer &&
                    !primaryTitle.includes(star.flamsteed)
                      ? star.flamsteed
                      : undefined,
                    star.hip && !primaryTitle.includes(`HIP ${star.hip}`)
                      ? `HIP ${star.hip}`
                      : undefined,
                    star.con || undefined,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return wrapWithCat(
                    <button
                      type="button"
                      onClick={() => jumpToStar(star)}
                      className={`w-full text-left px-2 py-2 border rounded-lg transition-colors cursor-pointer ${
                        isActive ? cardActiveCls : cardIdleCls
                      } ${below ? 'opacity-70' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span
                            className={`px-1 py-[1px] border rounded text-[9px] leading-tight font-medium shrink-0 ${
                              below ? belowHorizonBadgeCls : badgeCls
                            }`}
                          >
                            {item.sourceBadge || '항성'}
                          </span>
                          <span
                            title={primaryTitle}
                            className={`font-semibold truncate tracking-[-0.04em] ${
                              below ? belowHorizonTextCls : ui.textPrimary
                            }`}
                          >
                            {primaryTitle}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums shrink-0 ${
                            below ? belowHorizonSubCls : ui.textMuted
                          }`}
                        >
                          {star.mag.toFixed(2)}m
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                          below ? belowHorizonSubCls : ui.textMuted
                        }`}
                      >
                        {subInfo ? `${subInfo} · ` : ''}
                        {formatCompactRaDec(star.ra, star.dec)}
                      </div>
                    </button>
                  );
                }

                if (item.kind === 'double') {
                  const { sys } = item;
                  const isActive = selected?.kind === 'double' && selected.data.id === sys.id;
                  const hz = equatorialToHorizontal(sys.ra, sys.dec, lstDeg, observer.lat);
                  const below = hz.altDeg < 0;
                  const title = formatObjectDisplayName(
                    sys.koName,
                    sys.name,
                    sys.bayer || sys.disc,
                    nameLang
                  );
                  return wrapWithCat(
                    <button
                      type="button"
                      onClick={() => jumpToDouble(sys)}
                      className={`w-full text-left px-2 py-2 border rounded-lg transition-colors cursor-pointer ${
                        isActive ? cardActiveCls : cardIdleCls
                      } ${below ? 'opacity-70' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span
                            className={`px-1 py-[1px] border rounded text-[9px] leading-tight font-medium shrink-0 ${
                              below ? belowHorizonBadgeCls : badgeCls
                            }`}
                          >
                            {sys.isMultiple ? `다중 ${sys.compCount}성` : '이중성'}
                          </span>
                          <span
                            title={title}
                            className={`font-semibold truncate tracking-[-0.04em] ${
                              below ? belowHorizonTextCls : ui.textPrimary
                            }`}
                          >
                            {title}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums shrink-0 ${
                            below ? belowHorizonSubCls : ui.textMuted
                          }`}
                        >
                          {sys.mag1.toFixed(1)}/{sys.mag2.toFixed(1)}m
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                          below ? belowHorizonSubCls : ui.textMuted
                        }`}
                      >
                        {sys.disc} · 이격 {sys.sep.toFixed(1)}″ · PA {sys.pa}°
                      </div>
                    </button>
                  );
                }

                const { dso, badge, primaryId, secondaryId } = item;
                const isActive =
                  selected?.kind === 'dso' &&
                  (selected.data.id === dso.id || selected.data.altId === primaryId);
                const hz = equatorialToHorizontal(dso.ra, dso.dec, lstDeg, observer.lat);
                const below = hz.altDeg < 0;
                const dsoTitle = formatObjectDisplayName(
                  dso.koName,
                  dso.name,
                  secondaryId || dso.id,
                  nameLang
                );
                return wrapWithCat(
                  <button
                    type="button"
                    onClick={() => jumpToDso(dso)}
                    className={`w-full text-left px-2 py-2 border rounded-lg transition-colors cursor-pointer ${
                      isActive ? cardActiveCls : cardIdleCls
                    } ${below ? 'opacity-70' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          className={`px-1 py-[1px] border rounded text-[9px] leading-tight font-medium shrink-0 ${
                            below ? belowHorizonBadgeCls : badgeCls
                          }`}
                        >
                          {badge}
                        </span>
                        <span
                          className={`font-mono font-bold shrink-0 ${
                            below ? belowHorizonTextCls : ui.accentText
                          }`}
                        >
                          {primaryId}
                        </span>
                        <span
                          title={dsoTitle}
                          className={`font-semibold truncate tracking-[-0.04em] ${
                            below ? belowHorizonTextCls : ui.textPrimary
                          }`}
                        >
                          {dsoTitle}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums shrink-0 ${
                          below ? belowHorizonSubCls : ui.textMuted
                        }`}
                      >
                        {dso.mag < 90 ? `${dso.mag.toFixed(1)}m` : dso.type}
                      </span>
                    </div>
                    <div
                      className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                        below ? belowHorizonSubCls : ui.textMuted
                      }`}
                    >
                      {secondaryId ? `${secondaryId} · ` : ''}
                      {dso.con ? `${dso.con} · ` : ''}
                      {formatCompactRaDec(dso.ra, dso.dec)}
                    </div>
                  </button>
                );
              })
            )}
            {allSearchResults.isViewportMode &&
              allSearchResults.items.length < allSearchResults.totalMatches &&
              allSearchResults.items.length < 3000 && (
                <button
                  type="button"
                  onClick={() => setViewportResultLimit((prev) => Math.min(3000, prev + 200))}
                  className={`w-full py-1.5 px-2 border rounded-lg text-[10px] font-medium transition-colors cursor-pointer ${ui.buttonIdle}`}
                >
                  더 보기 ({allSearchResults.items.length.toLocaleString()} /{' '}
                  {allSearchResults.totalMatches.toLocaleString()})
                </button>
              )}
          </div>
        )}

        {exploreCategory === 'star' && (
          <>
            <div className={`flex items-center justify-between px-0.5 text-[9.5px] tracking-[-0.05em] ${ui.textMuted}`}>
              <span>
                {starFilter === 'supernova'
                  ? `최신 초신성 ${filteredStars.totalMatches.toLocaleString()}개 (Rochester)`
                  : filteredStars.isViewportMode
                  ? `현재창 구도 내 항성 ${filteredStars.totalMatches.toLocaleString()}개 (≤${filteredStars.viewportMagLimit.toFixed(1)}m)`
                  : `항성 ${filteredStars.totalMatches.toLocaleString()}개`}
              </span>
              {starFilter === 'supernova' ? (
                <button
                  type="button"
                  disabled={snSyncing}
                  onClick={handleSyncSupernovae}
                  className={`px-1.5 py-0.5 border rounded text-[9.5px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 ${ui.buttonIdle}`}
                  title="Rochester Astronomy 최신 초신성 목록 새로고침"
                >
                  <RefreshCw className={`w-2.5 h-2.5 ${snSyncing ? 'animate-spin' : ''}`} />
                  <span>{snSyncing ? '갱신 중' : '갱신'}</span>
                </button>
              ) : (
                filteredStars.totalMatches > filteredStars.items.length && (
                  <span className="font-mono">상위 {filteredStars.items.length}</span>
                )
              )}
            </div>

            {filteredStars.items.length === 0 ? (
              <div className={`py-8 text-center space-y-2 ${ui.textMuted}`}>
                <div>
                  {starFilter === 'supernova'
                    ? snSyncing
                      ? 'Rochester Astronomy에서 최신 초신성 목록을 불러오는 중...'
                      : (catalogs.supernovae?.length ?? 0) === 0
                      ? '아직 불러온 최신 초신성 데이터가 없습니다.'
                      : '일치하는 초신성(이름·모은하·별자리)이 없습니다.'
                    : gaiaSearching
                    ? 'Gaia DR3 목록을 조회하는 중...'
                    : '일치하는 항성이 없습니다.'}
                </div>
                {starFilter === 'supernova' && (catalogs.supernovae?.length ?? 0) === 0 && (
                  <button
                    type="button"
                    disabled={snSyncing}
                    onClick={handleSyncSupernovae}
                    className={`px-2.5 py-1 border rounded text-[10px] font-medium cursor-pointer ${ui.buttonActive}`}
                  >
                    최신 초신성 지금 불러오기
                  </button>
                )}
              </div>
            ) : (
              filteredStars.items.map((entry, idx) => {
                const { star } = entry;
                const isActive = selected?.kind === 'star' && selected.data.id === star.id;
                const hz = equatorialToHorizontal(star.ra, star.dec, lstDeg, observer.lat);
                const below = hz.altDeg < 0;
                const primaryTitle = formatObjectDisplayName(
                  star.koName,
                  star.name,
                  star.bayer || star.id,
                  nameLang
                );
                const subInfo = [
                  entry.detail,
                  star.bayer && !primaryTitle.includes(star.bayer) ? star.bayer : undefined,
                  star.flamsteed &&
                  star.flamsteed !== star.bayer &&
                  !primaryTitle.includes(star.flamsteed)
                    ? star.flamsteed
                    : undefined,
                  star.hip && !primaryTitle.includes(`HIP ${star.hip}`)
                    ? `HIP ${star.hip}`
                    : undefined,
                  star.con || undefined,
                ]
                  .filter(Boolean)
                  .join(' · ');
                const groupLabel =
                  exploreSort === 'category'
                    ? STAR_CATEGORY_INFO(star, entry.sourceBadge).label
                    : exploreSort === 'constellation'
                    ? getConstellationSortInfo(star.con).label
                    : null;
                const prevGroupLabel =
                  idx > 0
                    ? exploreSort === 'category'
                      ? STAR_CATEGORY_INFO(
                          filteredStars.items[idx - 1].star,
                          filteredStars.items[idx - 1].sourceBadge
                        ).label
                      : exploreSort === 'constellation'
                      ? getConstellationSortInfo(filteredStars.items[idx - 1].star.con).label
                      : null
                    : null;
                const showCatHeader = Boolean(groupLabel && groupLabel !== prevGroupLabel);
                return (
                  <React.Fragment key={entry.key}>
                    {showCatHeader && (
                      <div
                        className={`pt-1.5 pb-0.5 px-1 text-[9.5px] font-semibold tracking-[-0.04em] ${ui.accentText}`}
                      >
                        {groupLabel}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => jumpToStar(star)}
                      className={`w-full text-left px-2 py-2 border rounded-lg transition-colors cursor-pointer ${
                        isActive ? cardActiveCls : cardIdleCls
                      } ${below ? 'opacity-70' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span
                            className={`px-1 py-[1px] border rounded text-[9px] leading-tight font-medium shrink-0 ${
                              below ? belowHorizonBadgeCls : badgeCls
                            }`}
                          >
                            {entry.sourceBadge || '항성'}
                          </span>
                          <span
                            title={primaryTitle}
                            className={`font-semibold truncate tracking-[-0.04em] ${
                              below ? belowHorizonTextCls : ui.textPrimary
                            }`}
                          >
                            {primaryTitle}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums shrink-0 ${
                            below ? belowHorizonSubCls : ui.textMuted
                          }`}
                        >
                          {star.supernova
                            ? `${star.mag.toFixed(1)}m${star.supernova.isStaleOverMonth ? '*' : ''}`
                            : `${star.mag.toFixed(2)}m`}
                        </span>
                      </div>
                      {star.supernova ? (
                        <div
                          className={`mt-0.5 text-[10px] tracking-[-0.04em] truncate ${
                            below ? belowHorizonSubCls : ui.textSecondary
                          }`}
                        >
                          {entry.detail || formatCompactRaDec(star.ra, star.dec)}
                        </div>
                      ) : (
                        <div
                          className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                            below ? belowHorizonSubCls : ui.textMuted
                          }`}
                        >
                          {subInfo ? `${subInfo} · ` : ''}
                          {formatCompactRaDec(star.ra, star.dec)}
                        </div>
                      )}
                    </button>
                  </React.Fragment>
                );
              })
            )}

            {filteredStars.items.length < filteredStars.totalMatches &&
              filteredStars.items.length < 3000 && (
                <button
                  type="button"
                  onClick={() => setViewportResultLimit((prev) => Math.min(3000, prev + 200))}
                  className={`w-full py-1.5 px-2 border rounded-lg text-[10px] font-medium transition-colors cursor-pointer ${ui.buttonIdle}`}
                >
                  더 보기 ({filteredStars.items.length.toLocaleString()} /{' '}
                  {filteredStars.totalMatches.toLocaleString()})
                </button>
              )}
          </>
        )}

        {exploreCategory === 'messier' &&
          (filteredMessier.length === 0 ? (
            <div className={`py-8 text-center ${ui.textMuted}`}>
              일치하는 메시에 천체가 없습니다.
            </div>
          ) : (
            filteredMessier.map((dso) => {
              const isActive = selected?.kind === 'dso' && selected.data.id === dso.id;
              const hz = equatorialToHorizontal(dso.ra, dso.dec, lstDeg, observer.lat);
              const below = hz.altDeg < 0;
              const secDesignations = getSecondaryDesignations(dso.id, dso.altId);
              const dsoTitle = formatObjectDisplayName(dso.koName, dso.name, dso.id, nameLang);
              return (
                <button
                  key={dso.id}
                  type="button"
                  onClick={() => jumpToDso(dso)}
                  className={`w-full text-left px-2 py-2 border rounded-lg transition-colors cursor-pointer ${
                    isActive ? cardActiveCls : cardIdleCls
                  } ${below ? 'opacity-70' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span
                        className={`font-mono font-bold shrink-0 ${
                          below ? belowHorizonTextCls : ui.accentText
                        }`}
                      >
                        {dso.id}
                      </span>
                      <span
                        title={dsoTitle}
                        className={`font-semibold truncate tracking-[-0.04em] ${
                          below ? belowHorizonTextCls : ui.textPrimary
                        }`}
                      >
                        {dsoTitle}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums shrink-0 ${
                        below ? belowHorizonSubCls : ui.textMuted
                      }`}
                    >
                      {typeof dso.mag === 'number' && Number.isFinite(dso.mag) && dso.mag < 90
                        ? `${dso.mag.toFixed(1)}m`
                        : dso.type}
                    </span>
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                      below ? belowHorizonSubCls : ui.textMuted
                    }`}
                  >
                    {secDesignations.length > 0 ? `${secDesignations.join(' · ')} · ` : ''}
                    {dso.con} · {formatCompactRaDec(dso.ra, dso.dec)}
                  </div>
                </button>
              );
            })
          ))}

        {exploreCategory === 'caldwell' &&
          (filteredCaldwell.length === 0 ? (
            <div className={`py-8 text-center ${ui.textMuted}`}>
              일치하는 콜드웰 천체가 없습니다.
            </div>
          ) : (
            filteredCaldwell.map((entry) => {
              const isActive =
                selected?.kind === 'dso' &&
                (selected.data.id === entry.id || selected.data.altId === entry.caldwellId);
              const hz = equatorialToHorizontal(entry.ra, entry.dec, lstDeg, observer.lat);
              const below = hz.altDeg < 0;
              const secDesignations = getSecondaryDesignations(entry.caldwellId, entry.id);
              const entryTitle = formatObjectDisplayName(
                entry.koName,
                entry.name,
                formatCatalogCode(entry.id),
                nameLang
              );
              return (
                <button
                  key={entry.caldwellId}
                  type="button"
                  onClick={() => jumpToDso(entry)}
                  className={`w-full text-left px-2 py-2 border rounded-lg transition-colors cursor-pointer ${
                    isActive ? cardActiveCls : cardIdleCls
                  } ${below ? 'opacity-70' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span
                        className={`font-mono font-bold shrink-0 ${
                          below ? belowHorizonTextCls : ui.accentText
                        }`}
                      >
                        {entry.caldwellId}
                      </span>
                      <span
                        title={entryTitle}
                        className={`font-semibold truncate tracking-[-0.04em] ${
                          below ? belowHorizonTextCls : ui.textPrimary
                        }`}
                      >
                        {entryTitle}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums shrink-0 ${
                        below ? belowHorizonSubCls : ui.textMuted
                      }`}
                    >
                      {typeof entry.mag === 'number' && Number.isFinite(entry.mag) && entry.mag < 90
                        ? `${entry.mag.toFixed(1)}m`
                        : entry.type}
                    </span>
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                      below ? belowHorizonSubCls : ui.textMuted
                    }`}
                  >
                    {secDesignations.length > 0
                      ? secDesignations.join(' · ')
                      : formatCatalogCode(entry.id)}{' '}
                    · {entry.con} · {formatCompactRaDec(entry.ra, entry.dec)}
                  </div>
                </button>
              );
            })
          ))}

        {exploreCategory === 'ngcic' && (
          <>
            <div className={`flex items-center justify-between px-0.5 text-[9.5px] tracking-[-0.05em] ${ui.textMuted}`}>
              <span>
                {cleanQuery
                  ? `NGC/IC 검색 ${filteredNgcIc.totalMatches.toLocaleString()}건`
                  : `NGC/IC ${filteredNgcIc.totalMatches.toLocaleString()}개 · 밝기순`}
              </span>
              <span className="font-mono">
                {!catalogs.deepDsosLoaded
                  ? '심층 로딩...'
                  : filteredNgcIc.totalMatches > 100
                  ? '상위 100'
                  : ''}
              </span>
            </div>

            {filteredNgcIc.items.length === 0 ? (
              <div className={`py-8 text-center ${ui.textMuted}`}>
                일치하는 NGC/IC 천체가 없습니다.
              </div>
            ) : (
              filteredNgcIc.items.map((item) => {
                const { dso, displayId, crossId } = item;
                const isActive =
                  selected?.kind === 'dso' &&
                  (selected.data.id === dso.id ||
                    selected.data.id.replace(/\s+/g, '').toUpperCase() === item.key);
                const hz = equatorialToHorizontal(dso.ra, dso.dec, lstDeg, observer.lat);
                const below = hz.altDeg < 0;
                const ngcTitle = formatObjectDisplayName(
                  dso.koName,
                  dso.name,
                  crossId || dso.type,
                  nameLang
                );
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => jumpToDso(dso)}
                    className={`w-full text-left px-2 py-2 border rounded-lg transition-colors cursor-pointer ${
                      isActive ? cardActiveCls : cardIdleCls
                    } ${below ? 'opacity-70' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          className={`font-mono font-bold shrink-0 ${
                            below ? belowHorizonTextCls : ui.accentText
                          }`}
                        >
                          {displayId}
                        </span>
                        <span
                          title={ngcTitle}
                          className={`font-semibold truncate tracking-[-0.04em] ${
                            below ? belowHorizonTextCls : ui.textPrimary
                          }`}
                        >
                          {ngcTitle}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums shrink-0 ${
                          below ? belowHorizonSubCls : ui.textMuted
                        }`}
                      >
                        {dso.mag < 90 ? `${dso.mag.toFixed(1)}m` : dso.type}
                      </span>
                    </div>
                    <div
                      className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                        below ? belowHorizonSubCls : ui.textMuted
                      }`}
                    >
                      {crossId ? `${crossId} · ` : ''}
                      {dso.type} · {dso.con ? `${dso.con} · ` : ''}
                      {formatCompactRaDec(dso.ra, dso.dec)}
                    </div>
                  </button>
                );
              })
            )}
          </>
        )}

        {exploreCategory === 'solar' && solarGroupFilter === 'explore' && (
          <>
            {filteredSolarExploreTools.length === 0 ? (
              <div className={`py-8 text-center ${ui.textMuted}`}>
                일치하는 태양계 탐색 도구가 없습니다.
              </div>
            ) : (
              filteredSolarExploreTools.map((tool) => {
                const launchTool = () => {
                  onOpenSolarExploreTool?.(tool.id);
                  onAfterJump?.();
                };
                return (
                  <div
                    key={tool.id}
                    className={`w-full border rounded-lg transition-colors ${cardIdleCls}`}
                  >
                    <button
                      type="button"
                      onClick={launchTool}
                      className="w-full text-left px-2.5 py-2 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`font-mono font-bold shrink-0 text-[12px] leading-none ${ui.accentText}`}
                            aria-hidden="true"
                          >
                            {tool.symbol}
                          </span>
                          <span
                            title={tool.title}
                            className={`font-semibold truncate tracking-[-0.04em] ${ui.textPrimary}`}
                          >
                            {tool.title}
                          </span>
                        </div>
                        <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${ui.textMuted}`} />
                      </div>
                      <div
                        className={`mt-1 text-[10px] leading-snug tracking-[-0.04em] line-clamp-2 ${ui.textMuted}`}
                      >
                        {tool.subtitle}
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </>
        )}

        {exploreCategory === 'solar' && solarGroupFilter !== 'explore' && (
          <>
            {solarGroupFilter === 'asteroid' && (
              <div
                className={`mb-1.5 px-2 py-1.5 rounded-lg border flex items-center justify-between gap-1.5 text-[10px] ${
                  theme === 'white'
                    ? 'bg-slate-50 border-slate-200 text-slate-600'
                    : theme === 'red'
                    ? 'bg-[#1a0505] border-red-950/70 text-red-400/90'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300'
                }`}
              >
                <span className="font-mono tabular-nums truncate">
                  표시 {asteroidFilterCounts.visible}/{asteroidFilterCounts.total} · ≤
                  {(layers.asteroidMaxMag ?? 15.0).toFixed(1)}m
                  {layers.asteroidHideBelowHorizon ? ' · 지평선 위' : ''}
                </span>
                {onOpenCometFilterSettings && (
                  <button
                    type="button"
                    onClick={onOpenCometFilterSettings}
                    className={`shrink-0 px-1.5 py-0.5 rounded border text-[9.5px] font-medium transition-colors cursor-pointer ${
                      theme === 'white'
                        ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        : theme === 'red'
                        ? 'bg-[#250707] border-red-900/70 text-red-300 hover:bg-[#350a0a]'
                        : 'bg-slate-800/80 border-slate-700 text-cyan-300 hover:bg-slate-700/80'
                    }`}
                  >
                    필터 설정
                  </button>
                )}
              </div>
            )}

            {solarGroupFilter === 'comet' && (
              <div
                className={`mb-1.5 px-2 py-1.5 rounded-lg border flex items-center justify-between gap-1.5 text-[10px] ${
                  theme === 'white'
                    ? 'bg-slate-50 border-slate-200 text-slate-600'
                    : theme === 'red'
                    ? 'bg-[#1a0505] border-red-950/70 text-red-400/90'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300'
                }`}
              >
                <span className="font-mono tabular-nums truncate">
                  표시 {cometFilterCounts.visible}/{cometFilterCounts.total} · ≤
                  {(layers.cometMaxMag ?? 15.0).toFixed(1)}m
                  {layers.cometHideBelowHorizon ? ' · 지평선 위' : ''}
                </span>
                {onOpenCometFilterSettings && (
                  <button
                    type="button"
                    onClick={onOpenCometFilterSettings}
                    className={`shrink-0 px-1.5 py-0.5 rounded border text-[9.5px] font-medium transition-colors cursor-pointer ${
                      theme === 'white'
                        ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        : theme === 'red'
                        ? 'bg-[#250707] border-red-900/70 text-red-300 hover:bg-[#350a0a]'
                        : 'bg-slate-800/80 border-slate-700 text-cyan-300 hover:bg-slate-700/80'
                    }`}
                  >
                    필터 설정
                  </button>
                )}
              </div>
            )}

            {filteredSolar.length === 0 ? (
              <div className={`py-8 text-center space-y-2 ${ui.textMuted}`}>
                <div>
                  {solarGroupFilter === 'comet'
                    ? '현재 필터 조건에 해당하는 혜성이 없습니다.'
                    : solarGroupFilter === 'asteroid'
                    ? '현재 필터 조건에 해당하는 소행성이 없습니다.'
                    : '일치하는 태양계 천체가 없습니다.'}
                </div>
                {solarGroupFilter === 'asteroid' && asteroidFilterCounts.total > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeLayers((p) => ({
                        ...p,
                        asteroidMaxMag: 18.0,
                        asteroidHideBelowHorizon: false,
                        asteroidHideNearSun: false,
                      }))
                    }
                    className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[10.5px] font-medium transition-colors cursor-pointer ${
                      theme === 'white'
                        ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        : theme === 'red'
                        ? 'bg-[#250707] border-red-900/70 text-red-300 hover:bg-[#350a0a]'
                        : 'bg-slate-800/90 border-slate-700 text-cyan-300 hover:bg-slate-700'
                    }`}
                  >
                    소행성 필터 모두 해제 (전체 보기)
                  </button>
                )}
                {solarGroupFilter === 'comet' && cometFilterCounts.total > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeLayers((p) => ({
                        ...p,
                        cometObservableOnly: false,
                        cometMaxMag: 18.0,
                        cometHideBelowHorizon: false,
                        cometHideNearSun: false,
                      }))
                    }
                    className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[10.5px] font-medium transition-colors cursor-pointer ${
                      theme === 'white'
                        ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        : theme === 'red'
                        ? 'bg-[#250707] border-red-900/70 text-red-300 hover:bg-[#350a0a]'
                        : 'bg-slate-800/90 border-slate-700 text-cyan-300 hover:bg-slate-700'
                    }`}
                  >
                    혜성 필터 모두 해제 (전체 보기)
                  </button>
                )}
              </div>
            ) : (
              filteredSolar.map((body) => {
                const isActive = selected?.kind === 'planet' && selected.data.id === body.id;
                const isNestedMoon =
                  solarGroupFilter === 'all' && body.group === 'moon' && body.id !== 'Moon';
                const hz = equatorialToHorizontal(body.ra, body.dec, lstDeg, observer.lat);
                const below = hz.altDeg < 0;
                const nearSunWarn = isCometNearSunWarning(body);
                return (
                  <div key={body.id} className={isNestedMoon ? 'pl-3' : undefined}>
                    <button
                      type="button"
                      onClick={() => jumpToPlanet(body)}
                      className={`w-full text-left px-2 border rounded-lg transition-colors cursor-pointer ${
                        isNestedMoon ? 'py-1.5' : 'py-2'
                      } ${isActive ? cardActiveCls : cardIdleCls} ${below ? 'opacity-70' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          {isNestedMoon && (
                            <span
                              aria-hidden="true"
                              className={`font-mono text-[10px] shrink-0 ${
                                below ? belowHorizonSubCls : ui.textMuted
                              }`}
                            >
                              └
                            </span>
                          )}
                          <span
                            className={`font-mono font-bold shrink-0 ${
                              below ? belowHorizonTextCls : ui.accentText
                            }`}
                          >
                            {body.symbol}
                          </span>
                          <span
                            title={formatObjectDisplayName(body.koName, body.name, body.id, nameLang)}
                            className={`font-semibold truncate tracking-[-0.04em] ${
                              below ? belowHorizonTextCls : ui.textPrimary
                            }`}
                          >
                            {formatObjectDisplayName(body.koName, body.name, body.id, nameLang)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {nearSunWarn && (
                            <span
                              title={`태양 이각 ${body.elongationDeg.toFixed(1)}° (태양 근접 주의)`}
                              className={`px-1 py-0.5 rounded text-[9px] font-medium leading-none ${
                                theme === 'white'
                                  ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                  : theme === 'red'
                                  ? 'bg-red-950/90 text-red-300 border border-red-800/80'
                                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              }`}
                            >
                              태양근접
                            </span>
                          )}
                          <span
                            className={`font-mono text-[10px] tracking-[-0.04em] tabular-nums ${
                              below ? belowHorizonSubCls : ui.textMuted
                            }`}
                          >
                            {body.mag.toFixed(1)}m
                          </span>
                        </div>
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                          below ? belowHorizonSubCls : ui.textMuted
                        }`}
                      >
                        {body.category} · 고도 {hz.altDeg.toFixed(1)}° ·{' '}
                        {formatCompactRaDec(body.ra, body.dec)}
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </>
        )}

        {exploreCategory === 'constellation' &&
          (filteredConstellations.length === 0 ? (
            <div className={`py-8 text-center ${ui.textMuted}`}>일치하는 별자리가 없습니다.</div>
          ) : (
            filteredConstellations.map((con) => {
              const isActive = activeConAbbr === con.abbr;
              const hz = equatorialToHorizontal(con.ra, con.dec, lstDeg, observer.lat);
              const below = hz.altDeg < 0;
              return (
                <button
                  key={con.abbr}
                  type="button"
                  onClick={() => jumpToConstellation(con)}
                  className={`w-full text-left px-2 py-2 border rounded-lg transition-colors cursor-pointer ${
                    isActive ? cardActiveCls : cardIdleCls
                  } ${below ? 'opacity-70' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span
                        className={`font-mono font-bold shrink-0 ${
                          below ? belowHorizonTextCls : ui.accentText
                        }`}
                      >
                        {con.abbr}
                      </span>
                      <span
                        title={formatObjectDisplayName(con.koName, con.name, con.abbr, nameLang)}
                        className={`font-semibold truncate tracking-[-0.04em] ${
                          below ? belowHorizonTextCls : ui.textPrimary
                        }`}
                      >
                        {formatObjectDisplayName(con.koName, con.name, con.abbr, nameLang)}
                      </span>
                    </div>
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-[10px] tracking-[-0.05em] tabular-nums truncate ${
                      below ? belowHorizonSubCls : ui.textMuted
                    }`}
                  >
                    IAU 별자리 · {formatCompactRaDec(con.ra, con.dec)}
                  </div>
                </button>
              );
            })
          ))}
      </div>
    </div>
  );
};
