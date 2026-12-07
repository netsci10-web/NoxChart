import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Loader2, Map as MapIcon, Maximize2, Minimize2, Moon, Printer, Trophy, X } from 'lucide-react';
import { EQUIPMENT_PRESETS } from '../data/equipmentCatalog';
import { EquipmentLockerState, ObserverConfig, OpticsSettings, ThemeMode } from '../types/astronomy';
import { equatorialToHorizontal, getLSTDeg } from '../utils/astronomy';
import { attachExternalTranslationRoot } from '../utils/liveTranslator';
import { getSolarSystemBodies } from '../utils/solarSystem';
import { getUiTheme } from '../utils/themeClasses';

export type LunarToolMode = 'luna100' | 'lunarexplorer';

export interface LunarPrintResult {
  dataUrl: string;
  title: string;
  mode: 'as-is' | 'inverted';
  filenameBase: string;
  sensorFovAvailable?: boolean;
  sensorFovOnly?: boolean;
}

export interface LunarToolModalHandle {
  capturePrint: (
    printMode?: 'as-is' | 'inverted',
    options?: { sensorFovOnly?: boolean }
  ) => Promise<LunarPrintResult | null>;
}

interface LunarToolModalProps {
  mode: LunarToolMode | null;
  onChangeMode: (mode: LunarToolMode) => void;
  onClose: () => void;
  onRequestPrint?: (initialMode?: 'as-is' | 'inverted') => void;
  theme: ThemeMode;
  observer: ObserverConfig;
  optics: OpticsSettings;
  equipmentLocker?: EquipmentLockerState;
  sensorEquipmentLabel?: string;
}

interface MoonBannerInfo {
  dateStr: string;
  riseStr: string;
  setStr: string;
  icon: string;
  ageStr: string;
}

const DAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];
const SYNODIC_MONTH_DAYS = 29.53058867;
const NEW_MOON_EPOCH_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

interface LunarDatasetBundle {
  moonFeatures: unknown[];
  curatedAtlas: unknown[];
  vmaElgerKo: unknown[];
}

let cachedLunarBundlePromise: Promise<LunarDatasetBundle | null> | null = null;

function fetchLunarBundleOnce(): Promise<LunarDatasetBundle | null> {
  if (!cachedLunarBundlePromise) {
    cachedLunarBundlePromise = fetch('/api/lunar/bundle', { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (
          data &&
          Array.isArray(data.moonFeatures) &&
          Array.isArray(data.curatedAtlas) &&
          Array.isArray(data.vmaElgerKo)
        ) {
          return data as LunarDatasetBundle;
        }
        return null;
      })
      .catch(() => null);
  }
  return cachedLunarBundlePromise;
}

