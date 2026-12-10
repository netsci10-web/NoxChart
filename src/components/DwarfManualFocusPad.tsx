import React, { useEffect, useRef, useState } from 'react';
import { ChevronsLeft, ChevronsRight, Focus, Loader2, Minus, Plus, Square } from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import { getUiTheme } from '../utils/themeClasses';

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
  // Default to ultra-fine speed (1 = ~1.3 steps/sec with hardware ACK + 620ms mechanical settle)
  const [holdSpeed, setHoldSpeed] = useState<1 | 2 | 3>(1);
  const [holdingDir, setHoldingDir] = useState<'near' | 'far' | null>(null);
  const [steppingBusy, setSteppingBusy] = useState(false);
  const [targetPosInput, setTargetPosInput] = useState('');
  const hasSeededInputRef = useRef(false);
  const activeHoldRef = useRef<'near' | 'far' | null>(null);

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

  const handleMoveToTarget = async () => {
    if (!onMoveToFocusPosition || disabled || steppingBusy || holdingDir || focusMoving) return;
    const parsed = Number(targetPosInput.trim());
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
  const maxBarScale = focusPosition !== null && focusPosition > 1000 ? 5000 : 1000;
  const focusPct =
    focusPosition !== null
      ? Math.max(0, Math.min(100, (focusPosition / maxBarScale) * 100))
      : null;
  const parsedTarget =
    targetPosInput.trim() === '' ? NaN : Number(targetPosInput.trim());
  const isTargetValid =
    Number.isFinite(parsedTarget) && parsedTarget >= 0 && parsedTarget <= 5000;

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

      {focusPct !== null && (
        <div
          className={`w-full h-1.5 overflow-hidden border ${ui.border} bg-black/30`}
          style={{ borderRadius: '2px' }}
          title={`현재 초점 스텝 위치: ${focusPosition} / ${maxBarScale}`}
        >
          <div
            className="h-full transition-all duration-150"
            style={{
              width: `${focusPct}%`,
              background:
                theme === 'red'
                  ? '#ef4444'
                  : theme === 'white'
                  ? '#1d4ed8'
                  : '#38bdf8',
            }}
          />
        </div>
      )}

      {/* One row: discrete step buttons (hardware-ACK verified per step) + numeric target move */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={disabled || isPhysicallyMoving}
          onClick={() => void handleDiscreteStep('near', 5)}
          title="근거리(Near) 방향 -5 스텝 (매 스텝 기계 완료 확인 후 이동)"
          className={`flex-1 min-w-0 py-1 border font-mono text-[10px] font-semibold flex items-center justify-center gap-0.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          <span>-5</span>
        </button>
        <button
          type="button"
          disabled={disabled || isPhysicallyMoving}
          onClick={() => void handleDiscreteStep('near', 1)}
          title="근거리(Near) 방향 -1 정밀 스텝"
          className={`flex-1 min-w-0 py-1 border font-mono text-[10px] font-semibold flex items-center justify-center gap-0.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          <Minus className="w-2.5 h-2.5" />
          <span>1</span>
        </button>
        <button
          type="button"
          disabled={disabled || isPhysicallyMoving}
          onClick={() => void handleDiscreteStep('far', 1)}
          title="원거리(Far) 방향 +1 정밀 스텝"
          className={`flex-1 min-w-0 py-1 border font-mono text-[10px] font-semibold flex items-center justify-center gap-0.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          <Plus className="w-2.5 h-2.5" />
          <span>1</span>
        </button>
        <button
          type="button"
          disabled={disabled || isPhysicallyMoving}
          onClick={() => void handleDiscreteStep('far', 5)}
          title="원거리(Far) 방향 +5 스텝 (매 스텝 기계 완료 확인 후 이동)"
          className={`flex-1 min-w-0 py-1 border font-mono text-[10px] font-semibold flex items-center justify-center gap-0.5 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
          style={{ borderRadius: '4px' }}
        >
          <span>+5</span>
        </button>

      {/* Numeric Target Position Move Input */}
      {onMoveToFocusPosition && (
        <>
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
            title="목표 초점 위치 (0~5000)"
            aria-label="목표 초점 위치 숫자 입력"
            className={`w-14 shrink-0 px-1.5 py-1 border font-mono text-[10.5px] tabular-nums disabled:opacity-55 ${ui.input}`}
            style={{ borderRadius: '4px' }}
          />
          {focusMoving ? (
            <button
              type="button"
              onClick={() => {
                activeHoldRef.current = null;
                setHoldingDir(null);
                void onStopContinuousFocus();
              }}
              title="초점 이동 정지"
              className={`shrink-0 px-2 py-1 border text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${ui.buttonActive}`}
              style={{ borderRadius: '4px' }}
            >
              <Square className="w-2.5 h-2.5" />
              <span>정지</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled || isPhysicallyMoving || !isTargetValid}
              onClick={() => void handleMoveToTarget()}
              title="입력한 초점 위치 숫자까지 자동으로 한 스텝씩 정확히 이동합니다"
              className={`shrink-0 px-2 py-1 border text-[10px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              이동
            </button>
          )}
        </>
      )}
      </div>

      {/* Hardware-Paced Press-and-Hold Near / Far Controls */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={disabled || steppingBusy || focusMoving}
          onPointerDown={(e) => handleHoldDown('near', e)}
          onPointerUp={handleHoldUp}
          onPointerCancel={handleHoldUp}
          onLostPointerCapture={releaseHold}
          title="누르고 있는 동안 한 스텝씩 기계 응답을 확인하며 근거리(Near)로 천천히 이동"
          className={`py-1.5 px-2 border text-[10px] font-semibold flex items-center justify-center gap-1 select-none touch-none cursor-pointer disabled:opacity-45 ${
            holdingDir === 'near' ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '4px' }}
        >
          <ChevronsLeft className="w-3.5 h-3.5 shrink-0" />
          <span>Near (홀드)</span>
        </button>
        <button
          type="button"
          disabled={disabled || steppingBusy || focusMoving}
          onPointerDown={(e) => handleHoldDown('far', e)}
          onPointerUp={handleHoldUp}
          onPointerCancel={handleHoldUp}
          onLostPointerCapture={releaseHold}
          title="누르고 있는 동안 한 스텝씩 기계 응답을 확인하며 원거리(Far)로 천천히 이동"
          className={`py-1.5 px-2 border text-[10px] font-semibold flex items-center justify-center gap-1 select-none touch-none cursor-pointer disabled:opacity-45 ${
            holdingDir === 'far' ? ui.buttonActive : ui.buttonIdle
          }`}
          style={{ borderRadius: '4px' }}
        >
          <span>Far (홀드)</span>
          <ChevronsRight className="w-3.5 h-3.5 shrink-0" />
        </button>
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
                holdSpeed === spd ? ui.buttonActive : ui.buttonIdle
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
                void onStopContinuousFocus();
              }}
              className={`px-1.5 py-0.5 border font-semibold flex items-center gap-0.5 cursor-pointer ${ui.buttonActive}`}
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
                className={`px-1.5 py-0.5 border font-semibold flex items-center gap-0.5 cursor-pointer ${ui.buttonActive}`}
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
