'use client';

import { useEffect, useRef, useState } from 'react';
import type { CanvasImageItem } from '@/types/note';
import {
  CloseIcon,
  CopyIcon,
  GripIcon,
  LayerDownIcon,
  LayerUpIcon,
  LockIcon,
  RotateIcon,
  UnlockIcon,
} from '@/components/icons/Icons';
import { normalizeAngleDeg, snapAngleDeg } from '@/components/canvas/ink-geometry';

type ResizeDir = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

interface FloatingImageItemProps {
  item: CanvasImageItem;
  isInteractive: boolean;
  zoom?: number;
  onChange: (next: CanvasImageItem) => void;
  onBringForward?: (id: string) => void;
  onSendBackward?: (id: string) => void;
  onDuplicate?: (item: CanvasImageItem) => void;
  onDelete: (id: string) => void;
}

export function FloatingImageItem({
  item,
  isInteractive,
  zoom = 1,
  onChange,
  onBringForward,
  onSendBackward,
  onDuplicate,
  onDelete,
}: FloatingImageItemProps) {
  const figureRef = useRef<HTMLElement>(null);
  const naturalAspectRef = useRef<number | null>(null);
  const [selected, setSelected] = useState(false);
  const [liveSize, setLiveSize] = useState<{ w: number; h: number } | null>(null);
  const [liveAngle, setLiveAngle] = useState<number | null>(null);
  const isLocked = Boolean(item.locked);
  const layerZ = item.zIndex ?? 20;
  const rotation = item.rotation ?? 0;

  useEffect(() => {
    if (!selected) return;
    function onOutsideDown(e: PointerEvent) {
      if (figureRef.current && !figureRef.current.contains(e.target as Node)) {
        setSelected(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSelected(false);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (isLocked) return;
        const active = document.activeElement as HTMLElement | null;
        if (
          active?.tagName === 'INPUT' ||
          active?.tagName === 'TEXTAREA' ||
          active?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        onDelete(item.id);
      }
    }
    window.addEventListener('pointerdown', onOutsideDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onOutsideDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isLocked, item.id, onDelete, selected]);

  function startDrag(e: React.PointerEvent<HTMLElement>) {
    if (!isInteractive || e.button !== 0) return;
    if (isLocked) {
      e.stopPropagation();
      setSelected(true);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    setSelected(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    const scale = zoom > 0 ? zoom : 1;

    function onMove(ev: PointerEvent) {
      const dx = (ev.clientX - startX) / scale;
      const dy = (ev.clientY - startY) / scale;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
      onChange({
        ...item,
        x: Math.max(8, Math.round(origX + dx)),
        y: Math.max(8, Math.round(origY + dy)),
      });
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function startResize(dir: ResizeDir, e: React.PointerEvent<HTMLButtonElement>) {
    if (!isInteractive || isLocked) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(true);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    const origW = Math.max(60, item.width);
    const origH = Math.max(48, item.height);
    const aspect = origH / origW;
    const scale = zoom > 0 ? zoom : 1;
    const isCorner = dir === 'nw' || dir === 'ne' || dir === 'sw' || dir === 'se';
    const minW = 72;
    const minH = 54;
    const maxW = 860;
    const maxH = 1200;

    setLiveSize({ w: Math.round(origW), h: Math.round(origH) });

    function onMove(ev: PointerEvent) {
      const rawDx = (ev.clientX - startX) / scale;
      const rawDy = (ev.clientY - startY) / scale;
      const rad = -(rotation * Math.PI) / 180;
      const dx = rotation ? rawDx * Math.cos(rad) - rawDy * Math.sin(rad) : rawDx;
      const dy = rotation ? rawDx * Math.sin(rad) + rawDy * Math.cos(rad) : rawDy;

      let nextX = origX;
      let nextY = origY;
      let nextW = origW;
      let nextH = origH;

      if (isCorner && !ev.shiftKey) {
        // Proportional corner scaling anchored to the opposite corner
        const rawW = dir.includes('w') ? origW - dx : origW + dx;
        const rawH = dir.includes('n') ? origH - dy : origH + dy;
        const scaleByW = rawW / origW;
        const scaleByH = rawH / origH;
        const factor =
          Math.abs(scaleByW - 1) >= Math.abs(scaleByH - 1) ? scaleByW : scaleByH;
        const clampedW = Math.min(maxW, Math.max(minW, Math.round(origW * factor)));
        const clampedH = Math.min(maxH, Math.max(minH, Math.round(clampedW * aspect)));
        nextW = clampedW;
        nextH = clampedH;
        if (dir.includes('w')) nextX = Math.max(8, Math.round(origX + (origW - nextW)));
        if (dir.includes('n')) nextY = Math.max(8, Math.round(origY + (origH - nextH)));
      } else {
        if (dir.includes('e')) {
          nextW = Math.min(maxW, Math.max(minW, Math.round(origW + dx)));
        }
        if (dir.includes('w')) {
          const clampedW = Math.min(maxW, Math.max(minW, Math.round(origW - dx)));
          nextX = Math.max(8, Math.round(origX + (origW - clampedW)));
          nextW = clampedW;
        }
        if (dir.includes('s')) {
          nextH = Math.min(maxH, Math.max(minH, Math.round(origH + dy)));
        }
        if (dir.includes('n')) {
          const clampedH = Math.min(maxH, Math.max(minH, Math.round(origH - dy)));
          nextY = Math.max(8, Math.round(origY + (origH - clampedH)));
          nextH = clampedH;
        }
      }

      setLiveSize({ w: nextW, h: nextH });
      onChange({
        ...item,
        x: nextX,
        y: nextY,
        width: nextW,
        height: nextH,
      });
    }

    function onUp() {
      setLiveSize(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function startRotate(e: React.PointerEvent<HTMLButtonElement>) {
    if (!isInteractive || isLocked || !figureRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(true);
    const rect = figureRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const startAngleRad = Math.atan2(e.clientY - cy, e.clientX - cx);
    const origRot = rotation;
    setLiveAngle(origRot);

    function onMove(ev: PointerEvent) {
      const curAngleRad = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      const deltaDeg = ((curAngleRad - startAngleRad) * 180) / Math.PI;
      const snapped = snapAngleDeg(origRot + deltaDeg, ev.shiftKey);
      setLiveAngle(snapped);
      onChange({ ...item, rotation: snapped });
    }
    function onUp() {
      setLiveAngle(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function resetNaturalAspect() {
    const ratio = naturalAspectRef.current;
    if (!ratio || !Number.isFinite(ratio)) return;
    onChange({
      ...item,
      height: Math.max(54, Math.round(item.width * ratio)),
    });
  }

  const showControls = isInteractive && selected;
  const showTransformHandles = showControls && !isLocked;

  return (
    <figure
      ref={figureRef}
      style={{
        left: `${item.x}px`,
        top: `${item.y}px`,
        width: `${item.width}px`,
        zIndex: showControls ? Math.max(30, layerZ) : layerZ,
        transform: rotation ? `rotate(${rotation}deg)` : undefined,
        transformOrigin: 'center center',
      }}
      className={`absolute rounded-[10px] select-none ${
        isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
      } ${
        showControls
          ? isLocked
            ? 'ring-2 ring-dashed ring-[var(--border-control)]'
            : 'ring-2 ring-[var(--accent)]'
          : ''
      }`}
      onClick={(e) => {
        e.stopPropagation();
        if (isInteractive) setSelected(true);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {/* Subtle Lock Badge on Locked Images */}
      {isLocked && (
        <span
          data-print-hide="true"
          aria-label="Gambar terkunci"
          className="pointer-events-none absolute top-2 right-2 z-20 inline-flex items-center justify-center w-6 h-6 rounded-full bg-[var(--bg-elevated)]/90 border border-[var(--border-subtle)] text-[var(--text-secondary)] shadow-xs"
        >
          <LockIcon size={12} />
        </span>
      )}

      {/* Click-Only Floating Action Pill (never pops up on hover) */}
      {showControls && (
        <div
          data-print-hide="true"
          className="absolute -top-10 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 px-1.5 py-1 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] whitespace-nowrap"
        >
          {isLocked ? (
            <>
              <span className="inline-flex items-center gap-1 px-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                <LockIcon size={12} />
                <span>Terkunci</span>
              </span>
              <button
                type="button"
                onClick={() => onChange({ ...item, locked: false })}
                aria-label="Buka kunci gambar"
                data-tip="Buka kunci gambar agar bisa digeser & diubah ukuran"
                className="px-2 h-7 rounded-[6px] text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--text-on-accent)] inline-flex items-center gap-1 transition-colors"
              >
                <UnlockIcon size={12} />
                <span>Buka</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onPointerDown={startDrag}
                aria-label="Geser gambar"
                data-tip="Geser posisi gambar"
                className="w-7 h-7 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-grab active:cursor-grabbing"
              >
                <GripIcon size={13} />
              </button>

              {onBringForward && (
                <button
                  type="button"
                  onClick={() => onBringForward(item.id)}
                  aria-label="Bawa gambar ke lapisan depan"
                  data-tip={layerZ < 10 ? 'Naikkan ke atas teks' : 'Bawa ke lapisan depan'}
                  className="w-7 h-7 inline-flex items-center justify-center rounded-[6px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <LayerUpIcon size={13} />
                </button>
              )}

              {onSendBackward && (
                <button
                  type="button"
                  onClick={() => onSendBackward(item.id)}
                  aria-label="Kirim gambar ke lapisan belakang"
                  data-tip={layerZ <= 12 ? 'Kirim ke belakang teks' : 'Turunkan satu lapisan'}
                  className="w-7 h-7 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <LayerDownIcon size={13} />
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...item,
                    rotation: normalizeAngleDeg(rotation + 90),
                  })
                }
                aria-label="Putar gambar 90 derajat"
                data-tip="Putar +90° (atau tarik tuas putar di bawah)"
                className="w-7 h-7 inline-flex items-center justify-center rounded-[6px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <RotateIcon size={13} />
              </button>

              {rotation !== 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...item, rotation: 0 })}
                  aria-label="Reset sudut putar gambar ke 0 derajat"
                  data-tip="Reset rotasi ke 0°"
                  className="px-1.5 h-7 rounded-[6px] text-[11px] font-semibold tabular-nums bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-85"
                >
                  {rotation}°
                </button>
              )}

              <button
                type="button"
                onClick={() => onChange({ ...item, locked: true })}
                aria-label="Kunci posisi gambar"
                data-tip="Kunci posisi & ukuran gambar"
                className="w-7 h-7 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <LockIcon size={13} />
              </button>

              {onDuplicate && (
                <button
                  type="button"
                  onClick={() => onDuplicate(item)}
                  aria-label="Duplikat gambar"
                  data-tip="Duplikat gambar"
                  className="w-7 h-7 inline-flex items-center justify-center rounded-[6px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <CopyIcon size={13} />
                </button>
              )}

              <button
                type="button"
                onClick={resetNaturalAspect}
                aria-label="Kembalikan rasio asli gambar"
                data-tip="Kembalikan rasio asli"
                className="px-2 h-7 rounded-[6px] text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                Rasio asli
              </button>

              <button
                type="button"
                onClick={() => onDelete(item.id)}
                aria-label="Hapus gambar"
                data-tip="Hapus gambar (Del)"
                className="w-7 h-7 inline-flex items-center justify-center rounded-[6px] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                <CloseIcon size={13} />
              </button>
            </>
          )}
        </div>
      )}

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={item.src}
        alt={item.alt || 'Gambar catatan'}
        width={item.width}
        height={item.height}
        draggable={false}
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            naturalAspectRef.current = img.naturalHeight / img.naturalWidth;
          }
        }}
        onPointerDown={startDrag}
        style={{ height: `${item.height}px` }}
        className={`w-full block object-cover rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] ${
          isInteractive ? (isLocked ? 'cursor-default' : selected ? 'cursor-move' : 'cursor-pointer') : ''
        }`}
      />

      {/* 8 Resize Handles (4 Circular Corners + 4 Edge Pills) with generous invisible touch hit areas */}
      {showTransformHandles && (
        <div data-print-hide="true">
          {/* 4 Circular Corner Handles (Proportional Scaling) */}
          <button
            type="button"
            onPointerDown={(e) => startResize('nw', e)}
            aria-label="Ubah ukuran dari sudut kiri atas"
            data-tip="Tarik sudut untuk ubah skala (Shift = bebas)"
            className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-125 transition-transform cursor-nwse-resize after:content-[''] after:absolute after:-inset-2.5"
          />
          <button
            type="button"
            onPointerDown={(e) => startResize('ne', e)}
            aria-label="Ubah ukuran dari sudut kanan atas"
            data-tip="Tarik sudut untuk ubah skala (Shift = bebas)"
            className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-125 transition-transform cursor-nesw-resize after:content-[''] after:absolute after:-inset-2.5"
          />
          <button
            type="button"
            onPointerDown={(e) => startResize('sw', e)}
            aria-label="Ubah ukuran dari sudut kiri bawah"
            data-tip="Tarik sudut untuk ubah skala (Shift = bebas)"
            className="absolute -bottom-2 -left-2 w-4 h-4 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-125 transition-transform cursor-nesw-resize after:content-[''] after:absolute after:-inset-2.5"
          />
          <button
            type="button"
            onPointerDown={(e) => startResize('se', e)}
            aria-label="Ubah ukuran gambar"
            data-tip="Tarik sudut untuk ubah skala (Shift = bebas)"
            className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-125 transition-transform cursor-nwse-resize after:content-[''] after:absolute after:-inset-2.5"
          />

          {/* 4 Side Pill Handles (edge width/height crop & resize) */}
          {item.width >= 100 && (
            <>
              <button
                type="button"
                onPointerDown={(e) => startResize('n', e)}
                aria-label="Ubah tinggi dari atas"
                data-tip="Tarik sisi atas untuk sesuaikan tinggi"
                className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-6 h-2.5 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-110 transition-transform cursor-ns-resize after:content-[''] after:absolute after:-inset-2.5"
              />
              <button
                type="button"
                onPointerDown={(e) => startResize('s', e)}
                aria-label="Ubah tinggi dari bawah"
                data-tip="Tarik sisi bawah untuk sesuaikan tinggi"
                className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-2.5 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-110 transition-transform cursor-ns-resize after:content-[''] after:absolute after:-inset-2.5"
              />
            </>
          )}
          {item.height >= 80 && (
            <>
              <button
                type="button"
                onPointerDown={(e) => startResize('w', e)}
                aria-label="Ubah lebar dari kiri"
                data-tip="Tarik sisi kiri untuk sesuaikan lebar"
                className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-2.5 h-6 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-110 transition-transform cursor-ew-resize after:content-[''] after:absolute after:-inset-2.5"
              />
              <button
                type="button"
                onPointerDown={(e) => startResize('e', e)}
                aria-label="Ubah lebar dari kanan"
                data-tip="Tarik sisi kanan untuk sesuaikan lebar"
                className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-2.5 h-6 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-110 transition-transform cursor-ew-resize after:content-[''] after:absolute after:-inset-2.5"
              />
            </>
          )}

          {/* Rotation Stem + Handle */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 w-[1.5px] h-5 bg-[var(--accent)]/80"
          />
          <button
            type="button"
            onPointerDown={startRotate}
            aria-label="Putar gambar"
            data-tip="Seret untuk putar bebas (Shift = kelipatan 15°)"
            className="absolute -bottom-11 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] text-[var(--accent)] shadow-sm hover:scale-110 transition-transform inline-flex items-center justify-center cursor-grab active:cursor-grabbing after:content-[''] after:absolute after:-inset-2"
          >
            <RotateIcon size={12} />
          </button>

          {/* Live Dimension / Angle Badge while Transforming */}
          {(liveSize || liveAngle !== null) && (
            <div className="pointer-events-none absolute -bottom-[72px] left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-[6px] bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[10px] font-semibold tabular-nums shadow-sm whitespace-nowrap">
              {liveAngle !== null ? `${liveAngle}°` : `${liveSize!.w} × ${liveSize!.h}`}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}
