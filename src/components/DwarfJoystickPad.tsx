import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Square } from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import { getUiTheme } from '../utils/themeClasses';

export interface DwarfJoystickPadProps {
  theme: ThemeMode;
  disabled?: boolean;
  compact?: boolean;
  onStartStream: (angleDeg: number, length: number) => Promise<void> | void;
  onStopStream: () => Promise<void> | void;
  onEmergencyStop?: () => Promise<void> | void;
}

export function DwarfJoystickPad({
  theme,
  disabled = false,
  compact = false,
  onStartStream,
  onStopStream,
  onEmergencyStop,
}: DwarfJoystickPadProps) {
  const ui = getUiTheme(theme);
  const padRef = useRef<HTMLDivElement>(null);
  const [speedCap, setSpeedCap] = useState(0.75);
  const [active, setActive] = useState(false);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [readout, setReadout] = useState<{ angleDeg: number; length: number } | null>(null);

  const activePointerIdRef = useRef<number | null>(null);
  const lastSendAtRef = useRef<number>(0);
  const lastVecRef = useRef<{ angleDeg: number; length: number } | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);

  const diameter = compact ? 124 : 164;
  const knobSize = compact ? 36 : 44;
  const maxTravel = (diameter - knobSize) / 2 - 4;

  const stopHeartbeat = useCallback(() => {
    if (heartbeatTimerRef.current !== null) {
      window.clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  const releaseStick = useCallback(
    (sendStop: boolean) => {
      activePointerIdRef.current = null;
      stopHeartbeat();
      lastVecRef.current = null;
      setActive(false);
      setKnobOffset({ x: 0, y: 0 });
      setReadout(null);
      if (sendStop) {
        void onStopStream();
      }
    },
    [onStopStream, stopHeartbeat]
  );

  useEffect(() => {
    const handleWindowBlur = () => {
      if (activePointerIdRef.current !== null) {
        releaseStick(true);
      }
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('blur', handleWindowBlur);
      if (activePointerIdRef.current !== null) {
        activePointerIdRef.current = null;
        stopHeartbeat();
        lastVecRef.current = null;
        void onStopStream();
      } else {
        stopHeartbeat();
      }
    };
  }, [onStopStream, releaseStick, stopHeartbeat]);

  useEffect(() => {
    if (disabled && activePointerIdRef.current !== null) {
      releaseStick(true);
    }
  }, [disabled, releaseStick]);

  const computeAndSendVector = useCallback(
    (clientX: number, clientY: number, forceSend = false) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const rawDx = clientX - cx;
      const rawDy = clientY - cy;
      const dist = Math.hypot(rawDx, rawDy);
      const clampedDist = Math.min(maxTravel, dist);
      const scale = dist > 0 ? clampedDist / dist : 0;
      const kx = rawDx * scale;
      const ky = rawDy * scale;
      setKnobOffset({ x: kx, y: ky });

      const norm = maxTravel > 0 ? Math.min(1, clampedDist / maxTravel) : 0;
      const prev = lastVecRef.current;
      // Deadzone hysteresis: enter active at 8% travel, return to stop below 5%
      const deadzoneThreshold = prev ? 0.05 : 0.08;
      if (norm < deadzoneThreshold) {
        setReadout(null);
        if (prev) {
          lastVecRef.current = null;
          lastSendAtRef.current = Date.now();
          void onStopStream();
        }
        return;
      }

      // Screen up (-dy) maps to 90 deg (+pitch), right (+dx) to 0 deg (+azimuth)
      const angleDeg = Math.round((((Math.atan2(-rawDy, rawDx) * 180) / Math.PI) + 360) % 360);
      const effectiveLength = Math.max(0.1, Math.min(1, Number((norm * speedCap).toFixed(2))));
      const nextVec = { angleDeg, length: effectiveLength };
      setReadout(nextVec);

      const now = Date.now();
      const enteringActive = !prev;
      const angleDiff = prev
        ? Math.min(
            Math.abs(prev.angleDeg - angleDeg),
            360 - Math.abs(prev.angleDeg - angleDeg)
          )
        : 360;
      const changed =
        enteringActive ||
        angleDiff >= 3 ||
        Math.abs((prev?.length ?? 0) - effectiveLength) >= 0.04;

      if (
        forceSend ||
        enteringActive ||
        (changed && now - lastSendAtRef.current >= 75) ||
        now - lastSendAtRef.current >= 600
      ) {
        lastVecRef.current = nextVec;
        lastSendAtRef.current = now;
        void onStartStream(angleDeg, effectiveLength);
      }
    },
    [maxTravel, onStartStream, onStopStream, speedCap]
  );

  const startHeartbeat = useCallback(() => {
    stopHeartbeat();
    heartbeatTimerRef.current = window.setInterval(() => {
      const vec = lastVecRef.current;
      if (!vec || activePointerIdRef.current === null) return;
      if (Date.now() - lastSendAtRef.current >= 600) {
        lastSendAtRef.current = Date.now();
        void onStartStream(vec.angleDeg, vec.length);
      }
    }, 350);
  }, [onStartStream, stopHeartbeat]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    setActive(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Some touch/trackpad drivers reject synthetic pointer capture; keep drag active anyway
    }
    computeAndSendVector(e.clientX, e.clientY, true);
    startHeartbeat();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    computeAndSendVector(e.clientX, e.clientY, false);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    releaseStick(true);
  };

  const centerPx = diameter / 2;

  return (
    <div className="space-y-2 select-none">
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className={`font-semibold ${ui.textSecondary}`}>
          아날로그 조이스틱 (드래그 유지 · 놓으면 정지)
        </span>
        <span className={`font-mono tabular-nums ${ui.textMuted}`}>
          상한 {(speedCap * 100).toFixed(0)}%
        </span>
      </div>

      <input
        type="range"
        min={0.2}
        max={1}
        step={0.05}
        value={speedCap}
        disabled={disabled}
        onChange={(e) => setSpeedCap(Number(e.target.value))}
        aria-label="조이스틱 최대 속도"
        className="w-full"
      />

      <div className="flex items-center justify-center gap-3">
        <div
          ref={padRef}
          role="slider"
          aria-label="망원경 아날로그 수동 조이스틱"
          aria-valuetext={
            readout ? `각도 ${readout.angleDeg}도, 속도 ${Math.round(readout.length * 100)}%` : '정지'
          }
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onLostPointerCapture={() => {
            if (activePointerIdRef.current !== null) {
              releaseStick(true);
            }
          }}
          className={`relative rounded-full border touch-none transition-colors ${
            disabled
              ? 'opacity-45 cursor-not-allowed'
              : active
              ? 'cursor-grabbing'
              : 'cursor-grab'
          } ${ui.panel} ${ui.border}`}
          style={{ width: `${diameter}px`, height: `${diameter}px` }}
        >
          {/* Crosshair & concentric guidance rings */}
          <svg
            width={diameter}
            height={diameter}
            viewBox={`0 0 ${diameter} ${diameter}`}
            className="absolute inset-0 pointer-events-none"
          >
            <circle
              cx={centerPx}
              cy={centerPx}
              r={maxTravel}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.14}
              strokeDasharray="2 3"
            />
            <circle
              cx={centerPx}
              cy={centerPx}
              r={maxTravel * 0.5}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.12}
            />
            <line
              x1={centerPx}
              y1={8}
              x2={centerPx}
              y2={diameter - 8}
              stroke="currentColor"
              strokeOpacity={0.14}
            />
            <line
              x1={8}
              y1={centerPx}
              x2={diameter - 8}
              y2={centerPx}
              stroke="currentColor"
              strokeOpacity={0.14}
            />
            {readout && (
              <line
                x1={centerPx}
                y1={centerPx}
                x2={centerPx + knobOffset.x}
                y2={centerPx + knobOffset.y}
                stroke="var(--ui-accent-text)"
                strokeWidth={2}
                strokeOpacity={0.75}
              />
            )}
          </svg>

          {/* Cardinal labels */}
          <span
            className={`absolute top-1 left-1/2 -translate-x-1/2 text-[8.5px] font-mono pointer-events-none ${ui.textMuted}`}
          >
            고도+
          </span>
          <span
            className={`absolute bottom-1 left-1/2 -translate-x-1/2 text-[8.5px] font-mono pointer-events-none ${ui.textMuted}`}
          >
            고도-
          </span>
          <span
            className={`absolute left-1.5 top-1/2 -translate-y-1/2 text-[8.5px] font-mono pointer-events-none ${ui.textMuted}`}
          >
            좌
          </span>
          <span
            className={`absolute right-1.5 top-1/2 -translate-y-1/2 text-[8.5px] font-mono pointer-events-none ${ui.textMuted}`}
          >
            우
          </span>

          {/* Movable thumbstick knob */}
          <div
            className={`absolute rounded-full border shadow-md pointer-events-none flex items-center justify-center transition-transform ${
              active ? `${ui.buttonActive} duration-0` : `${ui.buttonIdle} duration-150`
            }`}
            style={{
              width: `${knobSize}px`,
              height: `${knobSize}px`,
              left: `${centerPx - knobSize / 2}px`,
              top: `${centerPx - knobSize / 2}px`,
              transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            }}
          >
            <div className="w-2 h-2 rounded-full bg-current opacity-85" />
          </div>
        </div>

        <div className="flex flex-col gap-1.5 min-w-[78px]">
          <div
            className={`px-2 py-1.5 border text-[10px] font-mono tabular-nums leading-snug ${ui.panel} ${ui.border}`}
            style={{ borderRadius: '4px' }}
          >
            <div className={ui.textMuted}>벡터 / 출력</div>
            <div className={`font-bold ${readout ? ui.accentText : ui.textPrimary}`}>
              {readout ? `${readout.angleDeg}° · ${Math.round(readout.length * 100)}%` : '정지 (0%)'}
            </div>
          </div>

          {onEmergencyStop && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                releaseStick(false);
                void onEmergencyStop();
              }}
              className={`px-2 py-1.5 border text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonActive}`}
              style={{ borderRadius: '4px' }}
            >
              <Square className="w-3 h-3" />
              <span>즉시 정지</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
