import React, { useState } from 'react';
import { Compass } from 'lucide-react';
import type { ThemeMode } from '../types/astronomy';
import { getNightActiveClass, getUiTheme } from '../utils/themeClasses';

const PRESETS: Array<{ label: string; az: number }> = [
  { label: '북', az: 0 },
  { label: '동', az: 90 },
  { label: '남', az: 180 },
  { label: '서', az: 270 },
];

interface DwarfAngleSetPanelProps {
  theme: ThemeMode;
  disabled?: boolean;
  busy?: boolean;
  /** Estimated current azimuth / altitude, shown as a hint (null when unknown). */
  currentAzDeg?: number | null;
  currentAltDeg?: number | null;
  onSet: (azDeg: number, altDeg: number) => Promise<boolean> | Promise<unknown>;
}

/**
 * "Set the current direction": tell NoxChart which azimuth / altitude the scope points at now.
 * Used when the rotation axis cannot report its angle (origin reset fails with -14511 / -14520),
 * e.g. level the scope, point it north and press 설정 with 방위 0° · 고도 0°.
 */
export function DwarfAngleSetPanel({
  theme,
  disabled = false,
  busy = false,
  currentAzDeg = null,
  currentAltDeg = null,
  onSet,
}: DwarfAngleSetPanelProps) {
  const ui = getUiTheme(theme);
  const act = getNightActiveClass(theme);
  const [az, setAz] = useState('0');
  const [alt, setAlt] = useState('0');
  const azNum = Number(az);
  const altNum = Number(alt);
  const valid =
    az.trim() !== '' && alt.trim() !== '' && Number.isFinite(azNum) && Number.isFinite(altNum) && altNum >= -10 && altNum <= 90;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[10.5px] font-semibold flex items-center gap-1 ${ui.textSecondary}`}>
          <Compass className="w-3 h-3" />
          <span>현재 방향 각도 설정</span>
        </span>
        <span className={`text-[9.5px] font-mono tabular-nums ${ui.textMuted}`}>
          {currentAzDeg !== null && currentAltDeg !== null
            ? `지금 약 ${currentAzDeg.toFixed(0)}° / ${currentAltDeg.toFixed(0)}°`
            : '지금 방향 모름'}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <label className={`text-[9.5px] shrink-0 ${ui.textMuted}`} htmlFor="dwarf-angle-az">
          방위
        </label>
        <input
          id="dwarf-angle-az"
          type="number"
          inputMode="decimal"
          step="0.1"
          value={az}
          disabled={disabled}
          onChange={(e) => setAz(e.target.value)}
          className={`w-[62px] min-w-0 px-1.5 py-1 border font-mono text-[10.5px] ${ui.input}`}
          style={{ borderRadius: '5px' }}
        />
        <label className={`text-[9.5px] shrink-0 ${ui.textMuted}`} htmlFor="dwarf-angle-alt">
          고도
        </label>
        <input
          id="dwarf-angle-alt"
          type="number"
          inputMode="decimal"
          step="0.1"
          min={-10}
          max={90}
          value={alt}
          disabled={disabled}
          onChange={(e) => setAlt(e.target.value)}
          className={`w-[56px] min-w-0 px-1.5 py-1 border font-mono text-[10.5px] ${ui.input}`}
          style={{ borderRadius: '5px' }}
        />
        <button
          type="button"
          disabled={disabled || busy || !valid}
          onClick={() => void onSet(azNum, altNum)}
          title="망원경이 지금 이 방위·고도를 보고 있다고 설정합니다"
          className={`flex-1 min-w-0 py-1 border text-[10.5px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap ${act}`}
          style={{ borderRadius: '5px' }}
        >
          설정
        </button>
      </div>
      <div className="flex items-center gap-1">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={disabled}
            onClick={() => setAz(String(p.az))}
            title={`방위 ${p.az}° 입력`}
            className={`flex-1 py-0.5 border text-[9.5px] cursor-pointer disabled:opacity-45 ${
              Number(az) === p.az ? act : ui.buttonIdle
            }`}
            style={{ borderRadius: '4px' }}
          >
            {p.label} {p.az}°
          </button>
        ))}
      </div>
      <p className={`text-[9.5px] leading-snug ${ui.textMuted}`}>
        망원경을 수평으로 두고 북쪽을 향하게 한 뒤 방위 0° · 고도 0°로 설정하면, 방위축 각도를 읽지 못해도 GoTo와 성도 표시에 쓸 수 있어요.
      </p>
    </div>
  );
}
