import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Camera,
  ChevronDown,
  Compass,
  Expand,
  Globe2,
  Info,
  Loader2,
  RefreshCw,
  Sun,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import { getUiTheme } from '../utils/themeClasses';

export type SolarDiskFilter = 'hmiic' | 'hmii' | 'aia304';
export type SolarWeatherTab = 'sun' | 'aurora';

export interface SolarRegionInfo {
  region: number;
  location: string;
  latitude: number | null;
  longitude: number | null;
  area: number | null;
  spotCount: number | null;
  magClass: string | null;
  spotClass: string | null;
  cFlareProb: number | null;
  mFlareProb: number | null;
  xFlareProb: number | null;
  protonProb: number | null;
}

export interface SpaceWeatherSummary {
  fetchedAt: string;
  regionsDate: string | null;
  regions: SolarRegionInfo[];
  solarWindSpeedKms: number | null;
  solarWindSpeedTime: string | null;
  bzNt: number | null;
  btNt: number | null;
  magFieldTime: string | null;
  kpIndex: number | null;
  kpTime: string | null;
  kpSeries: Array<{ time: string; kp: number }>;
  kpForecastSeries?: Array<{ time: string; kp: number; observed: string }>;
  kpForecastMax?: number | null;
  hpiNorthGw?: number | null;
  hpiSouthGw?: number | null;
  hpiForecastTime?: string | null;
}

const AURORA_KP_LAT_TIERS = [
  { minKp: 0, maxKp: 2.99, badge: 'Kp 0~2', magLat: '65°+', regions: '트롬쇠 · 옐로나이프 · 페어뱅크스 (극지 오벌)' },
  { minKp: 3, maxKp: 4.99, badge: 'Kp 3~4', magLat: '58°~64°', regions: '아이슬란드 전역 · 노르웨이·핀란드 중북부 · 캐나다 중부' },
  { minKp: 5, maxKp: 5.99, badge: 'Kp 5 (G1)', magLat: '53°~57°', regions: '스코틀랜드 · 미국 북부 국경 · 홋카이도 북부 지평선' },
  { minKp: 6, maxKp: 7.99, badge: 'Kp 6~7 (G2~G3)', magLat: '46°~52°', regions: '영국 중부 · 미국 북중부 · 중위도 북쪽 저고도 적색 오로라' },
  { minKp: 8, maxKp: 9.99, badge: 'Kp 8~9 (G4~G5)', magLat: '37°~45°', regions: '극단적 지자기 폭풍 · 한국·일본 등 저위도 적색 오로라/SAR 호' },
] as const;

const AURORA_OBSERVING_GUIDES = [
  {
    id: 'metrics',
    title: '핵심 우주날씨 지표 읽는 법 (Bz · 태양풍 · HPI)',
    summary: 'Bz가 음수(남향)일수록 지구 자기권이 열리며 오로라가 폭발합니다',
    detail:
      '• IMF Bz (가장 중요): 지구 자기장은 북향이므로 태양풍 자기장(Bz)이 남향(음수, 특히 -5 nT 이하)으로 30분 이상 유지되면 자기재결합이 일어나 강력한 서브스톰이 발생합니다.\n• 태양풍 속도: 평상시 300~400 km/s, 고속류·CME 도달 시 500~800+ km/s로 상승하며 오로라 커튼 움직임이 빨라집니다.\n• 반구 전력(HPI): 20 GW 미만(약함) → 20~50 GW(보통) → 50~100 GW(뚜렷한 녹색 커튼) → 100+ GW(강한 폭풍).\n• OVATION 지도 색상: 녹색(10~30% 희미한 호) → 노랑(50% 선명한 커튼) → 주황·적색(80~90%+ 머리 위 코로나).',
  },
  {
    id: 'conditions',
    title: '관측 최적 시간대 · 하늘 조건 & 도달 지연',
    summary: '현지 자기 자정(22:00~02:00) 전후 · 북쪽(남반구는 남쪽) 탁 트인 시야',
    detail:
      '• 골든 타임: 현지 시각 22:00~02:00(자기 자정 부근)에 서브스톰 폭발 빈도가 가장 높습니다.\n• 도달 지연(Lead Time): 태양풍 관측 위성(DSCOVR/ACE)이 L1 지점에서 Bz 급강하를 감지한 뒤 지구 상층대기에 도달해 오로라가 밝아지기까지 약 30~60분 걸립니다.\n• 하늘 조건: 구름이 없고 광해가 적은 어두운 하늘(Bortle 1~4)에서 극쪽 지평선(북반구는 북쪽, 남반구는 남쪽)이 트인 장소를 선택하세요. 그믐~초승달 시기가 유리하지만, 밝은 오로라는 반달 아래에서도 보입니다.',
  },
  {
    id: 'color_photo',
    title: '오로라 색깔별 고도 & 카메라 촬영 추천 세팅',
    summary: '14~24mm f/1.4~2.8 · 수동초점(∞) · ISO 1600~3200 · 셔터 2~8초',
    detail:
      '• 녹색(557.7nm, 고도 100~150km): 가장 밝고 흔한 산소 발광으로 맨눈에 잘 보입니다.\n• 적색(630.0nm, 고도 200~400km): 상층 산소 발광으로 강한 폭풍 시 커튼 상단이나 중위도(한국·일본 등) 북쪽 지평선에서 카메라에 먼저 잡힙니다.\n• 보라·분홍(질소, 고도 80~100km): 고에너지 입자가 깊이 침투할 때 커튼 하단에 선명한 테두리를 만듭니다.\n• 촬영 팁: 삼각대 고정 + 초광각 밝은 렌즈(f/1.4~2.8) + 수동 초점(별에 확대 맞춤) + RAW 촬영. 잔잔한 호는 6~10초, 빠르게 춤추는 커튼은 1~3초로 줄여야 결이 뭉개지지 않습니다. 영하 환경에서는 예비 배터리를 체온으로 보온하세요.',
  },
] as const;

function getBzAssessment(bz: number | null): { label: string; toneCls: string } {
  if (bz === null || !Number.isFinite(bz)) return { label: '수신 대기', toneCls: 'text-slate-400' };
  if (bz <= -10) return { label: '강력한 남향 (폭풍 유입)', toneCls: 'text-rose-400' };
  if (bz <= -5) return { label: '남향 유입 (오로라 활성)', toneCls: 'text-amber-300' };
  if (bz < 0) return { label: '약한 남향 (관측 유리)', toneCls: 'text-emerald-400' };
  return { label: '북향 (자기권 안정)', toneCls: 'text-sky-300' };
}

