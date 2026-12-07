'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { AuthUser, NoteRecord, UnifiedNoteDoc } from '@/types/note';
import {
  UnifiedNoteCanvas,
  type SaveStatus,
} from '@/components/canvas/UnifiedNoteCanvas';
import { Toast, type ToastState } from '@/components/Toast';
import { useRealtimeCollab } from '@/lib/useRealtimeCollab';
import { noteToMarkdown } from '@/lib/markdown';

interface SharedNoteClientProps {
  initialNote: NoteRecord;
  shareToken: string;
  currentUser: AuthUser | null;
  storageMode: 'supabase' | 'local';
}

function getOrInitGuestName(): string {
  if (typeof window === 'undefined') return 'Tamu';
  try {
    const saved = window.localStorage.getItem('hudsnotes-guest-name');
    if (saved && saved.trim()) return saved.trim();
    const num = Math.floor(10 + Math.random() * 89);
    const created = `Tamu ${num}`;
    window.localStorage.setItem('hudsnotes-guest-name', created);
    return created;
  } catch {
    return 'Tamu';
  }
}

export function SharedNoteClient({
  initialNote,
  shareToken,
  currentUser,
  storageMode,
}: SharedNoteClientProps) {
  const [note, setNote] = useState<NoteRecord>(initialNote);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [remoteSyncVersion, setRemoteSyncVersion] = useState(0);
  const [guestName, setGuestName] = useState<string>(() =>
    currentUser?.displayName || getOrInitGuestName()
  );
  const [editingGuestName, setEditingGuestName] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const canEdit = note.sharePermission === 'edit';
  const mobileMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPatchRef = useRef<{
    title?: string;
    content?: UnifiedNoteDoc;
    tableStyle?: 'comic' | 'clean';
  } | null>(null);

  const showToast = useCallback((message: string, tone: 'neutral' | 'error' = 'neutral') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, tone });
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const refetchShared = useCallback(async () => {
    try {
      const res = await fetch(`/api/share/${shareToken}`);
      if (!res.ok) return;
      const payload = (await res.json()) as { data?: NoteRecord };
      if (payload.data) {
        setNote(payload.data);
        setRemoteSyncVersion((v) => v + 1);
      }
    } catch {
      // Ignore transient error
    }
  }, [shareToken]);

  const {
    status: realtimeStatus,
    collaborators,
    remoteCursors,
    remoteLiveStrokes,
    broadcastNoteUpdate,
    broadcastDocRefetch,
    broadcastCursor,
    broadcastLiveStroke,
  } = useRealtimeCollab({
    noteId: note.id,
    storageMode,
    displayName: currentUser?.displayName || guestName || 'Tamu',
    isGuest: !currentUser,
    onRemoteNotePatch: (patch) => {
      if (patch.noteId !== note.id) return;
      setNote((prev) => ({
        ...prev,
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.content !== undefined ? { content: patch.content } : {}),
        ...(patch.tableStyle !== undefined ? { tableStyle: patch.tableStyle } : {}),
        updatedAt: patch.updatedAt || prev.updatedAt,
      }));
      setRemoteSyncVersion((v) => v + 1);
    },
    onRemoteRefetchNote: () => {
      void refetchShared();
    },
  });

  const flushSharedSave = useCallback(async () => {
    if (!canEdit) return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingPatchRef.current;
    if (!pending) return;
    pendingPatchRef.current = null;

    setSaveStatus('saving');
    try {
      const res = await fetch(`/api/share/${shareToken}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pending),
      });
      const payload = (await res.json()) as { data?: NoteRecord };
      if (!res.ok || !payload.data) {
        pendingPatchRef.current = pending;
        setSaveStatus('error');
        return;
      }
      setSaveStatus('saved');
      setNote((prev) => ({
        ...prev,
        plainText: payload.data?.plainText ?? prev.plainText,
        updatedAt: payload.data?.updatedAt ?? prev.updatedAt,
      }));
      broadcastDocRefetch(note.id);
    } catch {
      pendingPatchRef.current = pending;
      setSaveStatus('error');
    }
  }, [broadcastDocRefetch, canEdit, note.id, shareToken]);

  const queueSharedSave = useCallback(
    (patch: {
      title?: string;
      content?: UnifiedNoteDoc;
      tableStyle?: 'comic' | 'clean';
    }) => {
      if (!canEdit) return;
      broadcastNoteUpdate({ noteId: note.id, ...patch });
      pendingPatchRef.current = pendingPatchRef.current
        ? { ...pendingPatchRef.current, ...patch }
        : patch;
      setSaveStatus('unsaved');
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        void flushSharedSave();
      }, 450);
    },
    [broadcastNoteUpdate, canEdit, flushSharedSave, note.id]
  );

  useEffect(() => {
    function onHide() {
      const pending = pendingPatchRef.current;
      if (!pending || !canEdit) return;
      void fetch(`/api/share/${shareToken}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pending),
        keepalive: true,
      });
    }
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [canEdit, shareToken]);

  const handleExportMarkdown = useCallback(() => {
    const md = noteToMarkdown(note.title, note.content);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(note.title.trim() || 'catatan-bersama').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('File Markdown diunduh');
  }, [note.content, note.title, showToast]);

  const handleCopyPlainText = useCallback(async () => {
    const text = [note.title.trim(), note.plainText.trim()]
      .filter(Boolean)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('Teks disalin ke clipboard');
    } catch {
      showToast('Browser memblokir salin otomatis.', 'error');
    }
  }, [note.plainText, note.title, showToast]);

  return (
    <div className="flex flex-col h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Shared Collaboration Banner */}
      <div
        data-print-hide="true"
        className="px-3 sm:px-5 py-2 bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Link href="/" className="inline-flex items-center gap-1.5 font-bold text-[var(--text-primary)] hover:text-[var(--accent)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/hudsnotes-icon.png"
              alt="HudsNotes"
              width={22}
              height={22}
              className="w-5.5 h-5.5 rounded-[5px]"
            />
            <span>HudsNotes</span>
          </Link>
          <span aria-hidden="true" className="text-[var(--text-secondary)]">·</span>
          <span
            className={`px-2 py-0.5 rounded-full font-semibold truncate ${
              canEdit
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
            }`}
          >
            <span className="sm:hidden">{canEdit ? 'Edit Bareng' : 'Lihat Saja'}</span>
            <span className="hidden sm:inline">
              {canEdit ? 'Mode Edit Bareng (Multiplayer)' : 'Mode Lihat Saja'}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!currentUser && canEdit && (
            editingGuestName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = guestName.trim() || 'Tamu';
                  setGuestName(clean);
                  try {
                    window.localStorage.setItem('hudsnotes-guest-name', clean);
                  } catch {
                    // Ignore
                  }
                  setEditingGuestName(false);
                }}
                className="inline-flex items-center gap-1"
              >
                <input
                  type="text"
                  autoFocus
                  maxLength={30}
                  aria-label="Nama panggilan tamu"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  onBlur={() => setEditingGuestName(false)}
                  className="h-7 w-28 px-2 rounded-[7px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-xs"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setEditingGuestName(true)}
                title="Klik untuk ganti nama tampilanmu di multiplayer"
                className="h-7 px-2.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] font-medium"
              >
                Nama: {guestName}
              </button>
            )
          )}

          <Link
            href="/"
            className="inline-flex items-center h-7 px-3 rounded-[8px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-on-accent)] font-semibold"
          >
            {currentUser ? 'Ruang Catatan Saya' : 'Buat Akun Gratis'}
          </Link>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex">
        <UnifiedNoteCanvas
          key={note.id}
          note={note}
          folders={[]}
          saveStatus={saveStatus}
          isReadOnly={!canEdit}
          isSharedView
          shareTokenForUpload={canEdit ? shareToken : undefined}
          remoteSyncVersion={remoteSyncVersion}
          realtimeStatus={realtimeStatus}
          collaborators={collaborators}
          remoteCursors={remoteCursors}
          remoteLiveStrokes={remoteLiveStrokes}
          isSidebarOpen={false}
          isFocusMode={true}
          mobileMenuTriggerRef={mobileMenuTriggerRef}
          onToggleDesktopSidebar={() => {}}
          onOpenMobileSidebar={() => {}}
          onToggleFocusMode={() => {}}
          onTitleChange={(title) => {
            if (!canEdit) return;
            setNote((prev) => ({ ...prev, title }));
            queueSharedSave({ title });
          }}
          onDocChange={(content) => {
            if (!canEdit) return;
            setNote((prev) => ({ ...prev, content }));
            queueSharedSave({ content });
          }}
          onCursorMove={broadcastCursor}
          onLiveStroke={broadcastLiveStroke}
          onMoveFolder={() => {}}
          onTogglePin={() => {}}
          onToggleTableStyle={() => {
            if (!canEdit) return;
            const next = note.tableStyle === 'comic' ? 'clean' : 'comic';
            setNote((prev) => ({ ...prev, tableStyle: next }));
            queueSharedSave({ tableStyle: next });
          }}
          onDuplicateNote={() => {}}
          onTrashNote={() => {}}
          onRestoreNote={() => {}}
          onPermanentDeleteRequest={() => {}}
          onExportMarkdown={handleExportMarkdown}
          onCopyPlainText={() => void handleCopyPlainText()}
          onRetrySave={() => void flushSharedSave()}
          onNotify={showToast}
        />
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
