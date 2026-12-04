import React, { useEffect, useRef, useState } from 'react';
import { PenTool, Plus, X } from 'lucide-react';
import { AsterismCategory, AsterismLayer, ThemeMode } from '../types/astronomy';
import { ASTERISM_CATEGORIES } from '../utils/asterismStorage';
import { getUiTheme } from '../utils/themeClasses';

export interface NewAsterismModalProps {
  open: boolean;
  theme: ThemeMode;
  layers: AsterismLayer[];
  defaultName: string;
  defaultLayerId: string;
  onCancel: () => void;
  onConfirm: (payload: {
    name: string;
    category: AsterismCategory;
    layerId: string;
  }) => void;
}

export function NewAsterismModal({
  open,
  theme,
  layers,
  defaultName,
  defaultLayerId,
  onCancel,
  onConfirm,
}: NewAsterismModalProps) {
  const ui = getUiTheme(theme);
  const [name, setName] = useState(defaultName);
  const [category, setCategory] = useState<AsterismCategory>('asterism');
  const [layerId, setLayerId] = useState(defaultLayerId);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(defaultName);
    setCategory('asterism');
    const resolvedLayer = layers.some((l) => l.id === defaultLayerId)
      ? defaultLayerId
      : layers[0]?.id ?? '';
    setLayerId(resolvedLayer);
    const raf = window.requestAnimationFrame(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, defaultName, defaultLayerId, layers]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onCancel]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = name.trim() || defaultName;
    const finalLayerId = layers.some((l) => l.id === layerId)
      ? layerId
      : layers[0]?.id ?? defaultLayerId;
    onConfirm({
      name: finalName,
      category,
      layerId: finalLayerId,
    });
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-asterism-modal-title"
      onClick={onCancel}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm border p-4 space-y-3.5 text-xs shadow-2xl ${ui.panel}`}
        style={{ borderRadius: '8px' }}
      >
        <div className={`flex items-center justify-between pb-2 border-b ${ui.divider}`}>
          <div className="flex items-center gap-1.5">
            <PenTool className={`w-4 h-4 shrink-0 ${ui.accentText}`} />
            <h3
              id="new-asterism-modal-title"
              className={`font-semibold text-[13.5px] ${ui.textPrimary}`}
            >
              새 그리기 만들기
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="닫기"
            className={`p-1 border ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Drawing Name */}
        <div className="space-y-1">
          <label
            htmlFor="new-asterism-name-input"
            className={`text-[11px] font-medium block ${ui.textSecondary}`}
          >
            그리기 이름
          </label>
          <input
            ref={nameInputRef}
            id="new-asterism-name-input"
            type="text"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: 37 성단 호핑, 약혼반지"
            className={`w-full px-2.5 py-1.5 border text-[12px] ${ui.input}`}
            style={{ borderRadius: '5px' }}
          />
        </div>

        {/* Category Selector */}
        <div className="space-y-1">
          <span className={`text-[11px] font-medium block ${ui.textSecondary}`}>분류</span>
          <div className="grid grid-cols-4 gap-1.5">
            {ASTERISM_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`py-1.5 px-1 border text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                    active ? ui.buttonActive : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '5px' }}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Target Group / Layer Selector */}
        <div className="space-y-1">
          <label
            htmlFor="new-asterism-layer-select"
            className={`text-[11px] font-medium block ${ui.textSecondary}`}
          >
            그룹 (레이어)
          </label>
          <select
            id="new-asterism-layer-select"
            value={layerId}
            onChange={(e) => setLayerId(e.target.value)}
            className={`w-full px-2.5 py-1.5 border text-[12px] ${ui.input}`}
            style={{ borderRadius: '5px' }}
          >
            {layers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>

        {/* Actions */}
        <div className={`pt-2 border-t flex items-center justify-end gap-2 ${ui.divider}`}>
          <button
            type="button"
            onClick={onCancel}
            className={`px-3 py-1.5 border text-[11.5px] font-medium cursor-pointer ${ui.buttonIdle}`}
            style={{ borderRadius: '5px' }}
          >
            취소
          </button>
          <button
            type="submit"
            className={`px-3.5 py-1.5 border text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              theme === 'white'
                ? 'bg-emerald-600 border-emerald-700 text-white hover:bg-emerald-700'
                : theme === 'red'
                ? 'bg-[#3D080A] border-[#FF5C5C] text-[#FFD4D4] hover:bg-[#520B0E]'
                : 'bg-emerald-500/25 border-emerald-400/80 text-emerald-100 hover:bg-emerald-500/35'
            }`}
            style={{ borderRadius: '5px' }}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
            <span>만들고 그리기 시작</span>
          </button>
        </div>
      </form>
    </div>
  );
}
