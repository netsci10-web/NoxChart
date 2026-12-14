import { ThemeMode, UiThemePresetId } from '../types/astronomy';

export interface UiThemeStyles {
  shell: string;
  header: string;
  panel: string;
  panelMuted: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  input: string;
  buttonIdle: string;
  buttonActive: string;
  buttonSave: string;
  buttonLoad: string;
  accentText: string;
  hudOverlay: string;
  divider: string;
}

export interface UiThemePresetDefinition {
  id: UiThemePresetId;
  order: number;
  name: string;
  subtitle: string;
  accentName: string;
  description: string;
  chartMode: ThemeMode;
  isLight: boolean;
  bgMain: string;
  bgSurface: string;
  bgHover: string;
  accent: string;
  accentText: string;
  accentContrast: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  hudBg: string;
  inputBg: string;
}

export const UI_THEME_PRESETS: readonly UiThemePresetDefinition[] = [
  {
    id: 'pure-carbon',
    order: 1,
    name: '퓨어 카본 & 티타늄',
    subtitle: '기본 · 무채색 미니멀',
    accentName: '실버 화이트',
    description:
      '성도 캔버스 색상을 방해하지 않는 무채색. 메뉴에서 색채를 완전히 배제하여 캔버스 위의 별 등급별 색상(분광형)이나 성운의 본연의 색을 가장 정확하게 보여줍니다.',
    chartMode: 'dark',
    isLight: false,
    bgMain: '#1B1C20',
    bgSurface: '#25272D',
    bgHover: '#32353D',
    accent: '#E4E4E7',
    accentText: '#E4E4E7',
    accentContrast: '#121212',
    textPrimary: '#FAFAFA',
    textSecondary: '#D4D4D8',
    textMuted: '#A1A1AA',
    border: '#383B44',
    hudBg: 'rgba(27, 28, 32, 0.94)',
    inputBg: '#25272D',
  },
  {
    id: 'red-night',
    order: 2,
    name: '적색 암순응 모드',
    subtitle: '야간 필드용',
    accentName: '딥 레드',
    description:
      '실제 관측지 현장 필수 테마. 동공 수축을 막아 암순응을 유지하며, 반전 백색 성도를 띄울 때도 눈부심을 최소화합니다.',
    chartMode: 'red',
    isLight: false,
    bgMain: '#180506',
    bgSurface: '#24090B',
    bgHover: '#340E11',
    accent: '#DC2626',
    accentText: '#EF4444',
    accentContrast: '#FFF5F5',
    textPrimary: '#FCA5A5',
    textSecondary: '#EF4444',
    textMuted: '#B91C1C',
    border: '#4D1418',
    hudBg: 'rgba(24, 5, 6, 0.94)',
    inputBg: '#200709',
  },
  {
    id: 'deep-navy',
    order: 3,
    name: '딥 나이트 네이비',
    subtitle: '천문 앱 표준 다크',
    accentName: '시안 블루',
    description:
      '가장 무난한 천문 앱 표준. 어두운 밤하늘 캔버스와 자연스럽게 어우러지며 장시간 편집 시 눈의 피로가 적습니다.',
    chartMode: 'dark',
    isLight: false,
    bgMain: '#131C30',
    bgSurface: '#1B2742',
    bgHover: '#253558',
    accent: '#38BDF8',
    accentText: '#38BDF8',
    accentContrast: '#07131F',
    textPrimary: '#E2E8F0',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    border: '#2B3E63',
    hudBg: 'rgba(19, 28, 48, 0.94)',
    inputBg: '#1B2742',
  },
  {
    id: 'midnight-amber',
    order: 4,
    name: '미드나잇 슬레이트 & 앰버',
    subtitle: '광학 장비 감성',
    accentName: '웜 앰버',
    description:
      '고급 광학 장비·성도집 감성. 차가운 무채색 배경에 따뜻한 호박색 포인트를 주어 시야원(FOV)이나 천체 좌표 표시가 직관적입니다.',
    chartMode: 'dark',
    isLight: false,
    bgMain: '#1C1D23',
    bgSurface: '#262831',
    bgHover: '#323541',
    accent: '#F59E0B',
    accentText: '#FBBF24',
    accentContrast: '#121417',
    textPrimary: '#F3F4F6',
    textSecondary: '#D1D5DB',
    textMuted: '#9CA3AF',
    border: '#3C404E',
    hudBg: 'rgba(28, 29, 35, 0.94)',
    inputBg: '#262831',
  },
  {
    id: 'obsidian-emerald',
    order: 5,
    name: '옵시디언 & 에메랄드',
    subtitle: '관측 제어 콘솔',
    accentName: '에메랄드 그린',
    description:
      'N.I.N.A.·천체촬영 제어 툴 스타일. 차분한 흑녹색 배경에 시인성 높은 에메랄드 포인트를 주어 좌표나 노출 설정 등 수치 데이터를 읽기에 쾌적합니다.',
    chartMode: 'dark',
    isLight: false,
    bgMain: '#101D1A',
    bgSurface: '#172925',
    bgHover: '#203833',
    accent: '#10B981',
    accentText: '#34D399',
    accentContrast: '#052E16',
    textPrimary: '#ECFDF5',
    textSecondary: '#A7F3D0',
    textMuted: '#6EE7B7',
    border: '#284640',
    hudBg: 'rgba(16, 29, 26, 0.94)',
    inputBg: '#172925',
  },
  {
    id: 'cosmic-violet',
    order: 6,
    name: '코스믹 바이올렛',
    subtitle: '성운·딥스카이 감성',
    accentName: '네뷸라 퍼플',
    description:
      '딥스카이(성운·은하) 관측 특화. 깊은 보랏빛 어둠 속에 자수정 색상을 배치해 메시에(Messier)·NGC 목록을 탐색할 때 신비로운 몰입감을 줍니다.',
    chartMode: 'dark',
    isLight: false,
    bgMain: '#1A132E',
    bgSurface: '#241B3F',
    bgHover: '#312554',
    accent: '#A855F7',
    accentText: '#C084FC',
    accentContrast: '#FFFFFF',
    textPrimary: '#F3E8FF',
    textSecondary: '#D8B4FE',
    textMuted: '#A78BFA',
    border: '#3E3069',
    hudBg: 'rgba(26, 19, 46, 0.94)',
    inputBg: '#241B3F',
  },
  {
    id: 'warm-paper',
    order: 7,
    name: '웜 페이퍼 라이트',
    subtitle: '인쇄·주간 편집용',
    accentName: '인디고 네이비',
    description:
      '출력용 반전 성도(흰 배경·검은 별) 제작용. 실제 종이 인쇄물과 화면의 대비 차이를 줄여 출력 결과를 정확히 가늠할 수 있습니다.',
    chartMode: 'white',
    isLight: true,
    bgMain: '#ECE8DF',
    bgSurface: '#E2DDD1',
    bgHover: '#D6D0C2',
    accent: '#1E3A8A',
    accentText: '#1E3A8A',
    accentContrast: '#FFFFFF',
    textPrimary: '#1F2937',
    textSecondary: '#374151',
    textMuted: '#6B7280',
    border: '#C7C0B2',
    hudBg: 'rgba(236, 232, 223, 0.95)',
    inputBg: '#FAF8F4',
  },
  {
    id: 'antique-parchment',
    order: 8,
    name: '앤티크 양피지 & 청동',
    subtitle: '클래식 성도집',
    accentName: '버니시드 브론즈',
    description:
      '17~18세기 고전 별자리 지도 감성. 출력용 반전 성도에 별자리 그림(아스테리즘)이나 고전적인 장식 요소를 얹을 때 가장 잘 어울립니다.',
    chartMode: 'white',
    isLight: true,
    bgMain: '#E9DFCE',
    bgSurface: '#DED1BC',
    bgHover: '#D2C2A8',
    accent: '#9A3412',
    accentText: '#9A3412',
    accentContrast: '#FFFBEB',
    textPrimary: '#292524',
    textSecondary: '#44403C',
    textMuted: '#78716C',
    border: '#C3B195',
    hudBg: 'rgba(233, 223, 206, 0.95)',
    inputBg: '#F6F1E7',
  },
  {
    id: 'frost-blue',
    order: 9,
    name: '프로스트 블루',
    subtitle: '주간·설계 도면용',
    accentName: '오션 블루',
    description:
      '정밀 광학 설계도(청사진) 느낌. 밝고 차가운 회청색 톤으로, 주간에 아이피스 시야원(FOV) 계산이나 관측 계획을 짤 때 깔끔하고 정돈된 인상을 줍니다.',
    chartMode: 'white',
    isLight: true,
    bgMain: '#DFE8F2',
    bgSurface: '#D1DFEE',
    bgHover: '#C0D3E7',
    accent: '#0284C7',
    accentText: '#0369A1',
    accentContrast: '#FFFFFF',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#64748B',
    border: '#AEBFD4',
    hudBg: 'rgba(223, 232, 242, 0.95)',
    inputBg: '#F4F8FC',
  },
];

