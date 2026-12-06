import React from 'react';
import { ThemeMode } from '../types/astronomy';

export type TelemetryIconKind =
  | 'ra'
  | 'dec'
  | 'altaz'
  | 'mag'
  | 'distance'
  | 'phase'
  | 'axis'
  | 'size'
  | 'sunDist'
  | 'perihelion'
  | 'comet'
  | 'double'
  | 'sep'
  | 'spectral'
  | 'catalog';

export interface TelemetryRowItem {
  key: string;
  icon: TelemetryIconKind;
  label: string;
  value: React.ReactNode;
  valueTitle?: string;
  selectAll?: boolean;
  magValue?: number;
  phasePct?: number;
  bvValue?: number;
}

interface CelestialTelemetryGridProps {
  items: TelemetryRowItem[];
  theme: ThemeMode;
}

function getSpectralFill(bv: number | undefined, isRedTheme: boolean): string {
  if (isRedTheme) return '#DC2626';
  if (bv === undefined) return '#FBBF24';
  if (bv < -0.1) return '#60A5FA';
  if (bv < 0.25) return '#DBEAFE';
  if (bv < 0.55) return '#FEF3C7';
  if (bv < 0.85) return '#FDE047';
  if (bv < 1.35) return '#FB923C';
  return '#F87171';
}

function formatMagBadge(mag: number | undefined): string {
  if (mag === undefined || !Number.isFinite(mag)) return '★';
  const truncated = Math.trunc(mag);
  if (Object.is(truncated, -0) || truncated === 0) return '0';
  return String(truncated);
}

