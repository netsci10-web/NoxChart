import React from 'react';

/**
 * Tiny inline "icon + value" chip for list rows (constellation, magnitude, altitude, counts…).
 * Keeps metadata scannable instead of long "a · b · c" text runs.
 */
export function MetaChip({
  icon,
  children,
  title,
  className = '',
}: {
  icon?: React.ReactNode;
  children: React.ReactNode;
  title?: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-0.5 min-w-0 whitespace-nowrap font-mono tabular-nums text-[9px] leading-none ${className}`}
    >
      {icon && <span className="shrink-0 flex items-center opacity-80">{icon}</span>}
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Thin progress ring used in compact list rows. */
export function ProgressRing({
  pct,
  color,
  trackClass = 'stroke-slate-500/25',
  size = 22,
  label,
}: {
  pct: number;
  color: string;
  trackClass?: string;
  size?: number;
  label?: React.ReactNode;
}) {
  const r = (size - 4) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  return (
    <span className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={2.5} className={trackClass} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={2.5}
          stroke={color}
          strokeLinecap="round"
          strokeDasharray={`${(c * clamped) / 100} ${c}`}
        />
      </svg>
      {label !== undefined && (
        <span className="absolute inset-0 flex items-center justify-center text-[7.5px] font-mono font-semibold tabular-nums leading-none">
          {label}
        </span>
      )}
    </span>
  );
}