const PRESET_MAP = new Map<UiThemePresetId, UiThemePresetDefinition>(
  UI_THEME_PRESETS.map((p) => [p.id, p])
);

export function isValidUiThemePresetId(value: unknown): value is UiThemePresetId {
  return typeof value === 'string' && PRESET_MAP.has(value as UiThemePresetId);
}

export function getUiThemePreset(id: UiThemePresetId): UiThemePresetDefinition {
  return PRESET_MAP.get(id) ?? UI_THEME_PRESETS[0];
}

export function getDefaultPresetForThemeMode(mode: ThemeMode): UiThemePresetId {
  if (mode === 'red') return 'red-night';
  if (mode === 'white') return 'warm-paper';
  return 'pure-carbon';
}

export function applyUiThemePresetToDom(presetId: UiThemePresetId): UiThemePresetDefinition {
  const preset = getUiThemePreset(presetId);
  if (typeof document !== 'undefined') {
    const el = document.documentElement;
    el.dataset.uiTheme = preset.id;
    el.style.setProperty('--ui-bg-main', preset.bgMain);
    el.style.setProperty('--ui-bg-surface', preset.bgSurface);
    el.style.setProperty('--ui-bg-hover', preset.bgHover);
    el.style.setProperty('--ui-accent', preset.accent);
    el.style.setProperty('--ui-accent-text', preset.accentText);
    el.style.setProperty('--ui-accent-contrast', preset.accentContrast);
    el.style.setProperty('--ui-text-primary', preset.textPrimary);
    el.style.setProperty('--ui-text-secondary', preset.textSecondary);
    el.style.setProperty('--ui-text-muted', preset.textMuted);
    el.style.setProperty('--ui-border', preset.border);
    el.style.setProperty('--ui-hud-bg', preset.hudBg);
    el.style.setProperty('--ui-input-bg', preset.inputBg);
    const headerBg = preset.isLight
      ? `color-mix(in srgb, ${preset.bgSurface} 82%, ${preset.border} 18%)`
      : `color-mix(in srgb, ${preset.bgMain} 52%, ${preset.bgSurface} 48%)`;
    const headerBorder =
      preset.chartMode === 'red'
        ? `color-mix(in srgb, ${preset.border} 48%, ${preset.accent} 52%)`
        : preset.isLight
        ? `color-mix(in srgb, ${preset.border} 68%, ${preset.textSecondary} 32%)`
        : `color-mix(in srgb, ${preset.border} 65%, ${preset.textSecondary} 35%)`;
    el.style.setProperty('--ui-header-bg', headerBg);
    el.style.setProperty('--ui-header-border', headerBorder);
  }
  return preset;
}

