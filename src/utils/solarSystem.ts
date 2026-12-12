import { LayerSettings, SelectedItem, SolarSystemBody, SolarSystemGroup } from '../types/astronomy';
import { DEG2RAD, RAD2DEG, getLSTDeg, precessDateToJ2000 } from './astronomy';
import {
  deleteUnifiedSubfolderFile,
  readUnifiedSubfolderJson,
  registerUnifiedFolderSyncCallback,
  writeUnifiedSubfolderJson,
} from './localStarCatalogs';
import {
  computeSunCometVectorGeometry,
  decodePossiblyGzippedText,
  fetchDirectMpcCometJson,
  parseMpcCometJsonData,
} from './cometModule';
import { computeJupiterSystem, JUPITER_EQ_RADIUS_KM } from './jupiterSatellites';
import { computeSaturnSystem, SATURN_EQ_RADIUS_KM } from './saturnSystem';

const norm360 = (deg: number) => ((deg % 360) + 360) % 360;
const KM_PER_AU = 149597870.7;

function solveKepler(mDeg: number, e: number): number {
  const mRad = mDeg * DEG2RAD;
  let E = mRad + e * Math.sin(mRad) * (1 + e * Math.cos(mRad));
  for (let i = 0; i < 8; i++) {
    const dE = (E - e * Math.sin(E) - mRad) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-7) break;
  }
  return E;
}

interface OrbitalElements {
  id: string;
  name: string;
  koName: string;
  symbol: string;
  color: string;
  group: SolarSystemGroup;
  category: string;
  N0: number;
  Nd: number;
  i0: number;
  id_: number;
  w0: number;
  wd: number;
  a0: number;
  ad: number;
  e0: number;
  ed: number;
  M0: number;
  Md: number;
  H0: number; // Absolute magnitude H (for planets/asteroids/dwarfs)
  slopeG?: number; // IAU H-G phase slope parameter for minor bodies
  epochJd?: number; // Custom epoch JD (defaults to 2451543.5 = 2000 Jan 0.0 UT)
}

// Standard J2000-epoch orbital elements for major planets (Paul Schlyter / Meeus)
const PLANET_ELEMENTS: OrbitalElements[] = [
  {
    id: 'Mercury',
    name: 'Mercury',
    koName: '수성',
    symbol: '☿',
    color: '#CBD5E1',
    group: 'planet',
    category: '내행성',
    N0: 48.3313,
    Nd: 3.24587e-5,
    i0: 7.0047,
    id_: 5.0e-8,
    w0: 29.1241,
    wd: 1.01444e-5,
    a0: 0.387098,
    ad: 0,
    e0: 0.205635,
    ed: 5.59e-10,
    M0: 168.6562,
    Md: 4.0923344368,
    H0: -0.36,
  },
  {
    id: 'Venus',
    name: 'Venus',
    koName: '금성',
    symbol: '♀',
    color: '#FEF3C7',
    group: 'planet',
    category: '내행성',
    N0: 76.6799,
    Nd: 2.4659e-5,
    i0: 3.3946,
    id_: 2.75e-8,
    w0: 54.891,
    wd: 1.38374e-5,
    a0: 0.72333,
    ad: 0,
    e0: 0.006773,
    ed: -1.302e-9,
    M0: 48.0052,
    Md: 1.6021302244,
    H0: -4.34,
  },
  {
    id: 'Mars',
    name: 'Mars',
    koName: '화성',
    symbol: '♂',
    color: '#FB923C',
    group: 'planet',
    category: '외행성',
    N0: 49.5574,
    Nd: 2.11081e-5,
    i0: 1.8497,
    id_: -1.78e-8,
    w0: 286.5016,
    wd: 2.92961e-5,
    a0: 1.523688,
    ad: 0,
    e0: 0.093405,
    ed: 2.516e-9,
    M0: 18.6021,
    Md: 0.5240207766,
    H0: -1.51,
  },
  {
    id: 'Jupiter',
    name: 'Jupiter',
    koName: '목성',
    symbol: '♃',
    color: '#FDE68A',
    group: 'planet',
    category: '외행성',
    N0: 100.4542,
    Nd: 2.76854e-5,
    i0: 1.303,
    id_: -1.557e-7,
    w0: 273.8777,
    wd: 1.64505e-5,
    a0: 5.20256,
    ad: 0,
    e0: 0.048498,
    ed: 4.469e-9,
    M0: 19.895,
    Md: 0.0830853001,
    H0: -9.25,
  },
  {
    id: 'Saturn',
    name: 'Saturn',
    koName: '토성',
    symbol: '♄',
    color: '#FCD34D',
    group: 'planet',
    category: '외행성',
    N0: 113.6634,
    Nd: 2.3898e-5,
    i0: 2.4886,
    id_: -1.081e-7,
    w0: 339.3939,
    wd: 2.97661e-5,
    a0: 9.55475,
    ad: 0,
    e0: 0.055546,
    ed: -9.499e-9,
    M0: 316.967,
    Md: 0.0334442282,
    H0: -8.95,
  },
  {
    id: 'Uranus',
    name: 'Uranus',
    koName: '천왕성',
    symbol: '♅',
    color: '#67E8F9',
    group: 'planet',
    category: '외행성',
    N0: 74.0005,
    Nd: 1.3978e-5,
    i0: 0.7733,
    id_: 1.9e-8,
    w0: 96.6612,
    wd: 3.0565e-5,
    a0: 19.18171,
    ad: -1.55e-8,
    e0: 0.047318,
    ed: 7.45e-9,
    M0: 142.5905,
    Md: 0.011725806,
    H0: -7.15,
  },
  {
    id: 'Neptune',
    name: 'Neptune',
    koName: '해왕성',
    symbol: '♆',
    color: '#60A5FA',
    group: 'planet',
    category: '외행성',
    N0: 131.7806,
    Nd: 3.0173e-5,
    i0: 1.77,
    id_: -2.55e-7,
    w0: 272.8461,
    wd: -6.027e-6,
    a0: 30.05826,
    ad: 3.313e-8,
    e0: 0.008606,
    ed: 2.15e-9,
    M0: 260.2471,
    Md: 0.005995147,
    H0: -6.9,
  },
];

// J2000.0 (JD 2451545.0) osculating Keplerian elements for Dwarf Planets & Major Asteroids (JPL / MPC)
const J2000_JD = 2451545.0;
const MINOR_BODY_ELEMENTS: OrbitalElements[] = [
  // Dwarf Planets (왜행성)
  {
    id: 'Pluto',
    name: '134340 Pluto',
    koName: '명왕성',
    symbol: '♇',
    color: '#D8B4FE',
    group: 'dwarf',
    category: '왜행성 (카이퍼대)',
    N0: 110.299,
    Nd: 0,
    i0: 17.1405,
    id_: 0,
    w0: 113.834,
    wd: 0,
    a0: 39.4821,
    ad: 0,
    e0: 0.248827,
    ed: 0,
    M0: 14.53,
    Md: 0.0039747,
    H0: -0.7,
    slopeG: 0.15,
    epochJd: J2000_JD,
  },
  {
    id: 'Ceres',
    name: '1 Ceres',
    koName: '세레스',
    symbol: '⚳',
    color: '#C4B5FD',
    group: 'dwarf',
    category: '왜행성 (소행성대)',
    N0: 80.3055,
    Nd: 0,
    i0: 10.593,
    id_: 0,
    w0: 73.5977,
    wd: 0,
    a0: 2.7675,
    ad: 0,
    e0: 0.075823,
    ed: 0,
    M0: 95.9891,
    Md: 0.2140817,
    H0: 3.34,
    slopeG: 0.12,
    epochJd: 2457000.5, // 2014 Dec 9.0 TT (MPC/JPL standard epoch)
  },
  {
    id: 'Haumea',
    name: '136108 Haumea',
    koName: '하우메아',
    symbol: '✧',
    color: '#E9D5FF',
    group: 'dwarf',
    category: '왜행성 (카이퍼대)',
    N0: 122.167,
    Nd: 0,
    i0: 28.2137,
    id_: 0,
    w0: 239.041,
    wd: 0,
    a0: 43.116,
    ad: 0,
    e0: 0.19642,
    ed: 0,
    M0: 218.205,
    Md: 0.0034812,
    H0: 0.2,
    slopeG: 0.15,
    epochJd: 2458600.5,
  },
  {
    id: 'Makemake',
    name: '136472 Makemake',
    koName: '마케마케',
    symbol: '✦',
    color: '#F5D0FE',
    group: 'dwarf',
    category: '왜행성 (카이퍼대)',
    N0: 79.62,
    Nd: 0,
    i0: 28.9835,
    id_: 0,
    w0: 294.834,
    wd: 0,
    a0: 45.43,
    ad: 0,
    e0: 0.16126,
    ed: 0,
    M0: 165.514,
    Md: 0.0032177,
    H0: -0.3,
    slopeG: 0.15,
    epochJd: 2458600.5,
  },
  {
    id: 'Eris',
    name: '136199 Eris',
    koName: '에리스',
    symbol: '⯰',
    color: '#A5B4FC',
    group: 'dwarf',
    category: '왜행성 (산란원반)',
    N0: 35.951,
    Nd: 0,
    i0: 44.04,
    id_: 0,
    w0: 151.639,
    wd: 0,
    a0: 67.864,
    ad: 0,
    e0: 0.43607,
    ed: 0,
    M0: 205.989,
    Md: 0.0017629,
    H0: -1.17,
    slopeG: 0.15,
    epochJd: 2458600.5,
  },

  // Major Asteroids (주요 소행성)
  {
    id: 'Vesta',
    name: '4 Vesta',
    koName: '베스타',
    symbol: '⚶',
    color: '#6EE7B7',
    group: 'asteroid',
    category: '소행성 (소행성대)',
    N0: 103.851,
    Nd: 0,
    i0: 7.1404,
    id_: 0,
    w0: 151.198,
    wd: 0,
    a0: 2.36179,
    ad: 0,
    e0: 0.08874,
    ed: 0,
    M0: 20.8638,
    Md: 0.2715447,
    H0: 3.2,
    slopeG: 0.32,
    epochJd: 2457000.5,
  },
  {
    id: 'Pallas',
    name: '2 Pallas',
    koName: '팔라스',
    symbol: '⚴',
    color: '#5EEAD4',
    group: 'asteroid',
    category: '소행성 (소행성대)',
    N0: 173.08,
    Nd: 0,
    i0: 34.837,
    id_: 0,
    w0: 310.049,
    wd: 0,
    a0: 2.773,
    ad: 0,
    e0: 0.23054,
    ed: 0,
    M0: 78.2287,
    Md: 0.213446,
    H0: 4.13,
    slopeG: 0.11,
    epochJd: 2457000.5,
  },
  {
    id: 'Juno',
    name: '3 Juno',
    koName: '주노',
    symbol: '⚵',
    color: '#34D399',
    group: 'asteroid',
    category: '소행성 (소행성대)',
    N0: 169.852,
    Nd: 0,
    i0: 12.989,
    id_: 0,
    w0: 248.066,
    wd: 0,
    a0: 2.6691,
    ad: 0,
    e0: 0.25623,
    ed: 0,
    M0: 33.077,
    Md: 0.226033,
    H0: 5.33,
    slopeG: 0.32,
    epochJd: 2457000.5,
  },
  {
    id: 'Hygiea',
    name: '10 Hygiea',
    koName: '히기에이아',
    symbol: '❖',
    color: '#2DD4BF',
    group: 'asteroid',
    category: '소행성 (소행성대)',
    N0: 283.204,
    Nd: 0,
    i0: 3.8316,
    id_: 0,
    w0: 312.315,
    wd: 0,
    a0: 3.1415,
    ad: 0,
    e0: 0.11251,
    ed: 0,
    M0: 152.185,
    Md: 0.177049,
    H0: 5.43,
    slopeG: 0.15,
    epochJd: 2457000.5,
  },
  {
    id: 'Iris',
    name: '7 Iris',
    koName: '아이리스',
    symbol: '◈',
    color: '#6EE7B7',
    group: 'asteroid',
    category: '소행성 (소행성대)',
    N0: 259.563,
    Nd: 0,
    i0: 5.521,
    id_: 0,
    w0: 145.265,
    wd: 0,
    a0: 2.3861,
    ad: 0,
    e0: 0.23015,
    ed: 0,
    M0: 229.66,
    Md: 0.267401,
    H0: 5.51,
    slopeG: 0.15,
    epochJd: 2457000.5,
  },
  {
    id: 'Eunomia',
    name: '15 Eunomia',
    koName: '유노미아',
    symbol: '◇',
    color: '#5EEAD4',
    group: 'asteroid',
    category: '소행성 (소행성대)',
    N0: 293.208,
    Nd: 0,
    i0: 11.737,
    id_: 0,
    w0: 97.767,
    wd: 0,
    a0: 2.6437,
    ad: 0,
    e0: 0.18661,
    ed: 0,
    M0: 140.42,
    Md: 0.229297,
    H0: 5.28,
    slopeG: 0.23,
    epochJd: 2457000.5,
  },
  {
    id: 'Psyche',
    name: '16 Psyche',
    koName: '프시케',
    symbol: '◆',
    color: '#99F6E4',
    group: 'asteroid',
    category: '소행성 (금속형 M형)',
    N0: 150.205,
    Nd: 0,
    i0: 3.096,
    id_: 0,
    w0: 228.046,
    wd: 0,
    a0: 2.9228,
    ad: 0,
    e0: 0.13392,
    ed: 0,
    M0: 290.96,
    Md: 0.197254,
    H0: 5.9,
    slopeG: 0.2,
    epochJd: 2457000.5,
  },
];

