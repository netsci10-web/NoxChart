export type ThemeMode = 'dark' | 'white' | 'red';

export type UiThemePresetId =
  | 'deep-navy'
  | 'red-night'
  | 'midnight-amber'
  | 'warm-paper'
  | 'antique-parchment'
  | 'obsidian-emerald'
  | 'cosmic-violet'
  | 'frost-blue'
  | 'pure-carbon';

export type CoordSystem = 'equatorial' | 'horizontal';

export type ProjectionMode =
  | 'hybrid'
  | 'lambert-aea'
  | 'azimuthal-equidistant'
  | 'orthographic'
  | 'equirectangular'
  | 'stereographic'
  | 'gnomonic';

export type ConstellationLineStyle = 'modern' | 'traditional';

export type DsoType = 'GX' | 'OC' | 'GC' | 'DN' | 'DARK' | 'PN' | 'SNR' | 'AST';

export type HipsSurveyId = 'dss2' | '2mass' | 'allwise';

export interface HipsSettings {
  enabled: boolean;
  survey: HipsSurveyId;
  opacity: number; // 0.0 .. 1.0
  linkToMagLimit?: boolean; // 한계등급 연동 (한계등급에 따라 실사 배경 불투명도 자동 조절)
}

export interface SupernovaMeta {
  snId: string; // e.g., '2026ahvu'
  displayName: string; // e.g., 'SN 2026ahvu' or 'AT2026aloe'
  snType: string; // e.g., 'Ia', 'Ia-CSM', 'II', 'IIP', 'Ib', 'Ic-BL', 'unk'
  hostGalaxy: string; // e.g., 'NGC 1433', 'UGC 3486', 'anonymous', 'none'
  hostDsoId?: string; // Matched local DSO catalog ID (e.g., 'NGC 1433')
  hostDsoName?: string; // Matched local DSO display/Korean name
  discoveryDate?: string; // e.g., '2026/11/02'
  lastObsDate?: string; // e.g., '11/26'
  discoverer?: string; // e.g., 'ATLAS', 'Koichi Itagaki'
  offsetText?: string; // e.g., '60".7 west and 20".6 south'
  redshift?: string; // e.g., '0.003589'
  aliases?: string[]; // e.g., ['ATLAS26ncp', 'GOTO26ltt']
  isActiveBright?: boolean; // Listed in Rochester "All active supernova over mag 17.0"
  isStaleOverMonth?: boolean; // Marked with '*' (last observation over one month old)
  tnsUrl?: string; // https://www.wis-tns.org/object/...
  rochesterUrl?: string; // https://www.rochesterastronomy.org/supernova.html#...
  subPageUrl?: string; // https://www.rochesterastronomy.org/sn2026/...
}

export interface Star {
  id: string;
  hip?: number;
  gaiaId?: string;
  ra: number; // J2000 Right Ascension in degrees (0..360)
  dec: number; // J2000 Declination in degrees (-90..90)
  mag: number; // Apparent visual / G magnitude
  bv: number; // B-V color index
  name?: string; // Proper name (e.g., Betelgeuse)
  koName?: string; // Korean proper name (e.g., 베텔게우스)
  bayer?: string; // Bayer/Flamsteed (e.g., α Ori)
  flamsteed?: string; // Flamsteed designation (e.g., 42 Ori)
  con: string; // IAU 3-letter constellation abbreviation
  supernova?: SupernovaMeta; // Present when this star entry represents a live supernova
}

export interface DeepSkyObject {
  id: string; // Primary catalog ID (e.g., M42, NGC 7000, B 33)
  altId?: string; // Secondary ID (e.g., NGC 1976)
  type: DsoType;
  ra: number; // Degrees (0..360)
  dec: number; // Degrees (-90..90)
  mag: number; // Visual magnitude
  majAx: number; // Major axis in arcminutes
  minAx: number; // Minor axis in arcminutes
  pa: number; // Position angle in degrees (0..180, N through E)
  name?: string; // Common English name
  koName?: string; // Common Korean name
  con: string; // Constellation IAU abbreviation
  xids?: string[]; // Further designations (Sh2-…, LBN …, Cr …, PGC …) from the extra catalogs
}

export interface CaldwellEntry extends DeepSkyObject {
  caldwellNumber: number; // 1..109
  caldwellId: string; // C1..C109
}

export interface NebulaContour {
  id: string;
  lv: 1 | 2 | 3; // Multi-level brightness contour (1=outer faint, 2=mid, 3=bright core)
  c: [number, number, number]; // [centerRaDeg, centerDecDeg, boundingRadiusDeg]
  p: [number, number][]; // Polygon vertices [raDeg, decDeg]
}

export interface Constellation {
  abbr: string;
  name: string;
  koName: string;
  ra: number; // Center RA in degrees
  dec: number; // Center Dec in degrees
  lines: [number, number, number, number][]; // Modern IAU / S&T lines [ra1, dec1, ra2, dec2]
  traditionalLines?: [number, number, number, number][]; // Traditional Classical Western lines
}

