'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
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
  onCreateNote: (templateId?: string) => void;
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

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin} mnt`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'Kemarin';
  if (diffDay < 7) return `${diffDay} hari`;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export function Sidebar({
  user,
  legacyCount,
  onOpenClaimLegacy,
  notes,
  folders,
  activeNoteId,
  activeFolderId,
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
  onCreateNote,
  onSelectFolder,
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
  const [movingFolderId, setMovingFolderId] = useState<string | null>(null);
  const [movingNoteId, setMovingNoteId] = useState<string | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(
    () => new Set()
  );
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragPayloadRef = useRef<{ kind: 'folder' | 'note'; id: string } | null>(null);

  const flatFolders = useMemo(
    () => buildFlatFolderTree(folders, collapsedFolders),
    [collapsedFolders, folders]
  );

  const allFlatFolders = useMemo(() => buildFlatFolderTree(folders), [folders]);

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

  async function submitNewFolder(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setAddingParentId(undefined);
      return;
    }
    const parentId = addingParentId ?? null;
    await onCreateFolder(trimmed, parentId);
    if (parentId) {
      setCollapsedFolders((prev) => {
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
    }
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

  function handleDropOnTarget(e: React.DragEvent, targetFolderId: string | null) {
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
      void onMoveNoteToFolder(draggedNoteId, targetFolderId);
      return;
    }

    const draggedFolderId =
      e.dataTransfer.getData('application/x-hudsnotes-folder') ||
      (refPayload?.kind === 'folder' ? refPayload.id : '');
    if (draggedFolderId && draggedFolderId !== targetFolderId) {
      if (!isDescendant(folders, draggedFolderId, targetFolderId)) {
        if (targetFolderId) {
          setCollapsedFolders((prev) => {
            const next = new Set(prev);
            next.delete(targetFolderId);
            return next;
          });
        }
        void onMoveFolder(draggedFolderId, targetFolderId);
      }
    }
  }

  function toggleCollapse(id: string) {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const sidebarContent = (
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
            onClick={() => onCreateNote('blank')}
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

      {/* Nested Folder Tree (Drag & Drop + 1-click Subfolder / Move) */}
      {filter !== 'trash' && (
        <section aria-label="Folder catatan" className="px-3.5 pb-2.5 shrink-0">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dropTargetId !== '__root__') setDropTargetId('__root__');
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDropTargetId(null);
              }
            }}
            onDrop={(e) => handleDropOnTarget(e, null)}
            className={`flex items-center justify-between mb-1 px-1 py-0.5 rounded-[7px] transition-colors ${
              dropTargetId === '__root__'
                ? 'bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]'
                : ''
            }`}
          >
            <button
              type="button"
              onClick={() => onSelectFolder('')}
              title="Klik untuk tampilkan semua folder, atau seret catatan/folder ke sini untuk keluarkan ke root"
              className={`text-[11px] font-semibold transition-colors ${
                activeFolderId
                  ? 'text-[var(--accent)] hover:underline'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {activeFolderId ? 'Folder (Lihat semua)' : 'Folder'}
            </button>
            <button
              type="button"
              onClick={() =>
                setAddingParentId(addingParentId === null ? undefined : null)
              }
              aria-label="Buat folder baru"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
            >
              <FolderPlusIcon size={13} />
              <span>Tambah</span>
            </button>
          </div>

          {addingParentId !== undefined && (
            <form
              onSubmit={(e) => void submitNewFolder(e)}
              className="mb-1.5 space-y-1"
            >
              {addingParentId && (
                <p className="text-[11px] text-[var(--text-secondary)] px-0.5">
                  Subfolder di dalam{' '}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {folders.find((f) => f.id === addingParentId)?.name}
                  </span>
                </p>
              )}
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
                  placeholder={
                    addingParentId ? 'Nama subfolder...' : 'Nama folder, mis. Ide random...'
                  }
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-[8px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-xs text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  className="h-8 px-2.5 rounded-[8px] bg-[var(--accent)] text-[var(--text-on-accent)] text-xs font-semibold shrink-0"
                >
                  Simpan
                </button>
              </div>
            </form>
          )}

          {flatFolders.length > 0 && (
            <ul role="list" className="space-y-0.5 max-h-[175px] overflow-y-auto">
              {flatFolders.map(({ folder, depth, hasChildren }) => {
                const selected = activeFolderId === folder.id;
                const isEditing = editingFolderId === folder.id;
                const isMoving = movingFolderId === folder.id;
                const isCollapsed = collapsedFolders.has(folder.id);
                const isDropOver = dropTargetId === folder.id;

                if (isEditing) {
                  return (
                    <li key={folder.id} style={{ paddingLeft: `${depth * 12}px` }}>
                      <form
                        onSubmit={(e) => void submitRenameFolder(e)}
                        className="flex items-center gap-1 py-0.5"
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
                          className="flex-1 min-w-0 h-8 px-2 rounded-[8px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-xs text-[var(--text-primary)]"
                        />
                        <button
                          type="submit"
                          className="h-8 px-2 rounded-[8px] bg-[var(--accent)] text-[var(--text-on-accent)] text-xs font-semibold"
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
                        dragPayloadRef.current = { kind: 'folder', id: folder.id };
                        setDraggingId(folder.id);
                        e.dataTransfer.setData(
                          'application/x-hudsnotes-folder',
                          folder.id
                        );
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
                      style={{ paddingLeft: `${Math.min(depth, 4) * 12 + 4}px` }}
                      className={`group flex items-center gap-0.5 rounded-[8px] pr-1 transition-colors cursor-grab active:cursor-grabbing ${
                        draggingId === folder.id ? 'opacity-50' : ''
                      } ${
                        isDropOver
                          ? 'bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]'
                          : selected
                            ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                            : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                      }`}
                    >
                      {hasChildren ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCollapse(folder.id);
                          }}
                          aria-label={isCollapsed ? 'Buka subfolder' : 'Tutup subfolder'}
                          className="w-5 h-6 inline-flex items-center justify-center rounded text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] shrink-0"
                        >
                          {isCollapsed ? '▸' : '▾'}
                        </button>
                      ) : (
                        <span aria-hidden="true" className="w-3 shrink-0" />
                      )}

                      <div
                        role="button"
                        tabIndex={0}
                        aria-current={selected ? 'true' : undefined}
                        onClick={() => onSelectFolder(selected ? '' : folder.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectFolder(selected ? '' : folder.id);
                          }
                        }}
                        title="Klik untuk filter · Seret ke folder lain untuk jadikan subfolder"
                        className="flex-1 min-w-0 min-h-[32px] px-1 flex items-center justify-between gap-1.5 text-left text-xs rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <FolderIcon
                            size={13}
                            className={`shrink-0 ${
                              selected ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                            }`}
                          />
                          <span className={`truncate ${selected ? 'font-semibold' : 'font-medium'}`}>
                            {folder.name}
                          </span>
                        </span>
                        <span className="text-[11px] text-[var(--text-secondary)] tabular-nums shrink-0">
                          {folder.noteCount ?? 0}
                        </span>
                      </div>

                      <div className="flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          aria-label={`Buat subfolder di ${folder.name}`}
                          title="Buat subfolder di dalam folder ini"
                          onClick={() => {
                            setAddingParentId(folder.id);
                            setNewFolderName('');
                          }}
                          className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--accent)]"
                        >
                          <PlusIcon size={12} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Pindahkan folder ${folder.name}`}
                          title="Pindahkan ke dalam folder lain"
                          onClick={() =>
                            setMovingFolderId(isMoving ? null : folder.id)
                          }
                          className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]"
                        >
                          <FolderIcon size={11} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Ganti nama folder ${folder.name}`}
                          onClick={() => {
                            setEditingFolderId(folder.id);
                            setEditingFolderName(folder.name);
                          }}
                          className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]"
                        >
                          <EditPencilIcon size={11} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus folder ${folder.name}`}
                          onClick={() => void onDeleteFolder(folder.id)}
                          className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        >
                          <TrashIcon size={11} />
                        </button>
                      </div>
                    </div>

                    {/* Accessible non-drag Move Folder Picker */}
                    {isMoving && (
                      <div
                        style={{ paddingLeft: `${Math.min(depth, 4) * 12 + 16}px` }}
                        className="py-1 pr-1"
                      >
                        <label
                          htmlFor={`move-folder-${folder.id}`}
                          className="sr-only"
                        >
                          Pindahkan {folder.name} ke folder
                        </label>
                        <select
                          id={`move-folder-${folder.id}`}
                          value={folder.parentId ?? ''}
                          onChange={(e) => {
                            const val = e.target.value || null;
                            setMovingFolderId(null);
                            void onMoveFolder(folder.id, val);
                          }}
                          onBlur={() => setMovingFolderId(null)}
                          className="w-full h-7 px-2 rounded-[7px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[11px] text-[var(--text-primary)]"
                        >
                          <option value="">Folder utama (Root)</option>
                          {allFlatFolders
                            .filter(
                              (cand) =>
                                cand.folder.id !== folder.id &&
                                !isDescendant(folders, folder.id, cand.folder.id)
                            )
                            .map((cand) => (
                              <option key={cand.folder.id} value={cand.folder.id}>
                                {'\u00A0'.repeat(cand.depth * 2)}
                                {cand.depth > 0 ? '└ ' : ''}
                                {cand.folder.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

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

      {/* Note List Body (draggable onto any folder + 1-click folder picker!) */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-3 border-t border-[var(--border-subtle)]/60 pt-2">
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
        ) : notes.length === 0 ? (
          <div className="m-1.5 p-5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {searchQuery
                ? `Tidak ada hasil untuk "${searchQuery}"`
                : activeFolderId
                  ? 'Folder ini masih kosong'
                  : filter === 'trash'
                    ? 'Sampah masih kosong'
                    : filter === 'pinned'
                      ? 'Belum ada catatan disematkan'
                      : filter === 'sketch'
                        ? 'Belum ada catatan berisi coretan'
                        : 'Belum ada catatan'}
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
              {searchQuery
                ? 'Coba kata kunci lain atau hapus pencarian.'
                : filter === 'trash'
                  ? 'Catatan yang dihapus sementara akan tersimpan di sini.'
                  : 'Buat catatan baru atau seret catatan lain ke folder ini.'}
            </p>
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="mt-3 min-h-[38px] px-3.5 rounded-[9px] bg-[var(--bg-sidebar)] border border-[var(--border-control)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Hapus pencarian
              </button>
            ) : filter !== 'trash' ? (
              <button
                type="button"
                onClick={() =>
                  onCreateNote(filter === 'sketch' ? 'sketch' : 'blank')
                }
                className="mt-3 min-h-[38px] px-3.5 rounded-[9px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-on-accent)] text-xs font-semibold"
              >
                Buat catatan baru
              </button>
            ) : null}
          </div>
        ) : (
          <ul role="list" className="space-y-1">
            {notes.map((item) => {
              const selected = item.id === activeNoteId;
              const folderName = item.folderId
                ? folders.find((f) => f.id === item.folderId)?.name
                : null;
              const isMovingNote = movingNoteId === item.id;
              return (
                <li
                  key={item.id}
                  draggable={!item.isTrashed}
                  onDragStart={(e) => {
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
                  className={`group relative ${draggingId === item.id ? 'opacity-50' : ''}`}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-current={selected ? 'true' : undefined}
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
                    className={`w-full text-left min-h-[56px] px-3 py-2.5 rounded-[11px] transition-colors relative border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                      selected
                        ? 'bg-[var(--bg-active)] border-[var(--border-subtle)] text-[var(--text-primary)]'
                        : 'bg-transparent border-transparent hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    }`}
                  >
                    {selected && (
                      <span
                        aria-hidden="true"
                        className="absolute left-1 top-2.5 bottom-2.5 w-[3px] rounded-full bg-[var(--accent)]"
                      />
                    )}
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
                        {folderName && !activeFolderId
                          ? `${folderName} · ${item.excerpt}`
                          : item.excerpt}
                      </p>
                      {(item.isPinned || item.hasSketch || item.hasImage) && (
                        <span className="shrink-0 inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                          {item.isPinned && (
                            <PinIcon
                              size={12}
                              filled
                              className="text-[var(--accent)]"
                            />
                          )}
                          {item.hasSketch && <SketchIcon size={12} />}
                          {item.hasImage && <ImageIcon size={12} />}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 1-click Move Note to Folder button (accessible drag alternative) */}
                  {!item.isTrashed && folders.length > 0 && (
                    <button
                      type="button"
                      aria-label={`Pindahkan catatan ke folder`}
                      title="Pindahkan ke folder (atau seret catatan ke folder)"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMovingNoteId(isMovingNote ? null : item.id);
                      }}
                      className="absolute right-1.5 top-2 w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--text-secondary)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--bg-canvas)] hover:text-[var(--accent)] transition-opacity"
                    >
                      <FolderIcon size={12} />
                    </button>
                  )}

                  {isMovingNote && (
                    <div className="px-2 pb-1.5 pt-0.5">
                      <label htmlFor={`move-note-${item.id}`} className="sr-only">
                        Pilih folder tujuan catatan
                      </label>
                      <select
                        id={`move-note-${item.id}`}
                        value={item.folderId ?? ''}
                        onChange={(e) => {
                          const target = e.target.value || null;
                          setMovingNoteId(null);
                          void onMoveNoteToFolder(item.id, target);
                        }}
                        onBlur={() => setMovingNoteId(null)}
                        className="w-full h-7 px-2 rounded-[7px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[11px] text-[var(--text-primary)]"
                      >
                        <option value="">Tanpa folder</option>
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
            })}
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

      {/* Footer Controls (Account + Encryption Status + Actions) */}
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
  );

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
}
