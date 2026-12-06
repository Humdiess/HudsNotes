'use client';

import type { SketchShapeKind } from '@/types/note';
import {
  FULL_INK_PALETTE,
  resolveInkColor,
} from '@/components/canvas/ink-geometry';
import { useTheme } from '@/components/ThemeProvider';

interface ColorPalettePopoverProps {
  selectedColor: string;
  onSelectColor: (color: string) => void;
  onClose: () => void;
}

export function ColorPalettePopover({
  selectedColor,
  onSelectColor,
  onClose,
}: ColorPalettePopoverProps) {
  const { theme } = useTheme();
  const customHex = selectedColor.startsWith('#')
    ? selectedColor
    : resolveInkColor(selectedColor, theme);

  return (
    <div
      role="dialog"
      aria-label="Pilih warna tinta"
      className="pointer-events-auto w-[280px] max-w-[calc(100vw-2rem)] rounded-[15px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-3"
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          Palet warna (24 + kustom)
        </span>
        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] cursor-pointer">
          <span>Kustom</span>
          <input
            type="color"
            value={customHex}
            aria-label="Pilih warna kustom"
            onChange={(e) => onSelectColor(e.target.value)}
            className="w-6 h-6 rounded-full border border-[var(--border-control)] bg-transparent p-0"
          />
        </label>
      </div>

      <div className="grid grid-cols-8 gap-1.5" role="group" aria-label="24 warna tinta">
        {FULL_INK_PALETTE.map((swatch) => {
          const active = selectedColor === swatch.id;
          const hex = theme === 'dark' ? swatch.dark : swatch.light;
          return (
            <button
              key={swatch.id}
              type="button"
              aria-label={swatch.label}
              aria-pressed={active}
              title={swatch.label}
              onClick={() => {
                onSelectColor(swatch.id);
                onClose();
              }}
              className={`w-7 h-7 rounded-full inline-flex items-center justify-center transition-transform ${
                active
                  ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-elevated)] scale-110'
                  : 'hover:scale-110'
              }`}
            >
              <span
                className="w-5 h-5 rounded-full border border-black/15"
                style={{ backgroundColor: hex }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface ShapeOption {
  id: SketchShapeKind;
  label: string;
  svg: React.ReactNode;
}

const LINE_SHAPES: ShapeOption[] = [
  {
    id: 'arrow',
    label: 'Panah',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 19L19 5M12 5h7v7" />
      </svg>
    ),
  },
  {
    id: 'doubleArrow',
    label: 'Panah 2 arah',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 19L19 5M13 5h6v6M11 19H5v-6" />
      </svg>
    ),
  },
  {
    id: 'line',
    label: 'Garis lurus',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
        <path d="M5 19L19 5" />
      </svg>
    ),
  },
  {
    id: 'dashedLine',
    label: 'Garis putus',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeDasharray="4 4" aria-hidden="true">
        <path d="M4 12h16" />
      </svg>
    ),
  },
];

const BASIC_SHAPES: ShapeOption[] = [
  {
    id: 'rect',
    label: 'Kotak',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <rect x="4" y="6" width="16" height="12" />
      </svg>
    ),
  },
  {
    id: 'roundedRect',
    label: 'Kotak bulat',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <rect x="4" y="6" width="16" height="12" rx="4" />
      </svg>
    ),
  },
  {
    id: 'ellipse',
    label: 'Lingkaran',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <ellipse cx="12" cy="12" rx="8" ry="6.5" />
      </svg>
    ),
  },
  {
    id: 'triangle',
    label: 'Segitiga',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4.5L20 19H4L12 4.5Z" />
      </svg>
    ),
  },
  {
    id: 'diamond',
    label: 'Belah ketupat',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4L20 12L12 20L4 12Z" />
      </svg>
    ),
  },
  {
    id: 'star',
    label: 'Bintang',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3.5l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.5l-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.5Z" />
      </svg>
    ),
  },
  {
    id: 'heart',
    label: 'Hati',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />
      </svg>
    ),
  },
  {
    id: 'callout',
    label: 'Balon catatan',
    svg: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16h-6.5L6.5 20v-4H7a2.5 2.5 0 0 1-2.5-2.5v-7Z" />
      </svg>
    ),
  },
];

interface ShapePickerPopoverProps {
  activeShape: SketchShapeKind;
  shapeFilled: boolean;
  onSelectShape: (shape: SketchShapeKind) => void;
  onToggleFill: () => void;
  onClose: () => void;
}

export function ShapePickerPopover({
  activeShape,
  shapeFilled,
  onSelectShape,
  onToggleFill,
  onClose,
}: ShapePickerPopoverProps) {
  return (
    <div
      role="dialog"
      aria-label="Pilih bentuk dan panah"
      className="pointer-events-auto w-[300px] max-w-[calc(100vw-2rem)] rounded-[15px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          Bentuk & Panah (12)
        </span>
        <button
          type="button"
          onClick={onToggleFill}
          aria-pressed={shapeFilled}
          className={`px-2 py-0.5 rounded-[7px] text-xs font-medium border transition-colors ${
            shapeFilled
              ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold'
              : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          Isi: {shapeFilled ? 'Berwarna' : 'Polos'}
        </button>
      </div>

      <div>
        <p className="text-[11px] text-[var(--text-secondary)] mb-1">Garis & Panah</p>
        <div className="grid grid-cols-4 gap-1">
          {LINE_SHAPES.map((item) => {
            const active = activeShape === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                aria-pressed={active}
                title={item.label}
                onClick={() => {
                  onSelectShape(item.id);
                  onClose();
                }}
                className={`h-9 rounded-[9px] inline-flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                    : 'bg-[var(--bg-sidebar)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {item.svg}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-[11px] text-[var(--text-secondary)] mb-1">
          Bentuk & Diagram (tahan Shift untuk proporsi presisi)
        </p>
        <div className="grid grid-cols-4 gap-1">
          {BASIC_SHAPES.map((item) => {
            const active = activeShape === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                aria-pressed={active}
                title={item.label}
                onClick={() => {
                  onSelectShape(item.id);
                  onClose();
                }}
                className={`h-9 rounded-[9px] inline-flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                    : 'bg-[var(--bg-sidebar)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {item.svg}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
