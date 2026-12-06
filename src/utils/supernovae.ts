import {
  Constellation,
  DeepSkyObject,
  Star,
  SupernovaMeta,
} from '../types/astronomy';
import { angularDistanceDeg } from './astronomy';
import { normalizeCatalogToken } from './catalogNames';

export interface SupernovaApiRecord {
  snId: string;
  displayName: string;
  mag: number;
  snType: string;
  raDeg: number;
  decDeg: number;
  hostGalaxy: string;
  discoveryDate?: string;
  lastObsDate?: string;
  discoverer?: string;
  offsetText?: string;
  redshift?: string;
  aliases?: string[];
  isActiveBright: boolean;
  isStaleOverMonth: boolean;
  tnsUrl?: string;
  rochesterUrl?: string;
  subPageUrl?: string;
}

export interface SupernovaSyncMeta {
  sourceLabel: string;
  sourceUrl: string;
  updatedAt: number;
  activeBrightCount: number;
  totalCount: number;
}

export type SupernovaAutoRefreshInterval = '6h' | '1d' | '3d' | '7d';

export interface SupernovaAutoRefreshConfig {
  enabled: boolean;
  interval: SupernovaAutoRefreshInterval;
}

export const SUPERNOVA_AUTO_REFRESH_OPTIONS: {
  id: SupernovaAutoRefreshInterval;
  label: string;
  ms: number;
}[] = [
  { id: '6h', label: '6시간', ms: 6 * 60 * 60 * 1000 },
  { id: '1d', label: '매일', ms: 24 * 60 * 60 * 1000 },
  { id: '3d', label: '3일', ms: 3 * 24 * 60 * 60 * 1000 },
  { id: '7d', label: '7일', ms: 7 * 24 * 60 * 60 * 1000 },
];

const SUPERNOVA_STORAGE_KEY = 'noxchart_supernovae_v1';
const SUPERNOVA_AUTO_REFRESH_KEY = 'noxchart_supernovae_auto_refresh_v1';

interface StoredSupernovaBundle {
  meta: SupernovaSyncMeta;
  supernovae: SupernovaApiRecord[];
}

const listeners = new Set<() => void>();
let memoryRecords: SupernovaApiRecord[] = [];
let memoryMeta: SupernovaSyncMeta | null = null;
let loadedFromStorage = false;
let inFlightSync: Promise<SupernovaSyncMeta> | null = null;

function notifySupernovaListeners(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  }
}

function isSafeHttpsUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return undefined;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'www.rochesterastronomy.org' ||
      host === 'rochesterastronomy.org' ||
      host === 'www.physics.purdue.edu' ||
      host === 'www.wis-tns.org'
    ) {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function sanitizeRecords(raw: unknown): SupernovaApiRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: SupernovaApiRecord[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const snId = typeof r.snId === 'string' ? r.snId.trim().slice(0, 32) : '';
    const raDeg = Number(r.raDeg);
    const decDeg = Number(r.decDeg);
    const mag = Number(r.mag);
    if (
      !snId ||
      seen.has(snId.toLowerCase()) ||
      !Number.isFinite(raDeg) ||
      !Number.isFinite(decDeg) ||
      !Number.isFinite(mag) ||
      decDeg < -90 ||
      decDeg > 90
    ) {
      continue;
    }
    seen.add(snId.toLowerCase());
    const displayName =
      typeof r.displayName === 'string' && r.displayName.trim()
        ? r.displayName.trim().slice(0, 48)
        : `SN ${snId}`;
    const snType =
      typeof r.snType === 'string' && r.snType.trim()
        ? r.snType.trim().slice(0, 24)
        : 'unk';
    const hostGalaxy =
      typeof r.hostGalaxy === 'string' && r.hostGalaxy.trim()
        ? r.hostGalaxy.trim().slice(0, 64)
        : 'none';
    const aliases = Array.isArray(r.aliases)
      ? r.aliases
          .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
          .map((a) => a.trim().slice(0, 40))
          .slice(0, 6)
      : undefined;

    out.push({
      snId,
      displayName,
      mag,
      snType,
      raDeg: ((raDeg % 360) + 360) % 360,
      decDeg,
      hostGalaxy,
      discoveryDate:
        typeof r.discoveryDate === 'string' ? r.discoveryDate.trim().slice(0, 20) : undefined,
      lastObsDate:
        typeof r.lastObsDate === 'string' ? r.lastObsDate.trim().slice(0, 20) : undefined,
      discoverer:
        typeof r.discoverer === 'string' ? r.discoverer.trim().slice(0, 64) : undefined,
      offsetText:
        typeof r.offsetText === 'string' ? r.offsetText.trim().slice(0, 80) : undefined,
      redshift:
        typeof r.redshift === 'string' ? r.redshift.trim().slice(0, 16) : undefined,
      aliases: aliases && aliases.length > 0 ? aliases : undefined,
      isActiveBright: Boolean(r.isActiveBright),
      isStaleOverMonth: Boolean(r.isStaleOverMonth),
      tnsUrl: isSafeHttpsUrl(typeof r.tnsUrl === 'string' ? r.tnsUrl : undefined),
      rochesterUrl: isSafeHttpsUrl(
        typeof r.rochesterUrl === 'string' ? r.rochesterUrl : undefined
      ),
      subPageUrl: isSafeHttpsUrl(typeof r.subPageUrl === 'string' ? r.subPageUrl : undefined),
    });
  }
  return out;
}

