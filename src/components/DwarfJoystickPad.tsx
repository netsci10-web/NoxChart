import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Square } from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import { getNightActiveClass, getUiTheme } from '../utils/themeClasses';

const FINE_SPEED_STEPS = [0.01, 0.05, 0.1, 0.15, 0.2, 0.4] as const;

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
  const act = getNightActiveClass(theme);
  const padRef = useRef<HTMLDivElement>(null);
  const [speedCap, setSpeedCap] = useState(0.75);
  const [fineSpeedIdx, setFineSpeedIdx] = useState(2);
  const [active, setActive] = useState(false);
  const [activeNudgeAngle, setActiveNudgeAngle] = useState<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [readout, setReadout] = useState<{ angleDeg: number; length: number } | null>(null);

  const activePointerIdRef = useRef<number | null>(null);
  const nudgePointerIdRef = useRef<number | null>(null);
  const nudgeStartAtRef = useRef<number>(0);
  const nudgePulseTimerRef = useRef<number | null>(null);
  const lastSendAtRef = useRef<number>(0);
  const lastVecRef = useRef<{ angleDeg: number; length: number } | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);

  const fineSpeed = FINE_SPEED_STEPS[fineSpeedIdx];
  const diameter = compact ? 124 : 164;
  const knobSize = compact ? 36 : 44;
  const maxTravel = (diameter - knobSize) / 2 - 4;

  const stopHeartbeat = useCallback(() => {
    if (heartbeatTimerRef.current !== null) {
      window.clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  const clearNudgeTimer = useCallback(() => {
    if (nudgePulseTimerRef.current !== null) {
      window.clearTimeout(nudgePulseTimerRef.current);
      nudgePulseTimerRef.current = null;
    }
  }, []);

  const releaseStick = useCallback(
    (sendStop: boolean) => {
      activePointerIdRef.current = null;
      nudgePointerIdRef.current = null;
      clearNudgeTimer();
      stopHeartbeat();
      lastVecRef.current = null;
      setActive(false);
      setActiveNudgeAngle(null);
      setKnobOffset({ x: 0, y: 0 });
      setReadout(null);
      if (sendStop) {
        void onStopStream();
      }
    },
    [clearNudgeTimer, onStopStream, stopHeartbeat]
  );

  useEffect(() => {
    const handleWindowBlur = () => {
      if (activePointerIdRef.current !== null || nudgePointerIdRef.current !== null) {
        releaseStick(true);
      }
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('blur', handleWindowBlur);
      const wasMoving =
        activePointerIdRef.current !== null ||
        nudgePointerIdRef.current !== null ||
        nudgePulseTimerRef.current !== null;
      activePointerIdRef.current = null;
      nudgePointerIdRef.current = null;
      clearNudgeTimer();
      stopHeartbeat();
      lastVecRef.current = null;
      if (wasMoving) {
        void onStopStream();
      }
    };
  }, [clearNudgeTimer, onStopStream, releaseStick, stopHeartbeat]);

  useEffect(() => {
    if (
      disabled &&
      (activePointerIdRef.current !== null ||
        nudgePointerIdRef.current !== null ||
        nudgePulseTimerRef.current !== null)
    ) {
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
      if (!vec || (activePointerIdRef.current === null && nudgePointerIdRef.current === null)) {
        return;
      }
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
    clearNudgeTimer();
    nudgePointerIdRef.current = null;
    setActiveNudgeAngle(null);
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

  const handleNudgePointerDown = (
    angleDeg: number,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerIdRef.current = null;
    clearNudgeTimer();
    nudgePointerIdRef.current = e.pointerId;
    nudgeStartAtRef.current = Date.now();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture restriction
    }

    const rad = (angleDeg * Math.PI) / 180;
    const visualDist = Math.max(10, maxTravel * Math.min(0.65, fineSpeed + 0.2));
    setKnobOffset({
      x: Math.cos(rad) * visualDist,
      y: -Math.sin(rad) * visualDist,
    });
    const nextVec = { angleDeg, length: fineSpeed };
    lastVecRef.current = nextVec;
    lastSendAtRef.current = Date.now();
    setActive(true);
    setActiveNudgeAngle(angleDeg);
    setReadout(nextVec);
    void onStartStream(angleDeg, fineSpeed);
    startHeartbeat();
  };

  const stopNudgeFromButton = useCallback(() => {
    nudgePointerIdRef.current = null;
    stopHeartbeat();
    const elapsed = Date.now() - nudgeStartAtRef.current;
    const minPulseMs = 180;
    const finishStop = () => {
      nudgePulseTimerRef.current = null;
      if (activePointerIdRef.current !== null || nudgePointerIdRef.current !== null) return;
      lastVecRef.current = null;
      setActive(false);
      setActiveNudgeAngle(null);
      setKnobOffset({ x: 0, y: 0 });
      setReadout(null);
      void onStopStream();
    };
    if (elapsed < minPulseMs) {
      clearNudgeTimer();
      nudgePulseTimerRef.current = window.setTimeout(finishStop, minPulseMs - elapsed);
    } else {
      finishStop();
    }
  }, [clearNudgeTimer, onStopStream, stopHeartbeat]);

  const handleNudgePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (nudgePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    stopNudgeFromButton();
  };

  const centerPx = diameter / 2;
  const arrowBtnSize = compact ? 'w-6 h-6' : 'w-7 h-7';
  const arrowIconSize = compact ? 'w-3.5 h-3.5' : 'w-4 h-4';

  const renderNudgeArrow = (
    angleDeg: number,
    label: string,
    Icon: React.ComponentType<{ className?: string }>
  ) => {
    const isPressed = activeNudgeAngle === angleDeg;
    return (
      <button
        type="button"
        disabled={disabled}
        aria-label={label}
        title={`${label} (클릭: 1스텝 미세이동 · 길게 누르면 연속 이동)`}
        onPointerDown={(e) => handleNudgePointerDown(angleDeg, e)}
        onPointerUp={handleNudgePointerEnd}
        onPointerCancel={handleNudgePointerEnd}
        onLostPointerCapture={() => {
          if (nudgePointerIdRef.current !== null) {
            stopNudgeFromButton();
          }
        }}
        onKeyDown={(e) => {
          if (disabled || (e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
          e.preventDefault();
          clearNudgeTimer();
          // Keyboard nudge: mark it active (-1 = no pointer) so window blur / disabled state
          // stop it like a pointer nudge, and keep the heartbeat so a long hold isn't cut off
          // by the server's 3.5 s joystick watchdog.
          nudgePointerIdRef.current = -1;
          nudgeStartAtRef.current = Date.now();
          lastSendAtRef.current = Date.now();
          const rad = (angleDeg * Math.PI) / 180;
          const visualDist = Math.max(10, maxTravel * Math.min(0.65, fineSpeed + 0.2));
          setKnobOffset({
            x: Math.cos(rad) * visualDist,
            y: -Math.sin(rad) * visualDist,
          });
          const nextVec = { angleDeg, length: fineSpeed };
          lastVecRef.current = nextVec;
          setActive(true);
          setActiveNudgeAngle(angleDeg);
          setReadout(nextVec);
          void onStartStream(angleDeg, fineSpeed);
          startHeartbeat();
        }}
        onKeyUp={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          stopNudgeFromButton();
        }}
        onBlur={() => {
          // Focus left the arrow while a key was held (Tab, click elsewhere): stop moving.
          if (nudgePointerIdRef.current === -1) {
            stopNudgeFromButton();
          }
        }}
        className={`${arrowBtnSize} border flex items-center justify-center touch-none select-none transition-colors cursor-pointer disabled:opacity-45 ${
          isPressed ? act : ui.buttonIdle
        }`}
        style={{ borderRadius: '4px' }}
      >
        <Icon className={arrowIconSize} />
      </button>
    );
  };

  return (
    <div className="space-y-2 select-none">
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className={`font-semibold ${ui.textSecondary}`}>
          아날로그 조이스틱 (외곽 화살표 미세조정)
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

      <div className="flex items-center justify-center gap-2.5">
        {/* Analog Joystick + 4-Way Outer Fine Adjustment Arrows */}
        <div className="inline-grid grid-cols-[auto_auto_auto] grid-rows-[auto_auto_auto] items-center justify-items-center gap-1">
          <div className="col-start-2 row-start-1">
            {renderNudgeArrow(90, '고도+ 미세이동', ArrowUp)}
          </div>
          <div className="col-start-1 row-start-2">
            {renderNudgeArrow(180, '좌측(방위-) 미세이동', ArrowLeft)}
          </div>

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
            className={`col-start-2 row-start-2 relative rounded-full border touch-none transition-colors ${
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
                active ? `${act} duration-0` : `${ui.buttonIdle} duration-150`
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

          <div className="col-start-3 row-start-2">
            {renderNudgeArrow(0, '우측(방위+) 미세이동', ArrowRight)}
          </div>
          <div className="col-start-2 row-start-3">
            {renderNudgeArrow(270, '고도- 미세이동', ArrowDown)}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 min-w-[82px]">
          <div
            className={`px-2 py-1.5 border text-[10px] font-mono tabular-nums leading-snug ${ui.panel} ${ui.border}`}
            style={{ borderRadius: '4px' }}
          >
            <div className={ui.textMuted}>벡터 / 출력</div>
            <div className={`font-bold ${readout ? ui.accentText : ui.textPrimary}`}>
              {readout ? `${readout.angleDeg}° · ${Math.round(readout.length * 100)}%` : '정지 (0%)'}
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => setFineSpeedIdx((idx) => (idx + 1) % FINE_SPEED_STEPS.length)}
            title="4방향 화살표 미세조정 속도 순환 (1% / 5% / 10% / 15% / 20% / 40%)"
            className={`px-2 py-1 border text-[10px] font-mono tabular-nums font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            미세 {Math.round(fineSpeed * 100)}%
          </button>

          {onEmergencyStop && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                releaseStick(false);
                void onEmergencyStop();
              }}
              className={`px-2 py-1.5 border text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${act}`}
              style={{ borderRadius: '4px' }}
            >
              <Square className="w-3 h-3" />
              <span>즉시 정지</span>
            </button>
          )}
        </div>
      </div>

      {/* Fine Nudge Speed Step Presets (1% · 5% · 10% · 15% · 20% · 40%) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[9.5px]">
          <span className={ui.textMuted}>화살표 미세속도 전환</span>
          <span className={`font-mono tabular-nums ${ui.textSecondary}`}>
            {Math.round(fineSpeed * 100)}%
          </span>
        </div>
        <div className="grid grid-cols-6 gap-1" role="group" aria-label="미세조정 화살표 속도 선택">
          {FINE_SPEED_STEPS.map((step, idx) => {
            const activeStep = idx === fineSpeedIdx;
            const pct = Math.round(step * 100);
            return (
              <button
                key={pct}
                type="button"
                disabled={disabled}
                aria-pressed={activeStep}
                onClick={() => setFineSpeedIdx(idx)}
                className={`py-1 border font-mono tabular-nums text-[9.5px] font-semibold cursor-pointer disabled:opacity-45 transition-colors ${
                  activeStep ? act : ui.buttonIdle
                }`}
                style={{ borderRadius: '4px' }}
              >
                {pct}%
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
