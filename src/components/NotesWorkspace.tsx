'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AuthUser,
  FolderRecord,
  NoteListItem,
  NoteRecord,
  PaginatedNotesResponse,
  UnifiedNoteDoc,
} from '@/types/note';
import { getTemplates } from '@/lib/templates';
import { noteToMarkdown } from '@/lib/markdown';
import { useRealtimeCollab } from '@/lib/useRealtimeCollab';
import { Sidebar, type SidebarFilter } from '@/components/Sidebar';
import {
  UnifiedNoteCanvas,
  type SaveStatus,
} from '@/components/canvas/UnifiedNoteCanvas';
import { CommandPalette } from '@/components/CommandPalette';
import { ShareNoteModal } from '@/components/ShareNoteModal';
import { ClaimLegacyModal } from '@/components/ClaimLegacyModal';
import { Toast, type ToastState } from '@/components/Toast';
import {
  PlusIcon,
  SidebarIcon,
  SketchIcon,
  TableIcon,
} from '@/components/icons/Icons';

interface NotesWorkspaceProps {
  user: AuthUser;
  initialNotes: NoteListItem[];
  initialFolders: FolderRecord[];
  initialActiveNote: NoteRecord | null;
  initialStorageMode: 'supabase' | 'local';
  initialLegacyCount: { notes: number; folders: number };
  onLocked: () => void;
}