export function getUiTheme(theme: ThemeMode): UiThemeStyles {
  if (theme === 'red') {
    return {
      shell: 'bg-[var(--ui-bg-main,#180506)] text-[var(--ui-text-primary,#FCA5A5)]',
      header:
        'bg-[var(--ui-bg-main,#180506)] border-[var(--ui-border,#4D1418)] text-[var(--ui-text-primary,#FCA5A5)]',
      panel:
        'bg-[var(--ui-bg-main,#180506)] border-[var(--ui-border,#4D1418)] text-[var(--ui-text-primary,#FCA5A5)]',
      panelMuted:
        'bg-[var(--ui-bg-surface,#24090B)] border-[var(--ui-border,#4D1418)] text-[var(--ui-text-primary,#FCA5A5)]',
      border: 'border-[var(--ui-border,#4D1418)]',
      textPrimary: 'text-[var(--ui-text-primary,#FCA5A5)]',
      textSecondary: 'text-[var(--ui-text-secondary,#EF4444)]',
      textMuted: 'text-[var(--ui-text-muted,#B91C1C)]',
      input:
        'bg-[var(--ui-input-bg,#200709)] border-[var(--ui-border,#5C1111)] text-[var(--ui-text-primary,#FCA5A5)] placeholder:text-[var(--ui-text-muted,#7F1D1D)] focus:border-[var(--ui-accent,#DC2626)] focus:outline-none',
      buttonIdle:
        'bg-[var(--ui-bg-surface,#24090B)] text-[var(--ui-text-secondary,#EF4444)] border-[var(--ui-border,#4D1418)] hover:bg-[var(--ui-bg-hover,#340E11)] hover:text-[var(--ui-text-primary,#FCA5A5)]',
      buttonActive:
        'bg-[var(--ui-accent,#DC2626)] text-[var(--ui-accent-contrast,#FFF5F5)] border-[var(--ui-accent,#DC2626)]',
      buttonSave:
        'bg-[#2B0606] text-[#FF7878] border-[#8A1C1C] hover:bg-[#3E0909] hover:text-[#FFA0A0]',
      buttonLoad:
        'bg-[#1F0404] text-[#F87171] border-[#6E1616] hover:bg-[#310707] hover:text-[#FF9494]',
      accentText: 'text-[var(--ui-accent-text,#EF4444)]',
      hudOverlay:
        'bg-[var(--ui-hud-bg,rgba(24,5,6,0.94))] border-[var(--ui-border,#5C1111)] text-[var(--ui-text-primary,#FCA5A5)]',
      divider: 'border-[var(--ui-border,#4D1418)]',
    };
  }

  if (theme === 'white') {
    return {
      shell: 'bg-[var(--ui-bg-main,#ECE8DF)] text-[var(--ui-text-primary,#1F2937)]',
      header:
        'bg-[var(--ui-bg-surface,#E2DDD1)] border-[var(--ui-border,#C7C0B2)] text-[var(--ui-text-primary,#1F2937)]',
      panel:
        'bg-[var(--ui-bg-main,#ECE8DF)] border-[var(--ui-border,#C7C0B2)] text-[var(--ui-text-primary,#1F2937)]',
      panelMuted:
        'bg-[var(--ui-bg-surface,#E2DDD1)] border-[var(--ui-border,#C7C0B2)] text-[var(--ui-text-primary,#1F2937)]',
      border: 'border-[var(--ui-border,#C7C0B2)]',
      textPrimary: 'text-[var(--ui-text-primary,#1F2937)]',
      textSecondary: 'text-[var(--ui-text-secondary,#374151)]',
      textMuted: 'text-[var(--ui-text-muted,#6B7280)]',
      input:
        'bg-[var(--ui-input-bg,#FAF8F4)] border-[var(--ui-border,#C7C0B2)] text-[var(--ui-text-primary,#1F2937)] placeholder:text-[var(--ui-text-muted,#9CA3AF)] focus:border-[var(--ui-accent,#1E3A8A)] focus:outline-none',
      buttonIdle:
        'bg-[var(--ui-bg-surface,#E2DDD1)] text-[var(--ui-text-secondary,#374151)] border-[var(--ui-border,#C7C0B2)] hover:bg-[var(--ui-bg-hover,#D6D0C2)] hover:text-[var(--ui-text-primary,#1F2937)]',
      buttonActive:
        'bg-[var(--ui-accent,#1E3A8A)] text-[var(--ui-accent-contrast,#FFFFFF)] border-[var(--ui-accent,#1E3A8A)]',
      buttonSave:
        'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 hover:text-emerald-800',
      buttonLoad:
        'bg-sky-50 text-sky-700 border-sky-300 hover:bg-sky-100 hover:text-sky-800',
      accentText: 'text-[var(--ui-accent-text,#1E3A8A)]',
      hudOverlay:
        'bg-[var(--ui-hud-bg,rgba(236,232,223,0.95))] border-[var(--ui-border,#C7C0B2)] text-[var(--ui-text-primary,#1F2937)]',
      divider: 'border-[var(--ui-border,#C7C0B2)]',
    };
  }

  // Dark Modes (Default: Pure Carbon & Titanium, plus Deep Navy, Midnight Slate & Amber, Obsidian & Emerald, Cosmic Violet)
  return {
    shell: 'bg-[var(--ui-bg-main,#1B1C20)] text-[var(--ui-text-primary,#FAFAFA)]',
    header:
      'bg-[var(--ui-bg-main,#1B1C20)] border-[var(--ui-border,#383B44)] text-[var(--ui-text-primary,#FAFAFA)]',
    panel:
      'bg-[var(--ui-bg-main,#1B1C20)] border-[var(--ui-border,#383B44)] text-[var(--ui-text-primary,#FAFAFA)]',
    panelMuted:
      'bg-[var(--ui-bg-surface,#25272D)] border-[var(--ui-border,#383B44)] text-[var(--ui-text-primary,#FAFAFA)]',
    border: 'border-[var(--ui-border,#383B44)]',
    textPrimary: 'text-[var(--ui-text-primary,#FAFAFA)]',
    textSecondary: 'text-[var(--ui-text-secondary,#D4D4D8)]',
    textMuted: 'text-[var(--ui-text-muted,#A1A1AA)]',
    input:
      'bg-[var(--ui-input-bg,#25272D)] border-[var(--ui-border,#383B44)] text-[var(--ui-text-primary,#FAFAFA)] placeholder:text-[var(--ui-text-muted,#A1A1AA)] focus:border-[var(--ui-accent,#E4E4E7)] focus:outline-none',
    buttonIdle:
      'bg-[var(--ui-bg-surface,#25272D)] text-[var(--ui-text-secondary,#D4D4D8)] border-[var(--ui-border,#383B44)] hover:bg-[var(--ui-bg-hover,#32353D)] hover:text-[var(--ui-text-primary,#FAFAFA)]',
    buttonActive:
      'bg-[var(--ui-accent,#E4E4E7)] text-[var(--ui-accent-contrast,#121212)] border-[var(--ui-accent,#E4E4E7)]',
    buttonSave:
      'bg-emerald-500/15 text-emerald-300 border-emerald-500/45 hover:bg-emerald-500/25 hover:text-emerald-200',
    buttonLoad:
      'bg-sky-500/15 text-sky-300 border-sky-500/45 hover:bg-sky-500/25 hover:text-sky-200',
    accentText: 'text-[var(--ui-accent-text,#E4E4E7)]',
    hudOverlay:
      'bg-[var(--ui-hud-bg,rgba(27,28,32,0.94))] border-[var(--ui-border,#383B44)] text-[var(--ui-text-primary,#FAFAFA)]',
    divider: 'border-[var(--ui-border,#383B44)]',
  };
}

/**
 * Emphasis for selected / primary controls in the DWARF telescope windows: a tinted accent
 * instead of a bright solid fill, so the controls don't spoil dark adaptation at night.
 * The light theme keeps its normal solid accent.
 */
export function getNightActiveClass(theme: ThemeMode): string {
  if (theme === 'white') return getUiTheme('white').buttonActive;
  if (theme === 'red') return 'bg-red-950/80 border-red-600/70 text-red-200 hover:bg-red-900/70';
  return 'bg-sky-400/15 border-sky-300/45 text-sky-100 hover:bg-sky-400/25';
}
