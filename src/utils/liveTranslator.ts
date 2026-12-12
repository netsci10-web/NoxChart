export type UiLanguageCode = 'ko' | 'en' | 'ja' | 'zh-CN' | 'es' | 'fr' | 'de';

export interface UiLanguageOption {
  code: UiLanguageCode;
  shortBadge: string;
  nativeName: string;
  koName: string;
  isDefault?: boolean;
}

export const UI_LANGUAGE_OPTIONS: UiLanguageOption[] = [
  { code: 'ko', shortBadge: '한', nativeName: '한국어', koName: '한국어 (기본)', isDefault: true },
  { code: 'en', shortBadge: 'EN', nativeName: 'English', koName: '영어' },
  { code: 'ja', shortBadge: '日', nativeName: '日本語', koName: '일본어' },
  { code: 'zh-CN', shortBadge: '中', nativeName: '中文 (简体)', koName: '중국어 (간체)' },
  { code: 'es', shortBadge: 'ES', nativeName: 'Español', koName: '스페인어' },
  { code: 'fr', shortBadge: 'FR', nativeName: 'Français', koName: '프랑스어' },
  { code: 'de', shortBadge: 'DE', nativeName: 'Deutsch', koName: '독일어' },
];

export interface LiveTranslationState {
  lang: UiLanguageCode;
  translating: boolean;
  pendingCount: number;
}

const LANG_STORAGE_KEY = 'noxchart_ui_language_v1';
// Bumped to v2 so stale v1 caches (which previously cached untranslated Hangul or stripped symbols) are ignored
const CACHE_STORAGE_PREFIX = 'noxchart_tr_cache_v2_';
const LEGACY_CACHE_PREFIX = 'noxchart_tr_cache_v1_';
const HANGUL_RE = /[가-힣]/;
const VALID_LANG_SET = new Set<UiLanguageCode>(UI_LANGUAGE_OPTIONS.map((o) => o.code));

