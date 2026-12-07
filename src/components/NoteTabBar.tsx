'use client';

import { memo } from 'react';
import { CloseIcon, PlusIcon, SplitScreenIcon } from '@/components/icons/Icons';

export interface OpenNoteTab {
  id: string;
  title: string;
  isUnsaved?: boolean;
}

interface NoteTabBarProps {
  tabs: OpenNoteTab[];
  leftNoteId: string | null;
  rightNoteId: string | null;
  activePane: 'left' | 'right';
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
  onToggleSplit: () => void;
  onOpenTabInSplit: (id: string) => void;
}

export const NoteTabBar = memo(function NoteTabBar({
  tabs,
  leftNoteId,
  rightNoteId,
  activePane,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onToggleSplit,
  onOpenTabInSplit,
}: NoteTabBarProps) {
  const isSplit = rightNoteId !== null;
  const focusedId = activePane === 'right' && rightNoteId ? rightNoteId : leftNoteId;

  if (tabs.length === 0) return null;

  return (
    <div
      data-print-hide="true"
      className={`${
        tabs.length <= 1 ? 'hidden md:flex' : 'flex'
      } items-center justify-between gap-1 h-9 px-1.5 bg-[var(--bg-sidebar)]/80 border-b border-[var(--border-subtle)] shrink-0 select-none`}
    >
      <div
        role="tablist"
        aria-label="Tab catatan terbuka"
        className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto no-scrollbar py-1"
      >
        {tabs.map((tab) => {
          const isFocused = tab.id === focusedId;
          const isLeft = tab.id === leftNoteId;
          const isRight = tab.id === rightNoteId;
          const isVisibleInSplit = isSplit && (isLeft || isRight);

          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isFocused}
              onClick={() => onSelectTab(tab.id)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              className={`group relative inline-flex items-center gap-1.5 h-7 max-w-[190px] pl-2.5 pr-1 rounded-[8px] text-xs cursor-pointer transition-colors shrink-0 border ${
                isFocused
                  ? 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold shadow-2xs'
                  : isVisibleInSplit
                    ? 'bg-[var(--bg-elevated)]/75 border-[var(--border-subtle)]/70 text-[var(--text-primary)] font-medium'
                    : 'bg-transparent border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.isUnsaved && (
                <span
                  aria-label="Belum tersimpan"
                  className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0"
                />
              )}

              {isSplit && (isLeft || isRight) && (
                <span
                  aria-hidden="true"
                  className={`px-1 py-px rounded text-[9px] font-bold uppercase tracking-wider shrink-0 ${
                    isFocused
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                  }`}
                >
                  {isLeft ? 'L' : 'R'}
                </span>
              )}

              <span className="truncate">{tab.title.trim() || 'Catatan tanpa judul'}</span>

              {!isSplit && tab.id !== leftNoteId && (
                <button
                  type="button"
                  aria-label={`Buka ${tab.title || 'catatan'} di Split Screen`}
                  data-tip="Buka berdampingan di Split Screen"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenTabInSplit(tab.id);
                  }}
                  className="hidden md:inline-flex w-4.5 h-4.5 items-center justify-center rounded-[4px] opacity-0 group-hover:opacity-100 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)] transition-opacity shrink-0"
                >
                  <SplitScreenIcon size={11} />
                </button>
              )}

              <button
                type="button"
                aria-label={`Tutup tab ${tab.title || 'catatan'}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
                className="w-4.5 h-4.5 inline-flex items-center justify-center rounded-[4px] text-[var(--text-secondary)] opacity-70 sm:opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-opacity shrink-0"
              >
                <CloseIcon size={11} />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onNewTab}
          aria-label="Buka tab catatan baru"
          data-tip="Catatan baru di tab baru"
          className="w-7 h-7 inline-flex items-center justify-center rounded-[7px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors shrink-0"
        >
          <PlusIcon size={14} />
        </button>
      </div>

      {/* Desktop Split-Screen Toggle */}
      <div className="hidden md:flex items-center gap-1 shrink-0 pl-1 border-l border-[var(--border-subtle)]/80">
        <button
          type="button"
          onClick={onToggleSplit}
          aria-pressed={isSplit}
          aria-label={isSplit ? 'Tutup mode split screen' : 'Buka mode split screen'}
          data-tip={
            isSplit
              ? 'Tutup Split Screen (kembali 1 layar)'
              : 'Split Screen · Buka 2 catatan berdampingan'
          }
          className={`inline-flex items-center gap-1.5 h-7 px-2 rounded-[7px] text-[11px] font-semibold transition-colors ${
            isSplit
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/35'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <SplitScreenIcon size={13} />
          <span>Split</span>
        </button>
      </div>
    </div>
  );
});
