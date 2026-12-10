/**
 * DWARF Smart Telescope (DWARF mini, DWARF 3, DWARF II)
 * Pure TypeScript Protobuf wire codec, model profiles, parameter tables, and error dictionary.
 */

export type DwarfModelKey = 'dwarfmini' | 'dwarf3' | 'dwarf2';

export type DwarfShootingModeKey =
  | 'general'
  | 'deep_sky'
  | 'solar_system'
  | 'milky_way'
  | 'star_trails';

export type DwarfGeneralSubMode = 'photo' | 'burst' | 'video' | 'timelapse';
export type DwarfExposureMode = 'auto' | 'manual';

export interface DwarfFilterOption {
  key: 'vis' | 'astro' | 'duo';
  label: string;
  index: number;
}

export interface DwarfModelProfile {
  key: DwarfModelKey;
  name: string;
  deviceId: number;
  clientId: string;
  libraryType: '5' | '3' | '2';
  header: {
    majorVersion: number;
    minorVersion: number;
    deviceId: number;
  };
  filters: DwarfFilterOption[];
  namePrefix: string;
  pitchZenith: number | null;
  pitchClosed: number | null;
  rotationCenter: number | null;
  wideAstro: boolean;
  fovWidthDeg: number;
  fovHeightDeg: number;
  wideFovWidthDeg: number;
  wideFovHeightDeg: number;
  exposures: Array<{ index: number; name: string; seconds: number }>;
  gains: Array<{ index: number; name: string; value: number }>;
  wideExposures: Array<{ index: number; name: string; seconds: number }>;
  wideGains: Array<{ index: number; name: string; value: number }>;
}

export const MODULE_ID = {
  NONE: 0,
  CAMERA_TELE: 1,
  CAMERA_WIDE: 2,
  ASTRO: 3,
  SYSTEM: 4,
  RGB_POWER: 5,
  MOTOR: 6,
  TRACK: 7,
  FOCUS: 8,
  NOTIFY: 9,
  PANORAMA: 10,
  SHOOTING_SCHEDULE: 13,
  DEVICE_CONFIG: 14,
  CAMERA_PARAMS: 15,
} as const;

export const MESSAGE_TYPE = {
  REQUEST: 0,
  REQUEST_RESPONSE: 1,
  NOTIFICATION: 2,
  NOTIFICATION_RESPONSE: 3,
} as const;

