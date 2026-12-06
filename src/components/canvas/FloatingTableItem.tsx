'use client';

import { useState } from 'react';
import type { CanvasTableItem } from '@/types/note';
import { CloseIcon, GripIcon } from '@/components/icons/Icons';

interface FloatingTableItemProps {
  item: CanvasTableItem;
  isInteractive: boolean;
  onChange: (next: CanvasTableItem) => void;
  onDelete: (id: string) => void;
}

export function FloatingTableItem({
  item,
  isInteractive,
  onChange,
  onDelete,
}: FloatingTableItemProps) {
  const [focused, setFocused] = useState(false);

  function startDrag(e: React.PointerEvent<HTMLButtonElement>) {
    if (!isInteractive) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    setFocused(true);

    function onMove(ev: PointerEvent) {
      onChange({
        ...item,
        x: Math.max(8, Math.round(origX + (ev.clientX - startX))),
        y: Math.max(8, Math.round(origY + (ev.clientY - startY))),
      });
    }
    function onUp() {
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

    function onMove(ev: PointerEvent) {
      onChange({
        ...item,
        width: Math.min(820, Math.max(240, Math.round(origW + (ev.clientX - startX)))),
      });
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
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

  return (
    <div
      style={{
        left: `${item.x}px`,
        top: `${item.y}px`,
        width: `${item.width}px`,
        maxWidth: 'calc(100% - 16px)',
      }}
      className={`absolute z-15 group ${
        isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {/* Contextual Table Bar */}
      {isInteractive && (
        <div
          className={`absolute -top-9 left-0 flex flex-wrap items-center gap-1 px-1.5 py-1 rounded-[9px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-sm transition-opacity z-20 ${
            focused ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          <button
            type="button"
            onPointerDown={startDrag}
            aria-label="Geser tabel"
            title="Geser posisi tabel"
            className="w-6 h-6 inline-flex items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-grab active:cursor-grabbing"
          >
            <GripIcon size={13} />
          </button>

          <button
            type="button"
            onClick={addRow}
            className="px-1.5 h-6 rounded-[5px] text-[11px] font-medium hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
          >
            + Baris
          </button>
          <button
            type="button"
            onClick={addColumn}
            className="px-1.5 h-6 rounded-[5px] text-[11px] font-medium hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
          >
            + Kolom
          </button>
          <button
            type="button"
            onClick={removeRow}
            disabled={item.rows.length <= 2}
            className="px-1.5 h-6 rounded-[5px] text-[11px] font-medium hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] disabled:opacity-40"
          >
            - Baris
          </button>
          <button
            type="button"
            onClick={removeColumn}
            disabled={(item.rows[0]?.length || 0) <= 2}
            className="px-1.5 h-6 rounded-[5px] text-[11px] font-medium hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] disabled:opacity-40"
          >
            - Kolom
          </button>

          <button
            type="button"
            onClick={() =>
              onChange({ ...item, style: isComic ? 'clean' : 'comic' })
            }
            className="px-2 h-6 rounded-[5px] text-[11px] font-bold bg-[var(--accent-soft)] text-[var(--accent)] font-comic-note"
          >
            {isComic ? 'Comic Sans' : 'Rapi'}
          </button>

          <button
            type="button"
            onClick={() => onDelete(item.id)}
            aria-label="Hapus tabel"
            className="w-6 h-6 inline-flex items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
          >
            <CloseIcon size={12} />
          </button>
        </div>
      )}

      <div className="overflow-x-auto">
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

      {isInteractive && (
        <button
          type="button"
          onPointerDown={startResize}
          aria-label="Ubah lebar tabel"
          title="Tarik untuk ubah lebar tabel"
          className={`absolute top-1/2 -right-2 -translate-y-1/2 w-3.5 h-8 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-control)] transition-opacity cursor-ew-resize ${
            focused ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        />
      )}
    </div>
  );
}
