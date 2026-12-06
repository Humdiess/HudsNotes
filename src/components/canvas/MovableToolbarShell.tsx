'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { GripIcon } from '@/components/icons/Icons';

export type ToolbarDock = 'bottom' | 'top' | 'left' | 'right' | 'floating';
export type ToolbarOrientation = 'horizontal' | 'vertical';

export interface ToolbarLayoutConfig {
  dock: ToolbarDock;
  orientation: ToolbarOrientation;
  pinned: boolean;
  x: number;
  y: number;
}

export const DEFAULT_TOOLBAR_LAYOUT: ToolbarLayoutConfig = {
  dock: 'bottom',
  orientation: 'horizontal',
  pinned: false,
  x: 24,
  y: 24,
};

const STORAGE_KEY = 'hudsnotes-toolbar-layout-v1';
const SNAP_THRESHOLD = 46;

const layoutListeners = new Set<() => void>();
let cachedRawLayout: string | null = null;
let cachedParsedLayout: ToolbarLayoutConfig = DEFAULT_TOOLBAR_LAYOUT;

function isValidDock(v: unknown): v is ToolbarDock {
  return v === 'bottom' || v === 'top' || v === 'left' || v === 'right' || v === 'floating';
}

function isValidOrientation(v: unknown): v is ToolbarOrientation {
  return v === 'horizontal' || v === 'vertical';
}

function parseToolbarLayout(raw: string | null): ToolbarLayoutConfig {
  if (!raw) return DEFAULT_TOOLBAR_LAYOUT;
  try {
    const parsed = JSON.parse(raw) as Partial<ToolbarLayoutConfig>;
    const dock = isValidDock(parsed.dock) ? parsed.dock : DEFAULT_TOOLBAR_LAYOUT.dock;
    const orientation = isValidOrientation(parsed.orientation)
      ? parsed.orientation
      : dock === 'left' || dock === 'right'
        ? 'vertical'
        : 'horizontal';
    const pinned = Boolean(parsed.pinned) && dock !== 'floating';
    const x = typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? Math.max(8, parsed.x) : 24;
    const y = typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? Math.max(8, parsed.y) : 24;
    return { dock, orientation, pinned, x, y };
  } catch {
    return DEFAULT_TOOLBAR_LAYOUT;
  }
}

function getClientSnapshot(): ToolbarLayoutConfig {
  if (typeof window === 'undefined') return DEFAULT_TOOLBAR_LAYOUT;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRawLayout) return cachedParsedLayout;
    cachedRawLayout = raw;
    cachedParsedLayout = parseToolbarLayout(raw);
    return cachedParsedLayout;
  } catch {
    return DEFAULT_TOOLBAR_LAYOUT;
  }
}

function getServerSnapshot(): ToolbarLayoutConfig {
  return DEFAULT_TOOLBAR_LAYOUT;
}