export interface ChartViewState {
  ra: number; // Center RA in hours (0..24) for CZSky URL compatibility
  dec: number; // Center Dec in degrees (-90..90)
  fsz: number; // Field Size (FOV diameter) in degrees (0.5..180)
  flipH: boolean; // Mirror left-right (star diagonal)
  flipV: boolean; // Flip top-bottom (Newtonian reflector)
  coordSystem: CoordSystem; // 'equatorial' (RA/Dec North-up) | 'horizontal' (Alt/Az Zenith-up)
  projection?: ProjectionMode; // Map projection (defaults to 'hybrid')
}

export interface DoubleStarPair {
  comp: string; // e.g., "AB", "AC", "CD"
  sep: number; // Angular separation in arcseconds
  pa: number; // Position angle in degrees (0..360, N through E)
  mag1: number;
  mag2: number;
  disc: string; // Discoverer designation
}

export interface DoubleStarSystem {
  id: string; // Primary unique ID ("WDS 19307+2758")
  wdsId: string; // 10-char WDS identifier ("19307+2758")
  disc: string; // Primary discoverer + components (e.g., "STFA 43 AB")
  ra: number; // J2000 Right Ascension in degrees (0..360)
  dec: number; // J2000 Declination in degrees (-90..90)
  mag: number; // Brightest visual magnitude for sorting/display
  mag1: number; // Primary magnitude
  mag2: number; // Secondary magnitude
  sep: number; // Primary pair separation in arcseconds
  pa: number; // Primary pair position angle in degrees
  compCount: number; // 2 = double, >= 3 = multiple
  isMultiple: boolean; // compCount >= 3
  spec?: string; // Spectral type
  lastYear: number; // Latest WDS observation epoch
  name?: string; // Proper English name (matched to Hipparcos)
  koName?: string; // Proper Korean name (matched to Hipparcos)
  bayer?: string; // Bayer/Flamsteed designation
  con: string; // IAU 3-letter constellation abbreviation
  pairs?: DoubleStarPair[]; // Additional pairs in multiple star systems
}

export type ObjectNameLanguage = 'ko' | 'en' | 'ko_en';
export type ConstellationNameStyle = 'traditional' | 'name' | 'name_abbr' | 'abbr';
export type ConstellationProjectionMode = 'modern' | 'classical';
export type StarNameStyle = 'traditional' | 'bayer' | 'catalog' | 'full';
export type DsoNameStyle = 'name' | 'abbr' | 'code' | 'code_name';

