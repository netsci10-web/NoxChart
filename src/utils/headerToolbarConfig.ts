export type HeaderToolbarItemId =
  | 'quickSearch'
  | 'coordSystem'
  | 'terrain'
  | 'twilight'
  | 'cardinal'
  | 'magLimit'
  | 'layerQuickHide'
  | 'fovRings'
  | 'infoWindowToggle'
  | 'themeMenu'
  | 'ruler'
  | 'starHop'
  | 'dwarfControl'
  | 'equipmentControl'
  | 'rightTools'
  | 'shareUrl'
  | 'exportPng'
  | 'exportSensorPng'
  | 'printChart'
  | 'liveTranslate'
  | 'account';

export type HeaderToolbarVisibility = Record<HeaderToolbarItemId, boolean>;

export interface HeaderToolbarItemMeta {
  id: HeaderToolbarItemId;
  label: string;
  group: 'explore' | 'sky' | 'tools' | 'export' | 'system';
}

export const HEADER_TOOLBAR_ITEMS: HeaderToolbarItemMeta[] = [
  { id: 'quickSearch', label: '탐색 (검색)', group: 'explore' },
  { id: 'coordSystem', label: '좌표계 전환 (적도·지평)', group: 'sky' },
  { id: 'terrain', label: '지형 표시', group: 'sky' },
  { id: 'twilight', label: '박명·대기 소광', group: 'sky' },
  { id: 'cardinal', label: '방위 바로가기 (동서남북)', group: 'sky' },
  { id: 'magLimit', label: '한계등급 슬라이더', group: 'sky' },
  { id: 'layerQuickHide', label: '레이어 일시 숨김 (7종)', group: 'sky' },
  { id: 'fovRings', label: '광학계 시야링', group: 'sky' },
  { id: 'infoWindowToggle', label: '천체정보 창 토글', group: 'tools' },
  { id: 'themeMenu', label: '화면 테마 선택', group: 'tools' },
  { id: 'ruler', label: '척도 (각거리 측정)', group: 'tools' },
  { id: 'starHop', label: '스타 호핑', group: 'tools' },
  { id: 'dwarfControl', label: 'DWARF 스마트 망원경 제어', group: 'tools' },
  { id: 'equipmentControl', label: '장비 제어 (ASCOM·Alpaca·INDI)', group: 'tools' },
  { id: 'rightTools', label: '관측목록·챌린지·그리기·기록', group: 'tools' },
  { id: 'shareUrl', label: '좌표 공유 (URL 복사)', group: 'export' },
  { id: 'exportPng', label: '성도 PNG 저장', group: 'export' },
  { id: 'exportSensorPng', label: '사진 화각 PNG 저장', group: 'export' },
  { id: 'printChart', label: '성도 인쇄', group: 'export' },
  { id: 'liveTranslate', label: '실시간 번역', group: 'system' },
  { id: 'account', label: '로그인 · 계정 동기화', group: 'system' },
];

export const DEFAULT_HEADER_TOOLBAR_VISIBILITY: HeaderToolbarVisibility = {
  quickSearch: true,
  coordSystem: true,
  terrain: true,
  twilight: true,
  cardinal: true,
  magLimit: true,
  layerQuickHide: true,
  fovRings: true,
  infoWindowToggle: true,
  themeMenu: true,
  ruler: true,
  starHop: true,
  dwarfControl: true,
  equipmentControl: true,
  rightTools: true,
  shareUrl: true,
  exportPng: true,
  exportSensorPng: true,
  printChart: true,
  liveTranslate: true,
  account: true,
};

const STORAGE_KEY = 'noxchart_header_toolbar_v1';

export function loadHeaderToolbarVisibility(): HeaderToolbarVisibility {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_HEADER_TOOLBAR_VISIBILITY };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HEADER_TOOLBAR_VISIBILITY };
    const parsed = JSON.parse(raw) as Partial<Record<HeaderToolbarItemId, unknown>>;
    const next: HeaderToolbarVisibility = { ...DEFAULT_HEADER_TOOLBAR_VISIBILITY };
    for (const item of HEADER_TOOLBAR_ITEMS) {
      if (typeof parsed[item.id] === 'boolean') {
        next[item.id] = parsed[item.id] as boolean;
      }
    }
    return next;
  } catch {
    return { ...DEFAULT_HEADER_TOOLBAR_VISIBILITY };
  }
}

export function saveHeaderToolbarVisibility(visibility: HeaderToolbarVisibility): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(visibility));
  } catch {
    // Ignore storage quota errors
  }
}
