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
  const [liveBadge, setLiveBadge] = useState<string | null>(null);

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
      window.removeEventListener('pointercancel', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function startWidthResize(side: 'e' | 'w', e: React.PointerEvent<HTMLButtonElement>) {
    if (!isInteractive) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const origW = item.width;
    const origX = item.x;
    const scale = zoom > 0 ? zoom : 1;
    setIsDragging(true);
    setLiveBadge(`${Math.round(origW)} px`);

    function onMove(ev: PointerEvent) {
      const dx = (ev.clientX - startX) / scale;
      if (side === 'e') {
        const nextW = Math.min(720, Math.max(64, Math.round(origW + dx)));
        setLiveBadge(`${nextW} px`);
        onChange({ ...item, width: nextW });
      } else {
        const nextW = Math.min(720, Math.max(64, Math.round(origW - dx)));
        const nextX = Math.max(8, Math.round(origX + (origW - nextW)));
        setLiveBadge(`${nextW} px`);
        onChange({ ...item, x: nextX, width: nextW });
      }
    }
    function onUp() {
      setIsDragging(false);
      setLiveBadge(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function startCornerFontScale(
    corner: 'nw' | 'ne' | 'sw' | 'se',
    e: React.PointerEvent<HTMLButtonElement>
  ) {
    if (!isInteractive) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = Math.max(80, item.width);
    const origX = item.x;
    const origFont = item.fontSize;
    const scale = zoom > 0 ? zoom : 1;
    setIsDragging(true);
    setLiveBadge(`${origFont}px`);

    function onMove(ev: PointerEvent) {
      const dx = ((ev.clientX - startX) / scale) * (corner.includes('w') ? -1 : 1);
      const dy = ((ev.clientY - startY) / scale) * (corner.includes('n') ? -1 : 1);
      const delta = (dx + dy) / 2;
      const ratio = Math.max(0.45, Math.min(3.5, (origW + delta) / origW));
      const nextFont = Math.min(72, Math.max(11, Math.round(origFont * ratio)));
      const nextW = Math.min(720, Math.max(64, Math.round(origW * ratio)));
      const nextX = corner.includes('w')
        ? Math.max(8, Math.round(origX + (origW - nextW)))
        : origX;
      setLiveBadge(`${nextFont}px`);
      onChange({
        ...item,
        x: nextX,
        width: nextW,
        fontSize: nextFont,
      });
    }
    function onUp() {
      setIsDragging(false);
      setLiveBadge(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  const fontSizes = [15, 19, 25, 34];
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
        className={`relative inline-block rounded-[8px] transition-[border-color,background-color] ${
          isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
        } ${
          isFocused || isDragging
            ? 'ring-2 ring-[var(--accent)] bg-[var(--bg-elevated)]/90 shadow-xs'
            : 'border border-transparent'
        }`}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {/* Focus-only controls bar so hovering nearby labels (e.g. J / k) never covers text above */}
        {isInteractive && (isFocused || isDragging) && (
          <div
            data-print-hide="true"
            className="absolute -top-9 left-0 flex items-center gap-0.5 px-1.5 py-0.5 rounded-[9px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] whitespace-nowrap pointer-events-auto"
          >
            <button
              type="button"
              onPointerDown={startDrag}
              aria-label="Geser kotak teks"
              data-tip="Geser posisi teks"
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
              data-tip="Ubah font Comic Sans atau standar"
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
              className="px-1.5 h-6 rounded-[5px] text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] tabular-nums"
              data-tip="Ubah ukuran huruf (atau tarik sudut)"
            >
              {item.fontSize}px
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onDelete(item.id)}
              aria-label="Hapus kotak teks"
              data-tip="Hapus kotak teks"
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
                if (isDragging) return;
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

            {/* Text Box Handles: 4 Corner Circles (Font Scale) + Left/Right Side Pills (Width) */}
            {isInteractive && (
              <div data-print-hide="true">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onPointerDown={(e) => startCornerFontScale('nw', e)}
                  aria-label="Skala ukuran teks kiri atas"
                  data-tip="Tarik sudut untuk perbesar/perkecil teks"
                  className="absolute -top-1.5 -left-1.5 w-3.5 h-3.5 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-xs cursor-nwse-resize"
                />
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onPointerDown={(e) => startCornerFontScale('ne', e)}
                  aria-label="Skala ukuran teks kanan atas"
                  data-tip="Tarik sudut untuk perbesar/perkecil teks"
                  className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-xs cursor-nesw-resize"
                />
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onPointerDown={(e) => startCornerFontScale('sw', e)}
                  aria-label="Skala ukuran teks kiri bawah"
                  data-tip="Tarik sudut untuk perbesar/perkecil teks"
                  className="absolute -bottom-1.5 -left-1.5 w-3.5 h-3.5 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-xs cursor-nesw-resize"
                />
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onPointerDown={(e) => startCornerFontScale('se', e)}
                  aria-label="Skala ukuran teks kanan bawah"
                  data-tip="Tarik sudut untuk perbesar/perkecil teks"
                  className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-xs cursor-nwse-resize"
                />
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onPointerDown={(e) => startWidthResize('w', e)}
                  aria-label="Ubah lebar kotak teks dari kiri"
                  data-tip="Tarik sisi kiri untuk ubah lebar kotak"
                  className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-2 h-5 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-xs cursor-ew-resize"
                />
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onPointerDown={(e) => startWidthResize('e', e)}
                  aria-label="Ubah lebar kotak teks"
                  data-tip="Tarik sisi kanan untuk ubah lebar kotak"
                  className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-2 h-5 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-xs cursor-ew-resize"
                />
                {liveBadge && (
                  <div className="pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-[6px] bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[10px] font-semibold tabular-nums shadow-sm whitespace-nowrap">
                    {liveBadge}
                  </div>
                )}
              </div>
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
