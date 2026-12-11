import React, { useEffect, useRef, useState } from 'react';
import { ChevronsLeft, ChevronsRight, Focus, Loader2, Square } from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import { getNightActiveClass, getUiTheme } from '../utils/themeClasses';

export interface DwarfManualFocusPadProps {
  theme: ThemeMode;
  disabled?: boolean;
  compact?: boolean;
  focusPosition: number | null;
  focusMoving?: boolean;
  autofocusState?: number;
  isLiveStacking?: boolean;
  onStepFocus: (direction: 'near' | 'far', steps?: number) => Promise<boolean | void>;
  onStartContinuousFocus: (direction: 'near' | 'far', speed?: number) => Promise<void>;
  onStopContinuousFocus: () => Promise<void>;
  onMoveToFocusPosition?: (targetPosition: number) => Promise<boolean | void>;
  onRunAutofocus?: (fast: boolean) => Promise<boolean>;
  onStopAutofocus?: () => Promise<boolean>;
}

export function DwarfManualFocusPad({
  theme,
  disabled = false,
  compact = false,
  focusPosition,
  focusMoving = false,
  autofocusState = 0,
  isLiveStacking = false,
  onStepFocus,
  onStartContinuousFocus,
  onStopContinuousFocus,
  onMoveToFocusPosition,
  onRunAutofocus,
  onStopAutofocus,
}: DwarfManualFocusPadProps) {
  const ui = getUiTheme(theme);
  const act = getNightActiveClass(theme);
  // Default to ultra-fine speed (1 = ~1.3 steps/sec with hardware ACK + 620ms mechanical settle)
  const [holdSpeed, setHoldSpeed] = useState<1 | 2 | 3>(1);
  const [holdingDir, setHoldingDir] = useState<'near' | 'far' | null>(null);
  const [steppingBusy, setSteppingBusy] = useState(false);
  const [targetPosInput, setTargetPosInput] = useState('');
  const [dragPreviewPos, setDragPreviewPos] = useState<number | null>(null);
  const hasSeededInputRef = useRef(false);
  const activeHoldRef = useRef<'near' | 'far' | null>(null);
  const sliderTrackRef = useRef<HTMLDivElement | null>(null);
  const sliderDraggingRef = useRef(false);
  const dragPreviewPosRef = useRef<number | null>(null);

  useEffect(() => {
    if (focusPosition !== null && !hasSeededInputRef.current) {
      hasSeededInputRef.current = true;
      setTargetPosInput(String(focusPosition));
    }
  }, [focusPosition]);

  const releaseHold = () => {
    if (!activeHoldRef.current) return;
    activeHoldRef.current = null;
    setHoldingDir(null);
    void onStopContinuousFocus();
  };

  useEffect(() => {
    const onBlur = () => {
      if (activeHoldRef.current) {
        activeHoldRef.current = null;
        setHoldingDir(null);
        void onStopContinuousFocus();
      }
      if (sliderDraggingRef.current) {
        sliderDraggingRef.current = false;
        dragPreviewPosRef.current = null;
        setDragPreviewPos(null);
      }
    };
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      if (activeHoldRef.current) {
        activeHoldRef.current = null;
        void onStopContinuousFocus();
      }
    };
  }, [onStopContinuousFocus]);

  const handleDiscreteStep = async (dir: 'near' | 'far', steps: number) => {
    if (disabled || steppingBusy || holdingDir || focusMoving) return;
    setSteppingBusy(true);
    try {
      await onStepFocus(dir, steps);
    } finally {
      setSteppingBusy(false);
    }
  };

  const handleMoveToTarget = async (explicitTarget?: number) => {
    if (!onMoveToFocusPosition || disabled || steppingBusy || holdingDir || focusMoving) return;
    const parsed =
      explicitTarget !== undefined ? explicitTarget : Number(targetPosInput.trim());
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(0, Math.min(5000, Math.round(parsed)));
    setTargetPosInput(String(clamped));
    await onMoveToFocusPosition(clamped);
  };

  const handleHoldDown = (
    dir: 'near' | 'far',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (disabled || steppingBusy || focusMoving) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    activeHoldRef.current = dir;
    setHoldingDir(dir);
    void onStartContinuousFocus(dir, holdSpeed);
  };

  const handleHoldUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    releaseHold();
  };

  const isPhysicallyMoving = focusMoving || steppingBusy || holdingDir !== null;

  // When a move ends — finished, stopped half-way, or a hold released — show where the focuser
  // really is: the target box takes the current position. The scope's last position report
  // can arrive just after the stop, so keep following it for a moment.
  const wasMovingRef = useRef(false);
  const followPositionUntilRef = useRef(0);
  useEffect(() => {
    if (wasMovingRef.current && !isPhysicallyMoving) {
      followPositionUntilRef.current = Date.now() + 2500;
      if (focusPosition !== null && !sliderDraggingRef.current) {
        setTargetPosInput(String(focusPosition));
      }
    }
    wasMovingRef.current = isPhysicallyMoving;
  }, [isPhysicallyMoving, focusPosition]);
  useEffect(() => {
    if (
      focusPosition !== null &&
      !isPhysicallyMoving &&
      !sliderDraggingRef.current &&
      Date.now() < followPositionUntilRef.current
    ) {
      setTargetPosInput(String(focusPosition));
    }
  }, [focusPosition, isPhysicallyMoving]);
  const maxBarScale = focusPosition !== null && focusPosition > 1000 ? 5000 : 1000;
  const canSlide = Boolean(onMoveToFocusPosition) && !disabled && !isPhysicallyMoving;

  const computeSliderPositionFromClientX = (clientX: number): number | null => {
    const track = sliderTrackRef.current;
    if (!track) return null;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(ratio * maxBarScale);
  };

  const handleSliderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canSlide || e.button !== 0) return;
    const nextPos = computeSliderPositionFromClientX(e.clientX);
    if (nextPos === null) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    sliderDraggingRef.current = true;
    dragPreviewPosRef.current = nextPos;
    setDragPreviewPos(nextPos);
    setTargetPosInput(String(nextPos));
  };

  const handleSliderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!sliderDraggingRef.current) return;
    const nextPos = computeSliderPositionFromClientX(e.clientX);
    if (nextPos === null) return;
    dragPreviewPosRef.current = nextPos;
    setDragPreviewPos(nextPos);
    setTargetPosInput(String(nextPos));
  };

  const handleSliderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!sliderDraggingRef.current) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const finalPos =
      computeSliderPositionFromClientX(e.clientX) ?? dragPreviewPosRef.current;
    sliderDraggingRef.current = false;
    dragPreviewPosRef.current = null;
    setDragPreviewPos(null);
    if (finalPos !== null && (focusPosition === null || finalPos !== focusPosition)) {
      void handleMoveToTarget(finalPos);
    }
  };

  const handleSliderPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!sliderDraggingRef.current) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    sliderDraggingRef.current = false;
    dragPreviewPosRef.current = null;
    setDragPreviewPos(null);
  };

  const isDraggingSlider = dragPreviewPos !== null;
  const activeDisplayPos = dragPreviewPos !== null ? dragPreviewPos : focusPosition;
  const actualFocusPct =
    focusPosition !== null
      ? Math.max(0, Math.min(100, (focusPosition / maxBarScale) * 100))
      : null;
  const displayPct =
    activeDisplayPos !== null
      ? Math.max(0, Math.min(100, (activeDisplayPos / maxBarScale) * 100))
      : null;
  const parsedTarget =
    targetPosInput.trim() === '' ? NaN : Number(targetPosInput.trim());
  const isTargetValid =
    Number.isFinite(parsedTarget) && parsedTarget >= 0 && parsedTarget <= 5000;

  const barAccentColor =
    theme === 'red' ? '#ef4444' : theme === 'white' ? '#1d4ed8' : '#38bdf8';

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex items-center justify-between gap-1.5">
        <span
          className={`font-semibold flex items-center gap-1 ${
            compact ? 'text-[10px]' : 'text-[10.5px]'
          } ${ui.textSecondary}`}
        >
          <Focus className="w-3 h-3 shrink-0" />
          <span>수동 초점 (기계 확인)</span>
        </span>
        <div className="flex items-center gap-1.5">
          {isPhysicallyMoving && (
            <span className="inline-flex items-center gap-0.5 text-[9.5px] font-mono text-amber-400">
              <Loader2 className="w-2.5 h-2.5 animate-spin" />
              <span>이동 중</span>
            </span>
          )}
          <span className={`font-mono tabular-nums ${compact ? 'text-[10px]' : 'text-[10.5px]'} ${ui.textPrimary}`}>
            위치: <strong>{focusPosition !== null ? focusPosition : '—'}</strong>
          </span>
        </div>
      </div>

      {/* Interactive Focus Position Slider Bar: Click or Drag-and-Release to Move */}
      <div className="flex items-end gap-1.5">
        <span
          className={`font-mono text-[9.5px] tabular-nums leading-none pb-[2px] shrink-0 ${ui.textMuted}`}
        >
          0
        </span>
        <div className="relative flex-1 min-w-0 pt-5">
          {displayPct !== null && activeDisplayPos !== null && (
            <div
              className={`absolute top-0 pointer-events-none ${
                isDraggingSlider ? '' : 'transition-all duration-150'
              }`}
              style={{
                left: `${displayPct}%`,
                transform: `translateX(-${displayPct}%)`,
              }}
            >
              <span
                className={`inline-block px-1 py-px font-mono text-[9.5px] font-bold tabular-nums leading-tight border ${
                  isDraggingSlider
                    ? 'bg-amber-950/95 border-amber-400 text-amber-200'
                    : theme === 'red'
                    ? 'bg-red-950/95 border-red-500/70 text-red-200'
                    : theme === 'white'
                    ? 'bg-blue-700 border-blue-800 text-white'
                    : 'bg-sky-950/95 border-sky-400/70 text-sky-200'
                }`}
                style={{ borderRadius: '3px' }}
              >
                {activeDisplayPos}
              </span>
            </div>
          )}

          <div
            ref={sliderTrackRef}
            role="slider"
            aria-label="초점 위치 슬라이더 (클릭 또는 드래그하여 이동)"
            aria-valuemin={0}
            aria-valuemax={maxBarScale}
            aria-valuenow={activeDisplayPos ?? undefined}
            aria-disabled={!canSlide}
            onPointerDown={handleSliderPointerDown}
            onPointerMove={handleSliderPointerMove}
            onPointerUp={handleSliderPointerUp}
            onPointerCancel={handleSliderPointerCancel}
            className={`relative w-full py-1.5 -my-1.5 select-none touch-none ${
              canSlide
                ? isDraggingSlider
                  ? 'cursor-grabbing'
                  : 'cursor-pointer'
                : 'cursor-default opacity-75'
            }`}
            title={
              canSlide
                ? `클릭하거나 드래그해서 놓으면 해당 초점 위치로 이동합니다 (${focusPosition ?? '—'} / ${maxBarScale})`
                : focusPosition !== null
                ? `현재 초점 스텝 위치: ${focusPosition} / ${maxBarScale}`
                : `초점 범위: 0 ~ ${maxBarScale}`
            }
          >
            <div
              className={`relative w-full h-2 border ${ui.border} bg-black/30`}
              style={{ borderRadius: '2px' }}
            >
              {displayPct !== null && (
                <div
                  className={`h-full ${isDraggingSlider ? '' : 'transition-all duration-150'}`}
                  style={{
                    width: `${displayPct}%`,
                    background: isDraggingSlider ? '#f59e0b' : barAccentColor,
                  }}
                />
              )}

              {/* Subtle ghost reference of actual focus position while dragging to a new target */}
              {isDraggingSlider && actualFocusPct !== null && (
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1 h-2.5 bg-white/55 pointer-events-none"
                  style={{ left: `${actualFocusPct}%`, borderRadius: '1px' }}
                />
              )}

              {/* Draggable current/target position handle */}
              {displayPct !== null && (
                <div
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-3.5 border shadow-sm ${
                    isDraggingSlider
                      ? 'scale-110 border-amber-950'
                      : 'border-black/70 transition-all duration-150'
                  }`}
                  style={{
                    left: `${displayPct}%`,
                    background: isDraggingSlider
                      ? '#fde68a'
                      : theme === 'red'
                      ? '#fca5a5'
                      : theme === 'white'
                      ? '#1e40af'
                      : '#e0f2fe',
                    borderRadius: '2px',
                  }}
                />
              )}
            </div>
          </div>
        </div>
        <span
          className={`font-mono text-[9.5px] tabular-nums leading-none pb-[2px] shrink-0 ${ui.textMuted}`}
        >
          {maxBarScale}
        </span>
      </div>

      {/* Single Row: Near | -5 | -1 | [Direct Target Input] | +1 | +5 | Far | Move/Stop */}
      <div className="flex items-stretch gap-[3px]">
        <button
          type="button"
          disabled={disabled || steppingBusy || focusMoving}
          onPointerDown={(e) => handleHoldDown('near', e)}
          onPointerUp={handleHoldUp}
          onPointerCancel={handleHoldUp}
          onLostPointerCapture={releaseHold}
          title="누르고 있는 동안 한 스텝씩 기계 응답을 확인하며 근거리(Near)로 연속 이동"
          className={`flex-[1.35] min-w-0 py-1 px-1 border text-[9.5px] font-semibold flex items-center justify-center gap-0.5 select-none touch-none cursor-pointer whitespace-nowrap disabled:opacity-45 ${
            holdingDir === 'near' ? act : ui.buttonIdle
          }`}
          style={{ borderRadius: '4px' }}
        >
          <ChevronsLeft className="w-3 h-3 shrink-0" />
          <span>Near</span>
        </button>

        <button
          type="button"
          disabled={disabled || isPhysicallyMoving}
          onClick={() => void handleDiscreteStep('near', 5)}
          title="근거리(Near) 방향 -5 스텝 (매 스텝 기계 완료 확인 후 이동)"
          className={`flex-1 min-w-0 py-1 px-0.5 border font-mono text-[10px] font-semibold flex items-center justify-center cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          -5
        </button>

        <button
          type="button"
          disabled={disabled || isPhysicallyMoving}
          onClick={() => void handleDiscreteStep('near', 1)}
          title="근거리(Near) 방향 -1 정밀 스텝"
          className={`flex-1 min-w-0 py-1 px-0.5 border font-mono text-[10px] font-semibold flex items-center justify-center cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          -1
        </button>

        {/* Center: Direct Numeric Target Position Input */}
        {onMoveToFocusPosition && (
          <input
            type="number"
            min={0}
            max={5000}
            step={1}
            disabled={disabled || isPhysicallyMoving}
            value={targetPosInput}
            onChange={(e) => setTargetPosInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleMoveToTarget();
              }
            }}
            placeholder="목표"
            title="목표 초점 위치 (0~5000) 입력 후 Enter 또는 이동 클릭"
            aria-label="목표 초점 위치 숫자 입력"
            className={`${
              compact ? 'w-11' : 'w-12'
            } shrink-0 px-1 py-1 border text-center font-mono text-[10px] tabular-nums disabled:opacity-55 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${ui.input}`}
            style={{ borderRadius: '4px' }}
          />
        )}

        <button
          type="button"
          disabled={disabled || isPhysicallyMoving}
          onClick={() => void handleDiscreteStep('far', 1)}
          title="원거리(Far) 방향 +1 정밀 스텝"
          className={`flex-1 min-w-0 py-1 px-0.5 border font-mono text-[10px] font-semibold flex items-center justify-center cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          +1
        </button>

        <button
          type="button"
          disabled={disabled || isPhysicallyMoving}
          onClick={() => void handleDiscreteStep('far', 5)}
          title="원거리(Far) 방향 +5 스텝 (매 스텝 기계 완료 확인 후 이동)"
          className={`flex-1 min-w-0 py-1 px-0.5 border font-mono text-[10px] font-semibold flex items-center justify-center cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          +5
        </button>

        <button
          type="button"
          disabled={disabled || steppingBusy || focusMoving}
          onPointerDown={(e) => handleHoldDown('far', e)}
          onPointerUp={handleHoldUp}
          onPointerCancel={handleHoldUp}
          onLostPointerCapture={releaseHold}
          title="누르고 있는 동안 한 스텝씩 기계 응답을 확인하며 원거리(Far)로 연속 이동"
          className={`flex-[1.35] min-w-0 py-1 px-1 border text-[9.5px] font-semibold flex items-center justify-center gap-0.5 select-none touch-none cursor-pointer whitespace-nowrap disabled:opacity-45 ${
            holdingDir === 'far' ? act : ui.buttonIdle
          }`}
          style={{ borderRadius: '4px' }}
        >
          <span>Far</span>
          <ChevronsRight className="w-3 h-3 shrink-0" />
        </button>

        {/* Move / Stop button placed after Far */}
        {onMoveToFocusPosition &&
          (focusMoving ? (
            <button
              type="button"
              onClick={() => {
                activeHoldRef.current = null;
                setHoldingDir(null);
                sliderDraggingRef.current = false;
                dragPreviewPosRef.current = null;
                setDragPreviewPos(null);
                void onStopContinuousFocus();
              }}
              title="초점 이동 정지"
              className={`shrink-0 px-1.5 py-1 border text-[9.5px] font-semibold flex items-center gap-0.5 cursor-pointer whitespace-nowrap ${act}`}
              style={{ borderRadius: '4px' }}
            >
              <Square className="w-2.5 h-2.5 shrink-0" />
              <span>정지</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled || isPhysicallyMoving || !isTargetValid}
              onClick={() => void handleMoveToTarget()}
              title="입력한 초점 위치 숫자까지 자동으로 한 스텝씩 정확히 이동합니다"
              className={`shrink-0 px-1.5 py-1 border text-[9.5px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              이동
            </button>
          ))}
      </div>

      {/* Hold Speed & Immediate Stop / Quick AF */}
      <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px]">
        <div className="flex items-center gap-1">
          <span className={ui.textMuted}>홀드 속도:</span>
          {([1, 2, 3] as const).map((spd) => (
            <button
              key={spd}
              type="button"
              disabled={disabled}
              onClick={() => setHoldSpeed(spd)}
              title={
                spd === 1
                  ? '초미세 (약 1.3스텝/초 · 천체 별상 정밀 초점 권장)'
                  : spd === 2
                  ? '미세 (약 2.2스텝/초)'
                  : '보통 (약 3.5스텝/초)'
              }
              className={`px-1.5 py-0.5 border font-mono cursor-pointer disabled:opacity-45 ${
                holdSpeed === spd ? act : ui.buttonIdle
              }`}
              style={{ borderRadius: '3px' }}
            >
              {spd === 1 ? '초미세' : spd === 2 ? '미세' : '보통'}
            </button>
          ))}
          {isPhysicallyMoving && (
            <button
              type="button"
              onClick={() => {
                activeHoldRef.current = null;
                setHoldingDir(null);
                sliderDraggingRef.current = false;
                dragPreviewPosRef.current = null;
                setDragPreviewPos(null);
                void onStopContinuousFocus();
              }}
              className={`px-1.5 py-0.5 border font-semibold flex items-center gap-0.5 cursor-pointer ${act}`}
              style={{ borderRadius: '3px' }}
            >
              <Square className="w-2.5 h-2.5" />
              <span>정지</span>
            </button>
          )}
        </div>

        {(onRunAutofocus || onStopAutofocus) && (
          <div className="flex items-center gap-1">
            {autofocusState === 1 && onStopAutofocus ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => void onStopAutofocus()}
                className={`px-1.5 py-0.5 border font-semibold flex items-center gap-0.5 cursor-pointer ${act}`}
                style={{ borderRadius: '3px' }}
              >
                <Square className="w-2.5 h-2.5" />
                <span>AF 중단</span>
              </button>
            ) : (
              onRunAutofocus && (
                <>
                  <button
                    type="button"
                    disabled={disabled || isPhysicallyMoving}
                    onClick={() => void onRunAutofocus(false)}
                    className={`px-1.5 py-0.5 border font-medium cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                    style={{ borderRadius: '3px' }}
                  >
                    정밀 AF
                  </button>
                  <button
                    type="button"
                    disabled={disabled || isPhysicallyMoving}
                    onClick={() => void onRunAutofocus(true)}
                    className={`px-1.5 py-0.5 border font-medium cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                    style={{ borderRadius: '3px' }}
                  >
                    빠른 AF
                  </button>
                </>
              )
            )}
          </div>
        )}
      </div>

      {isLiveStacking && (
        <div className={`text-[9.5px] leading-snug ${ui.accentText}`}>
          • 라이브 스태킹 중에도 한 스텝씩 기계 동작을 확인하며 정밀 초점을 맞출 수 있습니다.
        </div>
      )}
    </div>
  );
}