export const DWARF_CMD = {
  CAMERA_TELE_OPEN_CAMERA: 10000,
  CAMERA_TELE_CLOSE_CAMERA: 10001,
  CAMERA_TELE_PHOTOGRAPH: 10002,
  CAMERA_TELE_BURST: 10003,
  CAMERA_TELE_STOP_BURST: 10004,
  CAMERA_TELE_START_RECORD: 10005,
  CAMERA_TELE_STOP_RECORD: 10006,
  CAMERA_TELE_SET_EXP_MODE: 10007,
  CAMERA_TELE_SET_EXP: 10009,
  CAMERA_TELE_SET_GAIN_MODE: 10011,
  CAMERA_TELE_SET_GAIN: 10013,
  // protocol.proto: 10015 is SET_BRIGHTNESS; IRCUT is 10031.
  CAMERA_TELE_SET_IRCUT: 10031,
  CAMERA_TELE_START_TIMELAPSE: 10033,
  CAMERA_TELE_STOP_TIMELAPSE: 10034,
  // protocol.proto: 10035 is SET_ALL_PARAMS; GET_ALL_PARAMS is 10036.
  CAMERA_TELE_SET_ALL_PARAMS: 10035,
  CAMERA_TELE_GET_ALL_PARAMS: 10036,
  CAMERA_TELE_SET_PREVIEW_QUALITY: 10050,
  CAMERA_WIDE_OPEN_CAMERA: 12000,
  CAMERA_WIDE_CLOSE_CAMERA: 12001,
  CAMERA_WIDE_SET_EXP_MODE: 12002,
  CAMERA_WIDE_SET_EXP: 12004,
  CAMERA_WIDE_SET_GAIN: 12006,
  CAMERA_WIDE_PHOTOGRAPH: 12022,
  CAMERA_WIDE_BURST: 12023,
  CAMERA_WIDE_STOP_BURST: 12024,
  CAMERA_WIDE_START_TIMELAPSE: 12025,
  CAMERA_WIDE_STOP_TIMELAPSE: 12026,
  CAMERA_WIDE_START_RECORD: 12030,
  CAMERA_WIDE_STOP_RECORD: 12031,
  CAMERA_WIDE_SET_PREVIEW_QUALITY: 12036,

  ASTRO_START_CALIBRATION: 11000,
  ASTRO_STOP_CALIBRATION: 11001,
  ASTRO_START_GOTO_DSO: 11002,
  ASTRO_START_GOTO_SOLAR_SYSTEM: 11003,
  ASTRO_STOP_GOTO: 11004,
  ASTRO_START_CAPTURE_RAW_LIVE_STACKING: 11005,
  ASTRO_STOP_CAPTURE_RAW_LIVE_STACKING: 11006,
  ASTRO_GO_LIVE: 11010,
  ASTRO_START_TRACK_SPECIAL_TARGET: 11011,
  ASTRO_STOP_TRACK_SPECIAL_TARGET: 11012,
  ASTRO_START_ONE_CLICK_GOTO_DSO: 11013,
  ASTRO_START_ONE_CLICK_GOTO_SOLAR_SYSTEM: 11014,
  ASTRO_STOP_ONE_CLICK_GOTO: 11015,
  ASTRO_START_WIDE_CAPTURE_LIVE_STACKING: 11016,
  ASTRO_STOP_WIDE_CAPTURE_LIVE_STACKING: 11017,
  ASTRO_START_EQ_SOLVING: 11018,
  ASTRO_STOP_EQ_SOLVING: 11019,
  ASTRO_WIDE_GO_LIVE: 11020,
  ASTRO_START_CAPTURE_RAW_DARK_WITH_PARAM: 11021,
  ASTRO_STOP_CAPTURE_RAW_DARK_WITH_PARAM: 11022,
  ASTRO_GET_DARK_FRAME_LIST: 11023,
  ASTRO_START_CAPTURE_WIDE_RAW_DARK_WITH_PARAM: 11025,
  ASTRO_STOP_CAPTURE_WIDE_RAW_DARK_WITH_PARAM: 11026,
  ASTRO_GET_WIDE_DARK_FRAME_LIST: 11027,
  ASTRO_CONTINUE_SHOOTING: 11050,

  SYSTEM_SET_TIME: 13000,
  SYSTEM_SET_TIME_ZONE: 13001,
  SYSTEM_SET_MASTERLOCK: 13004,
  SYSTEM_SET_LOCATION: 13010,

  RGB_POWER_OPEN_RGB: 13500,
  RGB_POWER_CLOSE_RGB: 13501,
  RGB_POWER_POWER_DOWN: 13502,
  RGB_POWER_POWERIND_ON: 13503,
  RGB_POWER_POWERIND_OFF: 13504,
  RGB_POWER_REBOOT: 13505,

  STEP_MOTOR_RUN: 14000,
  STEP_MOTOR_RUN_TO: 14001,
  STEP_MOTOR_STOP: 14002,
  STEP_MOTOR_RESET: 14003,
  STEP_MOTOR_SERVICE_JOYSTICK: 14006,
  STEP_MOTOR_SERVICE_JOYSTICK_FIXED_ANGLE: 14007,
  STEP_MOTOR_SERVICE_JOYSTICK_STOP: 14008,
  STEP_MOTOR_GET_POSITION: 14011,

  FOCUS_AUTO_FOCUS: 15000,
  FOCUS_MANUAL_SINGLE_STEP_FOCUS: 15001,
  FOCUS_MANUAL_CONTINU_FOCUS: 15002,
  FOCUS_STOP_MANUAL_CONTINU_FOCUS: 15003,
  FOCUS_START_ASTRO_AUTO_FOCUS: 15004,
  FOCUS_STOP_ASTRO_AUTO_FOCUS: 15005,

  NOTIFY_ELE: 15201,
  NOTIFY_CHARGE: 15202,
  NOTIFY_SDCARD_INFO: 15203,
  NOTIFY_STATE_CAPTURE_RAW_DARK: 15206,
  NOTIFY_PROGRESS_CAPTURE_RAW_DARK: 15207,
  NOTIFY_STATE_CAPTURE_RAW_LIVE_STACKING: 15208,
  NOTIFY_PROGRESS_CAPTURE_RAW_LIVE_STACKING: 15209,
  NOTIFY_STATE_ASTRO_CALIBRATION: 15210,
  NOTIFY_STATE_ASTRO_GOTO: 15211,
  NOTIFY_STATE_ASTRO_TRACKING: 15212,
  NOTIFY_RGB_STATE: 15221,
  NOTIFY_POWER_IND_STATE: 15222,
  NOTIFY_WS_HOST_SLAVE_MODE: 15223,
  NOTIFY_STATE_ASTRO_TRACKING_SPECIAL: 15228,
  NOTIFY_POWER_OFF: 15229,
  NOTIFY_STATE_ASTRO_ONE_CLICK_GOTO: 15233,
  NOTIFY_STATE_WIDE_CAPTURE_RAW_LIVE_STACKING: 15236,
  NOTIFY_PROGRESS_WIDE_CAPTURE_RAW_LIVE_STACKING: 15237,
  NOTIFY_EQ_SOLVING_STATE: 15239,
  NOTIFY_TEMPERATURE: 15243,
  NOTIFY_STATE_CAPTURE_WIDE_RAW_DARK: 15247,
  NOTIFY_CALIBRATION_RESULT: 15256,
  NOTIFY_FOCUS_POSITION: 15257,
  // 15262 is not a body-status notification (dwarfii_api maps it to a pcap-discovered
  // "state latch" that reports 1). EQ/AZI body status only arrives inside 16405 DeviceStateInfo.
  NOTIFY_STATE_LATCH: 15262,
  NOTIFY_GENERAL_INT_PARAM: 15264,
  NOTIFY_GENERAL_FLOAT_PARAM: 15265,
  NOTIFY_GENERAL_BOOL_PARAM: 15266,
  NOTIFY_SWITCH_SHOOTING_MODE: 15267,
  NOTIFY_ASTRO_AUTO_FOCUS_STATE: 15278,
  NOTIFY_ASTRO_AUTO_FOCUS_FAST_STATE: 15280,
  NOTIFY_CMOS_TEMPERATURE: 15292,

  DEVICE_CONFIG_SWITCH_SHOOTING_MODE: 16402,
  DEVICE_CONFIG_SWITCH_SHOOTING_TECH: 16403,
  DEVICE_CONFIG_ENTER_CAMERA: 16404,
  DEVICE_CONFIG_GET_STATE_INFO: 16405,

  PARAM_SET_EXPOSURE: 16700,
  PARAM_SET_GAIN: 16701,
  PARAM_SET_GENERAL_INT_PARAM: 16703,
} as const;

