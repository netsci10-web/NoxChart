import {
  LayerSettings,
  OpticsSettings,
  UiThemePresetId,
} from '../types/astronomy';
import { isValidUiThemePresetId } from './themeClasses';
import { clampUiFontSizeStep, isValidUiFontFamily, UiFontFamily } from './uiTypography';

export const USER_CUSTOM_THEME_STORAGE_KEY = 'noxchart_user_custom_theme_v1';

export const THEME_LINKED_LAYER_COLOR_KEYS = [
  'constellationLineColor',
  'constellationNameColor',
  'starOutlineColor',
  'starLabelColor',
  'solarSystemLabelColor',
  'doubleStarColor',
  'dsoColor',
  'messierColor',
  'caldwellColor',
  'ngcIcColor',
  'gridEqColor',
  'gridAltAzColor',
] as const satisfies readonly (keyof LayerSettings)[];

export const THEME_STYLE_LAYER_KEYS = [
  ...THEME_LINKED_LAYER_COLOR_KEYS,
  'sessionPlanColor',
  'challengeColor',
  'showStarColors',
  'showStarOutlines',
  'starOutlineOpacity',
  'starLabelOpacity',
  'constellationLineStyle',
  'constellationLineOpacity',
  'constellationBoundaryOpacity',
  'constellationNameOpacity',
  'constellationProjectionMode',
  'constellationArtOpacity',
  'gridLineWidth',
  'gridLineOpacity',
  'solarSystemLabelOpacity',
  'doubleStarSymbolOpacity',
  'doubleStarLabelOpacity',
  'dsoSymbolOpacity',
  'dsoLabelOpacity',
  'messierLabelOpacity',
  'caldwellLabelOpacity',
  'ngcIcLabelOpacity',
  'sessionPlanOpacity',
  'challengeOpacity',
  'challengeLineWidth',
] as const satisfies readonly (keyof LayerSettings)[];

export const THEME_LINKED_LAYER_COLOR_RESET: Partial<LayerSettings> = {
  constellationLineColor: '',
  constellationNameColor: '',
  starOutlineColor: '',
  starLabelColor: '',
  solarSystemLabelColor: '',
  doubleStarColor: '',
  dsoColor: '',
  messierColor: '',
  caldwellColor: '',
  ngcIcColor: '',
  gridEqColor: '',
  gridAltAzColor: '',
};

export interface UserCustomThemeOpticsColors {
  crosshairColor?: string;
  telradColor?: string;
  eyepieceColor?: string;
  sensorBoxColor?: string;
}

export interface UserCustomThemeSnapshot {
  basePresetId: UiThemePresetId;
  updatedAt: number;
  layers: Partial<LayerSettings>;
  opticsColors?: UserCustomThemeOpticsColors;
  redIntensity?: number;
  uiFontFamily?: UiFontFamily;
  uiFontSizeStep?: number;
}

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function sanitizeHexOpt(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toUpperCase() : undefined;
}

export function extractThemeStyleLayers(layers: LayerSettings): Partial<LayerSettings> {
  const out: Partial<LayerSettings> = {};
  for (const key of THEME_STYLE_LAYER_KEYS) {
    const val = layers[key];
    if (val !== undefined) {
      (out as Record<string, unknown>)[key] = val;
    }
  }
  return out;
}

export function extractThemeOpticsColors(optics: OpticsSettings): UserCustomThemeOpticsColors {
  const out: UserCustomThemeOpticsColors = {};
  const crosshair = sanitizeHexOpt(optics.crosshairColor);
  const telrad = sanitizeHexOpt(optics.telradColor);
  const eyepiece = sanitizeHexOpt(optics.eyepieceColor);
  const sensor = sanitizeHexOpt(optics.sensorBoxColor);
  if (crosshair) out.crosshairColor = crosshair;
  if (telrad) out.telradColor = telrad;
  if (eyepiece) out.eyepieceColor = eyepiece;
  if (sensor) out.sensorBoxColor = sensor;
  return out;
}

export function buildUserCustomThemeSnapshot(params: {
  basePresetId: UiThemePresetId;
  layers: LayerSettings;
  optics: OpticsSettings;
  redIntensity: number;
  uiFontFamily: UiFontFamily;
  uiFontSizeStep: number;
}): UserCustomThemeSnapshot {
  return {
    basePresetId: params.basePresetId,
    updatedAt: Date.now(),
    layers: extractThemeStyleLayers(params.layers),
    opticsColors: extractThemeOpticsColors(params.optics),
    redIntensity: params.redIntensity,
    uiFontFamily: params.uiFontFamily,
    uiFontSizeStep: params.uiFontSizeStep,
  };
}

