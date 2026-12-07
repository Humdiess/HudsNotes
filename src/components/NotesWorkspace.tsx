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
import { NoteTabBar, type OpenNoteTab } from '@/components/NoteTabBar';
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

type NotePatch = Partial<
  Pick<NoteRecord, 'title' | 'folderId' | 'content' | 'tableStyle' | 'isPinned'>
>;

const STALE_CACHE_MS = 25_000;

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
  const [leftNote, setLeftNote] = useState<NoteRecord | null>(initialActiveNote);
  const [rightNote, setRightNote] = useState<NoteRecord | null>(null);
  const [activePane, setActivePane] = useState<'left' | 'right'>('left');
  const [openTabIds, setOpenTabIds] = useState<string[]>(() =>
    initialActiveNote ? [initialActiveNote.id] : []
  );
  const [loadingPane, setLoadingPane] = useState<'left' | 'right' | null>(null);

  const [storageMode, setStorageMode] = useState<'supabase' | 'local'>(
    initialStorageMode
  );
  const [legacyCount, setLegacyCount] = useState(initialLegacyCount);
  const [shareNoteId, setShareNoteId] = useState<string | null>(null);
  const [isClaimLegacyOpen, setIsClaimLegacyOpen] = useState(false);
  const [remoteSyncVersionById, setRemoteSyncVersionById] = useState<
    Record<string, number>
  >({});
  const [filter, setFilter] = useState<SidebarFilter>('all');
  const [activeFolderId, setActiveFolderId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [saveStatusById, setSaveStatusById] = useState<Record<string, SaveStatus>>(
    {}
  );

  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [confirmPermanentDeleteId, setConfirmPermanentDeleteId] = useState<
    string | null
  >(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const mobileMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Instant 0ms Note Cache + Deduplicated In-Flight Prefetch Map
  const noteCacheRef = useRef<Map<string, NoteRecord>>(new Map());
  const cacheFetchedAtRef = useRef<Map<string, number>>(new Map());
  const inFlightFetchRef = useRef<Map<string, Promise<NoteRecord | null>>>(
    new Map()
  );

  useEffect(() => {
    if (initialActiveNote && !noteCacheRef.current.has(initialActiveNote.id)) {
      noteCacheRef.current.set(initialActiveNote.id, initialActiveNote);
      cacheFetchedAtRef.current.set(initialActiveNote.id, Date.now());
    }
  }, [initialActiveNote]);

  // Per-Note Concurrent Non-Blocking Autosave Queue
  const pendingPatchesRef = useRef<Map<string, NotePatch>>(new Map());
  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  // Refs for latest pane state (keeps Sidebar callbacks stable so typing never re-renders Sidebar!)
  const leftNoteRef = useRef(leftNote);
  const rightNoteRef = useRef(rightNote);
  const activePaneRef = useRef(activePane);
  const openTabIdsRef = useRef(openTabIds);
  const notesRef = useRef(notes);
  useEffect(() => {
    leftNoteRef.current = leftNote;
  }, [leftNote]);
  useEffect(() => {
    rightNoteRef.current = rightNote;
  }, [rightNote]);
  useEffect(() => {
    activePaneRef.current = activePane;
  }, [activePane]);
  useEffect(() => {
    openTabIdsRef.current = openTabIds;
  }, [openTabIds]);
  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  const focusedNote = activePane === 'right' && rightNote ? rightNote : leftNote;

  const setNoteInPanes = useCallback(
    (noteId: string, updater: (prev: NoteRecord) => NoteRecord) => {
      const cached = noteCacheRef.current.get(noteId);
      if (cached) {
        noteCacheRef.current.set(noteId, updater(cached));
      }
      setLeftNote((prev) => (prev && prev.id === noteId ? updater(prev) : prev));
      setRightNote((prev) => (prev && prev.id === noteId ? updater(prev) : prev));
    },
    []
  );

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

  // Deduplicated note fetcher with cache & local pending-patch merge
  const fetchNoteIntoCache = useCallback(
    async (noteId: string, options?: { force?: boolean }): Promise<NoteRecord | null> => {
      const force = Boolean(options?.force);
      if (!force) {
        const cached = noteCacheRef.current.get(noteId);
        if (cached) return cached;
      }
      const existingFlight = inFlightFetchRef.current.get(noteId);
      if (existingFlight) return existingFlight;

      const req = (async () => {
        try {
          const res = await fetch(`/api/notes/${noteId}`);
          if (res.status === 401) {
            onLocked();
            return null;
          }
          if (!res.ok) return null;
          const payload = (await res.json()) as { data?: NoteRecord };
          if (!payload.data) return null;
          const pending = pendingPatchesRef.current.get(noteId);
          const merged: NoteRecord = pending
            ? { ...payload.data, ...pending }
            : payload.data;
          noteCacheRef.current.set(noteId, merged);
          cacheFetchedAtRef.current.set(noteId, Date.now());
          return merged;
        } catch {
          return null;
        } finally {
          inFlightFetchRef.current.delete(noteId);
        }
      })();

      inFlightFetchRef.current.set(noteId, req);
      return req;
    },
    [onLocked]
  );

  const prefetchNote = useCallback(
    (noteId: string) => {
      if (
        noteCacheRef.current.has(noteId) ||
        inFlightFetchRef.current.has(noteId)
      ) {
        return;
      }
      void fetchNoteIntoCache(noteId);
    },
    [fetchNoteIntoCache]
  );

  // Warm the cache on idle for top 4 visible notes so first clicks are 0ms instant!
  useEffect(() => {
    const topIds = initialNotes
      .filter((n) => !n.isTrashed && n.id !== initialActiveNote?.id)
      .slice(0, 4)
      .map((n) => n.id);
    if (topIds.length === 0) return;

    const timer = setTimeout(() => {
      for (const id of topIds) {
        prefetchNote(id);
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refetchOpenNote = useCallback(
    async (noteId: string) => {
      const fresh = await fetchNoteIntoCache(noteId, { force: true });
      if (!fresh) return;
      setLeftNote((prev) => (prev && prev.id === noteId ? fresh : prev));
      setRightNote((prev) => (prev && prev.id === noteId ? fresh : prev));
      setRemoteSyncVersionById((prev) => ({
        ...prev,
        [noteId]: (prev[noteId] ?? 0) + 1,
      }));
    },
    [fetchNoteIntoCache]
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
    noteId: focusedNote?.id ?? null,
    workspaceKey: user.id,
    storageMode,
    displayName: user.displayName,
    isGuest: false,
    onRemoteNotePatch: (patch) => {
      setNoteInPanes(patch.noteId, (prev) => ({
        ...prev,
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.content !== undefined ? { content: patch.content } : {}),
        ...(patch.tableStyle !== undefined ? { tableStyle: patch.tableStyle } : {}),
        updatedAt: patch.updatedAt || prev.updatedAt,
      }));
      if (patch.title !== undefined) {
        setNotes((prev) =>
          prev.map((item) =>
            item.id === patch.noteId
              ? { ...item, title: patch.title!, updatedAt: patch.updatedAt }
              : item
          )
        );
      }
      setRemoteSyncVersionById((prev) => ({
        ...prev,
        [patch.noteId]: (prev[patch.noteId] ?? 0) + 1,
      }));
    },
    onRemoteRefetchNote: (targetId) => {
      void refetchOpenNote(targetId);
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

  // Flush a SINGLE note's pending patch (non-blocking for other notes & tab switches!)
  const flushNoteSave = useCallback(
    async (noteId: string) => {
      const existingTimer = saveTimersRef.current.get(noteId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        saveTimersRef.current.delete(noteId);
      }
      const patch = pendingPatchesRef.current.get(noteId);
      if (!patch) return;
      pendingPatchesRef.current.delete(noteId);

      setSaveStatusById((prev) => ({ ...prev, [noteId]: 'saving' }));
      try {
        const res = await fetch(`/api/notes/${noteId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (res.status === 401) {
          onLocked();
          return;
        }
        const payload = (await res.json()) as { data?: NoteRecord };
        if (!res.ok || !payload.data) {
          const newer = pendingPatchesRef.current.get(noteId);
          pendingPatchesRef.current.set(noteId, newer ? { ...patch, ...newer } : patch);
          setSaveStatusById((prev) => ({ ...prev, [noteId]: 'error' }));
          return;
        }

        const saved = payload.data;
        const stillPending = pendingPatchesRef.current.has(noteId);
        setSaveStatusById((prev) => ({
          ...prev,
          [noteId]: stillPending ? 'unsaved' : 'saved',
        }));
        broadcastDocRefetch(saved.id);
        broadcastWorkspaceChange();
        try {
          localStorage.removeItem(`hudsnotes:draft:${saved.id}`);
        } catch {
          // Ignore storage restrictions
        }

        const pendingAfter = pendingPatchesRef.current.get(noteId);
        cacheFetchedAtRef.current.set(saved.id, Date.now());
        setNoteInPanes(saved.id, (prev) => ({
          ...prev,
          folderId: pendingAfter?.folderId ?? saved.folderId,
          plainText: saved.plainText,
          tags: saved.tags,
          hasSketch: saved.hasSketch,
          hasImage: saved.hasImage,
          updatedAt: saved.updatedAt,
        }));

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
        const newer = pendingPatchesRef.current.get(noteId);
        pendingPatchesRef.current.set(noteId, newer ? { ...patch, ...newer } : patch);
        setSaveStatusById((prev) => ({ ...prev, [noteId]: 'error' }));
      }
    },
    [broadcastDocRefetch, broadcastWorkspaceChange, onLocked, setNoteInPanes]
  );

  const flushAllPendingSaves = useCallback(async () => {
    const ids = Array.from(pendingPatchesRef.current.keys());
    if (ids.length === 0) return;
    await Promise.all(ids.map((id) => flushNoteSave(id)));
  }, [flushNoteSave]);

  const queueSave = useCallback(
    (id: string, patch: NotePatch) => {
      broadcastNoteUpdate({
        noteId: id,
        title: patch.title,
        content: patch.content,
        tableStyle: patch.tableStyle,
      });
      const prevPatch = pendingPatchesRef.current.get(id);
      const mergedPatch: NotePatch = prevPatch ? { ...prevPatch, ...patch } : patch;
      pendingPatchesRef.current.set(id, mergedPatch);

      // Update cache immediately so switching tabs back & forth is 100% consistent!
      const cached = noteCacheRef.current.get(id);
      if (cached) {
        noteCacheRef.current.set(id, { ...cached, ...patch });
      }

      // Sync title live into tab bar / sidebar only when title changed
      if (patch.title !== undefined) {
        setNotes((prev) =>
          prev.map((n) => (n.id === id ? { ...n, title: patch.title! } : n))
        );
      }

      try {
        localStorage.setItem(
          `hudsnotes:draft:${id}`,
          JSON.stringify({ patch: mergedPatch, ts: Date.now() })
        );
      } catch {
        // Ignore quota/private mode errors
      }

      setSaveStatusById((prev) =>
        prev[id] === 'unsaved' ? prev : { ...prev, [id]: 'unsaved' }
      );
      const prevTimer = saveTimersRef.current.get(id);
      if (prevTimer) clearTimeout(prevTimer);
      saveTimersRef.current.set(
        id,
        setTimeout(() => {
          void flushNoteSave(id);
        }, 450)
      );
    },
    [broadcastNoteUpdate, flushNoteSave]
  );

  // Instant 0ms cached note opening into Left or Right pane + tab tracking
  const openNoteInPane = useCallback(
    async (id: string, requestedPane?: 'left' | 'right') => {
      const currentLeft = leftNoteRef.current;
      const currentRight = rightNoteRef.current;
      const targetPane: 'left' | 'right' =
        requestedPane ?? (currentRight ? activePaneRef.current : 'left');

      // Ensure tab exists
      setOpenTabIds((prev) => (prev.includes(id) ? prev : [...prev, id]));

      // If already open in the opposite pane, simply focus that pane cleanly
      if (targetPane === 'left' && currentRight?.id === id) {
        setActivePane('right');
        return;
      }
      if (targetPane === 'right' && currentLeft?.id === id) {
        setActivePane('left');
        return;
      }
      if (targetPane === 'left' && currentLeft?.id === id) {
        setActivePane('left');
        return;
      }
      if (targetPane === 'right' && currentRight?.id === id) {
        setActivePane('right');
        return;
      }

      // Flush outgoing note in background (NEVER block note switch!)
      const outgoingId = targetPane === 'left' ? currentLeft?.id : currentRight?.id;
      if (outgoingId && pendingPatchesRef.current.has(outgoingId)) {
        void flushNoteSave(outgoingId);
      }

      setActivePane(targetPane);

      // 0ms Instant Switch if already cached!
      const cached = noteCacheRef.current.get(id);
      if (cached) {
        if (targetPane === 'left') setLeftNote(cached);
        else setRightNote(cached);

        // Background stale-while-revalidate if cache entry is older than 25s
        const fetchedAt = cacheFetchedAtRef.current.get(id) ?? 0;
        if (
          Date.now() - fetchedAt > STALE_CACHE_MS &&
          !pendingPatchesRef.current.has(id)
        ) {
          void fetchNoteIntoCache(id, { force: true }).then((fresh) => {
            if (!fresh || pendingPatchesRef.current.has(id)) return;
            if (fresh.updatedAt !== cached.updatedAt) {
              setLeftNote((prev) => (prev && prev.id === id ? fresh : prev));
              setRightNote((prev) => (prev && prev.id === id ? fresh : prev));
              setRemoteSyncVersionById((prev) => ({
                ...prev,
                [id]: (prev[id] ?? 0) + 1,
              }));
            }
          });
        }
        return;
      }

      // Cold fetch (only when user clicked an un-cached note before hovering)
      setLoadingPane(targetPane);
      const fetched = await fetchNoteIntoCache(id);
      setLoadingPane((cur) => (cur === targetPane ? null : cur));
      if (!fetched) {
        showToast('Gagal membuka catatan. Periksa koneksi.', { tone: 'error' });
        return;
      }
      if (targetPane === 'left') setLeftNote(fetched);
      else setRightNote(fetched);
    },
    [fetchNoteIntoCache, flushNoteSave, showToast]
  );

  const handleSelectNote = useCallback(
    (id: string) => {
      void openNoteInPane(id);
    },
    [openNoteInPane]
  );

  const handleOpenInSplit = useCallback(
    (id: string) => {
      if (leftNoteRef.current?.id === id) {
        showToast('Catatan ini sudah terbuka di panel kiri');
        return;
      }
      void openNoteInPane(id, 'right');
    },
    [openNoteInPane, showToast]
  );

  const handleCreateNote = useCallback(
    async (
      templateId = 'blank',
      folderIdOverride?: string | null,
      targetPaneOverride?: 'left' | 'right'
    ) => {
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
        noteCacheRef.current.set(created.id, created);
        cacheFetchedAtRef.current.set(created.id, Date.now());

        const nextFilter = filter === 'trash' ? 'all' : filter;
        if (filter === 'trash') setFilter('all');

        const pane: 'left' | 'right' =
          targetPaneOverride ?? (rightNoteRef.current ? activePaneRef.current : 'left');
        setOpenTabIds((prev) =>
          prev.includes(created.id) ? prev : [...prev, created.id]
        );
        if (pane === 'right') {
          setRightNote(created);
          setActivePane('right');
        } else {
          setLeftNote(created);
          setActivePane('left');
        }
        setSaveStatusById((prev) => ({ ...prev, [created.id]: 'saved' }));
        setIsMobileSidebarOpen(false);
        await Promise.all([
          fetchFolders(),
          fetchNotes(nextFilter, activeFolderId, searchQuery, activeTag, {
            silent: true,
          }),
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
      onLocked,
      searchQuery,
      showToast,
    ]
  );

  const handleToggleSplit = useCallback(() => {
    if (rightNoteRef.current) {
      setRightNote(null);
      setActivePane('left');
      return;
    }
    const leftId = leftNoteRef.current?.id;
    const candidateTabId = openTabIdsRef.current.find((tid) => tid !== leftId);
    if (candidateTabId) {
      void openNoteInPane(candidateTabId, 'right');
      return;
    }
    const candidateNote = notesRef.current.find(
      (n) => !n.isTrashed && n.id !== leftId
    );
    if (candidateNote) {
      void openNoteInPane(candidateNote.id, 'right');
      return;
    }
    // Only 1 note exists: create a fresh companion note right in the split pane!
    void handleCreateNote('blank', undefined, 'right');
  }, [handleCreateNote, openNoteInPane]);

  const handleCloseTab = useCallback(
    (id: string) => {
      if (pendingPatchesRef.current.has(id)) {
        void flushNoteSave(id);
      }
      const prevTabs = openTabIdsRef.current;
      const closedIdx = prevTabs.indexOf(id);
      const remainingTabs = prevTabs.filter((tid) => tid !== id);
      setOpenTabIds(remainingTabs);

      const curLeft = leftNoteRef.current;
      const curRight = rightNoteRef.current;

      if (curRight?.id === id) {
        const replacementId = remainingTabs.find((tid) => tid !== curLeft?.id);
        if (replacementId) {
          void openNoteInPane(replacementId, 'right');
        } else {
          setRightNote(null);
          setActivePane('left');
        }
        return;
      }

      if (curLeft?.id === id) {
        if (curRight) {
          setLeftNote(curRight);
          setRightNote(null);
          setActivePane('left');
          return;
        }
        if (remainingTabs.length > 0) {
          const nextIdx = Math.max(0, Math.min(closedIdx, remainingTabs.length - 1));
          void openNoteInPane(remainingTabs[nextIdx], 'left');
        } else {
          setLeftNote(null);
        }
      }
    },
    [flushNoteSave, openNoteInPane]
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
          showToast(payload.error?.message || 'Gagal memindahkan folder.', {
            tone: 'error',
          });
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
        setLeftNote((prev) =>
          prev && prev.folderId === id ? { ...prev, folderId: null } : prev
        );
        setRightNote((prev) =>
          prev && prev.folderId === id ? { ...prev, folderId: null } : prev
        );
        for (const [k, v] of noteCacheRef.current.entries()) {
          if (v.folderId === id) {
            noteCacheRef.current.set(k, { ...v, folderId: null });
          }
        }
        await Promise.all([
          fetchFolders(),
          fetchNotes(filter, '', searchQuery, activeTag, { silent: true }),
        ]);
        showToast('Folder dihapus (catatan tetap aman di Semua)');
      } catch {
        showToast('Gagal menghapus folder.', { tone: 'error' });
      }
    },
    [activeFolderId, activeTag, fetchFolders, fetchNotes, filter, searchQuery, showToast]
  );

  const handleMoveNoteByIdToFolder = useCallback(
    async (noteId: string, folderId: string | null) => {
      if (pendingPatchesRef.current.has(noteId)) {
        await flushNoteSave(noteId);
      }
      setNoteInPanes(noteId, (prev) => ({ ...prev, folderId }));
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
          fetchNotes(filter, activeFolderId, searchQuery, activeTag, {
            silent: true,
          }),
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
      activeTag,
      fetchFolders,
      fetchNotes,
      filter,
      flushNoteSave,
      folders,
      searchQuery,
      setNoteInPanes,
      showToast,
    ]
  );

  const handleTogglePinForNote = useCallback(
    async (target: NoteRecord) => {
      const nextPinned = !target.isPinned;
      setNoteInPanes(target.id, (prev) => ({ ...prev, isPinned: nextPinned }));
      queueSave(target.id, { isPinned: nextPinned });
      await flushNoteSave(target.id);
      showToast(nextPinned ? 'Catatan disematkan' : 'Sematan dilepas');
    },
    [flushNoteSave, queueSave, setNoteInPanes, showToast]
  );

  const handleToggleTableStyleForNote = useCallback(
    async (target: NoteRecord) => {
      const nextStyle = target.tableStyle === 'comic' ? 'clean' : 'comic';
      setNoteInPanes(target.id, (prev) => ({ ...prev, tableStyle: nextStyle }));
      queueSave(target.id, { tableStyle: nextStyle });
      await flushNoteSave(target.id);
      showToast(
        nextStyle === 'comic'
          ? 'Gaya tabel default: Comic Sans'
          : 'Gaya tabel default: Rapi standar'
      );
    },
    [flushNoteSave, queueSave, setNoteInPanes, showToast]
  );

  const handleDuplicateForNote = useCallback(
    async (target: NoteRecord, paneSide: 'left' | 'right') => {
      await flushNoteSave(target.id);
      try {
        const res = await fetch('/api/notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: target.title ? `${target.title} (Salinan)` : 'Salinan catatan',
            folderId: target.folderId,
            content: target.content,
            tags: target.tags,
            tableStyle: target.tableStyle,
          }),
        });
        const payload = (await res.json()) as { data?: NoteRecord };
        if (!res.ok || !payload.data) {
          showToast('Gagal menduplikat catatan.', { tone: 'error' });
          return;
        }
        const created = payload.data;
        noteCacheRef.current.set(created.id, created);
        cacheFetchedAtRef.current.set(created.id, Date.now());
        setOpenTabIds((prev) => [...prev, created.id]);
        if (paneSide === 'right') setRightNote(created);
        else setLeftNote(created);
        await Promise.all([
          fetchFolders(),
          fetchNotes(filter, activeFolderId, searchQuery, activeTag, {
            silent: true,
          }),
        ]);
        showToast('Catatan berhasil diduplikat');
      } catch {
        showToast('Gagal menduplikat catatan.', { tone: 'error' });
      }
    },
    [
      activeFolderId,
      activeTag,
      fetchFolders,
      fetchNotes,
      filter,
      flushNoteSave,
      searchQuery,
      showToast,
    ]
  );

  const handleRestoreNote = useCallback(
    async (targetId?: string) => {
      const id = targetId ?? focusedNote?.id;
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
        const restored = payload.data;
        noteCacheRef.current.set(restored.id, restored);
        setLeftNote((prev) => (prev && prev.id === id ? restored : prev));
        setRightNote((prev) => (prev && prev.id === id ? restored : prev));
        await Promise.all([
          fetchFolders(),
          fetchNotes(filter, activeFolderId, searchQuery, activeTag, {
            silent: true,
          }),
        ]);
        showToast('Catatan dipulihkan');
      } catch {
        showToast('Gagal memulihkan catatan.', { tone: 'error' });
      }
    },
    [
      activeFolderId,
      activeTag,
      fetchFolders,
      fetchNotes,
      filter,
      focusedNote?.id,
      searchQuery,
      showToast,
    ]
  );

  const handleTrashForNote = useCallback(
    async (target: NoteRecord) => {
      const trashedId = target.id;
      await flushNoteSave(trashedId);
      try {
        const res = await fetch(`/api/notes/${trashedId}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast('Gagal memindahkan catatan ke Sampah.', { tone: 'error' });
          return;
        }
        noteCacheRef.current.delete(trashedId);
        const remaining = notesRef.current.filter((n) => n.id !== trashedId);
        setNotes(remaining);
        void fetchFolders();
        handleCloseTab(trashedId);
        if (
          remaining[0] &&
          leftNoteRef.current?.id === trashedId &&
          !rightNoteRef.current &&
          openTabIdsRef.current.length <= 1
        ) {
          void openNoteInPane(remaining[0].id, 'left');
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
    },
    [
      fetchFolders,
      flushNoteSave,
      handleCloseTab,
      handleRestoreNote,
      openNoteInPane,
      showToast,
    ]
  );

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
      noteCacheRef.current.delete(id);
      const remaining = notesRef.current.filter((n) => n.id !== id);
      setNotes(remaining);
      handleCloseTab(id);
      void fetchFolders();
      showToast('Catatan dihapus permanen');
    } catch {
      showToast('Gagal menghapus permanen.', { tone: 'error' });
    }
  }, [confirmPermanentDeleteId, fetchFolders, handleCloseTab, showToast]);

  const handleExportMarkdownForNote = useCallback(
    (target: NoteRecord) => {
      const md = noteToMarkdown(target.title, target.content);
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName =
        (target.title.trim() || 'catatan')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'catatan';
      a.href = url;
      a.download = `${safeName}.md`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('File Markdown diunduh');
    },
    [showToast]
  );

  const handleCopyPlainTextForNote = useCallback(
    async (target: NoteRecord) => {
      const text = [target.title.trim(), target.plainText.trim()]
        .filter(Boolean)
        .join('\n\n');
      try {
        await navigator.clipboard.writeText(text);
        showToast('Teks disalin ke clipboard');
      } catch {
        showToast('Browser memblokir salin otomatis.', { tone: 'error' });
      }
    },
    [showToast]
  );

  const handleLockVault = useCallback(async () => {
    await flushAllPendingSaves();
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      onLocked();
    }
  }, [flushAllPendingSaves, onLocked]);

  useEffect(() => {
    function flushOnHide() {
      for (const [id, patch] of pendingPatchesRef.current.entries()) {
        void fetch(`/api/notes/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
          keepalive: true,
        });
      }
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
      } else if (mod && e.shiftKey && e.key === '\\') {
        e.preventDefault();
        handleToggleSplit();
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        setIsDesktopSidebarOpen((prev) => !prev);
      } else if (mod && e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void handleCreateNote('blank');
      } else if (e.altKey && !mod && e.key.toLowerCase() === 'w') {
        const curFocused =
          activePaneRef.current === 'right' && rightNoteRef.current
            ? rightNoteRef.current
            : leftNoteRef.current;
        if (curFocused) {
          e.preventDefault();
          handleCloseTab(curFocused.id);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCloseTab, handleCreateNote, handleToggleSplit]);

  const availableTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const item of notes) {
      for (const tag of item.tags) tagSet.add(tag);
    }
    return Array.from(tagSet).slice(0, 12);
  }, [notes]);

  // Memoized Open Tab Metadata (reads title from live panes or notes list)
  const openTabs = useMemo<OpenNoteTab[]>(() => {
    const listTitleMap = new Map(notes.map((n) => [n.id, n.title]));
    return openTabIds.map((id) => {
      const liveTitle =
        leftNote?.id === id
          ? leftNote.title
          : rightNote?.id === id
            ? rightNote.title
            : listTitleMap.get(id) ?? '';
      return {
        id,
        title: liveTitle,
        isUnsaved: saveStatusById[id] === 'unsaved' || saveStatusById[id] === 'saving',
      };
    });
  }, [leftNote, notes, openTabIds, rightNote, saveStatusById]);

  // Stable Sidebar callbacks so typing inside editor causes ZERO Sidebar re-renders!
  const handleOpenClaimLegacy = useCallback(() => setIsClaimLegacyOpen(true), []);
  const handleCloseMobileSidebar = useCallback(() => {
    setIsMobileSidebarOpen(false);
    requestAnimationFrame(() => mobileMenuTriggerRef.current?.focus());
  }, []);
  const handleSidebarCreateNote = useCallback(
    (tpl?: string, folderIdOverride?: string | null) => {
      void handleCreateNote(tpl, folderIdOverride);
    },
    [handleCreateNote]
  );
  const handleSelectFolder = useCallback((folderId: string) => {
    setActiveFolderId(folderId);
    setFilter((cur) => (cur === 'trash' ? 'all' : cur));
  }, []);
  const handleFilterChange = useCallback((next: SidebarFilter) => {
    setFilter(next);
    setActiveTag('');
    if (next === 'trash') setActiveFolderId('');
  }, []);
  const handleRetryLoad = useCallback(() => {
    void fetchNotes();
  }, [fetchNotes]);
  const handleOpenCommandPalette = useCallback(() => setIsCommandOpen(true), []);
  const handleSidebarLockVault = useCallback(() => {
    void handleLockVault();
  }, [handleLockVault]);

  const shareTargetNote = useMemo(() => {
    if (!shareNoteId) return null;
    if (leftNote?.id === shareNoteId) return leftNote;
    if (rightNote?.id === shareNoteId) return rightNote;
    return null;
  }, [leftNote, rightNote, shareNoteId]);

  const isSplitMode = rightNote !== null;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar
        user={user}
        legacyCount={legacyCount}
        onOpenClaimLegacy={handleOpenClaimLegacy}
        notes={notes}
        folders={folders}
        activeNoteId={focusedNote?.id ?? null}
        secondaryActiveNoteId={
          isSplitMode
            ? activePane === 'left'
              ? rightNote?.id ?? null
              : leftNote?.id ?? null
            : null
        }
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
        onCloseMobile={handleCloseMobileSidebar}
        onSelectNote={handleSelectNote}
        onPrefetchNote={prefetchNote}
        onOpenInSplit={handleOpenInSplit}
        onCreateNote={handleSidebarCreateNote}
        onSelectFolder={handleSelectFolder}
        onCreateFolder={handleCreateFolder}
        onRenameFolder={handleRenameFolder}
        onMoveFolder={handleMoveFolder}
        onDeleteFolder={handleDeleteFolder}
        onMoveNoteToFolder={handleMoveNoteByIdToFolder}
        onFilterChange={handleFilterChange}
        onSearchChange={setSearchQuery}
        onTagChange={setActiveTag}
        onRetryLoad={handleRetryLoad}
        onOpenCommandPalette={handleOpenCommandPalette}
        onLockVault={handleSidebarLockVault}
      />

      <div className="flex-1 min-w-0 min-h-0 flex flex-col h-dvh">
        <NoteTabBar
          tabs={openTabs}
          leftNoteId={leftNote?.id ?? null}
          rightNoteId={rightNote?.id ?? null}
          activePane={activePane}
          onSelectTab={handleSelectNote}
          onCloseTab={handleCloseTab}
          onNewTab={() => void handleCreateNote('blank')}
          onToggleSplit={handleToggleSplit}
          onOpenTabInSplit={handleOpenInSplit}
        />

        <div className="flex-1 min-w-0 min-h-0 flex flex-row overflow-hidden">
          {loadingPane === 'left' && !leftNote ? (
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
          ) : leftNote ? (
            <>
              {(
                [
                  { paneNote: leftNote, paneSide: 'left' as const },
                  ...(isSplitMode && rightNote
                    ? [{ paneNote: rightNote, paneSide: 'right' as const }]
                    : []),
                ] as Array<{ paneNote: NoteRecord; paneSide: 'left' | 'right' }>
              ).map(({ paneNote, paneSide }) => {
                const isFocusedPane = !isSplitMode || activePane === paneSide;
                const noteSaveStatus = saveStatusById[paneNote.id] ?? 'saved';
                const isRealtimeOwner = focusedNote?.id === paneNote.id;

                return (
                  <div
                    key={paneSide}
                    onPointerDownCapture={() => {
                      if (isSplitMode && activePane !== paneSide) {
                        setActivePane(paneSide);
                      }
                    }}
                    className={`flex-1 min-w-0 min-h-0 flex flex-col relative ${
                      paneSide === 'right'
                        ? 'hidden md:flex border-l border-[var(--border-subtle)]'
                        : ''
                    }`}
                  >
                    {isSplitMode && (
                      <div
                        aria-hidden="true"
                        className={`h-[2px] w-full shrink-0 transition-colors ${
                          isFocusedPane ? 'bg-[var(--accent)]' : 'bg-transparent'
                        }`}
                      />
                    )}
                    {paneSide === 'right' && loadingPane === 'right' ? (
                      <div
                        className="flex-1 flex items-center justify-center"
                        role="status"
                        aria-busy="true"
                      >
                        <p className="text-sm text-[var(--text-secondary)]">
                          Membuka panel kanan...
                        </p>
                      </div>
                    ) : (
                      <UnifiedNoteCanvas
                        key={paneNote.id}
                        note={paneNote}
                        folders={folders}
                        saveStatus={noteSaveStatus}
                        remoteSyncVersion={remoteSyncVersionById[paneNote.id] ?? 0}
                        realtimeStatus={isRealtimeOwner ? realtimeStatus : 'local'}
                        collaborators={isRealtimeOwner ? collaborators : []}
                        remoteCursors={isRealtimeOwner ? remoteCursors : []}
                        remoteLiveStrokes={isRealtimeOwner ? remoteLiveStrokes : []}
                        isSidebarOpen={isDesktopSidebarOpen && !isFocusMode}
                        isFocusMode={isFocusMode}
                        hideSidebarToggle={paneSide === 'right'}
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
                          setNoteInPanes(paneNote.id, (prev) => ({ ...prev, title }));
                          queueSave(paneNote.id, { title });
                        }}
                        onDocChange={(content: UnifiedNoteDoc) => {
                          setNoteInPanes(paneNote.id, (prev) => ({ ...prev, content }));
                          queueSave(paneNote.id, { content });
                        }}
                        onCursorMove={isRealtimeOwner ? broadcastCursor : undefined}
                        onLiveStroke={isRealtimeOwner ? broadcastLiveStroke : undefined}
                        onOpenShare={() => setShareNoteId(paneNote.id)}
                        onMoveFolder={(folderId) =>
                          void handleMoveNoteByIdToFolder(paneNote.id, folderId)
                        }
                        onTogglePin={() => void handleTogglePinForNote(paneNote)}
                        onToggleTableStyle={() =>
                          void handleToggleTableStyleForNote(paneNote)
                        }
                        onDuplicateNote={() =>
                          void handleDuplicateForNote(paneNote, paneSide)
                        }
                        onTrashNote={() => void handleTrashForNote(paneNote)}
                        onRestoreNote={() => void handleRestoreNote(paneNote.id)}
                        onPermanentDeleteRequest={() =>
                          setConfirmPermanentDeleteId(paneNote.id)
                        }
                        onExportMarkdown={() =>
                          handleExportMarkdownForNote(paneNote)
                        }
                        onCopyPlainText={() =>
                          void handleCopyPlainTextForNote(paneNote)
                        }
                        onRetrySave={() => void flushNoteSave(paneNote.id)}
                        onNotify={(msg, tone) => showToast(msg, { tone })}
                      />
                    )}
                  </div>
                );
              })}
            </>
          ) : (
            <div className="flex-1 min-w-0 flex flex-col h-full">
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
        </div>
      </div>

      <CommandPalette
        isOpen={isCommandOpen}
        notes={notes}
        hasActiveNote={Boolean(focusedNote)}
        isFocusMode={isFocusMode}
        activeTableStyle={focusedNote?.tableStyle ?? 'comic'}
        onClose={() => setIsCommandOpen(false)}
        onSelectNote={handleSelectNote}
        onCreateNote={(tpl) => void handleCreateNote(tpl)}
        onToggleFocusMode={() => setIsFocusMode((prev) => !prev)}
        onToggleTableStyle={() => {
          if (focusedNote) void handleToggleTableStyleForNote(focusedNote);
        }}
        onExportMarkdown={() => {
          if (focusedNote) handleExportMarkdownForNote(focusedNote);
        }}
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

      {shareTargetNote && (
        <ShareNoteModal
          note={shareTargetNote}
          onUpdated={(updated) => {
            noteCacheRef.current.set(updated.id, updated);
            setLeftNote((prev) => (prev && prev.id === updated.id ? updated : prev));
            setRightNote((prev) => (prev && prev.id === updated.id ? updated : prev));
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
          onClose={() => setShareNoteId(null)}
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