export interface LayerSettings {
  showGridEq: boolean;
  gridEqColor?: string; // '' (기본색) 또는 #RRGGBB 적도 좌표 그리드 표시색
  showGridAltAz: boolean;
  gridAltAzColor?: string; // '' (기본색) 또는 #RRGGBB 지평 좌표 그리드 표시색
  showGridLabels: boolean; // 좌표 그리드 숫자 표시 여부 (적경·적위·방위·고도)
  gridLabelYPercent?: number; // 5..95 가로 숫자 줄 위치 (위에서 %, 기본 80) — 적경(RA)·방위(Az)
  gridLabelXPercent?: number; // 5..95 세로 숫자 줄 위치 (왼쪽에서 %, 기본 20) — 적위(Dec)·고도(Alt)
  gridLineWidth: number; // 0.2..2.5 좌표 그리드 선 굵기 (px)
  gridLineOpacity: number; // 0.05..1.0 좌표 그리드 선 진하기
  showHorizon: boolean;
  showTerrain: boolean;
  showEcliptic: boolean;
  showLunarOrbit: boolean;
  showCelestialPoles: boolean;
  showMilkyWay: boolean;
  showNebulaContours: boolean;
  showConstellationLines: boolean;
  constellationLineColor?: string; // '' (기본색) 또는 #RRGGBB 별자리 선 표시색
  constellationLineStyle: ConstellationLineStyle;
  constellationLineOpacity: number; // 0.05..1.0 별자리 선 진하기
  constellationProjectionMode?: ConstellationProjectionMode; // 별자리 투영 모드 (현대 / 고전 도안)
  showConstellationArt?: boolean; // 독립 렌더링 레이어: 별자리 경계 내부 고전 도안 투영
  constellationArtScope?: 'all' | 'center'; // 고전 도안 표시 범위 (전체 / 중심 별자리만)
  constellationArtOpacity?: number; // 0.05..1.0 고전 도안 투영 진하기
  showConstellationBoundaries: boolean;
  constellationBoundaryOpacity?: number; // 0.05..1.0 별자리 경계선 진하기
  showConstellationNames: boolean;
  constellationNameColor?: string; // '' (기본색) 또는 #RRGGBB 별자리 이름 표시색
  constellationNameOpacity?: number; // 0.05..1.0 별자리 이름 진하기
  showSolarSystem: boolean;
  showSolarSun: boolean;
  showSolarPlanets: boolean;
  showSolarMoons: boolean;
  showSolarDwarfs: boolean;
  showSolarAsteroids: boolean;
  asteroidMaxMag: number; // 6.0..18.0 소행성 한계 실시등급
  asteroidHideBelowHorizon: boolean; // 지평선 아래(고도 < 0°) 소행성 숨기기
  asteroidHideNearSun: boolean; // 태양 근처(이각 < 15°) 소행성 숨기기
  showSolarComets: boolean;
  cometObservableOnly: boolean; // 관측 가능한 혜성만 표시 (D/ 소멸·근일점 1년 경과 어두운 혜성 제외)
  cometMaxMag: number; // 6.0..18.0 혜성 한계 실시등급
  cometHideBelowHorizon: boolean; // 지평선 아래(고도 < 0°) 혜성 숨기기
  cometHideNearSun: boolean; // 태양 근처(이각 < 15°) 혜성 숨기기
  showSupernovae?: boolean; // 최신 초신성 (Rochester Astronomy) 성도 표시 여부
  supernovaMaxMag?: number; // 12.0..19.0 초신성 표시 한계 등급
  supernovaHideStale?: boolean; // 1개월 이상 미관측(*) 초신성 숨기기
  showPlanetSurface: boolean;
  showSolarSystemOrbits: boolean;
  showSolarSystemLabels: boolean;
  solarSystemLabelColor?: string; // '' (기본색) 또는 #RRGGBB 태양계 라벨 표시색
  solarSystemLabelOpacity?: number; // 0.05..1.0 태양계 라벨 진하기
  showStarOutlines: boolean;
  starOutlineColor?: string; // '' (기본색) 또는 #RRGGBB 항성표시 원형 테두리 색
  starOutlineOpacity: number; // 0.05..1.0 항성표시 원형 테두리 진하기
  showStarColors: boolean;
  showDoubleStars: boolean;
  doubleStarColor?: string; // '' (기본색) 또는 #RRGGBB 이중성·다중성 표시색
  showDoublePairs: boolean; // 이중성 (2성)
  showMultipleStars: boolean; // 다중성 (3성 이상)
  doubleStarDensityPct: number; // 0..100 (% of currently visible on-screen systems)
  doubleStarMinSepArcsec: number; // Minimum separation filter in arcseconds
  showDoubleStarLabels: boolean;
  doubleStarLabelDensityPct: number; // 0..100
  doubleStarSymbolOpacity: number; // 0.05..1.0 이중성 · 다중성 심볼 진하기
  doubleStarLabelOpacity: number; // 0.05..1.0 이중성 · 다중성 라벨 진하기
  showDso: boolean;
  dsoColor?: string; // '' (기본색) 또는 #RRGGBB 심우주 천체 표시색
  showMessierCatalog: boolean; // 알려진 심우주 천체: 메시에 (M1-M110) 독립 표시
  messierColor: string; // '' (기본색) 또는 #RRGGBB 메시에 천체 표시색
  messierLabelOpacity?: number; // 0.05..1.0 메시에 천체 라벨 진하기
  showCaldwellCatalog: boolean; // 알려진 심우주 천체: 콜드웰 (C1-C109) 독립 표시
  caldwellColor: string; // '' (기본색) 또는 #RRGGBB 콜드웰 천체 표시색
  caldwellLabelOpacity?: number; // 0.05..1.0 콜드웰 천체 라벨 진하기
  showNgcIcCatalog: boolean; // 알려진 심우주 천체: 주요 밝은 NGC/IC 대표 대상 독립 표시
  ngcIcColor: string; // '' (기본색) 또는 #RRGGBB 주요 NGC/IC 천체 표시색
  ngcIcLabelOpacity?: number; // 0.05..1.0 주요 NGC/IC 천체 라벨 진하기
  dsoSymbolDensityPct: number; // 0..100 (% of currently visible on-screen DSOs to render)
  hideDsoSymbols?: boolean; // Runtime override: hide DSO symbols/rings while preserving DSO labels (e.g. during guided tour)
  showDsoLabels: boolean;
  dsoLabelDensityPct: number; // 0..100 (% of currently visible on-screen DSOs to label)
  dsoSymbolOpacity: number; // 0.05..1.0 심우주 천체 심볼 진하기
  dsoLabelOpacity: number; // 0.05..1.0 심우주 천체 라벨 진하기
  showStarLabels: boolean;
  starLabelLanguage?: ObjectNameLanguage; // 전체 천체 이름 표기 언어 (한글 / 영어 / 한글(영어))
  constellationNameStyle?: ConstellationNameStyle; // 별자리 이름 표기법 (전통 / 이름 / 이름+약어 / 약어)
  starNameStyle?: StarNameStyle; // 항성 이름 표기법 (전통 / 바이어 약어 / 번호 / 이름+약어)
  dsoNameStyle?: DsoNameStyle; // 성운·심우주 표기법 (이름 / 약어 / 번호 / 번호+이름)
  showProperStarNames: boolean; // 알려진 항성 고유 이름 표시 (항성 이름 표시 OFF 시에도 표시)
  properStarNameDensityPct: number; // 0..100 (% of currently visible on-screen proper-named stars to label)
  starLabelDensityPct: number; // 0..100 (% of currently visible on-screen stars to label)
  starLabelColor?: string; // '' (기본색) 또는 #RRGGBB 항성 이름 표시색
  starLabelOpacity: number; // 0.05..1.0 항성 이름 표시 진하기
  showFieldStars: boolean;
  enableGaiaLive: boolean;
  magOffset: number; // -3.0 to +4.0 star limiting magnitude adjustment
  dsoMagOffset: number; // -4.0 to +4.0 DSO limiting magnitude adjustment
  dsoCategories: Record<DsoType, boolean>;
  catalogFilter: 'all' | 'messier' | 'ngc' | 'ic' | 'barnard';
  highlightSessionPlan: boolean; // 관측 목록 강조 모드
  sessionPlanColor: string; // #RRGGBB 오늘의 관측목록 성도 표시색
  sessionPlanOpacity: number; // 0.1..1.0 관측 목록 강조 모드 진하기
  challengeColor: string; // '' (코스 기본색) 또는 #RRGGBB 챌린지 성도 표시색
  challengeOpacity: number; // 0.05..1.0 성도 위 챌린지 노선·마커 투명도
  challengeLineWidth: number; // 0.3..3.0 성도 위 챌린지 노선 선 굵기 (px)
  showAtmosphericExtinction: boolean; // 대기 소광 효과 활성화 여부
  extinctionCoeff: number; // 0.10..0.80 대기 소광 계수 k (mag/airmass)
  showDayNightTwilight: boolean; // 낮과 밤 박명 효과 활성화 여부
}