export const PARAM_ID = {
  ASTRO_EXPOSURE: 0x0201000000000001n,
  ASTRO_GAIN: 0x0201000000000002n,
  ASTRO_IR_FILTER_TELE: 0x020100000000000dn,
  ASTRO_STACK_COUNT_TELE: 0x0202000000000010n,
  ASTRO_STACK_BINNING: 0x020100000000001en,
  ASTRO_STACK_FORMAT: 0x0202f0000000000fn,
  // Wide camera bitmask: mode=2(ASTRO), category=1(OPTICAL)/2(CAPTURE), cameraId=1(WIDE)
  ASTRO_EXPOSURE_WIDE: 0x0201100000000001n,
  ASTRO_GAIN_WIDE: 0x0201100000000002n,
  ASTRO_STACK_COUNT_WIDE: 0x0202100000000010n,
} as const;

export const SOLAR_SYSTEM_TARGET: Record<string, number> = {
  Mercury: 1,
  Venus: 2,
  Mars: 3,
  Jupiter: 4,
  Saturn: 5,
  Uranus: 6,
  Neptune: 7,
  Moon: 8,
  Sun: 9,
};

// Full DWARF firmware discrete exposure lookup table (verified against params_range.json)
const SHORT_EXPOSURES_BASE: Array<{ index: number; name: string; seconds: number }> = [
  { index: 0, name: '1/10000', seconds: 0.0001 },
  { index: 30, name: '1/1000', seconds: 0.001 },
  { index: 60, name: '1/100', seconds: 0.01 },
  { index: 66, name: '1/60', seconds: 1 / 60 },
  { index: 75, name: '1/30', seconds: 1 / 30 },
  { index: 84, name: '1/15', seconds: 1 / 15 },
  { index: 90, name: '1/10', seconds: 0.1 },
  { index: 93, name: '1/8', seconds: 0.125 },
  { index: 96, name: '1/6', seconds: 1 / 6 },
  { index: 102, name: '1/4', seconds: 0.25 },
  { index: 105, name: '1/3', seconds: 1 / 3 },
  { index: 111, name: '0.5', seconds: 0.5 },
  { index: 120, name: '1', seconds: 1 },
];

const BASE_EXPOSURES_D2: Array<{ index: number; name: string; seconds: number }> = [
  ...SHORT_EXPOSURES_BASE,
  { index: 123, name: '1.3', seconds: 1.3 },
  { index: 126, name: '1.6', seconds: 1.6 },
  { index: 129, name: '2', seconds: 2 },
  { index: 132, name: '2.5', seconds: 2.5 },
  { index: 135, name: '3.2', seconds: 3.2 },
  { index: 138, name: '4', seconds: 4 },
  { index: 141, name: '5', seconds: 5 },
  { index: 144, name: '6', seconds: 6 },
  { index: 147, name: '8', seconds: 8 },
  { index: 150, name: '10', seconds: 10 },
  { index: 153, name: '13', seconds: 13 },
  { index: 156, name: '15', seconds: 15 },
];

// DWARF mini Wide range: 1/10000s ~ 30s
const WIDE_EXPOSURES_MINI: Array<{ index: number; name: string; seconds: number }> = [
  ...BASE_EXPOSURES_D2,
  { index: 159, name: '30', seconds: 30 },
];

// DWARF 3 Wide range: 1/10000s ~ 90s
const WIDE_EXPOSURES_D3: Array<{ index: number; name: string; seconds: number }> = [
  ...WIDE_EXPOSURES_MINI,
  { index: 160, name: '45', seconds: 45 },
  { index: 162, name: '60', seconds: 60 },
  { index: 163, name: '90', seconds: 90 },
];