export function NotesWorkspace({
  user,
  initialNotes,
  initialFolders,
  initialActiveNote,
  initialStorageMode,
  initialLegacyCount,
  onLocked,
}: NotesWorkspaceProps) {
  const [notes, setNotes] = useState<NoteListItem[]>(initialNotes);
  const [folders, setFolders] = useState<FolderRecord[]>(initialFolders);
  const [activeNote, setActiveNote] = useState<NoteRecord | null>(
    initialActiveNote
  );
  const [storageMode, setStorageMode] = useState<'supabase' | 'local'>(
    initialStorageMode
  );
  const [legacyCount, setLegacyCount] = useState(initialLegacyCount);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isClaimLegacyOpen, setIsClaimLegacyOpen] = useState(false);
  const [remoteSyncVersion, setRemoteSyncVersion] = useState(0);
  const [filter, setFilter] = useState<SidebarFilter>('all');
  const [activeFolderId, setActiveFolderId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isLoadingNote, setIsLoadingNote] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');

  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [confirmPermanentDeleteId, setConfirmPermanentDeleteId] = useState<
    string | null
  >(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const mobileMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPatchRef = useRef<{
    id: string;
    patch: Partial<
      Pick<NoteRecord, 'title' | 'folderId' | 'content' | 'tableStyle' | 'isPinned'>
    >;
  } | null>(null);

  const showToast = useCallback(
    (
      message: string,
      options?: {
        tone?: 'neutral' | 'error';
        actionLabel?: string;
        onAction?: () => void;
      }
    ) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({
        id: Date.now(),
        message,
        tone: options?.tone ?? 'neutral',
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      });
      toastTimerRef.current = setTimeout(() => setToast(null), 4500);
    },
    []
  );

  const fetchFolders = useCallback(async () => {
    try {
      const res = await fetch('/api/folders');
      if (res.status === 401) {
        onLocked();
        return;
      }
      if (!res.ok) return;
      const payload = (await res.json()) as { data?: FolderRecord[] };
      if (Array.isArray(payload.data)) {
        setFolders(payload.data);
      }
    } catch {
      // Keep current folders on transient error
    }
  }, [onLocked]);

  const lastVisibleSyncRef = useRef<number>(0);

  const fetchNotes = useCallback(
    async (
      nextFilter: SidebarFilter = filter,
      nextFolderId: string = activeFolderId,
      nextQ: string = searchQuery,
      nextTag: string = activeTag,
      options?: { silent?: boolean }
    ) => {
      const silent = Boolean(options?.silent);
      if (!silent) {
        setIsLoadingList(true);
      }
      setListError(null);
      try {
        const params = new URLSearchParams({
          filter: nextFilter,
          folderId: nextFolderId,
          q: nextQ,
          tag: nextTag,
          pageSize: '80',
        });
        const res = await fetch(`/api/notes?${params.toString()}`);
        if (res.status === 401) {
          onLocked();
          return;
        }
        const payload = (await res.json()) as PaginatedNotesResponse & {
          error?: { message?: string };
        };
        if (!res.ok) {
          if (!silent) {
            setListError(
              payload.error?.message || 'Gagal memuat daftar catatan.'
            );
          }
          return;
        }
        setNotes(payload.data);
        setStorageMode(payload.storageMode);
      } catch {
        if (!silent) {
          setListError('Tidak dapat terhubung ke server.');
        }
      } finally {
        if (!silent) {
          setIsLoadingList(false);
        }
      }
    },
    [activeFolderId, activeTag, filter, onLocked, searchQuery]
  );

  const refetchActiveNote = useCallback(
    async (noteId: string) => {
      try {
        const res = await fetch(`/api/notes/${noteId}`);
        if (res.status === 401) {
          onLocked();
          return;
        }
        if (!res.ok) return;
        const payload = (await res.json()) as { data?: NoteRecord };
        if (payload.data) {
          setActiveNote((prev) =>
            prev && prev.id === noteId ? payload.data! : prev
          );
          setRemoteSyncVersion((v) => v + 1);
        }
      } catch {
        // Ignore transient network errors
      }
    },
    [onLocked]
  );

  const {
    status: realtimeStatus,
    collaborators,
    remoteCursors,
    remoteLiveStrokes,
    broadcastNoteUpdate,
    broadcastDocRefetch,
    broadcastCursor,
    broadcastLiveStroke,
    broadcastWorkspaceChange,
  } = useRealtimeCollab({
    noteId: activeNote?.id ?? null,
    workspaceKey: user.id,
    storageMode,
    displayName: user.displayName,
    isGuest: false,
    onRemoteNotePatch: (patch) => {
      setActiveNote((prev) => {
        if (!prev || prev.id !== patch.noteId) return prev;
        return {
          ...prev,
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.content !== undefined ? { content: patch.content } : {}),
          ...(patch.tableStyle !== undefined
            ? { tableStyle: patch.tableStyle }
            : {}),
          updatedAt: patch.updatedAt || prev.updatedAt,
        };
      });
      if (patch.title !== undefined) {
        setNotes((prev) =>
          prev.map((item) =>
            item.id === patch.noteId
              ? { ...item, title: patch.title!, updatedAt: patch.updatedAt }
              : item
          )
        );
      }
      setRemoteSyncVersion((v) => v + 1);
    },
    onRemoteRefetchNote: (targetId) => {
      void refetchActiveNote(targetId);
      void fetchNotes(filter, activeFolderId, searchQuery, activeTag, { silent: true });
    },
    onRemoteWorkspaceChange: () => {
      void fetchFolders();
      void fetchNotes(filter, activeFolderId, searchQuery, activeTag, { silent: true });
    },
  });

  // Silent catch-up sync when returning to this tab (never flashes sidebar skeleton!)
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibleSyncRef.current < 4000) return;
      lastVisibleSyncRef.current = now;
      void fetchFolders();
      void fetchNotes(filter, activeFolderId, searchQuery, activeTag, { silent: true });
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [activeFolderId, activeTag, fetchFolders, fetchNotes, filter, searchQuery]);

  const firstRenderRef = useRef(true);
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void fetchNotes(filter, activeFolderId, searchQuery, activeTag, { silent: true });
    }, searchQuery ? 220 : 0);
    return () => clearTimeout(timer);
  }, [activeFolderId, activeTag, fetchNotes, filter, searchQuery]);

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingPatchRef.current;
    if (!pending) return;
    pendingPatchRef.current = null;

    setSaveStatus('saving');
    try {
      const res = await fetch(`/api/notes/${pending.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pending.patch),
      });
      if (res.status === 401) {
        onLocked();
        return;
      }
      const payload = (await res.json()) as { data?: NoteRecord };
      if (!res.ok || !payload.data) {
        pendingPatchRef.current = pending;
        setSaveStatus('error');
        return;
      }

      const saved = payload.data;
      setSaveStatus('saved');
      broadcastDocRefetch(saved.id);
      broadcastWorkspaceChange();
      try {
        localStorage.removeItem(`hudsnotes:draft:${saved.id}`);
      } catch {
        // Ignore storage restrictions
      }
      setActiveNote((prev) =>
        prev && prev.id === saved.id
          ? {
              ...prev,
              folderId: saved.folderId,
              plainText: saved.plainText,
              tags: saved.tags,
              hasSketch: saved.hasSketch,
              hasImage: saved.hasImage,
              updatedAt: saved.updatedAt,
            }
          : prev
      );

      setNotes((prev) => {
        const excerpt = saved.plainText
          ? saved.plainText.replace(/\s+/g, ' ').slice(0, 110)
          : saved.hasSketch
            ? 'Coretan bebas'
            : saved.hasImage
              ? 'Berisi gambar'
              : 'Catatan kosong';

        const updatedItem: NoteListItem = {
          id: saved.id,
          folderId: saved.folderId,
          title: saved.title,
          excerpt,
          tags: saved.tags,
          isPinned: saved.isPinned,
          isTrashed: saved.isTrashed,
          hasSketch: saved.hasSketch,
          hasImage: saved.hasImage,
          tableStyle: saved.tableStyle,
          createdAt: saved.createdAt,
          updatedAt: saved.updatedAt,
        };

        const exists = prev.some((n) => n.id === saved.id);
        const nextList = exists
          ? prev.map((n) => (n.id === saved.id ? updatedItem : n))
          : [updatedItem, ...prev];

        return [...nextList].sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return (
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
        });
      });
    } catch {
      pendingPatchRef.current = pending;
      setSaveStatus('error');
    }
  }, [broadcastDocRefetch, broadcastWorkspaceChange, onLocked]);

  const queueSave = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<NoteRecord, 'title' | 'folderId' | 'content' | 'tableStyle' | 'isPinned'>
      >
    ) => {
      broadcastNoteUpdate({
        noteId: id,
        title: patch.title,
        content: patch.content,
        tableStyle: patch.tableStyle,
      });
      const prev = pendingPatchRef.current;
      const mergedPatch =
        prev && prev.id === id ? { ...prev.patch, ...patch } : patch;
      pendingPatchRef.current = {
        id,
        patch: mergedPatch,
      };
      // Instant local write-through draft buffer while syncing to Supabase
      try {
        localStorage.setItem(
          `hudsnotes:draft:${id}`,
          JSON.stringify({ patch: mergedPatch, ts: Date.now() })
        );
      } catch {
        // Ignore quota/private mode errors
      }
      setSaveStatus('unsaved');
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        void flushPendingSave();
      }, 450);
    },
    [broadcastNoteUpdate, flushPendingSave]
  );

  const handleCreateFolder = useCallback(
    async (name: string, parentId: string | null = null) => {
      try {
        const res = await fetch('/api/folders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, parentId }),
        });
        if (res.status === 401) {
          onLocked();
          return;
        }
        const payload = (await res.json()) as {
          data?: FolderRecord;
          error?: { message?: string };
        };
        if (!res.ok || !payload.data) {
          showToast(payload.error?.message || 'Gagal membuat folder.', {
            tone: 'error',
          });
          return;
        }
        await fetchFolders();
        broadcastWorkspaceChange();
        showToast(
          parentId
            ? `Subfolder "${payload.data.name}" dibuat`
            : `Folder "${payload.data.name}" dibuat`
        );
      } catch {
        showToast('Gagal membuat folder.', { tone: 'error' });
      }
    },
    [broadcastWorkspaceChange, fetchFolders, onLocked, showToast]
  );

  const handleMoveFolder = useCallback(
    async (id: string, parentId: string | null) => {
      try {
        const res = await fetch(`/api/folders/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ parentId }),
        });
        const payload = (await res.json()) as {
          error?: { message?: string };
        };
        if (!res.ok) {
          showToast(
            payload.error?.message || 'Gagal memindahkan folder.',
            { tone: 'error' }
          );
          return;
        }
        await fetchFolders();
        broadcastWorkspaceChange();
        showToast(
          parentId
            ? 'Folder dipindahkan ke dalam folder tujuan'
            : 'Folder dipindahkan ke tingkat utama'
        );
      } catch {
        showToast('Gagal memindahkan folder.', { tone: 'error' });
      }
    },
    [broadcastWorkspaceChange, fetchFolders, showToast]
  );

  const handleRenameFolder = useCallback(
    async (id: string, name: string) => {
      try {
        const res = await fetch(`/api/folders/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        if (!res.ok) {
          showToast('Gagal mengganti nama folder.', { tone: 'error' });
          return;
        }
        await fetchFolders();
        showToast('Nama folder diperbarui');
      } catch {
        showToast('Gagal mengganti nama folder.', { tone: 'error' });
      }
    },
    [fetchFolders, showToast]
  );

  const handleDeleteFolder = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/folders/${id}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast('Gagal menghapus folder.', { tone: 'error' });
          return;
        }
        if (activeFolderId === id) setActiveFolderId('');
        if (activeNote?.folderId === id) {
          setActiveNote({ ...activeNote, folderId: null });
        }
        await Promise.all([
          fetchFolders(),
          fetchNotes(filter, '', searchQuery, activeTag),
        ]);
        showToast('Folder dihapus (catatan tetap aman di Semua)');
      } catch {
        showToast('Gagal menghapus folder.', { tone: 'error' });
      }
    },
    [
      activeFolderId,
      activeNote,
      activeTag,
      fetchFolders,
      fetchNotes,
      filter,
      searchQuery,
      showToast,
    ]
  );

  const handleMoveNoteByIdToFolder = useCallback(
    async (noteId: string, folderId: string | null) => {
      if (activeNote?.id === noteId) {
        setActiveNote({ ...activeNote, folderId });
      }
      try {
        const res = await fetch(`/api/notes/${noteId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ folderId }),
        });
        if (!res.ok) {
          showToast('Gagal memindahkan catatan ke folder.', { tone: 'error' });
          return;
        }
        await Promise.all([
          fetchFolders(),
          fetchNotes(filter, activeFolderId, searchQuery, activeTag),
        ]);
        const targetName = folderId
          ? folders.find((f) => f.id === folderId)?.name
          : null;
        showToast(
          targetName
            ? `Dipindah ke folder "${targetName}"`
            : 'Dikeluarkan dari folder'
        );
      } catch {
        showToast('Gagal memindahkan catatan.', { tone: 'error' });
      }
    },
    [
      activeFolderId,
      activeNote,
      activeTag,
      fetchFolders,
      fetchNotes,
      filter,
      folders,
      searchQuery,
      showToast,
    ]
  );

  const handleMoveNoteToFolder = useCallback(
    async (folderId: string | null) => {
      if (!activeNote) return;
      await flushPendingSave();
      await handleMoveNoteByIdToFolder(activeNote.id, folderId);
    },
    [activeNote, flushPendingSave, handleMoveNoteByIdToFolder]
  );

  const handleSelectNote = useCallback(
    async (id: string) => {
      if (activeNote?.id === id) return;
      await flushPendingSave();
      setIsLoadingNote(true);
      try {
        const res = await fetch(`/api/notes/${id}`);
        if (res.status === 401) {
          onLocked();
          return;
        }
        const payload = (await res.json()) as {
          data?: NoteRecord;
          error?: { message?: string };
        };
        if (!res.ok || !payload.data) {
          showToast(payload.error?.message || 'Gagal membuka catatan.', {
            tone: 'error',
          });
          return;
        }
        setActiveNote(payload.data);
        setSaveStatus('saved');
      } catch {
        showToast('Tidak dapat membuka catatan. Periksa koneksi.', {
          tone: 'error',
        });
      } finally {
        setIsLoadingNote(false);
      }
    },
    [activeNote?.id, flushPendingSave, onLocked, showToast]
  );

  const handleCreateNote = useCallback(
    async (templateId = 'blank', folderIdOverride?: string | null) => {
      await flushPendingSave();
      const templates = getTemplates();
      const tpl = templates.find((t) => t.id === templateId) ?? templates[0];
      const targetFolderId =
        folderIdOverride !== undefined
          ? folderIdOverride
          : activeFolderId && activeFolderId !== 'unfiled'
            ? activeFolderId
            : null;

      try {
        const res = await fetch('/api/notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: tpl.title,
            folderId: targetFolderId,
            content: tpl.content,
            tableStyle: tpl.tableStyle,
          }),
        });
        if (res.status === 401) {
          onLocked();
          return;
        }
        const payload = (await res.json()) as {
          data?: NoteRecord;
          error?: { message?: string };
        };
        if (!res.ok || !payload.data) {
          showToast(payload.error?.message || 'Gagal membuat catatan.', {
            tone: 'error',
          });
          return;
        }
        const created = payload.data;
        const nextFilter = filter === 'trash' ? 'all' : filter;
        if (filter === 'trash') setFilter('all');
        setActiveNote(created);
        setSaveStatus('saved');
        setIsMobileSidebarOpen(false);
        await Promise.all([
          fetchFolders(),
          fetchNotes(nextFilter, activeFolderId, searchQuery, activeTag),
        ]);
        broadcastWorkspaceChange();
      } catch {
        showToast('Gagal membuat catatan baru.', { tone: 'error' });
      }
    },
    [
      activeFolderId,
      activeTag,
      broadcastWorkspaceChange,
      fetchFolders,
      fetchNotes,
      filter,
      flushPendingSave,
      onLocked,
      searchQuery,
      showToast,
    ]
  );

  const handleTogglePin = useCallback(async () => {
    if (!activeNote) return;
    const nextPinned = !activeNote.isPinned;
    setActiveNote({ ...activeNote, isPinned: nextPinned });
    queueSave(activeNote.id, { isPinned: nextPinned });
    await flushPendingSave();
    showToast(nextPinned ? 'Catatan disematkan' : 'Sematan dilepas');
  }, [activeNote, flushPendingSave, queueSave, showToast]);

  const handleToggleTableStyle = useCallback(async () => {
    if (!activeNote) return;
    const nextStyle = activeNote.tableStyle === 'comic' ? 'clean' : 'comic';
    setActiveNote({ ...activeNote, tableStyle: nextStyle });
    queueSave(activeNote.id, { tableStyle: nextStyle });
    await flushPendingSave();
    showToast(
      nextStyle === 'comic'
        ? 'Gaya tabel default: Comic Sans'
        : 'Gaya tabel default: Rapi standar'
    );
  }, [activeNote, flushPendingSave, queueSave, showToast]);

  const handleDuplicateNote = useCallback(async () => {
    if (!activeNote) return;
    await flushPendingSave();
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeNote.title
            ? `${activeNote.title} (Salinan)`
            : 'Salinan catatan',
          folderId: activeNote.folderId,
          content: activeNote.content,
          tags: activeNote.tags,
          tableStyle: activeNote.tableStyle,
        }),
      });
      const payload = (await res.json()) as { data?: NoteRecord };
      if (!res.ok || !payload.data) {
        showToast('Gagal menduplikat catatan.', { tone: 'error' });
        return;
      }
      setActiveNote(payload.data);
      await Promise.all([fetchFolders(), fetchNotes()]);
      showToast('Catatan berhasil diduplikat');
    } catch {
      showToast('Gagal menduplikat catatan.', { tone: 'error' });
    }
  }, [activeNote, fetchFolders, fetchNotes, flushPendingSave, showToast]);

  const handleRestoreNote = useCallback(
    async (targetId?: string) => {
      const id = targetId ?? activeNote?.id;
      if (!id) return;
      try {
        const res = await fetch(`/api/notes/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isTrashed: false }),
        });
        const payload = (await res.json()) as { data?: NoteRecord };
        if (!res.ok || !payload.data) {
          showToast('Gagal memulihkan catatan.', { tone: 'error' });
          return;
        }
        if (activeNote?.id === id) {
          setActiveNote(payload.data);
        }
        await Promise.all([fetchFolders(), fetchNotes()]);
        showToast('Catatan dipulihkan');
      } catch {
        showToast('Gagal memulihkan catatan.', { tone: 'error' });
      }
    },
    [activeNote, fetchFolders, fetchNotes, showToast]
  );

  const handleTrashNote = useCallback(async () => {
    if (!activeNote) return;
    const trashedId = activeNote.id;
    await flushPendingSave();
    try {
      const res = await fetch(`/api/notes/${trashedId}`, { method: 'DELETE' });
      if (!res.ok) {
        showToast('Gagal memindahkan catatan ke Sampah.', { tone: 'error' });
        return;
      }
      const remaining = notes.filter((n) => n.id !== trashedId);
      setNotes(remaining);
      void fetchFolders();
      if (remaining[0]) {
        void handleSelectNote(remaining[0].id);
      } else {
        setActiveNote(null);
      }
      showToast('Dipindahkan ke Sampah', {
        actionLabel: 'Urungkan',
        onAction: () => {
          void handleRestoreNote(trashedId);
        },
      });
    } catch {
      showToast('Gagal menghapus catatan.', { tone: 'error' });
    }
  }, [
    activeNote,
    fetchFolders,
    flushPendingSave,
    handleRestoreNote,
    handleSelectNote,
    notes,
    showToast,
  ]);

  const handlePermanentDeleteConfirm = useCallback(async () => {
    const id = confirmPermanentDeleteId;
    if (!id) return;
    setConfirmPermanentDeleteId(null);
    try {
      const res = await fetch(`/api/notes/${id}?permanent=true`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        showToast('Gagal menghapus permanen.', { tone: 'error' });
        return;
      }
      const remaining = notes.filter((n) => n.id !== id);
      setNotes(remaining);
      if (activeNote?.id === id) {
        setActiveNote(null);
      }
      void fetchFolders();
      showToast('Catatan dihapus permanen');
    } catch {
      showToast('Gagal menghapus permanen.', { tone: 'error' });
    }
  }, [activeNote, confirmPermanentDeleteId, fetchFolders, notes, showToast]);

  const handleExportMarkdown = useCallback(() => {
    if (!activeNote) return;
    const md = noteToMarkdown(activeNote.title, activeNote.content);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName =
      (activeNote.title.trim() || 'catatan')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'catatan';
    a.href = url;
    a.download = `${safeName}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('File Markdown diunduh');
  }, [activeNote, showToast]);

  const handleCopyPlainText = useCallback(async () => {
    if (!activeNote) return;
    const text = [activeNote.title.trim(), activeNote.plainText.trim()]
      .filter(Boolean)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('Teks disalin ke clipboard');
    } catch {
      showToast('Browser memblokir salin otomatis.', { tone: 'error' });
    }
  }, [activeNote, showToast]);

  const handleLockVault = useCallback(async () => {
    await flushPendingSave();
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      onLocked();
    }
  }, [flushPendingSave, onLocked]);

  useEffect(() => {
    function flushOnHide() {
      const pending = pendingPatchRef.current;
      if (!pending) return;
      // Best-effort keepalive push to Supabase when closing/switching tabs
      void fetch(`/api/notes/${pending.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pending.patch),
        keepalive: true,
      });
    }
    window.addEventListener('pagehide', flushOnHide);
    return () => window.removeEventListener('pagehide', flushOnHide);
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        setIsDesktopSidebarOpen((prev) => !prev);
      } else if (mod && e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void handleCreateNote('blank');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCreateNote]);

  const availableTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const item of notes) {
      for (const tag of item.tags) tagSet.add(tag);
    }
    return Array.from(tagSet).slice(0, 12);
  }, [notes]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar
        user={user}
        legacyCount={legacyCount}
        onOpenClaimLegacy={() => setIsClaimLegacyOpen(true)}
        notes={notes}
        folders={folders}
        activeNoteId={activeNote?.id ?? null}
        activeFolderId={activeFolderId}
        filter={filter}
        searchQuery={searchQuery}
        activeTag={activeTag}
        availableTags={availableTags}
        isLoading={isLoadingList}
        errorMessage={listError}
        storageMode={storageMode}
        isMobileOpen={isMobileSidebarOpen}
        isDesktopOpen={isDesktopSidebarOpen && !isFocusMode}
        onCloseMobile={() => {
          setIsMobileSidebarOpen(false);
          requestAnimationFrame(() => mobileMenuTriggerRef.current?.focus());
        }}
        onSelectNote={(id) => void handleSelectNote(id)}
        onCreateNote={(tpl, folderIdOverride) =>
          void handleCreateNote(tpl, folderIdOverride)
        }
        onSelectFolder={(folderId) => {
          setActiveFolderId(folderId);
          if (filter === 'trash') setFilter('all');
        }}
        onCreateFolder={handleCreateFolder}
        onRenameFolder={handleRenameFolder}
        onMoveFolder={handleMoveFolder}
        onDeleteFolder={handleDeleteFolder}
        onMoveNoteToFolder={handleMoveNoteByIdToFolder}
        onFilterChange={(next) => {
          setFilter(next);
          setActiveTag('');
          if (next === 'trash') setActiveFolderId('');
        }}
        onSearchChange={setSearchQuery}
        onTagChange={setActiveTag}
        onRetryLoad={() => void fetchNotes()}
        onOpenCommandPalette={() => setIsCommandOpen(true)}
        onLockVault={() => void handleLockVault()}
      />

      {isLoadingNote ? (
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 flex flex-col items-center justify-center p-6 text-center"
          role="status"
          aria-busy="true"
        >
          <p className="text-sm text-[var(--text-secondary)]">
            Membuka catatan...
          </p>
        </main>
      ) : activeNote ? (
        <UnifiedNoteCanvas
          key={activeNote.id}
          note={activeNote}
          folders={folders}
          saveStatus={saveStatus}
          remoteSyncVersion={remoteSyncVersion}
          realtimeStatus={realtimeStatus}
          collaborators={collaborators}
          remoteCursors={remoteCursors}
          remoteLiveStrokes={remoteLiveStrokes}
          isSidebarOpen={isDesktopSidebarOpen && !isFocusMode}
          isFocusMode={isFocusMode}
          mobileMenuTriggerRef={mobileMenuTriggerRef}
          onToggleDesktopSidebar={() => {
            if (isFocusMode) {
              setIsFocusMode(false);
              setIsDesktopSidebarOpen(true);
            } else {
              setIsDesktopSidebarOpen((prev) => !prev);
            }
          }}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          onToggleFocusMode={() => setIsFocusMode((prev) => !prev)}
          onTitleChange={(title) => {
            setActiveNote((prev) => (prev ? { ...prev, title } : prev));
            queueSave(activeNote.id, { title });
          }}
          onDocChange={(content: UnifiedNoteDoc) => {
            setActiveNote((prev) => (prev ? { ...prev, content } : prev));
            queueSave(activeNote.id, { content });
          }}
          onCursorMove={broadcastCursor}
          onLiveStroke={broadcastLiveStroke}
          onOpenShare={() => setIsShareModalOpen(true)}
          onMoveFolder={(folderId) => void handleMoveNoteToFolder(folderId)}
          onTogglePin={() => void handleTogglePin()}
          onToggleTableStyle={() => void handleToggleTableStyle()}
          onDuplicateNote={() => void handleDuplicateNote()}
          onTrashNote={() => void handleTrashNote()}
          onRestoreNote={() => void handleRestoreNote()}
          onPermanentDeleteRequest={() =>
            setConfirmPermanentDeleteId(activeNote.id)
          }
          onExportMarkdown={handleExportMarkdown}
          onCopyPlainText={() => void handleCopyPlainText()}
          onRetrySave={() => void flushPendingSave()}
          onNotify={(msg, tone) => showToast(msg, { tone })}
        />
      ) : (
        <div className="flex-1 min-w-0 flex flex-col h-dvh">
          <header className="flex items-center justify-between px-4 h-13 border-b border-[var(--border-subtle)]/70 shrink-0">
            <div className="flex items-center gap-2">
              <button
                ref={mobileMenuTriggerRef}
                type="button"
                onClick={() => setIsMobileSidebarOpen(true)}
                aria-label="Buka daftar catatan"
                className="md:hidden inline-flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-[10px] text-sm font-medium hover:bg-[var(--bg-hover)]"
              >
                <SidebarIcon size={17} />
                <span>Catatan</span>
              </button>
              {!isDesktopSidebarOpen && (
                <button
                  type="button"
                  onClick={() => setIsDesktopSidebarOpen(true)}
                  aria-label="Tampilkan sidebar"
                  className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-[9px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  <SidebarIcon size={17} />
                </button>
              )}
            </div>
          </header>

          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 flex items-center justify-center px-6 py-12"
          >
            <section
              aria-labelledby="empty-canvas-title"
              className="w-full max-w-[480px] text-center"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/hudsnotes-icon.png"
                alt="HudsNotes"
                width={56}
                height={56}
                className="w-14 h-14 mx-auto rounded-[15px] mb-4"
              />
              <h1
                id="empty-canvas-title"
                className="text-2xl font-semibold tracking-[-0.02em]"
              >
                Siap menuangkan ide random hari ini?
              </h1>
              <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
                Satu halaman untuk semuanya: ketik bebas, klik 2x mana saja untuk teks melayang, tempel gambar dan tabel Comic Sans, lalu coret langsung di atasnya.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCreateNote('blank')}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-[11px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-on-accent)] text-sm font-semibold active:scale-[0.98] transition-colors"
                >
                  <PlusIcon size={17} />
                  <span>Catatan Baru</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreateNote('sketch')}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-[11px] bg-[var(--bg-elevated)] border border-[var(--border-control)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-sm font-semibold active:scale-[0.98] transition-colors"
                >
                  <SketchIcon size={17} className="text-[var(--accent)]" />
                  <span>Kertas Coretan</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreateNote('todo')}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-[11px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-sm font-medium active:scale-[0.98] transition-colors"
                >
                  <TableIcon size={16} />
                  <span>Daftar Tugas</span>
                </button>
              </div>
            </section>
          </main>
        </div>
      )}

      <CommandPalette
        isOpen={isCommandOpen}
        notes={notes}
        hasActiveNote={Boolean(activeNote)}
        isFocusMode={isFocusMode}
        activeTableStyle={activeNote?.tableStyle ?? 'comic'}
        onClose={() => setIsCommandOpen(false)}
        onSelectNote={(id) => void handleSelectNote(id)}
        onCreateNote={(tpl) => void handleCreateNote(tpl)}
        onToggleFocusMode={() => setIsFocusMode((prev) => !prev)}
        onToggleTableStyle={() => void handleToggleTableStyle()}
        onExportMarkdown={handleExportMarkdown}
        onLockVault={() => void handleLockVault()}
      />

      {confirmPermanentDeleteId && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          aria-describedby="delete-dialog-desc"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setConfirmPermanentDeleteId(null);
          }}
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/40"
        >
          <div className="w-full max-w-[360px] rounded-[18px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-6 shadow-[var(--shadow-popover)]">
            <h2
              id="delete-dialog-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Hapus catatan secara permanen?
            </h2>
            <p
              id="delete-dialog-desc"
              className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed"
            >
              Tindakan ini tidak dapat dibatalkan. Isi catatan dan coretannya akan hilang selamanya.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmPermanentDeleteId(null)}
                className="min-h-[42px] px-4 rounded-[10px] border border-[var(--border-control)] bg-[var(--bg-canvas)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handlePermanentDeleteConfirm()}
                className="min-h-[42px] px-4 rounded-[10px] bg-[var(--danger)] text-white text-sm font-semibold"
              >
                Hapus permanen
              </button>
            </div>
          </div>
        </div>
      )}

      {isShareModalOpen && activeNote && (
        <ShareNoteModal
          note={activeNote}
          onUpdated={(updated) => {
            setActiveNote(updated);
            setNotes((prev) =>
              prev.map((n) =>
                n.id === updated.id
                  ? {
                      ...n,
                      shareToken: updated.shareToken,
                      sharePermission: updated.sharePermission,
                    }
                  : n
              )
            );
          }}
          onClose={() => setIsShareModalOpen(false)}
          onNotify={(msg, tone) => showToast(msg, { tone })}
        />
      )}

      {isClaimLegacyOpen && (
        <ClaimLegacyModal
          legacyCount={legacyCount}
          onClaimed={({ claimedNotes, claimedFolders }) => {
            setIsClaimLegacyOpen(false);
            setLegacyCount({ notes: 0, folders: 0 });
            void Promise.all([fetchFolders(), fetchNotes()]);
            showToast(
              `${claimedNotes} catatan & ${claimedFolders} folder lama dipindahkan dan dienkripsi!`
            );
          }}
          onClose={() => setIsClaimLegacyOpen(false)}
        />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