export interface MilkyWayLayer {
  id: string;
  polys: [number, number][][];
}

export interface SensorExportCaptionConfig {
  showTargetName: boolean; // 중심 천체명
  showCoordinates: boolean; // 적경·적위 좌표 (RA, Dec)
  showDateTime: boolean; // 관측 일시
  showLocation: boolean; // 관측지 이름
  showConstellation: boolean; // 별자리명
  showEquipmentFov: boolean; // 장비명 및 센서 화각 크기
  showRotation: boolean; // 좌표계(J2000) 및 지평 회전각
  showNoxChartBrand: boolean; // NoxChart 출처 표기
  customNote: string; // 사용자 추가 메모 / 촬영자 표기
}

export const DEFAULT_SENSOR_EXPORT_CAPTION: SensorExportCaptionConfig = {
  showTargetName: true,
  showCoordinates: true,
  showDateTime: true,
  showLocation: false,
  showConstellation: true,
  showEquipmentFov: true,
  showRotation: true,
  showNoxChartBrand: true,
  customNote: '',
};

export type OpticsLabelDirection = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export interface OpticsSettings {
  showCrosshair: boolean; // 중앙 십자선
  crosshairColor?: string; // 중앙 십자선 색상 (미지정 시 테마 기본색)
  showTelrad: boolean; // 0.5°, 2°, 4° concentric circles
  telradColor?: string; // Telrad 링 색상 (미지정 시 테마 기본색)
  showFinder7x50: boolean; // 파인더 시야 링 (기본 7×50 파인더 7.0° 또는 내 장비 파인더)
  finderFovDeg?: number; // 활성 파인더 실 시야각 (°)
  finderLabel?: string; // 활성 파인더 이름
  finderColor?: string; // 활성 파인더 시야원 색상 (미지정 시 테마 기본색)
  finderCrosshair?: boolean; // 파인더 중심 십자선 표시 여부
  finderFlipH?: boolean; // 파인더 원 내부 좌우 반전
  finderFlipV?: boolean; // 파인더 원 내부 상하 반전
  showEyepiece: boolean;
  eyepieceColor?: string; // 망원경 아이피스 시야원 색상 (미지정 시 테마 기본색)
  eyepieceFlipH?: boolean; // 망원경 아이피스 원 내부 좌우 반전
  eyepieceFlipV?: boolean; // 망원경 아이피스 원 내부 상하 반전
  eyepieceFovDeg: number; // Custom or calculated circular TFOV in degrees
  eyepieceRotationDeg: number; // Clockwise rotation angle (0..360°) inside telescope eyepiece circle
  eyepieceLabel: string;
  eyepieceInputMode: 'direct' | 'calc' | 'equipment';
  telescopeFocalLengthMm: number; // 망원경 초점거리 (mm)
  eyepieceFocalLengthMm: number; // 아이피스 초점거리 (mm)
  eyepieceAfovDeg: number; // 아이피스 겉보기 시야각 (AFOV, °)
  reticleLineWidth?: number; // 아이피스·파인더 시야연동 선 두께 (0.5..6.0 px)
  reticleOpacity?: number; // 아이피스·파인더 시야연동 선 투명도 (0.1..1.0)
  showReticleLabel?: boolean; // 연동 제목 표시 여부 (예: 파인더(7°), 아이피스(1.7°))
  reticleLabelDirection?: OpticsLabelDirection; // 연동 제목 8방향 위치
  showSensorBox: boolean;
  sensorBoxColor?: string; // 천체 촬영 색상 (미지정 시 테마 기본색)
  sensorWidthDeg: number;
  sensorHeightDeg: number;
  sensorRotationDeg: number; // Clockwise rotation angle (0..360°) of camera sensor framing box
  sensorEquipmentLabel?: string; // Active camera / telescope / smart scope label for sensor frame export
  sensorRotationLocked?: boolean; // True when a non-rotatable smart telescope is active
  sensorMosaicSupported?: boolean; // True when a mosaic-capable smart telescope is active
  sensorMosaicMaxScale?: number; // Max mosaic scale multiplier supported by active smart telescope (e.g., 2.0, 2.5)
  sensorMosaicScaleW?: number; // Horizontal mosaic multiplier (1.0 .. maxScale)
  sensorMosaicScaleH?: number; // Vertical mosaic multiplier (1.0 .. maxScale)
  sensorExportCaption?: SensorExportCaptionConfig; // 촬영센서 화각 PNG 저장 시 하단 설명 설정
  showStarHop: boolean;
  starHopAnchorStarId?: string | null; // 별 호핑에서 특정 기준별 1개의 경로만 단독 표시할 때 해당 기준별 ID
  showSelectionMark: boolean; // 선택 천체 타겟 마크 표시 여부
  showFinderInset?: boolean; // 아이피스/센서 활성화 시 광시야 파인더 인셋(미니맵) 표시 여부
}