export interface MpcAsteroidElement {
  packedId: string;
  number?: number;
  name: string;
  H0: number;
  slopeG: number;
  epochJd: number;
  epochIso: string;
  M0: number;
  w0: number;
  N0: number;
  i0: number;
  e0: number;
  Md: number;
  a0: number;
}

export interface MpcAsteroidSyncMeta {
  totalCount: number;
  updatedExistingCount: number;
  addedCount: number;
  epochIso: string;
  sourceYear: number;
  sourceUrl: string;
  updatedAt: number;
}

interface StoredMpcAsteroidBundle {
  meta: MpcAsteroidSyncMeta;
  asteroids: MpcAsteroidElement[];
}

const MPC_ASTEROID_STORAGE_KEY = 'noxchart_mpc_bright_asteroids_v1';

const KNOWN_ASTEROID_KO_NAMES: Record<number, string> = {
  1: '세레스',
  2: '팔라스',
  3: '주노',
  4: '베스타',
  5: '아스트라이아',
  6: '헤베',
  7: '아이리스',
  8: '플로라',
  9: '메티스',
  10: '히기에이아',
  11: '파르테노페',
  12: '빅토리아',
  13: '에게리아',
  14: '이레네',
  15: '유노미아',
  16: '프시케',
  18: '멜포메네',
  19: '포르투나',
  20: '마살리아',
  21: '루테티아',
  22: '칼리오페',
  23: '탈리아',
  25: '포카이아',
  27: '에우테르페',
  29: '암피트리테',
  39: '라에티티아',
  40: '하르모니아',
  44: '니사',
  51: '네마우사',
  52: '유로파(소행성)',
  63: '아우소니아',
  89: '율리아',
  192: '나우시카아',
  324: '밤베르가',
  349: '뎀보우스카',
  433: '에로스',
  511: '다비다',
  532: '헤르쿨리나',
  704: '인테람니아',
};

const extractLeadingCatalogNumber = (name: string): number | undefined => {
  const m = name.trim().match(/^(\d+)\b/);
  return m ? Number(m[1]) : undefined;
};

let mpcSyncMeta: MpcAsteroidSyncMeta | null = null;
let effectiveMinorBodyElements: OrbitalElements[] = MINOR_BODY_ELEMENTS;
const mpcSubscribers = new Set<() => void>();

const notifyMpcSubscribers = () => {
  for (const fn of mpcSubscribers) {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  }
};

function buildMergedMinorBodyElements(
  mpcAsteroids: MpcAsteroidElement[]
): {
  elements: OrbitalElements[];
  updatedExistingCount: number;
  addedCount: number;
} {
  if (!mpcAsteroids || mpcAsteroids.length === 0) {
    return {
      elements: MINOR_BODY_ELEMENTS,
      updatedExistingCount: 0,
      addedCount: 0,
    };
  }

  const mpcByNumber = new Map<number, MpcAsteroidElement>();
  for (const item of mpcAsteroids) {
    if (typeof item.number === 'number' && Number.isFinite(item.number)) {
      mpcByNumber.set(item.number, item);
    }
  }

  const matchedNumbers = new Set<number>();
  let updatedExistingCount = 0;

  const mergedBase: OrbitalElements[] = MINOR_BODY_ELEMENTS.map((baseEl) => {
    const num = extractLeadingCatalogNumber(baseEl.name);
    if (num !== undefined) {
      const fresh = mpcByNumber.get(num);
      if (fresh) {
        matchedNumbers.add(num);
        updatedExistingCount++;
        return {
          ...baseEl,
          N0: fresh.N0,
          Nd: 0,
          i0: fresh.i0,
          id_: 0,
          w0: fresh.w0,
          wd: 0,
          a0: fresh.a0,
          ad: 0,
          e0: fresh.e0,
          ed: 0,
          M0: fresh.M0,
          Md: fresh.Md,
          H0: fresh.H0,
          slopeG: fresh.slopeG,
          epochJd: fresh.epochJd,
        };
      }
    }
    return baseEl;
  });

  const addedEntries: OrbitalElements[] = [];
  for (const item of mpcAsteroids) {
    if (item.number !== undefined && matchedNumbers.has(item.number)) continue;
    const koLabel =
      item.number !== undefined && KNOWN_ASTEROID_KO_NAMES[item.number]
        ? `${KNOWN_ASTEROID_KO_NAMES[item.number]} (${item.number})`
        : item.name;
    addedEntries.push({
      id: item.number !== undefined ? `MPC_${item.number}` : `MPC_${item.packedId}`,
      name: item.name,
      koName: koLabel,
      symbol: '◇',
      color: '#6EE7B7',
      group: 'asteroid',
      category: '소행성 (MPC 밝은 목록)',
      N0: item.N0,
      Nd: 0,
      i0: item.i0,
      id_: 0,
      w0: item.w0,
      wd: 0,
      a0: item.a0,
      ad: 0,
      e0: item.e0,
      ed: 0,
      M0: item.M0,
      Md: item.Md,
      H0: item.H0,
      slopeG: item.slopeG,
      epochJd: item.epochJd,
    });
  }

  return {
    elements: [...mergedBase, ...addedEntries],
    updatedExistingCount,
    addedCount: addedEntries.length,
  };
}

function hydrateMpcFromStorage() {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(MPC_ASTEROID_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as StoredMpcAsteroidBundle;
    if (!parsed || !Array.isArray(parsed.asteroids) || parsed.asteroids.length === 0) return;
    const merged = buildMergedMinorBodyElements(parsed.asteroids);
    effectiveMinorBodyElements = merged.elements;
    mpcSyncMeta = {
      ...parsed.meta,
      totalCount: parsed.asteroids.length,
      updatedExistingCount: merged.updatedExistingCount,
      addedCount: merged.addedCount,
    };
  } catch {
    // Ignore corrupted storage
  }
}

hydrateMpcFromStorage();

export function subscribeMpcAsteroids(listener: () => void): () => void {
  mpcSubscribers.add(listener);
  return () => {
    mpcSubscribers.delete(listener);
  };
}

export function getMpcAsteroidSyncMeta(): MpcAsteroidSyncMeta | null {
  return mpcSyncMeta;
}

