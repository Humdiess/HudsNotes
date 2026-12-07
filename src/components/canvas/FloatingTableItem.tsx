'use client';

import { useEffect, useRef, useState } from 'react';
import type { CanvasTableItem } from '@/types/note';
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

interface FloatingTableItemProps {
  item: CanvasTableItem;
  isInteractive: boolean;
  zoom?: number;
  onChange: (next: CanvasTableItem) => void;
  onBringForward?: (id: string) => void;
  onSendBackward?: (id: string) => void;
  onDuplicate?: (item: CanvasTableItem) => void;
  onDelete: (id: string) => void;
}

export function FloatingTableItem({
  item,
  isInteractive,
  zoom = 1,
  onChange,
  onBringForward,
  onSendBackward,
  onDuplicate,
  onDelete,
}: FloatingTableItemProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(false);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const [liveAngle, setLiveAngle] = useState<number | null>(null);
  const isLocked = Boolean(item.locked);
  const layerZ = item.zIndex ?? 20;
  const rotation = item.rotation ?? 0;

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
    if (!isInteractive || isLocked) return;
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
    if (!isInteractive || isLocked) return;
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

  function startRotate(e: React.PointerEvent<HTMLButtonElement>) {
    if (!isInteractive || isLocked || !containerRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(true);
    const rect = containerRef.current.getBoundingClientRect();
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

  function updateCell(rIdx: number, cIdx: number, value: string) {
    if (isLocked) return;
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
  const showTransformHandles = showControls && !isLocked;

  return (
    <div
      ref={containerRef}
      style={{
        left: `${item.x}px`,
        top: `${item.y}px`,
        width: `${item.width}px`,
        maxWidth: 'calc(100% - 16px)',
        zIndex: showControls ? Math.max(30, layerZ) : layerZ,
        transform: rotation ? `rotate(${rotation}deg)` : undefined,
        transformOrigin: 'center center',
      }}
      className={`absolute rounded-[12px] ${
        isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
      } ${
        showControls
          ? isLocked
            ? 'ring-2 ring-dashed ring-[var(--border-control)]'
            : 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-transparent'
          : ''
      }`}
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
      {isLocked && (
        <span
          data-print-hide="true"
          aria-label="Tabel terkunci"
          className="pointer-events-none absolute -top-2 -right-2 z-20 inline-flex items-center justify-center w-6 h-6 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] shadow-xs"
        >
          <LockIcon size={12} />
        </span>
      )}

      {/* Click-Only Contextual Table Bar (never pops up on hover!) */}
      {showControls && (
        <div
          data-print-hide="true"
          role="toolbar"
          aria-label="Pengaturan tabel"
          className="absolute -top-10 left-0 max-w-[calc(100vw-24px)] flex flex-wrap items-center gap-0.5 px-1.5 py-1 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] z-30"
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
                aria-label="Buka kunci tabel"
                data-tip="Buka kunci tabel"
                className="px-2 h-6 rounded-[6px] text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--text-on-accent)] inline-flex items-center gap-1 transition-colors"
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

              {onBringForward && (
                <button
                  type="button"
                  onClick={() => onBringForward(item.id)}
                  aria-label="Bawa tabel ke lapisan depan"
                  data-tip={layerZ < 10 ? 'Naikkan ke atas teks' : 'Bawa ke lapisan depan'}
                  className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <LayerUpIcon size={12} />
                </button>
              )}

              {onSendBackward && (
                <button
                  type="button"
                  onClick={() => onSendBackward(item.id)}
                  aria-label="Kirim tabel ke lapisan belakang"
                  data-tip={layerZ <= 12 ? 'Kirim ke belakang teks' : 'Turunkan satu lapisan'}
                  className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <LayerDownIcon size={12} />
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
                aria-label="Putar tabel 90 derajat"
                data-tip="Putar +90° (atau tarik tuas putar di bawah)"
                className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <RotateIcon size={12} />
              </button>

              {rotation !== 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...item, rotation: 0 })}
                  aria-label="Reset sudut tabel ke 0 derajat"
                  data-tip="Reset rotasi ke 0°"
                  className="px-1.5 h-6 rounded-[6px] text-[10px] font-semibold tabular-nums bg-[var(--accent-soft)] text-[var(--accent)]"
                >
                  {rotation}°
                </button>
              )}

              <button
                type="button"
                onClick={() => onChange({ ...item, locked: true })}
                aria-label="Kunci tabel"
                data-tip="Kunci posisi & isi tabel"
                className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <LockIcon size={12} />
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
            </>
          )}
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
                    readOnly={!isInteractive || isLocked}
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
                        readOnly={!isInteractive || isLocked}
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
      {showTransformHandles && (
        <div data-print-hide="true">
          <button
            type="button"
            onPointerDown={(e) => startResize('w', e)}
            aria-label="Ubah lebar tabel dari kiri"
            data-tip="Tarik sisi kiri untuk ubah lebar"
            className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-2.5 h-7 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-110 transition-transform cursor-ew-resize after:content-[''] after:absolute after:-inset-2.5"
          />
          <button
            type="button"
            onPointerDown={(e) => startResize('e', e)}
            aria-label="Ubah lebar tabel"
            data-tip="Tarik sisi kanan untuk ubah lebar"
            className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-2.5 h-7 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] shadow-sm hover:scale-110 transition-transform cursor-ew-resize after:content-[''] after:absolute after:-inset-2.5"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 w-[1.5px] h-5 bg-[var(--accent)]/80"
          />
          <button
            type="button"
            onPointerDown={startRotate}
            aria-label="Putar tabel"
            data-tip="Seret untuk putar bebas (Shift = kelipatan 15°)"
            className="absolute -bottom-11 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)] text-[var(--accent)] shadow-sm hover:scale-110 transition-transform inline-flex items-center justify-center cursor-grab active:cursor-grabbing after:content-[''] after:absolute after:-inset-2"
          >
            <RotateIcon size={12} />
          </button>
          {(liveWidth !== null || liveAngle !== null) && (
            <div className="pointer-events-none absolute -bottom-[72px] left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-[6px] bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[10px] font-semibold tabular-nums shadow-sm whitespace-nowrap">
              {liveAngle !== null ? `${liveAngle}°` : `${liveWidth} px`}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