export interface DwarfChartOverlayState {
  connected: boolean;
  isSimulated?: boolean;
  modelName: string;
  fovWidthDeg: number; // Tele sensor field (DWARF mini ≈ 2.1° × 1.2°)
  fovHeightDeg: number;
  /** Wide sensor field (DWARF mini 6.7 mm ≈ 45° × 26°). */
  wideFovWidthDeg?: number;
  wideFovHeightDeg?: number;
  /** Camera shown as Main in the live monitor; its frame is drawn prominently. */
  mainChannel?: 'tele' | 'wide';
  pointingRaDeg: number;
  pointingDecDeg: number;
  gotoState: number;
  trackingState: number;
  captureState: number;
  activeTargetName?: string | null;
  gotoStartRaDeg?: number | null;
  gotoStartDecDeg?: number | null;
  gotoTargetRaDeg?: number | null;
  gotoTargetDecDeg?: number | null;
  gotoProgress?: number | null;
}

/** Pointing of a generic (ASCOM / Alpaca / INDI) mount, drawn as a reticle on the chart. */
export interface EquipmentPointingOverlay {
  raDeg: number;
  decDeg: number;
  label: string;
  slewing: boolean;
  tracking: boolean | null;
}

export interface ObserverConfig {
  name: string;
  lat: number; // Latitude in degrees (-90..90)
  lon: number; // Longitude in degrees (-180..180)
  timestampMs: number; // Epoch ms for observation time
  useLiveTime: boolean;
  isPlaying: boolean; // Time-lapse playback running
  timeRateSecPerSec: number; // Simulated seconds per real second (negative = reverse)
  minAltitudeDeg: number; // -90 (off), 0, 15, 30, 45
  highlightAboveMinAlt: boolean;
  bortleEnabled: boolean; // 관측지 보틀 등급 광공해 효과 활성화 여부
  bortleClass: number; // 1..9 보틀 등급 (현재 관측지 기준 자동 설정 + 수동 조정 가능)
}

export type SolarSystemGroup = 'star' | 'planet' | 'dwarf' | 'asteroid' | 'comet' | 'moon';

export interface CometVectorData {
  /** Heliocentric Sun -> Comet anti-solar unit vector in J2000 ecliptic coordinates */
  antiSolarEcl: [number, number, number];
  /** Type I Ion/Plasma tail position angle on sky (0..360°, N through E) */
  ionTailPaDeg: number;
  /** Type II Dust tail position angle on sky (0..360°, N through E) */
  dustTailPaDeg: number;
  /** Projected sky coordinates of the Ion tail tip */
  ionTailTipRa: number;
  ionTailTipDec: number;
  /** Projected sky coordinates of the curved Dust tail control & tip points */
  dustTailCurveRa: number;
  dustTailCurveDec: number;
  dustTailTipRa: number;
  dustTailTipDec: number;
  /** Foreshortening sin(ψ) between Sun->Comet vector and Earth->Comet line of sight (0..1) */
  foreshortening: number;
  /** Solar outgassing activity index (0..1) */
  activity: number;
  /** Estimated angular coma radius in arcminutes */
  comaRadiusArcmin: number;
  /** Estimated projected Type I ion tail angular length in degrees */
  ionTailLengthDeg: number;
  /** Estimated projected Type II dust tail angular length in degrees */
  dustTailLengthDeg: number;
}

export interface SolarSystemBody {
  id: string;
  name: string;
  koName: string;
  symbol: string;
  color: string;
  group: SolarSystemGroup;
  parentId?: string;
  category: string;
  ra: number; // Degrees (0..360)
  dec: number; // Degrees (-90..90)
  mag: number; // Apparent visual magnitude
  distAu: number; // Geocentric distance in AU
  phasePct: number; // Illuminated fraction 0..100
  elongationDeg: number; // Solar elongation in degrees
  helioDistAu?: number; // Heliocentric distance in AU (comets)
  tailPaDeg?: number; // Anti-solar comet tail position angle on sky (0..360°, N through E)
  cometVector?: CometVectorData; // Full 3D Sun-Comet vector & coma/dual-tail geometry
  perihelionIso?: string; // Perihelion passage date YYYY-MM-DD (comets)
  perihelionDeltaDays?: number; // |JD_now - JD_Tp| in days from perihelion (comets)
  cometOrbitType?: string; // 'P' | 'C' | 'D' | 'A' | 'I' (comets)
  eccentricity?: number; // Orbital eccentricity e (comets)
}

