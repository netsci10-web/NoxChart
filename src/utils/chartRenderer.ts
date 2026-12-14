import {
  CatalogSnapshot,
  GAIA_LIVE_MAX_FSZ,
  getVisibleUltraTileKeys,
} from '../data/catalogLoader';
import { enrichKnownNgcIcDso, isKnownNgcIcId } from '../data/knownNgcIc';
import { getFieldStarsInBounds } from './fieldStars';
import {
  buildLocalStarObject,
  findLocalStarById,
  getVisibleLocalStarCells,
  countLocalCellStarsUpTo,
  isMagCoveredByLocalCatalog,
  parseStarNumericId,
} from './localStarCatalogs';
import {
  clampBortleClass,
  computeBortleDsoAttenuation,
  computeBortleDsoMagPenalty,
  computeBortleMagPenalty,
  getBortleInfo,
} from './bortle';
import {
  AsterismDraftState,
  AsterismSnapPreview,
  AsterismStoreState,
  AsterismTool,
  ChallengeCheckpoint,
  ChallengeTrack,
  ChartHoverPreview,
  ChartViewState,
  DeepSkyObject,
  DoubleStarSystem,
  DwarfChartOverlayState,
  EquipmentPointingOverlay,
  HipsSettings,
  LayerSettings,
  MilkyWayLayer,
  NebulaContour,
  ObjectNameLanguage,
  ObserverConfig,
  ObservingSessionEntry,
  OpticsSettings,
  RulerMeasurement,
  RulerPoint,
  ScreenTarget,
  SelectedItem,
  Star,
  StarHopGuide,
  StarHopRenderContext,
  ThemeMode,
  UiThemePresetId,
} from '../types/astronomy';
import { getDefaultPresetForThemeMode, getUiThemePreset } from './themeClasses';
import { computeJupiterSystem, GalileanMoonState } from './jupiterSatellites';
import { computeSaturnSystem, SaturnMoonState } from './saturnSystem';
import { drawStarHopOverlay } from './starHopping';
import {
  angularDistanceDeg,
  bvToStarColor,
  computeAltitudeDegFast,
  computeAtmosphericExtinctionMag,
  computeTwilightDsoAlpha,
  computeTwilightMagPenalty,
  computeTwilightMilkyWayAlpha,
  createProjectionParams,
  DEG2RAD,
  equatorialToHorizontal,
  findStarHopGuides,
  formatAngularDistanceDMS,
  formatCardinalLabel,
  getAzimuthalScaleFactor,
  getCachedUnitVectors,
  getCompassDirection,
  getDsoLimitingMagnitude,
  getHorizonSensorScreenAngleDeg,
  getLimitingMagnitude,
  getLSTDeg,
  getPixelsPerDeg,
  getViewCornerRadiusDeg,
  getProjectionMaxRho,
  getStarRadiusPogson,
  getStereographicRadiusPx,
  horizontalToEquatorial,
  positionAngleDeg,
  projectHorizontalRaw,
  projectRadialFactor,
  projectStereographic,
  projectUnitVector,
  projectStereographicRaw,
  ProjectionParams,
  RAD2DEG,
  unprojectNormalizedToBasis,
  unprojectRadialAngle,
} from './astronomy';
import {
  formatLinkedReticleTitle,
  getOpticsDirectionVector,
  renderAsterismsPass,
} from './asterismRenderer';
import {
  formatConstellationDisplayName,
  formatDsoChartLabel,
  formatObjectDisplayName,
  formatStarChartLabel,
  formatStarLabelByStyle,
} from './catalogNames';
import { renderClassicalConstellationArtLayer } from './constellationArtRenderer';
import {
  computeDsoLabelPriority,
  computeStarLabelPriority,
  DynamicLabelPriorityContext,
  LabelCategory,
  LabelPlacer,
  LabelPreferSide,
  resolveStarDsoLabelContention,
} from './labelPlacer';
import { getPlanetRenderer } from './planetRenderer';
import {
  getSolarSystemBodies,
  getSolarSystemDailyTrail,
  getSolarSystemOrbitTracks,
  isAsteroidVisibleByFilter,
  isCometVisibleByFilter,
} from './solarSystem';
import { drawCometVisualization } from './cometModule';
import { drawSkySafariStar } from './starSpriteRenderer';

export interface AsterismRenderContext {
  store: AsterismStoreState;
  drawingActive: boolean;
  activeTool?: AsterismTool;
  selectedObjectId: string | null;
  editingNoteId?: string | null;
  draft: AsterismDraftState | null;
  hoverSnap: AsterismSnapPreview | null;
}

export interface RulerRenderContext {
  active: boolean;
  measurement: RulerMeasurement | null;
  hoverPoint: RulerPoint | null;
}

export interface ThemePalette {
  bg: string;
  skyCircleBg: string;
  starHaloStroke: string;
  belowHorizonFill: string;
  minAltStroke: string;
  minAltText: string;
  milkyWayFill: string;
  nebulaContourFill: [string, string, string];
  nebulaContourStroke: [string, string, string];
  darkNebulaFill: string;
  darkNebulaStroke: string;
  gridEq: string;
  gridEqText: string;
  gridEqHex: string;
  gridAltAz: string;
  gridAltAzText: string;
  gridAltAzHex: string;
  horizonStroke: string;
  horizonText: string;
  eclipticStroke: string;
  lunarOrbitStroke: string;
  constellationLine: string;
  constellationLineHex: string;
  constellationBoundary: string;
  constellationName: string;
  constellationNameHex: string;
  starOutline: string;
  starMonoColor: string;
  starMonoRgb: [number, number, number];
  solarSystemLabel: string;
  dsoColor: Record<string, string>;
  dsoPrimaryHex: string;
  dsoLabel: string;
  starLabel: string;
  doubleStarStroke: string;
  multipleStarStroke: string;
  doubleStarLabel: string;
  reticleTelrad: string;
  reticleEyepiece: string;
  reticleSensor: string;
  starHop: string;
  selectionRing: string;
}

/**
 * Curated chart color palettes synchronized to all 9 UI theme presets
 * (Dark / White Print / Red Night), so stars, constellations, labels, DSOs, and grids
 * automatically harmonize with the active theme.
 */
export function getThemePalette(
  theme: ThemeMode,
  uiThemePreset?: UiThemePresetId
): ThemePalette {
  const effectivePreset: UiThemePresetId =
    uiThemePreset && getUiThemePreset(uiThemePreset).chartMode === theme
      ? uiThemePreset
      : getDefaultPresetForThemeMode(theme);

  if (theme === 'red' || effectivePreset === 'red-night') {
    return {
      bg: '#040000',
      skyCircleBg: '#080101',
      starHaloStroke: '#080101',
      belowHorizonFill: 'rgba(69, 10, 10, 0.34)',
      minAltStroke: 'rgba(248, 113, 113, 0.72)',
      minAltText: '#FCA5A5',
      milkyWayFill: 'rgba(185, 28, 28, 0.085)',
      nebulaContourFill: [
        'rgba(185, 28, 28, 0.075)',
        'rgba(220, 38, 38, 0.13)',
        'rgba(239, 68, 68, 0.20)',
      ],
      nebulaContourStroke: [
        'rgba(185, 28, 28, 0.40)',
        'rgba(220, 38, 38, 0.58)',
        'rgba(248, 113, 113, 0.72)',
      ],
      darkNebulaFill: 'rgba(20, 2, 2, 0.55)',
      darkNebulaStroke: 'rgba(185, 28, 28, 0.55)',
      gridEq: 'rgba(220, 38, 38, 0.16)',
      gridEqText: 'rgba(255, 107, 107, 0.85)',
      gridEqHex: '#DC2626',
      gridAltAz: 'rgba(239, 68, 68, 0.22)',
      gridAltAzText: 'rgba(255, 138, 138, 0.88)',
      gridAltAzHex: '#EF4444',
      horizonStroke: 'rgba(239, 68, 68, 0.72)',
      horizonText: '#F87171',
      eclipticStroke: 'rgba(248, 113, 113, 0.78)',
      lunarOrbitStroke: 'rgba(220, 38, 38, 0.72)',
      constellationLine: 'rgb(220, 38, 38)',
      constellationLineHex: '#DC2626',
      constellationBoundary: 'rgb(185, 28, 28)',
      constellationName: 'rgb(255, 107, 107)',
      constellationNameHex: '#FF6B6B',
      starOutline: '#F87171',
      starMonoColor: '#EF4444',
      starMonoRgb: [248, 96, 86],
      solarSystemLabel: '#FCA5A5',
      dsoColor: {
        GX: '#EF4444',
        OC: '#DC2626',
        GC: '#EF4444',
        DN: '#B91C1C',
        DARK: '#991B1B',
        PN: '#F87171',
        SNR: '#DC2626',
        AST: '#B91C1C',
      },
      dsoPrimaryHex: '#EF4444',
      dsoLabel: '#FF7070',
      starLabel: '#FF5A5A',
      doubleStarStroke: '#EF4444',
      multipleStarStroke: '#FCA5A5',
      doubleStarLabel: '#F87171',
      reticleTelrad: '#DC2626',
      reticleEyepiece: '#EF4444',
      reticleSensor: '#DC2626',
      starHop: '#EF4444',
      selectionRing: '#FF3B3B',
    };
  }

  if (theme === 'white') {
    const baseWhite: ThemePalette = {
      bg: '#ECE8DF',
      skyCircleBg: '#FAF8F4',
      starHaloStroke: '#FAF8F4',
      belowHorizonFill: 'rgba(15, 23, 42, 0.065)',
      minAltStroke: 'rgba(30, 58, 138, 0.72)',
      minAltText: '#1E3A8A',
      milkyWayFill: 'rgba(100, 116, 139, 0.11)',
      nebulaContourFill: [
        'rgba(5, 150, 105, 0.055)',
        'rgba(5, 150, 105, 0.11)',
        'rgba(4, 120, 87, 0.19)',
      ],
      nebulaContourStroke: [
        'rgba(4, 120, 87, 0.36)',
        'rgba(4, 120, 87, 0.56)',
        'rgba(6, 95, 70, 0.78)',
      ],
      darkNebulaFill: 'rgba(51, 65, 85, 0.11)',
      darkNebulaStroke: 'rgba(51, 65, 85, 0.62)',
      gridEq: 'rgba(30, 41, 59, 0.14)',
      gridEqText: 'rgba(30, 41, 59, 0.85)',
      gridEqHex: '#475569',
      gridAltAz: 'rgba(30, 58, 138, 0.17)',
      gridAltAzText: 'rgba(30, 58, 138, 0.88)',
      gridAltAzHex: '#1E3A8A',
      horizonStroke: '#B91C1C',
      horizonText: '#991B1B',
      eclipticStroke: 'rgba(180, 83, 9, 0.85)',
      lunarOrbitStroke: 'rgba(71, 85, 105, 0.82)',
      constellationLine: 'rgb(30, 58, 138)',
      constellationLineHex: '#1E3A8A',
      constellationBoundary: 'rgb(71, 85, 105)',
      constellationName: 'rgb(30, 41, 59)',
      constellationNameHex: '#1E293B',
      starOutline: '#1E3A8A',
      starMonoColor: '#1E293B',
      starMonoRgb: [30, 41, 59],
      solarSystemLabel: '#1E3A8A',
      dsoColor: {
        GX: '#B91C1C',
        OC: '#B45309',
        GC: '#9A3412',
        DN: '#047857',
        DARK: '#475569',
        PN: '#0F766E',
        SNR: '#6D28D9',
        AST: '#475569',
      },
      dsoPrimaryHex: '#1E3A8A',
      dsoLabel: '#0F172A',
      starLabel: '#1E293B',
      doubleStarStroke: '#B45309',
      multipleStarStroke: '#1D4ED8',
      doubleStarLabel: '#92400E',
      reticleTelrad: '#DC2626',
      reticleEyepiece: '#1E3A8A',
      reticleSensor: '#059669',
      starHop: '#1E3A8A',
      selectionRing: '#1E3A8A',
    };

    if (effectivePreset === 'antique-parchment') {
      return {
        ...baseWhite,
        bg: '#E9DFCE',
        skyCircleBg: '#F7F1E4',
        starHaloStroke: '#F7F1E4',
        belowHorizonFill: 'rgba(68, 64, 60, 0.08)',
        minAltStroke: 'rgba(154, 52, 18, 0.72)',
        minAltText: '#9A3412',
        milkyWayFill: 'rgba(120, 113, 108, 0.13)',
        gridEq: 'rgba(68, 64, 60, 0.15)',
        gridEqText: 'rgba(68, 64, 60, 0.86)',
        gridEqHex: '#78716C',
        gridAltAz: 'rgba(154, 52, 18, 0.17)',
        gridAltAzText: 'rgba(124, 45, 18, 0.88)',
        gridAltAzHex: '#9A3412',
        horizonStroke: '#9A3412',
        horizonText: '#7C2D12',
        eclipticStroke: 'rgba(180, 83, 9, 0.86)',
        lunarOrbitStroke: 'rgba(120, 113, 108, 0.82)',
        constellationLine: 'rgb(154, 52, 18)',
        constellationLineHex: '#9A3412',
        constellationBoundary: 'rgb(120, 113, 108)',
        constellationName: 'rgb(69, 26, 3)',
        constellationNameHex: '#451A03',
        starOutline: '#9A3412',
        starMonoColor: '#292524',
        starMonoRgb: [41, 37, 36],
        solarSystemLabel: '#7C2D12',
        dsoColor: {
          GX: '#9A3412',
          OC: '#B45309',
          GC: '#7C2D12',
          DN: '#115E59',
          DARK: '#57534E',
          PN: '#0F766E',
          SNR: '#7E22CE',
          AST: '#57534E',
        },
        dsoPrimaryHex: '#9A3412',
        dsoLabel: '#292524',
        starLabel: '#292524',
        doubleStarStroke: '#B45309',
        multipleStarStroke: '#9A3412',
        doubleStarLabel: '#7C2D12',
        reticleEyepiece: '#9A3412',
        starHop: '#B45309',
        selectionRing: '#9A3412',
      };
    }

    if (effectivePreset === 'frost-blue') {
      return {
        ...baseWhite,
        bg: '#DFE8F2',
        skyCircleBg: '#F3F8FD',
        starHaloStroke: '#F3F8FD',
        belowHorizonFill: 'rgba(14, 116, 144, 0.065)',
        minAltStroke: 'rgba(2, 132, 199, 0.72)',
        minAltText: '#0369A1',
        milkyWayFill: 'rgba(56, 189, 248, 0.11)',
        gridEq: 'rgba(15, 23, 42, 0.14)',
        gridEqText: 'rgba(15, 23, 42, 0.85)',
        gridEqHex: '#64748B',
        gridAltAz: 'rgba(2, 132, 199, 0.19)',
        gridAltAzText: 'rgba(3, 105, 161, 0.88)',
        gridAltAzHex: '#0284C7',
        horizonStroke: '#0369A1',
        horizonText: '#075985',
        eclipticStroke: 'rgba(3, 105, 161, 0.82)',
        lunarOrbitStroke: 'rgba(71, 85, 105, 0.80)',
        constellationLine: 'rgb(2, 132, 199)',
        constellationLineHex: '#0284C7',
        constellationBoundary: 'rgb(100, 116, 139)',
        constellationName: 'rgb(12, 74, 110)',
        constellationNameHex: '#0C4A6E',
        starOutline: '#0369A1',
        starMonoColor: '#0F172A',
        starMonoRgb: [15, 23, 42],
        solarSystemLabel: '#0369A1',
        dsoColor: {
          GX: '#0369A1',
          OC: '#0284C7',
          GC: '#1D4ED8',
          DN: '#0F766E',
          DARK: '#475569',
          PN: '#0891B2',
          SNR: '#4F46E5',
          AST: '#475569',
        },
        dsoPrimaryHex: '#0284C7',
        dsoLabel: '#0F172A',
        starLabel: '#0F172A',
        doubleStarStroke: '#0284C7',
        multipleStarStroke: '#0369A1',
        doubleStarLabel: '#075985',
        reticleEyepiece: '#0284C7',
        starHop: '#0284C7',
        selectionRing: '#0284C7',
      };
    }

    return baseWhite;
  }

  // Dark Modes (5 Curated Presets: Pure Carbon, Deep Navy, Midnight Amber, Obsidian Emerald, Cosmic Violet)
  const baseDark: ThemePalette = {
    bg: '#020204',
    skyCircleBg: '#040507',
    starHaloStroke: '#040507',
    belowHorizonFill: 'rgba(12, 13, 18, 0.58)',
    minAltStroke: 'rgba(228, 228, 231, 0.68)',
    minAltText: '#E4E4E7',
    milkyWayFill: 'rgba(161, 161, 170, 0.085)',
    nebulaContourFill: [
      'rgba(16, 185, 129, 0.065)',
      'rgba(20, 184, 166, 0.12)',
      'rgba(52, 211, 153, 0.20)',
    ],
    nebulaContourStroke: [
      'rgba(52, 211, 153, 0.32)',
      'rgba(52, 211, 153, 0.52)',
      'rgba(110, 231, 183, 0.72)',
    ],
    darkNebulaFill: 'rgba(3, 5, 10, 0.52)',
    darkNebulaStroke: 'rgba(161, 161, 170, 0.46)',
    gridEq: 'rgba(161, 161, 170, 0.14)',
    gridEqText: 'rgba(212, 212, 216, 0.86)',
    gridEqHex: '#A1A1AA',
    gridAltAz: 'rgba(228, 228, 231, 0.16)',
    gridAltAzText: 'rgba(228, 228, 231, 0.88)',
    gridAltAzHex: '#D4D4D8',
    horizonStroke: 'rgba(212, 212, 216, 0.62)',
    horizonText: '#E4E4E7',
    eclipticStroke: 'rgba(228, 228, 231, 0.72)',
    lunarOrbitStroke: 'rgba(161, 161, 170, 0.78)',
    constellationLine: 'rgb(161, 161, 170)',
    constellationLineHex: '#A1A1AA',
    constellationBoundary: 'rgb(113, 113, 122)',
    constellationName: 'rgb(228, 228, 231)',
    constellationNameHex: '#E4E4E7',
    starOutline: '#E4E4E7',
    starMonoColor: '#F4F4F5',
    starMonoRgb: [244, 244, 246],
    solarSystemLabel: '#E4E4E7',
    dsoColor: {
      GX: '#FB7185',
      OC: '#FBBF24',
      GC: '#F59E0B',
      DN: '#34D399',
      DARK: '#A1A1AA',
      PN: '#38BDF8',
      SNR: '#C084FC',
      AST: '#A1A1AA',
    },
    dsoPrimaryHex: '#E4E4E7',
    dsoLabel: '#FAFAFA',
    starLabel: '#F4F4F5',
    doubleStarStroke: '#D4D4D8',
    multipleStarStroke: '#A1A1AA',
    doubleStarLabel: '#E4E4E7',
    reticleTelrad: '#EF4444',
    reticleEyepiece: '#E4E4E7',
    reticleSensor: '#10B981',
    starHop: '#E4E4E7',
    selectionRing: '#E4E4E7',
  };

  if (effectivePreset === 'deep-navy') {
    return {
      ...baseDark,
      bg: '#020714',
      skyCircleBg: '#040C1F',
      starHaloStroke: '#040C1F',
      belowHorizonFill: 'rgba(2, 10, 28, 0.60)',
      minAltStroke: 'rgba(56, 189, 248, 0.72)',
      minAltText: '#38BDF8',
      milkyWayFill: 'rgba(148, 179, 224, 0.09)',
      gridEq: 'rgba(148, 163, 184, 0.15)',
      gridEqText: 'rgba(203, 213, 225, 0.86)',
      gridEqHex: '#94A3B8',
      gridAltAz: 'rgba(56, 189, 248, 0.18)',
      gridAltAzText: 'rgba(125, 211, 252, 0.90)',
      gridAltAzHex: '#38BDF8',
      horizonStroke: 'rgba(56, 189, 248, 0.65)',
      horizonText: '#7DD3FC',
      eclipticStroke: 'rgba(251, 191, 36, 0.78)',
      lunarOrbitStroke: 'rgba(186, 230, 253, 0.80)',
      constellationLine: 'rgb(96, 165, 250)',
      constellationLineHex: '#60A5FA',
      constellationBoundary: 'rgb(100, 116, 139)',
      constellationName: 'rgb(186, 230, 253)',
      constellationNameHex: '#BAE6FD',
      starOutline: '#38BDF8',
      starMonoColor: '#E0F2FE',
      starMonoRgb: [216, 238, 255],
      solarSystemLabel: '#7DD3FC',
      dsoColor: {
        GX: '#FB7185',
        OC: '#FBBF24',
        GC: '#F59E0B',
        DN: '#34D399',
        DARK: '#94A3B8',
        PN: '#22D3EE',
        SNR: '#A78BFA',
        AST: '#94A3B8',
      },
      dsoPrimaryHex: '#38BDF8',
      dsoLabel: '#E0F2FE',
      starLabel: '#E0F2FE',
      doubleStarStroke: '#FCD34D',
      multipleStarStroke: '#38BDF8',
      doubleStarLabel: '#BAE6FD',
      reticleEyepiece: '#38BDF8',
      starHop: '#38BDF8',
      selectionRing: '#38BDF8',
    };
  }

  if (effectivePreset === 'midnight-amber') {
    return {
      ...baseDark,
      bg: '#07070A',
      skyCircleBg: '#0C0D12',
      starHaloStroke: '#0C0D12',
      belowHorizonFill: 'rgba(18, 14, 8, 0.60)',
      minAltStroke: 'rgba(245, 158, 11, 0.72)',
      minAltText: '#FBBF24',
      milkyWayFill: 'rgba(217, 179, 120, 0.085)',
      gridEq: 'rgba(156, 163, 175, 0.14)',
      gridEqText: 'rgba(209, 213, 219, 0.85)',
      gridEqHex: '#9CA3AF',
      gridAltAz: 'rgba(245, 158, 11, 0.18)',
      gridAltAzText: 'rgba(251, 191, 36, 0.88)',
      gridAltAzHex: '#F59E0B',
      horizonStroke: 'rgba(245, 158, 11, 0.72)',
      horizonText: '#FBBF24',
      eclipticStroke: 'rgba(251, 191, 36, 0.82)',
      lunarOrbitStroke: 'rgba(229, 231, 235, 0.76)',
      constellationLine: 'rgb(245, 158, 11)',
      constellationLineHex: '#F59E0B',
      constellationBoundary: 'rgb(180, 83, 9)',
      constellationName: 'rgb(253, 230, 138)',
      constellationNameHex: '#FDE68A',
      starOutline: '#FBBF24',
      starMonoColor: '#FEF3C7',
      starMonoRgb: [255, 240, 202],
      solarSystemLabel: '#FCD34D',
      dsoColor: {
        GX: '#FB7185',
        OC: '#FBBF24',
        GC: '#F59E0B',
        DN: '#34D399',
        DARK: '#9CA3AF',
        PN: '#FDBA74',
        SNR: '#F97316',
        AST: '#D1D5DB',
      },
      dsoPrimaryHex: '#F59E0B',
      dsoLabel: '#FEF3C7',
      starLabel: '#FEF3C7',
      doubleStarStroke: '#F59E0B',
      multipleStarStroke: '#FDE68A',
      doubleStarLabel: '#FDE68A',
      reticleEyepiece: '#F59E0B',
      starHop: '#FBBF24',
      selectionRing: '#F59E0B',
    };
  }

  if (effectivePreset === 'obsidian-emerald') {
    return {
      ...baseDark,
      bg: '#020A08',
      skyCircleBg: '#04110E',
      starHaloStroke: '#04110E',
      belowHorizonFill: 'rgba(4, 24, 18, 0.58)',
      minAltStroke: 'rgba(16, 185, 129, 0.72)',
      minAltText: '#34D399',
      milkyWayFill: 'rgba(110, 231, 183, 0.08)',
      gridEq: 'rgba(110, 231, 183, 0.13)',
      gridEqText: 'rgba(167, 243, 208, 0.84)',
      gridEqHex: '#6EE7B7',
      gridAltAz: 'rgba(16, 185, 129, 0.19)',
      gridAltAzText: 'rgba(52, 211, 153, 0.90)',
      gridAltAzHex: '#10B981',
      horizonStroke: 'rgba(16, 185, 129, 0.70)',
      horizonText: '#34D399',
      eclipticStroke: 'rgba(110, 231, 183, 0.76)',
      lunarOrbitStroke: 'rgba(167, 243, 208, 0.76)',
      constellationLine: 'rgb(16, 185, 129)',
      constellationLineHex: '#10B981',
      constellationBoundary: 'rgb(5, 150, 105)',
      constellationName: 'rgb(167, 243, 208)',
      constellationNameHex: '#A7F3D0',
      starOutline: '#34D399',
      starMonoColor: '#D1FAE5',
      starMonoRgb: [214, 252, 236],
      solarSystemLabel: '#6EE7B7',
      dsoColor: {
        GX: '#FB7185',
        OC: '#FBBF24',
        GC: '#34D399',
        DN: '#10B981',
        DARK: '#6EE7B7',
        PN: '#2DD4BF',
        SNR: '#38BDF8',
        AST: '#94A3B8',
      },
      dsoPrimaryHex: '#10B981',
      dsoLabel: '#ECFDF5',
      starLabel: '#D1FAE5',
      doubleStarStroke: '#34D399',
      multipleStarStroke: '#2DD4BF',
      doubleStarLabel: '#A7F3D0',
      reticleEyepiece: '#10B981',
      starHop: '#34D399',
      selectionRing: '#10B981',
    };
  }

  if (effectivePreset === 'cosmic-violet') {
    return {
      ...baseDark,
      bg: '#070411',
      skyCircleBg: '#0C071D',
      starHaloStroke: '#0C071D',
      belowHorizonFill: 'rgba(20, 10, 42, 0.60)',
      minAltStroke: 'rgba(168, 85, 247, 0.72)',
      minAltText: '#C084FC',
      milkyWayFill: 'rgba(192, 132, 252, 0.085)',
      gridEq: 'rgba(167, 139, 250, 0.14)',
      gridEqText: 'rgba(216, 180, 254, 0.85)',
      gridEqHex: '#A78BFA',
      gridAltAz: 'rgba(192, 132, 252, 0.18)',
      gridAltAzText: 'rgba(216, 180, 254, 0.90)',
      gridAltAzHex: '#C084FC',
      horizonStroke: 'rgba(168, 85, 247, 0.70)',
      horizonText: '#C084FC',
      eclipticStroke: 'rgba(232, 121, 249, 0.76)',
      lunarOrbitStroke: 'rgba(216, 180, 254, 0.78)',
      constellationLine: 'rgb(168, 85, 247)',
      constellationLineHex: '#A855F7',
      constellationBoundary: 'rgb(126, 34, 206)',
      constellationName: 'rgb(233, 213, 255)',
      constellationNameHex: '#E9D5FF',
      starOutline: '#C084FC',
      starMonoColor: '#F3E8FF',
      starMonoRgb: [238, 224, 255],
      solarSystemLabel: '#D8B4FE',
      dsoColor: {
        GX: '#F472B6',
        OC: '#FBBF24',
        GC: '#C084FC',
        DN: '#A855F7',
        DARK: '#A78BFA',
        PN: '#38BDF8',
        SNR: '#E879F9',
        AST: '#C4B5FD',
      },
      dsoPrimaryHex: '#A855F7',
      dsoLabel: '#F5F3FF',
      starLabel: '#F3E8FF',
      doubleStarStroke: '#C084FC',
      multipleStarStroke: '#F472B6',
      doubleStarLabel: '#E9D5FF',
      reticleEyepiece: '#A855F7',
      starHop: '#C084FC',
      selectionRing: '#A855F7',
    };
  }

  return baseDark;
}

function galacticToEquatorial(lDeg: number, bDeg: number): { raDeg: number; decDeg: number } {
  const l = lDeg * DEG2RAD;
  const b = bDeg * DEG2RAD;
  const decNGP = 27.12825 * DEG2RAD;
  const raNGP = 192.85948 * DEG2RAD;
  const lNCP = 122.93192 * DEG2RAD;

  const sinDec =
    Math.sin(b) * Math.sin(decNGP) +
    Math.cos(b) * Math.cos(decNGP) * Math.cos(lNCP - l);
  const dec = Math.asin(Math.max(-1, Math.min(1, sinDec)));

  const y = Math.cos(b) * Math.sin(lNCP - l);
  const x =
    Math.sin(b) * Math.cos(decNGP) -
    Math.cos(b) * Math.sin(decNGP) * Math.cos(lNCP - l);
  const ra = raNGP + Math.atan2(y, x);

  return {
    raDeg: ((ra * RAD2DEG) % 360 + 360) % 360,
    decDeg: dec * RAD2DEG,
  };
}

const _clipOut = new Float64Array(4);

/**
 * Determine whether two consecutive projected curve points cross a projection seam /
 * antipodal discontinuity. Unlike a fixed screen-fraction threshold (which erroneously
 * drops constellation lines and sky curves when zoomed in below ~1° FOV where a single
 * degree spans more than half the viewport), this scales with projection geometry.
 */
function isProjectionDiscontinuity(
  x0: number,
  y0: number,
  cosC0: number,
  x1: number,
  y1: number,
  cosC1: number,
  proj: ProjectionParams
): boolean {
  if (
    !Number.isFinite(x0) ||
    !Number.isFinite(y0) ||
    !Number.isFinite(x1) ||
    !Number.isFinite(y1)
  ) {
    return true;
  }
  const dist = Math.hypot(x1 - x0, y1 - y0);
  if (proj.projection === 'equirectangular') {
    // At the ±180° wrap seam, longitude jumps by ~2π (≈ 2π * proj.scale pixels),
    // while legitimate adjacent curve samples are far closer regardless of zoom level.
    return dist > Math.PI * proj.scale;
  }
  // In azimuthal projections (hybrid, gnomonic, stereographic, orthographic, lambert-aea,
  // azimuthal-equidistant), the front hemisphere is continuous with no wrap seam even at
  // ultra-deep zoom (< 1° FOV) where adjacent vertices project thousands of pixels apart.
  if (cosC0 > -0.15 && cosC1 > -0.15) {
    return false;
  }
  return dist > Math.max(proj.width, proj.height) * 0.85;
}

/**
 * Zero-allocation Liang-Barsky 2D segment clipper against [minX, maxX] x [minY, maxY].
 * Writes clipped endpoints to `_clipOut` and returns true when the segment intersects the box.
 */
function clipCurveSegmentToRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;

  if (dx === 0) {
    if (x0 < minX || x0 > maxX) return false;
  } else {
    let r = (minX - x0) / dx;
    if (dx > 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    r = (maxX - x0) / dx;
    if (dx < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }

  if (dy === 0) {
    if (y0 < minY || y0 > maxY) return false;
  } else {
    let r = (minY - y0) / dy;
    if (dy > 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    r = (maxY - y0) / dy;
    if (dy < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }

  _clipOut[0] = x0 + t0 * dx;
  _clipOut[1] = y0 + t0 * dy;
  _clipOut[2] = x0 + t1 * dx;
  _clipOut[3] = y0 + t1 * dy;
  return true;
}

function drawProjectedCurve(
  ctx: CanvasRenderingContext2D,
  points: { raDeg: number; decDeg: number }[],
  proj: ProjectionParams,
  closed = false
) {
  if (points.length < 2) return;
  const clipPad = Math.max(48, (ctx.lineWidth || 1) * 0.75 + 48);
  const minX = -clipPad;
  const minY = -clipPad;
  const maxX = proj.width + clipPad;
  const maxY = proj.height + clipPad;

  let hasPrev = false;
  let prevX = 0;
  let prevY = 0;
  let prevCosC = 0;
  let hasDrawn = false;
  let lastDrawnX = NaN;
  let lastDrawnY = NaN;

  const emitSegment = (
    x0: number,
    y0: number,
    c0: number,
    x1: number,
    y1: number,
    c1: number
  ) => {
    if (isProjectionDiscontinuity(x0, y0, c0, x1, y1, c1, proj)) return;
    if (!clipCurveSegmentToRect(x0, y0, x1, y1, minX, minY, maxX, maxY)) return;
    const cx0 = _clipOut[0];
    const cy0 = _clipOut[1];
    const cx1 = _clipOut[2];
    const cy1 = _clipOut[3];
    if (!hasDrawn) {
      ctx.beginPath();
      ctx.moveTo(cx0, cy0);
      hasDrawn = true;
    } else if (Math.abs(cx0 - lastDrawnX) > 0.01 || Math.abs(cy0 - lastDrawnY) > 0.01) {
      ctx.moveTo(cx0, cy0);
    }
    ctx.lineTo(cx1, cy1);
    lastDrawnX = cx1;
    lastDrawnY = cy1;
  };

  let hasFirst = false;
  let firstX = 0;
  let firstY = 0;
  let firstCosC = 0;

  for (let i = 0; i < points.length; i++) {
    const pt = projectStereographicRaw(points[i].raDeg, points[i].decDeg, proj);
    if (!pt) {
      hasPrev = false;
      continue;
    }
    if (i === 0) {
      firstX = pt.x;
      firstY = pt.y;
      firstCosC = pt.cosC;
      hasFirst = true;
    }
    if (hasPrev) {
      emitSegment(prevX, prevY, prevCosC, pt.x, pt.y, pt.cosC);
    }
    prevX = pt.x;
    prevY = pt.y;
    prevCosC = pt.cosC;
    hasPrev = true;
  }

  if (closed && hasPrev && hasFirst) {
    emitSegment(prevX, prevY, prevCosC, firstX, firstY, firstCosC);
  }

  if (hasDrawn) {
    ctx.stroke();
  }
}

function drawProjectedTupleCurve(
  ctx: CanvasRenderingContext2D,
  points: [number, number][],
  proj: ProjectionParams
) {
  if (points.length < 2) return;
  const clipPad = Math.max(48, (ctx.lineWidth || 1) * 0.75 + 48);
  const minX = -clipPad;
  const minY = -clipPad;
  const maxX = proj.width + clipPad;
  const maxY = proj.height + clipPad;

  let hasPrev = false;
  let prevX = 0;
  let prevY = 0;
  let prevCosC = 0;
  let hasDrawn = false;
  let lastDrawnX = NaN;
  let lastDrawnY = NaN;

  for (let i = 0; i < points.length; i++) {
    const pt = projectStereographicRaw(points[i][0], points[i][1], proj);
    if (!pt) {
      hasPrev = false;
      continue;
    }
    if (
      hasPrev &&
      !isProjectionDiscontinuity(prevX, prevY, prevCosC, pt.x, pt.y, pt.cosC, proj) &&
      clipCurveSegmentToRect(prevX, prevY, pt.x, pt.y, minX, minY, maxX, maxY)
    ) {
      const cx0 = _clipOut[0];
      const cy0 = _clipOut[1];
      const cx1 = _clipOut[2];
      const cy1 = _clipOut[3];
      if (!hasDrawn) {
        ctx.beginPath();
        ctx.moveTo(cx0, cy0);
        hasDrawn = true;
      } else if (Math.abs(cx0 - lastDrawnX) > 0.01 || Math.abs(cy0 - lastDrawnY) > 0.01) {
        ctx.moveTo(cx0, cy0);
      }
      ctx.lineTo(cx1, cy1);
      lastDrawnX = cx1;
      lastDrawnY = cy1;
    }
    prevX = pt.x;
    prevY = pt.y;
    prevCosC = pt.cosC;
    hasPrev = true;
  }

  if (hasDrawn) {
    ctx.stroke();
  }
}

let milkyWayOffscreenCanvas: HTMLCanvasElement | null = null;
let milkyWayOffscreenCtx: CanvasRenderingContext2D | null = null;

const GALACTIC_EQUATOR_PTS: readonly { raDeg: number; decDeg: number }[] = (() => {
  const pts: { raDeg: number; decDeg: number }[] = [];
  for (let l = 0; l <= 360; l += 4) {
    pts.push(galacticToEquatorial(l, 0));
  }
  return pts;
})();

function drawMilkyWayLayerPolys(
  ctx: CanvasRenderingContext2D,
  layer: MilkyWayLayer,
  proj: ProjectionParams,
  cx: number,
  cy: number,
  cz: number,
  minDot: number,
  jumpThreshold: number
) {
  for (const poly of layer.polys) {
    // Skip the 2 global 360° cap-separating rings in ol1 (handled smoothly by the Gaussian Galactic Plane envelope)
    if (poly.length > 1000) continue;

    // Convert polygon vertices to 3D unit vectors and clip against front hemisphere (dot >= minDot)
    const clipped: [number, number, number][] = [];
    const n = poly.length;
    if (n < 3) continue;

    const prevRa = poly[n - 1][0] * DEG2RAD;
    const prevDec = poly[n - 1][1] * DEG2RAD;
    let prevX = Math.cos(prevDec) * Math.cos(prevRa);
    let prevY = Math.cos(prevDec) * Math.sin(prevRa);
    let prevZ = Math.sin(prevDec);
    let prevDot = prevX * cx + prevY * cy + prevZ * cz;

    for (let i = 0; i < n; i++) {
      const ra = poly[i][0] * DEG2RAD;
      const dec = poly[i][1] * DEG2RAD;
      const vx = Math.cos(dec) * Math.cos(ra);
      const vy = Math.cos(dec) * Math.sin(ra);
      const vz = Math.sin(dec);
      const curDot = vx * cx + vy * cy + vz * cz;

      const prevInside = prevDot >= minDot;
      const curInside = curDot >= minDot;

      if (prevInside !== curInside) {
        const denom = curDot - prevDot;
        const t = Math.abs(denom) > 1e-8 ? (minDot - prevDot) / denom : 0.5;
        const ix = prevX + (vx - prevX) * t;
        const iy = prevY + (vy - prevY) * t;
        const iz = prevZ + (vz - prevZ) * t;
        const len = Math.hypot(ix, iy, iz) || 1;
        clipped.push([ix / len, iy / len, iz / len]);
      }
      if (curInside) {
        clipped.push([vx, vy, vz]);
      }

      prevX = vx;
      prevY = vy;
      prevZ = vz;
      prevDot = curDot;
    }

    if (clipped.length < 3) continue;

    let validPts = 0;
    let lastX = 0;
    let lastY = 0;
    let broken = false;

    ctx.beginPath();
    for (let i = 0; i < clipped.length; i++) {
      const [vx, vy, vz] = clipped[i];
      const raDeg = ((Math.atan2(vy, vx) * RAD2DEG) + 360) % 360;
      const decDeg = Math.asin(Math.max(-1, Math.min(1, vz))) * RAD2DEG;
      const pt = projectStereographicRaw(raDeg, decDeg, proj, -0.35);
      if (!pt) {
        broken = true;
        break;
      }
      if (validPts === 0) {
        ctx.moveTo(pt.x, pt.y);
      } else {
        if (Math.hypot(pt.x - lastX, pt.y - lastY) > jumpThreshold) {
          broken = true;
          break;
        }
        ctx.lineTo(pt.x, pt.y);
      }
      lastX = pt.x;
      lastY = pt.y;
      validPts++;
    }
    if (!broken && validPts >= 3) {
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawMilkyWaySoft(
  ctx: CanvasRenderingContext2D,
  layers: MilkyWayLayer[],
  proj: ProjectionParams,
  theme: ThemeMode,
  pxPerDeg: number,
  fszDeg: number,
  mwAlpha: number
) {
  if (typeof document === 'undefined' || proj.width < 4 || proj.height < 4) return;

  if (!milkyWayOffscreenCanvas) {
    milkyWayOffscreenCanvas = document.createElement('canvas');
    milkyWayOffscreenCtx = milkyWayOffscreenCanvas.getContext('2d');
  }
  const mctx = milkyWayOffscreenCtx;
  if (!mctx) return;

  const offW = Math.max(96, Math.min(440, Math.round(proj.width * 0.28)));
  const offH = Math.max(64, Math.min(340, Math.round(proj.height * 0.28)));
  const pad = 36;
  const bufW = offW + pad * 2;
  const bufH = offH + pad * 2;

  if (milkyWayOffscreenCanvas.width !== bufW || milkyWayOffscreenCanvas.height !== bufH) {
    milkyWayOffscreenCanvas.width = bufW;
    milkyWayOffscreenCanvas.height = bufH;
  }

  const scaleX = offW / proj.width;
  const scaleY = offH / proj.height;
  const scaleAvg = 0.5 * (scaleX + scaleY);

  // Smooth multi-stop Milky Way color progression (outer halo -> mid star clouds -> bright core)
  const paletteRgb =
    theme === 'white'
      ? ['120, 136, 158', '104, 120, 144', '90, 106, 130', '76, 92, 116', '64, 78, 102']
      : theme === 'red'
        ? ['153, 27, 27', '175, 28, 28', '196, 32, 32', '216, 38, 38', '236, 52, 52']
        : ['110, 146, 214', '136, 170, 228', '164, 194, 240', '190, 212, 248', '214, 228, 255'];

  mctx.save();
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.filter = 'none';
  mctx.clearRect(0, 0, bufW, bufH);
  mctx.translate(pad, pad);
  mctx.scale(scaleX, scaleY);

  // Pass 1: Smooth concentric Gaussian Galactic Plane glow (replaces hard parallel ribbons)
  const bandBlurPx = Math.max(4.5, Math.min(16, pxPerDeg * 3.8 * scaleAvg));
  mctx.filter = `blur(${bandBlurPx.toFixed(1)}px)`;
  mctx.lineCap = 'round';
  mctx.lineJoin = 'round';
  const bandAlphaMul = theme === 'white' ? 0.92 : 1.0;
  const bandStacks: readonly { widthDeg: number; alpha: number; colorIdx: number }[] = [
    { widthDeg: 28, alpha: 0.042, colorIdx: 0 },
    { widthDeg: 19, alpha: 0.048, colorIdx: 0 },
    { widthDeg: 12, alpha: 0.046, colorIdx: 1 },
    { widthDeg: 6.5, alpha: 0.032, colorIdx: 2 },
  ];
  for (const band of bandStacks) {
    mctx.strokeStyle = `rgba(${paletteRgb[band.colorIdx]}, ${(band.alpha * bandAlphaMul).toFixed(4)})`;
    mctx.lineWidth = Math.max(10, Math.min(proj.width * 1.4, pxPerDeg * band.widthDeg));
    drawProjectedCurve(mctx, GALACTIC_EQUATOR_PTS as { raDeg: number; decDeg: number }[], proj, true);
  }

  // Pass 2: Feathered multi-level astronomical Milky Way star clouds (ol1..ol5)
  const contourFade = Math.max(0, Math.min(1, (fszDeg - 2.5) / 7.5));
  if (layers.length > 0 && contourFade > 0.01) {
    const jumpThreshold = Math.max(proj.width, proj.height) * 0.6;
    const ra0Rad = proj.ra0Deg * DEG2RAD;
    const dec0Rad = proj.dec0Deg * DEG2RAD;
    const cx = Math.cos(dec0Rad) * Math.cos(ra0Rad);
    const cy = Math.cos(dec0Rad) * Math.sin(ra0Rad);
    const cz = Math.sin(dec0Rad);
    const minDot =
      proj.projection === 'orthographic'
        ? 0.02
        : proj.projection === 'gnomonic'
          ? 0.08
          : proj.projection === 'equirectangular'
            ? -1.01
            : Math.max(-0.12, -proj.projD + 0.08);

    const blurDegList = [3.6, 2.8, 2.2, 1.75, 1.4];
    const alphaList =
      theme === 'white'
        ? [0.062, 0.070, 0.076, 0.080, 0.084]
        : [0.070, 0.078, 0.084, 0.090, 0.096];

    for (let idx = 0; idx < layers.length; idx++) {
      const clampedIdx = Math.min(idx, paletteRgb.length - 1);
      const blurDeg = blurDegList[Math.min(idx, blurDegList.length - 1)];
      const layerAlpha = alphaList[Math.min(idx, alphaList.length - 1)] * contourFade;
      const layerBlurPx = Math.max(2.6, Math.min(16, pxPerDeg * blurDeg * scaleAvg));
      mctx.filter = `blur(${layerBlurPx.toFixed(1)}px)`;
      mctx.fillStyle = `rgba(${paletteRgb[clampedIdx]}, ${layerAlpha.toFixed(4)})`;
      drawMilkyWayLayerPolys(mctx, layers[idx], proj, cx, cy, cz, minDot, jumpThreshold);
    }
  }

  mctx.filter = 'none';
  mctx.restore();

  // Composite feathered Milky Way onto main chart canvas
  ctx.save();
  ctx.globalAlpha = mwAlpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    milkyWayOffscreenCanvas,
    pad,
    pad,
    offW,
    offH,
    0,
    0,
    proj.width,
    proj.height
  );
  ctx.restore();
}

/**
 * Draw FChart3 / CZSky Multi-Level Brightness Nebula Contours (lv1 outer -> lv2 mid -> lv3 core)
 * respecting the observer's minimum altitude filter.
 */
function drawNebulaContours(
  ctx: CanvasRenderingContext2D,
  contours: NebulaContour[],
  proj: ProjectionParams,
  palette: ThemePalette,
  observer: ObserverConfig,
  lstDeg: number,
  opacityScale = 1
) {
  if (contours.length === 0 || opacityScale <= 0.02) return;
  const viewHalfRadius = proj.fovDeg * 0.85;
  const altFilterActive = observer.minAltitudeDeg > -90;

  ctx.save();
  for (const targetLv of [1, 2, 3] as const) {
    ctx.fillStyle = palette.nebulaContourFill[targetLv - 1];
    ctx.strokeStyle = palette.nebulaContourStroke[targetLv - 1];
    ctx.lineWidth = targetLv === 1 ? 0.85 : targetLv === 2 ? 1.0 : 1.15;
    if (targetLv === 1) ctx.setLineDash([4, 3]);
    else if (targetLv === 2) ctx.setLineDash([2, 2]);
    else ctx.setLineDash([]);

    for (let idx = 0; idx < contours.length; idx++) {
      const c = contours[idx];
      if (c.lv !== targetLv) continue;
      const dist = angularDistanceDeg(proj.ra0Deg, proj.dec0Deg, c.c[0], c.c[1]);
      if (dist > viewHalfRadius + c.c[2] + 2) continue;

      let dimmed = false;
      if (altFilterActive) {
        const { altDeg } = equatorialToHorizontal(c.c[0], c.c[1], lstDeg, observer.lat);
        if (altDeg < observer.minAltitudeDeg) {
          if (!observer.highlightAboveMinAlt) continue;
          dimmed = true;
        }
      }

      let validPts = 0;
      let prevX = 0;
      let prevY = 0;
      let prevCosC = 0;
      let broken = false;

      ctx.beginPath();
      for (let i = 0; i < c.p.length; i++) {
        const pt = projectStereographicRaw(c.p[i][0], c.p[i][1], proj);
        if (!pt) {
          broken = true;
          break;
        }
        if (validPts === 0) {
          ctx.moveTo(pt.x, pt.y);
        } else {
          if (isProjectionDiscontinuity(prevX, prevY, prevCosC, pt.x, pt.y, pt.cosC, proj)) {
            broken = true;
            break;
          }
          ctx.lineTo(pt.x, pt.y);
        }
        prevX = pt.x;
        prevY = pt.y;
        prevCosC = pt.cosC;
        validPts++;
      }

      if (!broken && validPts >= 3) {
        ctx.closePath();
        ctx.globalAlpha = (dimmed ? 0.22 : 1.0) * opacityScale;
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawDsoSymbol(
  ctx: CanvasRenderingContext2D,
  dso: DeepSkyObject,
  x: number,
  y: number,
  pxPerDeg: number,
  color: string,
  palette: ThemePalette,
  proj: ProjectionParams,
  dimmed: boolean,
  opacity = 1
): number {
  ctx.save();
  ctx.globalAlpha = (dimmed ? 0.18 : 1.0) * opacity;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.3;

  const majPx = Math.max(5.0, (dso.majAx / 60) * pxPerDeg * 0.5);
  const minPx = Math.max(3.0, (dso.minAx / 60) * pxPerDeg * 0.5);
  // Distance from symbol center to the farthest viewport corner: any perimeter strictly
  // beyond this distance lies completely off-screen and can skip rasterizing huge dash paths.
  const dxMax = Math.max(Math.abs(x), Math.abs(proj.width - x));
  const dyMax = Math.max(Math.abs(y), Math.abs(proj.height - y));
  const maxCornerDist = Math.hypot(dxMax, dyMax);

  if (dso.type === 'GX') {
    const rx = majPx;
    const ry = Math.min(rx, Math.max(2.4, minPx));
    if (ry <= maxCornerDist + 20) {
      ctx.translate(x, y);
      const flipSign = (proj.flipH ? -1 : 1) * (proj.flipV ? -1 : 1);
      const rotDeg = (90 - dso.pa) * flipSign + proj.northAngleDeg + proj.rotationDeg;
      ctx.rotate(rotDeg * DEG2RAD);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return rx;
  }

  if (dso.type === 'DARK') {
    const rx = Math.max(5.5, majPx);
    const ry = Math.max(4.0, Math.min(rx, minPx));
    ctx.fillStyle = palette.darkNebulaFill;
    ctx.strokeStyle = color || palette.darkNebulaStroke;
    ctx.lineWidth = 1.1;
    if (ry > maxCornerDist + 20) {
      ctx.fillRect(0, 0, proj.width, proj.height);
    } else {
      ctx.translate(x, y);
      const flipSign = (proj.flipH ? -1 : 1) * (proj.flipV ? -1 : 1);
      ctx.rotate(((90 - dso.pa) * flipSign + proj.northAngleDeg + proj.rotationDeg) * DEG2RAD);
      const dash = Math.min(7, 2.5 + rx * 0.012);
      ctx.setLineDash([dash, dash]);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return rx;
  }

  if (dso.type === 'OC') {
    const r = Math.max(5.0, majPx);
    if (r <= maxCornerDist + 20) {
      const dash = Math.min(8, 3 + r * 0.012);
      ctx.setLineDash([dash, dash * 0.8]);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return r;
  }

  if (dso.type === 'GC') {
    const r = Math.max(5.0, majPx);
    const arm = Math.min(r, maxCornerDist + 20);
    ctx.beginPath();
    if (r <= maxCornerDist + 20) {
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    if (y >= -20 && y <= proj.height + 20) {
      ctx.moveTo(x - arm, y);
      ctx.lineTo(x + arm, y);
    }
    if (x >= -20 && x <= proj.width + 20) {
      ctx.moveTo(x, y - arm);
      ctx.lineTo(x, y + arm);
    }
    ctx.stroke();
    ctx.restore();
    return r;
  }

  if (dso.type === 'DN' || dso.type === 'SNR') {
    const r = Math.max(5.5, majPx);
    if (r <= maxCornerDist + 20) {
      if (dso.type === 'SNR') {
        const dash = Math.min(8, 3 + r * 0.012);
        ctx.setLineDash([dash, dash * 0.7]);
      }
      ctx.strokeRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
    return r;
  }

  if (dso.type === 'PN') {
    const r = Math.max(4.5, majPx);
    const tick = Math.max(3.5, Math.min(18, r * 0.65));
    if (r <= maxCornerDist + 20) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.moveTo(x - r - tick, y);
      ctx.lineTo(x - r, y);
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + r + tick, y);
      ctx.moveTo(x, y - r - tick);
      ctx.lineTo(x, y - r);
      ctx.moveTo(x, y + r);
      ctx.lineTo(x, y + r + tick);
      ctx.stroke();
    }
    ctx.restore();
    return r + 3;
  }

  const r = Math.max(5.5, majPx);
  if (r * Math.SQRT1_2 <= maxCornerDist + 20) {
    const dash = Math.min(7, 2 + r * 0.012);
    ctx.setLineDash([dash, dash * 1.2]);
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
  return r;
}

function matchesCatalogFilter(
  dso: DeepSkyObject,
  filter: LayerSettings['catalogFilter']
): boolean {
  if (filter === 'all') return true;
  // "Mel 111" / "MWSC …" also start with M: only M1–M110 are Messier objects
  if (filter === 'messier') return isMessierIdCached(dso.id);
  if (filter === 'ngc') {
    return dso.id.startsWith('NGC') || Boolean(dso.altId?.startsWith('NGC'));
  }
  if (filter === 'ic') {
    return dso.id.startsWith('IC') || Boolean(dso.altId?.startsWith('IC'));
  }
  if (filter === 'barnard') {
    return dso.type === 'DARK';
  }
  return true;
}

function drawTerrainSilhouette(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: ChartViewState,
  theme: ThemeMode,
  proj: ProjectionParams,
  lstDeg: number,
  observerLat: number
) {
  if (width < 2 || height < 2 || proj.scale <= 1e-6) return;

  const groundFillTop =
    theme === 'white'
      ? 'rgba(148, 163, 184, 0.22)'
      : theme === 'red'
      ? 'rgba(26, 3, 3, 0.58)'
      : 'rgba(11, 20, 34, 0.60)';
  const groundFillBot =
    theme === 'white'
      ? 'rgba(100, 116, 139, 0.30)'
      : theme === 'red'
      ? 'rgba(11, 1, 1, 0.68)'
      : 'rgba(5, 10, 19, 0.70)';
  const horizonEdgeStroke =
    theme === 'white'
      ? 'rgba(71, 85, 105, 0.45)'
      : theme === 'red'
      ? 'rgba(180, 48, 48, 0.45)'
      : 'rgba(56, 189, 248, 0.36)';

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, groundFillTop);
  grad.addColorStop(1, groundFillBot);

  const { zF: rawZF, zE, zN, invScaleX, invScaleY } = getZenithBasis(
    view,
    proj,
    lstDeg,
    observerLat
  );
  const zF = Math.max(-1, Math.min(1, rawZF));
  const hLen = Math.hypot(zE, zN);
  const absAlt0 = Math.abs(Math.asin(zF));

  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const hasRot = proj.rotationDeg !== 0;
  const cosRot = proj.cosRot;
  const sinRot = proj.sinRot;
  const isHoriz = view.coordSystem === 'horizontal';
  const dirX = isHoriz ? (proj.flipH ? -1 : 1) : proj.flipH ? 1 : -1;
  const dirY = proj.flipV ? 1 : -1;
  const projD = proj.projD;
  const projMode = proj.projection;

  // Cylindrical Equirectangular ground mask
  if (projMode === 'equirectangular') {
    if (isHoriz) {
      // Exact horizontal half-plane below Alt = 0° (clipped to valid cylindrical bounds)
      const alt0Rad = proj.alt0Deg * DEG2RAD;
      const vHor = -alt0Rad * proj.scale * dirY;
      const vSouthPole = (-Math.PI * 0.5 - alt0Rad) * proj.scale * dirY;
      const vTop = Math.min(vHor, vSouthPole);
      const vBot = Math.max(vHor, vSouthPole);
      const halfSpanU = Math.PI * proj.scale;
      ctx.save();
      ctx.translate(halfW, halfH);
      if (hasRot) ctx.rotate(proj.rotationDeg * DEG2RAD);
      ctx.fillStyle = grad;
      ctx.fillRect(-halfSpanU, vTop, halfSpanU * 2, vBot - vTop);
      ctx.strokeStyle = horizonEdgeStroke;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-halfSpanU, vHor);
      ctx.lineTo(halfSpanU, vHor);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Equatorial Equirectangular: sample exact horizon curve across Az = 0..360° and fill Alt < 0°
    const gw = Math.max(80, Math.min(180, Math.round(width / 6)));
    const gh = Math.max(54, Math.min(130, Math.round(height / 6)));
    const buf = getAltGradientBuffer(gw, gh);
    if (buf) {
      const stepX = width / gw;
      const stepY = height / gh;
      const data = buf.imageData.data;
      const fillRgb =
        theme === 'white' ? [216, 224, 232, 232] : theme === 'red' ? [20, 3, 3, 238] : [13, 21, 36, 236];
      let idx = 0;
      for (let iy = 0; iy < gh; iy++) {
        const dy = (iy + 0.5) * stepY - halfH;
        for (let ix = 0; ix < gw; ix++) {
          const dx = (ix + 0.5) * stepX - halfW;
          const u = hasRot ? dx * cosRot + dy * sinRot : dx;
          const v = hasRot ? -dx * sinRot + dy * cosRot : dy;
          const basis = unprojectNormalizedToBasis(u * invScaleX, v * invScaleY, proj);
          const sinAlt = basis ? basis.vz * zF + basis.vx * zE + basis.vy * zN : 1;
          if (sinAlt < 0) {
            data[idx++] = fillRgb[0];
            data[idx++] = fillRgb[1];
            data[idx++] = fillRgb[2];
            data[idx++] = fillRgb[3];
          } else {
            data[idx++] = 0;
            data[idx++] = 0;
            data[idx++] = 0;
            data[idx++] = 0;
          }
        }
      }
      buf.gctx.putImageData(buf.imageData, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(buf.canvas, 0, 0, width, height);
      ctx.restore();
    }
    return;
  }

  // Clip disk encloses the viewport (bounded by finite projection disk when applicable)
  const maxRho = getProjectionMaxRho(projMode);
  const rawClip = Math.hypot(width, height) * 1.5 + 120;
  const rClip = Number.isFinite(maxRho) ? Math.min(rawClip, maxRho * proj.scale * 0.999) : rawClip;
  const rhoClip = rClip / proj.scale;
  const cClip = unprojectRadialAngle(rhoClip, projD, projMode);

  // Case A: Horizon (Alt = 0°) does not enter the clip disk at all
  if (cClip <= absAlt0 + 1e-6) {
    if (zF < 0) {
      ctx.save();
      ctx.fillStyle = grad;
      if (Number.isFinite(maxRho)) {
        ctx.beginPath();
        ctx.arc(halfW, halfH, rClip, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();
    }
    return;
  }

  const projectBasisPoint = (xS: number, yS: number, zS: number) => {
    const k = getAzimuthalScaleFactor(zS, projMode, projD, -1.0) ?? 1;
    const u = k * xS * proj.scale * dirX;
    const v = k * yS * proj.scale * dirY;
    return {
      x: halfW + (hasRot ? u * cosRot - v * sinRot : u),
      y: halfH + (hasRot ? u * sinRot + v * cosRot : v),
    };
  };

  // Case B: Entire closed horizon loop fits strictly inside the clip disk
  if (hLen < 1e-7 || cClip >= Math.PI - absAlt0 - 1e-6) {
    ctx.save();
    ctx.fillStyle = grad;

    if (hLen < 1e-7) {
      // Looking directly at Zenith or Nadir: horizon is an exact circle centered on screen
      const rPx = proj.scale * projectRadialFactor(Math.PI * 0.5, projD, projMode);
      ctx.beginPath();
      if (zF > 0) {
        if (Number.isFinite(maxRho)) {
          ctx.arc(halfW, halfH, rClip, 0, Math.PI * 2);
        } else {
          ctx.rect(-10, -10, width + 20, height + 20);
        }
        ctx.moveTo(halfW + rPx, halfH);
        ctx.arc(halfW, halfH, rPx, 0, Math.PI * 2);
        ctx.fill('evenodd');
      } else {
        ctx.arc(halfW, halfH, rPx, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = horizonEdgeStroke;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(halfW, halfH, rPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const eX = zE / hLen;
    const eY = zN / hLen;
    const u1x = -zF * eX;
    const u1y = -zF * eY;
    const u1z = hLen;
    const u2x = -eY;
    const u2y = eX;

    const steps = 240;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      pts.push(
        projectBasisPoint(
          cosT * u1x + sinT * u2x,
          cosT * u1y + sinT * u2y,
          cosT * u1z
        )
      );
    }

    ctx.beginPath();
    if (zF > 0) {
      // Sky is inside the closed horizon loop; ground is outside
      if (Number.isFinite(maxRho)) {
        ctx.arc(halfW, halfH, rClip, 0, Math.PI * 2);
      } else {
        ctx.rect(-10, -10, width + 20, height + 20);
      }
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
      ctx.fill('evenodd');
    } else {
      // Ground/Nadir is inside the closed horizon loop
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
      ctx.fill();
    }

    ctx.strokeStyle = horizonEdgeStroke;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Case C: Open horizon curve entering and exiting the clip disk at exact points ±thetaMax
  const eX = zE / hLen;
  const eY = zN / hLen;
  const u1x = -zF * eX;
  const u1y = -zF * eY;
  const u1z = hLen;
  const u2x = -eY;
  const u2y = eX;

  const cosThetaMax = Math.max(-1, Math.min(1, Math.cos(cClip) / hLen));
  const thetaMax = Math.acos(cosThetaMax);
  const steps = 160;
  const pts: { x: number; y: number }[] = [];

  for (let i = 0; i <= steps; i++) {
    const theta = -thetaMax + (2 * thetaMax * i) / steps;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    pts.push(
      projectBasisPoint(
        cosT * u1x + sinT * u2x,
        cosT * u1y + sinT * u2y,
        cosT * u1z
      )
    );
  }

  const first = pts[0];
  const last = pts[pts.length - 1];
  const phiStart = Math.atan2(first.y - halfH, first.x - halfW);
  const phiEnd = Math.atan2(last.y - halfH, last.x - halfW);

  // Determine which circular arc along rClip (CW vs CCW) encloses the Alt < 0° ground region
  const twoPi = Math.PI * 2;
  const deltaCW = (((phiStart - phiEnd) % twoPi) + twoPi) % twoPi;
  const phiMidCW = phiEnd + deltaCW * 0.5;
  const midX = halfW + rClip * 0.98 * Math.cos(phiMidCW);
  const midY = halfH + rClip * 0.98 * Math.sin(phiMidCW);

  const dx = midX - halfW;
  const dy = midY - halfH;
  const u = hasRot ? dx * cosRot + dy * sinRot : dx;
  const v = hasRot ? -dx * sinRot + dy * cosRot : dy;
  const midBasis = unprojectNormalizedToBasis(u * invScaleX, v * invScaleY, proj);
  const sinAltMidCW = midBasis
    ? midBasis.vz * zF + midBasis.vx * zE + midBasis.vy * zN
    : 0;
  const anticlockwise = sinAltMidCW >= 0;

  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.arc(halfW, halfH, rClip, phiEnd, phiStart, anticlockwise);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = horizonEdgeStroke;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.stroke();
  ctx.restore();
}

// Reusable offscreen buffer for smooth continuous altitude-based atmospheric & Bortle gradients
let altGradientCanvas: HTMLCanvasElement | null = null;
let altGradientCtx: CanvasRenderingContext2D | null = null;
let altGradientImageData: ImageData | null = null;

// 4x4 Bayer matrix normalized for subtle sub-LSB dithering (eliminates 8-bit dark gradient banding)
const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

function getAltGradientBuffer(gw: number, gh: number): {
  canvas: HTMLCanvasElement;
  gctx: CanvasRenderingContext2D;
  imageData: ImageData;
} | null {
  if (typeof document === 'undefined') return null;
  if (!altGradientCanvas) {
    altGradientCanvas = document.createElement('canvas');
    altGradientCtx = altGradientCanvas.getContext('2d');
  }
  if (!altGradientCtx) return null;
  if (altGradientCanvas.width !== gw || altGradientCanvas.height !== gh) {
    altGradientCanvas.width = gw;
    altGradientCanvas.height = gh;
    altGradientImageData = altGradientCtx.createImageData(gw, gh);
  }
  if (!altGradientImageData) {
    altGradientImageData = altGradientCtx.createImageData(gw, gh);
  }
  return {
    canvas: altGradientCanvas,
    gctx: altGradientCtx,
    imageData: altGradientImageData,
  };
}

/**
 * Computes the local Zenith unit vector in the stereographic projection basis (E, N, F)
 * so sin(altitude) can be evaluated continuously for every pixel without trig calls.
 */
function getZenithBasis(
  view: ChartViewState,
  proj: ProjectionParams,
  lstDeg: number,
  observerLat: number
): { zF: number; zE: number; zN: number; invScaleX: number; invScaleY: number } {
  const isHoriz = view.coordSystem === 'horizontal';
  const dirX = isHoriz ? (proj.flipH ? -1 : 1) : (proj.flipH ? 1 : -1);
  const dirY = proj.flipV ? 1 : -1;
  const invScaleX = 1 / (proj.scale * dirX);
  const invScaleY = 1 / (proj.scale * dirY);

  if (isHoriz) {
    const alt0 = proj.alt0Deg * DEG2RAD;
    return {
      zF: Math.sin(alt0),
      zE: 0,
      zN: Math.cos(alt0),
      invScaleX,
      invScaleY,
    };
  }

  const a0 = proj.ra0Deg * DEG2RAD;
  const d0 = proj.dec0Deg * DEG2RAD;
  const lst = lstDeg * DEG2RAD;
  const lat = observerLat * DEG2RAD;
  const dA = lst - a0;
  const sinD0 = Math.sin(d0);
  const cosD0 = Math.cos(d0);
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const cosDA = Math.cos(dA);

  return {
    zF: sinD0 * sinLat + cosD0 * cosLat * cosDA,
    zE: cosLat * Math.sin(dA),
    zN: cosD0 * sinLat - sinD0 * cosLat * cosDA,
    invScaleX,
    invScaleY,
  };
}

/**
 * Draw continuous, smooth horizon atmospheric extinction haze above Alt = 0°
 * when Atmospheric Extinction mode is active, scaling smoothly with k.
 */
function drawAtmosphericExtinctionBand(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: ChartViewState,
  theme: ThemeMode,
  proj: ProjectionParams,
  lstDeg: number,
  observerLat: number,
  extinctionCoeff: number
) {
  if (width < 2 || height < 2) return;
  const kNorm = Math.max(0.15, Math.min(1.0, (extinctionCoeff - 0.05) / 0.7));
  const maxAlpha =
    theme === 'white'
      ? 0.07 + 0.14 * kNorm
      : theme === 'red'
      ? 0.10 + 0.24 * kNorm
      : 0.09 + 0.28 * kNorm;
  if (maxAlpha < 0.008) return;

  const gw = Math.max(64, Math.min(180, Math.round(width / 7)));
  const gh = Math.max(48, Math.min(136, Math.round(height / 7)));
  const buf = getAltGradientBuffer(gw, gh);
  if (!buf) return;

  const { zF, zE, zN, invScaleX, invScaleY } = getZenithBasis(view, proj, lstDeg, observerLat);
  const hasRot = proj.rotationDeg !== 0;
  const cosRot = proj.cosRot;
  const sinRot = proj.sinRot;
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const stepX = width / gw;
  const stepY = height / gh;

  const data = buf.imageData.data;
  const isWhite = theme === 'white';
  const isRed = theme === 'red';
  let idx = 0;

  for (let iy = 0; iy < gh; iy++) {
    const dy = (iy + 0.5) * stepY - halfH;
    const bayerRow = (iy & 3) * 4;
    for (let ix = 0; ix < gw; ix++) {
      const dx = (ix + 0.5) * stepX - halfW;
      const u = hasRot ? dx * cosRot + dy * sinRot : dx;
      const v = hasRot ? -dx * sinRot + dy * cosRot : dy;
      const basis = unprojectNormalizedToBasis(u * invScaleX, v * invScaleY, proj);
      if (!basis) {
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        continue;
      }
      const sinAlt = basis.vz * zF + basis.vx * zE + basis.vy * zN;

      if (sinAlt <= -0.09) {
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        continue;
      }

      const belowFade =
        sinAlt >= 0 ? 1.0 : Math.exp(-((sinAlt / 0.032) * (sinAlt / 0.032)));
      const sPos = sinAlt > 0 ? sinAlt : 0;
      const haze = Math.exp(-sPos / 0.115) * belowFade;
      const alpha = maxAlpha * haze;

      if (alpha < 0.002) {
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        continue;
      }

      const dither = (BAYER_4X4[bayerRow + (ix & 3)] - 7.5) / 16;
      if (isWhite) {
        data[idx++] = 148;
        data[idx++] = 163;
        data[idx++] = 184;
      } else if (isRed) {
        data[idx++] = 42;
        data[idx++] = 4;
        data[idx++] = 4;
      } else {
        const lowTint = Math.exp(-sPos / 0.065);
        data[idx++] = Math.round(26 + (56 - 26) * lowTint);
        data[idx++] = Math.round(39 + (46 - 39) * lowTint);
        data[idx++] = Math.round(64 + (58 - 64) * lowTint);
      }
      data[idx++] = Math.max(0, Math.min(255, Math.round(alpha * 255 + dither)));
    }
  }

  buf.gctx.putImageData(buf.imageData, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(buf.canvas, 0, 0, width, height);
  ctx.restore();
}

/**
 * Renders a smooth, band-free urban skyglow wash & horizon light-pollution dome
 * for Bortle scale classes 2–9 using a continuous stereographic altitude gradient.
 */
function drawBortleLightDome(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: ChartViewState,
  theme: ThemeMode,
  proj: ProjectionParams,
  lstDeg: number,
  observerLat: number,
  bortleClass: number
) {
  if (theme === 'white' || width < 2 || height < 2) return;
  const info = getBortleInfo(bortleClass);
  if (info.skyGlowAlpha <= 0.005 && info.horizonDomeAlpha <= 0.005) return;

  const gw = Math.max(72, Math.min(184, Math.round(width / 7)));
  const gh = Math.max(54, Math.min(140, Math.round(height / 7)));
  const buf = getAltGradientBuffer(gw, gh);
  if (!buf) return;

  const { zF, zE, zN, invScaleX, invScaleY } = getZenithBasis(view, proj, lstDeg, observerLat);
  const hasRot = proj.rotationDeg !== 0;
  const cosRot = proj.cosRot;
  const sinRot = proj.sinRot;
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const stepX = width / gw;
  const stepY = height / gh;

  const isRed = theme === 'red';
  const bNorm = Math.max(0, Math.min(1, (bortleClass - 2) / 7));

  // Continuous zenith skyglow floor + broad mid-sky dome + warm low-horizon dome
  const floorAlphaMax = info.skyGlowAlpha * (isRed ? 0.36 : 0.48);
  const midAlphaMax = info.horizonDomeAlpha * (isRed ? 0.22 : 0.30);
  const warmAlphaMax = info.horizonDomeAlpha * (isRed ? 0.28 : 0.42);

  // Smoothly interpolated RGB palettes (no discrete color jumps)
  const floorR = isRed ? 74 : 28 + 34 * bNorm;
  const floorG = isRed ? 10 : 40 + 28 * bNorm;
  const floorB = isRed ? 10 : 68 + 18 * bNorm;

  const midR = isRed ? 104 : 74 + 22 * bNorm;
  const midG = isRed ? 14 : 84 + 14 * bNorm;
  const midB = isRed ? 12 : 112 + 8 * bNorm;

  const warmR = isRed ? 132 : 152 + 22 * bNorm;
  const warmG = isRed ? 22 : 116 + 16 * bNorm;
  const warmB = isRed ? 14 : 84 + 4 * bNorm;

  const data = buf.imageData.data;
  let idx = 0;

  for (let iy = 0; iy < gh; iy++) {
    const dy = (iy + 0.5) * stepY - halfH;
    const bayerRow = (iy & 3) * 4;
    for (let ix = 0; ix < gw; ix++) {
      const dx = (ix + 0.5) * stepX - halfW;
      const u = hasRot ? dx * cosRot + dy * sinRot : dx;
      const v = hasRot ? -dx * sinRot + dy * cosRot : dy;
      const basis = unprojectNormalizedToBasis(u * invScaleX, v * invScaleY, proj);
      if (!basis) {
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        continue;
      }
      const sinAlt = basis.vz * zF + basis.vx * zE + basis.vy * zN;

      // Gentle Gaussian roll-off below Alt = 0° so there is no hard cut when ground mask is off
      const horizonMask =
        sinAlt >= 0 ? 1.0 : Math.exp(-((sinAlt / 0.055) * (sinAlt / 0.055)));
      const skyFloorMask =
        sinAlt >= 0 ? 1.0 : 0.22 + 0.78 * Math.exp(-((sinAlt / 0.14) * (sinAlt / 0.14)));

      const sPos = sinAlt > 0 ? sinAlt : 0;
      const midCurve = Math.exp(-sPos / 0.42);
      const warmCurve = Math.exp(-sPos / 0.135);

      const aFloor = floorAlphaMax * skyFloorMask;
      const aMid = midAlphaMax * midCurve * horizonMask;
      const aWarm = warmAlphaMax * warmCurve * horizonMask;

      const totalA = 1 - (1 - aFloor) * (1 - aMid) * (1 - aWarm);
      if (totalA < 0.002) {
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        continue;
      }

      const wSum = aFloor + aMid + aWarm;
      const invW = 1 / wSum;
      const r = (aFloor * floorR + aMid * midR + aWarm * warmR) * invW;
      const g = (aFloor * floorG + aMid * midG + aWarm * warmG) * invW;
      const b = (aFloor * floorB + aMid * midB + aWarm * warmB) * invW;

      const dither = (BAYER_4X4[bayerRow + (ix & 3)] - 7.5) / 16;
      data[idx++] = Math.max(0, Math.min(255, Math.round(r + dither * 0.5)));
      data[idx++] = Math.max(0, Math.min(255, Math.round(g + dither * 0.5)));
      data[idx++] = Math.max(0, Math.min(255, Math.round(b + dither * 0.5)));
      data[idx++] = Math.max(0, Math.min(255, Math.round(Math.min(0.74, totalA) * 255 + dither)));
    }
  }

  buf.gctx.putImageData(buf.imageData, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(buf.canvas, 0, 0, width, height);
  ctx.restore();
}

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes the Sun direction unit vector in the stereographic projection basis (E, N, F)
 * so cos(angular separation from Sun) can be evaluated per pixel without trig calls.
 */
function getSunBasis(
  view: ChartViewState,
  proj: ProjectionParams,
  sunRaDeg: number,
  sunDecDeg: number,
  sunAltDeg: number,
  sunAzDeg: number
): { sF: number; sE: number; sN: number } {
  if (view.coordSystem === 'horizontal') {
    const alt = sunAltDeg * DEG2RAD;
    const alt0 = proj.alt0Deg * DEG2RAD;
    const dAz = (sunAzDeg - proj.az0Deg) * DEG2RAD;
    const sinAlt = Math.sin(alt);
    const cosAlt = Math.cos(alt);
    const sinAlt0 = Math.sin(alt0);
    const cosAlt0 = Math.cos(alt0);
    const cosDAz = Math.cos(dAz);
    return {
      sF: sinAlt0 * sinAlt + cosAlt0 * cosAlt * cosDAz,
      sE: cosAlt * Math.sin(dAz),
      sN: cosAlt0 * sinAlt - sinAlt0 * cosAlt * cosDAz,
    };
  }
  const a0 = proj.ra0Deg * DEG2RAD;
  const d0 = proj.dec0Deg * DEG2RAD;
  const sa = sunRaDeg * DEG2RAD;
  const sd = sunDecDeg * DEG2RAD;
  const dA = sa - a0;
  const sinD0 = Math.sin(d0);
  const cosD0 = Math.cos(d0);
  const sinSd = Math.sin(sd);
  const cosSd = Math.cos(sd);
  const cosDA = Math.cos(dA);
  return {
    sF: sinD0 * sinSd + cosD0 * cosSd * cosDA,
    sE: cosSd * Math.sin(dA),
    sN: cosD0 * sinSd - sinD0 * cosSd * cosDA,
  };
}

/**
 * Renders physically inspired continuous Day / Civil / Nautical / Astronomical Twilight / Night
 * atmospheric scattering across the stereographic sky, including solar horizon twilight glow,
 * zenith-to-horizon Rayleigh gradient, and daytime solar aureole.
 */
function drawDayNightTwilightSky(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: ChartViewState,
  theme: ThemeMode,
  proj: ProjectionParams,
  lstDeg: number,
  observerLat: number,
  sunRaDeg: number,
  sunDecDeg: number,
  sunAltDeg: number,
  sunAzDeg: number,
  hipsOpacityScale = 1.0
) {
  if (width < 2 || height < 2 || sunAltDeg <= -18.2) return;

  const astroT = smoothstepRange(-18, -12, sunAltDeg);
  const nautT = smoothstepRange(-12, -6, sunAltDeg);
  const civilT = smoothstepRange(-6, 0, sunAltDeg);
  const dayT = smoothstepRange(-1.5, 11, sunAltDeg);
  const highDayT = smoothstepRange(8, 35, sunAltDeg);

  // Twilight sunset/sunrise arch intensity peaking around -3°..+1° solar altitude
  const twilightRise = smoothstepRange(-17, -2.5, sunAltDeg);
  const twilightFade = 1.0 - smoothstepRange(1.5, 16, sunAltDeg);
  const twilightBell = twilightRise * twilightFade;

  const baseStrength =
    astroT * 0.18 + nautT * 0.28 + civilT * 0.30 + dayT * 0.24;
  if (baseStrength < 0.004) return;

  const gw = Math.max(72, Math.min(184, Math.round(width / 7)));
  const gh = Math.max(54, Math.min(140, Math.round(height / 7)));
  const buf = getAltGradientBuffer(gw, gh);
  if (!buf) return;

  const { zF, zE, zN, invScaleX, invScaleY } = getZenithBasis(view, proj, lstDeg, observerLat);
  const { sF, sE, sN } = getSunBasis(view, proj, sunRaDeg, sunDecDeg, sunAltDeg, sunAzDeg);
  const hasRot = proj.rotationDeg !== 0;
  const cosRot = proj.cosRot;
  const sinRot = proj.sinRot;
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const stepX = width / gw;
  const stepY = height / gh;

  const isWhite = theme === 'white';
  const isRed = theme === 'red';

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  // Compute phase-interpolated Zenith & Horizon RGB colors
  let zenR = 10;
  let zenG = 18;
  let zenB = 44;
  let horR = 22;
  let horG = 34;
  let horB = 68;
  let glowR = 248;
  let glowG = 144;
  let glowB = 72;
  let antiR = 148;
  let antiG = 86;
  let antiB = 130;

  if (isRed) {
    // Scotopic red night-vision safe palette
    zenR = lerp(24, 96, dayT * 0.65 + civilT * 0.35);
    zenG = lerp(4, 15, dayT);
    zenB = lerp(4, 10, dayT);
    horR = lerp(46, 156, dayT * 0.6 + civilT * 0.4);
    horG = lerp(8, 24, dayT * 0.6 + civilT * 0.4);
    horB = lerp(6, 14, dayT);
    glowR = 196;
    glowG = 38;
    glowB = 18;
    antiR = 112;
    antiG = 16;
    antiB = 16;
  } else if (isWhite) {
    // High-legibility daylight/twilight tint for printable white star chart
    zenR = lerp(208, 176, dayT);
    zenG = lerp(220, 214, dayT);
    zenB = lerp(246, 250, dayT);
    horR = lerp(236, 212, dayT);
    horG = lerp(224, 232, dayT);
    horB = lerp(238, 252, dayT);
    glowR = 246;
    glowG = 182;
    glowB = 122;
    antiR = 216;
    antiG = 190;
    antiB = 222;
  } else {
    // Realistic dark-theme Rayleigh + Mie Twilight & Daytime scattering
    zenR = lerp(10, 18, nautT);
    zenG = lerp(18, 38, nautT);
    zenB = lerp(44, 88, nautT);
    zenR = lerp(zenR, 30, civilT);
    zenG = lerp(zenG, 72, civilT);
    zenB = lerp(zenB, 146, civilT);
    zenR = lerp(zenR, 42 + 12 * highDayT, dayT);
    zenG = lerp(zenG, 114 + 22 * highDayT, dayT);
    zenB = lerp(zenB, 206 + 22 * highDayT, dayT);

    horR = lerp(22, 56, nautT);
    horG = lerp(34, 64, nautT);
    horB = lerp(68, 110, nautT);
    horR = lerp(horR, 128, civilT);
    horG = lerp(horG, 118, civilT);
    horB = lerp(horB, 150, civilT);
    horR = lerp(horR, 142 + 18 * highDayT, dayT);
    horG = lerp(horG, 194 + 16 * highDayT, dayT);
    horB = lerp(horB, 236 + 10 * highDayT, dayT);
  }

  const maxThemeAlpha = isWhite ? 0.26 : isRed ? 0.58 : 0.94;
  const globalAlphaScale = maxThemeAlpha * Math.max(0.25, Math.min(1.0, hipsOpacityScale));

  const data = buf.imageData.data;
  let idx = 0;

  for (let iy = 0; iy < gh; iy++) {
    const dy = (iy + 0.5) * stepY - halfH;
    const bayerRow = (iy & 3) * 4;
    for (let ix = 0; ix < gw; ix++) {
      const dx = (ix + 0.5) * stepX - halfW;
      const u = hasRot ? dx * cosRot + dy * sinRot : dx;
      const v = hasRot ? -dx * sinRot + dy * cosRot : dy;
      const basis = unprojectNormalizedToBasis(u * invScaleX, v * invScaleY, proj);
      if (!basis) {
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        continue;
      }
      const { vx, vy, vz } = basis;

      const sinAlt = vz * zF + vx * zE + vy * zN;
      if (sinAlt <= -0.14) {
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        continue;
      }

      const cosSun = vz * sF + vx * sE + vy * sN;
      const horizonMask =
        sinAlt >= 0 ? 1.0 : Math.exp(-((sinAlt / 0.048) * (sinAlt / 0.048)));
      const sPos = sinAlt > 0 ? sinAlt : 0;

      // Vertical sky dome gradient (zenith -> horizon)
      const horCurve = Math.exp(-sPos / 0.28);
      const lowHorCurve = Math.exp(-sPos / 0.09);

      // Directional azimuth bias toward the Sun for authentic sunset/sunrise twilight arch
      const sunProx = Math.max(0, Math.min(1, (cosSun + 1) * 0.5));
      const sunSide = sunProx * sunProx;
      const antiSide = (1 - sunProx) * (1 - sunProx);

      let r = lerp(zenR, horR, horCurve * 0.85);
      let g = lerp(zenG, horG, horCurve * 0.85);
      let b = lerp(zenB, horB, horCurve * 0.85);

      // Warm golden-coral twilight band along solar horizon + subtle Belt of Venus opposite
      if (twilightBell > 0.005) {
        const sunArch = twilightBell * lowHorCurve * (0.24 + 0.76 * sunSide);
        const midArch = twilightBell * horCurve * sunSide * 0.38;
        const archMix = Math.min(0.88, sunArch * 0.92 + midArch);
        r = lerp(r, glowR, archMix);
        g = lerp(g, glowG, archMix);
        b = lerp(b, glowB, archMix);

        // Subtle rose-violet anti-twilight band (Belt of Venus) opposite the Sun
        const venusBand = twilightBell * Math.exp(-Math.pow((sPos - 0.14) / 0.12, 2)) * antiSide * 0.34;
        if (venusBand > 0.005) {
          r = lerp(r, antiR, venusBand);
          g = lerp(g, antiG, venusBand);
          b = lerp(b, antiB, venusBand);
        }
      }

      // Daytime solar aureole / forward Mie scattering glow around the Sun
      if (dayT > 0.02 && cosSun > 0.25) {
        const cPos = cosSun;
        const c2 = cPos * cPos;
        const c4 = c2 * c2;
        const c8 = c4 * c4;
        const aureole = Math.min(0.85, dayT * (c4 * 0.22 + c8 * c2 * 0.52));
        if (!isRed) {
          r = lerp(r, 255, aureole);
          g = lerp(g, 246, aureole);
          b = lerp(b, 218, aureole);
        } else {
          r = lerp(r, 218, aureole * 0.65);
          g = lerp(g, 48, aureole * 0.65);
          b = lerp(b, 22, aureole * 0.65);
        }
      }

      // Alpha rises smoothly from deep astronomical twilight (horizon-weighted) to full daytime dome
      const spatialWeight = lerp(0.32 + 0.68 * horCurve * (0.45 + 0.55 * sunSide), 1.0, dayT * 0.85 + civilT * 0.15);
      const rawAlpha = Math.min(1, baseStrength * spatialWeight + twilightBell * lowHorCurve * sunSide * 0.42);
      const finalAlpha = rawAlpha * horizonMask * globalAlphaScale;

      if (finalAlpha < 0.002) {
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        data[idx++] = 0;
        continue;
      }

      const dither = (BAYER_4X4[bayerRow + (ix & 3)] - 7.5) / 16;
      data[idx++] = Math.max(0, Math.min(255, Math.round(r + dither * 0.5)));
      data[idx++] = Math.max(0, Math.min(255, Math.round(g + dither * 0.5)));
      data[idx++] = Math.max(0, Math.min(255, Math.round(b + dither * 0.5)));
      data[idx++] = Math.max(0, Math.min(255, Math.round(finalAlpha * 255 + dither)));
    }
  }

  buf.gctx.putImageData(buf.imageData, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(buf.canvas, 0, 0, width, height);
  ctx.restore();
}

export interface RenderResult {
  targets: ScreenTarget[];
  magLimit: number;
  dsoMagLimit: number;
  visibleStarCount: number;
  visibleGaiaCount: number;
  visibleDsoCount: number;
  visibleDoubleCount: number;
  visibleSolarCount: number;
  activeStarHop: StarHopGuide | null;
  northAngleDeg: number;
}

interface DrawableStar {
  star: Star;
  x: number;
  y: number;
  radius: number;
  isBright: boolean;
  isSelected: boolean;
  dimmed: boolean;
  extMag: number;
  localIdHi?: number;
  localIdLo?: number;
}

function materializeDrawableStar(item: DrawableStar): Star {
  if (item.localIdHi !== undefined) {
    item.star = buildLocalStarObject(
      item.star.ra,
      item.star.dec,
      item.star.mag,
      item.star.bv,
      item.localIdHi,
      item.localIdLo ?? 0
    );
    item.localIdHi = undefined;
    item.localIdLo = undefined;
  }
  return item.star;
}

function getOpticalFlipTag(flipH: boolean, flipV: boolean, isEn = false): string {
  if (flipH && flipV) return isEn ? 'Flip H·V' : '상하·좌우반전';
  if (flipH) return isEn ? 'Flip H' : '좌우반전';
  if (flipV) return isEn ? 'Flip V' : '상하반전';
  return '';
}

function drawOpticalReticles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: ChartViewState,
  theme: ThemeMode,
  optics: OpticsSettings,
  proj: ProjectionParams,
  palette: ThemePalette,
  eyepieceFlipActive: boolean,
  finderFlipActive = false,
  nameLang: ObjectNameLanguage = 'ko'
) {
  const isEn = nameLang === 'en';
  const cx = width / 2;
  const cy = height / 2;

  if (optics.showCrosshair) {
    ctx.save();
    const customCrossColor =
      theme !== 'red' &&
      typeof optics.crosshairColor === 'string' &&
      /^#[0-9a-fA-F]{6}$/.test(optics.crosshairColor.trim())
        ? optics.crosshairColor.trim()
        : '';
    const crossColor =
      customCrossColor ||
      (theme === 'white' ? '#0369A1' : theme === 'red' ? '#EF4444' : '#06B6D4');
    const arm = 16;

    ctx.strokeStyle = crossColor;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(cx - arm, cy);
    ctx.lineTo(cx + arm, cy);
    ctx.moveTo(cx, cy - arm);
    ctx.lineTo(cx, cy + arm);
    ctx.stroke();
    ctx.restore();
  }

  const stereoRadiusPx = (diameterDeg: number) =>
    proj.scale * projectRadialFactor((diameterDeg * DEG2RAD) / 2, proj.projD, proj.projection);

  const reticleLineWidth = Math.max(0.5, Math.min(6.0, optics.reticleLineWidth ?? 1.4));
  const reticleOpacity = Math.max(0.1, Math.min(1.0, optics.reticleOpacity ?? 0.85));
  const showReticleLabel = optics.showReticleLabel !== false;
  const reticleLabelDirection = optics.reticleLabelDirection ?? 'ne';
  const reticleDirVec = getOpticsDirectionVector(reticleLabelDirection);

  const formatRingFovDeg = (deg: number): string => {
    if (!Number.isFinite(deg)) return '0°';
    const r = Number(deg.toFixed(2));
    return `${r}°`;
  };

  // Collision-free, viewport-clamped FOV ring label renderer (works for both tiny & huge rings)
  const placedRingLabelBoxes: { x: number; y: number; w: number; h: number }[] = [];
  const baseDirAngle = Math.atan2(reticleDirVec.uy, reticleDirVec.ux);
  const drawSmartRingLabel = (
    rPx: number,
    text: string,
    color: string,
    alpha: number,
    preferredOffsetDeg = 0
  ) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const maxVisibleR = Math.hypot(cx, cy) - 2;
    if (rPx < 3 || rPx > maxVisibleR) return;

    ctx.save();
    ctx.setLineDash([]);
    ctx.font = '600 10.5px "IBM Plex Mono", "Pretendard", "Noto Sans KR", sans-serif';
    const textW = ctx.measureText(trimmed).width;
    const padX = 5;
    const boxW = Math.ceil(textW) + padX * 2;
    const boxH = 17;
    const margin = 8;
    const baseAng = baseDirAngle + preferredOffsetDeg * DEG2RAD;

    const angleOffsetsDeg: number[] = [
      0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75, 90, -90,
      105, -105, 120, -120, 135, -135, 150, -150, 165, -165, 180,
    ];
    if (rPx > Math.min(cx, cy) * 0.8) {
      for (let d = 5; d < 180; d += 5) {
        if (d % 15 !== 0) {
          angleOffsetsDeg.push(d, -d);
        }
      }
    }

    const overlapsPlaced = (bx: number, by: number): boolean => {
      const gap = 3;
      for (const b of placedRingLabelBoxes) {
        if (
          bx < b.x + b.w + gap &&
          bx + boxW + gap > b.x &&
          by < b.y + b.h + gap &&
          by + boxH + gap > b.y
        ) {
          return true;
        }
      }
      return false;
    };

    const fitsInViewport = (bx: number, by: number): boolean =>
      bx >= margin &&
      bx + boxW <= width - margin &&
      by >= margin &&
      by + boxH <= height - margin;

    const computeBoxAt = (
      rx: number,
      ry: number,
      ux: number,
      uy: number,
      dirSign: 1 | -1,
      dist: number
    ) => {
      const ox = dirSign * ux;
      const oy = dirSign * uy;
      const px = rx + ox * dist;
      const py = ry + oy * dist;
      let bx = px - boxW / 2;
      let by = py - boxH / 2;
      if (ox > 0.25) bx = px;
      else if (ox < -0.25) bx = px - boxW;
      if (oy > 0.25) by = py;
      else if (oy < -0.25) by = py - boxH;
      return { bx, by, dist };
    };

    const radialAttempts: { dirSign: 1 | -1; dist: number }[] = [
      { dirSign: 1, dist: 8 },
      { dirSign: 1, dist: 20 },
      { dirSign: 1, dist: 34 },
      { dirSign: 1, dist: 50 },
    ];

    let chosen: { rx: number; ry: number; bx: number; by: number; dist: number } | null = null;
    let fallback: { rx: number; ry: number; bx: number; by: number; dist: number } | null = null;

    outer: for (const attempt of radialAttempts) {
      for (const degOff of angleOffsetsDeg) {
        const ang = baseAng + degOff * DEG2RAD;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const rx = cx + ux * rPx;
        const ry = cy + uy * rPx;
        if (rx < 4 || rx > width - 4 || ry < 4 || ry > height - 4) continue;

        const { bx, by, dist } = computeBoxAt(rx, ry, ux, uy, attempt.dirSign, attempt.dist);
        if (fitsInViewport(bx, by)) {
          if (!fallback) fallback = { rx, ry, bx, by, dist };
          if (!overlapsPlaced(bx, by)) {
            chosen = { rx, ry, bx, by, dist };
            break outer;
          }
        }
      }
    }

    // Only if the ring is so large that no outward spot fits inside the viewport at any angle,
    // clamp an outward placement at the closest visible rim point inside the viewport margin.
    if (!chosen && !fallback) {
      for (const degOff of angleOffsetsDeg) {
        const ang = baseAng + degOff * DEG2RAD;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const rx = cx + ux * rPx;
        const ry = cy + uy * rPx;
        if (rx < 4 || rx > width - 4 || ry < 4 || ry > height - 4) continue;
        const { bx, by, dist } = computeBoxAt(rx, ry, ux, uy, 1, 8);
        const clampedBx = Math.max(margin, Math.min(width - margin - boxW, bx));
        const clampedBy = Math.max(margin, Math.min(height - margin - boxH, by));
        fallback = { rx, ry, bx: clampedBx, by: clampedBy, dist };
        break;
      }
    }

    const placed = chosen ?? fallback;
    if (!placed) {
      ctx.restore();
      return;
    }

    const { rx, ry, bx, by, dist } = placed;
    const clampedAlpha = Math.max(0.25, Math.min(1, alpha));

    // Draw a subtle leader tick from the ring rim to the pill when stepped out
    const nearX = Math.max(bx, Math.min(bx + boxW, rx));
    const nearY = Math.max(by, Math.min(by + boxH, ry));
    const rimDist = Math.hypot(nearX - rx, nearY - ry);
    if (dist >= 14 || rimDist >= 8) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = Math.min(0.75, clampedAlpha * 0.8);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(nearX, nearY);
      ctx.stroke();
      ctx.restore();
    }

    // Crisp pill badge behind label text for readability over stars & grid lines
    const radius = 3.5;
    ctx.beginPath();
    ctx.moveTo(bx + radius, by);
    ctx.lineTo(bx + boxW - radius, by);
    ctx.quadraticCurveTo(bx + boxW, by, bx + boxW, by + radius);
    ctx.lineTo(bx + boxW, by + boxH - radius);
    ctx.quadraticCurveTo(bx + boxW, by + boxH, bx + boxW - radius, by + boxH);
    ctx.lineTo(bx + radius, by + boxH);
    ctx.quadraticCurveTo(bx, by + boxH, bx, by + boxH - radius);
    ctx.lineTo(bx, by + radius);
    ctx.quadraticCurveTo(bx, by, bx + radius, by);
    ctx.closePath();

    ctx.globalAlpha = Math.min(0.95, clampedAlpha + 0.08);
    ctx.fillStyle =
      theme === 'white'
        ? 'rgba(255, 255, 255, 0.92)'
        : theme === 'red'
        ? 'rgba(18, 3, 3, 0.90)'
        : 'rgba(8, 13, 24, 0.86)';
    ctx.fill();

    ctx.strokeStyle = color;
    ctx.globalAlpha = Math.min(0.7, clampedAlpha * 0.65);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.globalAlpha = Math.max(0.85, clampedAlpha);
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(trimmed, bx + padX, by + boxH / 2 + 0.5);

    placedRingLabelBoxes.push({ x: bx, y: by, w: boxW, h: boxH });
    ctx.restore();
  };

  if (optics.showTelrad) {
    ctx.save();
    const customTelradColor =
      theme !== 'red' &&
      typeof optics.telradColor === 'string' &&
      /^#[0-9a-fA-F]{6}$/.test(optics.telradColor.trim())
        ? optics.telradColor.trim()
        : '';
    const telradColor = customTelradColor || palette.reticleTelrad;
    ctx.strokeStyle = telradColor;
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 1.25;
    const telradRings = [0.5, 2.0, 4.0] as const;
    for (const deg of telradRings) {
      const rPx = stereoRadiusPx(deg);
      if (rPx >= 3 && rPx < Math.max(width, height) * 1.8) {
        ctx.beginPath();
        ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (showReticleLabel) {
      const outerR = stereoRadiusPx(4.0);
      const midR = stereoRadiusPx(2.0);
      const innerR = stereoRadiusPx(0.5);
      // Label outer 4° ring (and inner 2° / 0.5° rings when comfortably spaced)
      if (outerR >= 3) {
        drawSmartRingLabel(outerR, `Telrad (${formatRingFovDeg(4.0)})`, telradColor, 0.95, 26);
      }
      if (midR >= 22 && outerR - midR >= 22) {
        drawSmartRingLabel(midR, `Telrad (${formatRingFovDeg(2.0)})`, telradColor, 0.88, 26);
      }
      if (innerR >= 20 && midR - innerR >= 22) {
        drawSmartRingLabel(innerR, `Telrad (${formatRingFovDeg(0.5)})`, telradColor, 0.88, 26);
      }
    }
    ctx.restore();
  }

  if (optics.showFinder7x50) {
    const finderFov = Math.max(0.5, Math.min(30, optics.finderFovDeg ?? 7.0));
    const finderR = stereoRadiusPx(finderFov);
    if (finderR >= 4 && finderR < Math.max(width, height) * 1.8) {
      ctx.save();
      const customFinderColor =
        theme !== 'red' &&
        typeof optics.finderColor === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(optics.finderColor.trim())
          ? optics.finderColor.trim()
          : '';
      const finderColor =
        customFinderColor ||
        (theme === 'white' ? '#0284C7' : theme === 'red' ? '#EF4444' : '#22D3EE');
      if (finderFlipActive) {
        ctx.strokeStyle =
          theme === 'white'
            ? 'rgba(255, 255, 255, 0.85)'
            : theme === 'red'
            ? 'rgba(20, 0, 0, 0.85)'
            : 'rgba(6, 10, 20, 0.85)';
        ctx.lineWidth = Math.max(3.2, reticleLineWidth + 2.2);
        ctx.beginPath();
        ctx.arc(cx, cy, finderR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = finderColor;
      ctx.globalAlpha = reticleOpacity;
      ctx.lineWidth = finderFlipActive ? Math.max(reticleLineWidth, 1.85) : reticleLineWidth;
      ctx.beginPath();
      ctx.arc(cx, cy, finderR, 0, Math.PI * 2);
      const tk = 6;
      ctx.moveTo(cx - finderR - tk, cy);
      ctx.lineTo(cx - finderR + tk, cy);
      ctx.moveTo(cx + finderR - tk, cy);
      ctx.lineTo(cx + finderR + tk, cy);
      ctx.moveTo(cx, cy - finderR - tk);
      ctx.lineTo(cx, cy - finderR + tk);
      ctx.moveTo(cx, cy + finderR - tk);
      ctx.lineTo(cx, cy + finderR + tk);
      ctx.stroke();

      // Optional optical finder center crosshair spanning rim-to-center with a tiny target gap
      if (optics.finderCrosshair && finderR >= 10) {
        const gap = Math.max(3.5, Math.min(finderR * 0.14, 11));
        ctx.save();
        ctx.strokeStyle = finderColor;
        ctx.globalAlpha = Math.max(0.15, reticleOpacity * 0.78);
        ctx.lineWidth = Math.max(0.75, reticleLineWidth * 0.72);
        ctx.beginPath();
        ctx.moveTo(cx - finderR, cy);
        ctx.lineTo(cx - gap, cy);
        ctx.moveTo(cx + gap, cy);
        ctx.lineTo(cx + finderR, cy);
        ctx.moveTo(cx, cy - finderR);
        ctx.lineTo(cx, cy - gap);
        ctx.moveTo(cx, cy + gap);
        ctx.lineTo(cx, cy + finderR);
        ctx.stroke();
        ctx.restore();
      }

      if (showReticleLabel && finderR >= 4) {
        const finderFlipTag = finderFlipActive
          ? getOpticalFlipTag(Boolean(optics.finderFlipH), Boolean(optics.finderFlipV), isEn)
          : '';
        const finderFlipSuffix = finderFlipTag ? ` · ${finderFlipTag}` : '';
        const customName = optics.finderLabel?.trim();
        const finderPrefix = isEn ? 'Finder' : '파인더';
        const finderTitle = customName
          ? customName.includes('파인더') || /finder/i.test(customName)
            ? `${customName} (${formatRingFovDeg(finderFov)}${finderFlipSuffix})`
            : `${finderPrefix} · ${customName} (${formatRingFovDeg(finderFov)}${finderFlipSuffix})`
          : finderFlipTag
          ? `${finderPrefix} (${formatRingFovDeg(finderFov)} · ${finderFlipTag})`
          : isEn
          ? `Finder (${formatRingFovDeg(finderFov)})`
          : formatLinkedReticleTitle('finder', finderFov);
        drawSmartRingLabel(finderR, finderTitle, finderColor, reticleOpacity, 0);
      }
      ctx.restore();
    }
  }

  if (optics.showEyepiece) {
    const rPx = stereoRadiusPx(optics.eyepieceFovDeg);
    if (rPx >= 3 && rPx < Math.max(width, height) * 1.8) {
      ctx.save();
      const customEyepieceColor =
        theme !== 'red' &&
        typeof optics.eyepieceColor === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(optics.eyepieceColor.trim())
          ? optics.eyepieceColor.trim()
          : '';
      const epColor =
        customEyepieceColor ||
        (theme === 'white' ? '#D97706' : theme === 'red' ? '#DC2626' : '#F59E0B');

      // Subtle optical bezel casing when eyepiece-only flip is active so the seam reads cleanly
      if (eyepieceFlipActive) {
        ctx.strokeStyle =
          theme === 'white'
            ? 'rgba(255, 255, 255, 0.85)'
            : theme === 'red'
            ? 'rgba(20, 0, 0, 0.85)'
            : 'rgba(6, 10, 20, 0.85)';
        ctx.lineWidth = Math.max(3.2, reticleLineWidth + 2.2);
        ctx.beginPath();
        ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.strokeStyle = epColor;
      ctx.globalAlpha = reticleOpacity;
      ctx.lineWidth = eyepieceFlipActive ? Math.max(reticleLineWidth, 1.85) : reticleLineWidth;
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.stroke();

      const normRot = ((optics.eyepieceRotationDeg % 360) + 360) % 360;
      const rotActive = normRot > 0.05 && normRot < 359.95;
      // Directional index tick on eyepiece bezel showing current rotation orientation
      if (rotActive && rPx >= 14) {
        const tickAngle = -Math.PI / 2 + normRot * DEG2RAD;
        const cosT = Math.cos(tickAngle);
        const sinT = Math.sin(tickAngle);
        ctx.lineWidth = Math.max(1.5, reticleLineWidth + 0.4);
        ctx.beginPath();
        ctx.moveTo(cx + cosT * (rPx - 4), cy + sinT * (rPx - 4));
        ctx.lineTo(cx + cosT * (rPx + 6), cy + sinT * (rPx + 6));
        ctx.stroke();
      }

      if (showReticleLabel && rPx >= 3) {
        const magText =
          optics.eyepieceInputMode === 'calc' && optics.eyepieceFocalLengthMm > 0
            ? ` · ${(optics.telescopeFocalLengthMm / optics.eyepieceFocalLengthMm).toFixed(0)}×`
            : '';
        const flipTag = eyepieceFlipActive
          ? getOpticalFlipTag(Boolean(optics.eyepieceFlipH), Boolean(optics.eyepieceFlipV), isEn)
          : '';
        const rotTag = rotActive ? `${isEn ? 'Rot' : '회전'} ${Math.round(normRot)}°` : '';
        const extraTags = [flipTag, rotTag].filter(Boolean).join(' · ');
        const extraSuffix = extraTags ? ` · ${extraTags}` : '';
        const rawEpName = optics.eyepieceLabel?.trim() || '';
        const epBase = isEn ? 'Eyepiece' : '아이피스';
        const epKindPrefix =
          rawEpName && rawEpName !== '망원경 아이피스'
            ? rawEpName.includes('아이피스') || /eyepiece/i.test(rawEpName)
              ? rawEpName
              : `${epBase} · ${rawEpName}`
            : epBase;
        const fullLabel = `${epKindPrefix} (${formatRingFovDeg(optics.eyepieceFovDeg)}${magText}${extraSuffix})`;
        drawSmartRingLabel(rPx, fullLabel, epColor, reticleOpacity, -26);
      }
      ctx.restore();
    }
  }

  if (optics.showSensorBox) {
    const mosaicSupported = Boolean(optics.sensorMosaicSupported);
    const mosaicMax = Math.max(1.2, Math.min(4.0, optics.sensorMosaicMaxScale ?? 2.0));
    const scaleW = mosaicSupported
      ? Math.max(1.0, Math.min(mosaicMax, optics.sensorMosaicScaleW ?? 1.0))
      : 1.0;
    const scaleH = mosaicSupported
      ? Math.max(1.0, Math.min(mosaicMax, optics.sensorMosaicScaleH ?? 1.0))
      : 1.0;
    const isMosaicExpanded = mosaicSupported && (scaleW > 1.001 || scaleH > 1.001);
    const effW = optics.sensorWidthDeg * scaleW;
    const effH = optics.sensorHeightDeg * scaleH;

    const wPx = stereoRadiusPx(effW) * 2;
    const hPx = stereoRadiusPx(effH) * 2;
    const baseWPx = stereoRadiusPx(optics.sensorWidthDeg) * 2;
    const baseHPx = stereoRadiusPx(optics.sensorHeightDeg) * 2;

    if (wPx >= 6 && hPx >= 6) {
      const rawSensorRot = optics.sensorRotationLocked ? 0 : (optics.sensorRotationDeg ?? 0);
      const normSensorRot = ((rawSensorRot % 360) + 360) % 360;
      const sensorRotActive = normSensorRot > 0.05 && normSensorRot < 359.95;

      // Ground-based camera frame: reference 0° to the local horizon / Zenith direction
      // so it rotates naturally over time (field rotation) in Equatorial view and stays level in Horizontal view.
      const { screenDeg: screenSensorRotDeg } = getHorizonSensorScreenAngleDeg(
        proj,
        normSensorRot
      );
      const screenRotActive = screenSensorRotDeg > 0.05 && screenSensorRotDeg < 359.95;

      const customSensorColor =
        theme !== 'red' &&
        typeof optics.sensorBoxColor === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(optics.sensorBoxColor.trim())
          ? optics.sensorBoxColor.trim()
          : '';
      const sensorColor = customSensorColor || palette.reticleSensor;

      ctx.save();
      ctx.translate(cx, cy);
      if (screenRotActive) {
        ctx.rotate(screenSensorRotDeg * DEG2RAD);
      }

      // Inner single-frame reference rectangle when mosaic is expanded
      if (isMosaicExpanded && baseWPx >= 4 && baseHPx >= 4) {
        ctx.save();
        ctx.strokeStyle = sensorColor;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1.0;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(-baseWPx / 2, -baseHPx / 2, baseWPx, baseHPx);
        ctx.restore();
      }

      // Outer active sensor / mosaic frame
      ctx.strokeStyle = sensorColor;
      ctx.lineWidth = isMosaicExpanded ? 1.6 : 1.3;
      ctx.strokeRect(-wPx / 2, -hPx / 2, wPx, hPx);

      // Corner ticks for mosaic frame readability
      if (isMosaicExpanded && wPx >= 24 && hPx >= 24) {
        const tick = Math.min(10, wPx * 0.12, hPx * 0.12);
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        // TL
        ctx.moveTo(-wPx / 2, -hPx / 2 + tick);
        ctx.lineTo(-wPx / 2, -hPx / 2);
        ctx.lineTo(-wPx / 2 + tick, -hPx / 2);
        // TR
        ctx.moveTo(wPx / 2 - tick, -hPx / 2);
        ctx.lineTo(wPx / 2, -hPx / 2);
        ctx.lineTo(wPx / 2, -hPx / 2 + tick);
        // BL
        ctx.moveTo(-wPx / 2, hPx / 2 - tick);
        ctx.lineTo(-wPx / 2, hPx / 2);
        ctx.lineTo(-wPx / 2 + tick, hPx / 2);
        // BR
        ctx.moveTo(wPx / 2 - tick, hPx / 2);
        ctx.lineTo(wPx / 2, hPx / 2);
        ctx.lineTo(wPx / 2, hPx / 2 - tick);
        ctx.stroke();
      }

      if ((screenRotActive || sensorRotActive) && hPx >= 14) {
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, -hPx / 2);
        ctx.lineTo(0, -hPx / 2 - 6);
        ctx.stroke();
      }
      if (optics.showReticleLabel !== false) {
        ctx.fillStyle = sensorColor;
        ctx.font = '500 10px "IBM Plex Mono", "Pretendard", sans-serif';
        const rotTag =
          sensorRotActive || view.coordSystem === 'equatorial'
            ? ` · ${isEn ? 'Alt-Az' : '지평'} ${Math.round(normSensorRot)}°`
            : '';
        const rawCamLabel =
          typeof optics.sensorEquipmentLabel === 'string' &&
          optics.sensorEquipmentLabel.trim() &&
          !optics.sensorEquipmentLabel.trim().startsWith('FOV_')
            ? optics.sensorEquipmentLabel.trim()
            : '';
        const camPrefix = rawCamLabel ? `${rawCamLabel} · ` : '';
        const frameLabel = isMosaicExpanded
          ? `${camPrefix}${isEn ? 'Mosaic' : '모자이크'} ${effW.toFixed(2)}° × ${effH.toFixed(2)}° (${scaleW.toFixed(1)}×${scaleH.toFixed(1)})${rotTag}`
          : `${camPrefix}FOV ${optics.sensorWidthDeg.toFixed(2)}° × ${optics.sensorHeightDeg.toFixed(2)}°${rotTag}`;
        ctx.fillText(frameLabel, -wPx / 2, -hPx / 2 - 5);
      }
      ctx.restore();
    }
  }
}

interface PassOptions {
  skipReticles?: boolean;
  isInnerClip?: boolean;
  eyepieceFlipActive?: boolean;
  finderFlipActive?: boolean;
  rotationDeg?: number;
  sensorPhotoMode?: boolean;
  uiThemePreset?: UiThemePresetId;
}

// Uniform screen-space grid over drawn stars: lets per-object "snap to nearest rendered star"
// lookups visit only nearby cells instead of scanning every rendered star (was O(objects × stars)).
interface ScreenPointGrid {
  cell: number;
  cells: Map<number, number[]>;
}
function buildScreenPointGrid(items: ReadonlyArray<{ x: number; y: number }>, cell: number): ScreenPointGrid {
  const cells = new Map<number, number[]>();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!Number.isFinite(it.x) || !Number.isFinite(it.y)) continue;
    const key = Math.floor(it.x / cell) * 131071 + Math.floor(it.y / cell);
    const bucket = cells.get(key);
    if (bucket) bucket.push(i);
    else cells.set(key, [i]);
  }
  return { cell, cells };
}
/** Indices of grid items whose cell overlaps the square of half-size r around (x, y). */
function queryScreenPointGrid(grid: ScreenPointGrid, x: number, y: number, r: number, out: number[]): number[] {
  out.length = 0;
  const c = grid.cell;
  const x0 = Math.floor((x - r) / c);
  const x1 = Math.floor((x + r) / c);
  const y0 = Math.floor((y - r) / c);
  const y1 = Math.floor((y + r) / c);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      const bucket = grid.cells.get(cx * 131071 + cy);
      if (!bucket) continue;
      for (let k = 0; k < bucket.length; k++) out.push(bucket[k]);
    }
  }
  return out;
}

// DSO id helpers are evaluated for every catalog object on every frame; ids are a fixed,
// finite set, so memoize the string work instead of re-running regex/replace each frame.
const normDsoIdMemo = new Map<string, string>();
function normDsoIdCached(s?: string): string {
  if (!s) return '';
  let v = normDsoIdMemo.get(s);
  if (v === undefined) {
    v = s.replace(/\s+/g, '').toUpperCase();
    if (normDsoIdMemo.size > 200000) normDsoIdMemo.clear();
    normDsoIdMemo.set(s, v);
  }
  return v;
}
const messierIdMemo = new Map<string, boolean>();
function isMessierIdCached(id: string): boolean {
  let v = messierIdMemo.get(id);
  if (v === undefined) {
    v = /^M([1-9]|[1-9]\d|10\d|110)$/i.test(id);
    if (messierIdMemo.size > 200000) messierIdMemo.clear();
    messierIdMemo.set(id, v);
  }
  return v;
}

function renderStarChartPass(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: ChartViewState,
  theme: ThemeMode,
  layers: LayerSettings,
  optics: OpticsSettings,
  observer: ObserverConfig,
  hips: HipsSettings,
  catalogs: CatalogSnapshot,
  selected: SelectedItem | null,
  hoveredId: string | null,
  sessionIds: Set<string>,
  solarTrails?: Record<string, number>,
  passOptions?: PassOptions,
  sessionPlan?: ObservingSessionEntry[],
  challenges?: ChallengeTrack[],
  asterismCtx?: AsterismRenderContext,
  hoverPreview?: ChartHoverPreview | null
): RenderResult {
  const palette = getThemePalette(theme, passOptions?.uiThemePreset);
  const nameLang = layers.starLabelLanguage ?? 'ko';
  const obsTimeMs = observer.timestampMs;
  const lstDeg = getLSTDeg(obsTimeMs, observer.lon);
  const proj = createProjectionParams(
    view,
    width,
    height,
    lstDeg,
    observer.lat,
    passOptions?.rotationDeg ?? 0
  );
  const isInnerClip = Boolean(passOptions?.isInnerClip);
  const isSensorPhoto = Boolean(passOptions?.sensorPhotoMode);

  const pxPerDeg = getPixelsPerDeg(view.fsz, width, height, proj.projection);
  // Centre-to-corner sky radius of this frame: catalog look-ups must cover all of it.
  const viewRadiusDeg = getViewCornerRadiusDeg(proj);
  const bortleActive = Boolean(observer.bortleEnabled) && !isSensorPhoto;
  const bortleClass = clampBortleClass(observer.bortleClass ?? 4);
  const bortleInfo = getBortleInfo(bortleClass);
  const bortleMagPenalty = bortleActive ? computeBortleMagPenalty(bortleClass, view.fsz) : 0;
  const twilightActive = Boolean(layers.showDayNightTwilight) && !isSensorPhoto;
  let sunRaDeg = 0;
  let sunDecDeg = 0;
  let sunAltDeg = -90;
  let sunAzDeg = 0;
  if (twilightActive) {
    const sunBody = getSolarSystemBodies(obsTimeMs).find((b) => b.id === 'Sun');
    if (sunBody) {
      sunRaDeg = sunBody.ra;
      sunDecDeg = sunBody.dec;
      const sunHz = equatorialToHorizontal(sunRaDeg, sunDecDeg, lstDeg, observer.lat);
      sunAltDeg = sunHz.altDeg;
      sunAzDeg = sunHz.azDeg;
    }
  }
  const twilightMagPenalty = twilightActive ? computeTwilightMagPenalty(sunAltDeg) : 0;
  const twilightMilkyWayAlpha = twilightActive ? computeTwilightMilkyWayAlpha(sunAltDeg) : 1.0;
  const twilightDsoAlpha = twilightActive ? computeTwilightDsoAlpha(sunAltDeg) : 1.0;
  const combinedSkyPenalty = Math.max(bortleMagPenalty, twilightMagPenalty);
  const minSkyMagFloor = twilightActive && sunAltDeg > -4 ? -2.0 : 2.2;
  const magLimit = Math.max(
    minSkyMagFloor,
    getLimitingMagnitude(view.fsz, layers.magOffset) - combinedSkyPenalty
  );
  const hipsVisible = hips.enabled && hips.opacity > 0.02;
  const altFilterActive = observer.minAltitudeDeg > -90;
  const extActive = Boolean(layers.showAtmosphericExtinction);
  const extK = Math.max(0.1, Math.min(0.8, layers.extinctionCoeff ?? 0.25));
  const sinObsLat = Math.sin(observer.lat * DEG2RAD);
  const cosObsLat = Math.cos(observer.lat * DEG2RAD);

  // 1. Background Fill (Transparent when HiPS survey is active behind canvas)
  const finiteMaxRho = getProjectionMaxRho(proj.projection);
  const halfSkyRadius = Number.isFinite(finiteMaxRho)
    ? finiteMaxRho * proj.scale
    : proj.scale * projectRadialFactor(Math.PI * 0.5, proj.projD, proj.projection);
  const applySkyCircleClip =
    !isInnerClip &&
    proj.projection !== 'equirectangular' &&
    proj.projection !== 'gnomonic' &&
    (Number.isFinite(finiteMaxRho)
      ? halfSkyRadius < Math.hypot(width, height) * 0.62
      : view.fsz >= 145);
  if (hipsVisible) {
    ctx.clearRect(0, 0, width, height);
    if (applySkyCircleClip) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, halfSkyRadius, 0, Math.PI * 2);
      ctx.clip();
    }
  } else {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);
    if (applySkyCircleClip) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, halfSkyRadius, 0, Math.PI * 2);
      ctx.fillStyle = palette.skyCircleBg;
      ctx.fill();
      ctx.clip();
    } else {
      ctx.fillStyle = palette.skyCircleBg;
      ctx.fillRect(0, 0, width, height);
    }
  }

  // 1.4. Day / Night & Twilight Atmospheric Sky Scattering
  if (twilightActive && sunAltDeg > -18.2) {
    const hipsScale = hipsVisible ? Math.max(0.32, 1 - hips.opacity * 0.55) : 1.0;
    drawDayNightTwilightSky(
      ctx,
      width,
      height,
      view,
      theme,
      proj,
      lstDeg,
      observer.lat,
      sunRaDeg,
      sunDecDeg,
      sunAltDeg,
      sunAzDeg,
      hipsScale
    );
  }

  // 1.5. Bortle Scale Light Pollution Skyglow & Horizon Light Dome (suppressed during bright daylight)
  if (bortleActive && bortleClass >= 2 && (!twilightActive || sunAltDeg < -2)) {
    drawBortleLightDome(
      ctx,
      width,
      height,
      view,
      theme,
      proj,
      lstDeg,
      observer.lat,
      bortleClass
    );
  }

  // 2. Milky Way (Soft Gaussian-gradated Galactic Plane + feathered star-cloud layers)
  const mwBortleAlpha = (bortleActive ? bortleInfo.milkyWayAlpha : 1.0) * twilightMilkyWayAlpha;
  if (layers.showMilkyWay && mwBortleAlpha > 0.01) {
    drawMilkyWaySoft(
      ctx,
      catalogs.milkyWay,
      proj,
      theme,
      pxPerDeg,
      view.fsz,
      mwBortleAlpha
    );

    // Subtle Galactic Equator (b = 0°) guide line
    ctx.save();
    ctx.globalAlpha = mwBortleAlpha;
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.0;
    ctx.strokeStyle =
      theme === 'white'
        ? 'rgba(71, 85, 105, 0.30)'
        : theme === 'red'
          ? 'rgba(220, 38, 38, 0.30)'
          : 'rgba(148, 197, 255, 0.22)';
    drawProjectedCurve(
      ctx,
      GALACTIC_EQUATOR_PTS as { raDeg: number; decDeg: number }[],
      proj,
      true
    );
    ctx.restore();
  }

  // 2.5. Real Multi-Level Nebula Contours (FChart3 / CZSky — 513 polygons across 193 nebulae)
  if (layers.showNebulaContours && catalogs.nebulaContours.length > 0 && view.fsz <= 95) {
    const nebBortleScale = bortleActive ? computeBortleDsoAttenuation(bortleClass, 'DN') : 1;
    drawNebulaContours(ctx, catalogs.nebulaContours, proj, palette, observer, lstDeg, nebBortleScale);
  }

  const gridLineWidth = Math.max(0.2, Math.min(2.5, layers.gridLineWidth ?? 0.8));
  const gridLineOpacity = Math.max(0.05, Math.min(1.0, layers.gridLineOpacity ?? 0.35));
  const gridAlphaMul = gridLineOpacity / 0.35;
  const scaleRgbaAlpha = (color: string, mul: number, maxAlpha: number): string => {
    const m = color.match(/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)$/);
    if (!m) return color;
    const nextA = Math.max(0.015, Math.min(maxAlpha, Number(m[4]) * mul));
    return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${nextA.toFixed(3)})`;
  };
  const hexToScaledRgba = (
    hex: string,
    baseAlpha: number,
    mul: number,
    maxAlpha: number
  ): string => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const nextA = Math.max(0.015, Math.min(maxAlpha, baseAlpha * mul));
    return `rgba(${r}, ${g}, ${b}, ${nextA.toFixed(3)})`;
  };
  const gridHexRe = /^#[0-9A-Fa-f]{6}$/;
  const customGridEqColor =
    theme !== 'red' && layers.gridEqColor && gridHexRe.test(layers.gridEqColor.trim())
      ? layers.gridEqColor.trim()
      : '';
  const customGridAltAzColor =
    theme !== 'red' && layers.gridAltAzColor && gridHexRe.test(layers.gridAltAzColor.trim())
      ? layers.gridAltAzColor.trim()
      : '';
  const effGridEqStroke = customGridEqColor
    ? hexToScaledRgba(customGridEqColor, 0.34, gridAlphaMul, 0.85)
    : scaleRgbaAlpha(palette.gridEq, gridAlphaMul, 0.72);
  const effGridEqText = customGridEqColor
    ? hexToScaledRgba(customGridEqColor, 0.78, gridAlphaMul, 0.96)
    : scaleRgbaAlpha(palette.gridEqText, gridAlphaMul, 0.96);
  const effGridAltAzStroke = customGridAltAzColor
    ? hexToScaledRgba(customGridAltAzColor, 0.34, gridAlphaMul, 0.85)
    : scaleRgbaAlpha(palette.gridAltAz, gridAlphaMul, 0.75);
  const effGridAltAzText = customGridAltAzColor
    ? hexToScaledRgba(customGridAltAzColor, 0.78, gridAlphaMul, 0.96)
    : scaleRgbaAlpha(palette.gridAltAzText, gridAlphaMul, 0.96);

  const gridAspect = Math.max(width, height) / Math.max(1, Math.min(width, height));
  const formatGridDeg = (deg: number, signed: boolean): string => {
    const isNeg = deg < -1e-6;
    const totalArcMin = Math.round(Math.abs(deg) * 60);
    const wholeDeg = Math.floor(totalArcMin / 60);
    const arcMin = totalArcMin % 60;
    const sign = signed ? (isNeg ? '-' : '+') : '';
    if (arcMin === 0) return `${sign}${wholeDeg}°`;
    return `${sign}${wholeDeg}°${String(arcMin).padStart(2, '0')}′`;
  };

  const showGridLabels = layers.showGridLabels !== false;
  const gridLabelYPercent = Math.max(5, Math.min(95, layers.gridLabelYPercent ?? 80));
  const gridLabelXPercent = Math.max(5, Math.min(95, layers.gridLabelXPercent ?? 20));
  const meridianLabelTargetY = Math.max(
    14,
    Math.min(height - 8, height * (gridLabelYPercent / 100))
  );
  const parallelLabelTargetX = Math.max(
    8,
    Math.min(width - 42, width * (gridLabelXPercent / 100))
  );

  // Find where a projected sky curve intersects a target horizontal line (default 80% down from top)
  const findProjectedCurveYCrossing = (
    skyPts: { raDeg: number; decDeg: number }[],
    targetY: number
  ): { x: number; y: number } | null => {
    let prev: { x: number; y: number } | null = null;
    let best: { x: number; y: number } | null = null;
    let bestDist = Infinity;
    const centerX = width * 0.5;
    for (let i = 0; i < skyPts.length; i++) {
      const cur = projectStereographic(skyPts[i].raDeg, skyPts[i].decDeg, proj, 180);
      if (prev && cur) {
        if (Math.hypot(cur.x - prev.x, cur.y - prev.y) < 420) {
          const d0 = prev.y - targetY;
          const d1 = cur.y - targetY;
          if ((d0 <= 0 && d1 >= 0) || (d0 >= 0 && d1 <= 0)) {
            const denom = cur.y - prev.y;
            const t = Math.abs(denom) > 1e-4 ? (targetY - prev.y) / denom : 0.5;
            const lx = prev.x + t * (cur.x - prev.x);
            if (lx > 8 && lx < width - 44) {
              const dist = Math.abs(lx - centerX);
              if (dist < bestDist) {
                bestDist = dist;
                best = { x: lx, y: targetY };
              }
            }
          }
        }
      }
      prev = cur;
    }
    return best;
  };

  // Find where a projected sky curve intersects a target vertical line (default 20% right from left)
  const findProjectedCurveXCrossing = (
    skyPts: { raDeg: number; decDeg: number }[],
    targetX: number
  ): { x: number; y: number } | null => {
    let prev: { x: number; y: number } | null = null;
    let best: { x: number; y: number } | null = null;
    let bestDist = Infinity;
    const centerY = height * 0.5;
    for (let i = 0; i < skyPts.length; i++) {
      const cur = projectStereographic(skyPts[i].raDeg, skyPts[i].decDeg, proj, 180);
      if (prev && cur) {
        if (Math.hypot(cur.x - prev.x, cur.y - prev.y) < 420) {
          const d0 = prev.x - targetX;
          const d1 = cur.x - targetX;
          if ((d0 <= 0 && d1 >= 0) || (d0 >= 0 && d1 <= 0)) {
            const denom = cur.x - prev.x;
            const t = Math.abs(denom) > 1e-4 ? (targetX - prev.x) / denom : 0.5;
            const ly = prev.y + t * (cur.y - prev.y);
            if (ly > 14 && ly < height - 10) {
              const dist = Math.abs(ly - centerY);
              if (dist < bestDist) {
                bestDist = dist;
                best = { x: targetX, y: ly };
              }
            }
          }
        }
      }
      prev = cur;
    }
    return best;
  };

  // 3. Equatorial RA / Dec Grid (progressive steps down to 0.5°)
  if (layers.showGridEq) {
    const raStepDeg =
      view.fsz > 120
        ? 30
        : view.fsz > 45
        ? 15
        : view.fsz > 18
        ? 7.5
        : view.fsz > 7.5
        ? 2.5
        : view.fsz > 2.8
        ? 1
        : 0.5;
    const decStepDeg =
      view.fsz > 120
        ? 30
        : view.fsz > 45
        ? 15
        : view.fsz > 20
        ? 10
        : view.fsz > 9
        ? 5
        : view.fsz > 4.5
        ? 2
        : view.fsz > 2.2
        ? 1
        : 0.5;

    const eqViewRadius = Math.min(
      95,
      view.fsz * 0.62 * gridAspect + Math.max(raStepDeg, decStepDeg) * 2
    );
    const decLimit = decStepDeg <= 1 ? 88 : decStepDeg <= 5 ? 85 : 75;
    const decStartIdx = Math.ceil(Math.max(-decLimit, proj.dec0Deg - eqViewRadius) / decStepDeg);
    const decEndIdx = Math.floor(Math.min(decLimit, proj.dec0Deg + eqViewRadius) / decStepDeg);
    const useEqCull = eqViewRadius < 50 && Math.abs(proj.dec0Deg) + eqViewRadius < 82;

    ctx.save();
    ctx.strokeStyle = effGridEqStroke;
    ctx.lineWidth = gridLineWidth;
    ctx.fillStyle = effGridEqText;
    ctx.font = '10px "IBM Plex Mono", monospace';

    for (let idx = decStartIdx; idx <= decEndIdx; idx++) {
      const d = Math.round(idx * decStepDeg * 100) / 100;
      const isEquator = Math.abs(d) < 1e-6;
      const isHalfDeg = decStepDeg < 1 && !Number.isInteger(d);
      if (isEquator || isHalfDeg) {
        ctx.save();
        if (isEquator) {
          ctx.lineWidth = gridLineWidth * 1.45;
        } else {
          ctx.lineWidth = gridLineWidth * 0.8;
          ctx.globalAlpha = 0.72;
        }
      }

      const pts: { raDeg: number; decDeg: number }[] = [];
      if (useEqCull && Math.abs(d) < 82) {
        const raHalfSpan = Math.min(
          180,
          eqViewRadius / Math.max(0.14, Math.cos(d * DEG2RAD)) + raStepDeg * 1.5
        );
        if (raHalfSpan >= 175) {
          const rStep = Math.max(1, Math.min(5, view.fsz / 10));
          for (let r = 0; r <= 360; r += rStep) {
            pts.push({ raDeg: r, decDeg: d });
          }
          drawProjectedCurve(ctx, pts, proj, true);
        } else {
          const rStart = proj.ra0Deg - raHalfSpan;
          const rEnd = proj.ra0Deg + raHalfSpan;
          const rStep = Math.max(0.2, Math.min(4, (raHalfSpan * 2) / 36));
          for (let r = rStart; r <= rEnd + rStep * 0.5; r += rStep) {
            const clamped = Math.min(rEnd, r);
            pts.push({ raDeg: ((clamped % 360) + 360) % 360, decDeg: d });
          }
          drawProjectedCurve(ctx, pts, proj, false);
        }
      } else {
        for (let r = 0; r <= 360; r += 5) {
          pts.push({ raDeg: r, decDeg: d });
        }
        drawProjectedCurve(ctx, pts, proj, true);
      }

      if (isEquator || isHalfDeg) ctx.restore();

      if (showGridLabels) {
        const labelPt = findProjectedCurveXCrossing(pts, parallelLabelTargetX);
        if (labelPt) {
          ctx.fillText(formatGridDeg(d, true), labelPt.x + 4, labelPt.y - 4);
        }
      }
    }

    const eqMeridianRAs: number[] = [];
    if (useEqCull) {
      const maxAbsDec = Math.min(82, Math.abs(proj.dec0Deg) + eqViewRadius);
      const raHalfSpan = Math.min(
        180,
        eqViewRadius / Math.max(0.14, Math.cos(maxAbsDec * DEG2RAD)) + raStepDeg * 2
      );
      const kStart = Math.floor((proj.ra0Deg - raHalfSpan) / raStepDeg);
      const kEnd = Math.ceil((proj.ra0Deg + raHalfSpan) / raStepDeg);
      const seenRa = new Set<number>();
      for (let k = kStart; k <= kEnd; k++) {
        const raw = Math.round(k * raStepDeg * 100) / 100;
        const norm = Math.round((((raw % 360) + 360) % 360) * 100) / 100;
        const key = norm >= 360 ? 0 : norm;
        if (!seenRa.has(key)) {
          seenRa.add(key);
          eqMeridianRAs.push(key);
        }
      }
    } else {
      const count = Math.round(360 / raStepDeg);
      for (let k = 0; k < count; k++) {
        eqMeridianRAs.push(Math.round(k * raStepDeg * 100) / 100);
      }
    }

    const merDecMin = useEqCull ? Math.max(-88, proj.dec0Deg - eqViewRadius) : -85;
    const merDecMax = useEqCull ? Math.min(88, proj.dec0Deg + eqViewRadius) : 85;
    const merDecSample = useEqCull ? Math.max(0.2, Math.min(5, (merDecMax - merDecMin) / 36)) : 5;

    for (const r of eqMeridianRAs) {
      const isHalfDeg = raStepDeg < 1 && !Number.isInteger(r);
      if (isHalfDeg) {
        ctx.save();
        ctx.lineWidth = gridLineWidth * 0.8;
        ctx.globalAlpha = 0.72;
      }

      const pts: { raDeg: number; decDeg: number }[] = [];
      for (let d = merDecMin; d <= merDecMax + merDecSample * 0.5; d += merDecSample) {
        pts.push({ raDeg: r, decDeg: Math.min(merDecMax, d) });
      }
      drawProjectedCurve(ctx, pts, proj, false);

      if (isHalfDeg) ctx.restore();

      if (showGridLabels) {
        const labelPt = findProjectedCurveYCrossing(pts, meridianLabelTargetY);
        if (labelPt) {
          const totalMin = Math.round((r / 15) * 60);
          const hrs = Math.floor(totalMin / 60) % 24;
          const mins = totalMin % 60;
          const raTxt = mins > 0 ? `${hrs}h${String(mins).padStart(2, '0')}m` : `${hrs}h`;
          ctx.fillText(raTxt, labelPt.x + 4, labelPt.y - 3);
        }
      }
    }
    ctx.restore();
  }

  // 4. Ecliptic Curve
  if (layers.showEcliptic) {
    ctx.save();
    ctx.strokeStyle = palette.eclipticStroke;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 4]);
    const eps = 23.4393 * DEG2RAD;
    const pts: { raDeg: number; decDeg: number }[] = [];
    for (let lam = 0; lam <= 360; lam += 2) {
      const lRad = lam * DEG2RAD;
      const sinDec = Math.sin(eps) * Math.sin(lRad);
      const decDeg = Math.asin(sinDec) * RAD2DEG;
      const raDeg =
        ((Math.atan2(Math.cos(eps) * Math.sin(lRad), Math.cos(lRad)) * RAD2DEG) + 360) % 360;
      pts.push({ raDeg, decDeg });
    }
    drawProjectedCurve(ctx, pts, proj, true);
    ctx.restore();
  }

  // 4b. Lunar Orbit Curve (백도선: epoch-accurate ascending node Ω & inclination 5.1454°)
  if (layers.showLunarOrbit) {
    ctx.save();
    ctx.strokeStyle = palette.lunarOrbitStroke;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    const jd = observer.timestampMs / 86400000 + 2440587.5;
    const T = (jd - 2451545.0) / 36525.0;
    const eps = (23.4392911 - 0.0130042 * T) * DEG2RAD;
    const cosEps = Math.cos(eps);
    const sinEps = Math.sin(eps);
    const omegaDeg =
      ((125.0445479 -
        1934.1362891 * T +
        0.0020754 * T * T +
        (T * T * T) / 467441 -
        (T * T * T * T) / 60616000) %
        360 +
        360) %
      360;
    const omegaRad = omegaDeg * DEG2RAD;
    const cosOm = Math.cos(omegaRad);
    const sinOm = Math.sin(omegaRad);
    const incRad = 5.1453964 * DEG2RAD;
    const cosInc = Math.cos(incRad);
    const sinInc = Math.sin(incRad);

    const pts: { raDeg: number; decDeg: number }[] = [];
    for (let u = 0; u <= 360; u += 2) {
      const uRad = u * DEG2RAD;
      const cosU = Math.cos(uRad);
      const sinU = Math.sin(uRad);
      const xEc = cosOm * cosU - sinOm * sinU * cosInc;
      const yEc = sinOm * cosU + cosOm * sinU * cosInc;
      const zEc = sinU * sinInc;

      const xEq = xEc;
      const yEq = yEc * cosEps - zEc * sinEps;
      const zEq = yEc * sinEps + zEc * cosEps;
      const decDeg = Math.asin(Math.max(-1, Math.min(1, zEq))) * RAD2DEG;
      const raDeg = ((Math.atan2(yEq, xEq) * RAD2DEG) + 360) % 360;
      pts.push({ raDeg, decDeg });
    }
    drawProjectedCurve(ctx, pts, proj, true);
    ctx.restore();
  }

  // 5. Alt-Az Grid & Local Horizon Circle (progressive steps down to 0.5°)
  if (layers.showGridAltAz) {
    const azStep =
      view.fsz > 90
        ? 30
        : view.fsz > 35
        ? 15
        : view.fsz > 14
        ? 5
        : view.fsz > 6
        ? 2
        : view.fsz > 2.6
        ? 1
        : 0.5;
    const altStep =
      view.fsz > 90
        ? 15
        : view.fsz > 35
        ? 10
        : view.fsz > 14
        ? 5
        : view.fsz > 6
        ? 2
        : view.fsz > 2.6
        ? 1
        : 0.5;

    const hzViewRadius = Math.min(
      95,
      view.fsz * 0.62 * gridAspect + Math.max(azStep, altStep) * 2
    );
    const minAltBound = view.coordSystem === 'horizontal' ? (altStep <= 1 ? -85 : -60) : 0;
    const maxAltBound = altStep <= 1 ? 88 : 80;
    const altStartIdx = Math.ceil(
      Math.max(minAltBound, proj.alt0Deg - hzViewRadius) / altStep
    );
    const altEndIdx = Math.floor(
      Math.min(maxAltBound, proj.alt0Deg + hzViewRadius) / altStep
    );
    const useHzCull = hzViewRadius < 50 && Math.abs(proj.alt0Deg) + hzViewRadius < 82;

    ctx.save();
    ctx.strokeStyle = effGridAltAzStroke;
    ctx.lineWidth = gridLineWidth;
    ctx.fillStyle = effGridAltAzText;
    ctx.font = '10px "IBM Plex Mono", monospace';

    for (let idx = altStartIdx; idx <= altEndIdx; idx++) {
      const alt = Math.round(idx * altStep * 100) / 100;
      if (Math.abs(alt) < 1e-6) continue;
      if (view.coordSystem === 'equatorial' && alt < 0) continue;

      const isHalfDeg = altStep < 1 && !Number.isInteger(alt);
      if (isHalfDeg) {
        ctx.save();
        ctx.lineWidth = gridLineWidth * 0.8;
        ctx.globalAlpha = 0.72;
      }

      const pts: { raDeg: number; decDeg: number }[] = [];
      if (useHzCull && Math.abs(alt) < 82) {
        const azHalfSpan = Math.min(
          180,
          hzViewRadius / Math.max(0.14, Math.cos(alt * DEG2RAD)) + azStep * 1.5
        );
        if (azHalfSpan >= 175) {
          const aStep = Math.max(1, Math.min(4, view.fsz / 10));
          for (let az = 0; az <= 360; az += aStep) {
            pts.push(horizontalToEquatorial(alt, az, lstDeg, observer.lat));
          }
          drawProjectedCurve(ctx, pts, proj, true);
        } else {
          const aStart = proj.az0Deg - azHalfSpan;
          const aEnd = proj.az0Deg + azHalfSpan;
          const aStep = Math.max(0.2, Math.min(4, (azHalfSpan * 2) / 36));
          for (let az = aStart; az <= aEnd + aStep * 0.5; az += aStep) {
            const clamped = Math.min(aEnd, az);
            pts.push(
              horizontalToEquatorial(alt, ((clamped % 360) + 360) % 360, lstDeg, observer.lat)
            );
          }
          drawProjectedCurve(ctx, pts, proj, false);
        }
      } else {
        for (let az = 0; az <= 360; az += 4) {
          pts.push(horizontalToEquatorial(alt, az, lstDeg, observer.lat));
        }
        drawProjectedCurve(ctx, pts, proj, true);
      }

      if (isHalfDeg) ctx.restore();

      if (showGridLabels && (view.coordSystem === 'horizontal' || !layers.showGridEq)) {
        const lbl = findProjectedCurveXCrossing(pts, parallelLabelTargetX);
        if (lbl) {
          ctx.fillText(formatGridDeg(alt, true), lbl.x + 4, lbl.y - 3);
        }
      }
    }

    const hzAzimuths: number[] = [];
    if (useHzCull) {
      const maxAbsAlt = Math.min(82, Math.abs(proj.alt0Deg) + hzViewRadius);
      const azHalfSpan = Math.min(
        180,
        hzViewRadius / Math.max(0.14, Math.cos(maxAbsAlt * DEG2RAD)) + azStep * 2
      );
      const kStart = Math.floor((proj.az0Deg - azHalfSpan) / azStep);
      const kEnd = Math.ceil((proj.az0Deg + azHalfSpan) / azStep);
      const seenAz = new Set<number>();
      for (let k = kStart; k <= kEnd; k++) {
        const raw = Math.round(k * azStep * 100) / 100;
        const norm = Math.round((((raw % 360) + 360) % 360) * 100) / 100;
        const key = norm >= 360 ? 0 : norm;
        if (!seenAz.has(key)) {
          seenAz.add(key);
          hzAzimuths.push(key);
        }
      }
    } else {
      const count = Math.round(360 / azStep);
      for (let k = 0; k < count; k++) {
        hzAzimuths.push(Math.round(k * azStep * 100) / 100);
      }
    }

    const merAltMin = useHzCull
      ? Math.max(minAltBound, proj.alt0Deg - hzViewRadius)
      : view.coordSystem === 'horizontal'
      ? -60
      : 0;
    const merAltMax = useHzCull ? Math.min(88, proj.alt0Deg + hzViewRadius) : 86;
    const merAltSample = useHzCull ? Math.max(0.2, Math.min(4, (merAltMax - merAltMin) / 36)) : 4;

    for (const az of hzAzimuths) {
      const isHalfDeg = azStep < 1 && !Number.isInteger(az);
      if (isHalfDeg) {
        ctx.save();
        ctx.lineWidth = gridLineWidth * 0.8;
        ctx.globalAlpha = 0.72;
      }

      const pts: { raDeg: number; decDeg: number }[] = [];
      for (let alt = merAltMin; alt <= merAltMax + merAltSample * 0.5; alt += merAltSample) {
        pts.push(horizontalToEquatorial(Math.min(merAltMax, alt), az, lstDeg, observer.lat));
      }
      drawProjectedCurve(ctx, pts, proj, false);

      if (isHalfDeg) ctx.restore();

      if (showGridLabels && (view.coordSystem === 'horizontal' || !layers.showGridEq)) {
        const lbl = findProjectedCurveYCrossing(pts, meridianLabelTargetY);
        if (lbl) {
          ctx.fillText(formatGridDeg(az, false), lbl.x + 4, lbl.y - 3);
        }
      }
    }
    ctx.restore();
  }

  if (layers.showHorizon) {
    ctx.save();
    ctx.strokeStyle = palette.horizonStroke;
    ctx.lineWidth = 1.65;
    const horizonPts: { raDeg: number; decDeg: number }[] = [];
    for (let az = 0; az <= 360; az += 3) {
      horizonPts.push(horizontalToEquatorial(0, az, lstDeg, observer.lat));
    }
    drawProjectedCurve(ctx, horizonPts, proj, true);
    ctx.restore();
  }

  // 5.2. Visual Minimum Altitude Cutoff Ring when Altitude Filter is Active
  if (altFilterActive) {
    ctx.save();
    ctx.strokeStyle = palette.minAltStroke;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 4]);
    const minAltPts: { raDeg: number; decDeg: number }[] = [];
    for (let az = 0; az <= 360; az += 3) {
      minAltPts.push(horizontalToEquatorial(observer.minAltitudeDeg, az, lstDeg, observer.lat));
    }
    drawProjectedCurve(ctx, minAltPts, proj, true);
    ctx.setLineDash([]);

    const lblEq = horizontalToEquatorial(observer.minAltitudeDeg, proj.az0Deg, lstDeg, observer.lat);
    const lblPt = projectStereographic(lblEq.raDeg, lblEq.decDeg, proj, 0);
    if (lblPt) {
      ctx.font = '600 10.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = palette.minAltText;
      ctx.fillText(
        `${nameLang === 'en' ? 'Min Alt' : '최소고도'} ${observer.minAltitudeDeg}°`,
        lblPt.x + 6,
        lblPt.y - 6
      );
    }
    ctx.restore();
  }

  // 5.4. Independent Rendering Layer: Classical Constellation Art Projection (clipped inside IAU boundaries)
  const artLayerActive =
    layers.showConstellationArt ?? layers.constellationProjectionMode === 'classical';
  if (artLayerActive && catalogs.constellations.length > 0) {
    renderClassicalConstellationArtLayer(
      ctx,
      width,
      height,
      view.fsz,
      theme,
      Math.max(0.05, Math.min(1.0, layers.constellationArtOpacity ?? 0.45)),
      catalogs.constellations,
      catalogs.constellationBoundaries,
      proj,
      layers.constellationArtScope ?? 'all'
    );
  }

  // 5.5. IAU Constellation Boundaries (782 polylines)
  if (layers.showConstellationBoundaries && catalogs.constellationBoundaries.length > 0) {
    ctx.save();
    ctx.globalAlpha = Math.max(
      0.05,
      Math.min(1, layers.constellationBoundaryOpacity ?? layers.constellationLineOpacity ?? 0.35)
    );
    ctx.strokeStyle = palette.constellationBoundary;
    ctx.lineWidth = 0.85;
    ctx.setLineDash([4, 4]);
    for (let i = 0; i < catalogs.constellationBoundaries.length; i++) {
      drawProjectedTupleCurve(ctx, catalogs.constellationBoundaries[i], proj);
    }
    ctx.restore();
  }

  // 6. All 88 IAU Constellation Stick Figures (Modern IAU vs Traditional Classical) & Names
  if (layers.showConstellationLines) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, layers.constellationLineOpacity ?? 0.35));
    const customConstLineColor =
      theme !== 'red' &&
      layers.constellationLineColor &&
      /^#[0-9A-Fa-f]{6}$/.test(layers.constellationLineColor.trim())
        ? layers.constellationLineColor.trim()
        : '';
    ctx.strokeStyle = customConstLineColor || palette.constellationLine;
    ctx.lineWidth = view.fsz > 80 ? 1.0 : 1.25;
    const useTraditional = layers.constellationLineStyle === 'traditional';

    for (const con of catalogs.constellations) {
      const activeLines =
        useTraditional && con.traditionalLines && con.traditionalLines.length > 0
          ? con.traditionalLines
          : con.lines;

      for (const [ra1, dec1, ra2, dec2] of activeLines) {
        // True 3D unit-sphere great-circle interpolation so every stick figure is ruler-straight
        // in Gnomonic mode (FOV <= 70°) and an accurate geodesic arc in ultra-wide Stereographic mode.
        const a1 = ra1 * DEG2RAD;
        const d1 = dec1 * DEG2RAD;
        const a2 = ra2 * DEG2RAD;
        const d2 = dec2 * DEG2RAD;
        const c1 = Math.cos(d1);
        const c2 = Math.cos(d2);
        const x1 = c1 * Math.cos(a1);
        const y1 = c1 * Math.sin(a1);
        const z1 = Math.sin(d1);
        const x2 = c2 * Math.cos(a2);
        const y2 = c2 * Math.sin(a2);
        const z2 = Math.sin(d2);
        const steps = proj.projection === 'equirectangular' ? 12 : 6;
        const pts: { raDeg: number; decDeg: number }[] = [];
        for (let t = 0; t <= steps; t++) {
          const f = t / steps;
          const vx = x1 + (x2 - x1) * f;
          const vy = y1 + (y2 - y1) * f;
          const vz = z1 + (z2 - z1) * f;
          const len = Math.hypot(vx, vy, vz);
          if (len < 1e-9) continue;
          const ra = ((Math.atan2(vy, vx) * RAD2DEG) % 360 + 360) % 360;
          const dec = Math.asin(Math.max(-1, Math.min(1, vz / len))) * RAD2DEG;
          pts.push({ raDeg: ra, decDeg: dec });
        }
        drawProjectedCurve(ctx, pts, proj, false);
      }
    }
    ctx.restore();
  }

  if (layers.showConstellationNames) {
    const conNameStyle = layers.constellationNameStyle ?? 'name_abbr';
    ctx.save();
    ctx.globalAlpha = Math.max(
      0.05,
      Math.min(1, layers.constellationNameOpacity ?? layers.constellationLineOpacity ?? 0.35)
    );
    const customConstellationNameColor =
      theme !== 'red' &&
      layers.constellationNameColor &&
      /^#[0-9A-Fa-f]{6}$/.test(layers.constellationNameColor.trim())
        ? layers.constellationNameColor.trim()
        : '';
    ctx.fillStyle = customConstellationNameColor || palette.constellationName;
    ctx.font =
      view.fsz > 90
        ? '600 10px "IBM Plex Sans", "Noto Sans KR", sans-serif'
        : '600 12px "IBM Plex Sans", "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    for (const con of catalogs.constellations) {
      const pt = projectStereographic(con.ra, con.dec, proj, 0);
      if (!pt) continue;
      const text =
        conNameStyle === 'abbr' || view.fsz > 125
          ? con.abbr.toUpperCase()
          : formatConstellationDisplayName(con, nameLang, conNameStyle === 'name_abbr', conNameStyle);
      ctx.fillText(text, Math.round(pt.x), Math.round(pt.y));
    }
    ctx.restore();
  }

  const placer = new LabelPlacer();
  const targets: ScreenTarget[] = [];
  const labelPriorityCtx: DynamicLabelPriorityContext = {
    fovDeg: view.fsz,
    width,
    height,
    starDensityPct: layers.starLabelDensityPct ?? 25,
    dsoDensityPct: layers.dsoSymbolDensityPct ?? layers.dsoLabelDensityPct ?? 30,
    selectedKind:
      selected?.kind === 'star' ||
      selected?.kind === 'dso' ||
      selected?.kind === 'double'
        ? selected.kind
        : selected?.kind === 'planet'
        ? 'solar'
        : null,
    opticsActive: Boolean(optics.showEyepiece || optics.showFinder7x50 || optics.showSensorBox),
  };
  type LabelCandidate = {
    priority: number;
    x: number;
    y: number;
    radius: number;
    text: string;
    color: string;
    font: string;
    alpha?: number;
    placementMode?: 'default' | 'horizontalSides';
    kind?: LabelCategory;
    mag?: number;
    isLandmark?: boolean;
    isImportant?: boolean;
    preferSide?: LabelPreferSide;
    ignoreCircularObstacles?: boolean;
  };
  const labelCandidates: LabelCandidate[] = [];
  const occludingBodyDiscs: Array<{ id: string; x: number; y: number; r: number }> = [];

  // 7. Deep Sky Objects (Messier + Caldwell + OpenNGC NGC/IC + Barnard/LDN Dark Nebulae)
  const dsoMagCutoff = getDsoLimitingMagnitude(view.fsz, layers.dsoMagOffset);
  const showKnownMessier = Boolean(layers.showMessierCatalog);
  const showKnownCaldwell = Boolean(layers.showCaldwellCatalog);
  const showKnownNgcIc = Boolean(layers.showNgcIcCatalog);
  const renderAnyDso = layers.showDso || showKnownMessier || showKnownCaldwell || showKnownNgcIc;
  const isMessierId = isMessierIdCached;
  let visibleDsoCount = 0;
  if (renderAnyDso) {
    interface PendingDso {
      dso: DeepSkyObject;
      pt: { x: number; y: number };
      belowMinAlt: boolean;
      isSelected: boolean;
      isOnScreen: boolean;
      isKnownForced: boolean;
      labelPrefix?: string;
      extMag: number;
    }

    const normDsoId = normDsoIdCached;
    const selectedDsoKeys = new Set<string>();
    if (selected?.kind === 'dso') {
      const k1 = normDsoId(selected.data.id);
      const k2 = normDsoId(selected.data.altId);
      if (k1) selectedDsoKeys.add(k1);
      if (k2) selectedDsoKeys.add(k2);
    }

    const caldwellByNormKey = new Map<string, (typeof catalogs.caldwell)[number]>();
    for (const c of catalogs.caldwell) {
      caldwellByNormKey.set(normDsoId(c.id), c);
      caldwellByNormKey.set(normDsoId(c.caldwellId), c);
    }

    const pendingDsos: PendingDso[] = [];
    const seenDsoKeys = new Set<string>();

    const checkSelectedDso = (dso: DeepSkyObject) =>
      selected?.kind === 'dso' &&
      (selectedDsoKeys.has(normDsoId(dso.id)) ||
        (dso.altId ? selectedDsoKeys.has(normDsoId(dso.altId)) : false) ||
        (Math.abs(dso.dec - selected.data.dec) < 0.03 &&
          angularDistanceDeg(dso.ra, dso.dec, selected.data.ra, selected.data.dec) < 0.03));

    const markSeenDso = (dso: DeepSkyObject, extraKey?: string) => {
      const k1 = normDsoId(dso.id);
      if (k1) seenDsoKeys.add(k1);
      if (dso.altId) seenDsoKeys.add(normDsoId(dso.altId));
      if (extraKey) seenDsoKeys.add(normDsoId(extraKey));
    };

    const isSeenDso = (dso: DeepSkyObject, extraKey?: string) => {
      const k1 = normDsoId(dso.id);
      if (k1 && seenDsoKeys.has(k1)) return true;
      if (dso.altId && seenDsoKeys.has(normDsoId(dso.altId))) return true;
      if (extraKey && seenDsoKeys.has(normDsoId(extraKey))) return true;
      return false;
    };

    const pushPendingDso = (
      dso: DeepSkyObject,
      isSelected: boolean,
      isKnownForced: boolean,
      labelPrefix?: string,
      extraSeenKey?: string
    ) => {
      // A large object (M31, M42, Veil…) reaches into the view while its centre is outside:
      // keep it (and let it take part in the density ranking) while its outline can show.
      const reachPx = Math.min(Math.max(width, height) * 1.5, Math.max(6, (dso.majAx / 60) * pxPerDeg * 0.5));
      const pt = projectStereographic(dso.ra, dso.dec, proj, Math.max(40, reachPx));
      if (!pt) return;

      let belowMinAlt = false;
      let extMag = 0;
      if (altFilterActive || extActive) {
        const altDeg = computeAltitudeDegFast(
          dso.ra,
          dso.dec,
          lstDeg,
          sinObsLat,
          cosObsLat
        );
        if (altFilterActive) {
          belowMinAlt = altDeg < observer.minAltitudeDeg;
          if (belowMinAlt && !observer.highlightAboveMinAlt && !isSelected) {
            return;
          }
        }
        if (extActive) {
          extMag = computeAtmosphericExtinctionMag(altDeg, extK);
        }
      }
      const bortleDsoPen = bortleActive ? computeBortleDsoMagPenalty(bortleClass, dso.type) : 0;
      const skyDsoPen = Math.max(bortleDsoPen, twilightMagPenalty * 0.85);
      if (!isSelected && !isKnownForced && dso.mag + extMag + skyDsoPen > dsoMagCutoff) {
        return;
      }

      markSeenDso(dso, extraSeenKey);
      const isOnScreen = pt.x >= 0 && pt.x <= width && pt.y >= 0 && pt.y <= height;
      const reachesView =
        isOnScreen ||
        (pt.x >= -reachPx && pt.x <= width + reachPx && pt.y >= -reachPx && pt.y <= height + reachPx);
      const entry: PendingDso = {
        dso,
        pt,
        belowMinAlt,
        isSelected,
        isOnScreen,
        isKnownForced,
        labelPrefix,
        extMag,
      };
      pendingDsos.push(entry);
    };

    // 7a. Standard Deep Sky Objects (unified symbol + name label)
    if (layers.showDso) {
      const dsoLists: DeepSkyObject[][] = [catalogs.dsosBright];
      if ((view.fsz <= 45 || dsoMagCutoff > 10.5) && catalogs.dsosDeep.length > 0) {
        dsoLists.push(catalogs.dsosDeep);
      }
      if (layers.dsoCategories.DARK && catalogs.darkNebulae.length > 0 && view.fsz <= 70) {
        dsoLists.push(catalogs.darkNebulae);
      }
      // Extra catalogs (Sharpless, LDN/LBN, vdB, RCW, Collinder, Melotte, Abell, PN, SNR …)
      if (catalogs.dsosExtra.length > 0 && (view.fsz <= 60 || dsoMagCutoff > 10.0)) {
        dsoLists.push(catalogs.dsosExtra);
      }
      // Faint PGC/UGC/ESO-only galaxies once the DSO limit reaches them
      if (catalogs.dsosGalaxies.length > 0 && dsoMagCutoff > 13.5 && layers.dsoCategories.GX) {
        dsoLists.push(catalogs.dsosGalaxies);
      }

      // Cheap angular pre-cull (one dot product) before the full projection; objects larger
      // than 4° are always passed on (their outline can reach in from far outside).
      const c0Ra = view.ra * 15 * DEG2RAD;
      const c0Dec = view.dec * DEG2RAD;
      const c0x = Math.cos(c0Dec) * Math.cos(c0Ra);
      const c0y = Math.cos(c0Dec) * Math.sin(c0Ra);
      const c0z = Math.sin(c0Dec);
      const cosCull = Math.cos(Math.min(180, viewRadiusDeg + 2.5) * DEG2RAD);

      for (const list of dsoLists) {
        const vecs = list.length > 2000 ? getCachedUnitVectors(list) : null;
        for (let i = 0; i < list.length; i++) {
          const dso = list[i];
          if (
            vecs &&
            dso.majAx < 240 &&
            vecs[i * 3] * c0x + vecs[i * 3 + 1] * c0y + vecs[i * 3 + 2] * c0z < cosCull
          ) {
            // still honour the sorted-magnitude early exit below
            if (dso.mag > dsoMagCutoff && list !== catalogs.dsosBright) break;
            continue;
          }
          const isMessier = isMessierId(dso.id);
          const caldwellMatch =
            caldwellByNormKey.get(normDsoId(dso.id)) ??
            (dso.altId ? caldwellByNormKey.get(normDsoId(dso.altId)) : undefined);
          const isKnownNgcIc = !isMessier && isKnownNgcIcId(dso.id, dso.altId);
          const isKnownForced =
            (showKnownMessier && isMessier) ||
            (showKnownCaldwell && Boolean(caldwellMatch)) ||
            (showKnownNgcIc && isKnownNgcIc);
          const isSelected = checkSelectedDso(dso);

          if (!isKnownForced) {
            if (dso.mag > dsoMagCutoff && !isSelected) {
              // Every list except the bright one (where known Messier/Caldwell/NGC-IC objects are
              // forced regardless of magnitude) is sorted by magnitude: stop at the cutoff.
              if (list !== catalogs.dsosBright) break;
              continue;
            }
            if (!layers.dsoCategories[dso.type]) continue;
            if (!matchesCatalogFilter(dso, layers.catalogFilter)) continue;
          }
          if (isSeenDso(dso, caldwellMatch?.caldwellId)) continue;

          pushPendingDso(
            showKnownNgcIc && isKnownNgcIc ? enrichKnownNgcIcDso(dso) : dso,
            isSelected,
            isKnownForced,
            showKnownCaldwell && caldwellMatch ? caldwellMatch.caldwellId : undefined,
            caldwellMatch?.caldwellId
          );
        }
      }
    }

    // 7b. Known DSO Override: Messier Catalog (M1–M110) — strictly M1–M110 only
    if (showKnownMessier) {
      const messierSource = catalogs.dsosBright;
      for (let i = 0; i < messierSource.length; i++) {
        const dso = messierSource[i];
        if (!isMessierId(dso.id)) continue;
        if (isSeenDso(dso)) continue;
        pushPendingDso(dso, checkSelectedDso(dso), true);
      }
    }

    // 7c. Known DSO Override: Caldwell Catalog (C1–C109) — visible even when showDso is OFF
    if (showKnownCaldwell) {
      for (let i = 0; i < catalogs.caldwell.length; i++) {
        const c = catalogs.caldwell[i];
        if (isSeenDso(c, c.caldwellId)) continue;
        pushPendingDso(c, checkSelectedDso(c), true, c.caldwellId, c.caldwellId);
      }
    }

    // 7d. Known DSO Override: Curated famous, bright, easy-to-observe NGC/IC showpieces
    if (showKnownNgcIc) {
      const brightSource = catalogs.dsosBright;
      for (let i = 0; i < brightSource.length; i++) {
        const dso = brightSource[i];
        if (isMessierId(dso.id)) continue;
        if (!isKnownNgcIcId(dso.id, dso.altId)) continue;
        const calMatch =
          caldwellByNormKey.get(normDsoId(dso.id)) ??
          (dso.altId ? caldwellByNormKey.get(normDsoId(dso.altId)) : undefined);
        if (isSeenDso(dso, calMatch?.caldwellId)) continue;
        pushPendingDso(
          enrichKnownNgcIcDso(dso),
          checkSelectedDso(dso),
          true,
          undefined,
          calMatch?.caldwellId
        );
      }
      // Include famous bright NGC/IC entries stored in caldwell.json (e.g. NGC 2244, NGC 2362)
      // under their NGC/IC designation when Caldwell itself is not enabled.
      for (let i = 0; i < catalogs.caldwell.length; i++) {
        const c = catalogs.caldwell[i];
        if (!isKnownNgcIcId(c.id, c.altId)) continue;
        if (isSeenDso(c, c.caldwellId)) continue;
        pushPendingDso(
          enrichKnownNgcIcDso(c),
          checkSelectedDso(c),
          true,
          undefined,
          c.caldwellId
        );
      }
    }

    // 7e. Ensure a currently selected DSO (Messier, Caldwell, or faint NGC/IC beyond dsoMagCutoff)
    // is never dropped by magnitude cutoffs or early loop breaks.
    if (selected?.kind === 'dso') {
      const selDso = selected.data;
      const selCalMatch =
        caldwellByNormKey.get(normDsoId(selDso.id)) ??
        (selDso.altId ? caldwellByNormKey.get(normDsoId(selDso.altId)) : undefined);
      if (!isSeenDso(selDso, selCalMatch?.caldwellId)) {
        const selIsKnownForced =
          (showKnownMessier && isMessierId(selDso.id)) ||
          (showKnownCaldwell && Boolean(selCalMatch)) ||
          (showKnownNgcIc && !isMessierId(selDso.id) && isKnownNgcIcId(selDso.id, selDso.altId));
        pushPendingDso(
          selDso,
          true,
          selIsKnownForced,
          showKnownCaldwell && selCalMatch ? selCalMatch.caldwellId : undefined,
          selCalMatch?.caldwellId
        );
      }
    }

    const symPct = Math.max(0, Math.min(100, layers.dsoSymbolDensityPct ?? 100));
    const dsoAreaScale = Math.max(0.3, Math.min(2.2, (width * height) / 1_240_000));
    const dsoSatMag = Math.min(
      dsoMagCutoff,
      17.6 - 4.1 * Math.log10(Math.max(0.15, view.fsz)) + Math.log10(dsoAreaScale) / 0.4
    );
    const dsoT = symPct / 100;
    const dsoCurve = 0.22 * dsoT + 0.33 * dsoT * dsoT + 0.45 * dsoT * dsoT * dsoT;
    const dsoSymbolMagCutoff =
      symPct <= 0
        ? -99
        : symPct >= 100
        ? Infinity
        : dsoSatMag + Math.log10(Math.max(1e-4, dsoCurve)) / 0.4;

    const allowedSymbolSet = new Set<PendingDso>();
    if (layers.showDso) {
      for (const entry of pendingDsos) {
        if (entry.isKnownForced || entry.isSelected || entry.dso.mag <= dsoSymbolMagCutoff) {
          allowedSymbolSet.add(entry);
        }
      }
    } else {
      // General DSO symbols are OFF: only known catalogs (Messier / Caldwell / Known NGC·IC) and selected DSO draw symbols
      for (const entry of pendingDsos) {
        if (entry.isKnownForced || entry.isSelected) allowedSymbolSet.add(entry);
      }
    }

    const onScreenDsoItems: {
      mag: number;
      isSelected: boolean;
      isKnownForced: boolean;
      candidate: LabelCandidate;
    }[] = [];

    const dsoSymbolOpacity = Math.max(0.05, Math.min(1, layers.dsoSymbolOpacity ?? 1));
    const dsoLabelOpacity = dsoSymbolOpacity;
    const messierLabelOpacity = Math.max(
      0.05,
      Math.min(1, layers.messierLabelOpacity ?? dsoLabelOpacity)
    );
    const caldwellLabelOpacity = Math.max(
      0.05,
      Math.min(1, layers.caldwellLabelOpacity ?? dsoLabelOpacity)
    );
    const ngcIcLabelOpacity = Math.max(
      0.05,
      Math.min(1, layers.ngcIcLabelOpacity ?? dsoLabelOpacity)
    );
    const hexColorRe = /^#[0-9A-Fa-f]{6}$/;
    const dsoCustomColor =
      theme !== 'red' && layers.dsoColor && hexColorRe.test(layers.dsoColor) ? layers.dsoColor : '';
    const messierCustomColor =
      theme !== 'red' && layers.messierColor && hexColorRe.test(layers.messierColor) ? layers.messierColor : '';
    const caldwellCustomColor =
      theme !== 'red' && layers.caldwellColor && hexColorRe.test(layers.caldwellColor) ? layers.caldwellColor : '';
    const ngcIcCustomColor =
      theme !== 'red' && layers.ngcIcColor && hexColorRe.test(layers.ngcIcColor) ? layers.ngcIcColor : '';

    for (const entry of pendingDsos) {
      const { dso, pt, belowMinAlt, isSelected, isOnScreen, isKnownForced, labelPrefix, extMag } =
        entry;
      const inSymbolSet = allowedSymbolSet.has(entry);
      const canShowLabel =
        (layers.showDso && inSymbolSet) ||
        isKnownForced ||
        isSelected;
      if (!inSymbolSet && !canShowLabel) continue;
      const isDsoMessier = isMessierId(dso.id);
      const isDsoCaldwell = Boolean(labelPrefix?.toUpperCase().startsWith('C'));
      const isDsoKnownNgcIc =
        !isDsoMessier && !isDsoCaldwell && isKnownNgcIcId(dso.id, dso.altId);
      const knownColorOverride =
        showKnownMessier && isDsoMessier && messierCustomColor
          ? messierCustomColor
          : showKnownCaldwell && isDsoCaldwell && caldwellCustomColor
          ? caldwellCustomColor
          : showKnownNgcIc && isDsoKnownNgcIc && ngcIcCustomColor
          ? ngcIcCustomColor
          : '';
      const dsoExtScale =
        extActive && !isSelected && extMag > 0.05
          ? Math.max(0.14, Math.pow(10, -0.28 * extMag))
          : 1.0;
      // Keep DSO symbol & label opacity faithful to the user's slider setting instead of washing them out with Bortle/twilight dimming
      // Messier / Caldwell / Known NGC-IC rows have their own 진하기 slider: it drives both the symbol and
      // the label of that catalog (their symbols show even while general DSO symbols are off,
      // when the DSO symbol slider is disabled).
      const baseItemLabelOpacity =
        showKnownMessier && isDsoMessier
          ? messierLabelOpacity
          : showKnownCaldwell && isDsoCaldwell
          ? caldwellLabelOpacity
          : showKnownNgcIc && isDsoKnownNgcIc
          ? ngcIcLabelOpacity
          : dsoLabelOpacity;
      const baseItemSymbolOpacity =
        (showKnownMessier && isDsoMessier) ||
        (showKnownCaldwell && isDsoCaldwell) ||
        (showKnownNgcIc && isDsoKnownNgcIc)
          ? baseItemLabelOpacity
          : dsoSymbolOpacity;
      const effDsoSymbolOpacity = Math.max(
        0.05,
        baseItemSymbolOpacity * (0.82 + 0.18 * dsoExtScale)
      );
      const effDsoLabelOpacity = Math.max(
        0.05,
        baseItemLabelOpacity * (0.82 + 0.18 * dsoExtScale)
      );

      if (isOnScreen) visibleDsoCount++;
      const hideDsoSymbol = Boolean(layers.hideDsoSymbols) || isSensorPhoto || !inSymbolSet;
      let symR = hideDsoSymbol ? 6 : 10;

      if (!hideDsoSymbol) {
        const symColor =
          knownColorOverride ||
          dsoCustomColor ||
          (dso.type === 'DARK'
            ? palette.darkNebulaStroke
            : palette.dsoColor[dso.type] || palette.dsoLabel);
        symR = drawDsoSymbol(
          ctx,
          dso,
          pt.x,
          pt.y,
          pxPerDeg,
          symColor,
          palette,
          proj,
          belowMinAlt,
          effDsoSymbolOpacity
        );
        if (dso.mag < 11.5 && dso.type !== 'DARK' && !belowMinAlt) {
          // Only the core: a large outline symbol (M31, M42 zoomed in) is hollow, and blocking
          // its full radius hid its own label (placed ~24 px out) and every label inside it.
          placer.registerObstacle(pt.x, pt.y, Math.min(symR, 18));
        }
      }

      targets.push({
        kind: 'dso',
        id: dso.id,
        x: pt.x,
        y: pt.y,
        radius: Math.max(9, Math.min(28, symR + 3)),
        mag: dso.mag,
        item: { kind: 'dso', data: dso },
      });

      if (canShowLabel && !belowMinAlt && isOnScreen) {
        const dsoNameStyle = layers.dsoNameStyle ?? 'code_name';
        const showCommon =
          dsoNameStyle === 'name' ||
          (view.fsz < 52 && Boolean(dso.koName || dso.name));
        const primaryCode = labelPrefix && labelPrefix !== dso.id ? labelPrefix : dso.id;
        const text = formatDsoChartLabel(
          primaryCode,
          dso.koName,
          dso.name,
          nameLang,
          showCommon,
          dsoNameStyle,
          dso.type
        );
        const effDsoMag = dso.mag + extMag;
        const isDsoHovered = hoveredId === dso.id || (Boolean(dso.altId) && hoveredId === dso.altId);
        const inDsoSession =
          sessionIds.has(dso.id) || (Boolean(dso.altId) && sessionIds.has(dso.altId!));
        const hasDsoCommonName = Boolean(dso.koName || dso.name);
        const dsoPriority = computeDsoLabelPriority(
          {
            mag: effDsoMag,
            x: pt.x,
            y: pt.y,
            symRadiusPx: symR,
            dsoType: dso.type,
            isSelected,
            isHovered: isDsoHovered,
            inSession: inDsoSession,
            isKnownForced,
            isMessier: isDsoMessier,
            isCaldwell: isDsoCaldwell,
            hasCommonName: hasDsoCommonName,
          },
          labelPriorityCtx
        );
        onScreenDsoItems.push({
          mag: effDsoMag,
          isSelected: isSelected || isDsoHovered || inDsoSession,
          isKnownForced,
          candidate: {
            priority: dsoPriority,
            x: pt.x,
            y: pt.y,
            radius: Math.min(24, symR),
            text,
            color:
              knownColorOverride ||
              dsoCustomColor ||
              (dso.type === 'DARK' ? palette.darkNebulaStroke : palette.dsoLabel),
            font:
              isSelected || isDsoHovered || inDsoSession || isKnownForced
                ? '600 10.5px "IBM Plex Mono", monospace'
                : '500 10.5px "IBM Plex Mono", monospace',
            alpha: isSensorPhoto ? 1 : effDsoLabelOpacity,
            placementMode: 'horizontalSides',
            kind: 'dso',
            mag: effDsoMag,
            isLandmark: isDsoMessier || isDsoCaldwell || (showKnownNgcIc && isDsoKnownNgcIc) || hasDsoCommonName,
            isImportant:
              isSelected || isDsoHovered || inDsoSession || isKnownForced || isDsoMessier || symR >= 14,
          },
        });
      }
    }

    if (onScreenDsoItems.length > 0) {
      const generalItems = onScreenDsoItems.filter((it) => !it.isKnownForced);
      const knownItems = onScreenDsoItems.filter((it) => it.isKnownForced);

      if (layers.showDso && generalItems.length > 0) {
        generalItems.sort((a, b) => a.mag - b.mag);
        const maxDsoCandidates = Math.min(generalItems.length, 1200);
        for (let i = 0; i < generalItems.length; i++) {
          const item = generalItems[i];
          if (i < maxDsoCandidates || item.isSelected) {
            labelCandidates.push(item.candidate);
          }
        }
      } else if (!layers.showDso) {
        // DSO off: the selected DSO still gets its name.
        for (const item of generalItems) {
          if (item.isSelected) labelCandidates.push(item.candidate);
        }
      }

      // Known catalogs (Messier / Caldwell) always display all labels regardless of general DSO label toggle or density
      if (knownItems.length > 0) {
        knownItems.sort((a, b) => a.mag - b.mag);
        for (let i = 0; i < knownItems.length; i++) {
          labelCandidates.push(knownItems[i].candidate);
        }
      }
    }
  }

  // 8. Stars (Pogson's Ratio Logarithmic Scale + Faintest-to-Brightest Halo Separation)
  // Seamless Gaia DR3 + Hipparcos Ultra blending (never leaves empty edges outside Gaia patch!)
  const drawableStars: DrawableStar[] = [];
  const gaiaPatch = catalogs.gaiaPatch;
  const gaiaActive =
    layers.enableGaiaLive &&
    view.fsz <= GAIA_LIVE_MAX_FSZ &&
    magLimit > 8.3 &&
    catalogs.gaiaStars.length > 0 &&
    gaiaPatch !== null;

  const isInsideGaiaPatch = (raDeg: number, decDeg: number, starMag: number): boolean => {
    if (!gaiaActive || !gaiaPatch) return false;
    if (gaiaPatch.tiles && gaiaPatch.tiles.length > 0) {
      const normRa = ((raDeg % 360) + 360) % 360;
      for (let i = 0; i < gaiaPatch.tiles.length; i++) {
        const t = gaiaPatch.tiles[i];
        if (
          normRa >= t.raMin &&
          normRa < t.raMax &&
          decDeg >= t.decMin &&
          decDeg <= t.decMax
        ) {
          return starMag <= t.effectiveMaxMag + 0.05;
        }
      }
      return false;
    }
    const margin = Math.min(0.03, gaiaPatch.radius * 0.05);
    if (
      angularDistanceDeg(raDeg, decDeg, gaiaPatch.centerRa, gaiaPatch.centerDec) >
      gaiaPatch.radius - margin
    ) {
      return false;
    }
    return starMag <= (gaiaPatch.effectiveMaxMag ?? 20.5) + 0.05;
  };

  const evalStarAltitude = (
    raDeg: number,
    decDeg: number,
    isSelected: boolean,
    starMag?: number
  ): { skip: boolean; dimmed: boolean; extMag: number } => {
    if (!altFilterActive && !extActive) return { skip: false, dimmed: false, extMag: 0 };
    const altDeg = computeAltitudeDegFast(raDeg, decDeg, lstDeg, sinObsLat, cosObsLat);
    let dimmed = false;
    if (altFilterActive && altDeg < observer.minAltitudeDeg) {
      if (!observer.highlightAboveMinAlt && !isSelected) {
        return { skip: true, dimmed: false, extMag: 0 };
      }
      dimmed = true;
    }
    let extMag = 0;
    if (extActive) {
      extMag = computeAtmosphericExtinctionMag(altDeg, extK);
      if (starMag !== undefined && !isSelected && starMag + extMag > magLimit + 0.35) {
        return { skip: true, dimmed, extMag };
      }
    }
    return { skip: false, dimmed, extMag };
  };

  const hasLocalStarPacks = catalogs.localStarCount > 0 && catalogs.localStarTiles.size > 0;
  const localCoversMag =
    hasLocalStarPacks && catalogs.localContinuousMaxMag >= magLimit - 0.05;

  // 8a. Optional procedural ultra-faint fill ONLY when neither Gaia live nor local downloaded packs cover the region
  if (layers.showFieldStars && !gaiaActive && !localCoversMag && view.fsz <= 12 && magLimit > 10.2) {
    const halfSpan = Math.min(25, viewRadiusDeg + 0.3);
    const decMin = Math.max(-85, view.dec - halfSpan);
    const decMax = Math.min(85, view.dec + halfSpan);
    const cosCenter = Math.max(0.2, Math.cos(view.dec * DEG2RAD));
    const raHalfSpan = Math.min(180, halfSpan / cosCenter);
    const raCenterDeg = view.ra * 15;
    const fieldStars = getFieldStarsInBounds(
      raCenterDeg - raHalfSpan,
      raCenterDeg + raHalfSpan,
      decMin,
      decMax,
      Math.min(13.2, magLimit)
    );

    for (let i = 0; i < fieldStars.length; i++) {
      const star = fieldStars[i];
      if (star.mag <= 10.2) continue;
      if (hasLocalStarPacks && isMagCoveredByLocalCatalog(star.mag)) continue;
      const pt = projectStereographic(star.ra, star.dec, proj, 10);
      if (!pt) continue;
      const altCheck = evalStarAltitude(star.ra, star.dec, false, star.mag);
      if (altCheck.skip) continue;
      drawableStars.push({
        star,
        x: pt.x,
        y: pt.y,
        radius: getStarRadiusPogson(star.mag + altCheck.extMag, magLimit, view.fsz),
        isBright: false,
        isSelected: false,
        dimmed: altCheck.dimmed,
        extMag: altCheck.extMag,
      });
    }
  }

  // 8b. Live ESA Gaia DR3 faint stars (supplemental layer: renders only stars NOT already in downloaded local catalogs)
  if (gaiaActive) {
    const gList = catalogs.gaiaStars;
    for (let i = 0; i < gList.length; i++) {
      const star = gList[i];
      if (star.mag > magLimit) continue;
      if (hasLocalStarPacks && isMagCoveredByLocalCatalog(star.mag)) continue;
      const pt = projectStereographic(star.ra, star.dec, proj, 10);
      if (!pt) continue;
      const isSelected = selected?.kind === 'star' && selected.data.id === star.id;
      const altCheck = evalStarAltitude(star.ra, star.dec, isSelected, star.mag);
      if (altCheck.skip) continue;
      const r = Math.max(0.78, getStarRadiusPogson(star.mag + altCheck.extMag, magLimit, view.fsz));
      drawableStars.push({
        star,
        x: pt.x,
        y: pt.y,
        radius: r,
        isBright: false,
        isSelected,
        dimmed: altCheck.dimmed,
        extMag: altCheck.extMag,
      });
    }
  }

  // 8b-local. Locally Downloaded Tiered Star Catalog Packs (treated as primary built-in stars)
  // Dense 648-cell spatial array + integer selection check + lazy Star/BigInt materialization for 60fps
  if (magLimit > 8.0 && hasLocalStarPacks) {
    const localCells = getVisibleLocalStarCells(view.ra, view.dec, view.fsz, viewRadiusDeg + 0.5);
    const maxLocalDrawable = view.fsz > 30 ? 22000 : 32000;
    const [selLocalHi, selLocalLo] =
      selected?.kind === 'star' ? parseStarNumericId(selected.data) : [-1, -1];

    // Per cell: first star fainter than 8.0m (brighter ones come from the built-in Hipparcos
    // layers). If the frame holds more stars than the budget, lower the magnitude limit for
    // ALL cells together (binary search on the sorted cells) instead of filling the first
    // cells and leaving the rest of the frame empty.
    const cellStart = new Int32Array(localCells.length);
    const countBetween = (lim: number) => {
      let n = 0;
      for (let c = 0; c < localCells.length; c++) {
        n += Math.max(0, countLocalCellStarsUpTo(localCells[c], lim) - cellStart[c]);
      }
      return n;
    };
    for (let c = 0; c < localCells.length; c++) cellStart[c] = countLocalCellStarsUpTo(localCells[c], 8.0);
    let localMagCut = magLimit;
    if (countBetween(magLimit) > maxLocalDrawable) {
      let lo = 8.0;
      let hi = magLimit;
      for (let it = 0; it < 14; it++) {
        const mid = (lo + hi) / 2;
        if (countBetween(mid) > maxLocalDrawable) hi = mid;
        else lo = mid;
      }
      localMagCut = lo;
    }
    let localDrawnCount = 0;

    for (let c = 0; c < localCells.length && localDrawnCount < maxLocalDrawable; c++) {
      const cell = localCells[c];
      const flat = cell.coords;
      if (flat.length < 4) continue;
      const ids = cell.ids;
      for (let i = cellStart[c] * 4; i < flat.length && localDrawnCount < maxLocalDrawable; i += 4) {
        const sMag = flat[i + 2];
        // Sorted ascending by magnitude (a selected fainter star is added by the fallback below).
        if (sMag > localMagCut) break;
        const sRa = flat[i];
        const sDec = flat[i + 1];
        const pt = projectStereographic(sRa, sDec, proj, 10);
        if (!pt) continue;

        const idIdx = (i >> 2) * 2;
        const idHi = ids[idIdx] ?? 0;
        const idLo = ids[idIdx + 1] ?? 0;
        const isSelected = selLocalHi !== -1 && idHi === selLocalHi && idLo === selLocalLo;
        const altCheck = evalStarAltitude(sRa, sDec, isSelected, sMag);
        if (altCheck.skip) continue;

        const r = Math.max(0.76, getStarRadiusPogson(sMag + altCheck.extMag, magLimit, view.fsz));
        drawableStars.push({
          star: {
            id: '',
            ra: sRa,
            dec: sDec,
            mag: sMag,
            bv: flat[i + 3],
            con: '',
          },
          localIdHi: idHi,
          localIdLo: idLo,
          x: pt.x,
          y: pt.y,
          radius: r,
          isBright: false,
          isSelected,
          dimmed: altCheck.dimmed,
          extMag: altCheck.extMag,
        });
        localDrawnCount++;
      }
    }
  }

  // 8c. Spatially-Tiled Hipparcos Ultra Stars (mag 8.01 - 13.78)
  // Fills only magnitude ranges not already covered by downloaded local star catalogs or active Gaia patch
  if (magLimit > 8.0 && catalogs.ultraStarTiles.size > 0 && !localCoversMag) {
    const tileKeys = getVisibleUltraTileKeys(view.ra, view.dec, view.fsz, viewRadiusDeg + 0.5);
    for (const key of tileKeys) {
      const tileStars = catalogs.ultraStarTiles.get(key);
      if (!tileStars) continue;
      for (let i = 0; i < tileStars.length; i++) {
        const star = tileStars[i];
        if (star.mag > magLimit) break;
        if (hasLocalStarPacks && isMagCoveredByLocalCatalog(star.mag)) continue;
        if (gaiaActive && star.mag > 8.3 && isInsideGaiaPatch(star.ra, star.dec, star.mag)) continue;
        const pt = projectStereographic(star.ra, star.dec, proj, 10);
        if (!pt) continue;
        const isSelected = selected?.kind === 'star' && selected.data.id === star.id;
        const altCheck = evalStarAltitude(star.ra, star.dec, isSelected, star.mag);
        if (altCheck.skip) continue;
        const r = getStarRadiusPogson(star.mag + altCheck.extMag, magLimit, view.fsz);
        drawableStars.push({
          star,
          x: pt.x,
          y: pt.y,
          radius: r,
          isBright: false,
          isSelected,
          dimmed: altCheck.dimmed,
          extMag: altCheck.extMag,
        });
      }
    }
  }

  // 8d. Deep Hipparcos Stars (mag 6.01 - 8.00)
  if (magLimit > 5.8 && catalogs.deepStars.length > 0) {
    const deepList = catalogs.deepStars;
    const deepVecs = getCachedUnitVectors(deepList);
    for (let i = 0; i < deepList.length; i++) {
      const star = deepList[i];
      if (star.mag > magLimit) break;
      if (gaiaActive && star.mag > 8.3 && isInsideGaiaPatch(star.ra, star.dec, star.mag)) continue;
      const pt = projectUnitVector(deepVecs[i * 3], deepVecs[i * 3 + 1], deepVecs[i * 3 + 2], proj, 12);
      if (!pt) continue;
      const isSelected = selected?.kind === 'star' && selected.data.id === star.id;
      const altCheck = evalStarAltitude(star.ra, star.dec, isSelected, star.mag);
      if (altCheck.skip) continue;
      const r = getStarRadiusPogson(star.mag + altCheck.extMag, magLimit, view.fsz);
      drawableStars.push({
        star,
        x: pt.x,
        y: pt.y,
        radius: r,
        isBright: false,
        isSelected,
        dimmed: altCheck.dimmed,
        extMag: altCheck.extMag,
      });
    }
  }

  // 8e. Bright Hipparcos Stars (<= 6.0m, 5,044 real stars with Bayer/Flamsteed/Korean names)
  const brightList = catalogs.brightStars;
  for (let i = 0; i < brightList.length; i++) {
    const star = brightList[i];
    const isSelected = selected?.kind === 'star' && selected.data.id === star.id;
    if (star.mag > magLimit && !isSelected) {
      if (!selected || selected.kind !== 'star') break;
      continue;
    }
    const pt = projectStereographic(star.ra, star.dec, proj, 20);
    if (!pt) continue;
    const altCheck = evalStarAltitude(star.ra, star.dec, isSelected, star.mag);
    if (altCheck.skip) continue;

    const r = getStarRadiusPogson(star.mag + altCheck.extMag, magLimit, view.fsz);
    drawableStars.push({
      star,
      x: pt.x,
      y: pt.y,
      radius: r,
      isBright: true,
      isSelected,
      dimmed: altCheck.dimmed,
      extMag: altCheck.extMag,
    });

    if (star.mag < 3.4 && !altCheck.dimmed) {
      placer.registerObstacle(pt.x, pt.y, r + 1.2);
    }
  }

  // Ensure a newly searched/selected faint Hipparcos or Gaia star is always visible & clickable
  // even while its tile is still streaming or if current magLimit is brighter than the star
  if (selected?.kind === 'star' && !drawableStars.some((d) => d.isSelected)) {
    const selStar = selected.data;
    const pt = projectStereographic(selStar.ra, selStar.dec, proj, 20);
    if (pt) {
      const r = Math.max(
        1.8,
        getStarRadiusPogson(selStar.mag, Math.max(magLimit, selStar.mag + 0.5), view.fsz)
      );
      drawableStars.push({
        star: selStar,
        x: pt.x,
        y: pt.y,
        radius: r,
        isBright: selStar.mag <= 6.0,
        isSelected: true,
        dimmed: false,
        extMag: 0,
      });
    }
  }

  // Pan-invariant FOV + density absolute magnitude cutoffs for star labels & known proper star names
  if (layers.showStarLabels || layers.showProperStarNames) {
    const onScreenStars = drawableStars.filter(
      (item) =>
        !item.dimmed &&
        item.x >= -12 &&
        item.x <= width + 12 &&
        item.y >= -12 &&
        item.y <= height + 12
    );
    if (onScreenStars.length > 0) {
      onScreenStars.sort((a, b) => a.star.mag - b.star.mag);
      const starPct = Math.max(0, Math.min(100, layers.starLabelDensityPct ?? 25));
      const starLabelOpacity = Math.max(0.05, Math.min(1, layers.starLabelOpacity ?? 1));
      const customStarLabelColor =
        theme !== 'red' &&
        layers.starLabelColor &&
        /^#[0-9A-Fa-f]{6}$/.test(layers.starLabelColor.trim())
          ? layers.starLabelColor.trim()
          : '';
      const resolvedStarLabelColor = customStarLabelColor || palette.starLabel;
      const starNameStyle = layers.starNameStyle ?? 'traditional';
      const labeledStarIds = new Set<string>();

      // Known proper star names: stars that carry a dedicated alias/proper name
      // (pan-invariant magnitude cutoff derived solely from properStarNameDensityPct & magLimit)
      if (layers.showProperStarNames) {
        const properPct = Math.max(0, Math.min(100, layers.properStarNameDensityPct ?? 100));
        const properUpperMag = Math.max(3.5, Math.min(magLimit, 7.2));
        const properMagCutoff =
          properPct <= 0
            ? -99
            : properPct >= 100
            ? Infinity
            : 0.6 + (properUpperMag - 0.6) * Math.pow(properPct / 100, 0.72);
        for (let i = 0; i < onScreenStars.length; i++) {
          const item = onScreenStars[i];
          if (!item.star.koName?.trim() && !item.star.name?.trim()) continue;
          const { star, x, y, radius, isSelected } = item;
          const isStarHovered = hoveredId === star.id;
          const inStarSession = sessionIds.has(star.id);
          if (star.mag > properMagCutoff && !isSelected && !isStarHovered && !inStarSession) continue;
          const properAlias = formatStarChartLabel(star.koName, star.name, nameLang);
          if (!properAlias) continue;
          const bayerStr = star.bayer?.trim() ?? '';
          const properText =
            starNameStyle === 'full' &&
            bayerStr &&
            properAlias.toLowerCase() !== bayerStr.toLowerCase()
              ? `${properAlias} (${bayerStr})`
              : properAlias;

          labeledStarIds.add(star.id);
          const hasBayer = Boolean(bayerStr) && !/^\d/.test(bayerStr);
          const hasFlamsteed = Boolean(bayerStr) && /^\d/.test(bayerStr);
          const starPriority = computeStarLabelPriority(
            {
              mag: star.mag,
              x,
              y,
              isSelected,
              isHovered: isStarHovered,
              inSession: inStarSession,
              hasProperName: true,
              hasBayer,
              hasFlamsteed,
            },
            labelPriorityCtx
          );
          labelCandidates.push({
            priority: starPriority,
            x,
            y,
            radius,
            text: properText,
            color: resolvedStarLabelColor,
            font:
              star.mag < 1.5
                ? '600 11.5px "IBM Plex Sans", "Noto Sans KR", sans-serif'
                : '500 10.5px "IBM Plex Sans", "Noto Sans KR", sans-serif',
            alpha: isSensorPhoto ? 1 : starLabelOpacity,
            placementMode: 'horizontalSides',
            kind: 'star',
            mag: star.mag,
            isLandmark: true,
            isImportant: isSelected || isStarHovered || inStarSession || star.mag <= 2.6,
          });
        }
      }

      if (layers.showStarLabels) {
        // Pan-invariant FOV + density absolute magnitude cutoff:
        // Derived purely from FOV, viewport size, magLimit, and starLabelDensityPct (never on-screen star count),
        // so star labels never flicker or pop in/out while panning and reach full saturation at 100%.
        const starAreaScale = Math.max(0.3, Math.min(2.2, (width * height) / 1_240_000));
        const satMagAtFov =
          13.9 - 4.17 * Math.log10(Math.max(0.05, view.fsz)) + Math.log10(starAreaScale) / 0.48;
        const maxLabelMag = Math.min(magLimit, satMagAtFov);
        const t = starPct / 100;
        const denseCurve = 0.16 * t + 0.24 * t * t + 0.6 * t * t * t;
        const starLabelMagCutoff =
          starPct <= 0
            ? -99
            : maxLabelMag + Math.log10(Math.max(1e-4, denseCurve)) / 0.48;

        // Generous safety cap solely to guard extreme Milky Way cores at 100% density
        const perfCap = 1600;
        let addedCount = 0;
        for (let i = 0; i < onScreenStars.length; i++) {
          const item = onScreenStars[i];
          if (item.star.id.startsWith('field_')) continue;
          const prelimHovered = hoveredId === item.star.id;
          const prelimSession = sessionIds.has(item.star.id);
          const withinCutoff = item.star.mag <= starLabelMagCutoff && addedCount < perfCap;
          if (!withinCutoff && !item.isSelected && !prelimHovered && !prelimSession) {
            continue;
          }
          addedCount++;
          const star = materializeDrawableStar(item);
          const { x, y, radius, isSelected } = item;
          if (labeledStarIds.has(star.id)) continue;
          const text = formatStarLabelByStyle(star, nameLang, starNameStyle, view.fsz);
          if (!text) continue;

          const isStarHovered = hoveredId === star.id;
          const inStarSession = sessionIds.has(star.id);
          const hasProperName = Boolean(star.koName || star.name);
          const bayerStr = star.bayer?.trim() ?? '';
          const hasBayer = Boolean(bayerStr) && !/^\d/.test(bayerStr);
          const hasFlamsteed = Boolean(bayerStr) && /^\d/.test(bayerStr);

          labeledStarIds.add(star.id);
          const starPriority = computeStarLabelPriority(
            {
              mag: star.mag,
              x,
              y,
              isSelected,
              isHovered: isStarHovered,
              inSession: inStarSession,
              hasProperName,
              hasBayer,
              hasFlamsteed,
            },
            labelPriorityCtx
          );
          labelCandidates.push({
            priority: starPriority,
            x,
            y,
            radius,
            text,
            color: resolvedStarLabelColor,
            font:
              star.mag < 1.5
                ? '600 11.5px "IBM Plex Sans", "Noto Sans KR", sans-serif'
                : '500 10.5px "IBM Plex Sans", "Noto Sans KR", sans-serif',
            alpha: isSensorPhoto ? 1 : starLabelOpacity,
            placementMode: 'horizontalSides',
            kind: 'star',
            mag: star.mag,
            isLandmark: hasProperName || (hasBayer && star.mag <= 3.5),
            isImportant: isSelected || isStarHovered || inStarSession || star.mag <= 2.6,
          });
        }
      }
    }
  }

  // High-density readability optimization:
  // In rich Milky Way or 17-20m deep fields, enforce a screen-space cell budget (brightest-first)
  // so every bright/medium star is preserved while hyper-dense overlapping faint points stay crisp.
  let renderStars = drawableStars;
  if (drawableStars.length > 1100) {
    const cellSize = 22;
    const cols = Math.max(1, Math.ceil((width + 40) / cellSize));
    const cellCounts = new Uint16Array(cols * Math.max(1, Math.ceil((height + 40) / cellSize)));
    const maxPerCell = view.fsz <= 1.0 ? 5 : 4;
    const globalSoftCap = Math.max(2800, Math.min(6800, Math.round((width * height) / 210)));

    const sortedBrightFirst = drawableStars.slice().sort((a, b) => a.star.mag - b.star.mag);
    const filtered: DrawableStar[] = [];
    for (let i = 0; i < sortedBrightFirst.length; i++) {
      const item = sortedBrightFirst[i];
      const mustKeep =
        item.isSelected ||
        item.isBright ||
        item.star.mag <= 8.5 ||
        Boolean(item.star.name || item.star.koName || item.star.bayer);
      if (mustKeep) {
        filtered.push(item);
        continue;
      }
      if (filtered.length >= globalSoftCap) break;
      const cxIdx = Math.floor((item.x + 20) / cellSize);
      const cyIdx = Math.floor((item.y + 20) / cellSize);
      if (cxIdx >= 0 && cyIdx >= 0) {
        const flatIdx = cyIdx * cols + cxIdx;
        if (flatIdx < cellCounts.length) {
          if (cellCounts[flatIdx] >= maxPerCell) continue;
          cellCounts[flatIdx]++;
        }
      }
      filtered.push(item);
    }
    renderStars = filtered;
  }

  // Sort stars faintest -> brightest so bright stars + halo strokes cleanly separate binaries & clusters
  renderStars.sort((a, b) => b.star.mag - a.star.mag);

  // Sync clickable targets & exact on-screen star/Gaia counts directly with the final rendered stars
  let visibleStarCount = 0;
  let visibleGaiaCount = 0;
  let clickableStarCount = 0;
  const maxClickableStars = 10000;
  const skyCenterX = width / 2;
  const skyCenterY = height / 2;
  const skyRadiusSq = halfSkyRadius * halfSkyRadius;
  // Iterate brightest -> faintest so bright, selected, and on-screen Gaia DR3 stars are always clickable
  for (let i = renderStars.length - 1; i >= 0; i--) {
    const item = renderStars[i];
    const star = materializeDrawableStar(item);
    const onScreen =
      item.x >= 0 &&
      item.x <= width &&
      item.y >= 0 &&
      item.y <= height &&
      (!applySkyCircleClip ||
        (item.x - skyCenterX) * (item.x - skyCenterX) +
          (item.y - skyCenterY) * (item.y - skyCenterY) <=
          skyRadiusSq);
    if (onScreen) {
      visibleStarCount++;
      if (star.gaiaId) visibleGaiaCount++;
    }
    const isFieldFiller = star.id.startsWith('field_');
    if (
      !isFieldFiller &&
      (item.isSelected ||
        item.isBright ||
        (onScreen && clickableStarCount < maxClickableStars))
    ) {
      clickableStarCount++;
      targets.push({
        kind: 'star',
        id: star.id,
        x: item.x,
        y: item.y,
        radius:
          item.isBright || star.gaiaId
            ? Math.max(8.5, item.radius + 4)
            : Math.max(7.5, item.radius + 3.5),
        mag: star.mag,
        item: { kind: 'star', data: star },
      });
    }
  }

  // Smooth circular outline ring fade-in when zoomed in (< 5° FOV) so stars stay unmistakable as circles
  const zoomRingFactor =
    view.fsz < 5.0
      ? Math.max(
          0,
          Math.min(1, Math.log10(5.0 / Math.max(0.05, view.fsz)) / Math.log10(5.0 / 0.35))
        )
      : 0;
  const drawHalo = !hipsVisible || hips.opacity < 0.45 || zoomRingFactor > 0.15;
  const haloMinRadius = zoomRingFactor > 0.15 ? 1.1 : 1.35;
  const deepAlphaActive = magLimit > 13.0;
  const faintMinAlpha =
    zoomRingFactor > 0.15
      ? theme === 'white'
        ? 0.76
        : 0.74
      : theme === 'white'
      ? 0.68
      : 0.65;

  if (!(isSensorPhoto && hipsVisible)) {
    ctx.save();
    if (theme === 'white') {
      // White Print Atlas: razor-sharp ink disks with crisp white separation halos
      ctx.lineWidth = 1.15;
      ctx.strokeStyle = palette.starHaloStroke;

      for (let i = 0; i < renderStars.length; i++) {
        const { star, x, y, radius, dimmed, isSelected, extMag } = renderStars[i];
        const color = bvToStarColor(
          star.bv,
          theme,
          layers.showStarColors,
          palette.starMonoColor
        );

        let starAlpha = dimmed ? 0.16 : 1.0;
        const effMag = star.mag + extMag;
        if (!dimmed && !isSelected && deepAlphaActive) {
          const dm = magLimit - effMag;
          if (dm < 1.8) {
            const t = Math.max(0, Math.min(1, dm / 1.8));
            starAlpha = faintMinAlpha + (1 - faintMinAlpha) * (t * t * (3 - 2 * t));
          }
        }
        if (extActive && !dimmed && !isSelected && extMag > 0.05) {
          const extAlpha = Math.max(0.12, Math.pow(10, -0.22 * extMag));
          starAlpha *= extAlpha;
        }
        ctx.globalAlpha = starAlpha;

        if (drawHalo && radius >= haloMinRadius && !dimmed) {
          ctx.beginPath();
          ctx.arc(x, y, radius + 0.55, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Dark & Red Night Modes: SkySafari-style Moffat + Gaussian PSF sprites
      // Pure white-hot pinpoint cores, vivid continuous B-V spectral coronas, silky gossamer halos,
      // and smooth magnitude-graded faint colored pinpoints.
      const useAdditiveStars = !hipsVisible && (!twilightActive || sunAltDeg < -7);
      ctx.globalCompositeOperation = useAdditiveStars ? 'lighter' : 'screen';
      const haloScaleMul = hipsVisible && hips.opacity >= 0.45 ? 0.76 : 1.0;

      for (let i = 0; i < renderStars.length; i++) {
        const { star, x, y, dimmed, isSelected, extMag } = renderStars[i];
        const effMag = star.mag + extMag;
        const reddenBv =
          extActive && theme === 'dark' && layers.showStarColors && extMag > 0.25
            ? Math.min(1.25, extMag * 0.42)
            : 0;

        let alphaMul = dimmed ? 0.18 : 1.0;
        if (extActive && !dimmed && !isSelected && extMag > 0.05) {
          alphaMul *= Math.max(0.14, Math.pow(10, -0.22 * extMag));
        }

        drawSkySafariStar(
          ctx,
          x,
          y,
          star.bv + reddenBv,
          effMag,
          magLimit,
          view.fsz,
          theme,
          layers.showStarColors,
          alphaMul,
          haloScaleMul,
          palette.starMonoRgb
        );
      }

      ctx.globalCompositeOperation = 'source-over';
    }

    if (layers.showStarOutlines) {
      const outlineOpacity = Math.max(0.05, Math.min(1, layers.starOutlineOpacity ?? 1));
      const baseActiveRingAlpha = 0.85;
      const customStarOutlineColor =
        theme !== 'red' &&
        layers.starOutlineColor &&
        /^#[0-9A-Fa-f]{6}$/.test(layers.starOutlineColor.trim())
          ? layers.starOutlineColor.trim()
          : '';
      ctx.strokeStyle = customStarOutlineColor || palette.starOutline;
      for (let i = 0; i < renderStars.length; i++) {
        const { star, x, y, radius, dimmed, isSelected, extMag } = renderStars[i];
        let ringAlpha = (dimmed ? 0.16 : baseActiveRingAlpha) * outlineOpacity;
        const effMag = star.mag + extMag;
        if (!dimmed && !isSelected && deepAlphaActive) {
          const dm = magLimit - effMag;
          if (dm < 1.8) {
            const t = Math.max(0, Math.min(1, dm / 1.8));
            ringAlpha =
              (faintMinAlpha + (1 - faintMinAlpha) * (t * t * (3 - 2 * t))) *
              baseActiveRingAlpha *
              outlineOpacity;
          }
        }
        if (extActive && !dimmed && !isSelected && extMag > 0.05) {
          ringAlpha *= Math.max(0.12, Math.pow(10, -0.22 * extMag));
        }
        ctx.globalAlpha = ringAlpha;
        ctx.lineWidth = radius >= 2.8 ? 1.15 : 0.9;
        const ringR = Math.max(radius + 1.8, 3.0);
        ctx.beginPath();
        ctx.arc(x, y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 8f. WDS Double & Multiple Star Markers (─●─ for Double, ─(●)─ for Multiple) + Resolved Companions
  let visibleDoubleCount = 0;
  if (
    layers.showDoubleStars &&
    (layers.showDoublePairs || layers.showMultipleStars) &&
    catalogs.doubleStars.length > 0
  ) {
    interface PendingDouble {
      sys: DoubleStarSystem;
      pt: { x: number; y: number };
      dimmed: boolean;
      isSelected: boolean;
      isOnScreen: boolean;
    }

    const doubleMagCutoff = Math.min(8.8, magLimit + 0.55);
    const minSep = layers.doubleStarMinSepArcsec ?? 0;
    const pendingDoubles: PendingDouble[] = [];

    for (let i = 0; i < catalogs.doubleStars.length; i++) {
      const sys = catalogs.doubleStars[i];
      const isSelected = selected?.kind === 'double' && selected.data.id === sys.id;
      if (sys.mag > doubleMagCutoff && !isSelected) {
        if (!selected || selected.kind !== 'double') break;
        continue;
      }
      if (!isSelected) {
        if (sys.isMultiple && !layers.showMultipleStars) continue;
        if (!sys.isMultiple && !layers.showDoublePairs) continue;
        if (sys.sep < minSep) continue;
      }
      const pt = projectStereographic(sys.ra, sys.dec, proj, 24);
      if (!pt) continue;
      const altCheck = evalStarAltitude(sys.ra, sys.dec, isSelected, sys.mag);
      if (altCheck.skip) continue;

      const isOnScreen = pt.x >= 0 && pt.x <= width && pt.y >= 0 && pt.y <= height;
      const entry: PendingDouble = {
        sys,
        pt,
        dimmed: altCheck.dimmed || (extActive && altCheck.extMag > 1.8),
        isSelected,
        isOnScreen,
      };
      pendingDoubles.push(entry);
    }

    const densityPct = Math.max(0, Math.min(100, layers.doubleStarDensityPct ?? 30));
    const dblAreaScale = Math.max(0.3, Math.min(2.2, (width * height) / 1_240_000));
    const dblSatMag = Math.min(
      doubleMagCutoff,
      14.3 - 4.15 * Math.log10(Math.max(0.2, view.fsz)) + Math.log10(dblAreaScale) / 0.44
    );
    const dblT = densityPct / 100;
    const dblCurve = 0.18 * dblT + 0.32 * dblT * dblT + 0.5 * dblT * dblT * dblT;
    const doubleScoreCutoff =
      densityPct <= 0
        ? -99
        : densityPct >= 100
        ? Infinity
        : dblSatMag + Math.log10(Math.max(1e-4, dblCurve)) / 0.44;

    const allowedDoubles = new Set<PendingDouble>();
    for (const e of pendingDoubles) {
      const score = e.sys.mag - (e.sys.isMultiple ? 0.25 : 0) - (e.sys.koName ? 0.2 : 0);
      if (e.isSelected || score <= doubleScoreCutoff) {
        allowedDoubles.add(e);
      }
    }

    const doubleStarSymbolOpacity = Math.max(
      0.05,
      Math.min(1, layers.doubleStarSymbolOpacity ?? 1)
    );
    const doubleStarLabelOpacity = Math.max(
      0.05,
      Math.min(1, layers.doubleStarLabelOpacity ?? 1)
    );
    const renderedOnScreenDoubles: { entry: PendingDouble; markerR: number }[] = [];

    const customDoubleColor =
      theme !== 'red' &&
      layers.doubleStarColor &&
      /^#[0-9A-Fa-f]{6}$/.test(layers.doubleStarColor.trim())
        ? layers.doubleStarColor.trim()
        : '';

    const renderStarGrid = buildScreenPointGrid(renderStars, 32);
    const gridScratch: number[] = [];
    ctx.save();
    for (const entry of pendingDoubles) {
      if (!allowedDoubles.has(entry)) continue;
      const { sys, pt, dimmed, isSelected } = entry;
      const starR = getStarRadiusPogson(sys.mag, magLimit, view.fsz);
      const barHalf = Math.max(5.5, starR + 3.8);
      const ringR = Math.max(4.4, starR + 2.4);

      // Snap primary anchor onto the exact rendered catalog star to eliminate WDS rounding drift
      let matchedPrimary: DrawableStar | null = null;
      let bestPrimaryScore = Infinity;
      const primarySnapR = 8.5;
      const primarySnapRSq = primarySnapR * primarySnapR;
      const targetPrimMag = Number.isFinite(sys.mag1) ? sys.mag1 : sys.mag;
      let bestPrimaryIdx = -1;
      const primaryCands = queryScreenPointGrid(renderStarGrid, pt.x, pt.y, primarySnapR, gridScratch);
      for (let ci = 0; ci < primaryCands.length; ci++) {
        const si = primaryCands[ci];
        const cand = renderStars[si];
        const dx = cand.x - pt.x;
        const dy = cand.y - pt.y;
        const dSq = dx * dx + dy * dy;
        if (dSq > primarySnapRSq) continue;
        const d = Math.sqrt(dSq);
        const magDiff = Math.abs(cand.star.mag - targetPrimMag);
        if (magDiff > 2.8 && d > 3.5) continue;
        const score = d + magDiff * 1.6;
        // Ties keep the brighter (later-sorted) star, matching the former back-to-front scan.
        if (score < bestPrimaryScore || (score === bestPrimaryScore && si > bestPrimaryIdx)) {
          bestPrimaryScore = score;
          bestPrimaryIdx = si;
          matchedPrimary = cand;
        }
      }
      const anchorX = matchedPrimary ? matchedPrimary.x : pt.x;
      const anchorY = matchedPrimary ? matchedPrimary.y : pt.y;
      const anchorRa = matchedPrimary ? matchedPrimary.star.ra : sys.ra;
      const anchorDec = matchedPrimary ? matchedPrimary.star.dec : sys.dec;
      entry.pt = { x: anchorX, y: anchorY };

      if (!isSensorPhoto) {
        const strokeCol =
          customDoubleColor ||
          (sys.isMultiple ? palette.multipleStarStroke : palette.doubleStarStroke);

        ctx.globalAlpha = (dimmed ? 0.2 : isSelected ? 1.0 : 0.88) * doubleStarSymbolOpacity;
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = isSelected ? 1.55 : sys.isMultiple ? 1.2 : 1.1;

        // Classic horizontal bisecting bar (─●─) for Double & Multiple Stars
        ctx.beginPath();
        ctx.moveTo(anchorX - barHalf, anchorY);
        ctx.lineTo(anchorX + barHalf, anchorY);
        ctx.stroke();

        // Concentric companion ring (─(●)─) distinguishing Multiple Star systems (3+ components)
        if (sys.isMultiple) {
          ctx.beginPath();
          ctx.arc(anchorX, anchorY, ringR, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Render resolved companion star(s) at real WDS PA & angular separation when zoomed in
        const pairList =
          sys.pairs && sys.pairs.length > 0
            ? sys.pairs
            : [{ comp: 'AB', sep: sys.sep, pa: sys.pa, mag1: sys.mag1, mag2: sys.mag2, disc: sys.disc }];
        const cosDecSafe = Math.max(0.05, Math.cos(anchorDec * DEG2RAD));

        for (let pIdx = 0; pIdx < pairList.length; pIdx++) {
          const pair = pairList[pIdx];
          // Only offset pairs anchored on primary 'A' (or single primary pair)
          if (pIdx > 0 && !pair.comp.startsWith('A')) continue;
          const sepPx = (pair.sep / 3600) * pxPerDeg;
          if (sepPx < 4.2 || sepPx > Math.max(width, height) * 0.9) continue;

          const sepDeg = pair.sep / 3600;
          const paRad = pair.pa * DEG2RAD;
          const compDec = Math.max(-89.999, Math.min(89.999, anchorDec + sepDeg * Math.cos(paRad)));
          const compRa = ((anchorRa + (sepDeg * Math.sin(paRad)) / cosDecSafe) % 360 + 360) % 360;
          const compPt = projectStereographic(compRa, compDec, proj, 24);
          if (!compPt) continue;

          // Match against already-rendered Hipparcos/Gaia catalog stars so integer-rounded WDS PA/sep
          // snaps dead-center to the real companion star and never draws a duplicate ghost dot beside it.
          const compSnapR = Math.min(
            sepPx * 0.38,
            Math.max(6.5, Math.min(30, sepPx * 0.1 + 4.5))
          );
          const compSnapRSq = compSnapR * compSnapR;
          const minDistFromPrimarySq = (sepPx * 0.62) * (sepPx * 0.62);
          let matchedComp: DrawableStar | null = null;
          let bestCompScore = Infinity;
          let bestCompIdx = -1;
          const compCands = queryScreenPointGrid(renderStarGrid, compPt.x, compPt.y, compSnapR, gridScratch);
          for (let ci = 0; ci < compCands.length; ci++) {
            const si = compCands[ci];
            const cand = renderStars[si];
            if (cand === matchedPrimary) continue;
            const dx = cand.x - compPt.x;
            const dy = cand.y - compPt.y;
            const dSq = dx * dx + dy * dy;
            if (dSq > compSnapRSq) continue;
            const pdx = cand.x - anchorX;
            const pdy = cand.y - anchorY;
            if (pdx * pdx + pdy * pdy < minDistFromPrimarySq) continue;
            const d = Math.sqrt(dSq);
            const magDiff = Number.isFinite(pair.mag2) ? Math.abs(cand.star.mag - pair.mag2) : 0;
            if (magDiff > 3.2 && d > Math.min(8, compSnapR * 0.45)) continue;
            const score = d + magDiff * 2.0;
            if (score < bestCompScore || (score === bestCompScore && si > bestCompIdx)) {
              bestCompScore = score;
              bestCompIdx = si;
              matchedComp = cand;
            }
          }

          const finalCompX = matchedComp ? matchedComp.x : compPt.x;
          const finalCompY = matchedComp ? matchedComp.y : compPt.y;

          const compR = Math.max(1.35, getStarRadiusPogson(pair.mag2, Math.max(magLimit, pair.mag2 + 1.2), view.fsz));
          if (isSelected || hoveredId === sys.id || sepPx >= 5.2) {
            ctx.save();
            ctx.strokeStyle = strokeCol;
            ctx.globalAlpha =
              (dimmed ? 0.25 : isSelected ? 0.88 : hoveredId === sys.id ? 0.78 : 0.62) *
              doubleStarSymbolOpacity;
            ctx.lineWidth = isSelected ? 1.35 : 1.15;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(anchorX, anchorY);
            ctx.lineTo(finalCompX, finalCompY);
            ctx.stroke();
            ctx.restore();
          }

          // Only draw a synthetic companion star when the real catalog does not already render it
          if (!matchedComp) {
            ctx.save();
            if (theme === 'white') {
              ctx.globalAlpha = (dimmed ? 0.2 : 0.96) * doubleStarSymbolOpacity;
              ctx.fillStyle = '#1E293B';
              ctx.strokeStyle = strokeCol;
              ctx.lineWidth = 0.9;
              ctx.beginPath();
              ctx.arc(finalCompX, finalCompY, compR, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            } else {
              ctx.globalCompositeOperation =
                !hipsVisible && (!twilightActive || sunAltDeg < -7) ? 'lighter' : 'screen';
              drawSkySafariStar(
                ctx,
                finalCompX,
                finalCompY,
                0.35,
                pair.mag2,
                Math.max(magLimit, pair.mag2 + 1.8),
                view.fsz,
                theme,
                layers.showStarColors,
                (dimmed ? 0.22 : 0.96) * doubleStarSymbolOpacity,
                hipsVisible && hips.opacity >= 0.45 ? 0.76 : 1.0
              );
            }
            ctx.restore();
          }
        }
      }

      const hitR = Math.max(8, barHalf + 2);
      targets.push({
        kind: 'double',
        id: sys.id,
        x: anchorX,
        y: anchorY,
        radius: hitR,
        mag: sys.mag,
        item: { kind: 'double', data: sys },
      });

      if (entry.isOnScreen) visibleDoubleCount++;
      if (entry.isOnScreen && !dimmed) {
        renderedOnScreenDoubles.push({
          entry,
          markerR: isSensorPhoto ? 6 : Math.max(barHalf, ringR),
        });
      }
    }
    ctx.restore();

    // Double & Multiple star labels (pan-invariant FOV + density score cutoff)
    if (layers.showDoubleStarLabels && renderedOnScreenDoubles.length > 0) {
      renderedOnScreenDoubles.sort((a, b) => a.entry.sys.mag - b.entry.sys.mag);
      const lblPct = Math.max(0, Math.min(100, layers.doubleStarLabelDensityPct ?? 12));
      const dblLblSatMag = Math.min(
        doubleMagCutoff,
        13.7 - 4.15 * Math.log10(Math.max(0.2, view.fsz)) + Math.log10(dblAreaScale) / 0.44
      );
      const lblT = lblPct / 100;
      const lblCurve = 0.18 * lblT + 0.32 * lblT * lblT + 0.5 * lblT * lblT * lblT;
      const doubleLabelScoreCutoff =
        lblPct <= 0
          ? -99
          : lblPct >= 100
          ? Infinity
          : dblLblSatMag + Math.log10(Math.max(1e-4, lblCurve)) / 0.44;

      const perfLblCap = 450;
      let addedLbl = 0;
      for (let i = 0; i < renderedOnScreenDoubles.length; i++) {
        const { entry, markerR } = renderedOnScreenDoubles[i];
        const { sys, pt, isSelected } = entry;
        const isDoubleHovered = hoveredId === sys.id;
        const inDoubleSession = sessionIds.has(sys.id);
        const lblScore = sys.mag - (sys.isMultiple ? 0.25 : 0) - (sys.koName ? 0.2 : 0);
        if (
          (lblScore > doubleLabelScoreCutoff || addedLbl >= perfLblCap) &&
          !isSelected &&
          !isDoubleHovered &&
          !inDoubleSession
        ) {
          continue;
        }
        addedLbl++;
        const baseName = formatObjectDisplayName(
          sys.koName,
          sys.name,
          sys.bayer || sys.disc,
          nameLang
        );
        const sepTxt = sys.sep >= 10 ? `${sys.sep.toFixed(0)}″` : `${sys.sep.toFixed(1)}″`;
        const tag = sys.isMultiple
          ? nameLang === 'en'
            ? `(${sys.compCount}★)`
            : `(${sys.compCount}성)`
          : sepTxt;
        const text = `${baseName} ${tag}`;

        labelCandidates.push({
          priority: isSelected
            ? -1005
            : isDoubleHovered
            ? -855
            : inDoubleSession
            ? -455 + sys.mag * 0.4
            : sys.mag + 1.45,
          x: pt.x,
          y: pt.y,
          radius: markerR + 2,
          text,
          color:
            customDoubleColor ||
            (sys.isMultiple ? palette.multipleStarStroke : palette.doubleStarLabel),
          font: '500 9.5px "IBM Plex Mono", "Noto Sans KR", monospace',
          alpha: isSensorPhoto ? 1 : doubleStarLabelOpacity,
          placementMode: 'horizontalSides',
          kind: 'double',
          mag: sys.mag,
          isImportant: isSelected || isDoubleHovered || inDoubleSession,
        });
      }
    }
  }

  // 8b. Solar System Bodies (Sun, Moon, Mercury–Neptune, Dwarfs, Asteroids, Comets) at real observation time
  const isSolarGroupVisible = (group: string): boolean => {
    if (group === 'star') return layers.showSolarSun ?? true;
    if (group === 'planet') return layers.showSolarPlanets ?? true;
    if (group === 'moon') return layers.showSolarMoons ?? true;
    if (group === 'dwarf') return layers.showSolarDwarfs ?? true;
    if (group === 'asteroid') return layers.showSolarAsteroids ?? true;
    if (group === 'comet') return layers.showSolarComets ?? true;
    return true;
  };
  let visibleSolarCount = 0;
  if (layers.showSolarSystem) {
    // 8b-0. Optional apparent geocentric orbital paths for Sun, Moon, Planets, and Moons
    if (layers.showSolarSystemOrbits) {
      const orbitTracks = getSolarSystemOrbitTracks(obsTimeMs);
      ctx.save();
      for (const track of orbitTracks) {
        if (!isSolarGroupVisible(track.group)) continue;
        if (track.isPlanetaryMoon && view.fsz > 5.0) continue;
        const isSelOrbit = selected?.kind === 'planet' && selected.data.id === track.id;
        const orbitColor =
          theme === 'red'
            ? isSelOrbit
              ? 'rgba(239, 68, 68, 0.85)'
              : track.isPlanetaryMoon
              ? 'rgba(220, 38, 38, 0.35)'
              : 'rgba(220, 38, 38, 0.48)'
            : theme === 'white'
            ? isSelOrbit
              ? '#1D4ED8'
              : track.id === 'Sun'
              ? 'rgba(180, 83, 9, 0.55)'
              : track.id === 'Moon'
              ? 'rgba(71, 85, 105, 0.65)'
              : 'rgba(30, 64, 175, 0.45)'
            : track.color;

        ctx.strokeStyle = orbitColor;

        // Past path: softer dashed curve
        if (track.pastPoints.length > 1) {
          ctx.globalAlpha =
            theme === 'dark' ? (isSelOrbit ? 0.58 : 0.28) : isSelOrbit ? 0.75 : 0.48;
          ctx.lineWidth = isSelOrbit ? 1.45 : 0.95;
          ctx.setLineDash([4, 4]);
          drawProjectedCurve(ctx, track.pastPoints, proj, false);
        }

        // Future path (or closed planetary moon ellipse): crisp solid curve
        if (track.futurePoints.length > 1) {
          ctx.globalAlpha =
            theme === 'dark'
              ? isSelOrbit
                ? 0.88
                : track.isPlanetaryMoon
                ? 0.38
                : 0.52
              : isSelOrbit
              ? 0.95
              : track.isPlanetaryMoon
              ? 0.5
              : 0.72;
          ctx.lineWidth = isSelOrbit ? 1.7 : track.isPlanetaryMoon ? 0.85 : 1.15;
          ctx.setLineDash([]);
          drawProjectedCurve(ctx, track.futurePoints, proj, Boolean(track.isPlanetaryMoon));
        }
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    const solarBodies = getSolarSystemBodies(obsTimeMs);
    const solarBodyById = new Map(solarBodies.map((b) => [b.id, b]));

    // 8b-0b. Explicit 10-Day Forward Ephemeris Trails with daily markers & date labels
    const activeTrailEntries = solarTrails ? Object.entries(solarTrails) : [];
    const trailLabelDraws: {
      trailColor: string;
      textColor: string;
      haloColor: string;
      bodyKoName: string;
      pts: {
        dayOffset: number;
        dateLabel: string;
        x: number;
        y: number;
        nx: number;
        ny: number;
      }[];
    }[] = [];

    if (activeTrailEntries.length > 0) {
      const trailMargin = Math.max(80, Math.min(width, height) * 0.48);
      ctx.save();
      for (const [bodyId] of activeTrailEntries) {
        const baseTrail = getSolarSystemDailyTrail(bodyId, obsTimeMs, 10);
        if (!baseTrail || baseTrail.curvePoints.length < 2) continue;

        // Pin day-0 point and start of curve to the exact live body coordinates at obsTimeMs
        // so high-zoom comet nuclei and trail start markers overlap with zero offset
        const liveBody = solarBodyById.get(bodyId);
        const trail = liveBody
          ? {
              ...baseTrail,
              curvePoints: [
                { raDeg: liveBody.ra, decDeg: liveBody.dec },
                ...baseTrail.curvePoints.slice(1),
              ],
              dailyPoints: baseTrail.dailyPoints.map((dp, idx) =>
                idx === 0
                  ? {
                      ...dp,
                      timestampMs: obsTimeMs,
                      raDeg: liveBody.ra,
                      decDeg: liveBody.dec,
                    }
                  : dp
              ),
            }
          : baseTrail;

        const trailColor =
          theme === 'red'
            ? '#F87171'
            : theme === 'white'
            ? bodyId === 'Sun'
              ? '#B45309'
              : '#1D4ED8'
            : bodyId === 'Moon' || bodyId === 'Mercury' || bodyId === 'Europa' || bodyId === 'Callisto' || bodyId === 'Rhea' || bodyId === 'Enceladus'
            ? '#38BDF8'
            : trail.color;

        const textColor =
          theme === 'red'
            ? '#FCA5A5'
            : theme === 'white'
            ? bodyId === 'Sun'
              ? '#92400E'
              : '#1E3A8A'
            : '#F8FAFC';

        const haloColor =
          theme === 'white'
            ? 'rgba(255, 255, 255, 0.92)'
            : theme === 'red'
            ? 'rgba(10, 0, 0, 0.88)'
            : 'rgba(6, 11, 22, 0.88)';

        // Subtle outer glow casing for legibility over Milky Way / HiPS imagery
        ctx.strokeStyle = haloColor;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 4.2;
        ctx.setLineDash([]);
        drawProjectedCurve(ctx, trail.curvePoints, proj, false);

        // Crisp foreground trajectory curve
        ctx.strokeStyle = trailColor;
        ctx.globalAlpha = 0.92;
        ctx.lineWidth = 1.9;
        ctx.setLineDash([]);
        drawProjectedCurve(ctx, trail.curvePoints, proj, false);

        // Project daily points (day 0 through +10)
        const projectedDays: {
          dayOffset: number;
          dateLabel: string;
          x: number;
          y: number;
        }[] = [];
        for (const dp of trail.dailyPoints) {
          const pt = projectStereographic(dp.raDeg, dp.decDeg, proj, trailMargin);
          if (!pt) continue;
          projectedDays.push({
            dayOffset: dp.dayOffset,
            dateLabel: dp.dateLabel,
            x: pt.x,
            y: pt.y,
          });
        }

        // Draw directional arrowhead at final curve segment
        if (trail.curvePoints.length >= 2) {
          const pLast = projectStereographic(
            trail.curvePoints[trail.curvePoints.length - 1].raDeg,
            trail.curvePoints[trail.curvePoints.length - 1].decDeg,
            proj,
            trailMargin
          );
          const pPrev = projectStereographic(
            trail.curvePoints[trail.curvePoints.length - 2].raDeg,
            trail.curvePoints[trail.curvePoints.length - 2].decDeg,
            proj,
            trailMargin
          );
          if (pLast && pPrev) {
            const dx = pLast.x - pPrev.x;
            const dy = pLast.y - pPrev.y;
            const segLen = Math.hypot(dx, dy);
            if (segLen > 1.5 && segLen < 250) {
              const ang = Math.atan2(dy, dx);
              const headLen = 8.5;
              const spread = 0.48;
              ctx.globalAlpha = 0.95;
              ctx.fillStyle = trailColor;
              ctx.beginPath();
              ctx.moveTo(pLast.x, pLast.y);
              ctx.lineTo(
                pLast.x - headLen * Math.cos(ang - spread),
                pLast.y - headLen * Math.sin(ang - spread)
              );
              ctx.lineTo(
                pLast.x - headLen * Math.cos(ang + spread),
                pLast.y - headLen * Math.sin(ang + spread)
              );
              ctx.closePath();
              ctx.fill();
            }
          }
        }

        // Draw per-day markers and compute outward normals for crisp date label placement
        const labelPts: {
          dayOffset: number;
          dateLabel: string;
          x: number;
          y: number;
          nx: number;
          ny: number;
        }[] = [];

        for (let i = 0; i < projectedDays.length; i++) {
          const cur = projectedDays[i];
          const prev = projectedDays[Math.max(0, i - 1)];
          const next = projectedDays[Math.min(projectedDays.length - 1, i + 1)];
          let tx = next.x - prev.x;
          let ty = next.y - prev.y;
          const tLen = Math.hypot(tx, ty);
          if (tLen > 0.001) {
            tx /= tLen;
            ty /= tLen;
          } else {
            tx = 1;
            ty = 0;
          }
          // Prefer upper normal (-ty, tx) oriented toward top of screen (ny <= 0)
          let nx = -ty;
          let ny = tx;
          if (ny > 0) {
            nx = -nx;
            ny = -ny;
          }

          const isStart = cur.dayOffset === 0;
          const isEnd = cur.dayOffset === trail.days;
          const dotR = isStart ? 4.0 : isEnd ? 3.4 : 3.0;

          // Contrasting ring halo
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = haloColor;
          ctx.beginPath();
          ctx.arc(cur.x, cur.y, dotR + 1.6, 0, Math.PI * 2);
          ctx.fill();

          // Daily dot marker
          ctx.fillStyle = trailColor;
          ctx.beginPath();
          ctx.arc(cur.x, cur.y, dotR, 0, Math.PI * 2);
          ctx.fill();

          // Start day (today) outer emphasis ring
          if (isStart) {
            ctx.strokeStyle = trailColor;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.arc(cur.x, cur.y, dotR + 3.4, 0, Math.PI * 2);
            ctx.stroke();
          }

          labelPts.push({
            dayOffset: cur.dayOffset,
            dateLabel: cur.dateLabel,
            x: cur.x,
            y: cur.y,
            nx,
            ny,
          });
        }

        if (labelPts.length > 0) {
          trailLabelDraws.push({
            trailColor,
            textColor,
            haloColor,
            bodyKoName: formatObjectDisplayName(trail.koName, bodyId, bodyId, nameLang),
            pts: labelPts,
          });
        }
      }
      ctx.restore();
    }

    const sunBody = solarBodies.find((b) => b.id === 'Sun');
    const planetRenderer = getPlanetRenderer();

    // Compute exact 3D Galilean & Saturnian satellite states for transits, shadow transits, occultations & eclipses
    const jupSysState = computeJupiterSystem(obsTimeMs);
    const jupMoonStateMap = new Map<string, GalileanMoonState>(
      jupSysState.moons.map((gm) => [gm.id as string, gm])
    );
    const jupShadowUniforms: Array<[number, number, number, number]> = jupSysState.moons
      .filter((gm) => gm.isShadowTransiting)
      .map((gm) => [gm.pBody[0], gm.pBody[1], gm.pBody[2], gm.radiusRj]);

    const satSysState = computeSaturnSystem(obsTimeMs);
    const satMoonStateMap = new Map<string, SaturnMoonState>(
      satSysState.moons.map((sm) => [sm.id as string, sm])
    );
    const satShadowUniforms: Array<[number, number, number, number]> = satSysState.moons
      .filter((sm) => sm.isShadowTransiting)
      .map((sm) => [sm.pBody[0], sm.pBody[1], sm.pBody[2], sm.radiusRs]);

    // Z-order Jupiter's 4 Galilean moons and Saturn's 6 major moons around their host planets:
    // behind host (z > 0) BEFORE host, in-front (z <= 0) AFTER host
    const galileanBodies = solarBodies.filter(
      (b) => b.group === 'moon' && b.parentId === 'Jupiter' && jupMoonStateMap.has(b.id)
    );
    const saturnianBodies = solarBodies.filter(
      (b) => b.group === 'moon' && b.parentId === 'Saturn' && satMoonStateMap.has(b.id)
    );
    const orderedSolarBodies: typeof solarBodies = [];
    for (const b of solarBodies) {
      if (
        (b.group === 'moon' && b.parentId === 'Jupiter' && jupMoonStateMap.has(b.id)) ||
        (b.group === 'moon' && b.parentId === 'Saturn' && satMoonStateMap.has(b.id))
      ) {
        continue;
      }
      if (b.id === 'Jupiter') {
        for (const gb of galileanBodies) {
          const gm = jupMoonStateMap.get(gb.id);
          if (gm && gm.z > 0) orderedSolarBodies.push(gb);
        }
        orderedSolarBodies.push(b);
        for (const gb of galileanBodies) {
          const gm = jupMoonStateMap.get(gb.id);
          if (!gm || gm.z <= 0) orderedSolarBodies.push(gb);
        }
      } else if (b.id === 'Saturn') {
        for (const sb of saturnianBodies) {
          const sm = satMoonStateMap.get(sb.id);
          if (sm && sm.z > 0) orderedSolarBodies.push(sb);
        }
        orderedSolarBodies.push(b);
        for (const sb of saturnianBodies) {
          const sm = satMoonStateMap.get(sb.id);
          if (!sm || sm.z <= 0) orderedSolarBodies.push(sb);
        }
      } else {
        orderedSolarBodies.push(b);
      }
    }

    ctx.save();
    for (const body of orderedSolarBodies) {
      if (!isSolarGroupVisible(body.group)) continue;
      const isSelected = selected?.kind === 'planet' && selected.data.id === body.id;
      const isPlanetaryMoon = body.group === 'moon' && body.id !== 'Moon';
      const moonPhenomState = isPlanetaryMoon
        ? jupMoonStateMap.get(body.id) ?? satMoonStateMap.get(body.id) ?? null
        : null;
      const isComet = body.group === 'comet';
      const isAsteroid = body.group === 'asteroid';
      const isMinorBody = body.group === 'dwarf' || isAsteroid;

      // Occulted Galilean & Saturnian moons are physically hidden behind their host planet's disc
      if (moonPhenomState?.isOcculted) continue;

      // Visibility gating so wide-field views stay clean while zoomed/selected targets shine
      if (isPlanetaryMoon && !isSelected && view.fsz > 12) continue;
      if (isComet) {
        // Fast pre-check before computing horizon altitude
        if (!isCometVisibleByFilter(body, layers)) continue;
      }
      if (isAsteroid && !isSelected) {
        if (!isAsteroidVisibleByFilter(body, layers)) continue;
      }
      if (isMinorBody && !isSelected) {
        const isMpcExtra = body.id.startsWith('MPC_');
        if (isMpcExtra) {
          if (view.fsz > 55 && body.mag > Math.min(magLimit, 9.8)) continue;
          if (view.fsz > 15 && body.mag > magLimit + 0.8) continue;
        } else if (view.fsz > 65 && body.mag > magLimit + 2.0) {
          continue;
        }
      }

      const projMargin = Math.max(80, Math.min(width, height) * 0.52);
      const pt = projectStereographic(body.ra, body.dec, proj, projMargin);
      if (!pt) continue;

      let dimmed = false;
      let bodyExtAlpha = 1.0;
      const needCometAlt = isComet && (layers.cometHideBelowHorizon ?? false);
      const needAsteroidAlt = isAsteroid && !isSelected && (layers.asteroidHideBelowHorizon ?? false);
      if (altFilterActive || extActive || needCometAlt || needAsteroidAlt) {
        const hz = equatorialToHorizontal(body.ra, body.dec, lstDeg, observer.lat);
        if (needCometAlt && !isCometVisibleByFilter(body, layers, hz.altDeg)) {
          continue;
        }
        if (needAsteroidAlt && !isAsteroidVisibleByFilter(body, layers, hz.altDeg)) {
          continue;
        }
        if (altFilterActive && hz.altDeg < observer.minAltitudeDeg) {
          if (!observer.highlightAboveMinAlt) continue;
          dimmed = true;
        }
        if (extActive && !isSelected) {
          const bExt = computeAtmosphericExtinctionMag(hz.altDeg, extK);
          if (bExt > 0.15) {
            const minA = body.id === 'Sun' || body.id === 'Moon' ? 0.52 : 0.24;
            bodyExtAlpha = Math.max(minA, Math.pow(10, -0.16 * bExt));
          }
        }
      }

      // True physical angular radius in pixels from equatorial radius (km) / geocentric distance (AU)
      const BODY_RADIUS_KM: Record<string, number> = {
        Sun: 696340,
        Moon: 1737.4,
        Mercury: 2439.7,
        Venus: 6051.8,
        Mars: 3389.5,
        Jupiter: 71492,
        Saturn: 60268,
        Uranus: 25559,
        Neptune: 24764,
        Phobos: 11.27,
        Deimos: 6.2,
        Io: 1821.6,
        Europa: 1560.8,
        Ganymede: 2634.1,
        Callisto: 2410.3,
        Titan: 2574.7,
        Rhea: 763.8,
        Dione: 561.4,
        Tethys: 531.1,
        Enceladus: 252.1,
        Iapetus: 734.5,
        Titania: 788.4,
        Oberon: 761.4,
        Triton: 1353.4,
        Charon: 606.0,
      };
      const kmRad = BODY_RADIUS_KM[body.id] ?? 0;
      const distKm = Math.max(1e5, body.distAu * 149597870.7);
      const trueRadiusDeg =
        kmRad > 0 ? Math.asin(Math.min(0.99, kmRad / distKm)) * RAD2DEG : 0;
      const trueRadiusPx =
        trueRadiusDeg > 0
          ? proj.scale * projectRadialFactor(trueRadiusDeg * DEG2RAD, proj.projD, proj.projection)
          : 0;

      const minIconR =
        body.id === 'Sun'
          ? 9.5
          : body.id === 'Moon'
          ? 8.5
          : body.id === 'Jupiter' || body.id === 'Venus'
          ? 5.8
          : body.id === 'Saturn' || body.id === 'Mars'
          ? 5.0
          : isPlanetaryMoon
          ? 2.6
          : isComet
          ? Math.max(3.4, Math.min(6.2, 5.8 - Math.max(0, body.mag - 4) * 0.22))
          : isMinorBody
          ? 3.4
          : 4.0;

      const maxDiskR = Math.min(width, height) * 0.46;
      const baseR =
        layers.showPlanetSurface && !isMinorBody && !isComet
          ? Math.min(maxDiskR, Math.max(minIconR, trueRadiusPx))
          : minIconR * (isMinorBody || isPlanetaryMoon || isComet ? 1.0 : 0.85);

      const fillColor =
        theme === 'red'
          ? '#EF4444'
          : theme === 'white'
          ? body.id === 'Sun'
            ? '#B45309'
            : body.group === 'dwarf'
            ? '#7C3AED'
            : body.group === 'asteroid'
            ? '#047857'
            : body.group === 'comet'
            ? '#0E7490'
            : '#1D4ED8'
          : body.color;

      const eclipseAlpha = moonPhenomState?.isEclipsed ? 0.24 : 1.0;
      ctx.globalAlpha = (dimmed ? 0.2 : 1.0) * bodyExtAlpha * eclipseAlpha;

      if (isComet) {
        drawCometVisualization({
          ctx,
          body,
          pt,
          baseR,
          isSelected,
          theme,
          fovDeg: view.fsz,
          pxPerDeg,
          projectSkyPoint: (raDeg, decDeg) =>
            projectStereographic(raDeg, decDeg, proj, projMargin + 120),
        });
      } else if (isMinorBody) {
        // Distinct diamond reticle + core for Dwarf Planets & Asteroids
        const dr = baseR + 1.4;
        ctx.save();
        ctx.strokeStyle = fillColor;
        ctx.lineWidth = isSelected ? 1.6 : 1.15;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - dr);
        ctx.lineTo(pt.x + dr, pt.y);
        ctx.lineTo(pt.x, pt.y + dr);
        ctx.lineTo(pt.x - dr, pt.y);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (isPlanetaryMoon) {
        // Crisp planetary moon disk (scales accurately at planetary zoom; transiting moons stand out against cloud bands)
        ctx.save();
        ctx.strokeStyle = moonPhenomState?.isTransiting
          ? theme === 'white'
            ? 'rgba(15, 23, 42, 0.85)'
            : 'rgba(5, 8, 16, 0.85)'
          : palette.starHaloStroke;
        ctx.lineWidth = moonPhenomState?.isTransiting ? 1.25 : 1.0;
        const moonR = isSelected ? Math.max(3.4, baseR) : baseR;
        if (moonPhenomState?.isEclipsed) {
          ctx.fillStyle = theme === 'red' ? '#7F1D1D' : '#64748B';
        } else if (moonR >= 6 && theme !== 'red') {
          const mg = ctx.createRadialGradient(
            pt.x - moonR * 0.25,
            pt.y - moonR * 0.25,
            moonR * 0.1,
            pt.x,
            pt.y,
            moonR
          );
          mg.addColorStop(0, '#FFFFFF');
          mg.addColorStop(0.55, fillColor);
          mg.addColorStop(1, 'rgba(15, 23, 42, 0.8)');
          ctx.fillStyle = mg;
        } else {
          ctx.fillStyle = fillColor;
        }
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, moonR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (layers.showPlanetSurface) {
        // Atmospheric / photospheric glow
        if ((theme === 'dark' || theme === 'red') && !dimmed && (body.id === 'Sun' || body.id === 'Moon' || body.mag < 0)) {
          const glowR = baseR * (body.id === 'Sun' ? 2.15 : 1.55);
          const grad = ctx.createRadialGradient(pt.x, pt.y, baseR * 0.55, pt.x, pt.y, glowR);
          if (theme === 'red') {
            grad.addColorStop(0, body.id === 'Sun' ? 'rgba(220, 38, 38, 0.45)' : 'rgba(185, 28, 28, 0.18)');
          } else {
            grad.addColorStop(0, body.id === 'Sun' ? 'rgba(253, 210, 71, 0.52)' : 'rgba(226, 232, 240, 0.2)');
          }
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, glowR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Compute exact local Celestial North & East screen unit vectors at body's position
        // (automatically honors Equatorial/Horizontal rotation and flipH/flipV mirrors)
        const epsDeg = Math.min(0.05, Math.max(0.0004, view.fsz * 0.004));
        const northDec = Math.min(89.95, body.dec + epsDeg);
        const ptN = projectStereographicRaw(body.ra, northDec, proj);
        const cosDecSafe = Math.max(0.05, Math.cos(body.dec * DEG2RAD));
        const ptE = projectStereographicRaw((body.ra + epsDeg / cosDecSafe) % 360, body.dec, proj);

        let skyNorthX = 0;
        let skyNorthY = -1;
        let skyEastX = -1;
        let skyEastY = 0;
        if (ptN) {
          const ndx = ptN.x - pt.x;
          const ndy = ptN.y - pt.y;
          const nlen = Math.hypot(ndx, ndy);
          if (nlen > 1e-6) {
            skyNorthX = ndx / nlen;
            skyNorthY = ndy / nlen;
          }
        }
        if (ptE) {
          const edx = ptE.x - pt.x;
          const edy = ptE.y - pt.y;
          const elen = Math.hypot(edx, edy);
          if (elen > 1e-6) {
            skyEastX = edx / elen;
            skyEastY = edy / elen;
          }
        }

        const rendered3D = planetRenderer.drawBodyToCanvas2D(
          ctx,
          body,
          sunBody,
          pt.x,
          pt.y,
          baseR,
          skyNorthX,
          skyNorthY,
          skyEastX,
          skyEastY,
          obsTimeMs,
          theme,
          body.id === 'Jupiter'
            ? jupShadowUniforms
            : body.id === 'Saturn'
            ? satShadowUniforms
            : undefined
        );

        // Compute Jupiter screen basis for 2D fallback shadow transits & zoomed shadow labels
        const jupPaRad = body.id === 'Jupiter' ? jupSysState.northPolePaDeg * DEG2RAD : 0;
        const jupCosP = Math.cos(jupPaRad);
        const jupSinP = Math.sin(jupPaRad);
        const jupNorthX = skyNorthX * jupCosP + skyEastX * jupSinP;
        const jupNorthY = skyNorthY * jupCosP + skyEastY * jupSinP;
        const jupWestX = -skyEastX * jupCosP + skyNorthX * jupSinP;
        const jupWestY = -skyEastY * jupCosP + skyNorthY * jupSinP;

        if (body.id === 'Jupiter' && layers.showSolarSystemLabels && !dimmed && baseR >= 18) {
          const solarCustomCol =
            theme !== 'red' &&
            layers.solarSystemLabelColor &&
            /^#[0-9A-Fa-f]{6}$/.test(layers.solarSystemLabelColor)
              ? layers.solarSystemLabelColor
              : '';
          const solarLabelAlpha = Math.max(0.05, Math.min(1, layers.solarSystemLabelOpacity ?? 1));
          for (const gm of jupSysState.moons) {
            if (!gm.isShadowTransiting || gm.shadowX === null || gm.shadowY === null) continue;
            const sx = pt.x + (gm.shadowX * jupWestX + gm.shadowY * jupNorthX) * baseR;
            const sy = pt.y + (gm.shadowX * jupWestY + gm.shadowY * jupNorthY) * baseR;
            if (sx >= 0 && sx <= width && sy >= 0 && sy <= height) {
              const shText =
                nameLang === 'en' ? `${gm.name} Sh` : `${gm.koName} 영`;
              labelCandidates.push({
                priority: -465,
                text: shText,
                x: sx,
                y: sy,
                radius: Math.max(3, baseR * Math.max(gm.radiusRj, 0.032) + 2),
                color: solarCustomCol || palette.solarSystemLabel,
                alpha: isSensorPhoto ? 1 : solarLabelAlpha,
                font: '600 9.5px "Pretendard", "IBM Plex Sans", sans-serif',
                kind: 'solar',
                isImportant: true,
                ignoreCircularObstacles: true,
              });
            }
          }
        }

        if (!rendered3D) {
        // Fallback 2D vector planet surface while WebGL textures load
        // Saturn back-half ring (drawn behind planet disk)
        if (body.id === 'Saturn') {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(-0.36);
          ctx.strokeStyle = theme === 'red' ? 'rgba(239,68,68,0.75)' : theme === 'white' ? '#64748B' : '#E5D1A0';
          ctx.lineWidth = Math.max(1.6, baseR * 0.34);
          ctx.beginPath();
          ctx.ellipse(0, 0, baseR * 2.1, baseR * 0.62, 0, Math.PI, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = theme === 'dark' ? 'rgba(10,14,24,0.65)' : 'rgba(0,0,0,0.28)';
          ctx.lineWidth = Math.max(0.6, baseR * 0.08);
          ctx.beginPath();
          ctx.ellipse(0, 0, baseR * 2.15, baseR * 0.63, 0, Math.PI, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Clipped procedural planetary / lunar surface rendering
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, baseR, 0, Math.PI * 2);
        ctx.clip();

        if (body.id === 'Sun') {
          const sunGrad = ctx.createRadialGradient(
            pt.x - baseR * 0.15,
            pt.y - baseR * 0.15,
            baseR * 0.1,
            pt.x,
            pt.y,
            baseR
          );
          if (theme === 'red') {
            sunGrad.addColorStop(0, '#FCA5A5');
            sunGrad.addColorStop(0.7, '#EF4444');
            sunGrad.addColorStop(1, '#7F1D1D');
          } else {
            sunGrad.addColorStop(0, '#FFFBEB');
            sunGrad.addColorStop(0.55, '#FDE047');
            sunGrad.addColorStop(0.88, '#F59E0B');
            sunGrad.addColorStop(1, '#C2410C');
          }
          ctx.fillStyle = sunGrad;
          ctx.fillRect(pt.x - baseR, pt.y - baseR, baseR * 2, baseR * 2);
        } else if (body.id === 'Moon') {
          // Bright lunar highlands base with limb darkening
          const moonGrad = ctx.createRadialGradient(
            pt.x - baseR * 0.2,
            pt.y - baseR * 0.2,
            baseR * 0.1,
            pt.x,
            pt.y,
            baseR
          );
          if (theme === 'red') {
            moonGrad.addColorStop(0, '#FCA5A5');
            moonGrad.addColorStop(1, '#991B1B');
          } else {
            moonGrad.addColorStop(0, '#F1F5F9');
            moonGrad.addColorStop(0.72, '#CBD5E1');
            moonGrad.addColorStop(1, '#94A3B8');
          }
          ctx.fillStyle = moonGrad;
          ctx.fillRect(pt.x - baseR, pt.y - baseR, baseR * 2, baseR * 2);

          // Lunar maria (Imbrium, Serenitatis, Tranquillitatis, Procellarum, Crisium)
          ctx.fillStyle =
            theme === 'red'
              ? 'rgba(69, 10, 10, 0.55)'
              : theme === 'white'
              ? 'rgba(51, 65, 85, 0.34)'
              : 'rgba(71, 85, 105, 0.52)';
          const maria: [number, number, number, number][] = [
            [-0.25, -0.22, 0.34, 0.28], // Mare Imbrium
            [0.2, -0.18, 0.22, 0.2],    // Mare Serenitatis
            [0.32, 0.08, 0.24, 0.2],    // Mare Tranquillitatis
            [-0.42, 0.12, 0.28, 0.36],  // Oceanus Procellarum
            [0.58, -0.08, 0.13, 0.15],  // Mare Crisium
            [-0.08, 0.32, 0.22, 0.16],  // Mare Nubium
          ];
          for (const [mx, my, rx, ry] of maria) {
            ctx.beginPath();
            ctx.ellipse(pt.x + mx * baseR, pt.y + my * baseR, rx * baseR, ry * baseR, 0.25, 0, Math.PI * 2);
            ctx.fill();
          }

          // Bright Tycho crater & subtle ray spot when disk is medium/large
          if (baseR >= 10) {
            ctx.fillStyle = theme === 'red' ? 'rgba(254,202,202,0.55)' : 'rgba(255,255,255,0.55)';
            ctx.beginPath();
            ctx.arc(pt.x - baseR * 0.12, pt.y + baseR * 0.58, Math.max(1.2, baseR * 0.08), 0, Math.PI * 2);
            ctx.fill();
          }

          // Astronomical lunar phase terminator shadow
          if (body.phasePct < 96) {
            const shadowFill =
              theme === 'white' ? 'rgba(15, 23, 42, 0.55)' : 'rgba(5, 8, 16, 0.78)';
            ctx.fillStyle = shadowFill;
            const litFrac = Math.max(0.02, Math.min(0.98, body.phasePct / 100));
            const k = (litFrac - 0.5) * 2; // -1 (new) .. +1 (full)
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, baseR + 0.5, Math.PI * 0.5, Math.PI * 1.5);
            const termRx = Math.abs(k) * baseR;
            ctx.ellipse(pt.x, pt.y, termRx, baseR + 0.5, 0, Math.PI * 1.5, Math.PI * 0.5, k > 0);
            ctx.closePath();
            ctx.fill();
          }
        } else if (body.id === 'Jupiter') {
          ctx.fillStyle = theme === 'red' ? '#DC2626' : '#EDE0C4';
          ctx.fillRect(pt.x - baseR, pt.y - baseR, baseR * 2, baseR * 2);
          // Multi-zone atmospheric cloud belts (NPR, NTB, NEB, EZ, SEB, STB, SPR)
          const bands: [number, number, string][] = [
            [-1.0, 0.28, theme === 'red' ? '#7F1D1D' : '#8A735A'],
            [-0.64, 0.11, theme === 'red' ? '#991B1B' : '#B58D65'],
            [-0.46, 0.10, theme === 'red' ? '#B91C1C' : '#D4B68C'],
            [-0.34, 0.22, theme === 'red' ? '#7F1D1D' : '#A95D38'],
            [-0.12, 0.20, theme === 'red' ? '#EF4444' : '#F4EAD2'],
            [0.08, 0.25, theme === 'red' ? '#7F1D1D' : '#9E4F2F'],
            [0.39, 0.10, theme === 'red' ? '#991B1B' : '#BC956B'],
            [0.56, 0.14, theme === 'red' ? '#991B1B' : '#9B7C5E'],
            [0.72, 0.30, theme === 'red' ? '#7F1D1D' : '#7E6852'],
          ];
          for (const [by, bh, col] of bands) {
            ctx.fillStyle = col;
            ctx.fillRect(pt.x - baseR, pt.y + by * baseR, baseR * 2, bh * baseR);
          }
          // Great Red Spot with subtle pale hollow collar
          ctx.fillStyle = theme === 'red' ? '#FCA5A5' : '#F3E5CA';
          ctx.beginPath();
          ctx.ellipse(pt.x + baseR * 0.24, pt.y + baseR * 0.25, baseR * 0.24, baseR * 0.14, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = theme === 'red' ? '#DC2626' : '#C2461C';
          ctx.beginPath();
          ctx.ellipse(pt.x + baseR * 0.24, pt.y + baseR * 0.25, baseR * 0.19, baseR * 0.105, 0, 0, Math.PI * 2);
          ctx.fill();
          // 3D spherical limb darkening
          const limbGrad = ctx.createRadialGradient(
            pt.x - baseR * 0.18,
            pt.y - baseR * 0.15,
            baseR * 0.35,
            pt.x,
            pt.y,
            baseR
          );
          limbGrad.addColorStop(0, 'rgba(255,255,255,0.06)');
          limbGrad.addColorStop(0.68, 'rgba(0,0,0,0)');
          limbGrad.addColorStop(1, 'rgba(12,10,8,0.58)');
          ctx.fillStyle = limbGrad;
          ctx.fillRect(pt.x - baseR, pt.y - baseR, baseR * 2, baseR * 2);

          // 2D fallback Galilean moon shadow transits on Jupiter's disc
          if (baseR >= 7) {
            for (const gm of jupSysState.moons) {
              if (!gm.isShadowTransiting || gm.shadowX === null || gm.shadowY === null) continue;
              const sx = pt.x + (gm.shadowX * jupWestX + gm.shadowY * jupNorthX) * baseR;
              const sy = pt.y + (gm.shadowX * jupWestY + gm.shadowY * jupNorthY) * baseR;
              const sr = Math.max(1.4, baseR * Math.max(gm.radiusRj, 0.032));
              ctx.fillStyle = theme === 'red' ? 'rgba(20, 0, 0, 0.94)' : 'rgba(3, 5, 10, 0.94)';
              ctx.beginPath();
              ctx.arc(sx, sy, sr, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else if (body.id === 'Mars') {
          const marsGrad = ctx.createRadialGradient(
            pt.x - baseR * 0.25,
            pt.y - baseR * 0.25,
            baseR * 0.1,
            pt.x,
            pt.y,
            baseR
          );
          marsGrad.addColorStop(0, theme === 'red' ? '#F87171' : '#F28B50');
          marsGrad.addColorStop(1, theme === 'red' ? '#7F1D1D' : '#9A3412');
          ctx.fillStyle = marsGrad;
          ctx.fillRect(pt.x - baseR, pt.y - baseR, baseR * 2, baseR * 2);
          // Dark basaltic albedo patch + north polar ice cap
          ctx.fillStyle = 'rgba(67, 20, 7, 0.45)';
          ctx.beginPath();
          ctx.ellipse(pt.x + baseR * 0.1, pt.y + baseR * 0.08, baseR * 0.45, baseR * 0.26, -0.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = theme === 'red' ? 'rgba(254,202,202,0.75)' : 'rgba(248,250,252,0.85)';
          ctx.beginPath();
          ctx.ellipse(pt.x, pt.y - baseR * 0.82, baseR * 0.36, baseR * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (body.id === 'Saturn') {
          const satGrad = ctx.createLinearGradient(pt.x, pt.y - baseR, pt.x, pt.y + baseR);
          satGrad.addColorStop(0, theme === 'red' ? '#991B1B' : '#B9A06B');
          satGrad.addColorStop(0.35, theme === 'red' ? '#EF4444' : '#F3E3B5');
          satGrad.addColorStop(0.65, theme === 'red' ? '#DC2626' : '#D9BE82');
          satGrad.addColorStop(1, theme === 'red' ? '#7F1D1D' : '#9B8454');
          ctx.fillStyle = satGrad;
          ctx.fillRect(pt.x - baseR, pt.y - baseR, baseR * 2, baseR * 2);
          const satLimb = ctx.createRadialGradient(
            pt.x - baseR * 0.15,
            pt.y - baseR * 0.15,
            baseR * 0.35,
            pt.x,
            pt.y,
            baseR
          );
          satLimb.addColorStop(0, 'rgba(255,255,255,0.06)');
          satLimb.addColorStop(0.7, 'rgba(0,0,0,0)');
          satLimb.addColorStop(1, 'rgba(15,12,8,0.5)');
          ctx.fillStyle = satLimb;
          ctx.fillRect(pt.x - baseR, pt.y - baseR, baseR * 2, baseR * 2);
        } else {
          // Mercury, Venus, Uranus, Neptune shaded sphere
          const sphGrad = ctx.createRadialGradient(
            pt.x - baseR * 0.28,
            pt.y - baseR * 0.28,
            baseR * 0.1,
            pt.x,
            pt.y,
            baseR
          );
          sphGrad.addColorStop(0, theme === 'red' ? '#FCA5A5' : '#FFFFFF');
          sphGrad.addColorStop(0.42, fillColor);
          sphGrad.addColorStop(1, theme === 'red' ? '#450A0A' : 'rgba(15, 23, 42, 0.78)');
          ctx.fillStyle = sphGrad;
          ctx.fillRect(pt.x - baseR, pt.y - baseR, baseR * 2, baseR * 2);
        }

        ctx.restore();

        // Subtle sphere outline
        ctx.strokeStyle = palette.starHaloStroke;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, baseR, 0, Math.PI * 2);
        ctx.stroke();

        // Saturn front-half ring (crosses in front of globe)
        if (body.id === 'Saturn') {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(-0.36);
          ctx.strokeStyle = theme === 'red' ? 'rgba(248,113,113,0.9)' : theme === 'white' ? '#475569' : '#F5E4B8';
          ctx.lineWidth = Math.max(1.6, baseR * 0.34);
          ctx.beginPath();
          ctx.ellipse(0, 0, baseR * 2.1, baseR * 0.62, 0, 0, Math.PI);
          ctx.stroke();
          ctx.restore();
        }

        // Uranus delicate tilted ring when zoomed
        if (body.id === 'Uranus' && view.fsz <= 25) {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(1.1);
          ctx.strokeStyle = theme === 'red' ? 'rgba(248,113,113,0.45)' : 'rgba(165,243,252,0.55)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.ellipse(0, 0, baseR * 1.85, baseR * 0.45, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        } // end fallback !rendered3D

      } else {
        // Classic schematic star-atlas planet symbol (surface rendering OFF)
        if (body.id === 'Saturn') {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(-0.38);
          ctx.strokeStyle = fillColor;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.ellipse(0, 0, baseR * 2.0, baseR * 0.6, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = palette.starHaloStroke;
        ctx.lineWidth = 1.2;
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, baseR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Register solid major solar-system discs (Sun, Moon, planets) as occluders for background star/DSO labels & hit-targets
      if (!isMinorBody && !isComet && !isPlanetaryMoon && baseR >= 3) {
        occludingBodyDiscs.push({
          id: body.id,
          x: pt.x,
          y: pt.y,
          r: baseR + 1.5,
        });
        placer.registerCircularObstacle(pt.x, pt.y, baseR + 2);
      }

      targets.push({
        kind: 'planet',
        id: body.id,
        x: pt.x,
        y: pt.y,
        radius: Math.max(isPlanetaryMoon ? 7 : 10, baseR + 4),
        mag: isMinorBody || isComet || isPlanetaryMoon ? body.mag : Math.min(body.mag, -3),
        item: { kind: 'planet', data: body },
      });

      const isOnScreenSolar = pt.x >= 0 && pt.x <= width && pt.y >= 0 && pt.y <= height;
      if (isOnScreenSolar) visibleSolarCount++;
      if (layers.showSolarSystemLabels && !dimmed && isOnScreenSolar) {
        const solarCustomColor =
          theme !== 'red' &&
          layers.solarSystemLabelColor &&
          /^#[0-9A-Fa-f]{6}$/.test(layers.solarSystemLabelColor)
            ? layers.solarSystemLabelColor
            : '';
        const solarLabelAlpha = Math.max(0.05, Math.min(1, layers.solarSystemLabelOpacity ?? 1));
        const labelColor =
          solarCustomColor ||
          (theme === 'red'
            ? palette.solarSystemLabel
            : theme === 'white'
            ? body.group === 'comet'
              ? palette.dsoColor.PN
              : palette.solarSystemLabel
            : body.group === 'dwarf'
            ? '#D8B4FE'
            : body.group === 'asteroid'
            ? '#6EE7B7'
            : body.group === 'comet'
            ? '#67E8F9'
            : isPlanetaryMoon
            ? palette.starLabel
            : palette.solarSystemLabel);
        const baseDisplayName = formatObjectDisplayName(body.koName, body.name, body.id, nameLang);
        const phenomSuffix =
          moonPhenomState && view.fsz <= 3
            ? moonPhenomState.isTransiting
              ? nameLang === 'en'
                ? ' (Tr)'
                : ' (경과)'
              : moonPhenomState.isEclipsed
              ? nameLang === 'en'
                ? ' (Ecl)'
                : ' (식)'
              : ''
            : '';
        const solarDisplayName = `${baseDisplayName}${phenomSuffix}`;
        const isSolarHovered = hoveredId === body.id;
        const inSolarSession = sessionIds.has(body.id);
        labelCandidates.push({
          priority: isSelected
            ? -1000
            : isSolarHovered
            ? -850
            : inSolarSession
            ? -470 + body.mag * 0.2
            : body.mag - 5.5,
          text: solarDisplayName,
          x: pt.x,
          y: pt.y,
          radius: baseR + 3,
          color: labelColor,
          alpha: isSensorPhoto ? 1 : solarLabelAlpha,
          font:
            isMinorBody || isComet || isPlanetaryMoon
              ? '500 10px "Pretendard", "IBM Plex Sans", sans-serif'
              : '600 11px "Pretendard", "IBM Plex Sans", sans-serif',
          kind: 'solar',
          mag: body.mag,
          isImportant:
            isSelected ||
            isSolarHovered ||
            inSolarSession ||
            (!isMinorBody && !isPlanetaryMoon) ||
            Boolean(moonPhenomState?.isTransiting),
          ignoreCircularObstacles: Boolean(moonPhenomState?.isTransiting) || (!isMinorBody && !isComet && !isPlanetaryMoon),
        });
      }
    }
    ctx.restore();

    // 8b-1. Daily date labels for active 10-day trajectories (rendered cleanly above markers)
    if (trailLabelDraws.length > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];

      const boxesOverlap = (
        a: { x1: number; y1: number; x2: number; y2: number },
        b: { x1: number; y1: number; x2: number; y2: number }
      ) => !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);

      for (const group of trailLabelDraws) {
        // Prioritize start day (0) and end day (last), then intermediate days in chronological order
        const indices: number[] = [];
        if (group.pts.length > 0) indices.push(0);
        if (group.pts.length > 1) indices.push(group.pts.length - 1);
        for (let i = 1; i < group.pts.length - 1; i++) indices.push(i);

        for (const idx of indices) {
          const p = group.pts[idx];
          if (p.x < -30 || p.x > width + 30 || p.y < -20 || p.y > height + 20) continue;

          const isStart = p.dayOffset === 0;
          const labelText = isStart ? `${group.bodyKoName} ${p.dateLabel}` : p.dateLabel;
          ctx.font = isStart
            ? '700 10.5px "IBM Plex Mono", "Pretendard", monospace'
            : '600 10px "IBM Plex Mono", "Pretendard", monospace';
          const textW = ctx.measureText(labelText).width;
          const textH = 12;

          // Candidate offset vectors: alternate preferred normal side by parity to keep dense tracks tidy
          const prefSign = idx % 2 === 0 ? 1 : -1;
          const candidates: [number, number][] = [
            [p.nx * prefSign * 14, p.ny * prefSign * 14],
            [-p.nx * prefSign * 14, -p.ny * prefSign * 14],
            [p.nx * prefSign * 24, p.ny * prefSign * 24],
            [-p.nx * prefSign * 24, -p.ny * prefSign * 24],
            [0, -16],
            [0, 16],
            [18, -14],
            [-18, 14],
          ];

          let chosen: { lx: number; ly: number; box: { x1: number; y1: number; x2: number; y2: number } } | null =
            null;
          for (const [ox, oy] of candidates) {
            const lx = p.x + ox;
            const ly = p.y + oy;
            const box = {
              x1: lx - textW / 2 - 2,
              y1: ly - textH / 2 - 1,
              x2: lx + textW / 2 + 2,
              y2: ly + textH / 2 + 1,
            };
            if (!placedBoxes.some((b) => boxesOverlap(b, box))) {
              chosen = { lx, ly, box };
              break;
            }
          }

          // Always render day 0 even if extremely zoomed out; skip colliding intermediate labels only if no slot fits
          if (!chosen) {
            if (!isStart) continue;
            const lx = p.x + p.nx * 14;
            const ly = p.y + p.ny * 14;
            chosen = {
              lx,
              ly,
              box: {
                x1: lx - textW / 2 - 2,
                y1: ly - textH / 2 - 1,
                x2: lx + textW / 2 + 2,
                y2: ly + textH / 2 + 1,
              },
            };
          }

          placedBoxes.push(chosen.box);

          // Crisp short leader tick from daily dot to label
          const dx = chosen.lx - p.x;
          const dy = chosen.ly - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 6) {
            const ux = dx / dist;
            const uy = dy / dist;
            ctx.strokeStyle = group.trailColor;
            ctx.globalAlpha = 0.6;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(p.x + ux * 4.5, p.y + uy * 4.5);
            ctx.lineTo(chosen.lx - ux * 6.5, chosen.ly - uy * 6.5);
            ctx.stroke();
          }

          // Halo stroke + crisp foreground text
          ctx.globalAlpha = 0.96;
          ctx.strokeStyle = group.haloColor;
          ctx.lineWidth = 3.2;
          ctx.strokeText(labelText, chosen.lx, chosen.ly);
          ctx.fillStyle = isStart ? group.trailColor : group.textColor;
          ctx.fillText(labelText, chosen.lx, chosen.ly);
        }
      }
      ctx.restore();
    }
  }

  // 8.5. Live Observable Supernovae (Latest Supernovae — Rochester Astronomy)
  if ((layers.showSupernovae ?? true) && catalogs.supernovae && catalogs.supernovae.length > 0) {
    const maxSnMag = layers.supernovaMaxMag ?? 17.5;
    const hideStaleSn = Boolean(layers.supernovaHideStale);
    const snSymbolOpacity = Math.max(0.05, Math.min(1, layers.dsoSymbolOpacity ?? 1));
    const snLabelOpacity = snSymbolOpacity;
    const snAccent =
      theme === 'white' ? '#C026D3' : theme === 'red' ? '#FF7B7B' : '#F472B6';
    const snCore =
      theme === 'white' ? '#9333EA' : theme === 'red' ? '#FCA5A5' : '#FEF08A';
    const snHalo =
      theme === 'white'
        ? 'rgba(255,255,255,0.92)'
        : theme === 'red'
        ? 'rgba(12,0,0,0.9)'
        : 'rgba(6,10,20,0.9)';

    ctx.save();
    ctx.font = '600 10px "IBM Plex Mono", "Noto Sans KR", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    for (const sn of catalogs.supernovae) {
      const meta = sn.supernova;
      if (!meta) continue;
      const isSelectedSn = selected?.kind === 'star' && selected.data.id === sn.id;
      if (!isSelectedSn) {
        if (sn.mag > maxSnMag + 0.01) continue;
        if (hideStaleSn && meta.isStaleOverMonth) continue;
      }

      const p = projectStereographic(sn.ra, sn.dec, proj, 30);
      if (!p) continue;

      const isBright = sn.mag <= 15.0;
      const rRing = isSelectedSn ? 10.5 : isBright ? 8.2 : 6.8;
      const rSpike = isSelectedSn ? 15.5 : isBright ? 12.2 : 10.0;

      // 4-point starburst reticle + dashed ring so supernovae stand out from field stars & host galaxies
      ctx.save();
      ctx.globalAlpha = isSelectedSn ? 1 : snSymbolOpacity;
      ctx.strokeStyle = snHalo;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rRing, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = snAccent;
      ctx.lineWidth = isSelectedSn ? 1.7 : 1.3;
      ctx.setLineDash(meta.isStaleOverMonth ? [2.5, 2.5] : []);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rRing, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4 cardinal burst ticks outside the ring
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(p.x + dx * (rRing + 1.2), p.y + dy * (rRing + 1.2));
        ctx.lineTo(p.x + dx * rSpike, p.y + dy * rSpike);
        ctx.stroke();
      }

      // Bright central star core
      ctx.fillStyle = snCore;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isBright ? 2.8 : 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Label linked to unified DSO toggle & opacity (always shown when selected)
      if (isSelectedSn || (layers.showDso && (sn.mag <= 15.5 || view.fsz <= 95))) {
        const hostTag =
          meta.hostGalaxy &&
          meta.hostGalaxy.toLowerCase() !== 'none' &&
          meta.hostGalaxy.toLowerCase() !== 'anonymous' &&
          meta.hostGalaxy.toLowerCase() !== 'anonymous galaxy' &&
          view.fsz <= 45
            ? ` · ${meta.hostGalaxy}`
            : '';
        const lbl = `${meta.displayName} (${sn.mag.toFixed(1)}m${
          meta.isStaleOverMonth ? '*' : ''
        })${hostTag}`;
        const lx = p.x + rSpike + 3.5;
        const ly = p.y - 1;
        ctx.save();
        ctx.globalAlpha = isSelectedSn ? 1 : snLabelOpacity;
        ctx.lineWidth = 3.0;
        ctx.strokeStyle = snHalo;
        ctx.strokeText(lbl, lx, ly);
        ctx.fillStyle = snAccent;
        ctx.fillText(lbl, lx, ly);
        ctx.restore();
      }

      targets.push({
        kind: 'star',
        id: sn.id,
        x: p.x,
        y: p.y,
        radius: Math.max(11, rRing + 3),
        mag: Math.min(sn.mag, 4.5), // Prioritize clicking supernovae near host galaxies
        item: { kind: 'star', data: sn },
      });
    }
    ctx.restore();
  }

  // 9. Star-Hopping Guide Path(s) — supports multi-route pointers (e.g., Dubhe & Navi -> Polaris)
  let activeStarHop: StarHopGuide | null = null;
  if (optics.showStarHop && selected) {
    const targetRa = selected.data.ra;
    const targetDec = selected.data.dec;
    const isEnTarget = nameLang === 'en';
    const targetLabel =
      selected.kind === 'dso'
        ? selected.data.id
        : selected.kind === 'planet'
        ? isEnTarget
          ? selected.data.name || selected.data.koName
          : selected.data.koName
        : selected.kind === 'double'
        ? isEnTarget
          ? selected.data.name || selected.data.bayer || selected.data.disc
          : selected.data.koName || selected.data.name || selected.data.bayer || selected.data.disc
        : isEnTarget
        ? selected.data.name || selected.data.bayer || selected.data.id
        : selected.data.koName || selected.data.name || selected.data.bayer || selected.data.id;

    const allHopGuides = findStarHopGuides(
      targetRa,
      targetDec,
      targetLabel,
      catalogs.brightStars,
      selected.kind === 'star' ? selected.data.id : undefined,
      selected.kind === 'star' ? selected.data.hip : undefined,
      catalogs.constellations,
      layers.constellationLineStyle,
      nameLang
    );
    const focusedAnchorId = optics.starHopAnchorStarId ?? null;
    const focusedGuide = focusedAnchorId
      ? allHopGuides.find((g) => g.fromStar.id === focusedAnchorId) ?? null
      : null;
    const hopGuides = focusedGuide
      ? [{ ...focusedGuide, isPrimary: true }]
      : allHopGuides;
    activeStarHop = hopGuides[0] ?? null;

    if (hopGuides.length > 0) {
      const toVec = (raDeg: number, decDeg: number): [number, number, number] => {
        const a = raDeg * DEG2RAD;
        const d = decDeg * DEG2RAD;
        return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
      };
      const hopHalo =
        theme === 'white'
          ? 'rgba(255,255,255,0.88)'
          : theme === 'red'
          ? 'rgba(10,0,0,0.88)'
          : 'rgba(6,10,18,0.88)';
      const hopPillBg =
        theme === 'white'
          ? 'rgba(255,255,255,0.93)'
          : theme === 'red'
          ? 'rgba(20,2,2,0.92)'
          : 'rgba(7,12,24,0.92)';

      type HopBox = { x1: number; y1: number; x2: number; y2: number };
      type HopSeg = { x1: number; y1: number; x2: number; y2: number };
      type HopCircle = { cx: number; cy: number; r: number };

      const hopBoxesOverlap = (a: HopBox, b: HopBox, pad = 0): boolean =>
        !(
          a.x2 + pad < b.x1 ||
          b.x2 + pad < a.x1 ||
          a.y2 + pad < b.y1 ||
          b.y2 + pad < a.y1
        );

      const hopBoxIntersectsCircle = (box: HopBox, c: HopCircle): boolean => {
        const closestX = Math.max(box.x1, Math.min(c.cx, box.x2));
        const closestY = Math.max(box.y1, Math.min(c.cy, box.y2));
        const dx = c.cx - closestX;
        const dy = c.cy - closestY;
        return dx * dx + dy * dy < c.r * c.r;
      };

      const hopBoxIntersectsSegment = (box: HopBox, seg: HopSeg, pad = 7): boolean => {
        const rx1 = box.x1 - pad;
        const ry1 = box.y1 - pad;
        const rx2 = box.x2 + pad;
        const ry2 = box.y2 + pad;
        if (
          Math.max(seg.x1, seg.x2) < rx1 ||
          Math.min(seg.x1, seg.x2) > rx2 ||
          Math.max(seg.y1, seg.y2) < ry1 ||
          Math.min(seg.y1, seg.y2) > ry2
        ) {
          return false;
        }
        const dx = seg.x2 - seg.x1;
        const dy = seg.y2 - seg.y1;
        let t0 = 0;
        let t1 = 1;
        const clip = (p: number, q: number): boolean => {
          if (Math.abs(p) < 1e-9) return q >= 0;
          const r = q / p;
          if (p < 0) {
            if (r > t1) return false;
            if (r > t0) t0 = r;
          } else {
            if (r < t0) return false;
            if (r < t1) t1 = r;
          }
          return true;
        };
        return (
          clip(-dx, seg.x1 - rx1) &&
          clip(dx, rx2 - seg.x1) &&
          clip(-dy, seg.y1 - ry1) &&
          clip(dy, ry2 - seg.y1)
        );
      };

      const pointToBoxDistance = (box: HopBox, px: number, py: number): number => {
        const closestX = Math.max(box.x1, Math.min(px, box.x2));
        const closestY = Math.max(box.y1, Math.min(py, box.y2));
        return Math.hypot(px - closestX, py - closestY);
      };

      const clampHopBox = (cxPill: number, cyPill: number, w: number, h: number): HopBox => {
        const bx = Math.max(8, Math.min(width - w - 8, cxPill - w / 2));
        const by = Math.max(8, Math.min(height - h - 8, cyPill - h / 2));
        return { x1: bx, y1: by, x2: bx + w, y2: by + h };
      };

      const measureHopPill = (text: string, font: string, h: number): { w: number; h: number } => {
        ctx.save();
        ctx.font = font;
        const tw = ctx.measureText(text).width;
        ctx.restore();
        return { w: tw + 12, h };
      };

      const drawHopPillBox = (
        box: HopBox,
        text: string,
        font = '600 10.5px "IBM Plex Mono", monospace'
      ) => {
        const bx = box.x1;
        const by = box.y1;
        const w = box.x2 - box.x1;
        const h = box.y2 - box.y1;
        ctx.save();
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const r = 4;
        ctx.beginPath();
        ctx.moveTo(bx + r, by);
        ctx.lineTo(bx + w - r, by);
        ctx.quadraticCurveTo(bx + w, by, bx + w, by + r);
        ctx.lineTo(bx + w, by + h - r);
        ctx.quadraticCurveTo(bx + w, by + h, bx + w - r, by + h);
        ctx.lineTo(bx + r, by + h);
        ctx.quadraticCurveTo(bx, by + h, bx, by + h - r);
        ctx.lineTo(bx, by + r);
        ctx.quadraticCurveTo(bx, by, bx + r, by);
        ctx.closePath();
        ctx.fillStyle = hopPillBg;
        ctx.fill();
        ctx.strokeStyle = palette.starHop;
        ctx.globalAlpha = 0.78;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = palette.starHop;
        ctx.fillText(text, bx + w / 2, by + h / 2 + 0.5);
        ctx.restore();
      };

      // Optional soft-avoid box for active optical FOV label so hop pills prefer open space
      const softAvoidBoxes: HopBox[] = [];
      if (
        !passOptions?.skipReticles &&
        optics.showSensorBox &&
        optics.sensorWidthDeg > 0 &&
        optics.sensorHeightDeg > 0
      ) {
        const mosaicSupported = Boolean(optics.sensorMosaicSupported);
        const mosaicMax = Math.max(1.2, Math.min(4.0, optics.sensorMosaicMaxScale ?? 2.0));
        const scaleW = mosaicSupported
          ? Math.max(1.0, Math.min(mosaicMax, optics.sensorMosaicScaleW ?? 1.0))
          : 1.0;
        const scaleH = mosaicSupported
          ? Math.max(1.0, Math.min(mosaicMax, optics.sensorMosaicScaleH ?? 1.0))
          : 1.0;
        const wPx =
          2 *
          proj.scale *
          projectRadialFactor((optics.sensorWidthDeg * scaleW * DEG2RAD) / 2, proj.projD, proj.projection);
        const hPx =
          2 *
          proj.scale *
          projectRadialFactor((optics.sensorHeightDeg * scaleH * DEG2RAD) / 2, proj.projD, proj.projection);
        if (wPx >= 20 && hPx >= 20) {
          const left = width / 2 - wPx / 2;
          const top = height / 2 - hPx / 2;
          softAvoidBoxes.push({ x1: left - 4, y1: top - 20, x2: left + 165, y2: top + 4 });
        }
      }

      const allPathSegments: HopSeg[] = [];
      const allHighlightSegments: HopSeg[] = [];
      const allCircleObstacles: HopCircle[] = [];
      const circledNums = ['①', '②', '③', '④', '⑤'];
      const isMultiGuide = hopGuides.length > 1;

      interface PendingAnchorPill {
        guideIndex: number;
        isPrimary: boolean;
        text: string;
        font: string;
        h: number;
        pStart: { x: number; y: number };
        pNext: { x: number; y: number };
      }
      interface PendingRoutePill {
        guideIndex: number;
        isPrimary: boolean;
        text: string;
        font: string;
        h: number;
        pts: { x: number; y: number }[];
        pStart: { x: number; y: number };
        pEnd: { x: number; y: number };
      }

      const pendingAnchors: PendingAnchorPill[] = [];
      const pendingRoutes: PendingRoutePill[] = [];
      const allStartPoints: { x: number; y: number }[] = [];

      ctx.save();
      ctx.strokeStyle = palette.starHop;
      ctx.font = '600 10.5px "IBM Plex Mono", monospace';

      // Pass 1: Render all constellation traces, dashed paths, reticles, arrowheads & gather obstacles
      for (let guideIdx = 0; guideIdx < hopGuides.length; guideIdx++) {
        const guide = hopGuides[guideIdx];
        const isPrimary = guide.isPrimary ?? guideIdx === 0;
        const badgePrefix = isMultiGuide ? `${circledNums[guideIdx] ?? `${guideIdx + 1}.`} ` : '';

        // 9a. Subtle luminous trace on the constellation stick-figure segments touching the starting anchor star
        if (guide.anchorSegments && guide.anchorSegments.length > 0) {
          ctx.save();
          ctx.setLineDash([]);
          ctx.strokeStyle = palette.starHop;
          ctx.globalAlpha = (theme === 'white' ? 0.34 : 0.32) * (isPrimary ? 1 : 0.62);
          ctx.lineWidth = isPrimary ? 2.1 : 1.5;
          ctx.lineCap = 'round';
          for (const seg of guide.anchorSegments) {
            const sp1 = projectStereographicRaw(seg[0], seg[1], proj);
            const sp2 = projectStereographicRaw(seg[2], seg[3], proj);
            if (!sp1 || !sp2) continue;
            if (Math.hypot(sp2.x - sp1.x, sp2.y - sp1.y) > Math.max(width, height) * 1.4) continue;
            ctx.beginPath();
            ctx.moveTo(sp1.x, sp1.y);
            ctx.lineTo(sp2.x, sp2.y);
            ctx.stroke();
            allHighlightSegments.push({ x1: sp1.x, y1: sp1.y, x2: sp2.x, y2: sp2.y });
          }
          ctx.restore();
        }

        const v1 = toVec(guide.fromStar.ra, guide.fromStar.dec);
        const v2 = toVec(guide.toRa, guide.toDec);
        const steps = guide.distanceDeg > 10 ? 24 : 8;

        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = v1[0] * (1 - t) + v2[0] * t;
          const y = v1[1] * (1 - t) + v2[1] * t;
          const z = v1[2] * (1 - t) + v2[2] * t;
          const len = Math.hypot(x, y, z) || 1;
          const ra = ((Math.atan2(y / len, x / len) * RAD2DEG) + 360) % 360;
          const dec = Math.asin(Math.max(-1, Math.min(1, z / len))) * RAD2DEG;
          const p = projectStereographicRaw(ra, dec, proj);
          if (p) pts.push({ x: p.x, y: p.y });
        }

        if (pts.length >= 2) {
          // 9b. Geodesic dashed path (halo + crisp foreground, differentiated for primary vs secondary guides)
          const maxJump = Math.max(width, height);
          ctx.save();
          ctx.lineCap = 'round';
          ctx.setLineDash(isPrimary ? [6, 4] : [4.5, 4.5]);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) {
            if (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) < maxJump) {
              ctx.lineTo(pts[i].x, pts[i].y);
              allPathSegments.push({
                x1: pts[i - 1].x,
                y1: pts[i - 1].y,
                x2: pts[i].x,
                y2: pts[i].y,
              });
            } else {
              ctx.moveTo(pts[i].x, pts[i].y);
            }
          }
          ctx.globalAlpha = isPrimary ? 1 : 0.82;
          ctx.strokeStyle = hopHalo;
          ctx.lineWidth = isPrimary ? 3.4 : 2.8;
          ctx.stroke();
          ctx.strokeStyle = palette.starHop;
          ctx.lineWidth = isPrimary ? 1.7 : 1.3;
          ctx.stroke();
          ctx.restore();

          const fromStarName =
            nameLang === 'en'
              ? guide.fromStar.name || guide.fromStar.bayer || guide.fromStar.id
              : guide.fromStar.koName || guide.fromStar.name || guide.fromStar.bayer || guide.fromStar.id;
          const fromConLabel =
            nameLang === 'en'
              ? guide.fromConstellationAbbr || guide.fromConstellationName || ''
              : guide.fromConstellationKo || guide.fromConstellationAbbr || '';
          const fromConPrefix = fromConLabel ? `${fromConLabel} ` : '';
          const anchorBadgeText = isMultiGuide
            ? `${badgePrefix}${fromConPrefix}${fromStarName} (${guide.fromStar.mag.toFixed(1)}m)`
            : `★ ${fromConPrefix}${fromStarName} (${guide.fromStar.mag.toFixed(1)}m)`;

          // 9c. Starting landmark star reticle
          const pStart = pts[0];
          const startOnScreen =
            pStart.x >= -10 &&
            pStart.x <= width + 10 &&
            pStart.y >= -10 &&
            pStart.y <= height + 10;

          if (startOnScreen) {
            allStartPoints.push(pStart);
            ctx.save();
            ctx.setLineDash([]);
            ctx.globalAlpha = isPrimary ? 1 : 0.85;
            // Outer landmark ring
            ctx.beginPath();
            ctx.arc(pStart.x, pStart.y, isPrimary ? 11.5 : 9.8, 0, Math.PI * 2);
            ctx.strokeStyle = hopHalo;
            ctx.lineWidth = isPrimary ? 3.2 : 2.6;
            ctx.stroke();
            ctx.strokeStyle = palette.starHop;
            ctx.lineWidth = isPrimary ? 1.45 : 1.2;
            ctx.stroke();

            if (isPrimary) {
              // Inner precision ring on primary landmark
              ctx.beginPath();
              ctx.arc(pStart.x, pStart.y, 6.2, 0, Math.PI * 2);
              ctx.strokeStyle = palette.starHop;
              ctx.globalAlpha = 0.72;
              ctx.lineWidth = 1;
              ctx.stroke();
            }

            // 4 short reticle ticks pointing to the landmark star
            ctx.globalAlpha = isPrimary ? 0.92 : 0.78;
            ctx.lineWidth = isPrimary ? 1.25 : 1.05;
            const rIn = isPrimary ? 12 : 10.2;
            const rOut = isPrimary ? 16.5 : 14.2;
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ]) {
              ctx.beginPath();
              ctx.moveTo(pStart.x + dx * rIn, pStart.y + dy * rIn);
              ctx.lineTo(pStart.x + dx * rOut, pStart.y + dy * rOut);
              ctx.stroke();
            }
            ctx.restore();

            allCircleObstacles.push({ cx: pStart.x, cy: pStart.y, r: isPrimary ? 21 : 19 });
            // Soft-avoid the star's own upper-right chart label zone
            softAvoidBoxes.push({
              x1: pStart.x + 6,
              y1: pStart.y - 20,
              x2: pStart.x + 68,
              y2: pStart.y + 4,
            });
            pendingAnchors.push({
              guideIndex: guideIdx,
              isPrimary,
              text: anchorBadgeText,
              font: '600 10px "IBM Plex Mono", monospace',
              h: 18,
              pStart,
              pNext: pts[1],
            });
          }

          // 9d. Directional arrowhead approaching target
          const pEnd = pts[pts.length - 1];
          const pPrev = pts[pts.length - 2];
          const ang = Math.atan2(pEnd.y - pPrev.y, pEnd.x - pPrev.x);
          const arrowTipX = pEnd.x - Math.cos(ang) * 14;
          const arrowTipY = pEnd.y - Math.sin(ang) * 14;
          if (guideIdx === 0) {
            allCircleObstacles.push({ cx: pEnd.x, cy: pEnd.y, r: 20 });
            softAvoidBoxes.push({
              x1: pEnd.x + 6,
              y1: pEnd.y - 22,
              x2: pEnd.x + 76,
              y2: pEnd.y + 4,
            });
          }
          if (
            arrowTipX >= 0 &&
            arrowTipX <= width &&
            arrowTipY >= 0 &&
            arrowTipY <= height
          ) {
            const headLen = isPrimary ? 8.8 : 7.6;
            ctx.save();
            ctx.setLineDash([]);
            ctx.globalAlpha = isPrimary ? 1 : 0.85;
            ctx.fillStyle = palette.starHop;
            ctx.beginPath();
            ctx.moveTo(arrowTipX, arrowTipY);
            ctx.lineTo(
              arrowTipX - Math.cos(ang - 0.42) * headLen,
              arrowTipY - Math.sin(ang - 0.42) * headLen
            );
            ctx.lineTo(
              arrowTipX - Math.cos(ang + 0.42) * headLen,
              arrowTipY - Math.sin(ang + 0.42) * headLen
            );
            ctx.closePath();
            ctx.fill();
            ctx.restore();
            allCircleObstacles.push({
              cx: arrowTipX - Math.cos(ang) * 4,
              cy: arrowTipY - Math.sin(ang) * 4,
              r: 13,
            });
          }

          const compass = getCompassDirection(guide.paDeg, nameLang);
          const hopTxt = !startOnScreen
            ? `${badgePrefix}${fromStarName} → ${guide.distanceDeg.toFixed(1)}° (${compass})`
            : isMultiGuide
            ? `${badgePrefix}${guide.distanceDeg.toFixed(1)}° · ${guide.paDeg.toFixed(0)}° (${compass})`
            : `${guide.distanceDeg.toFixed(1)}° · ${nameLang === 'en' ? 'PA' : '방위'} ${guide.paDeg.toFixed(0)}° (${compass}) → ${guide.toLabel}`;

          pendingRoutes.push({
            guideIndex: guideIdx,
            isPrimary,
            text: hopTxt,
            font: isPrimary
              ? '600 10.5px "IBM Plex Mono", monospace'
              : '600 10px "IBM Plex Mono", monospace',
            h: 18,
            pts,
            pStart,
            pEnd,
          });
        }
      }

      // Compute cluster centroid of all anchor stars + target so multi-guide labels naturally push outward
      const clusterPts = [...allStartPoints];
      if (pendingRoutes.length > 0) {
        clusterPts.push(pendingRoutes[0].pEnd);
      }
      const clusterCx =
        clusterPts.length > 0
          ? clusterPts.reduce((acc, p) => acc + p.x, 0) / clusterPts.length
          : width / 2;
      const clusterCy =
        clusterPts.length > 0
          ? clusterPts.reduce((acc, p) => acc + p.y, 0) / clusterPts.length
          : height / 2;

      // Pass 2: Place all anchor & route pills with exact zero-overlap against arrows, arrowheads, reticles & each other
      const placedHopPills: HopBox[] = [];

      const scoreCandidate = (
        box: HopBox,
        idealX: number,
        idealY: number,
        extraPenalty = 0
      ): number => {
        let penalty = extraPenalty;
        for (const seg of allPathSegments) {
          if (hopBoxIntersectsSegment(box, seg, 7)) {
            penalty += 10000;
            if (hopBoxIntersectsSegment(box, seg, 2)) {
              penalty += 25000;
            }
          }
        }
        for (const circle of allCircleObstacles) {
          if (hopBoxIntersectsCircle(box, circle)) {
            penalty += 14000;
          }
        }
        for (const other of placedHopPills) {
          if (hopBoxesOverlap(box, other, 6)) {
            penalty += 18000;
          }
        }
        for (const hSeg of allHighlightSegments) {
          if (hopBoxIntersectsSegment(box, hSeg, 3)) {
            penalty += 140;
          }
        }
        for (const soft of softAvoidBoxes) {
          if (hopBoxesOverlap(box, soft, 4)) {
            penalty += 240;
          }
        }
        const cxBox = (box.x1 + box.x2) / 2;
        const cyBox = (box.y1 + box.y2) / 2;
        penalty += Math.hypot(cxBox - idealX, cyBox - idealY) * 0.85;
        return penalty;
      };

      const drawLeaderTickIfClear = (
        box: HopBox,
        anchorX: number,
        anchorY: number,
        minDist: number,
        stopBeforeAnchor: number,
        alpha = 0.45
      ) => {
        const edgeDist = pointToBoxDistance(box, anchorX, anchorY);
        if (edgeDist <= minDist || edgeDist >= 175) return;
        const bx = Math.max(box.x1, Math.min(anchorX, box.x2));
        const by = Math.max(box.y1, Math.min(anchorY, box.y2));
        const lx = anchorX - bx;
        const ly = anchorY - by;
        const llen = Math.hypot(lx, ly) || 1;
        const endX = anchorX - (lx / llen) * stopBeforeAnchor;
        const endY = anchorY - (ly / llen) * stopBeforeAnchor;
        const leaderSeg: HopSeg = { x1: bx, y1: by, x2: endX, y2: endY };
        // Skip leader tick if it would slice through another placed pill
        for (const other of placedHopPills) {
          if (other === box) continue;
          if (hopBoxIntersectsSegment(other, leaderSeg, 1)) return;
        }
        ctx.save();
        ctx.strokeStyle = palette.starHop;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 0.9;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(endX, endY);
        ctx.stroke();
        ctx.restore();
      };

      // Compute each guide's on-screen pixel span so cramped zoomed-out guides hide overlapping text pills
      const MIN_GUIDE_PILL_SPAN_PX = 105;
      const guideSpanByIndex = new Map<number, number>();
      for (const routeSpec of pendingRoutes) {
        const spanPx = Math.hypot(
          routeSpec.pEnd.x - routeSpec.pStart.x,
          routeSpec.pEnd.y - routeSpec.pStart.y
        );
        guideSpanByIndex.set(routeSpec.guideIndex, spanPx);
      }

      // 9e-1. Place starting landmark star pills cleanly around each start reticle (outward from arrow cluster)
      for (const anchorSpec of pendingAnchors) {
        const spanPx = guideSpanByIndex.get(anchorSpec.guideIndex) ?? Infinity;
        if (spanPx < MIN_GUIDE_PILL_SPAN_PX) continue;
        const { w, h } = measureHopPill(anchorSpec.text, anchorSpec.font, anchorSpec.h);
        const hw = w / 2;
        const hh = h / 2;
        const { pStart, pNext } = anchorSpec;
        const rayLen = Math.hypot(pNext.x - pStart.x, pNext.y - pStart.y) || 1;
        const ux = (pNext.x - pStart.x) / rayLen;
        const uy = (pNext.y - pStart.y) / rayLen;
        const oppAng = Math.atan2(-uy, -ux);
        const prefVertSign = uy >= 0 ? -1 : 1;

        // Outward vector away from the multi-guide cluster centroid
        const outDx = pStart.x - clusterCx;
        const outDy = pStart.y - clusterCy;
        const outLen = Math.hypot(outDx, outDy);
        const outUx = outLen > 4 ? outDx / outLen : -ux;
        const outUy = outLen > 4 ? outDy / outLen : -uy;

        const dirList: Array<{ dx: number; dy: number; bias: number }> = [
          { dx: 0, dy: prefVertSign, bias: 0 },
          { dx: -ux, dy: -uy, bias: 3 },
          { dx: outUx, dy: outUy, bias: 4 },
        ];
        for (const degOff of [30, -30, 60, -60, 95, -95, 130, -130, 160, -160, 180]) {
          const a = oppAng + degOff * DEG2RAD;
          dirList.push({ dx: Math.cos(a), dy: Math.sin(a), bias: Math.abs(degOff) * 0.11 });
        }
        dirList.push(
          { dx: 1, dy: 0, bias: 14 },
          { dx: -1, dy: 0, bias: 14 },
          { dx: 0, dy: -prefVertSign, bias: 18 }
        );

        const baseRadius = anchorSpec.isPrimary ? 21 : 19;
        let bestBox: HopBox | null = null;
        let bestScore = Infinity;
        for (const gap of [5, 11, 20, 32, 48]) {
          for (const dir of dirList) {
            const dLen = Math.hypot(dir.dx, dir.dy) || 1;
            const dx = dir.dx / dLen;
            const dy = dir.dy / dLen;
            const radial = baseRadius + Math.abs(dx) * hw + Math.abs(dy) * hh + gap;
            const candCx = pStart.x + dx * radial;
            const candCy = pStart.y + dy * radial;
            const box = clampHopBox(candCx, candCy, w, h);
            // Slight outward preference so multi-guide pills fan cleanly around the outside
            const cOutDot = ((candCx - pStart.x) * outUx + (candCy - pStart.y) * outUy) / (radial || 1);
            const outwardBonus = isMultiGuide ? -cOutDot * 10 : 0;
            const sc = scoreCandidate(
              box,
              pStart.x,
              pStart.y + prefVertSign * 34,
              dir.bias + gap * 0.6 + outwardBonus
            );
            if (sc < bestScore) {
              bestScore = sc;
              bestBox = box;
            }
          }
          if (bestScore < 1000) break;
        }

        if (bestBox && bestScore < 10000) {
          placedHopPills.push(bestBox);
          drawLeaderTickIfClear(bestBox, pStart.x, pStart.y, 28, baseRadius - 2, 0.42);
          drawHopPillBox(bestBox, anchorSpec.text, anchorSpec.font);
        }
      }

      // 9e-2. Place route pills strictly clear of ALL dashed path arrows, arrowheads, reticles & pills
      for (const routeSpec of pendingRoutes) {
        const spanPx = guideSpanByIndex.get(routeSpec.guideIndex) ?? Infinity;
        if (spanPx < MIN_GUIDE_PILL_SPAN_PX) continue;
        const { w, h } = measureHopPill(routeSpec.text, routeSpec.font, routeSpec.h);
        const hw = w / 2;
        const hh = h / 2;
        const { pts, pStart, pEnd } = routeSpec;

        // Build visible clipped segments along this route polyline so midpoint & tangent work even when zoomed in
        const visSegs: Array<{ x1: number; y1: number; x2: number; y2: number; len: number }> = [];
        const maxJump = Math.max(width, height);
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          if (Math.hypot(b.x - a.x, b.y - a.y) >= maxJump) continue;
          const clipped = clipSegmentToRect(
            a.x,
            a.y,
            b.x,
            b.y,
            18,
            18,
            Math.max(20, width - 18),
            Math.max(20, height - 18)
          );
          if (clipped) {
            const len = Math.hypot(clipped.x2 - clipped.x1, clipped.y2 - clipped.y1);
            if (len > 0.5) {
              visSegs.push({ ...clipped, len });
            }
          }
        }

        const totalVisLen = visSegs.reduce((acc, s) => acc + s.len, 0);
        const sampleAlongRoute = (
          frac: number
        ): { x: number; y: number; ux: number; uy: number } => {
          if (totalVisLen > 1) {
            const targetDist = Math.max(0, Math.min(1, frac)) * totalVisLen;
            let acc = 0;
            for (const s of visSegs) {
              if (acc + s.len >= targetDist || s === visSegs[visSegs.length - 1]) {
                const localT =
                  s.len > 1e-6 ? Math.max(0, Math.min(1, (targetDist - acc) / s.len)) : 0.5;
                return {
                  x: s.x1 + (s.x2 - s.x1) * localT,
                  y: s.y1 + (s.y2 - s.y1) * localT,
                  ux: (s.x2 - s.x1) / s.len,
                  uy: (s.y2 - s.y1) / s.len,
                };
              }
              acc += s.len;
            }
          }
          const midPt = pts[Math.floor(pts.length / 2)] ?? pStart;
          const len = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y) || 1;
          return {
            x: midPt.x,
            y: midPt.y,
            ux: (pEnd.x - pStart.x) / len,
            uy: (pEnd.y - pStart.y) / len,
          };
        };

        const midSample = sampleAlongRoute(0.5);
        let bestBox: HopBox | null = null;
        let bestAnchorPt = { x: midSample.x, y: midSample.y };
        let bestScore = Infinity;

        const fracs = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78];
        for (const frac of fracs) {
          const smp = sampleAlongRoute(frac);
          const nx = -smp.uy;
          const ny = smp.ux;
          // Exact half-extent of the pill box projected along the line normal guarantees zero line overlap
          const normalClearance = Math.abs(nx) * hw + Math.abs(ny) * hh;
          const fracBias = Math.abs(frac - 0.5) * 42;

          // Prefer the outward normal facing away from the cluster center when multiple arrows converge
          const outDot = (smp.x - clusterCx) * nx + (smp.y - clusterCy) * ny;
          const prefSide = outDot >= 0 ? 1 : -1;

          const normalDists = [
            Math.max(hh + 10, normalClearance * 0.55 + 8),
            normalClearance + 9,
            normalClearance + 16,
            normalClearance + 26,
            normalClearance + 40,
            normalClearance + 56,
          ];

          for (const dist of normalDists) {
            for (const side of [prefSide, -prefSide]) {
              const candCx = smp.x + nx * side * dist;
              const candCy = smp.y + ny * side * dist;
              const box = clampHopBox(candCx, candCy, w, h);
              const sideBias = isMultiGuide && side !== prefSide ? 14 : 0;
              const sc = scoreCandidate(box, midSample.x, midSample.y, fracBias + sideBias);
              if (sc < bestScore) {
                bestScore = sc;
                bestBox = box;
                bestAnchorPt = { x: smp.x, y: smp.y };
              }
            }
          }

          // Also evaluate clean vertical/horizontal cardinal offsets (ideal on short or steep segments)
          for (const [ox, oy] of [
            [0, -(hh + 14)],
            [0, hh + 14],
            [0, -(hh + 26)],
            [0, hh + 26],
            [-(hw + 14), 0],
            [hw + 14, 0],
          ]) {
            const box = clampHopBox(smp.x + ox, smp.y + oy, w, h);
            const sc = scoreCandidate(box, midSample.x, midSample.y, fracBias + 4);
            if (sc < bestScore) {
              bestScore = sc;
              bestBox = box;
              bestAnchorPt = { x: smp.x, y: smp.y };
            }
          }
        }

        // Orbital escape fallback when tight converging arrows block all near-midpoint candidates
        if (bestScore >= 10000) {
          for (const radius of [52, 76, 104]) {
            for (let k = 0; k < 16; k++) {
              const a = (k / 16) * Math.PI * 2;
              const dx = Math.cos(a);
              const dy = Math.sin(a);
              const candCx = midSample.x + dx * (radius + Math.abs(dx) * hw * 0.45);
              const candCy = midSample.y + dy * (radius + Math.abs(dy) * hh * 0.45);
              const box = clampHopBox(candCx, candCy, w, h);
              const sc = scoreCandidate(box, midSample.x, midSample.y, 24);
              if (sc < bestScore) {
                bestScore = sc;
                bestBox = box;
                bestAnchorPt = { x: midSample.x, y: midSample.y };
              }
            }
            if (bestScore < 10000) break;
          }
        }

        // Never render an overlapping pill when space is too tight on screen
        if (bestBox && bestScore < 10000) {
          placedHopPills.push(bestBox);
          drawLeaderTickIfClear(bestBox, bestAnchorPt.x, bestAnchorPt.y, 24, 6, 0.48);
          drawHopPillBox(bestBox, routeSpec.text, routeSpec.font);
        }
      }
      ctx.restore();
    }
  }

  // 10. Optical Reticles (multi-select overlapping rings)
  if (!passOptions?.skipReticles) {
    drawOpticalReticles(
      ctx,
      width,
      height,
      view,
      theme,
      optics,
      proj,
      palette,
      Boolean(passOptions?.eyepieceFlipActive),
      Boolean(passOptions?.finderFlipActive),
      nameLang
    );
  }

  // 11.5. Observing Session Plan Highlight Mode (오늘 밤 관측목록 성도 표시 - 깔끔한 원형 표시)
  if (layers.highlightSessionPlan && sessionPlan && sessionPlan.length > 0) {
    const allDsos: DeepSkyObject[] = [
      ...catalogs.dsosBright,
      ...catalogs.darkNebulae,
      ...catalogs.dsosDeep,
      ...catalogs.caldwell,
    ];
    const allStars: Star[] = [
      ...catalogs.brightStars,
      ...catalogs.deepStars,
      ...catalogs.gaiaStars,
    ];
    for (const tile of catalogs.ultraStarTiles.values()) {
      for (const st of tile) allStars.push(st);
    }
    const sessionSolarBodies = getSolarSystemBodies(obsTimeMs);
    const existingTargetIds = new Set(targets.map((t) => `${t.kind}:${t.id}`));

    const sessionOpacity = Math.max(0.1, Math.min(1.0, layers.sessionPlanOpacity ?? 1.0));
    const customSessionColor =
      layers.sessionPlanColor && /^#[0-9a-fA-F]{6}$/.test(layers.sessionPlanColor)
        ? layers.sessionPlanColor
        : null;
    const pendingColor =
      theme === 'red'
        ? '#FF3B3B'
        : customSessionColor ?? (theme === 'white' ? '#D97706' : '#F59E0B');
    const doneColor =
      theme === 'white' ? '#059669' : theme === 'red' ? '#B91C1C' : '#10B981';

    ctx.save();
    sessionPlan.forEach((entry) => {
      let item: SelectedItem | null = null;
      let ringRadius = 9.5;
      if (entry.kind === 'dso') {
        const found = allDsos.find((d) => d.id === entry.id);
        if (found) {
          item = { kind: 'dso', data: found };
          const symR = Math.max(5.0, Math.min(36, (found.majAx / 60) * pxPerDeg * 0.5));
          ringRadius = symR + 3.5;
        }
      } else if (entry.kind === 'planet') {
        const found = sessionSolarBodies.find((b) => b.id === entry.id);
        if (found) {
          item = { kind: 'planet', data: found };
          ringRadius = 10.5;
        }
      } else if (entry.kind === 'double') {
        const found = catalogs.doubleStars.find((d) => d.id === entry.id);
        if (found) {
          item = { kind: 'double', data: found };
          ringRadius = 9.5;
        }
      } else {
        const found =
          allStars.find((s) => s.id === entry.id) ?? findLocalStarById(entry.id);
        if (found) {
          item = { kind: 'star', data: found };
          ringRadius = 9.0;
        }
      }
      if (!item) return;

      const pt = projectStereographic(item.data.ra, item.data.dec, proj, 36);
      if (!pt) return;

      const key = `${item.kind}:${item.data.id}`;
      if (!existingTargetIds.has(key)) {
        existingTargetIds.add(key);
        targets.push({
          kind: item.kind,
          id: item.data.id,
          x: pt.x,
          y: pt.y,
          radius: Math.max(10, Math.min(28, ringRadius + 2)),
          mag: item.data.mag,
          item,
        });
      }

      const { altDeg } = equatorialToHorizontal(item.data.ra, item.data.dec, lstDeg, observer.lat);
      const isBelowHorizon = altDeg < 0;
      const accent = entry.observed ? doneColor : pendingColor;
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = isBelowHorizon ? sessionOpacity * 0.28 : sessionOpacity;
      ctx.lineWidth = isBelowHorizon ? 1.0 : 1.3;
      if (isBelowHorizon) {
        ctx.setLineDash([3, 3]);
      }
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });
    ctx.restore();
  }

  // 11.5b. Temporary Hover Preview Layer for Observing Lists & Individual Entries (마우스 호버 시 일시 표시)
  if (
    hoverPreview &&
    (hoverPreview.kind === 'session_entry' || hoverPreview.kind === 'observing_list') &&
    !isSensorPhoto
  ) {
    const previewEntries =
      hoverPreview.kind === 'session_entry' ? [hoverPreview.entry] : hoverPreview.entries;
    if (previewEntries.length > 0) {
      const allDsos: DeepSkyObject[] = [
        ...catalogs.dsosBright,
        ...catalogs.darkNebulae,
        ...catalogs.dsosDeep,
        ...catalogs.caldwell,
      ];
      const allStars: Star[] = [
        ...catalogs.brightStars,
        ...catalogs.deepStars,
        ...catalogs.gaiaStars,
      ];
      for (const tile of catalogs.ultraStarTiles.values()) {
        for (const st of tile) allStars.push(st);
      }
      const previewSolarBodies = getSolarSystemBodies(obsTimeMs);
      const isSingle = hoverPreview.kind === 'session_entry';
      const hoverColor =
        theme === 'red' ? '#FF5C5C' : theme === 'white' ? '#0284C7' : '#38BDF8';
      const hoverGlow =
        theme === 'red'
          ? 'rgba(255, 92, 92, 0.24)'
          : theme === 'white'
          ? 'rgba(2, 132, 199, 0.16)'
          : 'rgba(56, 189, 248, 0.22)';
      const pillBg =
        theme === 'white'
          ? 'rgba(255, 255, 255, 0.94)'
          : theme === 'red'
          ? 'rgba(22, 4, 4, 0.92)'
          : 'rgba(8, 15, 28, 0.9)';

      ctx.save();
      previewEntries.forEach((entry) => {
        let ra: number | null = null;
        let dec: number | null = null;
        let ringRadius = 10.5;
        let labelText = entry.id;

        if (entry.kind === 'dso') {
          const found = allDsos.find((d) => d.id === entry.id);
          if (found) {
            ra = found.ra;
            dec = found.dec;
            const symR = Math.max(5.5, Math.min(36, (found.majAx / 60) * pxPerDeg * 0.5));
            ringRadius = symR + 4.5;
            labelText =
              formatDsoChartLabel(found.id, found.koName, found.name, nameLang) || found.id;
          }
        } else if (entry.kind === 'planet') {
          const found = previewSolarBodies.find((b) => b.id === entry.id);
          if (found) {
            ra = found.ra;
            dec = found.dec;
            ringRadius = 11.5;
            labelText = formatObjectDisplayName(found.koName, found.name, found.id, nameLang);
          }
        } else if (entry.kind === 'double') {
          const found = catalogs.doubleStars.find((d) => d.id === entry.id);
          if (found) {
            ra = found.ra;
            dec = found.dec;
            ringRadius = 10.5;
            labelText = formatObjectDisplayName(
              found.koName,
              found.name,
              found.bayer || found.disc,
              nameLang
            );
          }
        } else {
          const found =
            allStars.find((s) => s.id === entry.id) ?? findLocalStarById(entry.id);
          if (found) {
            ra = found.ra;
            dec = found.dec;
            ringRadius = 10.0;
            labelText = formatObjectDisplayName(found.koName, found.name, found.id, nameLang);
          }
        }
        if (ra === null || dec === null) return;
        const pt = projectStereographic(ra, dec, proj, 36);
        if (!pt) return;

        const { altDeg } = equatorialToHorizontal(ra, dec, lstDeg, observer.lat);
        const isBelowHorizon = altDeg < 0;

        ctx.save();
        if (!isSingle && isBelowHorizon) {
          ctx.globalAlpha = 0.32;
        }
        // Soft preview halo
        ctx.fillStyle = hoverGlow;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ringRadius + (isSingle ? 6 : 3.5), 0, Math.PI * 2);
        ctx.fill();

        // Main preview ring
        ctx.strokeStyle = hoverColor;
        ctx.lineWidth = isSingle ? 1.8 : isBelowHorizon ? 1.05 : 1.4;
        if (!isSingle && isBelowHorizon) {
          ctx.setLineDash([3, 3]);
        }
        ctx.shadowColor = hoverColor;
        ctx.shadowBlur = isBelowHorizon && !isSingle ? 0 : theme === 'white' ? 4 : 10;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ringRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (isSingle) {
          // Outer dashed ring & 4 crosshair ticks for pinpoint hover focus
          ctx.shadowBlur = 0;
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1.0;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, ringRadius + 5.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          const tickIn = ringRadius + 2;
          const tickOut = ringRadius + 8.5;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(pt.x - tickOut, pt.y);
          ctx.lineTo(pt.x - tickIn, pt.y);
          ctx.moveTo(pt.x + tickIn, pt.y);
          ctx.lineTo(pt.x + tickOut, pt.y);
          ctx.moveTo(pt.x, pt.y - tickOut);
          ctx.lineTo(pt.x, pt.y - tickIn);
          ctx.moveTo(pt.x, pt.y + tickIn);
          ctx.lineTo(pt.x, pt.y + tickOut);
          ctx.stroke();

          // Compact floating preview tag
          if (pt.x >= 10 && pt.x <= width - 10 && pt.y >= 10 && pt.y <= height - 10) {
            ctx.globalAlpha = 1;
            ctx.font = '600 10px "IBM Plex Sans", "Pretendard", sans-serif';
            const tw = ctx.measureText(labelText).width;
            const padX = 5.5;
            const pillH = 16;
            const pillW = tw + padX * 2;
            let bx = pt.x + ringRadius + 10;
            let by = pt.y - pillH / 2;
            if (bx + pillW > width - 8) bx = pt.x - ringRadius - 10 - pillW;
            if (by < 8) by = 8;
            if (by + pillH > height - 8) by = height - 8 - pillH;
            ctx.fillStyle = pillBg;
            ctx.strokeStyle = hoverColor;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.roundRect(bx, by, pillW, pillH, 4);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = hoverColor;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(labelText, bx + padX, by + pillH / 2 + 0.5);
          }
        }
        ctx.restore();
      });
      ctx.restore();
    }
  }

  // 11.6. Challenge Tracks & Seasonal Observing Tours Overlay (Subway-Map Dashed -> Golden Solid)
  const hoveredChallengeTrackId =
    hoverPreview &&
    (hoverPreview.kind === 'challenge_track' || hoverPreview.kind === 'challenge_checkpoint')
      ? hoverPreview.trackId
      : null;
  const hoveredChallengeCheckpointId =
    hoverPreview && hoverPreview.kind === 'challenge_checkpoint'
      ? hoverPreview.checkpointId
      : null;

  const activeChallenges = (challenges ?? []).filter(
    (t) =>
      (t.activeOnChart || (hoveredChallengeTrackId !== null && t.id === hoveredChallengeTrackId)) &&
      t.checkpoints.length > 0
  );
  if (activeChallenges.length > 0) {
    const allChallengeDsos = [
      ...catalogs.dsosBright,
      ...catalogs.darkNebulae,
      ...catalogs.dsosDeep,
      ...catalogs.caldwell,
    ];
    const dsoLookup = new Map<string, DeepSkyObject>();
    for (const d of allChallengeDsos) {
      dsoLookup.set(d.id.replace(/\s+/g, '').toUpperCase(), d);
      if (d.altId) dsoLookup.set(d.altId.replace(/\s+/g, '').toUpperCase(), d);
    }
    const starLookup = new Map<string, Star>();
    for (const s of catalogs.brightStars) {
      starLookup.set(s.id.replace(/\s+/g, '').toUpperCase(), s);
      if (s.hip) starLookup.set(`HIP${s.hip}`, s);
      if (s.name) starLookup.set(s.name.replace(/\s+/g, '').toUpperCase(), s);
    }
    const dblLookup = new Map<string, DoubleStarSystem>();
    for (const dbl of catalogs.doubleStars) {
      dblLookup.set(dbl.id.replace(/\s+/g, '').toUpperCase(), dbl);
    }

    const interpolateArc = (
      ra1: number,
      dec1: number,
      ra2: number,
      dec2: number,
      steps = 12
    ): { raDeg: number; decDeg: number }[] => {
      const a1 = ra1 * DEG2RAD;
      const d1 = dec1 * DEG2RAD;
      const a2 = ra2 * DEG2RAD;
      const d2 = dec2 * DEG2RAD;
      const v0x = Math.cos(d1) * Math.cos(a1);
      const v0y = Math.cos(d1) * Math.sin(a1);
      const v0z = Math.sin(d1);
      const v1x = Math.cos(d2) * Math.cos(a2);
      const v1y = Math.cos(d2) * Math.sin(a2);
      const v1z = Math.sin(d2);
      const dot = Math.max(-1, Math.min(1, v0x * v1x + v0y * v1y + v0z * v1z));
      const omega = Math.acos(dot);
      const sinOmega = Math.sin(omega);
      const pts: { raDeg: number; decDeg: number }[] = [];
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        let x: number;
        let y: number;
        let z: number;
        if (sinOmega > 1e-4) {
          const w0 = Math.sin((1 - f) * omega) / sinOmega;
          const w1 = Math.sin(f * omega) / sinOmega;
          x = w0 * v0x + w1 * v1x;
          y = w0 * v0y + w1 * v1y;
          z = w0 * v0z + w1 * v1z;
        } else {
          x = v0x * (1 - f) + v1x * f;
          y = v0y * (1 - f) + v1y * f;
          z = v0z * (1 - f) + v1z * f;
        }
        const len = Math.hypot(x, y, z) || 1;
        pts.push({
          raDeg: ((Math.atan2(y / len, x / len) * RAD2DEG) + 360) % 360,
          decDeg: Math.asin(Math.max(-1, Math.min(1, z / len))) * RAD2DEG,
        });
      }
      return pts;
    };

    const resolveCheckpoint = (
      cp: ChallengeCheckpoint
    ): { ra: number; dec: number; item: SelectedItem } | null => {
      const key = cp.catalogId ? cp.catalogId.replace(/\s+/g, '').toUpperCase() : '';
      if (cp.kind === 'dso' && key && dsoLookup.has(key)) {
        const d = dsoLookup.get(key)!;
        return { ra: d.ra, dec: d.dec, item: { kind: 'dso', data: d } };
      }
      if (cp.kind === 'star' && key && starLookup.has(key)) {
        const s = starLookup.get(key)!;
        return { ra: s.ra, dec: s.dec, item: { kind: 'star', data: s } };
      }
      if (cp.kind === 'double' && key && dblLookup.has(key)) {
        const dbl = dblLookup.get(key)!;
        return { ra: dbl.ra, dec: dbl.dec, item: { kind: 'double', data: dbl } };
      }
      if (cp.ra !== undefined && cp.dec !== undefined) {
        if (cp.kind === 'star') {
          const synthStar: Star = {
            id: cp.catalogId || cp.id,
            ra: cp.ra,
            dec: cp.dec,
            mag: cp.mag ?? 2.0,
            bv: 0.4,
            koName: cp.name,
            name: cp.name,
            con: cp.constellation || '',
          };
          return { ra: cp.ra, dec: cp.dec, item: { kind: 'star', data: synthStar } };
        }
        const synthDso: DeepSkyObject = {
          id: cp.catalogId || cp.code,
          type: 'DN',
          ra: cp.ra,
          dec: cp.dec,
          mag: cp.mag ?? 7.0,
          majAx: 20,
          minAx: 15,
          pa: 0,
          koName: cp.name,
          name: cp.name,
          con: cp.constellation || '',
        };
        return { ra: cp.ra, dec: cp.dec, item: { kind: 'dso', data: synthDso } };
      }
      return null;
    };

    const goldSolid =
      theme === 'white' ? '#D97706' : theme === 'red' ? '#FF4D4D' : '#FBBF24';
    const goldGlow =
      theme === 'white'
        ? 'rgba(217, 119, 6, 0.25)'
        : theme === 'red'
        ? 'rgba(255, 77, 77, 0.30)'
        : 'rgba(251, 191, 36, 0.32)';
    const pillBg =
      theme === 'white'
        ? 'rgba(255, 255, 255, 0.92)'
        : theme === 'red'
        ? 'rgba(18, 2, 2, 0.88)'
        : 'rgba(7, 12, 22, 0.88)';
    const challengeAlpha = Math.max(0.05, Math.min(1.0, layers.challengeOpacity ?? 1.0));
    const challengeLineW = Math.max(0.3, Math.min(3.0, layers.challengeLineWidth ?? 0.8));
    const customChallengeColor =
      layers.challengeColor && /^#[0-9a-fA-F]{6}$/.test(layers.challengeColor)
        ? layers.challengeColor
        : null;

    ctx.save();
    for (const track of activeChallenges) {
      const baseLineColor =
        theme === 'red'
          ? '#DC2626'
          : customChallengeColor ?? (theme === 'white' ? '#2563EB' : track.lineColor || '#38BDF8');

      // A. Dual-Layer Background Geometry (e.g., Winter Hexagon & Winter Triangle)
      if (track.guidePolygons && track.guidePolygons.length > 0) {
        ctx.save();
        for (const poly of track.guidePolygons) {
          if (poly.points.length < 2) continue;
          const polyStroke =
            theme === 'red'
              ? 'rgba(248, 113, 113, 0.35)'
              : customChallengeColor
              ? customChallengeColor
              : theme === 'white'
              ? 'rgba(37, 99, 235, 0.38)'
              : poly.color || 'rgba(147, 197, 253, 0.45)';
          ctx.strokeStyle = polyStroke;
          ctx.lineWidth = Math.max(0.35, challengeLineW * 0.85);
          ctx.globalAlpha = (theme === 'white' ? 0.85 : 0.48) * challengeAlpha;
          ctx.setLineDash([7, 5]);

          const segCount = poly.closed ? poly.points.length : poly.points.length - 1;
          for (let s = 0; s < segCount; s++) {
            const pA = poly.points[s];
            const pB = poly.points[(s + 1) % poly.points.length];
            const arcPts = interpolateArc(pA.ra, pA.dec, pB.ra, pB.dec, 14);
            drawProjectedCurve(ctx, arcPts, proj, false);
          }

          if (poly.label) {
            let sumX = 0;
            let sumY = 0;
            let visCount = 0;
            for (const p of poly.points) {
              const sp = projectStereographic(p.ra, p.dec, proj, 40);
              if (sp) {
                sumX += sp.x;
                sumY += sp.y;
                visCount++;
              }
            }
            if (visCount >= 2) {
              ctx.setLineDash([]);
              ctx.globalAlpha = 0.7 * challengeAlpha;
              ctx.fillStyle = polyStroke;
              ctx.font = '600 10.5px "IBM Plex Sans", "Noto Sans KR", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(poly.label, sumX / visCount, sumY / visCount);
            }
          }
        }
        ctx.restore();
      }

      // Resolve all checkpoints in sequence
      const resolvedCps = track.checkpoints.map((cp) => ({
        cp,
        res: resolveCheckpoint(cp),
      }));

      const totalCount = track.checkpoints.length;
      const doneCount = track.checkpoints.filter((c) => c.observed).length;
      const isMasterCompleted = totalCount > 0 && doneCount === totalCount;
      const nextTodoIdx = track.checkpoints.findIndex((c) => !c.observed);

      // B. Sequential Hopping Route Segments (Dashed Base -> Glowing Golden Solid when Observed)
      const drawLeg = (
        a: { ra: number; dec: number },
        b: { ra: number; dec: number },
        completed: boolean
      ) => {
        const dist = angularDistanceDeg(a.ra, a.dec, b.ra, b.dec);
        const steps = Math.max(4, Math.min(18, Math.ceil(dist / 3)));
        const arcPts = interpolateArc(a.ra, a.dec, b.ra, b.dec, steps);

        if (completed) {
          ctx.save();
          ctx.setLineDash([]);
          ctx.lineCap = 'round';
          ctx.globalAlpha = challengeAlpha;
          ctx.strokeStyle = goldGlow;
          ctx.lineWidth = Math.max(1.2, challengeLineW * 2.5);
          drawProjectedCurve(ctx, arcPts, proj, false);
          ctx.strokeStyle = goldSolid;
          ctx.lineWidth = Math.max(0.45, challengeLineW * 1.25);
          ctx.globalAlpha = 0.96 * challengeAlpha;
          drawProjectedCurve(ctx, arcPts, proj, false);
          ctx.restore();
        } else {
          ctx.save();
          ctx.strokeStyle = baseLineColor;
          ctx.lineWidth = challengeLineW;
          ctx.globalAlpha = 0.78 * challengeAlpha;
          ctx.setLineDash([6, 4]);
          drawProjectedCurve(ctx, arcPts, proj, false);
          ctx.restore();
        }

        // Midpoint directional arrow chevron when segment is long enough on screen
        const midIdx = Math.floor(arcPts.length / 2);
        const pMid = projectStereographicRaw(arcPts[midIdx].raDeg, arcPts[midIdx].decDeg, proj);
        const pPrev = projectStereographicRaw(
          arcPts[Math.max(0, midIdx - 1)].raDeg,
          arcPts[Math.max(0, midIdx - 1)].decDeg,
          proj
        );
        if (
          pMid &&
          pPrev &&
          pMid.x >= 10 &&
          pMid.x <= width - 10 &&
          pMid.y >= 10 &&
          pMid.y <= height - 10
        ) {
          const dx = pMid.x - pPrev.x;
          const dy = pMid.y - pPrev.y;
          const segLen = Math.hypot(dx, dy);
          if (
            segLen > 4 &&
            !isProjectionDiscontinuity(pPrev.x, pPrev.y, pPrev.cosC, pMid.x, pMid.y, pMid.cosC, proj)
          ) {
            const ang = Math.atan2(dy, dx);
            const sz = Math.max(3.0, challengeLineW * (completed ? 3.8 : 3.2));
            ctx.save();
            ctx.translate(pMid.x, pMid.y);
            ctx.rotate(ang);
            ctx.strokeStyle = completed ? goldSolid : baseLineColor;
            ctx.globalAlpha = (completed ? 0.95 : 0.72) * challengeAlpha;
            ctx.lineWidth = Math.max(0.5, challengeLineW * (completed ? 1.15 : 0.9));
            ctx.beginPath();
            ctx.moveTo(-sz, -sz * 0.65);
            ctx.lineTo(0, 0);
            ctx.lineTo(-sz, sz * 0.65);
            ctx.stroke();
            ctx.restore();
          }
        }
      };

      for (let i = 0; i < resolvedCps.length - 1; i++) {
        const a = resolvedCps[i];
        const b = resolvedCps[i + 1];
        if (!a.res || !b.res) continue;
        drawLeg(a.res, b.res, a.cp.observed && b.cp.observed);
      }

      // Close Winter Hexagon loop in gold upon full completion
      if (
        track.id === 'winter-hexagon-orion-spur' &&
        isMasterCompleted &&
        resolvedCps.length >= 2 &&
        resolvedCps[0].res &&
        resolvedCps[resolvedCps.length - 1].res
      ) {
        drawLeg(
          resolvedCps[resolvedCps.length - 1].res!,
          resolvedCps[0].res!,
          true
        );
      }

      // C. Station Nodes, Clickable Hit Targets & Compact Labels
      const isCompactTrack = resolvedCps.length <= 24;
      const showAllLabels = isCompactTrack || view.fsz <= 55;

      for (let i = 0; i < resolvedCps.length; i++) {
        const { cp, res } = resolvedCps[i];
        if (!res) continue;
        const pt = projectStereographic(res.ra, res.dec, proj, 30);
        if (!pt) continue;

        const isNext = i === nextTodoIdx;
        const isSelectedCp =
          selected !== null &&
          ((cp.catalogId &&
            selected.data.id.replace(/\s+/g, '').toUpperCase() ===
              cp.catalogId.replace(/\s+/g, '').toUpperCase()) ||
            angularDistanceDeg(res.ra, res.dec, selected.data.ra, selected.data.dec) < 0.04);

        ctx.save();
        if (cp.observed) {
          ctx.globalAlpha = challengeAlpha;
          ctx.fillStyle = goldGlow;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 9.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = goldSolid;
          ctx.strokeStyle = theme === 'white' ? '#FFFFFF' : '#05070C';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (isNext) {
          ctx.strokeStyle = baseLineColor;
          ctx.lineWidth = 1.6;
          ctx.globalAlpha = 0.9 * challengeAlpha;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 8.2, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = palette.skyCircleBg;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = palette.skyCircleBg;
          ctx.strokeStyle = baseLineColor;
          ctx.lineWidth = 1.6;
          ctx.globalAlpha = 0.92 * challengeAlpha;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();

        // Register clickable station target
        targets.push({
          kind: res.item.kind,
          id: res.item.data.id,
          x: pt.x,
          y: pt.y,
          radius: 11,
          mag: cp.mag ?? res.item.data.mag,
          item: res.item,
        });

        // Station label pill (clutter-controlled for 110-object marathons)
        const isHoveredCp =
          hoveredChallengeCheckpointId !== null &&
          track.id === hoveredChallengeTrackId &&
          cp.id === hoveredChallengeCheckpointId;

        if (isHoveredCp) {
          const hoverRingColor =
            theme === 'red' ? '#FF5C5C' : theme === 'white' ? '#0284C7' : '#38BDF8';
          ctx.save();
          ctx.fillStyle =
            theme === 'red'
              ? 'rgba(255, 92, 92, 0.24)'
              : theme === 'white'
              ? 'rgba(2, 132, 199, 0.16)'
              : 'rgba(56, 189, 248, 0.25)';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = hoverRingColor;
          ctx.lineWidth = 1.9;
          ctx.shadowColor = hoverRingColor;
          ctx.shadowBlur = theme === 'white' ? 4 : 10;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 10.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        const shouldLabel =
          showAllLabels ||
          cp.observed ||
          isNext ||
          isSelectedCp ||
          isHoveredCp ||
          (!track.activeOnChart && track.id === hoveredChallengeTrackId && resolvedCps.length <= 36);
        if (
          shouldLabel &&
          pt.x >= 10 &&
          pt.x <= width - 10 &&
          pt.y >= 10 &&
          pt.y <= height - 10
        ) {
          const shortTag = cp.catalogId
            ? `${cp.code} ${cp.catalogId}`
            : `${cp.code} ${cp.name.slice(0, 10)}`;
          const badgeText = cp.observed ? `✓ ${shortTag}` : shortTag;
          ctx.save();
          ctx.globalAlpha = isHoveredCp ? 1 : challengeAlpha;
          ctx.font = '600 9.5px "IBM Plex Mono", "Pretendard", sans-serif';
          const tw = ctx.measureText(badgeText).width;
          const padX = 4.5;
          const pillH = 14.5;
          const pillW = tw + padX * 2;
          let bx = pt.x + 9;
          let by = pt.y - pillH / 2 - 7;
          if (bx + pillW > width - 6) bx = pt.x - 9 - pillW;
          if (by < 6) by = pt.y + 8;

          const accent = isHoveredCp
            ? theme === 'red'
              ? '#FF5C5C'
              : theme === 'white'
              ? '#0284C7'
              : '#38BDF8'
            : cp.observed
            ? goldSolid
            : baseLineColor;
          ctx.fillStyle = pillBg;
          ctx.strokeStyle = accent;
          ctx.lineWidth = isHoveredCp ? 1.6 : cp.observed || isNext ? 1.2 : 0.9;
          ctx.beginPath();
          ctx.roundRect(bx, by, pillW, pillH, 3.5);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = accent;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, bx + padX, by + pillH / 2 + 0.5);
          ctx.restore();
        }
      }

      // D. Print Mode Master Completion Certificate Ribbon (when 100% completed in White mode)
      if (isMasterCompleted && theme === 'white' && !isInnerClip) {
        const certText = `★ ${track.title} · 완주 인증 (${doneCount}/${totalCount}) ★`;
        ctx.save();
        ctx.globalAlpha = challengeAlpha;
        ctx.font = '700 12px "IBM Plex Sans", "Noto Sans KR", sans-serif';
        const cw = ctx.measureText(certText).width + 28;
        const ch = 26;
        const cxBox = width / 2 - cw / 2;
        const cyBox = 14;
        ctx.fillStyle = 'rgba(255, 251, 235, 0.96)';
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(cxBox, cyBox, cw, ch, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#92400E';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(certText, width / 2, cyBox + ch / 2 + 0.5);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // 10.9. Custom Asterisms, Star Chains, Hopping Vectors & Scale-Dependent Labels
  if (asterismCtx) {
    renderAsterismsPass({
      ctx,
      width,
      height,
      currentFovDeg: view.fsz,
      theme,
      projector: {
        project: (raDeg: number, decDeg: number, margin = 220) =>
          projectStereographic(raDeg, decDeg, proj, margin),
      },
      store: asterismCtx.store,
      drawingActive: asterismCtx.drawingActive,
      activeTool: asterismCtx.activeTool,
      eyepieceFovDeg: optics.eyepieceFovDeg,
      finderFovDeg: optics.finderFovDeg ?? 7.0,
      reticleLineWidth: optics.reticleLineWidth ?? 1.4,
      reticleOpacity: optics.reticleOpacity ?? 0.85,
      showReticleLabel: optics.showReticleLabel !== false,
      reticleLabelDirection: optics.reticleLabelDirection ?? 'ne',
      selectedObjectId: asterismCtx.selectedObjectId,
      editingNoteId: asterismCtx.editingNoteId,
      draft: asterismCtx.draft,
      hoverSnap: asterismCtx.hoverSnap,
      hoverPreview,
      isInnerClip,
      isSensorPhoto,
    });
  }

  // 11. Selection & Hover Reticles
  const isSelectedSolarHidden =
    selected?.kind === 'planet' &&
    (!layers.showSolarSystem || !isSolarGroupVisible(selected.data.group));
  if (selected && optics.showSelectionMark && !isSelectedSolarHidden) {
    const selPt = projectStereographic(selected.data.ra, selected.data.dec, proj, 30);
    if (selPt) {
      ctx.save();
      ctx.strokeStyle = palette.selectionRing;
      ctx.lineWidth = 1.5;
      const r = 13;
      ctx.beginPath();
      ctx.arc(selPt.x, selPt.y, r, 0, Math.PI * 2);
      ctx.moveTo(selPt.x - r - 5, selPt.y);
      ctx.lineTo(selPt.x - r + 2, selPt.y);
      ctx.moveTo(selPt.x + r - 2, selPt.y);
      ctx.lineTo(selPt.x + r + 5, selPt.y);
      ctx.moveTo(selPt.x, selPt.y - r - 5);
      ctx.lineTo(selPt.x, selPt.y - r + 2);
      ctx.moveTo(selPt.x, selPt.y + r - 2);
      ctx.lineTo(selPt.x, selPt.y + r + 5);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (hoveredId) {
    const hTarget = targets.find((t) => t.id === hoveredId);
    const isHoveredSelected =
      selected &&
      (hoveredId === selected.data.id ||
        (selected.kind === 'dso' &&
          hTarget?.kind === 'dso' &&
          hoveredId.replace(/\s+/g, '').toUpperCase() ===
            selected.data.id.replace(/\s+/g, '').toUpperCase()));
    if (hTarget && !isHoveredSelected) {
      ctx.save();
      ctx.strokeStyle = palette.selectionRing;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(hTarget.x, hTarget.y, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 11.8. Subtle Horizon Atmospheric Extinction Band (drawn BEFORE labels so horizon haze does not blur/dim text)
  if (extActive && !isSensorPhoto) {
    drawAtmosphericExtinctionBand(
      ctx,
      width,
      height,
      view,
      theme,
      proj,
      lstDeg,
      observer.lat,
      extK
    );
  }

  // 11.9. Celestial Poles (NCP / SCP small cross markers)
  if (layers.showCelestialPoles && !isSensorPhoto) {
    const poles = [
      {
        raDeg: 0,
        decDeg: 90,
        label:
          nameLang === 'en'
            ? 'NCP'
            : nameLang === 'ko_en'
            ? '천구 북극 (NCP)'
            : '천구 북극',
      },
      {
        raDeg: 0,
        decDeg: -90,
        label:
          nameLang === 'en'
            ? 'SCP'
            : nameLang === 'ko_en'
            ? '천구 남극 (SCP)'
            : '천구 남극',
      },
    ];
    const poleColor =
      theme === 'white' ? '#0284C7' : theme === 'red' ? '#FF5252' : '#38BDF8';
    const poleHalo =
      theme === 'white'
        ? 'rgba(255,255,255,0.88)'
        : theme === 'red'
        ? 'rgba(10,0,0,0.88)'
        : 'rgba(6,10,18,0.85)';

    ctx.save();
    ctx.lineCap = 'round';
    for (const pole of poles) {
      const pt = projectStereographic(pole.raDeg, pole.decDeg, proj, 24);
      if (!pt) continue;
      const px = Math.round(pt.x) + 0.5;
      const py = Math.round(pt.y) + 0.5;
      const arm = 5.5;

      ctx.beginPath();
      ctx.moveTo(px - arm, py);
      ctx.lineTo(px + arm, py);
      ctx.moveTo(px, py - arm);
      ctx.lineTo(px, py + arm);

      ctx.strokeStyle = poleHalo;
      ctx.lineWidth = 2.8;
      ctx.stroke();

      ctx.strokeStyle = poleColor;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      labelCandidates.push({
        priority: 0.4,
        x: pt.x,
        y: pt.y,
        radius: arm + 2,
        text: pole.label,
        color: poleColor,
        font: '600 9.5px "IBM Plex Mono", monospace',
        alpha: 0.92,
      });
    }
    ctx.restore();
  }

  // 12. Collision-Free Label Pass (dynamic star vs DSO priority + integer-snapped halo legibility)
  // Occlude background star/DSO/double labels and hover/click hit targets lying behind Moon, Sun, or planet discs
  if (occludingBodyDiscs.length > 0) {
    const isBehindSolidBody = (px: number, py: number, pad = 0): boolean => {
      for (let i = 0; i < occludingBodyDiscs.length; i++) {
        const d = occludingBodyDiscs[i];
        const rr = d.r + pad;
        const dx = px - d.x;
        const dy = py - d.y;
        if (dx * dx + dy * dy <= rr * rr) return true;
      }
      return false;
    };

    for (let i = targets.length - 1; i >= 0; i--) {
      const t = targets[i];
      if (t.kind !== 'planet' && isBehindSolidBody(t.x, t.y, 0)) {
        targets.splice(i, 1);
      }
    }
    for (let i = labelCandidates.length - 1; i >= 0; i--) {
      const c = labelCandidates[i];
      if (c.kind !== 'solar' && isBehindSolidBody(c.x, c.y, 1.5)) {
        labelCandidates.splice(i, 1);
      }
    }
  }

  // Register every labeled star/DSO target as an obstacle so no label ever obscures a target symbol
  for (const cand of labelCandidates) {
    if (cand.placementMode === 'horizontalSides') {
      placer.registerObstacle(cand.x, cand.y, Math.max(2.5, cand.radius + 1));
    }
  }
  // Dynamically resolve local star vs DSO crowding and assign opposite-side placement hints
  resolveStarDsoLabelContention(labelCandidates, labelPriorityCtx);
  // Deterministic pan-invariant sort order (priority → magnitude → text)
  labelCandidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const ma = a.mag ?? 99;
    const mb = b.mag ?? 99;
    if (ma !== mb) return ma - mb;
    return a.text.localeCompare(b.text);
  });
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  const labelHaloWidth = hipsVisible ? 2.6 : 1.8;
  const labelHaloStroke =
    theme === 'white'
      ? 'rgba(255,255,255,0.88)'
      : theme === 'red'
      ? hipsVisible
        ? 'rgba(6,0,0,0.88)'
        : 'rgba(6,0,0,0.68)'
      : hipsVisible
      ? 'rgba(2,3,6,0.88)'
      : 'rgba(2,3,6,0.72)';
  ctx.lineWidth = labelHaloWidth;
  ctx.strokeStyle = labelHaloStroke;

  for (const cand of labelCandidates) {
    ctx.font = cand.font;
    const textW = ctx.measureText(cand.text).width;
    const textH = 13;
    const pos = placer.placeLabel(
      cand.x,
      cand.y,
      cand.radius,
      textW,
      textH,
      width,
      height,
      cand.placementMode ?? 'default',
      {
        preferSide: cand.preferSide,
        allowExtendedSearch: cand.isImportant,
        ignoreCircularObstacles: cand.ignoreCircularObstacles,
      }
    );
    if (pos) {
      const drawX = Math.round(pos.x);
      const drawY = Math.round(pos.y + textH * 0.5);
      ctx.globalAlpha = cand.alpha ?? 1;
      ctx.strokeText(cand.text, drawX, drawY);
      ctx.fillStyle = cand.color;
      ctx.fillText(cand.text, drawX, drawY);
    }
  }
  ctx.restore();

  // 12.5. Observatory Mountain Terrain Silhouette (occludes sky objects below the ridge)
  if (layers.showTerrain) {
    drawTerrainSilhouette(
      ctx,
      width,
      height,
      view,
      theme,
      proj,
      lstDeg,
      observer.lat
    );
  }

  // 12.6. Horizon Cardinal Direction Labels (rendered strictly once above terrain & sky labels)
  if (layers.showHorizon) {
    ctx.save();
    ctx.fillStyle = palette.horizonText;
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cardinalAzList =
      view.coordSystem === 'horizontal'
        ? [0, 45, 90, 135, 180, 225, 270, 315]
        : [0, 90, 180, 270];
    const labelAltDeg = Math.min(1.4, Math.max(0.15, view.fsz * 0.015));
    for (const az of cardinalAzList) {
      const eq = horizontalToEquatorial(labelAltDeg, az, lstDeg, observer.lat);
      const pt = projectStereographic(eq.raDeg, eq.decDeg, proj, 10);
      if (pt) {
        ctx.fillText(formatCardinalLabel(az, nameLang), pt.x, pt.y);
      }
    }
    ctx.restore();
  }

  if (applySkyCircleClip) {
    ctx.restore();
    if (hipsVisible) {
      ctx.save();
      ctx.fillStyle = palette.bg;
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.arc(width / 2, height / 2, halfSkyRadius, 0, Math.PI * 2, true);
      ctx.fill('evenodd');
      ctx.restore();
    }
    ctx.save();
    ctx.strokeStyle = palette.gridEq;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, halfSkyRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (!isInnerClip && proj.projection === 'equirectangular') {
    const lat0Rad = (view.coordSystem === 'horizontal' ? proj.alt0Deg : proj.dec0Deg) * DEG2RAD;
    const dirY = proj.flipV ? 1 : -1;
    const halfSpanU = Math.PI * proj.scale;
    const vNorth = (Math.PI * 0.5 - lat0Rad) * proj.scale * dirY;
    const vSouth = (-Math.PI * 0.5 - lat0Rad) * proj.scale * dirY;
    const rTop = Math.min(vNorth, vSouth);
    const rH = Math.abs(vNorth - vSouth);
    ctx.save();
    ctx.translate(width / 2, height / 2);
    if (proj.rotationDeg !== 0) ctx.rotate(proj.rotationDeg * DEG2RAD);
    ctx.strokeStyle = palette.gridEq;
    ctx.lineWidth = 1.25;
    ctx.strokeRect(-halfSpanU, rTop, halfSpanU * 2, rH);
    ctx.restore();
  }

  return {
    targets,
    magLimit,
    dsoMagLimit: dsoMagCutoff,
    visibleStarCount,
    visibleGaiaCount,
    visibleDsoCount,
    visibleDoubleCount,
    visibleSolarCount,
    activeStarHop,
    northAngleDeg: proj.northAngleDeg,
  };
}

function clipSegmentToRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): { x1: number; y1: number; x2: number; y2: number } | null {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  if (
    clip(-dx, x1 - minX) &&
    clip(dx, maxX - x1) &&
    clip(-dy, y1 - minY) &&
    clip(dy, maxY - y1)
  ) {
    return {
      x1: x1 + t0 * dx,
      y1: y1 + t0 * dy,
      x2: x1 + t1 * dx,
      y2: y1 + t1 * dy,
    };
  }
  return null;
}

function drawRulerOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: ThemeMode,
  proj: ProjectionParams,
  rulerCtx: RulerRenderContext,
  innerZones?: { proj: ProjectionParams; clipR: number }[],
  nameLang: ObjectNameLanguage = 'ko'
): void {
  const { active, measurement, hoverPoint } = rulerCtx;
  if (!active && !measurement) return;

  const cx = width / 2;
  const cy = height / 2;
  const projectPointWithZone = (
    pt: RulerPoint
  ): { x: number; y: number; activeProj: ProjectionParams } | null => {
    if (innerZones && innerZones.length > 0) {
      for (const zone of innerZones) {
        const innerP = projectStereographic(pt.raDeg, pt.decDeg, zone.proj, 4000);
        if (innerP && Math.hypot(innerP.x - cx, innerP.y - cy) <= zone.clipR) {
          return { x: innerP.x, y: innerP.y, activeProj: zone.proj };
        }
      }
    }
    const p = projectStereographic(pt.raDeg, pt.decDeg, proj, 4000);
    return p ? { x: p.x, y: p.y, activeProj: proj } : null;
  };

  const strokeColor =
    theme === 'white' ? '#D97706' : theme === 'red' ? '#FF5252' : '#FBBF24';
  const strokePreviewColor =
    theme === 'white'
      ? 'rgba(217, 119, 6, 0.85)'
      : theme === 'red'
      ? 'rgba(255, 82, 82, 0.85)'
      : 'rgba(251, 191, 36, 0.88)';
  const northAccent =
    theme === 'white' ? '#DC2626' : theme === 'red' ? '#FF7A7A' : '#38BDF8';
  const dialFill =
    theme === 'white'
      ? 'rgba(255, 251, 235, 0.28)'
      : theme === 'red'
      ? 'rgba(30, 3, 3, 0.26)'
      : 'rgba(8, 15, 29, 0.28)';
  const dialRingColor =
    theme === 'white'
      ? 'rgba(180, 83, 9, 0.62)'
      : theme === 'red'
      ? 'rgba(255, 92, 92, 0.56)'
      : 'rgba(251, 191, 36, 0.55)';
  const dialSubRingColor =
    theme === 'white'
      ? 'rgba(180, 83, 9, 0.25)'
      : theme === 'red'
      ? 'rgba(255, 92, 92, 0.24)'
      : 'rgba(251, 191, 36, 0.22)';
  const dialTickMinor =
    theme === 'white'
      ? 'rgba(146, 64, 14, 0.42)'
      : theme === 'red'
      ? 'rgba(255, 110, 110, 0.38)'
      : 'rgba(253, 230, 138, 0.36)';
  const dialTickMajor =
    theme === 'white'
      ? 'rgba(180, 83, 9, 0.85)'
      : theme === 'red'
      ? 'rgba(255, 118, 118, 0.82)'
      : 'rgba(253, 224, 71, 0.82)';
  const dialTextColor =
    theme === 'white'
      ? 'rgba(120, 53, 15, 0.92)'
      : theme === 'red'
      ? 'rgba(255, 150, 150, 0.88)'
      : 'rgba(254, 243, 199, 0.86)';
  const sweepFill =
    theme === 'white'
      ? 'rgba(217, 119, 6, 0.16)'
      : theme === 'red'
      ? 'rgba(255, 82, 82, 0.17)'
      : 'rgba(251, 191, 36, 0.16)';
  const haloColor =
    theme === 'white'
      ? 'rgba(255, 255, 255, 0.86)'
      : theme === 'red'
      ? 'rgba(10, 0, 0, 0.88)'
      : 'rgba(6, 10, 18, 0.86)';
  const badgeBg =
    theme === 'white'
      ? 'rgba(255, 255, 255, 0.94)'
      : theme === 'red'
      ? 'rgba(20, 2, 2, 0.92)'
      : 'rgba(8, 13, 24, 0.92)';
  const badgeBorder =
    theme === 'white'
      ? 'rgba(217, 119, 6, 0.85)'
      : theme === 'red'
      ? 'rgba(255, 82, 82, 0.85)'
      : 'rgba(251, 191, 36, 0.85)';
  const badgeText =
    theme === 'white' ? '#92400E' : theme === 'red' ? '#FF8080' : '#FDE68A';

  const drawRoundedBadge = (
    centerX: number,
    centerY: number,
    text: string,
    dashedBorder: boolean,
    font = '600 12px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    boxH = 22
  ): { x: number; y: number; w: number; h: number } => {
    ctx.save();
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textW = ctx.measureText(text).width;
    const padX = 7;
    const boxW = textW + padX * 2;
    const bx = Math.max(8, Math.min(width - boxW - 8, centerX - boxW / 2));
    const by = Math.max(8, Math.min(height - boxH - 8, centerY - boxH / 2));
    const r = 4;

    ctx.beginPath();
    ctx.moveTo(bx + r, by);
    ctx.lineTo(bx + boxW - r, by);
    ctx.quadraticCurveTo(bx + boxW, by, bx + boxW, by + r);
    ctx.lineTo(bx + boxW, by + boxH - r);
    ctx.quadraticCurveTo(bx + boxW, by + boxH, bx + boxW - r, by + boxH);
    ctx.lineTo(bx + r, by + boxH);
    ctx.quadraticCurveTo(bx, by + boxH, bx, by + boxH - r);
    ctx.lineTo(bx, by + r);
    ctx.quadraticCurveTo(bx, by, bx + r, by);
    ctx.closePath();

    ctx.fillStyle = badgeBg;
    ctx.fill();
    ctx.strokeStyle = badgeBorder;
    ctx.lineWidth = dashedBorder ? 1.1 : 1.35;
    if (dashedBorder) ctx.setLineDash([3, 2]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = badgeText;
    ctx.fillText(text, bx + boxW / 2, by + boxH / 2 + 0.5);
    ctx.restore();
    return { x: bx, y: by, w: boxW, h: boxH };
  };

  const drawEndpoint = (
    x: number,
    y: number,
    snapped: boolean,
    isPreview: boolean
  ) => {
    ctx.save();
    ctx.globalAlpha = isPreview ? 0.82 : 1;
    // Outer snap ring when anchored to a celestial object
    if (snapped) {
      ctx.beginPath();
      ctx.arc(x, y, 8.5, 0, Math.PI * 2);
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
    // Crisp target marker circle
    ctx.beginPath();
    ctx.arc(x, y, 4.2, 0, Math.PI * 2);
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Inner precision center dot
    ctx.beginPath();
    ctx.arc(x, y, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = strokeColor;
    ctx.fill();
    ctx.restore();
  };

  /**
   * Compute the local orthonormal celestial bearing basis (North = 0°, East = 90°)
   * in screen pixel space at a given sky coordinate. Because stereographic projection
   * is conformal, this automatically aligns with Equatorial, Alt-Az, Flip H/V, and
   * rotated eyepiece views everywhere on the celestial sphere.
   */
  const computeLocalBearingBasis = (
    pt: RulerPoint,
    originX: number,
    originY: number,
    activeProj: ProjectionParams
  ): {
    vNx: number;
    vNy: number;
    vEx: number;
    vEy: number;
    angleN: number;
    anticlockwise: boolean;
  } => {
    const epsDeg = Math.min(0.05, Math.max(0.0005, activeProj.fovDeg * 0.002));
    const decSafe = Math.max(-89.9, Math.min(89.9, pt.decDeg));
    const northStep = decSafe > 89.7 ? -epsDeg : epsDeg;
    const pN = projectStereographicRaw(pt.raDeg, decSafe + northStep, activeProj, -0.95);

    let vNx = 0;
    let vNy = -1;
    if (pN) {
      const sign = northStep > 0 ? 1 : -1;
      const dx = (pN.x - originX) * sign;
      const dy = (pN.y - originY) * sign;
      const len = Math.hypot(dx, dy);
      if (len > 1e-6) {
        vNx = dx / len;
        vNy = dy / len;
      }
    }

    const cosD = Math.max(0.01, Math.cos(decSafe * DEG2RAD));
    const dRa = epsDeg / cosD;
    const pE = projectStereographicRaw(pt.raDeg + dRa, decSafe, activeProj, -0.95);

    let vEx = -vNy;
    let vEy = vNx;
    if (pE) {
      let dx = pE.x - originX;
      let dy = pE.y - originY;
      // Gram-Schmidt orthogonalize against vN
      const dot = dx * vNx + dy * vNy;
      dx -= dot * vNx;
      dy -= dot * vNy;
      const len = Math.hypot(dx, dy);
      if (len > 1e-6) {
        vEx = dx / len;
        vEy = dy / len;
      }
    }

    const cross = vNx * vEy - vNy * vEx;
    return {
      vNx,
      vNy,
      vEx,
      vEy,
      angleN: Math.atan2(vNy, vNx),
      anticlockwise: cross < 0,
    };
  };

  /**
   * Render a 360° astronomical bearing protractor centered on the first ruler point.
   */
  const drawBearingProtractor = (
    sx: number,
    sy: number,
    dialR: number,
    basis: {
      vNx: number;
      vNy: number;
      vEx: number;
      vEy: number;
      angleN: number;
      anticlockwise: boolean;
    },
    activePaDeg: number | null,
    isPreview: boolean,
    segLenPx: number
  ) => {
    const dirVec = (deg: number) => {
      const rad = deg * DEG2RAD;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      return {
        x: c * basis.vNx + s * basis.vEx,
        y: c * basis.vNy + s * basis.vEy,
      };
    };

    ctx.save();

    // 1. Subtle translucent dial backdrop so degree marks remain legible on any starfield
    ctx.beginPath();
    ctx.arc(sx, sy, dialR, 0, Math.PI * 2);
    ctx.fillStyle = dialFill;
    ctx.fill();

    // 2. Active swept bearing sector (0° N -> activePaDeg)
    if (activePaDeg !== null && Number.isFinite(activePaDeg)) {
      const paRad = activePaDeg * DEG2RAD;
      const endAngle = basis.angleN + (basis.anticlockwise ? -paRad : paRad);
      const sectorR = Math.min(dialR - 11, Math.max(26, dialR * 0.48));

      if (activePaDeg > 0.05) {
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.arc(sx, sy, sectorR, basis.angleN, endAngle, basis.anticlockwise);
        ctx.closePath();
        ctx.fillStyle = sweepFill;
        ctx.fill();

        // Crisp inner angle sweep arc
        ctx.beginPath();
        ctx.arc(sx, sy, sectorR, basis.angleN, endAngle, basis.anticlockwise);
        ctx.strokeStyle = isPreview ? strokePreviewColor : strokeColor;
        ctx.lineWidth = 1.35;
        ctx.stroke();

        // Highlighted outer bearing arc along the 360° protractor ring
        ctx.beginPath();
        ctx.arc(sx, sy, dialR, basis.angleN, endAngle, basis.anticlockwise);
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = isPreview ? strokePreviewColor : strokeColor;
        ctx.lineWidth = 2.1;
        ctx.stroke();
      }
    }

    // 3. Outer & inner calibration rings
    ctx.beginPath();
    ctx.arc(sx, sy, dialR, 0, Math.PI * 2);
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = dialRingColor;
    ctx.lineWidth = 1.15;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(sx, sy, dialR - 11, 0, Math.PI * 2);
    ctx.strokeStyle = dialSubRingColor;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // 4. Faint cardinal reference crosshairs (N-S, E-W) + highlighted North 0° ray
    const innerCrossR = dialR - 11;
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = dialSubRingColor;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(sx - basis.vNx * innerCrossR, sy - basis.vNy * innerCrossR);
    ctx.lineTo(sx + basis.vNx * innerCrossR, sy + basis.vNy * innerCrossR);
    ctx.moveTo(sx - basis.vEx * innerCrossR, sy - basis.vEy * innerCrossR);
    ctx.lineTo(sx + basis.vEx * innerCrossR, sy + basis.vEy * innerCrossR);
    ctx.stroke();

    // Highlighted 0° North baseline from center to N rim
    ctx.strokeStyle = northAccent;
    ctx.globalAlpha = activePaDeg !== null ? 0.72 : 0.5;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + basis.vNx * dialR, sy + basis.vNy * dialR);
    ctx.stroke();
    ctx.restore();

    // 5. 360° graduation ticks (every 5°, emphasized at 10°, 30°, 90°)
    for (let deg = 0; deg < 360; deg += 5) {
      const u = dirVec(deg);
      const isCardinal = deg % 90 === 0;
      const isMajor = deg % 30 === 0;
      const isTen = deg % 10 === 0;
      const tickLen = isCardinal ? 11.5 : isMajor ? 8.5 : isTen ? 5.8 : 3.4;

      const xOuter = sx + u.x * dialR;
      const yOuter = sy + u.y * dialR;
      const xInner = sx + u.x * (dialR - tickLen);
      const yInner = sy + u.y * (dialR - tickLen);

      ctx.beginPath();
      ctx.moveTo(xOuter, yOuter);
      ctx.lineTo(xInner, yInner);
      ctx.strokeStyle =
        deg === 0
          ? northAccent
          : isCardinal || isMajor
          ? dialTickMajor
          : dialTickMinor;
      ctx.lineWidth = isCardinal ? 1.7 : isMajor ? 1.25 : isTen ? 0.95 : 0.7;
      ctx.stroke();
    }

    // 6. North (0°) outward pointer triangle on the rim
    {
      const tipX = sx + basis.vNx * (dialR + 6.5);
      const tipY = sy + basis.vNy * (dialR + 6.5);
      const baseX = sx + basis.vNx * (dialR + 0.5);
      const baseY = sy + basis.vNy * (dialR + 0.5);
      const halfW = 3.4;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX + basis.vEx * halfW, baseY + basis.vEy * halfW);
      ctx.lineTo(baseX - basis.vEx * halfW, baseY - basis.vEy * halfW);
      ctx.closePath();
      ctx.fillStyle = northAccent;
      ctx.fill();
    }

    // 7. Degree & Cardinal labels around the 360° rim (every 30°)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const cardinalMap: Record<number, string> = {
      0: `${formatCardinalLabel(0, nameLang)} 0°`,
      90: `${formatCardinalLabel(90, nameLang)} 90°`,
      180: `${formatCardinalLabel(180, nameLang)} 180°`,
      270: `${formatCardinalLabel(270, nameLang)} 270°`,
    };
    for (let deg = 0; deg < 360; deg += 30) {
      const u = dirVec(deg);
      const isCardinal = deg % 90 === 0;
      const labelDist = deg === 0 ? dialR + 18.5 : isCardinal ? dialR + 17.5 : dialR + 13.5;
      const lx = sx + u.x * labelDist;
      const ly = sy + u.y * labelDist;
      const text = cardinalMap[deg] ?? `${deg}°`;

      ctx.font = isCardinal
        ? '700 10.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        : '500 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = 3;
      ctx.strokeText(text, lx, ly);
      ctx.fillStyle =
        deg === 0 ? northAccent : isCardinal ? badgeText : dialTextColor;
      ctx.fillText(text, lx, ly);
    }

    // 8. Active bearing index marker on the 360° rim (+ dashed extension ray if endpoint is inside dial)
    if (activePaDeg !== null && Number.isFinite(activePaDeg)) {
      const uRay = dirVec(activePaDeg);
      const rimX = sx + uRay.x * dialR;
      const rimY = sy + uRay.y * dialR;

      if (segLenPx < dialR - 4) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = isPreview ? strokePreviewColor : strokeColor;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sx + uRay.x * segLenPx, sy + uRay.y * segLenPx);
        ctx.lineTo(rimX, rimY);
        ctx.stroke();
        ctx.restore();
      }

      // Outward needle tick on the rim
      ctx.beginPath();
      ctx.moveTo(sx + uRay.x * (dialR - 5), sy + uRay.y * (dialR - 5));
      ctx.lineTo(sx + uRay.x * (dialR + 5), sy + uRay.y * (dialR + 5));
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Glowing rim bead
      ctx.beginPath();
      ctx.arc(rimX, rimY, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = strokeColor;
      ctx.fill();
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    ctx.restore();
  };

  /**
   * Build screen polyline along the true great-circle arc between two celestial points
   * so the ray departs startScreen at the exact spherical bearing (Position Angle).
   */
  const buildGeodesicScreenPoints = (
    p1: RulerPoint,
    p2: RulerPoint,
    sepDeg: number,
    activeProj: ProjectionParams,
    startScreen: { x: number; y: number },
    endScreen: { x: number; y: number }
  ): Array<{ x: number; y: number }> => {
    if (sepDeg <= 1.5 || sepDeg >= 179.5) {
      return [startScreen, endScreen];
    }
    const steps = Math.max(4, Math.min(48, Math.ceil(sepDeg / 1.5)));
    const a1 = p1.raDeg * DEG2RAD;
    const d1 = p1.decDeg * DEG2RAD;
    const a2 = p2.raDeg * DEG2RAD;
    const d2 = p2.decDeg * DEG2RAD;

    const x1 = Math.cos(d1) * Math.cos(a1);
    const y1 = Math.cos(d1) * Math.sin(a1);
    const z1 = Math.sin(d1);
    const x2 = Math.cos(d2) * Math.cos(a2);
    const y2 = Math.cos(d2) * Math.sin(a2);
    const z2 = Math.sin(d2);

    const omega = sepDeg * DEG2RAD;
    const sinOmega = Math.sin(omega);
    if (sinOmega < 1e-6) return [startScreen, endScreen];

    const pts: Array<{ x: number; y: number }> = [startScreen];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const w1 = Math.sin((1 - t) * omega) / sinOmega;
      const w2 = Math.sin(t * omega) / sinOmega;
      const x = w1 * x1 + w2 * x2;
      const y = w1 * y1 + w2 * y2;
      const z = Math.max(-1, Math.min(1, w1 * z1 + w2 * z2));
      const decDeg = Math.asin(z) * RAD2DEG;
      const raDeg = ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;
      const projected = projectStereographicRaw(raDeg, decDeg, activeProj, -0.35);
      if (!projected) return [startScreen, endScreen];
      pts.push({ x: projected.x, y: projected.y });
    }
    pts.push(endScreen);
    return pts;
  };

  ctx.save();

  // Before the first click: show subtle snap indicator when hovering a celestial target
  if (!measurement) {
    if (active && hoverPoint?.snapped) {
      const hp = projectPointWithZone(hoverPoint);
      if (hp) {
        drawEndpoint(hp.x, hp.y, true, true);
      }
    }
    ctx.restore();
    return;
  }

  const startProj = projectPointWithZone(measurement.start);
  const endPoint = measurement.end ?? (active ? hoverPoint : null);
  const isPreview = measurement.end === null;
  const endProj = endPoint ? projectPointWithZone(endPoint) : null;

  const dialR = Math.round(Math.min(Math.max(82, Math.min(width, height) * 0.145), 116));

  if (startProj) {
    const basis = computeLocalBearingBasis(
      measurement.start,
      startProj.x,
      startProj.y,
      startProj.activeProj
    );

    let sepDeg = 0;
    let paDeg: number | null = null;
    let segLenPx = 0;
    let hasActiveRay = false;

    if (endProj && endPoint) {
      sepDeg = angularDistanceDeg(
        measurement.start.raDeg,
        measurement.start.decDeg,
        endPoint.raDeg,
        endPoint.decDeg
      );
      segLenPx = Math.hypot(endProj.x - startProj.x, endProj.y - startProj.y);
      if (sepDeg >= 1e-5 && segLenPx >= 3) {
        paDeg = positionAngleDeg(
          measurement.start.raDeg,
          measurement.start.decDeg,
          endPoint.raDeg,
          endPoint.decDeg
        );
        hasActiveRay = true;
      }
    }

    // 1. Always render the 360° bearing protractor centered on the first point
    drawBearingProtractor(
      startProj.x,
      startProj.y,
      dialR,
      basis,
      hasActiveRay ? paDeg : null,
      isPreview,
      segLenPx
    );

    if (endProj && endPoint && hasActiveRay && paDeg !== null) {
      // 2. Geodesic (great-circle) connecting line (halo + crisp foreground stroke)
      const sameZone = startProj.activeProj === endProj.activeProj;
      const linePts = sameZone
        ? buildGeodesicScreenPoints(
            measurement.start,
            endPoint,
            sepDeg,
            startProj.activeProj,
            startProj,
            endProj
          )
        : [startProj, endProj];

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (isPreview) {
        ctx.setLineDash([6, 4]);
      }
      ctx.beginPath();
      ctx.moveTo(linePts[0].x, linePts[0].y);
      for (let i = 1; i < linePts.length; i++) {
        ctx.lineTo(linePts[i].x, linePts[i].y);
      }
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = 3.8;
      ctx.stroke();

      ctx.strokeStyle = isPreview ? strokePreviewColor : strokeColor;
      ctx.lineWidth = 1.75;
      ctx.stroke();
      ctx.restore();

      // 3. Endpoint markers
      drawEndpoint(startProj.x, startProj.y, Boolean(measurement.start.snapped), false);
      drawEndpoint(endProj.x, endProj.y, Boolean(endPoint.snapped), isPreview);

      // 4. Distance & Bearing (방위) badges with zero-overlap placement
      const distStr = formatAngularDistanceDMS(sepDeg);
      const compass = getCompassDirection(paDeg, nameLang);
      const bearingStr = `${nameLang === 'en' ? 'PA' : '방위'} ${paDeg.toFixed(1)}° (${compass})`;

      // Find midpoint on the rendered geodesic (or visible clipped segment)
      const midIdx = Math.floor(linePts.length / 2);
      const geoMid = linePts[midIdx] ?? {
        x: (startProj.x + endProj.x) / 2,
        y: (startProj.y + endProj.y) / 2,
      };
      const visibleSeg = clipSegmentToRect(
        startProj.x,
        startProj.y,
        endProj.x,
        endProj.y,
        28,
        28,
        Math.max(30, width - 28),
        Math.max(30, height - 28)
      );

      const midX =
        linePts.length > 2 &&
        geoMid.x >= 28 &&
        geoMid.x <= width - 28 &&
        geoMid.y >= 28 &&
        geoMid.y <= height - 28
          ? geoMid.x
          : visibleSeg
          ? (visibleSeg.x1 + visibleSeg.x2) / 2
          : geoMid.x;
      let midY =
        linePts.length > 2 &&
        geoMid.x >= 28 &&
        geoMid.x <= width - 28 &&
        geoMid.y >= 28 &&
        geoMid.y <= height - 28
          ? geoMid.y
          : visibleSeg
          ? (visibleSeg.y1 + visibleSeg.y2) / 2
          : geoMid.y;

      if (segLenPx >= dialR + 58) {
        // Place bearing badge along the active ray just outside the dial rim (shifted slightly sideways so it doesn't sit on the line)
        const paRad = paDeg * DEG2RAD;
        const rayX = Math.cos(paRad) * basis.vNx + Math.sin(paRad) * basis.vEx;
        const rayY = Math.cos(paRad) * basis.vNy + Math.sin(paRad) * basis.vEy;
        // Perpendicular offset toward the swept interior side
        const perpSign = basis.anticlockwise ? 1 : -1;
        const perpX = -rayY * perpSign;
        const perpY = rayX * perpSign;
        const bCx = Math.max(58, Math.min(width - 58, startProj.x + rayX * (dialR + 30) + perpX * 18));
        const bCy = Math.max(18, Math.min(height - 18, startProj.y + rayY * (dialR + 30) + perpY * 18));

        const distFromMid = Math.hypot(bCx - midX, bCy - midY);
        if (distFromMid > 64) {
          drawRoundedBadge(midX, midY, distStr, isPreview);
          drawRoundedBadge(
            bCx,
            bCy,
            bearingStr,
            isPreview,
            '600 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            20
          );
        } else {
          drawRoundedBadge(midX, midY, `${distStr} · ${bearingStr}`, isPreview);
        }
      } else {
        // Short line inside/near the dial: single crisp combined badge offset cleanly outside the ray
        if (segLenPx < 36) {
          midY = Math.max(22, midY - 22);
        }
        drawRoundedBadge(
          midX,
          midY,
          `${distStr} · ${bearingStr}`,
          isPreview
        );
      }
    } else {
      drawEndpoint(startProj.x, startProj.y, Boolean(measurement.start.snapped), false);
    }
  }

  ctx.restore();
}

/** Reticle for a generic mount's current pointing (ASCOM / Alpaca / INDI). */
export function drawEquipmentPointingOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: ThemeMode,
  proj: ProjectionParams,
  p: EquipmentPointingOverlay
): void {
  if (!Number.isFinite(p.raDeg) || !Number.isFinite(p.decDeg)) return;
  const pt = projectStereographic(p.raDeg, p.decDeg, proj, 40);
  if (!pt) return;
  const color =
    theme === 'red' ? '#F87171' : theme === 'white' ? '#B45309' : p.slewing ? '#FDE68A' : '#F59E0B';
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.6;
  ctx.setLineDash(p.slewing ? [4, 3] : []);
  const r = 13;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    ctx.moveTo(pt.x + dx * (r - 5), pt.y + dy * (r - 5));
    ctx.lineTo(pt.x + dx * (r + 7), pt.y + dy * (r + 7));
  }
  ctx.stroke();
  ctx.font = '600 10.5px ui-sans-serif, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  const label = `${p.label}${p.slewing ? ' · 이동 중' : p.tracking === false ? ' · 추적 꺼짐' : ''}`;
  const tx = Math.min(width - ctx.measureText(label).width - 4, pt.x + r + 10);
  const ty = Math.max(10, Math.min(height - 10, pt.y - r - 6));
  ctx.lineWidth = 3;
  ctx.strokeStyle = theme === 'white' ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.75)';
  ctx.strokeText(label, tx, ty);
  ctx.fillText(label, tx, ty);
  ctx.restore();
}

export function drawDwarfChartOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: ThemeMode,
  proj: ProjectionParams,
  overlay?: DwarfChartOverlayState | null
): void {
  if (!overlay || !overlay.connected) return;
  if (!Number.isFinite(overlay.pointingRaDeg) || !Number.isFinite(overlay.pointingDecDeg)) return;

  const isSlewing = overlay.gotoState === 1;
  const isSolving = overlay.gotoState === 4;
  const isActiveSlew = isSlewing || isSolving;
  const isCapturing = overlay.captureState === 1;
  const isTracking = overlay.trackingState === 1;

  const frameColor =
    theme === 'red'
      ? isActiveSlew
        ? '#FCA5A5'
        : '#EF4444'
      : theme === 'white'
      ? isActiveSlew
        ? '#D97706'
        : isCapturing
        ? '#059669'
        : '#0284C7'
      : isActiveSlew
      ? '#F59E0B'
      : isCapturing
      ? '#34D399'
      : '#38BDF8';

  const labelBg =
    theme === 'red'
      ? 'rgba(18, 2, 2, 0.88)'
      : theme === 'white'
      ? 'rgba(255, 255, 255, 0.92)'
      : 'rgba(10, 15, 26, 0.86)';

  const toVec = (raDeg: number, decDeg: number): [number, number, number] => {
    const a = raDeg * DEG2RAD;
    const d = decDeg * DEG2RAD;
    return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  };

  const vecToRaDec = (v: [number, number, number]): { raDeg: number; decDeg: number } => {
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    const raDeg = ((Math.atan2(v[1] / len, v[0] / len) * RAD2DEG) + 360) % 360;
    const decDeg = Math.asin(Math.max(-1, Math.min(1, v[2] / len))) * RAD2DEG;
    return { raDeg, decDeg };
  };

  const drawGreatCirclePath = (
    ra1: number,
    dec1: number,
    ra2: number,
    dec2: number,
    dashed: boolean,
    alpha: number,
    lineW: number
  ) => {
    const v1 = toVec(ra1, dec1);
    const v2 = toVec(ra2, dec2);
    const dot = Math.max(-1, Math.min(1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]));
    const omega = Math.acos(dot);
    if (omega < 1e-5) return;
    const steps = Math.max(10, Math.min(64, Math.ceil((omega * RAD2DEG) / 1.5)));
    const pts: { x: number; y: number }[] = [];
    const sinO = Math.sin(omega);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const w1 = sinO > 1e-4 ? Math.sin((1 - t) * omega) / sinO : 1 - t;
      const w2 = sinO > 1e-4 ? Math.sin(t * omega) / sinO : t;
      const v: [number, number, number] = [
        w1 * v1[0] + w2 * v2[0],
        w1 * v1[1] + w2 * v2[1],
        w1 * v1[2] + w2 * v2[2],
      ];
      const { raDeg, decDeg } = vecToRaDec(v);
      const p = projectStereographicRaw(raDeg, decDeg, proj, -0.2);
      if (p) pts.push({ x: p.x, y: p.y });
    }
    if (pts.length < 2) return;
    const maxJump = Math.max(width, height) * 1.1;
    ctx.save();
    ctx.strokeStyle = frameColor;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lineW;
    ctx.lineCap = 'round';
    ctx.setLineDash(dashed ? [6, 4] : []);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      if (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) < maxJump) {
        ctx.lineTo(pts[i].x, pts[i].y);
      } else {
        ctx.moveTo(pts[i].x, pts[i].y);
      }
    }
    ctx.stroke();
    ctx.restore();
  };

  // 1. Draw GoTo slew path + target reticle while slewing or solving
  if (
    isActiveSlew &&
    overlay.gotoTargetRaDeg !== null &&
    overlay.gotoTargetRaDeg !== undefined &&
    overlay.gotoTargetDecDeg !== null &&
    overlay.gotoTargetDecDeg !== undefined
  ) {
    if (
      overlay.gotoStartRaDeg !== null &&
      overlay.gotoStartRaDeg !== undefined &&
      overlay.gotoStartDecDeg !== null &&
      overlay.gotoStartDecDeg !== undefined
    ) {
      // Planned remaining route (dashed)
      drawGreatCirclePath(
        overlay.gotoStartRaDeg,
        overlay.gotoStartDecDeg,
        overlay.gotoTargetRaDeg,
        overlay.gotoTargetDecDeg,
        true,
        0.48,
        1.5
      );
      // Traveled wake from start to current pointing (solid)
      drawGreatCirclePath(
        overlay.gotoStartRaDeg,
        overlay.gotoStartDecDeg,
        overlay.pointingRaDeg,
        overlay.pointingDecDeg,
        false,
        0.92,
        2.2
      );
    } else {
      drawGreatCirclePath(
        overlay.pointingRaDeg,
        overlay.pointingDecDeg,
        overlay.gotoTargetRaDeg,
        overlay.gotoTargetDecDeg,
        true,
        0.7,
        1.7
      );
    }

    const pTarget = projectStereographicRaw(
      overlay.gotoTargetRaDeg,
      overlay.gotoTargetDecDeg,
      proj,
      -0.15
    );
    if (
      pTarget &&
      pTarget.x >= -40 &&
      pTarget.x <= width + 40 &&
      pTarget.y >= -40 &&
      pTarget.y <= height + 40
    ) {
      ctx.save();
      ctx.strokeStyle = frameColor;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(pTarget.x, pTarget.y, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(pTarget.x - 14, pTarget.y);
      ctx.lineTo(pTarget.x - 5, pTarget.y);
      ctx.moveTo(pTarget.x + 5, pTarget.y);
      ctx.lineTo(pTarget.x + 14, pTarget.y);
      ctx.moveTo(pTarget.x, pTarget.y - 14);
      ctx.lineTo(pTarget.x, pTarget.y - 5);
      ctx.moveTo(pTarget.x, pTarget.y + 5);
      ctx.lineTo(pTarget.x, pTarget.y + 14);
      ctx.stroke();
      const targetTag = overlay.activeTargetName
        ? `GoTo 목표 · ${overlay.activeTargetName}`
        : 'GoTo 목표';
      ctx.font = '600 10.5px "IBM Plex Mono", "Pretendard", sans-serif';
      const tw = ctx.measureText(targetTag).width + 10;
      ctx.fillStyle = labelBg;
      ctx.fillRect(pTarget.x + 12, pTarget.y - 18, tw, 17);
      ctx.strokeStyle = frameColor;
      ctx.lineWidth = 0.9;
      ctx.strokeRect(pTarget.x + 12, pTarget.y - 18, tw, 17);
      ctx.fillStyle = frameColor;
      ctx.textBaseline = 'middle';
      ctx.fillText(targetTag, pTarget.x + 17, pTarget.y - 9.5);
      ctx.restore();
    }
  }

  // 2. Compute exact sky-anchored FOV rectangle around (pointingRaDeg, pointingDecDeg)
  const pCenter = projectStereographicRaw(overlay.pointingRaDeg, overlay.pointingDecDeg, proj, -0.2);
  const centerOnScreen =
    Boolean(pCenter) &&
    pCenter!.x >= -60 &&
    pCenter!.x <= width + 60 &&
    pCenter!.y >= -60 &&
    pCenter!.y <= height + 60;

  if (pCenter && centerOnScreen) {
    const pHat = toVec(overlay.pointingRaDeg, overlay.pointingDecDeg);
    let upRef: [number, number, number] = [0, 0, 1];
    if (proj.coordSystem === 'horizontal') {
      const zenithEq = horizontalToEquatorial(89.9, 0, proj.lstDeg, proj.latDeg);
      upRef = toVec(zenithEq.raDeg, zenithEq.decDeg);
    }
    const dotUp = upRef[0] * pHat[0] + upRef[1] * pHat[1] + upRef[2] * pHat[2];
    let nVec: [number, number, number] = [
      upRef[0] - dotUp * pHat[0],
      upRef[1] - dotUp * pHat[1],
      upRef[2] - dotUp * pHat[2],
    ];
    let nLen = Math.hypot(nVec[0], nVec[1], nVec[2]);
    if (nLen < 1e-4) {
      nVec = [0, 1, 0];
      nLen = 1;
    }
    nVec = [nVec[0] / nLen, nVec[1] / nLen, nVec[2] / nLen];
    // East = nVec x pHat
    const eVec: [number, number, number] = [
      nVec[1] * pHat[2] - nVec[2] * pHat[1],
      nVec[2] * pHat[0] - nVec[0] * pHat[2],
      nVec[0] * pHat[1] - nVec[1] * pHat[0],
    ];

    // DWARF mini optics: Tele 150 mm ≈ 2.1°×1.2°, Wide 6.7 mm ≈ 45°×26° (16:9 sensors).
    // The camera shown as Main in the live monitor gets the solid frame + label; the other
    // camera is drawn as a thin dashed outline so both fields are visible on the chart.
    const mainIsWide = overlay.mainChannel === 'wide';
    const teleW = Math.max(0.2, overlay.fovWidthDeg);
    const teleH = Math.max(0.2, overlay.fovHeightDeg);
    const wideW = Math.max(5, overlay.wideFovWidthDeg ?? 45);
    const wideH = Math.max(3, overlay.wideFovHeightDeg ?? 26);
    const mainFovW = mainIsWide ? wideW : teleW;
    const mainFovH = mainIsWide ? wideH : teleH;
    const halfW = Math.tan((mainFovW / 2) * DEG2RAD);
    const halfH = Math.tan((mainFovH / 2) * DEG2RAD);

    const projectFramePoint = (sx: number, sy: number, hw: number, hh: number) => {
      const v: [number, number, number] = [
        pHat[0] + sx * hw * eVec[0] + sy * hh * nVec[0],
        pHat[1] + sx * hw * eVec[1] + sy * hh * nVec[1],
        pHat[2] + sx * hw * eVec[2] + sy * hh * nVec[2],
      ];
      const { raDeg, decDeg } = vecToRaDec(v);
      return projectStereographicRaw(raDeg, decDeg, proj, -0.25);
    };
    const projectCorner = (sx: number, sy: number) => projectFramePoint(sx, sy, halfW, halfH);

    // Sensor edges are straight in the camera's tangent plane but curve on the
    // stereographic chart. Four corners joined by straight lines were fine for the 2° tele
    // frame but visibly wrong for the 45° wide frame, so sample along each edge.
    const traceFramePath = (hw: number, hh: number): boolean => {
      const fovDeg = 2 * Math.atan(Math.max(hw, hh)) * RAD2DEG;
      const n = fovDeg < 5 ? 1 : Math.min(24, Math.ceil(fovDeg / 2.5));
      const edge: Array<[number, number]> = [];
      for (let i = 0; i < n; i++) edge.push([-1 + (2 * i) / n, 1]);
      for (let i = 0; i < n; i++) edge.push([1, 1 - (2 * i) / n]);
      for (let i = 0; i < n; i++) edge.push([1 - (2 * i) / n, -1]);
      for (let i = 0; i < n; i++) edge.push([-1, -1 + (2 * i) / n]);
      const pts = edge.map(([sx, sy]) => projectFramePoint(sx, sy, hw, hh));
      if (pts.some((pt) => !pt)) return false;
      const maxJump = Math.max(width, height) * 1.5;
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i <= pts.length; i++) {
        const a = pts[i - 1]!;
        const b = pts[i % pts.length]!;
        if (Math.hypot(b.x - a.x, b.y - a.y) > maxJump) return false;
        ctx.lineTo(b.x, b.y);
      }
      ctx.closePath();
      return true;
    };

    const cTL = projectCorner(-1, 1);
    const cTR = projectCorner(1, 1);
    const cBR = projectCorner(1, -1);
    const cBL = projectCorner(-1, -1);

    // Secondary (non-Main) camera frame: thin dashed outline with a small tag.
    {
      const secW = mainIsWide ? teleW : wideW;
      const secH = mainIsWide ? teleH : wideH;
      const sHw = Math.tan((secW / 2) * DEG2RAD);
      const sHh = Math.tan((secH / 2) * DEG2RAD);
      const sTL = projectFramePoint(-1, 1, sHw, sHh);
      const sBR = projectFramePoint(1, -1, sHw, sHh);
      const sizePx = sTL && sBR ? Math.hypot(sBR.x - sTL.x, sBR.y - sTL.y) : 0;
      if (sTL && sBR && sizePx >= 10 && sizePx < Math.hypot(width, height) * 6) {
        ctx.save();
        if (traceFramePath(sHw, sHh)) {
          ctx.strokeStyle = frameColor;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 1.1;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
          const secTag = `${mainIsWide ? '망원' : '광각'} ${secW.toFixed(secW < 10 ? 1 : 0)}°×${secH.toFixed(secH < 10 ? 1 : 0)}°`;
          ctx.font = '600 9.5px "IBM Plex Mono", "Pretendard", sans-serif';
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = frameColor;
          ctx.textBaseline = 'bottom';
          const tx = Math.max(4, Math.min(width - 90, sTL.x + 3));
          const ty = Math.max(12, Math.min(height - 4, sTL.y - 2));
          ctx.fillText(secTag, tx, ty);
        }
        ctx.restore();
      }
    }

    ctx.save();
    if (cTL && cTR && cBR && cBL) {
      const boxW = Math.hypot(cTR.x - cTL.x, cTR.y - cTL.y);
      const boxH = Math.hypot(cBL.x - cTL.x, cBL.y - cTL.y);

      if (boxW >= 8 && boxH >= 6 && traceFramePath(halfW, halfH)) {
        // Translucent sensor footprint fill
        ctx.fillStyle = frameColor;
        ctx.globalAlpha = isActiveSlew ? 0.14 : 0.08;
        ctx.fill();

        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = frameColor;
        ctx.lineWidth = isActiveSlew ? 2.0 : 1.6;
        if (isActiveSlew) ctx.setLineDash([5, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Center crosshair inside FOV box
        const crossArm = Math.max(4, Math.min(11, Math.min(boxW, boxH) * 0.22));
        ctx.lineWidth = 1.2;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.moveTo(pCenter.x - crossArm, pCenter.y);
        ctx.lineTo(pCenter.x + crossArm, pCenter.y);
        ctx.moveTo(pCenter.x, pCenter.y - crossArm);
        ctx.lineTo(pCenter.x, pCenter.y + crossArm);
        ctx.stroke();
      } else {
        // Wide sky zoom: draw clear locator diamond + beacon ring around DWARF FOV
        ctx.strokeStyle = frameColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(pCenter.x, pCenter.y, 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = frameColor;
        ctx.beginPath();
        ctx.arc(pCenter.x, pCenter.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Label above the DWARF FOV box
      const topAnchor =
        [cTL, cTR, cBR, cBL].reduce((best, pt) => (pt.y < best.y ? pt : best), cTL);
      const stateSuffix = isSlewing
        ? overlay.activeTargetName
          ? `GoTo 이동 중 → ${overlay.activeTargetName}`
          : 'GoTo 이동 중'
        : isSolving
        ? '정밀 보정 중'
        : isCapturing
        ? '라이브 스태킹 중'
        : isTracking
        ? overlay.activeTargetName
          ? `추적 중 · ${overlay.activeTargetName}`
          : '추적 중'
        : `${mainFovW.toFixed(mainFovW < 10 ? 2 : 1)}°×${mainFovH.toFixed(mainFovH < 10 ? 2 : 1)}°`;
      const simTag = overlay.isSimulated ? '[SIM] ' : '';
      const fullTag = `${simTag}${overlay.modelName} ${mainIsWide ? '광각' : '망원'} · ${stateSuffix}`;

      ctx.globalAlpha = 1;
      ctx.font = '600 10.5px "IBM Plex Mono", "Pretendard", sans-serif';
      const padX = 5;
      const boxWidth = ctx.measureText(fullTag).width + padX * 2;
      const lx = Math.max(8, Math.min(width - boxWidth - 8, pCenter.x - boxWidth / 2));
      const ly = Math.max(8, Math.min(height - 26, Math.min(topAnchor.y, pCenter.y - 12) - 22));
      ctx.fillStyle = labelBg;
      ctx.fillRect(lx, ly, boxWidth, 17);
      ctx.strokeStyle = frameColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, ly, boxWidth, 17);
      ctx.fillStyle = frameColor;
      ctx.textBaseline = 'middle';
      ctx.fillText(fullTag, lx + padX, ly + 8.5);
    }
    ctx.restore();
    return;
  }

  // 3. Off-screen directional indicator arrow so user never loses where DWARF is pointing
  const rawPt = projectStereographicRaw(overlay.pointingRaDeg, overlay.pointingDecDeg, proj, -1.0);
  if (rawPt) {
    const cx = width / 2;
    const cy = height / 2;
    let dx = rawPt.x - cx;
    let dy = rawPt.y - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > 1e-3) {
      dx /= dist;
      dy /= dist;
      const pad = 28;
      const scaleX = dx !== 0 ? ((dx > 0 ? width - pad : pad) - cx) / dx : Infinity;
      const scaleY = dy !== 0 ? ((dy > 0 ? height - pad : pad) - cy) / dy : Infinity;
      const scale = Math.min(Math.abs(scaleX), Math.abs(scaleY));
      const ex = cx + dx * scale;
      const ey = cy + dy * scale;
      const ang = Math.atan2(dy, dx);

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = frameColor;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-6, -5.5);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const tag = `${overlay.modelName}${isSlewing ? ' (이동 중)' : ''}`;
      ctx.save();
      ctx.font = '600 10px "IBM Plex Mono", "Pretendard", sans-serif';
      const tw = ctx.measureText(tag).width + 10;
      const tx = Math.max(8, Math.min(width - tw - 8, ex - tw / 2));
      const ty = Math.max(8, Math.min(height - 24, ey + (dy > 0 ? -24 : 12)));
      ctx.fillStyle = labelBg;
      ctx.fillRect(tx, ty, tw, 16);
      ctx.strokeStyle = frameColor;
      ctx.lineWidth = 0.9;
      ctx.strokeRect(tx, ty, tw, 16);
      ctx.fillStyle = frameColor;
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, tx + 5, ty + 8);
      ctx.restore();
    }
  }
}

export function renderStarChart(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: ChartViewState,
  theme: ThemeMode,
  layers: LayerSettings,
  optics: OpticsSettings,
  observer: ObserverConfig,
  hips: HipsSettings,
  catalogs: CatalogSnapshot,
  selected: SelectedItem | null,
  hoveredId: string | null,
  sessionIds: Set<string>,
  solarTrails?: Record<string, number>,
  sessionPlan?: ObservingSessionEntry[],
  challenges?: ChallengeTrack[],
  overrideRotationDeg?: number,
  sensorPhotoMode?: boolean,
  asterismCtx?: AsterismRenderContext,
  rulerCtx?: RulerRenderContext,
  hoverPreview?: ChartHoverPreview | null,
  starHopCtx?: StarHopRenderContext,
  dwarfOverlay?: DwarfChartOverlayState | null,
  equipmentPointing?: EquipmentPointingOverlay | null,
  uiThemePreset?: UiThemePresetId
): RenderResult {
  const allowOpticalSplit = overrideRotationDeg === undefined && !sensorPhotoMode;
  const diagHalf = Math.hypot(width / 2, height / 2);

  const finderFov = Math.max(0.5, Math.min(30, optics.finderFovDeg ?? 7.0));
  const finderFlipH = allowOpticalSplit && optics.showFinder7x50 && Boolean(optics.finderFlipH);
  const finderFlipV = allowOpticalSplit && optics.showFinder7x50 && Boolean(optics.finderFlipV);
  const finderTransformActive = finderFlipH || finderFlipV;
  const finderRadiusPx =
    allowOpticalSplit && optics.showFinder7x50
      ? getStereographicRadiusPx(finderFov, view.fsz, width, height, view.projection)
      : 0;

  const epFlipH = allowOpticalSplit && optics.showEyepiece && Boolean(optics.eyepieceFlipH);
  const epFlipV = allowOpticalSplit && optics.showEyepiece && Boolean(optics.eyepieceFlipV);
  const normEpRot =
    allowOpticalSplit && optics.showEyepiece
      ? ((optics.eyepieceRotationDeg % 360) + 360) % 360
      : 0;
  const epRotActive = normEpRot > 0.05 && normEpRot < 359.95;
  const epTransformActive = epFlipH || epFlipV || epRotActive;
  const epRadiusPx =
    allowOpticalSplit && optics.showEyepiece
      ? getStereographicRadiusPx(optics.eyepieceFovDeg, view.fsz, width, height, view.projection)
      : 0;

  // Full-chart view (view.flipH, view.flipV) ALWAYS governs the entire star chart.
  // Optical rings (Finder & Eyepiece) only invert/rotate inside their respective circles (or full screen if zoomed inside).
  let baseView: ChartViewState = view;
  let baseRotDeg =
    overrideRotationDeg !== undefined ? ((overrideRotationDeg % 360) + 360) % 360 : 0;
  if (finderTransformActive && finderRadiusPx >= diagHalf + 2) {
    baseView = {
      ...view,
      flipH: view.flipH !== finderFlipH,
      flipV: view.flipV !== finderFlipV,
    };
  }
  if (epTransformActive && epRadiusPx >= diagHalf + 2) {
    baseView = {
      ...view,
      flipH: view.flipH !== epFlipH,
      flipV: view.flipV !== epFlipV,
    };
    baseRotDeg = normEpRot;
  }

  interface OpticalSplitZone {
    radiusPx: number;
    view: ChartViewState;
    rotDeg: number;
  }
  const splitZones: OpticalSplitZone[] = [];
  if (finderTransformActive && finderRadiusPx >= 4 && finderRadiusPx < diagHalf + 2) {
    splitZones.push({
      radiusPx: finderRadiusPx,
      view: {
        ...view,
        flipH: view.flipH !== finderFlipH,
        flipV: view.flipV !== finderFlipV,
      },
      rotDeg: 0,
    });
  }
  if (epTransformActive && epRadiusPx >= 3 && epRadiusPx < diagHalf + 2) {
    splitZones.push({
      radiusPx: epRadiusPx,
      view: {
        ...view,
        flipH: view.flipH !== epFlipH,
        flipV: view.flipV !== epFlipV,
      },
      rotDeg: normEpRot,
    });
  }
  splitZones.sort((a, b) => b.radiusPx - a.radiusPx);

  if (splitZones.length === 0) {
    const passRes = renderStarChartPass(
      ctx,
      width,
      height,
      baseView,
      theme,
      layers,
      optics,
      observer,
      hips,
      catalogs,
      selected,
      hoveredId,
      sessionIds,
      solarTrails,
      {
        skipReticles: Boolean(sensorPhotoMode),
        isInnerClip: false,
        eyepieceFlipActive: optics.showEyepiece && epTransformActive,
        finderFlipActive: optics.showFinder7x50 && finderTransformActive,
        rotationDeg: baseRotDeg,
        sensorPhotoMode: Boolean(sensorPhotoMode),
        uiThemePreset,
      },
      sessionPlan,
      challenges,
      asterismCtx,
      hoverPreview
    );
    if ((rulerCtx || starHopCtx || dwarfOverlay?.connected || equipmentPointing) && !sensorPhotoMode) {
      const lstDeg = getLSTDeg(observer.timestampMs, observer.lon);
      const overlayProj = createProjectionParams(
        baseView,
        width,
        height,
        lstDeg,
        observer.lat,
        baseRotDeg
      );
      if (starHopCtx) {
        drawStarHopOverlay(
          ctx,
          width,
          height,
          theme,
          overlayProj,
          starHopCtx,
          view.fsz,
          undefined,
          layers.starLabelLanguage ?? 'ko'
        );
      }
      if (rulerCtx) {
        drawRulerOverlay(
          ctx,
          width,
          height,
          theme,
          overlayProj,
          rulerCtx,
          undefined,
          layers.starLabelLanguage ?? 'ko'
        );
      }
      if (dwarfOverlay?.connected) {
        drawDwarfChartOverlay(ctx, width, height, theme, overlayProj, dwarfOverlay);
      }
      if (equipmentPointing) {
        drawEquipmentPointingOverlay(ctx, width, height, theme, overlayProj, equipmentPointing);
      }
    }
    return passRes;
  }

  // Multi-pass concentric optical rendering:
  // Pass 1 renders full-chart view (respecting view.flipH / view.flipV);
  // Subsequent passes clip to Finder and/or Eyepiece circles (largest -> smallest) with upright labels.
  const outerRes = renderStarChartPass(
    ctx,
    width,
    height,
    baseView,
    theme,
    layers,
    optics,
    observer,
    hips,
    catalogs,
    selected,
    hoveredId,
    sessionIds,
    solarTrails,
    { skipReticles: true, isInnerClip: false, rotationDeg: baseRotDeg, uiThemePreset },
    sessionPlan,
    challenges,
    asterismCtx,
    hoverPreview
  );

  const cx = width / 2;
  const cy = height / 2;
  const lstDeg = getLSTDeg(observer.timestampMs, observer.lon);
  const outerProjForClip = createProjectionParams(view, width, height, lstDeg, observer.lat, 0);
  const clipMaxRho = getProjectionMaxRho(outerProjForClip.projection);
  const halfSkyRadius = Number.isFinite(clipMaxRho)
    ? clipMaxRho * outerProjForClip.scale
    : outerProjForClip.scale *
      projectRadialFactor(Math.PI * 0.5, outerProjForClip.projD, outerProjForClip.projection);
  const hasCircleRim =
    outerProjForClip.projection !== 'equirectangular' &&
    outerProjForClip.projection !== 'gnomonic' &&
    (Number.isFinite(clipMaxRho) || view.fsz >= 145);
  const renderedZones: { clipR: number; view: ChartViewState; rotDeg: number; res: RenderResult }[] = [];

  for (const zone of splitZones) {
    const clipR = hasCircleRim ? Math.min(zone.radiusPx, halfSkyRadius) : zone.radiusPx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, clipR, 0, Math.PI * 2);
    ctx.clip();
    const zoneRes = renderStarChartPass(
      ctx,
      width,
      height,
      zone.view,
      theme,
      layers,
      optics,
      observer,
      hips,
      catalogs,
      selected,
      hoveredId,
      sessionIds,
      solarTrails,
      { skipReticles: true, isInnerClip: true, rotationDeg: zone.rotDeg, uiThemePreset },
      sessionPlan,
      challenges,
      asterismCtx,
      hoverPreview
    );
    ctx.restore();
    renderedZones.push({ clipR, view: zone.view, rotDeg: zone.rotDeg, res: zoneRes });
  }

  // Draw optical reticles cleanly on top
  const outerProj = createProjectionParams(
    baseView,
    width,
    height,
    lstDeg,
    observer.lat,
    baseRotDeg
  );
  const palette = getThemePalette(theme, uiThemePreset);
  drawOpticalReticles(
    ctx,
    width,
    height,
    view,
    theme,
    optics,
    outerProj,
    palette,
    epTransformActive,
    finderTransformActive,
    layers.starLabelLanguage ?? 'ko'
  );

  if (rulerCtx || starHopCtx) {
    const innerOverlayZones = [...renderedZones].reverse().map((z) => ({
      proj: createProjectionParams(z.view, width, height, lstDeg, observer.lat, z.rotDeg),
      clipR: z.clipR,
    }));
    if (starHopCtx) {
      drawStarHopOverlay(
        ctx,
        width,
        height,
        theme,
        outerProj,
        starHopCtx,
        view.fsz,
        innerOverlayZones,
        layers.starLabelLanguage ?? 'ko'
      );
    }
    if (rulerCtx) {
      drawRulerOverlay(
        ctx,
        width,
        height,
        theme,
        outerProj,
        rulerCtx,
        innerOverlayZones,
        layers.starLabelLanguage ?? 'ko'
      );
    }
  }
  if (dwarfOverlay?.connected && !sensorPhotoMode) {
    drawDwarfChartOverlay(ctx, width, height, theme, outerProj, dwarfOverlay);
  }
  if (equipmentPointing && !sensorPhotoMode) {
    drawEquipmentPointingOverlay(ctx, width, height, theme, outerProj, equipmentPointing);
  }

  const largestClipR = renderedZones[0].clipR;
  const combinedTargets: ScreenTarget[] = outerRes.targets.filter(
    (t) => Math.hypot(t.x - cx, t.y - cy) > largestClipR
  );
  for (let i = 0; i < renderedZones.length; i++) {
    const z = renderedZones[i];
    const nextSmallerClipR = i + 1 < renderedZones.length ? renderedZones[i + 1].clipR : -1;
    for (const t of z.res.targets) {
      const d = Math.hypot(t.x - cx, t.y - cy);
      if (d <= z.clipR && d > nextSmallerClipR) {
        combinedTargets.push(t);
      }
    }
  }

  return {
    ...outerRes,
    targets: combinedTargets,
  };
}

