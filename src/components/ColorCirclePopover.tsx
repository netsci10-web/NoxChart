import React, { useEffect, useId, useRef, useState } from 'react';
import { ThemeMode } from '../types/astronomy';
import { getUiTheme } from '../utils/themeClasses';

export const COLOR_BOX_PRESETS = [
  { hex: '#EF4444', label: '빨강' },
  { hex: '#F97316', label: '주황' },
  { hex: '#FACC15', label: '노랑' },
  { hex: '#22C55E', label: '녹색' },
  { hex: '#10B981', label: '에메랄드' },
  { hex: '#06B6D4', label: '시안' },
  { hex: '#38BDF8', label: '하늘' },
  { hex: '#3B82F6', label: '파랑' },
  { hex: '#4F46E5', label: '남색' },
  { hex: '#A855F7', label: '보라' },
  { hex: '#EC4899', label: '분홍' },
] as const;

const COLOR_BOX_HEX_SET = new Set<string>(COLOR_BOX_PRESETS.map((c) => c.hex));

interface ColorCirclePopoverProps {
  theme: ThemeMode;
  targetName: string;
  currentHex: string;
  defaultHex: string;
  onPick: (hex: string) => void;
  resetLabel?: string;
  resetValue?: string;
  circleSizeClass?: string;
  align?: 'right' | 'left';
}

export function ColorCirclePopover({
  theme,
  targetName,
  currentHex,
  defaultHex,
  onPick,
  resetLabel = '기본색',
  resetValue = '',
  circleSizeClass = 'w-3.5 h-3.5',
  align = 'right',
}: ColorCirclePopoverProps) {
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const pickerId = useId();
  const ui = getUiTheme(theme);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(`[data-color-popover-id="${pickerId}"]`)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, pickerId]);

  const normCur = (currentHex || '').trim().toUpperCase();
  const normDefault = (defaultHex || '#38BDF8').trim().toUpperCase();
  const displayHex = normCur || normDefault;
  const isCustomActive =
    Boolean(normCur) &&
    !COLOR_BOX_HEX_SET.has(normCur) &&
    (resetValue === '' || normCur !== normDefault);

  const handleToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setOpenAbove(rect.bottom + 115 > window.innerHeight - 12);
    }
    setOpen((prev) => !prev);
  };

  return (
    <div
      ref={containerRef}
      data-color-popover-id={pickerId}
      className="relative flex items-center shrink-0"
    >
      <button
        ref={btnRef}
        type="button"
        onClick={handleToggle}
        title={`${targetName} 색상 선택`}
        aria-label={`${targetName} 색상 선택`}
        aria-expanded={open}
        className={`${circleSizeClass} rounded-full border transition-transform cursor-pointer shrink-0 ${
          open
            ? theme === 'white'
              ? 'scale-115 ring-1 ring-offset-1 ring-slate-900 border-slate-900'
              : 'scale-115 ring-1 ring-offset-1 ring-white/85 border-white'
            : theme === 'white'
            ? 'border-black/30 hover:scale-110'
            : 'border-white/40 hover:scale-110'
        }`}
        style={{ backgroundColor: displayHex }}
      />
      {open && (
        <div
          data-color-popover-id={pickerId}
          onClick={(e) => e.stopPropagation()}
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} ${
            openAbove ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } z-50 w-[166px] p-2 rounded-md border shadow-xl ${
            theme === 'white'
              ? 'bg-white border-slate-300 text-slate-900'
              : theme === 'red'
              ? 'bg-[#170202] border-[#5A1212] text-[#FCA5A5]'
              : 'bg-[#0F172A] border-[#334155] text-slate-100'
          }`}
        >
          <div className="flex items-center justify-between gap-1 mb-1.5">
            <span className={`text-[9.5px] font-medium tracking-[-0.04em] truncate ${ui.textSecondary}`}>
              {targetName} 색상
            </span>
            <button
              type="button"
              onClick={() => {
                onPick(resetValue);
                setOpen(false);
              }}
              className={`px-1.5 py-0.5 rounded border text-[9px] leading-none whitespace-nowrap shrink-0 cursor-pointer ${ui.buttonIdle}`}
            >
              {resetLabel}
            </button>
          </div>
          <div className="grid grid-cols-6 gap-1.5 justify-items-center">
            {COLOR_BOX_PRESETS.map((c) => {
              const active = normCur === c.hex || (!normCur && resetValue && normDefault === c.hex);
              return (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => {
                    onPick(c.hex);
                    setOpen(false);
                  }}
                  title={`${targetName} ${c.label} (${c.hex})`}
                  aria-label={`${targetName} ${c.label}`}
                  className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                    active
                      ? theme === 'white'
                        ? 'scale-110 ring-1 ring-offset-1 ring-slate-900 border-slate-900'
                        : 'scale-110 ring-1 ring-offset-1 ring-white/90 border-white'
                      : theme === 'white'
                      ? 'border-black/20 hover:scale-110'
                      : 'border-white/30 hover:scale-110'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              );
            })}
            <label
              title={`${targetName} 직접 색 선택`}
              aria-label={`${targetName} 직접 색 선택`}
              className={`relative w-4 h-4 rounded-full border overflow-hidden cursor-pointer transition-transform ${
                isCustomActive
                  ? theme === 'white'
                    ? 'scale-110 ring-1 ring-offset-1 ring-slate-900 border-slate-900'
                    : 'scale-110 ring-1 ring-offset-1 ring-white/90 border-white'
                  : theme === 'white'
                  ? 'border-black/30 hover:scale-110'
                  : 'border-white/40 hover:scale-110'
              }`}
              style={{
                background: isCustomActive
                  ? normCur
                  : 'conic-gradient(#EF4444, #FACC15, #22C55E, #38BDF8, #4F46E5, #EC4899, #EF4444)',
              }}
            >
              <input
                type="color"
                value={/^#[0-9A-F]{6}$/.test(displayHex) ? displayHex : '#38BDF8'}
                onChange={(e) => onPick(e.target.value.toUpperCase())}
                aria-label={`${targetName} 선택색 지정`}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
