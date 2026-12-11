import React from 'react';
import type { getUiTheme } from '../utils/themeClasses';

/** Compact icon button with a very short label (icon-first control panel). */
export function IconTile({
  ui,
  act,
  icon,
  label,
  title,
  active = false,
  disabled = false,
  row = false,
  role,
  onClick,
}: {
  ui: ReturnType<typeof getUiTheme>;
  act: string;
  icon: React.ReactNode;
  label: string;
  title?: string;
  active?: boolean;
  disabled?: boolean;
  /** Icon and label side by side (for wider tiles). */
  row?: boolean;
  role?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-selected={role === 'tab' ? active : undefined}
      aria-pressed={role ? undefined : active}
      title={title ?? label}
      aria-label={title ?? label}
      disabled={disabled}
      onClick={onClick}
      className={`min-w-0 border flex ${
        row ? 'flex-row gap-1 py-1.5 px-1' : 'flex-col gap-0.5 pt-1.5 pb-1 px-0.5'
      } items-center justify-center cursor-pointer disabled:opacity-40 ${active ? act : ui.buttonIdle}`}
      style={{ borderRadius: '7px' }}
    >
      <span className="shrink-0 flex items-center justify-center">{icon}</span>
      <span className={`max-w-full truncate leading-none ${row ? 'text-[10px] font-semibold' : 'text-[9px] font-medium'}`}>
        {label}
      </span>
    </button>
  );
}
