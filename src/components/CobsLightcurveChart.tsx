import React, { useMemo, useState } from 'react';
import { ThemeMode } from '../types/astronomy';
import { CobsLightcurvePoint } from '../utils/cobsApi';
import { getUiTheme } from '../utils/themeClasses';

interface CobsLightcurveChartProps {
  points: CobsLightcurvePoint[];
  perihelionDate?: string | null;
  eventMarkerLabel?: string;
  title?: string;
  ariaLabel?: string;
  visualLabel?: string;
  ccdLabel?: string;
  theme: ThemeMode;
  expanded?: boolean;
}

type LightcurveRange = 'all' | '1y' | '90d';

function formatAxisDate(ms: number, spanDays: number): string {
  const d = new Date(ms);
  const yy = String(d.getUTCFullYear()).slice(2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  if (spanDays <= 110) return `${mm}/${dd}`;
  return `${yy}.${mm}`;
}

function formatHoverDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export const CobsLightcurveChart: React.FC<CobsLightcurveChartProps> = ({
  points,
  perihelionDate,
  eventMarkerLabel = '근일점',
  title = '최신 광도 곡선 (등급)',
  ariaLabel = 'COBS 혜성 최신 광도 곡선',
  visualLabel = '안시 (Visual)',
  ccdLabel = 'CCD/CMOS',
  theme,
  expanded = false,
}) => {
  const ui = getUiTheme(theme);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [range, setRange] = useState<LightcurveRange>('all');

  const fullSpanDays = useMemo(() => {
    if (!points || points.length < 2) return 0;
    return (points[points.length - 1].t - points[0].t) / (1000 * 60 * 60 * 24);
  }, [points]);

  const filteredPoints = useMemo(() => {
    if (!points || points.length < 2) return [];
    if (!expanded || range === 'all') return points;
    const latestT = points[points.length - 1].t;
    const cutoffDays = range === '90d' ? 90 : 365;
    const cutoff = latestT - cutoffDays * 24 * 60 * 60 * 1000;
    const subset = points.filter((p) => p.t >= cutoff);
    return subset.length >= 2 ? subset : points;
  }, [points, expanded, range]);

  const chart = useMemo(() => {
    if (!filteredPoints || filteredPoints.length < 2) return null;

    const W = expanded ? 560 : 248;
    const H = expanded ? 182 : 104;
    const padL = expanded ? 34 : 26;
    const padR = expanded ? 14 : 8;
    const padT = expanded ? 14 : 8;
    const padB = expanded ? 22 : 18;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const tMin = filteredPoints[0].t;
    const tMaxRaw = filteredPoints[filteredPoints.length - 1].t;
    const tSpan = Math.max(tMaxRaw - tMin, 1000 * 60 * 60 * 24);
    const tMax = tMin + tSpan;
    const spanDays = tSpan / (1000 * 60 * 60 * 24);

    let mMin = Infinity;
    let mMax = -Infinity;
    for (const p of filteredPoints) {
      if (p.m < mMin) mMin = p.m;
      if (p.m > mMax) mMax = p.m;
    }
    const rawSpan = Math.max(1.5, mMax - mMin);
    const magPad = Math.max(0.5, rawSpan * 0.14);
    // Brighter magnitude (smaller number) sits at the TOP of astronomical lightcurves
    const yBright = Math.floor((mMin - magPad) * 2) / 2;
    const yFaint = Math.ceil((mMax + magPad) * 2) / 2;
    const yRange = Math.max(1.0, yFaint - yBright);

    const toX = (t: number) => padL + ((t - tMin) / tSpan) * plotW;
    const toY = (m: number) => padT + ((m - yBright) / yRange) * plotH;

    // Y-axis ticks (clean magnitude gridlines)
    const tickStep = expanded
      ? yRange <= 4
        ? 1
        : yRange <= 10
        ? 2
        : yRange <= 18
        ? 3
        : 5
      : yRange <= 3
      ? 1
      : yRange <= 8
      ? 2
      : yRange <= 15
      ? 4
      : 5;
    const yTicks: number[] = [];
    const firstTick = Math.ceil(yBright / tickStep) * tickStep;
    for (let m = firstTick; m <= yFaint + 0.01; m += tickStep) {
      yTicks.push(Number(m.toFixed(1)));
    }
    if (yTicks.length < 2) {
      yTicks.length = 0;
      yTicks.push(Number(yBright.toFixed(1)), Number(yFaint.toFixed(1)));
    }

    // Smooth median trendline across time bins
    const binCount = Math.min(expanded ? 20 : 14, Math.max(4, Math.round(filteredPoints.length / 5)));
    const trendPts: { x: number; y: number }[] = [];
    for (let b = 0; b < binCount; b++) {
      const bStart = tMin + (tSpan * b) / binCount;
      const bEnd = tMin + (tSpan * (b + 1)) / binCount;
      const inBin = filteredPoints.filter((p) =>
        b === binCount - 1 ? p.t >= bStart && p.t <= bEnd : p.t >= bStart && p.t < bEnd
      );
      if (inBin.length === 0) continue;
      const sortedM = inBin.map((p) => p.m).sort((a, bVal) => a - bVal);
      const mid = Math.floor(sortedM.length / 2);
      const medM =
        sortedM.length % 2 === 1 ? sortedM[mid] : (sortedM[mid - 1] + sortedM[mid]) / 2;
      const avgT = inBin.reduce((acc, p) => acc + p.t, 0) / inBin.length;
      trendPts.push({ x: toX(avgT), y: toY(medM) });
    }
    const trendPath =
      trendPts.length >= 2
        ? trendPts
            .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
            .join(' ')
        : '';

    // Optional event vertical marker (perihelion or discovery date) if within chart time span
    let periX: number | null = null;
    if (perihelionDate) {
      const normalizedDate = perihelionDate.trim().replace(/\//g, '-');
      const pIso = normalizedDate.includes('T')
        ? normalizedDate
        : `${normalizedDate.replace(' ', 'T')}Z`;
      const pMs = Date.parse(pIso);
      if (Number.isFinite(pMs) && pMs >= tMin && pMs <= tMax) {
        periX = toX(pMs);
      }
    }

    const plotted = filteredPoints.map((p) => ({
      ...p,
      x: toX(p.t),
      y: toY(p.m),
    }));

    const xTickFractions = expanded ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1];
    const xTicks = xTickFractions.map((f) => ({
      t: tMin + tSpan * f,
      x: padL + plotW * f,
      anchor: (f === 0 ? 'start' : f === 1 ? 'end' : 'middle') as 'start' | 'middle' | 'end',
    }));

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      tMin,
      tMax,
      spanDays,
      yTicks,
      xTicks,
      toY,
      trendPath,
      periX,
      plotted,
      hasVisual: filteredPoints.some((p) => p.type === 'V'),
      hasCcd: filteredPoints.some((p) => p.type === 'C'),
    };
  }, [filteredPoints, perihelionDate, expanded]);

  if (!chart) return null;

  const colors =
    theme === 'white'
      ? {
          grid: 'rgba(15,23,42,0.12)',
          axis: '#64748B',
          visual: '#059669',
          ccd: '#0284C7',
          trend: '#2563EB',
          peri: '#D97706',
          crosshair: 'rgba(15,23,42,0.35)',
        }
      : theme === 'red'
      ? {
          grid: 'rgba(239,68,68,0.18)',
          axis: '#B91C1C',
          visual: '#FCA5A5',
          ccd: '#EF4444',
          trend: '#F87171',
          peri: '#DC2626',
          crosshair: 'rgba(248,113,113,0.45)',
        }
      : {
          grid: 'rgba(148,163,184,0.16)',
          axis: '#94A3B8',
          visual: '#34D399',
          ccd: '#38BDF8',
          trend: '#FBBF24',
          peri: '#F97316',
          crosshair: 'rgba(226,232,240,0.4)',
        };

  const hovered = hoveredIdx !== null ? chart.plotted[hoveredIdx] ?? null : null;
  const periAlignRight = chart.periX !== null && chart.periX > chart.W * 0.72;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * chart.W;
    const svgY = ((e.clientY - rect.top) / rect.height) * chart.H;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < chart.plotted.length; i++) {
      const p = chart.plotted[i];
      const d = Math.hypot((p.x - svgX) * 1.4, p.y - svgY);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    setHoveredIdx(bestDist <= (expanded ? 40 : 28) ? bestIdx : null);
  };

  return (
    <div className={`border rounded ${expanded ? 'p-2.5 space-y-2' : 'p-1.5 space-y-1'} ${ui.panelMuted} ${ui.border}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className={`font-medium ${expanded ? 'text-[11px]' : 'text-[9.5px]'} ${ui.textSecondary}`}>
            {title}
          </span>
          {expanded && fullSpanDays > 120 && (
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: '전체' },
                  { id: '1y', label: '최근 1년' },
                  { id: '90d', label: '최근 3개월' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setHoveredIdx(null);
                    setRange(opt.id);
                  }}
                  className={`px-1.5 py-0.5 border text-[9.5px] transition-colors cursor-pointer ${
                    range === opt.id ? ui.buttonActive : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {hovered ? (
          <span className={`font-mono tabular-nums ${expanded ? 'text-[10.5px]' : 'text-[9px]'} ${ui.accentText}`}>
            {formatHoverDate(hovered.t)} · {hovered.m.toFixed(1)}m ({hovered.type === 'V' ? visualLabel.split(' ')[0] : ccdLabel.split('/')[0]})
          </span>
        ) : (
          <div className={`flex items-center gap-2.5 ${expanded ? 'text-[10px]' : 'text-[9px]'}`}>
            {chart.hasVisual && (
              <span className="flex items-center gap-1">
                <span
                  className="inline-block w-2 h-2 rounded-full"
                  style={{ backgroundColor: colors.visual }}
                />
                <span className={ui.textMuted}>{visualLabel}</span>
              </span>
            )}
            {chart.hasCcd && (
              <span className="flex items-center gap-1">
                <span
                  className="inline-block w-2 h-2 rounded-full"
                  style={{ backgroundColor: colors.ccd }}
                />
                <span className={ui.textMuted}>{ccdLabel}</span>
              </span>
            )}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${chart.W} ${chart.H}`}
        className="w-full h-auto block select-none cursor-crosshair"
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoveredIdx(null)}
        role="img"
        aria-label={ariaLabel}
      >
        {/* Horizontal magnitude gridlines (brighter at top) */}
        {chart.yTicks.map((m) => {
          const y = chart.toY(m);
          return (
            <g key={m}>
              <line
                x1={chart.padL}
                y1={y}
                x2={chart.W - chart.padR}
                y2={y}
                stroke={colors.grid}
                strokeWidth="0.75"
                strokeDasharray="2 2"
              />
              <text
                x={chart.padL - 4}
                y={y + 3}
                textAnchor="end"
                fontSize={expanded ? '9.5' : '7.5'}
                fill={colors.axis}
                fontFamily="ui-monospace, SFMono-Regular, monospace"
              >
                {m % 1 === 0 ? `${m.toFixed(0)}m` : `${m.toFixed(1)}`}
              </text>
            </g>
          );
        })}

        {/* Perihelion vertical marker */}
        {chart.periX !== null && (
          <g>
            <line
              x1={chart.periX}
              y1={chart.padT}
              x2={chart.periX}
              y2={chart.H - chart.padB}
              stroke={colors.peri}
              strokeWidth={expanded ? '1.1' : '0.9'}
              strokeDasharray="3 2"
            />
            <text
              x={periAlignRight ? chart.periX - 3 : chart.periX + 3}
              y={chart.padT + (expanded ? 9 : 7)}
              textAnchor={periAlignRight ? 'end' : 'start'}
              fontSize={expanded ? '9' : '7'}
              fill={colors.peri}
            >
              {eventMarkerLabel}
            </text>
          </g>
        )}

        {/* Smoothed median trend curve */}
        {chart.trendPath && (
          <path
            d={chart.trendPath}
            fill="none"
            stroke={colors.trend}
            strokeWidth={expanded ? '1.8' : '1.4'}
            strokeLinejoin="round"
            strokeLinecap="round"
            opacity="0.88"
          />
        )}

        {/* Individual observation dots */}
        {chart.plotted.map((p, idx) => (
          <circle
            key={`${p.t}-${idx}`}
            cx={p.x}
            cy={p.y}
            r={hoveredIdx === idx ? (expanded ? 4.4 : 3.2) : expanded ? 2.4 : 1.75}
            fill={p.type === 'V' ? colors.visual : colors.ccd}
            fillOpacity={hoveredIdx === idx ? 1 : 0.78}
            stroke={hoveredIdx === idx ? '#FFFFFF' : 'none'}
            strokeWidth={hoveredIdx === idx ? 1.1 : 0}
          />
        ))}

        {/* Hover crosshair */}
        {hovered && (
          <line
            x1={hovered.x}
            y1={chart.padT}
            x2={hovered.x}
            y2={chart.H - chart.padB}
            stroke={colors.crosshair}
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
        )}

        {/* X-axis date ticks */}
        {chart.xTicks.map((tick, i) => (
          <text
            key={i}
            x={tick.x}
            y={chart.H - (expanded ? 5 : 4)}
            textAnchor={tick.anchor}
            fontSize={expanded ? '9.5' : '7.5'}
            fill={colors.axis}
            fontFamily="ui-monospace, SFMono-Regular, monospace"
          >
            {formatAxisDate(tick.t, chart.spanDays)}
          </text>
        ))}
      </svg>
    </div>
  );
};
