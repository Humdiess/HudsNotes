'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { NoteListItem } from '@/types/note';
import {
  CloseIcon,
  DownloadIcon,
  FocusIcon,
  LockIcon,
  MoonIcon,
  PlusIcon,
  SearchIcon,
  SketchIcon,
  SunIcon,
  TableIcon,
} from '@/components/icons/Icons';
import { useTheme } from '@/components/ThemeProvider';

interface CommandItem {
  id: string;
  group: 'Aksi cepat' | 'Catatan';
  label: string;
  hint?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  notes: NoteListItem[];
  hasActiveNote: boolean;
  isFocusMode: boolean;
  activeTableStyle: 'comic' | 'clean';
  onClose: () => void;
  onSelectNote: (id: string) => void;
  onCreateNote: (templateId?: string) => void;
  onToggleFocusMode: () => void;
  onToggleTableStyle: () => void;
  onExportMarkdown: () => void;
  onLockVault: () => void;
}

export function CommandPalette(props: CommandPaletteProps) {
  if (!props.isOpen) return null;
  return <CommandPaletteDialog {...props} />;
}

function CommandPaletteDialog({
  notes,
  hasActiveNote,
  isFocusMode,
  activeTableStyle,
  onClose,
  onSelectNote,
  onCreateNote,
  onToggleFocusMode,
  onToggleTableStyle,
  onExportMarkdown,
  onLockVault,
}: CommandPaletteProps) {
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);

  const items = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      {
        id: 'new-blank',
        group: 'Aksi cepat',
        label: 'Buat catatan baru',
        hint: 'Kosong',
        icon: <PlusIcon size={16} />,
        onSelect: () => onCreateNote('blank'),
      },
      {
        id: 'new-sketch',
        group: 'Aksi cepat',
        label: 'Buat kanvas coret-coret baru',
        hint: 'Excalidraw',
        icon: <SketchIcon size={16} />,
        onSelect: () => onCreateNote('sketch'),
      },
      {
        id: 'new-todo',
        group: 'Aksi cepat',
        label: 'Template daftar tugas harian',
        hint: 'Checklist + Tabel',
        icon: <TableIcon size={16} />,
        onSelect: () => onCreateNote('todo'),
      },
      {
        id: 'new-meeting',
        group: 'Aksi cepat',
        label: 'Template catatan rapat',
        hint: 'Agenda + Tindak lanjut',
        icon: <TableIcon size={16} />,
        onSelect: () => onCreateNote('meeting'),
      },
      {
        id: 'toggle-theme',
        group: 'Aksi cepat',
        label: theme === 'light' ? 'Ganti ke mode malam' : 'Ganti ke mode kertas',
        hint: 'Tema',
        icon: theme === 'light' ? <MoonIcon size={16} /> : <SunIcon size={16} />,
        onSelect: toggleTheme,
      },
      {
        id: 'toggle-focus',
        group: 'Aksi cepat',
        label: isFocusMode ? 'Keluar mode fokus' : 'Aktifkan mode fokus (sembunyikan sidebar)',
        hint: 'Tampilan',
        icon: <FocusIcon size={16} />,
        onSelect: onToggleFocusMode,
      },
    ];

    if (hasActiveNote) {
      actions.push(
        {
          id: 'toggle-table-style',
          group: 'Aksi cepat',
          label:
            activeTableStyle === 'comic'
              ? 'Ubah tabel catatan ini ke gaya rapi'
              : 'Ubah tabel catatan ini ke gaya Comic Sans',
          hint: 'Tabel',
          icon: <TableIcon size={16} />,
          onSelect: onToggleTableStyle,
        },
        {
          id: 'export-md',
          group: 'Aksi cepat',
          label: 'Unduh catatan aktif (.md)',
          hint: 'Markdown',
          icon: <DownloadIcon size={16} />,
          onSelect: onExportMarkdown,
        }
      );
    }

    actions.push({
      id: 'lock',
      group: 'Aksi cepat',
      label: 'Kunci HudsNotes',
      hint: 'Keluar sesi',
      icon: <LockIcon size={16} />,
      onSelect: onLockVault,
    });

    const noteItems: CommandItem[] = notes
      .filter((n) => !n.isTrashed)
      .slice(0, 20)
      .map((note) => ({
        id: `note-${note.id}`,
        group: 'Catatan',
        label: note.title.trim() || 'Catatan tanpa judul',
        hint: note.excerpt,
        icon: note.hasSketch ? <SketchIcon size={16} /> : <SearchIcon size={16} />,
        onSelect: () => onSelectNote(note.id),
      }));

    const combined = [...actions, ...noteItems];
    const q = query.trim().toLowerCase();
    if (!q) return combined;

    return combined.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q))
    );
  }, [
    activeTableStyle,
    hasActiveNote,
    isFocusMode,
    notes,
    onCreateNote,
    onExportMarkdown,
    onLockVault,
    onSelectNote,
    onToggleFocusMode,
    onToggleTableStyle,
    query,
    theme,
    toggleTheme,
  ]);

  const activeIndex = items.length ? Math.min(selectedIndex, items.length - 1) : 0;

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        items.length ? (prev - 1 + items.length) % items.length : 0
      );
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].onSelect();
      onClose();
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4 bg-black/35"
      role="dialog"
      aria-modal="true"
      aria-label="Perintah cepat"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="floating-chrome w-full max-w-[540px] rounded-[18px] overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-subtle)]">
          <SearchIcon size={17} className="text-[var(--text-secondary)] shrink-0" />
          <label htmlFor="command-search" className="sr-only">
            Cari perintah atau catatan
          </label>
          <input
            ref={inputRef}
            id="command-search"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Ketik perintah atau cari judul catatan..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup perintah cepat"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="max-h-[55dvh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
              Tidak ada perintah atau catatan yang cocok.
            </p>
          ) : (
            <ul role="listbox" className="space-y-0.5">
              {items.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <li key={item.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={`w-full min-h-[42px] px-3 py-2 rounded-[10px] flex items-center justify-between gap-3 text-left transition-colors ${
                        isSelected
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="text-[var(--accent)] shrink-0">
                          {item.icon}
                        </span>
                        <span className="text-sm font-medium truncate">
                          {item.label}
                        </span>
                      </span>
                      {item.hint && (
                        <span className="text-xs text-[var(--text-secondary)] truncate max-w-[160px] shrink-0">
                          {item.hint}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
