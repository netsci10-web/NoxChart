import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronsLeft,
  ChevronsRight,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { ThemeMode } from '../types/astronomy';

type StepUnit = 'year' | 'month' | 'day' | 'hour' | 'minute' | 'second';

const STEP_UNIT_LABELS: Record<StepUnit, string> = {
  year: '년',
  month: '월',
  day: '일',
  hour: '시',
  minute: '분',
  second: '초',
};

const TIME_SPEED_STEPS = [
  -2592000, -864000, -432000, -86400, -14400, -3600, -900, -300, -60, -10, -1,
  1, 10, 60, 300, 900, 3600, 14400, 86400, 432000, 864000, 2592000,
];

function formatTimeRateBadge(rate: number): string {
  const sign = rate < 0 ? '-' : '';
  const abs = Math.abs(rate);
  let unitText: string;
  if (abs < 60) {
    unitText = `${abs}초`;
  } else if (abs < 3600) {
    unitText = `${Math.round(abs / 60)}분`;
  } else if (abs < 86400) {
    unitText = `${Math.round(abs / 3600)}시간`;
  } else {
    unitText = `${Math.round(abs / 86400)}일`;
  }
  return `${sign}x${abs}(${unitText})`;
}

function addStepUnit(baseMs: number, unit: StepUnit, delta: number): number {
  const d = new Date(baseMs);
  switch (unit) {
    case 'year': {
      const targetYear = d.getFullYear() + delta;
      const month = d.getMonth();
      const origDay = d.getDate();
      const maxDay = new Date(targetYear, month + 1, 0).getDate();
      d.setFullYear(targetYear, month, Math.min(origDay, maxDay));
      return d.getTime();
    }
    case 'month': {
      const origDay = d.getDate();
      const totalMonths = d.getFullYear() * 12 + d.getMonth() + delta;
      const targetYear = Math.floor(totalMonths / 12);
      const targetMonth = ((totalMonths % 12) + 12) % 12;
      const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
      d.setFullYear(targetYear, targetMonth, Math.min(origDay, maxDay));
      return d.getTime();
    }
    case 'day':
      d.setDate(d.getDate() + delta);
      return d.getTime();
    case 'hour':
      d.setHours(d.getHours() + delta);
      return d.getTime();
    case 'minute':
      d.setMinutes(d.getMinutes() + delta);
      return d.getTime();
    case 'second':
      d.setSeconds(d.getSeconds() + delta);
      return d.getTime();
  }
}

interface SimulatorTimeStepperProps {
  timestampMs: number;
  theme: ThemeMode;
  onChangeTimestamp: (nextMs: number) => void;
  /** Default playback rate (sim seconds per real second) when user starts acceleration */
  defaultRateSecPerSec?: number;
}

/**
 * Compact NoxChart-style date/time unit stepper with seconds
 * (`[-] [YYYY년 MM월 DD일  HH시 MM분 SS초] [+]`)
 * and integrated time acceleration/playback controls (`[배율] [<<] [▶/⏸] [↺] [>>]`).
 */
