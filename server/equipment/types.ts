/**
 * Generic astronomy equipment (non-DWARF) control: shared types.
 *
 * Roles are what the user assigns in the UI; each role is backed by one driver
 * talking ASCOM Alpaca (HTTP), classic ASCOM (Windows COM via PowerShell) or INDI (TCP XML).
 */
export type EquipmentRole = 'mount' | 'camera' | 'finder' | 'focuser' | 'filterwheel';
export type EquipmentProtocol = 'alpaca' | 'ascom' | 'indi';
export type DeviceKind = 'telescope' | 'camera' | 'focuser' | 'filterwheel';

export const EQUIPMENT_ROLES: EquipmentRole[] = ['mount', 'camera', 'finder', 'focuser', 'filterwheel'];

export const ROLE_KIND: Record<EquipmentRole, DeviceKind> = {
  mount: 'telescope',
  camera: 'camera',
  finder: 'camera',
  focuser: 'focuser',
  filterwheel: 'filterwheel',
};

/** A device found by discovery / chooser, enough to connect to it later. */
export interface DeviceRef {
  id: string;
  protocol: EquipmentProtocol;
  kind: DeviceKind;
  name: string;
  /** Alpaca / INDI server */
  host?: string;
  port?: number;
  /** Alpaca device number */
  deviceNumber?: number;
  /** Classic ASCOM ProgID (e.g. "ASCOM.Simulator.Telescope") */
  progId?: string;
  /** INDI device name */
  indiDevice?: string;
  /** Free-form hint, e.g. "dwarfAlp" when the Alpaca server is the DWARF bridge */
  serverName?: string;
}

export interface SiteInfo {
  latDeg: number;
  lonDeg: number;
  elevationM?: number;
}

export interface MountStatus {
  /** J2000 */
  raHours: number | null;
  decDeg: number | null;
  altDeg: number | null;
  azDeg: number | null;
  tracking: boolean | null;
  slewing: boolean;
  atPark: boolean | null;
  canPark: boolean;
  canUnpark: boolean;
  canSync: boolean;
  canSetTracking: boolean;
  canMoveAxis: boolean;
  /** Max manual axis rate in deg/s (ASCOM AxisRates), when known */
  maxAxisRateDegPerSec: number | null;
  pierSide?: 'east' | 'west' | null;
  /** INDI slew-rate labels, when the driver exposes them */
  slewRateLabels?: string[];
}

export type CameraStateName = 'idle' | 'waiting' | 'exposing' | 'reading' | 'downloading' | 'error';

export interface CameraStatus {
  state: CameraStateName;
  ccdTempC: number | null;
  coolerOn: boolean | null;
  canSetCcdTemp: boolean;
  gain: number | null;
  gainMin: number | null;
  gainMax: number | null;
  gainNames?: string[];
  binX: number;
  maxBin: number;
  widthPx: number | null;
  heightPx: number | null;
  pixelSizeUm: number | null;
  exposureMinSec: number | null;
  exposureMaxSec: number | null;
  sensorType?: number | null;
  percentCompleted: number | null;
  canAbort: boolean;
}

export interface FocuserStatus {
  position: number | null;
  isMoving: boolean;
  tempC: number | null;
  maxStep: number | null;
  absolute: boolean;
}

export interface FilterWheelStatus {
  names: string[];
  /** 0-based; -1 while moving */
  position: number;
}

/** Raw frame in ASCOM order: value(x, y) = data[x * height + y]. */
export interface RawFrame {
  width: number;
  height: number;
  data: Uint16Array | Int32Array | Float32Array | Uint8Array | Float64Array;
  /** Planes for colour (rank 3) arrays; value = data[(x*height + y)*planes + p] */
  planes: number;
}

/** A frame already encoded as FITS by the driver (INDI BLOB). */
export interface FitsFrame {
  fits: Buffer;
}

export interface MountDriver {
  kind: 'telescope';
  connect(site?: SiteInfo): Promise<void>;
  disconnect(): Promise<void>;
  status(): Promise<MountStatus>;
  slewJ2000(raHours: number, decDeg: number): Promise<void>;
  syncJ2000(raHours: number, decDeg: number): Promise<void>;
  abort(): Promise<void>;
  setTracking(on: boolean): Promise<void>;
  park(): Promise<void>;
  unpark(): Promise<void>;
  /** dir: N/S/E/W, speed 0..1 of the driver's range; null stops all axes */
  move(dir: 'N' | 'S' | 'E' | 'W' | null, speed: number): Promise<void>;
}

export interface ExposureRequest {
  durationSec: number;
  light: boolean;
  gain?: number | null;
  bin?: number | null;
}

export interface CameraDriver {
  kind: 'camera';
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  status(): Promise<CameraStatus>;
  startExposure(req: ExposureRequest): Promise<void>;
  abortExposure(): Promise<void>;
  /** Resolves true once the frame for the last exposure can be read. */
  imageReady(): Promise<boolean>;
  readFrame(): Promise<RawFrame | FitsFrame>;
  setCooler(on: boolean, targetC?: number | null): Promise<void>;
}

export interface FocuserDriver {
  kind: 'focuser';
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  status(): Promise<FocuserStatus>;
  moveTo(position: number): Promise<void>;
  moveBy(steps: number): Promise<void>;
  halt(): Promise<void>;
}

export interface FilterWheelDriver {
  kind: 'filterwheel';
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  status(): Promise<FilterWheelStatus>;
  setPosition(index: number): Promise<void>;
}

export type AnyDriver = MountDriver | CameraDriver | FocuserDriver | FilterWheelDriver;

export class EquipmentError extends Error {
  constructor(message: string, public readonly code = 'equipment_error', public readonly status = 400) {
    super(message);
  }
}
