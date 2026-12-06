import React, { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { ThemeMode } from '../types/astronomy';

type StepUnit = 'year' | 'month' | 'day' | 'hour' | 'minute';

const STEP_UNIT_LABELS: Record<StepUnit, string> = {
  year: '년',
  month: '월',
  day: '일',
  hour: '시',
  minute: '분',
};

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
  }
}

interface SimulatorTimeStepperProps {
  timestampMs: number;
  theme: ThemeMode;
  onChangeTimestamp: (nextMs: number) => void;
}

/**
 * Compact NoxChart-style click-to-select date/time unit stepper ([-] [YYYY년 MM월 DD일 HH시 MM분] [+])
 * supporting button clicks, mouse wheel, and keyboard arrows.
 */
export function SimulatorTimeStepper({
  timestampMs,
  theme,
  onChangeTimestamp,
}: SimulatorTimeStepperProps) {
  const [selectedUnit, setSelectedUnit] = useState<StepUnit>('hour');

  const d = new Date(timestampMs);
  const parts: { unit: StepUnit; value: string; gapAfter?: boolean }[] = [
    { unit: 'year', value: String(d.getFullYear()) },
    { unit: 'month', value: String(d.getMonth() + 1).padStart(2, '0') },
    { unit: 'day', value: String(d.getDate()).padStart(2, '0'), gapAfter: true },
    { unit: 'hour', value: String(d.getHours()).padStart(2, '0') },
    { unit: 'minute', value: String(d.getMinutes()).padStart(2, '0') },
  ];

  const stepUnit = (delta: number, unitOverride?: StepUnit) => {
    const unit = unitOverride ?? selectedUnit;
    onChangeTimestamp(addStepUnit(timestampMs, unit, delta));
  };

  const activeUnitLabel = STEP_UNIT_LABELS[selectedUnit];
  const isRed = theme === 'red';
  const isWhite = theme === 'white';

  const btnCls = isRed
    ? 'bg-[#1A0505] border-red-900/70 text-red-200 hover:bg-red-950/70 hover:text-red-100'
    : isWhite
    ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
    : 'bg-[#0F172A] border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-cyan-300';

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

  return (
    <div className="flex items-center justify-between gap-1 select-none">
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
        className={`flex-1 min-w-0 flex items-center justify-center gap-0.5 px-1 py-0.5 rounded border font-mono text-[11px] font-bold tabular-nums leading-tight overflow-hidden ${capsuleCls}`}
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
                className={`px-1 py-0.5 rounded border transition-colors inline-flex items-baseline gap-[1px] cursor-pointer whitespace-nowrap ${
                  isSelected ? segActiveCls : segIdleCls
                }`}
              >
                <span>{part.value}</span>
                <span
                  className={`font-sans text-[9px] font-medium ${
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
  );
}