// DWARF 3 Tele range: 1/10000s ~ 120s
const BASE_EXPOSURES_D3: Array<{ index: number; name: string; seconds: number }> = [
  ...WIDE_EXPOSURES_D3,
  { index: 165, name: '120', seconds: 120 },
];

// DWARF mini Tele range: 1/10000s ~ 180s
const BASE_EXPOSURES_MINI: Array<{ index: number; name: string; seconds: number }> = [
  ...BASE_EXPOSURES_D3,
  { index: 168, name: '180', seconds: 180 },
];

// DWARF II Wide range: 1/10000s ~ 1s
const WIDE_EXPOSURES_D2: Array<{ index: number; name: string; seconds: number }> = [
  ...SHORT_EXPOSURES_BASE,
];

const GAINS_D2: Array<{ index: number; name: string; value: number }> = Array.from(
  { length: 25 },
  (_, i) => ({ index: i * 3, name: String(i * 10), value: i * 10 })
);

const GAINS_D3_MINI: Array<{ index: number; name: string; value: number }> = [
  { index: 0, name: '0', value: 0 },
  { index: 1, name: '2', value: 2 },
  { index: 2, name: '5', value: 5 },
  ...Array.from({ length: 24 }, (_, i) => ({
    index: (i + 1) * 3,
    name: String((i + 1) * 10),
    value: (i + 1) * 10,
  })),
];

// DWARF mini wide camera: dwarfium (data_wide_utils.ts getWideGainsDwarfMini) only
// offers gain indexes 12..30 = gain 40..100. Lower values (0/2/5/10/20/30) are below the
// wide sensor's minimum (dwarf_python_api AllowedGainsWide also starts at 40).
const WIDE_GAINS_MINI: Array<{ index: number; name: string; value: number }> = GAINS_D3_MINI.filter(
  (g) => g.index >= 12 && g.index <= 30
);

export const DWARF_MODELS: Record<DwarfModelKey, DwarfModelProfile> = {
  dwarfmini: {
    key: 'dwarfmini',
    name: 'DWARF mini',
    deviceId: 4,
    clientId: '0000DAF4-0000-1000-8000-00805F9B34FB',
    libraryType: '5',
    header: { majorVersion: 1, minorVersion: 20, deviceId: 4 },
    filters: [
      { key: 'astro', label: 'Astro 필터 (IR-Pass)', index: 1 },
      { key: 'duo', label: 'Duo-Band (듀오밴드)', index: 2 },
    ],
    namePrefix: 'DWARF_mini_',
    pitchZenith: null,
    pitchClosed: null,
    rotationCenter: null,
    wideAstro: true,
    fovWidthDeg: 2.14,
    fovHeightDeg: 1.22,
    wideFovWidthDeg: 44.8,
    wideFovHeightDeg: 26.1,
    exposures: BASE_EXPOSURES_MINI,
    gains: GAINS_D3_MINI,
    wideExposures: WIDE_EXPOSURES_MINI,
    wideGains: WIDE_GAINS_MINI,
  },
  dwarf3: {
    key: 'dwarf3',
    name: 'DWARF 3',
    deviceId: 2,
    clientId: '0000DAF3-0000-1000-8000-00805F9B34FB',
    libraryType: '3',
    header: { majorVersion: 1, minorVersion: 20, deviceId: 4 },
    filters: [
      { key: 'vis', label: 'VIS 필터', index: 0 },
      { key: 'astro', label: 'Astro 필터', index: 1 },
      { key: 'duo', label: 'Duo-Band 필터', index: 2 },
    ],
    namePrefix: 'DWARF3_',
    pitchZenith: 172.5,
    pitchClosed: 0.0,
    rotationCenter: 158.0,
    wideAstro: true,
    fovWidthDeg: 2.93,
    fovHeightDeg: 1.65,
    wideFovWidthDeg: 44.8,
    wideFovHeightDeg: 26.1,
    exposures: BASE_EXPOSURES_D3,
    gains: GAINS_D3_MINI,
    wideExposures: WIDE_EXPOSURES_D3,
    wideGains: GAINS_D3_MINI,
  },
  dwarf2: {
    key: 'dwarf2',
    name: 'DWARF II',
    deviceId: 1,
    clientId: '0000DAF2-0000-1000-8000-00805F9B34FB',
    libraryType: '2',
    header: { majorVersion: 1, minorVersion: 20, deviceId: 4 },
    filters: [
      { key: 'vis', label: 'IR-Cut (VIS)', index: 0 },
      { key: 'astro', label: 'IR-Pass (Astro)', index: 1 },
    ],
    namePrefix: 'DWARF_',
    pitchZenith: null,
    pitchClosed: null,
    rotationCenter: null,
    wideAstro: false,
    fovWidthDeg: 3.19,
    fovHeightDeg: 1.79,
    wideFovWidthDeg: 48.0,
    wideFovHeightDeg: 28.0,
    exposures: BASE_EXPOSURES_D2,
    gains: GAINS_D2,
    wideExposures: WIDE_EXPOSURES_D2,
    wideGains: GAINS_D2,
  },
};