function subscribeLayout(listener: () => void): () => void {
  layoutListeners.add(listener);
  if (typeof window === 'undefined') {
    return () => {
      layoutListeners.delete(listener);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    layoutListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function writeToolbarLayout(
  nextOrUpdater:
    | ToolbarLayoutConfig
    | ((prev: ToolbarLayoutConfig) => ToolbarLayoutConfig)
) {
  const prev = getClientSnapshot();
  const next =
    typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
  const serialized = JSON.stringify(next);
  cachedRawLayout = serialized;
  cachedParsedLayout = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // Ignore private browsing storage quota errors
    }
  }
  layoutListeners.forEach((fn) => fn());
}

export function useToolbarLayout() {
  const layout = useSyncExternalStore(
    subscribeLayout,
    getClientSnapshot,
    getServerSnapshot
  );

  const updateLayout = useCallback(
    (
      updater:
        | ToolbarLayoutConfig
        | ((prev: ToolbarLayoutConfig) => ToolbarLayoutConfig)
    ) => {
      writeToolbarLayout(updater);
    },
    []
  );

  return { layout, updateLayout };
}

export interface SnapDragState {
  active: boolean;
  x: number;
  y: number;
  snapEdge: Exclude<ToolbarDock, 'floating'> | null;
}

export function detectSnapEdge(
  pointerX: number,
  pointerY: number,
  areaWidth: number,
  areaHeight: number
): Exclude<ToolbarDock, 'floating'> | null {
  const distTop = pointerY;
  const distBottom = areaHeight - pointerY;
  const distLeft = pointerX;
  const distRight = areaWidth - pointerX;
  const minDist = Math.min(distTop, distBottom, distLeft, distRight);
  if (minDist > SNAP_THRESHOLD) return null;
  if (minDist === distTop) return 'top';
  if (minDist === distBottom) return 'bottom';
  if (minDist === distLeft) return 'left';
  return 'right';
}

export function clampFloatingPosition(
  x: number,
  y: number,
  barWidth: number,
  barHeight: number,
  areaWidth: number,
  areaHeight: number
): { x: number; y: number } {
  const margin = 8;
  const maxX = Math.max(margin, areaWidth - barWidth - margin);
  const maxY = Math.max(margin, areaHeight - barHeight - margin);
  return {
    x: Math.round(Math.min(maxX, Math.max(margin, x))),
    y: Math.round(Math.min(maxY, Math.max(margin, y))),
  };
}

interface ToolbarSnapPreviewProps {
  snapEdge: Exclude<ToolbarDock, 'floating'> | null;
}

export function ToolbarSnapPreview({ snapEdge }: ToolbarSnapPreviewProps) {
  if (!snapEdge) return null;

  const edgeClasses: Record<Exclude<ToolbarDock, 'floating'>, string> = {
    top: 'top-2 left-4 right-4 h-12',
    bottom: 'bottom-2 left-4 right-4 h-12',
    left: 'left-2 top-4 bottom-4 w-12',
    right: 'right-2 top-4 bottom-4 w-12',
  };

  const edgeLabels: Record<Exclude<ToolbarDock, 'floating'>, string> = {
    top: 'Tempel di Atas',
    bottom: 'Tempel di Bawah',
    left: 'Tempel di Kiri',
    right: 'Tempel di Kanan',
  };

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute z-[45] rounded-[14px] border-2 border-dashed border-[var(--accent)] bg-[var(--accent)]/12 flex items-center justify-center transition-all ${edgeClasses[snapEdge]}`}
    >
      <span className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--accent)]/35 text-[11px] font-semibold text-[var(--accent)] shadow-sm whitespace-nowrap">
        {edgeLabels[snapEdge]}
      </span>
    </div>
  );
}

interface ToolbarLayoutMenuProps {
  layout: ToolbarLayoutConfig;
  workspaceAreaRef: React.RefObject<HTMLDivElement | null>;
  onUpdate: (
    updater:
      | ToolbarLayoutConfig
      | ((prev: ToolbarLayoutConfig) => ToolbarLayoutConfig)
  ) => void;
  onClose: () => void;
}

export function ToolbarLayoutMenu({
  layout,
  workspaceAreaRef,
  onUpdate,
  onClose,
}: ToolbarLayoutMenuProps) {
  function selectDock(dock: ToolbarDock) {
    onUpdate((prev) => {
      if (dock === 'floating') {
        const rect = workspaceAreaRef.current?.getBoundingClientRect();
        const cx = rect ? Math.max(16, Math.round(rect.width / 2 - 220)) : 24;
        const cy = rect ? Math.max(16, Math.round(rect.height - 92)) : 24;
        return {
          ...prev,
          dock: 'floating',
          pinned: false,
          x: prev.dock === 'floating' ? prev.x : cx,
          y: prev.dock === 'floating' ? prev.y : cy,
        };
      }
      const nextOrientation: ToolbarOrientation =
        dock === 'left' || dock === 'right' ? 'vertical' : 'horizontal';
      return {
        ...prev,
        dock,
        orientation: nextOrientation,
      };
    });
  }

  function selectOrientation(orientation: ToolbarOrientation) {
    onUpdate((prev) => {
      if (prev.dock === 'floating') {
        return { ...prev, orientation };
      }
      if (prev.pinned) {
        if (orientation === 'vertical' && (prev.dock === 'top' || prev.dock === 'bottom')) {
          return { ...prev, dock: 'left', orientation: 'vertical' };
        }
        if (orientation === 'horizontal' && (prev.dock === 'left' || prev.dock === 'right')) {
          return { ...prev, dock: 'bottom', orientation: 'horizontal' };
        }
      }
      return { ...prev, orientation };
    });
  }

  function selectPinned(pinned: boolean) {
    onUpdate((prev) => {
      if (!pinned) {
        return { ...prev, pinned: false };
      }
      // Pinning a free-floating bar snaps it cleanly to the nearest edge
      if (prev.dock === 'floating') {
        const rect = workspaceAreaRef.current?.getBoundingClientRect();
        let nearest: Exclude<ToolbarDock, 'floating'> =
          prev.orientation === 'vertical' ? 'left' : 'bottom';
        if (rect) {
          const distTop = prev.y;
          const distBottom = Math.max(0, rect.height - prev.y);
          const distLeft = prev.x;
          const distRight = Math.max(0, rect.width - prev.x);
          const minD = Math.min(distTop, distBottom, distLeft, distRight);
          if (minD === distTop) nearest = 'top';
          else if (minD === distLeft) nearest = 'left';
          else if (minD === distRight) nearest = 'right';
          else nearest = 'bottom';
        }
        return {
          ...prev,
          dock: nearest,
          orientation:
            nearest === 'left' || nearest === 'right' ? 'vertical' : 'horizontal',
          pinned: true,
        };
      }
      return {
        ...prev,
        pinned: true,
        orientation:
          prev.dock === 'left' || prev.dock === 'right' ? 'vertical' : 'horizontal',
      };
    });
  }

  return (
    <div
      role="dialog"
      aria-label="Atur posisi dan gaya toolbar"
      className="pointer-events-auto w-[264px] max-w-[calc(100vw-2rem)] rounded-[15px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-3 space-y-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          Posisi & Gaya Toolbar
        </span>
        <button
          type="button"
          onClick={() => {
            onUpdate(DEFAULT_TOOLBAR_LAYOUT);
            onClose();
          }}
          className="text-[11px] font-medium text-[var(--accent)] hover:underline"
        >
          Reset
        </button>
      </div>

      {/* 5-Position Visual Mini Canvas Map */}
      <div>
        <p className="text-[11px] text-[var(--text-secondary)] mb-1.5">
          Posisi (atau seret ikon titik)
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          <div />
          <button
            type="button"
            aria-pressed={layout.dock === 'top'}
            onClick={() => selectDock('top')}
            className={`h-8 rounded-[8px] text-xs font-medium border transition-colors ${
              layout.dock === 'top'
                ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--text-on-accent)] font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            Atas
          </button>
          <div />

          <button
            type="button"
            aria-pressed={layout.dock === 'left'}
            onClick={() => selectDock('left')}
            className={`h-8 rounded-[8px] text-xs font-medium border transition-colors ${
              layout.dock === 'left'
                ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--text-on-accent)] font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            Kiri
          </button>
          <button
            type="button"
            aria-pressed={layout.dock === 'floating'}
            onClick={() => selectDock('floating')}
            className={`h-8 rounded-[8px] text-xs font-medium border transition-colors ${
              layout.dock === 'floating'
                ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--text-on-accent)] font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            Bebas
          </button>
          <button
            type="button"
            aria-pressed={layout.dock === 'right'}
            onClick={() => selectDock('right')}
            className={`h-8 rounded-[8px] text-xs font-medium border transition-colors ${
              layout.dock === 'right'
                ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--text-on-accent)] font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            Kanan
          </button>

          <div />
          <button
            type="button"
            aria-pressed={layout.dock === 'bottom'}
            onClick={() => selectDock('bottom')}
            className={`h-8 rounded-[8px] text-xs font-medium border transition-colors ${
              layout.dock === 'bottom'
                ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--text-on-accent)] font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            Bawah
          </button>
          <div />
        </div>
      </div>

      {/* Orientation */}
      <div>
        <p className="text-[11px] text-[var(--text-secondary)] mb-1.5">Arah Toolbar</p>
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Arah toolbar">
          <button
            type="button"
            aria-pressed={layout.orientation === 'horizontal'}
            onClick={() => selectOrientation('horizontal')}
            className={`h-8 rounded-[8px] text-xs font-medium border transition-colors ${
              layout.orientation === 'horizontal'
                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            Horizontal
          </button>
          <button
            type="button"
            aria-pressed={layout.orientation === 'vertical'}
            onClick={() => selectOrientation('vertical')}
            className={`h-8 rounded-[8px] text-xs font-medium border transition-colors ${
              layout.orientation === 'vertical'
                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            Vertikal
          </button>
        </div>
      </div>

      {/* Mode: Floating vs Fixed */}
      <div>
        <p className="text-[11px] text-[var(--text-secondary)] mb-1.5">Mode Tempel</p>
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Mode tempel toolbar">
          <button
            type="button"
            aria-pressed={!layout.pinned}
            onClick={() => selectPinned(false)}
            className={`h-8 rounded-[8px] text-xs font-medium border transition-colors ${
              !layout.pinned
                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            Floating
          </button>
          <button
            type="button"
            aria-pressed={layout.pinned}
            onClick={() => selectPinned(true)}
            className={`h-8 rounded-[8px] text-xs font-medium border transition-colors ${
              layout.pinned
                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            Fixed di sisi
          </button>
        </div>
      </div>
    </div>
  );
}

interface ToolbarDragHandleProps {
  isVertical: boolean;
  isMenuOpen: boolean;
  workspaceAreaRef: React.RefObject<HTMLDivElement | null>;
  mainBarRef: React.RefObject<HTMLDivElement | null>;
  layout: ToolbarLayoutConfig;
  onUpdateLayout: (
    updater:
      | ToolbarLayoutConfig
      | ((prev: ToolbarLayoutConfig) => ToolbarLayoutConfig)
  ) => void;
  onToggleMenu: () => void;
  onDragStateChange: (state: SnapDragState) => void;
}

export function ToolbarDragHandle({
  isVertical,
  isMenuOpen,
  workspaceAreaRef,
  mainBarRef,
  layout,
  onUpdateLayout,
  onToggleMenu,
  onDragStateChange,
}: ToolbarDragHandleProps) {
  const [dragging, setDragging] = useState(false);
  const suppressNextClickRef = useRef(false);
  const dragMetaRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    offsetX: number;
    offsetY: number;
    barW: number;
    barH: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (!dragging) return;

    function onPointerMove(e: PointerEvent) {
      const meta = dragMetaRef.current;
      const area = workspaceAreaRef.current;
      if (!meta || !area) return;

      const dist = Math.hypot(
        e.clientX - meta.startClientX,
        e.clientY - meta.startClientY
      );
      if (!meta.moved && dist < 5) return;
      meta.moved = true;

      const areaRect = area.getBoundingClientRect();
      const pointerX = e.clientX - areaRect.left;
      const pointerY = e.clientY - areaRect.top;
      const rawX = pointerX - meta.offsetX;
      const rawY = pointerY - meta.offsetY;
      const clamped = clampFloatingPosition(
        rawX,
        rawY,
        meta.barW,
        meta.barH,
        areaRect.width,
        areaRect.height
      );
      const snapEdge = detectSnapEdge(
        pointerX,
        pointerY,
        areaRect.width,
        areaRect.height
      );
      onDragStateChange({
        active: true,
        x: clamped.x,
        y: clamped.y,
        snapEdge,
      });
    }

    function onPointerUp(e: PointerEvent) {
      const meta = dragMetaRef.current;
      const area = workspaceAreaRef.current;
      dragMetaRef.current = null;
      setDragging(false);

      if (!meta) {
        onDragStateChange({ active: false, x: 0, y: 0, snapEdge: null });
        return;
      }

      if (!meta.moved) {
        suppressNextClickRef.current = true;
        onDragStateChange({ active: false, x: 0, y: 0, snapEdge: null });
        onToggleMenu();
        return;
      }

      suppressNextClickRef.current = true;
      if (area) {
        const areaRect = area.getBoundingClientRect();
        const pointerX = e.clientX - areaRect.left;
        const pointerY = e.clientY - areaRect.top;
        const snapEdge = detectSnapEdge(
          pointerX,
          pointerY,
          areaRect.width,
          areaRect.height
        );

        if (snapEdge) {
          onUpdateLayout((prev) => ({
            ...prev,
            dock: snapEdge,
            orientation:
              snapEdge === 'left' || snapEdge === 'right' ? 'vertical' : 'horizontal',
          }));
        } else {
          const clamped = clampFloatingPosition(
            pointerX - meta.offsetX,
            pointerY - meta.offsetY,
            meta.barW,
            meta.barH,
            areaRect.width,
            areaRect.height
          );
          onUpdateLayout((prev) => ({
            ...prev,
            dock: 'floating',
            pinned: false,
            x: clamped.x,
            y: clamped.y,
          }));
        }
      }

      onDragStateChange({ active: false, x: 0, y: 0, snapEdge: null });
    }

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [dragging, onDragStateChange, onToggleMenu, onUpdateLayout, workspaceAreaRef]);

  function handlePointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const area = workspaceAreaRef.current;
    const bar = mainBarRef.current;
    if (!area || !bar) return;

    e.preventDefault();
    const barRect = bar.getBoundingClientRect();
    dragMetaRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      offsetX: e.clientX - barRect.left,
      offsetY: e.clientY - barRect.top,
      barW: barRect.width,
      barH: barRect.height,
      moved: false,
    };
    setDragging(true);
  }

  function handleDoubleClick() {
    onUpdateLayout((prev) => {
      const nextOrientation: ToolbarOrientation =
        prev.orientation === 'horizontal' ? 'vertical' : 'horizontal';
      if (prev.dock === 'floating') {
        return { ...prev, orientation: nextOrientation };
      }
      if (nextOrientation === 'vertical') {
        return {
          ...prev,
          dock: prev.dock === 'right' ? 'right' : 'left',
          orientation: 'vertical',
        };
      }
      return {
        ...prev,
        dock: prev.dock === 'top' ? 'top' : 'bottom',
        orientation: 'horizontal',
      };
    });
  }

  function handleClick() {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    onToggleMenu();
  }

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      aria-label="Pindahkan atau atur posisi toolbar"
      aria-expanded={isMenuOpen}
      title={`Seret untuk pindah toolbar (kiri/kanan/atas/bawah/bebas) · Klik untuk menu posisi · Klik 2x untuk putar (${layout.orientation === 'vertical' ? 'Vertikal' : 'Horizontal'})`}
      style={{ touchAction: 'none' }}
      className={`inline-flex items-center justify-center rounded-[10px] shrink-0 transition-colors select-none ${
        isVertical ? 'w-[38px] h-[30px]' : 'w-[30px] h-[38px]'
      } ${
        dragging
          ? 'cursor-grabbing bg-[var(--accent-soft)] text-[var(--accent)]'
          : isMenuOpen
            ? 'cursor-grab bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'cursor-grab text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
      }`}
    >
      <GripIcon size={16} className={isVertical ? 'rotate-90' : ''} />
    </button>
  );
}
