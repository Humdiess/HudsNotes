'use client';

import { useState } from 'react';
import type { CanvasImageItem } from '@/types/note';
import { CloseIcon, GripIcon } from '@/components/icons/Icons';

interface FloatingImageItemProps {
  item: CanvasImageItem;
  isInteractive: boolean;
  onChange: (next: CanvasImageItem) => void;
  onDelete: (id: string) => void;
}

export function FloatingImageItem({
  item,
  isInteractive,
  onChange,
  onDelete,
}: FloatingImageItemProps) {
  const [active, setActive] = useState(false);

  function startDrag(e: React.PointerEvent<HTMLElement>) {
    if (!isInteractive) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    setActive(true);

    function onMove(ev: PointerEvent) {
      onChange({
        ...item,
        x: Math.max(8, Math.round(origX + (ev.clientX - startX))),
        y: Math.max(8, Math.round(origY + (ev.clientY - startY))),
      });
    }
    function onUp() {
      setActive(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startResize(e: React.PointerEvent<HTMLButtonElement>) {
    if (!isInteractive) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const origW = item.width;
    const aspect = item.height > 0 ? item.height / item.width : 0.75;
    setActive(true);

    function onMove(ev: PointerEvent) {
      const nextW = Math.min(760, Math.max(110, Math.round(origW + (ev.clientX - startX))));
      onChange({
        ...item,
        width: nextW,
        height: Math.max(60, Math.round(nextW * aspect)),
      });
    }
    function onUp() {
      setActive(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  return (
    <figure
      style={{
        left: `${item.x}px`,
        top: `${item.y}px`,
        width: `${item.width}px`,
      }}
      className={`absolute z-10 group rounded-[12px] select-none ${
        isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
      } ${active ? 'ring-2 ring-[var(--accent)]' : ''}`}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {isInteractive && (
        <div
          className={`absolute -top-8 left-0 flex items-center gap-1 px-1.5 py-0.5 rounded-[8px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-sm transition-opacity ${
            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          <button
            type="button"
            onPointerDown={startDrag}
            aria-label="Geser gambar"
            title="Geser posisi gambar"
            className="w-6 h-6 inline-flex items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-grab active:cursor-grabbing"
          >
            <GripIcon size={13} />
          </button>
          <span className="text-[11px] text-[var(--text-secondary)] px-1 max-w-[140px] truncate">
            {item.alt || 'Gambar'}
          </span>
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            aria-label="Hapus gambar"
            className="w-6 h-6 inline-flex items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
          >
            <CloseIcon size={12} />
          </button>
        </div>
      )}

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={item.src}
        alt={item.alt || 'Gambar catatan'}
        width={item.width}
        height={item.height}
        draggable={false}
        onPointerDown={startDrag}
        className={`w-full h-auto block rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] ${
          isInteractive ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      />

      {isInteractive && (
        <button
          type="button"
          onPointerDown={startResize}
          aria-label="Ubah ukuran gambar"
          title="Tarik sudut untuk ubah ukuran"
          className={`absolute -bottom-2 -right-2 w-5 h-5 rounded-full bg-[var(--accent)] border-2 border-[var(--bg-canvas)] transition-opacity cursor-nwse-resize ${
            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        />
      )}
    </figure>
  );
}