export function resolveModelFromDeviceInfo(info: Record<string, unknown> | null): DwarfModelProfile {
  if (!info) return DWARF_MODELS.dwarfmini;
  const deviceId = typeof info.deviceId === 'number' ? info.deviceId : Number(info.deviceId);
  for (const model of Object.values(DWARF_MODELS)) {
    if (deviceId === model.deviceId) return model;
  }
  const name = typeof info.deviceName === 'string' ? info.deviceName : '';
  const ordered = Object.values(DWARF_MODELS).sort(
    (a, b) => b.namePrefix.length - a.namePrefix.length
  );
  for (const model of ordered) {
    if (name.startsWith(model.namePrefix)) return model;
  }
  return DWARF_MODELS.dwarfmini;
}

export function translateDwarfError(code: number): string {
  switch (code) {
    case 0:
      return '정상 완료';
    case -1:
      return '프로토콜 패킷 해석 오류 (-1)';
    case -2:
      return 'SD 카드가 장착되어 있지 않습니다 (-2)';
    case -3:
      return '잘못된 파라미터가 전달되었습니다 (-3)';
    case -4:
      return 'SD 카드 쓰기 오류 (-4)';
    case -5:
      return '장치가 아직 활성화되지 않았습니다 (-5)';
    case -6:
      return 'SD 카드 저장 공간이 가득 찼습니다 (-6)';
    case -10501:
      return '망원 카메라가 꺼져 있습니다 (-10501)';
    case -10507:
    case -11501:
      return '망원경이 다른 작업을 수행 중입니다. 잠시 후 다시 시도해 주세요.';
    case -11500:
      return '플레이트 솔빙(별 인식)에 실패했습니다 (-11500)';
    case -11502:
      return '다크프레임 게인 허용 범위(30~150)를 벗어났습니다 (-11502)';
    case -11503:
      return '현재 노출·게인에 맞는 다크프레임이 없습니다 (-11503)';
    case -11504:
      return '천문 캘리브레이션에 실패했습니다 (-11504)';
    case -11505:
      return 'GoTo 대상 도입에 실패했습니다 (-11505)';
    case -11506:
      return '다크프레임 촬영이 이미 진행 중입니다 (-11506)';
    case -11507:
      return '캘리브레이션이 이미 진행 중입니다 (-11507)';
    case -11508:
      return 'GoTo가 이미 진행 중입니다 (-11508)';
    case -11509:
      return '라이브 스태킹 촬영이 이미 진행 중입니다 (-11509)';
    case -11510:
      return '고도축(Pitch) 모터 리셋에 실패했습니다 (-11510)';
    case -11511:
      return '먼저 캘리브레이션(Calibration)을 완료해야 합니다 (-11511)';
    case -11512:
      return 'GoTo 준비(모터 위치 확인 및 플레이트 솔빙)에 실패했습니다 (-11512)';
    case -11513:
      return '먼저 대상에 GoTo로 도입·추적한 뒤 촬영을 시작하세요 (-11513)';
    case -11514:
      return '현재 촬영 파라미터가 적합하지 않습니다 — 노출·게인을 조정해 주세요 (-11514)';
    case -11517:
      return '하늘 감지(Sky detection)에 실패했습니다 (-11517)';
    case -11518:
      return '먼저 딥스카이(DSO) 대상으로 GoTo 해야 합니다 (-11518)';
    case -11515:
      return '캘리브레이션 중 별 인식이 연속 실패했습니다 (-11515)';
    case -11516:
      return 'EQ 극축 정렬 계산에 실패했습니다 — 맑은 하늘에서 다시 시도해 주세요 (-11516)';
    case -11526:
      return '과다 노출 경고가 감지되었습니다 (-11526)';
    case -11527:
      return '현재 구도·모드에서 노출 시간이 너무 깁니다 (-11527)';
    case -11528:
      return '적도의(EQ) 모드가 필요합니다 (-11528)';
    case -11529:
      return '시야에 감지된 별의 수가 너무 적습니다 (-11529)';
    case -11530:
      return '다크프레임 온도와 현재 센서 온도가 다릅니다 (-11530)';
    case -11531:
      return '태양 또는 달을 인식하지 못했습니다 (-11531)';
    case -11532:
    case -11533:
      return `가이딩/추적 보정에 실패했습니다 (${code})`;
    case -14505:
      return '모터 목표 각도가 허용 범위를 벗어났습니다 (고도축은 0° 미만 불가) (-14505)';
    case -14511:
      return '모터 리셋 응답 시간 초과 (-14511) — EQ 모드에서 회전축 리셋을 거부할 때도 이 코드가 옵니다';
    case -14518:
    case -14519:
      return `모터 회전 한계 각도에 도달했습니다 (${code})`;
    case -14520:
      return '모터 원점 리셋이 필요합니다 (-14520)';
    case -15100:
      return '천문 자동 초점(Slow) 실패 — 구름이 있거나 별이 부족합니다 (-15100)';
    case -15101:
      return '빠른 자동 초점 실패 — 먼저 정밀(Slow) 자동 초점을 1회 실행해 주세요 (-15101)';
    case -16600:
      return '다른 전역 작업이 실행 중이어서 요청을 처리할 수 없습니다 (-16600)';
    case -16602:
      return '현재 상태에서는 촬영 모드 전환이 거절되었습니다 (-16602)';
    default:
      return `DWARF 응답 오류 (코드 ${code})`;
  }
}

