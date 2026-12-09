// Bundled NoxChart embedded Express server for Electron desktop packaging


// server.ts
import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import zlib from "zlib";

// server/dwarfClient.ts
import crypto from "crypto";
import { EventEmitter } from "events";
import net from "net";
import WebSocket from "ws";

// server/dwarfProtocol.ts
var MODULE_ID = {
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
  CAMERA_PARAMS: 15
};
var MESSAGE_TYPE = {
  REQUEST: 0,
  REQUEST_RESPONSE: 1,
  NOTIFICATION: 2,
  NOTIFICATION_RESPONSE: 3
};
var DWARF_CMD = {
  CAMERA_TELE_OPEN_CAMERA: 1e4,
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
  CAMERA_TELE_SET_IRCUT: 10015,
  CAMERA_TELE_START_TIMELAPSE: 10025,
  CAMERA_TELE_STOP_TIMELAPSE: 10026,
  CAMERA_TELE_GET_ALL_PARAMS: 10035,
  CAMERA_WIDE_OPEN_CAMERA: 12e3,
  CAMERA_WIDE_CLOSE_CAMERA: 12001,
  CAMERA_WIDE_SET_EXP_MODE: 12002,
  CAMERA_WIDE_SET_EXP: 12004,
  CAMERA_WIDE_SET_GAIN: 12006,
  CAMERA_WIDE_PHOTOGRAPH: 12022,
  CAMERA_WIDE_BURST: 12023,
  CAMERA_WIDE_STOP_BURST: 12024,
  CAMERA_WIDE_GET_ALL_PARAMS: 12026,
  CAMERA_WIDE_START_TIMELAPSE: 12027,
  CAMERA_WIDE_STOP_TIMELAPSE: 12028,
  ASTRO_START_CALIBRATION: 11e3,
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
  ASTRO_START_CAPTURE_RAW_DARK_WITH_PARAM: 11021,
  ASTRO_STOP_CAPTURE_RAW_DARK_WITH_PARAM: 11022,
  ASTRO_GET_DARK_FRAME_LIST: 11023,
  ASTRO_START_CAPTURE_WIDE_RAW_DARK_WITH_PARAM: 11025,
  ASTRO_STOP_CAPTURE_WIDE_RAW_DARK_WITH_PARAM: 11026,
  ASTRO_GET_WIDE_DARK_FRAME_LIST: 11027,
  SYSTEM_SET_TIME: 13e3,
  SYSTEM_SET_TIME_ZONE: 13001,
  SYSTEM_SET_LOCATION: 13010,
  RGB_POWER_OPEN_RGB: 13500,
  RGB_POWER_CLOSE_RGB: 13501,
  RGB_POWER_POWER_DOWN: 13502,
  RGB_POWER_POWERIND_ON: 13503,
  RGB_POWER_POWERIND_OFF: 13504,
  RGB_POWER_REBOOT: 13505,
  STEP_MOTOR_RUN: 14e3,
  STEP_MOTOR_RUN_TO: 14001,
  STEP_MOTOR_STOP: 14002,
  STEP_MOTOR_RESET: 14003,
  STEP_MOTOR_SERVICE_JOYSTICK: 14006,
  STEP_MOTOR_SERVICE_JOYSTICK_FIXED_ANGLE: 14007,
  STEP_MOTOR_SERVICE_JOYSTICK_STOP: 14008,
  STEP_MOTOR_GET_POSITION: 14011,
  FOCUS_AUTO_FOCUS: 15e3,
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
  NOTIFY_STATE_ASTRO_TRACKING_SPECIAL: 15228,
  NOTIFY_POWER_OFF: 15229,
  NOTIFY_STATE_ASTRO_ONE_CLICK_GOTO: 15233,
  NOTIFY_TEMPERATURE: 15243,
  NOTIFY_CALIBRATION_RESULT: 15256,
  NOTIFY_FOCUS_POSITION: 15257,
  NOTIFY_BODY_STATUS: 15262,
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
  PARAM_SET_GENERAL_INT_PARAM: 16703
};
var PARAM_ID = {
  ASTRO_EXPOSURE: 0x0201000000000001n,
  ASTRO_GAIN: 0x0201000000000002n,
  ASTRO_IR_FILTER_TELE: 0x020100000000000dn,
  ASTRO_STACK_COUNT_TELE: 0x0202000000000010n,
  ASTRO_STACK_BINNING: 0x020100000000001en,
  ASTRO_STACK_FORMAT: 0x0202f0000000000fn,
  ASTRO_EXPOSURE_WIDE: 0x0202000000000001n,
  ASTRO_GAIN_WIDE: 0x0202000000000002n,
  ASTRO_STACK_COUNT_WIDE: 0x0202000000000010n
};
var SOLAR_SYSTEM_TARGET = {
  Mercury: 1,
  Venus: 2,
  Mars: 3,
  Jupiter: 4,
  Saturn: 5,
  Uranus: 6,
  Neptune: 7,
  Moon: 8,
  Sun: 9
};
var SHORT_EXPOSURES_BASE = [
  { index: 0, name: "1/10000", seconds: 1e-4 },
  { index: 30, name: "1/1000", seconds: 1e-3 },
  { index: 60, name: "1/100", seconds: 0.01 },
  { index: 66, name: "1/60", seconds: 1 / 60 },
  { index: 75, name: "1/30", seconds: 1 / 30 },
  { index: 84, name: "1/15", seconds: 1 / 15 },
  { index: 90, name: "1/10", seconds: 0.1 },
  { index: 93, name: "1/8", seconds: 0.125 },
  { index: 96, name: "1/6", seconds: 1 / 6 },
  { index: 102, name: "1/4", seconds: 0.25 },
  { index: 105, name: "1/3", seconds: 1 / 3 },
  { index: 111, name: "0.5", seconds: 0.5 },
  { index: 120, name: "1", seconds: 1 }
];
var BASE_EXPOSURES_D2 = [
  ...SHORT_EXPOSURES_BASE,
  { index: 123, name: "1.3", seconds: 1.3 },
  { index: 126, name: "1.6", seconds: 1.6 },
  { index: 129, name: "2", seconds: 2 },
  { index: 132, name: "2.5", seconds: 2.5 },
  { index: 135, name: "3.2", seconds: 3.2 },
  { index: 138, name: "4", seconds: 4 },
  { index: 141, name: "5", seconds: 5 },
  { index: 144, name: "6", seconds: 6 },
  { index: 147, name: "8", seconds: 8 },
  { index: 150, name: "10", seconds: 10 },
  { index: 153, name: "13", seconds: 13 },
  { index: 156, name: "15", seconds: 15 }
];
var WIDE_EXPOSURES_MINI = [
  ...BASE_EXPOSURES_D2,
  { index: 159, name: "30", seconds: 30 }
];
var WIDE_EXPOSURES_D3 = [
  ...WIDE_EXPOSURES_MINI,
  { index: 160, name: "45", seconds: 45 },
  { index: 162, name: "60", seconds: 60 },
  { index: 163, name: "90", seconds: 90 }
];
var BASE_EXPOSURES_D3 = [
  ...WIDE_EXPOSURES_D3,
  { index: 165, name: "120", seconds: 120 }
];
var BASE_EXPOSURES_MINI = [
  ...BASE_EXPOSURES_D3,
  { index: 168, name: "180", seconds: 180 }
];
var WIDE_EXPOSURES_D2 = [
  ...SHORT_EXPOSURES_BASE
];
var GAINS_D2 = Array.from(
  { length: 25 },
  (_, i) => ({ index: i * 3, name: String(i * 10), value: i * 10 })
);
var GAINS_D3_MINI = [
  { index: 0, name: "0", value: 0 },
  { index: 1, name: "2", value: 2 },
  { index: 2, name: "5", value: 5 },
  ...Array.from({ length: 24 }, (_, i) => ({
    index: (i + 1) * 3,
    name: String((i + 1) * 10),
    value: (i + 1) * 10
  }))
];
var DWARF_MODELS = {
  dwarfmini: {
    key: "dwarfmini",
    name: "DWARF mini",
    deviceId: 4,
    libraryType: "5",
    header: { majorVersion: 1, minorVersion: 20, deviceId: 4 },
    filters: [
      { key: "astro", label: "Astro \uD544\uD130 (IR-Pass)", index: 1 },
      { key: "duo", label: "Duo-Band (\uB4C0\uC624\uBC34\uB4DC)", index: 2 }
    ],
    namePrefix: "DWARF_mini_",
    pitchZenith: null,
    pitchClosed: null,
    rotationCenter: null,
    wideAstro: true,
    fovWidthDeg: 2.15,
    fovHeightDeg: 1.21,
    exposures: BASE_EXPOSURES_MINI,
    gains: GAINS_D3_MINI,
    wideExposures: WIDE_EXPOSURES_MINI,
    wideGains: GAINS_D3_MINI
  },
  dwarf3: {
    key: "dwarf3",
    name: "DWARF 3",
    deviceId: 2,
    libraryType: "3",
    header: { majorVersion: 1, minorVersion: 7, deviceId: 2 },
    filters: [
      { key: "vis", label: "VIS \uD544\uD130", index: 0 },
      { key: "astro", label: "Astro \uD544\uD130", index: 1 },
      { key: "duo", label: "Duo-Band \uD544\uD130", index: 2 }
    ],
    namePrefix: "DWARF3_",
    pitchZenith: 172.5,
    pitchClosed: 0,
    rotationCenter: 158,
    wideAstro: true,
    fovWidthDeg: 2.93,
    fovHeightDeg: 1.65,
    exposures: BASE_EXPOSURES_D3,
    gains: GAINS_D3_MINI,
    wideExposures: WIDE_EXPOSURES_D3,
    wideGains: GAINS_D3_MINI
  },
  dwarf2: {
    key: "dwarf2",
    name: "DWARF II",
    deviceId: 1,
    libraryType: "2",
    header: { majorVersion: 1, minorVersion: 20, deviceId: 4 },
    filters: [
      { key: "vis", label: "IR-Cut (VIS)", index: 0 },
      { key: "astro", label: "IR-Pass (Astro)", index: 1 }
    ],
    namePrefix: "DWARF_",
    pitchZenith: null,
    pitchClosed: null,
    rotationCenter: null,
    wideAstro: false,
    fovWidthDeg: 3.19,
    fovHeightDeg: 1.79,
    exposures: BASE_EXPOSURES_D2,
    gains: GAINS_D2,
    wideExposures: WIDE_EXPOSURES_D2,
    wideGains: GAINS_D2
  }
};
function resolveModelFromDeviceInfo(info) {
  if (!info) return DWARF_MODELS.dwarfmini;
  const deviceId = typeof info.deviceId === "number" ? info.deviceId : Number(info.deviceId);
  for (const model of Object.values(DWARF_MODELS)) {
    if (deviceId === model.deviceId) return model;
  }
  const name = typeof info.deviceName === "string" ? info.deviceName : "";
  const ordered = Object.values(DWARF_MODELS).sort(
    (a, b) => b.namePrefix.length - a.namePrefix.length
  );
  for (const model of ordered) {
    if (name.startsWith(model.namePrefix)) return model;
  }
  return DWARF_MODELS.dwarfmini;
}
function translateDwarfError(code) {
  switch (code) {
    case 0:
      return "\uC815\uC0C1 \uC644\uB8CC";
    case -1:
      return "\uD504\uB85C\uD1A0\uCF5C \uD328\uD0B7 \uD574\uC11D \uC624\uB958 (-1)";
    case -2:
      return "SD \uCE74\uB4DC\uAC00 \uC7A5\uCC29\uB418\uC5B4 \uC788\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4 (-2)";
    case -3:
      return "\uC798\uBABB\uB41C \uD30C\uB77C\uBBF8\uD130\uAC00 \uC804\uB2EC\uB418\uC5C8\uC2B5\uB2C8\uB2E4 (-3)";
    case -4:
      return "SD \uCE74\uB4DC \uC4F0\uAE30 \uC624\uB958 (-4)";
    case -5:
      return "\uC7A5\uCE58\uAC00 \uC544\uC9C1 \uD65C\uC131\uD654\uB418\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4 (-5)";
    case -6:
      return "SD \uCE74\uB4DC \uC800\uC7A5 \uACF5\uAC04\uC774 \uAC00\uB4DD \uCC3C\uC2B5\uB2C8\uB2E4 (-6)";
    case -10501:
      return "\uB9DD\uC6D0 \uCE74\uBA54\uB77C\uAC00 \uAEBC\uC838 \uC788\uC2B5\uB2C8\uB2E4 (-10501)";
    case -10507:
    case -11501:
      return "\uB9DD\uC6D0\uACBD\uC774 \uB2E4\uB978 \uC791\uC5C5\uC744 \uC218\uD589 \uC911\uC785\uB2C8\uB2E4. \uC7A0\uC2DC \uD6C4 \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694.";
    case -11500:
      return "\uD50C\uB808\uC774\uD2B8 \uC194\uBE59(\uBCC4 \uC778\uC2DD)\uC5D0 \uC2E4\uD328\uD588\uC2B5\uB2C8\uB2E4 (-11500)";
    case -11502:
      return "\uB2E4\uD06C\uD504\uB808\uC784 \uAC8C\uC778 \uD5C8\uC6A9 \uBC94\uC704(30~150)\uB97C \uBC97\uC5B4\uB0AC\uC2B5\uB2C8\uB2E4 (-11502)";
    case -11503:
      return "\uD604\uC7AC \uB178\uCD9C\xB7\uAC8C\uC778\uC5D0 \uB9DE\uB294 \uB2E4\uD06C\uD504\uB808\uC784\uC774 \uC5C6\uC2B5\uB2C8\uB2E4 (-11503)";
    case -11504:
      return "\uCC9C\uBB38 \uCE98\uB9AC\uBE0C\uB808\uC774\uC158\uC5D0 \uC2E4\uD328\uD588\uC2B5\uB2C8\uB2E4 (-11504)";
    case -11505:
      return "GoTo \uB300\uC0C1 \uB3C4\uC785\uC5D0 \uC2E4\uD328\uD588\uC2B5\uB2C8\uB2E4 (-11505)";
    case -11511:
      return "\uBA3C\uC800 \uCE98\uB9AC\uBE0C\uB808\uC774\uC158(Calibration)\uC744 \uC644\uB8CC\uD574\uC57C \uD569\uB2C8\uB2E4 (-11511)";
    case -11512:
      return "GoTo \uC900\uBE44(\uBAA8\uD130 \uC704\uCE58 \uD655\uC778 \uBC0F \uD50C\uB808\uC774\uD2B8 \uC194\uBE59)\uC5D0 \uC2E4\uD328\uD588\uC2B5\uB2C8\uB2E4 (-11512)";
    case -11513:
      return "\uBA3C\uC800 \uB300\uC0C1\uC5D0 GoTo\uB85C \uB3C4\uC785\xB7\uCD94\uC801\uD55C \uB4A4 \uCD2C\uC601\uC744 \uC2DC\uC791\uD558\uC138\uC694 (-11513)";
    case -11515:
      return "\uCE98\uB9AC\uBE0C\uB808\uC774\uC158 \uC911 \uBCC4 \uC778\uC2DD\uC774 \uC5F0\uC18D \uC2E4\uD328\uD588\uC2B5\uB2C8\uB2E4 (-11515)";
    case -11526:
      return "\uACFC\uB2E4 \uB178\uCD9C \uACBD\uACE0\uAC00 \uAC10\uC9C0\uB418\uC5C8\uC2B5\uB2C8\uB2E4 (-11526)";
    case -11528:
      return "\uC801\uB3C4\uC758(EQ) \uBAA8\uB4DC\uAC00 \uD544\uC694\uD569\uB2C8\uB2E4 (-11528)";
    case -11529:
      return "\uC2DC\uC57C\uC5D0 \uAC10\uC9C0\uB41C \uBCC4\uC758 \uC218\uAC00 \uB108\uBB34 \uC801\uC2B5\uB2C8\uB2E4 (-11529)";
    case -11530:
      return "\uB2E4\uD06C\uD504\uB808\uC784 \uC628\uB3C4\uC640 \uD604\uC7AC \uC13C\uC11C \uC628\uB3C4\uAC00 \uB2E4\uB985\uB2C8\uB2E4 (-11530)";
    case -11531:
      return "\uD0DC\uC591 \uB610\uB294 \uB2EC\uC744 \uC778\uC2DD\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4 (-11531)";
    case -14511:
      return "\uC801\uB3C4\uC758(EQ) \uBAA8\uB4DC\uC5D0\uC11C\uB294 \uD68C\uC804\uCD95 \uB9AC\uC14B\uC774 \uC7A0\uACA8 \uC788\uC2B5\uB2C8\uB2E4 (-14511)";
    case -14518:
    case -14519:
      return `\uBAA8\uD130 \uD68C\uC804 \uD55C\uACC4 \uAC01\uB3C4\uC5D0 \uB3C4\uB2EC\uD588\uC2B5\uB2C8\uB2E4 (${code})`;
    case -14520:
      return "\uBAA8\uD130 \uC6D0\uC810 \uB9AC\uC14B\uC774 \uD544\uC694\uD569\uB2C8\uB2E4 (-14520)";
    case -15100:
      return "\uCC9C\uBB38 \uC790\uB3D9 \uCD08\uC810(Slow) \uC2E4\uD328 \u2014 \uAD6C\uB984\uC774 \uC788\uAC70\uB098 \uBCC4\uC774 \uBD80\uC871\uD569\uB2C8\uB2E4 (-15100)";
    case -15101:
      return "\uBE60\uB978 \uC790\uB3D9 \uCD08\uC810 \uC2E4\uD328 \u2014 \uBA3C\uC800 \uC815\uBC00(Slow) \uC790\uB3D9 \uCD08\uC810\uC744 1\uD68C \uC2E4\uD589\uD574 \uC8FC\uC138\uC694 (-15101)";
    case -16602:
      return "\uD604\uC7AC \uC0C1\uD0DC\uC5D0\uC11C\uB294 \uCD2C\uC601 \uBAA8\uB4DC \uC804\uD658\uC774 \uAC70\uC808\uB418\uC5C8\uC2B5\uB2C8\uB2E4 (-16602)";
    default:
      return `DWARF \uC751\uB2F5 \uC624\uB958 (\uCF54\uB4DC ${code})`;
  }
}
function encodeVarint(val) {
  let n = typeof val === "bigint" ? BigInt.asUintN(64, val) : BigInt.asUintN(64, BigInt(Math.trunc(val)));
  const bytes = [];
  while (n >= 0x80n) {
    bytes.push(Number(n & 0x7fn) | 128);
    n >>= 7n;
  }
  bytes.push(Number(n));
  return Buffer.from(bytes);
}
function fieldVarint(field, val, includeZero = false) {
  if (val === void 0) return Buffer.alloc(0);
  const bigVal = typeof val === "boolean" ? val ? 1n : 0n : typeof val === "bigint" ? val : BigInt(Math.trunc(val));
  if (!includeZero && bigVal === 0n) return Buffer.alloc(0);
  return Buffer.concat([encodeVarint(field << 3 | 0), encodeVarint(bigVal)]);
}
function fieldDouble(field, val, includeZero = false) {
  if (val === void 0 || !Number.isFinite(val)) return Buffer.alloc(0);
  if (!includeZero && val === 0) return Buffer.alloc(0);
  const buf = Buffer.alloc(8);
  buf.writeDoubleLE(val, 0);
  return Buffer.concat([encodeVarint(field << 3 | 1), buf]);
}
function fieldBytes(field, data) {
  if (!data || data.length === 0) return Buffer.alloc(0);
  return Buffer.concat([encodeVarint(field << 3 | 2), encodeVarint(data.length), data]);
}
function fieldString(field, text) {
  if (!text) return Buffer.alloc(0);
  return fieldBytes(field, Buffer.from(text, "utf-8"));
}
function decodeWireFields(buf) {
  const out = [];
  let i = 0;
  const readVarint = () => {
    let shift = 0n;
    let value = 0n;
    while (i < buf.length) {
      const b = buf[i++];
      value |= BigInt(b & 127) << shift;
      shift += 7n;
      if ((b & 128) === 0) {
        return value;
      }
      if (shift > 70n) {
        throw new Error("Malformed varint in DWARF packet");
      }
    }
    throw new Error("Truncated varint in DWARF packet");
  };
  while (i < buf.length) {
    const key = Number(readVarint());
    const field = key >>> 3;
    const wireType = key & 7;
    if (wireType === 0) {
      const raw = readVarint();
      const signed = raw >= 1n << 63n ? raw - (1n << 64n) : raw;
      out.push({ field, wireType, value: signed });
    } else if (wireType === 1) {
      if (i + 8 > buf.length) throw new Error("Truncated fixed64");
      const val = buf.readDoubleLE(i);
      i += 8;
      out.push({ field, wireType, value: val });
    } else if (wireType === 2) {
      const size = Number(readVarint());
      if (size < 0 || i + size > buf.length) throw new Error("Truncated length-delimited bytes");
      const slice = buf.subarray(i, i + size);
      i += size;
      out.push({ field, wireType, value: slice });
    } else if (wireType === 5) {
      if (i + 4 > buf.length) throw new Error("Truncated fixed32");
      const val = buf.readFloatLE(i);
      i += 4;
      out.push({ field, wireType, value: val });
    } else {
      throw new Error(`Unsupported wire type ${wireType}`);
    }
  }
  return out;
}
function toInt(val, fallback = 0) {
  if (typeof val === "bigint") return Number(val);
  if (typeof val === "number") return Math.trunc(val);
  return fallback;
}
function toNumber(val, fallback = 0) {
  if (typeof val === "number") return val;
  if (typeof val === "bigint") return Number(val);
  return fallback;
}
function toStr(val) {
  if (Buffer.isBuffer(val)) return val.toString("utf-8");
  return "";
}
function toBuf(val) {
  return Buffer.isBuffer(val) ? val : null;
}
function fieldMap(fields) {
  const map = /* @__PURE__ */ new Map();
  for (const f of fields) {
    map.set(f.field, f.value);
  }
  return map;
}
function encodeWsPacket(opts) {
  return Buffer.concat([
    fieldVarint(1, opts.majorVersion),
    fieldVarint(2, opts.minorVersion),
    fieldVarint(3, opts.deviceId),
    fieldVarint(4, opts.moduleId),
    fieldVarint(5, opts.cmd),
    fieldVarint(6, opts.type ?? MESSAGE_TYPE.REQUEST),
    fieldBytes(7, opts.data),
    fieldString(8, opts.clientId)
  ]);
}
function decodeWsPacket(buf) {
  const map = fieldMap(decodeWireFields(buf));
  return {
    majorVersion: toInt(map.get(1), 0),
    minorVersion: toInt(map.get(2), 0),
    deviceId: toInt(map.get(3), 0),
    moduleId: toInt(map.get(4), 0),
    cmd: toInt(map.get(5), 0),
    type: toInt(map.get(6), 0),
    data: toBuf(map.get(7)) ?? Buffer.alloc(0),
    clientId: toStr(map.get(8))
  };
}
function encodeReqSetTime(timestampSec, timezoneOffsetHours) {
  return Buffer.concat([
    fieldVarint(1, Math.trunc(timestampSec)),
    fieldDouble(2, timezoneOffsetHours)
  ]);
}
function encodeReqSetTimezone(timezone) {
  return fieldString(1, timezone);
}
function encodeReqSetLocation(latitude, longitude, altitude = 0) {
  return Buffer.concat([
    fieldDouble(1, latitude),
    fieldDouble(2, longitude),
    fieldDouble(3, altitude)
  ]);
}
function encodeReqSwitchShootingMode(mode) {
  return fieldVarint(1, mode);
}
function encodeReqEnterCamera(encodeType = 1) {
  const clientParams = fieldVarint(1, encodeType, true);
  return fieldBytes(3, clientParams);
}
function encodeReqOpenCamera(binning = false, rtspEncodeType = 1) {
  return Buffer.concat([
    fieldVarint(1, binning ? 1 : 0, true),
    fieldVarint(2, rtspEncodeType, true)
  ]);
}
function encodeReqSingleInt(value) {
  return fieldVarint(1, value, true);
}
function encodeReqSwitchShootingTech(tech) {
  return fieldVarint(1, tech);
}
function encodeReqAstroAutoFocus(mode) {
  return fieldVarint(1, mode);
}
function encodeReqManualSingleStepFocus(direction) {
  return fieldVarint(1, direction, true);
}
function encodeReqGotoDso(raHours, decDeg, targetName, gotoOnly = false) {
  return Buffer.concat([
    fieldDouble(1, raHours),
    fieldDouble(2, decDeg),
    fieldString(3, targetName),
    fieldVarint(4, gotoOnly)
  ]);
}
function encodeReqGotoSolarSystem(index, lon, lat, targetName, forceStart = false) {
  return Buffer.concat([
    fieldVarint(1, index),
    fieldDouble(2, lon),
    fieldDouble(3, lat),
    fieldString(4, targetName),
    fieldVarint(5, forceStart)
  ]);
}
function encodeReqSetExposureOrGain(paramId, value, mode = 1) {
  return Buffer.concat([
    fieldVarint(1, paramId),
    fieldVarint(2, mode),
    fieldVarint(3, value)
  ]);
}
function encodeReqSetGeneralIntParam(paramId, value) {
  return Buffer.concat([
    fieldVarint(1, paramId),
    fieldVarint(2, value)
  ]);
}
function encodeReqCaptureRawLiveStacking(irIndex, forceStart = true) {
  return Buffer.concat([
    fieldVarint(1, irIndex),
    fieldVarint(2, forceStart)
  ]);
}
function encodeReqCaptureDarkFrameWithParam(expIndex, gainIndex, binIndex, capSize) {
  return Buffer.concat([
    fieldVarint(1, expIndex),
    fieldVarint(2, gainIndex),
    fieldVarint(3, binIndex),
    fieldVarint(4, capSize)
  ]);
}
function encodeReqMotorGetPosition(motorId) {
  return fieldVarint(1, motorId);
}
function encodeReqMotorReset(motorId, direction = false) {
  return Buffer.concat([
    fieldVarint(1, motorId),
    fieldVarint(2, direction)
  ]);
}
function encodeReqMotorRunTo(motorId, endPosition, speed = 30, speedRamping = 500, resolutionLevel = 0) {
  return Buffer.concat([
    fieldVarint(1, motorId),
    fieldDouble(2, endPosition),
    fieldDouble(3, speed),
    fieldVarint(4, speedRamping),
    fieldVarint(5, resolutionLevel)
  ]);
}
function encodeReqMotorStop(motorId) {
  return fieldVarint(1, motorId);
}
function encodeReqMotorServiceJoystick(angleDeg, length) {
  return Buffer.concat([
    fieldDouble(1, angleDeg),
    fieldDouble(2, length)
  ]);
}

// server/dwarfClient.ts
var DwarfValidationError = class extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
};
var DwarfCommandError = class extends Error {
  constructor(message, code, statusCode = 502) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
};
function isPrivateOrLoopbackIpv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0 || ip === "169.254.169.254") return false;
  if (a === 127) return true;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 169 && b === 254) return true;
  return false;
}
function validateDwarfHost(rawHost) {
  if (typeof rawHost !== "string") {
    throw new DwarfValidationError("\uB9DD\uC6D0\uACBD IP \uB610\uB294 \uD638\uC2A4\uD2B8 \uC8FC\uC18C\uB97C \uC785\uB825\uD574 \uC8FC\uC138\uC694.");
  }
  const host = rawHost.trim();
  if (!host || host.length > 128) {
    throw new DwarfValidationError("\uC62C\uBC14\uB978 \uB9DD\uC6D0\uACBD IP \uC8FC\uC18C(\uC608: 192.168.88.1)\uB97C \uC785\uB825\uD574 \uC8FC\uC138\uC694.");
  }
  if (/[:/?#@\s\\]/.test(host)) {
    throw new DwarfValidationError("\uD3EC\uD2B8\uB098 \uACBD\uB85C \uC5C6\uC774 \uC21C\uC218 IP \uC8FC\uC18C \uB610\uB294 .local \uD638\uC2A4\uD2B8\uBA85\uB9CC \uC785\uB825\uD574 \uC8FC\uC138\uC694.");
  }
  if (host.toLowerCase() === "localhost") {
    return "localhost";
  }
  if (net.isIPv4(host)) {
    if (!isPrivateOrLoopbackIpv4(host)) {
      throw new DwarfValidationError(
        "\uBCF4\uC548\uC0C1 \uB85C\uCEEC \uB124\uD2B8\uC6CC\uD06C(192.168.x.x, 10.x.x.x, 172.16-31.x.x) \uB610\uB294 \uB85C\uCEEC \uD14C\uC2A4\uD2B8 \uC8FC\uC18C\uB9CC \uC5F0\uACB0\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4."
      );
    }
    return host;
  }
  if (/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.local$/i.test(host)) {
    return host;
  }
  throw new DwarfValidationError(
    "\uC720\uD6A8\uD55C \uB85C\uCEEC IPv4 \uC8FC\uC18C(\uC608: 192.168.88.1) \uB610\uB294 .local \uD638\uC2A4\uD2B8\uBA85\uC744 \uC785\uB825\uD574 \uC8FC\uC138\uC694."
  );
}
var API_PORT = 8082;
var WS_PORT = 9900;
var STREAM_PORT = 8092;
var CLOSE_DEVICE_OCCUPIED = 4409;
var MAX_LOGS = 60;
var DEG2RAD = Math.PI / 180;
var RAD2DEG = 180 / Math.PI;
function getLstDeg(timestampMs, lonDeg) {
  const jd = timestampMs / 864e5 + 24405875e-1;
  const d = jd - 2451545;
  const gmst = 280.46061837 + 360.98564736629 * d;
  return ((gmst + lonDeg) % 360 + 360) % 360;
}
function horizontalToEquatorialHours(altDeg, azDeg, lstDeg, latDeg) {
  const altRad = altDeg * DEG2RAD;
  const azRad = azDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;
  const sinDec = Math.sin(altRad) * Math.sin(latRad) + Math.cos(altRad) * Math.cos(latRad) * Math.cos(azRad);
  const decRad = Math.asin(Math.max(-1, Math.min(1, sinDec)));
  const y = -Math.sin(azRad) * Math.cos(altRad);
  const x = Math.sin(altRad) * Math.cos(latRad) - Math.cos(altRad) * Math.sin(latRad) * Math.cos(azRad);
  const haDeg = Math.atan2(y, x) * RAD2DEG;
  const raDeg = ((lstDeg - haDeg) % 360 + 360) % 360;
  return {
    raHours: raDeg / 15,
    decDeg: decRad * RAD2DEG
  };
}
function equatorialHoursToHorizontal(raHours, decDeg, lstDeg, latDeg) {
  const raDeg = raHours * 15;
  const haRad = (lstDeg - raDeg) * DEG2RAD;
  const decRad = decDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;
  const sinAlt = Math.sin(decRad) * Math.sin(latRad) + Math.cos(decRad) * Math.cos(latRad) * Math.cos(haRad);
  const altRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const y = -Math.sin(haRad) * Math.cos(decRad);
  const x = Math.sin(decRad) * Math.cos(latRad) - Math.cos(decRad) * Math.sin(latRad) * Math.cos(haRad);
  return {
    altDeg: altRad * RAD2DEG,
    azDeg: (Math.atan2(y, x) * RAD2DEG + 360) % 360
  };
}
function slerpEquatorialHours(ra1Hours, dec1Deg, ra2Hours, dec2Deg, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const a1 = ra1Hours * 15 * DEG2RAD;
  const d1 = dec1Deg * DEG2RAD;
  const a2 = ra2Hours * 15 * DEG2RAD;
  const d2 = dec2Deg * DEG2RAD;
  const v1 = [Math.cos(d1) * Math.cos(a1), Math.cos(d1) * Math.sin(a1), Math.sin(d1)];
  const v2 = [Math.cos(d2) * Math.cos(a2), Math.cos(d2) * Math.sin(a2), Math.sin(d2)];
  const dot = Math.max(-1, Math.min(1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]));
  const omega = Math.acos(dot);
  let x;
  let y;
  let z;
  if (omega > 1e-4) {
    const sinO = Math.sin(omega);
    const w1 = Math.sin((1 - clamped) * omega) / sinO;
    const w2 = Math.sin(clamped * omega) / sinO;
    x = w1 * v1[0] + w2 * v2[0];
    y = w1 * v1[1] + w2 * v2[1];
    z = w1 * v1[2] + w2 * v2[2];
  } else {
    x = v1[0] * (1 - clamped) + v2[0] * clamped;
    y = v1[1] * (1 - clamped) + v2[1] * clamped;
    z = v1[2] * (1 - clamped) + v2[2] * clamped;
  }
  const len = Math.hypot(x, y, z) || 1;
  const raDeg = (Math.atan2(y / len, x / len) * RAD2DEG + 360) % 360;
  const decDeg = Math.asin(Math.max(-1, Math.min(1, z / len))) * RAD2DEG;
  return { raHours: raDeg / 15, decDeg };
}
function pitchToAltitudeDeg(pitchDeg) {
  if (pitchDeg <= 90) return Math.max(-5, Math.min(89.5, pitchDeg));
  if (pitchDeg <= 180) return Math.max(-5, Math.min(89.5, 180 - pitchDeg));
  return 45;
}
var DwarfScopeManager = class extends EventEmitter {
  constructor() {
    super(...arguments);
    this.ws = null;
    this.pendingWs = null;
    this.disconnectRequested = false;
    this.pingTimer = null;
    this.joystickTimer = null;
    this.joystickStreamTimer = null;
    this.activeJoystickVector = null;
    this.focusStreamWatchdog = null;
    this.activeFocusDirection = null;
    this.focusCancelToken = 0;
    this.focusOpPromise = null;
    this.cameraOpenInFlight = /* @__PURE__ */ new Map();
    this.lastConnectParams = null;
    this.pendingInitTeleParams = null;
    this.pendingInitWideParams = null;
    this.simMode = false;
    this.simTelemetryTimer = null;
    this.simTimers = /* @__PURE__ */ new Set();
    this.simCaptureTimer = null;
    this.simDarkTimer = null;
    this.simGotoTimer = null;
    this.realGotoTimer = null;
    this.realGotoStartedAt = 0;
    this.realMotorPollCounter = 0;
    this.observerLat = 37.5665;
    this.observerLon = 126.978;
    this.clientId = crypto.randomUUID();
    this.model = DWARF_MODELS.dwarfmini;
    this.waiters = /* @__PURE__ */ new Set();
    this.logSeq = 1;
    this.state = this.createInitialSnapshot();
  }
  createInitialSnapshot() {
    const def = DWARF_MODELS.dwarfmini;
    return {
      connectionState: "disconnected",
      isSimulated: false,
      host: null,
      deviceName: null,
      deviceId: null,
      modelKey: null,
      modelName: null,
      filters: def.filters,
      exposures: def.exposures,
      gains: def.gains,
      wideExposures: def.wideExposures,
      wideGains: def.wideGains,
      wideAstro: def.wideAstro,
      fovWidthDeg: def.fovWidthDeg,
      fovHeightDeg: def.fovHeightDeg,
      batteryPct: null,
      chargingState: null,
      temperatureC: null,
      cmosTempTeleC: null,
      cmosTempWideC: null,
      sdAvailableMb: null,
      sdTotalMb: null,
      storageSource: "unknown",
      bodyMode: "unknown",
      shootingMode: null,
      activeMode: "deep_sky",
      generalSubMode: "photo",
      isRecording: false,
      isBursting: false,
      isTimelapsing: false,
      starTrailDurationMin: 120,
      timelapseIntervalSec: 5,
      timelapseCount: 100,
      rotationDeg: null,
      pitchDeg: null,
      rotationLocked: false,
      rotationErrorCode: null,
      pitchErrorCode: null,
      focusPosition: null,
      focusMoving: false,
      motorBusy: false,
      pointingRaHours: null,
      pointingDecDeg: null,
      pointingSource: "unknown",
      gotoStartRaHours: null,
      gotoStartDecDeg: null,
      gotoTargetRaHours: null,
      gotoTargetDecDeg: null,
      gotoProgress: null,
      calibrationState: 0,
      calibrationAzi: null,
      calibrationAlt: null,
      autofocusState: 0,
      gotoState: 0,
      trackingState: 0,
      captureState: 0,
      darkCaptureState: 0,
      darkProgressPct: null,
      darkRemainingSec: null,
      activeTargetName: null,
      stackedCount: 0,
      currentFrameCount: 0,
      totalFrameCount: 0,
      lastCaptureParams: null,
      lastWideCaptureParams: null,
      darkFramesTele: [],
      darkFramesWide: [],
      preparedAt: null,
      lastPacketAt: null,
      lastError: null,
      logs: []
    };
  }
  getSnapshot() {
    return {
      ...this.state,
      logs: [...this.state.logs],
      darkFramesTele: [...this.state.darkFramesTele],
      darkFramesWide: [...this.state.darkFramesWide]
    };
  }
  pushLog(level, message) {
    const entry = {
      id: this.logSeq++,
      ts: Date.now(),
      level,
      message
    };
    this.state.logs = [entry, ...this.state.logs].slice(0, MAX_LOGS);
    this.emitStatus();
  }
  emitStatus() {
    this.emit("status", this.getSnapshot());
  }
  normalizeStorageMb(raw, keyHint = "") {
    const num = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
    if (!Number.isFinite(num) || num <= 0) return null;
    if (num > 5e9) return Math.round(num / (1024 * 1024));
    if (num > 5e5) return Math.round(num / 1024);
    if (/gb/i.test(keyHint) && num <= 2048) return Math.round(num * 1024);
    return Math.round(num);
  }
  applyStorageFromInfoObject(info) {
    if (!info) return false;
    const flatCandidates = { ...info };
    for (const nestedKey of ["sdCardInfo", "sdcardInfo", "storage", "storageInfo", "emmcInfo"]) {
      const nested = info[nestedKey];
      if (nested && typeof nested === "object") {
        Object.assign(flatCandidates, nested);
      }
    }
    const availKeys = [
      "sdAvailableMb",
      "availableSize",
      "availableSpace",
      "sdAvailableSize",
      "sdAvailable",
      "freeSize",
      "freeSpace",
      "emmcAvailable",
      "emmcFree",
      "availSize"
    ];
    const totalKeys = [
      "sdTotalMb",
      "totalSize",
      "totalSpace",
      "sdTotalSize",
      "sdTotal",
      "capacity",
      "emmcTotal"
    ];
    let availMb = null;
    let totalMb = null;
    for (const k of availKeys) {
      if (k in flatCandidates) {
        const v = this.normalizeStorageMb(flatCandidates[k], k);
        if (v !== null) {
          availMb = v;
          break;
        }
      }
    }
    for (const k of totalKeys) {
      if (k in flatCandidates) {
        const v = this.normalizeStorageMb(flatCandidates[k], k);
        if (v !== null) {
          totalMb = v;
          break;
        }
      }
    }
    if (totalMb !== null && totalMb > 0) {
      this.state.sdTotalMb = totalMb;
      this.state.sdAvailableMb = availMb ?? this.state.sdAvailableMb;
      this.state.storageSource = "deviceInfo";
      return true;
    }
    return false;
  }
  async fetchDeviceInfo(host) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const resp = await fetch(`http://${host}:${API_PORT}/deviceInfo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal: controller.signal
      });
      if (!resp.ok) return null;
      const json = await resp.json();
      return json?.data ?? null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  async fetchSdCardHttpInfo(host) {
    for (const endpoint of ["/sdCardInfo", "/getSdCardInfo", "/getStorageInfo"]) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      try {
        const resp = await fetch(`http://${host}:${API_PORT}${endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          signal: controller.signal
        });
        if (!resp.ok) continue;
        const json = await resp.json();
        const candidate = json?.data && typeof json.data === "object" ? json.data : json;
        if (this.applyStorageFromInfoObject(candidate)) {
          this.emitStatus();
          return;
        }
      } catch {
      } finally {
        clearTimeout(timer);
      }
    }
  }
  scheduleSimTimer(fn, delayMs) {
    const t = setTimeout(() => {
      this.simTimers.delete(t);
      if (this.simMode && this.state.connectionState === "connected") {
        fn();
      }
    }, delayMs);
    this.simTimers.add(t);
    return t;
  }
  clearSimTimers() {
    if (this.simTelemetryTimer) {
      clearInterval(this.simTelemetryTimer);
      this.simTelemetryTimer = null;
    }
    if (this.simCaptureTimer) {
      clearInterval(this.simCaptureTimer);
      this.simCaptureTimer = null;
    }
    if (this.simDarkTimer) {
      clearInterval(this.simDarkTimer);
      this.simDarkTimer = null;
    }
    if (this.simGotoTimer) {
      clearInterval(this.simGotoTimer);
      this.simGotoTimer = null;
    }
    if (this.realGotoTimer) {
      clearInterval(this.realGotoTimer);
      this.realGotoTimer = null;
    }
    for (const t of this.simTimers) {
      clearTimeout(t);
    }
    this.simTimers.clear();
  }
  stopGotoTimers() {
    if (this.simGotoTimer) {
      clearInterval(this.simGotoTimer);
      this.simGotoTimer = null;
    }
    if (this.realGotoTimer) {
      clearInterval(this.realGotoTimer);
      this.realGotoTimer = null;
    }
  }
  syncPointingFromMotorOrFallback(sourceHint) {
    if (this.state.gotoState === 1 || this.state.gotoState === 4) return;
    if (this.state.rotationDeg !== null && this.state.pitchDeg !== null) {
      const lst = getLstDeg(Date.now(), this.observerLon);
      const alt = pitchToAltitudeDeg(this.state.pitchDeg);
      const eq = horizontalToEquatorialHours(alt, this.state.rotationDeg, lst, this.observerLat);
      this.state.pointingRaHours = Number(eq.raHours.toFixed(5));
      this.state.pointingDecDeg = Number(eq.decDeg.toFixed(4));
      this.state.pointingSource = sourceHint ?? (this.simMode ? "sim" : "motor");
    } else if (this.state.pointingRaHours === null || this.state.pointingDecDeg === null) {
      const lst = getLstDeg(Date.now(), this.observerLon);
      const alt = this.state.pitchDeg !== null ? pitchToAltitudeDeg(this.state.pitchDeg) : 45;
      const eq = horizontalToEquatorialHours(alt, 180, lst, this.observerLat);
      this.state.pointingRaHours = Number(eq.raHours.toFixed(5));
      this.state.pointingDecDeg = Number(eq.decDeg.toFixed(4));
      this.state.pointingSource = "fallback";
    }
  }
  resolveTeleParamsForModel(override) {
    const reqExp = override?.exposure ? String(override.exposure).trim() : "";
    const expOpt = this.model.exposures.find((e) => e.name === reqExp) ?? this.model.exposures.find((e) => e.name === "1") ?? this.model.exposures[0];
    const expMode = override?.expMode === "auto" ? "auto" : "manual";
    const reqGain = typeof override?.gain === "number" && Number.isFinite(override.gain) ? override.gain : 80;
    const gainOpt = this.model.gains.find((g) => g.value === reqGain) ?? this.model.gains.reduce(
      (best, cur) => Math.abs(cur.value - reqGain) < Math.abs(best.value - reqGain) ? cur : best
    );
    const filterOpt = this.model.filters.find((f) => f.key === override?.filterKey) ?? this.model.filters.find((f) => f.key === "astro") ?? this.model.filters[0];
    const rawCount = typeof override?.stackCount === "number" && Number.isFinite(override.stackCount) ? Math.trunc(override.stackCount) : 100;
    const stackCount = Math.max(1, Math.min(999, rawCount));
    return {
      exposure: expOpt.name,
      expMode,
      gain: gainOpt.value,
      filterKey: filterOpt.key,
      stackCount
    };
  }
  resolveWideParamsForModel(override) {
    const reqExp = override?.exposure ? String(override.exposure).trim() : "";
    const expOpt = this.model.wideExposures.find((e) => e.name === reqExp) ?? this.model.wideExposures.find((e) => e.name === "1/30") ?? this.model.wideExposures.find((e) => e.name === "1") ?? this.model.wideExposures[0];
    const expMode = override?.expMode === "auto" ? "auto" : "manual";
    const reqGain = typeof override?.gain === "number" && Number.isFinite(override.gain) ? override.gain : 120;
    const gainOpt = this.model.wideGains.find((g) => g.value === reqGain) ?? this.model.wideGains.reduce(
      (best, cur) => Math.abs(cur.value - reqGain) < Math.abs(best.value - reqGain) ? cur : best
    );
    const rawCount = typeof override?.stackCount === "number" && Number.isFinite(override.stackCount) ? Math.trunc(override.stackCount) : 10;
    const stackCount = Math.max(1, Math.min(999, rawCount));
    return {
      exposure: expOpt.name,
      expMode,
      gain: gainOpt.value,
      stackCount
    };
  }
  async connect(rawHost, modelOverride, options) {
    if (typeof options?.lat === "number" && Number.isFinite(options.lat)) {
      this.observerLat = Math.max(-90, Math.min(90, options.lat));
    }
    if (typeof options?.lon === "number" && Number.isFinite(options.lon)) {
      this.observerLon = Math.max(-180, Math.min(180, options.lon));
    }
    const trimmedRaw = typeof rawHost === "string" ? rawHost.trim() : "";
    const wantsSim = Boolean(options?.simulate) || trimmedRaw.toLowerCase() === "sim" || trimmedRaw.toLowerCase() === "__sim__";
    this.pendingInitTeleParams = options?.teleParams ?? null;
    this.pendingInitWideParams = options?.wideParams ?? null;
    this.lastConnectParams = {
      host: wantsSim ? "sim" : trimmedRaw,
      modelOverride,
      simulate: wantsSim,
      lat: this.observerLat,
      lon: this.observerLon,
      fallbackRaHours: options?.fallbackRaHours,
      fallbackDecDeg: options?.fallbackDecDeg,
      teleParams: options?.teleParams,
      wideParams: options?.wideParams
    };
    if (wantsSim) {
      await this.disconnect(false, true);
      this.simMode = true;
      this.model = DWARF_MODELS[modelOverride ?? "dwarfmini"];
      const initTele = this.resolveTeleParamsForModel(options?.teleParams);
      const initWide = this.resolveWideParamsForModel(options?.wideParams);
      const simHost = `SIM-${this.model.key.toUpperCase()}`;
      const initRot = 180;
      const initPitch = 45;
      const lst = getLstDeg(Date.now(), this.observerLon);
      const initEq = horizontalToEquatorialHours(initPitch, initRot, lst, this.observerLat);
      this.state = {
        ...this.createInitialSnapshot(),
        connectionState: "connected",
        isSimulated: true,
        host: simHost,
        deviceName: `${this.model.name} (\uC2DC\uBBAC\uB808\uC774\uC158)`,
        deviceId: this.model.deviceId,
        modelKey: this.model.key,
        modelName: this.model.name,
        filters: this.model.filters,
        exposures: this.model.exposures,
        gains: this.model.gains,
        wideExposures: this.model.wideExposures,
        wideGains: this.model.wideGains,
        wideAstro: this.model.wideAstro,
        fovWidthDeg: this.model.fovWidthDeg,
        fovHeightDeg: this.model.fovHeightDeg,
        batteryPct: 88,
        chargingState: 0,
        temperatureC: 24,
        cmosTempTeleC: 25,
        cmosTempWideC: 23,
        sdAvailableMb: 48200,
        sdTotalMb: 59400,
        storageSource: "sim",
        bodyMode: "azi",
        shootingMode: 0,
        rotationDeg: initRot,
        pitchDeg: initPitch,
        rotationLocked: false,
        focusPosition: 625,
        pointingRaHours: Number(initEq.raHours.toFixed(5)),
        pointingDecDeg: Number(initEq.decDeg.toFixed(4)),
        pointingSource: "sim",
        lastCaptureParams: {
          exposureName: initTele.exposure,
          expMode: initTele.expMode,
          gain: initTele.gain,
          filterKey: initTele.filterKey,
          stackCount: initTele.stackCount
        },
        lastWideCaptureParams: {
          exposureName: initWide.exposure,
          expMode: initWide.expMode,
          gain: initWide.gain,
          stackCount: initWide.stackCount
        },
        totalFrameCount: initTele.stackCount,
        darkFramesTele: [
          { exp: "15", gain: "60", bin: "1x1", tempC: 24 },
          { exp: "30", gain: "80", bin: "1x1", tempC: 24 },
          { exp: "60", gain: "80", bin: "1x1", tempC: 25 }
        ],
        lastPacketAt: Date.now()
      };
      this.simTelemetryTimer = setInterval(() => {
        if (!this.simMode || this.state.connectionState !== "connected") return;
        this.state.lastPacketAt = Date.now();
        this.emitStatus();
      }, 4e3);
      this.pushLog(
        "ok",
        `${this.model.name} \uC2DC\uBBAC\uB808\uC774\uC158 \uC5F0\uACB0 \uC644\uB8CC \u2014 \uB9DD\uC6D0(${initTele.exposure}s G${initTele.gain}) \xB7 \uAD11\uAC01(${initWide.exposure}s G${initWide.gain}) \uC790\uB3D9 \uC801\uC6A9`
      );
      return this.getSnapshot();
    }
    const host = validateDwarfHost(rawHost);
    this.lastConnectParams = {
      host,
      modelOverride,
      simulate: false,
      lat: this.observerLat,
      lon: this.observerLon,
      fallbackRaHours: options?.fallbackRaHours,
      fallbackDecDeg: options?.fallbackDecDeg,
      teleParams: options?.teleParams,
      wideParams: options?.wideParams
    };
    await this.disconnect(false, true);
    this.simMode = false;
    this.state = {
      ...this.createInitialSnapshot(),
      connectionState: "connecting",
      isSimulated: false,
      host,
      lastError: null
    };
    this.clientId = crypto.randomUUID();
    this.pushLog("info", `${host} \uB9DD\uC6D0\uACBD \uD0D0\uC0C9 \uBC0F \uC5F0\uACB0 \uC911...`);
    const info = await this.fetchDeviceInfo(host);
    if (modelOverride && DWARF_MODELS[modelOverride]) {
      this.model = DWARF_MODELS[modelOverride];
    } else if (info) {
      this.model = resolveModelFromDeviceInfo(info);
    } else {
      this.model = DWARF_MODELS.dwarfmini;
    }
    this.state.deviceName = typeof info?.deviceName === "string" && info.deviceName ? info.deviceName : this.model.name;
    this.state.deviceId = typeof info?.deviceId === "number" ? info.deviceId : this.model.deviceId;
    this.state.modelKey = this.model.key;
    this.state.modelName = this.model.name;
    this.state.filters = this.model.filters;
    this.state.exposures = this.model.exposures;
    this.state.gains = this.model.gains;
    this.state.wideExposures = this.model.wideExposures;
    this.state.wideGains = this.model.wideGains;
    this.state.wideAstro = this.model.wideAstro;
    this.state.fovWidthDeg = this.model.fovWidthDeg;
    this.state.fovHeightDeg = this.model.fovHeightDeg;
    if (typeof options?.fallbackRaHours === "number" && Number.isFinite(options.fallbackRaHours) && typeof options?.fallbackDecDeg === "number" && Number.isFinite(options.fallbackDecDeg)) {
      this.state.pointingRaHours = (options.fallbackRaHours % 24 + 24) % 24;
      this.state.pointingDecDeg = Math.max(-89.9, Math.min(89.9, options.fallbackDecDeg));
      this.state.pointingSource = "fallback";
    } else {
      this.syncPointingFromMotorOrFallback("fallback");
    }
    if (info) {
      this.applyStorageFromInfoObject(info);
    }
    if (info) {
      this.pushLog("info", `\uBAA8\uB378 \uD655\uC778: ${this.model.name} (${this.state.deviceName})`);
    } else {
      this.pushLog(
        "warn",
        `HTTP :8082 /deviceInfo \uC751\uB2F5 \uC5C6\uC74C \u2014 ${this.model.name} \uD504\uB85C\uD30C\uC77C\uB85C WebSocket \uC5F0\uACB0 \uC2DC\uB3C4`
      );
    }
    this.disconnectRequested = false;
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://${host}:${WS_PORT}/`, {
        handshakeTimeout: 5e3,
        perMessageDeflate: false
      });
      this.pendingWs = ws;
      let settled = false;
      const failConnect = (msg, connState = "error") => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        if (this.pendingWs === ws) this.pendingWs = null;
        this.cleanupSocketOnly(true);
        this.state.connectionState = connState;
        this.state.lastError = msg;
        this.pushLog("error", msg);
        reject(new DwarfCommandError(msg, connState === "occupied" ? CLOSE_DEVICE_OCCUPIED : void 0, 502));
      };
      const connectTimer = setTimeout(() => {
        try {
          ws.terminate();
        } catch {
        }
        failConnect(
          `${host}:${WS_PORT} WebSocket \uC5F0\uACB0 \uC2DC\uAC04\uC774 \uCD08\uACFC\uB418\uC5C8\uC2B5\uB2C8\uB2E4. \uAC19\uC740 Wi-Fi \uB124\uD2B8\uC6CC\uD06C\uC640 \uB9DD\uC6D0\uACBD \uC804\uC6D0\uC744 \uD655\uC778\uD574 \uC8FC\uC138\uC694.`
        );
      }, 6e3);
      ws.on("open", () => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        if (this.pendingWs === ws) this.pendingWs = null;
        if (this.disconnectRequested) {
          try {
            ws.close(1e3, "cancelled");
          } catch {
            ws.terminate();
          }
          reject(new DwarfCommandError("\uC5F0\uACB0 \uC2DC\uB3C4 \uC911 \uC5F0\uACB0 \uD574\uC81C\uAC00 \uC694\uCCAD\uB418\uC5C8\uC2B5\uB2C8\uB2E4.", void 0, 499));
          return;
        }
        this.ws = ws;
        this.state.connectionState = "connected";
        this.state.lastError = null;
        this.state.lastPacketAt = Date.now();
        this.startPingLoop();
        this.pushLog("ok", `${this.model.name} WebSocket \uC81C\uC5B4 \uC5F0\uACB0 \uC644\uB8CC (${host})`);
        resolve();
        void this.refreshInitialTelemetry();
        if (this.state.sdTotalMb === null) {
          void this.fetchSdCardHttpInfo(host);
        }
      });
      ws.on("message", (data, isBinary) => {
        if (!isBinary) return;
        const buf = Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data);
        this.handleIncomingPacket(buf);
      });
      ws.on("close", (code) => {
        const wasConnected = this.state.connectionState === "connected" && this.ws === ws;
        if (this.pendingWs === ws) this.pendingWs = null;
        if (this.ws === ws) {
          this.cleanupSocketOnly(false);
        }
        if (!settled) {
          if (this.disconnectRequested) {
            settled = true;
            clearTimeout(connectTimer);
            reject(new DwarfCommandError("\uC5F0\uACB0 \uC2DC\uB3C4\uAC00 \uCDE8\uC18C\uB418\uC5C8\uC2B5\uB2C8\uB2E4.", void 0, 499));
            return;
          }
          if (code === CLOSE_DEVICE_OCCUPIED) {
            failConnect(
              "DWARFLAB \uBAA8\uBC14\uC77C \uC571 \uB4F1 \uB2E4\uB978 \uAE30\uAE30\uAC00 \uC774\uBBF8 \uB9DD\uC6D0\uACBD \uC81C\uC5B4\uAD8C\uC744 \uC810\uC720 \uC911\uC785\uB2C8\uB2E4 (4409). \uC571\uC744 \uB2EB\uACE0 \uB2E4\uC2DC \uC5F0\uACB0\uD574 \uC8FC\uC138\uC694.",
              "occupied"
            );
          } else {
            failConnect(`\uB9DD\uC6D0\uACBD \uC5F0\uACB0\uC774 \uAC70\uBD80\uB418\uAC70\uB098 \uC885\uB8CC\uB418\uC5C8\uC2B5\uB2C8\uB2E4 (\uCF54\uB4DC ${code}).`);
          }
          return;
        }
        if (this.disconnectRequested) {
          return;
        }
        this.emit("abortStreams");
        if (code === CLOSE_DEVICE_OCCUPIED) {
          const msg = "\uB2E4\uB978 \uD074\uB77C\uC774\uC5B8\uD2B8(DWARFLAB \uC571 \uB4F1)\uAC00 \uC81C\uC5B4\uAD8C\uC744 \uAC00\uC838\uAC00 \uC5F0\uACB0\uC774 \uD574\uC81C\uB418\uC5C8\uC2B5\uB2C8\uB2E4 (4409).";
          this.state.connectionState = "occupied";
          this.state.lastError = msg;
          this.state.focusMoving = false;
          this.state.motorBusy = false;
          this.pushLog("error", msg);
        } else if (wasConnected) {
          const msg = `\uB9DD\uC6D0\uACBD\uACFC WebSocket \uC5F0\uACB0\uC774 \uC885\uB8CC\uB418\uC5C8\uC2B5\uB2C8\uB2E4 (\uCF54\uB4DC ${code}).`;
          this.state.connectionState = "disconnected";
          this.state.lastError = msg;
          this.state.focusMoving = false;
          this.state.motorBusy = false;
          this.pushLog("warn", msg);
        }
      });
      ws.on("error", (err) => {
        if (!settled) {
          const msg = err.message.includes("ECONNREFUSED") ? `${host}:${WS_PORT} \uC5F0\uACB0\uC774 \uAC70\uBD80\uB418\uC5C8\uC2B5\uB2C8\uB2E4. \uB9DD\uC6D0\uACBD \uC804\uC6D0\xB7Wi-Fi \uB610\uB294 \uC2DC\uBBAC\uB808\uC774\uD130\uB97C \uD655\uC778\uD574 \uC8FC\uC138\uC694.` : err.message.includes("EHOSTUNREACH") || err.message.includes("ENETUNREACH") ? `${host} \uB124\uD2B8\uC6CC\uD06C \uACBD\uB85C\uC5D0 \uB3C4\uB2EC\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4. PC/\uB2E8\uB9D0\uC774 \uB9DD\uC6D0\uACBD\uACFC \uAC19\uC740 Wi-Fi\uC5D0 \uC5F0\uACB0\uB418\uC5B4 \uC788\uB294\uC9C0 \uD655\uC778\uD574 \uC8FC\uC138\uC694.` : `\uB9DD\uC6D0\uACBD \uC5F0\uACB0 \uC2E4\uD328: ${err.message}`;
          failConnect(msg);
          return;
        }
        if (this.disconnectRequested) return;
        this.state.lastError = err.message;
        this.pushLog("error", `WebSocket \uC624\uB958: ${err.message}`);
      });
    });
    return this.getSnapshot();
  }
  delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  async closeSocketGracefully(sock, forceTerminate = false) {
    if (sock.readyState === WebSocket.CLOSED) {
      sock.removeAllListeners();
      return;
    }
    if (sock.readyState === WebSocket.CONNECTING) {
      try {
        sock.removeAllListeners();
        sock.on("error", () => void 0);
        sock.terminate();
      } catch {
      }
      await this.delay(80);
      sock.removeAllListeners();
      return;
    }
    sock.removeAllListeners();
    sock.on("error", () => void 0);
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        sock.removeAllListeners();
        resolve();
      };
      const timeoutMs = forceTerminate ? 450 : 1200;
      const timer = setTimeout(() => {
        try {
          sock.terminate();
        } catch {
        }
        finish();
      }, timeoutMs);
      sock.once("close", finish);
      try {
        if (sock.readyState === WebSocket.OPEN) {
          sock.close(1e3, "client disconnect");
        } else if (sock.readyState !== WebSocket.CLOSING) {
          finish();
        }
      } catch {
        try {
          sock.terminate();
        } catch {
        }
        finish();
      }
    });
  }
  async disconnect(logAction = true, forceTerminate = false) {
    this.disconnectRequested = true;
    const hadJoystick = Boolean(this.activeJoystickVector);
    const hadFocus = Boolean(this.activeFocusDirection || this.state.focusMoving);
    this.activeJoystickVector = null;
    this.stopJoystickTimer();
    this.stopFocusTimers();
    this.stopGotoTimers();
    const wasSim = this.simMode;
    this.clearSimTimers();
    this.simMode = false;
    this.cameraOpenInFlight.clear();
    this.emit("abortStreams");
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(new DwarfCommandError("\uC5F0\uACB0\uC774 \uC885\uB8CC\uB418\uC5B4 \uC751\uB2F5\uC744 \uAE30\uB2E4\uB9B4 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.", void 0, 502));
    }
    this.waiters.clear();
    const activeSock = this.ws;
    const pendingSock = this.pendingWs;
    this.ws = null;
    this.pendingWs = null;
    const hadSession = Boolean(activeSock) || Boolean(pendingSock) || wasSim || this.state.connectionState !== "disconnected";
    if (activeSock && activeSock.readyState === WebSocket.OPEN) {
      try {
        if (hadJoystick) {
          const stopJoyPkt = encodeWsPacket({
            majorVersion: this.model.header.majorVersion,
            minorVersion: this.model.header.minorVersion,
            deviceId: this.model.header.deviceId,
            moduleId: MODULE_ID.MOTOR,
            cmd: DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP,
            type: MESSAGE_TYPE.REQUEST,
            data: Buffer.alloc(0),
            clientId: this.clientId
          });
          activeSock.send(stopJoyPkt, { binary: true });
        }
        if (hadFocus) {
          const stopFocusPkt = encodeWsPacket({
            majorVersion: this.model.header.majorVersion,
            minorVersion: this.model.header.minorVersion,
            deviceId: this.model.header.deviceId,
            moduleId: MODULE_ID.FOCUS,
            cmd: DWARF_CMD.FOCUS_STOP_MANUAL_CONTINU_FOCUS,
            type: MESSAGE_TYPE.REQUEST,
            data: Buffer.alloc(0),
            clientId: this.clientId
          });
          activeSock.send(stopFocusPkt, { binary: true });
        }
        if (hadJoystick || hadFocus) {
          await this.delay(140);
        }
      } catch {
      }
      await this.closeSocketGracefully(activeSock, forceTerminate);
    } else if (activeSock) {
      await this.closeSocketGracefully(activeSock, true);
    }
    if (pendingSock && pendingSock !== activeSock) {
      await this.closeSocketGracefully(pendingSock, true);
    }
    if (!wasSim && (activeSock || pendingSock)) {
      await this.delay(180);
    }
    this.state.connectionState = "disconnected";
    this.state.isSimulated = false;
    this.state.lastError = null;
    this.state.calibrationState = 0;
    this.state.autofocusState = 0;
    this.state.gotoState = 0;
    this.state.trackingState = 0;
    this.state.captureState = 0;
    this.state.darkCaptureState = 0;
    this.state.focusMoving = false;
    this.state.motorBusy = false;
    this.state.pointingRaHours = null;
    this.state.pointingDecDeg = null;
    this.state.pointingSource = "unknown";
    this.state.gotoStartRaHours = null;
    this.state.gotoStartDecDeg = null;
    this.state.gotoTargetRaHours = null;
    this.state.gotoTargetDecDeg = null;
    this.state.gotoProgress = null;
    if (logAction && hadSession) {
      this.pushLog(
        "info",
        forceTerminate ? "\uB9DD\uC6D0\uACBD \uC81C\uC5B4 \uC138\uC158\uC744 \uC644\uC804\uD788 \uCD08\uAE30\uD654\uD558\uACE0 \uC5F0\uACB0\uC744 \uD574\uC81C\uD588\uC2B5\uB2C8\uB2E4." : wasSim ? "\uC2DC\uBBAC\uB808\uC774\uC158 \uC5F0\uACB0\uC744 \uD574\uC81C\uD588\uC2B5\uB2C8\uB2E4." : "\uB9DD\uC6D0\uACBD \uC5F0\uACB0 \uBC0F \uCE74\uBA54\uB77C \uC2A4\uD2B8\uB9BC\uC744 \uC815\uC0C1 \uC885\uB8CC\uD588\uC2B5\uB2C8\uB2E4."
      );
    } else {
      this.emitStatus();
    }
    return this.getSnapshot();
  }
  async reconnect(override) {
    const prev = this.lastConnectParams;
    const isSim = override?.simulate !== void 0 ? Boolean(override.simulate) : Boolean(prev?.simulate || this.simMode);
    const candidateHost = typeof override?.host === "string" && override.host.trim() || prev?.host || (!this.simMode && this.state.host ? this.state.host : "") || (isSim ? "sim" : "");
    if (!isSim && !candidateHost) {
      throw new DwarfValidationError("\uC7AC\uC5F0\uACB0\uD560 \uB9DD\uC6D0\uACBD IP \uC815\uBCF4\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4. IP\uB97C \uC785\uB825\uD574 \uC5F0\uACB0\uD574 \uC8FC\uC138\uC694.");
    }
    const modelOverride = override?.modelOverride ?? prev?.modelOverride ?? this.state.modelKey ?? void 0;
    const lat = override?.lat ?? prev?.lat ?? this.observerLat;
    const lon = override?.lon ?? prev?.lon ?? this.observerLon;
    const fallbackRaHours = override?.fallbackRaHours ?? prev?.fallbackRaHours;
    const fallbackDecDeg = override?.fallbackDecDeg ?? prev?.fallbackDecDeg;
    const teleParams = override?.teleParams ?? prev?.teleParams;
    const wideParams = override?.wideParams ?? prev?.wideParams;
    this.pushLog("warn", "\uB9DD\uC6D0\uACBD \uC5F0\uACB0\uC744 \uC815\uC0C1 \uD574\uC81C\xB7\uCD08\uAE30\uD654\uD55C \uB4A4 \uC0C8 \uC138\uC158\uC73C\uB85C \uC7AC\uC5F0\uACB0\uD569\uB2C8\uB2E4...");
    await this.disconnect(false, false);
    await this.delay(isSim ? 140 : 520);
    return this.connect(isSim ? "sim" : candidateHost, modelOverride, {
      simulate: isSim,
      lat,
      lon,
      fallbackRaHours,
      fallbackDecDeg,
      teleParams,
      wideParams
    });
  }
  cleanupSocketOnly(forceTerminate = false) {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.stopJoystickTimer();
    this.stopFocusTimers();
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(new DwarfCommandError("\uC5F0\uACB0\uC774 \uC885\uB8CC\uB418\uC5B4 \uC751\uB2F5\uC744 \uAE30\uB2E4\uB9B4 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.", void 0, 502));
    }
    this.waiters.clear();
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      try {
        sock.removeAllListeners();
        sock.on("error", () => void 0);
        if (forceTerminate || sock.readyState === WebSocket.CONNECTING) {
          sock.terminate();
        } else if (sock.readyState === WebSocket.OPEN) {
          sock.close(1e3, "cleanup");
        }
      } catch {
        try {
          sock.terminate();
        } catch {
        }
      }
    }
  }
  startPingLoop() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.ping();
        } catch {
        }
      }
    }, 5e3);
  }
  ensureConnected() {
    if (this.simMode && this.state.connectionState === "connected") {
      return null;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new DwarfCommandError("\uBA3C\uC800 DWARF \uB9DD\uC6D0\uACBD\uC5D0 \uC5F0\uACB0\uD574 \uC8FC\uC138\uC694.", void 0, 409);
    }
    return this.ws;
  }
  sendRaw(moduleId, cmd, data = Buffer.alloc(0)) {
    const ws = this.ensureConnected();
    if (!ws) return;
    const packet = encodeWsPacket({
      majorVersion: this.model.header.majorVersion,
      minorVersion: this.model.header.minorVersion,
      deviceId: this.model.header.deviceId,
      moduleId,
      cmd,
      type: MESSAGE_TYPE.REQUEST,
      data,
      clientId: this.clientId
    });
    ws.send(packet, { binary: true });
  }
  waitForAnyPacket(cmds, timeoutMs = 15e3) {
    return new Promise((resolve, reject) => {
      const waiter = {
        cmds,
        resolve: (pkt) => {
          clearTimeout(waiter.timer);
          this.waiters.delete(waiter);
          resolve(pkt);
        },
        reject: (err) => {
          clearTimeout(waiter.timer);
          this.waiters.delete(waiter);
          reject(err);
        },
        timer: setTimeout(() => {
          this.waiters.delete(waiter);
          reject(
            new DwarfCommandError(
              `\uB9DD\uC6D0\uACBD \uBA85\uB839(${cmds.join("/")}) \uC751\uB2F5 \uC2DC\uAC04\uC774 \uCD08\uACFC\uB418\uC5C8\uC2B5\uB2C8\uB2E4 (${Math.round(timeoutMs / 1e3)}\uCD08).`,
              void 0,
              504
            )
          );
        }, timeoutMs)
      };
      this.waiters.add(waiter);
    });
  }
  waitForPacket(cmd, timeoutMs = 15e3) {
    return this.waitForAnyPacket([cmd], timeoutMs);
  }
  async callCommand(moduleId, cmd, data = Buffer.alloc(0), timeoutMs = 15e3) {
    const pending = this.waitForPacket(cmd, timeoutMs);
    this.sendRaw(moduleId, cmd, data);
    const pkt = await pending;
    const fields = decodeWireFields(pkt.data);
    return fieldMap(fields);
  }
  assertReplyOk(actionLabel, fields, codeField = 1, allowedNonZeroCodes = []) {
    const code = toInt(fields.get(codeField), 0);
    if (code !== 0 && !allowedNonZeroCodes.includes(code)) {
      const msg = `${actionLabel}: ${translateDwarfError(code)}`;
      this.pushLog("error", msg);
      throw new DwarfCommandError(msg, code, 502);
    }
    return code;
  }
  async refreshInitialTelemetry() {
    try {
      await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_GET_STATE_INFO,
        Buffer.alloc(0),
        6e3
      );
    } catch {
    }
    await this.delay(140);
    await this.callCommand(
      MODULE_ID.ASTRO,
      DWARF_CMD.ASTRO_GO_LIVE,
      Buffer.alloc(0),
      4500
    ).catch(() => void 0);
    await this.delay(140);
    await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_MODE,
      encodeReqSwitchShootingMode(2),
      4500
    ).catch(() => void 0);
    await this.delay(160);
    await this.openCameraStream("both", false).catch(() => void 0);
    await this.delay(160);
    const initTele = this.resolveTeleParamsForModel(
      this.pendingInitTeleParams ?? this.lastConnectParams?.teleParams
    );
    const initWide = this.resolveWideParamsForModel(
      this.pendingInitWideParams ?? this.lastConnectParams?.wideParams
    );
    await this.setCaptureParams(initTele, true).catch(() => void 0);
    await this.delay(180);
    await this.setWideCaptureParams(initWide, true).catch(() => void 0);
    await this.delay(150);
    await this.callCommand(
      MODULE_ID.CAMERA_TELE,
      DWARF_CMD.CAMERA_TELE_GET_ALL_PARAMS,
      Buffer.alloc(0),
      3500
    ).catch(() => void 0);
    await this.delay(120);
    if (this.state.focusPosition === null && this.ws && this.ws.readyState === WebSocket.OPEN) {
      await this.callCommand(
        MODULE_ID.FOCUS,
        DWARF_CMD.FOCUS_STOP_MANUAL_CONTINU_FOCUS,
        Buffer.alloc(0),
        1800
      ).catch(() => void 0);
      await this.delay(120);
    }
    await this.queryMotorPositions().catch(() => void 0);
  }
  async queryMotorPositions(manualTrigger = false) {
    if (this.simMode) {
      this.ensureConnected();
      this.emitStatus();
      return {
        rotationDeg: this.state.rotationDeg,
        pitchDeg: this.state.pitchDeg
      };
    }
    let prevRotErr = this.state.rotationErrorCode;
    try {
      const rot = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_GET_POSITION,
        encodeReqMotorGetPosition(1),
        6e3
      );
      const rotCode = toInt(rot.get(2), 0);
      if (rotCode === 0 && rot.has(3)) {
        this.state.rotationDeg = toNumber(rot.get(3), 0);
        this.state.rotationErrorCode = null;
        this.state.rotationLocked = false;
      } else if (rotCode !== 0) {
        this.state.rotationErrorCode = rotCode;
        if (rotCode === -14511) {
          this.state.rotationLocked = true;
        }
        if (manualTrigger || prevRotErr !== rotCode) {
          this.pushLog(
            "warn",
            `\uBC29\uC704\uCD95(Motor 1) \uAC01\uB3C4 \uBBF8\uD45C\uC2DC: ${translateDwarfError(rotCode)} (\uBCC4 \uC815\uB82C \uBB38\uC81C\uAC00 \uC544\uB2C8\uB77C \uC6D0\uC810 \uB9AC\uC14B/\uCD95 \uC0C1\uD0DC \uC751\uB2F5\uC785\uB2C8\uB2E4)`
          );
        }
      }
    } catch {
    }
    try {
      const pitch = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_GET_POSITION,
        encodeReqMotorGetPosition(2),
        6e3
      );
      const pitchCode = toInt(pitch.get(2), 0);
      if (pitchCode === 0 && pitch.has(3)) {
        this.state.pitchDeg = toNumber(pitch.get(3), 0);
        this.state.pitchErrorCode = null;
      } else if (pitchCode !== 0) {
        this.state.pitchErrorCode = pitchCode;
      }
    } catch {
    }
    this.syncPointingFromMotorOrFallback();
    this.emitStatus();
    return {
      rotationDeg: this.state.rotationDeg,
      pitchDeg: this.state.pitchDeg
    };
  }
  handleIncomingPacket(buf) {
    let pkt;
    try {
      pkt = decodeWsPacket(buf);
    } catch {
      return;
    }
    this.state.lastPacketAt = Date.now();
    this.applyNotificationOrReply(pkt);
    if (pkt.type !== MESSAGE_TYPE.REQUEST) {
      for (const waiter of [...this.waiters]) {
        if (waiter.cmds.includes(pkt.cmd)) {
          waiter.resolve(pkt);
        }
      }
    }
  }
  applyNotificationOrReply(pkt) {
    let map;
    try {
      map = fieldMap(decodeWireFields(pkt.data));
    } catch {
      return;
    }
    switch (pkt.cmd) {
      case DWARF_CMD.NOTIFY_ELE: {
        if (map.has(1)) this.state.batteryPct = toInt(map.get(1), 0);
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_CHARGE: {
        if (map.has(1)) this.state.chargingState = toInt(map.get(1), 0);
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_SDCARD_INFO: {
        const avail = map.has(1) ? toInt(map.get(1), 0) : 0;
        const total = map.has(2) ? toInt(map.get(2), 0) : 0;
        if (total > 0) {
          this.state.sdAvailableMb = avail;
          this.state.sdTotalMb = total;
          this.state.storageSource = "sdcard";
        }
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_TEMPERATURE: {
        if (map.has(2)) this.state.temperatureC = toInt(map.get(2), 0);
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_CMOS_TEMPERATURE: {
        const temp = map.has(1) ? toInt(map.get(1), 0) : null;
        const camType = toInt(map.get(2), 0);
        if (temp !== null) {
          if (camType === 1) this.state.cmosTempWideC = temp;
          else this.state.cmosTempTeleC = temp;
        }
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_BODY_STATUS: {
        const v = toInt(map.get(1), 0);
        this.state.bodyMode = v === 1 ? "eq" : v === 2 ? "azi" : "unknown";
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_ASTRO_CALIBRATION: {
        const st = toInt(map.get(1), 0);
        const prev = this.state.calibrationState;
        this.state.calibrationState = st;
        if (st !== prev) {
          const text = st === 1 ? "\uCE98\uB9AC\uBE0C\uB808\uC774\uC158 \uC9C4\uD589 \uC911..." : st === 4 ? "\uCE98\uB9AC\uBE0C\uB808\uC774\uC158 \uD50C\uB808\uC774\uD2B8 \uC194\uBE59(\uBCC4 \uC778\uC2DD) \uC911..." : st === 0 ? "\uCE98\uB9AC\uBE0C\uB808\uC774\uC158 \uB300\uAE30" : `\uCE98\uB9AC\uBE0C\uB808\uC774\uC158 \uC0C1\uD0DC(${st})`;
          this.pushLog("info", text);
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_CALIBRATION_RESULT: {
        if (map.has(1)) this.state.calibrationAzi = toNumber(map.get(1), 0);
        if (map.has(2)) this.state.calibrationAlt = toNumber(map.get(2), 0);
        this.state.calibrationState = 0;
        this.pushLog("ok", "\uCC9C\uBB38 \uCE98\uB9AC\uBE0C\uB808\uC774\uC158(\uBCC4 \uC815\uB82C) \uC644\uB8CC");
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_ASTRO_GOTO: {
        const st = toInt(map.get(1), 0);
        const name = toStr(map.get(2));
        if (name) this.state.activeTargetName = name;
        const prev = this.state.gotoState;
        this.state.gotoState = st;
        if (st === 4 && this.state.gotoTargetRaHours !== null && this.state.gotoTargetDecDeg !== null) {
          this.stopGotoTimers();
          this.state.pointingRaHours = this.state.gotoTargetRaHours;
          this.state.pointingDecDeg = this.state.gotoTargetDecDeg;
          this.state.pointingSource = "goto";
          this.state.gotoProgress = 1;
        } else if (st === 0 || st === 3) {
          this.stopGotoTimers();
          if (st === 0 && this.state.gotoTargetRaHours !== null && this.state.gotoTargetDecDeg !== null) {
            this.state.pointingRaHours = this.state.gotoTargetRaHours;
            this.state.pointingDecDeg = this.state.gotoTargetDecDeg;
            this.state.pointingSource = "goto";
            this.state.gotoProgress = 1;
          }
        }
        if (st !== prev) {
          if (st === 1) this.pushLog("info", `${this.state.activeTargetName || "\uB300\uC0C1"} GoTo \uC774\uB3D9 \uC911...`);
          else if (st === 4) this.pushLog("info", "GoTo \uC815\uBC00 \uBCF4\uC815(\uD50C\uB808\uC774\uD2B8 \uC194\uBE59) \uC911...");
          else if (st === 0 || st === 3) this.pushLog("info", "GoTo \uC774\uB3D9 \uC885\uB8CC");
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_ASTRO_TRACKING:
      case DWARF_CMD.NOTIFY_STATE_ASTRO_TRACKING_SPECIAL: {
        const st = toInt(map.get(1), 0);
        const name = toStr(map.get(2));
        if (name) this.state.activeTargetName = name;
        const prev = this.state.trackingState;
        this.state.trackingState = st;
        if (st === 1) {
          this.stopGotoTimers();
          this.state.gotoState = 0;
          if (this.state.gotoTargetRaHours !== null && this.state.gotoTargetDecDeg !== null) {
            this.state.pointingRaHours = this.state.gotoTargetRaHours;
            this.state.pointingDecDeg = this.state.gotoTargetDecDeg;
            this.state.pointingSource = "goto";
            this.state.gotoProgress = 1;
          }
        }
        if (st !== prev) {
          if (st === 1) {
            this.pushLog("ok", `${this.state.activeTargetName || "\uB300\uC0C1"} \uC790\uB3D9 \uCD94\uC801 \uC911`);
          } else if (st === 0 || st === 3) {
            this.pushLog("info", "\uB300\uC0C1 \uCD94\uC801 \uC815\uC9C0\uB428");
          }
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_CAPTURE_RAW_LIVE_STACKING: {
        const st = toInt(map.get(1), 0);
        const prev = this.state.captureState;
        this.state.captureState = st;
        if (st !== prev) {
          this.pushLog(
            st === 1 ? "ok" : "info",
            st === 1 ? "\uB77C\uC774\uBE0C \uC2A4\uD0DC\uD0B9 \uCD2C\uC601 \uC2DC\uC791\uB428" : "\uB77C\uC774\uBE0C \uC2A4\uD0DC\uD0B9 \uCD2C\uC601 \uC885\uB8CC\uB428"
          );
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_PROGRESS_CAPTURE_RAW_LIVE_STACKING: {
        this.state.totalFrameCount = toInt(map.get(1), this.state.totalFrameCount);
        this.state.currentFrameCount = toInt(map.get(3), this.state.currentFrameCount);
        this.state.stackedCount = toInt(map.get(4), this.state.stackedCount);
        const tName = toStr(map.get(7));
        if (tName) this.state.activeTargetName = tName;
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_STATE_CAPTURE_RAW_DARK: {
        this.state.darkCaptureState = toInt(map.get(1), 0);
        if (this.state.darkCaptureState === 0) {
          this.state.darkProgressPct = null;
          this.state.darkRemainingSec = null;
        }
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_PROGRESS_CAPTURE_RAW_DARK: {
        this.state.darkProgressPct = toInt(map.get(1), 0);
        this.state.darkRemainingSec = toInt(map.get(2), 0);
        this.emitStatus();
        break;
      }
      case DWARF_CMD.NOTIFY_FOCUS_POSITION: {
        const f1 = map.has(1) ? toNumber(map.get(1), -1) : -1;
        const f2 = map.has(2) ? toNumber(map.get(2), -1) : -1;
        if (f1 === 0 && f2 > 0 && f2 <= 5e3) {
          this.state.focusPosition = Math.round(f2);
        } else if (f1 >= 0 && f1 <= 5e3) {
          this.state.focusPosition = Math.round(f1);
        } else if (f2 >= 0 && f2 <= 5e3) {
          this.state.focusPosition = Math.round(f2);
        }
        this.emitStatus();
        break;
      }
      case DWARF_CMD.FOCUS_MANUAL_SINGLE_STEP_FOCUS:
      case DWARF_CMD.FOCUS_STOP_MANUAL_CONTINU_FOCUS: {
        const code = toInt(map.get(1), 0);
        if (code === 0 && map.has(2)) {
          const reportedPos = toNumber(map.get(2), -1);
          if (reportedPos >= 0 && reportedPos <= 5e3) {
            this.state.focusPosition = Math.round(reportedPos);
            this.emitStatus();
          }
        }
        break;
      }
      case DWARF_CMD.CAMERA_TELE_GET_ALL_PARAMS: {
        try {
          const allFields = decodeWireFields(pkt.data);
          for (const f of allFields) {
            if (f.field === 1 && Buffer.isBuffer(f.value)) {
              const pMap = fieldMap(decodeWireFields(f.value));
              const id = toInt(pMap.get(1), -1);
              if (id === 7 || id === 8) {
                const cont = pMap.has(4) ? toNumber(pMap.get(4), -1) : -1;
                const idx = pMap.has(3) ? toNumber(pMap.get(3), -1) : -1;
                const candidate = cont >= 0 && cont <= 2e3 ? cont : idx >= 0 && idx <= 2e3 ? idx : -1;
                if (candidate >= 0 && this.state.focusPosition === null) {
                  this.state.focusPosition = Math.round(candidate);
                }
              }
            }
          }
          if (this.state.focusPosition !== null) {
            this.emitStatus();
          }
        } catch {
        }
        break;
      }
      case DWARF_CMD.NOTIFY_ASTRO_AUTO_FOCUS_STATE:
      case DWARF_CMD.NOTIFY_ASTRO_AUTO_FOCUS_FAST_STATE: {
        const st = toInt(map.get(1), 0);
        const prev = this.state.autofocusState;
        this.state.autofocusState = st;
        if (st !== prev) {
          this.pushLog(
            st === 1 ? "info" : "ok",
            st === 1 ? "\uCC9C\uBB38 \uC790\uB3D9 \uCD08\uC810(AF) \uC9C4\uD589 \uC911..." : "\uCC9C\uBB38 \uC790\uB3D9 \uCD08\uC810(AF) \uC885\uB8CC"
          );
        } else {
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.NOTIFY_SWITCH_SHOOTING_MODE: {
        if (map.has(3)) this.state.shootingMode = toInt(map.get(3), 0);
        this.emitStatus();
        break;
      }
      case DWARF_CMD.STEP_MOTOR_GET_POSITION: {
        const id = toInt(map.get(1), 0);
        const code = toInt(map.get(2), 0);
        if (code === 0 && map.has(3)) {
          const pos = toNumber(map.get(3), 0);
          if (id === 1) this.state.rotationDeg = pos;
          if (id === 2) this.state.pitchDeg = pos;
          this.syncPointingFromMotorOrFallback();
          this.emitStatus();
        }
        break;
      }
      case DWARF_CMD.DEVICE_CONFIG_GET_STATE_INFO: {
        if (map.has(1)) this.state.shootingMode = toInt(map.get(1), 0);
        const devBuf = toBuf(map.get(6));
        if (devBuf) {
          try {
            const devMap = fieldMap(decodeWireFields(devBuf));
            const storageBuf = toBuf(devMap.get(4));
            if (storageBuf) {
              const sMap = fieldMap(decodeWireFields(storageBuf));
              const avail = toInt(sMap.get(1), 0);
              const total = toInt(sMap.get(2), 0);
              if (total > 0) {
                this.state.sdAvailableMb = avail;
                this.state.sdTotalMb = total;
                this.state.storageSource = "sdcard";
              }
            }
            const tempBuf = toBuf(devMap.get(7));
            if (tempBuf) {
              const tMap = fieldMap(decodeWireFields(tempBuf));
              if (tMap.has(2)) this.state.temperatureC = toInt(tMap.get(2), 0);
            }
            const bodyBuf = toBuf(devMap.get(8));
            if (bodyBuf) {
              const bMap = fieldMap(decodeWireFields(bodyBuf));
              const bm = toInt(bMap.get(1), 0);
              this.state.bodyMode = bm === 1 ? "eq" : bm === 2 ? "azi" : "unknown";
            }
            const batBuf = toBuf(devMap.get(9));
            if (batBuf) {
              const batMap = fieldMap(decodeWireFields(batBuf));
              if (batMap.has(1)) this.state.batteryPct = toInt(batMap.get(1), 0);
            }
          } catch {
          }
        }
        this.emitStatus();
        break;
      }
      default:
        break;
    }
  }
  // ==========================================================================
  // High-Level Telescope Control Commands
  // ==========================================================================
  async prepare(lat, lon, timezone) {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new DwarfValidationError("\uAD00\uCE21\uC9C0 \uC704\uB3C4(-90 ~ 90)\uAC00 \uC62C\uBC14\uB974\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.");
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      throw new DwarfValidationError("\uAD00\uCE21\uC9C0 \uACBD\uB3C4(-180 ~ 180)\uAC00 \uC62C\uBC14\uB974\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.");
    }
    this.observerLat = lat;
    this.observerLon = lon;
    const tz = timezone?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const utcOffsetHours = -(/* @__PURE__ */ new Date()).getTimezoneOffset() / 60;
    const timestampSec = Math.floor(Date.now() / 1e3);
    this.ensureConnected();
    this.pushLog("info", `\uC2DC\uAC04\xB7\uC704\uCE58(${lat.toFixed(2)}\xB0, ${lon.toFixed(2)}\xB0) \uBC0F \uCC9C\uBB38 \uBAA8\uB4DC \uCD08\uAE30\uD654 \uC911...`);
    if (this.simMode) {
      this.state.preparedAt = Date.now();
      this.state.shootingMode = 2;
      this.pushLog("ok", `[\uC2DC\uBBAC\uB808\uC774\uC158] \uAD00\uCE21\uC9C0(${lat.toFixed(2)}\xB0, ${lon.toFixed(2)}\xB0)\xB7\uC2DC\uAC04(${tz}) \uBC0F \uCC9C\uBB38 \uBAA8\uB4DC \uC900\uBE44 \uC644\uB8CC`);
      return this.getSnapshot();
    }
    const rTime = await this.callCommand(
      MODULE_ID.SYSTEM,
      DWARF_CMD.SYSTEM_SET_TIME,
      encodeReqSetTime(timestampSec, utcOffsetHours)
    );
    this.assertReplyOk("\uC2DC\uAC04 \uB3D9\uAE30\uD654", rTime);
    await this.delay(120);
    const rTz = await this.callCommand(
      MODULE_ID.SYSTEM,
      DWARF_CMD.SYSTEM_SET_TIME_ZONE,
      encodeReqSetTimezone(tz)
    );
    this.assertReplyOk("\uC2DC\uAC04\uB300 \uC124\uC815", rTz);
    await this.delay(120);
    const rLoc = await this.callCommand(
      MODULE_ID.SYSTEM,
      DWARF_CMD.SYSTEM_SET_LOCATION,
      encodeReqSetLocation(lat, lon)
    );
    this.assertReplyOk("GPS \uC88C\uD45C \uC124\uC815", rLoc);
    await this.delay(150);
    await this.callCommand(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_GO_LIVE, Buffer.alloc(0), 8e3).catch(
      () => void 0
    );
    await this.delay(200);
    const rMode = await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_MODE,
      encodeReqSwitchShootingMode(2)
    );
    this.assertReplyOk("\uCC9C\uBB38 \uCD2C\uC601 \uBAA8\uB4DC \uC804\uD658", rMode, 1, [-16602]);
    await this.delay(220);
    const rEnter = await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
      encodeReqEnterCamera(1)
    );
    this.assertReplyOk("\uB9DD\uC6D0 \uCE74\uBA54\uB77C \uC9C4\uC785", rEnter, 1, [-16602]);
    await this.delay(220);
    const rTech = await this.callCommand(
      MODULE_ID.DEVICE_CONFIG,
      DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_TECH,
      encodeReqSwitchShootingTech(2)
    );
    this.assertReplyOk("\uB525\uC2A4\uCE74\uC774 \uCD2C\uC601 \uAE30\uBC95 \uC120\uD0DD", rTech, 1, [-16602]);
    await this.delay(180);
    this.state.preparedAt = Date.now();
    this.state.shootingMode = 2;
    this.pushLog("ok", "\uAD00\uCE21\uC9C0\xB7\uC2DC\uAC04 \uB3D9\uAE30\uD654 \uBC0F \uCC9C\uBB38 \uBAA8\uB4DC \uC900\uBE44 \uC644\uB8CC");
    return this.getSnapshot();
  }
  async startCalibration() {
    this.ensureConnected();
    this.state.calibrationState = 1;
    this.pushLog("info", "\uCC9C\uBB38 \uCE98\uB9AC\uBE0C\uB808\uC774\uC158(\uBCC4 \uC815\uB82C) \uC694\uCCAD \uC804\uC1A1");
    if (this.simMode) {
      this.scheduleSimTimer(() => {
        if (this.state.calibrationState !== 1) return;
        this.state.calibrationState = 4;
        this.pushLog("info", "[\uC2DC\uBBAC\uB808\uC774\uC158] \uCE98\uB9AC\uBE0C\uB808\uC774\uC158 \uD50C\uB808\uC774\uD2B8 \uC194\uBE59(\uBCC4 \uC778\uC2DD) \uC911...");
      }, 1100);
      this.scheduleSimTimer(() => {
        if (this.state.calibrationState === 0) return;
        this.state.calibrationState = 0;
        this.state.calibrationAzi = this.state.rotationDeg ?? 180;
        this.state.calibrationAlt = this.state.pitchDeg ?? 45;
        this.pushLog("ok", "[\uC2DC\uBBAC\uB808\uC774\uC158] \uCC9C\uBB38 \uCE98\uB9AC\uBE0C\uB808\uC774\uC158(\uBCC4 \uC815\uB82C) \uC644\uB8CC");
      }, 2600);
      return this.getSnapshot();
    }
    this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_START_CALIBRATION, Buffer.alloc(0));
    try {
      const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_CALIBRATION, 2e3);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      if (code !== 0) {
        this.state.calibrationState = 0;
        const msg = `\uCE98\uB9AC\uBE0C\uB808\uC774\uC158 \uC2DC\uC791 \uC2E4\uD328: ${translateDwarfError(code)}`;
        this.pushLog("error", msg);
        throw new DwarfCommandError(msg, code, 502);
      }
      this.state.calibrationState = 0;
      this.pushLog("ok", "\uCE98\uB9AC\uBE0C\uB808\uC774\uC158 \uC644\uB8CC");
    } catch (err) {
      if (err instanceof DwarfCommandError && err.statusCode === 504) {
      } else {
        throw err;
      }
    }
    return this.getSnapshot();
  }
  async stopCalibration() {
    this.ensureConnected();
    if (!this.simMode) {
      this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_STOP_CALIBRATION, Buffer.alloc(0));
    }
    this.state.calibrationState = 0;
    this.pushLog("info", "\uCE98\uB9AC\uBE0C\uB808\uC774\uC158 \uC911\uB2E8 \uC694\uCCAD");
    return this.getSnapshot();
  }
  async autofocus(fast) {
    this.ensureConnected();
    this.state.autofocusState = 1;
    this.pushLog("info", fast ? "\uBE60\uB978 \uBB34\uD55C\uB300 \uC790\uB3D9 \uCD08\uC810(Fast AF) \uC2DC\uC791" : "\uC815\uBC00 \uCC9C\uBB38 \uC790\uB3D9 \uCD08\uC810(Slow AF) \uC2DC\uC791");
    if (this.simMode) {
      this.scheduleSimTimer(() => {
        if (this.state.autofocusState !== 1) return;
        this.state.autofocusState = 0;
        const baseFocus = this.state.focusPosition ?? 625;
        this.state.focusPosition = baseFocus + (fast ? 2 : 5);
        this.pushLog("ok", `[\uC2DC\uBBAC\uB808\uC774\uC158] \uC790\uB3D9 \uCD08\uC810 \uC644\uB8CC (\uCD08\uC810 \uC704\uCE58 ${this.state.focusPosition})`);
      }, fast ? 1400 : 2600);
      return this.getSnapshot();
    }
    this.sendRaw(
      MODULE_ID.FOCUS,
      DWARF_CMD.FOCUS_START_ASTRO_AUTO_FOCUS,
      encodeReqAstroAutoFocus(fast ? 1 : 0)
    );
    try {
      const pkt = await this.waitForPacket(DWARF_CMD.FOCUS_START_ASTRO_AUTO_FOCUS, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      this.state.autofocusState = 0;
      if (code !== 0) {
        const msg = `\uC790\uB3D9 \uCD08\uC810 \uC2E4\uD328: ${translateDwarfError(code)}`;
        this.pushLog("error", msg);
        throw new DwarfCommandError(msg, code, 502);
      }
      this.pushLog("ok", "\uC790\uB3D9 \uCD08\uC810 \uC644\uB8CC");
    } catch (err) {
      if (err instanceof DwarfCommandError && err.statusCode === 504) {
      } else {
        throw err;
      }
    }
    return this.getSnapshot();
  }
  async stopAutofocus() {
    this.ensureConnected();
    if (!this.simMode) {
      this.sendRaw(MODULE_ID.FOCUS, DWARF_CMD.FOCUS_STOP_ASTRO_AUTO_FOCUS, Buffer.alloc(0));
    }
    this.state.autofocusState = 0;
    this.pushLog("info", "\uC790\uB3D9 \uCD08\uC810 \uC911\uB2E8 \uC694\uCCAD");
    return this.getSnapshot();
  }
  async waitInterruptibleFocusPause(ms, token) {
    const endAt = Date.now() + ms;
    while (Date.now() < endAt) {
      if (token !== this.focusCancelToken || this.state.connectionState !== "connected") {
        return false;
      }
      await this.delay(Math.min(40, Math.max(10, endAt - Date.now())));
    }
    return token === this.focusCancelToken && this.state.connectionState === "connected";
  }
  async executeVerifiedSingleFocusStep(direction, token) {
    if (token !== this.focusCancelToken || this.state.connectionState !== "connected") {
      return false;
    }
    const dirSign = direction === "far" ? 1 : -1;
    const protoDir = direction === "far" ? 0 : 1;
    if (this.simMode) {
      const ok = await this.waitInterruptibleFocusPause(110, token);
      if (!ok) return false;
      const current = this.state.focusPosition ?? 625;
      this.state.focusPosition = Math.max(0, Math.min(1e3, current + dirSign));
      this.state.lastPacketAt = Date.now();
      this.emitStatus();
      return true;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    const prevPos = this.state.focusPosition;
    const startedAt = Date.now();
    const hwWait = this.waitForAnyPacket(
      [DWARF_CMD.FOCUS_MANUAL_SINGLE_STEP_FOCUS, DWARF_CMD.NOTIFY_FOCUS_POSITION],
      1800
    );
    try {
      this.sendRaw(
        MODULE_ID.FOCUS,
        DWARF_CMD.FOCUS_MANUAL_SINGLE_STEP_FOCUS,
        encodeReqManualSingleStepFocus(protoDir)
      );
    } catch {
      hwWait.catch(() => void 0);
      return false;
    }
    let hwRejected = false;
    try {
      const pkt = await hwWait;
      if (pkt.cmd === DWARF_CMD.FOCUS_MANUAL_SINGLE_STEP_FOCUS) {
        const fields = fieldMap(decodeWireFields(pkt.data));
        const code = toInt(fields.get(1), 0);
        if (code !== 0) {
          hwRejected = true;
          this.pushLog("warn", `\uC218\uB3D9 \uCD08\uC810 \uC2A4\uD15D \uAC70\uC808/\uD55C\uACC4: ${translateDwarfError(code)}`);
        }
      }
    } catch {
    }
    const elapsed = Date.now() - startedAt;
    if (elapsed < 180) {
      const stillActive = await this.waitInterruptibleFocusPause(180 - elapsed, token);
      if (!stillActive) return false;
    }
    if (hwRejected) {
      return false;
    }
    if (this.state.focusPosition !== null && this.state.focusPosition === prevPos) {
      this.state.focusPosition = Math.max(0, Math.min(1e3, this.state.focusPosition + dirSign));
    }
    this.emitStatus();
    return true;
  }
  async manualFocusStep(direction, steps = 1) {
    this.ensureConnected();
    if (direction !== "near" && direction !== "far") {
      throw new DwarfValidationError("\uCD08\uC810 \uBC29\uD5A5\uC740 near \uB610\uB294 far \uC5EC\uC57C \uD569\uB2C8\uB2E4.");
    }
    const clampedSteps = Math.max(
      1,
      Math.min(20, Number.isFinite(steps) ? Math.round(steps) : 1)
    );
    this.stopFocusTimers();
    const prevOp = this.focusOpPromise;
    if (prevOp) {
      await Promise.race([prevOp, this.delay(1500)]).catch(() => void 0);
    }
    const token = ++this.focusCancelToken;
    this.activeFocusDirection = direction;
    this.state.focusMoving = true;
    this.emitStatus();
    const op = (async () => {
      try {
        for (let i = 0; i < clampedSteps; i++) {
          const moved = await this.executeVerifiedSingleFocusStep(direction, token);
          if (!moved) break;
          if (i + 1 < clampedSteps) {
            const cont = await this.waitInterruptibleFocusPause(200, token);
            if (!cont) break;
          }
        }
      } finally {
        if (token === this.focusCancelToken) {
          this.activeFocusDirection = null;
          this.state.focusMoving = false;
          this.emitStatus();
        }
      }
    })();
    this.focusOpPromise = op;
    await op;
    return this.getSnapshot();
  }
  async startManualFocusStream(direction, speed = 1) {
    this.ensureConnected();
    if (direction !== "near" && direction !== "far") {
      throw new DwarfValidationError("\uCD08\uC810 \uBC29\uD5A5\uC740 near \uB610\uB294 far \uC5EC\uC57C \uD569\uB2C8\uB2E4.");
    }
    const clampedSpeed = Math.max(
      1,
      Math.min(3, Number.isFinite(speed) ? Math.round(speed) : 1)
    );
    const settleMs = clampedSpeed === 1 ? 620 : clampedSpeed === 2 ? 340 : 170;
    this.stopFocusTimers();
    const prevOp = this.focusOpPromise;
    if (prevOp) {
      await Promise.race([prevOp, this.delay(1200)]).catch(() => void 0);
    }
    const token = ++this.focusCancelToken;
    this.activeFocusDirection = direction;
    this.state.focusMoving = true;
    this.emitStatus();
    this.focusStreamWatchdog = setTimeout(() => {
      if (token === this.focusCancelToken) {
        void this.stopManualFocusStream().catch(() => void 0);
      }
    }, 15e3);
    const op = (async () => {
      try {
        while (token === this.focusCancelToken && this.state.connectionState === "connected") {
          const moved = await this.executeVerifiedSingleFocusStep(direction, token);
          if (!moved) break;
          const keepGoing = await this.waitInterruptibleFocusPause(settleMs, token);
          if (!keepGoing) break;
        }
      } finally {
        if (token === this.focusCancelToken) {
          if (this.focusStreamWatchdog) {
            clearTimeout(this.focusStreamWatchdog);
            this.focusStreamWatchdog = null;
          }
          this.activeFocusDirection = null;
          this.state.focusMoving = false;
          this.emitStatus();
        }
      }
    })();
    this.focusOpPromise = op;
    return this.getSnapshot();
  }
  async stopManualFocusStream() {
    const wasRunning = this.activeFocusDirection !== null || this.state.focusMoving;
    this.stopFocusTimers();
    const inFlight = this.focusOpPromise;
    if (inFlight) {
      await Promise.race([inFlight, this.delay(800)]).catch(() => void 0);
    }
    if (!this.simMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.sendRaw(MODULE_ID.FOCUS, DWARF_CMD.FOCUS_STOP_MANUAL_CONTINU_FOCUS, Buffer.alloc(0));
      } catch {
      }
    }
    this.state.focusMoving = false;
    this.activeFocusDirection = null;
    if (wasRunning) {
      this.emitStatus();
    }
    return this.getSnapshot();
  }
  async gotoTarget(params) {
    this.ensureConnected();
    const cleanName = String(params.name || "Target").trim().slice(0, 80) || "Target";
    const { raHours, decDeg } = params;
    if (typeof params.lat === "number" && Number.isFinite(params.lat)) {
      this.observerLat = Math.max(-90, Math.min(90, params.lat));
    }
    if (typeof params.lon === "number" && Number.isFinite(params.lon)) {
      this.observerLon = Math.max(-180, Math.min(180, params.lon));
    }
    if (!params.solarSystemId) {
      if (!Number.isFinite(raHours) || raHours < 0 || raHours >= 24.0001) {
        throw new DwarfValidationError("\uC801\uACBD(RA)\uC740 0~24\uC2DC\uAC04 \uBC94\uC704\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
      }
      if (!Number.isFinite(decDeg) || decDeg < -90 || decDeg > 90) {
        throw new DwarfValidationError("\uC801\uC704(Dec)\uB294 -90\xB0 ~ +90\xB0 \uBC94\uC704\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
      }
    }
    const validTargetRa = Number.isFinite(raHours) ? (raHours % 24 + 24) % 24 : this.state.pointingRaHours ?? 0;
    const validTargetDec = Number.isFinite(decDeg) ? Math.max(-89.9, Math.min(89.9, decDeg)) : this.state.pointingDecDeg ?? 0;
    this.stopGotoTimers();
    this.syncPointingFromMotorOrFallback();
    const startRa = this.state.pointingRaHours ?? validTargetRa;
    const startDec = this.state.pointingDecDeg ?? validTargetDec;
    this.state.gotoStartRaHours = startRa;
    this.state.gotoStartDecDeg = startDec;
    this.state.gotoTargetRaHours = validTargetRa;
    this.state.gotoTargetDecDeg = validTargetDec;
    this.state.gotoProgress = 0;
    if (this.simMode) {
      this.state.activeTargetName = cleanName;
      this.state.gotoState = 1;
      this.state.trackingState = 0;
      this.pushLog("info", `[\uC2DC\uBBAC\uB808\uC774\uC158] ${cleanName} \uBC29\uD5A5\uC73C\uB85C GoTo \uC774\uB3D9 \uC2DC\uC791...`);
      const slewDurationMs = 2200;
      const startedAt = Date.now();
      this.simGotoTimer = setInterval(() => {
        if (!this.simMode || this.state.connectionState !== "connected" || this.state.gotoState !== 1) {
          this.stopGotoTimers();
          return;
        }
        const rawT = Math.min(1, (Date.now() - startedAt) / slewDurationMs);
        const eased = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
        const pos = slerpEquatorialHours(startRa, startDec, validTargetRa, validTargetDec, eased);
        const lst = getLstDeg(Date.now(), this.observerLon);
        const hz = equatorialHoursToHorizontal(pos.raHours, pos.decDeg, lst, this.observerLat);
        this.state.pointingRaHours = Number(pos.raHours.toFixed(5));
        this.state.pointingDecDeg = Number(pos.decDeg.toFixed(4));
        this.state.pointingSource = "sim";
        this.state.gotoProgress = Number(eased.toFixed(3));
        this.state.rotationDeg = Number(hz.azDeg.toFixed(1));
        this.state.pitchDeg = Number(Math.max(0, Math.min(90, hz.altDeg)).toFixed(1));
        if (rawT >= 1) {
          this.stopGotoTimers();
          this.state.gotoState = 4;
          this.state.gotoProgress = 1;
          this.pushLog("info", `[\uC2DC\uBBAC\uB808\uC774\uC158] ${cleanName} \uC815\uBC00 \uD50C\uB808\uC774\uD2B8 \uC194\uBE59 \uBCF4\uC815 \uC911...`);
          this.scheduleSimTimer(() => {
            if (this.state.gotoState === 0) return;
            this.state.gotoState = 0;
            this.state.trackingState = 1;
            this.state.pointingRaHours = validTargetRa;
            this.state.pointingDecDeg = validTargetDec;
            this.pushLog("ok", `[\uC2DC\uBBAC\uB808\uC774\uC158] ${cleanName} \uB3C4\uC785 \uC644\uB8CC \u2014 \uC790\uB3D9 \uCD94\uC801 \uC911`);
          }, 700);
        } else {
          this.emitStatus();
        }
      }, 65);
      return this.getSnapshot();
    }
    const startRealGotoProgress = () => {
      this.realGotoStartedAt = Date.now();
      this.realMotorPollCounter = 0;
      this.realGotoTimer = setInterval(() => {
        if (this.simMode || this.state.connectionState !== "connected") {
          this.stopGotoTimers();
          return;
        }
        if (this.state.gotoState !== 1) {
          this.stopGotoTimers();
          return;
        }
        const elapsed = Date.now() - this.realGotoStartedAt;
        const rawT = Math.min(0.94, elapsed / 7500);
        const eased = 1 - Math.pow(1 - rawT, 2);
        const pos = slerpEquatorialHours(startRa, startDec, validTargetRa, validTargetDec, eased);
        this.state.pointingRaHours = Number(pos.raHours.toFixed(5));
        this.state.pointingDecDeg = Number(pos.decDeg.toFixed(4));
        this.state.pointingSource = "goto";
        this.state.gotoProgress = Number(eased.toFixed(3));
        this.realMotorPollCounter += 1;
        if (this.realMotorPollCounter % 4 === 0) {
          void this.queryMotorPositions().catch(() => void 0);
        } else {
          this.emitStatus();
        }
      }, 150);
    };
    const solarIndex = params.solarSystemId ? SOLAR_SYSTEM_TARGET[params.solarSystemId] : void 0;
    if (solarIndex !== void 0) {
      const lat = params.lat ?? this.observerLat;
      const lon = params.lon ?? this.observerLon;
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
        throw new DwarfValidationError("\uAD00\uCE21\uC9C0 \uC704\uB3C4/\uACBD\uB3C4 \uAC12\uC774 \uC62C\uBC14\uB974\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.");
      }
      this.state.activeTargetName = cleanName;
      this.state.gotoState = 1;
      this.state.trackingState = 0;
      this.pushLog("info", `\uD0DC\uC591\uACC4 \uCC9C\uCCB4 GoTo \uC804\uC1A1: ${cleanName}`);
      this.sendRaw(
        MODULE_ID.ASTRO,
        DWARF_CMD.ASTRO_START_GOTO_SOLAR_SYSTEM,
        encodeReqGotoSolarSystem(solarIndex, lon, lat, cleanName, true)
      );
      try {
        const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_GOTO_SOLAR_SYSTEM, 2500);
        const map = fieldMap(decodeWireFields(pkt.data));
        const code = toInt(map.get(1), 0);
        if (code !== 0) {
          this.state.gotoState = 0;
          this.state.gotoProgress = null;
          const msg = `\uD0DC\uC591\uACC4 GoTo \uC2E4\uD328: ${translateDwarfError(code)}`;
          this.pushLog("error", msg);
          throw new DwarfCommandError(msg, code, 502);
        }
      } catch (err) {
        if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
      }
      startRealGotoProgress();
      return this.getSnapshot();
    }
    this.state.activeTargetName = cleanName;
    this.state.gotoState = 1;
    this.state.trackingState = 0;
    this.pushLog(
      "info",
      `GoTo \uC2DC\uC791: ${cleanName} (RA ${raHours.toFixed(4)}h, Dec ${decDeg >= 0 ? "+" : ""}${decDeg.toFixed(3)}\xB0)`
    );
    this.sendRaw(
      MODULE_ID.ASTRO,
      DWARF_CMD.ASTRO_START_GOTO_DSO,
      encodeReqGotoDso(raHours, decDeg, cleanName, Boolean(params.gotoOnly))
    );
    try {
      const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_GOTO_DSO, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      if (code !== 0) {
        this.state.gotoState = 0;
        this.state.gotoProgress = null;
        const msg = `GoTo \uAC70\uC808: ${translateDwarfError(code)}`;
        this.pushLog("error", msg);
        throw new DwarfCommandError(msg, code, 502);
      }
    } catch (err) {
      if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
    }
    startRealGotoProgress();
    return this.getSnapshot();
  }
  async stopGoto() {
    this.ensureConnected();
    this.stopGotoTimers();
    if (!this.simMode) {
      this.sendRaw(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_STOP_GOTO, Buffer.alloc(0));
    }
    this.state.gotoState = 0;
    this.state.gotoProgress = null;
    this.pushLog("info", "GoTo \uC815\uC9C0 \uC694\uCCAD \uC804\uC1A1");
    return this.getSnapshot();
  }
  async setCaptureParams(params, silent = false) {
    this.ensureConnected();
    const expMode = params.expMode === "auto" ? "auto" : "manual";
    const expOption = this.model.exposures.find((e) => e.name === String(params.exposure).trim());
    if (!expOption) {
      throw new DwarfValidationError(
        `${this.model.name} \uB9DD\uC6D0 \uCE74\uBA54\uB77C\uC5D0\uC11C \uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uB178\uCD9C \uC2DC\uAC04(${params.exposure})\uC785\uB2C8\uB2E4.`
      );
    }
    const gainOption = this.model.gains.find((g) => g.value === Number(params.gain));
    if (!gainOption) {
      throw new DwarfValidationError(
        `${this.model.name} \uB9DD\uC6D0 \uCE74\uBA54\uB77C\uC5D0\uC11C \uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uAC8C\uC778(${params.gain})\uC785\uB2C8\uB2E4.`
      );
    }
    const filterOption = this.model.filters.find((f) => f.key === params.filterKey);
    if (!filterOption) {
      throw new DwarfValidationError(
        `${this.model.name}\uC5D0\uC11C \uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uD544\uD130(${params.filterKey})\uC785\uB2C8\uB2E4.`
      );
    }
    let stackCount = this.state.lastCaptureParams?.stackCount ?? 100;
    if (params.stackCount !== void 0) {
      const sc = Math.trunc(Number(params.stackCount));
      if (!Number.isInteger(sc) || sc < 1 || sc > 999) {
        throw new DwarfValidationError("\uB9DD\uC6D0 \uC2A4\uD0DC\uD0B9 \uB9E4\uC218\uB294 1~999 \uC0AC\uC774\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
      }
      stackCount = sc;
    }
    const firmwareExpMode = expMode === "auto" ? 0 : 1;
    if (!this.simMode) {
      await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
        encodeReqEnterCamera(1),
        3e3
      ).catch(() => void 0);
      await this.callCommand(
        MODULE_ID.CAMERA_TELE,
        DWARF_CMD.CAMERA_TELE_OPEN_CAMERA,
        encodeReqOpenCamera(false, 1),
        3e3
      ).catch(() => void 0);
      await this.delay(140);
      let v3Applied = false;
      try {
        const rExp = await this.callCommand(
          MODULE_ID.CAMERA_PARAMS,
          DWARF_CMD.PARAM_SET_EXPOSURE,
          encodeReqSetExposureOrGain(PARAM_ID.ASTRO_EXPOSURE, expOption.index, firmwareExpMode),
          6e3
        );
        this.assertReplyOk("\uB9DD\uC6D0 \uB178\uCD9C \uC124\uC815", rExp);
        await this.delay(140);
        const rGain = await this.callCommand(
          MODULE_ID.CAMERA_PARAMS,
          DWARF_CMD.PARAM_SET_GAIN,
          encodeReqSetExposureOrGain(PARAM_ID.ASTRO_GAIN, gainOption.value, 1),
          6e3
        );
        this.assertReplyOk("\uB9DD\uC6D0 \uAC8C\uC778 \uC124\uC815", rGain);
        await this.delay(140);
        const rFilter = await this.callCommand(
          MODULE_ID.CAMERA_PARAMS,
          DWARF_CMD.PARAM_SET_GENERAL_INT_PARAM,
          encodeReqSetGeneralIntParam(PARAM_ID.ASTRO_IR_FILTER_TELE, filterOption.index),
          6e3
        );
        this.assertReplyOk("\uB9DD\uC6D0 \uD544\uD130 \uC124\uC815", rFilter);
        await this.delay(280);
        if (params.stackCount !== void 0) {
          const rCount = await this.callCommand(
            MODULE_ID.CAMERA_PARAMS,
            DWARF_CMD.PARAM_SET_GENERAL_INT_PARAM,
            encodeReqSetGeneralIntParam(PARAM_ID.ASTRO_STACK_COUNT_TELE, stackCount),
            6e3
          );
          this.assertReplyOk("\uB9DD\uC6D0 \uBAA9\uD45C \uB9E4\uC218 \uC124\uC815", rCount);
          await this.delay(120);
        }
        v3Applied = true;
      } catch (err) {
        if (this.model.key !== "dwarf2" && !silent) {
          throw err;
        }
      }
      if (!v3Applied || this.state.activeMode === "general") {
        await this.callCommand(
          MODULE_ID.CAMERA_TELE,
          DWARF_CMD.CAMERA_TELE_SET_EXP_MODE,
          encodeReqSingleInt(firmwareExpMode),
          3500
        ).catch(() => void 0);
        await this.delay(100);
        if (expMode === "manual") {
          await this.callCommand(
            MODULE_ID.CAMERA_TELE,
            DWARF_CMD.CAMERA_TELE_SET_EXP,
            encodeReqSingleInt(expOption.index),
            3500
          ).catch(() => void 0);
          await this.delay(100);
        }
        await this.callCommand(
          MODULE_ID.CAMERA_TELE,
          DWARF_CMD.CAMERA_TELE_SET_GAIN_MODE,
          encodeReqSingleInt(1),
          3500
        ).catch(() => void 0);
        await this.delay(100);
        await this.callCommand(
          MODULE_ID.CAMERA_TELE,
          DWARF_CMD.CAMERA_TELE_SET_GAIN,
          encodeReqSingleInt(gainOption.index),
          3500
        ).catch(() => void 0);
        await this.delay(100);
        await this.callCommand(
          MODULE_ID.CAMERA_TELE,
          DWARF_CMD.CAMERA_TELE_SET_IRCUT,
          encodeReqSingleInt(filterOption.index),
          3500
        ).catch(() => void 0);
        await this.delay(200);
      }
    }
    this.state.lastCaptureParams = {
      exposureName: expOption.name,
      expMode,
      gain: gainOption.value,
      filterKey: filterOption.key,
      stackCount
    };
    this.state.totalFrameCount = stackCount;
    if (!silent) {
      this.pushLog(
        "ok",
        `\uB9DD\uC6D0 \uD30C\uB77C\uBBF8\uD130 \uC801\uC6A9: ${expMode === "auto" ? "AE(\uC790\uB3D9)" : `${expOption.name}s`} \xB7 \uAC8C\uC778 ${gainOption.value} \xB7 ${filterOption.label} \xB7 ${stackCount}\uC7A5`
      );
    } else {
      this.emitStatus();
    }
    return this.getSnapshot();
  }
  async setWideCaptureParams(params, silent = false) {
    this.ensureConnected();
    const expMode = params.expMode === "auto" ? "auto" : "manual";
    const expOption = this.model.wideExposures.find(
      (e) => e.name === String(params.exposure).trim()
    );
    if (!expOption) {
      throw new DwarfValidationError(
        `${this.model.name} \uAD11\uAC01 \uCE74\uBA54\uB77C\uC5D0\uC11C \uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uB178\uCD9C \uC2DC\uAC04(${params.exposure})\uC785\uB2C8\uB2E4.`
      );
    }
    const gainOption = this.model.wideGains.find((g) => g.value === Number(params.gain));
    if (!gainOption) {
      throw new DwarfValidationError(
        `${this.model.name} \uAD11\uAC01 \uCE74\uBA54\uB77C\uC5D0\uC11C \uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uAC8C\uC778(${params.gain})\uC785\uB2C8\uB2E4.`
      );
    }
    let stackCount = this.state.lastWideCaptureParams?.stackCount ?? 10;
    if (params.stackCount !== void 0) {
      const sc = Math.trunc(Number(params.stackCount));
      if (!Number.isInteger(sc) || sc < 1 || sc > 999) {
        throw new DwarfValidationError("\uAD11\uAC01 \uCD2C\uC601 \uB9E4\uC218\uB294 1~999 \uC0AC\uC774\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
      }
      stackCount = sc;
    }
    const firmwareExpMode = expMode === "auto" ? 0 : 1;
    if (!this.simMode) {
      await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
        encodeReqEnterCamera(1),
        3e3
      ).catch(() => void 0);
      await this.delay(120);
      await this.callCommand(
        MODULE_ID.CAMERA_WIDE,
        DWARF_CMD.CAMERA_WIDE_OPEN_CAMERA,
        Buffer.alloc(0),
        3500
      ).catch(() => void 0);
      await this.delay(180);
      await this.callCommand(
        MODULE_ID.CAMERA_WIDE,
        DWARF_CMD.CAMERA_WIDE_SET_EXP_MODE,
        encodeReqSingleInt(firmwareExpMode),
        4e3
      ).catch(() => void 0);
      await this.delay(120);
      if (expMode === "manual") {
        await this.callCommand(
          MODULE_ID.CAMERA_WIDE,
          DWARF_CMD.CAMERA_WIDE_SET_EXP,
          encodeReqSingleInt(expOption.index),
          4e3
        ).catch(() => void 0);
        await this.delay(140);
      }
      await this.callCommand(
        MODULE_ID.CAMERA_WIDE,
        DWARF_CMD.CAMERA_WIDE_SET_GAIN,
        encodeReqSingleInt(gainOption.index),
        4e3
      ).catch(() => void 0);
      await this.delay(140);
      if (this.model.wideAstro) {
        await this.callCommand(
          MODULE_ID.CAMERA_PARAMS,
          DWARF_CMD.PARAM_SET_EXPOSURE,
          encodeReqSetExposureOrGain(PARAM_ID.ASTRO_EXPOSURE_WIDE, expOption.index, firmwareExpMode),
          3500
        ).catch(() => void 0);
        await this.delay(120);
        await this.callCommand(
          MODULE_ID.CAMERA_PARAMS,
          DWARF_CMD.PARAM_SET_GAIN,
          encodeReqSetExposureOrGain(PARAM_ID.ASTRO_GAIN_WIDE, gainOption.value, 1),
          3500
        ).catch(() => void 0);
        await this.delay(120);
        if (params.stackCount !== void 0) {
          await this.callCommand(
            MODULE_ID.CAMERA_PARAMS,
            DWARF_CMD.PARAM_SET_GENERAL_INT_PARAM,
            encodeReqSetGeneralIntParam(PARAM_ID.ASTRO_STACK_COUNT_WIDE, stackCount),
            3500
          ).catch(() => void 0);
          await this.delay(120);
        }
      }
    }
    this.state.lastWideCaptureParams = {
      exposureName: expOption.name,
      expMode,
      gain: gainOption.value,
      stackCount
    };
    if (!silent) {
      this.pushLog(
        "ok",
        `\uAD11\uAC01 \uD30C\uB77C\uBBF8\uD130 \uC801\uC6A9: ${expMode === "auto" ? "AE(\uC790\uB3D9)" : `${expOption.name}s`} \xB7 \uAC8C\uC778 ${gainOption.value} \xB7 ${stackCount}\uC7A5`
      );
    } else {
      this.emitStatus();
    }
    return this.getSnapshot();
  }
  async setBothCaptureParams(params) {
    this.ensureConnected();
    const teleCfg = params.tele ? params.tele : this.resolveTeleParamsForModel(
      this.state.lastCaptureParams ? {
        exposure: this.state.lastCaptureParams.exposureName,
        expMode: this.state.lastCaptureParams.expMode,
        gain: this.state.lastCaptureParams.gain,
        filterKey: this.state.lastCaptureParams.filterKey,
        stackCount: this.state.lastCaptureParams.stackCount
      } : null
    );
    const wideCfg = params.wide ? params.wide : this.resolveWideParamsForModel(
      this.state.lastWideCaptureParams ? {
        exposure: this.state.lastWideCaptureParams.exposureName,
        expMode: this.state.lastWideCaptureParams.expMode,
        gain: this.state.lastWideCaptureParams.gain,
        stackCount: this.state.lastWideCaptureParams.stackCount
      } : null
    );
    await this.setCaptureParams(teleCfg, false);
    await this.delay(180);
    await this.setWideCaptureParams(wideCfg, false);
    return this.getSnapshot();
  }
  async setShootingMode(params) {
    this.ensureConnected();
    const modeLabels = {
      general: "\uC77C\uBC18 \uBAA8\uB4DC (\uC8FC\uAC04\xB7\uD48D\uACBD)",
      deep_sky: "\uB525 \uC2A4\uCE74\uC774 \uBAA8\uB4DC (\uC2EC\uC6B0\uC8FC)",
      solar_system: "\uD0DC\uC591\uACC4 \uBAA8\uB4DC (\uD0DC\uC591\xB7\uB2EC\xB7\uD589\uC131)",
      milky_way: "\uC740\uD558\uC218 \uBAA8\uB4DC (\uAD11\uAC01)",
      star_trails: "\uBCC4 \uADA4\uC801 \uBAA8\uB4DC (\uAD11\uAC01)"
    };
    const subLabels = {
      photo: "\uCD2C\uC601",
      burst: "\uC5F0\uC0AC",
      video: "\uB3D9\uC601\uC0C1",
      timelapse: "\uD0C0\uC784\uB7A9\uC2A4"
    };
    const nextSubMode = params.generalSubMode ?? this.state.generalSubMode;
    if (params.starTrailDurationMin !== void 0) {
      const mins = Math.trunc(Number(params.starTrailDurationMin));
      if (!Number.isInteger(mins) || mins < 10 || mins > 480) {
        throw new DwarfValidationError("\uBCC4 \uADA4\uC801 \uCD2C\uC601 \uC2DC\uAC04\uC740 10~480\uBD84 \uC0AC\uC774\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
      }
      this.state.starTrailDurationMin = mins;
    }
    if (params.timelapseIntervalSec !== void 0) {
      const iv = Math.trunc(Number(params.timelapseIntervalSec));
      if (!Number.isInteger(iv) || iv < 1 || iv > 300) {
        throw new DwarfValidationError("\uD0C0\uC784\uB7A9\uC2A4 \uAC04\uACA9\uC740 1~300\uCD08 \uC0AC\uC774\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
      }
      this.state.timelapseIntervalSec = iv;
    }
    if (params.timelapseCount !== void 0) {
      const cnt = Math.trunc(Number(params.timelapseCount));
      if (!Number.isInteger(cnt) || cnt < 1 || cnt > 999) {
        throw new DwarfValidationError("\uD0C0\uC784\uB7A9\uC2A4 \uCD2C\uC601 \uB9E4\uC218\uB294 1~999 \uC0AC\uC774\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
      }
      this.state.timelapseCount = cnt;
    }
    const firmwareMode = params.mode === "general" ? 1 : 2;
    const firmwareTech = params.mode === "general" ? nextSubMode === "burst" ? 1 : nextSubMode === "video" ? 2 : nextSubMode === "timelapse" ? 3 : 0 : params.mode === "deep_sky" ? 2 : params.mode === "solar_system" ? 3 : params.mode === "milky_way" ? 4 : 5;
    if (!this.simMode) {
      if (params.mode !== "general") {
        await this.callCommand(MODULE_ID.ASTRO, DWARF_CMD.ASTRO_GO_LIVE, Buffer.alloc(0), 4e3).catch(
          () => void 0
        );
        await this.delay(140);
      }
      await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_MODE,
        encodeReqSwitchShootingMode(firmwareMode),
        5e3
      ).catch(() => void 0);
      await this.delay(180);
      await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
        encodeReqEnterCamera(1),
        4e3
      ).catch(() => void 0);
      await this.delay(140);
      await this.callCommand(
        MODULE_ID.DEVICE_CONFIG,
        DWARF_CMD.DEVICE_CONFIG_SWITCH_SHOOTING_TECH,
        encodeReqSwitchShootingTech(firmwareTech),
        4e3
      ).catch(() => void 0);
      await this.delay(140);
    }
    this.state.activeMode = params.mode;
    this.state.shootingMode = firmwareMode;
    this.state.generalSubMode = nextSubMode;
    this.state.isRecording = false;
    this.state.isBursting = false;
    this.state.isTimelapsing = false;
    const detail = params.mode === "general" ? ` \xB7 ${subLabels[nextSubMode]}` : params.mode === "star_trails" ? ` \xB7 ${this.state.starTrailDurationMin}\uBD84` : "";
    this.pushLog("ok", `\uCD2C\uC601 \uBAA8\uB4DC \uC804\uD658: ${modeLabels[params.mode]}${detail}`);
    return this.getSnapshot();
  }
  async triggerGeneralShoot(params) {
    this.ensureConnected();
    const isWide = params.channel === "wide";
    const lensLabel = isWide ? "\uAD11\uAC01" : "\uB9DD\uC6D0";
    if (!this.simMode) {
      let moduleId = isWide ? MODULE_ID.CAMERA_WIDE : MODULE_ID.CAMERA_TELE;
      let cmd = DWARF_CMD.CAMERA_TELE_PHOTOGRAPH;
      switch (params.action) {
        case "photo":
          cmd = isWide ? DWARF_CMD.CAMERA_WIDE_PHOTOGRAPH : DWARF_CMD.CAMERA_TELE_PHOTOGRAPH;
          break;
        case "burst_start":
          cmd = isWide ? DWARF_CMD.CAMERA_WIDE_BURST : DWARF_CMD.CAMERA_TELE_BURST;
          break;
        case "burst_stop":
          cmd = isWide ? DWARF_CMD.CAMERA_WIDE_STOP_BURST : DWARF_CMD.CAMERA_TELE_STOP_BURST;
          break;
        case "record_start":
          moduleId = MODULE_ID.CAMERA_TELE;
          cmd = DWARF_CMD.CAMERA_TELE_START_RECORD;
          break;
        case "record_stop":
          moduleId = MODULE_ID.CAMERA_TELE;
          cmd = DWARF_CMD.CAMERA_TELE_STOP_RECORD;
          break;
        case "timelapse_start":
          cmd = isWide ? DWARF_CMD.CAMERA_WIDE_START_TIMELAPSE : DWARF_CMD.CAMERA_TELE_START_TIMELAPSE;
          break;
        case "timelapse_stop":
          cmd = isWide ? DWARF_CMD.CAMERA_WIDE_STOP_TIMELAPSE : DWARF_CMD.CAMERA_TELE_STOP_TIMELAPSE;
          break;
      }
      await this.callCommand(moduleId, cmd, Buffer.alloc(0), 5e3).catch(() => void 0);
    }
    switch (params.action) {
      case "photo":
        this.pushLog("ok", `${lensLabel} \uB2E8\uC77C \uC0AC\uC9C4 \uCD2C\uC601 \uBA85\uB839\uC744 \uC804\uC1A1\uD588\uC2B5\uB2C8\uB2E4.`);
        break;
      case "burst_start":
        this.state.isBursting = true;
        this.pushLog("ok", `${lensLabel} \uC5F0\uC0AC(Burst) \uCD2C\uC601\uC744 \uC2DC\uC791\uD588\uC2B5\uB2C8\uB2E4.`);
        break;
      case "burst_stop":
        this.state.isBursting = false;
        this.pushLog("info", `${lensLabel} \uC5F0\uC0AC(Burst) \uCD2C\uC601\uC744 \uC911\uC9C0\uD588\uC2B5\uB2C8\uB2E4.`);
        break;
      case "record_start":
        this.state.isRecording = true;
        this.pushLog("ok", `${lensLabel} 1080p \uB3D9\uC601\uC0C1 \uB179\uD654\uB97C \uC2DC\uC791\uD588\uC2B5\uB2C8\uB2E4.`);
        break;
      case "record_stop":
        this.state.isRecording = false;
        this.pushLog("info", `${lensLabel} \uB3D9\uC601\uC0C1 \uB179\uD654\uB97C \uC885\uB8CC\uD588\uC2B5\uB2C8\uB2E4.`);
        break;
      case "timelapse_start":
        this.state.isTimelapsing = true;
        this.pushLog(
          "ok",
          `${lensLabel} \uD0C0\uC784\uB7A9\uC2A4 \uC2DC\uC791 (${this.state.timelapseIntervalSec}\uCD08 \uAC04\uACA9 \xB7 \uBAA9\uD45C ${this.state.timelapseCount}\uB9E4)`
        );
        break;
      case "timelapse_stop":
        this.state.isTimelapsing = false;
        this.pushLog("info", `${lensLabel} \uD0C0\uC784\uB7A9\uC2A4\uB97C \uC911\uC9C0\uD588\uC2B5\uB2C8\uB2E4.`);
        break;
    }
    return this.getSnapshot();
  }
  async startCapture(filterKey) {
    this.ensureConnected();
    const chosenKey = filterKey || this.state.lastCaptureParams?.filterKey || this.model.filters[0].key;
    const filterOption = this.model.filters.find((f) => f.key === chosenKey);
    if (!filterOption) {
      throw new DwarfValidationError(`${this.model.name}\uC5D0\uC11C \uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uD544\uD130\uC785\uB2C8\uB2E4.`);
    }
    this.state.captureState = 1;
    this.state.stackedCount = 0;
    this.state.currentFrameCount = 0;
    const goal = this.state.lastCaptureParams?.stackCount ?? (this.state.totalFrameCount || 100);
    this.state.totalFrameCount = goal;
    this.pushLog("info", `\uB77C\uC774\uBE0C \uC2A4\uD0DC\uD0B9 \uCD2C\uC601 \uC2DC\uC791 \uC694\uCCAD (${filterOption.label})`);
    if (this.simMode) {
      if (this.simCaptureTimer) clearInterval(this.simCaptureTimer);
      this.simCaptureTimer = setInterval(() => {
        if (!this.simMode || this.state.connectionState !== "connected" || this.state.captureState !== 1) {
          if (this.simCaptureTimer) {
            clearInterval(this.simCaptureTimer);
            this.simCaptureTimer = null;
          }
          return;
        }
        this.state.currentFrameCount += 1;
        this.state.stackedCount = Math.min(goal, this.state.stackedCount + 1);
        if (this.state.sdAvailableMb !== null && this.state.sdAvailableMb > 20) {
          this.state.sdAvailableMb -= 12;
        }
        if (this.state.stackedCount >= goal) {
          this.state.captureState = 0;
          if (this.simCaptureTimer) {
            clearInterval(this.simCaptureTimer);
            this.simCaptureTimer = null;
          }
          this.pushLog("ok", `[\uC2DC\uBBAC\uB808\uC774\uC158] \uB77C\uC774\uBE0C \uC2A4\uD0DC\uD0B9 ${goal}\uC7A5 \uCD2C\uC601 \uC644\uB8CC`);
        } else {
          this.emitStatus();
        }
      }, 1200);
      return this.getSnapshot();
    }
    this.sendRaw(
      MODULE_ID.ASTRO,
      DWARF_CMD.ASTRO_START_CAPTURE_RAW_LIVE_STACKING,
      encodeReqCaptureRawLiveStacking(filterOption.index, true)
    );
    try {
      const pkt = await this.waitForPacket(DWARF_CMD.ASTRO_START_CAPTURE_RAW_LIVE_STACKING, 2500);
      const map = fieldMap(decodeWireFields(pkt.data));
      const code = toInt(map.get(1), 0);
      if (code !== 0) {
        this.state.captureState = 0;
        const msg = `\uCD2C\uC601 \uC2DC\uC791 \uAC70\uC808: ${translateDwarfError(code)}`;
        this.pushLog("error", msg);
        throw new DwarfCommandError(msg, code, 502);
      }
    } catch (err) {
      if (!(err instanceof DwarfCommandError && err.statusCode === 504)) throw err;
    }
    return this.getSnapshot();
  }
  async stopCapture() {
    this.ensureConnected();
    if (this.simCaptureTimer) {
      clearInterval(this.simCaptureTimer);
      this.simCaptureTimer = null;
    }
    if (!this.simMode) {
      this.sendRaw(
        MODULE_ID.ASTRO,
        DWARF_CMD.ASTRO_STOP_CAPTURE_RAW_LIVE_STACKING,
        Buffer.alloc(0)
      );
    }
    this.state.captureState = 0;
    this.pushLog("info", "\uB77C\uC774\uBE0C \uC2A4\uD0DC\uD0B9 \uCD2C\uC601 \uC911\uC9C0 \uC694\uCCAD \uC804\uC1A1");
    return this.getSnapshot();
  }
  async fetchDarkFrames(wide = false) {
    this.ensureConnected();
    if (this.simMode) {
      const rows2 = wide ? this.state.darkFramesWide : this.state.darkFramesTele;
      this.pushLog("info", `[\uC2DC\uBBAC\uB808\uC774\uC158] ${wide ? "\uAD11\uAC01" : "\uB9DD\uC6D0"} \uB2E4\uD06C\uD504\uB808\uC784 ${rows2.length}\uAC74 \uC870\uD68C`);
      return [...rows2];
    }
    const cmd = wide ? DWARF_CMD.ASTRO_GET_WIDE_DARK_FRAME_LIST : DWARF_CMD.ASTRO_GET_DARK_FRAME_LIST;
    const pending = this.waitForPacket(cmd, 1e4);
    this.sendRaw(MODULE_ID.ASTRO, cmd, Buffer.alloc(0));
    const pkt = await pending;
    const topFields = decodeWireFields(pkt.data);
    const rows = [];
    for (const f of topFields) {
      if (f.field === 2 && Buffer.isBuffer(f.value)) {
        const sub = fieldMap(decodeWireFields(f.value));
        rows.push({
          exp: toStr(sub.get(4)),
          gain: toStr(sub.get(5)),
          bin: toStr(sub.get(6)),
          tempC: sub.has(7) ? toInt(sub.get(7), 0) : null
        });
      }
    }
    if (wide) this.state.darkFramesWide = rows;
    else this.state.darkFramesTele = rows;
    this.pushLog("info", `${wide ? "\uAD11\uAC01" : "\uB9DD\uC6D0"} \uB2E4\uD06C\uD504\uB808\uC784 ${rows.length}\uAC74 \uC870\uD68C`);
    return rows;
  }
  async startDarkCapture(params) {
    this.ensureConnected();
    const expOption = this.model.exposures.find((e) => e.name === String(params.exposure).trim());
    if (!expOption) {
      throw new DwarfValidationError(`\uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uB2E4\uD06C\uD504\uB808\uC784 \uB178\uCD9C(${params.exposure})\uC785\uB2C8\uB2E4.`);
    }
    const gainOption = this.model.gains.find((g) => g.value === Number(params.gain));
    if (!gainOption) {
      throw new DwarfValidationError(`\uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uB2E4\uD06C\uD504\uB808\uC784 \uAC8C\uC778(${params.gain})\uC785\uB2C8\uB2E4.`);
    }
    const frames = Math.trunc(Number(params.frames));
    if (!Number.isInteger(frames) || frames < 1 || frames > 50) {
      throw new DwarfValidationError("\uB2E4\uD06C\uD504\uB808\uC784 \uB9E4\uC218\uB294 1~50\uC7A5 \uC0AC\uC774\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
    }
    this.state.darkCaptureState = 1;
    this.state.darkProgressPct = 0;
    if (this.simMode) {
      this.pushLog(
        "info",
        `[\uC2DC\uBBAC\uB808\uC774\uC158] ${params.wide ? "\uAD11\uAC01" : "\uB9DD\uC6D0"} \uB2E4\uD06C\uD504\uB808\uC784 \uCD2C\uC601 \uC2DC\uC791 (${expOption.name}s \xB7 \uAC8C\uC778 ${gainOption.value} \xB7 ${frames}\uC7A5)`
      );
      if (this.simDarkTimer) clearInterval(this.simDarkTimer);
      let step = 0;
      this.simDarkTimer = setInterval(() => {
        if (!this.simMode || this.state.connectionState !== "connected") {
          if (this.simDarkTimer) {
            clearInterval(this.simDarkTimer);
            this.simDarkTimer = null;
          }
          return;
        }
        step += 1;
        this.state.darkProgressPct = Math.min(100, step * 25);
        this.state.darkRemainingSec = Math.max(0, (4 - step) * 1);
        if (step >= 4) {
          if (this.simDarkTimer) {
            clearInterval(this.simDarkTimer);
            this.simDarkTimer = null;
          }
          this.state.darkCaptureState = 0;
          this.state.darkProgressPct = null;
          this.state.darkRemainingSec = null;
          const item = {
            exp: expOption.name,
            gain: String(gainOption.value),
            bin: "1x1",
            tempC: this.state.cmosTempTeleC ?? 24
          };
          if (params.wide) {
            this.state.darkFramesWide = [item, ...this.state.darkFramesWide];
          } else {
            this.state.darkFramesTele = [item, ...this.state.darkFramesTele];
          }
          this.pushLog("ok", "[\uC2DC\uBBAC\uB808\uC774\uC158] \uB9C8\uC2A4\uD130 \uB2E4\uD06C\uD504\uB808\uC784 \uC0DD\uC131 \uC644\uB8CC");
        } else {
          this.emitStatus();
        }
      }, 650);
      return this.getSnapshot();
    }
    const cmd = params.wide ? DWARF_CMD.ASTRO_START_CAPTURE_WIDE_RAW_DARK_WITH_PARAM : DWARF_CMD.ASTRO_START_CAPTURE_RAW_DARK_WITH_PARAM;
    this.sendRaw(
      MODULE_ID.ASTRO,
      cmd,
      encodeReqCaptureDarkFrameWithParam(expOption.index, gainOption.index, 0, frames)
    );
    this.pushLog(
      "info",
      `${params.wide ? "\uAD11\uAC01" : "\uB9DD\uC6D0"} \uB2E4\uD06C\uD504\uB808\uC784 \uCD2C\uC601 \uC2DC\uC791 (${expOption.name}s \xB7 \uAC8C\uC778 ${gainOption.value} \xB7 ${frames}\uC7A5)`
    );
    return this.getSnapshot();
  }
  async motorReset() {
    this.ensureConnected();
    this.state.motorBusy = true;
    this.pushLog("info", "\uBAA8\uD130 \uC6D0\uC810 \uB9AC\uC14B(\uD68C\uC804\uCD95/\uACE0\uB3C4\uCD95) \uC2DC\uC791...");
    try {
      if (this.simMode) {
        await this.delay(300);
        this.state.rotationLocked = false;
        this.state.rotationErrorCode = null;
        this.state.pitchErrorCode = null;
        this.state.rotationDeg = 180;
        this.state.pitchDeg = 0;
        this.pushLog("ok", "[\uC2DC\uBBAC\uB808\uC774\uC158] \uBAA8\uD130 \uC6D0\uC810 \uB9AC\uC14B \uC644\uB8CC (180.0\xB0 / 0.0\xB0)");
        return this.getSnapshot();
      }
      const rot = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_RESET,
        encodeReqMotorReset(1, false),
        9e4
      );
      const rotCode = toInt(rot.get(2), 0);
      if (rotCode === -14511) {
        this.state.rotationLocked = true;
        this.state.rotationErrorCode = -14511;
        this.pushLog("warn", "\uC801\uB3C4\uC758(EQ) \uBAA8\uB4DC\uC5D0\uC11C\uB294 \uD68C\uC804\uCD95 \uB9AC\uC14B\uC774 \uC7A0\uACA8 \uC788\uC5B4 \uAC74\uB108\uB701\uB2C8\uB2E4.");
      } else {
        this.state.rotationLocked = false;
        this.state.rotationErrorCode = null;
        this.assertReplyOk("\uD68C\uC804\uCD95 \uB9AC\uC14B", rot, 2);
      }
      await this.delay(350);
      const pitch = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_RESET,
        encodeReqMotorReset(2, true),
        9e4
      );
      this.assertReplyOk("\uACE0\uB3C4\uCD95(Pitch) \uB9AC\uC14B", pitch, 2);
      await this.delay(350);
      await this.queryMotorPositions();
      this.pushLog("ok", "\uBAA8\uD130 \uC6D0\uC810 \uB9AC\uC14B \uC644\uB8CC");
      return this.getSnapshot();
    } finally {
      this.state.motorBusy = false;
      this.emitStatus();
    }
  }
  async motorMoveTo(motorId, positionDeg) {
    this.ensureConnected();
    if (!Number.isFinite(positionDeg) || positionDeg < -360 || positionDeg > 360) {
      throw new DwarfValidationError("\uC774\uB3D9 \uBAA9\uD45C \uAC01\uB3C4\uB294 -360\xB0 ~ +360\xB0 \uBC94\uC704\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
    }
    this.state.motorBusy = true;
    this.emitStatus();
    try {
      if (this.simMode) {
        await this.delay(220);
        if (motorId === 1) this.state.rotationDeg = (positionDeg % 360 + 360) % 360;
        else this.state.pitchDeg = Math.max(0, Math.min(180, positionDeg));
        this.syncPointingFromMotorOrFallback("sim");
        this.pushLog("ok", `[\uC2DC\uBBAC\uB808\uC774\uC158] ${motorId === 1 ? "\uBC29\uC704\uCD95" : "\uACE0\uB3C4\uCD95"} ${positionDeg.toFixed(1)}\xB0 \uC774\uB3D9 \uC644\uB8CC`);
        return this.getSnapshot();
      }
      const res = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_RUN_TO,
        encodeReqMotorRunTo(motorId, positionDeg, 30, 500, 0),
        45e3
      );
      this.assertReplyOk(motorId === 1 ? "\uBC29\uC704/\uD68C\uC804\uCD95 \uC774\uB3D9" : "\uACE0\uB3C4\uCD95 \uC774\uB3D9", res, 2);
      await this.delay(280);
      await this.queryMotorPositions();
      return this.getSnapshot();
    } finally {
      this.state.motorBusy = false;
      this.emitStatus();
    }
  }
  async motorPointZenith() {
    this.ensureConnected();
    if (this.model.pitchZenith === null) {
      throw new DwarfValidationError(
        `${this.model.name} \uBAA8\uB378\uC758 \uCC9C\uC815(Zenith) \uAE30\uC900 \uBAA8\uD130 \uAC01\uB3C4\uB294 \uC544\uC9C1 \uACE0\uC815\uAC12\uC774 \uC5C6\uC5B4 \uC218\uB3D9 \uC870\uC774\uC2A4\uD2F1\uC774\uB098 \uCE98\uB9AC\uBE0C\uB808\uC774\uC158\uC73C\uB85C \uC870\uC815\uD574\uC57C \uD569\uB2C8\uB2E4.`
      );
    }
    if (!this.state.rotationLocked && this.model.rotationCenter !== null) {
      await this.motorMoveTo(1, this.model.rotationCenter);
      await this.delay(250);
    }
    await this.motorMoveTo(2, this.model.pitchZenith);
    this.pushLog("ok", "\uACBD\uD1B5 \uCC9C\uC815(\uD558\uB298 \uBC29\uD5A5) \uC815\uB82C \uC644\uB8CC");
    return this.getSnapshot();
  }
  async motorCloseBarrel() {
    this.ensureConnected();
    if (this.model.pitchClosed === null) {
      throw new DwarfValidationError(
        `${this.model.name} \uBAA8\uB378\uC758 \uACBD\uD1B5 \uB2EB\uAE30 \uAC01\uB3C4\uB294 \uC544\uC9C1 \uACE0\uC815\uAC12\uC774 \uC5C6\uC5B4 \uC9C0\uC6D0\uB418\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.`
      );
    }
    this.state.motorBusy = true;
    this.emitStatus();
    try {
      if (this.simMode) {
        await this.delay(250);
        this.state.pitchDeg = this.model.pitchClosed;
        this.syncPointingFromMotorOrFallback("sim");
        this.pushLog("ok", "[\uC2DC\uBBAC\uB808\uC774\uC158] \uACBD\uD1B5 \uB2EB\uAE30 \uC644\uB8CC");
        return this.getSnapshot();
      }
      const res = await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_RUN_TO,
        encodeReqMotorRunTo(2, this.model.pitchClosed, 30, 500, 2),
        45e3
      );
      this.assertReplyOk("\uACBD\uD1B5 \uB2EB\uAE30", res, 2);
      await this.delay(300);
      await this.queryMotorPositions();
      this.pushLog("ok", "\uACBD\uD1B5 \uB2EB\uAE30 \uC644\uB8CC");
      return this.getSnapshot();
    } finally {
      this.state.motorBusy = false;
      this.emitStatus();
    }
  }
  applySimulatedJoystickStep(angleDeg, length, dtSec) {
    const rad = angleDeg * Math.PI / 180;
    const vx = Math.cos(rad) * length;
    const vy = Math.sin(rad) * length;
    const speedDegPerSec = 24;
    const curRot = this.state.rotationDeg ?? 180;
    const curPitch = this.state.pitchDeg ?? 45;
    if (!this.state.rotationLocked) {
      const nextRot = ((curRot + vx * speedDegPerSec * dtSec) % 360 + 360) % 360;
      this.state.rotationDeg = Number(nextRot.toFixed(1));
    }
    const nextPitch = Math.max(0, Math.min(180, curPitch + vy * speedDegPerSec * dtSec));
    this.state.pitchDeg = Number(nextPitch.toFixed(1));
    this.syncPointingFromMotorOrFallback("sim");
    this.emitStatus();
  }
  async startJoystickStream(angleDeg, length) {
    this.ensureConnected();
    if (!Number.isFinite(angleDeg) || angleDeg < 0 || angleDeg > 360) {
      throw new DwarfValidationError("\uC870\uC774\uC2A4\uD2F1 \uAC01\uB3C4\uB294 0~360\xB0 \uBC94\uC704\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
    }
    if (!Number.isFinite(length) || length <= 0 || length > 1) {
      throw new DwarfValidationError("\uC870\uC774\uC2A4\uD2F1 \uAC15\uB3C4\uB294 0 \uCD08\uACFC ~ 1.0 \uC774\uD558 \uBC94\uC704\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
    }
    this.stopJoystickTimer();
    this.activeJoystickVector = { angleDeg, length, updatedAt: Date.now() };
    this.state.motorBusy = true;
    if (this.simMode) {
      this.applySimulatedJoystickStep(angleDeg, length, 0.12);
      this.joystickStreamTimer = setInterval(() => {
        const vec = this.activeJoystickVector;
        if (!vec || !this.simMode || this.state.connectionState !== "connected") {
          this.stopJoystickStreamTimerOnly();
          this.state.motorBusy = false;
          this.emitStatus();
          return;
        }
        if (Date.now() - vec.updatedAt > 3500) {
          this.activeJoystickVector = null;
          this.stopJoystickStreamTimerOnly();
          this.state.motorBusy = false;
          this.emitStatus();
          return;
        }
        this.applySimulatedJoystickStep(vec.angleDeg, vec.length, 0.12);
      }, 130);
      return this.getSnapshot();
    }
    const sendCurrent = () => {
      const vec = this.activeJoystickVector;
      if (!vec) return;
      const payload = encodeReqMotorServiceJoystick(vec.angleDeg, vec.length);
      this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK, payload);
    };
    sendCurrent();
    this.joystickStreamTimer = setInterval(() => {
      const vec = this.activeJoystickVector;
      if (!vec || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.stopJoystickStreamTimerOnly();
        this.state.motorBusy = false;
        return;
      }
      if (Date.now() - vec.updatedAt > 3500) {
        this.activeJoystickVector = null;
        this.stopJoystickStreamTimerOnly();
        this.state.motorBusy = false;
        try {
          this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP, Buffer.alloc(0));
        } catch {
        }
        this.emitStatus();
        return;
      }
      try {
        sendCurrent();
      } catch {
        this.stopJoystickStreamTimerOnly();
      }
    }, 140);
    this.emitStatus();
    return this.getSnapshot();
  }
  async stopJoystickStream() {
    this.ensureConnected();
    this.activeJoystickVector = null;
    this.stopJoystickStreamTimerOnly();
    if (!this.simMode) {
      try {
        await this.callCommand(
          MODULE_ID.MOTOR,
          DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP,
          Buffer.alloc(0),
          1200
        );
      } catch {
      }
      await this.delay(250);
      await this.queryMotorPositions().catch(() => void 0);
    }
    this.state.motorBusy = false;
    this.emitStatus();
    return this.getSnapshot();
  }
  async motorJoystick(angleDeg, length, durationMs = 450) {
    this.ensureConnected();
    if (!Number.isFinite(angleDeg) || angleDeg < 0 || angleDeg > 360) {
      throw new DwarfValidationError("\uC870\uC774\uC2A4\uD2F1 \uAC01\uB3C4\uB294 0~360\xB0 \uBC94\uC704\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
    }
    if (!Number.isFinite(length) || length <= 0 || length > 1) {
      throw new DwarfValidationError("\uC870\uC774\uC2A4\uD2F1 \uAC15\uB3C4\uB294 0 \uCD08\uACFC ~ 1.0 \uC774\uD558 \uBC94\uC704\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
    }
    const clampedMs = Math.max(100, Math.min(3e3, Math.trunc(durationMs)));
    this.stopJoystickTimer();
    this.state.motorBusy = true;
    this.emitStatus();
    try {
      if (this.simMode) {
        await this.delay(Math.min(250, clampedMs));
        this.applySimulatedJoystickStep(angleDeg, length, clampedMs / 1e3);
        return this.getSnapshot();
      }
      const payload = encodeReqMotorServiceJoystick(angleDeg, length);
      this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK, payload);
      await new Promise((resolve) => {
        const started = Date.now();
        this.joystickTimer = setInterval(() => {
          if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            this.stopJoystickTimer();
            resolve();
            return;
          }
          if (Date.now() - started >= clampedMs) {
            this.stopJoystickTimer();
            resolve();
            return;
          }
          try {
            this.sendRaw(MODULE_ID.MOTOR, DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK, payload);
          } catch {
            this.stopJoystickTimer();
            resolve();
          }
        }, 120);
      });
      await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP,
        Buffer.alloc(0),
        1200
      ).catch(() => void 0);
      await this.delay(250);
      await this.queryMotorPositions().catch(() => void 0);
      return this.getSnapshot();
    } finally {
      this.state.motorBusy = false;
      this.emitStatus();
    }
  }
  async motorStopAll() {
    this.ensureConnected();
    this.activeJoystickVector = null;
    this.stopJoystickTimer();
    if (!this.simMode) {
      await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_SERVICE_JOYSTICK_STOP,
        Buffer.alloc(0),
        1e3
      ).catch(() => void 0);
      await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_STOP,
        encodeReqMotorStop(1),
        1200
      ).catch(() => void 0);
      await this.callCommand(
        MODULE_ID.MOTOR,
        DWARF_CMD.STEP_MOTOR_STOP,
        encodeReqMotorStop(2),
        1200
      ).catch(() => void 0);
      this.pushLog("info", "\uBAA8\uD130 \uC815\uC9C0 \uBA85\uB839 \uD655\uC778 \uC644\uB8CC");
      await this.delay(250);
      await this.queryMotorPositions().catch(() => void 0);
    } else {
      this.pushLog("info", "[\uC2DC\uBBAC\uB808\uC774\uC158] \uBAA8\uD130 \uC815\uC9C0 \uC644\uB8CC");
    }
    this.state.motorBusy = false;
    this.emitStatus();
    return this.getSnapshot();
  }
  async rebootDevice() {
    this.ensureConnected();
    const modelName = this.state.modelName || this.model.name;
    this.activeJoystickVector = null;
    this.stopJoystickTimer();
    this.stopFocusTimers();
    this.stopGotoTimers();
    this.emit("abortStreams");
    if (this.simMode) {
      this.pushLog("info", `[\uC2DC\uBBAC\uB808\uC774\uC158] ${modelName} \uC804\uC6D0 \uC7AC\uBD80\uD305 \uBA85\uB839 \uC804\uC1A1...`);
      await this.delay(260);
      this.pushLog("info", `[\uC2DC\uBBAC\uB808\uC774\uC158] ${modelName} \uC7AC\uBD80\uD305\uC744 \uC2DC\uC791\uD558\uC5EC \uC5F0\uACB0\uC744 \uC885\uB8CC\uD569\uB2C8\uB2E4.`);
      return this.disconnect(false, false);
    }
    this.pushLog("info", `${modelName} \uC804\uC6D0 \uC7AC\uBD80\uD305(13505) \uBA85\uB839 \uC804\uC1A1 \uC911...`);
    try {
      await this.callCommand(
        MODULE_ID.RGB_POWER,
        DWARF_CMD.RGB_POWER_REBOOT,
        Buffer.alloc(0),
        2500
      );
      this.pushLog("info", `${modelName} \uC7AC\uBD80\uD305 \uBA85\uB839 \uC751\uB2F5 \uC218\uC2E0 \u2014 \uC7A5\uCE58\uAC00 \uC7AC\uC2DC\uC791\uB429\uB2C8\uB2E4.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.pushLog("info", `${modelName} \uC7AC\uBD80\uD305 \uBA85\uB839 \uC804\uC1A1 \uC644\uB8CC (${msg})`);
    }
    await this.delay(250);
    return this.disconnect(false, false);
  }
  async powerDownDevice() {
    this.ensureConnected();
    const modelName = this.state.modelName || this.model.name;
    this.activeJoystickVector = null;
    this.stopJoystickTimer();
    this.stopFocusTimers();
    this.stopGotoTimers();
    this.emit("abortStreams");
    if (this.simMode) {
      this.pushLog("info", `[\uC2DC\uBBAC\uB808\uC774\uC158] ${modelName} \uC804\uC6D0 \uB044\uAE30 \uBA85\uB839 \uC804\uC1A1...`);
      await this.delay(260);
      this.pushLog("info", `[\uC2DC\uBBAC\uB808\uC774\uC158] ${modelName} \uC804\uC6D0\uC744 \uC885\uB8CC\uD558\uACE0 \uC5F0\uACB0\uC744 \uD574\uC81C\uD569\uB2C8\uB2E4.`);
      return this.disconnect(false, false);
    }
    this.pushLog("info", `${modelName} \uC804\uC6D0 \uB044\uAE30(13502) \uBA85\uB839 \uC804\uC1A1 \uC911...`);
    try {
      await this.callCommand(
        MODULE_ID.RGB_POWER,
        DWARF_CMD.RGB_POWER_POWER_DOWN,
        Buffer.alloc(0),
        2500
      );
      this.pushLog("info", `${modelName} \uC804\uC6D0 \uB044\uAE30 \uBA85\uB839 \uC751\uB2F5 \uC218\uC2E0 \u2014 \uC7A5\uCE58\uAC00 \uC885\uB8CC\uB429\uB2C8\uB2E4.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.pushLog("info", `${modelName} \uC804\uC6D0 \uB044\uAE30 \uBA85\uB839 \uC804\uC1A1 \uC644\uB8CC (${msg})`);
    }
    await this.delay(250);
    return this.disconnect(false, false);
  }
  async fetchAlbumPhotos() {
    this.ensureConnected();
    if (this.simMode) {
      const target = this.state.activeTargetName || "M42_Orion";
      const safeName = target.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "AstroTarget";
      return [
        {
          id: `sim_${safeName}_1`,
          fileName: `${this.model.namePrefix}${safeName}_stack_${this.state.stackedCount || 24}f.png`,
          title: `${target} \uB77C\uC774\uBE0C \uC2A4\uD0DC\uD0B9 (${this.state.stackedCount || 24}\uD504\uB808\uC784)`,
          mediaType: "image",
          capturedAt: Date.now() - 12e4,
          simulated: true
        },
        {
          id: "sim_M31_Andromeda",
          fileName: `${this.model.namePrefix}M31_Andromeda_30s_G80.png`,
          title: "M31 \uC548\uB4DC\uB85C\uBA54\uB2E4 \uC740\uD558 (\uC2DC\uBBAC\uB808\uC774\uC158 \uC0D8\uD50C)",
          mediaType: "image",
          capturedAt: Date.now() - 9e5,
          simulated: true
        }
      ];
    }
    const host = this.state.host;
    if (!host) return [];
    const candidateEndpoints = ["/getMediaList", "/album/list", "/media/list", "/getAlbumList"];
    for (const ep of candidateEndpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const resp = await fetch(`http://${host}:${API_PORT}${ep}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mediaType: 0, pageIndex: 0, pageSize: 30 }),
          signal: controller.signal
        });
        if (!resp.ok) continue;
        const json = await resp.json();
        const rawList = Array.isArray(json?.data) ? json.data : json?.data && typeof json.data === "object" && Array.isArray(json.data.list) ? json.data.list : Array.isArray(json.list) ? json.list : null;
        if (!rawList) continue;
        const items = [];
        for (let i = 0; i < rawList.length; i++) {
          const row = rawList[i];
          if (!row || typeof row !== "object") continue;
          const filePath = String(
            row.filePath || row.path || row.url || row.mediaUrl || row.fileName || row.name || ""
          ).trim();
          const fileName = String(row.fileName || row.name || filePath.split("/").pop() || `dwarf_${i + 1}.jpg`).trim();
          const downloadUrl = filePath.startsWith("http") ? filePath : filePath ? `http://${host}:${API_PORT}${filePath.startsWith("/") ? "" : "/"}${filePath}` : void 0;
          const thumbRaw = typeof row.thumbnail === "string" ? row.thumbnail : typeof row.thumbUrl === "string" ? row.thumbUrl : "";
          const thumbnailUrl = thumbRaw ? thumbRaw.startsWith("http") ? thumbRaw : `http://${host}:${API_PORT}${thumbRaw.startsWith("/") ? "" : "/"}${thumbRaw}` : void 0;
          items.push({
            id: String(row.id ?? `${i}_${fileName}`),
            fileName,
            title: String(row.title || row.targetName || fileName),
            mediaType: /\.fits?$/i.test(fileName) ? "fits" : "image",
            thumbnailUrl,
            downloadUrl,
            sizeBytes: typeof row.fileSize === "number" ? row.fileSize : void 0,
            capturedAt: typeof row.createTime === "number" ? row.createTime : void 0
          });
        }
        return items;
      } catch {
      } finally {
        clearTimeout(timer);
      }
    }
    return [];
  }
  async openCameraStream(channel, applySavedParams = false) {
    this.ensureConnected();
    if (this.simMode) return;
    if (channel === "both") {
      await this.openCameraStream("tele", applySavedParams);
      await this.delay(180);
      await this.openCameraStream("wide", applySavedParams);
      return;
    }
    const existing = this.cameraOpenInFlight.get(channel);
    if (existing) {
      await existing;
      return;
    }
    const task = (async () => {
      try {
        await this.callCommand(
          MODULE_ID.DEVICE_CONFIG,
          DWARF_CMD.DEVICE_CONFIG_ENTER_CAMERA,
          encodeReqEnterCamera(1),
          3500
        ).catch(() => void 0);
        await this.delay(160);
        const openModule = channel === "wide" ? MODULE_ID.CAMERA_WIDE : MODULE_ID.CAMERA_TELE;
        const openCmd = channel === "wide" ? DWARF_CMD.CAMERA_WIDE_OPEN_CAMERA : DWARF_CMD.CAMERA_TELE_OPEN_CAMERA;
        const openPayload = channel === "wide" ? Buffer.alloc(0) : encodeReqOpenCamera(false, 1);
        await this.callCommand(openModule, openCmd, openPayload, 3500).catch(() => void 0);
        await this.delay(220);
        if (applySavedParams) {
          if (channel === "tele") {
            const teleCfg = this.resolveTeleParamsForModel(
              this.state.lastCaptureParams ? {
                exposure: this.state.lastCaptureParams.exposureName,
                expMode: this.state.lastCaptureParams.expMode,
                gain: this.state.lastCaptureParams.gain,
                filterKey: this.state.lastCaptureParams.filterKey,
                stackCount: this.state.lastCaptureParams.stackCount
              } : this.pendingInitTeleParams
            );
            await this.setCaptureParams(teleCfg, true).catch(() => void 0);
          } else {
            const wideCfg = this.resolveWideParamsForModel(
              this.state.lastWideCaptureParams ? {
                exposure: this.state.lastWideCaptureParams.exposureName,
                expMode: this.state.lastWideCaptureParams.expMode,
                gain: this.state.lastWideCaptureParams.gain,
                stackCount: this.state.lastWideCaptureParams.stackCount
              } : this.pendingInitWideParams
            );
            await this.setWideCaptureParams(wideCfg, true).catch(() => void 0);
          }
        }
        await this.delay(320);
      } catch {
      } finally {
        this.cameraOpenInFlight.delete(channel);
      }
    })();
    this.cameraOpenInFlight.set(channel, task);
    await task;
  }
  getStreamCandidateUrls(channel) {
    this.ensureConnected();
    if (this.simMode || !this.state.host) return [];
    const host = this.state.host;
    if (channel === "wide") {
      return [
        `http://${host}:${STREAM_PORT}/secondstream`,
        `http://${host}:${STREAM_PORT}/thirdstream`
      ];
    }
    return [`http://${host}:${STREAM_PORT}/mainstream`];
  }
  getStreamTimeoutMs(channel) {
    const expName = channel === "wide" ? this.state.lastWideCaptureParams?.exposureName : this.state.lastCaptureParams?.exposureName;
    const list = channel === "wide" ? this.model.wideExposures : this.model.exposures;
    const matched = expName ? list.find((e) => e.name === expName) : null;
    const expSec = matched ? matched.seconds : 1;
    return Math.max(8e3, Math.min(45e3, Math.round(expSec * 1e3 + 6e3)));
  }
  async downloadAlbumUrl(rawUrl) {
    this.ensureConnected();
    const host = this.state.host;
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new DwarfValidationError("\uC720\uD6A8\uD55C DWARF \uBBF8\uB514\uC5B4 URL\uC774 \uC544\uB2D9\uB2C8\uB2E4.");
    }
    if (!host || parsed.hostname !== host || parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new DwarfValidationError("\uC5F0\uACB0\uB41C DWARF \uB9DD\uC6D0\uACBD \uC8FC\uC18C\uC758 \uD30C\uC77C\uB9CC \uB2E4\uC6B4\uB85C\uB4DC\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4.");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15e3);
    try {
      const resp = await fetch(parsed.toString(), { signal: controller.signal });
      if (!resp.ok) {
        throw new DwarfCommandError(`\uB9DD\uC6D0\uACBD \uC0AC\uC9C4 \uB2E4\uC6B4\uB85C\uB4DC \uC2E4\uD328 (${resp.status})`, void 0, 502);
      }
      const arr = await resp.arrayBuffer();
      const contentType = resp.headers.get("content-type") || "image/jpeg";
      return { buffer: Buffer.from(arr), contentType };
    } finally {
      clearTimeout(timer);
    }
  }
  stopJoystickStreamTimerOnly() {
    if (this.joystickStreamTimer) {
      clearInterval(this.joystickStreamTimer);
      this.joystickStreamTimer = null;
    }
  }
  stopJoystickTimer() {
    this.stopJoystickStreamTimerOnly();
    if (this.joystickTimer) {
      clearInterval(this.joystickTimer);
      this.joystickTimer = null;
    }
  }
  stopFocusTimers() {
    this.focusCancelToken += 1;
    this.activeFocusDirection = null;
    if (this.focusStreamWatchdog) {
      clearTimeout(this.focusStreamWatchdog);
      this.focusStreamWatchdog = null;
    }
  }
};
var dwarfScopeManager = new DwarfScopeManager();

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
function parseCliArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith("-")) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const eqArg = process.argv.find((a) => a.startsWith(prefix));
  return eqArg ? eqArg.slice(prefix.length) : void 0;
}
var cliPort = Number(parseCliArg("--port"));
var envPort = Number(process.env.PORT);
var nginxPort = Number(process.env.NGINX_PORT);
var defaultAppPort = Number(process.env.DEFAULT_APP_PORT) || 3e3;
var PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort ? envPort : defaultAppPort;
var HOST = parseCliArg("--host") || process.env.NOXCHART_HOST || process.env.HOST || "0.0.0.0";
var IS_PROD = process.env.NODE_ENV === "production";
var PUBLIC_DATA_DIR = process.env.NOXCHART_PUBLIC_DATA_DIR ? path.resolve(process.env.NOXCHART_PUBLIC_DATA_DIR) : path.resolve(__dirname, "public", "data");
var DOWNLOADS_ROOT_DIR = process.env.NOXCHART_DOWNLOADS_DIR ? path.resolve(process.env.NOXCHART_DOWNLOADS_DIR) : path.resolve(PUBLIC_DATA_DIR, "downloads");
var DOWNLOADS_STARS_DIR = path.join(DOWNLOADS_ROOT_DIR, "stars");
var DOWNLOADS_ASTEROIDS_DIR = path.join(DOWNLOADS_ROOT_DIR, "asteroids");
var DOWNLOADS_COMETS_DIR = path.join(DOWNLOADS_ROOT_DIR, "comets");
var DOWNLOADS_LUNA_DIR = path.join(DOWNLOADS_ROOT_DIR, "luna");
var DEFAULT_DWARF_PHOTOS_DIR = path.join(DOWNLOADS_ROOT_DIR, "dwarf-photos");
var DWARF_SETTINGS_DISK_PATH = path.join(DOWNLOADS_ROOT_DIR, "dwarf-settings.json");
var ASTEROIDS_DISK_PATH = path.join(DOWNLOADS_ASTEROIDS_DIR, "mpc-bright-asteroids.json");
var COMETS_DISK_PATH = path.join(DOWNLOADS_COMETS_DIR, "mpc-comets.json");
var STAR_PACK_FILENAME_RE = /^noxchart_stars_tier[1-6]\.noxstars$/;
function ensureDownloadDirs() {
  try {
    fs.mkdirSync(DOWNLOADS_STARS_DIR, { recursive: true });
    fs.mkdirSync(DOWNLOADS_ASTEROIDS_DIR, { recursive: true });
    fs.mkdirSync(DOWNLOADS_COMETS_DIR, { recursive: true });
    fs.mkdirSync(DOWNLOADS_LUNA_DIR, { recursive: true });
    fs.mkdirSync(DEFAULT_DWARF_PHOTOS_DIR, { recursive: true });
  } catch {
  }
}
function writeFileAtomic(filePath, data) {
  try {
    ensureDownloadDirs();
    const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch {
    return false;
  }
}
function readJsonDiskFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
function refreshStarsDiskManifest() {
  try {
    ensureDownloadDirs();
    const entries = fs.readdirSync(DOWNLOADS_STARS_DIR).filter((name) => STAR_PACK_FILENAME_RE.test(name)).sort().map((fileName) => {
      const full = path.join(DOWNLOADS_STARS_DIR, fileName);
      const stat = fs.statSync(full);
      const match = fileName.match(/tier([1-6])/);
      return {
        fileName,
        tier: match ? Number(match[1]) : 0,
        byteLength: stat.size,
        savedAt: Math.round(stat.mtimeMs)
      };
    });
    writeFileAtomic(
      path.join(DOWNLOADS_STARS_DIR, "manifest.json"),
      JSON.stringify({ format: "noxchart-stars-v1", updatedAt: Date.now(), packs: entries }, null, 2)
    );
  } catch {
  }
}
ensureDownloadDirs();
var DATA_ASSET_CACHE = /* @__PURE__ */ new Map();
var coreBundleAsset = null;
function getGzippedDataFile(relPath) {
  const safeRel = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const fullPath = path.resolve(PUBLIC_DATA_DIR, safeRel);
  if (!fullPath.startsWith(PUBLIC_DATA_DIR + path.sep)) return null;
  const cached = DATA_ASSET_CACHE.get(safeRel);
  if (cached) return cached;
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return null;
  const raw = fs.readFileSync(fullPath);
  const gzip = zlib.gzipSync(raw, { level: 6 });
  const asset = { raw, gzip };
  DATA_ASSET_CACHE.set(safeRel, asset);
  return asset;
}
function getCoreBundleAsset() {
  if (coreBundleAsset) return coreBundleAsset;
  try {
    const readJsonText = (name) => {
      const p = path.join(PUBLIC_DATA_DIR, name);
      return fs.existsSync(p) ? fs.readFileSync(p, "utf-8") : "[]";
    };
    const combinedJson = `{"starsBright":${readJsonText("stars-bright.json")},"dsosBright":${readJsonText("dsos-bright.json")},"caldwell":${readJsonText("caldwell.json")},"constellations":${readJsonText("constellations.json")},"milkyWay":${readJsonText("milkyway.json")},"nebulaContours":${readJsonText("nebula-contours.json")},"darkNebulae":${readJsonText("dark-nebulae.json")},"constellationBoundaries":${readJsonText("constellation-boundaries.json")}}`;
    const raw = Buffer.from(combinedJson, "utf-8");
    const gzip = zlib.gzipSync(raw, { level: 6 });
    coreBundleAsset = { raw, gzip };
    return coreBundleAsset;
  } catch {
    return null;
  }
}
var hipAllIndex = null;
function getHipIndex() {
  if (hipAllIndex) return hipAllIndex;
  const byHip = /* @__PURE__ */ new Map();
  const readArr = (rel) => {
    const full = path.join(PUBLIC_DATA_DIR, rel);
    if (!fs.existsSync(full)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(full, "utf-8"));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
  for (const r of readArr("stars-bright.json")) {
    const hip = Number(r[0]);
    if (!Number.isFinite(hip)) continue;
    const tuple = [
      hip,
      Number(r[1]),
      Number(r[2]),
      Number(r[3]),
      Number(r[4]),
      String(r[5] ?? ""),
      String(r[6] ?? ""),
      String(r[7] ?? ""),
      String(r[8] ?? "")
    ];
    if (r[9]) tuple.push(String(r[9]));
    byHip.set(hip, tuple);
  }
  const addCompact = (rows, hasExtendedMeta = false) => {
    for (const r of rows) {
      const hip = Number(r[0]);
      if (!Number.isFinite(hip) || byHip.has(hip)) continue;
      if (hasExtendedMeta && r.length > 5) {
        const flam = String(r[5] ?? "");
        const con = String(r[6] ?? "");
        const bayer = String(r[7] ?? "") || flam;
        const name = String(r[8] ?? "");
        const koName = String(r[9] ?? "");
        const tuple = [
          hip,
          Number(r[1]),
          Number(r[2]),
          Number(r[3]),
          Number(r[4]),
          name,
          koName,
          bayer,
          con
        ];
        if (flam && flam !== bayer) tuple.push(flam);
        byHip.set(hip, tuple);
      } else {
        byHip.set(hip, [
          hip,
          Number(r[1]),
          Number(r[2]),
          Number(r[3]),
          Number(r[4]),
          "",
          "",
          "",
          ""
        ]);
      }
    }
  };
  addCompact(readArr("stars-deep.json"), true);
  const ultraDir = path.join(PUBLIC_DATA_DIR, "stars-ultra");
  if (fs.existsSync(ultraDir)) {
    for (const file of fs.readdirSync(ultraDir)) {
      if (file.endsWith(".json")) {
        addCompact(readArr(path.join("stars-ultra", file)));
      }
    }
  }
  const list = Array.from(byHip.values()).sort((a, b) => a[3] - b[3]);
  hipAllIndex = { byHip, list };
  return hipAllIndex;
}
function sendJsonAsset(req, res, asset) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=86400");
  const acceptEncoding = String(req.headers["accept-encoding"] || "");
  if (acceptEncoding.includes("gzip")) {
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Vary", "Accept-Encoding");
    res.end(asset.gzip);
  } else {
    res.end(asset.raw);
  }
}
var GAIA_CACHE = /* @__PURE__ */ new Map();
var GAIA_TILE_CACHE = /* @__PURE__ */ new Map();
var MAX_CACHE_ENTRIES = 480;
var CACHE_TTL_MS = 1e3 * 60 * 120;
function quantizeConeParams(ra, dec, radius, magLimit) {
  const step = radius <= 0.06 ? 0.01 : radius <= 0.25 ? 0.05 : radius <= 1.2 ? 0.25 : 0.5;
  const qRa = (Math.round(ra / step) * step % 360 + 360) % 360;
  const qDec = Math.max(-90, Math.min(90, Math.round(dec / step) * step));
  const qRad = radius <= 0.06 ? Math.ceil(radius * 50) / 50 : radius <= 0.25 ? Math.ceil(radius * 20) / 20 : Math.ceil(radius * 4) / 4;
  const qMag = Math.ceil(magLimit * 2) / 2;
  return { qRa, qDec, qRad, qMag };
}
function getCacheKey(qRa, qDec, qRad, qMag, qMinMag = 8.3) {
  return `${qRa.toFixed(3)}_${qDec.toFixed(3)}_${qRad.toFixed(3)}_${qMinMag.toFixed(2)}_${qMag.toFixed(1)}`;
}
function setMapLruCache(cache, key, entry) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { ...entry, fetchedAt: Date.now() });
}
function angularDistDegServer(ra1, dec1, ra2, dec2) {
  const toRad = Math.PI / 180;
  const a1 = ra1 * toRad;
  const d1 = dec1 * toRad;
  const a2 = ra2 * toRad;
  const d2 = dec2 * toRad;
  const c = Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(a1 - a2);
  return Math.acos(Math.max(-1, Math.min(1, c))) * (180 / Math.PI);
}
function parseGaiaVotableTuples(xml, hasSourceId, keepFullId = false) {
  if (!xml || xml.includes('value="ERROR"')) return null;
  const stars = [];
  const trRegex = /<TR>([\s\S]*?)<\/TR>/g;
  const tdRegex = /<TD>([^<]*)<\/TD>/g;
  let trMatch;
  let idx = 0;
  while ((trMatch = trRegex.exec(xml)) !== null) {
    const trBody = trMatch[1];
    const cols = [];
    tdRegex.lastIndex = 0;
    let tdMatch;
    while ((tdMatch = tdRegex.exec(trBody)) !== null) {
      cols.push(tdMatch[1].trim());
    }
    const offset = hasSourceId ? 1 : 0;
    if (cols.length < offset + 3) continue;
    const sid = hasSourceId ? cols[0] || String(idx) : String(idx);
    const sRa = Number(cols[offset]);
    const sDec = Number(cols[offset + 1]);
    const gMag = Number(cols[offset + 2]);
    const bpRpRaw = cols.length > offset + 3 && cols[offset + 3] !== "" ? Number(cols[offset + 3]) : NaN;
    const bpRp = Number.isFinite(bpRpRaw) ? bpRpRaw : 0.8;
    if (!Number.isFinite(sRa) || !Number.isFinite(sDec) || !Number.isFinite(gMag)) continue;
    const bvApprox = Math.max(-0.35, Math.min(2.2, (bpRp - 0.15) * 0.78));
    stars.push([
      keepFullId ? sid : sid.slice(-8),
      Number(sRa.toFixed(5)),
      Number(sDec.toFixed(5)),
      Number(gMag.toFixed(2)),
      Number(bvApprox.toFixed(2))
    ]);
    idx++;
  }
  return stars;
}
async function queryGaiaAipTap(adql, hasSourceId, timeoutMs = 22e3, keepFullId = false) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch("https://gaia.aip.de/tap/sync", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        REQUEST: "doQuery",
        LANG: "ADQL",
        QUERY: adql
      })
    });
    clearTimeout(timeout);
    if (!upstream.ok) return null;
    const xml = await upstream.text();
    if (!xml.includes("<VOTABLE")) return null;
    return parseGaiaVotableTuples(xml, hasSourceId, keepFullId);
  } catch {
    clearTimeout(timeout);
    return null;
  }
}
async function queryGaiaEsaTap(adql, timeoutMs = 12e3, keepFullId = false) {
  const tapUrl = "https://gea.esac.esa.int/tap-server/tap/sync?" + new URLSearchParams({
    REQUEST: "doQuery",
    LANG: "ADQL",
    FORMAT: "json",
    QUERY: adql
  }).toString();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch(tapUrl, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    clearTimeout(timeout);
    if (!upstream.ok) return null;
    const ct = upstream.headers.get("content-type") || "";
    if (ct.includes("text/html")) return null;
    const text = await upstream.text();
    if (text.trimStart().startsWith("<")) return null;
    const payload = JSON.parse(text);
    const rows = Array.isArray(payload.data) ? payload.data : [];
    const stars = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const sid = String(row[0] ?? i);
      const sRa = Number(row[1]);
      const sDec = Number(row[2]);
      const gMag = Number(row[3]);
      const bpRp = row[4] !== null && Number.isFinite(Number(row[4])) ? Number(row[4]) : 0.8;
      if (!Number.isFinite(sRa) || !Number.isFinite(sDec) || !Number.isFinite(gMag)) continue;
      const bvApprox = Math.max(-0.35, Math.min(2.2, (bpRp - 0.15) * 0.78));
      stars.push([
        keepFullId ? sid : sid.slice(-8),
        Number(sRa.toFixed(5)),
        Number(sDec.toFixed(5)),
        Number(gMag.toFixed(2)),
        Number(bvApprox.toFixed(2))
      ]);
    }
    return stars;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}
function parseGaiaCsvTuples(csv, keepFullId = true) {
  if (!csv || csv.trimStart().startsWith("<")) return null;
  const lines = csv.split(/\r?\n/);
  if (lines.length < 2) return [];
  const header = lines[0].toLowerCase().split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  const hasSeparateBpRp = header.includes("phot_bp_mean_mag") && header.includes("phot_rp_mean_mag");
  const stars = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split(",");
    if (cols.length < 4) continue;
    const sid = cols[0].trim().replace(/^"|"$/g, "");
    const sRa = Number(cols[1]);
    const sDec = Number(cols[2]);
    const gMag = Number(cols[3]);
    if (!sid || !Number.isFinite(sRa) || !Number.isFinite(sDec) || !Number.isFinite(gMag)) continue;
    let bpRp = 0.8;
    if (hasSeparateBpRp && cols.length >= 6) {
      const bp = cols[4].trim() !== "" ? Number(cols[4]) : NaN;
      const rp = cols[5].trim() !== "" ? Number(cols[5]) : NaN;
      if (Number.isFinite(bp) && Number.isFinite(rp)) bpRp = bp - rp;
    } else if (cols.length >= 5 && cols[4].trim() !== "") {
      const parsedBpRp = Number(cols[4]);
      if (Number.isFinite(parsedBpRp)) bpRp = parsedBpRp;
    }
    const bvApprox = Math.max(-0.35, Math.min(2.2, (bpRp - 0.15) * 0.78));
    stars.push([
      keepFullId ? sid : sid.slice(-8),
      Number(sRa.toFixed(5)),
      Number(sDec.toFixed(5)),
      Number(gMag.toFixed(2)),
      Number(bvApprox.toFixed(2))
    ]);
  }
  return stars;
}
async function queryGaiaAriTap(adql, timeoutMs = 18e3, keepFullId = true) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch("https://gaia.ari.uni-heidelberg.de/tap/sync", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        REQUEST: "doQuery",
        LANG: "ADQL",
        FORMAT: "csv",
        QUERY: adql
      })
    });
    clearTimeout(timeout);
    if (!upstream.ok) return null;
    const csv = await upstream.text();
    return parseGaiaCsvTuples(csv, keepFullId);
  } catch {
    clearTimeout(timeout);
    return null;
  }
}
async function queryGaiaIrsaTap(adqlOnGaiaSource, timeoutMs = 2e4, keepFullId = true) {
  const irsaAdql = adqlOnGaiaSource.replace(/gaiadr3\.gaia_source/gi, "gaia_dr3_source");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch("https://irsa.ipac.caltech.edu/TAP/sync", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        REQUEST: "doQuery",
        LANG: "ADQL",
        QUERY: irsaAdql
      })
    });
    clearTimeout(timeout);
    if (!upstream.ok) return null;
    const xml = await upstream.text();
    if (!xml.includes("<VOTABLE")) return null;
    return parseGaiaVotableTuples(xml, true, keepFullId);
  } catch {
    clearTimeout(timeout);
    return null;
  }
}
async function queryGaiaGavoTapRaw(adql, timeoutMs = 18e3, keepFullId = true) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch("https://dc.g-vo.org/tap/sync", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        REQUEST: "doQuery",
        LANG: "ADQL",
        FORMAT: "csv",
        QUERY: adql
      })
    });
    clearTimeout(timeout);
    if (!upstream.ok) return null;
    const csv = await upstream.text();
    return parseGaiaCsvTuples(csv, keepFullId);
  } catch {
    clearTimeout(timeout);
    return null;
  }
}
async function queryGaiaGavoBox(cRaMin, cRaMax, cDecMin, cDecMax, cMagMin, cMagMax, maxRows) {
  const raSpan = cRaMax - cRaMin;
  const decSpan = cDecMax - cDecMin;
  const raSubs = Math.max(1, Math.ceil(raSpan / 30));
  const decSubs = Math.max(1, Math.ceil(decSpan / 30));
  const perSubLimit = Math.max(1e3, Math.ceil(maxRows / (raSubs * decSubs)) + 500);
  const all = [];
  let anySucceeded = false;
  for (let d = 0; d < decSubs; d++) {
    const d0 = cDecMin + decSpan * d / decSubs;
    const d1 = d === decSubs - 1 ? cDecMax : cDecMin + decSpan * (d + 1) / decSubs;
    const dOp = d1 >= 89.99 ? "<=" : "<";
    for (let r = 0; r < raSubs; r++) {
      const r0 = cRaMin + raSpan * r / raSubs;
      const r1 = r === raSubs - 1 ? cRaMax : cRaMin + raSpan * (r + 1) / raSubs;
      const rOp = r1 >= 359.99 ? "<=" : "<";
      let spatialClause;
      if (d1 >= 85) {
        const capRad = Math.min(45, 90 - d0 + 0.5);
        spatialClause = `1=CONTAINS(POINT('', ra, dec), CIRCLE('', 0, 90, ${capRad.toFixed(2)}))`;
      } else if (d0 <= -85) {
        const capRad = Math.min(45, 90 + d1 + 0.5);
        spatialClause = `1=CONTAINS(POINT('', ra, dec), CIRCLE('', 0, -90, ${capRad.toFixed(2)}))`;
      } else {
        const pD0 = Math.max(-89.8, d0 - 1.5);
        const pD1 = Math.min(89.8, d1 + 1.5);
        spatialClause = `1=CONTAINS(POINT('', ra, dec), POLYGON('', ${r0.toFixed(3)}, ${pD0.toFixed(
          3
        )}, ${r1.toFixed(3)}, ${pD0.toFixed(3)}, ${r1.toFixed(3)}, ${pD1.toFixed(
          3
        )}, ${r0.toFixed(3)}, ${pD1.toFixed(3)}))`;
      }
      const adql = `SELECT TOP ${perSubLimit} source_id, ra, dec, phot_g_mean_mag, phot_bp_mean_mag, phot_rp_mean_mag FROM gaia.dr3lite WHERE ${spatialClause} AND ra >= ${r0.toFixed(4)} AND ra ${rOp} ${r1.toFixed(4)} AND dec >= ${d0.toFixed(4)} AND dec ${dOp} ${d1.toFixed(4)} AND phot_g_mean_mag > ${cMagMin.toFixed(2)} AND phot_g_mean_mag <= ${cMagMax.toFixed(2)}`;
      const sub = await queryGaiaGavoTapRaw(adql, 18e3, true);
      if (sub) {
        anySucceeded = true;
        for (let i = 0; i < sub.length; i++) all.push(sub[i]);
      }
    }
  }
  return anySucceeded ? all : null;
}
async function queryGaiaTap(adql, timeoutMs = 15e3) {
  const ari = await queryGaiaAriTap(adql, Math.min(timeoutMs, 9e3), true);
  if (ari) return ari;
  const irsa = await queryGaiaIrsaTap(adql, Math.min(timeoutMs, 9e3), true);
  if (irsa) return irsa;
  const aip = await queryGaiaAipTap(adql, true, Math.min(timeoutMs, 9e3), true);
  if (aip) return aip;
  const gavoAdql = adql.replace(/phot_g_mean_mag\s*,\s*bp_rp/gi, "phot_g_mean_mag, phot_bp_mean_mag, phot_rp_mean_mag").replace(/gaiadr3\.gaia_source/gi, "gaia.dr3lite");
  const gavo = await queryGaiaGavoTapRaw(gavoAdql, Math.min(timeoutMs, 9e3), true);
  if (gavo) return gavo;
  return queryGaiaEsaTap(adql, Math.min(timeoutMs, 8e3), true);
}
async function startNoxChartServer(options = {}) {
  const effectivePort = options.port ?? PORT;
  const effectiveHost = options.host ?? HOST;
  const effectiveIsProd = options.isProd ?? IS_PROD;
  const effectiveDistDir = options.distDir ? path.resolve(options.distDir) : process.env.NOXCHART_DIST_DIR ? path.resolve(process.env.NOXCHART_DIST_DIR) : path.resolve(__dirname, "dist");
  const app = express();
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.get("/api/maps-config", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      apiKey: process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || ""
    });
  });
  const WEATHER_CACHE = /* @__PURE__ */ new Map();
  const WEATHER_CACHE_TTL_MS = 20 * 60 * 1e3;
  app.get("/api/observing-weather", async (req, res) => {
    const rawLat = Number(req.query.lat);
    const rawLon = Number(req.query.lon);
    if (!Number.isFinite(rawLat) || !Number.isFinite(rawLon) || rawLat < -90 || rawLat > 90 || rawLon < -180 || rawLon > 180) {
      res.status(400).json({ error: "\uC720\uD6A8\uD55C \uAD00\uCE21\uC9C0 \uC704\uB3C4/\uACBD\uB3C4 \uC88C\uD45C\uAC00 \uD544\uC694\uD569\uB2C8\uB2E4." });
      return;
    }
    const rawSiteName = typeof req.query.siteName === "string" ? req.query.siteName.replace(/[\r\n\t<>"{}]/g, " ").trim().slice(0, 60) : "";
    const force = req.query.force === "1";
    const qLat = Math.round(rawLat * 20) / 20;
    const qLon = Math.round(rawLon * 20) / 20;
    const cacheKey = `${qLat.toFixed(2)}_${qLon.toFixed(2)}`;
    const cached = WEATHER_CACHE.get(cacheKey);
    if (!force && cached && Date.now() - cached.updatedAt < WEATHER_CACHE_TTL_MS) {
      res.setHeader("Cache-Control", "public, max-age=600");
      res.json(cached);
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1e4);
    try {
      const apiUrl = "https://api.open-meteo.com/v1/forecast?" + new URLSearchParams({
        latitude: rawLat.toFixed(4),
        longitude: rawLon.toFixed(4),
        hourly: "temperature_2m,relative_humidity_2m,cloud_cover,precipitation_probability,weather_code",
        forecast_days: "2",
        timezone: "auto"
      }).toString();
      const upstream = await fetch(apiUrl, {
        method: "GET",
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      clearTimeout(timeout);
      if (!upstream.ok) {
        throw new Error(`Open-Meteo HTTP ${upstream.status}`);
      }
      const payload = await upstream.json();
      const times = payload.hourly?.time ?? [];
      if (times.length === 0) {
        throw new Error("Open-Meteo \uC2DC\uAC04\uBCC4 \uC608\uBCF4 \uB370\uC774\uD130\uAC00 \uBE44\uC5B4 \uC788\uC2B5\uB2C8\uB2E4.");
      }
      const utcOffsetSec = Number.isFinite(Number(payload.utc_offset_seconds)) ? Number(payload.utc_offset_seconds) : 0;
      const localNow = new Date(Date.now() + utcOffsetSec * 1e3);
      const todayDateStr = localNow.toISOString().slice(0, 10);
      const localHour = localNow.getUTCHours();
      const tomorrowDateStr = new Date(localNow.getTime() + 864e5).toISOString().slice(0, 10);
      const isLateNightNow = localHour >= 0 && localHour < 5;
      const windowLabel = isLateNightNow ? `${String(localHour).padStart(2, "0")}:00~05:00` : "20:00~04:00";
      const selectedIndices = [];
      for (let i = 0; i < times.length; i++) {
        const t = times[i];
        if (!t || t.length < 13) continue;
        const dStr = t.slice(0, 10);
        const h = Number(t.slice(11, 13));
        if (!Number.isInteger(h)) continue;
        if (isLateNightNow) {
          if (dStr === todayDateStr && h >= localHour && h <= 5) {
            selectedIndices.push(i);
          }
        } else {
          if (dStr === todayDateStr && h >= 20 && h <= 23 || dStr === tomorrowDateStr && h >= 0 && h <= 4) {
            selectedIndices.push(i);
          }
        }
      }
      const idxs = selectedIndices.length > 0 ? selectedIndices : [0, 1, 2, 3].filter((i) => i < times.length);
      const avgOf = (arr) => {
        if (!arr) return null;
        let sum = 0;
        let cnt = 0;
        for (const i of idxs) {
          const v = arr[i];
          if (typeof v === "number" && Number.isFinite(v)) {
            sum += v;
            cnt++;
          }
        }
        return cnt > 0 ? sum / cnt : null;
      };
      const maxOf = (arr) => {
        if (!arr) return null;
        let m = null;
        for (const i of idxs) {
          const v = arr[i];
          if (typeof v === "number" && Number.isFinite(v)) {
            m = m === null ? v : Math.max(m, v);
          }
        }
        return m;
      };
      const avgCloud = avgOf(payload.hourly?.cloud_cover);
      const avgHum = avgOf(payload.hourly?.relative_humidity_2m);
      const avgTemp = avgOf(payload.hourly?.temperature_2m);
      const maxPrecip = maxOf(payload.hourly?.precipitation_probability);
      const cloudCoverPct = avgCloud !== null ? Math.max(0, Math.min(100, Math.round(avgCloud))) : null;
      const humidityPct = avgHum !== null ? Math.max(0, Math.min(100, Math.round(avgHum))) : null;
      const tempC = avgTemp !== null ? Math.round(avgTemp * 10) / 10 : null;
      const precipProbPct = maxPrecip !== null ? Math.max(0, Math.min(100, Math.round(maxPrecip))) : null;
      let hasRain = (precipProbPct ?? 0) >= 55;
      let hasFog = false;
      const codes = payload.hourly?.weather_code ?? [];
      for (const i of idxs) {
        const code = codes[i];
        if (typeof code !== "number") continue;
        if (code >= 51) hasRain = true;
        if (code === 45 || code === 48) hasFog = true;
      }
      let condition;
      let grade;
      let summary;
      if (hasRain) {
        condition = "rain";
        grade = "\uBD88\uB7C9";
        summary = precipProbPct !== null ? `\uC624\uB298 \uBC24(${windowLabel}) \uAC15\uC218 \uC608\uBCF4(\uCD5C\uB300 ${precipProbPct}%)\uB85C \uC57C\uAC04 \uAD00\uCE21\uC774 \uC5B4\uB835\uC2B5\uB2C8\uB2E4.` : `\uC624\uB298 \uBC24(${windowLabel}) \uBE44 \uB610\uB294 \uB208 \uC608\uBCF4\uB85C \uC57C\uAC04 \uAD00\uCE21\uC774 \uC5B4\uB835\uC2B5\uB2C8\uB2E4.`;
      } else if (hasFog) {
        condition = "fog";
        grade = "\uBD88\uB7C9";
        summary = `\uC624\uB298 \uBC24(${windowLabel}) \uC548\uAC1C\xB7\uBC15\uBB34\uAC00 \uC608\uC0C1\uB418\uC5B4 \uC2DC\uC57C \uD655\uBCF4\uAC00 \uC5B4\uB835\uC2B5\uB2C8\uB2E4.`;
      } else if (cloudCoverPct !== null && cloudCoverPct <= 20) {
        condition = "clear";
        grade = (humidityPct ?? 0) >= 88 ? "\uC591\uD638" : "\uCD5C\uC801";
        summary = (humidityPct ?? 0) >= 85 ? `\uC624\uB298 \uBC24(${windowLabel}) \uB9D1\uACE0 \uAD00\uCE21\uC5D0 \uC88B\uC73C\uB098 \uC2B5\uB3C4\uAC00 \uB192\uC544 \uACB0\uB85C\uC5D0 \uC720\uC758\uD558\uC138\uC694.` : `\uC624\uB298 \uBC24(${windowLabel}) \uAD6C\uB984\uC774 \uAC70\uC758 \uC5C6\uC5B4 \uCC9C\uCCB4 \uAD00\uCE21\uC5D0 \uB9E4\uC6B0 \uC88B\uC740 \uD558\uB298\uC785\uB2C8\uB2E4.`;
      } else if (cloudCoverPct !== null && cloudCoverPct <= 45) {
        condition = "partly_cloudy";
        grade = "\uC591\uD638";
        summary = (humidityPct ?? 0) >= 85 ? `\uC624\uB298 \uBC24(${windowLabel}) \uAD6C\uB984\uC774 \uC57D\uAC04 \uC788\uC73C\uB098 \uAD00\uCE21 \uAC00\uB2A5\uD569\uB2C8\uB2E4 (\uACB0\uB85C \uC8FC\uC758).` : `\uC624\uB298 \uBC24(${windowLabel}) \uAD6C\uB984\uC774 \uB2E4\uC18C \uC9C0\uB098\uAC00\uB098 \uB300\uCCB4\uB85C \uAD00\uCE21 \uAC00\uB2A5\uD569\uB2C8\uB2E4.`;
      } else if (cloudCoverPct !== null && cloudCoverPct <= 75) {
        condition = "cloudy";
        grade = "\uBCF4\uD1B5";
        summary = `\uC624\uB298 \uBC24(${windowLabel}) \uAD6C\uB984\uC774 \uB9CE\uC544 \uAC04\uD5D0\uC801\uC73C\uB85C \uAD00\uCE21\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4.`;
      } else {
        condition = "cloudy";
        grade = "\uBD88\uB7C9";
        summary = `\uC624\uB298 \uBC24(${windowLabel}) \uAD6C\uB984\uC774 \uC9D9\uC5B4 \uCC9C\uCCB4 \uAD00\uCE21\uC774 \uC5B4\uB835\uC2B5\uB2C8\uB2E4.`;
      }
      const tzLabel = typeof payload.timezone === "string" && payload.timezone.includes("/") ? payload.timezone.split("/").pop()?.replace(/_/g, " ") || "" : "";
      const locationName = rawSiteName || (tzLabel ? `${tzLabel} (${rawLat.toFixed(2)}\xB0, ${rawLon.toFixed(2)}\xB0)` : `${rawLat.toFixed(2)}\xB0, ${rawLon.toFixed(2)}\xB0`);
      const result = {
        locationName,
        cloudCoverPct,
        humidityPct,
        tempC,
        precipProbPct,
        windowLabel,
        condition,
        grade,
        summary,
        updatedAt: Date.now(),
        sources: [{ title: "Open-Meteo \uAE30\uC0C1 \uC608\uBCF4", uri: "https://open-meteo.com/" }]
      };
      if (WEATHER_CACHE.size >= 120) {
        const oldestKey = WEATHER_CACHE.keys().next().value;
        if (oldestKey) WEATHER_CACHE.delete(oldestKey);
      }
      WEATHER_CACHE.set(cacheKey, result);
      res.setHeader("Cache-Control", "public, max-age=600");
      res.json(result);
    } catch (err) {
      clearTimeout(timeout);
      console.error("[api/observing-weather] Open-Meteo lookup failed:", err);
      res.status(502).json({
        error: "\uACF5\uAC1C \uAE30\uC0C1 API(Open-Meteo)\uC5D0\uC11C \uC624\uB298 \uBC24 \uB0A0\uC528\uB97C \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4. \uC7A0\uC2DC \uD6C4 \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694."
      });
    }
  });
  let mpcBrightCache = readJsonDiskFile(ASTEROIDS_DISK_PATH);
  const decodeMpcPackedChar = (ch) => {
    if (!ch) return null;
    const code = ch.charCodeAt(0);
    if (code >= 48 && code <= 57) return code - 48;
    if (code >= 65 && code <= 90) return code - 55;
    if (code >= 97 && code <= 122) return code - 61;
    return null;
  };
  const decodeMpcPackedEpoch = (packed) => {
    const s = packed.trim();
    if (s.length !== 5) return null;
    const centuryMap = {
      I: 1800,
      J: 1900,
      K: 2e3,
      L: 2100
    };
    const century = centuryMap[s[0]];
    const yy = Number(s.slice(1, 3));
    const month = decodeMpcPackedChar(s[3]);
    const day = decodeMpcPackedChar(s[4]);
    if (century === void 0 || !Number.isInteger(yy) || month === null || day === null || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const year = century + yy;
    const utcMs = Date.UTC(year, month - 1, day, 0, 0, 0);
    if (!Number.isFinite(utcMs)) return null;
    const jd = utcMs / 864e5 + 24405875e-1;
    const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return { jd, iso };
  };
  const decodeMpcPackedNumber = (packed) => {
    const s = packed.trim();
    if (/^\d{1,5}$/.test(s)) return Number(s);
    if (s.length === 5 && /^[A-Za-z]\d{4}$/.test(s)) {
      const lead = decodeMpcPackedChar(s[0]);
      if (lead !== null && lead >= 10) {
        return lead * 1e4 + Number(s.slice(1));
      }
    }
    return void 0;
  };
  const parseMpcSoft00Bright = (rawText) => {
    const lines = rawText.split(/\r?\n/);
    const out = [];
    for (const line of lines) {
      if (line.length < 103) continue;
      const packedId = line.slice(0, 7).trim();
      if (!packedId || packedId.startsWith("#") || packedId.startsWith("-")) continue;
      const H0 = parseFloat(line.slice(8, 13).trim());
      const slopeGRaw = parseFloat(line.slice(14, 19).trim());
      const epoch = decodeMpcPackedEpoch(line.slice(20, 25));
      const M0 = parseFloat(line.slice(26, 35).trim());
      const w0 = parseFloat(line.slice(37, 46).trim());
      const N0 = parseFloat(line.slice(48, 57).trim());
      const i0 = parseFloat(line.slice(59, 68).trim());
      const e0 = parseFloat(line.slice(70, 79).trim());
      const MdRaw = parseFloat(line.slice(80, 91).trim());
      const a0 = parseFloat(line.slice(92, 103).trim());
      if (!epoch || !Number.isFinite(H0) || !Number.isFinite(M0) || !Number.isFinite(w0) || !Number.isFinite(N0) || !Number.isFinite(i0) || !Number.isFinite(e0) || !Number.isFinite(a0) || a0 <= 0.05 || e0 < 0 || e0 >= 0.999) {
        continue;
      }
      const Md = Number.isFinite(MdRaw) && MdRaw > 0 ? MdRaw : 0.9856076686 / Math.pow(a0, 1.5);
      const slopeG = Number.isFinite(slopeGRaw) ? slopeGRaw : 0.15;
      const readableRaw = line.length >= 167 ? line.slice(166, 194).trim() : "";
      let num = decodeMpcPackedNumber(packedId);
      let displayName = readableRaw;
      const numMatch = readableRaw.match(/^\((\d+)\)\s*(.*)$/);
      if (numMatch) {
        num = Number(numMatch[1]);
        const rest = numMatch[2].trim();
        displayName = rest ? `${num} ${rest}` : `(${num})`;
      } else if (!displayName) {
        displayName = num !== void 0 ? `(${num})` : packedId;
      }
      out.push({
        packedId,
        number: num,
        name: displayName,
        H0,
        slopeG,
        epochJd: epoch.jd,
        epochIso: epoch.iso,
        M0,
        w0,
        N0,
        i0,
        e0,
        Md,
        a0
      });
    }
    return out;
  };
  app.get("/api/mpc/bright-asteroids", async (req, res) => {
    const force = req.query.force === "1" || req.query.force === "true";
    const MPC_TTL_MS = 1e3 * 60 * 60 * 6;
    if (!force && mpcBrightCache && Date.now() - mpcBrightCache.fetchedAt < MPC_TTL_MS) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ ...mpcBrightCache, count: mpcBrightCache.asteroids.length, cached: true });
      return;
    }
    const nowYear = (/* @__PURE__ */ new Date()).getUTCFullYear();
    const candidateYears = [nowYear, nowYear - 1, nowYear + 1];
    let fetchedText = "";
    let resolvedUrl = "";
    let resolvedYear = nowYear;
    for (const yr of candidateYears) {
      const url = `https://minorplanetcenter.net/iau/Ephemerides/Bright/${yr}/Soft00Bright.txt`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12e3);
      try {
        const upstream = await fetch(url, {
          method: "GET",
          signal: controller.signal,
          headers: {
            Accept: "text/plain,*/*;q=0.8",
            "User-Agent": "NoxChart-StarAtlas/1.0 (+https://noxchart.app)"
          }
        });
        clearTimeout(timer);
        if (upstream.ok) {
          const text = await upstream.text();
          if (text.length > 200 && !text.trimStart().startsWith("<")) {
            fetchedText = text;
            resolvedUrl = url;
            resolvedYear = yr;
            break;
          }
        }
      } catch {
        clearTimeout(timer);
      }
    }
    if (!fetchedText) {
      if (mpcBrightCache) {
        res.setHeader("Cache-Control", "no-store");
        res.json({
          ...mpcBrightCache,
          count: mpcBrightCache.asteroids.length,
          cached: true,
          stale: true
        });
        return;
      }
      res.status(502).json({
        error: "IAU MPC \uC11C\uBC84\uC5D0\uC11C Soft00Bright.txt \uBAA9\uB85D\uC744 \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4."
      });
      return;
    }
    const asteroids = parseMpcSoft00Bright(fetchedText);
    if (asteroids.length === 0) {
      res.status(502).json({
        error: "MPC Soft00Bright.txt \uADA4\uB3C4 \uC694\uC18C\uB97C \uD574\uC11D\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4."
      });
      return;
    }
    const epochIso = asteroids[0].epochIso;
    mpcBrightCache = {
      sourceUrl: resolvedUrl,
      year: resolvedYear,
      epochIso,
      fetchedAt: Date.now(),
      asteroids
    };
    const savedToDisk = writeFileAtomic(ASTEROIDS_DISK_PATH, JSON.stringify(mpcBrightCache));
    if (fetchedText) {
      writeFileAtomic(path.join(DOWNLOADS_ASTEROIDS_DIR, "Soft00Bright.txt"), fetchedText);
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ...mpcBrightCache,
      count: asteroids.length,
      cached: false,
      savedToDisk,
      savedPath: "public/data/downloads/asteroids/mpc-bright-asteroids.json"
    });
  });
  let mpcCometCache = readJsonDiskFile(COMETS_DISK_PATH);
  const gregorianDateToJd = (year, month, dayFloat) => {
    const intDay = Math.floor(dayFloat);
    const fracDay = dayFloat - intDay;
    const utcMs = Date.UTC(year, month - 1, intDay, 0, 0, 0);
    return utcMs / 864e5 + 24405875e-1 + fracDay;
  };
  const parseMpcCometText = (rawText) => {
    const lines = rawText.split(/\r?\n/);
    const out = [];
    const seenIds = /* @__PURE__ */ new Set();
    for (const line of lines) {
      if (line.length < 96) continue;
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("-")) continue;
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
      const nameRaw = line.length >= 103 ? line.slice(102, 158).trim() : "";
      if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isFinite(day) || day < 0 || day > 32 || !Number.isFinite(q) || q <= 1e-3 || q > 120 || !Number.isFinite(e) || e < 0 || e > 25 || !Number.isFinite(w0) || !Number.isFinite(N0) || !Number.isFinite(i0)) {
        continue;
      }
      const tpJd = gregorianDateToJd(year, month, day);
      if (!Number.isFinite(tpJd)) continue;
      const name = nameRaw || packedId;
      if (!name) continue;
      const slug = (packedId || name).replace(/[^A-Za-z0-9/_-]/g, "_");
      const id = `COMET_${slug}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const orbitTypeMatch = name.match(/^(\d+[PD]|[CPADI]\b)/i);
      const orbitType = orbitTypeMatch ? orbitTypeMatch[1].slice(-1).toUpperCase() : "C";
      if (orbitType === "D" || /^(?:\d+)?D\//i.test(name)) continue;
      const tpIso = `${year}-${String(month).padStart(2, "0")}-${String(Math.floor(day)).padStart(2, "0")}`;
      const epochIso = /^\d{8}$/.test(epochRaw) ? `${epochRaw.slice(0, 4)}-${epochRaw.slice(4, 6)}-${epochRaw.slice(6, 8)}` : void 0;
      out.push({
        id,
        packedId: packedId || slug,
        name,
        orbitType,
        tpJd,
        tpIso,
        q,
        e,
        w0,
        N0,
        i0,
        H0: Number.isFinite(H0Raw) ? H0Raw : 10,
        K0: Number.isFinite(K0Raw) ? K0Raw : 4,
        epochIso
      });
    }
    return out;
  };
  const parseMpcCometJson = (rows) => {
    const out = [];
    const seenIds = /* @__PURE__ */ new Set();
    const nowJd = Date.now() / 864e5 + 24405875e-1;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const r = row;
      const year = Number(r.Year_of_perihelion);
      const month = Number(r.Month_of_perihelion);
      const day = Number(r.Day_of_perihelion);
      const q = Number(r.Perihelion_dist);
      const e = Number(r.e);
      const w0 = Number(r.Peri);
      const N0 = Number(r.Node);
      const i0 = Number(r.i);
      const cometNumRaw = Number(r.Comet_num);
      const cometNum = Number.isInteger(cometNumRaw) && cometNumRaw > 0 ? cometNumRaw : void 0;
      const rawOrbitType = String(r.Orbit_type || "").trim().toUpperCase();
      const rawName = String(r.Designation_and_name || r.Name || "").trim();
      const inferredMatch = rawName.match(/^(\d+[PD]|[CPADI]\b)/i);
      const orbitType = rawOrbitType || (inferredMatch ? inferredMatch[1].slice(-1).toUpperCase() : "C");
      const name = rawName || (cometNum !== void 0 ? `${cometNum}${orbitType}` : String(r.Provisional_packed_desig || "").trim());
      if (!name || !Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isFinite(day) || day < 0 || day > 32 || !Number.isFinite(q) || q <= 1e-3 || q > 120 || !Number.isFinite(e) || e < 0 || e > 25 || !Number.isFinite(w0) || !Number.isFinite(N0) || !Number.isFinite(i0)) {
        continue;
      }
      const tpJd = gregorianDateToJd(year, month, day);
      if (!Number.isFinite(tpJd)) continue;
      if (orbitType === "D" || /^(?:\d+)?D\//i.test(name)) continue;
      const packedId = String(
        r.Provisional_packed_desig || (cometNum !== void 0 ? `${String(cometNum).padStart(4, "0")}${orbitType}` : "") || r.Number || name
      ).trim();
      const slug = packedId.replace(/[^A-Za-z0-9/_-]/g, "_");
      const id = `COMET_${slug}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const H0 = Number.isFinite(Number(r.H)) ? Number(r.H) : 10;
      const K0 = Number.isFinite(Number(r.G)) ? Number(r.G) : 4;
      const tpIso = `${year}-${String(month).padStart(2, "0")}-${String(Math.floor(day)).padStart(2, "0")}`;
      const epochY = Number(r.Epoch_year);
      const epochM = Number(r.Epoch_month);
      const epochD = Number(r.Epoch_day);
      const epochIso = Number.isInteger(epochY) && Number.isInteger(epochM) && Number.isFinite(epochD) ? `${epochY}-${String(epochM).padStart(2, "0")}-${String(Math.floor(epochD)).padStart(2, "0")}` : void 0;
      const ref = typeof r.Ref === "string" && r.Ref.trim() ? r.Ref.trim() : void 0;
      out.push({
        id,
        packedId,
        cometNum,
        name,
        orbitType,
        tpJd,
        tpIso,
        q,
        e,
        w0,
        N0,
        i0,
        H0,
        K0,
        epochIso,
        ref
      });
    }
    if (out.length > 1500) {
      out.sort((a, b) => {
        const sA = Math.abs(a.tpJd - nowJd) * (a.orbitType === "P" ? 0.55 : 1);
        const sB = Math.abs(b.tpJd - nowJd) * (b.orbitType === "P" ? 0.55 : 1);
        return sA - sB;
      });
      return out.slice(0, 1500);
    }
    return out;
  };
  app.get("/api/mpc/comets", async (req, res) => {
    const force = req.query.force === "1" || req.query.force === "true";
    const MPC_COMET_TTL_MS = 1e3 * 60 * 60 * 6;
    if (!force && mpcCometCache && Date.now() - mpcCometCache.fetchedAt < MPC_COMET_TTL_MS) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ ...mpcCometCache, count: mpcCometCache.comets.length, cached: true });
      return;
    }
    let comets = [];
    let resolvedUrl = "";
    const jsonCandidateUrls = [
      "https://minorplanetcenter.net/Extended_Files/cometels.json.gz",
      "https://www.minorplanetcenter.net/Extended_Files/cometels.json.gz"
    ];
    for (const gzUrl of jsonCandidateUrls) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14e3);
      try {
        const upstream = await fetch(gzUrl, {
          method: "GET",
          signal: controller.signal,
          headers: {
            Accept: "application/gzip,application/json,*/*;q=0.8",
            "User-Agent": "NoxChart-StarAtlas/1.0 (+https://noxchart.app)"
          }
        });
        clearTimeout(timer);
        if (upstream.ok) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length > 15 * 1024 * 1024) {
            throw new Error("Upstream comet archive exceeds size limit");
          }
          const jsonText = buf.length >= 2 && buf[0] === 31 && buf[1] === 139 ? zlib.gunzipSync(buf).toString("utf-8") : buf.toString("utf-8");
          const rows = JSON.parse(jsonText);
          if (Array.isArray(rows)) {
            const parsed = parseMpcCometJson(rows);
            if (parsed.length > 0) {
              comets = parsed;
              resolvedUrl = gzUrl;
              break;
            }
          }
        }
      } catch {
        clearTimeout(timer);
      }
    }
    if (comets.length === 0) {
      const textCandidateUrls = [
        "https://www.minorplanetcenter.net/iau/Ephemerides/Comets/Soft00Cmt.txt",
        "https://minorplanetcenter.net/iau/Ephemerides/Comets/Soft00Cmt.txt",
        "https://www.minorplanetcenter.net/iau/MPCORB/CometEls.txt"
      ];
      for (const url of textCandidateUrls) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 14e3);
        try {
          const upstream = await fetch(url, {
            method: "GET",
            signal: controller.signal,
            headers: {
              Accept: "text/plain,*/*;q=0.8",
              "User-Agent": "NoxChart-StarAtlas/1.0 (+https://noxchart.app)"
            }
          });
          clearTimeout(timer);
          if (upstream.ok) {
            const text = await upstream.text();
            if (text.length > 120 && !text.trimStart().startsWith("<")) {
              const parsed = parseMpcCometText(text);
              if (parsed.length > 0) {
                comets = parsed;
                resolvedUrl = url;
                break;
              }
            }
          }
        } catch {
          clearTimeout(timer);
        }
      }
    }
    if (comets.length === 0) {
      if (mpcCometCache) {
        res.setHeader("Cache-Control", "no-store");
        res.json({
          ...mpcCometCache,
          count: mpcCometCache.comets.length,
          cached: true,
          stale: true
        });
        return;
      }
      res.status(502).json({
        error: "IAU MPC \uC11C\uBC84\uC5D0\uC11C \uCD5C\uC2E0 \uD61C\uC131 \uADA4\uB3C4 JSON(cometels.json.gz) \uBAA9\uB85D\uC744 \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4."
      });
      return;
    }
    mpcCometCache = {
      sourceUrl: resolvedUrl,
      fetchedAt: Date.now(),
      comets
    };
    const savedToDisk = writeFileAtomic(COMETS_DISK_PATH, JSON.stringify(mpcCometCache));
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ...mpcCometCache,
      count: comets.length,
      cached: false,
      savedToDisk,
      savedPath: "public/data/downloads/comets/mpc-comets.json"
    });
  });
  const geocodeCache = /* @__PURE__ */ new Map();
  app.get("/api/geocode", async (req, res) => {
    const rawQ = String(req.query.q || "").trim().slice(0, 120);
    if (rawQ.length < 2) {
      res.json({ results: [] });
      return;
    }
    const cacheKey = rawQ.toLowerCase();
    const cached = geocodeCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 15 * 60 * 1e3) {
      res.setHeader("Cache-Control", "public, max-age=600");
      res.json({ results: cached.results, cached: true });
      return;
    }
    const fetchWithTimeout = async (url, headers, ms = 6e3) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ms);
      try {
        return await fetch(url, { method: "GET", headers, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    };
    let results = [];
    try {
      const nomUrl = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({
        format: "jsonv2",
        addressdetails: "1",
        limit: "8",
        "accept-language": "ko",
        q: rawQ
      }).toString();
      const upstream = await fetchWithTimeout(nomUrl, {
        Accept: "application/json",
        "Accept-Language": "ko,en;q=0.8",
        "User-Agent": "NoxChart-StarAtlas/1.0 (+https://noxchart.app)"
      });
      if (upstream.ok) {
        const rows = await upstream.json();
        if (Array.isArray(rows)) {
          results = rows.map((r, idx) => {
            const lat = Number(r.lat);
            const lon = Number(r.lon);
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
            const full = String(r.display_name || "").trim();
            const parts = full.split(",").map((s) => s.trim()).filter(Boolean);
            const name = r.name && r.name.trim() || parts[0] || rawQ;
            const detail = parts.length > 1 ? parts.slice(1).join(", ") : full;
            let bbox;
            if (Array.isArray(r.boundingbox) && r.boundingbox.length === 4) {
              const nums = r.boundingbox.map(Number);
              if (nums.every(Number.isFinite)) {
                bbox = [nums[0], nums[1], nums[2], nums[3]];
              }
            }
            return {
              id: `nom_${r.place_id ?? idx}`,
              name,
              detail: detail === name ? "" : detail,
              lat,
              lon,
              boundingbox: bbox
            };
          }).filter((x) => x !== null);
        }
      }
    } catch {
    }
    if (results.length === 0) {
      try {
        const photonUrl = "https://photon.komoot.io/api/?" + new URLSearchParams({
          q: rawQ,
          limit: "8"
        }).toString();
        const upstream = await fetchWithTimeout(photonUrl, {
          Accept: "application/json",
          "User-Agent": "NoxChart-StarAtlas/1.0 (+https://noxchart.app)"
        });
        if (upstream.ok) {
          const payload = await upstream.json();
          const feats = Array.isArray(payload?.features) ? payload.features : [];
          results = feats.map((f, idx) => {
            const coords = f.geometry?.coordinates;
            if (!coords || coords.length < 2) return null;
            const lon = Number(coords[0]);
            const lat = Number(coords[1]);
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
            const p = f.properties || {};
            const name = p.name || p.street || p.city || p.state || rawQ;
            const detailParts = [p.city, p.county, p.state, p.country].filter(
              (v) => Boolean(v && v !== name)
            );
            let bbox;
            if (Array.isArray(p.extent) && p.extent.length === 4) {
              const [west, north, east, south] = p.extent.map(Number);
              if ([west, north, east, south].every(Number.isFinite)) {
                bbox = [south, north, west, east];
              }
            }
            return {
              id: `pho_${p.osm_id ?? idx}_${lat.toFixed(4)}`,
              name,
              detail: detailParts.join(", "),
              lat,
              lon,
              boundingbox: bbox
            };
          }).filter((x) => x !== null);
        }
      } catch {
      }
    }
    if (geocodeCache.size >= 200) {
      const oldest = geocodeCache.keys().next().value;
      if (oldest) geocodeCache.delete(oldest);
    }
    geocodeCache.set(cacheKey, { results, at: Date.now() });
    res.setHeader("Cache-Control", "public, max-age=600");
    res.json({ results });
  });
  app.get("/api/catalogs/core", (req, res) => {
    const asset = getCoreBundleAsset();
    if (!asset) {
      res.status(404).json({ error: "Core catalogs unavailable" });
      return;
    }
    sendJsonAsset(req, res, asset);
  });
  let lunarBundleCache = null;
  app.get("/api/lunar/bundle", (req, res) => {
    try {
      if (!lunarBundleCache) {
        const readFirstExisting = (candidates) => {
          for (const p of candidates) {
            try {
              if (fs.existsSync(p) && fs.statSync(p).isFile()) {
                return JSON.parse(fs.readFileSync(p, "utf-8"));
              }
            } catch {
            }
          }
          return null;
        };
        const publicLunarDir = path.resolve(__dirname, "public", "lunar");
        const distLunarDir = path.resolve(effectiveDistDir, "lunar");
        const distLunaDownloadsDir = path.resolve(effectiveDistDir, "data", "downloads", "luna");
        const moonPayload = readFirstExisting([
          path.join(publicLunarDir, "moon_features.json"),
          path.join(distLunarDir, "moon_features.json")
        ]);
        const curatedPayload = readFirstExisting([
          path.join(publicLunarDir, "lunar_atlas_curated.json"),
          path.join(distLunarDir, "lunar_atlas_curated.json")
        ]);
        const vmaPayload = readFirstExisting([
          path.join(DOWNLOADS_LUNA_DIR, "vma_elger_ko.json"),
          path.resolve(__dirname, "public", "data", "downloads", "luna", "vma_elger_ko.json"),
          path.join(distLunaDownloadsDir, "vma_elger_ko.json")
        ]);
        const bundleJson = JSON.stringify({
          moonFeatures: Array.isArray(moonPayload?.features) ? moonPayload.features : [],
          curatedAtlas: Array.isArray(curatedPayload?.features) ? curatedPayload.features : [],
          vmaElgerKo: Array.isArray(vmaPayload?.features) ? vmaPayload.features : []
        });
        const raw = Buffer.from(bundleJson, "utf-8");
        const gzip = zlib.gzipSync(raw, { level: 6 });
        lunarBundleCache = { raw, gzip };
      }
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      const acceptEncoding = String(req.headers["accept-encoding"] || "");
      if (acceptEncoding.includes("gzip")) {
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        res.end(lunarBundleCache.gzip);
      } else {
        res.end(lunarBundleCache.raw);
      }
    } catch {
      res.status(500).json({ error: "Lunar dataset bundle unavailable" });
    }
  });
  app.get("/api/catalogs/hip", (req, res) => {
    const rawQ = String(req.query.q || "").trim();
    const digits = rawQ.replace(/^hip\s*/i, "").replace(/\s+/g, "");
    if (!/^\d{1,6}$/.test(digits)) {
      res.json({ stars: [] });
      return;
    }
    const { byHip, list } = getHipIndex();
    const hits = [];
    const exactNum = Number(digits);
    const exact = byHip.get(exactNum);
    if (exact) hits.push(exact);
    if (digits.length >= 2) {
      for (let i = 0; i < list.length && hits.length < 25; i++) {
        const row = list[i];
        if (row[0] === exactNum) continue;
        if (String(row[0]).startsWith(digits)) {
          hits.push(row);
        }
      }
    }
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.json({ stars: hits });
  });
  app.get("/data/*", (req, res, next) => {
    const relPath = req.path.replace(/^\/data\//, "");
    if (!relPath.endsWith(".json")) {
      next();
      return;
    }
    const asset = getGzippedDataFile(relPath);
    if (!asset) {
      next();
      return;
    }
    sendJsonAsset(req, res, asset);
  });
  app.get("/api/gaia", async (req, res) => {
    const mode = String(req.query.mode || "cone");
    const rawMinMag = Number(req.query.minMag);
    const qMinMag = Number.isFinite(rawMinMag) ? Math.max(8.3, Math.min(19.5, Math.round(rawMinMag * 20) / 20)) : 8.3;
    if (mode === "tile") {
      const raMin = Number(req.query.raMin);
      const raMax = Number(req.query.raMax);
      const decMin = Number(req.query.decMin);
      const decMax = Number(req.query.decMax);
      const rawMag2 = Number(req.query.magLimit);
      if (!Number.isFinite(raMin) || !Number.isFinite(raMax) || !Number.isFinite(decMin) || !Number.isFinite(decMax) || raMax <= raMin || decMax <= decMin || raMax - raMin > 360.01 || decMax - decMin > 12) {
        res.status(400).json({ error: "Invalid tile parameters" });
        return;
      }
      const clampedDecMin = Math.max(-90, Math.min(90, decMin));
      const clampedDecMax = Math.max(-90, Math.min(90, decMax));
      const magLimit2 = Math.max(
        Math.min(15.5, qMinMag + 0.1),
        Math.min(15.5, Number.isFinite(rawMag2) ? rawMag2 : 13)
      );
      const qMag2 = Math.ceil(magLimit2 * 2) / 2;
      if (qMag2 <= qMinMag) {
        res.json({
          mode: "tile",
          stars: [],
          raMin,
          raMax,
          decMin: clampedDecMin,
          decMax: clampedDecMax,
          minMag: qMinMag,
          requestedMag: qMag2,
          effectiveMaxMag: qMinMag,
          truncated: false,
          cached: true
        });
        return;
      }
      const tileKey = `${raMin.toFixed(2)}_${raMax.toFixed(2)}_${clampedDecMin.toFixed(2)}_${clampedDecMax.toFixed(2)}_${qMinMag.toFixed(2)}`;
      const cached2 = GAIA_TILE_CACHE.get(tileKey);
      if (cached2 && Date.now() - cached2.fetchedAt < CACHE_TTL_MS && cached2.requestedMag >= qMag2) {
        const sliced = cached2.requestedMag === qMag2 ? cached2.stars : cached2.stars.filter((s) => s[3] > qMinMag && s[3] <= qMag2);
        res.setHeader("Cache-Control", "public, max-age=3600");
        res.json({
          mode: "tile",
          stars: sliced,
          raMin,
          raMax,
          decMin: clampedDecMin,
          decMax: clampedDecMax,
          minMag: qMinMag,
          requestedMag: qMag2,
          effectiveMaxMag: Math.min(qMag2, cached2.effectiveMaxMag),
          truncated: cached2.truncated && cached2.effectiveMaxMag < qMag2,
          cached: true
        });
        return;
      }
      const isPolarNorth = clampedDecMax >= 89.5 && raMax - raMin >= 359;
      const isPolarSouth = clampedDecMin <= -89.5 && raMax - raMin >= 359;
      const centerRa = isPolarNorth || isPolarSouth ? 0 : (raMin + raMax) / 2;
      const centerDec = isPolarNorth ? 90 : isPolarSouth ? -90 : (clampedDecMin + clampedDecMax) / 2;
      let circleRad = 3.5;
      if (isPolarNorth) {
        circleRad = Math.min(8, 90 - clampedDecMin + 0.15);
      } else if (isPolarSouth) {
        circleRad = Math.min(8, clampedDecMax + 90 + 0.15);
      } else {
        const d1 = angularDistDegServer(centerRa, centerDec, raMin, clampedDecMin);
        const d2 = angularDistDegServer(centerRa, centerDec, raMin, clampedDecMax);
        const d3 = angularDistDegServer(centerRa, centerDec, raMax, clampedDecMin);
        const d4 = angularDistDegServer(centerRa, centerDec, raMax, clampedDecMax);
        circleRad = Math.min(6.5, Math.max(d1, d2, d3, d4) * 1.03 + 0.05);
      }
      const maxRows2 = 3400;
      const boxClause = isPolarNorth || isPolarSouth ? `AND dec >= ${clampedDecMin.toFixed(4)} AND dec <= ${clampedDecMax.toFixed(4)}` : `AND ra >= ${raMin.toFixed(4)} AND ra < ${raMax.toFixed(4)} AND dec >= ${clampedDecMin.toFixed(4)} AND dec < ${clampedDecMax.toFixed(4)}`;
      const adql2 = `SELECT TOP ${maxRows2} source_id, ra, dec, phot_g_mean_mag, bp_rp FROM gaiadr3.gaia_source WHERE 1=CONTAINS(POINT('ICRS',ra,dec),CIRCLE('ICRS',${centerRa.toFixed(4)},${centerDec.toFixed(4)},${circleRad.toFixed(3)})) ${boxClause} AND phot_g_mean_mag > ${qMinMag.toFixed(2)} AND phot_g_mean_mag <= ${qMag2.toFixed(2)} ORDER BY phot_g_mean_mag ASC`;
      const stars2 = await queryGaiaTap(adql2, 15e3);
      if (!stars2) {
        res.json({
          mode: "tile",
          stars: [],
          raMin,
          raMax,
          decMin: clampedDecMin,
          decMax: clampedDecMax,
          minMag: qMinMag,
          requestedMag: qMag2,
          effectiveMaxMag: qMinMag,
          degraded: true
        });
        return;
      }
      const truncated2 = stars2.length >= maxRows2;
      const effectiveMaxMag2 = truncated2 && stars2.length > 0 ? stars2[stars2.length - 1][3] : qMag2;
      setMapLruCache(GAIA_TILE_CACHE, tileKey, {
        stars: stars2,
        centerRa,
        centerDec,
        radius: circleRad,
        minMag: qMinMag,
        requestedMag: qMag2,
        effectiveMaxMag: effectiveMaxMag2,
        truncated: truncated2
      });
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.json({
        mode: "tile",
        stars: stars2,
        raMin,
        raMax,
        decMin: clampedDecMin,
        decMax: clampedDecMax,
        minMag: qMinMag,
        requestedMag: qMag2,
        effectiveMaxMag: effectiveMaxMag2,
        truncated: truncated2,
        cached: false
      });
      return;
    }
    const rawRa = Number(req.query.ra);
    const rawDec = Number(req.query.dec);
    const rawRadius = Number(req.query.radius);
    const rawMag = Number(req.query.magLimit);
    if (!Number.isFinite(rawRa) || !Number.isFinite(rawDec)) {
      res.status(400).json({ error: "Invalid ra/dec parameters" });
      return;
    }
    const ra = (rawRa % 360 + 360) % 360;
    const dec = Math.max(-90, Math.min(90, rawDec));
    const radius = Math.max(0.015, Math.min(5.5, Number.isFinite(rawRadius) ? rawRadius : 1.5));
    const magLimit = Math.max(
      Math.min(20, qMinMag + 0.1),
      Math.min(20, Number.isFinite(rawMag) ? rawMag : 13.5)
    );
    const { qRa, qDec, qRad, qMag } = quantizeConeParams(ra, dec, radius, magLimit);
    if (qMag <= qMinMag) {
      res.json({
        stars: [],
        centerRa: qRa,
        centerDec: qDec,
        radius: qRad,
        minMag: qMinMag,
        effectiveMaxMag: qMinMag,
        truncated: false,
        cached: true
      });
      return;
    }
    const cacheKey = getCacheKey(qRa, qDec, qRad, qMag, qMinMag);
    const cached = GAIA_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      res.setHeader("Cache-Control", "public, max-age=1800");
      res.json({
        stars: cached.stars,
        centerRa: cached.centerRa,
        centerDec: cached.centerDec,
        radius: cached.radius,
        minMag: qMinMag,
        effectiveMaxMag: cached.effectiveMaxMag,
        truncated: cached.truncated,
        cached: true
      });
      return;
    }
    const maxRows = qRad <= 0.4 ? 7e3 : qRad <= 1.5 ? 5500 : 4500;
    const adql = `SELECT TOP ${maxRows} source_id, ra, dec, phot_g_mean_mag, bp_rp FROM gaiadr3.gaia_source WHERE 1=CONTAINS(POINT('ICRS',ra,dec),CIRCLE('ICRS',${qRa.toFixed(4)},${qDec.toFixed(4)},${qRad.toFixed(4)})) AND phot_g_mean_mag > ${qMinMag.toFixed(2)} AND phot_g_mean_mag <= ${qMag.toFixed(2)} ORDER BY phot_g_mean_mag ASC`;
    const stars = await queryGaiaTap(adql, 15e3);
    if (!stars) {
      res.json({
        stars: [],
        centerRa: qRa,
        centerDec: qDec,
        radius: qRad,
        minMag: qMinMag,
        effectiveMaxMag: qMinMag,
        degraded: true
      });
      return;
    }
    const truncated = stars.length >= maxRows;
    const effectiveMaxMag = truncated && stars.length > 0 ? stars[stars.length - 1][3] : qMag;
    setMapLruCache(GAIA_CACHE, cacheKey, {
      stars,
      centerRa: qRa,
      centerDec: qDec,
      radius: qRad,
      minMag: qMinMag,
      requestedMag: qMag,
      effectiveMaxMag,
      truncated
    });
    res.setHeader("Cache-Control", "public, max-age=1800");
    res.json({
      stars,
      centerRa: qRa,
      centerDec: qDec,
      radius: qRad,
      minMag: qMinMag,
      effectiveMaxMag,
      truncated,
      cached: false
    });
  });
  const GAIA_SEARCH_CACHE = /* @__PURE__ */ new Map();
  app.get("/api/gaia/search", async (req, res) => {
    const raw = String(req.query.q ?? "").trim();
    const compact = raw.replace(/\s+/g, "").toLowerCase();
    const digits = compact.replace(/^gaia(?:dr3)?/i, "");
    if (!/^\d{4,20}$/.test(digits)) {
      res.json({ stars: [] });
      return;
    }
    const cachedSearch = GAIA_SEARCH_CACHE.get(digits);
    if (cachedSearch && Date.now() - cachedSearch.at < 1e3 * 60 * 30) {
      res.setHeader("Cache-Control", "public, max-age=600");
      res.json({ stars: cachedSearch.stars, cached: true });
      return;
    }
    const hits = [];
    const seen = /* @__PURE__ */ new Set();
    const scanMap = (map) => {
      for (const entry of map.values()) {
        for (let i = 0; i < entry.stars.length && hits.length < 30; i++) {
          const s = entry.stars[i];
          const sid = s[0];
          if (seen.has(sid)) continue;
          if (sid === digits || sid.endsWith(digits) || sid.startsWith(digits) || digits.length >= 6 && sid.includes(digits)) {
            seen.add(sid);
            hits.push(s);
          }
        }
        if (hits.length >= 30) break;
      }
    };
    scanMap(GAIA_CACHE);
    if (hits.length < 30) scanMap(GAIA_TILE_CACHE);
    const hasExact = hits.some((s) => s[0] === digits);
    if (!hasExact && digits.length >= 13 && digits.length <= 20) {
      const adql = `SELECT TOP 5 source_id, ra, dec, phot_g_mean_mag, bp_rp FROM gaiadr3.gaia_source WHERE source_id = ${digits}`;
      const remote = await queryGaiaTap(adql, 1e4);
      if (remote && remote.length > 0) {
        for (const s of remote) {
          if (!seen.has(s[0])) {
            seen.add(s[0]);
            hits.unshift(s);
          }
        }
      }
    }
    if (hits.length > 0) {
      if (GAIA_SEARCH_CACHE.size >= 200) {
        const oldest = GAIA_SEARCH_CACHE.keys().next().value;
        if (oldest) GAIA_SEARCH_CACHE.delete(oldest);
      }
      GAIA_SEARCH_CACHE.set(digits, { stars: hits, at: Date.now() });
    }
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({ stars: hits, cached: false });
  });
  const STAR_PACK_CHUNK_CACHE = /* @__PURE__ */ new Map();
  const STAR_PACK_CACHE_TTL_MS = 1e3 * 60 * 60 * 6;
  let cachedHipUltraRows = null;
  const getHipUltraCompactRows = () => {
    if (cachedHipUltraRows) return cachedHipUltraRows;
    const rows = [];
    const ultraDir = path.join(PUBLIC_DATA_DIR, "stars-ultra");
    if (fs.existsSync(ultraDir)) {
      const files = fs.readdirSync(ultraDir).filter((f) => f.endsWith(".json")).sort();
      for (const file of files) {
        const full = path.join(ultraDir, file);
        if (!full.startsWith(ultraDir + path.sep)) continue;
        try {
          const parsed = JSON.parse(fs.readFileSync(full, "utf-8"));
          if (!Array.isArray(parsed)) continue;
          for (let i = 0; i < parsed.length; i++) {
            const r = parsed[i];
            if (!Array.isArray(r) || r.length < 5) continue;
            const hip = Number(r[0]);
            const ra = Number(r[1]);
            const dec = Number(r[2]);
            const mag = Number(r[3]);
            const bv = Number(r[4]);
            if (!Number.isFinite(ra) || !Number.isFinite(dec) || !Number.isFinite(mag)) continue;
            rows.push([
              Number(ra.toFixed(5)),
              Number(dec.toFixed(5)),
              Number(mag.toFixed(2)),
              Number((Number.isFinite(bv) ? bv : 0.6).toFixed(2)),
              Number.isInteger(hip) && hip > 0 ? `H${hip}` : void 0
            ]);
          }
        } catch {
        }
      }
    }
    cachedHipUltraRows = rows;
    return rows;
  };
  app.get("/api/star-packs/chunk", async (req, res) => {
    const source = req.query.source === "hip-ultra" ? "hip-ultra" : "gaia";
    const tier = Math.max(1, Math.min(6, Math.round(Number(req.query.tier) || 1)));
    if (source === "hip-ultra") {
      const rows = getHipUltraCompactRows();
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.json({ tier, source, stars: rows, count: rows.length, cached: true });
      return;
    }
    const raMin = Number(req.query.raMin);
    const raMax = Number(req.query.raMax);
    const decMin = Number(req.query.decMin);
    const decMax = Number(req.query.decMax);
    const magMin = Number(req.query.magMin);
    const magMax = Number(req.query.magMax);
    if (!Number.isFinite(raMin) || !Number.isFinite(raMax) || !Number.isFinite(decMin) || !Number.isFinite(decMax) || !Number.isFinite(magMin) || !Number.isFinite(magMax) || raMin < 0 || raMax > 360.01 || raMax <= raMin || decMin < -90.01 || decMax > 90.01 || decMax <= decMin || magMin < 6 || magMax > 15 || magMax <= magMin) {
      res.status(400).json({ error: "Invalid star pack chunk parameters" });
      return;
    }
    const cRaMin = Math.max(0, Math.min(360, raMin));
    const cRaMax = Math.max(0, Math.min(360, raMax));
    const cDecMin = Math.max(-90, Math.min(90, decMin));
    const cDecMax = Math.max(-90, Math.min(90, decMax));
    const cMagMin = Math.max(6, Math.min(15, magMin));
    const cMagMax = Math.max(6, Math.min(15, magMax));
    const rawMirror = String(req.query.mirror || "auto").toLowerCase();
    const mirror = rawMirror === "aip" || rawMirror === "ari" || rawMirror === "gavo" || rawMirror === "irsa" || rawMirror === "esa" ? rawMirror : "auto";
    const chunkKey = `v2_t${tier}_${cRaMin.toFixed(2)}_${cRaMax.toFixed(2)}_${cDecMin.toFixed(
      2
    )}_${cDecMax.toFixed(2)}_${cMagMin.toFixed(2)}_${cMagMax.toFixed(2)}`;
    const cached = STAR_PACK_CHUNK_CACHE.get(chunkKey);
    if (cached && Date.now() - cached.at < STAR_PACK_CACHE_TTL_MS) {
      res.setHeader("Cache-Control", "public, max-age=21600");
      res.json({ tier, source, stars: cached.stars, count: cached.stars.length, cached: true, mirror: "cache" });
      return;
    }
    const maxRows = tier <= 2 ? 2e4 : tier <= 4 ? 22e3 : 25e3;
    const raOp = cRaMax >= 359.99 ? "<=" : "<";
    const decOp = cDecMax >= 89.99 ? "<=" : "<";
    const adqlWithId = `SELECT TOP ${maxRows} source_id, ra, dec, phot_g_mean_mag, bp_rp FROM gaiadr3.gaia_source WHERE ra >= ${cRaMin.toFixed(4)} AND ra ${raOp} ${cRaMax.toFixed(4)} AND dec >= ${cDecMin.toFixed(4)} AND dec ${decOp} ${cDecMax.toFixed(4)} AND phot_g_mean_mag > ${cMagMin.toFixed(2)} AND phot_g_mean_mag <= ${cMagMax.toFixed(2)}`;
    const defaultOrder = ["aip", "ari", "gavo", "irsa", "esa"];
    const mirrorOrder = mirror === "auto" ? defaultOrder : [mirror, ...defaultOrder.filter((m) => m !== mirror)];
    let tuples = null;
    let usedMirror = null;
    for (const m of mirrorOrder) {
      if (m === "aip") {
        tuples = await queryGaiaAipTap(adqlWithId, true, 22e3, true);
      } else if (m === "ari") {
        tuples = await queryGaiaAriTap(adqlWithId, 2e4, true);
      } else if (m === "gavo") {
        tuples = await queryGaiaGavoBox(cRaMin, cRaMax, cDecMin, cDecMax, cMagMin, cMagMax, maxRows);
      } else if (m === "irsa") {
        tuples = await queryGaiaIrsaTap(adqlWithId, 22e3, true);
      } else if (m === "esa") {
        tuples = await queryGaiaEsaTap(adqlWithId, 14e3, true);
      }
      if (tuples) {
        usedMirror = m;
        break;
      }
    }
    if (!tuples) {
      res.json({ tier, source, stars: [], count: 0, degraded: true });
      return;
    }
    const compact = tuples.map((t) => [t[1], t[2], t[3], t[4], t[0]]);
    if (STAR_PACK_CHUNK_CACHE.size >= 400) {
      const oldest = STAR_PACK_CHUNK_CACHE.keys().next().value;
      if (oldest) STAR_PACK_CHUNK_CACHE.delete(oldest);
    }
    STAR_PACK_CHUNK_CACHE.set(chunkKey, { stars: compact, at: Date.now() });
    res.setHeader("Cache-Control", "public, max-age=21600");
    res.json({ tier, source, stars: compact, count: compact.length, cached: false, mirror: usedMirror });
  });
  const downloadsRootLabel = process.env.NOXCHART_DOWNLOADS_DIR ? DOWNLOADS_ROOT_DIR : "public/data/downloads";
  app.get("/api/local-data/status", (_req, res) => {
    ensureDownloadDirs();
    const listDirFiles = (dir) => {
      try {
        return fs.readdirSync(dir).filter((n) => !n.startsWith(".") && !n.endsWith(".tmp")).sort().map((name) => {
          const stat = fs.statSync(path.join(dir, name));
          return { name, byteLength: stat.size, updatedAt: Math.round(stat.mtimeMs) };
        });
      } catch {
        return [];
      }
    };
    res.setHeader("Cache-Control", "no-store");
    res.json({
      rootDir: downloadsRootLabel,
      stars: { dir: `${downloadsRootLabel}/stars`, files: listDirFiles(DOWNLOADS_STARS_DIR) },
      asteroids: { dir: `${downloadsRootLabel}/asteroids`, files: listDirFiles(DOWNLOADS_ASTEROIDS_DIR) },
      comets: { dir: `${downloadsRootLabel}/comets`, files: listDirFiles(DOWNLOADS_COMETS_DIR) },
      luna: { dir: `${downloadsRootLabel}/luna`, files: listDirFiles(DOWNLOADS_LUNA_DIR) }
    });
  });
  app.get("/api/local-data/stars", (_req, res) => {
    ensureDownloadDirs();
    try {
      const files = fs.readdirSync(DOWNLOADS_STARS_DIR).filter((name) => STAR_PACK_FILENAME_RE.test(name)).sort().map((fileName) => {
        const stat = fs.statSync(path.join(DOWNLOADS_STARS_DIR, fileName));
        const match = fileName.match(/tier([1-6])/);
        return {
          fileName,
          tier: match ? Number(match[1]) : 0,
          byteLength: stat.size,
          updatedAt: Math.round(stat.mtimeMs)
        };
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ dir: `${downloadsRootLabel}/stars`, files });
    } catch {
      res.json({ dir: `${downloadsRootLabel}/stars`, files: [] });
    }
  });
  app.get("/api/local-data/stars/:fileName", (req, res) => {
    const fileName = String(req.params.fileName || "");
    if (!STAR_PACK_FILENAME_RE.test(fileName)) {
      res.status(400).json({ error: "Invalid star pack filename" });
      return;
    }
    const fullPath = path.resolve(DOWNLOADS_STARS_DIR, fileName);
    if (!fullPath.startsWith(DOWNLOADS_STARS_DIR + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: "Star pack not found" });
      return;
    }
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(fullPath);
  });
  app.put(
    "/api/local-data/stars/:fileName",
    express.raw({ type: "application/octet-stream", limit: "80mb" }),
    (req, res) => {
      const fileName = String(req.params.fileName || "");
      if (!STAR_PACK_FILENAME_RE.test(fileName)) {
        res.status(400).json({ error: "Invalid star pack filename" });
        return;
      }
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length < 32) {
        res.status(400).json({ error: "Empty or invalid binary star pack payload" });
        return;
      }
      const fullPath = path.resolve(DOWNLOADS_STARS_DIR, fileName);
      if (!fullPath.startsWith(DOWNLOADS_STARS_DIR + path.sep)) {
        res.status(400).json({ error: "Invalid target path" });
        return;
      }
      const ok = writeFileAtomic(fullPath, buf);
      if (!ok) {
        res.status(500).json({ error: "Failed to write star pack to downloads/stars folder" });
        return;
      }
      refreshStarsDiskManifest();
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        fileName,
        byteLength: buf.length,
        savedPath: `${downloadsRootLabel}/stars/${fileName}`
      });
    }
  );
  app.delete("/api/local-data/stars/:fileName", (req, res) => {
    const fileName = String(req.params.fileName || "");
    if (!STAR_PACK_FILENAME_RE.test(fileName)) {
      res.status(400).json({ error: "Invalid star pack filename" });
      return;
    }
    const fullPath = path.resolve(DOWNLOADS_STARS_DIR, fileName);
    if (!fullPath.startsWith(DOWNLOADS_STARS_DIR + path.sep)) {
      res.status(400).json({ error: "Invalid target path" });
      return;
    }
    try {
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
      refreshStarsDiskManifest();
      res.json({ ok: true, fileName });
    } catch {
      res.status(500).json({ error: "Failed to delete star pack file" });
    }
  });
  const ALLOWED_GITHUB_HOSTS = /* @__PURE__ */ new Set([
    "github.com",
    "raw.githubusercontent.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "cdn.jsdelivr.net"
  ]);
  const isAllowedGitHubHost = (hostname) => {
    const h = hostname.toLowerCase();
    return ALLOWED_GITHUB_HOSTS.has(h) || /^[a-z0-9-]+\.github\.io$/.test(h);
  };
  app.get("/api/star-packs/github-proxy", async (req, res) => {
    const rawUrl = String(req.query.url || "").trim();
    if (!rawUrl || rawUrl.length > 1024) {
      res.status(400).json({ error: "Missing or invalid GitHub URL" });
      return;
    }
    let currentUrl;
    try {
      currentUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: "Malformed URL" });
      return;
    }
    if (currentUrl.protocol !== "https:" || !isAllowedGitHubHost(currentUrl.hostname) || !/\/noxchart_stars_tier[1-6]\.noxstars$/i.test(currentUrl.pathname)) {
      res.status(403).json({ error: "Only HTTPS GitHub URLs targeting noxchart_stars_tier1~6.noxstars are allowed" });
      return;
    }
    const MAX_PACK_BYTES = 80 * 1024 * 1024;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12e4);
    req.on("close", () => controller.abort());
    try {
      let upstream = null;
      for (let hop = 0; hop < 4; hop++) {
        const resp = await fetch(currentUrl.toString(), {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: { "User-Agent": "NoxChart-StarPackMirror/1.0" }
        });
        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get("location");
          if (!loc) break;
          const nextUrl = new URL(loc, currentUrl);
          if (nextUrl.protocol !== "https:" || !isAllowedGitHubHost(nextUrl.hostname)) {
            clearTimeout(timeout);
            res.status(403).json({ error: "Blocked redirect to non-GitHub host" });
            return;
          }
          currentUrl = nextUrl;
          continue;
        }
        upstream = resp;
        break;
      }
      if (!upstream || !upstream.ok || !upstream.body) {
        clearTimeout(timeout);
        res.status(upstream?.status === 404 ? 404 : 502).json({
          error: upstream?.status === 404 ? "Star pack not found on GitHub" : "Failed to fetch star pack from GitHub"
        });
        return;
      }
      const contentLen = Number(upstream.headers.get("content-length") || 0);
      if (contentLen > MAX_PACK_BYTES) {
        clearTimeout(timeout);
        res.status(413).json({ error: "Star pack exceeds 80 MB limit" });
        return;
      }
      const reader = upstream.body.getReader();
      let headerChecked = false;
      let totalSent = 0;
      const magicBuf = [];
      const pendingChunks = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        totalSent += value.byteLength;
        if (totalSent > MAX_PACK_BYTES) {
          await reader.cancel().catch(() => void 0);
          if (!res.headersSent) {
            res.status(413).json({ error: "Star pack exceeds 80 MB limit" });
          } else {
            res.end();
          }
          clearTimeout(timeout);
          return;
        }
        if (!headerChecked) {
          pendingChunks.push(value);
          for (let i = 0; i < value.byteLength && magicBuf.length < 4; i++) {
            magicBuf.push(value[i]);
          }
          if (magicBuf.length < 4) continue;
          const isNxst = magicBuf[0] === 78 && magicBuf[1] === 88 && magicBuf[2] === 83 && magicBuf[3] === 84;
          if (!isNxst) {
            await reader.cancel().catch(() => void 0);
            clearTimeout(timeout);
            res.status(422).json({ error: "Remote file is not a valid .noxstars binary pack" });
            return;
          }
          headerChecked = true;
          res.setHeader("Content-Type", "application/octet-stream");
          if (contentLen > 0) {
            res.setHeader("Content-Length", String(contentLen));
          }
          res.setHeader("Cache-Control", "public, max-age=3600");
          for (const chunk of pendingChunks) {
            res.write(Buffer.from(chunk));
          }
          pendingChunks.length = 0;
        } else {
          res.write(Buffer.from(value));
        }
      }
      clearTimeout(timeout);
      if (!headerChecked && !res.headersSent) {
        res.status(422).json({ error: "Empty or invalid .noxstars file" });
        return;
      }
      res.end();
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).json({ error: "GitHub mirror download failed or timed out" });
      } else {
        res.end();
      }
    }
  });
  const COBS_COMET_CACHE = /* @__PURE__ */ new Map();
  const COBS_CACHE_TTL_MS = 1e3 * 60 * 30;
  const COBS_MAX_CACHE = 120;
  function normalizeCometDesForCobs(raw) {
    const cleaned = raw.trim().replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
    const periodic = cleaned.match(/^(\d+[PD])(?:\/|\s|$)/i);
    if (periodic) return periodic[1].toUpperCase();
    const provisional = cleaned.match(/^([CPDAXI]\/\d{4}\s+[A-Z]{1,2}\d*(?:-[A-Z0-9]+)?)/i);
    if (provisional) return provisional[1].toUpperCase();
    const compact = cleaned.match(/^([CPDAXI]\/\d{4})([A-Z]{1,2}\d*)/i);
    if (compact) return `${compact[1].toUpperCase()} ${compact[2].toUpperCase()}`;
    return cleaned.slice(0, 36);
  }
  function parseNumericOrNull(v) {
    if (v === null || v === void 0 || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  app.get("/api/cobs/comet", async (req, res) => {
    const rawDes = String(req.query.des || "").trim();
    if (!rawDes || rawDes.length > 80) {
      res.status(400).json({ error: "Missing comet designation" });
      return;
    }
    const des = normalizeCometDesForCobs(rawDes);
    if (!des || !/^[A-Za-z0-9][A-Za-z0-9/\-\s]{0,38}$/.test(des)) {
      res.status(400).json({ error: "Invalid comet designation format" });
      return;
    }
    const cacheKey = des.toUpperCase();
    const cached = COBS_COMET_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.at < COBS_CACHE_TTL_MS) {
      res.setHeader("Cache-Control", "public, max-age=1800");
      res.json(cached.payload);
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12e3);
    try {
      const cometParams = new URLSearchParams({
        des,
        "alt-des": "true",
        orbit: "true",
        "phys-par": "true"
      });
      const cometResp = await fetch(`https://cobs.si/api/comet.api?${cometParams.toString()}`, {
        signal: controller.signal,
        headers: { Accept: "application/json", "User-Agent": "NoxChart/1.0" }
      });
      if (!cometResp.ok) {
        clearTimeout(timeout);
        res.status(cometResp.status === 404 ? 404 : 502).json({
          found: false,
          des,
          error: "Comet not found in COBS"
        });
        return;
      }
      const cometJson = await cometResp.json();
      if (!cometJson.object) {
        clearTimeout(timeout);
        res.status(404).json({ found: false, des, error: "Comet record unavailable in COBS" });
        return;
      }
      const queryDes = cometJson.object.mpc_name || cometJson.object.name || des;
      const fromDate = new Date(Date.now() - 1e3 * 60 * 60 * 24 * 540).toISOString().slice(0, 10);
      let obsObjects = [];
      let totalObsCount = 0;
      const fetchObsList = async (withFromDate) => {
        const obsParams = new URLSearchParams({
          format: "json",
          des: queryDes,
          page: "1"
        });
        if (withFromDate) obsParams.set("from-date", fromDate);
        const r = await fetch(`https://cobs.si/api/obs_list.api?${obsParams.toString()}`, {
          signal: controller.signal,
          headers: { Accept: "application/json", "User-Agent": "NoxChart/1.0" }
        });
        if (!r.ok) return null;
        return await r.json();
      };
      try {
        let obsJson = await fetchObsList(true);
        if (!obsJson || !Array.isArray(obsJson.objects) || obsJson.objects.length === 0) {
          obsJson = await fetchObsList(false);
        }
        if (obsJson && Array.isArray(obsJson.objects)) {
          obsObjects = obsJson.objects;
          totalObsCount = Number(obsJson.info?.recordsTotal ?? obsObjects.length) || obsObjects.length;
        }
      } catch {
      }
      clearTimeout(timeout);
      const recentObservations = obsObjects.slice(0, 12).map((o) => {
        const observerObj = o.observer || null;
        const obsMethodObj = o.obs_method || null;
        const instTypeObj = o.instrument_type || null;
        const firstName = String(observerObj?.first_name ?? "").trim();
        const lastName = String(observerObj?.last_name ?? "").trim();
        const observerName = [firstName, lastName].filter(Boolean).join(" ") || String(observerObj?.icq_name ?? "").trim() || "Observer";
        const tailLen = parseNumericOrNull(o.tail_length);
        const tailUnit = o.tail_length_unit ? String(o.tail_length_unit) : null;
        return {
          obsDate: String(o.obs_date ?? ""),
          type: String(o.type ?? ""),
          // 'V' visual, 'C' CCD/CMOS
          magnitude: parseNumericOrNull(o.magnitude),
          comaArcmin: parseNumericOrNull(o.coma_diameter),
          dc: o.coma_dc !== null && o.coma_dc !== void 0 && String(o.coma_dc).trim() !== "" ? String(o.coma_dc).trim() : null,
          tailLength: tailLen,
          tailUnit,
          tailPa: parseNumericOrNull(o.tail_pa),
          methodKey: obsMethodObj?.key ? String(obsMethodObj.key) : null,
          methodName: obsMethodObj?.name ? String(obsMethodObj.name) : null,
          instrumentApertureCm: parseNumericOrNull(o.instrument_aperture),
          instrumentType: instTypeObj?.name ? String(instTypeObj.name) : null,
          observer: observerName,
          country: observerObj?.country ? String(observerObj.country) : null,
          location: o.location ? String(o.location) : null
        };
      });
      const validMags = recentObservations.map((r) => r.magnitude).filter((m) => m !== null);
      const visualObs = recentObservations.find((r) => r.type === "V" && r.magnitude !== null) ?? null;
      const ccdObs = recentObservations.find((r) => r.type !== "V" && r.magnitude !== null) ?? null;
      const latestComaObs = recentObservations.find((r) => r.comaArcmin !== null) ?? null;
      const latestDcObs = recentObservations.find((r) => r.dc !== null) ?? null;
      const latestTailObs = recentObservations.find((r) => r.tailLength !== null) ?? null;
      let medianRecentMag = null;
      if (validMags.length > 0) {
        const sorted = [...validMags].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        medianRecentMag = sorted.length % 2 === 1 ? sorted[mid] : Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2));
      }
      const rawLightcurve = [];
      for (let i = 0; i < obsObjects.length; i++) {
        const o = obsObjects[i];
        const mag = parseNumericOrNull(o.magnitude);
        if (mag === null || mag < -5 || mag > 26) continue;
        const dateStr = String(o.obs_date ?? "").trim();
        if (!dateStr) continue;
        const iso = dateStr.includes("T") ? dateStr : `${dateStr.replace(" ", "T")}Z`;
        const t = Date.parse(iso);
        if (!Number.isFinite(t)) continue;
        const obsType = String(o.type ?? "").toUpperCase() === "V" ? "V" : "C";
        rawLightcurve.push({ t, m: Number(mag.toFixed(2)), type: obsType });
      }
      rawLightcurve.sort((a, b) => a.t - b.t);
      const MAX_LIGHTCURVE_POINTS = 140;
      let lightcurve = rawLightcurve;
      if (rawLightcurve.length > MAX_LIGHTCURVE_POINTS) {
        const sampled = [];
        const step = (rawLightcurve.length - 1) / (MAX_LIGHTCURVE_POINTS - 1);
        for (let k = 0; k < MAX_LIGHTCURVE_POINTS; k++) {
          sampled.push(rawLightcurve[Math.round(k * step)]);
        }
        lightcurve = sampled;
      }
      const obj = cometJson.object;
      const orb = cometJson.orbit;
      const phys = cometJson["phys-par"];
      const payload = {
        found: true,
        des: queryDes,
        object: {
          id: obj.id ?? null,
          type: obj.type ?? null,
          name: obj.name ?? queryDes,
          fullname: obj.fullname ?? queryDes,
          mpcName: obj.mpc_name ?? queryDes,
          currentMag: parseNumericOrNull(obj.current_mag),
          perihelionDate: obj.perihelion_date ?? null,
          perihelionMag: parseNumericOrNull(obj.perihelion_mag),
          peakMag: parseNumericOrNull(obj.peak_mag),
          peakMagDate: obj.peak_mag_date ?? null,
          isObserved: Boolean(obj.is_observed),
          isActive: Boolean(obj.is_active),
          aliases: Array.isArray(obj.alias) ? obj.alias.slice(0, 6) : []
        },
        orbit: orb ? {
          e: parseNumericOrNull(orb.e),
          a: parseNumericOrNull(orb.a),
          q: parseNumericOrNull(orb.q),
          ad: parseNumericOrNull(orb.ad),
          i: parseNumericOrNull(orb.i),
          om: parseNumericOrNull(orb.om),
          w: parseNumericOrNull(orb.w),
          tpCd: orb.tp_cd ?? null,
          periodYears: parseNumericOrNull(orb.per),
          epoch: orb.epoch ?? null,
          reference: orb.reference ?? null
        } : null,
        physPar: phys ? {
          H0: parseNumericOrNull(phys.H0),
          n: parseNumericOrNull(phys.n),
          source: phys.source ?? null
        } : null,
        summary: {
          totalObservations: totalObsCount,
          latestObsDate: recentObservations[0]?.obsDate ?? null,
          medianRecentMag,
          latestVisualMag: visualObs?.magnitude ?? null,
          latestVisualDate: visualObs?.obsDate ?? null,
          latestCcdMag: ccdObs?.magnitude ?? null,
          latestCcdDate: ccdObs?.obsDate ?? null,
          latestComaArcmin: latestComaObs?.comaArcmin ?? null,
          latestDc: latestDcObs?.dc ?? null,
          latestTailLength: latestTailObs?.tailLength ?? null,
          latestTailUnit: latestTailObs?.tailUnit ?? null,
          latestTailPa: latestTailObs?.tailPa ?? null
        },
        lightcurve,
        recentObservations,
        cobsUrl: obj.id ? `https://cobs.si/comet/${obj.id}/` : `https://cobs.si/`,
        fetchedAt: Date.now()
      };
      if (COBS_COMET_CACHE.size >= COBS_MAX_CACHE) {
        const oldest = COBS_COMET_CACHE.keys().next().value;
        if (oldest) COBS_COMET_CACHE.delete(oldest);
      }
      COBS_COMET_CACHE.set(cacheKey, { at: Date.now(), payload });
      res.setHeader("Cache-Control", "public, max-age=1800");
      res.json(payload);
    } catch {
      clearTimeout(timeout);
      res.status(502).json({ found: false, des, error: "Failed to contact COBS database" });
    }
  });
  const SUPERNOVAE_CACHE_TTL_MS = 30 * 60 * 1e3;
  const SUPERNOVAE_FORCE_COOLDOWN_MS = 30 * 1e3;
  const SUPERNOVAE_UPSTREAM_URLS = [
    "https://www.rochesterastronomy.org/supernova.html",
    "https://www.physics.purdue.edu/brightsupernovae/supernova.html"
  ];
  let supernovaeCache = null;
  function decodeHtmlEntitiesPlain(input) {
    return input.replace(/<[^>]*>/g, " ").replace(/<[^>\n]*$/g, " ").replace(/&deg;/gi, "\xB0").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_m, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code >= 32 && code <= 1114111 ? String.fromCodePoint(code) : "";
    }).replace(/\s+/g, " ").trim();
  }
  function formatSupernovaDisplayName(rawLabel, snId) {
    const cleaned = decodeHtmlEntitiesPlain(rawLabel).slice(0, 40);
    if (!cleaned) return `SN ${snId}`;
    if (/^(SN|AT|PSN|PNV|TCP)\b/i.test(cleaned) || /^AT\d/i.test(cleaned)) {
      return cleaned;
    }
    if (/^\d{4}[a-z]{1,6}$/i.test(cleaned)) {
      return `SN ${cleaned}`;
    }
    return cleaned;
  }
  function parseRochesterSupernovaeHtml(html) {
    const byId = /* @__PURE__ */ new Map();
    const summaryTableStart = html.search(/All active supernova over mag/i);
    if (summaryTableStart >= 0) {
      const tableEnd = html.indexOf("</table>", summaryTableStart);
      if (tableEnd > summaryTableStart) {
        const tableHtml = html.slice(summaryTableStart, tableEnd);
        const rowRe = /<tr>\s*<td><a href="#([0-9]{4}[A-Za-z0-9_-]{1,16})"[^>]*>([^<]+)<\/a><\/td>\s*<td>([^<]+)<\/td>\s*<td>([^<]+)<\/td>\s*<td>(?:<a[^>]*ra=([0-9.\-]+)&(?:amp;)?de=([0-9.\-+]+)[^>]*>)?([^<]*)(?:<\/a>)?<\/td>\s*<\/tr>/gi;
        let m;
        while ((m = rowRe.exec(tableHtml)) !== null) {
          const snId = m[1].trim();
          const rawLabel = m[2].trim();
          const rawMagStr = m[3].trim();
          const isStaleOverMonth = rawMagStr.includes("*");
          const mag = Number.parseFloat(rawMagStr.replace(/[^0-9.\-+]/g, ""));
          const snType = decodeHtmlEntitiesPlain(m[4]).slice(0, 24) || "unk";
          const raHours = Number.parseFloat(m[5]);
          const decDeg = Number.parseFloat(m[6]);
          const hostGalaxy = decodeHtmlEntitiesPlain(m[7]).slice(0, 64) || "none";
          if (!snId || !Number.isFinite(mag) || !Number.isFinite(raHours) || !Number.isFinite(decDeg) || decDeg < -90 || decDeg > 90) {
            continue;
          }
          const raDeg = (raHours * 15 % 360 + 360) % 360;
          byId.set(snId.toLowerCase(), {
            snId,
            displayName: formatSupernovaDisplayName(rawLabel, snId),
            mag,
            snType,
            raDeg,
            decDeg,
            hostGalaxy,
            isActiveBright: true,
            isStaleOverMonth,
            tnsUrl: `https://www.wis-tns.org/object/${encodeURIComponent(snId)}`,
            rochesterUrl: `https://www.rochesterastronomy.org/supernova.html#${encodeURIComponent(snId)}`
          });
        }
      }
    }
    const activeBrightCount = byId.size;
    const enrichFromBlock = (snId, rawLabel, blockHtml, inheritedDiscoverer) => {
      const key = snId.toLowerCase();
      const existing = byId.get(key);
      const coordMatch = blockHtml.match(
        /wikisky\.org\/\?ra=([0-9.\-]+)&(?:amp;)?de=([0-9.\-+]+)/i
      );
      let raDeg = existing?.raDeg;
      let decDeg = existing?.decDeg;
      if (coordMatch) {
        const rh = Number.parseFloat(coordMatch[1]);
        const dd = Number.parseFloat(coordMatch[2]);
        if (Number.isFinite(rh) && Number.isFinite(dd) && dd >= -90 && dd <= 90) {
          raDeg = (rh * 15 % 360 + 360) % 360;
          decDeg = dd;
        }
      }
      if (raDeg === void 0 || decDeg === void 0) return;
      const magMatch = blockHtml.match(/Mag\s+([0-9]+(?:\.[0-9]+)?)(?::([0-9]{1,2}\/[0-9]{1,2}(?:\/[0-9]{2,4})?))?/i);
      const parsedMag = magMatch ? Number.parseFloat(magMatch[1]) : NaN;
      const mag = existing ? existing.mag : parsedMag;
      if (!Number.isFinite(mag)) return;
      if (!existing && mag > 18) return;
      const lastObsDate = magMatch?.[2]?.trim().slice(0, 16);
      const typeMatch = blockHtml.match(/Type\s+([A-Za-z0-9+\-?./ ]{1,24}?)(?:\s*\(|\s*<|\s*,|\s*$)/i);
      const parsedType = typeMatch ? decodeHtmlEntitiesPlain(typeMatch[1]).slice(0, 24) : "";
      const snType = existing && existing.snType && existing.snType !== "unk" ? existing.snType : parsedType && parsedType.toLowerCase() !== "unknown" ? parsedType : existing?.snType || "unk";
      const discDateMatch = blockHtml.match(/discovered\s+(\d{4}\/\d{1,2}\/\d{1,2}(?:\.\d+)?)/i);
      const discoveryDate = discDateMatch ? discDateMatch[1].slice(0, 10) : existing?.discoveryDate;
      let discoverer = existing?.discoverer;
      const plainBlock = decodeHtmlEntitiesPlain(blockHtml);
      const byMatch = plainBlock.match(
        /discovered\s+\d{4}\/\d{1,2}\/\d{1,2}(?:\.\d+)?\s+by\s+(.{2,100}?)(?:\s+at\s+R\.?A\.?|\s+Found\s+in|\s+Mag\s+|\s+Located\s+|\s*\(|$)/i
      );
      if (byMatch) {
        const cleanDisc = byMatch[1].replace(/[.,;:]+$/, "").trim();
        if (cleanDisc) discoverer = cleanDisc.slice(0, 64);
      } else if (!discoverer && inheritedDiscoverer) {
        discoverer = inheritedDiscoverer.slice(0, 64);
      }
      let hostGalaxy = existing?.hostGalaxy || "none";
      const foundInMatch = blockHtml.match(/Found in\s+(?:<a[^>]*>)?([^<]+)(?:<\/a>)?/i);
      const hostParenMatch = blockHtml.match(/\(host\s+(?:<a[^>]*>)?([^<)]+)(?:<\/a>)?\s*\)/i);
      const candidateHost = decodeHtmlEntitiesPlain(
        foundInMatch?.[1] || hostParenMatch?.[1] || ""
      ).slice(0, 64);
      if (candidateHost && (hostGalaxy === "none" || hostGalaxy === "anonymous" || !existing)) {
        hostGalaxy = candidateHost;
      }
      let offsetText = existing?.offsetText;
      const offsetMatch = blockHtml.match(
        /Located\s+([^<(\n]{4,90}?)\s+of the center/i
      );
      if (offsetMatch) {
        offsetText = decodeHtmlEntitiesPlain(offsetMatch[1]).slice(0, 80);
      }
      let redshift = existing?.redshift;
      const zMatch = blockHtml.match(/z(?:host)?\s*=\s*([0-9.]+)/i);
      if (zMatch) {
        redshift = zMatch[1].slice(0, 16);
      }
      const aliases = [];
      const aliasRe = /\(=\s*([^()<>]{2,40})\)/g;
      let am;
      while ((am = aliasRe.exec(blockHtml.slice(0, 420))) !== null) {
        const a = decodeHtmlEntitiesPlain(am[1]).slice(0, 40);
        if (a && !aliases.includes(a)) aliases.push(a);
        if (aliases.length >= 6) break;
      }
      let subPageUrl = existing?.subPageUrl;
      const subMatch = blockHtml.match(/href="(sn\d{4}\/[A-Za-z0-9_.\-]+\.html)"/i);
      if (subMatch) {
        subPageUrl = `https://www.rochesterastronomy.org/${subMatch[1]}`;
      }
      byId.set(key, {
        snId,
        displayName: existing?.displayName || formatSupernovaDisplayName(rawLabel, snId),
        mag,
        snType,
        raDeg,
        decDeg,
        hostGalaxy,
        discoveryDate,
        lastObsDate: lastObsDate || existing?.lastObsDate,
        discoverer,
        offsetText,
        redshift,
        aliases: aliases.length > 0 ? aliases : existing?.aliases,
        isActiveBright: existing?.isActiveBright ?? false,
        isStaleOverMonth: existing?.isStaleOverMonth ?? false,
        tnsUrl: `https://www.wis-tns.org/object/${encodeURIComponent(snId)}`,
        rochesterUrl: `https://www.rochesterastronomy.org/supernova.html#${encodeURIComponent(snId)}`,
        subPageUrl
      });
    };
    const featuredRe = /<a id="([0-9]{4}[A-Za-z0-9]{1,12})">([^<]+)<\/a>/g;
    let fm;
    while ((fm = featuredRe.exec(html)) !== null) {
      const snId = fm[1].trim();
      const rawLabel = fm[2].trim();
      const startIdx = fm.index;
      const endTable = html.indexOf("</table>", startIdx);
      const endBr = html.indexOf('<br clear="all"', startIdx);
      let endIdx = startIdx + 2200;
      if (endTable > startIdx && endTable < endIdx) endIdx = endTable;
      if (endBr > startIdx && endBr < endIdx) endIdx = endBr;
      enrichFromBlock(snId, rawLabel, html.slice(startIdx, endIdx));
    }
    const ulRe = /<label>([\s\S]{0,600}?)<\/label>([\s\S]*?)<\/ul>/gi;
    let um;
    while ((um = ulRe.exec(html)) !== null) {
      const labelClean = decodeHtmlEntitiesPlain(um[1]);
      const discByMatch = labelClean.match(/discovered by\s+(.+)$/i);
      const groupDiscoverer = discByMatch ? discByMatch[1].trim().slice(0, 64) : void 0;
      const listHtml = um[2];
      const liRe = /<li id="([0-9]{4}[A-Za-z0-9]{1,12})">([\s\S]*?)<\/li>/gi;
      let lm;
      while ((lm = liRe.exec(listHtml)) !== null) {
        const snId = lm[1].trim();
        const body = lm[2];
        const rawLabelMatch = body.match(/^([A-Za-z0-9+\-_]+)/);
        const rawLabel = rawLabelMatch ? rawLabelMatch[1] : snId;
        enrichFromBlock(snId, rawLabel, body, groupDiscoverer);
      }
    }
    const sorted = Array.from(byId.values()).sort((a, b) => {
      if (a.isActiveBright !== b.isActiveBright) return a.isActiveBright ? -1 : 1;
      if (a.isStaleOverMonth !== b.isStaleOverMonth) return a.isStaleOverMonth ? 1 : -1;
      return a.mag - b.mag || a.snId.localeCompare(b.snId);
    }).slice(0, 120);
    return {
      activeBrightCount,
      supernovae: sorted
    };
  }
  app.get("/api/supernovae/latest", async (req, res) => {
    const forceRefresh = req.query.refresh === "1";
    const now = Date.now();
    if (supernovaeCache) {
      const cacheFresh = now - supernovaeCache.at < SUPERNOVAE_CACHE_TTL_MS;
      const withinForceCooldown = forceRefresh && now - supernovaeCache.lastUpstreamFetchAt < SUPERNOVAE_FORCE_COOLDOWN_MS;
      if (!forceRefresh && cacheFresh || withinForceCooldown) {
        res.setHeader("Cache-Control", "public, max-age=600");
        res.json(supernovaeCache.payload);
        return;
      }
    }
    let html = null;
    let usedUrl = SUPERNOVAE_UPSTREAM_URLS[0];
    for (const url of SUPERNOVAE_UPSTREAM_URLS) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 16e3);
      try {
        const resp = await fetch(url, {
          signal: controller.signal,
          headers: {
            "User-Agent": "NoxChart/1.0 (Astronomy Sky Atlas)",
            Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8"
          }
        });
        clearTimeout(timeout);
        if (!resp.ok) continue;
        const buf = await resp.arrayBuffer();
        html = new TextDecoder("latin1").decode(buf);
        usedUrl = url;
        if (html.length > 5e3) break;
      } catch {
        clearTimeout(timeout);
      }
    }
    if (!html) {
      if (supernovaeCache) {
        res.setHeader("Cache-Control", "public, max-age=300");
        res.json(supernovaeCache.payload);
        return;
      }
      res.status(502).json({
        error: "Rochester Astronomy \uCD08\uC2E0\uC131 \uBAA9\uB85D \uC11C\uBC84\uC5D0 \uC5F0\uACB0\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4."
      });
      return;
    }
    const parsed = parseRochesterSupernovaeHtml(html);
    const payload = {
      source: "Latest Supernovae (Rochester Astronomy)",
      sourceUrl: usedUrl,
      fetchedAt: now,
      activeBrightCount: parsed.activeBrightCount,
      totalCount: parsed.supernovae.length,
      supernovae: parsed.supernovae
    };
    supernovaeCache = {
      at: now,
      lastUpstreamFetchAt: now,
      payload
    };
    res.setHeader("Cache-Control", "public, max-age=600");
    res.json(payload);
  });
  const SUPERNOVA_DETAIL_CACHE = /* @__PURE__ */ new Map();
  const SUPERNOVA_DETAIL_TTL_MS = 30 * 60 * 1e3;
  const SUPERNOVA_DETAIL_COOLDOWN_MS = 20 * 1e3;
  const SN_ID_RE = /^[0-9]{4}[A-Za-z0-9_-]{1,16}$/;
  const SN_SUBPAGE_RE = /^sn(\d{4})\/[A-Za-z0-9_.\-]{1,64}\.html$/;
  function sanitizeExternalHttpUrl(raw, baseDirUrl) {
    const trimmed = raw.trim();
    if (!trimmed || /^javascript:/i.test(trimmed) || /^data:/i.test(trimmed) || trimmed.startsWith("/cdn-cgi/")) {
      return void 0;
    }
    try {
      const resolved = baseDirUrl ? new URL(trimmed, baseDirUrl) : new URL(trimmed);
      if (resolved.protocol !== "https:" && resolved.protocol !== "http:") return void 0;
      const host = resolved.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host.startsWith("10.") || host.startsWith("192.168.") || host.startsWith("169.254.")) {
        return void 0;
      }
      return resolved.toString();
    } catch {
      return void 0;
    }
  }
  function parseRochesterObsTimestamp(dateStr) {
    const m = dateStr.trim().match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:\.(\d+))?/);
    if (!m) return NaN;
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    const frac = m[4] ? Number(`0.${m[4]}`) : 0;
    const ms = Date.UTC(year, month, day) + Math.round(frac * 86400 * 1e3);
    return Number.isFinite(ms) ? ms : NaN;
  }
  function parseRochesterSupernovaDetailHtml(snId, subPageRel, html) {
    const dirMatch = subPageRel.match(/^(sn\d{4})\/.+$/);
    const subDir = dirMatch ? dirMatch[1] : `sn${snId.slice(0, 4)}`;
    const baseDirUrl = `https://www.rochesterastronomy.org/${subDir}/`;
    const subPageUrl = `https://www.rochesterastronomy.org/${subPageRel}`;
    const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeHtmlEntitiesPlain(titleMatch[1]).slice(0, 120) : void 0;
    let thumbnailUrl;
    const imgMatch = html.match(/<img[^>]+src="([A-Za-z0-9_.\-]+\.(?:jpg|jpeg|png|gif|webp))"/i);
    if (imgMatch) {
      thumbnailUrl = `https://www.rochesterastronomy.org/${subDir}/${imgMatch[1]}`;
    }
    let summaryText;
    const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let pm;
    while ((pm = pRe.exec(html)) !== null) {
      const text = decodeHtmlEntitiesPlain(pm[1]);
      if (/Discovered by|Type\s+[A-Za-z0-9]|Constellation/i.test(text) && text.length > 20) {
        summaryText = text.slice(0, 480);
        break;
      }
    }
    const references = [];
    const spectraLinks = [];
    const ulRe = /<ul\b[^>]*>([\s\S]*?)<\/ul>/gi;
    let um;
    while ((um = ulRe.exec(html)) !== null) {
      const ulStart = um.index;
      const beforeContext = html.slice(Math.max(0, ulStart - 120), ulStart);
      const ulBody = um[1];
      const isSpectraList = /Light curves and Spectra/i.test(beforeContext) || /Light curves and Spectra/i.test(ulBody);
      const isRefList = /Web pages dedicated/i.test(ulBody) || /Web pages dedicated/i.test(beforeContext);
      if (!isSpectraList && !isRefList) continue;
      const liParts = ulBody.split(/<li\b[^>]*>/i).slice(1);
      for (const liRaw of liParts) {
        const cleanChunk = liRaw.split(/<\/li>/i)[0] || liRaw;
        const aMatch = cleanChunk.match(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!aMatch) continue;
        const safeUrl = sanitizeExternalHttpUrl(aMatch[1], baseDirUrl);
        if (!safeUrl) continue;
        const linkText = decodeHtmlEntitiesPlain(aMatch[2]).slice(0, 80);
        const prefixText = decodeHtmlEntitiesPlain(cleanChunk.slice(0, aMatch.index)).slice(0, 48);
        const suffixText = decodeHtmlEntitiesPlain(
          cleanChunk.slice((aMatch.index ?? 0) + aMatch[0].length)
        ).slice(0, 48);
        const fullLabel = [prefixText, linkText, suffixText].filter(Boolean).join(" ").slice(0, 110);
        if (!fullLabel) continue;
        if (isSpectraList) {
          if (spectraLinks.length < 12) {
            spectraLinks.push({ label: fullLabel, url: safeUrl });
          }
        } else if (references.length < 12) {
          references.push({
            source: prefixText || void 0,
            label: linkText || fullLabel,
            url: safeUrl
          });
        }
      }
    }
    const observations = [];
    const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
    let tm;
    while ((tm = tableRe.exec(html)) !== null) {
      const tableBody = tm[1];
      if (!/Image Credit|<th>Date<\/th>/i.test(tableBody)) continue;
      const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
      let rm;
      while ((rm = rowRe.exec(tableBody)) !== null) {
        const rowHtml = rm[1];
        if (/<th\b/i.test(rowHtml)) continue;
        const tdRe = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
        const cells = [];
        let cm;
        while ((cm = tdRe.exec(rowHtml)) !== null) {
          cells.push(cm[1]);
        }
        if (cells.length < 2) continue;
        const creditCell = cells[0] || "";
        const dateText = decodeHtmlEntitiesPlain(cells[1] || "").slice(0, 24);
        const magText = decodeHtmlEntitiesPlain(cells[2] || "").slice(0, 24);
        const filterText = decodeHtmlEntitiesPlain(cells[3] || "").slice(0, 20);
        const commentsText = decodeHtmlEntitiesPlain(cells[4] || "").slice(0, 160);
        const timestampMs = parseRochesterObsTimestamp(dateText);
        if (!Number.isFinite(timestampMs)) continue;
        const observer = decodeHtmlEntitiesPlain(creditCell).slice(0, 64) || "Observer";
        const imgLinkMatch = creditCell.match(/<a\b[^>]*href="([^"]+)"/i);
        const imageUrl = imgLinkMatch ? sanitizeExternalHttpUrl(imgLinkMatch[1], baseDirUrl) : void 0;
        const magNumMatch = magText.match(/([0-9]+(?:\.[0-9]+)?)/);
        const parsedMag = magNumMatch ? Number.parseFloat(magNumMatch[1]) : NaN;
        const mag = Number.isFinite(parsedMag) && parsedMag >= 0 && parsedMag <= 25 ? parsedMag : null;
        observations.push({
          observer,
          date: dateText,
          timestampMs,
          mag,
          filter: filterText,
          comments: commentsText,
          imageUrl
        });
      }
      if (observations.length > 0) break;
    }
    observations.sort((a, b) => a.timestampMs - b.timestampMs);
    const photoObs = observations.filter((o) => o.mag !== null);
    let peakMag = null;
    let peakDate = null;
    for (const o of photoObs) {
      if (o.mag !== null && (peakMag === null || o.mag < peakMag)) {
        peakMag = o.mag;
        peakDate = o.date;
      }
    }
    const latestPhoto = photoObs.length > 0 ? photoObs[photoObs.length - 1] : null;
    const firstObsDate = observations.length > 0 ? observations[0].date : null;
    const lastObsDate = observations.length > 0 ? observations[observations.length - 1].date : null;
    const lightcurve = photoObs.map((o) => {
      const fUp = (o.filter || "").trim().toUpperCase();
      const isBand = fUp === "V" || fUp === "VIS" || fUp === "VISUAL" || fUp === "B" || fUp === "R" || fUp === "I" || fUp === "G" || fUp === "TG" || fUp === "CV" || fUp === "VR";
      return {
        t: o.timestampMs,
        m: o.mag,
        type: isBand ? "V" : "C",
        filter: o.filter || (isBand ? "V" : "C")
      };
    });
    const recentObservations = [...observations].reverse().slice(0, 120);
    return {
      snId,
      hasSubPage: true,
      subPageUrl,
      fetchedAt: Date.now(),
      title,
      summaryText,
      thumbnailUrl,
      summary: {
        totalObservations: observations.length,
        photometryCount: photoObs.length,
        peakMag,
        peakDate,
        latestMag: latestPhoto?.mag ?? null,
        latestDate: latestPhoto?.date ?? null,
        latestFilter: latestPhoto?.filter || null,
        firstObsDate,
        lastObsDate
      },
      lightcurve,
      recentObservations,
      references,
      spectraLinks
    };
  }
  app.get("/api/supernovae/detail", async (req, res) => {
    const rawSnId = typeof req.query.snId === "string" ? req.query.snId.trim() : "";
    const rawSubPage = typeof req.query.subPage === "string" ? req.query.subPage.trim() : "";
    const forceRefresh = req.query.refresh === "1";
    if (!SN_ID_RE.test(rawSnId)) {
      res.status(400).json({ error: "\uC720\uD6A8\uD558\uC9C0 \uC54A\uC740 \uCD08\uC2E0\uC131 \uC2DD\uBCC4\uC790\uC785\uB2C8\uB2E4." });
      return;
    }
    const year = rawSnId.slice(0, 4);
    const subPageRel = SN_SUBPAGE_RE.test(rawSubPage) ? rawSubPage : `sn${year}/sn${rawSnId.toLowerCase()}.html`;
    const cacheKey = `${rawSnId.toLowerCase()}|${subPageRel}`;
    const now = Date.now();
    const cached = SUPERNOVA_DETAIL_CACHE.get(cacheKey);
    if (cached) {
      const fresh = now - cached.at < SUPERNOVA_DETAIL_TTL_MS;
      const inCooldown = forceRefresh && now - cached.lastFetchAt < SUPERNOVA_DETAIL_COOLDOWN_MS;
      if (!forceRefresh && fresh || inCooldown) {
        res.setHeader("Cache-Control", "public, max-age=600");
        res.json(cached.payload);
        return;
      }
    }
    const candidateUrls = [
      `https://www.rochesterastronomy.org/${subPageRel}`,
      `https://www.physics.purdue.edu/brightsupernovae/${subPageRel}`
    ];
    let html = null;
    let got404 = false;
    for (const url of candidateUrls) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12e3);
      try {
        const resp = await fetch(url, {
          signal: controller.signal,
          headers: {
            "User-Agent": "NoxChart/1.0 (Astronomy Sky Atlas)",
            Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8"
          }
        });
        clearTimeout(timeout);
        if (resp.status === 404) {
          got404 = true;
          continue;
        }
        if (!resp.ok) continue;
        const buf = await resp.arrayBuffer();
        html = new TextDecoder("latin1").decode(buf);
        if (html.length > 300) break;
      } catch {
        clearTimeout(timeout);
      }
    }
    let payload;
    if (html) {
      payload = parseRochesterSupernovaDetailHtml(rawSnId, subPageRel, html);
    } else if (got404) {
      payload = {
        snId: rawSnId,
        hasSubPage: false,
        fetchedAt: now,
        summary: {
          totalObservations: 0,
          photometryCount: 0,
          peakMag: null,
          peakDate: null,
          latestMag: null,
          latestDate: null,
          latestFilter: null,
          firstObsDate: null,
          lastObsDate: null
        },
        lightcurve: [],
        recentObservations: [],
        references: [],
        spectraLinks: []
      };
    } else {
      if (cached) {
        res.setHeader("Cache-Control", "public, max-age=300");
        res.json(cached.payload);
        return;
      }
      res.status(502).json({ error: "Rochester Astronomy \uCD08\uC2E0\uC131 \uC0C1\uC138 \uD398\uC774\uC9C0\uB97C \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4." });
      return;
    }
    if (SUPERNOVA_DETAIL_CACHE.size >= 120) {
      const oldestKey = SUPERNOVA_DETAIL_CACHE.keys().next().value;
      if (oldestKey) SUPERNOVA_DETAIL_CACHE.delete(oldestKey);
    }
    SUPERNOVA_DETAIL_CACHE.set(cacheKey, {
      at: now,
      lastFetchAt: now,
      payload
    });
    res.setHeader("Cache-Control", "public, max-age=600");
    res.json(payload);
  });
  const ALLOWED_TRANSLATE_LANGS = /* @__PURE__ */ new Set(["en", "ja", "zh-CN", "zh-TW", "es", "fr", "de"]);
  const TRANSLATION_CACHE = /* @__PURE__ */ new Map();
  const TRANSLATION_CACHE_MAX = 5e3;
  const SERVER_HANGUL_RE = /[가-힣]/;
  async function translateSingleKoText(text, targetLang) {
    const cacheKey = `${targetLang}|${text}`;
    const hit = TRANSLATION_CACHE.get(cacheKey);
    if (hit !== void 0) return hit;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text
    )}&langpair=${encodeURIComponent(`ko|${targetLang}`)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8e3);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent": "NoxChart/1.0 (Astronomy Sky Atlas)",
          Accept: "application/json"
        }
      });
      clearTimeout(timer);
      if (!resp.ok) return text;
      const json = await resp.json();
      const rawTranslated = json?.responseStatus === 200 && typeof json.responseData?.translatedText === "string" ? decodeHtmlEntitiesPlain(json.responseData.translatedText).slice(0, 320) : "";
      if (!rawTranslated || /MYMEMORY WARNING/i.test(rawTranslated)) {
        return text;
      }
      if (rawTranslated !== text && !SERVER_HANGUL_RE.test(rawTranslated)) {
        if (TRANSLATION_CACHE.size >= TRANSLATION_CACHE_MAX) {
          const oldestKey = TRANSLATION_CACHE.keys().next().value;
          if (oldestKey) TRANSLATION_CACHE.delete(oldestKey);
        }
        TRANSLATION_CACHE.set(cacheKey, rawTranslated);
      }
      return rawTranslated;
    } catch {
      clearTimeout(timer);
      return text;
    }
  }
  app.post("/api/translate", express.json({ limit: "64kb" }), async (req, res) => {
    const body = req.body;
    const targetLang = typeof body?.targetLang === "string" ? body.targetLang.trim() : "";
    if (!ALLOWED_TRANSLATE_LANGS.has(targetLang)) {
      res.status(400).json({ error: "\uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uBC88\uC5ED \uC5B8\uC5B4\uC785\uB2C8\uB2E4." });
      return;
    }
    if (!Array.isArray(body?.texts)) {
      res.status(400).json({ error: "\uBC88\uC5ED\uD560 \uD14D\uC2A4\uD2B8 \uBC30\uC5F4\uC774 \uD544\uC694\uD569\uB2C8\uB2E4." });
      return;
    }
    const uniqueTexts = [];
    const seen = /* @__PURE__ */ new Set();
    for (const item of body.texts) {
      if (typeof item !== "string") continue;
      const clean = item.trim().slice(0, 240);
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      uniqueTexts.push(clean);
      if (uniqueTexts.length >= 45) break;
    }
    const translations = {};
    const toFetch = [];
    for (const t of uniqueTexts) {
      const hit = TRANSLATION_CACHE.get(`${targetLang}|${t}`);
      if (hit !== void 0) {
        translations[t] = hit;
      } else {
        toFetch.push(t);
      }
    }
    let cursor = 0;
    const workerCount = Math.min(6, toFetch.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < toFetch.length) {
          const idx = cursor++;
          const src = toFetch[idx];
          translations[src] = await translateSingleKoText(src, targetLang);
        }
      })
    );
    res.setHeader("Cache-Control", "no-store");
    res.json({ targetLang, translations });
  });
  let spaceWeatherCache = null;
  const SPACE_WEATHER_TTL_MS = 5 * 60 * 1e3;
  async function fetchNoaaJson(url, timeoutMs = 8e3) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { "User-Agent": "NoxChart/1.0 (+spaceweather)" }
      });
      if (!resp.ok) return null;
      return await resp.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  async function fetchNoaaText(url, timeoutMs = 8e3) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { "User-Agent": "NoxChart/1.0 (+spaceweather)" }
      });
      if (!resp.ok) return null;
      return await resp.text();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  function parseHelioLocation(loc) {
    if (!loc || typeof loc !== "string") return { lat: null, lon: null };
    const m = /^([NS])(\d{1,2})([EW])(\d{1,3})$/i.exec(loc.trim());
    if (!m) return { lat: null, lon: null };
    const lat = (m[1].toUpperCase() === "S" ? -1 : 1) * Number(m[2]);
    const lon = (m[3].toUpperCase() === "W" ? 1 : -1) * Number(m[4]);
    return { lat, lon };
  }
  app.get("/api/spaceweather/summary", async (req, res) => {
    const forceRefresh = req.query.refresh === "1";
    if (!forceRefresh && spaceWeatherCache && Date.now() - spaceWeatherCache.fetchedAt < SPACE_WEATHER_TTL_MS) {
      res.setHeader("Cache-Control", "public, max-age=120");
      res.json(spaceWeatherCache.payload);
      return;
    }
    const [regionsRaw, windSpeedRaw, magFieldRaw, kpRaw, kpForecastRaw, hpiText] = await Promise.all([
      fetchNoaaJson("https://services.swpc.noaa.gov/json/solar_regions.json"),
      fetchNoaaJson("https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json"),
      fetchNoaaJson("https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json"),
      fetchNoaaJson("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"),
      fetchNoaaJson("https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json"),
      fetchNoaaText("https://services.swpc.noaa.gov/text/aurora-nowcast-hemi-power.txt")
    ]);
    let regionsDate = null;
    const regions = [];
    if (Array.isArray(regionsRaw) && regionsRaw.length > 0) {
      let latestDate = "";
      for (const row of regionsRaw) {
        if (row && typeof row === "object" && typeof row.observed_date === "string") {
          const d = row.observed_date;
          if (d > latestDate) latestDate = d;
        }
      }
      regionsDate = latestDate || null;
      const seenRegion = /* @__PURE__ */ new Set();
      for (const row of regionsRaw) {
        if (!row || typeof row !== "object") continue;
        const rec = row;
        if (latestDate && rec.observed_date !== latestDate) continue;
        const regNum = Number(rec.region);
        if (!Number.isFinite(regNum) || regNum <= 0 || seenRegion.has(regNum)) continue;
        seenRegion.add(regNum);
        const locStr = typeof rec.location === "string" ? rec.location.trim() : "";
        const parsedLoc = parseHelioLocation(locStr);
        const latNum = Number.isFinite(Number(rec.latitude)) ? Number(rec.latitude) : parsedLoc.lat;
        const lonNum = parsedLoc.lon !== null ? parsedLoc.lon : Number.isFinite(Number(rec.longitude)) ? Number(rec.longitude) : null;
        const numOrNull = (v) => {
          if (v === null || v === void 0 || v === "") return null;
          const n = Number(v);
          return Number.isFinite(n) ? n : null;
        };
        regions.push({
          region: regNum,
          location: locStr || "\u2014",
          latitude: latNum,
          longitude: lonNum,
          area: numOrNull(rec.area),
          spotCount: numOrNull(rec.number_spots),
          magClass: typeof rec.mag_class === "string" && rec.mag_class.trim() ? rec.mag_class.trim() : null,
          spotClass: typeof rec.spot_class === "string" && rec.spot_class.trim() ? rec.spot_class.trim() : null,
          cFlareProb: numOrNull(rec.c_flare_probability),
          mFlareProb: numOrNull(rec.m_flare_probability),
          xFlareProb: numOrNull(rec.x_flare_probability),
          protonProb: numOrNull(rec.proton_probability)
        });
      }
      regions.sort((a, b) => (b.area ?? 0) - (a.area ?? 0));
    }
    let solarWindSpeedKms = null;
    let solarWindSpeedTime = null;
    const windObj = Array.isArray(windSpeedRaw) ? windSpeedRaw[windSpeedRaw.length - 1] : windSpeedRaw && typeof windSpeedRaw === "object" ? windSpeedRaw : void 0;
    if (windObj && typeof windObj === "object") {
      const val = Number(windObj.proton_speed ?? windObj.WindSpeed ?? windObj.speed);
      if (Number.isFinite(val)) solarWindSpeedKms = val;
      const ts = windObj.time_tag ?? windObj.TimeStamp;
      if (typeof ts === "string") solarWindSpeedTime = ts;
    }
    let bzNt = null;
    let btNt = null;
    let magFieldTime = null;
    const magObj = Array.isArray(magFieldRaw) ? magFieldRaw[magFieldRaw.length - 1] : magFieldRaw && typeof magFieldRaw === "object" ? magFieldRaw : void 0;
    if (magObj && typeof magObj === "object") {
      const bz = Number(magObj.bz_gsm ?? magObj.Bz ?? magObj.bz);
      const bt = Number(magObj.bt ?? magObj.Bt);
      if (Number.isFinite(bz)) bzNt = bz;
      if (Number.isFinite(bt)) btNt = bt;
      const ts = magObj.time_tag ?? magObj.TimeStamp;
      if (typeof ts === "string") magFieldTime = ts;
    }
    let kpIndex = null;
    let kpTime = null;
    const kpSeries = [];
    if (Array.isArray(kpRaw) && kpRaw.length > 0) {
      const isLegacyTable = Array.isArray(kpRaw[0]);
      const rows = isLegacyTable ? kpRaw.slice(1) : kpRaw;
      for (const row of rows.slice(-8)) {
        if (Array.isArray(row) && row.length >= 2) {
          const t = String(row[0] ?? "");
          const kp = Number(row[1]);
          if (Number.isFinite(kp)) kpSeries.push({ time: t, kp });
        } else if (row && typeof row === "object") {
          const rec = row;
          const t = String(rec.time_tag ?? "");
          const kp = Number(rec.Kp ?? rec.kp);
          if (Number.isFinite(kp)) kpSeries.push({ time: t, kp });
        }
      }
      if (kpSeries.length > 0) {
        const last = kpSeries[kpSeries.length - 1];
        kpIndex = last.kp;
        kpTime = last.time;
      }
    }
    const kpForecastSeries = [];
    let kpForecastMax = null;
    if (Array.isArray(kpForecastRaw) && kpForecastRaw.length > 0) {
      const isLegacy = Array.isArray(kpForecastRaw[0]);
      const rows = isLegacy ? kpForecastRaw.slice(1) : kpForecastRaw;
      const upcoming = [];
      for (const row of rows) {
        let t = "";
        let kp = NaN;
        let obs = "";
        if (Array.isArray(row) && row.length >= 3) {
          t = String(row[0] ?? "");
          kp = Number(row[1]);
          obs = String(row[2] ?? "");
        } else if (row && typeof row === "object") {
          const rec = row;
          t = String(rec.time_tag ?? "");
          kp = Number(rec.kp ?? rec.Kp);
          obs = String(rec.observed ?? "");
        }
        if (Number.isFinite(kp) && obs !== "observed") {
          upcoming.push({ time: t, kp, observed: obs });
        }
      }
      for (const item of upcoming) {
        if (kpForecastMax === null || item.kp > kpForecastMax) {
          kpForecastMax = item.kp;
        }
      }
      kpForecastSeries.push(...upcoming.slice(0, 8));
    }
    let hpiNorthGw = null;
    let hpiSouthGw = null;
    let hpiForecastTime = null;
    if (typeof hpiText === "string" && hpiText.trim()) {
      const lines = hpiText.split(/\r?\n/);
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim();
        if (!line || line.startsWith("#")) continue;
        const parts = line.split(/\s+/);
        if (parts.length >= 4) {
          const nGw = Number(parts[2]);
          const sGw = Number(parts[3]);
          if (Number.isFinite(nGw) && Number.isFinite(sGw)) {
            hpiForecastTime = parts[1].replace("_", " ");
            hpiNorthGw = nGw;
            hpiSouthGw = sGw;
            break;
          }
        }
      }
    }
    const payload = {
      fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
      regionsDate,
      regions,
      solarWindSpeedKms,
      solarWindSpeedTime,
      bzNt,
      btNt,
      magFieldTime,
      kpIndex,
      kpTime,
      kpSeries,
      kpForecastSeries,
      kpForecastMax,
      hpiNorthGw,
      hpiSouthGw,
      hpiForecastTime
    };
    spaceWeatherCache = { fetchedAt: Date.now(), payload };
    res.setHeader("Cache-Control", "public, max-age=120");
    res.json(payload);
  });
  const ALLOWED_SPACEWEATHER_IMAGES = {
    hmiic_512: "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_HMIIC.jpg",
    hmiic_1024: "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_HMIIC.jpg",
    hmii_512: "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_HMII.jpg",
    hmii_1024: "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_HMII.jpg",
    aia304_512: "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0304.jpg",
    aia304_1024: "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_0304.jpg",
    aurora_north: "https://services.swpc.noaa.gov/images/animations/ovation/north/latest.jpg",
    aurora_south: "https://services.swpc.noaa.gov/images/animations/ovation/south/latest.jpg"
  };
  app.get("/api/spaceweather/image", async (req, res) => {
    const key = typeof req.query.key === "string" ? req.query.key.trim() : "";
    const upstreamUrl = ALLOWED_SPACEWEATHER_IMAGES[key];
    if (!upstreamUrl) {
      res.status(400).json({ error: "\uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uD0DC\uC591\xB7\uC624\uB85C\uB77C \uC774\uBBF8\uC9C0 \uD0A4\uC785\uB2C8\uB2E4." });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12e3);
    try {
      const bucket = Math.floor(Date.now() / 9e5);
      const resp = await fetch(`${upstreamUrl}?t=${bucket}`, {
        signal: controller.signal,
        headers: { "User-Agent": "NoxChart/1.0 (+spaceweather-img)" }
      });
      if (!resp.ok) {
        res.status(502).json({ error: "\uC6D0\uCC9C \uC774\uBBF8\uC9C0 \uC11C\uBC84 \uC751\uB2F5 \uC624\uB958" });
        return;
      }
      const contentType = resp.headers.get("content-type") || "image/jpeg";
      const arrBuf = await resp.arrayBuffer();
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=600");
      res.send(Buffer.from(arrBuf));
    } catch {
      res.status(504).json({ error: "\uC774\uBBF8\uC9C0 \uBD88\uB7EC\uC624\uAE30 \uC2DC\uAC04 \uCD08\uACFC" });
    } finally {
      clearTimeout(timer);
    }
  });
  const dwarfJson = express.json({ limit: "32kb" });
  const handleDwarfRouteError = (res, err) => {
    if (err instanceof DwarfValidationError) {
      res.status(err.statusCode).json({ error: err.message, status: dwarfScopeManager.getSnapshot() });
      return;
    }
    if (err instanceof DwarfCommandError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code ?? null,
        status: dwarfScopeManager.getSnapshot()
      });
      return;
    }
    res.status(500).json({
      error: "\uB9DD\uC6D0\uACBD \uC81C\uC5B4 \uC694\uCCAD \uCC98\uB9AC \uC911 \uC624\uB958\uAC00 \uBC1C\uC0DD\uD588\uC2B5\uB2C8\uB2E4.",
      status: dwarfScopeManager.getSnapshot()
    });
  };
  app.get("/api/dwarf/status", (_req, res) => {
    res.json({ ok: true, status: dwarfScopeManager.getSnapshot() });
  });
  app.get("/api/dwarf/events", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    const sendSnapshot = (snap) => {
      try {
        res.write(`event: status
data: ${JSON.stringify(snap)}

`);
      } catch {
      }
    };
    sendSnapshot(dwarfScopeManager.getSnapshot());
    const onStatus = (snap) => {
      sendSnapshot(snap);
    };
    dwarfScopeManager.on("status", onStatus);
    const heartbeat = setInterval(() => {
      try {
        res.write(": keepalive\n\n");
      } catch {
      }
    }, 15e3);
    req.on("close", () => {
      clearInterval(heartbeat);
      dwarfScopeManager.off("status", onStatus);
    });
  });
  app.post("/api/dwarf/connect", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const validModels = ["dwarfmini", "dwarf3", "dwarf2"];
      const modelOverride = typeof body.modelOverride === "string" && validModels.includes(body.modelOverride) ? body.modelOverride : void 0;
      const parseTeleParams = (raw) => {
        if (!raw || typeof raw !== "object") return void 0;
        const obj = raw;
        return {
          exposure: typeof obj.exposure === "string" ? obj.exposure : void 0,
          expMode: obj.expMode === "auto" ? "auto" : obj.expMode === "manual" ? "manual" : void 0,
          gain: typeof obj.gain === "number" && Number.isFinite(obj.gain) ? obj.gain : void 0,
          filterKey: typeof obj.filterKey === "string" ? obj.filterKey : void 0,
          stackCount: typeof obj.stackCount === "number" && Number.isFinite(obj.stackCount) ? obj.stackCount : void 0
        };
      };
      const parseWideParams = (raw) => {
        if (!raw || typeof raw !== "object") return void 0;
        const obj = raw;
        return {
          exposure: typeof obj.exposure === "string" ? obj.exposure : void 0,
          expMode: obj.expMode === "auto" ? "auto" : obj.expMode === "manual" ? "manual" : void 0,
          gain: typeof obj.gain === "number" && Number.isFinite(obj.gain) ? obj.gain : void 0,
          stackCount: typeof obj.stackCount === "number" && Number.isFinite(obj.stackCount) ? obj.stackCount : void 0
        };
      };
      const status = await dwarfScopeManager.connect(
        String(body.host ?? ""),
        modelOverride,
        {
          simulate: Boolean(body.simulate),
          lat: typeof body.lat === "number" && Number.isFinite(body.lat) ? body.lat : void 0,
          lon: typeof body.lon === "number" && Number.isFinite(body.lon) ? body.lon : void 0,
          fallbackRaHours: typeof body.fallbackRaHours === "number" && Number.isFinite(body.fallbackRaHours) ? body.fallbackRaHours : void 0,
          fallbackDecDeg: typeof body.fallbackDecDeg === "number" && Number.isFinite(body.fallbackDecDeg) ? body.fallbackDecDeg : void 0,
          teleParams: parseTeleParams(body.teleParams),
          wideParams: parseWideParams(body.wideParams)
        }
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/disconnect", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.disconnect(true, false);
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/reconnect", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const validModels = ["dwarfmini", "dwarf3", "dwarf2"];
      const modelOverride = typeof body.modelOverride === "string" && validModels.includes(body.modelOverride) ? body.modelOverride : void 0;
      const parseTeleParams = (raw) => {
        if (!raw || typeof raw !== "object") return void 0;
        const obj = raw;
        return {
          exposure: typeof obj.exposure === "string" ? obj.exposure : void 0,
          expMode: obj.expMode === "auto" ? "auto" : obj.expMode === "manual" ? "manual" : void 0,
          gain: typeof obj.gain === "number" && Number.isFinite(obj.gain) ? obj.gain : void 0,
          filterKey: typeof obj.filterKey === "string" ? obj.filterKey : void 0,
          stackCount: typeof obj.stackCount === "number" && Number.isFinite(obj.stackCount) ? obj.stackCount : void 0
        };
      };
      const parseWideParams = (raw) => {
        if (!raw || typeof raw !== "object") return void 0;
        const obj = raw;
        return {
          exposure: typeof obj.exposure === "string" ? obj.exposure : void 0,
          expMode: obj.expMode === "auto" ? "auto" : obj.expMode === "manual" ? "manual" : void 0,
          gain: typeof obj.gain === "number" && Number.isFinite(obj.gain) ? obj.gain : void 0,
          stackCount: typeof obj.stackCount === "number" && Number.isFinite(obj.stackCount) ? obj.stackCount : void 0
        };
      };
      const status = await dwarfScopeManager.reconnect({
        host: typeof body.host === "string" ? body.host : void 0,
        modelOverride,
        simulate: body.simulate !== void 0 ? Boolean(body.simulate) : void 0,
        lat: typeof body.lat === "number" && Number.isFinite(body.lat) ? body.lat : void 0,
        lon: typeof body.lon === "number" && Number.isFinite(body.lon) ? body.lon : void 0,
        fallbackRaHours: typeof body.fallbackRaHours === "number" && Number.isFinite(body.fallbackRaHours) ? body.fallbackRaHours : void 0,
        fallbackDecDeg: typeof body.fallbackDecDeg === "number" && Number.isFinite(body.fallbackDecDeg) ? body.fallbackDecDeg : void 0,
        teleParams: parseTeleParams(body.teleParams),
        wideParams: parseWideParams(body.wideParams)
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/power/reboot", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      if (body.confirm !== true) {
        throw new DwarfValidationError("\uB9DD\uC6D0\uACBD \uC7AC\uBD80\uD305 \uC2E4\uD589 \uD655\uC778(confirm: true)\uC774 \uD544\uC694\uD569\uB2C8\uB2E4.");
      }
      const status = await dwarfScopeManager.rebootDevice();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/power/shutdown", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      if (body.confirm !== true) {
        throw new DwarfValidationError("\uB9DD\uC6D0\uACBD \uC804\uC6D0 \uB044\uAE30 \uC2E4\uD589 \uD655\uC778(confirm: true)\uC774 \uD544\uC694\uD569\uB2C8\uB2E4.");
      }
      const status = await dwarfScopeManager.powerDownDevice();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/prepare", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const status = await dwarfScopeManager.prepare(
        Number(body.lat),
        Number(body.lon),
        typeof body.timezone === "string" ? body.timezone : ""
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/calibrate/start", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.startCalibration();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/calibrate/stop", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopCalibration();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/autofocus", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const status = await dwarfScopeManager.autofocus(Boolean(body.fast));
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/autofocus/stop", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopAutofocus();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/focus/step", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const dir = body.direction === "near" ? "near" : body.direction === "far" ? "far" : null;
      if (!dir) {
        throw new DwarfValidationError("\uCD08\uC810 \uBC29\uD5A5\uC740 near \uB610\uB294 far \uC5EC\uC57C \uD569\uB2C8\uB2E4.");
      }
      const steps = body.steps !== void 0 ? Number(body.steps) : 1;
      const status = await dwarfScopeManager.manualFocusStep(dir, steps);
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/focus/start", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const dir = body.direction === "near" ? "near" : body.direction === "far" ? "far" : null;
      if (!dir) {
        throw new DwarfValidationError("\uCD08\uC810 \uBC29\uD5A5\uC740 near \uB610\uB294 far \uC5EC\uC57C \uD569\uB2C8\uB2E4.");
      }
      const speed = body.speed !== void 0 ? Number(body.speed) : 1;
      const status = await dwarfScopeManager.startManualFocusStream(dir, speed);
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/focus/stop", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopManualFocusStream();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/goto", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const status = await dwarfScopeManager.gotoTarget({
        name: typeof body.name === "string" ? body.name : "Target",
        raHours: Number(body.raHours),
        decDeg: Number(body.decDeg),
        solarSystemId: typeof body.solarSystemId === "string" ? body.solarSystemId : void 0,
        lat: body.lat !== void 0 ? Number(body.lat) : void 0,
        lon: body.lon !== void 0 ? Number(body.lon) : void 0,
        gotoOnly: Boolean(body.gotoOnly)
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/goto/stop", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopGoto();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/capture/params", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const rawChannel = typeof body.channel === "string" ? body.channel.trim().toLowerCase() : "tele";
      if (rawChannel !== "tele" && rawChannel !== "wide" && rawChannel !== "both") {
        res.status(400).json({ error: "\uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uCE74\uBA54\uB77C \uCC44\uB110\uC785\uB2C8\uB2E4 (tele | wide | both)." });
        return;
      }
      const parseExpMode = (raw) => {
        if (raw === void 0 || raw === null || raw === "") return void 0;
        if (raw === "auto" || raw === "manual") return raw;
        return void 0;
      };
      if (rawChannel === "wide") {
        const status2 = await dwarfScopeManager.setWideCaptureParams({
          exposure: String(body.exposure ?? "").trim(),
          expMode: parseExpMode(body.expMode),
          gain: Number(body.gain),
          stackCount: body.stackCount !== void 0 ? Number(body.stackCount) : void 0
        });
        res.json({ ok: true, status: status2 });
        return;
      }
      if (rawChannel === "both") {
        const tele = body.tele && typeof body.tele === "object" ? {
          exposure: String(body.tele.exposure ?? "").trim(),
          expMode: parseExpMode(body.tele.expMode),
          gain: Number(body.tele.gain),
          filterKey: String(body.tele.filterKey ?? "").trim(),
          stackCount: body.tele.stackCount !== void 0 ? Number(body.tele.stackCount) : void 0
        } : void 0;
        const wide = body.wide && typeof body.wide === "object" ? {
          exposure: String(body.wide.exposure ?? "").trim(),
          expMode: parseExpMode(body.wide.expMode),
          gain: Number(body.wide.gain),
          stackCount: body.wide.stackCount !== void 0 ? Number(body.wide.stackCount) : void 0
        } : void 0;
        const status2 = await dwarfScopeManager.setBothCaptureParams({ tele, wide });
        res.json({ ok: true, status: status2 });
        return;
      }
      const status = await dwarfScopeManager.setCaptureParams({
        exposure: String(body.exposure ?? "").trim(),
        expMode: parseExpMode(body.expMode),
        gain: Number(body.gain),
        filterKey: String(body.filterKey ?? "").trim(),
        stackCount: body.stackCount !== void 0 ? Number(body.stackCount) : void 0
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/mode", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const allowedModes = /* @__PURE__ */ new Set([
        "general",
        "deep_sky",
        "solar_system",
        "milky_way",
        "star_trails"
      ]);
      const mode = typeof body.mode === "string" ? body.mode.trim() : "";
      if (!allowedModes.has(mode)) {
        res.status(400).json({ error: "\uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uCD2C\uC601 \uBAA8\uB4DC\uC785\uB2C8\uB2E4." });
        return;
      }
      const allowedSubModes = /* @__PURE__ */ new Set(["photo", "burst", "video", "timelapse"]);
      let generalSubMode;
      if (body.generalSubMode !== void 0) {
        const sub = typeof body.generalSubMode === "string" ? body.generalSubMode.trim() : "";
        if (!allowedSubModes.has(sub)) {
          res.status(400).json({ error: "\uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uC77C\uBC18 \uCD2C\uC601 \uC11C\uBE0C \uBAA8\uB4DC\uC785\uB2C8\uB2E4." });
          return;
        }
        generalSubMode = sub;
      }
      const status = await dwarfScopeManager.setShootingMode({
        mode,
        generalSubMode,
        starTrailDurationMin: body.starTrailDurationMin !== void 0 ? Number(body.starTrailDurationMin) : void 0,
        timelapseIntervalSec: body.timelapseIntervalSec !== void 0 ? Number(body.timelapseIntervalSec) : void 0,
        timelapseCount: body.timelapseCount !== void 0 ? Number(body.timelapseCount) : void 0
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/shoot", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const allowedActions = /* @__PURE__ */ new Set([
        "photo",
        "burst_start",
        "burst_stop",
        "record_start",
        "record_stop",
        "timelapse_start",
        "timelapse_stop"
      ]);
      const action = typeof body.action === "string" ? body.action.trim() : "";
      if (!allowedActions.has(action)) {
        res.status(400).json({ error: "\uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uCD2C\uC601 \uB3D9\uC791\uC785\uB2C8\uB2E4." });
        return;
      }
      const channel = body.channel === "wide" ? "wide" : "tele";
      const status = await dwarfScopeManager.triggerGeneralShoot({
        action,
        channel
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/capture/start", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const status = await dwarfScopeManager.startCapture(
        typeof body.filterKey === "string" ? body.filterKey : void 0
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/capture/stop", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopCapture();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.get("/api/dwarf/dark/list", async (req, res) => {
    try {
      const wide = req.query.wide === "1" || req.query.wide === "true";
      const darks = await dwarfScopeManager.fetchDarkFrames(wide);
      res.json({ ok: true, darks, status: dwarfScopeManager.getSnapshot() });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/dark/start", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const status = await dwarfScopeManager.startDarkCapture({
        exposure: String(body.exposure ?? ""),
        gain: Number(body.gain),
        frames: Number(body.frames),
        wide: Boolean(body.wide)
      });
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/motor/position", async (_req, res) => {
    try {
      const positions = await dwarfScopeManager.queryMotorPositions(true);
      res.json({ ok: true, positions, status: dwarfScopeManager.getSnapshot() });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/motor/reset", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.motorReset();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/motor/zenith", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.motorPointZenith();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/motor/close", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.motorCloseBarrel();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/motor/move", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const motorId = Number(body.motorId);
      if (motorId !== 1 && motorId !== 2) {
        throw new DwarfValidationError("\uBAA8\uD130 \uCD95 ID\uB294 1(\uD68C\uC804) \uB610\uB294 2(\uACE0\uB3C4)\uC5EC\uC57C \uD569\uB2C8\uB2E4.");
      }
      const status = await dwarfScopeManager.motorMoveTo(motorId, Number(body.positionDeg));
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/motor/joystick", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const status = await dwarfScopeManager.motorJoystick(
        Number(body.angleDeg),
        Number(body.length ?? 0.6),
        body.durationMs !== void 0 ? Number(body.durationMs) : 450
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/motor/joystick/start", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const status = await dwarfScopeManager.startJoystickStream(
        Number(body.angleDeg),
        Number(body.length ?? 0.6)
      );
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/motor/joystick/stop", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.stopJoystickStream();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/motor/stop", async (_req, res) => {
    try {
      const status = await dwarfScopeManager.motorStopAll();
      res.json({ ok: true, status });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  const getConfiguredPhotoSaveDir = () => {
    const saved = readJsonDiskFile(DWARF_SETTINGS_DISK_PATH);
    if (saved && typeof saved.photoSaveDir === "string" && saved.photoSaveDir.trim()) {
      return path.resolve(saved.photoSaveDir.trim());
    }
    return DEFAULT_DWARF_PHOTOS_DIR;
  };
  const listSavedPhotosInDir = (dirPath) => {
    try {
      if (!fs.existsSync(dirPath)) return [];
      return fs.readdirSync(dirPath).filter((name) => /\.(png|jpe?g|webp|fits?|tiff?)$/i.test(name) && !name.startsWith(".")).map((name) => {
        const full = path.join(dirPath, name);
        const stat = fs.statSync(full);
        return {
          fileName: name,
          sizeBytes: stat.size,
          savedAt: Math.round(stat.mtimeMs)
        };
      }).sort((a, b) => b.savedAt - a.savedAt).slice(0, 25);
    } catch {
      return [];
    }
  };
  const crc32Table = (() => {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) !== 0 ? 3988292384 ^ c >>> 1 : c >>> 1;
      }
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();
  const pngChunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crcInput = Buffer.concat([typeBuf, data]);
    let crc = 4294967295;
    for (let i = 0; i < crcInput.length; i++) {
      crc = crc32Table[(crc ^ crcInput[i]) & 255] ^ crc >>> 8;
    }
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE((crc ^ 4294967295) >>> 0, 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };
  const createSimulatedAstroPng = (opts) => {
    const width = 480;
    const height = 270;
    const stride = width * 3 + 1;
    const raw = Buffer.alloc(stride * height);
    const stacked = Math.max(0, opts?.stackedCount ?? 0);
    const channel = opts?.channel === "wide" ? "wide" : "tele";
    const seedStr = String(opts?.targetName || "M42");
    let seed = 0;
    for (let i = 0; i < seedStr.length; i++) {
      seed = seed * 31 + seedStr.charCodeAt(i) >>> 0;
    }
    const focusPos = typeof opts?.focusPosition === "number" && Number.isFinite(opts.focusPosition) ? opts.focusPosition : 625;
    const defocusAmt = Math.min(1, Math.abs(focusPos - 625) / 60);
    const starSigma = 0.85 + defocusAmt * 5.2;
    const stackGain = Math.min(1.85, 0.72 + Math.sqrt(Math.max(1, stacked)) * 0.19) * (1 - defocusAmt * 0.35);
    const noiseAmp = Math.max(2, Math.round(14 / Math.sqrt(Math.max(1, stacked + 1))));
    const scaleX = (channel === "wide" ? 28 : 68) * (1 + defocusAmt * 0.32);
    const scaleY = (channel === "wide" ? 20 : 46) * (1 + defocusAmt * 0.32);
    const hueShift = seed % 3;
    const tickSeed = Math.floor(Date.now() / 700) >>> 0;
    const brightStars = [];
    const starCount = channel === "wide" ? 32 : 18;
    let sRng = (seed ^ 2654435769) >>> 0;
    const nextRng = () => {
      sRng = Math.imul(sRng, 1664525) + 1013904223 >>> 0;
      return sRng / 4294967295;
    };
    const slewShiftX = opts?.isSlewing ? tickSeed % 9 * 3 : 0;
    for (let i = 0; i < starCount; i++) {
      brightStars.push({
        x: (24 + nextRng() * (width - 48) + slewShiftX) % width,
        y: 20 + nextRng() * (height - 40),
        br: 0.65 + nextRng() * 0.85,
        tint: i % 4
      });
    }
    const invTwoSigma2 = 1 / (2 * starSigma * starSigma);
    const starCutR2 = starSigma * 3.2 * (starSigma * 3.2);
    const peakScale = 1 / (1 + defocusAmt * 1.65);
    for (let y = 0; y < height; y++) {
      const rowOff = y * stride;
      raw[rowOff] = 0;
      for (let x = 0; x < width; x++) {
        const dx = (x - width * 0.5) / scaleX;
        const dy = (y - height * 0.5) / scaleY;
        const r2 = dx * dx + dy * dy;
        const swirl = 1 + 0.22 * Math.sin(dx * 2.1 + dy * 1.4 + seed % 7);
        const nebula = Math.exp(-r2 * 1.25) * swirl * stackGain;
        const noise = (x * 1103515245 + y * 12345 + tickSeed * 65537 >>> 16) % noiseAmp - noiseAmp * 0.5;
        let r = 7 + noise + nebula * (hueShift === 0 ? 132 : hueShift === 1 ? 82 : 108);
        let g = 10 + noise + nebula * (hueShift === 0 ? 68 : hueShift === 1 ? 115 : 88);
        let b = 20 + noise + nebula * (hueShift === 0 ? 148 : hueShift === 1 ? 156 : 122);
        for (let si = 0; si < brightStars.length; si++) {
          const st = brightStars[si];
          const sdx = x - st.x;
          const sdy = y - st.y;
          const d2 = sdx * sdx + sdy * sdy;
          if (d2 <= starCutR2) {
            const val = 235 * st.br * peakScale * Math.exp(-d2 * invTwoSigma2);
            r += st.tint === 0 ? val : val * 0.92;
            g += st.tint === 1 ? val * 0.9 : val * 0.96;
            b += st.tint === 0 ? val * 0.82 : val;
          }
        }
        const starDensity = channel === "wide" ? 211 : 419;
        const sx = opts?.isSlewing ? x + tickSeed % 7 * 2 : x;
        const starHash = (sx * 73856093 ^ y * 19349663 ^ seed) >>> 0;
        if (defocusAmt < 0.28 && starHash % starDensity === 0) {
          const tint = starHash % 5;
          r = Math.max(r, tint === 0 ? 245 : 225);
          g = Math.max(g, tint === 1 ? 225 : 235);
          b = Math.max(b, tint === 0 ? 200 : 245);
        }
        const px = rowOff + 1 + x * 3;
        raw[px] = Math.min(255, Math.max(4, Math.round(r)));
        raw[px + 1] = Math.min(255, Math.max(5, Math.round(g)));
        raw[px + 2] = Math.min(255, Math.max(10, Math.round(b)));
      }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8;
    ihdr[9] = 2;
    const idat = zlib.deflateSync(raw);
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk("IHDR", ihdr),
      pngChunk("IDAT", idat),
      pngChunk("IEND", Buffer.alloc(0))
    ]);
  };
  const sanitizePhotoFileName = (rawName, fallbackExt = ".png") => {
    const base = path.basename(String(rawName || "").trim()).replace(/[^\w.\-가-힣]+/g, "_");
    const clean = base && base !== "." && base !== ".." ? base : `dwarf_capture_${Date.now()}${fallbackExt}`;
    return /\.[a-zA-Z0-9]{2,5}$/.test(clean) ? clean : `${clean}${fallbackExt}`;
  };
  const writeBufferToDir = (targetDir, fileName, buf) => {
    fs.mkdirSync(targetDir, { recursive: true });
    const parsed = path.parse(fileName);
    let candidate = path.join(targetDir, fileName);
    let n = 1;
    while (fs.existsSync(candidate) && n < 500) {
      candidate = path.join(targetDir, `${parsed.name}_${n}${parsed.ext}`);
      n++;
    }
    const resolved = path.resolve(candidate);
    if (!resolved.startsWith(path.resolve(targetDir) + path.sep)) {
      throw new DwarfValidationError("\uD5C8\uC6A9\uB418\uC9C0 \uC54A\uC740 \uD30C\uC77C \uC774\uB984\uC785\uB2C8\uB2E4.");
    }
    fs.writeFileSync(resolved, buf);
    return resolved;
  };
  app.get("/api/dwarf/storage-dir", (_req, res) => {
    const photoSaveDir = getConfiguredPhotoSaveDir();
    try {
      fs.mkdirSync(photoSaveDir, { recursive: true });
    } catch {
    }
    const exists = fs.existsSync(photoSaveDir);
    const files = exists ? listSavedPhotosInDir(photoSaveDir) : [];
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      photoSaveDir,
      defaultDir: DEFAULT_DWARF_PHOTOS_DIR,
      exists,
      files
    });
  });
  app.post("/api/dwarf/storage-dir", dwarfJson, (req, res) => {
    try {
      const body = req.body ?? {};
      let targetDir = DEFAULT_DWARF_PHOTOS_DIR;
      if (!body.resetDefault) {
        if (typeof body.photoSaveDir !== "string" || !body.photoSaveDir.trim()) {
          throw new DwarfValidationError("\uC0AC\uC9C4\uC744 \uC800\uC7A5\uD560 \uD3F4\uB354 \uACBD\uB85C\uB97C \uC785\uB825\uD574 \uC8FC\uC138\uC694.");
        }
        const rawPath = body.photoSaveDir.trim();
        if (rawPath.length > 512 || rawPath.includes("\0")) {
          throw new DwarfValidationError("\uC720\uD6A8\uD558\uC9C0 \uC54A\uC740 \uD3F4\uB354 \uACBD\uB85C\uC785\uB2C8\uB2E4.");
        }
        targetDir = path.resolve(rawPath);
        const root = path.parse(targetDir).root;
        if (targetDir === root) {
          throw new DwarfValidationError("\uB4DC\uB77C\uC774\uBE0C \uB610\uB294 \uC2DC\uC2A4\uD15C \uCD5C\uC0C1\uC704(\uB8E8\uD2B8) \uACBD\uB85C\uB294 \uC9C1\uC811 \uC9C0\uC815\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4. \uD558\uC704 \uD3F4\uB354\uB97C \uC9C0\uC815\uD574 \uC8FC\uC138\uC694.");
        }
      }
      fs.mkdirSync(targetDir, { recursive: true });
      fs.accessSync(targetDir, fs.constants.W_OK);
      const savedOk = writeFileAtomic(
        DWARF_SETTINGS_DISK_PATH,
        JSON.stringify({ photoSaveDir: targetDir, updatedAt: Date.now() }, null, 2)
      );
      if (!savedOk) {
        throw new Error("\uC800\uC7A5 \uC704\uCE58 \uC124\uC815 \uD30C\uC77C \uAE30\uB85D\uC5D0 \uC2E4\uD328\uD588\uC2B5\uB2C8\uB2E4.");
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        photoSaveDir: targetDir,
        defaultDir: DEFAULT_DWARF_PHOTOS_DIR,
        exists: true,
        files: listSavedPhotosInDir(targetDir)
      });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.get("/api/dwarf/browse-dirs", (req, res) => {
    try {
      const requestedRaw = typeof req.query.path === "string" ? req.query.path.trim() : "";
      let targetPath = requestedRaw ? path.resolve(requestedRaw) : getConfiguredPhotoSaveDir();
      if (!fs.existsSync(targetPath)) {
        const parent = path.dirname(targetPath);
        if (fs.existsSync(parent)) {
          targetPath = parent;
        } else {
          targetPath = os.homedir() || process.cwd();
        }
      }
      try {
        if (!fs.statSync(targetPath).isDirectory()) {
          targetPath = path.dirname(targetPath);
        }
      } catch {
        targetPath = os.homedir() || process.cwd();
      }
      const parsed = path.parse(targetPath);
      const parentPath = targetPath !== parsed.root ? path.dirname(targetPath) : null;
      let folders = [];
      try {
        const entries = fs.readdirSync(targetPath, { withFileTypes: true });
        folders = entries.filter((entry) => {
          if (!entry.isDirectory()) return false;
          const n = entry.name;
          if (!n || n.startsWith(".") || n.startsWith("$")) return false;
          if (n === "System Volume Information" || n === "node_modules") return false;
          return true;
        }).map((entry) => ({
          name: entry.name,
          fullPath: path.join(targetPath, entry.name)
        })).sort((a, b) => a.name.localeCompare(b.name, "ko"));
      } catch {
        folders = [];
      }
      const homeDir = os.homedir();
      const shortcutCandidates = [
        { label: "\uAE30\uBCF8 \uD3F4\uB354", path: DEFAULT_DWARF_PHOTOS_DIR },
        ...homeDir ? [
          { label: "\uD648", path: homeDir },
          { label: "\uC0AC\uC9C4 (Pictures)", path: path.join(homeDir, "Pictures") },
          { label: "\uBC14\uD0D5\uD654\uBA74", path: path.join(homeDir, "Desktop") },
          { label: "\uBB38\uC11C", path: path.join(homeDir, "Documents") }
        ] : []
      ];
      const seenShortcuts = /* @__PURE__ */ new Set();
      const shortcuts = shortcutCandidates.filter((item) => {
        const key = item.path.toLowerCase();
        if (seenShortcuts.has(key)) return false;
        seenShortcuts.add(key);
        return item.label === "\uAE30\uBCF8 \uD3F4\uB354" || fs.existsSync(item.path);
      });
      const roots = [];
      if (process.platform === "win32") {
        for (const letter of "CDEFGHIJKLMNOPQRSTUVWXYZ") {
          const driveRoot = `${letter}:\\`;
          try {
            if (fs.existsSync(driveRoot)) roots.push(driveRoot);
          } catch {
          }
        }
      } else {
        roots.push("/");
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        currentPath: targetPath,
        parentPath,
        defaultDir: DEFAULT_DWARF_PHOTOS_DIR,
        folders,
        shortcuts,
        roots
      });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  const activeDwarfStreamControllers = /* @__PURE__ */ new Set();
  dwarfScopeManager.on("abortStreams", () => {
    for (const ctrl of [...activeDwarfStreamControllers]) {
      try {
        ctrl.abort();
      } catch {
      }
    }
    activeDwarfStreamControllers.clear();
  });
  const captureSingleJpegFromStreamUrl = async (streamUrl, timeoutMs = 4500) => {
    const controller = new AbortController();
    activeDwarfStreamControllers.add(controller);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(streamUrl, { signal: controller.signal });
      if (!resp.ok || !resp.body) return null;
      const reader = resp.body.getReader();
      const chunks = [];
      let totalLen = 0;
      const MAX_BYTES = 2 * 1024 * 1024;
      while (totalLen < MAX_BYTES && !controller.signal.aborted) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(Buffer.from(value));
        totalLen += value.length;
        const combined = Buffer.concat(chunks);
        const soi = combined.indexOf(Buffer.from([255, 216]));
        if (soi >= 0) {
          const eoi = combined.indexOf(Buffer.from([255, 217]), soi + 2);
          if (eoi > soi) {
            controller.abort();
            return combined.subarray(soi, eoi + 2);
          }
        }
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      activeDwarfStreamControllers.delete(controller);
    }
  };
  app.post("/api/dwarf/stream/open", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const channel = body.channel === "both" ? "both" : body.channel === "wide" ? "wide" : "tele";
      await dwarfScopeManager.openCameraStream(channel, Boolean(body.applyParams));
      res.json({ ok: true, channel, status: dwarfScopeManager.getSnapshot() });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.get("/api/dwarf/stream/:channel", async (req, res) => {
    const channel = req.params.channel === "wide" ? "wide" : "tele";
    const snap = dwarfScopeManager.getSnapshot();
    if (snap.connectionState !== "connected") {
      res.status(409).json({ error: "\uBA3C\uC800 DWARF \uB9DD\uC6D0\uACBD\uC5D0 \uC5F0\uACB0\uD574 \uC8FC\uC138\uC694." });
      return;
    }
    if (snap.isSimulated) {
      const png = createSimulatedAstroPng({
        targetName: snap.activeTargetName,
        stackedCount: snap.stackedCount,
        channel,
        isSlewing: snap.gotoState === 1,
        focusPosition: snap.focusPosition
      });
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "no-store");
      res.send(png);
      return;
    }
    const candidates = dwarfScopeManager.getStreamCandidateUrls(channel);
    const dynamicTimeoutMs = dwarfScopeManager.getStreamTimeoutMs(channel);
    const requestController = new AbortController();
    activeDwarfStreamControllers.add(requestController);
    const onReqClose = () => {
      requestController.abort();
    };
    req.on("close", onReqClose);
    const tryOpen = async () => {
      for (const url of candidates) {
        if (requestController.signal.aborted) return null;
        const attemptController = new AbortController();
        const abortAttempt = () => attemptController.abort();
        requestController.signal.addEventListener("abort", abortAttempt, { once: true });
        const connectTimer = setTimeout(() => attemptController.abort(), Math.min(12e3, dynamicTimeoutMs));
        try {
          const r = await fetch(url, { signal: attemptController.signal });
          clearTimeout(connectTimer);
          if (r.ok && r.body) {
            return { resp: r, controller: attemptController };
          }
          attemptController.abort();
          requestController.signal.removeEventListener("abort", abortAttempt);
        } catch {
          clearTimeout(connectTimer);
          requestController.signal.removeEventListener("abort", abortAttempt);
        }
      }
      return null;
    };
    try {
      let opened = await tryOpen();
      if (!opened && !requestController.signal.aborted) {
        await dwarfScopeManager.openCameraStream(channel, true).catch(() => void 0);
        if (!requestController.signal.aborted) {
          opened = await tryOpen();
        }
      }
      if (!opened || !opened.resp.body) {
        if (!res.headersSent) {
          res.status(502).json({
            error: "DWARF \uCE74\uBA54\uB77C \uC2A4\uD2B8\uB9BC(:8092)\uC5D0 \uC5F0\uACB0\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4. \uB9DD\uC6D0\uACBD \uCD2C\uC601 \uC900\uBE44 \uB610\uB294 \uD30C\uB77C\uBBF8\uD130 \uC801\uC6A9 \uC0C1\uD0DC\uB97C \uD655\uC778\uD574 \uC8FC\uC138\uC694."
          });
        }
        return;
      }
      const upstreamBody = opened.resp.body;
      const { resp: upstream, controller: streamController } = opened;
      const contentType = upstream.headers.get("content-type") || "multipart/x-mixed-replace; boundary=frame";
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.setHeader("X-Accel-Buffering", "no");
      res.setHeader("Connection", "close");
      const reader = upstreamBody.getReader();
      let stallTimer = null;
      const stallTimeoutMs = Math.max(12e3, dynamicTimeoutMs + 4e3);
      const armStallWatchdog = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => {
          streamController.abort();
        }, stallTimeoutMs);
      };
      try {
        while (!requestController.signal.aborted && !streamController.signal.aborted && !res.writableEnded) {
          armStallWatchdog();
          const { done, value } = await reader.read();
          if (stallTimer) {
            clearTimeout(stallTimer);
            stallTimer = null;
          }
          if (done || !value) break;
          if (!res.write(Buffer.from(value))) {
            await new Promise((resolve) => res.once("drain", resolve));
          }
        }
      } catch {
      } finally {
        if (stallTimer) clearTimeout(stallTimer);
        streamController.abort();
        try {
          await reader.cancel();
        } catch {
        }
        if (!res.writableEnded) res.end();
      }
    } finally {
      req.off("close", onReqClose);
      requestController.abort();
      activeDwarfStreamControllers.delete(requestController);
    }
  });
  app.get("/api/dwarf/stream-snapshot/:channel", async (req, res) => {
    try {
      const channel = req.params.channel === "wide" ? "wide" : "tele";
      const snap = dwarfScopeManager.getSnapshot();
      if (snap.connectionState !== "connected") {
        res.status(409).json({ error: "\uBA3C\uC800 DWARF \uB9DD\uC6D0\uACBD\uC5D0 \uC5F0\uACB0\uD574 \uC8FC\uC138\uC694." });
        return;
      }
      if (snap.isSimulated) {
        const png = createSimulatedAstroPng({
          targetName: snap.activeTargetName,
          stackedCount: snap.stackedCount,
          channel,
          isSlewing: snap.gotoState === 1,
          focusPosition: snap.focusPosition
        });
        res.setHeader("Content-Type", "image/png");
        res.setHeader("Cache-Control", "no-store");
        res.send(png);
        return;
      }
      const candidates = dwarfScopeManager.getStreamCandidateUrls(channel);
      const snapTimeoutMs = dwarfScopeManager.getStreamTimeoutMs(channel);
      for (const url of candidates) {
        const jpg = await captureSingleJpegFromStreamUrl(url, snapTimeoutMs);
        if (jpg) {
          res.setHeader("Content-Type", "image/jpeg");
          res.setHeader("Cache-Control", "no-store");
          res.send(jpg);
          return;
        }
      }
      await dwarfScopeManager.openCameraStream(channel, true).catch(() => void 0);
      for (const url of candidates) {
        const jpg = await captureSingleJpegFromStreamUrl(url, snapTimeoutMs);
        if (jpg) {
          res.setHeader("Content-Type", "image/jpeg");
          res.setHeader("Cache-Control", "no-store");
          res.send(jpg);
          return;
        }
      }
      res.status(502).json({ error: "\uB77C\uC774\uBE0C \uCE74\uBA54\uB77C \uD504\uB808\uC784\uC744 \uAC00\uC838\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4." });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.get("/api/dwarf/photos", async (_req, res) => {
    try {
      const items = await dwarfScopeManager.fetchAlbumPhotos();
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, items, photoSaveDir: getConfiguredPhotoSaveDir() });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.get("/api/dwarf/photos/preview", async (req, res) => {
    try {
      const snap = dwarfScopeManager.getSnapshot();
      if (snap.connectionState !== "connected") {
        res.status(409).json({ error: "\uBA3C\uC800 DWARF \uB9DD\uC6D0\uACBD\uC5D0 \uC5F0\uACB0\uD574 \uC8FC\uC138\uC694." });
        return;
      }
      const isSimReq = req.query.sim === "1" || snap.isSimulated;
      if (isSimReq) {
        const title = typeof req.query.title === "string" ? req.query.title : snap.activeTargetName;
        const png = createSimulatedAstroPng({
          targetName: title,
          stackedCount: Math.max(12, snap.stackedCount || 24),
          channel: "tele"
        });
        res.setHeader("Content-Type", "image/png");
        res.setHeader("Cache-Control", "no-store");
        res.send(png);
        return;
      }
      const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
      if (!rawUrl) {
        res.status(400).json({ error: "\uBBF8\uB9AC\uBCF4\uAE30 \uC774\uBBF8\uC9C0 URL\uC774 \uD544\uC694\uD569\uB2C8\uB2E4." });
        return;
      }
      const { buffer, contentType } = await dwarfScopeManager.downloadAlbumUrl(rawUrl);
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "private, max-age=60");
      res.send(buffer);
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/photos/save", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const fileName = sanitizePhotoFileName(String(body.fileName ?? ""), ".png");
      const targetDir = getConfiguredPhotoSaveDir();
      let buf;
      const snap = dwarfScopeManager.getSnapshot();
      if (body.simulated || snap.isSimulated) {
        buf = createSimulatedAstroPng({
          targetName: typeof body.targetName === "string" && body.targetName.trim() ? body.targetName.trim() : snap.activeTargetName,
          stackedCount: snap.stackedCount || 24,
          channel: "tele"
        });
      } else if (typeof body.downloadUrl === "string" && body.downloadUrl.trim()) {
        const dl = await dwarfScopeManager.downloadAlbumUrl(body.downloadUrl.trim());
        buf = dl.buffer;
      } else {
        throw new DwarfValidationError("\uB2E4\uC6B4\uB85C\uB4DC\uD560 DWARF \uC0AC\uC9C4 \uC8FC\uC18C\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.");
      }
      const savedPath = writeBufferToDir(targetDir, fileName, buf);
      res.json({
        ok: true,
        savedPath,
        fileName: path.basename(savedPath),
        byteLength: buf.length,
        photoSaveDir: targetDir,
        files: listSavedPhotosInDir(targetDir)
      });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post("/api/dwarf/photos/save-live-snapshot", dwarfJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const channel = body.channel === "wide" ? "wide" : "tele";
      const snap = dwarfScopeManager.getSnapshot();
      if (snap.connectionState !== "connected") {
        throw new DwarfValidationError("\uBA3C\uC800 DWARF \uB9DD\uC6D0\uACBD\uC5D0 \uC5F0\uACB0\uD574 \uC8FC\uC138\uC694.", 409);
      }
      const targetTag = (snap.activeTargetName || "live").replace(/[^\w.\-가-힣]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "live";
      const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const targetDir = getConfiguredPhotoSaveDir();
      let buf = null;
      let ext = ".jpg";
      if (snap.isSimulated) {
        buf = createSimulatedAstroPng({
          targetName: snap.activeTargetName,
          stackedCount: snap.stackedCount,
          channel,
          isSlewing: snap.gotoState === 1
        });
        ext = ".png";
      } else {
        const candidates = dwarfScopeManager.getStreamCandidateUrls(channel);
        for (const url of candidates) {
          buf = await captureSingleJpegFromStreamUrl(url);
          if (buf) break;
        }
      }
      if (!buf || buf.length < 32) {
        throw new DwarfCommandError("\uD604\uC7AC \uCE74\uBA54\uB77C \uC2A4\uD2B8\uB9BC\uC5D0\uC11C \uD504\uB808\uC784\uC744 \uCEA1\uCC98\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.", void 0, 502);
      }
      const fileName = sanitizePhotoFileName(
        `DWARF_${channel}_${targetTag}_${snap.stackedCount || 0}f_${stamp}${ext}`,
        ext
      );
      const savedPath = writeBufferToDir(targetDir, fileName, buf);
      res.json({
        ok: true,
        savedPath,
        fileName: path.basename(savedPath),
        byteLength: buf.length,
        photoSaveDir: targetDir,
        files: listSavedPhotosInDir(targetDir)
      });
    } catch (err) {
      handleDwarfRouteError(res, err);
    }
  });
  app.post(
    "/api/dwarf/photos/save-snapshot",
    express.json({ limit: "16mb" }),
    (req, res) => {
      try {
        const body = req.body ?? {};
        if (typeof body.dataUrl !== "string") {
          throw new DwarfValidationError("\uC800\uC7A5\uD560 \uC774\uBBF8\uC9C0 \uB370\uC774\uD130\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.");
        }
        const match = body.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
        if (!match) {
          throw new DwarfValidationError("PNG/JPEG/WebP \uB370\uC774\uD130 URL \uD615\uC2DD\uB9CC \uC800\uC7A5\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4.");
        }
        const ext = match[1].toLowerCase() === "jpeg" ? ".jpg" : `.${match[1].toLowerCase()}`;
        const buf = Buffer.from(match[2], "base64");
        if (buf.length < 32) {
          throw new DwarfValidationError("\uBE48 \uC774\uBBF8\uC9C0 \uB370\uC774\uD130\uC785\uB2C8\uB2E4.");
        }
        const targetDir = getConfiguredPhotoSaveDir();
        const fileName = sanitizePhotoFileName(
          typeof body.fileName === "string" && body.fileName.trim() ? body.fileName : `noxchart_${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}${ext}`,
          ext
        );
        const savedPath = writeBufferToDir(targetDir, fileName, buf);
        res.json({
          ok: true,
          savedPath,
          fileName: path.basename(savedPath),
          byteLength: buf.length,
          photoSaveDir: targetDir,
          files: listSavedPhotosInDir(targetDir)
        });
      } catch (err) {
        handleDwarfRouteError(res, err);
      }
    }
  );
  if (!effectiveIsProd) {
    const { createServer: createViteServer } = await import("vite");
    const disableHmr = process.env.DISABLE_HMR === "true";
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : void 0,
        watch: disableHmr ? null : void 0
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(effectiveDistDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(effectiveDistDir, "index.html"));
    });
  }
  const server = await new Promise((resolve, reject) => {
    const srv = app.listen(effectivePort, effectiveHost, () => {
      resolve(srv);
    });
    srv.on("error", reject);
  });
  const addr = server.address();
  const boundPort = typeof addr === "object" && addr ? addr.port : effectivePort;
  console.log(`Sidereal Atlas server running at http://${effectiveHost}:${boundPort}`);
  return {
    app,
    server,
    port: boundPort,
    host: effectiveHost,
    downloadsDir: DOWNLOADS_ROOT_DIR
  };
}
process.on("unhandledRejection", (reason) => {
  console.error("[server] Unhandled rejection:", reason);
});
if (process.env.NOXCHART_EMBEDDED !== "1") {
  startNoxChartServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
export {
  startNoxChartServer
};
