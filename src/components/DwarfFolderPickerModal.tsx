import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUp,
  Check,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import { getUiTheme } from '../utils/themeClasses';
import type { DwarfDirBrowseResult } from '../hooks/useDwarfController';

export interface DwarfFolderPickerModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  photoSaveDir: string;
  defaultPhotoSaveDir: string;
  canPickNativeDirectory: boolean;
  onBrowseDirs: (dirPath?: string) => Promise<DwarfDirBrowseResult | null>;
  onSelectSaveDir: (nextDir: string, resetDefault?: boolean) => Promise<boolean>;
  onPickNativeDirectory?: () => Promise<boolean>;
}

export function DwarfFolderPickerModal({
  open,
  onClose,
  theme,
  photoSaveDir,
  defaultPhotoSaveDir,
  canPickNativeDirectory,
  onBrowseDirs,
  onSelectSaveDir,
  onPickNativeDirectory,
}: DwarfFolderPickerModalProps) {
  const ui = getUiTheme(theme);
  const [browseData, setBrowseData] = useState<DwarfDirBrowseResult | null>(null);
  const [pathInput, setPathInput] = useState(photoSaveDir || '');
  const [newFolderName, setNewFolderName] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const loadDir = useCallback(
    async (targetPath?: string) => {
      setLoading(true);
      setLocalError(null);
      try {
        const res = await onBrowseDirs(targetPath);
        if (res) {
          setBrowseData(res);
          setPathInput(res.currentPath);
        } else {
          setLocalError('폴더 목록을 불러오지 못했습니다.');
        }
      } finally {
        setLoading(false);
      }
    },
    [onBrowseDirs]
  );

  useEffect(() => {
    if (!open) return;
    setNewFolderName('');
    setLocalError(null);
    void loadDir(photoSaveDir || undefined);
  }, [open, photoSaveDir, loadDir]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleConfirm = async () => {
    const base = pathInput.trim() || browseData?.currentPath || photoSaveDir;
    if (!base) {
      setLocalError('저장할 폴더 경로를 지정해 주세요.');
      return;
    }
    const cleanSub = newFolderName.trim().replace(/[\\/:*?"<>|]+/g, '');
    const sep = base.includes('\\') && !base.includes('/') ? '\\' : '/';
    const finalPath = cleanSub
      ? `${base.replace(/[\\/]+$/, '')}${sep}${cleanSub}`
      : base;
    setSaving(true);
    setLocalError(null);
    try {
      const ok = await onSelectSaveDir(finalPath, false);
      if (ok) {
        onClose();
      } else {
        setLocalError('지정한 폴더 경로를 저장 위치로 사용할 수 없습니다.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[130] flex items-center justify-center p-3 bg-black/65"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="사진 저장 폴더 지정"
    >
      <div
        className={`w-full max-w-[540px] max-h-[85vh] border shadow-2xl flex flex-col overflow-hidden ${ui.panel}`}
        style={{ borderRadius: '8px' }}
      >
        <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${ui.header}`}>
          <div className="flex items-center gap-2 min-w-0">
            <FolderOpen className={`w-4 h-4 shrink-0 ${ui.accentText}`} />
            <div className="min-w-0">
              <h3 className={`text-[13px] font-bold tracking-[-0.03em] truncate ${ui.textPrimary}`}>
                DWARF 사진 저장 폴더 지정
              </h3>
              <p className={`text-[10px] truncate ${ui.textMuted}`}>
                촬영 스태킹 및 라이브 모니터 캡처 사진이 저장될 폴더를 선택하세요.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="폴더 지정창 닫기"
            className={`p-1.5 border cursor-pointer ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-2.5 overflow-y-auto astro-scroll text-[11px]">
          {/* Quick Shortcuts & Roots */}
          {browseData && (browseData.shortcuts.length > 0 || browseData.roots.length > 1) && (
            <div className="flex flex-wrap items-center gap-1">
              {browseData.shortcuts.map((sc) => {
                const active =
                  browseData.currentPath.toLowerCase() === sc.path.toLowerCase();
                return (
                  <button
                    key={sc.path}
                    type="button"
                    onClick={() => void loadDir(sc.path)}
                    className={`px-2 py-1 border text-[10px] font-medium cursor-pointer ${
                      active ? ui.buttonActive : ui.buttonIdle
                    }`}
                    style={{ borderRadius: '4px' }}
                  >
                    {sc.label}
                  </button>
                );
              })}
              {browseData.roots.length > 1 &&
                browseData.roots.map((root) => (
                  <button
                    key={root}
                    type="button"
                    onClick={() => void loadDir(root)}
                    className={`px-2 py-1 border font-mono text-[10px] flex items-center gap-1 cursor-pointer ${ui.buttonIdle}`}
                    style={{ borderRadius: '4px' }}
                  >
                    <HardDrive className="w-2.5 h-2.5" />
                    <span>{root}</span>
                  </button>
                ))}
            </div>
          )}

          {/* Path Bar */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading || !browseData?.parentPath}
              onClick={() => browseData?.parentPath && void loadDir(browseData.parentPath)}
              title="상위 폴더로 이동"
              className={`px-2 py-1.5 border flex items-center gap-1 cursor-pointer disabled:opacity-40 ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span>상위</span>
            </button>
            <input
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void loadDir(pathInput);
                }
              }}
              aria-label="폴더 경로 입력"
              className={`flex-1 min-w-0 px-2 py-1.5 border font-mono text-[11px] ${ui.input}`}
              style={{ borderRadius: '4px' }}
            />
            <button
              type="button"
              disabled={loading || !pathInput.trim()}
              onClick={() => void loadDir(pathInput)}
              className={`px-2.5 py-1.5 border font-medium cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              열기
            </button>
          </div>

          {/* Subdirectory Browser List */}
          <div
            className={`border h-[210px] overflow-y-auto astro-scroll divide-y ${ui.panelMuted} ${ui.border} ${ui.divider}`}
            style={{ borderRadius: '5px' }}
          >
            {loading ? (
              <div className={`h-full flex items-center justify-center gap-2 ${ui.textMuted}`}>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>폴더 목록 불러오는 중...</span>
              </div>
            ) : !browseData || browseData.folders.length === 0 ? (
              <div className={`h-full flex items-center justify-center text-[10.5px] px-4 text-center ${ui.textMuted}`}>
                이 위치에 하위 폴더가 없습니다. 아래에서 새 폴더를 만들거나 현재 위치를 그대로 저장 폴더로 지정할 수 있습니다.
              </div>
            ) : (
              browseData.folders.map((folder) => (
                <button
                  key={folder.fullPath}
                  type="button"
                  onClick={() => void loadDir(folder.fullPath)}
                  className={`w-full px-2.5 py-1.5 flex items-center gap-2 text-left text-[11px] transition-colors cursor-pointer ${ui.textPrimary} hover:bg-white/5`}
                >
                  <Folder className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
                  <span className="truncate">{folder.name}</span>
                </button>
              ))
            )}
          </div>

          {/* Optional New Subfolder Input */}
          <div className="flex items-center gap-1.5">
            <FolderPlus className={`w-3.5 h-3.5 shrink-0 ${ui.textMuted}`} />
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="선택 사항: 현재 위치 안에 새 하위 폴더명 입력 (예: DWARF_Captures)"
              className={`flex-1 min-w-0 px-2 py-1.5 border text-[10.5px] ${ui.input}`}
              style={{ borderRadius: '4px' }}
            />
          </div>

          {localError && (
            <div className="px-2.5 py-1.5 border border-rose-500/50 bg-rose-950/35 text-rose-200 text-[10.5px]" style={{ borderRadius: '4px' }}>
              {localError}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className={`px-3.5 py-2.5 border-t flex flex-wrap items-center justify-between gap-2 ${ui.header}`}>
          <div className="flex items-center gap-1.5">
            {canPickNativeDirectory && onPickNativeDirectory && (
              <button
                type="button"
                onClick={async () => {
                  const picked = await onPickNativeDirectory();
                  if (picked) onClose();
                }}
                className={`px-2.5 py-1.5 border text-[10.5px] font-medium flex items-center gap-1 cursor-pointer ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>OS 탐색기 열기</span>
              </button>
            )}
            {defaultPhotoSaveDir && photoSaveDir !== defaultPhotoSaveDir && (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const ok = await onSelectSaveDir(defaultPhotoSaveDir, true);
                    if (ok) onClose();
                  } finally {
                    setSaving(false);
                  }
                }}
                className={`px-2.5 py-1.5 border text-[10.5px] flex items-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                <RotateCcw className="w-3 h-3" />
                <span>기본 폴더 복원</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className={`px-3 py-1.5 border text-[11px] font-medium cursor-pointer ${ui.buttonIdle}`}
              style={{ borderRadius: '4px' }}
            >
              취소
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleConfirm()}
              className={`px-3.5 py-1.5 border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 ${ui.buttonActive}`}
              style={{ borderRadius: '4px' }}
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>이 폴더로 저장</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