// Instant built-in astronomy UI glossary so core menus, tabs, buttons & astronomy terms flip in 0ms
const BUILTIN_DICT: Record<Exclude<UiLanguageCode, 'ko'>, Record<string, string>> = {
  en: {
    '탐색': 'Explore',
    '레이어': 'Layers',
    '장비': 'Optics',
    '시간·관측지': 'Time & Site',
    '설정': 'Settings',
    '전체': 'All',
    '별': 'Stars',
    '이중성': 'Doubles',
    '성운·은하': 'DSO',
    '태양계': 'Solar',
    '별자리': 'Const.',
    '고유명': 'Named',
    '바이어': 'Bayer',
    '현재창': 'In View',
    '초신성': 'Supernovae',
    '관측목록': 'Lists',
    '챌린지': 'Challenges',
    '관측기록': 'Logs',
    '그리기': 'Draw',
    '별호핑': 'Star Hop',
    '거리측정': 'Ruler',
    '인쇄하기': 'Print',
    '있는 그대로 인쇄': 'Print As-Is',
    '반전해서 인쇄': 'Print Inverted',
    'PNG 저장': 'Save PNG',
    '성도 인쇄': 'Print Chart',
    '닫기': 'Close',
    '넣기': 'Dock',
    '새로고침': 'Refresh',
    '초기화': 'Reset',
    '적용': 'Apply',
    '취소': 'Cancel',
    '저장': 'Save',
    '삭제': 'Delete',
    '보기': 'View',
    '이동': 'Go to',
    '검색': 'Search',
    '지우기': 'Clear',
    '실행 취소': 'Undo',
    'Google 로그인': 'Sign in with Google',
    '로그아웃': 'Sign out',
    '지금 동기화': 'Sync Now',
    '미로그인': 'Signed Out',
    '확인 중': 'Checking',
    '계정 · 클라우드 동기화': 'Account & Cloud Sync',
    '실시간 번역': 'Live Translation',
    '화면 테마': 'Screen Theme',
    '천체 이름 표기': 'Object Naming',
    '글꼴 · 크기': 'Font & Size',
    '사이드바 고정': 'Pin Sidebars',
    '항성 카탈로그 관리': 'Star Catalog Manager',
    'MPC 소행성 궤도 갱신': 'MPC Asteroids Update',
    'MPC 최신 혜성 궤도 갱신': 'MPC Comets Update',
    '최신 초신성 목록 (Rochester)': 'Latest Supernovae (Rochester)',
    '설정 백업 · 복원': 'Backup & Restore',
    '모두 펼치기': 'Expand All',
    '모두 접기': 'Collapse All',
    '소제목 클릭으로 접기·펼치기': 'Click headers to expand or collapse',
    '심우주 천체 & 은하수': 'Deep Sky & Milky Way',
    '심우주 천체 (DSO)': 'Deep Sky Objects (DSO)',
    '은하': 'Galaxies',
    '산개성단': 'Open Clusters',
    '구상성단': 'Globular Clusters',
    '발광·반사성운': 'Diffuse Nebulae',
    '암흑성운': 'Dark Nebulae',
    '행성상성운': 'Planetary Nebulae',
    '초신성 잔해': 'Supernova Remnants',
    '성협·성군': 'Asterisms',
    '심우주 천체 (DSO 심볼)': 'Deep Sky Objects (Symbols)',
    'DSO 이름 라벨': 'DSO Name Labels',
    '알려진 심우주 천체': 'Famous Deep Sky Objects',
    '메시에 천체 (M1–M110)': 'Messier Catalog (M1–M110)',
    '콜드웰 천체 (C1–C109)': 'Caldwell Catalog (C1–C109)',
    '초신성 대상 표시': 'Show Supernovae',
    '성운 다단계 등고선 (Contours)': 'Nebula Contours',
    '은하수 대역 (Galactic Plane)': 'Milky Way Band',
    '좌표계 & 그리드': 'Coordinates & Grid',
    '적도좌표계': 'Equatorial',
    '지평좌표계': 'Horizontal',
    '적도': 'Eq',
    '지평': 'Alt-Az',
    '선 굵기': 'Line Width',
    '선 진하기': 'Line Opacity',
    '표시 밀도': 'Density',
    '진하기': 'Opacity',
    '초신성 관측 정보': 'Supernova Observation Info',
    'COBS 혜성 관측 정보': 'COBS Comet Observation Info',
    '최근 관측 등급': 'Latest Observed Mag',
    '최대 밝기 (Peak)': 'Peak Magnitude',
    '초신성 유형': 'Supernova Type',
    '추정 거리 · z': 'Est. Distance · z',
    '모은하 (소속 천체)': 'Host Galaxy',
    '은하 보기': 'View Galaxy',
    '발견일 · 발견자': 'Discovery · Discoverer',
    '모은하 중심 오프셋': 'Host Center Offset',
    '적색편이 · 추정 거리': 'Redshift · Est. Distance',
    '관측 기록 기간': 'Observation Span',
    '서베이 별칭': 'Survey Aliases',
    '분광 분류': 'Spectral Class',
    '가운데 창에서 상세 보기 중입니다.': 'Viewing details in centered window.',
    '별 호핑': 'Star Hopping',
    '단계별 호핑': 'Step-by-Step Hop',
    '단계별 호핑 (중간별 경로)': 'Step-by-Step Hop (Waypoints)',
    '전체 경로 보기': 'View Full Route',
    '두 경로 한눈에': 'View Both Routes',
    '경로 표시': 'Show Route',
    '표시 중': 'Showing',
    '기준별': 'Guide',
    '이격': 'Sep',
    '이격각': 'Sep',
    '방위': 'PA',
    '방위각': 'Az',
    '고도': 'Alt',
    '고도 / 방위': 'Alt / Az',
    '적경': 'RA',
    '적위': 'Dec',
    '등급': 'Mag',
    '등급 / 이격각': 'Mag / Sep',
    '천체 정보': 'Object Details',
    '번역 캐시 초기화': 'Clear Translation Cache',
    '관측 여부 · 기록': 'Observed & Logs',
    '기록 추가': 'Add Log',
    '박명': 'Twilight',
    '밤': 'Night',
    '낮': 'Day',
    '자정': 'Midnight',
    '정오': 'Noon',
    '뜸': 'Rise',
    '남중': 'Transit',
    '짐': 'Set',
    '주극성': 'Circumpolar',
    '지평선 아래': 'Below Horizon',
    '근일점': 'Perihelion',
    '발견일': 'Discovery',
    '척도': 'Ruler',
    '천체': 'Objects',
    '개': '',
    '중심 추적': 'Tracking',
    '최근 관측·촬영 보고': 'Recent Observations & Images',
    '관련 기사 · 관측 페이지': 'Related Articles & Pages',
    '광도 곡선 · 분광 스펙트럼': 'Light Curves & Spectra',
    '최신 광도 곡선 (등급)': 'Latest Light Curve (Mag)',
    '안시': 'Visual',
    '필터': 'Filtered',
    '접기': 'Collapse',
    '더 보기': 'Show More',
    '자동': 'Auto',
    '흐림': 'Dim',
    '숨김': 'Hide',
    '관측지': 'Observing Site',
    '현재': 'Now',
    '실시간': 'Live',
  },
  ja: {
    '탐색': '探索',
    '레이어': 'レイヤー',
    '장비': '機材',
    '시간·관측지': '時刻・観測地',
    '설정': '設定',
    '전체': 'すべて',
    '별': '恒星',
    '이중성': '重星',
    '성운·은하': '星雲・銀河',
    '태양계': '太陽系',
    '별자리': '星座',
    '고유명': '固有名',
    '바이어': 'バイエル',
    '현재창': '現在視野',
    '초신성': '超新星',
    '관측목록': '観測リスト',
    '챌린지': 'チャレンジ',
    '관측기록': '観測記録',
    '그리기': '描画',
    '별호핑': 'スターホップ',
    '별 호핑': 'スターホップ',
    '거리측정': '距離測定',
    '인쇄하기': '印刷',
    '있는 그대로 인쇄': 'そのまま印刷',
    '반전해서 인쇄': '反転して印刷',
    'PNG 저장': 'PNG保存',
    '닫기': '閉じる',
    '넣기': '戻す',
    '새로고침': '更新',
    '초기화': '初期化',
    '보기': '表示',
    '이동': '移動',
    '지우기': '消去',
    '실행 취소': '元に戻す',
    'Google 로그인': 'Google ログイン',
    '로그아웃': 'ログアウト',
    '지금 동기화': '今すぐ同期',
    '미로그인': '未ログイン',
    '계정 · 클라우드 동기화': 'アカウント・クラウド同期',
    '실시간 번역': 'リアルタイム翻訳',
    '모두 펼치기': 'すべて展開',
    '모두 접기': 'すべて折りたたむ',
    '심우주 천체 & 은하수': '深宇宙天体 & 天の川',
    '초신성 대상 표시': '超新星を表示',
    '초신성 관측 정보': '超新星観測情報',
    'COBS 혜성 관측 정보': 'COBS 彗星観測情報',
    '최근 관측 등급': '最新観測等級',
    '최대 밝기 (Peak)': '最大光度 (Peak)',
    '모은하 (소속 천체)': '母銀河',
    '은하 보기': '銀河を見る',
    '선 굵기': '線の太さ',
    '선 진하기': '線の濃さ',
    '번역 캐시 초기화': '翻訳キャッシュを消去',
    '기준별': '基準星',
    '이격': '離角',
    '방위': '方位',
    '방위각': '方位角',
    '고도': '高度',
    '고도 / 방위': '高度 / 方位',
    '표시 중': '表示中',
    '경로 표시': '経路表示',
    '단계별 호핑': 'ステップホップ',
    '단계별 호핑 (중간별 경로)': 'ステップホップ (経由星)',
    '두 경로 한눈에': '2経路を一覧',
    '관측 여부 · 기록': '観測状況・記録',
    '박명': '薄明',
    '밤': '夜',
    '낮': '昼',
    '근일점': '近日点',
    '발견일': '発見日',
    '척도': '測距',
    '천체': '天体',
    '개': '個',
    '중심 추적': '追尾中',
    '접기': '折りたたむ',
    '더 보기': 'もっと見る',
    '자동': '自動',
  },
  'zh-CN': {
    '탐색': '探索',
    '레이어': '图层',
    '장비': '器材',
    '시간·관측지': '时间与观测地',
    '설정': '设置',
    '전체': '全部',
    '별': '恒星',
    '이중성': '双星',
    '성운·은하': '深空天体',
    '태양계': '太阳系',
    '별자리': '星座',
    '고유명': '专名',
    '바이어': '拜耳',
    '현재창': '当前视场',
    '초신성': '超新星',
    '관측목록': '观测列表',
    '챌린지': '挑战',
    '관측기록': '观测日志',
    '그리기': '绘图',
    '별호핑': '跳星寻星',
    '별 호핑': '跳星寻星',
    '거리측정': '测距',
    '인쇄하기': '打印',
    '있는 그대로 인쇄': '原样打印',
    '반전해서 인쇄': '反色打印',
    'PNG 저장': '保存 PNG',
    '닫기': '关闭',
    '넣기': '收回',
    '새로고침': '刷新',
    '초기화': '重置',
    '보기': '查看',
    '이동': '前往',
    '지우기': '清除',
    '실행 취소': '撤销',
    'Google 로그인': 'Google 登录',
    '로그아웃': '退出登录',
    '지금 동기화': '立即同步',
    '미로그인': '未登录',
    '계정 · 클라우드 동기화': '账号与云端同步',
    '실시간 번역': '实时翻译',
    '모두 펼치기': '全部展开',
    '모두 접기': '全部折叠',
    '심우주 천체 & 은하수': '深空天体与银河',
    '초신성 대상 표시': '显示超新星',
    '초신성 관측 정보': '超新星观测信息',
    'COBS 혜성 관측 정보': 'COBS 彗星观测信息',
    '최근 관측 등급': '最新观测星等',
    '최대 밝기 (Peak)': '最大亮度 (Peak)',
    '모은하 (소속 천체)': '宿主星系',
    '은하 보기': '查看星系',
    '선 굵기': '线宽',
    '선 진하기': '线透明度',
    '번역 캐시 초기화': '清除翻译缓存',
    '기준별': '基准星',
    '이격': '角距',
    '방위': '方位',
    '방위각': '方位角',
    '고도': '高度',
    '고도 / 방위': '高度 / 方位',
    '표시 중': '显示中',
    '경로 표시': '显示路径',
    '단계별 호핑': '分步跳星',
    '단계별 호핑 (중간별 경로)': '分步跳星 (中继星路径)',
    '두 경로 한눈에': '同时查看两条路径',
    '관측 여부 · 기록': '观测状态与日志',
    '박명': '晨昏蒙影',
    '밤': '夜晚',
    '낮': '白天',
    '근일점': '近日点',
    '발견일': '发现日',
    '척도': '测距尺',
    '천체': '天体',
    '개': '个',
    '중심 추적': '中心跟踪',
    '접기': '收起',
    '더 보기': '查看更多',
    '자동': '自动',
  },
  es: {
    '탐색': 'Explorar',
    '레이어': 'Capas',
    '장비': 'Óptica',
    '시간·관측지': 'Hora y Sitio',
    '설정': 'Ajustes',
    '전체': 'Todo',
    '별': 'Estrellas',
    '이중성': 'Dobles',
    '성운·은하': 'Cielo Profundo',
    '태양계': 'Sistema Solar',
    '별자리': 'Constelaciones',
    '초신성': 'Supernovas',
    '인쇄하기': 'Imprimir',
    '있는 그대로 인쇄': 'Imprimir tal cual',
    '반전해서 인쇄': 'Imprimir invertido',
    '계정 · 클라우드 동기화': 'Cuenta y Sincronización',
    '실시간 번역': 'Traducción en vivo',
    '초신성 관측 정보': 'Info de Supernova',
    'COBS 혜성 관측 정보': 'Info de Cometa COBS',
    '넣기': 'Acoplar',
    '닫기': 'Cerrar',
    '보기': 'Ver',
    '번역 캐시 초기화': 'Limpiar caché',
    '별 호핑': 'Salto de Estrellas',
    '기준별': 'Guía',
    '이격': 'Sep',
    '방위': 'PA',
    '방위각': 'Az',
    '고도': 'Alt',
    '표시 중': 'Visible',
    '경로 표시': 'Ver Ruta',
    '단계별 호핑': 'Paso a Paso',
    '두 경로 한눈에': 'Ver Ambas Rutas',
    '근일점': 'Perihelio',
    '발견일': 'Descubrimiento',
    '박명': 'Crepúsculo',
    '밤': 'Noche',
    '낮': 'Día',
    '개': '',
  },
  fr: {
    '탐색': 'Explorer',
    '레이어': 'Calques',
    '장비': 'Optique',
    '시간·관측지': 'Temps & Lieu',
    '설정': 'Paramètres',
    '전체': 'Tout',
    '별': 'Étoiles',
    '이중성': 'Doubles',
    '성운·은하': 'Ciel Profond',
    '태양계': 'Système Solaire',
    '별자리': 'Constellations',
    '초신성': 'Supernovae',
    '인쇄하기': 'Imprimer',
    '있는 그대로 인쇄': 'Imprimer tel quel',
    '반전해서 인쇄': 'Imprimer inversé',
    '계정 · 클라우드 동기화': 'Compte & Synchronisation',
    '실시간 번역': 'Traduction en direct',
    '초신성 관측 정보': 'Infos Supernova',
    'COBS 혜성 관측 정보': 'Infos Comète COBS',
    '넣기': 'Ancrer',
    '닫기': 'Fermer',
    '보기': 'Voir',
    '번역 캐시 초기화': 'Vider le cache',
    '별 호핑': 'Saut d’étoiles',
    '기준별': 'Guide',
    '이격': 'Sép',
    '방위': 'PA',
    '방위각': 'Az',
    '고도': 'Alt',
    '표시 중': 'Affiché',
    '경로 표시': 'Afficher',
    '단계별 호핑': 'Étape par étape',
    '두 경로 한눈에': 'Voir les 2 routes',
    '근일점': 'Périhélie',
    '발견일': 'Découverte',
    '박명': 'Crépuscule',
    '밤': 'Nuit',
    '낮': 'Jour',
    '개': '',
  },
  de: {
    '탐색': 'Erkunden',
    '레이어': 'Ebenen',
    '장비': 'Optik',
    '시간·관측지': 'Zeit & Ort',
    '설정': 'Einstellungen',
    '전체': 'Alle',
    '별': 'Sterne',
    '이중성': 'Doppelsterne',
    '성운·은하': 'Deep Sky',
    '태양계': 'Sonnensystem',
    '별자리': 'Sternbilder',
    '초신성': 'Supernovae',
    '인쇄하기': 'Drucken',
    '있는 그대로 인쇄': 'Wie angezeigt drucken',
    '반전해서 인쇄': 'Invertiert drucken',
    '계정 · 클라우드 동기화': 'Konto & Cloud-Sync',
    '실시간 번역': 'Echtzeit-Übersetzung',
    '초신성 관측 정보': 'Supernova-Beobachtungen',
    'COBS 혜성 관측 정보': 'COBS Kometen-Daten',
    '넣기': 'Andocken',
    '닫기': 'Schließen',
    '보기': 'Ansehen',
    '번역 캐시 초기화': 'Übersetzungscache leeren',
    '별 호핑': 'Star Hopping',
    '기준별': 'Leitstern',
    '이격': 'Abst.',
    '방위': 'PA',
    '방위각': 'Az',
    '고도': 'Höhe',
    '표시 중': 'Aktiv',
    '경로 표시': 'Route zeigen',
    '단계별 호핑': 'Schrittweise',
    '두 경로 한눈에': 'Beide Routen',
    '근일점': 'Perihel',
    '발견일': 'Entdeckung',
    '박명': 'Dämmerung',
    '밤': 'Nacht',
    '낮': 'Tag',
    '개': '',
  },
};

