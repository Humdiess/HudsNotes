'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { AuthUser, FolderRecord, NoteListItem } from '@/types/note';
import {
  CloseIcon,
  CommandIcon,
  EditPencilIcon,
  FolderIcon,
  FolderPlusIcon,
  ImageIcon,
  LogOutIcon,
  MoonIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  ShieldLockIcon,
  SketchIcon,
  SplitScreenIcon,
  SunIcon,
  TrashIcon,
} from '@/components/icons/Icons';
import { useTheme } from '@/components/ThemeProvider';

export type SidebarFilter = 'all' | 'pinned' | 'sketch' | 'trash';

export interface FlatFolderNode {
  folder: FolderRecord;
  depth: number;
  hasChildren: boolean;
}

export function buildFlatFolderTree(
  folders: FolderRecord[],
  collapsedIds?: Set<string>
): FlatFolderNode[] {
  const byParent = new Map<string | null, FolderRecord[]>();
  const existingIds = new Set(folders.map((f) => f.id));

  for (const f of folders) {
    const key = f.parentId && existingIds.has(f.parentId) ? f.parentId : null;
    const list = byParent.get(key) ?? [];
    list.push(f);
    byParent.set(key, list);
  }

  for (const list of byParent.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }

  const out: FlatFolderNode[] = [];
  const visited = new Set<string>();

  function walk(parentId: string | null, depth: number) {
    const children = byParent.get(parentId) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      const grandChildren = byParent.get(child.id) ?? [];
      out.push({
        folder: child,
        depth,
        hasChildren: grandChildren.length > 0,
      });
      if (!collapsedIds || !collapsedIds.has(child.id)) {
        walk(child.id, depth + 1);
      }
    }
  }

  walk(null, 0);
  return out;
}

function isDescendant(
  folders: FolderRecord[],
  ancestorId: string,
  candidateId: string | null
): boolean {
  if (!candidateId) return false;
  if (candidateId === ancestorId) return true;
  const byId = new Map(folders.map((f) => [f.id, f.parentId]));
  let cur: string | null | undefined = candidateId;
  const seen = new Set<string>();
  while (cur) {
    if (cur === ancestorId) return true;
    if (seen.has(cur)) return true;
    seen.add(cur);
    cur = byId.get(cur) ?? null;
  }
  return false;
}

interface SidebarProps {
  user: AuthUser;
  legacyCount: { notes: number; folders: number };
  onOpenClaimLegacy: () => void;
  notes: NoteListItem[];
  folders: FolderRecord[];
  activeNoteId: string | null;
  secondaryActiveNoteId?: string | null;
  activeFolderId: string;
  filter: SidebarFilter;
  searchQuery: string;
  activeTag: string;
  availableTags: string[];
  isLoading: boolean;
  errorMessage: string | null;
  storageMode: 'supabase' | 'local';
  isMobileOpen: boolean;
  isDesktopOpen: boolean;
  onCloseMobile: () => void;
  onSelectNote: (id: string) => void;
  onPrefetchNote?: (id: string) => void;
  onOpenInSplit?: (id: string) => void;
  onCreateNote: (templateId?: string, folderIdOverride?: string | null) => void;
  onSelectFolder: (folderId: string) => void;
  onCreateFolder: (name: string, parentId?: string | null) => Promise<void>;
  onRenameFolder: (id: string, name: string) => Promise<void>;
  onMoveFolder: (id: string, parentId: string | null) => Promise<void>;
  onDeleteFolder: (id: string) => Promise<void>;
  onMoveNoteToFolder: (noteId: string, folderId: string | null) => Promise<void>;
  onFilterChange: (filter: SidebarFilter) => void;
  onSearchChange: (q: string) => void;
  onTagChange: (tag: string) => void;
  onRetryLoad: () => void;
  onOpenCommandPalette: () => void;
  onLockVault: () => void;
}

const FILTER_OPTIONS: Array<{ id: SidebarFilter; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'pinned', label: 'Semat' },
  { id: 'sketch', label: 'Coret' },
  { id: 'trash', label: 'Sampah' },
];