function getWindAssessment(speed: number | null): string {
  if (speed === null || !Number.isFinite(speed)) return '—';
  if (speed >= 700) return '초고속류 (폭풍급)';
  if (speed >= 550) return '고속류 (활성)';
  if (speed >= 400) return '보통';
  return '평온';
}

function getHpiAssessment(gw: number | null): { label: string; toneCls: string } {
  if (gw === null || !Number.isFinite(gw)) return { label: '—', toneCls: 'text-slate-400' };
  if (gw >= 100) return { label: '매우 강함 (폭풍)', toneCls: 'text-rose-400' };
  if (gw >= 50) return { label: '강함 (선명한 커튼)', toneCls: 'text-amber-300' };
  if (gw >= 20) return { label: '보통 (극지 관측 가능)', toneCls: 'text-emerald-400' };
  return { label: '약함 (잔잔한 호)', toneCls: 'text-sky-300' };
}

function formatUtcHourShort(timeStr: string): string {
  const m = /(\d{2}):(\d{2})/.exec(timeStr);
  return m ? `${m[1]}h` : timeStr.slice(-5);
}

const DIRECT_URLS: Record<string, string> = {
  hmiic_512: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_HMIIC.jpg',
  hmiic_1024: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_HMIIC.jpg',
  hmii_512: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_HMII.jpg',
  hmii_1024: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_HMII.jpg',
  aia304_512: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0304.jpg',
  aia304_1024: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_0304.jpg',
  aurora_north: 'https://services.swpc.noaa.gov/images/animations/ovation/north/latest.jpg',
  aurora_south: 'https://services.swpc.noaa.gov/images/animations/ovation/south/latest.jpg',
};

function get15MinCacheBucket(): number {
  return Math.floor(Date.now() / 900000);
}

function getKpStormLevel(kp: number | null): { code: string; label: string; tone: 'calm' | 'moderate' | 'high' | 'extreme' } {
  if (kp === null || !Number.isFinite(kp)) return { code: '—', label: '대기', tone: 'calm' };
  if (kp >= 9) return { code: 'G5', label: '극심한 폭풍', tone: 'extreme' };
  if (kp >= 8) return { code: 'G4', label: '심각한 폭풍', tone: 'extreme' };
  if (kp >= 7) return { code: 'G3', label: '강한 폭풍', tone: 'high' };
  if (kp >= 6) return { code: 'G2', label: '보통 폭풍', tone: 'high' };
  if (kp >= 5) return { code: 'G1', label: '약한 폭풍', tone: 'moderate' };
  if (kp >= 4) return { code: 'G0', label: '활동 증가', tone: 'moderate' };
  return { code: 'G0', label: '평온', tone: 'calm' };
}

/**
 * Parses NOAA SWPC solar_regions.json `observed_date` ("YYYY-MM-DD") to its exact SRS validity epoch.
 * Per NOAA SWPC Solar Region Summary (SRS), positions reported for `observed_date` are valid at
 * `YYYY-MM-DD 24:00 UTC` (i.e. next calendar day 00:00:00 UTC).
 */
function parseRegionsEpochMs(regionsDate: string | null): number | null {
  if (!regionsDate) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(regionsDate.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  return Date.UTC(year, month - 1, day + 1, 0, 0, 0);
}

/**
 * Propagates a NOAA SRS heliographic longitude (West-positive, deg) from its SRS 24:00Z epoch
 * to `targetTimeMs` using Snodgrass & Ulrich synodic solar differential rotation.
 */
function propagateSolarLongitudeDeg(
  latDeg: number,
  lonDeg: number,
  regionsDate: string | null,
  targetTimeMs: number
): number {
  const epochMs = parseRegionsEpochMs(regionsDate);
  if (epochMs === null) return lonDeg;
  const rawDeltaDays = (targetTimeMs - epochMs) / 86400000;
  // Defensive clamp to avoid wild extrapolation if upstream feed is stale
  const deltaDays = Math.max(-3, Math.min(3, rawDeltaDays));
  const sinLat = Math.sin((latDeg * Math.PI) / 180);
  const sin2 = sinLat * sinLat;
  // Sidereal solar rotation rate (deg/day) minus Earth's mean orbital rate (0.98565 deg/day)
  const omegaSiderealDegPerDay = 14.713 - 2.396 * sin2 - 1.787 * sin2 * sin2;
  const omegaSynodicDegPerDay = omegaSiderealDegPerDay - 0.98565;
  return lonDeg + omegaSynodicDegPerDay * deltaDays;
}

function formatHelioLocation(latDeg: number, lonDeg: number): string {
  const ns = latDeg < 0 ? 'S' : 'N';
  const ew = lonDeg >= 0 ? 'W' : 'E';
  const latStr = String(Math.round(Math.abs(latDeg))).padStart(2, '0');
  const lonStr = String(Math.round(Math.abs(lonDeg))).padStart(2, '0');
  return `${ns}${latStr}${ew}${lonStr}`;
}

/**
 * Exact solar angular radius (arcsec) and heliographic latitude of disk center (B0, deg)
 * computed from Meeus solar ephemeris and Carrington inclination (I = 7.25°).
 */
function getSolarDiskGeometry(filter: SolarDiskFilter, nowMs: number): {
  diskRadiusPct: number;
  b0Deg: number;
} {
  const jd = nowMs / 86400000 + 2440587.5;
  const T = (jd - 2451545.0) / 36525.0;
  const deg2rad = Math.PI / 180;

  const L0 = 280.46646 + 36000.76983 * T;
  const M = 357.52911 + 35999.05029 * T;
  const Mrad = M * deg2rad;
  const e = 0.016708634 - 0.000042037 * T;
  const C =
    (1.914602 - 0.004817 * T) * Math.sin(Mrad) +
    0.019993 * Math.sin(2 * Mrad) +
    0.000289 * Math.sin(3 * Mrad);
  const trueAnomalyRad = (M + C) * deg2rad;
  const rAu = (1.000001018 * (1 - e * e)) / (1 + e * Math.cos(trueAnomalyRad));
  const rSunArcsec = 959.63 / rAu;

  const omegaMoonRad = (125.04 - 1934.136 * T) * deg2rad;
  const lambdaSunDeg = L0 + C - 0.00569 - 0.00478 * Math.sin(omegaMoonRad);
  // Ascending node of solar equator on the ecliptic (Meeus Ch. 29)
  const omegaSunDeg = 75.76 + 1.397 * T;
  const sinB0 = Math.sin((lambdaSunDeg - omegaSunDeg) * deg2rad) * Math.sin(7.25 * deg2rad);
  const b0Deg = Math.asin(Math.max(-1, Math.min(1, sinB0))) / deg2rad;

  // Official NASA SDO 4096px full-frame angular widths:
  // - HMI (HMIIC/HMII): CDELT1 = 0.50427"/px -> 2065.5" full frame (~47.1% radius in Dec, ~45.7% in Jul)
  // - AIA (304Å):       CDELT1 = 0.60000"/px -> 2457.6" full frame (~39.6% radius in Dec, ~38.4% in Jul)
  const fullFrameArcsec = filter === 'aia304' ? 2457.6 : 2065.5;
  const diskRadiusPct = (rSunArcsec / fullFrameArcsec) * 100;
  return { diskRadiusPct, b0Deg };
}

/**
 * Exact orthographic projection of heliographic (lat, lon) onto the NASA SDO disk frame,
 * accounting for NOAA SRS 24:00Z solar differential rotation, instrument plate scale
 * (HMI vs AIA 304Å), seasonal solar angular radius, and B0 tilt.
 */
function projectHeliographicToDiskPercent(
  latDeg: number,
  lonDeg: number,
  regionsDate: string | null,
  filter: SolarDiskFilter,
  nowMs: number
): { xPct: number; yPct: number; liveLocation: string } | null {
  if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg)) return null;
  const liveLonDeg = propagateSolarLongitudeDeg(latDeg, lonDeg, regionsDate, nowMs);
  if (Math.abs(liveLonDeg) > 89.5 || Math.abs(latDeg) > 86) return null;
  const { diskRadiusPct, b0Deg } = getSolarDiskGeometry(filter, nowMs);
  const lat = (latDeg * Math.PI) / 180;
  const lon = (liveLonDeg * Math.PI) / 180;
  const b0 = (b0Deg * Math.PI) / 180;
  const x = Math.cos(lat) * Math.sin(lon);
  const y = Math.sin(lat) * Math.cos(b0) - Math.cos(lat) * Math.cos(lon) * Math.sin(b0);
  const z = Math.sin(lat) * Math.sin(b0) + Math.cos(lat) * Math.cos(lon) * Math.cos(b0);
  if (z < -0.04) return null;
  const xPct = 50 + diskRadiusPct * x;
  const yPct = 50 - diskRadiusPct * y;
  return { xPct, yPct, liveLocation: formatHelioLocation(latDeg, liveLonDeg) };
}