export async function syncMpcBrightAsteroids(force = true): Promise<MpcAsteroidSyncMeta> {
  const res = await fetch(`/api/mpc/bright-asteroids${force ? '?force=1' : ''}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    sourceUrl?: string;
    year?: number;
    epochIso?: string;
    fetchedAt?: number;
    asteroids?: MpcAsteroidElement[];
  };
  if (!res.ok || !Array.isArray(payload.asteroids) || payload.asteroids.length === 0) {
    throw new Error(
      payload.error || 'MPC 밝은 소행성 목록(Soft00Bright.txt)을 불러오지 못했습니다.'
    );
  }

  const merged = buildMergedMinorBodyElements(payload.asteroids);
  const meta: MpcAsteroidSyncMeta = {
    totalCount: payload.asteroids.length,
    updatedExistingCount: merged.updatedExistingCount,
    addedCount: merged.addedCount,
    epochIso: payload.epochIso || payload.asteroids[0].epochIso || '',
    sourceYear: payload.year || new Date().getUTCFullYear(),
    sourceUrl: payload.sourceUrl || '',
    updatedAt: Date.now(),
  };

  effectiveMinorBodyElements = merged.elements;
  mpcSyncMeta = meta;

  if (typeof window !== 'undefined') {
    const bundle: StoredMpcAsteroidBundle = {
      meta,
      asteroids: payload.asteroids,
    };
    try {
      window.localStorage.setItem(MPC_ASTEROID_STORAGE_KEY, JSON.stringify(bundle));
    } catch {
      // Ignore storage quota errors
    }
    void writeUnifiedSubfolderJson('asteroids', 'mpc-bright-asteroids.json', bundle);
  }

  notifyMpcSubscribers();
  return meta;
}

export function clearMpcBrightAsteroids(): void {
  effectiveMinorBodyElements = MINOR_BODY_ELEMENTS;
  mpcSyncMeta = null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(MPC_ASTEROID_STORAGE_KEY);
    } catch {
      // Ignore
    }
    void deleteUnifiedSubfolderFile('asteroids', 'mpc-bright-asteroids.json');
  }
  notifyMpcSubscribers();
}

// ---------------------------------------------------------------------------
// IAU Minor Planet Center (MPC) Comets: Built-in + Live Sync + File Import
// Supports elliptic (e < 1), parabolic (e = 1), and hyperbolic (e > 1) orbits
// via Universal Variable (Stumpff c2/c3) Kepler solver.
// ---------------------------------------------------------------------------
export interface MpcCometElement {
  id: string;
  packedId: string;
  cometNum?: number;
  name: string;
  koName?: string;
  orbitType: string; // 'P' | 'C' | 'D' | 'A' | 'I'
  tpJd: number; // Julian Date of perihelion passage (TT)
  tpIso: string; // YYYY-MM-DD
  q: number; // Perihelion distance (AU)
  e: number; // Eccentricity (0..inf)
  w0: number; // Argument of perihelion (deg, J2000)
  N0: number; // Longitude of ascending node (deg, J2000)
  i0: number; // Inclination (deg, J2000)
  H0: number; // Absolute total magnitude (M1)
  K0: number; // Slope parameter (K1 / n; mag = H0 + 5*log10(Δ) + 2.5*K0*log10(r))
  epochIso?: string;
  ref?: string;
}

export interface MpcCometSyncMeta {
  totalCount: number;
  sourceLabel: string;
  sourceUrl?: string;
  updatedAt: number;
  isLocalFile?: boolean;
}

interface StoredMpcCometBundle {
  meta: MpcCometSyncMeta;
  comets: MpcCometElement[];
}

const MPC_COMET_STORAGE_KEY = 'noxchart_mpc_comets_v1';
const GAUSS_K = 0.01720209895; // Gaussian gravitational constant (rad/day)

const KNOWN_COMET_KO_NAMES: Record<string, string> = {
  '1P': '핼리 혜성 (1P/Halley)',
  '2P': '엥케 혜성 (2P/Encke)',
  '12P': '폰스-브룩스 혜성 (12P)',
  '13P': '올베르스 혜성 (13P)',
  '24P': '샤우마스 혜성 (24P)',
  '29P': '슈바스만-바흐만 1 (29P)',
  '62P': '쓰친산 1 혜성 (62P)',
  '67P': '추류모프-게라시멘코 (67P)',
  'C/2023 A3': '쯔진산-아틀라스 (C/2023 A3)',
  'C/2024 G3': '아틀라스 혜성 (C/2024 G3)',
  'C/2024 E1': '비에르즈호스 혜성 (C/2024 E1)',
  'C/2025 A6': '레몬 혜성 (C/2025 A6)',
  'C/2025 F2': '스완 혜성 (C/2025 F2)',
  'C/2022 E3': 'ZTF 혜성 (C/2022 E3)',
};

function resolveCometKoName(name: string, explicitKo?: string): string {
  if (explicitKo) return explicitKo;
  const trimmed = name.trim();
  const periodicMatch = trimmed.match(/^(\d+[PD])\b/i);
  if (periodicMatch) {
    const key = periodicMatch[1].toUpperCase();
    if (KNOWN_COMET_KO_NAMES[key]) return KNOWN_COMET_KO_NAMES[key];
  }
  const desigMatch = trimmed.match(/^([CPADI]\/\d{4}\s+[A-Z]\d+)/i);
  if (desigMatch) {
    const key = desigMatch[1].toUpperCase().replace(/\s+/g, ' ');
    if (KNOWN_COMET_KO_NAMES[key]) return KNOWN_COMET_KO_NAMES[key];
  }
  return trimmed;
}

export function isDisappearedComet(name: string, orbitType?: string): boolean {
  if ((orbitType || '').trim().toUpperCase() === 'D') return true;
  return /^(?:\d+)?D\//i.test(name.trim());
}

export function isCometNearSunWarning(body: SolarSystemBody): boolean {
  return body.group === 'comet' && body.elongationDeg < 20;
}

/**
 * 4-criteria observable comet filter:
 * 1. Exclude disappeared/disintegrated (D/) comets
 * 2. Apparent visual magnitude limit (cometMaxMag)
 * 3. Non-periodic comets far from perihelion (> 365 days) and faint (> 12.5m) when cometObservableOnly is enabled
 * 4. Near-Sun solar elongation (< 15°) and below-horizon (alt < 0°) hiding when enabled
 */
export function isCometVisibleByFilter(
  body: SolarSystemBody,
  layers: LayerSettings,
  altDeg?: number
): boolean {
  if (body.group !== 'comet') return true;
  if (isDisappearedComet(body.name, body.cometOrbitType)) return false;

  const maxMag = layers.cometMaxMag ?? 15.0;
  if (body.mag > maxMag) return false;

  if (layers.cometObservableOnly ?? true) {
    const isPeriodic = (body.cometOrbitType || '').toUpperCase() === 'P';
    const deltaDays = body.perihelionDeltaDays ?? 0;
    if (!isPeriodic && deltaDays > 365 && body.mag > 12.5) {
      return false;
    }
  }

  if ((layers.cometHideNearSun ?? true) && body.elongationDeg < 15) {
    return false;
  }

  if ((layers.cometHideBelowHorizon ?? false) && altDeg !== undefined && altDeg < 0) {
    return false;
  }

  return true;
}

/**
 * Observable asteroid filter:
 * 1. Apparent visual magnitude limit (asteroidMaxMag)
 * 2. Optional near-Sun solar elongation (< 15°) and below-horizon (alt < 0°) hiding
 */
export function isAsteroidVisibleByFilter(
  body: SolarSystemBody,
  layers: LayerSettings,
  altDeg?: number
): boolean {
  if (body.group !== 'asteroid') return true;

  const maxMag = layers.asteroidMaxMag ?? 15.0;
  if (body.mag > maxMag) return false;

  if ((layers.asteroidHideNearSun ?? false) && body.elongationDeg < 15) {
    return false;
  }

  if ((layers.asteroidHideBelowHorizon ?? false) && altDeg !== undefined && altDeg < 0) {
    return false;
  }

  return true;
}

// Curated notable periodic & recent bright comets (MPC J2000 elements) so comets work out of the box
const BUILTIN_COMETS: MpcCometElement[] = [
  {
    id: 'COMET_0001P',
    packedId: '0001P',
    name: '1P/Halley',
    koName: '핼리 혜성 (1P/Halley)',
    orbitType: 'P',
    tpJd: 2446467.395,
    tpIso: '1986-02-05',
    q: 0.585978,
    e: 0.967143,
    w0: 111.3325,
    N0: 58.4201,
    i0: 162.2627,
    H0: 5.5,
    K0: 3.2,
  },
  {
    id: 'COMET_0002P',
    packedId: '0002P',
    name: '2P/Encke',
    koName: '엥케 혜성 (2P/Encke)',
    orbitType: 'P',
    tpJd: 2461445.55,
    tpIso: '2027-02-09',
    q: 0.33968,
    e: 0.84705,
    w0: 187.224,
    N0: 334.041,
    i0: 11.345,
    H0: 11.5,
    K0: 6.0,
  },
  {
    id: 'COMET_0012P',
    packedId: '0012P',
    name: '12P/Pons-Brooks',
    koName: '폰스-브룩스 혜성 (12P)',
    orbitType: 'P',
    tpJd: 2460421.63,
    tpIso: '2024-04-21',
    q: 0.78079,
    e: 0.95454,
    w0: 198.986,
    N0: 255.855,
    i0: 74.191,
    H0: 5.0,
    K0: 3.2,
  },
  {
    id: 'COMET_0024P',
    packedId: '0024P',
    name: '24P/Schaumasse',
    koName: '샤우마스 혜성 (24P)',
    orbitType: 'P',
    tpJd: 2461048.55,
    tpIso: '2026-01-08',
    q: 1.1839,
    e: 0.7052,
    w0: 57.991,
    N0: 79.354,
    i0: 11.734,
    H0: 9.0,
    K0: 6.0,
  },
  {
    id: 'COMET_0029P',
    packedId: '0029P',
    name: '29P/Schwassmann-Wachmann',
    koName: '슈바스만-바흐만 1 (29P)',
    orbitType: 'P',
    tpJd: 2458599.2,
    tpIso: '2019-04-25',
    q: 5.7765,
    e: 0.04317,
    w0: 49.02,
    N0: 312.39,
    i0: 9.366,
    H0: 5.5,
    K0: 2.0,
  },
  {
    id: 'COMET_CK23A030',
    packedId: 'CK23A030',
    name: 'C/2023 A3 (Tsuchinshan-ATLAS)',
    koName: '쯔진산-아틀라스 (C/2023 A3)',
    orbitType: 'C',
    tpJd: 2460581.24,
    tpIso: '2024-09-27',
    q: 0.39140,
    e: 1.00010,
    w0: 308.491,
    N0: 21.559,
    i0: 139.115,
    H0: 4.5,
    K0: 3.4,
  },
  {
    id: 'COMET_CK24G030',
    packedId: 'CK24G030',
    name: 'C/2024 G3 (ATLAS)',
    koName: '아틀라스 혜성 (C/2024 G3)',
    orbitType: 'C',
    tpJd: 2460688.93,
    tpIso: '2025-01-13',
    q: 0.09354,
    e: 0.99998,
    w0: 108.124,
    N0: 220.345,
    i0: 116.847,
    H0: 5.5,
    K0: 3.5,
  },
  {
    id: 'COMET_CK24E010',
    packedId: 'CK24E010',
    name: 'C/2024 E1 (Wierzchos)',
    koName: '비에르즈호스 혜성 (C/2024 E1)',
    orbitType: 'C',
    tpJd: 2461061.22,
    tpIso: '2026-01-20',
    q: 0.5659,
    e: 1.00018,
    w0: 243.73,
    N0: 108.08,
    i0: 75.23,
    H0: 6.5,
    K0: 4.0,
  },
  {
    id: 'COMET_CK25A060',
    packedId: 'CK25A060',
    name: 'C/2025 A6 (Lemmon)',
    koName: '레몬 혜성 (C/2025 A6)',
    orbitType: 'C',
    tpJd: 2460987.6,
    tpIso: '2025-11-08',
    q: 0.5298,
    e: 0.9956,
    w0: 132.95,
    N0: 108.11,
    i0: 143.66,
    H0: 7.0,
    K0: 4.0,
  },
];

let mpcCometSyncMeta: MpcCometSyncMeta | null = null;
let effectiveCometElements: MpcCometElement[] = BUILTIN_COMETS;
const mpcCometSubscribers = new Set<() => void>();

const notifyMpcCometSubscribers = () => {
  for (const fn of mpcCometSubscribers) {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  }
  notifyMpcSubscribers();
};

function gregorianToJdClient(year: number, month: number, dayFloat: number): number {
  const intDay = Math.floor(dayFloat);
  const fracDay = dayFloat - intDay;
  const utcMs = Date.UTC(year, month - 1, intDay, 0, 0, 0);
  return utcMs / 86400000 + 2440587.5 + fracDay;
}

/**
 * Parse MPC fixed-width comet text (Soft00Cmt.txt / CometEls.txt) or JSON array (cometels.json).
 */
export function parseMpcCometRawText(rawText: string): MpcCometElement[] {
  const trimmedHead = rawText.trimStart();
  if (!trimmedHead) return [];

  // Official MPC JSON format (cometels.json / normalized bundles)
  if (trimmedHead.startsWith('[') || trimmedHead.startsWith('{')) {
    return parseMpcCometJsonData(trimmedHead, {
      excludeDisappeared: true,
      maxCount: 2000,
      resolveKoName: resolveCometKoName,
    });
  }

  // MPC fixed-width text format (Soft00Cmt.txt / CometEls.txt)
  const lines = rawText.split(/\r?\n/);
  const out: MpcCometElement[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    if (line.length < 96) continue;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('-')) continue;

    const packedId = line.slice(0, 12).trim();
    const year = parseInt(line.slice(14, 18).trim(), 10);
    const month = parseInt(line.slice(19, 21).trim(), 10);
    const day = parseFloat(line.slice(22, 29).trim());
    const q = parseFloat(line.slice(30, 39).trim());
    const e = parseFloat(line.slice(41, 49).trim());
    const w0 = parseFloat(line.slice(51, 59).trim());
    const N0 = parseFloat(line.slice(61, 69).trim());
    const i0 = parseFloat(line.slice(71, 79).trim());
    const epochRaw = line.slice(81, 89).trim();
    const H0Raw = parseFloat(line.slice(91, 95).trim());
    const K0Raw = parseFloat(line.slice(96, 100).trim());
    const nameRaw = line.length >= 103 ? line.slice(102, 158).trim() : '';

    if (
      !Number.isInteger(year) ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12 ||
      !Number.isFinite(day) ||
      day < 0 ||
      day > 32 ||
      !Number.isFinite(q) ||
      q <= 0.001 ||
      q > 100 ||
      !Number.isFinite(e) ||
      e < 0 ||
      e > 15 ||
      !Number.isFinite(w0) ||
      !Number.isFinite(N0) ||
      !Number.isFinite(i0)
    ) {
      continue;
    }

    const tpJd = gregorianToJdClient(year, month, day);
    if (!Number.isFinite(tpJd)) continue;
    const name = nameRaw || packedId;
    if (!name) continue;
    const slug = (packedId || name).replace(/[^A-Za-z0-9/_-]/g, '_');
    const id = `COMET_${slug}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const orbitTypeMatch = name.match(/^(\d+[PD]|[CPADI]\b)/i);
    const orbitType = orbitTypeMatch ? orbitTypeMatch[1].slice(-1).toUpperCase() : 'C';
    if (isDisappearedComet(name, orbitType)) continue;
    const tpIso = `${year}-${String(month).padStart(2, '0')}-${String(Math.floor(day)).padStart(2, '0')}`;
    const epochIso =
      /^\d{8}$/.test(epochRaw)
        ? `${epochRaw.slice(0, 4)}-${epochRaw.slice(4, 6)}-${epochRaw.slice(6, 8)}`
        : undefined;

    out.push({
      id,
      packedId: packedId || slug,
      name,
      koName: resolveCometKoName(name),
      orbitType,
      tpJd,
      tpIso,
      q,
      e,
      w0,
      N0,
      i0,
      H0: Number.isFinite(H0Raw) ? H0Raw : 10.0,
      K0: Number.isFinite(K0Raw) ? K0Raw : 4.0,
      epochIso,
    });
    if (out.length >= 1200) break;
  }
  return out;
}

function hydrateMpcCometsFromStorage() {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(MPC_COMET_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as StoredMpcCometBundle;
    if (!parsed || !Array.isArray(parsed.comets) || parsed.comets.length === 0) return;
    effectiveCometElements = parsed.comets
      .filter((c) => !isDisappearedComet(c.name, c.orbitType))
      .map((c) => ({
        ...c,
        koName: resolveCometKoName(c.name, c.koName),
      }));
    mpcCometSyncMeta = {
      ...parsed.meta,
      totalCount: effectiveCometElements.length,
    };
  } catch {
    // Ignore corrupted storage
  }
}

hydrateMpcCometsFromStorage();

export function subscribeMpcComets(listener: () => void): () => void {
  mpcCometSubscribers.add(listener);
  return () => {
    mpcCometSubscribers.delete(listener);
  };
}

export function getMpcCometSyncMeta(): MpcCometSyncMeta | null {
  return mpcCometSyncMeta;
}

export function getBuiltinCometCount(): number {
  return BUILTIN_COMETS.length;
}

function persistCometBundle(comets: MpcCometElement[], meta: MpcCometSyncMeta) {
  effectiveCometElements = comets.map((c) => ({
    ...c,
    koName: resolveCometKoName(c.name, c.koName),
  }));
  mpcCometSyncMeta = meta;
  if (typeof window !== 'undefined') {
    const bundle: StoredMpcCometBundle = {
      meta,
      comets: effectiveCometElements,
    };
    try {
      window.localStorage.setItem(MPC_COMET_STORAGE_KEY, JSON.stringify(bundle));
    } catch {
      // Ignore storage quota errors
    }
    void writeUnifiedSubfolderJson('comets', 'mpc-comets.json', bundle);
  }
  notifyMpcCometSubscribers();
}

