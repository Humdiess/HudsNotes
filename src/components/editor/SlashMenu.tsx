'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BulletListIcon,
  ChecklistIcon,
  CodeIcon,
  ImageIcon,
  MathSigmaIcon,
  QuoteIcon,
  SketchIcon,
  TableIcon,
} from '@/components/icons/Icons';

export interface SlashAction {
  id: string;
  label: string;
  keywords: string;
  description: string;
  icon: React.ReactNode;
}

interface SlashMenuProps {
  query: string;
  position: { top: number; left: number };
  onSelect: (actionId: string) => void;
  onClose: () => void;
}

const SLASH_ACTIONS: SlashAction[] = [
  {
    id: 'math',
    label: 'Rumus / Persamaan',
    keywords: 'rumus math equation latex simbol katex sigma pecahan',
    description: 'Tulis persamaan & simbol matematika (LaTeX)',
    icon: <MathSigmaIcon size={16} />,
  },
  {
    id: 'table',
    label: 'Tabel Comic Sans',
    keywords: 'tabel table grid kolom baris',
    description: 'Sisipkan tabel 3x3 bergaya santai',
    icon: <TableIcon size={16} />,
  },
  {
    id: 'sketch',
    label: 'Kanvas coret-coret',
    keywords: 'coret sketch excalidraw gambar diagram',
    description: 'Papan sketsa tangan dan diagram',
    icon: <SketchIcon size={16} />,
  },
  {
    id: 'image',
    label: 'Sisipkan gambar',
    keywords: 'gambar image foto upload',
    description: 'Unggah dari perangkat atau tempel langsung',
    icon: <ImageIcon size={16} />,
  },
  {
    id: 'checklist',
    label: 'Daftar checklist',
    keywords: 'todo tugas checklist centang',
    description: 'Daftar tugas yang bisa dicentang',
    icon: <ChecklistIcon size={16} />,
  },
  {
    id: 'heading2',
    label: 'Judul bagian',
    keywords: 'heading judul h2 subjudul',
    description: 'Judul sedang untuk membagi isi catatan',
    icon: <span className="text-xs font-bold">H2</span>,
  },
  {
    id: 'bullet',
    label: 'Daftar poin',
    keywords: 'bullet list poin daftar',
    description: 'Daftar berpoin sederhana',
    icon: <BulletListIcon size={16} />,
  },
  {
    id: 'quote',
    label: 'Kutipan',
    keywords: 'quote kutipan catatan',
    description: 'Sorot kalimat penting',
    icon: <QuoteIcon size={16} />,
  },
  {
    id: 'code',
    label: 'Blok kode',
    keywords: 'code kode snippet terminal',
    description: 'Tulis potongan kode monospace',
    icon: <CodeIcon size={16} />,
  },
  {
    id: 'date',
    label: 'Tanggal hari ini',
    keywords: 'tanggal date hari ini waktu',
    description: 'Sisipkan tanggal lengkap otomatis',
    icon: <span className="text-[11px] font-semibold">Tgl</span>,
  },
  {
    id: 'divider',
    label: 'Garis pemisah',
    keywords: 'garis divider hr pisah',
    description: 'Pisahkan bagian catatan dengan garis tipis',
    icon: <span className="text-xs font-bold">---</span>,
  },
];

export function SlashMenu({
  query,
  position,
  onSelect,
  onClose,
}: SlashMenuProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SLASH_ACTIONS;
    return SLASH_ACTIONS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.includes(q)
    );
  }, [query]);

  const safeIndex = filtered.length
    ? Math.min(selectedIndex, filtered.length - 1)
    : 0;

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length ? (prev + 1) % filtered.length : 0
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[safeIndex]) {
        e.preventDefault();
        onSelect(filtered[safeIndex].id);
      }
    }
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [filtered, onClose, onSelect, safeIndex]);

  if (filtered.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Sisipkan blok catatan"
      style={{
        top: `${position.top}px`,
        left: `${position.left}px`,
      }}
      className="fixed z-[75] w-[272px] max-w-[calc(100vw-2rem)] rounded-[14px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-1.5"
    >
      <p className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
        Sisipkan blok
      </p>
      <div className="max-h-[260px] overflow-y-auto space-y-0.5">
        {filtered.map((item, idx) => {
          const active = idx === safeIndex;
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={active}
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(item.id);
              }}
              onMouseEnter={() => setSelectedIndex(idx)}
              className={`w-full px-2.5 py-2 rounded-[9px] flex items-center gap-2.5 text-left transition-colors ${
                active
                  ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
              }`}
            >
              <span className="w-7 h-7 rounded-[7px] bg-[var(--bg-sidebar)] text-[var(--accent)] inline-flex items-center justify-center shrink-0">
                {item.icon}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium leading-tight">
                  {item.label}
                </span>
                <span className="block text-xs text-[var(--text-secondary)] truncate mt-0.5">
                  {item.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
