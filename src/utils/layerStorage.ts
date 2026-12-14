import {
  ConstellationLineStyle,
  ConstellationProjectionMode,
  DsoType,
  HipsSettings,
  HipsSurveyId,
  LayerSettings,
} from '../types/astronomy';

export const LAYER_SETTINGS_STORAGE_KEY = 'noxchart_layer_settings_v1';

export interface LayerSettingsBundle {
  layers: LayerSettings;
  hips: HipsSettings;
}

interface LayerSettingsFilePayload {
  format: 'noxchart-layer-settings';
  version: 1;
  exportedAt: string;
  layers: LayerSettings;
  hips: HipsSettings;
}

const ALL_DSO_CATEGORIES_ENABLED: Record<DsoType, boolean> = {
  GX: true,
  OC: true,
  GC: true,
  DN: true,
  DARK: true,
  PN: true,
  SNR: true,
  AST: true,
};

const VALID_CONSTELLATION_STYLES: ConstellationLineStyle[] = ['modern', 'traditional'];
const VALID_HIPS_SURVEYS: HipsSurveyId[] = ['dss2', '2mass', 'allwise'];

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function readBool(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function readHexColor(val: unknown, fallback: string, allowEmpty = false): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (allowEmpty && trimmed === '') return '';
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  return fallback;
}

function sanitizeDsoCategories(
  val: unknown,
  fallback: Record<DsoType, boolean>
): Record<DsoType, boolean> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) {
    return {
      ...ALL_DSO_CATEGORIES_ENABLED,
      ...fallback,
    };
  }
  const rec = val as Record<string, unknown>;
  return {
    GX: readBool(rec.GX, fallback.GX ?? true),
    OC: readBool(rec.OC, fallback.OC ?? true),
    GC: readBool(rec.GC, fallback.GC ?? true),
    DN: readBool(rec.DN, fallback.DN ?? true),
    DARK: readBool(rec.DARK, fallback.DARK ?? true),
    PN: readBool(rec.PN, fallback.PN ?? true),
    SNR: readBool(rec.SNR, fallback.SNR ?? true),
    AST: readBool(rec.AST, fallback.AST ?? true),
  };
}

