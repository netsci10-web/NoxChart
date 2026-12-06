import React, { useCallback, useEffect, useRef, useState } from 'react';

export function useEventTargetHighlight<T>(durationMs = 2000) {
  const [highlight, setHighlight] = useState<(T & { key: number }) | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearHighlight = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setHighlight(null);
  }, []);

  const triggerHighlight = useCallback(
    (payload: T) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      setHighlight({ ...payload, key: Date.now() + Math.random() });
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setHighlight(null);
      }, durationMs);
    },
    [durationMs]
  );

  useEffect(() => clearHighlight, [clearHighlight]);

  return { highlight, triggerHighlight, clearHighlight };
}

interface SimulatorTargetHighlightProps {
  x: number;
  y: number;
  viewW: number;
  viewH: number;
  label: string;
  color: string;
  triggerKey: number;
  baseRadius?: number;
  isGhost?: boolean;
}

/**
 * Crisp 2-second SVG radar-pulse reticle & auto-clamped callout pill
 * identifying the clicked event's target directly inside a planet simulation viewport.
 */
export const SimulatorTargetHighlight: React.FC<SimulatorTargetHighlightProps> = ({
  x,
  y,
  viewW,
  viewH,
  label,
  color,
  triggerKey,
  baseRadius = 8,
  isGhost = false,
}) => {
  // Estimate badge width for Korean + ASCII characters cleanly
  const estCharW = 6.2;
  const badgeW = Math.min(viewW - 14, Math.max(66, label.length * estCharW + 18));
  const badgeH = 18;
  const preferAbove = y - baseRadius - 26 >= 6;
  const rawBadgeY = preferAbove ? y - baseRadius - 24 : y + baseRadius + 10;
  const badgeY = Math.max(5, Math.min(viewH - badgeH - 5, rawBadgeY));
  const badgeCx = Math.max(badgeW / 2 + 6, Math.min(viewW - badgeW / 2 - 6, x));
  const badgeX = badgeCx - badgeW / 2;

  const leaderStartY = preferAbove ? y - baseRadius - 2 : y + baseRadius + 2;
  const leaderEndY = preferAbove ? badgeY + badgeH : badgeY;
  const ringR = baseRadius + 2;
  const tickLen = 4;

  return (
    <g key={triggerKey} pointerEvents="none">
      {/* Expanding radar pulse wave */}
      <circle
        cx={x}
        cy={y}
        r={ringR}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeOpacity={0.95}
      >
        <animate
          attributeName="r"
          from={ringR}
          to={ringR + 18}
          dur="0.95s"
          repeatCount="3"
        />
        <animate
          attributeName="stroke-opacity"
          from="0.95"
          to="0"
          dur="0.95s"
          repeatCount="3"
        />
      </circle>

      {/* Secondary soft glow pulse */}
      <circle
        cx={x}
        cy={y}
        r={ringR + 1}
        fill={color}
        fillOpacity={0.14}
        stroke={color}
        strokeWidth={1.35}
        strokeDasharray="3 2"
      />

      {/* Ghost dot if target is currently occulted behind the planet */}
      {isGhost && (
        <circle
          cx={x}
          cy={y}
          r={3.2}
          fill="none"
          stroke={color}
          strokeWidth={1.2}
          strokeDasharray="1.5 1.5"
        />
      )}

      {/* Four crisp crosshair ticks */}
      <line x1={x - ringR - tickLen} y1={y} x2={x - ringR + 1} y2={y} stroke={color} strokeWidth={1.2} />
      <line x1={x + ringR - 1} y1={y} x2={x + ringR + tickLen} y2={y} stroke={color} strokeWidth={1.2} />
      <line x1={x} y1={y - ringR - tickLen} x2={x} y2={y - ringR + 1} stroke={color} strokeWidth={1.2} />
      <line x1={x} y1={y + ringR - 1} x2={x} y2={y + ringR + tickLen} stroke={color} strokeWidth={1.2} />

      {/* Leader line from target ring to callout badge */}
      <line
        x1={x}
        y1={leaderStartY}
        x2={badgeCx}
        y2={leaderEndY}
        stroke={color}
        strokeWidth={1.15}
        strokeOpacity={0.9}
      />

      {/* Floating callout badge */}
      <rect
        x={badgeX}
        y={badgeY}
        width={badgeW}
        height={badgeH}
        rx={4}
        fill="rgba(2, 6, 23, 0.94)"
        stroke={color}
        strokeWidth={1.15}
      />
      <text
        x={badgeCx}
        y={badgeY + badgeH / 2 + 0.5}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#F8FAFC"
        fontSize={9}
        fontWeight={700}
        fontFamily="Pretendard, sans-serif"
      >
        {label}
      </text>
    </g>
  );
};