function ensureLoaded(): void {
  if (loadedFromStorage) return;
  loadedFromStorage = true;
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(SUPERNOVA_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<StoredSupernovaBundle>;
    const records = sanitizeRecords(parsed.supernovae);
    if (records.length > 0 && parsed.meta && typeof parsed.meta.updatedAt === 'number') {
      memoryRecords = records;
      memoryMeta = {
        sourceLabel:
          typeof parsed.meta.sourceLabel === 'string'
            ? parsed.meta.sourceLabel
            : 'Latest Supernovae (Rochester Astronomy)',
        sourceUrl:
          isSafeHttpsUrl(parsed.meta.sourceUrl) ??
          'https://www.rochesterastronomy.org/supernova.html',
        updatedAt: parsed.meta.updatedAt,
        activeBrightCount:
          typeof parsed.meta.activeBrightCount === 'number'
            ? parsed.meta.activeBrightCount
            : records.filter((x) => x.isActiveBright).length,
        totalCount: records.length,
      };
    }
  } catch {
    // Ignore storage read error
  }
}

export function subscribeSupernovae(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getStoredSupernovae(): SupernovaApiRecord[] {
  ensureLoaded();
  return memoryRecords;
}

export function getSupernovaSyncMeta(): SupernovaSyncMeta | null {
  ensureLoaded();
  return memoryMeta;
}

export function clearStoredSupernovae(): void {
  ensureLoaded();
  memoryRecords = [];
  memoryMeta = null;
  try {
    window.localStorage.removeItem(SUPERNOVA_STORAGE_KEY);
  } catch {
    // Ignore
  }
  notifySupernovaListeners();
}

export function getSupernovaAutoRefresh(): SupernovaAutoRefreshConfig {
  if (typeof window === 'undefined') {
    return { enabled: true, interval: '1d' };
  }
  try {
    const raw = window.localStorage.getItem(SUPERNOVA_AUTO_REFRESH_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SupernovaAutoRefreshConfig>;
      const validInterval = SUPERNOVA_AUTO_REFRESH_OPTIONS.some(
        (o) => o.id === parsed.interval
      )
        ? (parsed.interval as SupernovaAutoRefreshInterval)
        : '1d';
      return {
        enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
        interval: validInterval,
      };
    }
  } catch {
    // Ignore
  }
  return { enabled: true, interval: '1d' };
}

export function setSupernovaAutoRefresh(
  patch: Partial<SupernovaAutoRefreshConfig>
): SupernovaAutoRefreshConfig {
  const current = getSupernovaAutoRefresh();
  const next: SupernovaAutoRefreshConfig = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    interval: patch.interval ?? current.interval,
  };
  try {
    window.localStorage.setItem(SUPERNOVA_AUTO_REFRESH_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function isSupernovaAutoRefreshDue(): boolean {
  const cfg = getSupernovaAutoRefresh();
  if (!cfg.enabled) return false;
  const meta = getSupernovaSyncMeta();
  if (!meta) return true;
  const opt =
    SUPERNOVA_AUTO_REFRESH_OPTIONS.find((o) => o.id === cfg.interval) ??
    SUPERNOVA_AUTO_REFRESH_OPTIONS[1];
  return Date.now() - meta.updatedAt >= opt.ms;
}

export async function syncSupernovae(force = false): Promise<SupernovaSyncMeta> {
  ensureLoaded();
  if (inFlightSync) return inFlightSync;

  const task = (async () => {
    const resp = await fetch(`/api/supernovae/latest${force ? '?refresh=1' : ''}`, {
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) {
      let msg = 'Rochester Astronomy 초신성 데이터를 불러오지 못했습니다.';
      try {
        const errJson = (await resp.json()) as { error?: string };
        if (errJson?.error) msg = errJson.error;
      } catch {
        // Ignore
      }
      throw new Error(msg);
    }

    const data = (await resp.json()) as {
      source?: string;
      sourceUrl?: string;
      fetchedAt?: number;
      activeBrightCount?: number;
      supernovae?: unknown;
    };

    const records = sanitizeRecords(data.supernovae);
    if (records.length === 0) {
      throw new Error('관측 가능한 최신 초신성 목록을 찾지 못했습니다.');
    }

    const meta: SupernovaSyncMeta = {
      sourceLabel:
        typeof data.source === 'string' && data.source.trim()
          ? data.source.trim()
          : 'Latest Supernovae (Rochester Astronomy)',
      sourceUrl:
        isSafeHttpsUrl(data.sourceUrl) ??
        'https://www.rochesterastronomy.org/supernova.html',
      updatedAt: typeof data.fetchedAt === 'number' ? data.fetchedAt : Date.now(),
      activeBrightCount:
        typeof data.activeBrightCount === 'number'
          ? data.activeBrightCount
          : records.filter((x) => x.isActiveBright).length,
      totalCount: records.length,
    };

    memoryRecords = records;
    memoryMeta = meta;

    try {
      const bundle: StoredSupernovaBundle = { meta, supernovae: records };
      window.localStorage.setItem(SUPERNOVA_STORAGE_KEY, JSON.stringify(bundle));
    } catch {
      // Ignore storage quota errors
    }

    notifySupernovaListeners();
    return meta;
  })();

  inFlightSync = task;
  try {
    return await task;
  } finally {
    inFlightSync = null;
  }
}

function resolveConstellationAbbr(
  raDeg: number,
  decDeg: number,
  brightStars: Star[],
  dsos: DeepSkyObject[],
  constellations: Constellation[]
): string {
  let nearestCon = '';
  let nearestDist = 18;
  for (const st of brightStars) {
    if (!st.con) continue;
    const d = angularDistanceDeg(raDeg, decDeg, st.ra, st.dec);
    if (d < nearestDist) {
      nearestDist = d;
      nearestCon = st.con;
    }
  }
  for (const dso of dsos) {
    if (!dso.con) continue;
    const d = angularDistanceDeg(raDeg, decDeg, dso.ra, dso.dec);
    if (d < nearestDist) {
      nearestDist = d;
      nearestCon = dso.con;
    }
  }
  if (nearestCon) return nearestCon;

  let fallbackAbbr = '';
  let fallbackDist = Infinity;
  for (const c of constellations) {
    const d = angularDistanceDeg(raDeg, decDeg, c.ra, c.dec);
    if (d < fallbackDist) {
      fallbackDist = d;
      fallbackAbbr = c.abbr;
    }
  }
  return fallbackAbbr;
}

/**
 * Enriches stored Rochester Astronomy supernova records into Star entries
 * with matched host galaxy DSO references and IAU constellation abbreviations.
 */
export function buildSupernovaStars(
  records: SupernovaApiRecord[],
  brightStars: Star[],
  dsos: DeepSkyObject[],
  constellations: Constellation[]
): Star[] {
  if (records.length === 0) return [];

  const dsoByNormId = new Map<string, DeepSkyObject>();
  for (const dso of dsos) {
    const idNorm = normalizeCatalogToken(dso.id);
    if (idNorm && !dsoByNormId.has(idNorm)) dsoByNormId.set(idNorm, dso);
    if (dso.altId) {
      const altNorm = normalizeCatalogToken(dso.altId);
      if (altNorm && !dsoByNormId.has(altNorm)) dsoByNormId.set(altNorm, dso);
    }
  }

  return records.map((rec) => {
    const hostClean = rec.hostGalaxy.trim();
    const hasNamedHost =
      hostClean.length > 0 &&
      hostClean.toLowerCase() !== 'none' &&
      hostClean.toLowerCase() !== 'anonymous' &&
      hostClean.toLowerCase() !== 'anonymous galaxy';

    let matchedDso: DeepSkyObject | undefined;
    if (hasNamedHost) {
      const normHost = normalizeCatalogToken(hostClean);
      matchedDso = dsoByNormId.get(normHost);
    }
    // Also fallback to very close catalog galaxy within 6 arcminutes
    if (!matchedDso) {
      let bestDist = 0.1; // 6 arcmin
      for (const dso of dsos) {
        if (dso.type !== 'GX') continue;
        const d = angularDistanceDeg(rec.raDeg, rec.decDeg, dso.ra, dso.dec);
        if (d < bestDist) {
          bestDist = d;
          matchedDso = dso;
        }
      }
    }

    const con =
      matchedDso?.con ||
      resolveConstellationAbbr(rec.raDeg, rec.decDeg, brightStars, dsos, constellations);

    const meta: SupernovaMeta = {
      snId: rec.snId,
      displayName: rec.displayName,
      snType: rec.snType,
      hostGalaxy: hasNamedHost ? hostClean : matchedDso ? matchedDso.id : hostClean,
      hostDsoId: matchedDso?.id,
      hostDsoName: matchedDso ? matchedDso.koName || matchedDso.name || matchedDso.id : undefined,
      discoveryDate: rec.discoveryDate,
      lastObsDate: rec.lastObsDate,
      discoverer: rec.discoverer,
      offsetText: rec.offsetText,
      redshift: rec.redshift,
      aliases: rec.aliases,
      isActiveBright: rec.isActiveBright,
      isStaleOverMonth: rec.isStaleOverMonth,
      tnsUrl: rec.tnsUrl,
      rochesterUrl: rec.rochesterUrl,
      subPageUrl: rec.subPageUrl,
    };

    const star: Star = {
      id: `SN:${rec.snId}`,
      ra: rec.raDeg,
      dec: rec.decDeg,
      mag: rec.mag,
      bv: 0.05,
      name: rec.displayName,
      koName: rec.displayName,
      con,
      supernova: meta,
    };

    return star;
  });
}

export interface SupernovaDetailObservation {
  observer: string;
  date: string;
  timestampMs: number;
  mag: number | null;
  filter: string;
  comments: string;
  imageUrl?: string;
}

export interface SupernovaDetailLink {
  source?: string;
  label: string;
  url: string;
}

export interface SupernovaDetails {
  snId: string;
  hasSubPage: boolean;
  subPageUrl?: string;
  fetchedAt: number;
  title?: string;
  summaryText?: string;
  thumbnailUrl?: string;
  summary: {
    totalObservations: number;
    photometryCount: number;
    peakMag: number | null;
    peakDate: string | null;
    latestMag: number | null;
    latestDate: string | null;
    latestFilter: string | null;
    firstObsDate: string | null;
    lastObsDate: string | null;
  };
  lightcurve: {
    t: number;
    m: number;
    type: 'V' | 'C';
    filter: string;
  }[];
  recentObservations: SupernovaDetailObservation[];
  references: SupernovaDetailLink[];
  spectraLinks: SupernovaDetailLink[];
}

const SUPERNOVA_DETAIL_CLIENT_CACHE = new Map<string, { at: number; data: SupernovaDetails }>();
const SUPERNOVA_DETAIL_CLIENT_TTL_MS = 20 * 60 * 1000;

function isSafeExternalLink(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export async function fetchSupernovaDetails(
  snId: string,
  subPageUrl?: string,
  force = false
): Promise<SupernovaDetails> {
  const cleanId = snId.trim();
  const relMatch = subPageUrl?.match(/(sn\d{4}\/[A-Za-z0-9_.\-]+\.html)$/i);
  const subPageParam = relMatch ? relMatch[1] : '';
  const key = `${cleanId.toLowerCase()}|${subPageParam}`;

  const cached = SUPERNOVA_DETAIL_CLIENT_CACHE.get(key);
  if (!force && cached && Date.now() - cached.at < SUPERNOVA_DETAIL_CLIENT_TTL_MS) {
    return cached.data;
  }

  const params = new URLSearchParams({ snId: cleanId });
  if (subPageParam) params.set('subPage', subPageParam);
  if (force) params.set('refresh', '1');

  const resp = await fetch(`/api/supernovae/detail?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) {
    let msg = '초신성 상세 관측 정보를 불러오지 못했습니다.';
    try {
      const err = (await resp.json()) as { error?: string };
      if (err?.error) msg = err.error;
    } catch {
      // Ignore
    }
    throw new Error(msg);
  }

  const raw = (await resp.json()) as Partial<SupernovaDetails>;
  const data: SupernovaDetails = {
    snId: typeof raw.snId === 'string' ? raw.snId : cleanId,
    hasSubPage: Boolean(raw.hasSubPage),
    subPageUrl: isSafeHttpsUrl(raw.subPageUrl),
    fetchedAt: typeof raw.fetchedAt === 'number' ? raw.fetchedAt : Date.now(),
    title: typeof raw.title === 'string' ? raw.title : undefined,
    summaryText: typeof raw.summaryText === 'string' ? raw.summaryText : undefined,
    thumbnailUrl: isSafeHttpsUrl(raw.thumbnailUrl),
    summary: {
      totalObservations: Number(raw.summary?.totalObservations) || 0,
      photometryCount: Number(raw.summary?.photometryCount) || 0,
      peakMag: typeof raw.summary?.peakMag === 'number' ? raw.summary.peakMag : null,
      peakDate: typeof raw.summary?.peakDate === 'string' ? raw.summary.peakDate : null,
      latestMag: typeof raw.summary?.latestMag === 'number' ? raw.summary.latestMag : null,
      latestDate: typeof raw.summary?.latestDate === 'string' ? raw.summary.latestDate : null,
      latestFilter: typeof raw.summary?.latestFilter === 'string' ? raw.summary.latestFilter : null,
      firstObsDate: typeof raw.summary?.firstObsDate === 'string' ? raw.summary.firstObsDate : null,
      lastObsDate: typeof raw.summary?.lastObsDate === 'string' ? raw.summary.lastObsDate : null,
    },
    lightcurve: Array.isArray(raw.lightcurve)
      ? raw.lightcurve
          .filter(
            (p) =>
              p &&
              typeof p.t === 'number' &&
              Number.isFinite(p.t) &&
              typeof p.m === 'number' &&
              Number.isFinite(p.m)
          )
          .map((p) => ({
            t: p.t,
            m: p.m,
            type: p.type === 'V' ? 'V' : 'C',
            filter: typeof p.filter === 'string' ? p.filter : '',
          }))
      : [],
    recentObservations: Array.isArray(raw.recentObservations)
      ? raw.recentObservations
          .filter((o) => o && typeof o.date === 'string' && typeof o.observer === 'string')
          .map((o) => ({
            observer: o.observer,
            date: o.date,
            timestampMs: Number(o.timestampMs) || 0,
            mag: typeof o.mag === 'number' && Number.isFinite(o.mag) ? o.mag : null,
            filter: typeof o.filter === 'string' ? o.filter : '',
            comments: typeof o.comments === 'string' ? o.comments : '',
            imageUrl: isSafeExternalLink(o.imageUrl),
          }))
      : [],
    references: Array.isArray(raw.references)
      ? raw.references
          .map((r): SupernovaDetailLink | null => {
            const url = isSafeExternalLink(r?.url);
            if (!url || !r?.label) return null;
            return {
              source: typeof r.source === 'string' ? r.source : undefined,
              label: String(r.label),
              url,
            };
          })
          .filter((x): x is SupernovaDetailLink => x !== null)
      : [],
    spectraLinks: Array.isArray(raw.spectraLinks)
      ? raw.spectraLinks
          .map((r): SupernovaDetailLink | null => {
            const url = isSafeExternalLink(r?.url);
            if (!url || !r?.label) return null;
            return {
              label: String(r.label),
              url,
            };
          })
          .filter((x): x is SupernovaDetailLink => x !== null)
      : [],
  };

  SUPERNOVA_DETAIL_CLIENT_CACHE.set(key, { at: Date.now(), data });
  return data;
}

export function getSupernovaTypeDescriptionKo(snType?: string): {
  short: string;
  detail: string;
} {
  const t = (snType || '').trim();
  const up = t.toUpperCase();
  if (!t || up === 'UNK' || up === 'UNKNOWN') {
    return {
      short: '분광 미분류',
      detail: '아직 분광 관측을 통한 초신성 유형 확정이 등록되지 않은 천체(AT/후보)입니다.',
    };
  }
  if (up.startsWith('IA-CSM')) {
    return {
      short: 'Ia-CSM (성주위물질 상호작용)',
      detail: '백색왜성 열핵 폭발(Type Ia)이 주변 밀집 성주위물질(CSM)과 상호작용하며 강한 수소 방출선을 보이는 희귀 유형입니다.',
    };
  }
  if (up.startsWith('IA')) {
    return {
      short: '백색왜성 열핵 폭발형',
      detail: '쌍성계의 탄소-산소 백색왜성이 찬드라세카르 한계에 도달해 열핵 폭발을 일으키는 표준 촉광 초신성입니다.',
    };
  }
  if (up.startsWith('IIN')) {
    return {
      short: '좁은 방출선 중심핵 붕괴형',
      detail: '대질량별의 중심핵 붕괴 폭발이 폭발 전 방출된 밀집 성주위 가스와 충돌해 좁은 수소 방출선을 보입니다.',
    };
  }
  if (up.startsWith('IIP')) {
    return {
      short: '고원형(II-P) 중심핵 붕괴',
      detail: '두꺼운 수소 외피를 유지한 적색초거성이 폭발해 수개월간 광도가 일정하게 유지되는 고원(Plateau) 구간을 보입니다.',
    };
  }
  if (up.startsWith('IIB')) {
    return {
      short: '전이형(IIb) 중심핵 붕괴',
      detail: '초기에는 수소선이 보이다가 점차 헬륨선 위주(Type Ib)로 변하는 얇은 수소 외피 중심핵 붕괴 초신성입니다.',
    };
  }
  if (up.startsWith('II')) {
    return {
      short: '수소선 중심핵 붕괴형',
      detail: '태양 질량 8배 이상 대질량별의 중심핵이 붕괴하며 폭발하는 초신성으로 스펙트럼에 수소선이 관측됩니다.',
    };
  }
  if (up.startsWith('IB') || up.startsWith('IC')) {
    return {
      short: '외피 상실 중심핵 붕괴형',
      detail: '항성풍이나 쌍성 상호작용으로 수소 외피를 잃은 대질량별(울프-레이에별 등)의 중심핵 붕괴 폭발입니다.',
    };
  }
  if (up.includes('CV') || up.includes('NOVA') || up.includes('LBV')) {
    return {
      short: '격변변광·신성/유사초신성',
      detail: '초신성 서베이에서 포착된 신성(Nova), 격변변광성(CV) 또는 밝은 청색 변광성(LBV) 폭발 현상입니다.',
    };
  }
  return {
    short: `Type ${t}`,
    detail: `분광 관측으로 Type ${t}로 분류된 초신성/과도천체입니다.`,
  };
}

export function formatSupernovaDistanceFromZ(redshift?: string): {
  mlyText: string;
  mpcText: string;
} | null {
  if (!redshift) return null;
  const z = Number.parseFloat(redshift);
  if (!Number.isFinite(z) || z <= 0 || z > 5) return null;
  // Low-z Hubble approximation (H0 = 70 km/s/Mpc, c = 299792.458 km/s)
  const dMpc = (299792.458 * z) / 70;
  const dMly = dMpc * 3.26156;
  const mpcText = dMpc >= 100 ? `${Math.round(dMpc)} Mpc` : `${dMpc.toFixed(1)} Mpc`;
  const mlyText =
    dMly >= 100
      ? `약 ${(dMly / 100).toFixed(2)}억 광년`
      : dMly >= 10
      ? `약 ${dMly.toFixed(0)}백만 광년`
      : `약 ${dMly.toFixed(1)}백만 광년`;
  return { mlyText, mpcText };
}