export function sanitizeLayerSettings(
  raw: unknown,
  fallback: LayerSettings
): LayerSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...fallback,
      catalogFilter: 'all',
      dsoCategories: { ...ALL_DSO_CATEGORIES_ENABLED },
    };
  }
  const obj = raw as Record<string, unknown>;
  const styleRaw = obj.constellationLineStyle;
  const constellationLineStyle: ConstellationLineStyle =
    typeof styleRaw === 'string' &&
    VALID_CONSTELLATION_STYLES.includes(styleRaw as ConstellationLineStyle)
      ? (styleRaw as ConstellationLineStyle)
      : fallback.constellationLineStyle;

  return {
    showGridEq: readBool(obj.showGridEq, fallback.showGridEq),
    gridEqColor: readHexColor(obj.gridEqColor, fallback.gridEqColor ?? '', true),
    showGridAltAz: readBool(obj.showGridAltAz, fallback.showGridAltAz),
    gridAltAzColor: readHexColor(obj.gridAltAzColor, fallback.gridAltAzColor ?? '', true),
    showGridLabels: readBool(obj.showGridLabels, fallback.showGridLabels),
    gridLabelYPercent: clampNum(obj.gridLabelYPercent, fallback.gridLabelYPercent ?? 80, 5, 95),
    gridLabelXPercent: clampNum(obj.gridLabelXPercent, fallback.gridLabelXPercent ?? 20, 5, 95),
    gridLineWidth: clampNum(obj.gridLineWidth, fallback.gridLineWidth, 0.2, 2.5),
    gridLineOpacity: clampNum(obj.gridLineOpacity, fallback.gridLineOpacity, 0.05, 1.0),
    showHorizon: readBool(obj.showHorizon, fallback.showHorizon),
    showTerrain: readBool(obj.showTerrain, fallback.showTerrain),
    showEcliptic: readBool(obj.showEcliptic, fallback.showEcliptic),
    showLunarOrbit: readBool(obj.showLunarOrbit, fallback.showLunarOrbit),
    showCelestialPoles: readBool(obj.showCelestialPoles, fallback.showCelestialPoles),
    showMilkyWay: readBool(obj.showMilkyWay, fallback.showMilkyWay),
    showNebulaContours: readBool(obj.showNebulaContours, fallback.showNebulaContours),
    showConstellationLines: readBool(
      obj.showConstellationLines,
      fallback.showConstellationLines
    ),
    constellationLineColor: readHexColor(
      obj.constellationLineColor,
      fallback.constellationLineColor ?? '',
      true
    ),
    constellationLineStyle,
    constellationLineOpacity: clampNum(
      obj.constellationLineOpacity,
      fallback.constellationLineOpacity,
      0.05,
      1.0
    ),
    constellationProjectionMode:
      obj.constellationProjectionMode === 'modern' ||
      obj.constellationProjectionMode === 'classical'
        ? (obj.constellationProjectionMode as ConstellationProjectionMode)
        : fallback.constellationProjectionMode ?? 'modern',
    showConstellationArt: readBool(
      obj.showConstellationArt,
      obj.constellationProjectionMode === 'classical'
        ? true
        : fallback.showConstellationArt ?? false
    ),
    constellationArtScope:
      obj.constellationArtScope === 'center' || obj.constellationArtScope === 'all'
        ? obj.constellationArtScope
        : fallback.constellationArtScope ?? 'all',
    constellationArtOpacity: clampNum(
      obj.constellationArtOpacity,
      fallback.constellationArtOpacity ?? 0.45,
      0.05,
      1.0
    ),
    showConstellationBoundaries: readBool(
      obj.showConstellationBoundaries,
      fallback.showConstellationBoundaries
    ),
    constellationBoundaryOpacity: clampNum(
      obj.constellationBoundaryOpacity ?? obj.constellationLineOpacity,
      fallback.constellationBoundaryOpacity ?? fallback.constellationLineOpacity,
      0.05,
      1.0
    ),
    showConstellationNames: readBool(
      obj.showConstellationNames,
      fallback.showConstellationNames
    ),
    constellationNameColor: readHexColor(
      obj.constellationNameColor,
      fallback.constellationNameColor ?? '',
      true
    ),
    constellationNameOpacity: clampNum(
      obj.constellationNameOpacity ?? obj.constellationLineOpacity,
      fallback.constellationNameOpacity ?? fallback.constellationLineOpacity,
      0.05,
      1.0
    ),
    showSolarSystem: readBool(obj.showSolarSystem, fallback.showSolarSystem),
    showSolarSun: readBool(
      obj.showSolarSun,
      typeof obj.showSolarSystem === 'boolean' ? obj.showSolarSystem : fallback.showSolarSun
    ),
    showSolarPlanets: readBool(
      obj.showSolarPlanets,
      typeof obj.showSolarSystem === 'boolean' ? obj.showSolarSystem : fallback.showSolarPlanets
    ),
    showSolarMoons: readBool(
      obj.showSolarMoons,
      typeof obj.showSolarSystem === 'boolean' ? obj.showSolarSystem : fallback.showSolarMoons
    ),
    showSolarDwarfs: readBool(
      obj.showSolarDwarfs,
      typeof obj.showSolarSystem === 'boolean' ? obj.showSolarSystem : fallback.showSolarDwarfs
    ),
    showSolarAsteroids: readBool(
      obj.showSolarAsteroids,
      typeof obj.showSolarSystem === 'boolean' ? obj.showSolarSystem : fallback.showSolarAsteroids
    ),
    asteroidMaxMag: clampNum(obj.asteroidMaxMag, fallback.asteroidMaxMag ?? 15.0, 6.0, 18.0),
    asteroidHideBelowHorizon: readBool(
      obj.asteroidHideBelowHorizon,
      fallback.asteroidHideBelowHorizon ?? false
    ),
    asteroidHideNearSun: readBool(
      obj.asteroidHideNearSun,
      fallback.asteroidHideNearSun ?? false
    ),
    showSolarComets: readBool(
      obj.showSolarComets,
      typeof obj.showSolarSystem === 'boolean' ? obj.showSolarSystem : fallback.showSolarComets
    ),
    cometObservableOnly: readBool(obj.cometObservableOnly, fallback.cometObservableOnly),
    cometMaxMag: clampNum(obj.cometMaxMag, fallback.cometMaxMag, 6.0, 18.0),
    cometHideBelowHorizon: readBool(obj.cometHideBelowHorizon, fallback.cometHideBelowHorizon),
    cometHideNearSun: readBool(obj.cometHideNearSun, fallback.cometHideNearSun),
    showSupernovae: readBool(obj.showSupernovae, fallback.showSupernovae ?? true),
    supernovaMaxMag: clampNum(obj.supernovaMaxMag, fallback.supernovaMaxMag ?? 17.5, 12.0, 19.0),
    supernovaHideStale: readBool(obj.supernovaHideStale, fallback.supernovaHideStale ?? false),
    showPlanetSurface: readBool(obj.showPlanetSurface, fallback.showPlanetSurface),
    showSolarSystemOrbits: readBool(
      obj.showSolarSystemOrbits,
      fallback.showSolarSystemOrbits
    ),
    showSolarSystemLabels: readBool(
      obj.showSolarSystemLabels,
      fallback.showSolarSystemLabels
    ),
    solarSystemLabelColor: readHexColor(
      obj.solarSystemLabelColor,
      fallback.solarSystemLabelColor ?? '',
      true
    ),
    solarSystemLabelOpacity: clampNum(
      obj.solarSystemLabelOpacity,
      fallback.solarSystemLabelOpacity ?? 1.0,
      0.05,
      1.0
    ),
    showStarOutlines: readBool(obj.showStarOutlines, fallback.showStarOutlines),
    starOutlineColor: readHexColor(
      obj.starOutlineColor,
      fallback.starOutlineColor ?? '',
      true
    ),
    starOutlineOpacity: clampNum(
      obj.starOutlineOpacity,
      fallback.starOutlineOpacity,
      0.05,
      1.0
    ),
    showStarColors: readBool(obj.showStarColors, fallback.showStarColors),
    showDoubleStars: readBool(obj.showDoubleStars, fallback.showDoubleStars),
    doubleStarColor: readHexColor(
      obj.doubleStarColor,
      fallback.doubleStarColor ?? '',
      true
    ),
    showDoublePairs: readBool(obj.showDoublePairs, fallback.showDoublePairs),
    showMultipleStars: readBool(obj.showMultipleStars, fallback.showMultipleStars),
    doubleStarDensityPct: clampNum(
      obj.doubleStarDensityPct,
      fallback.doubleStarDensityPct,
      0,
      100
    ),
    doubleStarMinSepArcsec: clampNum(
      obj.doubleStarMinSepArcsec,
      fallback.doubleStarMinSepArcsec,
      0,
      60
    ),
    showDoubleStarLabels: readBool(
      obj.showDoubleStarLabels,
      fallback.showDoubleStarLabels
    ),
    doubleStarLabelDensityPct: clampNum(
      obj.doubleStarLabelDensityPct,
      fallback.doubleStarLabelDensityPct,
      0,
      100
    ),
    doubleStarSymbolOpacity: clampNum(
      obj.doubleStarSymbolOpacity ?? obj.doubleStarOpacity,
      fallback.doubleStarSymbolOpacity,
      0.05,
      1.0
    ),
    doubleStarLabelOpacity: clampNum(
      obj.doubleStarLabelOpacity ?? obj.doubleStarOpacity,
      fallback.doubleStarLabelOpacity,
      0.05,
      1.0
    ),
    showDso: readBool(obj.showDso, fallback.showDso),
    dsoColor: readHexColor(obj.dsoColor, fallback.dsoColor ?? '', true),
    showMessierCatalog: readBool(obj.showMessierCatalog, fallback.showMessierCatalog),
    messierColor: readHexColor(obj.messierColor, fallback.messierColor, true),
    messierLabelOpacity: clampNum(
      obj.messierLabelOpacity,
      fallback.messierLabelOpacity ?? 1.0,
      0.05,
      1.0
    ),
    showCaldwellCatalog: readBool(obj.showCaldwellCatalog, fallback.showCaldwellCatalog),
    caldwellColor: readHexColor(obj.caldwellColor, fallback.caldwellColor, true),
    caldwellLabelOpacity: clampNum(
      obj.caldwellLabelOpacity,
      fallback.caldwellLabelOpacity ?? 1.0,
      0.05,
      1.0
    ),
    showNgcIcCatalog: readBool(obj.showNgcIcCatalog, fallback.showNgcIcCatalog),
    ngcIcColor: readHexColor(obj.ngcIcColor, fallback.ngcIcColor, true),
    ngcIcLabelOpacity: clampNum(
      obj.ngcIcLabelOpacity,
      fallback.ngcIcLabelOpacity ?? 1.0,
      0.05,
      1.0
    ),
    dsoSymbolDensityPct: clampNum(
      obj.dsoSymbolDensityPct,
      fallback.dsoSymbolDensityPct,
      0,
      100
    ),
    showDsoLabels: readBool(obj.showDso, fallback.showDso),
    dsoLabelDensityPct: clampNum(
      obj.dsoSymbolDensityPct,
      fallback.dsoSymbolDensityPct,
      0,
      100
    ),
    dsoSymbolOpacity: clampNum(
      obj.dsoSymbolOpacity ?? obj.dsoOpacity,
      fallback.dsoSymbolOpacity,
      0.05,
      1.0
    ),
    dsoLabelOpacity: clampNum(
      obj.dsoSymbolOpacity ?? obj.dsoOpacity,
      fallback.dsoSymbolOpacity,
      0.05,
      1.0
    ),
    showStarLabels: readBool(obj.showStarLabels, fallback.showStarLabels),
    starLabelLanguage:
      obj.starLabelLanguage === 'ko' ||
      obj.starLabelLanguage === 'en' ||
      obj.starLabelLanguage === 'ko_en'
        ? obj.starLabelLanguage
        : fallback.starLabelLanguage ?? 'ko',
    constellationNameStyle:
      obj.constellationNameStyle === 'traditional' ||
      obj.constellationNameStyle === 'name' ||
      obj.constellationNameStyle === 'name_abbr' ||
      obj.constellationNameStyle === 'abbr'
        ? obj.constellationNameStyle
        : fallback.constellationNameStyle ?? 'name_abbr',
    starNameStyle:
      obj.starNameStyle === 'traditional' ||
      obj.starNameStyle === 'bayer' ||
      obj.starNameStyle === 'catalog' ||
      obj.starNameStyle === 'full'
        ? obj.starNameStyle
        : fallback.starNameStyle ?? 'traditional',
    dsoNameStyle:
      obj.dsoNameStyle === 'name' ||
      obj.dsoNameStyle === 'abbr' ||
      obj.dsoNameStyle === 'code' ||
      obj.dsoNameStyle === 'code_name'
        ? obj.dsoNameStyle
        : fallback.dsoNameStyle ?? 'code_name',
    showProperStarNames: readBool(
      obj.showProperStarNames,
      fallback.showProperStarNames
    ),
    properStarNameDensityPct: clampNum(
      obj.properStarNameDensityPct,
      fallback.properStarNameDensityPct ?? 100,
      0,
      100
    ),
    starLabelDensityPct: clampNum(
      obj.starLabelDensityPct,
      fallback.starLabelDensityPct,
      0,
      100
    ),
    starLabelColor: readHexColor(
      obj.starLabelColor,
      fallback.starLabelColor ?? '',
      true
    ),
    starLabelOpacity: clampNum(
      obj.starLabelOpacity,
      fallback.starLabelOpacity,
      0.05,
      1.0
    ),
    showFieldStars: readBool(obj.showFieldStars, fallback.showFieldStars),
    enableGaiaLive: readBool(obj.enableGaiaLive, fallback.enableGaiaLive),
    magOffset: clampNum(obj.magOffset, fallback.magOffset, -3.0, 4.0),
    dsoMagOffset: clampNum(obj.dsoMagOffset, fallback.dsoMagOffset, -4.0, 4.0),
    catalogFilter: 'all',
    dsoCategories: sanitizeDsoCategories(obj.dsoCategories, fallback.dsoCategories),
    highlightSessionPlan: readBool(
      obj.highlightSessionPlan,
      fallback.highlightSessionPlan
    ),
    sessionPlanColor: readHexColor(
      obj.sessionPlanColor,
      fallback.sessionPlanColor,
      false
    ),
    sessionPlanOpacity: clampNum(
      obj.sessionPlanOpacity,
      fallback.sessionPlanOpacity,
      0.1,
      1.0
    ),
    challengeColor: readHexColor(
      obj.challengeColor,
      fallback.challengeColor,
      true
    ),
    challengeOpacity: clampNum(
      obj.challengeOpacity,
      fallback.challengeOpacity,
      0.05,
      1.0
    ),
    challengeLineWidth: clampNum(
      obj.challengeLineWidth,
      fallback.challengeLineWidth,
      0.3,
      3.0
    ),
    showAtmosphericExtinction: readBool(
      obj.showAtmosphericExtinction,
      fallback.showAtmosphericExtinction
    ),
    extinctionCoeff: clampNum(
      obj.extinctionCoeff,
      fallback.extinctionCoeff,
      0.1,
      0.8
    ),
    showDayNightTwilight: readBool(
      obj.showDayNightTwilight,
      fallback.showDayNightTwilight
    ),
  };
}