export async function syncMpcComets(force = true): Promise<MpcCometSyncMeta> {
  try {
    const res = await fetch(`/api/mpc/comets${force ? '?force=1' : ''}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        sourceUrl?: string;
        fetchedAt?: number;
        comets?: MpcCometElement[];
      };
      if (res.ok && Array.isArray(payload.comets) && payload.comets.length > 0) {
        const isJson = Boolean(payload.sourceUrl && payload.sourceUrl.includes('cometels.json'));
        const meta: MpcCometSyncMeta = {
          totalCount: payload.comets.length,
          sourceLabel: isJson ? 'MPC cometels.json.gz' : 'MPC Soft00Cmt.txt',
          sourceUrl: payload.sourceUrl || '',
          updatedAt: Date.now(),
          isLocalFile: false,
        };
        persistCometBundle(payload.comets, meta);
        return meta;
      }
    }
  } catch {
    // Fall through to direct browser CORS fetch of MPC official cometels.json.gz
  }

  // Direct CORS fallback for static deployments (MPC serves cometels.json.gz with Access-Control-Allow-Origin: *)
  const direct = await fetchDirectMpcCometJson(resolveCometKoName);
  const meta: MpcCometSyncMeta = {
    totalCount: direct.comets.length,
    sourceLabel: 'MPC cometels.json.gz',
    sourceUrl: direct.sourceUrl,
    updatedAt: Date.now(),
    isLocalFile: false,
  };
  persistCometBundle(direct.comets, meta);
  return meta;
}

export function importMpcCometFileText(
  rawText: string,
  fileName = 'cometels.json'
): MpcCometSyncMeta {
  const parsed = parseMpcCometRawText(rawText);
  if (parsed.length === 0) {
    throw new Error(
      '혜성 궤도 데이터를 해석하지 못했습니다. MPC cometels.json(.gz), Soft00Cmt.txt 또는 CometEls.txt 파일인지 확인해 주세요.'
    );
  }
  const meta: MpcCometSyncMeta = {
    totalCount: parsed.length,
    sourceLabel: fileName,
    updatedAt: Date.now(),
    isLocalFile: true,
  };
  persistCometBundle(parsed, meta);
  return meta;
}

export async function importMpcCometFile(file: File): Promise<MpcCometSyncMeta> {
  const buf = await file.arrayBuffer();
  const rawText = await decodePossiblyGzippedText(buf);
  return importMpcCometFileText(rawText, file.name);
}

export function clearMpcComets(): void {
  effectiveCometElements = BUILTIN_COMETS;
  mpcCometSyncMeta = null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(MPC_COMET_STORAGE_KEY);
    } catch {
      // Ignore
    }
    void deleteUnifiedSubfolderFile('comets', 'mpc-comets.json');
  }
  notifyMpcCometSubscribers();
}

// ---------------------------------------------------------------------------
// Unified Download Folder Bidirectional Sync for MPC Asteroids & Comets
// ---------------------------------------------------------------------------
async function syncMpcDataWithUnifiedFolder(): Promise<void> {
  if (typeof window === 'undefined') return;
  // 1. Asteroids
  try {
    const fromFolder = await readUnifiedSubfolderJson<StoredMpcAsteroidBundle>(
      'asteroids',
      'mpc-bright-asteroids.json'
    );
    const folderUpdatedAt = fromFolder?.meta?.updatedAt ?? 0;
    const localUpdatedAt = mpcSyncMeta?.updatedAt ?? 0;
    if (
      fromFolder &&
      Array.isArray(fromFolder.asteroids) &&
      fromFolder.asteroids.length > 0 &&
      folderUpdatedAt > localUpdatedAt
    ) {
      const merged = buildMergedMinorBodyElements(fromFolder.asteroids);
      effectiveMinorBodyElements = merged.elements;
      mpcSyncMeta = {
        ...fromFolder.meta,
        totalCount: fromFolder.asteroids.length,
        updatedExistingCount: merged.updatedExistingCount,
        addedCount: merged.addedCount,
      };
      try {
        window.localStorage.setItem(MPC_ASTEROID_STORAGE_KEY, JSON.stringify(fromFolder));
      } catch {
        // Ignore quota errors
      }
      notifyMpcSubscribers();
    } else if (mpcSyncMeta && localUpdatedAt > folderUpdatedAt) {
      const raw = window.localStorage.getItem(MPC_ASTEROID_STORAGE_KEY);
      if (raw) {
        await writeUnifiedSubfolderJson('asteroids', 'mpc-bright-asteroids.json', JSON.parse(raw));
      }
    }
  } catch {
    // Non-fatal
  }

  // 2. Comets
  try {
    const fromFolder = await readUnifiedSubfolderJson<StoredMpcCometBundle>(
      'comets',
      'mpc-comets.json'
    );
    const folderUpdatedAt = fromFolder?.meta?.updatedAt ?? 0;
    const localUpdatedAt = mpcCometSyncMeta?.updatedAt ?? 0;
    if (
      fromFolder &&
      Array.isArray(fromFolder.comets) &&
      fromFolder.comets.length > 0 &&
      folderUpdatedAt > localUpdatedAt
    ) {
      effectiveCometElements = fromFolder.comets
        .filter((c) => !isDisappearedComet(c.name, c.orbitType))
        .map((c) => ({
          ...c,
          koName: resolveCometKoName(c.name, c.koName),
        }));
      mpcCometSyncMeta = {
        ...fromFolder.meta,
        totalCount: effectiveCometElements.length,
      };
      try {
        window.localStorage.setItem(MPC_COMET_STORAGE_KEY, JSON.stringify(fromFolder));
      } catch {
        // Ignore quota errors
      }
      notifyMpcCometSubscribers();
    } else if (mpcCometSyncMeta && localUpdatedAt > folderUpdatedAt) {
      const raw = window.localStorage.getItem(MPC_COMET_STORAGE_KEY);
      if (raw) {
        await writeUnifiedSubfolderJson('comets', 'mpc-comets.json', JSON.parse(raw));
      }
    }
  } catch {
    // Non-fatal
  }
}

if (typeof window !== 'undefined') {
  registerUnifiedFolderSyncCallback(syncMpcDataWithUnifiedFolder);
}

// ---------------------------------------------------------------------------
// MPC Auto-Refresh Schedule (Asteroids & Comets: daily / 1w / 1m / 3m / 6m)
// ---------------------------------------------------------------------------
export type MpcAutoRefreshInterval = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'semiannual';

export interface MpcAutoRefreshSetting {
  enabled: boolean;
  interval: MpcAutoRefreshInterval;
}

export interface MpcAutoRefreshConfig {
  asteroids: MpcAutoRefreshSetting;
  comets: MpcAutoRefreshSetting;
}

export const MPC_AUTO_REFRESH_OPTIONS: readonly {
  id: MpcAutoRefreshInterval;
  label: string;
  ms: number;
}[] = [
  { id: 'daily', label: '매일', ms: 1 * 24 * 60 * 60 * 1000 },
  { id: 'weekly', label: '1주', ms: 7 * 24 * 60 * 60 * 1000 },
  { id: 'monthly', label: '1개월', ms: 30 * 24 * 60 * 60 * 1000 },
  { id: 'quarterly', label: '3개월', ms: 90 * 24 * 60 * 60 * 1000 },
  { id: 'semiannual', label: '6개월', ms: 180 * 24 * 60 * 60 * 1000 },
] as const;

const MPC_AUTO_REFRESH_STORAGE_KEY = 'noxchart_mpc_auto_refresh_v1';

const DEFAULT_MPC_AUTO_REFRESH_CONFIG: MpcAutoRefreshConfig = {
  asteroids: { enabled: false, interval: 'weekly' },
  comets: { enabled: false, interval: 'weekly' },
};

function isValidMpcInterval(val: unknown): val is MpcAutoRefreshInterval {
  return (
    val === 'daily' ||
    val === 'weekly' ||
    val === 'monthly' ||
    val === 'quarterly' ||
    val === 'semiannual'
  );
}

export function getMpcAutoRefreshConfig(): MpcAutoRefreshConfig {
  if (typeof window === 'undefined') return DEFAULT_MPC_AUTO_REFRESH_CONFIG;
  try {
    const raw = window.localStorage.getItem(MPC_AUTO_REFRESH_STORAGE_KEY);
    if (!raw) return DEFAULT_MPC_AUTO_REFRESH_CONFIG;
    const parsed = JSON.parse(raw) as Partial<MpcAutoRefreshConfig>;
    return {
      asteroids: {
        enabled: Boolean(parsed?.asteroids?.enabled),
        interval: isValidMpcInterval(parsed?.asteroids?.interval)
          ? parsed.asteroids.interval
          : 'weekly',
      },
      comets: {
        enabled: Boolean(parsed?.comets?.enabled),
        interval: isValidMpcInterval(parsed?.comets?.interval)
          ? parsed.comets.interval
          : 'weekly',
      },
    };
  } catch {
    return DEFAULT_MPC_AUTO_REFRESH_CONFIG;
  }
}

export function setMpcAutoRefreshSetting(
  target: 'asteroids' | 'comets',
  patch: Partial<MpcAutoRefreshSetting>
): MpcAutoRefreshConfig {
  const current = getMpcAutoRefreshConfig();
  const next: MpcAutoRefreshConfig = {
    ...current,
    [target]: {
      ...current[target],
      ...patch,
    },
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MPC_AUTO_REFRESH_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function isMpcAutoRefreshDue(target: 'asteroids' | 'comets', nowMs = Date.now()): boolean {
  const cfg = getMpcAutoRefreshConfig()[target];
  if (!cfg.enabled) return false;
  const opt =
    MPC_AUTO_REFRESH_OPTIONS.find((o) => o.id === cfg.interval) ?? MPC_AUTO_REFRESH_OPTIONS[1];
  const lastUpdatedAt =
    target === 'asteroids' ? mpcSyncMeta?.updatedAt ?? 0 : mpcCometSyncMeta?.updatedAt ?? 0;
  if (!lastUpdatedAt) return true;
  return nowMs - lastUpdatedAt >= opt.ms;
}

function stumpffC2C3(z: number): { c2: number; c3: number } {
  if (z > 1e-5) {
    const s = Math.sqrt(z);
    return {
      c2: (1 - Math.cos(s)) / z,
      c3: (s - Math.sin(s)) / (s * z),
    };
  }
  if (z < -1e-5) {
    const s = Math.sqrt(-z);
    return {
      c2: (Math.cosh(s) - 1) / -z,
      c3: (Math.sinh(s) - s) / (-z * s),
    };
  }
  // Taylor series around z = 0 (exact for parabolic & near-parabolic)
  return {
    c2: 0.5 - z / 24 + (z * z) / 720 - (z * z * z) / 40320,
    c3: 1 / 6 - z / 120 + (z * z) / 5040 - (z * z * z) / 362880,
  };
}

/**
 * Universal conic-section orbital plane coordinates (xOrb, yOrb, r) in AU
 * from perihelion passage time dtDays = jd - tpJd, perihelion q (AU), eccentricity e.
 * Handles elliptic (e < 1), parabolic (e = 1), and hyperbolic (e > 1) orbits smoothly.
 */
function solveCometOrbitalXY(
  dtDays: number,
  q: number,
  e: number
): { xOrb: number; yOrb: number; r: number } | null {
  if (!Number.isFinite(dtDays) || !Number.isFinite(q) || q <= 0 || !Number.isFinite(e) || e < 0) {
    return null;
  }

  // Fast elliptic reduction modulo orbital period when e < 0.995 so far-epoch periodic comets stay exact
  if (e < 0.995) {
    const a = q / (1 - e);
    const nRadPerDay = GAUSS_K / Math.pow(a, 1.5);
    const twoPi = Math.PI * 2;
    let M = (nRadPerDay * dtDays) % twoPi;
    if (M > Math.PI) M -= twoPi;
    if (M < -Math.PI) M += twoPi;

    let E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
    for (let iter = 0; iter < 12; iter++) {
      const f = E - e * Math.sin(E) - M;
      const fp = 1 - e * Math.cos(E);
      const dE = f / fp;
      E -= dE;
      if (Math.abs(dE) < 1e-9) break;
    }
    const xOrb = a * (Math.cos(E) - e);
    const yOrb = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);
    const r = Math.hypot(xOrb, yOrb);
    return { xOrb, yOrb, r };
  }

  // Universal variable (Stumpff) solver for near-parabolic (e ≈ 1), exact parabolic (e = 1), and hyperbolic (e > 1)
  const alpha = (1 - e) / q;
  const target = GAUSS_K * dtDays;

  // Exact Barker cubic seed (exact for e = 1, excellent initial guess for e ≈ 1 and e > 1)
  const W = (1.5 * target) / (Math.SQRT2 * Math.pow(q, 1.5));
  const Y = Math.cbrt(W + Math.sqrt(W * W + 1));
  const sBarker = Y - 1 / Y;
  let chi = Math.sqrt(2 * q) * sBarker;

  for (let iter = 0; iter < 18; iter++) {
    const z = alpha * chi * chi;
    // Clamp extreme hyperbolic z to prevent cosh/sinh overflow on ancient/distant comets
    if (z < -600) return null;
    const { c2, c3 } = stumpffC2C3(z);
    const f = q * chi + e * chi * chi * chi * c3 - target;
    const fp = q + e * chi * chi * c2;
    if (!Number.isFinite(f) || !Number.isFinite(fp) || fp <= 1e-12) break;
    const dChi = f / fp;
    chi -= dChi;
    if (Math.abs(dChi) < 1e-8) break;
  }

  const z = alpha * chi * chi;
  if (!Number.isFinite(z) || z < -600) return null;
  const { c2, c3 } = stumpffC2C3(z);
  const xOrb = q - chi * chi * c2;
  const yOrb = Math.sqrt(q * (1 + e)) * chi * (1 - z * c3);
  const r = Math.hypot(xOrb, yOrb);
  if (!Number.isFinite(xOrb) || !Number.isFinite(yOrb) || !Number.isFinite(r) || r <= 0) {
    return null;
  }
  return { xOrb, yOrb, r };
}

interface PlanetaryMoonDef {
  id: string;
  name: string;
  koName: string;
  parentId: 'Mars' | 'Jupiter' | 'Saturn' | 'Uranus' | 'Neptune' | 'Pluto';
  category: string;
  color: string;
  semiMajorKm: number; // Orbital radius around host planet (km)
  periodDays: number; // Sidereal period (negative = retrograde)
  phaseJ2000Deg: number; // Orbital phase at J2000.0
  paDeg: number; // Equatorial plane position angle on sky
  tiltFrac: number; // Apparent ellipse minor/major ratio
  baseMag: number; // Visual magnitude at mean opposition
  refDistAu: number; // Reference opposition distance
}

const PLANETARY_MOONS: PlanetaryMoonDef[] = [
  // Mars Moons (화성 위성)
  {
    id: 'Phobos',
    name: 'Phobos (M I)',
    koName: '포보스',
    parentId: 'Mars',
    category: '화성 위성',
    color: '#FDBA74',
    semiMajorKm: 9376,
    periodDays: 0.31891,
    phaseJ2000Deg: 92.4,
    paDeg: 35,
    tiltFrac: 0.35,
    baseMag: 11.4,
    refDistAu: 0.52,
  },
  {
    id: 'Deimos',
    name: 'Deimos (M II)',
    koName: '데이모스',
    parentId: 'Mars',
    category: '화성 위성',
    color: '#FED7AA',
    semiMajorKm: 23463,
    periodDays: 1.263,
    phaseJ2000Deg: 214.1,
    paDeg: 35,
    tiltFrac: 0.35,
    baseMag: 12.45,
    refDistAu: 0.52,
  },
  // Jupiter Moons (목성 갈릴레이 위성)
  {
    id: 'Io',
    name: 'Io (J I)',
    koName: '이오',
    parentId: 'Jupiter',
    category: '목성 위성 (갈릴레이)',
    color: '#FDE047',
    semiMajorKm: 421800,
    periodDays: 1.769138,
    phaseJ2000Deg: 106.08,
    paDeg: 25,
    tiltFrac: 0.06,
    baseMag: 5.02,
    refDistAu: 4.2,
  },
  {
    id: 'Europa',
    name: 'Europa (J II)',
    koName: '유로파',
    parentId: 'Jupiter',
    category: '목성 위성 (갈릴레이)',
    color: '#E2E8F0',
    semiMajorKm: 671100,
    periodDays: 3.551181,
    phaseJ2000Deg: 175.73,
    paDeg: 25,
    tiltFrac: 0.06,
    baseMag: 5.29,
    refDistAu: 4.2,
  },
  {
    id: 'Ganymede',
    name: 'Ganymede (J III)',
    koName: '가니메데',
    parentId: 'Jupiter',
    category: '목성 위성 (갈릴레이)',
    color: '#FEF3C7',
    semiMajorKm: 1070400,
    periodDays: 7.154553,
    phaseJ2000Deg: 120.56,
    paDeg: 25,
    tiltFrac: 0.06,
    baseMag: 4.61,
    refDistAu: 4.2,
  },
  {
    id: 'Callisto',
    name: 'Callisto (J IV)',
    koName: '칼리스토',
    parentId: 'Jupiter',
    category: '목성 위성 (갈릴레이)',
    color: '#CBD5E1',
    semiMajorKm: 1882700,
    periodDays: 16.689018,
    phaseJ2000Deg: 84.44,
    paDeg: 25,
    tiltFrac: 0.06,
    baseMag: 5.65,
    refDistAu: 4.2,
  },
  // Saturn Moons (토성 주요 6대 위성 — JPL SAT441 3D 좌표 연동)
  {
    id: 'Titan',
    name: 'Titan (S VI)',
    koName: '타이탄',
    parentId: 'Saturn',
    category: '토성 위성',
    color: '#F59E0B',
    semiMajorKm: 1221941,
    periodDays: 15.945448,
    phaseJ2000Deg: 163.3,
    paDeg: 4,
    tiltFrac: 0.11,
    baseMag: 8.4,
    refDistAu: 8.5,
  },
  {
    id: 'Rhea',
    name: 'Rhea (S V)',
    koName: '레아',
    parentId: 'Saturn',
    category: '토성 위성',
    color: '#34D399',
    semiMajorKm: 527214,
    periodDays: 4.517503,
    phaseJ2000Deg: 42.8,
    paDeg: 4,
    tiltFrac: 0.11,
    baseMag: 9.7,
    refDistAu: 8.5,
  },
  {
    id: 'Dione',
    name: 'Dione (S IV)',
    koName: '디오네',
    parentId: 'Saturn',
    category: '토성 위성',
    color: '#C084FC',
    semiMajorKm: 377654,
    periodDays: 2.736915,
    phaseJ2000Deg: 0,
    paDeg: 4,
    tiltFrac: 0.11,
    baseMag: 10.4,
    refDistAu: 8.5,
  },
  {
    id: 'Tethys',
    name: 'Tethys (S III)',
    koName: '테티스',
    parentId: 'Saturn',
    category: '토성 위성',
    color: '#A5B4FC',
    semiMajorKm: 294975,
    periodDays: 1.887802,
    phaseJ2000Deg: 0,
    paDeg: 4,
    tiltFrac: 0.11,
    baseMag: 10.2,
    refDistAu: 8.5,
  },
  {
    id: 'Enceladus',
    name: 'Enceladus (S II)',
    koName: '엔셀라두스',
    parentId: 'Saturn',
    category: '토성 위성',
    color: '#67E8F9',
    semiMajorKm: 238400,
    periodDays: 1.370218,
    phaseJ2000Deg: 112.5,
    paDeg: 4,
    tiltFrac: 0.11,
    baseMag: 11.7,
    refDistAu: 8.5,
  },
  {
    id: 'Iapetus',
    name: 'Iapetus (S VIII)',
    koName: '이아페투스',
    parentId: 'Saturn',
    category: '토성 위성',
    color: '#F472B6',
    semiMajorKm: 3558937,
    periodDays: 79.330183,
    phaseJ2000Deg: 0,
    paDeg: 15,
    tiltFrac: 0.25,
    baseMag: 11.0,
    refDistAu: 8.5,
  },
  // Uranus Moons (천왕성 위성)
  {
    id: 'Titania',
    name: 'Titania (U III)',
    koName: '티타니아',
    parentId: 'Uranus',
    category: '천왕성 위성',
    color: '#A5F3FC',
    semiMajorKm: 435910,
    periodDays: 8.706234,
    phaseJ2000Deg: 64.2,
    paDeg: 82,
    tiltFrac: 0.65,
    baseMag: 13.9,
    refDistAu: 18.2,
  },
  {
    id: 'Oberon',
    name: 'Oberon (U IV)',
    koName: '오베론',
    parentId: 'Uranus',
    category: '천왕성 위성',
    color: '#CFFAFE',
    semiMajorKm: 583520,
    periodDays: 13.463234,
    phaseJ2000Deg: 198.7,
    paDeg: 82,
    tiltFrac: 0.65,
    baseMag: 14.1,
    refDistAu: 18.2,
  },
  // Neptune Moon (해왕성 위성)
  {
    id: 'Triton',
    name: 'Triton (N I)',
    koName: '트리톤',
    parentId: 'Neptune',
    category: '해왕성 위성 (역행)',
    color: '#BAE6FD',
    semiMajorKm: 354759,
    periodDays: -5.876854,
    phaseJ2000Deg: 215.4,
    paDeg: 38,
    tiltFrac: 0.38,
    baseMag: 13.47,
    refDistAu: 29.0,
  },
  // Pluto Moon (명왕성 위성)
  {
    id: 'Charon',
    name: 'Charon (P I)',
    koName: '카론',
    parentId: 'Pluto',
    category: '명왕성 위성',
    color: '#E9D5FF',
    semiMajorKm: 19591,
    periodDays: 6.38723,
    phaseJ2000Deg: 141.0,
    paDeg: 48,
    tiltFrac: 0.55,
    baseMag: 16.8,
    refDistAu: 33.0,
  },
];

// Mean obliquity of the ecliptic at J2000.0 (IAU 1976).
const ECL_J2000_DEG = 23.4392911;

/**
 * Observer used for the Moon's topocentric parallax (up to ~1°). Set by the app whenever the
 * observing site changes; null = geocentric positions.
 */
let solarObserver: { latDeg: number; lonDeg: number } | null = null;

export function setSolarSystemObserver(latDeg: number, lonDeg: number): void {
  if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg)) return;
  if (solarObserver && solarObserver.latDeg === latDeg && solarObserver.lonDeg === lonDeg) return;
  solarObserver = { latDeg, lonDeg };
}

/**
 * Geocentric -> topocentric equatorial coordinates (Meeus ch. 40), equinox of date.
 * `lstDeg` is the local sidereal time, `distEarthRadii` the geocentric distance.
 */
function applyTopocentricParallax(
  raDeg: number,
  decDeg: number,
  distEarthRadii: number,
  lstDeg: number,
  latDeg: number
): { ra: number; dec: number } {
  const sinPi = 1 / Math.max(1.5, distEarthRadii);
  // Geocentric latitude and distance from Earth's centre (WGS-84 flattening).
  const phi = latDeg * DEG2RAD;
  const u = Math.atan(0.99664719 * Math.tan(phi));
  const rhoSinPhi = 0.99664719 * Math.sin(u);
  const rhoCosPhi = Math.cos(u);
  const ra = raDeg * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  const H = lstDeg * DEG2RAD - ra;
  const denom = Math.cos(dec) - rhoCosPhi * sinPi * Math.cos(H);
  const dRa = Math.atan2(-rhoCosPhi * sinPi * Math.sin(H), denom);
  const decTopo = Math.atan2((Math.sin(dec) - rhoSinPhi * sinPi) * Math.cos(dRa), denom);
  return { ra: norm360((ra + dRa) * RAD2DEG), dec: decTopo * RAD2DEG };
}

function eclipticToEquatorial(
  lonDeg: number,
  latDeg: number,
  eclDeg: number
): { ra: number; dec: number } {
  const lon = lonDeg * DEG2RAD;
  const lat = latDeg * DEG2RAD;
  const ecl = eclDeg * DEG2RAD;

  const x = Math.cos(lat) * Math.cos(lon);
  const y = Math.cos(lat) * Math.sin(lon);
  const z = Math.sin(lat);

  const xe = x;
  const ye = y * Math.cos(ecl) - z * Math.sin(ecl);
  const ze = y * Math.sin(ecl) + z * Math.cos(ecl);

  return {
    ra: norm360(Math.atan2(ye, xe) * RAD2DEG),
    dec: Math.atan2(ze, Math.hypot(xe, ye)) * RAD2DEG,
  };
}

/**
 * Compute real-time geocentric apparent positions (RA, Dec, visual mag, distance, phase)
 * for Sun, Moon, 7 major planets, 5 dwarf planets, 7 major asteroids, and 7 major planetary moons.
 */
// The chart renderer, footer, sidebars and inspectors all ask for the same instant several
// times per frame (5+ calls); with a synced MPC comet list each call walks ~1000 orbits.
// Memoise the last result; it is invalidated by time, observer or element-set changes.
let bodiesCache: {
  timestampMs: number;
  observer: { latDeg: number; lonDeg: number } | null;
  minor: unknown;
  comets: unknown;
  bodies: SolarSystemBody[];
} | null = null;

export function getSolarSystemBodies(timestampMs: number): SolarSystemBody[] {
  const c = bodiesCache;
  if (
    c &&
    c.timestampMs === timestampMs &&
    c.observer === solarObserver &&
    c.minor === effectiveMinorBodyElements &&
    c.comets === effectiveCometElements
  ) {
    return c.bodies.slice();
  }
  const bodies = computeSolarSystemBodies(timestampMs);
  bodiesCache = {
    timestampMs,
    observer: solarObserver,
    minor: effectiveMinorBodyElements,
    comets: effectiveCometElements,
    bodies,
  };
  return bodies.slice();
}

function computeSolarSystemBodies(timestampMs: number): SolarSystemBody[] {
  // Days since 2000 Jan 0.0 UT (JD 2451543.5)
  const jd = timestampMs / 86400000 + 2440587.5;
  const d = jd - 2451543.5;
  const dJ2000 = jd - J2000_JD;
  const ecl = 23.4393 - 3.563e-7 * d; // Obliquity of the ecliptic (of date)
  // Schlyter's Sun/Moon/planet elements give positions for the ecliptic & equinox OF DATE,
  // while the star catalog, DSOs and the JPL/MPC asteroid & comet elements are J2000.
  // Mixing them put every planet ~0.37° (2026) off against the stars and added the of-date
  // Sun vector to J2000 asteroid/comet vectors. Everything below is returned in J2000.
  const Tcy = dJ2000 / 36525;
  const precLonDeg = (5029.0966 * Tcy + 1.11113 * Tcy * Tcy) / 3600; // general precession in longitude

  // 1. Sun
  const wSun = norm360(282.9404 + 4.70935e-5 * d);
  const eSun = 0.016709 - 1.151e-9 * d;
  const MSun = norm360(356.047 + 0.9856002585 * d);
  const ESun = solveKepler(MSun, eSun);
  const xvSun = Math.cos(ESun) - eSun;
  const yvSun = Math.sqrt(1 - eSun * eSun) * Math.sin(ESun);
  const vSun = Math.atan2(yvSun, xvSun) * RAD2DEG;
  const rSun = Math.hypot(xvSun, yvSun);
  const lonSun = norm360(vSun + wSun);

  // Geocentric Sun in the J2000 ecliptic frame (used for all heliocentric -> geocentric sums)
  const lonSunJ2000 = norm360(lonSun - precLonDeg);
  const xs = rSun * Math.cos(lonSunJ2000 * DEG2RAD);
  const ys = rSun * Math.sin(lonSunJ2000 * DEG2RAD);
  const sunEq = eclipticToEquatorial(lonSunJ2000, 0, ECL_J2000_DEG);

  const bodies: SolarSystemBody[] = [
    {
      id: 'Sun',
      name: 'Sun',
      koName: '태양',
      symbol: '☉',
      color: '#FDE047',
      group: 'star',
      category: '태양 (항성)',
      ra: sunEq.ra,
      dec: sunEq.dec,
      mag: -26.74,
      distAu: Number(rSun.toFixed(4)),
      phasePct: 100,
      elongationDeg: 0,
    },
  ];

  // 2. Moon (with primary lunar perturbations)
  const NM = norm360(125.1228 - 0.0529538083 * d);
  const iM = 5.1454;
  const wM = norm360(318.0634 + 0.1643573223 * d);
  const aM = 60.2666; // Earth radii
  const eM = 0.0549;
  const MM = norm360(115.3654 + 13.0649929509 * d);
  const EM = solveKepler(MM, eM);
  const xvM = aM * (Math.cos(EM) - eM);
  const yvM = aM * Math.sqrt(1 - eM * eM) * Math.sin(EM);
  const vM = Math.atan2(yvM, xvM) * RAD2DEG;
  const rM = Math.hypot(xvM, yvM);

  const nMRad = NM * DEG2RAD;
  const vwMRad = (vM + wM) * DEG2RAD;
  const iMRad = iM * DEG2RAD;

  const xhM =
    rM * (Math.cos(nMRad) * Math.cos(vwMRad) - Math.sin(nMRad) * Math.sin(vwMRad) * Math.cos(iMRad));
  const yhM =
    rM * (Math.sin(nMRad) * Math.cos(vwMRad) + Math.cos(nMRad) * Math.sin(vwMRad) * Math.cos(iMRad));
  const zhM = rM * (Math.sin(vwMRad) * Math.sin(iMRad));

  let lonM = norm360(Math.atan2(yhM, xhM) * RAD2DEG);
  let latM = Math.atan2(zhM, Math.hypot(xhM, yhM)) * RAD2DEG;

  const Ls = norm360(MSun + wSun);
  const Lm = norm360(MM + wM + NM);
  const Dm = norm360(Lm - Ls);
  const Fm = norm360(Lm - NM);

  lonM = norm360(
    lonM -
      1.274 * Math.sin((MM - 2 * Dm) * DEG2RAD) +
      0.658 * Math.sin(2 * Dm * DEG2RAD) -
      0.186 * Math.sin(MSun * DEG2RAD) -
      0.059 * Math.sin((2 * MM - 2 * Dm) * DEG2RAD) -
      0.057 * Math.sin((MM - 2 * Dm + MSun) * DEG2RAD) +
      0.053 * Math.sin((MM + 2 * Dm) * DEG2RAD) +
      0.046 * Math.sin((2 * Dm - MSun) * DEG2RAD) +
      0.041 * Math.sin((MM - MSun) * DEG2RAD) -
      0.035 * Math.sin(Dm * DEG2RAD) -
      0.031 * Math.sin((MM + MSun) * DEG2RAD)
  );
  latM =
    latM -
    0.173 * Math.sin((Fm - 2 * Dm) * DEG2RAD) -
    0.055 * Math.sin((MM - Fm - 2 * Dm) * DEG2RAD) -
    0.046 * Math.sin((MM + Fm - 2 * Dm) * DEG2RAD) +
    0.033 * Math.sin((Fm + 2 * Dm) * DEG2RAD);

  // Of-date geocentric -> topocentric (observer parallax, up to ~1°) -> J2000
  let moonEqDate = eclipticToEquatorial(lonM, latM, ecl);
  if (solarObserver) {
    moonEqDate = applyTopocentricParallax(
      moonEqDate.ra,
      moonEqDate.dec,
      rM,
      getLSTDeg(timestampMs, solarObserver.lonDeg),
      solarObserver.latDeg
    );
  }
  const moonJ2000 = precessDateToJ2000(moonEqDate.ra, moonEqDate.dec, jd);
  const moonEq = { ra: moonJ2000.raDeg, dec: moonJ2000.decDeg };
  const moonElong =
    Math.acos(
      Math.max(-1, Math.min(1, Math.cos((lonM - lonSun) * DEG2RAD) * Math.cos(latM * DEG2RAD)))
    ) * RAD2DEG;
  const moonPhasePct = ((1 - Math.cos(moonElong * DEG2RAD)) / 2) * 100;
  const moonAgeDays = (norm360(lonM - lonSun) / 360) * 29.530588;
  const phaseAngleDeg = 180 - moonElong;
  const moonMag = -12.74 + 0.026 * phaseAngleDeg + 4e-9 * Math.pow(phaseAngleDeg, 4);

  bodies.push({
    id: 'Moon',
    name: 'Moon',
    koName: '달',
    symbol: '☽',
    color: '#E2E8F0',
    group: 'moon',
    parentId: 'Earth',
    category: `지구 위성 · 월령 ${moonAgeDays.toFixed(1)}일`,
    ra: moonEq.ra,
    dec: moonEq.dec,
    mag: Number(moonMag.toFixed(1)),
    distAu: Number(((rM * 6378.14) / KM_PER_AU).toFixed(5)),
    phasePct: Math.round(moonPhasePct),
    elongationDeg: Number(moonElong.toFixed(1)),
  });

  // Mean anomalies for Jupiter/Saturn/Uranus mutual perturbations
  const Mj = norm360(19.895 + 0.0830853001 * d);
  const Ms = norm360(316.967 + 0.0334442282 * d);
  const Mu = norm360(142.5905 + 0.011725806 * d);

  const moonsByParent = new Map<string, PlanetaryMoonDef[]>();
  for (const m of PLANETARY_MOONS) {
    const list = moonsByParent.get(m.parentId);
    if (list) list.push(m);
    else moonsByParent.set(m.parentId, [m]);
  }

  // 3. Planets, Dwarf Planets, Asteroids — with each planet's moons immediately following their host
  const allKeplerBodies = [...PLANET_ELEMENTS, ...effectiveMinorBodyElements];
  for (const el of allKeplerBodies) {
    const dt = el.epochJd ? jd - el.epochJd : d;
    const N = norm360(el.N0 + el.Nd * dt);
    const inc = el.i0 + el.id_ * dt;
    const w = norm360(el.w0 + el.wd * dt);
    const a = el.a0 + el.ad * dt;
    const e = el.e0 + el.ed * dt;
    const M = norm360(el.M0 + el.Md * dt);

    const E = solveKepler(M, e);
    const xv = a * (Math.cos(E) - e);
    const yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const v = Math.atan2(yv, xv) * RAD2DEG;
    const r = Math.hypot(xv, yv);

    const nRad = N * DEG2RAD;
    const vwRad = (v + w) * DEG2RAD;
    const iRad = inc * DEG2RAD;

    const xh =
      r * (Math.cos(nRad) * Math.cos(vwRad) - Math.sin(nRad) * Math.sin(vwRad) * Math.cos(iRad));
    const yh =
      r * (Math.sin(nRad) * Math.cos(vwRad) + Math.cos(nRad) * Math.sin(vwRad) * Math.cos(iRad));
    const zh = r * (Math.sin(vwRad) * Math.sin(iRad));

    let lonHelio = norm360(Math.atan2(yh, xh) * RAD2DEG);
    let latHelio = Math.atan2(zh, Math.hypot(xh, yh)) * RAD2DEG;

    if (el.id === 'Jupiter') {
      lonHelio +=
        -0.332 * Math.sin((2 * Mj - 5 * Ms - 67.6) * DEG2RAD) -
        0.056 * Math.sin((2 * Mj - 2 * Ms + 21) * DEG2RAD) +
        0.042 * Math.sin((3 * Mj - 5 * Ms + 21) * DEG2RAD);
    } else if (el.id === 'Saturn') {
      lonHelio +=
        0.812 * Math.sin((2 * Mj - 5 * Ms - 67.6) * DEG2RAD) -
        0.229 * Math.cos((2 * Mj - 4 * Ms - 2) * DEG2RAD) +
        0.119 * Math.sin((Mj - 2 * Ms - 3) * DEG2RAD);
      latHelio += -0.02 * Math.cos((2 * Mj - 4 * Ms - 2) * DEG2RAD);
    } else if (el.id === 'Uranus') {
      lonHelio +=
        0.04 * Math.sin((Ms - 2 * Mu + 6) * DEG2RAD) +
        0.035 * Math.sin((Ms - 3 * Mu + 33) * DEG2RAD);
    }

    // Schlyter planet elements (no epochJd) are of date -> J2000 ecliptic. JPL/MPC minor-body
    // elements (epochJd set) are already referred to the J2000 ecliptic.
    if (!el.epochJd) {
      lonHelio = norm360(lonHelio - precLonDeg);
    }

    const xhCorr = r * Math.cos(latHelio * DEG2RAD) * Math.cos(lonHelio * DEG2RAD);
    const yhCorr = r * Math.cos(latHelio * DEG2RAD) * Math.sin(lonHelio * DEG2RAD);
    const zhCorr = r * Math.sin(latHelio * DEG2RAD);

    // Geocentric ecliptic coordinates
    const xg = xhCorr + xs;
    const yg = yhCorr + ys;
    const zg = zhCorr;

    const distAu = Math.hypot(xg, yg, zg);
    const lonGeo = norm360(Math.atan2(yg, xg) * RAD2DEG);
    const latGeo = Math.atan2(zg, Math.hypot(xg, yg)) * RAD2DEG;
    const eq = eclipticToEquatorial(lonGeo, latGeo, ECL_J2000_DEG);

    // Phase angle & visual magnitude
    const cosFv = Math.max(-1, Math.min(1, (r * r + distAu * distAu - rSun * rSun) / (2 * r * distAu)));
    const fv = Math.acos(cosFv) * RAD2DEG;
    const phasePct = Math.round(((1 + cosFv) / 2) * 100);
    const cosElong = Math.max(
      -1,
      Math.min(1, (rSun * rSun + distAu * distAu - r * r) / (2 * rSun * distAu))
    );
    const elong = Math.acos(cosElong) * RAD2DEG;

    let mag = el.H0 + 5 * Math.log10(Math.max(0.01, r * distAu));
    if (el.id === 'Mercury') {
      mag += 0.027 * fv + 2.2e-13 * Math.pow(fv, 6);
    } else if (el.id === 'Venus') {
      mag += 0.013 * fv + 4.2e-7 * Math.pow(fv, 3);
    } else if (el.id === 'Mars') {
      mag += 0.016 * fv;
    } else if (el.id === 'Jupiter') {
      mag += 0.005 * fv;
    } else if (el.id === 'Saturn') {
      mag += 0.044 * fv - 0.6;
    } else if (el.slopeG !== undefined) {
      // IAU H-G phase curve for asteroids & dwarf planets
      const fvRad = fv * DEG2RAD;
      const tanHalf = Math.tan(fvRad / 2);
      const phi1 = Math.exp(-3.33 * Math.pow(tanHalf, 0.63));
      const phi2 = Math.exp(-1.87 * Math.pow(tanHalf, 1.22));
      const G = el.slopeG;
      mag -= 2.5 * Math.log10(Math.max(1e-4, (1 - G) * phi1 + G * phi2));
    }

    const body: SolarSystemBody = {
      id: el.id,
      name: el.name,
      koName: el.koName,
      symbol: el.symbol,
      color: el.color,
      group: el.group,
      category: el.category,
      ra: eq.ra,
      dec: eq.dec,
      mag: Number(mag.toFixed(1)),
      distAu: Number(distAu.toFixed(3)),
      phasePct,
      elongationDeg: Number(elong.toFixed(1)),
    };
    bodies.push(body);

    // Emit this host body's moons right after it (e.g. Mars -> Phobos/Deimos -> Jupiter -> Io/Europa/...)
    const hostMoons = moonsByParent.get(el.id);
    if (hostMoons) {
      // For Jupiter's 4 Galilean satellites and Saturn's 6 major satellites,
      // use exact 3D coordinates aligned with each planet's IAU north pole position angle
      // so the main star chart matches the Jupiter & Saturn simulators 1:1.
      const jupSys = el.id === 'Jupiter' ? computeJupiterSystem(timestampMs) : null;
      const jupMoonMap = jupSys
        ? new Map(jupSys.moons.map((gm) => [gm.id as string, gm]))
        : null;
      const jupCosP = jupSys ? Math.cos(jupSys.northPolePaDeg * DEG2RAD) : 1;
      const jupSinP = jupSys ? Math.sin(jupSys.northPolePaDeg * DEG2RAD) : 0;
      const jupRjDeg = jupSys
        ? ((JUPITER_EQ_RADIUS_KM / KM_PER_AU) / Math.max(0.3, body.distAu)) * RAD2DEG
        : 0;

      const satSys = el.id === 'Saturn' ? computeSaturnSystem(timestampMs) : null;
      const satMoonMap = satSys
        ? new Map(satSys.moons.map((sm) => [sm.id as string, sm]))
        : null;
      const satCosP = satSys ? Math.cos(satSys.northPolePaDeg * DEG2RAD) : 1;
      const satSinP = satSys ? Math.sin(satSys.northPolePaDeg * DEG2RAD) : 0;
      const satRsDeg = satSys
        ? ((SATURN_EQ_RADIUS_KM / KM_PER_AU) / Math.max(0.3, body.distAu)) * RAD2DEG
        : 0;

      for (const m of hostMoons) {
        const gm = jupMoonMap?.get(m.id);
        const sm = satMoonMap?.get(m.id);
        let dEastDeg: number;
        let dNorthDeg: number;
        let moonMag: number;

        if (gm && jupSys) {
          // Camera frame (+x West, +y North) rotated by Jupiter's North Pole PA into sky (East, North)
          dEastDeg = (-gm.x * jupCosP + gm.y * jupSinP) * jupRjDeg;
          dNorthDeg = (gm.x * jupSinP + gm.y * jupCosP) * jupRjDeg;
          moonMag = gm.mag;
        } else if (sm && satSys) {
          // Camera frame (+x West, +y North) rotated by Saturn's North Pole PA into sky (East, North)
          dEastDeg = (-sm.x * satCosP + sm.y * satSinP) * satRsDeg;
          dNorthDeg = (sm.x * satSinP + sm.y * satCosP) * satRsDeg;
          moonMag = sm.mag;
        } else {
          const angRad = (m.phaseJ2000Deg + (dJ2000 / m.periodDays) * 360) * DEG2RAD;
          const maxSepDeg = ((m.semiMajorKm / KM_PER_AU) / Math.max(0.3, body.distAu)) * RAD2DEG;

          // Projected offset in equatorial plane (x along orbit line, y perpendicular)
          const xOrb = Math.sin(angRad) * maxSepDeg;
          const yOrb = Math.cos(angRad) * maxSepDeg * m.tiltFrac;
          const paRad = m.paDeg * DEG2RAD;

          // Rotate by equatorial PA into sky East/North offsets
          dEastDeg = xOrb * Math.cos(paRad) - yOrb * Math.sin(paRad);
          dNorthDeg = xOrb * Math.sin(paRad) + yOrb * Math.cos(paRad);
          moonMag = m.baseMag + 5 * Math.log10(Math.max(0.25, body.distAu / m.refDistAu));
        }

        const cosDec = Math.max(0.15, Math.cos(body.dec * DEG2RAD));
        const ra = norm360(body.ra + dEastDeg / cosDec);
        const dec = Math.max(-89.9, Math.min(89.9, body.dec + dNorthDeg));

        bodies.push({
          id: m.id,
          name: m.name,
          koName: m.koName,
          symbol: '•',
          color: m.color,
          group: 'moon',
          parentId: m.parentId,
          category: m.category,
          ra,
          dec,
          mag: Number(moonMag.toFixed(1)),
          distAu: body.distAu,
          phasePct: body.phasePct,
          elongationDeg: body.elongationDeg,
        });
      }
    }
  }

  // 4. Comets (Built-in notable comets + MPC cometels.json.gz / Soft00Cmt.txt / CometEls.txt)
  for (const comet of effectiveCometElements) {
    if (isDisappearedComet(comet.name, comet.orbitType)) continue;
    const dtDays = jd - comet.tpJd;
    const vec = computeSunCometVectorGeometry(
      comet,
      jd,
      { xs, ys, zs: 0, rSun },
      ECL_J2000_DEG
    );
    if (!vec) continue;

    // Standard MPC total comet visual magnitude: m1 = H + 5*log10(Δ) + 2.5*K*log10(r)
    const magRaw =
      comet.H0 +
      5 * Math.log10(Math.max(0.01, vec.distAu)) +
      2.5 * comet.K0 * Math.log10(Math.max(0.05, vec.helioDistAu));
    const mag = Math.max(-5, Math.min(28, Number.isFinite(magRaw) ? magRaw : 18));

    const orbitLabel =
      comet.orbitType === 'P'
        ? '주기혜성'
        : comet.orbitType === 'I'
        ? '성간혜성'
        : comet.e > 1.0005
        ? '쌍곡선 혜성'
        : '장주기 혜성';

    bodies.push({
      id: comet.id,
      name: comet.name,
      koName: resolveCometKoName(comet.name, comet.koName),
      symbol: '☄',
      color: '#67E8F9',
      group: 'comet',
      category: `혜성 (${orbitLabel})`,
      ra: vec.raDeg,
      dec: vec.decDeg,
      mag: Number(mag.toFixed(1)),
      distAu: Number(vec.distAu.toFixed(3)),
      helioDistAu: Number(vec.helioDistAu.toFixed(3)),
      phasePct: vec.phasePct,
      elongationDeg: Number(vec.elongationDeg.toFixed(1)),
      tailPaDeg: Number(vec.tailPaDeg.toFixed(1)),
      cometVector: vec.cometVector,
      perihelionIso: comet.tpIso,
      perihelionDeltaDays: Math.round(Math.abs(dtDays)),
      cometOrbitType: comet.orbitType,
      eccentricity: Number(comet.e.toFixed(5)),
    });
  }

  return bodies;
}

export interface SolarSystemOrbitTrack {
  id: string;
  koName: string;
  color: string;
  group: 'star' | 'moon' | 'planet';
  isPlanetaryMoon?: boolean;
  /** Apparent geocentric sky path before current observation time */
  pastPoints: { raDeg: number; decDeg: number }[];
  /** Apparent geocentric sky path after current observation time */
  futurePoints: { raDeg: number; decDeg: number }[];
}

const ORBIT_SPAN_CONFIG: Record<string, { halfSpanDays: number; stepsPerSide: number }> = {
  Sun: { halfSpanDays: 182.62, stepsPerSide: 48 },
  Moon: { halfSpanDays: 13.66, stepsPerSide: 40 },
  Mercury: { halfSpanDays: 58, stepsPerSide: 36 },
  Venus: { halfSpanDays: 150, stepsPerSide: 44 },
  Mars: { halfSpanDays: 220, stepsPerSide: 48 },
  Jupiter: { halfSpanDays: 260, stepsPerSide: 40 },
  Saturn: { halfSpanDays: 365, stepsPerSide: 36 },
  Uranus: { halfSpanDays: 540, stepsPerSide: 32 },
  Neptune: { halfSpanDays: 540, stepsPerSide: 32 },
};

let cachedOrbitBucket = Number.NaN;
let cachedOrbitTracks: SolarSystemOrbitTrack[] = [];

/**
 * Compute apparent geocentric orbital paths across the sky for Sun, Moon, 7 major planets,
 * and major planetary moons around timestampMs. Cached in 3-hour buckets for 60fps panning.
 */
export function getSolarSystemOrbitTracks(timestampMs: number): SolarSystemOrbitTrack[] {
  // Quantize to 3-hour buckets so dragging/zooming never recomputes ephemerides
  const bucket = Math.round(timestampMs / (3 * 3600 * 1000));
  if (bucket === cachedOrbitBucket && cachedOrbitTracks.length > 0) {
    return cachedOrbitTracks;
  }

  const baseMs = bucket * 3 * 3600 * 1000;
  const nowBodies = getSolarSystemBodies(baseMs);
  const bodyById = new Map(nowBodies.map((b) => [b.id, b]));
  const tracks: SolarSystemOrbitTrack[] = [];

  // 1. Sun, Moon, and Major Planets apparent geocentric tracks
  const trackIds = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];

  // Sample each body's own optimal time window so fast bodies (Moon/Mercury) stay silky smooth
  const DAY_MS = 86400000;
  for (const id of trackIds) {
    const cfg = ORBIT_SPAN_CONFIG[id];
    const meta = bodyById.get(id);
    if (!cfg || !meta) continue;
    const pastPts: { raDeg: number; decDeg: number }[] = [];
    const futurePts: { raDeg: number; decDeg: number }[] = [];

    for (let s = -cfg.stepsPerSide; s <= cfg.stepsPerSide; s++) {
      const tMs = baseMs + (s / cfg.stepsPerSide) * cfg.halfSpanDays * DAY_MS;
      const sample = getSolarSystemBodies(tMs).find((b) => b.id === id);
      if (!sample) continue;
      const pt = { raDeg: sample.ra, decDeg: sample.dec };
      if (s <= 0) pastPts.push(pt);
      if (s >= 0) futurePts.push(pt);
    }

    tracks.push({
      id: meta.id,
      koName: meta.koName,
      color: meta.color,
      group: meta.group === 'star' ? 'star' : meta.group === 'moon' ? 'moon' : 'planet',
      pastPoints: pastPts,
      futurePoints: futurePts,
    });
  }

  // 2. Planetary Moon closed orbital ellipses around their host planet at current epoch
  const jd = baseMs / DAY_MS + 2440587.5;
  const dJ2000 = jd - J2000_JD;
  const satSysOrbit = computeSaturnSystem(baseMs);
  const jupSysOrbit = computeJupiterSystem(baseMs);
  for (const m of PLANETARY_MOONS) {
    const parent = bodyById.get(m.parentId);
    if (!parent) continue;
    const maxSepDeg = ((m.semiMajorKm / KM_PER_AU) / Math.max(0.3, parent.distAu)) * RAD2DEG;
    const cosDec = Math.max(0.15, Math.cos(parent.dec * DEG2RAD));
    const pts: { raDeg: number; decDeg: number }[] = [];
    const steps = 48;

    if (m.parentId === 'Saturn' && m.id !== 'Iapetus') {
      const cosP = Math.cos(satSysOrbit.northPolePaDeg * DEG2RAD);
      const sinP = Math.sin(satSysOrbit.northPolePaDeg * DEG2RAD);
      const sinB = Math.sin(satSysOrbit.ringTiltDeg * DEG2RAD);
      for (let i = 0; i <= steps; i++) {
        const angRad = (i / steps) * Math.PI * 2;
        const xCam = Math.cos(angRad) * maxSepDeg;
        const yCam = Math.sin(angRad) * maxSepDeg * sinB;
        const dEastDeg = -xCam * cosP + yCam * sinP;
        const dNorthDeg = xCam * sinP + yCam * cosP;
        pts.push({
          raDeg: norm360(parent.ra + dEastDeg / cosDec),
          decDeg: Math.max(-89.9, Math.min(89.9, parent.dec + dNorthDeg)),
        });
      }
    } else if (m.parentId === 'Saturn' && m.id === 'Iapetus') {
      // Sample Iapetus's inclined 15.8° orbit over one full 79.33-day period around baseMs
      const satRsDeg = ((SATURN_EQ_RADIUS_KM / KM_PER_AU) / Math.max(0.3, parent.distAu)) * RAD2DEG;
      const cosP = Math.cos(satSysOrbit.northPolePaDeg * DEG2RAD);
      const sinP = Math.sin(satSysOrbit.northPolePaDeg * DEG2RAD);
      for (let i = 0; i <= steps; i++) {
        const sampleSys = computeSaturnSystem(baseMs + (i / steps) * m.periodDays * DAY_MS);
        const im = sampleSys.moons.find((mm) => mm.id === 'Iapetus');
        if (!im) continue;
        const dEastDeg = (-im.x * cosP + im.y * sinP) * satRsDeg;
        const dNorthDeg = (im.x * sinP + im.y * cosP) * satRsDeg;
        pts.push({
          raDeg: norm360(parent.ra + dEastDeg / cosDec),
          decDeg: Math.max(-89.9, Math.min(89.9, parent.dec + dNorthDeg)),
        });
      }
    } else if (m.parentId === 'Jupiter') {
      const cosP = Math.cos(jupSysOrbit.northPolePaDeg * DEG2RAD);
      const sinP = Math.sin(jupSysOrbit.northPolePaDeg * DEG2RAD);
      const sinB = Math.sin(jupSysOrbit.subEarthLatDeg * DEG2RAD);
      for (let i = 0; i <= steps; i++) {
        const angRad = (i / steps) * Math.PI * 2;
        const xCam = Math.cos(angRad) * maxSepDeg;
        const yCam = Math.sin(angRad) * maxSepDeg * sinB;
        const dEastDeg = -xCam * cosP + yCam * sinP;
        const dNorthDeg = xCam * sinP + yCam * cosP;
        pts.push({
          raDeg: norm360(parent.ra + dEastDeg / cosDec),
          decDeg: Math.max(-89.9, Math.min(89.9, parent.dec + dNorthDeg)),
        });
      }
    } else {
      const paRad = m.paDeg * DEG2RAD;
      const curAngDeg = m.phaseJ2000Deg + (dJ2000 / m.periodDays) * 360;
      for (let i = 0; i <= steps; i++) {
        const angRad = (curAngDeg + (i / steps) * 360) * DEG2RAD;
        const xOrb = Math.sin(angRad) * maxSepDeg;
        const yOrb = Math.cos(angRad) * maxSepDeg * m.tiltFrac;
        const dEastDeg = xOrb * Math.cos(paRad) - yOrb * Math.sin(paRad);
        const dNorthDeg = xOrb * Math.sin(paRad) + yOrb * Math.cos(paRad);
        pts.push({
          raDeg: norm360(parent.ra + dEastDeg / cosDec),
          decDeg: Math.max(-89.9, Math.min(89.9, parent.dec + dNorthDeg)),
        });
      }
    }
    tracks.push({
      id: m.id,
      koName: m.koName,
      color: m.color,
      group: 'moon',
      isPlanetaryMoon: true,
      pastPoints: [],
      futurePoints: pts,
    });
  }

  cachedOrbitBucket = bucket;
  cachedOrbitTracks = tracks;
  return tracks;
}

export interface SolarTrailDayPoint {
  dayOffset: number;
  timestampMs: number;
  dateLabel: string;
  raDeg: number;
  decDeg: number;
}

export interface SolarSystemDailyTrail {
  bodyId: string;
  koName: string;
  name: string;
  symbol: string;
  color: string;
  startMs: number;
  days: number;
  curvePoints: { raDeg: number; decDeg: number }[];
  dailyPoints: SolarTrailDayPoint[];
  centerRaDeg: number;
  centerDecDeg: number;
  spanDeg: number;
}

const dailyTrailCache = new Map<string, SolarSystemDailyTrail>();

function formatMonthDayLabel(timestampMs: number): string {
  const dt = new Date(timestampMs);
  return `${dt.getMonth() + 1}/${dt.getDate()}`;
}

/**
 * Compute a forward daily trajectory (day 0 through +days) for any Solar System body
 * anchored at startMs (e.g. today's date), with smooth sub-daily curve points and exact daily date markers.
 */
export function getSolarSystemDailyTrail(
  bodyId: string,
  startMs: number,
  days = 10
): SolarSystemDailyTrail | null {
  const minuteBucket = Math.floor(startMs / 60000);
  const cacheKey = `${bodyId}:${minuteBucket}:${days}`;
  const cached = dailyTrailCache.get(cacheKey);
  if (cached) return cached;

  const anchorMs = minuteBucket * 60000;
  const startBody = getSolarSystemBodies(anchorMs).find((b) => b.id === bodyId);
  if (!startBody) return null;

  const DAY_MS = 86400000;
  const isPlanetaryMoon = startBody.group === 'moon' && startBody.id !== 'Moon';
  const subStepsPerDay = isPlanetaryMoon ? 24 : 6;
  const totalSubSteps = days * subStepsPerDay;

  const curvePoints: { raDeg: number; decDeg: number }[] = [];
  const dailyPoints: SolarTrailDayPoint[] = [];

  for (let s = 0; s <= totalSubSteps; s++) {
    const tMs = anchorMs + (s / subStepsPerDay) * DAY_MS;
    const sample = getSolarSystemBodies(tMs).find((b) => b.id === bodyId);
    if (!sample) continue;

    curvePoints.push({ raDeg: sample.ra, decDeg: sample.dec });

    if (s % subStepsPerDay === 0) {
      const dayOffset = Math.round(s / subStepsPerDay);
      dailyPoints.push({
        dayOffset,
        timestampMs: tMs,
        dateLabel: formatMonthDayLabel(tMs),
        raDeg: sample.ra,
        decDeg: sample.dec,
      });
    }
  }

  if (dailyPoints.length === 0) return null;

  // Spherical centroid (handles RA 0h/24h wrap-around cleanly)
  let sx = 0;
  let sy = 0;
  let sz = 0;
  const unitPts: [number, number, number][] = [];
  for (const p of dailyPoints) {
    const a = p.raDeg * DEG2RAD;
    const d = p.decDeg * DEG2RAD;
    const ux = Math.cos(d) * Math.cos(a);
    const uy = Math.cos(d) * Math.sin(a);
    const uz = Math.sin(d);
    sx += ux;
    sy += uy;
    sz += uz;
    unitPts.push([ux, uy, uz]);
  }
  const norm = Math.hypot(sx, sy, sz) || 1;
  const cx = sx / norm;
  const cy = sy / norm;
  const cz = sz / norm;
  const centerRaDeg = norm360(Math.atan2(cy, cx) * RAD2DEG);
  const centerDecDeg = Math.asin(Math.max(-1, Math.min(1, cz))) * RAD2DEG;

  let maxRadFromCenter = 0;
  for (const [ux, uy, uz] of unitPts) {
    const dot = Math.max(-1, Math.min(1, ux * cx + uy * cy + uz * cz));
    const ang = Math.acos(dot) * RAD2DEG;
    if (ang > maxRadFromCenter) maxRadFromCenter = ang;
  }

  const trail: SolarSystemDailyTrail = {
    bodyId: startBody.id,
    koName: startBody.koName,
    name: startBody.name,
    symbol: startBody.symbol,
    color: startBody.color,
    startMs: anchorMs,
    days,
    curvePoints,
    dailyPoints,
    centerRaDeg,
    centerDecDeg,
    spanDeg: maxRadFromCenter * 2,
  };

  if (dailyTrailCache.size > 40) {
    const oldestKey = dailyTrailCache.keys().next().value;
    if (oldestKey) dailyTrailCache.delete(oldestKey);
  }
  dailyTrailCache.set(cacheKey, trail);
  return trail;
}

/**
 * Resolve the sky-centering target body for a SolarSystemBody.
 * For planetary moons (e.g. Io -> Jupiter, Titan -> Saturn, Phobos -> Mars, Charon -> Pluto),
 * returns the host planet so the star chart centers/locks on the host planet
 * while keeping the moon selected for inspection.
 * Earth's Moon (parentId === 'Earth') and non-moons return themselves.
 */
export function resolveCenterTargetBody(
  body: SolarSystemBody,
  timestampMs: number,
  bodiesCache?: SolarSystemBody[]
): SolarSystemBody {
  if (body.group === 'moon' && body.parentId && body.parentId !== 'Earth') {
    const list = bodiesCache ?? getSolarSystemBodies(timestampMs);
    const parent = list.find((b) => b.id === body.parentId);
    if (parent) return parent;
  }
  return body;
}

/**
 * Resolve the RA/Dec centering coordinates for any SelectedItem,
 * mapping planetary moons to their host planet's coordinates.
 */
export function resolveSelectedCenterCoords(
  item: SelectedItem,
  timestampMs: number,
  bodiesCache?: SolarSystemBody[]
): { ra: number; dec: number; centerBody?: SolarSystemBody } {
  if (item.kind === 'planet') {
    const centerBody = resolveCenterTargetBody(item.data, timestampMs, bodiesCache);
    return { ra: centerBody.ra, dec: centerBody.dec, centerBody };
  }
  return { ra: item.data.ra, dec: item.data.dec };
}

/**
 * Canonical center-target identity key so switching selection between a host planet
 * and one of its moons preserves active center-lock tracking on the host planet.
 */
export function getSelectedCenterTargetKey(item: SelectedItem | null): string | null {
  if (!item) return null;
  if (
    item.kind === 'planet' &&
    item.data.group === 'moon' &&
    item.data.parentId &&
    item.data.parentId !== 'Earth'
  ) {
    return `planet:${item.data.parentId}`;
  }
  return `${item.kind}:${item.data.id}`;
}

export interface SolarBodyOrbitalMinimapData {
  bodyId: string;
  earthXY: { x: number; y: number };
  bodyXY: { x: number; y: number; z: number };
  orbitPoints: { x: number; y: number }[];
  isClosedOrbit: boolean;
  perihelionXY: { x: number; y: number } | null;
  helioDistAu: number;
  geoDistAu: number;
  inclinationDeg: number;
  eccentricity: number;
  semiMajorAu: number | null;
  perihelionAu: number;
  perihelionMs: number | null;
  orbitalPeriodYears: number | null;
  isNeo: boolean;
}

/**
 * Compute exact J2000 ecliptic top-down orbital minimap geometry (AU) for any
 * asteroid, dwarf planet, planet, or comet (built-in or MPC synced).
 */
export function getSolarBodyOrbitalMinimapData(
  bodyId: string,
  timestampMs: number
): SolarBodyOrbitalMinimapData | null {
  const jd = timestampMs / 86400000 + 2440587.5;
  const d = jd - 2451543.5;

  // Earth heliocentric XY = (-xs, -ys)
  const wSun = norm360(282.9404 + 4.70935e-5 * d);
  const eSun = 0.016709 - 1.151e-9 * d;
  const MSun = norm360(356.047 + 0.9856002585 * d);
  const ESun = solveKepler(MSun, eSun);
  const xvSun = Math.cos(ESun) - eSun;
  const yvSun = Math.sqrt(1 - eSun * eSun) * Math.sin(ESun);
  const vSun = Math.atan2(yvSun, xvSun) * RAD2DEG;
  const rSun = Math.hypot(xvSun, yvSun);
  const lonSun = norm360(vSun + wSun);
  const xs = rSun * Math.cos(lonSun * DEG2RAD);
  const ys = rSun * Math.sin(lonSun * DEG2RAD);
  const earthXY = { x: -xs, y: -ys };

  const keplerEl = [...PLANET_ELEMENTS, ...effectiveMinorBodyElements].find(
    (el) => el.id === bodyId
  );
  if (keplerEl) {
    const dt = keplerEl.epochJd ? jd - keplerEl.epochJd : d;
    const N = norm360(keplerEl.N0 + keplerEl.Nd * dt);
    const inc = keplerEl.i0 + keplerEl.id_ * dt;
    const w = norm360(keplerEl.w0 + keplerEl.wd * dt);
    const a = keplerEl.a0 + keplerEl.ad * dt;
    const e = keplerEl.e0 + keplerEl.ed * dt;
    const M = norm360(keplerEl.M0 + keplerEl.Md * dt);

    const nRad = N * DEG2RAD;
    const iRad = inc * DEG2RAD;
    const projectOrbit = (nuDeg: number, rAu: number) => {
      const vwRad = (nuDeg + w) * DEG2RAD;
      return {
        x: rAu * (Math.cos(nRad) * Math.cos(vwRad) - Math.sin(nRad) * Math.sin(vwRad) * Math.cos(iRad)),
        y: rAu * (Math.sin(nRad) * Math.cos(vwRad) + Math.cos(nRad) * Math.sin(vwRad) * Math.cos(iRad)),
        z: rAu * (Math.sin(vwRad) * Math.sin(iRad)),
      };
    };

    const E = solveKepler(M, e);
    const xv = a * (Math.cos(E) - e);
    const yv = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);
    const vNow = Math.atan2(yv, xv) * RAD2DEG;
    const rNow = Math.hypot(xv, yv);
    const bodyXY = projectOrbit(vNow, rNow);

    const orbitPoints: { x: number; y: number }[] = [];
    const steps = 84;
    for (let k = 0; k < steps; k++) {
      const ea = (k / steps) * Math.PI * 2;
      const ox = a * (Math.cos(ea) - e);
      const oy = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(ea);
      const nu = Math.atan2(oy, ox) * RAD2DEG;
      const rr = Math.hypot(ox, oy);
      const pt = projectOrbit(nu, rr);
      orbitPoints.push({ x: pt.x, y: pt.y });
    }

    const qAu = a * (1 - e);
    const periPt = projectOrbit(0, qAu);
    const geoDistAu = Math.hypot(bodyXY.x - earthXY.x, bodyXY.y - earthXY.y, bodyXY.z);
    const periodYears = Math.pow(Math.max(0.05, a), 1.5);

    return {
      bodyId,
      earthXY,
      bodyXY,
      orbitPoints,
      isClosedOrbit: true,
      perihelionXY: { x: periPt.x, y: periPt.y },
      helioDistAu: rNow,
      geoDistAu,
      inclinationDeg: inc,
      eccentricity: e,
      semiMajorAu: a,
      perihelionAu: qAu,
      perihelionMs: null,
      orbitalPeriodYears: periodYears,
      isNeo: qAu < 1.3,
    };
  }

  const cometEl = effectiveCometElements.find((c) => c.id === bodyId);
  if (cometEl) {
    const dtDays = jd - cometEl.tpJd;
    const orbNow = solveCometOrbitalXY(dtDays, cometEl.q, cometEl.e);
    if (!orbNow) return null;

    const nRad = cometEl.N0 * DEG2RAD;
    const wRad = cometEl.w0 * DEG2RAD;
    const iRad = cometEl.i0 * DEG2RAD;
    const cosN = Math.cos(nRad);
    const sinN = Math.sin(nRad);
    const cosW = Math.cos(wRad);
    const sinW = Math.sin(wRad);
    const cosI = Math.cos(iRad);
    const sinI = Math.sin(iRad);

    const Px = cosN * cosW - sinN * sinW * cosI;
    const Py = sinN * cosW + cosN * sinW * cosI;
    const Pz = sinW * sinI;
    const Qx = -cosN * sinW - sinN * cosW * cosI;
    const Qy = -sinN * sinW + cosN * cosW * cosI;
    const Qz = cosW * sinI;

    const toHelio = (xo: number, yo: number) => ({
      x: xo * Px + yo * Qx,
      y: xo * Py + yo * Qy,
      z: xo * Pz + yo * Qz,
    });

    const bodyXY = toHelio(orbNow.xOrb, orbNow.yOrb);
    const periPt = toHelio(cometEl.q, 0);
    const geoDistAu = Math.hypot(bodyXY.x - earthXY.x, bodyXY.y - earthXY.y, bodyXY.z);
    const isClosed = cometEl.e < 0.96;
    const semiMajorAu = cometEl.e < 0.999 ? cometEl.q / (1 - cometEl.e) : null;
    const periodYears = semiMajorAu ? Math.pow(semiMajorAu, 1.5) : null;

    const orbitPoints: { x: number; y: number }[] = [];
    if (isClosed && semiMajorAu && semiMajorAu < 25) {
      const steps = 96;
      for (let k = 0; k < steps; k++) {
        const ea = (k / steps) * Math.PI * 2;
        const xo = semiMajorAu * (Math.cos(ea) - cometEl.e);
        const yo = semiMajorAu * Math.sqrt(Math.max(0, 1 - cometEl.e * cometEl.e)) * Math.sin(ea);
        const p = toHelio(xo, yo);
        orbitPoints.push({ x: p.x, y: p.y });
      }
    } else {
      // Sample smooth conic arc around perihelion & current position
      const spanDays = Math.max(180, Math.min(720, Math.abs(dtDays) + 180));
      const steps = 80;
      for (let k = 0; k <= steps; k++) {
        const sampleDt = -spanDays + (k / steps) * (2 * spanDays);
        const o = solveCometOrbitalXY(sampleDt, cometEl.q, cometEl.e);
        if (!o || o.r > 22) continue;
        const p = toHelio(o.xOrb, o.yOrb);
        orbitPoints.push({ x: p.x, y: p.y });
      }
    }

    const tpMs = (cometEl.tpJd - 2440587.5) * 86400000;

    return {
      bodyId,
      earthXY,
      bodyXY,
      orbitPoints,
      isClosedOrbit: isClosed && Boolean(semiMajorAu && semiMajorAu < 25),
      perihelionXY: { x: periPt.x, y: periPt.y },
      helioDistAu: orbNow.r,
      geoDistAu,
      inclinationDeg: cometEl.i0,
      eccentricity: cometEl.e,
      semiMajorAu,
      perihelionAu: cometEl.q,
      perihelionMs: tpMs,
      orbitalPeriodYears: periodYears,
      isNeo: cometEl.q < 1.3,
    };
  }

  return null;
}