export type ChartHoverPreview =
  | {
      kind: 'session_entry';
      entry: ObservingSessionEntry;
    }
  | {
      kind: 'observing_list';
      listId: string;
      listName: string;
      entries: ObservingSessionEntry[];
    }
  | {
      kind: 'challenge_track';
      trackId: string;
    }
  | {
      kind: 'challenge_checkpoint';
      trackId: string;
      checkpointId: string;
    }
  | {
      kind: 'asterism_layer';
      layerId: string;
    }
  | {
      kind: 'asterism_group';
      asterismId: string;
    }
  | {
      kind: 'asterism_object';
      objectId: string;
    };

export type SelectedItem =
  | { kind: 'star'; data: Star }
  | { kind: 'dso'; data: DeepSkyObject }
  | { kind: 'planet'; data: SolarSystemBody }
  | { kind: 'double'; data: DoubleStarSystem };

export interface ScreenTarget {
  kind: 'star' | 'dso' | 'planet' | 'double';
  id: string;
  x: number;
  y: number;
  radius: number;
  mag: number;
  item: SelectedItem;
}

export interface ObservingSessionEntry {
  id: string;
  kind: 'star' | 'dso' | 'planet' | 'double';
  addedAt: number;
  observed: boolean;
  notes: string;
}

export interface ObservingListGroup {
  id: string;
  name: string;
  createdAt: number;
  entries: ObservingSessionEntry[];
}

export interface ObservingListsState {
  lists: ObservingListGroup[];
  tonightListId: string | null;
  tonightEntries: ObservingSessionEntry[];
  tonightOrder?: string[];
  tonightLinkedOverrides?: Record<
    string,
    { observed?: boolean; notes?: string; excluded?: boolean }
  >;
}

export type ObservationSeeingGrade = 'excellent' | 'good' | 'fair' | 'poor' | '';

export interface ObservationLogEntry {
  id: string;
  objectId: string;
  objectKind: 'star' | 'dso' | 'planet' | 'double';
  objectName: string;
  constellation?: string;
  raDeg: number;
  decDeg: number;
  observedAt: number; // Epoch ms of observation date & time
  location: string; // 관측 장소
  equipment: string; // 사용 장비
  seeing?: ObservationSeeingGrade; // 시상
  transparency?: ObservationSeeingGrade; // 투명도
  rating?: number; // 1..5 optional rating
  notes: string; // 관측 내용
  createdAt: number;
  updatedAt: number;
}

export interface ObservedObjectStatus {
  objectId: string;
  objectKind: 'star' | 'dso' | 'planet' | 'double';
  objectName: string;
  constellation?: string;
  raDeg: number;
  decDeg: number;
  observed: boolean;
  updatedAt: number;
}

export interface ObservationLogStoreState {
  observedMap: Record<string, ObservedObjectStatus>;
  logs: ObservationLogEntry[];
}

export interface StarHopGuide {
  fromStar: Star;
  fromConstellationKo?: string;
  fromConstellationName?: string;
  fromConstellationAbbr?: string;
  isConstellationStar?: boolean;
  isPrimary?: boolean;
  anchorSegments?: [number, number, number, number][];
  toRa: number;
  toDec: number;
  toLabel: string;
  distanceDeg: number;
  paDeg: number;
  note?: string;
}

export type EquipmentCategory = 'telescope' | 'eyepiece' | 'finder' | 'barlow' | 'filter' | 'camera';

export interface EquipmentItem {
  id: string;
  category: EquipmentCategory;
  name: string;
  note?: string;
  apertureMm?: number;
  focalLengthMm?: number;
  opticalType?: string;
  afovDeg?: number;
  magnification?: number;
  fovDeg?: number;
  finderColor?: string;
  finderCrosshair?: boolean;
  factor?: number;
  filterType?: string;
  sensorWidthMm?: number;
  sensorHeightMm?: number;
  pixelSizeUm?: number;
  isSmartTelescope?: boolean;
  supportsSensorRotation?: boolean;
  supportsMosaic?: boolean;
  mosaicMaxScale?: number;
}

export interface EquipmentLockerState {
  items: EquipmentItem[];
  activeIds: Partial<Record<EquipmentCategory, string>>;
  /** 천체 촬영 전용 경통·리듀서/바로우 선택 (아이피스 시야각과 독립 적용) */
  sensorActiveIds?: {
    telescope?: string;
    barlow?: string;
  };
}

export interface SavedObservingSite {
  id: string;
  name: string;
  lat: number;
  lon: number;
  note?: string;
  bortle?: number; // Optional Bortle scale 1..9
  createdAt: number;
}

export interface ChallengeGuidePolygon {
  id: string;
  label: string;
  closed: boolean;
  points: { name: string; ra: number; dec: number }[];
  color?: string;
}

export interface ChallengeBadgeRule {
  id: string;
  title: string;
  description: string;
  /** Checkpoint IDs required to unlock this badge (empty array means all checkpoints) */
  requiredCheckpointIds: string[];
  isMaster?: boolean;
}

export interface ChallengeCheckpoint {
  id: string;
  code: string;
  name: string;
  catalogId?: string;
  kind: 'dso' | 'star' | 'double' | 'planet';
  stage: string;
  constellation?: string;
  objectType?: string;
  mag?: number;
  ra?: number;
  dec?: number;
  fovDeg?: number;
  guideNote?: string;
  observed: boolean;
  observedAt?: number;
  logNote?: string;
}