function TelemetryIcon({
  kind,
  theme,
  magValue,
  phasePct,
  bvValue,
}: {
  kind: TelemetryIconKind;
  theme: ThemeMode;
  magValue?: number;
  phasePct?: number;
  bvValue?: number;
}) {
  const isRed = theme === 'red';
  const outline = isRed ? '#7F1D1D' : theme === 'white' ? '#1E293B' : '#0F172A';
  const rimHighlight = isRed ? '#FCA5A5' : theme === 'white' ? 'none' : 'rgba(255,255,255,0.22)';

  switch (kind) {
    case 'ra': {
      // Celestial globe icon (blue ocean + green continents + subtle equator grid)
      const ocean = isRed ? '#7F1D1D' : '#38A8F0';
      const land = isRed ? '#DC2626' : '#63C978';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <circle cx="10" cy="10" r="8.2" fill={ocean} stroke={outline} strokeWidth="1.35" />
          <path
            d="M4.2 7.2c1.2-.8 2.6-.3 3.2.7.5.9-.3 2.1.6 2.9.8.7 1.7.4 1.6 1.7-.1 1.4-1.3 2.6-2.5 2.7-1.6-.6-3.1-2-3.7-3.8-.3-1.5 0-3 .8-4.2z"
            fill={land}
          />
          <path
            d="M11.6 4.2c1.6.3 3.2 1.4 4.1 2.9.6 1.1.3 2.7-.5 3.6-.8.8-2.3.5-2.7-.5-.4-.9.4-2-.4-2.8-.6-.6-1.2-1.9-.5-3.2z"
            fill={land}
          />
          <ellipse
            cx="10"
            cy="10"
            rx="8"
            ry="3.1"
            fill="none"
            stroke={isRed ? '#FCA5A5' : '#0F172A'}
            strokeOpacity={0.22}
            strokeWidth="0.7"
          />
          <circle cx="10" cy="10" r="8.2" fill="none" stroke={outline} strokeWidth="1.35" />
          {rimHighlight !== 'none' && (
            <circle cx="10" cy="10" r="8.9" fill="none" stroke={rimHighlight} strokeWidth="0.6" />
          )}
        </svg>
      );
    }

    case 'dec': {
      // Rose-red compass dial icon for Declination
      const bezel = isRed ? '#B91C1C' : '#E86C7A';
      const dial = isRed ? '#2B0808' : '#FFFDF9';
      const needleN = isRed ? '#FCA5A5' : '#DC2626';
      const needleS = isRed ? '#991B1B' : '#2563EB';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <circle cx="10" cy="10" r="8.2" fill={bezel} stroke={outline} strokeWidth="1.35" />
          <circle cx="10" cy="10" r="5.8" fill={dial} stroke={outline} strokeWidth="0.95" />
          <path d="M10 5.1v1M10 13.9v1M5.1 10h1M13.9 10h1" stroke={outline} strokeWidth="0.85" strokeLinecap="round" opacity={0.55} />
          <polygon points="13.4,6.6 10.9,10.9 9.1,9.1" fill={needleN} />
          <polygon points="6.6,13.4 9.1,9.1 10.9,10.9" fill={needleS} />
          <circle cx="10" cy="10" r="1.05" fill={outline} />
        </svg>
      );
    }

    case 'altaz': {
      // Gold-rimmed compass dial icon for Altitude / Azimuth
      const bezel = isRed ? '#991B1B' : '#F3C766';
      const dial = isRed ? '#2B0808' : '#FFFDF7';
      const needleN = isRed ? '#FCA5A5' : '#DC2626';
      const needleS = isRed ? '#7F1D1D' : '#1D4ED8';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <circle cx="10" cy="10" r="8.2" fill={bezel} stroke={outline} strokeWidth="1.35" />
          <circle cx="10" cy="10" r="5.8" fill={dial} stroke={outline} strokeWidth="0.95" />
          <path d="M10 5.1v1M10 13.9v1M5.1 10h1M13.9 10h1" stroke={outline} strokeWidth="0.85" strokeLinecap="round" opacity={0.5} />
          <polygon points="13.4,6.6 10.9,10.9 9.1,9.1" fill={needleN} />
          <polygon points="6.6,13.4 9.1,9.1 10.9,10.9" fill={needleS} />
          <circle cx="10" cy="10" r="1.05" fill={outline} />
        </svg>
      );
    }

    case 'mag': {
      // Golden magnitude circle showing live integer magnitude inside
      const badgeText = formatMagBadge(magValue);
      const fontSize = badgeText.length >= 3 ? 6.5 : badgeText.length === 2 ? 8.3 : 9.4;
      const fill = isRed ? '#991B1B' : '#F6C644';
      const textFill = isRed ? '#FEE2E2' : '#1E293B';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <circle cx="10" cy="10" r="8.2" fill={fill} stroke={outline} strokeWidth="1.35" />
          <circle cx="7.4" cy="6.6" r="2.1" fill="#FFFFFF" fillOpacity={isRed ? 0.14 : 0.28} />
          <text
            x="10"
            y="10.4"
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={fontSize}
            fontWeight="800"
            fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
            letterSpacing="-0.04em"
            fill={textFill}
          >
            {badgeText}
          </text>
        </svg>
      );
    }

    case 'distance': {
      // Earth globe icon for Earth distance
      const ocean = isRed ? '#681515' : '#40A6F5';
      const land = isRed ? '#EF4444' : '#6ED17F';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <circle cx="10" cy="10" r="8.2" fill={ocean} stroke={outline} strokeWidth="1.35" />
          <path
            d="M4.8 5.8c1.1-.6 2.5-.5 3.4.3.7.7.4 1.9 1.2 2.5.9.7 1.8 1.3 1.4 2.6-.3 1.1-1.3 2.1-2.2 2.9-.7.6-1.5.4-2.1-.3-.8-1-1.4-2.2-1.8-3.6-.3-1.4-.5-3.4.1-4.4z"
            fill={land}
          />
          <path
            d="M12.9 6.6c1.2.4 2.4 1.5 2.8 2.8.4 1.3-.1 3-1 3.9-.6.5-1.5.4-1.8-.4-.4-.9.1-2.1-.4-3-.5-.9-.6-2.8.4-3.3z"
            fill={land}
          />
          <circle cx="10" cy="10" r="8.2" fill="none" stroke={outline} strokeWidth="1.35" />
        </svg>
      );
    }

    case 'phase': {
      // Dynamic lunar/planetary phase disc matching actual illuminated percentage
      const pct = Math.max(0, Math.min(100, phasePct ?? 50));
      const f = pct / 100;
      const r = 7.7;
      const litColor = isRed ? '#F87171' : '#F3DC9B';
      const darkColor = isRed ? '#3B0A0A' : '#6D6862';
      const craterLit = isRed ? '#DC2626' : '#DFC37E';
      const craterDark = isRed ? '#5C1111' : '#57524D';

      // Build lit path on the left side (matching reference crescent style)
      const rx = Math.abs(1 - 2 * f) * r;
      const sweepTerminator = f >= 0.5 ? 1 : 0;
      const litPath =
        pct <= 1
          ? ''
          : pct >= 99
          ? ''
          : `M 10 ${10 - r} A ${r} ${r} 0 0 0 10 ${10 + r} A ${rx.toFixed(2)} ${r} 0 0 ${sweepTerminator} 10 ${10 - r} Z`;

      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <circle cx="10" cy="10" r="8.2" fill={pct >= 99 ? litColor : darkColor} stroke={outline} strokeWidth="1.35" />
          {litPath && <path d={litPath} fill={litColor} />}
          {/* Subtle surface craters */}
          <circle cx="6.7" cy="7.4" r="1.05" fill={f > 0.15 ? craterLit : craterDark} />
          <circle cx="7.4" cy="12.2" r="0.85" fill={f > 0.2 ? craterLit : craterDark} />
          <circle cx="13.2" cy="8.1" r="1.1" fill={f > 0.78 ? craterLit : craterDark} />
          <circle cx="12.5" cy="12.8" r="0.9" fill={f > 0.72 ? craterLit : craterDark} />
          <circle cx="10" cy="10" r="8.2" fill="none" stroke={outline} strokeWidth="1.35" />
        </svg>
      );
    }

    case 'axis': {
      // Tilted planetary equatorial plane / ring with vertical rotation axis & spin arrow
      const discLeft = isRed ? '#991B1B' : '#58D1B5';
      const discRight = isRed ? '#DC2626' : '#6986E8';
      const axisStroke = isRed ? '#FCA5A5' : theme === 'white' ? '#1E293B' : '#E2E8F0';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <defs>
            <linearGradient id={`nox-axis-grad-${theme}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={discLeft} />
              <stop offset="100%" stopColor={discRight} />
            </linearGradient>
          </defs>
          {/* Back half of axis */}
          <line x1="10" y1="3.2" x2="10" y2="10" stroke={axisStroke} strokeWidth="1.35" strokeLinecap="round" />
          {/* Equatorial plane ellipse */}
          <ellipse
            cx="10"
            cy="10.8"
            rx="7.4"
            ry="3.4"
            fill={`url(#nox-axis-grad-${theme})`}
            stroke={outline}
            strokeWidth="1.25"
          />
          {/* Front lower axis */}
          <line x1="10" y1="10.6" x2="10" y2="17.2" stroke={axisStroke} strokeWidth="1.35" strokeLinecap="round" />
          {/* Curved rotation spin arrow near top */}
          <path
            d="M11.8 4.4c1.3.1 2.2.7 2.2 1.3 0 .5-.7 1-1.7 1.1"
            fill="none"
            stroke={axisStroke}
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          <path
            d="M12.9 3.4l-1.3 1 1.3 1"
            fill="none"
            stroke={axisStroke}
            strokeWidth="1.05"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    case 'size': {
      // Angular size / PA elliptical galaxy icon
      const fill = isRed ? '#991B1B' : '#818CF8';
      const core = isRed ? '#FECACA' : '#EEF2FF';
      const arrow = isRed ? '#FCA5A5' : theme === 'white' ? '#1E293B' : '#E2E8F0';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <g transform="rotate(-28 10 10)">
            <ellipse cx="10" cy="10" rx="7.6" ry="4.2" fill={fill} stroke={outline} strokeWidth="1.25" />
            <ellipse cx="10" cy="10" rx="2.6" ry="1.5" fill={core} />
          </g>
          <path d="M4.2 13.2L15.8 6.8" stroke={arrow} strokeWidth="1.05" strokeLinecap="round" strokeDasharray="1.8 1.5" />
        </svg>
      );
    }

    case 'sunDist': {
      // Sun icon for heliocentric distance
      const fill = isRed ? '#DC2626' : '#F59E0B';
      const ray = isRed ? '#F87171' : '#D97706';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <path
            d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2M4.2 4.2l1.4 1.4M14.4 14.4l1.4 1.4M15.8 4.2l-1.4 1.4M5.6 14.4l-1.4 1.4"
            stroke={ray}
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <circle cx="10" cy="10" r="4.8" fill={fill} stroke={outline} strokeWidth="1.25" />
        </svg>
      );
    }

    case 'perihelion': {
      // Elliptical orbit with perihelion highlight dot
      const orbitStroke = isRed ? '#F87171' : theme === 'white' ? '#475569' : '#94A3B8';
      const sunFill = isRed ? '#EF4444' : '#F59E0B';
      const dotFill = isRed ? '#FEE2E2' : '#38BDF8';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <ellipse
            cx="10"
            cy="10"
            rx="7.8"
            ry="4.8"
            transform="rotate(-20 10 10)"
            fill="none"
            stroke={orbitStroke}
            strokeWidth="1.3"
          />
          <circle cx="12.2" cy="9.2" r="2.6" fill={sunFill} stroke={outline} strokeWidth="1" />
          <circle cx="16.5" cy="7.5" r="2.0" fill={dotFill} stroke={outline} strokeWidth="1" />
        </svg>
      );
    }

    case 'comet': {
      // Comet coma + dual ion/dust tail
      const ionTail = isRed ? '#FCA5A5' : '#38BDF8';
      const dustTail = isRed ? '#B91C1C' : '#FBBF24';
      const head = isRed ? '#FEE2E2' : '#E0F2FE';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <path d="M7 13L17.5 3.5L13 11.5Z" fill={ionTail} opacity={0.85} />
          <path d="M7.5 13.5L17.2 8.2L11.5 14.5Z" fill={dustTail} opacity={0.8} />
          <circle cx="6.8" cy="13.2" r="3.4" fill={head} stroke={outline} strokeWidth="1.25" />
        </svg>
      );
    }

    case 'double': {
      // Paired binary stars
      const primary = isRed ? '#EF4444' : '#FBBF24';
      const companion = isRed ? '#FCA5A5' : '#38BDF8';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <circle cx="7.8" cy="11.2" r="5.2" fill={primary} stroke={outline} strokeWidth="1.3" />
          <circle cx="14.2" cy="6.6" r="3.2" fill={companion} stroke={outline} strokeWidth="1.2" />
        </svg>
      );
    }

    case 'sep': {
      // Angular separation caliper reticule
      const ring = isRed ? '#7F1D1D' : theme === 'white' ? '#E2E8F0' : '#1E293B';
      const arc = isRed ? '#FCA5A5' : '#06B6D4';
      const starA = isRed ? '#EF4444' : '#FBBF24';
      const starB = isRed ? '#FEE2E2' : '#38BDF8';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <circle cx="10" cy="10" r="8.2" fill={ring} stroke={outline} strokeWidth="1.35" />
          <line x1="7.2" y1="12.5" x2="13.2" y2="7.2" stroke={arc} strokeWidth="1.2" strokeDasharray="1.8 1.2" />
          <circle cx="7.2" cy="12.5" r="2.1" fill={starA} stroke={outline} strokeWidth="0.9" />
          <circle cx="13.2" cy="7.2" r="1.7" fill={starB} stroke={outline} strokeWidth="0.9" />
        </svg>
      );
    }

    case 'spectral': {
      // Spectral-temperature-colored star badge
      const fill = getSpectralFill(bvValue, isRed);
      const starInner = isRed ? '#FEE2E2' : '#FFFFFF';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <circle cx="10" cy="10" r="8.2" fill={fill} stroke={outline} strokeWidth="1.35" />
          <path
            d="M10 4.8l1.2 3.8 3.8 1.4-3.8 1.2-1.2 3.8-1.2-3.8-3.8-1.2 3.8-1.4z"
            fill={starInner}
            fillOpacity={0.92}
            stroke={outline}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    case 'catalog':
    default: {
      // Astronomical catalog / coordinate plate badge
      const plate = isRed ? '#5C1111' : theme === 'white' ? '#6366F1' : '#3B82F6';
      const grid = isRed ? '#FCA5A5' : '#E0E7FF';
      return (
        <svg viewBox="0 0 20 20" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
          <rect x="2.2" y="2.8" width="15.6" height="14.4" rx="3.2" fill={plate} stroke={outline} strokeWidth="1.3" />
          <path d="M2.8 10h14.4M10 3.4v13.2" stroke={grid} strokeOpacity={0.35} strokeWidth="0.8" />
          <circle cx="6.6" cy="7" r="1.2" fill="#FFFFFF" />
          <circle cx="13.4" cy="7.8" r="0.95" fill="#FDE68A" />
          <circle cx="12.6" cy="13.2" r="1.15" fill="#FFFFFF" />
        </svg>
      );
    }
  }
}

