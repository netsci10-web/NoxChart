import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Expand,
  Globe2,
  Loader2,
  RefreshCw,
  Sun,
  Wind,
  X,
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
 * Orthographic projection of heliographic (lat, lon) onto the NASA SDO 512/1024 disk frame.
 * SDO disk center is (50%, 50%) and solar photosphere radius is ~42.5% of image width.
 */
function projectHeliographicToDiskPercent(
  latDeg: number,
  lonDeg: number
): { xPct: number; yPct: number } | null {
  if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg)) return null;
  if (Math.abs(lonDeg) > 88 || Math.abs(latDeg) > 85) return null;
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const diskRadiusPct = 42.5;
  const xPct = 50 + diskRadiusPct * Math.cos(lat) * Math.sin(lon);
  const yPct = 50 - diskRadiusPct * Math.sin(lat);
  return { xPct, yPct };
}

interface SolarWeatherPanelProps {
  theme: ThemeMode;
  compact?: boolean;
  onExpandModal?: (initialTab: SolarWeatherTab) => void;
  initialTab?: SolarWeatherTab;
}

export const SolarWeatherPanel: React.FC<SolarWeatherPanelProps> = ({
  theme,
  compact = false,
  onExpandModal,
  initialTab = 'sun',
}) => {
  const ui = getUiTheme(theme);
  const [activeTab, setActiveTab] = useState<SolarWeatherTab>(initialTab);
  const [diskFilter, setDiskFilter] = useState<SolarDiskFilter>('hmiic');
  const [auroraHemi, setAuroraHemi] = useState<'north' | 'south'>('north');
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

  const handleRefreshAll = () => {
    setCacheBust(Date.now());
    setUseProxyImg({});
    void fetchSummary(true);
  };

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
    return summary.regions
      .map((reg) => {
        if (reg.latitude === null || reg.longitude === null) return null;
        const pos = projectHeliographicToDiskPercent(reg.latitude, reg.longitude);
        if (!pos) return null;
        return { reg, ...pos };
      })
      .filter((x): x is { reg: SolarRegionInfo; xPct: number; yPct: number } => x !== null);
  }, [summary]);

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

            {/* Live Solar Disk + SVG AR Marker Overlay */}
            <div
              className={`relative w-full aspect-square rounded-lg overflow-hidden border bg-black ${ui.border} ${
                compact ? 'max-h-[260px]' : 'max-h-[540px] mx-auto'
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

              {/* Vector Active Region (AR) Overlay */}
              {showArOverlay && !imgError && arMarkers.length > 0 && (
                <svg
                  viewBox="0 0 100 100"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  aria-label="태양 활동영역 AR 위치 오버레이"
                >
                  {arMarkers.map(({ reg, xPct, yPct }) => {
                    const isFocused = selectedAr === reg.region;
                    const hasHighFlare = (reg.mFlareProb ?? 0) >= 25 || (reg.xFlareProb ?? 0) >= 5;
                    const strokeColor = isFocused
                      ? '#38BDF8'
                      : hasHighFlare
                      ? '#FB7185'
                      : '#FACC15';
                    const labelY = yPct > 14 ? yPct - 3.2 : yPct + 5.2;
                    return (
                      <g
                        key={reg.region}
                        className="pointer-events-auto cursor-pointer"
                        onClick={() =>
                          setSelectedAr((prev) => (prev === reg.region ? null : reg.region))
                        }
                      >
                        <circle
                          cx={xPct}
                          cy={yPct}
                          r={isFocused ? 3.2 : 2.3}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={isFocused ? 0.7 : 0.5}
                          strokeDasharray={isFocused ? undefined : '1.1 0.7'}
                        />
                        <circle cx={xPct} cy={yPct} r={0.55} fill={strokeColor} />
                        <rect
                          x={xPct - 5.4}
                          y={labelY - 2.3}
                          width={10.8}
                          height={3.6}
                          rx={0.8}
                          fill="rgba(2, 6, 23, 0.78)"
                          stroke={strokeColor}
                          strokeWidth={0.28}
                        />
                        <text
                          x={xPct}
                          y={labelY + 0.3}
                          textAnchor="middle"
                          fontSize={compact ? '2.45' : '2.25'}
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
        <div className={compact ? 'space-y-2' : 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start'}>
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
              className={`relative w-full aspect-square rounded-lg overflow-hidden border bg-black ${ui.border} ${
                compact ? 'max-h-[260px]' : 'max-h-[540px] mx-auto'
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
                NOAA SWPC · 30분 예측
              </div>
            </div>
          </div>

          {/* Live Space Weather Telemetry Cards */}
          <div className="space-y-2">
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
                  <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${kpToneCls}`}>
                    {kpInfo.code} · {kpInfo.label}
                  </span>
                </div>
              </div>

              <div className={`p-2 rounded-lg border space-y-1 ${ui.panelMuted} ${ui.border}`}>
                <div className={`flex items-center gap-1 text-[10px] ${ui.textMuted}`}>
                  <Wind className="w-3 h-3 shrink-0" />
                  <span>태양풍 속도</span>
                </div>
                <div className={`font-mono text-base font-bold tabular-nums ${ui.textPrimary}`}>
                  {summary?.solarWindSpeedKms !== null && summary?.solarWindSpeedKms !== undefined
                    ? `${Math.round(summary.solarWindSpeedKms)} km/s`
                    : '—'}
                </div>
              </div>
            </div>

            <div className={`p-2 rounded-lg border flex items-center justify-between gap-2 text-[10.5px] ${ui.panelMuted} ${ui.border}`}>
              <span className={ui.textMuted}>행성간 자기장 (Bz / Bt)</span>
              <span className="font-mono font-semibold tabular-nums">
                <span
                  className={
                    summary?.bzNt !== null && summary?.bzNt !== undefined && summary.bzNt <= -5
                      ? 'text-rose-400'
                      : ui.textPrimary
                  }
                >
                  Bz {summary?.bzNt !== null && summary?.bzNt !== undefined ? `${summary.bzNt.toFixed(1)} nT` : '—'}
                </span>
                <span className={`mx-1 ${ui.textMuted}`}>/</span>
                <span className={ui.textSecondary}>
                  Bt {summary?.btNt !== null && summary?.btNt !== undefined ? `${summary.btNt.toFixed(1)} nT` : '—'}
                </span>
              </span>
            </div>

            {/* 24h Kp Index Trend Bars */}
            {summary && summary.kpSeries.length > 0 && (
              <div className={`p-2 rounded-lg border space-y-1.5 ${ui.panelMuted} ${ui.border}`}>
                <div className="flex items-center justify-between text-[10px]">
                  <span className={`font-semibold ${ui.textSecondary}`}>최근 24시간 Kp 추이</span>
                  <span className={`font-mono text-[9.5px] ${ui.textMuted}`}>3시간 단위</span>
                </div>
                <div className="h-14 flex items-end gap-1 pt-1">
                  {summary.kpSeries.map((pt, idx) => {
                    const pct = Math.max(8, Math.min(100, (pt.kp / 9) * 100));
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
                        title={`${pt.time} UTC · Kp ${pt.kp.toFixed(1)}`}
                        className="flex-1 h-full flex flex-col justify-end items-center gap-0.5"
                      >
                        <div
                          className={`w-full rounded-t-sm transition-all ${barColor}`}
                          style={{ height: `${pct}%` }}
                        />
                        <span className={`text-[8.5px] font-mono tabular-nums ${ui.textMuted}`}>
                          {Math.round(pt.kp)}
                        </span>
                      </div>
                    );
                  })}
                </div>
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
        className="w-[min(980px,95%)] max-h-[90%] flex flex-col rounded-xl border shadow-2xl overflow-hidden bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)]"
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