const COMPASS_KO_TO_EN: Record<string, string> = {
  북: 'N',
  북북동: 'NNE',
  북동: 'NE',
  동북동: 'ENE',
  동: 'E',
  동남동: 'ESE',
  남동: 'SE',
  남남동: 'SSE',
  남: 'S',
  남남서: 'SSW',
  남서: 'SW',
  서남서: 'WSW',
  서: 'W',
  서북서: 'WNW',
  북서: 'NW',
  북북서: 'NNW',
};

// Subtree tags where neither text nodes nor attributes should be translated
const SKIP_SUBTREE_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'CANVAS',
  'IFRAME',
]);

// Tags whose child text content shouldn't be mutated (user-editable fields), while their attributes (placeholder/title) STILL translate
const SKIP_TEXT_PARENT_TAGS = new Set(['INPUT', 'TEXTAREA']);

let currentLang: UiLanguageCode = loadInitialLanguage();
let observer: MutationObserver | null = null;
let isApplyingDom = false;
let translatingActive = false;
let flushTimer: number | null = null;
let scanTimer: number | null = null;
let sweepTimer: number | null = null;
let storageSaveTimer: number | null = null;

// Module-level dirty-root accumulator so overlapping MutationObserver batches NEVER drop earlier subtrees
const pendingDirtyRoots = new Set<Node>();