// ============================================================================
// Pure TypeScript Protobuf Wire Codec
// ============================================================================

export function encodeVarint(val: number | bigint): Buffer {
  let n = typeof val === 'bigint' ? BigInt.asUintN(64, val) : BigInt.asUintN(64, BigInt(Math.trunc(val)));
  const bytes: number[] = [];
  while (n >= 0x80n) {
    bytes.push(Number(n & 0x7fn) | 0x80);
    n >>= 7n;
  }
  bytes.push(Number(n));
  return Buffer.from(bytes);
}

export function fieldVarint(field: number, val: number | bigint | boolean | undefined, includeZero = false): Buffer {
  if (val === undefined) return Buffer.alloc(0);
  const bigVal = typeof val === 'boolean' ? (val ? 1n : 0n) : typeof val === 'bigint' ? val : BigInt(Math.trunc(val));
  if (!includeZero && bigVal === 0n) return Buffer.alloc(0);
  return Buffer.concat([encodeVarint((field << 3) | 0), encodeVarint(bigVal)]);
}

export function fieldDouble(field: number, val: number | undefined, includeZero = false): Buffer {
  if (val === undefined || !Number.isFinite(val)) return Buffer.alloc(0);
  if (!includeZero && val === 0) return Buffer.alloc(0);
  const buf = Buffer.alloc(8);
  buf.writeDoubleLE(val, 0);
  return Buffer.concat([encodeVarint((field << 3) | 1), buf]);
}

export function fieldBytes(field: number, data: Buffer | undefined): Buffer {
  if (!data || data.length === 0) return Buffer.alloc(0);
  return Buffer.concat([encodeVarint((field << 3) | 2), encodeVarint(data.length), data]);
}

export function fieldString(field: number, text: string | undefined): Buffer {
  if (!text) return Buffer.alloc(0);
  return fieldBytes(field, Buffer.from(text, 'utf-8'));
}

export interface WireField {
  field: number;
  wireType: number;
  value: number | bigint | Buffer;
}

export function decodeWireFields(buf: Buffer): WireField[] {
  const out: WireField[] = [];
  let i = 0;

  const readVarint = (): bigint => {
    let shift = 0n;
    let value = 0n;
    while (i < buf.length) {
      const b = buf[i++];
      value |= BigInt(b & 0x7f) << shift;
      shift += 7n;
      if ((b & 0x80) === 0) {
        return value;
      }
      if (shift > 70n) {
        throw new Error('Malformed varint in DWARF packet');
      }
    }
    throw new Error('Truncated varint in DWARF packet');
  };

  while (i < buf.length) {
    const key = Number(readVarint());
    const field = key >>> 3;
    const wireType = key & 0x07;
    if (wireType === 0) {
      const raw = readVarint();
      const signed = raw >= (1n << 63n) ? raw - (1n << 64n) : raw;
      out.push({ field, wireType, value: signed });
    } else if (wireType === 1) {
      if (i + 8 > buf.length) throw new Error('Truncated fixed64');
      const val = buf.readDoubleLE(i);
      i += 8;
      out.push({ field, wireType, value: val });
    } else if (wireType === 2) {
      const size = Number(readVarint());
      if (size < 0 || i + size > buf.length) throw new Error('Truncated length-delimited bytes');
      const slice = buf.subarray(i, i + size);
      i += size;
      out.push({ field, wireType, value: slice });
    } else if (wireType === 5) {
      if (i + 4 > buf.length) throw new Error('Truncated fixed32');
      const val = buf.readFloatLE(i);
      i += 4;
      out.push({ field, wireType, value: val });
    } else {
      throw new Error(`Unsupported wire type ${wireType}`);
    }
  }
  return out;
}

export function toInt(val: WireField['value'] | undefined, fallback = 0): number {
  if (typeof val === 'bigint') return Number(val);
  if (typeof val === 'number') return Math.trunc(val);
  return fallback;
}

export function toNumber(val: WireField['value'] | undefined, fallback = 0): number {
  if (typeof val === 'number') return val;
  if (typeof val === 'bigint') return Number(val);
  return fallback;
}