interface PlacedArMarker {
  reg: SolarRegionInfo;
  xPct: number;
  yPct: number;
  liveLocation: string;
  labelX: number;
  labelY: number;
  labelW: number;
  labelH: number;
  ringR: number;
}

/**
 * Places AR number badges so they never overlap each other and never occlude any sunspot circle.
 */
function layoutArMarkers(
  raw: Array<{ reg: SolarRegionInfo; xPct: number; yPct: number; liveLocation: string }>,
  compact: boolean,
  selectedAr: number | null
): PlacedArMarker[] {
  if (raw.length === 0) return [];
  const labelW = compact ? 10.6 : 9.4;
  const labelH = compact ? 3.8 : 3.3;
  const hw = labelW / 2;
  const hh = labelH / 2;
  const pad = 1.0;
  const exclR = compact ? 4.4 : 4.0;
  const minX = hw + 1.0;
  const maxX = 100 - hw - 1.0;
  const minY = hh + 1.0;
  const maxY = 100 - hh - 1.0;

  const clampX = (v: number) => Math.max(minX, Math.min(maxX, v));
  const clampY = (v: number) => Math.max(minY, Math.min(maxY, v));

  // Prioritize selected AR, then outer-limb & larger sunspot groups
  const ordered = [...raw].sort((a, b) => {
    if (a.reg.region === selectedAr) return -1;
    if (b.reg.region === selectedAr) return 1;
    const distA = Math.hypot(a.xPct - 50, a.yPct - 50);
    const distB = Math.hypot(b.xPct - 50, b.yPct - 50);
    return distB - distA;
  });

  const rectCirclePenetration = (
    lx: number,
    ly: number,
    cx: number,
    cy: number,
    r: number
  ): number => {
    const closestX = Math.max(lx - hw, Math.min(cx, lx + hw));
    const closestY = Math.max(ly - hh, Math.min(cy, ly + hh));
    const dist = Math.hypot(cx - closestX, cy - closestY);
    return dist < r ? r - dist : 0;
  };

  const placed: PlacedArMarker[] = [];

  for (const item of ordered) {
    const ringR = selectedAr === item.reg.region ? 3.8 : 3.0;
    const radialAngle = Math.atan2(item.yPct - 50, item.xPct - 50);
    const radialDist = Math.hypot(item.xPct - 50, item.yPct - 50);

    // Local repulsion direction away from nearby ARs
    let repelX = 0;
    let repelY = 0;
    for (const other of raw) {
      if (other.reg.region === item.reg.region) continue;
      const dx = item.xPct - other.xPct;
      const dy = item.yPct - other.yPct;
      const d = Math.hypot(dx, dy);
      if (d > 0.1 && d < 22) {
        const weight = (22 - d) / (d * 22);
        repelX += dx * weight;
        repelY += dy * weight;
      }
    }
    const hasRepel = Math.hypot(repelX, repelY) > 0.01;
    const repelAngle = hasRepel ? Math.atan2(repelY, repelX) : radialAngle;

    // Candidate angles: 12 evenly spaced angles plus radial & repulsion angles
    const baseAngles: number[] = [repelAngle, radialAngle];
    for (let k = 0; k < 12; k++) {
      baseAngles.push(-Math.PI / 2 + (k * Math.PI) / 6);
    }
    const radii = compact ? [7.6, 11.2, 15.0] : [6.8, 10.2, 13.8];

    let bestX = clampX(item.xPct);
    let bestY = clampY(item.yPct - radii[0]);
    let bestScore = Infinity;

    for (const dist of radii) {
      for (const ang of baseAngles) {
        const rawLx = item.xPct + Math.cos(ang) * dist;
        const rawLy = item.yPct + Math.sin(ang) * dist;
        const lx = clampX(rawLx);
        const ly = clampY(rawLy);
        const clampedPenalty = (Math.abs(lx - rawLx) + Math.abs(ly - rawLy)) * 60;

        let score = dist * 1.4 + clampedPenalty;

        // Avoid covering ANY sunspot circle (own or neighbor)
        for (const spot of raw) {
          const pen = rectCirclePenetration(lx, ly, spot.xPct, spot.yPct, exclR);
          if (pen > 0) score += 2500 + pen * 800;
        }

        // Avoid overlapping ANY already-placed label
        for (const prev of placed) {
          const ox = labelW + pad - Math.abs(lx - prev.labelX);
          const oy = labelH + pad - Math.abs(ly - prev.labelY);
          if (ox > 0 && oy > 0) {
            score += 4000 + ox * oy * 600;
          }
        }

        // Gentle preference to fan outward near solar limb and away from dense neighbor clusters
        if (radialDist > 26) {
          const alignRadial = Math.cos(ang - radialAngle);
          score -= alignRadial * 2.2;
        }
        if (hasRepel) {
          const alignRepel = Math.cos(ang - repelAngle);
          score -= alignRepel * 3.0;
        }

        if (score < bestScore) {
          bestScore = score;
          bestX = lx;
          bestY = ly;
        }
      }
    }

    placed.push({
      reg: item.reg,
      xPct: item.xPct,
      yPct: item.yPct,
      liveLocation: item.liveLocation,
      labelX: bestX,
      labelY: bestY,
      labelW,
      labelH,
      ringR,
    });
  }

  // Iterative relaxation pass to guarantee zero residual overlap even in dense AR clusters
  for (let iter = 0; iter < 18; iter++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      const a = placed[i];
      // Push apart overlapping label pairs
      for (let j = i + 1; j < placed.length; j++) {
        const b = placed[j];
        const dx = a.labelX - b.labelX;
        const dy = a.labelY - b.labelY;
        const ox = labelW + pad - Math.abs(dx);
        const oy = labelH + pad - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          moved = true;
          if (oy <= ox) {
            const sign = dy === 0 ? (a.yPct <= b.yPct ? -1 : 1) : Math.sign(dy);
            const shift = oy * 0.55;
            a.labelY = clampY(a.labelY + sign * shift);
            b.labelY = clampY(b.labelY - sign * shift);
          } else {
            const sign = dx === 0 ? (a.xPct <= b.xPct ? -1 : 1) : Math.sign(dx);
            const shift = ox * 0.55;
            a.labelX = clampX(a.labelX + sign * shift);
            b.labelX = clampX(b.labelX - sign * shift);
          }
        }
      }
      // Keep every label outside every sunspot exclusion circle
      for (const spot of raw) {
        const pen = rectCirclePenetration(a.labelX, a.labelY, spot.xPct, spot.yPct, exclR);
        if (pen > 0) {
          moved = true;
          let dx = a.labelX - spot.xPct;
          let dy = a.labelY - spot.yPct;
          const d = Math.hypot(dx, dy);
          if (d < 0.01) {
            dx = 0;
            dy = -1;
          } else {
            dx /= d;
            dy /= d;
          }
          a.labelX = clampX(a.labelX + dx * (pen + 0.5));
          a.labelY = clampY(a.labelY + dy * (pen + 0.5));
        }
      }
    }
    if (!moved) break;
  }

  return placed;
}

