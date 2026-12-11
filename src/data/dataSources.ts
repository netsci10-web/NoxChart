/**
 * Download / update sources used by NoxChart's data refresh features.
 *
 * Every entry records how it was verified (2026-12) so the settings UI can show
 * users exactly where data comes from. Order inside a group = fallback order used
 * by the server (`server.ts`) and the browser-direct routes (`localStarCatalogs.ts`).
 */
export type DataSourceGroup = 'stars' | 'asteroids' | 'comets' | 'supernovae';

export interface DataSourceEntry {
  id: string;
  group: DataSourceGroup;
  label: string;
  /** Endpoint actually requested. */
  url: string;
  /** Table / file the request targets. */
  target: string;
  /** Human-readable documentation page for the source. */
  docsUrl: string;
  /** verified = endpoint + table/file confirmed against the provider's documentation. */
  status: 'verified' | 'fallback';
  note?: string;
}

export const DATA_SOURCES: DataSourceEntry[] = [
  // ── Stars (Gaia DR3 via TAP/ADQL) ─────────────────────────────────────────
  {
    id: 'aip',
    group: 'stars',
    label: 'Gaia@AIP (독일 포츠담)',
    url: 'https://gaia.aip.de/tap/sync',
    target: 'gaiadr3.gaia_source',
    docsUrl: 'https://gaia.aip.de/metadata/gaiadr3/',
    status: 'verified',
  },
  {
    id: 'ari',
    group: 'stars',
    label: 'ARI 하이델베르크 Gaia TAP',
    url: 'https://gaia.ari.uni-heidelberg.de/tap/sync',
    target: 'gaiadr3.gaia_source',
    docsUrl: 'https://gaia.ari.uni-heidelberg.de/tap',
    status: 'verified',
  },
  {
    id: 'gavo',
    group: 'stars',
    label: 'GAVO Data Center (경량 DR3)',
    url: 'https://dc.g-vo.org/tap/sync',
    target: 'gaia.dr3lite',
    docsUrl: 'https://dc.g-vo.org/tableinfo/gaia.dr3lite',
    status: 'verified',
    note: '브라우저 직접(CORS) 경로로도 사용',
  },
  {
    id: 'irsa',
    group: 'stars',
    label: 'NASA/IPAC IRSA',
    url: 'https://irsa.ipac.caltech.edu/TAP/sync',
    target: 'gaia_dr3_source',
    docsUrl: 'https://irsa.ipac.caltech.edu/data/Gaia/dr3/gaia_dr3_source_colDescriptions.html',
    status: 'verified',
  },
  {
    id: 'esa',
    group: 'stars',
    label: 'ESA Gaia Archive (공식)',
    url: 'https://gea.esac.esa.int/tap-server/tap/sync',
    target: 'gaiadr3.gaia_source',
    docsUrl: 'https://www.cosmos.esa.int/web/gaia-users/archive/programmatic-access',
    status: 'verified',
  },
  {
    id: 'esasky',
    group: 'stars',
    label: 'ESASky TAP (브라우저 예비)',
    url: 'https://sky.esa.int/esasky-tap/tap/sync',
    target: 'catalogues.t_gaia_source_dr3_fdw',
    docsUrl: 'https://sky.esa.int/esasky/',
    status: 'fallback',
    note: '공개 문서에서 테이블명을 확인하지 못해 마지막 예비 경로로만 사용',
  },
  // ── Asteroids ────────────────────────────────────────────────────────────
  {
    id: 'mpc-bright',
    group: 'asteroids',
    label: 'IAU MPC 밝은 소행성 (올해)',
    url: 'https://minorplanetcenter.net/iau/Ephemerides/Bright/{YEAR}/Soft00Bright.txt',
    target: 'Soft00Bright.txt (MPC 1-line 궤도요소)',
    docsUrl: 'https://www.minorplanetcenter.net/iau/Ephemerides/Soft00.html',
    status: 'verified',
    note: '올해 → 작년 → 내년 순서로 시도',
  },
  // ── Comets ───────────────────────────────────────────────────────────────
  {
    id: 'mpc-cometels-json',
    group: 'comets',
    label: 'MPC 혜성 궤도 (JSON)',
    url: 'https://www.minorplanetcenter.net/Extended_Files/cometels.json.gz',
    target: 'cometels.json.gz',
    docsUrl: 'https://minorplanetcenter.net/data',
    status: 'verified',
  },
  {
    id: 'mpc-soft00cmt',
    group: 'comets',
    label: 'MPC 관측 가능 혜성 (텍스트)',
    url: 'https://www.minorplanetcenter.net/iau/Ephemerides/Comets/Soft00Cmt.txt',
    target: 'Soft00Cmt.txt',
    docsUrl: 'https://www.minorplanetcenter.net/iau/Ephemerides/Comets/SoftwareComets.html',
    status: 'verified',
  },
  {
    id: 'mpc-cometels-txt',
    group: 'comets',
    label: 'MPC 전체 혜성 (텍스트)',
    url: 'https://www.minorplanetcenter.net/iau/MPCORB/CometEls.txt',
    target: 'CometEls.txt',
    docsUrl: 'https://docs.minorplanetcenter.net/mpc-ops-docs/orbits/comet-orbit-format/',
    status: 'verified',
  },
  {
    id: 'cobs',
    group: 'comets',
    label: 'COBS 혜성 관측 DB (밝기)',
    url: 'https://cobs.si/api/comet.api',
    target: 'comet.api · obs_list.api',
    docsUrl: 'https://cobs.si/help/cobs_api/comet_api',
    status: 'verified',
  },
  // ── Supernovae ───────────────────────────────────────────────────────────
  {
    id: 'rochester',
    group: 'supernovae',
    label: 'Rochester Latest Supernovae',
    url: 'https://www.rochesterastronomy.org/supernova.html',
    target: 'supernova.html',
    docsUrl: 'https://www.rochesterastronomy.org/supernova.html',
    status: 'verified',
  },
  {
    id: 'tns',
    group: 'supernovae',
    label: 'IAU TNS (개별 천체 상세)',
    url: 'https://www.wis-tns.org/object/',
    target: '천체별 상세 페이지',
    docsUrl: 'https://www.wis-tns.org/',
    status: 'verified',
  },
];

export const DATA_SOURCE_GROUP_LABELS: Record<DataSourceGroup, string> = {
  stars: '별 목록 (Gaia DR3)',
  asteroids: '소행성',
  comets: '혜성',
  supernovae: '최신 초신성',
};

export function getDataSources(group: DataSourceGroup): DataSourceEntry[] {
  return DATA_SOURCES.filter((s) => s.group === group);
}