export function toStr(val: WireField['value'] | undefined): string {
  if (Buffer.isBuffer(val)) return val.toString('utf-8');
  return '';
}

export function toBuf(val: WireField['value'] | undefined): Buffer | null {
  return Buffer.isBuffer(val) ? val : null;
}

export function fieldMap(fields: WireField[]): Map<number, WireField['value']> {
  const map = new Map<number, WireField['value']>();
  for (const f of fields) {
    map.set(f.field, f.value);
  }
  return map;
}

export interface DecodedWsPacket {
  majorVersion: number;
  minorVersion: number;
  deviceId: number;
  moduleId: number;
  cmd: number;
  type: number;
  data: Buffer;
  clientId: string;
}

export function encodeWsPacket(opts: {
  majorVersion: number;
  minorVersion: number;
  deviceId: number;
  moduleId: number;
  cmd: number;
  type?: number;
  data?: Buffer;
  clientId: string;
}): Buffer {
  return Buffer.concat([
    fieldVarint(1, opts.majorVersion),
    fieldVarint(2, opts.minorVersion),
    fieldVarint(3, opts.deviceId),
    fieldVarint(4, opts.moduleId),
    fieldVarint(5, opts.cmd),
    fieldVarint(6, opts.type ?? MESSAGE_TYPE.REQUEST),
    fieldBytes(7, opts.data),
    fieldString(8, opts.clientId),
  ]);
}

export function decodeWsPacket(buf: Buffer): DecodedWsPacket {
  const map = fieldMap(decodeWireFields(buf));
  return {
    majorVersion: toInt(map.get(1), 0),
    minorVersion: toInt(map.get(2), 0),
    deviceId: toInt(map.get(3), 0),
    moduleId: toInt(map.get(4), 0),
    cmd: toInt(map.get(5), 0),
    type: toInt(map.get(6), 0),
    data: toBuf(map.get(7)) ?? Buffer.alloc(0),
    clientId: toStr(map.get(8)),
  };
}

// ============================================================================
// Specific Request Message Encoders
// ============================================================================

export function encodeReqSetTime(timestampSec: number, timezoneOffsetHours: number): Buffer {
  return Buffer.concat([
    fieldVarint(1, Math.trunc(timestampSec), true),
    fieldDouble(2, timezoneOffsetHours, true),
  ]);
}

export function encodeReqSetTimezone(timezone: string): Buffer {
  return fieldString(1, timezone);
}

export function encodeReqSetLocation(latitude: number, longitude: number, altitude = 0): Buffer {
  return Buffer.concat([
    fieldDouble(1, latitude, true),
    fieldDouble(2, longitude, true),
    fieldDouble(3, altitude, true),
    fieldVarint(8, true, true),
  ]);
}

export function encodeReqSetMasterLock(lock: boolean): Buffer {
  return fieldVarint(1, lock, true);
}

export function encodeReqSwitchShootingMode(mode: number): Buffer {
  return fieldVarint(1, mode, true);
}

export function encodeReqEnterCamera(encodeType = 1): Buffer {
  const clientParams = fieldVarint(1, encodeType, true);
  return fieldBytes(3, clientParams);
}

/** ReqSetPreviewQuality (10050 Tele / 12036 Wide): uint32 level = 1 (1 = standard live stream) */
export function encodeReqSetPreviewQuality(level = 1): Buffer {
  return fieldVarint(1, level, true);
}

/** ReqOpenCamera: field 1 = binning (bool), field 2 = rtsp_encode_type (0=H264, 1=MJPEG) */
export function encodeReqOpenCamera(binning = false, rtspEncodeType = 1): Buffer {
  return Buffer.concat([
    fieldVarint(1, binning ? 1 : 0, true),
    fieldVarint(2, rtspEncodeType, true),
  ]);
}

export function encodeReqSingleInt(value: number): Buffer {
  return fieldVarint(1, value, true);
}

/** ReqStartCalibration (3, 11000): double lon = 1; double lat = 2; */
export function encodeReqStartCalibration(lon: number, lat: number): Buffer {
  return Buffer.concat([
    fieldDouble(1, lon, true),
    fieldDouble(2, lat, true),
  ]);
}

/** ReqStartEqSolving (3, 11018): double lon = 1; double lat = 2; */
export function encodeReqStartEqSolving(lon: number, lat: number): Buffer {
  return Buffer.concat([
    fieldDouble(1, lon, true),
    fieldDouble(2, lat, true),
  ]);
}

export function encodeReqSwitchShootingTech(tech: number): Buffer {
  return fieldVarint(1, tech, true);
}

export function encodeReqAstroAutoFocus(mode: 0 | 1): Buffer {
  return fieldVarint(1, mode, true);
}

/** direction: 0 = far (+), 1 = near (-) */
export function encodeReqManualSingleStepFocus(direction: 0 | 1): Buffer {
  return fieldVarint(1, direction, true);
}