// Dynamic proper-noun glossary (Korean star/constellation/DSO/solar names -> official IAU/English names)
const astroProperNameMap = new Map<string, string>();
let sortedAstroProperKeys: string[] = [];
let astroGlossaryDirty = false;

const originalTextMap = new WeakMap<Text, string>();
const originalAttrMap = new WeakMap<Element, { title?: string; placeholder?: string }>();
const trackedTextNodes = new Set<Text>();
const trackedAttrElements = new Set<Element>();

const cacheByLang = new Map<UiLanguageCode, Map<string, string>>();
const pendingQueue = new Set<string>();
const inFlightTexts = new Set<string>();
// Short-lived backoff for strings whose translation API returned untranslated Hangul (prevents infinite loops while allowing recovery)
const failedRetryAt = new Map<string, number>();
const FAILED_RETRY_TTL_MS = 20_000;
const listeners = new Set<(state: LiveTranslationState) => void>();

function loadInitialLanguage(): UiLanguageCode {
  if (typeof window === 'undefined') return 'ko';
  try {
    // Clean up legacy v1 cache keys once so stale untranslated strings are purged
    for (const opt of UI_LANGUAGE_OPTIONS) {
      if (opt.code !== 'ko') {
        window.localStorage.removeItem(`${LEGACY_CACHE_PREFIX}${opt.code}`);
      }
    }
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY) as UiLanguageCode | null;
    if (saved && VALID_LANG_SET.has(saved)) return saved;
  } catch {
    // Ignore storage read failure
  }
  return 'ko';
}

/**
 * Registers Korean -> official English/IAU astronomy proper names from loaded catalogs
 * (stars, constellations, DSOs, double stars, solar bodies) so proper names like "크라즈" -> "Kraz"
 * never remain untranslated in any UI text or sentence.
 */
export function registerAstronomyNameGlossary(
  pairs: Iterable<[string | undefined | null, string | undefined | null]>
): void {
  let changed = false;
  for (const [rawKo, rawEn] of pairs) {
    if (!rawKo || !rawEn) continue;
    const ko = rawKo.trim();
    const en = rawEn.trim();
    if (!ko || !en || !HANGUL_RE.test(ko) || HANGUL_RE.test(en)) continue;
    // Skip very short 1-char Korean words that could collide with common particles
    if (ko.length < 2) continue;
    if (astroProperNameMap.get(ko) !== en) {
      astroProperNameMap.set(ko, en);
      changed = true;
    }
  }
  if (changed) {
    astroGlossaryDirty = true;
    // If a non-Korean language is currently active, re-scan tracked nodes so newly registered names apply immediately
    if (currentLang !== 'ko' && typeof document !== 'undefined' && document.body) {
      scheduleSafetySweep(currentLang, 120);
    }
  }
}

function getSortedAstroProperKeys(): string[] {
  if (astroGlossaryDirty) {
    sortedAstroProperKeys = Array.from(astroProperNameMap.keys()).sort((a, b) => b.length - a.length);
    astroGlossaryDirty = false;
  }
  return sortedAstroProperKeys;
}

/**
 * Replaces known Korean astronomical proper names inside a string with their official IAU/English names.
 * Exact match is O(1); substring replacement runs only when Hangul is present.
 */
function substituteAstroProperNames(text: string): string {
  const exact = astroProperNameMap.get(text);
  if (exact) return exact;
  if (!HANGUL_RE.test(text) || astroProperNameMap.size === 0) return text;

  const keys = getSortedAstroProperKeys();
  let result = text;
  for (const ko of keys) {
    if (result.includes(ko)) {
      const en = astroProperNameMap.get(ko);
      if (en) {
        result = result.split(ko).join(en);
        if (!HANGUL_RE.test(result)) break;
      }
    }
  }
  return result;
}

