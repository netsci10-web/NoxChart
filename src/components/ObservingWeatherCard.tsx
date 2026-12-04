import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudMoon,
  CloudRain,
  Droplets,
  ExternalLink,
  Loader2,
  MoonStar,
  RefreshCw,
} from 'lucide-react';
import { ObserverConfig, ThemeMode } from '../types/astronomy';
import { getUiTheme } from '../utils/themeClasses';

export type WeatherConditionKey = 'clear' | 'partly_cloudy' | 'cloudy' | 'rain' | 'fog';
export type ObservingGrade = '최적' | '양호' | '보통' | '불량';

export interface ObservingWeatherData {
  locationName: string;
  cloudCoverPct: number | null;
  humidityPct: number | null;
  tempC: number | null;
  condition: WeatherConditionKey;
  grade: ObservingGrade;
  summary: string;
  updatedAt: number;
  sources: { title: string; uri: string }[];
}

interface ObservingWeatherCardProps {
  observer: ObserverConfig;
  siteName?: string;
  theme: ThemeMode;
}

const CLIENT_WEATHER_CACHE = new Map<string, ObservingWeatherData>();
const CLIENT_CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes

function getCoordCacheKey(lat: number, lon: number): string {
  return `${(Math.round(lat * 20) / 20).toFixed(2)}_${(Math.round(lon * 20) / 20).toFixed(2)}`;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

async function fetchDirectOpenMeteo(
  lat: number,
  lon: number,
  siteName: string | undefined,
  signal: AbortSignal
): Promise<ObservingWeatherData> {
  const url =
    'https://api.open-meteo.com/v1/forecast?' +
    new URLSearchParams({
      latitude: lat.toFixed(4),
      longitude: lon.toFixed(4),
      hourly: 'temperature_2m,relative_humidity_2m,cloud_cover,precipitation_probability,weather_code',
      forecast_days: '2',
      timezone: 'auto',
    }).toString();

  const res = await fetch(url, { method: 'GET', signal, headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error('공개 기상 API(Open-Meteo) 응답을 불러오지 못했습니다.');
  }
  const payload = (await res.json()) as {
    utc_offset_seconds?: number;
    timezone?: string;
    hourly?: {
      time?: string[];
      temperature_2m?: (number | null)[];
      relative_humidity_2m?: (number | null)[];
      cloud_cover?: (number | null)[];
      precipitation_probability?: (number | null)[];
      weather_code?: (number | null)[];
    };
  };
  const times = payload.hourly?.time ?? [];
  if (times.length === 0) {
    throw new Error('기상 예보 데이터가 비어 있습니다.');
  }

  const utcOffsetSec = Number.isFinite(Number(payload.utc_offset_seconds))
    ? Number(payload.utc_offset_seconds)
    : 0;
  const localNow = new Date(Date.now() + utcOffsetSec * 1000);
  const todayStr = localNow.toISOString().slice(0, 10);
  const localHour = localNow.getUTCHours();
  const tomorrowStr = new Date(localNow.getTime() + 86400_000).toISOString().slice(0, 10);
  const isLateNightNow = localHour >= 0 && localHour < 5;
  const windowLabel = isLateNightNow
    ? `${String(localHour).padStart(2, '0')}:00~05:00`
    : '20:00~04:00';

  const selected: number[] = [];
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (!t || t.length < 13) continue;
    const dStr = t.slice(0, 10);
    const h = Number(t.slice(11, 13));
    if (!Number.isInteger(h)) continue;
    if (isLateNightNow) {
      if (dStr === todayStr && h >= localHour && h <= 5) selected.push(i);
    } else if (
      (dStr === todayStr && h >= 20 && h <= 23) ||
      (dStr === tomorrowStr && h >= 0 && h <= 4)
    ) {
      selected.push(i);
    }
  }
  const idxs = selected.length > 0 ? selected : [0, 1, 2, 3].filter((i) => i < times.length);
  const avg = (arr?: (number | null)[]) => {
    if (!arr) return null;
    let sum = 0;
    let cnt = 0;
    for (const i of idxs) {
      const v = arr[i];
      if (typeof v === 'number' && Number.isFinite(v)) {
        sum += v;
        cnt++;
      }
    }
    return cnt > 0 ? sum / cnt : null;
  };
  const maxVal = (arr?: (number | null)[]) => {
    if (!arr) return null;
    let m: number | null = null;
    for (const i of idxs) {
      const v = arr[i];
      if (typeof v === 'number' && Number.isFinite(v)) {
        m = m === null ? v : Math.max(m, v);
      }
    }
    return m;
  };

  const cAvg = avg(payload.hourly?.cloud_cover);
  const hAvg = avg(payload.hourly?.relative_humidity_2m);
  const tAvg = avg(payload.hourly?.temperature_2m);
  const pMax = maxVal(payload.hourly?.precipitation_probability);

  const cloudCoverPct = cAvg !== null ? Math.max(0, Math.min(100, Math.round(cAvg))) : null;
  const humidityPct = hAvg !== null ? Math.max(0, Math.min(100, Math.round(hAvg))) : null;
  const tempC = tAvg !== null ? Math.round(tAvg * 10) / 10 : null;
  const precipProbPct = pMax !== null ? Math.max(0, Math.min(100, Math.round(pMax))) : null;

  let hasRain = (precipProbPct ?? 0) >= 55;
  let hasFog = false;
  const codes = payload.hourly?.weather_code ?? [];
  for (const i of idxs) {
    const code = codes[i];
    if (typeof code !== 'number') continue;
    if (code >= 51) hasRain = true;
    if (code === 45 || code === 48) hasFog = true;
  }

  let condition: WeatherConditionKey;
  let grade: ObservingGrade;
  let summary: string;

  if (hasRain) {
    condition = 'rain';
    grade = '불량';
    summary =
      precipProbPct !== null
        ? `오늘 밤(${windowLabel}) 강수 예보(최대 ${precipProbPct}%)로 야간 관측이 어렵습니다.`
        : `오늘 밤(${windowLabel}) 비 또는 눈 예보로 야간 관측이 어렵습니다.`;
  } else if (hasFog) {
    condition = 'fog';
    grade = '불량';
    summary = `오늘 밤(${windowLabel}) 안개·박무가 예상되어 시야 확보가 어렵습니다.`;
  } else if (cloudCoverPct !== null && cloudCoverPct <= 20) {
    condition = 'clear';
    grade = (humidityPct ?? 0) >= 88 ? '양호' : '최적';
    summary =
      (humidityPct ?? 0) >= 85
        ? `오늘 밤(${windowLabel}) 맑고 관측에 좋으나 습도가 높아 결로에 유의하세요.`
        : `오늘 밤(${windowLabel}) 구름이 거의 없어 천체 관측에 매우 좋은 하늘입니다.`;
  } else if (cloudCoverPct !== null && cloudCoverPct <= 45) {
    condition = 'partly_cloudy';
    grade = '양호';
    summary =
      (humidityPct ?? 0) >= 85
        ? `오늘 밤(${windowLabel}) 구름이 약간 있으나 관측 가능합니다 (결로 주의).`
        : `오늘 밤(${windowLabel}) 구름이 다소 지나가나 대체로 관측 가능합니다.`;
  } else if (cloudCoverPct !== null && cloudCoverPct <= 75) {
    condition = 'cloudy';
    grade = '보통';
    summary = `오늘 밤(${windowLabel}) 구름이 많아 간헐적으로 관측할 수 있습니다.`;
  } else {
    condition = 'cloudy';
    grade = '불량';
    summary = `오늘 밤(${windowLabel}) 구름이 짙어 천체 관측이 어렵습니다.`;
  }

  const tzLabel =
    typeof payload.timezone === 'string' && payload.timezone.includes('/')
      ? payload.timezone.split('/').pop()?.replace(/_/g, ' ') || ''
      : '';

  return {
    locationName:
      siteName?.trim() ||
      (tzLabel
        ? `${tzLabel} (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`
        : `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`),
    cloudCoverPct,
    humidityPct,
    tempC,
    condition,
    grade,
    summary,
    updatedAt: Date.now(),
    sources: [{ title: 'Open-Meteo 기상 예보', uri: 'https://open-meteo.com/' }],
  };
}

export const ObservingWeatherCard: React.FC<ObservingWeatherCardProps> = ({
  observer,
  siteName,
  theme,
}) => {
  const ui = getUiTheme(theme);
  const coordKey = getCoordCacheKey(observer.lat, observer.lon);

  const [weather, setWeather] = useState<ObservingWeatherData | null>(() => {
    const cached = CLIENT_WEATHER_CACHE.get(coordKey);
    if (cached && Date.now() - cached.updatedAt < CLIENT_CACHE_TTL_MS) {
      return cached;
    }
    return null;
  });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchWeather = useCallback(
    async (force = false) => {
      const key = getCoordCacheKey(observer.lat, observer.lon);
      if (!force) {
        const cached = CLIENT_WEATHER_CACHE.get(key);
        if (cached && Date.now() - cached.updatedAt < CLIENT_CACHE_TTL_MS) {
          setWeather(cached);
          setErrorMsg(null);
          return;
        }
      }

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setLoading(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams({
          lat: observer.lat.toFixed(4),
          lon: observer.lon.toFixed(4),
        });
        if (siteName?.trim()) {
          params.set('siteName', siteName.trim().slice(0, 60));
        }
        if (force) {
          params.set('force', '1');
        }
        let normalized: ObservingWeatherData;
        const res = await fetch(`/api/observing-weather?${params.toString()}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: ctrl.signal,
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const payload = (await res.json()) as Partial<ObservingWeatherData> & { error?: string };
          if (!payload.summary) {
            throw new Error(payload.error || '오늘 밤 관측 날씨 정보를 불러오지 못했습니다.');
          }
          normalized = {
            locationName:
              payload.locationName ||
              siteName ||
              `${observer.lat.toFixed(2)}°, ${observer.lon.toFixed(2)}°`,
            cloudCoverPct:
              typeof payload.cloudCoverPct === 'number' && Number.isFinite(payload.cloudCoverPct)
                ? Math.max(0, Math.min(100, Math.round(payload.cloudCoverPct)))
                : null,
            humidityPct:
              typeof payload.humidityPct === 'number' && Number.isFinite(payload.humidityPct)
                ? Math.max(0, Math.min(100, Math.round(payload.humidityPct)))
                : null,
            tempC:
              typeof payload.tempC === 'number' && Number.isFinite(payload.tempC)
                ? Math.round(payload.tempC * 10) / 10
                : null,
            condition: payload.condition || 'partly_cloudy',
            grade: payload.grade || '보통',
            summary: payload.summary,
            updatedAt: payload.updatedAt || Date.now(),
            sources: Array.isArray(payload.sources)
              ? payload.sources
                  .filter((s) => s && typeof s.uri === 'string' && isSafeHttpUrl(s.uri))
                  .slice(0, 3)
              : [],
          };
        } else {
          // Direct Open-Meteo CORS fallback for static deployments (e.g., GitHub Pages)
          normalized = await fetchDirectOpenMeteo(observer.lat, observer.lon, siteName, ctrl.signal);
        }
        CLIENT_WEATHER_CACHE.set(key, normalized);
        if (!ctrl.signal.aborted) {
          setWeather(normalized);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setErrorMsg(
          err instanceof Error ? err.message : '관측 날씨 정보를 가져오지 못했습니다.'
        );
      } finally {
        if (abortRef.current === ctrl) {
          abortRef.current = null;
          setLoading(false);
        }
      }
    },
    [observer.lat, observer.lon, siteName]
  );

  useEffect(() => {
    void fetchWeather(false);
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [coordKey, fetchWeather]);

  const renderWeatherIcon = (cond: WeatherConditionKey) => {
    const iconCls =
      theme === 'red'
        ? 'w-5 h-5 text-red-400 shrink-0'
        : cond === 'clear'
        ? theme === 'white'
          ? 'w-5 h-5 text-amber-600 shrink-0'
          : 'w-5 h-5 text-amber-300 shrink-0'
        : cond === 'partly_cloudy'
        ? theme === 'white'
          ? 'w-5 h-5 text-sky-600 shrink-0'
          : 'w-5 h-5 text-sky-300 shrink-0'
        : cond === 'rain'
        ? theme === 'white'
          ? 'w-5 h-5 text-blue-600 shrink-0'
          : 'w-5 h-5 text-blue-400 shrink-0'
        : theme === 'white'
        ? 'w-5 h-5 text-slate-500 shrink-0'
        : 'w-5 h-5 text-slate-400 shrink-0';

    switch (cond) {
      case 'clear':
        return <MoonStar className={iconCls} />;
      case 'partly_cloudy':
        return <CloudMoon className={iconCls} />;
      case 'rain':
        return <CloudRain className={iconCls} />;
      case 'fog':
        return <CloudFog className={iconCls} />;
      case 'cloudy':
      default:
        return <Cloud className={iconCls} />;
    }
  };

  const getGradeClass = (grade: ObservingGrade) => {
    if (theme === 'red') {
      return grade === '최적' || grade === '양호'
        ? 'border-red-500/70 bg-red-950/80 text-red-200'
        : 'border-red-800/70 bg-red-950/40 text-red-400';
    }
    if (theme === 'white') {
      if (grade === '최적') return 'border-emerald-300 bg-emerald-50 text-emerald-700';
      if (grade === '양호') return 'border-sky-300 bg-sky-50 text-sky-700';
      if (grade === '보통') return 'border-amber-300 bg-amber-50 text-amber-700';
      return 'border-rose-300 bg-rose-50 text-rose-700';
    }
    if (grade === '최적') return 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300';
    if (grade === '양호') return 'border-cyan-500/50 bg-cyan-950/50 text-cyan-300';
    if (grade === '보통') return 'border-amber-500/50 bg-amber-950/50 text-amber-300';
    return 'border-rose-500/50 bg-rose-950/50 text-rose-300';
  };

  const cardSurface =
    theme === 'white'
      ? 'bg-[#FAF8F4] border-[#C7C0B2]'
      : theme === 'red'
      ? 'bg-[#1A0506] border-[#5B161B]'
      : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)]';

  return (
    <div
      className={`border px-2 py-1.5 space-y-1 ${cardSurface}`}
      style={{ borderRadius: '6px' }}
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {loading && !weather ? (
            <Loader2 className={`w-4 h-4 animate-spin shrink-0 ${ui.accentText}`} />
          ) : (
            renderWeatherIcon(weather?.condition ?? 'partly_cloudy')
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1 min-w-0">
              <span className={`text-[10.5px] font-semibold truncate ${ui.textPrimary}`}>
                오늘 밤 관측 날씨
              </span>
              {weather && (
                <span
                  className={`px-1 py-0.5 border text-[9px] font-semibold leading-none shrink-0 ${getGradeClass(
                    weather.grade
                  )}`}
                  style={{ borderRadius: '3px' }}
                >
                  {weather.grade}
                </span>
              )}
            </div>
            <div className={`text-[9px] truncate ${ui.textMuted}`}>
              {weather?.locationName || siteName || `${observer.lat.toFixed(2)}°, ${observer.lon.toFixed(2)}°`}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchWeather(true)}
          disabled={loading}
          title="오늘 밤 관측 날씨 새로고침 (Open-Meteo)"
          aria-label="오늘 밤 관측 날씨 새로고침"
          className={`p-1 border transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {weather ? (
        <>
          <div className={`flex items-center gap-2.5 text-[10px] font-mono tabular-nums ${ui.textSecondary}`}>
            <span className="inline-flex items-center gap-1">
              <Cloud className="w-3 h-3 opacity-80 shrink-0" />
              <span>
                구름량{' '}
                <strong className={ui.textPrimary}>
                  {weather.cloudCoverPct !== null ? `${weather.cloudCoverPct}%` : '—'}
                </strong>
              </span>
            </span>
            <span className="inline-flex items-center gap-1">
              <Droplets className="w-3 h-3 opacity-80 shrink-0" />
              <span>
                습도{' '}
                <strong className={ui.textPrimary}>
                  {weather.humidityPct !== null ? `${weather.humidityPct}%` : '—'}
                </strong>
              </span>
            </span>
            {weather.tempC !== null && (
              <span className="ml-auto text-[9.5px] opacity-85">{weather.tempC}°C</span>
            )}
          </div>
          <p className={`text-[9.5px] leading-snug break-keep ${ui.textMuted}`}>
            {weather.summary}
          </p>
          {weather.sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5">
              {weather.sources.slice(0, 2).map((src, i) => (
                <a
                  key={`${src.uri}-${i}`}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-0.5 text-[8.5px] underline-offset-2 hover:underline max-w-[125px] truncate ${ui.textMuted}`}
                  title={src.title || src.uri}
                >
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">{src.title || '기상 출처'}</span>
                </a>
              ))}
            </div>
          )}
        </>
      ) : loading ? (
        <div className={`text-[9.5px] ${ui.textMuted}`}>
          현재 관측지({observer.lat.toFixed(2)}°, {observer.lon.toFixed(2)}°)의 오늘 밤 구름량·습도 예보를 불러오는 중입니다...
        </div>
      ) : errorMsg ? (
        <div className="flex items-center justify-between gap-1.5">
          <span
            className={`text-[9.5px] leading-snug break-keep ${
              theme === 'white' ? 'text-red-600' : 'text-red-400'
            }`}
          >
            {errorMsg}
          </span>
          <button
            type="button"
            onClick={() => void fetchWeather(true)}
            className={`px-1.5 py-0.5 border text-[9px] shrink-0 cursor-pointer ${ui.buttonIdle}`}
            style={{ borderRadius: '3px' }}
          >
            재시도
          </button>
        </div>
      ) : null}
    </div>
  );
};
