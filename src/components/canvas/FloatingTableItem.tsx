'use client';

import { useEffect, useRef, useState } from 'react';
import type { CanvasTableItem } from '@/types/note';
import { CloseIcon, CopyIcon, GripIcon } from '@/components/icons/Icons';

interface FloatingTableItemProps {
  item: CanvasTableItem;
  isInteractive: boolean;
  zoom?: number;
  onChange: (next: CanvasTableItem) => void;
  onDuplicate?: (item: CanvasTableItem) => void;
  onDelete: (id: string) => void;
}

export function FloatingTableItem({
  item,
  isInteractive,
  zoom = 1,
  onChange,
  onDuplicate,
  onDelete,
}: FloatingTableItemProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(false);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);

  useEffect(() => {
    if (!selected) return;
    function onOutsideDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setSelected(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSelected(false);
      }
    }
    window.addEventListener('pointerdown', onOutsideDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onOutsideDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selected]);

  function startDrag(e: React.PointerEvent<HTMLButtonElement>) {
    if (!isInteractive) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    const scale = zoom > 0 ? zoom : 1;
    setSelected(true);

    function onMove(ev: PointerEvent) {
      onChange({
        ...item,
        x: Math.max(8, Math.round(origX + (ev.clientX - startX) / scale)),
        y: Math.max(8, Math.round(origY + (ev.clientY - startY) / scale)),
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

  function startResize(side: 'e' | 'w', e: React.PointerEvent<HTMLButtonElement>) {
    if (!isInteractive) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(true);
    const startX = e.clientX;
    const origW = item.width;
    const origX = item.x;
    const scale = zoom > 0 ? zoom : 1;
    setLiveWidth(Math.round(origW));

    function onMove(ev: PointerEvent) {
      const dx = (ev.clientX - startX) / scale;
      if (side === 'e') {
        const nextW = Math.min(840, Math.max(220, Math.round(origW + dx)));
        setLiveWidth(nextW);
        onChange({ ...item, width: nextW });
      } else {
        const nextW = Math.min(840, Math.max(220, Math.round(origW - dx)));
        const nextX = Math.max(8, Math.round(origX + (origW - nextW)));
        setLiveWidth(nextW);
        onChange({ ...item, x: nextX, width: nextW });
      }
    }
    function onUp() {
      setLiveWidth(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function updateCell(rIdx: number, cIdx: number, value: string) {
    const nextRows = item.rows.map((row, ri) =>
      ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? value : cell)) : row
    );
    onChange({ ...item, rows: nextRows });
  }

  function addRow() {
    const colCount = item.rows[0]?.length || 3;
    onChange({
      ...item,
      rows: [...item.rows, Array.from({ length: colCount }, () => '')],
    });
  }

  function removeRow() {
    if (item.rows.length <= 2) return;
    onChange({ ...item, rows: item.rows.slice(0, -1) });
  }

  function addColumn() {
    if ((item.rows[0]?.length || 0) >= 8) return;
    onChange({
      ...item,
      rows: item.rows.map((row, idx) => [...row, idx === 0 ? `Kolom ${row.length + 1}` : '']),
    });
  }

  function removeColumn() {
    if ((item.rows[0]?.length || 0) <= 2) return;
    onChange({
      ...item,
      rows: item.rows.map((row) => row.slice(0, -1)),
    });
  }

  const isComic = item.style === 'comic';
  const showControls = isInteractive && selected;

  return (
    <div
      ref={containerRef}
      style={{
        left: `${item.x}px`,
        top: `${item.y}px`,
        width: `${item.width}px`,
        maxWidth: 'calc(100% - 16px)',
      }}
      className={`absolute z-15 rounded-[12px] ${
        isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
      } ${showControls ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-transparent z-25' : ''}`}
      onPointerDown={() => {
        if (isInteractive) setSelected(true);
      }}
      onFocus={() => {
        if (isInteractive) setSelected(true);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (isInteractive) setSelected(true);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {/* Click-Only Contextual Table Bar (never pops up on hover!) */}
      {showControls && (
        <div
          data-print-hide="true"
          role="toolbar"
          aria-label="Pengaturan tabel"
          className="absolute -top-10 left-0 flex flex-wrap items-center gap-0.5 px-1.5 py-1 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] z-30"
        >
          <button
            type="button"
            onPointerDown={startDrag}
            aria-label="Geser tabel"
            data-tip="Geser posisi tabel"
            className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-grab active:cursor-grabbing"
          >
            <GripIcon size={13} />
          </button>

          <button
            type="button"
            onClick={addRow}
            data-tip="Tambah 1 baris di bawah"
            className="px-1.5 h-6 rounded-[6px] text-[11px] font-medium hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
          >
            + Baris
          </button>
          <button
            type="button"
            onClick={addColumn}
            data-tip="Tambah 1 kolom di kanan"
            className="px-1.5 h-6 rounded-[6px] text-[11px] font-medium hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
          >
            + Kolom
          </button>
          <button
            type="button"
            onClick={removeRow}
            disabled={item.rows.length <= 2}
            data-tip="Hapus baris terakhir"
            className="px-1.5 h-6 rounded-[6px] text-[11px] font-medium hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] disabled:opacity-40"
          >
            - Baris
          </button>
          <button
            type="button"
            onClick={removeColumn}
            disabled={(item.rows[0]?.length || 0) <= 2}
            data-tip="Hapus kolom terakhir"
            className="px-1.5 h-6 rounded-[6px] text-[11px] font-medium hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] disabled:opacity-40"
          >
            - Kolom
          </button>

          <button
            type="button"
            onClick={() =>
              onChange({ ...item, style: isComic ? 'clean' : 'comic' })
            }
            data-tip="Ganti gaya tabel Comic Sans atau Rapi"
            className="px-2 h-6 rounded-[6px] text-[11px] font-bold bg-[var(--accent-soft)] text-[var(--accent)] font-comic-note"
          >
            {isComic ? 'Comic Sans' : 'Rapi'}
          </button>

          {onDuplicate && (
            <button
              type="button"
              onClick={() => onDuplicate(item)}
              aria-label="Duplikat tabel"
              data-tip="Duplikat tabel"
              className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <CopyIcon size={12} />
            </button>
          )}

          <button
            type="button"
            onClick={() => onDelete(item.id)}
            aria-label="Hapus tabel"
            data-tip="Hapus tabel"
            className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
          >
            <CloseIcon size={12} />
          </button>
        </div>
      )}

      <div className="overflow-x-auto no-scrollbar">
        <table
          className={`w-full border-separate border-spacing-0 bg-[var(--bg-elevated)] ${
            isComic
              ? 'font-comic-note text-[15px] border-2 border-[var(--border-control)] rounded-[14px_11px_15px_12px/12px_15px_11px_14px] overflow-hidden'
              : 'text-sm border border-[var(--border-subtle)] rounded-[12px] overflow-hidden'
          }`}
        >
          <thead>
            <tr>
              {(item.rows[0] ?? []).map((cell, cIdx) => (
                <th
                  key={`h-${cIdx}`}
                  className={`p-0 text-left align-top ${
                    isComic
                      ? 'bg-[var(--accent-soft)] border-r-[1.5px] border-b-[1.5px] border-dashed border-[var(--border-control)] last:border-r-0'
                      : 'bg-[var(--bg-sidebar)] border-r border-b border-[var(--border-subtle)] last:border-r-0'
                  }`}
                >
                  <input
                    type="text"
                    readOnly={!isInteractive}
                    value={cell}
                    aria-label={`Header kolom ${cIdx + 1}`}
                    placeholder={`Kolom ${cIdx + 1}`}
                    onChange={(e) => updateCell(0, cIdx, e.target.value)}
                    className="w-full min-w-[78px] bg-transparent px-2.5 py-2 font-bold text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:outline-none focus:bg-[var(--accent)]/10"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {item.rows.slice(1).map((row, bodyIdx) => {
              const rIdx = bodyIdx + 1;
              return (
                <tr key={`r-${rIdx}`}>
                  {row.map((cell, cIdx) => (
                    <td
                      key={`c-${rIdx}-${cIdx}`}
                      className={`p-0 align-top ${
                        isComic
                          ? 'border-r-[1.5px] border-b-[1.5px] border-dashed border-[var(--border-control)] last:border-r-0'
                          : 'border-r border-b border-[var(--border-subtle)] last:border-r-0'
                      } ${rIdx === item.rows.length - 1 ? 'border-b-0' : ''}`}
                    >
                      <input
                        type="text"
                        readOnly={!isInteractive}
                        value={cell}
                        aria-label={`Baris ${rIdx} kolom ${cIdx + 1}`}
                        placeholder="..."
                        onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                        className="w-full min-w-[78px] bg-transparent px-2.5 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/45 focus:outline-none focus:bg-[var(--accent)]/8"
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Click-Only Side Pill Handles (Left + Right) */}
      {showControls && (
        <div data-print-hide="true">
          <button
            type="button"
            onPointerDown={(e) => startResize('w', e)}
            aria-label="Ubah lebar tabel dari kiri"
            data-tip="Tarik sisi kiri untuk ubah lebar"
            className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-2.5 h-7 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-110 transition-transform cursor-ew-resize"
          />
          <button
            type="button"
            onPointerDown={(e) => startResize('e', e)}
            aria-label="Ubah lebar tabel"
            data-tip="Tarik sisi kanan untuk ubah lebar"
            className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-2.5 h-7 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-110 transition-transform cursor-ew-resize"
          />
          {liveWidth !== null && (
            <div className="pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-[6px] bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[10px] font-semibold tabular-nums shadow-sm whitespace-nowrap">
              {liveWidth} px
            </div>
          )}
        </div>
      )}
    </div>
  );
}