export function computeThemeStyleSignature(params: {
  layers: LayerSettings;
  optics: OpticsSettings;
  redIntensity: number;
  uiFontFamily: UiFontFamily;
  uiFontSizeStep: number;
}): string {
  const layerSlice: Record<string, unknown> = {};
  for (const key of THEME_STYLE_LAYER_KEYS) {
    layerSlice[key] = params.layers[key] ?? null;
  }
  return JSON.stringify({
    layers: layerSlice,
    opticsColors: extractThemeOpticsColors(params.optics),
    redIntensity: params.redIntensity,
    uiFontFamily: params.uiFontFamily,
    uiFontSizeStep: params.uiFontSizeStep,
  });
}

export function getUserCustomThemeAccentPreview(
  snapshot: UserCustomThemeSnapshot | null,
  fallbackAccent: string
): string {
  if (!snapshot) return fallbackAccent;
  const candidates = [
    snapshot.layers.constellationLineColor,
    snapshot.layers.starOutlineColor,
    snapshot.layers.starLabelColor,
    snapshot.layers.dsoColor,
    snapshot.layers.gridAltAzColor,
    snapshot.layers.constellationNameColor,
    snapshot.layers.doubleStarColor,
    snapshot.layers.solarSystemLabelColor,
    snapshot.opticsColors?.sensorBoxColor,
    snapshot.opticsColors?.eyepieceColor,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && HEX_COLOR_RE.test(c.trim())) {
      return c.trim().toUpperCase();
    }
  }
  return fallbackAccent;
}

export function sanitizeUserCustomTheme(raw: unknown): UserCustomThemeSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!isValidUiThemePresetId(obj.basePresetId)) return null;

  const layersOut: Partial<LayerSettings> = {};
  if (obj.layers && typeof obj.layers === 'object') {
    const rawLayers = obj.layers as Record<string, unknown>;
    for (const key of THEME_STYLE_LAYER_KEYS) {
      const val = rawLayers[key];
      if (val === undefined) continue;
      if (key.endsWith('Color')) {
        if (val === '') {
          (layersOut as Record<string, unknown>)[key] = '';
        } else {
          const hex = sanitizeHexOpt(val);
          if (hex) (layersOut as Record<string, unknown>)[key] = hex;
        }
      } else if (
        key === 'showStarColors' ||
        key === 'showStarOutlines'
      ) {
        if (typeof val === 'boolean') {
          (layersOut as Record<string, unknown>)[key] = val;
        }
      } else if (key === 'constellationLineStyle') {
        if (val === 'modern' || val === 'traditional') {
          layersOut.constellationLineStyle = val;
        }
      } else if (key === 'constellationProjectionMode') {
        if (val === 'modern' || val === 'classical') {
          layersOut.constellationProjectionMode = val;
        }
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        (layersOut as Record<string, unknown>)[key] = val;
      }
    }
  }

  const opticsColorsOut: UserCustomThemeOpticsColors = {};
  if (obj.opticsColors && typeof obj.opticsColors === 'object') {
    const oc = obj.opticsColors as Record<string, unknown>;
    const crosshair = sanitizeHexOpt(oc.crosshairColor);
    const telrad = sanitizeHexOpt(oc.telradColor);
    const eyepiece = sanitizeHexOpt(oc.eyepieceColor);
    const sensor = sanitizeHexOpt(oc.sensorBoxColor);
    if (crosshair) opticsColorsOut.crosshairColor = crosshair;
    if (telrad) opticsColorsOut.telradColor = telrad;
    if (eyepiece) opticsColorsOut.eyepieceColor = eyepiece;
    if (sensor) opticsColorsOut.sensorBoxColor = sensor;
  }

  return {
    basePresetId: obj.basePresetId,
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : Date.now(),
    layers: layersOut,
    opticsColors: opticsColorsOut,
    redIntensity:
      typeof obj.redIntensity === 'number' && Number.isFinite(obj.redIntensity)
        ? Math.max(0, Math.min(100, Math.round(obj.redIntensity)))
        : undefined,
    uiFontFamily: isValidUiFontFamily(obj.uiFontFamily) ? obj.uiFontFamily : undefined,
    uiFontSizeStep:
      typeof obj.uiFontSizeStep === 'number' && Number.isFinite(obj.uiFontSizeStep)
        ? clampUiFontSizeStep(obj.uiFontSizeStep)
        : undefined,
  };
}

export function loadUserCustomTheme(): UserCustomThemeSnapshot | null {
  try {
    const raw = localStorage.getItem(USER_CUSTOM_THEME_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeUserCustomTheme(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveUserCustomTheme(snapshot: UserCustomThemeSnapshot | null): void {
  try {
    if (!snapshot) {
      localStorage.removeItem(USER_CUSTOM_THEME_STORAGE_KEY);
    } else {
      localStorage.setItem(USER_CUSTOM_THEME_STORAGE_KEY, JSON.stringify(snapshot));
    }
  } catch {
    // Ignore storage quota errors
  }
}