export interface ChallengeTrack {
  id: string;
  title: string;
  subtitle?: string;
  description: string;
  season?: 'spring' | 'summer' | 'autumn' | 'winter' | 'all';
  lineColor: string;
  completedColor: string;
  activeOnChart: boolean;
  builtIn?: boolean;
  guidePolygons?: ChallengeGuidePolygon[];
  badges?: ChallengeBadgeRule[];
  checkpoints: ChallengeCheckpoint[];
  createdAt: number;
}

export type AsterismTool =
  | 'select'
  | 'polyline'
  | 'polygon'
  | 'circle'
  | 'arrow'
  | 'divider'
  | 'label'
  | 'note';
export type AsterismToolboxPopover = 'none' | 'props' | 'drawing' | 'layers';
export type AsterismLineStyle = 'dashed' | 'dashdot' | 'solid';
export type AsterismLabelAnchor = 'top' | 'bottom' | 'left' | 'right';

export interface AsterismVertex {
  /** J2000.0 Right Ascension in degrees (0..360) */
  raDeg: number;
  /** J2000.0 Declination in degrees (-90..+90) */
  decDeg: number;
  /** Optional bound catalog identifier (e.g. "HIP 11767", "M45", "Gaia ...") */
  catalogId?: string;
  /** Optional display name of snapped star/DSO */
  starName?: string;
  /** Apparent magnitude of snapped star (for reference) */
  mag?: number;
}

export interface AsterismSavedView {
  /** Saved chart center RA in degrees (0..360) */
  raDeg: number;
  /** Saved chart center Dec in degrees (-90..+90) */
  decDeg: number;
  /** Saved chart field of view in degrees */
  fsz: number;
}

/**
 * Asterism entity (성군) — belongs to a Layer/Group (AsterismLayer),
 * and owns multiple child shape elements (AsterismObject[]).
 */
export type AsterismCategory = 'asterism' | 'hopping' | 'starchain' | 'other';

export interface AsterismGroup {
  id: string;
  layerId: string;
  name: string;
  /** Classification category: 성군 | 호핑 | 스타체인 | 기타 (default: 'asterism') */
  category?: AsterismCategory;
  visible: boolean;
  /** Optional multiline observation memo for this asterism */
  memo?: string;
  /** Optional recommended eyepiece / magnification note */
  eyepieceTag?: string;
  /** Scale-dependent FOV LOD visibility window [minFovDeg, maxFovDeg] ("표시 시야각") */
  visibleFovRange: [number, number];
  /** Optional saved chart center & FOV applied via "위치·시야 적용" */
  savedView?: AsterismSavedView;
  createdAt: number;
}

export interface AsterismObject {
  id: string;
  layerId: string;
  /** Parent AsterismGroup ID (성군 > 도형요소 계층) */
  asterismId: string;
  type: 'polyline' | 'polygon' | 'circle' | 'arrow' | 'divider' | 'label' | 'note';
  vertices: AsterismVertex[];
  /** Angular radius in degrees for 'circle' shapes */
  radiusDeg?: number;
  /** Polyline mode: false = 선(직선 연결), true = 원호(부드러운 곡선) */
  smooth?: boolean;
  /** Line style: dashed | dashdot | solid */
  lineStyle: AsterismLineStyle;
  color: string;
  lineWidth: number; // 0.5..10.0 px
  opacity: number; // 0.1..1.0 (stroke opacity)
  /** Dedicated opacity for 'label' text elements (0.1..1.0) */
  textOpacity?: number;
  /** Dedicated font size in px for 'label' & 'note' text elements (8..32 px) */
  textSize?: number;
  /** Background fill hex color for 'note' (메모상자) elements */
  noteBgColor?: string;
  /** Background opacity for 'note' (메모상자) elements (0.2..1.0) */
  noteBgOpacity?: number;
  /** Collapsed state for 'note' (메모상자) toggled by clicking its top header bar */
  noteCollapsed?: boolean;
  /** Box width in px for 'note' (메모상자) line wrapping (110..340 px) */
  noteWidthPx?: number;
  /** Reference chart FOV (degrees) when the 'note' was created/fitted so box size scales with FOV */
  noteRefFovDeg?: number;
  /** Polygon / Circle interior fill opacity (0..0.5) */
  fillAlpha?: number;
  /** Optional extension multiplier for direction vector (e.g. 2.5 = extend 2.5x beyond AB) */
  extensionFactor?: number;
  /** Arrowhead at start vertex of 'arrow' (방향선 시작점 화살표) */
  arrowStart?: boolean;
  /** Arrowhead at end vertex of 'arrow' (방향선 끝점 화살표, default true) */
  arrowEnd?: boolean;
  /** Equal division segment count for 'divider' (등분선 등분 수, 2..20) */
  divisionCount?: number;
  /** Show tick division index numbers on 'divider' (등분선 눈금 숫자 표시) */
  divisionShowLabels?: boolean;
  /** Reverse tick division numbering order on 'divider' (등분선 눈금 숫자 반대로 표시) */
  divisionReverseLabels?: boolean;
  /** Legacy/fallback FOV range (rendering inherits parent AsterismGroup.visibleFovRange) */
  visibleFovRange: [number, number];
  /** Shape display name in manager (for 'note', displayed in top header bar) */
  label: string;
  /** Multiline text content for 'label' & 'note' shapes (rendered on canvas) */
  memo?: string;
  /** Legacy optional recommended eyepiece tag */
  eyepieceTag?: string;
  /** Optional linked optical title rendered on circle rim (e.g. "파인더(7°)", "아이피스(1.7°)") */
  linkedTitle?: string;
  /** 8-direction rim placement for linkedTitle */
  linkedTitleDirection?: OpticsLabelDirection;
  /** Legacy upright label anchor */
  labelAnchor: AsterismLabelAnchor;
  createdAt: number;
}