function formatHHMM(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '--:--';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getMoonPhaseEmoji(ageDays: number): string {
  if (ageDays < 1.8 || ageDays > 27.7) return '🌑';
  if (ageDays < 5.5) return '🌒';
  if (ageDays < 9.2) return '🌓';
  if (ageDays < 12.9) return '🌔';
  if (ageDays < 16.6) return '🌕';
  if (ageDays < 20.3) return '🌖';
  if (ageDays < 24.0) return '🌗';
  return '🌘';
}

function computeLocalMoonBanner(lat: number, lon: number, timestampMs: number): MoonBannerInfo {
  const ref = new Date(timestampMs);
  const year = ref.getFullYear();
  const month = ref.getMonth() + 1;
  const day = ref.getDate();
  const dayName = DAYS_KO[ref.getDay()];
  const dateStr = `${year}. ${month}. ${day}. (${dayName})`;

  // Lunar age at local noon (matches Luna 100 convention)
  const noonMs = new Date(year, ref.getMonth(), day, 12, 0, 0).getTime();
  let age = ((noonMs - NEW_MOON_EPOCH_MS) / 86400000) % SYNODIC_MONTH_DAYS;
  if (age < 0) age += SYNODIC_MONTH_DAYS;

  // Compute local calendar day moonrise & moonset via 15-min scan + bisection
  const startOfDayMs = new Date(year, ref.getMonth(), day, 0, 0, 0, 0).getTime();
  const moonAltAt = (tMs: number): number => {
    const moon = getSolarSystemBodies(tMs).find((b) => b.id === 'Moon');
    if (!moon) return -90;
    const lst = getLSTDeg(tMs, lon);
    // Apparent horizon threshold for Moon (refraction + semi-diameter - parallax ≈ +0.125°)
    return equatorialToHorizontal(moon.ra, moon.dec, lst, lat).altDeg - 0.125;
  };

  let riseMs: number | null = null;
  let setMs: number | null = null;
  const stepMs = 15 * 60 * 1000;
  let prevT = startOfDayMs;
  let prevAlt = moonAltAt(prevT);

  for (let i = 1; i <= 96; i++) {
    const curT = startOfDayMs + i * stepMs;
    const curAlt = moonAltAt(curT);
    if (riseMs === null && prevAlt < 0 && curAlt >= 0) {
      let lo = prevT;
      let hi = curT;
      for (let k = 0; k < 8; k++) {
        const mid = (lo + hi) * 0.5;
        if (moonAltAt(mid) >= 0) hi = mid;
        else lo = mid;
      }
      riseMs = (lo + hi) * 0.5;
    }
    if (setMs === null && prevAlt >= 0 && curAlt < 0) {
      let lo = prevT;
      let hi = curT;
      for (let k = 0; k < 8; k++) {
        const mid = (lo + hi) * 0.5;
        if (moonAltAt(mid) >= 0) lo = mid;
        else hi = mid;
      }
      setMs = (lo + hi) * 0.5;
    }
    prevT = curT;
    prevAlt = curAlt;
  }

  return {
    dateStr,
    riseStr: formatHHMM(riseMs),
    setStr: formatHHMM(setMs),
    icon: getMoonPhaseEmoji(age),
    ageStr: `${age.toFixed(1)}일`,
  };
}

export const LunarToolModal = forwardRef<LunarToolModalHandle, LunarToolModalProps>(({
  mode,
  onChangeMode,
  onClose,
  onRequestPrint,
  theme,
  observer,
  optics,
  equipmentLocker,
  sensorEquipmentLabel,
}, ref) => {
  const ui = getUiTheme(theme);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [todayFilterChecked, setTodayFilterChecked] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const detachTranslatorRef = useRef<(() => void) | null>(null);
  const pendingPrintResolversRef = useRef<Map<string, (res: LunarPrintResult | null) => void>>(new Map());

  // Compute day key so moon banner only recomputes when date or site changes
  const dayKey = useMemo(() => {
    const d = new Date(observer.timestampMs);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}|${observer.lat.toFixed(2)}|${observer.lon.toFixed(2)}`;
  }, [observer.timestampMs, observer.lat, observer.lon]);

  const moonBanner = useMemo(
    () => computeLocalMoonBanner(observer.lat, observer.lon, observer.timestampMs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayKey]
  );

  // Real-time Moon geocentric distance & apparent angular diameter for accurate FOV scaling
  const moonGeometry = useMemo(() => {
    const KM_PER_AU = 149597870.7;
    const MOON_RADIUS_KM = 1737.4;
    const moon = getSolarSystemBodies(observer.timestampMs).find((b) => b.id === 'Moon');
    const distKm =
      moon && typeof moon.distAu === 'number' && Number.isFinite(moon.distAu) && moon.distAu > 0
        ? moon.distAu * KM_PER_AU
        : 384400;
    const angularDiamDeg = 2 * Math.atan(MOON_RADIUS_KM / distKm) * (180 / Math.PI);
    return { distanceKm: Math.round(distKm), angularDiamDeg };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey]);

  const sensorFovPayload = useMemo(() => {
    const mosaicScaleW =
      optics.sensorMosaicSupported && optics.sensorMosaicScaleW ? optics.sensorMosaicScaleW : 1;
    const mosaicScaleH =
      optics.sensorMosaicSupported && optics.sensorMosaicScaleH ? optics.sensorMosaicScaleH : 1;
    const baseW = Math.max(0.01, Number(optics.sensorWidthDeg) || 1);
    const baseH = Math.max(0.01, Number(optics.sensorHeightDeg) || 0.7);
    const widthDeg = baseW * mosaicScaleW;
    const heightDeg = baseH * mosaicScaleH;
    const label =
      (sensorEquipmentLabel && sensorEquipmentLabel.trim()) ||
      (optics.sensorEquipmentLabel && optics.sensorEquipmentLabel.trim()) ||
      `FOV ${widthDeg.toFixed(2)}° × ${heightDeg.toFixed(2)}°`;

    return {
      type: 'NOX_LUNAR_SET_SENSOR_FOV',
      activeOnChart: Boolean(optics.showSensorBox),
      widthDeg,
      heightDeg,
      baseWidthDeg: baseW,
      baseHeightDeg: baseH,
      mosaicScaleW,
      mosaicScaleH,
      rotationDeg: Number(optics.sensorRotationDeg) || 0,
      color: optics.sensorBoxColor || '#38bdf8',
      label,
      moonDistanceKm: moonGeometry.distanceKm,
      moonAngularDiamDeg: moonGeometry.angularDiamDeg,
    };
  }, [
    optics.showSensorBox,
    optics.sensorWidthDeg,
    optics.sensorHeightDeg,
    optics.sensorRotationDeg,
    optics.sensorBoxColor,
    optics.sensorEquipmentLabel,
    optics.sensorMosaicSupported,
    optics.sensorMosaicScaleW,
    optics.sensorMosaicScaleH,
    sensorEquipmentLabel,
    moonGeometry,
  ]);

  const equipmentCatalogPayload = useMemo(() => {
    const allowedCats = new Set(['telescope', 'eyepiece', 'camera', 'barlow']);
    const lockerItems = (equipmentLocker?.items ?? [])
      .filter((it) => allowedCats.has(it.category))
      .map((it) => ({
        id: it.id,
        category: it.category,
        name: it.name,
        apertureMm: it.apertureMm,
        focalLengthMm: it.focalLengthMm,
        opticalType: it.opticalType,
        afovDeg: it.afovDeg,
        factor: it.factor,
        sensorWidthMm: it.sensorWidthMm,
        sensorHeightMm: it.sensorHeightMm,
        pixelSizeUm: it.pixelSizeUm,
        isSmartTelescope: it.isSmartTelescope,
        supportsSensorRotation: it.supportsSensorRotation,
        supportsMosaic: it.supportsMosaic,
        mosaicMaxScale: it.mosaicMaxScale,
      }));
    const presets = EQUIPMENT_PRESETS.filter((p) => allowedCats.has(p.category)).map((p) => ({
      id: p.id,
      category: p.category,
      brand: p.brand,
      name: p.name,
      apertureMm: p.apertureMm,
      focalLengthMm: p.focalLengthMm,
      opticalType: p.opticalType,
      afovDeg: p.afovDeg,
      factor: p.factor,
      sensorWidthMm: p.sensorWidthMm,
      sensorHeightMm: p.sensorHeightMm,
      pixelSizeUm: p.pixelSizeUm,
      isSmartTelescope: p.isSmartTelescope,
      supportsSensorRotation: p.supportsSensorRotation,
      supportsMosaic: p.supportsMosaic,
      mosaicMaxScale: p.mosaicMaxScale,
    }));
    return {
      type: 'NOX_LUNAR_SET_EQUIPMENT',
      lockerItems,
      activeIds: equipmentLocker?.activeIds ?? {},
      sensorActiveIds: equipmentLocker?.sensorActiveIds ?? {},
      presets,
    };
  }, [equipmentLocker]);

  useEffect(() => {
    detachTranslatorRef.current?.();
    detachTranslatorRef.current = null;
    if (!mode) return;
    setLoading(true);
    return () => {
      detachTranslatorRef.current?.();
      detachTranslatorRef.current = null;
    };
  }, [mode]);

  const postLunarBundleToIframe = () => {
    void fetchLunarBundleOnce().then((bundle) => {
      if (!bundle) return;
      try {
        iframeRef.current?.contentWindow?.postMessage(
          {
            type: 'NOX_LUNAR_SET_DATASET',
            moonFeatures: bundle.moonFeatures,
            curatedAtlas: bundle.curatedAtlas,
            vmaElgerKo: bundle.vmaElgerKo,
          },
          '*'
        );
      } catch {
        // Ignore postMessage failure
      }
    });
  };

  const latestSyncRef = useRef({
    observer,
    todayFilterChecked,
    sensorFovPayload,
    equipmentCatalogPayload,
    onRequestPrint,
  });
  latestSyncRef.current = {
    observer,
    todayFilterChecked,
    sensorFovPayload,
    equipmentCatalogPayload,
    onRequestPrint,
  };

  // Listen to sync messages from luna100.html / lunarexplorer.html iframes
  useEffect(() => {
    if (!mode) return;
    if (mode === 'lunarexplorer') {
      void fetchLunarBundleOnce();
    }
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      const latest = latestSyncRef.current;
      if (data.type === 'NOX_LUNAR_MOON_INFO' && typeof data.todayFilterChecked === 'boolean') {
        setTodayFilterChecked((prev) =>
          prev === data.todayFilterChecked ? prev : data.todayFilterChecked
        );
      } else if (data.type === 'NOX_LUNAR_REQUEST_PRINT') {
        latest.onRequestPrint?.('as-is');
      } else if (data.type === 'NOX_LUNAR_PRINT_RESULT' && typeof data.requestId === 'string') {
        const resolver = pendingPrintResolversRef.current.get(data.requestId);
        if (resolver) {
          pendingPrintResolversRef.current.delete(data.requestId);
          setPrinting(false);
          if (typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
            resolver({
              dataUrl: data.dataUrl,
              title: typeof data.title === 'string' ? data.title : '달 화각 인쇄',
              mode: data.mode === 'inverted' ? 'inverted' : 'as-is',
              filenameBase: typeof data.filenameBase === 'string' ? data.filenameBase : 'noxchart-lunar',
              sensorFovAvailable: Boolean(data.sensorFovAvailable),
              sensorFovOnly: Boolean(data.sensorFovOnly),
            });
          } else {
            resolver(null);
          }
        }
      } else if (data.type === 'NOX_LUNAR_EXPLORER_READY' && mode === 'lunarexplorer') {
        try {
          iframeRef.current?.contentWindow?.postMessage(
            {
              type: 'NOX_LUNAR_SET_OBSERVER',
              lat: latest.observer.lat,
              lon: latest.observer.lon,
              timestampMs: latest.observer.timestampMs,
            },
            '*'
          );
          iframeRef.current?.contentWindow?.postMessage(
            { type: 'NOX_LUNAR_SET_TODAY_FILTER', checked: latest.todayFilterChecked },
            '*'
          );
          iframeRef.current?.contentWindow?.postMessage(latest.sensorFovPayload, '*');
          iframeRef.current?.contentWindow?.postMessage(latest.equipmentCatalogPayload, '*');
        } catch {
          // Ignore postMessage failure
        }
        postLunarBundleToIframe();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [mode]);

  useImperativeHandle(
    ref,
    () => ({
      capturePrint: (
        printMode: 'as-is' | 'inverted' = 'as-is',
        options?: { sensorFovOnly?: boolean }
      ) =>
        new Promise<LunarPrintResult | null>((resolve) => {
          const win = iframeRef.current?.contentWindow;
          if (!mode || !win) {
            resolve(null);
            return;
          }
          const requestId = `lprint_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          setPrinting(true);
          const timeoutId = window.setTimeout(() => {
            if (pendingPrintResolversRef.current.has(requestId)) {
              pendingPrintResolversRef.current.delete(requestId);
              setPrinting(false);
              resolve(null);
            }
          }, 5000);
          pendingPrintResolversRef.current.set(requestId, (result) => {
            window.clearTimeout(timeoutId);
            resolve(result);
          });
          try {
            win.postMessage(
              {
                type: 'NOX_LUNAR_CAPTURE_PRINT',
                requestId,
                mode: printMode,
                sensorFovOnly: Boolean(options?.sensorFovOnly),
                meta: {
                  observerName: observer.name || '',
                  dateStr: moonBanner.dateStr,
                  riseStr: moonBanner.riseStr,
                  setStr: moonBanner.setStr,
                  ageStr: moonBanner.ageStr,
                  moonIcon: moonBanner.icon,
                },
              },
              '*'
            );
          } catch {
            window.clearTimeout(timeoutId);
            pendingPrintResolversRef.current.delete(requestId);
            setPrinting(false);
            resolve(null);
          }
        }),
    }),
    [mode, observer.name, moonBanner]
  );

  // Push NoxChart observer date/location into active lunar iframe when it changes
  useEffect(() => {
    if (!mode || loading) return;
    try {
      iframeRef.current?.contentWindow?.postMessage(
        {
          type: 'NOX_LUNAR_SET_OBSERVER',
          lat: observer.lat,
          lon: observer.lon,
          timestampMs: observer.timestampMs,
        },
        '*'
      );
    } catch {
      // Ignore postMessage failure
    }
  }, [mode, loading, dayKey, observer.lat, observer.lon, observer.timestampMs]);

  // Push NoxChart camera sensor FOV config into lunarexplorer iframe when it changes
  useEffect(() => {
    if (mode !== 'lunarexplorer' || loading) return;
    try {
      iframeRef.current?.contentWindow?.postMessage(sensorFovPayload, '*');
    } catch {
      // Ignore postMessage failure
    }
  }, [mode, loading, sensorFovPayload]);

  // Push NoxChart equipment locker & presets into lunarexplorer iframe when it changes
  useEffect(() => {
    if (mode !== 'lunarexplorer' || loading) return;
    try {
      iframeRef.current?.contentWindow?.postMessage(equipmentCatalogPayload, '*');
    } catch {
      // Ignore postMessage failure
    }
  }, [mode, loading, equipmentCatalogPayload]);

  useEffect(() => {
    if (!mode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && onRequestPrint) {
        e.preventDefault();
        e.stopPropagation();
        onRequestPrint('as-is');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onClose, onRequestPrint]);

  if (!mode) return null;

  const isLuna100 = mode === 'luna100';
  const baseUrl = import.meta.env.BASE_URL.replace(/\/?$/, '/');
  const iframeSrc = isLuna100
    ? `${baseUrl}lunar/luna100.html?v=20261206v5`
    : `${baseUrl}lunar/lunarexplorer.html?v=20261207v1`;
  const title = isLuna100 ? '루나 100 챌린지 (Lunar 100 Challenge)' : '달 지형 탐색 (Lunar Explorer)';

  const handleToggleTodayFilter = (checked: boolean) => {
    setTodayFilterChecked(checked);
    try {
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'NOX_LUNAR_SET_TODAY_FILTER', checked },
        '*'
      );
    } catch {
      // Ignore
    }
  };

  return (
    <div
      className="no-print absolute inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/50 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex flex-col rounded-xl border shadow-2xl overflow-hidden bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)] transition-[width,height] duration-150 ${
          expanded
            ? 'w-full h-full'
            : 'w-[min(1160px,95%)] h-[min(790px,91%)]'
        }`}
      >
        {/* Main Modal Header: Left Title | Center Moon Date/Rise-Set/Age Pill | Right Mode Tabs & Controls */}
        <div
          className={`px-3 py-2 border-b grid grid-cols-[1fr_auto] md:grid-cols-[1fr_auto_1fr] items-center gap-2 shrink-0 bg-[var(--ui-bg-surface)] ${ui.divider}`}
        >
          {/* Left: Title */}
          <div className="flex items-center gap-2 min-w-0">
            <Moon className={`w-4 h-4 shrink-0 ${ui.accentText}`} />
            <span className="text-xs sm:text-sm font-bold tracking-tight truncate">
              {title}
            </span>
          </div>

          {/* Center: Moon Date · Rise/Set · Phase & Age (+ Today Filter Checkbox) */}
          <div className="hidden md:flex items-center justify-center">
            <label
              className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[11.5px] font-bold transition-colors select-none cursor-pointer ${
                theme === 'white'
                  ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200/80'
                  : theme === 'red'
                  ? 'bg-[#1a0505] border-[#4a1212] text-[#ff9b9b] hover:bg-[#280808]'
                  : 'bg-[#1c2638] border-[#334155] text-slate-200 hover:bg-[#243148]'
              }`}
              title={
                isLuna100
                  ? '오늘 월령으로 관측 가능한 루나 100 대상만 보기 (명암경계선 표시)'
                  : '오늘 월령으로 관측 가능한 달 지형만 보기 (명암경계선 표시)'
              }
            >
              <span className="font-mono tracking-tight whitespace-nowrap">
                {moonBanner.dateStr}
              </span>
              <span className="opacity-35">|</span>
              <span className="font-mono tracking-tight whitespace-nowrap flex items-center gap-1">
                <span className={theme === 'red' ? 'text-[#ff7070]' : 'text-amber-400'}>▲</span>
                <span>{moonBanner.riseStr}</span>
                <span className={theme === 'red' ? 'text-[#ff5252] ml-0.5' : 'text-sky-400 ml-0.5'}>▼</span>
                <span>{moonBanner.setStr}</span>
              </span>
              <span className="opacity-35">|</span>
              <span className="flex items-center gap-1 whitespace-nowrap">
                <span className="text-[13px] leading-none">{moonBanner.icon}</span>
                <span className={theme === 'white' ? 'text-amber-700 font-extrabold' : theme === 'red' ? 'text-[#ffb3b3] font-extrabold' : 'text-amber-300 font-extrabold'}>
                  {moonBanner.ageStr}
                </span>
              </span>
              <input
                type="checkbox"
                checked={todayFilterChecked}
                onChange={(e) => handleToggleTodayFilter(e.target.checked)}
                aria-label="오늘 관측 가능한 대상만 필터링"
                className="w-3.5 h-3.5 ml-0.5 accent-amber-500 cursor-pointer rounded-sm"
              />
            </label>
          </div>

          {/* Right: Mode Switcher & Window Actions */}
          <div className="flex items-center justify-end gap-1.5 shrink-0">
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-lg border bg-[var(--ui-bg-main)] border-[var(--ui-border)]"
              role="tablist"
              aria-label="달 도구 전환"
            >
              <button
                type="button"
                role="tab"
                aria-selected={isLuna100}
                onClick={() => onChangeMode('luna100')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  isLuna100
                    ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                    : 'text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]'
                }`}
              >
                <Trophy className="w-3 h-3 shrink-0" />
                <span>루나 100 챌린지</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={!isLuna100}
                onClick={() => onChangeMode('lunarexplorer')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  !isLuna100
                    ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                    : 'text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-bg-hover)]'
                }`}
              >
                <MapIcon className="w-3 h-3 shrink-0" />
                <span>달 지형 탐색</span>
              </button>
            </div>

            {onRequestPrint && (
              <button
                type="button"
                disabled={loading || printing}
                onClick={() => onRequestPrint('as-is')}
                title="현재 달 화각 인쇄 (A4 가로)"
                aria-label="달 화각 인쇄"
                className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
              >
                {printing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Printer className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? '기본 크기로 축소' : '성도 영역 전체로 확대'}
              aria-label={expanded ? '창 축소' : '창 확대'}
              className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${ui.buttonIdle}`}
            >
              {expanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>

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
        </div>

        {/* Embedded Lunar App Frame */}
        <div className="relative flex-1 min-h-0 bg-black">
          {loading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-slate-200 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
              <span>{isLuna100 ? '루나 100 챌린지 불러오는 중...' : '달 지형 지도 불러오는 중...'}</span>
            </div>
          )}
          <iframe
            ref={iframeRef}
            key={mode}
            src={iframeSrc}
            title={title}
            onLoad={() => {
              setLoading(false);
              detachTranslatorRef.current?.();
              detachTranslatorRef.current = null;
              try {
                const docBody = iframeRef.current?.contentDocument?.body;
                if (docBody) {
                  detachTranslatorRef.current = attachExternalTranslationRoot(docBody);
                }
                iframeRef.current?.contentWindow?.postMessage(
                  {
                    type: 'NOX_LUNAR_SET_OBSERVER',
                    lat: observer.lat,
                    lon: observer.lon,
                    timestampMs: observer.timestampMs,
                  },
                  '*'
                );
                if (todayFilterChecked) {
                  iframeRef.current?.contentWindow?.postMessage(
                    { type: 'NOX_LUNAR_SET_TODAY_FILTER', checked: true },
                    '*'
                  );
                }
                if (!isLuna100) {
                  iframeRef.current?.contentWindow?.postMessage(sensorFovPayload, '*');
                  iframeRef.current?.contentWindow?.postMessage(equipmentCatalogPayload, '*');
                  postLunarBundleToIframe();
                }
              } catch {
                // Ignore if cross-origin
              }
            }}
            className="w-full h-full border-0 block"
            allow="fullscreen"
          />
        </div>
      </div>
    </div>
  );
});

LunarToolModal.displayName = 'LunarToolModal';