export function CelestialTelemetryGrid({ items, theme }: CelestialTelemetryGridProps) {
  const containerClass =
    theme === 'white'
      ? 'bg-white border-slate-200/90'
      : theme === 'red'
      ? 'bg-[#120303]/85 border-red-900/65'
      : 'bg-slate-900/55 border-slate-700/75';

  const labelClass =
    theme === 'white'
      ? 'text-slate-800'
      : theme === 'red'
      ? 'text-red-200/90'
      : 'text-slate-200';

  const dividerClass =
    theme === 'white'
      ? 'bg-stone-300/95'
      : theme === 'red'
      ? 'bg-red-800/75'
      : 'bg-slate-600/75';

  const valueClass =
    theme === 'white'
      ? 'text-slate-950'
      : theme === 'red'
      ? 'text-[#FEE2E2]'
      : 'text-white';

  return (
    <div
      className={`border px-2 py-2 ${containerClass}`}
      style={{ borderRadius: '6px' }}
    >
      <div className="grid grid-cols-[18px_max-content_1px_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
        {items.map((item) => (
          <React.Fragment key={item.key}>
            <div className="flex items-center justify-center">
              <TelemetryIcon
                kind={item.icon}
                theme={theme}
                magValue={item.magValue}
                phasePct={item.phasePct}
                bvValue={item.bvValue}
              />
            </div>
            <span
              className={`text-[10.5px] font-semibold leading-tight tracking-[-0.04em] whitespace-nowrap ${labelClass}`}
            >
              {item.label}
            </span>
            <span
              aria-hidden="true"
              className={`w-px h-3.5 justify-self-center ${dividerClass}`}
            />
            <span
              title={item.valueTitle}
              className={`font-mono text-[10.5px] font-semibold leading-tight tracking-[-0.03em] tabular-nums min-w-0 truncate ${
                item.selectAll ? 'select-all' : ''
              } ${valueClass}`}
            >
              {item.value}
            </span>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