export function sanitizeHipsSettings(
  raw: unknown,
  fallback: HipsSettings
): HipsSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  const obj = raw as Record<string, unknown>;
  const surveyRaw = obj.survey;
  const survey: HipsSurveyId =
    typeof surveyRaw === 'string' &&
    VALID_HIPS_SURVEYS.includes(surveyRaw as HipsSurveyId)
      ? (surveyRaw as HipsSurveyId)
      : fallback.survey;

  return {
    enabled: readBool(obj.enabled, fallback.enabled),
    survey,
    opacity: clampNum(obj.opacity, fallback.opacity, 0.1, 1.0),
    linkToMagLimit: readBool(
      obj.linkToMagLimit,
      Boolean(fallback.linkToMagLimit)
    ),
  };
}

export function loadSavedLayerSettings(
  defaultLayers: LayerSettings,
  defaultHips: HipsSettings
): LayerSettingsBundle | null {
  try {
    const raw = localStorage.getItem(LAYER_SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    const rawLayers = obj.layers && typeof obj.layers === 'object' ? obj.layers : obj;
    const rawHips = obj.hips && typeof obj.hips === 'object' ? obj.hips : undefined;
    return {
      layers: sanitizeLayerSettings(rawLayers, defaultLayers),
      hips: sanitizeHipsSettings(rawHips, defaultHips),
    };
  } catch {
    return null;
  }
}

export function saveLayerSettingsToLocal(
  layers: LayerSettings,
  hips: HipsSettings
): void {
  try {
    const payload: LayerSettingsBundle = {
      layers: {
        ...layers,
        catalogFilter: 'all',
        dsoCategories: sanitizeDsoCategories(layers.dsoCategories, ALL_DSO_CATEGORIES_ENABLED),
      },
      hips: { ...hips },
    };
    localStorage.setItem(LAYER_SETTINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function exportLayerSettingsToJson(
  layers: LayerSettings,
  hips: HipsSettings
): string {
  const payload: LayerSettingsFilePayload = {
    format: 'noxchart-layer-settings',
    version: 1,
    exportedAt: new Date().toISOString(),
    layers: {
      ...layers,
      catalogFilter: 'all',
      dsoCategories: sanitizeDsoCategories(layers.dsoCategories, ALL_DSO_CATEGORIES_ENABLED),
    },
    hips: { ...hips },
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadLayerSettingsFile(
  layers: LayerSettings,
  hips: HipsSettings,
  filename?: string
): void {
  const today = new Date().toISOString().slice(0, 10);
  const finalName = filename || `noxchart-layer-settings-${today}.json`;
  const json = exportLayerSettingsToJson(layers, hips);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const RECOGNIZED_LAYER_KEYS: readonly string[] = [
  'showGridEq',
  'gridEqColor',
  'showGridAltAz',
  'gridAltAzColor',
  'showGridLabels',
  'gridLabelYPercent',
  'gridLabelXPercent',
  'gridLineWidth',
  'gridLineOpacity',
  'showHorizon',
  'showTerrain',
  'showEcliptic',
  'showLunarOrbit',
  'showCelestialPoles',
  'showMilkyWay',
  'showConstellationLines',
  'constellationLineColor',
  'constellationLineOpacity',
  'constellationProjectionMode',
  'showConstellationArt',
  'constellationArtScope',
  'constellationArtOpacity',
  'showConstellationBoundaries',
  'constellationBoundaryOpacity',
  'showConstellationNames',
  'constellationNameColor',
  'constellationNameOpacity',
  'showSolarSystem',
  'showSolarSun',
  'showSolarPlanets',
  'showSolarMoons',
  'showSolarDwarfs',
  'showSolarAsteroids',
  'asteroidMaxMag',
  'asteroidHideBelowHorizon',
  'asteroidHideNearSun',
  'showSolarComets',
  'cometObservableOnly',
  'cometMaxMag',
  'cometHideBelowHorizon',
  'cometHideNearSun',
  'showSupernovae',
  'supernovaMaxMag',
  'supernovaHideStale',
  'showSolarSystemLabels',
  'solarSystemLabelColor',
  'solarSystemLabelOpacity',
  'showStarOutlines',
  'starOutlineColor',
  'showDoubleStars',
  'doubleStarColor',
  'doubleStarSymbolOpacity',
  'doubleStarLabelOpacity',
  'doubleStarOpacity',
  'showDso',
  'dsoColor',
  'dsoCategories',
  'dsoSymbolOpacity',
  'dsoLabelOpacity',
  'dsoOpacity',
  'showStarLabels',
  'starLabelLanguage',
  'constellationNameStyle',
  'starNameStyle',
  'dsoNameStyle',
  'starLabelColor',
  'starLabelOpacity',
  'showFieldStars',
  'magOffset',
  'dsoMagOffset',
  'highlightSessionPlan',
  'sessionPlanColor',
  'sessionPlanOpacity',
  'challengeColor',
  'showAtmosphericExtinction',
  'extinctionCoeff',
  'showDayNightTwilight',
  'messierColor',
  'messierLabelOpacity',
  'caldwellColor',
  'caldwellLabelOpacity',
  'showNgcIcCatalog',
  'ngcIcColor',
  'ngcIcLabelOpacity',
];

function looksLikeLayerObject(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const rec = obj as Record<string, unknown>;
  return RECOGNIZED_LAYER_KEYS.some((key) => key in rec);
}

function looksLikeHipsObject(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const rec = obj as Record<string, unknown>;
  return 'enabled' in rec || 'survey' in rec || 'opacity' in rec || 'linkToMagLimit' in rec;
}

export interface ParsedLayerSettingsResult {
  bundle?: LayerSettingsBundle;
  error?: string;
}

export function parseLayerSettingsFromJson(
  text: string,
  fallbackLayers: LayerSettings,
  fallbackHips: HipsSettings
): ParsedLayerSettingsResult {
  try {
    const raw = JSON.parse(text) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { error: '유효한 레이어 세팅 파일(.json) 형식이 아닙니다.' };
    }

    const obj = raw as Record<string, unknown>;
    const hasLayersBlock = looksLikeLayerObject(obj.layers);
    const hasHipsBlock = looksLikeHipsObject(obj.hips);
    const isDirectLayers = !hasLayersBlock && looksLikeLayerObject(obj);

    if (!hasLayersBlock && !hasHipsBlock && !isDirectLayers) {
      return {
        error: '파일에서 적용할 수 있는 레이어 설정 항목을 찾지 못했습니다.',
      };
    }

    const layers = sanitizeLayerSettings(
      hasLayersBlock ? obj.layers : isDirectLayers ? obj : undefined,
      fallbackLayers
    );
    const hips = sanitizeHipsSettings(
      hasHipsBlock ? obj.hips : undefined,
      fallbackHips
    );

    return { bundle: { layers, hips } };
  } catch {
    return {
      error: 'JSON 파일을 읽을 수 없습니다. 파일 형식을 확인해 주세요.',
    };
  }
}