export function SimulatorTimeStepper({
  timestampMs,
  theme,
  onChangeTimestamp,
  defaultRateSecPerSec = 1,
}: SimulatorTimeStepperProps) {
  const [selectedUnit, setSelectedUnit] = useState<StepUnit>('hour');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [timeRateSecPerSec, setTimeRateSecPerSec] = useState<number>(defaultRateSecPerSec);

  // Keep latest props in refs for smooth playback timer without restarting interval on every tick
  const timestampRef = useRef<number>(timestampMs);
  timestampRef.current = timestampMs;
  const onChangeRef = useRef(onChangeTimestamp);
  onChangeRef.current = onChangeTimestamp;
  const rateRef = useRef<number>(timeRateSecPerSec);
  rateRef.current = timeRateSecPerSec;

  useEffect(() => {
    if (!isPlaying) return;
    let lastPerf = performance.now();
    const timer = window.setInterval(() => {
      const nowPerf = performance.now();
      const dtSec = Math.min(0.25, Math.max(0, (nowPerf - lastPerf) / 1000));
      lastPerf = nowPerf;
      const nextMs = Math.round(timestampRef.current + dtSec * rateRef.current * 1000);
      timestampRef.current = nextMs;
      onChangeRef.current(nextMs);
    }, 50);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const d = new Date(timestampMs);
  const parts: { unit: StepUnit; value: string; gapAfter?: boolean }[] = [
    { unit: 'year', value: String(d.getFullYear()) },
    { unit: 'month', value: String(d.getMonth() + 1).padStart(2, '0') },
    { unit: 'day', value: String(d.getDate()).padStart(2, '0'), gapAfter: true },
    { unit: 'hour', value: String(d.getHours()).padStart(2, '0') },
    { unit: 'minute', value: String(d.getMinutes()).padStart(2, '0') },
    { unit: 'second', value: String(d.getSeconds()).padStart(2, '0') },
  ];

  const stepUnit = (delta: number, unitOverride?: StepUnit) => {
    const unit = unitOverride ?? selectedUnit;
    onChangeTimestamp(addStepUnit(timestampMs, unit, delta));
  };

  const handleDecelerate = () => {
    const idx = TIME_SPEED_STEPS.findIndex((v) => v >= timeRateSecPerSec);
    const curIdx = idx === -1 ? TIME_SPEED_STEPS.length - 1 : idx;
    const nextIdx = Math.max(0, curIdx - 1);
    setTimeRateSecPerSec(TIME_SPEED_STEPS[nextIdx]);
    setIsPlaying(true);
  };

  const handleAccelerate = () => {
    const idx = TIME_SPEED_STEPS.findIndex((v) => v >= timeRateSecPerSec);
    const curIdx = idx === -1 ? TIME_SPEED_STEPS.length - 1 : idx;
    const nextIdx = Math.min(TIME_SPEED_STEPS.length - 1, curIdx + 1);
    setTimeRateSecPerSec(TIME_SPEED_STEPS[nextIdx]);
    setIsPlaying(true);
  };

  const handleResetRateAndNow = () => {
    setIsPlaying(false);
    setTimeRateSecPerSec(1);
    onChangeTimestamp(Date.now());
  };

  const activeUnitLabel = STEP_UNIT_LABELS[selectedUnit];
  const isRed = theme === 'red';
  const isWhite = theme === 'white';

  const btnCls = isRed
    ? 'bg-[#1A0505] border-red-900/70 text-red-200 hover:bg-red-950/70 hover:text-red-100'
    : isWhite
    ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
    : 'bg-[#0F172A] border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-cyan-300';

  const playBtnCls = isPlaying
    ? isRed
      ? 'bg-red-600 border-red-500 text-white'
      : isWhite
      ? 'bg-sky-600 border-sky-600 text-white'
      : 'bg-cyan-500 border-cyan-400 text-slate-950'
    : btnCls;

  const capsuleCls = isRed
    ? 'bg-[#0D0202] border-red-900/60'
    : isWhite
    ? 'bg-white border-slate-300'
    : 'bg-[#070D19] border-slate-800';

  const segActiveCls = isRed
    ? 'bg-red-600 border-red-500 text-white'
    : isWhite
    ? 'bg-sky-600 border-sky-600 text-white'
    : 'bg-cyan-500/90 border-cyan-400 text-slate-950';

  const segIdleCls = isRed
    ? 'text-red-200 border-transparent hover:bg-red-950/60'
    : isWhite
    ? 'text-slate-800 border-transparent hover:bg-slate-100'
    : 'text-cyan-200 border-transparent hover:bg-slate-800/80';

  const suffixIdleCls = isRed
    ? 'text-red-400/70'
    : isWhite
    ? 'text-slate-400'
    : 'text-slate-500';

  const speedBadgeCls = isRed
    ? 'bg-[#0D0202] border-red-800/80 text-red-200'
    : isWhite
    ? 'bg-white border-sky-500/70 text-sky-700'
    : 'bg-[#070D19] border-cyan-500/60 text-cyan-300';

  return (
    <div className="space-y-1.5 select-none">
      {/* Row 1: [-] [YYYY년 MM월 DD일  HH시 MM분 SS초] [+] */}
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => stepUnit(-1)}
          title={`선택 단위(${activeUnitLabel}) -1`}
          aria-label={`선택 단위 ${activeUnitLabel} 감소`}
          className={`h-6 w-6 rounded border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${btnCls}`}
        >
          <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
        </button>

        <div
          className={`flex-1 min-w-0 flex items-center justify-center gap-0 px-0.5 py-0.5 rounded border font-mono text-[10.5px] font-bold tabular-nums leading-tight overflow-hidden ${capsuleCls}`}
          role="group"
          aria-label="시뮬레이터 날짜 및 시각 단위 선택"
        >
          {parts.map((part) => {
            const isSelected = selectedUnit === part.unit;
            const unitLabel = STEP_UNIT_LABELS[part.unit];
            return (
              <React.Fragment key={part.unit}>
                <button
                  type="button"
                  onClick={() => setSelectedUnit(part.unit)}
                  onWheel={(e) => {
                    e.preventDefault();
                    setSelectedUnit(part.unit);
                    stepUnit(e.deltaY < 0 ? 1 : -1, part.unit);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp' || e.key === '+') {
                      e.preventDefault();
                      stepUnit(1, part.unit);
                    } else if (e.key === 'ArrowDown' || e.key === '-') {
                      e.preventDefault();
                      stepUnit(-1, part.unit);
                    }
                  }}
                  aria-pressed={isSelected}
                  title={`${unitLabel} 선택 (클릭 후 +/- 또는 휠로 조절)`}
                  className={`px-[3px] py-0.5 rounded border transition-colors inline-flex items-baseline gap-[0.5px] cursor-pointer whitespace-nowrap ${
                    isSelected ? segActiveCls : segIdleCls
                  }`}
                >
                  <span>{part.value}</span>
                  <span
                    className={`font-sans text-[8.5px] font-medium ${
                      isSelected ? 'opacity-80' : suffixIdleCls
                    }`}
                  >
                    {unitLabel}
                  </span>
                </button>
                {part.gapAfter && (
                  <span className="w-1 inline-block shrink-0" aria-hidden="true" />
                )}
              </React.Fragment>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => stepUnit(1)}
          title={`선택 단위(${activeUnitLabel}) +1`}
          aria-label={`선택 단위 ${activeUnitLabel} 증가`}
          className={`h-6 w-6 rounded border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${btnCls}`}
        >
          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
        </button>
      </div>

      {/* Row 2: Time Acceleration & Playback Bar [speed badge] [<<] [▶/⏸] [↺] [>>] */}
      <div className="flex items-center justify-between gap-1.5">
        <div
          title="현재 시뮬레이터 시간 가감속 배율 (<< / >> 버튼으로 조절)"
          className={`flex-1 min-w-0 h-6 px-2 rounded border flex items-center justify-center font-mono text-[10px] font-semibold tabular-nums whitespace-nowrap transition-opacity ${speedBadgeCls} ${
            isPlaying ? 'opacity-100' : 'opacity-80'
          }`}
        >
          {formatTimeRateBadge(timeRateSecPerSec)}
          {!isPlaying && <span className="ml-1 font-sans text-[9px] opacity-65">· 정지</span>}
        </div>

        <div
          className={`flex items-center gap-0.5 px-1 py-0.5 rounded border shrink-0 ${capsuleCls}`}
          role="group"
          aria-label="시뮬레이터 시간 가감속 및 재생 조절"
        >
          <button
            type="button"
            onClick={handleDecelerate}
            title="감속 / 역방향 가속"
            aria-label="감속"
            className={`h-5 w-6 rounded border flex items-center justify-center transition-colors cursor-pointer ${btnCls}`}
          >
            <ChevronsLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying((v) => !v)}
            title={isPlaying ? '재생 일시정지' : '가속 재생 시작'}
            aria-label={isPlaying ? '정지' : '재생'}
            className={`h-5 w-7 rounded border flex items-center justify-center transition-colors cursor-pointer ${playBtnCls}`}
          >
            {isPlaying ? (
              <Pause className="w-3 h-3 fill-current" />
            ) : (
              <Play className="w-3 h-3 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={handleResetRateAndNow}
            title="현재 시각 및 1배속으로 복귀"
            aria-label="현재 시각 및 1배속 복귀"
            className={`h-5 w-6 rounded border flex items-center justify-center transition-colors cursor-pointer ${btnCls}`}
          >
            <RotateCcw className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={handleAccelerate}
            title="가속 (속도 증가)"
            aria-label="가속"
            className={`h-5 w-6 rounded border flex items-center justify-center transition-colors cursor-pointer ${btnCls}`}
          >
            <ChevronsRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
