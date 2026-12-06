'use client';

import { useEffect, useRef, useState } from 'react';
import type { CanvasTextBox } from '@/types/note';
import { CloseIcon, GripIcon } from '@/components/icons/Icons';

interface FloatingTextBoxProps {
  item: CanvasTextBox;
  isInteractive: boolean;
  zoom?: number;
  autoFocus?: boolean;
  onChange: (next: CanvasTextBox) => void;
  onDelete: (id: string) => void;
}

export function FloatingTextBox({
  item,
  isInteractive,
  zoom = 1,
  autoFocus = false,
  onChange,
  onDelete,
}: FloatingTextBoxProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isFocused, setIsFocused] = useState(autoFocus);
  const [isDragging, setIsDragging] = useState(false);

  // Auto-resize height to match text content while editing
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(30, el.scrollHeight)}px`;
  }, [isFocused, item.text, item.width, item.fontSize, item.fontFamily]);

  useEffect(() => {
    if (isFocused) {
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [isFocused]);

  function startDrag(e: React.PointerEvent<HTMLButtonElement>) {
    if (!isInteractive) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    const scale = zoom > 0 ? zoom : 1;
    setIsDragging(true);

    function onMove(ev: PointerEvent) {
      onChange({
        ...item,
        x: Math.max(8, Math.round(origX + (ev.clientX - startX) / scale)),
        y: Math.max(8, Math.round(origY + (ev.clientY - startY) / scale)),
      });
    }
    function onUp() {
      setIsDragging(false);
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
    const scale = zoom > 0 ? zoom : 1;

    function onMove(ev: PointerEvent) {
      onChange({
        ...item,
        width: Math.min(
          720,
          Math.max(64, Math.round(origW + (ev.clientX - startX) / scale))
        ),
      });
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  const fontSizes = [15, 19, 25];
  const isEditing = isFocused || isDragging || !item.text.trim();
  const fontClass = item.fontFamily === 'comic' ? 'font-comic-note font-bold' : '';

  return (
    <div
      style={{
        left: `${item.x}px`,
        top: `${item.y}px`,
        maxWidth: `${item.width}px`,
      }}
      className="pointer-events-none absolute z-20"
    >
      {/* Inline-block wrapper hugs the ACTUAL text width so empty space to the right never captures clicks! */}
      <div
        style={
          isEditing
            ? { width: `${Math.min(item.width, Math.max(110, item.text ? item.width : 150))}px` }
            : undefined
        }
        className={`relative inline-block group rounded-[8px] transition-[border-color,background-color] ${
          isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
        } ${
          isFocused || isDragging
            ? 'border border-[var(--accent)]/60 bg-[var(--bg-elevated)]/88 shadow-xs'
            : 'border border-transparent hover:border-[var(--border-subtle)]/80'
        }`}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {/* Subtle hover/focus controls bar */}
        {isInteractive && (
          <div
            className={`absolute -top-8 left-0 flex items-center gap-1 px-1.5 py-0.5 rounded-[8px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-sm transition-opacity whitespace-nowrap ${
              isFocused || isDragging
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto'
            }`}
          >
            <button
              type="button"
              onPointerDown={startDrag}
              aria-label="Geser kotak teks"
              title="Geser posisi"
              className="w-6 h-6 inline-flex items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-grab active:cursor-grabbing"
            >
              <GripIcon size={13} />
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                onChange({
                  ...item,
                  fontFamily: item.fontFamily === 'comic' ? 'sans' : 'comic',
                })
              }
              className="px-1.5 h-6 rounded-[5px] text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] font-comic-note"
              title="Ubah font Comic Sans atau standar"
            >
              {item.fontFamily === 'comic' ? 'Comic' : 'Sans'}
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const idx = fontSizes.indexOf(item.fontSize);
                const nextSize = fontSizes[(idx + 1) % fontSizes.length];
                onChange({ ...item, fontSize: nextSize });
              }}
              className="px-1.5 h-6 rounded-[5px] text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              title="Ubah ukuran huruf"
            >
              {item.fontSize}px
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onDelete(item.id)}
              aria-label="Hapus kotak teks"
              className="w-6 h-6 inline-flex items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
            >
              <CloseIcon size={12} />
            </button>
          </div>
        )}

        {isEditing ? (
          <>
            <textarea
              ref={textareaRef}
              rows={1}
              readOnly={!isInteractive}
              value={item.text}
              aria-label="Teks bebas di kanvas"
              placeholder="Ketik..."
              onFocus={() => setIsFocused(true)}
              onBlur={() => {
                setIsFocused(false);
                if (!item.text.trim()) {
                  onDelete(item.id);
                }
              }}
              onChange={(e) => onChange({ ...item, text: e.target.value })}
              style={{
                fontSize: `${item.fontSize}px`,
                lineHeight: 1.4,
              }}
              className={`w-full block bg-transparent px-1.5 py-0.5 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 resize-none overflow-hidden focus:outline-none ${fontClass}`}
            />

            {isInteractive && (
              <button
                type="button"
                onPointerDown={startResize}
                aria-label="Ubah lebar kotak teks"
                title="Tarik untuk ubah lebar"
                className="absolute top-1/2 -right-2 -translate-y-1/2 w-3.5 h-7 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-control)] cursor-ew-resize"
              />
            )}
          </>
        ) : (
          <div
            role="button"
            tabIndex={isInteractive ? 0 : -1}
            aria-label={`Edit teks: ${item.text}`}
            onClick={() => {
              if (isInteractive) setIsFocused(true);
            }}
            onKeyDown={(e) => {
              if (isInteractive && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                setIsFocused(true);
              }
            }}
            style={{
              fontSize: `${item.fontSize}px`,
              lineHeight: 1.4,
            }}
            className={`px-1.5 py-0.5 whitespace-pre-wrap break-words text-[var(--text-primary)] cursor-text select-text ${fontClass}`}
          >
            {item.text}
          </div>
        )}
      </div>
    </div>
  );
}