/** direction: 0 = far (+), 1 = near (-) */
export function encodeReqManualContinuFocus(direction: 0 | 1): Buffer {
  return fieldVarint(1, direction, true);
}

/**
 * ReqGotoDSO (3, 11002). Field 1 `ra` units differ from the one-click GoTo:
 * V3 firmware (DWARF mini / DWARF 3) expects RA in DEGREES here (dwarfAlp APK analysis,
 * slew-tested on DWARF 3; confirmed on a DWARF mini — sending hours sent the scope
 * elsewhere), while ReqOneClickGotoDSO (11013) takes RA in HOURS. Callers pass the value
 * already in the unit the target model expects.
 */
export function encodeReqGotoDso(raValue: number, decDeg: number, targetName: string, gotoOnly = false): Buffer {
  return Buffer.concat([
    fieldDouble(1, raValue, true),
    fieldDouble(2, decDeg, true),
    fieldString(3, targetName),
    fieldVarint(4, gotoOnly, true),
  ]);
}

export function encodeReqGotoSolarSystem(
  index: number,
  lon: number,
  lat: number,
  targetName: string,
  forceStart = false
): Buffer {
  return Buffer.concat([
    fieldVarint(1, index, true),
    fieldDouble(2, lon, true),
    fieldDouble(3, lat, true),
    fieldString(4, targetName),
    fieldVarint(5, forceStart, true),
  ]);
}

export function encodeReqOneClickGotoDso(
  raHours: number,
  decDeg: number,
  targetName: string,
  lon: number,
  lat: number,
  shootingMode = 2,
  gotoOnly = false
): Buffer {
  return Buffer.concat([
    fieldDouble(1, raHours, true),
    fieldDouble(2, decDeg, true),
    fieldString(3, targetName),
    fieldDouble(4, lon, true),
    fieldDouble(5, lat, true),
    fieldVarint(6, shootingMode, true),
    fieldVarint(7, gotoOnly, true),
  ]);
}

export function encodeReqOneClickGotoSolarSystem(
  index: number,
  lon: number,
  lat: number,
  targetName: string,
  shootingMode = 8,
  forceStart = false
): Buffer {
  return Buffer.concat([
    fieldVarint(1, index, true),
    fieldDouble(2, lon, true),
    fieldDouble(3, lat, true),
    fieldString(4, targetName),
    fieldVarint(5, shootingMode, true),
    fieldVarint(6, forceStart, true),
  ]);
}

export function encodeReqSetExposureOrGain(paramId: bigint, value: number, mode = 1): Buffer {
  return Buffer.concat([
    fieldVarint(1, paramId),
    fieldVarint(2, mode, true),
    fieldVarint(3, value, true),
  ]);
}

export function encodeReqSetGeneralIntParam(paramId: bigint, value: number): Buffer {
  return Buffer.concat([
    fieldVarint(1, paramId),
    fieldVarint(2, value, true),
  ]);
}

export function encodeReqCaptureRawLiveStacking(irIndex: number, forceStart = true): Buffer {
  return Buffer.concat([
    fieldVarint(1, irIndex, true),
    fieldVarint(2, forceStart, true),
  ]);
}

export function encodeReqCaptureWideRawLiveStacking(forceStart = true): Buffer {
  return fieldVarint(1, forceStart, true);
}

export function encodeReqCaptureDarkFrameWithParam(
  expIndex: number,
  gainIndex: number,
  binIndex: number,
  capSize: number
): Buffer {
  return Buffer.concat([
    fieldVarint(1, expIndex, true),
    fieldVarint(2, gainIndex, true),
    fieldVarint(3, binIndex, true),
    fieldVarint(4, capSize, true),
  ]);
}

export function encodeReqMotorGetPosition(motorId: 1 | 2): Buffer {
  return fieldVarint(1, motorId);
}

export function encodeReqMotorReset(motorId: 1 | 2, direction = false): Buffer {
  return Buffer.concat([
    fieldVarint(1, motorId),
    fieldVarint(2, direction, true),
  ]);
}

export function encodeReqMotorRunTo(
  motorId: 1 | 2,
  endPosition: number,
  speed = 30.0,
  speedRamping = 500,
  resolutionLevel = 0
): Buffer {
  return Buffer.concat([
    fieldVarint(1, motorId),
    fieldDouble(2, endPosition, true),
    fieldDouble(3, speed, true),
    fieldVarint(4, speedRamping, true),
    fieldVarint(5, resolutionLevel, true),
  ]);
}

export function encodeReqMotorStop(motorId: 1 | 2): Buffer {
  return fieldVarint(1, motorId);
}

export function encodeReqMotorServiceJoystick(angleDeg: number, length: number): Buffer {
  return Buffer.concat([
    fieldDouble(1, angleDeg, true),
    fieldDouble(2, length, true),
  ]);
}