function getLangCache(lang: Exclude<UiLanguageCode, 'ko'>): Map<string, string> {
  let map = cacheByLang.get(lang);
  if (map) return map;
  map = new Map<string, string>();
  const builtin = BUILTIN_DICT[lang];
  if (builtin) {
    for (const [k, v] of Object.entries(builtin)) {
      map.set(k, v);
    }
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`${CACHE_STORAGE_PREFIX}${lang}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string' && v.trim() && !HANGUL_RE.test(v) && !map.has(k)) {
              map.set(k, v);
            }
          }
        }
      }
    } catch {
      // Ignore corrupt cache
    }
  }
  cacheByLang.set(lang, map);
  return map;
}

function scheduleSaveCache(lang: Exclude<UiLanguageCode, 'ko'>): void {
  if (typeof window === 'undefined') return;
  if (storageSaveTimer !== null) window.clearTimeout(storageSaveTimer);
  storageSaveTimer = window.setTimeout(() => {
    storageSaveTimer = null;
    try {
      const map = cacheByLang.get(lang);
      if (!map) return;
      const builtin = BUILTIN_DICT[lang] || {};
      const entries: [string, string][] = [];
      for (const [k, v] of map.entries()) {
        if (builtin[k] === v) continue;
        if (HANGUL_RE.test(v)) continue;
        entries.push([k, v]);
      }
      const trimmed = entries.slice(-1500);
      const obj: Record<string, string> = {};
      for (const [k, v] of trimmed) obj[k] = v;
      window.localStorage.setItem(`${CACHE_STORAGE_PREFIX}${lang}`, JSON.stringify(obj));
    } catch {
      // Ignore quota errors
    }
  }, 800);
}

function notifyListeners(): void {
  const snapshot: LiveTranslationState = {
    lang: currentLang,
    translating: translatingActive || pendingQueue.size > 0 || inFlightTexts.size > 0,
    pendingCount: pendingQueue.size + inFlightTexts.size,
  };
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch {
      // Ignore listener errors
    }
  }
}

export function getUiLanguage(): UiLanguageCode {
  return currentLang;
}

export function getLiveTranslationState(): LiveTranslationState {
  return {
    lang: currentLang,
    translating: translatingActive || pendingQueue.size > 0 || inFlightTexts.size > 0,
    pendingCount: pendingQueue.size + inFlightTexts.size,
  };
}

export function subscribeLiveTranslation(
  listener: (state: LiveTranslationState) => void
): () => void {
  listeners.add(listener);
  listener(getLiveTranslationState());
  return () => {
    listeners.delete(listener);
  };
}

function isInsideSkippedSubtree(node: Node | null): boolean {
  let cur: Node | null = node;
  while (cur) {
    if (cur.nodeType === Node.ELEMENT_NODE) {
      const el = cur as Element;
      if (SKIP_SUBTREE_TAGS.has(el.tagName)) return true;
      if (el.getAttribute('data-no-translate') === 'true') return true;
    }
    cur = cur.parentNode;
  }
  return false;
}

function isInsideSkippedTextParent(node: Node | null): boolean {
  let cur: Node | null = node;
  while (cur) {
    if (cur.nodeType === Node.ELEMENT_NODE) {
      const el = cur as Element;
      if (SKIP_SUBTREE_TAGS.has(el.tagName) || SKIP_TEXT_PARENT_TAGS.has(el.tagName)) return true;
      if (el.getAttribute('data-no-translate') === 'true') return true;
    }
    cur = cur.parentNode;
  }
  return false;
}

/**
 * Strips leading/trailing whitespace, punctuation, symbols, and degree signs so split JSX nodes
 * like "° · 방위 " translate only "방위" and NEVER lose "° · " during machine translation.
 */
const EDGE_AFFIX_RE = /^([\s°'"″′·•/|,:;()\[\]{}—–\-→←↔+≥≤~]*)(.*?)([\s°'"″′·•/|,:;()\[\]{}—–\-→←↔+≥≤~]*)$/s;

function extractEdgeAffixes(raw: string): { prefix: string; core: string; suffix: string } {
  const m = raw.match(EDGE_AFFIX_RE);
  if (!m) return { prefix: '', core: raw, suffix: '' };
  return { prefix: m[1], core: m[2], suffix: m[3] };
}

/**
 * Instant 0ms local pattern translator for dynamic astronomy strings with live numbers, coordinates,
 * counts, distances, and Star-Hopping notes. Avoids rate limits and keeps punctuation exact.
 */
function tryTranslateStructuredPattern(
  core: string,
  lang: Exclude<UiLanguageCode, 'ko'>
): string | null {
  const dict = BUILTIN_DICT[lang] || BUILTIN_DICT.en;
  const sepLbl = dict['이격'] || 'Sep';
  const paLbl = dict['방위'] || 'PA';
  const azLbl = dict['방위각'] || 'Az';
  const altLbl = dict['고도'] || 'Alt';

  // 1. "이격 3.54° · 방위 161° (SSE)"
  const hopMetrics = core.match(
    /^이격\s+([0-9.]+°?)\s*·\s*방위\s+([0-9.]+°?)\s*(?:\(([^)]+)\))?$/
  );
  if (hopMetrics) {
    const dir = hopMetrics[3] ? ` (${hopMetrics[3]})` : '';
    return `${sepLbl} ${hopMetrics[1]} · ${paLbl} ${hopMetrics[2]}${dir}`;
  }

  // 2. "고도 42.3° · 방위각 161.4° (SSE)" or "고도 42.3° · 방위 161° (SSE)"
  const altAzMatch = core.match(
    /^고도\s+([+\-]?[0-9.]+°?)\s*·\s*(방위각|방위)\s+([0-9.]+°?)\s*(?:\(([^)]+)\))?$/
  );
  if (altAzMatch) {
    const bLbl = altAzMatch[2] === '방위각' ? azLbl : paLbl;
    const dir = altAzMatch[4] ? ` (${altAzMatch[4]})` : '';
    return `${altLbl} ${altAzMatch[1]} · ${bLbl} ${altAzMatch[3]}${dir}`;
  }

  // 3. "고도 42.3°(SSE)" or "최고 52.1°(S)"
  const shortAltMatch = core.match(/^(고도|최고)\s+([+\-]?[0-9.]+°?)\s*\(([^)]+)\)$/);
  if (shortAltMatch) {
    const lbl =
      shortAltMatch[1] === '최고'
        ? lang === 'ja'
          ? '最高'
          : lang === 'zh-CN'
          ? '最高'
          : 'Peak'
        : altLbl;
    return `${lbl} ${shortAltMatch[2]} (${shortAltMatch[3]})`;
  }

  // 4. "별 호핑 (3)"
  const hopTitleMatch = core.match(/^별\s*호핑\s*\((\d+)\)$/);
  if (hopTitleMatch) {
    return `${dict['별 호핑'] || 'Star Hopping'} (${hopTitleMatch[1]})`;
  }

  // 5. "전체 3경로 보기"
  const allRoutesMatch = core.match(/^전체\s*(\d+)경로\s*보기$/);
  if (allRoutesMatch) {
    const n = allRoutesMatch[1];
    if (lang === 'ja') return `全${n}経路を表示`;
    if (lang === 'zh-CN') return `查看全部 ${n} 条路径`;
    if (lang === 'es') return `Ver las ${n} rutas`;
    if (lang === 'fr') return `Voir les ${n} routes`;
    if (lang === 'de') return `Alle ${n} Routen`;
    return `View All ${n} Routes`;
  }

  // 6. "<star> 단계별"
  const stepStarMatch = core.match(/^(.+?)\s+단계별$/);
  if (stepStarMatch) {
    const starPart = substituteAstroProperNames(stepStarMatch[1]);
    if (!HANGUL_RE.test(starPart)) {
      if (lang === 'ja') return `${starPart} ステップ`;
      if (lang === 'zh-CN') return `${starPart} 分步`;
      return `${starPart} Step-by-Step`;
    }
  }

  // 7. Star hopping Korean note: "<from>(2.6m)에서 남남동쪽(방위 161°)으로 3.5° 이동"
  const hopNoteMatch = core.match(
    /^(.+?)\(([0-9.\-+]+m)\)에서\s+([동서남북]+)쪽\(방위\s+([0-9.]+)°\)으로\s+([0-9.]+)°\s+이동$/
  );
  if (hopNoteMatch) {
    const fromClean = substituteAstroProperNames(hopNoteMatch[1]).trim();
    const mag = hopNoteMatch[2];
    const dirEn = COMPASS_KO_TO_EN[hopNoteMatch[3]] || hopNoteMatch[3];
    const pa = hopNoteMatch[4];
    const dist = hopNoteMatch[5];
    if (!HANGUL_RE.test(fromClean)) {
      if (lang === 'ja') return `${fromClean} (${mag}) から ${dirEn} 方向 (方位 ${pa}°) へ ${dist}° 移動`;
      if (lang === 'zh-CN') return `从 ${fromClean} (${mag}) 向 ${dirEn} 方向 (方位 ${pa}°) 移动 ${dist}°`;
      if (lang === 'es') return `Mover ${dist}° hacia ${dirEn} (PA ${pa}°) desde ${fromClean} (${mag})`;
      if (lang === 'fr') return `Déplacer de ${dist}° vers ${dirEn} (PA ${pa}°) depuis ${fromClean} (${mag})`;
      if (lang === 'de') return `${dist}° Richtung ${dirEn} (PA ${pa}°) von ${fromClean} (${mag})`;
      return `Move ${dist}° ${dirEn} (PA ${pa}°) from ${fromClean} (${mag})`;
    }
  }

  // 8. "1,534건" / "27건" / "더 보기 (12건)"
  const moreCountMatch = core.match(/^더\s*보기\s*\(([0-9,]+)건\)$/);
  if (moreCountMatch) {
    const lbl = dict['더 보기'] || 'Show More';
    return `${lbl} (${moreCountMatch[1]})`;
  }
  const countUnitMatch = core.match(/^([0-9,]+)건$/);
  if (countUnitMatch) {
    if (lang === 'ja') return `${countUnitMatch[1]}件`;
    if (lang === 'zh-CN') return `${countUnitMatch[1]}条`;
    return `${countUnitMatch[1]} obs`;
  }

  // 9. "고도 ≥15° (흐림)" or "고도 ≥15° (숨김)"
  const minAltMatch = core.match(/^고도\s*≥\s*([+\-]?[0-9.]+°)\s*\((흐림|숨김)\)$/);
  if (minAltMatch) {
    const mode = minAltMatch[2] === '흐림' ? dict['흐림'] || 'Dim' : dict['숨김'] || 'Hide';
    return `${altLbl} ≥${minAltMatch[1]} (${mode})`;
  }

  // 10. "로컬 성표 (≤12.0m)" / "로컬 성표 (1,234)" / "로컬+Gaia (1,234)"
  const localCatMatch = core.match(/^(로컬 성표|로컬\+Gaia)\s*\(([^)]+)\)$/);
  if (localCatMatch) {
    const prefix =
      localCatMatch[1] === '로컬+Gaia'
        ? lang === 'ja'
          ? 'ローカル+Gaia'
          : lang === 'zh-CN'
          ? '本地+Gaia'
          : 'Local+Gaia'
        : lang === 'ja'
        ? 'ローカル星表'
        : lang === 'zh-CN'
        ? '本地星表'
        : 'Local Catalog';
    return `${prefix} (${localCatMatch[2]})`;
  }

  // 11. "약 1.8억 광년" / "약 4,200만 광년"
  const distEokMatch = core.match(/^약\s*([0-9.,]+)억\s*광년$/);
  if (distEokMatch) {
    const val = Number.parseFloat(distEokMatch[1].replace(/,/g, ''));
    if (Number.isFinite(val)) {
      const mly = Math.round(val * 100);
      if (lang === 'ja') return `約${distEokMatch[1]}億光年`;
      if (lang === 'zh-CN') return `约${distEokMatch[1]}亿光年`;
      return `~${mly.toLocaleString()}M ly`;
    }
  }
  const distManMatch = core.match(/^약\s*([0-9.,]+)만\s*광년$/);
  if (distManMatch) {
    const val = Number.parseFloat(distManMatch[1].replace(/,/g, ''));
    if (Number.isFinite(val)) {
      const mly = (val / 100).toFixed(val >= 1000 ? 0 : 1);
      if (lang === 'ja') return `約${distManMatch[1]}万光年`;
      if (lang === 'zh-CN') return `约${distManMatch[1]}万光年`;
      return `~${mly}M ly`;
    }
  }

  // 12. "등급 14.2m" / "발견 2026-04-01"
  const magValMatch = core.match(/^등급\s+([+\-]?[0-9.]+m?)$/);
  if (magValMatch) {
    return `${dict['등급'] || 'Mag'} ${magValMatch[1]}`;
  }

  // 13. "<num>° · 방위 <num>° (<dir>)" (ruler live distance/bearing)
  const rulerMatch = core.match(/^([0-9.°′″'"\s]+)\s*·\s*방위\s+([0-9.]+°)\s*\(([^)]+)\)$/);
  if (rulerMatch) {
    return `${rulerMatch[1].trim()} · ${paLbl} ${rulerMatch[2]} (${rulerMatch[3]})`;
  }

  return null;
}

/**
 * Splits long Korean paragraphs (> 220 chars) into sentence/newline chunks so every chunk
 * fits within the /api/translate 240-char limit and long descriptions never stay untranslated.
 */
function splitIntoTranslatableChunks(core: string): string[] {
  if (core.length <= 220) return [core];
  const rawParts = core.split(/(?<=[.!?。\n])\s+/);
  const chunks: string[] = [];
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (trimmed.length <= 220) {
      chunks.push(trimmed);
    } else {
      // Secondary split on commas/middle-dots/spaces
      let cursor = 0;
      while (cursor < trimmed.length) {
        let end = Math.min(trimmed.length, cursor + 210);
        if (end < trimmed.length) {
          const breakIdx = trimmed.lastIndexOf(' ', end);
          if (breakIdx > cursor + 80) end = breakIdx;
        }
        const slice = trimmed.slice(cursor, end).trim();
        if (slice) chunks.push(slice);
        cursor = end;
      }
    }
  }
  return chunks;
}

/**
 * Attempts immediate local translation (dictionary, proper-name glossary, structured patterns,
 * middle-dot/slash compound segments, or cache). Returns translated string if fully resolved,
 * or queues missing chunk(s) and returns null.
 */
function resolveOrQueueCore(
  rawCore: string,
  lang: Exclude<UiLanguageCode, 'ko'>,
  cache: Map<string, string>
): string | null {
  if (!rawCore) return '';
  if (!HANGUL_RE.test(rawCore)) return rawCore;

  // 1. Direct cache / built-in dict hit
  const direct = cache.get(rawCore);
  if (direct !== undefined) return direct;

  // 2. Structured astronomy pattern (0ms, no API)
  const patternHit = tryTranslateStructuredPattern(rawCore, lang);
  if (patternHit !== null) return patternHit;

  // 3. Replace known astronomical proper names (stars, constellations, DSOs, planets)
  const substituted = substituteAstroProperNames(rawCore);
  if (!HANGUL_RE.test(substituted)) {
    return substituted;
  }

  // Check cache/pattern again after proper-name substitution
  const subDirect = cache.get(substituted);
  if (subDirect !== undefined) return subDirect;
  const subPattern = tryTranslateStructuredPattern(substituted, lang);
  if (subPattern !== null) return subPattern;

  // 4. Compound strings joined by " · " or " / " where all Hangul parts are already in cache/dict
  for (const sep of [' · ', ' / ']) {
    if (substituted.includes(sep)) {
      const parts = substituted.split(sep);
      if (parts.length >= 2 && parts.length <= 6) {
        let allResolved = true;
        const translatedParts = parts.map((p) => {
          const t = p.trim();
          if (!HANGUL_RE.test(t)) return t;
          const hit = cache.get(t) ?? tryTranslateStructuredPattern(t, lang);
          if (hit !== null && hit !== undefined) return hit;
          allResolved = false;
          return t;
        });
        if (allResolved) {
          return translatedParts.join(sep);
        }
      }
    }
  }

  // 5. Long text chunking (support up to 1600 chars)
  if (substituted.length > 1600) return null;
  const chunks = splitIntoTranslatableChunks(substituted);
  if (chunks.length > 1) {
    let allReady = true;
    const translatedChunks = chunks.map((chunk) => {
      if (!HANGUL_RE.test(chunk)) return chunk;
      const hit = cache.get(chunk) ?? tryTranslateStructuredPattern(chunk, lang);
      if (hit !== null && hit !== undefined) return hit;
      allReady = false;
      enqueueForApi(chunk, lang);
      return chunk;
    });
    if (allReady) {
      return translatedChunks.join(' ');
    }
    return null;
  }

  enqueueForApi(substituted, lang);
  return null;
}

function enqueueForApi(text: string, lang: Exclude<UiLanguageCode, 'ko'>): void {
  if (!text || !HANGUL_RE.test(text) || text.length > 240) return;
  const failKey = `${lang}|${text}`;
  const retryAfter = failedRetryAt.get(failKey);
  if (retryAfter && Date.now() < retryAfter) return;
  if (!inFlightTexts.has(text)) {
    pendingQueue.add(text);
  }
}

function translateFullRawString(
  orig: string,
  lang: Exclude<UiLanguageCode, 'ko'>,
  cache: Map<string, string>
): string | null {
  const { prefix, core, suffix } = extractEdgeAffixes(orig);
  if (!core || !HANGUL_RE.test(core)) return null;
  const translatedCore = resolveOrQueueCore(core, lang, cache);
  if (translatedCore === null) return null;
  return `${prefix}${translatedCore}${suffix}`;
}

function restoreAllToKorean(): void {
  isApplyingDom = true;
  try {
    for (const node of Array.from(trackedTextNodes)) {
      if (!node.isConnected) {
        trackedTextNodes.delete(node);
        continue;
      }
      const orig = originalTextMap.get(node);
      if (orig !== undefined && node.nodeValue !== orig) {
        node.nodeValue = orig;
      }
      trackedTextNodes.delete(node);
    }

    for (const el of Array.from(trackedAttrElements)) {
      if (!el.isConnected) {
        trackedAttrElements.delete(el);
        continue;
      }
      const origAttrs = originalAttrMap.get(el);
      if (origAttrs) {
        if (origAttrs.title !== undefined && el.getAttribute('title') !== origAttrs.title) {
          el.setAttribute('title', origAttrs.title);
        }
        if (
          origAttrs.placeholder !== undefined &&
          el.getAttribute('placeholder') !== origAttrs.placeholder
        ) {
          el.setAttribute('placeholder', origAttrs.placeholder);
        }
      }
      trackedAttrElements.delete(el);
    }
  } finally {
    isApplyingDom = false;
  }
}

function processTextNode(node: Text, lang: Exclude<UiLanguageCode, 'ko'>): void {
  if (!node.isConnected || isInsideSkippedTextParent(node.parentNode)) return;
  const currentVal = node.nodeValue ?? '';

  // If React updated the text node with a new Korean string, refresh the saved original
  if (HANGUL_RE.test(currentVal)) {
    originalTextMap.set(node, currentVal);
  }
  const orig = originalTextMap.get(node);
  if (!orig || !HANGUL_RE.test(orig)) return;

  const cache = getLangCache(lang);
  const nextVal = translateFullRawString(orig, lang, cache);
  trackedTextNodes.add(node);
  if (nextVal !== null && node.nodeValue !== nextVal) {
    node.nodeValue = nextVal;
  }
}

function processElementAttrs(el: Element, lang: Exclude<UiLanguageCode, 'ko'>): void {
  if (!el.isConnected || isInsideSkippedSubtree(el)) return;
  const cache = getLangCache(lang);

  const curTitle = el.getAttribute('title');
  if (curTitle && HANGUL_RE.test(curTitle)) {
    const saved = originalAttrMap.get(el) ?? {};
    saved.title = curTitle;
    originalAttrMap.set(el, saved);
  }
  const savedTitle = originalAttrMap.get(el)?.title;
  if (savedTitle && HANGUL_RE.test(savedTitle)) {
    const tr = translateFullRawString(savedTitle, lang, cache);
    trackedAttrElements.add(el);
    if (tr !== null && el.getAttribute('title') !== tr) {
      el.setAttribute('title', tr);
    }
  }

  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    const curPh = el.getAttribute('placeholder');
    if (curPh && HANGUL_RE.test(curPh)) {
      const saved = originalAttrMap.get(el) ?? {};
      saved.placeholder = curPh;
      originalAttrMap.set(el, saved);
    }
    const savedPh = originalAttrMap.get(el)?.placeholder;
    if (savedPh && HANGUL_RE.test(savedPh)) {
      const tr = translateFullRawString(savedPh, lang, cache);
      trackedAttrElements.add(el);
      if (tr !== null && el.getAttribute('placeholder') !== tr) {
        el.setAttribute('placeholder', tr);
      }
    }
  }
}

function scanSubtree(root: Node, lang: Exclude<UiLanguageCode, 'ko'>): void {
  if (typeof document === 'undefined') return;
  isApplyingDom = true;
  try {
    if (root.nodeType === Node.TEXT_NODE) {
      processTextNode(root as Text, lang);
    } else if (root.nodeType === Node.ELEMENT_NODE) {
      const rootEl = root as Element;
      if (isInsideSkippedSubtree(rootEl)) return;
      processElementAttrs(rootEl, lang);

      const doc = rootEl.ownerDocument ?? document;
      const walker = doc.createTreeWalker(
        rootEl,
        NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
      );
      let cur: Node | null = walker.nextNode();
      while (cur) {
        if (cur.nodeType === Node.TEXT_NODE) {
          processTextNode(cur as Text, lang);
        } else if (cur.nodeType === Node.ELEMENT_NODE) {
          processElementAttrs(cur as Element, lang);
        }
        cur = walker.nextNode();
      }
    }
  } finally {
    isApplyingDom = false;
  }

  if (pendingQueue.size > 0) {
    scheduleFlushQueue(lang);
  }
  notifyListeners();
}

function applyCachedTranslationsToTracked(lang: Exclude<UiLanguageCode, 'ko'>): void {
  const cache = getLangCache(lang);
  isApplyingDom = true;
  try {
    for (const node of Array.from(trackedTextNodes)) {
      if (!node.isConnected) {
        trackedTextNodes.delete(node);
        continue;
      }
      const orig = originalTextMap.get(node);
      if (!orig) continue;
      const nextVal = translateFullRawString(orig, lang, cache);
      if (nextVal !== null && node.nodeValue !== nextVal) {
        node.nodeValue = nextVal;
      }
    }
    for (const el of Array.from(trackedAttrElements)) {
      if (!el.isConnected) {
        trackedAttrElements.delete(el);
        continue;
      }
      const origAttrs = originalAttrMap.get(el);
      if (!origAttrs) continue;
      if (origAttrs.title) {
        const tr = translateFullRawString(origAttrs.title, lang, cache);
        if (tr !== null && el.getAttribute('title') !== tr) el.setAttribute('title', tr);
      }
      if (origAttrs.placeholder) {
        const tr = translateFullRawString(origAttrs.placeholder, lang, cache);
        if (tr !== null && el.getAttribute('placeholder') !== tr) {
          el.setAttribute('placeholder', tr);
        }
      }
    }
  } finally {
    isApplyingDom = false;
  }
}

function scheduleSafetySweep(lang: Exclude<UiLanguageCode, 'ko'>, delayMs = 450): void {
  if (typeof window === 'undefined') return;
  if (sweepTimer !== null) window.clearTimeout(sweepTimer);
  sweepTimer = window.setTimeout(() => {
    sweepTimer = null;
    if (currentLang !== lang || typeof document === 'undefined' || !document.body) return;
    scanSubtree(document.body, lang);
    for (const root of Array.from(externalRoots)) {
      if (root.isConnected) {
        scanSubtree(root, lang);
      } else {
        externalRoots.delete(root);
      }
    }
  }, delayMs);
}

function scheduleFlushQueue(lang: Exclude<UiLanguageCode, 'ko'>): void {
  if (typeof window === 'undefined') return;
  if (flushTimer !== null) return;
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    void flushQueueBatch(lang);
  }, 60);
}

async function flushQueueBatch(targetLang: Exclude<UiLanguageCode, 'ko'>): Promise<void> {
  if (currentLang !== targetLang) {
    pendingQueue.clear();
    notifyListeners();
    return;
  }
  if (pendingQueue.size === 0) {
    translatingActive = false;
    notifyListeners();
    return;
  }

  const batch: string[] = [];
  for (const text of pendingQueue) {
    batch.push(text);
    pendingQueue.delete(text);
    inFlightTexts.add(text);
    if (batch.length >= 36) break;
  }

  translatingActive = true;
  notifyListeners();

  try {
    const resp = await fetch('/api/translate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ targetLang, texts: batch }),
    });
    if (resp.ok && currentLang === targetLang) {
      const payload = (await resp.json()) as { translations?: Record<string, unknown> };
      const cache = getLangCache(targetLang);
      let updated = false;
      const now = Date.now();
      if (payload.translations && typeof payload.translations === 'object') {
        for (const src of batch) {
          const rawDst = payload.translations[src];
          const dst = typeof rawDst === 'string' ? rawDst.trim() : '';
          // NEVER permanently cache untranslated Hangul responses (rate-limit / API miss / proper noun miss)
          if (dst && dst !== src && !HANGUL_RE.test(dst)) {
            cache.set(src, dst);
            failedRetryAt.delete(`${targetLang}|${src}`);
            updated = true;
          } else {
            // If partially translated (some Hangul remained), still apply transiently without polluting localStorage
            if (dst && dst !== src) {
              cache.set(src, dst);
              updated = true;
            }
            failedRetryAt.set(`${targetLang}|${src}`, now + FAILED_RETRY_TTL_MS);
          }
        }
      }
      if (updated) {
        applyCachedTranslationsToTracked(targetLang);
        scheduleSaveCache(targetLang);
      }
    } else {
      const now = Date.now();
      for (const src of batch) {
        failedRetryAt.set(`${targetLang}|${src}`, now + FAILED_RETRY_TTL_MS);
      }
    }
  } catch {
    const now = Date.now();
    for (const src of batch) {
      failedRetryAt.set(`${targetLang}|${src}`, now + FAILED_RETRY_TTL_MS);
    }
  } finally {
    for (const t of batch) inFlightTexts.delete(t);
    if (currentLang === targetLang && pendingQueue.size > 0) {
      scheduleFlushQueue(targetLang);
    } else {
      translatingActive = false;
      notifyListeners();
    }
  }
}

const OBSERVER_CONFIG: MutationObserverInit = {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: ['title', 'placeholder'],
};

const externalRoots = new Set<HTMLElement>();

function startObserver(): void {
  if (typeof document === 'undefined' || observer) return;
  observer = new MutationObserver((mutations) => {
    if (isApplyingDom || currentLang === 'ko') return;
    const activeLang = currentLang;
    for (const m of mutations) {
      if (m.type === 'childList') {
        m.addedNodes.forEach((n) => pendingDirtyRoots.add(n));
      } else if (m.type === 'characterData' && m.target) {
        pendingDirtyRoots.add(m.target);
      } else if (m.type === 'attributes' && m.target) {
        pendingDirtyRoots.add(m.target);
      }
    }
    if (pendingDirtyRoots.size === 0) return;

    if (scanTimer === null) {
      scanTimer = window.setTimeout(() => {
        scanTimer = null;
        if (currentLang !== activeLang) {
          pendingDirtyRoots.clear();
          return;
        }
        const roots = Array.from(pendingDirtyRoots);
        pendingDirtyRoots.clear();
        for (const r of roots) {
          if (r.isConnected) scanSubtree(r, activeLang);
        }
      }, 45);
    }
  });

  observer.observe(document.body, OBSERVER_CONFIG);
  for (const root of Array.from(externalRoots)) {
    if (root.isConnected) {
      observer.observe(root, OBSERVER_CONFIG);
    } else {
      externalRoots.delete(root);
    }
  }
}

export function attachExternalTranslationRoot(root: HTMLElement): () => void {
  externalRoots.add(root);
  if (currentLang !== 'ko' && root.isConnected) {
    startObserver();
    try {
      observer?.observe(root, OBSERVER_CONFIG);
    } catch {
      // Ignore cross-realm observe error
    }
    scanSubtree(root, currentLang);
    scheduleSafetySweep(currentLang, 350);
  }
  return () => {
    externalRoots.delete(root);
  };
}

function stopObserver(): void {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  pendingDirtyRoots.clear();
  if (scanTimer !== null) {
    window.clearTimeout(scanTimer);
    scanTimer = null;
  }
  if (sweepTimer !== null) {
    window.clearTimeout(sweepTimer);
    sweepTimer = null;
  }
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
}

export function setUiLanguage(nextLang: UiLanguageCode): void {
  if (!VALID_LANG_SET.has(nextLang)) return;
  currentLang = nextLang;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage error
    }
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = nextLang;
  }

  pendingQueue.clear();
  inFlightTexts.clear();
  failedRetryAt.clear();
  pendingDirtyRoots.clear();
  translatingActive = false;

  if (nextLang === 'ko') {
    stopObserver();
    restoreAllToKorean();
    notifyListeners();
    return;
  }

  // Switching between non-Korean languages: restore originals first so dictionary/API translates from source Korean
  restoreAllToKorean();
  if (typeof document !== 'undefined' && document.body) {
    startObserver();
    scanSubtree(document.body, nextLang);
    for (const root of Array.from(externalRoots)) {
      if (root.isConnected) {
        scanSubtree(root, nextLang);
      } else {
        externalRoots.delete(root);
      }
    }
    // Secondary sweep catches any React re-renders triggered by synchronized starLabelLanguage change
    scheduleSafetySweep(nextLang, 350);
  }
  notifyListeners();
}

export function initLiveTranslator(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = currentLang;
  if (currentLang !== 'ko' && document.body) {
    startObserver();
    window.setTimeout(() => {
      if (currentLang !== 'ko' && document.body) {
        scanSubtree(document.body, currentLang);
        scheduleSafetySweep(currentLang, 900);
      }
    }, 120);
  }
}

export function clearTranslationCache(): void {
  cacheByLang.clear();
  failedRetryAt.clear();
  if (typeof window !== 'undefined') {
    try {
      for (const opt of UI_LANGUAGE_OPTIONS) {
        if (opt.code !== 'ko') {
          window.localStorage.removeItem(`${CACHE_STORAGE_PREFIX}${opt.code}`);
          window.localStorage.removeItem(`${LEGACY_CACHE_PREFIX}${opt.code}`);
        }
      }
    } catch {
      // Ignore
    }
  }
  if (currentLang !== 'ko' && typeof document !== 'undefined' && document.body) {
    restoreAllToKorean();
    scanSubtree(document.body, currentLang);
    for (const root of Array.from(externalRoots)) {
      if (root.isConnected) {
        scanSubtree(root, currentLang);
      } else {
        externalRoots.delete(root);
      }
    }
  }
}