interface SolarWeatherPanelProps {
  theme: ThemeMode;
  compact?: boolean;
  onExpandModal?: (initialTab: SolarWeatherTab) => void;
  initialTab?: SolarWeatherTab;
  hideCompactActions?: boolean;
  refreshSignal?: number;
  onTabChange?: (tab: SolarWeatherTab) => void;
  onLoadingChange?: (loading: boolean) => void;
}

export const SolarWeatherPanel: React.FC<SolarWeatherPanelProps> = ({
  theme,
  compact = false,
  onExpandModal,
  initialTab = 'sun',
  hideCompactActions = false,
  refreshSignal = 0,
  onTabChange,
  onLoadingChange,
}) => {
  const ui = getUiTheme(theme);
  const [activeTab, setActiveTab] = useState<SolarWeatherTab>(initialTab);
  const [diskFilter, setDiskFilter] = useState<SolarDiskFilter>('hmiic');
  const [auroraHemi, setAuroraHemi] = useState<'north' | 'south'>('north');
  const [openAuroraGuideId, setOpenAuroraGuideId] = useState<string | null>('metrics');
  const [showArOverlay, setShowArOverlay] = useState(true);
  const [selectedAr, setSelectedAr] = useState<number | null>(null);
  const [cacheBust, setCacheBust] = useState<number>(() => get15MinCacheBucket());
  const [useProxyImg, setUseProxyImg] = useState<Record<string, boolean>>({});
  const [imgLoading, setImgLoading] = useState(true);
  const [imgError, setImgError] = useState(false);

  const [summary, setSummary] = useState<SpaceWeatherSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const fetchSummary = useCallback(async (force = false) => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const resp = await fetch(`/api/spaceweather/summary${force ? '?refresh=1' : ''}`);
      if (!resp.ok) throw new Error('데이터 응답 오류');
      const data = (await resp.json()) as SpaceWeatherSummary;
      setSummary(data);
    } catch {
      setSummaryError('NOAA 실시간 우주날씨 데이터를 불러오지 못했습니다.');
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSummary(false);
  }, [fetchSummary]);

  const resTag = compact ? '512' : '1024';
  const currentImgKey =
    activeTab === 'sun' ? `${diskFilter}_${resTag}` : `aurora_${auroraHemi}`;

  const currentImgSrc = useMemo(() => {
    if (useProxyImg[currentImgKey]) {
      return `/api/spaceweather/image?key=${encodeURIComponent(currentImgKey)}&t=${cacheBust}`;
    }
    return `${DIRECT_URLS[currentImgKey]}?t=${cacheBust}`;
  }, [currentImgKey, useProxyImg, cacheBust]);

  useEffect(() => {
    setImgLoading(true);
    setImgError(false);
  }, [currentImgSrc]);

  const handleRefreshAll = useCallback(() => {
    setCacheBust(Date.now());
    setUseProxyImg({});
    void fetchSummary(true);
  }, [fetchSummary]);

  const prevRefreshSignalRef = React.useRef(refreshSignal);
  useEffect(() => {
    if (refreshSignal !== prevRefreshSignalRef.current) {
      prevRefreshSignalRef.current = refreshSignal;
      handleRefreshAll();
    }
  }, [refreshSignal, handleRefreshAll]);

  useEffect(() => {
    onLoadingChange?.(summaryLoading);
  }, [summaryLoading, onLoadingChange]);

  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);

  const handleImgError = () => {
    if (!useProxyImg[currentImgKey]) {
      setUseProxyImg((prev) => ({ ...prev, [currentImgKey]: true }));
    } else {
      setImgLoading(false);
      setImgError(true);
    }
  };

  const arMarkers = useMemo(() => {
    if (!summary?.regions) return [];
    // Sync projection time with current real time (NASA SDO latest images refresh every ~15 min)
    const refTimeMs = Date.now();
    const projected = summary.regions
      .map((reg) => {
        if (reg.latitude === null || reg.longitude === null) return null;
        const pos = projectHeliographicToDiskPercent(
          reg.latitude,
          reg.longitude,
          summary.regionsDate,
          diskFilter,
          refTimeMs
        );
        if (!pos) return null;
        return { reg, ...pos };
      })
      .filter(
        (x): x is { reg: SolarRegionInfo; xPct: number; yPct: number; liveLocation: string } =>
          x !== null
      );
    return layoutArMarkers(projected, compact, selectedAr);
  }, [summary, diskFilter, compact, selectedAr, cacheBust]);

  const kpInfo = getKpStormLevel(summary?.kpIndex ?? null);
  const kpToneCls =
    kpInfo.tone === 'extreme'
      ? 'bg-rose-500/20 border-rose-400 text-rose-300'
      : kpInfo.tone === 'high'
      ? 'bg-orange-500/20 border-orange-400 text-orange-300'
      : kpInfo.tone === 'moderate'
      ? 'bg-amber-500/20 border-amber-400 text-amber-300'
      : theme === 'white'
      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
      : 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300';

  const visibleRegions = compact ? (summary?.regions ?? []).slice(0, 6) : summary?.regions ?? [];

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      {/* Top Tab Switcher + Controls */}
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <div
          className="flex items-center gap-0.5 p-0.5 rounded-lg border bg-[var(--ui-bg-main)] border-[var(--ui-border)]"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sun'}
            onClick={() => setActiveTab('sun')}
            className={`px-2 py-1 rounded-md text-[10.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'sun'
                ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                : 'text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]'
            }`}
          >
            <Sun className="w-3 h-3 shrink-0" />
            <span>실시간 태양</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'aurora'}
            onClick={() => setActiveTab('aurora')}
            className={`px-2 py-1 rounded-md text-[10.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'aurora'
                ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                : 'text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]'
            }`}
          >
            <Globe2 className="w-3 h-3 shrink-0" />
            <span>우주날씨 · 오로라</span>
          </button>
        </div>

        {!(compact && hideCompactActions) && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleRefreshAll}
              title="최신 태양·우주날씨 데이터 새로고침"
              aria-label="새로고침"
              className={`h-6 px-1.5 rounded border flex items-center gap-1 text-[10px] font-medium cursor-pointer transition-colors ${ui.buttonIdle}`}
            >
              <RefreshCw className={`w-3 h-3 ${summaryLoading ? 'animate-spin' : ''}`} />
              {!compact && <span>새로고침</span>}
            </button>
            {compact && onExpandModal && (
              <button
                type="button"
                onClick={() => onExpandModal(activeTab)}
                title="성도 가운데에 고해상도 창으로 크게 보기"
                aria-label="실시간 태양 크게 보기"
                className={`h-6 px-1.5 rounded border flex items-center gap-1 text-[10px] font-medium cursor-pointer transition-colors ${ui.buttonIdle}`}
              >
                <Expand className="w-3 h-3" />
                <span>크게 보기</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* TAB 1: Real-Time NASA SDO Solar Disk + Active Sunspot Regions */}
      {activeTab === 'sun' && (
        <div className={compact ? 'space-y-2' : 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start'}>
          <div className="space-y-2">
            {/* Wavelength / Filter Toggle + AR Overlay Checkbox */}
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'hmiic', label: '백색광 (HMIIC)' },
                    { id: 'hmii', label: '흑백 (HMII)' },
                    { id: 'aia304', label: '홍염 304Å' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDiskFilter(opt.id)}
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold transition-colors cursor-pointer ${
                      diskFilter === opt.id ? ui.buttonActive : ui.buttonIdle
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <label className={`flex items-center gap-1 text-[10px] cursor-pointer select-none ${ui.textSecondary}`}>
                <input
                  type="checkbox"
                  checked={showArOverlay}
                  onChange={(e) => setShowArOverlay(e.target.checked)}
                  className="w-3 h-3 cursor-pointer"
                />
                <span>AR 번호 표시</span>
              </label>
            </div>

            {/* Live Solar Disk + SVG AR Marker Overlay (strict 1:1 square so SVG aligns 1:1 with SDO image) */}
            <div
              className={`relative w-full aspect-square rounded-lg overflow-hidden border bg-black mx-auto ${ui.border} ${
                compact ? 'max-w-[260px]' : 'max-w-[500px]'
              }`}
            >
              {imgLoading && !imgError && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 text-slate-300 text-[11px] gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>NASA SDO 실시간 이미지 로딩 중...</span>
                </div>
              )}
              {imgError ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-slate-400 text-xs gap-2">
                  <span>실시간 태양 이미지를 불러오지 못했습니다.</span>
                  <button
                    type="button"
                    onClick={handleRefreshAll}
                    className={`px-2.5 py-1 rounded border text-[11px] cursor-pointer ${ui.buttonIdle}`}
                  >
                    다시 시도
                  </button>
                </div>
              ) : (
                <img
                  src={currentImgSrc}
                  alt={`NASA SDO 실시간 태양 (${diskFilter.toUpperCase()})`}
                  onLoad={() => setImgLoading(false)}
                  onError={handleImgError}
                  className="w-full h-full object-contain select-none"
                />
              )}

              {/* Vector Active Region (AR) Overlay: open rings + leader lines first, collision-free badges on top */}
              {showArOverlay && !imgError && arMarkers.length > 0 && (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="xMidYMid meet"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  aria-label="태양 활동영역 AR 위치 오버레이"
                >
                  {/* Layer 1: Hollow sunspot rings & leader lines (never cover the sunspot interior) */}
                  {arMarkers.map(({ reg, xPct, yPct, liveLocation, labelX, labelY, labelW, labelH, ringR }) => {
                    const isFocused = selectedAr === reg.region;
                    const hasHighFlare = (reg.mFlareProb ?? 0) >= 25 || (reg.xFlareProb ?? 0) >= 5;
                    const strokeColor =
                      theme === 'red'
                        ? isFocused
                          ? '#FCA5A5'
                          : hasHighFlare
                          ? '#EF4444'
                          : '#DC2626'
                        : isFocused
                        ? '#38BDF8'
                        : hasHighFlare
                        ? '#FB7185'
                        : '#FACC15';
                    const vx = labelX - xPct;
                    const vy = labelY - yPct;
                    const len = Math.hypot(vx, vy);
                    let leaderEl: React.ReactNode = null;
                    if (len > ringR + 0.8) {
                      const ux = vx / len;
                      const uy = vy / len;
                      const sx = xPct + ux * ringR;
                      const sy = yPct + uy * ringR;
                      const t = Math.min(
                        (labelW / 2) / Math.max(1e-4, Math.abs(vx)),
                        (labelH / 2) / Math.max(1e-4, Math.abs(vy))
                      );
                      const ex = labelX - vx * t;
                      const ey = labelY - vy * t;
                      if (Math.hypot(ex - sx, ey - sy) > 0.5) {
                        leaderEl = (
                          <line
                            x1={sx}
                            y1={sy}
                            x2={ex}
                            y2={ey}
                            stroke={strokeColor}
                            strokeOpacity={isFocused ? 0.95 : 0.78}
                            strokeWidth={isFocused ? 0.45 : 0.32}
                          />
                        );
                      }
                    }
                    return (
                      <g
                        key={`ring-${reg.region}`}
                        className="pointer-events-auto cursor-pointer"
                        onClick={() =>
                          setSelectedAr((prev) => (prev === reg.region ? null : reg.region))
                        }
                      >
                        <title>{`AR ${reg.region} (현재 ${liveLocation} · NOAA 보고 ${reg.location}) · 흑점 ${reg.spotCount ?? '—'}개 · 면적 ${reg.area ?? '—'}`}</title>
                        {leaderEl}
                        <circle
                          cx={xPct}
                          cy={yPct}
                          r={ringR}
                          fill="transparent"
                          stroke={strokeColor}
                          strokeOpacity={isFocused ? 0.98 : 0.85}
                          strokeWidth={isFocused ? 0.65 : 0.42}
                          strokeDasharray={isFocused ? undefined : '1.15 0.75'}
                        />
                      </g>
                    );
                  })}

                  {/* Layer 2: Non-overlapping AR label badges (focused AR rendered last on top) */}
                  {[...arMarkers]
                    .sort((a, b) =>
                      a.reg.region === selectedAr ? 1 : b.reg.region === selectedAr ? -1 : 0
                    )
                    .map(({ reg, liveLocation, labelX, labelY, labelW, labelH }) => {
                      const isFocused = selectedAr === reg.region;
                      const hasHighFlare = (reg.mFlareProb ?? 0) >= 25 || (reg.xFlareProb ?? 0) >= 5;
                      const strokeColor =
                        theme === 'red'
                          ? isFocused
                            ? '#FCA5A5'
                            : hasHighFlare
                            ? '#EF4444'
                            : '#DC2626'
                          : isFocused
                          ? '#38BDF8'
                          : hasHighFlare
                          ? '#FB7185'
                          : '#FACC15';
                      return (
                        <g
                          key={`label-${reg.region}`}
                          className="pointer-events-auto cursor-pointer"
                          onClick={() =>
                            setSelectedAr((prev) => (prev === reg.region ? null : reg.region))
                          }
                        >
                          <title>{`AR ${reg.region} (현재 ${liveLocation} · NOAA 보고 ${reg.location}) · 흑점 ${reg.spotCount ?? '—'}개 · 면적 ${reg.area ?? '—'}`}</title>
                          <rect
                            x={labelX - labelW / 2}
                            y={labelY - labelH / 2}
                            width={labelW}
                            height={labelH}
                            rx={0.75}
                            fill={theme === 'red' ? 'rgba(20, 3, 4, 0.9)' : 'rgba(2, 6, 23, 0.84)'}
                            stroke={strokeColor}
                            strokeWidth={isFocused ? 0.42 : 0.28}
                          />
                          <text
                            x={labelX}
                            y={labelY + 0.15}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={compact ? '2.35' : '2.1'}
                            fontWeight="700"
                            fontFamily="ui-monospace, SFMono-Regular, monospace"
                            fill={strokeColor}
                          >
                            {reg.region}
                          </text>
                        </g>
                      );
                    })}
                </svg>
              )}

              <div className="pointer-events-none absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-mono text-slate-300">
                NASA SDO · 15분 갱신
              </div>
            </div>
          </div>

          {/* Active Regions (Sunspot Groups) Table */}
          <div className={`rounded-lg border p-2 space-y-1.5 ${ui.panelMuted} ${ui.border}`}>
            <div className="flex items-center justify-between gap-1">
              <span className={`text-[11px] font-bold ${ui.textPrimary}`}>
                오늘의 흑점군 (AR)
              </span>
              <span className={`text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
                {summary?.regionsDate ? `${summary.regionsDate} · ` : ''}
                {summary ? `${summary.regions.length}개` : '—'}
              </span>
            </div>

            {summaryLoading && !summary ? (
              <div className={`flex items-center gap-1.5 py-3 text-[10.5px] ${ui.textMuted}`}>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>NOAA 활동영역 조회 중...</span>
              </div>
            ) : summaryError && !summary ? (
              <div className={`text-[10.5px] py-2 ${ui.textMuted}`}>{summaryError}</div>
            ) : visibleRegions.length === 0 ? (
              <div className={`text-[10.5px] py-2 ${ui.textMuted}`}>
                현재 관측 중인 주요 흑점군(AR)이 보고되지 않았습니다.
              </div>
            ) : (
              <div className={`space-y-1 ${compact ? 'max-h-40' : 'max-h-[460px]'} overflow-y-auto astro-scroll pr-0.5`}>
                {visibleRegions.map((reg) => {
                  const active = selectedAr === reg.region;
                  return (
                    <button
                      key={reg.region}
                      type="button"
                      onClick={() =>
                        setSelectedAr((prev) => (prev === reg.region ? null : reg.region))
                      }
                      className={`w-full px-2 py-1.5 rounded border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--ui-bg-hover)] border-[var(--ui-accent)]'
                          : 'bg-[var(--ui-bg-main)] border-[var(--ui-border)] hover:bg-[var(--ui-bg-hover)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10.5px]">
                        <span className="font-mono font-bold text-[var(--ui-accent-text)]">
                          AR {reg.region}
                        </span>
                        <span className={`font-mono text-[10px] ${ui.textSecondary}`}>
                          {reg.location}
                          {reg.magClass ? ` · ${reg.magClass}` : ''}
                        </span>
                      </div>
                      <div className={`flex items-center justify-between gap-1 mt-0.5 text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
                        <span>
                          흑점 {reg.spotCount ?? '—'}개 · 면적 {reg.area ?? '—'}
                        </span>
                        <span>
                          M:{reg.mFlareProb ?? 0}% · X:{reg.xFlareProb ?? 0}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Space Weather Metrics + NOAA Ovation Aurora Map */}
      {activeTab === 'aurora' && (
        <div className={compact ? 'space-y-2' : 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] gap-4 items-start'}>
          <div className="space-y-2">
            {/* Hemisphere Switcher */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAuroraHemi('north')}
                  className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer transition-colors ${
                    auroraHemi === 'north' ? ui.buttonActive : ui.buttonIdle
                  }`}
                >
                  북반구 오로라
                </button>
                <button
                  type="button"
                  onClick={() => setAuroraHemi('south')}
                  className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer transition-colors ${
                    auroraHemi === 'south' ? ui.buttonActive : ui.buttonIdle
                  }`}
                >
                  남반구 오로라
                </button>
              </div>
              <span className={`text-[9.5px] font-mono ${ui.textMuted}`}>NOAA Ovation</span>
            </div>

            {/* Live Aurora Oval Map */}
            <div
              className={`relative w-full aspect-square rounded-lg overflow-hidden border bg-black mx-auto ${ui.border} ${
                compact ? 'max-w-[260px]' : 'max-w-[520px]'
              }`}
            >
              {imgLoading && !imgError && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 text-slate-300 text-[11px] gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>NOAA 오로라 예측 지도 로딩 중...</span>
                </div>
              )}
              {imgError ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-slate-400 text-xs gap-2">
                  <span>오로라 지도를 불러오지 못했습니다.</span>
                  <button
                    type="button"
                    onClick={handleRefreshAll}
                    className={`px-2.5 py-1 rounded border text-[11px] cursor-pointer ${ui.buttonIdle}`}
                  >
                    다시 시도
                  </button>
                </div>
              ) : (
                <img
                  src={currentImgSrc}
                  alt={`NOAA Ovation 실시간 오로라 타원 (${auroraHemi === 'north' ? '북반구' : '남반구'})`}
                  onLoad={() => setImgLoading(false)}
                  onError={handleImgError}
                  className="w-full h-full object-contain select-none"
                />
              )}
              <div className="pointer-events-none absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-mono text-slate-300">
                NOAA SWPC · 30~65분 단기 예측
              </div>
            </div>
          </div>

          {/* Right Column: Live Space Weather Telemetry + Visibility Latitudes + Aurora Observing Guides */}
          <div className="space-y-2">
            {/* 4 Core Live Metrics (Kp, Solar Wind, Bz/Bt, Hemispheric Power HPI) */}
            <div className="grid grid-cols-2 gap-1.5">
              <div className={`p-2 rounded-lg border space-y-1 ${ui.panelMuted} ${ui.border}`}>
                <div className={`flex items-center gap-1 text-[10px] ${ui.textMuted}`}>
                  <Activity className="w-3 h-3 shrink-0" />
                  <span>지자기 Kp 지수</span>
                </div>
                <div className="flex items-baseline justify-between gap-1">
                  <span className={`font-mono text-base font-bold tabular-nums ${ui.textPrimary}`}>
                    {summary?.kpIndex !== null && summary?.kpIndex !== undefined
                      ? summary.kpIndex.toFixed(1)
                      : '—'}
                  </span>
                  <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${kpToneCls}`}>
                    {kpInfo.code} · {kpInfo.label}
                  </span>
                </div>
              </div>

              <div className={`p-2 rounded-lg border space-y-1 ${ui.panelMuted} ${ui.border}`}>
                <div className={`flex items-center justify-between gap-1 text-[10px] ${ui.textMuted}`}>
                  <span className="flex items-center gap-1">
                    <Wind className="w-3 h-3 shrink-0" />
                    <span>태양풍 속도</span>
                  </span>
                  <span className="text-[9px] font-medium">
                    {getWindAssessment(summary?.solarWindSpeedKms ?? null)}
                  </span>
                </div>
                <div className={`font-mono text-base font-bold tabular-nums ${ui.textPrimary}`}>
                  {summary?.solarWindSpeedKms !== null && summary?.solarWindSpeedKms !== undefined
                    ? `${Math.round(summary.solarWindSpeedKms)} km/s`
                    : '—'}
                </div>
              </div>
            </div>

            {(() => {
              const bzEval = getBzAssessment(summary?.bzNt ?? null);
              const activeHpi =
                auroraHemi === 'north'
                  ? summary?.hpiNorthGw ?? null
                  : summary?.hpiSouthGw ?? null;
              const hpiEval = getHpiAssessment(activeHpi);
              return (
                <div className="grid grid-cols-2 gap-1.5">
                  <div className={`p-2 rounded-lg border space-y-0.5 ${ui.panelMuted} ${ui.border}`}>
                    <div className={`text-[9.5px] ${ui.textMuted}`}>행성간 자기장 (Bz / Bt)</div>
                    <div className="font-mono text-[11.5px] font-bold tabular-nums">
                      <span
                        className={
                          summary?.bzNt !== null && summary?.bzNt !== undefined && summary.bzNt <= -5
                            ? 'text-rose-400'
                            : ui.textPrimary
                        }
                      >
                        Bz {summary?.bzNt !== null && summary?.bzNt !== undefined ? `${summary.bzNt.toFixed(1)}` : '—'}
                      </span>
                      <span className={`mx-1 font-normal ${ui.textMuted}`}>/</span>
                      <span className={ui.textSecondary}>
                        Bt {summary?.btNt !== null && summary?.btNt !== undefined ? `${summary.btNt.toFixed(1)}` : '—'} nT
                      </span>
                    </div>
                    <div className={`text-[9px] font-medium truncate ${bzEval.toneCls}`}>
                      {bzEval.label}
                    </div>
                  </div>

                  <div className={`p-2 rounded-lg border space-y-0.5 ${ui.panelMuted} ${ui.border}`}>
                    <div className={`flex items-center gap-1 text-[9.5px] ${ui.textMuted}`}>
                      <Zap className="w-3 h-3 shrink-0" />
                      <span>{auroraHemi === 'north' ? '북반구' : '남반구'} 전력 (HPI)</span>
                    </div>
                    <div className={`font-mono text-[11.5px] font-bold tabular-nums ${ui.textPrimary}`}>
                      {activeHpi !== null ? `${activeHpi} GW` : '—'}
                      {summary?.kpForecastMax !== null && summary?.kpForecastMax !== undefined && (
                        <span className={`ml-1.5 text-[9px] font-normal ${ui.textMuted}`}>
                          (3일 최대 Kp {summary.kpForecastMax.toFixed(1)})
                        </span>
                      )}
                    </div>
                    <div className={`text-[9px] font-medium truncate ${hpiEval.toneCls}`}>
                      {hpiEval.label}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 24h Observed Kp Trend + Upcoming 24h Forecast Bars */}
            {summary && (summary.kpSeries.length > 0 || (summary.kpForecastSeries?.length ?? 0) > 0) && (
              <div className={`p-2 rounded-lg border space-y-1.5 ${ui.panelMuted} ${ui.border}`}>
                <div className="flex items-center justify-between text-[10px]">
                  <span className={`font-semibold ${ui.textSecondary}`}>
                    Kp 추이 (최근 24h · 향후 24h 예보)
                  </span>
                  <span className={`font-mono text-[9px] ${ui.textMuted}`}>3시간 간격 · UTC</span>
                </div>
                <div className="h-14 flex items-end gap-0.5 pt-1">
                  {[
                    ...summary.kpSeries.slice(-6).map((p) => ({ ...p, isForecast: false })),
                    ...(summary.kpForecastSeries ?? []).slice(0, 6).map((p) => ({ ...p, isForecast: true })),
                  ].map((pt, idx) => {
                    const pct = Math.max(10, Math.min(100, (pt.kp / 9) * 100));
                    const barColor =
                      pt.kp >= 7
                        ? 'bg-rose-500'
                        : pt.kp >= 5
                        ? 'bg-amber-400'
                        : pt.kp >= 4
                        ? 'bg-yellow-400'
                        : 'bg-emerald-400';
                    return (
                      <div
                        key={`${pt.time}-${idx}`}
                        title={`${pt.time} UTC (${pt.isForecast ? '예보' : '관측'}) · Kp ${pt.kp.toFixed(1)}`}
                        className="flex-1 h-full flex flex-col justify-end items-center gap-0.5"
                      >
                        <div
                          className={`w-full rounded-t-sm transition-all ${barColor} ${
                            pt.isForecast ? 'opacity-55 border border-dashed border-white/40' : ''
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                        <span className={`text-[8px] font-mono tabular-nums ${ui.textMuted}`}>
                          {Math.round(pt.kp)}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className={`flex items-center justify-between text-[8.5px] font-mono ${ui.textMuted}`}>
                  <span>실선: 관측 Kp</span>
                  <span>
                    {summary.kpTime ? `기준 ${formatUtcHourShort(summary.kpTime)} UTC` : ''}
                  </span>
                  <span>점선: NOAA 예보</span>
                </div>
              </div>
            )}

            {/* Geomagnetic Latitude Visibility Table by Kp (Full Modal View) */}
            {!compact && (
              <div className={`p-2 rounded-lg border space-y-1.5 ${ui.panelMuted} ${ui.border}`}>
                <div className="flex items-center justify-between gap-1 text-[10px]">
                  <span className={`font-semibold flex items-center gap-1 ${ui.textPrimary}`}>
                    <Compass className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
                    <span>Kp 지수별 오로라 관측 가능 위도</span>
                  </span>
                  {summary?.kpIndex !== null && summary?.kpIndex !== undefined && (
                    <span className={`font-mono text-[9px] tabular-nums ${ui.accentText}`}>
                      현재 지자기 ~{Math.max(36, Math.round(67 - summary.kpIndex * 2.3))}°+
                    </span>
                  )}
                </div>
                <div className="space-y-0.5 text-[9.5px]">
                  {AURORA_KP_LAT_TIERS.map((tier) => {
                    const curKp = summary?.kpIndex ?? null;
                    const isCurrent =
                      curKp !== null && curKp >= tier.minKp && curKp <= tier.maxKp;
                    return (
                      <div
                        key={tier.badge}
                        className={`px-1.5 py-1 rounded border flex items-start justify-between gap-2 ${
                          isCurrent
                            ? 'bg-[var(--ui-bg-hover)] border-[var(--ui-accent)]'
                            : 'border-transparent'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-mono font-bold text-[9.5px] shrink-0 ${
                                isCurrent ? ui.accentText : ui.textPrimary
                              }`}
                            >
                              {tier.badge}
                            </span>
                            {isCurrent && (
                              <span className="px-1 py-0 rounded bg-emerald-500/20 text-emerald-300 text-[8.5px] font-semibold">
                                현재
                              </span>
                            )}
                          </div>
                          <div className={`text-[9px] leading-snug ${ui.textSecondary}`}>
                            {tier.regions}
                          </div>
                        </div>
                        <span className={`font-mono text-[9px] shrink-0 ${ui.textMuted}`}>
                          {tier.magLat}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Practical Aurora Observing & Photography Guide Accordions */}
            {!compact && (
              <div className={`p-2 rounded-lg border space-y-1 ${ui.panelMuted} ${ui.border}`}>
                <div className={`flex items-center gap-1 text-[10px] font-semibold mb-0.5 ${ui.textPrimary}`}>
                  <Camera className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
                  <span>오로라 관측 · 촬영 핵심 가이드</span>
                </div>
                {AURORA_OBSERVING_GUIDES.map((g) => {
                  const isOpen = openAuroraGuideId === g.id;
                  return (
                    <div key={g.id} className={`border-t first:border-t-0 pt-1 first:pt-0 ${ui.divider}`}>
                      <button
                        type="button"
                        onClick={() => setOpenAuroraGuideId(isOpen ? null : g.id)}
                        aria-expanded={isOpen}
                        className="w-full py-0.5 flex items-center justify-between gap-1.5 text-left cursor-pointer"
                      >
                        <span className={`text-[10px] font-medium flex items-center gap-1 ${ui.textPrimary}`}>
                          <Info className={`w-2.5 h-2.5 shrink-0 ${ui.textMuted}`} />
                          <span>{g.title}</span>
                        </span>
                        <ChevronDown
                          className={`w-3 h-3 shrink-0 transition-transform ${
                            isOpen ? '' : '-rotate-90'
                          } ${ui.textMuted}`}
                        />
                      </button>
                      {isOpen && (
                        <div className={`mt-1 pb-1 space-y-1 text-[9.5px] leading-relaxed whitespace-pre-line ${ui.textSecondary}`}>
                          <div className={`font-medium ${ui.accentText}`}>{g.summary}</div>
                          <p>{g.detail}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <p className={`text-[9.5px] leading-relaxed ${ui.textMuted}`}>
              출처: NASA SDO / NOAA SWPC 실시간 공개 데이터 (이미지 15분 단위 캐시 갱신)
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

interface SolarWeatherModalProps {
  open: boolean;
  initialTab?: SolarWeatherTab;
  onClose: () => void;
  theme: ThemeMode;
}

export const SolarWeatherModal: React.FC<SolarWeatherModalProps> = ({
  open,
  initialTab = 'sun',
  onClose,
  theme,
}) => {
  const ui = getUiTheme(theme);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print absolute inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-black/50 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="실시간 태양 및 우주날씨"
        className="w-[min(1040px,96%)] max-h-[90%] flex flex-col rounded-xl border shadow-2xl overflow-hidden bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)]"
      >
        <div
          className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 bg-[var(--ui-bg-surface)] ${ui.divider}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sun className={`w-4 h-4 shrink-0 ${ui.accentText}`} />
            <span className="text-xs sm:text-sm font-bold tracking-tight truncate">
              실시간 태양 (NASA SDO) · 우주날씨 &amp; 오로라 (NOAA SWPC)
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="닫기 (Esc)"
            aria-label="창 닫기"
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${ui.buttonIdle}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto astro-scroll p-3 sm:p-4">
          <SolarWeatherPanel theme={theme} compact={false} initialTab={initialTab} />
        </div>
      </div>
    </div>
  );
};