const SHORT_DATE_FMT = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
});

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Baru';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}j`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return '1h';
  if (diffDay < 7) return `${diffDay}h`;
  return SHORT_DATE_FMT.format(date);
}

export const Sidebar = memo(function Sidebar({
  user,
  legacyCount,
  onOpenClaimLegacy,
  notes,
  folders,
  activeNoteId,
  secondaryActiveNoteId = null,
  filter,
  searchQuery,
  activeTag,
  availableTags,
  isLoading,
  errorMessage,
  storageMode,
  isMobileOpen,
  isDesktopOpen,
  onCloseMobile,
  onSelectNote,
  onPrefetchNote,
  onOpenInSplit,
  onCreateNote,
  onCreateFolder,
  onRenameFolder,
  onMoveFolder,
  onDeleteFolder,
  onMoveNoteToFolder,
  onFilterChange,
  onSearchChange,
  onTagChange,
  onRetryLoad,
  onOpenCommandPalette,
  onLockVault,
}: SidebarProps) {
  const { theme, toggleTheme } = useTheme();
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const newFolderInputRef = useRef<HTMLInputElement>(null);

  const [addingParentId, setAddingParentId] = useState<string | null | undefined>(
    undefined
  );
  const [newFolderName, setNewFolderName] = useState('');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [movingNoteId, setMovingNoteId] = useState<string | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(
    () => new Set()
  );
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragPayloadRef = useRef<{ kind: 'folder' | 'note'; id: string } | null>(
    null
  );

  const allFlatFolders = useMemo(() => buildFlatFolderTree(folders), [folders]);
  const folderById = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  );

  const folderChildrenMap = useMemo(() => {
    const map = new Map<string | null, FolderRecord[]>();
    for (const f of folders) {
      const key = f.parentId && folderById.has(f.parentId) ? f.parentId : null;
      const list = map.get(key) ?? [];
      list.push(f);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
    }
    return map;
  }, [folderById, folders]);

  const notesByFolderMap = useMemo(() => {
    const map = new Map<string | null, NoteListItem[]>();
    for (const n of notes) {
      const key = n.folderId && folderById.has(n.folderId) ? n.folderId : null;
      const list = map.get(key) ?? [];
      list.push(n);
      map.set(key, list);
    }
    return map;
  }, [folderById, notes]);

  const isTreeMode =
    filter === 'all' && !searchQuery.trim() && !activeTag.trim();

  useEffect(() => {
    if (!isMobileOpen) return;
    mobileCloseRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onCloseMobile();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  useEffect(() => {
    if (addingParentId !== undefined) {
      requestAnimationFrame(() => newFolderInputRef.current?.focus());
    }
  }, [addingParentId]);

  function expandFolder(id: string) {
    setCollapsedFolders((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  function toggleCollapse(id: string) {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submitNewFolder(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setAddingParentId(undefined);
      return;
    }
    const parentId = addingParentId ?? null;
    await onCreateFolder(trimmed, parentId);
    if (parentId) expandFolder(parentId);
    setNewFolderName('');
    setAddingParentId(undefined);
  }

  async function submitRenameFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!editingFolderId) return;
    const trimmed = editingFolderName.trim();
    if (trimmed) {
      await onRenameFolder(editingFolderId, trimmed);
    }
    setEditingFolderId(null);
    setEditingFolderName('');
  }

  function handleDropOnTarget(
    e: React.DragEvent,
    targetFolderId: string | null
  ) {
    e.preventDefault();
    e.stopPropagation();
    setDropTargetId(null);
    setDraggingId(null);

    const refPayload = dragPayloadRef.current;
    dragPayloadRef.current = null;

    const draggedNoteId =
      e.dataTransfer.getData('application/x-hudsnotes-note') ||
      (refPayload?.kind === 'note' ? refPayload.id : '');
    if (draggedNoteId) {
      if (targetFolderId) expandFolder(targetFolderId);
      void onMoveNoteToFolder(draggedNoteId, targetFolderId);
      return;
    }

    const draggedFolderId =
      e.dataTransfer.getData('application/x-hudsnotes-folder') ||
      (refPayload?.kind === 'folder' ? refPayload.id : '');
    if (draggedFolderId && draggedFolderId !== targetFolderId) {
      if (!isDescendant(folders, draggedFolderId, targetFolderId)) {
        if (targetFolderId) expandFolder(targetFolderId);
        void onMoveFolder(draggedFolderId, targetFolderId);
      }
    }
  }

  function renderNewFolderForm(parentId: string | null) {
    return (
      <form
        onSubmit={(e) => void submitNewFolder(e)}
        className="my-1 px-1 space-y-1"
      >
        <div className="flex items-center gap-1">
          <label htmlFor="new-folder-name" className="sr-only">
            Nama folder baru
          </label>
          <input
            ref={newFolderInputRef}
            id="new-folder-name"
            type="text"
            maxLength={60}
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setAddingParentId(undefined);
                setNewFolderName('');
              }
            }}
            placeholder={parentId ? 'Nama subfolder...' : 'Nama folder baru...'}
            className="flex-1 min-w-0 h-7 px-2 rounded-[7px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-xs text-[var(--text-primary)]"
          />
          <button
            type="submit"
            className="h-7 px-2 rounded-[7px] bg-[var(--accent)] text-[var(--text-on-accent)] text-[11px] font-semibold shrink-0"
          >
            Simpan
          </button>
        </div>
      </form>
    );
  }

  function renderNoteRow(item: NoteListItem, compactTree: boolean) {
    const selected = item.id === activeNoteId;
    const isSecondary = item.id === secondaryActiveNoteId && !selected;
    const isMovingNote = movingNoteId === item.id;
    const folderName =
      !compactTree && item.folderId
        ? folderById.get(item.folderId)?.name ?? null
        : null;

    return (
      <li
        key={item.id}
        draggable={!item.isTrashed}
        style={{ contentVisibility: 'auto', containIntrinsicSize: compactTree ? '36px' : '58px' }}
        onDragStart={(e) => {
          e.stopPropagation();
          dragPayloadRef.current = { kind: 'note', id: item.id };
          setDraggingId(item.id);
          e.dataTransfer.setData('application/x-hudsnotes-note', item.id);
          e.dataTransfer.setData('text/plain', item.title || 'Catatan');
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          dragPayloadRef.current = null;
          setDraggingId(null);
          setDropTargetId(null);
        }}
        className={`group/note relative ${draggingId === item.id ? 'opacity-50' : ''}`}
      >
        <div
          role="button"
          tabIndex={0}
          aria-current={selected ? 'true' : undefined}
          onPointerEnter={() => onPrefetchNote?.(item.id)}
          onFocus={() => onPrefetchNote?.(item.id)}
          onClick={() => {
            onSelectNote(item.id);
            onCloseMobile();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectNote(item.id);
              onCloseMobile();
            }
          }}
          className={`w-full text-left rounded-[9px] transition-colors relative border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            compactTree ? 'px-2.5 py-1.5 min-h-[34px]' : 'px-3 py-2.5 min-h-[54px]'
          } ${
            selected
              ? 'bg-[var(--bg-active)] border-[var(--border-subtle)] text-[var(--text-primary)]'
              : isSecondary
                ? 'bg-[var(--bg-hover)]/75 border-[var(--border-subtle)]/60 text-[var(--text-primary)]'
                : 'bg-transparent border-transparent hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
          }`}
        >
          {(selected || isSecondary) && (
            <span
              aria-hidden="true"
              className={`absolute left-0.5 top-1.5 bottom-1.5 w-[3px] rounded-full ${
                selected ? 'bg-[var(--accent)]' : 'bg-[var(--accent)]/50'
              }`}
            />
          )}

          {compactTree ? (
            <div className="flex items-center justify-between gap-1.5 pl-1 pr-5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    selected ? 'bg-[var(--accent)]' : 'bg-[var(--border-control)]'
                  }`}
                />
                <span
                  className={`text-xs truncate ${
                    selected ? 'font-semibold text-[var(--text-primary)]' : 'font-medium text-[var(--text-primary)]/90'
                  }`}
                >
                  {item.title.trim() || 'Catatan tanpa judul'}
                </span>
              </div>
              <span className="shrink-0 inline-flex items-center gap-1 text-[10px] text-[var(--text-secondary)] tabular-nums">
                {item.isPinned && (
                  <PinIcon size={10} filled className="text-[var(--accent)]" />
                )}
                {item.hasSketch && <SketchIcon size={10} />}
                <span>{formatRelativeTime(item.updatedAt)}</span>
              </span>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 pl-1 pr-6">
                <span
                  className={`text-sm truncate ${
                    selected ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  {item.title.trim() || 'Catatan tanpa judul'}
                </span>
                <span className="shrink-0 text-[11px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                  {formatRelativeTime(item.updatedAt)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 mt-1 pl-1">
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  {folderName ? `${folderName} · ${item.excerpt}` : item.excerpt}
                </p>
                {(item.isPinned || item.hasSketch || item.hasImage) && (
                  <span className="shrink-0 inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    {item.isPinned && (
                      <PinIcon size={12} filled className="text-[var(--accent)]" />
                    )}
                    {item.hasSketch && <SketchIcon size={12} />}
                    {item.hasImage && <ImageIcon size={12} />}
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Quick Hover Actions: Split Screen + Move to Folder */}
        {!item.isTrashed && (
          <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 opacity-0 group-hover/note:opacity-100 focus-within:opacity-100 transition-opacity">
            {onOpenInSplit && (
              <button
                type="button"
                aria-label={`Buka ${item.title || 'catatan'} di split screen`}
                data-tip="Buka berdampingan (Split Screen)"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenInSplit(item.id);
                }}
                className="hidden md:inline-flex w-6 h-6 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--accent)]"
              >
                <SplitScreenIcon size={11} />
              </button>
            )}
            {folders.length > 0 && (
              <button
                type="button"
                aria-label="Pindahkan catatan ke folder"
                data-tip="Pindahkan ke folder (atau seret ke folder)"
                onClick={(e) => {
                  e.stopPropagation();
                  setMovingNoteId(isMovingNote ? null : item.id);
                }}
                className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--accent)]"
              >
                <FolderIcon size={11} />
              </button>
            )}
          </div>
        )}

        {isMovingNote && (
          <div className="px-1.5 pb-1 pt-0.5">
            <label htmlFor={`move-note-${item.id}`} className="sr-only">
              Pilih folder tujuan catatan
            </label>
            <select
              id={`move-note-${item.id}`}
              value={item.folderId ?? ''}
              onChange={(e) => {
                const target = e.target.value || null;
                setMovingNoteId(null);
                if (target) expandFolder(target);
                void onMoveNoteToFolder(item.id, target);
              }}
              onBlur={() => setMovingNoteId(null)}
              className="w-full h-7 px-2 rounded-[7px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[11px] text-[var(--text-primary)]"
            >
              <option value="">Root (Tanpa folder)</option>
              {allFlatFolders.map((node) => (
                <option key={node.folder.id} value={node.folder.id}>
                  {'\u00A0'.repeat(node.depth * 2)}
                  {node.depth > 0 ? '└ ' : ''}
                  {node.folder.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </li>
    );
  }

  function renderFolderBranch(folder: FolderRecord, depth: number): React.ReactNode {
    const childFolders = folderChildrenMap.get(folder.id) ?? [];
    const childNotes = notesByFolderMap.get(folder.id) ?? [];
    const isCollapsed = collapsedFolders.has(folder.id);
    const isEditing = editingFolderId === folder.id;
    const isDropOver = dropTargetId === folder.id;
    const totalCount = childNotes.length;

    if (isEditing) {
      return (
        <li key={folder.id}>
          <form
            onSubmit={(e) => void submitRenameFolder(e)}
            className="flex items-center gap-1 py-0.5 px-1"
          >
            <label htmlFor={`rename-${folder.id}`} className="sr-only">
              Ganti nama folder
            </label>
            <input
              id={`rename-${folder.id}`}
              type="text"
              autoFocus
              maxLength={60}
              value={editingFolderName}
              onChange={(e) => setEditingFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setEditingFolderId(null);
              }}
              className="flex-1 min-w-0 h-7 px-2 rounded-[7px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-xs text-[var(--text-primary)]"
            />
            <button
              type="submit"
              className="h-7 px-2 rounded-[7px] bg-[var(--accent)] text-[var(--text-on-accent)] text-[11px] font-semibold"
            >
              OK
            </button>
          </form>
        </li>
      );
    }

    return (
      <li key={folder.id}>
        <div
          draggable
          onDragStart={(e) => {
            e.stopPropagation();
            dragPayloadRef.current = { kind: 'folder', id: folder.id };
            setDraggingId(folder.id);
            e.dataTransfer.setData('application/x-hudsnotes-folder', folder.id);
            e.dataTransfer.setData('text/plain', folder.name);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragEnd={() => {
            dragPayloadRef.current = null;
            setDraggingId(null);
            setDropTargetId(null);
          }}
          onDragOver={(e) => {
            const activeDrag = dragPayloadRef.current;
            if (
              activeDrag?.kind === 'folder' &&
              (activeDrag.id === folder.id ||
                isDescendant(folders, activeDrag.id, folder.id))
            ) {
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'move';
            if (dropTargetId !== folder.id) setDropTargetId(folder.id);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropTargetId((cur) => (cur === folder.id ? null : cur));
            }
          }}
          onDrop={(e) => handleDropOnTarget(e, folder.id)}
          className={`group/folder flex items-center gap-0.5 rounded-[8px] px-1 py-0.5 transition-colors cursor-grab active:cursor-grabbing ${
            draggingId === folder.id ? 'opacity-50' : ''
          } ${
            isDropOver
              ? 'bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]'
              : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
          }`}
        >
          <div
            role="button"
            tabIndex={0}
            aria-expanded={!isCollapsed}
            onClick={() => toggleCollapse(folder.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleCollapse(folder.id);
              }
            }}
            title="Klik untuk buka/tutup · Seret ke folder lain untuk pindahkan"
            className="flex-1 min-w-0 min-h-[30px] px-1 flex items-center gap-1.5 text-left text-xs rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <span
              aria-hidden="true"
              className="w-3.5 text-center text-[10px] text-[var(--text-secondary)] shrink-0"
            >
              {isCollapsed ? '▸' : '▾'}
            </span>
            <FolderIcon
              size={14}
              className={`shrink-0 ${
                !isCollapsed ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
              }`}
            />
            <span className="truncate font-semibold text-[var(--text-primary)]">
              {folder.name}
            </span>
            {totalCount > 0 && (
              <span className="text-[10px] text-[var(--text-secondary)] tabular-nums shrink-0">
                {totalCount}
              </span>
            )}
          </div>

          <div className="flex items-center opacity-0 group-hover/folder:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
            <button
              type="button"
              aria-label={`Buat catatan di ${folder.name}`}
              title={`Buat catatan baru di ${folder.name}`}
              onClick={(e) => {
                e.stopPropagation();
                expandFolder(folder.id);
                onCreateNote('blank', folder.id);
              }}
              className="w-6 h-6 inline-flex items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--accent)]"
            >
              <PlusIcon size={12} />
            </button>
            <button
              type="button"
              aria-label={`Buat subfolder di ${folder.name}`}
              title={`Buat subfolder di dalam ${folder.name}`}
              onClick={(e) => {
                e.stopPropagation();
                expandFolder(folder.id);
                setAddingParentId(folder.id);
                setNewFolderName('');
              }}
              className="w-6 h-6 inline-flex items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--accent)]"
            >
              <FolderPlusIcon size={12} />
            </button>
            <button
              type="button"
              aria-label={`Ganti nama folder ${folder.name}`}
              title="Ganti nama folder"
              onClick={(e) => {
                e.stopPropagation();
                setEditingFolderId(folder.id);
                setEditingFolderName(folder.name);
              }}
              className="w-6 h-6 inline-flex items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]"
            >
              <EditPencilIcon size={11} />
            </button>
            <button
              type="button"
              aria-label={`Hapus folder ${folder.name}`}
              title="Hapus folder (catatan tetap aman)"
              onClick={(e) => {
                e.stopPropagation();
                void onDeleteFolder(folder.id);
              }}
              className="w-6 h-6 inline-flex items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
            >
              <TrashIcon size={11} />
            </button>
          </div>
        </div>

        {/* Nested Tree Children (Subfolders + Notes with vertical guide line) */}
        {!isCollapsed && (
          <div className="ml-3 pl-2 border-l border-[var(--border-subtle)]/85 mt-0.5 mb-1 space-y-0.5">
            {addingParentId === folder.id && renderNewFolderForm(folder.id)}

            {childFolders.length > 0 && (
              <ul role="list" className="space-y-0.5">
                {childFolders.map((sub) => renderFolderBranch(sub, depth + 1))}
              </ul>
            )}

            {childNotes.length > 0 && (
              <ul role="list" className="space-y-0.5">
                {childNotes.map((note) => renderNoteRow(note, true))}
              </ul>
            )}

            {childFolders.length === 0 &&
              childNotes.length === 0 &&
              addingParentId !== folder.id && (
                <div className="flex items-center justify-between px-2 py-1 text-[11px] text-[var(--text-secondary)]/75">
                  <span>Kosong</span>
                  <button
                    type="button"
                    onClick={() => onCreateNote('blank', folder.id)}
                    className="text-[var(--accent)] hover:underline font-medium"
                  >
                    + Catatan
                  </button>
                </div>
              )}
          </div>
        )}
      </li>
    );
  }

  const rootFolders = folderChildrenMap.get(null) ?? [];
  const rootNotes = notesByFolderMap.get(null) ?? [];
  const shouldRenderTree = isDesktopOpen || isMobileOpen;

  const sidebarContent = shouldRenderTree ? (
    <div className="flex flex-col h-full bg-[var(--bg-sidebar)] text-[var(--text-primary)] border-r border-[var(--border-subtle)] select-none">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/hudsnotes-icon.png"
            alt="HudsNotes"
            width={32}
            height={32}
            className="w-8 h-8 rounded-[8px] shrink-0"
          />
          <span className="font-semibold text-[15px] tracking-[-0.02em] truncate">
            HudsNotes
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onCreateNote('blank', null)}
            aria-label="Buat catatan baru"
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-[10px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-on-accent)] text-sm font-semibold active:scale-[0.98] transition-colors"
          >
            <PlusIcon size={16} />
            <span>Baru</span>
          </button>

          {isMobileOpen && (
            <button
              ref={mobileCloseRef}
              type="button"
              onClick={onCloseMobile}
              aria-label="Tutup daftar catatan"
              className="md:hidden w-10 h-10 inline-flex items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <CloseIcon size={18} />
            </button>
          )}
        </div>
      </div>

      {/* Search */}
      <div className="px-3.5 pb-2.5 shrink-0">
        <label htmlFor="sidebar-search" className="sr-only">
          Cari catatan
        </label>
        <div className="relative">
          <SearchIcon
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] pointer-events-none"
          />
          <input
            id="sidebar-search"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari catatan..."
            className="w-full min-h-[38px] pl-9 pr-8 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-control)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Hapus kata pencarian"
              className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <CloseIcon size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <nav aria-label="Filter catatan" className="px-3.5 pb-2 shrink-0">
        <div
          role="tablist"
          aria-label="Kategori catatan"
          className="grid grid-cols-4 gap-1 p-1 rounded-[11px] bg-[var(--bg-muted)]"
        >
          {FILTER_OPTIONS.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(item.id)}
                className={`min-h-[34px] px-1.5 rounded-[8px] text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-semibold shadow-xs border border-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Dynamic Tag Filter Row */}
      {availableTags.length > 0 && (
        <div className="px-3.5 pb-2 shrink-0 flex items-center gap-1.5 overflow-x-auto">
          {activeTag && (
            <button
              type="button"
              onClick={() => onTagChange('')}
              className="shrink-0 px-2.5 py-1 rounded-[8px] text-xs font-medium bg-[var(--accent-soft)] text-[var(--accent)]"
            >
              #{activeTag} ×
            </button>
          )}
          {availableTags
            .filter((t) => t !== activeTag)
            .map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onTagChange(tag)}
                className="shrink-0 px-2.5 py-1 rounded-[8px] text-xs font-medium bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                #{tag}
              </button>
            ))}
        </div>
      )}

      {/* UNIFIED EXPLORER TREE HEADER (Root Drop Zone + Add Folder) */}
      {isTreeMode && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (dropTargetId !== '__root__') setDropTargetId('__root__');
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropTargetId((cur) => (cur === '__root__' ? null : cur));
            }
          }}
          onDrop={(e) => handleDropOnTarget(e, null)}
          className={`mx-3 mb-1 px-2 py-1 rounded-[8px] flex items-center justify-between transition-colors shrink-0 ${
            dropTargetId === '__root__'
              ? 'bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]'
              : ''
          }`}
        >
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            {draggingId ? 'Lepas di sini untuk Root' : 'Pustaka'}
          </span>
          <button
            type="button"
            onClick={() => {
              setAddingParentId(addingParentId === null ? undefined : null);
              setNewFolderName('');
            }}
            aria-label="Buat folder baru"
            title="Buat folder utama baru"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
          >
            <FolderPlusIcon size={13} />
            <span>Folder</span>
          </button>
        </div>
      )}

      {/* MAIN EXPLORER TREE OR FILTERED NOTE LIST */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-3 pt-0.5">
        {isTreeMode && addingParentId === null && renderNewFolderForm(null)}

        {isLoading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Memuat daftar catatan"
            className="space-y-2 px-1 pt-1"
          >
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="rounded-[10px] p-3 bg-[var(--bg-canvas)]/70 border border-[var(--border-subtle)]/60"
              >
                <div className="h-3.5 w-3/4 rounded bg-[var(--bg-active)] mb-2" />
                <div className="h-3 w-full rounded bg-[var(--bg-muted)]" />
              </div>
            ))}
          </div>
        ) : errorMessage ? (
          <div
            role="alert"
            className="m-1.5 p-4 rounded-[12px] bg-[var(--danger-soft)] border border-[var(--border-subtle)] text-center"
          >
            <p className="text-sm font-medium text-[var(--danger)]">
              {errorMessage}
            </p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="mt-3 min-h-[38px] px-3.5 rounded-[9px] bg-[var(--bg-elevated)] border border-[var(--border-control)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              Coba muat ulang
            </button>
          </div>
        ) : isTreeMode ? (
          rootFolders.length === 0 && rootNotes.length === 0 ? (
            <div className="m-1.5 p-5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Belum ada catatan
              </p>
              <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                Buat folder atau catatan baru untuk mulai menyusun pustakamu.
              </p>
              <button
                type="button"
                onClick={() => onCreateNote('blank', null)}
                className="mt-3 min-h-[38px] px-3.5 rounded-[9px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-on-accent)] text-xs font-semibold"
              >
                Buat catatan baru
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {/* Nested Folders & Their Notes */}
              {rootFolders.length > 0 && (
                <ul role="tree" aria-label="Pohon folder dan catatan" className="space-y-0.5">
                  {rootFolders.map((folder) => renderFolderBranch(folder, 0))}
                </ul>
              )}

              {/* Root-level unfiled notes */}
              {rootNotes.length > 0 && (
                <div
                  className={
                    rootFolders.length > 0
                      ? 'pt-2 border-t border-[var(--border-subtle)]/70'
                      : ''
                  }
                >
                  {rootFolders.length > 0 && (
                    <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                      Di luar folder
                    </p>
                  )}
                  <ul role="list" className="space-y-0.5">
                    {rootNotes.map((note) => renderNoteRow(note, true))}
                  </ul>
                </div>
              )}
            </div>
          )
        ) : notes.length === 0 ? (
          <div className="m-1.5 p-5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {searchQuery
                ? `Tidak ada hasil untuk "${searchQuery}"`
                : filter === 'trash'
                  ? 'Sampah masih kosong'
                  : filter === 'pinned'
                    ? 'Belum ada catatan disematkan'
                    : 'Belum ada catatan berisi coretan'}
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="mt-3 min-h-[38px] px-3.5 rounded-[9px] bg-[var(--bg-sidebar)] border border-[var(--border-control)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Hapus pencarian
              </button>
            )}
          </div>
        ) : (
          <ul role="list" className="space-y-1">
            {notes.map((item) => renderNoteRow(item, false))}
          </ul>
        )}
      </div>

      {/* Legacy Notes Claim Banner (only if unclaimed legacy notes exist) */}
      {legacyCount.notes + legacyCount.folders > 0 && (
        <div className="px-3 pb-2 shrink-0">
          <button
            type="button"
            onClick={onOpenClaimLegacy}
            className="w-full px-3 py-2 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent)]/35 text-left hover:bg-[var(--accent)]/15 transition-colors"
          >
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
              <ShieldLockIcon size={13} />
              <span>Klaim catatan lama ({legacyCount.notes})</span>
            </span>
            <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5">
              Pindahkan & enkripsi catatan lama ke akunmu
            </span>
          </button>
        </div>
      )}

      {/* Footer Controls */}
      <footer className="px-3 py-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-1 shrink-0">
        <div
          title={`Masuk sebagai ${user.email} (${
            storageMode === 'supabase'
              ? 'Supabase terenkripsi AES-256-GCM'
              : 'Mode dev lokal'
          })`}
          className="flex items-center gap-2 min-w-0 px-1"
        >
          <span className="w-7 h-7 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold inline-flex items-center justify-center shrink-0">
            {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <span className="block text-xs font-semibold text-[var(--text-primary)] truncate leading-tight">
              {user.displayName}
            </span>
            <span className="block text-[10px] text-[var(--text-secondary)] truncate leading-tight">
              {storageMode === 'supabase' ? 'Terenkripsi' : 'Dev Lokal'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Buka perintah cepat (Ctrl+K)"
            title="Perintah cepat (Ctrl+K)"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            <CommandIcon size={15} />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Aktifkan mode malam' : 'Aktifkan mode kertas'}
            title={theme === 'light' ? 'Mode malam' : 'Mode kertas'}
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            {theme === 'light' ? <MoonIcon size={15} /> : <SunIcon size={15} />}
          </button>

          <button
            type="button"
            onClick={onLockVault}
            aria-label="Keluar akun"
            title="Keluar akun"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--danger)] transition-colors"
          >
            <LogOutIcon size={15} />
          </button>
        </div>
      </footer>
    </div>
  ) : null;

  return (
    <>
      <aside
        aria-label="Daftar catatan"
        className={`hidden md:block shrink-0 h-dvh transition-[width] duration-150 overflow-hidden ${
          isDesktopOpen ? 'md:w-[270px] lg:w-[304px]' : 'w-0'
        }`}
      >
        {isDesktopOpen && sidebarContent}
      </aside>

      {isMobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-[70] flex"
          role="dialog"
          aria-modal="true"
          aria-label="Daftar catatan"
        >
          <div className="w-[min(86vw,320px)] h-full shadow-[var(--shadow-popover)] relative z-10">
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Tutup daftar catatan"
            onClick={onCloseMobile}
            className="flex-1 bg-black/35"
          />
        </div>
      )}
    </>
  );
});
