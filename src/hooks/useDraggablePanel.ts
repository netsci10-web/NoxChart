import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Lets an absolutely-positioned overlay window be moved by dragging a handle.
 *
 * The window keeps its normal (default) layout position; the drag is stored as a pixel
 * offset applied with `transform: translate(...)`, so default docking logic (drawers
 * opening, HUD offsets…) keeps working underneath. Offsets persist per `key` in
 * localStorage and are cleared by {@link resetAllPanelPositions} (NoxChart title click).
 */
export const PANEL_LAYOUT_RESET_EVENT = 'noxchart:reset-panel-layout';
const STORAGE_PREFIX = 'noxchart_panel_offset_v1:';

export interface PanelOffset {
  x: number;
  y: number;
}

const ZERO: PanelOffset = { x: 0, y: 0 };

function readOffset(key: string): PanelOffset {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return ZERO;
    const v = JSON.parse(raw) as Partial<PanelOffset>;
    if (Number.isFinite(v.x) && Number.isFinite(v.y)) return { x: v.x as number, y: v.y as number };
  } catch {
    // ignore storage errors
  }
  return ZERO;
}

function writeOffset(key: string, off: PanelOffset) {
  try {
    if (off.x === 0 && off.y === 0) localStorage.removeItem(STORAGE_PREFIX + key);
    else localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(off));
  } catch {
    // ignore storage errors
  }
}

/** Put every movable window back to its default spot (and forget saved positions). */
export function resetAllPanelPositions(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new Event(PANEL_LAYOUT_RESET_EVENT));
}

/** Subscribe to the global "reset window layout" signal. */
export function usePanelLayoutReset(onReset: () => void): void {
  const cbRef = useRef(onReset);
  cbRef.current = onReset;
  useEffect(() => {
    const h = () => cbRef.current();
    window.addEventListener(PANEL_LAYOUT_RESET_EVENT, h);
    return () => window.removeEventListener(PANEL_LAYOUT_RESET_EVENT, h);
  }, []);
}

const INTERACTIVE_SELECTOR = 'button, input, select, textarea, a, label, canvas, [data-no-drag]';
const EDGE_PX = 6;

export function useDraggablePanel(key: string) {
  const [offset, setOffset] = useState<PanelOffset>(() =>
    typeof window === 'undefined' ? ZERO : readOffset(key)
  );
  const [dragging, setDragging] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    orig: PanelOffset;
    minDx: number;
    maxDx: number;
    minDy: number;
    maxDy: number;
  } | null>(null);
  const offsetRef = useRef(offset);
  offsetRef.current = offset;

  usePanelLayoutReset(() => setOffset(ZERO));

  /** Keep the window inside its container (e.g. after a resize or drawer change). */
  const clampToParent = useCallback(() => {
    const el = panelRef.current;
    const parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent) return;
    const r = el.getBoundingClientRect();
    const pr = parent.getBoundingClientRect();
    let dx = 0;
    let dy = 0;
    if (r.right > pr.right - EDGE_PX) dx = pr.right - EDGE_PX - r.right;
    if (r.left + dx < pr.left + EDGE_PX) dx = pr.left + EDGE_PX - r.left;
    if (r.bottom > pr.bottom - EDGE_PX) dy = pr.bottom - EDGE_PX - r.bottom;
    if (r.top + dy < pr.top + EDGE_PX) dy = pr.top + EDGE_PX - r.top;
    if (dx !== 0 || dy !== 0) {
      setOffset((cur) => {
        const next = { x: Math.round(cur.x + dx), y: Math.round(cur.y + dy) };
        writeOffset(key, next);
        return next;
      });
    }
  }, [key]);

  useEffect(() => {
    if (offset.x === 0 && offset.y === 0) return;
    const onResize = () => clampToParent();
    window.addEventListener('resize', onResize);
    const t = window.setTimeout(clampToParent, 0);
    return () => {
      window.removeEventListener('resize', onResize);
      window.clearTimeout(t);
    };
  }, [offset.x, offset.y, clampToParent]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest(INTERACTIVE_SELECTOR)) return;
    const el = panelRef.current;
    const parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent) return;
    const r = el.getBoundingClientRect();
    const pr = parent.getBoundingClientRect();
    const orig = offsetRef.current;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      orig,
      // Allowed movement so the window stays fully inside the chart area.
      minDx: pr.left + EDGE_PX - r.left,
      maxDx: pr.right - EDGE_PX - r.right,
      minDy: pr.top + EDGE_PX - r.top,
      maxDy: pr.bottom - EDGE_PX - r.bottom,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.stopPropagation();
    e.preventDefault();
    setDragging(true);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = Math.max(d.minDx, Math.min(d.maxDx, e.clientX - d.startX));
    const dy = Math.max(d.minDy, Math.min(d.maxDy, e.clientY - d.startY));
    setOffset({ x: Math.round(d.orig.x + dx), y: Math.round(d.orig.y + dy) });
  }, []);

  const endDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      dragRef.current = null;
      setDragging(false);
      writeOffset(key, offsetRef.current);
    },
    [key]
  );

  /** Double-click the handle to send just this window home. */
  const onDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).closest(INTERACTIVE_SELECTOR)) return;
      setOffset(ZERO);
      writeOffset(key, ZERO);
    },
    [key]
  );

  const resetOffset = useCallback(() => {
    setOffset(ZERO);
    writeOffset(key, ZERO);
  }, [key]);

  const moved = offset.x !== 0 || offset.y !== 0;

  return {
    /** Tooltip text for the drag handle. */
    handleTitle: '드래그하여 이동 · 더블클릭: 원래 위치',
    panelRef: panelRef as React.MutableRefObject<any>,
    offset,
    moved,
    resetOffset,
    dragging,
    /** Spread onto the element used as the drag handle (title bar). */
    handleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onDoubleClick,
      style: { cursor: dragging ? 'grabbing' : 'grab', touchAction: 'none' } as React.CSSProperties,
    },
    /** Merge into the panel's style. */
    transformStyle: moved
      ? ({ transform: `translate(${offset.x}px, ${offset.y}px)` } as React.CSSProperties)
      : ({} as React.CSSProperties),
  };
}
