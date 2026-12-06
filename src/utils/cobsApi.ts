export interface CobsObservationRecord {
  obsDate: string;
  type: string; // 'V' visual, 'C' CCD/CMOS
  magnitude: number | null;
  comaArcmin: number | null;
  dc: string | null;
  tailLength: number | null;
  tailUnit: string | null;
  tailPa: number | null;
  methodKey: string | null;
  methodName: string | null;
  instrumentApertureCm: number | null;
  instrumentType: string | null;
  observer: string;
  country: string | null;
  location: string | null;
}

export interface CobsLightcurvePoint {
  t: number; // UTC ms timestamp
  m: number; // observed total magnitude
  type: 'V' | 'C'; // 'V' visual, 'C' CCD/CMOS
}

export interface CobsCometDetails {
  found: boolean;
  des: string;
  object: {
    id: number | null;
    type: string | null;
    name: string;
    fullname: string;
    mpcName: string;
    currentMag: number | null;
    perihelionDate: string | null;
    perihelionMag: number | null;
    peakMag: number | null;
    peakMagDate: string | null;
    isObserved: boolean;
    isActive: boolean;
    aliases: string[];
  };
  orbit: {
    e: number | null;
    a: number | null;
    q: number | null;
    ad: number | null;
    i: number | null;
    om: number | null;
    w: number | null;
    tpCd: string | null;
    periodYears: number | null;
    epoch: string | null;
    reference: string | null;
  } | null;
  physPar: {
    H0: number | null;
    n: number | null;
    source: string | null;
  } | null;
  summary: {
    totalObservations: number;
    latestObsDate: string | null;
    medianRecentMag: number | null;
    latestVisualMag: number | null;
    latestVisualDate: string | null;
    latestCcdMag: number | null;
    latestCcdDate: string | null;
    latestComaArcmin: number | null;
    latestDc: string | null;
    latestTailLength: number | null;
    latestTailUnit: string | null;
    latestTailPa: number | null;
  };
  lightcurve?: CobsLightcurvePoint[];
  recentObservations: CobsObservationRecord[];
  cobsUrl: string;
  fetchedAt: number;
}

const CLIENT_CACHE = new Map<string, { at: number; data: CobsCometDetails | null }>();
const CLIENT_CACHE_TTL_MS = 1000 * 60 * 15; // 15 minutes

export async function fetchCobsCometDetails(
  cometDesignation: string,
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<{ data: CobsCometDetails | null; error?: string }> {
  const key = cometDesignation.trim().toUpperCase();
  if (!key) return { data: null, error: '혜성 식별자가 비어 있습니다.' };

  if (!options?.force) {
    const cached = CLIENT_CACHE.get(key);
    if (cached && Date.now() - cached.at < CLIENT_CACHE_TTL_MS) {
      return { data: cached.data };
    }
  }

  try {
    const res = await fetch(
      `/api/cobs/comet?des=${encodeURIComponent(cometDesignation.trim())}`,
      {
        signal: options?.signal,
        headers: { Accept: 'application/json' },
      }
    );
    if (res.status === 404) {
      CLIENT_CACHE.set(key, { at: Date.now(), data: null });
      return { data: null };
    }
    if (!res.ok) {
      return { data: null, error: 'COBS 서버 응답 지연' };
    }
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { data: null, error: 'COBS API를 사용할 수 없는 환경입니다.' };
    }
    const json = (await res.json()) as CobsCometDetails;
    if (!json || !json.found) {
      CLIENT_CACHE.set(key, { at: Date.now(), data: null });
      return { data: null };
    }
    CLIENT_CACHE.set(key, { at: Date.now(), data: json });
    return { data: json };
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      return { data: null };
    }
    return { data: null, error: 'COBS 데이터베이스에 연결할 수 없습니다.' };
  }
}

export function formatCobsShortDate(raw: string | null | undefined): string {
  if (!raw) return '';
  const m = raw.match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : raw.slice(0, 10);
}

export function formatCobsTailUnit(unit: string | null | undefined): string {
  if (!unit) return '°';
  const u = unit.toLowerCase();
  if (u === 'm' || u === 'arcmin' || u === "'") return '′';
  if (u === 's' || u === 'arcsec' || u === '"') return '″';
  if (u === 'd' || u === 'deg' || u === '°') return '°';
  return unit;
}