export interface AsterismLayer {
  id: string;
  name: string;
  visible: boolean;
  createdAt: number;
}

export interface AsterismSettings {
  snapEnabled: boolean;
  snapRadiusPx: number; // 8..36 px
  snapMaxMag: number; // 4.0..14.0m (only snap stars brighter than or equal to this)
  allowFreeSpace: boolean;
  defaultLineStyle: AsterismLineStyle;
  defaultSmooth: boolean;
  defaultColor: string;
  defaultLineWidth: number; // 0.5..10.0 px
  defaultOpacity: number; // 0.1..1.0
  defaultTextOpacity: number; // 0.1..1.0
  defaultTextSize: number; // 8..32 px
  defaultNoteBgColor?: string;
  defaultNoteBgOpacity?: number;
  defaultNoteWidthPx?: number;
  defaultFillAlpha: number; // 0..0.45
  defaultCircleFillEnabled: boolean;
  circleLinkEyepiece: boolean;
  circleLinkFinder: boolean;
  defaultExtensionFactor: number;
  defaultArrowStart: boolean;
  defaultArrowEnd: boolean;
  defaultDivisionCount: number;
  defaultDivisionShowLabels: boolean;
  defaultDivisionReverseLabels?: boolean;
  defaultVisibleFovRange: [number, number];
  defaultLabelAnchor: AsterismLabelAnchor;
}

export interface AsterismStoreState {
  layers: AsterismLayer[];
  activeLayerId: string;
  asterisms: AsterismGroup[];
  activeAsterismId: string | null;
  objects: AsterismObject[];
  settings: AsterismSettings;
}

export interface AsterismSnapPreview {
  x: number;
  y: number;
  raDeg: number;
  decDeg: number;
  snapped: boolean;
  catalogId?: string;
  starName?: string;
  mag?: number;
}

export interface AsterismDraftState {
  type: 'polyline' | 'polygon' | 'circle' | 'arrow' | 'divider';
  vertices: AsterismVertex[];
}

export interface RulerPoint {
  /** J2000.0 Right Ascension in degrees (0..360) */
  raDeg: number;
  /** J2000.0 Declination in degrees (-90..+90) */
  decDeg: number;
  /** True when snapped to a celestial object (star, double star, DSO, planet) */
  snapped?: boolean;
  /** Optional display label of the snapped celestial object */
  label?: string;
}

export interface RulerMeasurement {
  start: RulerPoint;
  end: RulerPoint | null;
}

export interface StarHopAnchor {
  kind: 'star' | 'dso' | 'double' | 'planet';
  id: string;
  label: string;
  raDeg: number;
  decDeg: number;
  mag?: number;
  con?: string;
  bayer?: string;
  dsoType?: DsoType;
}

export interface StarHopNode {
  id: string;
  kind: 'start' | 'waypoint' | 'target';
  raDeg: number;
  decDeg: number;
  label: string;
  mag?: number;
  bayer?: string;
  hip?: number;
  patternHint?: string;
}

export interface StarHopGuideStarRef {
  raDeg: number;
  decDeg: number;
  label: string;
  mag: number;
  role: 'beacon' | 'gate' | 'enroute' | 'pattern';
}

export interface StarHopLeg {
  from: StarHopNode;
  to: StarHopNode;
  sepDeg: number;
  paDeg: number;
  compass: string;
  finderSteps: number;
  eyepieceSteps?: number;
  recommendedOptic?: 'finder' | 'eyepiece' | 'both';
  directionHint?: string;
  arrivalHint?: string;
  guideStars?: StarHopGuideStarRef[];
}

export interface StarHopPattern {
  kind: 'triangle' | 'pair';
  waypointId: string;
  label: string;
  vertices: {
    raDeg: number;
    decDeg: number;
    label?: string;
    mag?: number;
  }[];
}

export interface StarHopRoute {
  start: StarHopAnchor;
  target: StarHopAnchor;
  nodes: StarHopNode[];
  legs: StarHopLeg[];
  patterns: StarHopPattern[];
  totalHopDeg: number;
  directSepDeg: number;
  finderFovDeg: number;
  eyepieceFovDeg: number;
}

export interface StarHopRenderContext {
  active: boolean;
  start: StarHopAnchor | null;
  target: StarHopAnchor | null;
  route: StarHopRoute | null;
  hoverAnchor: StarHopAnchor | null;
  activeLegIndex: number | null;
  showFinderCircles: boolean;
  finderFovDeg: number;
}

